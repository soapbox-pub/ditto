// 03, 04, 07 §4 and 08: kinds, storing versions, conflicts, expiration,
// deletion, queries and counts.
//
// A store with the rules a relay (or a client's local database) follows. It
// keeps what it holds in a backend (see backend.ts): in memory by default, or
// a database. It has the protocol's own kinds built in, and learns others from their
// definitions, which come with records published (07 §2). `put` stores records that have already been validated (02 §8);
// `publish` validates and stores in one step; `receive` does the same for a request to publish, as a relay takes it.

import { didMethod, keyTypeName, MULTICODEC_NAME, NOBODY, parseKey, rootOf } from './algs.ts';
import { AnkhError, b64u, canonical, cidType, fail, isCid, isObject, isTimestamp, timestamp, utf8 } from './codec.ts';
import { compareEntries, splitEntries, type Entry, type SplitCount } from './sync.ts';
import { formatAddress, parseAddress } from './address.ts';
import { addressOf, checkEnvelope, deletedTargets, isAddressable, isSigned, revocationOf, sizeOf, timeOf, sinceOf, uriOf, type AnkhRecord, type Deleted } from './record.ts';
import { acceptsRecord, resolveKey, type KeyState } from './keys.ts';
import {
  checkDefinition,
  canDelete,
  indexedBody,
  PROTOCOL_DEFINITIONS,
  definitionBytes,
  definitionFromBytes,
  FIELD_NAME,
  INDEX_MODES,
  publishOf,
  stepOf,
  deletersOf,
  identitiesAt,
  ENCRYPTION_KEY_KIND,
  HOMES_KIND,
  isRootSigned,
  SIGNING_KEY_KIND,
  kindOf,
  unindexedOf,
  valueAt,
  type Definition,
  type IndexMap,
} from './kinds.ts';
import {
  acceptOf,
  checkCountQuery,
  checkQuery,
  ACCEPT_MEMBERS,
  CORE_META,
  DEFAULT_ACCEPT,
  DEFAULT_LIMITS,
  hopeless,
  indexes,
  isOwnMeta,
  kindsAsked,
  lookupFilter,
  lookupOf,
  lookupProblem,
  matches,
  namesKind,
  namesValue,
  newBudget,
  project,
  recordMeta,
  resolveSubqueries,
  SCORE,
  selected,
  sortValue,
  textScore,
  type Accept,
  type AcceptMember,
  type Answer,
  type Budget,
  type Fields,
  type Filter,
  type Lookup,
  type MetaFields,
  type MetaOf,
  type OwnMeta,
  type Query,
  type QueryLimits,
  type Scalar,
} from './query.ts';
import { Counts } from './counts.ts';
import { Splits, withoutTimes, type ReadEntries } from './splits.ts';
import { isStale, Joins, rulesOut, type Found as Joined } from './joins.ts';
import { readPublishRequest, type PublishRequest } from './publish.ts';
import { validateRecord } from './validate.ts';
import { Gatekeeper, type Asking, type Challenge, type Gate } from './challenge.ts';
import { checkOwnMeta, DEFAULT_RULES, isAlwaysTaken, LIMIT_FLOORS, MAX_RECORD_BYTES, ruleFor, type Days, type PublishRule } from './info.ts';
import { withKnownWork, workOf, type Bits } from './work.ts';
import { comparePositions, conflict, conflicts, currentOf, isAhead, MemoryBackend, type Arrival, type Backend, type Binned, type Passed, type Position, type Row } from './backend.ts';

export { compareSort, currentOf, isAhead, MemoryBackend, type Arrival, type Backend, type Binned, type Passed, type Position, type Rollback, type Row, type Scan, type ScanOptions } from './backend.ts';

/**
 * A record the store has: just stored, or already there. Of a version just
 * stored (07 §2): `current`, the address's current version, if it isn't.
 */
export type Stored = { ok: true; duplicate?: boolean; current?: string; unindexed?: Unindexed };

/** How a record was sent: from which address, and the version it replaces, or null for none, if that is to be checked (07 §2.1). */
interface Sent {
  address?: string;
  replaces?: string | null;
  /** To schedule it (07 §7.1): only check it, as if it were published at its time, which may be up to this many days ahead. */
  hold?: number;
  /** Scheduled before, and its time has come (07 §7.2): no challenge is asked. */
  due?: boolean;
  /** Got from a home of its author's for those here who follow them (13 §4.1). */
  copy?: boolean;
}

/** The body paths and modes a store leaves out of a kind's indexes (08 §13). */
export type Unindexed = Record<string, string[]>;

export type PutResult =
  | Stored
  /** A record of a kind that isn't stored (04 §4): valid, and passed on, but not kept. */
  | { ok: true; stored: false; unindexed?: Unindexed }
  | { ok: false; code: 'key-missing'; key: string; message: string }
  /** The address's current version isn't the one the request replaces (07 §2.1). */
  | { ok: false; code: 'conflict'; current: string; message: string }
  /** A record by nobody, sent without authenticating (07 §2). */
  | { ok: false; code: 'auth-required'; message: string }
  | { ok: false; code: 'challenge-required'; challenges: Challenge[]; message: string }
  /** `unsupported`: in forms a later version adds, which this one can't check (02 §8, 07 §2). */
  /** The key's `since` was changed a moment ago (01 §8.1): in this many seconds it may be again. */
  | { ok: false; code: 'rate-limited'; retryAfter: number; message: string }
  | { ok: false; code: 'deleted' | 'expired' | 'future' | 'invalid' | 'key-revoked' | 'key-expired' | 'refused' | 'restricted' | 'too-large' | 'unsupported'; message: string };

/**
 * What the store answers a definition given by its kind, as one fetched
 * from `/files/<kind>` is (07 §4.1): taken, or already known (`duplicate`), with what it leaves out of the indexes the
 * definition asks for (08 §13); or refused.
 */
export type DefinitionResult =
  | { ok: true; duplicate?: boolean; unindexed?: Unindexed }
  | { ok: false; code: 'invalid' | 'unsupported'; message: string };

/** 07 §2: how far after the relay's clock a record's time may be, in milliseconds. */
export const MAX_FUTURE_MS = 10 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

/** 04 §5.2: how long what's deleted or undone can still come back, in days. */
export const BIN_DAYS = 30;

/** What a row that a backend passed over counts for toward `maxRead`: it takes about a tenth of reading a record. */
const PASSED = 0.1;
/** What looking up whether an author had an earlier match counts for (08 §5.1), besides what it reads: it takes about as long as reading ten records. */
const LOOKED_UP = 10;

/** A refusal of what a check threw on. */
function refusalOf(err: unknown): PutResult {
  // AnkhError's message starts with its code, which the error's own code repeats.
  const message = err instanceof AnkhError ? err.message.slice(err.code.length + 2) : (err as Error).message;
  // A record in forms this version doesn't support may be valid, so it isn't refused as invalid (02 §8, 07 §2).
  return { ok: false, code: err instanceof AnkhError && err.code === 'unsupported' ? 'unsupported' : 'invalid', message };
}

/** One of a store's rules (10 §1.1): as its information document gives it, but with the authors let in, if not everyone. */
export interface StoreRule extends Pick<PublishRule, 'where' | 'work' | 'maxBytes' | 'keep'> {
  authors?: readonly string[];
}

/** What a store asks of requests (10 §1), with the identities let in, if not everyone. */
export interface StoreAuth {
  work?: Bits;
  identities?: readonly string[];
}

/** A `meta` field of a store's own (02 §4.8): what it tells of a record, or undefined if nothing. It may change at any time, so nothing found by it is kept. */
export interface OwnField extends OwnMeta {
  of(e: AnkhRecord): Scalar | undefined;
}

export interface StoreOptions {
  /** The `meta` fields it gives besides the core ones, by name (10 §1). None by default. */
  meta?: Readonly<Record<string, OwnField>>;
  /** Which records it takes, on what terms (10 §1.1); every one by default. */
  rules?: readonly StoreRule[];
  auth?: StoreAuth;
  /** The index modes the store supports (08 §13, 10 §1). `exact` always; all four by default. */
  indexModes?: readonly string[];
  /**
   * What it asks before it takes a record or an auth record (10 §2). By
   * default the least work `rules` and `auth` ask, and nothing else.
   */
  gate?: Gate;
  /**
   * Undoing what a stolen key did (01 §8.1): how many records at a time, after
   * which `rollBack` goes on, and how long, in milliseconds, before a `since`
   * that was set may be changed again. All at once, and at any time, by default.
   */
  rollback?: { batch?: number; every?: number };
  /** Where it keeps what it holds. In memory by default. */
  backend?: Backend;
  /**
   * The most records it reads to answer one request (08 §13): for a page,
   * after which it sends a short one with a cursor (08 §5); and for a set,
   * a subquery's or a count's, which can't be cut short, so the query is
   * refused with `unsupported`. Unlimited by default.
   */
  maxRead?: { page: number; set: number };
  /** From how many on the store keeps a count it made, or the pieces of a split one, up to date (src/counts.ts, src/splits.ts): 1,000 by default, as smaller ones are quick to make again. */
  keepCountsFrom?: number;
  /** How many ids and times a split count reads at a time, others being answered in between (`Store.splitting`): 10,000 by default, some 20 ms. */
  entriesAtATime?: number;
}

/**
 * A page of a query's answer (08 §5): what it sends, and a cursor if there
 * may be more. With `include`, what its includes found too, and whether some
 * of that is missing, as one record alone led to more than the limits (08 §9).
 */
export interface Page {
  records: Answer[];
  included?: Answer[];
  incomplete?: true;
  next?: string;
}

/** A cursor (08 §5): a position in a query's order, as base64url of its canonical JSON. */
export function encodeCursor(p: Position): string {
  return b64u.encode(utf8(canonical([p.value ?? null, p.id, ...(p.published === undefined ? [] : [p.published])])));
}

export function decodeCursor(s: string): Position {
  try {
    const [value, id, published] = JSON.parse(new TextDecoder().decode(b64u.decode(s))) as [Scalar | null, string, string?];
    if (typeof id !== 'string' || !isCid(id) || (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) || (published !== undefined && !isTimestamp(published))) throw new Error();
    return { value: value ?? undefined, id, ...(published === undefined ? {} : { published }) };
  } catch {
    fail('invalid', 'not a cursor this relay made');
  }
}

/** How a query is read: its filter resolved, its order, and how much may be read. */
interface Read {
  where: Filter;
  versions: 'current' | 'all';
  sort: string;
  dir: 1 | -1;
  /** Only the first match of each author (08 §5.1). */
  distinct?: boolean;
  viewer: string | undefined;
  meta: MetaOf;
  /** What the query's `accept` lets through (08 §7). */
  accept: Accept;
  /** Scores a backend's own search gave, by record id, which are their `meta.score`. */
  scores: Map<string, number>;
}

/** An include of a query, ready to look records up (08 §9). `read` has its filter without the values, its subqueries resolved. */
interface Including {
  lookup: Lookup;
  read: Read;
  fields: Fields | undefined;
}

/** A record that the last one stored deleted, or took the place of as its address's current version (08 §10). */
interface Departed {
  record: AnkhRecord;
  /** Whether it was its address's current version, or a regular record. */
  current: boolean;
  deleted: boolean;
}

/** How many records that one deletes the store remembers for streams: someone may delete all they ever wrote, and telling every stream of each would keep the others waiting. */
const MAX_DEPARTED = 1_000;

/** A record an include found, and what to send of it. */
interface Found {
  record: AnkhRecord;
  fields: Fields | undefined;
}

export class Store {
  readonly now: () => number;
  readonly indexModes: readonly string[];
  readonly rules: readonly StoreRule[];
  readonly auth: StoreAuth;
  readonly gate: Gate;
  readonly backend: Backend;
  readonly maxRead: { page: number; set: number };
  private readonly rollback: { batch: number; every: number };
  /** The `meta` fields the store gives (02 §4, 10 §1): every core one, and those of its own. */
  readonly meta: MetaFields;
  private readonly own: Readonly<Record<string, OwnField>>;
  /** What the store supports (10 §1), as a query's `accept` names it: what this version defines, and nothing else. */
  readonly supports: Readonly<Record<AcceptMember, readonly string[]>> = DEFAULT_ACCEPT;
  /** The kinds the store knows: the protocol's own, and those it was given definitions of, once looked up (07 §2, §4). */
  private readonly definitions = new Map<string, Definition | null>(Object.values(PROTOCOL_DEFINITIONS).map((d) => [kindOf(d), d]));
  /** What each kind indexes, as far as the store supports its modes. */
  private readonly indexMaps = new Map<string, IndexMap>();
  /** The algorithm of each signing key, by author and key, for `accept` (08 §7): a key's never changes. */
  private readonly algs = new Map<string, string | undefined>();
  /** What subqueries found (08 §8), until a record that could change it comes or goes. */
  private readonly joins = new Joins();
  /** Large counts of public records (08 §11), kept up to date. */
  private readonly counts = new Counts((e, where) => this.matchesFilter(e, where));
  /** The pieces of large split counts (08 §11.1), kept up to date. */
  private readonly splits: Splits;
  private readonly keepCountsFrom: number;
  /** What the last record stored deleted or replaced, for streams to say so; and what `meta.seq` and `meta.received` the deleted ones had. */
  private departed: Departed[] = [];
  private readonly departures = new Map<string, Arrival>();
  /** What came back as the last record was stored, or by the last `rollBack` (01 §8.1). */
  private returned: AnkhRecord[] = [];

  constructor(now: () => number = () => Date.now(), options: StoreOptions = {}) {
    this.now = now;
    this.own = options.meta ?? {};
    checkOwnMeta(this.own);
    for (const name of Object.keys(this.own)) if (!FIELD_NAME.test(name) || !isOwnMeta(`meta.${name}`)) fail('invalid', `meta.${name} can't be a field of a relay's own`);
    this.meta = { ...CORE_META, ...this.own };
    this.indexModes = options.indexModes ?? INDEX_MODES;
    this.rules = options.rules ?? (DEFAULT_RULES as readonly StoreRule[]);
    this.auth = options.auth ?? {};
    this.gate = options.gate ?? new Gatekeeper(now);
    this.backend = options.backend ?? new MemoryBackend();
    this.maxRead = options.maxRead ?? { page: Infinity, set: Infinity };
    this.rollback = { batch: options.rollback?.batch ?? Infinity, every: options.rollback?.every ?? 0 };
    this.keepCountsFrom = options.keepCountsFrom ?? 1_000;
    this.splits = new Splits((e, where) => this.matchesFilter(e, where), options.entriesAtATime ?? 10_000);
  }

  /** The definition of a kind, if the store knows it. */
  definition(kind: string): Definition | undefined {
    let d = this.definitions.get(kind);
    if (d === undefined) {
      d = this.backend.definition(kind) ?? null;
      // Only kinds the store knows are remembered: one it learns later is looked up again.
      if (d) this.definitions.set(kind, d);
    }
    return d ?? undefined;
  }

  /**
   * Learn a kind from its definition's bytes, given with the kind, as a
   * client fetches them from `/files/<kind>` (07 §4.1): they must hash to it
   * and be a valid definition.
   */
  addDefinition(kind: string, bytes: Uint8Array): DefinitionResult {
    let d: Definition;
    try {
      d = definitionFromBytes(kind, bytes);
    } catch (err) {
      if (!(err instanceof AnkhError)) throw err;
      return { ok: false, code: err.code === 'unsupported' ? 'unsupported' : 'invalid', message: err.message.slice(err.code.length + 2) };
    }
    const known = this.definition(kind) !== undefined;
    if (!known) {
      this.backend.addDefinition(kind, d);
      this.definitions.set(kind, d);
    }
    const unindexed = unindexedOf(d, this.indexModes);
    return { ok: true, ...(known ? { duplicate: true } : {}), ...(unindexed ? { unindexed } : {}) };
  }

  /**
   * The bytes a relay serves at `/files/<kind>` (07 §4.1), if the store knows
   * the kind, built in or learned: the canonical form of its definition.
   */
  kindBytes(cid: string): Uint8Array | undefined {
    if (!isCid(cid)) return undefined;
    const d = this.definition(cid);
    return d && definitionBytes(d);
  }

  private readonly views = new WeakMap<AnkhRecord, AnkhRecord>();
  private readonly wholes = new WeakMap<AnkhRecord, AnkhRecord>();

  /**
   * A record as its kind's indexes see it (03 §7): its body only what its
   * kind's types name, which is what relays index and conditions on body
   * paths match. Nothing in the body, for a kind the store doesn't know.
   */
  readonly indexedView = (e: AnkhRecord): AnkhRecord => {
    const seen = this.views.get(e);
    if (seen) return seen;
    const d = this.definition(e.kind);
    const v = { ...e, body: d ? indexedBody(e.body, d) : {} } as AnkhRecord;
    this.views.set(e, v);
    this.views.set(v, v);
    this.wholes.set(v, e);
    return v;
  };

  /** What a record's kind indexes, in the modes this store supports. */
  readonly indexOf = (e: Pick<AnkhRecord, 'kind'>): IndexMap => {
    let m = this.indexMaps.get(e.kind);
    if (m) return m;
    const d = this.definition(e.kind);
    if (!d) return new Map();
    m = new Map([...checkDefinition(d)].map(([path, modes]) => [path, modes.filter((x) => this.indexModes.includes(x))] as const).filter(([, modes]) => modes.length > 0));
    this.indexMaps.set(e.kind, m);
    return m;
  };

  private versions(address: string): AnkhRecord[] {
    return this.backend.versions(address);
  }

  /** An address's current version (04 §1), unless it has expired, or the store has none. */
  current(address: string): AnkhRecord | undefined {
    const e = this.backend.current(address);
    return e && !this.isExpired(e) ? e : undefined;
  }

  get(id: string): AnkhRecord | undefined {
    const e = this.backend.get(id)?.record;
    return e && !this.isExpired(e) ? e : undefined;
  }

  private isExpired(e: AnkhRecord): boolean {
    return e.expires !== undefined && e.expires <= timestamp(this.now());
  }

  /** Has the version that is current instead of this one expired? Then neither is, and this one can't come back (04 §4). */
  private isOutlived(e: AnkhRecord): boolean {
    const held = isAddressable(e) ? this.backend.current(addressOf(e)) : undefined;
    return held !== undefined && this.isExpired(held) && isAhead(held, e, this.definition(e.kind));
  }

  /** What the key records held here say about one of an author's signing keys (01 §6). */
  keyState(author: string, id: string): KeyState | undefined {
    return resolveKey(author, id, this.versions(formatAddress(author, SIGNING_KEY_KIND, id)));
  }

  /** 08 §12: whether an identity, or anyone if undefined, is among a record's readers, if its kind has them. */
  isReader(e: AnkhRecord, viewer: string | undefined): boolean {
    const d = this.definition(e.kind);
    return d?.readers === undefined || (viewer !== undefined && identitiesAt(d.readers, e).includes(viewer));
  }

  /** 08 §12: does the store know this kind to have readers? */
  hasReaders(kind: string): boolean {
    return this.definition(kind)?.readers !== undefined;
  }

  /** 08 §12: only an authenticated query may name a kind the store knows to have readers, in any of its filters. */
  checkReaders(q: Pick<Query, 'where' | 'include'>, viewer: string | undefined, asked = viewer === undefined ? kindsAsked(q) : []): void {
    if (viewer === undefined && asked.some((k) => this.hasReaders(k))) {
      fail('auth-required', 'only their readers can read records of a kind it names: authenticate as one');
    }
  }

  /** A query, unless no record could match what it asks of the kinds it names, as far as the store knows them (08 §2.1, §12). */
  private checked<T extends Pick<Query, 'where' | 'sort' | 'include'>>(q: T): T {
    const problem = hopeless(q, (kind) => {
      const d = this.definition(kind);
      return d && { index: checkDefinition(d), readers: d.readers !== undefined };
    });
    if (problem !== undefined) fail('invalid', problem);
    return q;
  }

  /**
   * Take a request to publish, the body of `POST /records` (07 §2): a
   * record with its kind's definition, whether or not the
   * store has it, and then as `publish` does. The store learns the kind
   * if it takes the record, and only then. `copy` says that the relay got it
   * for its users, so it's taken from authors who aren't let in, with whatever
   * work it has, and `dropCopies` drops it (13 §4.1).
   */
  receive(body: unknown, viewer?: string, o: { address?: string; copy?: boolean } = {}): PutResult {
    return this.request(body, viewer, o);
  }

  /**
   * Check a request to schedule a record, the body of `POST /scheduled` (07
   * §7.1), for the identity that asks. `ok` says that it may be held, or with
   * `duplicate` that it's published by now. The store keeps nothing of it, nor
   * learns its kind: whoever holds it calls `release` once its time comes.
   */
  hold(body: unknown, viewer: string, o: { address?: string; days?: number } = {}): PutResult {
    return this.request(body, viewer, { address: o.address, hold: o.days ?? LIMIT_FLOORS.maxScheduleDays });
  }

  /** Publish what `hold` took, now that its time has come, as if the identity that scheduled it had just sent it (07 §7.2). */
  release(body: unknown, viewer: string): PutResult {
    return this.request(body, viewer, { due: true });
  }

  /**
   * Does deletion `d`, which the store has taken, cancel something that `who`
   * scheduled (07 §7.3)? If it names them, and would delete the record were it
   * published; or if the record is by nobody.
   */
  cancels(d: AnkhRecord, who: string, { record: e, definition }: Pick<PublishRequest, 'record' | 'definition'>): boolean {
    if (!this.deletedBy(d).identities.includes(who)) return false;
    if (!isSigned(e)) return true;
    const learned = this.learn(e.kind, definition);
    try {
      return this.reachedBy(e, (x) => x === who);
    } finally {
      if (learned) this.forget(e.kind);
    }
  }

  /** Know this kind until `forget` is called. Says whether the store didn't. */
  private learn(kind: string, d: Definition): boolean {
    if (this.definition(kind) !== undefined) return false;
    this.definitions.set(kind, d);
    return true;
  }

  private forget(kind: string): void {
    this.definitions.delete(kind);
    this.indexMaps.delete(kind);
  }

  /** `receive`, `hold` and `release`. */
  private request(body: unknown, viewer: string | undefined, o: Omit<Sent, 'replaces'>): PutResult {
    let request: ReturnType<typeof readPublishRequest>;
    try {
      request = readPublishRequest(body, (kind) => this.definition(kind) !== undefined);
    } catch (err) {
      return refusalOf(err);
    }
    const { record, definition, replaces } = request;
    // Storing the record takes its kind, so the store knows them from here, and forgets them if it refuses it.
    const learned = this.learn(record.kind, definition);
    let taken = false;
    try {
      const result = this.transaction(() => {
        const r = this.take(record, viewer, { ...o, replaces });
        if (r.ok && o.hold === undefined && learned) this.backend.addDefinition(record.kind, definition);
        return r;
      });
      taken = result.ok && o.hold === undefined;
      const unindexed = unindexedOf(definition, this.indexModes);
      return result.ok && unindexed ? { ...result, unindexed } : result;
    } finally {
      if (learned && !taken) this.forget(record.kind);
    }
  }

  /**
   * Validate a record against the kinds and the author's key records held
   * here (07 §2, §3, 07 §4), check that relays take it from its key (01 §8),
   * and that it meets the gate's challenges (10 §2), then store it. `viewer`
   * is who the request is authenticated as, if anyone (09 §7); `address`,
   * where it came from; `replaces`, the version it takes the place of, or null
   * for none, if that should be checked (07 §2.1).
   */
  publish(input: unknown, viewer?: string, o: Sent = {}): PutResult {
    let e: AnkhRecord;
    try {
      e = checkEnvelope(input);
    } catch (err) {
      return refusalOf(err);
    }
    return this.take(e, viewer, o);
  }

  /** `publish`, for a record whose envelope has been checked. */
  private take(sent: AnkhRecord, viewer: string | undefined, { address, replaces, hold, due, copy }: Sent): PutResult {
    // It keeps no proof that it can't check (02 §7).
    const e = withKnownWork(sent);
    if (hold !== undefined && isSigned(e) && e.author !== viewer) return { ok: false, code: 'restricted', message: 'a record is scheduled by its author' };
    const had = this.had(e);
    if (had) {
      // Published here as any record is, it's a copy no more (13 §4.1).
      if (had.ok && !copy && hold === undefined && this.backend.isCopy(e.id) && !this.againstRules(e, viewer) && !this.challenge(e, 'publish', address)) this.backend.setCopy(e.id, e.author, false);
      return had;
    }
    const against = this.againstRules(e, viewer, copy);
    if (against) return against;
    const keyRecords = isRootSigned(this.definition(e.kind)) || !isSigned(e) ? [] : this.versions(formatAddress(e.author, SIGNING_KEY_KIND, e.key));
    const v = validateRecord(e, keyRecords, (k) => this.definition(k));
    if (!v.valid) {
      if (v.code === 'key-missing') return { ok: false, code: 'key-missing', key: e.key!, message: 'publish the key record first' };
      const code = v.code === 'unsupported' ? 'unsupported' : 'invalid';
      const message = v.reason.startsWith(`${code}: `) ? v.reason.slice(code.length + 2) : v.reason;
      return { ok: false, code, message };
    }
    // Valid, but nobody's `accept` could be told to let it through (07 §2).
    if (e.kind === ENCRYPTION_KEY_KIND && keyTypeName(e.body.publicKey as string) === undefined) {
      return { ok: false, code: 'unsupported', message: 'the encryption key is of a type this relay doesn\'t support' };
    }
    const kind = this.definition(e.kind)!;
    // A kind used only where the protocol carries it, as auth records are in requests, is never published (03 §3.9).
    if (publishOf(kind) === 'refuse') return { ok: false, code: 'invalid', message: `records of kind ${kind.name} are never published` };
    // A record by nobody has no author to limit, so the request's identity is limited instead (07 §2).
    // One in a place the relay already keeps is taken from whoever knows it (10 §1.1).
    const open = this.isOpen(e);
    if (!isSigned(e) && viewer === undefined && !open) return { ok: false, code: 'auth-required', message: 'records by nobody are taken from authenticated requests' };
    if (!isRootSigned(kind) && isSigned(e)) {
      const accepts = acceptsRecord(this.keyState(e.author, e.key)!, e);
      if (!accepts.ok) return { ok: false, code: accepts.code, message: accepts.reason };
    }
    const wait = hold === undefined && e.kind === SIGNING_KEY_KIND ? this.unsettled(e) : 0;
    if (wait > 0) return { ok: false, code: 'rate-limited', retryAfter: Math.ceil(wait / 1000), message: 'the key\'s since was changed a moment ago' };
    if (hold !== undefined) {
      if (timeOf(e) <= timestamp(this.now())) return { ok: false, code: 'invalid', message: 'the record\'s time has come: publish it instead' };
      if (timeOf(e) > timestamp(this.now() + hold * DAY_MS)) return { ok: false, code: 'future', message: `records are scheduled at most ${hold} days ahead` };
    } else if (timeOf(e) > timestamp(this.now() + MAX_FUTURE_MS)) {
      return { ok: false, code: 'future', message: 'the record is dated more than ten minutes from now' };
    }
    const refused = open || due || copy ? undefined : this.challenge(e, 'publish', address, isSigned(e) ? undefined : viewer);
    if (refused) return refused;
    return this.transaction(() => {
      // Which other versions an address of a kind with readers has is for those who may read it (08 §12).
      const reads = this.isReader(e, viewer);
      if (!reads && replaces !== undefined && this.backend.get(e.id) === undefined) {
        return { ok: false, code: viewer === undefined ? 'auth-required' : 'restricted', message: 'replaces is for those who may read the record' };
      }
      if (hold !== undefined) return this.untaken(e) ?? { ok: true };
      const result = this.put(e, replaces);
      if (copy && result.ok && !('duplicate' in result) && !('stored' in result)) this.backend.setCopy(e.id, e.author, true);
      if (!reads && result.ok && !('stored' in result)) delete result.current;
      return result;
    });
  }

  /** Why the store's rules don't take a record (10 §1.1), or undefined if they do. */
  private againstRules(e: AnkhRecord, viewer: string | undefined, copy = false): PutResult | undefined {
    const d = this.definition(e.kind);
    // Without its definition it can't be checked, so it's refused for that.
    if (d === undefined) return undefined;
    const tooLarge = (max: number): PutResult | undefined => (sizeOf(e) > max ? { ok: false, code: 'too-large', message: `such records are at most ${max} bytes in canonical form` } : undefined);
    if (isAlwaysTaken(e) && this.knows(e.author)) return tooLarge(MAX_RECORD_BYTES);
    const rule = ruleFor(this.rules, e, d);
    if (rule === undefined) return { ok: false, code: 'refused', message: 'none of this relay\'s rules takes this record' };
    // A record by nobody goes by who sends it, once that is known (07 §2).
    const who = isSigned(e) ? e.author : viewer;
    if (rule.authors && !copy && who !== undefined && !rule.authors.includes(who) && !this.isOpen(e)) return { ok: false, code: 'restricted', message: 'this relay takes such records only from some authors' };
    return tooLarge(rule.maxBytes ?? MAX_RECORD_BYTES);
  }

  /** 10 §1.1: is this a record by nobody of an unlisted kind, with a value that one the store holds has too? */
  private isOpen(e: AnkhRecord): boolean {
    const path = isSigned(e) ? undefined : this.definition(e.kind)?.unlisted;
    if (path === undefined || !isObject(e.body)) return false;
    const value = valueAt(path, e);
    if (typeof value !== 'string') return false;
    for (const record of this.candidates({ kind: e.kind, [path]: value }, 'current', 'published')) if (record.kind === e.kind && valueAt(path, record) === value && !this.isExpired(record)) return true;
    return false;
  }

  /** The least work asked of a record published, by algorithm (10 §1.1). */
  workFor(e: AnkhRecord): Bits | undefined {
    const d = this.definition(e.kind);
    return d && ruleFor(this.rules, e, d)?.work;
  }

  /**
   * 10 §1.1: drop the records kept as long as their rule says, unless they
   * delete others, or are key records or homes. An address goes with
   * all its versions, by the rule of its current one, from when the last of
   * them arrived. Returns the ids dropped.
   */
  dropOld(): string[] {
    const keeps = this.rules.map((r) => r.keep).filter((k): k is Exclude<Days, 'forever'> => typeof k === 'number');
    if (keeps.length === 0) return [];
    const now = this.now();
    const dropped: string[] = [];
    for (const { record: e } of this.backend.arrivedBy(now - Math.min(...keeps) * DAY_MS)) {
      // Another version of its address may have taken it along.
      if (this.backend.get(e.id) === undefined || [SIGNING_KEY_KIND, HOMES_KIND].includes(e.kind) || this.isDeletion(e)) continue;
      // Copies are kept as long as `follows` says (13 §4.1).
      if (this.backend.isCopy(e.id)) continue;
      const d = this.definition(e.kind)!;
      const versions = isAddressable(e) ? this.versions(addressOf(e)) : [e];
      const keep = ruleFor(this.rules, currentOf(versions, d)!, d)?.keep;
      if (typeof keep !== 'number') continue;
      const last = Math.max(...versions.map((v) => Date.parse(this.backend.arrival(v.id)!.received)));
      if (last > now - keep * DAY_MS) continue;
      this.transaction(() => versions.forEach((v) => this.remove(v)));
      dropped.push(...versions.map((v) => v.id));
    }
    return dropped;
  }

  /**
   * 13 §4.1: drop copies whose authors nobody here follows any more, and those
   * that arrived over `keep` days ago, unless they have an empty slot. What
   * `dropOld` never drops stays. It looks at `limit` of them after an id, and
   * returns the last one's, to go on from, or undefined if that was all.
   */
  dropCopies(followed: (author: string) => boolean, keep: Days, after = '', limit = 1_000): string | undefined {
    const copies = this.backend.copies(after, limit);
    const old = keep === 'forever' ? '' : timestamp(this.now() - keep * DAY_MS);
    this.transaction(() => {
      for (const { id, author } of copies) {
        const row = this.backend.get(id);
        if (!row) {
          // What's hidden may come back, and is a copy still.
          if (!this.backend.binned(id)) this.backend.setCopy(id, author, false);
          continue;
        }
        const e = row.record;
        if (followed(author) && (e.slot === '' || this.backend.arrival(id)!.received >= old)) continue;
        if ([SIGNING_KEY_KIND, HOMES_KIND].includes(e.kind) || this.isDeletion(e)) continue;
        this.remove(e);
        this.backend.setCopy(id, author, false);
      }
    });
    return copies.length < limit ? undefined : copies.at(-1)!.id;
  }

  /**
   * 10 §3: drop the key records of identities that have no other records
   * here but their homes, which go with them (13 §2), none of whose keys is
   * revoked, unused since `before` (milliseconds):
   * last used when `used` says, if it knows, and otherwise when their latest
   * key record arrived. Returns the identities dropped.
   */
  dropIdle(before: number, used: (author: string) => number | undefined = () => undefined): string[] {
    const now = timestamp(this.now());
    const byAuthor = new Map<string, AnkhRecord[]>();
    for (const record of this.candidates({ kind: SIGNING_KEY_KIND }, 'all', 'updated')) {
      if (record.kind !== SIGNING_KEY_KIND) continue;
      const keys = byAuthor.get(record.author) ?? [];
      keys.push(record);
      byAuthor.set(record.author, keys);
    }
    const dropped: string[] = [];
    for (const [author, keys] of byAuthor) {
      // A revocation stays, or whoever has the key could publish an older version again (10 §3).
      if (keys.some((k) => revocationOf(k) !== undefined)) continue;
      const arrived = keys.map((k) => Date.parse(this.backend.arrival(k.id)?.received ?? '') || 0);
      if (Math.max(used(author) ?? 0, ...arrived) >= before) continue;
      if (this.hasOtherRecords(author, now)) continue;
      const homes = this.versions(formatAddress(author, HOMES_KIND, ''));
      this.transaction(() => [...keys, ...homes].forEach((e) => this.remove(e)));
      dropped.push(author);
    }
    return dropped;
  }

  /** Does the store hold a record of this author's other than its key records and homes? */
  private hasOtherRecords(author: string, now: string): boolean {
    for (const record of this.candidates({ author, kind: { $nin: [SIGNING_KEY_KIND, HOMES_KIND] } }, 'all', 'updated')) {
      if (record.author === author && record.kind !== SIGNING_KEY_KIND && record.kind !== HOMES_KIND) return true;
    }
    return false;
  }

  /** The records the backend finds for a filter, latest first, and perhaps others, which whoever asks checks. */
  private *candidates(where: Filter, versions: 'current' | 'all', sort: 'published' | 'updated'): Generator<AnkhRecord> {
    for (const row of this.backend.scan({ where, versions, sort, dir: -1, now: timestamp(this.now()) }).rows) if (!('passed' in row)) yield row.record;
  }

  /** Does the store hold a key record of this identity (10 §3)? */
  knows(author: string): boolean {
    for (const record of this.candidates({ author, kind: SIGNING_KEY_KIND }, 'all', 'updated')) if (record.author === author && record.kind === SIGNING_KEY_KIND) return true;
    return false;
  }

  /**
   * The gate's challenges for a record published or an auth record (10
   * §2), as a refusal, or undefined to let it through. Never for a
   * deletion, a key record that revokes a key, or homes, of an identity the
   * store knows. They are asked of the record's author, or of `identity`, the
   * request's, for a record by nobody (07 §2).
   */
  challenge(e: AnkhRecord, request: Asking['request'], address?: string, identity: string = e.author): Extract<PutResult, { code: 'challenge-required' }> | undefined {
    const known = this.knows(identity);
    if (known && isAlwaysTaken(e)) return undefined;
    const work = request === 'auth' ? this.auth.work : this.workFor(e);
    const challenges = this.gate.challenge({ record: e, identity, request, known, ...(work === undefined ? {} : { work }), ...(address === undefined ? {} : { address }) });
    if (!challenges) return undefined;
    const asked = challenges.flatMap((c) => (c.type === 'work' ? [`${c.bits} ${c.bits === 1 ? 'bit' : 'bits'} of work by ${c.alg}`] : []));
    const message = asked.length > 0 ? `this relay asks for ${asked.join(', or ')}` : 'this relay asks for a challenge to be met';
    return { ok: false, code: 'challenge-required', challenges, message };
  }

  /** Who may delete this record, by its kind's `deleters` (03 §3.6, 04 §5): its author, for a kind that has none. */
  private deletersOf(e: AnkhRecord): string[] {
    const d = this.definition(e.kind);
    return d === undefined ? [e.author] : identitiesAt(deletersOf(d), e);
  }

  /** Who may delete a record's address: those `deleters` names by what every version there has, its author and slot. */
  private addressDeletersOf({ kind, author, slot }: AnkhRecord): string[] {
    const d = this.definition(kind);
    return d === undefined ? [author] : identitiesAt(deletersOf(d), { author, slot, body: {} });
  }

  /**
   * Does deleting an identity's records, all that it may, reach this one
   * (04 §5.1)? `named` says whose were deleted.
   */
  private reachedBy(e: AnkhRecord, named: (who: string) => boolean): boolean {
    const d = this.definition(e.kind);
    // Someone's deletions reach only what deleting all of their records does, so they go too.
    return this.deletersOf(e).some(named) || (d !== undefined && canDelete(d) && named(e.author));
  }

  /** What the store answers to a record it has. One that has expired is as if it were gone (04 §4), though it's dropped only later. If it came with more work by an algorithm this time, it keeps that proof (02 §7). */
  private had(e: AnkhRecord): PutResult | undefined {
    const row = this.backend.get(e.id);
    if (!row) return undefined;
    if (this.isExpired(row.record)) return { ok: false, code: 'expired', message: 'the record has expired' };
    if (this.isOutlived(row.record)) return { ok: false, code: 'expired', message: 'a later version has expired' };
    for (const [alg, proof] of Object.entries(e.work ?? {})) {
      if (proof === row.record.work?.[alg]) continue;
      const bits = workOf(e, alg);
      if (bits <= (this.metaOf(row.record, `work.${alg}`) as number)) continue;
      this.backend.setProof(e.id, alg, proof, bits);
      this.changed(e);
    }
    return { ok: true, duplicate: true };
  }

  /** What the store answers to a record it has, or won't have, as it has expired or was deleted (04 §4, 04 §5); undefined if it may be stored, or passed on. */
  private untaken(e: AnkhRecord): PutResult | undefined {
    const had = this.had(e);
    if (had) return had;
    const d = this.definition(e.kind);
    if (d && publishOf(d) === 'pass') return undefined;
    if (this.isExpired(e)) return { ok: false, code: 'expired', message: 'the record has expired' };
    if (this.isOutlived(e)) return { ok: false, code: 'expired', message: 'a later version has expired' };
    const message = this.whyDeleted(e);
    return message === undefined ? undefined : { ok: false, code: 'deleted', message };
  }

  /** Whether the deletions held delete a record, whether or not the store has it (04 §5): how, if they do. */
  private whyDeleted(e: AnkhRecord): string | undefined {
    const gone = this.reachedBy(e, (who) => {
      const at = this.backend.deletion(who, who);
      return at !== undefined && e.published <= at;
    });
    if (gone) return 'its author\'s records, or those of someone who may delete it, were deleted after it was published';
    if (!isAddressable(e)) {
      // A deletion that came first counts if its author is one who may delete the record.
      return this.deletersOf(e).some((who) => this.backend.deletion(e.id, who) !== undefined) ? 'the record was deleted' : undefined;
    }
    // A deletion of an address goes by when it was first published, which its edits keep (04 §5).
    const deleted = this.addressDeletersOf(e).some((who) => {
      const at = this.backend.deletion(addressOf(e), who);
      return at !== undefined && e.published <= at;
    });
    return deleted ? 'the address was deleted after it was first published' : undefined;
  }

  /** Store a record that is already known to be valid (04 §2, §4, 04 §5), in place of the version `replaces` says (07 §2.1). */
  put(sent: AnkhRecord, replaces?: string | null): PutResult {
    const e = withKnownWork(sent);
    const untaken = this.untaken(e);
    this.forgetDeparted();
    if (untaken) return untaken;
    const d = this.definition(e.kind);
    // A kind that isn't stored is passed to live subscribers only; this store has none to pass it to (04 §4, 08 §10).
    if (d && publishOf(d) === 'pass') return { ok: true, stored: false };
    if (!isAddressable(e)) return this.keep(e);

    const address = addressOf(e);
    const before = this.current(address);
    if (before && conflicts(before, e, d, replaces)) return conflict(before);
    const result = this.keep(e);
    if (before && isAhead(before, e, d)) result.current = before.id;
    else if (before) this.departed.push({ record: before, current: true, deleted: false });
    // Another `since`, or the first: what the key did is looked at anew (01 §8.1).
    if (e.kind === SIGNING_KEY_KIND && result.current === undefined && sinceOf(e) !== (before && sinceOf(before))) {
      this.backend.setRollback({ author: e.author, key: e.slot!, after: 0, upto: this.backend.lastSeq() });
      this.roll(this.rollback.batch);
    }
    return result;
  }

  /** What a record deletes, by its kind's fields with `deletes` (04 §5). */
  deletedBy(e: AnkhRecord): Deleted {
    const d = this.definition(e.kind);
    return d ? deletedTargets(e, d) : { ids: [], addresses: [], identities: [] };
  }

  /** Does a record delete others (04 §5)? */
  isDeletion(e: AnkhRecord): boolean {
    return Object.values(this.deletedBy(e)).some((names) => names.length > 0);
  }

  /**
   * The next record's `meta.seq` and `meta.received` (02 §4.2, §4.3). The first is
   * the time in microseconds, or one more than the last given if the clock
   * isn't past it: always higher, and never one given before, though the store
   * was restored from a backup that doesn't know of it.
   */
  private arrival(): Arrival {
    const now = this.now();
    return { seq: Math.max(now * 1_000, this.backend.lastSeq() + 1), received: timestamp(now) };
  }

  /** Keep a record, then delete what it deletes. */
  private keep(e: AnkhRecord, arrival = this.arrival()): Stored {
    const deleted = this.deletedBy(e);
    const deletes = [...deleted.ids, ...deleted.addresses, ...deleted.identities];
    const d = this.definition(e.kind);
    const deleters = this.deletersOf(e).filter((who) => who !== e.author);
    const before = !this.keeps || !isAddressable(e) ? undefined : this.holds(e);
    this.backend.unbin(e.id);
    this.backend.insert(e, arrival, this.indexOf(e), this.indexedView(e).body, deletes, deleters, d ? stepOf(d, e.body) : 0);
    this.changed(e);
    if (this.keeps && (before === undefined || isAhead(e, before, d))) this.shift(before, e);
    if (deletes.length > 0) this.applyDeletion(e, deleted);
    return { ok: true };
  }

  /** A record's `meta` values (02 §4): those read from the record, and what the store gave it when it took it. */
  readonly metaOf: MetaOf = (x, name) => {
    // A record's meta values are the whole record's, even where a filter sees only what is indexed.
    const e = this.wholes.get(x) ?? x;
    if (Object.hasOwn(this.own, name)) return this.own[name]!.of(e);
    if (name === 'seq' || name === 'received') return (this.backend.arrival(e.id) ?? this.departures.get(e.id))?.[name];
    if (name.startsWith('work.')) return this.backend.work?.(e.id, name.slice('work.'.length)) ?? recordMeta(e, name);
    return recordMeta(e, name, this.definition(e.kind));
  };

  /**
   * The multicodec name of the type of key that signed a record, for `accept`
   * (08 §7): from its key record, or for a kind with `key` `root`, the root it names.
   */
  private signingType(e: AnkhRecord & { key: string }): string | undefined {
    if (isRootSigned(this.definition(e.kind))) return MULTICODEC_NAME[parseKey(rootOf(e.author)!).alg];
    const k = `${e.author} ${e.key}`;
    if (!this.algs.has(k)) {
      const key = this.keyState(e.author, e.key)?.key;
      if (key === undefined) return undefined;
      if (this.algs.size > 10_000) this.algs.clear();
      this.algs.set(k, MULTICODEC_NAME[parseKey(key).alg]);
    }
    return this.algs.get(k);
  }

  /** Hide what a deletion names (04 §5). That it's kept is what refuses them from then on. */
  private applyDeletion(d: AnkhRecord, { ids, addresses, identities }: Deleted): void {
    for (const id of ids) {
      const e = this.backend.get(id)?.record;
      // An id names a regular record, which the deletion's author may delete.
      if (e && !isAddressable(e) && this.deletersOf(e).includes(d.author)) this.depart(e, true, { rolled: false });
    }
    this.removeAddresses(addresses, d);
    for (const who of identities) this.removeAll(d, who);
  }

  /** Remove every record that deletion `d` reaches by naming an identity, for good, also those that were hidden (04 §5.1). */
  private removeAll(d: AnkhRecord, who: string): void {
    // Which version of each address was current before any of them went.
    const were = new Map<string, string | undefined>();
    for (const e of this.backend.involving(who, d.published)) {
      if (e.id === d.id || !this.reachedBy(e, (x) => x === who)) continue;
      const address = isAddressable(e) ? addressOf(e) : undefined;
      if (address !== undefined && this.departed.length < MAX_DEPARTED && !were.has(address)) were.set(address, this.current(address)?.id);
      this.depart(e, address === undefined || were.get(address) === e.id);
    }
    for (const e of this.backend.binnedInvolving(who, d.published)) if (this.reachedBy(e, (x) => x === who)) this.backend.unbin(e.id);
  }

  /** Remove a record that another deletes, or that is undone, and remember it for streams. With `bin` it's only hidden, and could come back. */
  private depart(e: AnkhRecord, current: boolean, bin?: { rolled: boolean }): void {
    if (this.departed.length < MAX_DEPARTED) {
      const arrival = this.backend.arrival(e.id);
      if (arrival) this.departures.set(e.id, arrival);
      this.departed.push({ record: e, current, deleted: true });
    }
    this.remove(e, bin);
  }

  /** 04 §5.2: forget what was deleted or undone over 30 days ago, up to `limit` records. */
  emptyBin(limit = 10_000): void {
    this.backend.emptyBin(this.now() - BIN_DAYS * DAY_MS, limit);
  }

  // -------------------------------------------------------------------------
  // Undoing what a stolen key did (01 §8.1)

  /** From when on what was received from the key that signed a record is undone, if its key record says. */
  private undoneSince(e: AnkhRecord): string | undefined {
    if (!isSigned(e) || isRootSigned(this.definition(e.kind))) return undefined;
    const k = this.backend.current(formatAddress(e.author, SIGNING_KEY_KIND, e.key));
    return k && sinceOf(k);
  }

  private isUndone({ record, received }: Binned): boolean {
    const since = this.undoneSince(record);
    return since !== undefined && received > since;
  }

  /** How long, in milliseconds, until this version of a key record may change a `since` that was set. A first one is always taken. */
  private unsettled(e: AnkhRecord): number {
    if (this.rollback.every <= 0) return 0;
    const before = this.backend.current(addressOf(e));
    const since = before && sinceOf(before);
    if (since === undefined || since === sinceOf(e) || before!.id === e.id || !isAhead(e, before!, this.definition(e.kind))) return 0;
    return Date.parse(this.backend.arrival(before!.id)!.received) + this.rollback.every - this.now();
  }

  /** Go on undoing, or redoing, what keys did, a batch at a time, until this says that all is done. After each, `departedFrom` and `cameBack` say what changed. */
  rollBack(): boolean {
    this.forgetDeparted();
    return this.transaction(() => this.roll(this.rollback.batch));
  }

  /** Whether all that is to be undone has been. */
  get settled(): boolean {
    return this.backend.rollbacks().length === 0;
  }

  /** What came back with the last record stored, or the last `rollBack`: what a stolen key had deleted, or replaced. */
  cameBack(): readonly AnkhRecord[] {
    return this.returned;
  }

  private roll(limit: number): boolean {
    let left = limit;
    /** Look at what a list gives until it gives no more, or enough was done: then false. */
    const all = <T>(list: () => T[], look: (x: T) => void): boolean => {
      for (let xs; (xs = list()).length > 0; ) {
        for (const x of xs) {
          if (left-- <= 0) return false;
          look(x);
        }
      }
      return true;
    };
    // One looked at before another may have brought it back, or hidden it again.
    const hidden = (b: Binned) => {
      if (this.backend.binned(b.record.id)) this.reconsider(b);
    };
    for (const r of this.backend.rollbacks()) {
      const k = this.backend.current(formatAddress(r.author, SIGNING_KEY_KIND, r.key));
      const since = k && sinceOf(k);
      // What was undone, and with this `since` isn't.
      if (!all(() => this.backend.rolled(r.key, since, 100), hidden)) return false;
      // What it did later than that. A few at a time, as each may have been a page.
      const did = () => (since === undefined ? [] : this.backend.signedSince(r, since, 100));
      const undone = all(did, ({ record, seq }) => {
        r.after = seq;
        // Marking what it names is a few times less to do than undoing a record.
        if (this.backend.get(record.id)?.seq === seq) left -= Math.floor(this.undo(record) / 5);
      });
      if (!undone) {
        this.backend.setRollback(r);
        return false;
      }
      // What that had deleted. It was only marked, as one deletion may name hundreds.
      if (!all(() => this.backend.marked(100), hidden)) {
        this.backend.setRollback(r);
        return false;
      }
      this.backend.endRollback(r.key);
    }
    return true;
  }

  /** Undo a record: hide it, put back what it replaced, and mark what it deleted. Returns how many names that is. */
  private undo(e: AnkhRecord): number {
    const address = isAddressable(e) ? addressOf(e) : undefined;
    const was = address === undefined ? e.id : this.backend.current(address)?.id;
    this.depart(e, was === e.id, { rolled: true });
    if (address !== undefined && was === e.id) this.putBack(address);
    const { ids, addresses } = this.deletedBy(e);
    const names = [...ids, ...addresses];
    for (const name of names) this.backend.mark(name);
    return names.length;
  }

  /** The version that's current at an address again arrives anew, for those who go by `meta.seq`, unless it's to be undone too. */
  private putBack(address: string): void {
    const e = this.backend.current(address);
    if (!e) return;
    const { received } = this.backend.arrival(e.id)!;
    if (this.isUndone({ record: e, received })) return;
    this.remove(e);
    this.restore({ record: e, received });
  }

  /** Bring back a record that's hidden, unless something still deletes it, or its key is stolen since before it was received. */
  private reconsider(b: Binned): void {
    const undone = this.isUndone(b);
    if (undone || this.whyDeleted(b.record) !== undefined) return this.backend.setRolled(b.record.id, undone);
    this.backend.unbin(b.record.id);
    // One that expired hides those before it, so it comes back too.
    if (!this.isExpired(b.record) || isAddressable(b.record)) this.restore(b);
  }

  private restore({ record, received }: Binned): void {
    this.keep(record, { seq: this.arrival().seq, received });
    this.returned.push(record);
  }

  private forgetDeparted(): void {
    this.departed = [];
    this.returned = [];
    this.departures.clear();
  }

  /**
   * Of what the last record stored deleted or replaced, the ids of what a
   * prepared query matched, and doesn't match another version of now (08 §10).
   */
  departedFrom(r: Read): string[] {
    // It goes by the filter alone, as a relay may have dropped what it told of a deleted record by a field of its own.
    const was = isOwnMeta(r.sort) ? { ...r, sort: 'published' } : r;
    return this.departed.filter(({ record: e, current, deleted }) => {
      if (r.versions === 'all' ? !deleted : !current) return false;
      if (rulesOut(r.where, e) || !this.admits(e, was)) return false;
      const now = r.versions === 'current' && isAddressable(e) ? this.current(addressOf(e)) : undefined;
      return now === undefined || !this.admits(now, r);
    }).map(({ record }) => record.id);
  }

  /** Who wrote what the last record stored deleted or replaced: only streams of theirs, or that name no authors, need `departedFrom`. */
  departedAuthors(): string[] {
    return [...new Set(this.departed.map(({ record }) => record.author))];
  }

  private remove(e: AnkhRecord, bin?: { rolled: boolean }): void {
    const before = this.keeps ? this.holds(e) : undefined;
    if (bin) this.backend.bin(e.id, this.now(), bin.rolled, this.deletersOf(e).filter((who) => who !== e.author));
    else this.backend.delete(e.id);
    this.changed(e);
    if (before) this.shift(before, isAddressable(e) ? this.holds(e) : undefined);
  }

  /** Whether it keeps any count, or pieces of one, up to date. */
  private get keeps(): boolean {
    return !this.counts.empty || !this.splits.empty;
  }

  /** What an address, or a regular record's id, holds went from one record to another, or from or to nothing. */
  private shift(from: AnkhRecord | undefined, to: AnkhRecord | undefined): void {
    this.counts.shift(from, to);
    this.splits.shift(from, to);
  }

  private matchesFilter(e: AnkhRecord, where: Filter): boolean {
    return !rulesOut(where, e) && matches(this.indexedView(e), where, this.indexOf(e), this.metaOf);
  }

  /** What a record's address has as its current version, though it has expired; or a regular record itself. */
  private holds(e: AnkhRecord, also: AnkhRecord[] = []): AnkhRecord | undefined {
    if (!isAddressable(e)) return e;
    const held = this.backend.current(addressOf(e));
    return currentOf(held ? [...also, held] : also, this.definition(e.kind));
  }

  /** Do what writes all together or not at all; if it's undone, the counts kept may be of what isn't there. */
  private transaction<T>(fn: () => T): T {
    try {
      return this.backend.transaction(fn);
    } catch (err) {
      this.counts.clear();
      this.splits.clear();
      this.forgetDeparted();
      throw err;
    }
  }

  /** Records the backend holds no longer, though the store didn't delete them, as when it purges what has expired. */
  gone(records: Iterable<AnkhRecord>): void {
    const together = new Map<string, AnkhRecord[]>();
    for (const e of records) {
      this.changed(e);
      if (!this.keeps) continue;
      const item = uriOf(e);
      together.set(item, [...(together.get(item) ?? []), e]);
    }
    for (const es of together.values()) this.shift(this.holds(es[0]!, es), isAddressable(es[0]!) ? this.holds(es[0]!) : undefined);
  }

  /** A record came or went, which may change what subqueries found. */
  private changed(e: AnkhRecord): void {
    this.joins.touch(e);
  }

  /** Hide the versions at each address that deletion `d` names, if its author may delete them, first published no later than it (04 §5). */
  private removeAddresses(addresses: string[], d: AnkhRecord): void {
    for (const address of addresses) {
      const versions = this.versions(address);
      if (versions.length === 0 || !this.addressDeletersOf(versions[0]!).includes(d.author)) continue;
      const was = this.current(address)?.id;
      for (const v of versions) if (v.published <= d.published) this.depart(v, v.id === was, { rolled: false });
    }
  }

  // -------------------------------------------------------------------------
  // Reading (08)

  /** Does a candidate the backend found belong in the answer? */
  private admits(e: AnkhRecord, r: Read): boolean {
    const view = this.indexedView(e);
    if (this.isExpired(e) || !this.accepts(e, r.accept) || !matches(view, r.where, this.indexOf(e), r.meta) || !this.isReader(e, r.viewer)) return false;
    // A record of a kind with readers matches only a filter that names its kind (08 §12).
    if (this.hasReaders(e.kind) && !namesKind(r.where, e.kind)) return false;
    // Nor does one of an unlisted kind, but by a filter that also names the value it's found by (08 §12.1).
    const unlisted = this.definition(e.kind)?.unlisted;
    if (unlisted !== undefined && !(namesKind(r.where, e.kind) && namesValue(r.where, unlisted, valueAt(unlisted, e)))) return false;
    // Sorting on a field of the store's own considers only records with a value there, and on a body path only those whose kinds also index it sort (08 §2.1).
    if (isOwnMeta(r.sort)) return sortValue(view, r.sort, r.meta) !== undefined;
    return !r.sort.startsWith('body.') || (indexes(this.indexOf(e), r.sort.slice('body.'.length), 'sort') && sortValue(view, r.sort, r.meta) !== undefined);
  }

  private position(row: Row, r: Read): Position {
    const { id, published } = row.record;
    if (r.sort === SCORE) return { value: r.meta(row.record, 'score') as Scalar | undefined, published, id };
    return { value: sortValue(this.indexedView(row.record), r.sort, r.meta), id, ...(r.sort.startsWith('body.') || isOwnMeta(r.sort) ? { published } : {}) };
  }

  /**
   * Read up to `limit` records in a query's order, after `after`. Returns them,
   * and where to go on from, if there may be more: after the last record sent,
   * or, when the store stopped reading at `maxRead.page`, after the last it read.
   */
  private readPage(r: Read, limit: number, after: Position | undefined): { rows: Row[]; next?: Position } {
    // Whether each author has had their one match, in this page or before it, with `distinct` (08 §5.1).
    const had = r.distinct ? new Map<string, boolean>([[NOBODY, true]]) : undefined;
    // A page of none has no last record to go on from.
    if (limit === 0) return { rows: [] };
    const scan = this.backend.scan({ where: r.where, versions: r.versions, sort: r.sort, dir: r.dir, after, now: timestamp(this.now()) });
    const out: Row[] = [];
    let read = 0;
    if (scan.sorted) {
      let last: Row | Passed | undefined;
      const where = (row: Row | Passed) => ('passed' in row ? row.passed : this.position(row, r));
      for (const row of scan.rows) {
        if ('passed' in row) {
          if ((read += PASSED) > this.maxRead.page) return { rows: out, next: row.passed };
          last = row;
          continue;
        }
        if (row.score !== undefined) r.scores.set(row.record.id, row.score);
        if (++read > this.maxRead.page) return { rows: out, next: where(last!) };
        const before = last;
        last = row;
        const { author } = row.record;
        if (had?.get(author) || !this.admits(row.record, r)) continue;
        if (had) {
          // The page reads all that comes after `after`, so only a match before that has to be looked for.
          const earlier = after === undefined ? { found: false, read: 0 } : this.precedes(author, r, after);
          if (after !== undefined) read += LOOKED_UP + earlier.read;
          had.set(author, true);
          if (earlier.found) continue;
        }
        // With `distinct`, after the last one read, not the last sent, so that the next page doesn't read again what this one passed over.
        if (out.length === limit) return { rows: out, next: had ? where(before!) : this.position(out.at(-1)!, r) };
        out.push(row);
      }
      return { rows: out };
    }
    for (const row of scan.rows) {
      if ((read += 'passed' in row ? PASSED : 1) > this.maxRead.set) fail('unsupported', 'the query reads more records than this relay reads for one answer; narrow it');
      if (!('passed' in row) && this.admits(row.record, r)) out.push(row);
    }
    let sorted = out.map((row) => ({ row, p: this.position(row, r) })).sort((a, b) => comparePositions(a.p, b.p, r.dir));
    if (had) sorted = sorted.filter(({ row: { record: { author } } }) => !had.get(author) && had.set(author, true));
    if (after) sorted = sorted.filter((x) => comparePositions(x.p, after, r.dir) > 0);
    const page = sorted.slice(0, limit);
    return { rows: page.map((x) => x.row), next: sorted.length > limit ? page.at(-1)!.p : undefined };
  }

  /**
   * Does an author have a match no later in a query's order than a position,
   * and so in a page before it (08 §5.1)? Also how many records it read to tell.
   */
  private precedes(author: string, r: Read, position: Position): { found: boolean; read: number } {
    // What the filter says of the author holds for this one, as a record of theirs matched.
    const scan = this.backend.scan({ where: { ...r.where, author }, versions: r.versions, sort: r.sort, dir: r.dir, now: timestamp(this.now()) });
    let read = 0;
    for (const row of scan.rows) {
      if ((read += 'passed' in row ? PASSED : 1) > this.maxRead.set) fail('unsupported', 'the query reads more records than this relay reads for one answer; narrow it');
      const at = 'passed' in row ? row.passed : this.position(row, r);
      if (comparePositions(at, position, r.dir) > 0) {
        if (scan.sorted) break;
        continue;
      }
      if (!('passed' in row) && this.admits(row.record, r)) return { found: true, read };
    }
    return { found: false, read };
  }

  /**
   * Does a query's `accept` let a record through (08 §7)? What makes a
   * record unsupported (02 §8) must each be named: the DID method and type of
   * root of its author, the type of key that signed it unless its root signed it
   * (03 §3.11), and the types of CID of its id, its kind and its key. So must the type of the
   * key in an encryption key's record (06 §1). A record by nobody has only its id and
   * kind to check.
   */
  accepts(e: AnkhRecord, accept: Accept): boolean {
    const has = ([m, v]: Named) => v !== undefined && accept[m].has(v);
    let types = this.types.get(e.id);
    if (!types) {
      if (this.types.size > 10_000) this.types.clear();
      this.types.set(e.id, (types = namedTypes(e)));
    }
    return types.every(has) && (!isSigned(e) || isRootSigned(this.definition(e.kind)) || has(['signing', this.signingType(e)]));
  }
  /** What `namedTypes` found, by the records' ids: every query asks it of all that it reads. */
  private readonly types = new Map<string, Named[]>();

  /** Every record a filter matches, for a subquery or a count, which can't be cut short (08 §8, §11). */
  private readAll(where: Filter, versions: 'current' | 'all', viewer: string | undefined, accept: Accept, meta: MetaOf = this.metaOf): AnkhRecord[] {
    const r: Read = { where, versions, sort: versions === 'all' ? 'updated' : 'published', dir: -1, viewer, meta, accept, scores: new Map() };
    const scan = this.backend.scan({ where, versions, sort: r.sort, dir: r.dir, now: timestamp(this.now()) });
    const out: AnkhRecord[] = [];
    let read = 0;
    for (const row of scan.rows) {
      if ((read += 'passed' in row ? PASSED : 1) > this.maxRead.set) fail('unsupported', 'the query reads more records than this relay reads for one answer; narrow it');
      if (!('passed' in row) && this.admits(row.record, r)) out.push(row.record);
    }
    return out;
  }

  /**
   * A filter's subqueries replaced by what they find, as `viewer` may see, with
   * the query's `accept` (08 §8 rule 2). What each found is added to `joined`.
   */
  private resolve(q: Pick<Query, 'where' | 'accept'>, limits: QueryLimits, viewer: string | undefined, budget: Budget = newBudget(), joined: Joined[] = []): Filter {
    const accept = acceptOf(q);
    const run = (from: Filter, select: string) => {
      // Who asks matters only where it decides what they may read (08 §12).
      const whose = kindsAsked({ where: from }).some((k) => this.hasReaders(k)) ? viewer : undefined;
      const read = () => {
        const values = new Set<Scalar>();
        let until: string | undefined;
        for (const e of this.readAll(from, 'current', viewer, accept)) {
          if (e.expires !== undefined && (until === undefined || e.expires < until)) until = e.expires;
          for (const v of selected(this.indexedView(e), select, this.metaOf)) values.add(v);
        }
        return { values: [...values], ...(until === undefined ? {} : { until }) };
      };
      // What depends on a field of the store's own may change with no record to tell, so it's read each time.
      if (isOwnMeta(select) || this.namesOwn(from)) {
        joined.push({ values: [], changed: true });
        return read().values;
      }
      const found = this.joins.get(from, select, JSON.stringify([q.accept, whose]), this.now(), timestamp, read);
      joined.push(found);
      if (found.error) throw found.error;
      return found.values;
    };
    return resolveSubqueries(q.where, run, limits, budget);
  }

  /** A query checked, its subqueries resolved, and how to read it. */
  private prepare(q: Query, limits: QueryLimits, viewer: string | undefined, budget: Budget = newBudget(), joined: Joined[] = []): Read {
    const accept = acceptOf(q);
    const where = this.resolve(q, limits, viewer, budget, joined);
    const search = where.$text as string | undefined;
    const scores = new Map<string, number>();
    const meta: MetaOf = (e, name) => {
      if (name !== 'score') return this.metaOf(e, name);
      return search === undefined ? undefined : (scores.get(e.id) ?? textScore(this.indexedView(e), this.indexOf(e), search));
    };
    const versions = q.versions ?? 'current';
    const [sort, dir] = Object.entries(q.sort ?? { [versions === 'all' ? 'updated' : 'published']: -1 })[0]!;
    return { where, versions, sort, dir: dir as 1 | -1, distinct: q.distinct !== undefined, viewer, meta, accept, scores };
  }

  /** A query and its includes, all checked, ready to read. Their subqueries share the limit on values (08 §8). */
  private prepareAll(q: Query, limits: QueryLimits, viewer: string | undefined, joined: Joined[] = []): { read: Read; includes: Including[] } {
    this.checkReaders(q, viewer);
    const budget = newBudget();
    const read = this.prepare(q, limits, viewer, budget, joined);
    const includes = (q.include ?? []).map((x): Including => {
      const lookup = lookupOf(x.where);
      const d = this.definition(kindNamed(lookup.where) ?? '');
      // Of a kind the store doesn't know it has no records, so there is nothing to check, or to find.
      const problem = d && lookupProblem(lookup, d);
      if (problem) fail('invalid', problem);
      return { lookup, read: this.prepare({ where: lookup.where, versions: x.versions, accept: q.accept }, limits, viewer, budget, joined), fields: x.fields };
    });
    return { read, includes };
  }

  /** The values an include selects from some records, each once. */
  private valuesFor(x: Including, from: AnkhRecord[]): Scalar[] {
    return [...new Set(from.flatMap((e) => selected(this.indexedView(e), x.lookup.select, this.metaOf)))];
  }

  /** The records an include finds by some values, in the default order of its `versions` (08 §9). */
  private lookUp(x: Including, values: Scalar[]): AnkhRecord[] {
    if (values.length === 0) return [];
    const { read } = x;
    const found = this.readAll(lookupFilter({ ...x.lookup, where: read.where }, values), read.versions, read.viewer, read.accept, read.meta);
    return found
      .map((record) => ({ record, p: this.position({ record } as Row, read) }))
      .sort((a, b) => comparePositions(a.p, b.p, read.dir))
      .map((e) => e.record);
  }

  /**
   * What includes find for some records (08 §9), in order, each from those
   * records and what the ones before it found. Leaves out those in `seen`,
   * and adds the rest to it. `values` gives what to look up of the values an
   * include selects. `over` if there was more than the limits allow.
   */
  gather(from: AnkhRecord[], includes: Including[], limits: QueryLimits, seen: Set<string>, values: (x: number, found: Scalar[]) => Scalar[] = (_, v) => v, first = 0): { found: Found[]; over: boolean } {
    const pool = [...from];
    const found: Found[] = [];
    let over = false;
    for (let i = first; i < includes.length; i++) {
      const x = includes[i]!;
      let vs = values(i, this.valuesFor(x, pool));
      if (vs.length > limits.maxQueryValues) {
        over = true;
        vs = vs.slice(0, limits.maxQueryValues);
      }
      for (const record of this.lookUp(x, vs)) {
        if (seen.has(record.id)) continue;
        if (found.length === limits.maxIncluded) {
          over = true;
          break;
        }
        seen.add(record.id);
        found.push({ record, fields: x.fields });
        pool.push(record);
      }
    }
    return { found, over };
  }

  /**
   * Would an include find a record that just arrived, by a value selected
   * before (08 §10)? As `admitsLive`, and one of its values must be known.
   */
  includesLive(e: AnkhRecord, x: Including, known: ReadonlySet<Scalar>): boolean {
    if (!selected(this.indexedView(e), x.lookup.path, this.metaOf).some((v) => known.has(v))) return false;
    // The kind may be one the store learned since the query was prepared.
    if (lookupProblem(x.lookup, this.definition(e.kind)!) !== undefined) return false;
    return this.admitsLive(e, x.read);
  }

  /**
   * The first records a prepared query matches, whole, for a stream (08 §10).
   * It has no cursor to go on from, so unlike a page it can't be cut short: it
   * reads on, up to `maxRead.set` records, and is refused past that.
   */
  first(r: Read, limit: number): AnkhRecord[] {
    const out: AnkhRecord[] = [];
    let after: Position | undefined;
    for (let read = 0; ; read += this.maxRead.page) {
      if (read > this.maxRead.set) fail('unsupported', 'the query reads more records than this relay reads for one answer; narrow it');
      const { rows, next } = this.readPage(r, limit - out.length, after);
      for (const row of rows) out.push(row.record);
      if (next === undefined || out.length >= limit) return out;
      after = next;
    }
  }

  /**
   * A page of what a query matches (08 §5), in its order, shaped by its
   * `fields`, with the `meta` values they ask for, and a cursor if there may
   * be more; and with `include`, what that finds for the page, which is made
   * shorter if there is too much of it (08 §9). Throws `invalid:` for a malformed query and `unsupported:` for
   * one over the limits. `viewer` is who the request is authenticated as, if
   * anyone, which decides what it may read (08 §12). `limit`
   * applies when the query has none, and `maxLimit` caps either (10 §1.2).
   */
  page(input: unknown, o: { limits?: QueryLimits; viewer?: string; after?: string; limit?: number; maxLimit?: number } = {}): Page {
    const limits = o.limits ?? DEFAULT_LIMITS;
    const q = this.checked(checkQuery(input, limits, this.meta));
    if (q.limit === 0) fail('invalid', 'a page has a limit of at least 1; 0 is for a subscription to what arrives');
    const { read: r, includes } = this.prepareAll(q, limits, o.viewer);
    const limit = Math.min(q.limit ?? o.limit ?? Infinity, o.maxLimit ?? Infinity);
    let { rows, next } = this.readPage(r, limit, o.after === undefined ? undefined : decodeCursor(o.after));
    const gather = () => this.gather(rows.map((row) => row.record), includes, limits, new Set(rows.map((row) => row.record.id)));
    let more = gather();
    while (more.over && rows.length > 1) {
      rows = rows.slice(0, Math.ceil(rows.length / 2));
      next = this.position(rows.at(-1)!, r);
      more = gather();
    }
    return {
      records: rows.map((row) => project(row.record, q.fields, r.meta)),
      ...(q.include ? { included: more.found.map((f) => project(f.record, f.fields, this.metaOf)) } : {}),
      ...(more.over ? { incomplete: true as const } : {}),
      ...(next ? { next: encodeCursor(next) } : {}),
    };
  }

  /** The records of a query's first page, whole, whatever its `fields`. */
  query(input: unknown, limits: QueryLimits = DEFAULT_LIMITS, viewer?: string): AnkhRecord[] {
    const q = this.checked(checkQuery(input, limits, this.meta));
    this.checkReaders(q, viewer);
    return this.readPage(this.prepare(q, limits, viewer), q.limit ?? Infinity, undefined).rows.map((row) => row.record);
  }

  /** What a relay sends for a query's first page (08 §5), shaped by its `fields`. */
  answer(input: unknown, limits: QueryLimits = DEFAULT_LIMITS, viewer?: string): Answer[] {
    return this.page(input, { limits, viewer }).records;
  }

  /**
   * A query prepared to check records one at a time, as they arrive, for a
   * subscription (08 §10). Subqueries are resolved now; `refresh` resolves
   * them again (08 §8 rule 5).
   */
  live(input: unknown, limits: QueryLimits = DEFAULT_LIMITS, viewer?: string): LiveQuery {
    const live = this.watch(input, limits, viewer);
    live.refresh();
    return live;
  }

  /** As `live`, but its subqueries aren't resolved until `refresh`, which may throw: until it succeeds, nothing matches (12 §3.1). */
  watch(input: unknown, limits: QueryLimits = DEFAULT_LIMITS, viewer?: string): LiveQuery {
    const q = this.checked(checkQuery(input, limits, this.meta));
    if (q.distinct !== undefined) fail('invalid', 'a subscription has no distinct: what is first changes as records arrive');
    return new LiveQuery(this, q, viewer, limits, (joined) => this.prepareAll(q, limits, viewer, joined));
  }

  /**
   * Does a record that just arrived belong in what a prepared query reads? For
   * live queries. With `versions: "current"`, only a version that became
   * current when it was stored (08 §10).
   */
  admitsLive(e: AnkhRecord, r: Read): boolean {
    if (rulesOut(r.where, e)) return false;
    if (r.versions === 'current' && isAddressable(e) && this.current(addressOf(e))?.id !== e.id) return false;
    return this.admits(e, r);
  }

  /**
   * Is a record that just arrived, and that a prepared query reads, news to
   * who is pushed what it matches (12 §3.1)? Not if the version of its address
   * that was current before it matches too.
   */
  isNews(e: AnkhRecord, r: Read): boolean {
    if (!isAddressable(e)) return true;
    const before = currentOf(this.versions(addressOf(e)).filter((v) => v.id !== e.id), this.definition(e.kind));
    return before === undefined || !this.admits(before, r);
  }

  /**
   * Count what a query matches (08 §11): regular records, and addresses
   * whose current version matches; or with `versions: "all"`, records, every
   * version counted. With `distinct`, count who wrote them, but for nobody.
   */
  count(input: unknown, limits: QueryLimits = DEFAULT_LIMITS, viewer?: string): number {
    const q = this.checked(checkCountQuery(input, limits, this.meta));
    this.checkReaders(q, viewer);
    const joined: Joined[] = [];
    const where = this.resolve(q, limits, viewer, undefined, joined);
    return this.countOf(where, q, joined.length > 0) ?? this.tally(q, this.readAll(where, q.versions ?? 'current', viewer, acceptOf(q)));
  }

  /** Count what a query matches, and with each value of the condition its `by` names (08 §11.2). */
  countBy(input: unknown, limits: QueryLimits = DEFAULT_LIMITS, viewer?: string): { count: number; by: number[] } {
    const steps = this.counting(input, limits, viewer);
    for (;;) {
      const { done, value } = steps.next();
      if (done) return value;
    }
  }

  /**
   * As `countBy`. Count what a query matches, and then what it would if its condition on its
   * `by` had each of its values alone, in their order (08 §11.2). Yields
   * between them, so that others can be answered.
   */
  *counting(input: unknown, limits: QueryLimits = DEFAULT_LIMITS, viewer?: string): Generator<void, { count: number; by: number[] }> {
    const q = this.checked(checkCountQuery(input, limits, this.meta));
    if (q.by === undefined) fail('invalid', 'values are counted only if by says of what');
    const { by } = q;
    this.checkReaders(q, viewer);
    const joined: Joined[] = [];
    const where = this.resolve(q, limits, viewer, undefined, joined);
    const ops = where[by] as { $in: Scalar[] };
    const count = this.countOf(where, q, joined.length > 0);
    if (count !== undefined) {
      const each: number[] = [];
      for (const v of ops.$in) {
        yield;
        const n = this.countOf({ ...where, [by]: { ...ops, $in: [v] } }, q, joined.length > 0);
        if (n === undefined) break;
        each.push(n);
      }
      if (each.length === ops.$in.length) return { count, by: each };
    }
    // The backend can't, so all are read, once.
    const all = this.readAll(where, q.versions ?? 'current', viewer, acceptOf(q));
    const having = new Map<Scalar, AnkhRecord[]>(ops.$in.map((v) => [v, []]));
    for (const e of all) for (const v of new Set(selected(this.indexedView(e), by, this.metaOf))) having.get(v)?.push(e);
    return { count: this.tally(q, all), by: ops.$in.map((v) => this.tally(q, having.get(v)!)) };
  }

  /** How many records there are, or with `distinct`, authors. An address has one current version, so each is counted once. */
  private tally(q: Pick<Query, 'distinct'>, records: AnkhRecord[]): number {
    return q.distinct ? new Set(records.filter(isSigned).map((e) => e.author)).size : records.length;
  }

  /** What the backend counts of a filter, its subqueries resolved, as a query asks; undefined if it can't, and the records have to be read. */
  private countOf(where: Filter, q: Pick<Query, 'versions' | 'distinct' | 'accept'>, joined: boolean): number | undefined {
    const accept = acceptOf(q);
    const versions = q.versions ?? 'current';
    const now = timestamp(this.now());
    // A backend that can decide the filter exactly counts without reading the records; it can't apply an `accept` that leaves out what the store holds.
    // Nor can it tell who may read records of kinds with readers, or that are unlisted, so it counts only for filters that name kinds, none of them such (08 §12).
    if (!this.acceptsAll(accept) || !this.namesOnlyPublicKinds(where)) return undefined;
    if (q.distinct) return this.backend.countAuthors?.({ where, versions, now });
    // What a subquery finds changes, and with it everything that matches, so those counts aren't kept. Nor are those by work, which a record may get more of, or by a field of the store's own.
    const keeps = versions === 'current' && !joined && !namesWork(where) && !this.namesOwn(where);
    const kept = keeps ? this.counts.get(where, now) : undefined;
    if (kept !== undefined) return kept;
    const counted = this.backend.count?.({ where, versions, now });
    if (!counted) return undefined;
    if (keeps && counted.count >= this.keepCountsFrom) this.counts.keep(where, counted);
    return counted.count;
  }

  /** Count what a query matches in ranges of time, each with a fingerprint, as its `split` asks (08 §11.1). */
  split(input: unknown, limits: QueryLimits = DEFAULT_LIMITS, viewer?: string): SplitCount {
    const steps = this.splitting(input, limits, viewer);
    for (;;) {
      const { done, value } = steps.next();
      if (done) return value;
    }
  }

  /** As `split`, yielding now and then while it reads much, so that others can be answered, and records stored, in between. */
  *splitting(input: unknown, limits: QueryLimits = DEFAULT_LIMITS, viewer?: string): Generator<void, SplitCount> {
    const q = this.checked(checkCountQuery(input, limits, this.meta));
    if (q.split === undefined) fail('invalid', 'a count is split only if it says into how many');
    this.checkReaders(q, viewer);
    const joined: Joined[] = [];
    const { where, versions, accept } = this.prepare(q, limits, viewer, undefined, joined);
    // As with counts, what subqueries find changes, and records' work, and fields of the store's own, so it isn't kept.
    if (this.backend.entries && this.acceptsAll(accept) && versions === 'current' && joined.length === 0 && !namesWork(where) && !this.namesOwn(where)) {
      const read = (now: string): ReadEntries => (o) => this.entries(withoutTimes(where).base, versions, accept, { ...o, now });
      const kept = yield* this.splits.split(where, q.split, read, () => timestamp(this.now()), this.keepCountsFrom);
      if (kept) return kept;
    }
    const entries = this.entries(where, versions, accept)?.entries ?? this.readAll(where, versions, viewer, accept).map((e) => ({ id: e.id, updated: timeOf(e) })).sort(compareEntries);
    return splitEntries(entries, q.split);
  }

  /** What the backend can list of a filter's matches without the store reading them, but for what the filter can't find (08 §12); undefined if the store has to look. */
  private entries(where: Filter, versions: 'current' | 'all', accept: Accept, o: { after?: Entry; upto?: Entry; limit?: number; now?: string } = {}): ReturnType<ReadEntries> {
    const found = this.acceptsAll(accept) ? this.backend.entries?.({ now: timestamp(this.now()), ...o, where, versions }) : undefined;
    if (!found) return undefined;
    const more = found.length === o.limit;
    const hidden = new Set([...new Set(found.map((e) => e.kind))].filter((k) => this.hasReaders(k) || this.definition(k)?.unlisted !== undefined));
    // One that the filter names may be found, by some.
    for (const k of hidden) if (namesKind(where, k)) return undefined;
    return { entries: hidden.size === 0 ? found : found.filter((e) => !hidden.has(e.kind)), more };
  }

  /** Does a filter have a top-level condition on `kind` naming only kinds the store knows to have no readers, and not to be unlisted (08 §12)? */
  private namesOnlyPublicKinds(where: Filter): boolean {
    const k = where.kind;
    const named = typeof k === 'string' ? [k] : k !== null && typeof k === 'object' && !Array.isArray(k) ? [...('$eq' in k ? [k.$eq] : []), ...('$in' in k && Array.isArray(k.$in) ? k.$in : [])] : [];
    const conds = k !== null && typeof k === 'object' && !Array.isArray(k) ? Object.keys(k) : [];
    if (named.length === 0 || conds.some((c) => c !== '$eq' && c !== '$in')) return false;
    return named.every((x) => typeof x === 'string' && this.definition(x) !== undefined && !this.hasReaders(x) && this.definition(x)!.unlisted === undefined);
  }

  /** Does a filter ask for a field of the store's own, whose values may change (02 §4.8)? */
  private namesOwn(where: Filter): boolean {
    const text = JSON.stringify(where);
    return Object.keys(this.own).some((name) => text.includes(`"meta.${name}"`));
  }

  /** Does an `accept` let through every form the store supports, and so every record it holds (10 §1)? */
  private acceptsAll(accept: Accept): boolean {
    return ACCEPT_MEMBERS.every((m) => this.supports[m].every((v) => accept[m].has(v)));
  }
}

/** What a stream sends of a record (08 §10); or, as `incomplete`, that the one after it has more included than the limits let it send; or, as `gone`, that one that matched was deleted, or replaced by a version that doesn't match. */
export type Message = { event: 'record' | 'included'; data: Answer } | { event: 'incomplete' | 'gone'; data: { id: string } };

/** A query kept open (08 §10): gives what to send first, and then of records as they arrive. */
export class LiveQuery {
  readonly query: Query;
  readonly viewer: string | undefined;
  private readonly store: Store;
  private readonly limits: QueryLimits;
  private readonly prepare: (joined: Joined[]) => { read: Read; includes: Including[] };
  /** Absent while its subqueries find more than the limits allow. */
  private read?: Read;
  private includes: Including[] = [];
  /** What its subqueries found. */
  private joined: Joined[] = [];
  /** The kinds its filters name. */
  private readonly asked: string[];
  /** The values each include has selected so far, by which it finds records that arrive later. */
  private readonly known: Set<Scalar>[];
  /** The records sent, by id, with `include`: none is sent again as included. */
  private readonly sent = new Set<string>();

  constructor(store: Store, query: Query, viewer: string | undefined, limits: QueryLimits, prepare: (joined: Joined[]) => { read: Read; includes: Including[] }) {
    this.store = store;
    this.query = query;
    this.viewer = viewer;
    this.limits = limits;
    this.prepare = prepare;
    this.asked = kindsAsked(query);
    this.known = (query.include ?? []).map(() => new Set());
  }

  /** Whether its subqueries may find something else now: a record that could change what they found has come or gone, or one they found has expired. */
  get stale(): boolean {
    return this.joined.some((x) => isStale(x, () => timestamp(this.store.now())));
  }

  /** How many values and records it remembers, for its includes. */
  get remembered(): number {
    return this.known.reduce((n, s) => n + s.size, this.sent.size);
  }

  /** Resolve the subqueries again, with what the store holds now (08 §8 rule 5). If that throws, nothing matches until it's done again and doesn't. */
  refresh(): void {
    this.read = undefined;
    this.includes = [];
    this.joined = [];
    ({ read: this.read, includes: this.includes } = this.prepare(this.joined));
  }

  /**
   * The authors whose records alone it could have anything to send of, if its
   * filter names them, and nothing else decides what it finds. A relay with
   * many streams looks up those that a record is for.
   */
  get authors(): readonly string[] | undefined {
    const { where, include } = this.query;
    if (include !== undefined || this.joined.length > 0 || this.read === undefined) return undefined;
    const x = where.author;
    if (typeof x === 'string') return [x];
    return isObject(x) && Array.isArray(x.$in) ? (x.$in as string[]) : undefined;
  }

  /** Does a record that just arrived match? */
  matches(e: AnkhRecord): boolean {
    return this.read !== undefined && this.store.admitsLive(e, this.read);
  }

  /** Should a record that just arrived be pushed for this query (12 §3.1)? Throws as `arrive` does. */
  pushes(e: AnkhRecord): boolean {
    this.store.checkReaders(this.query, this.viewer, this.asked);
    return this.matches(e) && this.store.isNews(e, this.read!);
  }

  /** What to send of the records stored, up to `limit` of them. */
  stored(limit: number): Message[] {
    return limit === 0 ? [] : this.store.first(this.read!, limit).flatMap((e) => this.record(e));
  }

  /**
   * What to send of a record that just arrived: nothing, unless it matches, or
   * an include finds it by a value selected before. Throws `auth-required`, to
   * close the stream with, if the store has learned that a kind it names has
   * readers, and it isn't authenticated (08 §12).
   */
  arrive(e: AnkhRecord): Message[] {
    this.store.checkReaders(this.query, this.viewer, this.asked);
    if (this.matches(e)) return this.record(e);
    if (this.sent.has(e.id)) return [];
    const i = this.includes.findIndex((x, n) => this.store.includesLive(e, x, this.known[n]!));
    return i < 0 ? [] : [...this.before(e, i + 1), { event: 'included', data: project(e, this.includes[i]!.fields, this.store.metaOf) }];
  }

  /** What to send of what the record that just arrived deleted or replaced (08 §10). */
  gone(): Message[] {
    return this.read === undefined ? [] : this.store.departedFrom(this.read).map((id) => ({ event: 'gone', data: { id } }));
  }

  private record(e: AnkhRecord): Message[] {
    return [...this.before(e, 0), { event: 'record', data: project(e, this.query.fields, this.read!.meta) }];
  }

  /** What the includes from the `first` on find for a record, and hadn't yet, which goes before it. */
  private before(e: AnkhRecord, first: number): Message[] {
    if (this.includes.length === 0) return [];
    this.sent.add(e.id);
    const unknown = (i: number, found: Scalar[]) => {
      const vs = found.filter((v) => !this.known[i]!.has(v));
      for (const v of vs.slice(0, this.limits.maxQueryValues)) this.known[i]!.add(v);
      return vs;
    };
    const { found, over } = this.store.gather([e], this.includes, this.limits, this.sent, unknown, first);
    const out: Message[] = found.map((f) => ({ event: 'included', data: project(f.record, f.fields, this.store.metaOf) }));
    if (over) out.push({ event: 'incomplete', data: { id: e.id } });
    return out;
  }
}

/** Does a filter ask for records' work, which may grow (02 §7)? */
function namesWork(where: Filter): boolean {
  return JSON.stringify(where).includes('"meta.work.');
}

/** The one kind a filter names at its top level, if it does. */
function kindNamed(where: Filter): string | undefined {
  const k = where.kind as string | { $eq?: string } | undefined;
  return typeof k === 'string' ? k : k?.$eq;
}

/** A type that a record names, by the member of `accept` that it must be in (08 §7). Undefined if it has no name here. */
type Named = [keyof Accept, string | undefined];

/** The types that a record names in itself: all but its signing key's, which its key record has. */
function namedTypes(e: AnkhRecord): Named[] {
  const cids = (isSigned(e) ? [e.id, e.kind, e.key] : [e.id, e.kind]).map((cid): Named => ['cid', cidType(cid)]);
  if (!isSigned(e)) return cids;
  const root = rootOf(e.author);
  const encryption: Named[] = e.kind === ENCRYPTION_KEY_KIND ? [['encryption', keyTypeName(e.body.publicKey as string)]] : [];
  return [['did', didMethod(e.author)], ['root', root === undefined ? undefined : keyTypeName(root)], ...encryption, ...cids];
}
