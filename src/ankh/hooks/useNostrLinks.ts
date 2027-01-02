// Which Nostr account is the same person as an Ankh one, and the other way
// round, as both have signed (see `lib/nostrProof.ts`).

import { useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { batches } from '@/lib/batch';

import { engine } from '../engine';
import type { NostrLink } from '../engine/types';
import { useAnkhRelays } from './useAnkh';

const LINKS_STALE_MS = 10 * 60_000;
const NO_LINKS: NostrLink[] = [];

const links = batches(async (identities: string[], relays: string[]) => {
  const found = await engine.nostrLinks(identities, relays);
  return new Map(found.map((link) => [link.identity, link]));
});

const linksTo = batches(async (pubkeys: string[], relays: string[]) => {
  const found = new Map<string, NostrLink[]>();
  for (const link of await engine.ankhLinks(pubkeys, relays)) found.set(link.pubkey, [...(found.get(link.pubkey) ?? []), link]);
  return found;
});

export const nostrLinkKey = (identity: string) => ['ankh', 'nostr-link', identity];

export const linkQuery = (identity: string, relays: string[]) => ({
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

const ANKH_LINKS = ['ankh', 'ankh-links'];

const ankhLinksQuery = (pubkey: string, relays: string[]) => ({
  queryKey: [...ANKH_LINKS, pubkey],
  queryFn: async () => (await linksTo(relays).get(pubkey)) ?? NO_LINKS,
  staleTime: LINKS_STALE_MS,
  retry: 1,
});

/** The Ankh identities that someone on Nostr has linked. Most have none. */
export function useAnkhLinks(pubkey: string | undefined, enabled = true): NostrLink[] {
  const relays = useAnkhRelays();
  const { data = NO_LINKS } = useQuery({ ...ankhLinksQuery(pubkey ?? '', relays), enabled: enabled && !!pubkey && relays.length > 0 });
  return data;
}

/** The same, for when it's needed and not before. */
export function useFindAnkhLinks(): (pubkey: string) => Promise<NostrLink[]> {
  const client = useQueryClient();
  const relays = useAnkhRelays();
  return useMemo(() => (pubkey) => client.fetchQuery(ankhLinksQuery(pubkey, relays)), [client, relays]);
}

/** Has both sides know that someone linked an account, in place of any other, or unlinked it. */
export function keepNostrLink(client: QueryClient, identity: string, link: NostrLink | null): void {
  client.setQueryData<NostrLink | null>(nostrLinkKey(identity), link);
  client.setQueriesData<NostrLink[]>({ queryKey: ANKH_LINKS }, (before) => before?.filter((l) => l.identity !== identity));
  if (link) client.setQueryData<NostrLink[]>([...ANKH_LINKS, link.pubkey], (before = NO_LINKS) => [link, ...before]);
}
