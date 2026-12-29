import { type AnkhRecord } from './record.ts';
import { type Filter, type Scalar } from './query.ts';
import type { Counted } from './counts.ts';
import type { ExpiringEntry } from './splits.ts';
import type { Entry } from './sync.ts';
import { type Definition, type IndexMap } from './kinds.ts';
import { type Proof } from './work.ts';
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
    count?(o: {
        where: Filter;
        versions: 'current' | 'all';
        now: string;
    }): Counted | undefined;
    /** Optionally, count the authors of what a filter matches, but for nobody (08 §11). As for `count`, undefined when the backend can't decide the filter exactly. */
    countAuthors?(o: {
        where: Filter;
        versions: 'current' | 'all';
        now: string;
    }): number | undefined;
    /**
     * Optionally, the id, `updated` and kind of all that a filter (its
     * subqueries resolved) matches, by `updated` and then id, without the Store
     * reading the records, for a count with `split` (08 §11.1). As for `count`,
     * undefined when the backend can't decide the filter exactly. With `after`
     * and `upto`, only those after one entry, and up to and with another. With
     * `limit`, only the first so many, or all if it would read as much anyway.
     */
    entries?(o: {
        where: Filter;
        versions: 'current' | 'all';
        now: string;
        after?: Entry;
        upto?: Entry;
        limit?: number;
    }): (ExpiringEntry & {
        kind: string;
    })[] | undefined;
    /** The records held that were taken by a time, in milliseconds, in the order taken, as their `seq` has it (02 §4.2). The Store may delete them as they come. */
    arrivedBy(time: number): Iterable<Row>;
    /** Say that a record is a copy, got for those who follow its author (13 §4.1), or that it isn't any more. */
    setCopy(id: string, author: string, copy: boolean): void;
    isCopy(id: string): boolean;
    /** Some of the records said to be copies, in the order of their ids, after one. Those gone by now may be among them. */
    copies(after: string, limit: number): {
        id: string;
        author: string;
    }[];
    /** The highest `seq` it was ever given, even if that record is gone, or 0. */
    lastSeq(): number;
    /** Run `fn` so that what it writes is kept all together or not at all. */
    transaction<T>(fn: () => T): T;
}
/** Order two sort values: missing first, then by type, then by value. */
export declare function compareSort(a: Scalar | undefined, b: Scalar | undefined): number;
/** Order two positions in a query's direction: by value, then by `published`, if they have it, and then by id (08 §5). */
export declare function comparePositions(a: Position, b: Position, dir: 1 | -1): number;
/**
 * The current version among some versions of one address, of a kind defined by
 * `d`: the furthest along its ratchet, if it has one, then the latest
 * `updated`, then the id that sorts first (04 §1).
 */
export declare function currentOf<T extends Version>(versions: Iterable<T>, d: Definition | undefined): T | undefined;
type Version = Pick<AnkhRecord, 'id' | 'published' | 'updated' | 'body'>;
/** Is version `a` current rather than `b` (04 §1)? */
export declare function isAhead(a: Version, b: Version, d: Definition | undefined): boolean;
/**
 * Does a version fail to replace the one its request says (07 §2.1)? When
 * another is current, or it wouldn't become current itself. Never without `replaces`.
 */
export declare function conflicts(before: AnkhRecord, e: AnkhRecord, d: Definition | undefined, replaces: string | null | undefined): boolean;
/** The refusal of a version whose request conflicts with the current one, `before`. */
export declare function conflict(before: AnkhRecord): {
    ok: false;
    code: 'conflict';
    current: string;
    message: string;
};
/** Everything in maps. It reads every record for every query, which is fine for tests and clients' own copies. */
export declare class MemoryBackend implements Backend {
    private readonly records;
    private readonly arrivals;
    /** Versions by address. */
    private readonly addresses;
    /** What each deletion held deletes, by its id. */
    private readonly deletes;
    /** The deletions held, by what they name. */
    private readonly deletions;
    private readonly bins;
    private readonly rolling;
    /** Who may delete each record held besides its author, if anyone. */
    private readonly deleters;
    /** How far along their kinds' ratchets records are, if at all (04 §1). */
    private readonly steps;
    private readonly definitions;
    /** The authors of copies, by id. */
    private readonly copied;
    private seq;
    get(id: string): Row | undefined;
    arrival(id: string): Arrival | undefined;
    versions(address: string): AnkhRecord[];
    current(address: string): AnkhRecord | undefined;
    private currentId;
    insert(e: AnkhRecord, arrival: Arrival, _index?: IndexMap, _indexed?: Record<string, unknown>, deletes?: readonly string[], deleters?: readonly string[], step?: number): void;
    setProof(id: string, alg: string, proof: Proof): void;
    delete(id: string): void;
    involving(who: string, until: string): Iterable<AnkhRecord>;
    deletion(name: string, by: string): string | undefined;
    bin(id: string, now: number, rolled: boolean, deleters: readonly string[]): void;
    binned(id: string): Binned | undefined;
    mark(name: string): void;
    marked(limit: number): Binned[];
    binnedInvolving(who: string, until: string): Iterable<AnkhRecord>;
    rolled(key: string, upto: string | undefined, limit: number): Binned[];
    setRolled(id: string, rolled: boolean): void;
    unbin(id: string): void;
    emptyBin(before: number, limit: number): void;
    signedSince({ key, after, upto }: Rollback, since: string, limit: number): Row[];
    rollbacks(): Rollback[];
    setRollback(r: Rollback): void;
    endRollback(key: string): void;
    definition(kind: string): Definition | undefined;
    addDefinition(kind: string, d: Definition): void;
    scan(o: ScanOptions): Scan;
    arrivedBy(time: number): Iterable<Row>;
    setCopy(id: string, author: string, copy: boolean): void;
    isCopy(id: string): boolean;
    copies(after: string, limit: number): {
        id: string;
        author: string;
    }[];
    lastSeq(): number;
    transaction<T>(fn: () => T): T;
}
export {};
