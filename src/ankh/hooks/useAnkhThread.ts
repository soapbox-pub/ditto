// The conversation under a record, or under something of another protocol.

import { COMMENT_KIND, PROFILE_KIND } from '@ankh/ref/kinds';
import type { Filter } from '@ankh/ref/query';
import type { AnkhRecord } from '@ankh/ref/record';
import type { NostrEvent } from '@nostrify/nostrify';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { containsBlockedCodeword } from '@/lib/blockedTerms';
import { withFlatAnkhReplies, type FlatReply } from '@/lib/replyTree';

import { engine } from '../engine';
import { timeOf } from '../lib/bodies';
import { tryUriOfEvent, uriOfExternal } from '../lib/subject';
import { useAnkhMutes } from './useAnkhMutes';
import { keepRecords } from './useAnkhRecords';
import { useAnkhRelays } from './useAnkh';

const PAGE_SIZE = 200;
const MOST_PAGES = 5;

/** Every comment at any depth under a URI, the oldest first. */
export function useAnkhThread(uri: string | undefined, hints: readonly string[] = []) {
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const { isMuted } = useAnkhMutes();
  const query = useQuery({
    queryKey: ['ankh', 'thread', uri ?? ''],
    queryFn: async () => {
      const found = new Map<string, AnkhRecord>();
      const from = [...new Set([...relays, ...hints])].slice(0, relays.length + 2);
      let before: string | undefined;
      for (let i = 0; i < MOST_PAGES; i++) {
        const { records, included, cursor } = await engine.query({
          where: { kind: COMMENT_KIND, 'body.ancestors': uri!, ...(before ? { published: { $lte: before } } : {}) },
          limit: PAGE_SIZE,
          include: [{ where: { kind: PROFILE_KIND, slot: '', author: { $in: { $select: 'author' } } } as unknown as Filter }],
        }, from);
        keepRecords(client, [...included, ...records]);
        for (const e of records) found.set(e.id, e);
        if (!cursor || cursor === before) break;
        before = cursor;
      }
      return [...found.values()];
    },
    enabled: !!uri && (relays.length > 0 || hints.length > 0),
  });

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
  return useMemo(() => withFlatAnkhReplies(uri, replies, comments, newestFirst), [uri, replies, comments, newestFirst]);
}
