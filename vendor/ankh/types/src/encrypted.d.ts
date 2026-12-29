import { type Definition, type KindLookup } from './kinds.ts';
/** What an encrypted field is bound to (06 §2.2): it opens only as this field of a record of this kind by this author, by this key. */
export interface EncryptedPlace {
    author: string;
    kind: string;
    field: string;
    /** The author's encryption key it's sealed to, as records name keys (01 §4). */
    key: string;
}
/** 06 §2.2: an encrypted field's value, sealed to its author's encryption key `ek`. */
export declare function encryptValue(value: unknown, ek: string, place: Omit<EncryptedPlace, 'key'>, random?: Uint8Array): string;
/** 06 §2.2: what's in an encrypted field. Throws `invalid:` if it was made for another place, or changed. */
export declare function decryptValue(decapsulationKey: Uint8Array, place: EncryptedPlace, value: unknown): unknown;
type Plain = {
    author?: string;
    kind: string;
    slot?: string;
    body: Record<string, unknown>;
};
/**
 * 06 §2.2: a template to be signed, with `fields`, the values of encrypted
 * fields by name, sealed to its author's encryption key `ek`, which it then
 * names. Fields not given stay as they are, so a client can edit a record
 * it may not decrypt, but not under a name of another key.
 */
export declare function encryptRecord<T extends Plain>(record: T, fields: Record<string, unknown>, d: Definition, author: string, ek: string, random?: (field: string) => Uint8Array): T;
/** What a signer opens fields with: an encryption key's decapsulation key, by the CID records name it by (06 §1), if it has it. */
export type DecapsulationKeys = (key: string) => Uint8Array | undefined;
/** What was in the fields of a record that an identity can open, by name, and the kinds whose permission a client needs to have it (14 §3.4). */
export interface Decrypted {
    fields: Record<string, unknown>;
    kinds: string[];
}
/**
 * 14 §3.4: what's in a record's encrypted fields, if the identity is its
 * author, and in its sealed ones to the identity. Which are which is in the
 * definitions alone: `lookup` gives those the request came with, and no others
 * (14 §2.3). Throws `invalid:` without that of the record's kind, and
 * `unsupported:`, not saying which, without that of a kind sealed in it.
 * Whether the client may have it is the signer's to ask first.
 */
export declare function decryptRecord(record: Plain, lookup: KindLookup, identity: string, secrets: DecapsulationKeys): Decrypted;
export {};
