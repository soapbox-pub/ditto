import { type RelayLimits } from './info.ts';
import { type Query } from './query.ts';
import type { AnkhRecord } from './record.ts';
/** How long a registration lasts unless renewed: the least a relay may give it (12 §1.1). */
export declare const REGISTRATION_MS: number;
/** How old a record may be and still be pushed (12 §3.1). */
export declare const PUSH_MAX_AGE_MS: number;
/** How long a push service keeps a push for a device it can't reach, in seconds (12 §3.2). */
export declare const PUSH_TTL = 259200;
/** The least pushes a relay sends to one registration before it may hold back (12 §3.1), within `PUSH_WINDOW_MS`. */
export declare const PUSH_BURST = 30;
export declare const PUSH_WINDOW_MS: number;
/** The length of every push's body (12 §3.2). */
export declare const PUSH_BODY_BYTES = 2800;
/** The longest message that fits (12 §3.3). */
export declare const PUSH_MESSAGE_BYTES: number;
/** Where to push, and the keys to do it with (12 §2). */
export interface PushTarget {
    url: string;
    p256dh: string;
    auth: string;
    vapid: string;
}
/** What an app sends to `POST /push` (12 §1.1). */
export interface PushRegistration {
    name: string;
    target: PushTarget;
    queries: Record<string, Pick<Query, 'where' | 'accept'>>;
}
/** What `GET /push` says of a registration (12 §1.2). */
export interface ListedRegistration {
    id: string;
    name: string;
    host: string;
    key: string;
    queries: PushRegistration['queries'];
    created: string;
    expires: string;
}
/** What a push says (12 §3.3): with neither `record` nor `id`, that there may be more than it says. */
export interface PushMessage {
    relay: string;
    identity: string;
    queries: string[];
    record?: AnkhRecord;
    id?: string;
}
/** A registration's id: the CID of its target's URL (12 §1.1). */
export declare function registrationId(url: string): string;
/** Check a target (12 §2). Throws `invalid:`. */
export declare function checkPushTarget(x: unknown, o?: {
    loopback?: boolean;
}): PushTarget;
/** Check what an app registers (12 §1.1), its queries too. Throws `invalid:`, or `too-large:` or `unsupported:` over a limit. */
export declare function checkRegistration(x: unknown, limits?: RelayLimits, o?: {
    loopback?: boolean;
}): PushRegistration;
/** The message of a push (12 §3.3), its record whole if it fits, and otherwise by id. Without a record, a catch-up. */
export declare function pushMessage(relay: string, identity: string, queries: string[], record?: AnkhRecord): PushMessage;
/**
 * Encrypt some bytes to a target (RFC 8291), padded with zeros so that the
 * result is `length` bytes long, if given. `random` is for tests: real ones
 * MUST leave it out.
 */
export declare function encryptWebPush(target: Pick<PushTarget, 'p256dh' | 'auth'>, plaintext: Uint8Array, length?: number, random?: {
    secretKey?: Uint8Array;
    salt?: Uint8Array;
}): Uint8Array;
/** Open what `encryptWebPush` made, as the app that has the private key of `p256dh`. Throws `invalid:` if it doesn't open. */
export declare function decryptWebPush(own: {
    secretKey: Uint8Array;
    auth: Uint8Array;
}, body: Uint8Array): Uint8Array;
/** The body of a push (12 §3.2): a message, encrypted to a target. */
export declare function encryptPush(target: PushTarget, m: PushMessage, random?: {
    secretKey?: Uint8Array;
    salt?: Uint8Array;
}): Uint8Array;
/** The message in a push, checked for its form, but not its record, which is checked as any other (12 §4). */
export declare function decryptPush(own: {
    secretKey: Uint8Array;
    auth: Uint8Array;
}, body: Uint8Array): PushMessage;
/** The public key, in base64url, that a push service is given of a target's `vapid` (12 §2). */
export declare function vapidPublicKey(vapid: string): string;
/** A new target for a push service's URL, and what the app keeps to open what comes to it (12 §2). */
export declare function createPushTarget(url: string): {
    target: PushTarget;
    own: {
        secretKey: Uint8Array;
        auth: Uint8Array;
    };
};
/** The Authorization header of a push (RFC 8292), good for `lifetime` milliseconds, at most a day. `sub` says how to reach the relay. */
export declare function vapidHeader(target: Pick<PushTarget, 'url' | 'vapid'>, sub: string, now: number, lifetime?: number): string;
/**
 * Who a push is from, as a push service checks it (RFC 8292 §4): the public
 * key that signed its token, in base64url, or undefined if the token isn't
 * good for the service at `origin` now.
 */
export declare function checkVapid(header: string | undefined, origin: string, now: number): string | undefined;
