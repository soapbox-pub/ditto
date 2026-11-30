import { openDatabase, STORE } from '@/lib/db';

/**
 * The reader's web of trust: everyone in a friends-of-friends network, built
 * from the same contact lists as Discover's (see `fetchDiscoverNetwork`), but
 * whole rather than cut to Discover's top 5,000. A trust check needs the long
 * tail: a real friend-of-a-friend is often followed by just one of your
 * follows, and Discover's cut leaves them out.
 *
 * Kept in IndexedDB (tens of thousands of pubkeys are too much for
 * localStorage's quota) and in memory, so it still works where IndexedDB
 * doesn't, for as long as the page lives.
 */

/**
 * Most pubkeys a trust network keeps, most-followed first. Far above any
 * network seen in practice (a 558-follow account's is about 31,000), so it
 * only bounds memory for an account following thousands.
 */
export const TRUST_NETWORK_LIMIT = 150_000;

/** How long a stored network is used before it's rebuilt, as Discover's is. */
export const TRUST_NETWORK_TTL = 24 * 60 * 60 * 1000;

export interface TrustNetwork {
  updatedAt: number;
  pubkeys: ReadonlySet<string>;
}

interface StoredTrustNetwork {
  updatedAt: number;
  /** Pubkeys concatenated without a separator (each is 64 hex chars). */
  pubkeys: string;
}

const memory = new Map<string, TrustNetwork>();

function toSet(joined: string): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i + 64 <= joined.length; i += 64) set.add(joined.slice(i, i + 64));
  return set;
}

/** The stored network for `key`, if any (however old). */
export async function loadTrustNetwork(key: string): Promise<TrustNetwork | undefined> {
  const cached = memory.get(key);
  if (cached) return cached;
  try {
    const db = await openDatabase();
    const stored = (await db?.get(STORE.TRUST_NETWORK, key)) as StoredTrustNetwork | undefined;
    if (!stored || typeof stored.pubkeys !== 'string' || typeof stored.updatedAt !== 'number') return undefined;
    const network = { updatedAt: stored.updatedAt, pubkeys: toSet(stored.pubkeys) };
    memory.set(key, network);
    return network;
  } catch {
    return undefined;
  }
}

/** Store a freshly built network for `key`. Never throws. */
export async function saveTrustNetwork(key: string, pubkeys: readonly string[]): Promise<void> {
  const updatedAt = Date.now();
  memory.set(key, { updatedAt, pubkeys: new Set(pubkeys) });
  try {
    const db = await openDatabase();
    const stored: StoredTrustNetwork = { updatedAt, pubkeys: pubkeys.join('') };
    await db?.put(STORE.TRUST_NETWORK, stored, key);
  } catch {
    // Quota or no IndexedDB; the in-memory copy still works.
  }
}
