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
 * where the user was in it, or read on while Ankh's were missing.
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

/**
 * Blends Ankh's newest into a Nostr feed whose order says something of its own,
 * such as what's popular: each keeps its order, and they take turns one by one,
 * beginning with `first`, for as long as both have any.
 *
 * As in `mixByTime`, what one has more of waits while the other has another
 * page, whose items belong in between, and `keepNostr` shows it at once.
 */
export function mixByTurns<N, A>(nostr: Timeline<N>, ankh: Timeline<A>, first: 'nostr' | 'ankh', keepNostr = false): Mixed<N, A> {
  const waitsFor = ({ items, hasMore }: Timeline<unknown>) => (hasMore && items.length > 0 ? items.length : Infinity);
  const fromNostr = nostr.items.slice(0, keepNostr ? undefined : waitsFor(ankh)).map((item) => ({ protocol: 'nostr' as const, key: nostr.keyOf(item), item }));
  const fromAnkh = ankh.items.slice(0, waitsFor(nostr)).map((item) => ({ protocol: 'ankh' as const, key: ankh.keyOf(item), item }));
  const [one, other] = first === 'nostr' ? [fromNostr, fromAnkh] : [fromAnkh, fromNostr];
  const items: MixedItem<N, A>[] = [];
  for (let i = 0; i < Math.max(one.length, other.length); i++) items.push(...one.slice(i, i + 1), ...other.slice(i, i + 1));
  if (!nostr.hasMore && !ankh.hasMore) return { items };
  if (nostr.hasMore && ankh.hasMore) return { items, next: nostr.items.length <= ankh.items.length ? 'nostr' : 'ankh' };
  return { items, next: nostr.hasMore ? 'nostr' : 'ankh' };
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

/** An item of either protocol's, or two of them in one. */
export type JoinedItem<N, A> = MixedItem<N, A> | { protocol: 'both'; key: string; nostr: N; ankh: A };

interface Side<T> {
  /** All that's loaded, also what isn't in the list yet. */
  items: readonly T[];
  /** What an item is about, if it may be joined with the other protocol's one about the same. */
  aboutOf: (item: T) => string | undefined;
}

/** Makes one item of what each protocol has about the same thing, where the first of the two is. */
export function joinSame<N, A>(items: readonly MixedItem<N, A>[], nostr: Side<N>, ankh: Side<A>): JoinedItem<N, A>[] {
  const byAbout = <T>({ items, aboutOf }: Side<T>) => new Map(items.map((item) => [aboutOf(item), item]));
  const [ofNostr, ofAnkh] = [byAbout(nostr), byAbout(ankh)];
  const joined = new Set<string>();
  return items.flatMap((i): JoinedItem<N, A>[] => {
    const about = i.protocol === 'nostr' ? nostr.aboutOf(i.item) : ankh.aboutOf(i.item);
    const [fromNostr, fromAnkh] = [ofNostr.get(about), ofAnkh.get(about)];
    if (about === undefined || fromNostr === undefined || fromAnkh === undefined) return [i];
    if (joined.has(about)) return [];
    joined.add(about);
    return [{ protocol: 'both', key: about, nostr: fromNostr, ankh: fromAnkh }];
  });
}
