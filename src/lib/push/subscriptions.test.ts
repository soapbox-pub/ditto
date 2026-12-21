import { describe, it, expect } from 'vitest';

import { buildPushSubscriptions } from './subscriptions';

const USER = 'a'.repeat(64);
const ZAPPER = 'b'.repeat(64);
const relays = ['wss://relay.example'];

describe('buildPushSubscriptions zap receipts', () => {
  it('watches zap receipts only from the user\'s zappers', () => {
    const filters = buildPushSubscriptions({ pubkey: USER, relays, zappers: [ZAPPER] }).flatMap((s) => s.filters);
    const receipts = filters.filter((f) => f.kinds?.includes(9735));
    expect(receipts).toEqual([{ kinds: [9735], '#p': [USER], authors: [ZAPPER] }]);
    // On-chain zaps keep their own filter.
    expect(filters.some((f) => f.kinds?.includes(8333) && !f.kinds.includes(9735))).toBe(true);
  });

  it('does not watch zap receipts when no zapper is known', () => {
    const filters = buildPushSubscriptions({ pubkey: USER, relays }).flatMap((s) => s.filters);
    expect(filters.some((f) => f.kinds?.includes(9735))).toBe(false);
    expect(filters.some((f) => f.kinds?.includes(8333))).toBe(true);
  });
});
