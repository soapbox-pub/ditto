// 08 §8: what subqueries found, kept until a record comes or goes that could
// change it. Whoever asks the same subquery shares it, so a feed isn't joined
// again for each page, nor every open feed for each follow anyone makes.

import { matches, within, type Filter, type Scalar } from './query.ts';
import type { AnkhRecord } from './record.ts';
import { AnkhError, isObject } from './codec.ts';

/** The members that all versions at an address share (02 §5.1), so a filter that rules out one version by them rules out all. */
const FIXED = ['author', 'kind', 'slot'] as const;

/** The most values kept for subqueries that nothing open uses. */
const MAX_KEPT = 200_000;

/** How long a refusal is kept: what it read may expire, which no record tells. */
const REFUSED_MS = 60_000;

/** The values a subquery selects from what it found, or why it was refused. */
export interface Found {
  readonly values: Scalar[];
  readonly error?: AnkhError;
  /** When the first of the records found expires, and with it what is found. */
  readonly until?: string;
  /** Whether a record has come or gone since that could change it. */
  changed: boolean;
}

interface Entry extends Found {
  readonly key: string;
  readonly bucket: string;
  /** The filter's conditions on what all versions at an address share. */
  readonly fixed: Filter;
}

/** Filters go by the one author they name, if they do. */
const ANY = 'any';
const byAuthor = (author: string) => 'author ' + author;

function bucketOf(from: Filter): string {
  const author = isObject(from.author) ? from.author.$eq : from.author;
  return typeof author === 'string' ? byAuthor(author) : ANY;
}

const NO_INDEX = new Map();

/** Could a record, or another version at its address, match a filter with these conditions? */
const mayMatch = (e: Pick<AnkhRecord, (typeof FIXED)[number]>, fixed: Filter) => matches(e as AnkhRecord, fixed, NO_INDEX);

export class Joins {
  /** Everything found that someone still has, by bucket and key: an open stream's has to be told of changes, though nothing else keeps it. */
  private readonly found = new Map<string, Map<string, WeakRef<Entry>>>();
  /** What is kept for whoever asks next, the least recently used first. */
  private readonly kept = new Set<Entry>();
  private values = 0;
  private readonly collected = new FinalizationRegistry<{ bucket: string; key: string; ref: WeakRef<Entry> }>(({ bucket, key, ref }) => {
    if (this.found.get(bucket)?.get(key) === ref) this.unlist(bucket, key);
  });

  /**
   * What a subquery finds, its own subqueries already replaced: as found
   * before, or by `read`. `whom` is what else the answer depends on: the
   * query's `accept`, and who asks, if that matters.
   */
  get(from: Filter, select: string, whom: string, now: number, stamp: (ms: number) => string, read: () => { values: Scalar[]; until?: string }): Found {
    const bucket = bucketOf(from);
    const key = JSON.stringify([from, select, whom]);
    const had = this.found.get(bucket)?.get(key)?.deref();
    if (had && !isStale(had, () => stamp(now))) {
      this.keep(had);
      return had;
    }
    if (had) this.change(had);
    let result: { values: Scalar[]; until?: string; error?: AnkhError };
    try {
      result = read();
    } catch (error) {
      if (!(error instanceof AnkhError)) throw error;
      result = { values: [], error, until: stamp(now + REFUSED_MS) };
    }
    const fixed = Object.fromEntries(FIXED.filter((m) => m in from).map((m) => [m, from[m]])) as Filter;
    const entry: Entry = { ...result, changed: false, key, bucket, fixed };
    const ref = new WeakRef(entry);
    const list = this.found.get(bucket) ?? new Map<string, WeakRef<Entry>>();
    list.set(key, ref);
    this.found.set(bucket, list);
    this.collected.register(entry, { bucket, key, ref });
    this.keep(entry);
    return entry;
  }

  /** A record was stored, or is gone. */
  touch(e: AnkhRecord): void {
    this.changeAll([byAuthor(e.author), ANY], (x) => mayMatch(e, x.fixed));
  }

  private changeAll(buckets: string[], which: (x: Entry) => boolean): void {
    for (const b of buckets) {
      for (const ref of [...(this.found.get(b)?.values() ?? [])]) {
        const x = ref.deref();
        if (x && which(x)) this.change(x);
      }
    }
  }

  private change(x: Entry): void {
    x.changed = true;
    this.unlist(x.bucket, x.key);
    if (this.kept.delete(x)) this.values -= x.values.length + 1;
  }

  private unlist(bucket: string, key: string): void {
    const list = this.found.get(bucket);
    list?.delete(key);
    if (list?.size === 0) this.found.delete(bucket);
  }

  private keep(x: Entry): void {
    if (this.kept.delete(x)) this.values -= x.values.length + 1;
    this.kept.add(x);
    this.values += x.values.length + 1;
    for (const old of this.kept) {
      if (this.values <= MAX_KEPT) break;
      this.kept.delete(old);
      this.values -= old.values.length + 1;
    }
  }
}

/** Would a subquery find something else now? `now` is only asked for if that depends on it. */
export function isStale(x: Found, now: () => string): boolean {
  return x.changed || (x.until !== undefined && x.until <= now());
}

/**
 * Do a filter's conditions on `kind` and `author` alone rule a record out? A
 * quick look, before all that matching takes, for the many queries that every
 * record that arrives is checked against.
 */
export function rulesOut(f: Filter, e: AnkhRecord): boolean {
  for (const m of ['kind', 'author'] as const) {
    const v = f[m];
    if (typeof v === 'string' ? v !== e[m] : isObject(v) && Array.isArray(v.$in) && !within(v.$in, e[m])) return true;
  }
  return false;
}
