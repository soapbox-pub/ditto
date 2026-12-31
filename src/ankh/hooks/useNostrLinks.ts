// Which Nostr account is the same person as an Ankh one, as both have signed
// (see `lib/nostrProof.ts`).

import { useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { batches } from '@/lib/batch';

import { engine } from '../engine';
import type { NostrLink } from '../engine/types';
import { useAnkhRelays } from './useAnkh';

const LINKS_STALE_MS = 10 * 60_000;

const links = batches(async (identities: string[], relays: string[]) => {
  const found = await engine.nostrLinks(identities, relays);
  return new Map(found.map((link) => [link.identity, link]));
});

export const nostrLinkKey = (identity: string) => ['ankh', 'nostr-link', identity];

const linkQuery = (identity: string, relays: string[]) => ({
  queryKey: nostrLinkKey(identity),
  queryFn: async () => (await links(relays).get(identity)) ?? null,
  staleTime: LINKS_STALE_MS,
  retry: 1,
});

/** Whoever is asked about can be undefined, for what may not be anyone's. */
export function useNostrLink(identity: string | undefined): { link: NostrLink | undefined; isLoading: boolean; isError: boolean; refetch: () => Promise<unknown> } {
  const relays = useAnkhRelays();
  const { data, isLoading, isError, refetch } = useQuery({ ...linkQuery(identity ?? '', relays), enabled: !!identity && relays.length > 0 });
  return { link: data ?? undefined, isLoading, isError, refetch };
}

/** The Nostr accounts of several people, by their identities. */
export function useNostrLinksOf(identities: readonly string[]): ReadonlyMap<string, string> {
  const relays = useAnkhRelays();
  return useQueries({
    queries: identities.map((identity) => linkQuery(identity, relays)),
    combine: useCallback(
      (results: { data?: NostrLink | null }[]) => new Map(results.flatMap(({ data }) => (data ? [[data.identity, data.pubkey] as const] : []))),
      [],
    ),
  });
}

export const fetchNostrLink = (client: QueryClient, identity: string, relays: string[]): Promise<NostrLink | null> =>
  client.fetchQuery(linkQuery(identity, relays));

/** Finds the Nostr accounts of people when they're needed, and not before. */
export function useFindNostrLink(): (identity: string) => Promise<NostrLink | null> {
  const client = useQueryClient();
  const relays = useAnkhRelays();
  return useMemo(() => (identity) => fetchNostrLink(client, identity, relays), [client, relays]);
}
