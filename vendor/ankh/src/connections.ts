// kinds/connection-message.md: an encrypted pipe between two programs over relays:
// each side's identity for it, the URI that pairs them, and what they send. And
// kinds/connection-request.md: what an app that shows a pairing URI asks for,
// left on the connection's relays, encrypted under the URI's secret. Nothing here
// talks to a relay: remote.ts does.

import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { isRelayUrl } from './address.ts';
import { createSigningKey, isIdentity, KEM_SEED_LENGTH, kemKeyPair, keySlot, ROOT_SEED_LENGTH, signer, type KemKeyPair, type RootSigner, type Signer } from './algs.ts';
import { AnkhError, b64u, canonical, concat, encodeSlot, fail, isObject, parseJson, timestamp, utf8 } from './codec.ts';
import { CONNECTION_MESSAGE_KIND, CONNECTION_REQUEST_KIND, ENCRYPTION_KEY_KIND } from './kinds.ts';
import { createKeyRecord, createRecord, type AnkhRecord, type Body } from './record.ts';
import { box, padded, sealShared, unbox, unpadded, unsealShared } from './sealed.ts';

/** 14 §2.1: the longest message over a connection, in bytes. */
export const MAX_CONNECTION_MESSAGE_BYTES = 32_768;
/** kinds/connection-message.md: how long a message lasts, in milliseconds. */
export const CONNECTION_MESSAGE_MS = 10 * 60 * 1000;

/** 14 §2.1: a request, as signers' and connections' messages have it. */
export interface ConnectionRequest {
  id: string;
  method: string;
  params: Record<string, unknown>;
}

function secretBytes(secret: string): Uint8Array {
  const bytes = b64u.decode(secret, 'secret');
  if (bytes.length !== 32) fail('invalid', 'secret: a pairing URI\'s is 32 bytes');
  return bytes;
}

const derived = (secret: string, what: 'locator' | 'key') =>
  hkdf(sha256, secretBytes(secret), undefined, utf8(`ankh/v1/connection/request/${what}`), 32);

/** kinds/connection-request.md: where the request of the pairing URI with this secret is. */
export function connectionRequestLocator(secret: string): string {
  return b64u.encode(derived(secret, 'locator'));
}

const aadOf = (author: string, locator: string) => utf8(canonical({ author, locator }));

/** kinds/connection-request.md: a client's opening request, for whoever has its pairing URI. `salt` is for test vectors only. */
export function createConnectionRequest(request: ConnectionRequest, o: { author: string; signer: Signer; secret: string; published: string; expires: string; salt?: Uint8Array }): AnkhRecord {
  const locator = connectionRequestLocator(o.secret);
  return createRecord({
    author: o.author,
    signer: o.signer,
    kind: CONNECTION_REQUEST_KIND,
    published: o.published,
    expires: o.expires,
    body: { locator, ciphertext: b64u.encode(box(derived(o.secret, 'key'), aadOf(o.author, locator), padded(request), o.salt)) },
  });
}

/**
 * kinds/connection-request.md: the request in a record found by a pairing URI,
 * whose identity and secret these are. The record is validated as any other
 * (02 §8), and its `expires` checked, by whoever calls this.
 */
export function openConnectionRequest(e: AnkhRecord, identity: string, secret: string): ConnectionRequest {
  if (e.kind !== CONNECTION_REQUEST_KIND) fail('invalid', 'not a connection request');
  if (e.author !== identity) fail('invalid', 'author: not the identity in the pairing URI');
  const locator = connectionRequestLocator(secret);
  const path = 'body.ciphertext';
  const plaintext = e.body.locator === locator ? unbox(derived(secret, 'key'), aadOf(e.author, locator), b64u.decode(e.body.ciphertext, path)) : undefined;
  if (plaintext === undefined) return fail('invalid', `${path}: doesn't open with this pairing URI's secret`);
  const r = unpadded(plaintext, path);
  if (!isObject(r) || typeof r.id !== 'string' || typeof r.method !== 'string' || !isObject(r.params)) return fail('invalid', `${path}: holds no request`);
  return r as unknown as ConnectionRequest;
}

// ---------------------------------------------------------------------------
// Pairing (kinds/connection-message.md#pairing)

/** A pairing URI's parts. */
export interface Pairing {
  /** What the client that shows it needs a service of. */
  protocol: string;
  /** The client's connection identity. */
  identity: string;
  relays: string[];
  secret: string;
}

export function formatPairing({ protocol, identity, relays, secret }: Pairing): string {
  const parameters = [...relays.map((r) => `relay=${encodeSlot(r)}`), `secret=${secret}`];
  return `ankh+${protocol}:${identity}?${parameters.join('&')}`;
}

/** In any encoding, as what a link passes through may write it anew. */
function percentDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return fail('invalid', 'the pairing link isn\'t percent-encoded');
  }
}

/** The parts of a pairing URI. Throws `invalid:` for anything else. */
export function parsePairing(uri: string): Pairing {
  const m = /^ankh\+([a-z0-9-]+):([^?]+)\?(.*)$/s.exec(uri.trim());
  if (!m) return fail('invalid', 'not a pairing link: one starts with ankh+');
  const [, protocol, identity, search] = m as unknown as [string, string, string, string];
  if (!isIdentity(identity)) fail('invalid', 'the pairing link names no identity');
  const values = (name: string) =>
    search.split('&').flatMap((p) => (p.startsWith(`${name}=`) ? [percentDecode(p.slice(name.length + 1))] : []));
  const relays = [...new Set(values('relay'))];
  if (relays.length === 0 || !relays.every(isRelayUrl)) fail('invalid', 'the pairing link has no relay, or one whose URL isn\'t a relay\'s');
  const secret = values('secret')[0] ?? fail('invalid', 'the pairing link has no secret');
  secretBytes(secret);
  return { protocol, identity, relays, secret };
}

/** A pairing URI's secret. */
export const createPairingSecret = () => b64u.encode(randomBytes(32));

// ---------------------------------------------------------------------------
// Connection identities (kinds/connection-message.md#connection-identities)

/** One side's identity for one connection, as it's kept: the seeds of its root and encryption key and its private signing key, in base64url, and the records it publishes. */
export interface ConnectionIdentity {
  root: string;
  signing: string;
  encryption: string;
  keyRecord: AnkhRecord;
  encryptionKeyRecord: AnkhRecord;
}

/** A connection's keys. */
export interface ConnectionKeys {
  identity: string;
  root: RootSigner;
  signer: Signer;
  kem: KemKeyPair;
}

export function connectionKeys(c: ConnectionSeeds): ConnectionKeys {
  const known = keysOf.get(c);
  if (known) return known;
  const root = signer('slh128s', b64u.decode(c.root));
  const keys = { identity: root.identity, root, signer: signer('falcon512', b64u.decode(c.signing)), kem: kemKeyPair(b64u.decode(c.encryption)) };
  keysOf.set(c, keys);
  return keys;
}
/** The keys of seeds that are still in use, as a root's take a while to make. */
const keysOf = new WeakMap<ConnectionSeeds, ConnectionKeys>();

/** A record of an encryption key (06 §1), signed by the root. */
export function createEncryptionKeyRecord(root: RootSigner, key: string, updated: string): AnkhRecord {
  return createRecord({ author: root.identity, signer: root, kind: ENCRYPTION_KEY_KIND, slot: keySlot(root.identity, key), updated, body: { publicKey: key } });
}

/** The seeds of a connection, which its records are made from. */
export type ConnectionSeeds = Pick<ConnectionIdentity, 'root' | 'signing' | 'encryption'>;

export const createConnectionSeeds = (): ConnectionSeeds => ({ root: b64u.encode(randomBytes(ROOT_SEED_LENGTH)), signing: b64u.encode(createSigningKey()), encryption: b64u.encode(randomBytes(KEM_SEED_LENGTH)) });

/** One of the records that a connection publishes. */
export interface ConnectionRecordOf {
  seeds: ConnectionSeeds;
  which: 'keyRecord' | 'encryptionKeyRecord';
  updated: string;
}

/** Makes one of a connection's records. It takes a second or more, as its root signs. */
export function createConnectionRecord({ seeds, which, updated }: ConnectionRecordOf): AnkhRecord {
  const { root, signer: { key }, kem } = connectionKeys(seeds);
  return which === 'keyRecord' ? createKeyRecord({ root, key, updated }) : createEncryptionKeyRecord(root, kem.key, updated);
}

/** A new identity, for one connection alone. It takes seconds, as its root signs twice. */
export function createConnectionIdentity(now: number): ConnectionIdentity {
  const seeds = createConnectionSeeds();
  const updated = timestamp(now);
  return Object.assign(seeds, { keyRecord: createConnectionRecord({ seeds, which: 'keyRecord', updated }), encryptionKeyRecord: createConnectionRecord({ seeds, which: 'encryptionKeyRecord', updated }) });
}

// ---------------------------------------------------------------------------
// What goes over a connection (kinds/connection-message.md#encryption)

/** A connection as one side keeps it, as JSON. */
export interface ConnectionState {
  role: 'client' | 'service';
  me: ConnectionIdentity;
  relays: string[];
  /** The other side's connection identity, once it's known. */
  them?: string;
  /** The other side's encryption key, once it's fetched. */
  theirKey?: string;
  /** This side's last sealed message: its shared secret, when it expires, and whether the other side has been heard from since. */
  sent?: { ss: string; expires: string; heard?: true };
  /** The other side's last sealed message: its shared secret, and when it was made. */
  received?: { ss: string; at: string };
}

const CONNECTION_CONTEXT = 'ankh/v1/connection';

/** Encrypts and decrypts one side of a connection, and keeps `state` up to date. */
export class Connection {
  readonly state: ConnectionState;
  readonly keys: ConnectionKeys;
  /** Boxes that came before the sealed message they need. */
  private held: AnkhRecord[] = [];

  constructor(state: ConnectionState, keys: ConnectionKeys = connectionKeys(state.me)) {
    this.state = state;
    this.keys = keys;
  }

  /** Each side's half of the session key. */
  private half(of: 'client' | 'service'): Uint8Array | undefined {
    const { role, sent, received } = this.state;
    if (!sent || !received) return undefined;
    const [client, service] = role === 'client' ? [sent, received] : [received, sent];
    const k = hkdf(sha256, concat(b64u.decode(client.ss), b64u.decode(service.ss)), undefined, utf8('ankh/v1/connection/session'), 64);
    return of === 'client' ? k.slice(0, 32) : k.slice(32);
  }

  /** The record that carries a message. It's sealed if it's this side's first, or if the last sealed one expired unanswered. `random` and `salt` are for test vectors only. */
  send(message: unknown, now: number, o: { random?: Uint8Array; salt?: Uint8Array } = {}): AnkhRecord {
    const m = utf8(JSON.stringify(message));
    if (m.length > MAX_CONNECTION_MESSAGE_BYTES) fail('invalid', `a message over a connection is at most ${MAX_CONNECTION_MESSAGE_BYTES} bytes`);
    // The other side ignores what 05 §1 doesn't allow, so it's refused here, where it can be told.
    parseJson(m);
    const { state, keys } = this;
    const [author, to] = [keys.identity, state.them ?? fail('invalid', 'the other side isn\'t known yet')];
    const [published, expires] = [timestamp(now), timestamp(now + CONNECTION_MESSAGE_MS)];
    const { sent } = state;
    let body: Body;
    if (!sent || (!sent.heard && sent.expires <= published)) {
      const ek = state.theirKey ?? fail('invalid', 'the other side\'s encryption key isn\'t known yet');
      const key = keySlot(to, ek);
      const { bytes, ss } = sealShared(ek, CONNECTION_CONTEXT, utf8(canonical({ author, key, to })), m, o.random);
      state.sent = { ss: b64u.encode(ss), expires };
      body = { to, key, ciphertext: b64u.encode(bytes) };
    } else {
      const k = this.half(state.role) ?? fail('unavailable', 'the other side hasn\'t answered yet');
      body = { to, ciphertext: b64u.encode(box(k, utf8(canonical({ author, to })), m, o.salt)) };
    }
    return createRecord({ author, signer: keys.signer, kind: CONNECTION_MESSAGE_KIND, published, expires, body });
  }

  /**
   * The messages that a record brings: none if it isn't for this side or
   * won't open, and more than one if others waited for it. The record is
   * validated as any other (02 §8), and its `expires` checked, by whoever
   * calls this. Until `them` is known, a sealed message may be from anyone:
   * `accept` says whether it's from the other side, which it then is.
   */
  receive(e: AnkhRecord, accept: (message: unknown) => boolean = () => false): unknown[] {
    const { state, keys } = this;
    const { author } = e;
    const { to, key, ciphertext } = e.body as { to: string; key?: string; ciphertext: string };
    if (e.kind !== CONNECTION_MESSAGE_KIND || to !== keys.identity || (state.them !== undefined && author !== state.them)) return [];
    if (key === undefined) {
      const message = this.unboxed(e);
      if (message === undefined && !this.held.some((x) => x.id === e.id)) this.held = [...this.held, e].slice(-32);
      return message === undefined ? [] : [message];
    }
    // The last sealed one counts, so one from before that comes again changes nothing.
    if (key !== keySlot(to, keys.kem.key) || (state.received && e.published <= state.received.at)) return [];
    const opened = quietly(() => unsealShared(keys.kem.secretKey, CONNECTION_CONTEXT, utf8(canonical({ author, key, to })), b64u.decode(ciphertext)));
    const message = opened && parsed(opened.m);
    if (!opened || message === undefined || (state.them === undefined && !accept(message))) return [];
    state.them = author;
    state.received = { ss: b64u.encode(opened.ss), at: e.published };
    if (state.sent) state.sent.heard = true;
    const held = this.held;
    this.held = [];
    return [message, ...held.flatMap((x) => this.receive(x))];
  }

  private unboxed(e: AnkhRecord): unknown {
    const k = this.half(this.state.role === 'client' ? 'service' : 'client');
    if (!k) return undefined;
    const { to, ciphertext } = e.body as { to: string; ciphertext: string };
    const m = quietly(() => unbox(k, utf8(canonical({ author: e.author, to })), b64u.decode(ciphertext)));
    if (m) this.state.sent!.heard = true;
    return m && parsed(m);
  }
}

/** What `f` gives, or undefined if it's of a form this version can't open. */
function quietly<T>(f: () => T): T | undefined {
  try {
    return f();
  } catch (e) {
    if (e instanceof AnkhError) return undefined;
    throw e;
  }
}

/** A message's JSON, or undefined if it's none that 05 §1 allows. */
function parsed(m: Uint8Array): unknown {
  try {
    return parseJson(m);
  } catch {
    return undefined;
  }
}
