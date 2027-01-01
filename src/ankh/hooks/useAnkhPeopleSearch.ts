import { PROFILE_KIND } from '@ankh-protocol/ankh/kinds';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { containsBlockedTerm } from '@/lib/blockedTerms';

import { engine } from '../engine';
import { keepRecords } from './useAnkhRecords';
import { useAnkhRelays } from './useAnkh';

const LIMIT = 10;

/** People whose name has a word starting with `text`. */
export function useAnkhPeopleSearch(text: string, limit = LIMIT) {
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const words = text.trim();
  return useQuery({
    queryKey: ['ankh', 'people', words.toLowerCase(), limit],
    queryFn: async () => {
      const { records } = await engine.query({ where: { kind: PROFILE_KIND, 'body.name': { $autocomplete: words } }, limit }, relays);
      keepRecords(client, records);
      return records.map((e) => e.author);
    },
    enabled: words.length > 0 && relays.length > 0 && !containsBlockedTerm(words),
    placeholderData: (before) => before,
  });
}
