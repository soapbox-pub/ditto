import type { NostrEvent } from '@nostrify/nostrify';
import { useCallback, useMemo } from 'react';

import type { AnkhFeedItem, useAnkhFeed } from '@/ankh/hooks/useAnkhFeed';
import { recordCopiedBy } from '@/ankh/lib/copies';
import { tryUriOfEvent } from '@/ankh/lib/subject';
import { mixByTime, mixByTurns, withoutCopies, type MixedItem, type Shown } from '@/lib/mixedTimeline';

interface NostrSide<N> {
  items: readonly N[];
  /** Milliseconds. */
  timeOf: (item: N) => number;
  keyOf: (item: N) => string;
  /** Its event, if it's of just one. */
  eventOf: (item: N) => NostrEvent | undefined;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
  pageCount: number;
}

interface MixedFeed<N> {
  items: MixedItem<N, AnkhFeedItem>[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  /** Changes with every page that came, from either side. */
  pageCount: number;
}

const ankhTime = (item: AnkhFeedItem) => item.time;
const ankhKey = (item: AnkhFeedItem) => item.key;

/**
 * One feed out of a Nostr one and an Ankh one. Whichever is behind gets its
 * next page, and the feed is there as soon as either is, so a relay that's
 * down on one side doesn't hold up the other.
 *
 * `order` is `time` for newest first, or `turns` for a Nostr feed in an order
 * of its own. The callbacks on `nostr` must be stable.
 */
export function useMixedFeed<N>(
  nostr: NostrSide<N>,
  ankh: ReturnType<typeof useAnkhFeed>,
  order: 'time' | 'turns',
  { keepNostr = false }: { keepNostr?: boolean } = {},
): MixedFeed<N> {
  // A page that failed isn't asked for again until the feed is refreshed.
  const ankhHasMore = ankh.hasNextPage && !ankh.isFetchNextPageError;
  const { items, timeOf, keyOf, eventOf, hasNextPage } = nostr;
  const mixed = useMemo(() => {
    const sides = [
      { items, timeOf, keyOf, hasMore: hasNextPage },
      { items: ankh.items, timeOf: ankhTime, keyOf: ankhKey, hasMore: ankhHasMore },
    ] as const;
    const all = order === 'time' ? mixByTime(...sides, keepNostr) : mixByTurns(...sides);
    const shownBy = (i: MixedItem<N, AnkhFeedItem>): Shown => {
      // Who reposted a copy is worth a row, wherever the original is.
      if (i.protocol === 'ankh') return { uri: i.item.uri, original: i.item.reposts.length > 0 ? undefined : i.item.record?.source };
      const event = eventOf(i.item);
      return event ? { uri: tryUriOfEvent(event), original: recordCopiedBy(event) } : {};
    };
    return { ...all, items: withoutCopies(all.items, shownBy) };
  }, [items, timeOf, keyOf, eventOf, hasNextPage, ankh.items, ankhHasMore, order, keepNostr]);

  const { next } = mixed;
  const [fetchNostr, fetchAnkh] = [nostr.fetchNextPage, ankh.fetchNextPage];
  const fetchNextPage = useCallback(() => {
    if (next === 'nostr') void fetchNostr();
    if (next === 'ankh') void fetchAnkh();
  }, [next, fetchNostr, fetchAnkh]);

  return {
    items: mixed.items,
    hasNextPage: next !== undefined,
    isFetchingNextPage: next === 'ankh' ? ankh.isFetchingNextPage : next === 'nostr' && nostr.isFetchingNextPage,
    fetchNextPage,
    pageCount: nostr.pageCount + (ankh.data?.pages.length ?? 0),
  };
}
