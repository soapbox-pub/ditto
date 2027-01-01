/**
 * One list out of two protocols' feeds. Each item stays what it is, an Ankh
 * record's or a Nostr event's, and says which, so that it's drawn by its own
 * protocol's components.
 */
export type MixedItem<N, A> =
  | { protocol: 'nostr'; key: string; item: N }
  | { protocol: 'ankh'; key: string; item: A };

export interface Timeline<T> {
  items: readonly T[];
  /** Milliseconds. */
  timeOf: (item: T) => number;
  keyOf: (item: T) => string;
  /** There is more, older than all of `items`. */
  hasMore: boolean;
}

export interface Mixed<N, A> {
  items: MixedItem<N, A>[];
  /** Whose next page has to come before more can be shown, if either has one. */
  next?: 'nostr' | 'ankh';
}

/** How far down a feed is complete: older items may still have others between them. */
function horizonOf<T>({ items, timeOf, hasMore }: Timeline<T>): number {
  if (!hasMore || items.length === 0) return -Infinity;
  return items.reduce((oldest, item) => Math.min(oldest, timeOf(item)), Infinity);
}

/**
 * Merges two feeds by time. Items older than what both have loaded wait, as
 * the other's next page may belong above them: so pages only ever add to the
 * end, and nothing moves under the reader.
 *
 * `keepNostr` shows every Nostr item at once, for a feed that was restored to
 * where the user was in it.
 */
export function mixByTime<N, A>(nostr: Timeline<N>, ankh: Timeline<A>, keepNostr = false): Mixed<N, A> {
  const [forNostr, forAnkh] = [horizonOf(nostr), horizonOf(ankh)];
  const horizon = Math.max(forNostr, forAnkh);
  const all = [
    ...nostr.items.map((item) => ({ time: nostr.timeOf(item), entry: { protocol: 'nostr' as const, key: nostr.keyOf(item), item } })),
    ...ankh.items.map((item) => ({ time: ankh.timeOf(item), entry: { protocol: 'ankh' as const, key: ankh.keyOf(item), item } })),
  ];
  const items = all.filter(({ time, entry }) => time >= horizon || (keepNostr && entry.protocol === 'nostr')).sort((a, b) => b.time - a.time).map(({ entry }) => entry);
  if (!nostr.hasMore && !ankh.hasMore) return { items };
  if (nostr.hasMore && ankh.hasMore) return { items, next: forNostr >= forAnkh ? 'nostr' : 'ankh' };
  return { items, next: nostr.hasMore ? 'nostr' : 'ankh' };
}

/** How many Nostr items come before each Ankh one in a feed that isn't by time. */
const NOSTR_PER_ANKH = 2;

/**
 * Mixes Ankh's newest into a Nostr feed whose order says something of its own,
 * such as what's popular: each keeps its order, and they take turns.
 */
export function mixByTurns<N, A>(nostr: Timeline<N>, ankh: Timeline<A>): Mixed<N, A> {
  const items: MixedItem<N, A>[] = [];
  const fromAnkh = (item: A) => items.push({ protocol: 'ankh', key: ankh.keyOf(item), item });
  let taken = 0;
  nostr.items.forEach((item, i) => {
    if (i % NOSTR_PER_ANKH === 0 && taken < ankh.items.length) fromAnkh(ankh.items[taken++]);
    items.push({ protocol: 'nostr', key: nostr.keyOf(item), item });
  });
  // Nostr's next page would push these down.
  if (!nostr.hasMore) for (; taken < ankh.items.length; taken++) fromAnkh(ankh.items[taken]);

  const ankhIsShort = ankh.hasMore && ankh.items.length < Math.ceil(nostr.items.length / NOSTR_PER_ANKH);
  if (ankhIsShort || (ankh.hasMore && !nostr.hasMore)) return { items, next: 'ankh' };
  return nostr.hasMore ? { items, next: 'nostr' } : { items };
}

/** What `withoutCopies` has to know of an item: what it shows, and what that says it's a copy of, each by its URI. */
export interface Shown {
  uri?: string;
  original?: string;
}

/**
 * Leaves out each item that's a copy of what another in the same list shows.
 * Whether it is one, only the item itself says. That doesn't matter, as what it
 * says it's a copy of is there to read.
 */
export function withoutCopies<N, A>(items: MixedItem<N, A>[], shownBy: (item: MixedItem<N, A>) => Shown): MixedItem<N, A>[] {
  const all = items.map((item) => ({ item, ...shownBy(item) }));
  if (!all.some((i) => i.original)) return items;
  const originals = new Map(all.flatMap((i) => (i.uri ? [[i.uri, i.original]] : [])));
  return all.filter(({ uri, original, item }) => {
    if (!original || !originals.has(original)) return true;
    // Of two that each say they're a copy of the other, one stays.
    return originals.get(original) === uri && item.protocol === 'nostr';
  }).map(({ item }) => item);
}
