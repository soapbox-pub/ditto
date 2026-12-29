import { NostrLoginProvider } from "@nostrify/react/login";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { AppProvider } from "@/components/AppProvider";
import NostrProvider from "@/components/NostrProvider";
import type { AppConfig } from "@/contexts/AppContext";
import { NWCProvider } from "@/contexts/NWCContext";
import { I18nProvider } from "@/components/I18nProvider";
import { DEFAULT_FAVICON_URL, DEFAULT_LINK_PREVIEW_URL } from "@/lib/apiUrls";

interface TestAppProps {
  children: React.ReactNode;
}

export function TestApp({ children }: TestAppProps) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  const defaultConfig: AppConfig = {
    appName: "Ditto",
    appId: "ditto",
    homePage: "feed",
    theme: "light",
    autoShareTheme: true,
    useAppRelays: true,
    useUserRelays: false,
    relayMetadata: {
      relays: [{ url: "wss://relay.primal.net", read: true, write: true }],
      updatedAt: 0,
    },
    ankhRelays: ["https://relay.example/"],
    feedSettings: {
      feedIncludePosts: true,
      feedIncludeComments: true,
      feedIncludeReposts: true,
      feedIncludeGenericReposts: true,
      feedIncludeReactions: false,
      feedIncludeZaps: false,
      feedIncludeArticles: false,
      showArticles: false,
      showHighlights: false,
      feedIncludeHighlights: false,
      showTorrents: false,
      feedIncludeTorrents: false,
      feedIncludeCampaigns: false,
      feedIncludeClassifiedListings: false,
      feedIncludeAttestations: false,
      feedIncludeReports: false,
      showEvents: false,
      feedIncludeEvents: false,
      showVines: true,
      showPolls: false,
      showTreasures: false,
      showTreasureGeocaches: true,
      showTreasureFoundLogs: true,
      showQuizzes: false,
      showQuizDefinitions: true,
      showQuizResults: true,
      feedIncludeQuizzes: false,
      feedIncludeQuizResults: false,
      showColors: false,
      showMemoryCards: false,
      showOcarinaSongs: false,
      showPeopleLists: true,
      feedIncludeVines: false,
      feedIncludePolls: false,
      feedIncludeTreasureGeocaches: false,
      feedIncludeTreasureFoundLogs: false,
      feedIncludeColors: false,
      feedIncludeMemoryCards: false,
      feedIncludeOcarinaSongs: false,
      feedIncludePeopleLists: false,
      showDecks: false,
      feedIncludeDecks: false,
      showWebxdc: false,
      feedIncludeWebxdc: false,
      showProfileThemes: false,
      feedIncludeProfileThemes: true,
      showThemeDefinitions: true,
      feedIncludeThemeDefinitions: true,
      showProfileThemeUpdates: true,
      feedIncludeProfileThemeUpdates: true,
      showCustomProfileThemes: true,
      feedIncludeVoiceMessages: false,
      showCustomEmojis: true,
      showEmojiPacks: false,
      feedIncludeEmojiPacks: false,
      showPhotos: true,
      feedIncludePhotos: true,
      showVideos: true,
      feedIncludeNormalVideos: true,
      feedIncludeShortVideos: true,
      showUserStatuses: true,
      showMusic: false,
      feedIncludeMusicTracks: false,
      feedIncludeMusicPlaylists: false,
      showPodcasts: false,
      feedIncludePodcastEpisodes: false,
      feedIncludePodcastTrailers: false,
      showDevelopment: false,
      feedIncludeGitRepos: false,
      feedIncludeGitPushes: false,
      feedIncludeGitPatches: false,
      feedIncludeGitPullRequests: false,
      feedIncludeGitPrUpdates: false,
      feedIncludeGitIssues: false,
      feedIncludeGitStatusReopened: false,
      feedIncludeGitStatusResolved: false,
      feedIncludeGitStatusClosed: false,
      feedIncludeGitStatusDraft: false,
      feedIncludeCustomNips: false,
      feedIncludeNsiteRoots: false,
      feedIncludeNsiteNamed: false,
      feedIncludeNsiteSnapshots: false,
      feedIncludeZapstoreApps: false,
      feedIncludeZapstoreReleases: false,
      feedIncludeAppHandlers: false,
      showBadges: false,
      showBadgeDefinitions: true,
      showProfileBadges: true,
      showBadgeAwards: true,
      feedIncludeBadgeDefinitions: false,
      feedIncludeProfileBadges: false,
      feedIncludeBadgeAwards: false,
      feedIncludeVanish: true,
      feedIncludeRelayLists: false,
      feedIncludeExternalIdentities: false,
      feedIncludeProfileUpdates: false,
      feedIncludeLoveLists: true,
      feedIncludeTop8: true,
      feedIncludeSno: true,
      feedIncludeBlobbi: true,
      feedIncludeTarot: false,
      feedIncludeMagazines: false,
      feedIncludeMagazineIssues: false,
      feedIncludeEbooks: false,
      showBirdstar: false,
      feedIncludeBirdDetections: false,
      feedIncludeBirdex: false,
      feedIncludeConstellations: false,
      followsFeedShowReplies: true,
    },
    sidebarOrder: [],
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
    magicMouse: false,
    contentWarningPolicy: "blur",
    exemptFollowsFromFilters: false,
    muteWordsInProfiles: false,
    hideMediaFromStrangers: false,
    savedFeeds: [],
    autoplayVideos: false,
    stripTrackingParams: true,
    imageQuality: 'compressed',
    defaultCurators: [],
    sandboxDomain: 'iframe.diy',
    esploraApis: ['https://mempool.space/api'],
    moneroNodes: ['https://xmr-node.cakewallet.com:18081'],
    moneroPriceApi: 'https://api.kraken.com/0/public/Ticker?pair=XMRUSD',
    currencyDisplay: 'usd',
    sidebarWidgets: [],
    maxCachedEventAge: 604800,
  };

  return (
    <AppProvider storageKey="test-app-config" defaultConfig={defaultConfig}>
      <I18nProvider>
        <QueryClientProvider client={queryClient}>
          <NostrLoginProvider storageKey="test-login">
            <NostrProvider>
              <NWCProvider>
                <BrowserRouter>{children}</BrowserRouter>
              </NWCProvider>
            </NostrProvider>
          </NostrLoginProvider>
        </QueryClientProvider>
      </I18nProvider>
    </AppProvider>
  );
}

export default TestApp;
