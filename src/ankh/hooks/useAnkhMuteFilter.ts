// What the reader muted, on either network. Someone muted on Nostr is muted on
// Ankh too, by the account that they linked, and so are muted words, hashtags
// and threads, and posts that they reported: a copy of a post would show what its
// original is hidden for.

import type { AnkhRecord } from '@ankh-protocol/ankh/record';
import { useQueries } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { useAppContext } from '@/hooks/useAppContext';
import { useFollowList } from '@/hooks/useFollowActions';
import { useMuteList } from '@/hooks/useMuteList';
import { useReportedEventIds } from '@/hooks/useReportedEvents';
import { createMuteMatcher } from '@/lib/muteHelpers';
import { isNostrId } from '@/lib/nostrId';

import type { NostrLink } from '../engine/types';
import { eventCopiedBy } from '../lib/copies';
import { nostrEventUri } from '../lib/subject';
import { useAnkhRelays, useAnkhUser } from './useAnkh';
import { useMyAnkhFollows } from './useAnkhFollows';
import { useAnkhMutes } from './useAnkhMutes';
import { linkQuery } from './useNostrLinks';

const NOBODY: string[] = [];

const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : []);

/**
 * Whether the reader muted a record, for those in `records`. Until it's known
 * who someone is on Nostr, they count as muted if anyone is, so that nobody who
 * is shows up for a moment.
 */
export function useAnkhMuteFilter(records: readonly AnkhRecord[]): (record: AnkhRecord) => boolean {
  const { config } = useAppContext();
  const relays = useAnkhRelays();
  const { me } = useAnkhUser();
  const { isMuted } = useAnkhMutes();
  const { muteItems } = useMuteList();
  const reported = useReportedEventIds();
  const { identities: ankhFollows } = useMyAnkhFollows();
  const { data: followList } = useFollowList();

  const muted = useMemo(() => ({
    pubkeys: new Set(muteItems.flatMap((i) => (i.type === 'pubkey' ? [i.value] : []))),
    threads: new Set(muteItems.flatMap((i) => (i.type === 'thread' && isNostrId(i.value) ? [nostrEventUri(i.value)] : []))),
    hidesText: createMuteMatcher(muteItems).hidesText,
  }), [muteItems]);

  // The relay is asked about whoever is on the page, and not about whom the reader muted, which is nobody else's business.
  const authors = useMemo(() => (muted.pubkeys.size > 0 ? [...new Set(records.map((e) => e.author))] : NOBODY), [muted, records]);
  const accounts = useQueries({
    queries: authors.map((identity) => ({ ...linkQuery(identity, relays), enabled: relays.length > 0 })),
    combine: useCallback(
      (results: { data?: NostrLink | null; isLoading: boolean }[]) => new Map(results.map(({ data, isLoading }, i) => [authors[i], isLoading ? undefined : data?.pubkey ?? null])),
      [authors],
    ),
  });

  const exempt = useMemo(
    () => (config.exemptFollowsFromFilters ? { identities: new Set(ankhFollows), pubkeys: new Set(followList?.pubkeys) } : undefined),
    [config.exemptFollowsFromFilters, ankhFollows, followList?.pubkeys],
  );

  return useCallback((e) => {
    if (isMuted(e)) return true;
    if (e.author === me) return false;
    if (reported.has(eventCopiedBy(e) ?? '')) return true;
    const own = accounts.get(e.author);
    if (own ? muted.pubkeys.has(own) : own === undefined && accounts.has(e.author)) return true;
    if (muted.threads.size > 0 && [e.source, ...strings(e.body.ancestors)].some((uri) => uri !== undefined && muted.threads.has(uri))) return true;
    if (exempt?.identities.has(e.author) || (own && exempt?.pubkeys.has(own))) return false;
    return muted.hidesText([e.body.title, e.body.content].filter((t) => typeof t === 'string').join('\n'), strings(e.body.topics));
  }, [isMuted, me, reported, accounts, muted, exempt]);
}
