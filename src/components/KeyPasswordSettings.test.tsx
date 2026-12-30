import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { generateSecretKey, getPublicKey } from 'nostr-tools';
import * as nip19 from '@/lib/nip19';

import { TestApp } from '@/test/TestApp';
import { KeyPasswordSettings } from './KeyPasswordSettings';

const RIGHT = 'correct horse battery staple';
const NCRYPTSEC = 'ncryptsec1existing';

vi.mock('@/lib/ncryptsec', () => ({
  decryptNcryptsec: vi.fn(async (_: string, password: string) => {
    if (password !== RIGHT) throw new Error('wrong');
    return new Uint8Array(32);
  }),
  encryptNcryptsec: vi.fn(async () => 'ncryptsec1new'),
}));

vi.mock('@/lib/keyLock', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/keyLock')>(),
  useRecordedNcryptsec: () => NCRYPTSEC,
  useKeyLocked: () => false,
}));

const sk = generateSecretKey();
const nsec = nip19.nsecEncode(sk);
const pubkey = getPublicKey(sk);

async function openReEncrypt() {
  render(<TestApp><KeyPasswordSettings nsec={nsec} pubkey={pubkey} /></TestApp>);
  fireEvent.click(await screen.findByRole('button', { name: 'Show' }));
  fireEvent.click(screen.getByRole('button', { name: 'Make a new one with a different password' }));
}

describe('KeyPasswordSettings re-encrypt', () => {
  beforeEach(() => vi.clearAllMocks());

  it('asks for the current password before offering a new one', async () => {
    await openReEncrypt();

    expect(screen.getByText('Enter your current password first.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Encrypt key' })).toBeNull();
    expect(screen.queryByPlaceholderText('Confirm password')).toBeNull();
  });

  it('refuses a wrong current password', async () => {
    await openReEncrypt();

    fireEvent.change(screen.getByPlaceholderText("Your backup's password"), { target: { value: 'guess' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('Wrong password.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Encrypt key' })).toBeNull();
  });

  it('opens the new-password form after the right current password', async () => {
    await openReEncrypt();

    fireEvent.change(screen.getByPlaceholderText("Your backup's password"), { target: { value: RIGHT } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Encrypt key' })).toBeInTheDocument());
    expect(screen.getByPlaceholderText('Confirm password')).toBeInTheDocument();
  });
});
