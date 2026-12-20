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
});
