// 10 §2: challenges. A relay may refuse any request until an identity meets
// one: work on the record it sent, or a page to finish at a URL. What passing
// lets through, and for how long, is the relay's. 10 §4: what it asks may
// rise under load, a bit a minute at most, and work that met what it asked
// in the last 10 minutes is still taken.

import { b32, timestamp } from './codec.ts';
import { namesRoot, type AnkhRecord } from './record.ts';
import { workOf, type Bits } from './work.ts';

/** A challenge, as a `challenge-required` refusal lists it (10 §2). */
export type Challenge =
  /** Send record `id` again with `bits` of work by the algorithm `alg` (02 §7). */
  | { type: 'work'; alg: string; id: string; bits: number }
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
export type ChallengeStatus = { status: 'pending'; expires: string; description?: string } | { status: 'done' | 'expired' };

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

/** What a gate asks work by, on top of a rule that asks none. */
const NO_WORK: Bits = { hashwx: 0 };

/** 10 §4: how long work asked of an identity is still taken, in milliseconds. */
export const GRACE_MS = 10 * 60 * 1000;
/** 10 §4: how often what is asked may change by a bit, in milliseconds. */
export const PACE_MS = 60 * 1000;

interface Open {
  author: string;
  /** When it expires, or once done, when what it lets through ends. */
  expires: number;
  done: boolean;
  challenge: UrlChallenge;
}

/**
 * A gate that asks the least work the relay's rules say, more of new identities and under load,
 * taking for 10 minutes what it asked of an identity before, and offers a
 * page to finish instead: what the reference relay asks.
 */
export class Gatekeeper implements Gate {
  readonly now: () => number;
  readonly options: GatekeeperOptions;
  /** Open `url` challenges, by token. */
  private readonly open = new Map<string, Open>();
  /** The token of the last one made for each identity. */
  private readonly latest = new Map<string, string>();
  /** Identities let through, until when. */
  private readonly grants = new Map<string, number>();
  /** The work asked of each identity for each kind in the last 10 minutes, and when (10 §4). */
  private readonly asked = new Map<string, { alg: string; bits: number; at: number }[]>();
  /** Bits load adds to everything asked (10 §4). */
  private extraForLoad = 0;
  /** When the surcharge last changed. */
  private changed = -Infinity;

  constructor(now: () => number, options: GatekeeperOptions = {}) {
    this.now = now;
    this.options = options;
  }

  /** The bits asked of this record now, by algorithm: what's asked on top is asked of each. */
  bits(a: Asking): Bits {
    const fresh = !a.known && namesRoot(a.record) ? (this.options.newIdentity ?? 0) : 0;
    const more = fresh + (this.options.extra?.(a) ?? 0) + this.extraForLoad;
    return Object.fromEntries(Object.entries(a.work ?? NO_WORK).map(([alg, least]) => [alg, least + more]));
  }

  /** The bits load adds now (10 §4). */
  get surcharge(): number {
    return this.extraForLoad;
  }

  /**
   * Tell the gate whether the relay is busy: the surcharge rises a bit if so,
   * and falls a bit if not, at most once a minute and from 0 to
   * `maxSurcharge` (10 §4). Returns the surcharge.
   */
  adjust(busy: boolean): number {
    const now = this.now();
    if (now - this.changed < PACE_MS) return this.extraForLoad;
    const next = Math.max(0, Math.min(this.options.maxSurcharge ?? 8, this.extraForLoad + (busy ? 1 : -1)));
    if (next !== this.extraForLoad) {
      this.extraForLoad = next;
      this.changed = now;
    }
    return next;
  }

  challenge(a: Asking): Challenge[] | undefined {
    if (this.granted(a.identity)) return undefined;
    const asked = Object.entries(this.bits(a));
    // Enough by any one algorithm is enough (10 §1.1).
    if (asked.some(([alg, bits]) => bits <= 0 || workOf(a.record, alg) >= bits)) return undefined;
    // Work that meets what was asked of the identity for the kind in the last 10 minutes is taken (10 §4).
    const key = `${a.identity} ${a.record.kind}`;
    const now = this.now();
    const recent = (this.asked.get(key) ?? []).filter((x) => now - x.at < GRACE_MS);
    if (recent.some((x) => workOf(a.record, x.alg) >= x.bits)) return undefined;
    if (this.asked.size > 100_000) this.forgetAsked();
    this.asked.set(key, [...recent.filter((x) => !asked.some(([alg, bits]) => x.alg === alg && x.bits === bits)), ...asked.map(([alg, bits]) => ({ alg, bits, at: now }))]);
    const out: Challenge[] = asked.map(([alg, bits]) => ({ type: 'work', alg, id: a.record.id, bits }));
    if (this.options.url) out.push(this.issue(a.identity));
    return out;
  }

  /** Forget what was asked more than 10 minutes ago. */
  private forgetAsked(): void {
    const now = this.now();
    for (const [key, list] of this.asked) {
      const recent = list.filter((x) => now - x.at < GRACE_MS);
      if (recent.length > 0) this.asked.set(key, recent);
      else this.asked.delete(key);
    }
    if (this.asked.size > 100_000) this.asked.clear();
  }

  /** Whether an identity passed a `url` challenge that still lets it through. */
  granted(author: string): boolean {
    const until = this.grants.get(author);
    if (until === undefined) return false;
    if (until > this.now()) return true;
    this.grants.delete(author);
    return false;
  }

  /** A `url` challenge for an identity: the one it has open, or a new one. */
  issue(author: string): UrlChallenge {
    const u = this.options.url!;
    const now = this.now();
    const last = this.open.get(this.latest.get(author) ?? '');
    // A page needs time left to finish it.
    if (last && !last.done && last.expires - now > u.lifetime / 2) return last.challenge;
    this.sweep();
    const token = b32.encode(crypto.getRandomValues(new Uint8Array(16)));
    const expires = now + u.lifetime;
    const challenge: UrlChallenge = {
      type: 'url',
      url: `${u.base}/${token}`,
      expires: timestamp(expires),
      ...(u.description === undefined ? {} : { description: u.description }),
    };
    this.open.set(token, { author, expires, done: false, challenge });
    this.latest.set(author, token);
    return challenge;
  }

  /** What a `url` challenge's URL answers as JSON (10 §2). A token never made, or forgotten, has expired. */
  status(token: string): ChallengeStatus {
    const o = this.open.get(token);
    if (!o || o.expires <= this.now()) return { status: 'expired' };
    if (o.done) return { status: 'done' };
    const { expires, description } = o.challenge;
    return { status: 'pending', expires, ...(description === undefined ? {} : { description }) };
  }

  /** The page was finished: let its identity through, for longer if it already is. False if the challenge has expired. */
  complete(token: string): boolean {
    const o = this.open.get(token);
    const now = this.now();
    if (!o || o.expires <= now) return false;
    if (o.done) return true;
    o.done = true;
    o.expires = Math.max(now, this.grants.get(o.author) ?? 0) + this.options.url!.grant;
    this.grants.set(o.author, o.expires);
    return true;
  }

  /** Forget expired challenges and grants. */
  private sweep(): void {
    const now = this.now();
    for (const [token, o] of this.open) {
      if (o.expires > now) continue;
      this.open.delete(token);
      if (this.latest.get(o.author) === token) this.latest.delete(o.author);
    }
    for (const [author, until] of this.grants) if (until <= now) this.grants.delete(author);
  }
}
