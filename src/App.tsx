// NOTE: This file should normally not be modified unless you are adding a new provider.
// To add new routes, edit the AppRouter.tsx file.

import { NostrLoginProvider } from "@nostrify/react/login";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ActiveAccountSync } from "@/components/ActiveAccountSync";
import { AutoLock } from "@/components/AutoLock";
import { UnlockScreen } from "@/components/auth/UnlockScreen";
import { LogoutCleanup } from "@/components/LogoutCleanup";
import { RelayAuthPrompt } from "@/components/RelayAuthPrompt";
import { AppProvider } from "@/components/AppProvider";
import { I18nProvider } from "@/components/I18nProvider";
import { InitialSyncGate } from "@/components/InitialSyncGate";
import { MoneroBackgroundSync } from "@/components/MoneroBackgroundSync";
import { PushNotificationsProvider } from "@/components/PushNotificationsProvider";
import NostrProvider from "@/components/NostrProvider";
import { NostrSync } from "@/components/NostrSync";
import { NotificationStream } from "@/components/NotificationStream";


import { TooltipProvider } from "@/components/ui/tooltip";
import { useNsecPasteGuard } from "@/hooks/useNsecPasteGuard";
import type { AppConfig } from "@/contexts/AppContext";
import { NWCProvider } from "@/contexts/NWCContext";
import { DITTO_ANKH_RELAYS } from "@/ankh/lib/relayUrls";
import { DittoConfigSchema, type DittoConfig } from "@/lib/schemas";
import { LOGIN_STORAGE_KEY, loginStorage } from "@/lib/secureStorage";
import { APP_CONFIG_STORAGE_KEY } from "@/lib/activeAccount";
import { DEFAULT_ESPLORA_APIS } from "@/lib/esplora";
import { DEFAULT_MONERO_NODE_URLS } from "@/lib/monero/nodes";
import { DEFAULT_MONERO_PRICE_API } from "@/lib/monero/price";
import { DEFAULT_SIDEBAR_WIDGETS } from "@/lib/sidebarWidgets";
import { DEFAULT_FAVICON_URL, DEFAULT_LINK_PREVIEW_URL } from "@/lib/apiUrls";
import { EmotionDevProvider } from "@/blobbi/dev/EmotionDevContext";
import AppRouter from "./AppRouter";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 60000, // 1 minute
      gcTime: 300000, // 5 minutes
    },
  },
});

// The Android WebView doesn't deliver `visibilitychange` reliably when the app
// is backgrounded, so React Query could go on believing it was focused and
// keep every `refetchInterval` polling — all night, where the
// persistent-notifications foreground service keeps the process alive. Drive
// focus from the activity lifecycle instead. Ported from Armada.
if (Capacitor.isNativePlatform()) {
  void CapacitorApp.addListener("appStateChange", ({ isActive }) => {
    focusManager.setFocused(isActive);
  });
}

/** Hardcoded fallback values. Always provides every required field. */
const hardcodedConfig: AppConfig = {
  appName: "Ditto",
  appId: "ditto",
  shareOrigin: import.meta.env.VITE_SHARE_ORIGIN || undefined,
  homePage: "feed",
  client: "naddr1qqzkg6t5w3hsygrcrg2jwp2lwnqlwq3s7ypcgcymx32glz4k5znv4f6qykp8l876u5psgqqq0nmqwgw36v",
  magicMouse: false,
  theme: "system",
  autoShareTheme: true,
  useAppRelays: true,
  useUserRelays: false,
  relayMetadata: {
    relays: [],
    updatedAt: 0,
  },
  ankhRelays: DITTO_ANKH_RELAYS,
  feedSettings: {
    feedIncludePosts: true,
    feedIncludeComments: true,
    feedIncludeReposts: true,
    feedIncludeGenericReposts: true,
    feedIncludeReactions: true,
    feedIncludeZaps: true,
    feedIncludeArticles: true,
    showArticles: true,
    showHighlights: true,
    feedIncludeHighlights: true,
    showTorrents: true,
    feedIncludeTorrents: true,
    feedIncludeCampaigns: true,
    feedIncludeClassifiedListings: true,
    feedIncludeAttestations: false,
    feedIncludeReports: false,
    showEvents: true,
    feedIncludeEvents: true,
    showVines: true,
    showPolls: true,
    showTreasures: true,
    showTreasureGeocaches: true,
    showTreasureFoundLogs: true,
    showQuizzes: true,
    showQuizDefinitions: true,
    showQuizResults: true,
    feedIncludeQuizzes: true,
    feedIncludeQuizResults: true,
    showColors: true,
    showMemoryCards: true,
    showOcarinaSongs: true,
    showPeopleLists: true,
    feedIncludeVines: true,
    feedIncludePolls: true,
    feedIncludeTreasureGeocaches: true,
    feedIncludeTreasureFoundLogs: true,
    feedIncludeColors: true,
    feedIncludeMemoryCards: true,
    feedIncludeOcarinaSongs: true,
    feedIncludePeopleLists: true,
    showDecks: true,
    feedIncludeDecks: true,
    showWebxdc: true,
    feedIncludeWebxdc: true,
    showPhotos: true,
    feedIncludePhotos: true,
    showVideos: true,
    feedIncludeNormalVideos: true,
    feedIncludeShortVideos: true,
    showProfileThemes: false,
    feedIncludeProfileThemes: true,
    showThemeDefinitions: true,
    feedIncludeThemeDefinitions: true,
    showProfileThemeUpdates: true,
    feedIncludeProfileThemeUpdates: true,
    showCustomProfileThemes: true,
    feedIncludeVoiceMessages: true,
    showEmojiPacks: true,
    feedIncludeEmojiPacks: true,
    showCustomEmojis: true,
    showUserStatuses: true,
    showMusic: true,
    feedIncludeMusicTracks: true,
    feedIncludeMusicPlaylists: true,
    showPodcasts: true,
    feedIncludePodcastEpisodes: true,
    feedIncludePodcastTrailers: true,
    showDevelopment: true,
    feedIncludeGitRepos: true,
    // Per-push / per-transition machine-generated git events default off in
    // the mixed home feed (they still always show on /development).
    feedIncludeGitPushes: false,
    feedIncludeGitPatches: true,
    feedIncludeGitPullRequests: true,
    feedIncludeGitPrUpdates: false,
    feedIncludeGitIssues: true,
    feedIncludeGitStatusReopened: false,
    feedIncludeGitStatusResolved: false,
    feedIncludeGitStatusClosed: false,
    feedIncludeGitStatusDraft: false,
    feedIncludeCustomNips: true,
    feedIncludeNsiteRoots: true,
    feedIncludeNsiteNamed: true,
    // Note: authors who snapshot every deploy put two cards in the feed for
    // each one — the site and its snapshot. Toggleable in Content Settings.
    feedIncludeNsiteSnapshots: true,
    feedIncludeZapstoreApps: true,
    feedIncludeZapstoreReleases: true,
    feedIncludeAppHandlers: true,
    showBadges: true,
    showBadgeDefinitions: true,
    showProfileBadges: true,
    showBadgeAwards: true,
    feedIncludeBadgeDefinitions: true,
    feedIncludeProfileBadges: true,
    feedIncludeBadgeAwards: true,
    feedIncludeVanish: true,
    feedIncludeRelayLists: true,
    feedIncludeExternalIdentities: true,
    feedIncludeProfileUpdates: true,
    feedIncludeLoveLists: true,
    feedIncludeTop8: true,
    feedIncludeSno: true,
    feedIncludeBlobbi: true,
    feedIncludeTarot: true,
    feedIncludeMagazines: true,
    feedIncludeMagazineIssues: true,
    feedIncludeEbooks: true,
    showBirdstar: true,
    feedIncludeBirdDetections: true,
    feedIncludeBirdex: true,
    feedIncludeConstellations: true,
    followsFeedShowReplies: true,
  },
  sidebarOrder: [
    "feed",
    "notifications",
    "search",
    "blobbi",
    "badges",
    "emojis",
    "letters",
    "themes",
    "settings",
    "help",
  ],
  nip85StatsPubkey:
    "5f68e85ee174102ca8978eef302129f081f03456c884185d5ec1c1224ab633ea",
  blossomServerMetadata: {
    servers: [],
    updatedAt: 0,
  },
  useAppBlossomServers: true,
  faviconUrl: DEFAULT_FAVICON_URL,
  linkPreviewUrl: DEFAULT_LINK_PREVIEW_URL,
  corsProxy: "https://proxy.shakespeare.diy/?url={href}",
  contentWarningPolicy: "blur",
  exemptFollowsFromFilters: false,
  muteWordsInProfiles: false,
  hideMediaFromStrangers: false,
  savedFeeds: [],
  autoplayVideos: false,
  stripTrackingParams: true,
  imageQuality: 'compressed',
  // Team Soapbox.
  defaultCurators: ['npub10qdp2fc9ta6vraczxrcs8prqnv69fru2k6s2dj48gqjcylulmtjsg9arpj'],
  sandboxDomain: 'iframe.diy',
  esploraApis: [...DEFAULT_ESPLORA_APIS],
  moneroNodes: [...DEFAULT_MONERO_NODE_URLS],
  moneroPriceApi: DEFAULT_MONERO_PRICE_API,
  currencyDisplay: 'usd',
  sidebarWidgets: DEFAULT_SIDEBAR_WIDGETS,
  maxCachedEventAge: 604800,
};

/**
 * Parse and validate build-time ditto.json overrides from the env string.
 * Returns an empty object when no config file was provided or validation fails.
 */
function parseDittoConfig(): DittoConfig {
  try {
    const json = JSON.parse(import.meta.env.DITTO_CONFIG);
    if (!json) return {};
    return DittoConfigSchema.parse(json);
  } catch {
    return {};
  }
}

/**
 * Merge hardcoded defaults with build-time ditto.json overrides.
 * Deep-merges feedSettings so a partial override doesn't erase defaults.
 * Precedence (handled by AppProvider): user localStorage > build-time > hardcoded.
 */
const dittoConfig = parseDittoConfig();
const defaultConfig: AppConfig = {
  ...hardcodedConfig,
  ...dittoConfig,
  feedSettings: { ...hardcodedConfig.feedSettings, ...dittoConfig.feedSettings },
};

/** Runs the nsec paste guard inside `I18nProvider` so its toast is translated. */
function NsecPasteGuard() {
  useNsecPasteGuard();
  return null;
}

export function App() {
  return (
    <AppProvider storageKey={APP_CONFIG_STORAGE_KEY} defaultConfig={defaultConfig}>
      <I18nProvider>
        <NsecPasteGuard />
        <QueryClientProvider client={queryClient}>
          {/* The fallback asks for the passwords of password-locked accounts (keyLock.ts). */}
          <NostrLoginProvider storageKey={LOGIN_STORAGE_KEY} storage={loginStorage} fallback={<UnlockScreen />}>
            <ActiveAccountSync />
            <AutoLock />
            <LogoutCleanup />
            <NostrProvider>
              <NostrSync />
              <RelayAuthPrompt />
              <NotificationStream />
              <MoneroBackgroundSync />

              <PushNotificationsProvider>
                <NWCProvider>
                  <EmotionDevProvider>
                    <TooltipProvider>
                      <InitialSyncGate>
                        <AppRouter />
                      </InitialSyncGate>
                    </TooltipProvider>
                  </EmotionDevProvider>
                </NWCProvider>
              </PushNotificationsProvider>
            </NostrProvider>
          </NostrLoginProvider>
        </QueryClientProvider>
      </I18nProvider>
    </AppProvider>
  );
}

export default App;
