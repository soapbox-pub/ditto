// The Nostr account that goes with the Ankh account in use: linking it, and
// copying to it what's posted on Ankh. For the other way round, see
// `useAnkhCopying`.

import { DELETION_KIND } from '@ankh-protocol/ankh/kinds';
import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { NSecSigner, type NostrEvent, type NostrSigner } from '@nostrify/nostrify';
import { useNostr } from '@nostrify/react';
import { NLogin, useNostrLogin } from '@nostrify/react/login';
import { useQueryClient } from '@tanstack/react-query';
import { getPublicKey } from 'nostr-tools';
import { hexToBytes } from 'nostr-tools/utils';
import { useEffect, useMemo } from 'react';

import type { VoiceRecording } from '@/components/ComposeView';
import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { markSyncDone } from '@/hooks/useInitialSync';
import { useShareOrigin } from '@/hooks/useShareOrigin';
import { accountScopedKey, APP_CONFIG_STORAGE_KEY } from '@/lib/activeAccount';
import { APP_RELAYS, DITTO_RELAY, getPublishRelays } from '@/lib/appRelays';
import { buildClientTag } from '@/lib/clientTag';
import { commentTags } from '@/lib/commentTags';
import { fetchFreshEvent } from '@/lib/fetchFreshEvent';
import { sendToInboxRelays } from '@/lib/inboxRelays';
import { insertReplyIntoThreads } from '@/lib/insertReply';
import * as nip19 from '@/lib/nip19';
import { quoteOf } from '@/lib/noteTags';
import { fetchAuthorWriteRelays } from '@/lib/outbox';
import { syncPublishedEvent } from '@/lib/publishedEventSync';
import { trimRelayUrl } from '@/lib/relayList';
import { withoutBlockedRelays } from '@/lib/relayPolicy';
import { resolveRecordScope, resolveReplyScope, type ReplyScope } from '@/lib/replyScope';

import { engine } from '../engine';
import type { NostrLink } from '../engine/types';
import { copyOf, metadataOf, namedUrl, proxyTag, recordCopiedBy, type CopiedQuote } from '../lib/copies';
import { asProfile, type MediaBody, type ProfileBody } from '../lib/bodies';
import type { Written } from '../lib/compose';
import { NostrSigningError } from '../lib/errors';
import { linkTemplate } from '../lib/nostrProof';
import { ankhPath } from '../lib/paths';
import { isRecord, type SubjectSource } from '../lib/subject';
import { within } from '../lib/within';
import { useAnkhAccounts } from '../accounts';
import { setNostrAccountOf, useNostrAccounts, type NostrAccountOf } from '../nostrAccounts';
import { useAnkhRelays, useAnkhUser } from './useAnkh';
import { profileKey } from './useAnkhRecords';
import { nostrCopyKey, useFindNostrVersion } from './useNostrCopies';
import { keepNostrLink, useFindNostrLink, useNostrLink, useNostrLinksOf } from './useNostrLinks';

const PUBLISH_MS = 8_000;
/** How long a copy waits to find out who the people that it mentions are on Nostr. */
const PEOPLE_MS = 4_000;

type Template = Pick<NostrEvent, 'kind' | 'content' | 'tags'> & { created_at?: number };
interface Signing {
  pubkey: string;
  signer: NostrSigner;
}

/** What was posted, to copy. */
export interface Posted {
  record: AnkhRecord;
  written: Written;
  replyTo?: SubjectSource;
  quoted?: AnkhRecord | NostrEvent;
  /** What was recorded, if it's a voice message, whose sound is the only file. */
  voice?: VoiceRecording;
}

/** Publishes as any account that Ditto is logged in to, whichever is in use. */
function usePublishAs() {
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const { config } = useAppContext();
  const client = useQueryClient();
  const active = user?.pubkey;

  return useMemo(() => async ({ pubkey, signer }: Signing, template: Template, deleted: NostrEvent[] = []): Promise<NostrEvent> => {
    const event = await signer.signEvent({
      created_at: Math.floor(Date.now() / 1000),
      ...template,
      tags: [...template.tags, buildClientTag(config.clientName ?? config.appName, config.client)],
    });
    if (event.pubkey !== pubkey) throw new Error('The signer signed as another account');

    // The relay list in the config is of the account in use, so another's has to be asked for.
    const own = pubkey === active
      ? getPublishRelays(config.relayMetadata, config.useAppRelays, config.useUserRelays, pubkey)
      : await fetchAuthorWriteRelays(nostr, pubkey);
    const list = own.length > 0 ? own : APP_RELAYS.relays.filter((r) => r.write).map((r) => r.url);
    const others = withoutBlockedRelays(list).filter((url) => trimRelayUrl(url) !== trimRelayUrl(DITTO_RELAY));
    // Ditto's relay gets it whatever the list says: that's where copies are looked for.
    await nostr.event(event, { relays: [DITTO_RELAY, ...others], signal: AbortSignal.timeout(PUBLISH_MS) });

    syncPublishedEvent(client, event, { deleted });
    const tagged = event.tags.filter(([name]) => name === 'p' || name === 'P').map(([, value]) => value).filter(Boolean);
    if (tagged.length > 0) void sendToInboxRelays(nostr, event, tagged);
    return event;
  }, [nostr, active, config, client]);
}

/**
 * What this device does with the Nostr account of the Ankh one in use. It was
 * maybe linked, changed or unlinked on another device, so the link has the last word.
 * Posts go to both unless that was turned off here.
 */
export function useChosenAccount(): NostrAccountOf | undefined {
  const { me } = useAnkhUser();
  const { link, isLoading, isError } = useNostrLink(me);
  const kept = useNostrAccounts()[me ?? ''];
  const linked = link?.pubkey;
  return useMemo(() => {
    if (isLoading || isError || (kept && kept.pubkey === linked)) return kept;
    return linked ? { pubkey: linked, post: true } : undefined;
  }, [isLoading, isError, kept, linked]);
}

/** Copies posts to the Nostr account that goes with the Ankh one, unless that's turned off. */
export function useNostrCopying() {
  const { nostr } = useNostr();
  const { me } = useAnkhUser();
  const { users } = useCurrentUser();
  const client = useQueryClient();
  const origin = useShareOrigin();
  const publishAs = usePublishAs();
  const findLink = useFindNostrLink();
  const findVersion = useFindNostrVersion();
  const chosen = useChosenAccount();
  const signing = users.find((u) => u.pubkey === chosen?.pubkey);

  return useMemo(() => {
    const pubkeyOf = async (identity: string) => (await within(PEOPLE_MS, findLink(identity)))?.pubkey;

    const quoteFor = async (quoted: AnkhRecord | NostrEvent): Promise<CopiedQuote> => {
      const event = isRecord(quoted) ? await within(PEOPLE_MS, findVersion(quoted)) : quoted;
      return event ? quoteOf(event) : { url: origin + ankhPath(uriOf(quoted as AnkhRecord)) };
    };

    const scopeFor = async (to: SubjectSource): Promise<ReplyScope> => {
      if (!isRecord(to)) return resolveReplyScope(to);
      const version = await within(PEOPLE_MS, findVersion(to));
      return version ? resolveReplyScope(version) : resolveRecordScope(nostr, to);
    };

    /** Publishes a copy of what was just posted. */
    const copy = async ({ record, written, replyTo, quoted, voice }: Posted): Promise<void> => {
      if (!signing) throw new Error('Not logged in to that Nostr account');
      // On another device, someone may have linked another account since.
      if ((await findLink(record.author))?.pubkey !== signing.pubkey) throw new Error('That Nostr account is no longer linked');

      const uri = uriOf(record);
      const mentioned = [...new Set(written.picked?.values() ?? [])].filter((p) => p.startsWith('did:'));
      const [people, quote, scope] = await Promise.all([
        Promise.all(mentioned.map(async (p) => [p, await pubkeyOf(p)] as const)).then((found) => new Map(found)),
        quoted && quoteFor(quoted),
        replyTo && scopeFor(replyTo),
      ]);
      const { content, tags } = voice
        ? voiceNote(voice, written.media![0] as unknown as MediaBody)
        : copyOf(written, { pubkeyOf: (p) => people.get(p), quote });
      const own = [...tags.filter(([name, value]) => name !== 'p' || value !== signing.pubkey), proxyTag(uri)];
      const event = await publishAs(signing, {
        kind: scope ? (voice ? 1244 : 1111) : (voice ? 1222 : 1),
        content,
        tags: scope ? commentTags({ ...scope, tags: own }) : own,
        created_at: Math.floor(Date.parse(record.published) / 1000),
      });
      client.setQueryData(nostrCopyKey(uri), event);
      if (scope) insertReplyIntoThreads(client, event, scope.root);
    };

    /** Deletes the copy of a record that was deleted, if there is one that this device can sign for. */
    const uncopy = async (record: AnkhRecord): Promise<void> => {
      const event = await findVersion(record);
      const by = event && users.find((u) => u.pubkey === event.pubkey);
      // An original stays when its copy goes.
      if (!event || recordCopiedBy(event) !== uriOf(record)) return;
      if (!by) throw new Error('Not logged in to that Nostr account');
      await publishAs(by, { kind: 5, content: '', tags: [['e', event.id], ['k', String(event.kind)]] }, [event]);
      client.setQueryData(nostrCopyKey(uriOf(record)), null);
    };

    return {
      /** Whether posts are copied, or could be: undefined if they couldn't. */
      copies: signing && chosen?.post,
      setCopies: (post: boolean) => {
        if (me && chosen) setNostrAccountOf(me, { ...chosen, post });
      },
      copy,
      uncopy,
    };
  }, [nostr, me, users, client, origin, publishAs, findLink, findVersion, chosen, signing]);
}

/** NIP-A0: a voice message is the address of its sound. */
function voiceNote({ waveform, duration }: VoiceRecording, media: MediaBody): { content: string; tags: string[][] } {
  const url = namedUrl(media);
  return { content: url, tags: [['imeta', `url ${url}`, `m ${media.type}`, `waveform ${waveform.join(' ')}`, `duration ${Math.round(duration)}`]] };
}

/** Links an Ankh account that's here to a Nostr one, and takes that back. */
export function useNostrLinking() {
  const { nostr } = useNostr();
  const { config } = useAppContext();
  const { users } = useCurrentUser();
  const { logins, addLogin, removeLogin } = useNostrLogin();
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const publishAs = usePublishAs();
  const accounts = useNostrAccounts();

  return useMemo(() => {
    /** Logs a derived account out again, once nothing is posted to it. */
    const forget = (identity: string) => {
      const before = accounts[identity];
      setNostrAccountOf(identity, undefined);
      if (!before?.derived) return;
      for (const login of logins) if (login.pubkey === before.pubkey) removeLogin(login.id);
    };

    const sign = async (identity: string, { pubkey, signer }: Signing): Promise<NostrLink> => {
      const event = await signer.signEvent(linkTemplate(identity)).catch((e: unknown) => {
        throw new NostrSigningError(e);
      });
      if (event.pubkey !== pubkey) throw new NostrSigningError('The signer signed as another account');
      return { identity, pubkey, record: await engine.linkNostr(identity, event, relays) };
    };

    /** Says on Nostr who a derived account is, if it hasn't been said. */
    const introduce = async (signing: Signing, profile: ProfileBody): Promise<void> => {
      const list = await fetchFreshEvent(nostr, { kinds: [10002], authors: [signing.pubkey] });
      if (!list) {
        await publishAs(signing, {
          kind: 10002, content: '',
          tags: APP_RELAYS.relays.map(({ url, read, write }) => (read && write ? ['r', url] : ['r', url, write ? 'write' : 'read'])),
        });
      }
      await mirror(signing, profile);
    };

    const mirror = async (signing: Signing, profile: ProfileBody, past: ProfileBody = {}): Promise<void> => {
      const before = await fetchFreshEvent(nostr, { kinds: [0], authors: [signing.pubkey] });
      let fields: Record<string, unknown> = {};
      try {
        fields = JSON.parse(before?.content ?? '{}') as Record<string, unknown>;
      } catch {
        // It's written anew.
      }
      const now = metadataOf(profile);
      // What was taken out goes there too. The rest may have been said on Nostr.
      for (const name of Object.keys(metadataOf(past))) if (!(name in now)) delete fields[name];
      const content = JSON.stringify({ ...fields, ...now });
      if (content !== before?.content) await publishAs(signing, { kind: 0, content, tags: before?.tags.filter(([name]) => name !== 'client' && name !== 'imeta') ?? [] });
    };

    /** The Nostr account that an Ankh account's own secret makes. */
    const ownKey = async (identity: string) => {
      const secretKey = hexToBytes(await engine.nostrKey(identity));
      return { secretKey, pubkey: getPublicKey(secretKey) };
    };

    return {
      ownPubkey: async (identity: string) => (await ownKey(identity)).pubkey,

      /** Links a Nostr account in place of any other: one that Ditto is logged in to, or with `own`, the one that the Ankh account's secret makes. */
      link: async (identity: string, which: { pubkey: string } | 'own'): Promise<void> => {
        let signing: Signing;
        let derived = false;
        let login: ReturnType<typeof NLogin.fromNsec> | undefined;
        if (which === 'own') {
          const { secretKey, pubkey } = await ownKey(identity);
          signing = { pubkey, signer: new NSecSigner(secretKey) };
          derived = accounts[identity]?.pubkey === pubkey ? !!accounts[identity].derived : false;
          if (!logins.some((l) => l.pubkey === pubkey)) {
            derived = true;
            login = NLogin.fromNsec(nip19.nsecEncode(secretKey));
          }
        } else {
          signing = users.find((u) => u.pubkey === which.pubkey) ?? (() => { throw new Error('Not logged in to that Nostr account'); })();
          derived = accounts[identity]?.pubkey === which.pubkey && !!accounts[identity].derived;
        }

        keepNostrLink(client, identity, await sign(identity, signing));

        if (accounts[identity] && accounts[identity].pubkey !== signing.pubkey) forget(identity);
        if (login) {
          // It isn't a new user, so nothing is asked or set up, and Ditto stays as it looks now.
          markSyncDone(config.appId, login.pubkey);
          if (logins.length === 0) keepConfigFor(login.pubkey);
          addLogin(login);
        }
        // A relay that lost the link may have lost the profile too, so one that follows the Nostr account's is looked at again.
        const follows = accounts[identity]?.pubkey === signing.pubkey && accounts[identity].profileOf !== undefined;
        setNostrAccountOf(identity, { pubkey: signing.pubkey, post: true, ...(derived ? { derived } : {}), ...(follows ? { profileOf: 0 } : {}) });

        if (which === 'own') {
          const profile = client.getQueryData<AnkhRecord | null>(profileKey(identity));
          // It's linked whether or not this works, and saving the profile does it again.
          void introduce(signing, (profile && asProfile(profile)) || {}).catch((e) => console.warn('The Nostr account has no profile yet:', e));
        }
      },

      unlink: async (identity: string): Promise<void> => {
        const [link] = await engine.nostrLinks([identity], relays);
        if (link) await engine.publish(identity, { kind: DELETION_KIND, body: { addresses: [uriOf(link.record)] } }, relays);
        keepNostrLink(client, identity, null);
        forget(identity);
      },

      /** Has the profile of a derived account say the same as the Ankh one, which is where it's changed. `past` is what that said before. */
      mirrorProfile: async (identity: string, profile: ProfileBody, past: ProfileBody): Promise<void> => {
        const account = accounts[identity];
        const signing = account?.derived && users.find((u) => u.pubkey === account.pubkey);
        if (signing) await mirror(signing, profile, past);
      },

      forget,
    };
  }, [nostr, config.appId, users, logins, addLogin, removeLogin, relays, client, publishAs, accounts]);
}

/** Settings belong to a Nostr account once there is one, so the first one takes over those that are there. */
function keepConfigFor(pubkey: string): void {
  try {
    const kept = localStorage.getItem(APP_CONFIG_STORAGE_KEY);
    const own = accountScopedKey(APP_CONFIG_STORAGE_KEY, pubkey);
    if (kept !== null && localStorage.getItem(own) === null) localStorage.setItem(own, kept);
  } catch {
    // Then it starts with the default ones.
  }
}

const NOBODY: string[] = [];

/** Keeps note of which accounts here go together. For one place in the app that's always there. */
export function useNostrLinkUpkeep(): void {
  const { forget } = useNostrLinking();
  const { users } = useCurrentUser();
  const { accounts, ready } = useAnkhAccounts();
  const all = useNostrAccounts();

  // An account that was logged out takes the Nostr one that was made from its secret along.
  const gone = ready ? Object.keys(all).find((identity) => !accounts.some((a) => a.identity === identity)) : undefined;
  useEffect(() => {
    if (gone) forget(gone);
  }, [gone, forget]);

  // Two that were linked on another device are one person here too, once both are logged in.
  const unknown = useMemo(() => (users.length > 0 ? accounts.map((a) => a.identity).filter((identity) => !all[identity]) : NOBODY), [users.length, accounts, all]);
  const links = useNostrLinksOf(unknown);
  useEffect(() => {
    for (const identity of unknown) {
      const linked = users.find((u) => links.get(identity) === u.pubkey);
      if (linked) setNostrAccountOf(identity, { pubkey: linked.pubkey, post: true });
    }
  }, [unknown, links, users]);
}
