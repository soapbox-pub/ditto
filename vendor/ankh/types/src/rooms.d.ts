import { type KindLookup } from './kinds.ts';
import { type AnkhRecord } from './record.ts';
/** kinds/room.md: a new secret, for a new room or in place of one that leaked. */
export declare function createRoomSecret(): string;
/** What a room's locator and key are made from. */
type Secret = Pick<AnkhRecord, 'slot' | 'body'>;
/** kinds/room.md: where relays keep what is said in a room. */
export declare function roomLocator(room: Secret): string;
/** kinds/room.md: the key that encrypts what is said in a room, 32 bytes. */
export declare function roomKey(room: Secret): Uint8Array;
/** kinds/room.md: a room's members, as it lists them: in order, so the same people always make the same slot. */
export declare function roomMembers(identities: Iterable<string>): string[];
/**
 * kinds/room.md: what a definition can't say of a room: that its members are
 * in order, its author among them, and that one of two or fewer has no name or
 * picture. Throws `invalid:` if not. Its signature is checked as any record's.
 */
export declare function checkRoom(room: AnkhRecord): void;
/** kinds/room.md: does a room have more than two people in it? */
export declare function isGroup(room: AnkhRecord): boolean;
/** kinds/room.md: of one conversation's rooms, whoever made each, the one to write to. */
export declare function currentRoom(rooms: Iterable<AnkhRecord>): AnkhRecord | undefined;
/** kinds/room-record.md: a signed record for a room, whose `locator` names it, as relays keep it. `salt` is for test vectors only. */
export declare function createRoomRecord(inner: AnkhRecord, room: AnkhRecord, o?: {
    deleter?: string;
    salt?: Uint8Array;
}): AnkhRecord;
/**
 * kinds/room-record.md: the signed record in one from a room, checked but for
 * its signature: whoever uses it validates it as any record (02 §8). Throws
 * `unsupported:` without the definition of its kind.
 */
export declare function openRoomRecord(e: AnkhRecord, room: AnkhRecord, lookup: KindLookup): AnkhRecord;
export {};
