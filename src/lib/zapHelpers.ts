import type { NostrEvent } from '@nostrify/nostrify';
import { extractZapAmount } from '@/hooks/useEventInteractions';

export { getZapSenderPubkey } from '@/lib/zapSender';

/**
 * Extracts the amount in sats of a kind 9735 Lightning zap receipt.
 *
 * The amount may live in (in order) the receipt's `amount` tag
 * (millisats), the embedded zap-request JSON's `amount` tag (millisats),
 * or — as a last resort — encoded inside the `bolt11` invoice itself.
 * Some LNURL providers omit the `amount` tag entirely and rely solely on
 * bolt11, which is why callers that don't fall back to bolt11 will
 * display "X zapped you" with no amount.
 *
 * Kind 8333 on-chain zaps always return 0: their `amount` tag is
 * self-reported by the sender, so the only amount that may be shown or
 * counted is the one verified against the transaction
 * (`useVerifiedOnchainZap`, or `useZapAmountSats` for either kind).
 *
 * Returns 0 when no amount can be determined.
 */
export function getZapAmountSats(event: NostrEvent): number {
  if (event.kind !== 9735) return 0;

  // extractZapAmount returns millisats and already falls back through
  // amount tag → description.tags amount → bolt11 invoice.
  const msats = extractZapAmount(event);
  return Math.floor(msats / 1000);
}

/**
 * Counts unique recipient `p` tags on a zap event. Used to detect
 * multi-recipient kind 8333 batch zaps.
 */
export function countZapRecipients(event: NostrEvent): number {
  const seen = new Set<string>();
  for (const tag of event.tags) {
    if (tag[0] === 'p' && tag[1]) seen.add(tag[1]);
  }
  return seen.size;
}

/**
 * Returns the ID of the target event being zapped/reacted-to/reposted, if
 * any. Reads the first `e` tag, which by convention points at the target.
 */
export function getTargetEventId(event: NostrEvent): string | undefined {
  return event.tags.find(([name]) => name === 'e')?.[1];
}
