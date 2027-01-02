import { z } from 'zod';

import type { Theme, ContentWarningPolicy, QuickReaction } from '@/contexts/AppContext';
import type { CoreThemeColors, ThemeConfig, ThemesConfig } from '@/themes';
import { MAX_POW_DIFFICULTY, POW_CATEGORIES } from './pow';

// ─── Theme Schemas ───────────────────────────────────────────────────

/** Zod schema for Theme validation */
export const ThemeSchema = z.enum(['dark', 'light', 'system', 'custom']) satisfies z.ZodType<Theme>;


/**
 * HSL value string like "258 70% 55%" (decimals allowed). Strict, because it
 * is written into the theme's `<style>` as a CSS custom property.
 */
const HslValue = z.string().regex(/^\d{1,3}(\.\d+)?\s+\d{1,3}(\.\d+)?%\s+\d{1,3}(\.\d+)?%$/);

/** Zod schema for CoreThemeColors (the 3 core colors) */
export const CoreThemeColorsSchema = z.object({
  background: HslValue,
  text: HslValue,
  primary: HslValue,
}) satisfies z.ZodType<CoreThemeColors>;

/**
 * Legacy schema that accepts the old 19-token ThemeTokens format.
 * Used for backward compatibility when reading old configs/events.
 * Extracts core colors from legacy format.
 */
export const LegacyThemeTokensSchema = z.object({
  background: HslValue,
  foreground: HslValue,
  primary: HslValue,
}).passthrough();

/**
 * Legacy schema that accepts the old 4-color format (with secondary).
 * Strips the secondary field and normalizes to CoreThemeColors.
 */
export const LegacyFourColorSchema = z.object({
  background: HslValue,
  text: HslValue,
  primary: HslValue,
  secondary: HslValue,
}).transform(({ background, text, primary }): CoreThemeColors => ({
  background,
  text,
  primary,
}));

/**
 * Schema that accepts CoreThemeColors, legacy 4-color, or legacy ThemeTokens,
 * always normalizing to CoreThemeColors.
 */
export const ThemeColorsCompatSchema = z.union([
  CoreThemeColorsSchema,
  LegacyFourColorSchema,
  LegacyThemeTokensSchema.transform((legacy): CoreThemeColors => ({
    background: legacy.background,
    text: legacy.foreground,
    primary: legacy.primary,
  })),
]);

// ─── ThemeConfig Schemas ──────────────────────────────────────────────

/** Zod schema for ThemeFont */
export const ThemeFontSchema = z.object({
  family: z.string(),
  // Reject non-URL strings at the schema layer. Downstream consumers still
  // run the value through \`sanitizeUrl()\` to enforce \`https:\` and strip
  // \`javascript:\`/\`data:\` URIs before use — this is defense-in-depth.
  url: z.url().optional(),
});

/** Zod schema for ThemeBackground */
export const ThemeBackgroundSchema = z.object({
  url: z.url(),
  mode: z.enum(['cover', 'tile']).optional(),
  dimensions: z.string().optional(),
  mimeType: z.string().optional(),
  blurhash: z.string().optional(),
  surfaceOpacity: z.number().min(0).max(1).optional(),
});

/** Zod schema for ThemeSource */
export const ThemeSourceSchema = z.object({
  pubkey: z.string().regex(/^[0-9a-f]{64}$/),
  identifier: z.string().optional(),
});

/** Zod schema for the full ThemeConfig */
export const ThemeConfigSchema = z.object({
  title: z.string().optional(),
  colors: CoreThemeColorsSchema,
  font: ThemeFontSchema.optional(),
  titleFont: ThemeFontSchema.optional(),
  background: ThemeBackgroundSchema.optional(),
  source: ThemeSourceSchema.optional(),
});

/** Zod schema for ThemesConfig (light + dark theme configs) */
export const ThemesConfigSchema = z.object({
  light: z.lazy(() => ThemeConfigSchema),
  dark: z.lazy(() => ThemeConfigSchema),
}) satisfies z.ZodType<ThemesConfig>;

/**
 * Compat schema that accepts either the new ThemeConfig format or the old
 * bare CoreThemeColors format (and all legacy color variants), normalizing
 * to ThemeConfig.
 */
export const ThemeConfigCompatSchema = z.union([
  ThemeConfigSchema,
  // Bare CoreThemeColors (old format) → wrap in ThemeConfig
  ThemeColorsCompatSchema.transform((colors): ThemeConfig => ({ colors })),
]);

/** Zod schema for ContentWarningPolicy validation */
export const ContentWarningPolicySchema = z.enum(['blur', 'hide', 'show']) satisfies z.ZodType<ContentWarningPolicy>;

// ─── Feed & Relay Schemas ────────────────────────────────────────────

export const RelayMetadataSchema = z.object({
  relays: z.array(z.object({
    url: z.string().url(),
    read: z.boolean(),
    write: z.boolean(),
  })),
  updatedAt: z.number(),
  pubkey: z.string().optional(),
});

/** Zod schema for BlossomServerMetadata (BUD-03 kind 10063 server list). */
export const BlossomServerMetadataSchema = z.object({
  servers: z.array(z.string().url()),
  updatedAt: z.number(),
});

/**
 * Zod schema for FeedSettings validation.
 * All fields use .optional() so data with missing keys
 * (from older encrypted settings) doesn't reject the whole object.
 * Uses looseObject to preserve extra keys from newer encrypted settings.
 * Missing fields get filled in by the defaultConfig merge downstream.
 */
export const FeedSettingsSchema = z.looseObject({
  feedIncludePosts: z.boolean().optional(),
  feedIncludeComments: z.boolean().optional(),
  feedIncludeReposts: z.boolean().optional(),
  feedIncludeGenericReposts: z.boolean().optional(),
  feedIncludeReactions: z.boolean().optional(),
  feedIncludeZaps: z.boolean().optional(),
  feedIncludeArticles: z.boolean().optional(),
  showArticles: z.boolean().optional(),
  showHighlights: z.boolean().optional(),
  feedIncludeHighlights: z.boolean().optional(),
  showTorrents: z.boolean().optional(),
  feedIncludeTorrents: z.boolean().optional(),
  feedIncludeCampaigns: z.boolean().optional(),
  feedIncludeClassifiedListings: z.boolean().optional(),
  feedIncludeAttestations: z.boolean().optional(),
  feedIncludeReports: z.boolean().optional(),
  showEvents: z.boolean().optional(),
  feedIncludeEvents: z.boolean().optional(),
  showVines: z.boolean().optional(),
  showPolls: z.boolean().optional(),
  showTreasures: z.boolean().optional(),
  showTreasureGeocaches: z.boolean().optional(),
  showTreasureFoundLogs: z.boolean().optional(),
  showQuizzes: z.boolean().optional(),
  showQuizDefinitions: z.boolean().optional(),
  showQuizResults: z.boolean().optional(),
  feedIncludeQuizzes: z.boolean().optional(),
  feedIncludeQuizResults: z.boolean().optional(),
  showColors: z.boolean().optional(),
  showMemoryCards: z.boolean().optional(),
  showOcarinaSongs: z.boolean().optional(),
  showPeopleLists: z.boolean().optional(),
  showStreams: z.boolean().optional(),
  feedIncludeVines: z.boolean().optional(),
  feedIncludePolls: z.boolean().optional(),
  feedIncludeTreasureGeocaches: z.boolean().optional(),
  feedIncludeTreasureFoundLogs: z.boolean().optional(),
  feedIncludeColors: z.boolean().optional(),
  feedIncludeMemoryCards: z.boolean().optional(),
  feedIncludeOcarinaSongs: z.boolean().optional(),
  feedIncludePeopleLists: z.boolean().optional(),
  feedIncludeStreams: z.boolean().optional(),
  showDecks: z.boolean().optional(),
  feedIncludeDecks: z.boolean().optional(),
  showWebxdc: z.boolean().optional(),
  feedIncludeWebxdc: z.boolean().optional(),
  showProfileThemes: z.boolean().optional(),
  feedIncludeProfileThemes: z.boolean().optional(),
  showThemeDefinitions: z.boolean().optional(),
  feedIncludeThemeDefinitions: z.boolean().optional(),
  showProfileThemeUpdates: z.boolean().optional(),
  feedIncludeProfileThemeUpdates: z.boolean().optional(),
  showCustomProfileThemes: z.boolean().optional(),
  feedIncludeVoiceMessages: z.boolean().optional(),
  showEmojiPacks: z.boolean().optional(),
  feedIncludeEmojiPacks: z.boolean().optional(),
  showCustomEmojis: z.boolean().optional(),
  showUserStatuses: z.boolean().optional(),
  showMusic: z.boolean().optional(),
  feedIncludeMusicTracks: z.boolean().optional(),
  feedIncludeMusicPlaylists: z.boolean().optional(),
  showPodcasts: z.boolean().optional(),
  feedIncludePodcastEpisodes: z.boolean().optional(),
  feedIncludePodcastTrailers: z.boolean().optional(),
  showDevelopment: z.boolean().optional(),
  feedIncludeGitRepos: z.boolean().optional(),
  feedIncludeGitPushes: z.boolean().optional(),
  feedIncludeGitPatches: z.boolean().optional(),
  feedIncludeGitPullRequests: z.boolean().optional(),
  feedIncludeGitPrUpdates: z.boolean().optional(),
  feedIncludeGitIssues: z.boolean().optional(),
  feedIncludeGitStatusReopened: z.boolean().optional(),
  feedIncludeGitStatusResolved: z.boolean().optional(),
  feedIncludeGitStatusClosed: z.boolean().optional(),
  feedIncludeGitStatusDraft: z.boolean().optional(),
  feedIncludeCustomNips: z.boolean().optional(),
  feedIncludeNsiteRoots: z.boolean().optional(),
  feedIncludeNsiteNamed: z.boolean().optional(),
  feedIncludeNsiteSnapshots: z.boolean().optional(),
  feedIncludeZapstoreApps: z.boolean().optional(),
  feedIncludeZapstoreReleases: z.boolean().optional(),
  feedIncludeAppHandlers: z.boolean().optional(),
  feedIncludeSno: z.boolean().optional(),
  feedIncludeBlobbi: z.boolean().optional(),
  feedIncludeTarot: z.boolean().optional(),
  feedIncludeMagazines: z.boolean().optional(),
  feedIncludeMagazineIssues: z.boolean().optional(),
  feedIncludeEbooks: z.boolean().optional(),
  showBadgeAwards: z.boolean().optional(),
  feedIncludeBadgeAwards: z.boolean().optional(),
  showBirdstar: z.boolean().optional(),
  feedIncludeBirdDetections: z.boolean().optional(),
  feedIncludeBirdex: z.boolean().optional(),
  feedIncludeConstellations: z.boolean().optional(),
  feedIncludeLoveLists: z.boolean().optional(),
  feedIncludeTop8: z.boolean().optional(),
  feedIncludeRelayLists: z.boolean().optional(),
  feedIncludeExternalIdentities: z.boolean().optional(),
  feedIncludeProfileUpdates: z.boolean().optional(),
});

/** Schema for a NIP-01 filter object (lenient — allows variable placeholder strings). */
export const TabFilterSchema = z.record(z.string(), z.unknown());

/** Schema for a variable definition. */
export const TabVarDefSchema = z.object({
  name: z.string(),
  tagName: z.string(),
  pointer: z.string(),
});

export const SavedFeedSchema = z.object({
  id: z.string(),
  label: z.string(),
  filter: TabFilterSchema,
  vars: z.array(TabVarDefSchema).default([]),
  createdAt: z.number(),
});

// ─── AppConfigSchema ─────────────────────────────────────────────────

/**
 * Zod schema for the full AppConfig stored in localStorage.
 *
 * Uses ThemeConfigCompatSchema for the customTheme field so legacy
 * 19-token color objects still parse successfully.
 */
/** Most emojis that can be pinned to the quick-react row. */
export const MAX_QUICK_REACTIONS = 6;

export const QuickReactionSchema = z.object({
  emoji: z.string().min(1).max(256),
  url: z.string().optional(),
}) satisfies z.ZodType<QuickReaction>;

/** Pinned quick reactions; extras from a longer list are dropped rather than failing the parse. */
export const QuickReactionsSchema = z.array(QuickReactionSchema)
  .transform((arr) => arr.slice(0, MAX_QUICK_REACTIONS));

/**
 * An Ankh relay's URL: an https origin and `/`, or an http one on this machine, which only a development build can use. Those kept from before
 * Ankh had the `/` get it.
 */
const AnkhRelaySchema = z.string()
  .regex(/^(https:\/\/[^/?#@\s]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)\/?$/)
  .refine((url) => URL.canParse(url))
  .transform((url) => new URL(url).href);

export const AppConfigSchema = z.object({
  appName: z.string().optional(),
  appId: z.string().optional(),
  shareOrigin: z.string().url().optional(),
  homePage: z.string().optional(),
  clientName: z.string().optional(),
  /** NIP-19 naddr1 string for the kind 31990 handler event. */
  client: z.string().startsWith('naddr1').optional(),
  magicMouse: z.boolean().optional(),
  locale: z.string().optional(),
  theme: ThemeSchema,
  customTheme: ThemeConfigCompatSchema.optional(),
  autoShareTheme: z.boolean(),
  themes: ThemesConfigSchema.optional(),
  relayMetadata: RelayMetadataSchema,
  ankhRelays: z.array(AnkhRelaySchema).max(8),
  useAppRelays: z.boolean(),
  useUserRelays: z.boolean(),
  relayAuthPolicy: z.enum(['never', 'mine', 'ask', 'always']).optional(),
  relayAuthAllowed: z.array(z.string()).optional(),
  relayAuthDenied: z.array(z.string()).optional(),
  feedSettings: FeedSettingsSchema,
  sidebarOrder: z.array(z.string()),
  nip85StatsPubkey: z.string().refine(
    (val) => val.length === 0 || (val.length === 64 && /^[0-9a-f]{64}$/.test(val)),
    { message: 'Must be empty or a valid 64-character hex pubkey' }
  ),
  blossomServerMetadata: BlossomServerMetadataSchema,
  useAppBlossomServers: z.boolean(),
  faviconUrl: z.string(),
  linkPreviewUrl: z.string(),
  corsProxy: z.string(),
  contentWarningPolicy: ContentWarningPolicySchema,
  exemptFollowsFromFilters: z.boolean().optional(),
  muteWordsInProfiles: z.boolean().optional(),
  blurFollowReported: z.boolean().optional(),
  hideMediaFromStrangers: z.boolean().optional(),
  savedFeeds: z.array(z.unknown()).transform((arr) =>
    arr.flatMap((item) => {
      if (typeof item !== 'object' || item === null) return [];
      if ((item as Record<string, unknown>).destination !== undefined) return [];
      const result = SavedFeedSchema.safeParse(item);
      return result.success ? [result.data] : [];
    })
  ).optional().default([]),
  autoplayVideos: z.boolean(),
  stripTrackingParams: z.boolean().optional(),
  quickReactions: QuickReactionsSchema.optional(),
  imageQuality: z.enum(['compressed', 'original']),
  defaultCurators: z.array(z.string()),
  curators: z.array(z.string()).optional(),
  sandboxDomain: z.string().optional(),
  esploraApis: z.array(z.string().url()).min(1),
  moneroNodes: z.array(z.string().url()).min(1),
  moneroPriceApi: z.string().url(),
  currencyDisplay: z.enum(['usd', 'sats']).optional(),
  sidebarWidgets: z.array(z.object({
    id: z.string(),
    height: z.number().optional(),
  })).optional(),
  maxCachedEventAge: z.number().int().nonnegative().optional(),
  powDifficulty: z.number().int().min(0).max(MAX_POW_DIFFICULTY).optional(),
  powCategories: z.array(z.enum(POW_CATEGORIES)).optional(),
});

// ─── DittoConfigSchema (build-time ditto.json) ───────────────────────

/**
 * Schema for the build-time `ditto.json` configuration file.
 * Derived from AppConfigSchema with all fields made optional and strict
 * mode enabled so unknown keys are rejected.
 */
export const DittoConfigSchema = AppConfigSchema
  .partial()
  .strict();

/** Inferred type for the build-time configuration. */
export type DittoConfig = z.infer<typeof DittoConfigSchema>;

// ─── Content Filter Schemas ──────────────────────────────────────────

/** Zod schema for FilterRule validation */
export const FilterRuleSchema = z.object({
  type: z.enum(['kind', 'content-regex', 'tag', 'author-metadata']),
  field: z.string().optional(),
  operator: z.enum(['equals', 'contains', 'regex', 'not-equals', 'not-contains']),
  value: z.string(),
  caseSensitive: z.boolean().optional(),
});

/** Zod schema for ContentFilter validation */
export const ContentFilterSchema = z.object({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  rules: z.array(FilterRuleSchema),
  createdAt: z.number(),
  updatedAt: z.number(),
});

// ─── SavedFeed Schema ────────────────────────────────────────────────

// ─── EncryptedSettings Schema ────────────────────────────────────────

/**
 * Zod schema for EncryptedSettings validation.
 * All fields are optional since settings are incrementally synced.
 * Uses looseObject to preserve unknown keys from newer app versions.
 */
export const EncryptedSettingsSchema = z.looseObject({
  theme: ThemeSchema.optional(),
  customTheme: ThemeConfigCompatSchema.optional(),
  autoShareTheme: z.boolean().optional(),
  useAppRelays: z.boolean().optional(),
  useUserRelays: z.boolean().optional(),
  feedSettings: FeedSettingsSchema.optional(),
  contentFilters: z.array(ContentFilterSchema).optional(),
  contentWarningPolicy: ContentWarningPolicySchema.optional(),
  exemptFollowsFromFilters: z.boolean().optional(),
  muteWordsInProfiles: z.boolean().optional(),
  blurFollowReported: z.boolean().optional(),
  hideMediaFromStrangers: z.boolean().optional(),
  notificationsEnabled: z.boolean().optional(),
  notificationStyle: z.enum(['push', 'persistent']).optional(),
  notificationsCursor: z.number().optional(),
  ankhNotificationsCursor: z.string().optional(),
  notificationPreferences: z.object({
    reactions: z.boolean().optional(),
    reposts: z.boolean().optional(),
    zaps: z.boolean().optional(),
    mentions: z.boolean().optional(),
    comments: z.boolean().optional(),
    badges: z.boolean().optional(),
    letters: z.boolean().optional(),
    highlights: z.boolean().optional(),
    quizzes: z.boolean().optional(),
    onlyFollowing: z.boolean().optional(),
  }).optional(),
  lastSync: z.number().optional(),
  sidebarOrder: z.array(z.string()).optional(),
  sidebarWidgets: z.array(z.object({
    id: z.string(),
    height: z.number().optional(),
  })).optional(),
  homePage: z.string().optional(),
  showGlobalFeed: z.boolean().optional(),
  showCommunityFeed: z.boolean().optional(),
  communityData: z.object({
    domain: z.string(),
    label: z.string(),
    userCount: z.number(),
    nip05: z.record(z.string(), z.unknown()),
  }).optional(),
  autoplayVideos: z.boolean().optional(),
  stripTrackingParams: z.boolean().optional(),
  quickReactions: QuickReactionsSchema.optional(),
  curators: z.array(z.string()).nullable().optional(),
  corsProxy: z.string().optional(),
  faviconUrl: z.string().optional(),
  linkPreviewUrl: z.string().optional(),
  currencyDisplay: z.enum(['usd', 'sats']).optional(),
  emojiUsage: z.array(z.object({
    key: z.string(),
    url: z.string().optional(),
    pickerId: z.string().optional(),
    count: z.number(),
    usedAt: z.number(),
  })).optional(),
  savedFeeds: z.array(z.unknown()).transform((arr) =>
    arr.flatMap((item) => {
      if (typeof item !== 'object' || item === null) return [];
      if ((item as Record<string, unknown>).destination !== undefined) return [];
      const result = SavedFeedSchema.safeParse(item);
      return result.success ? [result.data] : [];
    })
  ).optional(),
});
