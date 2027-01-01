// Reading from several relays: ask all, check everything as if no other had
// sent it, and merge (upstream's docs/feeds.md#from-several-relays).

import { CONTEXT, keyTypeName, verify } from '@ankh-protocol/ankh/algs';
import { currentOf } from '@ankh-protocol/ankh/backend';
import { RelayClient, RelayError } from '@ankh-protocol/ankh/client';
import { isObject } from '@ankh-protocol/ankh/codec';
import { queryTarget } from '@ankh-protocol/ankh/http';
import { isForFilesAlone } from '@ankh-protocol/ankh/info';
import { keyAllows, resolveKey, type KeyState } from '@ankh-protocol/ankh/keys';
import { isRootSigned, SIGNING_KEY_KIND } from '@ankh-protocol/ankh/kinds';
import { checkRecord, isAddressable, isSigned, uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { validateRecord } from '@ankh-protocol/ankh/validate';
import type { Filter } from '@ankh-protocol/ankh/query';

import { knownKinds } from '../kinds/definitions';
import { KeyRing } from './keys';
import type { AnkhPage, AnkhQuery } from './types';

/** How long a relay has to answer. */
export const PATIENCE_MS = 10_000;
/** After the first answer that isn't empty, the others have this long, or twice as long as it took. */
const GRACE_MS = 500;
/** Longer targets are sent as a POST, which every relay takes. */
const MAX_TARGET = 8_000;

const clients = new Map<string, RelayClient>();

/** A relay by its URL. There's one of each, as it has to find out where the relay's endpoints are (spec 07 §1.2). */
export function relayClient(url: string): RelayClient {
  let client = clients.get(url);
  if (!client) {
    client = new RelayClient(url, (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(PATIENCE_MS) }));
    clients.set(url, client);
  }
  return client;
}

interface RelayPage {
  records: AnkhRecord[];
  included: AnkhRecord[];
  /** The relay has more after these. */
  more: boolean;
}

export type Ask = (relay: string, query: AnkhQuery, signal: AbortSignal) => Promise<RelayPage>;

/** Sends one query to one relay. */
export async function askRelay(relay: string, query: AnkhQuery, signal: AbortSignal = AbortSignal.timeout(PATIENCE_MS), auth?: string): Promise<RelayPage> {
  const body = await request(relay, '/query', query, auth, signal);
  if (!Array.isArray(body.records)) throw new RelayError(relay, { code: 'failed', message: `${relay} answered with no records` });
  return {
    records: body.records as AnkhRecord[],
    included: Array.isArray(body.included) ? (body.included as AnkhRecord[]) : [],
    more: typeof body.next === 'string',
  };
}

/** How many records match `where` with each of the values that it has `$in` at the path `by`, in their order (spec 08 §11.2). */
export async function countsAt(relay: string, where: Filter, by: string): Promise<number[]> {
  const { by: counts } = await request(relay, '/count', { where, by }, undefined, AbortSignal.timeout(PATIENCE_MS));
  return Array.isArray(counts) ? counts.map((n) => (typeof n === 'number' ? n : 0)) : [];
}

async function request(relay: string, path: string, query: object, auth: string | undefined, signal: AbortSignal): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = { Accept: 'application/json', ...(auth === undefined ? {} : { Authorization: auth }) };
  const target = queryTarget(path, query);
  let res: Response;
  try {
    const base = await relayClient(relay).base({ signal });
    res = await fetch(base + (target.length <= MAX_TARGET ? target : path), {
      cache: 'no-store',
      signal,
      ...(target.length <= MAX_TARGET
        ? { headers }
        : { method: 'POST', body: JSON.stringify(query), headers: { ...headers, 'Content-Type': 'application/json' } }),
    });
  } catch (e) {
    throw e instanceof RelayError ? e : new RelayError(relay, { code: 'unavailable', message: `${relay} doesn't answer` });
  }
  const body: unknown = await res.json().catch(() => undefined);
  if (res.ok && isObject(body)) return body;
  // Not an answer of the relay's, so its endpoints may have moved.
  if (res.status === 404 && !(isObject(body) && isObject(body.error))) clients.delete(relay);
  const error = RelayError.from(relay, body, `${relay} answered ${res.status}`);
  // Every relay takes what Ditto asks, so one that doesn't is of a later version of Ankh, or is for files alone (spec 07 §5).
  if (error.code === 'unsupported') {
    const info = await relayClient(relay).info({ signal }).catch(() => undefined);
    if (!info || !isForFilesAlone(info)) throw new RelayError(relay, { code: 'outdated', message: error.message });
  }
  throw error;
}

export class Reader {
  readonly keys = new KeyRing(async (relay, where) => (await askRelay(relay, { where, limit: BATCH_LIMIT })).records);
  /** Records checked before, by id, so that a feed refreshed checks only what's new. */
  private readonly valid = new Map<string, string>();

  /** Those of `records`, all from `relay`, that are valid now. */
  async check(records: readonly AnkhRecord[], relay: string): Promise<AnkhRecord[]> {
    const now = new Date().toISOString();
    const live = records.filter((e) => isObject(e) && !(typeof e.expires === 'string' && e.expires <= now));
    const unchecked = live.filter((e) => this.valid.get(e.id) !== JSON.stringify(e));
    await this.keys.load(unchecked.filter((e) => e.kind !== SIGNING_KEY_KIND), relay);

    const good: AnkhRecord[] = [];
    for (const e of live) {
      const text = JSON.stringify(e);
      if (this.valid.get(e.id) === text) {
        good.push(e);
        continue;
      }
      const key = this.keys.of(e);
      if (!isValid(e, key)) continue;
      // What a stolen key signed counts only where the relay knew that it was, and so refused what came later (spec 01 §8).
      if (key?.revoked && !(await this.knowsRevocation(e, relay))) continue;
      if (this.valid.size >= MAX_CHECKED) this.valid.delete(this.valid.keys().next().value!);
      if (!key?.revoked) this.valid.set(e.id, text);
      good.push(e);
    }
    return good;
  }

  private async knowsRevocation(e: AnkhRecord, relay: string): Promise<boolean> {
    if (e.key === null) return false;
    const { records } = await askRelay(relay, { where: { kind: SIGNING_KEY_KIND, author: e.author, slot: e.key }, limit: 1 }).catch(() => ({ records: [] }));
    return resolveKey(e.author, e.key, records)?.revoked !== undefined;
  }

  /** Asks every relay. One that's slower than the rest is left behind, unless `all` are to be waited for. */
  async page(query: AnkhQuery, relays: readonly string[], ask: Ask = askRelay, all = false): Promise<AnkhPage> {
    const limit = query.limit ?? Infinity;
    const answers: { page: RelayPage; records: AnkhRecord[]; included: AnkhRecord[] }[] = [];
    const errors: unknown[] = [];
    const start = Date.now();
    const cut = new AbortController();
    const signal = AbortSignal.any([cut.signal, AbortSignal.timeout(PATIENCE_MS)]);

    await new Promise<void>((done) => {
      let left = relays.length;
      if (left === 0) done();
      for (const relay of relays) {
        void (async () => {
          try {
            const page = await ask(relay, query, signal);
            const [records, included] = await Promise.all([this.check(page.records, relay), this.check(page.included, relay)]);
            answers.push({ page, records, included });
            if (page.records.length > 0 && !all) setTimeout(done, Math.max(GRACE_MS, 2 * (Date.now() - start)));
          } catch (e) {
            errors.push(e);
          }
          if (--left === 0) done();
        })();
      }
    });
    cut.abort();

    if (answers.length === 0) {
      if (errors.length > 0) throw errors.find((e) => e instanceof RelayError && e.code === 'outdated') ?? errors[0];
      return { records: [], included: [] };
    }

    // A relay with more after its page is complete only down to its last record, so older ones wait for the next page.
    const horizons = answers.flatMap(({ page }) => {
      const last = page.records.at(-1)?.published;
      return (page.more || page.records.length >= limit) && last !== undefined ? [last] : [];
    });
    const horizon = horizons.sort().at(-1);
    const byTime = query.sort === undefined;
    const merged = mergeVersions(answers.flatMap(({ records }) => records));
    const records = byTime
      ? merged.filter((e) => horizon === undefined || e.published >= horizon).sort((a, b) => (a.published < b.published ? 1 : a.published > b.published ? -1 : 0))
      : merged;
    return {
      records,
      included: mergeVersions(answers.flatMap(({ included }) => included)),
      ...(byTime && horizon !== undefined ? { cursor: horizon } : {}),
    };
  }
}

/**
 * Is a record valid (spec 02 §8)? As upstream's `validateRecord` says, but that
 * checks the root's signature on the key record again for every record signed
 * with the key, which is most of its time. Here `key` was checked when it was taken.
 */
function isValid(e: AnkhRecord, key: KeyState | undefined): boolean {
  const kind = knownKinds(e.kind);
  if (!kind) return false;
  if (!isSigned(e) || isRootSigned(kind)) return validateRecord(e, [], knownKinds).valid;
  // A key of a type that this version doesn't support has no name.
  if (!key || keyTypeName(key.key) === undefined) return false;
  try {
    checkRecord(e, knownKinds);
    // Limits that this version can't make sense of leave it open whether the key may, which isn't enough.
    return verify(key.key, e.sig, e.id, CONTEXT.record) && keyAllows(key, e, kind) === true;
  } catch {
    return false;
  }
}

/** The most of an answer that key records may be. */
const BATCH_LIMIT = 100;
const MAX_CHECKED = 5_000;

/** One of each record, and of each address only the current version. */
export function mergeVersions(records: readonly AnkhRecord[]): AnkhRecord[] {
  const byUri = new Map<string, AnkhRecord>();
  for (const e of records) {
    const uri = uriOf(e);
    const before = byUri.get(uri);
    byUri.set(uri, before && isAddressable(e) ? currentOf([before, e], knownKinds(e.kind))! : e);
  }
  return [...byUri.values()];
}
