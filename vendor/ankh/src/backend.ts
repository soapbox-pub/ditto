// Where a Store keeps what it holds. The rules for storing, deleting and
// reading records (04, 08) are the Store's; a backend only
// keeps records and the few facts the rules need, and finds candidates for a
// query, which the Store checks one by one. `MemoryBackend` keeps everything
// in maps; a relay keeps it in a database (see relay/).

import { addressOf, isAddressable, type AnkhRecord } from './record.ts';
import { compareStrings, type Filter, type Scalar } from './query.ts';
import type { Counted } from './counts.ts';
import type { ExpiringEntry } from './splits.ts';
import type { Entry } from './sync.ts';
import { stepOf, type Definition, type IndexMap } from './kinds.ts';
import { withProof, type Proof } from './work.ts';

/** A record as a backend holds it, with its place in the order the store took them: its `meta.seq` (02 §4.2). */
export interface Row {
  record: AnkhRecord;
  seq: number;
  /** How well it matches a `$text` search, as the backend's own search ranks it, if it does: its `meta.score` (02 §4.7). */
  score?: number;
}

/** A row a sorted scan read and passed over, as the filter doesn't match it, without its record: where it is in the query's order. */
export interface Passed {
  passed: Position;
}

/** What a store gives a record when it takes it (02 §4.2, §4.3): its `meta.seq` and `meta.received`. */
export interface Arrival {
  seq: number;
  received: string;
}

/** Where a page ends: the last record's sort value, and what breaks ties: with a sort by a body path, score or field of the store's own its `published`, and then its id (08 §5). */
export interface Position {
  value: Scalar | undefined;
  published?: string;
  id: string;
}

/** A record that is hidden, but could come back: one deleted (04 §5.2), or received from a key after it was stolen (01 §8.1). */
export interface Binned {
  record: AnkhRecord;
  /** Its `meta.received`, which it has again if it comes back. */
  received: string;
}

/** A key of which something is still to be undone, or done again, as its `since` changed (01 §8.1). */
export interface Rollback {
  author: string;
  /** The slot of its key record. */
  key: string;
  /** What the store took from the key after this `meta.seq` hasn't been looked at. */
  after: number;
  /** The last `meta.seq` when this began. What came later is only what the rollback itself put back. */
  upto: number;
}

export interface ScanOptions {
  /** The filter, its subqueries already replaced by the sets they produce. */
  where: Filter;
  versions: 'current' | 'all';
  /** A field to sort by, and its direction. Ties go by `published`, with a body path, score or field of the store's own, and then by id, in the same direction (08 §5). */
  sort: string;
  dir: 1 | -1;
  /** Start after this position, in a sorted scan. */
  after?: Position;
  /** Records that expire at or before this time may be left out. */
  now: string;
}

/**
 * Candidates for a query: every record the filter matches, and perhaps others,
 * which the Store checks. `sorted` means they come in the query's order from
 * `after` on, so the Store can stop reading after a page; otherwise they come
 * in any order, and the Store reads them all and sorts them itself. A backend
 * that passes over many rows says so of each, so that the Store can stop there.
 */
export interface Scan {
  rows: Iterable<Row | Passed>;
  sorted: boolean;
}

export interface Backend {
  /** A record by id, expired or not. */
  get(id: string): Row | undefined;
  /** What a record was given when it was taken. */
  arrival(id: string): Arrival | undefined;
  /** Optionally, a record's work by an algorithm, in bits (02 §7), kept as it takes long to work out. Undefined if it isn't. */
  work?(id: string, alg: string): number | undefined;
  /** Every version held at an address. */
  versions(address: string): AnkhRecord[];
  /** Which of them is current (04 §1), expired or not, without reading the others. One that expired stays for 30 days, as those before it can't come back (04 §4). */
  current(address: string): AnkhRecord | undefined;
  /**
   * Keep a record. Its `seq` is higher than every one before it. `index` is
   * what its kind indexes, as far as the store supports its modes (08 §13),
   * and `indexed` the part of its body that its kind's types name (03 §7),
   * where the values to index are. `deletes` is
   * what it deletes: its `meta.deletes` (02 §4.6). `deleters` is who may
   * delete it besides its author (03 §3.6), by whom `involving` finds it.
   * `step` is how far its kind's ratchet is (04 §1), which decides which
   * version is current before `updated` does.
   */
  insert(e: AnkhRecord, arrival: Arrival, index: IndexMap, indexed: Record<string, unknown>, deletes: readonly string[], deleters: readonly string[], step: number): void;
  /** Give a record it holds another proof by an algorithm, which gives it this much work (02 §7). Nothing else of it changes. */
  setProof(id: string, alg: string, proof: Proof, bits: number): void;
  delete(id: string): void;
  /**
   * Every version of the records an identity wrote, or may delete as one of
   * their `deleters`, with `published` no later than `until`. The Store may delete each as it comes.
   */
  involving(who: string, until: string): Iterable<AnkhRecord>;
  /**
   * The `published` of the latest deletion held that names this address or
   * identity, or this id, of those by `by`, as anyone may name
   * any (04 §5). The deletions are all it goes by, so one that is undone deletes nothing.
   */
  deletion(name: string, by: string): string | undefined;
  /** Hide a record it holds from everything but what's below. `rolled`: for it was received from a key after that was stolen, and not only deleted. `deleters` as `insert` has them. */
  bin(id: string, now: number, rolled: boolean, deleters: readonly string[]): void;
  binned(id: string): Binned | undefined;
  /** Mark what is hidden with this id, or at this address, as what may come back, for `marked` to find. */
  mark(name: string): void;
  /** Up to `limit` of those marked. */
  marked(limit: number): Binned[];
  /** As `involving`, of those hidden. */
  binnedInvolving(who: string, until: string): Iterable<AnkhRecord>;
  /** Up to `limit` of those hidden with `rolled` from this key, and received no later than `upto`, if it's given. */
  rolled(key: string, upto: string | undefined, limit: number): Binned[];
  /** Say of one that stays hidden whether it's `rolled`, and that it isn't marked any more. */
  setRolled(id: string, rolled: boolean): void;
  /** Forget one that is hidden. */
  unbin(id: string): void;
  /** Forget up to `limit` of those hidden before a time, in milliseconds. */
  emptyBin(before: number, limit: number): void;
  /** Up to `limit` records it holds that were signed with a rollback's key, received after `since`, with a `seq` over its `after` and up to its `upto`, in that order. */
  signedSince(r: Rollback, since: string, limit: number): Row[];
  /** The rollbacks that aren't done. */
  rollbacks(): Rollback[];
  /** Begin one, or say how far it is, in place of the key's before. */
  setRollback(r: Rollback): void;
  endRollback(key: string): void;
  /** Kinds learned from their definitions (07 §2, §4). */
  definition(kind: string): Definition | undefined;
  addDefinition(kind: string, d: Definition): void;
  scan(o: ScanOptions): Scan;
  /**
   * Optionally, count what a filter (its subqueries resolved) matches without
   * the Store reading the records, when the backend can decide the filter
   * exactly (08 §11), and which of them expire. Undefined when it can't, and
   * the Store reads the records.
   */
  count?(o: { where: Filter; versions: 'current' | 'all'; now: string }): Counted | undefined;
  /** Optionally, count the authors of what a filter matches, but for nobody (08 §11). As for `count`, undefined when the backend can't decide the filter exactly. */
  countAuthors?(o: { where: Filter; versions: 'current' | 'all'; now: string }): number | undefined;
  /**
   * Optionally, the id, `updated` and kind of all that a filter (its
   * subqueries resolved) matches, by `updated` and then id, without the Store
   * reading the records, for a count with `split` (08 §11.1). As for `count`,
   * undefined when the backend can't decide the filter exactly. With `after`
   * and `upto`, only those after one entry, and up to and with another. With
   * `limit`, only the first so many, or all if it would read as much anyway.
   */
  entries?(o: { where: Filter; versions: 'current' | 'all'; now: string; after?: Entry; upto?: Entry; limit?: number }): (ExpiringEntry & { kind: string })[] | undefined;
  /** The records held that were taken by a time, in milliseconds, in the order taken, as their `seq` has it (02 §4.2). The Store may delete them as they come. */
  arrivedBy(time: number): Iterable<Row>;
  /** Say that a record is a copy, got for those who follow its author (13 §4.1), or that it isn't any more. */
  setCopy(id: string, author: string, copy: boolean): void;
  isCopy(id: string): boolean;
  /** Some of the records said to be copies, in the order of their ids, after one. Those gone by now may be among them. */
  copies(after: string, limit: number): { id: string; author: string }[];
  /** The highest `seq` it was ever given, even if that record is gone, or 0. */
  lastSeq(): number;
  /** Run `fn` so that what it writes is kept all together or not at all. */
  transaction<T>(fn: () => T): T;
}

/** Order two sort values: missing first, then by type, then by value. */
export function compareSort(a: Scalar | undefined, b: Scalar | undefined): number {
  if (a === b) return 0;
  if (a === undefined) return -1;
  if (b === undefined) return 1;
  if (typeof a !== typeof b) return typeof a < typeof b ? -1 : 1;
  if (typeof a === 'string') return compareStrings(a, b as string);
  return a < b ? -1 : 1;
}

/** Order two positions in a query's direction: by value, then by `published`, if they have it, and then by id (08 §5). */
export function comparePositions(a: Position, b: Position, dir: 1 | -1): number {
  return dir * (compareSort(a.value, b.value) || compareSort(a.published, b.published) || compareStrings(a.id, b.id));
}

/**
 * The current version among some versions of one address, of a kind defined by
 * `d`: the furthest along its ratchet, if it has one, then the latest
 * `updated`, then the id that sorts first (04 §1).
 */
export function currentOf<T extends Version>(versions: Iterable<T>, d: Definition | undefined): T | undefined {
  let best: T | undefined;
  for (const v of versions) if (best === undefined || isAhead(v, best, d)) best = v;
  return best;
}

type Version = Pick<AnkhRecord, 'id' | 'published' | 'updated' | 'body'>;

/** Is version `a` current rather than `b` (04 §1)? */
export function isAhead(a: Version, b: Version, d: Definition | undefined): boolean {
  const steps = d === undefined ? 0 : stepOf(d, a.body) - stepOf(d, b.body);
  return steps !== 0 ? steps > 0 : isLater(a, b);
}

/**
 * Does a version fail to replace the one its request says (07 §2.1)? When
 * another is current, or it wouldn't become current itself. Never without `replaces`.
 */
export function conflicts(before: AnkhRecord, e: AnkhRecord, d: Definition | undefined, replaces: string | null | undefined): boolean {
  return replaces !== undefined && (before.id !== replaces || isAhead(before, e, d));
}

/** The refusal of a version whose request conflicts with the current one, `before`. */
export function conflict(before: AnkhRecord) {
  return { ok: false as const, code: 'conflict' as const, current: before.id, message: 'the current version isn\'t the one this replaces, or is dated after it' };
}

function isLater(a: Version, b: Version): boolean {
  const ta = a.updated ?? a.published;
  const tb = b.updated ?? b.published;
  return ta !== tb ? ta > tb : compareStrings(a.id, b.id) < 0;
}

/** Everything in maps. It reads every record for every query, which is fine for tests and clients' own copies. */
export class MemoryBackend implements Backend {
  private readonly records = new Map<string, Row>();
  private readonly arrivals = new Map<string, Arrival>();
  /** Versions by address. */
  private readonly addresses = new Map<string, Set<string>>();
  /** What each deletion held deletes, by its id. */
  private readonly deletes = new Map<string, readonly string[]>();
  /** The deletions held, by what they name. */
  private readonly deletions = new Map<string, Set<string>>();
  private readonly bins = new Map<string, Binned & { at: number; rolled: boolean; marked?: boolean; deleters: readonly string[] }>();
  private readonly rolling = new Map<string, Rollback>();
  /** Who may delete each record held besides its author, if anyone. */
  private readonly deleters = new Map<string, readonly string[]>();
  /** How far along their kinds' ratchets records are, if at all (04 §1). */
  private readonly steps = new Map<string, number>();
  private readonly definitions = new Map<string, Definition>();
  /** The authors of copies, by id. */
  private readonly copied = new Map<string, string>();
  private seq = 0;

  get(id: string): Row | undefined {
    return this.records.get(id);
  }

  arrival(id: string): Arrival | undefined {
    return this.arrivals.get(id);
  }

  versions(address: string): AnkhRecord[] {
    return [...(this.addresses.get(address) ?? [])].map((id) => this.records.get(id)!.record);
  }

  current(address: string): AnkhRecord | undefined {
    const id = this.currentId(this.addresses.get(address) ?? new Set());
    return id === undefined ? undefined : this.records.get(id)!.record;
  }

  private currentId(ids: Set<string>): string | undefined {
    // What is furthest along the kind's ratchet, then as if it had none (04 §1).
    const step = (id: string) => this.steps.get(id) ?? 0;
    const furthest = Math.max(...[...ids].map(step));
    return currentOf([...ids].filter((id) => step(id) === furthest).map((id) => this.records.get(id)!.record), undefined)?.id;
  }

  insert(e: AnkhRecord, arrival: Arrival, _index?: IndexMap, _indexed?: Record<string, unknown>, deletes: readonly string[] = [], deleters: readonly string[] = [], step = 0): void {
    if (step > 0) this.steps.set(e.id, step);
    if (deleters.length > 0) this.deleters.set(e.id, deleters);
    if (deletes.length > 0) this.deletes.set(e.id, deletes);
    for (const name of deletes) this.deletions.set(name, (this.deletions.get(name) ?? new Set()).add(e.id));
    this.records.set(e.id, { record: e, seq: arrival.seq });
    this.arrivals.set(e.id, arrival);
    this.seq = arrival.seq;
    if (!isAddressable(e)) return;
    const address = addressOf(e);
    const set = this.addresses.get(address) ?? new Set();
    set.add(e.id);
    this.addresses.set(address, set);
  }

  setProof(id: string, alg: string, proof: Proof): void {
    const row = this.records.get(id);
    if (row) this.records.set(id, { ...row, record: withProof(row.record, alg, proof) });
  }

  delete(id: string): void {
    const row = this.records.get(id);
    if (!row) return;
    this.records.delete(id);
    this.arrivals.delete(id);
    this.deleters.delete(id);
    this.steps.delete(id);
    for (const name of this.deletes.get(id) ?? []) {
      const by = this.deletions.get(name)!;
      by.delete(id);
      if (by.size === 0) this.deletions.delete(name);
    }
    this.deletes.delete(id);
    if (!isAddressable(row.record)) return;
    const address = addressOf(row.record);
    const set = this.addresses.get(address);
    set?.delete(id);
    if (set?.size === 0) this.addresses.delete(address);
  }

  *involving(who: string, until: string): Iterable<AnkhRecord> {
    for (const { record: e } of [...this.records.values()]) {
      if (e.published <= until && (e.author === who || this.deleters.get(e.id)?.includes(who))) yield e;
    }
  }

  deletion(name: string, by: string): string | undefined {
    let last: string | undefined;
    for (const id of this.deletions.get(name) ?? []) {
      const d = this.records.get(id)!.record;
      if (d.author === by && (last === undefined || d.published > last)) last = d.published;
    }
    return last;
  }

  bin(id: string, now: number, rolled: boolean, deleters: readonly string[]): void {
    const row = this.records.get(id);
    if (!row) return;
    const { received } = this.arrivals.get(id)!;
    this.delete(id);
    this.bins.set(id, { record: row.record, received, at: now, rolled, deleters });
  }

  binned(id: string): Binned | undefined {
    return this.bins.get(id);
  }

  mark(name: string): void {
    for (const [id, b] of this.bins) if (id === name || (isAddressable(b.record) && addressOf(b.record) === name)) b.marked = true;
  }

  marked(limit: number): Binned[] {
    return [...this.bins.values()].filter((b) => b.marked).slice(0, limit);
  }

  *binnedInvolving(who: string, until: string): Iterable<AnkhRecord> {
    for (const { record: e, deleters } of [...this.bins.values()]) if (e.published <= until && (e.author === who || deleters.includes(who))) yield e;
  }

  rolled(key: string, upto: string | undefined, limit: number): Binned[] {
    return [...this.bins.values()].filter((b) => b.rolled && b.record.key === key && (upto === undefined || b.received <= upto)).slice(0, limit);
  }

  setRolled(id: string, rolled: boolean): void {
    const b = this.bins.get(id);
    if (b) Object.assign(b, { rolled, marked: false });
  }

  unbin(id: string): void {
    this.bins.delete(id);
  }

  emptyBin(before: number, limit: number): void {
    for (const id of [...this.bins].filter(([, b]) => b.at < before).slice(0, limit).map(([id]) => id)) this.bins.delete(id);
  }

  signedSince({ key, after, upto }: Rollback, since: string, limit: number): Row[] {
    return [...this.records.values()].filter((r) => r.record.key === key && r.seq > after && r.seq <= upto && this.arrivals.get(r.record.id)!.received > since).sort((a, b) => a.seq - b.seq).slice(0, limit);
  }

  rollbacks(): Rollback[] {
    return [...this.rolling.values()];
  }

  setRollback(r: Rollback): void {
    this.rolling.set(r.key, r);
  }

  endRollback(key: string): void {
    this.rolling.delete(key);
  }

  definition(kind: string): Definition | undefined {
    return this.definitions.get(kind);
  }

  addDefinition(kind: string, d: Definition): void {
    this.definitions.set(kind, d);
  }

  scan(o: ScanOptions): Scan {
    if (o.versions === 'all') return { rows: this.records.values(), sorted: false };
    const rows: Row[] = [];
    for (const row of this.records.values()) if (!isAddressable(row.record)) rows.push(row);
    for (const ids of this.addresses.values()) {
      const id = this.currentId(ids);
      if (id !== undefined) rows.push(this.records.get(id)!);
    }
    return { rows, sorted: false };
  }

  *arrivedBy(time: number): Iterable<Row> {
    yield* [...this.records.values()].filter((r) => r.seq <= time * 1_000).sort((a, b) => a.seq - b.seq);
  }

  setCopy(id: string, author: string, copy: boolean): void {
    if (copy) this.copied.set(id, author);
    else this.copied.delete(id);
  }

  isCopy(id: string): boolean {
    return this.copied.has(id);
  }

  copies(after: string, limit: number): { id: string; author: string }[] {
    return [...this.copied].filter(([id]) => id > after).sort(([a], [b]) => compareStrings(a, b)).slice(0, limit).map(([id, author]) => ({ id, author }));
  }

  lastSeq(): number {
    return this.seq;
  }

  transaction<T>(fn: () => T): T {
    return fn();
  }
}
