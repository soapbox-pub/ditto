import { useNostr } from "@nostrify/react";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { parseBlossomServerList } from "@/lib/appBlossom";
import { relayMetadataFromEvent } from "@/lib/appRelays";
import { getStorageKey } from "@/lib/storageKey";
import { useAppContext } from "./useAppContext";
import { useCurrentUser } from "./useCurrentUser";
import { type EncryptedSettings, setLocalSettingsSync, validateSettings } from "./useEncryptedSettings";
import {
  type MuteListItem,
  parseMuteTags,
  setCachedMuteItems,
} from "./useMuteList";

export type SyncPhase =
  | "idle" // No user logged in
  | "syncing" // Actively fetching settings from relays
  | "found" // Settings were found and applied, ready to proceed
  | "not-found" // No settings found, show questionnaire
  | "complete"; // Sync + setup complete, show the app

const SYNC_TIMEOUT_MS = 8000;

/**
 * Hook to manage the initial sync flow when a user logs in on a new device.
 *
 * - While logged out: phase = 'idle'
 * - On login: phase = 'syncing' (fetch relay list + encrypted settings)
 * - If settings found: decrypt, apply to config, seed query cache, then
 *   phase = 'found' -> auto-transitions to 'complete'
 * - If no settings found: phase = 'not-found' (show questionnaire)
 * - After questionnaire: markComplete() -> phase = 'complete'
 *
 * Uses a localStorage flag so the sync screen only shows once per user
 * (not on every page refresh or new session while logged in).
 */
export function isSyncDone(appId: string, pubkey: string): boolean {
  try {
    return localStorage.getItem(getStorageKey(appId, `sync-done:${pubkey}`)) === "1";
  } catch {
    return false;
  }
}

/** Has an account skip the sync and the questions that a new login gets. */
export function markSyncDone(appId: string, pubkey: string): void {
  try {
    localStorage.setItem(getStorageKey(appId, `sync-done:${pubkey}`), "1");
  } catch {
    // localStorage may not be available
  }
}

export function useInitialSync() {
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const { config, updateConfig } = useAppContext();
  const queryClient = useQueryClient();

  // Compute initial phase synchronously so we never flash sync/onboarding
  // for users who already completed it or who are logged out.
  const [phase, setPhase] = useState<SyncPhase>(() => {
    if (!user) return "idle";
    if (isSyncDone(config.appId, user.pubkey)) return "complete";
    return "idle";
  });
  const syncAttempted = useRef(false);

  const markSyncComplete = useCallback(() => {
    if (user) markSyncDone(config.appId, user.pubkey);
  }, [user, config.appId]);

  // Mirror the config, its updater, and markSyncComplete into a ref so the sync
  // effect below can read them without listing them as dependencies.
  //
  // App config is scoped per account (see `lib/activeAccount.ts`): on login the
  // active-account marker resolves a beat AFTER the effect starts, swapping the
  // localStorage key. That swap changes `updateConfig`'s identity and the
  // config's `updatedAt` fields. If those were effect dependencies, the swap
  // would tear down the effect mid-sync — its cleanup aborts the in-flight
  // relay query, and the re-run bails immediately on the `syncAttempted` guard,
  // so `doSync` lands on its AbortError path and sets phase = "not-found". The
  // result is the setup questionnaire (theme step first) shown to returning
  // users who already have settings. Reading through the ref keeps the effect
  // keyed on `user` alone, and reading at query-resolve time also writes to the
  // now-correctly-scoped account config.
  const latest = useRef({ config, updateConfig, markSyncComplete });
  useEffect(() => {
    latest.current = { config, updateConfig, markSyncComplete };
  });

  // Reset when user changes
  useEffect(() => {
    if (!user) {
      setPhase("idle");
      syncAttempted.current = false;
      return;
    }

    // Skip sync if already completed for this user
    if (isSyncDone(config.appId, user.pubkey)) {
      setPhase("complete");
      return;
    }

    // Don't re-run if we already attempted for this user
    if (syncAttempted.current) return;
    syncAttempted.current = true;

    setPhase("syncing");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SYNC_TIMEOUT_MS);

    const doSync = async () => {
      let foundSettings = false;

      try {
        // Fetch relay list, Blossom server list, encrypted settings, and mute list in parallel
        const [relayEvents, blossomServerEvents, settingsEvents, muteEvents] =
          await Promise.all([
            nostr
              .query([{ kinds: [10002], authors: [user.pubkey], limit: 1 }], {
                signal: controller.signal,
              })
              .catch(() => []),
            nostr
              .query([{ kinds: [10063], authors: [user.pubkey], limit: 1 }], {
                signal: controller.signal,
              })
              .catch(() => []),
            nostr
              .query(
                [
                  {
                    kinds: [30078],
                    authors: [user.pubkey],
                    "#d": [`${config.appId}/metadata`],
                    limit: 1,
                  },
                ],
                { signal: controller.signal },
              )
              .catch(() => []),
            nostr
              .query([{ kinds: [10000], authors: [user.pubkey], limit: 1 }], {
                signal: controller.signal,
              })
              .catch(() => []),
          ]);

        // Apply relay list if found
        if (relayEvents.length > 0) {
          const event = relayEvents[0];
          // Seed into cache so NostrSync can read it without re-fetching
          queryClient.setQueryData(["relayList", user.pubkey], event);
          const relayMetadata = relayMetadataFromEvent(latest.current.config.relayMetadata, event);
          if (relayMetadata) {
            latest.current.updateConfig((current) => ({ ...current, relayMetadata }));
            foundSettings = true;
          }
        }

        // Apply BUD-03 Blossom server list (kind 10063) if found
        if (blossomServerEvents.length > 0) {
          const event = blossomServerEvents[0];
          // Seed into cache so NostrSync can read it without re-fetching
          queryClient.setQueryData(["blossomServerList", user.pubkey], event);
          if (event.created_at > latest.current.config.blossomServerMetadata.updatedAt) {
            const fetchedServers = parseBlossomServerList(event);

            if (fetchedServers.length > 0) {
              latest.current.updateConfig((current) => ({
                ...current,
                blossomServerMetadata: {
                  servers: fetchedServers,
                  updatedAt: event.created_at,
                },
              }));
              foundSettings = true;
            }
          }
        }

        // Decrypt and apply encrypted settings if found
        if (
          settingsEvents.length > 0 &&
          settingsEvents[0].content &&
          user.signer.nip44
        ) {
          const settingsEvent = settingsEvents[0];

          try {
            const decrypted = await user.signer.nip44.decrypt(
              user.pubkey,
              settingsEvent.content,
            );
            const json: unknown = JSON.parse(decrypted);
            // Field by field, like every later read: other clients and older
            // versions write this event too, and one field this version
            // rejects must not throw away the rest of the user's settings.
            const parsed: EncryptedSettings = validateSettings(
              json !== null && typeof json === "object" && !Array.isArray(json)
                ? (json as Record<string, unknown>)
                : {},
            );

            // Apply decrypted settings to local config (same logic as NostrSync)
            latest.current.updateConfig((current) => {
              const updates = { ...current };

              if (parsed.theme) {
                updates.theme = parsed.theme;
              }
              if (parsed.customTheme) {
                updates.customTheme = parsed.customTheme;
              }
              if (parsed.autoShareTheme !== undefined) {
                updates.autoShareTheme = parsed.autoShareTheme;
              }
              if (parsed.useAppRelays !== undefined) {
                updates.useAppRelays = parsed.useAppRelays;
              }
              if (parsed.useUserRelays !== undefined) {
                updates.useUserRelays = parsed.useUserRelays;
              }
              if (parsed.feedSettings) {
                updates.feedSettings = {
                  ...current.feedSettings,
                  ...parsed.feedSettings,
                };
              }
              if (parsed.contentWarningPolicy) {
                updates.contentWarningPolicy = parsed.contentWarningPolicy;
              }
              if (parsed.exemptFollowsFromFilters !== undefined) {
                updates.exemptFollowsFromFilters = parsed.exemptFollowsFromFilters;
              }
              if (parsed.muteWordsInProfiles !== undefined) {
                updates.muteWordsInProfiles = parsed.muteWordsInProfiles;
              }
              if (parsed.blurFollowReported !== undefined) {
                updates.blurFollowReported = parsed.blurFollowReported;
              }
              if (parsed.hideMediaFromStrangers !== undefined) {
                updates.hideMediaFromStrangers = parsed.hideMediaFromStrangers;
              }
              if (parsed.sidebarOrder && parsed.sidebarOrder.length > 0) {
                updates.sidebarOrder = parsed.sidebarOrder;
              }
              if (parsed.sidebarWidgets) {
                updates.sidebarWidgets = parsed.sidebarWidgets;
              }
              if (parsed.homePage) {
                updates.homePage = parsed.homePage;
              }
              if (parsed.corsProxy) {
                updates.corsProxy = parsed.corsProxy;
              }
              if (parsed.faviconUrl) {
                updates.faviconUrl = parsed.faviconUrl;
              }
              if (parsed.linkPreviewUrl) {
                updates.linkPreviewUrl = parsed.linkPreviewUrl;
              }
              if (parsed.currencyDisplay) {
                updates.currencyDisplay = parsed.currencyDisplay;
              }

              return updates;
            });

            // Seed the TanStack query cache so useEncryptedSettings doesn't
            // re-fetch the same data and NostrSync sees it immediately.
            queryClient.setQueryData(
              ["encryptedSettings", user.pubkey],
              settingsEvent,
            );
            queryClient.setQueryData(
              ["parsedSettings", settingsEvent.id],
              parsed,
            );

            // Persist the sync timestamp so future reloads can skip the spinner
            if (parsed.lastSync) {
              setLocalSettingsSync(user.pubkey, parsed.lastSync);
            }

            foundSettings = true;
          } catch (error) {
            console.error(
              "Failed to decrypt settings during initial sync:",
              error,
            );
            // Still count the event as found — NostrSync will retry decryption later
            foundSettings = true;
          }
        }
        // Seed mute list cache if found
        if (muteEvents.length > 0) {
          const muteEvent = muteEvents[0];

          // Seed the raw event into the muteList query cache
          queryClient.setQueryData(["muteList", user.pubkey], muteEvent);

          // Parse public tags from the event
          const publicItems = parseMuteTags(muteEvent.tags);

          // Decrypt private items from the content (supports NIP-44 and NIP-04)
          let privateItems: MuteListItem[] = [];
          // Whether the items below are all of the event, so the cache can
          // vouch for it and spare the next load a decrypt.
          let complete = !muteEvent.content;
          if (muteEvent.content) {
            try {
              const isNip04 = muteEvent.content.includes("?iv=");
              let decrypted: string | null = null;

              if (isNip04 && user.signer.nip04) {
                decrypted = await user.signer.nip04.decrypt(
                  user.pubkey,
                  muteEvent.content,
                );
              } else if (!isNip04 && user.signer.nip44) {
                decrypted = await user.signer.nip44.decrypt(
                  user.pubkey,
                  muteEvent.content,
                );
              }

              if (decrypted) {
                const tags = JSON.parse(decrypted) as string[][];
                privateItems = parseMuteTags(tags);
                complete = true;
              }
            } catch (error) {
              console.error(
                "Failed to decrypt mute list during initial sync:",
                error,
              );
            }
          }

          // Combine and deduplicate public + private items
          const seen = new Set<string>();
          const items: MuteListItem[] = [];
          for (const item of [...publicItems, ...privateItems]) {
            const key = `${item.type}:${item.value}`;
            if (!seen.has(key)) {
              seen.add(key);
              items.push(item);
            }
          }

          queryClient.setQueryData(["muteItems", muteEvent.id], items);
          setCachedMuteItems(config.appId, user.pubkey, items, complete ? muteEvent.id : undefined);

          foundSettings = true;
        }
      } catch (error) {
        // On timeout or error, treat as not found so the user can still proceed
        if (error instanceof Error && error.name === "AbortError") {
          console.warn("Initial sync timed out");
        } else {
          console.error("Initial sync failed:", error);
        }
      }

      clearTimeout(timeout);

      if (foundSettings) {
        setPhase("found");
        // Auto-complete after a brief moment so user sees the success state
        setTimeout(() => {
          latest.current.markSyncComplete();
          setPhase("complete");
        }, 1200);
      } else {
        setPhase("not-found");
      }
    };

    doSync();

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
    // `config`, `updateConfig`, and `markSyncComplete` are read through the
    // `latest` ref, NOT listed here: the per-account config-key swap on login
    // changes their identities and would otherwise abort the sync mid-request
    // (see the `latest` ref comment above). This effect is keyed on the user.
  }, [user, nostr, config.appId, queryClient]);

  const markComplete = useCallback(() => {
    markSyncComplete();
    setPhase("complete");
  }, [markSyncComplete]);

  return { phase, markComplete };
}
