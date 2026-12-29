// The one way a "Log out" button removes an Ankh account: AnkhLogoutGuard
// answers, and first asks for the secret to be saved if it hasn't been.

import { useSyncExternalStore } from 'react';

let leaving: string | undefined;
const listeners = new Set<() => void>();

export function leaveAnkh(identity: string | undefined): void {
  leaving = identity;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The account that's about to be logged out. */
export const useLeaving = (): string | undefined => useSyncExternalStore(subscribe, () => leaving, () => undefined);
