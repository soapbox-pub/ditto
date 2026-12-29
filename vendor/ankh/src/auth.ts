// 09: authenticating a request to any HTTP service with an `auth` record in its
// Authorization header, and §7: to a relay.

import type { Signer } from './algs.ts';
import { b64u, canonical, parseJson, rawCid, timestamp, utf8 } from './codec.ts';
import { acceptsRecord, keyRecordIsValid, resolveKey } from './keys.ts';
import { AUTH_KIND, SIGNING_KEY_DEFINITION, SIGNING_KEY_KIND, kindOf } from './kinds.ts';
import { readPublishRequest } from './publish.ts';
import { checkEnvelope, createRecord, isSigned, timeOf, type AnkhRecord, type Body } from './record.ts';
import { formatAddress } from './address.ts';
import { validateRecord } from './validate.ts';
import { conflict, conflicts, isAhead } from './backend.ts';
import { MAX_FUTURE_MS, type PutResult, type Store } from './store.ts';
import type { Challenge } from './challenge.ts';
import type { Bits } from './work.ts';

/** How long an auth record lasts unless asked otherwise: the most its kind allows, ten minutes (09 §1). */
export const AUTH_WINDOW_MS = 10 * 60 * 1000;

/** The kind of a service's operation with this name (09 §8), which auth records list in `kinds`. */
export function operationKind(name: string): string {
  return kindOf({ name, body: { type: 'object', fields: {} } });
}

/** The operations of a relay (09 §8.1). */
export const RELAY_OPERATIONS = {
  publish: operationKind('relay-publish'),
  query: operationKind('relay-query'),
  count: operationKind('relay-count'),
  schedule: operationKind('relay-schedule'),
  push: operationKind('relay-push'),
} as const;

/** Do an auth record's `kinds` cover this operation (09 §8)? Without any, they cover all; with some, never one the service doesn't name. */
export function covers(kinds: readonly string[] | undefined, operation: string | undefined): boolean {
  return kinds === undefined || (operation !== undefined && kinds.includes(operation));
}

/** The one request an auth record is for (09 §4): `target` is its path and query, `cid` that of the body, if any. */
export interface BoundRequest {
  method: string;
  target: string;
  cid?: string;
}

/** What binds an auth record to a request (09 §4). `body` is its bytes before any Content-Encoding. */
export function bindRequest(method: string, target: string, body?: Uint8Array): BoundRequest {
  return { method, target, ...(body !== undefined && body.length > 0 ? { cid: rawCid(body) } : {}) };
}

/**
 * An auth record for the service at `url`, good for `lifetime` milliseconds,
 * at most ten minutes (09 §1), for some operations if `kinds` is given (09 §8)
 * and one request if `request` is (09 §4), with `bits` of work if asked
 * (02 §7, 10 §2).
 */
export function createAuth(o: { author: string; signer: Signer; url: string; kinds?: string[]; request?: BoundRequest; now: number; lifetime?: number; bits?: Bits }): AnkhRecord {
  return createRecord({
    bits: o.bits,
    author: o.author,
    signer: o.signer,
    kind: AUTH_KIND,
    published: timestamp(o.now),
    expires: timestamp(o.now + (o.lifetime ?? AUTH_WINDOW_MS)),
    body: { url: o.url, ...(o.kinds ? { kinds: o.kinds } : {}), ...(o.request ? { request: { ...o.request } as Body } : {}) },
  });
}

/** An auth record as a token (09 §2): its JSON in base64url. */
export function authToken(e: AnkhRecord): string {
  return b64u.encode(utf8(canonical({ ...e })));
}

/** The Authorization header that carries an auth record (09 §2). */
export function authHeader(e: AnkhRecord): string {
  return `Ankh ${authToken(e)}`;
}

/** The record a token is, its form checked but not its kind or signature (09 §2). Throws if it isn't one. */
export function parseAuthToken(token: string): AnkhRecord {
  return checkEnvelope(parseJson(b64u.decode(token)));
}

type Refused =
  | { ok: false; code: 'auth-required'; message: string }
  | { ok: false; code: 'key-missing'; key: string; message: string }
  | { ok: false; code: 'key-revoked' | 'key-expired' | 'restricted'; message: string };

/** Who a request is from, or why its token is refused. */
export type TokenResult = { ok: true; author: string; record: AnkhRecord; request?: BoundRequest } | Refused;

export type AuthResult = TokenResult | { ok: false; code: 'challenge-required'; challenges: Challenge[]; message: string };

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
export function checkToken(
  header: string | undefined,
  o: { url: string; now: number; request: RequestLine; operation?: string; keyRecords: (author: string, key: string) => unknown[] },
): TokenResult | undefined {
  if (header === undefined) return undefined;
  const no = (message: string): Refused => ({ ok: false, code: 'auth-required', message });
  const m = /^Ankh +(\S+)$/i.exec(header.trim());
  if (!m) return no('Authorization is Ankh and a token');
  let e: AnkhRecord;
  try {
    e = parseAuthToken(m[1]!);
  } catch (err) {
    return no(`not an auth token: ${(err as Error).message}`);
  }
  // Before all else: a record of another kind was signed for something else.
  if (e.kind !== AUTH_KIND) return no(`not an auth token: the record is of kind ${e.kind}`);
  if (!isSigned(e)) return no('not an auth token: an auth record is signed');
  // What costs least first: a token for another service or request needs no signature checked.
  if (e.body.url !== o.url) return no(`the auth record is for ${String(e.body.url)}, not ${o.url}`);
  const keyRecords = o.keyRecords(e.author, e.key);
  const v = validateRecord(e, keyRecords);
  if (!v.valid) {
    if (v.code === 'key-missing') return { ok: false, code: 'key-missing', key: e.key, message: 'publish the key record first' };
    return no(v.reason);
  }
  const accepts = acceptsRecord(resolveKey(e.author, e.key, keyRecords)!, e);
  if (!accepts.ok) return { ok: false, code: accepts.code, message: accepts.reason };
  if (e.expires! <= timestamp(o.now)) return no('the auth record has expired');
  if (e.published > timestamp(o.now + MAX_FUTURE_MS)) return no('the auth record is dated more than ten minutes from now');
  const request = e.body.request as BoundRequest | undefined;
  if (request !== undefined && !isBoundTo(request, o.request)) return no('the auth record is for another request');
  if (!covers(e.body.kinds as string[] | undefined, o.operation)) return { ok: false, code: 'restricted', message: 'the auth record is for other operations' };
  return { ok: true, author: e.author, record: e, ...(request ? { request } : {}) };
}

/** Is this the request an auth record is for, but for its body (09 §4)? */
export function isBoundTo(bound: BoundRequest, r: RequestLine): boolean {
  return bound.method === r.method && bound.target === r.target;
}

/** Is this the body of the request an auth record is for (09 §4)? Its bytes before any Content-Encoding, empty if it has none. */
export function checkBoundBody(bound: BoundRequest, body: Uint8Array): boolean {
  return bound.cid === (body.length > 0 ? rawCid(body) : undefined);
}

/**
 * The key records of a service that takes them itself (09 §3.1), which asks no
 * relay: the current version of each it was sent, so a revocation stays. This
 * one drops nothing.
 */
export class ServiceKeys {
  private readonly current = new Map<string, AnkhRecord>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** Take the body of a `POST /records`. Throws for one that is `invalid` or `unsupported`, as `readPublishRequest` does. */
  receive(body: unknown): { id: string; result: PutResult } {
    const { record: e, replaces } = readPublishRequest(body);
    return { id: e.id, result: this.take(e, replaces) };
  }

  private take(e: AnkhRecord, replaces: string | null | undefined): PutResult {
    if (e.kind !== SIGNING_KEY_KIND) return { ok: false, code: 'refused', message: 'only key records are taken here' };
    if (!keyRecordIsValid(e)) return { ok: false, code: 'invalid', message: 'the key record is not signed by its author\'s root' };
    if (timeOf(e) > timestamp(this.now() + MAX_FUTURE_MS)) return { ok: false, code: 'future', message: 'the record is dated more than ten minutes from now' };
    const address = formatAddress(e.author, SIGNING_KEY_KIND, e.slot!);
    const before = this.current.get(address);
    if (before?.id === e.id) return { ok: true, duplicate: true };
    if (before && conflicts(before, e, SIGNING_KEY_DEFINITION, replaces)) return conflict(before);
    if (before && isAhead(before, e, SIGNING_KEY_DEFINITION)) return { ok: true, current: before.id };
    this.current.set(address, e);
    return { ok: true };
  }

  /** The key records it has for the key an author names, for `checkToken`. */
  keyRecords = (author: string, key: string): AnkhRecord[] => {
    const e = this.current.get(formatAddress(author, SIGNING_KEY_KIND, key));
    return e ? [e] : [];
  };
}

/**
 * Check the Authorization header of a request to the relay at `url`, against
 * the key records `store` holds (09 §7), as `checkToken` does, for one of
 * `RELAY_OPERATIONS`. Then the store's gate may challenge its author (10 §2),
 * from `address`.
 */
export function checkAuth(header: string | undefined, store: Store, url: string, request: RequestLine, operation: string, o: { address?: string } = {}): AuthResult | undefined {
  const r = checkToken(header, { url, now: store.now(), request, operation, keyRecords: (author, key) => store.backend.versions(formatAddress(author, SIGNING_KEY_KIND, key)) });
  if (!r?.ok) return r;
  if (store.auth.identities && !store.auth.identities.includes(r.author)) return { ok: false, code: 'restricted', message: 'this relay lets in only some identities' };
  return store.challenge(r.record, 'auth', o.address) ?? r;
}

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
export function authenticateHeader(c: AuthChallenge): string {
  const params = (['url', 'keys', 'bind', 'error', 'key'] as const).filter((k) => c[k] !== undefined);
  return `Ankh ${params.map((k) => `${k}="${c[k]}"`).join(', ')}`;
}

/** Is a URL one of the service's at `url`, so that a client may send it a token for that (09 §2)? */
export function isOf(requested: string, url: string): boolean {
  return URL.canParse(requested) && `${new URL(requested).origin}/` === url;
}
