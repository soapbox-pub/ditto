// Feeds of Ankh records, newest first, page by page.

import type { Filter } from '@ankh-protocol/ankh/query';
import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { containsBlockedCodeword, containsBlockedTerm } from '@/lib/blockedTerms';

import { engine } from '../engine';
import type { AnkhPage } from '../engine/types';
import { asRepost, timeOf, warningOf } from '../lib/bodies';
import { eventCopiedBy } from '../lib/copies';
import { feedFilter } from '../lib/feedFilters';
import { withHomes } from '../lib/homes';
import { useAnkhMuteFilter } from './useAnkhMuteFilter';
import { AUTHORS, keepPage } from './useAnkhRecords';
import { useAnkhRelays, useAnkhUser } from './useAnkh';

const PAGE_SIZE = 20;

/** A record in a feed, once, however many people reposted it. */
export interface AnkhFeedItem {
  key: string;
  /** Milliseconds. */
  time: number;
  /** The record to show, or undefined if only its reposts are known yet. */
  record?: AnkhRecord;
  uri: string;
  reposts: AnkhRecord[];
}

/** What comes with each page: what was reposted or quoted, and the authors' profiles. */
const INCLUDE = [
  { where: { 'meta.uri': { $in: { $select: 'body.subject' } } } },
  { where: { 'meta.uri': { $in: { $select: 'body.quote' } } } },
  ...AUTHORS,
] as { where: Filter }[];

interface Cursor {
  at: string;
  /** Whether records of exactly that time were all there. */
  past: boolean;
}

export interface AnkhFeedOptions {
  enabled?: boolean;
  /** For strangers' records: leaves out what there's a warning for. */
  curated?: boolean;
  /** Only the newest of each person's on a page, so that nobody fills one. */
  distinct?: boolean;
  /** Shows even those whom the reader muted, as on their own profiles. */
  showMuted?: boolean;
  /** Whose records these are, if they're all one person's: their homes have what the reader's relays may lack. */
  of?: string;
}

/** The records that `where` finds. `where` is the query's key, so it needn't be the same object each time. */
export function useAnkhFeed(where: Filter | undefined, { enabled = true, curated = false, distinct = false, showMuted = false, of }: AnkhFeedOptions = {}) {
  const relays = useAnkhRelays();
  const client = useQueryClient();

  const query = useInfiniteQuery({
    queryKey: ['ankh', 'feed', where ?? {}, relays],
    queryFn: async ({ pageParam }): Promise<AnkhPage> => {
      const page = await engine.query({
        // Beside the rest, not in `$and`, where words to find can't be.
        where: pageParam ? { ...where!, published: { [pageParam.past ? '$lt' : '$lte']: pageParam.at } } as Filter : where!,
        limit: PAGE_SIZE,
        include: INCLUDE,
      }, of ? await withHomes(of, relays) : relays);
      keepPage(client, page);
      return page;
    },
    initialPageParam: undefined as Cursor | undefined,
    // A page that ends at the time it started from is full of records of that one time.
    getNextPageParam: ({ cursor }, _pages, last): Cursor | undefined => (cursor === undefined ? undefined : { at: cursor, past: last?.at === cursor }),
    enabled: enabled && !!where && relays.length > 0,
  });

  const isMuted = useAnkhMuteFilter(useMemo(() => (showMuted ? [] : (query.data?.pages ?? []).flatMap((page) => [...page.records, ...page.included])), [showMuted, query.data?.pages]));

  const items = useMemo(() => {
    const byUri = new Map<string, AnkhFeedItem>();
    const included = new Map<string, AnkhRecord>();
    const seen = new Set<string>();
    for (const page of query.data?.pages ?? []) {
      const had = new Set<string>();
      for (const e of page.included) included.set(uriOf(e), e);
      for (const e of page.records) {
        // Pages meet at a time, so what's of that time is in both.
        if (seen.has(e.id)) continue;
        seen.add(e.id);
        const repost = asRepost(e);
        const uri = repost?.subject ?? uriOf(e);
        const shown = repost ? included.get(uri) : e;
        if (!showMuted && (isMuted(e) || (shown && isMuted(shown)))) continue;
        if (shown && (containsBlockedCodeword(shown.body.content as string | undefined) || (curated && warningOf(shown)))) continue;
        const item = byUri.get(uri);
        if (item) {
          if (repost) item.reposts.push(e);
          else item.record = e;
          continue;
        }
        if (distinct && had.has(e.author)) continue;
        had.add(e.author);
        byUri.set(uri, { key: `ankh:${uri}`, time: timeOf(e), uri, record: shown, reposts: repost ? [e] : [] });
      }
    }
    return [...byUri.values()];
  }, [query.data?.pages, isMuted, curated, distinct, showMuted]);

  return { ...query, items };
}

/**
 * How many records that `where` finds were published since the feed was last
 * read, for a button that shows them. Without `withCopies`, copies of Nostr
 * posts aren't among them, for a feed that has those and counts them itself.
 */
export function useAnkhArrivals(where: Filter | undefined, enabled: boolean, { withCopies = true }: { withCopies?: boolean } = {}) {
  const relays = useAnkhRelays();
  const { me } = useAnkhUser();
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const reset = useCallback(() => setIds(new Set()), []);
  const key = enabled && where ? JSON.stringify(where) : undefined;
  useEffect(() => {
    reset();
    if (!key) return;
    return engine.follow(JSON.parse(key) as Filter, relays, (e) => {
      if (e.author !== me && !warningOf(e) && (withCopies || !eventCopiedBy(e))) setIds((seen) => (seen.has(e.id) ? seen : new Set(seen).add(e.id)));
    });
  }, [key, relays, me, withCopies, reset]);
  return { count: ids.size, reset };
}

/** What anyone wrote with a hashtag. */
export function useAnkhTopicFeed(tag: string | undefined) {
  const topic = tag?.toLowerCase();
  const where = useMemo(() => (topic && !containsBlockedTerm(topic) ? feedFilter({ topic, withComments: true, besideNostr: true }) : undefined), [topic]);
  return useAnkhFeed(where, { curated: true });
}
