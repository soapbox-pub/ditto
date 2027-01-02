// Who's reading, and from which relays.

import { useEffect } from 'react';

import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';

import { loadAnkhAccounts, useAnkhAccounts, type Protocol } from '../accounts';
import type { AnkhAccount } from '../engine/types';
import { useNostrAccounts } from '../nostrAccounts';

/** The relays that Ditto reads Ankh from and publishes to, in order of preference. */
export function useAnkhRelays(): string[] {
  return useAppContext().config.ankhRelays;
}

/**
 * The Ankh account in use, if there is one. While a Nostr account is in front,
 * that's the one that it's linked to: any other here is someone else, who can be
 * switched to.
 */
export function useAnkhUser(): { me: string | undefined; account: AnkhAccount | undefined; ready: boolean } {
  const { accounts, front, ready } = useAnkhAccounts();
  const { user } = useCurrentUser();
  const nostrAccounts = useNostrAccounts();
  useEffect(() => void loadAnkhAccounts(), []);
  const account = front === 'nostr' && user ? accounts.find((a) => nostrAccounts[a.identity]?.pubkey === user.pubkey) : accounts[0];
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

/**
 * The Ankh accounts that are someone else than whoever is in front. While that's
 * a Nostr account, those that go with one here aren't, but only that person's
 * presence on another network.
 */
export function useOtherAnkhAccounts(): AnkhAccount[] {
  const { accounts } = useAnkhAccounts();
  const front = useFrontProtocol();
  const { users } = useCurrentUser();
  const nostrAccounts = useNostrAccounts();
  if (front === 'ankh') return accounts.slice(1);
  return accounts.filter((a) => !users.some((u) => u.pubkey === nostrAccounts[a.identity]?.pubkey));
}
