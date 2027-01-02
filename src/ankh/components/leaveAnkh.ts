// The one way that an Ankh account is logged out: AnkhLogoutGuard answers, and
// first asks for the secret to be saved if it hasn't been.

import { useSyncExternalStore } from 'react';

interface Leaving {
  identity: string;
  done(hasLeft: boolean): void;
}

let leaving: Leaving | undefined;
const listeners = new Set<() => void>();

function set(next: Leaving | undefined): void {
  leaving = next;
  for (const listener of listeners) listener();
}

/** Settles on whether it was logged out, which the user may have thought better of. */
export function leaveAnkh(identity: string): Promise<boolean> {
  leaving?.done(false);
  return new Promise((resolve) => {
    set({
      identity,
      done(hasLeft) {
        set(undefined);
        resolve(hasLeft);
      },
    });
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The account that's about to be logged out. */
export const useLeaving = (): Leaving | undefined => useSyncExternalStore(subscribe, () => leaving, () => undefined);
