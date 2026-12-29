// Who's reading, and from which relays.

import { useEffect } from 'react';

import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';

import { loadAnkhAccounts, useAnkhAccounts, type Protocol } from '../accounts';
import type { AnkhAccount } from '../engine/types';

/** The relays that Ditto reads Ankh from and publishes to, in order of preference. */
export function useAnkhRelays(): string[] {
  return useAppContext().config.ankhRelays;
}

/** The Ankh account in use, if one is logged in, whether or not a Nostr one is too. */
export function useAnkhUser(): { me: string | undefined; account: AnkhAccount | undefined; ready: boolean } {
  const { accounts, ready } = useAnkhAccounts();
  useEffect(() => void loadAnkhAccounts(), []);
  const account = accounts[0];
  return { me: account?.identity, account, ready };
}

/**
 * The protocol whose account is in front: whose picture is in the sidebar, and
 * which the composer starts with. Undefined when nobody is logged in.
 */
export function useFrontProtocol(): Protocol | undefined {
  const { accounts, front } = useAnkhAccounts();
  const { user } = useCurrentUser();
  if (accounts.length > 0 && (front === 'ankh' || !user)) return 'ankh';
  return user ? 'nostr' : undefined;
}
