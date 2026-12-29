import { type AnkhRecord, type Revocation } from './record.ts';
import { type Definition } from './kinds.ts';
import { type Filter } from './query.ts';
/** What the current version of a signing key's key record says about it (01 §6). */
export interface KeyState {
    /** The typed signing key. */
    key: string;
    /** The slot of its key records, which records signed with it name in `key` (01 §4). */
    id: string;
    /** What the key may sign, if its key record limits it (01 §4.1). The same in every version. */
    allow?: Filter;
    revoked?: Revocation;
    /** If it's revoked, when it was compromised, if that is known: what relays received from it later is undone (01 §8.1). */
    since?: string;
    /** When the key stops signing. */
    until?: string;
}
/** Is this a well-formed key record with a valid signature by its author's root (01 §5)? */
export declare function keyRecordIsValid(x: unknown): x is AnkhRecord;
/**
 * 01 §6: the state of signing key `id` issued by `author`, from whatever key
 * records were gathered, in any order: the current version is all it takes, and
 * of several, it is found among them. Invalid and unrelated records are
 * ignored. Undefined if no valid key record issues it.
 */
export declare function resolveKey(author: string, id: string, records: unknown[]): KeyState | undefined;
/** 01 §4.1: may this key sign record `e`? Always, unless its key record limits it: then if `allow` matches. Undefined if that depends on something in `allow` that a later version defines (03 §5.17). `d` is the definition of the record's kind. */
export declare function keyAllows(state: KeyState, e: AnkhRecord, d: Definition): boolean | undefined;
/**
 * 01 §8: whether a relay that doesn't have record `e`, signed with this key,
 * takes it: by its time (02 §2.7) for a key with an `until`, and never from a
 * compromised one, which is frozen.
 */
export declare function acceptsRecord(state: KeyState, e: Pick<AnkhRecord, 'published' | 'updated'>): {
    ok: true;
} | {
    ok: false;
    code: 'key-revoked' | 'key-expired';
    reason: string;
};
