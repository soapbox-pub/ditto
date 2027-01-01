// Single records and their authors' profiles, asked for in batches, and the
// cache that feeds fill with what came along with them.

import { isIdentity } from '@ankh-protocol/ankh/algs';
import { COMMENT_KIND, PROFILE_KIND, REACTION_KIND, REPOST_KIND } from '@ankh-protocol/ankh/kinds';
import type { Filter } from '@ankh-protocol/ankh/query';
import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { engine } from '../engine';
import type { AnkhPage } from '../engine/types';
import { PROFILE_TABS_KIND, PROFILE_THEME_KIND, USER_STATUS_KIND } from '../kinds/definitions';
import { batches } from '@/lib/batch';
import { asProfile, asProfileTheme, asProfileTabs, asReaction, asRepost, asUserStatus, type ProfileBody, type ProfileTabBody, type ProfileThemeBody, type UserStatusBody } from '../lib/bodies';
import { readProfile } from '../lib/blocked';
import { NO_NOSTR_COPIES } from '../lib/feedFilters';
import { withHomes } from '../lib/homes';
import { authorIn } from '../lib/paths';
import { isRelayForAll } from '../lib/relayUrls';
import { useAnkhRelays, useAnkhUser } from './useAnkh';

const PROFILE_STALE_MS = 5 * 60_000;

export const profileKey = (identity: string) => ['ankh', 'profile', identity];
export const profileThemeKey = (identity: string) => ['ankh', 'profile-theme', identity];
export const profileTabsKey = (identity: string) => ['ankh', 'profile-tabs', identity];
export const statusKey = (identity: string) => ['ankh', 'user-status', identity];
export const recordKey = (uri: string) => ['ankh', 'record', uri];
export const mineKey = (me: string | undefined, uri: string) => ['ankh', 'mine', me ?? '', uri];
export const statsKey = (uri: string) => ['ankh', 'stats', uri];

/** What tells who someone is: their profile, and how it looks. */
const PEOPLE = { kind: { $in: [PROFILE_KIND, PROFILE_THEME_KIND] }, slot: '' };

/** For a query's `include`: that of each record's author. Relays want one kind in each. */
export const AUTHORS = [PROFILE_KIND, PROFILE_THEME_KIND].map((kind) => ({ where: { kind, slot: '', author: { $in: { $select: 'author' } } } })) as unknown as { where: Filter }[];

interface Person {
  profile?: AnkhRecord;
  theme?: AnkhRecord;
}

const people = batches(async (identities: string[], relays: string[]) => {
  const { records } = await engine.query({ where: { ...PEOPLE, author: { $in: identities } }, limit: 2 * identities.length }, relays);
  const found = new Map<string, Person>();
  for (const e of records) found.set(e.author, { ...found.get(e.author), [asProfile(e) ? 'profile' : 'theme']: e });
  return found;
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
    if (asProfileTheme(e)) client.setQueryData(profileThemeKey(e.author), e);
    client.setQueryData(recordKey(uriOf(e)), e);
  }
}

/** The same for a page that came with its `AUTHORS`. Those without a theme needn't be asked about again. */
export function keepPage(client: QueryClient, { records, included }: AnkhPage): void {
  keepRecords(client, [...included, ...records]);
  for (const e of included) if (asProfile(e)) client.setQueryData<AnkhRecord | null>(profileThemeKey(e.author), (theme) => theme ?? null);
}

/**
 * Someone's profile. Without one, `profile` is empty: a DID needs no profile to
 * be someone. It's empty as well if it's `blocked`, when nothing by them may be
 * shown either.
 */
export function useAnkhProfile(identity: string | undefined): { profile: ProfileBody; record: AnkhRecord | undefined; blocked: boolean; isLoading: boolean; hasFailed: boolean } {
  const relays = useAnkhRelays();
  const valid = !!identity && isIdentity(identity);
  const { data, isLoading, failureCount } = useQuery<AnkhRecord | null>({
    queryKey: profileKey(identity ?? ''),
    queryFn: async () => (await people(relays).get(identity!))?.profile ?? null,
    enabled: valid,
    staleTime: PROFILE_STALE_MS,
  });
  return { ...readProfile(data), record: data ?? undefined, isLoading, hasFailed: failureCount > 0 };
}

/** How someone's profile looks, if they chose that. */
export function useAnkhProfileTheme(identity: string | undefined): { theme: ProfileThemeBody | undefined; isFetched: boolean } {
  const relays = useAnkhRelays();
  const { data, isFetched } = useQuery<AnkhRecord | null>({
    queryKey: profileThemeKey(identity ?? ''),
    queryFn: async () => (await people(relays).get(identity!))?.theme ?? null,
    enabled: !!identity && isIdentity(identity),
    staleTime: PROFILE_STALE_MS,
  });
  return { theme: data ? asProfileTheme(data) : undefined, isFetched };
}

/** Which of someone's statuses Ditto shows and sets, as Nostr has it too (NIP-38). */
export const STATUS_SLOT = 'general';
const STATUS_STALE_MS = 60_000;

/** One record of someone's, from their homes too, for what's only asked about one person at a time. */
function useOneOf(identity: string | undefined, queryKey: string[], kind: string, slot: string, staleTime: number) {
  const relays = useAnkhRelays();
  return useQuery<AnkhRecord | null>({
    queryKey,
    queryFn: async () => (await engine.query({ where: { kind, slot, author: identity! }, limit: 1 }, await withHomes(identity!, relays))).records[0] ?? null,
    enabled: !!identity && isIdentity(identity),
    staleTime,
  });
}

/** What someone is up to, if they say. */
export function useAnkhStatus(identity: string | undefined): UserStatusBody | undefined {
  const { data } = useOneOf(identity, statusKey(identity ?? ''), USER_STATUS_KIND, STATUS_SLOT, STATUS_STALE_MS);
  const status = data ? asUserStatus(data) : undefined;
  return status?.content.trim() ? status : undefined;
}

/** The tabs that someone chose for their profile, or `null` if they didn't. */
export function useAnkhProfileTabs(identity: string): { tabs: ProfileTabBody[] | null; isFetched: boolean } {
  const { data, isFetched } = useOneOf(identity, profileTabsKey(identity), PROFILE_TABS_KIND, '', PROFILE_STALE_MS);
  return { tabs: (data && asProfileTabs(data)?.tabs) ?? null, isFetched };
}

/** The same as `useAnkhProfile` for someone's own page, which is worth asking their homes for one that Ditto's relays lack. */
export function useAnkhProfileFromHomes(identity: string) {
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const profile = useAnkhProfile(identity);
  const elsewhere = useQuery({
    queryKey: ['ankh', 'profile-from-homes', identity],
    queryFn: async () => {
      const { records } = await engine.query({ where: { ...PEOPLE, author: identity }, limit: 2 }, await withHomes(identity, relays));
      keepRecords(client, records);
      return records.length > 0;
    },
    enabled: !profile.isLoading && !profile.record && isIdentity(identity),
    staleTime: PROFILE_STALE_MS,
    retry: false,
  });
  // While relays don't answer, their page says so, so it isn't kept waiting for a name.
  return { ...profile, isLoading: (profile.isLoading || elsewhere.isLoading) && !profile.hasFailed };
}

/**
 * A record by its URI. If Ditto's relays don't have it, those that whoever
 * named it says do are asked, and then its author's homes.
 */
const recordQuery = (uri: string, relays: string[], hints: readonly string[] = []) => ({
  queryKey: recordKey(uri),
  queryFn: async (): Promise<AnkhRecord | null> => {
    const found = await records(relays).get(uri);
    if (found) return found;
    const author = authorIn(uri);
    const homes = author ? await engine.homes(author, relays).catch(() => undefined) : undefined;
    const more = [...new Set([...hints, ...(homes?.relays ?? [])])].filter((url) => isRelayForAll(url) && !relays.includes(url)).slice(0, 4);
    if (more.length === 0) return null;
    const { records: elsewhere } = await engine.query({ where: { 'meta.uri': uri }, limit: 1 }, more).catch(() => ({ records: [] }));
    return elsewhere.find((e) => uriOf(e) === uri) ?? null;
  },
  staleTime: PROFILE_STALE_MS,
});

export function useAnkhRecord(uri: string | undefined, hints: readonly string[] = []) {
  const relays = useAnkhRelays();
  return useQuery<AnkhRecord | null>({ ...recordQuery(uri ?? '', relays, hints), enabled: !!uri?.startsWith('ankh:') });
}

/** The same, for when it's needed and not before. */
export function useFindAnkhRecord(): (uri: string) => Promise<AnkhRecord | null> {
  const relays = useAnkhRelays();
  const client = useQueryClient();
  return useCallback((uri) => client.fetchQuery(recordQuery(uri, relays)), [client, relays]);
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

/**
 * How many people did what with each thing on a page: the largest counts that a
 * relay gives, so nothing to rely on. A comment that's a copy of one on Nostr
 * isn't counted, as its original is there.
 */
const stats = batches(async (uris: string[], relays: string[]) => {
  const count = (kind: string, path: string, more: Filter = {}) => engine.counts({ kind, [path]: { $in: uris }, ...more } as Filter, path, relays);
  const [comments, reposts, reactions] = await Promise.all([
    count(COMMENT_KIND, 'body.parent', NO_NOSTR_COPIES), count(REPOST_KIND, 'body.subject'), count(REACTION_KIND, 'body.subject'),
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
