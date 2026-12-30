import { act, renderHook, waitFor } from '@testing-library/react';
import * as nip19 from '@/lib/nip19';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { NsitePermissionScope } from '@/lib/nsitePermissions';

const USER = 'a'.repeat(64);
const PEER = 'b'.repeat(64);
const APP_ID = 'ditto';

const nip04 = { encrypt: vi.fn(), decrypt: vi.fn() };
const nip44 = { encrypt: vi.fn(), decrypt: vi.fn() };
const storeQuery = vi.fn(async () => []);
const permissions = new Map<string, 'allow' | 'deny'>();

vi.mock('@/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { pubkey: USER, signer: { nip04, nip44 } } }),
}));
vi.mock('@/hooks/useAppContext', () => ({
  useAppContext: () => ({ config: { appId: APP_ID } }),
}));
vi.mock('@/hooks/useNostrStorage', () => ({
  useNostrStorage: () => ({ store: { query: storeQuery } }),
}));
vi.mock('@nostrify/react', () => ({
  useNostr: () => ({ nostr: { query: vi.fn(async () => []) } }),
}));
vi.mock('@/lib/nsitePermissions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/nsitePermissions')>();
  const key = (s: NsitePermissionScope) => JSON.stringify([s.type, s.kind, s.dTag]);
  return {
    ...actual,
    getNsitePermission: (_site: string, _pk: string, scope: NsitePermissionScope) =>
      permissions.get(key(scope)) ?? 'ask',
    setNsitePermission: vi.fn(),
  };
});

const { useNsiteSignerRpc } = await import('./useNsiteSignerRpc');

function setup() {
  return renderHook(() => useNsiteSignerRpc({ siteId: 'site', siteName: 'Site', active: true }));
}

/** Remember an "always allow" for decrypting messages with other people. */
function grantPeerDecrypt(type: 'nip04.decrypt' | 'nip44.decrypt') {
  permissions.set(JSON.stringify([type, null, null]), 'allow');
}

const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

beforeEach(() => {
  permissions.clear();
  vi.clearAllMocks();
  storeQuery.mockResolvedValue([]);
});

describe('useNsiteSignerRpc pubkey params', () => {
  it.each([
    ['npub', nip19.npubEncode(USER)],
    ['garbage', 'not-a-key'],
    ['short hex', 'a'.repeat(63)],
    ['non-string', 42],
  ])('rejects a %s pubkey on decrypt without calling the signer', async (_label, pubkey) => {
    grantPeerDecrypt('nip44.decrypt');
    const { result } = setup();
    await expect(result.current.onRpc('nostr.nip44.decrypt', { pubkey, ciphertext: 'x' }, vi.fn()))
      .rejects.toThrow(/Invalid params/);
    expect(nip44.decrypt).not.toHaveBeenCalled();
  });

  it('rejects an npub on encrypt', async () => {
    permissions.set(JSON.stringify(['nip04.encrypt', null, null]), 'allow');
    const { result } = setup();
    await expect(result.current.onRpc('nostr.nip04.encrypt', { pubkey: nip19.npubEncode(PEER), plaintext: 'hi' }, vi.fn()))
      .rejects.toThrow(/Invalid params/);
    expect(nip04.encrypt).not.toHaveBeenCalled();
  });

  it('passes lowercase hex to the signer for an uppercase pubkey', async () => {
    permissions.set(JSON.stringify(['nip04.encrypt', null, null]), 'allow');
    nip04.encrypt.mockResolvedValue('ct');
    const { result } = setup();
    await result.current.onRpc('nostr.nip04.encrypt', { pubkey: PEER.toUpperCase(), plaintext: 'hi' }, vi.fn());
    expect(nip04.encrypt).toHaveBeenCalledWith(PEER, 'hi');
  });

  it("treats the user's own key in uppercase as a self-decrypt, not a peer message", async () => {
    grantPeerDecrypt('nip44.decrypt');
    nip44.decrypt.mockResolvedValue('[]');
    const { result } = setup();
    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.onRpc('nostr.nip44.decrypt', { pubkey: USER.toUpperCase(), ciphertext: 'x' }, vi.fn());
    });
    // The peer grant doesn't cover it: the user is asked about their own data.
    await waitFor(() => expect(result.current.pendingPrompt?.record).toBe('unknown'));
    expect(nip44.decrypt).not.toHaveBeenCalled();
    act(() => result.current.resolvePrompt({ allowed: false, remember: false }));
    await expect(pending).rejects.toThrow('User rejected');
  });

  it('decrypts an ordinary message from a peer under the remembered grant', async () => {
    grantPeerDecrypt('nip04.decrypt');
    nip04.decrypt.mockResolvedValue('see you tomorrow!');
    const { result } = setup();
    await expect(result.current.onRpc('nostr.nip04.decrypt', { pubkey: PEER, ciphertext: 'x' }, vi.fn()))
      .resolves.toBe('see you tomorrow!');
    expect(nip04.decrypt).toHaveBeenCalledWith(PEER, 'x');
    expect(result.current.pendingPrompt).toBeNull();
  });
});

describe('useNsiteSignerRpc sensitive plaintext from a peer decrypt', () => {
  it.each([
    ['a wallet record', '{"seed":"word word word","cachePassword":"x"}'],
    ['a bare BIP-39 mnemonic', MNEMONIC],
  ])('asks before returning %s', async (_label, plaintext) => {
    grantPeerDecrypt('nip44.decrypt');
    nip44.decrypt.mockResolvedValue(plaintext);
    const { result } = setup();
    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.onRpc('nostr.nip44.decrypt', { pubkey: PEER, ciphertext: 'x' }, vi.fn());
    });
    await waitFor(() => expect(result.current.pendingPrompt).not.toBeNull());
    expect(result.current.pendingPrompt).toMatchObject({
      kind: 30078,
      record: { type: 'wallet', sensitive: true },
      rememberMode: 'never',
    });
    act(() => result.current.resolvePrompt({ allowed: false, remember: false }));
    await expect(pending).rejects.toThrow('User rejected');
  });

  it.each([
    ['a NIP-60 wallet key', '[["privkey","' + 'c'.repeat(64) + '"],["mint","https://mint.test"]]', 'ecash', 17375],
    ['NIP-60 ecash proofs', '{"mint":"https://mint.test","proofs":[{"amount":1,"secret":"s","C":"c","id":"i"}]}', 'ecash', 17375],
    ['a wallet connection', '{"nwc":"nostr+walletconnect://' + 'd'.repeat(64) + '?relay=wss://r.test&secret=' + 'e'.repeat(64) + '"}', 'secret', null],
    ['an nsec', 'my key: nsec1' + 'q'.repeat(58), 'secret', null],
    ['a mnemonic inside JSON', JSON.stringify({ backup: { words: MNEMONIC } }), 'secret', null],
  ])('asks every time before returning %s', async (_label, plaintext, type, kind) => {
    grantPeerDecrypt('nip44.decrypt');
    nip44.decrypt.mockResolvedValue(plaintext);
    const { result } = setup();
    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.onRpc('nostr.nip44.decrypt', { pubkey: PEER, ciphertext: 'x' }, vi.fn());
    });
    await waitFor(() => expect(result.current.pendingPrompt).not.toBeNull());
    expect(result.current.pendingPrompt).toMatchObject({
      kind,
      record: { type, sensitive: true },
      rememberMode: 'never',
    });
    act(() => result.current.resolvePrompt({ allowed: false, remember: false }));
    await expect(pending).rejects.toThrow('User rejected');
  });

  it('returns the plaintext when the user allows it', async () => {
    grantPeerDecrypt('nip44.decrypt');
    nip44.decrypt.mockResolvedValue(MNEMONIC);
    const { result } = setup();
    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.onRpc('nostr.nip44.decrypt', { pubkey: PEER, ciphertext: 'x' }, vi.fn());
    });
    await waitFor(() => expect(result.current.pendingPrompt).not.toBeNull());
    act(() => result.current.resolvePrompt({ allowed: true, remember: true }));
    await expect(pending).resolves.toBe(MNEMONIC);
  });
});

describe('useNsiteSignerRpc NIP-60 wallet records', () => {
  it.each([17375, 7375, 7376])('never remembers a grant to read kind %i', async (kind) => {
    const ciphertext = 'wallet-ciphertext';
    storeQuery.mockResolvedValue([
      { id: 'f'.repeat(64), pubkey: USER, kind, created_at: 1, content: ciphertext, tags: [], sig: '0'.repeat(128) },
    ] as never);
    permissions.set(JSON.stringify(['nip44.decrypt', kind, null]), 'allow');
    nip44.decrypt.mockResolvedValue('[]');
    const { result } = setup();
    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.onRpc('nostr.nip44.decrypt', { pubkey: USER, ciphertext }, vi.fn());
    });
    await waitFor(() => expect(result.current.pendingPrompt).not.toBeNull());
    expect(result.current.pendingPrompt).toMatchObject({
      kind,
      record: { type: 'ecash', sensitive: true },
      rememberMode: 'never',
    });
    act(() => result.current.resolvePrompt({ allowed: false, remember: false }));
    await expect(pending).rejects.toThrow('User rejected');
  });
});
