// Who reacted to, reposted and quoted something on Ankh, for the list of them.

import { COMMENT_KIND, POST_KIND, REACTION_KIND, REPOST_KIND } from '@ankh-protocol/ankh/kinds';
import type { Filter } from '@ankh-protocol/ankh/query';
import type { AnkhRecord } from '@ankh-protocol/ankh/record';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { containsBlockedCodeword } from '@/lib/blockedTerms';

import { engine } from '../engine';
import { isBlockedRecord, readProfile } from '../lib/blocked';
import { timeOf } from '../lib/bodies';
import { useAnkhRelays } from './useAnkh';
import { useAnkhMuteFilter } from './useAnkhMuteFilter';
import { AUTHORS, keepPage } from './useAnkhRecords';

const LIMIT = 500;

export interface AnkhInteractions {
  reactions: AnkhRecord[];
  reposts: AnkhRecord[];
  quotes: AnkhRecord[];
}

const NONE: AnkhInteractions = { reactions: [], reposts: [], quotes: [] };

/** What was done on Ankh with any of `uris`, the newest first: several are the same thing on both networks. */
export function useAnkhInteractions(uris: readonly string[]) {
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['ankh', 'interactions', ...uris],
    queryFn: async (): Promise<AnkhInteractions> => {
      const find = async (where: Filter) => {
        const page = await engine.query({ where, limit: LIMIT, include: AUTHORS }, relays);
        keepPage(client, page);
        const blocked = new Set(page.included.filter((e) => readProfile(e).blocked).map((e) => e.author));
        return page.records.filter((e) => !blocked.has(e.author) && !isBlockedRecord(e)).sort((a, b) => timeOf(b) - timeOf(a));
      };
      const [reactions, reposts, quotes] = await Promise.all([
        find({ kind: REACTION_KIND, 'body.subject': { $in: [...uris] } }),
        find({ kind: REPOST_KIND, 'body.subject': { $in: [...uris] } }),
        find({ kind: { $in: [POST_KIND, COMMENT_KIND] }, 'body.quote': { $in: [...uris] } }),
      ]);
      return { reactions, reposts, quotes };
    },
    enabled: uris.length > 0 && relays.length > 0,
    retry: false,
  });

  const { reactions, reposts, quotes } = query.data ?? NONE;
  const isMuted = useAnkhMuteFilter(useMemo(() => [...reactions, ...reposts, ...quotes], [reactions, reposts, quotes]));
  const data = useMemo((): AnkhInteractions => {
    const shown = (e: AnkhRecord) => !isMuted(e);
    return {
      reactions: reactions.filter(shown),
      reposts: reposts.filter(shown),
      quotes: quotes.filter((e) => shown(e) && !containsBlockedCodeword(e.body.content as string)),
    };
  }, [reactions, reposts, quotes, isMuted]);
  return { data, isLoading: query.isLoading };
}
