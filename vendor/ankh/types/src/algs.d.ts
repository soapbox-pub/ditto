/**
 * The algorithms, by this implementation's own short names. `falcon512` is
 * Falcon-512 as submitted to NIST's third round (05 §4).
 */
export type SigAlg = 'slh128s' | 'falcon512';
export type KemAlg = 'mlkem1024';
export type FileAlg = 'chacha20poly1305';
export type Alg = SigAlg | KemAlg | FileAlg;
export type Role = 'root' | 'signing' | 'encryption' | 'file';
/** 05 §4: the bytes of each algorithm's keys: public ones, but for a file's, which is secret (06 §3). */
export declare const KEY_LENGTH: Record<Alg, number>;
/** 05 §4: each algorithm's multicodec code. */
export declare const MULTICODEC: Record<Alg, number>;
/** 05 §4: each algorithm's multicodec name, as `accept` names it (08 §7). */
export declare const MULTICODEC_NAME: Record<Alg, string>;
/** 05 §5.1: the algorithms whose private keys have a form, with its multicodec code: falcon-512-priv, which isn't registered yet, and mlkem-1024-priv-seed. */
export declare const PRIVATE_MULTICODEC: {
    readonly falcon512: 4910;
    readonly mlkem1024: 4909;
};
export type PrivateAlg = keyof typeof PRIVATE_MULTICODEC;
/** The bytes of a root's seed, SK.seed ‖ SK.prf ‖ PK.seed (FIPS 205). */
export declare const ROOT_SEED_LENGTH = 48;
/** The bytes of an ML-KEM-1024 seed, d ‖ z (FIPS 203). */
export declare const KEM_SEED_LENGTH = 64;
/** 05 §5.1: the bytes of each private key: Falcon-512's as its specification encodes it, and ML-KEM-1024's seed. */
export declare const PRIVATE_KEY_LENGTH: Record<PrivateAlg, number>;
export declare const ROLES: Record<Role, readonly Alg[]>;
export declare const CONTEXT: {
    readonly record: 'ankh/v1/record';
};
export type Context = (typeof CONTEXT)[keyof typeof CONTEXT];
export interface TypedKey {
    alg: Alg;
    /** Its bytes: a public key, but for a file's, which is secret (06 §3). */
    publicKey: Uint8Array;
}
/** 05 §5: the most bytes of public key a well-formed key of a type this version doesn't support holds. */
export declare const MAX_KEY_BYTES = 4096;
/** 05 §5: the most bytes, code and key, of a well-formed key in base58btc, which did:key gives only classical keys. */
export declare const MAX_BASE58_KEY_BYTES = 256;
/** 06 §2: what a ciphertext starts with: its type, the code of its cipher. */
export declare const CIPHERTEXT_TYPE: Uint8Array<ArrayBufferLike>;
/**
 * 06 §2: a ciphertext's type and what follows it, if it is well-formed, of a
 * type this version supports (`alg`) or not: a cipher's code, or one this
 * version doesn't know, and at least a byte.
 */
export declare function readCiphertext(bytes: Uint8Array): {
    alg?: FileAlg;
    rest: Uint8Array;
} | undefined;
/**
 * 05 §5: parse a key written as `u<base64url(varint(code) ‖ key)>`,
 * checking its code, its length, that it is in its one canonical form and,
 * if given, its role. Throws `unsupported:` for a well-formed key of a type
 * this version doesn't have (05 §4), which a later version may add, and
 * `invalid:` for anything else.
 */
export declare function parseKey(k: unknown, role?: Role): TypedKey;
/**
 * 05 §5: is this a well-formed key: one of a type in 05 §4, in its
 * role if one is given, or of a type this version doesn't support? A private
 * key (05 §5.1) never is.
 */
export declare function isWellFormedKey(k: unknown, role?: Role): k is string;
/**
 * A key's type as its multicodec name (05 §4), as `accept` names it in `alg`
 * and `root` (08 §7); undefined for a type this version
 * doesn't support, whose name it doesn't know, or a value that isn't a key.
 */
export declare function keyTypeName(k: string): string | undefined;
/** 01 §1: is this a well-formed identity, supported or not? A did:key is `did:key:` and a well-formed key, of any type. */
export declare function isWellFormedIdentity(x: unknown): x is string;
/** 01 §1: the DID method of an identity, as `accept` names it (08 §7): `key` for a did:key. */
export declare function didMethod(identity: string): string | undefined;
/** 05 §5: a key as the string a field of type `key` holds. */
export declare function formatKey(alg: Alg, publicKey: Uint8Array): string;
/** 05 §5.1: a private key as a string: a Falcon-512 one, or the seed of an ML-KEM-1024 one. */
export declare function formatPrivateKey(alg: PrivateAlg, privateKey: Uint8Array): string;
/** 05 §5.1: the private key that a string is. What it throws says nothing of the key. */
export declare function parsePrivateKey(k: unknown): {
    alg: PrivateAlg;
    privateKey: Uint8Array;
};
/** Whether this is a well-formed key of a type that this version doesn't know, so it can't say whether it's private. */
export declare function isUnknownKey(k: unknown): boolean;
/** 01 §1: is this an identity this version supports, the did:key of an slh128s root key? */
export declare function isIdentity(x: unknown): x is string;
/**
 * 01 §1.1: nobody, the author of the records of kinds with `key` `null`,
 * whose key and sig are null (02 §6).
 */
export declare const NOBODY = "did:null:null";
/**
 * 01 §1: the root key an identity names, as keys are written (05 §5). This draft
 * defines only did:key identities, each `did:key:` and its root; undefined for
 * anything else.
 */
export declare function rootOf(identity: string): string | undefined;
/**
 * 01 §4: how records name `author`'s key `k`: D({"author": author, "body":
 * {"publicKey": k}}), or with limits, D({"author": author, "body": {"allow":
 * allow, "publicKey": k}}). It is the slot of the key record that issues a
 * signing key, and of an encryption key's record (06 §1).
 */
export declare function keySlot(author: string, k: string, allow?: object): string;
/** Verify a signature by a typed signing key. */
export declare function verify(key: string, sig: unknown, cid: string, context: Context): boolean;
/** Verify a signature by a root key, as `rootOf` gives it (01 §1). */
export declare function verifyRoot(root: string, sig: unknown, cid: string, context: Context): boolean;
/** A key that can sign. `deterministic` is for test vectors only; real signers use fresh randomness. */
export interface Signer {
    /** The public key, as `publicKey` fields hold it (05 §5). */
    readonly key: string;
    /** The filter its key record limits it to, if any (01 §4.1). */
    readonly allow?: object;
    sign(cid: string, context: Context): string;
}
/** A root key, and the did:key identity it is the root of: `did:key:` and `key`. */
export interface RootSigner extends Signer {
    readonly identity: string;
}
/**
 * A new Falcon-512 private key, as its specification encodes it (05 §5). The seed
 * is for tests alone: other implementations make another key from it (01 §10).
 */
export declare const createSigningKey: (seed?: Uint8Array) => Uint8Array;
/**
 * Make a signer from its secret: a root's FIPS 205 key generation seed, or a
 * Falcon-512 private key. Without one, it's a new key's. With `deterministic`,
 * SLH-DSA uses its deterministic variant and Falcon draws its nonce and sampler
 * seed from SHA-256(message ‖ secret key ‖ ASCII counter) blocks, the counter
 * counting from 0 across blocks and calls; never do that outside tests.
 */
export declare function signer(alg: 'slh128s', secret?: Uint8Array, opts?: {
    deterministic?: boolean;
}): RootSigner;
export declare function signer(alg: SigAlg, secret?: Uint8Array, opts?: {
    deterministic?: boolean;
}): Signer;
export interface KemKeyPair {
    readonly key: string;
    /** The decapsulation key, expanded as FIPS 203 has it: 3,168 bytes. */
    readonly secretKey: Uint8Array;
}
/** An ML-KEM-1024 key pair (05 §4), from its 64-byte seed, d ‖ z, if given. */
export declare function kemKeyPair(seed?: Uint8Array): KemKeyPair;
/** ML-KEM-1024 (05 §4). */
export declare const mlkem1024: import("@noble/post-quantum/utils.js").CryptoKeys & {
    lengths: {
        cipherText?: number;
        msg?: number;
        msgRand?: number;
    };
    encapsulate: (publicKey: import("@noble/post-quantum/utils.js").TArg<Uint8Array>, msg?: import("@noble/post-quantum/utils.js").TArg<Uint8Array>) => {
        cipherText: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
        sharedSecret: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
    };
    decapsulate: (cipherText: import("@noble/post-quantum/utils.js").TArg<Uint8Array>, secretKey: import("@noble/post-quantum/utils.js").TArg<Uint8Array>) => import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
} & {
    prepare: (publicKey: Uint8Array) => import("@noble/post-quantum/ml-kem.js").KEMPrepared;
} & {
    info?: ({
        type?: string;
    } & {
        type?: string;
    }) | undefined;
    lengths: {
        seed?: number;
        publicKey?: number;
        secretKey?: number;
    } & {
        cipherText?: number;
        msg?: number;
        msgRand?: number;
    } & {
        seed?: number;
        publicKey?: number;
        secretKey?: number;
        cipherText?: number;
        msg?: number;
        msgRand?: number;
    };
    keygen: ((seed?: import("@noble/post-quantum/utils.js").TArg<Uint8Array>) => {
        secretKey: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
        publicKey: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
    }) & ((seed?: import("@noble/post-quantum/utils.js").TArg<import("@noble/post-quantum/utils.js").TArg<Uint8Array<ArrayBufferLike>> | undefined>) => {
        secretKey: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
        publicKey: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
    } & {
        secretKey: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
        publicKey: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
    }) & {};
    getPublicKey: ((secretKey: import("@noble/post-quantum/utils.js").TArg<Uint8Array>) => import("@noble/post-quantum/utils.js").TRet<Uint8Array>) & ((secretKey: import("@noble/post-quantum/utils.js").TArg<import("@noble/post-quantum/utils.js").TArg<Uint8Array<ArrayBufferLike>>>) => Uint8Array<ArrayBufferLike> & Uint8Array<ArrayBuffer>) & {};
    encapsulate: ((publicKey: import("@noble/post-quantum/utils.js").TArg<Uint8Array>, msg?: import("@noble/post-quantum/utils.js").TArg<Uint8Array>) => {
        cipherText: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
        sharedSecret: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
    }) & ((publicKey: import("@noble/post-quantum/utils.js").TArg<import("@noble/post-quantum/utils.js").TArg<Uint8Array<ArrayBufferLike>>>, msg?: import("@noble/post-quantum/utils.js").TArg<import("@noble/post-quantum/utils.js").TArg<Uint8Array<ArrayBufferLike>> | undefined>) => {
        cipherText: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
        sharedSecret: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
    } & {
        cipherText: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
        sharedSecret: import("@noble/post-quantum/utils.js").TRet<Uint8Array>;
    }) & {};
    decapsulate: ((cipherText: import("@noble/post-quantum/utils.js").TArg<Uint8Array>, secretKey: import("@noble/post-quantum/utils.js").TArg<Uint8Array>) => import("@noble/post-quantum/utils.js").TRet<Uint8Array>) & ((cipherText: import("@noble/post-quantum/utils.js").TArg<import("@noble/post-quantum/utils.js").TArg<Uint8Array<ArrayBufferLike>>>, secretKey: import("@noble/post-quantum/utils.js").TArg<import("@noble/post-quantum/utils.js").TArg<Uint8Array<ArrayBufferLike>>>) => Uint8Array<ArrayBufferLike> & Uint8Array<ArrayBuffer>) & {};
    prepare: ((publicKey: Uint8Array) => import("@noble/post-quantum/ml-kem.js").KEMPrepared) & ((publicKey: import("@noble/post-quantum/utils.js").TArg<Uint8Array<ArrayBufferLike>>) => import("@noble/post-quantum/ml-kem.js").KEMPrepared & {
        publicKey: Uint8Array<ArrayBufferLike> & Uint8Array<ArrayBuffer>;
        encapsulate: ((msg?: Uint8Array) => {
            cipherText: Uint8Array;
            sharedSecret: Uint8Array;
        }) & ((msg?: import("@noble/post-quantum/utils.js").TArg<Uint8Array<ArrayBufferLike> | undefined>) => {
            cipherText: Uint8Array;
            sharedSecret: Uint8Array;
        } & {
            cipherText: Uint8Array<ArrayBufferLike> & Uint8Array<ArrayBuffer>;
            sharedSecret: Uint8Array<ArrayBufferLike> & Uint8Array<ArrayBuffer>;
        }) & {};
        decapsulate: ((cipherText: Uint8Array, secretKey: Uint8Array) => Uint8Array) & ((cipherText: import("@noble/post-quantum/utils.js").TArg<Uint8Array<ArrayBufferLike>>, secretKey: import("@noble/post-quantum/utils.js").TArg<Uint8Array<ArrayBufferLike>>) => Uint8Array<ArrayBufferLike> & Uint8Array<ArrayBuffer>) & {};
        clean: (() => void) & (() => void) & {};
    }) & {};
};
