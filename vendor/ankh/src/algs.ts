// 05 §4–6: algorithms, keys, and signatures; 01 §1: identities, the DIDs that name root keys.

import { falcon512padded } from '@noble/post-quantum/falcon.js';
import { ml_kem1024 } from '@noble/post-quantum/ml-kem.js';
import { slh_dsa_sha2_128s } from '@noble/post-quantum/slh-dsa.js';
import { base58 } from '@scure/base';
import { b64u, cidBytes, cidOf, concat, fail, H, readVarint, utf8, varint } from './codec.ts';

/**
 * The algorithms, by this implementation's own short names. `falcon512` is
 * Falcon-512 as submitted to NIST's third round (05 §4).
 */
export type SigAlg = 'slh128s' | 'falcon512';
export type KemAlg = 'mlkem1024';
export type FileAlg = 'chacha20poly1305';
export type Alg = SigAlg | KemAlg | FileAlg;
export type Role = 'root' | 'signing' | 'encryption' | 'file';

/** 05 §4: the bytes of each algorithm's keys: public ones, but for a file's, which is secret (06 §3). */
export const KEY_LENGTH: Record<Alg, number> = {
  slh128s: 32,
  falcon512: 897,
  mlkem1024: 1568,
  chacha20poly1305: 32,
};

/** 05 §4: each algorithm's multicodec code. */
export const MULTICODEC: Record<Alg, number> = {
  slh128s: 0x1220, // slhdsa-sha2-128s-pub
  falcon512: 0x1230, // falcon-512-pub
  mlkem1024: 0x120d, // mlkem-1024-pub
  chacha20poly1305: 0xa000, // chacha20-poly1305
};

/** 05 §4: each algorithm's multicodec name, as `accept` names it (08 §7). */
export const MULTICODEC_NAME: Record<Alg, string> = {
  slh128s: 'slhdsa-sha2-128s-pub',
  falcon512: 'falcon-512-pub',
  mlkem1024: 'mlkem-1024-pub',
  chacha20poly1305: 'chacha20-poly1305',
};

/** 05 §5.1: the algorithms whose private keys have a form, with its multicodec code: falcon-512-priv, which isn't registered yet, and mlkem-1024-priv-seed. */
export const PRIVATE_MULTICODEC = { falcon512: 0x132e, mlkem1024: 0x132d } as const;
export type PrivateAlg = keyof typeof PRIVATE_MULTICODEC;

/** The bytes of a root's seed, SK.seed ‖ SK.prf ‖ PK.seed (FIPS 205). */
export const ROOT_SEED_LENGTH = 48;
/** The bytes of an ML-KEM-1024 seed, d ‖ z (FIPS 203). */
export const KEM_SEED_LENGTH = 64;

/** 05 §5.1: the bytes of each private key: Falcon-512's as its specification encodes it, and ML-KEM-1024's seed. */
export const PRIVATE_KEY_LENGTH: Record<PrivateAlg, number> = { falcon512: 1281, mlkem1024: KEM_SEED_LENGTH };

export const ROLES: Record<Role, readonly Alg[]> = {
  root: ['slh128s'],
  signing: ['falcon512'],
  encryption: ['mlkem1024'],
  file: ['chacha20poly1305'],
};

export const CONTEXT = {
  record: 'ankh/v1/record',
} as const;
export type Context = (typeof CONTEXT)[keyof typeof CONTEXT];

export interface TypedKey {
  alg: Alg;
  /** Its bytes: a public key, but for a file's, which is secret (06 §3). */
  publicKey: Uint8Array;
}

const DID_KEY = 'did:key:';

/** 05 §5: the most bytes of public key a well-formed key of a type this version doesn't support holds. */
export const MAX_KEY_BYTES = 4096;

/** 05 §5: the most bytes, code and key, of a well-formed key in base58btc, which did:key gives only classical keys. */
export const MAX_BASE58_KEY_BYTES = 256;

/**
 * A key's multibase, multicodec code and public key, if it is
 * well-formed (05 §5), of a type this version supports or not: `u` and
 * base64url, or `z` and base58btc, the two did:key allows after its prefix, each the one
 * string of its bytes.
 */
function decodeKey(k: unknown): { base: 'u' | 'z'; code: number; publicKey: Uint8Array } | undefined {
  if (typeof k !== 'string') return undefined;
  const base = k[0];
  const value = k.slice(1);
  let bytes: Uint8Array;
  if (base === 'u') {
    // 9 bytes of code and 4,096 of key, which base64url writes in at most 5,474 characters.
    if (value.length > 5_474) return undefined;
    try {
      bytes = b64u.decode(value, 'key');
    } catch {
      return undefined;
    }
  } else if (base === 'z') {
    // 256 bytes, which base58btc writes in at most 350 characters.
    if (value.length > 350 || !/^[1-9A-HJ-NP-Za-km-z]+$/.test(value)) return undefined;
    try {
      bytes = base58.decode(value);
    } catch {
      return undefined;
    }
    if (bytes.length > MAX_BASE58_KEY_BYTES || base58.encode(bytes) !== value) return undefined;
  } else {
    return undefined;
  }
  let code = 0;
  for (let i = 0; i < 9 && i < bytes.length; i++) {
    const b = bytes[i]!;
    code += (b & 0x7f) * 2 ** (7 * i);
    if (b & 0x80) continue;
    // Nine bytes write up to 2^63 - 1, all well-formed; a code past 2^53 is kept
    // only roughly, which can't make it one the table names (05 §5).
    if (b === 0 && i > 0) return undefined;
    const publicKey = bytes.slice(i + 1);
    return publicKey.length >= 1 && publicKey.length <= MAX_KEY_BYTES ? { base, code, publicKey } : undefined;
  }
  return undefined;
}

/** 06 §2: the fewest bytes of a ciphertext this version supports, without its type: a box's salt, a tag, and one byte. */
const MIN_CIPHERTEXT = 24 + 16 + 1;

/** 06 §2: what a ciphertext starts with: its type, the code of its cipher. */
export const CIPHERTEXT_TYPE = varint(MULTICODEC.chacha20poly1305);

/**
 * 06 §2: a ciphertext's type and what follows it, if it is well-formed, of a
 * type this version supports (`alg`) or not: a cipher's code, or one this
 * version doesn't know, and at least a byte.
 */
export function readCiphertext(bytes: Uint8Array): { alg?: FileAlg; rest: Uint8Array } | undefined {
  const type = readVarint(bytes, 0);
  if (!type || type.next >= bytes.length) return undefined;
  const rest = bytes.slice(type.next);
  const alg = algOf(type.n);
  if (alg === undefined) return { rest };
  return alg === 'chacha20poly1305' && rest.length >= MIN_CIPHERTEXT ? { alg, rest } : undefined;
}

/** This version's algorithm for a multicodec code, if it has one. */
function algOf(code: number): Alg | undefined {
  return (Object.keys(MULTICODEC) as Alg[]).find((a) => MULTICODEC[a] === code);
}

/** The algorithm that a code is of a private key of, if it's one of those in 05 §5.1. */
function privateAlgOf(code: number): PrivateAlg | undefined {
  return (Object.keys(PRIVATE_MULTICODEC) as PrivateAlg[]).find((a) => PRIVATE_MULTICODEC[a] === code);
}

/**
 * 05 §5: parse a key written as `u<base64url(varint(code) ‖ key)>`,
 * checking its code, its length, that it is in its one canonical form and,
 * if given, its role. Throws `unsupported:` for a well-formed key of a type
 * this version doesn't have (05 §4), which a later version may add, and
 * `invalid:` for anything else.
 */
export function parseKey(k: unknown, role?: Role): TypedKey {
  const d = decodeKey(k);
  if (typeof k !== 'string' || !d) fail('invalid', 'a key must be in its one form (u…, and no did:key:, which only identities have)');
  if (privateAlgOf(d.code)) fail('invalid', 'a private key, where another goes');
  const alg = algOf(d.code);
  if (!alg) fail('unsupported', `a key of a type this version doesn't support, in ${k.slice(0, 16)}…`);
  if (d.base !== 'u') fail('invalid', `a ${alg} key is written in base64url (u…)`);
  if (role && !ROLES[role].includes(alg)) fail('invalid', `${alg} is not allowed for ${role} keys`);
  if (d.publicKey.length !== KEY_LENGTH[alg]) fail('invalid', `${alg} key must be ${KEY_LENGTH[alg]} bytes`);
  return { alg, publicKey: d.publicKey };
}

/**
 * 05 §5: is this a well-formed key: one of a type in 05 §4, in its
 * role if one is given, or of a type this version doesn't support? A private
 * key (05 §5.1) never is.
 */
export function isWellFormedKey(k: unknown, role?: Role): k is string {
  const d = decodeKey(k);
  if (!d || privateAlgOf(d.code)) return false;
  const alg = algOf(d.code);
  if (alg === undefined) return true;
  return d.base === 'u' && d.publicKey.length === KEY_LENGTH[alg] && (role === undefined || ROLES[role].includes(alg));
}

/**
 * A key's type as its multicodec name (05 §4), as `accept` names it in `alg`
 * and `root` (08 §7); undefined for a type this version
 * doesn't support, whose name it doesn't know, or a value that isn't a key.
 */
export function keyTypeName(k: string): string | undefined {
  const d = decodeKey(k);
  const alg = d && algOf(d.code);
  return alg && d.base === 'u' && d.publicKey.length === KEY_LENGTH[alg] ? MULTICODEC_NAME[alg] : undefined;
}

/**
 * 01 §1: a well-formed identity, a DID as DID Core writes one, of at most
 * 256 characters: a method of lowercase letters and digits, and a
 * method-specific id of letters, digits, `.`, `-`, `_` and percent-escapes,
 * in segments separated by `:`, the last not empty.
 */
const DID = /^did:[a-z0-9]+:(?:[A-Za-z0-9._-]|%[0-9A-Fa-f]{2})*(?::(?:[A-Za-z0-9._-]|%[0-9A-Fa-f]{2})*)*$/;

/** 01 §1: is this a well-formed identity, supported or not? A did:key is `did:key:` and a well-formed key, of any type. */
export function isWellFormedIdentity(x: unknown): x is string {
  if (typeof x !== 'string' || x.length > 256 || !DID.test(x) || x.endsWith(':')) return false;
  return didMethod(x) !== 'key' || isWellFormedKey(x.slice(DID_KEY.length));
}

/** 01 §1: the DID method of an identity, as `accept` names it (08 §7): `key` for a did:key. */
export function didMethod(identity: string): string | undefined {
  return /^did:([a-z0-9]+):/.exec(identity)?.[1];
}

/** 05 §5: a key as the string a field of type `key` holds. */
export function formatKey(alg: Alg, publicKey: Uint8Array): string {
  return 'u' + b64u.encode(concat(varint(MULTICODEC[alg]), publicKey));
}

/** 05 §5.1: a private key as a string: a Falcon-512 one, or the seed of an ML-KEM-1024 one. */
export function formatPrivateKey(alg: PrivateAlg, privateKey: Uint8Array): string {
  if (privateKey.length !== PRIVATE_KEY_LENGTH[alg]) fail('invalid', `a private ${alg} key must be ${PRIVATE_KEY_LENGTH[alg]} bytes`);
  return 'u' + b64u.encode(concat(varint(PRIVATE_MULTICODEC[alg]), privateKey));
}

/** 05 §5.1: the private key that a string is. What it throws says nothing of the key. */
export function parsePrivateKey(k: unknown): { alg: PrivateAlg; privateKey: Uint8Array } {
  const d = decodeKey(k);
  const alg = d && privateAlgOf(d.code);
  if (!alg || d.base !== 'u') fail('invalid', 'a private key must be one of those in 05 §5.1, in base64url (u…)');
  const privateKey = d.publicKey;
  if (privateKey.length !== PRIVATE_KEY_LENGTH[alg] || (alg === 'falcon512' && privateKey[0] !== 0x59)) fail('invalid', `a private ${alg} key that isn't whole, or isn't one`);
  return { alg, privateKey };
}

/** Whether this is a well-formed key of a type that this version doesn't know, so it can't say whether it's private. */
export function isUnknownKey(k: unknown): boolean {
  const d = decodeKey(k);
  return d !== undefined && algOf(d.code) === undefined && privateAlgOf(d.code) === undefined;
}

/** 01 §1: is this an identity this version supports, the did:key of an slh128s root key? */
export function isIdentity(x: unknown): x is string {
  if (typeof x !== 'string' || !x.startsWith(DID_KEY)) return false;
  try {
    parseKey(x.slice(DID_KEY.length), 'root');
    return true;
  } catch {
    return false;
  }
}

/**
 * 01 §1.1: nobody, the author of the records of kinds with `key` `null`,
 * whose key and sig are null (02 §6).
 */
export const NOBODY = 'did:null:null';

/**
 * 01 §1: the root key an identity names, as keys are written (05 §5). This draft
 * defines only did:key identities, each `did:key:` and its root; undefined for
 * anything else.
 */
export function rootOf(identity: string): string | undefined {
  return isIdentity(identity) ? identity.slice(DID_KEY.length) : undefined;
}

/**
 * 01 §4: how records name `author`'s key `k`: D({"author": author, "body":
 * {"publicKey": k}}), or with limits, D({"author": author, "body": {"allow":
 * allow, "publicKey": k}}). It is the slot of the key record that issues a
 * signing key, and of an encryption key's record (06 §1).
 */
export function keySlot(author: string, k: string, allow?: object): string {
  return cidOf({ author, body: allow === undefined ? { publicKey: k } : { allow, publicKey: k } });
}

/** 05 §6: what Falcon signs, since it has no context parameter: context ‖ 0x00 ‖ CID. */
function falconMessage(cid: string, context: Context): Uint8Array {
  return concat(utf8(context), new Uint8Array([0]), cidBytes(cid));
}

function verifyBytes(alg: SigAlg, publicKey: Uint8Array, sig: unknown, cid: string, context: Context): boolean {
  let sigBytes: Uint8Array;
  try {
    sigBytes = b64u.decode(sig, 'signature');
  } catch {
    return false;
  }
  try {
    if (alg === 'slh128s') return slh_dsa_sha2_128s.verify(sigBytes, cidBytes(cid), publicKey, { context: utf8(context) });
    return falcon512padded.verify(sigBytes, falconMessage(cid, context), publicKey);
  } catch {
    return false;
  }
}

/** Verify a signature by a typed signing key. */
export function verify(key: string, sig: unknown, cid: string, context: Context): boolean {
  const { alg, publicKey } = parseKey(key);
  if (alg !== 'slh128s' && alg !== 'falcon512') fail('invalid', `${alg} keys cannot sign`);
  return verifyBytes(alg, publicKey, sig, cid, context);
}

/** The last root signatures that were good, by what they sign: a key record is checked with every record its key signed, and takes most of that time. */
const good = new Map<string, string>();
const MOST_GOOD = 1_000;

/** Verify a signature by a root key, as `rootOf` gives it (01 §1). */
export function verifyRoot(root: string, sig: unknown, cid: string, context: Context): boolean {
  const signed = `${root} ${context} ${cid}`;
  if (typeof sig === 'string' && good.get(signed) === sig) return true;
  let publicKey: Uint8Array;
  try {
    publicKey = parseKey(root, 'root').publicKey;
  } catch {
    return false;
  }
  if (!verifyBytes('slh128s', publicKey, sig, cid, context)) return false;
  if (good.size >= MOST_GOOD) good.delete(good.keys().next().value!);
  good.set(signed, sig as string);
  return true;
}

/** A key that can sign. `deterministic` is for test vectors only; real signers use fresh randomness. */
export interface Signer {
  /** The public key, as `publicKey` fields hold it (05 §5). */
  readonly key: string;
  /** The filter its key record limits it to, if any (01 §4.1). */
  readonly allow?: object;
  sign(cid: string, context: Context): string;
}

/** A root key, and the did:key identity it is the root of: `did:key:` and `key`. */
export interface RootSigner extends Signer {
  readonly identity: string;
}

/**
 * A new Falcon-512 private key, as its specification encodes it (05 §5). The seed
 * is for tests alone: other implementations make another key from it (01 §10).
 */
export const createSigningKey = (seed?: Uint8Array): Uint8Array => falcon512padded.keygen(seed).secretKey;

// What comes before the 64 bytes of an SLH-DSA-SHA2-128s private key in PKCS #8.
const SLH_PKCS8 = Uint8Array.of(0x30, 0x52, 2, 1, 0, 0x30, 0x0b, 6, 9, 0x60, 0x86, 0x48, 1, 0x65, 3, 4, 3, 0x14, 4, 0x40);

/** Signs as a root by Node's own crypto, several times as fast as JavaScript. Undefined where it can't: in a browser, or an older Node. */
function signNatively(message: Uint8Array, secretKey: Uint8Array, context: Uint8Array): Uint8Array | undefined {
  const crypto = globalThis.process?.getBuiltinModule?.('node:crypto');
  if (!crypto) return undefined;
  try {
    const key = crypto.createPrivateKey({ key: Buffer.from(concat(SLH_PKCS8, secretKey)), format: 'der', type: 'pkcs8' });
    const sig = new Uint8Array(crypto.sign(null, message, { key, context }));
    // One that ignored the context would sign something else.
    return slh_dsa_sha2_128s.verify(sig, message, secretKey.subarray(32), { context }) ? sig : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Make a signer from its secret: a root's FIPS 205 key generation seed, or a
 * Falcon-512 private key. Without one, it's a new key's. With `deterministic`,
 * SLH-DSA uses its deterministic variant and Falcon draws its nonce and sampler
 * seed from SHA-256(message ‖ secret key ‖ ASCII counter) blocks, the counter
 * counting from 0 across blocks and calls; never do that outside tests.
 */
export function signer(alg: 'slh128s', secret?: Uint8Array, opts?: { deterministic?: boolean }): RootSigner;
export function signer(alg: SigAlg, secret?: Uint8Array, opts?: { deterministic?: boolean }): Signer;
export function signer(alg: SigAlg, secret?: Uint8Array, opts: { deterministic?: boolean } = {}): Signer | RootSigner {
  if (alg === 'slh128s') {
    const { publicKey, secretKey } = slh_dsa_sha2_128s.keygen(secret);
    const key = formatKey(alg, publicKey);
    return {
      key,
      identity: DID_KEY + key,
      sign(cid, context) {
        const [message, ctx] = [cidBytes(cid), utf8(context)];
        if (opts.deterministic) return b64u.encode(slh_dsa_sha2_128s.sign(message, secretKey, { context: ctx, extraEntropy: false }));
        return b64u.encode(signNatively(message, secretKey, ctx) ?? slh_dsa_sha2_128s.sign(message, secretKey, { context: ctx }));
      },
    };
  }
  const secretKey = secret ?? createSigningKey();
  const key = formatKey(alg, falcon512padded.getPublicKey(secretKey));
  return {
    key,
    sign(cid, context) {
      const msg = falconMessage(cid, context);
      if (!opts.deterministic) return b64u.encode(falcon512padded.sign(msg, secretKey));
      let counter = 0;
      const random = (n = 0) => {
        const out: Uint8Array[] = [];
        for (let have = 0; have < n; have += 32) out.push(H(concat(msg, secretKey, utf8(String(counter++)))));
        return concat(...out).slice(0, n);
      };
      // noble's Falcon takes a `random` hook for reproducing vectors; its exported type doesn't list it.
      const withRandom = { random } as unknown as Parameters<typeof falcon512padded.sign>[2];
      return b64u.encode(falcon512padded.sign(msg, secretKey, withRandom));
    },
  };
}

export interface KemKeyPair {
  readonly key: string;
  /** The decapsulation key, expanded as FIPS 203 has it: 3,168 bytes. */
  readonly secretKey: Uint8Array;
}

/** An ML-KEM-1024 key pair (05 §4), from its 64-byte seed, d ‖ z, if given. */
export function kemKeyPair(seed?: Uint8Array): KemKeyPair {
  const { publicKey, secretKey } = mlkem1024.keygen(seed);
  const key = formatKey('mlkem1024', publicKey);
  return { key, secretKey };
}

/** ML-KEM-1024 (05 §4). */
export const mlkem1024 = ml_kem1024;
