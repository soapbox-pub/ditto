import { isNostrId } from '@/lib/nostrId';

/** A hue in [0, 360) that's always the same for a Nostr pubkey or an Ankh identity. */
export function personHue(id: string): number {
  // As in Armada, so that someone has the same color in both.
  if (isNostrId(id)) return parseInt(id.slice(0, 4), 16) % 360;
  let hash = 0;
  for (const char of id) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return hash % 360;
}
