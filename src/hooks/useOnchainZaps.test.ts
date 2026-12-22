import { describe, expect, it, vi } from 'vitest';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import type { NostrEvent } from '@nostrify/nostrify';

import type { TxDetail } from '@/lib/esploraApi';
import { nostrPubkeyToBitcoinAddress } from '@/lib/bitcoin';

let txDetail: () => Promise<TxDetail> = () => Promise.reject(new Error('no tx'));
const fetchTxDetail = {
  mockResolvedValue(detail: TxDetail) { txDetail = () => Promise.resolve(detail); },
  mockRejectedValue(error: Error) { txDetail = () => Promise.reject(error); },
};
vi.mock('@/lib/esploraApi', () => ({
  fetchTxDetail: () => txDetail(),
}));

const { onchainZapAmountFor, verifyOnchainZap } = await import('@/hooks/useOnchainZaps');

const TXID = 'ab'.repeat(32);
const senderSk = generateSecretKey();
const sender = getPublicKey(senderSk);
const alice = getPublicKey(generateSecretKey());
const bob = getPublicKey(generateSecretKey());

function addr(pubkey: string): string {
  const a = nostrPubkeyToBitcoinAddress(pubkey);
  if (!a) throw new Error('no address');
  return a;
}

function zap(recipients: string[], amount: number, sk = senderSk, createdAt = 1_700_000_000, extra: string[][] = []): NostrEvent {
  return finalizeEvent({
    kind: 8333,
    content: '',
    created_at: createdAt,
    tags: [['i', 'bitcoin:tx:' + TXID], ...recipients.map((p) => ['p', p]), ['amount', String(amount)], ...extra],
  }, sk);
}

function tx(outputs: Array<[string, number]>, inputs: string[] = [addr(sender)]): TxDetail {
  return {
    txid: TXID, version: 2, locktime: 0, size: 0, weight: 0, fee: 0, confirmed: true,
    inputs: inputs.map((address) => ({ txid: 'cd'.repeat(32), vout: 0, address, value: 1_000_000, isCoinbase: false })),
    outputs: outputs.map(([address, value]) => ({ address, value, scriptpubkeyType: 'v1_p2tr', spent: false })),
    totalInput: 0,
    totalOutput: 0,
  };
}

describe('verifyOnchainZap', () => {

  it('caps a claim at what the transaction paid', async () => {
    fetchTxDetail.mockResolvedValue(tx([[addr(alice), 1000]]));
    const entry = await verifyOnchainZap(zap([alice], 1_000_000), ['https://esplora.test']);
    expect(entry?.amountSats).toBe(1000);
    expect(entry && onchainZapAmountFor(entry, alice)).toBe(1000);
  });

  it('rejects a transaction that pays none of the recipients', async () => {
    fetchTxDetail.mockResolvedValue(tx([[addr(bob), 1000]]));
    expect(await verifyOnchainZap(zap([alice], 1000), ['https://esplora.test'])).toBeNull();
  });

  it('rejects when the transaction cannot be fetched', async () => {
    fetchTxDetail.mockRejectedValue(new Error('offline'));
    expect(await verifyOnchainZap(zap([alice], 1000), ['https://esplora.test'])).toBeNull();
  });

  it('gives each recipient of a batch zap only what the transaction paid them', async () => {
    fetchTxDetail.mockResolvedValue(tx([[addr(alice), 900], [addr(bob), 100], [addr(sender), 5000]]));
    const entry = await verifyOnchainZap(zap([alice, bob], 1000), ['https://esplora.test']);
    expect(entry?.amountSats).toBe(1000);
    expect(entry && onchainZapAmountFor(entry, alice)).toBe(900);
    expect(entry && onchainZapAmountFor(entry, bob)).toBe(100);
    expect(entry && onchainZapAmountFor(entry, sender)).toBe(0);
  });

  it("doesn't credit an author who didn't fund the transaction", async () => {
    const stranger = getPublicKey(generateSecretKey());
    fetchTxDetail.mockResolvedValue(tx([[addr(alice), 1000]], [addr(stranger)]));
    expect(await verifyOnchainZap(zap([alice], 1000), ['https://esplora.test'])).toBeNull();
  });

  it('counts a transaction once, for the first event its funder published', async () => {
    fetchTxDetail.mockResolvedValue(tx([[addr(alice), 1000]]));
    const first = zap([alice], 1000, senderSk, 1_700_000_000, [['e', '1'.repeat(64)]]);
    const copy = zap([alice], 1000, senderSk, 1_700_000_100, [['e', '2'.repeat(64)]]);
    const siblings = { query: () => Promise.resolve([first, copy]) };
    expect(await verifyOnchainZap(copy, ['https://esplora.test'], undefined, siblings)).toBeNull();
    expect(await verifyOnchainZap(first, ['https://esplora.test'], undefined, siblings)).not.toBeNull();
  });

  it("isn't displaced by an earlier event from someone who didn't fund the transaction", async () => {
    fetchTxDetail.mockResolvedValue(tx([[addr(alice), 1000]]));
    const squatter = zap([alice], 1000, generateSecretKey(), 1_600_000_000);
    const real = zap([alice], 1000);
    const siblings = { query: () => Promise.resolve([squatter, real]) };
    expect(await verifyOnchainZap(real, ['https://esplora.test'], undefined, siblings)).not.toBeNull();
    expect(await verifyOnchainZap(squatter, ['https://esplora.test'], undefined, siblings)).toBeNull();
  });
});
