import { useMemo } from 'react';
import type { NostrEvent } from '@nostrify/nostrify';
import { useNostr } from '@nostrify/react';
import { type InfiniteData, type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAnkhNotifications } from '@/ankh/hooks/useAnkhNotifications';

import { useCurrentUser } from './useCurrentUser';
import { useEncryptedSettings } from './useEncryptedSettings';
import { useFollowList } from './useFollowActions';
import { useNostrStorage } from './useNostrStorage';
import { useMuteFilter } from './useMuteFilter';
import { useNotificationFlood } from './useNotificationFlood';
import { useTrustNetwork } from './useTrustNetwork';
import { useZapReceiptCheck } from './useZapReceiptCheck';
import type { AppPool } from '@/lib/AppPool';
import {
  getEnabledNotificationKinds,
  NOTIFICATION_EOSE_GRACE_MS,
  NOTIFICATION_FLOOD_KINDS as FLOOD_KINDS,
} from '@/lib/notificationKinds';
import { getReferencedEventId } from '@/lib/notificationTarget';
import { findUnknownAuthors } from '@/lib/unknownAuthors';
import { untrustedLinkIds } from '@/lib/untrustedLinks';

/** Unread events to sample per check — enough to let flood detection see the crowd. */
const UNREAD_BATCH = 10;

/**
 * Mentions and comments already loaded into the notification list
 * (`useNotifications`), read or not. Free context for the flood rules: the
 * page judges its whole loaded list, so the dot does too when it's there.
 */
function loadedTextNotifications(queryClient: QueryClient, pubkey: string): NostrEvent[] {
  const out: NostrEvent[] = [];
  const cached = queryClient.getQueriesData<InfiniteData<{ items?: { event: NostrEvent }[] }>>({
    queryKey: ['notifications', pubkey],
  });
  for (const [, data] of cached) {
    for (const page of data?.pages ?? []) {
      for (const item of page.items ?? []) {
        if (FLOOD_KINDS.has(item.event.kind)) out.push(item.event);
      }
    }
  }
  return out;
}

/**
 * Lightweight hook that checks whether the user has any unread notifications,
 * on Ankh or Nostr. What follows is about Nostr's.
 * Fetches a small batch of events newer than the read cursor (using `since` to
 * filter at the relay level) — cheaper than the full notification list, but a
 * batch rather than a single event so likely-spam floods can be detected.
 *
 * Respects the user's per-type notification preferences so that disabled
 * types (e.g. reactions) don't trigger the unread dot.
 *
 * Flood detection (`useNotificationFlood`, the notifications page's own rules)
 * runs over the batch and the dot only lights if an unread event SURVIVES the
 * filter, so a wall of throwaway-key spam mentions never lights the dot. The reader's own events and events from people
 * they follow are never treated as spam. Nor do mentions and replies from
 * accounts the reader has no reason to know (`findUnknownAuthors`), nor links
 * from outside their web of trust (`untrustedLinks.ts`), which the
 * notifications page folds the same way.
 *
 * Real-time updates are handled by the always-mounted NotificationStream
 * component, which holds a persistent relay subscription and invalidates the
 * `notifications-unread` query key when new events arrive — no polling. It
 * also picks up the read cursor moving on another device.
 *
 * Use this in navigation components (sidebar, mobile bottom nav) for the dot indicator.
 * Use `useNotifications` on the actual notifications page where the full list is needed.
 */
export function useHasUnreadNotifications(): boolean {
  const { hasUnread: onAnkh } = useAnkhNotifications();
  const { nostr } = useNostr();
  const queryClient = useQueryClient();
  const { store } = useNostrStorage();
  const { user } = useCurrentUser();
  const { settings } = useEncryptedSettings();
  const { floodIds } = useNotificationFlood();
  const { isTrusted, key: trustKey } = useTrustNetwork();
  const { muteItems, isMuted, isInMutedThread } = useMuteFilter();
  // Re-check when the mute list changes, so muting the account behind a lit
  // dot puts it out.
  const muteKey = useMemo(
    () => muteItems.map((item) => `${item.type}:${item.value}`).sort().join('\n'),
    [muteItems],
  );
  // Forged zap receipts are hidden from the list and unverified ones never
  // count as new, so neither may light the dot.
  const { checkZap, key: zapCheckKey } = useZapReceiptCheck(user?.pubkey);

  // Only use cursor if settings have actually loaded, otherwise null
  const notificationsCursor = settings !== undefined && settings !== null
    ? (settings.notificationsCursor ?? 0)
    : null;

  const { data: followData } = useFollowList();

  const prefs = settings?.notificationPreferences;

  // Derive enabled kinds from preferences so disabled types don't trigger the dot
  const enabledKinds = useMemo(
    () => getEnabledNotificationKinds(prefs),
    [prefs],
  );
  const kindsKey = [...enabledKinds].sort().join(',');

  // Authors filter: when onlyFollowing is set, restrict to followed pubkeys
  const followedPubkeys = useMemo(
    () => followData?.pubkeys ?? [],
    [followData?.pubkeys],
  );
  const onlyFollowing = prefs?.onlyFollowing === true;
  const authorsFilter = onlyFollowing && followedPubkeys.length > 0
    ? followedPubkeys
    : undefined;
  const authorsKey = authorsFilter ? authorsFilter.slice().sort().join(',') : 'all';

  const { data: hasUnread = false } = useQuery<boolean>({
    // The cursor is in the key so a cursor moved on another device (picked up
    // live by NotificationStream) re-checks against the new cursor.
    queryKey: ['notifications-unread', user?.pubkey ?? '', kindsKey, authorsKey, zapCheckKey, muteKey, trustKey, notificationsCursor],
    queryFn: async ({ signal }) => {
      if (!user || notificationsCursor === null) return false;

      const filter: { kinds: number[]; '#p': string[]; since: number; limit: number; authors?: string[] } = {
        kinds: enabledKinds,
        '#p': [user.pubkey],
        since: notificationsCursor + 1,
        limit: UNREAD_BATCH,
        ...(authorsFilter ? { authors: authorsFilter } : {}),
      };

      // Wait for slower inbox relays too.
      const pool: Pick<AppPool, 'query'> = nostr;
      const events = await pool.query(
        [filter],
        { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]), eoseTimeout: NOTIFICATION_EOSE_GRACE_MS },
      );

      // Drop the user's own events, then fold out likely-spam floods so a wall
      // of throwaway-key spam never lights the dot. The dot lights only when an
      // unread event survives — a real interaction, or spam too sparse to flag.
      //
      // The rules are the page's own (`useNotificationFlood`, mentions and
      // comments only), judged over the unread batch plus whatever of the list
      // is already loaded: a new spam post that only reads as a flood beside
      // the older copies the page folds it with must not light the dot alone.
      //
      // Muted notifications go first, as on the page: by author, word, hashtag
      // or thread, and for a reaction, repost or zap, by the post it targets
      // when that post is cached (the page's list seeds it).
      const muted = (e: NostrEvent): boolean => {
        if (isMuted(e)) return true;
        if (e.kind === 1 || e.kind === 1111) return false;
        const refId = getReferencedEventId(e);
        const target = refId ? queryClient.getQueryData<NostrEvent | null>(['event', refId]) : undefined;
        return !!target && isInMutedThread(target);
      };
      const unread = events.filter((e) => e.pubkey !== user.pubkey && checkZap(e) === 'genuine' && !muted(e));
      const judged = new Map<string, NostrEvent>();
      for (const e of [...unread, ...loadedTextNotifications(queryClient, user.pubkey)]) {
        if (FLOOD_KINDS.has(e.kind) && !isMuted(e)) judged.set(e.id, e);
      }
      const flooded = judged.size > 0 ? floodIds([...judged.values()]) : new Set<string>();
      // Links from outside the reader's web of trust fold on the page too.
      const untrusted = isTrusted ? untrustedLinkIds(unread.filter((e) => FLOOD_KINDS.has(e.kind)), { isTrusted }) : undefined;
      const left = unread.filter((e) => !flooded.has(e.id) && !untrusted?.has(e.id));
      // Anything but a mention or reply lights the dot as it is. Those are
      // what the page folds from unknown accounts, so only an unread one from
      // someone the reader could know lights it.
      if (left.some((e) => e.kind !== 1 && e.kind !== 1111)) return true;
      if (left.length === 0) return false;
      const follows = followData?.pubkeys ?? [];
      const followSet = new Set(follows);
      if (left.some((e) => followSet.has(e.pubkey))) return true;
      const unknown = await findUnknownAuthors(nostr, queryClient, store, left.map((e) => e.pubkey), follows, signal);
      return left.some((e) => !unknown.has(e.pubkey));
    },
    enabled: !!user && notificationsCursor !== null,
    // No polling — the NotificationStream subscription invalidates this query
    // when a new notification event arrives over the persistent websocket.
    placeholderData: (prev) => prev,
  });

  return hasUnread || onAnkh;
}
