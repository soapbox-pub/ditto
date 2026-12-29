import type { Challenge } from './challenge.ts';
import { type Failure, type PublishBody } from './http.ts';
import { type FullInfo } from './info.ts';
import { type Definition, type KindLookup } from './kinds.ts';
import type { AnkhRecord } from './record.ts';
import type { Scope, SplitCount } from './sync.ts';
import { type Bits } from './work.ts';
/** What a relay refused a request with (07 §1.6), or `unavailable` if it gave no answer. */
export declare class RelayError extends Error {
    readonly relay: string;
    readonly code: string;
    readonly challenges: Challenge[];
    /** With `conflict`: the version that is current (07 §2.1). */
    readonly current?: string;
    /** In how many seconds to ask again, if it said so. */
    retryAfter?: number;
    constructor(relay: string, error: Omit<Failure, 'code'> & {
        code: string;
    });
    /** From the body a relay refused a request with, or `otherwise` in words if that isn't an error (07 §1.6). */
    static from(relay: string, body: unknown, otherwise: string): RelayError;
    /** The work that would do instead of anything else, if it asks for some that this version can do, of no more than `most` (10 §2). */
    work(most?: Bits): Bits | undefined;
    /** The page that would (10 §2), if it asks for that. */
    get page(): string | undefined;
}
export interface RelayRequest {
    /** The Authorization header, if the request is authenticated (09 §7). */
    auth?: string;
    signal?: AbortSignal;
}
/** The most work a client does for a relay on its own, in bits by algorithm (10 §2): a minute or so of it. */
export declare const MAX_WORK: Bits;
/** A relay, by its URL (07 §1.1). What it says of itself is fetched before all else, as only that says where its endpoints are (07 §1.2). */
export declare class RelayClient {
    readonly url: string;
    /** Its base URL, being found or found, for all the requests that need it at once. */
    private found;
    private readonly fetch;
    constructor(url: string, f?: typeof fetch);
    private request;
    private ask;
    /** What it says of itself (10 §1). */
    info(o?: RelayRequest): Promise<FullInfo>;
    /** Its base URL, which the paths of its endpoints come after (07 §1.2). */
    base({ signal }?: RelayRequest): Promise<string>;
    /** Publishes a record with its kind's definition (07 §2), in place of the version it `replaces`, if that's given (07 §2.1). */
    publish(record: AnkhRecord, lookup: KindLookup, { replaces, ...o }?: RelayRequest & {
        replaces?: string | null;
    }): Promise<PublishBody>;
    /** Asks for a query's answer, or a stream of it, with it in the URL if it fits there (08 §1). */
    private send;
    /** The first page of what a query finds (08). Whoever uses the records validates them (02 §8). */
    query(query: unknown, o?: RelayRequest): Promise<AnkhRecord[]>;
    /** The same, with what its `include` finds (08 §9). */
    page(query: unknown, o?: RelayRequest & {
        after?: string;
    }): Promise<{
        records: AnkhRecord[];
        included: AnkhRecord[];
        next?: string;
    }>;
    /** What a query matches in ranges of time, each with a fingerprint (08 §11.1): with `page`, what `findMissing` asks. */
    split(query: Scope & {
        split: number;
    }, o?: RelayRequest): Promise<SplitCount>;
    /** The definition of a kind (07 §4.1), checked against the kind. */
    definition(kind: string, o?: RelayRequest): Promise<Definition>;
    /**
     * Follows a query (08 §10): `take` gets each record, stored and new, and the
     * next once it's done with that, so a relay sends no faster than it can. It
     * resolves when the stream ends, which is no reason not to open it again,
     * and throws what the relay ended it with.
     */
    follow(query: unknown, take: (record: AnkhRecord) => void | Promise<void>, o?: RelayRequest & {
        live?: () => void;
    }): Promise<void>;
}
/**
 * The work to do on a record so that all of these relays take it: the most that any says it asks (10 §1.1), but for what's
 * more than `most`, or by algorithms this version doesn't have. A relay that doesn't answer in `patience` milliseconds is
 * passed over: one that asks for more than it says does so when it refuses (10 §4).
 */
export declare function workFor(record: AnkhRecord, relays: readonly RelayClient[], lookup: KindLookup, { most, patience }?: {
    most?: Readonly<Record<string, number>> | undefined;
    patience?: number | undefined;
}): Promise<Bits>;
