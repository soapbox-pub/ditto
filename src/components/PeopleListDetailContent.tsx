/**
 * PeopleListDetailContent
 *
 * Unified full-page detail view for all "people list" event kinds:
 *   - Kind 3     (NIP-02 follow list)
 *   - Kind 30000 (NIP-51 follow set)
 *   - Kind 39089 (follow pack / starter pack)
 *   - Kind 15683 (Love List — see NIP.md)
 *
 * Renders a hero image, author row, title + description, action row (Follow All,
 * Save, Share, Add-to-sidebar, etc.), and tabs for Feed and Members. Love lists
 * swap the hero/title block for the love-letter card.
 *
 * Owner-mode features (edit details, add/remove members) are enabled
 * automatically when the current user owns a kind 30000 follow set or a
 * kind 39089 follow pack.
 */
import { profileName } from '@/lib/getDisplayName';
import { useEffect, useMemo, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useInView } from '@/hooks/useInView';
import {
  Users,
  Loader2,
  Copy,
  ChevronDown,
  Pencil,
  X,
  MessageCircle,
  Pin,
  PinOff,
} from 'lucide-react';
import * as nip19 from '@/lib/nip19';
import { FormattedMessage, useIntl } from 'react-intl';
import type { NostrEvent, NostrFilter, NostrMetadata } from '@nostrify/nostrify';

import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import type { ProfileImeta } from '@/lib/profileImeta';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { NoteCard } from '@/components/NoteCard';
import { TabButton } from '@/components/TabButton';
import { SubHeaderBar } from '@/components/SubHeaderBar';
import { VerifiedNip05Text } from '@/components/Nip05Badge';
import { EditMembersDialog } from '@/components/EditMembersDialog';
import { EditPeopleListDialog } from '@/components/EditPeopleListDialog';
import { ComposeBox } from '@/components/ComposeBox';
import { useWithAnkhReplies } from '@/ankh/hooks/useAnkhThread';
import type { FlatReply } from '@/lib/replyTree';
import { FlatThreadedReplyList } from '@/components/ThreadedReplyList';
import { ARC_OVERHANG_PX } from '@/components/ArcBackground';
import { PostActionBar } from '@/components/PostActionBar';
import { NoteMoreMenu } from '@/components/NoteMoreMenu';
import { FollowAllSplitButton } from '@/components/FollowAllSplitButton';
import { LoveListContent } from '@/components/LoveListContent';
import { Top8Content } from '@/components/Top8Content';

import { useToast } from '@/hooks/useToast';
import { useAuthor } from '@/hooks/useAuthor';
import { useAuthors } from '@/hooks/useAuthors';
import { useComments } from '@/hooks/useComments';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useFollowList, useFollowActions } from '@/hooks/useFollowActions';
import { LOVE_LIST_KIND, loveListPubkeys } from '@/hooks/useLoveList';
import { TOP8_KIND, top8Pubkeys } from '@/hooks/useTop8';
import { useTabFeed } from '@/hooks/useProfileFeed';
import { useMuteFilter } from '@/hooks/useMuteFilter';
import { useUserLists } from '@/hooks/useUserLists';
import { useFollowPacks, useFollowPackActions } from '@/hooks/useFollowPacks';
import { usePinnedList } from '@/hooks/usePinnedList';

import { feedItemKey, shouldHideFeedEvent } from '@/lib/feedUtils';
import { isReplyEvent } from '@/lib/nostrEvents';
import { formatPeopleListTitle, getDisplayPubkeys, parsePeopleList } from '@/lib/packUtils';
import { sanitizeUrl } from '@/lib/sanitizeUrl';

type Tab = 'feed' | 'members' | 'comments';

// ─── Feed Tab ─────────────────────────────────────────────────────────────────

/**
 * Paginated feed of posts from a list of member pubkeys.
 *
 * Uses `useTabFeed` (TanStack Query-backed infinite scroll) plus an
 * IntersectionObserver sentinel for infinite scroll. Filters kind 1 posts
 * (excluding replies) and kinds 6/16 reposts from the given authors.
 *
 * @param tabKey - A stable cache namespace, typically the list's naddr.
 */
export function PeopleListFeedTab({ pubkeys, tabKey }: { pubkeys: string[]; tabKey: string }) {
  const { isMuted } = useMuteFilter();
  const { ref: sentinelRef, inView } = useInView({ threshold: 0, rootMargin: '400px' });

  // Build the TabFeed filter. Scope to kind 1 posts + kind 6/16 reposts so the
  // feed behaves like a normal timeline of people's posts (not their follow
  // sets, emoji packs, etc.). Replies are filtered out below in the render
  // step since the relay doesn't expose a "no-replies" filter.
  const filter = useMemo<NostrFilter | null>(
    () => (pubkeys.length > 0 ? { kinds: [1, 6, 16], authors: pubkeys } : null),
    [pubkeys],
  );

  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useTabFeed(filter, `people-list-${tabKey}`, pubkeys.length > 0);

  // Fetch next page when the sentinel scrolls into view.
  useEffect(() => {
    if (inView && hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [inView, hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Flatten pages, dedupe, and apply mute / content-warning / reply filters.
  const feedItems = useMemo(() => {
    if (!data?.pages) return [];
    const seen = new Set<string>();
    return data.pages
      .flatMap((page) => page.items)
      .filter((item) => {
        const key = item.repostedBy ? `repost-${item.repostedBy}-${item.event.id}` : item.event.id;
        if (seen.has(key)) return false;
        seen.add(key);
        if (shouldHideFeedEvent(item.event)) return false;
        if (isMuted(item.event)) return false;
        // Hide replies — this tab should show top-level posts only (reposts of
        // replies are fine, so only check original kind 1 events, not reposts).
        if (item.event.kind === 1 && !item.repostedBy && isReplyEvent(item.event)) {
          return false;
        }
        return true;
      });
  }, [data?.pages, isMuted]);

  if (pubkeys.length === 0) {
    return (
      <div className="py-16 text-center text-muted-foreground">
        <Users className="size-8 mx-auto mb-2 opacity-50" />
        <p className="text-sm">
          <FormattedMessage id="peopleList.noMembers" defaultMessage="No members in this list yet." />
        </p>
      </div>
    );
  }

  if (isLoading && feedItems.length === 0) {
    return (
      <div className="divide-y divide-border-subtle">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="px-4 py-3">
            <div className="flex gap-3">
              <Skeleton className="size-11 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (feedItems.length === 0) {
    return (
      <div className="py-16 text-center text-muted-foreground text-sm">
        <FormattedMessage id="peopleList.feedEmpty" defaultMessage="No posts from list members yet." />
      </div>
    );
  }

  return (
    <div>
      {feedItems.map((item) => (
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
      {hasNextPage && (
        <div ref={sentinelRef} className="flex justify-center py-6">
          {isFetchingNextPage && <Loader2 className="size-5 animate-spin text-muted-foreground" />}
        </div>
      )}
    </div>
  );
}

// ─── Members Tab ──────────────────────────────────────────────────────────────

interface MembersTabProps {
  pubkeys: string[];
  membersMap: Map<string, { metadata?: NostrMetadata; imeta?: ProfileImeta }> | undefined;
  membersLoading: boolean;
  followedPubkeys: Set<string>;
  currentUserPubkey: string | undefined;
  /** When true, show per-member "Remove" buttons. Enabled for owners of kind 30000 sets and 39089 packs. */
  canRemove: boolean;
  /** The list's d-tag — required when canRemove is true. */
  listId?: string;
  /** The list's kind (30000 or 39089) — determines which remove mutation is used. */
  listKind?: number;
}

export function PeopleListMembersTab({
  pubkeys,
  membersMap,
  membersLoading,
  followedPubkeys,
  currentUserPubkey,
  canRemove,
  listId,
  listKind,
}: MembersTabProps) {
  if (membersLoading) {
    return (
      <div className="py-1">
        {Array.from({ length: Math.min(pubkeys.length, 8) }).map((_, i) => (
          <MemberCardSkeleton key={i} />
        ))}
      </div>
    );
  }

  return (
    // No lines between people: each row is a pill on hover, like the menus.
    <div className="py-1">
      {pubkeys.map((pk) => {
        const member = membersMap?.get(pk);
        const isFollowed = followedPubkeys.has(pk);
        return (
          <MemberCard
            key={pk}
            pubkey={pk}
            metadata={member?.metadata}
            imeta={member?.imeta}
            isFollowed={isFollowed}
            isSelf={pk === currentUserPubkey}
            canRemove={canRemove}
            listId={listId}
            listKind={listKind}
          />
        );
      })}
    </div>
  );
}

// ─── Comments Tab ─────────────────────────────────────────────────────────────

function PeopleListCommentsTab({
  event,
  orderedReplies,
  commentsLoading,
}: {
  event: NostrEvent;
  orderedReplies: FlatReply[];
  commentsLoading: boolean;
}) {
  return (
    <div>
      <ComposeBox compact replyTo={event} />
      {commentsLoading ? (
        <CommentsSkeleton />
      ) : orderedReplies.length > 0 ? (
        <FlatThreadedReplyList replies={orderedReplies} />
      ) : (
        <div className="py-16 flex flex-col items-center gap-3 text-center px-8">
          <MessageCircle className="size-8 text-muted-foreground/30" />
          <p className="text-sm text-muted-foreground">
            <FormattedMessage id="peopleList.commentsEmpty" defaultMessage="No comments yet. Be the first to comment." />
          </p>
        </div>
      )}
    </div>
  );
}

function CommentsSkeleton() {
  return (
    <div className="divide-y divide-border-subtle">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="px-4 py-3">
          <div className="flex gap-3">
            <Skeleton className="size-10 rounded-full shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-3/4" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Main Detail Component ────────────────────────────────────────────────────

export function PeopleListDetailContent({ event }: { event: NostrEvent }) {
  const intl = useIntl();
  const { toast } = useToast();
  const { user } = useCurrentUser();
  const { data: followList } = useFollowList();
  const { lists: ownLists, createList } = useUserLists();
  const { data: ownPacks = [] } = useFollowPacks();

  const isOwnList = user && event.pubkey === user.pubkey;
  const isFollowList = event.kind === 3;
  const isFollowSet = event.kind === 30000;
  const isFollowPack = event.kind === 39089;
  const isLoveList = event.kind === LOVE_LIST_KIND;
  const isTop8 = event.kind === TOP8_KIND;
  const dTag = useMemo(
    () => event.tags.find(([n]) => n === 'd')?.[1] ?? '',
    [event.tags],
  );

  // Author
  const author = useAuthor(event.pubkey);
  const authorMetadata = author.data?.metadata;
  const authorAvatarShape = getAvatarShape(authorMetadata);
  const authorName = authorMetadata?.name || authorMetadata?.display_name || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const authorNpub = useMemo(() => nip19.npubEncode(event.pubkey), [event.pubkey]);

  // Parsed list (kind 3 uses author metadata as fallback; kind 15683 love
  // lists and kind 18678 Top 8s carry no title/description/image, so
  // synthesize from the author)
  const { title, description, image, pubkeys } = useMemo(() => {
    if (isLoveList) {
      return {
        title: authorName
          ? intl.formatMessage({ id: 'peopleList.loveListTitle', defaultMessage: "{name}'s loved" }, { name: authorName })
          : intl.formatMessage({ id: 'peopleList.loveListFallback', defaultMessage: 'Love list' }),
        description: '',
        image: undefined,
        pubkeys: loveListPubkeys(event),
      };
    }
    if (isTop8) {
      return {
        title: authorName
          ? intl.formatMessage({ id: 'peopleList.top8Title', defaultMessage: "{name}'s Top 8" }, { name: authorName })
          : intl.formatMessage({ id: 'peopleList.top8Fallback', defaultMessage: 'Top 8' }),
        description: '',
        image: undefined,
        pubkeys: top8Pubkeys(event),
      };
    }
    const parsed = parsePeopleList(event, {
      authorMetadata,
      authorDisplayName: authorName,
    });
    return { ...parsed, title: formatPeopleListTitle(intl, parsed) };
  }, [event, isLoveList, isTop8, authorMetadata, authorName, intl]);
  // Reversed for kind 3 follow lists so newest follows show first; identity
  // for curated kinds. Used only for display — mutations and filters continue
  // to use the original `pubkeys` array.
  const displayPubkeys = useMemo(() => getDisplayPubkeys(event, pubkeys), [event, pubkeys]);
  const safeImage = useMemo(() => sanitizeUrl(image), [image]);

  // Batch-fetch all member profiles
  const { data: membersMap, isLoading: membersLoading } = useAuthors(pubkeys);

  // Comments (NIP-22 kind 1111, indexed by #A for replaceable / addressable roots)
  const { isMuted } = useMuteFilter();
  const { data: commentsData, isLoading: commentsLoading } = useComments(event, 500);
  const nostrReplies = useMemo(() => {
    const topLevel = commentsData?.topLevelComments ?? [];
    const filtered = topLevel.filter((r) => !isMuted(r));
    return [...filtered]
      .sort((a, b) => b.created_at - a.created_at)
      .map((reply) => {
        const directReplies = commentsData?.getDirectReplies(reply.id) ?? [];
        return {
          reply,
          firstSubReply: directReplies[0] as NostrEvent | undefined,
        };
      });
  }, [commentsData, isMuted]);
  const orderedReplies = useWithAnkhReplies(event, nostrReplies, { newestFirst: true });

  // Follow state
  const followedPubkeys = useMemo(
    () => new Set(followList?.pubkeys ?? []),
    [followList],
  );
  const newPubkeys = useMemo(
    () => pubkeys.filter((pk) => !followedPubkeys.has(pk)),
    [pubkeys, followedPubkeys],
  );

  const [activeTab, setActiveTab] = useState<Tab>('feed');
  const [cloning, setCloning] = useState(false);
  const [editMembersOpen, setEditMembersOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  // Owner mode (edit details, add/remove members) is available for kind 30000
  // follow sets and kind 39089 follow packs the current user owns. The
  // own-lists/own-packs membership check filters out reserved d-tags and
  // deletion husks that the owner hooks already exclude.
  const ownerCanEdit = !!(isOwnList && (
    (isFollowSet && ownLists.some((l) => l.id === dTag)) ||
    (isFollowPack && ownPacks.some((p) => p.id === dTag))
  ));

  // Stable cache-key for the feed tab — the naddr uniquely identifies this list.
  const shareNip19 = useMemo(() => {
    if (isFollowList || isLoveList || isTop8) {
      // Kinds 3, 15683, and 18678 are replaceable, no d-tag
      return nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: '' });
    }
    return nip19.naddrEncode({
      kind: event.kind,
      pubkey: event.pubkey,
      identifier: dTag,
    });
  }, [event, dTag, isFollowList, isLoveList, isTop8]);

  // ── Clone (save a copy of this list as my own kind 30000) ─────────────────
  const handleClone = useCallback(async () => {
    if (!user || cloning) return;
    setCloning(true);
    try {
      await createList.mutateAsync({
        title,
        description: description || undefined,
        pubkeys,
      });
      toast({ title: intl.formatMessage({ id: 'peopleList.cloned', defaultMessage: 'Saved "{title}" to your lists' }, { title }) });
    } catch {
      toast({ title: intl.formatMessage({ id: 'peopleList.cloneFailed', defaultMessage: 'Failed to save list' }), variant: 'destructive' });
    } finally {
      setCloning(false);
    }
  }, [user, cloning, createList, title, description, pubkeys, toast, intl]);

  // ── Pin to home (a home feed tab that follows this list) ──────────────────
  const canPin = !!user && (isFollowSet || isFollowPack);
  const { isPinned, isPending: pinning, togglePin: handleTogglePin } = usePinnedList(event.kind, event.pubkey, dTag, title);

  // When the user is viewing their own kind 3 / love list / Top 8, Follow All makes no sense.
  const showFollowAllButton = !(isOwnList && (isFollowList || isLoveList || isTop8));

  return (
    <>
      {/* Love lists lead with the love-letter card instead of a hero image */}
      {isLoveList && (
        <div className="px-4 pt-2">
          <LoveListContent event={event} />
        </div>
      )}

      {/* Top 8s lead with the ranked grid — the ranking is the content */}
      {isTop8 && (
        <div className="px-4 pt-2">
          <Top8Content event={event} />
        </div>
      )}

      {/* Hero image */}
      {safeImage && (
        <div className="mx-4 mt-2 overflow-hidden rounded-2xl border border-border-subtle bg-muted">
          <img
            src={safeImage}
            alt={title}
            className="w-full h-auto max-h-[300px] object-cover"
            loading="lazy"
            onError={(e) => {
              (e.currentTarget.parentElement as HTMLElement).style.display = 'none';
            }}
            decoding="async"
          />
        </div>
      )}

      <div className="px-4 pt-4 pb-3">
        {/* Author row */}
        <div className="flex items-center gap-3">
          <Link to={`/${authorNpub}`}>
            <Avatar shape={authorAvatarShape} className="size-11">
              <AvatarImage src={authorMetadata?.picture} imeta={author.data?.imeta?.picture} alt={authorName} />
              <AvatarFallback className="bg-primary/20 text-primary text-sm">
                <AvatarInitial name={authorName} id={event.pubkey} />
              </AvatarFallback>
            </Avatar>
          </Link>

          <div className="flex-1 min-w-0">
            <Link
              to={`/${authorNpub}`}
              className="font-bold text-[15px] hover:underline block truncate"
            >
              {authorName}
            </Link>
            {authorMetadata?.nip05 && (
              <VerifiedNip05Text
                nip05={authorMetadata.nip05}
                pubkey={event.pubkey}
                className="text-sm text-muted-foreground truncate block"
              />
            )}
          </div>
        </div>

        {/* Title — love lists and Top 8s skip it (the card above carries the heading) */}
        {!isLoveList && !isTop8 && <h2 className="text-xl font-bold mt-4 leading-snug">{title}</h2>}

        {/* Description */}
        {description && (
          <p className="text-[15px] text-muted-foreground leading-relaxed mt-2 whitespace-pre-wrap">
            {description}
          </p>
        )}

        {/* "N new for you" hint */}
        {newPubkeys.length > 0 && user && !isOwnList && (
          <div className="mt-4 text-sm text-green-600 dark:text-green-400">
            <FormattedMessage id="peopleList.newForYou" defaultMessage="{count} new for you" values={{ count: newPubkeys.length }} />
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-2 mt-3">
          {showFollowAllButton && (
            <FollowAllSplitButton
              pubkeys={pubkeys}
              followedPubkeys={followedPubkeys}
              listNoun={
                isLoveList
                  ? intl.formatMessage({ id: 'peopleList.listNoun.loveList', defaultMessage: "this person's love list" })
                  : isTop8
                    ? intl.formatMessage({ id: 'peopleList.listNoun.top8', defaultMessage: "this person's Top 8" })
                    : isFollowList
                      ? intl.formatMessage({ id: 'peopleList.listNoun.followList', defaultMessage: "this person's follow list" })
                      : intl.formatMessage({ id: 'peopleList.listNoun.list', defaultMessage: 'this list' })
              }
              includeAuthorPubkey={isFollowList ? event.pubkey : undefined}
              className="flex-1"
            />
          )}

          {/* Top 8 owners edit theirs on the dedicated /top-8 page, which is
              where the drag-to-rank UI lives. */}
          {isOwnList && isTop8 && (
            <Button asChild variant="outline" className={showFollowAllButton ? undefined : 'flex-1'}>
              <Link to="/top-8">
                <Pencil className="size-4" />
                <FormattedMessage id="peopleList.editTop8" defaultMessage="Edit your Top 8" />
              </Link>
            </Button>
          )}

          {/* Edit — owners of follow sets and follow packs can edit details and members directly */}
          {ownerCanEdit && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  className={showFollowAllButton ? undefined : 'flex-1'}
                  title={isFollowPack
                    ? intl.formatMessage({ id: 'peopleList.editPackTitle', defaultMessage: 'Edit this pack' })
                    : intl.formatMessage({ id: 'peopleList.editListTitle', defaultMessage: 'Edit this list' })}
                >
                  <Pencil className="size-4" />
                  <FormattedMessage id="peopleList.edit" defaultMessage="Edit" />
                  <ChevronDown className="size-3.5 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {/*
                  Defer opening the dialog until the dropdown has fully closed.
                  Radix locks `pointer-events: none` on <body> while a menu is
                  open and only restores it on close; opening a Dialog
                  synchronously in onSelect races that cleanup and leaves the
                  lock stuck, which disables all clicks on the page.
                */}
                <DropdownMenuItem
                  className="gap-2"
                  onSelect={() => setTimeout(() => setEditOpen(true), 0)}
                >
                  <Pencil className="size-4" />
                  <FormattedMessage id="peopleList.editDetails" defaultMessage="Edit details" />
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="gap-2"
                  onSelect={() => setTimeout(() => setEditMembersOpen(true), 0)}
                >
                  <Users className="size-4" />
                  <FormattedMessage id="peopleList.editMembers" defaultMessage="Edit members" />
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {/* Save (clone) — available to logged-in viewers who don't own the list, not for kind 3 / love lists (those are personal lists, you don't clone them) */}
          {user && !isOwnList && !isFollowList && !isLoveList && !isTop8 && (
            <Button
              variant="outline"
              className={showFollowAllButton ? undefined : 'flex-1'}
              onClick={handleClone}
              disabled={cloning}
              title={intl.formatMessage({ id: 'peopleList.saveCopyTitle', defaultMessage: 'Save a copy to your lists' })}
            >
              {cloning ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Copy className="size-4" />
              )}
              <FormattedMessage id="common.save" defaultMessage="Save" />
            </Button>
          )}

          {canPin && (
            <Button
              variant="outline"
              className={showFollowAllButton ? undefined : 'flex-1'}
              onClick={handleTogglePin}
              disabled={pinning}
              aria-pressed={isPinned}
              title={isPinned
                ? intl.formatMessage({ id: 'peopleList.unpinTitle', defaultMessage: 'Remove this list from your home feed tabs' })
                : intl.formatMessage({ id: 'peopleList.pinTitle', defaultMessage: 'Add this list as a tab on your home feed' })}
            >
              {pinning ? (
                <Loader2 className="size-4 animate-spin" />
              ) : isPinned ? (
                <PinOff className="size-4" />
              ) : (
                <Pin className="size-4" />
              )}
              {isPinned
                ? <FormattedMessage id="peopleList.unpin" defaultMessage="Unpin" />
                : <FormattedMessage id="peopleList.pin" defaultMessage="Pin" />}
            </Button>
          )}
        </div>
      </div>

      {/* Interaction bar — reply / repost / react / zap / share / more */}
      <PostActionBar
        event={event}
        replyLabel={intl.formatMessage({ id: 'peopleList.tabs.comments', defaultMessage: 'Comments' })}
        onReply={() => setActiveTab('comments')}
        onMore={() => setMoreMenuOpen(true)}
        className="px-4"
      />

      {/* Tab bar */}
      <SubHeaderBar pinned>
        <TabButton label={intl.formatMessage({ id: 'peopleList.tabs.feed', defaultMessage: 'Feed' })} active={activeTab === 'feed'} onClick={() => setActiveTab('feed')} />
        <TabButton
          label={intl.formatMessage({ id: 'peopleList.tabs.members', defaultMessage: 'Members' })}
          active={activeTab === 'members'}
          onClick={() => setActiveTab('members')}
        >
          <span className="flex items-center justify-center gap-1.5">
            <FormattedMessage id="peopleList.tabs.members" defaultMessage="Members" />
            <span className="text-xs text-muted-foreground">({pubkeys.length})</span>
          </span>
        </TabButton>
        <TabButton
          label={intl.formatMessage({ id: 'peopleList.tabs.comments', defaultMessage: 'Comments' })}
          active={activeTab === 'comments'}
          onClick={() => setActiveTab('comments')}
        />
      </SubHeaderBar>

      {/* Spacer below the pinned tabs (matches ProfilePage / BadgeDetailContent). */}
      <div style={{ height: ARC_OVERHANG_PX }} />

      {/* Tab content */}
      {activeTab === 'feed' ? (
        <PeopleListFeedTab pubkeys={pubkeys} tabKey={shareNip19} />
      ) : activeTab === 'members' ? (
        <PeopleListMembersTab
          pubkeys={displayPubkeys}
          membersMap={membersMap}
          membersLoading={membersLoading}
          followedPubkeys={followedPubkeys}
          currentUserPubkey={user?.pubkey}
          canRemove={ownerCanEdit}
          listId={dTag}
          listKind={event.kind}
        />
      ) : (
        <PeopleListCommentsTab
          event={event}
          orderedReplies={orderedReplies}
          commentsLoading={commentsLoading}
        />
      )}

      {ownerCanEdit && (
        <>
          <EditMembersDialog
            open={editMembersOpen}
            onOpenChange={setEditMembersOpen}
            listId={dTag}
            listKind={event.kind}
            listPubkeys={pubkeys}
          />
          <EditPeopleListDialog
            event={event}
            open={editOpen}
            onOpenChange={setEditOpen}
          />
        </>
      )}

      <NoteMoreMenu
        event={event}
        open={moreMenuOpen}
        onOpenChange={setMoreMenuOpen}
      />
    </>
  );
}

// ─── Member Card ──────────────────────────────────────────────────────────────

interface MemberCardProps {
  pubkey: string;
  metadata?: NostrMetadata;
  imeta?: ProfileImeta;
  isFollowed: boolean;
  isSelf: boolean;
  /** When true, renders a "remove" button that removes the member from the list/pack. */
  canRemove?: boolean;
  /** The list's d-tag — required when canRemove is true. */
  listId?: string;
  /** The list's kind (30000 or 39089) — determines which remove mutation is used. */
  listKind?: number;
}

export function MemberCard({
  pubkey,
  metadata,
  imeta,
  isFollowed,
  isSelf,
  canRemove,
  listId,
  listKind,
}: MemberCardProps) {
  const intl = useIntl();
  const navigate = useNavigate();
  const npub = useMemo(() => nip19.npubEncode(pubkey), [pubkey]);
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const about = metadata?.about;
  const avatarShape = getAvatarShape(metadata);
  const { follow, unfollow, isPending } = useFollowActions();
  const { removeFromList } = useUserLists();
  const { removeFromPack } = useFollowPackActions();
  const { toast } = useToast();
  const [removing, setRemoving] = useState(false);

  const handleFollowToggle = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (isFollowed) {
        await unfollow(pubkey);
      } else {
        await follow(pubkey);
      }
    },
    [isFollowed, pubkey, follow, unfollow],
  );

  const handleRemove = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!listId) return;
      setRemoving(true);
      try {
        if (listKind === 39089) {
          await removeFromPack.mutateAsync({ packId: listId, pubkey });
          toast({ title: intl.formatMessage({ id: 'peopleList.removedFromPack', defaultMessage: 'Removed from pack' }) });
        } else {
          await removeFromList.mutateAsync({ listId, pubkey });
          toast({ title: intl.formatMessage({ id: 'peopleList.removedFromList', defaultMessage: 'Removed from list' }) });
        }
      } catch {
        toast({ title: intl.formatMessage({ id: 'peopleList.removeFailed', defaultMessage: 'Failed to remove' }), variant: 'destructive' });
      } finally {
        setRemoving(false);
      }
    },
    [listId, listKind, pubkey, removeFromList, removeFromPack, toast, intl],
  );

  return (
    <div
      className="mx-2 flex items-center gap-3 rounded-full px-2 py-2 hover:bg-secondary/60 transition-colors cursor-pointer group"
      onClick={() => navigate(`/${npub}`)}
    >
      <Link to={`/${npub}`} className="shrink-0" onClick={(e) => e.stopPropagation()}>
        <Avatar shape={avatarShape} className="size-11">
          <AvatarImage src={metadata?.picture} imeta={imeta?.picture} alt={displayName} />
          <AvatarFallback className="bg-primary/20 text-primary text-sm">
            <AvatarInitial name={displayName} id={pubkey} />
          </AvatarFallback>
        </Avatar>
      </Link>

      <div className="flex-1 min-w-0">
        <Link
          to={`/${npub}`}
          className="font-bold text-[15px] hover:underline block truncate"
          onClick={(e) => e.stopPropagation()}
        >
          {displayName}
        </Link>
        {about && (
          <p className="text-sm text-muted-foreground line-clamp-1">
            {about}
          </p>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {!isSelf && (
          <Button
            variant={isFollowed ? 'outline' : 'default'}
            size="sm"
            className="shrink-0"
            onClick={handleFollowToggle}
            disabled={isPending}
          >
            {isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : isFollowed ? (
              <FormattedMessage id="peopleList.member.following" defaultMessage="Following" />
            ) : (
              <FormattedMessage id="peopleList.member.follow" defaultMessage="Follow" />
            )}
          </Button>
        )}

        {canRemove && listId && (
          <button
            onClick={handleRemove}
            disabled={removing}
            className="opacity-0 group-hover:opacity-100 p-1.5 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 disabled:opacity-40 transition-all"
            aria-label={intl.formatMessage({ id: 'peopleList.removeFromList', defaultMessage: 'Remove from list' })}
          >
            {removing
              ? <Loader2 className="size-4 animate-spin" />
              : <X className="size-4" />}
          </button>
        )}
      </div>
    </div>
  );
}

export function MemberCardSkeleton() {
  return (
    <div className="mx-2 flex items-center gap-3 px-2 py-2">
      <Skeleton className="size-11 rounded-full shrink-0" />
      <div className="flex-1 min-w-0 space-y-1.5">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3 w-48" />
      </div>
      <Skeleton className="h-9 w-20 rounded-full" />
    </div>
  );
}
