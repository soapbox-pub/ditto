// 13: a signer, with the methods that every one has. It knows nothing of how
// it's reached: transports.ts carries the requests, and says who they're from.

import { CONTEXT, keySlot, type Signer as SigningKey } from './algs.ts';
import { AnkhError, b64u, byteLength, cidOf, fail, isCid, isObject, timestamp } from './codec.ts';
import { deriveSecret } from './derive.ts';
import { decryptRecord, type DecapsulationKeys } from './encrypted.ts';
import { AUTH_KIND, checkValue, isRootSigned, isSealable, valueAt, type Definition } from './kinds.ts';
import { keyAllows, resolveKey } from './keys.ts';
import { readDefinition, readDefinitions } from './publish.ts';
import { checkEnvelope, checkMembers, checkRecord, deletedTargets, KindMissing, type AnkhRecord } from './record.ts';
import { validateRecord } from './validate.ts';

/** 14 §2.1: the longest message every signer and client takes, in bytes. */
export const MAX_MESSAGE_BYTES = 262_144;
/** 14 §2.3: the most bytes of definitions in a request. */
const MAX_DEFINITIONS_BYTES = 65_536;
/** 14 §4: how many permissions count. */
const MAX_PERMISSIONS = 100;

/** 14 §2.1: a request, without the `id` that a transport tells it from others by. */
export interface SignerRequest {
  method: string;
  params: object;
}

/** 14 §2.2: an error, the same over every transport. */
export interface SignerFailure {
  code: string;
  message?: string;
  /** With `key-changed`: the right key. */
  key?: string;
}

export type SignerAnswer = { result: unknown } | { error: SignerFailure };

/** Who a request is from, by the transport alone (14 §5.1). */
export interface SignerClient {
  /** The client name, which its identities and permissions are kept under. */
  name: string;
  /** What `derive` keeps its secrets under (14 §3.5). Absent: the origin of the `client.url` it gave. */
  namespace?: string;
}

export interface Permission {
  method: string;
  kind?: string;
  slot?: string;
  body?: Record<string, unknown>;
  info?: string;
}

/** An identity that a signer signs for. */
export interface Held {
  identity: string;
  signer: SigningKey;
  /** The current versions of its key records. */
  keyRecords: AnkhRecord[];
  derivationKey?: Uint8Array;
  secrets?: DecapsulationKeys;
}

/** What the user is asked, beyond `connect`. */
export interface Question {
  client: string;
  method: 'sign' | 'decrypt' | 'derive';
  identity: string;
  /** The names of the kinds signed or decrypted. */
  kinds: string[];
  /** What the kind's `scope` leads to in the record (03 §3.10). */
  scope: Record<string, unknown>;
  /** How many records and addresses it deletes. */
  deletes: number;
  info?: string;
  /** With `sign`: the whole record, but for its signature. */
  record?: AnkhRecord;
}

/** What each client holds, by its name and then by identity: what a signer keeps of them. */
export type Grants = Map<string, Map<string, { permissions: Permission[]; url?: string }>>;

/** The user. */
export interface User {
  /** Picks an identity and which permissions to allow, or declines. */
  connect(asked: { client: string; claims: Record<string, unknown>; permissions: Permission[] }): Promise<{ identity: string; permissions: Permission[] } | undefined>;
  allow(question: Question): Promise<boolean>;
}

/** The key a client expected isn't the one that signs (14 §2.2). */
class KeyChanged extends AnkhError {
  readonly key: string;
  constructor(key: string) {
    super('key-changed', 'another key signs now');
    this.key = key;
  }
}

const isString = (x: unknown): x is string => typeof x === 'string';
const same = (a: unknown, b: unknown) => cidOf({ v: a }) === cidOf({ v: b });

/** 14 §4: the permissions among those asked for that count, as they count. */
export function readPermissions(asked: unknown[], lookup: (kind: string) => Definition | undefined): Permission[] {
  const out: Permission[] = [];
  for (const p of asked.slice(0, MAX_PERMISSIONS)) {
    const read = isObject(p) ? readPermission(p, lookup) : undefined;
    if (read && !out.some((x) => same(x, read))) out.push(read);
  }
  return out;
}

function readPermission(p: Record<string, unknown>, lookup: (kind: string) => Definition | undefined): Permission | undefined {
  if (p.method === 'derive') return p.info === undefined ? { method: 'derive' } : isString(p.info) ? { method: 'derive', info: p.info } : undefined;
  const d = isCid(p.kind) ? lookup(p.kind) : undefined;
  if (!d) return undefined;
  const kind = p.kind as string;
  if (p.method === 'decrypt') return isSealable(d) || Object.values(d.body.fields).some((t) => t.type === 'encrypted') ? { method: 'decrypt', kind } : undefined;
  if (p.method !== 'sign' || isRootSigned(d)) return undefined;
  const out: Permission = { method: 'sign', kind };
  const scoped = (path: string, v: unknown) => {
    const type = path === 'slot' ? d.slot : d.body.fields[path.slice('body.'.length)];
    if (!d.scope?.includes(path) || !type) return false;
    try {
      checkValue(type, v, path, d.types);
      return true;
    } catch {
      return false;
    }
  };
  if (p.slot !== undefined) {
    if (!scoped('slot', p.slot)) return undefined;
    out.slot = p.slot as string;
  }
  if (p.body !== undefined) {
    if (!isObject(p.body) || !Object.entries(p.body).every(([f, v]) => scoped(`body.${f}`, v))) return undefined;
    out.body = p.body;
  }
  // Without a service, it would let the client sign in anywhere (09 §6).
  if (kind === AUTH_KIND && out.body?.url === undefined) return undefined;
  return out;
}

/** 14 §4: does a permission to sign take in this record? */
function covers(p: Permission, e: AnkhRecord): boolean {
  if (p.method !== 'sign' || p.kind !== e.kind) return false;
  if (p.slot !== undefined && p.slot !== e.slot) return false;
  return Object.entries(p.body ?? {}).every(([f, v]) => Object.hasOwn(e.body, f) && same(v, e.body[f]));
}

/** 14 §2.3: the definitions a request came with, and the kinds that it took. */
function definitionsOf(given: unknown) {
  const list = given ?? [];
  if (!Array.isArray(list)) fail('invalid', 'definitions must be an array');
  if (byteLength(list) > MAX_DEFINITIONS_BYTES) fail('invalid', `definitions: more than ${MAX_DEFINITIONS_BYTES} bytes`);
  const map = readDefinitions(list as unknown[]);
  const used = new Set<string>();
  return {
    lookup: (kind: string) => {
      used.add(kind);
      return map.get(kind);
    },
    /** Refuses one that the request lacks, or doesn't need. */
    exact: () => {
      for (const kind of used) if (!map.has(kind)) throw new KindMissing(kind);
      for (const kind of map.keys()) if (!used.has(kind)) fail('invalid', `definitions: the request doesn't need that of ${kind}`);
    },
  };
}

const TEMPLATE = ['author', 'key', 'kind', 'published', 'updated', 'slot', 'expires', 'client', 'source', 'body'];

export class AnkhSigner {
  private readonly clients: Grants;
  private readonly identities: Held[];
  private readonly user: User;
  private readonly now: () => number;

  /** `clients` is what was kept from before, and is kept up to date. */
  constructor(identities: Held[], user: User, now: () => number = Date.now, clients: Grants = new Map()) {
    this.clients = clients;
    this.identities = identities;
    this.user = user;
    this.now = now;
  }

  /** Answers a request, whoever carried it. */
  async answer(client: SignerClient, request: unknown): Promise<SignerAnswer> {
    try {
      if (!isObject(request) || !isString(request.method) || !isObject(request.params)) return fail('invalid', 'a request has a method, a string, and params, an object');
      return { result: await this.run(client, request.method, request.params) };
    } catch (e) {
      if (e instanceof KeyChanged) return { error: { code: e.code, message: e.message, key: e.key } };
      if (e instanceof KindMissing) return { error: { code: 'invalid', message: `definitions lacks that of ${e.kind}, which must be sent whether or not the signer has it` } };
      if (e instanceof AnkhError) return { error: { code: e.code, message: e.message } };
      return { error: { code: 'unavailable', message: 'the signer failed' } };
    }
  }

  private async run(client: SignerClient, method: string, params: Record<string, unknown>): Promise<unknown> {
    if (method === 'connect') return this.connect(client, params);
    const run = new Map([['disconnect', this.disconnect], ['sign', this.sign], ['decrypt', this.decrypt], ['derive', this.derive]]).get(method);
    if (!run) return fail('unsupported', `no method ${method}`);
    if (!isString(params.identity)) return fail('invalid', 'identity must be a string');
    const held = this.identities.find((x) => x.identity === params.identity);
    if (!held || !this.clients.get(client.name)?.has(held.identity)) return fail('not-found', 'the client doesn\'t hold this identity');
    return run.call(this, client, held, params);
  }

  /** 14 §3.1 */
  private async connect({ name }: SignerClient, params: Record<string, unknown>): Promise<unknown> {
    const { permissions = [], client = {} } = params;
    if (!Array.isArray(permissions)) return fail('invalid', 'permissions must be an array');
    if (!isObject(client) || ['name', 'url', 'image'].some((m) => client[m] !== undefined && !isString(client[m]))) return fail('invalid', 'client: name, url and image are strings');
    const definitions = definitionsOf(params.definitions);
    for (const p of permissions) if (isObject(p) && isCid(p.kind)) definitions.lookup(p.kind);
    definitions.exact();
    const picked = await this.user.connect({ client: name, claims: client, permissions: readPermissions(permissions, definitions.lookup) });
    const held = picked && this.identities.find((x) => x.identity === picked.identity);
    if (!held) return fail('not-allowed', 'the user declined');
    const key = keySlot(held.identity, held.signer.key, held.signer.allow);
    const keyRecord = held.keyRecords.find((r) => r.slot === key);
    if (!keyRecord) return fail('unavailable', 'the key has no record');
    const mine = this.clients.get(name) ?? new Map();
    this.clients.set(name, mine.set(held.identity, { permissions: picked.permissions, url: client.url as string | undefined }));
    return { identity: held.identity, keyRecord, methods: [] };
  }

  /** 14 §3.2 */
  private async disconnect({ name }: SignerClient, held: Held): Promise<unknown> {
    this.clients.get(name)!.delete(held.identity);
    return true;
  }

  /** 14 §3.3 */
  private async sign(client: SignerClient, held: Held, params: Record<string, unknown>): Promise<unknown> {
    const { record: template } = params;
    if (!isObject(template)) return fail('invalid', 'record must be an object');
    for (const m of ['id', 'work', 'sig']) if (m in template) fail('invalid', `record: a template has no ${m}`);
    checkMembers(template, TEMPLATE, 'record');
    if (template.author !== undefined && template.author !== held.identity) fail('invalid', 'author: not the identity that signs');
    const key = keySlot(held.identity, held.signer.key, held.signer.allow);
    const fields = { ...template, author: held.identity, key: template.key ?? key };
    // As it will be, but for the signature.
    const record = checkEnvelope({ ...fields, id: cidOf(fields), sig: '' });
    if (isObject(params.definition) && byteLength(params.definition) > MAX_DEFINITIONS_BYTES) fail('invalid', `definition: more than ${MAX_DEFINITIONS_BYTES} bytes`);
    const d = readDefinition(params.definition, record.kind);
    if (isRootSigned(d)) fail('invalid', `records of kind ${d.name} are signed by the root, which a client can't ask for`);
    checkRecord(record, () => d);
    const state = resolveKey(held.identity, key, held.keyRecords);
    if (!state || state.revoked || (state.until !== undefined && state.until < timestamp(this.now())) || !keyAllows(state, record, d)) return fail('unavailable', 'no key can sign this record');
    if (record.key !== key) throw new KeyChanged(key);

    const deleted = deletedTargets(record, d);
    if (!this.permissions(client, held).some((p) => covers(p, record))) {
      const scope = Object.fromEntries((d.scope ?? []).map((path) => [path, valueAt(path, record)] as const).filter(([, v]) => v !== undefined));
      await this.ask({ client: client.name, method: 'sign', identity: held.identity, kinds: [d.name], scope, deletes: deleted.ids.length + deleted.addresses.length, record });
    }
    const signed = { ...record, sig: held.signer.sign(record.id, CONTEXT.record) };
    const valid = validateRecord(signed, held.keyRecords, () => d);
    return valid.valid ? signed : fail('invalid', valid.reason);
  }

  /** 14 §3.4 */
  private async decrypt(client: SignerClient, held: Held, params: Record<string, unknown>): Promise<unknown> {
    const { record } = params;
    if (!isObject(record) || !isString(record.author) || !isString(record.kind) || !isObject(record.body)) return fail('invalid', 'record must be an object with author, kind and body');
    const { lookup } = definitionsOf(params.definitions);
    const opened = decryptRecord(record as { author: string; kind: string; body: Record<string, unknown> }, lookup, held.identity, held.secrets ?? (() => undefined));
    const allowed = this.permissions(client, held);
    if (!opened.kinds.every((kind) => allowed.some((p) => p.method === 'decrypt' && p.kind === kind)))
      await this.ask({ client: client.name, method: 'decrypt', identity: held.identity, kinds: opened.kinds.map((k) => lookup(k)!.name), scope: {}, deletes: 0 });
    return { fields: opened.fields };
  }

  /** 14 §3.5 */
  private async derive(client: SignerClient, held: Held, params: Record<string, unknown>): Promise<unknown> {
    if (!held.derivationKey) return fail('unsupported', 'this signer has no derivation key for the identity');
    const { url } = this.clients.get(client.name)!.get(held.identity)!;
    const namespace = client.namespace ?? (url !== undefined && URL.canParse(url) ? new URL(url).origin : 'null');
    if (namespace === 'null') return fail('invalid', 'derive takes a client.url with an origin, given to connect');
    const secret = deriveSecret(held.derivationKey, namespace, params.info);
    const info = params.info as string;
    if (!this.permissions(client, held).some((p) => p.method === 'derive' && (p.info === undefined || p.info === info)))
      await this.ask({ client: client.name, method: 'derive', identity: held.identity, kinds: [], scope: {}, deletes: 0, info });
    return b64u.encode(secret);
  }

  private permissions(client: SignerClient, held: Held): Permission[] {
    return this.clients.get(client.name)!.get(held.identity)!.permissions;
  }

  private async ask(q: Question): Promise<void> {
    if (!(await this.user.allow(q))) fail('not-allowed', 'the user declined');
  }
}
