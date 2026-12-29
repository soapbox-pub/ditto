import { type Revocation } from './record.ts';
import { type KindLookup } from './kinds.ts';
export type Validity = 
/** A record of a kind with `key` `root` (03 §3.11), such as a key record, signed by its author's root. */
{
    valid: true;
    signer: 'root';
}
/** A record by nobody, which has no signature (02 §6). */
 | {
    valid: true;
    signer: 'nobody';
}
/**
 * A record signed by a key the author issued. `revoked` is set if the key has
 * since been revoked: then a client takes it only if it had it before, or
 * from a relay that has the revocation (01 §8).
 */
 | {
    valid: true;
    signer: string;
    revoked?: Revocation;
}
/**
 * Invalid, unresolved (02 §8): the verifier lacks the definition of its
 * kind (`kind-missing`) or the key record of its key (`key-missing`), or
 * unsupported (`unsupported`): written in forms a later version adds, an
 * author of another DID method, a CID of another hash function, a key of
 * another type, or one whose `allow` depends on what a later version
 * defines, which this version can't check.
 */
 | {
    valid: false;
    unresolved?: boolean;
    code: string;
    reason: string;
    kind?: string;
};
/**
 * Validate a record (02 §8). `keyRecords` are the author's key records the
 * verifier has: at least the current version at the address the record's `key` names (01 §6).
 * `lookup` finds the definitions of kinds it knows; every kind this repository defines by default.
 */
export declare function validateRecord(input: unknown, keyRecords?: unknown[], lookup?: KindLookup): Validity;
