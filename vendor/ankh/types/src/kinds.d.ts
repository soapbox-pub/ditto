import { type Role } from './algs.ts';
export declare const TYPE_NAMES: readonly ['string', 'integer', 'boolean', 'timestamp', 'identity', 'id', 'address', 'cid', 'key', 'url', 'base64url', 'ciphertext', 'encrypted', 'sealed', 'array', 'object', 'map', 'ref', 'union', 'filter'];
export type TypeName = (typeof TYPE_NAMES)[number];
/** A type (03 §5). */
export interface Type {
    type: TypeName;
    min?: number;
    max?: number;
    values?: string[];
    of?: Type;
    fields?: Record<string, Type>;
    required?: string[];
    /** An object's: groups of its fields, of each of which a value has at least one (03 §5.13). */
    requiredAny?: string[][];
    unique?: boolean;
    /** A ref's: the named type. A sealed's: the path to whom it's to (03 §4, §5.20). */
    to?: string;
    /** An encrypted's or sealed's: the path to the encryption key it's sealed to (03 §5.20). */
    key?: string;
    /** A sealed's: the path to the kind of the record in it, if one says (03 §5.20). */
    kind?: string;
    /** An I-Regexp the whole string matches (03 §5.1). */
    pattern?: string;
    /** A union's variants, by name (03 §5.16). */
    variants?: Record<string, Type>;
    /** A slot's: the paths it is the CID of (03 §3.2). */
    from?: string[];
    /** A key's: the roles, in one of which its type must be allowed (03 §5.9, 05 §4). */
    role?: Role[];
    /** A field's of an addressable kind, a string with values: the version whose value is last in them is current (04 §1). One in a kind. */
    ratchet?: boolean;
    /** An id's, address's or identity's, as a field or a field's array's elements: publishing the record deletes what it names, or all of an identity's records, if its author may (03 §6.2, 04 §5). */
    deletes?: true;
    index?: string[];
}
/** A definition (03 §3). */
export interface Definition {
    name: string;
    /** What its records' slots hold. With one, the kind is addressable, and its records can be edited; without, regular (03 §3.2). */
    slot?: Type;
    /** The body's type, an object. */
    body: Type & {
        type: 'object';
        fields: Record<string, Type>;
    };
    types?: Record<string, Type>;
    expires?: 'forbidden' | 'optional' | 'required';
    maxLifetime?: number;
    /** Who may delete its records, as paths to identities: `author`, `slot`, or in a regular kind a body field. The author, if absent; no one, if empty (03 §3.6, 04 §5). */
    deleters?: string[];
    /** What relays do with a record of the kind published to them: `store` it (the default), only `pass` it to live subscribers, or `refuse` it (03 §3.9, 04 §4). */
    publish?: 'store' | 'pass' | 'refuse';
    /**
     * `root` if records of the kind are signed by their author's root; `null` if by
     * nobody, as they're by `did:null:null` (03 §3.11, 02 §6); by one of its
     * signing keys, if absent.
     */
    key?: 'root' | 'null';
    /** Who may read its records, the only ones relays serve them to, as paths to identities. Anyone, if absent (03 §3.7, 08 §12). */
    readers?: string[];
    /** The path to a value that a filter must name to find its records (03 §3.8, 08 §12.1). Anyone who knows it may read them. */
    unlisted?: string;
    /** Paths to the values signers ask about and permissions narrow to: `slot`, or body fields (03 §3.10, 14 §6.1). */
    scope?: string[];
}
/** The modes 03 §7 defines. Definitions may name others, which stores leave out (08 §13). */
export declare const INDEX_MODES: readonly ['exact', 'text', 'autocomplete', 'sort'];
export type IndexMode = (typeof INDEX_MODES)[number];
/** 03 §7.6: the most paths a definition indexes. */
export declare const MAX_INDEX_PATHS = 32;
/** 03 §7.6: the most values a record indexes `exact` or `autocomplete`. */
export declare const MAX_INDEXED_VALUES = 256;
/** 02 §3: member names in a body. */
export declare const FIELD_NAME: RegExp;
/**
 * The schema of definitions (03 §8.2): what every definition holds, in the
 * language definitions describe records in, so that a definition is checked
 * the way a body is.
 */
export declare const DEFINITION_SCHEMA: Pick<Definition, 'body'> & {
    types: Record<string, Type>;
};
/** 01 §4: key records. */
export declare const SIGNING_KEY_DEFINITION: Definition;
/** 04 §5: the kind made only to delete. Others may too, by a field with `deletes`. */
export declare const DELETION_DEFINITION: Definition;
/** 04 §5.1: deletes everything its author may, everywhere. The root signs it, so a stolen signing key can't. */
export declare const ERASURE_DEFINITION: Definition;
/** 09 §1: authentication, to relays (09 §7) and any other service. */
export declare const AUTH_DEFINITION: Definition;
/** kinds/media.md: the most bytes of a picture in a feed, and of one always shown small. */
export declare const MAX_IMAGE_BYTES = 524288;
export declare const MAX_AVATAR_BYTES = 131072;
/** kinds/media.md: the most bytes of a file of captions. */
export declare const MAX_CAPTIONS_BYTES = 524288;
/** kinds/media.md: the media type of a file of any type. */
export declare const FILE_TYPE_PATTERN = "[a-z0-9!#$&^_.+\\-]+/[a-z0-9!#$&^_.+\\-]+";
/**
 * 13 §1: an identity's homes: the relays that each hold all the records it publishes and take what's meant for it, and
 * those that hold its files (11), if they aren't the same ones. Relays keep it with its author's key records.
 */
export declare const HOMES_DEFINITION: Definition;
/**
 * 06 §1: encryption keys, one record each, at the CID that what's sealed to
 * them names. People encrypt to the one published last, so none is deleted or
 * expires, which would make an older one the last.
 */
export declare const ENCRYPTION_KEY_DEFINITION: Definition;
/** kinds/connection-message.md: a connection's messages, such as those between a client and a remote signer. `key` is the encryption key each side's first is sealed to (06 §2). */
export declare const CONNECTION_MESSAGE_DEFINITION: Definition;
/**
 * kinds/wrap.md: a wrap, one record sealed to one reader, by nobody, so that relays
 * see whom it's for and the record's kind, but not who sent it. `key` is the
 * encryption key it's sealed to (06 §2).
 */
export declare const WRAP_DEFINITION: Definition;
/**
 * kinds/profile.md: profiles. Feeds load one for every author, so a bio mentions few.
 */
export declare const PROFILE_DEFINITION: Definition;
/** kinds/mute.md: a person or a thread its author wants to see no more of. Its slot is random, as deletions show it. */
export declare const MUTE_DEFINITION: Definition;
/** kinds/report.md: asks those it's to, whom alone relays serve it to besides its author, to look at something. Its slot is random, as deletions show it. */
export declare const REPORT_DEFINITION: Definition;
/** kinds/post.md: a short post, which starts a thread and answers nothing. */
export declare const POST_DEFINITION: Definition;
/**
 * kinds/comment.md: a comment on a record of any kind, or on something outside Ankh:
 * what it answers in `parent`, and every URI above it, the first of its
 * thread first and `parent` last, in `ancestors`; and how deep it is, 1 for
 * one that answers the first, in `depth`.
 */
export declare const COMMENT_DEFINITION: Definition;
/**
 * kinds/reaction.md: an author's reactions to one thing, a record, a person or anything
 * else with a URI: each an emoji, or the `cid` of a custom one in `emojis`.
 */
export declare const REACTION_DEFINITION: Definition;
/** kinds/repost.md: a repost of one thing, of whatever a reaction may be to. */
export declare const REPOST_DEFINITION: Definition;
/** kinds/follow.md: that its author follows something with a URI. */
export declare const FOLLOW_DEFINITION: Definition;
/**
 * kinds/room.md: a room, a conversation of up to 64 people: who is in it, and
 * the secret that opens it. It goes to each of them in a wrap, never published
 * by itself. Its slot is made from who is in it, so the same people's rooms have
 * the same one, whoever made them.
 */
export declare const ROOM_DEFINITION: Definition;
/**
 * kinds/room-record.md: what relays see of anything said in a room: a record
 * by nobody, found only by who knows its room's locator, holding a signed one.
 */
export declare const ROOM_RECORD_DEFINITION: Definition;
/** kinds/connection-request.md: what an app that shows a pairing URI asks for, encrypted under the URI's secret, and found only by who has it. */
export declare const CONNECTION_REQUEST_DEFINITION: Definition;
/** kinds/message.md: a message in a room. A later version is an edit, and one whose `state` is `deleted` is the last. */
export declare const MESSAGE_DEFINITION: Definition;
/** 03 §2: a kind's id, the CID of its definition. */
export declare function kindOf(definition: Definition): string;
/** The protocol's own kinds (03 §9). */
export declare const SIGNING_KEY_KIND: string;
export declare const ENCRYPTION_KEY_KIND: string;
export declare const DELETION_KIND: string;
export declare const ERASURE_KIND: string;
export declare const AUTH_KIND: string;
export declare const HOMES_KIND: string;
/** The standard kinds, which nothing in the protocol depends on (kinds/README.md). */
export declare const PROFILE_KIND: string;
export declare const FOLLOW_KIND: string;
export declare const MUTE_KIND: string;
export declare const REPORT_KIND: string;
export declare const POST_KIND: string;
export declare const COMMENT_KIND: string;
export declare const REACTION_KIND: string;
export declare const REPOST_KIND: string;
export declare const WRAP_KIND: string;
export declare const ROOM_KIND: string;
export declare const ROOM_RECORD_KIND: string;
export declare const MESSAGE_KIND: string;
export declare const CONNECTION_MESSAGE_KIND: string;
export declare const CONNECTION_REQUEST_KIND: string;
/** The protocol's own kinds by name, which every relay ships with (03 §9, 07 §4). */
export declare const PROTOCOL_DEFINITIONS: Readonly<Record<string, Definition>>;
/** The standard kinds by name, in the order of the groups that kinds/README.md has. */
export declare const STANDARD_DEFINITIONS: Readonly<Record<string, Definition>>;
/** Every kind this repository defines, by name. */
export declare const ALL_DEFINITIONS: Readonly<Record<string, Definition>>;
/** Finds a kind's definition, or undefined when the verifier has none (02 §8). */
export type KindLookup = (kind: string) => Definition | undefined;
/** A lookup for every kind this repository defines (kinds/README.md) and any others given. The definitions given must be valid. */
export declare function kinds(...definitions: Definition[]): KindLookup;
/** Can records of this kind delete others, by a field with `deletes` (03 §6.2, 04 §5)? */
export declare function canDelete(d: Definition): boolean;
/** Are records of this kind signed by their author's root (03 §3.11)? */
export declare function isRootSigned(d: Definition | undefined): boolean;
/** Who may delete records of this kind, as its `deleters` names them: the author, unless it says otherwise (03 §3.6, 04 §5). */
export declare function deletersOf(d: Definition): readonly string[];
/** What a record holds at a path as definitions write them (03 §4): a member, or `body.` and a field. Undefined if it has none. */
export declare function valueAt(path: string, e: {
    body: Record<string, unknown>;
}): unknown;
/** The identities a record holds at `paths` (03 §4), as `readers` and `deleters` name them. Assumes the record follows its kind. */
export declare function identitiesAt(paths: readonly string[], e: {
    author: string;
    slot?: string;
    body: Record<string, unknown>;
}): string[];
/** What relays do with a record of this kind published to them (03 §3.9, 04 §4). */
export declare function publishOf(d: Definition): 'store' | 'pass' | 'refuse';
/** 06 §2.1: are its records what sealed fields hold? They say who may read them, and relays refuse them bare. */
export declare function isSealable(d: Definition): boolean;
/** Every kind this repository defines, alone. */
export declare const standardKinds: KindLookup;
/**
 * 03 §5.10: a URL in its one form, as the WHATWG URL Standard serializes it, or
 * undefined if it isn't an absolute one.
 */
export declare function urlForm(x: string): string | undefined;
/** 03 §5.10: an absolute URL, in its one form. */
export declare function isUrl(x: unknown): x is string;
/** 06 §2: the fewest bytes of something sealed: its type, an ML-KEM-1024 ciphertext, a tag, and one byte. */
export declare const MIN_SEALED: number;
/** Check a value against a type, all the way down (03 §8.1). Throws `invalid:` naming the path. */
export declare function checkValue(t: Type, v: unknown, path: string, types?: Record<string, Type>): void;
/**
 * 03 §7: the part of a valid body that its kind's types name, on paths
 * indexes reach: what relays index, and what conditions on body paths see.
 * Members a definition doesn't name are left out, and so is what's in a
 * variant the kind doesn't name, a `ref` or a `map`, but for a
 * union's `variant`, which is indexed whichever it names.
 */
export declare function indexedBody(body: unknown, d: Definition): Record<string, unknown>;
/** Body paths, without `body.`, to the modes a kind indexes them in. */
export type IndexMap = ReadonlyMap<string, readonly string[]>;
/**
 * Check a definition (03 §8.2): that it follows the schema of definitions, and
 * the rules beyond it. Returns the paths it indexes, with their modes.
 * Throws `invalid:` saying why not.
 */
export declare function checkDefinition(x: unknown): IndexMap;
/**
 * 03 §3.2: the slot a kind whose slot has `from` gives a record: D of the
 * record with only what is at the paths `from` names, and a `body` only if
 * any of that is in it. Undefined if the slot has no `from`.
 */
export declare function slotFrom(d: Definition, e: {
    author: string;
    body: Record<string, unknown>;
}): string | undefined;
/** What a record names in a field with `deletes` (03 §6.2). */
export interface Named {
    value: string;
    type: 'id' | 'address' | 'identity';
}
/** 03 §6.2: what a valid body names in fields with `deletes`, as a field or a field's array's elements. */
export declare function namedToDelete(d: Definition, body: Record<string, unknown>): Named[];
/**
 * 04 §1: how far along its kind's ratchet a body is: 0 without one, or
 * without the field, and otherwise the place of its value in `values`, from 1.
 */
export declare function stepOf(d: Definition, body: Record<string, unknown>): number;
/** Is this a valid definition (03 §8.2)? */
export declare function isDefinition(x: unknown): x is Definition;
/**
 * The bytes of a definition as relays serve it at `/files/<kind>` (07 §4.1): its
 * canonical form in UTF-8, the bytes its kind is the CID of (03 §2).
 */
export declare function definitionBytes(definition: Definition): Uint8Array;
/**
 * 07 §4: the definition some bytes hold, given as those of a kind: they hash
 * to it, they are a valid definition, and they are its canonical form.
 * Throws `invalid:` saying why not, and `unsupported:` for a CID of a codec
 * or hash function this version doesn't support.
 */
export declare function definitionFromBytes(kind: string, bytes: Uint8Array): Definition;
/** The body paths a valid definition indexes, without `body.`, each with its modes (03 §7). */
export declare function indexOf(definition: Definition): IndexMap;
/** The paths a definition indexes `text`, whose words `$text` searches together (08 §3). */
export declare function textPaths(definition: Definition): string[];
/**
 * What a store that indexes only `supported` modes leaves out of a kind's
 * indexes (08 §13), as paths, with `body.`, and modes; undefined if nothing.
 */
export declare function unindexedOf(definition: Definition, supported?: readonly string[]): Record<string, string[]> | undefined;
