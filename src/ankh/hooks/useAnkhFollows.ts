// Whom someone follows by Ankh records: people on Ankh, and on Nostr.

import { isIdentity } from '@ankh-protocol/ankh/algs';
import { FOLLOW_KIND } from '@ankh-protocol/ankh/kinds';
import type { Filter } from '@ankh-protocol/ankh/query';
import type { AnkhRecord } from '@ankh-protocol/ankh/record';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { engine } from '../engine';
import { asFollow } from '../lib/bodies';
import { withHomes } from '../lib/homes';
import { nostrTargetOf } from '../lib/subject';
import { useAnkhRelays, useAnkhUser } from './useAnkh';

export const followsKey = (identity: string | undefined) => ['ankh', 'follows', identity ?? ''];

/** People, by how their URIs begin: `;` is the character after `:` (upstream's kinds/follow.md). */
const PEOPLE: Filter[] = [
  { 'body.subject': { $gte: 'did:key:', $lt: 'did:key;' } },
  { 'body.subject': { $gte: 'nostr:', $lt: 'nostr;' } },
];

const PAGE_SIZE = 500;
const MOST_PAGES = 10;
const NONE: AnkhRecord[] = [];

export function useAnkhFollows(identity: string | undefined) {
  const relays = useAnkhRelays();
  const { me } = useAnkhUser();
  const { data, isLoading } = useQuery({
    queryKey: followsKey(identity),
    queryFn: async () => {
      const found = new Map<string, AnkhRecord>();
      // One's own go to Ditto's relays too, and feeds wait for them.
      const from = identity === me ? relays : await withHomes(identity!, relays);
      let before: string | undefined;
      for (let i = 0; i < MOST_PAGES; i++) {
        const { records, cursor } = await engine.query({
          where: { kind: FOLLOW_KIND, author: identity!, $or: PEOPLE, ...(before ? { published: { $lte: before } } : {}) },
          limit: PAGE_SIZE,
        }, from);
        for (const e of records) found.set(e.slot!, e);
        if (!cursor || cursor === before) break;
        before = cursor;
      }
      return [...found.values()];
    },
    enabled: !!identity,
    staleTime: 5 * 60_000,
  });
  const records = data ?? NONE;
  const identities = useMemo(() => records.map((e) => asFollow(e)?.subject).filter((s): s is string => !!s && isIdentity(s)), [records]);
  const pubkeys = useMemo(() => records.map((e) => nostrTargetOf(asFollow(e)?.subject)).flatMap((t) => (t?.type === 'person' ? [t.pubkey] : [])), [records]);
  return { records, identities, pubkeys, isLoading, isLoaded: !!data };
}

/** Whom the reader follows. */
export function useMyAnkhFollows() {
  const { me } = useAnkhUser();
  return useAnkhFollows(me);
}
