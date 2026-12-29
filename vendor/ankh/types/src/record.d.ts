import { keySlot, type RootSigner, type Signer } from './algs.ts';
import { AnkhError } from './codec.ts';
import { type Definition, type KindLookup } from './kinds.ts';
import type { Filter } from './query.ts';
import { type Bits, type Proofs } from './work.ts';
/** A body value (02 §3): no null, no floats. */
export type Value = string | number | boolean | Value[] | Body;
export interface Body {
    [field: string]: Value;
}
/**
 * A record (02 §2). A regular record has no `updated` or `slot`; an
 * addressable record has both.
 */
export interface AnkhRecord {
    id: string;
    author: string;
    /**
     * The key that made `sig`, as the CID that names it (02 §2.3, 01 §4): the slot of the key
     * record issuing a signing key, or in a record of a kind with `key` `root`, D of the author's root.
     * `null` in a record by nobody, which isn't signed (02 §6).
     */
    key: string | null;
    /** The CID of the kind's definition (03 §2). */
    kind: string;
    /** When the record was made; for an addressable record, when its address was first published. */
    published: string;
    /** When this version was made. Addressable records only. */
    updated?: string;
    /** Which instance of the kind. Addressable records only. */
    slot?: string;
    /** When it stops being valid (02 §2.8). */
    expires?: string;
    /** The URI of the app that made this version, as it claims (02 §2.9). Never in a record by nobody. */
    client?: string;
    /** The URI of what this record is a copy of, as it claims (02 §2.10). Never in a record by nobody. */
    source?: string;
    /** Proofs of work done on the record, by algorithm (02 §7). Neither `id` nor `sig` covers them, so anyone may change them. */
    work?: Proofs;
    body: Body;
    /** `null` in a record by nobody (02 §6). */
    sig: string | null;
}
/** An addressable record (04 §1). */
export type AddressableRecord = AnkhRecord & {
    updated: string;
    slot: string;
};
/** A signed record: one by anybody but nobody (02 §6). */
export type SignedRecord = AnkhRecord & {
    key: string;
    sig: string;
};
/** Is this record signed, by anybody but nobody (02 §6)? */
export declare function isSigned<T extends Pick<AnkhRecord, 'author'>>(e: T): e is T & {
    key: string;
    sig: string;
};
export declare const MEMBERS: string[];
/** The members of a record other than its body, which queries name directly (08 §2). */
export declare const HEADER: string[];
export declare const MAX_BODY_DEPTH = 8;
/** 02 §2.9, 02 §2.10: the most characters of a `client` or a `source`. */
export declare const MAX_URI_LENGTH = 2048;
/** Why a key is revoked (01 §7). One no longer used isn't: its `until` has passed. */
export type Revocation = 'compromised';
/** Is this record addressable: does it have a slot (02 §2)? */
export declare function isAddressable(e: Pick<AnkhRecord, 'slot'>): e is AddressableRecord;
/** 02 §2.7: a record's time, `updated` in an addressable record and `published` in a regular one. */
export declare function timeOf(e: Pick<AnkhRecord, 'published' | 'updated'>): string;
/** The address of an addressable record (04 §1). */
export declare function addressOf(e: Pick<AnkhRecord, 'author' | 'kind' | 'slot'>): string;
/**
 * 02 §5.1, 02 §5.2: a record's URI, by which other records refer to it: its
 * address if it's addressable, else `ankh:<author>/<id>`.
 */
export declare function uriOf(e: Pick<AnkhRecord, 'author' | 'kind' | 'slot' | 'id'>): string;
/**
 * kinds/fields.md#references, kinds/fields.md: what a record says of one it refers to, in `refs`: its URI,
 * the id of the version seen, and relays as hints of where to find it.
 */
export declare function refOf(e: Pick<AnkhRecord, 'author' | 'kind' | 'slot' | 'id'>, relays?: string[]): Body;
/**
 * 02 §3: check a body's values and depth. Its member names and types are
 * its definition's to check (03 §8.1): every name a definition gives is a
 * member name, and only a `filter` holds others, its operators and paths.
 */
export declare function checkBody(x: unknown, path: string, depth: number): void;
/** The values at a dotted path in a body, reaching into arrays of objects on the way. */
export declare function valuesAt(body: unknown, path: string): unknown[];
/** 03 §8.1: does a record follow its kind's definition? Throws `invalid:` if not. */
export declare function checkAgainstKind(e: AnkhRecord, d: Definition): void;
/** Does a record name its author's root as the key that signed it (03 §3.11)? Assumes its envelope has been checked. */
export declare function namesRoot(e: Pick<AnkhRecord, 'author' | 'key'>): boolean;
/** What a record deletes (04 §5): records by id, addresses, and identities' records, each named once. */
export interface Deleted {
    ids: string[];
    addresses: string[];
    identities: string[];
}
/** What a record deletes: what its kind's fields with `deletes` name (04 §5). Assumes it passed checkRecord. */
export declare function deletedTargets(e: Pick<AnkhRecord, 'body'>, d: Definition): Deleted;
/** A record's id (02 §2.1): the CID of all of it but `id`, `work` and `sig`. */
export declare function idOf(x: object): string;
/** A record's size (02 §4.4), its `meta.bytes`: that of its canonical form without `work`, which may differ from relay to relay. */
export declare function sizeOf(x: object): number;
/** The signing key a key record issues. Assumes the record passed checkRecord. */
export declare function issuedKey(e: Pick<AnkhRecord, 'body'>): string;
/** A key record's revocation, if it has one. Assumes the record passed checkRecord. */
export declare function revocationOf(e: Pick<AnkhRecord, 'body'>): Revocation | undefined;
/** From when on what a relay received from the key is undone (01 §8.1): a compromised key's `since`, which does nothing without that. Assumes the record passed checkRecord. */
export declare function sinceOf(e: Pick<AnkhRecord, 'body'>): string | undefined;
/** A key record's `until`, if it has one. Assumes the record passed checkRecord. */
export declare function untilOf(e: Pick<AnkhRecord, 'body'>): string | undefined;
/** The filter a key record's `allow` limits its key to (01 §4.1), if any. Assumes the record passed checkRecord. */
export declare function allowOf(e: Pick<AnkhRecord, 'body'>): Filter | undefined;
export { keySlot };
/**
 * A signing key limited by `allow` (01 §4.1): the same key, named in records
 * by the slot of the key record that limits it.
 */
export declare function limitedSigner(signer: Signer, allow: Filter): Signer;
/**
 * 02 §8: a member that a later version may have added is `unsupported`, not `invalid`. What it means,
 * and whether the id covers it, can't be known, so this goes before the id is checked.
 * `meta` is a relay's and never a record's, and a name in no form for one is nobody's.
 */
export declare function checkMembers(x: Record<string, unknown>, known: readonly string[], what: string): void;
/**
 * Check a record's envelope and id (02 §2): its members, their forms, regular
 * or addressable, and the body's names and depth. Does not need its kind.
 */
export declare function checkEnvelope(x: unknown): AnkhRecord;
/**
 * Check a record's structure and id (02 §2), that it follows its kind's
 * definition (03 §8.1), and the rules of the kinds relays act on (03 §9). Does not
 * check signatures. Throws `kind-missing:` if `lookup` has no definition for
 * its kind, and `invalid:` if the record is invalid.
 */
export declare function checkRecord(x: unknown, lookup?: KindLookup): AnkhRecord;
/** Thrown when the verifier has no definition for a record's kind (02 §8). */
export declare class KindMissing extends AnkhError {
    readonly kind: string;
    constructor(kind: string);
}
/**
 * A record by nobody (02 §6), of a kind with `key` `null`: regular,
 * made at `published`, its key and sig null. With `bits`, it does at least
 * that much work on it (02 §7).
 */
export declare function createNobodyRecord(o: {
    kind: string;
    published: string;
    expires?: string;
    work?: Proofs;
    bits?: Bits;
    body?: Body;
}): AnkhRecord;
/**
 * A record signed by a signing key the author issued, or for a kind with
 * `key` `root` (03 §3.11), its root (02 §2). With `slot`
 * it is addressable: `updated` is when this version is made, and
 * `published` defaults to it, as on an address's first version. Without, it is regular,
 * made at `published`. With `bits`, it does at least that much work on it
 * (02 §7); or `work` gives proofs.
 */
export declare function createRecord(o: {
    author: string;
    signer: Signer;
    kind: string;
    published?: string;
    updated?: string;
    slot?: string;
    expires?: string;
    client?: string;
    source?: string;
    work?: Proofs;
    bits?: Bits;
    body?: Body;
}): AnkhRecord;
/** A key record (01 §4), signed by the root. */
export declare function createKeyRecord(o: {
    root: RootSigner;
    /** The signing key it issues, as its `publicKey` holds it (05 §5). */
    key: string;
    published?: string;
    updated: string;
    revoked?: Revocation;
    /** With `revoked`, when it was compromised: what relays received from it later is undone (01 §8.1). */
    since?: string;
    until?: string;
    /** What the key may sign (01 §4.1); every version of its key record has the same. */
    allow?: Filter;
    /** Work to do on it, as a relay may ask of a new identity's (10 §3). */
    bits?: Bits;
}): AnkhRecord;
