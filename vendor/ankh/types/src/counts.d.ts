import { type Filter } from './query.ts';
import type { AnkhRecord } from './record.ts';
/** What a backend counted: how many, and the ids of those that expire, with when. */
export interface Counted {
    count: number;
    expiring: readonly (readonly [id: string, expires: string])[];
}
/** Does a record match a filter, whether or not it has expired? */
type Matches = (e: AnkhRecord, where: Filter) => boolean;
export declare class Counts {
    /** The least recently used first. */
    private readonly kept;
    private readonly found;
    private readonly matches;
    constructor(matches: Matches);
    /** Whether there is any to keep up to date. */
    get empty(): boolean;
    /** What a filter's current versions, by now, count to, if that is kept. */
    get(where: Filter, now: string): number | undefined;
    /** Keep a count of current versions from here on. */
    keep(where: Filter, { count, expiring }: Counted): void;
    /**
     * What an address, or a regular record's id, holds went from one record to
     * another, or from or to nothing: its current version, though it has expired,
     * as `get` takes that off.
     */
    shift(from: AnkhRecord | undefined, to: AnkhRecord | undefined): void;
    /** Forget them all, as when what was written is undone. */
    clear(): void;
    /** The counts a record may be in. */
    private by;
    private drop;
}
export {};
