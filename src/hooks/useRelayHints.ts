import type { NostrEvent } from '@nostrify/nostrify';

import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { APP_RELAYS, getPublishRelays } from '@/lib/appRelays';
import { normalizeRelayUrl, withoutBlockedRelays } from '@/lib/relayPolicy';
import { routeReadRelays } from '@/lib/reqRoutes';
import { isLocalNetworkUrl } from '@/lib/sanitizeUrl';

/** Most hints to put in one identifier. Each makes it about 40 characters longer. */
const MAX_HINTS = 3;

/**
 * Relays to name in a copied `nevent` or `naddr`, so whoever opens it can find
 * the event: the relays you publish to for your own events, and the app's
 * default relays for anyone else's. Kinds kept on a relay of their own, such
 * as Zapstore apps, name that one too.
 *
 * Your relays are never named for someone else's event. They say little about
 * where it is, and would show who copied the identifier.
 */
export function useRelayHints(event: NostrEvent): string[] {
  const { config } = useAppContext();
  const { user } = useCurrentUser();

  const isOwnEvent = user?.pubkey === event.pubkey;
  const relays = routeReadRelays(
    [{ kinds: [event.kind] }],
    isOwnEvent
      ? getPublishRelays(config.relayMetadata, config.useAppRelays, config.useUserRelays, user.pubkey)
      : APP_RELAYS.relays.map(({ url }) => url),
  );

  const hints = new Set<string>();
  for (const url of isOwnEvent ? withoutBlockedRelays(relays) : relays) {
    const href = normalizeRelayUrl(url);
    // Nobody else can use a `ws:` or local relay. One over 255 bytes overflows
    // NIP-19's one-byte length, which makes the whole identifier unreadable.
    if (href?.startsWith('wss:') && !isLocalNetworkUrl(href) && href.length <= 255) hints.add(href);
  }
  return [...hints].slice(0, MAX_HINTS);
}
