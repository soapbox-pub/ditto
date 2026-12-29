// 08 §11.1: split counts of much, answered from the hashes of their pieces,
// which are kept, so that only the pieces that changed are read again.

import { isObject, fail } from './codec.ts';
import { compareStrings, type Filter } from './query.ts';
import { timeOf, type AnkhRecord } from './record.ts';
import { compareEntries, endsPiece, hashIds, type Entry, type SplitCount, type SplitRange } from './sync.ts';

/** The most filters whose pieces are kept: each is checked for every record that comes or goes. */
const MAX_KEPT = 16;

/** An entry with when its record expires, which takes it out of its piece. */
export type ExpiringEntry = Entry & { expires?: string | null };

/** Reads what a filter matches, by `updated` and then id: after one entry, up to and with another, and no more than `limit` of them, with whether there may be more. Undefined if it can't. */
export type ReadEntries = (o: { after?: Entry; upto?: Entry; limit: number }) => { entries: ExpiringEntry[]; more: boolean } | undefined;

/** Some entries in a row: all of a piece, or those of it in the times asked for. */
interface Run {
  count: number;
  /** The `updated` of its first and last entry. */
  first: string;
  last: string;
  /** What `hashIds` gives of all its ids. */
  hash: string;
  entries(): readonly Entry[];
}

/** A piece (08 §11.1): what's after the piece before it, up to and with `end`; or in the last, whatever is left. */
interface Piece extends Omit<Run, 'entries'> {
  end?: Entry;
  /** Something in it came or went since it was read. */
  stale: boolean;
  /** When the first of it to expire does. */
  expires?: string;
}

/** The times a filter asks for. */
export interface Times {
  from?: { time: string; with: boolean };
  to?: { time: string; with: boolean };
}

/** Is a time before those asked for, or after them? */
const before = (t: string, { from }: Times) => from !== undefined && (from.with ? t < from.time : t <= from.time);
const after = (t: string, { to }: Times) => to !== undefined && (to.with ? t > to.time : t >= to.time);

/**
 * A filter without the bounds on `updated` that every match meets, and those
 * bounds: whoever compares adds them to the same filter each time (07 §6.2).
 */
export function withoutTimes(where: Filter): { base: Filter; times: Times } {
  const times: Times = {};
  const take = (v: unknown): boolean => {
    if (!isObject(v)) return false;
    const ops = Object.entries(v);
    if (ops.length === 0 || !ops.every(([op, x]) => typeof x === 'string' && ['$gt', '$gte', '$lt', '$lte'].includes(op))) return false;
    for (const [op, x] of ops as [string, string][]) {
      const bound = { time: x, with: op.endsWith('e') };
      if (op.startsWith('$g')) {
        // The later one, and of the same time, the one without it.
        if (!times.from || x > times.from.time || (x === times.from.time && !bound.with)) times.from = bound;
      } else if (!times.to || x < times.to.time || (x === times.to.time && !bound.with)) times.to = bound;
    }
    return true;
  };
  const base: Filter = {};
  for (const [k, v] of Object.entries(where)) {
    if (k === 'updated' && take(v)) continue;
    if (k !== '$and') base[k] = v;
    else {
      const rest = (v as Filter[]).filter((x) => !(Object.keys(x).length === 1 && take(x.updated)));
      if (rest.length > 0) base.$and = rest as never;
    }
  }
  return { base, times };
}

/** Split runs into at most `n` ranges, as `splitEntries` does their entries, reading only the runs that a range ends inside. */
export function splitRuns(runs: readonly Run[], n: number): SplitCount {
  const total = runs.reduce((sum, r) => sum + r.count, 0);
  const size = Math.ceil(total / n);
  const ranges: SplitRange[] = [];
  let i = 0;
  let at = 0;
  while (i < runs.length) {
    const from = at === 0 ? runs[i]!.first : runs[i]!.entries()[at]!.updated;
    const hashes: string[] = [];
    let count = 0;
    let last = '';
    /** Take a run's entries from `at` to `end`. */
    const take = (end: number) => {
      const r = runs[i]!;
      const whole = at === 0 && end === r.count;
      hashes.push(whole ? r.hash : hashIds(r.entries().slice(at, end)));
      last = end === r.count ? r.last : r.entries()[end - 1]!.updated;
      count += end - at;
      at = end === r.count ? 0 : end;
      if (at === 0) i++;
    };
    while (count < size && i < runs.length) {
      const r = runs[i]!;
      let end = Math.min(r.count, at + size - count);
      if (end < r.count) {
        const entries = r.entries();
        while (end < r.count && entries[end]!.updated === entries[end - 1]!.updated) end++;
      }
      take(end);
    }
    // What has the time of its last is in it too, in the next runs as well.
    while (at === 0 && i < runs.length && runs[i]!.first === last) {
      const r = runs[i]!;
      take(r.last === last ? r.count : r.entries().findIndex((e) => e.updated !== last));
    }
    ranges.push({ from, count, fingerprint: hashIds(hashes) });
  }
  return { count: total, ranges };
}

/** All that one filter matches, in pieces. */
class Pieces {
  readonly where: Filter;
  /** Always at least one, the last, which has no `end`. */
  private pieces: Piece[] = [{ count: 0, first: '', last: '', hash: '', stale: true }];
  /** Whether it's told of what comes and goes. */
  live = true;

  constructor(where: Filter) {
    this.where = where;
  }

  /** The piece an entry is in, or would be. */
  touch(e: Entry): void {
    let lo = 0;
    let hi = this.pieces.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (compareEntries(this.pieces[mid]!.end!, e) < 0) lo = mid + 1;
      else hi = mid;
    }
    this.pieces[lo]!.stale = true;
  }

  /**
   * Read again what changed, some at a time, and yield after each read of
   * much. When it's done, it returns the time it's right for, or undefined if
   * it can't be read, or is no longer told of changes.
   */
  *refresh(read: (now: string) => ReadEntries, now: () => string, step: number): Generator<void, string | undefined> {
    let limit = step;
    for (let i = 0, time = now(); ; ) {
      const stale = (p: Piece) => p.stale || (p.expires !== undefined && p.expires <= time);
      while (i < this.pieces.length && !stale(this.pieces[i]!)) i++;
      if (i === this.pieces.length) return time;
      let j = i;
      while (j + 1 < this.pieces.length && stale(this.pieces[j + 1]!)) j++;
      const end = this.pieces[j]!.end;
      const found = read(time)({ ...(i === 0 ? {} : { after: this.pieces[i - 1]!.end! }), ...(end ? { upto: end } : {}), limit });
      if (!found) return undefined;
      const { entries, more } = found;
      const made: Piece[] = [];
      let start = 0;
      entries.forEach((e, k) => {
        if (!endsPiece(e.id)) return;
        made.push(pieceOf(entries.slice(start, k + 1), { id: e.id, updated: e.updated }));
        start = k + 1;
      });
      if (more) {
        // The rest of it is read next. One piece longer than what was read takes a longer read.
        if (made.length === 0) limit *= 2;
        made.push({ count: 0, first: '', last: '', hash: '', stale: true, ...(end ? { end } : {}) });
      } else if (end === undefined) made.push(pieceOf(entries.slice(start)));
      // What ended it is gone, so what's left of it is the start of the next.
      else if (start < entries.length) this.pieces[j + 1]!.stale = true;
      this.pieces.splice(i, j - i + 1, ...made);
      if (entries.length >= step || more) {
        yield;
        if (!this.live) return undefined;
        i = 0;
        time = now();
      }
    }
  }

  get count(): number {
    return this.pieces.reduce((n, p) => n + p.count, 0);
  }

  split(times: Times, n: number, read: ReadEntries): SplitCount {
    const runs: Run[] = [];
    this.pieces.forEach((p, i) => {
      if (p.count === 0 || before(p.last, times) || after(p.first, times)) return;
      let held: readonly Entry[] | undefined;
      const entries = () => (held ??= (read({ ...(i === 0 ? {} : { after: this.pieces[i - 1]!.end! }), ...(p.end ? { upto: p.end } : {}), limit: Infinity }) ?? fail('failed', 'what was read once can be read again')).entries);
      if (!before(p.first, times) && !after(p.last, times)) {
        runs.push({ count: p.count, first: p.first, last: p.last, hash: p.hash, entries });
        return;
      }
      const part = entries().filter((e) => !before(e.updated, times) && !after(e.updated, times));
      if (part.length > 0) runs.push({ count: part.length, first: part[0]!.updated, last: part.at(-1)!.updated, hash: hashIds(part), entries: () => part });
    });
    return splitRuns(runs, n);
  }
}

function pieceOf(entries: readonly ExpiringEntry[], end?: Entry): Piece {
  let expires: string | undefined;
  for (const e of entries) if (e.expires && (expires === undefined || compareStrings(e.expires, expires) < 0)) expires = e.expires;
  return {
    count: entries.length,
    first: entries[0]?.updated ?? '',
    last: entries.at(-1)?.updated ?? '',
    hash: entries.length === 0 ? '' : hashIds(entries),
    stale: false,
    ...(end ? { end } : {}),
    ...(expires === undefined ? {} : { expires }),
  };
}

export class Splits {
  /** By filter, the least recently used first. */
  private readonly kept = new Map<string, Pieces>();
  /** Those being read for the first time. */
  private readonly started = new Map<string, Pieces>();
  private readonly matches: (e: AnkhRecord, where: Filter) => boolean;
  private readonly step: number;

  /** `matches` tells whether a record matches a filter, whether or not it has expired; `step` is how many entries are read at a time. */
  constructor(matches: (e: AnkhRecord, where: Filter) => boolean, step: number) {
    this.matches = matches;
    this.step = step;
  }

  /** Whether there is any to keep up to date. */
  get empty(): boolean {
    return this.kept.size === 0 && this.started.size === 0;
  }

  /**
   * Split what a filter's current versions are, yielding now and then while
   * much is read. Undefined if it isn't kept, and won't be: when only some
   * times are asked for of what no one asked all of, or it can't be read.
   */
  *split(where: Filter, n: number, read: (now: string) => ReadEntries, now: () => string, keepFrom: number): Generator<void, SplitCount | undefined> {
    const { base, times } = withoutTimes(where);
    const key = JSON.stringify(base);
    let pieces = this.kept.get(key) ?? this.started.get(key);
    if (!pieces) {
      if (times.from || times.to) return undefined;
      this.started.set(key, (pieces = new Pieces(base)));
    }
    let time: string | undefined;
    try {
      time = yield* pieces.refresh(read, now, this.step);
    } finally {
      if (time === undefined) this.drop(key, pieces);
    }
    if (time === undefined) return undefined;
    if (pieces.count < keepFrom) this.drop(key, pieces);
    else {
      this.started.delete(key);
      this.kept.delete(key);
      this.kept.set(key, pieces);
      if (this.kept.size > MAX_KEPT) this.drop(...this.kept.entries().next().value!);
    }
    return pieces.split(times, n, read(time));
  }

  /** What an address, or a regular record's id, holds went from one record to another, or from or to nothing. */
  shift(from: AnkhRecord | undefined, to: AnkhRecord | undefined): void {
    if (from?.id === to?.id) return;
    for (const all of [this.kept, this.started]) {
      for (const p of all.values()) for (const e of [from, to]) if (e && this.matches(e, p.where)) p.touch({ id: e.id, updated: timeOf(e) });
    }
  }

  /** Forget them all, as when what was written is undone. */
  clear(): void {
    for (const all of [this.kept, this.started]) for (const [key, p] of [...all]) this.drop(key, p);
  }

  private drop(key: string, p: Pieces): void {
    p.live = false;
    for (const all of [this.kept, this.started]) if (all.get(key) === p) all.delete(key);
  }
}
