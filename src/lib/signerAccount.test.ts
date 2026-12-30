import { describe, it, expect, vi, afterEach } from 'vitest';
import type { NostrEvent, NostrSigner } from '@nostrify/nostrify';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools';
import * as nip19 from '@/lib/nip19';

import { NBrowserSignerBtc } from '@/lib/bitcoin-signers';
import { SignerAccountMismatchError, signerBoundToAccount } from './signerAccount';

const mySk = generateSecretKey();
const otherSk = generateSecretKey();
const ME = getPublicKey(mySk);
const OTHER = getPublicKey(otherSk);

function signerFor(sk: Uint8Array): NostrSigner {
  return {
    getPublicKey: async () => getPublicKey(sk),
    signEvent: async (t) => finalizeEvent(t, sk),
  };
}

const template = { kind: 1, content: 'hello', tags: [], created_at: 1_700_000_000 };

describe('signerBoundToAccount', () => {
  it('passes through an event signed by the logged-in account', async () => {
    const signer = signerBoundToAccount(signerFor(mySk), ME, () => 'Alice');
    const event = await signer.signEvent(template);
    expect(event.pubkey).toBe(ME);
  });

  it('rejects an event signed by another account, naming both', async () => {
    const signer = signerBoundToAccount(signerFor(otherSk), ME, () => 'Alice');
    const error = await signer.signEvent(template).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SignerAccountMismatchError);
    const message = (error as Error).message;
    expect(message).toContain(nip19.npubEncode(OTHER).slice(0, 12));
    expect(message).toContain('Switch to Alice in your signer and try again.');
    expect(message.startsWith('Your signer signed as a different account (npub1')).toBe(true);
  });

  it('rejects an event whose signature does not verify', async () => {
    const forging: NostrSigner = {
      getPublicKey: async () => ME,
      signEvent: async (t) => ({ ...finalizeEvent(t, otherSk), pubkey: ME }),
    };
    const signer = signerBoundToAccount(forging, ME);
    await expect(signer.signEvent(template)).rejects.toThrow(/invalid signature/);
  });

  it('keeps the signer\'s other methods', async () => {
    const base = { ...signerFor(mySk), signPsbt: vi.fn(async (hex: string) => `signed:${hex}`) };
    const signer = signerBoundToAccount(base, ME);
    expect(await signer.getPublicKey()).toBe(ME);
    expect(await signer.signPsbt('00')).toBe('signed:00');
  });
});

describe('NBrowserSignerBtc without getSigner', () => {
  afterEach(() => {
    delete (window as { nostr?: unknown }).nostr;
  });

  function installExtension(sk: Uint8Array, signPsbt = vi.fn(async () => 'signed')) {
    (window as { nostr?: unknown }).nostr = {
      getPublicKey: async () => getPublicKey(sk),
      signEvent: async (t: Omit<NostrEvent, 'id' | 'pubkey' | 'sig'>) => finalizeEvent(t, sk),
      signPsbt,
    };
    return signPsbt;
  }

  it('signs when the extension is on the logged-in account', async () => {
    installExtension(mySk);
    const signer = new NBrowserSignerBtc({ pubkey: ME, timeout: 10 });
    expect((await signer.signEvent(template)).pubkey).toBe(ME);
  });

  it('rejects an event from the extension\'s other account', async () => {
    installExtension(otherSk);
    const signer = new NBrowserSignerBtc({ pubkey: ME, timeout: 10 });
    await expect(signer.signEvent(template)).rejects.toBeInstanceOf(SignerAccountMismatchError);
  });

  it('refuses to sign a PSBT while the extension is on another account', async () => {
    const signPsbt = installExtension(otherSk);
    const signer = new NBrowserSignerBtc({ pubkey: ME, timeout: 10 });
    await expect(signer.signPsbt('70736274ff')).rejects.toBeInstanceOf(SignerAccountMismatchError);
    expect(signPsbt).not.toHaveBeenCalled();
  });

  it('signs a PSBT on the logged-in account', async () => {
    const signPsbt = installExtension(mySk);
    const signer = new NBrowserSignerBtc({ pubkey: ME, timeout: 10 });
    expect(await signer.signPsbt('70736274ff')).toBe('signed');
    expect(signPsbt).toHaveBeenCalledOnce();
  });
});
