import type { NostrEvent } from '@nostrify/nostrify';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { useAppContext } from '@/hooks/useAppContext';
import { useAuthor } from '@/hooks/useAuthor';
import { resolveLnurlPay, type LnurlSource } from '@/lib/lnurlPay';
import { isNostrId } from '@/lib/nostrId';
import { getStorageKey } from '@/lib/storageKey';
import { judgeZapReceipt, zapReceiptRecipient, type ZapReceiptVerdict } from '@/lib/zapReceipt';

export type { ZapReceiptVerdict } from '@/lib/zapReceipt';

/** Resolve the zapper pubkey a single payment pointer advertises, if any. */
async function resolveZapper(source: LnurlSource, signal: AbortSignal): Promise<string | null> {
  const params = await resolveLnurlPay(source, AbortSignal.any([signal, AbortSignal.timeout(8000)]));
  return params.allowsNostr && isNostrId(params.nostrPubkey) ? params.nostrPubkey : null;
}

function knownZappersKey(appId: string, pubkey: string): string {
  return getStorageKey(appId, `known-zappers:${pubkey}`);
}

/** The zapper pubkeys this device has seen for `pubkey`'s lightning providers. */
export function getKnownZappers(appId: string, pubkey: string): string[] {
  return readKnownZappers(knownZappersKey(appId, pubkey));
}

function readKnownZappers(key: string): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string' && isNostrId(v)) : [];
  } catch {
    return [];
  }
}

/**
 * A check for whether a kind 9735 zap receipt to `pubkey` was signed by one
 * of their lightning providers. Anyone can sign a kind 9735, so a genuine
 * receipt is one signed by the `nostrPubkey` a provider advertises (NIP-57).
 *
 * - Both `lud16` and `lud06` are resolved, since clients zap through either.
 * - Providers seen before are remembered on this device, so switching
 *   provider doesn't hide the zaps received through the old one.
 * - Receipts from an unknown signer that predate the current profile are
 *   `unverified`: they may come from a provider in use before it that this
 *   device never saw, but `created_at` is chosen by whoever signs the
 *   receipt, so they must be shown as such and never count as unread.
 *   Newer ones are `forged`.
 *
 * Receipts are `pending` while the recipient's profile and LNURL endpoints
 * load. If there's no provider to check against right now (no lightning
 * address, endpoint unreachable, or zaps not supported), the providers this
 * device remembers for them still apply; with none, every receipt is
 * `unverified`. Malformed receipts, and receipts dated before the `target`
 * they zap, are `forged`. Non-zap events are always `genuine`.
 * `key` changes whenever the check does, for query keys.
 */
export function useZapReceiptCheck(pubkey: string | undefined): {
  checkZap: (event: NostrEvent, target?: { created_at: number }) => ZapReceiptVerdict;
  key: string;
  /** Every zapper pubkey known for `pubkey` (current and remembered), once resolved. */
  zappers: string[] | undefined;
  /** Whether the profile or LNURL lookups are still running. */
  pending: boolean;
} {
  const { config } = useAppContext();
  const author = useAuthor(pubkey);
  const lud16 = author.data?.metadata?.lud16;
  const lud06 = author.data?.metadata?.lud06;
  const profileCreatedAt = author.data?.event?.created_at;

  const { data: zappers, isPending: zappersPending } = useQuery({
    queryKey: ['lnurl-zappers', pubkey ?? '', lud16 ?? '', lud06 ?? ''],
    enabled: !!pubkey && !!(lud16 || lud06),
    staleTime: 60 * 60 * 1000,
    retry: false,
    queryFn: async ({ signal }) => {
      const sources: LnurlSource[] = [];
      if (lud16) sources.push({ lud16 });
      if (lud06) sources.push({ lud06 });
      const results = await Promise.allSettled(sources.map((source) => resolveZapper(source, signal)));
      const current = results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
      if (!pubkey) return null;

      // Remember every provider seen for this account, so their receipts
      // stay valid after a switch (or while the current one is unreachable).
      const key = knownZappersKey(config.appId, pubkey);
      const remembered = readKnownZappers(key);
      if (!current.length) return remembered.length ? remembered : null;
      const known = [...new Set([...remembered, ...current])];
      try {
        localStorage.setItem(key, JSON.stringify(known));
      } catch {
        // Non-critical — the current providers still apply.
      }
      return known;
    },
  });

  const lookupEnabled = !!pubkey && !!(lud16 || lud06);

  // With no lightning address to look up, the providers this device saw for
  // them before are all there is to check against.
  const rememberedZappers = useMemo(
    () => (pubkey && !lookupEnabled && !author.isLoading ? getKnownZappers(config.appId, pubkey) : []),
    [pubkey, lookupEnabled, author.isLoading, config.appId],
  );
  const effectiveZappers = lookupEnabled ? zappers : rememberedZappers.length ? rememberedZappers : null;
  const zapperSet = useMemo(() => (effectiveZappers ? new Set(effectiveZappers) : undefined), [effectiveZappers]);

  const pending = !!pubkey && (author.isLoading || (lookupEnabled && zappersPending));

  const checkZap = useCallback(
    (event: NostrEvent, target?: { created_at: number }): ZapReceiptVerdict =>
      judgeZapReceipt(event, { zappers: zapperSet, pending, profileCreatedAt }, target),
    [zapperSet, pending, profileCreatedAt],
  );

  const key = pending
    ? 'pending'
    : effectiveZappers ? `${effectiveZappers.slice().sort().join(',')}@${profileCreatedAt ?? 0}` : 'none';

  return { checkZap, key, zappers: effectiveZappers ?? undefined, pending };
}

/**
 * The verdict on one zap receipt, checked against the provider of the
 * recipient it names. For cards that show a single receipt (feed zaps,
 * embeds, the receipt's own page).
 */
export function useZapReceiptVerdict(
  event: NostrEvent | undefined,
  target?: { created_at: number },
): ZapReceiptVerdict {
  const recipient = event?.kind === 9735 ? zapReceiptRecipient(event) : undefined;
  const { checkZap } = useZapReceiptCheck(recipient);
  if (!event) return 'pending';
  if (event.kind !== 9735) return 'genuine';
  if (!recipient) return 'forged';
  return checkZap(event, target);
}
