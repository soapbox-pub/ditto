import type { Filter } from '@ankh-protocol/ankh/query';
import type { AnkhRecord, Body } from '@ankh-protocol/ankh/record';
import type { ConnectionState } from '@ankh-protocol/ankh/connections';
import type { SignerRequest } from '@ankh-protocol/ankh/signer';
import type { NostrEvent } from '@nostrify/nostrify';

/** An Ankh query, as relays take it (spec 08). */
export interface AnkhQuery {
  where: Filter;
  limit?: number;
  sort?: Record<string, 1 | -1>;
  include?: { where: Filter }[];
  distinct?: 'author';
}

/** An account whose signing key is on this device. */
export interface LocalAccount {
  via: 'here';
  identity: string;
  /** `ankh-secret:…`, which every key of the account is made from. */
  secret: string;
  /** This device's own Falcon-512 signing key, base64url. */
  signing: string;
  /** The record that issues the signing key, signed by the root. */
  keyRecord: AnkhRecord;
  /** Whether the user has said that they saved the secret. */
  saved: boolean;
}

/**
 * An account that was logged in to with an `ankh-key:`, a signing key that was
 * made for this app. It can end or be revoked, and maybe signs only some
 * things. The account's secret is elsewhere.
 */
export interface KeyAccount {
  via: 'key';
  identity: string;
  /** The Falcon-512 signing key, base64url. */
  signing: string;
  keyRecord: AnkhRecord;
}

/** An account that a signer on another device signs for. */
export interface RemoteAccount {
  via: 'remote';
  identity: string;
  keyRecord: AnkhRecord;
  /** The encrypted connection to the signer. */
  connection: ConnectionState;
}

/** An account that the signer at `window.ankh` signs for, mostly a browser extension. */
export interface ExtensionAccount {
  via: 'extension';
  identity: string;
  keyRecord: AnkhRecord;
}

export type AnkhAccount = LocalAccount | KeyAccount | RemoteAccount | ExtensionAccount;

/** What several relays found, checked and merged. */
export interface AnkhPage {
  records: AnkhRecord[];
  /** What the query's `include` found. */
  included: AnkhRecord[];
  /** Where the next page starts, as a `published` time. Absent at the end. */
  cursor?: string;
}

/** What to publish. The engine adds the author, times, key, work and signature. */
export interface AnkhDraft {
  kind: string;
  /** Of an addressable record. */
  slot?: string;
  /** When it was first published, if that isn't now: of an edit, or of a copy. */
  published?: string;
  /** What it's a copy of, by its URI, such as a post on Nostr (spec 02 §2.10). */
  source?: string;
  /** How long it's there for, in milliseconds, if not for good. */
  lasts?: number;
  body: Body;
}

export interface PublishOptions {
  /** The id of the version it replaces, or `null` if there should be none. */
  replaces?: string | null;
  /** Identities whose homes should get it too. */
  tell?: string[];
  /** Only the author's homes get it, as nobody else should know. */
  homesOnly?: boolean;
}

/** The relays that hold everything someone publishes, the one to try first first (spec 13). */
export interface Homes {
  relays: string[];
  /** Those among one's own that store files and no records, which come last. */
  files?: string[];
}

/** A device or an app that can sign for an account, by its signing key. */
export interface Device {
  /** The name of its key, which is all that a key record says of whose it is. */
  slot: string;
  added: string;
  /** When it last published something that anyone may read. */
  used?: string;
  /** Whether it may sign only some things. */
  limited: boolean;
}

/** A Nostr account that its key says is an identity's (see `lib/nostrProof.ts`). */
export interface NostrLink {
  identity: string;
  /** Hex, as Nostr has it. */
  pubkey: string;
  record: AnkhRecord;
}

/** Bytes a record names. */
export interface FileRef {
  url: string;
  cid: string;
  size: number;
  type: string;
  secret?: string;
}

/** What a page may ask of the worker. Every relay list is in order of preference. */
export interface AnkhOps {
  /** Tells the worker which accounts it can sign with. */
  hold(accounts: AnkhAccount[]): void;

  /** Makes an account and introduces it to `relays`, which become its homes. After a try that failed, it goes on with the same account. */
  create(relays: string[]): LocalAccount;
  /** An account from its secret, with a signing key of this device's own. */
  restore(secret: string, relays: string[]): LocalAccount;
  /** An account by a signing key of its own, an `ankh-key:`. Refuses one that can sign no more. */
  openKey(text: string, relays: string[]): KeyAccount;
  /** Makes a link for a signer on another device to take. */
  invite(relays: string[], client: { name: string; url: string }): { uri: string; expires: string };
  /** Settles once a signer has taken the link. */
  invited(): RemoteAccount;
  uninvite(): void;
  /** An account from what the signer at `window.ankh` answered to `connect`. */
  connected(answer: unknown): ExtensionAccount;
  /** Lets a remote signer know that its account was logged out here. */
  disconnect(account: RemoteAccount): void;

  /** A key record of an account's own, in place of one that isn't of the kind that relays take now. Relays get it once they miss it. */
  renew(account: LocalAccount): LocalAccount;

  /** Has this device's key sign for longer. Refuses if another device ended it. */
  extend(account: LocalAccount, relays: string[]): LocalAccount;
  /** The devices that can sign for an account now. */
  devices(identity: string, relays: string[]): Device[];
  /** Has a device sign no more. If it was `lost`, relays take nothing else from it, whatever its date. Gives the relays that didn't hear of it. */
  removeDevice(identity: string, slot: string, lost: boolean, relays: string[]): string[];
  /** Deletes all that an account published, and ends its keys. If some relays didn't take that, gives them, and the keys stay for another try, which may go `without` them. */
  erase(identity: string, relays: string[], without?: string[]): string[];

  /** Asks every relay, and gives what they have between them. With `as`, authenticated. */
  query(query: AnkhQuery, relays: string[], as?: string): AnkhPage;
  /**
   * How many records match `where` with each of the values that it has `$in`
   * at the path `by`: for each, the largest count that any relay gives.
   */
  counts(where: Filter, by: string, relays: string[]): number[];
  /** The Nostr account of each identity that has one, if its key's signature holds. */
  nostrLinks(identities: string[], relays: string[]): NostrLink[];
  /** The same the other way round: the identities that Nostr accounts, in hex, are linked to. */
  ankhLinks(pubkeys: string[], relays: string[]): NostrLink[];
  /** Links a Nostr account to one's own, by the event that it signed for that (`linkTemplate`). */
  linkNostr(author: string, event: NostrEvent, relays: string[]): AnkhRecord;
  /** The secret key, in hex, of the Nostr account that's made from an account's own secret (spec 14 §6.3). */
  nostrKey(identity: string): string;

  homes(identity: string, relays: string[]): Homes | undefined;
  /** The identities of those who run the relays, as far as they say. */
  operators(relays: string[]): string[];
  /** Where to upload to: those of an account's homes that store files, or else of `relays` (spec 11 §9). */
  fileServers(identity: string, relays: string[]): string[];

  publish(author: string, draft: AnkhDraft, relays: string[], options?: PublishOptions): AnkhRecord;
  /** Uploads a file to the first relay that takes it, then to the rest. */
  upload(author: string, bytes: Uint8Array, type: string, servers: string[]): FileRef;
  /** A file's bytes, if they are what the record says. `fallback` are its author's homes. */
  file(file: FileRef, fallback?: string[]): Blob;
}

/** The ops, as seen from the page: each one a round trip. */
export type AnkhEngine = {
  [K in keyof AnkhOps]: (...args: Parameters<AnkhOps[K]>) => Promise<ReturnType<AnkhOps[K]>>;
} & {
  /** Follows a query on every relay, for records from now on. Returns what stops it. */
  follow(where: Filter, relays: string[], take: (record: AnkhRecord) => void, as?: string): () => void;
  /** Hears when a remote signer's connection has moved on, so that it can be kept. */
  onConnection(take: (identity: string, connection: ConnectionState) => void): () => void;
  /** Hears when a signer elsewhere signs with another key, or a renewed one, so that its record can be kept. */
  onKeyRecord(take: (identity: string, keyRecord: AnkhRecord) => void): () => void;
};

/** An error's `code` survives the trip between threads. */
export interface EngineFailure {
  code: string;
  message: string;
  /** A page to finish first, if a relay asks for that. */
  page?: string;
}

/** What the signer at `window.ankh` said. */
export type ExtensionAnswer = { result: unknown } | { error: EngineFailure };

export type ToWorker =
  | { id: number; op: keyof AnkhOps; args: unknown[] }
  | { id: number; follow: { where: Filter; relays: string[]; as?: string } }
  | { unfollow: number }
  | { answered: number; answer: ExtensionAnswer };

export type FromWorker =
  | { id: number; result: unknown }
  | { id: number; error: EngineFailure }
  | { id: number; record: AnkhRecord }
  | { connection: ConnectionState; identity: string }
  | { keyRecord: AnkhRecord; identity: string }
  /** For the signer at `window.ankh`, which only the page can reach. */
  | { ask: number; request: SignerRequest };
