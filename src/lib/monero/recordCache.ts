/**
 * The decrypted Monero wallet record, kept on this device so it's only
 * decrypted again when the event holding it changes.
 *
 * The background sync needs the record on every page load. For an extension,
 * bunker or signer-app login each decryption is a request to the signer, and
 * signers rightly ask the user before handing over a seed, so without this
 * everyone with a wallet was asked every time Ditto opened.
 *
 * What's stored is the seed, so it's never written in the clear: it's
 * AES-GCM encrypted with a key IndexedDB holds as a non-extractable
 * `CryptoKey`. That keeps the seed out of plain sight in the browser's files
 * and storage inspectors. It does not keep it from code running as Ditto,
 * which can use the key, just as it can read the record from memory once it's
 * decrypted.
 *
 * Entries are bound to the account and event id, and are cleared on logout and
 * when the wallet is deleted. Every function degrades to a no-op without
 * IndexedDB or WebCrypto; the cost is asking the signer again.
 *
 * This is its own database, not a store in `./cache.ts`'s: adding one there
 * takes a version upgrade, which waits for every tab still running an older
 * Ditto to close.
 */
import { openDB, type IDBPDatabase } from 'idb';

import { parseMoneroRecord, type MoneroWalletRecord } from './record';

const DB_NAME = 'ditto-monero-record';
const STORE = 'records';

interface CachedRecord {
  eventId: string;
  key: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}

let dbPromise: Promise<IDBPDatabase | null> | null = null;

function openRecordDb(): Promise<IDBPDatabase | null> {
  dbPromise ??= openDB(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore(STORE);
    },
  }).catch(() => null);
  return dbPromise;
}

/** Authenticated with the ciphertext, so an entry can't stand in for another. */
function binding(pubkey: string, eventId: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new TextEncoder().encode([pubkey, eventId].join(':')));
}

/** How many times each account's record was cleared. */
const clears = new Map<string, number>();

/**
 * Take this before starting the work that ends in {@link saveCachedRecord}. A
 * signer can answer long after it was asked, and a save must not bring back a
 * record that was cleared (a logout, a deleted wallet) in the meantime.
 */
export function recordCacheTicket(pubkey: string): number {
  return clears.get(pubkey) ?? 0;
}

/** The record decrypted from `eventId`, if this device has it. */
export async function loadCachedRecord(pubkey: string, eventId: string): Promise<MoneroWalletRecord | null> {
  const db = await openRecordDb();
  if (!db) return null;
  try {
    const entry = (await db.get(STORE, pubkey)) as CachedRecord | undefined;
    if (entry?.eventId !== eventId) return null;
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: entry.iv, additionalData: binding(pubkey, eventId) },
      entry.key,
      entry.data,
    );
    return parseMoneroRecord(JSON.parse(new TextDecoder().decode(plaintext)));
  } catch {
    return null;
  }
}

/** Keep the record decrypted from `eventId`, replacing the account's last one. */
export async function saveCachedRecord(
  pubkey: string,
  eventId: string,
  record: MoneroWalletRecord,
  ticket: number,
): Promise<void> {
  const db = await openRecordDb();
  if (!db) return;
  try {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: binding(pubkey, eventId) },
      key,
      new TextEncoder().encode(JSON.stringify(record)),
    );
    // Checked with nothing awaited before the write, so a clear either is seen
    // here or deletes what's written.
    if (recordCacheTicket(pubkey) !== ticket) return;
    await db.put(STORE, { eventId, key, iv, data } satisfies CachedRecord, pubkey);
  } catch (error) {
    console.warn('Failed to cache the Monero wallet record:', error);
  }
}

/** Forget an account's decrypted record. */
export async function clearCachedRecord(pubkey: string): Promise<void> {
  clears.set(pubkey, recordCacheTicket(pubkey) + 1);
  const db = await openRecordDb();
  if (!db) return;
  try {
    await db.delete(STORE, pubkey);
  } catch (error) {
    console.warn('Failed to clear the cached Monero wallet record:', error);
  }
}
