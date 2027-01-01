import { useNostr } from '@nostrify/react';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { NostrEvent } from '@nostrify/nostrify';
import { useZapReceiptCheck } from '@/hooks/useZapReceiptCheck';
import { isDisplayableZap } from '@/lib/zapReceipt';
import { isCustomEmoji, getCustomEmojiUrl } from '@/lib/customEmoji';
import { isNostrId } from '@/lib/nostrId';
import { zapReceiptAmountMsat } from '@/lib/zapReceipt';

export interface RepostEntry {
  eventId: string;
  pubkey: string;
  createdAt: number;
}

export interface ReactionEntry {
  /** The ID of the reaction event (kind 7, or 17 to something that isn't on Nostr). */
  eventId: string;
  pubkey: string;
  emoji: string;
  /** For NIP-30 custom emojis, the image URL. */
  emojiUrl?: string;
  createdAt: number;
  /** The reaction event, for mute checks. */
  event: NostrEvent;
}

export interface ZapEntry {
  eventId: string;
  senderPubkey: string;
  amountSats: number;
  message: string;
  createdAt: number;
  /** The kind 9735 receipt, for checking who signed it. */
  receipt: NostrEvent;
  /**
   * Set when the receipt can't be checked against a provider of the
   * author's (see `judgeZapReceipt`): shown labelled, never counted in a
   * total.
   */
  unverified?: boolean;
}

export interface QuoteEntry {
  pubkey: string;
  eventId: string;
  content: string;
  createdAt: number;
  /** The quoting post, for telling whether it's a copy of one on Ankh. */
  event: NostrEvent;
}

export interface EventInteractions {
  reposts: RepostEntry[];
  quotes: QuoteEntry[];
  reactions: ReactionEntry[];
  zaps: ZapEntry[];
  /** Lists whose fetch hit {@link INTERACTIONS_LIMIT}, so they may be missing entries. */
  truncated: { reposts: boolean; quotes: boolean; reactions: boolean; zaps: boolean };
}

/** Per-filter limit. Interactions are only fetched for a post being viewed, so it's generous. */
export const INTERACTIONS_LIMIT = 500;

const EMPTY_INTERACTIONS: EventInteractions = {
  reposts: [],
  quotes: [],
  reactions: [],
  zaps: [],
  truncated: { reposts: false, quotes: false, reactions: false, zaps: false },
};

/**
 * Extracts the zap amount in millisatoshis from a kind 9735 zap receipt: the
 * amount of its bolt11 invoice. The receipt's and the request's `amount` tags
 * are claims; the invoice is what was paid.
 */
export function extractZapAmount(event: NostrEvent): number {
  return zapReceiptAmountMsat(event);
}

/**
 * Extracts the sender pubkey from a kind 9735 zap receipt.
 *
 * Returns `''` (empty string sentinel) when the receipt has no usable sender
 * pubkey OR when the value present isn't a valid 64-char hex string. The
 * empty-string sentinel lets callers `useMemo` the result without dealing
 * with `undefined` while still being safely falsy at gate points like
 * `useAuthor(sender || undefined)`.
 */
export function extractZapSender(event: NostrEvent): string {
  // First check the P tag (uppercase) which NIP-57 specifies for sender pubkey
  const pTag = event.tags.find(([name]) => name === 'P');
  if (isNostrId(pTag?.[1])) return pTag![1];

  // Fall back to parsing the description (zap request) for the pubkey
  const descTag = event.tags.find(([name]) => name === 'description');
  if (descTag?.[1]) {
    try {
      const zapRequest = JSON.parse(descTag[1]);
      if (isNostrId(zapRequest?.pubkey)) return zapRequest.pubkey;
    } catch {
      // Invalid JSON
    }
  }

  return '';
}

/** Extracts the zap message from a kind 9735 zap receipt. */
export function extractZapMessage(event: NostrEvent): string {
  const descTag = event.tags.find(([name]) => name === 'description');
  if (descTag?.[1]) {
    try {
      const zapRequest = JSON.parse(descTag[1]);
      return zapRequest.content || '';
    } catch {
      // Invalid JSON
    }
  }
  return '';
}

/** Reads a reaction (kind 7 or 17). A custom emoji without its image isn't one that can be shown. */
export function reactionEntry(event: NostrEvent): ReactionEntry | undefined {
  const content = event.content.trim();
  const emoji = content === '+' || content === '' ? '👍' : content;
  const isCustom = isCustomEmoji(emoji);
  const emojiUrl = isCustom ? getCustomEmojiUrl(emoji, event.tags) : undefined;
  if (isCustom && !emojiUrl) return undefined;
  return { eventId: event.id, pubkey: event.pubkey, emoji, emojiUrl, createdAt: event.created_at, event };
}

/**
 * Fetches interaction events (reposts, quotes, reactions, zaps) for an event.
 * Zaps are limited to receipts paid to `author` and signed by one of their
 * lightning providers (see `useZapReceiptCheck`), since anyone can publish a
 * kind 9735 tagging the event. That check fetches the author's LNURL from the
 * viewer's device, so only pass `author` when the viewer has asked to see the
 * zaps; without it no zaps are returned. Pass the event's `createdAt` too, so
 * a receipt dated before the event is dropped as forged.
 */
export function useEventInteractions(eventId: string | undefined, author: string | undefined, createdAt?: number) {
  const { nostr } = useNostr();
  const { checkZap } = useZapReceiptCheck(author);

  const query = useQuery<EventInteractions>({
    queryKey: ['event-interactions', eventId ?? ''],
    queryFn: async ({ signal }) => {
      if (!eventId) return EMPTY_INTERACTIONS;

      const timeout = AbortSignal.timeout(5000);
      const combined = AbortSignal.any([signal, timeout]);

      // One filter per list, so a busy list can't crowd out the others.
      // Quotes are NIP-18 `q` tags, or the older NIP-10 `mention` e-tags,
      // which only a `#e` query for kind 1 (replies included) can find.
      const allEvents = await nostr.query(
        [
          { kinds: [6, 16], '#e': [eventId], limit: INTERACTIONS_LIMIT },
          { kinds: [7], '#e': [eventId], limit: INTERACTIONS_LIMIT },
          { kinds: [9735], '#e': [eventId], limit: INTERACTIONS_LIMIT },
          { kinds: [1], '#q': [eventId], limit: INTERACTIONS_LIMIT },
          { kinds: [1], '#e': [eventId], limit: INTERACTIONS_LIMIT },
        ],
        { signal: combined },
      );

      const eTagEvents = allEvents.filter(e => e.kind !== 1 && e.tags.some(([n, v]) => n === 'e' && v === eventId));
      const qTagEvents = allEvents.filter(e => e.kind === 1 && e.tags.some(([n, v, , marker]) =>
        v === eventId && (n === 'q' || (n === 'e' && marker === 'mention')),
      ));
      const fetched = (test: (e: NostrEvent) => boolean) => allEvents.filter(test).length >= INTERACTIONS_LIMIT;
      const truncated = {
        reposts: fetched((e) => e.kind === 6 || e.kind === 16),
        quotes: fetched((e) => e.kind === 1 && e.tags.some(([n, v]) => n === 'q' && v === eventId)) ||
          fetched((e) => e.kind === 1 && e.tags.some(([n, v]) => n === 'e' && v === eventId)),
        reactions: fetched((e) => e.kind === 7),
        zaps: fetched((e) => e.kind === 9735),
      };

      const reposts: RepostEntry[] = [];
      const quotes: QuoteEntry[] = [];
      const reactions: ReactionEntry[] = [];
      const zaps: ZapEntry[] = [];

      for (const e of eTagEvents) {
        switch (e.kind) {
          case 6:
          case 16:
            reposts.push({
              eventId: e.id,
              pubkey: e.pubkey,
              createdAt: e.created_at,
            });
            break;
          case 7: {
            const reaction = reactionEntry(e);
            if (reaction) reactions.push(reaction);
            break;
          }
          case 9735: {
            const msats = extractZapAmount(e);
            const senderPubkey = extractZapSender(e);
            if (msats > 0 && senderPubkey) {
              zaps.push({
                eventId: e.id,
                senderPubkey,
                amountSats: Math.floor(msats / 1000),
                message: extractZapMessage(e),
                createdAt: e.created_at,
                receipt: e,
              });
            }
            break;
          }
        }
      }

      for (const e of qTagEvents) {
        quotes.push({
          pubkey: e.pubkey,
          eventId: e.id,
          content: e.content,
          createdAt: e.created_at,
          event: e,
        });
      }

      // Sort by most recent first
      reposts.sort((a, b) => b.createdAt - a.createdAt);
      quotes.sort((a, b) => b.createdAt - a.createdAt);
      reactions.sort((a, b) => b.createdAt - a.createdAt);
      zaps.sort((a, b) => b.amountSats - a.amountSats); // Sort zaps by amount (largest first)

      return { reposts, quotes, reactions, zaps, truncated };
    },
    enabled: !!eventId,
    staleTime: 60 * 1000,
  });

  const { data: raw } = query;
  const data = useMemo(() => {
    if (!raw) return raw;
    const target = createdAt === undefined ? undefined : { created_at: createdAt };
    return {
      ...raw,
      zaps: raw.zaps.flatMap((zap) => {
        if (!isZapToAuthor(zap.receipt, author)) return [];
        const verdict = checkZap(zap.receipt, target);
        if (!isDisplayableZap(verdict)) return [];
        return verdict === 'unverified' ? [{ ...zap, unverified: true }] : [zap];
      }),
    };
  }, [raw, author, createdAt, checkZap]);

  return { ...query, data };
}

/** Whether a zap receipt pays `author` — its `p` tag names the recipient. */
function isZapToAuthor(receipt: NostrEvent, author: string | undefined): boolean {
  return !!author && receipt.tags.find(([n]) => n === 'p')?.[1] === author;
}
