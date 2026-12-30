import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { NostrEvent } from '@nostrify/nostrify';
import * as nip19 from '@/lib/nip19';

import { TestApp } from '@/test/TestApp';
import { ZapDialogImpl } from './ZapDialogImpl';

const ME = 'a'.repeat(64);
const PUBLISHER = 'b'.repeat(64);
const HOST = 'c'.repeat(64);

vi.mock('@/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { pubkey: ME, signer: {} }, users: [] }),
}));

vi.mock('@/hooks/useAuthor', () => ({
  useAuthor: (pubkey: string | undefined) => ({
    data: pubkey === PUBLISHER ? { metadata: { name: 'Mallory Streams', nip05: 'famous@streamer.example' } } : undefined,
    isLoading: false,
  }),
}));

vi.mock('@/hooks/useNip05Verify', () => ({
  useNip05Verify: () => ({ data: false, isPending: false }),
}));

describe('ZapDialogImpl recipient', () => {
  it('names the pubkey that will be paid, not a tagged host', async () => {
    const event: NostrEvent = {
      id: '0'.repeat(64),
      pubkey: PUBLISHER,
      kind: 30311,
      created_at: 1,
      content: '',
      tags: [['d', 'show'], ['title', 'Famous Streamer LIVE'], ['p', HOST, '', 'host']],
      sig: 'f'.repeat(128),
    };
    render(<TestApp><ZapDialogImpl target={event} open onOpenChange={() => {}} /></TestApp>);

    const row = await screen.findByTestId('zap-recipient');
    expect(row).toHaveTextContent('To');
    expect(screen.getByTestId('zap-recipient-name')).toHaveTextContent('Mallory Streams');
    // Unverified NIP-05 isn't shown; the npub is.
    expect(row).not.toHaveTextContent('famous@streamer.example');
    expect(row).toHaveTextContent(nip19.npubEncode(PUBLISHER).slice(0, 12));
  });
});
