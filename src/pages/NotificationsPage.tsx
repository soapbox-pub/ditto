import { profileName } from '@/lib/getDisplayName';
import { useState, useMemo, useEffect, useCallback } from 'react';
import { FormattedMessage, defineMessages, useIntl, type MessageDescriptor } from 'react-intl';
import { useEntryState } from '@/hooks/useEntryState';
import { useInView } from '@/hooks/useInView';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import { useQueryClient } from '@tanstack/react-query';
import { Zap, AtSign, ClipboardCheck, MessageCircle, Quote, Loader2, Award, Mail, ShieldAlert, UserX } from 'lucide-react';
import { RepostIcon } from '@/components/icons/RepostIcon';
import { Link, useNavigate } from 'react-router-dom';
import { PullToRefresh } from '@/components/PullToRefresh';
import { useAppContext } from '@/hooks/useAppContext';

import { Skeleton } from '@/components/ui/skeleton';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { NoteCard } from '@/components/NoteCard';
import { SubHeaderBar } from '@/components/SubHeaderBar';
import { TabButton } from '@/components/TabButton';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { isHighlightMention } from '@/lib/notificationTarget';
import { useAuthor } from '@/hooks/useAuthor';
import { useEvent } from '@/hooks/useEvent';
import type { NostrEvent } from '@nostrify/nostrify';
import { AnkhNotificationRow } from '@/ankh/components/AnkhNotificationRow';
import { useAnkhNotifications } from '@/ankh/hooks/useAnkhNotifications';
import { mixByTime, withoutCopies, type Shown } from '@/lib/mixedTimeline';
import { recordCopiedBy } from '@/ankh/lib/copies';
import { tryUriOfEvent } from '@/ankh/lib/subject';
import { uriOf } from '@ankh-protocol/ankh/record';
import { useNotifications, type GroupedNotificationItem, type NotificationItem } from '@/hooks/useNotifications';
import { useMuteFilter } from '@/hooks/useMuteFilter';
import { useNotificationFlood } from '@/hooks/useNotificationFlood';
import { useUnknownAuthors } from '@/hooks/useUnknownAuthors';
import { useTrustNetwork } from '@/hooks/useTrustNetwork';
import { untrustedLinkIds } from '@/lib/untrustedLinks';
import * as nip19 from '@/lib/nip19';
import { isReplyEvent } from '@/lib/nostrEvents';
import { getAvatarShape, emojiAvatarBorderStyle } from '@/lib/avatarShape';
import { useProfileUrl } from '@/hooks/useProfileUrl';
import { countZapRecipients, getZapAmountSats, getZapSenderPubkey } from '@/lib/zapHelpers';
import { onchainZapAmountFor, useVerifiedOnchainZaps } from '@/hooks/useOnchainZaps';
import { useZapAmountSats } from '@/hooks/useZapAmountSats';
import { UnverifiedZapLabel } from '@/components/ZapReceiptGate';
import { useFormatMoney } from '@/hooks/useFormatMoney';
import { encodeEventAddress } from '@/lib/encodeEvent';
import { cn } from '@/lib/utils';
import { ProfileHoverCard } from '@/components/ProfileHoverCard';
import { Nip05Badge } from '@/components/Nip05Badge';
import { useNip05Verify } from '@/hooks/useNip05Verify';
import { timeAgo } from '@/lib/timeAgo';
import { ReactionEmoji, EmojifiedText } from '@/components/CustomEmoji';
import { useBadgeDefinitions } from '@/hooks/useBadgeDefinitions';
import { AcceptBadgeButton } from '@/components/AcceptBadgeButton';
import { BADGE_DEFINITION_KIND, parseBadgeATag, unslugify } from '@/lib/badgeUtils';
import { LETTER_KIND, type Letter } from '@/lib/letterTypes';
import { parseQuizResult } from '@/lib/quiz';
import { NOTIFICATION_FLOOD_KINDS } from '@/lib/notificationKinds';
import { EnvelopeCard } from '@/components/letter/EnvelopeCard';
import { LetterDetailSheet } from '@/components/letter/LetterDetailSheet';
import { InkPenIcon } from '@/components/icons/InkPenIcon';
import { Button } from '@/components/ui/button';
import { BadgeThumbnail } from '@/components/BadgeThumbnail';
import { BadgeContent } from '@/components/BadgeContent';
import type { BadgeData } from '@/lib/parseBadgeDefinition';
import { useLayoutOptions } from '@/contexts/LayoutContext';
import { ARC_OVERHANG_PX } from '@/components/ArcBackground';

type NotificationTab = 'all' | 'mentions';

/** Bare noun labels for notification action text, keyed by name. */
const kindNouns = defineMessages({
  profile: { id: 'notifications.kindNoun.profile', defaultMessage: 'profile' },
  post: { id: 'notifications.kindNoun.post', defaultMessage: 'post' },
  encryptedMessage: { id: 'notifications.kindNoun.encryptedMessage', defaultMessage: 'encrypted message' },
  repost: { id: 'notifications.kindNoun.repost', defaultMessage: 'repost' },
  reaction: { id: 'notifications.kindNoun.reaction', defaultMessage: 'reaction' },
  badgeAward: { id: 'notifications.kindNoun.badgeAward', defaultMessage: 'badge award' },
  photo: { id: 'notifications.kindNoun.photo', defaultMessage: 'photo' },
  video: { id: 'notifications.kindNoun.video', defaultMessage: 'video' },
  requestToVanish: { id: 'notifications.kindNoun.requestToVanish', defaultMessage: 'request to vanish' },
  file: { id: 'notifications.kindNoun.file', defaultMessage: 'file' },
  poll: { id: 'notifications.kindNoun.poll', defaultMessage: 'poll' },
  comment: { id: 'notifications.kindNoun.comment', defaultMessage: 'comment' },
  voiceMessage: { id: 'notifications.kindNoun.voiceMessage', defaultMessage: 'voice message' },
  liveChatMessage: { id: 'notifications.kindNoun.liveChatMessage', defaultMessage: 'live chat message' },
  patch: { id: 'notifications.kindNoun.patch', defaultMessage: 'patch' },
  pullRequest: { id: 'notifications.kindNoun.pullRequest', defaultMessage: 'pull request' },
  pullRequestUpdate: { id: 'notifications.kindNoun.pullRequestUpdate', defaultMessage: 'pull request update' },
  issue: { id: 'notifications.kindNoun.issue', defaultMessage: 'issue' },
  statusUpdate: { id: 'notifications.kindNoun.statusUpdate', defaultMessage: 'status update' },
  highlight: { id: 'notifications.kindNoun.highlight', defaultMessage: 'highlight' },
  torrent: { id: 'notifications.kindNoun.torrent', defaultMessage: 'torrent' },
  tarotReading: { id: 'notifications.kindNoun.tarotReading', defaultMessage: 'tarot reading' },
  relayList: { id: 'notifications.kindNoun.relayList', defaultMessage: 'relay list' },
  linkedAccounts: { id: 'notifications.kindNoun.linkedAccounts', defaultMessage: 'linked accounts' },
  webBookmark: { id: 'notifications.kindNoun.webBookmark', defaultMessage: 'web bookmark' },
  loveList: { id: 'notifications.kindNoun.loveList', defaultMessage: 'Love List' },
  top8: { id: 'notifications.kindNoun.top8', defaultMessage: 'Top 8' },
  attestation: { id: 'notifications.kindNoun.attestation', defaultMessage: 'attestation' },
  report: { id: 'notifications.kindNoun.report', defaultMessage: 'report' },
  birdDetection: { id: 'notifications.kindNoun.birdDetection', defaultMessage: 'bird detection' },
  birdex: { id: 'notifications.kindNoun.birdex', defaultMessage: 'Birdex' },
  colorMoment: { id: 'notifications.kindNoun.colorMoment', defaultMessage: 'color moment' },
  ocarinaSong: { id: 'notifications.kindNoun.ocarinaSong', defaultMessage: 'ocarina song' },
  foundLog: { id: 'notifications.kindNoun.foundLog', defaultMessage: 'found log' },
  nsiteSnapshot: { id: 'notifications.kindNoun.nsiteSnapshot', defaultMessage: 'nsite snapshot' },
  nsite: { id: 'notifications.kindNoun.nsite', defaultMessage: 'nsite' },
  theme: { id: 'notifications.kindNoun.theme', defaultMessage: 'theme' },
  profileBadges: { id: 'notifications.kindNoun.profileBadges', defaultMessage: 'profile badges' },
  badgeSet: { id: 'notifications.kindNoun.badgeSet', defaultMessage: 'badge set' },
  badge: { id: 'notifications.kindNoun.badge', defaultMessage: 'badge' },
  article: { id: 'notifications.kindNoun.article', defaultMessage: 'article' },
  ebook: { id: 'notifications.kindNoun.ebook', defaultMessage: 'ebook' },
  magazine: { id: 'notifications.kindNoun.magazine', defaultMessage: 'magazine' },
  magazineIssue: { id: 'notifications.kindNoun.magazineIssue', defaultMessage: 'magazine issue' },
  emojiPack: { id: 'notifications.kindNoun.emojiPack', defaultMessage: 'emoji pack' },
  podcastEpisode: { id: 'notifications.kindNoun.podcastEpisode', defaultMessage: 'podcast episode' },
  podcastTrailer: { id: 'notifications.kindNoun.podcastTrailer', defaultMessage: 'podcast trailer' },
  softwareAsset: { id: 'notifications.kindNoun.softwareAsset', defaultMessage: 'software asset' },
  softwareRelease: { id: 'notifications.kindNoun.softwareRelease', defaultMessage: 'software release' },
  stream: { id: 'notifications.kindNoun.stream', defaultMessage: 'stream' },
  room: { id: 'notifications.kindNoun.room', defaultMessage: 'room' },
  meeting: { id: 'notifications.kindNoun.meeting', defaultMessage: 'meeting' },
  status: { id: 'notifications.kindNoun.status', defaultMessage: 'status' },
  listing: { id: 'notifications.kindNoun.listing', defaultMessage: 'listing' },
  repository: { id: 'notifications.kindNoun.repository', defaultMessage: 'repository' },
  repositoryUpdate: { id: 'notifications.kindNoun.repositoryUpdate', defaultMessage: 'repository update' },
  customNip: { id: 'notifications.kindNoun.customNip', defaultMessage: 'custom NIP' },
  calendarEvent: { id: 'notifications.kindNoun.calendarEvent', defaultMessage: 'calendar event' },
  softwareApp: { id: 'notifications.kindNoun.softwareApp', defaultMessage: 'software app' },
  playlist: { id: 'notifications.kindNoun.playlist', defaultMessage: 'playlist' },
  shortVideo: { id: 'notifications.kindNoun.shortVideo', defaultMessage: 'short video' },
  community: { id: 'notifications.kindNoun.community', defaultMessage: 'community' },
  track: { id: 'notifications.kindNoun.track', defaultMessage: 'track' },
  magicDeck: { id: 'notifications.kindNoun.magicDeck', defaultMessage: 'Magic deck' },
  treasure: { id: 'notifications.kindNoun.treasure', defaultMessage: 'treasure' },
  quiz: { id: 'notifications.kindNoun.quiz', defaultMessage: 'quiz' },
  object3d: { id: 'notifications.kindNoun.object3d', defaultMessage: '3D object' },
  quizResult: { id: 'notifications.kindNoun.quizResult', defaultMessage: 'quiz result' },
  constellation: { id: 'notifications.kindNoun.constellation', defaultMessage: 'constellation' },
  followPack: { id: 'notifications.kindNoun.followPack', defaultMessage: 'follow pack' },
});

/**
 * Maps event kind numbers to bare noun labels for notification action text.
 * e.g. "reacted to your **badge**", "reposted your **theme**".
 * Falls back to "post" for unknown kinds.
 */
const NOTIFICATION_KIND_NOUNS: Record<number, MessageDescriptor> = {
  0: kindNouns.profile,
  1: kindNouns.post,
  4: kindNouns.encryptedMessage,
  6: kindNouns.repost,
  7: kindNouns.reaction,
  8: kindNouns.badgeAward,
  16: kindNouns.repost,
  20: kindNouns.photo,
  21: kindNouns.video,
  22: kindNouns.video,
  34235: kindNouns.video,
  62: kindNouns.requestToVanish,
  1063: kindNouns.file,
  1068: kindNouns.poll,
  11: kindNouns.post,
  1111: kindNouns.comment,
  1222: kindNouns.voiceMessage,
  1244: kindNouns.voiceMessage,
  1311: kindNouns.liveChatMessage,
  1617: kindNouns.patch,
  1618: kindNouns.pullRequest,
  1619: kindNouns.pullRequestUpdate,
  1621: kindNouns.issue,
  1630: kindNouns.statusUpdate,
  1631: kindNouns.statusUpdate,
  1632: kindNouns.statusUpdate,
  1633: kindNouns.statusUpdate,
  9802: kindNouns.highlight,
  2003: kindNouns.torrent,
  2256: kindNouns.tarotReading,
  10002: kindNouns.relayList,
  10011: kindNouns.linkedAccounts,
  39701: kindNouns.webBookmark,
  15683: kindNouns.loveList,
  18678: kindNouns.top8,
  31871: kindNouns.attestation,
  1984: kindNouns.report,
  2473: kindNouns.birdDetection,
  12473: kindNouns.birdex,
  3367: kindNouns.colorMoment,
  1853: kindNouns.ocarinaSong,
  7516: kindNouns.foundLog,
  5128: kindNouns.nsiteSnapshot,
  15128: kindNouns.nsite,
  16767: kindNouns.theme,
  10008: kindNouns.profileBadges,
  // 30008 is overloaded (legacy profile badges with d=profile_badges vs.
  // NIP-51 badge set). The badge-set reading is more common today; for
  // legacy profile-badges events the noun will be slightly off ("reacted
  // to your badge set" instead of "profile badges"), which is acceptable
  // since 10008 is the canonical kind for profile badges now.
  30008: kindNouns.badgeSet,
  30009: kindNouns.badge,
  30023: kindNouns.article,
  33953: kindNouns.ebook,
  34609: kindNouns.magazine,
  39731: kindNouns.magazineIssue,
  30030: kindNouns.emojiPack,
  30054: kindNouns.podcastEpisode,
  30055: kindNouns.podcastTrailer,
  3063: kindNouns.softwareAsset,
  30063: kindNouns.softwareRelease,
  30311: kindNouns.stream,
  30312: kindNouns.room,
  30313: kindNouns.meeting,
  30315: kindNouns.status,
  30402: kindNouns.listing,
  30617: kindNouns.repository,
  30618: kindNouns.repositoryUpdate,
  30817: kindNouns.customNip,
  31922: kindNouns.calendarEvent,
  31923: kindNouns.calendarEvent,
  32267: kindNouns.softwareApp,
  34139: kindNouns.playlist,
  34236: kindNouns.shortVideo,
  34550: kindNouns.community,
  35128: kindNouns.nsite,
  36767: kindNouns.theme,
  36787: kindNouns.track,
  37381: kindNouns.magicDeck,
  37516: kindNouns.treasure,
  37849: kindNouns.quiz,
  33331: kindNouns.object3d,
  7849: kindNouns.quizResult,
  30621: kindNouns.constellation,
  39089: kindNouns.followPack,
};

/**
 * Parent kinds (lowercase `k` on a NIP-22 comment) that make the comment a
 * reply in a conversation rather than a comment on some other object.
 */
const REPLY_PARENT_KINDS = new Set(['1', '11', '1111', '1222', '1244']);

/** Notification kinds a flood rule is allowed to judge — see the shared definition. */
const FLOOD_KINDS = NOTIFICATION_FLOOD_KINDS;

/**
 * One rendered row of the notification list: either a normal group, or a run of
 * flood-flagged groups folded behind a single expandable line.
 */
type NotificationRow =
  | { type: 'group'; key: string; group: GroupedNotificationItem }
  | { type: 'flood' | 'unknown'; key: string; groups: GroupedNotificationItem[] };

/** Get a bare noun label for a kind number, defaulting to "post". */
function getNotificationKindNoun(kind: number | undefined): MessageDescriptor {
  if (kind === undefined) return kindNouns.post;
  return NOTIFICATION_KIND_NOUNS[kind] ?? kindNouns.post;
}

/**
 * Returns true if the event content contains a literal `nostr:npub1…` or
 * `nostr:nprofile1…` URI that resolves to the given pubkey.
 */
function contentMentionsPubkey(event: NostrEvent, pubkey: string): boolean {
  const { content } = event;
  // Quick bail — most events won't contain a nostr: URI at all
  if (!content.includes('nostr:')) return false;

  const npub = nip19.npubEncode(pubkey);
  if (content.includes(`nostr:${npub}`)) return true;

  // Also check nprofile URIs which encode the same pubkey with relay hints
  const nprofileMatches = content.matchAll(/nostr:(nprofile1[a-z0-9]+)/g);
  for (const m of nprofileMatches) {
    try {
      const decoded = nip19.decode(m[1]);
      if (decoded.type === 'nprofile' && decoded.data.pubkey === pubkey) return true;
    } catch {
      // invalid nprofile — skip
    }
  }

  return false;
}

/** When the newest of a row happened, in milliseconds. */
const rowTime = (row: NotificationRow): number => (row.type === 'group' ? row.group : row.groups[0]).actors[0].event.created_at * 1000;

export function NotificationsPage() {
  const intl = useIntl();
  const { config } = useAppContext();

  useSeoMeta({
    title: intl.formatMessage({ id: 'notifications.seoTitle', defaultMessage: 'Notifications | {appName}' }, { appName: config.appName }),
    description: intl.formatMessage({ id: 'notifications.seoDescription', defaultMessage: 'Your Nostr notifications' }),
  });

  useLayoutOptions({ hasSubHeader: true });

  const [activeTab, setActiveTab] = useEntryState<NotificationTab>('tab', 'all');
  const { user } = useCurrentUser();
  const ankh = useAnkhNotifications();
  const queryClient = useQueryClient();
  const {
    groupedItems,
    hasUnread,
    isLoading,
    hasFetched,
    markAsRead,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useNotifications();
  const { isMuted, isInMutedThread } = useMuteFilter();
  const { floodIds } = useNotificationFlood();

  const handleRefresh = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['notifications', user?.pubkey ?? ''] }),
      queryClient.invalidateQueries({ queryKey: ['ankh', 'notifications'] }),
    ]);
  }, [queryClient, user?.pubkey]);

  // Mark notifications as read when user visits the page. Gate on hasUnread
  // (raw, relay-level) rather than newNotificationIds (visible items only):
  // an unread event that was filtered out of the list still lights the nav
  // dot and must advance the cursor, or the dot never clears.
  useEffect(() => {
    if (!user || !hasUnread) return;

    const timer = setTimeout(() => {
      markAsRead();
    }, 1000);

    return () => clearTimeout(timer);
  }, [user, hasUnread, markAsRead]);

  // The same for Ankh's, which keep a highlight for as long as the page is open.
  const { me, hasUnread: ankhUnread, markAsRead: markAnkhAsRead } = ankh;
  const [ankhReadBefore, setAnkhReadBefore] = useState({ me, until: ankh.readUntil });
  if (ankhReadBefore.me !== me) setAnkhReadBefore({ me, until: ankh.readUntil });
  useEffect(() => {
    if (!ankhUnread) return;
    const timer = setTimeout(markAnkhAsRead, 1000);
    return () => clearTimeout(timer);
  }, [ankhUnread, markAnkhAsRead]);

  // Auto-fetch page 2 as soon as page 1 arrives for smoother scrolling
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && groupedItems.length > 0 && groupedItems.length <= 20) {
      fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, groupedItems.length, fetchNextPage]);

  const filteredGroups = useMemo(() => {
    let filtered = groupedItems;
    // Filter out notifications from muted users/content, and reactions,
    // reposts, and zaps on any post inside a muted thread.
    filtered = filtered.filter((group) =>
      !(group.referencedEvent && isInMutedThread(group.referencedEvent)) &&
      group.actors.every((item) => !isMuted(item.event)),
    );
    if (activeTab === 'mentions') {
      filtered = filtered.filter((group) => {
        if (user && isHighlightMention(group.actors[0].event, user.pubkey)) return true;
        if (group.kind !== 1 && group.kind !== 1111) return false;
        // Only show events whose content literally @-mentions the user
        return user ? contentMentionsPubkey(group.actors[0].event, user.pubkey) : false;
      });
    }
    return filtered;
  }, [groupedItems, activeTab, isMuted, isInMutedThread, user]);

  // Flood detection over every text notification currently loaded — one pitch
  // echoed by a crowd of pubkeys, and (the shape built to defeat that) a burst
  // of one-shot strangers all naming the same co-victims. A DISPLAY hint only:
  // flagged rows collapse into an expandable line (below), nothing is dropped,
  // and the reader's own posts and their follows are never flagged.
  //
  // The batch is what's loaded, so a swarm folds once enough of it is in view;
  // the page auto-fetches a second page, and each page re-runs both rules.
  const floodedIds = useMemo(() => {
    const events: NostrEvent[] = [];
    for (const group of filteredGroups) {
      if (!FLOOD_KINDS.has(group.kind)) continue;
      for (const actor of group.actors) events.push(actor.event);
    }
    return events.length > 0 ? floodIds(events) : new Set<string>();
  }, [filteredGroups, floodIds]);

  // Mentions and replies from accounts the reader has no reason to know — no
  // profile, and nobody they follow follows them — fold too, under their own
  // line. That's every throwaway spam key, whatever it writes, and it's the
  // default rather than "only people I follow", which would empty a newcomer's
  // inbox. Judged only for what the flood rules let through.
  const strangerPubkeys = useMemo(() => {
    const out: string[] = [];
    for (const group of filteredGroups) {
      if (!FLOOD_KINDS.has(group.kind)) continue;
      for (const actor of group.actors) {
        if (!floodedIds.has(actor.event.id)) out.push(actor.event.pubkey);
      }
    }
    return out;
  }, [filteredGroups, floodedIds]);
  const unknownAuthors = useUnknownAuthors(strangerPubkeys);

  // Links from outside the reader's web of trust fold under the same line:
  // that's reply spam's shape however it's worded, and an account with a
  // profile slips past `useUnknownAuthors`. See `untrustedLinks.ts`.
  const { isTrusted } = useTrustNetwork();
  const untrustedIds = useMemo(() => {
    if (!isTrusted) return new Set<string>();
    const events: NostrEvent[] = [];
    for (const group of filteredGroups) {
      if (!FLOOD_KINDS.has(group.kind)) continue;
      for (const actor of group.actors) {
        if (!floodedIds.has(actor.event.id)) events.push(actor.event);
      }
    }
    return untrustedLinkIds(events, { isTrusted });
  }, [filteredGroups, floodedIds, isTrusted]);

  // Fold each contiguous run of flagged groups into one collapsed row, in
  // place. A thread can push its flood to the bottom because it has a fixed
  // root; an inbox is a chronology that keeps growing as pages load, so folding
  // where the run happens is the only placement that leaves the surrounding
  // notifications where the reader last saw them.
  const rows = useMemo<NotificationRow[]>(() => {
    if (floodedIds.size === 0 && unknownAuthors.size === 0 && untrustedIds.size === 0) {
      return filteredGroups.map((group) => ({ type: 'group', key: group.key, group }));
    }
    const out: NotificationRow[] = [];
    for (const group of filteredGroups) {
      // Every actor must be flagged: a group holding even one unflagged actor
      // is a conversation the reader should see, not a wall.
      const flooded = group.actors.every((actor) => floodedIds.has(actor.event.id));
      const unknown = !flooded && FLOOD_KINDS.has(group.kind) && group.actors.every((actor) =>
        floodedIds.has(actor.event.id) || unknownAuthors.has(actor.event.pubkey) || untrustedIds.has(actor.event.id),
      );
      const type = flooded ? 'flood' : unknown ? 'unknown' : undefined;
      const last = out[out.length - 1];
      if (!type) {
        out.push({ type: 'group', key: group.key, group });
      } else if (last?.type === type) {
        last.groups.push(group);
      } else {
        out.push({ type, key: `${type}:${group.key}`, groups: [group] });
      }
    }
    return out;
  }, [filteredGroups, floodedIds, unknownAuthors, untrustedIds]);

  // Both networks' notifications, newest first. A page that failed isn't asked
  // for again by itself.
  const ankhHasMore = ankh.hasNextPage && !ankh.isFetchNextPageError;
  const { fetchNextPage: fetchAnkh, isFetchingNextPage: isFetchingAnkh } = ankh;
  const ankhRows = useMemo(
    () => (activeTab === 'mentions' ? ankh.items.filter((n) => n.type === 'mention' || n.type === 'comment') : ankh.items),
    [ankh.items, activeTab],
  );
  const mixed = useMemo(() => {
    const { items, next } = mixByTime(
      { items: rows, timeOf: rowTime, keyOf: (row) => row.key, hasMore: !!user && !!hasNextPage },
      { items: ankhRows, timeOf: (n) => n.time, keyOf: (n) => n.key, hasMore: ankhHasMore },
    );
    // What someone wrote on both networks is one row, for the original.
    const shownBy = (i: (typeof items)[number]): Shown => {
      if (i.protocol === 'ankh') return i.item.type === 'mention' || i.item.type === 'comment' ? { uri: uriOf(i.item.records[0]), original: i.item.records[0].source } : {};
      const event = i.item.type === 'group' ? i.item.group.actors[0].event : undefined;
      return event ? { uri: tryUriOfEvent(event), original: recordCopiedBy(event) } : {};
    };
    return {
      items: withoutCopies(items, shownBy),
      hasMore: next !== undefined,
      isFetching: next === 'ankh' ? isFetchingAnkh : isFetchingNextPage,
      fetchNextPage: () => void (next === 'ankh' ? fetchAnkh() : fetchNextPage()),
    };
  }, [rows, ankhRows, user, hasNextPage, ankhHasMore, isFetchingAnkh, isFetchingNextPage, fetchAnkh, fetchNextPage]);

  // Intersection observer for infinite scroll
  const { ref: scrollRef, inView } = useInView({
    threshold: 0,
    rootMargin: '400px',
  });

  useEffect(() => {
    if (inView && mixed.hasMore && !mixed.isFetching) {
      mixed.fetchNextPage();
    }
  }, [inView, mixed]);

  const tabs: { key: NotificationTab; label: string }[] = [
    { key: 'all', label: intl.formatMessage({ id: 'notifications.tab.all', defaultMessage: 'All' }) },
    { key: 'mentions', label: intl.formatMessage({ id: 'notifications.tab.mentions', defaultMessage: 'Mentions' }) },
  ];

  return (
    <main className="flex-1 min-w-0">
      {/* Tab bar */}
      <SubHeaderBar>
        {tabs.map(({ key, label }) => (
          <TabButton
            key={key}
            label={label}
            active={activeTab === key}
            onClick={() => setActiveTab(key)}
            className="sidebar:py-5 sidebar:font-semibold"
          />
        ))}
      </SubHeaderBar>
      <div style={{ height: ARC_OVERHANG_PX }} />

      {/* Content */}
      <PullToRefresh onRefresh={handleRefresh}>
        {!user && !me ? (
          <div className="py-16 text-center text-muted-foreground">
            <FormattedMessage id="notifications.loggedOut" defaultMessage="Log in to see your notifications." />
          </div>
        ) : mixed.items.length === 0 && ((!!user && (isLoading || !hasFetched)) || ankh.isLoading) ? (
          <div className="divide-y divide-border">
            {Array.from({ length: 4 }).map((_, i) => (
              <NotificationSkeleton key={i} />
            ))}
          </div>
        ) : mixed.items.length > 0 ? (
          <div>
            {mixed.items.map(({ protocol, key, item }) => (
              protocol === 'ankh'
                ? <AnkhNotificationRow key={key} notification={item} isNew={item.records[0].published > ankhReadBefore.until} />
                : item.type === 'group'
                  ? <GroupedNotificationView key={key} group={item.group} />
                  : <CollapsedFloodNotifications key={key} groups={item.groups} reason={item.type} />
            ))}
            {mixed.hasMore && (
              <div ref={scrollRef} className="py-4">
                {mixed.isFetching && (
                  <div className="flex justify-center">
                    <Loader2 className="size-5 animate-spin text-muted-foreground" />
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="py-16 text-center text-muted-foreground">
            <FormattedMessage id="notifications.empty" defaultMessage="No notifications yet." />
          </div>
        )}
      </PullToRefresh>
    </main>
  );
}

/** Renders one condensed group. Delegates to type-specific components. */
function GroupedNotificationView({ group }: { group: GroupedNotificationItem }) {
  const solo = group.actors.length === 1;

  switch (group.kind) {
    case 7:
      return solo
        ? <LikeNotification item={group.actors[0]} isNew={group.isNew} />
        : <LikeNotificationGroup group={group} />;
    case 6:
    case 16:
      return solo
        ? <RepostNotification item={group.actors[0]} isNew={group.isNew} />
        : <RepostNotificationGroup group={group} />;
    case 9735:
    case 8333:
      return solo
        ? <ZapNotification item={group.actors[0]} isNew={group.isNew} />
        : <ZapNotificationGroup group={group} />;
    case 1:
      return <MentionNotification item={group.actors[0]} isNew={group.isNew} />;
    case 1111:
      return <CommentNotification item={group.actors[0]} isNew={group.isNew} />;
    case 8:
      return solo
        ? <BadgeAwardNotification item={group.actors[0]} isNew={group.isNew} />
        : <BadgeAwardNotificationGroup group={group} />;
    case LETTER_KIND:
      return <LetterNotification item={group.actors[0]} isNew={group.isNew} />;
    case 9802:
      return solo
        ? <HighlightNotification item={group.actors[0]} isNew={group.isNew} />
        : <HighlightNotificationGroup group={group} />;
    case 7849:
      return solo
        ? <QuizResultNotification item={group.actors[0]} isNew={group.isNew} />
        : <QuizResultNotificationGroup group={group} />;
    default:
      return null;
  }
}

/**
 * Renders a run of flood-flagged notifications (`src/lib/replyFlood.ts`) as one
 * quiet inline line — "N notifications marked as spam" — that reveals them as
 * ordinary notification rows on click. A DISPLAY fold only: nothing is dropped,
 * and a false positive costs one click. A run from unknown accounts
 * (`useUnknownAuthors`) folds the same way, under a line that says so.
 *
 * The unread stripe stays inside the folded rows rather than on the line: a
 * flood being new is not news, and the read cursor advances either way.
 */
function CollapsedFloodNotifications({ groups, reason }: { groups: GroupedNotificationItem[]; reason: 'flood' | 'unknown' }) {
  const [expanded, setExpanded] = useState(false);

  if (groups.length === 0) return null;

  return (
    <div>
      <button
        onClick={() => setExpanded((v) => !v)}
        className="flex items-center gap-2 px-4 py-3 w-full text-left text-sm text-muted-foreground hover:text-foreground transition-colors group border-b border-border-subtle"
      >
        {reason === 'unknown' ? <UserX className="size-4 shrink-0" /> : <ShieldAlert className="size-4 shrink-0" />}
        <span className="group-hover:underline">
          {reason === 'unknown' ? (
            expanded ? (
              <FormattedMessage
                id="notifications.unknownHide"
                defaultMessage="Hide {count} {count, plural, one {notification} other {notifications}} from accounts you don't know"
                values={{ count: groups.length }}
              />
            ) : (
              <FormattedMessage
                id="notifications.unknownShow"
                defaultMessage="{count} {count, plural, one {notification} other {notifications}} from accounts you don't know"
                values={{ count: groups.length }}
              />
            )
          ) : expanded ? (
            <FormattedMessage
              id="notifications.floodHide"
              defaultMessage="Hide {count} {count, plural, one {notification} other {notifications}} marked as spam"
              values={{ count: groups.length }}
            />
          ) : (
            <FormattedMessage
              id="notifications.floodShow"
              defaultMessage="{count} {count, plural, one {notification} other {notifications}} marked as spam"
              values={{ count: groups.length }}
            />
          )}
        </span>
      </button>
      {expanded && groups.map((group) => (
        <GroupedNotificationView key={group.key} group={group} />
      ))}
    </div>
  );
}

/** Wrapper that adds the new-notification indicator. */
function NotificationWrapper({ isNew, children }: { isNew: boolean; children: React.ReactNode }) {
  return (
    <div className={cn('relative border-b border-border-subtle', isNew && 'bg-primary/5')}>
      {isNew && (
        <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary z-10" />
      )}
      {children}
    </div>
  );
}

/**
 * Renders the referenced event as a NoteCard.
 * Uses the pre-fetched event from the group, falling back to useEvent.
 */
function ReferencedNoteCard({ item }: { item: NotificationItem }) {
  const referencedTag = item.event.tags.findLast(([name]) => name === 'e');
  const referencedEventId = referencedTag?.[1];
  const relayHint = referencedTag?.[2] || undefined;
  // Fall back to the first p tag for the author hint (parent event author)
  const authorHint = referencedTag?.[4] || item.event.tags.find(([name]) => name === 'p')?.[1] || undefined;
  // Fall back to useEvent if the batch fetch didn't find it
  const { data: fetchedEvent } = useEvent(
    item.referencedEvent ? undefined : referencedEventId,
    relayHint ? [relayHint] : undefined,
    authorHint,
  );
  const event = item.referencedEvent ?? fetchedEvent;

  if (!event) return null;

  return <NoteCard event={event} className="border-0" hideKindHeader />;
}

// ──────────────────────────────────────
// Actor avatars row for condensed groups
// ──────────────────────────────────────

/** Shows up to MAX_SHOWN actor avatars with an overflow "+N" badge. */
const MAX_SHOWN = 5;

function ActorAvatars({ actors }: { actors: NotificationItem[] }) {
  const shown = actors.slice(0, MAX_SHOWN);
  const overflow = actors.length - MAX_SHOWN;

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {shown.map((item) => (
        <ActorAvatar key={item.event.id} pubkey={item.event.pubkey} />
      ))}
      {overflow > 0 && (
        <span className="text-xs text-muted-foreground font-medium pl-0.5">
          <FormattedMessage id="notifications.moreActors" defaultMessage="+{count} more" values={{ count: overflow }} />
        </span>
      )}
    </div>
  );
}

function ActorAvatar({ pubkey }: { pubkey: string }) {
  const intl = useIntl();
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const name = profileName(metadata) ?? intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const profileUrl = useProfileUrl(pubkey, metadata);
  const shape = getAvatarShape(metadata);
  const isEmojiShape = !!shape;

  return (
    <ProfileHoverCard pubkey={pubkey} asChild>
      <Link
        to={profileUrl}
        title={name}
        className="shrink-0"
        style={isEmojiShape ? emojiAvatarBorderStyle : undefined}
      >
        <Avatar className={cn("size-7", !isEmojiShape && "ring-2 ring-background")} shape={shape}>
          {metadata?.picture && <AvatarImage src={metadata.picture} imeta={author.data?.imeta?.picture} alt={name} />}
          <AvatarFallback className="text-[10px]"><AvatarInitial name={name} id={pubkey} letters={2} /></AvatarFallback>
        </Avatar>
      </Link>
    </ProfileHoverCard>
  );
}

// ──────────────────────────────────────
// Condensed group header: avatars + action text
// ──────────────────────────────────────

function GroupHeader({
  actors,
  icon,
  action,
}: {
  actors: NotificationItem[];
  icon: React.ReactNode;
  action: React.ReactNode;
}) {
  // Build a human-readable subject line from the first 2 actor names
  const firstActor = actors[0];
  const secondActor = actors[1];
  const totalCount = actors.length;

  const firstName = useActorName(firstActor.event.pubkey);
  const secondName = useActorName(secondActor?.event.pubkey ?? '');

  let subject: React.ReactNode;

  if (totalCount === 1) {
    subject = <ActorLink pubkey={firstActor.event.pubkey} name={firstName} />;
  } else if (totalCount === 2) {
    subject = (
      <FormattedMessage
        id="notifications.subject.two"
        defaultMessage="{first} and {second}"
        values={{
          first: <ActorLink pubkey={firstActor.event.pubkey} name={firstName} />,
          second: <ActorLink pubkey={secondActor.event.pubkey} name={secondName} />,
        }}
      />
    );
  } else {
    subject = (
      <FormattedMessage
        id="notifications.subject.many"
        defaultMessage="{first} and {count, plural, one {# other} other {# others}}"
        values={{
          first: <ActorLink pubkey={firstActor.event.pubkey} name={firstName} />,
          count: totalCount - 1,
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-2 px-4 pt-3 pb-2">
      <ActorAvatars actors={actors} />
      <div className="flex items-center gap-1.5 text-sm">
        <span className="shrink-0 text-muted-foreground">{icon}</span>
        <span className="font-medium min-w-0 truncate">{subject}</span>
        <span className="text-muted-foreground shrink-0">{action}</span>
      </div>
    </div>
  );
}

/** Helper hook to get a display name for a pubkey. */
function useActorName(pubkey: string): string {
  const intl = useIntl();
  const author = useAuthor(pubkey || 'dummy');
  return profileName(author.data?.metadata) ?? intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
}

function ActorLink({ pubkey, name }: { pubkey: string; name: string }) {
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const profileUrl = useProfileUrl(pubkey, metadata);

  return (
    <ProfileHoverCard pubkey={pubkey} asChild>
      <Link to={profileUrl} className="font-bold hover:underline">
        {author.data?.event ? (
          <EmojifiedText tags={author.data.event.tags}>{name}</EmojifiedText>
        ) : name}
      </Link>
    </ProfileHoverCard>
  );
}

// ──────────────────────────────────────
// Like Notification (single actor)
// ──────────────────────────────────────
function LikeNotification({ item, isNew }: { item: NotificationItem; isNew: boolean }) {
  const isProfileReaction = item.referencedEvent?.kind === 0
    || item.event.tags.some(([name, value]) => name === 'a' && value?.startsWith('0:'));
  const noun = isProfileReaction ? kindNouns.profile : getNotificationKindNoun(item.referencedEvent?.kind);
  return (
    <NotificationWrapper isNew={isNew}>
      <div className={cn('px-4 pt-3', isProfileReaction && 'pb-3')}>
        <NotificationHeader
          actorPubkey={item.event.pubkey}
          icon={
            <span className="text-base leading-none size-4 flex items-center justify-center">
              <ReactionEmoji content={item.event.content.trim()} tags={item.event.tags} pubkey={item.event.pubkey} className="inline-block h-4 w-4 object-contain" />
            </span>
          }
          action={
            <ActionLink event={item.event}>
              <FormattedMessage id="notifications.action.reacted" defaultMessage="reacted to your {noun}" values={{ noun: <FormattedMessage {...noun} /> }} />
            </ActionLink>
          }
        />
      </div>
      {!isProfileReaction && <ReferencedNoteCard item={item} />}
    </NotificationWrapper>
  );
}

// ──────────────────────────────────────
// Repost Notification (single actor)
// ──────────────────────────────────────
function RepostNotification({ item, isNew }: { item: NotificationItem; isNew: boolean }) {
  const noun = getNotificationKindNoun(item.referencedEvent?.kind);
  return (
    <NotificationWrapper isNew={isNew}>
      <div className="px-4 pt-3">
        <NotificationHeader
          actorPubkey={item.event.pubkey}
          icon={<RepostIcon className="size-4 text-accent" />}
          action={
            <ActionLink event={item.event}>
              <FormattedMessage id="notifications.action.reposted" defaultMessage="reposted your {noun}" values={{ noun: <FormattedMessage {...noun} /> }} />
            </ActionLink>
          }
        />
      </div>
      <ReferencedNoteCard item={item} />
    </NotificationWrapper>
  );
}

// ──────────────────────────────────────
// Zap Notification (single actor)
// ──────────────────────────────────────

/**
 * Renders a notification action verb that links to the underlying event
 * (the reaction, repost, or zap) on the /:nip19 detail page. Falls back
 * to a plain span when `event` is undefined.
 */
function ActionLink({ event, children }: { event: NostrEvent | undefined; children: React.ReactNode }) {
  const href = useMemo(() => (event ? `/${encodeEventAddress(event)}` : undefined), [event]);
  if (!href) return <>{children}</>;
  return (
    <Link to={href} className="hover:underline">
      {children}
    </Link>
  );
}

function ZapNotification({ item, isNew }: { item: NotificationItem; isNew: boolean }) {
  const intl = useIntl();
  const { event } = item;

  // A kind 8333's amount is only shown once its transaction is verified,
  // and then only the share the transaction paid the user — otherwise
  // everyone in a 500-way zap-all sees "X zapped you $250" when they
  // actually got $0.50, or anyone could claim any amount.
  const { user } = useCurrentUser();
  const zapAmount = useZapAmountSats(event, user?.pubkey) ?? 0;
  const senderPubkey = useMemo(() => getZapSenderPubkey(event), [event]);
  const recipientCount = useMemo(() => countZapRecipients(event), [event]);
  const { format: formatMoney } = useFormatMoney();

  const otherCount = event.kind === 8333 && recipientCount > 1 ? recipientCount - 1 : 0;
  const amount = zapAmount > 0 ? formatMoney(zapAmount) : undefined;
  const actionText = otherCount > 0
    ? amount
      ? intl.formatMessage(
        { id: 'notifications.action.zappedOthersAmount', defaultMessage: 'zapped you and {count, plural, one {# other} other {# others}} {amount}' },
        { count: otherCount, amount },
      )
      : intl.formatMessage(
        { id: 'notifications.action.zappedOthers', defaultMessage: 'zapped you and {count, plural, one {# other} other {# others}}' },
        { count: otherCount },
      )
    : amount
      ? intl.formatMessage({ id: 'notifications.action.zappedAmount', defaultMessage: 'zapped you {amount}' }, { amount })
      : intl.formatMessage({ id: 'notifications.action.zapped', defaultMessage: 'zapped you' });

  // A profile-targeted zap has a `p` tag but no `e` tag — there's no
  // referenced note to render. Show the recipient (the current user) as
  // a NoteCard-style header instead so the card has visual body, mirroring
  // how profile zaps render in feeds.
  const hasReferencedNote = event.tags.some(([n]) => n === 'e');
  const recipientPubkey = !hasReferencedNote
    ? event.tags.find(([n]) => n === 'p')?.[1]
    : undefined;

  return (
    <NotificationWrapper isNew={isNew}>
      <div className="px-4 pt-3">
        <NotificationHeader
          actorPubkey={senderPubkey}
          icon={<Zap className="size-4 text-amber-500 fill-amber-500" />}
          action={
            <>
              <ActionLink event={event}>{actionText}</ActionLink>
              {item.unverified && <UnverifiedZapLabel own />}
            </>
          }
        />
      </div>
      {recipientPubkey
        ? <ZapRecipientCard recipientPubkey={recipientPubkey} timestamp={event.created_at} />
        : <ReferencedNoteCard item={item} />}
    </NotificationWrapper>
  );
}

/**
 * Body for a profile-targeted zap notification — shows the recipient's
 * avatar, display name, nip05 badge, and timestamp in the same shape as
 * a NoteCard author header. Used when the zap has no `e` tag (tipping
 * the user's identity rather than a specific note), so the notification
 * has a visible body instead of just the thin header line.
 */
function ZapRecipientCard({
  recipientPubkey,
  timestamp,
}: {
  recipientPubkey: string;
  timestamp: number;
}) {
  const intl = useIntl();
  const recipient = useAuthor(recipientPubkey);
  const recipientMeta = recipient.data?.metadata;
  const recipientShape = getAvatarShape(recipientMeta);
  const recipientName = recipientMeta?.name
    ?? recipientMeta?.display_name
    ?? intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const recipientUrl = useProfileUrl(recipientPubkey, recipientMeta);
  const recipientNip05 = recipientMeta?.nip05;
  const { data: recipientNip05Verified, isPending: recipientNip05Pending } = useNip05Verify(
    recipientNip05,
    recipientPubkey,
  );

  return (
    <div className="px-4 pb-3 pt-2">
      <div className="flex items-center gap-3">
        {recipient.isLoading ? (
          <Skeleton className="size-11 rounded-full shrink-0" />
        ) : (
          <ProfileHoverCard pubkey={recipientPubkey} asChild>
            <Link to={recipientUrl} className="shrink-0" onClick={(e) => e.stopPropagation()}>
              <Avatar shape={recipientShape} className="size-11">
                <AvatarImage src={recipientMeta?.picture} imeta={recipient.data?.imeta?.picture} alt={recipientName} />
                <AvatarFallback className="bg-primary/20 text-primary text-sm">
                  <AvatarInitial name={recipientName} id={recipientPubkey} />
                </AvatarFallback>
              </Avatar>
            </Link>
          </ProfileHoverCard>
        )}
        {recipient.isLoading ? (
          <div className="min-w-0 min-h-[42px] flex flex-col justify-center space-y-1.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-36" />
          </div>
        ) : (
          <div className="min-w-0 flex-1 min-h-[42px] flex flex-col justify-center">
            <div className="flex items-center gap-1.5">
              <ProfileHoverCard pubkey={recipientPubkey} asChild>
                <Link
                  to={recipientUrl}
                  className="font-bold text-[15px] hover:underline truncate"
                  onClick={(e) => e.stopPropagation()}
                >
                  {recipient.data?.event ? (
                    <EmojifiedText tags={recipient.data.event.tags}>{recipientName}</EmojifiedText>
                  ) : (
                    recipientName
                  )}
                </Link>
              </ProfileHoverCard>
              {recipientMeta?.bot && (
                <span className="text-xs text-primary shrink-0" title={intl.formatMessage({ id: 'notifications.botAccount', defaultMessage: 'Bot account' })}>🤖</span>
              )}
            </div>
            <div className="flex items-center gap-1 text-sm text-muted-foreground min-w-0 pr-2">
              {recipientNip05 && recipientNip05Pending && <Skeleton className="h-3 w-24" />}
              {recipientNip05 && recipientNip05Pending && <span className="shrink-0">·</span>}
              {recipientNip05 && recipientNip05Verified && (
                <Nip05Badge nip05={recipientNip05} pubkey={recipientPubkey} />
              )}
              {recipientNip05 && recipientNip05Verified && <span className="shrink-0">·</span>}
              <span className="shrink-0 whitespace-nowrap">{timeAgo(timestamp, intl)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ──────────────────────────────────────
// Like Notification (grouped)
// ──────────────────────────────────────
function LikeNotificationGroup({ group }: { group: GroupedNotificationItem }) {
  // Use the first actor's reaction emoji as the icon
  const firstEvent = group.actors[0].event;
  const isProfileReaction = group.referencedEvent?.kind === 0
    || firstEvent.tags.some(([name, value]) => name === 'a' && value?.startsWith('0:'));
  const noun = isProfileReaction ? kindNouns.profile : getNotificationKindNoun(group.referencedEvent?.kind);
  return (
    <NotificationWrapper isNew={group.isNew}>
      <GroupHeader
        actors={group.actors}
        icon={
          <span className="text-base leading-none size-4 flex items-center justify-center">
            <ReactionEmoji content={firstEvent.content.trim()} tags={firstEvent.tags} pubkey={firstEvent.pubkey} className="inline-block h-4 w-4 object-contain" />
          </span>
        }
        action={
          <ActionLink event={firstEvent}>
            <FormattedMessage id="notifications.action.reactedGroup" defaultMessage="reacted to your {noun}" values={{ noun: <FormattedMessage {...noun} /> }} />
          </ActionLink>
        }
      />
      {!isProfileReaction && <ReferencedNoteCard item={group.actors[0]} />}
    </NotificationWrapper>
  );
}

// ──────────────────────────────────────
// Repost Notification (grouped)
// ──────────────────────────────────────
function RepostNotificationGroup({ group }: { group: GroupedNotificationItem }) {
  const noun = getNotificationKindNoun(group.referencedEvent?.kind);
  return (
    <NotificationWrapper isNew={group.isNew}>
      <GroupHeader
        actors={group.actors}
        icon={<RepostIcon className="size-4 text-accent" />}
        action={
          <ActionLink event={group.actors[0].event}>
            <FormattedMessage id="notifications.action.repostedGroup" defaultMessage="reposted your {noun}" values={{ noun: <FormattedMessage {...noun} /> }} />
          </ActionLink>
        }
      />
      <ReferencedNoteCard item={group.actors[0]} />
    </NotificationWrapper>
  );
}

// ──────────────────────────────────────
// Zap Notification (grouped)
// ──────────────────────────────────────
function ZapNotificationGroup({ group }: { group: GroupedNotificationItem }) {
  // Sum zap amounts across all actors in the group. Mixes lightning (9735)
  // and on-chain (8333) zaps — both contribute their sat value to the total.
  // A kind 8333 counts only once its transaction is verified, and then only
  // the share it paid the user (not the total across all recipients), so a
  // 500-way zap-all shows up as each recipient's actual share.
  const { user } = useCurrentUser();
  const actorEvents = useMemo(() => group.actors.map((item) => item.event), [group.actors]);
  const onchain = useVerifiedOnchainZaps(actorEvents);
  let totalSats = 0;
  for (const item of group.actors) {
    // Unverified receipts never count toward a total.
    if (item.unverified) continue;
    if (item.event.kind === 8333) {
      const entry = onchain.get(item.event.id);
      if (entry) totalSats += onchainZapAmountFor(entry, user?.pubkey);
    } else {
      totalSats += getZapAmountSats(item.event);
    }
  }

  // Extract sender pubkeys from zap events to use as the actor pubkeys
  // (for 9735 the receipt is signed by the LNURL provider; for 8333 the
  // sender already authors the event).
  const zapActors = useMemo<NotificationItem[]>(() => {
    return group.actors.map((item) => {
      const senderPubkey = getZapSenderPubkey(item.event);
      if (senderPubkey === item.event.pubkey) return item;
      return { ...item, event: { ...item.event, pubkey: senderPubkey } };
    });
  }, [group.actors]);

  const { format: formatMoney } = useFormatMoney();
  const amount = totalSats > 0 ? formatMoney(totalSats) : undefined;

  return (
    <NotificationWrapper isNew={group.isNew}>
      <GroupHeader
        actors={zapActors}
        icon={<Zap className="size-4 text-amber-500 fill-amber-500" />}
        action={
          <ActionLink event={group.actors[0].event}>
            {amount
              ? <FormattedMessage id="notifications.action.zappedGroupAmount" defaultMessage="zapped you {amount}" values={{ amount }} />
              : <FormattedMessage id="notifications.action.zappedGroup" defaultMessage="zapped you" />}
          </ActionLink>
        }
      />
      <ReferencedNoteCard item={group.actors[0]} />
    </NotificationWrapper>
  );
}

// ──────────────────────────────────────
// Kind 1 Notification (reply or mention, always standalone)
// ──────────────────────────────────────
function MentionNotification({ item, isNew }: { item: NotificationItem; isNew: boolean }) {
  // A highlight's `e` tag is what it quotes, not a parent.
  const isReply = item.event.kind !== 9802 && isReplyEvent(item.event);

  return (
    <NotificationWrapper isNew={isNew}>
      <div className="px-4 pt-3">
        <NotificationHeader
          actorPubkey={item.event.pubkey}
          icon={isReply
            ? <MessageCircle className="size-4 text-primary" />
            : <AtSign className="size-4 text-primary" />
          }
          action={isReply
            ? <FormattedMessage id="notifications.action.repliedToNote" defaultMessage="replied to your note" />
            : <FormattedMessage id="notifications.action.mentioned" defaultMessage="mentioned you" />}
        />
      </div>
      <NoteCard event={item.event} className="border-0" />
    </NotificationWrapper>
  );
}

// ──────────────────────────────────────
// Comment Notification (kind 1111, always standalone)
// ──────────────────────────────────────
function CommentNotification({ item, isNew }: { item: NotificationItem; isNew: boolean }) {
  // The lowercase k tag names the kind of the item being replied to. A comment
  // or a note reads as a reply ("replied to your post"); anything else reads as
  // a comment on a piece of content the user authored.
  const parentKind = item.event.tags.find(([name]) => name === 'k')?.[1];
  const parentKindNum = parentKind ? parseInt(parentKind, 10) : undefined;
  const noun = getNotificationKindNoun(isNaN(parentKindNum as number) ? undefined : parentKindNum);
  const nounNode = <FormattedMessage {...noun} />;
  const action = REPLY_PARENT_KINDS.has(parentKind ?? '')
    ? <FormattedMessage id="notifications.action.replied" defaultMessage="replied to your {noun}" values={{ noun: nounNode }} />
    : <FormattedMessage id="notifications.action.commented" defaultMessage="commented on your {noun}" values={{ noun: nounNode }} />;

  return (
    <NotificationWrapper isNew={isNew}>
      <div className="px-4 pt-3">
        <NotificationHeader
          actorPubkey={item.event.pubkey}
          icon={<MessageCircle className="size-4 text-primary" />}
          action={action}
        />
      </div>
      <NoteCard event={item.event} className="border-0" />
    </NotificationWrapper>
  );
}

// ──────────────────────────────────────
// Letter Notification (kind 8211, always standalone)
// ──────────────────────────────────────
function LetterNotification({ item, isNew }: { item: NotificationItem; isNew: boolean }) {
  const navigate = useNavigate();
  const [showDetail, setShowDetail] = useState(false);

  const letter = useMemo<Letter>(() => ({
    event: item.event,
    sender: item.event.pubkey,
    recipient: item.event.tags.find(([name]) => name === 'p')?.[1] ?? '',
    decrypted: false,
    timestamp: item.event.created_at,
  }), [item.event]);

  return (
    <>
      <NotificationWrapper isNew={isNew}>
        <div className="px-4 pt-3">
          <NotificationHeader
            actorPubkey={item.event.pubkey}
            icon={<Mail className="size-4 text-primary" />}
            action={<FormattedMessage id="notifications.action.sentLetter" defaultMessage="sent you a letter" />}
          />
        </div>
        <div className="flex flex-col items-center gap-3 px-4 pb-4 pt-2">
          <div className="w-[280px]">
            <EnvelopeCard
              letter={letter}
              mode="inbox"
              index={0}
              onClick={() => setShowDetail(true)}
              minimal
            />
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              className="rounded-full px-5 h-9 text-sm font-medium gap-1.5 can-hover:bg-primary can-hover:text-primary-foreground transition-colors"
              onClick={() => navigate('/letters')}
            >
              <Mail className="size-3.5" />
              <FormattedMessage id="notifications.viewAllLetters" defaultMessage="View all letters" />
            </Button>
            <Button
              variant="default"
              className="rounded-full px-5 h-9 text-sm font-medium gap-1.5 bg-primary text-primary-foreground can-hover:bg-primary/90 border border-transparent"
              onClick={() => navigate(`/letters/compose?to=${nip19.npubEncode(item.event.pubkey)}`)}
            >
              <InkPenIcon className="size-3.5" strokeWidth={2} />
              <FormattedMessage id="notifications.replyToLetter" defaultMessage="Reply" />
            </Button>
          </div>
        </div>
        <LetterDetailSheet
          letter={showDetail ? letter : null}
          onClose={() => setShowDetail(false)}
          onReply={(npub) => {
            setShowDetail(false);
            navigate(`/letters/compose?to=${npub}`);
          }}
        />
      </NotificationWrapper>
    </>
  );
}

// ──────────────────────────────────────
// Highlight Notification (kind 9802)
// ──────────────────────────────────────

/** Compact rendering of a single highlight excerpt (shared between single/grouped views). */
function HighlightExcerpt({ event }: { event: NostrEvent }) {
  const navigate = useNavigate();
  const nevent = useMemo(
    () => nip19.neventEncode({ id: event.id, author: event.pubkey }),
    [event.id, event.pubkey],
  );
  const excerpt = event.content.trim();
  if (!excerpt) return null;
  return (
    <blockquote
      role="link"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        navigate(`/${nevent}`);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          navigate(`/${nevent}`);
        }
      }}
      className="mx-4 mb-3 mt-1 rounded-r-lg border-l-[3px] border-primary/70 bg-primary/5 pl-3 pr-3 py-2 cursor-pointer hover:bg-primary/10 transition-colors"
    >
      <p className="font-serif text-[14px] leading-relaxed whitespace-pre-wrap break-words line-clamp-4 text-foreground">
        {excerpt}
      </p>
    </blockquote>
  );
}

function HighlightNotification({ item, isNew }: { item: NotificationItem; isNew: boolean }) {
  const { user } = useCurrentUser();
  if (user && isHighlightMention(item.event, user.pubkey)) {
    return <MentionNotification item={item} isNew={isNew} />;
  }
  const noun = getNotificationKindNoun(item.referencedEvent?.kind);
  return (
    <NotificationWrapper isNew={isNew}>
      <div className="px-4 pt-3">
        <NotificationHeader
          actorPubkey={item.event.pubkey}
          icon={<Quote className="size-4 text-primary" />}
          action={<FormattedMessage id="notifications.action.highlighted" defaultMessage="highlighted your {noun}" values={{ noun: <FormattedMessage {...noun} /> }} />}
        />
      </div>
      <HighlightExcerpt event={item.event} />
      <ReferencedNoteCard item={item} />
    </NotificationWrapper>
  );
}

function HighlightNotificationGroup({ group }: { group: GroupedNotificationItem }) {
  // Grouping is keyed by (highlight event id), so in practice every group
  // here contains one actor — keep the group fallback just in case the
  // grouping policy changes.
  const noun = getNotificationKindNoun(group.referencedEvent?.kind);
  const first = group.actors[0];
  return (
    <NotificationWrapper isNew={group.isNew}>
      <GroupHeader
        actors={group.actors}
        icon={<Quote className="size-4 text-primary" />}
        action={<FormattedMessage id="notifications.action.highlightedGroup" defaultMessage="highlighted your {noun}" values={{ noun: <FormattedMessage {...noun} /> }} />}
      />
      {first && <HighlightExcerpt event={first.event} />}
      {first && <ReferencedNoteCard item={first} />}
    </NotificationWrapper>
  );
}

// ──────────────────────────────────────
// Quiz Result Notification (kind 7849)
// ──────────────────────────────────────

/** Compact clickable line showing the taker's outcome ("Got: Gryffindor"). */
function QuizResultOutcomeLine({ event }: { event: NostrEvent }) {
  const navigate = useNavigate();
  const nevent = useMemo(
    () => nip19.neventEncode({ id: event.id, author: event.pubkey }),
    [event.id, event.pubkey],
  );
  const result = useMemo(() => parseQuizResult(event), [event]);
  if (!result) return null;

  const summary = result.outcomes.length > 0
    ? result.outcomes.map((o) => o.label).join(', ')
    : result.scores.map((s) => `${s.label ?? s.dimension}: ${s.value}`).join(' · ');
  if (!summary) return null;

  return (
    <div
      role="link"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        navigate(`/${nevent}`);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          navigate(`/${nevent}`);
        }
      }}
      className="mx-4 mb-3 mt-1 rounded-lg border border-border-subtle bg-card px-3 py-2 cursor-pointer hover:bg-secondary/50 transition-colors"
    >
      <p className="text-sm font-semibold text-foreground line-clamp-2">{summary}</p>
    </div>
  );
}

function QuizResultNotification({ item, isNew }: { item: NotificationItem; isNew: boolean }) {
  return (
    <NotificationWrapper isNew={isNew}>
      <div className="px-4 pt-3">
        <NotificationHeader
          actorPubkey={item.event.pubkey}
          icon={<ClipboardCheck className="size-4 text-primary" />}
          action={
            <ActionLink event={item.event}>
              <FormattedMessage id="notifications.action.tookQuiz" defaultMessage="took your quiz" />
            </ActionLink>
          }
        />
      </div>
      <QuizResultOutcomeLine event={item.event} />
      <ReferencedNoteCard item={item} />
    </NotificationWrapper>
  );
}

function QuizResultNotificationGroup({ group }: { group: GroupedNotificationItem }) {
  const first = group.actors[0];
  return (
    <NotificationWrapper isNew={group.isNew}>
      <GroupHeader
        actors={group.actors}
        icon={<ClipboardCheck className="size-4 text-primary" />}
        action={<FormattedMessage id="notifications.action.tookQuizGroup" defaultMessage="took your quiz" />}
      />
      {first && <ReferencedNoteCard item={first} />}
    </NotificationWrapper>
  );
}

// ──────────────────────────────────────
// Badge Award helpers
// ──────────────────────────────────────

/** Hook: resolve the display name, badge data, and definition event for a single badge award event. */
function useBadgeAward(awardEvent: NostrEvent): { name: string | undefined; badge: BadgeData | undefined; definitionEvent: NostrEvent | undefined } {
  const parsed = useMemo(() => parseBadgeATag(awardEvent), [awardEvent]);
  const refs = useMemo(() => (parsed ? [parsed] : []), [parsed]);
  const { badgeMap } = useBadgeDefinitions(refs);

  if (!parsed) return { name: undefined, badge: undefined, definitionEvent: undefined };
  const aTag = `${BADGE_DEFINITION_KIND}:${parsed.pubkey}:${parsed.identifier}`;
  const definition = badgeMap.get(aTag);
  return {
    name: definition?.name || unslugify(parsed.identifier),
    badge: definition ?? undefined,
    definitionEvent: definition?.event,
  };
}

// ──────────────────────────────────────
// Badge Award Notification (single actor)
// ──────────────────────────────────────
function BadgeAwardNotification({ item, isNew }: { item: NotificationItem; isNew: boolean }) {
  const { definitionEvent } = useBadgeAward(item.event);
  const parsed = useMemo(() => parseBadgeATag(item.event), [item.event]);
  const badgeNaddr = useMemo(
    () => parsed ? nip19.naddrEncode({ kind: BADGE_DEFINITION_KIND, pubkey: parsed.pubkey, identifier: parsed.identifier }) : undefined,
    [parsed],
  );

  return (
    <NotificationWrapper isNew={isNew}>
      <div className="px-4 pt-3">
        <NotificationHeader
          actorPubkey={item.event.pubkey}
          icon={<Award className="size-4 text-primary" />}
          action={<FormattedMessage id="notifications.action.awardedBadge" defaultMessage="awarded you a badge" />}
        />
      </div>
      {definitionEvent && (
        <Link to={badgeNaddr ? `/${badgeNaddr}` : '#'} className="block">
          <BadgeContent event={definitionEvent} />
        </Link>
      )}
      <div className="flex justify-center pb-4 pt-1">
        <AcceptBadgeButton awardEvent={item.event} prominent />
      </div>
    </NotificationWrapper>
  );
}

// ──────────────────────────────────────
// Badge Award Notification (grouped)
// ──────────────────────────────────────
function BadgeAwardNotificationGroup({ group }: { group: GroupedNotificationItem }) {
  const badgeRefs = useMemo(() => {
    const refs: Array<{ pubkey: string; identifier: string }> = [];
    for (const actor of group.actors) {
      const parsed = parseBadgeATag(actor.event);
      if (parsed) refs.push(parsed);
    }
    return refs;
  }, [group.actors]);

  const { badgeMap } = useBadgeDefinitions(badgeRefs);

  return (
    <NotificationWrapper isNew={group.isNew}>
      <GroupHeader
        actors={group.actors}
        icon={<Award className="size-4 text-primary" />}
        action={<FormattedMessage id="notifications.action.awardedBadges" defaultMessage="awarded you badges" />}
      />
      <div className="px-4 pb-3 space-y-2">
        {group.actors.map((actor) => {
          const parsed = parseBadgeATag(actor.event);
          const aTag = parsed ? `${BADGE_DEFINITION_KIND}:${parsed.pubkey}:${parsed.identifier}` : undefined;
          const badge = aTag ? badgeMap.get(aTag) : undefined;
          const displayName = badge?.name || (parsed ? unslugify(parsed.identifier) : undefined);

          const badgeNaddr = parsed
            ? nip19.naddrEncode({ kind: BADGE_DEFINITION_KIND, pubkey: parsed.pubkey, identifier: parsed.identifier })
            : undefined;

          return (
            <div key={actor.event.id} className="flex items-center gap-3 rounded-lg border border-border-subtle bg-muted/30 p-2">
              <Link to={badgeNaddr ? `/${badgeNaddr}` : '#'} className="flex items-center gap-3 flex-1 min-w-0 transition-colors hover:opacity-80">
                {badge ? (
                  <BadgeThumbnail badge={badge} size={36} className="shrink-0" />
                ) : (
                  <div className="shrink-0 size-9 rounded-lg border border-border-subtle bg-gradient-to-br from-primary/10 via-primary/5 to-transparent flex items-center justify-center">
                    <Award className="size-4 text-primary/30" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  {displayName && (
                    <p className="text-sm font-medium truncate">{displayName}</p>
                  )}
                  {badge?.description && (
                    <p className="text-xs text-muted-foreground line-clamp-1">{badge.description}</p>
                  )}
                </div>
              </Link>
              <div className="shrink-0">
                <AcceptBadgeButton awardEvent={actor.event} />
              </div>
            </div>
          );
        })}
      </div>
    </NotificationWrapper>
  );
}

// ──────────────────────────────────────
// Notification Header: icon + actor name + action (used for standalone items)
// ──────────────────────────────────────
function NotificationHeader({
  actorPubkey,
  icon,
  action,
}: {
  actorPubkey: string;
  icon: React.ReactNode;
  action: React.ReactNode;
}) {
  const intl = useIntl();
  const author = useAuthor(actorPubkey);
  const metadata = author.data?.metadata;
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const profileUrl = useProfileUrl(actorPubkey, metadata);

  if (author.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm mb-2">
        <span className="shrink-0">{icon}</span>
        <Skeleton className="h-4 w-24" />
        <span className="text-muted-foreground shrink-0">{action}</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 text-sm mb-2">
      <span className="shrink-0">{icon}</span>
      <ProfileHoverCard pubkey={actorPubkey} asChild>
        <Link to={profileUrl} className="font-bold hover:underline truncate min-w-0">
          {author.data?.event ? (
            <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
          ) : displayName}
        </Link>
      </ProfileHoverCard>
      <span className="text-muted-foreground shrink-0">{action}</span>
    </div>
  );
}

// ──────────────────────────────────────
// Skeleton Loader
// ──────────────────────────────────────
function NotificationSkeleton() {
  return (
    <div className="px-4 py-3">
      <div className="flex items-center gap-2 mb-3">
        <Skeleton className="size-4 rounded-full" />
        <Skeleton className="h-4 w-32" />
      </div>
      <div className="flex items-center gap-3 mb-2">
        <Skeleton className="size-11 rounded-full" />
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3 w-36" />
        </div>
      </div>
      <div className="space-y-2 mt-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </div>
      <div className="flex gap-8 mt-3">
        <Skeleton className="h-4 w-8" />
        <Skeleton className="h-4 w-8" />
        <Skeleton className="h-4 w-8" />
        <Skeleton className="h-4 w-8" />
      </div>
    </div>
  );
}
