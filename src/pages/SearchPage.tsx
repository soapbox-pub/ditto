import { profileName } from '@/lib/getDisplayName';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import { useAppContext } from '@/hooks/useAppContext';
import {
  SlidersHorizontal,
  Search as SearchIcon,
  UserRoundCheck,
  User,
  RotateCcw,
  BookmarkPlus,
  Check,
  Loader2,
  Globe, Users, UserSearch,
  Clock, Flame, TrendingUp,
  ShieldAlert,
} from 'lucide-react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useInView } from '@/hooks/useInView';
import { Link, useSearchParams } from 'react-router-dom';
import { useNostr } from '@nostrify/react';
import { useQuery } from '@tanstack/react-query';
import { BlockedSearchNotice } from '@/components/BlockedSearchNotice';
import { NoteCard } from '@/components/NoteCard';
import { containsBlockedTerm } from '@/lib/blockedTerms';
import { PullToRefresh } from '@/components/PullToRefresh';
import { NewPostsPill } from '@/components/NewPostsPill';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { parseProfileImeta } from '@/lib/profileImeta';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import { HelpTip } from '@/components/HelpTip';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { EmojifiedText } from '@/components/CustomEmoji';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { buildKindOptions } from '@/lib/feedFilterUtils';
import { KindPicker, AuthorChip, AuthorFilterDropdown } from '@/components/SavedFeedFiltersEditor';
import { useSearchProfiles } from '@/hooks/useSearchProfiles';
import { useAuthor } from '@/hooks/useAuthor';
import { MAIN_PROTOCOL } from '@/ankh/accounts';
import { AnkhFeedRow } from '@/ankh/components/AnkhFeedRow';
import { AnkhPersonRow } from '@/ankh/components/AnkhPerson';
import { useAnkhUser } from '@/ankh/hooks/useAnkh';
import { useAnkhFeed } from '@/ankh/hooks/useAnkhFeed';
import { useMyAnkhFollows } from '@/ankh/hooks/useAnkhFollows';
import { useAnkhPeopleSearch } from '@/ankh/hooks/useAnkhPeopleSearch';
import { feedFilter } from '@/ankh/lib/feedFilters';
import { useMixedFeed } from '@/hooks/useMixedFeed';
import { useStreamPosts } from '@/hooks/useStreamPosts';
import { useSavedFeeds } from '@/hooks/useSavedFeeds';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useProfileTabs } from '@/hooks/useProfileTabs';
import { usePublishProfileTabs } from '@/hooks/usePublishProfileTabs';
import { useFollowList } from '@/hooks/useFollowActions';
import { useMutedAuthorFilter } from '@/hooks/useMutedAuthorFilter';
import { useReplyFlood } from '@/hooks/useReplyFlood';
import { useUserLists, useMatchedListId } from '@/hooks/useUserLists';
import { useFollowPacks } from '@/hooks/useFollowPacks';

import { ListPackPicker } from '@/components/SavedFeedFiltersEditor';

import { VerifiedNip05Text } from '@/components/Nip05Badge';
import { SubHeaderBar } from '@/components/SubHeaderBar';
import { TabButton } from '@/components/TabButton';
import { ARC_OVERHANG_PX } from '@/components/ArcBackground';
import { cn, parseKindFilter } from '@/lib/utils';
import type { TabFilter } from '@/contexts/AppContext';
import { useLayoutOptions } from '@/contexts/LayoutContext';
import { PageHeader } from '@/components/PageHeader';
import { DittoLogo } from '@/components/DittoLogo';
import { buildFeedItems, dedupeFeedItems, feedItemKey, type FeedItem } from '@/lib/feedUtils';
import { LazyFeedItem } from '@/components/LazyFeedItem';
import * as nip19 from '@/lib/nip19';

type TabType = 'posts' | 'accounts';

/**
 * A rendered posts-tab row: either a single feed item, or a collapsed run of
 * consecutive likely-spam items folded in place (see `feedRows`).
 */
type FeedRow =
  | { type: 'item'; item: FeedItem }
  | { type: 'flood'; key: string; items: FeedItem[] };

const rowTime = (row: FeedRow) => (row.type === 'item' ? row.item : row.items[0]).sortTimestamp * 1000;
const rowKey = (row: FeedRow) => (row.type === 'item' ? feedItemKey(row.item) : row.key);
const rowEvent = (row: FeedRow) => (row.type === 'item' ? row.item.event : undefined);

const VALID_TABS: TabType[] = ['posts', 'accounts'];

function parseTab(value: string | null): TabType {
  return VALID_TABS.includes(value as TabType) ? (value as TabType) : 'posts';
}

const VALID_AUTHOR_SCOPES = ['anyone', 'follows', 'people'] as const;
type AuthorScope = typeof VALID_AUTHOR_SCOPES[number];

const VALID_SORTS = ['new', 'hot', 'trending'] as const;
type SortPref = typeof VALID_SORTS[number];

const DEFAULT_FILTERS = {
  includeReplies: true,
  onlyDitto: false,
  mediaType: 'all' as const,
  language: 'global',
  platform: 'nostr' as const,
  kindFilter: 'all',
  customKindText: '',
  authorScope: 'anyone' as AuthorScope,
  sort: 'new' as SortPref,
};

const MEDIA_LABELS = defineMessages({
  all: { id: 'search.media.all', defaultMessage: 'All' },
  images: { id: 'search.media.images', defaultMessage: 'Images' },
  videos: { id: 'search.media.videos', defaultMessage: 'Videos' },
  vines: { id: 'search.media.shorts', defaultMessage: 'Shorts' },
  none: { id: 'search.media.none', defaultMessage: 'No media' },
});

const LANGUAGE_LABELS = defineMessages({
  global: { id: 'search.language.global', defaultMessage: 'Global' },
  en: { id: 'search.language.en', defaultMessage: 'English' },
  es: { id: 'search.language.es', defaultMessage: 'Spanish' },
  fr: { id: 'search.language.fr', defaultMessage: 'French' },
  de: { id: 'search.language.de', defaultMessage: 'German' },
  ja: { id: 'search.language.ja', defaultMessage: 'Japanese' },
  zh: { id: 'search.language.zh', defaultMessage: 'Chinese' },
});

const AUTHOR_SCOPE_LABELS = defineMessages({
  anyone: { id: 'search.from.anyone', defaultMessage: 'Anyone' },
  follows: { id: 'search.from.follows', defaultMessage: 'Follows' },
  people: { id: 'search.from.people', defaultMessage: 'People' },
});

const SORT_LABELS = defineMessages({
  new: { id: 'search.sort.new', defaultMessage: 'New' },
  hot: { id: 'search.sort.hot', defaultMessage: 'Hot' },
  trending: { id: 'search.sort.trending', defaultMessage: 'Trending' },
});

/** Parse a boolean from a URL param, returning defaultVal if absent/invalid. */
function parseBoolParam(value: string | null, defaultVal: boolean): boolean {
  if (value === null) return defaultVal;
  return value !== 'false';
}

export function SearchPage() {
  const intl = useIntl();
  const { config } = useAppContext();
  const searchTitle = intl.formatMessage({ id: 'nav.search', defaultMessage: 'Search' });

  useSeoMeta({
    title: `${searchTitle} | ${config.appName}`,
    description: intl.formatMessage({ id: 'search.seoDescription', defaultMessage: 'Search Nostr' }),
  });

  useLayoutOptions({ hasSubHeader: true });

  const [searchParams, setSearchParams] = useSearchParams();

  // Derive tab directly from URL — single source of truth
  const activeTab = parseTab(searchParams.get('tab'));

  // SearchPage only tracks the debounced value — raw keystroke state lives in
  // the SearchInput child component so typing doesn't re-render the whole page.
  // The query is derived directly from the URL `q` param (single source of
  // truth), so any navigation that changes it — sidebar search, the mobile
  // search sheet doing navigate('/search?q=...'), or browser back/forward —
  // is reflected immediately without a fragile URL↔state sync.
  const debouncedSearchQuery = searchParams.get('q') ?? '';
  // Blocked terms (see blockedTerms.ts) are never sent anywhere; the search
  // hooks skip them, and the page shows BlockedSearchNotice instead.
  const queryBlocked = containsBlockedTerm(debouncedSearchQuery);
  const [filtersOpen, setFiltersOpen] = useState(false);

  // ── Filter state — all derived from URL params ──────────────────────────
  const includeReplies = parseBoolParam(searchParams.get('replies'), DEFAULT_FILTERS.includeReplies);
  const onlyDitto = parseBoolParam(searchParams.get('ditto'), DEFAULT_FILTERS.onlyDitto);
  const VALID_MEDIA_TYPES = ['all', 'images', 'videos', 'vines', 'none'] as const;
  type MediaType = typeof VALID_MEDIA_TYPES[number];
  const rawMedia = searchParams.get('media') ?? DEFAULT_FILTERS.mediaType;
  const mediaType: MediaType = (VALID_MEDIA_TYPES as readonly string[]).includes(rawMedia) ? (rawMedia as MediaType) : DEFAULT_FILTERS.mediaType;
  const language = searchParams.get('lang') ?? DEFAULT_FILTERS.language;
  const VALID_PLATFORMS = ['nostr', 'activitypub', 'atproto'] as const;
  type PlatformType = typeof VALID_PLATFORMS[number];
  const rawPlatform = searchParams.get('platform') ?? DEFAULT_FILTERS.platform;
  const platform: PlatformType = (VALID_PLATFORMS as readonly string[]).includes(rawPlatform) ? (rawPlatform as PlatformType) : DEFAULT_FILTERS.platform;
  const kindFilter = searchParams.get('kind') ?? DEFAULT_FILTERS.kindFilter;
  const customKindText = searchParams.get('customKind') ?? DEFAULT_FILTERS.customKindText;
  const rawAuthorScope = searchParams.get('authorScope') ?? DEFAULT_FILTERS.authorScope;
  const authorScope: AuthorScope = (VALID_AUTHOR_SCOPES as readonly string[]).includes(rawAuthorScope)
    ? (rawAuthorScope as AuthorScope)
    : DEFAULT_FILTERS.authorScope;
  // Multiple authors stored as repeated ?author= params
  const authorPubkeys = useMemo(() => searchParams.getAll('author'), [searchParams]);
  const rawSort = searchParams.get('sort') ?? DEFAULT_FILTERS.sort;
  const sort: SortPref = (VALID_SORTS as readonly string[]).includes(rawSort)
    ? (rawSort as SortPref)
    : DEFAULT_FILTERS.sort;
  // ────────────────────────────────────────────────────────────────────────

  // Helper to update a single URL param
  const setParam = useCallback((key: string, value: string, defaultValue: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value === defaultValue) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const setIncludeReplies = useCallback((v: boolean) => setParam('replies', String(v), String(DEFAULT_FILTERS.includeReplies)), [setParam]);
  const setOnlyDitto = useCallback((v: boolean) => setParam('ditto', String(v), String(DEFAULT_FILTERS.onlyDitto)), [setParam]);
  const setMediaType = useCallback((v: string) => setParam('media', v, DEFAULT_FILTERS.mediaType), [setParam]);
  const setLanguage = useCallback((v: string) => setParam('lang', v, DEFAULT_FILTERS.language), [setParam]);
  const setPlatform = useCallback((v: string) => setParam('platform', v, DEFAULT_FILTERS.platform), [setParam]);
  const setSort = useCallback((v: string) => setParam('sort', v, DEFAULT_FILTERS.sort), [setParam]);
  const setKindFilter = useCallback((v: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (v === DEFAULT_FILTERS.kindFilter) {
        next.delete('kind');
      } else {
        next.set('kind', v);
      }
      if (v !== 'custom') next.delete('customKind');
      return next;
    }, { replace: true });
  }, [setSearchParams]);
  const setCustomKindText = useCallback((v: string) => setParam('customKind', v, DEFAULT_FILTERS.customKindText), [setParam]);

  const setAuthorScope = useCallback((scope: AuthorScope) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (scope === DEFAULT_FILTERS.authorScope) {
        next.delete('authorScope');
      } else {
        next.set('authorScope', scope);
      }
      // Clear specific authors when switching away from 'people'
      if (scope !== 'people') {
        next.delete('author');
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  /** Replace the current author list with the pubkeys from a Follow Set or Pack. */
  const setAuthorsFromList = useCallback((pubkeys: string[]) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('author');
      pubkeys.forEach((pk) => next.append('author', pk));
      next.set('authorScope', 'people');
      return next;
    }, { replace: true });
  }, [setSearchParams]);



  // Update tab in URL
  const setActiveTab = useCallback((tab: TabType) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (tab === 'posts') {
        next.delete('tab');
      } else {
        next.set('tab', tab);
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  // Write the debounced search input to the URL `q` param (the single source
  // of truth). Debounced upstream by SearchInput so typing isn't disruptive.
  const setSearchQuery = useCallback((value: string) => {
    const trimmed = value.trim();
    setSearchParams((prev) => {
      const currentQ = prev.get('q') ?? '';
      if (trimmed === currentQ) {
        // No change — return the same object so React Router skips a history update.
        return prev;
      }
      const next = new URLSearchParams(prev);
      if (trimmed) {
        next.set('q', trimmed);
      } else {
        next.delete('q');
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  // NOTE: Previously this redirected NIP-19/NIP-05 identifiers away from the
  // search page. Now identifiers are handled as autocomplete suggestions in the
  // search dropdowns, and submitting always performs a text search.

  const protocols = useMemo(() => [platform], [platform]);

  // When "Only Ditto users" is on, scope the query to the app's NIP-89 client
  // tag value (defaults to "Ditto"). Empty array = no client filter.
  const clientTags = useMemo<string[] | undefined>(
    () => (onlyDitto ? [config.clientName ?? config.appName] : undefined),
    [onlyDitto, config.clientName, config.appName],
  );

  const kindOptions = useMemo(() => buildKindOptions(intl), [intl]);

  // All kind numbers available in the picker — used as the "all kinds" default.
  const allKindNumbers = useMemo(() => kindOptions.map((o) => Number(o.value)), [kindOptions]);

  // Resolve kindsOverride from the current kind filter state.
  // "all" means every kind in the picker list, not undefined (which would let
  // useStreamPosts fall back to only the user's enabled feed-settings kinds).
  const kindsOverride = useMemo<number[]>(
    () => kindFilter === 'all' ? allKindNumbers : (parseKindFilter(kindFilter, customKindText) ?? allKindNumbers),
    [kindFilter, customKindText, allKindNumbers],
  );

  // Determine if any filter differs from the default
  const hasActiveFilters = !includeReplies || onlyDitto || mediaType !== DEFAULT_FILTERS.mediaType ||
    language !== DEFAULT_FILTERS.language || platform !== DEFAULT_FILTERS.platform ||
    kindFilter !== DEFAULT_FILTERS.kindFilter || authorScope !== DEFAULT_FILTERS.authorScope ||
    sort !== DEFAULT_FILTERS.sort || authorPubkeys.length > 0;

  const resetFilters = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('replies');
      next.delete('ditto');
      next.delete('media');
      next.delete('lang');
      next.delete('platform');
      next.delete('kind');
      next.delete('customKind');
      next.delete('authorScope');
      next.delete('author');
      next.delete('sort');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  // Active filter labels for the summary / empty state hints
  const activeFilterLabels = useMemo(() => {
    const labels: string[] = [];
    if (!includeReplies) labels.push(intl.formatMessage({ id: 'search.chip.noReplies', defaultMessage: 'No replies' }));
    if (onlyDitto) labels.push(intl.formatMessage({ id: 'search.chip.dittoOnly', defaultMessage: 'Ditto users only' }));
    if (mediaType !== 'all') {
      const media = MEDIA_LABELS[mediaType as keyof typeof MEDIA_LABELS];
      labels.push(media ? intl.formatMessage(media) : mediaType);
    }
    if (language !== 'global') labels.push(language.toUpperCase());
    if (platform !== 'nostr') labels.push({ activitypub: 'Mastodon', atproto: 'Bluesky' }[platform] ?? platform);
    if (sort !== 'new') labels.push(intl.formatMessage(sort === 'hot' ? SORT_LABELS.hot : SORT_LABELS.trending));
    if (kindFilter !== 'all' && kindFilter !== 'custom') {
      const kindValues = kindFilter.split(',').filter(Boolean);
      if (kindValues.length === 1) {
        const opt = kindOptions.find(o => o.value === kindValues[0]);
        if (opt) labels.push(opt.label);
        else labels.push(intl.formatMessage({ id: 'search.chip.kind', defaultMessage: 'Kind {kind}' }, { kind: kindValues[0] }));
      } else if (kindValues.length > 1) {
        labels.push(intl.formatMessage({ id: 'search.chip.kinds', defaultMessage: '{count} kinds' }, { count: kindValues.length }));
      }
    } else if (kindFilter === 'custom' && customKindText) {
      labels.push(intl.formatMessage({ id: 'search.chip.customKind', defaultMessage: 'Kind: {kinds}' }, { kinds: customKindText }));
    }
    if (authorScope === 'follows') labels.push(intl.formatMessage({ id: 'search.chip.myFollows', defaultMessage: 'My follows' }));
    if (authorScope === 'people' && authorPubkeys.length > 0) labels.push(intl.formatMessage({ id: 'search.chip.authors', defaultMessage: '{count, plural, one {# author} other {# authors}}' }, { count: authorPubkeys.length }));
    return labels;
  }, [intl, includeReplies, onlyDitto, mediaType, language, platform, sort, kindFilter, customKindText, authorScope, authorPubkeys, kindOptions]);

  // Hooks
  const { user } = useCurrentUser();
  const { data: followData } = useFollowList();
  const followPubkeys = useMemo(() => followData?.pubkeys ?? [], [followData?.pubkeys]);
  // Follow scope subtracts muted authors so the viewer's mute list applies
  // to search results filtered by "My follows".
  const { excludeMuted } = useMutedAuthorFilter();
  const followPubkeysMinusMuted = useMemo(
    () => excludeMuted(followPubkeys),
    [followPubkeys, excludeMuted],
  );
  const { lists } = useUserLists();
  const { data: followPacks = [] } = useFollowPacks();
  const { savedFeeds, addSavedFeed, isPending: isSavingFeed } = useSavedFeeds();
  const profileTabsQuery = useProfileTabs(user?.pubkey);
  const { publishProfileTabs, isPending: isPublishingTabs } = usePublishProfileTabs();
  const [savePopoverOpen, setSavePopoverOpen] = useState(false);
  const [saveFeedLabel, setSaveFeedLabel] = useState('');
  const [savedJustNow, setSavedJustNow] = useState(false);

  const listPickerValue = useMatchedListId(authorPubkeys);

  // 'people' scope with explicit authors = user-specific; not eligible for profile tab
  const isAuthorSpecific = authorScope === 'people' && authorPubkeys.length > 0;

  // Build a standard NIP-01 TabFilter from the current search state
  const currentFilter = useMemo<TabFilter>(() => {
    const filter: TabFilter = {};
    if (debouncedSearchQuery.trim()) filter.search = debouncedSearchQuery.trim();
    if (kindsOverride && kindsOverride.length > 0) filter.kinds = kindsOverride;
    if (authorScope === 'people' && authorPubkeys.length > 0) filter.authors = authorPubkeys;
    return filter;
  }, [debouncedSearchQuery, kindsOverride, authorScope, authorPubkeys]);

  const alreadySaved = savedFeeds.some(
    (f) => JSON.stringify(f.filter) === JSON.stringify(currentFilter),
  );

  const handleSaveFeed = async () => {
    if (!saveFeedLabel.trim() || isSavingFeed) return;
    const varsToSave = authorScope === 'follows' && user
      ? [{ name: '$follows', tagName: 'p', pointer: `a:3:${user.pubkey}:` }]
      : [];
    await addSavedFeed(saveFeedLabel, currentFilter, varsToSave);
    setSavePopoverOpen(false);
    setSaveFeedLabel('');
    setSavedJustNow(true);
    setTimeout(() => setSavedJustNow(false), 2000);
  };

  const handleSaveProfileTab = async () => {
    if (!saveFeedLabel.trim() || isPublishingTabs || !user) return;
    const existing = profileTabsQuery.data ?? { tabs: [], vars: [] };
    await publishProfileTabs({
      tabs: [...existing.tabs, { label: saveFeedLabel.trim(), filter: currentFilter }],
      vars: existing.vars,
    });
    setSavePopoverOpen(false);
    setSaveFeedLabel('');
    setSavedJustNow(true);
    setTimeout(() => setSavedJustNow(false), 2000);
  };

  // Resolve author pubkeys for the stream
  const streamAuthorPubkeys = authorScope === 'follows'
    ? followPubkeysMinusMuted
    : authorScope === 'people' && authorPubkeys.length > 0
      ? authorPubkeys
      : undefined;

  const { posts, isLoading: postsLoading, newPostCount, flushStreamBuffer, flushedIds, fetchNextPage, hasNextPage, isFetchingNextPage } = useStreamPosts(debouncedSearchQuery, {
    includeReplies,
    mediaType,
    language,
    protocols,
    kindsOverride,
    authorPubkeys: streamAuthorPubkeys,
    sort,
    clientTags,
  });
  const { data: profiles, isLoading: profilesLoading, followedPubkeys } = useSearchProfiles(activeTab === 'accounts' ? debouncedSearchQuery : '');

  // Unwrap reposts / reactions / zaps so the target event renders with the
  // wrapper as an overlay header — same pipeline as the home, profile, and
  // follow feeds. Without this, kind 7 reactions and kind 9735 / 8333 zaps
  // would fall through to NoteCard's standalone activity-card layout.
  // Re-runs only when the set of post ids changes (not on every reorder).
  const { nostr } = useNostr();
  const postsKey = useMemo(() => posts.map((p) => p.id).join(','), [posts]);
  // Incremental build cache: source event id → the FeedItems it produced.
  // The stream appends posts continuously, so rebuilding from scratch on every
  // postsKey change would re-run buildFeedItems (including its missing-target
  // relay query) over the whole list once per streamed event.
  const builtItemsRef = useRef(new Map<string, FeedItem[]>());
  const { data: feedItems = [], isLoading: itemsLoading } = useQuery<FeedItem[]>({
    queryKey: ['search-feed-items', postsKey],
    queryFn: async ({ signal }) => {
      const cache = builtItemsRef.current;
      const newPosts = posts.filter((p) => !cache.has(p.id));
      if (newPosts.length > 0) {
        const built = await buildFeedItems(newPosts, nostr, signal);
        // An aborted signal means buildFeedItems may have silently dropped
        // wrappers whose target fetch was cancelled — don't cache that.
        if (signal.aborted) throw new Error('aborted');
        const bySource = new Map<string, FeedItem[]>(newPosts.map((p) => [p.id, []]));
        for (const item of built) {
          // Recover which input event produced this item: wrappers carry the
          // wrapper event; direct posts and profile-zap fallbacks are the
          // event itself.
          const sourceId = item.repostEvent?.id ?? item.reactedBy?.event.id ?? item.zappedBy?.event.id ?? item.event.id;
          const list = bySource.get(sourceId);
          if (list) list.push(item);
        }
        for (const [id, items] of bySource) cache.set(id, items);
      }
      return dedupeFeedItems(posts.flatMap((p) => cache.get(p.id) ?? []));
    },
    enabled: posts.length > 0,
    staleTime: 60_000,
    // Keep the previously-built items visible while the next batch resolves.
    // Without this, the queryKey changing (on every streamed event / page) resets
    // data to [] until buildFeedItems resolves, flashing the empty state. With
    // no posts left, as when the last one's author was muted, nothing would
    // ever replace them.
    placeholderData: (prev) => (posts.length > 0 ? prev : undefined),
  });

  // Fold likely-spam floods, the same display heuristic the thread view uses.
  // Detection runs over the exact events that back the rendered feed items — NOT
  // the raw `posts` — so the flagged id space lines up with `item.event.id` and
  // newly streamed-in events fold the moment they appear. The raw-`posts` set
  // drifts from what's shown: `feedItems` lags it through the query's
  // `placeholderData`, and for reposts / reactions / zaps the wrapper event in
  // `posts` carries a different id than the target the card renders. The reader's
  // own posts and posts from anyone they follow are never folded (the exemption
  // lives in `useReplyFlood`).
  const { floodIds } = useReplyFlood();
  const floodEvents = useMemo(() => feedItems.map((item) => item.event), [feedItems]);
  const floodedIds = useMemo(() => floodIds(floodEvents), [floodIds, floodEvents]);

  // Fold CONTIGUOUS runs of flagged items in place, the way NotificationsPage
  // does — not into one banner at the end of the list. A search feed is
  // chronological and streams new events in at the top, so a single trailing
  // banner gets buried the moment anything arrives and new spam silently jumps
  // past the fold to the bottom. Collapsing each run where it actually sits
  // keeps the banner next to the posts it represents, and a spam burst that
  // streams in at the top folds into a banner at the top. Each run is keyed by
  // its first item's id, which is stable across the stream's rebuilds, so the
  // collapsed row keeps its own expanded state (like the notification rows).
  const feedRows = useMemo<FeedRow[]>(() => {
    if (floodedIds.size === 0) return feedItems.map((item) => ({ type: 'item', item }));
    const rows: FeedRow[] = [];
    for (const item of feedItems) {
      if (!floodedIds.has(item.event.id)) {
        rows.push({ type: 'item', item });
        continue;
      }
      const last = rows[rows.length - 1];
      if (last?.type === 'flood') {
        last.items.push(item);
      } else {
        rows.push({ type: 'flood', key: `flood:${item.event.id}`, items: [item] });
      }
    }
    return rows;
  }, [feedItems, floodedIds]);

  const handleRefresh = useCallback(async () => {
    flushStreamBuffer();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [flushStreamBuffer]);

  // What Ankh finds with the same search. Languages, Nostr's kinds and
  // accounts, and what's bridged from elsewhere mean nothing to it.
  const { me } = useAnkhUser();
  const { identities: ankhFollows } = useMyAnkhFollows();
  const ankhText = debouncedSearchQuery.trim();
  const ankhWhere = useMemo(() => {
    const canSearch = activeTab === 'posts' && !!ankhText && !queryBlocked && !onlyDitto
      && platform === 'nostr' && kindFilter === 'all' && language === 'global'
      && (mediaType === 'all' || mediaType === 'images' || mediaType === 'videos')
      && (authorScope === 'anyone' || (authorScope === 'follows' && !!me));
    if (!canSearch) return undefined;
    return feedFilter({
      text: ankhText,
      authors: authorScope === 'follows' ? ankhFollows : undefined,
      follower: me,
      media: mediaType === 'images' ? 'image' : mediaType === 'videos' ? 'video' : undefined,
      withComments: includeReplies,
      besideNostr: authorScope === 'anyone',
    });
  }, [activeTab, ankhText, queryBlocked, onlyDitto, platform, kindFilter, language, mediaType, authorScope, me, ankhFollows, includeReplies]);
  const ankhFeed = useAnkhFeed(ankhWhere, { curated: true });
  const { data: ankhPeople = [] } = useAnkhPeopleSearch(activeTab === 'accounts' ? debouncedSearchQuery : '');
  const mixed = useMixedFeed(
    searchParams.toString(),
    { items: feedRows, timeOf: rowTime, keyOf: rowKey, eventOf: rowEvent, isPending: postsLoading || itemsLoading, hasNextPage, isFetchingNextPage, fetchNextPage, pageCount: posts.length },
    ankhFeed,
    sort === 'new' ? 'time' : 'turns',
  );
  const { hasNextPage: mixedHasMore, isFetchingNextPage: isFetchingMixed, fetchNextPage: fetchMixed, pageCount: mixedPages } = mixed;

  // Infinite scroll for posts tab
  const { ref: postsScrollRef, inView: postsInView } = useInView({ threshold: 0, rootMargin: '400px' });

  useEffect(() => {
    if (postsInView && mixedHasMore && !isFetchingMixed && activeTab === 'posts') {
      fetchMixed();
    }
  }, [postsInView, mixedHasMore, isFetchingMixed, fetchMixed, mixedPages, activeTab]);

  const ankhRows = ankhPeople.map((identity) => <AnkhPersonRow key={identity} identity={identity} />);

  return (
    <main className="flex-1 min-w-0">
      <PageHeader title={searchTitle} icon={<SearchIcon className="size-5" />} />
      <SubHeaderBar>
        <TabButton label={intl.formatMessage({ id: 'search.tab.posts', defaultMessage: 'Posts' })} active={activeTab === 'posts'} onClick={() => setActiveTab('posts')} />
        <TabButton label={intl.formatMessage({ id: 'search.tab.accounts', defaultMessage: 'Accounts' })} active={activeTab === 'accounts'} onClick={() => setActiveTab('accounts')} />
      </SubHeaderBar>
      <div style={{ height: ARC_OVERHANG_PX }} />

      {/* Search input bar — always rendered right after tabs, like ComposeBox on Feed */}
      <div className="px-4 py-3">
        <div className="flex items-center gap-2">
          <SearchInput
            initialValue={debouncedSearchQuery}
            onDebouncedChange={setSearchQuery}
          />

          {/* Add to feed button (posts tab only) */}
          {activeTab === 'posts' && user && !queryBlocked && (
            <div className={cn(!debouncedSearchQuery.trim() && !hasActiveFilters ? 'hidden' : undefined)}>
              <Popover open={savePopoverOpen} onOpenChange={(o) => {
                setSavePopoverOpen(o);
                if (o && !saveFeedLabel) {
                  if (debouncedSearchQuery.trim()) {
                    setSaveFeedLabel(debouncedSearchQuery.trim());
                  } else if (listPickerValue) {
                    const matched =
                      listPickerValue.startsWith('set:')
                        ? lists.find((l) => l.id === listPickerValue.slice(4))?.title
                        : followPacks.find((p) => p.id === listPickerValue.slice(5))?.title;
                    if (matched) setSaveFeedLabel(matched);
                  }
                }
              }}>
                <PopoverTrigger asChild>
                  <button
                    className={cn(
                      'shrink-0 h-10 w-10 rounded-full border flex items-center justify-center transition-colors',
                      alreadySaved || savedJustNow
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-secondary/50 hover:bg-secondary text-muted-foreground hover:text-foreground',
                    )}
                    style={{ outline: 'none' }}
                    aria-label={intl.formatMessage({ id: 'search.addToFeed', defaultMessage: 'Add to feed' })}
                  >
                    {savedJustNow ? <Check className="size-4" /> : <BookmarkPlus className="size-4" />}
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-64 p-3 space-y-3">
                  <p className="font-semibold text-sm">
                    <FormattedMessage id="search.saveAsTab" defaultMessage="Save as tab" />
                  </p>

                  {alreadySaved ? (
                    <p className="text-sm text-muted-foreground">
                      <FormattedMessage id="search.alreadySaved" defaultMessage="Already saved." />
                    </p>
                  ) : (
                    <>
                      <Input
                        placeholder={intl.formatMessage({ id: 'search.tabNamePlaceholder', defaultMessage: 'Tab name…' })}
                        value={saveFeedLabel}
                        onChange={(e) => setSaveFeedLabel(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') handleSaveFeed(); }}
                        className="bg-secondary/50 border-border focus-visible:ring-1 text-base md:text-sm"
                        autoFocus
                      />
                      <div className="space-y-1">
                        <SaveDestinationRow
                          icon={<BookmarkPlus className="size-4 text-muted-foreground" />}
                          label={intl.formatMessage({ id: 'search.save.homeFeed', defaultMessage: 'Home feed' })}
                          description={intl.formatMessage({ id: 'search.save.homeFeedDescription', defaultMessage: 'Tab on your home page' })}
                          onClick={() => handleSaveFeed()}
                          disabled={!saveFeedLabel.trim() || isSavingFeed || isPublishingTabs}
                          loading={isSavingFeed}
                        />
                        {!isAuthorSpecific && (
                          <SaveDestinationRow
                            icon={<User className="size-4 text-muted-foreground" />}
                            label={intl.formatMessage({ id: 'search.save.profileTab', defaultMessage: 'Profile tab' })}
                            description={intl.formatMessage({ id: 'search.save.profileTabDescription', defaultMessage: 'Your posts matching this search' })}
                            onClick={() => handleSaveProfileTab()}
                            disabled={!saveFeedLabel.trim() || isSavingFeed || isPublishingTabs}
                            loading={isPublishingTabs}
                          />
                        )}
                      </div>
                    </>
                  )}
                </PopoverContent>
              </Popover>
            </div>
          )}

          {/* Filter popover (posts tab only) */}
          {activeTab === 'posts' && (
            <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
              <PopoverTrigger asChild>
                <button
                  className={cn(
                    'shrink-0 h-10 w-10 rounded-full border bg-secondary/50 hover:bg-secondary flex items-center justify-center transition-colors',
                    filtersOpen
                      ? 'border-2 border-primary bg-secondary text-primary'
                      : hasActiveFilters
                        ? 'border-primary text-primary'
                        : 'border-border',
                  )}
                  style={{ outline: 'none' }}
                  aria-label={intl.formatMessage({ id: 'search.filtersLabel', defaultMessage: 'Search filters' })}
                >
                  <SlidersHorizontal className="size-4" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm">
                    <FormattedMessage id="search.filters" defaultMessage="Filters" />
                  </span>
                  {hasActiveFilters && (
                    <button
                      className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors"
                      onClick={resetFilters}
                    >
                      <RotateCcw className="size-3" />
                      <FormattedMessage id="search.reset" defaultMessage="Reset" />
                    </button>
                  )}
                </div>

                {/* Author scope */}
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    <FormattedMessage id="search.from" defaultMessage="From" />
                  </span>
                  <div className="flex rounded-lg border border-border-subtle overflow-hidden">
                    {([
                      ['anyone', AUTHOR_SCOPE_LABELS.anyone, Globe],
                      ['follows', AUTHOR_SCOPE_LABELS.follows, Users],
                      ['people', AUTHOR_SCOPE_LABELS.people, UserSearch],
                    ] as const).map(([scope, label, Icon]) => (
                      <button
                        key={scope}
                        onClick={() => setAuthorScope(scope as AuthorScope)}
                        className={cn(
                          'flex-1 py-1.5 flex items-center justify-center gap-1 text-xs font-medium transition-colors',
                          authorScope === scope
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-secondary/40 text-muted-foreground hover:bg-secondary hover:text-foreground',
                        )}
                      >
                        <Icon className="size-3.5 shrink-0" />
                        <FormattedMessage {...label} />
                      </button>
                    ))}
                  </div>
                  {authorScope === 'people' && (
                    <div className="space-y-1.5">
                      {authorPubkeys.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {authorPubkeys.map((pk) => (
                            <AuthorChip key={pk} pubkey={pk} onRemove={() => {
                              const next = authorPubkeys.filter((p) => p !== pk);
                              setSearchParams((prev) => {
                                const n = new URLSearchParams(prev);
                                n.delete('author');
                                next.forEach((p) => n.append('author', p));
                                if (next.length === 0) n.delete('authorScope');
                                return n;
                              }, { replace: true });
                            }} />
                          ))}
                        </div>
                      )}
                      <AuthorFilterDropdown onCommit={(pubkey) => {
                        if (!authorPubkeys.includes(pubkey)) {
                          setSearchParams((prev) => {
                            const n = new URLSearchParams(prev);
                            n.append('author', pubkey);
                            n.set('authorScope', 'people');
                            return n;
                          }, { replace: true });
                        }
                      }} />
                      <ListPackPicker
                        lists={lists}
                        followPacks={followPacks}
                        value={listPickerValue}
                        onSelectPubkeys={setAuthorsFromList}
                      />
                    </div>
                  )}
                </div>
                <Separator />

                {/* Sort */}
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    <FormattedMessage id="search.sort" defaultMessage="Sort" />
                  </span>
                  <div className="flex rounded-lg border border-border-subtle overflow-hidden">
                    {([
                      ['new', SORT_LABELS.new, Clock],
                      ['hot', SORT_LABELS.hot, Flame],
                      ['trending', SORT_LABELS.trending, TrendingUp],
                    ] as const).map(([s, label, Icon]) => (
                      <button
                        key={s}
                        onClick={() => setSort(s)}
                        className={cn(
                          'flex-1 py-1.5 flex items-center justify-center gap-1 text-xs font-medium transition-colors',
                          sort === s
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-secondary/40 text-muted-foreground hover:bg-secondary hover:text-foreground',
                        )}
                      >
                        <Icon className="size-3.5 shrink-0" />
                        <FormattedMessage {...label} />
                      </button>
                    ))}
                  </div>
                </div>
                <Separator />

                {/* Media + Protocol */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1">
                      <FormattedMessage id="search.media" defaultMessage="Media" />
                    </span>
                    <Select value={mediaType} onValueChange={(v) => setMediaType(v)}>
                      <SelectTrigger className="w-full bg-secondary/50 h-8 text-base md:text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all"><FormattedMessage {...MEDIA_LABELS.all} /></SelectItem>
                        <SelectItem value="images"><FormattedMessage {...MEDIA_LABELS.images} /></SelectItem>
                        <SelectItem value="videos"><FormattedMessage {...MEDIA_LABELS.videos} /></SelectItem>
                        <SelectItem value="vines"><FormattedMessage {...MEDIA_LABELS.vines} /></SelectItem>
                        <SelectItem value="none"><FormattedMessage {...MEDIA_LABELS.none} /></SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1">
                      <FormattedMessage id="search.protocol" defaultMessage="Protocol" />
                      <HelpTip faqId="vs-mastodon-bluesky" iconSize="size-3" /></span>
                    <Select value={platform} onValueChange={(v) => setPlatform(v)}>
                      <SelectTrigger className="w-full bg-secondary/50 h-8 text-base md:text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="nostr">Nostr</SelectItem>
                        <SelectItem value="activitypub">Mastodon</SelectItem>
                        <SelectItem value="atproto">Bluesky</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Language + Kind */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1">
                      <FormattedMessage id="search.language" defaultMessage="Language" />
                    </span>
                    <Select value={language} onValueChange={(v) => setLanguage(v)}>
                      <SelectTrigger className="w-full bg-secondary/50 h-8 text-base md:text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(LANGUAGE_LABELS) as (keyof typeof LANGUAGE_LABELS)[]).map((code) => (
                          <SelectItem key={code} value={code}><FormattedMessage {...LANGUAGE_LABELS[code]} /></SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1">
                      <FormattedMessage id="search.kind" defaultMessage="Kind" />
                    </span>
                    <KindPicker value={kindFilter} options={kindOptions} onChange={(v) => setKindFilter(v)} />
                  </div>
                </div>

                {kindFilter === 'custom' && (
                  <Input
                    type="text"
                    inputMode="numeric"
                    placeholder={intl.formatMessage({ id: 'search.customKindPlaceholder', defaultMessage: 'e.g. 1, 30023' })}
                    value={customKindText}
                    onChange={(e) => setCustomKindText(e.target.value)}
                    className="bg-secondary/50 border-border focus-visible:ring-1 rounded-lg text-base md:text-xs h-8"
                  />
                )}

                {/* Include replies toggle */}
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">
                    <FormattedMessage id="search.includeReplies" defaultMessage="Include replies" />
                  </span>
                  <Switch checked={includeReplies} onCheckedChange={setIncludeReplies} className="scale-90" />
                </div>

                {/* Only Ditto users toggle */}
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                    <DittoLogo size={14} className="shrink-0" />
                    <FormattedMessage id="search.appUsersOnly" defaultMessage="{appName} users only" values={{ appName: config.appName }} />
                  </span>
                  <Switch checked={onlyDitto} onCheckedChange={setOnlyDitto} className="scale-90" />
                </div>
              </PopoverContent>
            </Popover>
          )}
        </div>

        {/* Active filter summary chips (posts tab only) */}
        {activeTab === 'posts' && activeFilterLabels.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {activeFilterLabels.map((label) => (
              <Badge key={label} variant="secondary" className="text-xs font-normal">
                {label}
              </Badge>
            ))}
            <button
              onClick={resetFilters}
              className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 transition-colors"
            >
              <FormattedMessage id="common.clear" defaultMessage="Clear" />
            </button>
          </div>
        )}
      </div>

      <PullToRefresh onRefresh={handleRefresh}>
        {queryBlocked && <BlockedSearchNotice />}

        {/* ─── Posts Tab ─── */}
        {activeTab === 'posts' && !queryBlocked && (
          <>
            {/* New posts pill — live stream. */}
            <NewPostsPill
              count={newPostCount}
              onClick={() => {
                flushStreamBuffer();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
            {/* Post results — stream */}
            {mixed.isPending && mixed.items.length === 0 ? (
              <div className="divide-y divide-border">
                {Array.from({ length: 5 }).map((_, i) => (
                  <PostSkeleton key={i} />
                ))}
              </div>
            ) : mixed.items.length > 0 ? (
              <div>
                {mixed.items.map((entry, index) => {
                  if (entry.protocol === 'ankh') return <AnkhFeedRow key={entry.key} item={entry.item} initialInView={index < 10} />;
                  const row = entry.item;
                  if (row.type === 'flood') {
                    return <CollapsedFloodPosts key={row.key} items={row.items} />;
                  }
                  const { item } = row;
                  const isNew = flushedIds.has(item.event.id);
                  return (
                    <LazyFeedItem key={feedItemKey(item)} cacheKey={feedItemKey(item)} className="cv-feed-item" initialInView={index < 10}>
                      <NoteCard
                        event={item.event}
                        repostedBy={item.repostedBy}
                        repostEvent={item.repostEvent}
                        reactedBy={item.reactedBy}
                        zappedBy={item.zappedBy}
                        profileZapRecipient={item.profileZapRecipient}
                        highlight={isNew}
                      />
                    </LazyFeedItem>
                  );
                })}
                {/* Infinite scroll sentinel */}
                {mixed.hasNextPage && (
                  <div ref={postsScrollRef} className="py-4">
                    {mixed.isFetchingNextPage && (
                      <div className="flex justify-center">
                        <Loader2 className="size-5 animate-spin text-muted-foreground" />
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : posts.length > 0 ? (
              // Posts exist but feed items are still being assembled — show
              // skeletons rather than the empty state to avoid flashing.
              <div className="divide-y divide-border">
                {Array.from({ length: 5 }).map((_, i) => (
                  <PostSkeleton key={i} />
                ))}
              </div>
            ) : debouncedSearchQuery.trim() ? (
              <EmptyState
                message={<FormattedMessage id="search.noPosts" defaultMessage="No posts found matching your search." />}
                activeFilters={activeFilterLabels}
                onResetFilters={hasActiveFilters ? resetFilters : undefined}
              />
            ) : (
              <EmptyState message={<FormattedMessage id="search.enterQuery" defaultMessage="Enter a search query to find posts." />} />
            )}
          </>
        )}

        {/* ─── Accounts Tab ─── */}
        {activeTab === 'accounts' && !queryBlocked && (
          <>
            <div>
              {debouncedSearchQuery.trim() ? (
                profilesLoading && (MAIN_PROTOCOL === 'nostr' || ankhPeople.length === 0) ? (
                  <div className="divide-y divide-border">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <AccountSkeleton key={i} />
                    ))}
                  </div>
                ) : ankhPeople.length > 0 || (profiles && profiles.length > 0) ? (
                  <div className="divide-y divide-border">
                    {MAIN_PROTOCOL === 'ankh' && ankhRows}
                    {profiles?.map((profile) => (
                      <AccountItem key={profile.pubkey} profile={profile} isFollowed={followedPubkeys.has(profile.pubkey)} />
                    ))}
                    {MAIN_PROTOCOL !== 'ankh' && ankhRows}
                  </div>
                ) : (
                  <EmptyState message={<FormattedMessage id="search.noAccounts" defaultMessage="No accounts found matching your search." />} />
                )
              ) : (
                <FollowsList />
              )}
            </div>
          </>
        )}
      </PullToRefresh>
    </main>
  );
}

/* ── Shared sub-components ── */

function AccountItem({ profile, isFollowed }: { profile: { pubkey: string; metadata: Record<string, unknown>; event?: { tags: string[][] } }; isFollowed: boolean }) {
  const intl = useIntl();
  const npub = useMemo(() => nip19.npubEncode(profile.pubkey), [profile.pubkey]);
  const metadata = profile.metadata as { name?: string; display_name?: string; nip05?: string; picture?: string; about?: string; bot?: boolean };
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const profileAvatarShape = getAvatarShape(metadata);
  const tags = profile.event?.tags ?? [];

  return (
    <Link
      to={`/${npub}`}
      className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors"
    >
      <div className="relative shrink-0">
        <Avatar shape={profileAvatarShape} className="size-11">
          <AvatarImage src={metadata?.picture} imeta={parseProfileImeta(tags, metadata)?.picture} alt={displayName} />
          <AvatarFallback className="bg-primary/20 text-primary text-sm">
            <AvatarInitial name={displayName} id={profile.pubkey} />
          </AvatarFallback>
        </Avatar>
        {isFollowed && (
          <span
            className="absolute -bottom-0.5 -right-0.5 size-[18px] rounded-full bg-primary flex items-center justify-center ring-2 ring-background"
            title={intl.formatMessage({ id: 'search.following', defaultMessage: 'Following' })}
          >
            <UserRoundCheck className="size-2.5 text-primary-foreground" strokeWidth={3} />
          </span>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="font-bold text-[15px] truncate">
            <EmojifiedText tags={tags}>{displayName}</EmojifiedText>
          </p>
          {metadata?.bot && <span className="text-xs" title={intl.formatMessage({ id: 'profileHoverCard.botAccount', defaultMessage: 'Bot account' })}>🤖</span>}
        </div>
        {metadata?.nip05 && (
          <VerifiedNip05Text nip05={metadata.nip05} pubkey={profile.pubkey} className="text-sm text-muted-foreground truncate block" />
        )}
        {metadata?.about && (
          <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">
            <EmojifiedText tags={tags}>{metadata.about}</EmojifiedText>
          </p>
        )}
      </div>
    </Link>
  );
}

const FOLLOWS_PAGE_SIZE = 30;

function FollowsList() {
  const { data: followData } = useFollowList();
  const pubkeys = useMemo(() => followData?.pubkeys ?? [], [followData]);
  const [visibleCount, setVisibleCount] = useState(FOLLOWS_PAGE_SIZE);
  const { ref: sentinelRef, inView } = useInView({ threshold: 0, rootMargin: '300px' });

  const visiblePubkeys = useMemo(() => pubkeys.slice(0, visibleCount), [pubkeys, visibleCount]);
  const hasMore = visibleCount < pubkeys.length;

  useEffect(() => {
    if (inView && hasMore) {
      setVisibleCount((c) => Math.min(c + FOLLOWS_PAGE_SIZE, pubkeys.length));
    }
  }, [inView, hasMore, pubkeys.length]);

  if (pubkeys.length === 0) {
    return <EmptyState message={<FormattedMessage id="search.searchPeopleHint" defaultMessage="Search for people by name or NIP-05 address." />} />;
  }

  return (
    <div className="divide-y divide-border">
      {visiblePubkeys.map((pubkey) => (
        <FollowItem key={pubkey} pubkey={pubkey} />
      ))}
      {hasMore && (
        <div ref={sentinelRef} className="divide-y divide-border">
          {Array.from({ length: 3 }).map((_, i) => (
            <AccountSkeleton key={i} />
          ))}
        </div>
      )}
    </div>
  );
}

function FollowItem({ pubkey }: { pubkey: string }) {
  const intl = useIntl();
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const npub = useMemo(() => nip19.npubEncode(pubkey), [pubkey]);
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const tags = author.data?.event?.tags ?? [];

  if (author.isLoading) {
    return <AccountSkeleton />;
  }

  return (
    <Link
      to={`/${npub}`}
      className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors"
    >
      <div className="relative shrink-0">
        <Avatar shape={avatarShape} className="size-11">
          <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
          <AvatarFallback className="bg-primary/20 text-primary text-sm">
            <AvatarInitial name={displayName} id={pubkey} />
          </AvatarFallback>
        </Avatar>
        <span
          className="absolute -bottom-0.5 -right-0.5 size-[18px] rounded-full bg-primary flex items-center justify-center ring-2 ring-background"
          title={intl.formatMessage({ id: 'search.following', defaultMessage: 'Following' })}
        >
          <UserRoundCheck className="size-2.5 text-primary-foreground" strokeWidth={3} />
        </span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="font-bold text-[15px] truncate">
            <EmojifiedText tags={tags}>{displayName}</EmojifiedText>
          </p>
          {metadata?.bot && <span className="text-xs" title={intl.formatMessage({ id: 'profileHoverCard.botAccount', defaultMessage: 'Bot account' })}>🤖</span>}
        </div>
        {metadata?.nip05 && (
          <VerifiedNip05Text nip05={metadata.nip05} pubkey={pubkey} className="text-sm text-muted-foreground truncate block" />
        )}
        {metadata?.about && (
          <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">
            <EmojifiedText tags={tags}>{metadata.about}</EmojifiedText>
          </p>
        )}
      </div>
    </Link>
  );
}

function EmptyState({
  message,
  activeFilters,
  onResetFilters,
}: {
  message: React.ReactNode;
  activeFilters?: string[];
  onResetFilters?: () => void;
}) {
  return (
    <div className="py-16 px-8 text-center">
      <p className="text-muted-foreground">{message}</p>
      {activeFilters && activeFilters.length > 0 && (
        <div className="mt-3">
          <p className="text-xs text-muted-foreground/70 mb-2">
            <FormattedMessage id="search.activeFilters" defaultMessage="Active filters:" />
          </p>
          <div className="flex flex-wrap justify-center gap-1.5">
            {activeFilters.map((label) => (
              <Badge key={label} variant="secondary" className="text-xs font-normal">
                {label}
              </Badge>
            ))}
          </div>
          {onResetFilters && (
            <button
              onClick={onResetFilters}
              className="mt-3 text-xs text-primary hover:underline underline-offset-2 transition-colors"
            >
              <FormattedMessage id="search.clearAllFilters" defaultMessage="Clear all filters" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Renders flood-flagged search results (`src/lib/replyFlood.ts`) as one quiet
 * inline line — "N posts marked as spam" — that reveals them as normal
 * NoteCards on click. A DISPLAY fold only: nothing is dropped, and one click
 * shows every flagged post.
 */
function CollapsedFloodPosts({ items }: { items: FeedItem[] }) {
  const [expanded, setExpanded] = useState(false);

  if (items.length === 0) return null;

  return (
    <div>
      <button
        onClick={() => setExpanded((v) => !v)}
        className="flex items-center gap-2 px-4 py-3 w-full text-left text-sm text-muted-foreground hover:text-foreground transition-colors group border-b border-border-subtle"
      >
        <ShieldAlert className="size-4 shrink-0" />
        <span className="group-hover:underline">
          {expanded ? (
            <FormattedMessage
              id="search.floodHide"
              defaultMessage="Hide {count} {count, plural, one {post} other {posts}} marked as spam"
              values={{ count: items.length }}
            />
          ) : (
            <FormattedMessage
              id="search.floodShow"
              defaultMessage="{count} {count, plural, one {post} other {posts}} marked as spam"
              values={{ count: items.length }}
            />
          )}
        </span>
      </button>
      {expanded && (
        <div>
          {items.map((item) => (
            <NoteCard
              key={feedItemKey(item)}
              event={item.event}
              repostedBy={item.repostedBy}
              repostEvent={item.repostEvent}
              reactedBy={item.reactedBy}
              zappedBy={item.zappedBy}
              profileZapRecipient={item.profileZapRecipient}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PostSkeleton() {
  return (
    <div className="px-4 py-3">
      {/* Header: avatar + stacked name/handle — matches NoteCard layout */}
      <div className="flex items-center gap-3">
        <Skeleton className="size-11 rounded-full shrink-0" />
        <div className="min-w-0 space-y-1.5">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3 w-36" />
        </div>
      </div>
      {/* Content */}
      <div className="mt-2 space-y-1.5">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </div>
      {/* Actions */}
      <div className="flex items-center gap-6 mt-3 -ml-2">
        <Skeleton className="h-4 w-8" />
        <Skeleton className="h-4 w-8" />
        <Skeleton className="h-4 w-8" />
      </div>
    </div>
  );
}

function AccountSkeleton() {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Skeleton className="size-11 rounded-full shrink-0" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3 w-36" />
      </div>
    </div>
  );
}

/**
 * Owns the raw keystroke state for the search box so that typing only
 * re-renders this small component, not the entire SearchPage.
 * Calls onDebouncedChange after 300 ms of inactivity.
 */
function SearchInput({
  initialValue,
  onDebouncedChange,
  className,
}: {
  initialValue: string;
  onDebouncedChange: (value: string) => void;
  className?: string;
}) {
  const intl = useIntl();
  const [value, setValue] = useState(initialValue);
  const onDebouncedChangeRef = useRef(onDebouncedChange);
  onDebouncedChangeRef.current = onDebouncedChange;

  // Sync if the parent resets the value (e.g. browser back/forward)
  useEffect(() => {
    setValue(initialValue);
  }, [initialValue]);

  // Debounce: call parent only after 300 ms of no typing
  useEffect(() => {
    const id = setTimeout(() => onDebouncedChangeRef.current(value), 300);
    return () => clearTimeout(id);
  }, [value]);

  return (
    <div className={cn('relative flex-1', className)}>
      <Input
        type="text"
        placeholder={intl.formatMessage({ id: 'nav.search', defaultMessage: 'Search' })}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="pr-10 bg-secondary/50 border-border focus-visible:ring-1 rounded-full"
      />
      <SearchIcon className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
    </div>
  );
}

function SaveDestinationRow({
  icon, label, description, onClick, disabled, loading,
}: {
  icon: React.ReactNode;
  label: string;
  description: string;
  onClick: () => void;
  disabled: boolean;
  loading: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-secondary/60 disabled:opacity-40 disabled:pointer-events-none transition-colors text-left"
    >
      <span className="shrink-0">{loading ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
    </button>
  );
}


