import { describe, expect, it } from 'vitest';

import { looksLikeMnemonic, normalizeHexPubkey, sensitivePlaintextType } from './nsiteSignerGuards';

describe('normalizeHexPubkey', () => {
  it('lowercases hex', () => {
    expect(normalizeHexPubkey('AB'.repeat(32))).toBe('ab'.repeat(32));
  });

  it.each([
    'npub1' + 'q'.repeat(58),
    'a'.repeat(63),
    'a'.repeat(65),
    ` ${'a'.repeat(64)}`,
    'g'.repeat(64),
    '',
    null,
    123,
  ])('rejects %s', (value) => {
    expect(normalizeHexPubkey(value)).toBeNull();
  });
});

describe('looksLikeMnemonic', () => {
  const twelve = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

  it('matches BIP-39 mnemonics of every length', () => {
    for (const n of [12, 15, 18, 21, 24]) {
      expect(looksLikeMnemonic(Array(n).fill('zoo').join(' '))).toBe(true);
    }
    expect(looksLikeMnemonic(twelve)).toBe(true);
    expect(looksLikeMnemonic(`  ${twelve.toUpperCase()}\n`)).toBe(true);
  });

  it('matches a 25-word Monero-style seed', () => {
    expect(looksLikeMnemonic(Array(25).fill('pheasants').join(' '))).toBe(true);
  });

  it('ignores ordinary messages', () => {
    expect(looksLikeMnemonic('see you tomorrow')).toBe(false);
    // Twelve words, but not all from the wordlist.
    expect(looksLikeMnemonic('ok see you tomorrow then i will bring the cake and stuff')).toBe(false);
    expect(looksLikeMnemonic(Array(11).fill('zoo').join(' '))).toBe(false);
  });
});

describe('sensitivePlaintextType', () => {
  it('flags a wallet record, a bare mnemonic, and settings', () => {
    expect(sensitivePlaintextType('{"seed":"x"}')).toBe('wallet');
    expect(sensitivePlaintextType(Array(24).fill('abandon').join(' '))).toBe('wallet');
    expect(sensitivePlaintextType('hello')).toBeNull();
  });

  it('flags NIP-60 wallet keys and ecash proofs', () => {
    expect(sensitivePlaintextType('[["privkey","' + 'c'.repeat(64) + '"],["mint","https://m.test"]]')).toBe('ecash');
    expect(sensitivePlaintextType('{"mint":"https://m.test","proofs":[]}')).toBe('ecash');
  });

  it('flags wallet connections, nsecs and seed phrases inside JSON', () => {
    expect(sensitivePlaintextType('NOSTR+WALLETCONNECT://abc?secret=def')).toBe('secret');
    expect(sensitivePlaintextType('{"k":"nsec1' + 'q'.repeat(58) + '"}')).toBe('secret');
    const twelve = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
    expect(sensitivePlaintextType(JSON.stringify({ a: [{ b: twelve }] }))).toBe('secret');
    expect(sensitivePlaintextType('garbled\u0000"' + twelve + '"')).toBe('secret');
  });

  it('leaves ordinary data alone', () => {
    expect(sensitivePlaintextType('[["p","' + 'a'.repeat(64) + '"]]')).toBeNull();
    // An Armada community list, whose `seed` is a community snapshot.
    expect(sensitivePlaintextType('{"frags":1,"entries":[{"seed":{"name":"Fleet"},"added_at":1}]}')).toBeNull();
    expect(sensitivePlaintextType('{"note":"see you tomorrow","nsec":"no"}')).toBeNull();
  });
});
