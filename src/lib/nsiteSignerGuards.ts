import { wordlist as BIP39_ENGLISH } from '@scure/bip39/wordlists/english';

import { MONERO_RECORD_D_SUFFIX } from '@/lib/monero/record';
import { EncryptedSettingsSchema } from '@/lib/schemas';

/**
 * Normalise a pubkey passed to the nsite signer to lowercase hex, or return
 * null if it isn't 64 hex characters.
 *
 * Only hex is accepted: whether a decrypt is a self-decrypt (gated per record)
 * or a message with someone else (one grant per method) is decided by
 * comparing this to the user's pubkey, so an npub or any other spelling of the
 * user's own key, which some signers accept, must not slip past as a peer.
 */
export function normalizeHexPubkey(value: unknown): string | null {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/i.test(value)) return null;
  return value.toLowerCase();
}

/** Keys only Ditto's Monero wallet backup holds. */
const WALLET_KEYS = ['seed', 'cachePassword'];

/** Keys of Ditto's encrypted settings. */
const SETTINGS_KEYS = Object.keys(EncryptedSettingsSchema.shape);

/** Whether `text` has `"key":` for `key`, as JSON writes it. */
function hasJsonKey(text: string, key: string): boolean {
  return new RegExp(`"${key}"\\s*:`).test(text);
}

const BIP39_WORDS = new Set(BIP39_ENGLISH);

/** Word counts of BIP-39 mnemonics. */
const BIP39_LENGTHS = new Set([12, 15, 18, 21, 24]);

/**
 * Whether `text` is nothing but a seed phrase: a BIP-39 English mnemonic, or
 * 25 lowercase words as a Monero mnemonic has (its wordlist isn't bundled).
 */
export function looksLikeMnemonic(text: string): boolean {
  const words = text.trim().toLowerCase().split(/\s+/);
  if (BIP39_LENGTHS.has(words.length) && words.every((w) => BIP39_WORDS.has(w))) return true;
  return words.length === 25 && words.every((w) => /^[a-z]{3,12}$/.test(w));
}

/**
 * Which of Ditto's sensitive records decrypted content looks like, if any.
 * Matches raw text rather than parsed JSON: changing a NIP-04 IV garbles the
 * first block of plaintext, so it may not parse, but the rest still leaks. A
 * bare seed phrase counts as the wallet.
 */
export function sensitivePlaintextType(plaintext: string): 'wallet' | 'settings' | null {
  if (WALLET_KEYS.some((key) => hasJsonKey(plaintext, key))) return 'wallet';
  if (looksLikeMnemonic(plaintext)) return 'wallet';
  // Two keys, so another app's data with a common one like "theme" isn't
  // mistaken for Ditto's settings, and a garbled first key doesn't hide them.
  if (SETTINGS_KEYS.filter((key) => hasJsonKey(plaintext, key)).length >= 2) return 'settings';
  return null;
}

/** The d tag of the record a sensitive plaintext type stands for. */
export function sensitiveRecordDTag(appId: string, type: 'wallet' | 'settings'): string {
  return `${appId}/${type === 'wallet' ? MONERO_RECORD_D_SUFFIX : 'metadata'}`;
}
