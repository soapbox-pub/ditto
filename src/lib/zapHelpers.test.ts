import { describe, expect, it } from 'vitest';
import type { NostrEvent } from '@nostrify/nostrify';

import { getZapAmountSats } from '@/lib/zapHelpers';

describe('getZapAmountSats', () => {
  it("never trusts a kind 8333's self-reported amount", () => {
    const event: NostrEvent = {
      id: '0'.repeat(64), pubkey: '1'.repeat(64), created_at: 0, kind: 8333, sig: '',
      content: '', tags: [['i', 'bitcoin:tx:' + 'ab'.repeat(32)], ['p', '2'.repeat(64)], ['amount', '100000000']],
    };
    expect(getZapAmountSats(event)).toBe(0);
  });
});
