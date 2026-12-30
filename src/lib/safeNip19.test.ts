import { describe, it, expect } from 'vitest';

import * as nip19 from '@/lib/nip19';

import {
  decodeNip19,
  tryNaddrEncode,
  tryNeventEncode,
  tryNoteEncode,
  tryNprofileEncode,
  tryNpubEncode,
} from './safeNip19';

const VALID_HEX = '79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798';
const SHORT_HEX = '123456789';

describe('safeNip19 wrappers', () => {
  describe('tryNpubEncode', () => {
    it('encodes a valid pubkey to npub1...', () => {
      const result = tryNpubEncode(VALID_HEX);
      expect(result).toMatch(/^npub1[a-z0-9]+$/);
    });

    it('returns undefined for malformed hex', () => {
      expect(tryNpubEncode(SHORT_HEX)).toBeUndefined();
      expect(tryNpubEncode('')).toBeUndefined();
      expect(tryNpubEncode(null)).toBeUndefined();
      expect(tryNpubEncode(undefined)).toBeUndefined();
    });
  });

  describe('tryNoteEncode', () => {
    it('encodes a valid event id to note1...', () => {
      const result = tryNoteEncode(VALID_HEX);
      expect(result).toMatch(/^note1[a-z0-9]+$/);
    });

    it('returns undefined for malformed hex', () => {
      expect(tryNoteEncode(SHORT_HEX)).toBeUndefined();
    });
  });

  describe('tryNeventEncode', () => {
    it('encodes a valid event id with author', () => {
      const result = tryNeventEncode({ id: VALID_HEX, author: VALID_HEX });
      expect(result).toMatch(/^nevent1[a-z0-9]+$/);
    });

    it('returns undefined if event id is malformed', () => {
      expect(tryNeventEncode({ id: SHORT_HEX, author: VALID_HEX })).toBeUndefined();
    });

    it('drops a malformed author but still encodes the id', () => {
      const result = tryNeventEncode({ id: VALID_HEX, author: SHORT_HEX });
      expect(result).toMatch(/^nevent1[a-z0-9]+$/);
    });
  });

  describe('tryNaddrEncode', () => {
    it('encodes a valid addressable event reference', () => {
      const result = tryNaddrEncode({ kind: 30023, pubkey: VALID_HEX, identifier: 'slug' });
      expect(result).toMatch(/^naddr1[a-z0-9]+$/);
    });

    it('returns undefined if the pubkey is malformed', () => {
      expect(tryNaddrEncode({ kind: 30023, pubkey: SHORT_HEX, identifier: 'slug' })).toBeUndefined();
    });

    it('accepts an empty identifier (replaceable event)', () => {
      const result = tryNaddrEncode({ kind: 3, pubkey: VALID_HEX, identifier: '' });
      expect(result).toMatch(/^naddr1[a-z0-9]+$/);
    });
  });

  describe('tryNprofileEncode', () => {
    it('encodes a valid profile pointer', () => {
      const result = tryNprofileEncode({ pubkey: VALID_HEX });
      expect(result).toMatch(/^nprofile1[a-z0-9]+$/);
    });

    it('returns undefined for malformed pubkey', () => {
      expect(tryNprofileEncode({ pubkey: SHORT_HEX })).toBeUndefined();
    });
  });

  describe('decodeNip19', () => {
    // Valid bech32 carrying 20 bytes instead of 32.
    const SHORT_NPUB = 'npub1qurswpc8qurswpc8qurswpc8qurswpc86nz8sw';
    const SHORT_NOTE = 'note1qurswpc8qurswpc8qurswpc8qurswpc8856rpd';

    it('decodes a well-formed npub and note', () => {
      expect(decodeNip19(nip19.npubEncode(VALID_HEX))).toEqual({ type: 'npub', data: VALID_HEX });
      expect(decodeNip19(nip19.noteEncode(VALID_HEX))).toEqual({ type: 'note', data: VALID_HEX });
    });

    it('rejects an npub or note that does not hold 32 bytes', () => {
      expect(() => decodeNip19(SHORT_NPUB)).toThrow();
      expect(() => decodeNip19(SHORT_NOTE)).toThrow();
    });
  });

  // The example of https://github.com/nostr-protocol/nips/pull/2590.
  describe('canonical order', () => {
    const descending = 'nevent1qvzqqqqqqypzqwlsccluhy6xxsr6l9a9uhhxf75g85g8a709tprjcn4e42h053vaqyxhwumn8ghj7mn0wvhxcmmvqqsy0ggraqnrstyjjvxyunts7uh3a3lmvemj9ng0lvp243ksu3ha4hgr8h4pf';
    const ascending = 'nevent1qqsy0ggraqnrstyjjvxyunts7uh3a3lmvemj9ng0lvp243ksu3ha4hgpp4mhxue69uhkummn9ekx7mqzyqalp33lewf5vdq847t6te0wvnags0gs0mu72kz8938tn24wlfze6qcyqqqqqqgkt35c8';

    it('writes TLVs in ascending order of type', () => {
      expect(nip19.neventEncode({
        id: '47a103e826382c92930c4e4d70f72f1ec7fb667722cd0ffb02aac6d0e46fdadd',
        relays: ['wss://nos.lol'],
        author: '3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d',
        kind: 1,
      })).toBe(ascending);
    });

    it('rewrites identifiers in another order, and leaves the rest alone', () => {
      expect(nip19.canonicalNip19(descending)).toBe(ascending);
      expect(nip19.canonicalNip19(ascending)).toBe(ascending);
      expect(nip19.canonicalNip19('not an identifier')).toBe('not an identifier');
    });

    it('round-trips every pointer, without empty relays', () => {
      const relays = ['wss://b.example', 'wss://a.example'];
      const addr = { identifier: 'é', pubkey: VALID_HEX, kind: 30023, relays };
      expect(nip19.decode(nip19.naddrEncode(addr)).data).toEqual(addr);
      expect(nip19.decode(nip19.nprofileEncode({ pubkey: VALID_HEX, relays: ['', ...relays] })).data).toEqual({ pubkey: VALID_HEX, relays });
      expect(nip19.neventEncode({ id: VALID_HEX, relays: [], author: '' })).toBe(nip19.neventEncode({ id: VALID_HEX }));
    });
  });
});
