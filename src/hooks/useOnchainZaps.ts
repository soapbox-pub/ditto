import { useQueries, useQuery } from '@tanstack/react-query';
import { useNostr } from '@nostrify/react';
import type { NostrEvent, NostrFilter } from '@nostrify/nostrify';

import { fetchTxDetail } from '@/lib/esploraApi';
import { useAppContext } from '@/hooks/useAppContext';
import { isNostrId } from '@/lib/nostrId';
/** A single verified on-chain zap, with the amount that actually paid the recipient on-chain. */
export interface OnchainZapEntry {
  /** The kind 8333 event. */
  event: NostrEvent;
  /** Bitcoin transaction id (lowercase hex). */
  txid: string;
  /**
   * Pubkey of the sender: the 8333 event author, who is only credited when
   * the transaction spends from their derived Taproot address.
   */
  senderPubkey: string;
  /**
   * Pubkey of the primary recipient — the first `p` tag in the event.
   * For multi-recipient zaps, see {@link recipientPubkeys} for the full list.
   */
  recipientPubkey: string;
  /**
   * All recipient pubkeys from the event's `p` tags, in event order.
   * Single-recipient events have one entry; multi-recipient (NIP-BC
   * batch) zaps have many.
   */
  recipientPubkeys: string[];
  /**
   * Verified amount in sats — sum of tx outputs that pay any of the listed
   * recipients' derived Taproot addresses. For multi-recipient events this
   * is the *total* paid across all recipients (matches the `amount` tag
   * semantic in the spec).
   */
  amountSats: number;
  /**
   * Verified amount paid to each listed recipient's derived Taproot address,
   * in sats, capped at {@link amountSats}. Recipients the tx didn't pay are
   * absent.
   */
  amountsByRecipient: Record<string, number>;
  /** Sender's self-reported amount (may differ from verified). */
  claimedAmountSats: number;
  /** Comment from the 8333 event content. */
  comment: string;
  /** Unix timestamp of the 8333 event. */
  createdAt: number;
  /** Whether the Bitcoin tx is confirmed on-chain. */
  confirmed: boolean;
}

/** Parse the txid from a kind 8333 event's `i` tag. Returns null if missing or malformed. */
export function extractOnchainZapTxid(event: NostrEvent): string | null {
  const iTag = event.tags.find(([n, v]) => n === 'i' && typeof v === 'string' && v.startsWith('bitcoin:tx:'));
  if (!iTag?.[1]) return null;
  const txid = iTag[1].slice('bitcoin:tx:'.length).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(txid)) return null;
  return txid;
}

/** Parse the claimed amount (sats) from a kind 8333 event. */
export function extractOnchainZapClaimedAmount(event: NostrEvent): number {
  const tag = event.tags.find(([n]) => n === 'amount');
  if (!tag?.[1]) return 0;
  const n = parseInt(tag[1], 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Parse the **primary** recipient pubkey from a kind 8333 event — the first
 * valid `p` tag. Most rendering code wants this single value (sender X
 * "zapped" recipient Y) and falls back to the avatar-stack treatment only
 * when the event is multi-recipient.
 */
export function extractOnchainZapRecipient(event: NostrEvent): string {
  return extractOnchainZapRecipients(event)[0] ?? '';
}

/**
 * Parse **all** recipient pubkeys from a kind 8333 event's `p` tags, in
 * event order. Malformed hex is dropped — anything that wouldn't be safe
 * to pass to `nostrPubkeyToBitcoinAddress` or `nip19.npubEncode` is
 * filtered at the boundary so downstream renderers can assume the values
 * are well-formed.
 */
export function extractOnchainZapRecipients(event: NostrEvent): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of event.tags) {
    if (tag[0] !== 'p') continue;
    const pk = tag[1];
    if (!pk || !isNostrId(pk)) continue;
    if (seen.has(pk)) continue;
    seen.add(pk);
    out.push(pk);
  }
  return out;
}

/** Where to look for other kind 8333 events naming the same transaction. */
export interface OnchainZapSiblingSource {
  query(filters: NostrFilter[], opts?: { signal?: AbortSignal }): Promise<NostrEvent[]>;
}

/** Whether `a` claims a transaction before `b` does (earliest, then lowest id). */
function claimsFirst(a: NostrEvent, b: NostrEvent): boolean {
  return a.created_at !== b.created_at ? a.created_at < b.created_at : a.id < b.id;
}

/**
 * Verify a kind 8333 on-chain zap event against the Bitcoin blockchain.
 *
 * Per NIP-BC, the verified amount is the sum of tx outputs paying the
 * derived Taproot addresses of **all** listed `p` recipients combined.
 * Self-zaps are rejected (sender appearing in any `p` tag), and outputs
 * paying back to the sender's own address are excluded as change.
 *
 * Anyone can name any transaction in a kind 8333, so the event's author is
 * only credited as the sender when at least one of the transaction's inputs
 * spends from their derived Taproot address; otherwise the event is
 * rejected. And one transaction is one zap: with `siblings`, every other
 * kind 8333 naming the same txid is fetched, and only the first one (by
 * `created_at`, then id) from an author who funded the transaction counts,
 * whatever it targets.
 *
 * Returns `null` if the event is malformed, the transaction can't be
 * fetched, isn't funded by the author, is claimed first by another of the
 * funder's events, or none of the listed recipients received anything
 * on-chain.
 *
 * @param event       The kind 8333 event to verify.
 * @param esploraApis Ordered list of Esplora REST roots used to fetch the tx detail.
 * @param signal      Optional abort signal (e.g. from TanStack Query).
 * @param siblings    Where to find other kind 8333 events for the same txid.
 */
export async function verifyOnchainZap(
  event: NostrEvent,
  esploraApis: string[],
  signal?: AbortSignal,
  siblings?: OnchainZapSiblingSource,
): Promise<OnchainZapEntry | null> {
  const txid = extractOnchainZapTxid(event);
  const recipientPubkeys = extractOnchainZapRecipients(event);
  if (!txid || recipientPubkeys.length === 0) return null;

  // Reject self-zaps — the sender's pubkey appearing in ANY p tag means
  // they're paying themselves, which is trivial to fabricate.
  if (recipientPubkeys.includes(event.pubkey)) return null;

  // Derive the expected Taproot address for each recipient, plus the
  // sender's so we can exclude change outputs. Address derivation needs
  // `@scure/btc-signer` (~150 kB raw), which we keep out of the entry
  // bundle — load it on demand here (we're already async).
  const { nostrPubkeyToBitcoinAddress } = await import('@/lib/bitcoin');
  const recipientAddresses = new Set<string>();
  for (const pk of recipientPubkeys) {
    const addr = nostrPubkeyToBitcoinAddress(pk);
    if (addr) recipientAddresses.add(addr);
  }
  if (recipientAddresses.size === 0) return null;

  const senderAddress = nostrPubkeyToBitcoinAddress(event.pubkey);
  if (!senderAddress) return null;

  let detail;
  try {
    detail = await fetchTxDetail(txid, esploraApis, signal);
  } catch {
    return null;
  }

  // The author must have funded the transaction, or they're claiming
  // someone else's payment as their own.
  const inputAddresses = new Set(detail.inputs.flatMap((i) => (i.address ? [i.address] : [])));
  if (!inputAddresses.has(senderAddress)) return null;

  // One transaction, one zap: if another event by someone who funded it
  // claimed it first (for this target or any other), this one is a copy.
  if (siblings) {
    let others: NostrEvent[] = [];
    try {
      others = await siblings.query(
        [{ kinds: [8333], '#i': ['bitcoin:tx:' + txid], limit: 50 }],
        { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000) },
      );
    } catch {
      // Relays unreachable: judge the event on its own.
    }
    for (const other of others) {
      if (other.id === event.id || other.kind !== 8333) continue;
      if (extractOnchainZapTxid(other) !== txid) continue;
      if (!claimsFirst(other, event)) continue;
      if (extractOnchainZapRecipients(other).includes(other.pubkey)) continue;
      const otherAddress = nostrPubkeyToBitcoinAddress(other.pubkey);
      if (otherAddress && inputAddresses.has(otherAddress)) return null;
    }
  }

  const paidByAddress = new Map<string, number>();
  for (const o of detail.outputs) {
    // Pay outputs only — exclude any output back to the sender (change)
    // regardless of whether it accidentally appears in the recipient set.
    if (!o.address || o.address === senderAddress || !recipientAddresses.has(o.address)) continue;
    paidByAddress.set(o.address, (paidByAddress.get(o.address) ?? 0) + o.value);
  }
  const amountSats = [...paidByAddress.values()].reduce((sum, v) => sum + v, 0);

  if (amountSats === 0) return null;

  const claimed = extractOnchainZapClaimedAmount(event);
  // If the sender is claiming more than the tx actually paid, cap it at the verified amount.
  const effectiveClaim = Math.min(claimed || amountSats, amountSats);

  const amountsByRecipient: Record<string, number> = {};
  for (const pk of recipientPubkeys) {
    const addr = nostrPubkeyToBitcoinAddress(pk);
    const paid = addr ? paidByAddress.get(addr) ?? 0 : 0;
    if (paid > 0) amountsByRecipient[pk] = Math.min(paid, effectiveClaim);
  }

  return {
    event,
    txid,
    senderPubkey: event.pubkey,
    recipientPubkey: recipientPubkeys[0],
    recipientPubkeys,
    amountSats: effectiveClaim,
    amountsByRecipient,
    claimedAmountSats: claimed,
    comment: event.content,
    createdAt: event.created_at,
    confirmed: detail.confirmed,
  };
}

/**
 * The amount a verified on-chain zap paid one recipient, in sats: what the tx
 * paid their derived address (capped at the verified total). Without a
 * recipient, the verified total.
 */
export function onchainZapAmountFor(entry: OnchainZapEntry, recipient?: string): number {
  if (!recipient) return entry.amountSats;
  return entry.amountsByRecipient[recipient] ?? 0;
}

/** The TanStack Query options that verify one kind 8333 event on-chain. */
function verifyOnchainZapQuery(event: NostrEvent, esploraApis: string[], siblings: OnchainZapSiblingSource) {
  return {
    // Keyed by event id: the verdict depends on the event's author, txid,
    // recipients and timestamp, so two events naming the same transaction
    // must never share one.
    queryKey: ['onchain-zaps', 'verify', esploraApis, event.id],
    queryFn: ({ signal }: { signal: AbortSignal }) => verifyOnchainZap(event, esploraApis, signal, siblings),
    staleTime: 60_000,
  };
}

/**
 * Query all kind 8333 on-chain zaps targeting a specific event, then verify
 * each one on-chain. Returns only verified entries (deduped by txid).
 */
export function useOnchainZaps(target: NostrEvent | undefined) {
  const { nostr } = useNostr();
  const { config } = useAppContext();
  const { esploraApis } = config;
  const isAddressable = target && target.kind >= 30000 && target.kind < 40000;
  const dTag = isAddressable
    ? target.tags.find(([n]) => n === 'd')?.[1] ?? ''
    : '';
  const aCoord = isAddressable && target ? `${target.kind}:${target.pubkey}:${dTag}` : '';

  // Step 1: fetch the raw kind 8333 events for this target
  const eventsQuery = useQuery({
    queryKey: ['onchain-zaps', 'events', target?.id ?? '', aCoord],
    queryFn: async ({ signal }) => {
      if (!target) return [] as NostrEvent[];
      const timeout = AbortSignal.timeout(5000);
      const combined = AbortSignal.any([signal, timeout]);

      const filters: Parameters<typeof nostr.query>[0] = [
        { kinds: [8333], '#e': [target.id], limit: 100 },
      ];
      if (aCoord) {
        filters.push({ kinds: [8333], '#a': [aCoord], limit: 100 });
      }

      const events = await nostr.query(filters, { signal: combined });

      // Dedupe by event id only. Which event a transaction counts for is
      // decided by verification (the first one by someone who funded it,
      // across every target), not by whoever got an event in first here:
      // anyone can publish an earlier event naming someone else's txid.
      const byId = new Map<string, NostrEvent>();
      for (const e of events) {
        if (extractOnchainZapTxid(e)) byId.set(e.id, e);
      }
      return Array.from(byId.values());
    },
    enabled: !!target,
    staleTime: 30_000,
  });

  // Step 2: verify each event on-chain (parallel, cached per (txid, recipients))
  const events = eventsQuery.data ?? [];
  const verifications = useQueries({
    queries: events.map((event) => verifyOnchainZapQuery(event, esploraApis, nostr)),
  });

  // One entry per transaction, whatever verification made of the rest.
  const seenTxids = new Set<string>();
  const verified: OnchainZapEntry[] = verifications
    .map((v) => v.data)
    .filter((v): v is OnchainZapEntry => {
      if (!v || seenTxids.has(v.txid)) return false;
      seenTxids.add(v.txid);
      return true;
    });

  // Sort by verified amount (largest first)
  verified.sort((a, b) => b.amountSats - a.amountSats);

  const totalSats = verified.reduce((s, v) => s + v.amountSats, 0);
  const isLoading = eventsQuery.isLoading || verifications.some((v) => v.isLoading);

  return {
    zaps: verified,
    totalSats,
    count: verified.length,
    isLoading,
  };
}

/**
 * Verify a single kind 8333 event against the Bitcoin blockchain and return
 * the resulting `OnchainZapEntry`. Used by standalone surfaces (embedded
 * cards, detail page) that need to display a verified amount without doing
 * a full `#e`/`#a` fan-out.
 *
 * Returns `undefined` while loading, `null` if the event fails verification
 * (invalid tx, wrong recipient, self-zap, etc.), or the entry.
 */
export function useVerifiedOnchainZap(event: NostrEvent | undefined): OnchainZapEntry | null | undefined {
  const { nostr } = useNostr();
  const { config } = useAppContext();
  const { esploraApis } = config;
  const isOnchain = event?.kind === 8333;

  const { data } = useQuery({
    ...(isOnchain ? verifyOnchainZapQuery(event, esploraApis, nostr) : {
      queryKey: ['onchain-zaps', 'verify', 'none'],
      queryFn: () => null,
    }),
    enabled: isOnchain,
  });

  if (!event || !isOnchain) return null;
  return data;
}

/**
 * Verify many kind 8333 events at once (notification lists, grouped rows).
 * Returns each event's verification by id: `undefined` while it loads,
 * `null` if it failed, or the entry. Events of other kinds are skipped.
 */
export function useVerifiedOnchainZaps(events: NostrEvent[]): Map<string, OnchainZapEntry | null | undefined> {
  const { nostr } = useNostr();
  const { config } = useAppContext();
  const { esploraApis } = config;
  const onchain = events.filter((e) => e.kind === 8333);

  return useQueries({
    queries: onchain.map((event) => verifyOnchainZapQuery(event, esploraApis, nostr)),
    combine: (results) => {
      const map = new Map<string, OnchainZapEntry | null | undefined>();
      results.forEach((r, i) => map.set(onchain[i].id, r.data));
      return map;
    },
  });
}
