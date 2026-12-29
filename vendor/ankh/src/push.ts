// 14: push notifications: what an app registers with a relay, the message a
// push has, and Web Push itself, which carries it: its encryption (RFC 8291)
// and the token that says who sends it (RFC 8292).

import { gcm } from '@noble/ciphers/aes.js';
import { p256 } from '@noble/curves/nist.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { b64u, byteLength, canonical, concat, expectMembers, fail, isObject, parseJson, rawCid, utf8 } from './codec.ts';
import { LIMIT_FLOORS, type RelayLimits } from './info.ts';
import { checkQuery, type Query } from './query.ts';
import type { AnkhRecord } from './record.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** How long a registration lasts unless renewed: the least a relay may give it (12 §1.1). */
export const REGISTRATION_MS = 30 * DAY_MS;
/** How old a record may be and still be pushed (12 §3.1). */
export const PUSH_MAX_AGE_MS = 3 * DAY_MS;
/** How long a push service keeps a push for a device it can't reach, in seconds (12 §3.2). */
export const PUSH_TTL = 259_200;
/** The least pushes a relay sends to one registration before it may hold back (12 §3.1), within `PUSH_WINDOW_MS`. */
export const PUSH_BURST = 30;
export const PUSH_WINDOW_MS = 10 * 60 * 1000;
/** The length of every push's body (12 §3.2). */
export const PUSH_BODY_BYTES = 2_800;
/** What Web Push adds to a message: a header of 86 bytes, a byte that ends it, and a tag of 16. */
const HEADER_BYTES = 86;
const OVERHEAD = HEADER_BYTES + 1 + 16;
/** The longest message that fits (12 §3.3). */
export const PUSH_MESSAGE_BYTES = PUSH_BODY_BYTES - OVERHEAD;
/** The record size a body's header states, which is only an upper bound (RFC 8291 §4). */
const RECORD_SIZE = 4_096;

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
export function registrationId(url: string): string {
  return rawCid(utf8(url));
}

function bytes(x: unknown, length: number, what: string): Uint8Array {
  const b = b64u.decode(x, what);
  if (b.length !== length) fail('invalid', `${what}: must be ${length} bytes`);
  return b;
}

/** Is this a target's URL (12 §2)? `loopback` lets in `http`, for tests on one machine. */
function checkTargetUrl(x: unknown, loopback: boolean): void {
  if (typeof x !== 'string' || x.length > 2_048 || !URL.canParse(x)) fail('invalid', 'target.url: must be a URL of at most 2,048 characters');
  const u = new URL(x);
  if (u.protocol !== 'https:' && !(loopback && u.protocol === 'http:')) fail('invalid', 'target.url: must be https');
  if (u.username !== '' || u.password !== '' || x.includes('#')) fail('invalid', 'target.url: has no user info or fragment');
}

/** Check a target (12 §2). Throws `invalid:`. */
export function checkPushTarget(x: unknown, o: { loopback?: boolean } = {}): PushTarget {
  if (!isObject(x)) fail('invalid', 'target is an object');
  expectMembers(x, ['url', 'p256dh', 'auth', 'vapid'], [], 'target');
  checkTargetUrl(x.url, o.loopback ?? false);
  const point = bytes(x.p256dh, 65, 'target.p256dh');
  if (point[0] !== 4 || !p256.utils.isValidPublicKey(point, false)) fail('invalid', 'target.p256dh: not an uncompressed P-256 point');
  bytes(x.auth, 16, 'target.auth');
  if (!p256.utils.isValidSecretKey(bytes(x.vapid, 32, 'target.vapid'))) fail('invalid', 'target.vapid: not a P-256 private key');
  return x as unknown as PushTarget;
}

/** Check what an app registers (12 §1.1), its queries too. Throws `invalid:`, or `too-large:` or `unsupported:` over a limit. */
export function checkRegistration(x: unknown, limits: RelayLimits = LIMIT_FLOORS, o: { loopback?: boolean } = {}): PushRegistration {
  if (!isObject(x)) fail('invalid', 'a registration is an object');
  expectMembers(x, ['name', 'target', 'queries'], [], 'registration');
  if (typeof x.name !== 'string' || !x.name.isWellFormed() || x.name === '' || [...x.name].length > 100) fail('invalid', 'name: must be 1 to 100 characters');
  checkPushTarget(x.target, o);
  if (!isObject(x.queries) || Object.keys(x.queries).length === 0) fail('invalid', 'queries has at least one query, by name');
  if (byteLength(x) > limits.maxPushBytes) fail('too-large', `registrations are at most ${limits.maxPushBytes} bytes`);
  if (Object.keys(x.queries).length > limits.maxPushQueries) fail('unsupported', `more than ${limits.maxPushQueries} queries`);
  for (const [name, q] of Object.entries(x.queries)) {
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(name)) fail('invalid', `queries: ${JSON.stringify(name)} isn't a name`);
    if (!isObject(q)) fail('invalid', `queries.${name}: a query is an object`);
    expectMembers(q, ['where'], ['accept'], `queries.${name}`);
    checkQuery(q, limits);
  }
  return x as unknown as PushRegistration;
}

/** The message of a push (12 §3.3), its record whole if it fits, and otherwise by id. Without a record, a catch-up. */
export function pushMessage(relay: string, identity: string, queries: string[], record?: AnkhRecord): PushMessage {
  const base = { relay, identity, queries };
  if (record === undefined) return base;
  const whole = { ...base, record };
  return byteLength(whole) <= PUSH_MESSAGE_BYTES ? whole : { ...base, id: record.id };
}

/** The key and nonce of a push's one record (RFC 8291 §3.4). */
function contentKeys(shared: Uint8Array, auth: Uint8Array, salt: Uint8Array, ua: Uint8Array, as: Uint8Array): { key: Uint8Array; nonce: Uint8Array } {
  const ikm = hkdf(sha256, shared, auth, concat(utf8('WebPush: info\0'), ua, as), 32);
  return {
    key: hkdf(sha256, ikm, salt, utf8('Content-Encoding: aes128gcm\0'), 16),
    nonce: hkdf(sha256, ikm, salt, utf8('Content-Encoding: nonce\0'), 12),
  };
}

/** The x coordinate both sides share: ECDH as Web Push has it. */
const ecdh = (secret: Uint8Array, point: Uint8Array) => p256.getSharedSecret(secret, point, true).slice(1);

/**
 * Encrypt some bytes to a target (RFC 8291), padded with zeros so that the
 * result is `length` bytes long, if given. `random` is for tests: real ones
 * MUST leave it out.
 */
export function encryptWebPush(target: Pick<PushTarget, 'p256dh' | 'auth'>, plaintext: Uint8Array, length?: number, random: { secretKey?: Uint8Array; salt?: Uint8Array } = {}): Uint8Array {
  const ua = b64u.decode(target.p256dh);
  const secretKey = random.secretKey ?? p256.utils.randomSecretKey();
  const salt = random.salt ?? randomBytes(16);
  const as = p256.getPublicKey(secretKey, false);
  const padding = (length ?? plaintext.length + OVERHEAD) - plaintext.length - OVERHEAD;
  if (padding < 0) fail('too-large', 'the message is too long for a push');
  const { key, nonce } = contentKeys(ecdh(secretKey, ua), b64u.decode(target.auth), salt, ua, as);
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, RECORD_SIZE);
  // The 2 ends the message, and says that its record is the last.
  return concat(salt, rs, Uint8Array.of(as.length), as, gcm(key, nonce).encrypt(concat(plaintext, Uint8Array.of(2), new Uint8Array(padding))));
}

/** Open what `encryptWebPush` made, as the app that has the private key of `p256dh`. Throws `invalid:` if it doesn't open. */
export function decryptWebPush(own: { secretKey: Uint8Array; auth: Uint8Array }, body: Uint8Array): Uint8Array {
  if (body.length < OVERHEAD || body[20] !== 65) fail('invalid', 'not a Web Push body');
  const as = body.slice(21, HEADER_BYTES);
  let padded: Uint8Array;
  try {
    const { key, nonce } = contentKeys(ecdh(own.secretKey, as), own.auth, body.slice(0, 16), p256.getPublicKey(own.secretKey, false), as);
    padded = gcm(key, nonce).decrypt(body.slice(HEADER_BYTES));
  } catch {
    fail('invalid', 'the push does not open');
  }
  const end = padded.findLastIndex((b) => b !== 0);
  if (padded[end] !== 2) fail('invalid', 'the push is padded wrongly');
  return padded.slice(0, end);
}

/** The body of a push (12 §3.2): a message, encrypted to a target. */
export function encryptPush(target: PushTarget, m: PushMessage, random?: { secretKey?: Uint8Array; salt?: Uint8Array }): Uint8Array {
  return encryptWebPush(target, utf8(canonical(m)), PUSH_BODY_BYTES, random);
}

/** The message in a push, checked for its form, but not its record, which is checked as any other (12 §4). */
export function decryptPush(own: { secretKey: Uint8Array; auth: Uint8Array }, body: Uint8Array): PushMessage {
  const m = parseJson(decryptWebPush(own, body));
  if (!isObject(m) || typeof m.relay !== 'string' || typeof m.identity !== 'string' || !Array.isArray(m.queries) || !m.queries.every((q) => typeof q === 'string')) {
    fail('invalid', 'the push has no message');
  }
  return m as unknown as PushMessage;
}

/** The public key, in base64url, that a push service is given of a target's `vapid` (12 §2). */
export function vapidPublicKey(vapid: string): string {
  return b64u.encode(p256.getPublicKey(b64u.decode(vapid), false));
}

/** A new target for a push service's URL, and what the app keeps to open what comes to it (12 §2). */
export function createPushTarget(url: string): { target: PushTarget; own: { secretKey: Uint8Array; auth: Uint8Array } } {
  const secretKey = p256.utils.randomSecretKey();
  const auth = randomBytes(16);
  return {
    target: { url, p256dh: b64u.encode(p256.getPublicKey(secretKey, false)), auth: b64u.encode(auth), vapid: b64u.encode(p256.utils.randomSecretKey()) },
    own: { secretKey, auth },
  };
}

/** The Authorization header of a push (RFC 8292), good for `lifetime` milliseconds, at most a day. `sub` says how to reach the relay. */
export function vapidHeader(target: Pick<PushTarget, 'url' | 'vapid'>, sub: string, now: number, lifetime = DAY_MS / 2): string {
  const part = (x: unknown) => b64u.encode(utf8(JSON.stringify(x)));
  const signed = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(target.url).origin, exp: Math.floor((now + lifetime) / 1000), sub })}`;
  const sig = p256.sign(utf8(signed), b64u.decode(target.vapid));
  return `vapid t=${signed}.${b64u.encode(sig)}, k=${vapidPublicKey(target.vapid)}`;
}

/**
 * Who a push is from, as a push service checks it (RFC 8292 §4): the public
 * key that signed its token, in base64url, or undefined if the token isn't
 * good for the service at `origin` now.
 */
export function checkVapid(header: string | undefined, origin: string, now: number): string | undefined {
  const m = /^vapid\s+(.*)$/i.exec(header ?? '');
  if (!m) return undefined;
  const params = new Map(m[1]!.split(',').map((p) => p.trim().split(/=(.*)/s) as [string, string]));
  const [k, t] = [params.get('k'), params.get('t')];
  const parts = t?.split('.');
  if (k === undefined || parts?.length !== 3) return undefined;
  try {
    const json = (s: string) => JSON.parse(new TextDecoder().decode(b64u.decode(s))) as Record<string, unknown>;
    const claims = json(parts[1]!);
    const exp = typeof claims.exp === 'number' ? claims.exp * 1000 : NaN;
    if (json(parts[0]!).alg !== 'ES256' || claims.aud !== origin || !(exp > now && exp <= now + DAY_MS)) return undefined;
    // JWTs don't ask for a low s, which noble does unless told otherwise.
    return p256.verify(b64u.decode(parts[2]), utf8(`${parts[0]}.${parts[1]}`), bytes(k, 65, 'k'), { lowS: false }) ? k : undefined;
  } catch {
    return undefined;
  }
}
