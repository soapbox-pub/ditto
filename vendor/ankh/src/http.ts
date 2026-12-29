// 07 §1.6, §2, 08 §1, 08 §10 and 10 §2: what a relay answers over HTTP, the one URL of each query, and whether it is asked for as a stream or a challenge's status.

import { AnkhError, canonicalQuery, fail, utf8 } from './codec.ts';
import type { PutResult, Unindexed } from './store.ts';
import type { Challenge } from './challenge.ts';

/** Each error code's HTTP status (07 §1.6). */
export const ERROR_STATUS = {
  invalid: 400,
  'auth-required': 401,
  blocked: 403,
  restricted: 403,
  'key-revoked': 403,
  'key-expired': 403,
  future: 403,
  'challenge-required': 403,
  refused: 403,
  'key-missing': 409,
  conflict: 409,
  'not-found': 404,
  deleted: 410,
  expired: 410,
  'too-large': 413,
  unsupported: 422,
  'rate-limited': 429,
  failed: 500,
} as const;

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
export function percentEncode(s: string): string {
  let out = '';
  for (const b of utf8(s)) {
    const c = String.fromCharCode(b);
    out += b < 0x80 && UNRESERVED.test(c) ? c : '%' + b.toString(16).toUpperCase().padStart(2, '0');
  }
  return out;
}

const UNRESERVED = /^[A-Za-z0-9._~-]$/;
const CURSOR = /^[A-Za-z0-9._~-]+$/;

/**
 * The one request target for a query (08 §1): its canonical form,
 * percent-encoded, in `q`, and the cursor of the page wanted, if any, in
 * `after`. `path` is the endpoint's, as `/query` or `/count`, after the
 * relay's base URL (07 §1.2).
 */
export function queryTarget(path: string, query: unknown, after?: string): string {
  if (after !== undefined && !CURSOR.test(after)) fail('invalid', 'a cursor is made of unreserved characters');
  return `${path}?q=${percentEncode(canonicalQuery(query))}${after === undefined ? '' : `&after=${after}`}`;
}

/** The value of a query string's `q`, and the cursor after it. */
function readSearch(search: string): { value: string; after?: string } {
  const [first, after, ...rest] = search.split('&');
  if (!first?.startsWith('q=') || rest.length > 0 || (after !== undefined && !after.startsWith('after='))) {
    fail('invalid', 'a query URL has q, then optionally after, and nothing else');
  }
  const value = first.slice('q='.length);
  if (after === undefined) return { value };
  const cursor = after.slice('after='.length);
  if (!CURSOR.test(cursor)) fail('invalid', 'a cursor is made of unreserved characters');
  return { value, after: cursor };
}

/**
 * Read the query string of a request to `/query` or `/count`, without the
 * `?`, exactly as it arrived. Throws `invalid:` unless it is in the one form
 * `queryTarget` makes, so that every request for a query has the same URL.
 * Checking the query itself is `checkQuery`'s job.
 */
export function parseQueryString(search: string): { query: unknown; after?: string } {
  const { value: encoded, after } = readSearch(search);
  let query: unknown;
  try {
    query = JSON.parse(decodeURIComponent(encoded));
  } catch {
    fail('invalid', 'q is a percent-encoded JSON query');
  }
  if (percentEncode(canonicalQuery(query)) !== encoded) {
    fail('invalid', 'q must be the query\'s canonical form, percent-encoded as 08 §1 says');
  }
  return after === undefined ? { query } : { query, after };
}

/** An error response. */
export function errorResponse(code: ErrorCode, message?: string, extra: Omit<Failure, 'code' | 'message'> = {}): Response<ErrorBody> {
  return { status: ERROR_STATUS[code], body: { error: { code, ...(message ? { message } : {}), ...extra } } };
}

/** The response to an `AnkhError`, such as `checkQuery` throws for a query it refuses. */
export function errorFrom(err: unknown): Response<ErrorBody> {
  if (err instanceof AnkhError && err.code in ERROR_STATUS) {
    return errorResponse(err.code as ErrorCode, err.message.slice(err.code.length + 2));
  }
  return errorResponse('failed', err instanceof Error ? err.message : undefined);
}

/** The relay's answer to `POST /records` (07 §2). */
export function publishResponse(id: string, r: PutResult): Response<PublishBody | ErrorBody> {
  // A kind that isn't stored: accepted, with no Location, since no query would find it (07 §2).
  if (r.ok && 'stored' in r) return { status: 202, body: { id, ...(r.unindexed ? { unindexed: r.unindexed } : {}) } };
  if (r.ok) {
    const body: PublishBody = { id };
    if (r.duplicate) body.duplicate = true;
    if (r.current) body.current = r.current;
    if (r.unindexed) body.unindexed = r.unindexed;
    return { status: r.duplicate ? 200 : 201, body };
  }
  if (r.code === 'key-missing') return errorResponse('key-missing', r.message, { key: r.key });
  if (r.code === 'challenge-required') return errorResponse('challenge-required', r.message, { challenges: r.challenges });
  if (r.code === 'conflict') return errorResponse('conflict', r.message, { current: r.current });
  return errorResponse(r.code, r.message);
}

/** The media types an `Accept` names with a `q` other than 0, and their `q`. */
function accepted(accept: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const part of accept.split(',')) {
    const [type, ...params] = part.split(';').map((x) => x.trim().toLowerCase());
    const q = params.map((p) => /^q=([\d.]+)$/.exec(p)?.[1]).find((x) => x !== undefined);
    const weight = q === undefined ? 1 : Number(q);
    if (type && weight > 0) out.set(type, weight);
  }
  return out;
}

/**
 * Does a request to a `url` challenge with this `Accept` ask for its status
 * as JSON, not the page (10 §2)? When it names `application/json`, and
 * `text/html` not above it: a browser, naming `text/html` and anything else
 * with a wildcard, gets the page.
 */
export function wantsStatus(accept: string | undefined): boolean {
  if (!accept) return false;
  const types = accepted(accept);
  const json = types.get('application/json');
  return json !== undefined && json >= (types.get('text/html') ?? 0);
}

/**
 * Does a request with this `Accept` ask for its query's answer as a stream
 * (08 §10)? Only when it names `text/event-stream` with a `q` other than 0:
 * wildcards, such as `text/*` and the one that matches anything, and no
 * header at all get JSON, so the client decides, not the relay.
 */
export function wantsStream(accept: string | undefined): boolean {
  if (!accept) return false;
  for (const part of accept.split(',')) {
    const [type, ...params] = part.split(';').map((x) => x.trim().toLowerCase());
    if (type !== 'text/event-stream') continue;
    const q = params.map((p) => /^q=([\d.]+)$/.exec(p)?.[1]).find((x) => x !== undefined);
    if (q === undefined || Number(q) > 0) return true;
  }
  return false;
}
