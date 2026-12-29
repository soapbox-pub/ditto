import { type KindLookup, type Type } from './kinds.ts';
import { type AnkhRecord } from './record.ts';
/** 06 §2: `box`. `salt` is for test vectors only. */
export declare function box(k: Uint8Array, aad: Uint8Array, m: Uint8Array, salt?: Uint8Array): Uint8Array;
/** What's in a box, or undefined if it doesn't open. Throws `unsupported:` for a type this version doesn't have. */
export declare function unbox(k: Uint8Array, aad: Uint8Array, bytes: Uint8Array): Uint8Array | undefined;
/** 06 §2: `seal`, to an encryption key. `random` is ML-KEM's 32 bytes, for test vectors only. */
export declare function seal(ek: string, context: string, aad: Uint8Array, m: Uint8Array, random?: Uint8Array): Uint8Array;
/** `seal`, with ML-KEM's shared secret `ss`, of which a connection makes its session key (kinds/connection-message.md#encryption). */
export declare function sealShared(ek: string, context: string, aad: Uint8Array, m: Uint8Array, random?: Uint8Array): {
    bytes: Uint8Array;
    ss: Uint8Array;
};
/** 06 §2: what was sealed, or undefined if it doesn't open. Throws `unsupported:` for a type this version doesn't have. */
export declare function unseal(decapsulationKey: Uint8Array, context: string, aad: Uint8Array, bytes: Uint8Array): Uint8Array | undefined;
/** `unseal`, with the shared secret that `sealShared` had. */
export declare function unsealShared(decapsulationKey: Uint8Array, context: string, aad: Uint8Array, bytes: Uint8Array): {
    m: Uint8Array;
    ss: Uint8Array;
} | undefined;
/** 06 §2.1: a value's canonical form, with spaces to a power of two bytes, at least 1,024. */
export declare function padded(value: unknown): Uint8Array;
/** The value `padded` was given. Throws `invalid:` if what's left without the spaces isn't canonical JSON. */
export declare function unpadded(plaintext: Uint8Array, path: string): unknown;
/** What a sealed field is bound to (06 §2.1): it opens only as this field of a record of this kind, to this identity, by this key. */
export interface SealedPlace {
    /** The kind of the record the field is in, not of the one inside. */
    kind: string;
    field: string;
    to: string;
    /** The encryption key it's sealed to, as records name keys (01 §4). */
    key: string;
}
/** 06 §2.1: a sealed field's value, holding a signed record. It takes only the reader's public key, so clients do it, not signers. */
export declare function sealRecord(inner: AnkhRecord, ek: string, place: Omit<SealedPlace, 'key'>, random?: Uint8Array): string;
/**
 * 06 §2.1: the record in a sealed field, checked but for its signature:
 * whoever uses it validates it as any record (02 §8). `kind` is what the
 * outer record says it is, if anything. Throws `unsupported:` without a
 * definition it takes, and doesn't say which: whoever asked may not know what's
 * inside (14 §3.4).
 */
export declare function openRecord(decapsulationKey: Uint8Array, place: SealedPlace, value: unknown, lookup: KindLookup, kind?: unknown): AnkhRecord;
/** What a record holds where a sealed field's type says: whom it's to, their key, and the kind inside, if it says (03 §5.20). */
export declare function sealedAt(t: Type, e: {
    body: Record<string, unknown>;
}): {
    to: string;
    key: string;
    kind?: string;
};
/** kinds/wrap.md: a wrap of a signed record, to the identity whose current encryption key `ek` is. */
export declare function createWrap(inner: AnkhRecord, to: string, ek: string, published: string, random?: Uint8Array): AnkhRecord;
