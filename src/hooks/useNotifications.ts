import { useCallback, useMemo, useRef } from 'react';
import { useNostr } from '@nostrify/react';
import { useInfiniteQuery, useQueryClient, type InfiniteData, type QueryKey } from '@tanstack/react-query';
import type { NostrEvent, NostrFilter } from '@nostrify/nostrify';

import { useAppContext } from './useAppContext';
import { useAtFirst } from './useAtFirst';
import { useCurrentUser } from './useCurrentUser';
import { useEncryptedSettings, type EncryptedSettings } from './useEncryptedSettings';
import { useFollowList } from './useFollowActions';
import { useVerifiedOnchainZaps } from './useOnchainZaps';
import { useZapReceiptCheck } from './useZapReceiptCheck';
import { isDisplayableZap } from '@/lib/zapReceipt';
import { parseBadgeATag } from '@/lib/badgeUtils';
import { fetchFeedPage, type FeedCursor } from '@/lib/feedPager';
import { LETTER_KIND } from '@/lib/letterTypes';
import { getEnabledNotificationKinds, NOTIFICATION_EOSE_GRACE_MS } from '@/lib/notificationKinds';
import { getReferencedEventId, isHighlightMention } from '@/lib/notificationTarget';
import { routeRequest } from '@/lib/reqRoutes';

const PAGE_SIZE = 20;

export interface NotificationItem {
  /** The notification event (kind 1, 6, 16, 7, 8, 9735, 8333, 9802, 1111, 1222, 1244, or 8211). */
  event: NostrEvent;
  /** The referenced event (the post that was liked/reposted/zapped/highlighted), if available. */
  referencedEvent?: NostrEvent;
  /**
   * A zap receipt whose signer isn't a known provider of the user's, kept
   * only because it predates their current profile. Its sender and amount
   * can't be trusted, so it stands alone and never counts as unread.
   */
  unverified?: boolean;
}

/**
 * A group of notification events that all refer to the same post/content and
 * have the same interaction type (e.g. 5 people liking the same note).
 *
 * When `actors` has more than one entry the UI should condense them into a
 * single row rather than repeating the referenced post card for each actor.
 */
export interface GroupedNotificationItem {
  /**
   * Stable key for React lists.  For multi-actor groups this is
   * `<kind>:<referencedEventId>`.  For standalone items it's the event ID.
   */
  key: string;
  /**
   * The kind that describes this group.
   * 7 = reaction, 6/16 = repost, 9735/8333 = zap, 9802 = highlight, 1 = mention, 1111 = comment.
   */
  kind: number;
  /** All notification events that belong to this group, newest-first. */
  actors: NotificationItem[];
  /**
   * The post/content being acted upon (same for every actor in the group).
   * Undefined for mentions and comments where the event IS the content.
   */
  referencedEvent?: NostrEvent;
  /**
   * True if ANY actor event in this group is newer than the read cursor was
   * when the page was opened (i.e. at least one event was unread then). It
   * stays so while the page is open, so the reader has time to see it.
   */
  isNew: boolean;
  /** The timestamp of the newest actor event, used for ordering. */
  newestAt: number;
}

interface NotificationPage {
  items: NotificationItem[];
  /** Per-relay pagination state for the next page; undefined at the end. */
  nextCursor?: FeedCursor;
  /**
   * Newest raw event timestamp in this page, BEFORE client-side filtering
   * (e.g. dropping reactions on posts the user didn't author). The unread-dot
   * query (useHasUnreadNotifications) sees those raw events too, so the read
   * cursor must advance past them or the dot never clears. 0 when empty.
   */
  newestRawTimestamp: number;
}

export interface NotificationData {
  /** All notification items (paginated, flattened). */
  items: NotificationItem[];
  /** Grouped / condensed notification items for rendering. */
  groupedItems: GroupedNotificationItem[];
  /** IDs of notifications newer than the cursor was when the page was opened. */
  newNotificationIds: Set<string>;
  /**
   * Whether any notification event (including ones filtered out of `items`,
   * which the nav-dot query also counts) is newer than the read cursor.
   */
  hasUnread: boolean;
  /** Mark all current notifications as read, and write `also` to the settings at the same time, even if none are new. */
  markAsRead: (also?: Partial<EncryptedSettings>) => Promise<void>;
  /** Loading state for the first page. */
  isLoading: boolean;
  /** Whether the query has completed at least once. */
  hasFetched: boolean;
  /** Whether more pages are available. */
  hasNextPage: boolean;
  /** Whether a next page is currently being fetched. */
  isFetchingNextPage: boolean;
  /** Fetch the next page. */
  fetchNextPage: () => void;
}

/**
 * Returns a stable "group key" for a notification item.
 * Events that share the same group key will be condensed into one row.
 *
 * Reactions, reposts, zaps, highlights, and quiz results group by
 * (kind-bucket, referencedEventId).
 * Lightning (9735) and on-chain (8333) zaps share a single "zap" bucket.
 * Mentions and comments each stand alone (group key == event id).
 */
function groupKey(item: NotificationItem): string {
  const { event } = item;
  if (item.unverified) return event.id;
  const refId = item.referencedEvent?.id ?? getReferencedEventId(event);

  if ((event.kind === 7 || event.kind === 6 || event.kind === 16 || event.kind === 9735 || event.kind === 8333 || event.kind === 9802 || event.kind === 7849) && refId) {
    // Profile reactions (kind 7 on kind 0) are standalone — users can react
    // to a profile multiple times, so each reaction gets its own notification.
    const isProfileReaction = event.kind === 7 && (
      item.referencedEvent?.kind === 0
      || event.tags.some(([name, value]) => name === 'k' && value === '0')
    );
    if (isProfileReaction) {
      return event.id;
    }
    // Highlights with different excerpts of the same post are conceptually
    // distinct events (different quotes). Include the highlight event id in
    // the key so multiple excerpts from the same source don't collapse into
    // a misleading "X people highlighted this" row.
    if (event.kind === 9802) {
      return `highlight:${refId}:${event.id}`;
    }
    // Use a canonical kind bucket so kind-6/16 reposts merge together, and
    // lightning (9735) and on-chain (8333) zaps share a single "zap" group.
    const bucket = event.kind === 6 || event.kind === 16
      ? 'repost'
      : event.kind === 9735 || event.kind === 8333
      ? 'zap'
      : String(event.kind);
    return `${bucket}:${refId}`;
  }

  // Mentions (kind 1), comments (kind 1111), and letters (8211) are always standalone
  return event.id;
}

/**
 * Build condensed groups from a flat, newest-first list of notification items.
 * Groups preserve the order of the first (newest) item that seeds each group.
 */
function buildGroups(
  items: NotificationItem[],
  newNotificationIds: Set<string>,
): GroupedNotificationItem[] {
  const groupMap = new Map<string, GroupedNotificationItem>();
  const groupOrder: string[] = [];

  for (const item of items) {
    const key = groupKey(item);

    if (!groupMap.has(key)) {
      groupOrder.push(key);
      groupMap.set(key, {
        key,
        kind: item.event.kind,
        actors: [],
        referencedEvent: item.referencedEvent,
        isNew: false,
        newestAt: item.event.created_at,
      });
    }

    const group = groupMap.get(key)!;
    // Skip if this pubkey is already represented in the group. Every zap
    // counts, though: a 9735 is signed by the user's own LNURL provider,
    // whoever it's from, and someone who zaps twice paid twice.
    const isZap = item.event.kind === 9735 || item.event.kind === 8333;
    if (!isZap && group.actors.some((a) => a.event.pubkey === item.event.pubkey)) continue;
    group.actors.push(item);

    if (newNotificationIds.has(item.event.id)) {
      group.isNew = true;
    }

    // Keep the newest timestamp in sync
    if (item.event.created_at > group.newestAt) {
      group.newestAt = item.event.created_at;
    }

    // If the first actor already had the referenced event, prefer that; otherwise
    // use whichever actor first provided a referencedEvent.
    if (!group.referencedEvent && item.referencedEvent) {
      group.referencedEvent = item.referencedEvent;
    }
  }

  return groupOrder.map((k) => groupMap.get(k)!);
}

/**
 * Hook to query notifications with infinite scroll pagination and track unread status.
 * Per-type preferences and the "only from people I follow" filter are applied at
 * query time (relay-level), not client-side.
 */
export function useNotifications(): NotificationData {
  const { nostr } = useNostr();
  const queryClient = useQueryClient();
  const { user } = useCurrentUser();
  const { config } = useAppContext();
  const { settings, updateSettings } = useEncryptedSettings();
  const { data: followData } = useFollowList();

  const prefs = settings?.notificationPreferences;

  // Derive kinds from per-type prefs — changes cause a new relay query
  const enabledKinds = useMemo(() => getEnabledNotificationKinds(prefs), [prefs]);
  const kindsKey = [...enabledKinds].sort().join(',');

  // Authors filter: when onlyFollowing is set, restrict to followed pubkeys
  const followedPubkeys = useMemo(
    () => followData?.pubkeys ?? [],
    [followData?.pubkeys],
  );
  const onlyFollowing = prefs?.onlyFollowing === true;
  // Only gate on the follow list when it's actually loaded (non-empty or follow list fetch done)
  const authorsFilter = onlyFollowing && followedPubkeys.length > 0
    ? followedPubkeys
    : undefined;
  const authorsKey = authorsFilter ? authorsFilter.slice().sort().join(',') : 'all';

  const infiniteQuery = useInfiniteQuery<NotificationPage, Error, InfiniteData<NotificationPage>, QueryKey, FeedCursor | undefined>({
    queryKey: ['notifications', user?.pubkey ?? '', kindsKey, authorsKey],
    queryFn: async ({ pageParam, signal }) => {
      if (!user) return { items: [], newestRawTimestamp: 0 };

      const filter: NostrFilter = {
        kinds: enabledKinds,
        '#p': [user.pubkey],
        limit: PAGE_SIZE,
        ...(authorsFilter ? { authors: authorsFilter } : {}),
      };

      // Per-relay cursors, so a late relay isn't skipped past.
      const page = await fetchFeedPage({
        relays: routeRequest([filter], config, user.pubkey),
        relay: (url) => nostr.relay(url),
        filter,
        cursor: pageParam,
        grace: NOTIFICATION_EOSE_GRACE_MS,
        signal,
      });

      // Filter out own events (already newest first)
      const filtered = page.events.filter((e) => e.pubkey !== user.pubkey);

      // Track the newest raw timestamp (pre client-side filtering) so
      // markAsRead can advance the cursor past events that the unread-dot
      // query counts but this hook filters out of the visible list.
      const newestRawTimestamp = filtered.length > 0
        ? Math.max(...filtered.map((e) => e.created_at))
        : 0;

      // Collect referenced event IDs for batch fetching
      const referencedIds: string[] = [];
      for (const ev of filtered) {
        // kind 1 (mention), voice messages (1222/1244), and letters (8211) ARE the notification content;
        // highlights (9802) and kind 1111 (comment) ARE the content but we also fetch the parent for context.
        if (ev.kind !== 1 && ev.kind !== 1222 && ev.kind !== 1244 && ev.kind !== LETTER_KIND) {
          const refId = getReferencedEventId(ev);
          if (refId) referencedIds.push(refId);
        }
      }

      // Batch-fetch referenced events in a single query
      const referencedMap = new Map<string, NostrEvent>();
      if (referencedIds.length > 0) {
        // Check query cache first, only fetch IDs we don't have
        const uncachedIds: string[] = [];
        for (const id of referencedIds) {
          const cached = queryClient.getQueryData<NostrEvent | null>(['event', id]);
          if (cached) {
            referencedMap.set(id, cached);
          } else {
            uncachedIds.push(id);
          }
        }

        if (uncachedIds.length > 0) {
          try {
            const refEvents = await nostr.query(
              [{ ids: uncachedIds, limit: uncachedIds.length }],
              { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) },
            );
            for (const refEv of refEvents) {
              referencedMap.set(refEv.id, refEv);
              // Seed the event cache so NoteCard sub-queries resolve instantly
              if (!queryClient.getQueryData(['event', refEv.id])) {
                queryClient.setQueryData(['event', refEv.id], refEv);
              }
            }
          } catch {
            // Timeout — referenced events will load individually via useEvent
          }
        }
      }

      // Build notification items, filtering out reactions/reposts on posts the
      // user didn't author (i.e. they were only tagged in them).
      const items: NotificationItem[] = filtered.flatMap((ev) => {
        const refId = (ev.kind !== 1 && ev.kind !== 1222 && ev.kind !== 1244 && ev.kind !== LETTER_KIND) ? getReferencedEventId(ev) : undefined;
        const referencedEvent = refId ? referencedMap.get(refId) : undefined;

        // For reactions (7) and reposts (6, 16), only exclude if we know for
        // certain the referenced post belongs to someone else.  When the
        // referenced event couldn't be fetched (timeout / missing from relay),
        // keep the notification — it's better to show a notification with
        // missing context than to silently drop it.
        //
        // Highlights (9802) follow the same rule: only notify when the
        // highlighted source was authored by the current user, or when the
        // highlight's comment mentions them.
        //
        // Quiz results (7849) reference the quiz through their `e` tag: only
        // notify when the quiz being taken was authored by the current user.
        if (ev.kind === 7 || ev.kind === 6 || ev.kind === 16 || ev.kind === 9802 || ev.kind === 7849) {
          if (referencedEvent && referencedEvent.pubkey !== user.pubkey && !isHighlightMention(ev, user.pubkey)) return [];
        }

        // Only a badge's issuer can award it. A kind 8 from anyone else
        // pointing at their definition would pass off the issuer's badge as
        // a real award the user can accept.
        if (ev.kind === 8 && parseBadgeATag(ev)?.pubkey !== ev.pubkey) return [];

        // Zaps (9735 lightning, 8333 on-chain) don't need the author-ownership
        // check at all: the query already filters by `#p: [user.pubkey]`, which
        // means the zap event explicitly names the current user as the recipient.
        // Profile-level zaps (no `e` tag) are also valid notifications.

        return [{ event: ev, referencedEvent }];
      });

      return { items, newestRawTimestamp, nextCursor: page.cursor };
    },
    // An empty page doesn't end the list; an exhausted cursor does.
    getNextPageParam: (lastPage) => {
      return lastPage?.nextCursor;
    },
    initialPageParam: undefined,
    enabled: !!user,
    staleTime: 30_000,
    // No polling — real-time updates come from the always-mounted
    // NotificationStream component, which invalidates this query when a new
    // notification event arrives over the persistent relay subscription.
  });

  const {
    data,
    isLoading,
    isFetched,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = infiniteQuery;

  // Genuine zap receipts for the user are signed by their lightning
  // provider. Anyone can sign a kind 9735, so drop receipts from other
  // signers once the provider is known, and mark the ones that can't be told
  // apart from an old provider's.
  const { checkZap } = useZapReceiptCheck(user?.pubkey);

  // Flatten and deduplicate across pages
  const checkedItems = useMemo(() => {
    if (!data?.pages) return [];
    const seen = new Set<string>();
    return data.pages.flatMap((page) => page.items).flatMap((item) => {
      if (seen.has(item.event.id)) return [];
      seen.add(item.event.id);
      const verdict = checkZap(item.event);
      if (!isDisplayableZap(verdict)) return [];
      return verdict === 'unverified' ? [{ ...item, unverified: true }] : [item];
    });
  }, [data?.pages, checkZap]);

  // Anyone can sign a kind 8333 naming any transaction and amount, so an
  // on-chain zap is dropped once its transaction fails to verify. While it's
  // verifying it's shown without an amount (the card reads the verified one).
  const checkedEvents = useMemo(() => checkedItems.map((item) => item.event), [checkedItems]);
  const onchainVerifications = useVerifiedOnchainZaps(checkedEvents);
  const failedOnchainKey = [...onchainVerifications]
    .flatMap(([id, entry]) => (entry === null ? [id] : []))
    .sort()
    .join(',');
  const items = useMemo(() => {
    if (!failedOnchainKey) return checkedItems;
    const failed = new Set(failedOnchainKey.split(','));
    return checkedItems.filter((item) => !failed.has(item.event.id));
  }, [checkedItems, failedOnchainKey]);

  // Only use cursor if settings have actually loaded, otherwise null
  const remoteCursor = settings !== undefined && settings !== null
    ? (settings.notificationsCursor ?? 0)
    : null;

  // Optimistic local cursor — updated immediately on markAsRead so that
  // hasUnread is false before the query cache catches up, preventing the
  // NotificationsPage effect from re-triggering markAsRead.
  // It's of one account, as another may be switched to while this is mounted.
  const optimisticCursor = useRef<{ pubkey: string; until: number } | null>(null);
  const notificationsCursor = optimisticCursor.current && optimisticCursor.current.pubkey === user?.pubkey
    ? Math.max(optimisticCursor.current.until, remoteCursor ?? 0)
    : remoteCursor;

  // Newest raw event timestamp across all pages (0 when nothing fetched).
  // Includes events filtered out of `items`, matching what the nav-dot
  // query (useHasUnreadNotifications) sees at the relay level.
  const newestEventTimestamp = useMemo(() => {
    if (!data?.pages) return 0;
    return Math.max(0, ...data.pages.map((page) => page.newestRawTimestamp ?? 0));
  }, [data?.pages]);

  // Build set of notification IDs that were unread when the page was opened
  const cursorAtFirst = useAtFirst('notificationsCursor', user?.pubkey, notificationsCursor);
  const newNotificationIds = useMemo(() => {
    if (cursorAtFirst === null) return new Set<string>();
    return new Set(
      items
        .filter((item) => !item.unverified && item.event.created_at > cursorAtFirst)
        .map((item) => item.event.id),
    );
  }, [items, cursorAtFirst]);

  // Base unread state on the raw timestamp, not just visible items — an
  // unread event that got filtered out of the list still lights the nav dot,
  // so it must still trigger (and be cleared by) markAsRead.
  const hasUnread = notificationsCursor !== null && newestEventTimestamp > notificationsCursor;

  // Build grouped items for condensed display
  const groupedItems = useMemo(
    () => buildGroups(items, newNotificationIds),
    [items, newNotificationIds],
  );

  // Mark all current notifications as read by updating the cursor
  const markAsRead = useCallback(async (also?: Partial<EncryptedSettings>) => {
    if (!user || notificationsCursor === null) return;

    // Use the newest RAW timestamp so the cursor also passes events that were
    // filtered out of the visible list (e.g. reactions to posts the user was
    // merely tagged in). The unread-dot query counts those, so stopping short
    // of them would leave the dot lit forever.
    const newestTimestamp = newestEventTimestamp;

    const isNewer = newestTimestamp > notificationsCursor;
    if (!isNewer && !also) return;

    // Update optimistic cursor immediately so unread state clears before
    // the query cache updates, preventing re-trigger loops.
    if (isNewer) optimisticCursor.current = { pubkey: user.pubkey, until: newestTimestamp };

    try {
      await updateSettings.mutateAsync({
        ...also,
        ...(isNewer ? { notificationsCursor: newestTimestamp } : {}),
      });
      if (!isNewer) return;
      // Immediately clear the nav dot — use setQueriesData with a partial key
      // match because useHasUnreadNotifications uses a 4-element key
      // ['notifications-unread', pubkey, kindsKey, authorsKey] and setQueryData
      // requires an exact match (which silently misses the real cache entry).
      //
      // NOTE: We intentionally do NOT call invalidateQueries here. Invalidation
      // triggers an immediate refetch whose queryFn closure may still hold the
      // old notificationsCursor (from a render before the settings cache update
      // propagates). That stale refetch re-queries the relay with the old
      // `since` value, finds the same "unread" events, returns `true`, and
      // overwrites the `false` we just set — causing the dot to reappear.
      // The NotificationStream subscription will naturally re-evaluate when
      // the next notification event arrives, by which point the cursor has
      // fully propagated.
      queryClient.setQueriesData<boolean>(
        { queryKey: ['notifications-unread', user.pubkey] },
        false,
      );
    } catch (error) {
      console.error('Failed to mark notifications as read:', error);
      optimisticCursor.current = null;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.pubkey, newestEventTimestamp, notificationsCursor]);

  return {
    items,
    groupedItems,
    newNotificationIds,
    hasUnread,
    markAsRead,
    isLoading,
    hasFetched: isFetched,
    hasNextPage: hasNextPage ?? false,
    isFetchingNextPage,
    fetchNextPage,
  };
}
