import * as nip19 from '@/lib/nip19';
import type { NostrMetadata } from '@nostrify/nostrify';

/**
 * Memoized npub encodings. `getProfileUrl` runs several times per NoteCard
 * render and bech32 encoding is pure but not free — cache it so repeated
 * renders of the same authors don't re-encode.
 */
const npubCache = new Map<string, string>();

function cachedNpubEncode(pubkey: string): string {
  let npub = npubCache.get(pubkey);
  if (!npub) {
    npub = nip19.npubEncode(pubkey);
    // Bound the cache to avoid unbounded growth in long sessions.
    if (npubCache.size >= 2000) npubCache.clear();
    npubCache.set(pubkey, npub);
  }
  return npub;
}

/**
 * Generates the profile URL for a user.
 *
 * Only uses the NIP-05 identifier as the URL path when `nip05Verified` is
 * explicitly `true` — i.e. the identifier has been confirmed to resolve to
 * this pubkey via /.well-known/nostr.json.
 *
 * Without verification the URL falls back to the npub so that an attacker
 * who claims someone else's NIP-05 in their kind-0 profile cannot hijack
 * profile links.
 *
 * `_@domain.com` users link to `/domain.com` — the profile page detects
 * bare domains as NIP-05 identifiers and resolves them correctly.
 *
 * **Precondition:** `pubkey` must be a valid 64-char lowercase hex string.
 * Callers extracting pubkeys from tag content must validate with
 * `isNostrId` first (parse-layer responsibility).
 */
export function getProfileUrl(
  pubkey: string,
  metadata?: NostrMetadata,
  nip05Verified = false,
): string {
  if (nip05Verified && metadata?.nip05) {
    const nip05 = metadata.nip05;
    // _@domain.com → /domain.com (the profile page detects bare domains as NIP-05)
    if (nip05.startsWith('_@')) {
      return `/${nip05.slice(2)}`;
    }
    // user@domain.com → /user@domain.com
    return `/${nip05}`;
  }
  return `/${cachedNpubEncode(pubkey)}`;
}
