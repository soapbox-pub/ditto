import { describe, it, expect } from 'vitest';

import { testZapReceipt } from '@/test/zapFixtures';
import { isCountableZap, isDisplayableZap, judgeZapReceipt } from './zapReceipt';

const RECIPIENT = 'a'.repeat(64);
const ZAPPER = 'b'.repeat(64);
const ATTACKER = 'c'.repeat(64);
const zappers = new Set([ZAPPER]);

describe('judgeZapReceipt', () => {
  it('accepts a well-formed receipt signed by the recipient\'s zapper', () => {
    const verdict = judgeZapReceipt(testZapReceipt({ signer: ZAPPER, recipient: RECIPIENT }), { zappers, pending: false, profileCreatedAt: 100 });
    expect(verdict).toBe('genuine');
    expect(isDisplayableZap(verdict)).toBe(true);
  });

  it('rejects a receipt signed by anyone else', () => {
    const verdict = judgeZapReceipt(testZapReceipt({ signer: ATTACKER, recipient: RECIPIENT }), { zappers, pending: false, profileCreatedAt: 100 });
    expect(verdict).toBe('forged');
    expect(isDisplayableZap(verdict)).toBe(false);
  });

  it('marks an unknown signer older than the profile as unverified, shown but never counted', () => {
    const event = testZapReceipt({ signer: ATTACKER, recipient: RECIPIENT, createdAt: 50 });
    const verdict = judgeZapReceipt(event, { zappers, pending: false, profileCreatedAt: 100 });
    expect(verdict).toBe('unverified');
    expect(isDisplayableZap(verdict)).toBe(true);
    expect(isCountableZap(verdict)).toBe(false);
  });

  it('marks every receipt unverified when the recipient has no known zapper', () => {
    const event = testZapReceipt({ signer: ATTACKER, recipient: RECIPIENT });
    expect(judgeZapReceipt(event, { zappers: undefined, pending: false, profileCreatedAt: 100 })).toBe('unverified');
    expect(judgeZapReceipt(event, { zappers: new Set(), pending: false, profileCreatedAt: 100 })).toBe('unverified');
  });

  it('rejects a receipt dated before the event it zaps, even from the zapper', () => {
    const event = testZapReceipt({ signer: ZAPPER, recipient: RECIPIENT, createdAt: 50 });
    const state = { zappers, pending: false, profileCreatedAt: 100 };
    expect(judgeZapReceipt(event, state, { created_at: 60 })).toBe('forged');
    expect(judgeZapReceipt(event, state, { created_at: 40 })).toBe('genuine');
    const unknown = testZapReceipt({ signer: ATTACKER, recipient: RECIPIENT, createdAt: 50 });
    expect(judgeZapReceipt(unknown, state, { created_at: 60 })).toBe('forged');
  });

  it('counts only genuine receipts', () => {
    expect(isCountableZap('genuine')).toBe(true);
    expect(isCountableZap('unverified')).toBe(false);
    expect(isCountableZap('pending')).toBe(false);
    expect(isCountableZap('forged')).toBe(false);
  });

  it('withholds receipts while the zapper is still being looked up', () => {
    const verdict = judgeZapReceipt(testZapReceipt({ signer: ZAPPER, recipient: RECIPIENT }), { zappers: undefined, pending: true, profileCreatedAt: undefined });
    expect(verdict).toBe('pending');
    expect(isDisplayableZap(verdict)).toBe(false);
  });

  it('rejects a malformed receipt even from the zapper', () => {
    const event = testZapReceipt({ signer: ZAPPER, recipient: RECIPIENT });
    const broken = { ...event, tags: event.tags.filter(([n]) => n !== 'description') };
    expect(judgeZapReceipt(broken, { zappers, pending: false, profileCreatedAt: 100 })).toBe('forged');
    expect(judgeZapReceipt(broken, { zappers: undefined, pending: true, profileCreatedAt: undefined })).toBe('forged');
  });

  it('passes non-receipts through', () => {
    const note = { id: '1'.repeat(64), pubkey: ATTACKER, kind: 1, created_at: 1, content: '', tags: [], sig: 'f'.repeat(128) };
    expect(judgeZapReceipt(note, { zappers, pending: true, profileCreatedAt: undefined })).toBe('genuine');
  });
});
