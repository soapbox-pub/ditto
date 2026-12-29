export type Json = null | boolean | number | string | Json[] | {
    [key: string]: Json;
};
/** A protocol rule was broken. `code` matches the relay message prefixes where one fits. */
export declare class AnkhError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
export declare function fail(code: string, message: string): never;
/** C(x): the RFC 8785 canonical form, after checking Ankh's JSON rules. */
export declare function canonical(x: unknown): string;
/** C(x) of a query. */
export declare function canonicalQuery(x: unknown): string;
/**
 * JSON as 05 §1 allows it. Unlike `JSON.parse`, it refuses a member given
 * twice, which parsers read differently, and bytes that aren't UTF-8.
 */
export declare function parseJson(input: string | Uint8Array): unknown;
/** `parseJson` for a query. */
export declare function parseQueryJson(input: string | Uint8Array): unknown;
export declare function H(bytes: Uint8Array): Uint8Array;
export declare function hex(bytes: Uint8Array): string;
/** RFC 4648 base32 in lowercase without padding, strict: the one string of its bytes. */
export declare const b32: {
    encode(bytes: Uint8Array): string;
    decode(s: unknown, what?: string): Uint8Array;
};
/** Is this a CID this version supports (05 §2): `raw`, of SHA-256? */
export declare function isCid(x: unknown): x is string;
/** The types of CID this version supports (05 §2), as a query's `accept` names them (08 §7). */
export declare const CID_TYPES: readonly string[];
/** Read an unsigned varint at `at`: the shortest that writes its number, at most 9 bytes (05 §2). */
export declare function readVarint(bytes: Uint8Array, at: number): {
    n: number;
    next: number;
} | undefined;
/**
 * 05 §2: a well-formed CID's codec, hash function and length, or undefined if
 * it isn't one: `b` and base32 of CIDv1, a codec, a hash function and a
 * length of 1 to 64, each the shortest varint, then exactly that many bytes
 * of hash. Later versions may add codecs and functions, so this reads any.
 */
export declare function parseWellFormedCid(x: unknown): {
    codec: number;
    hash: number;
    length: number;
} | undefined;
/** Is this a well-formed CID (05 §2), supported or not? */
export declare function isWellFormedCid(x: unknown): x is string;
/**
 * 05 §2: a well-formed CID's type, as `accept` names it (08
 * §7): its codec's and hash function's multicodec names, `raw/sha2-256`,
 * and `/` and the length after them for a hash shorter than the function
 * gives. Undefined where this implementation doesn't know a name.
 */
export declare function cidType(d: string): string | undefined;
/** A well-formed CID's type for a message: its name if it has one, or its codes. */
export declare function describeCid(d: string): string;
/** Write a SHA-256 hash as the CID of what it hashed. */
export declare function cidFromHash(hash: Uint8Array): string;
/** The CID of some bytes, such as a definition's canonical form. */
export declare function rawCid(bytes: Uint8Array): string;
/** The 36 bytes of a CID, which signatures cover. */
export declare function cidBytes(d: string): Uint8Array;
/** The 32-byte SHA-256 hash in a CID. */
export declare function cidHash(d: string): Uint8Array;
/** D(x; omit...): the CID of an object's canonical form without some members. */
export declare function cidOf(obj: Record<string, unknown>, ...omit: string[]): string;
export declare function utf8(s: string): Uint8Array;
export declare const b64u: {
    encode(bytes: Uint8Array): string;
    /** Strict: no padding, base64url alphabet, canonical trailing bits. */
    decode(s: unknown, what?: string): Uint8Array;
};
/** 05 §5: an unsigned varint (multiformats unsigned-varint, LEB128). */
export declare function varint(n: number): Uint8Array;
/**
 * 02 §5.1: percent-encode a slot for an `ankh:` URI. Every UTF-8 byte except
 * `A–Z a–z 0–9 - . _ ~ :` becomes `%XX` with uppercase hex, so each slot has
 * exactly one encoding.
 */
export declare function encodeSlot(slot: string): string;
/** The slot an encoded slot stands for, or undefined if it isn't in the one canonical encoding. */
export declare function decodeSlot(s: string): string | undefined;
export declare function concat(...parts: Uint8Array[]): Uint8Array;
export declare function isObject(x: unknown): x is Record<string, unknown>;
export declare function expectMembers(obj: Record<string, unknown>, required: string[], optional: string[], what: string): void;
/** Is this a timestamp in the one profile 05 §7 allows? */
export declare function isTimestamp(x: unknown): x is string;
export declare function expectTimestamp(x: unknown, what: string): string;
/** The timestamp for milliseconds since the epoch (years 0000 to 9999). */
export declare function timestamp(ms: number): string;
/** Size of an object's canonical form, as a relay's limits measure it (10 §1.1, §1.2). */
export declare function byteLength(obj: unknown): number;
