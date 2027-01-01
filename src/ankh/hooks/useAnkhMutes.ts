// Whom and what the reader muted (upstream's kinds/mute.md). Only they and
// their relays know, so it's asked for as them.

import { isIdentity } from '@ankh-protocol/ankh/algs';
import { MUTE_KIND } from '@ankh-protocol/ankh/kinds';
import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import type { MuteListItem } from '@/lib/muteHelpers';

import { engine } from '../engine';
import type { NostrLink } from '../engine/types';
import type { SubjectBody } from '../lib/bodies';
import { nostrTargetOf } from '../lib/subject';
import { useAnkhRelays, useAnkhUser } from './useAnkh';

export const mutesKey = (me: string | undefined) => ['ankh', 'mutes', me ?? ''];

const NONE: AnkhRecord[] = [];
const NOBODY: NostrLink[] = [];
/** How many people a relay is asked about at once. */
const AT_ONCE = 200;

/** Where someone's own records are, or the app's relays if that can't be found out. */
const homesOf = async (me: string, relays: string[]): Promise<string[]> => (await engine.homes(me, relays).catch(() => undefined))?.relays ?? relays;

/** Whom or what a mute is of. */
export const subjectOfMute = (e: AnkhRecord): string => (e.body as unknown as SubjectBody).subject;

export function useAnkhMutes() {
  const relays = useAnkhRelays();
  const { me } = useAnkhUser();
  const { data = NONE } = useQuery({
    queryKey: mutesKey(me),
    queryFn: async () => (await engine.query({ where: { kind: MUTE_KIND, author: me! }, limit: 500 }, await homesOf(me!, relays), me)).records,
    enabled: !!me,
    staleTime: 5 * 60_000,
  });

  const subjects = useMemo(() => new Set(data.map(subjectOfMute)), [data]);

  // Who's muted here is muted on Nostr too, by the account that they linked. Only the relays that keep the mutes are asked for it, as they know of them already.
  const people = useMemo(() => [...subjects].filter(isIdentity).sort(), [subjects]);
  const { data: links = NOBODY } = useQuery({
    queryKey: ['ankh', 'muted-on-nostr', ...people],
    queryFn: async () => {
      const homes = await homesOf(me!, relays);
      const found: NostrLink[] = [];
      for (let i = 0; i < people.length; i += AT_ONCE) found.push(...await engine.nostrLinks(people.slice(i, i + AT_ONCE), homes));
      return found;
    },
    enabled: !!me && people.length > 0,
    staleTime: 10 * 60_000,
    placeholderData: keepPreviousData,
  });

  /** Whether a record is by someone muted, in a thread that is, or passes on either. */
  const isMuted = useCallback((e: AnkhRecord): boolean => {
    if (subjects.size === 0 || e.author === me) return false;
    const { ancestors, subject } = e.body;
    return subjects.has(e.author)
      || subjects.has(uriOf(e))
      || (typeof subject === 'string' && subjects.has(subject))
      || (Array.isArray(ancestors) && ancestors.some((uri) => typeof uri === 'string' && subjects.has(uri)));
  }, [subjects, me]);

  /** One's mutes of something: two devices may each have made one. Someone on Nostr is muted by those of their identities too. */
  const mutesOf = useCallback((subject: string) => {
    const target = nostrTargetOf(subject);
    const names = [subject, ...(target?.type === 'person' ? links.filter((l) => l.pubkey === target.pubkey).map((l) => l.identity) : [])];
    return data.filter((e) => names.includes(subjectOfMute(e)));
  }, [data, links]);

  /** What was muted of Nostr's, for its own filters. */
  const nostr = useMemo(() => [
    ...[...subjects].map(nostrTargetOf).flatMap((t): MuteListItem[] => (
      t?.type === 'person' ? [{ type: 'pubkey', value: t.pubkey }] : t?.type === 'event' ? [{ type: 'thread', value: t.id }] : []
    )),
    ...links.map((l): MuteListItem => ({ type: 'pubkey', value: l.pubkey })),
  ], [subjects, links]);

  return { mutes: data, isMuted, mutesOf, nostr };
}
