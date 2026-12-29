/** 02 §2.5: a slot is at most 512 bytes in UTF-8, so its address fits a `url` of 2,048 characters, at three for each byte (02 §5.1). */
export declare const MAX_SLOT_BYTES = 512;
/** The parts of an address (04 §1). */
export interface Address {
    author: string;
    kind: string;
    slot: string;
}
/** 02 §5.1: an address as one string, with its slot percent-encoded: `ankh:<author>/<kind>/<slot>`. */
export declare function formatAddress(author: string, kind: string, slot: string): string;
/**
 * 02 §5.1: the parts of an address in its one canonical form: an identity, a
 * kind (a CID, 03 §2) and a slot. Undefined if it isn't one. The identity and
 * kind need only be well-formed, whether or not this version supports them, so
 * that an address of a later version's identity or kind is still one.
 */
export declare function parseAddress(s: unknown): Address | undefined;
/** The parts of a regular record's URI (02 §5.1). */
export interface RecordUri {
    author: string;
    id: string;
}
/** 02 §5.1: a regular record's URI, `ankh:<author>/<id>`. */
export declare function formatRecordUri(author: string, id: string): string;
/**
 * 02 §5.1: the parts of a regular record's URI in its one form: an identity and
 * an id, both well-formed. Undefined if it isn't one.
 */
export declare function parseRecordUri(s: unknown): RecordUri | undefined;
/** Is this a well-formed address in its one form (02 §5.1)? */
export declare function isAddress(x: unknown): x is string;
/** 02 §5.3: how many of a link's relays count. */
export declare const MAX_LINK_RELAYS = 4;
/** A link's parts (02 §5.3): what it leads to, relays to find it on, and its other parameters, the first of each name. */
export interface Link {
    uri: string;
    relays: string[];
    parameters: Record<string, string>;
}
/** Is a URL on this machine, so that it means nothing to anyone elsewhere? */
export declare const isLoopback: (url: string) => boolean;
/** 07 §1.1: a relay's URL, an origin and `/`: of `https`, or `http` on loopback or at a `.onion` address. */
export declare function isRelayUrl(x: unknown): x is string;
/** 07 §1.2: what's at a path after a relay's origin. After the `path` in its information document, that's its base URL. */
export declare const atRelay: (relay: string, path: string) => string;
/** A relay's URL in its one form (07 §1.1), from what someone typed, which may be a host alone. Throws if it can't be one. */
export declare function relayUrlFrom(typed: string): string;
/** 02 §5.3: parameters, as a link has them after what it leads to. */
export declare const linkQuery: (parameters: readonly (readonly [string, string])[]) => string;
/** 02 §5.3: the relays among a link's parameters that count. */
export declare function relaysIn(parameters: URLSearchParams): string[];
/** 02 §5.3: a link to a record or an address by its URI, or to a person by their DID. */
export declare function formatLink(to: string, relays?: readonly string[], parameters?: Readonly<Record<string, string>>): string;
/** 02 §5.3: the parts of a link, a person's `uri` being their DID. Undefined if it leads to nothing with a URI. */
export declare function parseLink(s: unknown): Link | undefined;
