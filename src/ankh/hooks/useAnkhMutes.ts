// Whom and what the reader muted (upstream's kinds/mute.md). Only they and
// their relays know, so it's asked for as them.

import { MUTE_KIND } from '@ankh-protocol/ankh/kinds';
import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import type { MuteListItem } from '@/lib/muteHelpers';

import { engine } from '../engine';
import type { SubjectBody } from '../lib/bodies';
import { nostrTargetOf } from '../lib/subject';
import { useAnkhRelays, useAnkhUser } from './useAnkh';

export const mutesKey = (me: string | undefined) => ['ankh', 'mutes', me ?? ''];

const NONE: AnkhRecord[] = [];

export function useAnkhMutes() {
  const relays = useAnkhRelays();
  const { me } = useAnkhUser();
  const { data = NONE } = useQuery({
    queryKey: mutesKey(me),
    queryFn: async () => {
      const homes = await engine.homes(me!, relays).catch(() => undefined);
      return (await engine.query({ where: { kind: MUTE_KIND, author: me! }, limit: 500 }, homes?.relays ?? relays, me)).records;
    },
    enabled: !!me,
    staleTime: 5 * 60_000,
  });

  const subjects = useMemo(() => new Set(data.map((e) => (e.body as unknown as SubjectBody).subject)), [data]);

  /** Whether a record is by someone muted, in a thread that is, or passes on either. */
  const isMuted = useCallback((e: AnkhRecord): boolean => {
    if (subjects.size === 0 || e.author === me) return false;
    const { ancestors, subject } = e.body;
    return subjects.has(e.author)
      || subjects.has(uriOf(e))
      || (typeof subject === 'string' && subjects.has(subject))
      || (Array.isArray(ancestors) && ancestors.some((uri) => typeof uri === 'string' && subjects.has(uri)));
  }, [subjects, me]);

  /** One's mutes of something: two devices may each have made one. */
  const mutesOf = useCallback((subject: string) => data.filter((e) => (e.body as unknown as SubjectBody).subject === subject), [data]);

  /** What was muted of Nostr's, for its own filters. */
  const nostr = useMemo(() => [...subjects].map(nostrTargetOf).flatMap((t): MuteListItem[] => (
    t?.type === 'person' ? [{ type: 'pubkey', value: t.pubkey }] : t?.type === 'event' ? [{ type: 'thread', value: t.id }] : []
  )), [subjects]);

  return { mutes: data, isMuted, mutesOf, nostr };
}
