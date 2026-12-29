import { useCallback, useState } from 'react';
import { useIntl } from 'react-intl';
import { useNostr } from '@nostrify/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAnkhUser, useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { useAnkhActions } from '@/ankh/hooks/useAnkhActions';
import { useMyAnkhFollows } from '@/ankh/hooks/useAnkhFollows';
import { asFollow } from '@/ankh/lib/bodies';
import { nostrPersonUri } from '@/ankh/lib/subject';
import { useCurrentUser } from './useCurrentUser';
import { useNostrPublish } from './useNostrPublish';
import { useNostrStorage } from './useNostrStorage';
import { useCacheFirstSeed } from './useCacheFirstSeed';
import { fetchFreshEvent } from '@/lib/fetchFreshEvent';
import { contactListPubkeys, fetchContactList } from '@/lib/contactList';
import type { NostrEvent } from '@nostrify/nostrify';

// ---------------------------------------------------------------------------
// useFollowList — cached view of the user's follow list for UI reads
// ---------------------------------------------------------------------------

export interface FollowListData {
  /** The raw kind 3 event (null if none found). */
  event: NostrEvent | null;
  /** All pubkeys from `p` tags, and those followed by Ankh records. */
  pubkeys: string[];
}

/** Adds the Nostr people whom the user follows by Ankh records. */
function withAnkhFollows(data: FollowListData, followed: string[]): FollowListData {
  const known = new Set(data.pubkeys);
  const more = followed.filter((pubkey) => !known.has(pubkey));
  return more.length > 0 ? { ...data, pubkeys: [...data.pubkeys, ...more] } : data;
}

/**
 * Cached hook to read the logged-in user's follow list.
 * Use this for **display only** (e.g. checking "is this person followed?").
 * For mutations, `useFollowActions` fetches fresh data before writing.
 *
 * Reads via `fetchContactList`, which queries relays then falls back to the
 * IndexedDB event store on a relay miss so an existing follow list isn't
 * blanked out by a transient empty response.
 */
export function useFollowList() {
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const { store } = useNostrStorage();
  const { me } = useAnkhUser();
  const { pubkeys: onAnkh, isLoaded: ankhLoaded } = useMyAnkhFollows();
  // The cache keeps what the kind 3 says, which is what a new one is made from.
  const select = useCallback((data: FollowListData) => withAnkhFollows(data, onAnkh), [onAnkh]);

  // Seed from the locally cached kind 3 so the follow list (and therefore the
  // home/follows feed, which gates on it) is available on first render without
  // waiting for the relay round-trip. The network query below stays
  // authoritative and overwrites this once it resolves.
  useCacheFirstSeed<FollowListData>({
    queryKey: user ? ['follow-list', user.pubkey] : undefined,
    filter: { kinds: [3], authors: user ? [user.pubkey] : [] },
    toData: (event) => ({ event, pubkeys: contactListPubkeys(event) }),
    getEvent: (data) => data.event ?? undefined,
  });

  return useQuery<FollowListData>({
    queryKey: ['follow-list', user?.pubkey ?? ''],
    queryFn: async ({ signal }) => {
      if (!user) return { event: null, pubkeys: [] };
      const event = await fetchContactList(nostr, store, user.pubkey, { signal, timeout: 5000 });
      return { event, pubkeys: contactListPubkeys(event) };
    },
    enabled: !!user || (!!me && ankhLoaded),
    staleTime: 5 * 60 * 1000,
    select,
  });
}

// ---------------------------------------------------------------------------
// useFollowActions — safe follow / unfollow mutation
// ---------------------------------------------------------------------------

export interface UseFollowActionsReturn {
  /** Whether a follow/unfollow mutation is in progress. */
  isPending: boolean;
  /** Follow a pubkey. Fetches the freshest kind 3 first, then publishes. */
  follow: (pubkey: string) => Promise<void>;
  /** Unfollow a pubkey. Fetches the freshest kind 3 first, then publishes. */
  unfollow: (pubkey: string) => Promise<void>;
  /**
   * Follow many pubkeys in a single kind 3 publish. Fetches the freshest kind 3
   * first, merges in any pubkeys not already followed, and preserves all
   * existing tags + content. Returns the count of pubkeys newly added.
   */
  followMany: (pubkeys: string[]) => Promise<number>;
}

/**
 * Safe follow / unfollow actions modelled after the follow-party project.
 *
 * Key safety properties:
 * 1. Fetches the freshest kind 3 event from multiple relays **right before** mutating.
 * 2. Picks the event with the highest `created_at` across all relay responses.
 * 3. Preserves **all** existing tags (not just `p` tags) so non-follow metadata is not lost.
 * 4. Preserves the `content` field (some clients store relay hints there).
 */
export function useFollowActions(): UseFollowActionsReturn {
  const intl = useIntl();
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const { mutateAsync: publishEvent } = useNostrPublish();
  const queryClient = useQueryClient();
  const { store } = useNostrStorage();

  const [isPending, setIsPending] = useState(false);

  /**
   * Read the contact list to rebuild from, refusing to fall back to an empty
   * base when we have reason to believe one exists.
   *
   * A kind 3 is replaceable, so publishing one built from nothing replaces the
   * user's real follow list on every relay it reaches — a social graph that
   * may have taken years to build, gone in one event. `fetchFreshEvent`
   * already uses the local store as a floor, but `NPool.query` swallows relay
   * errors and returns an empty array, so a null result means either "this
   * account has no contact list" or "no relay answered". The display query
   * cache is consulted as a last floor before accepting the former.
   */
  const readContactList = useCallback(async (): Promise<NostrEvent | null> => {
    if (!user) throw new Error('Not logged in');

    const fresh = await fetchFreshEvent(nostr, { kinds: [3], authors: [user.pubkey] }, { store });
    if (fresh) return fresh;

    const known = queryClient.getQueryData<FollowListData>(['follow-list', user.pubkey]);
    if (known?.event) return known.event;

    // Nothing anywhere agrees that a contact list exists, but the app has
    // already rendered follows for this user — the reads went backwards, and
    // publishing now would drop every one of them.
    if (known && known.pubkeys.length > 0) {
      throw new Error(intl.formatMessage({ id: 'followActions.error.stillLoading', defaultMessage: 'Your follow list is still loading. Please try again in a moment.' }));
    }

    return null;
  }, [nostr, user, queryClient, store, intl]);

  const mutateFollowList = useCallback(
    async (targetPubkey: string, action: 'follow' | 'unfollow') => {
      if (!user) throw new Error('Not logged in');
      setIsPending(true);

      try {
        // ① Fetch the freshest kind 3 event via pool, falling back to the
        // locally cached copy so a relay miss can't wipe the follow list.
        const prev = await readContactList();

        // ② Separate tags into `p` tags (follow entries) and everything else
        const existingTags = prev?.tags ?? [];
        const pTags = existingTags.filter(([name]) => name === 'p');
        const nonPTags = existingTags.filter(([name]) => name !== 'p');

        // ③ Compute the new set of `p` tags
        let newPTags: string[][];
        if (action === 'follow') {
          // Add only if not already present (dedup)
          const alreadyFollowed = pTags.some(([, pk]) => pk === targetPubkey);
          newPTags = alreadyFollowed ? pTags : [...pTags, ['p', targetPubkey]];
        } else {
          // Remove the target pubkey
          newPTags = pTags.filter(([, pk]) => pk !== targetPubkey);
        }

        // ④ Rebuild the full tag array: non-p tags first, then p tags
        const newTags = [...nonPTags, ...newPTags];

        // ⑤ Preserve the content field (relay hints / petnames in some clients)
        const content = prev?.content ?? '';

        const published = await publishEvent({
          kind: 3,
          content,
          tags: newTags,
          prev: prev ?? undefined,
        });

        // ⑥ Optimistically reflect the new follow list immediately. Relays often
        // haven't indexed the just-published event yet, so an immediate refetch
        // would read stale data and the UI wouldn't update until a later reload.
        // Seed the store + query cache with the event we just published so the
        // cache-fallback path in `fetchContactList` is also correct.
        void store.event(published);
        queryClient.setQueryData<FollowListData>(['follow-list', user.pubkey], {
          event: published,
          pubkeys: contactListPubkeys(published),
        });

        // ⑦ Invalidate so the relay copy stays authoritative once it propagates.
        queryClient.invalidateQueries({ queryKey: ['follow-list'] });
      } finally {
        setIsPending(false);
      }
    },
    [readContactList, user, publishEvent, queryClient, store],
  );

  // Whichever account is in front does the following. Unfollowing takes someone
  // off both lists, as they'd still be followed otherwise.
  const front = useFrontProtocol();
  const { records: ankhRecords } = useMyAnkhFollows();
  const ankh = useAnkhActions();

  const follow = useCallback(async (pubkey: string) => {
    if (front !== 'ankh') return mutateFollowList(pubkey, 'follow');
    setIsPending(true);
    try {
      await ankh.follow(nostrPersonUri(pubkey));
    } finally {
      setIsPending(false);
    }
  }, [front, ankh, mutateFollowList]);

  const unfollow = useCallback(async (pubkey: string) => {
    const uri = nostrPersonUri(pubkey);
    const onAnkh = ankhRecords.filter((e) => asFollow(e)?.subject === uri);
    if (onAnkh.length > 0) {
      setIsPending(true);
      try {
        for (const e of onAnkh) await ankh.unfollow(e);
      } finally {
        setIsPending(false);
      }
    }
    const known = user && queryClient.getQueryData<FollowListData>(['follow-list', user.pubkey]);
    if (user && (onAnkh.length === 0 || known?.pubkeys.includes(pubkey))) await mutateFollowList(pubkey, 'unfollow');
  }, [ankhRecords, ankh, user, queryClient, mutateFollowList]);

  const followMany = useCallback(
    async (pubkeys: string[]): Promise<number> => {
      if (front === 'ankh') {
        const followed = new Set(ankhRecords.map((e) => asFollow(e)?.subject));
        const more = [...new Set(pubkeys.map(nostrPersonUri))].filter((uri) => !followed.has(uri));
        setIsPending(true);
        try {
          // Each is a record of its own, and relays limit how many come at once.
          for (const uri of more) await ankh.follow(uri);
        } finally {
          setIsPending(false);
        }
        return more.length;
      }
      if (!user) throw new Error('Not logged in');
      setIsPending(true);

      try {
        // ① Fetch the freshest kind 3 event via pool, falling back to the
        // locally cached copy so a relay miss can't wipe the follow list.
        const prev = await readContactList();

        // ② Separate p-tags from everything else (preserve relay hints, petnames, etc.)
        const existingTags = prev?.tags ?? [];
        const existingPTags = existingTags.filter(([name]) => name === 'p');
        const nonPTags = existingTags.filter(([name]) => name !== 'p');
        const existingPubkeys = new Set(existingPTags.map(([, pk]) => pk));

        // ③ Compute the additions: dedupe input + filter out already-followed + skip self
        const seen = new Set<string>();
        const newPTags: string[][] = [];
        for (const pk of pubkeys) {
          if (!pk || pk === user.pubkey || existingPubkeys.has(pk) || seen.has(pk)) continue;
          seen.add(pk);
          newPTags.push(['p', pk]);
        }

        // Nothing to add — skip the publish to avoid a no-op kind 3 broadcast
        if (newPTags.length === 0) return 0;

        // ④ Publish (non-p tags first, then existing p tags, then new p tags)
        const published = await publishEvent({
          kind: 3,
          content: prev?.content ?? '',
          tags: [...nonPTags, ...existingPTags, ...newPTags],
          prev: prev ?? undefined,
        });

        // ⑤ Optimistically reflect the new follow list immediately (see
        // mutateFollowList for why we seed the store + cache before the relay
        // has indexed the event).
        void store.event(published);
        queryClient.setQueryData<FollowListData>(['follow-list', user.pubkey], {
          event: published,
          pubkeys: contactListPubkeys(published),
        });

        // ⑥ Invalidate so the relay copy stays authoritative once it propagates.
        queryClient.invalidateQueries({ queryKey: ['follow-list'] });

        return newPTags.length;
      } finally {
        setIsPending(false);
      }
    },
    [readContactList, user, publishEvent, queryClient, store, front, ankhRecords, ankh],
  );

  return { isPending, follow, unfollow, followMany };
}
