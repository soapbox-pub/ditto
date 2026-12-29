// Any button that needs an Ankh account opens one login dialog, which
// AnkhLoginHost shows wherever the button was.

import { useSyncExternalStore } from 'react';

let open = false;
const listeners = new Set<() => void>();

function set(next: boolean): void {
  open = next;
  for (const listener of listeners) listener();
}

/** Asks the user to log in to Ankh, as what they wanted to do needs it. */
export const askForAnkh = (): void => set(true);
export const stopAskingForAnkh = (): void => set(false);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useAskingForAnkh = (): boolean => useSyncExternalStore(subscribe, () => open, () => false);
