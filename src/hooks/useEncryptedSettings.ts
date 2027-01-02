import { useRef } from 'react';
import { useNostr } from '@nostrify/react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { NostrEvent, NostrFilter, NostrSigner } from '@nostrify/nostrify';
import type { z } from 'zod';

import { useAppContext } from '@/hooks/useAppContext';
import { useNostrStorage } from '@/hooks/useNostrStorage';
import { useCurrentUser } from './useCurrentUser';
import { fetchFreshEvent } from '@/lib/fetchFreshEvent';
import type { Theme, FeedSettings, ContentWarningPolicy, QuickReaction, SavedFeed, WidgetConfig } from '@/contexts/AppContext';
import type { ThemeConfig } from '@/themes';
import type { ContentFilter } from './useContentFilters';
import type { LetterPreferences } from '@/lib/letterTypes';
import { getEmojiUsage, type EmojiUsageEntry } from '@/hooks/useEmojiUsage';
import { EncryptedSettingsSchema } from '@/lib/schemas';

/**
 * Timestamp (ms) of last local encrypted-settings write this session.
 * NostrSync uses this to avoid overwriting a local edit with a stale relay event.
 */
let lastWriteTs: number = 0;

/**
 * Persist the lastSync timestamp from encrypted settings into localStorage
 * so that InitialSyncGate can decide whether to show a spinner on reload.
 * If a local timestamp exists, localStorage is trustworthy and the app can
 * render immediately while NostrSync fetches updates in the background.
 */
export function getLocalSettingsSync(pubkey: string): number {
  try {
    return Number(localStorage.getItem(`ditto:settings-lastSync:${pubkey}`)) || 0;
  } catch {
    return 0;
  }
}

export function setLocalSettingsSync(pubkey: string, lastSync: number): void {
  try {
    localStorage.setItem(`ditto:settings-lastSync:${pubkey}`, String(lastSync));
  } catch {
    // localStorage may not be available
  }
}

/**
 * Complete encrypted app settings stored in NIP-78
 */
export interface EncryptedSettings {
  /** App theme preference */
  theme?: Theme;
  /** Custom theme config (colors, fonts, background) */
  customTheme?: ThemeConfig;
  /** Automatically publish custom theme changes to profile */
  autoShareTheme?: boolean;
  /** Whether to use app default relays in addition to user relays */
  useAppRelays?: boolean;
  /** Whether to include the user's personal NIP-65 relay list in the effective relay set. */
  useUserRelays?: boolean;
  /** Feed and sidebar content settings */
  feedSettings?: FeedSettings;
  /** Advanced content filters */
  contentFilters?: ContentFilter[];
  /** How to handle NIP-36 content-warning events */
  contentWarningPolicy?: ContentWarningPolicy;
  /** Exempt followed accounts from muted hashtags and words */
  exemptFollowsFromFilters?: boolean;
  /** Also hide posts from accounts whose profile contains a muted word */
  muteWordsInProfiles?: boolean;
  /** Blur posts that people you follow reported */
  blurFollowReported?: boolean;
  /** Hide media from accounts you don't follow behind a click-to-reveal overlay */
  hideMediaFromStrangers?: boolean;
  /** Whether the user has enabled push notifications */
  notificationsEnabled?: boolean;
  /** Notification delivery style on native: 'push' (default) or 'persistent' (foreground service) */
  notificationStyle?: 'push' | 'persistent';
  /** Timestamp of last viewed notification (Unix timestamp in seconds) */
  notificationsCursor?: number;
  /** The same for the Ankh account that's linked to this one, in the form of Ankh's records (ISO 8601, in UTC) */
  ankhNotificationsCursor?: string;
  /** Per-type notification preferences (all default to true/enabled) */
  notificationPreferences?: {
    reactions?: boolean;
    reposts?: boolean;
    zaps?: boolean;
    mentions?: boolean;
    comments?: boolean;
    badges?: boolean;
    letters?: boolean;
    highlights?: boolean;
    quizzes?: boolean;
    onlyFollowing?: boolean;
  };
  /** Last sync timestamp */
  lastSync?: number;
  /** Ordered list of sidebar item IDs (built-in + extra-kind) */
  sidebarOrder?: string[];
  /** Ordered list of right sidebar widget configs. */
  sidebarWidgets?: WidgetConfig[];
  /** Sidebar item ID to display on the homepage ("/") */
  homePage?: string;
  /** Whether the Global feed tab is shown */
  showGlobalFeed?: boolean;
  /** Whether the Community feed tab is shown */
  showCommunityFeed?: boolean;
  /** Community data: domain, label, user count, and NIP-05 JSON */
  communityData?: {
    domain: string;
    label: string;
    userCount: number;
    nip05: Record<string, unknown>;
  };
  /** Custom CORS proxy URI template (only synced when non-empty) */
  corsProxy?: string;
  /** Custom favicon URI template (only synced when non-empty) */
  faviconUrl?: string;
  /** Custom link preview URI template (only synced when non-empty) */
  linkPreviewUrl?: string;
  /** Autoplay videos in feeds and previews (muted) */
  autoplayVideos?: boolean;
  /** Whether tracking parameters are stripped from links, published and shown (see AppConfig) */
  stripTrackingParams?: boolean;
  /** Emojis pinned to the quick-react row (see AppConfig). Empty means fully learned. */
  quickReactions?: QuickReaction[];
  /** The user's curators (see AppConfig). `null` means back to the default. */
  curators?: string[] | null;
  /** How to display monetary amounts ("usd" or "sats"). */
  currencyDisplay?: 'usd' | 'sats';
  /** Saved feed tabs created from the search page. */
  savedFeeds?: SavedFeed[];
  /** Letter preferences (stationery, font, frame, closing, signature, inbox filters) */
  letterPreferences?: LetterPreferences;
  /** Emoji usage table behind the quick-react row and the picker's frequent row (see useEmojiUsage). */
  emojiUsage?: EmojiUsageEntry[];
}

/**
 * Decrypt a settings event's content without validating it, to rebuild from
 * when writing: fields this version can't read are carried over untouched.
 * Throws if it can't be decrypted or parsed.
 */
async function decryptRawSettings(
  nip44: NonNullable<NostrSigner['nip44']>,
  pubkey: string,
  content: string,
): Promise<Record<string, unknown>> {
  const json: unknown = JSON.parse(await nip44.decrypt(pubkey, content));
  return json !== null && typeof json === 'object' && !Array.isArray(json) ? json as Record<string, unknown> : {};
}

/**
 * Validate settings field by field, so one invalid field doesn't discard the
 * rest. Invalid fields are dropped: they feed the theme's `<style>` and other
 * sinks. Fields this version doesn't know pass through, as with the schema.
 */
export function validateSettings(json: Record<string, unknown>): EncryptedSettings {
  const result = EncryptedSettingsSchema.safeParse(json);
  if (result.success) return result.data as EncryptedSettings;

  console.warn('Encrypted settings failed validation, using partial data:', result.error.issues);
  const shape: Record<string, z.ZodType | undefined> = EncryptedSettingsSchema.shape;
  const valid: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(json)) {
    const fieldSchema = shape[key];
    if (!fieldSchema) {
      valid[key] = value;
      continue;
    }
    const field = fieldSchema.safeParse(value);
    if (field.success) valid[key] = field.data;
  }
  return valid as EncryptedSettings;
}

/** Decrypt and validate a settings event's content. Throws if it can't be decrypted or parsed. */
async function decryptSettings(
  nip44: NonNullable<NostrSigner['nip44']>,
  pubkey: string,
  content: string,
): Promise<EncryptedSettings> {
  return validateSettings(await decryptRawSettings(nip44, pubkey, content));
}

/** The newer of two versions of the same replaceable event. */
function newestEvent(a: NostrEvent | null | undefined, b: NostrEvent | null | undefined): NostrEvent | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return b.created_at > a.created_at ? b : a;
}

/**
 * Hook to manage all encrypted app settings using NIP-78 (kind 30078)
 * Syncs settings across devices while keeping them private
 */
export function useEncryptedSettings() {
  const { config } = useAppContext();
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const { store } = useNostrStorage();

  const settingsFilter = (pubkey: string): NostrFilter => ({
    kinds: [30078],
    authors: [pubkey],
    '#d': [`${config.appId}/metadata`],
    limit: 1,
  });

  // Query the encrypted settings event.
  //
  // Relays often hold different versions of this event, and the pool resolves
  // shortly after the first relay answers — which may be one holding a
  // months-old copy. Use the local event cache as a floor so a stale relay
  // never wins over a newer version this device has already seen.
  const query = useQuery({
    queryKey: ['encryptedSettings', user?.pubkey],
    queryFn: async () => {
      if (!user) return null;
      return fetchFreshEvent(nostr, settingsFilter(user.pubkey), { store });
    },
    enabled: !!user,
    staleTime: 5 * 60 * 1000, // 5 minutes — allows window-focus refetch to pick up cross-device changes
    gcTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: false,
  });

  // Parse settings from encrypted content
  const settings = useQuery({
    queryKey: ['parsedSettings', query.data?.id],
    queryFn: async () => {
      const event = query.data;
      if (!event || !user) return null;

      // Decrypt the content
      if (!event.content || !user.signer.nip44) {
        return null;
      }

      try {
        return await decryptSettings(user.signer.nip44, user.pubkey, event.content);
      } catch (error) {
        console.error('Failed to decrypt settings:', error);
        return null;
      }
    },
    enabled: !!query.data && !!user,
    staleTime: 0, // Always re-derive when the upstream event changes
    gcTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  // Tracks the latest optimistic settings so rapid successive mutations
  // don't overwrite each other by reading stale cache data.
  const pendingSettings = useRef<EncryptedSettings | null>(null);

  // Update settings
  const updateSettings = useMutation({
    mutationFn: async (patch: Partial<EncryptedSettings>) => {
      if (!user) throw new Error('User not logged in');
      if (!user.signer.nip44) throw new Error('NIP-44 encryption not supported by signer');

      // Use the latest pending settings if available (rapid successive mutations).
      // Otherwise, fetch fresh from relays to avoid cross-device stale reads,
      // with the local event cache and the event this session already holds
      // as a floor: rebuilding on a stale relay copy would republish old
      // settings as the newest version everywhere.
      let currentSettings: EncryptedSettings;
      if (pendingSettings.current) {
        currentSettings = pendingSettings.current;
      } else {
        const freshEvent = await fetchFreshEvent(nostr, settingsFilter(user.pubkey), { store });
        const base = newestEvent(freshEvent, query.data);
        // A decryption failure throws here on purpose: rebuilding from an
        // empty base would publish only `patch` and wipe every other setting.
        currentSettings = base?.content
          ? await decryptRawSettings(user.signer.nip44, user.pubkey, base.content) as EncryptedSettings
          : {};
      }
      // Carry the emoji usage table on every write. Signers that prompt per
      // operation don't get a background push of their own (see NostrSync),
      // so this is how their table reaches other devices.
      const emojiUsage = getEmojiUsage(user.pubkey);
      const updatedSettings: EncryptedSettings = {
        ...currentSettings,
        ...(emojiUsage.length > 0 ? { emojiUsage } : {}),
        ...patch,
        lastSync: Date.now(),
      };

      // Optimistically track so the next rapid mutation sees this state immediately
      pendingSettings.current = updatedSettings;

      // Encrypt the settings
      const plaintext = JSON.stringify(updatedSettings);
      const encrypted = await user.signer.nip44.encrypt(user.pubkey, plaintext);

      // Sign the event
      const unsignedEvent = {
        kind: 30078,
        content: encrypted,
        tags: [
          ['d', `${config.appId}/metadata`],
          ['title', `${config.appName} Metadata`],
          ['client', config.appName, ...(config.client ? [config.client] : [])],
        ],
        created_at: Math.floor(Date.now() / 1000),
      };

      const signedEvent = await user.signer.signEvent(unsignedEvent);

      // Mark that we just wrote, so NostrSync doesn't fight us.
      lastWriteTs = Date.now();

      // Publish in background
      nostr.event(signedEvent, { signal: AbortSignal.timeout(5000) }).catch((error) => {
        console.error('Failed to publish encrypted settings:', error);
      });

      return { updatedSettings, signedEvent };
    },
    // Update cache in-place instead of refetching, which avoids
    // NostrSync re-running and causing a re-render loop.
    // Do NOT invalidate the encryptedSettings query here — doing so triggers a
    // relay refetch that can return the old event before the new one propagates,
    // which causes NostrSync to overwrite the theme the user just selected.
    //
    // Use the signed event's ID (not the old query event ID) so the parsed
    // settings cache entry is keyed correctly and NostrSync picks it up.
    onSuccess: ({ updatedSettings, signedEvent }) => {
      queryClient.setQueryData(['encryptedSettings', user?.pubkey], signedEvent);
      queryClient.setQueryData(['parsedSettings', signedEvent.id], validateSettings({ ...updatedSettings }));
      // Cache is now up to date — pending ref no longer needed
      pendingSettings.current = null;
      // Persist the sync timestamp so the next page load can skip the spinner
      if (user && updatedSettings.lastSync) {
        setLocalSettingsSync(user.pubkey, updatedSettings.lastSync);
      }
    },
  });

  // Initialize settings if they don't exist
  const initializeSettings = async (initialSettings: Partial<EncryptedSettings>) => {
    if (settings.data !== null || !user?.signer.nip44) {
      return; // Already initialized or no encryption support
    }

    try {
      await updateSettings.mutateAsync(initialSettings);
    } catch (error) {
      console.warn('Failed to initialize encrypted settings:', error);
    }
  };

  return {
    settings: settings.data,
    isLoading: query.isLoading || settings.isLoading,
    isError: query.isError || settings.isError,
    error: query.error || settings.error,
    updateSettings,
    initializeSettings,
    hasNip44Support: !!user?.signer.nip44,
    lastSync: settings.data?.lastSync,
    /** True if a local write happened recently. NostrSync should skip applying. */
    recentlyWritten: () => Date.now() - lastWriteTs < 10_000,
  };
}
