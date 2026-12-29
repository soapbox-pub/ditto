import { type Filter } from './query.ts';
import { type AnkhRecord } from './record.ts';
import { type Entry, type SplitCount } from './sync.ts';
/** An entry with when its record expires, which takes it out of its piece. */
export type ExpiringEntry = Entry & {
    expires?: string | null;
};
/** Reads what a filter matches, by `updated` and then id: after one entry, up to and with another, and no more than `limit` of them, with whether there may be more. Undefined if it can't. */
export type ReadEntries = (o: {
    after?: Entry;
    upto?: Entry;
    limit: number;
}) => {
    entries: ExpiringEntry[];
    more: boolean;
} | undefined;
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
/** The times a filter asks for. */
export interface Times {
    from?: {
        time: string;
        with: boolean;
    };
    to?: {
        time: string;
        with: boolean;
    };
}
/**
 * A filter without the bounds on `updated` that every match meets, and those
 * bounds: whoever compares adds them to the same filter each time (07 §6.2).
 */
export declare function withoutTimes(where: Filter): {
    base: Filter;
    times: Times;
};
/** Split runs into at most `n` ranges, as `splitEntries` does their entries, reading only the runs that a range ends inside. */
export declare function splitRuns(runs: readonly Run[], n: number): SplitCount;
export declare class Splits {
    /** By filter, the least recently used first. */
    private readonly kept;
    /** Those being read for the first time. */
    private readonly started;
    private readonly matches;
    private readonly step;
    /** `matches` tells whether a record matches a filter, whether or not it has expired; `step` is how many entries are read at a time. */
    constructor(matches: (e: AnkhRecord, where: Filter) => boolean, step: number);
    /** Whether there is any to keep up to date. */
    get empty(): boolean;
    /**
     * Split what a filter's current versions are, yielding now and then while
     * much is read. Undefined if it isn't kept, and won't be: when only some
     * times are asked for of what no one asked all of, or it can't be read.
     */
    split(where: Filter, n: number, read: (now: string) => ReadEntries, now: () => string, keepFrom: number): Generator<void, SplitCount | undefined>;
    /** What an address, or a regular record's id, holds went from one record to another, or from or to nothing. */
    shift(from: AnkhRecord | undefined, to: AnkhRecord | undefined): void;
    /** Forget them all, as when what was written is undone. */
    clear(): void;
    private drop;
}
export {};
