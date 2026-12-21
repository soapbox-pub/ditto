import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

import { TestApp } from '@/test/TestApp';
import { ProfileCard } from './ProfileCard';

const verify = vi.fn();

vi.mock('@/hooks/useNip05Verify', () => ({
  useNip05Verify: (nip05: string | undefined, pubkey: string | undefined) => verify(nip05, pubkey),
}));

// No relay traffic for the card's badge row.
vi.mock('@/hooks/useProfileBadges', () => ({
  useProfileBadges: () => ({ refs: [], isLoading: false }),
}));

const PUBKEY = 'a'.repeat(64);

describe('ProfileCard NIP-05', () => {
  beforeEach(() => verify.mockReset());

  it('shows the check only when the identifier verifies against the pubkey', async () => {
    verify.mockReturnValue({ data: true, isPending: false });
    render(<TestApp><ProfileCard pubkey={PUBKEY} metadata={{ name: 'Alice', nip05: 'alice@example.com' }} /></TestApp>);

    expect(await screen.findByText('alice@example.com')).toBeInTheDocument();
    expect(verify).toHaveBeenCalledWith('alice@example.com', PUBKEY);
    expect(screen.getByTestId('nip05-verified-check')).toBeInTheDocument();
  });

  it('renders an unverified identifier as plain text with no check', async () => {
    verify.mockReturnValue({ data: false, isPending: false });
    render(<TestApp><ProfileCard pubkey={PUBKEY} metadata={{ name: 'Mallory', nip05: 'jack@cash.app' }} /></TestApp>);

    expect(await screen.findByText('jack@cash.app')).toBeInTheDocument();
    expect(screen.queryByTestId('nip05-verified-check')).toBeNull();
  });

  it('shows no check while verification is pending', async () => {
    verify.mockReturnValue({ data: false, isPending: true });
    render(<TestApp><ProfileCard pubkey={PUBKEY} metadata={{ name: 'Alice', nip05: 'alice@example.com' }} /></TestApp>);

    expect(await screen.findByText('alice@example.com')).toBeInTheDocument();
    expect(screen.queryByTestId('nip05-verified-check')).toBeNull();
  });

  it('keeps the row hidden when showNip05 is false', async () => {
    verify.mockReturnValue({ data: true, isPending: false });
    render(<TestApp><ProfileCard pubkey={PUBKEY} metadata={{ name: 'Alice', nip05: 'alice@example.com' }} showNip05={false} /></TestApp>);

    expect(await screen.findByText('Alice')).toBeInTheDocument();
    expect(screen.queryByText('alice@example.com')).toBeNull();
    expect(screen.queryByTestId('nip05-verified-check')).toBeNull();
  });
});
