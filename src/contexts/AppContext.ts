import { createContext } from "react";
import type { PowCategory } from "@/lib/pow";
import type { RelayAuthPolicy } from "@/lib/relayPolicy";
import type { ThemeConfig, ThemesConfig } from "@/themes";

/**
 * A builtin theme whose colors are defined at build time.
 * "system" resolves to "light" or "dark" based on OS preference.
 * "custom" uses user-defined token values stored in `customTheme`.
 */
export type Theme = "light" | "dark" | "system" | "custom";

/**
 * How to handle events with a NIP-36 content-warning tag.
 * - "blur": Show a warning overlay; media is not loaded until the user reveals.
 * - "hide": Remove the event from view entirely.
 * - "show": Ignore the content-warning tag and display normally.
 */
export type ContentWarningPolicy = "blur" | "hide" | "show";

/**
 * How to display monetary amounts (zap totals, wallet balances, etc.).
 * - "usd": Convert sats to USD using the current BTC/USD price. Falls back
 *   to sats if the price is unavailable.
 * - "sats": Show the raw satoshi amount.
 *
 * Default: "usd".
 */
export type CurrencyDisplay = "usd" | "sats";

export interface RelayMetadata {
  /** List of relays with read/write permissions */
  relays: { url: string; read: boolean; write: boolean }[];
  /** Unix timestamp of when the relay list was last updated */
  updatedAt: number;
  /**
   * The account this list was read from or saved by. Unset for a list from
   * before this was recorded, or one edited while logged out. Another
   * account's list is never published to.
   */
  pubkey?: string;
}

/** Blossom server list metadata, mirroring RelayMetadata for parity with relay management. */
export interface BlossomServerMetadata {
  /** Ordered list of Blossom server URLs (most trusted/reliable first per BUD-03). */
  servers: string[];
  /** Unix timestamp of when the server list was last updated (from kind 10063 created_at). */
  updatedAt: number;
}

/** Which "Other Stuff" content types to show in the sidebar nav and include in feeds. */
export interface FeedSettings {
  /** Include text posts (kind 1) in the feed */
  feedIncludePosts: boolean;
  /** Include NIP-22 comments (kind 1111) in the feed */
  feedIncludeComments: boolean;
  /** Include reposts (kind 6) in the feed */
  feedIncludeReposts: boolean;
  /** Include generic reposts (kind 16) in the feed */
  feedIncludeGenericReposts: boolean;
  /** Include reactions (kind 7) in the feed, rendered as "X reacted to" overlays on the target event. Default: true. */
  feedIncludeReactions: boolean;
  /** Include zaps (Lightning kind 9735 + on-chain kind 8333) in the feed, rendered as "X zapped" overlays on the target event. Default: true. */
  feedIncludeZaps: boolean;
  /** Include long-form articles (kind 30023) in the feed */
  feedIncludeArticles: boolean;
  /** Show Articles (kind 30023) link in sidebar */
  showArticles: boolean;
  /** Show Highlights (kind 9802) link in sidebar */
  showHighlights: boolean;
  /** Include NIP-84 Highlights (kind 9802) in the follows/global feed */
  feedIncludeHighlights: boolean;
  /** Show Torrents (kind 2003) link in sidebar */
  showTorrents: boolean;
  /** Include NIP-35 torrents (kind 2003) in the follows/global feed */
  feedIncludeTorrents: boolean;
  /** Include Agora Fundraisers (kind 33863) in the follows/global feed */
  feedIncludeCampaigns: boolean;
  /** Include NIP-99 classified listings (kind 30402) in the follows/global feed */
  feedIncludeClassifiedListings: boolean;
  /** Include Attestations (kind 31871) in the follows/global feed */
  feedIncludeAttestations: boolean;
  /** Include NIP-56 Reports (kind 1984) in the follows/global feed */
  feedIncludeReports: boolean;
  /** Show Events (kind 31922/31923) link in sidebar */
  showEvents: boolean;
  /** Include calendar events in the follows/global feed */
  feedIncludeEvents: boolean;
  /** Show Vines (kind 34236) link in sidebar */
  showVines: boolean;
  /** Show Polls (kind 1068) link in sidebar */
  showPolls: boolean;
  /** Show Treasures link in sidebar */
  showTreasures: boolean;
  /** Show Treasure listings (kind 37516) in Treasures */
  showTreasureGeocaches: boolean;
  /** Show Found logs (kind 7516) in Treasures */
  showTreasureFoundLogs: boolean;
  /** Show Quizzes link in sidebar */
  showQuizzes: boolean;
  /** Show Quiz definitions (kind 37849) in Quizzes */
  showQuizDefinitions: boolean;
  /** Show Quiz results (kind 7849) in Quizzes */
  showQuizResults: boolean;
  /** Include Quiz definitions (kind 37849) in the follows/global feed */
  feedIncludeQuizzes: boolean;
  /** Include Quiz results (kind 7849) in the follows/global feed */
  feedIncludeQuizResults: boolean;
  /** Show Colors (kind 3367) link in sidebar */
  showColors: boolean;
  /** Show Memory Cards (kind 38192) link in sidebar */
  showMemoryCards: boolean;
  /** Show Ocarina Songs (kind 1853) link in sidebar */
  showOcarinaSongs: boolean;
  /** Show People Lists (kind 39089 follow packs, kind 30000 people sets) link in sidebar */
  showPeopleLists: boolean;
  /** Include Vines in the follows/global feed */
  feedIncludeVines: boolean;
  /** Include Polls in the follows/global feed */
  feedIncludePolls: boolean;
  /** Include Treasure listings in the follows/global feed */
  feedIncludeTreasureGeocaches: boolean;
  /** Include Treasure found logs in the follows/global feed */
  feedIncludeTreasureFoundLogs: boolean;
  /** Include Colors in the follows/global feed */
  feedIncludeColors: boolean;
  /** Include Memory Cards (kind 38192) in the follows/global feed */
  feedIncludeMemoryCards: boolean;
  /** Include Ocarina Songs (kind 1853) in the follows/global feed */
  feedIncludeOcarinaSongs: boolean;
  /** Include People Lists (kind 3 follow lists, kind 30000 people sets, kind 39089 follow packs) in the follows/global feed */
  feedIncludePeopleLists: boolean;
  /** Show Magic Decks (kind 37381) link in sidebar */
  showDecks: boolean;
  /** Include Magic Decks in the follows/global feed */
  feedIncludeDecks: boolean;
  /** Show Webxdc apps (NIP-94 kind 1063 with m=application/x-webxdc) link in sidebar */
  showWebxdc: boolean;
  /** Include Webxdc apps in the follows/global feed */
  feedIncludeWebxdc: boolean;
  /** Show Themes link in sidebar */
  showProfileThemes: boolean;
  /** Include Profile Theme updates in the follows/global feed (legacy key, maps to feedIncludeThemeDefinitions + feedIncludeProfileThemeUpdates) */
  feedIncludeProfileThemes: boolean;
  /** Show theme definitions (kind 36767) on Themes page */
  showThemeDefinitions: boolean;
  /** Include theme definitions in the follows/global feed */
  feedIncludeThemeDefinitions: boolean;
  /** Show profile theme updates (kind 16767) on Themes page */
  showProfileThemeUpdates: boolean;
  /** Include profile theme updates in the follows/global feed */
  feedIncludeProfileThemeUpdates: boolean;
  /** Show custom profile themes when visiting other users' profiles */
  showCustomProfileThemes: boolean;
  /** Include voice messages (kind 1222 + 1244) in the follows/global feed */
  feedIncludeVoiceMessages: boolean;
  /** Show NIP-30 custom emojis in the emoji picker */
  showCustomEmojis: boolean;
  /** Show Emoji Packs (kind 30030) link in sidebar */
  showEmojiPacks: boolean;
  /** Include Emoji Packs in the follows/global feed */
  feedIncludeEmojiPacks: boolean;
  /** Show Photos (NIP-68, kind 20) link in sidebar */
  showPhotos: boolean;
  /** Include Photos in the follows/global feed */
  feedIncludePhotos: boolean;
  /** Show Videos page (NIP-71 kinds 21/22) link in sidebar */
  showVideos: boolean;
  /** Include normal videos (kind 21) in the follows/global feed */
  feedIncludeNormalVideos: boolean;
  /** Include short videos (kind 22) in the follows/global feed */
  feedIncludeShortVideos: boolean;
  /** Show NIP-38 user statuses on profiles and note cards */
  showUserStatuses: boolean;
  /** Show Music (kind 36787 tracks + kind 34139 playlists) link in sidebar */
  showMusic: boolean;
  /** Include music tracks (kind 36787) in the follows/global feed */
  feedIncludeMusicTracks: boolean;
  /** Include music playlists (kind 34139) in the follows/global feed */
  feedIncludeMusicPlaylists: boolean;
  /** Show Podcasts (kind 30054 episodes + kind 30055 trailers) link in sidebar */
  showPodcasts: boolean;
  /** Include podcast episodes (kind 30054) in the follows/global feed */
  feedIncludePodcastEpisodes: boolean;
  /** Include podcast trailers (kind 30055) in the follows/global feed */
  feedIncludePodcastTrailers: boolean;
  /** Show Development (NIP-34 git, custom NIPs, nsites, apps) link in sidebar */
  showDevelopment: boolean;
  /** Include git repository announcements (kind 30617) in the follows/global feed */
  feedIncludeGitRepos: boolean;
  /** Include git pushes / repository state updates (kind 30618) in the follows/global feed */
  feedIncludeGitPushes: boolean;
  /** Include git patches (kind 1617) in the follows/global feed */
  feedIncludeGitPatches: boolean;
  /** Include git pull requests (kind 1618) in the follows/global feed */
  feedIncludeGitPullRequests: boolean;
  /** Include git pull request updates (kind 1619) in the follows/global feed */
  feedIncludeGitPrUpdates: boolean;
  /** Include git issues (kind 1621) in the follows/global feed */
  feedIncludeGitIssues: boolean;
  /** Include git reopened statuses (kind 1630) in the follows/global feed */
  feedIncludeGitStatusReopened: boolean;
  /** Include git resolved/applied/merged statuses (kind 1631) in the follows/global feed */
  feedIncludeGitStatusResolved: boolean;
  /** Include git closed statuses (kind 1632) in the follows/global feed */
  feedIncludeGitStatusClosed: boolean;
  /** Include git draft statuses (kind 1633) in the follows/global feed */
  feedIncludeGitStatusDraft: boolean;
  /** Include custom NIP proposals (kind 30817) in the follows/global feed */
  feedIncludeCustomNips: boolean;
  /** Include root nsite deployments (kind 15128) in the follows/global feed */
  feedIncludeNsiteRoots: boolean;
  /** Include named nsite deployments (kind 35128) in the follows/global feed */
  feedIncludeNsiteNamed: boolean;
  /** Include NIP-5A nsite manifest snapshots (kind 5128) in the follows/global feed */
  feedIncludeNsiteSnapshots: boolean;
  /** Include software app listings (kind 32267) in the follows/global feed */
  feedIncludeZapstoreApps: boolean;
  /** Include software release announcements (kind 30063) in the follows/global feed */
  feedIncludeZapstoreReleases: boolean;
  /** Include NIP-89 app handler announcements (kind 31990) in the follows/global feed */
  feedIncludeAppHandlers: boolean;
  /** Show Badges (NIP-58 kind 30009) link in sidebar */
  showBadges: boolean;
  /** Show badge definitions (kind 30009) on the Badges page */
  showBadgeDefinitions: boolean;
  /** Show profile badges (kind 10008/30008) on the Badges page */
  showProfileBadges: boolean;
  /** Show badge awards (kind 8) on the Badges page */
  showBadgeAwards: boolean;
  /** Include badge definitions (kind 30009) in the follows/global feed */
  feedIncludeBadgeDefinitions: boolean;
  /** Include profile badges (kind 10008/30008) in the follows/global feed */
  feedIncludeProfileBadges: boolean;
  /** Include badge awards (kind 8) in the follows/global feed */
  feedIncludeBadgeAwards: boolean;
  /** Include Request to Vanish events (kind 62) in the follows/global feed */
  feedIncludeVanish: boolean;
  /** Include NIP-65 relay list updates (kind 10002) in the follows/global feed */
  feedIncludeRelayLists: boolean;
  /** Include NIP-39 linked account updates (kind 10011) in the follows/global feed */
  feedIncludeExternalIdentities: boolean;
  /** Include profile metadata updates (kind 0) in the follows/global feed */
  feedIncludeProfileUpdates: boolean;
  /** Include Love List updates (kind 15683, see NIP.md) in the follows/global feed */
  feedIncludeLoveLists: boolean;
  /** Include Top 8 updates (kind 18678, see NIP.md) in the follows/global feed */
  feedIncludeTop8: boolean;
  /** Include Simple Nostr Objects (kind 33331 3D objects) in the follows/global feed */
  feedIncludeSno: boolean;
  /** Include Blobbi pet updates (kind 31124) in the follows/global feed */
  feedIncludeBlobbi: boolean;
  /** Include tarot readings (kind 2256, NIP-TR) in the follows/global feed */
  feedIncludeTarot: boolean;
  /** Include magazines (kind 34609) in the follows/global feed */
  feedIncludeMagazines: boolean;
  /** Include magazine issues (kind 39731) in the follows/global feed */
  feedIncludeMagazineIssues: boolean;
  /** Include ebooks (kind 33953) in the follows/global feed */
  feedIncludeEbooks: boolean;
  /** Show Birdstar (kind 2473 bird detections + kind 30621 custom constellations) link in sidebar */
  showBirdstar: boolean;
  /** Include bird detections (kind 2473) in the follows/global feed */
  feedIncludeBirdDetections: boolean;
  /** Include Birdex life lists (kind 12473) in the follows/global feed */
  feedIncludeBirdex: boolean;
  /** Include custom constellations (kind 30621) in the follows/global feed */
  feedIncludeConstellations: boolean;
  /** Include replies in the follows feed (default: true) */
  followsFeedShowReplies: boolean;
}

/**
 * A standard NIP-01 filter object that may contain variable placeholders
 * (`$name`) in string positions. After resolution, becomes a `NostrFilter`.
 */
export type TabFilter = Record<string, unknown>;

/** A variable definition for tab filters (extracted from `var` tags). */
export interface TabVarDef {
  /** Variable name including the `$` prefix, e.g. `"$follows"`. */
  name: string;
  /** Tag name to extract from the referenced event, e.g. `"p"`. */
  tagName: string;
  /** Event pointer: `e:<id>` or `a:<kind>:<pubkey>:<d-tag>`. May contain variables. */
  pointer: string;
}

/** A named feed tab saved from the search page. */
export interface SavedFeed {
  id: string;
  label: string;
  filter: TabFilter;
  vars: TabVarDef[];
  createdAt: number;
}

/** An emoji pinned to the quick-react row. */
export interface QuickReaction {
  /** The emoji itself, or `:shortcode:` for a custom NIP-30 emoji. */
  emoji: string;
  /** Custom emoji image URL, kept so the pin survives removing its pack. */
  url?: string;
}

export interface AppConfig {
  /** Application display name used in page titles, UI text, and branding. Default: "Ditto". */
  appName: string;
  /** Application identifier used as a prefix for application-specific metadata (NIP-78 d-tags, etc). Default: "ditto". */
  appId: string;
  /**
   * Canonical origin used when generating shareable URLs (QR codes, copy-link,
   * remote-login callbacks, etc). Falls back to `window.location.origin` when
   * unset. Configure this in `ditto.json` for native builds, where
   * `window.location.origin` is `capacitor://localhost` or `https://localhost`.
   * Must NOT include a trailing slash.
   */
  shareOrigin?: string;
  /** Sidebar item ID to display on the homepage ("/"). Default: "feed". */
  homePage: string;
  /** Display name used in the NIP-89 "client" tag. Falls back to `appName` when not set. */
  clientName?: string;
  /** NIP-19 `naddr1…` identifying this client's kind 31990 handler event. Decoded at publish time to produce the `31990:<pubkey>:<d-tag>` addr and relay hint for the "client" tag per NIP-89. */
  client?: string;
  /** Enable Magic Mouse mode: cursor/finger emanates magical fire in the primary color */
  magicMouse: boolean;
  /**
   * Interface language, e.g. "en", "de", "ja". When unset, the browser/OS
   * locale is used (the "System default" option in the language picker).
   */
  locale?: string;
  /** Current theme */
  theme: Theme;
  /** Custom theme config (colors, fonts, background). Only used when theme === "custom". */
  customTheme?: ThemeConfig;
  /** Automatically publish custom theme changes to profile (kind 16767). Default: true. */
  autoShareTheme: boolean;
  /** Configured light and dark themes. Overrides the builtin themes when set. */
  themes?: ThemesConfig;
  /** NIP-65 relay list metadata */
  relayMetadata: RelayMetadata;
  /** Ankh relays, each by its https origin and `/`, that Ankh records are read from and published to. Not Nostr relays. */
  ankhRelays: string[];
  /** Whether to use app default relays in addition to user relays */
  useAppRelays: boolean;
  /**
   * Whether to include the user's personal NIP-65 relay list in the effective relay set.
   * Defaults to `false` — users must opt-in via Settings → Network to actually connect
   * to their own relays. Until enabled, only the app-default relays are used (assuming
   * `useAppRelays` is true).
   */
  useUserRelays: boolean;
  /**
   * When to answer a relay's NIP-42 AUTH challenge, which tells the relay who
   * is connecting. Default: `mine` — the user's and the app's relays only.
   */
  relayAuthPolicy?: RelayAuthPolicy;
  /** Relays the user chose to always authenticate to from an AUTH prompt. */
  relayAuthAllowed?: string[];
  /** Relays the user chose never to authenticate to from an AUTH prompt. */
  relayAuthDenied?: string[];
  /** Feed and sidebar content settings */
  feedSettings: FeedSettings;
  /** Ordered list of sidebar item IDs (built-in + extra-kind). */
  sidebarOrder: string[];
  /** NIP-85 stats pubkey source (hex format) */
  nip85StatsPubkey: string;
  /**
   * Blossom file upload server metadata (BUD-03).
   * `servers` is the user's personal list, synced from/to kind 10063.
   * App default servers are managed separately via APP_BLOSSOM_SERVERS.
   */
  blossomServerMetadata: BlossomServerMetadata;
  /**
   * Whether to use app default Blossom servers in addition to the user's kind 10063 servers.
   * Mirrors `useAppRelays` semantics for Blossom.
   */
  useAppBlossomServers: boolean;
  /** Favicon URI template. Supports RFC 6570 variables: {href}, {origin}, {hostname}, etc. */
  faviconUrl: string;
  /** Link preview URI template. Supports RFC 6570 variables: {url}, {href}, {origin}, {hostname}, etc. Returns OEmbed JSON. */
  linkPreviewUrl: string;
  /** CORS proxy URI template. Use {href} as placeholder for the target URL (URL-encoded). */
  corsProxy: string;
  /** How to handle NIP-36 content-warning events (blur, hide, or show). Default: "blur". */
  contentWarningPolicy: ContentWarningPolicy;
  /**
   * Exempt followed accounts from content-based filters (muted hashtags and
   * muted words). Explicit pubkey and thread mutes still apply. Synced across
   * devices via encrypted settings. Default: false.
   */
  exemptFollowsFromFilters: boolean;
  /**
   * Also hide posts from accounts whose profile (name, bio, NIP-05, website)
   * contains a muted word. Synced across devices via encrypted settings.
   * Default: false.
   */
  muteWordsInProfiles: boolean;
  /**
   * Blur posts that people you follow reported (NIP-56 kind 1984), like posts
   * with a content warning. Synced across devices via encrypted settings.
   * Default: false.
   */
  blurFollowReported?: boolean;
  /**
   * Hide media (images, video, audio) from accounts you don't follow behind a
   * click-to-reveal overlay. Text still shows; only posts with media are
   * gated, and only when you're logged in. Synced across devices via encrypted
   * settings. Default: false.
   */
  hideMediaFromStrangers: boolean;
  /** Saved home feed tabs. Cached locally so they appear instantly on load. */
  savedFeeds: SavedFeed[];
  /** Autoplay videos in feeds and previews (muted). Default: false. */
  autoplayVideos: boolean;
  /**
   * Whether tracking parameters are stripped from links — both from what this
   * client PUBLISHES and from what it renders and fetches. Default: true.
   *
   * A share sheet's URL usually carries a per-share identifier (YouTube's
   * `si=`), a click id (`fbclid`, `gclid`) or a campaign tag (`utm_*`), which
   * on a note published to a relay is forwarded to every reader and to
   * everything that follows the link on their behalf, the link-preview
   * unfurler included. Only named parameters are removed, so the link still
   * resolves to the same page — see `lib/trackingParams.ts`.
   */
  stripTrackingParams: boolean;
  /**
   * Emojis the user pinned to the front of the quick-react row, in order (at
   * most 6). Slots left over fill with their most-used emojis. Unset or empty
   * means the row is learned entirely from usage.
   */
  quickReactions?: QuickReaction[];
  /** Image upload quality: "compressed" resizes/optimizes, "original" uploads as-is. Default: "compressed". */
  imageQuality: 'compressed' | 'original';
  /**
   * This build's curators (see `lib/discoverCurators.ts`): `npub`/hex accounts
   * (with who they follow) and `naddr` lists. They define the Ditto feed, and
   * Discover for anyone without follows of their own.
   */
  defaultCurators: string[];
  /** The user's own curators, replacing `defaultCurators`. Unset means the default; empty means none. */
  curators?: string[];
  /** Wildcard domain used for iframe sandboxing (e.g. "iframe.diy"). Default: "iframe.diy". */
  sandboxDomain: string;
  /**
   * Ordered list of base URLs for Esplora-compatible Bitcoin REST APIs.
   * Used by the wallet, on-chain zap flows, and NIP-73 Bitcoin tx/address
   * pages. Each URL is the standard Esplora REST root (no version segment,
   * no trailing slash). The list is tried in order with exponential-backoff
   * failover on `429` / `5xx` responses — see `src/lib/esplora.ts`.
   *
   * The first entry is treated as the primary. The mempool.space `/v1/prices`
   * extension is appended by the price call; endpoints that don't speak it
   * (e.g. Blockstream's Esplora) are silently skipped via a `404` soft-failover.
   *
   * Default:
   * ```
   * [
   *   'https://mempool.space/api',
   *   'https://mempool.emzy.de/api',
   *   'https://blockstream.info/api',
   * ]
   * ```
   */
  esploraApis: string[];
  /**
   * Ordered list of Monero remote nodes (`monerod` RPC origins) used by the
   * Monero wallet.
   *
   * Unlike `esploraApis` — where the server only ever sees an address — a
   * Monero wallet scans the chain itself, so the node learns the user's IP and
   * request timing. Which node is in use is therefore a privacy decision, and
   * the list is exposed in Settings.
   *
   * Entries must send CORS headers (including on the binary `/getblocks.bin`
   * endpoint) or a browser cannot sync against them at all; see
   * `src/lib/monero/nodes.ts`.
   *
   * Default: see `DEFAULT_MONERO_NODE_URLS`.
   */
  moneroNodes: string[];
  /**
   * Endpoint returning the XMR spot price.
   *
   * Defaults to Kraken's public ticker, which needs no API key and no
   * vendor-operated middleman — the same approach Monerujo takes. Override to
   * point at any endpoint whose response `src/lib/monero/price.ts` can parse.
   */
  moneroPriceApi: string;
  /**
   * How to display monetary amounts (zap totals, wallet balances, etc.).
   * "usd" converts sats to USD via the current BTC price; "sats" shows raw
   * satoshi amounts. Default: "usd".
   */
  currencyDisplay: CurrencyDisplay;
  /** Ordered list of right sidebar widget configs. Each entry is a widget type ID with optional display settings. */
  sidebarWidgets: WidgetConfig[];
  /**
   * Maximum age, in seconds, of events kept in the local IndexedDB event
   * cache. After each write flush, events older than this are pruned based on
   * their author: a logged-in account's own events are never evicted (any
   * kind); a followed account's replaceable/addressable events are never
   * evicted, but its regular events are; everyone else's events are evicted
   * regardless of kind. "Followed" is the union of all logged-in accounts'
   * contact lists. A non-positive value disables age-based eviction.
   * Default: 604800 (7 days).
   */
  maxCachedEventAge: number;
  /**
   * NIP-13 proof-of-work bits mined into every event this device publishes
   * (`lib/pow.ts`), for relays that ask for it. Unset or 0 is off.
   */
  powDifficulty?: number;
  /**
   * Which groups of kinds get `powDifficulty` mined into them (see
   * `POW_CATEGORIES` in `lib/pow.ts`). Unset uses `DEFAULT_POW_CATEGORIES`.
   */
  powCategories?: PowCategory[];
}

/** Configuration for a single widget in the right sidebar. */
export interface WidgetConfig {
  /** Widget type identifier (e.g. "trends", "blobbi", "wikipedia", "bluesky"). */
  id: string;
  /** User-configured height in pixels. Overrides the widget's default height. */
  height?: number;
}

export interface AppContextType {
  /** Current application configuration */
  config: AppConfig;
  /** Update configuration using a callback that receives current config and returns new config */
  updateConfig: (
    updater: (currentConfig: Partial<AppConfig>) => Partial<AppConfig>,
  ) => void;
}

export const AppContext = createContext<AppContextType | undefined>(undefined);
