import { useNostr } from '@nostrify/react';
import type { NostrEvent } from '@nostrify/nostrify';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { recordCopiedBy } from '@/ankh/lib/copies';
import { Batch } from '@/lib/batch';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { reactionEntry, type ReactionEntry } from '@/hooks/useEventInteractions';
import { type ExternalContent } from '@/lib/externalContent';
import { COMMENT_KINDS } from '@/lib/nostrEvents';

/** The user's reaction emoji string and the event tags (needed for custom emoji rendering). */
export interface ExternalUserReaction {
  emoji: string;
  tags: string[][];
}

type Pool = ReturnType<typeof useNostr>['nostr'];

/** Keeps one batch for each pool, and for each `who` it's asked for. */
function batchesOf<T>(load: (nostr: Pool, identifiers: string[], who: string) => Promise<ReadonlyMap<string, T>>) {
  const all = new WeakMap<Pool, Map<string, Batch<T>>>();
  return (nostr: Pool, who = ''): Batch<T> => {
    const ofPool = all.get(nostr) ?? new Map<string, Batch<T>>();
    all.set(nostr, ofPool);
    const batch = ofPool.get(who) ?? new Batch<T>((identifiers) => load(nostr, identifiers, who));
    ofPool.set(who, batch);
    return batch;
  };
}

const identifiersOf = (event: NostrEvent): string[] => [...new Set(event.tags.filter(([name]) => name === 'i').map(([, value]) => value))];

const userReactions = batchesOf<ExternalUserReaction>(async (nostr, identifiers, pubkey) => {
  const events = await nostr.query([{ kinds: [17], authors: [pubkey], '#i': identifiers }], { signal: AbortSignal.timeout(10_000) });
  const found = new Map<string, ExternalUserReaction>();
  // The newest is the one that counts.
  for (const event of [...events].sort((a, b) => a.created_at - b.created_at)) {
    for (const id of identifiersOf(event)) found.set(id, { emoji: event.content.trim() || '+', tags: event.tags });
  }
  return found;
});

export const externalUserReactionKey = (pubkey: string | undefined, identifier: string) => ['external-user-reaction', pubkey ?? '', identifier];

/**
 * Returns the current user's kind 17 reaction for a given external content identifier, if any.
 * Returns undefined while loading, null if no reaction, or an object with emoji + tags.
 */
export function useExternalUserReaction(identifier: string): ExternalUserReaction | null | undefined {
  const { nostr } = useNostr();
  const { user } = useCurrentUser();

  const { data } = useQuery({
    queryKey: externalUserReactionKey(user?.pubkey, identifier),
    queryFn: async (): Promise<ExternalUserReaction | null> => {
      const reaction = await userReactions(nostr, user!.pubkey).get(identifier);
      return reaction && reaction.emoji !== '-' ? reaction : null;
    },
    enabled: !!identifier && !!user,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  return data;
}

/** What was done on Nostr with something that isn't on it. */
export interface ExternalTally {
  /** Direct answers (NIP-22). */
  comments: number;
  /** People who reacted (NIP-25). */
  reactions: number;
}

const NO_TALLY: ExternalTally = { comments: 0, reactions: 0 };
const TALLY_LIMIT = 500;

const tallies = batchesOf<ExternalTally>(async (nostr, identifiers) => {
  const events = await nostr.query([{ kinds: [17, ...COMMENT_KINDS], '#i': identifiers, limit: TALLY_LIMIT }], { signal: AbortSignal.timeout(10_000) });
  const found = new Map<string, { comments: number; people: Set<string> }>(identifiers.map((id) => [id, { comments: 0, people: new Set() }]));
  for (const event of events) {
    for (const id of identifiersOf(event)) {
      const tally = found.get(id);
      if (!tally) continue;
      // A copy of an answer on Ankh is counted there.
      if (event.kind !== 17) tally.comments += recordCopiedBy(event) ? 0 : 1;
      else if (event.content.trim() !== '-') tally.people.add(event.pubkey);
    }
  }
  return new Map([...found].map(([id, { comments, people }]) => [id, { comments, reactions: people.size }]));
});

const externalTallyKey = (identifier: string) => ['external-tally', identifier];

/** Counts for one of many things on a page, which are all asked about at once. */
export function useExternalTally(identifier: string): ExternalTally {
  const { nostr } = useNostr();
  const { data } = useQuery({
    queryKey: externalTallyKey(identifier),
    queryFn: async () => (await tallies(nostr).get(identifier)) ?? NO_TALLY,
    enabled: !!identifier,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  return data ?? NO_TALLY;
}

/** Who reacted on Nostr to something that isn't on it, and how: the newest of each person's, the newest first. */
export function useExternalReactors(identifier: string | undefined) {
  const { nostr } = useNostr();
  return useQuery({
    queryKey: ['external-reactors', identifier ?? ''],
    queryFn: async ({ signal }): Promise<ReactionEntry[]> => {
      const events = await nostr.query([{ kinds: [17], '#i': [identifier!], limit: TALLY_LIMIT }], { signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) });
      const newest = new Map<string, NostrEvent>();
      for (const event of [...events].sort((a, b) => b.created_at - a.created_at)) {
        if (event.content.trim() !== '-' && !newest.has(event.pubkey)) newest.set(event.pubkey, event);
      }
      return [...newest.values()].flatMap((event) => reactionEntry(event) ?? []);
    },
    enabled: !!identifier,
    retry: false,
  });
}

/** Counts what the user just did, before relays do. */
export function stepExternalTally(client: QueryClient, identifier: string, step: Partial<ExternalTally>): void {
  client.setQueryData<ExternalTally>(externalTallyKey(identifier), (now) => now && {
    comments: Math.max(0, now.comments + (step.comments ?? 0)),
    reactions: Math.max(0, now.reactions + (step.reactions ?? 0)),
  });
}

/**
 * Returns the total reaction count for a given external content identifier (kind 17 events).
 */
export function useExternalReactionCount(content: ExternalContent | null | undefined): number {
  const { nostr } = useNostr();
  const identifier = content?.value ?? '';

  const { data } = useQuery({
    queryKey: ['external-reaction-count', identifier],
    queryFn: async ({ signal }): Promise<number> => {
      if (!identifier) return 0;
      const events = await nostr.query(
        [{ kinds: [17], '#i': [identifier], limit: 500 }],
        { signal },
      );
      return events.filter((e) => e.content.trim() !== '-').length;
    },
    enabled: !!identifier,
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  return data ?? 0;
}

/**
 * Returns the current user's repost event ID for a given external content identifier, if any.
 * Looks for kind 1 notes with an `#i` tag matching the identifier.
 * Returns undefined while loading, null if not shared, or the event ID string.
 */
export function useExternalRepostStatus(content: ExternalContent | null | undefined): string | null | undefined {
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const identifier = content?.value ?? '';

  const optimistic = queryClient.getQueryData<string | null>(['external-user-repost', identifier]);

  const { data } = useQuery({
    queryKey: ['external-user-repost', identifier],
    queryFn: async ({ signal }): Promise<string | null> => {
      if (!identifier || !user) return null;

      const events = await nostr.query(
        [{
          kinds: [1],
          authors: [user.pubkey],
          '#i': [identifier],
          limit: 1,
        }],
        { signal },
      );

      if (events.length === 0) return null;
      return events[0].id;
    },
    enabled: !!identifier && !!user && optimistic === undefined,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  if (optimistic !== undefined) return optimistic;
  return data;
}
