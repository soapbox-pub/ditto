import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import * as nip19 from '@/lib/nip19';

import { useRecipientIdentity } from './useRecipientIdentity';

const verify = vi.fn();

vi.mock('@/hooks/useNip05Verify', () => ({
  useNip05Verify: (nip05: string | undefined, pubkey: string | undefined) => verify(nip05, pubkey),
}));

const PUBKEY = 'b'.repeat(64);
const npub = nip19.npubEncode(PUBKEY);

describe('useRecipientIdentity', () => {
  beforeEach(() => verify.mockReset());

  it('shows a verified NIP-05 address', () => {
    verify.mockReturnValue({ data: true, isPending: false });
    const { result } = renderHook(() => useRecipientIdentity('_@example.com', PUBKEY));
    expect(result.current).toEqual({ text: 'example.com', verified: true });
  });

  it('falls back to a shortened npub when the claim does not verify', () => {
    verify.mockReturnValue({ data: false, isPending: false });
    const { result } = renderHook(() => useRecipientIdentity('jack@cash.app', PUBKEY));
    expect(result.current.verified).toBe(false);
    expect(result.current.text).not.toContain('cash.app');
    expect(result.current.text.startsWith(npub.slice(0, 12))).toBe(true);
    expect(result.current.text.endsWith(npub.slice(-6))).toBe(true);
  });

  it('shows the npub while verification is pending', () => {
    verify.mockReturnValue({ data: false, isPending: true });
    const { result } = renderHook(() => useRecipientIdentity('alice@example.com', PUBKEY));
    expect(result.current.text).not.toContain('example.com');
  });

  it('does not verify a malformed pubkey', () => {
    verify.mockReturnValue({ data: false, isPending: false });
    const { result } = renderHook(() => useRecipientIdentity('alice@example.com', 'nope'));
    expect(verify).toHaveBeenCalledWith(undefined, undefined);
    expect(result.current.text).toBe('');
  });
});
