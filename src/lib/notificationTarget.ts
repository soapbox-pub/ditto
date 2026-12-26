import type { NostrEvent } from '@nostrify/nostrify';

/**
 * The `e` tag naming the event a notification is about — a reaction's post, a
 * repost's original, a zap's target. The last one, which is where NIP-10 and
 * NIP-25 both put the event being responded to.
 *
 * Shared by the in-app notification list and the service worker, so a tap on
 * a push lands on the same post the list would show.
 */
export function getReferencedETag(event: NostrEvent): string[] | undefined {
  return event.tags.findLast(([name]) => name === 'e');
}

/** The id from {@link getReferencedETag}. */
export function getReferencedEventId(event: NostrEvent): string | undefined {
  return getReferencedETag(event)?.[1];
}

/**
 * Whether a NIP-84 highlight tags `pubkey` only because its comment mentions
 * them, rather than for having written what it highlights.
 */
export function isHighlightMention(event: NostrEvent, pubkey: string): boolean {
  if (event.kind !== 9802) return false;
  const tags = event.tags.filter(([name, value]) => name === 'p' && value === pubkey);
  return tags.length > 0 && tags.every((tag) => tag.length > 2 && tag.at(-1) === 'mention');
}
