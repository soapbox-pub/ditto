import { useMemo } from 'react';

import type { SearchResult } from '@/hooks/useSearchResults';

import { pathOfPasted, personPath } from '../lib/paths';
import { useAnkhPeopleSearch, useOncePerPerson } from './useAnkhPeopleSearch';

const LIMIT = 3;

export interface AnkhSuggestion {
  path: string;
  /** Absent for a pasted link, which may be to anything. */
  identity?: string;
}

const pubkeyOf = (result: SearchResult) => (result.type === 'profile' ? result.profile.pubkey : undefined);

/**
 * Whatever Ankh link or DID was pasted, or people by the start of their names.
 * `results` are what was found on Nostr, and come back without whoever is only
 * to be shown on Ankh.
 */
export function useAnkhSuggestions(query: string, results: SearchResult[], enabled = true): { suggestions: AnkhSuggestion[]; results: SearchResult[] } {
  const pasted = useMemo(() => (enabled ? pathOfPasted(query) : undefined), [enabled, query]);
  const searches = enabled && !pasted && query.trim().length > 1;
  const found = useAnkhPeopleSearch(searches ? query : '');
  const [onAnkh, onNostr] = useOncePerPerson(found, results, { pubkeyOf, most: LIMIT });
  return useMemo(() => {
    if (pasted) return { suggestions: [{ path: pasted }], results };
    if (!searches) return { suggestions: [], results };
    return { suggestions: onAnkh.map((identity) => ({ path: personPath(identity), identity })), results: onNostr };
  }, [pasted, searches, results, onAnkh, onNostr]);
}
