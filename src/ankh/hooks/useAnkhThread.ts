// The conversation under a record, or under something of another protocol.

import { COMMENT_KIND } from '@ankh-protocol/ankh/kinds';
import type { AnkhRecord } from '@ankh-protocol/ankh/record';
import type { NostrEvent } from '@nostrify/nostrify';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { containsBlockedCodeword } from '@/lib/blockedTerms';
import { withFlatAnkhReplies, type FlatReply } from '@/lib/replyTree';

import { engine } from '../engine';
import { timeOf } from '../lib/bodies';
import { tryUriOfEvent, uriOfExternal } from '../lib/subject';
import { useAnkhMuteFilter } from './useAnkhMuteFilter';
import { AUTHORS, keepPage } from './useAnkhRecords';
import { useAnkhRelays } from './useAnkh';
import { useCopiesAmong } from './useNostrCopies';

const PAGE_SIZE = 200;
const MOST_PAGES = 5;
const NONE: AnkhRecord[] = [];

/** Every comment at any depth under a URI, the oldest first. */
export function useAnkhThread(uri: string | undefined, hints: readonly string[] = []) {
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['ankh', 'thread', uri ?? ''],
    queryFn: async () => {
      const found = new Map<string, AnkhRecord>();
      const from = [...new Set([...relays, ...hints])].slice(0, relays.length + 2);
      let before: string | undefined;
      for (let i = 0; i < MOST_PAGES; i++) {
        const page = await engine.query({
          where: { kind: COMMENT_KIND, 'body.ancestors': uri!, ...(before ? { published: { $lte: before } } : {}) },
          limit: PAGE_SIZE,
          include: AUTHORS,
        }, from);
        keepPage(client, page);
        const { records, cursor } = page;
        for (const e of records) found.set(e.id, e);
        if (!cursor || cursor === before) break;
        before = cursor;
      }
      return [...found.values()];
    },
    enabled: !!uri && (relays.length > 0 || hints.length > 0),
  });

  const isMuted = useAnkhMuteFilter(query.data ?? NONE);
  const comments = useMemo(
    () => (query.data ?? []).filter((e) => !isMuted(e) && !containsBlockedCodeword(e.body.content as string)).sort((a, b) => timeOf(a) - timeOf(b)),
    [query.data, isMuted],
  );
  return { ...query, comments };
}

/** Adds what was said on Ankh to a flat list of Nostr's comments on something. */
export function useWithAnkhReplies(
  on: NostrEvent | URL | string | undefined,
  replies: readonly { reply: NostrEvent; firstSubReply?: NostrEvent }[],
  { newestFirst = false }: { newestFirst?: boolean } = {},
): FlatReply[] {
  const uri = on === undefined ? undefined : typeof on === 'string' || on instanceof URL ? uriOfExternal(on) : tryUriOfEvent(on);
  const { comments } = useAnkhThread(uri);
  const copies = useCopiesAmong(useMemo(() => replies.flatMap((r) => (r.firstSubReply ? [r.reply, r.firstSubReply] : [r.reply])), [replies]), comments);
  return useMemo(() => withFlatAnkhReplies(uri, replies, comments, newestFirst, copies), [uri, replies, comments, newestFirst, copies]);
}

/** Everything said on Ankh about a post that's on both networks, whichever of the two it answers. */
export function useAnkhThreadOfBoth(uri: string | undefined, other: string | undefined, hints?: readonly string[]) {
  const [first, second] = [useAnkhThread(uri, hints), useAnkhThread(other)];
  const comments = useMemo(() => {
    if (second.comments.length === 0) return first.comments;
    return [...new Map([...first.comments, ...second.comments].map((e) => [e.id, e])).values()].sort((a, b) => timeOf(a) - timeOf(b));
  }, [first.comments, second.comments]);
  return { comments, isLoading: first.isLoading, refetch: () => Promise.all([...(uri ? [first.refetch()] : []), ...(other ? [second.refetch()] : [])]) };
}
