import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { NostrEvent } from '@nostrify/nostrify';
import { schnorr } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { generateSecretKey, getPublicKey } from 'nostr-tools';

import { TestApp } from '@/test/TestApp';
import { getProvenParticipants, parseLiveParticipants } from '@/lib/liveActivityParticipants';
import { StreamAuthorRow } from './LiveStreamPage';

const publisherSk = generateSecretKey();
const hostSk = generateSecretKey();
const PUBLISHER = getPublicKey(publisherSk);
const HOST = getPublicKey(hostSk);

const names: Record<string, string> = { [PUBLISHER]: 'Mallory Streams', [HOST]: 'Famous Streamer' };

vi.mock('@/hooks/useAuthor', () => ({
  useAuthor: (pubkey: string | undefined) => ({
    data: pubkey ? { metadata: { name: names[pubkey] } } : undefined,
    isLoading: false,
  }),
}));

function stream(tags: string[][]): NostrEvent {
  return { id: '0'.repeat(64), pubkey: PUBLISHER, kind: 30311, created_at: 1, content: '', tags: [['d', 'show'], ...tags], sig: 'f'.repeat(128) };
}

function proof(): string {
  return bytesToHex(schnorr.sign(sha256(new TextEncoder().encode(`30311:${PUBLISHER}:show`)), hostSk));
}

describe('StreamAuthorRow', () => {
  it('shows the publisher, not an unproven host', async () => {
    const event = stream([['p', HOST, '', 'host']]);
    render(<TestApp><StreamAuthorRow event={event} participants={parseLiveParticipants(event)} /></TestApp>);

    expect(await screen.findByTestId('stream-publisher')).toHaveTextContent('Mallory Streams');
    expect(screen.queryByText(/Famous Streamer/)).toBeNull();
    expect(screen.queryByTestId('stream-host')).toBeNull();
  });

  it('shows a proven host beside the publisher', async () => {
    const event = stream([['p', HOST, '', 'host', proof()]]);
    render(<TestApp><StreamAuthorRow event={event} participants={getProvenParticipants(event)} /></TestApp>);

    expect(await screen.findByTestId('stream-publisher')).toHaveTextContent('Mallory Streams');
    expect(screen.getByTestId('stream-host')).toHaveTextContent('with @Famous Streamer');
  });
});
