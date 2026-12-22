import { createContext, useContext } from 'react';

/**
 * Set by `ZapReceiptGate` around a zap receipt it lets through as
 * `unverified`: one that can't be checked against a lightning provider of
 * the recipient's. Cards that show a receipt's sender or amount read it to
 * label them as unverified.
 */
export const UnverifiedZapContext = createContext(false);

/** Whether the zap receipt being rendered is unverified (see `UnverifiedZapContext`). */
export function useIsUnverifiedZap(): boolean {
  return useContext(UnverifiedZapContext);
}
