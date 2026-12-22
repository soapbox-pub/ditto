import { describe, expect, it } from 'vitest';
import type { NostrEvent } from '@nostrify/nostrify';

import { detectDestructiveEvent, type NsiteEventTemplate } from './nsiteDestructive';

const USER = 'a'.repeat(64);
const APP_ID = 'ditto';
const NOW = 1_700_000_000;

function deletion(tags: string[][]): NsiteEventTemplate {
  return { kind: 5, content: '', tags, created_at: NOW };
}

describe('detectDestructiveEvent deletions of sensitive records', () => {
  it("warns about deleting Ditto's Monero wallet backup by coordinate", () => {
    const template = deletion([['a', `30078:${USER}:${APP_ID}/monero-wallet`], ['k', '30078']]);
    expect(detectDestructiveEvent(template, [], NOW, APP_ID)).toEqual({ type: 'deleteSensitive', record: 'wallet' });
  });

  it("warns about deleting Ditto's settings by coordinate", () => {
    const template = deletion([['a', `30078:${USER}:${APP_ID}/metadata`]]);
    expect(detectDestructiveEvent(template, [], NOW, APP_ID)).toEqual({ type: 'deleteSensitive', record: 'settings' });
  });

  it('warns about deleting the wallet backup by id once it is found', () => {
    const wallet: NostrEvent = {
      id: 'b'.repeat(64), pubkey: USER, kind: 30078, created_at: 1, content: 'x',
      tags: [['d', `${APP_ID}/monero-wallet`]], sig: '0'.repeat(128),
    };
    const template = deletion([['e', wallet.id]]);
    expect(detectDestructiveEvent(template, [wallet], NOW, APP_ID)).toEqual({ type: 'deleteSensitive', record: 'wallet' });
  });

  it('warns about deleting Cashu wallet events', () => {
    expect(detectDestructiveEvent(deletion([['e', 'c'.repeat(64)], ['k', '7375']]), [], NOW, APP_ID))
      .toEqual({ type: 'deleteSensitive', record: 'ecash' });
    expect(detectDestructiveEvent(deletion([['a', `17375:${USER}:`]]), [], NOW, APP_ID))
      .toEqual({ type: 'deleteSensitive', record: 'ecash' });
  });

  it("leaves another app's data alone", () => {
    const template = deletion([['a', `30078:${USER}:other-app/state`], ['k', '30078']]);
    expect(detectDestructiveEvent(template, [], NOW, APP_ID)).toBeNull();
  });
});
