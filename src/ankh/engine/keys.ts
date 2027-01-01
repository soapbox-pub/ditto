// The key records that others' records are checked against. Each is fetched and
// checked once, and kept without its signature, which is most of its 12 KB and
// needs no checking again.

import { currentOf } from '@ankh-protocol/ankh/backend';
import { keyRecordIsValid, type KeyState } from '@ankh-protocol/ankh/keys';
import { SIGNING_KEY_DEFINITION, SIGNING_KEY_KIND } from '@ankh-protocol/ankh/kinds';
import { allowOf, issuedKey, revocationOf, sinceOf, untilOf, type AnkhRecord } from '@ankh-protocol/ankh/record';

/** How long a key record is used before asking again whether it was revoked. */
const FRESH_MS = 6 * 60 * 60 * 1000;
/** Key records to ask for at once: an answer of these is about half a megabyte. */
const BATCH = 40;
/** How long a relay that didn't have a key record isn't asked for it again. */
const MISSED_MS = 60 * 1000;
const MAX_MISSED = 5_000;

/** A key record whose signature was checked, and isn't kept. */
type CheckedKey = Omit<AnkhRecord, 'sig' | 'work'>;

interface Kept {
  /** `<author> <slot>` */
  id: string;
  /** Those that older versions of Ditto kept have their signature still, until they're next asked for. */
  record: CheckedKey;
  checked: number;
}

type Ask = (relay: string, where: { kind: string; slot: { $in: string[] } }) => Promise<AnkhRecord[]>;

const idOf = (author: string, slot: string) => `${author} ${slot}`;

function withoutSignature(record: CheckedKey): CheckedKey {
  const { sig: _sig, work: _work, ...rest } = record as AnkhRecord;
  return rest;
}

/** A tiny store over IndexedDB. Without one, as in some private windows, everything still works. */
class KeyDatabase {
  private readonly db: Promise<IDBDatabase | undefined>;

  constructor() {
    this.db = new Promise((resolve) => {
      try {
        const request = indexedDB.open('ankh-keys', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('keys', { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }

  async get(ids: string[]): Promise<Kept[]> {
    const db = await this.db;
    if (!db || ids.length === 0) return [];
    const store = db.transaction('keys').objectStore('keys');
    const found = await Promise.all(ids.map((id) => new Promise<Kept | undefined>((resolve) => {
      const request = store.get(id);
      request.onsuccess = () => resolve(request.result as Kept | undefined);
      request.onerror = () => resolve(undefined);
    })));
    return found.filter((kept) => kept !== undefined);
  }

  async put(kept: Kept): Promise<void> {
    const db = await this.db;
    try {
      db?.transaction('keys', 'readwrite').objectStore('keys').put(kept);
    } catch {
      // Out of room, or closing: it's only a cache.
    }
  }
}

export class KeyRing {
  private readonly ask: Ask;
  private readonly kept = new Map<string, Kept>();
  private readonly db = new KeyDatabase();
  /** When a relay last answered without a valid key record, by `<relay> <id>`. */
  private readonly missed = new Map<string, number>();

  constructor(ask: Ask) {
    this.ask = ask;
  }

  /** Takes a key record, if it's valid and no older than the one there. */
  take(record: AnkhRecord): void {
    if (record.kind !== SIGNING_KEY_KIND || record.slot === undefined) return;
    const id = idOf(record.author, record.slot);
    const before = this.kept.get(id)?.record;
    // The same version again needs no checking, and the one kept stays: an id doesn't cover the signature.
    const same = before?.id === record.id;
    if (!same && !keyRecordIsValid(record)) return;
    const current = before && (same || currentOf<CheckedKey>([before, record], SIGNING_KEY_DEFINITION) === before) ? before : record;
    const kept = { id, record: withoutSignature(current), checked: Date.now() };
    this.kept.set(id, kept);
    void this.db.put(kept);
  }

  /** The key record for each of `records` that a relay has it for, asking `relay` for what's missing or old. */
  async load(records: readonly AnkhRecord[], relay: string): Promise<void> {
    const wanted = new Map<string, string>();
    for (const { author, key } of records) if (key !== null) wanted.set(idOf(author, key), key);

    for (const kept of await this.db.get([...wanted.keys()].filter((id) => !this.kept.has(id)))) {
      if (!this.kept.has(kept.id)) this.kept.set(kept.id, kept);
    }

    const now = Date.now();
    const askable = [...wanted].filter(([id]) => (this.missed.get(`${relay} ${id}`) ?? 0) < now - MISSED_MS);
    const lacking = askable.filter(([id]) => !this.kept.has(id));
    const old = askable.filter(([id]) => (this.kept.get(id)?.checked ?? now) < now - FRESH_MS);

    const fetch = async (keys: [id: string, slot: string][]) => {
      const batches = Array.from({ length: Math.ceil(keys.length / BATCH) }, (_, i) => keys.slice(i * BATCH, (i + 1) * BATCH));
      await Promise.all(batches.map(async (batch) => {
        for (const record of await this.ask(relay, { kind: SIGNING_KEY_KIND, slot: { $in: batch.map(([, slot]) => slot) } })) this.take(record);
        // Only for a relay that answered: one that failed to may have them.
        for (const [id] of batch) if ((this.kept.get(id)?.checked ?? 0) < now) this.miss(`${relay} ${id}`);
      }));
    };

    // An old one still checks signatures, so nothing waits for the new one.
    if (old.length > 0) void fetch(old).catch(() => {});
    if (lacking.length > 0) await fetch(lacking).catch(() => {});
  }

  private miss(at: string): void {
    if (this.missed.size >= MAX_MISSED) this.missed.clear();
    this.missed.set(at, Date.now());
  }

  /** What's known of the key that a record names, as upstream's `resolveKey` would say it. */
  of({ author, key }: Pick<AnkhRecord, 'author' | 'key'>): KeyState | undefined {
    if (key === null) return undefined;
    const record = this.kept.get(idOf(author, key))?.record;
    return record && { key: issuedKey(record), id: key, allow: allowOf(record), revoked: revocationOf(record), since: sinceOf(record), until: untilOf(record) };
  }
}
