import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from '@nostrify/nostrify';

import type { NsitePermissionScope } from '@/lib/nsitePermissions';

const USER = 'a'.repeat(64);
const permissions = new Map<string, 'allow' | 'deny'>();
const signEvent = vi.fn(async (t: Omit<NostrEvent, 'id' | 'pubkey' | 'sig'>) => ({ ...t, id: '1'.repeat(64), pubkey: USER, sig: 'f'.repeat(128) }));
const storeQuery = vi.fn(async (): Promise<NostrEvent[]> => []);

vi.mock('@/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { pubkey: USER, signer: { signEvent } } }),
}));
vi.mock('@/hooks/useAppContext', () => ({
  useAppContext: () => ({ config: { appId: 'ditto' } }),
}));
vi.mock('@/hooks/useNostrStorage', () => ({
  useNostrStorage: () => ({ store: { query: storeQuery } }),
}));
vi.mock('@nostrify/react', () => ({
  useNostr: () => ({ nostr: { query: vi.fn(async () => []) } }),
}));
// Stand in for storage with grants remembered before the never-remember rule.
vi.mock('@/lib/nsitePermissions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/nsitePermissions')>();
  const key = (s: NsitePermissionScope) => JSON.stringify([s.type, s.kind, s.dTag]);
  return {
    ...actual,
    getNsitePermission: (_site: string, _pk: string, scope: NsitePermissionScope) => permissions.get(key(scope)) ?? 'ask',
    setNsitePermission: vi.fn(),
  };
});

const { useNsiteSignerRpc } = await import('./useNsiteSignerRpc');

function setup() {
  return renderHook(() => useNsiteSignerRpc({ siteId: 'site', siteName: 'Site', active: true }));
}

function remember(kind: number, decision: 'allow' | 'deny') {
  permissions.set(JSON.stringify(['signEvent', kind, null]), decision);
}

const now = Math.floor(Date.now() / 1000);
const cases: [string, Record<string, unknown>, Record<string, unknown>][] = [
  ['NIP-98 HTTP auth', { kind: 27235, tags: [['u', 'https://api.example/wallet/withdraw'], ['method', 'post']] }, { type: 'httpAuth', url: 'https://api.example/wallet/withdraw', method: 'POST' }],
  ['Blossom auth', { kind: 24242, tags: [['t', 'delete'], ['x', 'b'.repeat(64)], ['server', 'https://cdn.example']] }, { type: 'blossomAuth', action: 'delete', servers: ['https://cdn.example'], hashes: ['b'.repeat(64)] }],
  ['relay AUTH', { kind: 22242, tags: [['relay', 'wss://private.example'], ['challenge', 'x']] }, { type: 'relayAuth', relay: 'wss://private.example' }],
  ['NIP-46', { kind: 24133, tags: [['p', 'c'.repeat(64)]] }, { type: 'nip46', peer: 'c'.repeat(64) }],
  ['deletion', { kind: 5, tags: [['e', 'd'.repeat(64)], ['k', '1']] }, { type: 'deletion', ids: ['d'.repeat(64)], kinds: [1] }],
];

beforeEach(() => {
  permissions.clear();
  vi.clearAllMocks();
  storeQuery.mockResolvedValue([]);
});

describe('useNsiteSignerRpc never-remembered kinds', () => {
  it.each(cases)('asks every time for %s, ignoring a remembered grant, and shows its target', async (_label, partial, target) => {
    remember(partial.kind as number, 'allow');
    const { result } = setup();
    const event = { content: '', created_at: now, ...partial };

    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.onRpc('nostr.signEvent', { event }, vi.fn());
    });
    await waitFor(() => expect(result.current.pendingPrompt).not.toBeNull());
    expect(signEvent).not.toHaveBeenCalled();
    expect(result.current.pendingPrompt?.rememberMode).toBe('never');
    expect(result.current.pendingPrompt?.target).toMatchObject(target);

    act(() => result.current.resolvePrompt({ allowed: true, remember: true }));
    await expect(pending).resolves.toMatchObject({ kind: partial.kind });
    expect(signEvent).toHaveBeenCalledOnce();
  });

  it('previews what a deletion deletes when the target is known', async () => {
    const target: NostrEvent = { id: 'd'.repeat(64), pubkey: USER, kind: 1, created_at: 1, content: 'my favourite post', tags: [], sig: 'f'.repeat(128) };
    storeQuery.mockResolvedValue([target]);
    const { result } = setup();
    act(() => {
      void result.current.onRpc('nostr.signEvent', { event: { kind: 5, content: '', created_at: now, tags: [['e', target.id]] } }, vi.fn()).catch(() => {});
    });
    await waitFor(() => expect(result.current.pendingPrompt?.target).toMatchObject({
      type: 'deletion',
      previews: [{ id: target.id, kind: 1, content: 'my favourite post' }],
    }));
    act(() => result.current.resolvePrompt({ allowed: false, remember: false }));
  });

  it('still signs an ordinary kind under its remembered grant without asking', async () => {
    remember(1, 'allow');
    const { result } = setup();
    await expect(result.current.onRpc('nostr.signEvent', { event: { kind: 1, content: 'hi', created_at: now, tags: [] } }, vi.fn()))
      .resolves.toMatchObject({ kind: 1 });
    expect(result.current.pendingPrompt).toBeNull();
  });
});
