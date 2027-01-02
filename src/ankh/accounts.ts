// The Ankh accounts logged in on this device. They are kept apart from Nostr's
// logins: neither knows of the other, and either may be there alone.

import { SIGNING_KEY_KIND } from '@ankh-protocol/ankh/kinds';
import { useSyncExternalStore } from 'react';

import { secureStorage } from '@/lib/secureStorage';

import { engine } from './engine';
import type { AnkhAccount } from './engine/types';
import { askExtension } from './extension';
import { relayUrlNow } from './lib/relayUrls';
import { nostrAccountOf } from './nostrAccounts';

/** Secure storage on phones, and localStorage on the web, as with Nostr's keys. */
const STORAGE_KEY = 'ankh:accounts';
/** Which protocol's account is in front, where only one can be. */
const FRONT_KEY = 'ditto:front-protocol';

export type Protocol = 'ankh' | 'nostr';

/**
 * The protocol that comes first wherever Ditto has to pick one: logging in,
 * signing up, and what's listed above the other. The other one is a smaller
 * choice in the same places. Changing this is all it takes to swap them.
 */
export const MAIN_PROTOCOL = 'nostr' as Protocol;

interface State {
  /** The one in use is first. */
  accounts: AnkhAccount[];
  front: Protocol;
  /** Whether the accounts have been read from storage. */
  ready: boolean;
}

let state: State = { accounts: [], front: keptFront() ?? MAIN_PROTOCOL, ready: false };
const listeners = new Set<() => void>();

/** What was brought to the front on this device, if anything was. */
function keptFront(): Protocol | undefined {
  try {
    const kept = localStorage.getItem(FRONT_KEY);
    return kept === 'ankh' || kept === 'nostr' ? kept : undefined;
  } catch {
    return undefined;
  }
}

function set(next: Partial<State>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

/** The connection to a signer elsewhere names relays, whose URLs were written another way. */
const withRelaysNow = (a: AnkhAccount): AnkhAccount =>
  a.via === 'remote' ? { ...a, connection: { ...a.connection, relays: a.connection.relays.map(relayUrlNow) } } : a;

function parse(json: string | null): AnkhAccount[] {
  if (!json) return [];
  try {
    const list: unknown = JSON.parse(json);
    return Array.isArray(list) ? list.filter((a): a is AnkhAccount => typeof a?.identity === 'string' && typeof a?.keyRecord === 'object').map(withRelaysNow) : [];
  } catch {
    return [];
  }
}

async function keep(accounts: AnkhAccount[]): Promise<void> {
  set({ accounts });
  void engine.hold(accounts).catch(() => {});
  if (accounts.length > 0) await secureStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
  else await secureStorage.removeItem(STORAGE_KEY);
}

/**
 * Accounts from before a change to Ankh, whose keys were issued by a kind that
 * no relay takes now. One with its secret here gets a new key. A signer
 * elsewhere has to be asked again, so one of those is logged out.
 */
async function renewed(accounts: AnkhAccount[]): Promise<AnkhAccount[]> {
  const all = await Promise.all(accounts.map(async (a) => {
    if (a.keyRecord.kind === SIGNING_KEY_KIND) return a;
    return a.via === 'here' ? engine.renew(a).catch(() => a) : undefined;
  }));
  return all.filter((a) => a !== undefined);
}

let loading: Promise<void> | undefined;

/** Reads the accounts, once. */
export function loadAnkhAccounts(): Promise<void> {
  loading ??= (async () => {
    const stored = parse(await secureStorage.getItem(STORAGE_KEY).catch(() => null));
    const accounts = await renewed(stored);
    // The worker starts only if there's something for it to hold.
    if (accounts.some((a, i) => a !== stored[i]) || accounts.length !== stored.length) await keep(accounts).catch(() => {});
    else if (accounts.length > 0) void engine.hold(accounts).catch(() => {});
    engine.onConnection((identity, connection) => {
      void keep(state.accounts.map((a) => (a.identity === identity && a.via === 'remote' ? { ...a, connection } : a)));
    });
    engine.onKeyRecord((identity, keyRecord) => {
      void keep(state.accounts.map((a) => (a.identity === identity && (a.via === 'remote' || a.via === 'extension') ? { ...a, keyRecord } : a)));
    });
    // Ankh was in front without a note of it when it was the main protocol, and
    // whoever used it that way still does.
    if (accounts.length > 0 && !keptFront()) bringToFront('ankh');
    set({ accounts, ready: true });

    // Another tab logged in, out, or into another account.
    window.addEventListener('storage', (e) => {
      if (e.key !== STORAGE_KEY) return;
      const accounts = parse(e.newValue);
      set({ accounts });
      void engine.hold(accounts).catch(() => {});
    });
  })();
  return loading;
}

/** Lets a signer elsewhere know that its account isn't used here any more. */
function release(account: AnkhAccount): void {
  if (account.via === 'remote') void engine.disconnect(account).catch(() => {});
  if (account.via === 'extension') void askExtension({ method: 'disconnect', params: { identity: account.identity } });
}

/**
 * Logs in to an account, or makes one that's here already the one in use. With
 * Nostr as `front`, it's there for the Nostr account that it's linked to, which
 * stays the one in use. One whose secret is here stays as it is if only a key or
 * a signer of it comes after: this may be the only copy of the secret, and it
 * can do all they can.
 */
export async function addAnkhAccount(added: AnkhAccount, front: Protocol = 'ankh'): Promise<void> {
  const before = state.accounts.find((a) => a.identity === added.identity);
  const account = before?.via === 'here' && added.via !== 'here' ? before : added;
  if (account !== added) release(added);
  // Connecting to the extension again is the same connection, and not one to end.
  else if (before?.via === 'extension' && added.via !== 'extension') release(before);
  bringToFront(front);
  await keep([account, ...state.accounts.filter((a) => a.identity !== account.identity)]);
}

export async function switchAnkhAccount(identity: string): Promise<void> {
  const account = state.accounts.find((a) => a.identity === identity);
  if (account) await addAnkhAccount(account);
}

export async function markSecretSaved(identity: string): Promise<void> {
  await keep(state.accounts.map((a) => (a.identity === identity && a.via === 'here' ? { ...a, saved: true } : a)));
}

/** Keeps a newer version of the record of an account's key. */
export async function keepKeyRecord({ identity, keyRecord }: AnkhAccount): Promise<void> {
  await keep(state.accounts.map((a) => (a.identity === identity && a.keyRecord.slot === keyRecord.slot ? { ...a, keyRecord } : a)));
}

/** Those here that go with a Nostr account. */
export const ankhAccountsWith = (pubkey: string): string[] =>
  state.accounts.map((a) => a.identity).filter((identity) => nostrAccountOf(identity)?.pubkey === pubkey);

export async function removeAnkhAccount(identity: string): Promise<void> {
  const account = state.accounts.find((a) => a.identity === identity);
  if (account) release(account);
  await keep(state.accounts.filter((a) => a.identity !== identity));
}

export function bringToFront(front: Protocol): void {
  // It's kept even if it's in front already, as that may only be by default.
  try {
    localStorage.setItem(FRONT_KEY, front);
  } catch {
    // Then it's only for now.
  }
  if (state.front !== front) set({ front });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useAnkhAccounts(): State {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
