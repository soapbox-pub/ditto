import { profileName } from '@/lib/getDisplayName';
import { useState, useMemo, useEffect, useCallback } from 'react';
import { PROFILE_KIND } from '@ankh-protocol/ankh/kinds';
import { uriOf } from '@ankh-protocol/ankh/record';
import { FormattedMessage, useIntl } from 'react-intl';
import { useAtFirst } from '@/hooks/useAtFirst';
import { useEntryState } from '@/hooks/useEntryState';
import { useHeadStart } from '@/hooks/useHeadStart';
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
import { AnswerAction, NotificationRow, type NotificationActor, type NotificationReaction } from '@/components/NotificationRow';
import { SubHeaderBar } from '@/components/SubHeaderBar';
import { TabButton } from '@/components/TabButton';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { isHighlightMention } from '@/lib/notificationTarget';
import { useAuthor } from '@/hooks/useAuthor';
import { useEvent } from '@/hooks/useEvent';
import type { NostrEvent } from '@nostrify/nostrify';
import { MAIN_PROTOCOL } from '@/ankh/accounts';
import { ankhReactions } from '@/ankh/components/ankhActors';
import { AnkhNotificationRow, AnkhSubjectCard } from '@/ankh/components/AnkhNotificationRow';
import { useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { useAnkhNotifications, type AnkhNotification } from '@/ankh/hooks/useAnkhNotifications';
import { namesPerson } from '@/ankh/lib/bodies';
import { recordCopiedBy } from '@/ankh/lib/copies';
import { nounFor } from '@/ankh/lib/kindNouns';
import { kindIn } from '@/ankh/lib/paths';
import { tryUriOfEvent } from '@/ankh/lib/subject';
import { joinSame, mixByTime, withoutCopies, type MixedItem, type Shown } from '@/lib/mixedTimeline';
import { getNotificationKindNoun, notificationNouns } from '@/lib/notificationNouns';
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

/**
 * Parent kinds (lowercase `k` on a NIP-22 comment) that make the comment a
 * reply in a conversation rather than a comment on some other object.
 */
const REPLY_PARENT_KINDS = new Set(['1', '11', '1111', '1222', '1244']);

/** Notification kinds a flood rule is allowed to judge — see the shared definition. */
const FLOOD_KINDS = NOTIFICATION_FLOOD_KINDS;

/**
 * One rendered row of Nostr's notifications: either a normal group, or a run of
 * flood-flagged groups folded behind a single expandable line.
 */
type NostrRow =
  | { type: 'group'; key: string; group: GroupedNotificationItem }
  | { type: 'flood' | 'unknown'; key: string; groups: GroupedNotificationItem[] };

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
const rowTime = (row: NostrRow): number => (row.type === 'group' ? row.group : row.groups[0]).actors[0].event.created_at * 1000;

/**
 * What a row of reactions or reposts is about, so that both networks' rows about
 * one post of the reader's are found: what was done, and the original's URI.
 */
function aboutNostr(row: NostrRow, me: string | undefined): string | undefined {
  if (row.type !== 'group' || ![7, 6, 16].includes(row.group.kind)) return undefined;
  const { kind, referencedEvent: event } = row.group;
  // Only the reader can say that their post is a copy of something. Reactions to a profile stand alone.
  if (!event || event.pubkey !== me || event.kind === 0) return undefined;
  return `${kind === 7 ? 'reaction' : 'repost'}:${recordCopiedBy(event) ?? tryUriOfEvent(event)}`;
}

const aboutAnkh = ({ type, uri, about }: AnkhNotification): string | undefined => uri && `${type}:${about?.source ?? uri}`;

/** What was written, and what it's a copy of, so that it's shown once. */
function shownBy(i: MixedItem<NostrRow, AnkhNotification>): Shown {
  if (i.protocol === 'ankh') {
    const { type, records: [record] } = i.item;
    return type === 'mention' || type === 'comment' ? { uri: uriOf(record), original: record.source } : {};
  }
  const event = i.item.type === 'group' ? i.item.group.actors[0].event : undefined;
  return event ? { uri: tryUriOfEvent(event), original: recordCopiedBy(event) } : {};
}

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
  // dot and must advance the cursor, or the dot never clears. Both networks'
  // are marked at once, so that there's only one settings event to sign.
  const { me, hasUnread: ankhUnread, markAsRead: markAnkhAsRead } = ankh;
  useEffect(() => {
    if (!hasUnread && !ankhUnread) return;

    const timer = setTimeout(() => {
      const also = markAnkhAsRead();
      if (user) void markAsRead(also);
    }, 1000);

    return () => clearTimeout(timer);
  }, [user, hasUnread, markAsRead, ankhUnread, markAnkhAsRead]);

  // As with Nostr's, what's new stays marked while the page is open.
  const ankhReadBefore = useAtFirst('ankhNotificationsCursor', me, ankh.readUntil);
  const isNewOnAnkh = ({ records }: AnkhNotification) => ankhReadBefore !== null && records[0].published > ankhReadBefore;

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
  const rows = useMemo<NostrRow[]>(() => {
    if (floodedIds.size === 0 && unknownAuthors.size === 0 && untrustedIds.size === 0) {
      return filteredGroups.map((group) => ({ type: 'group', key: group.key, group }));
    }
    const out: NostrRow[] = [];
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

  // Both networks' notifications, newest first. Nostr's don't wait for a page of
  // Ankh's that failed, even while it's tried again.
  const ankhHasMore = ankh.hasNextPage && ankh.failureCount === 0;
  const { fetchNextPage: fetchAnkh, isFetchingNextPage: isFetchingAnkh } = ankh;
  const ankhRows = useMemo(
    () => (activeTab === 'mentions' && me ? ankh.items.filter(({ type, records }) => (type === 'mention' || type === 'comment') && namesPerson(records[0], me)) : ankh.items),
    [ankh.items, activeTab, me],
  );
  const isPending = !!user && (isLoading || !hasFetched);
  const isWaiting = useHeadStart(MAIN_PROTOCOL === 'nostr' ? isPending && groupedItems.length === 0 : ankh.isLoading, user?.pubkey ?? '');
  const mixed = useMemo(() => {
    const { items, next } = mixByTime(
      { items: rows, timeOf: rowTime, keyOf: (row) => row.key, hasMore: !!user && !!hasNextPage },
      { items: ankhRows, timeOf: (n) => n.time, keyOf: (n) => n.key, hasMore: ankhHasMore },
    );
    return {
      items: joinSame(
        withoutCopies(items, shownBy),
        { items: rows, aboutOf: (row) => aboutNostr(row, user?.pubkey) },
        { items: ankhRows, aboutOf: aboutAnkh },
      ),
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
        ) : isWaiting || (mixed.items.length === 0 && (isPending || ankh.isLoading)) ? (
          <div className="divide-y divide-border">
            {Array.from({ length: 4 }).map((_, i) => (
              <NotificationSkeleton key={i} />
            ))}
          </div>
        ) : mixed.items.length > 0 ? (
          <div>
            {mixed.items.map((i) => {
              switch (i.protocol) {
                case 'both':
                  return i.nostr.type === 'group' && <ReactionsNotification key={i.key} nostr={i.nostr.group} ankh={i.ankh} isNew={i.nostr.group.isNew || isNewOnAnkh(i.ankh)} />;
                case 'ankh':
                  return i.item.uri
                    ? <ReactionsNotification key={i.key} ankh={i.item} isNew={isNewOnAnkh(i.item)} />
                    : <AnkhNotificationRow key={i.key} notification={i.item} isNew={isNewOnAnkh(i.item)} />;
                default:
                  return i.item.type === 'group'
                    ? <GroupedNotificationView key={i.key} group={i.item.group} />
                    : <CollapsedFloodNotifications key={i.key} groups={i.item.groups} reason={i.item.type} />;
              }
            })}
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
    case 6:
    case 16:
      return <ReactionsNotification nostr={group} isNew={group.isNew} />;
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
      return <HighlightNotification group={group} />;
    case 7849:
      return <QuizResultNotification group={group} />;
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
// Who did it
// ──────────────────────────────────────

const actorOf = (pubkey: string): NotificationActor => ({
  key: pubkey,
  avatar: <ActorAvatar pubkey={pubkey} />,
  name: <ActorName pubkey={pubkey} />,
});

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
          <AvatarFallback className="bg-primary/20 text-primary text-[10px]"><AvatarInitial name={name} id={pubkey} /></AvatarFallback>
        </Avatar>
      </Link>
    </ProfileHoverCard>
  );
}

function ActorName({ pubkey }: { pubkey: string }) {
  const intl = useIntl();
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const name = profileName(metadata) ?? intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const profileUrl = useProfileUrl(pubkey, metadata);

  if (author.isLoading) return <Skeleton className="inline-block h-4 w-24 align-middle" />;

  return (
    <ProfileHoverCard pubkey={pubkey} asChild>
      <Link to={profileUrl} className="font-bold hover:underline truncate min-w-0">
        {author.data?.event ? (
          <EmojifiedText tags={author.data.event.tags}>{name}</EmojifiedText>
        ) : name}
      </Link>
    </ProfileHoverCard>
  );
}

// ──────────────────────────────────────
// Reactions and reposts, of either network or both
// ──────────────────────────────────────

function nostrReactions({ kind, actors }: GroupedNotificationItem): NotificationReaction[] {
  return actors.map(({ event }) => ({
    ...actorOf(event.pubkey),
    time: event.created_at * 1000,
    icon: kind === 7
      ? <ReactionEmoji content={event.content.trim()} tags={event.tags} pubkey={event.pubkey} className="inline-block h-4 w-4 object-contain" />
      : <RepostIcon className="size-4 text-accent" />,
    to: `/${encodeEventAddress(event)}`,
  }));
}

/** Reactions to a profile, which stand alone and have no post to show. */
const isToProfile = ({ referencedEvent, actors: [{ event }] }: GroupedNotificationItem): boolean =>
  referencedEvent?.kind === 0 || event.tags.some(([name, value]) => name === 'a' && value?.startsWith('0:'));

/**
 * Everyone who reacted to one thing of the reader's, or who reposted it. If it's
 * on both networks, that's people of either, and it's shown as on the one in front.
 */
function ReactionsNotification({ nostr, ankh, isNew }: { nostr?: GroupedNotificationItem; ankh?: AnkhNotification; isNew: boolean }) {
  const front = useFrontProtocol();
  const reactions = [...(nostr ? nostrReactions(nostr) : []), ...(ankh ? ankhReactions(ankh.records) : [])].sort((a, b) => b.time - a.time);
  const [newest] = reactions;
  const shown = nostr && ankh ? front : nostr ? 'nostr' : 'ankh';
  const ankhKind = ankh?.about?.kind ?? kindIn(ankh?.uri);
  const isProfile = nostr ? isToProfile(nostr) : ankhKind === PROFILE_KIND;
  const noun = isProfile ? notificationNouns.profile : nostr ? getNotificationKindNoun(nostr.referencedEvent?.kind) : nounFor(ankhKind);
  const values = { noun: <FormattedMessage {...noun} /> };
  const isReaction = nostr ? nostr.kind === 7 : ankh?.type === 'reaction';

  return (
    <NotificationRow
      isNew={isNew}
      icon={newest.icon}
      actors={reactions}
      action={
        <Link to={newest.to} className="hover:underline">
          {isReaction
            ? reactions.length === 1
              ? <FormattedMessage id="notifications.action.reacted" defaultMessage="reacted to your {noun}" values={values} />
              : <FormattedMessage id="notifications.action.reactedGroup" defaultMessage="reacted to your {noun}" values={values} />
            : reactions.length === 1
              ? <FormattedMessage id="notifications.action.reposted" defaultMessage="reposted your {noun}" values={values} />
              : <FormattedMessage id="notifications.action.repostedGroup" defaultMessage="reposted your {noun}" values={values} />}
        </Link>
      }
    >
      {!isProfile && (shown === 'ankh' && ankh?.uri
        ? <AnkhSubjectCard uri={ankh.uri} />
        : nostr && <ReferencedNoteCard item={nostr.actors[0]} />)}
    </NotificationRow>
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
    <NotificationRow
      isNew={isNew}
      icon={<Zap className="size-4 text-amber-500 fill-amber-500" />}
      actors={[actorOf(senderPubkey)]}
      action={
        <>
          <ActionLink event={event}>{actionText}</ActionLink>
          {item.unverified && <UnverifiedZapLabel own />}
        </>
      }
    >
      {recipientPubkey
        ? <ZapRecipientCard recipientPubkey={recipientPubkey} timestamp={event.created_at} />
        : <ReferencedNoteCard item={item} />}
    </NotificationRow>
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

  const { format: formatMoney } = useFormatMoney();
  const amount = totalSats > 0 ? formatMoney(totalSats) : undefined;
  // Someone may have zapped more than once.
  const senders = [...new Set(group.actors.map((item) => getZapSenderPubkey(item.event)))];

  return (
    <NotificationRow
      isNew={group.isNew}
      icon={<Zap className="size-4 text-amber-500 fill-amber-500" />}
      actors={senders.map(actorOf)}
      action={
        <ActionLink event={group.actors[0].event}>
          {senders.length === 1
            ? amount
              ? <FormattedMessage id="notifications.action.zappedAmount" defaultMessage="zapped you {amount}" values={{ amount }} />
              : <FormattedMessage id="notifications.action.zapped" defaultMessage="zapped you" />
            : amount
              ? <FormattedMessage id="notifications.action.zappedGroupAmount" defaultMessage="zapped you {amount}" values={{ amount }} />
              : <FormattedMessage id="notifications.action.zappedGroup" defaultMessage="zapped you" />}
        </ActionLink>
      }
    >
      <ReferencedNoteCard item={group.actors[0]} />
    </NotificationRow>
  );
}

// ──────────────────────────────────────
// Kind 1 Notification (reply or mention, always standalone)
// ──────────────────────────────────────
function MentionNotification({ item, isNew }: { item: NotificationItem; isNew: boolean }) {
  // A highlight's `e` tag is what it quotes, not a parent.
  const isReply = item.event.kind !== 9802 && isReplyEvent(item.event);

  return (
    <NotificationRow
      isNew={isNew}
      icon={isReply
        ? <MessageCircle className="size-4 text-primary" />
        : <AtSign className="size-4 text-primary" />}
      actors={[actorOf(item.event.pubkey)]}
      action={isReply
        ? <FormattedMessage id="notifications.action.repliedToNote" defaultMessage="replied to your note" />
        : <FormattedMessage id="notifications.action.mentioned" defaultMessage="mentioned you" />}
    >
      <NoteCard event={item.event} className="border-0" />
    </NotificationRow>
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

  return (
    <NotificationRow
      isNew={isNew}
      icon={<MessageCircle className="size-4 text-primary" />}
      actors={[actorOf(item.event.pubkey)]}
      action={<AnswerAction noun={noun} isReply={REPLY_PARENT_KINDS.has(parentKind ?? '')} />}
    >
      <NoteCard event={item.event} className="border-0" />
    </NotificationRow>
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
    <NotificationRow
      isNew={isNew}
      icon={<Mail className="size-4 text-primary" />}
      actors={[actorOf(item.event.pubkey)]}
      action={<FormattedMessage id="notifications.action.sentLetter" defaultMessage="sent you a letter" />}
    >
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
    </NotificationRow>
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

function HighlightNotification({ group }: { group: GroupedNotificationItem }) {
  const { user } = useCurrentUser();
  const [item] = group.actors;
  if (user && isHighlightMention(item.event, user.pubkey)) {
    return <MentionNotification item={item} isNew={group.isNew} />;
  }
  // Grouping is keyed by (highlight event id), so in practice every group
  // here contains one actor — several are handled just in case the grouping
  // policy changes.
  const values = { noun: <FormattedMessage {...getNotificationKindNoun(group.referencedEvent?.kind)} /> };
  return (
    <NotificationRow
      isNew={group.isNew}
      icon={<Quote className="size-4 text-primary" />}
      actors={group.actors.map(({ event }) => actorOf(event.pubkey))}
      action={group.actors.length === 1
        ? <FormattedMessage id="notifications.action.highlighted" defaultMessage="highlighted your {noun}" values={values} />
        : <FormattedMessage id="notifications.action.highlightedGroup" defaultMessage="highlighted your {noun}" values={values} />}
    >
      <HighlightExcerpt event={item.event} />
      <ReferencedNoteCard item={item} />
    </NotificationRow>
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

function QuizResultNotification({ group }: { group: GroupedNotificationItem }) {
  const [item] = group.actors;
  const solo = group.actors.length === 1;
  return (
    <NotificationRow
      isNew={group.isNew}
      icon={<ClipboardCheck className="size-4 text-primary" />}
      actors={group.actors.map(({ event }) => actorOf(event.pubkey))}
      action={solo
        ? (
          <ActionLink event={item.event}>
            <FormattedMessage id="notifications.action.tookQuiz" defaultMessage="took your quiz" />
          </ActionLink>
        )
        : <FormattedMessage id="notifications.action.tookQuizGroup" defaultMessage="took your quiz" />}
    >
      {solo && <QuizResultOutcomeLine event={item.event} />}
      <ReferencedNoteCard item={item} />
    </NotificationRow>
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
    <NotificationRow
      isNew={isNew}
      icon={<Award className="size-4 text-primary" />}
      actors={[actorOf(item.event.pubkey)]}
      action={<FormattedMessage id="notifications.action.awardedBadge" defaultMessage="awarded you a badge" />}
    >
      {definitionEvent && (
        <Link to={badgeNaddr ? `/${badgeNaddr}` : '#'} className="block">
          <BadgeContent event={definitionEvent} />
        </Link>
      )}
      <div className="flex justify-center pb-4 pt-1">
        <AcceptBadgeButton awardEvent={item.event} prominent />
      </div>
    </NotificationRow>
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
    <NotificationRow
      isNew={group.isNew}
      icon={<Award className="size-4 text-primary" />}
      actors={group.actors.map(({ event }) => actorOf(event.pubkey))}
      action={<FormattedMessage id="notifications.action.awardedBadges" defaultMessage="awarded you badges" />}
    >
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
    </NotificationRow>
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
