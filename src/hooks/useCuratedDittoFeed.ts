import { useMemo } from 'react';
import { useNostr } from '@nostrify/react';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { NostrEvent } from '@nostrify/nostrify';

import { DITTO_RELAYS } from '@/lib/appRelays';
import { isWelcomeProfile, SAFE_SEARCH } from '@/lib/newcomerFilter';
import { parseAuthorEvent } from '@/hooks/useAuthor';
import { isWelcomeWork } from '@/hooks/useWelcomePeople';
import { decodeBlockVisual, hexToBytes, MEMORY_CARD_KIND } from '@/lib/memorycard';
import { isEncryptedSno, parseSno, SNO_KIND } from '@/lib/sno';
import { useIsScrollRestore } from '@/hooks/useIsScrollRestore';
import { feedSnapshotOptions, usePersistFeedSnapshot } from '@/hooks/useFeedSnapshot';
import type { FeedSnapshotRef } from '@/lib/feedSnapshot';

/**
 * Ditto's own kinds: the content the Ditto feed is here to show. Rare, and the
 * reason someone opens this tab rather than their follows.
 */
const DITTO_KINDS = [
  36787, // Music Tracks
  34139, // Music Playlists
  36767, // Themes
  37381, // Magic Decks
  3367,  // Color Moments
  37516, // Treasures
  7516,  // Treasures (Found Logs)
  30030, // Emoji Packs
  30009, // Badge Definitions
  10008, // Profile Badges
  30008, // Profile Badges (legacy)
  31124, // Blobbi
  33331, // 3D Objects (Simple Nostr Objects)
  38192, // Memory Cards
  2256,  // Tarot Readings
  2473,  // Bird Detections
  1853,  // Ocarina Songs
];

/**
 * Kinds there is simply a lot of: photos and polls go everywhere on Nostr, and
 * videos arrive in bulk imports. Worth showing, but not at the cost of the
 * kinds above — hence their own filter and a smaller slice of the page.
 */
const COMMON_KINDS = [
  20,    // Photos (NIP-68)
  21,    // Videos (NIP-71)
  22,    // Short Videos (NIP-71)
  34235, // Addressable Videos (NIP-71)
  34236, // Divines (addressable short videos)
  1068,  // Polls (NIP-88)
];

const WEBXDC_KIND = 1063;

/**
 * The common kinds share one diversity bucket, so a page can hold 20% of them
 * all told rather than 20% of each: photos, videos, divines and polls are four
 * content types, and left on their own caps they take four fifths of a page.
 */
export function curatedBucket(kind: number): string | undefined {
  return COMMON_KINDS.includes(kind) ? 'common' : undefined;
}

/** Most events one group contributes to a page. */
const PAGE_LIMIT = 20;
const COMMON_LIMIT = 10;

/**
 * The filters a page is built from. `distinct:author` applies per filter, so
 * each group is a slot an author can fill once per page. Without the split an
 * author gets one slot for everything, won by whatever they posted last: a
 * photo buries the ocarina song from an hour earlier, and a memory-card block
 * or an unreadable object spends the slot on something screened out below,
 * leaving nothing.
 *
 * Webxdc is its own group because it needs a MIME-type tag constraint.
 */
const CURATED_GROUPS: { kinds: number[]; limit: number; tags?: Record<string, string[]> }[] = [
  { kinds: DITTO_KINDS, limit: PAGE_LIMIT },
  { kinds: COMMON_KINDS, limit: COMMON_LIMIT },
  { kinds: [WEBXDC_KIND], limit: PAGE_LIMIT, tags: { '#m': ['application/x-webxdc'] } },
];

/**
 * Ditto relay NIP-50 extension: newest matching event per author within the
 * filter's window. Keeps one prolific account (bulk video imports, a run of
 * articles) from filling a page; the next page's window can include them again.
 */
const DISTINCT_AUTHOR = 'distinct:author';

/**
 * Blobbi pets are addressable state that gets re-signed on every care action,
 * so `created_at` tracks the owner's last interaction rather than anything
 * new. Only surface a pet around its adoption (`published_at`, preserved
 * across updates by useNostrPublish) — otherwise any actively cared-for pet
 * would sit pinned at the top of the feed indefinitely.
 */
const BLOBBI_FRESH_WINDOW = 24 * 60 * 60;

function isStaleBlobbiUpdate(event: NostrEvent): boolean {
  if (event.kind !== 31124) return false;
  const publishedAt = Number(event.tags.find(([name]) => name === 'published_at')?.[1]);
  if (!Number.isFinite(publishedAt)) return false;
  return event.created_at - publishedAt > BLOBBI_FRESH_WINDOW;
}

/**
 * A card publishes all 16 of its blocks at once, but only save blocks decode to
 * an icon and a title; block 0 and continuation blocks render as a bare "System
 * block" row.
 */
function isPlainMemoryBlock(event: NostrEvent): boolean {
  if (event.kind !== MEMORY_CARD_KIND) return false;
  try {
    return !decodeBlockVisual(hexToBytes(event.content));
  } catch {
    return true;
  }
}

/**
 * An object hidden at a place in cyberspace keeps only a preview in content, and
 * one whose payload fails validation is never drawn — both render a placeholder
 * where the object would be.
 */
function isUndrawableSno(event: NostrEvent): boolean {
  if (event.kind !== SNO_KIND) return false;
  if (isEncryptedSno(event)) return true;
  try {
    parseSno(event.content);
    return false;
  } catch {
    return true;
  }
}

/**
 * How far back a page reaches: as far as {@link DITTO_KINDS} got, since those
 * are the feed's spine. A filter that fills its limit guarantees nothing older
 * than its oldest result, so the page stops there and the next one picks up
 * from the same second.
 *
 * Taking the window from the spine, rather than from whichever filter happened
 * to fill first, is what keeps the ratio right: the common filter covers
 * minutes where the spine covers days, and clamping everything to the shorter
 * of the two would throw away nearly every Ditto event on the page.
 */
function pageCutoff(events: NostrEvent[]): number | undefined {
  const spine = events.filter((e) => DITTO_KINDS.includes(e.kind));
  if (spine.length < PAGE_LIMIT) return undefined;
  return Math.min(...spine.map((e) => e.created_at));
}

interface CuratedPage {
  events: NostrEvent[];
  /** `until` for the next page, or undefined when every filter is exhausted. */
  nextUntil: number | undefined;
}

/** Module-level so TanStack Query memoizes the result between renders. */
function selectEvents(data: InfiniteData<CuratedPage, number | undefined>): InfiniteData<NostrEvent[], number | undefined> {
  return { ...data, pages: data.pages.map((page) => page.events) };
}

/**
 * Compute a short fingerprint of a string array for use in query keys.
 * Produces a stable, content-dependent value so the query busts when
 * the actual pubkey set changes (not just its length).
 */
function fingerprint(items: string[]): string {
  // Simple djb2-style hash — fast and collision-resistant enough for a cache key.
  let hash = 5381;
  for (const item of items) {
    for (let i = 0; i < item.length; i++) {
      hash = ((hash << 5) + hash + item.charCodeAt(i)) | 0;
    }
  }
  return (hash >>> 0).toString(36);
}

/**
 * Curated Ditto feed: latest content from the curators' network.
 * Reverse-chronological pagination (no sort:hot), one event per author per page.
 *
 * Screened the way onboarding screens what it shows, logged in or not: nothing
 * NSFW or content-warned, and only work onboarding would preview — which is
 * what keeps the money-and-politics talk (`OFF_TOPIC`) out of the tab.
 *
 * @param authors - Pubkeys whose content to include (from useCuratorNetwork).
 * @param enabled - Whether the query should run.
 * @param snapshot - Save the feed on the device and start from it on the next launch (home feed).
 * @param newcomer - Also screen the people, not just the work (logged out): only those with a
 *   welcoming profile, which means having a picture at all.
 */
export function useCuratedDittoFeed(authors: string[] | undefined, enabled: boolean, snapshot?: FeedSnapshotRef, newcomer = false) {
  const { nostr } = useNostr();
  const queryClient = useQueryClient();
  // Up to thousands of authors: hash them once per list, not every render.
  const authorsKey = useMemo(() => (authors ? fingerprint(authors) : ''), [authors]);
  const isScrollRestore = useIsScrollRestore();
  const queryKey = ['ditto-curated-feed', authorsKey, newcomer];

  const query = useInfiniteQuery<CuratedPage, Error, InfiniteData<NostrEvent[], number | undefined>, readonly unknown[], number | undefined>({
    queryKey,
    queryFn: async ({ pageParam, signal }) => {
      /** Keep only what people onboarding would show posted. */
      async function byWelcomeProfiles(works: NostrEvent[]): Promise<NostrEvent[]> {
        const pubkeys = [...new Set(works.map((e) => e.pubkey))];
        if (!pubkeys.length) return [];
        let profiles: NostrEvent[];
        try {
          profiles = await nostr.query(
            [{ kinds: [0], authors: pubkeys, limit: pubkeys.length }],
            { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) },
          );
        } catch {
          // Profiles can't be screened right now; the posts still were.
          return works;
        }
        const newest = new Map<string, NostrEvent>();
        for (const profile of profiles) {
          const current = newest.get(profile.pubkey);
          if (!current || profile.created_at > current.created_at) newest.set(profile.pubkey, profile);
        }
        const welcome = new Set<string>();
        for (const [pubkey, profile] of newest) {
          const author = parseAuthorEvent(profile);
          // The cards would fetch these next. Logged out, there's no newer
          // copy of anyone's profile on the device to prefer.
          if (!queryClient.getQueryData(['author', pubkey])) queryClient.setQueryData(['author', pubkey], author);
          if (isWelcomeProfile(author.metadata)) welcome.add(pubkey);
        }
        return works.filter((e) => welcome.has(e.pubkey));
      }

      const until = pageParam;
      const search = `${DISTINCT_AUTHOR} ${SAFE_SEARCH}`;
      const filters = CURATED_GROUPS.map(({ kinds, limit, tags }) => {
        const filter: Record<string, unknown> = { kinds, ...tags, authors, limit, search };
        if (until) filter.until = until;
        return filter;
      });

      const ditto = nostr.group(DITTO_RELAYS);
      const events = await ditto.query(
        filters as Parameters<typeof ditto.query>[0],
        { signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) },
      );

      // Events at exactly the cutoff second are kept and re-requested by the
      // next page (`until` is inclusive); Feed dedupes them by id.
      const cutoff = pageCutoff(events);
      const kept = events
        .filter((e) => cutoff === undefined || e.created_at >= cutoff)
        .filter((e) => !isStaleBlobbiUpdate(e) && !isPlainMemoryBlock(e) && !isUndrawableSno(e))
        .filter(isWelcomeWork)
        // A filter carrying `search` comes back in receipt order (NPool), and
        // the relay answers the densest kinds first, so the page needs sorting
        // or the common kinds all land on top of it.
        .sort((a, b) => b.created_at - a.created_at);
      return {
        events: newcomer ? await byWelcomeProfiles(kept) : kept,
        nextUntil: cutoff,
      };
    },
    getNextPageParam: (lastPage, _pages, lastUntil) => {
      if (lastPage.nextUntil === undefined) return undefined;
      // A full page sharing one timestamp can't advance an inclusive cursor.
      return lastPage.nextUntil === lastUntil ? lastPage.nextUntil - 1 : lastPage.nextUntil;
    },
    select: selectEvents,
    initialPageParam: undefined as number | undefined,
    enabled: enabled && !!authors && authors.length > 0,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    placeholderData: (prev) => prev,
    // See useFeed: don't refetch under a restored scroll offset.
    refetchOnMount: !isScrollRestore,
    ...feedSnapshotOptions<CuratedPage, number | undefined>(snapshot),
  });

  usePersistFeedSnapshot(snapshot, queryKey, query);

  return query;
}

