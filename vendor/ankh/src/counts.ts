// 08 §11: large counts, kept up to date as records come and go, so that
// asking again doesn't read every match again.

import { isObject } from './codec.ts';
import { selected, type Filter, type Scalar } from './query.ts';
import type { AnkhRecord } from './record.ts';

/** The most counts kept, and the most found by one value: each is checked for every record that has it. */
const MAX_KEPT = 1_000;
const MAX_BY_VALUE = 20;
/** The most values of one condition that a count is found by. */
const MAX_VALUES = 16;
/** The most matches with an `expires` that a count is kept with: each is remembered until then. */
const MAX_EXPIRING = 10_000;

/** What a backend counted: how many, and the ids of those that expire, with when. */
export interface Counted {
  count: number;
  expiring: readonly (readonly [id: string, expires: string])[];
}

interface Kept {
  readonly key: string;
  readonly where: Filter;
  /** The condition it's found by: a record that matches has one of these values there. */
  readonly field: string;
  readonly values: readonly Scalar[];
  count: number;
  /** What it counts that expires, by id, until that is taken off. */
  readonly expiring: Map<string, string>;
  /** When the first of them does, or before. */
  next?: string;
}

/** Does a record match a filter, whether or not it has expired? */
type Matches = (e: AnkhRecord, where: Filter) => boolean;

/** The values a filter names with a condition at its top level. */
function named(where: Filter, field: string): Scalar[] | undefined {
  const v = where[field];
  if (v === undefined) return undefined;
  const values = !isObject(v) ? [v] : '$eq' in v ? [v.$eq] : Array.isArray(v.$in) ? v.$in : [];
  return values.length > 0 && values.length <= MAX_VALUES ? (values as Scalar[]) : undefined;
}

export class Counts {
  /** The least recently used first. */
  private readonly kept = new Map<string, Kept>();
  private readonly found = new Map<string, Map<Scalar, Set<Kept>>>();
  private readonly matches: Matches;

  constructor(matches: Matches) {
    this.matches = matches;
  }

  /** Whether there is any to keep up to date. */
  get empty(): boolean {
    return this.kept.size === 0;
  }

  /** What a filter's current versions, by now, count to, if that is kept. */
  get(where: Filter, now: string): number | undefined {
    const key = JSON.stringify(where);
    const x = this.kept.get(key);
    if (!x) return undefined;
    this.kept.delete(key);
    this.kept.set(key, x);
    if (x.next !== undefined && x.next <= now) {
      x.next = undefined;
      for (const [id, expires] of x.expiring) {
        if (expires <= now) {
          x.expiring.delete(id);
          x.count--;
        } else if (x.next === undefined || expires < x.next) x.next = expires;
      }
    }
    return x.count;
  }

  /** Keep a count of current versions from here on. */
  keep(where: Filter, { count, expiring }: Counted): void {
    if (expiring.length > MAX_EXPIRING) return;
    // By what usually has the fewest records.
    const field = [...Object.keys(where).filter((k) => k.startsWith('body.')), 'author', 'kind'].find((f) => named(where, f));
    if (field === undefined) return;
    const key = JSON.stringify(where);
    const x: Kept = { key, where, field, values: named(where, field)!, count, expiring: new Map(expiring) };
    for (const [, expires] of expiring) if (x.next === undefined || expires < x.next) x.next = expires;
    const byValue = this.found.get(field) ?? new Map<Scalar, Set<Kept>>();
    this.found.set(field, byValue);
    for (const v of x.values) {
      const same = byValue.get(v) ?? new Set();
      if (same.size >= MAX_BY_VALUE) this.drop(same.values().next().value!);
      byValue.set(v, same.add(x));
    }
    this.kept.set(key, x);
    if (this.kept.size > MAX_KEPT) this.drop(this.kept.values().next().value!);
  }

  /**
   * What an address, or a regular record's id, holds went from one record to
   * another, or from or to nothing: its current version, though it has expired,
   * as `get` takes that off.
   */
  shift(from: AnkhRecord | undefined, to: AnkhRecord | undefined): void {
    if (from?.id === to?.id) return;
    for (const x of new Set([...this.by(from), ...this.by(to)])) {
      // One that expired was taken off then, if anyone asked since.
      if (from && (from.expires === undefined ? this.matches(from, x.where) : x.expiring.delete(from.id))) x.count--;
      if (!to || !this.matches(to, x.where)) continue;
      x.count++;
      if (to.expires === undefined) continue;
      x.expiring.set(to.id, to.expires);
      if (x.next === undefined || to.expires < x.next) x.next = to.expires;
      if (x.expiring.size > MAX_EXPIRING) this.drop(x);
    }
  }

  /** Forget them all, as when what was written is undone. */
  clear(): void {
    this.kept.clear();
    this.found.clear();
  }

  /** The counts a record may be in. */
  private *by(e: AnkhRecord | undefined): Iterable<Kept> {
    if (!e) return;
    for (const [field, byValue] of this.found) for (const v of selected(e, field)) yield* byValue.get(v) ?? [];
  }

  private drop(x: Kept): void {
    this.kept.delete(x.key);
    const byValue = this.found.get(x.field);
    for (const v of x.values) {
      const same = byValue?.get(v);
      same?.delete(x);
      if (same?.size === 0) byValue!.delete(v);
    }
    if (byValue?.size === 0) this.found.delete(x.field);
  }
}
