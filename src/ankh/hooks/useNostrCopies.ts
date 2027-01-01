// Finds the same post on the other network, for what someone posted on both:
// either may be the original (see `lib/copies.ts`). Two count as the same only if
// they have the same author, by a link that both accounts signed.

import { COMMENT_KIND, POST_KIND } from '@ankh-protocol/ankh/kinds';
import type { Filter } from '@ankh-protocol/ankh/query';
import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { useNostr } from '@nostrify/react';
import type { NostrEvent } from '@nostrify/nostrify';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { fetchEventById, useEvent } from '@/hooks/useEvent';
import { useNostrStorage } from '@/hooks/useNostrStorage';
import { DITTO_RELAY } from '@/lib/appRelays';
import { Batch, batches } from '@/lib/batch';
import type { Copies } from '@/lib/replyTree';

import { engine } from '../engine';
import type { NostrLink } from '../engine/types';
import { eventCopiedBy, recordCopiedBy } from '../lib/copies';
import { nostrEventUri, tryUriOfEvent } from '../lib/subject';
import { useAnkhRelays } from './useAnkh';
import { useAnkhRecord, useFindAnkhRecord } from './useAnkhRecords';
import { useAnkhLinks, useFindAnkhLinks, useFindNostrLink, useNostrLink, useNostrLinksOf } from './useNostrLinks';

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

/** The same the other way round: copies of events, by their ids and the identities that each may be by. */
const recordCopies = batches(async (keys: string[], relays: string[]) => {
  const asked = keys.map((key) => ({ key, source: nostrEventUri(key.split(' ')[0]), authors: key.split(' ').slice(1) }));
  const { records } = await engine.query({
    where: {
      kind: { $in: [POST_KIND, COMMENT_KIND] },
      author: { $in: [...new Set(asked.flatMap((a) => a.authors))] },
      source: { $in: [...new Set(asked.map((a) => a.source))] },
    } as Filter,
    limit: 2 * keys.length,
  }, relays);
  const found = new Map<string, AnkhRecord>();
  // The newest come first, and of several the first is the one that others have answered.
  for (const { key, source, authors } of asked) for (const e of records) if (e.source === source && authors.includes(e.author)) found.set(key, e);
  return found;
});

export const nostrCopyKey = (uri: string) => ['ankh', 'nostr-copy', uri];
export const ankhCopyKey = (id: string) => ['ankh', 'ankh-copy', id];

const copyQuery = (nostr: Pool, uri: string, link: NostrLink | null | undefined) => ({
  queryKey: nostrCopyKey(uri),
  queryFn: async () => (await copies(nostr).get(`${uri} ${link!.pubkey}`)) ?? null,
  staleTime: STALE_MS,
  retry: false,
});

const ankhCopyQuery = (id: string, relays: string[], links: readonly NostrLink[]) => ({
  queryKey: ankhCopyKey(id),
  queryFn: async () => (await recordCopies(relays).get([id, ...links.map((l) => l.identity)].join(' '))) ?? null,
  staleTime: STALE_MS,
  retry: false,
});

const isBy = (event: NostrEvent | null | undefined, link: NostrLink | null | undefined): event is NostrEvent => !!event && event.pubkey === link?.pubkey;

/** The same post on Nostr as a record, if its author posted it there. */
export function useNostrVersion(record: AnkhRecord | null | undefined): NostrEvent | undefined {
  const { nostr } = useNostr();
  const { link } = useNostrLink(record?.author);
  const originalId = record ? eventCopiedBy(record) : undefined;
  const { data: original } = useEvent(link ? originalId : undefined, undefined, link?.pubkey);
  const { data: copy } = useQuery({ ...copyQuery(nostr, record ? uriOf(record) : '', link), enabled: !!record && !!link && !originalId });
  const event = originalId ? original : copy;
  return isBy(event, link) ? event : undefined;
}

/** The same, for when it's needed and not before. */
export function useFindNostrVersion(): (record: AnkhRecord) => Promise<NostrEvent | undefined> {
  const { nostr } = useNostr();
  const { store } = useNostrStorage();
  const client = useQueryClient();
  const findLink = useFindNostrLink();
  return useCallback(async (record) => {
    const link = await findLink(record.author);
    if (!link) return undefined;
    const originalId = eventCopiedBy(record);
    const event = originalId
      ? await fetchEventById({ nostr, store, queryClient: client }, originalId, undefined, link.pubkey)
      : await client.fetchQuery(copyQuery(nostr, uriOf(record), link));
    return isBy(event, link) ? event : undefined;
  }, [nostr, store, client, findLink]);
}

/** The same post on Ankh as an event, by its URI. */
export function useAnkhVersionUri(event: NostrEvent | undefined): string | undefined {
  const relays = useAnkhRelays();
  const original = useMemo(() => event && recordCopiedBy(event), [event]);
  const { link } = useNostrLink(original && authorOf(original));
  const mayHaveCopy = !!event && !original && COPY_KINDS.includes(event.kind);
  const identities = useAnkhLinks(event?.pubkey, mayHaveCopy);
  const { data: copy } = useQuery({ ...ankhCopyQuery(event?.id ?? '', relays, identities), enabled: mayHaveCopy && identities.length > 0 });
  if (original) return isBy(event, link) ? original : undefined;
  return mayHaveCopy && copy ? uriOf(copy) : undefined;
}

/** That record, once it's here. */
export function useAnkhVersion(event: NostrEvent | undefined): AnkhRecord | undefined {
  return useAnkhRecord(useAnkhVersionUri(event)).data ?? undefined;
}

/** The same, for when it's needed and not before. */
export function useFindAnkhVersion(): (event: NostrEvent) => Promise<AnkhRecord | undefined> {
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const findRecord = useFindAnkhRecord();
  const findNostrLink = useFindNostrLink();
  const findAnkhLinks = useFindAnkhLinks();
  return useCallback(async (event) => {
    const original = recordCopiedBy(event);
    const author = original && authorOf(original);
    if (author) return isBy(event, await findNostrLink(author)) ? (await findRecord(original)) ?? undefined : undefined;
    if (!COPY_KINDS.includes(event.kind)) return undefined;
    const links = await findAnkhLinks(event.pubkey);
    return links.length > 0 ? (await client.fetchQuery(ankhCopyQuery(event.id, relays, links))) ?? undefined : undefined;
  }, [relays, client, findRecord, findNostrLink, findAnkhLinks]);
}

const NO_RECORDS: readonly AnkhRecord[] = [];

/** Which of `events` and `records` are copies of others, by their URIs. A record's original has to be among `events`. */
export function useCopiesAmong(events: readonly NostrEvent[], records: readonly AnkhRecord[] = NO_RECORDS): Copies {
  const claims = useMemo(() => {
    const onNostr = new Map(events.flatMap((event) => {
      const uri = tryUriOfEvent(event);
      return uri ? [[uri, event] as const] : [];
    }));
    return [
      ...[...onNostr].flatMap(([copy, event]) => {
        const original = recordCopiedBy(event);
        const identity = original && authorOf(original);
        return identity ? [{ copy, original, identity, pubkey: event.pubkey }] : [];
      }),
      ...records.flatMap((record) => {
        const event = onNostr.get(record.source ?? '');
        return event ? [{ copy: uriOf(record), original: record.source!, identity: record.author, pubkey: event.pubkey }] : [];
      }),
    ];
  }, [events, records]);
  const identities = useMemo(() => [...new Set(claims.map((c) => c.identity))], [claims]);
  const accounts = useNostrLinksOf(identities);
  return useMemo(() => {
    const copies = new Map<string, string>();
    for (const { copy, original, identity, pubkey } of claims) {
      // Two that each say they're a copy of the other are still one post.
      if (accounts.get(identity) === pubkey && copies.get(original) !== copy) copies.set(copy, original);
    }
    return copies;
  }, [claims, accounts]);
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
