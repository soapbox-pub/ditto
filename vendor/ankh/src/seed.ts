// 01 §10: the seed that an identity is kept as, and its text.

import { b64u, concat, fail, H, utf8 } from './codec.ts';

export const SEED_BYTES = 24;
const CHECK_BYTES = 3;
const SCHEME = 'ankh-secret:';

export const newSeed = (): Uint8Array => crypto.getRandomValues(new Uint8Array(SEED_BYTES));

const checkOf = (seed: Uint8Array) => H(concat(utf8('ankh/v1/seed'), seed)).slice(0, CHECK_BYTES);

/** A seed as text: `ankh-secret:`, and it and its check as 36 characters. */
export function formatSecret(seed: Uint8Array): string {
  if (seed.length !== SEED_BYTES) fail('invalid', `seed: must be ${SEED_BYTES} bytes`);
  return SCHEME + b64u.encode(concat(seed, checkOf(seed)));
}

/** A seed from its text, as someone types or pastes it: with white space, or without `ankh-secret:`. */
export function parseSecret(typed: string): Uint8Array {
  const said = typed.replace(/\s+/g, '');
  const text = said.startsWith(SCHEME) ? said : SCHEME + said;
  if (/^[\w-]{36}$/.test(text.slice(SCHEME.length))) {
    const seed = b64u.decode(text.slice(SCHEME.length)).slice(0, SEED_BYTES);
    if (formatSecret(seed) === text) return seed;
  }
  return fail('invalid', 'secret: must be ankh-secret: and 36 characters whose check agrees');
}
