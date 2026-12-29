// 06 §2: boxes and sealing, and sealed fields (03 §5.20): a signed record, encrypted
// to someone. Which fields are, whom to and by which key is in a kind's
// definition, so nothing here depends on the kind but `createWrap` (kinds/wrap.md).

import { chacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { CIPHERTEXT_TYPE, keySlot, mlkem1024, NOBODY, parseKey, readCiphertext } from './algs.ts';
import { b64u, canonical, concat, fail, utf8 } from './codec.ts';
import { identitiesAt, isSealable, valueAt, WRAP_KIND, type KindLookup, type Type } from './kinds.ts';
import { checkRecord, createNobodyRecord, KindMissing, type AnkhRecord } from './record.ts';

/** 06 §2.1: the fewest bytes a plaintext is padded to. */
const MIN_PADDED = 1024;
const SALT_LENGTH = 24;
const TAG_LENGTH = 16;
const ZERO_NONCE = new Uint8Array(12);
/** 06 §2: the bytes of an ML-KEM-1024 ciphertext. */
const KEM_CIPHERTEXT_LENGTH = 1568;

/** 06 §2: the key that encrypts one message alone. Its cipher is in it, so none is used with two. */
const keyFor = (ikm: Uint8Array, salt: Uint8Array | undefined, context: string) => hkdf(sha256, ikm, salt, concat(utf8(context), new Uint8Array([0]), CIPHERTEXT_TYPE), 32);

/** 06 §2: `encrypt`. The nonce never changes, so `k` MUST be from `keyFor`, for this one message. */
const encrypt = (k: Uint8Array, aad: Uint8Array, m: Uint8Array) => chacha20poly1305(k, ZERO_NONCE, aad).encrypt(m);

/** What `encrypt` was given, or undefined if it doesn't open. */
function decrypt(k: Uint8Array, aad: Uint8Array, bytes: Uint8Array): Uint8Array | undefined {
  if (bytes.length < TAG_LENGTH) return undefined;
  try {
    return Uint8Array.from(chacha20poly1305(k, ZERO_NONCE, aad).decrypt(bytes));
  } catch {
    return undefined;
  }
}

/** A ciphertext without its type, or undefined if it isn't one. Throws `unsupported:` for a type this version doesn't have. */
function untyped(bytes: Uint8Array): Uint8Array | undefined {
  const c = readCiphertext(bytes);
  if (c && !c.alg) fail('unsupported', 'a ciphertext of a type this version doesn\'t support');
  return c?.rest;
}

const BOX_CONTEXT = 'ankh/v1/box';

/** 06 §2: `box`. `salt` is for test vectors only. */
export function box(k: Uint8Array, aad: Uint8Array, m: Uint8Array, salt: Uint8Array = randomBytes(SALT_LENGTH)): Uint8Array {
  return concat(CIPHERTEXT_TYPE, salt, encrypt(keyFor(k, salt, BOX_CONTEXT), aad, m));
}

/** What's in a box, or undefined if it doesn't open. Throws `unsupported:` for a type this version doesn't have. */
export function unbox(k: Uint8Array, aad: Uint8Array, bytes: Uint8Array): Uint8Array | undefined {
  const c = untyped(bytes);
  return c && decrypt(keyFor(k, c.slice(0, SALT_LENGTH), BOX_CONTEXT), aad, c.slice(SALT_LENGTH));
}

/** 06 §2: `seal`, to an encryption key. `random` is ML-KEM's 32 bytes, for test vectors only. */
export function seal(ek: string, context: string, aad: Uint8Array, m: Uint8Array, random?: Uint8Array): Uint8Array {
  return sealShared(ek, context, aad, m, random).bytes;
}

/** `seal`, with ML-KEM's shared secret `ss`, of which a connection makes its session key (kinds/connection-message.md#encryption). */
export function sealShared(ek: string, context: string, aad: Uint8Array, m: Uint8Array, random?: Uint8Array): { bytes: Uint8Array; ss: Uint8Array } {
  const { cipherText, sharedSecret: ss } = mlkem1024.encapsulate(parseKey(ek, 'encryption').publicKey, random);
  return { bytes: concat(CIPHERTEXT_TYPE, cipherText, encrypt(keyFor(ss, undefined, context), aad, m)), ss };
}

/** 06 §2: what was sealed, or undefined if it doesn't open. Throws `unsupported:` for a type this version doesn't have. */
export function unseal(decapsulationKey: Uint8Array, context: string, aad: Uint8Array, bytes: Uint8Array): Uint8Array | undefined {
  return unsealShared(decapsulationKey, context, aad, bytes)?.m;
}

/** `unseal`, with the shared secret that `sealShared` had. */
export function unsealShared(decapsulationKey: Uint8Array, context: string, aad: Uint8Array, bytes: Uint8Array): { m: Uint8Array; ss: Uint8Array } | undefined {
  const c = untyped(bytes);
  if (!c || c.length < KEM_CIPHERTEXT_LENGTH) return undefined;
  // With the wrong key this gives another secret, not an error, and it doesn't open.
  const ss = mlkem1024.decapsulate(c.slice(0, KEM_CIPHERTEXT_LENGTH), decapsulationKey);
  const m = decrypt(keyFor(ss, undefined, context), aad, c.slice(KEM_CIPHERTEXT_LENGTH));
  return m && { m, ss };
}

/** 06 §2.1: a value's canonical form, with spaces to a power of two bytes, at least 1,024. */
export function padded(value: unknown): Uint8Array {
  const m = utf8(canonical(value));
  const out = new Uint8Array(2 ** Math.ceil(Math.log2(Math.max(MIN_PADDED, m.length)))).fill(0x20);
  out.set(m);
  return out;
}

/** The value `padded` was given. Throws `invalid:` if what's left without the spaces isn't canonical JSON. */
export function unpadded(plaintext: Uint8Array, path: string): unknown {
  let end = plaintext.length;
  while (end > 0 && plaintext[end - 1] === 0x20) end--;
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(plaintext.slice(0, end));
    const value: unknown = JSON.parse(text);
    if (canonical(value) === text) return value;
  } catch {
    // Not JSON, or not JSON 05 §1 allows.
  }
  return fail('invalid', `${path}: holds no canonical JSON`);
}

/** What a sealed field is bound to (06 §2.1): it opens only as this field of a record of this kind, to this identity, by this key. */
export interface SealedPlace {
  /** The kind of the record the field is in, not of the one inside. */
  kind: string;
  field: string;
  to: string;
  /** The encryption key it's sealed to, as records name keys (01 §4). */
  key: string;
}

const SEALED_CONTEXT = 'ankh/v1/sealed';
const aadOf = ({ field, key, kind, to }: SealedPlace) => utf8(canonical({ field, key, kind, to }));

/** 06 §2.1: a sealed field's value, holding a signed record. It takes only the reader's public key, so clients do it, not signers. */
export function sealRecord(inner: AnkhRecord, ek: string, place: Omit<SealedPlace, 'key'>, random?: Uint8Array): string {
  return b64u.encode(seal(ek, SEALED_CONTEXT, aadOf({ ...place, key: keySlot(place.to, ek) }), padded(inner), random));
}

/**
 * 06 §2.1: the record in a sealed field, checked but for its signature:
 * whoever uses it validates it as any record (02 §8). `kind` is what the
 * outer record says it is, if anything. Throws `unsupported:` without a
 * definition it takes, and doesn't say which: whoever asked may not know what's
 * inside (14 §3.4).
 */
export function openRecord(decapsulationKey: Uint8Array, place: SealedPlace, value: unknown, lookup: KindLookup, kind?: unknown): AnkhRecord {
  const path = `body.${place.field}`;
  const plaintext = unseal(decapsulationKey, SEALED_CONTEXT, aadOf(place), b64u.decode(value, path));
  if (plaintext === undefined) fail('invalid', `${path}: doesn't open as this field of a record of this kind, to this identity, by this key`);
  const inner = unpadded(plaintext, path);
  let record: AnkhRecord;
  try {
    record = checkRecord(inner, lookup);
  } catch (e) {
    if (e instanceof KindMissing) fail('unsupported', `${path}: no definition of a kind inside`);
    throw e;
  }
  const d = lookup(record.kind)!;
  if (kind !== undefined && kind !== record.kind) fail('invalid', `${path}: holds a record of another kind than the one named`);
  if (record.author === NOBODY || !isSealable(d)) fail('invalid', `${path}: holds a record of a kind that isn't for sealing`);
  if (!identitiesAt(d.readers!, record).includes(place.to)) fail('invalid', `${path}: holds a record whose readers don't include whom it's sealed to`);
  return record;
}

/** What a record holds where a sealed field's type says: whom it's to, their key, and the kind inside, if it says (03 §5.20). */
export function sealedAt(t: Type, e: { body: Record<string, unknown> }): { to: string; key: string; kind?: string } {
  const at = (path: string) => valueAt(path, e) as string;
  return { to: at(t.to!), key: at(t.key!), ...(t.kind === undefined ? {} : { kind: at(t.kind) }) };
}

/** kinds/wrap.md: a wrap of a signed record, to the identity whose current encryption key `ek` is. */
export function createWrap(inner: AnkhRecord, to: string, ek: string, published: string, random?: Uint8Array): AnkhRecord {
  return createNobodyRecord({
    kind: WRAP_KIND,
    published,
    ...(inner.expires === undefined ? {} : { expires: inner.expires }),
    body: { to, kind: inner.kind, key: keySlot(to, ek), ciphertext: sealRecord(inner, ek, { kind: WRAP_KIND, field: 'ciphertext', to }, random) },
  });
}
