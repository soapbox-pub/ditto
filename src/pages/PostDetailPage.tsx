import type { NostrEvent } from "@nostrify/nostrify";
import { ZapReceiptGate, UnverifiedZapNotice, UnverifiedZapMark } from "@/components/ZapReceiptGate";
import { useNostr } from "@nostrify/react";
import { useQueryClient } from "@tanstack/react-query";
import { useSeoMeta } from "@/hooks/useSeoMeta";
import {
  AlertCircle,
  ArrowLeft,
  Bird,
  Check,
  ChevronRight,
  Copy,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Radio,
  Package,
  RefreshCw,
  Rocket,
  Share2,
  Star,
  Stars,
  Trash2,
  Zap,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";
import { useGoBack } from "@/hooks/useGoBack";
import { holdChromeUntilUserScroll } from "@/hooks/useScrollDirection";
import { useAfterPushSlide } from "@/hooks/useAfterPushSlide";
import { useArrivedByScrollRestore } from "@/hooks/useIsScrollRestore";
/** Lazy-loaded markdown-heavy components — keeps react-markdown + unified pipeline out of the detail page bundle. */
const ArticleContent = lazy(() => import("@/components/ArticleContent").then(m => ({ default: m.ArticleContent })));
const ClassifiedListingContent = lazy(() => import("@/components/ClassifiedListingContent").then(m => ({ default: m.ClassifiedListingContent })));
import { BadgeAwardCard } from "@/components/BadgeAwardCard";
import { BadgeDetailContent } from "@/components/BadgeDetailContent";
import { CalendarEventDetailPage } from "@/components/CalendarEventDetailPage";

import {
  ColorMomentContent,
  ColorMomentEyeButton,
} from "@/components/ColorMomentContent";
import {
  EmojifiedText,
  ReactionEmoji,
  RenderResolvedEmoji,
} from "@/components/CustomEmoji";
import { EmojiSourceFooter } from "@/components/EmojiSourceFooter";
import { resolveReactionEmoji } from "@/lib/customEmoji";
const BlobbiStateCard = lazy(() => import("@/components/BlobbiStateCard").then(m => ({ default: m.BlobbiStateCard })));
const BlobbiSocialActions = lazy(() => import("@/components/BlobbiSocialActions").then(m => ({ default: m.BlobbiSocialActions })));
import { parseBlobbiEvent } from "@blobbi-kit/core/blobbi";
import { useInteractionReaction, INVENTORY_TO_REACTION } from '@/blobbi/ui/hooks/useInteractionReaction';
import type { InventoryAction } from '@/blobbi/actions/lib/blobbi-action-utils';
const CustomNipCard = lazy(() => import("@/components/CustomNipCard").then(m => ({ default: m.CustomNipCard })));
import { FileMetadataContent } from "@/components/FileMetadataContent";
import { HighlightContent } from "@/components/HighlightContent";
import { TarotReadingCard } from "@/components/tarot/TarotReadingCard";
import { TAROT_READING_KIND } from "@/lib/tarot/cards";
import { WebBookmarkContent } from "@/components/WebBookmarkContent";
import { StatusContent } from "@/components/StatusContent";
import { InteractiveRoomContent } from "@/components/InteractiveRoomContent";
import { QuizContent } from "@/components/quiz/QuizContent";
import { QuizResultContent } from "@/components/quiz/QuizResultContent";
import { QUIZ_KIND, QUIZ_RESULT_KIND } from "@/lib/quiz";
import { AttestationContent } from "@/components/AttestationContent";
import { ReportContent } from "@/components/ReportContent";
import { REPORT_KIND } from "@/lib/report";
import { ATTESTATION_KIND } from "@/lib/attestation";
import { CLASSIFIED_LISTING_KIND } from "@/lib/classifiedListing";
import { EXTERNAL_IDENTITIES_KIND } from "@/lib/externalIdentities";
import { TORRENT_COMMENT_KIND, TORRENT_KIND } from "@/lib/torrent";
import { PUBLICATION_KINDS, MAGAZINE_KIND, MAGAZINE_ISSUE_KIND, EBOOK_KIND } from "@/lib/publications";import { CampaignContent } from "@/components/CampaignContent";
import { PeopleListContent } from "@/components/PeopleListContent";
import { RelayListContent } from "@/components/RelayListContent";
import { ExternalIdentitiesContent } from "@/components/ExternalIdentitiesContent";
import { TorrentContent } from "@/components/TorrentContent";
import { PeopleListDetailContent } from "@/components/PeopleListDetailContent";
import { FoundLogContent } from "@/components/FoundLogContent";
import { GeocacheContent } from "@/components/GeocacheContent";
import { BirdDetectionContent } from "@/components/BirdDetectionContent";
import { BirdexContent } from "@/components/BirdexContent";
import { ConstellationContent } from "@/components/ConstellationContent";
import { GitRepoCard } from "@/components/GitRepoCard";
import { ArmadaInviteEmbed } from "@/components/ArmadaInviteEmbed";
import { INVITE_BUNDLE_KIND, type ArmadaInvite } from "@/lib/armadaInvite";
import * as nip19 from "@/lib/nip19";
const GitStatusCard = lazy(() => import("@/components/GitStatusCard").then(m => ({ default: m.GitStatusCard })));
const IssueCard = lazy(() => import("@/components/IssueCard").then(m => ({ default: m.IssueCard })));
import { PrUpdateCard } from "@/components/PrUpdateCard";
import { RepoStateCard } from "@/components/RepoStateCard";
import { PhotoPostContent } from "@/components/PhotoPostContent";
import {
  InteractionsModal,
  type InteractionTab,
} from "@/components/InteractionsModal";
import { RepostIcon } from "@/components/icons/RepostIcon";
import { ChestIcon } from "@/components/icons/ChestIcon";
import { LiveStreamPage } from "@/components/LiveStreamPage";
import { MagicDeckContent } from "@/components/MagicDeckContent";
import { MusicDetailContent } from "@/components/MusicDetailContent";
import { ActivityCard } from "@/components/ActivityCard";
import { EventActionHeader, NoteCard } from "@/components/NoteCard";
import { publishedAtAction } from "@/lib/publishedAtAction";
import { NoteContent } from "@/components/NoteContent";
import { CelebrationOverlay, CELEBRATION_DURATION_MS } from "@/components/CelebrationOverlay";
import { UnknownKindContent } from "@/components/UnknownKindContent";
import { NsiteCard } from "@/components/NsiteCard";
import { NoteMoreMenu } from "@/components/NoteMoreMenu";
import { PostActionBar } from "@/components/PostActionBar";
import { PeopleAvatarStack } from "@/components/PeopleAvatarStack";
import { PatchCard } from "@/components/PatchCard";
import { PodcastDetailContent } from "@/components/PodcastDetailContent";
import { PublicationContent } from "@/components/PublicationContent";
import { PollContent } from "@/components/PollContent";
const PullRequestCard = lazy(() => import("@/components/PullRequestCard").then(m => ({ default: m.PullRequestCard })));
import { ReactionButton } from "@/components/ReactionButton";
import { ReplyComposeModal } from "@/components/ReplyComposeModal";
import { RepostMenu } from "@/components/RepostMenu";
import { ThemeContent } from "@/components/ThemeContent";
import { ThreadedReplyList, FlatThreadedReplyList, CollapsedFloodReplies, type ReplyNode } from "@/components/ThreadedReplyList";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { PartyHat } from "@/components/BirthdayRain";
import { isBirthdayToday, parseBirthdayFromContent } from "@/lib/birthday";
import { getAvatarShape } from "@/lib/avatarShape";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EncryptedMessageContent } from "@/components/EncryptedMessageContent";
import { EncryptedLetterContent } from "@/components/EncryptedLetterContent";
import { LoveListContent } from "@/components/LoveListContent";
import { Top8Content } from "@/components/Top8Content";
import { LOVE_LIST_KIND } from "@/hooks/useLoveList";
import { TOP8_KIND } from "@/hooks/useTop8";
import { SnoContent } from "@/components/SnoContent";
import { SNO_KIND } from "@/lib/sno";
import { OCARINA_SONG_KIND } from "@/lib/ocarinaSong";
import { OcarinaSongContent } from "@/components/OcarinaSongContent";
import { VanishEventContent } from "@/components/VanishEventContent";
import { parseFirstImeta } from '@/lib/imeta';
import { type FileEncryption } from '@/lib/encryptedFile';
import { VideoPlayer } from "@/components/VideoPlayer";
import { VoiceMessagePlayer } from "@/components/VoiceMessagePlayer";
import { ProfileCard } from "@/components/ProfileCard";
import { SoftwareAppContent } from "@/components/SoftwareAppContent";
import { SoftwareReleaseContent, SoftwareReleaseSkeleton, SoftwareAssetContent, SoftwareAssetSkeleton } from "@/components/SoftwareReleaseContent";
import { AppHandlerContent } from "@/components/AppHandlerContent";
import { AppHandlerDetailPage } from "@/pages/AppHandlerDetailPage";
import { ExternalContentView } from "@/pages/ExternalContentPage";
import { useAppContext } from "@/hooks/useAppContext";
import { type AddrCoords, useAddrEvent, useEvent } from "@/hooks/useEvent";
import { useAncestorChain } from "@/hooks/useAncestorChain";
import { useEventDeletion } from "@/hooks/useEventDeletion";
import { usePollVoteLabel } from "@/hooks/usePollVoteLabel";
import { formatNumber } from "@/lib/formatNumber";
import { AnimatedCount } from "@/components/AnimatedCount";
import { getKindLabel, KIND_LABELS } from "@/lib/kindLabels";

/** Kinds that get the full people-list detail view (follow list / set / pack / love list). */
const PEOPLE_LIST_KINDS = new Set([3, 30000, 39089, LOVE_LIST_KIND, TOP8_KIND]);

/** Kind 30311 = NIP-53 Live Activities. */
const LIVE_STREAM_KIND = 30311;

/** Music kinds that get a rich detail view. */
const MUSIC_KINDS = new Set([36787, 34139]);
/** Podcast kinds that get a rich detail view. */
const PODCAST_KINDS = new Set([30054, 30055]);
/** NIP-52 Calendar Events. */
const CALENDAR_EVENT_KINDS = new Set([31922, 31923]);

/** NIP-58 Badge Definition. */
const BADGE_DEFINITION_KIND = 30009;

/** NIP-58 Profile Badges (new replaceable kind). */
const BADGE_PROFILE_KIND_NEW = 10008;

/** NIP-58 Badge Award. */
const BADGE_AWARD_KIND = 8;

/** Kind 31985 = Bookstr book reviews. */
const BOOK_REVIEW_KIND = 31985;

/** NIP-62 Request to Vanish. */
const VANISH_KIND = 62;

/** How far down the screen (0–1) a reply's focused post sits at most, with its thread above. */
const THREAD_FOCUS_RATIO = 0.4;

/** How many NIP-22 comments a non-text root's thread loads. */
const COMMENTS_LIMIT = 500;

/** Every reply in a thread, collapsed siblings included. */
function countReplyNodes(nodes: ReplyNode[]): number {
  return nodes.reduce(
    (sum, node) => sum + 1 + countReplyNodes(node.children) + countReplyNodes(node.hiddenChildren ?? []),
    0,
  );
}

/**
 * Map a kind number to a human-readable shell title for the loading state.
 *
 * Group-based overrides and composite labels (e.g. "Badge Details",
 * "Badge Collection") are kept here. Everything else falls through to the
 * central kind label registry.
 */
function shellTitleForKind(intl: IntlShape, kind?: number): string {
  if (!kind) return intl.formatMessage({ id: 'postDetail.title.loading', defaultMessage: 'Loading...' });
  // Group-based overrides
  if (kind === 34139) return intl.formatMessage({ id: 'postDetail.title.playlist', defaultMessage: 'Playlist Details' });
  if (MUSIC_KINDS.has(kind)) return intl.formatMessage({ id: 'postDetail.title.track', defaultMessage: 'Track Details' });
  if (PODCAST_KINDS.has(kind)) return intl.formatMessage({ id: 'postDetail.title.episode', defaultMessage: 'Episode Details' });
  if (CALENDAR_EVENT_KINDS.has(kind)) return intl.formatMessage({ id: 'postDetail.title.event', defaultMessage: 'Event Details' });
  if (kind === LIVE_STREAM_KIND) return intl.formatMessage({ id: 'postDetail.title.liveStream', defaultMessage: 'Live Stream' });
  if (kind === MAGAZINE_KIND) return intl.formatMessage({ id: 'publicationCard.magazine', defaultMessage: 'Magazine' });
  if (kind === MAGAZINE_ISSUE_KIND) return intl.formatMessage({ id: 'publicationCard.magazineIssue', defaultMessage: 'Magazine Issue' });
  if (kind === EBOOK_KIND) return intl.formatMessage({ id: 'publicationCard.ebook', defaultMessage: 'Ebook' });
  // Composite labels that differ from the raw kind name
  if (kind === BADGE_DEFINITION_KIND) return intl.formatMessage({ id: 'postDetail.title.badgeDetails', defaultMessage: 'Badge Details' });
  // Kind 10008 is unambiguously profile badges (NIP-51 standard list).
  // Kind 30008 falls through to the central registry ("Badge set") because
  // it could be either a legacy profile badges event or a NIP-51 badge set
  // and the loading-state shell title runs before we have the event/d-tag.
  if (kind === BADGE_PROFILE_KIND_NEW) return intl.formatMessage({ id: 'postDetail.title.badgeCollection', defaultMessage: 'Badge Collection' });
  // Fall back to the central registry
  const label = KIND_LABELS[kind];
  if (label) return intl.formatMessage(label);
  return intl.formatMessage({ id: 'postDetail.title.default', defaultMessage: 'Post Details' });
}

import { CommentContext } from "@/components/CommentContext";
import { LiveChatContext } from "@/components/LiveChatContext";
import { CommunityContent } from "@/components/CommunityContent";
import { ContentWarningGuard } from "@/components/ContentWarningGuard";
import { MediaGate, MediaGateProvider } from "@/components/MediaGate";
import { BrokenEventFallback } from "@/components/BrokenEventFallback";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { EmojiPackContent } from "@/components/EmojiPackContent";
import {
  CommunityPreview,
  ExternalContentPreview,
  ProfilePreview,
} from "@/components/ExternalContentHeader";
import { MutedContentGuard } from "@/components/MutedContentGuard";
import { Nip05Badge } from "@/components/Nip05Badge";
import { ProfileHoverCard } from "@/components/ProfileHoverCard";
import { useAuthor } from "@/hooks/useAuthor";
import { useComments } from "@/hooks/useComments";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useEventInteractions, extractZapAmount, extractZapSender, extractZapMessage } from "@/hooks/useEventInteractions";
import { extractOnchainZapRecipients, useOnchainZaps, useVerifiedOnchainZap } from "@/hooks/useOnchainZaps";
import { useMuteFilter } from "@/hooks/useMuteFilter";
import { useProfileUrl } from "@/hooks/useProfileUrl";
import { REPLIES_LIMIT, useReplies } from "@/hooks/useReplies";
import { useReplyFlood } from "@/hooks/useReplyFlood";
import { useTrustNetwork } from "@/hooks/useTrustNetwork";
import { untrustedLinkIds } from "@/lib/untrustedLinks";
import { useZapReplies } from "@/hooks/useZapReplies";
import { useShareOrigin } from "@/hooks/useShareOrigin";
import { toast } from "@/hooks/useToast";
import { useLiveEventStats, type LiveEventCounts } from "@/hooks/useTrending";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import type { Nip85EventStats } from "@/hooks/useNip85Stats";
import { extractISBNFromEvent } from "@/lib/bookstr";
import { isBadgeSetEvent, isProfileBadgesEvent } from "@/lib/badgeUtils";
import { detectCelebration, markCelebrated } from "@/lib/celebrations";
import { isCustomEmoji, type ResolvedEmoji } from "@/lib/customEmoji";
import { encodeEventAddress } from "@/lib/encodeEvent";
import { tryNeventEncode, tryNaddrEncode } from "@/lib/safeNip19";
import { isNsiteKind } from "@/lib/nsiteSubdomain";
import { getDisplayName } from "@/lib/getDisplayName";
import { parseAddr } from "@/lib/parseAddr";
import { COMMENT_KINDS, getParentEventId, getParentEventHints, isReplyEvent, type ParentEventHints } from "@/lib/nostrEvents";
import { shareOrCopy } from "@/lib/share";
import { parseProfileImeta } from "@/lib/profileImeta";
import { parseMetadataContent } from "@/lib/metadataSchema";
import { cn } from "@/lib/utils";
import { prefersReducedMotion } from "@/lib/motion";
import { impactLight } from "@/lib/haptics";

interface PostDetailPageProps {
  eventId: string;
  relays?: string[];
  authorHint?: string;
}

interface AddrPostDetailPageProps {
  addr: AddrCoords;
  relays?: string[];
}

/** Get the first value for a tag name. */
function getTag(tags: string[][], name: string): string | undefined {
  return tags.find(([n]) => n === name)?.[1];
}

/** Parse single imeta tag into structured object (for kind 34236 vines). */
function parseImeta(tags: string[][]): {
  url?: string;
  thumbnail?: string;
  dim?: string;
  blurhash?: string;
  encryption?: FileEncryption;
} {
  return parseFirstImeta(tags) ?? {};
}

/** Formats a timestamp into a full date string like "Feb 16, 2026, 2:53 PM". */
function formatFullDate(timestamp: number, intl: IntlShape): string {
  return intl.formatDate(timestamp * 1000, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * If the given event is a kind 1111 NIP-22 comment rooted directly on an
 * external content identifier (URL, `isbn:`, `iso3166:`, etc.), return that
 * identifier. Returns `undefined` for comments rooted on Nostr events, replies
 * to other comments (`K` === `"1111"`), or any non-comment event.
 *
 * Used to render the rich external-content discussion page inline on the
 * comment's own detail route, so opening a comment doesn't require a second
 * click into `/i/<url>` to see the surrounding thread.
 */
function externalCommentUri(event: NostrEvent): string | undefined {
  if (event.kind !== 1111) return undefined;
  const I = event.tags.find(([n]) => n === "I")?.[1];
  const K = event.tags.find(([n]) => n === "K")?.[1];
  // Replies to other comments should keep the standard comment detail view.
  if (!I || K === "1111") return undefined;
  return I;
}

export function PostDetailPage({
  eventId,
  relays,
  authorHint,
}: PostDetailPageProps) {
  const intl = useIntl();
  const { config } = useAppContext();
  const queryClient = useQueryClient();
  const {
    data: event,
    isLoading,
    isError,
    refetch,
    isFetching,
  } = useEvent(eventId, relays, authorHint);
  const [retryEvent, setRetryEvent] = useState<NostrEvent | null>(null);

  // "Try again" must do a genuinely fresh lookup. useEvent short-circuits on
  // the hint-less ['event', id] seed cache, so a stale miss there would make
  // refetch a no-op — drop it first, then refetch.
  const handleRetry = useCallback(() => {
    if (eventId) queryClient.removeQueries({ queryKey: ["event", eventId], exact: true });
    return refetch();
  }, [queryClient, eventId, refetch]);

  useSeoMeta({
    title:
      event || retryEvent
        ? intl.formatMessage({ id: 'postDetail.seoTitle', defaultMessage: 'Post Details - {appName}' }, { appName: config.appName })
        : intl.formatMessage({ id: 'postDetail.seoTitleLoading', defaultMessage: 'Loading... - {appName}' }, { appName: config.appName }),
  });

  const resolvedEvent = event || retryEvent;
  const detailTitle = shellTitleForKind(intl, resolvedEvent?.kind);

  if (isLoading) {
    return (
      <PostDetailShell title={intl.formatMessage({ id: 'postDetail.title.loading', defaultMessage: 'Loading...' })}>
        <PostDetailSkeleton />
      </PostDetailShell>
    );
  }

  if (isError || !resolvedEvent) {
    return (
      <PostDetailShell>
        <EventNotFound
          context={{ type: "event", eventId, relays, authorHint }}
          onEventFound={setRetryEvent}
          onRetry={handleRetry}
          isRetrying={isFetching}
        />
      </PostDetailShell>
    );
  }

  // Kind 1111 comments rooted directly on external content (a web URL, ISBN,
  // country, etc.) render the full external-content discussion page inline —
  // the same UI as /i/<identifier> — with this comment highlighted in the
  // thread. This avoids forcing a second click through the preview card to
  // reach the surrounding conversation.
  const extUri = externalCommentUri(resolvedEvent);
  if (extUri) {
    return (
      <PostDetailShell title={detailTitle}>
        <MutedContentGuard event={resolvedEvent}>
          <ExternalContentView uri={extUri} focusedEventId={resolvedEvent.id} />
        </MutedContentGuard>
      </PostDetailShell>
    );
  }

  // NIP-58 badge definitions get a detail view with issuer info and awardees
  if (resolvedEvent.kind === BADGE_DEFINITION_KIND) {
    return (
      <PostDetailShell title={intl.formatMessage({ id: 'postDetail.title.badgeDetails', defaultMessage: 'Badge Details' })}>
        <MutedContentGuard event={resolvedEvent}>
          <BadgeDetailContent event={resolvedEvent} />
        </MutedContentGuard>
      </PostDetailShell>
    );
  }

  // NIP-58 profile badges get a NoteCard view (same as the feed) + comments
  if (isProfileBadgesEvent(resolvedEvent)) {
    return (
      <PostDetailShell title={intl.formatMessage({ id: 'postDetail.title.badgeCollection', defaultMessage: 'Badge Collection' })}>
        <MutedContentGuard event={resolvedEvent}>
          <ProfileBadgesDetailView event={resolvedEvent} />
        </MutedContentGuard>
      </PostDetailShell>
    );
  }

  // NIP-51 badge set (kind 30008 with a non-`profile_badges` d-tag) — uses
  // the same NoteCard + comments layout but with a set-aware title.
  if (isBadgeSetEvent(resolvedEvent)) {
    return (
      <PostDetailShell title={intl.formatMessage({ id: 'postDetail.title.badgeSet', defaultMessage: 'Badge Set' })}>
        <MutedContentGuard event={resolvedEvent}>
          <ProfileBadgesDetailView event={resolvedEvent} />
        </MutedContentGuard>
      </PostDetailShell>
    );
  }

  // People lists (kind 3 / 30000 / 39089) get their own full detail view
  if (PEOPLE_LIST_KINDS.has(resolvedEvent.kind)) {
    return (
      <PostDetailShell title={detailTitle}>
        <MutedContentGuard event={resolvedEvent}>
          <PeopleListDetailContent event={resolvedEvent} />
        </MutedContentGuard>
      </PostDetailShell>
    );
  }

  return (
    <PostDetailShell title={detailTitle}>
      <MutedContentGuard event={resolvedEvent}>
        <PostDetailContent event={resolvedEvent} />
      </MutedContentGuard>
    </PostDetailShell>
  );
}

/** Detail page for addressable events (naddr). Same layout as PostDetailPage. */
export function AddrPostDetailPage({ addr, relays }: AddrPostDetailPageProps) {
  const intl = useIntl();
  const { config } = useAppContext();
  const { data: event, isLoading, isError, refetch, isFetching } = useAddrEvent(addr, relays);
  const [retryEvent, setRetryEvent] = useState<NostrEvent | null>(null);

  const resolvedEvent = event || retryEvent;

  // We know the kind from the addr before the event loads — use it for the shell title
  const loadingTitle = shellTitleForKind(intl, addr.kind);

  useSeoMeta({
    title: resolvedEvent
      ? `${resolvedEvent.tags.find(([n]) => n === "title")?.[1] || resolvedEvent.tags.find(([n]) => n === "name")?.[1] || loadingTitle} - ${config.appName}`
      : `${loadingTitle} - ${config.appName}`,
  });

  // Encrypted community invite bundles (kind 33301, Concord CORD-05) can't
  // render as a plain event — their content is NIP-44 encrypted. Reached via a
  // bare naddr the unlock secret (a URL #fragment) isn't available, so show the
  // invite card in its "missing secret" state and skip the pointless fetch UI.
  if (addr.kind === INVITE_BUNDLE_KIND) {
    const naddr = nip19.naddrEncode({ kind: addr.kind, pubkey: addr.pubkey, identifier: addr.identifier });
    const invite: ArmadaInvite = {
      naddr,
      linkSigner: addr.pubkey,
      fragment: "",
      brand: "armada",
      openUrl: `https://armada.buzz/invite/${naddr}`,
      armadaUrl: `https://armada.buzz/invite/${naddr}`,
      vectorUrl: `https://vectorapp.io/invite/${naddr}`,
      missingSecret: true,
    };
    return (
      <PostDetailShell title={intl.formatMessage({ id: 'postDetail.title.communityInvite', defaultMessage: 'Community invite' })}>
        <div className="px-4 pb-8">
          <ArmadaInviteEmbed invite={invite} variant="detail" />
        </div>
      </PostDetailShell>
    );
  }

  if (isLoading) {
    return (
      <PostDetailShell title={loadingTitle}>
        <PostDetailSkeleton />
      </PostDetailShell>
    );
  }

  if (isError || !resolvedEvent) {
    return (
      <PostDetailShell title={loadingTitle}>
        <EventNotFound
          context={{ type: "addr", addr, relays }}
          onEventFound={setRetryEvent}
          onRetry={() => refetch()}
          isRetrying={isFetching}
        />
      </PostDetailShell>
    );
  }

  // App handlers (kind 31990, NIP-89) get a tabbed Feed / Comments view
  if (resolvedEvent.kind === 31990) {
    return (
      <MutedContentGuard event={resolvedEvent}>
        <AppHandlerDetailPage event={resolvedEvent} />
      </MutedContentGuard>
    );
  }

  // People lists (kind 3 / 30000 / 39089) get their own full detail view with member list + Follow All
  if (PEOPLE_LIST_KINDS.has(resolvedEvent.kind)) {
    return (
      <PostDetailShell>
        <MutedContentGuard event={resolvedEvent}>
          <PeopleListDetailContent event={resolvedEvent} />
        </MutedContentGuard>
      </PostDetailShell>
    );
  }

  // Live streams (NIP-53) get their own immersive layout with player + chat
  if (resolvedEvent.kind === LIVE_STREAM_KIND) {
    return <LiveStreamPage event={resolvedEvent} />;
  }

  // Music tracks and playlists get a rich detail view
  if (MUSIC_KINDS.has(resolvedEvent.kind)) {
    return (
      <MutedContentGuard event={resolvedEvent}>
        <MusicDetailContent event={resolvedEvent} />
      </MutedContentGuard>
    );
  }

  // Podcast episodes and trailers get a rich detail view
  if (PODCAST_KINDS.has(resolvedEvent.kind)) {
    return (
      <MutedContentGuard event={resolvedEvent}>
        <PodcastDetailContent event={resolvedEvent} />
      </MutedContentGuard>
    );
  }

  // Calendar events (NIP-52) get a dedicated detail page with RSVP
  if (CALENDAR_EVENT_KINDS.has(resolvedEvent.kind)) {
    return <CalendarEventDetailPage event={resolvedEvent} />;
  }

  // NIP-58 badge definitions get a detail view with issuer info and awardees
  if (resolvedEvent.kind === BADGE_DEFINITION_KIND) {
    return (
      <PostDetailShell title={intl.formatMessage({ id: 'postDetail.title.badgeDetails', defaultMessage: 'Badge Details' })}>
        <MutedContentGuard event={resolvedEvent}>
          <BadgeDetailContent event={resolvedEvent} />
        </MutedContentGuard>
      </PostDetailShell>
    );
  }

  // NIP-58 profile badges get a NoteCard view (same as the feed) + comments
  if (isProfileBadgesEvent(resolvedEvent)) {
    return (
      <PostDetailShell title={intl.formatMessage({ id: 'postDetail.title.badgeCollection', defaultMessage: 'Badge Collection' })}>
        <MutedContentGuard event={resolvedEvent}>
          <ProfileBadgesDetailView event={resolvedEvent} />
        </MutedContentGuard>
      </PostDetailShell>
    );
  }

  // NIP-51 badge set — same layout as profile badges with a different title.
  if (isBadgeSetEvent(resolvedEvent)) {
    return (
      <PostDetailShell title={intl.formatMessage({ id: 'postDetail.title.badgeSet', defaultMessage: 'Badge Set' })}>
        <MutedContentGuard event={resolvedEvent}>
          <ProfileBadgesDetailView event={resolvedEvent} />
        </MutedContentGuard>
      </PostDetailShell>
    );
  }

  return (
    <PostDetailShell title={loadingTitle}>
      <MutedContentGuard event={resolvedEvent}>
        <PostDetailContent event={resolvedEvent} />
      </MutedContentGuard>
    </PostDetailShell>
  );
}

/**
 * NoteCard + NIP-22 comments section shared by:
 * - kind 10008 profile badges (NIP-51 standard list)
 * - kind 30008 with `d=profile_badges` (legacy NIP-58 profile badges)
 * - kind 30008 with arbitrary `d` (NIP-51 badge sets)
 *
 * NoteCard handles the kind-specific rendering internally; this wrapper just
 * provides the comments tree.
 */
function ProfileBadgesDetailView({ event }: { event: NostrEvent }) {
  const { isMuted } = useMuteFilter();
  const { data: commentsData, isLoading: commentsLoading } = useComments(event, 500);

  const orderedReplies = useMemo(() => {
    const topLevel = commentsData?.topLevelComments ?? [];
    const filtered = topLevel.filter((r) => !isMuted(r));
    return [...filtered]
      .sort((a, b) => a.created_at - b.created_at)
      .map((reply) => {
        const directReplies = commentsData?.getDirectReplies(reply.id) ?? [];
        return {
          reply,
          firstSubReply: directReplies[0] as NostrEvent | undefined,
        };
      });
  }, [commentsData, isMuted]);

  return (
    <div>
      <NoteCard event={event} />
      <div>
        {commentsLoading ? (
          <div className="divide-y divide-border">
            {Array.from({ length: 3 }).map((_, i) => (
              <ReplyCardSkeleton key={i} />
            ))}
          </div>
        ) : orderedReplies.length > 0 ? (
          <FlatThreadedReplyList replies={orderedReplies} />
        ) : (
          <div className="py-12 text-center text-muted-foreground text-sm">
            <FormattedMessage id="postDetail.noReplies" defaultMessage="No replies yet. Be the first to reply!" />
          </div>
        )}
      </div>
    </div>
  );
}

export function PostDetailShell({
  children,
  title,
}: {
  children: React.ReactNode;
  title?: string;
}) {
  const intl = useIntl();
  const goBack = useGoBack();

  return (
    <main className="">
      <div className="flex items-center gap-4 px-4 pt-4 pb-5">
        <button
          onClick={goBack}
          className="p-1.5 -ml-1.5 rounded-full hover:bg-secondary/60 transition-colors"
          aria-label={intl.formatMessage({ id: 'postDetail.goBack', defaultMessage: 'Go back' })}
        >
          <ArrowLeft className="size-5" />
        </button>
        <h1 className="text-xl font-bold">{title ?? intl.formatMessage({ id: 'postDetail.title.default', defaultMessage: 'Post Details' })}</h1>
      </div>

      {children}
    </main>
  );
}

/** Context info about the event that wasn't found. */
type EventNotFoundContext =
  | { type: "event"; eventId: string; relays?: string[]; authorHint?: string }
  | { type: "addr"; addr: AddrCoords; relays?: string[] };

/** Copiable hex value — shows full ID truncated at the end, with a copy button. */
function CopyableHex({ value }: { value: string }) {
  const intl = useIntl();
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <button
      onClick={handleCopy}
      className="group flex items-center gap-1.5 min-w-0 text-left"
      title={intl.formatMessage({ id: 'postDetail.clickToCopy', defaultMessage: 'Click to copy' })}
    >
      <span className="font-mono text-xs truncate">{value}</span>
      <span className="shrink-0 text-muted-foreground group-hover:text-foreground transition-colors">
        {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
      </span>
    </button>
  );
}

/** Inline author preview shown when we have a pubkey hint. */
function AuthorHintRow({ pubkey }: { pubkey: string }) {
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = getDisplayName(metadata, pubkey);
  const profileUrl = useProfileUrl(pubkey, metadata);

  return (
    <div className="flex items-center gap-2.5 pt-1">
      <span className="text-muted-foreground shrink-0 w-14 text-sm">
        <FormattedMessage id="postDetail.author" defaultMessage="Author" />
      </span>
      <Link to={profileUrl} className="flex items-center gap-2 min-w-0 group">
        {author.isLoading ? (
          <>
            <Skeleton className="size-6 rounded-full shrink-0" />
            <Skeleton className="h-3.5 w-24" />
          </>
        ) : (
          <>
            <Avatar shape={avatarShape} className="size-6 shrink-0">
              <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
              <AvatarFallback className="bg-primary/20 text-primary text-[10px]">
                {displayName[0]?.toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <span className="text-xs font-medium group-hover:underline truncate">
              {author.data?.event ? (
                <EmojifiedText tags={author.data.event.tags}>
                  {displayName}
                </EmojifiedText>
              ) : (
                displayName
              )}
            </span>
            {metadata?.nip05 && (
              <span className="hidden sm:inline-flex">
                <Nip05Badge
                  nip05={metadata.nip05}
                  pubkey={pubkey}
                  className="text-xs text-muted-foreground"
                  iconSize={12}
                />
              </span>
            )}
          </>
        )}
      </Link>
    </div>
  );
}

/** Human noun for a deleted event's kind, suitable mid-sentence ("this short text note"). */
function deletedKindNoun(kind: number | undefined, intl: IntlShape): string {
  if (kind === undefined) return intl.formatMessage({ id: 'postDetail.eventNoun', defaultMessage: 'event' });
  const label = getKindLabel(intl, kind);
  // English labels are sentence-case nouns, so lowercase the first letter
  // unless it starts an acronym ("DM relay list"). German nouns stay capitalized.
  if (!intl.locale.startsWith('en')) return label;
  return /^[A-Z][a-z]/.test(label)
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label;
}

/**
 * Meditations on nonexistence, absence, and impermanence — fitting company
 * for an event that may be deleted, lost, or simply on a relay we can't see.
 * Same system as ProfilePage's NO_TABS_QUOTES: one random pick per mount.
 */
const NONEXISTENCE_QUOTES: { text: string; author: string; source: string }[] = [
  {
    text: "Nothingness lies coiled in the heart of being — like a worm.",
    author: "Jean-Paul Sartre",
    source: "Being and Nothingness",
  },
  {
    text: "Nothing happens, nobody comes, nobody goes, it's awful!",
    author: "Samuel Beckett",
    source: "Waiting for Godot",
  },
  {
    text: "I only wish I had such eyes — to be able to see Nobody! And at that distance too!",
    author: "Lewis Carroll",
    source: "Through the Looking-Glass",
  },
  {
    text: "It cannot be seen, cannot be felt, cannot be heard, cannot be smelt. It lies behind stars and under hills, and empty holes it fills.",
    author: "J. R. R. Tolkien",
    source: "The Hobbit",
  },
  {
    text: "We are such stuff as dreams are made on, and our little life is rounded with a sleep.",
    author: "William Shakespeare",
    source: "The Tempest",
  },
  {
    text: "Loss is nothing else but change, and change is Nature's delight.",
    author: "Marcus Aurelius",
    source: "Meditations",
  },
  {
    text: "It was all a nothing and a man was nothing too.",
    author: "Ernest Hemingway",
    source: "A Clean, Well-Lighted Place",
  },
  {
    text: "Only in silence the word, only in dark the light, only in dying life: bright the hawk's flight on the empty sky.",
    author: "Ursula K. Le Guin",
    source: "A Wizard of Earthsea",
  },
  {
    text: "We shape clay into a pot, but it is the emptiness inside that holds whatever we want.",
    author: "Laozi",
    source: "Tao Te Ching",
  },
  {
    text: "And if you gaze long into an abyss, the abyss also gazes into you.",
    author: "Friedrich Nietzsche",
    source: "Beyond Good and Evil",
  },
  {
    text: "All that we see or seem is but a dream within a dream.",
    author: "Edgar Allan Poe",
    source: "A Dream Within a Dream",
  },
  {
    text: "It is not down in any map; true places never are.",
    author: "Herman Melville",
    source: "Moby-Dick",
  },
  {
    text: "Nobody is my name. My father and mother call me Nobody.",
    author: "Homer",
    source: "The Odyssey",
  },
];

/** A small epigraph on nonexistence, shown beneath the details of an event that isn't. */
function NonexistenceQuote() {
  const quote = useMemo(
    () => NONEXISTENCE_QUOTES[Math.floor(Math.random() * NONEXISTENCE_QUOTES.length)],
    [],
  );
  return (
    <div className="pt-2 px-4 flex flex-col items-center">
      <p className="max-w-sm font-serif text-sm italic leading-6 text-foreground/60 tracking-wide text-center">
        <span className="text-2xl leading-none align-bottom text-muted-foreground/25 font-serif mr-1" aria-hidden>&ldquo;</span>
        {quote.text}
        <span className="text-2xl leading-none align-bottom text-muted-foreground/25 font-serif ml-1" aria-hidden>&rdquo;</span>
      </p>
      <p className="mt-2 font-serif text-xs text-muted-foreground/70 tracking-wide text-center">
        &mdash; {quote.author}, <cite>{quote.source}</cite>
      </p>
    </div>
  );
}

/** Shows a "not found" state with contextual event info and a collapsible relay retry option. */
function EventNotFound({
  context,
  onEventFound,
  onRetry,
  isRetrying: isRetryingProp = false,
}: {
  context: EventNotFoundContext;
  onEventFound: (event: NostrEvent) => void;
  onRetry?: () => void;
  isRetrying?: boolean;
}) {
  const intl = useIntl();
  const { nostr } = useNostr();
  const [relayUrl, setRelayUrl] = useState("");
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [retryOpen, setRetryOpen] = useState(false);

  // Extract author pubkey from context if available
  const authorPubkey =
    context.type === "event" ? context.authorHint : context.addr.pubkey;

  // The event couldn't be loaded — check whether the author published a
  // kind 5 (NIP-09) deletion request for it, so we can say *why* it's gone.
  const { data: deletionInfo, isLoading: isDeletionCheckLoading } = useEventDeletion(
    context.type === "event"
      ? { type: "event", eventId: context.eventId, authorHint: context.authorHint }
      : { type: "addr", addr: context.addr },
    true,
  );

  const handleRetry = useCallback(
    async (targetUrl: string) => {
      let url = targetUrl.trim();
      if (!url) return;

      // Auto-prepend wss:// if no protocol is specified
      if (!url.startsWith("wss://") && !url.startsWith("ws://")) {
        url = `wss://${url}`;
        setRelayUrl(url);
      }

      setIsRetrying(true);
      setRetryError(null);

      try {
        const relay = nostr.relay(url);
        const signal = AbortSignal.timeout(8000);

        let filter;
        if (context.type === "event") {
          filter = [{ ids: [context.eventId], limit: 1 }];
        } else {
          filter = [
            {
              kinds: [context.addr.kind],
              authors: [context.addr.pubkey],
              "#d": [context.addr.identifier],
              limit: 1,
            },
          ];
        }

        const events = await relay.query(filter, { signal });
        if (events.length > 0) {
          onEventFound(events[0]);
        } else {
          setRetryError(intl.formatMessage({ id: 'postDetail.retry.notFoundOn', defaultMessage: 'Event not found on {url}' }, { url }));
        }
      } catch {
        setRetryError(intl.formatMessage({ id: 'postDetail.retry.connectFailed', defaultMessage: 'Failed to connect to {url}' }, { url }));
      } finally {
        setIsRetrying(false);
      }
    },
    [nostr, context, onEventFound, intl],
  );

  return (
    <div className="px-4 py-12">
      <div className="max-w-md mx-auto space-y-6">
        {/* Not found message — skeleton until the deletion check resolves, so
            we never flash "Event not found" before flipping to "Event deleted". */}
        {isDeletionCheckLoading ? (
          <div className="text-center space-y-3">
            <Skeleton className="size-14 rounded-full mx-auto mb-2" />
            <Skeleton className="h-6 w-40 mx-auto" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-full max-w-xs mx-auto" />
              <Skeleton className="h-4 w-3/4 max-w-56 mx-auto" />
            </div>
          </div>
        ) : (
          <div className="text-center space-y-3">
            <div className="inline-flex items-center justify-center size-14 rounded-full bg-muted/60 mb-2">
              {deletionInfo?.verified ? (
                <Trash2 className="size-7 text-muted-foreground" />
              ) : (
                <AlertCircle className="size-7 text-muted-foreground" />
              )}
            </div>
            <h2 className="text-xl font-bold">
              {deletionInfo?.verified ? (
                <FormattedMessage id="postDetail.eventDeleted" defaultMessage="Event deleted" />
              ) : (
                <FormattedMessage id="postDetail.eventNotFound" defaultMessage="Event not found" />
              )}
            </h2>
            {deletionInfo ? (
              <>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {deletionInfo.verified
                    ? intl.formatMessage(
                      { id: 'postDetail.deletedVerified', defaultMessage: 'This {kind} was deleted by its author on {date}.' },
                      { kind: deletedKindNoun(deletionInfo.deletedKind, intl), date: formatFullDate(deletionInfo.deletion.created_at, intl) },
                    )
                    // Anyone can publish a kind 5 naming any event, so without
                    // the author to check it against it's only a claim.
                    : intl.formatMessage(
                      { id: 'postDetail.deletionUnconfirmed', defaultMessage: "This {kind} couldn't be loaded. A deletion request for it was published on {date}, but it couldn't be confirmed to come from its author." },
                      { kind: deletedKindNoun(deletionInfo.deletedKind, intl), date: formatFullDate(deletionInfo.deletion.created_at, intl) },
                    )}
                </p>
                {/* The reason is the deleter's own words; only show it when that's the author. */}
                {deletionInfo.verified && deletionInfo.reason && (
                  <p className="text-sm text-muted-foreground italic break-words">
                    “{deletionInfo.reason}”
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground leading-relaxed">
                {authorPubkey
                  ? intl.formatMessage({ id: 'postDetail.notFoundWithAuthor', defaultMessage: "This event couldn't be loaded from your connected relays or the author's outbox relays. It may exist on a relay neither of you are connected to." })
                  : intl.formatMessage({ id: 'postDetail.notFoundNoAuthor', defaultMessage: "This event couldn't be loaded from your connected relays. It may exist on a relay you're not connected to." })}
              </p>
            )}
          </div>
        )}

        {/* Retrying makes no sense for a verified deletion — the author
            removed it on purpose. An unverified kind 5 is just a claim, so
            keep the retry affordances in that case. Held back while the
            deletion check is pending so they don't flash in and out. */}
        {!isDeletionCheckLoading && onRetry && !deletionInfo?.verified && (
          <Button
            className="rounded-full w-full"
            onClick={onRetry}
            disabled={isRetryingProp}
          >
            {isRetryingProp ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            <FormattedMessage id="postDetail.tryAgain" defaultMessage="Try again" />
          </Button>
        )}

        {/* Context details */}
        <div className="rounded-xl border border-border-subtle bg-secondary/30 p-4 space-y-2 text-sm">
          <p className="font-semibold text-xs uppercase tracking-wider text-muted-foreground mb-2">
            <FormattedMessage id="postDetail.eventDetails" defaultMessage="Event details" />
          </p>
          {context.type === "event" ? (
            <div className="space-y-1.5">
              <div className="flex items-start gap-2 min-w-0">
                <span className="text-muted-foreground shrink-0 w-14">
                  <FormattedMessage id="postDetail.field.id" defaultMessage="ID" />
                </span>
                <CopyableHex value={context.eventId} />
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-start gap-2">
                <span className="text-muted-foreground shrink-0 w-14">
                  <FormattedMessage id="postDetail.field.kind" defaultMessage="Kind" />
                </span>
                <span className="font-mono text-xs">{context.addr.kind}</span>
              </div>
              <div className="flex items-start gap-2 min-w-0">
                <span className="text-muted-foreground shrink-0 w-14">
                  <FormattedMessage id="postDetail.field.pubkey" defaultMessage="Pubkey" />
                </span>
                <CopyableHex value={context.addr.pubkey} />
              </div>
              {context.addr.identifier && (
                <div className="flex items-start gap-2 min-w-0">
                  <span className="text-muted-foreground shrink-0 w-14">
                    <FormattedMessage id="postDetail.field.dTag" defaultMessage="d-tag" />
                  </span>
                  <CopyableHex value={context.addr.identifier} />
                </div>
              )}
            </div>
          )}
          {context.relays && context.relays.length > 0 && (
            <div className="flex items-start gap-2 pt-1">
              <span className="text-muted-foreground shrink-0 w-14">
                <FormattedMessage id="postDetail.field.hints" defaultMessage="Hints" />
              </span>
              <span className="font-mono text-xs break-all">
                {context.relays.join(", ")}
              </span>
            </div>
          )}
          {authorPubkey && <AuthorHintRow pubkey={authorPubkey} />}
        </div>

        <NonexistenceQuote />

        {/* Collapsible relay retry — hidden for verified deletions and while
            the deletion check is pending */}
        {!isDeletionCheckLoading && !deletionInfo?.verified && (
          <Collapsible open={retryOpen} onOpenChange={setRetryOpen}>
            <CollapsibleTrigger asChild>
              <button className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors w-full">
                <ChevronRight
                  className={`size-4 transition-transform duration-200 ${retryOpen ? "rotate-90" : ""}`}
                />
                <span><FormattedMessage id="postDetail.tryAnotherRelay" defaultMessage="Try another relay" /></span>
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-3 space-y-3">
              <div className="flex gap-2">
                <Input
                  value={relayUrl}
                  onChange={(e) => setRelayUrl(e.target.value)}
                  placeholder="wss://relay.example.com"
                  className="flex-1 font-mono text-base md:text-xs h-9 rounded-full"
                  disabled={isRetrying}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleRetry(relayUrl);
                  }}
                />
                <Button
                  size="sm"
                  onClick={() => handleRetry(relayUrl)}
                  disabled={isRetrying || !relayUrl.trim()}
                  className="shrink-0 h-9 rounded-full"
                >
                  {isRetrying ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Radio className="size-4" />
                  )}
                  <span className="ml-1.5"><FormattedMessage id="postDetail.try" defaultMessage="Try" /></span>
                </Button>
              </div>

              {retryError && (
                <p className="text-xs text-destructive flex items-center gap-1.5">
                  <AlertCircle className="size-3 shrink-0" />
                  {retryError}
                </p>
              )}
            </CollapsibleContent>
          </Collapsible>
        )}
      </div>
    </div>
  );
}

/** Video + title + hashtags for a kind 34236 vine on the detail page. */
function VideoDetailContent({ event }: { event: NostrEvent }) {
  const imeta = useMemo(() => parseImeta(event.tags), [event.tags]);
  const title = getTag(event.tags, "title");
  const hashtags = event.tags.filter(([n]) => n === "t").map(([, v]) => v);
  const duration = getTag(event.tags, "duration");

  return (
    <div className="mt-3">
      {imeta.url && (
        <MediaGate className="mt-0">
          <VideoPlayer
            src={imeta.url}
            poster={imeta.thumbnail}
            encryption={imeta.encryption}
            dim={imeta.dim}
            blurhash={imeta.blurhash}
            title={title ?? undefined}
          />
        </MediaGate>
      )}
      {title && (
        <p className="text-[15px] font-semibold leading-snug mt-3 break-words">
          {title}
        </p>
      )}
      {event.content && (
        <p className="text-sm text-muted-foreground leading-relaxed mt-1 break-words">
          {event.content}
        </p>
      )}
      {(hashtags.length > 0 || duration) && (
        <div className="flex flex-wrap items-center gap-1.5 mt-2">
          {hashtags.slice(0, 8).map((tag) => (
            <Link
              key={tag}
              to={`/t/${encodeURIComponent(tag)}`}
              className="text-sm text-primary hover:underline"
            >
              #{tag}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function VineDetailContent({ event }: { event: NostrEvent }) {
  const imeta = useMemo(() => parseImeta(event.tags), [event.tags]);
  const vineTitle = getTag(event.tags, "title");
  const hashtags = event.tags.filter(([n]) => n === "t").map(([, v]) => v);

  return (
    <div className="mt-3">
      {vineTitle && (
        <p className="text-[15px] leading-relaxed break-words mb-2">
          {vineTitle}
        </p>
      )}
      {imeta.url && (
        <MediaGate className="mt-0">
          <VideoPlayer
            src={imeta.url}
            poster={imeta.thumbnail}
            encryption={imeta.encryption}
            title={vineTitle ?? undefined}
          />
        </MediaGate>
      )}
      {hashtags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {hashtags.slice(0, 8).map((tag) => (
            <Link
              key={tag}
              to={`/t/${encodeURIComponent(tag)}`}
              className="text-sm text-primary hover:underline"
            >
              #{tag}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Displays star rating for a book review (kind 31985) on the detail page. */
function BookReviewRating({ event }: { event: NostrEvent }) {
  const ratingTag = event.tags.find(([name]) => name === "rating")?.[1];
  if (!ratingTag) return null;

  const fraction = parseFloat(ratingTag);
  if (isNaN(fraction) || fraction < 0 || fraction > 1) return null;

  const starCount = Math.round(fraction * 5);

  return (
    <div className="flex items-center gap-1.5 mt-3">
      {[...Array(5)].map((_, i) => (
        <Star
          key={i}
          className={cn(
            "size-5",
            i < starCount
              ? "fill-amber-400 text-amber-400"
              : "text-muted-foreground/30",
          )}
        />
      ))}
      <span className="text-sm text-muted-foreground ml-1">
        {(fraction * 5).toFixed(1)}
      </span>
    </div>
  );
}


/** Linked noun inside a translated action header, e.g. the "nsite" in "deployed an nsite". */
function ActionNounLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link to={to} className="hover:underline" onClick={(e) => e.stopPropagation()}>
      {children}
    </Link>
  );
}

function PostDetailContent({ event }: { event: NostrEvent }) {
  const intl = useIntl();
  const { isMuted } = useMuteFilter();
  const { floodIds } = useReplyFlood();
  const { isTrusted } = useTrustNetwork();
  const queryClient = useQueryClient();
  const shareOrigin = useShareOrigin();
  const location = useLocation();
  const navigate = useNavigate();
  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = getDisplayName(metadata, event.pubkey);
  // NIP-24 birthday — the author's avatar wears a party hat all day.
  const authorEventContent = author.data?.event?.content;
  const isAuthorBirthday = useMemo(
    () => isBirthdayToday(parseBirthdayFromContent(authorEventContent)),
    [authorEventContent],
  );
  // Uses React Router state (not URL params) so external URLs cannot trigger auto-launch.
  // The state includes a timestamp so each sidebar click produces a distinct key,
  // allowing the player to re-open even when already on the same page.
  const routeState = location.state as Record<string, unknown> | null;
  const nsiteAutoPlayKey = routeState?.nsiteAutoPlay ? (routeState.nsiteAutoPlayTs as number) || 1 : 0;

  // Clear the router state after consuming it so a page refresh doesn't re-trigger auto-play.
  useEffect(() => {
    if (routeState?.nsiteAutoPlay) {
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [routeState?.nsiteAutoPlay]); // eslint-disable-line react-hooks/exhaustive-deps

  // Refetch the author's profile whenever we navigate to a post by this author.
  useEffect(() => {
    queryClient.refetchQueries({ queryKey: ["author", event.pubkey] });
  }, [event.pubkey, queryClient]);
  const nip05 = metadata?.nip05;
  const profileUrl = useProfileUrl(event.pubkey, metadata);

  // For kind 9735 zap receipts, look up the sender's profile (from P/description tag)
  const zapSenderPubkeyRaw = useMemo(() => event.kind === 9735 ? extractZapSender(event) : '', [event]);
  const zapSenderAuthor = useAuthor(zapSenderPubkeyRaw || undefined);
  const zapSenderMeta = zapSenderAuthor.data?.metadata;
  const zapSenderShape = getAvatarShape(zapSenderMeta);
  const zapSenderDisplayName = getDisplayName(zapSenderMeta, zapSenderPubkeyRaw);
  const zapSenderProfileUrl = useProfileUrl(zapSenderPubkeyRaw, zapSenderMeta);

  // For kind 8333 on-chain zaps, verify the tx against mempool.space: only
  // the real paid amount is displayed, never the self-reported tag.
  // `useVerifiedOnchainZap` is a no-op when the kind isn't 8333.
  const verifiedOnchainZap = useVerifiedOnchainZap(event.kind === 8333 ? event : undefined);

  const pollVoteLabel = usePollVoteLabel(event);

  // Celebration effect — same as the feed (see NoteCard): text notes with
  // celebratory words/emojis play a one-shot confetti overlay. On the detail
  // page the note is the focus, so it plays shortly after mount rather than
  // waiting on an intersection observer, and it always plays — deliberately
  // opening a note is an explicit action, so the feed's once-per-session
  // suppression doesn't apply here. It still marks the event celebrated so
  // the feed card won't replay it afterwards.
  const celebration = useMemo(
    () => (event.kind === 1 ? detectCelebration(event.content) : undefined),
    [event],
  );
  const [celebrating, setCelebrating] = useState(false);
  useEffect(() => {
    if (!celebration) return;
    if (prefersReducedMotion()) return;
    // Short delay so the page settles before the confetti drops.
    const arm = setTimeout(() => {
      markCelebrated(event.id);
      setCelebrating(true);
    }, 600);
    return () => clearTimeout(arm);
  }, [celebration, event.id]);
  useEffect(() => {
    if (!celebrating) return;
    const timeout = setTimeout(() => setCelebrating(false), CELEBRATION_DURATION_MS);
    return () => clearTimeout(timeout);
  }, [celebrating]);

  // NIP-19 encoded event identifier for share URLs
  const encodedEventId = useMemo(() => encodeEventAddress(event), [event]);

  const handleShare = useCallback(async () => {
    const url = `${shareOrigin}/${encodedEventId}`;
    const result = await shareOrCopy(url);
    if (result === "copied") toast({ title: intl.formatMessage({ id: 'postDetail.linkCopied', defaultMessage: 'Link copied to clipboard' }) });
  }, [encodedEventId, shareOrigin, intl]);

  // Kind detection — mirrors NoteCard
  const isVine = event.kind === 34236;
  const isPoll = event.kind === 1068;
  const isPollVote = event.kind === 1018;
  const isGeocache = event.kind === 37516;
  const isFoundLog = event.kind === 7516;
  const isColor = event.kind === 3367;
  const isSno = event.kind === SNO_KIND;
  const isOcarinaSong = event.kind === OCARINA_SONG_KIND;
  const isBirdDetection = event.kind === 2473;
  const isBirdex = event.kind === 12473;
  const isConstellation = event.kind === 30621;
  const isPeopleList = event.kind === 3 || event.kind === 30000 || event.kind === 39089;
  const isRelayList = event.kind === 10002;
  const isExternalIdentities = event.kind === EXTERNAL_IDENTITIES_KIND;
  const isTorrent = event.kind === TORRENT_KIND;
  const isEmojiPack = event.kind === 30030;
  const isArticle = event.kind === 30023;
  const isClassifiedListing = event.kind === CLASSIFIED_LISTING_KIND;
  const isPublication = PUBLICATION_KINDS.has(event.kind);
  const isMagicDeck = event.kind === 37381;
  const isFileMetadata = event.kind === 1063;
  const isTheme = event.kind === 36767 || event.kind === 16767;
  const isVoiceMessage = event.kind === 1222 || event.kind === 1244;
  const isReaction = event.kind === 7;
  const isRepost = event.kind === 6 || event.kind === 16;
  const isPhoto = event.kind === 20;
  const isVideo = event.kind === 21 || event.kind === 22 || event.kind === 34235;
  const isCommunity = event.kind === 34550;
  const isGitRepo = event.kind === 30617;
  const isRepoState = event.kind === 30618;
  const isPatch = event.kind === 1617;
  const isPullRequest = event.kind === 1618;
  const isPrUpdate = event.kind === 1619;
  const isIssue = event.kind === 1621;
  const isGitStatus = event.kind >= 1630 && event.kind <= 1633;
  const isCustomNip = event.kind === 30817;
  const isNsite = isNsiteKind(event.kind);
  const isSoftwareApp = event.kind === 32267;
  const isSoftwareRelease = event.kind === 30063;
  const isSoftwareAsset = event.kind === 3063;
  const isAppHandler = event.kind === 31990;
  const isEncryptedDM = event.kind === 4;
  const isLetter = event.kind === 8211;
  const isLoveList = event.kind === LOVE_LIST_KIND;
  const isTop8 = event.kind === TOP8_KIND;
  const isHighlight = event.kind === 9802;
  const isTarotReading = event.kind === TAROT_READING_KIND;
  const isWebBookmark = event.kind === 39701;
  const isStatus = event.kind === 30315;
  const isRoom = event.kind === 30312 || event.kind === 30313;
  const isAttestation = event.kind === ATTESTATION_KIND;
  const isReport = event.kind === REPORT_KIND;
  const isCampaign = event.kind === 33863;
  const isQuiz = event.kind === QUIZ_KIND;
  const isQuizResult = event.kind === QUIZ_RESULT_KIND;
  const isVanish = event.kind === VANISH_KIND;
  const isZap = event.kind === 9735;
  const isOnchainZap = event.kind === 8333;
  const isProfile = event.kind === 0;
  const isBlobbiState = event.kind === 31124;
  const isBadgeAward = event.kind === BADGE_AWARD_KIND;
  const isDevKind = isGitRepo || isRepoState || isPatch || isPullRequest || isPrUpdate || isIssue || isGitStatus || isCustomNip || isNsite;
  const isTextNote =
    !isVine &&
    !isPoll &&
    !isPollVote &&
    !isGeocache &&
    !isFoundLog &&
    !isColor &&
    !isSno &&
    !isOcarinaSong &&
    !isBirdDetection &&
    !isConstellation &&
    !isPeopleList &&
    !isRelayList &&
    !isExternalIdentities &&
    !isTorrent &&
    !isEmojiPack &&
    !isArticle &&
    !isClassifiedListing &&
    !isPublication &&
    !isMagicDeck &&
    !isFileMetadata &&
    !isTheme &&
    !isVoiceMessage &&
    !isReaction &&
    !isRepost &&
    !isPhoto &&
    !isVideo &&
    !isCommunity &&
    !isDevKind &&
    !isSoftwareApp &&
    !isSoftwareRelease &&
    !isSoftwareAsset &&
    !isAppHandler &&
    !isEncryptedDM &&
    !isLetter &&
    !isLoveList &&
    !isTop8 &&
    !isHighlight &&
    !isTarotReading &&
    !isWebBookmark &&
    !isStatus &&
    !isRoom &&
    !isAttestation &&
    !isReport &&
    !isCampaign &&
    !isQuiz &&
    !isQuizResult &&
    !isVanish &&
    !isZap &&
    !isOnchainZap &&
    !isProfile &&
    !isBlobbiState &&
    !isBadgeAward;

  // Unknown kinds land in the `isTextNote` branch (negation of every known flag
  // above). For anything other than real text-note kinds (1 / 11 / 1111, plus
  // 1311 live chat and 2004 NIP-35 torrent comments) we render a NIP-31
  // fallback instead of treating arbitrary content as kind 1.
  const isUnknownKind =
    isTextNote && event.kind !== 1 && event.kind !== 11 && event.kind !== 1111 && event.kind !== 1311 && event.kind !== TORRENT_COMMENT_KIND;

  // Zaps aren't read here. Passing no author skips zap verification, which
  // would fetch the author's LNURL on every view.
  const { data: interactions, dataUpdatedAt: interactionsUpdatedAt } = useEventInteractions(event.id, undefined);
  const { format: formatMoney } = useFormatMoney();

  // Derive top 3 reaction emojis from actual interaction events (NIP-85 doesn't provide these)
  const topEmojis = useMemo<ResolvedEmoji[]>(() => {
    if (!interactions?.reactions.length) return [];

    const emojiCounts = new Map<
      string,
      { emoji: ResolvedEmoji; count: number }
    >();
    for (const r of interactions.reactions) {
      if (isMuted(r.event)) continue;
      const key = r.emoji;
      const existing = emojiCounts.get(key);
      if (existing) {
        existing.count++;
      } else {
        const resolved: ResolvedEmoji =
          isCustomEmoji(key) && r.emojiUrl
            ? { content: key, url: r.emojiUrl, name: key.slice(1, -1) }
            : { content: key };
        emojiCounts.set(key, { emoji: resolved, count: 1 });
      }
    }

    return Array.from(emojiCounts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .map((e) => e.emoji);
  }, [interactions?.reactions, isMuted]);

  // Kind 1 events use NIP-10 replies (kind 1); all other events use NIP-22 comments (kind 1111).
  // For kind 1111 events, we reconstruct the original root from uppercase tags so useComments
  // fetches the full comment tree, then extract replies to this specific comment.
  const isKind1 = event.kind === 1;
  const isComment = event.kind === 1111;

  const commentRoot = useMemo<
    NostrEvent | URL | `#${string}` | undefined
  >(() => {
    if (isKind1) return undefined;
    if (!isComment) return event; // non-kind-1 root event — use directly

    // Reconstruct the original root from the comment's uppercase tags
    const K = event.tags.find(([n]) => n === "K")?.[1];
    const P = event.tags.find(([n]) => n === "P")?.[1];
    const A = event.tags.find(([n]) => n === "A")?.[1];
    const E = event.tags.find(([n]) => n === "E")?.[1];
    const I = event.tags.find(([n]) => n === "I")?.[1];

    // External content root (URL or hashtag identifier)
    if (I) {
      if (K === "#") {
        return I as `#${string}`;
      }
      try {
        return new URL(I);
      } catch {
        // If it's not a valid URL, treat as a hashtag-style identifier
        return I as `#${string}`;
      }
    }

    const rootKind = K ? parseInt(K, 10) : 0;
    const rootPubkey = P ?? "";

    // Root coordinates: prefer the uppercase A tag, but fall back to the
    // lowercase a parent tag — some clients omit A and reference an
    // addressable root only via E + a (identical for top-level comments).
    const addrValue = A ?? event.tags.find(([n]) => n === "a")?.[1];

    if (addrValue) {
      const parsedAddr = parseAddr(addrValue);
      const dValue = parsedAddr?.identifier ?? "";
      return {
        id: E ?? "",
        kind: rootKind || (parsedAddr?.kind ?? 0),
        pubkey: rootPubkey || (parsedAddr?.pubkey ?? ""),
        content: "",
        created_at: 0,
        sig: "",
        tags: [["d", dValue]],
      };
    }

    return {
      id: E ?? "",
      kind: rootKind,
      pubkey: rootPubkey,
      content: "",
      created_at: 0,
      sig: "",
      tags: [],
    };
  }, [event, isKind1, isComment]);

  // Replies render once a push slide into this page is moving (see useAfterPushSlide).
  const afterPushSlide = useAfterPushSlide();
  // Comments fetch their `#e` replies too: the root's comment tree misses
  // NIP-10 kind 1 replies to a comment, which carry no uppercase root tags.
  const { data: rawReplies, isLoading: kind1RepliesLoading } = useReplies(
    isKind1 || isComment ? event.id : undefined,
  );
  // Geocache listings thread their kind 7516 found logs (NIP-GC) alongside
  // NIP-22 comment logs — both reference the cache with a lowercase `a` tag.
  const { data: commentsData, isLoading: commentsLoading } = useComments(
    commentRoot,
    COMMENTS_LIMIT,
    event.kind === 37516 ? [7516] : undefined,
  );

  // Zaps that carry a comment surface inline as replies under the post
  // (Lightning kind 9735 + verified on-chain kind 8333).
  const { data: lightningZapReplies, isLoading: zapRepliesLoading } = useZapReplies(event);
  const { zaps: onchainZaps } = useOnchainZaps(event);

  // Hold replies up to 1s for zap comments, so they don't land mid-list.
  const textRepliesLoading = isKind1
    ? kind1RepliesLoading
    : commentsLoading || (isComment && kind1RepliesLoading);
  const [zapWaitOverFor, setZapWaitOverFor] = useState<string>();
  useEffect(() => {
    if (textRepliesLoading || !zapRepliesLoading) return;
    const timer = setTimeout(() => setZapWaitOverFor(event.id), 1000);
    return () => clearTimeout(timer);
  }, [textRepliesLoading, zapRepliesLoading, event.id]);
  const repliesLoading = textRepliesLoading || (zapRepliesLoading && zapWaitOverFor !== event.id);

  const zapReplyNodes = useMemo((): ReplyNode[] => {
    const nodes: ReplyNode[] = [];
    const seen = new Set<string>();

    for (const zap of lightningZapReplies ?? []) {
      if (seen.has(zap.id)) continue;
      // Mute by the zap sender, not the LNURL provider that signs the receipt.
      const sender = extractZapSender(zap);
      if (isMuted({ ...zap, pubkey: sender || zap.pubkey, content: extractZapMessage(zap) })) continue;
      seen.add(zap.id);
      nodes.push({ event: zap, children: [] });
    }

    for (const oz of onchainZaps) {
      if (!oz.comment.trim()) continue;
      if (seen.has(oz.event.id)) continue;
      if (isMuted(oz.event)) continue;
      seen.add(oz.event.id);
      nodes.push({ event: oz.event, children: [] });
    }

    return nodes;
  }, [lightningZapReplies, onchainZaps, isMuted]);

  const replies = useMemo(() => {
    let source = isKind1 ? rawReplies : commentsData?.allComments;
    if (isComment && source && rawReplies) {
      source = [...new Map([...source, ...rawReplies].map((r) => [r.id, r])).values()];
    }
    if (!source) return source;
    return source.filter((r) => !isMuted(r));
  }, [isKind1, isComment, rawReplies, commentsData?.allComments, isMuted]);

  // Reply-flood detection over the whole (mute-filtered) reply batch: a
  // near-duplicate pitch echoed across a crowd of pubkeys, or hammered by one.
  // A DISPLAY hint only — the flagged replies collapse into one expandable row
  // (below), nothing is dropped. Self and follows are never flagged.
  const floodedIds = useMemo(
    () => (replies ? floodIds(replies) : new Set<string>()),
    [replies, floodIds],
  );

  // Link replies from outside the reader's web of trust fold under a row of
  // their own: reply spam is a link from a key nobody they know follows. A
  // stranger's plain words still show, and so does a link reply that the
  // post's author or someone trusted has answered. See `untrustedLinks.ts`.
  const untrustedIds = useMemo(() => {
    if (!replies || !isTrusted) return new Set<string>();
    const ids = untrustedLinkIds(replies, {
      isTrusted,
      vouchers: new Set([event.pubkey]),
      parentOf: (r) => (COMMENT_KINDS.has(r.kind) ? r.tags.find(([n]) => n === "e")?.[1] : getParentEventId(r)),
    });
    for (const id of floodedIds) ids.delete(id);
    return ids;
  }, [replies, isTrusted, event.pubkey, floodedIds]);

  // Build the text-reply roots (NIP-10 for kind 1, NIP-22 comments otherwise).
  const buildTextReplyRoots = useCallback((): ReplyNode[] => {
    if (!replies || replies.length === 0) return [];

    if (isKind1) {
      // Kind 1: use NIP-10 parent detection via e-tag markers
      const childrenMap = new Map<string, NostrEvent[]>();
      const directReplies: NostrEvent[] = [];

      for (const r of replies) {
        if (!isReplyEvent(r)) continue;
        const parentId = getParentEventId(r);
        if (!parentId || parentId === event.id) {
          directReplies.push(r);
        } else {
          const siblings = childrenMap.get(parentId) || [];
          siblings.push(r);
          childrenMap.set(parentId, siblings);
        }
      }

      const buildNode = (ev: NostrEvent): ReplyNode => {
        const allChildren = childrenMap.get(ev.id) ?? [];
        if (allChildren.length <= 1) {
          return {
            event: ev,
            children: allChildren.map((c) => buildNode(c)),
          };
        }
        const [first, ...rest] = allChildren;
        return {
          event: ev,
          children: [buildNode(first)],
          hiddenChildren: rest.map((c) => buildNode(c)),
        };
      };
      return directReplies.map((r) => buildNode(r));
    }

    if (isComment) {
      // Replies to a comment mix NIP-22 comments (parent is the `e` tag) with
      // NIP-10 notes (parent follows the e-tag markers), so thread each by its
      // own convention.
      const childrenMap = new Map<string, NostrEvent[]>();
      for (const r of replies) {
        const parentId = COMMENT_KINDS.has(r.kind)
          ? r.tags.find(([n]) => n === "e")?.[1]
          : getParentEventId(r);
        if (!parentId) continue;
        const siblings = childrenMap.get(parentId) || [];
        siblings.push(r);
        childrenMap.set(parentId, siblings);
      }
      for (const siblings of childrenMap.values()) {
        siblings.sort((a, b) => a.created_at - b.created_at);
      }

      const buildNode = (ev: NostrEvent): ReplyNode => {
        const allChildren = childrenMap.get(ev.id) ?? [];
        if (allChildren.length <= 1) {
          return {
            event: ev,
            children: allChildren.map((c) => buildNode(c)),
          };
        }
        const [first, ...rest] = allChildren;
        return {
          event: ev,
          children: [buildNode(first)],
          hiddenChildren: rest.map((c) => buildNode(c)),
        };
      };
      return (childrenMap.get(event.id) ?? []).map((r) => buildNode(r));
    }

    // Non-kind-1 root: use NIP-22 comment structure
    const buildNode = (ev: NostrEvent): ReplyNode => {
      const allChildren = commentsData?.getDirectReplies(ev.id) ?? [];
      if (allChildren.length <= 1) {
        return {
          event: ev,
          children: allChildren.map((c) => buildNode(c)),
        };
      }
      const [first, ...rest] = allChildren;
      return {
        event: ev,
        children: [buildNode(first)],
        hiddenChildren: rest.map((c) => buildNode(c)),
      };
    };

    const topLevel = commentsData?.topLevelComments ?? [];
    const filtered = topLevel.filter((r) => !isMuted(r));
    return [...filtered].sort((a, b) => a.created_at - b.created_at).map((r) => buildNode(r));
  }, [isKind1, isComment, replies, event.id, commentsData, isMuted]);

  // Weave zaps that carry a comment in among the text replies, ordered
  // oldest-first alongside everything else.
  const textReplyRoots = useMemo(buildTextReplyRoots, [buildTextReplyRoots]);
  const replyTree = useMemo((): ReplyNode[] => {
    if (zapReplyNodes.length === 0) return textReplyRoots;
    return [...textReplyRoots, ...zapReplyNodes].sort(
      (a, b) => a.event.created_at - b.event.created_at,
    );
  }, [textReplyRoots, zapReplyNodes]);

  // Count the thread and interactions loaded here rather than trust the
  // provider's tallies (see useLiveEventStats).
  const liveCounts = useMemo((): LiveEventCounts | undefined => {
    const counts: LiveEventCounts = { fetchedAt: interactionsUpdatedAt };
    if (!textRepliesLoading) {
      counts.replies = {
        count: countReplyNodes(textReplyRoots),
        truncated: (rawReplies?.length ?? 0) >= REPLIES_LIMIT ||
          (commentsData?.allComments.length ?? 0) >= COMMENTS_LIMIT,
      };
    }
    if (interactions) {
      counts.reposts = { count: interactions.reposts.length, truncated: interactions.truncated.reposts };
      counts.reactions = { count: interactions.reactions.length, truncated: interactions.truncated.reactions };
    }
    return counts.replies || counts.reposts ? counts : undefined;
  }, [textRepliesLoading, rawReplies, commentsData?.allComments, textReplyRoots, interactions, interactionsUpdatedAt]);
  const { data: stats } = useLiveEventStats(event, liveCounts);

  // Split off the flood-flagged replies so they render as one collapsed,
  // expandable row beneath the clean thread instead of filling it. Flagged
  // replies are cut out at any depth, with whatever hangs under them: spam
  // that answers each real reply in a thread, rather than the post, would
  // otherwise sit nested under every one of them.
  const { visibleRoots, floodedRoots, untrustedRoots } = useMemo(() => {
    if (floodedIds.size === 0 && untrustedIds.size === 0) {
      return { visibleRoots: replyTree, floodedRoots: [] as ReplyNode[], untrustedRoots: [] as ReplyNode[] };
    }
    const flooded: ReplyNode[] = [];
    const untrusted: ReplyNode[] = [];
    const keep = (nodes: ReplyNode[]): ReplyNode[] => {
      const out: ReplyNode[] = [];
      for (const node of nodes) {
        if (floodedIds.has(node.event.id)) flooded.push(node);
        else if (untrustedIds.has(node.event.id)) untrusted.push(prune(node));
        else out.push(prune(node));
      }
      return out;
    };
    const prune = (node: ReplyNode): ReplyNode => {
      const children = keep(node.children);
      const hidden = node.hiddenChildren ? keep(node.hiddenChildren) : [];
      // The inline chain shows one child; if spam was it, the next real one takes its place.
      const next = children.length === 0 ? hidden.shift() : undefined;
      if (next) children.push(next);
      return hidden.length > 0 ? { event: node.event, children, hiddenChildren: hidden } : { event: node.event, children };
    };
    const visible = keep(replyTree);
    flooded.sort((a, b) => a.event.created_at - b.event.created_at);
    untrusted.sort((a, b) => a.event.created_at - b.event.created_at);
    return { visibleRoots: visible, floodedRoots: flooded, untrustedRoots: untrusted };
  }, [replyTree, floodedIds, untrustedIds]);

  // Seed the NIP-85 stats cache with client-side reply counts for each comment
  // in the thread. NIP-85 may not have stats for kind 1111 events, so this
  // ensures sub-comment counts are visible without extra relay queries.
  const { config } = useAppContext();
  const statsPubkey = config.nip85StatsPubkey;

  useEffect(() => {
    if (!replies || replies.length === 0 || !statsPubkey) return;

    // Count direct replies for each event in the thread
    const replyCounts = new Map<string, number>();
    for (const r of replies) {
      if (isKind1 && !isReplyEvent(r)) continue;
      const parentId = isKind1
        ? getParentEventId(r) ?? event.id
        : COMMENT_KINDS.has(r.kind)
          ? r.tags.find(([n]) => n === 'e')?.[1]
          : getParentEventId(r);
      if (parentId) {
        replyCounts.set(parentId, (replyCounts.get(parentId) ?? 0) + 1);
      }
    }

    // Seed events whose NIP-85 stats cache is empty or shows 0 comments
    for (const [eventId, count] of replyCounts) {
      const existing = queryClient.getQueryData<Nip85EventStats | null>(['nip85-event-stats', eventId, statsPubkey]);
      if (!existing || existing.commentCount === 0) {
        queryClient.setQueryData<Nip85EventStats | null>(['nip85-event-stats', eventId, statsPubkey], (prev) => ({
          commentCount: Math.max(prev?.commentCount ?? 0, count),
          repostCount: prev?.repostCount ?? 0,
          reactionCount: prev?.reactionCount ?? 0,
          zapCount: prev?.zapCount ?? 0,
          zapAmount: prev?.zapAmount ?? 0,
          // Counted from the replies loaded just now, own pending ones included.
          computedAt: Math.floor(Date.now() / 1000),
        }));
      }
    }
  }, [replies, isKind1, event.id, queryClient, statsPubkey]);

  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [interactionsOpen, setInteractionsOpen] = useState(false);
  const [interactionsTab, setInteractionsTab] =
    useState<InteractionTab>("reposts");
  const { user } = useCurrentUser();
  const blobbiCompanion = useMemo(() => isBlobbiState ? parseBlobbiEvent(event) : null, [event, isBlobbiState]);
  const showBlobbiInteract = isBlobbiState
    && !!user
    && user.pubkey !== event.pubkey
    && !!blobbiCompanion?.socialOpen
    && blobbiCompanion?.stage !== 'egg';

  // Blobbi interaction reaction — triggers visual feedback on the card when social action succeeds
  const { state: blobbiReactionState, trigger: triggerBlobbiReaction } = useInteractionReaction();
  const handleBlobbiInteractionSuccess = useCallback((action: InventoryAction) => {
    const mapped = INVENTORY_TO_REACTION[action];
    if (mapped) triggerBlobbiReaction(mapped);
  }, [triggerBlobbiReaction]);

  const parentHints = useMemo(
    () => (isTextNote || isReaction || isRepost || isZap || isOnchainZap || isPollVote ? getParentEventHints(event) : undefined),
    [event, isTextNote, isReaction, isRepost, isZap, isOnchainZap, isPollVote],
  );
  const parentEventId = parentHints?.id;
  const threadRootId = useMemo(
    () => (event.tags.find(([n, , , marker]) => n === "e" && marker === "root") ?? event.tags.find(([n]) => n === "E"))?.[1],
    [event],
  );

  // For kind 1111 comments on external content, extract the I tag for the parent preview
  const externalIdentifier = useMemo(() => {
    if (!isComment) return undefined;
    return event.tags.find(([n]) => n === "I")?.[1];
  }, [event, isComment]);

  // For book reviews (kind 31985) and kind 1 posts that tag a book, extract the ISBN
  // so we can show the book context above the post content.
  const bookIsbn = useMemo(() => {
    if (isComment) return undefined; // comments already handled via externalIdentifier
    return extractISBNFromEvent(event);
  }, [event, isComment]);

  // For kind 1111 comments on a profile (kind 0), extract the pubkey for the profile preview
  const profileRootPubkey = useMemo(() => {
    if (!isComment) return undefined;
    const kTag = event.tags.find(([n]) => n === "K")?.[1];
    if (kTag !== "0") return undefined;
    // Some clients omit the uppercase A root tag; for top-level comments the
    // lowercase a parent tag carries the same coordinates.
    const aTag = (event.tags.find(([n]) => n === "A") ?? event.tags.find(([n]) => n === "a"))?.[1];
    return parseAddr(aTag)?.pubkey;
  }, [event, isComment]);

  // For kind 1111 comments on a community (kind 34550), extract the addr for the community preview
  const communityRootAddr = useMemo(() => {
    if (!isComment) return undefined;
    const kTag = event.tags.find(([n]) => n === "K")?.[1];
    if (kTag !== "34550") return undefined;
    const aTag = (event.tags.find(([n]) => n === "A") ?? event.tags.find(([n]) => n === "a"))?.[1];
    return parseAddr(aTag);
  }, [event, isComment]);

  // For kind 1111 comments on any other addressable event (vines, music, etc.),
  // extract the addr for a generic preview — only if not already handled above.
  // Kind 7516 found logs (NIP-GC) get the same treatment: they reference the
  // geocache they log with a lowercase `a` tag.
  const addrRoot = useMemo(() => {
    if (isFoundLog) {
      const aTagFull = event.tags.find(([n]) => n === "a");
      const parsed = parseAddr(aTagFull?.[1]);
      if (!parsed) return undefined;
      return {
        kind: parsed.kind,
        pubkey: parsed.pubkey,
        identifier: parsed.identifier,
        relayHint: aTagFull?.[2] || undefined,
      };
    }
    if (
      !isComment ||
      externalIdentifier ||
      profileRootPubkey ||
      communityRootAddr
    )
      return undefined;
    // NIP-22 uppercase A holds the addressable root, but some clients omit it
    // and reference the root only via uppercase E + the lowercase a parent tag
    // (identical to the root for top-level comments). Fall back to lowercase.
    const aTagFull = event.tags.find(([n]) => n === "A") ?? event.tags.find(([n]) => n === "a");
    const parsed = parseAddr(aTagFull?.[1]);
    if (!parsed) return undefined;
    // The kind tag matching the used coordinate tag (K for A, k for a) is
    // authoritative — the coordinate's first segment must match, but if it
    // doesn't (or the tag references a different kind by mistake), prefer
    // K/k so the addressable-event preview still resolves. When no kind tag
    // is present, trust the coordinate.
    const kTag = aTagFull?.[0] === "A"
      ? event.tags.find(([n]) => n === "K")?.[1]
      : event.tags.find(([n]) => n === "k")?.[1];
    const kind = kTag ? parseInt(kTag, 10) : parsed.kind;
    if (isNaN(kind)) return undefined;
    return {
      kind,
      pubkey: parsed.pubkey,
      identifier: parsed.identifier,
      // A/a tags may carry a relay hint at position [2] — needed when the
      // root lives outside the user's configured relays.
      relayHint: aTagFull?.[2] || undefined,
    };
  }, [
    event,
    isComment,
    isFoundLog,
    externalIdentifier,
    profileRootPubkey,
    communityRootAddr,
  ]);

  // Keep the focused post pinned while ancestor content loads above it.
  const focusedPostRef = useRef<HTMLElement>(null);
  const ancestorRef = useRef<HTMLDivElement>(null);
  // Not on a return, which puts the page back where it was left
  // (ScrollToTop), nor in the copy of the previous page under a pushed one
  // (BackSwipe): the pin scrolls the window, which there is another page's.
  const isReturn = useArrivedByScrollRestore();
  useEffect(() => {
    if (!parentEventId || !focusedPostRef.current || isReturn) return;

    const post = focusedPostRef.current;
    // The thread above stays in view, up to THREAD_FOCUS_RATIO of the screen,
    // so a short parent isn't scrolled away. The bars keep showing: the app
    // moved the page, not the reader.
    holdChromeUntilUserScroll();

    // Brief highlight pulse so the user can locate the focused post
    post.style.transition = "background-color 0.3s ease";
    post.style.backgroundColor = "hsl(var(--primary) / 0.06)";
    const pulseTimer = setTimeout(() => {
      post.style.backgroundColor = "";
      // Clean up inline styles after transition completes
      setTimeout(() => {
        post.style.transition = "";
      }, 300);
    }, 1500);

    const ancestor = ancestorRef.current;
    if (!ancestor) return () => clearTimeout(pulseTimer);

    // Anchor the post ourselves: native anchoring misses replaced nodes and
    // scrollY 0, WKWebView has none, and both at once would double-correct.
    const root = document.documentElement;
    const prevOverflowAnchor = root.style.overflowAnchor;
    root.style.overflowAnchor = "none";
    // Hold the post at its place, or higher while the thread above is shorter
    // than that, measuring where it actually is rather than tallying the
    // ancestors' resizes: an ancestor that renders long and then collapses can
    // push the scroll past the end of the page, which the browser clamps, and
    // a tally never recovers from the clamp. `min-h-thread-focus` keeps the
    // page tall enough for the post to reach its place. Until the reader
    // scrolls themselves.
    const place = window.innerHeight * THREAD_FOCUS_RATIO;
    let pinned = true;
    const hold = () => {
      if (!pinned) return;
      const top = post.getBoundingClientRect().top;
      const drift = top - Math.min(place, top + window.scrollY);
      if (Math.abs(drift) >= 1) window.scrollBy(0, drift);
    };
    hold();
    const observer = new ResizeObserver(hold);
    observer.observe(ancestor);
    observer.observe(document.body);
    const INPUT_EVENTS = ["wheel", "touchstart", "keydown"] as const;
    const forgive = () => { pinned = false; };
    for (const type of INPUT_EVENTS) window.addEventListener(type, forgive, { capture: true, passive: true });
    return () => {
      observer.disconnect();
      for (const type of INPUT_EVENTS) window.removeEventListener(type, forgive, true);
      root.style.overflowAnchor = prevOverflowAnchor;
      clearTimeout(pulseTimer);
    };
  }, [parentEventId, isReturn]);

  // Extract client from tags
  const clientTag = event.tags.find(([name]) => name === "client");

  const openInteractions = (tab: InteractionTab) => {
    setInteractionsTab(tab);
    setInteractionsOpen(true);
  };

  const interactionQuoteCount = interactions?.quotes.length ?? 0;
  const quoteCount = interactionQuoteCount || (stats?.quotes ?? 0);
  const repostTotal = (stats?.reposts ?? 0) + (stats?.quotes ?? 0);
  const hasStats = !!(
    stats?.reposts ||
    quoteCount ||
    stats?.reactions ||
    stats?.zapCount
  );

  // Shared stats + date row used by the main post layout and the activity-style
  // detail cards (reactions, reposts, zaps, poll votes). Captures closures over
  // `stats`, `quoteCount`, `topEmojis`, `openInteractions`, `clientTag`,
  // and `event` so it can be dropped into any branch.
  const statsAndDateRow = hasStats ? (
    <div className="flex items-center gap-x-3 py-2 sidebar:py-2.5 mt-2 sidebar:mt-3 text-xs sidebar:text-sm text-muted-foreground">
      {stats?.reposts ? (
        <button
          onClick={() => openInteractions("reposts")}
          className="shrink-0 whitespace-nowrap hover:underline transition-colors"
        >
          <FormattedMessage
            id="postDetail.stats.reposts"
            defaultMessage="{count, plural, one {<b>{formatted}</b> Repost} other {<b>{formatted}</b> Reposts}}"
            values={{
              count: stats.reposts,
              formatted: formatNumber(stats.reposts),
              b: (chunks) => <span className="font-bold text-foreground">{chunks}</span>,
            }}
          />
        </button>
      ) : null}
      {quoteCount ? (
        <button
          onClick={() => openInteractions("quotes")}
          className="shrink-0 whitespace-nowrap hover:underline transition-colors"
        >
          <FormattedMessage
            id="postDetail.stats.quotes"
            defaultMessage="{count, plural, one {<b>{formatted}</b> Quote} other {<b>{formatted}</b> Quotes}}"
            values={{
              count: quoteCount,
              formatted: formatNumber(quoteCount),
              b: (chunks) => <span className="font-bold text-foreground">{chunks}</span>,
            }}
          />
        </button>
      ) : null}
      {stats?.reactions ? (
        <button
          onClick={() => openInteractions("reactions")}
          className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 hover:[&>span:first-child]:underline transition-colors"
        >
          <span className="font-bold text-foreground">
            {formatNumber(stats.reactions)}
          </span>
          {topEmojis.length > 0 ? (
            <span className="inline-flex items-center">
              {topEmojis.map((emoji, i) => (
                <RenderResolvedEmoji
                  key={i}
                  emoji={emoji}
                  className="h-4 w-4 object-contain leading-none"
                />
              ))}
            </span>
          ) : (
            intl.formatMessage({ id: 'postDetail.stats.likes', defaultMessage: '{count, plural, one {Like} other {Likes}}' }, { count: stats.reactions })
          )}
        </button>
      ) : null}
      {stats?.zapCount ? (
        <button
          onClick={() => openInteractions("zaps")}
          className="shrink-0 whitespace-nowrap hover:underline transition-colors"
        >
          <FormattedMessage
            id="postDetail.stats.zaps"
            defaultMessage="{count, plural, one {<b>{formatted}</b> Zap} other {<b>{formatted}</b> Zaps}}"
            values={{
              count: stats.zapCount,
              formatted: formatNumber(stats.zapCount),
              b: (chunks) => <span className="font-bold text-foreground">{chunks}</span>,
            }}
          />
        </button>
      ) : null}
      <span className="ml-auto min-w-0 flex items-center gap-1.5">
        {clientTag?.[1] && (
          <>
            <Link
              to={`/client/${encodeURIComponent(clientTag[1])}`}
              className="hover:underline truncate min-w-0"
              onClick={(e) => e.stopPropagation()}
            >
              {clientTag[1]}
            </Link>
            <span className="shrink-0">·</span>
          </>
        )}
        <span className="shrink-0">{formatFullDate(event.created_at, intl)}</span>
      </span>
    </div>
  ) : (
    <div className="py-2 sidebar:py-2.5 mt-2 sidebar:mt-3 text-xs sidebar:text-sm text-muted-foreground flex items-center gap-1.5">
      {clientTag?.[1] && (
        <>
          <Link
            to={`/client/${encodeURIComponent(clientTag[1])}`}
            className="hover:underline truncate min-w-0"
            onClick={(e) => e.stopPropagation()}
          >
            {clientTag[1]}
          </Link>
          <span className="shrink-0">·</span>
        </>
      )}
      <span className="shrink-0">{formatFullDate(event.created_at, intl)}</span>
    </div>
  );

  return (
    <div>
      {/* Content preview for kind 1111 comments: external content, profile, or community */}
      {externalIdentifier && (
        <ExternalContentPreview identifier={externalIdentifier} />
      )}
      {profileRootPubkey && <ProfilePreview pubkey={profileRootPubkey} />}
      {communityRootAddr && <CommunityPreview addr={communityRootAddr} />}
      {/* For nested replies (parentEventId) the ancestor chain below pulls the
          root itself via the top-most comment's A/a tags — rendering addrRoot
          here too would show the root twice. */}
      {addrRoot && !parentEventId && (
        <AddrAncestor
          addr={addrRoot}
          relays={addrRoot.relayHint ? [addrRoot.relayHint] : undefined}
        />
      )}

      {/* Book context for reviews (kind 31985) and posts that tag a book */}
      {bookIsbn && <ExternalContentPreview identifier={`isbn:${bookIsbn}`} />}

      {/* Ancestor thread chain if this is a reply */}
      {parentHints && (
        <div ref={ancestorRef}>
          <AncestorThread
            parent={parentHints}
            rootId={threadRootId}
            collapseAfter={isReaction || isRepost || isZap || isOnchainZap || isPollVote ? 0 : undefined}
          />
        </div>
      )}

      {/* The focused post and everything below it. In a thread it's at least
          a screen tall (min-h-thread-focus), so the post can always be pinned
          under the top bar, however little follows it or whatever stops
          loading below it. */}
      <div className={cn(parentHints && "min-h-thread-focus")}>
      {/* Reaction event — compact activity-style card */}
      {isReaction && (
        <article ref={focusedPostRef} className="px-4 pt-3 pb-0">
          <div className="flex items-center gap-3">
            {/* Reaction emoji bubble — size-10 matches the threaded ancestor avatar column */}
            <div className="flex items-center justify-center size-10 rounded-full bg-pink-500/10 shrink-0 text-xl leading-none">
              <ReactionEmoji
                content={event.content}
                tags={event.tags}
                pubkey={event.pubkey}
                className="h-6 w-6 object-contain"
              />
            </div>

            {/* Author + "reacted" label — single line */}
            <div className="flex items-center gap-2 flex-1 min-w-0">
              {author.isLoading ? (
                <>
                  <Skeleton className="size-6 rounded-full shrink-0" />
                  <Skeleton className="h-4 w-28" />
                </>
              ) : (
                <>
                  <ProfileHoverCard pubkey={event.pubkey} asChild>
                    <Link to={profileUrl} className="shrink-0">
                      <Avatar shape={avatarShape} className="size-6">
                        <AvatarImage
                          src={metadata?.picture}
                          imeta={author.data?.imeta?.picture}
                          alt={displayName}
                        />
                        <AvatarFallback className="bg-primary/20 text-primary text-[10px]">
                          {displayName[0]?.toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                    </Link>
                  </ProfileHoverCard>
                  <ProfileHoverCard pubkey={event.pubkey} asChild>
                    <Link
                      to={profileUrl}
                      className="font-bold text-sm hover:underline truncate"
                    >
                      {author.data?.event ? (
                        <EmojifiedText tags={author.data.event.tags}>
                          {displayName}
                        </EmojifiedText>
                      ) : (
                        displayName
                      )}
                    </Link>
                  </ProfileHoverCard>
                  <span className="text-sm text-muted-foreground">
                    <FormattedMessage id="postDetail.activity.reacted" defaultMessage="reacted" />
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Custom-emoji attribution — name the pack this reaction's emoji came
              from and let the viewer add it. Renders nothing for unicode
              reactions or packs we can't resolve. */}
          {(() => {
            const resolved = resolveReactionEmoji(event);
            if (!resolved?.url) return null;
            return (
              <EmojiSourceFooter
                url={resolved.url}
                name={resolved.name}
                authorPubkey={event.pubkey}
                className="mt-2 object-card px-3 py-2.5"
              />
            );
          })()}

          {/* Stats + date row */}
          {statsAndDateRow}

          <PostActionBar
            event={event}
            stats={stats}
            onReply={() => setReplyOpen(true)}
            onMore={() => setMoreMenuOpen(true)}
            className="-mx-4 px-4"
          />

          <NoteMoreMenu
            event={event}
            open={moreMenuOpen}
            onOpenChange={setMoreMenuOpen}
          />
          <ReplyComposeModal
            event={event}
            open={replyOpen}
            onOpenChange={setReplyOpen}
          />
          <InteractionsModal
            target={event}
            open={interactionsOpen}
            onOpenChange={setInteractionsOpen}
            initialTab={interactionsTab}
          />
        </article>
      )}

      {/* Repost event (kind 6 / 16) — compact activity-style card */}
      {isRepost && (
        <article ref={focusedPostRef} className="px-4 pt-3 pb-0">
          <div className="flex items-center gap-3">
            {/* Repost icon bubble — size-10 matches the threaded ancestor avatar column */}
            <div className="flex items-center justify-center size-10 rounded-full bg-accent/10 shrink-0">
              <RepostIcon className="size-5 text-accent" />
            </div>

            {/* Author + "reposted" label — single line */}
            <div className="flex items-center gap-2 flex-1 min-w-0">
              {author.isLoading ? (
                <>
                  <Skeleton className="size-6 rounded-full shrink-0" />
                  <Skeleton className="h-4 w-28" />
                </>
              ) : (
                <>
                  <ProfileHoverCard pubkey={event.pubkey} asChild>
                    <Link to={profileUrl} className="shrink-0">
                      <Avatar shape={avatarShape} className="size-6">
                        <AvatarImage
                          src={metadata?.picture}
                          imeta={author.data?.imeta?.picture}
                          alt={displayName}
                        />
                        <AvatarFallback className="bg-primary/20 text-primary text-[10px]">
                          {displayName[0]?.toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                    </Link>
                  </ProfileHoverCard>
                  <ProfileHoverCard pubkey={event.pubkey} asChild>
                    <Link
                      to={profileUrl}
                      className="font-bold text-sm hover:underline truncate"
                    >
                      {author.data?.event ? (
                        <EmojifiedText tags={author.data.event.tags}>
                          {displayName}
                        </EmojifiedText>
                      ) : (
                        displayName
                      )}
                    </Link>
                  </ProfileHoverCard>
                  <span className="text-sm text-muted-foreground">
                    <FormattedMessage id="postDetail.activity.reposted" defaultMessage="reposted" />
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Stats + date row */}
          {statsAndDateRow}

          <PostActionBar
            event={event}
            stats={stats}
            onReply={() => setReplyOpen(true)}
            onMore={() => setMoreMenuOpen(true)}
            className="-mx-4 px-4"
          />

          <NoteMoreMenu
            event={event}
            open={moreMenuOpen}
            onOpenChange={setMoreMenuOpen}
          />
          <ReplyComposeModal
            event={event}
            open={replyOpen}
            onOpenChange={setReplyOpen}
          />
          <InteractionsModal
            target={event}
            open={interactionsOpen}
            onOpenChange={setInteractionsOpen}
            initialTab={interactionsTab}
          />
        </article>
      )}

      {/* Kind 9735 — Zap receipt: mirrors reaction card layout exactly */}
      {isZap && <ZapReceiptGate receipt={event} fallback={<UnverifiedZapNotice className="px-4 py-3" />}>{(() => {
        const zapAmountSats = Math.floor(extractZapAmount(event) / 1000);
        const zapMsg = extractZapMessage(event);
        return (
          <article ref={focusedPostRef} className="px-4 pt-3 pb-0">
            <div className="flex items-center gap-3">
              {/* Zap icon bubble — same size/position as reaction emoji bubble */}
              <div className="flex items-center justify-center size-10 rounded-full bg-amber-500/10 shrink-0">
                <Zap className="size-5 text-amber-500 fill-amber-500" />
              </div>

              {/* Sender + "zapped" + amount — identical structure to reaction row */}
              <div className="flex items-center gap-2 flex-1 min-w-0">
                {zapSenderAuthor.isLoading ? (
                  <>
                    <Skeleton className="size-6 rounded-full shrink-0" />
                    <Skeleton className="h-4 w-28" />
                  </>
                ) : (
                  <>
                    {zapSenderPubkeyRaw && (
                      <ProfileHoverCard pubkey={zapSenderPubkeyRaw} asChild>
                        <Link to={zapSenderProfileUrl} className="shrink-0">
                          <Avatar shape={zapSenderShape} className="size-6">
                            <AvatarImage src={zapSenderMeta?.picture} imeta={zapSenderAuthor.data?.imeta?.picture} alt={zapSenderDisplayName} />
                            <AvatarFallback className="bg-primary/20 text-primary text-[10px]">
                              {zapSenderDisplayName[0]?.toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                        </Link>
                      </ProfileHoverCard>
                    )}
                    {zapSenderPubkeyRaw && (
                      <ProfileHoverCard pubkey={zapSenderPubkeyRaw} asChild>
                        <Link to={zapSenderProfileUrl} className="font-bold text-sm hover:underline truncate">
                          {zapSenderAuthor.data?.event ? (
                            <EmojifiedText tags={zapSenderAuthor.data.event.tags}>{zapSenderDisplayName}</EmojifiedText>
                          ) : zapSenderDisplayName}
                        </Link>
                      </ProfileHoverCard>
                    )}
                    <span className="text-sm text-muted-foreground">
                      <FormattedMessage id="postDetail.activity.zapped" defaultMessage="zapped" />
                    </span>
                    {zapAmountSats > 0 && (
                      <span className="text-sm font-semibold text-amber-500 shrink-0">
                        {formatMoney(zapAmountSats)}
                      </span>
                    )}
                    <UnverifiedZapMark />
                  </>
                )}
              </div>
            </div>

            {zapMsg && (
              <p className="text-sm text-muted-foreground italic pl-[52px]">"{zapMsg}"</p>
            )}

            {/* Stats + date row */}
            {statsAndDateRow}

            <PostActionBar
              event={event}
              stats={stats}
              onReply={() => setReplyOpen(true)}
              onMore={() => setMoreMenuOpen(true)}
              className="-mx-4 px-4"
            />

            <NoteMoreMenu event={event} open={moreMenuOpen} onOpenChange={setMoreMenuOpen} />
            <ReplyComposeModal event={event} open={replyOpen} onOpenChange={setReplyOpen} />
            <InteractionsModal target={event} open={interactionsOpen} onOpenChange={setInteractionsOpen} initialTab={interactionsTab} />
          </article>
        );
      })()}</ZapReceiptGate>}

      {/* Kind 8333 — On-chain zap: render the same shape as the 9735 zap
          card above. The two rails look intentionally identical so readers
          don't have to reason about Lightning vs. on-chain; a small
          "verifying…" / "unverified" hint is the only tell. */}
      {isOnchainZap && (() => {
        // Only the verified amount is shown, never the self-reported tag:
        // nothing while verifying, nothing (and "unverified") if it fails.
        const amountSats = verifiedOnchainZap?.amountSats ?? 0;
        const isVerifying = verifiedOnchainZap === undefined;
        const failedVerification = verifiedOnchainZap === null;
        const zapMsg = event.content;
        // Multi-recipient batch zap (NIP-BC) — show an avatar stack so the
        // viewer sees who got paid. The single-recipient case is implicit
        // when the zap targets a specific event (the recipient is the
        // event's author) or shown elsewhere for profile-targeted zaps.
        const recipientPubkeys = extractOnchainZapRecipients(event);
        const isMultiRecipient = recipientPubkeys.length > 1;
        // Sender is the author (self-signed, unlike 9735 where the LNURL server signs).
        return (
          <article ref={focusedPostRef} className="px-4 pt-3 pb-0">
            <div className="flex items-center gap-3">
              {/* Amber bolt bubble — identical to the Lightning card. */}
              <div className="flex items-center justify-center size-10 rounded-full bg-amber-500/10 shrink-0">
                <Zap className="size-5 text-amber-500 fill-amber-500" />
              </div>

              <div className="flex items-center gap-2 flex-1 min-w-0 flex-wrap">
                <ProfileHoverCard pubkey={event.pubkey} asChild>
                  <Link to={profileUrl} className="shrink-0">
                    <Avatar shape={avatarShape} className="size-6">
                      <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
                      <AvatarFallback className="bg-primary/20 text-primary text-[10px]">
                        {displayName[0]?.toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                  </Link>
                </ProfileHoverCard>
                <ProfileHoverCard pubkey={event.pubkey} asChild>
                  <Link to={profileUrl} className="font-bold text-sm hover:underline truncate">
                    {author.data?.event ? (
                      <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
                    ) : displayName}
                  </Link>
                </ProfileHoverCard>
                <span className="text-sm text-muted-foreground">
                  {isMultiRecipient ? (
                    <FormattedMessage
                      id="postDetail.activity.zappedPeople"
                      defaultMessage="zapped {count, plural, one {# person} other {# people}}"
                      values={{ count: recipientPubkeys.length }}
                    />
                  ) : (
                    <FormattedMessage id="postDetail.activity.zapped" defaultMessage="zapped" />
                  )}
                </span>
                {amountSats > 0 && (
                  <span className="text-sm font-semibold text-amber-500 shrink-0">
                    {formatMoney(amountSats)}
                  </span>
                )}
                {failedVerification ? (
                  <span className="text-[11px] text-muted-foreground shrink-0">
                    <FormattedMessage id="postDetail.zap.unverified" defaultMessage="· unverified" />
                  </span>
                ) : isVerifying ? (
                  <span className="text-[11px] text-muted-foreground shrink-0">
                    <FormattedMessage id="postDetail.zap.verifying" defaultMessage="· verifying…" />
                  </span>
                ) : null}
              </div>
            </div>

            {isMultiRecipient && (
              <div className="mt-2 pl-[52px]">
                <PeopleAvatarStack pubkeys={recipientPubkeys} size="md" maxVisible={8} />
              </div>
            )}

            {zapMsg && (
              <p className="text-sm text-muted-foreground italic pl-[52px]">&ldquo;{zapMsg}&rdquo;</p>
            )}

            {statsAndDateRow}

            <PostActionBar
              event={event}
              stats={stats}
              onReply={() => setReplyOpen(true)}
              onMore={() => setMoreMenuOpen(true)}
              className="-mx-4 px-4"
            />

            <NoteMoreMenu event={event} open={moreMenuOpen} onOpenChange={setMoreMenuOpen} />
            <ReplyComposeModal event={event} open={replyOpen} onOpenChange={setReplyOpen} />
            <InteractionsModal target={event} open={interactionsOpen} onOpenChange={setInteractionsOpen} initialTab={interactionsTab} />
          </article>
        );
      })()}

      {/* Kind 0 — Profile: show the ProfileCard directly, no action header */}
      {isProfile && (() => {
        const parsedMeta = parseMetadataContent(event.content);
        return (
          <article ref={focusedPostRef} className="px-4 pt-3 pb-0">
            <ProfileCard pubkey={event.pubkey} metadata={parsedMeta} imeta={parseProfileImeta(event.tags, parsedMeta)} gated />

            {/* Date row */}
            <div className="py-2 sidebar:py-2.5 mt-3 text-xs sidebar:text-sm text-muted-foreground">
              {formatFullDate(event.created_at, intl)}
            </div>

            {/* Action buttons */}
            <div className="flex items-center justify-between py-1 border-t border-b border-border -mx-4 px-4">
              <button
                className="flex items-center gap-1.5 p-2 rounded-full text-muted-foreground can-hover:text-primary can-hover:bg-primary/10 action-press"
                title={intl.formatMessage({ id: 'postDetail.action.reply', defaultMessage: 'Reply' })}
                onClick={() => { impactLight(); setReplyOpen(true); }}
              >
                <MessageCircle className="size-5" />
                <AnimatedCount value={stats?.replies ?? 0} className="text-sm" />
              </button>

              <RepostMenu event={event}>
                {(isReposted: boolean) => (
                  <button
                    className={`flex items-center gap-1.5 p-2 rounded-full action-press ${isReposted ? "text-accent can-hover:text-accent/80 can-hover:bg-accent/10" : "text-muted-foreground can-hover:text-accent can-hover:bg-accent/10"}`}
                    title={isReposted ? intl.formatMessage({ id: 'postDetail.action.undoRepost', defaultMessage: 'Undo repost' }) : intl.formatMessage({ id: 'postDetail.action.repost', defaultMessage: 'Repost' })}
                  >
                    <RepostIcon className="size-5" />
                    <AnimatedCount value={repostTotal ?? 0} className="text-sm" />
                  </button>
                )}
              </RepostMenu>

              <ReactionButton
                eventId={event.id}
                eventPubkey={event.pubkey}
                eventKind={event.kind}
                reactedEvent={event}
                reactionCount={stats?.reactions}
              />

              <button
                className="p-2 rounded-full text-muted-foreground can-hover:text-primary can-hover:bg-primary/10 action-press sidebar:hidden"
                title={intl.formatMessage({ id: 'postDetail.action.share', defaultMessage: 'Share' })}
                onClick={handleShare}
              >
                <Share2 className="size-5" />
              </button>

              <button
                className="p-2 rounded-full text-muted-foreground can-hover:text-primary can-hover:bg-primary/10 action-press"
                title={intl.formatMessage({ id: 'postDetail.action.more', defaultMessage: 'More' })}
                onClick={() => setMoreMenuOpen(true)}
              >
                <MoreHorizontal className="size-5" />
              </button>
            </div>

            <NoteMoreMenu event={event} open={moreMenuOpen} onOpenChange={setMoreMenuOpen} />
            <ReplyComposeModal event={event} open={replyOpen} onOpenChange={setReplyOpen} />
            <InteractionsModal
              target={event}
              open={interactionsOpen}
              onOpenChange={setInteractionsOpen}
              initialTab={interactionsTab}
            />
          </article>
        );
      })()}

      {/* Kind 62 — Request to Vanish: dramatic full-width display, no author row */}
      {isVanish && (
        <article ref={focusedPostRef} className="px-4 pt-3 pb-0">
          <VanishEventContent event={event} />

          {/* Date row */}
          <div className="py-2 sidebar:py-2.5 mt-2 sidebar:mt-3 text-xs sidebar:text-sm text-muted-foreground flex items-center gap-1.5">
            <span>{formatFullDate(event.created_at, intl)}</span>
          </div>

          {/* Action buttons — same as standard post detail */}
          <div className="flex items-center justify-between py-1 border-t border-b border-border -mx-4 px-4">
            <button
              className="flex items-center gap-1.5 p-2 rounded-full text-muted-foreground can-hover:text-primary can-hover:bg-primary/10 action-press"
              title={intl.formatMessage({ id: 'postDetail.action.reply', defaultMessage: 'Reply' })}
              onClick={() => { impactLight(); setReplyOpen(true); }}
            >
              <MessageCircle className="size-5" />
              <AnimatedCount value={stats?.replies ?? 0} className="text-sm" />
            </button>

            <RepostMenu event={event}>
              {(isReposted: boolean) => (
                <button
                  className={`flex items-center gap-1.5 p-2 rounded-full action-press ${isReposted ? "text-accent can-hover:text-accent/80 can-hover:bg-accent/10" : "text-muted-foreground can-hover:text-accent can-hover:bg-accent/10"}`}
                  title={isReposted ? intl.formatMessage({ id: 'postDetail.action.undoRepost', defaultMessage: 'Undo repost' }) : intl.formatMessage({ id: 'postDetail.action.reposts', defaultMessage: 'Reposts' })}
                >
                  <RepostIcon className="size-5" />
                  <AnimatedCount value={repostTotal ?? 0} className="text-sm" />
                </button>
              )}
            </RepostMenu>

            <ReactionButton
              eventId={event.id}
              eventPubkey={event.pubkey}
              eventKind={event.kind}
              reactedEvent={event}
              reactionCount={stats?.reactions}
            />

            <button
              className="p-2 rounded-full text-muted-foreground can-hover:text-primary can-hover:bg-primary/10 action-press sidebar:hidden"
              title={intl.formatMessage({ id: 'postDetail.action.share', defaultMessage: 'Share' })}
              onClick={handleShare}
            >
              <Share2 className="size-5" />
            </button>

            <button
              className="p-2 rounded-full text-muted-foreground can-hover:text-primary can-hover:bg-primary/10 action-press"
              title={intl.formatMessage({ id: 'postDetail.action.more', defaultMessage: 'More' })}
              onClick={() => setMoreMenuOpen(true)}
            >
              <MoreHorizontal className="size-5" />
            </button>
          </div>

          <NoteMoreMenu
            event={event}
            open={moreMenuOpen}
            onOpenChange={setMoreMenuOpen}
          />
          <ReplyComposeModal
            event={event}
            open={replyOpen}
            onOpenChange={setReplyOpen}
          />
          <InteractionsModal
            target={event}
            open={interactionsOpen}
            onOpenChange={setInteractionsOpen}
            initialTab={interactionsTab}
          />
        </article>
      )}

      {/* Kind 1018 — Poll vote: compact activity-style card */}
      {isPollVote && (
        <div ref={focusedPostRef as React.RefObject<HTMLDivElement>}>
          <ActivityCard
            className="border-b-0 pb-0"
            icon={
              <ProfileHoverCard pubkey={event.pubkey} asChild>
                <Link to={profileUrl} className="shrink-0">
                  <Avatar shape={avatarShape} className="size-10">
                    <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
                    <AvatarFallback className="bg-primary/20 text-primary text-sm">{displayName[0]?.toUpperCase()}</AvatarFallback>
                  </Avatar>
                </Link>
              </ProfileHoverCard>
            }
            actorRow={
              <div className="flex items-center gap-1.5">
                <ProfileHoverCard pubkey={event.pubkey} asChild>
                  <Link to={profileUrl} className="font-bold text-sm hover:underline truncate">
                    {author.data?.event ? <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText> : displayName}
                  </Link>
                </ProfileHoverCard>
                <span className="text-sm text-muted-foreground shrink-0">
                  <FormattedMessage id="postDetail.activity.voted" defaultMessage="voted" />
                </span>
              </div>
            }
          >
            {pollVoteLabel && <p className="text-sm font-semibold mt-0.5 truncate">{pollVoteLabel}</p>}
          </ActivityCard>
          <div className="px-4">
            {/* Stats + date row */}
            {statsAndDateRow}
          </div>
          <PostActionBar
            event={event}
            stats={stats}
            onReply={() => setReplyOpen(true)}
            onMore={() => setMoreMenuOpen(true)}
            className="mx-4"
          />
          <NoteMoreMenu event={event} open={moreMenuOpen} onOpenChange={setMoreMenuOpen} />
          <ReplyComposeModal event={event} open={replyOpen} onOpenChange={setReplyOpen} />
          <InteractionsModal
            target={event}
            open={interactionsOpen}
            onOpenChange={setInteractionsOpen}
            initialTab={interactionsTab}
          />
        </div>
      )}

      {/* Main post — expanded Ditto-style view */}
      {!isReaction && !isRepost && !isVanish && !isZap && !isOnchainZap && !isProfile && !isPollVote && (
        <article
          ref={focusedPostRef}
          className={cn(
            "relative px-4 pt-3 pb-0",
            // Clip confetti to the card only while it plays — overflow-hidden
            // is not part of this article's normal layout.
            celebrating && "overflow-hidden",
          )}
        >
          {celebrating && celebration && <CelebrationOverlay variant={celebration} createdAt={event.created_at} />}
          {/* Kind action header for app handlers */}
          {isAppHandler && (
            <EventActionHeader pubkey={event.pubkey} icon={Package} action={publishedAtAction(event, {
              created: intl.formatMessage({ id: "noteCard.header.app.published", defaultMessage: "published an app" }),
              updated: intl.formatMessage({ id: "noteCard.header.app.updated", defaultMessage: "updated an app" }),
              fallback: intl.formatMessage({ id: "noteCard.header.app.published", defaultMessage: "published an app" }),
            })} />
          )}
          {isSoftwareApp && (
            <EventActionHeader pubkey={event.pubkey} icon={Package} action={publishedAtAction(event, {
              created: intl.formatMessage({ id: "noteCard.header.softwareApp.published", defaultMessage: "published a software app" }),
              updated: intl.formatMessage({ id: "noteCard.header.softwareApp.updated", defaultMessage: "updated a software app" }),
              fallback: intl.formatMessage({ id: "noteCard.header.softwareApp.published", defaultMessage: "published a software app" }),
            })} />
          )}
          {isSoftwareRelease && (
            <EventActionHeader pubkey={event.pubkey} icon={Package} action={publishedAtAction(event, {
              created: intl.formatMessage({ id: "noteCard.header.softwareRelease.published", defaultMessage: "published a software release" }),
              updated: intl.formatMessage({ id: "noteCard.header.softwareRelease.updated", defaultMessage: "updated a software release" }),
              fallback: intl.formatMessage({ id: "noteCard.header.softwareRelease.published", defaultMessage: "published a software release" }),
            })} />
          )}
          {isSoftwareAsset && (
            <EventActionHeader pubkey={event.pubkey} icon={Package} action={intl.formatMessage({ id: "noteCard.header.softwareAsset", defaultMessage: "published a software asset" })} />
          )}
          {isNsite && (
            <EventActionHeader pubkey={event.pubkey} icon={Rocket} action={publishedAtAction(event, {
              created: "created",
              updated: "updated",
              fallback: "created",
            }) === "updated" ? (
              <FormattedMessage id="noteCard.header.nsite.redeployed" defaultMessage="redeployed an <noun>nsite</noun>" values={{ noun: (chunks) => <ActionNounLink to="/development">{chunks}</ActionNounLink> }} />
            ) : (
              <FormattedMessage id="noteCard.header.nsite.deployed" defaultMessage="deployed an <noun>nsite</noun>" values={{ noun: (chunks) => <ActionNounLink to="/development">{chunks}</ActionNounLink> }} />
            )} />
          )}
          {isBirdDetection && (
            <EventActionHeader pubkey={event.pubkey} icon={Bird} action={<FormattedMessage id="noteCard.header.bird" defaultMessage="heard a <noun>bird</noun>" values={{ noun: (chunks) => <>{chunks}</> }} />} />
          )}
          {isConstellation && (
            <EventActionHeader pubkey={event.pubkey} icon={Stars} action={publishedAtAction(event, {
              created: "created",
              updated: "updated",
              fallback: "created",
            }) === "updated" ? (
              <FormattedMessage id="noteCard.header.constellation.redrew" defaultMessage="redrew a <noun>constellation</noun>" values={{ noun: (chunks) => <>{chunks}</> }} />
            ) : (
              <FormattedMessage id="noteCard.header.constellation.drew" defaultMessage="drew a <noun>constellation</noun>" values={{ noun: (chunks) => <>{chunks}</> }} />
            )} />
          )}
          {isFoundLog && (
            <EventActionHeader pubkey={event.pubkey} icon={ChestIcon} action={<FormattedMessage id="noteCard.header.treasure.found" defaultMessage="found a <noun>treasure</noun>" values={{ noun: (chunks) => <ActionNounLink to="/treasures">{chunks}</ActionNounLink> }} />} />
          )}

          {/* Author row */}
          <div className="flex items-center gap-3">
            {author.isLoading ? (
              <>
                <Skeleton className="size-11 rounded-full shrink-0" />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-3 w-36" />
                </div>
              </>
            ) : (
              <>
                <ProfileHoverCard pubkey={event.pubkey} asChild>
                  <Link to={profileUrl} className="relative shrink-0">
                    <Avatar shape={avatarShape} className="size-11">
                      <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
                      <AvatarFallback className="bg-primary/20 text-primary text-sm">
                        {displayName[0].toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    {/* Birthday party hat — perched on the author's avatar all day. */}
                    {isAuthorBirthday && (
                      <div className="pointer-events-none absolute -top-3 -right-1.5 z-10 rotate-[18deg]">
                        <PartyHat className="size-8 drop-shadow-sm" pomScale={1.15} />
                      </div>
                    )}
                  </Link>
                </ProfileHoverCard>

                <div className="flex-1 min-w-0">
                  <ProfileHoverCard pubkey={event.pubkey} asChild>
                    <Link
                      to={profileUrl}
                      className="font-bold text-[15px] hover:underline block truncate"
                    >
                      {author.data?.event ? (
                        <EmojifiedText tags={author.data.event.tags}>
                          {displayName}
                        </EmojifiedText>
                      ) : (
                        displayName
                      )}
                    </Link>
                  </ProfileHoverCard>
                  {nip05 && (
                    <Nip05Badge
                      nip05={nip05}
                      pubkey={event.pubkey}
                      className="text-sm text-muted-foreground"
                    />
                  )}
                </div>

                {metadata?.bot && (
                  <span className="text-sm text-primary" title={intl.formatMessage({ id: 'postDetail.botAccount', defaultMessage: 'Bot account' })}>
                    🤖
                  </span>
                )}
                {isColor && <ColorMomentEyeButton event={event} />}
              </>
            )}
          </div>

          {/* Comment context for kind 1111 */}
          {event.kind === 1111 && <CommentContext event={event} />}
          {event.kind === 1311 && <LiveChatContext event={event} />}

          {/* Star rating for book reviews (kind 31985) */}
          {event.kind === BOOK_REVIEW_KIND && (
            <BookReviewRating event={event} />
          )}

          {/* Post content — kind-based dispatch, guarded by NIP-36 content-warning */}
          <ErrorBoundary
            fallback={<BrokenEventFallback />}
            resetKeys={[event.id]}
          >
            <ContentWarningGuard event={event}>
            <MediaGateProvider pubkey={event.pubkey} eventId={event.id}>
            {isPhoto ? (
              <PhotoPostContent event={event} variant="detail" fullBleed />
            ) : isVideo ? (
              <VideoDetailContent event={event} />
            ) : isArticle ? (
              <Suspense fallback={<Skeleton className="h-32 w-full rounded-lg" />}>
                <ArticleContent event={event} className="mt-3" />
              </Suspense>
            ) : isClassifiedListing ? (
              <Suspense fallback={<Skeleton className="h-32 w-full rounded-lg" />}>
                <ClassifiedListingContent event={event} expanded />
              </Suspense>
            ) : isPublication ? (
              <PublicationContent event={event} />
            ) : isMagicDeck ? (
              <MagicDeckContent event={event} />
            ) : isFileMetadata ? (
              <FileMetadataContent event={event} />
            ) : isTheme ? (
              <ThemeContent event={event} expanded />
            ) : isVoiceMessage ? (
              <VoiceMessagePlayer event={event} />
            ) : isCommunity ? (
              <CommunityContent event={event} />
            ) : isGitRepo ? (
              <div className="mt-3">
                <GitRepoCard event={event} />
              </div>
            ) : isPatch ? (
              <div className="mt-3">
                <PatchCard event={event} preview={false} />
              </div>
            ) : isPullRequest ? (
              <Suspense fallback={<Skeleton className="h-32 w-full rounded-lg" />}>
                <div className="mt-3">
                  <PullRequestCard event={event} preview={false} />
                </div>
              </Suspense>
            ) : isIssue ? (
              <Suspense fallback={<Skeleton className="h-32 w-full rounded-lg" />}>
                <div className="mt-3">
                  <IssueCard event={event} preview={false} />
                </div>
              </Suspense>
            ) : isPrUpdate ? (
              <div className="mt-3">
                <PrUpdateCard event={event} preview={false} />
              </div>
            ) : isGitStatus ? (
              <Suspense fallback={<Skeleton className="h-32 w-full rounded-lg" />}>
                <div className="mt-3">
                  <GitStatusCard event={event} preview={false} />
                </div>
              </Suspense>
            ) : isRepoState ? (
              <div className="mt-3">
                <RepoStateCard event={event} preview={false} />
              </div>
            ) : isCustomNip ? (
              <Suspense fallback={<Skeleton className="h-32 w-full rounded-lg" />}>
                <div className="mt-3">
                  <CustomNipCard event={event} preview={false} />
                </div>
              </Suspense>
            ) : isNsite ? (
              <div className="mt-3">
                <NsiteCard event={event} autoPlayKey={nsiteAutoPlayKey} />
              </div>
            ) : isSoftwareApp ? (
              <div className="mt-3 object-card p-4">
                <SoftwareAppContent event={event} />
              </div>
            ) : isSoftwareRelease ? (
              <div className="mt-3">
                <Suspense fallback={<SoftwareReleaseSkeleton />}>
                  <SoftwareReleaseContent event={event} />
                </Suspense>
              </div>
            ) : isSoftwareAsset ? (
              <div className="mt-3 object-card p-4">
                <Suspense fallback={<SoftwareAssetSkeleton />}>
                  <SoftwareAssetContent event={event} />
                </Suspense>
              </div>
            ) : isAppHandler ? (
              <AppHandlerContent event={event} />
            ) : isEncryptedDM ? (
              <EncryptedMessageContent event={event} />
            ) : isLetter ? (
              <EncryptedLetterContent event={event} />
            ) : isLoveList ? (
              <LoveListContent event={event} />
            ) : isTop8 ? (
              <Top8Content event={event} />
            ) : isHighlight ? (
              <HighlightContent event={event} expanded />
            ) : isTorrent ? (
              <TorrentContent event={event} expanded />
            ) : isTarotReading ? (
              <TarotReadingCard event={event} expanded />
            ) : isWebBookmark ? (
              <WebBookmarkContent event={event} expanded />
            ) : isStatus ? (
              <StatusContent event={event} expanded />
            ) : isRoom ? (
              <div className="mt-3">
                <InteractiveRoomContent event={event} expanded />
              </div>
            ) : isAttestation ? (
              <AttestationContent event={event} expanded />
            ) : isReport ? (
              <ReportContent event={event} expanded />
            ) : isCampaign ? (
              <CampaignContent event={event} expanded />
            ) : isQuiz ? (
              <QuizContent event={event} expanded />
            ) : isQuizResult ? (
              <QuizResultContent event={event} expanded />
            ) : isBlobbiState ? (
              <Suspense fallback={<Skeleton className="h-24 w-full rounded-lg" />}>
                <BlobbiStateCard event={event} lookMode="follow-pointer" interactionReaction={blobbiReactionState} />
              </Suspense>
            ) : isBadgeAward ? (
              <BadgeAwardCard event={event} />
            ) : isSno ? (
              <SnoContent event={event} expanded className="mt-3" />
            ) : isOcarinaSong ? (
              <OcarinaSongContent event={event} className="mt-3" />
            ) : isVine ||
              isPoll ||
              isGeocache ||
              isFoundLog ||
              isColor ||
              isBirdDetection ||
              isBirdex ||
              isConstellation ||
              isPeopleList ||
              isRelayList ||
              isExternalIdentities ||
              isEmojiPack ? (
              <>
                {isVine && <VineDetailContent event={event} />}
                {isPoll && <PollContent event={event} />}
                {isGeocache && <GeocacheContent event={event} expanded />}
                {isFoundLog && <FoundLogContent event={event} expanded />}
                {isColor && <ColorMomentContent event={event} />}
                {isBirdDetection && <BirdDetectionContent event={event} />}
                {isBirdex && <BirdexContent event={event} expanded />}
                {isConstellation && <ConstellationContent event={event} />}
                {isPeopleList && <PeopleListContent event={event} />}
                {isRelayList && <RelayListContent event={event} expanded />}
                {isExternalIdentities && <ExternalIdentitiesContent event={event} expanded />}
                {isEmojiPack && <EmojiPackContent event={event} />}
              </>
            ) : isUnknownKind ? (
              <div className="mt-3">
                <UnknownKindContent event={event} expanded />
              </div>
            ) : (
              <div className="mt-3">
                <NoteContent
                  event={event}
                  className="text-[15px] leading-relaxed"
                />
              </div>
            )}
            </MediaGateProvider>
          </ContentWarningGuard>
          </ErrorBoundary>

          {/* Stats + date row (shared with activity-style detail cards) */}
          {statsAndDateRow}

          <PostActionBar
            event={event}
            stats={stats}
            onReply={() => setReplyOpen(true)}
            onMore={() => setMoreMenuOpen(true)}
            className="-mx-4 px-4"
            compact={showBlobbiInteract}
            extraButtons={showBlobbiInteract ? (
              <Suspense fallback={null}>
                <BlobbiSocialActions event={event} companion={blobbiCompanion} onInteractionSuccess={handleBlobbiInteractionSuccess} />
              </Suspense>
            ) : undefined}
          />

          <NoteMoreMenu
            event={event}
            open={moreMenuOpen}
            onOpenChange={setMoreMenuOpen}
          />
          <ReplyComposeModal
            event={event}
            open={replyOpen}
            onOpenChange={setReplyOpen}
          />
          <InteractionsModal
            target={event}
            open={interactionsOpen}
            onOpenChange={setInteractionsOpen}
            initialTab={interactionsTab}
          />
        </article>
      )}

      {/* Replies */}
      <div>
        {repliesLoading || !afterPushSlide ? (
          <div className="divide-y divide-border">
            {Array.from({ length: 3 }).map((_, i) => (
              <ReplyCardSkeleton key={i} />
            ))}
          </div>
        ) : replyTree.length > 0 ? (
          <>
            <ThreadedReplyList roots={visibleRoots} />
            <CollapsedFloodReplies roots={untrustedRoots} reason="network" />
            <CollapsedFloodReplies roots={floodedRoots} />
          </>
        ) : !parentEventId ? (
          <div className="py-12 text-center text-muted-foreground text-sm">
            <FormattedMessage id="postDetail.noReplies" defaultMessage="No replies yet. Be the first to reply!" />
          </div>
        ) : null}
      </div>
      </div>
    </div>
  );
}

/**
 * Threaded placeholder for an ancestor that couldn't be fetched, so the chain
 * doesn't silently cut off with no marker. Links to the event's own detail
 * page (which offers the "try another relay" retry) when we can build one.
 */
function MissingAncestor({ to }: { to?: string }) {
  const body = (
    <div className="px-4 pt-3 pb-0">
      <div className="flex gap-3">
        <div className="flex flex-col items-center">
          <div className="inline-flex items-center justify-center size-10 rounded-full bg-muted/60 shrink-0">
            <AlertCircle className="size-5 text-muted-foreground" />
          </div>
          <div className="w-0.5 flex-1 mt-2 bg-foreground/20" />
        </div>
        <div className="flex-1 min-w-0 pb-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            <FormattedMessage
              id="postDetail.missingAncestor"
              defaultMessage="This post couldn't be loaded. It may be on a relay you're not connected to."
            />
            {to && (
              <>
                {" "}
                <span className="text-primary font-medium">
                  <FormattedMessage id="postDetail.viewPost" defaultMessage="View post" />
                </span>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );

  if (to) {
    return (
      <Link to={to} className="block hover:bg-secondary/30 transition-colors">
        {body}
      </Link>
    );
  }
  return body;
}

/**
 * Renders a parent event fetched by addr coordinates as a threaded NoteCard.
 * Used when a kind 1111 comment references its root via an `a` tag (no event ID).
 */
function AddrAncestor({ addr, relays }: { addr: { kind: number; pubkey: string; identifier: string }; relays?: string[] }) {
  const { data: event, isLoading } = useAddrEvent(addr, relays);

  if (isLoading) {
    return (
      <div className="px-4 pt-3 pb-0">
        <div className="flex gap-3">
          <div className="flex flex-col items-center">
            <Skeleton className="size-10 rounded-full shrink-0" />
            <div className="w-0.5 flex-1 mt-2 bg-foreground/20" />
          </div>
          <div className="flex-1 min-w-0 pb-4 space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-16" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!event) {
    const naddr = tryNaddrEncode({
      identifier: addr.identifier,
      pubkey: addr.pubkey,
      kind: addr.kind,
      relays,
    });
    return <MissingAncestor to={naddr ? `/${naddr}` : undefined} />;
  }

  return <NoteCard event={event} threaded />;
}

/** Cap recursion to avoid runaway chains. */
const MAX_ANCESTOR_DEPTH = 20;

/** Renders the ancestor chain above the focused event, root first. */
function AncestorThread({
  parent,
  rootId,
  collapseAfter,
}: {
  parent: ParentEventHints;
  rootId?: string;
  collapseAfter?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const maxLevels = collapseAfter !== undefined && !expanded ? collapseAfter + 1 : MAX_ANCESTOR_DEPTH;
  const { data: chain } = useAncestorChain(parent, rootId, maxLevels);
  const top = chain?.events[0];

  // Kind 1111 comments at the top of the chain (no lowercase-e parent) sit
  // directly on their root. When that root is an addressable event, pull it
  // from the comment's A (or legacy lowercase a) tag so the thread renders
  // root → comments → focused reply. Kind 0 profiles and kind 34550
  // communities are excluded — they get dedicated preview banners rendered
  // by PostDetailContent instead.
  const addrRootRef = useMemo(() => {
    if (!top || !chain?.complete || top.kind !== 1111 || chain.missing || chain.more || getParentEventHints(top)) return undefined;
    const aTagFull = top.tags.find(([n]) => n === "A") ??
      top.tags.find(([n]) => n === "a");
    const parsed = parseAddr(aTagFull?.[1]);
    if (!parsed || parsed.kind === 0 || parsed.kind === 34550) return undefined;
    return { addr: parsed, relayHint: aTagFull?.[2] || undefined };
  }, [top, chain?.complete, chain?.missing, chain?.more]);

  const loadingRow = (
    <div className="flex items-center gap-3 px-4 py-2" role="status">
      <div className="flex w-10 justify-center">
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      </div>
      <span className="text-sm text-muted-foreground">
        <FormattedMessage id="postDetail.loadingEarlierPosts" defaultMessage="Loading earlier posts…" />
      </span>
    </div>
  );

  if (!chain) return loadingRow;

  const missing = chain.missing;
  const missingNevent = missing
    ? tryNeventEncode({ id: missing.id, relays: missing.relayHint ? [missing.relayHint] : undefined, author: missing.authorHint })
    : undefined;

  return (
    <>
      {addrRootRef && (
        <AddrAncestor
          addr={addrRootRef.addr}
          relays={addrRootRef.relayHint ? [addrRootRef.relayHint] : undefined}
        />
      )}
      {!chain.complete && loadingRow}
      {missing && <MissingAncestor to={missingNevent ? `/${missingNevent}` : undefined} />}
      {chain.more && !expanded && (
        <button
          onClick={() => setExpanded(true)}
          className="flex items-center gap-3 px-4 py-2 w-full hover:bg-secondary/30 transition-colors"
        >
          <div className="flex flex-col items-center w-10">
            <div className="w-0.5 h-2 bg-foreground/20 rounded-full" />
            <div className="size-1.5 rounded-full bg-foreground/30 my-0.5" />
            <div className="size-1.5 rounded-full bg-foreground/20 my-0.5" />
            <div className="size-1.5 rounded-full bg-foreground/10 my-0.5" />
            <div className="w-0.5 h-2 bg-foreground/20 rounded-full" />
          </div>
          <span className="text-sm text-primary font-medium">
            <FormattedMessage id="postDetail.showEarlierPosts" defaultMessage="Show earlier posts" />
          </span>
        </button>
      )}
      {chain.events.map((ancestor) => (
        <NoteCard key={ancestor.id} event={ancestor} threaded />
      ))}
    </>
  );
}

export function PostDetailSkeleton() {
  return (
    <div>
      <div className="px-4 pt-3 pb-0">
        {/* Author */}
        <div className="flex items-center gap-3">
          <Skeleton className="size-11 rounded-full shrink-0" />
          <div className="flex-1 min-w-0 space-y-1.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-36" />
          </div>
        </div>

        {/* Content */}
        <div className="mt-3 space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-3/5" />
        </div>

        {/* Image placeholder */}
        <Skeleton className="mt-3 w-full h-64 rounded-2xl" />

        {/* Date / stats row */}
        <div className="flex items-center gap-3 py-2.5 mt-3">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-4 w-32 ml-auto" />
        </div>

        {/* Action buttons */}
        <div className="flex items-center justify-between py-2 border-t border-b border-border -mx-4 px-4">
          <Skeleton className="size-[34px] rounded-full" />
          <Skeleton className="size-[34px] rounded-full" />
          <Skeleton className="size-[34px] rounded-full" />
          <Skeleton className="size-[34px] rounded-full" />
          <Skeleton className="size-[34px] rounded-full" />
        </div>
      </div>

      {/* Replies skeleton */}
      <div className="divide-y divide-border">
        {Array.from({ length: 3 }).map((_, i) => (
          <ReplyCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}

function ReplyCardSkeleton() {
  return (
    <div className="px-4 py-3">
      <div className="flex gap-3">
        <Skeleton className="size-10 rounded-full shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-3 w-6" />
          </div>
          <Skeleton className="h-3 w-24" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
          <div className="flex gap-12 mt-1">
            <Skeleton className="h-4 w-6" />
            <Skeleton className="h-4 w-6" />
            <Skeleton className="h-4 w-6" />
            <Skeleton className="h-4 w-6" />
          </div>
        </div>
      </div>
    </div>
  );
}
