// Which Nostr account goes with each Ankh account on this device. That they're
// the same person is public, in a record of the Ankh account's (see
// `useNostrLinks`). What's kept here is only what this device does with it.

import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'ankh:nostr-accounts';

export interface NostrAccountOf {
  pubkey: string;
  /** Whether what's posted on the network that's in front is copied to the other. */
  post: boolean;
  /** It's made from the Ankh account's secret, and Ditto logged in to it, so it goes when that account does. */
  derived?: boolean;
  /**
   * The Ankh profile says what this account's does, as of then: when that was
   * published, in seconds. It's kept so until the Ankh one is changed by itself.
   */
  profileOf?: number;
}

type Accounts = Readonly<Record<string, NostrAccountOf>>;

function parse(json: string | null): Accounts {
  try {
    const all: unknown = JSON.parse(json ?? '{}');
    if (typeof all !== 'object' || all === null) return {};
    return Object.fromEntries(Object.entries(all).filter(([, a]) => typeof (a as NostrAccountOf | null)?.pubkey === 'string'));
  } catch {
    return {};
  }
}

function read(): Accounts {
  try {
    return parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return {};
  }
}

let accounts = read();
const listeners = new Set<() => void>();

function set(next: Accounts): void {
  accounts = next;
  for (const listener of listeners) listener();
}

export const nostrAccountOf = (identity: string): NostrAccountOf | undefined => accounts[identity];

/** Sets the Nostr account of an Ankh one, or forgets it. */
export function setNostrAccountOf(identity: string, account: NostrAccountOf | undefined): void {
  const { [identity]: _before, ...rest } = accounts;
  const next = account ? { ...rest, [identity]: account } : rest;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Then it's only for now.
  }
  set(next);
}

const subscribe = (listener: () => void) => {
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) set(parse(e.newValue));
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
};

export function useNostrAccounts(): Accounts {
  return useSyncExternalStore(subscribe, () => accounts, () => accounts);
}
