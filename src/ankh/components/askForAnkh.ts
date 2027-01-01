// Any button that needs an Ankh account opens one dialog, which AnkhHost shows
// wherever the button was: to join Ankh for whoever is on Nostr, and otherwise to
// log in.

import { useSyncExternalStore } from 'react';

/** Whether what the user wanted to do needs an account, or they were only offered one. */
type Asking = 'needed' | 'offered';

let asking: Asking | undefined;
const listeners = new Set<() => void>();

function set(next: Asking | undefined): void {
  asking = next;
  for (const listener of listeners) listener();
}

/** Asks for an Ankh account, as what the user wanted to do needs one. */
export const askForAnkh = (): void => set('needed');
/** The same, for whoever went looking for it. */
export const offerAnkh = (): void => set('offered');
export const stopAskingForAnkh = (): void => set(undefined);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useAskingForAnkh = (): Asking | undefined => useSyncExternalStore(subscribe, () => asking, () => undefined);
