import { useNostr } from '@nostrify/react';
import type { NostrEvent, NostrFilter } from '@nostrify/nostrify';
import { useInfiniteQuery, useQueryClient, type InfiniteData, type QueryKey } from '@tanstack/react-query';
import { useAppContext } from './useAppContext';
import { useCurrentUser } from './useCurrentUser';
import { useFeedSettings } from './useFeedSettings';
import { useMyAnkhFollows } from '@/ankh/hooks/useAnkhFollows';
import { useFollowList } from './useFollowActions';
import { useLoveList } from './useLoveList';
import { useMutedAuthorFilter } from './useMutedAuthorFilter';
import { parseAuthorEvent } from './useAuthor';
import { useNostrStorage } from './useNostrStorage';
import { useIsScrollRestore } from './useIsScrollRestore';
import { useDiscoverAuthors } from './useDiscoverAuthors';
import { useDiscoverSort } from './useDiscoverSort';
import { feedSnapshotOptions, usePersistFeedSnapshot } from './useFeedSnapshot';
import { getEffectiveRelays } from '@/lib/appRelays';
import { DISCOVER_RELAYS, discoverSearch } from '@/lib/discoverNetwork';
import { getEnabledFeedKinds } from '@/lib/extraKinds';
import { fetchFeedPage, type FeedCursor } from '@/lib/feedPager';
import { getReadRelayUrls } from '@/lib/relayHealth';
import { withoutBlockedRelays } from '@/lib/relayPolicy';
import { routeReadRelays } from '@/lib/reqRoutes';
import {
  getPaginationCursor,
  takeFeedPage,
  isRepostKind,
  isReactionKind,
  isZapKind,
  buildFeedItems,
  dedupeFeedItems,
  excludeReplies,
  type FeedItem,
} from '@/lib/feedUtils';
import { isHiddenFromPublicFeeds } from '@/lib/nsfw';
import { getStorageKey } from '@/lib/storageKey';
import type { FeedSnapshotRef } from '@/lib/feedSnapshot';

const PAGE_SIZE = 15;

/**
 * Over-fetch multiplier: when client-side reply filtering is active, we ask
 * the relay for more events than `PAGE_SIZE` to compensate for events that
 * will be discarded. This prevents large time gaps in the visible feed.
 */
const OVER_FETCH_MULTIPLIER = 3;

// Re-export FeedItem for backwards compatibility
export type { FeedItem };

/** Extended FeedItem with pagination metadata. */
interface FeedPage {
  items: FeedItem[];
  /** The oldest timestamp from the raw relay query (before deduplication) for pagination. */
  oldestQueryTimestamp: number;
  /** Number of valid events returned by the relay (before client-side filtering). */
  rawCount: number;
  /** Param for the next page, or undefined at the end of the feed. */
  nextPageParam?: FeedPageParam;
}

/** A timestamp cursor, or per-relay cursors for the follows and loved feeds. */
type FeedPageParam = number | FeedCursor;

interface UseFeedOptions {
  /** Override the kinds list instead of using feed settings. Used by kind-specific pages. */
  kinds?: number[];
  /** Additional tag filters to apply (e.g. `{ '#m': ['application/x-webxdc'] }`). */
  tagFilters?: Record<string, string[]>;
  /**
   * Apply `sort:hot` to the Global tab even on kind-specific pages. Keeps spam
   * and low-quality events out of easy view on curated kind feeds (Articles,
   * Highlights) the same way the homepage Global tab does, unless the user
   * switched Discover to Rising or Latest.
   */
  hotGlobal?: boolean;
  /** Whether the query should run (default: true). */
  enabled?: boolean;
  /** Save the feed on the device and start from it on the next launch (home feed). */
  snapshot?: FeedSnapshotRef;
}

/**
 * Hook to fetch the Discover (`global`), followed, loved, or communities feed
 * with infinite scroll pagination. Discover is limited to the viewer's
 * friends-of-friends network (see {@link useDiscoverAuthors}).
 */
export function useFeed(tab: 'follows' | 'loved' | 'global' | 'communities', options?: UseFeedOptions) {
  const { nostr } = useNostr();
  const queryClient = useQueryClient();
  const { user } = useCurrentUser();
  const { config } = useAppContext();
  const { data: followData } = useFollowList();
  const followList = followData?.pubkeys;
  // These come from other relays, maybe after the feed: it's asked for again with them.
  const { pubkeys: followedOnAnkh } = useMyAnkhFollows();
  // Loved people (kind 15683 Love List) power the dedicated Loved tab.
  // `lovedPubkeys` resolves to [] (never errors) on a relay miss, so it can't
  // block the feed. Like the follow list, it's excluded from the query key —
  // love mutations explicitly invalidate ['feed'].
  const { lovedPubkeys } = useLoveList();
  // Subtract muted pubkeys from the `authors` filter so muted posts never
  // cross the wire. Render-layer mute filters remain as defense in depth
  // (e.g. posts authored by an unmuted user that embed/mention a muted one).
  const { excludeMuted, mutedKey } = useMutedAuthorFilter();
  const { feedSettings } = useFeedSettings();
  const { store } = useNostrStorage();
  const isScrollRestore = useIsScrollRestore();
  const enabled = options?.enabled ?? true;
  const discover = useDiscoverAuthors(tab === 'global' && enabled);

  // Build the full kinds list from user settings, or use the override.
  // When replies are hidden, NIP-22 comment kinds (1111 / 1244) are dropped
  // from settings-derived queries entirely — every comment is a reply, so
  // fetching them only wastes bandwidth on events the filter discards.
  const settingsKinds = getEnabledFeedKinds(feedSettings);
  const allKinds = options?.kinds ??
    (feedSettings.followsFeedShowReplies ? settingsKinds : settingsKinds.filter((k) => k !== 1111 && k !== 1244));

  const tagFilters = options?.tagFilters;
  // The homepage Discover tab is hot-sorted for better content quality; kind
  // pages are chronological unless they opt into `hotGlobal` (e.g. Articles,
  // Highlights) to keep low-quality events out of easy view. Either follows
  // the user's Discover sort.
  const [discoverSort] = useDiscoverSort();
  const sortable = tab === 'global' && (!options?.kinds || !!options?.hotGlobal);
  const search = sortable ? discoverSearch(discoverSort) : undefined;

  // Stable key so queries re-run when settings change.
  const kindsKey = [...allKinds].sort().join(',');
  const tagFiltersKey = tagFilters ? JSON.stringify(tagFilters) : '';

  // For the follows tab, wait until the follow list is loaded before running any query.
  // Without this guard, the query falls through to the global branch while followList is still loading.
  // Allow query to run if not on follows tab, OR if follow list has loaded (even if empty).
  // The loved tab gates on the love list, and Discover on its network, the same way.
  const followsReady =
    tab === 'follows'
      // With only an Ankh account, there's a feed if it follows people on Nostr.
      ? followList !== undefined && (!!user || followList.length > 0)
      : tab === 'loved'
        ? !!user && lovedPubkeys !== undefined
        : tab === 'global'
          ? discover.authors !== undefined
          : true;

  // Load community pubkeys from localStorage
  const communityPubkeys = (() => {
    if (tab !== 'communities') return [];
    try {
      const dataStr = localStorage.getItem(getStorageKey(config.appId, 'communityData'));
      if (!dataStr) return [];
      
      const data = JSON.parse(dataStr);
      if (!data.names) return [];
      
      return Object.values(data.names).filter((pk): pk is string => typeof pk === 'string');
    } catch {
      return [];
    }
  })();

  /**
   * Fetch one page of an authors feed (follows, loved) with per-relay
   * cursors, so a slow relay's posts are never paged past.
   */
  async function fetchAuthorsPage(
    filter: NostrFilter,
    cursor: FeedCursor | undefined,
    signal: AbortSignal,
    toItems: (events: NostrEvent[], signal: AbortSignal) => Promise<FeedItem[]>,
  ): Promise<FeedPage> {
    const readRelays = getReadRelayUrls(getEffectiveRelays(config.relayMetadata, config.useAppRelays, config.useUserRelays));
    const page = await fetchFeedPage({
      relays: withoutBlockedRelays(routeReadRelays([filter], readRelays)),
      relay: (url) => nostr.relay(url),
      filter,
      cursor,
      signal,
    });

    // Single-relay REQs skip the AppPool's local mirror, which keeps the
    // user's own events; save those here as a pool query would have.
    for (const ev of page.events) {
      if (ev.pubkey === user?.pubkey) void store.event(ev).catch(() => {});
    }

    return {
      items: await toItems(page.events, signal),
      oldestQueryTimestamp: page.cursor?.boundary ?? page.events.at(-1)?.created_at ?? Math.floor(Date.now() / 1000),
      rawCount: page.events.length,
      nextPageParam: page.cursor,
    };
  }

  // publishedEventSync reads this layout; keep the two in sync.
  const queryKey = ['feed', tab, user?.pubkey ?? '', kindsKey, tagFiltersKey, communityPubkeys.length, feedSettings.followsFeedShowReplies, mutedKey, options?.hotGlobal ?? false, tab === 'global' ? discover.key : '', search ?? '', ...(tab === 'follows' && followedOnAnkh.length > 0 ? [followedOnAnkh.join()] : [])];

  const query = useInfiniteQuery<FeedPage, Error, InfiniteData<FeedPage>, QueryKey, FeedPageParam | undefined>({
    // NOTE: followList is intentionally excluded from the query key
    // (see earlier comment). kindsKey IS included so the feed
    // refetches when the user changes feed kind settings. This is stable
    // on page load because feedSettings is read from localStorage
    // synchronously — the encrypted settings sync at ~5s only calls
    // updateConfig if values actually differ (NostrSync changed guard).
    queryKey,
    queryFn: async ({ pageParam }) => {
      const signal = AbortSignal.timeout(8000);
      const now = Math.floor(Date.now() / 1000);

      /** Seed the `['event', id]` query cache with events we already have in hand. */
      function cacheEvents(items: FeedItem[]): void {
        for (const { event } of items) {
          if (!queryClient.getQueryData(['event', event.id])) {
            queryClient.setQueryData(['event', event.id], event);
          }
        }
      }

      /** Unwrap, dedupe and reply-filter raw events, and seed the event cache. */
      async function toFeedItems(events: NostrEvent[], itemSignal: AbortSignal): Promise<FeedItem[]> {
        // Unwrap reposts / reactions / zaps so the target event renders
        // with the wrapper as an overlay header.
        let items = dedupeFeedItems(await buildFeedItems(events, nostr, itemSignal));
        // Filter replies if the user has disabled them
        if (!feedSettings.followsFeedShowReplies) {
          items = excludeReplies(items);
        }
        // Seed event cache so embedded note previews resolve instantly.
        cacheEvents(items);
        return items;
      }

      if (tab === 'communities' && communityPubkeys.length > 0) {
        // Communities feed — posts from community members with NIP-05 verification
        const fetchLimit = !feedSettings.followsFeedShowReplies ? PAGE_SIZE * OVER_FETCH_MULTIPLIER : PAGE_SIZE;
        const filter: Record<string, unknown> = { kinds: allKinds, authors: communityPubkeys, limit: fetchLimit, ...tagFilters };
        if (typeof pageParam === 'number') {
          filter.until = pageParam;
        }

        const rawEvents = await nostr.query(
          [filter as { kinds: number[]; authors: string[]; limit: number; until?: number }],
          { signal },
        );

        // Cursor from the unfiltered page, so the NIP-05 check can't move it.
        const { events, cursor } = takeFeedPage(rawEvents.filter((ev) => ev.created_at <= now), fetchLimit);

        // Get the community domain for verification
        let communityDomain = '';
        try {
          const communityStr = localStorage.getItem(getStorageKey(config.appId, 'community'));
          if (communityStr) {
            const community = JSON.parse(communityStr);
            communityDomain = community.domain;
          }
        } catch {
          // Fall through - no domain verification
        }

        // Fetch kind 0 metadata for all authors to verify NIP-05
        const authorPubkeys = [...new Set(events.map(e => e.pubkey))];
        const metadataEvents = await nostr.query(
          [{ kinds: [0], authors: authorPubkeys }],
          { signal },
        );

        // Seed the author query cache from the metadata we already fetched
        // for NIP-05 verification, so downstream useAuthor() calls are instant.
        // Only fills empty entries — but on a fresh page load the cache is
        // empty, so a stale relay copy could be seeded and marked fresh,
        // blocking useAuthor's guarded fetch. Prefer the newest of
        // {relay copy, local store} so a just-saved profile isn't downgraded.
        if (metadataEvents.length > 0) {
          const unseeded = metadataEvents.filter((meta) => !queryClient.getQueryData(['author', meta.pubkey]));
          const storedEvents = unseeded.length > 0
            ? await store.query([{ kinds: [0], authors: [...new Set(unseeded.map((e) => e.pubkey))] }])
            : [];
          const newestStored = new Map<string, NostrEvent>();
          for (const stored of storedEvents) {
            const current = newestStored.get(stored.pubkey);
            if (!current || stored.created_at > current.created_at) {
              newestStored.set(stored.pubkey, stored);
            }
          }

          for (const meta of unseeded) {
            const stored = newestStored.get(meta.pubkey);
            const newest = stored && stored.created_at > meta.created_at ? stored : meta;
            queryClient.setQueryData(['author', meta.pubkey], parseAuthorEvent(newest));
            // Persist the relay copy to IndexedDB (fire-and-forget) — the
            // store keeps the newest replaceable event itself.
            void store.event(meta);
          }
        }

        // Build map of pubkey -> NIP-05 identifier
        const nip05Map = new Map<string, string>();
        for (const meta of metadataEvents) {
          try {
            const content = JSON.parse(meta.content);
            if (content.nip05) {
              nip05Map.set(meta.pubkey, content.nip05.toLowerCase());
            }
          } catch {
            // Skip invalid metadata
          }
        }

        // Filter events to only show users with matching NIP-05 domain
        const filteredEvents = communityDomain 
          ? events.filter((ev) => {
              const nip05 = nip05Map.get(ev.pubkey);
              if (!nip05) return false;
              // Check if NIP-05 ends with @domain
              const expectedSuffix = `@${communityDomain}`;
              return nip05.endsWith(expectedSuffix);
            })
          : events; // Fallback if no domain found

        // Unwrap reposts / reactions / zaps so the target event renders
        // with the wrapper as an overlay header.
        const items = await buildFeedItems(filteredEvents, nostr, signal);

        let dedupedItems = dedupeFeedItems(items);

        // Filter replies if the user has disabled them
        if (!feedSettings.followsFeedShowReplies) {
          dedupedItems = excludeReplies(dedupedItems);
        }

        // Seed event cache so embedded note previews resolve instantly.
        // Authors, stats, and reactions are batched automatically by AppPool
        // when NoteCard components mount.
        cacheEvents(dedupedItems);

        return {
          items: dedupedItems,
          oldestQueryTimestamp: cursor,
          rawCount: filteredEvents.length,
          nextPageParam: filteredEvents.length ? cursor - 1 : undefined,
        };
      } else if (tab === 'loved' && user && lovedPubkeys !== undefined) {
        // Loved feed — posts and extra kinds from people on the user's Love
        // List (kind 15683), minus anyone also muted (mute wins). Reposts and
        // reactions are excluded: the Loved tab surfaces what loved people
        // post, not what they boost or react to.
        const lovedAuthors = excludeMuted(lovedPubkeys);

        // Empty love list — never query with an empty authors array (that
        // would match everyone). Render the empty state instead.
        if (lovedAuthors.length === 0) {
          return { items: [], oldestQueryTimestamp: now, rawCount: 0 };
        }

        const lovedKinds = allKinds.filter((k) => !isRepostKind(k) && !isReactionKind(k));
        const fetchLimit = !feedSettings.followsFeedShowReplies ? PAGE_SIZE * OVER_FETCH_MULTIPLIER : PAGE_SIZE;
        const filter: NostrFilter = { kinds: lovedKinds, authors: lovedAuthors, limit: fetchLimit, ...tagFilters };

        return fetchAuthorsPage(filter, pageParam as FeedCursor | undefined, signal, toFeedItems);
      } else if (tab === 'follows' && followList !== undefined && (user || followList.length > 0)) {
        // Follows feed — posts, reposts, and extra kinds from people you follow,
        // minus anyone you've also muted (mute wins, no wasted bandwidth).
        const filteredFollows = excludeMuted(followList);
        // If followList is empty (or fully muted), just query own posts
        const authors = user ? [...filteredFollows, user.pubkey] : filteredFollows;
        const fetchLimit = !feedSettings.followsFeedShowReplies ? PAGE_SIZE * OVER_FETCH_MULTIPLIER : PAGE_SIZE;
        const filter: NostrFilter = { kinds: allKinds, authors, limit: fetchLimit, ...tagFilters };

        return fetchAuthorsPage(filter, pageParam as FeedCursor | undefined, signal, toFeedItems);
      } else {
        // Discover feed — all enabled kinds except reposts / reactions / zaps,
        // which are too noisy across a network this size and require an extra
        // unwrap step. Users will see those overlays on the Follows tab.
        // A communities tab with no members lands here too, and stays empty.
        const discoverAuthors = tab === 'global' ? discover.authors : undefined;
        if (!discoverAuthors?.length) {
          return { items: [], oldestQueryTimestamp: now, rawCount: 0 };
        }

        const globalKinds = allKinds.filter((k) => !isRepostKind(k) && !isReactionKind(k) && !isZapKind(k));
        const filter: Record<string, unknown> = { kinds: globalKinds, authors: discoverAuthors, limit: PAGE_SIZE, ...tagFilters };
        if (search) {
          filter.search = search;
        }
        if (typeof pageParam === 'number') {
          filter.until = pageParam;
        }

        const rawEvents = await nostr.group(DISCOVER_RELAYS).query(
          [filter as { kinds: number[]; authors: string[]; limit: number; until?: number }],
          { signal },
        );

        const validEvents = rawEvents.filter((ev) => ev.created_at <= now);
        const oldestQueryTimestamp = getPaginationCursor(validEvents);

        const items = validEvents
          .filter((ev) => !isHiddenFromPublicFeeds(ev))
          .sort((a, b) => b.created_at - a.created_at)
          .map((ev) => ({ event: ev, sortTimestamp: ev.created_at }));

        // Seed event cache so embedded note previews resolve instantly.
        cacheEvents(items);

        return {
          items,
          oldestQueryTimestamp,
          rawCount: validEvents.length,
          nextPageParam: validEvents.length ? oldestQueryTimestamp - 1 : undefined,
        };
      }
    },
    // Set from the pre-filter page, since reply filtering may discard every
    // item without the relays being exhausted.
    getNextPageParam: (lastPage) => lastPage.nextPageParam,
    initialPageParam: undefined as number | undefined,
    enabled: enabled && followsReady,
    staleTime: 60 * 1000,
    // No refetchInterval — automatic background refetches cause the entire
    // feed to re-sort and jump.  Users can pull-to-refresh for fresh content.
    refetchOnWindowFocus: false,
    // Coming back from a post restores the scroll offset; refetching every
    // page underneath it would prepend new posts and shift the card the user
    // was reading. Fresh visits (Home tap, reload) still refetch when stale.
    refetchOnMount: !isScrollRestore,
    gcTime: 30 * 60 * 1000, // 30 min — don't GC feed data while the app is open
    placeholderData: (prev) => prev, // keep showing previous data during refetches
    ...feedSnapshotOptions<FeedPage, FeedPageParam | undefined>(options?.snapshot),
  });

  usePersistFeedSnapshot(options?.snapshot, queryKey, query);

  return query;
}
