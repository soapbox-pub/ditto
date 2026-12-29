// 07 §6, 08 §11.1: finding which records a relay has that you lack.
//
// `splitEntries` is what a relay answers to a count with `split`, and
// `findMissing` what whoever asks does with the answers.

import { canonical, fail, rawCid, utf8 } from './codec.ts';
import { compareStrings, type Filter, type Query } from './query.ts';

/** What a comparison takes of a record: its id, and its `updated`, which is a regular record's `published` (08 §2.2). */
export interface Entry {
  id: string;
  updated: string;
}

/** A range of a split count (08 §11.1): up to the next one's `from`, or the end of what was asked. */
export interface SplitRange {
  from: string;
  count: number;
  fingerprint: string;
}

/** The answer to a count with `split` (08 §11.1). */
export interface SplitCount {
  count: number;
  ranges: SplitRange[];
}

/** The most ranges a count may ask for (08 §11.1). */
export const MAX_SPLIT = 256;

/** Validate a count's `split` (08 §11.1). Throws `invalid:`. */
export function checkSplit(n: unknown): number {
  if (!Number.isSafeInteger(n) || (n as number) < 2 || (n as number) > MAX_SPLIT) fail('invalid', `split is a whole number from 2 to ${MAX_SPLIT}`);
  return n as number;
}

/** By `updated`, then by id, as strings (08 §5). */
export function compareEntries(a: Entry, b: Entry): number {
  return compareStrings(a.updated, b.updated) || compareStrings(a.id, b.id);
}

/** Whether a piece ends with this id (08 §11.1): one in 256 does. */
export const endsPiece = (id: string): boolean => id.endsWith('aa');

/** The CID of the canonical form of an array of ids, or of records' ids. */
export function hashIds(ids: readonly (string | Entry)[]): string {
  return rawCid(utf8(canonical(ids.map((x) => (typeof x === 'string' ? x : x.id)))));
}

/** One CID for some records in order: of the CIDs of the pieces their ids are cut into (08 §11.1). */
export function fingerprint(entries: readonly Entry[]): string {
  const pieces: string[] = [];
  let start = 0;
  entries.forEach((e, i) => {
    if (!endsPiece(e.id) && i < entries.length - 1) return;
    pieces.push(hashIds(entries.slice(start, i + 1)));
    start = i + 1;
  });
  return hashIds(pieces);
}

/** Split records, in order, into at most `n` ranges of about as many (08 §11.1). Those of one time are all in one. */
export function splitEntries(entries: readonly Entry[], n: number): SplitCount {
  const size = Math.ceil(entries.length / n);
  const ranges: SplitRange[] = [];
  for (let start = 0, end; start < entries.length; start = end) {
    end = Math.min(start + size, entries.length);
    while (end < entries.length && entries[end]!.updated === entries[end - 1]!.updated) end++;
    const part = entries.slice(start, end);
    ranges.push({ from: part[0]!.updated, count: part.length, fingerprint: fingerprint(part) });
  }
  return { count: entries.length, ranges };
}

/** What is compared: a query's filter, and which versions. */
export type Scope = Pick<Query, 'where' | 'versions' | 'accept'>;

/** Whom to ask: a relay's `/count` with `split`, and its `/query`. */
export interface Source {
  split(query: Scope & { split: number }): Promise<SplitCount> | SplitCount;
  page(query: Query, after?: string): Promise<{ records: { id: string }[]; next?: string }> | { records: { id: string }[]; next?: string };
}

export interface FindOptions {
  /** How many ranges to ask for at a time. */
  split?: number;
  /** List the ids of a range with no more records than this, rather than split it again. */
  list?: number;
}

/** From `from`, up to but without `to`; without either, from the first or to the last. */
interface Span {
  from?: string;
  to?: string;
}

/** A scope's records in a span: its bounds go beside the filter's own members, which count only at the top level (08 §2.3). */
function scoped(scope: Scope, { from, to }: Span): Scope {
  if (from === undefined && to === undefined) return scope;
  const updated = { ...(from === undefined ? {} : { $gte: from }), ...(to === undefined ? {} : { $lt: to }) };
  return { ...scope, where: { ...scope.where, $and: [...((scope.where.$and as Filter[] | undefined) ?? []), { updated }] } };
}

/**
 * The ids of the records in a scope that the source has and `held` doesn't
 * (07 §6.2). `held` is all that whoever asks has in that scope, and what they
 * once refused or dropped, in any order.
 */
export async function findMissing(source: Source, held: readonly Entry[], scope: Scope, { split = 16, list = 100 }: FindOptions = {}): Promise<string[]> {
  const mine = [...held].sort(compareEntries);
  const have = new Set(mine.map((e) => e.id));
  /** The first of `mine` at or after a time. */
  const at = (time: string) => {
    let lo = 0;
    let hi = mine.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (compareStrings(mine[mid]!.updated, time) < 0) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const heldIn = ({ from, to }: Span) => mine.slice(from === undefined ? 0 : at(from), to === undefined ? undefined : at(to));

  const missing: string[] = [];
  const read = async (span: Span) => {
    let after: string | undefined;
    do {
      const page = await source.page({ ...scoped(scope, span), fields: { id: 1 }, sort: { updated: 1 }, limit: list }, after);
      for (const { id } of page.records) if (!have.has(id)) missing.push(id);
      after = page.next;
    } while (after !== undefined);
  };
  const compare = async (span: Span): Promise<void> => {
    const { ranges } = await source.split({ ...scoped(scope, span), split });
    const next: Promise<void>[] = [];
    /** Neighbors that differ and are few enough to list, in one request. */
    let few: (Span & { count: number }) | undefined;
    const flush = () => {
      if (few) next.push(read({ from: few.from, to: few.to }));
      few = undefined;
    };
    ranges.forEach((range, i) => {
      // The first and last reach to the ends of what was asked, so that no record falls between two answers.
      const r: Span = { from: i === 0 ? span.from : range.from, to: ranges[i + 1]?.from ?? span.to };
      if (fingerprint(heldIn(r)) === range.fingerprint) return flush();
      // One range is all of one time, or a single record, and never splits further.
      if (range.count > list && ranges.length > 1) {
        flush();
        next.push(compare(r));
      } else if (few && few.count + range.count <= list) {
        few = { from: few.from, to: r.to, count: few.count + range.count };
      } else {
        flush();
        few = { ...r, count: range.count };
      }
    });
    flush();
    await Promise.all(next);
  };
  await compare({});
  return missing;
}
