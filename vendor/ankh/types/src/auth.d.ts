import type { Signer } from './algs.ts';
import { type AnkhRecord } from './record.ts';
import { type PutResult, type Store } from './store.ts';
import type { Challenge } from './challenge.ts';
import type { Bits } from './work.ts';
/** How long an auth record lasts unless asked otherwise: the most its kind allows, ten minutes (09 §1). */
export declare const AUTH_WINDOW_MS: number;
/** The kind of a service's operation with this name (09 §8), which auth records list in `kinds`. */
export declare function operationKind(name: string): string;
/** The operations of a relay (09 §8.1). */
export declare const RELAY_OPERATIONS: {
    readonly publish: string;
    readonly query: string;
    readonly count: string;
    readonly schedule: string;
    readonly push: string;
};
/** Do an auth record's `kinds` cover this operation (09 §8)? Without any, they cover all; with some, never one the service doesn't name. */
export declare function covers(kinds: readonly string[] | undefined, operation: string | undefined): boolean;
/** The one request an auth record is for (09 §4): `target` is its path and query, `cid` that of the body, if any. */
export interface BoundRequest {
    method: string;
    target: string;
    cid?: string;
}
/** What binds an auth record to a request (09 §4). `body` is its bytes before any Content-Encoding. */
export declare function bindRequest(method: string, target: string, body?: Uint8Array): BoundRequest;
/**
 * An auth record for the service at `url`, good for `lifetime` milliseconds,
 * at most ten minutes (09 §1), for some operations if `kinds` is given (09 §8)
 * and one request if `request` is (09 §4), with `bits` of work if asked
 * (02 §7, 10 §2).
 */
export declare function createAuth(o: {
    author: string;
    signer: Signer;
    url: string;
    kinds?: string[];
    request?: BoundRequest;
    now: number;
    lifetime?: number;
    bits?: Bits;
}): AnkhRecord;
/** An auth record as a token (09 §2): its JSON in base64url. */
export declare function authToken(e: AnkhRecord): string;
/** The Authorization header that carries an auth record (09 §2). */
export declare function authHeader(e: AnkhRecord): string;
/** The record a token is, its form checked but not its kind or signature (09 §2). Throws if it isn't one. */
export declare function parseAuthToken(token: string): AnkhRecord;
type Refused = {
    ok: false;
    code: 'auth-required';
    message: string;
} | {
    ok: false;
    code: 'key-missing';
    key: string;
    message: string;
} | {
    ok: false;
    code: 'key-revoked' | 'key-expired' | 'restricted';
    message: string;
};
/** Who a request is from, or why its token is refused. */
export type TokenResult = {
    ok: true;
    author: string;
    record: AnkhRecord;
    request?: BoundRequest;
} | Refused;
export type AuthResult = TokenResult | {
    ok: false;
    code: 'challenge-required';
    challenges: Challenge[];
    message: string;
};
/** A request's method, and its target, the path and query, as sent (09 §4). */
export interface RequestLine {
    method: string;
    target: string;
}
/**
 * Check the Authorization header of a request to the service at `url`, its
 * origin (09 §3): undefined for a request without the header. `keyRecords`
 * are those the service has for the key an author names, as `ServiceKeys` does.
 * `operation` is the kind of what the request does (09 §8), if the service
 * names its operations. If the result has a `request`, the caller must check
 * the body too, with `checkBoundBody`, before acting on it.
 */
export declare function checkToken(header: string | undefined, o: {
    url: string;
    now: number;
    request: RequestLine;
    operation?: string;
    keyRecords: (author: string, key: string) => unknown[];
}): TokenResult | undefined;
/** Is this the request an auth record is for, but for its body (09 §4)? */
export declare function isBoundTo(bound: BoundRequest, r: RequestLine): boolean;
/** Is this the body of the request an auth record is for (09 §4)? Its bytes before any Content-Encoding, empty if it has none. */
export declare function checkBoundBody(bound: BoundRequest, body: Uint8Array): boolean;
/**
 * The key records of a service that takes them itself (09 §3.1), which asks no
 * relay: the current version of each it was sent, so a revocation stays. This
 * one drops nothing.
 */
export declare class ServiceKeys {
    private readonly current;
    private readonly now;
    constructor(now?: () => number);
    /** Take the body of a `POST /records`. Throws for one that is `invalid` or `unsupported`, as `readPublishRequest` does. */
    receive(body: unknown): {
        id: string;
        result: PutResult;
    };
    private take;
    /** The key records it has for the key an author names, for `checkToken`. */
    keyRecords: (author: string, key: string) => AnkhRecord[];
}
/**
 * Check the Authorization header of a request to the relay at `url`, against
 * the key records `store` holds (09 §7), as `checkToken` does, for one of
 * `RELAY_OPERATIONS`. Then the store's gate may challenge its author (10 §2),
 * from `address`.
 */
export declare function checkAuth(header: string | undefined, store: Store, url: string, request: RequestLine, operation: string, o?: {
    address?: string;
}): AuthResult | undefined;
/** What a service says in `WWW-Authenticate` when it refuses a request (09 §5). */
export interface AuthChallenge {
    url: string;
    /** Where to send key records (09 §3.1): the URL that `/records` comes after. */
    keys: string;
    bind?: 'request';
    error?: 'key-missing' | 'key-revoked' | 'key-expired';
    key?: string;
}
/** The `WWW-Authenticate` header of a service's refusal (09 §5). */
export declare function authenticateHeader(c: AuthChallenge): string;
/** Is a URL one of the service's at `url`, so that a client may send it a token for that (09 §2)? */
export declare function isOf(requested: string, url: string): boolean;
export {};
