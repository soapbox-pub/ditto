// 01 §11: a signing key as text, `ankh-key:`, to log in to an app with, and the
// encryption keys that may come with it. The seed, `ankh-secret:`, is in seed.ts.

import { isRelayUrl, linkQuery, relaysIn } from './address.ts';
import { formatPrivateKey, isUnknownKey, kemKeyPair, keySlot, parsePrivateKey, signer } from './algs.ts';
import { currentOf } from './backend.ts';
import { fail, isWellFormedCid } from './codec.ts';
import { keyRecordIsValid } from './keys.ts';
import { SIGNING_KEY_DEFINITION } from './kinds.ts';
import { issuedKey, type AnkhRecord } from './record.ts';

const SCHEME = 'ankh-key:';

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
export function formatAnkhKey({ name, signing, encryption = [], relays = [] }: Pick<AnkhKey, 'name' | 'signing'> & Partial<AnkhKey>): string {
  if (!isWellFormedCid(name)) fail('invalid', 'key: its name must be a CID');
  for (const r of relays) if (!isRelayUrl(r)) fail('invalid', `key: ${r} is no relay's URL`);
  return SCHEME + name + linkQuery([
    ['secret', formatPrivateKey('falcon512', signing)],
    ...encryption.map((seed) => ['secret', formatPrivateKey('mlkem1024', seed)] as const),
    ...relays.map((r) => ['relay', r] as const),
  ]);
}

/** 01 §11: what an `ankh-key:` has, as someone types or pastes it. No error has any of it in its message. */
export function parseAnkhKey(typed: string): AnkhKey {
  const text = typed.replace(/\s+/g, '');
  if (!text.startsWith(SCHEME)) fail('invalid', 'key: must start with ankh-key:');
  const [name, query = ''] = text.slice(SCHEME.length).split('#', 1)[0]!.split(/\?(.*)/s, 2) as [string, string?];
  if (!isWellFormedCid(name)) fail('invalid', 'key: ankh-key: must be followed by the key\'s name, a CID');
  const parameters = new URLSearchParams(query);
  const signing: Uint8Array[] = [];
  const encryption = new Map<string, Uint8Array>();
  for (const secret of parameters.getAll('secret')) {
    if (isUnknownKey(secret)) continue;
    const { alg, privateKey } = parsePrivateKey(secret);
    if (alg === 'falcon512') signing.push(privateKey);
    else encryption.set(secret, privateKey);
  }
  if (signing.length !== 1) fail('invalid', `key: must have one signing key in secret, and has ${signing.length || 'none'}`);
  return { name, signing: signing[0]!, encryption: [...encryption.values()], relays: relaysIn(parameters) };
}

/** Whose an `ankh-key:` is, once its key record is there. */
export interface OpenedKey {
  identity: string;
  /** The current one of those given. It says whether the key is revoked, and until when it signs (01 §6). */
  keyRecord: AnkhRecord;
  /** Its encryption keys, by name. Only those that the identity has a record for are its own (01 §11). */
  encryption: { name: string; publicKey: string; seed: Uint8Array }[];
}

/** 01 §11: finds the key record of an `ankh-key:` among those given, and checks that it issues this very key. */
export function openAnkhKey({ name, signing, encryption }: AnkhKey, records: unknown[]): OpenedKey {
  const keyRecord = currentOf(records.filter((x): x is AnkhRecord => keyRecordIsValid(x) && x.slot === name), SIGNING_KEY_DEFINITION);
  if (keyRecord === undefined) fail('key-missing', 'key: its key record isn\'t there');
  let publicKey: string | undefined;
  try {
    publicKey = signer('falcon512', signing).key;
  } catch {} // Bytes that are no key.
  if (publicKey !== issuedKey(keyRecord)) fail('invalid', 'key: its secret isn\'t of the key that its name is of');
  const identity = keyRecord.author;
  return {
    identity,
    keyRecord,
    encryption: encryption.map((seed) => {
      const { key } = kemKeyPair(seed);
      return { name: keySlot(identity, key), publicKey: key, seed };
    }),
  };
}
