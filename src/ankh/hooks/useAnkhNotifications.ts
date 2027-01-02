// What happened to the reader on Ankh (upstream's docs/feeds.md#notifications):
// what mentions them, whatever its kind, and follows of them.

import { FOLLOW_KIND, REACTION_KIND, REPOST_KIND } from '@ankh-protocol/ankh/kinds';
import type { Filter } from '@ankh-protocol/ankh/query';
import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useEncryptedSettings, type EncryptedSettings } from '@/hooks/useEncryptedSettings';
import { useFollowList } from '@/hooks/useFollowActions';
import { containsBlockedCodeword } from '@/lib/blockedTerms';
import type { NotificationTypeKey } from '@/lib/notificationKinds';

import { engine } from '../engine';
import type { AnkhPage } from '../engine/types';
import { asComment, asReaction, asRepost, timeOf } from '../lib/bodies';
import { by } from '../lib/feedFilters';
import { authorIn } from '../lib/paths';
import { useNostrAccounts } from '../nostrAccounts';
import { useAnkhMuteFilter } from './useAnkhMuteFilter';
import { useMyAnkhFollows } from './useAnkhFollows';
import { AUTHORS, keepPage } from './useAnkhRecords';
import { useAnkhRelays, useAnkhUser } from './useAnkh';

const PAGE_SIZE = 30;

export type AnkhNotificationType = 'follow' | 'reaction' | 'repost' | 'comment' | 'mention';

export interface AnkhNotification {
  key: string;
  type: AnkhNotificationType;
  /** The newest first. Several only for follows, and for reactions to and reposts of one thing. */
  records: AnkhRecord[];
  /** What of the reader's was reacted to or reposted, and its record if that came along. */
  uri?: string;
  about?: AnkhRecord;
  time: number;
}

/** The setting that turns each type off. There's none for follows, which Nostr has no notifications of. */
const PREFERENCES = {
  reaction: 'reactions',
  repost: 'reposts',
  comment: 'comments',
  mention: 'mentions',
} satisfies Record<Exclude<AnkhNotificationType, 'follow'>, NotificationTypeKey>;

/** What a record is to the reader. Undefined if it claims to be about something of theirs that isn't. */
function typeFor(e: AnkhRecord, me: string): AnkhNotificationType | undefined {
  if (e.author === me) return undefined;
  if (e.kind === FOLLOW_KIND) return e.body.subject === me ? 'follow' : undefined;
  const passed = asReaction(e) ?? asRepost(e);
  if (passed) return authorIn(passed.subject) === me ? (asReaction(e) ? 'reaction' : 'repost') : undefined;
  if (authorIn(asComment(e)?.parent) === me) return 'comment';
  return Array.isArray(e.body.mentions) && e.body.mentions.includes(me) ? 'mention' : undefined;
}

// How far each account has read, on this device: Ankh has no kind for it. For
// someone who's on Nostr too, their settings there have it for their other ones.
const readKey = (me: string) => `ankh:read:${me}`;
const readListeners = new Set<() => void>();
const readUntil = (me: string | undefined): string => {
  try {
    return (me && localStorage.getItem(readKey(me))) || '';
  } catch {
    return '';
  }
};
const subscribeRead = (listener: () => void) => {
  readListeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    readListeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
};

/** What happened to `me`, but for the kinds that they turned `off`. */
const where = (me: string, off: string[] = []): Filter => ({
  $or: [
    { 'body.mentions': me, ...(off.length > 0 ? { kind: { $nin: off } } : {}) },
    { kind: FOLLOW_KIND, 'body.subject': me },
  ],
});

const notificationsKey = (me: string | undefined) => ['ankh', 'notifications', me ?? ''];

export function useAnkhNotifications() {
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const { me } = useAnkhUser();
  const { user } = useCurrentUser();
  const { settings, isLoading: isLoadingSettings } = useEncryptedSettings();
  const nostrAccounts = useNostrAccounts();
  const isSynced = !!user && !!me && nostrAccounts[me]?.pubkey === user.pubkey;
  const here = useSyncExternalStore(subscribeRead, () => readUntil(me), () => '');
  const elsewhere = (isSynced && settings?.ankhNotificationsCursor) || '';
  const until = isSynced && isLoadingSettings ? null : here > elsewhere ? here : elsewhere;

  // What they chose for their notifications holds for both networks.
  const preferences = settings?.notificationPreferences;
  const off = [
    ...(preferences?.reactions === false ? [REACTION_KIND] : []),
    ...(preferences?.reposts === false ? [REPOST_KIND] : []),
  ];
  const { identities, isLoaded: hasFollows } = useMyAnkhFollows();
  const { data: followList } = useFollowList();
  // As on Nostr, whoever follows nobody yet hears from everyone.
  const onlyFollowing = preferences?.onlyFollowing === true && identities.length + (followList?.pubkeys.length ?? 0) > 0;

  const query = useInfiniteQuery({
    queryKey: [...notificationsKey(me), off.join(), onlyFollowing ? identities.join() : 'all'],
    queryFn: async ({ pageParam }): Promise<AnkhPage> => {
      const homes = await engine.homes(me!, relays).catch(() => undefined);
      const what = onlyFollowing ? by(where(me!, off), identities, me) : where(me!, off);
      const page = await engine.query({
        where: pageParam ? { ...what, published: { $lt: pageParam } } as Filter : what,
        limit: PAGE_SIZE,
        include: [
          { where: { 'meta.uri': { $in: { $select: 'body.subject' } } } },
          ...AUTHORS,
        ] as unknown as { where: Filter }[],
      }, [...new Set([...(homes?.relays ?? []), ...relays])], me);
      keepPage(client, page);
      return page;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: ({ cursor }, _pages, last) => (cursor === last ? undefined : cursor),
    enabled: !!me && relays.length > 0 && (!onlyFollowing || (hasFollows && identities.length > 0)),
    staleTime: 60_000,
  });

  const isMuted = useAnkhMuteFilter(useMemo(() => (query.data?.pages ?? []).flatMap((page) => page.records), [query.data?.pages]));
  const items = useMemo(() => {
    const groups = new Map<string, AnkhNotification>();
    const seen = new Set<string>();
    if (!me) return [];
    const pages = query.data?.pages ?? [];
    const included = new Map(pages.flatMap((page) => page.included).map((e) => [uriOf(e), e]));
    for (const e of pages.flatMap((page) => page.records)) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      const type = typeFor(e, me);
      if (!type || (type !== 'follow' && preferences?.[PREFERENCES[type]] === false)) continue;
      if (isMuted(e) || containsBlockedCodeword(typeof e.body.content === 'string' ? e.body.content : undefined)) continue;
      const uri = type === 'reaction' || type === 'repost' ? (e.body.subject as string) : undefined;
      // One row for everyone who reacted to one thing, as on Nostr, and for a day's new followers.
      const key = uri ? `ankh:${type}:${uri}` : type === 'follow' ? `ankh:follow:${e.published.slice(0, 10)}` : `ankh:${uriOf(e)}`;
      const group = groups.get(key);
      if (group) group.records.push(e);
      else groups.set(key, { key, type, records: [e], uri, about: uri ? included.get(uri) : undefined, time: timeOf(e) });
    }
    return [...groups.values()];
  }, [query.data?.pages, me, isMuted, preferences]);

  const newest = items[0]?.records[0].published;
  const hasSettings = isSynced && !!settings;
  /** Marks all of them as read on this device. Gives what else has to be written to their settings on Nostr for their other ones, if anything. */
  const markAsRead = useCallback((): Partial<EncryptedSettings> | undefined => {
    if (!me || !newest) return undefined;
    if (newest > readUntil(me)) {
      try {
        localStorage.setItem(readKey(me), newest);
      } catch {
        // Then they're new again next time.
      }
      for (const listener of readListeners) listener();
    }
    return hasSettings && newest > elsewhere ? { ankhNotificationsCursor: newest } : undefined;
  }, [me, newest, hasSettings, elsewhere]);

  return {
    ...query,
    me,
    items,
    hasUnread: !!newest && until !== null && newest > until,
    /** When the newest that they've read was, or null while that isn't known. */
    readUntil: until,
    markAsRead,
  };
}

/** Keeps the notifications live. For one place in the app that's always there. */
export function useAnkhNotificationStream(): void {
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const { me } = useAnkhUser();
  useEffect(() => {
    if (!me) return;
    return engine.follow(where(me), relays, () => void client.invalidateQueries({ queryKey: notificationsKey(me) }), me);
  }, [me, relays, client]);
}
