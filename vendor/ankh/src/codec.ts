// 05 Encoding: canonical JSON, CIDs, base32, base64url and percent-encoding.

import canonicalize from 'canonicalize';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { base32nopad, base64urlnopad } from '@scure/base';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** A protocol rule was broken. `code` matches the relay message prefixes where one fits. */
export class AnkhError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(`${code}: ${message}`);
    this.code = code;
  }
}

export function fail(code: string, message: string): never {
  throw new AnkhError(code, message);
}

function checkJson(x: unknown, path: string): void {
  if (x === null || typeof x === 'boolean' || typeof x === 'string') {
    if (typeof x === 'string' && !x.isWellFormed()) fail('invalid', `${path}: lone surrogate`);
    return;
  }
  if (typeof x === 'number') {
    if (!Number.isSafeInteger(x) || x < 0) fail('invalid', `${path}: numbers must be integers from 0 to 2^53-1`);
    return;
  }
  if (Array.isArray(x)) {
    x.forEach((v, i) => checkJson(v, `${path}[${i}]`));
    return;
  }
  if (typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) {
    for (const [k, v] of Object.entries(x)) {
      if (!k.isWellFormed()) fail('invalid', `${path}: lone surrogate in a member's name`);
      checkJson(v, `${path}.${k}`);
    }
    return;
  }
  fail('invalid', `${path}: not JSON`);
}

/** `checkJson` for a query, whose `sort` may also have `-1`, the one negative number (05 §1). */
function checkQueryJson(x: unknown, path: string): void {
  if (!isObject(x) || !isObject(x.sort)) return checkJson(x, path);
  const { sort, ...rest } = x;
  checkJson(rest, path);
  // Its names are checked as any others are.
  checkJson(Object.fromEntries(Object.entries(sort).map(([k, dir]) => [k, dir === -1 ? 1 : dir])), `${path}.sort`);
}

/** C(x): the RFC 8785 canonical form, after checking Ankh's JSON rules. */
export function canonical(x: unknown): string {
  return canonicalAfter(checkJson, x);
}

/** C(x) of a query. */
export function canonicalQuery(x: unknown): string {
  return canonicalAfter(checkQueryJson, x);
}

function canonicalAfter(check: typeof checkJson, x: unknown): string {
  check(x, '$');
  const s = canonicalize(x);
  if (s === undefined) fail('invalid', 'cannot canonicalize');
  return s;
}

/**
 * JSON as 05 §1 allows it. Unlike `JSON.parse`, it refuses a member given
 * twice, which parsers read differently, and bytes that aren't UTF-8.
 */
export function parseJson(input: string | Uint8Array): unknown {
  return parseChecked(checkJson, input);
}

/** `parseJson` for a query. */
export function parseQueryJson(input: string | Uint8Array): unknown {
  return parseChecked(checkQueryJson, input);
}

function parseChecked(check: typeof checkJson, input: string | Uint8Array): unknown {
  let text: string;
  let x: unknown;
  try {
    text = typeof input === 'string' ? input : new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(input);
    x = JSON.parse(text);
  } catch {
    fail('invalid', 'not JSON');
  }
  check(x, '$');
  if (countColons(text) !== countMembers(x)) fail('invalid', 'a member is given twice');
  return x;
}

/** How many members valid JSON gives: it has a colon for each, outside its strings. */
function countColons(text: string): number {
  let n = 0;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') inString = !inString;
    else if (inString) i += c === '\\' ? 1 : 0;
    else if (c === ':') n++;
  }
  return n;
}

function countMembers(x: unknown): number {
  if (typeof x !== 'object' || x === null) return 0;
  const values = Object.values(x);
  let n = Array.isArray(x) ? 0 : values.length;
  for (const v of values) n += countMembers(v);
  return n;
}

export function H(bytes: Uint8Array): Uint8Array {
  return sha256(bytes);
}

export function hex(bytes: Uint8Array): string {
  return bytesToHex(bytes);
}

/**
 * 05 §2: a CID is a CIDv1 in lowercase base32 with the multibase prefix `b`:
 * `b` ‖ base32(0x01 ‖ varint(codec) ‖ multihash), of the `raw` codec
 * (0x55), whatever the bytes are, canonical JSON or not: the CID IPFS's own
 * tools give the same bytes, as they write it. SHA-256 (`sha2-256`, 0x12, 32
 * bytes) is the only hash function this version supports, so every CID it
 * supports is 59 characters and starts `bafkrei`.
 */
const PREFIX = new Uint8Array([0x01, 0x55, 0x12, 0x20]);
const LENGTH = 59;
const BASE32 = /^b[a-z2-7]+$/;

/** RFC 4648 base32 in lowercase without padding, strict: the one string of its bytes. */
export const b32 = {
  encode(bytes: Uint8Array): string {
    return base32nopad.encode(bytes).toLowerCase();
  },
  decode(s: unknown, what = 'value'): Uint8Array {
    if (typeof s !== 'string' || !/^[a-z2-7]*$/.test(s)) fail('invalid', `${what}: not lowercase base32`);
    let bytes: Uint8Array;
    try {
      bytes = base32nopad.decode(s.toUpperCase());
    } catch {
      fail('invalid', `${what}: not base32`);
    }
    if (b32.encode(bytes) !== s) fail('invalid', `${what}: non-canonical base32`);
    return bytes;
  },
};

/** The bytes a `b` string writes, or undefined if it isn't the one base32 string of them. */
function base32Bytes(x: string): Uint8Array | undefined {
  try {
    return b32.decode(x.slice(1));
  } catch {
    return undefined;
  }
}

/** A CID's hash, or undefined if it isn't a CID this version supports (05 §2). */
function parseCid(x: unknown): Uint8Array | undefined {
  if (typeof x !== 'string' || x.length !== LENGTH || !BASE32.test(x)) return undefined;
  const bytes = base32Bytes(x);
  if (!bytes || bytes.length !== PREFIX.length + 32 || !PREFIX.every((b, i) => bytes[i] === b)) return undefined;
  return bytes.subarray(PREFIX.length);
}

/** Is this a CID this version supports (05 §2): `raw`, of SHA-256? */
export function isCid(x: unknown): x is string {
  return parseCid(x) !== undefined;
}

/** The multicodec names of the codecs and hash functions 05 §2 names, and each function's full length. */
const CODEC_NAMES: ReadonlyMap<number, string> = new Map([
  [0x55, 'raw'],
  [0x0200, 'json'],
]);
const HASH_NAMES: ReadonlyMap<number, { name: string; length: number }> = new Map([
  [0x12, { name: 'sha2-256', length: 32 }],
  [0x16, { name: 'sha3-256', length: 32 }],
]);

/** The types of CID this version supports (05 §2), as a query's `accept` names them (08 §7). */
export const CID_TYPES: readonly string[] = ['raw/sha2-256'];

/** Read an unsigned varint at `at`: the shortest that writes its number, at most 9 bytes (05 §2). */
export function readVarint(bytes: Uint8Array, at: number): { n: number; next: number } | undefined {
  let n = 0;
  for (let i = 0; i < 9 && at + i < bytes.length; i++) {
    const b = bytes[at + i]!;
    n += (b & 0x7f) * 2 ** (7 * i);
    if (b & 0x80) continue;
    // A last byte of 0 after others is a longer varint than the number needs.
    if (b === 0 && i > 0) return undefined;
    // Nine bytes write up to 2^63 - 1, all well-formed. A number past 2^53 is
    // kept only roughly, which can't make it any code a table names, nor a
    // length from 1 to 64.
    return { n, next: at + i + 1 };
  }
  return undefined;
}

/**
 * 05 §2: a well-formed CID's codec, hash function and length, or undefined if
 * it isn't one: `b` and base32 of CIDv1, a codec, a hash function and a
 * length of 1 to 64, each the shortest varint, then exactly that many bytes
 * of hash. Later versions may add codecs and functions, so this reads any.
 */
export function parseWellFormedCid(x: unknown): { codec: number; hash: number; length: number } | undefined {
  // 1 + 9 + 9 + 1 + 64 bytes at most, which base32 writes in at most 135 characters.
  if (typeof x !== 'string' || x.length > 136 || !BASE32.test(x)) return undefined;
  const bytes = base32Bytes(x);
  if (!bytes || bytes[0] !== 0x01) return undefined;
  const codec = readVarint(bytes, 1);
  const fn = codec && readVarint(bytes, codec.next);
  const length = fn && readVarint(bytes, fn.next);
  if (!codec || !length || length.n < 1 || length.n > 64 || bytes.length !== length.next + length.n) return undefined;
  return { codec: codec.n, hash: fn.n, length: length.n };
}

/** Is this a well-formed CID (05 §2), supported or not? */
export function isWellFormedCid(x: unknown): x is string {
  return parseWellFormedCid(x) !== undefined;
}

/**
 * 05 §2: a well-formed CID's type, as `accept` names it (08
 * §7): its codec's and hash function's multicodec names, `raw/sha2-256`,
 * and `/` and the length after them for a hash shorter than the function
 * gives. Undefined where this implementation doesn't know a name.
 */
export function cidType(d: string): string | undefined {
  const c = parseWellFormedCid(d);
  const codec = c && CODEC_NAMES.get(c.codec);
  const hash = c && HASH_NAMES.get(c.hash);
  if (!c || !codec || !hash || c.length > hash.length) return undefined;
  return `${codec}/${hash.name}` + (c.length < hash.length ? `/${c.length}` : '');
}

/** A well-formed CID's type for a message: its name if it has one, or its codes. */
export function describeCid(d: string): string {
  const c = parseWellFormedCid(d);
  if (!c) return 'not a CID';
  return cidType(d) ?? `codec 0x${c.codec.toString(16)}, hash function 0x${c.hash.toString(16)}, ${c.length} bytes`;
}

/** Write a SHA-256 hash as the CID of what it hashed. */
export function cidFromHash(hash: Uint8Array): string {
  return 'b' + b32.encode(concat(PREFIX, hash));
}

/** The CID of some bytes, such as a definition's canonical form. */
export function rawCid(bytes: Uint8Array): string {
  return cidFromHash(H(bytes));
}

/** The 36 bytes of a CID, which signatures cover. */
export function cidBytes(d: string): Uint8Array {
  const hash = parseCid(d);
  if (hash === undefined) fail('invalid', `not a CID: ${d}`);
  return concat(PREFIX, hash);
}

/** The 32-byte SHA-256 hash in a CID. */
export function cidHash(d: string): Uint8Array {
  const hash = parseCid(d);
  if (hash === undefined) fail('invalid', `not a CID: ${d}`);
  return hash;
}

/** D(x; omit...): the CID of an object's canonical form without some members. */
export function cidOf(obj: Record<string, unknown>, ...omit: string[]): string {
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (!omit.includes(k)) copy[k] = v;
  return rawCid(utf8ToBytes(canonical(copy)));
}

export function utf8(s: string): Uint8Array {
  return utf8ToBytes(s);
}

export const b64u = {
  encode(bytes: Uint8Array): string {
    return base64urlnopad.encode(bytes);
  },
  /** Strict: no padding, base64url alphabet, canonical trailing bits. */
  decode(s: unknown, what = 'value'): Uint8Array {
    if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s)) fail('invalid', `${what}: not base64url`);
    let bytes: Uint8Array;
    try {
      bytes = base64urlnopad.decode(s);
    } catch {
      fail('invalid', `${what}: not base64url`);
    }
    if (base64urlnopad.encode(bytes) !== s) fail('invalid', `${what}: non-canonical base64url`);
    return bytes;
  },
};

/** 05 §5: an unsigned varint (multiformats unsigned-varint, LEB128). */
export function varint(n: number): Uint8Array {
  const out: number[] = [];
  do {
    let b = n & 0x7f;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    out.push(b);
  } while (n > 0);
  return new Uint8Array(out);
}

const UNRESERVED = /^[A-Za-z0-9._~:-]$/;

/**
 * 02 §5.1: percent-encode a slot for an `ankh:` URI. Every UTF-8 byte except
 * `A–Z a–z 0–9 - . _ ~ :` becomes `%XX` with uppercase hex, so each slot has
 * exactly one encoding.
 */
export function encodeSlot(slot: string): string {
  let out = '';
  for (const ch of slot) {
    if (UNRESERVED.test(ch)) out += ch;
    else for (const b of utf8(ch)) out += '%' + b.toString(16).toUpperCase().padStart(2, '0');
  }
  return out;
}

/** The slot an encoded slot stands for, or undefined if it isn't in the one canonical encoding. */
export function decodeSlot(s: string): string | undefined {
  if (!/^(?:[A-Za-z0-9._~:-]|%[0-9A-F]{2})*$/.test(s)) return undefined;
  let slot: string;
  try {
    const bytes = new Uint8Array([...s.matchAll(/%([0-9A-F]{2})|([^%])/g)].map((m) => (m[1] ? parseInt(m[1], 16) : m[2]!.charCodeAt(0))));
    slot = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
  return encodeSlot(slot) === s ? slot : undefined;
}

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// Structural helpers used by the validators.

export function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

export function expectMembers(obj: Record<string, unknown>, required: string[], optional: string[], what: string): void {
  for (const k of required) if (!(k in obj)) fail('invalid', `${what}: missing ${k}`);
  for (const k of Object.keys(obj)) {
    if (!required.includes(k) && !optional.includes(k)) fail('invalid', `${what}: unknown member ${k}`);
  }
}

// 05 §7: timestamps.

const TIMESTAMP = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/;

/** Is this a timestamp in the one profile 05 §7 allows? */
export function isTimestamp(x: unknown): x is string {
  if (typeof x !== 'string' || !TIMESTAMP.test(x)) return false;
  const ms = Date.parse(x);
  // Rejects dates that don't exist and leap seconds, which Date.parse rolls over.
  return Number.isFinite(ms) && new Date(ms).toISOString() === x;
}

export function expectTimestamp(x: unknown, what: string): string {
  if (!isTimestamp(x)) fail('invalid', `${what}: must be a timestamp like 2026-12-11T21:13:20.123Z`);
  return x;
}

/** The timestamp for milliseconds since the epoch (years 0000 to 9999). */
export function timestamp(ms: number): string {
  const s = new Date(ms).toISOString();
  if (!isTimestamp(s)) fail('invalid', `no timestamp for ${ms}`);
  return s;
}

/** Size of an object's canonical form, as a relay's limits measure it (10 §1.1, §1.2). */
export function byteLength(obj: unknown): number {
  return utf8(canonical(obj)).length;
}
