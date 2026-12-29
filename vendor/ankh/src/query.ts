// 08: queries in a filter syntax modeled on MongoDB's,
// `meta`, `fields`, subqueries, and counts.
//
// `checkQuery` validates a query as a relay would before running it.
// `matches` tests one record against a filter whose subqueries have already
// been replaced by the sets they produce (see Store.query), and `project`
// shapes a record as `fields` asks (see Store.answer).

import { canonical, CID_TYPES, fail, isObject, isTimestamp } from './codec.ts';
import { deletedTargets, HEADER, MEMBERS, sizeOf, uriOf, valuesAt, type AnkhRecord } from './record.ts';
import { FIELD_NAME, standardKinds, type Definition, type IndexMap, type IndexMode } from './kinds.ts';
import { checkSplit } from './sync.ts';
import { WORK_ALGORITHMS, workOf } from './work.ts';

export type Scalar = string | number | boolean;
export type Filter = { [key: string]: unknown };

export interface Subquery {
  $from: Filter;
  $select: string;
}

/** What a query sends of each record (08 §6): record paths, all 1 or all 0, and `meta` paths, 1. */
export type Fields = Record<string, 0 | 1>;

export interface Query {
  where: Filter;
  sort?: Record<string, 1 | -1>;
  limit?: number;
  versions?: 'current' | 'all';
  /** Only the first match of each author, in the query's order (08 §5.1). */
  distinct?: 'author';
  fields?: Fields;
  accept?: AcceptQuery;
  /** Records to send with the ones it matches, found by values in them (08 §9). */
  include?: Include[];
}

/** `$in` a page's own values: a subquery without `$from` (08 §9). */
export interface PageValues {
  $select: string;
}

/** Records a query sends besides those it matches (08 §9): a filter with one condition `$in` a `PageValues`. */
export interface Include {
  where: Filter;
  versions?: 'current' | 'all';
  fields?: Fields;
}

/**
 * What a client can use (08 §7): the DID methods, types of root and
 * signing key, and types of CID of the records it can check, and the types of
 * encryption key it can encrypt to. Members a later
 * version adds are allowed, and ignored.
 */
export type AcceptQuery = Partial<Record<AcceptMember, string[]>> & Record<string, unknown>;

/** The members of `accept` this version defines (08 §7). */
export const ACCEPT_MEMBERS = ['did', 'root', 'signing', 'encryption', 'cid'] as const;
export type AcceptMember = (typeof ACCEPT_MEMBERS)[number];

/** What `accept` lets through, each member a set; values a relay doesn't know match nothing, as if dropped. */
export type Accept = Readonly<Record<AcceptMember, ReadonlySet<string>>>;

/**
 * What this version defines, which a query without `accept`, or without one
 * of its members, asks for (08 §7). Fixed: a later version that adds a form
 * doesn't add it here.
 */
export const DEFAULT_ACCEPT: Readonly<Record<AcceptMember, readonly string[]>> = {
  did: ['key'],
  root: ['slhdsa-sha2-128s-pub'],
  signing: ['falcon-512-pub'],
  encryption: ['mlkem-1024-pub'],
  cid: CID_TYPES,
};

/** What a query's `accept` lets through, its absent members the defaults (08 §7). Assumes it passed checkQuery. */
export function acceptOf(q: Pick<Query, 'accept'>): Accept {
  const a = q.accept ?? {};
  return Object.fromEntries(ACCEPT_MEMBERS.map((m) => [m, new Set((a[m] as string[] | undefined) ?? DEFAULT_ACCEPT[m])])) as unknown as Accept;
}

/** Validate `accept` (08 §7): an object whose members this version defines are arrays of strings, and whose others it ignores. */
function checkAccept(a: unknown): void {
  if (!isObject(a)) fail('invalid', 'accept is an object');
  for (const m of ACCEPT_MEMBERS) {
    if (!(m in a)) continue;
    const v = a[m];
    if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) fail('invalid', `accept: ${m} is an array of strings`);
  }
}

/** What a relay knows about a record, by name, which queries reach as `meta.<name>` (02 §4). `work` has a member for each algorithm. */
export type Meta = Record<string, Scalar | string[] | Record<string, number>>;
export type MetaType = 'integer' | 'string' | 'boolean' | 'timestamp';

/** Before the name of an algorithm, a record's work by it (02 §4.5). */
const WORK = 'work.';

/**
 * The `meta` fields this specification defines (02 §4), and their types.
 * Every relay gives them all. `deletes` is an array of strings. A relay may
 * give fields of its own besides (10 §1). A record's work is a field for each
 * algorithm the relay has (02 §4.5). What forms a record has is for `accept`, not `meta` (02 §4).
 */
export const CORE_META: Readonly<Record<string, MetaType>> = {
  bytes: 'integer',
  deletes: 'string',
  received: 'timestamp',
  score: 'integer',
  seq: 'integer',
  uri: 'string',
  ...Object.fromEntries(Object.keys(WORK_ALGORITHMS).map((alg) => [WORK + alg, 'integer' as const])),
};

/** A `meta` field of a relay's own, as its information document lists it (10 §1). With `sort`, queries can sort by it (02 §4.8). */
export interface OwnMeta {
  type: MetaType;
  description?: string;
  sort?: boolean;
}

/** A relay's `meta` fields: those it gives, with their types. The reference store gives every core one. */
export type MetaFields = Readonly<Record<string, MetaType | OwnMeta>>;

/** A `meta` value of a record, or undefined if it has none (what it deletes, for one that deletes nothing). */
export type MetaOf = (e: AnkhRecord, name: string) => Scalar | string[] | undefined;

/**
 * The `meta` values read from the record alone: its URI, its size in bytes
 * of canonical form without `work`, and its work by each algorithm; and from it and its kind's
 * definition, `d`, what it deletes (02 §4). `seq`, `received` and `score`
 * need the relay.
 */
export function recordMeta(e: AnkhRecord, name: string, d: Definition | undefined = standardKinds(e.kind)): Scalar | string[] | undefined {
  if (name.startsWith(WORK)) return workOf(e, name.slice(WORK.length));
  switch (name) {
    case 'deletes': {
      const { ids, addresses, identities } = d ? deletedTargets(e, d) : { ids: [], addresses: [], identities: [] };
      const all = [...ids, ...addresses, ...identities];
      return all.length > 0 ? all : undefined;
    }
    case 'uri':
      return uriOf(e);
    case 'bytes':
      return sizeOf(e);
  }
  return undefined;
}

/** What a relay sends for a record (08 §6): the record, or with `fields`, what they ask for of it, with `meta`. */
export type Answer = { id: string; meta?: Meta } & Record<string, unknown>;

/** A relay's limits on queries (08 §13, 10 §1). */
export interface QueryLimits {
  /** Operators in all of a query's filters, a value compared by itself counting as one (10 §1.2). */
  maxConditions: number;
  maxQueryValues: number;
  maxSubqueries: number;
  maxSubqueryValues: number;
  maxIncludes: number;
  maxIncluded: number;
}

/** The records a relay sends for a query without `limit` (08 §1). */
export const DEFAULT_LIMIT = 20;

export const DEFAULT_LIMITS: QueryLimits = {
  maxConditions: 100,
  maxQueryValues: 1_000,
  maxSubqueries: 4,
  maxSubqueryValues: 10_000,
  maxIncludes: 8,
  maxIncluded: 1_000,
};

/** The sort for relevance, with `$text` (08 §3). */
export const SCORE = 'meta.score';
/** The sort for the order the relay stored records in (02 §4.2). */
export const SEQ = 'meta.seq';
const META = 'meta.';
/** What a record deletes (02 §4.6): the one `meta` path with several values, and the one a filter on one record may use, as its kind fixes it (03 §5.17). */
const DELETES = 'meta.deletes';
const TIMESTAMP_FIELDS = new Set(['published', 'updated', 'expires', 'meta.received']);
/** Members a filter can't name: `sig` and `work` aren't indexed (08 §13). */
const UNINDEXED = new Set(['sig', 'work']);
/** Members with one value, where `$all` and `$only` have nothing to add: all of them. */
// Made on first use: kinds.ts checks filters with this module, so it may load before record.ts has finished.
let singleValued: ReadonlySet<string> | undefined;
const isSingleValued = (field: string) => (field.startsWith(META) && field !== DELETES) || (singleValued ??= new Set(HEADER)).has(field);
const LOGIC = new Set(['$and', '$or']);
const RANGE = new Set(['$gt', '$gte', '$lt', '$lte']);

function isScalar(x: unknown): x is Scalar {
  return typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && Number.isSafeInteger(x));
}

export function isSubquery(x: unknown): x is Subquery {
  return isObject(x) && '$from' in x;
}

/** A `meta` path the relay gives (08 §2): `invalid` if it isn't a field name, `unsupported` if the relay doesn't give it. */
function checkMeta(path: string, meta: MetaFields): void {
  const name = path.slice(META.length);
  if (!FIELD_NAME.test(name.startsWith(WORK) ? name.slice(WORK.length) : name)) fail('invalid', `not a meta field: ${path}`);
  if (!Object.hasOwn(meta, name)) fail('unsupported', `this relay doesn't give ${path}`);
}

/** Is this a path to a `meta` field that only some relays have, and not one this specification defines (02 §4.8)? */
export function isOwnMeta(path: string): boolean {
  return path.startsWith(META) && !`${path}.`.startsWith(META + WORK) && !Object.hasOwn(CORE_META, path.slice(META.length));
}

const sortsBy = (field: MetaType | OwnMeta | undefined) => typeof field === 'object' && field.sort === true;

/** A field a filter can name: a header member, a body path or a `meta` path (08 §2). */
function checkPath(path: string, inElement: boolean, c: Pick<Check, 'meta' | 'standalone'>): void {
  if (inElement) {
    if (!path.split('.').every((s) => FIELD_NAME.test(s))) fail('invalid', `not a field path: ${path}`);
    return;
  }
  if (HEADER.includes(path) && !UNINDEXED.has(path)) return;
  if (path.startsWith(META)) {
    if (c.standalone && path === DELETES) return;
    if (path === SCORE) fail('invalid', `${path} is only sorted on and sent, with $text`);
    checkMeta(path, c.meta);
    return;
  }
  const [first, ...rest] = path.split('.');
  if (first !== 'body' || rest.length === 0 || !rest.every((s) => FIELD_NAME.test(s))) {
    refuseName(path, `unknown field ${path}: name a member of the record, a body path like body.topics, or a meta path like meta.bytes`);
  }
}

interface Check {
  limits: QueryLimits;
  meta: MetaFields;
  /** The subqueries so far, as canonical JSON: the same one again counts once (10 §1.2). */
  subqueries: Set<string>;
  conditions: { count: number };
  /** A field of type `filter` (03 §5.17), which has fewer names than a query. `later`: others that a later version may define are left alone; `known`: they're `unsupported`. */
  standalone?: 'later' | 'known';
}

/** The members of a query (08 §1). */
const MEMBERS_OF_QUERY = ['where', 'sort', 'limit', 'versions', 'distinct', 'fields', 'accept', 'include'];
/** Those that only a count has (08 §11). */
const MEMBERS_OF_COUNT = ['split', 'by'];

/** The operators of a field of type `filter` (03 §5.17): what they mean never changes. */
const RECORD_OPERATORS = new Set(['$eq', '$ne', '$in', '$nin', '$all', '$only', '$gt', '$gte', '$lt', '$lte', '$exists']);

/**
 * Is this name in a field of type `filter` one that a later version may
 * define (03 §5.17): an operator, or a path from something other than the
 * members a record has? What depends on it is unknown.
 */
function isLater(name: string): boolean {
  if (name.startsWith('$')) return !RECORD_OPERATORS.has(name) && !LOGIC.has(name) && FIELD_NAME.test(name.slice(1));
  const names = name.split('.');
  return name !== DELETES && !MEMBERS.includes(names[0]!) && names.every((s) => FIELD_NAME.test(s));
}

/** The operators of a query's filters (08 §2, §3, §8), wherever they go. */
const OPERATORS = new Set([...RECORD_OPERATORS, ...LOGIC, '$elemMatch', '$not', '$autocomplete', '$text', '$from', '$select']);

/**
 * Refuse a name in a query that isn't one here (08 §1): `unsupported` if a
 * later version may define it, so that whoever asks knows the relay may only
 * be older than they are, and otherwise `invalid`.
 */
function refuseName(name: string, message: string): never {
  const later = name.startsWith('$') ? !OPERATORS.has(name) && FIELD_NAME.test(name.slice(1)) : isLater(name);
  return fail(later ? 'unsupported' : 'invalid', message);
}

/** The same, of a member of a query or an include. */
function refuseMember(name: string, message: string): never {
  const later = FIELD_NAME.test(name) && !MEMBERS_OF_QUERY.includes(name) && !MEMBERS_OF_COUNT.includes(name);
  return fail(later ? 'unsupported' : 'invalid', message);
}

/** The same, of what's beside `$select`, where only operators go. */
function refuseBeside(name: string, message: string): never {
  return name.startsWith('$') ? refuseName(name, message) : fail('invalid', message);
}

/** Pass over a name that a later version may define, or refuse it where only what is known will do. */
function skipsLater(name: string, c: Check): boolean {
  if (!c.standalone || !isLater(name)) return false;
  if (c.standalone === 'known') fail('unsupported', `a filter on one record has no ${name} that this version knows`);
  return true;
}

function checkValue(field: string, op: string, v: unknown): void {
  if (!isScalar(v)) fail('invalid', `${field}: ${op} takes a string, integer or boolean`);
  if (TIMESTAMP_FIELDS.has(field) && !isTimestamp(v)) fail('invalid', `${field}: compare it with a timestamp`);
}

/** Count an operator (10 §1.2). Filters nest only by operators, so this bounds how deep they go too. */
function countCondition(c: Check): void {
  if (++c.conditions.count > c.limits.maxConditions && !c.standalone) fail('unsupported', `more than ${c.limits.maxConditions} conditions`);
}

function checkOperators(field: string, ops: Record<string, unknown>, c: Check, inElement: boolean): void {
  for (const [op, v] of Object.entries(ops)) {
    countCondition(c);
    if (skipsLater(op, c)) continue;
    switch (op) {
      case '$eq':
      case '$ne':
        checkValue(field, op, v);
        break;
      case '$gt':
      case '$gte':
      case '$lt':
      case '$lte':
        checkValue(field, op, v);
        if (typeof v === 'boolean') fail('invalid', `${field}: ${op} compares strings or integers`);
        break;
      case '$in':
      case '$nin':
        if (isSubquery(v)) {
          if (c.standalone) fail('invalid', `${field}: a filter on one record has no subqueries`);
          if (inElement) fail('invalid', `${field}: subqueries can't be used inside $elemMatch`);
          checkSubquery(v, c);
          break;
        }
        if (!Array.isArray(v)) fail('invalid', `${field}: ${op} takes an array or a subquery`);
        if (v.length > c.limits.maxQueryValues && !c.standalone) fail('unsupported', `${field}: more than ${c.limits.maxQueryValues} values`);
        v.forEach((x) => checkValue(field, op, x));
        break;
      case '$all':
      case '$only':
        if (!inElement && isSingleValued(field)) fail('invalid', `${field} has one value, so it takes $eq or $in, not ${op}`);
        if (!Array.isArray(v)) fail('invalid', `${field}: ${op} takes an array`);
        if (v.length > c.limits.maxQueryValues && !c.standalone) fail('unsupported', `${field}: more than ${c.limits.maxQueryValues} values`);
        v.forEach((x) => checkValue(field, op, x));
        break;
      case '$exists':
        if (typeof v !== 'boolean') fail('invalid', `${field}: $exists takes true or false`);
        break;
      case '$not':
        if (!isObject(v) || Object.keys(v).length === 0 || !Object.keys(v).every((k) => k.startsWith('$'))) {
          fail('invalid', `${field}: $not takes an object of operators`);
        }
        checkOperators(field, v, c, inElement);
        break;
      case '$elemMatch':
        if (!isObject(v)) fail('invalid', `${field}: $elemMatch takes a filter`);
        if (Object.keys(v).every((k) => k.startsWith('$') && !LOGIC.has(k))) checkOperators(field, v, c, true);
        else checkFilter(v, c, true);
        break;
      case '$autocomplete':
        if (typeof v !== 'string' || words(v).length === 0) fail('invalid', `${field}: $autocomplete takes text`);
        break;
      case '$text':
        fail('invalid', `${field}: $text searches the whole record, at the top level of where`);
      default:
        refuseName(op, `${field}: unknown operator ${op}`);
    }
  }
}

function checkFilter(f: unknown, c: Check, inElement = false, top = false): void {
  if (!isObject(f)) fail('invalid', 'a filter is an object');
  for (const [k, v] of Object.entries(f)) {
    if (skipsLater(k, c)) continue;
    if (LOGIC.has(k)) {
      countCondition(c);
      if (!Array.isArray(v) || v.length === 0) fail('invalid', `${k} takes a non-empty array of filters`);
      v.forEach((x) => checkFilter(x, c, inElement));
      continue;
    }
    if (k === '$text') {
      countCondition(c);
      if (!top) fail('invalid', '$text goes at the top level of where, not in a subquery or $and, $or or $elemMatch');
      if (typeof v !== 'string') fail('invalid', '$text takes text');
      parseSearch(v);
      continue;
    }
    if (k.startsWith('$')) refuseName(k, `unknown operator ${k}`);
    checkPath(k, inElement, c);
    if (isObject(v)) {
      if (Object.keys(v).length === 0 || !Object.keys(v).every((o) => o.startsWith('$'))) {
        fail('invalid', `${k}: a filter can't match a whole object; use operators or a dotted path`);
      }
      checkOperators(k, v, c, inElement);
    } else {
      countCondition(c);
      checkValue(k, '$eq', v);
    }
  }
}

function checkSubquery(s: Subquery, c: Check): void {
  for (const k of Object.keys(s)) if (k !== '$from' && k !== '$select') refuseBeside(k, `a subquery has $from and $select, not ${k}`);
  if (typeof s.$select !== 'string') fail('invalid', '$select names a field');
  checkPath(s.$select, false, c);
  checkFilter(s.$from, c);
  if (c.subqueries.add(canonical(s)).size > c.limits.maxSubqueries) fail('unsupported', `more than ${c.limits.maxSubqueries} subqueries`);
}

/** The values of a record at a path that a subquery or an include selects, arrays by their elements (08 §8). */
export function selected(e: AnkhRecord, path: string, meta: MetaOf = recordMeta): Scalar[] {
  return leaves(valuesOf(e, path, false, meta)).filter(isScalar);
}

function isPageValues(x: unknown): x is PageValues {
  return isObject(x) && '$select' in x && !('$from' in x);
}

/** An include taken apart (08 §9): the path it looks up, the one it selects, and its filter without that condition. */
export interface Lookup {
  path: string;
  select: string;
  where: Filter;
}

/** Take an include's filter apart. Throws `invalid:` unless exactly one condition, at its top level, is `$in` the page's values. */
export function lookupOf(where: Filter): Lookup {
  const found = Object.entries(where).filter(([, v]) => isObject(v) && isPageValues(v.$in));
  if (found.length !== 1) fail('invalid', 'an include has one condition, at the top level of its where, that is $in the values its $select finds, with no $from');
  const [path, ops] = found[0] as [string, { $in: PageValues } & Record<string, unknown>];
  const { $in, ...others } = ops;
  const { [path]: _, ...rest } = where;
  return { path, select: $in.$select, where: Object.keys(others).length > 0 ? { ...rest, [path]: others } : rest };
}

/** The filter that looks up these values: the include's, with them in place of its `$select`. */
export function lookupFilter(l: Lookup, values: Scalar[]): Filter {
  return { ...l.where, [l.path]: { ...(l.where[l.path] as Record<string, unknown> | undefined), $in: values } };
}

/** Does a condition name one value: the value, or `$eq` with it? */
function namesOne(v: unknown): boolean {
  return typeof v === 'string' || (isObject(v) && typeof v.$eq === 'string');
}

/**
 * Validate an include (08 §9). It's a lookup: each value finds at most one
 * address, or one record. By `slot` alone, or by a body field, it does only in
 * some kinds, which takes the kind's definition to tell, so the store checks
 * that (`lookupProblem`).
 */
function checkInclude(x: unknown, c: Check): void {
  if (!isObject(x) || !isObject(x.where)) fail('invalid', 'an include has a where');
  for (const k of Object.keys(x)) if (!['where', 'versions', 'fields'].includes(k)) refuseMember(k, `unknown member of an include ${k}`);
  const l = lookupOf(x.where);
  for (const k of Object.keys((x.where[l.path] as { $in: object }).$in)) if (k !== '$select') refuseBeside(k, `an include has nothing beside $select, not ${k}`);
  if (typeof l.select !== 'string') fail('invalid', '$select names a field');
  checkPath(l.select, false, c);
  checkFilter(lookupFilter(l, []), c);
  if (l.path === 'author' || l.path === 'slot' || l.path.startsWith('body.')) {
    const one = l.path === 'author' ? ['kind', 'slot'] : l.path === 'slot' ? ['kind'] : ['kind', 'author'];
    for (const k of one) if (!namesOne(l.where[k])) fail('invalid', `an include that looks up ${l.path} names one ${k}`);
  } else if (!['id', 'meta.uri'].includes(l.path)) {
    fail('invalid', `an include looks up id, meta.uri, author, slot or a body field, not ${l.path}`);
  }
  if ('versions' in x && x.versions !== 'current' && x.versions !== 'all') fail('invalid', 'versions is "current" or "all"');
  if ('fields' in x) checkFields(x.fields, x.where, c.meta);
}

/**
 * Why a value may find more than one address of the kind an include names
 * (08 §9), or undefined if it finds one at most. With no one author named, a
 * slot must be made `from` its author. A body field must hold one value, and
 * the slot be made from it, and from nothing else but the author and body
 * fields that hold one value too, which the filter names.
 */
export function lookupProblem(l: Lookup, d: Definition): string | undefined {
  const from = d.slot?.from ?? [];
  if (l.path === 'slot' && !namesOne(l.where.author) && !from.includes('author')) {
    return `an include that looks up slot names one author, unless its kind's slots are made from theirs, and ${d.name}'s aren't`;
  }
  if (l.path.startsWith('body.')) {
    const holdsOne = (p: string) => !['array', 'union', undefined].includes(d.body.fields[p.slice('body.'.length)]?.type);
    const named = (p: string) => p === l.path || (p.startsWith('body.') && namesOne(l.where[p]));
    if (!from.includes(l.path) || !from.every((p) => p === 'author' || (named(p) && holdsOne(p)))) {
      return `an include looks up a body field only in a kind whose slots are made from it, and from nothing else that it doesn't name, and ${d.name}'s aren't made so from ${l.path}`;
    }
  }
  return undefined;
}

/** A record path `fields` may name: any member, or a body path (08 §2). */
function checkRecordPath(path: string): void {
  const [first, ...rest] = path.split('.');
  if (!MEMBERS.includes(first!) || (rest.length > 0 && (first !== 'body' || !rest.every((s) => FIELD_NAME.test(s))))) {
    refuseName(path, `fields: unknown path ${path}: name a member of the record, a body path like body.title, or a meta path like meta.bytes`);
  }
}

/**
 * Validate `fields` (08 §6): record paths all `1`, to send only them, or all
 * `0`, to send all but them; `id` always sent; `meta` paths `1`, to attach the
 * values, whichever the record paths do.
 */
function checkFields(fields: unknown, where: Filter, meta: MetaFields): void {
  if (!isObject(fields) || Object.keys(fields).length === 0) fail('invalid', 'fields names at least one path');
  const modes = new Set<unknown>();
  const paths = Object.keys(fields);
  for (const [path, v] of Object.entries(fields)) {
    if (v !== 0 && v !== 1) fail('invalid', `fields: ${path} is 1 (send it) or 0 (leave it out)`);
    if (path.startsWith(META)) {
      checkMeta(path, meta);
      if (v !== 1) fail('invalid', `fields: ${path} is 1: meta is only sent when asked for`);
      if (path === SCORE && !('$text' in where)) fail('invalid', `fields: ${path} needs $text`);
      continue;
    }
    checkRecordPath(path);
    if (path === 'id' && v !== 1) fail('invalid', 'fields: id is always sent');
    modes.add(v);
  }
  if (modes.size > 1) fail('invalid', 'fields: record paths are all 1, to send only them, or all 0, to send all but them');
  for (const a of paths) {
    for (const b of paths) if (b.startsWith(`${a}.`)) fail('invalid', `fields: ${a} and ${b} overlap`);
  }
}

/**
 * Validate a query (08). Throws `invalid:` or `unsupported:` errors.
 * `meta` is the `meta` fields the relay gives (10 §1).
 */
export function checkQuery(q: unknown, limits: QueryLimits = DEFAULT_LIMITS, meta: MetaFields = CORE_META): Query {
  if (!isObject(q)) fail('invalid', 'a query is an object');
  for (const k of Object.keys(q)) {
    if (!MEMBERS_OF_QUERY.includes(k)) refuseMember(k, `unknown query member ${k}`);
  }
  if ('accept' in q) checkAccept(q.accept);
  const c: Check = { limits, meta, subqueries: new Set(), conditions: { count: 0 } };
  checkFilter(q.where, c, false, true);
  if ('sort' in q) {
    if (!isObject(q.sort) || Object.keys(q.sort).length !== 1) fail('invalid', 'sort names one field');
    const [[field, dir]] = Object.entries(q.sort) as [[string, unknown]];
    if (field === SCORE) {
      if (!('$text' in (q.where as Filter))) fail('invalid', `sort by ${SCORE} needs $text`);
      if (dir !== -1) fail('invalid', `${SCORE} sorts -1: best matches first`);
    } else {
      // Only what can be read in order: the times, the order of arrival, body paths kinds index `sort`, and what the relay says so of among its own (08 §1).
      const own = isOwnMeta(field);
      if (field !== 'published' && field !== 'updated' && field !== SEQ && !field.startsWith('body.') && !own) {
        const message = `sort is by published, updated, ${SEQ}, a body path, a meta field of the relay's own, or ${SCORE} with $text, not ${field}`;
        if (field.startsWith(META)) fail('invalid', message);
        refuseName(field, message);
      }
      checkPath(field, false, { meta });
      if (own && !sortsBy(meta[field.slice(META.length)])) fail('unsupported', `this relay doesn't sort by ${field}`);
      if (dir !== 1 && dir !== -1) fail('invalid', 'sort is 1 (ascending) or -1 (descending)');
    }
  }
  if ('limit' in q && (!Number.isSafeInteger(q.limit) || (q.limit as number) < 0)) fail('invalid', 'limit is a whole number');
  if ('versions' in q && q.versions !== 'current' && q.versions !== 'all') fail('invalid', 'versions is "current" or "all"');
  if ('distinct' in q) {
    if (q.distinct !== 'author') fail('invalid', 'distinct is "author"');
    if (isObject(q.sort) && SCORE in q.sort) fail('invalid', `distinct doesn't go with a sort by ${SCORE}`);
  }
  if ('fields' in q) checkFields(q.fields, q.where as Filter, meta);
  if ('include' in q) {
    if (!Array.isArray(q.include) || q.include.length === 0) fail('invalid', 'include is an array of at least one include');
    if (q.include.length > limits.maxIncludes) fail('unsupported', `more than ${limits.maxIncludes} includes`);
    for (const x of q.include) checkInclude(x, c);
  }
  return q as unknown as Query;
}

/**
 * Validate a field of type `filter` (03 §5.17), as a key record's `allow` is
 * (01 §4.1): conditions on one record, which a verifier decides from it and
 * its kind's definition. It has only what 03 §5.17 lists, whatever a query's
 * `where` may have. Names that a later version may define are well-formed, and
 * whatever depends on them is unknown (`matchesRecord`); with `known`, as for
 * whoever makes one, they throw `unsupported:`. Throws `invalid:`.
 */
export function checkRecordFilter(f: unknown, known = false): Filter {
  checkFilter(f, { limits: DEFAULT_LIMITS, meta: {}, subqueries: new Set(), conditions: { count: 0 }, standalone: known ? 'known' : 'later' }, false, true);
  return f as Filter;
}

/** A query for `/count` (08 §11): `where`, `versions`, `accept` and `distinct`, with no `sort`, `limit`, `fields` or `include`; and maybe `by`, a path to count each value of (08 §11.2), or `split`, without either (08 §11.1). */
export type CountQuery = Pick<Query, 'where' | 'versions' | 'distinct' | 'accept'> & { split?: number; by?: string };

/** Validate a count query (08 §11). Throws `invalid:` or `unsupported:` errors. */
export function checkCountQuery(q: unknown, limits: QueryLimits = DEFAULT_LIMITS, meta: MetaFields = CORE_META): CountQuery {
  if (!isObject(q)) return checkQuery(q, limits, meta);
  for (const k of ['sort', 'limit', 'fields', 'include']) if (k in q) fail('invalid', `a count has no ${k}`);
  const { split, by, ...rest } = q;
  const query = checkQuery(rest, limits, meta);
  if ('by' in q) {
    if ('split' in q) fail('invalid', 'a count has split or by, not both');
    const v = typeof by === 'string' && Object.hasOwn(query.where, by) ? query.where[by] : undefined;
    if (!isObject(v) || !Array.isArray(v.$in)) fail('invalid', 'by is a path that the top level of where has $in several values');
    return { ...query, by: by as string };
  }
  if (!('split' in q)) return query;
  if ('distinct' in q) fail('invalid', 'a count of authors has no split: one may be in several ranges');
  return { ...query, split: checkSplit(split) };
}

// ---------------------------------------------------------------------------
// Matching
//
// A condition on a body path is decided only for records that index the path
// in the mode it needs (08 §2.1). For other records it is unknown, as SQL's
// NULL is, and a record matches only when the whole filter is true.

type Doc = Record<string, unknown>;
/** true, false, or unknown. */
type Tri = boolean | undefined;

function and(parts: Iterable<Tri>): Tri {
  let unknown = false;
  for (const p of parts) {
    if (p === false) return false;
    if (p === undefined) unknown = true;
  }
  return unknown ? undefined : true;
}

function or(parts: Iterable<Tri>): Tri {
  let unknown = false;
  for (const p of parts) {
    if (p === true) return true;
    if (p === undefined) unknown = true;
  }
  return unknown ? undefined : false;
}

const not = (p: Tri): Tri => (p === undefined ? undefined : !p);

/** The values a field has in a record: a header member, a body path, or a `meta` value. */
export function valuesOf(e: AnkhRecord | Doc, path: string, inElement = false, metaOf: MetaOf = recordMeta): unknown[] {
  if (inElement) return valuesAt(e, path);
  if (path.startsWith(META)) {
    const v = metaOf(e as AnkhRecord, path.slice(META.length));
    return v === undefined ? [] : [v];
  }
  // A regular record has no `updated`: conditions and sorts on it use its `published` (08 §2).
  if (path === 'updated' && !('updated' in e) && 'published' in e) return [(e as Doc).published];
  // A null member, a record by nobody's key and sig, is absent (08 §2.2).
  if (!path.includes('.')) return path in e && (e as Doc)[path] !== null ? [(e as Doc)[path]] : [];
  return valuesAt(e, path);
}

/** Values compared by a condition: arrays stand for their elements (08 §2). */
function leaves(values: unknown[]): unknown[] {
  return values.flatMap((v) => (Array.isArray(v) ? v : [v]));
}

/** Unicode code point order, which is also byte order in UTF-8. */
export function compareStrings(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = x[i]!.codePointAt(0)! - y[i]!.codePointAt(0)!;
    if (d !== 0) return d;
  }
  return x.length - y.length;
}

function compare(a: unknown, b: Scalar): number | undefined {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'string' && typeof b === 'string') return compareStrings(a, b);
  return undefined;
}

/** Words for $text and $autocomplete: lowercase runs of letters and digits. */
export function words(s: string): string[] {
  return s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/**
 * The body paths a record's kind indexes, with their modes, as far as the
 * store indexes them (03 §7, 08 §13). Empty for a kind it doesn't know.
 */
export type IndexOf = (e: AnkhRecord) => IndexMap;

/** Does a record's kind index a body path (without `body.`) in a mode? */
export function indexes(index: IndexMap, path: string, mode: IndexMode): boolean {
  return index.get(path)?.includes(mode) ?? false;
}

/** Does a record's kind index anything at or under a body path? */
function indexesUnder(index: IndexMap, path: string): boolean {
  return [...index.keys()].some((p) => p === path || p.startsWith(`${path}.`));
}

/** The strings at a record's `text` paths (03 §7.2). */
function textOf(e: AnkhRecord, index: IndexMap): string[] {
  const out: string[] = [];
  for (const [path, modes] of index) {
    if (modes.includes('text')) for (const v of leaves(valuesAt(e.body, path))) if (typeof v === 'string') out.push(v);
  }
  return out;
}

/**
 * A term of a `$text` search (08 §3): its words, whether they must appear
 * together and in order (a phrase), and whether the term excludes records.
 */
export interface SearchTerm {
  words: string[];
  phrase: boolean;
  exclude: boolean;
}

const TERM = /\s*(-?)(?:"([^"]*)"|([^\s"]+))\s*/y;

/**
 * Parse a `$text` search: terms separated by spaces, each a word or a
 * `"quoted phrase"`, either one excluded by a leading `-`. Terms without
 * words are ignored. Throws `invalid:` for an unclosed quote, or a search
 * with nothing to find.
 */
export function parseSearch(search: string): SearchTerm[] {
  const terms: SearchTerm[] = [];
  TERM.lastIndex = 0;
  while (TERM.lastIndex < search.length) {
    const at = TERM.lastIndex;
    const m = TERM.exec(search);
    if (!m) {
      if (/^\s*$/.test(search.slice(at))) break;
      fail('invalid', '$text: a quote that is never closed');
    }
    const phrase = m[2] !== undefined;
    const ws = words(phrase ? m[2]! : m[3]!);
    if (ws.length > 0) terms.push({ words: ws, phrase, exclude: m[1] === '-' });
  }
  if (!terms.some((t) => !t.exclude)) fail('invalid', '$text needs at least one word to find, not only words to exclude');
  return terms;
}

/** Does a text have these words in a row, the last of them perhaps only the start of its word (08 §2.2)? */
function startsWords(text: string[], want: string[]): boolean {
  return text.some((_, i) => want.every((w, j) => (j < want.length - 1 ? text[i + j] === w : text[i + j]?.startsWith(w))));
}

/** Does any one of a record's texts hold these words in a row? */
function hasPhrase(texts: string[][], phrase: string[]): boolean {
  return texts.some((t) => t.some((_, i) => phrase.every((w, j) => t[i + j] === w)));
}

/** Does a term occur in a record's text, given as the words of each text value? */
function hasTerm(texts: string[][], all: Set<string>, t: SearchTerm): boolean {
  return t.phrase ? hasPhrase(texts, t.words) : t.words.every((w) => all.has(w));
}

/** Does a record's text contain every term of a `$text` search, and none it excludes? */
function matchesText(e: AnkhRecord, index: IndexMap, search: string): boolean {
  const texts = textOf(e, index).map(words);
  const all = new Set(texts.flat());
  return parseSearch(search).every((t) => hasTerm(texts, all, t) !== t.exclude);
}

/**
 * How well a record matches a `$text` search: how often the words it looks
 * for occur in its text. The spec leaves relevance to each relay (08 §3);
 * this is one way.
 */
export function textScore(e: AnkhRecord, index: IndexMap, search: string): number {
  const want = new Set(parseSearch(search).filter((t) => !t.exclude).flatMap((t) => t.words));
  return textOf(e, index).flatMap(words).filter((w) => want.has(w)).length;
}

interface Context {
  record: AnkhRecord;
  /** What the record's kind indexes. */
  index: IndexMap;
  /** The body path (without `body.`) whose index decides the condition; undefined for header members. */
  path?: string;
  /** Decide every condition from the record itself, whatever its kind indexes (03 §5.17). */
  whole?: boolean;
  /** The record's `meta` values. */
  meta: MetaOf;
}

/** The values of long lists, looked up by hash: a feed's `$in` has hundreds of authors, and is checked for every record. */
const LISTS = new WeakMap<readonly unknown[], ReadonlySet<unknown>>();

/** Is a value one of a condition's list, which never changes? */
export function within(list: readonly unknown[], x: unknown): boolean {
  if (list.length <= 8) return list.includes(x);
  let set = LISTS.get(list);
  if (!set) LISTS.set(list, (set = new Set(list)));
  return set.has(x);
}

function applyOperators(values: unknown[], ops: Record<string, unknown>, c: Context): Tri {
  const ls = leaves(values);
  const eq = (x: unknown) => ls.some((l) => l === x);
  const known = (mode: IndexMode) => c.whole === true || c.path === undefined || indexes(c.index, c.path, mode);
  // The bounds of a range in one condition are met by the same value (08 §2).
  const bounds = Object.entries(ops).filter(([op]) => RANGE.has(op));
  const inRange = (l: unknown) =>
    bounds.every(([op, v]) => {
      const r = compare(l, v as Scalar);
      if (r === undefined) return false;
      return op === '$gt' ? r > 0 : op === '$gte' ? r >= 0 : op === '$lt' ? r < 0 : r <= 0;
    });
  const entries = Object.entries(ops).filter(([op]) => !RANGE.has(op));
  if (bounds.length > 0) entries.push(['$range', undefined]);
  return and(
    entries.map(([op, v]): Tri => {
      if (c.whole && isLater(op)) return undefined;
      switch (op) {
        case '$not':
          return not(applyOperators(values, v as Record<string, unknown>, c));
        case '$elemMatch': {
          const f = v as Filter;
          const operatorForm = Object.keys(f).every((k) => k.startsWith('$') && !LOGIC.has(k));
          if (!c.whole && c.path !== undefined && !indexesUnder(c.index, c.path)) return undefined;
          const elements = values.flatMap((arr) => (Array.isArray(arr) ? arr : []));
          return or(
            elements.map((el) =>
              operatorForm ? applyOperators([el], f, c) : isObject(el) ? matchDoc(el, f, { ...c }, true) : false,
            ),
          );
        }
        case '$autocomplete': {
          if (!known('autocomplete')) return undefined;
          return ls.some((l) => typeof l === 'string' && startsWords(words(l), words(v as string)));
        }
      }
      if (!known('exact')) return undefined;
      switch (op) {
        case '$eq':
          return eq(v);
        case '$ne':
          return !eq(v);
        case '$in':
          return ls.some((l) => within(v as unknown[], l));
        case '$nin':
          return !ls.some((l) => within(v as unknown[], l));
        case '$all':
          return (v as unknown[]).length > 0 && (v as unknown[]).every(eq);
        case '$only':
          return ls.length > 0 && ls.every((l) => within(v as unknown[], l));
        case '$range':
          return ls.some(inRange);
        case '$exists':
          // An empty array has no values, so it's as if it weren't there (08 §2.2).
          return (ls.length > 0) === v;
        default:
          fail('invalid', `unknown operator ${op}`);
      }
    }),
  );
}

/**
 * Match a document against a filter. At the top, the document is the record;
 * inside `$elemMatch`, it's an element of an array of objects, and `c.path`
 * is the body path of that array.
 */
function matchDoc(doc: AnkhRecord | Doc, f: Filter, c: Context, inElement: boolean): Tri {
  return and(
    Object.entries(f).map(([k, v]): Tri => {
      if (c.whole && isLater(k)) return undefined;
      if (k === '$and') return and((v as Filter[]).map((x) => matchDoc(doc, x, c, inElement)));
      if (k === '$or') return or((v as Filter[]).map((x) => matchDoc(doc, x, c, inElement)));
      if (k === '$text') return matchesText(c.record, c.index, v as string);
      const values = valuesOf(doc, k, inElement, c.meta);
      const path = inElement ? `${c.path}.${k}` : k.startsWith('body.') ? k.slice('body.'.length) : undefined;
      return applyOperators(values, isObject(v) ? v : { $eq: v }, { ...c, path });
    }),
  );
}

/**
 * 08 §12: does a filter name a kind with a condition on `kind` at its top
 * level: the kind, or `$eq` or `$in` with it? Only then does it match records
 * of a kind with readers.
 */
export function namesKind(f: Filter, kind: string): boolean {
  return kindsNamed(f).includes(kind);
}

/**
 * 08 §12.1: does a filter name the value a record of an unlisted kind has at
 * `path`, with a condition at its top level: the value, or `$eq` or `$in`
 * with it? Only then, and if it names the kind, does it match the record.
 */
export function namesValue(f: Filter, path: string, value: unknown): boolean {
  const v = f[path];
  return isObject(v) ? v.$eq === value || (Array.isArray(v.$in) && within(v.$in, value)) : v === value;
}

/** The kinds a filter names with a condition on `kind` at its top level: the kind, or `$eq` or `$in` with it. */
function kindsNamed(f: Filter): string[] {
  const v = f.kind;
  if (typeof v === 'string') return [v];
  if (!isObject(v)) return [];
  return [v.$eq, ...(Array.isArray(v.$in) ? v.$in : [])].filter((k) => typeof k === 'string');
}

/** Every kind the filters of a query name, its subqueries' and includes' too: those that may be of records with readers (08 §12). */
export function kindsAsked(q: Pick<Query, 'where' | 'include'>): string[] {
  return filtersOf(q).flatMap(kindsNamed);
}

/** The body paths (without `body.`) that a filter has conditions on, and the mode each needs, but for its subqueries'; `any` for one that needs something at or under the path. */
function* pathsAsked(f: Filter, under?: string): Generator<[path: string, mode: IndexMode | 'any']> {
  const ofOperators = function* (path: string, ops: Record<string, unknown>): Generator<[string, IndexMode | 'any']> {
    for (const [op, v] of Object.entries(ops)) {
      if (op === '$not') yield* ofOperators(path, v as Record<string, unknown>);
      else if (op === '$elemMatch') {
        const x = v as Filter;
        const keys = Object.keys(x);
        if (keys.length === 0) yield [path, 'any'];
        else if (keys.every((k) => k.startsWith('$') && !LOGIC.has(k))) yield* ofOperators(path, x);
        else yield* pathsAsked(x, path);
      } else yield [path, op === '$autocomplete' ? 'autocomplete' : 'exact'];
    }
  };
  for (const [k, v] of Object.entries(f)) {
    if (LOGIC.has(k)) for (const x of v as Filter[]) yield* pathsAsked(x, under);
    else if (under !== undefined || k.startsWith('body.')) yield* ofOperators(under === undefined ? k.slice('body.'.length) : `${under}.${k}`, isObject(v) ? v : { $eq: v });
  }
}

/** The kinds that filters inside a filter's `$and` and `$or` name, but for its subqueries'. */
function kindsWithin(f: Filter): string[] {
  return [f.$and, f.$or].flatMap((fs) => (Array.isArray(fs) ? (fs as Filter[]).flatMap((x) => [...kindsNamed(x), ...kindsWithin(x)]) : []));
}

/** Every filter of a query, each apart: its own, its includes', and their subqueries'. */
function filtersOf(q: Pick<Query, 'where' | 'include'>): Filter[] {
  const out: Filter[] = [];
  const subqueries = (x: unknown): void => {
    if (Array.isArray(x)) x.forEach(subqueries);
    if (!isObject(x)) return;
    if (isSubquery(x)) out.push(x.$from);
    Object.values(x).forEach(subqueries);
  };
  for (const where of [q.where, ...(q.include ?? []).map((i) => i.where)]) {
    out.push(where);
    subqueries(where);
  }
  return out;
}

/**
 * Why a query, though well-formed, asks for what no record can match, by what
 * the relay knows of the kinds it names (08 §2.1, §12): a condition or sort on
 * a body path that none of them indexes for it, or a kind with readers named
 * where that finds none of its records. Undefined if it doesn't.
 */
export function hopeless(q: Pick<Query, 'where' | 'sort' | 'include'>, kind: (kind: string) => { index: IndexMap; readers: boolean } | undefined): string | undefined {
  for (const f of filtersOf(q)) {
    const named = kindsNamed(f);
    const hidden = kindsWithin(f).find((k) => !named.includes(k) && kind(k)?.readers);
    if (hidden !== undefined) return `${hidden} is a kind with readers, whose records only a filter that names it at its top level matches, not in $and or $or`;
    const kinds = named.map(kind);
    if (kinds.length === 0 || !kinds.every((x) => x !== undefined)) continue;
    const asked = [...pathsAsked(f)];
    const sort = f === q.where ? Object.keys(q.sort ?? {}).find((s) => s.startsWith('body.')) : undefined;
    if (sort !== undefined) asked.push([sort.slice('body.'.length), 'sort']);
    for (const [path, mode] of asked) {
      if (!kinds.some(({ index }) => (mode === 'any' ? indexesUnder(index, path) : indexes(index, path, mode)))) return `no kind it names indexes body.${path}${mode === 'any' ? '' : ` ${mode}`}, so it could find nothing`;
    }
  }
  return undefined;
}

/**
 * Does a record match a filter? Subqueries must already be replaced by
 * arrays. `index` is what the record's kind indexes (03 §7), and `meta`
 * gives its `meta` values.
 */
export function matches(e: AnkhRecord, f: Filter, index: IndexMap, meta: MetaOf = recordMeta): boolean {
  return matchDoc(e, f, { record: e, index, meta }, false) === true;
}

/**
 * Does a record match a filter on one record by itself (`checkRecordFilter`)?
 * Every condition is decided from the record, indexed or not, and what it
 * deletes from `d`, its kind's definition (03 §6.2). Undefined if that depends
 * on something that a later version defines.
 */
export function matchesRecord(e: AnkhRecord, f: Filter, d: Definition): boolean | undefined {
  return matchDoc(e, f, { record: e, index: new Map(), whole: true, meta: (x, name) => recordMeta(x, name, d) }, false);
}

/** What a query's subqueries found so far, by their canonical JSON, and how many values, each subquery counted once however often it's there (10 §1.2). */
export interface Budget {
  values: number;
  found: Map<string, Scalar[]>;
}

export const newBudget = (): Budget => ({ values: 0, found: new Map() });

/**
 * Replace every subquery in a filter with the set of values it selects
 * (08 §8). `run` gives the values a path selects from the current versions
 * matching a filter, each once, and is called with filters whose own
 * subqueries are already replaced.
 */
export function resolveSubqueries(f: Filter, run: (from: Filter, select: string) => Scalar[], limits: QueryLimits, budget: Budget = newBudget()): Filter {
  const resolveOps = (ops: Record<string, unknown>): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [op, v] of Object.entries(ops)) {
      if ((op === '$in' || op === '$nin') && isSubquery(v)) {
        const key = canonical(v);
        const known = budget.found.get(key);
        const values = known ?? run(resolveSubqueries(v.$from, run, limits, budget), v.$select);
        if (!known) {
          budget.found.set(key, values);
          budget.values += values.length;
        }
        if (budget.values > limits.maxSubqueryValues) {
          fail('unsupported', `subqueries produce more than ${limits.maxSubqueryValues} values`);
        }
        out[op] = values;
      } else if (op === '$not' && isObject(v)) {
        out[op] = resolveOps(v);
      } else {
        out[op] = v;
      }
    }
    return out;
  };
  const out: Filter = {};
  for (const [k, v] of Object.entries(f)) {
    if (LOGIC.has(k)) out[k] = (v as Filter[]).map((x) => resolveSubqueries(x, run, limits, budget));
    else out[k] = isObject(v) ? resolveOps(v) : v;
  }
  return out;
}

/** The value a record sorts by (08 §1): its one value at the field, or the first of several. */
export function sortValue(e: AnkhRecord, field: string, meta: MetaOf = recordMeta): Scalar | undefined {
  const v = leaves(valuesOf(e, field, false, meta))[0];
  return isScalar(v) ? v : undefined;
}

// ---------------------------------------------------------------------------
// Fields (08 §6)

/** Paths as a tree of their segments: `true` where a path ends. */
type PathTree = { [segment: string]: PathTree | true };

function treeOf(paths: string[]): PathTree {
  const tree: PathTree = {};
  for (const p of paths) {
    const segs = p.split('.');
    let t = tree;
    for (const s of segs.slice(0, -1)) t = (t[s] ??= {}) as PathTree;
    t[segs.at(-1)!] = true;
  }
  return tree;
}

/**
 * What of a value the paths include: through an array of objects, from each
 * element. A path the value doesn't have is left out, and so is an object or
 * array left empty.
 */
function include(v: unknown, tree: PathTree | true): unknown {
  if (tree === true) return v;
  if (Array.isArray(v)) {
    const out = v.map((el) => (isObject(el) ? include(el, tree) : undefined)).filter((x) => x !== undefined);
    return out.length > 0 ? out : undefined;
  }
  if (!isObject(v)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, t] of Object.entries(tree)) {
    if (!Object.hasOwn(v, k)) continue;
    const x = include(v[k], t);
    if (x !== undefined) out[k] = x;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** A value without what the paths name: through an array of objects, from each element. */
function exclude(v: unknown, tree: PathTree): unknown {
  if (Array.isArray(v)) return v.map((el) => (isObject(el) ? exclude(el, tree) : el));
  if (!isObject(v)) return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) {
    const t = tree[k];
    if (t === true) continue;
    out[k] = t === undefined ? x : exclude(x, t);
  }
  return out;
}

/**
 * What a relay sends of a record for a query's `fields` (08 §6): the whole
 * record without them; with record paths `1`, its id and only those; with
 * `0`, all but those; and the `meta` values they name, as `meta`.
 */
export function project(e: AnkhRecord, fields: Fields | undefined, meta: MetaOf = recordMeta): Answer {
  if (fields === undefined) return { ...e } as unknown as Answer;
  const paths = Object.keys(fields).filter((p) => !p.startsWith(META));
  const metaNames = Object.keys(fields).filter((p) => p.startsWith(META)).map((p) => p.slice(META.length));
  let out: Answer;
  if (paths.length === 0) out = { ...e } as unknown as Answer;
  else if (paths.some((p) => fields[p] === 0)) out = exclude(e, treeOf(paths)) as Answer;
  else out = { id: e.id, ...((include(e, treeOf(paths)) ?? {}) as Record<string, unknown>) };
  const values: Meta = {};
  for (const name of metaNames) {
    const v = meta(e, name);
    if (v === undefined) continue;
    if (name.startsWith(WORK)) values.work = { ...(values.work as Record<string, number> | undefined), [name.slice(WORK.length)]: v as number };
    else values[name] = v;
  }
  if (metaNames.length > 0) out.meta = values;
  return out;
}
