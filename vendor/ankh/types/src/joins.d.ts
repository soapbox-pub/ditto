import { type Filter, type Scalar } from './query.ts';
import type { AnkhRecord } from './record.ts';
import { AnkhError } from './codec.ts';
/** The values a subquery selects from what it found, or why it was refused. */
export interface Found {
    readonly values: Scalar[];
    readonly error?: AnkhError;
    /** When the first of the records found expires, and with it what is found. */
    readonly until?: string;
    /** Whether a record has come or gone since that could change it. */
    changed: boolean;
}
export declare class Joins {
    /** Everything found that someone still has, by bucket and key: an open stream's has to be told of changes, though nothing else keeps it. */
    private readonly found;
    /** What is kept for whoever asks next, the least recently used first. */
    private readonly kept;
    private values;
    private readonly collected;
    /**
     * What a subquery finds, its own subqueries already replaced: as found
     * before, or by `read`. `whom` is what else the answer depends on: the
     * query's `accept`, and who asks, if that matters.
     */
    get(from: Filter, select: string, whom: string, now: number, stamp: (ms: number) => string, read: () => {
        values: Scalar[];
        until?: string;
    }): Found;
    /** A record was stored, or is gone. */
    touch(e: AnkhRecord): void;
    private changeAll;
    private change;
    private unlist;
    private keep;
}
/** Would a subquery find something else now? `now` is only asked for if that depends on it. */
export declare function isStale(x: Found, now: () => string): boolean;
/**
 * Do a filter's conditions on `kind` and `author` alone rule a record out? A
 * quick look, before all that matching takes, for the many queries that every
 * record that arrives is checked against.
 */
export declare function rulesOut(f: Filter, e: AnkhRecord): boolean;
