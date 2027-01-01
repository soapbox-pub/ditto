// Finds the copy on Nostr of an Ankh record, and the record of a copy. Either
// counts only if the copy's author is the record's, by a link that both signed.

import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { useNostr } from '@nostrify/react';
import type { NostrEvent } from '@nostrify/nostrify';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { DITTO_RELAY } from '@/lib/appRelays';
import { Batch } from '@/lib/batch';

import type { NostrLink } from '../engine/types';
import { recordCopiedBy } from '../lib/copies';
import { useAnkhRecord } from './useAnkhRecords';
import { useFindNostrLink, useNostrLink, useNostrLinksOf } from './useNostrLinks';

/** Posts and comments, written or spoken. */
const COPY_KINDS = [1, 1111, 1222, 1244];
const PATIENCE_MS = 8_000;
const STALE_MS = 5 * 60_000;

type Pool = ReturnType<typeof useNostr>['nostr'];

const authorOf = (uri: string): string | undefined => /^ankh:(did:key:[^/]+)\//.exec(uri)?.[1];

/** Of several, the first is the one that others have answered. */
const oldest = (events: NostrEvent[]): NostrEvent | undefined => events.reduce<NostrEvent | undefined>((a, b) => (!a || b.created_at < a.created_at ? b : a), undefined);

const pools = new WeakMap<Pool, Batch<NostrEvent>>();

/**
 * Asks for copies by the URI and the author that each would have. Only Ditto's
 * relay is asked, as others refuse to look for `proxy` tags, and every copy goes there.
 */
function copies(nostr: Pool): Batch<NostrEvent> {
  let batch = pools.get(nostr);
  if (!batch) {
    batch = new Batch(async (keys) => {
      const asked = keys.map((key) => {
        const [uri, author] = key.split(' ');
        return { key, uri, author };
      });
      const events = await nostr.relay(DITTO_RELAY).query(
        [{ kinds: COPY_KINDS, authors: [...new Set(asked.map((a) => a.author))], '#proxy': [...new Set(asked.map((a) => a.uri))] }],
        { signal: AbortSignal.timeout(PATIENCE_MS) },
      );
      const found = new Map<string, NostrEvent>();
      for (const { key, uri, author } of asked) {
        const copy = oldest(events.filter((e) => e.pubkey === author && recordCopiedBy(e) === uri));
        if (copy) found.set(key, copy);
      }
      return found;
    });
    pools.set(nostr, batch);
  }
  return batch;
}

export const nostrCopyKey = (uri: string) => ['ankh', 'nostr-copy', uri];

const copyQuery = (nostr: Pool, uri: string, link: NostrLink | null | undefined) => ({
  queryKey: nostrCopyKey(uri),
  queryFn: async () => (await copies(nostr).get(`${uri} ${link!.pubkey}`)) ?? null,
  staleTime: STALE_MS,
  retry: false,
});

const isBy = (copy: NostrEvent | null | undefined, link: NostrLink | null | undefined): copy is NostrEvent => !!copy && copy.pubkey === link?.pubkey;

/** The copy of a record on Nostr, if its author made one. */
export function useNostrCopy(record: AnkhRecord | null | undefined): NostrEvent | undefined {
  const { nostr } = useNostr();
  const { link } = useNostrLink(record?.author);
  const { data } = useQuery({ ...copyQuery(nostr, record ? uriOf(record) : '', link), enabled: !!record && !!link });
  return isBy(data, link) ? data : undefined;
}

/** The same, for when it's needed and not before. */
export function useFindNostrCopy(): (record: AnkhRecord) => Promise<NostrEvent | undefined> {
  const { nostr } = useNostr();
  const client = useQueryClient();
  const findLink = useFindNostrLink();
  return useCallback(async (record) => {
    const link = await findLink(record.author);
    if (!link) return undefined;
    const copy = await client.fetchQuery(copyQuery(nostr, uriOf(record), link));
    return isBy(copy, link) ? copy : undefined;
  }, [nostr, client, findLink]);
}

/** The URI of the record that an event is a copy of, if both are the same person's. */
export function useCopiedUri(event: NostrEvent | undefined): string | undefined {
  const uri = useMemo(() => event && recordCopiedBy(event), [event]);
  const { link } = useNostrLink(uri && authorOf(uri));
  return isBy(event, link) ? uri : undefined;
}

/** That record, once it's here. */
export function useCopiedRecord(event: NostrEvent | undefined): AnkhRecord | undefined {
  return useAnkhRecord(useCopiedUri(event)).data ?? undefined;
}

/** Those of `events` that are copies of records, by their ids, with what each is a copy of. */
export function useCopiesAmong(events: readonly NostrEvent[]): ReadonlyMap<string, string> {
  const claims = useMemo(() => events.flatMap((event) => {
    const uri = recordCopiedBy(event);
    const author = uri && authorOf(uri);
    return author ? [{ event, uri, author }] : [];
  }), [events]);
  const authors = useMemo(() => [...new Set(claims.map((c) => c.author))], [claims]);
  const accounts = useNostrLinksOf(authors);
  return useMemo(
    () => new Map(claims.filter((c) => accounts.get(c.author) === c.event.pubkey).map((c) => [c.event.id, c.uri])),
    [claims, accounts],
  );
}

/** What an event's stats count as answers, which spoken ones aren't among. */
const COUNTED_KINDS = [1, 1111];
const MOST_REPLIES = 500;
const replyPools = new WeakMap<Pool, Batch<number>>();

/** Counts the answers to events that are copies of Ankh ones, which are counted there already. */
function copiedReplies(nostr: Pool): Batch<number> {
  let batch = replyPools.get(nostr);
  if (!batch) {
    batch = new Batch(async (ids) => {
      const events = await nostr.relay(DITTO_RELAY).query(
        [{ kinds: COUNTED_KINDS, '#e': ids, search: 'protocol:ankh', limit: MOST_REPLIES }],
        { signal: AbortSignal.timeout(PATIENCE_MS) },
      );
      return new Map(ids.map((id) => [id, events.filter((e) => recordCopiedBy(e) && e.tags.some(([name, value]) => name === 'e' && value === id)).length]));
    });
    replyPools.set(nostr, batch);
  }
  return batch;
}

/** How many answers to an event were given on both networks. It's only worth asking about one with answers on Ankh. */
export function useCopiedReplies(id: string | undefined, enabled: boolean): number {
  const { nostr } = useNostr();
  const { data = 0 } = useQuery({
    queryKey: ['ankh', 'copied-replies', id ?? ''],
    queryFn: async () => (await copiedReplies(nostr).get(id!)) ?? 0,
    enabled: enabled && !!id,
    staleTime: STALE_MS,
    retry: false,
  });
  return data;
}
