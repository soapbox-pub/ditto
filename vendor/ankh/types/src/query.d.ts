import { type AnkhRecord } from './record.ts';
import { type Definition, type IndexMap, type IndexMode } from './kinds.ts';
export type Scalar = string | number | boolean;
export type Filter = {
    [key: string]: unknown;
};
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
export declare const ACCEPT_MEMBERS: readonly ['did', 'root', 'signing', 'encryption', 'cid'];
export type AcceptMember = (typeof ACCEPT_MEMBERS)[number];
/** What `accept` lets through, each member a set; values a relay doesn't know match nothing, as if dropped. */
export type Accept = Readonly<Record<AcceptMember, ReadonlySet<string>>>;
/**
 * What this version defines, which a query without `accept`, or without one
 * of its members, asks for (08 §7). Fixed: a later version that adds a form
 * doesn't add it here.
 */
export declare const DEFAULT_ACCEPT: Readonly<Record<AcceptMember, readonly string[]>>;
/** What a query's `accept` lets through, its absent members the defaults (08 §7). Assumes it passed checkQuery. */
export declare function acceptOf(q: Pick<Query, 'accept'>): Accept;
/** What a relay knows about a record, by name, which queries reach as `meta.<name>` (02 §4). `work` has a member for each algorithm. */
export type Meta = Record<string, Scalar | string[] | Record<string, number>>;
export type MetaType = 'integer' | 'string' | 'boolean' | 'timestamp';
/**
 * The `meta` fields this specification defines (02 §4), and their types.
 * Every relay gives them all. `deletes` is an array of strings. A relay may
 * give fields of its own besides (10 §1). A record's work is a field for each
 * algorithm the relay has (02 §4.5). What forms a record has is for `accept`, not `meta` (02 §4).
 */
export declare const CORE_META: Readonly<Record<string, MetaType>>;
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
export declare function recordMeta(e: AnkhRecord, name: string, d?: Definition | undefined): Scalar | string[] | undefined;
/** What a relay sends for a record (08 §6): the record, or with `fields`, what they ask for of it, with `meta`. */
export type Answer = {
    id: string;
    meta?: Meta;
} & Record<string, unknown>;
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
export declare const DEFAULT_LIMIT = 20;
export declare const DEFAULT_LIMITS: QueryLimits;
/** The sort for relevance, with `$text` (08 §3). */
export declare const SCORE = "meta.score";
/** The sort for the order the relay stored records in (02 §4.2). */
export declare const SEQ = "meta.seq";
export declare function isSubquery(x: unknown): x is Subquery;
/** Is this a path to a `meta` field that only some relays have, and not one this specification defines (02 §4.8)? */
export declare function isOwnMeta(path: string): boolean;
/** The values of a record at a path that a subquery or an include selects, arrays by their elements (08 §8). */
export declare function selected(e: AnkhRecord, path: string, meta?: MetaOf): Scalar[];
/** An include taken apart (08 §9): the path it looks up, the one it selects, and its filter without that condition. */
export interface Lookup {
    path: string;
    select: string;
    where: Filter;
}
/** Take an include's filter apart. Throws `invalid:` unless exactly one condition, at its top level, is `$in` the page's values. */
export declare function lookupOf(where: Filter): Lookup;
/** The filter that looks up these values: the include's, with them in place of its `$select`. */
export declare function lookupFilter(l: Lookup, values: Scalar[]): Filter;
/**
 * Why a value may find more than one address of the kind an include names
 * (08 §9), or undefined if it finds one at most. With no one author named, a
 * slot must be made `from` its author. A body field must hold one value, and
 * the slot be made from it, and from nothing else but the author and body
 * fields that hold one value too, which the filter names.
 */
export declare function lookupProblem(l: Lookup, d: Definition): string | undefined;
/**
 * Validate a query (08). Throws `invalid:` or `unsupported:` errors.
 * `meta` is the `meta` fields the relay gives (10 §1).
 */
export declare function checkQuery(q: unknown, limits?: QueryLimits, meta?: MetaFields): Query;
/**
 * Validate a field of type `filter` (03 §5.17), as a key record's `allow` is
 * (01 §4.1): conditions on one record, which a verifier decides from it and
 * its kind's definition. It has only what 03 §5.17 lists, whatever a query's
 * `where` may have. Names that a later version may define are well-formed, and
 * whatever depends on them is unknown (`matchesRecord`); with `known`, as for
 * whoever makes one, they throw `unsupported:`. Throws `invalid:`.
 */
export declare function checkRecordFilter(f: unknown, known?: boolean): Filter;
/** A query for `/count` (08 §11): `where`, `versions`, `accept` and `distinct`, with no `sort`, `limit`, `fields` or `include`; and maybe `by`, a path to count each value of (08 §11.2), or `split`, without either (08 §11.1). */
export type CountQuery = Pick<Query, 'where' | 'versions' | 'distinct' | 'accept'> & {
    split?: number;
    by?: string;
};
/** Validate a count query (08 §11). Throws `invalid:` or `unsupported:` errors. */
export declare function checkCountQuery(q: unknown, limits?: QueryLimits, meta?: MetaFields): CountQuery;
type Doc = Record<string, unknown>;
/** The values a field has in a record: a header member, a body path, or a `meta` value. */
export declare function valuesOf(e: AnkhRecord | Doc, path: string, inElement?: boolean, metaOf?: MetaOf): unknown[];
/** Unicode code point order, which is also byte order in UTF-8. */
export declare function compareStrings(a: string, b: string): number;
/** Words for $text and $autocomplete: lowercase runs of letters and digits. */
export declare function words(s: string): string[];
/**
 * The body paths a record's kind indexes, with their modes, as far as the
 * store indexes them (03 §7, 08 §13). Empty for a kind it doesn't know.
 */
export type IndexOf = (e: AnkhRecord) => IndexMap;
/** Does a record's kind index a body path (without `body.`) in a mode? */
export declare function indexes(index: IndexMap, path: string, mode: IndexMode): boolean;
/**
 * A term of a `$text` search (08 §3): its words, whether they must appear
 * together and in order (a phrase), and whether the term excludes records.
 */
export interface SearchTerm {
    words: string[];
    phrase: boolean;
    exclude: boolean;
}
/**
 * Parse a `$text` search: terms separated by spaces, each a word or a
 * `"quoted phrase"`, either one excluded by a leading `-`. Terms without
 * words are ignored. Throws `invalid:` for an unclosed quote, or a search
 * with nothing to find.
 */
export declare function parseSearch(search: string): SearchTerm[];
/**
 * How well a record matches a `$text` search: how often the words it looks
 * for occur in its text. The spec leaves relevance to each relay (08 §3);
 * this is one way.
 */
export declare function textScore(e: AnkhRecord, index: IndexMap, search: string): number;
/** Is a value one of a condition's list, which never changes? */
export declare function within(list: readonly unknown[], x: unknown): boolean;
/**
 * 08 §12: does a filter name a kind with a condition on `kind` at its top
 * level: the kind, or `$eq` or `$in` with it? Only then does it match records
 * of a kind with readers.
 */
export declare function namesKind(f: Filter, kind: string): boolean;
/**
 * 08 §12.1: does a filter name the value a record of an unlisted kind has at
 * `path`, with a condition at its top level: the value, or `$eq` or `$in`
 * with it? Only then, and if it names the kind, does it match the record.
 */
export declare function namesValue(f: Filter, path: string, value: unknown): boolean;
/** Every kind the filters of a query name, its subqueries' and includes' too: those that may be of records with readers (08 §12). */
export declare function kindsAsked(q: Pick<Query, 'where' | 'include'>): string[];
/**
 * Why a query, though well-formed, asks for what no record can match, by what
 * the relay knows of the kinds it names (08 §2.1, §12): a condition or sort on
 * a body path that none of them indexes for it, or a kind with readers named
 * where that finds none of its records. Undefined if it doesn't.
 */
export declare function hopeless(q: Pick<Query, 'where' | 'sort' | 'include'>, kind: (kind: string) => {
    index: IndexMap;
    readers: boolean;
} | undefined): string | undefined;
/**
 * Does a record match a filter? Subqueries must already be replaced by
 * arrays. `index` is what the record's kind indexes (03 §7), and `meta`
 * gives its `meta` values.
 */
export declare function matches(e: AnkhRecord, f: Filter, index: IndexMap, meta?: MetaOf): boolean;
/**
 * Does a record match a filter on one record by itself (`checkRecordFilter`)?
 * Every condition is decided from the record, indexed or not, and what it
 * deletes from `d`, its kind's definition (03 §6.2). Undefined if that depends
 * on something that a later version defines.
 */
export declare function matchesRecord(e: AnkhRecord, f: Filter, d: Definition): boolean | undefined;
/** What a query's subqueries found so far, by their canonical JSON, and how many values, each subquery counted once however often it's there (10 §1.2). */
export interface Budget {
    values: number;
    found: Map<string, Scalar[]>;
}
export declare const newBudget: () => Budget;
/**
 * Replace every subquery in a filter with the set of values it selects
 * (08 §8). `run` gives the values a path selects from the current versions
 * matching a filter, each once, and is called with filters whose own
 * subqueries are already replaced.
 */
export declare function resolveSubqueries(f: Filter, run: (from: Filter, select: string) => Scalar[], limits: QueryLimits, budget?: Budget): Filter;
/** The value a record sorts by (08 §1): its one value at the field, or the first of several. */
export declare function sortValue(e: AnkhRecord, field: string, meta?: MetaOf): Scalar | undefined;
/**
 * What a relay sends of a record for a query's `fields` (08 §6): the whole
 * record without them; with record paths `1`, its id and only those; with
 * `0`, all but those; and the `meta` values they name, as `meta`.
 */
export declare function project(e: AnkhRecord, fields: Fields | undefined, meta?: MetaOf): Answer;
export {};
