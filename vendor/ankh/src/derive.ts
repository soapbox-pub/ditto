// 14 §3.5 and §6.3: secrets from an identity's derivation key, for its apps and
// its Nostr key, and the seeds of its own keys (01 §10). Each use has a label of its own, so none can ask for another's.

import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { schnorr } from '@noble/curves/secp256k1.js';
import { KEM_SEED_LENGTH, ROOT_SEED_LENGTH } from './algs.ts';
import { concat, fail, hex, utf8 } from './codec.ts';

const NUL = new Uint8Array(1);
const secret = (ikm: Uint8Array, info: Uint8Array) => hkdf(sha256, ikm, undefined, info, 32);

/** 01 §10: what an identity's keys are made from, each from its one seed: the root, and encryption key `n`. Signing keys aren't. */
export const keySeeds = {
  root: (seed: Uint8Array) => hkdf(sha256, seed, undefined, utf8('ankh/v1/root'), ROOT_SEED_LENGTH),
  encryption: (seed: Uint8Array, n: number) => hkdf(sha256, seed, undefined, utf8(`ankh/v1/encryption/${n}`), KEM_SEED_LENGTH),
};

/** 01 §10: the derivation key of a seed. */
export function derivationKey(seed: Uint8Array): Uint8Array {
  return secret(seed, utf8('ankh/v1/derive'));
}

/** 14 §3.5: `derive`. The transport gives `namespace`, never the client's params; `info` is the client's. */
export function deriveSecret(derivationKey: Uint8Array, namespace: string, info: unknown): Uint8Array {
  if (typeof info !== 'string' || !info.isWellFormed()) return fail('invalid', 'info: must be a string');
  const length = [...info].length;
  if (length < 1 || length > 256) fail('invalid', 'info: must be 1 to 256 characters');
  if (info.includes('\0')) fail('invalid', 'info: must have no NUL');
  return secret(derivationKey, concat(utf8('ankh/v1/derive'), NUL, utf8(namespace), NUL, utf8(info)));
}

/** 14 §6.3: an identity's default Nostr key. Signers never give clients `secretKey`. */
export function nostrKeyPair(derivationKey: Uint8Array): { secretKey: Uint8Array; publicKey: string } {
  const secretKey = secret(derivationKey, utf8('ankh/v1/nostr'));
  return { secretKey, publicKey: hex(schnorr.getPublicKey(secretKey)) };
}
