// Single records and their authors' profiles, asked for in batches, and the
// cache that feeds fill with what came along with them.

import { isIdentity } from '@ankh/ref/algs';
import { COMMENT_KIND, PROFILE_KIND, REACTION_KIND, REPOST_KIND } from '@ankh/ref/kinds';
import { uriOf, type AnkhRecord } from '@ankh/ref/record';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { engine } from '../engine';
import { batches } from '@/lib/batch';
import { asProfile, asReaction, asRepost, type ProfileBody } from '../lib/bodies';
import { withHomes } from '../lib/homes';
import { isRelayForAll } from '../lib/relayUrls';
import { useAnkhRelays, useAnkhUser } from './useAnkh';

const PROFILE_STALE_MS = 5 * 60_000;

export const profileKey = (identity: string) => ['ankh', 'profile', identity];
export const recordKey = (uri: string) => ['ankh', 'record', uri];
export const mineKey = (me: string | undefined, uri: string) => ['ankh', 'mine', me ?? '', uri];
export const statsKey = (uri: string) => ['ankh', 'stats', uri];

const profiles = batches(async (identities: string[], relays: string[]) => {
  const { records } = await engine.query({ where: { kind: PROFILE_KIND, slot: '', author: { $in: identities } }, limit: identities.length }, relays);
  return new Map(records.map((e) => [e.author, e]));
});

const records = batches(async (uris: string[], relays: string[]) => {
  const { records } = await engine.query({ where: { 'meta.uri': { $in: uris } }, limit: uris.length }, relays);
  return new Map(records.map((e) => [uriOf(e), e]));
});

/** One's own reactions to records, and reposts of them. */
export interface Mine {
  reaction?: AnkhRecord;
  repost?: AnkhRecord;
}

const mine = batches(async (uris: string[], me: string, relays: string[]) => {
  const { records } = await engine.query({ where: { kind: { $in: [REACTION_KIND, REPOST_KIND] }, author: me, 'body.subject': { $in: uris } }, limit: 2 * uris.length }, relays);
  const found = new Map<string, Mine>();
  for (const e of records) {
    const reaction = asReaction(e);
    const subject = (reaction ?? asRepost(e))?.subject;
    if (subject) found.set(subject, { ...found.get(subject), [reaction ? 'reaction' : 'repost']: e });
  }
  return found;
});

/** Puts records that came along with others where the hooks below look first. */
export function keepRecords(client: QueryClient, list: readonly AnkhRecord[]): void {
  for (const e of list) {
    if (asProfile(e)) client.setQueryData(profileKey(e.author), e);
    client.setQueryData(recordKey(uriOf(e)), e);
  }
}

/** Someone's profile. Without one, `profile` is empty: a DID needs no profile to be someone. */
export function useAnkhProfile(identity: string | undefined): { profile: ProfileBody; record: AnkhRecord | undefined; isLoading: boolean } {
  const relays = useAnkhRelays();
  const valid = !!identity && isIdentity(identity);
  const { data, isLoading } = useQuery<AnkhRecord | null>({
    queryKey: profileKey(identity ?? ''),
    queryFn: async () => (await profiles(relays).get(identity!)) ?? null,
    enabled: valid,
    staleTime: PROFILE_STALE_MS,
  });
  return { profile: (data && asProfile(data)) || {}, record: data ?? undefined, isLoading };
}

/** The same for someone's own page, which is worth asking their homes for one that Ditto's relays lack. */
export function useAnkhProfileFromHomes(identity: string) {
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const profile = useAnkhProfile(identity);
  const elsewhere = useQuery({
    queryKey: ['ankh', 'profile-from-homes', identity],
    queryFn: async () => {
      const { records } = await engine.query({ where: { kind: PROFILE_KIND, slot: '', author: identity }, limit: 1 }, await withHomes(identity, relays));
      keepRecords(client, records);
      return records.length > 0;
    },
    enabled: !profile.isLoading && !profile.record && isIdentity(identity),
    staleTime: PROFILE_STALE_MS,
    retry: false,
  });
  return { ...profile, isLoading: profile.isLoading || elsewhere.isLoading };
}

/**
 * A record by its URI. If Ditto's relays don't have it, those that whoever
 * named it says do are asked, and then its author's homes.
 */
export function useAnkhRecord(uri: string | undefined, hints: readonly string[] = []) {
  const relays = useAnkhRelays();
  return useQuery<AnkhRecord | null>({
    queryKey: recordKey(uri ?? ''),
    queryFn: async () => {
      const found = await records(relays).get(uri!);
      if (found) return found;
      const author = /^ankh:(did:key:[^/]+)\//.exec(uri!)?.[1];
      const homes = author ? await engine.homes(author, relays).catch(() => undefined) : undefined;
      const more = [...new Set([...hints, ...(homes?.relays ?? [])])].filter((url) => isRelayForAll(url) && !relays.includes(url)).slice(0, 4);
      if (more.length === 0) return null;
      const { records: elsewhere } = await engine.query({ where: { 'meta.uri': uri! }, limit: 1 }, more).catch(() => ({ records: [] }));
      return elsewhere.find((e) => uriOf(e) === uri) ?? null;
    },
    enabled: !!uri?.startsWith('ankh:'),
    staleTime: PROFILE_STALE_MS,
  });
}

export function useMine(uri: string): Mine {
  const relays = useAnkhRelays();
  const { me } = useAnkhUser();
  const { data } = useQuery<Mine>({
    queryKey: mineKey(me, uri),
    queryFn: async () => (await mine(me!, relays).get(uri)) ?? {},
    enabled: !!me,
    staleTime: PROFILE_STALE_MS,
  });
  return data ?? {};
}

export interface Stats {
  comments: number;
  reposts: number;
  reactions: number;
}

const NO_STATS: Stats = { comments: 0, reposts: 0, reactions: 0 };

/** How many people did what with each thing on a page: the largest counts that a relay gives, so nothing to rely on. */
const stats = batches(async (uris: string[], relays: string[]) => {
  const count = (kind: string, path: string) => engine.counts({ kind, [path]: { $in: uris } }, path, relays);
  const [comments, reposts, reactions] = await Promise.all([
    count(COMMENT_KIND, 'body.parent'), count(REPOST_KIND, 'body.subject'), count(REACTION_KIND, 'body.subject'),
  ]);
  return new Map(uris.map((uri, i) => [uri, { comments: comments[i] ?? 0, reposts: reposts[i] ?? 0, reactions: reactions[i] ?? 0 }]));
});

export function useAnkhStats(uri: string): Stats {
  const relays = useAnkhRelays();
  const { data } = useQuery<Stats>({
    queryKey: statsKey(uri),
    queryFn: async () => (await stats(relays).get(uri)) ?? NO_STATS,
  });
  return data ?? NO_STATS;
}

/** The same of things from elsewhere, such as Nostr events. Most have nothing, so they're asked about less often. */
export function useAnkhTally(uri: string | undefined): Stats {
  const relays = useAnkhRelays();
  const { data } = useQuery<Stats>({
    queryKey: statsKey(uri ?? ''),
    queryFn: async () => (await stats(relays).get(uri!)) ?? NO_STATS,
    enabled: !!uri && relays.length > 0,
    staleTime: PROFILE_STALE_MS,
    retry: false,
  });
  return data ?? NO_STATS;
}
