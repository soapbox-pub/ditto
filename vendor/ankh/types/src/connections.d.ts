import { type KemKeyPair, type RootSigner, type Signer } from './algs.ts';
import { type AnkhRecord } from './record.ts';
/** 14 §2.1: the longest message over a connection, in bytes. */
export declare const MAX_CONNECTION_MESSAGE_BYTES = 32768;
/** kinds/connection-message.md: how long a message lasts, in milliseconds. */
export declare const CONNECTION_MESSAGE_MS: number;
/** 14 §2.1: a request, as signers' and connections' messages have it. */
export interface ConnectionRequest {
    id: string;
    method: string;
    params: Record<string, unknown>;
}
/** kinds/connection-request.md: where the request of the pairing URI with this secret is. */
export declare function connectionRequestLocator(secret: string): string;
/** kinds/connection-request.md: a client's opening request, for whoever has its pairing URI. `salt` is for test vectors only. */
export declare function createConnectionRequest(request: ConnectionRequest, o: {
    author: string;
    signer: Signer;
    secret: string;
    published: string;
    expires: string;
    salt?: Uint8Array;
}): AnkhRecord;
/**
 * kinds/connection-request.md: the request in a record found by a pairing URI,
 * whose identity and secret these are. The record is validated as any other
 * (02 §8), and its `expires` checked, by whoever calls this.
 */
export declare function openConnectionRequest(e: AnkhRecord, identity: string, secret: string): ConnectionRequest;
/** A pairing URI's parts. */
export interface Pairing {
    /** What the client that shows it needs a service of. */
    protocol: string;
    /** The client's connection identity. */
    identity: string;
    relays: string[];
    secret: string;
}
export declare function formatPairing({ protocol, identity, relays, secret }: Pairing): string;
/** The parts of a pairing URI. Throws `invalid:` for anything else. */
export declare function parsePairing(uri: string): Pairing;
/** A pairing URI's secret. */
export declare const createPairingSecret: () => string;
/** One side's identity for one connection, as it's kept: the seeds of its root and encryption key and its private signing key, in base64url, and the records it publishes. */
export interface ConnectionIdentity {
    root: string;
    signing: string;
    encryption: string;
    keyRecord: AnkhRecord;
    encryptionKeyRecord: AnkhRecord;
}
/** A connection's keys. */
export interface ConnectionKeys {
    identity: string;
    root: RootSigner;
    signer: Signer;
    kem: KemKeyPair;
}
export declare function connectionKeys(c: ConnectionSeeds): ConnectionKeys;
/** A record of an encryption key (06 §1), signed by the root. */
export declare function createEncryptionKeyRecord(root: RootSigner, key: string, updated: string): AnkhRecord;
/** The seeds of a connection, which its records are made from. */
export type ConnectionSeeds = Pick<ConnectionIdentity, 'root' | 'signing' | 'encryption'>;
export declare const createConnectionSeeds: () => ConnectionSeeds;
/** One of the records that a connection publishes. */
export interface ConnectionRecordOf {
    seeds: ConnectionSeeds;
    which: 'keyRecord' | 'encryptionKeyRecord';
    updated: string;
}
/** Makes one of a connection's records. It takes a second or more, as its root signs. */
export declare function createConnectionRecord({ seeds, which, updated }: ConnectionRecordOf): AnkhRecord;
/** A new identity, for one connection alone. It takes seconds, as its root signs twice. */
export declare function createConnectionIdentity(now: number): ConnectionIdentity;
/** A connection as one side keeps it, as JSON. */
export interface ConnectionState {
    role: 'client' | 'service';
    me: ConnectionIdentity;
    relays: string[];
    /** The other side's connection identity, once it's known. */
    them?: string;
    /** The other side's encryption key, once it's fetched. */
    theirKey?: string;
    /** This side's last sealed message: its shared secret, when it expires, and whether the other side has been heard from since. */
    sent?: {
        ss: string;
        expires: string;
        heard?: true;
    };
    /** The other side's last sealed message: its shared secret, and when it was made. */
    received?: {
        ss: string;
        at: string;
    };
}
/** Encrypts and decrypts one side of a connection, and keeps `state` up to date. */
export declare class Connection {
    readonly state: ConnectionState;
    readonly keys: ConnectionKeys;
    /** Boxes that came before the sealed message they need. */
    private held;
    constructor(state: ConnectionState, keys?: ConnectionKeys);
    /** Each side's half of the session key. */
    private half;
    /** The record that carries a message. It's sealed if it's this side's first, or if the last sealed one expired unanswered. `random` and `salt` are for test vectors only. */
    send(message: unknown, now: number, o?: {
        random?: Uint8Array;
        salt?: Uint8Array;
    }): AnkhRecord;
    /**
     * The messages that a record brings: none if it isn't for this side or
     * won't open, and more than one if others waited for it. The record is
     * validated as any other (02 §8), and its `expires` checked, by whoever
     * calls this. Until `them` is known, a sealed message may be from anyone:
     * `accept` says whether it's from the other side, which it then is.
     */
    receive(e: AnkhRecord, accept?: (message: unknown) => boolean): unknown[];
    private unboxed;
}
