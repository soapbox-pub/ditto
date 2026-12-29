import { type Definition } from './kinds.ts';
import { type Filter, type OwnMeta, type QueryLimits, type Subquery } from './query.ts';
import { type AnkhRecord } from './record.ts';
import { type FilesInfo } from './uploads.ts';
import { type Bits } from './work.ts';
/** Where a relay's information document is, at its URL (07 §1.2). */
export declare const INFO_PATH = "/.well-known/ankh/relay.json";
/** Is this a `path` (07 §1.2): empty, or segments of unreserved characters, each after a `/`, but none that URLs resolve? */
export declare const isBasePath: (x: unknown) => x is string;
/** How long a relay keeps something (10 §1.1). */
export type Days = number | 'forever';
/** The largest record a relay takes, unless its rule for it says otherwise (10 §1.1). */
export declare const MAX_RECORD_BYTES = 65536;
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
export declare const LIMIT_FLOORS: Readonly<RelayLimits>;
/** A relay that says nothing takes every record (10 §1.1). */
export declare const DEFAULT_RULES: readonly PublishRule[];
/** The forms a relay takes, if more than every relay does (10 §1). */
declare const ACCEPTS: readonly ['did', 'root', 'signing', 'encryption', 'cid', 'members', 'indexModes'];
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
export type FullInfo = RelayInfo & {
    limits: RelayLimits;
    auth: AuthPolicy;
    publish: readonly PublishRule[];
};
/** Validate the `meta` fields of a relay's own (10 §1). Throws `invalid:`. */
export declare function checkOwnMeta(meta: unknown): void;
/** Validate what a relay says of whom it follows (13 §4.1). Members it doesn't know are ignored. `known` is as in `checkRules`. Throws `invalid:`. */
export declare function checkFollowsInfo(x: unknown, known?: boolean): FollowsInfo;
/** Validate a relay's rules (10 §1.1). Members it doesn't know are ignored. With `known`, as for a relay's own, filters with anything this version doesn't know are `unsupported:`. Throws `invalid:`. */
export declare function checkRules(rules: unknown, known?: boolean): PublishRule[];
/**
 * Read a relay's information document as a client does (10 §1): check it, and
 * fill in what it leaves out. Members it doesn't know are ignored. Throws
 * `invalid:`, as for a limit below its floor.
 */
export declare function readInfo(x: unknown): FullInfo;
/** Is this relay for files alone (07 §5.1)? It stores them, and its rules take only key records. */
export declare function isForFilesAlone({ files, publish }: Pick<RelayInfo, 'files'> & {
    publish?: readonly PublishRule[];
}): boolean;
/** The rule a record goes by (10 §1.1): the first whose `where` matches it, or undefined if the relay doesn't take it, or that depends on something this version doesn't know (03 §5.17). `d` defines its kind. */
export declare function ruleFor<R extends {
    where: Filter;
}>(rules: readonly R[], e: AnkhRecord, d: Definition): R | undefined;
/**
 * Does a relay take a record whatever its rules say, and without a challenge,
 * from an identity whose key records it holds (10 §1.1, §2)? A deletion, an
 * erasure, a key record that revokes a key, or a record of its homes (13 §2).
 */
export declare function isAlwaysTaken(e: AnkhRecord): boolean;
export {};
