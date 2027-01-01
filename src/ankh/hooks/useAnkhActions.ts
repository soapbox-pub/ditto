// Everything a user does on Ankh. Each shows at once, and is taken back if no
// relay accepts it.

import { isIdentity } from '@ankh-protocol/ankh/algs';
import { cidOf } from '@ankh-protocol/ankh/codec';
import {
  COMMENT_KIND, DELETION_KIND, FOLLOW_KIND, HOMES_KIND, MUTE_KIND, POST_KIND, PROFILE_KIND, REACTION_DEFINITION, REACTION_KIND, REPORT_KIND, REPOST_DEFINITION, REPOST_KIND,
  FOLLOW_DEFINITION, slotFrom, type Definition,
} from '@ankh-protocol/ankh/kinds';
import { isAddressable, uriOf, type AnkhRecord, type Body } from '@ankh-protocol/ankh/record';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useIntl } from 'react-intl';

import { useCurrentUser } from '@/hooks/useCurrentUser';
import { toast } from '@/hooks/useToast';

import { AnkhEngineError, engine } from '../engine';
import type { AnkhDraft, PublishOptions } from '../engine/types';
import { POLL_KIND, POLL_VOTE_DEFINITION, POLL_VOTE_KIND, USER_STATUS_KIND } from '../kinds/definitions';
import { attachFile, attachUrl, emojiFrom, uploaderFor } from '../lib/attach';
import { asReaction, asRepost, type EmojiBody, type ProfileTabBody } from '../lib/bodies';
import { commentBody, newSlot, peopleIn, postBody, type Written } from '../lib/compose';
import { describeAnkhError } from '../lib/errors';
import { homesNow } from '../lib/homes';
import { publishTabs } from '../lib/profileTabs';
import { publishLooks } from '../lib/publishLooks';
import { subjectOf, type Subject, type SubjectSource } from '../lib/subject';
import { uploadForTheme, type LooksChange } from '../lib/theme';
import { useAnkhRelays, useAnkhUser } from './useAnkh';
import { followsKey } from './useAnkhFollows';
import { mutesKey } from './useAnkhMutes';
import { mineKey, profileKey, profileTabsKey, profileThemeKey, recordKey, statsKey, STATUS_SLOT, statusKey, type Mine, type Stats } from './useAnkhRecords';

/** The longest that a status may last. */
const STATUS_LASTS_MS = 30 * 24 * 60 * 60_000;

/** What a post is a copy of, and when that was posted. Its slot stays the same when it's tried again, so that there's only ever one. */
export interface CopyOf {
  source: string;
  published: string;
  slot: string;
}

/** The slot of a record that there's one of for each subject. */
const slotOf = (definition: Definition, author: string, body: Body): string => slotFrom(definition, { author, body }) ?? cidOf(body);

export function useAnkhActions() {
  const client = useQueryClient();
  const intl = useIntl();
  const relays = useAnkhRelays();
  const { me } = useAnkhUser();
  const nostrPubkey = useCurrentUser().user?.pubkey;

  return useMemo(() => {
    const send = async (draft: AnkhDraft, options: PublishOptions = {}): Promise<AnkhRecord> => {
      if (!me) throw new Error('Nobody is logged in to Ankh');
      const record = await engine.publish(me, draft, relays, { tell: peopleIn(draft.body), ...options });
      client.setQueryData(recordKey(uriOf(record)), record);
      return record;
    };

    const upload = () => {
      if (!me) throw new Error('Nobody is logged in to Ankh');
      return uploaderFor(me, relays);
    };

    const erase = async (records: AnkhRecord[]): Promise<void> => {
      const addresses = records.filter(isAddressable).map(uriOf);
      const ids = records.filter((e) => !isAddressable(e)).map((e) => e.id);
      await send({ kind: DELETION_KIND, body: { ...(addresses.length > 0 ? { addresses } : {}), ...(ids.length > 0 ? { ids } : {}) } }, { tell: records.flatMap((e) => peopleIn(e.body)) });
      for (const e of records) client.setQueryData(recordKey(uriOf(e)), null);
    };

    /** Shows a change to what's one's own at once, and takes it back if it fails. */
    const optimistic = async (uri: string, next: (before: Mine) => Mine, step: Partial<Stats>, act: () => Promise<AnkhRecord | void>, slot: keyof Mine): Promise<void> => {
      const [mine, stats] = [mineKey(me, uri), statsKey(uri)];
      await client.cancelQueries({ queryKey: mine });
      const [mineBefore, statsBefore] = [client.getQueryData<Mine>(mine), client.getQueryData<Stats>(stats)];
      client.setQueryData<Mine>(mine, next(mineBefore ?? {}));
      if (statsBefore) {
        client.setQueryData<Stats>(stats, {
          comments: statsBefore.comments,
          reposts: Math.max(0, statsBefore.reposts + (step.reposts ?? 0)),
          reactions: Math.max(0, statsBefore.reactions + (step.reactions ?? 0)),
        });
      }
      try {
        const record = await act();
        client.setQueryData<Mine>(mine, (now) => ({ ...now, [slot]: record ?? undefined }));
      } catch (e) {
        client.setQueryData(mine, mineBefore);
        client.setQueryData(stats, statsBefore);
        // Another device may have changed it since.
        void client.invalidateQueries({ queryKey: mine });
        throw e;
      }
    };

    /** Stands for a record until it's published. */
    const pretend = (kind: string, body: Body) => ({ kind, author: me!, body, published: new Date().toISOString() }) as AnkhRecord;

    const refreshLists = () => client.invalidateQueries({ queryKey: ['ankh', 'feed'] });

    const actions = {
      /** What a record is about, from whatever Ditto shows. */
      about: (source: SubjectSource): Subject => subjectOf(source, relays),
      /** Uploads a file that a record is to have. */
      attach: (file: File, options?: Parameters<typeof attachFile>[2]) => attachFile(file, upload(), options),
      /** Uploads a copy of a GIF or sticker. */
      attachCopy: (url: string) => attachUrl(url, upload()),
      /** A custom emoji from its name and picture, as records have it. */
      customEmoji: async (name: string, url: string) => emojiFrom(name, url, me!, upload()),

      async post(written: Written, copy?: CopyOf): Promise<AnkhRecord> {
        const record = await send({ kind: POST_KIND, slot: newSlot(), ...copy, body: postBody(written) });
        void refreshLists();
        return record;
      },
      async comment(parent: Subject, written: Written, copy?: CopyOf): Promise<AnkhRecord> {
        const record = await send({ kind: COMMENT_KIND, slot: newSlot(), ...copy, body: commentBody(parent, written) });
        // A copy's original is counted on its own network.
        if (!copy) client.setQueryData<Stats>(statsKey(parent.uri), (s) => (s ? { ...s, comments: s.comments + 1 } : s));
        void client.invalidateQueries({ queryKey: ['ankh', 'thread'] });
        void refreshLists();
        return record;
      },
      /** Asks a poll, in a post that quotes it, which is what feeds have. */
      async poll(question: string, options: string[], maxChoices: number, end: string | undefined, media: Body[] = []): Promise<AnkhRecord> {
        const poll = await send({
          kind: POLL_KIND,
          body: { content: question, options, ...(maxChoices > 1 ? { maxChoices } : {}), ...(end ? { end } : {}) },
        });
        return actions.post({ text: '', quote: actions.about(poll), media });
      },
      async vote(poll: AnkhRecord, choices: number[]): Promise<AnkhRecord> {
        const body = { subject: uriOf(poll), choices };
        const record = await send({ kind: POLL_VOTE_KIND, slot: slotOf(POLL_VOTE_DEFINITION, me!, body), body }, { tell: [poll.author] });
        void client.invalidateQueries({ queryKey: ['ankh', 'votes', uriOf(poll)] });
        return record;
      },
      async edit(record: AnkhRecord, body: Body): Promise<AnkhRecord> {
        const edited = await send({ kind: record.kind, slot: record.slot, published: record.published, source: record.source, body }, { replaces: record.id });
        void refreshLists();
        void client.invalidateQueries({ queryKey: ['ankh', 'thread'] });
        return edited;
      },
      async remove(record: AnkhRecord): Promise<void> {
        await erase([record]);
        void refreshLists();
        void client.invalidateQueries({ queryKey: ['ankh', 'thread'] });
      },

      /** Reacts with one emoji, in place of any other. Without one, takes the reaction back. */
      async react({ uri, author, ref }: Subject, chosen: string | EmojiBody | undefined, before: AnkhRecord | undefined): Promise<void> {
        if (chosen === undefined) {
          if (before) await optimistic(uri, (m) => ({ ...m, reaction: undefined }), { reactions: -1 }, () => erase([before]), 'reaction');
          return;
        }
        const reaction = typeof chosen === 'string' ? chosen : chosen.cid;
        // Those set by an app that shows more than one stay, but for the one shown here, the first.
        const rest = before ? (asReaction(before)?.reactions ?? []).slice(1).filter((r) => r !== reaction) : [];
        const emojis = [
          ...(typeof chosen === 'string' ? [] : [chosen]),
          ...(before ? (asReaction(before)?.emojis ?? []).filter((e) => rest.includes(e.cid)) : []),
        ];
        const body = {
          subject: uri,
          reactions: [reaction, ...rest],
          ...(emojis.length > 0 ? { emojis: emojis as unknown as Body[] } : {}),
          ...(author ? { mentions: [author] } : {}),
          ...(ref ? { refs: [ref] } : {}),
        } as unknown as Body;
        await optimistic(uri, (m) => ({ ...m, reaction: pretend(REACTION_KIND, body) }), { reactions: before ? 0 : 1 }, () => send({
          kind: REACTION_KIND, slot: slotOf(REACTION_DEFINITION, me!, body), ...(before ? { published: before.published } : {}), body,
        }, { replaces: before?.id ?? null }), 'reaction');
      },
      async repost({ uri, author, ref }: Subject): Promise<void> {
        const body = { subject: uri, ...(author ? { mentions: [author] } : {}), ...(ref ? { refs: [ref] } : {}) } as unknown as Body;
        await optimistic(uri, (m) => ({ ...m, repost: pretend(REPOST_KIND, body) }), { reposts: 1 }, () => send({ kind: REPOST_KIND, slot: slotOf(REPOST_DEFINITION, me!, body), body }), 'repost');
        void refreshLists();
      },
      async unrepost(repost: AnkhRecord): Promise<void> {
        await optimistic(asRepost(repost)!.subject, (m) => ({ ...m, repost: undefined }), { reposts: -1 }, () => erase([repost]), 'repost');
        void refreshLists();
      },

      /** Follows someone, by their DID or their `nostr:npub1…`. */
      async follow(person: string): Promise<void> {
        const onAnkh: boolean = isIdentity(person);
        // Says where they are, so that one's own homes can get what they publish (spec 13 §4.1).
        const homes = onAnkh ? (await homesNow(person, relays)).slice(0, 4) : [];
        const body: Body = { subject: person, ...(homes.length > 0 ? { refs: [{ uri: person, relays: homes }] } : {}) };
        const record = await send({ kind: FOLLOW_KIND, slot: slotOf(FOLLOW_DEFINITION, me!, body), body }, { tell: onAnkh ? [person] : [] });
        client.setQueryData<AnkhRecord[]>(followsKey(me), (list = []) => [record, ...list.filter((e) => e.slot !== record.slot)]);
        void client.invalidateQueries({ queryKey: ['ankh', 'followers', person] });
      },
      async unfollow(follow: AnkhRecord): Promise<void> {
        await erase([follow]);
        client.setQueryData<AnkhRecord[]>(followsKey(me), (list = []) => list.filter((e) => e.slot !== follow.slot));
        void client.invalidateQueries({ queryKey: ['ankh', 'followers'] });
      },

      /** Mutes a person, or a thread by the URI of its first post. */
      async mute(subject: string): Promise<void> {
        const record = await send({ kind: MUTE_KIND, slot: newSlot(), body: { subject } }, { homesOnly: true, tell: [] });
        client.setQueryData<AnkhRecord[]>(mutesKey(me), (list = []) => [record, ...list]);
      },
      async unmute(mutes: AnkhRecord[]): Promise<void> {
        if (mutes.length > 0) await erase(mutes);
        client.setQueryData<AnkhRecord[]>(mutesKey(me), (list = []) => list.filter((e) => !mutes.some((m) => m.slot === e.slot)));
      },

      /** Tells the operators of relays, who alone get to see it, about something. */
      async report(subject: string, id: string | undefined, reason: string, content: string): Promise<void> {
        const to = await engine.operators(relays);
        if (to.length === 0) throw new AnkhEngineError({ code: 'no-operator', message: 'The relays name nobody to report to' });
        await send({
          kind: REPORT_KIND, slot: newSlot(),
          body: { to, subject, reason, ...(content ? { content } : {}), ...(id ? { refs: [{ uri: subject, id }] } : {}) },
        }, { tell: to });
      },

      /** Tells others which relays to find one on. `files` are those for files alone, which come last (spec 13 §1). */
      async setHomes(homes: string[], files: string[]): Promise<void> {
        await send({ kind: HOMES_KIND, slot: '', body: { relays: [...homes, ...files] } });
      },

      async setProfile(body: Body, before: AnkhRecord | undefined): Promise<void> {
        const record = await send({ kind: PROFILE_KIND, slot: '', ...(before ? { published: before.published } : {}), body }, before ? { replaces: before.id } : {});
        client.setQueryData(profileKey(me!), record);
      },
      /** Changes the theme of one's profile, the shape of one's avatar, or both. */
      async setLooks(change: LooksChange): Promise<void> {
        if (!me) throw new Error('Nobody is logged in to Ankh');
        client.setQueryData(profileThemeKey(me), await publishLooks(me, change, relays, nostrPubkey));
      },
      /** Changes the tabs of one's profile. */
      async setTabs(tabs: ProfileTabBody[]): Promise<void> {
        if (!me) throw new Error('Nobody is logged in to Ankh');
        client.setQueryData(profileTabsKey(me), await publishTabs(me, tabs, relays));
      },
      /** Says what one is up to, until something else is said, or for as long as a status may last. Without words, takes it back. */
      async setStatus(content: string): Promise<void> {
        const draft = { kind: USER_STATUS_KIND, slot: STATUS_SLOT };
        if (content) {
          const record = await send({ ...draft, body: { content }, lasts: STATUS_LASTS_MS });
          client.setQueryData(statusKey(me!), record);
        } else {
          await erase([{ ...draft, author: me!, body: {} } as AnkhRecord]);
          client.setQueryData(statusKey(me!), null);
        }
      },
      /** Uploads a font or picture for a theme, and gives its URL. */
      attachToTheme: (file: File) => uploadForTheme(file, upload()),
    };

    /** Runs an action, and says why if it fails. */
    const attempt = async (act: () => Promise<unknown>): Promise<boolean> => {
      try {
        await act();
        return true;
      } catch (e) {
        toast({ title: describeAnkhError(intl, e), variant: 'destructive' });
        return false;
      }
    };

    return { ...actions, attempt };
  }, [client, intl, relays, me, nostrPubkey]);
}
