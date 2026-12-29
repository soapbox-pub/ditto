import { type ConnectionState, type ConnectionRecordOf, type ConnectionSeeds } from './connections.ts';
import { type AnkhRecord } from './record.ts';
import type { AnkhSigner } from './signer.ts';
import { type CallSigner } from './transports.ts';
export interface ConnectionOptions {
    /** Keeps what `state` has become. Called each time it changes. */
    save?: (state: ConnectionState) => void | Promise<void>;
    now?: () => number;
    fetch?: typeof fetch;
    /** Makes a connection's records. They're asked for together, so one that has threads can make each on its own. */
    createRecord?: (of: ConnectionRecordOf) => AnkhRecord | Promise<AnkhRecord>;
    /** What a connection's keys are made from, instead of new seeds. For tests. */
    createSeeds?: () => ConnectionSeeds;
}
/** What `connect` gave over a connection (14 §3.1). */
export interface Connected {
    identity: string;
    keyRecord: AnkhRecord;
    methods: string[];
}
/** The client's side of a remote signer. Its streams are open only while it waits for an answer. */
export declare class RemoteSigner {
    private readonly line;
    private readonly waiting;
    private listening;
    /** A connection that was paired before, from what `save` kept. */
    constructor(state: ConnectionState, o?: ConnectionOptions);
    get state(): ConnectionState;
    /** Makes an `ankh+signer:` URI for a signer to take. `connected` settles once one has, or with `unavailable` when the URI expires. */
    static invite(relays: string[], params: Record<string, unknown>, o?: ConnectionOptions): Promise<{
        uri: string;
        expires: string;
        remote: RemoteSigner;
        connected: Promise<Connected>;
    }>;
    /** Asks the signer something, as every transport does. */
    readonly signer: CallSigner;
    private ask;
    private wait;
    private settle;
    private stop;
    /** Stops waiting. What was asked fails with `unavailable`. */
    close(): void;
    /** Ends the connection, for good. */
    end(): Promise<void>;
}
/** A connection as the signer keeps it, with what it answered. */
export interface HostState extends ConnectionState {
    /** The ids of the requests answered, and when each may be forgotten, as relays give them again. */
    answered?: Record<string, string>;
}
/** The signer's side of a connection to one client. */
export declare class SignerHost {
    private readonly line;
    private readonly signer;
    private readonly stopped;
    /** What the signer knows the client by (14 §5.1). */
    readonly name: string;
    constructor(state: HostState, signer: AnkhSigner, o?: ConnectionOptions);
    /** The client name of a connection: this side's connection identity, which no other connection has. */
    static nameOf(state: ConnectionState): string;
    get state(): HostState;
    /** Takes a client's `ankh+signer:` URI: asks the user what it asks for, and answers. Undefined if they declined. */
    static accept(uri: string, signer: AnkhSigner, o?: ConnectionOptions): Promise<SignerHost | undefined>;
    /** Answers what the client asks, from now until `stop`. */
    start(): void;
    private readonly answering;
    private answer;
    stop(): void;
    /** Ends the connection, for good. */
    end(): Promise<void>;
}
