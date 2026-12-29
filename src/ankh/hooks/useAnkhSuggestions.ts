import { useMemo } from 'react';

import { pathOfPasted, personPath } from '../lib/paths';
import { useAnkhPeopleSearch } from './useAnkhPeopleSearch';

const LIMIT = 3;

export interface AnkhSuggestion {
  path: string;
  /** Absent for a pasted link, which may be to anything. */
  identity?: string;
}

/** Whatever Ankh link or DID was pasted, or people by the start of their names. */
export function useAnkhSuggestions(query: string, enabled = true): AnkhSuggestion[] {
  const pasted = useMemo(() => (enabled ? pathOfPasted(query) : undefined), [enabled, query]);
  const { data } = useAnkhPeopleSearch(enabled && !pasted && query.trim().length > 1 ? query : '', LIMIT);
  return useMemo(() => {
    if (pasted) return [{ path: pasted }];
    return query.trim().length > 1 && enabled ? (data ?? []).map((identity) => ({ path: personPath(identity), identity })) : [];
  }, [pasted, data, query, enabled]);
}
