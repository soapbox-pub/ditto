import { useCallback, useMemo } from 'react';
import { useNostr } from '@nostrify/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useAppContext } from './useAppContext';
import { useCurrentUser } from './useCurrentUser';
import { useDiscoverCurators } from './useDiscoverCurators';
import { networkQueryOptions, trustNetworkKey, type NetworkStorageName } from './useDiscoverAuthors';
import { useFollowList } from './useFollowActions';
import { useNostrStorage } from './useNostrStorage';
import { curatorsKey, type DiscoverCurator } from '@/lib/discoverCurators';
import { getStorageKey } from '@/lib/storageKey';
import { loadTrustNetwork, TRUST_NETWORK_TTL } from '@/lib/trustNetwork';

/**
 * Below this many pubkeys the reader's own network is too thin to judge
 * strangers by alone (someone who follows ten people), so the curators'
 * network is added to it until it grows.
 */
export const THIN_NETWORK = 2000;

const NONE: ReadonlySet<string> = new Set();

export interface UseTrustNetworkReturn {
  /**
   * Whether a pubkey is in the reader's web of trust: the reader, their
   * follows, and everyone those follow. `undefined` until the network is
   * known, and callers then judge nobody by it, so posts show first and fold
   * once it arrives.
   */
  isTrusted: ((pubkey: string) => boolean) | undefined;
  /** Changes whenever `isTrusted` does, for query keys. */
  key: string;
}

/**
 * One stored network (see `trustNetwork.ts`), rebuilt through Discover's own
 * query when it's missing or a day old, so the two share one download.
 */
function useStoredNetwork(
  storageName: NetworkStorageName,
  seed: string | undefined,
  sources: DiscoverCurator[],
  excludeDirect: boolean,
  enabled: boolean,
) {
  const { nostr } = useNostr();
  const { store } = useNostrStorage();
  const { config } = useAppContext();
  const queryClient = useQueryClient();
  const storageKey = getStorageKey(config.appId, storageName);

  return useQuery({
    queryKey: ['trust-network', storageName, seed ?? ''],
    queryFn: async () => {
      const key = trustNetworkKey(storageName, seed!);
      const stored = await loadTrustNetwork(key);
      if (stored && Date.now() - stored.updatedAt < TRUST_NETWORK_TTL) return stored.pubkeys;
      try {
        // Forced past Discover's own freshness: its list may be current while
        // the whole network behind it was never stored (or is older).
        await queryClient.fetchQuery({
          ...networkQueryOptions(nostr, store, storageKey, { seed, sources, excludeDirect, storageName }),
          staleTime: 0,
        });
      } catch {
        if (stored) return stored.pubkeys;
        throw new Error('No trust network');
      }
      return (await loadTrustNetwork(key))?.pubkeys ?? stored?.pubkeys ?? NONE;
    },
    enabled: enabled && !!seed,
    staleTime: TRUST_NETWORK_TTL,
    gcTime: Infinity,
    retry: 1,
  });
}

/**
 * The reader's web of trust, for folding link posts from strangers (see
 * `untrustedLinks.ts`).
 *
 * Logged in with follows, it's their own friends-of-friends network, the one
 * Discover is built from, but whole. While that's thinner than
 * {@link THIN_NETWORK} (a newcomer's), or for anyone logged out or following
 * nobody, the curators' network counts too, so a new reader isn't left
 * judging everyone a stranger.
 */
export function useTrustNetwork(enabled = true): UseTrustNetworkReturn {
  const { user } = useCurrentUser();
  const { data: followData } = useFollowList();
  const curators = useDiscoverCurators();

  const userPubkey = user?.pubkey;
  const follows = followData?.pubkeys;
  const waitingForFollows = !!user && followData === undefined;
  const ownNetwork = !!user && !!follows && follows.length > 0;

  const ownSources = useMemo<DiscoverCurator[]>(
    () => (userPubkey ? [{ type: 'follows', pubkey: userPubkey }] : []),
    [userPubkey],
  );
  const own = useStoredNetwork('discoverNetwork', ownNetwork ? userPubkey : undefined, ownSources, true, enabled);

  const ownSize = own.data?.size ?? 0;
  const needCurated = !waitingForFollows && (!ownNetwork || (own.isFetched && ownSize < THIN_NETWORK));
  const curatorSeed = curatorsKey(curators) || undefined;
  const curated = useStoredNetwork('curatorNetwork', curatorSeed, curators, false, enabled && needCurated);

  const ready = !waitingForFollows && (ownNetwork ? own.isFetched : true) && (!needCurated || !curatorSeed || curated.isFetched);

  const ownSet = ownNetwork ? own.data : undefined;
  const curatedSet = needCurated ? curated.data : undefined;
  const followSet = useMemo(() => new Set(follows ?? []), [follows]);

  const isTrustedFn = useCallback(
    (pubkey: string): boolean =>
      pubkey === userPubkey ||
      followSet.has(pubkey) ||
      !!ownSet?.has(pubkey) ||
      !!curatedSet?.has(pubkey),
    [userPubkey, followSet, ownSet, curatedSet],
  );

  // A network that failed to build (and was never stored) leaves only the
  // reader and their follows, too few to judge strangers by.
  const known = (ownSet?.size ?? 0) + (curatedSet?.size ?? 0) > 0;
  const isTrusted = ready && known ? isTrustedFn : undefined;

  const key = [
    userPubkey ?? '',
    followData?.event?.id ?? '',
    ownSet ? own.dataUpdatedAt : 0,
    curatedSet ? curated.dataUpdatedAt : 0,
    isTrusted ? 1 : 0,
  ].join(':');

  return { isTrusted, key };
}
