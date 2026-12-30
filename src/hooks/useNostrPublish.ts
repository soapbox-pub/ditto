import { useNostr } from "@nostrify/react";
import { useMutation, useQueryClient, type UseMutationResult } from "@tanstack/react-query";
import * as nip19 from "@/lib/nip19";

import { useAppContext } from "./useAppContext";
import { useCurrentUser } from "./useCurrentUser";
import { getPublishRelays } from "@/lib/appRelays";
import { sendToInboxRelays } from "@/lib/inboxRelays";
import { withoutBlockedRelays } from "@/lib/relayPolicy";
import { NO_WRITE_RELAYS } from "@/lib/publishError";
import { notifyStreakActivity } from "@/lib/streak";
import { syncPublishedEvent } from "@/lib/publishedEventSync";
import { useNostrStorage } from "./useNostrStorage";

import type { NostrEvent } from "@nostrify/nostrify";

/** Event template accepted by `useNostrPublish`. */
export type EventTemplate = Omit<NostrEvent, 'id' | 'pubkey' | 'sig'> & {
  /**
   * The previous version of the event being replaced (for replaceable/addressable kinds).
   * When provided, `published_at` from the old event is preserved on the new one.
   * When omitted and the kind is replaceable or addressable, `published_at` is set
   * equal to `created_at` so the two always match on first publish.
   */
  prev?: NostrEvent;
};

/** Returns true if the kind falls in a replaceable or addressable range. */
function isReplaceableKind(kind: number): boolean {
  // Legacy replaceable kinds
  if (kind === 0 || kind === 3) return true;
  // Replaceable (10000–19999) or addressable (30000–39999)
  return (kind >= 10000 && kind < 20000) || (kind >= 30000 && kind < 40000);
}

/**
 * Builds a NIP-89 "client" tag from the app display name and an optional
 * `naddr1` identifier for the kind 31990 handler event.
 *
 * Tag format (per NIP-89):
 *   ["client", <name>, <31990:pubkey:d-tag>, <relay-hint>]
 *
 * The relay hint is taken from the first relay embedded in the naddr (if any).
 */
function buildClientTag(name: string, clientNaddr: string | undefined): string[] {
  if (!clientNaddr) {
    return ["client", name];
  }

  try {
    const decoded = nip19.decode(clientNaddr);
    if (decoded.type !== "naddr") {
      return ["client", name];
    }
    const { kind, pubkey, identifier, relays } = decoded.data;
    const addr = `${kind}:${pubkey}:${identifier}`;
    const relayHint = relays?.[0];
    return relayHint ? ["client", name, addr, relayHint] : ["client", name, addr];
  } catch {
    return ["client", name];
  }
}

export function useNostrPublish(): UseMutationResult<NostrEvent> {
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const { config } = useAppContext();
  const queryClient = useQueryClient();
  const { store } = useNostrStorage();

  return useMutation({
    mutationFn: async (t: EventTemplate) => {
      if (user) {
        // Bail before bothering the signer if there's nowhere to publish to.
        // `NPool.event()` returns successfully when its event router yields no
        // relays, so without this check the UI reports a post that was never
        // sent anywhere — including when every write relay is blocked.
        // Mirrors NostrProvider's own routing.
        const publishRelays = getPublishRelays(config.relayMetadata, config.useAppRelays, config.useUserRelays, user.pubkey);
        if (withoutBlockedRelays(publishRelays).length === 0) {
          throw new Error(NO_WRITE_RELAYS);
        }

        // Extract `prev` before building the event — it's not part of the Nostr event schema.
        const { prev, ...template } = t;
        const tags = [...(template.tags ?? [])];

        // Add the NIP-89 client tag if it doesn't exist
        if (!tags.some(([name]) => name === "client")) {
          const clientTag = buildClientTag(config.clientName ?? config.appName, config.client);
          tags.push(clientTag);
        }

        const created_at = template.created_at ?? Math.floor(Date.now() / 1000);

        // Handle published_at for replaceable/addressable events (NIP-24)
        if (isReplaceableKind(template.kind) && !tags.some(([name]) => name === "published_at")) {
          if (prev) {
            // Preserve published_at from the previous event if it had one
            const oldTag = prev.tags.find(([name]) => name === "published_at");
            if (oldTag) {
              tags.push(["published_at", oldTag[1]]);
            }
          } else {
            // First publish: set published_at equal to created_at
            tags.push(["published_at", String(created_at)]);
          }
        }

        const event = await user.signer.signEvent({
          kind: template.kind,
          content: template.content ?? "",
          tags,
          created_at,
        });

        if (event.pubkey !== user.pubkey) {
          throw new Error(
            "Signed event pubkey does not match the currently selected account. Please check your signer configuration.",
          );
        }

        // What a deletion deletes, read now: once published, the local store
        // drops it. Lets the caches undo its counts and likes.
        const deleted = event.kind === 5
          ? await store.query([{
            ids: event.tags.filter(([name]) => name === 'e').map(([, id]) => id),
            authors: [event.pubkey],
          }]).catch(() => [])
          : [];

        await nostr.event(event, { signal: AbortSignal.timeout(5000) });

        // Show it everywhere it belongs (or, for a deletion, remove what it
        // deletes) now, rather than after the next refetch.
        syncPublishedEvent(queryClient, event, { deleted });

        // Creative kinds advance the user's posting streak (see useStreakSync).
        notifyStreakActivity(event);

        // NIP-65: For events that tag other users — replies (kind 1, 1111)
        // and reactions (kind 7, NIP-25) — also send to the inbox (read)
        // relays of the tagged users so they receive the event. Reactions
        // carry a `p` tag for the reacted-to event's author, so likes
        // accumulate on the author's inbox relays across clients. Deletions
        // (kind 5) that tag the author, such as unlikes, follow the same path
        // so they reach wherever the deleted event was delivered.
        // This is fire-and-forget — it must not block the publish flow.
        if (event.kind === 1 || event.kind === 1111 || event.kind === 7 || event.kind === 5) {
          const taggedPubkeys = event.tags
            .filter(([name]) => name === 'p' || name === 'P')
            .map(([, pubkey]) => pubkey)
            .filter(Boolean);

          if (taggedPubkeys.length > 0) {
            sendToInboxRelays(nostr, event, taggedPubkeys).catch(() => {
              // Silently swallow — inbox delivery is best-effort.
            });
          }
        }

        return event;
      } else {
        throw new Error("User is not logged in");
      }
    },
    onError: (error) => {
      console.error("Failed to publish event:", error);
    },
    onSuccess: (data) => {
      console.log("Event published successfully:", data);
    },
  });
}
