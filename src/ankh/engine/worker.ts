// The Ankh client: accounts' keys, signing, checking what relays send, proof of
// work, publishing and files. It runs in a worker, as a root signature takes
// over a second and checking a page of records tens of milliseconds.

import { openAnkhKey, parseAnkhKey, type AnkhKey, type OpenedKey } from '@ankh-protocol/ankh/ankh-key';
import { createSigningKey, signer, type Signer } from '@ankh-protocol/ankh/algs';
import { authHeader, createAuth, RELAY_OPERATIONS } from '@ankh-protocol/ankh/auth';
import type { ConnectionState } from '@ankh-protocol/ankh/connections';
import { RelayError, workFor, type RelayClient } from '@ankh-protocol/ankh/client';
import { AnkhError, b64u, hex, isObject, rawCid, timestamp } from '@ankh-protocol/ankh/codec';
import { derivationKey, nostrKeyPair } from '@ankh-protocol/ankh/derive';
import { decryptFile, encryptedFileSize } from '@ankh-protocol/ankh/files';
import { AUTH_KIND, HOMES_KIND, SIGNING_KEY_KIND } from '@ankh-protocol/ankh/kinds';
import { isForFilesAlone } from '@ankh-protocol/ankh/info';
import { allowOf, checkRecord, createRecord, issuedKey, limitedSigner, revocationOf, sinceOf, untilOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { RemoteSigner, type Connected } from '@ankh-protocol/ankh/remote';
import { formatSecret, newSeed, parseSecret } from '@ankh-protocol/ankh/seed';
import type { CallSigner } from '@ankh-protocol/ankh/transports';
import { fileAt, FILE_OPERATIONS, takesType, typeOfBytes } from '@ankh-protocol/ankh/uploads';
import { keyAllows, keyRecordIsValid } from '@ankh-protocol/ankh/keys';
import type { Filter } from '@ankh-protocol/ankh/query';
import { leastWork, type Bits } from '@ankh-protocol/ankh/work';

import { knownKinds, NOSTR_LINK_KIND } from '../kinds/definitions';
import { linkedPubkey, nostrPerson, proofOf } from '../lib/nostrProof';
import { isRelayForAll } from '../lib/relayUrls';
import { wanted } from '../lib/signerPermissions';
import { askRelay, countsAt, PATIENCE_MS, Reader, relayClient, type Ask } from './relays';
import { signAsRoot, type RootTask } from './root';
import { MAX_WORK, withWork } from './work';
import type { AnkhAccount, AnkhDraft, AnkhOps, Device, ExtensionAnswer, FromWorker, Homes, KeyAccount, LocalAccount, NostrLink, PublishOptions, ToWorker } from './types';

type Ops = { [K in keyof AnkhOps]: (...args: Parameters<AnkhOps[K]>) => ReturnType<AnkhOps[K]> | Promise<ReturnType<AnkhOps[K]>> };

const reader = new Reader();
const now = () => timestamp(Date.now());
const post = (message: FromWorker) => postMessage(message);
const unique = (urls: readonly string[]) => [...new Set(urls)];

// ---------------------------------------------------------------------------
// Accounts

const accounts = new Map<string, AnkhAccount>();
const signers = new Map<string, Signer>();
const remotes = new Map<string, RemoteSigner>();

function accountOf(identity: string): AnkhAccount {
  return accounts.get(identity) ?? fail('no-account', 'This account is not on this device');
}

function fail(code: string, message: string): never {
  throw new AnkhError(code, message);
}

function localSigner(account: LocalAccount | KeyAccount): Signer {
  const id = account.keyRecord.slot!;
  let own = signers.get(id);
  if (!own) {
    own = signer('falcon512', b64u.decode(account.signing));
    // A key's limits are part of its name, which is in what it signs.
    const allow = allowOf(account.keyRecord);
    if (allow) own = limitedSigner(own, allow);
    signers.set(id, own);
  }
  return own;
}

function remoteOf(identity: string, connection: ConnectionState): RemoteSigner {
  let remote = remotes.get(identity);
  if (!remote) {
    remote = new RemoteSigner(connection, { save: (state) => post({ identity, connection: structuredClone(state) }) });
    remotes.set(identity, remote);
  }
  return remote;
}

/** What the page was asked to ask the signer at `window.ankh`, as a worker of the app's has none. */
const asked = new Map<number, (answer: ExtensionAnswer) => void>();
let asks = 0;

const extension: CallSigner = async (request) => {
  const answer = await new Promise<ExtensionAnswer>((resolve) => {
    asked.set(++asks, resolve);
    post({ ask: asks, request });
  });
  return 'error' in answer ? fail(answer.error.code, answer.error.message) : answer.result;
};

/** Whether the key that an account signs with is here, and not with a signer that's asked each time. */
const signsHere = (account: AnkhAccount): account is LocalAccount | KeyAccount => account.via === 'here' || account.via === 'key';

/**
 * A signer elsewhere may have changed its key, or renewed it, since it was
 * connected. Relays ask for the record of the key that signed, so it's looked
 * up where the signer publishes it (spec 14 §3.1).
 */
async function keepUp({ author, key }: AnkhRecord, relays: readonly string[]): Promise<void> {
  const { keyRecord } = accountOf(author);
  if (keyRecord.slot === key && !isOver(keyRecord)) return;
  const current = (await keysOf(author, unique(relays)).catch((): AnkhRecord[] => [])).find((e) => e.slot === key);
  const account = accounts.get(author);
  if (!current || !account || current.id === keyRecord.id) return;
  accounts.set(author, { ...account, keyRecord: current });
  reader.keys.take(current);
  post({ identity: author, keyRecord: current });
}

type Template = Omit<Parameters<typeof createRecord>[0], 'author' | 'signer' | 'bits' | 'work'>;

/** Signs a record as an account, here or wherever its signer is. `relays` are where that one's key may be looked up. */
async function sign(identity: string, template: Template, relays: readonly string[]): Promise<AnkhRecord> {
  const account = accountOf(identity);
  if (signsHere(account)) {
    const record = createRecord({ ...template, author: identity, signer: localSigner(account) });
    const { slot, body } = account.keyRecord;
    const allow = allowOf({ body });
    // Relays would refuse it, without saying why.
    if (allow && !keyAllows({ key: issuedKey(account.keyRecord), id: slot!, allow }, record, knownKinds(record.kind)!)) fail('key-limited', 'This key may not sign that');
    return record;
  }

  const published = template.published ?? template.updated;
  const record = {
    ...Object.fromEntries(Object.entries({ ...template, published }).filter(([, v]) => v !== undefined)),
    kind: template.kind,
    body: template.body ?? {},
  };
  const ask = account.via === 'remote' ? remoteOf(identity, account.connection).signer : extension;
  const signed = await ask({
    method: 'sign',
    // It goes by the definition alone, as it may not know the kind (spec 14 §3.3).
    params: { identity, record, definition: knownKinds(record.kind) },
  }) as AnkhRecord;
  if (signed?.author !== identity || signed.kind !== template.kind) fail('invalid', 'The signer signed something else');
  const checked = checkRecord(signed, knownKinds);
  await keepUp(checked, relays);
  return checked;
}

/** How long a signing key signs for, unless it's renewed (spec 01 §7). */
const KEY_LIFE_MS = 90 * 24 * 60 * 60_000;
const keyEnd = () => timestamp(Date.now() + KEY_LIFE_MS);

/** A record that the root signs, with the work that `relays` ask. */
async function makeAsRoot(secret: string, task: RootTask, relays: readonly string[]): Promise<AnkhRecord> {
  const record = await signAsRoot({ secret, task });
  return withWork(record, await workFor(record, relays.map(relayClient), knownKinds, { most: MAX_WORK }));
}

/**
 * A later version of a key's record, whatever the clock of the device that made this one.
 * It keeps `since`, as relays bring back what a thief did if it's left out (spec 01 §8.1).
 */
function keyVersion(record: AnkhRecord, change: { until?: string; revoked?: 'compromised' }): RootTask {
  const updated = timestamp(Math.max(Date.now(), Date.parse(record.updated ?? record.published) + 1));
  return { make: 'key', key: issuedKey(record), allow: allowOf(record), published: record.published, updated, until: untilOf(record), revoked: revocationOf(record), since: sinceOf(record), ...change };
}

/** Whether a key can sign no more. */
const isOver = (record: AnkhRecord): boolean => revocationOf(record) !== undefined || (untilOf(record) ?? '9') <= now();

/** The current records of all of someone's signing keys, asked for anew. */
async function keysOf(identity: string, relays: readonly string[]): Promise<AnkhRecord[]> {
  const { records } = await reader.page({ where: { kind: SIGNING_KEY_KIND, author: identity }, limit: MOST_KEYS }, relays, askRelay, true);
  return records.filter((e) => e.kind === SIGNING_KEY_KIND && e.author === identity);
}
const MOST_KEYS = 200;

/** What an `ankh-key:` has, as someone pastes it. What this throws says nothing of what was pasted. */
function parsedKey(text: string): AnkhKey {
  try {
    return parseAnkhKey(text);
  } catch {
    return fail('bad-key', 'That isn’t a signing key');
  }
}

function openedKey(key: AnkhKey, records: AnkhRecord[]): OpenedKey {
  try {
    return openAnkhKey(key, records);
  } catch (e) {
    return e instanceof AnkhError && e.code === 'key-missing'
      ? fail('key-unknown', 'No relay has the record of this key')
      : fail('bad-key', 'That isn’t a signing key');
  }
}

/** A signing key and its record for an identity, whose root signs it. */
async function introduce(seed: Uint8Array, relays: string[]): Promise<LocalAccount> {
  const account = await issue(seed, relays);
  accounts.set(account.identity, account);
  await deliver(account.keyRecord, relays, account);
  return account;
}

/** The same, with the work that `relays` ask, before any of them has it. */
async function issue(seed: Uint8Array, relays: string[]): Promise<LocalAccount> {
  const secret = formatSecret(seed);
  const signing = createSigningKey();
  const keyRecord = await makeAsRoot(secret, { make: 'key', key: signer('falcon512', signing).key, updated: now(), until: keyEnd() }, relays);
  return { via: 'here', identity: keyRecord.author, secret, signing: b64u.encode(signing), keyRecord, saved: false };
}

// ---------------------------------------------------------------------------
// What servers say of themselves (spec 10 §1)

type Info = Awaited<ReturnType<RelayClient['info']>>;
const infos = new Map<string, Promise<Info | undefined>>();

function infoOf(url: string): Promise<Info | undefined> {
  let info = infos.get(url);
  if (!info) {
    info = relayClient(url).info({ signal: AbortSignal.timeout(PATIENCE_MS) }).catch(() => undefined);
    infos.set(url, info);
    // One that didn't answer is asked again, and the rest now and then.
    void info.then((i) => setTimeout(() => infos.delete(url), i ? 60 * 60_000 : 0));
  }
  return info;
}

// ---------------------------------------------------------------------------
// Authentication (spec 09)

const tokens = new Map<string, { header: string; expires: number }>();
const authWork = new Map<string, Bits>();

/** The Authorization header that shows a relay who asks, reused while it lasts. */
async function authFor(identity: string, url: string, operations: string[]): Promise<string> {
  const id = JSON.stringify([identity, url, operations]);
  const kept = tokens.get(id);
  if (kept && kept.expires > Date.now() + 30_000) return kept.header;

  let bits = authWork.get(url);
  if (bits === undefined) {
    const info = await infoOf(url);
    bits = leastWork(info?.auth.work ?? {}, MAX_WORK) ?? {};
    authWork.set(url, bits);
  }
  const account = accountOf(identity);
  let record: AnkhRecord;
  const expires = Date.now() + 10 * 60_000;
  if (signsHere(account)) {
    record = createAuth({ author: identity, signer: localSigner(account), url, kinds: operations, now: Date.now() });
  } else {
    record = await sign(identity, { kind: AUTH_KIND, published: now(), expires: timestamp(expires), body: { url, kinds: operations } }, [url, ...(homesKept.get(identity)?.homes?.relays ?? [])]);
  }
  const header = authHeader(await withWork(record, bits));
  tokens.set(id, { header, expires });
  return header;
}

/** Whether a relay refused something as it lacks the account's key record, or its latest version. */
const lacksKey = (e: unknown, { keyRecord }: AnkhAccount): e is RelayError =>
  e instanceof RelayError && (e.code === 'key-missing' || (e.code === 'key-expired' && !isOver(keyRecord)));

/** Asks a relay as someone, which it may need their key's record for. */
const askAs = (identity: string): Ask => async (url, query, signal) => {
  const ask = async () => askRelay(url, query, signal, await authFor(identity, url, [RELAY_OPERATIONS.query]));
  try {
    return await ask();
  } catch (e) {
    const account = accountOf(identity);
    if (!lacksKey(e, account)) throw e;
    await deliverTo(url, account.keyRecord, account, undefined);
    return ask();
  }
};

// ---------------------------------------------------------------------------
// Publishing

const homesKept = new Map<string, { homes: Homes | undefined; at: number }>();
const HOMES_FRESH_MS = 10 * 60_000;

/** Only what may be a relay's URL: records can name anything. */
const relayUrls = (x: unknown): string[] => (Array.isArray(x) ? x.filter(isRelayForAll) : []);

async function homesOf(identity: string, relays: readonly string[]): Promise<Homes | undefined> {
  const kept = homesKept.get(identity);
  if (kept && kept.at > Date.now() - HOMES_FRESH_MS) return kept.homes;
  const { records } = await reader.page({ where: { author: identity, kind: HOMES_KIND, slot: '' }, limit: 1 }, relays);
  const record = records.find((e) => e.author === identity && e.kind === HOMES_KIND);
  const homes = record && await sorted(relayUrls(record.body.relays), accounts.has(identity));
  homesKept.set(identity, { homes, at: Date.now() });
  return homes;
}

/** Homes by what they store. Only one's own are asked: strangers can name any URL. */
async function sorted(relays: string[], own: boolean): Promise<Homes> {
  if (!own) return { relays };
  const infos = await Promise.all(relays.map(infoOf));
  const files = relays.filter((_, i) => infos[i] !== undefined && isForFilesAlone(infos[i]));
  return files.length > 0 ? { relays: relays.filter((url) => !files.includes(url)), files } : { relays };
}

/** Publishes a record to one relay, bringing what it turns out to want: the key's record, or more work. */
async function deliverTo(url: string, record: AnkhRecord, account: AnkhAccount, replaces: string | null | undefined): Promise<void> {
  const relay = relayClient(url);
  const signal = () => AbortSignal.timeout(PATIENCE_MS);
  for (let tries = 0; ; tries++) {
    try {
      await relay.publish(record, knownKinds, { replaces, signal: signal() });
      return;
    } catch (e) {
      if (!(e instanceof RelayError) || tries === 3) throw e;
      const bits = e.work(MAX_WORK);
      if (lacksKey(e, account) && record.id !== account.keyRecord.id) await deliverTo(url, account.keyRecord, account, undefined);
      else if (bits) record = await withWork(record, bits);
      else throw e;
    }
  }
}

/** Publishes to every relay named, and resolves once the first has it, or fails as the first did. */
async function deliver(record: AnkhRecord, relays: readonly string[], account: AnkhAccount, replaces?: string | null): Promise<void> {
  if (relays.length === 0) fail('no-relays', 'There are no relays to publish to');
  if (replaces !== undefined) {
    // An edit goes to one after another, so that one of them decides (spec 13 §3).
    const [first, ...rest] = relays;
    await deliverTo(first!, record, account, replaces);
    void Promise.allSettled(rest.map((url) => deliverTo(url, record, account, undefined)));
    return;
  }
  const sent = relays.map((url) => deliverTo(url, record, account, undefined));
  try {
    await Promise.any(sent);
  } catch (e) {
    throw e instanceof AggregateError ? e.errors[0] : e;
  }
}

/** Publishes to every relay named, and gives those that didn't take it, unless none did. */
async function deliverToAll(record: AnkhRecord, relays: readonly string[], account: AnkhAccount): Promise<string[]> {
  if (relays.length === 0) fail('no-relays', 'There are no relays to publish to');
  const sent = await Promise.allSettled(relays.map((url) => deliverTo(url, record, account, undefined)));
  const failed = sent.flatMap((s, i) => (s.status === 'rejected' ? [{ url: relays[i]!, why: s.reason as unknown }] : []));
  if (failed.length === relays.length) throw failed[0]!.why;
  return failed.map(({ url }) => url);
}

/** Where an account's records are: its homes, and the relays that Ditto uses. Homes for files alone have only its keys. */
async function relaysOf(identity: string, relays: readonly string[]): Promise<{ all: string[]; files: string[] }> {
  const homes = await homesOf(identity, relays).catch(() => undefined);
  const files = homes?.files ?? [];
  return { all: unique([...(homes?.relays ?? []), ...relays]).filter((url) => !files.includes(url)), files };
}

async function publish(author: string, draft: AnkhDraft, relays: string[], { replaces, tell = [], homesOnly }: PublishOptions = {}): Promise<AnkhRecord> {
  const at = now();
  const homes = await homesOf(author, relays).catch(() => undefined);
  const own = unique([...(homes?.relays ?? []), ...(homesOnly && homes ? [] : relays)]);

  const published = draft.published ?? at;
  let record = await sign(author, {
    kind: draft.kind,
    body: draft.body,
    published,
    ...(draft.source === undefined ? {} : { source: draft.source }),
    // A copy is as old as what it copies, and hasn't changed since.
    ...(draft.slot === undefined ? {} : { slot: draft.slot, updated: replaces ? at : published }),
    ...(draft.lasts === undefined ? {} : { expires: timestamp(Date.parse(at) + draft.lasts) }),
  }, own);
  // Only now, as its signer may have another key.
  const account = accountOf(author);
  record = await withWork(record, await workFor(record, own.map(relayClient), knownKinds, { most: MAX_WORK }));
  await deliver(record, own, account, replaces);
  if (record.kind === HOMES_KIND) homesKept.delete(author);

  // A courtesy to those it's meant for: tried once, and not waited for.
  void (async () => {
    for (const identity of unique(tell).slice(0, MAX_TOLD)) {
      if (identity === author) continue;
      const theirs = await homesOf(identity, relays).catch(() => undefined);
      for (const url of theirs?.relays ?? []) {
        if (!own.includes(url)) void deliverTo(url, record, account, undefined).catch(() => {});
      }
    }
  })();
  return record;
}

/** How many people's homes one record is brought to. */
const MAX_TOLD = 16;

// ---------------------------------------------------------------------------
// Nostr accounts (see `lib/nostrProof.ts`)

/** The most identities that are read of each Nostr account. Anyone can name one, and only its signature says whose it is. */
const MOST_IDENTITIES = 8;

/** Checking a signature takes a few milliseconds, and people's links hardly change. */
const linksChecked = new Map<string, NostrLink | undefined>();

function linkOf(record: AnkhRecord): NostrLink | undefined {
  if (!linksChecked.has(record.id)) {
    const { subject, proof } = record.body as { subject: string; proof: string };
    const pubkey = linkedPubkey(record.author, subject, proof);
    linksChecked.set(record.id, pubkey ? { identity: record.author, pubkey, record } : undefined);
  }
  return linksChecked.get(record.id);
}

async function linksWhere(where: Filter, most: number, relays: readonly string[]): Promise<NostrLink[]> {
  const { records } = await reader.page({ where: { kind: NOSTR_LINK_KIND, slot: '', ...where }, limit: Math.min(200, most) }, unique(relays));
  return records.filter((e) => e.kind === NOSTR_LINK_KIND).map(linkOf).filter((link) => link !== undefined);
}

// ---------------------------------------------------------------------------
// Files (spec 11)

async function uploadTo(server: string, author: string, cid: string, bytes: Uint8Array, type: string): Promise<void> {
  const url = fileAt(await relayClient(server).base({ signal: AbortSignal.timeout(PATIENCE_MS) }), cid);
  const send = async () => fetch(url, {
    method: 'PUT',
    body: new Blob([bytes as Uint8Array<ArrayBuffer>]),
    headers: { 'Content-Type': type, Authorization: await authFor(author, server, [FILE_OPERATIONS.upload]) },
  });
  let res = await send();
  if (!res.ok) {
    const account = accountOf(author);
    if (lacksKey(RelayError.from(server, await res.clone().json().catch(() => undefined), ''), account)) {
      await deliverTo(server, account.keyRecord, account, undefined);
      res = await send();
    }
  }
  if (!res.ok) throw RelayError.from(server, await res.json().catch(() => undefined), `${server} answered ${res.status}`);
}

/** A response's bytes, unless there are more than `most`. */
async function readAtMost(res: Response, most: number): Promise<Uint8Array> {
  const body = res.body?.getReader();
  if (!body) return fail('unavailable', 'no file');
  const bytes = new Uint8Array(most);
  let length = 0;
  for (;;) {
    const { done, value } = await body.read();
    if (done) break;
    if (length + value.length > most) {
      void body.cancel();
      fail('too-large', 'The file is longer than its record says');
    }
    bytes.set(value, length);
    length += value.length;
  }
  return bytes.subarray(0, length);
}

// ---------------------------------------------------------------------------

let invitation: { remote: RemoteSigner; connected: Promise<Connected>; keep: { identity?: string } } | undefined;
/** An account that isn't introduced everywhere yet. */
let unfinished: LocalAccount | undefined;

const ops: Ops = {
  hold(list) {
    accounts.clear();
    for (const account of list) {
      accounts.set(account.identity, account);
      reader.keys.take(account.keyRecord);
    }
    for (const [identity, remote] of remotes) {
      if (accounts.has(identity)) continue;
      remotes.delete(identity);
      remote.close();
    }
  },

  async create(relays) {
    const account = (unfinished ??= await issue(newSeed(), relays));
    accounts.set(account.identity, account);
    await deliver(account.keyRecord, relays, account);
    await publish(account.identity, { kind: HOMES_KIND, slot: '', body: { relays: relays.slice(0, 3) } }, relays);
    unfinished = undefined;
    return account;
  },
  async restore(secret, relays) {
    let seed: Uint8Array;
    try {
      seed = parseSecret(secret);
    } catch {
      return fail('bad-secret', 'That isn’t a secret code');
    }
    const account = { ...(await introduce(seed, relays)), saved: true };
    // Its homes hold everything it publishes, so they need the new key too.
    const homes = await homesOf(account.identity, relays).catch(() => undefined);
    for (const url of homes?.relays ?? []) {
      if (!relays.includes(url)) void deliverTo(url, account.keyRecord, account, undefined).catch(() => {});
    }
    return account;
  },
  async openKey(text, relays) {
    const key = parsedKey(text);
    const { records } = await reader.page({ where: { kind: SIGNING_KEY_KIND, slot: key.name }, limit: MOST_KEYS }, unique([...key.relays, ...relays]), askRelay, true);
    // Encryption keys may come with it, which Ditto has no use for and doesn't keep.
    const { keyRecord } = openedKey(key, records);
    if (isOver(keyRecord)) fail('key-over', 'This key was revoked, or has ended');
    return { via: 'key', identity: keyRecord.author, signing: b64u.encode(key.signing), keyRecord };
  },
  async renew(account) {
    return { ...(await issue(parseSecret(account.secret), [])), saved: account.saved };
  },
  async extend(account, relays) {
    const { all: everywhere, files } = await relaysOf(account.identity, relays);
    const { keyRecord: mine } = account;
    const known = (await keysOf(account.identity, everywhere)).find((e) => e.slot === mine.slot);
    // Another device ended it, and this one is not to undo that.
    if (known && known.id !== mine.id && isOver(known)) fail('key-revoked', 'This key was removed on another device');
    const keyRecord = await makeAsRoot(account.secret, keyVersion(known ?? mine, { until: keyEnd() }), everywhere);
    const extended = { ...account, keyRecord };
    await deliver(keyRecord, everywhere, extended);
    void Promise.allSettled(files.map((url) => deliverTo(url, keyRecord, extended, undefined)));
    if (accounts.has(account.identity)) accounts.set(account.identity, extended);
    reader.keys.take(keyRecord);
    return extended;
  },
  async devices(identity, relays) {
    const { all: everywhere } = await relaysOf(identity, relays);
    const keys = (await keysOf(identity, everywhere)).filter((e) => !isOver(e));
    return Promise.all(keys.map(async (e): Promise<Device> => {
      const { records } = await reader.page({ where: { author: identity, key: e.slot! }, limit: 1 }, everywhere).catch(() => ({ records: [] }));
      const last = records[0];
      return { slot: e.slot!, added: e.published, limited: allowOf(e) !== undefined, ...(last ? { used: last.updated ?? last.published } : {}) };
    }));
  },
  async removeDevice(identity, slot, lost, relays) {
    const account = accountOf(identity);
    if (account.via !== 'here') return fail('no-secret', 'The secret of this account is not on this device');
    const { all: everywhere, files } = await relaysOf(identity, relays);
    const key = (await keysOf(identity, everywhere)).find((e) => e.slot === slot) ?? fail('missing', 'No relay has that key');
    const record = await makeAsRoot(account.secret, keyVersion(key, lost ? { revoked: 'compromised' } : { until: now() }), everywhere);
    reader.keys.take(record);
    return deliverToAll(record, [...everywhere, ...files], account);
  },
  async erase(identity, relays, without = []) {
    const account = accountOf(identity);
    if (account.via !== 'here') return fail('no-secret', 'The secret of this account is not on this device');
    const found = await relaysOf(identity, relays);
    const everywhere = found.all.filter((url) => !without.includes(url));
    // Asked for before, so that a relay that's down is noticed while nothing is lost.
    const keys = (await keysOf(identity, everywhere)).filter((e) => !isOver(e));
    const failed = await deliverToAll(await makeAsRoot(account.secret, { make: 'erasure', published: now() }, everywhere), everywhere, account);
    if (failed.length > 0) return failed;
    homesKept.delete(identity);
    // Its keys can't be deleted, so they're ended (spec 01 §9). What they signed is gone, whether or not this works.
    await Promise.allSettled(keys.map(async (e) => deliverToAll(await makeAsRoot(account.secret, keyVersion(e, { until: now() }), everywhere), [...everywhere, ...found.files], account)));
    return [];
  },

  async invite(relays, client) {
    invitation?.remote.close();
    const keep: { identity?: string } = {};
    const { permissions, definitions } = wanted(relays);
    const { uri, expires, remote, connected } = await RemoteSigner.invite(relays, { client, permissions, definitions }, {
      save: (connection) => {
        if (keep.identity) post({ identity: keep.identity, connection: structuredClone(connection) });
      },
    });
    connected.catch(() => {});
    invitation = { remote, connected, keep };
    return { uri, expires };
  },
  async invited() {
    if (!invitation) return fail('no-invitation', 'The link is gone');
    const mine = invitation;
    const { identity, keyRecord } = await mine.connected;
    if (mine !== invitation) return fail('no-invitation', 'The link is gone');
    invitation = undefined;
    mine.keep.identity = identity;
    remotes.set(identity, mine.remote);
    return { via: 'remote', identity, keyRecord, connection: structuredClone(mine.remote.state) };
  },
  uninvite() {
    invitation?.remote.close();
    invitation = undefined;
  },
  connected(answer) {
    const { identity, keyRecord } = (isObject(answer) ? answer : {}) as { identity?: unknown; keyRecord?: AnkhRecord };
    if (typeof identity !== 'string' || !keyRecordIsValid(keyRecord) || keyRecord?.author !== identity) return fail('invalid', 'The extension gave no valid account');
    return { via: 'extension', identity, keyRecord };
  },
  disconnect(account) {
    const remote = remotes.get(account.identity) ?? new RemoteSigner(account.connection);
    remotes.delete(account.identity);
    void remote.signer({ method: 'disconnect', params: { identity: account.identity } }).catch(() => {});
    setTimeout(() => void remote.end().catch(() => {}), 5_000);
  },

  query: (query, relays, as) => (as === undefined ? reader.page(query, unique(relays)) : reader.page(query, unique(relays), askAs(as), true)),
  async counts(where, by, relays) {
    const answers = await Promise.allSettled(unique(relays).map((url) => countsAt(url, where, by)));
    const counts = answers.flatMap((a) => (a.status === 'fulfilled' ? [a.value] : []));
    return Array.from({ length: Math.max(0, ...counts.map((c) => c.length)) }, (_, i) => Math.max(...counts.map((c) => c[i] ?? 0)));
  },
  async nostrLinks(identities, relays) {
    const links = await linksWhere({ author: { $in: identities } }, identities.length, relays);
    return links.filter((l) => identities.includes(l.identity));
  },
  async ankhLinks(pubkeys, relays) {
    const links = await linksWhere({ 'body.subject': { $in: pubkeys.map(nostrPerson) } }, MOST_IDENTITIES * pubkeys.length, relays);
    return links.filter((l) => pubkeys.includes(l.pubkey));
  },
  async linkNostr(author, event, relays) {
    const body = { subject: nostrPerson(event.pubkey), proof: proofOf(event) };
    if (linkedPubkey(author, body.subject, body.proof) === undefined) fail('bad-proof', 'The Nostr account signed something else');
    return publish(author, { kind: NOSTR_LINK_KIND, slot: '', body }, relays);
  },
  nostrKey(identity) {
    const account = accountOf(identity);
    if (account.via !== 'here') return fail('no-secret', 'The secret of this account is not on this device');
    return hex(nostrKeyPair(derivationKey(parseSecret(account.secret))).secretKey);
  },
  homes: homesOf,
  async operators(relays) {
    const found = await Promise.all(relays.map(async (url) => (await infoOf(url))?.operator));
    return unique(found.filter((operator) => operator !== undefined)).slice(0, 16);
  },
  async fileServers(identity, relays) {
    const storing = async (urls: string[]) => {
      const infos = await Promise.all(urls.map(infoOf));
      return urls.filter((_, i) => infos[i]?.files !== undefined);
    };
    const homes = await homesOf(identity, relays).catch(() => undefined);
    const own = await storing([...(homes?.relays ?? []), ...(homes?.files ?? [])]);
    return own.length > 0 ? own : storing(relays);
  },

  publish,
  async upload(author, bytes, type, servers) {
    const cid = rawCid(bytes);
    // Relays go by what a file starts with, whatever it's said to be (spec 11 §2.1).
    const shown = typeOfBytes(bytes);
    let error: unknown = new AnkhError('no-servers', 'None of the relays stores files');
    for (const [i, server] of servers.entries()) {
      const files = (await infoOf(server))?.files;
      if (files && !takesType(files, shown)) {
        error = new AnkhError('unsupported-type', 'The relay takes no files of this type');
        continue;
      }
      try {
        await uploadTo(server, author, cid, bytes, shown);
        void Promise.allSettled(servers.slice(i + 1).map((url) => uploadTo(url, author, cid, bytes, shown)));
        return { url: fileAt(await relayClient(server).base(), cid), cid, size: bytes.length, type };
      } catch (e) {
        error = e;
      }
    }
    throw error;
  },
  async file({ url, cid, size, type, secret }, fallback = []) {
    const sent = secret === undefined ? size : encryptedFileSize(size);
    let error: unknown;
    const tried = new Set<string>();
    for (const where of [async () => url, ...fallback.map((server) => async () => fileAt(await relayClient(server).base({ signal: AbortSignal.timeout(PATIENCE_MS) }), cid))]) {
      try {
        const from = await where();
        if (tried.has(from)) continue;
        tried.add(from);
        if (!isRelayForAll(new URL('/', from).href)) fail('invalid', 'Files are fetched over https');
        const res = await fetch(from, { signal: AbortSignal.timeout(60_000), referrerPolicy: 'no-referrer', credentials: 'omit' });
        if (!res.ok) fail('unavailable', `The file's server answered ${res.status}`);
        const bytes = await readAtMost(res, sent);
        if (rawCid(bytes) !== cid) fail('invalid', 'The file is not the one its author named');
        const plain = secret === undefined ? bytes : decryptFile(secret, size, bytes);
        return new Blob([plain as Uint8Array<ArrayBuffer>], { type });
      } catch (e) {
        error = e;
      }
    }
    throw error;
  },
};

// ---------------------------------------------------------------------------

const following = new Map<number, AbortController>();
const RETRY_MS = [1_000, 60_000] as const;

/** Follows a query on every relay, until told to stop: new records only, each checked and once. */
function follow(id: number, { where, relays, as }: { where: object; relays: string[]; as?: string }): void {
  const stop = new AbortController();
  following.set(id, stop);
  const since = now();
  const seen = new Set<string>();
  for (const url of unique(relays)) {
    void (async () => {
      for (let wait: number = RETRY_MS[0]; !stop.signal.aborted; wait = Math.min(2 * wait, RETRY_MS[1])) {
        try {
          const auth = as === undefined ? undefined : await authFor(as, url, [RELAY_OPERATIONS.query]);
          await relayClient(url).follow({ where: { ...where, updated: { $gt: since } }, limit: 1 }, (record) => {
            if (seen.has(record.id)) return;
            void reader.check([record], url).then(([valid]) => {
              if (!valid || stop.signal.aborted || seen.has(valid.id)) return;
              seen.add(valid.id);
              post({ id, record: valid });
            }).catch(() => {});
          }, { auth, signal: stop.signal, live: () => (wait = RETRY_MS[0]) });
        } catch {
          // Asked again below, after a while.
        }
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    })();
  }
}

addEventListener('message', ({ data }: MessageEvent<ToWorker>) => {
  if ('answered' in data) {
    asked.get(data.answered)?.(data.answer);
    asked.delete(data.answered);
    return;
  }
  if ('unfollow' in data) {
    following.get(data.unfollow)?.abort();
    following.delete(data.unfollow);
    return;
  }
  if ('follow' in data) {
    follow(data.id, data.follow);
    return;
  }
  const { id, op, args } = data;
  void (async () => {
    try {
      post({ id, result: await (ops[op] as (...a: unknown[]) => unknown)(...args) });
    } catch (e) {
      const { code = 'failed', message, page } = e as Error & { code?: string; page?: string };
      post({ id, error: { code, message, ...(page === undefined ? {} : { page }) } });
    }
  })();
});
