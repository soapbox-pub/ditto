import { describe, it, expect, vi } from 'vitest';
import { render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { NostrEvent } from '@nostrify/nostrify';
import type { ReactNode } from 'react';

import { testZapReceipt } from '@/test/zapFixtures';
import { ZapReceiptGate } from '@/components/ZapReceiptGate';
import { useZapReplies } from './useZapReplies';

const AUTHOR = 'a'.repeat(64);
const ZAPPER = 'b'.repeat(64);
const ATTACKER = 'c'.repeat(64);
const POST: NostrEvent = { id: 'e'.repeat(64), pubkey: AUTHOR, kind: 1, created_at: 1, content: 'hi', tags: [], sig: 'f'.repeat(128) };

const genuine = testZapReceipt({ signer: ZAPPER, recipient: AUTHOR, eventId: POST.id, message: 'great post' });
const forged = testZapReceipt({ signer: ATTACKER, recipient: AUTHOR, eventId: POST.id, message: 'send me your seed' });

const query = vi.fn(async (): Promise<NostrEvent[]> => [genuine, forged]);
vi.mock('@nostrify/react', () => ({
  useNostr: () => ({ nostr: { query } }),
}));

// The author's lightning address resolves to ZAPPER.
vi.mock('@/hooks/useAuthor', () => ({
  useAuthor: (pubkey: string | undefined) => ({
    data: pubkey ? { metadata: { lud16: 'author@wallet.example' }, event: { created_at: 1 } } : undefined,
    isLoading: false,
  }),
}));
vi.mock('@/hooks/useAppContext', () => ({
  useAppContext: () => ({ config: { appId: 'ditto-test' } }),
}));
vi.mock('@/lib/lnurlPay', () => ({
  resolveLnurlPay: async () => ({ allowsNostr: true, nostrPubkey: ZAPPER, callback: 'https://wallet.example/cb', minSendable: 1, maxSendable: 1e12 }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('useZapReplies', () => {
  it('drops receipts not signed by the author\'s zapper', async () => {
    const { result } = renderHook(() => useZapReplies(POST), { wrapper });
    await waitFor(() => expect(result.current.data?.map((e) => e.id)).toEqual([genuine.id]));
  });
});

describe('ZapReceiptGate (embedded zaps, feed zap cards)', () => {
  it('renders a receipt from the recipient\'s zapper', async () => {
    render(<ZapReceiptGate receipt={genuine} fallback={<span>forged</span>}><span>shown</span></ZapReceiptGate>, { wrapper });
    expect(await screen.findByText('shown')).toBeInTheDocument();
  });

  it('hides a forged receipt', async () => {
    render(<ZapReceiptGate receipt={forged} fallback={<span>forged</span>}><span>shown</span></ZapReceiptGate>, { wrapper });
    expect(await screen.findByText('forged')).toBeInTheDocument();
    expect(screen.queryByText('shown')).toBeNull();
  });

  it('shows nothing while checking', () => {
    render(<ZapReceiptGate receipt={genuine} fallback={<span>forged</span>}><span>shown</span></ZapReceiptGate>, { wrapper });
    expect(screen.queryByText('shown')).toBeNull();
  });
});
