import type { NostrEvent } from '@nostrify/nostrify';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { MAIN_PROTOCOL } from '@/ankh/accounts';
import type { AnkhFeedItem, useAnkhFeed } from '@/ankh/hooks/useAnkhFeed';
import { recordCopiedBy } from '@/ankh/lib/copies';
import { tryUriOfEvent } from '@/ankh/lib/subject';
import { mixByTime, mixByTurns, withoutCopies, type Mixed, type MixedItem, type Shown } from '@/lib/mixedTimeline';

interface NostrSide<N> {
  items: readonly N[];
  /** Milliseconds. */
  timeOf: (item: N) => number;
  keyOf: (item: N) => string;
  /** Its event, if it's of just one. */
  eventOf: (item: N) => NostrEvent | undefined;
  /** Its first page is still on its way. */
  isPending: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
  pageCount: number;
}

interface MixedFeed<N> {
  items: MixedItem<N, AnkhFeedItem>[];
  /** While there are no items: whether some may still come. */
  isPending: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  /** Changes with every page that came, from either side. */
  pageCount: number;
}

const ankhTime = (item: AnkhFeedItem) => item.time;
const ankhKey = (item: AnkhFeedItem) => item.key;

/** How long a feed that's opened waits for the posts of the network in front, when it has the other's. */
const HEAD_START_MS = 4_000;

/** Whether `feed` waits for the network in front, whose first page is still on its way. It does once, when it's opened. */
function useHeadStart(isPending: boolean, feed: string): boolean {
  const [started, setStarted] = useState<string>();
  useEffect(() => {
    const timer = setTimeout(() => setStarted(feed), isPending ? HEAD_START_MS : 0);
    return () => clearTimeout(timer);
  }, [isPending, feed]);
  return isPending && started !== feed;
}

/** Whether the reader got past the first screen of `feed` while it had only Nostr's posts, as Ankh's were late or failed. */
function useReadOn(isAlone: boolean, feed: string): boolean {
  const [readOn, setReadOn] = useState<string>();
  useEffect(() => {
    if (!isAlone) return;
    const look = () => {
      if (window.scrollY > window.innerHeight) setReadOn(feed);
    };
    look();
    window.addEventListener('scroll', look, { passive: true });
    return () => window.removeEventListener('scroll', look);
  }, [isAlone, feed]);
  return readOn === feed;
}

/**
 * One feed out of a Nostr one and an Ankh one. Whichever is behind gets its
 * next page. When it's opened, the network in front has a head start, so that
 * its posts don't push down the other's a moment later; after that, a relay
 * that's down on one side doesn't hold up the other.
 *
 * `feed` is a name for this feed, which another one in its place hasn't.
 * `order` is `time` for newest first, or `turns` for a Nostr feed in an order
 * of its own. The callbacks on `nostr` must be stable.
 */
export function useMixedFeed<N>(
  feed: string,
  nostr: NostrSide<N>,
  ankh: ReturnType<typeof useAnkhFeed>,
  order: 'time' | 'turns',
  { keepNostr = false }: { keepNostr?: boolean } = {},
): MixedFeed<N> {
  // Nostr's posts don't wait for a page that failed, even while it's tried again.
  const ankhHasMore = ankh.hasNextPage && ankh.failureCount === 0;
  const { items, timeOf, keyOf, eventOf, hasNextPage } = nostr;
  const isWaiting = useHeadStart(MAIN_PROTOCOL === 'nostr' ? nostr.isPending && items.length === 0 : ankh.isLoading, feed);
  const readOn = useReadOn(items.length > 0 && (ankh.isLoading || ankh.failureCount > 0), feed);
  const mixed = useMemo((): Mixed<N, AnkhFeedItem> => {
    if (isWaiting) return { items: [] };
    const sides = [
      { items, timeOf, keyOf, hasMore: hasNextPage },
      { items: ankh.items, timeOf: ankhTime, keyOf: ankhKey, hasMore: ankhHasMore },
    ] as const;
    const keep = keepNostr || readOn;
    const all = order === 'time' ? mixByTime(...sides, keep) : mixByTurns(...sides, MAIN_PROTOCOL, keep);
    const shownBy = (i: MixedItem<N, AnkhFeedItem>): Shown => {
      // Who reposted a copy is worth a row, wherever the original is.
      if (i.protocol === 'ankh') return { uri: i.item.uri, original: i.item.reposts.length > 0 ? undefined : i.item.record?.source };
      const event = eventOf(i.item);
      return event ? { uri: tryUriOfEvent(event), original: recordCopiedBy(event) } : {};
    };
    return { ...all, items: withoutCopies(all.items, shownBy) };
  }, [items, timeOf, keyOf, eventOf, hasNextPage, ankh.items, ankhHasMore, order, keepNostr, readOn, isWaiting]);

  const { next } = mixed;
  const [fetchNostr, fetchAnkh] = [nostr.fetchNextPage, ankh.fetchNextPage];
  const fetchNextPage = useCallback(() => {
    if (next === 'nostr') void fetchNostr();
    if (next === 'ankh') void fetchAnkh();
  }, [next, fetchNostr, fetchAnkh]);

  return {
    items: mixed.items,
    isPending: nostr.isPending || ankh.isLoading,
    hasNextPage: next !== undefined,
    isFetchingNextPage: next === 'ankh' ? ankh.isFetchingNextPage : next === 'nostr' && nostr.isFetchingNextPage,
    fetchNextPage,
    pageCount: nostr.pageCount + (ankh.data?.pages.length ?? 0),
  };
}
