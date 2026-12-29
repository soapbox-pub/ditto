import type { PutResult, Unindexed } from './store.ts';
import type { Challenge } from './challenge.ts';
/** Each error code's HTTP status (07 §1.6). */
export declare const ERROR_STATUS: {
    readonly invalid: 400;
    readonly 'auth-required': 401;
    readonly blocked: 403;
    readonly restricted: 403;
    readonly 'key-revoked': 403;
    readonly 'key-expired': 403;
    readonly future: 403;
    readonly 'challenge-required': 403;
    readonly refused: 403;
    readonly 'key-missing': 409;
    readonly conflict: 409;
    readonly 'not-found': 404;
    readonly deleted: 410;
    readonly expired: 410;
    readonly 'too-large': 413;
    readonly unsupported: 422;
    readonly 'rate-limited': 429;
    readonly failed: 500;
};
export type ErrorCode = keyof typeof ERROR_STATUS;
/** What went wrong (07 §1.6). */
export interface Failure {
    code: ErrorCode;
    message?: string;
    /** With `key-missing`: the slot of the key record the relay doesn't have. */
    key?: string;
    /** With `challenge-required`: what would let the request through, any one of them (10 §2). */
    challenges?: Challenge[];
    /** With `conflict`: the address's current version, which isn't the one the request replaces (07 §2.1). */
    current?: string;
}
/** The body of an error response (07 §1.6). */
export interface ErrorBody {
    error: Failure;
}
/** The body of a successful publish (07 §2). */
export interface PublishBody {
    id: string;
    duplicate?: true;
    /** The address's current version, when the record isn't it. */
    current?: string;
    /** The body paths and modes the relay leaves out of the kind's indexes (08 §13). */
    unindexed?: Unindexed;
}
export interface Response<T> {
    status: number;
    body: T;
}
/**
 * 08 §1: percent-encode for a query URL. Every UTF-8 byte except RFC 3986's
 * unreserved characters, `A–Z a–z 0–9 - . _ ~`, becomes `%XX` with uppercase
 * hex, as Python's `quote(s, safe='')` does. (`encodeURIComponent` leaves
 * `!'()*` as they are, and `curl --data-urlencode` writes a space as `+`.)
 */
export declare function percentEncode(s: string): string;
/**
 * The one request target for a query (08 §1): its canonical form,
 * percent-encoded, in `q`, and the cursor of the page wanted, if any, in
 * `after`. `path` is the endpoint's, as `/query` or `/count`, after the
 * relay's base URL (07 §1.2).
 */
export declare function queryTarget(path: string, query: unknown, after?: string): string;
/**
 * Read the query string of a request to `/query` or `/count`, without the
 * `?`, exactly as it arrived. Throws `invalid:` unless it is in the one form
 * `queryTarget` makes, so that every request for a query has the same URL.
 * Checking the query itself is `checkQuery`'s job.
 */
export declare function parseQueryString(search: string): {
    query: unknown;
    after?: string;
};
/** An error response. */
export declare function errorResponse(code: ErrorCode, message?: string, extra?: Omit<Failure, 'code' | 'message'>): Response<ErrorBody>;
/** The response to an `AnkhError`, such as `checkQuery` throws for a query it refuses. */
export declare function errorFrom(err: unknown): Response<ErrorBody>;
/** The relay's answer to `POST /records` (07 §2). */
export declare function publishResponse(id: string, r: PutResult): Response<PublishBody | ErrorBody>;
/**
 * Does a request to a `url` challenge with this `Accept` ask for its status
 * as JSON, not the page (10 §2)? When it names `application/json`, and
 * `text/html` not above it: a browser, naming `text/html` and anything else
 * with a wildcard, gets the page.
 */
export declare function wantsStatus(accept: string | undefined): boolean;
/**
 * Does a request with this `Accept` ask for its query's answer as a stream
 * (08 §10)? Only when it names `text/event-stream` with a `q` other than 0:
 * wildcards, such as `text/*` and the one that matches anything, and no
 * header at all get JSON, so the client decides, not the relay.
 */
export declare function wantsStream(accept: string | undefined): boolean;
