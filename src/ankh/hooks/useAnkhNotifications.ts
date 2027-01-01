// What happened to the reader on Ankh (upstream's docs/feeds.md#notifications):
// what mentions them, whatever its kind, and follows of them.

import { FOLLOW_KIND } from '@ankh-protocol/ankh/kinds';
import type { Filter } from '@ankh-protocol/ankh/query';
import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

import { containsBlockedCodeword } from '@/lib/blockedTerms';

import { engine } from '../engine';
import type { AnkhPage } from '../engine/types';
import { asComment, asReaction, asRepost, timeOf } from '../lib/bodies';
import { useAnkhMuteFilter } from './useAnkhMuteFilter';
import { AUTHORS, keepPage } from './useAnkhRecords';
import { useAnkhRelays, useAnkhUser } from './useAnkh';

const PAGE_SIZE = 30;

export type AnkhNotificationType = 'follow' | 'reaction' | 'repost' | 'comment' | 'mention';

export interface AnkhNotification {
  key: string;
  type: AnkhNotificationType;
  /** The newest first. Several only for follows, and for reactions to and reposts of one thing. */
  records: AnkhRecord[];
  /** What of the reader's was reacted to or reposted. */
  uri?: string;
  time: number;
}

const authorIn = (uri: string | undefined): string | undefined => /^ankh:(did:key:[^/]+)\//.exec(uri ?? '')?.[1];

/** What a record is to the reader. Undefined if it claims to be about something of theirs that isn't. */
function typeFor(e: AnkhRecord, me: string): AnkhNotificationType | undefined {
  if (e.author === me) return undefined;
  if (e.kind === FOLLOW_KIND) return e.body.subject === me ? 'follow' : undefined;
  const passed = asReaction(e) ?? asRepost(e);
  if (passed) return authorIn(passed.subject) === me ? (asReaction(e) ? 'reaction' : 'repost') : undefined;
  if (authorIn(asComment(e)?.parent) === me) return 'comment';
  return Array.isArray(e.body.mentions) && e.body.mentions.includes(me) ? 'mention' : undefined;
}

// How far each account has read, on this device: Ankh has no kind for it.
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

const where = (me: string): Filter => ({ $or: [{ 'body.mentions': me }, { kind: FOLLOW_KIND, 'body.subject': me }] });

const notificationsKey = (me: string | undefined) => ['ankh', 'notifications', me ?? ''];

export function useAnkhNotifications() {
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const { me } = useAnkhUser();
  const until = useSyncExternalStore(subscribeRead, () => readUntil(me), () => '');

  const query = useInfiniteQuery({
    queryKey: notificationsKey(me),
    queryFn: async ({ pageParam }): Promise<AnkhPage> => {
      const homes = await engine.homes(me!, relays).catch(() => undefined);
      const page = await engine.query({
        where: pageParam ? { ...where(me!), published: { $lt: pageParam } } as Filter : where(me!),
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
    enabled: !!me && relays.length > 0,
    staleTime: 60_000,
  });

  const isMuted = useAnkhMuteFilter(useMemo(() => (query.data?.pages ?? []).flatMap((page) => page.records), [query.data?.pages]));
  const items = useMemo(() => {
    const groups = new Map<string, AnkhNotification>();
    const seen = new Set<string>();
    if (!me) return [];
    for (const e of query.data?.pages.flatMap((page) => page.records) ?? []) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      const type = typeFor(e, me);
      if (!type || isMuted(e) || containsBlockedCodeword(typeof e.body.content === 'string' ? e.body.content : undefined)) continue;
      const uri = type === 'reaction' || type === 'repost' ? (e.body.subject as string) : undefined;
      // What's of one day and one thing is one row.
      const key = type === 'comment' || type === 'mention' ? `ankh:${uriOf(e)}` : `ankh:${type}:${uri ?? ''}:${e.published.slice(0, 10)}`;
      const group = groups.get(key);
      if (group) group.records.push(e);
      else groups.set(key, { key, type, records: [e], uri, time: timeOf(e) });
    }
    return [...groups.values()];
  }, [query.data?.pages, me, isMuted]);

  const newest = items[0]?.records[0].published;
  const markAsRead = useCallback(() => {
    if (!me || !newest || newest <= readUntil(me)) return;
    try {
      localStorage.setItem(readKey(me), newest);
    } catch {
      // Then they're new again next time.
    }
    for (const listener of readListeners) listener();
  }, [me, newest]);

  return { ...query, me, items, hasUnread: !!newest && newest > until, readUntil: until, markAsRead };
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
