import { beforeEach, describe, expect, it } from 'vitest';

import { getNsiteAllowance, getNsitePermission, setNsitePermission } from './nsitePermissions';

const USER = 'a'.repeat(64);

beforeEach(() => localStorage.clear());

describe('nsite grants for never-remembered kinds', () => {
  it('ignores and drops grants stored before the rule', () => {
    localStorage.setItem('nostr:nsite-permissions', JSON.stringify([{
      siteId: 'site',
      siteName: 'Site',
      userPubkey: USER,
      createdAt: 1,
      permissions: [
        { type: 'signEvent', kind: 27235, dTag: null, allowed: true },
        { type: 'signEvent', kind: 5, dTag: null, allowed: true },
        { type: 'signEvent', kind: 22242, dTag: null, allowed: true },
        { type: 'signEvent', kind: 24242, dTag: null, allowed: true },
        { type: 'signEvent', kind: 24133, dTag: null, allowed: true },
        { type: 'signEvent', kind: 1, dTag: null, allowed: true },
      ],
    }]));

    for (const kind of [5, 22242, 24242, 27235, 24133]) {
      expect(getNsitePermission('site', USER, { type: 'signEvent', kind, dTag: null })).toBe('ask');
    }
    expect(getNsitePermission('site', USER, { type: 'signEvent', kind: 1, dTag: null })).toBe('allow');
    expect(getNsiteAllowance('site', USER)?.permissions.map((p) => p.kind)).toEqual([1]);
  });

  it('includes Nostr Wallet Connect requests', () => {
    setNsitePermission('site', USER, 'Site', { type: 'signEvent', kind: 23194, dTag: null }, true);
    expect(getNsitePermission('site', USER, { type: 'signEvent', kind: 23194, dTag: null })).toBe('ask');
  });

  it('never stores a new grant for them', () => {
    setNsitePermission('site', USER, 'Site', { type: 'signEvent', kind: 27235, dTag: null }, true);
    expect(getNsitePermission('site', USER, { type: 'signEvent', kind: 27235, dTag: null })).toBe('ask');
    expect(getNsiteAllowance('site', USER)).toBeUndefined();
  });
});
