// 14 §5.5 and kinds/connection-message.md#remote-signers: a signer on another
// device, over a connection. `RemoteSigner` is the client's side, which gives it
// the same function as any other transport, and `SignerHost` the signer's.

import { AnkhError, b64u, fail, isObject, timestamp } from './codec.ts';
import { randomBytes } from '@noble/hashes/utils.js';
import { authHeader, createAuth, RELAY_OPERATIONS } from './auth.ts';
import {
  Connection,
  CONNECTION_MESSAGE_MS,
  connectionRequestLocator,
  createConnectionRequest,
  createConnectionRecord,
  createConnectionSeeds,
  createPairingSecret,
  formatPairing,
  openConnectionRequest,
  parsePairing,
  type ConnectionRequest,
  type ConnectionState,
  type ConnectionIdentity,
  type ConnectionRecordOf,
  type ConnectionSeeds,
} from './connections.ts';
import { RelayClient, RelayError, workFor } from './client.ts';
import { CONNECTION_MESSAGE_KIND, CONNECTION_REQUEST_KIND, ENCRYPTION_KEY_KIND, SIGNING_KEY_KIND, standardKinds } from './kinds.ts';
import { createKeyRecord, type AnkhRecord } from './record.ts';
import type { AnkhSigner, SignerAnswer } from './signer.ts';
import { SignerError, type CallSigner } from './transports.ts';
import { validateRecord } from './validate.ts';
import { withWork, type Bits } from './work.ts';

/** How long to wait before opening a stream again, in milliseconds: at first, and at most. */
const RETRY_MS = [500, 30_000] as const;

export interface ConnectionOptions {
  /** Keeps what `state` has become. Called each time it changes. */
  save?: (state: ConnectionState) => void | Promise<void>;
  now?: () => number;
  fetch?: typeof fetch;
  /** Makes a connection's records. They're asked for together, so one that has threads can make each on its own. */
  createRecord?: (of: ConnectionRecordOf) => AnkhRecord | Promise<AnkhRecord>;
  /** What a connection's keys are made from, instead of new seeds. For tests. */
  createSeeds?: () => ConnectionSeeds;
}

const failure = (e: unknown) => (e instanceof AnkhError || e instanceof RelayError ? { code: 'unavailable', message: e.message } : { code: 'unavailable', message: (e as Error).message });

/** Settles once one of them does, or fails as the first did once all have. */
async function anyOf<T>(all: Promise<T>[]): Promise<T> {
  try {
    return await Promise.any(all);
  } catch (e) {
    throw (e as AggregateError).errors[0];
  }
}

/** One side of a connection, on its relays. */
class Line {
  readonly connection: Connection;
  readonly now: () => number;
  private readonly save: NonNullable<ConnectionOptions['save']>;
  private readonly relays: RelayClient[];
  private readonly theirKeys = new Map<string, Promise<AnkhRecord>>();
  /** The work each relay asks of auth records. */
  private readonly work = new Map<string, Bits>();
  private readonly seen = new Set<string>();

  constructor(state: ConnectionState, o: ConnectionOptions) {
    this.connection = new Connection(state);
    this.now = o.now ?? Date.now;
    this.save = o.save ?? (() => {});
    this.relays = state.relays.map((url) => new RelayClient(url, o.fetch));
  }

  get state() {
    return this.connection.state;
  }

  keep() {
    return this.save(this.state);
  }

  /** Publishes this side's connection identity, to whichever relays answer (kinds/connection-message.md#connection-identities). */
  async announce(): Promise<void> {
    await anyOf(this.relays.map((r) => this.introduce(r)));
  }

  private async introduce(relay: RelayClient): Promise<void> {
    const { me } = this.state;
    for (const record of [me.keyRecord, me.encryptionKeyRecord]) await this.publish(relay, record);
  }

  /** Publishes a record, with the work a relay asks for, if it's no more than a client does. */
  private async publish(relay: RelayClient, record: AnkhRecord): Promise<void> {
    try {
      await relay.publish(record, standardKinds);
    } catch (e) {
      const bits = e instanceof RelayError ? e.work() : undefined;
      if (!bits) throw e;
      await relay.publish(withWork(record, bits), standardKinds);
    }
  }

  /** Publishes one of this side's records to every relay. One is enough. */
  async send(record: AnkhRecord): Promise<void> {
    await anyOf(
      this.relays.map(async (r) => {
        for (let [sent, tries] = [record, 0]; ; tries++) {
          try {
            await r.publish(sent, standardKinds);
            return;
          } catch (e) {
            if (!(e instanceof RelayError) || tries === 3) throw e;
            const bits = e.work();
            if (e.code === 'key-missing') await this.introduce(r);
            else if (bits) sent = withWork(record, bits);
            else throw e;
          }
        }
      }),
    );
  }

  /** Sends a message to the other side. */
  async say(message: unknown): Promise<void> {
    const { state } = this;
    if (state.theirKey === undefined) state.theirKey = await this.encryptionKeyOf(state.them!);
    const before = state.sent;
    const record = this.connection.send(message, this.now());
    try {
      await this.send(record);
    } catch (e) {
      // What was sealed in one that no relay has, the other side will never know.
      if (before !== state.sent) state.sent = before;
      throw e;
    }
    await this.keep();
  }

  /** The first valid record that a relay has, of those that `query` finds. */
  private async find(query: unknown, valid: (e: AnkhRecord) => boolean, what: string): Promise<AnkhRecord> {
    return anyOf(
      this.relays.map(async (r) => {
        const found = (await r.query(query)).find(valid);
        return found ?? fail('not-found', `${r.url} doesn't have ${what}`);
      }),
    );
  }

  private async encryptionKeyOf(identity: string): Promise<string> {
    const e = await this.find(
      { where: { author: identity, kind: ENCRYPTION_KEY_KIND }, limit: 1 },
      (x) => x.author === identity && x.kind === ENCRYPTION_KEY_KIND && x.body.revoked === undefined && validateRecord(x).valid,
      'the other side\'s encryption key',
    );
    return e.body.publicKey as string;
  }

  /** Whether a record is what it says it is, and current (02 §8). */
  private async isValid(e: AnkhRecord): Promise<boolean> {
    if (typeof e.expires !== 'string' || Date.parse(e.expires) <= this.now() || e.key === null) return false;
    const id = `${e.author} ${e.key}`;
    let key = this.theirKeys.get(id);
    if (!key) {
      key = this.find({ where: { author: e.author, kind: SIGNING_KEY_KIND, slot: e.key } }, (x) => validateRecord(e, [x]).valid, 'the other side\'s key');
      this.theirKeys.set(id, key);
      key.catch(() => this.theirKeys.delete(id));
    }
    const v = validateRecord(e, [await key]);
    return v.valid && !('revoked' in v && v.revoked);
  }

  /** A pairing URI's request (kinds/connection-request.md#finding-it). */
  async request(identity: string, secret: string): Promise<ConnectionRequest> {
    const errors: unknown[] = [];
    for (const r of this.relays) {
      try {
        for (const e of await r.query({ where: { kind: CONNECTION_REQUEST_KIND, author: identity, 'body.locator': connectionRequestLocator(secret) } })) {
          if (e.author === identity && (await this.isValid(e))) return openConnectionRequest(e, identity, secret);
        }
      } catch (e) {
        errors.push(e);
      }
    }
    if (errors.length === this.relays.length) throw errors[0];
    return fail('invalid', 'the pairing link is no longer good: make a new one');
  }

  /** Hears the other side on every relay, until `signal`. `take` gets each message, and the record that brought it, once. */
  listen(take: (message: unknown, record: AnkhRecord) => void, signal: AbortSignal, accept?: (message: unknown) => boolean): void {
    // One at a time, in the order they came.
    let before = Promise.resolve();
    const hear = async (e: AnkhRecord) => {
      if (this.seen.has(e.id) || signal.aborted) return;
      if (e.kind !== CONNECTION_MESSAGE_KIND || (this.state.them !== undefined && e.author !== this.state.them)) return;
      if (!(await this.isValid(e)) || signal.aborted) return;
      this.seen.add(e.id);
      const messages = this.connection.receive(e, accept);
      if (messages.length === 0) return;
      await this.keep();
      for (const m of messages) take(m, e);
    };
    for (const r of this.relays) {
      const take = (e: AnkhRecord): void => {
        before = before.then(() => hear(e)).catch(() => {});
      };
      void this.follow(r, take, signal);
    }
  }

  private async follow(relay: RelayClient, take: (e: AnkhRecord) => void, signal: AbortSignal): Promise<void> {
    const { identity, signer } = this.connection.keys;
    for (let wait: number = RETRY_MS[0]; !signal.aborted; wait = Math.min(wait * 2, RETRY_MS[1])) {
      const { them } = this.state;
      const query = { where: { kind: CONNECTION_MESSAGE_KIND, 'body.to': identity, ...(them === undefined ? {} : { author: them }) }, limit: 100 };
      try {
        const auth = authHeader(createAuth({ author: identity, signer, url: relay.url, kinds: [RELAY_OPERATIONS.query], now: this.now(), bits: this.work.get(relay.url) }));
        await relay.follow(query, take, { auth, signal, live: () => (wait = RETRY_MS[0]) });
      } catch (e) {
        if (signal.aborted) return;
        const bits = e instanceof RelayError ? e.work() : undefined;
        if (e instanceof RelayError && e.code === 'key-missing') await this.introduce(relay).catch(() => {});
        else if (bits) {
          const before = this.work.get(relay.url);
          const more = Object.entries(bits).some(([alg, n]) => n > (before?.[alg] ?? 0));
          this.work.set(relay.url, bits);
          // With that done, at once.
          if (more) continue;
        }
        // Its token ended (09 §7): a new one, at once.
        else if (e instanceof RelayError && e.code === 'auth-required' && wait === RETRY_MS[0]) continue;
      }
      await new Promise<void>((done) => {
        const timer = setTimeout(done, wait);
        signal.addEventListener('abort', () => (clearTimeout(timer), done()), { once: true });
      });
    }
  }

  /** Ends this side of the connection: retires its signing key, so that relays refuse what's signed with it (kinds/connection-message.md#connection-identities). */
  async retire(): Promise<void> {
    const { root, signer } = this.connection.keys;
    const until = timestamp(this.now());
    const record = createKeyRecord({ root, key: signer.key, published: this.state.me.keyRecord.published, updated: until, until });
    await Promise.allSettled(this.relays.map((r) => this.publish(r, record)));
  }
}

/** A new identity for a connection, its records with the work that its relays say they ask. */
async function newConnection(relays: string[], now: number, o: ConnectionOptions): Promise<ConnectionIdentity> {
  const seeds = (o.createSeeds ?? createConnectionSeeds)();
  const updated = timestamp(now);
  const clients = relays.map((url) => new RelayClient(url, o.fetch));
  const make = async (which: ConnectionRecordOf['which']) => {
    const record = await (o.createRecord ?? createConnectionRecord)({ seeds, which, updated });
    return withWork(record, await workFor(record, clients, standardKinds));
  };
  const [keyRecord, encryptionKeyRecord] = await Promise.all([make('keyRecord'), make('encryptionKeyRecord')]);
  // The same object, as its keys are kept with it.
  return Object.assign(seeds, { keyRecord, encryptionKeyRecord });
}

const newState = async (role: ConnectionState['role'], relays: string[], now: number, o: ConnectionOptions): Promise<ConnectionState> => ({ role, me: await newConnection(relays, now, o), relays });

/** What `connect` gave over a connection (14 §3.1). */
export interface Connected {
  identity: string;
  keyRecord: AnkhRecord;
  methods: string[];
}

function connected(result: unknown): Connected {
  if (!isObject(result) || typeof result.identity !== 'string' || !isObject(result.keyRecord) || !Array.isArray(result.methods)) return fail('unavailable', 'the signer answered with no identity');
  const { identity, keyRecord } = result as unknown as Connected;
  if (keyRecord.author !== identity || keyRecord.kind !== SIGNING_KEY_KIND || !validateRecord(keyRecord).valid) fail('unavailable', 'the signer gave no valid key record');
  return result as unknown as Connected;
}

/** The client's side of a remote signer. Its streams are open only while it waits for an answer. */
export class RemoteSigner {
  private readonly line: Line;
  private readonly waiting = new Map<string, { resolve: (x: unknown) => void; reject: (e: Error) => void; secret?: string }>();
  private listening: AbortController | undefined;

  /** A connection that was paired before, from what `save` kept. */
  constructor(state: ConnectionState, o: ConnectionOptions = {}) {
    this.line = new Line(state, o);
  }

  get state(): ConnectionState {
    return this.line.state;
  }

  /** Makes an `ankh+signer:` URI for a signer to take. `connected` settles once one has, or with `unavailable` when the URI expires. */
  static async invite(relays: string[], params: Record<string, unknown>, o: ConnectionOptions = {}): Promise<{ uri: string; expires: string; remote: RemoteSigner; connected: Promise<Connected> }> {
    const now = (o.now ?? Date.now)();
    const remote = new RemoteSigner(await newState('client', relays, now, o), o);
    const { line } = remote;
    const { identity, signer } = line.connection.keys;
    const secret = createPairingSecret();
    const expires = timestamp(now + CONNECTION_MESSAGE_MS);
    const id = b64u.encode(randomBytes(12));
    const request = createConnectionRequest({ id, method: 'connect', params }, { author: identity, signer, secret, published: timestamp(now), expires });
    await line.announce();
    await line.send(request);
    return { uri: formatPairing({ protocol: 'signer', identity, relays, secret }), expires, remote, connected: remote.wait(id, secret, (m) => isObject(m) && m.id === id && m.secret === secret).then(connected) };
  }

  /** Asks the signer something, as every transport does. */
  readonly signer: CallSigner = ({ method, params }) => this.ask(method, params);

  private async ask(method: string, params: object): Promise<unknown> {
    const id = b64u.encode(randomBytes(12));
    const answer = this.wait(id);
    // It's awaited only once it has been sent.
    answer.catch(() => {});
    try {
      await this.line.say({ id, method, params });
    } catch (e) {
      this.settle(id, { error: failure(e) });
    }
    return answer;
  }

  private wait(id: string, secret?: string, accept?: (message: unknown) => boolean): Promise<unknown> {
    if (!this.listening) {
      this.listening = new AbortController();
      this.line.listen((m) => {
        if (!isObject(m) || typeof m.id !== 'string') return;
        const w = this.waiting.get(m.id);
        // Whoever answers a pairing URI shows its secret.
        if (w && (w.secret === undefined || w.secret === m.secret)) this.settle(m.id, m as unknown as SignerAnswer);
      }, this.listening.signal, accept);
    }
    const timer = setTimeout(() => this.settle(id, { error: { code: 'unavailable', message: 'the signer didn\'t answer' } }), CONNECTION_MESSAGE_MS);
    return new Promise((resolve, reject) => {
      const done = <T>(f: (x: T) => void) => (x: T) => (clearTimeout(timer), f(x));
      this.waiting.set(id, { resolve: done(resolve), reject: done(reject), secret });
    });
  }

  private settle(id: string, answer: SignerAnswer): void {
    const w = this.waiting.get(id);
    if (!w) return;
    this.waiting.delete(id);
    if (this.waiting.size === 0) this.stop();
    if (isObject((answer as { error?: unknown }).error)) w.reject(new SignerError((answer as { error: { code: string } }).error));
    else w.resolve((answer as { result: unknown }).result);
  }

  private stop() {
    this.listening?.abort();
    this.listening = undefined;
  }

  /** Stops waiting. What was asked fails with `unavailable`. */
  close(): void {
    for (const id of [...this.waiting.keys()]) this.settle(id, { error: { code: 'unavailable', message: 'the connection closed' } });
    this.stop();
  }

  /** Ends the connection, for good. */
  async end(): Promise<void> {
    this.close();
    await this.line.retire();
  }
}

/** A connection as the signer keeps it, with what it answered. */
export interface HostState extends ConnectionState {
  /** The ids of the requests answered, and when each may be forgotten, as relays give them again. */
  answered?: Record<string, string>;
}

/** The signer's side of a connection to one client. */
export class SignerHost {
  private readonly line: Line;
  private readonly signer: AnkhSigner;
  private readonly stopped = new AbortController();
  /** What the signer knows the client by (14 §5.1). */
  readonly name: string;

  constructor(state: HostState, signer: AnkhSigner, o: ConnectionOptions = {}) {
    this.line = new Line(state, o);
    this.signer = signer;
    this.name = SignerHost.nameOf(state);
  }

  /** The client name of a connection: this side's connection identity, which no other connection has. */
  static nameOf(state: ConnectionState): string {
    return `connection:${state.me.keyRecord.author}`;
  }

  get state(): HostState {
    return this.line.state;
  }

  /** Takes a client's `ankh+signer:` URI: asks the user what it asks for, and answers. Undefined if they declined. */
  static async accept(uri: string, signer: AnkhSigner, o: ConnectionOptions = {}): Promise<SignerHost | undefined> {
    const p = parsePairing(uri);
    if (p.protocol !== 'signer') fail('invalid', 'not a pairing link for signers: one starts with ankh+signer:');
    const host = new SignerHost({ ...(await newState('service', p.relays, (o.now ?? Date.now)(), o)), them: p.identity }, signer, o);
    const request = await host.line.request(p.identity, p.secret);
    if (request.method !== 'connect') fail('invalid', 'the app asked for something other than to connect');
    await host.line.announce();
    const answer = await signer.answer({ name: host.name }, request);
    await host.line.say({ id: request.id, ...answer, secret: p.secret });
    if ('error' in answer) {
      await host.end();
      return undefined;
    }
    host.start();
    return host;
  }

  /** Answers what the client asks, from now until `stop`. */
  start(): void {
    this.line.listen((m) => void this.answer(m), this.stopped.signal);
  }

  private readonly answering = new Set<string>();

  private async answer(m: unknown): Promise<void> {
    if (!isObject(m) || typeof m.id !== 'string') return;
    const { id } = m;
    const { state } = this;
    if (this.answering.has(id) || Object.hasOwn(state.answered ?? {}, id)) return;
    this.answering.add(id);
    const answer = await this.signer.answer({ name: this.name }, m);
    if (this.stopped.signal.aborted) return;
    try {
      await this.line.say({ id, ...answer });
    } catch (e) {
      // Too long for a connection (14 §2.1) or not JSON that 05 §1 allows, or no relay took it: then it's asked again, or not.
      if (!(e instanceof AnkhError && e.code === 'invalid')) return void this.answering.delete(id);
      await this.line.say({ id, error: { code: 'unsupported', message: 'the answer is too long for a connection, or not JSON that can go over one' } }).catch(() => {});
    }
    const now = timestamp(this.line.now());
    state.answered = Object.fromEntries([...Object.entries(state.answered ?? {}).filter(([, until]) => until > now), [id, timestamp(this.line.now() + 2 * CONNECTION_MESSAGE_MS)]]);
    await this.line.keep();
  }

  stop(): void {
    this.stopped.abort();
  }

  /** Ends the connection, for good. */
  async end(): Promise<void> {
    this.stop();
    await this.line.retire();
  }
}

