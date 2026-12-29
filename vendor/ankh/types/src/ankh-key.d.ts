import { type AnkhRecord } from './record.ts';
/** What an `ankh-key:` has. */
export interface AnkhKey {
    /** The signing key's name (01 §4), which is where its key record is. */
    name: string;
    /** The Falcon-512 private key. */
    signing: Uint8Array;
    /** Seeds of ML-KEM-1024 keys, d ‖ z. */
    encryption: Uint8Array[];
    /** Relays that have the key record. */
    relays: string[];
}
/** 01 §11: a signing key as text. */
export declare function formatAnkhKey({ name, signing, encryption, relays }: Pick<AnkhKey, 'name' | 'signing'> & Partial<AnkhKey>): string;
/** 01 §11: what an `ankh-key:` has, as someone types or pastes it. No error has any of it in its message. */
export declare function parseAnkhKey(typed: string): AnkhKey;
/** Whose an `ankh-key:` is, once its key record is there. */
export interface OpenedKey {
    identity: string;
    /** The current one of those given. It says whether the key is revoked, and until when it signs (01 §6). */
    keyRecord: AnkhRecord;
    /** Its encryption keys, by name. Only those that the identity has a record for are its own (01 §11). */
    encryption: {
        name: string;
        publicKey: string;
        seed: Uint8Array;
    }[];
}
/** 01 §11: finds the key record of an `ankh-key:` among those given, and checks that it issues this very key. */
export declare function openAnkhKey({ name, signing, encryption }: AnkhKey, records: unknown[]): OpenedKey;
