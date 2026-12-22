import { verifyEvent } from 'nostr-tools/pure';
import type { NostrEvent } from '@nostrify/nostrify';

import { decodeBolt11 } from '@/lib/bolt11';
import { isNostrId } from '@/lib/nostrId';

function tagValue(tags: string[][], name: string): string | undefined {
  return tags.find(([n]) => n === name)?.[1];
}

/**
 * Check that a kind 9735 zap receipt is internally consistent (NIP-57
 * Appendix F), so its sender, recipient and amount can be trusted as far as
 * the receipt's signer can be:
 *
 * - `description` is a validly signed kind 9734 zap request, whose author is
 *   the sender.
 * - The `bolt11` invoice decodes and has an amount, which is the amount
 *   the receipt is for. Its description hash and the request's `amount` tag
 *   aren't compared with it: widely used providers hash a different
 *   serialization of the request than the one they embed, or add fees to
 *   the invoice, so those checks reject real zaps.
 * - The receipt's `P`, `p` and `e` tags match the request's author, recipient
 *   and target.
 *
 * This doesn't prove the invoice was paid, or that the receipt came from the
 * recipient's LNURL server. For that, compare `event.pubkey` with the
 * `nostrPubkey` their LNURL endpoint advertises.
 */
export function isValidZapReceipt(event: NostrEvent): boolean {
  if (event.kind !== 9735) return false;

  const description = tagValue(event.tags, 'description');
  if (!description) return false;

  let request: NostrEvent;
  try {
    request = JSON.parse(description);
  } catch {
    return false;
  }
  if (!request || typeof request !== 'object' || request.kind !== 9734) return false;
  if (!Array.isArray(request.tags) || !isNostrId(request.pubkey)) return false;
  try {
    if (!verifyEvent(request)) return false;
  } catch {
    return false;
  }

  if (!zapReceiptAmountMsat(event)) return false;

  const sender = tagValue(event.tags, 'P');
  if (sender !== undefined && sender !== request.pubkey) return false;

  const recipient = tagValue(request.tags, 'p');
  if (!recipient || tagValue(event.tags, 'p') !== recipient) return false;

  const target = tagValue(request.tags, 'e');
  if (target !== undefined && tagValue(event.tags, 'e') !== target) return false;

  return true;
}

/**
 * The amount a zap receipt is for, in millisats: the amount of its `bolt11`
 * invoice. Returns 0 if the invoice is missing, malformed or amountless.
 */
export function zapReceiptAmountMsat(event: NostrEvent): number {
  const bolt11 = tagValue(event.tags, 'bolt11');
  if (!bolt11) return 0;
  try {
    return decodeBolt11(bolt11).amountMsat ?? 0;
  } catch {
    return 0;
  }
}

/**
 * What a zap receipt is, as far as this app can tell:
 *
 * - `genuine`: well-formed, and signed by one of the recipient's lightning
 *   providers.
 * - `unverified`: well-formed, but there's no provider to check it against
 *   (no lightning address, endpoint unreachable, zaps not supported), or
 *   it's signed by an unknown key but older than the recipient's current
 *   profile, so possibly from a provider they used before. Shown only with
 *   a label saying so, never counted in a total or as new.
 * - `forged`: malformed, dated before the event it zaps, or signed by a key
 *   that isn't the recipient's provider. Never shown, counted or notified.
 * - `pending`: still finding out who the recipient's provider is. Treated
 *   like `forged` until it settles, so a forged zap never flashes in.
 */
export type ZapReceiptVerdict = 'genuine' | 'unverified' | 'forged' | 'pending';

export interface ZapperState {
  /** The recipient's known zapper pubkeys, or undefined if none are known. */
  zappers: ReadonlySet<string> | undefined;
  /** Whether the recipient's profile or LNURL endpoints are still loading. */
  pending: boolean;
  /** `created_at` of the recipient's current profile. */
  profileCreatedAt: number | undefined;
}

/**
 * The single check every place that shows, counts or notifies a zap receipt
 * uses. Anyone can sign a kind 9735, so on top of the receipt being
 * internally consistent ({@link isValidZapReceipt}) it must be signed by the
 * `nostrPubkey` the recipient's LNURL endpoint advertises (NIP-57). When the
 * zapped event is known (`target`), a receipt dated before it is `forged`:
 * nothing can be zapped before it exists. Non-receipts are always `genuine`.
 */
export function judgeZapReceipt(
  event: NostrEvent,
  state: ZapperState,
  target?: { created_at: number },
): ZapReceiptVerdict {
  if (event.kind !== 9735) return 'genuine';
  if (!isValidZapReceipt(event)) return 'forged';
  if (target && event.created_at < target.created_at) return 'forged';
  if (state.pending) return 'pending';
  if (!state.zappers || state.zappers.size === 0) return 'unverified';
  if (state.zappers.has(event.pubkey)) return 'genuine';
  return state.profileCreatedAt !== undefined && event.created_at < state.profileCreatedAt ? 'unverified' : 'forged';
}

/** Whether a verdict lets a receipt be displayed (genuine, or labelled unverified). */
export function isDisplayableZap(verdict: ZapReceiptVerdict): boolean {
  return verdict === 'genuine' || verdict === 'unverified';
}

/** Whether a verdict lets a receipt count toward a zap total: only `genuine`. */
export function isCountableZap(verdict: ZapReceiptVerdict): boolean {
  return verdict === 'genuine';
}

/** The recipient a zap receipt pays: its `p` tag, if well-formed. */
export function zapReceiptRecipient(event: NostrEvent): string | undefined {
  const p = tagValue(event.tags, 'p');
  return p && isNostrId(p) ? p : undefined;
}
