// 10 §1: a relay's information document, which says only how it differs from
// what every relay does (07 §5), and its rules for records: which it takes,
// from whom, for how much work, and how long it keeps them (10 §1.1).

import { fail, isObject } from './codec.ts';
import { DELETION_KIND, ERASURE_KIND, HOMES_KIND, SIGNING_KEY_KIND, type Definition } from './kinds.ts';
import { checkRecordFilter, matchesRecord, type Filter, type OwnMeta, type QueryLimits, type Subquery } from './query.ts';
import { revocationOf, type AnkhRecord } from './record.ts';
import { checkFilesInfo, type FilesInfo } from './uploads.ts';
import { isWorkName, type Bits } from './work.ts';

/** Where a relay's information document is, at its URL (07 §1.2). */
export const INFO_PATH = '/.well-known/ankh/relay.json';

/** Is this a `path` (07 §1.2): empty, or segments of unreserved characters, each after a `/`, but none that URLs resolve? */
export const isBasePath = (x: unknown): x is string => typeof x === 'string' && /^(?:\/(?!\.\.?(?:\/|$))[A-Za-z0-9._~-]+)*$/.test(x);

/** How long a relay keeps something (10 §1.1). */
export type Days = number | 'forever';

/** The largest record a relay takes, unless its rule for it says otherwise (10 §1.1). */
export const MAX_RECORD_BYTES = 65_536;

/** What a relay asks of the records a filter matches, and does with them (10 §1.1). */
export interface PublishRule {
  where: Filter;
  /** The least work asked, by algorithm: that of any one is enough. */
  work?: Bits;
  /** Only authors the relay lets in. */
  restricted?: boolean;
  /** The largest record: `MAX_RECORD_BYTES` if absent. */
  maxBytes?: number;
  keep?: Days;
  history?: Days;
}

/** What a relay asks of requests (10 §1). */
export interface AuthPolicy {
  /** Whether reading takes authentication. */
  read?: boolean;
  /** Only identities the relay lets in may authenticate. */
  restricted?: boolean;
  work?: Bits;
}

export interface RelayLimits extends QueryLimits {
  maxDefinitionBytes: number;
  maxLimit: number;
  maxSubscriptions: number;
  maxQueryBytes: number;
  maxScheduled: number;
  maxScheduleDays: number;
  maxRegistrations: number;
  maxPushQueries: number;
  maxPushBytes: number;
}

/** Whose records a home gets for its users, and how long it keeps them (13 §4.1). */
export interface FollowsInfo {
  /** Whom a user follows: what these find with the user as `author` in their `$from`. */
  by: Subquery[];
  /** The most people it follows for one user: no limit if absent. */
  max?: number;
  /** Days it keeps copies: `"forever"` if absent. */
  keep?: Days;
  /** Only for users it lets in. */
  restricted?: boolean;
}

/** The least a relay's limits may be, and what they are if it doesn't say (10 §1.2). */
export const LIMIT_FLOORS: Readonly<RelayLimits> = {
  maxDefinitionBytes: 65_536,
  maxLimit: 100,
  maxSubscriptions: 20,
  maxQueryBytes: 4_194_304,
  maxConditions: 100,
  maxQueryValues: 1_000,
  maxSubqueries: 4,
  maxSubqueryValues: 10_000,
  maxIncludes: 8,
  maxIncluded: 1_000,
  maxScheduled: 100,
  maxScheduleDays: 90,
  maxRegistrations: 20,
  maxPushQueries: 10,
  maxPushBytes: 65_536,
};

/** A relay that says nothing takes every record (10 §1.1). */
export const DEFAULT_RULES: readonly PublishRule[] = [{ where: {} }];

/** The forms a relay takes, if more than every relay does (10 §1). */
const ACCEPTS = ['did', 'root', 'signing', 'encryption', 'cid', 'members', 'indexModes'] as const;

/** An information document (10 §1). Whatever else it does is a member too, by its name. */
export interface RelayInfo {
  /** Where its endpoints are, after its URL (07 §1.2). */
  path: string;
  name?: string;
  description?: string;
  icon?: string;
  operator?: string;
  contact?: string;
  terms?: string;
  limits?: Partial<RelayLimits>;
  auth?: AuthPolicy;
  publish?: PublishRule[];
  meta?: Record<string, OwnMeta>;
  accept?: Partial<Record<(typeof ACCEPTS)[number], string[]>>;
  /** What files it takes, if it stores any (11 §7). */
  files?: FilesInfo;
  /** Whose records it gets from their homes for its users, if it does (13 §4.1). */
  follows?: FollowsInfo;
  /** It's on Nostr too, at the same host (07 §5.2). */
  nostr?: Record<string, unknown>;
}

/** An information document with what it leaves out filled in. */
export type FullInfo = RelayInfo & { limits: RelayLimits; auth: AuthPolicy; publish: readonly PublishRule[] };

const isCount = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
const isDays = (x: unknown) => x === 'forever' || (isCount(x) && x > 0);
const isStrings = (x: unknown) => Array.isArray(x) && x.every((s) => typeof s === 'string');

/** Check what `publish` and `auth` have in common. */
function checkAsks(x: Record<string, unknown>, where: string): void {
  if ('work' in x && !(isObject(x.work) && Object.keys(x.work).length > 0 && Object.entries(x.work).every(([alg, bits]) => isWorkName(alg) && isCount(bits)))) {
    fail('invalid', `${where}: work is an object of bits, by algorithm`);
  }
  if ('restricted' in x && typeof x.restricted !== 'boolean') fail('invalid', `${where}: restricted is true or false`);
}

/** Validate the `meta` fields of a relay's own (10 §1). Throws `invalid:`. */
export function checkOwnMeta(meta: unknown): void {
  if (!isObject(meta)) fail('invalid', 'meta is an object of fields');
  for (const [name, f] of Object.entries(meta)) {
    if (!isObject(f) || !['integer', 'string', 'boolean', 'timestamp'].includes(f.type as string)) fail('invalid', `meta: ${name} has a type`);
    if ('sort' in f && typeof f.sort !== 'boolean') fail('invalid', `meta: ${name}: sort is true or false`);
    if (f.sort === true && f.type === 'boolean') fail('invalid', `meta: ${name}: nothing is sorted true or false`);
  }
}

/** Validate what a relay says of whom it follows (13 §4.1). Members it doesn't know are ignored. `known` is as in `checkRules`. Throws `invalid:`. */
export function checkFollowsInfo(x: unknown, known = false): FollowsInfo {
  if (!isObject(x)) fail('invalid', 'follows is an object');
  if (!Array.isArray(x.by) || x.by.length === 0) fail('invalid', 'follows: by is an array of at least one subquery');
  for (const s of x.by) {
    if (!isObject(s) || typeof s.$select !== 'string' || Object.keys(s).some((k) => k !== '$from' && k !== '$select')) fail('invalid', 'follows: by has subqueries, of $from and $select');
    if (isObject(s.$from) && 'author' in s.$from) fail('invalid', 'follows: the author in $from is the user');
    checkRecordFilter(s.$from, known);
  }
  if ('max' in x && !(isCount(x.max) && x.max > 0)) fail('invalid', 'follows: max is a number of people');
  if ('keep' in x && !isDays(x.keep)) fail('invalid', 'follows: keep is a number of days, or "forever"');
  if ('restricted' in x && typeof x.restricted !== 'boolean') fail('invalid', 'follows: restricted is true or false');
  return x as unknown as FollowsInfo;
}

/** Validate a relay's rules (10 §1.1). Members it doesn't know are ignored. With `known`, as for a relay's own, filters with anything this version doesn't know are `unsupported:`. Throws `invalid:`. */
export function checkRules(rules: unknown, known = false): PublishRule[] {
  if (!Array.isArray(rules)) fail('invalid', 'publish is an array of rules');
  for (const [i, r] of rules.entries()) {
    const at = `publish[${i}]`;
    if (!isObject(r) || !('where' in r)) fail('invalid', `${at}: a rule has a where`);
    checkRecordFilter(r.where, known);
    checkAsks(r, at);
    if ('maxBytes' in r && !isCount(r.maxBytes)) fail('invalid', `${at}: maxBytes is a number of bytes`);
    for (const m of ['keep', 'history']) if (m in r && !isDays(r[m])) fail('invalid', `${at}: ${m} is a number of days, or "forever"`);
    if (typeof r.history === 'number' && r.history < 30) fail('invalid', `${at}: history is at least 30 days`);
  }
  return rules as PublishRule[];
}

/**
 * Read a relay's information document as a client does (10 §1): check it, and
 * fill in what it leaves out. Members it doesn't know are ignored. Throws
 * `invalid:`, as for a limit below its floor.
 */
export function readInfo(x: unknown): FullInfo {
  if (!isObject(x)) fail('invalid', 'an information document is an object');
  if (!isBasePath(x.path)) fail('invalid', 'path is empty, or like /ankh');
  const { limits = {}, auth = {}, accept = {}, publish = DEFAULT_RULES } = x;
  if (!isObject(limits)) fail('invalid', 'limits is an object');
  for (const [name, floor] of Object.entries(LIMIT_FLOORS)) {
    if (name in limits && !(isCount(limits[name]) && limits[name] >= floor)) fail('invalid', `limits: ${name} is at least ${floor}`);
  }
  if (!isObject(auth)) fail('invalid', 'auth is an object');
  checkAsks(auth, 'auth');
  if ('read' in auth && typeof auth.read !== 'boolean') fail('invalid', 'auth: read is true or false');
  if (!isObject(accept)) fail('invalid', 'accept is an object');
  for (const m of ACCEPTS) if (m in accept && !isStrings(accept[m])) fail('invalid', `accept: ${m} is an array of strings`);
  if ('meta' in x) checkOwnMeta(x.meta);
  if ('files' in x) checkFilesInfo(x.files);
  if ('follows' in x) checkFollowsInfo(x.follows);
  if ('nostr' in x && !isObject(x.nostr)) fail('invalid', 'nostr is an object');
  return { ...(x as unknown as RelayInfo), limits: { ...LIMIT_FLOORS, ...limits }, auth, publish: checkRules(publish) };
}

/** Is this relay for files alone (07 §5.1)? It stores them, and its rules take only key records. */
export function isForFilesAlone({ files, publish = DEFAULT_RULES }: Pick<RelayInfo, 'files'> & { publish?: readonly PublishRule[] }): boolean {
  const onlyKeys = (kind: unknown) => kind === SIGNING_KEY_KIND || (isObject(kind) && Array.isArray(kind.$in) && kind.$in.length > 0 && kind.$in.every((k) => k === SIGNING_KEY_KIND));
  return files !== undefined && publish.length > 0 && publish.every((r) => onlyKeys((r.where as Record<string, unknown>).kind));
}

/** The rule a record goes by (10 §1.1): the first whose `where` matches it, or undefined if the relay doesn't take it, or that depends on something this version doesn't know (03 §5.17). `d` defines its kind. */
export function ruleFor<R extends { where: Filter }>(rules: readonly R[], e: AnkhRecord, d: Definition): R | undefined {
  for (const r of rules) {
    const matches = matchesRecord(e, r.where, d);
    if (matches !== false) return matches ? r : undefined;
  }
  return undefined;
}

/**
 * Does a relay take a record whatever its rules say, and without a challenge,
 * from an identity whose key records it holds (10 §1.1, §2)? A deletion, an
 * erasure, a key record that revokes a key, or a record of its homes (13 §2).
 */
export function isAlwaysTaken(e: AnkhRecord): boolean {
  return e.kind === DELETION_KIND || e.kind === ERASURE_KIND || e.kind === HOMES_KIND || (e.kind === SIGNING_KEY_KIND && revocationOf(e) !== undefined);
}
