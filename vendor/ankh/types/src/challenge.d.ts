import { type AnkhRecord } from './record.ts';
import { type Bits } from './work.ts';
/** A challenge, as a `challenge-required` refusal lists it (10 §2). */
export type Challenge = 
/** Send record `id` again with `bits` of work by the algorithm `alg` (02 §7). */
{
    type: 'work';
    alg: string;
    id: string;
    bits: number;
}
/**
 * Do what the page at `url` asks, then send again. `description` says what
 * that gives.
 */
 | UrlChallenge;
export interface UrlChallenge {
    type: 'url';
    url: string;
    expires: string;
    description?: string;
}
/** What a `url` challenge answers as JSON (10 §2). */
export type ChallengeStatus = {
    status: 'pending';
    expires: string;
    description?: string;
} | {
    status: 'done' | 'expired';
};
/** What is being asked of: a record being published, or the auth record of a request (09 §7). */
export interface Asking {
    /** The record published, or the auth record. */
    record: AnkhRecord;
    /** Who is asked: the record's author, or for a record by nobody, the identity the request authenticates as (07 §2). */
    identity: string;
    request: 'publish' | 'auth';
    /** The least work asked of it, by the rule it goes by, or of requests (10 §1), any one algorithm's. Undefined if they ask none. */
    work?: Bits;
    /** Whether the store holds a key record of the identity asked (10 §3). */
    known: boolean;
    /** Where the request came from, for limits by network address (10 §3). */
    address?: string;
}
/** What a store asks before it takes a request (10 §2). */
export interface Gate {
    /** The challenges to meet, any one of them, or undefined to let it through. */
    challenge(a: Asking): Challenge[] | undefined;
}
export interface GatekeeperOptions {
    /** Bits asked, on top of the least, of a key record of an identity the store doesn't know (10 §3). */
    newIdentity?: number;
    /** More bits the relay asks of this request: for its network address, say. */
    extra?: (a: Asking) => number;
    /**
     * Offer a `url` challenge alongside work: at `base` and a token, open for
     * `lifetime` milliseconds, letting its identity through for `grant`
     * milliseconds once done.
     */
    url?: {
        base: string;
        lifetime: number;
        grant: number;
        description?: string;
    };
    /** The most bits load may add (10 §4). 8 by default. */
    maxSurcharge?: number;
}
/** 10 §4: how long work asked of an identity is still taken, in milliseconds. */
export declare const GRACE_MS: number;
/** 10 §4: how often what is asked may change by a bit, in milliseconds. */
export declare const PACE_MS: number;
/**
 * A gate that asks the least work the relay's rules say, more of new identities and under load,
 * taking for 10 minutes what it asked of an identity before, and offers a
 * page to finish instead: what the reference relay asks.
 */
export declare class Gatekeeper implements Gate {
    readonly now: () => number;
    readonly options: GatekeeperOptions;
    /** Open `url` challenges, by token. */
    private readonly open;
    /** The token of the last one made for each identity. */
    private readonly latest;
    /** Identities let through, until when. */
    private readonly grants;
    /** The work asked of each identity for each kind in the last 10 minutes, and when (10 §4). */
    private readonly asked;
    /** Bits load adds to everything asked (10 §4). */
    private extraForLoad;
    /** When the surcharge last changed. */
    private changed;
    constructor(now: () => number, options?: GatekeeperOptions);
    /** The bits asked of this record now, by algorithm: what's asked on top is asked of each. */
    bits(a: Asking): Bits;
    /** The bits load adds now (10 §4). */
    get surcharge(): number;
    /**
     * Tell the gate whether the relay is busy: the surcharge rises a bit if so,
     * and falls a bit if not, at most once a minute and from 0 to
     * `maxSurcharge` (10 §4). Returns the surcharge.
     */
    adjust(busy: boolean): number;
    challenge(a: Asking): Challenge[] | undefined;
    /** Forget what was asked more than 10 minutes ago. */
    private forgetAsked;
    /** Whether an identity passed a `url` challenge that still lets it through. */
    granted(author: string): boolean;
    /** A `url` challenge for an identity: the one it has open, or a new one. */
    issue(author: string): UrlChallenge;
    /** What a `url` challenge's URL answers as JSON (10 §2). A token never made, or forgotten, has expired. */
    status(token: string): ChallengeStatus;
    /** The page was finished: let its identity through, for longer if it already is. False if the challenge has expired. */
    complete(token: string): boolean;
    /** Forget expired challenges and grants. */
    private sweep;
}
