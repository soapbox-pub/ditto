// Copies what's posted on Nostr to the Ankh account that's linked to it. The
// event is the original and knows nothing of the copy, so whatever goes wrong
// here, the post is on Nostr as if there were no Ankh.

import type { Body } from '@ankh-protocol/ankh/record';
import type { NostrEvent } from '@nostrify/nostrify';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { useIntl } from 'react-intl';

import type { VoiceRecording } from '@/components/ComposeView';
import { useAppContext } from '@/hooks/useAppContext';
import type { AuthorResult } from '@/hooks/useAuthor';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { toast } from '@/hooks/useToast';
import { profileName } from '@/lib/getDisplayName';
import { IMETA_MEDIA_URL_REGEX } from '@/lib/mediaUrls';
import * as nip19 from '@/lib/nip19';
import { quoteOf } from '@/lib/noteTags';

import { setNostrAccountOf } from '../nostrAccounts';
import type { MediaBody } from '../lib/bodies';
import { MAX_MEDIA, takeMedia, type Written } from '../lib/compose';
import { describeAnkhError, describeNostrSigning, NostrSigningError } from '../lib/errors';
import { isRecord, nostrEventUri, nostrPersonUri, type SubjectSource } from '../lib/subject';
import { within } from '../lib/within';
import { useAnkhUser, useFrontProtocol } from './useAnkh';
import { useAnkhActions, type CopyOf } from './useAnkhActions';
import { useAnkhWriting } from './useAnkhWriting';
import { useChosenAccount, useNostrLinking } from './useNostrAccount';
import { ankhCopyKey, useFindAnkhVersion } from './useNostrCopies';
import { useFindAnkhLinks, useFindNostrLink, useNostrLink } from './useNostrLinks';

/** How long a copy waits to find out who and what on Ankh is the same as what it names. */
const FIND_MS = 4_000;

/** What was posted on Nostr, to copy. */
export interface PostedOnNostr {
  event: NostrEvent;
  /** The text as it was typed, without what was quoted. */
  text: string;
  /** The files that were attached, by the URLs that the text has for them. */
  files: ReadonlyMap<string, File>;
  sensitive: boolean;
  replyTo?: SubjectSource;
  quoted?: NostrEvent;
  /** What was recorded, if it's a voice message. */
  voice?: VoiceRecording;
  /** The same for each try, so that there's only ever one copy. */
  slot: string;
}

const PERSON_PATTERN = /nostr:((?:npub1|nprofile1)[02-9ac-hj-np-z]+)/gu;

function pubkeyIn(identifier: string): string | undefined {
  try {
    const { type, data } = nip19.decode(identifier);
    return type === 'npub' ? data : type === 'nprofile' ? data.pubkey : undefined;
  } catch {
    return undefined;
  }
}

/** Puts people's names where the text has their `nostr:npub1…`, which Nostr's apps turn into names and Ankh's don't. */
function namePeople(client: QueryClient, text: string): { text: string; people: Map<string, string> } {
  const people = new Map<string, string>();
  const named = text.replace(PERSON_PATTERN, (whole, identifier: string) => {
    const pubkey = pubkeyIn(identifier);
    if (!pubkey) return whole;
    const known = profileName(client.getQueryData<AuthorResult>(['author', pubkey])?.metadata);
    const npub = nip19.npubEncode(pubkey);
    const name = `@${known ?? npub.slice(0, 12)}`;
    // Two people of one name in a post each need a text of their own.
    const own = people.has(name) && people.get(name) !== pubkey ? `${name} (${npub.slice(-4)})` : name;
    people.set(own, pubkey);
    return own;
  });
  return { text: named, people };
}

export function useAnkhCopying() {
  const intl = useIntl();
  const { me } = useAnkhUser();
  const { user } = useCurrentUser();
  const large = useAppContext().config.imageQuality !== 'compressed';
  const client = useQueryClient();
  const { about, attach, attachCopy, post, comment, remove } = useAnkhActions();
  const { previewOf, emojisIn, voiceOf } = useAnkhWriting();
  const findNostrLink = useFindNostrLink();
  const findAnkhLinks = useFindAnkhLinks();
  const findVersion = useFindAnkhVersion();
  const chosen = useChosenAccount();
  const isLinked = !!me && !!user && chosen?.pubkey === user.pubkey;

  // A relay that was emptied, as one is while Ankh is tested, no longer has the
  // link, and on another device it may have been put in place of this one.
  const { link } = useNostrLinking();
  const { link: linked, isLoading, isError } = useNostrLink(me);
  const isUnlinked = useFrontProtocol() === 'nostr' && !!me && !!user && !isLoading && !isError && linked?.pubkey !== user.pubkey;
  const [isRelinking, setRelinking] = useState(false);
  const relink = useCallback(async () => {
    if (!me || !user) return;
    setRelinking(true);
    try {
      await link(me, { pubkey: user.pubkey });
    } catch (e) {
      toast({ ...(e instanceof NostrSigningError ? describeNostrSigning(intl, e) : { title: describeAnkhError(intl, e) }), variant: 'destructive' });
    } finally {
      setRelinking(false);
    }
  }, [intl, me, user, link]);

  const copying = useMemo(() => {
    /** The same on Ankh as something that was answered or quoted, if it's there. */
    const sameOnAnkh = async (source: SubjectSource): Promise<SubjectSource> =>
      (isRecord(source) || source instanceof URL || typeof source === 'string' ? source : (await within(FIND_MS, findVersion(source))) ?? source);

    /** Uploads what the text shows, but for apps. What can't be stays a link. */
    const mediaIn = async (text: string, files: PostedOnNostr['files']): Promise<[string, MediaBody][]> => {
      const urls = [...new Set([...files.keys(), ...[...text.matchAll(new RegExp(IMETA_MEDIA_URL_REGEX.source, 'gi'))].map((m) => m[0])])];
      const shown = urls.filter((url) => text.includes(url) && !/\.xdc(?:\?|$)/i.test(url)).slice(0, MAX_MEDIA);
      const found = await Promise.allSettled(shown.map(async (url): Promise<[string, MediaBody]> => {
        const file = files.get(url);
        return [url, await (file ? attach(file, { large }) : attachCopy(url))];
      }));
      return found.flatMap((f) => (f.status === 'fulfilled' ? [f.value] : []));
    };

    const write = async ({ text, files, sensitive, quoted, voice }: PostedOnNostr): Promise<Written> => {
      if (voice) return { text: '', media: [await voiceOf(voice)] };
      const own = quoted ? text.replace(quoteOf(quoted).uri, '') : text;
      const { text: raw, media } = takeMedia(own, await mediaIn(own, files));
      const { text: named, people } = namePeople(client, raw);
      const [picked, emojis, preview, quote] = await Promise.all([
        Promise.all([...people].map(async ([name, pubkey]) => [name, (await within(FIND_MS, findAnkhLinks(pubkey)))?.[0]?.identity ?? nostrPersonUri(pubkey)] as const)),
        emojisIn(named),
        media.length === 0 && !quoted ? previewOf(named) : undefined,
        quoted && sameOnAnkh(quoted),
      ]);
      return {
        text: named, picked: new Map(picked), media: media as unknown as Body[], emojis, preview,
        labels: sensitive ? ['sensitive'] : [],
        ...(quote ? { quote: about(quote) } : {}),
      };
    };

    return {
      /** Whether posts are copied, or could be: undefined if they couldn't. */
      copies: isLinked ? chosen?.post : undefined,
      setCopies: (post: boolean) => {
        if (me && chosen) setNostrAccountOf(me, { ...chosen, post });
      },

      /** Publishes a copy of what was just posted. */
      copy: async (posted: PostedOnNostr): Promise<void> => {
        const { event, replyTo, slot } = posted;
        if (!me) throw new Error('Nobody is logged in to Ankh');
        // On another device, someone may have linked another account since.
        if ((await findNostrLink(me))?.pubkey !== event.pubkey) throw new Error('That Nostr account is no longer linked');
        const copy: CopyOf = { source: nostrEventUri(event.id), published: new Date(event.created_at * 1000).toISOString(), slot };
        const [written, parent] = await Promise.all([write(posted), replyTo && sameOnAnkh(replyTo)]);
        const record = await (parent ? comment(about(parent), written, copy) : post(written, copy));
        client.setQueryData(ankhCopyKey(event.id), record);
      },

      /**
       * Deletes the copy of an event that was deleted, if there is one. Gives
       * false if it stays, as it's from an account that isn't logged in here.
       */
      uncopy: async (event: NostrEvent): Promise<boolean> => {
        // Whoever isn't on Ankh here may never have been, so it's nothing to them if nobody can tell.
        const record = await (isLinked ? findVersion(event) : findVersion(event).catch(() => undefined));
        // An original stays when its copy goes.
        if (record?.source !== nostrEventUri(event.id)) return true;
        if (record.author !== me) return false;
        await remove(record);
        client.setQueryData(ankhCopyKey(event.id), null);
        return true;
      },
    };
  }, [me, large, client, isLinked, chosen, about, attach, attachCopy, post, comment, remove, previewOf, emojisIn, voiceOf, findNostrLink, findAnkhLinks, findVersion]);

  return { ...copying, isUnlinked, relink, isRelinking };
}
