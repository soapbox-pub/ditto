import { type Query } from './query.ts';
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
export declare const MAX_SPLIT = 256;
/** Validate a count's `split` (08 §11.1). Throws `invalid:`. */
export declare function checkSplit(n: unknown): number;
/** By `updated`, then by id, as strings (08 §5). */
export declare function compareEntries(a: Entry, b: Entry): number;
/** Whether a piece ends with this id (08 §11.1): one in 256 does. */
export declare const endsPiece: (id: string) => boolean;
/** The CID of the canonical form of an array of ids, or of records' ids. */
export declare function hashIds(ids: readonly (string | Entry)[]): string;
/** One CID for some records in order: of the CIDs of the pieces their ids are cut into (08 §11.1). */
export declare function fingerprint(entries: readonly Entry[]): string;
/** Split records, in order, into at most `n` ranges of about as many (08 §11.1). Those of one time are all in one. */
export declare function splitEntries(entries: readonly Entry[], n: number): SplitCount;
/** What is compared: a query's filter, and which versions. */
export type Scope = Pick<Query, 'where' | 'versions' | 'accept'>;
/** Whom to ask: a relay's `/count` with `split`, and its `/query`. */
export interface Source {
    split(query: Scope & {
        split: number;
    }): Promise<SplitCount> | SplitCount;
    page(query: Query, after?: string): Promise<{
        records: {
            id: string;
        }[];
        next?: string;
    }> | {
        records: {
            id: string;
        }[];
        next?: string;
    };
}
export interface FindOptions {
    /** How many ranges to ask for at a time. */
    split?: number;
    /** List the ids of a range with no more records than this, rather than split it again. */
    list?: number;
}
/**
 * The ids of the records in a scope that the source has and `held` doesn't
 * (07 §6.2). `held` is all that whoever asks has in that scope, and what they
 * once refused or dropped, in any order.
 */
export declare function findMissing(source: Source, held: readonly Entry[], scope: Scope, { split, list }?: FindOptions): Promise<string[]>;
