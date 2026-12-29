import { type SplitCount } from './sync.ts';
import { type AnkhRecord, type Deleted } from './record.ts';
import { type KeyState } from './keys.ts';
import { type Definition, type IndexMap } from './kinds.ts';
import { type Accept, type AcceptMember, type Answer, type Fields, type Filter, type Lookup, type MetaFields, type MetaOf, type OwnMeta, type Query, type QueryLimits, type Scalar } from './query.ts';
import { type Found as Joined } from './joins.ts';
import { type PublishRequest } from './publish.ts';
import { type Asking, type Challenge, type Gate } from './challenge.ts';
import { type Days, type PublishRule } from './info.ts';
import { type Bits } from './work.ts';
import { type Backend, type Position } from './backend.ts';
export { compareSort, currentOf, isAhead, MemoryBackend, type Arrival, type Backend, type Binned, type Passed, type Position, type Rollback, type Row, type Scan, type ScanOptions } from './backend.ts';
/**
 * A record the store has: just stored, or already there. Of a version just
 * stored (07 §2): `current`, the address's current version, if it isn't.
 */
export type Stored = {
    ok: true;
    duplicate?: boolean;
    current?: string;
    unindexed?: Unindexed;
};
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
export type PutResult = Stored
/** A record of a kind that isn't stored (04 §4): valid, and passed on, but not kept. */
 | {
    ok: true;
    stored: false;
    unindexed?: Unindexed;
} | {
    ok: false;
    code: 'key-missing';
    key: string;
    message: string;
}
/** The address's current version isn't the one the request replaces (07 §2.1). */
 | {
    ok: false;
    code: 'conflict';
    current: string;
    message: string;
}
/** A record by nobody, sent without authenticating (07 §2). */
 | {
    ok: false;
    code: 'auth-required';
    message: string;
} | {
    ok: false;
    code: 'challenge-required';
    challenges: Challenge[];
    message: string;
}
/** `unsupported`: in forms a later version adds, which this one can't check (02 §8, 07 §2). */
/** The key's `since` was changed a moment ago (01 §8.1): in this many seconds it may be again. */
 | {
    ok: false;
    code: 'rate-limited';
    retryAfter: number;
    message: string;
} | {
    ok: false;
    code: 'deleted' | 'expired' | 'future' | 'invalid' | 'key-revoked' | 'key-expired' | 'refused' | 'restricted' | 'too-large' | 'unsupported';
    message: string;
};
/**
 * What the store answers a definition given by its kind, as one fetched
 * from `/files/<kind>` is (07 §4.1): taken, or already known (`duplicate`), with what it leaves out of the indexes the
 * definition asks for (08 §13); or refused.
 */
export type DefinitionResult = {
    ok: true;
    duplicate?: boolean;
    unindexed?: Unindexed;
} | {
    ok: false;
    code: 'invalid' | 'unsupported';
    message: string;
};
/** 07 §2: how far after the relay's clock a record's time may be, in milliseconds. */
export declare const MAX_FUTURE_MS: number;
/** 04 §5.2: how long what's deleted or undone can still come back, in days. */
export declare const BIN_DAYS = 30;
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
    rollback?: {
        batch?: number;
        every?: number;
    };
    /** Where it keeps what it holds. In memory by default. */
    backend?: Backend;
    /**
     * The most records it reads to answer one request (08 §13): for a page,
     * after which it sends a short one with a cursor (08 §5); and for a set,
     * a subquery's or a count's, which can't be cut short, so the query is
     * refused with `unsupported`. Unlimited by default.
     */
    maxRead?: {
        page: number;
        set: number;
    };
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
export declare function encodeCursor(p: Position): string;
export declare function decodeCursor(s: string): Position;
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
/** A record an include found, and what to send of it. */
interface Found {
    record: AnkhRecord;
    fields: Fields | undefined;
}
export declare class Store {
    readonly now: () => number;
    readonly indexModes: readonly string[];
    readonly rules: readonly StoreRule[];
    readonly auth: StoreAuth;
    readonly gate: Gate;
    readonly backend: Backend;
    readonly maxRead: {
        page: number;
        set: number;
    };
    private readonly rollback;
    /** The `meta` fields the store gives (02 §4, 10 §1): every core one, and those of its own. */
    readonly meta: MetaFields;
    private readonly own;
    /** What the store supports (10 §1), as a query's `accept` names it: what this version defines, and nothing else. */
    readonly supports: Readonly<Record<AcceptMember, readonly string[]>>;
    /** The kinds the store knows: the protocol's own, and those it was given definitions of, once looked up (07 §2, §4). */
    private readonly definitions;
    /** What each kind indexes, as far as the store supports its modes. */
    private readonly indexMaps;
    /** The algorithm of each signing key, by author and key, for `accept` (08 §7): a key's never changes. */
    private readonly algs;
    /** What subqueries found (08 §8), until a record that could change it comes or goes. */
    private readonly joins;
    /** Large counts of public records (08 §11), kept up to date. */
    private readonly counts;
    /** The pieces of large split counts (08 §11.1), kept up to date. */
    private readonly splits;
    private readonly keepCountsFrom;
    /** What the last record stored deleted or replaced, for streams to say so; and what `meta.seq` and `meta.received` the deleted ones had. */
    private departed;
    private readonly departures;
    /** What came back as the last record was stored, or by the last `rollBack` (01 §8.1). */
    private returned;
    constructor(now?: () => number, options?: StoreOptions);
    /** The definition of a kind, if the store knows it. */
    definition(kind: string): Definition | undefined;
    /**
     * Learn a kind from its definition's bytes, given with the kind, as a
     * client fetches them from `/files/<kind>` (07 §4.1): they must hash to it
     * and be a valid definition.
     */
    addDefinition(kind: string, bytes: Uint8Array): DefinitionResult;
    /**
     * The bytes a relay serves at `/files/<kind>` (07 §4.1), if the store knows
     * the kind, built in or learned: the canonical form of its definition.
     */
    kindBytes(cid: string): Uint8Array | undefined;
    private readonly views;
    private readonly wholes;
    /**
     * A record as its kind's indexes see it (03 §7): its body only what its
     * kind's types name, which is what relays index and conditions on body
     * paths match. Nothing in the body, for a kind the store doesn't know.
     */
    readonly indexedView: (e: AnkhRecord) => AnkhRecord;
    /** What a record's kind indexes, in the modes this store supports. */
    readonly indexOf: (e: Pick<AnkhRecord, 'kind'>) => IndexMap;
    private versions;
    /** An address's current version (04 §1), unless it has expired, or the store has none. */
    current(address: string): AnkhRecord | undefined;
    get(id: string): AnkhRecord | undefined;
    private isExpired;
    /** Has the version that is current instead of this one expired? Then neither is, and this one can't come back (04 §4). */
    private isOutlived;
    /** What the key records held here say about one of an author's signing keys (01 §6). */
    keyState(author: string, id: string): KeyState | undefined;
    /** 08 §12: whether an identity, or anyone if undefined, is among a record's readers, if its kind has them. */
    isReader(e: AnkhRecord, viewer: string | undefined): boolean;
    /** 08 §12: does the store know this kind to have readers? */
    hasReaders(kind: string): boolean;
    /** 08 §12: only an authenticated query may name a kind the store knows to have readers, in any of its filters. */
    checkReaders(q: Pick<Query, 'where' | 'include'>, viewer: string | undefined, asked?: string[]): void;
    /** A query, unless no record could match what it asks of the kinds it names, as far as the store knows them (08 §2.1, §12). */
    private checked;
    /**
     * Take a request to publish, the body of `POST /records` (07 §2): a
     * record with its kind's definition, whether or not the
     * store has it, and then as `publish` does. The store learns the kind
     * if it takes the record, and only then. `copy` says that the relay got it
     * for its users, so it's taken from authors who aren't let in, with whatever
     * work it has, and `dropCopies` drops it (13 §4.1).
     */
    receive(body: unknown, viewer?: string, o?: {
        address?: string;
        copy?: boolean;
    }): PutResult;
    /**
     * Check a request to schedule a record, the body of `POST /scheduled` (07
     * §7.1), for the identity that asks. `ok` says that it may be held, or with
     * `duplicate` that it's published by now. The store keeps nothing of it, nor
     * learns its kind: whoever holds it calls `release` once its time comes.
     */
    hold(body: unknown, viewer: string, o?: {
        address?: string;
        days?: number;
    }): PutResult;
    /** Publish what `hold` took, now that its time has come, as if the identity that scheduled it had just sent it (07 §7.2). */
    release(body: unknown, viewer: string): PutResult;
    /**
     * Does deletion `d`, which the store has taken, cancel something that `who`
     * scheduled (07 §7.3)? If it names them, and would delete the record were it
     * published; or if the record is by nobody.
     */
    cancels(d: AnkhRecord, who: string, { record: e, definition }: Pick<PublishRequest, 'record' | 'definition'>): boolean;
    /** Know this kind until `forget` is called. Says whether the store didn't. */
    private learn;
    private forget;
    /** `receive`, `hold` and `release`. */
    private request;
    /**
     * Validate a record against the kinds and the author's key records held
     * here (07 §2, §3, 07 §4), check that relays take it from its key (01 §8),
     * and that it meets the gate's challenges (10 §2), then store it. `viewer`
     * is who the request is authenticated as, if anyone (09 §7); `address`,
     * where it came from; `replaces`, the version it takes the place of, or null
     * for none, if that should be checked (07 §2.1).
     */
    publish(input: unknown, viewer?: string, o?: Sent): PutResult;
    /** `publish`, for a record whose envelope has been checked. */
    private take;
    /** Why the store's rules don't take a record (10 §1.1), or undefined if they do. */
    private againstRules;
    /** 10 §1.1: is this a record by nobody of an unlisted kind, with a value that one the store holds has too? */
    private isOpen;
    /** The least work asked of a record published, by algorithm (10 §1.1). */
    workFor(e: AnkhRecord): Bits | undefined;
    /**
     * 10 §1.1: drop the records kept as long as their rule says, unless they
     * delete others, or are key records or homes. An address goes with
     * all its versions, by the rule of its current one, from when the last of
     * them arrived. Returns the ids dropped.
     */
    dropOld(): string[];
    /**
     * 13 §4.1: drop copies whose authors nobody here follows any more, and those
     * that arrived over `keep` days ago, unless they have an empty slot. What
     * `dropOld` never drops stays. It looks at `limit` of them after an id, and
     * returns the last one's, to go on from, or undefined if that was all.
     */
    dropCopies(followed: (author: string) => boolean, keep: Days, after?: string, limit?: number): string | undefined;
    /**
     * 10 §3: drop the key records of identities that have no other records
     * here but their homes, which go with them (13 §2), none of whose keys is
     * revoked, unused since `before` (milliseconds):
     * last used when `used` says, if it knows, and otherwise when their latest
     * key record arrived. Returns the identities dropped.
     */
    dropIdle(before: number, used?: (author: string) => number | undefined): string[];
    /** Does the store hold a record of this author's other than its key records and homes? */
    private hasOtherRecords;
    /** The records the backend finds for a filter, latest first, and perhaps others, which whoever asks checks. */
    private candidates;
    /** Does the store hold a key record of this identity (10 §3)? */
    knows(author: string): boolean;
    /**
     * The gate's challenges for a record published or an auth record (10
     * §2), as a refusal, or undefined to let it through. Never for a
     * deletion, a key record that revokes a key, or homes, of an identity the
     * store knows. They are asked of the record's author, or of `identity`, the
     * request's, for a record by nobody (07 §2).
     */
    challenge(e: AnkhRecord, request: Asking['request'], address?: string, identity?: string): Extract<PutResult, {
        code: 'challenge-required';
    }> | undefined;
    /** Who may delete this record, by its kind's `deleters` (03 §3.6, 04 §5): its author, for a kind that has none. */
    private deletersOf;
    /** Who may delete a record's address: those `deleters` names by what every version there has, its author and slot. */
    private addressDeletersOf;
    /**
     * Does deleting an identity's records, all that it may, reach this one
     * (04 §5.1)? `named` says whose were deleted.
     */
    private reachedBy;
    /** What the store answers to a record it has. One that has expired is as if it were gone (04 §4), though it's dropped only later. If it came with more work by an algorithm this time, it keeps that proof (02 §7). */
    private had;
    /** What the store answers to a record it has, or won't have, as it has expired or was deleted (04 §4, 04 §5); undefined if it may be stored, or passed on. */
    private untaken;
    /** Whether the deletions held delete a record, whether or not the store has it (04 §5): how, if they do. */
    private whyDeleted;
    /** Store a record that is already known to be valid (04 §2, §4, 04 §5), in place of the version `replaces` says (07 §2.1). */
    put(sent: AnkhRecord, replaces?: string | null): PutResult;
    /** What a record deletes, by its kind's fields with `deletes` (04 §5). */
    deletedBy(e: AnkhRecord): Deleted;
    /** Does a record delete others (04 §5)? */
    isDeletion(e: AnkhRecord): boolean;
    /**
     * The next record's `meta.seq` and `meta.received` (02 §4.2, §4.3). The first is
     * the time in microseconds, or one more than the last given if the clock
     * isn't past it: always higher, and never one given before, though the store
     * was restored from a backup that doesn't know of it.
     */
    private arrival;
    /** Keep a record, then delete what it deletes. */
    private keep;
    /** A record's `meta` values (02 §4): those read from the record, and what the store gave it when it took it. */
    readonly metaOf: MetaOf;
    /**
     * The multicodec name of the type of key that signed a record, for `accept`
     * (08 §7): from its key record, or for a kind with `key` `root`, the root it names.
     */
    private signingType;
    /** Hide what a deletion names (04 §5). That it's kept is what refuses them from then on. */
    private applyDeletion;
    /** Remove every record that deletion `d` reaches by naming an identity, for good, also those that were hidden (04 §5.1). */
    private removeAll;
    /** Remove a record that another deletes, or that is undone, and remember it for streams. With `bin` it's only hidden, and could come back. */
    private depart;
    /** 04 §5.2: forget what was deleted or undone over 30 days ago, up to `limit` records. */
    emptyBin(limit?: number): void;
    /** From when on what was received from the key that signed a record is undone, if its key record says. */
    private undoneSince;
    private isUndone;
    /** How long, in milliseconds, until this version of a key record may change a `since` that was set. A first one is always taken. */
    private unsettled;
    /** Go on undoing, or redoing, what keys did, a batch at a time, until this says that all is done. After each, `departedFrom` and `cameBack` say what changed. */
    rollBack(): boolean;
    /** Whether all that is to be undone has been. */
    get settled(): boolean;
    /** What came back with the last record stored, or the last `rollBack`: what a stolen key had deleted, or replaced. */
    cameBack(): readonly AnkhRecord[];
    private roll;
    /** Undo a record: hide it, put back what it replaced, and mark what it deleted. Returns how many names that is. */
    private undo;
    /** The version that's current at an address again arrives anew, for those who go by `meta.seq`, unless it's to be undone too. */
    private putBack;
    /** Bring back a record that's hidden, unless something still deletes it, or its key is stolen since before it was received. */
    private reconsider;
    private restore;
    private forgetDeparted;
    /**
     * Of what the last record stored deleted or replaced, the ids of what a
     * prepared query matched, and doesn't match another version of now (08 §10).
     */
    departedFrom(r: Read): string[];
    /** Who wrote what the last record stored deleted or replaced: only streams of theirs, or that name no authors, need `departedFrom`. */
    departedAuthors(): string[];
    private remove;
    /** Whether it keeps any count, or pieces of one, up to date. */
    private get keeps();
    /** What an address, or a regular record's id, holds went from one record to another, or from or to nothing. */
    private shift;
    private matchesFilter;
    /** What a record's address has as its current version, though it has expired; or a regular record itself. */
    private holds;
    /** Do what writes all together or not at all; if it's undone, the counts kept may be of what isn't there. */
    private transaction;
    /** Records the backend holds no longer, though the store didn't delete them, as when it purges what has expired. */
    gone(records: Iterable<AnkhRecord>): void;
    /** A record came or went, which may change what subqueries found. */
    private changed;
    /** Hide the versions at each address that deletion `d` names, if its author may delete them, first published no later than it (04 §5). */
    private removeAddresses;
    /** Does a candidate the backend found belong in the answer? */
    private admits;
    private position;
    /**
     * Read up to `limit` records in a query's order, after `after`. Returns them,
     * and where to go on from, if there may be more: after the last record sent,
     * or, when the store stopped reading at `maxRead.page`, after the last it read.
     */
    private readPage;
    /**
     * Does an author have a match no later in a query's order than a position,
     * and so in a page before it (08 §5.1)? Also how many records it read to tell.
     */
    private precedes;
    /**
     * Does a query's `accept` let a record through (08 §7)? What makes a
     * record unsupported (02 §8) must each be named: the DID method and type of
     * root of its author, the type of key that signed it unless its root signed it
     * (03 §3.11), and the types of CID of its id, its kind and its key. So must the type of the
     * key in an encryption key's record (06 §1). A record by nobody has only its id and
     * kind to check.
     */
    accepts(e: AnkhRecord, accept: Accept): boolean;
    /** What `namedTypes` found, by the records' ids: every query asks it of all that it reads. */
    private readonly types;
    /** Every record a filter matches, for a subquery or a count, which can't be cut short (08 §8, §11). */
    private readAll;
    /**
     * A filter's subqueries replaced by what they find, as `viewer` may see, with
     * the query's `accept` (08 §8 rule 2). What each found is added to `joined`.
     */
    private resolve;
    /** A query checked, its subqueries resolved, and how to read it. */
    private prepare;
    /** A query and its includes, all checked, ready to read. Their subqueries share the limit on values (08 §8). */
    private prepareAll;
    /** The values an include selects from some records, each once. */
    private valuesFor;
    /** The records an include finds by some values, in the default order of its `versions` (08 §9). */
    private lookUp;
    /**
     * What includes find for some records (08 §9), in order, each from those
     * records and what the ones before it found. Leaves out those in `seen`,
     * and adds the rest to it. `values` gives what to look up of the values an
     * include selects. `over` if there was more than the limits allow.
     */
    gather(from: AnkhRecord[], includes: Including[], limits: QueryLimits, seen: Set<string>, values?: (x: number, found: Scalar[]) => Scalar[], first?: number): {
        found: Found[];
        over: boolean;
    };
    /**
     * Would an include find a record that just arrived, by a value selected
     * before (08 §10)? As `admitsLive`, and one of its values must be known.
     */
    includesLive(e: AnkhRecord, x: Including, known: ReadonlySet<Scalar>): boolean;
    /**
     * The first records a prepared query matches, whole, for a stream (08 §10).
     * It has no cursor to go on from, so unlike a page it can't be cut short: it
     * reads on, up to `maxRead.set` records, and is refused past that.
     */
    first(r: Read, limit: number): AnkhRecord[];
    /**
     * A page of what a query matches (08 §5), in its order, shaped by its
     * `fields`, with the `meta` values they ask for, and a cursor if there may
     * be more; and with `include`, what that finds for the page, which is made
     * shorter if there is too much of it (08 §9). Throws `invalid:` for a malformed query and `unsupported:` for
     * one over the limits. `viewer` is who the request is authenticated as, if
     * anyone, which decides what it may read (08 §12). `limit`
     * applies when the query has none, and `maxLimit` caps either (10 §1.2).
     */
    page(input: unknown, o?: {
        limits?: QueryLimits;
        viewer?: string;
        after?: string;
        limit?: number;
        maxLimit?: number;
    }): Page;
    /** The records of a query's first page, whole, whatever its `fields`. */
    query(input: unknown, limits?: QueryLimits, viewer?: string): AnkhRecord[];
    /** What a relay sends for a query's first page (08 §5), shaped by its `fields`. */
    answer(input: unknown, limits?: QueryLimits, viewer?: string): Answer[];
    /**
     * A query prepared to check records one at a time, as they arrive, for a
     * subscription (08 §10). Subqueries are resolved now; `refresh` resolves
     * them again (08 §8 rule 5).
     */
    live(input: unknown, limits?: QueryLimits, viewer?: string): LiveQuery;
    /** As `live`, but its subqueries aren't resolved until `refresh`, which may throw: until it succeeds, nothing matches (12 §3.1). */
    watch(input: unknown, limits?: QueryLimits, viewer?: string): LiveQuery;
    /**
     * Does a record that just arrived belong in what a prepared query reads? For
     * live queries. With `versions: "current"`, only a version that became
     * current when it was stored (08 §10).
     */
    admitsLive(e: AnkhRecord, r: Read): boolean;
    /**
     * Is a record that just arrived, and that a prepared query reads, news to
     * who is pushed what it matches (12 §3.1)? Not if the version of its address
     * that was current before it matches too.
     */
    isNews(e: AnkhRecord, r: Read): boolean;
    /**
     * Count what a query matches (08 §11): regular records, and addresses
     * whose current version matches; or with `versions: "all"`, records, every
     * version counted. With `distinct`, count who wrote them, but for nobody.
     */
    count(input: unknown, limits?: QueryLimits, viewer?: string): number;
    /** Count what a query matches, and with each value of the condition its `by` names (08 §11.2). */
    countBy(input: unknown, limits?: QueryLimits, viewer?: string): {
        count: number;
        by: number[];
    };
    /**
     * As `countBy`. Count what a query matches, and then what it would if its condition on its
     * `by` had each of its values alone, in their order (08 §11.2). Yields
     * between them, so that others can be answered.
     */
    counting(input: unknown, limits?: QueryLimits, viewer?: string): Generator<void, {
        count: number;
        by: number[];
    }>;
    /** How many records there are, or with `distinct`, authors. An address has one current version, so each is counted once. */
    private tally;
    /** What the backend counts of a filter, its subqueries resolved, as a query asks; undefined if it can't, and the records have to be read. */
    private countOf;
    /** Count what a query matches in ranges of time, each with a fingerprint, as its `split` asks (08 §11.1). */
    split(input: unknown, limits?: QueryLimits, viewer?: string): SplitCount;
    /** As `split`, yielding now and then while it reads much, so that others can be answered, and records stored, in between. */
    splitting(input: unknown, limits?: QueryLimits, viewer?: string): Generator<void, SplitCount>;
    /** What the backend can list of a filter's matches without the store reading them, but for what the filter can't find (08 §12); undefined if the store has to look. */
    private entries;
    /** Does a filter have a top-level condition on `kind` naming only kinds the store knows to have no readers, and not to be unlisted (08 §12)? */
    private namesOnlyPublicKinds;
    /** Does a filter ask for a field of the store's own, whose values may change (02 §4.8)? */
    private namesOwn;
    /** Does an `accept` let through every form the store supports, and so every record it holds (10 §1)? */
    private acceptsAll;
}
/** What a stream sends of a record (08 §10); or, as `incomplete`, that the one after it has more included than the limits let it send; or, as `gone`, that one that matched was deleted, or replaced by a version that doesn't match. */
export type Message = {
    event: 'record' | 'included';
    data: Answer;
} | {
    event: 'incomplete' | 'gone';
    data: {
        id: string;
    };
};
/** A query kept open (08 §10): gives what to send first, and then of records as they arrive. */
export declare class LiveQuery {
    readonly query: Query;
    readonly viewer: string | undefined;
    private readonly store;
    private readonly limits;
    private readonly prepare;
    /** Absent while its subqueries find more than the limits allow. */
    private read?;
    private includes;
    /** What its subqueries found. */
    private joined;
    /** The kinds its filters name. */
    private readonly asked;
    /** The values each include has selected so far, by which it finds records that arrive later. */
    private readonly known;
    /** The records sent, by id, with `include`: none is sent again as included. */
    private readonly sent;
    constructor(store: Store, query: Query, viewer: string | undefined, limits: QueryLimits, prepare: (joined: Joined[]) => {
        read: Read;
        includes: Including[];
    });
    /** Whether its subqueries may find something else now: a record that could change what they found has come or gone, or one they found has expired. */
    get stale(): boolean;
    /** How many values and records it remembers, for its includes. */
    get remembered(): number;
    /** Resolve the subqueries again, with what the store holds now (08 §8 rule 5). If that throws, nothing matches until it's done again and doesn't. */
    refresh(): void;
    /**
     * The authors whose records alone it could have anything to send of, if its
     * filter names them, and nothing else decides what it finds. A relay with
     * many streams looks up those that a record is for.
     */
    get authors(): readonly string[] | undefined;
    /** Does a record that just arrived match? */
    matches(e: AnkhRecord): boolean;
    /** Should a record that just arrived be pushed for this query (12 §3.1)? Throws as `arrive` does. */
    pushes(e: AnkhRecord): boolean;
    /** What to send of the records stored, up to `limit` of them. */
    stored(limit: number): Message[];
    /**
     * What to send of a record that just arrived: nothing, unless it matches, or
     * an include finds it by a value selected before. Throws `auth-required`, to
     * close the stream with, if the store has learned that a kind it names has
     * readers, and it isn't authenticated (08 §12).
     */
    arrive(e: AnkhRecord): Message[];
    /** What to send of what the record that just arrived deleted or replaced (08 §10). */
    gone(): Message[];
    private record;
    /** What the includes from the `first` on find for a record, and hadn't yet, which goes before it. */
    private before;
}
