// kinds/room.md: rooms, conversations of up to 64 people. A signed `room`
// record goes to each of them in a wrap, once, with a secret. From then on
// what they say goes to the room's relays in records by nobody
// (kinds/room-record.md), encrypted under a key made from it, at a locator
// made from it that only they can name.

import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { currentOf } from './backend.ts';
import { b64u, canonical, fail, utf8 } from './codec.ts';
import { publishOf, ROOM_DEFINITION, ROOM_KIND, ROOM_RECORD_KIND, type KindLookup } from './kinds.ts';
import { checkRecord, createNobodyRecord, KindMissing, timeOf, type AnkhRecord } from './record.ts';
import { box, padded, unbox, unpadded } from './sealed.ts';

/** kinds/room.md: a new secret, for a new room or in place of one that leaked. */
export function createRoomSecret(): string {
  return b64u.encode(randomBytes(32));
}

/** What a room's locator and key are made from. */
type Secret = Pick<AnkhRecord, 'slot' | 'body'>;

const derived = ({ slot, body }: Secret, what: 'locator' | 'key') => hkdf(sha256, b64u.decode(body.secret, 'body.secret'), utf8(slot!), utf8(`ankh/v1/room/${what}`), 32);

/** kinds/room.md: where relays keep what is said in a room. */
export function roomLocator(room: Secret): string {
  return b64u.encode(derived(room, 'locator'));
}

/** kinds/room.md: the key that encrypts what is said in a room, 32 bytes. */
export function roomKey(room: Secret): Uint8Array {
  return derived(room, 'key');
}

const membersOf = (room: AnkhRecord) => room.body.members as string[];

/** kinds/room.md: a room's members, as it lists them: in order, so the same people always make the same slot. */
export function roomMembers(identities: Iterable<string>): string[] {
  return [...new Set(identities)].sort();
}

/**
 * kinds/room.md: what a definition can't say of a room: that its members are
 * in order, its author among them, and that one of two or fewer has no name or
 * picture. Throws `invalid:` if not. Its signature is checked as any record's.
 */
export function checkRoom(room: AnkhRecord): void {
  if (room.kind !== ROOM_KIND) fail('invalid', 'not a room');
  const members = membersOf(room);
  if (!members.includes(room.author)) fail('invalid', 'body.members: a room\'s author is in it');
  if (members.some((m, i) => i > 0 && m <= members[i - 1]!)) fail('invalid', 'body.members: not in order');
  for (const f of ['name', 'avatar']) if (!isGroup(room) && f in room.body) fail('invalid', `body.${f}: only a group has one`);
}

/** kinds/room.md: does a room have more than two people in it? */
export function isGroup(room: AnkhRecord): boolean {
  return membersOf(room).length > 2;
}

/** kinds/room.md: of one conversation's rooms, whoever made each, the one to write to. */
export function currentRoom(rooms: Iterable<AnkhRecord>): AnkhRecord | undefined {
  const all = [...rooms];
  if (new Set(all.map((r) => r.slot)).size > 1) fail('invalid', 'rooms of more than one conversation');
  return currentOf(all, ROOM_DEFINITION);
}

const aadOf = ({ ciphertext: _, ...rest }: Record<string, unknown>) => utf8(canonical(rest));

/** kinds/room-record.md: a signed record for a room, whose `locator` names it, as relays keep it. `salt` is for test vectors only. */
export function createRoomRecord(inner: AnkhRecord, room: AnkhRecord, o: { deleter?: string; salt?: Uint8Array } = {}): AnkhRecord {
  const rest = { locator: roomLocator(room), ...(o.deleter === undefined ? {} : { deleter: o.deleter }) };
  if (inner.body.locator !== rest.locator) fail('invalid', 'body.locator: the record is for another room, or another secret of it');
  return createNobodyRecord({
    kind: ROOM_RECORD_KIND,
    published: timeOf(inner),
    ...(inner.expires === undefined ? {} : { expires: inner.expires }),
    body: { ...rest, ciphertext: b64u.encode(box(roomKey(room), aadOf(rest), padded(inner), o.salt)) },
  });
}

/**
 * kinds/room-record.md: the signed record in one from a room, checked but for
 * its signature: whoever uses it validates it as any record (02 §8). Throws
 * `unsupported:` without the definition of its kind.
 */
export function openRoomRecord(e: AnkhRecord, room: AnkhRecord, lookup: KindLookup): AnkhRecord {
  if (e.kind !== ROOM_RECORD_KIND) fail('invalid', 'not a room record');
  const locator = roomLocator(room);
  const path = 'body.ciphertext';
  const plaintext = e.body.locator === locator ? unbox(roomKey(room), aadOf(e.body), b64u.decode(e.body.ciphertext, path)) : undefined;
  if (plaintext === undefined) fail('invalid', `${path}: doesn't open with this room's key`);
  const value = unpadded(plaintext, path);
  let inner: AnkhRecord;
  try {
    inner = checkRecord(value, lookup);
  } catch (err) {
    if (err instanceof KindMissing) fail('unsupported', `${path}: no definition of ${err.kind}, the kind inside`);
    throw err;
  }
  if (publishOf(lookup(inner.kind)!) !== 'refuse') fail('invalid', `${path}: holds a record of a kind that relays take bare`);
  if (inner.body.locator !== locator) fail('invalid', `${path}: holds a record for another room, or another secret of it`);
  if (!membersOf(room).includes(inner.author)) fail('invalid', `${path}: holds a record by someone who isn't in the room`);
  if (inner.expires !== e.expires) fail('invalid', `${path}: holds a record that expires at another time`);
  return inner;
}
