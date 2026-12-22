import type { NostrEvent } from '@nostrify/nostrify';

import { onchainZapAmountFor, useVerifiedOnchainZap } from '@/hooks/useOnchainZaps';
import { getZapAmountSats } from '@/lib/zapHelpers';

/**
 * The amount a zap may be shown with, in sats, for either rail:
 *
 * - Kind 9735: the receipt's amount (its signer is checked separately, by
 *   `ZapReceiptGate` / `useZapReceiptCheck`).
 * - Kind 8333: only what the transaction is verified to pay (capped at the
 *   claim), never the self-reported `amount` tag. `undefined` while it's
 *   being verified, 0 if verification failed. With `recipient`, only the
 *   share paid to that recipient's derived address.
 *
 * Anything else is 0.
 */
export function useZapAmountSats(event: NostrEvent | undefined, recipient?: string): number | undefined {
  const verified = useVerifiedOnchainZap(event?.kind === 8333 ? event : undefined);
  if (!event) return 0;
  if (event.kind !== 8333) return getZapAmountSats(event);
  if (verified === undefined) return undefined;
  return verified ? onchainZapAmountFor(verified, recipient) : 0;
}
