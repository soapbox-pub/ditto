import { type Signer as SigningKey } from './algs.ts';
import { type DecapsulationKeys } from './encrypted.ts';
import { type Definition } from './kinds.ts';
import { type AnkhRecord } from './record.ts';
/** 14 §2.1: the longest message every signer and client takes, in bytes. */
export declare const MAX_MESSAGE_BYTES = 262144;
/** 14 §2.1: a request, without the `id` that a transport tells it from others by. */
export interface SignerRequest {
    method: string;
    params: object;
}
/** 14 §2.2: an error, the same over every transport. */
export interface SignerFailure {
    code: string;
    message?: string;
    /** With `key-changed`: the right key. */
    key?: string;
}
export type SignerAnswer = {
    result: unknown;
} | {
    error: SignerFailure;
};
/** Who a request is from, by the transport alone (14 §5.1). */
export interface SignerClient {
    /** The client name, which its identities and permissions are kept under. */
    name: string;
    /** What `derive` keeps its secrets under (14 §3.5). Absent: the origin of the `client.url` it gave. */
    namespace?: string;
}
export interface Permission {
    method: string;
    kind?: string;
    slot?: string;
    body?: Record<string, unknown>;
    info?: string;
}
/** An identity that a signer signs for. */
export interface Held {
    identity: string;
    signer: SigningKey;
    /** The current versions of its key records. */
    keyRecords: AnkhRecord[];
    derivationKey?: Uint8Array;
    secrets?: DecapsulationKeys;
}
/** What the user is asked, beyond `connect`. */
export interface Question {
    client: string;
    method: 'sign' | 'decrypt' | 'derive';
    identity: string;
    /** The names of the kinds signed or decrypted. */
    kinds: string[];
    /** What the kind's `scope` leads to in the record (03 §3.10). */
    scope: Record<string, unknown>;
    /** How many records and addresses it deletes. */
    deletes: number;
    info?: string;
    /** With `sign`: the whole record, but for its signature. */
    record?: AnkhRecord;
}
/** What each client holds, by its name and then by identity: what a signer keeps of them. */
export type Grants = Map<string, Map<string, {
    permissions: Permission[];
    url?: string;
}>>;
/** The user. */
export interface User {
    /** Picks an identity and which permissions to allow, or declines. */
    connect(asked: {
        client: string;
        claims: Record<string, unknown>;
        permissions: Permission[];
    }): Promise<{
        identity: string;
        permissions: Permission[];
    } | undefined>;
    allow(question: Question): Promise<boolean>;
}
/** 14 §4: the permissions among those asked for that count, as they count. */
export declare function readPermissions(asked: unknown[], lookup: (kind: string) => Definition | undefined): Permission[];
export declare class AnkhSigner {
    private readonly clients;
    private readonly identities;
    private readonly user;
    private readonly now;
    /** `clients` is what was kept from before, and is kept up to date. */
    constructor(identities: Held[], user: User, now?: () => number, clients?: Grants);
    /** Answers a request, whoever carried it. */
    answer(client: SignerClient, request: unknown): Promise<SignerAnswer>;
    private run;
    /** 14 §3.1 */
    private connect;
    /** 14 §3.2 */
    private disconnect;
    /** 14 §3.3 */
    private sign;
    /** 14 §3.4 */
    private decrypt;
    /** 14 §3.5 */
    private derive;
    private permissions;
    private ask;
}
