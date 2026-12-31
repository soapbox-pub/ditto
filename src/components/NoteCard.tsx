import type { NostrEvent } from "@nostrify/nostrify";
import { UnverifiedZapLabel, ZapReceiptGate } from "@/components/ZapReceiptGate";
import { UnverifiedZapContext, useIsUnverifiedZap } from "@/contexts/UnverifiedZapContext";
import { EmbedExpandContext } from '@/contexts/EmbedExpandContext';
import {
  Award,
  Bird,
  Box,
  Camera,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleX,
  ClipboardCheck,
  ClipboardList,
  Crown,
  Egg,
  FileCode,
  FileText,
  Flag,
  GitBranch,
  GitPullRequest,
  GitPullRequestArrow,
  HandHeart,
  Heart,
  Link2,
  Magnet,
  ListMusic,
  Mail,
  MessageCircle,
  MoonStar,
  Music,
  Quote,
  Rocket,
  MoreHorizontal,
  Package,
  Play,
  Radio,
  CalendarClock,
  Video,
  ShieldCheck,
  SmilePlus,
  PartyPopper,
  Sparkles,
  Stars,
  History,
  UserCheck,
  UserRoundPen,
  Users,
  Volume2,
  VolumeX,
  Zap,
  Newspaper,
  BookOpen,
  Bookmark,
  Server,
  Tag,
} from "lucide-react";
import * as nip19 from "@/lib/nip19";
import { type ReactNode, lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useInView } from "@/hooks/useInView";
import { defineMessage, FormattedMessage, type MessageDescriptor, useIntl } from "react-intl";
import { Link } from "react-router-dom";
/** Lazy-loaded markdown-heavy components — keeps react-markdown + unified pipeline out of the main feed bundle. */
const EmbeddedArticleCard = lazy(() => import("@/components/EmbeddedArticleCard").then(m => ({ default: m.EmbeddedArticleCard })));
const ClassifiedListingContent = lazy(() => import("@/components/ClassifiedListingContent").then(m => ({ default: m.ClassifiedListingContent })));
const EmbeddedPublicationCard = lazy(() => import("@/components/EmbeddedPublicationCard").then(m => ({ default: m.EmbeddedPublicationCard })));
const PulpMagazineCard = lazy(() => import("@/components/PulpMagazineCard").then(m => ({ default: m.PulpMagazineCard })));const BlobbiStateCard = lazy(() => import("@/components/BlobbiStateCard").then(m => ({ default: m.BlobbiStateCard })));
const BlobbiSocialActions = lazy(() => import("@/components/BlobbiSocialActions").then(m => ({ default: m.BlobbiSocialActions })));
import { useInteractionReaction, INVENTORY_TO_REACTION } from '@/blobbi/ui/hooks/useInteractionReaction';
import type { InventoryAction } from '@/blobbi/actions/lib/blobbi-action-utils';
import {
  MusicPlaylistContent,
  MusicTrackContent,
  PodcastEpisodeContent,
  PodcastTrailerContent,
} from "@/components/AudioKindContent";
import { BadgeAwardCard } from "@/components/BadgeAwardCard";
import { BadgeContent } from "@/components/BadgeContent";
import { BadgeSetContent } from "@/components/BadgeSetContent";
import { CalendarEventContent } from "@/components/CalendarEventContent";
import { CelebrationOverlay, CELEBRATION_DURATION_MS } from "@/components/CelebrationOverlay";
import { PartyHat } from "@/components/BirthdayRain";
import {
  ColorMomentContent,
  ColorMomentEyeButton,
} from "@/components/ColorMomentContent";
import { MemoryCardContent } from "@/components/MemoryCardContent";
import { OcarinaSongContent } from "@/components/OcarinaSongContent";
import { OcarinaIcon } from "@/components/icons/OcarinaIcon";
import { SnoContent } from "@/components/SnoContent";
import { BrokenEventFallback } from "@/components/BrokenEventFallback";
import { CommentContext } from "@/components/CommentContext";
import { LiveChatContext } from "@/components/LiveChatContext";
import { ContentWarningGuard } from "@/components/ContentWarningGuard";
import { GatedImg, MediaGate, MediaGateProvider } from "@/components/MediaGate";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { EmojifiedText, ReactionEmoji } from "@/components/CustomEmoji";
import { ActivityCard, ActorRow } from "@/components/ActivityCard";
import { FollowUpdateCard } from "@/components/FollowUpdateCard";
const CustomNipCard = lazy(() => import("@/components/CustomNipCard").then(m => ({ default: m.CustomNipCard })));
import { EmojiPackContent } from "@/components/EmojiPackContent";
import { FileMetadataContent } from "@/components/FileMetadataContent";
import { PeopleListContent } from "@/components/PeopleListContent";
import { RelayListContent } from "@/components/RelayListContent";
import { ExternalIdentitiesContent } from "@/components/ExternalIdentitiesContent";
import { TorrentContent } from "@/components/TorrentContent";
import { PeopleAvatarStack } from "@/components/PeopleAvatarStack";
import { FoundLogContent } from "@/components/FoundLogContent";
import { GeocacheContent } from "@/components/GeocacheContent";
import { BirdDetectionContent } from "@/components/BirdDetectionContent";
import { BirdexContent } from "@/components/BirdexContent";
import { ConstellationContent } from "@/components/ConstellationContent";
import { GitRepoCard } from "@/components/GitRepoCard";
const GitStatusCard = lazy(() => import("@/components/GitStatusCard").then(m => ({ default: m.GitStatusCard })));
const IssueCard = lazy(() => import("@/components/IssueCard").then(m => ({ default: m.IssueCard })));
import { PrUpdateCard } from "@/components/PrUpdateCard";
import { RepoStateCard } from "@/components/RepoStateCard";
import { HighlightContent } from "@/components/HighlightContent";
import { TarotReadingCard } from "@/components/tarot/TarotReadingCard";
import { readingTypeFromEvent, TAROT_READING_KIND } from "@/lib/tarot/cards";
import { WebBookmarkContent } from "@/components/WebBookmarkContent";
import { StatusContent } from "@/components/StatusContent";
import { InteractiveRoomContent } from "@/components/InteractiveRoomContent";
import { QuizContent } from "@/components/quiz/QuizContent";
import { QuizResultContent } from "@/components/quiz/QuizResultContent";
import { QUIZ_KIND, QUIZ_RESULT_KIND } from "@/lib/quiz";
import { AttestationContent } from "@/components/AttestationContent";
import { ReportContent } from "@/components/ReportContent";
import { ATTESTATION_KIND } from "@/lib/attestation";
import { REPORT_KIND, reportTargetNoun } from "@/lib/report";
import { CLASSIFIED_LISTING_KIND } from "@/lib/classifiedListing";
import { EXTERNAL_IDENTITIES_KIND } from "@/lib/externalIdentities";
import { TORRENT_COMMENT_KIND, TORRENT_KIND } from "@/lib/torrent";
import { PUBLICATION_KINDS, MAGAZINE_KIND, MAGAZINE_ISSUE_KIND, EBOOK_KIND } from "@/lib/publications";import { CampaignContent } from "@/components/CampaignContent";
import { ZapContent } from "@/components/ZapContent";
import { NsiteCard } from "@/components/NsiteCard";
import { PhotoPostContent } from "@/components/PhotoPostContent";
import { CardsIcon } from "@/components/icons/CardsIcon";
import { ChestIcon } from "@/components/icons/ChestIcon";
import { RepostIcon } from "@/components/icons/RepostIcon";
import { LiveStreamPlayer } from "@/components/LiveStreamPlayer";
import { MagicDeckContent } from "@/components/MagicDeckContent";
import { Nip05Badge } from "@/components/Nip05Badge";
import { NoteContent } from "@/components/NoteContent";
import { NoteMoreMenu } from "@/components/NoteMoreMenu";
import { PatchCard } from "@/components/PatchCard";
import { PollContent } from "@/components/PollContent";
import { ProfileBadgesContent } from "@/components/ProfileBadgesContent";
import { ProfileCard } from "@/components/ProfileCard";
import { ProfileHoverCard } from "@/components/ProfileHoverCard";
const PullRequestCard = lazy(() => import("@/components/PullRequestCard").then(m => ({ default: m.PullRequestCard })));
import { ReactionButton } from "@/components/ReactionButton";
import { ReplyComposeModal } from "@/components/ReplyComposeModal";
import { parseFirstImeta } from '@/lib/imeta';
import { companionEncryption, type FileEncryption } from '@/lib/encryptedFile';
import { useDecryptedFile } from '@/hooks/useDecryptedFile';
import { ReplyContext } from "@/components/ReplyContext";
import { StandaloneZapBody } from "@/components/StandaloneZapBody";
import { RepostMenu } from "@/components/RepostMenu";
import { ThemeContent } from "@/components/ThemeContent";
import { UnknownKindContent } from "@/components/UnknownKindContent";
import { EncryptedMessageContent } from "@/components/EncryptedMessageContent";
import { EncryptedLetterContent } from "@/components/EncryptedLetterContent";
import { LoveListContent } from "@/components/LoveListContent";
import { Top8Content } from "@/components/Top8Content";
import { VanishCardCompact } from "@/components/VanishEventContent";
import { SoftwareAppContent } from "@/components/SoftwareAppContent";
import { SoftwareReleaseContent, SoftwareAssetContent } from "@/components/SoftwareReleaseContent";
import { AppHandlerContent } from "@/components/AppHandlerContent";
import { AvatarInitial } from "@/components/AvatarInitial";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getAvatarShape } from "@/lib/avatarShape";
import { isBadgeSetEvent, isProfileBadgesEvent } from "@/lib/badgeUtils";
import { canCelebrate, detectCelebration, markCelebrated } from "@/lib/celebrations";
import { parseBirthdayFromContent, isBirthdayToday } from "@/lib/birthday";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { VideoPlayer } from "@/components/VideoPlayer";
import { VoiceMessagePlayer } from "@/components/VoiceMessagePlayer";
import { ZapDialog } from "@/components/ZapDialog";
import { useAppContext } from "@/hooks/useAppContext";
import { useEvent } from "@/hooks/useEvent";
import { NGIT_RELAY } from "@/lib/appRelays";
import { getGitRepoRef, getGitRootRef, gitStatusVerb, gitTicketNoun } from "@/lib/gitActivity";
import { useAuthor } from "@/hooks/useAuthor";
import { useContentWarningState } from "@/hooks/useFollowReports";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useLoveList, LOVE_LIST_KIND } from "@/hooks/useLoveList";
import { TOP8_KIND } from "@/hooks/useTop8";
import { SNO_KIND } from "@/lib/sno";
import { OCARINA_SONG_KIND } from "@/lib/ocarinaSong";
import { useNip05Verify } from "@/hooks/useNip05Verify";
import { isNewTabClick, useOpenPost } from "@/hooks/useOpenPost";
import { useProfileUrl } from "@/hooks/useProfileUrl";
import { useEventStats } from "@/hooks/useTrending";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { extractZapMessage } from "@/hooks/useEventInteractions";
import { getZapSenderPubkey } from "@/lib/zapHelpers";
import { useZapAmountSats } from "@/hooks/useZapAmountSats";
import { extractOnchainZapRecipients } from "@/hooks/useOnchainZaps";
import { isBlockedEvent } from "@/lib/blockedTerms";
import { getDisplayName, profileName } from "@/lib/getDisplayName";
import { usePollVoteLabel } from "@/hooks/usePollVoteLabel";
import { getParentEventHints, isReplyEvent } from "@/lib/nostrEvents";
import { isNostrId } from "@/lib/nostrId";
import { isMediaDominantPost } from "@/lib/noteContent";
import { timeAgo } from "@/lib/timeAgo";
import { AnimatedCount } from "@/components/AnimatedCount";
import { isAdoptedActiveTheme } from "@/lib/themeEvent";
import { parseBadgeSet } from "@/lib/parseBadgeSet";
import { getEffectiveStreamStatus, getStreamStatusConfig } from "@/lib/streamStatus";
import { cn } from "@/lib/utils";
import { BLANK_POSTER } from "@/lib/blankPoster";
import { encodeEventAddress } from "@/lib/encodeEvent";
import { isNsiteKind } from "@/lib/nsiteSubdomain";
import { isVineMuted, setVineMuted } from "@/lib/vineGlobalMute";
import { parseProfileImeta } from "@/lib/profileImeta";
import { isSlideRender } from "@/lib/pushTransition";
import { sanitizeUrl } from "@/lib/sanitizeUrl";
import { parseMetadataContent } from "@/lib/metadataSchema";
import { prefersReducedMotion } from "@/lib/motion";
import { impactLight } from "@/lib/haptics";


/** Profile card for use in feeds (kind 0). */
function ProfileCardContent({ event }: { event: NostrEvent }) {
  const metadata = parseMetadataContent(event.content);
  return (
    <div className="mt-2" onClick={(e) => e.stopPropagation()}>
      <ProfileCard pubkey={event.pubkey} metadata={metadata} imeta={parseProfileImeta(event.tags, metadata)} showNip05={false} gated />
    </div>
  );
}

interface NoteCardProps {
  event: NostrEvent;
  className?: string;
  /** If set, shows a "Reposted by" header with this pubkey. */
  repostedBy?: string;
  /** Optional: the underlying kind 6 / 16 repost event. When provided, the "reposted" verb in the header links to its nevent. */
  repostEvent?: NostrEvent;
  /** If set, shows a "Reacted by" header. The event is the underlying kind 7 reaction (used for linking to its nevent). */
  reactedBy?: { event: NostrEvent; pubkey: string };
  /** If set, shows a "Zapped" header. The event is the underlying kind 9735 / 8333 zap; sats is the parsed amount (0 if unknown). */
  zappedBy?: { event: NostrEvent; pubkey: string; sats: number };
  /**
   * If set, `event` is a profile-targeted zap (kind 9735 or 8333) and
   * this is the recipient pubkey from the `p` tag. Used both when the
   * zap has no `e`/`a` tag (tipping a person, not a note) and as a
   * fallback when the `e`-tagged target note couldn't be resolved on
   * the user's relays — either way the user sees the zap activity as
   * a standalone card rather than losing it. Rendered with the
   * recipient's author header (avatar + name + nip05 + timestamp)
   * under an "X zapped — Y sats" `EventActionHeader`, plus the standard
   * action bar wired to the recipient's kind-0 identity event.
   */
  profileZapRecipient?: string;
  /** Replaces the header above the card, for something that isn't an event, such as an Ankh repost. */
  header?: React.ReactNode;
  /** If true, hide action buttons (used for embeds). */
  compact?: boolean;
  /** If true, render in threaded ancestor style: connector line below avatar, no bottom border. */
  threaded?: boolean;
  /** Custom class for the threaded connector line (overrides the default color). */
  threadedLineClassName?: string;
  /** Like threaded but without the connector line — used for the last item in a thread (e.g. sub-reply hint). */
  threadedLast?: boolean;
  /** If true, briefly highlight this card (e.g. newly loaded post). */
  highlight?: boolean;
  /** If true, suppress the kind-derived action header (e.g. "created a badge"). Used when the parent already provides context. */
  hideKindHeader?: boolean;
  /** If true and `event` is a zap (kind 9735/8333), render it like a normal
   *  reply — sender avatar + the zap comment as body text with a small amber
   *  amount badge — instead of the compact zap activity card. Used in reply
   *  threads where a zap-with-comment reads better as a reply. */
  zapAsReply?: boolean;
}

/** Gets a tag value by name. */
function getTag(tags: string[][], name: string): string | undefined {
  return tags.find(([n]) => n === name)?.[1];
}

/** Returns true if the click target is inside an interactive overlay/element. */
function isInteractiveTarget(e: React.MouseEvent): boolean {
  const target = e.target as HTMLElement;
  return !!(
    target.closest('[role="dialog"]') ||
    target.closest("[data-radix-dialog-overlay]") ||
    target.closest("[data-radix-dialog-content]") ||
    target.closest("[data-vaul-drawer]") ||
    target.closest("[data-vaul-drawer-overlay]") ||
    target.closest('[data-testid="zap-modal"]') ||
    // Radix popper-based content (dropdowns, popovers, selects, tooltips) renders
    // in a portal as a sibling of the card/dialog, so the click target isn't a DOM
    // descendant of the dialog. Match it explicitly so selecting a menu item (e.g.
    // a payment-method switcher option) doesn't bubble out and navigate to the post.
    target.closest("[data-radix-popper-content-wrapper]") ||
    target.closest('[role="menu"]') ||
    target.closest('[role="menuitem"]') ||
    target.closest("button") ||
    target.closest("a")
  );
}

/** d-tags reserved by NIP-51 for other purposes — hide these kind 30000 events. */
const DEPRECATED_DTAGS = new Set(["mute", "pin", "bookmark", "communities"]);

/** Returns true if a kind 30000 event is a deprecated/junk list that should be hidden. */
function isDeprecatedFollowSet(event: NostrEvent): boolean {
  if (event.kind !== 30000) return false;
  const dTag = event.tags.find(([n]) => n === "d")?.[1] ?? "";
  if (DEPRECATED_DTAGS.has(dTag)) return true;
  // Filter empty lists with no p-tags or title
  const hasPTags = event.tags.some(([n]) => n === "p");
  const hasTitle = event.tags.some(([n]) => n === "title" || n === "name");
  if (!hasPTags && !hasTitle) return true;
  return false;
}

const NoteCardImpl = memo(function NoteCardImpl({
  event,
  className,
  repostedBy,
  repostEvent,
  reactedBy,
  zappedBy,
  profileZapRecipient,
  header,
  compact,
  threaded,
  threadedLineClassName,
  threadedLast,
  highlight,
  hideKindHeader,
  zapAsReply,
}: NoteCardProps) {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const author = useAuthor(event.pubkey);
  // Author content warning, or (opt-in) a report by someone the user follows.
  const contentWarning = useContentWarningState(event);
  // Love List membership — shows a small heart next to loved authors' names.
  const { isLoved } = useLoveList();
  const authorIsLoved = isLoved(event.pubkey);
  // Sender of a zap event (kind 9735 or 8333). `getZapSenderPubkey` handles
  // both kinds — kind 9735 reads the P tag / description.pubkey because the
  // receipt is signed by the LNURL server, kind 8333 returns `event.pubkey`
  // directly because the sender authors the on-chain attestation. Returns
  // `''` only when the event isn't a zap or the sender can't be resolved.
  const zapSenderPubkey = useMemo(
    () => (event.kind === 9735 || event.kind === 8333 ? getZapSenderPubkey(event) : ''),
    [event],
  );
  const zapSender = useAuthor(zapSenderPubkey || undefined);
  const zapSenderMeta = zapSender.data?.metadata;
  const zapSenderShape = getAvatarShape(zapSenderMeta);
  const zapSenderName = getDisplayName(zapSenderMeta, zapSenderPubkey);
  const zapSenderUrl = useProfileUrl(zapSenderPubkey, zapSenderMeta);

  // Recipient of a profile-targeted zap (kind 8333 / 9735 with `p` tag but
  // no `e` tag). Hooks are called unconditionally with `undefined` when not
  // applicable so the order stays stable across renders.
  const recipient = useAuthor(profileZapRecipient || undefined);
  const recipientMeta = recipient.data?.metadata;
  const recipientShape = getAvatarShape(recipientMeta);
  const recipientName = getDisplayName(recipientMeta, profileZapRecipient ?? "");
  const recipientUrl = useProfileUrl(profileZapRecipient ?? "", recipientMeta);
  const recipientNip05 = recipientMeta?.nip05;
  const { data: recipientNip05Verified, isPending: recipientNip05Pending } = useNip05Verify(
    recipientNip05,
    profileZapRecipient,
  );

  // Zap sender's nip05 — verified so the zap-as-reply layout can show the
  // sender's username line just like a normal reply. Hook runs unconditionally
  // with `undefined` when the card isn't a zap.
  const zapSenderNip05 = zapSenderMeta?.nip05;
  const { data: zapSenderNip05Verified, isPending: zapSenderNip05Pending } = useNip05Verify(
    zapSenderNip05,
    zapSenderPubkey || undefined,
  );

  const pollVoteLabel = usePollVoteLabel(event);

  // Celebration effect — text notes containing celebratory words/emojis
  // ("congrats", "happy birthday", "gm", 🎉…) play a one-shot particle
  // overlay once the card has been mostly in view for a beat (the dwell
  // keeps the effect from spraying mid-scroll, where it reads as visual
  // noise). Eligibility (once per event per session) lives
  // in @/lib/celebrations; skipped entirely under prefers-reduced-motion.
  // The observer is skipped for ordinary notes so the feed doesn't pay for
  // it.
  const celebration = useMemo(
    () => (event.kind === 1 ? detectCelebration(event.content) : undefined),
    [event],
  );
  const [celebrating, setCelebrating] = useState(false);
  const { ref: celebrationRef, inView: celebrationInView } = useInView({
    threshold: 0.6,
    skip: !celebration || celebrating || !canCelebrate(event.id),
  });
  useEffect(() => {
    if (!celebration || !celebrationInView) return;
    if (!canCelebrate(event.id)) return;
    if (prefersReducedMotion()) return;
    // Arm after a short dwell; scrolling away flips `celebrationInView` and
    // the cleanup cancels before anything plays.
    const arm = setTimeout(() => {
      markCelebrated(event.id);
      setCelebrating(true);
    }, 400);
    return () => clearTimeout(arm);
  }, [celebration, celebrationInView, event.id]);
  useEffect(() => {
    if (!celebrating) return;
    const timeout = setTimeout(() => setCelebrating(false), CELEBRATION_DURATION_MS);
    return () => clearTimeout(timeout);
  }, [celebrating]);

  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = getDisplayName(metadata, event.pubkey);
  // NIP-24 birthday — the author's avatar wears a party hat all day.
  const authorEventContent = author.data?.event?.content;
  const isAuthorBirthday = useMemo(
    () => isBirthdayToday(parseBirthdayFromContent(authorEventContent)),
    [authorEventContent],
  );
  const nip05 = metadata?.nip05;
  const { data: nip05Verified, isPending: nip05Pending } = useNip05Verify(
    nip05,
    event.pubkey,
  );
  const profileUrl = useProfileUrl(event.pubkey, metadata);
  const encodedId = useMemo(() => encodeEventAddress(event), [event]);
  const { data: stats } = useEventStats(event.id, event);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  // Separate modal state for the profile-zap action bar, which targets the
  // recipient's kind-0 profile event rather than the zap event itself.
  const [recipientMoreMenuOpen, setRecipientMoreMenuOpen] = useState(false);
  const [recipientReplyOpen, setRecipientReplyOpen] = useState(false);

  // Blobbi interaction reaction — triggers visual feedback on the card when social action succeeds
  const { state: blobbiReactionState, trigger: triggerBlobbiReaction } = useInteractionReaction();
  const handleBlobbiInteractionSuccess = useCallback((action: InventoryAction) => {
    const mapped = INVENTORY_TO_REACTION[action];
    if (mapped) triggerBlobbiReaction(mapped);
  }, [triggerBlobbiReaction]);

  // Zap button shows for any logged-in user except on their own posts.
  // On-chain zaps are always available; Lightning is offered inside the dialog
  // when the author has lud06/lud16.
  const canZapAuthor = !!user && user.pubkey !== event.pubkey;

  // Profile-zap variants: when the card targets a recipient profile rather
  // than a specific note, the action bar attaches to the recipient's kind-0
  // event so reply/repost/react/zap operate on that identity event. Hooks
  // run unconditionally with `undefined` when not applicable.
  const recipientEvent = recipient.data?.event;
  const { data: recipientStats } = useEventStats(recipientEvent?.id, recipientEvent);
  const canZapRecipient = !!user && !!profileZapRecipient && user.pubkey !== profileZapRecipient;

  // Money formatter (USD by default, with sats fallback). Reused for the
  // "X zapped Y" wrapper header and the kind 9735 zap-receipt card below.
  const { format: formatMoney } = useFormatMoney();

  const { onClick: openPost, onAuxClick: auxOpenPost } = useOpenPost(
    `/${encodedId}`,
    event,
  );

  // Profile-zap card click target: the recipient's profile, not the zap event.
  const { onClick: openRecipient, onAuxClick: auxOpenRecipient } = useOpenPost(
    recipientUrl || `/${encodedId}`,
  );

  // Handler to navigate to post detail, but only if click didn't originate from a modal
  const handleCardClick = (e: React.MouseEvent) => {
    if (isInteractiveTarget(e)) return;
    openPost(e);
  };

  const handleAuxClick = (e: React.MouseEvent) => {
    if (isInteractiveTarget(e)) return;
    auxOpenPost(e);
  };

  const isVine = event.kind === 34236 || event.kind === 22;
  const isPoll = event.kind === 1068;
  const isGeocache = event.kind === 37516;
  const isFoundLog = event.kind === 7516;
  const isColor = event.kind === 3367;
  const isMemoryCard = event.kind === 38192;
  const isOcarinaSong = event.kind === OCARINA_SONG_KIND;
  const isSno = event.kind === SNO_KIND;
  const isBirdDetection = event.kind === 2473;
  const isBirdex = event.kind === 12473;
  const isConstellation = event.kind === 30621;
  const isFollowUpdate = event.kind === 3;
  const isPeopleList = event.kind === 3 || event.kind === 30000 || event.kind === 39089;
  const isRelayList = event.kind === 10002;
  const isExternalIdentities = event.kind === EXTERNAL_IDENTITIES_KIND;
  const isTorrent = event.kind === TORRENT_KIND;
  const isArticle = event.kind === 30023;
  const isClassifiedListing = event.kind === CLASSIFIED_LISTING_KIND;
  const isPublication = PUBLICATION_KINDS.has(event.kind);
  const isMagicDeck = event.kind === 37381;
  const isStream = event.kind === 30311;
  const isRoom = event.kind === 30312 || event.kind === 30313;
  const isFileMetadata = event.kind === 1063;
  const isThemeDefinition = event.kind === 36767;
  const isActiveTheme = event.kind === 16767;
  const isTheme = isThemeDefinition || isActiveTheme;
  const isVoiceMessage = event.kind === 1222 || event.kind === 1244;
  const isCalendarEvent = event.kind === 31922 || event.kind === 31923;
  const isEmojiPack = event.kind === 30030;
  const isBadgeDefinition = event.kind === 30009;
  const isProfileBadges = isProfileBadgesEvent(event);
  const isBadgeSet = isBadgeSetEvent(event);
  const isBadgeAward = event.kind === 8;
  const isBadge = isBadgeDefinition || isProfileBadges || isBadgeSet || isBadgeAward;
  const isReaction = event.kind === 7;
  const isPollVote = event.kind === 1018;
  const isRepost = event.kind === 6 || event.kind === 16;
  const isPhoto = event.kind === 20;
  const isVideo = event.kind === 21 || event.kind === 34235;
  const isMusicTrack = event.kind === 36787;
  const isMusicPlaylist = event.kind === 34139;
  const isPodcastEpisode = event.kind === 30054;
  const isPodcastTrailer = event.kind === 30055;
  const isAudioKind =
    isMusicTrack || isMusicPlaylist || isPodcastEpisode || isPodcastTrailer;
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
  const isAttestation = event.kind === ATTESTATION_KIND;
  const isReport = event.kind === REPORT_KIND;
  const isCampaign = event.kind === 33863;
  const isQuiz = event.kind === QUIZ_KIND;
  const isQuizResult = event.kind === QUIZ_RESULT_KIND;
  const isVanish = event.kind === 62;
  const isZap = event.kind === 9735 || event.kind === 8333;
  // Multi-recipient onchain zap (NIP-BC batch form): more than one `p` tag.
  // Renders as a standalone zap activity card with an avatar stack instead
  // of the single-recipient "headline" layout where one recipient takes the
  // place of the post author.
  const isMultiRecipientOnchainZap = useMemo(
    () => event.kind === 8333 && extractOnchainZapRecipients(event).length > 1,
    [event],
  );
  // Zap amounts as far as they can be trusted: a kind 8333's only once its
  // transaction is verified (the card is gated on that by `NoteCard`), never
  // its self-reported `amount` tag.
  const ownZapSats = useZapAmountSats(isZap ? event : undefined) ?? 0;
  const zappedBySats = useZapAmountSats(zappedBy?.event) ?? 0;
  // A Lightning receipt `NoteCard` let through as unverified: its sender and
  // amount are labelled as such wherever they're shown.
  const zapUnverified = useIsUnverifiedZap();
  const unverifiedZapLabel = zapUnverified ? <UnverifiedZapLabel /> : null;
  const isProfile = event.kind === 0;
  const isBlobbiState = event.kind === 31124;
  // Read the two tags needed for the interact gate directly instead of importing
  // @blobbi-kit/core's parseBlobbiEvent here — that would drag ~48K of the kit
  // into the eager bundle. BlobbiSocialActions (lazy) does the full parse itself.
  const showBlobbiInteract = isBlobbiState
    && !!user
    && user.pubkey !== event.pubkey
    && event.tags.some((t) => t[0] === 'social' && t[1] === 'open')
    && event.tags.find((t) => t[0] === 'stage')?.[1] !== 'egg';
  const isDevKind = isGitRepo || isRepoState || isPatch || isPullRequest || isPrUpdate || isIssue || isGitStatus || isCustomNip || isNsite;
  const isTextNote =
    !isVine &&
    !isPoll &&
    !isGeocache &&
    !isFoundLog &&
    !isColor &&
    !isMemoryCard &&
    !isOcarinaSong &&
    !isSno &&
    !isBirdDetection &&
    !isBirdex &&
    !isConstellation &&
    !isPeopleList &&
    !isRelayList &&
    !isExternalIdentities &&
    !isTorrent &&
    !isArticle &&
    !isClassifiedListing &&
    !isPublication &&
    !isMagicDeck &&
    !isStream &&
    !isRoom &&
    !isFileMetadata &&
    !isTheme &&
    !isVoiceMessage &&
    !isCalendarEvent &&
    !isEmojiPack &&
    !isBadge &&
    !isReaction &&
    !isPollVote &&
    !isRepost &&
    !isPhoto &&
    !isVideo &&
    !isAudioKind &&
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
    !isAttestation &&
    !isReport &&
    !isCampaign &&
    !isQuiz &&
    !isQuizResult &&
    !isVanish &&
    !isZap &&
    !isProfile &&
    !isBlobbiState;

  const isComment = event.kind === 1111;
  const isLiveChat = event.kind === 1311;
  const isReply = isTextNote && !isComment && !isLiveChat && isReplyEvent(event);
  // Unknown kinds land in the `isTextNote` branch (it's the negation of every
  // known-kind flag above). For anything other than real text-note kinds
  // (1 / 11 / 1111), render a NIP-31 fallback instead of feeding arbitrary
  // content into the kind-1 tokenizer. Kind 1311 (NIP-53 live chat message)
  // is also prose — it carries NIP-21 mentions and q tags — so it renders
  // through the tokenizer like a text note rather than tombstoning. So is
  // kind 2004 (NIP-35 torrent comment), which works exactly like kind 1.
  const isUnknownKind =
    isTextNote && event.kind !== 1 && event.kind !== 11 && event.kind !== 1111 && event.kind !== 1311 && event.kind !== TORRENT_COMMENT_KIND;

  // Find all people being replied to (for "Replying to @user1 and @user2")
  const replyToPubkeys = useMemo(() => {
    if (!isTextNote || !isReply) return [];

    // Get all p tags that aren't marked as mentions
    const pTags = event.tags.filter(
      ([name, , , marker]) => name === "p" && marker !== "mention",
    );

    if (pTags.length > 0) {
      // Remove duplicates and filter out malformed pubkeys. `p` tag values are
      // attacker-controlled; an invalid one (e.g. odd-length hex) crashes
      // `nip19.npubEncode` downstream in ReplyContext. Validate at this parse
      // layer so renderers can assume well-formed hex.
      return [
        ...new Set(pTags.map(([, pubkey]) => pubkey).filter(isNostrId)),
      ] as string[];
    }

    // Fallback: if all p tags are mentions, use all p tags anyway
    const allPTags = event.tags.filter(([name]) => name === "p");
    if (allPTags.length > 0) {
      return [
        ...new Set(allPTags.map(([, pubkey]) => pubkey).filter(isNostrId)),
      ] as string[];
    }

    // Self-reply fallback: when replying to own post, no p tags are added (the
    // author's own pubkey is excluded during compose). Try to extract the parent
    // author from the reply/root e-tag's 5th element (NIP-10 pubkey hint), and
    // ultimately fall back to the event author (self-reply).
    const eTags = event.tags.filter(
      ([name, , , marker]) => name === "e" && marker !== "mention",
    );
    const replyTag = eTags.find(([, , , marker]) => marker === "reply");
    const rootTag = eTags.find(([, , , marker]) => marker === "root");
    // NIP-10 pubkey hints (5th element) are attacker-controlled; fall back to
    // the event author (self-reply) if the hint isn't valid hex.
    const hint = replyTag?.[4] || rootTag?.[4];
    const parentAuthor = isNostrId(hint) ? hint : event.pubkey;
    return [parentAuthor];
  }, [event.tags, isTextNote, isReply, event.pubkey]);

  // Extract the parent event ID + relay/author hints for reply hover card preview
  const parentHints = useMemo(() => {
    if (!isReply) return undefined;
    return getParentEventHints(event);
  }, [event, isReply]);
  const parentEventId = parentHints?.id;

  // Kind 22 / 34236 specific
  const imeta = useMemo(
    () => (isVine ? parseVideoImeta(event.tags) : undefined),
    [event.tags, isVine],
  );
  const vineTitle = isVine ? getTag(event.tags, "title") : undefined;
  const hashtags = isVine
    ? event.tags.filter(([n]) => n === "t").map(([, v]) => v)
    : [];

  // Filter out deprecated/junk kind 30000 events
  if (isDeprecatedFollowSet(event)) {
    return null;
  }

  // Hide posts by authors blocked by isBlockedProfile, and posts with a
  // blocked hashtag (see blockedTerms.ts)
  if (author.data?.blocked || isBlockedEvent(event)) {
    return null;
  }

  // NIP-36: If the event has a content-warning (or a follow reported it) and
  // the policy is "hide", skip rendering entirely
  if (contentWarning?.policy === "hide") {
    return null;
  }

  // Hide magic decks tagged t:unlisted and treasures tagged t:hidden
  if (
    isMagicDeck &&
    event.tags.some(([n, v]) => n === "t" && v === "unlisted")
  ) {
    return null;
  }
  if (isGeocache && event.tags.some(([n, v]) => n === "t" && v === "hidden")) {
    return null;
  }

  // Shared content block used in both normal and threaded layouts
  const contentBlock = (
    <>
      {/* Reply context (kind 1) or comment context (kind 1111) — shown above content */}
      {isComment && <CommentContext event={event} />}
      {isLiveChat && <LiveChatContext event={event} />}
      {isReply && (
        <ReplyContext
          pubkeys={replyToPubkeys}
          parentEventId={parentEventId}
          parentRelayHint={parentHints?.relayHint}
          parentAuthorHint={parentHints?.authorHint}
        />
      )}

      {/* Content — kind-based dispatch, guarded by NIP-36 content-warning */}
      <ErrorBoundary
        fallback={<BrokenEventFallback />}
        resetKeys={[event.id]}
      >
        <ContentWarningGuard event={event}>
        <MediaGateProvider pubkey={event.pubkey} eventId={event.id}>
        {isPhoto ? (
          <PhotoPostContent event={event} fullBleed={!threaded && !threadedLast} />
        ) : isVideo ? (
          <VideoContent event={event} />
        ) : isVine ? (
          <>
            {vineTitle && (
              <p className="text-[15px] mt-2 leading-relaxed break-words overflow-hidden">
                {vineTitle}
              </p>
            )}
            <VineMedia imeta={imeta} hashtags={hashtags} />
          </>
        ) : isPoll ? (
          <PollContent event={event} />
        ) : isGeocache ? (
          <GeocacheContent event={event} />
        ) : isFoundLog ? (
          <FoundLogContent event={event} />
        ) : isColor ? (
          <ColorMomentContent event={event} />
        ) : isMemoryCard ? (
          <MemoryCardContent event={event} />
        ) : isOcarinaSong ? (
          <OcarinaSongContent event={event} />
        ) : isSno ? (
          <SnoContent event={event} />
        ) : isBirdDetection ? (
          <BirdDetectionContent event={event} />
        ) : isBirdex ? (
          <BirdexContent event={event} />
        ) : isConstellation ? (
          <ConstellationContent event={event} />
        ) : isPeopleList ? (
          <PeopleListContent event={event} />
        ) : isRelayList ? (
          <RelayListContent event={event} />
        ) : isExternalIdentities ? (
          <ExternalIdentitiesContent event={event} />
        ) : isTorrent ? (
          <TorrentContent event={event} />
        ) : isArticle ? (
          <Suspense fallback={<Skeleton className="h-24 w-full rounded-lg" />}>
            <EmbeddedArticleCard event={event} className="mt-2" />
          </Suspense>
        ) : isClassifiedListing ? (
          <Suspense fallback={<Skeleton className="h-24 w-full rounded-lg" />}>
            <ClassifiedListingContent event={event} />
          </Suspense>
        ) : isPublication && event.kind !== EBOOK_KIND ? (
          <Suspense fallback={<Skeleton className="mt-3 h-72 w-full rounded-2xl" />}>
            <PulpMagazineCard event={event} />
          </Suspense>
        ) : isPublication ? (
          <Suspense fallback={<Skeleton className="h-28 w-full rounded-lg" />}>
            <EmbeddedPublicationCard event={event} className="mt-2" hideAuthor guarded />
          </Suspense>
        ) : isMagicDeck ? (
          <MagicDeckContent event={event} />
        ) : isStream ? (
          <StreamContent event={event} />
        ) : isFileMetadata ? (
          <FileMetadataContent event={event} compact />
        ) : isEmojiPack ? (
          <EmojiPackContent event={event} />
        ) : isBadgeDefinition ? (
          <BadgeContent event={event} />
        ) : isBadgeSet ? (
          <BadgeSetContent event={event} />
        ) : isProfileBadges ? (
          <ProfileBadgesContent event={event} />
        ) : isBadgeAward ? (
          <BadgeAwardCard event={event} />
        ) : isTheme ? (
          <ThemeContent event={event} />
        ) : isVoiceMessage ? (
          <VoiceMessagePlayer event={event} />
        ) : isCalendarEvent ? (
          <CalendarEventContent event={event} compact />
        ) : isMusicTrack ? (
          <MusicTrackContent event={event} />
        ) : isMusicPlaylist ? (
          <MusicPlaylistContent event={event} />
        ) : isPodcastEpisode ? (
          <PodcastEpisodeContent event={event} />
        ) : isPodcastTrailer ? (
          <PodcastTrailerContent event={event} />
        ) : isGitRepo ? (
          <GitRepoCard event={event} />
        ) : isPatch ? (
          <PatchCard event={event} />
        ) : isPullRequest ? (
          <Suspense fallback={<Skeleton className="h-24 w-full rounded-lg" />}>
            <PullRequestCard event={event} />
          </Suspense>
        ) : isIssue ? (
          <Suspense fallback={<Skeleton className="h-24 w-full rounded-lg" />}>
            <IssueCard event={event} />
          </Suspense>
        ) : isPrUpdate ? (
          <PrUpdateCard event={event} />
        ) : isGitStatus ? (
          <Suspense fallback={<Skeleton className="h-24 w-full rounded-lg" />}>
            <GitStatusCard event={event} />
          </Suspense>
        ) : isRepoState ? (
          <RepoStateCard event={event} />
        ) : isCustomNip ? (
          <Suspense fallback={<Skeleton className="h-24 w-full rounded-lg" />}>
            <CustomNipCard event={event} />
          </Suspense>
        ) : isNsite ? (
          <NsiteCard event={event} />
        ) : isSoftwareApp ? (
          <div className="mt-2 object-card">
            <div className="px-3.5 pb-3.5 pt-3">
              <SoftwareAppContent event={event} compact />
            </div>
          </div>
        ) : isSoftwareRelease ? (
          <div className="mt-2 object-card">
            <div className="px-3.5 pb-3.5 pt-3">
              <SoftwareReleaseContent event={event} compact />
            </div>
          </div>
        ) : isSoftwareAsset ? (
          <div className="mt-2 object-card">
            <div className="px-3.5 pb-3.5 pt-3">
              <SoftwareAssetContent event={event} compact />
            </div>
          </div>
        ) : isAppHandler ? (
          <AppHandlerContent event={event} compact />
        ) : isEncryptedDM ? (
          <EncryptedMessageContent event={event} compact />
        ) : isLetter ? (
          <EncryptedLetterContent event={event} compact />
        ) : isLoveList ? (
          <LoveListContent event={event} compact />
        ) : isTop8 ? (
          <Top8Content event={event} compact />
        ) : isHighlight ? (
          <HighlightContent event={event} />
        ) : isTarotReading ? (
          <TarotReadingCard event={event} />
        ) : isWebBookmark ? (
          <WebBookmarkContent event={event} />
        ) : isStatus ? (
          <StatusContent event={event} />
        ) : isRoom ? (
          <InteractiveRoomContent event={event} />
        ) : isAttestation ? (
          <AttestationContent event={event} />
        ) : isReport ? (
          <ReportContent event={event} />
        ) : isCampaign ? (
          <CampaignContent event={event} />
        ) : isQuiz ? (
          <QuizContent event={event} />
        ) : isQuizResult ? (
          <QuizResultContent event={event} />
        ) : isProfile ? (
          <ProfileCardContent event={event} />
        ) : isBlobbiState ? (
          <Suspense fallback={<Skeleton className="h-24 w-full rounded-lg" />}>
            <BlobbiStateCard event={event} lookMode="follow-pointer" interactionReaction={blobbiReactionState} />
          </Suspense>
        ) : isZap ? (
          <ZapContent event={event} recipientPubkey={profileZapRecipient} />
        ) : isUnknownKind ? (
          <UnknownKindContent event={event} />
        ) : (
          <TruncatedNoteContent
            event={event}
          />
        )}
        </MediaGateProvider>
      </ContentWarningGuard>
      </ErrorBoundary>
    </>
  );

  // Shared author info block — min-h-[42px] keeps the container the same height
  // whether the skeleton or the resolved profile is rendered, preventing layout shifts.
  const authorInfo = author.isLoading ? (
    <div className="min-w-0 min-h-[42px] flex flex-col justify-center space-y-1.5">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-3 w-36" />
    </div>
  ) : (
    <div className="min-w-0 flex-1 min-h-[42px] flex flex-col justify-center">
      <div className="flex items-center gap-1.5">
        <ProfileHoverCard pubkey={event.pubkey} asChild>
          <Link
            to={profileUrl}
            className="font-bold text-[15px] can-hover:underline truncate"
            onClick={(e) => e.stopPropagation()}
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
        {authorIsLoved && (
          <Heart
            className="size-3.5 shrink-0 text-red-500 fill-red-500"
            aria-label={intl.formatMessage({ id: "noteCard.lovedAuthor", defaultMessage: "On your Love List" })}
            role="img"
          />
        )}
        {metadata?.bot && (
          <span className="text-xs text-primary shrink-0" title={intl.formatMessage({ id: "noteCard.botAccount", defaultMessage: "Bot account" })}>
            🤖
          </span>
        )}
      </div>
      <div className="flex items-center gap-1 text-sm text-muted-foreground min-w-0 pr-2">
        {nip05 && nip05Pending && <Skeleton className="h-3 w-24" />}
        {nip05 && nip05Pending && <span className="shrink-0">·</span>}
        {nip05 && nip05Verified && (
          <Nip05Badge nip05={nip05} pubkey={event.pubkey} />
        )}
        {nip05 && nip05Verified && <span className="shrink-0">·</span>}
        {/* Real permalink: native middle-click / "open in new tab" work without
            a scripted popup (NoScript blocks window.open even for allowed
            origins). Left-click routes through openPost() to keep the
            event-cache seeding that plain <Link> navigation would skip. */}
        <Link
          to={`/${encodedId}`}
          className="shrink-0 can-hover:underline whitespace-nowrap"
          onClick={(e) => {
            e.stopPropagation();
            if (isNewTabClick(e)) return;
            e.preventDefault();
            openPost();
          }}
        >
          {timeAgo(event.created_at, intl)}
        </Link>
      </div>
    </div>
  );

  // Shared avatar element
  const avatarElement = author.isLoading ? (
    <Skeleton
      className={cn(
        threaded || threadedLast ? "size-10" : "size-11",
        "rounded-full shrink-0",
      )}
    />
  ) : (
    <ProfileHoverCard pubkey={event.pubkey} asChild>
      <Link
        to={profileUrl}
        className="relative shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <Avatar shape={avatarShape} className={threaded || threadedLast ? "size-10" : "size-11"}>
          <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
          <AvatarFallback className="bg-primary/20 text-primary text-sm">
            <AvatarInitial name={displayName} id={event.pubkey} />
          </AvatarFallback>
        </Avatar>
        {/* Birthday party hat — perched on the author's avatar all day.
            Seated well onto the head (not floating above it) because the
            card wrapper is overflow-hidden with only ~12px of top padding —
            anything poking further up gets clipped. */}
        {isAuthorBirthday && (
          <div className="pointer-events-none absolute -top-3.5 -right-2 z-10 rotate-[18deg]">
            <PartyHat className="size-8 drop-shadow-sm" pomScale={1.15} />
          </div>
        )}
      </Link>
    </ProfileHoverCard>
  );

  // ── Shared action buttons (used in all layouts) ──
  // Most cards bind the bar to `event`. Profile-zap cards bind it to the
  // recipient's kind-0 profile event instead, so reply/repost/react/zap
  // operate on the identity event the zap actually targeted.
  const renderActionButtons = (opts?: {
    target?: NostrEvent;
    targetStats?: typeof stats;
    canZap?: boolean;
    onReply?: () => void;
    onMore?: () => void;
  }) => {
    const t = opts?.target ?? event;
    const s = opts?.targetStats ?? stats;
    const cz = opts?.canZap ?? canZapAuthor;
    const reply = opts?.onReply ?? (() => setReplyOpen(true));
    const more = opts?.onMore ?? (() => setMoreMenuOpen(true));
    return (
      <div className={cn("flex items-center mt-3 -ml-2", showBlobbiInteract ? "gap-4 sm:gap-5" : "gap-5")}>
        <button
          type="button"
          className={cn("flex items-center gap-1.5 rounded-full text-muted-foreground can-hover:text-primary can-hover:bg-primary/10 action-press", showBlobbiInteract ? "p-1.5 sm:p-2" : "p-2")}
          title={intl.formatMessage({ id: "noteCard.reply", defaultMessage: "Reply" })}
          onClick={(e) => {
            e.stopPropagation();
            impactLight();
            reply();
          }}
        >
          <MessageCircle className={showBlobbiInteract ? "size-[18px] sm:size-5" : "size-5"} />
          <AnimatedCount value={s?.replies ?? 0} className="text-sm" />
        </button>

        <RepostMenu event={t}>
          {(isReposted: boolean) => (
            <button
              type="button"
              className={cn(`flex items-center gap-1.5 rounded-full action-press ${isReposted ? "text-accent can-hover:text-accent/80 can-hover:bg-accent/10" : "text-muted-foreground can-hover:text-accent can-hover:bg-accent/10"}`, showBlobbiInteract ? "p-1.5 sm:p-2" : "p-2")}
              title={isReposted ? intl.formatMessage({ id: "noteCard.undoRepost", defaultMessage: "Undo repost" }) : intl.formatMessage({ id: "noteCard.repost", defaultMessage: "Repost" })}
            >
              <RepostIcon className={showBlobbiInteract ? "size-[18px] sm:size-5" : "size-5"} />
              <AnimatedCount value={(s?.reposts ?? 0) + (s?.quotes ?? 0)} className="text-sm" />
            </button>
          )}
        </RepostMenu>

        <ReactionButton
          reactedEvent={t}
          reactionCount={s?.reactions}
        />

        {showBlobbiInteract && (
          <Suspense fallback={null}>
            <BlobbiSocialActions event={t} source="blobbi-feed" onInteractionSuccess={handleBlobbiInteractionSuccess} />
          </Suspense>
        )}

        {cz && (
          <ZapDialog target={t}>
            <button
              type="button"
              className={cn(
                "flex items-center gap-1.5 rounded-full action-press",
                "text-muted-foreground can-hover:text-amber-500 can-hover:bg-amber-500/10",
                showBlobbiInteract ? "p-1.5 sm:p-2" : "p-2",
              )}
              title={intl.formatMessage({ id: "noteCard.zap", defaultMessage: "Zap" })}
            >
              <Zap
                className={showBlobbiInteract ? "size-[18px] sm:size-5" : "size-5"}
                fill="none"
              />
              <AnimatedCount value={s?.zapAmount ?? 0} format={(n) => formatMoney(n, { layout: 'compact' })} className="text-sm" />
            </button>
          </ZapDialog>
        )}

        <button
          type="button"
          className={cn("rounded-full text-muted-foreground can-hover:text-primary can-hover:bg-primary/10 action-press", showBlobbiInteract ? "p-1.5 sm:p-2" : "p-2")}
          title={intl.formatMessage({ id: "noteCard.more", defaultMessage: "More" })}
          onClick={(e) => {
            e.stopPropagation();
            more();
          }}
        >
          <MoreHorizontal className={showBlobbiInteract ? "size-[18px] sm:size-5" : "size-5"} />
        </button>
      </div>
    );
  };

  const actionButtons = renderActionButtons();

  // Wrapper header — shown above activity-card layouts (reaction/repost/zap/poll vote)
  // and above the normal layout when this event was surfaced via a repost,
  // reaction, or zap. The activity-card branches (and the vanish layout below)
  // return early so it needs to be computed up here.
  const wrapperHeader = header ? header : reactedBy ? (
    <EventActionHeader
      pubkey={reactedBy.pubkey}
      icon={SmilePlus}
      iconNode={
        <span className="size-4 translate-y-px flex items-center justify-center leading-none">
          <ReactionEmoji
            content={reactedBy.event.content}
            tags={reactedBy.event.tags}
            pubkey={reactedBy.event.pubkey}
            className="inline-block h-4 w-4 object-contain"
          />
        </span>
      }
      action={intl.formatMessage({ id: "noteCard.wrapper.reacted", defaultMessage: "reacted to" })}
      actionEvent={reactedBy.event}
    />
  ) : zappedBy ? (
    <EventActionHeader
      pubkey={zappedBy.pubkey}
      icon={Zap}
      iconClassName="text-amber-500"
      action={intl.formatMessage({ id: "noteCard.wrapper.zapped", defaultMessage: "zapped" })}
      actionEvent={zappedBy.event}
      extra={zappedBySats > 0 || unverifiedZapLabel ? (
        <>
          {zappedBySats > 0 && (
            <span className="font-semibold text-amber-500">
              {formatMoney(zappedBySats)}
            </span>
          )}
          {unverifiedZapLabel}
        </>
      ) : undefined}
    />
  ) : repostedBy ? (
    <EventActionHeader
      pubkey={repostedBy}
      icon={RepostIcon}
      iconClassName="text-accent"
      action={intl.formatMessage({ id: "noteCard.wrapper.reposted", defaultMessage: "reposted" })}
      actionEvent={repostEvent}
    />
  ) : undefined;

  // ── Vanish layout (kind 62) — dramatic card, no author row ──
  if (isVanish) {
    // Threaded vanish (ancestor in a reply thread — needs connector line + avatar column)
    if (threaded || threadedLast) {
      return (
        <article
          className={cn(
            "px-4 pt-3 can-hover:bg-secondary/30 transition-colors cursor-pointer overflow-hidden",
            threaded ? "pb-0" : "pb-3 border-b border-border-subtle",
            className,
          )}
          onClick={handleCardClick}
          onAuxClick={handleAuxClick}
        >
          <div className="flex gap-3">
            <div className="flex flex-col items-center">
              {avatarElement}
              {threaded && (
                <div className={cn("w-0.5 flex-1 mt-2 rounded-full", threadedLineClassName || "bg-foreground/20")} />
              )}
            </div>
            <div className={cn("flex-1 min-w-0", threaded && "pb-3")}>
              {wrapperHeader}
              <VanishCardCompact event={event} timestamp={timeAgo(event.created_at, intl)} />
              {!compact && (
                <>
                  {actionButtons}
                  <NoteMoreMenu event={event} open={moreMenuOpen} onOpenChange={setMoreMenuOpen} />
                  <ReplyComposeModal event={event} open={replyOpen} onOpenChange={setReplyOpen} />
                </>
              )}
            </div>
          </div>
        </article>
      );
    }

    return (
      <article
        className={cn(
          "px-4 py-3 border-b border-border-subtle can-hover:bg-secondary/30 transition-colors cursor-pointer overflow-hidden",
          className,
        )}
        onClick={handleCardClick}
        onAuxClick={handleAuxClick}
      >
        {wrapperHeader}
        <VanishCardCompact event={event} />
        {!compact && (
          <>
            {actionButtons}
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
          </>
        )}
      </article>
    );
  }

  // ── Profile-targeted zap layout (kind 8333 / 9735) ──
  // Used when the zap has no resolvable target note — either because
  // it tips a profile directly (no `e` tag) or because the e-tagged
  // target note couldn't be fetched from the user's relays. Either
  // way there's no underlying content to render. We mirror the
  // e-tagged zap layout: the `EventActionHeader` ("X zapped — Y
  // sats") sits on top (the verb itself links to the zap event),
  // then the recipient's author header (avatar + display name +
  // nip05 + timestamp) takes the place of the would-be target note's
  // author block, with the standard action bar attached to the
  // recipient's kind-0 event below. Clicking the card navigates to
  // the recipient's profile.
  // ── Zap-as-reply layout (kind 9735 / 8333) ──
  // In a reply thread, a zap that carries a comment reads better as a normal
  // reply: the sender's avatar and name head the card, the comment is the
  // body, and a small amber badge marks it (and shows the amount) as a zap.
  // ── Standalone zap layout (kind 9735 / 8333) ──
  // A zap surfaced on its own in a feed because someone reacted to,
  // reposted, or zapped it. The zap is the post being acted on, so it renders
  // as one card — "sender zapped recipient", amount, comment, and the zapped
  // note inside — instead of the one-line activity row, which only makes
  // sense as a footnote to the zapped post.
  if (isZap && !zapAsReply && !threaded && !threadedLast && (reactedBy || repostedBy || zappedBy)) {
    const recipient = [
      ...new Set(event.tags.filter(([n]) => n === "p").map(([, v]) => v).filter(isNostrId)),
    ].find((pk) => pk !== zapSenderPubkey);
    const zappedEventId = event.tags.find(([n]) => n === "e")?.[1];
    return (
      <article
        className={cn(
          "relative px-4 py-3 border-b border-border-subtle can-hover:bg-secondary/30 transition-colors cursor-pointer overflow-hidden",
          highlight && "motion-safe:animate-highlight-fade",
          className,
        )}
        onClick={handleCardClick}
        onAuxClick={handleAuxClick}
      >
        {wrapperHeader}
        <StandaloneZapBody
          event={event}
          sender={zapSenderPubkey || undefined}
          amountSats={ownZapSats}
          message={extractZapMessage(event) || (event.kind === 8333 ? event.content : "")}
          recipient={recipient}
          zappedEventId={isNostrId(zappedEventId) ? zappedEventId : undefined}
        />
        {actionButtons}
        <NoteMoreMenu event={event} open={moreMenuOpen} onOpenChange={setMoreMenuOpen} />
        <ReplyComposeModal event={event} open={replyOpen} onOpenChange={setReplyOpen} />
      </article>
    );
  }

  if (isZap && zapAsReply) {
    const zapAmountSats = ownZapSats;
    const zapMessage = extractZapMessage(event) || (event.kind === 8333 ? event.content : "");
    // Who/what is being zapped — the `p` recipients (validated, sender excluded)
    // and the zapped event, mirroring a reply's "Replying to" context row.
    const zapRecipients = [
      ...new Set(event.tags.filter(([n]) => n === "p").map(([, v]) => v).filter(isNostrId)),
    ].filter((pk) => pk !== zapSenderPubkey);
    const zappedEventId = event.tags.find(([n]) => n === "e")?.[1];
    return (
      <article
        className={cn(
          "relative px-4 py-3 border-b border-border-subtle can-hover:bg-secondary/30 transition-colors cursor-pointer overflow-hidden",
          highlight && "motion-safe:animate-highlight-fade",
          className,
        )}
        onClick={handleCardClick}
        onAuxClick={handleAuxClick}
      >
        {/* Header: sender avatar + name/badge stacked (normal-reply style) */}
        <div className="flex items-center gap-3">
          {zapSender.isLoading ? (
            <Skeleton className="size-11 rounded-full shrink-0" />
          ) : (
            <ProfileHoverCard pubkey={zapSenderPubkey} asChild>
              <Link to={zapSenderUrl} className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                <Avatar shape={zapSenderShape} className="size-11">
                  <AvatarImage src={zapSenderMeta?.picture} imeta={zapSender.data?.imeta?.picture} alt={zapSenderName} />
                  <AvatarFallback className="bg-primary/20 text-primary text-sm">
                    <AvatarInitial name={zapSenderName} id={zapSenderPubkey} />
                  </AvatarFallback>
                </Avatar>
              </Link>
            </ProfileHoverCard>
          )}
          <div className="min-w-0 flex-1 min-h-[42px] flex flex-col justify-center">
            <div className="flex items-center gap-1.5">
              <ProfileHoverCard pubkey={zapSenderPubkey} asChild>
                <Link
                  to={zapSenderUrl}
                  className="font-bold text-[15px] can-hover:underline truncate"
                  onClick={(e) => e.stopPropagation()}
                >
                  {zapSender.data?.event ? (
                    <EmojifiedText tags={zapSender.data.event.tags}>{zapSenderName}</EmojifiedText>
                  ) : (
                    zapSenderName
                  )}
                </Link>
              </ProfileHoverCard>
              <span className="inline-flex items-center gap-1 text-sm font-semibold text-amber-500 shrink-0">
                <Zap className="size-3.5 fill-amber-500" />
                {zapAmountSats > 0 ? formatMoney(zapAmountSats) : <FormattedMessage id="noteCard.zappedBadge" defaultMessage="zapped" />}
              </span>
              {unverifiedZapLabel}
            </div>
            <div className="flex items-center gap-1 text-sm text-muted-foreground min-w-0 pr-2">
              {zapSenderNip05 && zapSenderNip05Pending && <Skeleton className="h-3 w-24" />}
              {zapSenderNip05 && zapSenderNip05Pending && <span className="shrink-0">·</span>}
              {zapSenderNip05 && zapSenderNip05Verified && (
                <Nip05Badge nip05={zapSenderNip05} pubkey={zapSenderPubkey} />
              )}
              {zapSenderNip05 && zapSenderNip05Verified && <span className="shrink-0">·</span>}
              <span className="shrink-0 whitespace-nowrap">{timeAgo(event.created_at, intl)}</span>
            </div>
          </div>
        </div>

        {/* "Zapping @recipient" context, mirroring a reply's "Replying to" row */}
        {zapRecipients.length > 0 && (
          <ReplyContext
            label={intl.formatMessage({ id: "noteCard.zapping", defaultMessage: "Zapping" })}
            pubkeys={zapRecipients}
            parentEventId={isNostrId(zappedEventId) ? zappedEventId : undefined}
          />
        )}

        {/* The zap comment, rendered as normal reply body text */}
        {zapMessage && (
          <div className="mt-2 whitespace-pre-wrap break-words">
            <NoteContent event={{ ...event, content: zapMessage }} className="text-[15px] leading-relaxed" />
          </div>
        )}

        {/* Standard reply interaction bar, bound to the zap event */}
        {actionButtons}
        <NoteMoreMenu event={event} open={moreMenuOpen} onOpenChange={setMoreMenuOpen} />
        <ReplyComposeModal event={event} open={replyOpen} onOpenChange={setReplyOpen} />
      </article>
    );
  }

  if (isZap && profileZapRecipient && !isMultiRecipientOnchainZap) {
    const zapSats = ownZapSats;
    // Kind 8333: event.pubkey is the sender. Kind 9735: P tag / description.pubkey.
    const senderPubkey = event.kind === 8333 ? event.pubkey : (zapSenderPubkey || event.pubkey);
    const onRecipientClick = (e: React.MouseEvent) => {
      if (isInteractiveTarget(e)) return;
      openRecipient(e);
    };
    const onRecipientAuxClick = (e: React.MouseEvent) => {
      if (isInteractiveTarget(e)) return;
      auxOpenRecipient(e);
    };
    return (
      <article
        className={cn(
          "px-4 py-3 border-b border-border-subtle can-hover:bg-secondary/30 transition-colors cursor-pointer overflow-hidden",
          highlight && "motion-safe:animate-highlight-fade",
          className,
        )}
        onClick={onRecipientClick}
        onAuxClick={onRecipientAuxClick}
      >
        <EventActionHeader
          pubkey={senderPubkey}
          icon={Zap}
          iconClassName="text-amber-500"
          action={intl.formatMessage({ id: "noteCard.wrapper.zapped", defaultMessage: "zapped" })}
          actionEvent={event}
          extra={zapSats > 0 || unverifiedZapLabel ? (
            <>
              {zapSats > 0 && (
                <span className="font-semibold text-amber-500">
                  {formatMoney(zapSats)}
                </span>
              )}
              {unverifiedZapLabel}
            </>
          ) : undefined}
        />
        {/* Recipient's profile header — matches the normal kind-1 author block. */}
        <div className="flex items-center gap-3">
          {recipient.isLoading ? (
            <Skeleton className="size-11 rounded-full shrink-0" />
          ) : (
            <ProfileHoverCard pubkey={profileZapRecipient} asChild>
              <Link
                to={recipientUrl}
                className="shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <Avatar shape={recipientShape} className="size-11">
                  <AvatarImage src={recipientMeta?.picture} imeta={recipient.data?.imeta?.picture} alt={recipientName} />
                  <AvatarFallback className="bg-primary/20 text-primary text-sm">
                    <AvatarInitial name={recipientName} id={profileZapRecipient} />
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
                <ProfileHoverCard pubkey={profileZapRecipient} asChild>
                  <Link
                    to={recipientUrl}
                    className="font-bold text-[15px] can-hover:underline truncate"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {recipient.data?.event ? (
                      <EmojifiedText tags={recipient.data.event.tags}>
                        {recipientName}
                      </EmojifiedText>
                    ) : (
                      recipientName
                    )}
                  </Link>
                </ProfileHoverCard>
                {recipientMeta?.bot && (
                  <span className="text-xs text-primary shrink-0" title={intl.formatMessage({ id: "noteCard.botAccount", defaultMessage: "Bot account" })}>
                    🤖
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 text-sm text-muted-foreground min-w-0 pr-2">
                {recipientNip05 && recipientNip05Pending && <Skeleton className="h-3 w-24" />}
                {recipientNip05 && recipientNip05Pending && <span className="shrink-0">·</span>}
                {recipientNip05 && recipientNip05Verified && (
                  <Nip05Badge nip05={recipientNip05} pubkey={profileZapRecipient} />
                )}
                {recipientNip05 && recipientNip05Verified && <span className="shrink-0">·</span>}
                <span className="shrink-0 can-hover:underline whitespace-nowrap">
                  {timeAgo(event.created_at, intl)}
                </span>
              </div>
            </div>
          )}
        </div>
        {!compact && recipientEvent && (
          <>
            {renderActionButtons({
              target: recipientEvent,
              targetStats: recipientStats,
              canZap: canZapRecipient,
              onReply: () => setRecipientReplyOpen(true),
              onMore: () => setRecipientMoreMenuOpen(true),
            })}
            <NoteMoreMenu
              event={recipientEvent}
              open={recipientMoreMenuOpen}
              onOpenChange={setRecipientMoreMenuOpen}
            />
            <ReplyComposeModal
              event={recipientEvent}
              open={recipientReplyOpen}
              onOpenChange={setRecipientReplyOpen}
            />
          </>
        )}
      </article>
    );
  }

  // ── Follow update layout (kind 3) ──
  // A social activity card ("chad started following ...") rather than a full
  // note with author header, nip05 line, kind header, and action bar.
  if (isFollowUpdate) {
    return (
      <FollowUpdateCard
        event={event}
        header={wrapperHeader}
        threaded={threaded} threadedLast={threadedLast} threadedLineClassName={threadedLineClassName}
        className={className} onClick={handleCardClick} onAuxClick={handleAuxClick}
      />
    );
  }

  // ── Reaction layout (kind 7) ──
  if (isReaction) {
    const iconSize = threaded || threadedLast ? "size-10" : "size-11";
    return (
      <ActivityCard
        header={wrapperHeader}
        icon={
          <div className={cn("flex items-center justify-center rounded-full bg-pink-500/10 shrink-0 text-lg leading-none", iconSize)}>
            <ReactionEmoji content={event.content} tags={event.tags} pubkey={event.pubkey} className="h-5 w-5 object-contain" />
          </div>
        }
        actorRow={
          <ActorRow pubkey={event.pubkey} profileUrl={profileUrl} avatarShape={avatarShape} picture={metadata?.picture} pictureImeta={author.data?.imeta?.picture}
            displayName={displayName} authorEvent={author.data?.event} isLoading={author.isLoading} label={intl.formatMessage({ id: "noteCard.actor.reacted", defaultMessage: "reacted" })} timestampLabel={timeAgo(event.created_at, intl)} />
        }
        threaded={threaded} threadedLast={threadedLast} threadedLineClassName={threadedLineClassName}
        className={className} onClick={handleCardClick} onAuxClick={handleAuxClick}
      />
    );
  }

  // ── Repost layout (kind 6 / 16) ──
  if (isRepost) {
    const iconSize = threaded || threadedLast ? "size-10" : "size-11";
    return (
      <ActivityCard
        header={wrapperHeader}
        icon={
          <div className={cn("flex items-center justify-center rounded-full bg-accent/10 shrink-0", iconSize)}>
            <RepostIcon className="size-5 text-accent" />
          </div>
        }
        actorRow={
          <ActorRow pubkey={event.pubkey} profileUrl={profileUrl} avatarShape={avatarShape} picture={metadata?.picture} pictureImeta={author.data?.imeta?.picture}
            displayName={displayName} authorEvent={author.data?.event} isLoading={author.isLoading} label={intl.formatMessage({ id: "noteCard.actor.reposted", defaultMessage: "reposted" })} timestampLabel={timeAgo(event.created_at, intl)} />
        }
        threaded={threaded} threadedLast={threadedLast} threadedLineClassName={threadedLineClassName}
        className={className} onClick={handleCardClick} onAuxClick={handleAuxClick}
      />
    );
  }

  // ── Zap receipt layout (kind 9735 / 8333) ──
  // Skipped when `profileZapRecipient` is set AND the event has a single
  // recipient — those are profile-targeted zaps that render with the
  // "recipient as headline" layout above. Multi-recipient kind 8333 events
  // fall through to this branch even when `profileZapRecipient` is set, so
  // the avatar stack can replace the single-recipient layout.
  if (isZap && (!profileZapRecipient || isMultiRecipientOnchainZap)) {
    // `ownZapSats` handles both kinds — kind 9735 reads the bolt11
    // millisats and divides by 1000; kind 8333 uses the amount verified
    // against its transaction (already in sats).
    const zapAmountSats = ownZapSats;
    const zapMessage = extractZapMessage(event);
    const iconSize = threaded || threadedLast ? "size-10" : "size-11";
    // Multi-recipient batch zap (NIP-BC) — render the recipient pubkeys as
    // an avatar stack in the card body. The "zapped N people" verb in the
    // ActorRow makes the count explicit; the stack shows who.
    const zapRecipients = isMultiRecipientOnchainZap ? extractOnchainZapRecipients(event) : [];
    return (
      <ActivityCard
        header={wrapperHeader}
        icon={
          <div className={cn("flex items-center justify-center rounded-full bg-amber-500/10 shrink-0", iconSize)}>
            <Zap className="size-5 text-amber-500 fill-amber-500" />
          </div>
        }
        actorRow={
          <ActorRow pubkey={zapSenderPubkey} profileUrl={zapSenderUrl} avatarShape={zapSenderShape} picture={zapSenderMeta?.picture} pictureImeta={zapSender.data?.imeta?.picture}
            displayName={zapSenderName} authorEvent={zapSender.data?.event} isLoading={zapSender.isLoading}
            label={isMultiRecipientOnchainZap
              ? intl.formatMessage({ id: "noteCard.actor.zappedPeople", defaultMessage: "zapped {count, plural, one {# person} other {# people}}" }, { count: zapRecipients.length })
              : intl.formatMessage({ id: "noteCard.actor.zapped", defaultMessage: "zapped" })}
            timestampLabel={timeAgo(event.created_at, intl)}
            extra={zapAmountSats > 0 || unverifiedZapLabel ? (
              <>
                {zapAmountSats > 0 && (
                  <span className="text-sm font-semibold text-amber-500 shrink-0">
                    {formatMoney(zapAmountSats)}
                  </span>
                )}
                {unverifiedZapLabel}
              </>
            ) : undefined}
          />
        }
        threaded={threaded} threadedLast={threadedLast} threadedLineClassName={threadedLineClassName}
        className={className} onClick={handleCardClick} onAuxClick={handleAuxClick}
      >
        {isMultiRecipientOnchainZap && zapRecipients.length > 0 && (
          <div className="mt-1.5">
            <PeopleAvatarStack pubkeys={zapRecipients} size="sm" maxVisible={6} />
          </div>
        )}
        {zapMessage && <p className="text-xs text-muted-foreground italic mt-1">&ldquo;{zapMessage}&rdquo;</p>}
      </ActivityCard>
    );
  }

  // ── Poll vote layout (kind 1018) ──
  if (isPollVote) {
    const iconSize = threaded || threadedLast ? "size-10" : "size-11";
    return (
      <ActivityCard
        header={wrapperHeader}
        icon={
          <ProfileHoverCard pubkey={event.pubkey} asChild>
            <Link to={profileUrl} className="shrink-0" onClick={(e) => e.stopPropagation()}>
              <Avatar shape={avatarShape} className={iconSize}>
                <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
                <AvatarFallback className="bg-primary/20 text-primary text-sm"><AvatarInitial name={displayName} id={event.pubkey} /></AvatarFallback>
              </Avatar>
            </Link>
          </ProfileHoverCard>
        }
        actorRow={
          <div className="flex items-center gap-1.5">
            <ProfileHoverCard pubkey={event.pubkey} asChild>
              <Link to={profileUrl} className="font-semibold text-sm can-hover:underline truncate" onClick={(e) => e.stopPropagation()}>
                {author.data?.event ? <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText> : displayName}
              </Link>
            </ProfileHoverCard>
            <span className="text-sm text-muted-foreground shrink-0">
              <FormattedMessage id="noteCard.actor.voted" defaultMessage="voted" />
            </span>
            <span className="text-xs text-muted-foreground ml-auto shrink-0">{timeAgo(event.created_at, intl)}</span>
          </div>
        }
        threaded={threaded} threadedLast={threadedLast} threadedLineClassName={threadedLineClassName}
        className={className} onClick={handleCardClick} onAuxClick={handleAuxClick}
      >
        {pollVoteLabel && <p className="text-sm font-semibold mt-0.5 truncate">{pollVoteLabel}</p>}
      </ActivityCard>
    );
  }

  // ── Threaded layout (with or without connector line) ──
  if (threaded || threadedLast) {
    // Kind action header (e.g. "updated their badges") — same logic as normal layout
    const threadedKindHeader = !repostedBy && !reactedBy && !zappedBy && !profileZapRecipient && !hideKindHeader
      ? isGitStatus
        ? <GitStatusActionHeader event={event} />
        : KIND_HEADER_MAP[event.kind]
        ? <KindActionHeader event={event} config={KIND_HEADER_MAP[event.kind]} />
        : null
      : null;

    return (
      <article
        className={cn(
          "px-4 pt-3 can-hover:bg-secondary/30 transition-colors cursor-pointer overflow-hidden",
          threaded ? "pb-0" : "pb-3 border-b border-border-subtle",
          className,
        )}
        onClick={handleCardClick}
        onAuxClick={handleAuxClick}
      >
        {wrapperHeader ?? threadedKindHeader}
        <div className="flex gap-3">
          <div className="flex flex-col items-center">
            {avatarElement}
            {threaded && (
              <div className={cn("w-0.5 flex-1 mt-2 rounded-full", threadedLineClassName || "bg-foreground/20")} />
            )}
          </div>
          <div className={cn("flex-1 min-w-0", threaded && "pb-3")}>
            {authorInfo}
            {contentBlock}
            {actionButtons}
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
          </div>
        </div>
      </article>
    );
  }

  // ── Normal layout ──
  return (
    <article
      ref={celebrationRef}
      className={cn(
        "relative px-4 py-3 border-b border-border-subtle can-hover:bg-secondary/30 transition-colors cursor-pointer overflow-hidden",
        highlight && "motion-safe:animate-highlight-fade",
        className,
      )}
      onClick={handleCardClick}
      onAuxClick={handleAuxClick}
    >
      {celebrating && celebration && <CelebrationOverlay variant={celebration} createdAt={event.created_at} />}
      {/* Action header — wrapper (repost/reaction/zap) takes priority, otherwise derived from event kind */}
      {wrapperHeader ? (
        wrapperHeader
      ) : !hideKindHeader && !profileZapRecipient && isGitStatus ? (
        <GitStatusActionHeader event={event} />
      ) : (
        !hideKindHeader && !profileZapRecipient && KIND_HEADER_MAP[event.kind] && (
          <KindActionHeader event={event} config={KIND_HEADER_MAP[event.kind]} />
        )
      )}

      {/* Header: avatar + name/handle stacked */}
      <div className="flex items-center gap-3">
        {avatarElement}
        {authorInfo}
        {isColor && <ColorMomentEyeButton event={event} />}
      </div>

      {contentBlock}

      {/* Action buttons — hidden in compact/embed mode */}
        {!compact && (
          <>
            {actionButtons}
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
          </>
        )}
    </article>
  );
});

/**
 * Per-card error boundary.
 *
 * A single malformed event (e.g. an attacker-controlled tag that trips
 * `nip19.*Encode`) must not take down the whole feed. The inner boundary in
 * `NoteCardImpl` only covers the kind-based content dispatch; this outer one
 * catches anything that throws elsewhere in the card — reply/comment context,
 * author header, action bars — and degrades to a `BrokenEventFallback`
 * tombstone instead of escaping to the app-level boundary in `MainLayout`.
 */
export function NoteCard(props: NoteCardProps) {
  // A zap, as the card itself or the "zapped" overlay on it, shows only once
  // it checks out: a Lightning receipt signed by the recipient's provider, an
  // on-chain zap verified against its transaction.
  const isZapKind = (kind: number) => kind === 9735 || kind === 8333;
  const receipt = isZapKind(props.event.kind)
    ? props.event
    : props.zappedBy && isZapKind(props.zappedBy.event.kind) ? props.zappedBy.event : undefined;
  const card = <NoteCardImpl {...props} />;
  return (
    <ErrorBoundary
      fallback={<BrokenEventFallback className={props.className} />}
      resetKeys={[props.event.id]}
    >
      {receipt ? (
        <ZapReceiptGate receipt={receipt} target={receipt === props.event ? undefined : props.event}>{card}</ZapReceiptGate>
      ) : <UnverifiedZapContext.Provider value={false}>{card}</UnverifiedZapContext.Provider>}
    </ErrorBoundary>
  );
}

const MAX_HEIGHT = 400; // px — posts taller than this get truncated

/**
 * Characters of a collapsed post to render. Always taller than
 * {@link MAX_HEIGHT} at feed type sizes, so a post longer than this is
 * truncated either way; rendering the rest behind the fold only costs DOM.
 * Spam posts run to 40KB with 1,500+ links each — ~3,200 DOM nodes per card
 * for 550px of visible content, 70k nodes on one hashtag feed.
 */
const COLLAPSED_CHARS = 2000;

/** `content` cut at the last whitespace before `limit`, so no token is split. */
function clipContent(content: string, limit: number): string {
  const head = content.slice(0, limit);
  const cut = head.search(/\s\S*$/);
  return cut > 0 ? head.slice(0, cut) : head;
}

/** Truncates long text note content with a "Read more" fade + button.
 *  Media attachments render inline within NoteContent at their original content position. */
function TruncatedNoteContent({
  event,
}: {
  event: NostrEvent;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const mediaDominant = isMediaDominantPost(event);

  // Collapsed and long: render only the head of the post. It still overflows
  // the fold, so the fade and "Read more" show as they would anyway.
  const clipped = !expanded && !mediaDominant && event.content.length > COLLAPSED_CHARS;
  const shownEvent = useMemo(
    () => (clipped ? { ...event, content: clipContent(event.content, COLLAPSED_CHARS) } : event),
    [clipped, event],
  );
  const truncated = overflows || clipped;

  // Set once a quote inside a post that fit expands: the post keeps fitting
  // instead of clipping the quote the user just opened.
  const embedExpandedRef = useRef(false);
  const onEmbedExpand = useCallback(() => {
    if (!truncatedRef.current) embedExpandedRef.current = true;
  }, []);
  const truncatedRef = useRef(false);
  truncatedRef.current = overflows || clipped;

  const measure = useCallback(() => {
    const el = contentRef.current;
    if (el && !embedExpandedRef.current) setOverflows(!mediaDominant && el.scrollHeight > MAX_HEIGHT);
  }, [mediaDominant]);

  // Measure whenever the content's box changes — first layout, expanding a
  // clipped post, width changes, images loading in. ResizeObserver reports
  // after layout, so reading scrollHeight there is free; measuring in the
  // mount effect forced a layout of the whole feed for every card.
  const innerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  // Except on a slide or a return, where the first frame is one the user is
  // watching and the page is laid out before paint anyway (to put the scroll
  // back): there a long post is folded before it is painted, not a frame after.
  useLayoutEffect(() => {
    if (isSlideRender()) measure();
  }, [measure]);

  return (
    <div className="mt-2 break-words overflow-hidden">
      <div
        ref={contentRef}
        style={
          !expanded && truncated
            ? { maxHeight: MAX_HEIGHT, overflow: "hidden" }
            : undefined
        }
        className="relative"
      >
        <div ref={innerRef}>
          <EmbedExpandContext.Provider value={onEmbedExpand}>
            <NoteContent event={shownEvent} className="text-[15px] leading-relaxed" />
          </EmbedExpandContext.Provider>
        </div>
        {!expanded && truncated && (
          <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-background to-transparent pointer-events-none" />
        )}
      </div>
      {truncated && (
        <button
          className="mt-1 text-sm text-primary can-hover:underline"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
        >
          {expanded
            ? <FormattedMessage id="noteCard.showLess" defaultMessage="Show less" />
            : <FormattedMessage id="noteCard.readMore" defaultMessage="Read more" />}
        </button>
      )}
    </div>
  );
}

// ── NIP-71 Video content (kinds 21 & 22) ──────────────────────────────────────

/** Parse the primary video url and thumbnail from NIP-71 imeta tags. */
function parseVideoImeta(tags: string[][]): {
  url?: string;
  thumbnail?: string;
  duration?: string;
  dim?: string;
  blurhash?: string;
  encryption?: FileEncryption;
} {
  const entry = parseFirstImeta(tags);
  if (entry) {
    return {
      url: entry.url,
      thumbnail: entry.thumbnail,
      duration: entry.duration,
      dim: entry.dim,
      blurhash: entry.blurhash,
      encryption: entry.encryption,
    };
  }
  // Fallback to plain url/thumb tags
  return {
    url: tags.find(([n]) => n === "url")?.[1],
    thumbnail:
      tags.find(([n]) => n === "thumb")?.[1] ??
      tags.find(([n]) => n === "image")?.[1],
  };
}

/** Format seconds into MM:SS / HH:MM:SS. */
function fmtDuration(seconds: string | undefined): string | undefined {
  const s = parseFloat(seconds ?? "");
  if (isNaN(s) || s <= 0) return undefined;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Inline video player for NIP-71 kind 21 and 34235 events. */
function VideoContent({ event }: { event: NostrEvent }) {
  const { url, thumbnail, duration, dim, blurhash, encryption } = useMemo(
    () => parseVideoImeta(event.tags),
    [event.tags],
  );
  const title = getTag(event.tags, "title");
  const description = event.content;
  const formattedDuration = fmtDuration(duration);
  const hashtags = event.tags.filter(([n]) => n === "t").map(([, v]) => v);

  if (!url) return null;

  return (
    <div className="mt-2 space-y-2">
      {title && <p className="font-semibold text-[15px]">{title}</p>}
      <MediaGate className="mt-0">
        <div className="relative">
          <VideoPlayer
            src={url}
            poster={thumbnail}
            encryption={encryption}
            dim={dim}
            blurhash={blurhash}
            title={title ?? undefined}
            className="mt-0"
          />
          {formattedDuration && (
            <div className="absolute bottom-2 right-2 bg-black/80 text-white text-[10px] px-1.5 py-0.5 rounded font-medium pointer-events-none">
              {formattedDuration}
            </div>
          )}
        </div>
      </MediaGate>
      {description && (
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          {description}
        </p>
      )}
      {hashtags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {hashtags.slice(0, 5).map((tag) => (
            <Link
              key={tag}
              to={`/t/${encodeURIComponent(tag)}`}
              className="text-xs text-primary can-hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              #{tag}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Media content for kind 22 / 34236 short-form video events — rendered at full card width. */
function VineMedia({
  imeta,
  hashtags,
}: {
  imeta?: { url?: string; thumbnail?: string; encryption?: FileEncryption };
  hashtags: string[];
}) {
  const intl = useIntl();
  const { config } = useAppContext();
  // The vine and its thumbnail are separate blobs under one key, so the
  // thumbnail can't be checked against the vine's `ox` hash or MIME type.
  const decrypted = useDecryptedFile(imeta?.url ?? '', imeta?.encryption);
  const decryptedThumb = useDecryptedFile(
    imeta?.thumbnail ?? '',
    imeta?.thumbnail && imeta.encryption ? companionEncryption(imeta.encryption) : undefined,
  );
  const videoUrl = decrypted.src;
  const thumbnailUrl = imeta?.thumbnail ? decryptedThumb.src : undefined;
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(isVineMuted);

  // Pause video when scrolled out of view
  useEffect(() => {
    const video = videoRef.current;
    const container = containerRef.current;
    if (!video || !container) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting && !video.paused) {
          video.pause();
        }
      },
      { threshold: 0.25 },
    );

    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const handlePlayToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      // If the autoplay-videos setting is off, a click-to-play is an explicit
      // user gesture and should play with sound — consistent with the regular
      // VideoPlayer. When autoplay is on, browsers require the initial play()
      // to be muted, so defer to the shared vine mute state.
      const startMuted = config.autoplayVideos ? isVineMuted() : false;
      video.muted = startMuted;
      video.play().then(() => {
        // Persist the choice so other vine players (and this one on next play)
        // follow suit until the user toggles mute again.
        setVineMuted(startMuted);
        setIsMuted(startMuted);
      }).catch(() => {
        // play blocked — retry muted as a fallback
        video.muted = true;
        video.play().then(() => {
          setVineMuted(true);
          setIsMuted(true);
        }).catch(() => {
          // still blocked — leave paused
        });
      });
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const handleMuteToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    const next = !video.muted;
    video.muted = next;
    setVineMuted(next);
    setIsMuted(next);
  };

  return (
    <>
      {imeta?.url && (
        <MediaGate className="mt-3">
        <div
          ref={containerRef}
          className={cn(
            'relative mt-3 rounded-2xl overflow-hidden cursor-pointer bg-black',
            // With preload="none" the <video> has no intrinsic height until it
            // plays. With no thumbnail to set the box height, fall back to a 16:9
            // box (most videos are landscape) instead of a square-ish sliver.
            !imeta.thumbnail && !isPlaying && 'aspect-video',
          )}
          onClick={handlePlayToggle}
        >
          {/* When there's a thumbnail it drives the box size (the <video> below
              is absolutely positioned on top); the plain <img> avoids WebView's
              native gray play-circle that a poster-bearing <video> would draw. */}
          {imeta.thumbnail && !isPlaying && (
            <img
              src={thumbnailUrl}
              alt=""
              aria-hidden
              className="w-full max-h-[70vh] object-cover"
              decoding="async"
            />
          )}
          <video
            ref={videoRef}
            src={videoUrl}
            data-no-native-poster=""
            poster={BLANK_POSTER}
            className={cn(
              'w-full max-h-[70vh] object-cover',
              // Fill on top of the thumbnail (which sets the height) when one is
              // present; otherwise lay out normally.
              imeta.thumbnail && !isPlaying && 'absolute inset-0 h-full',
            )}
            loop
            playsInline
            muted={isMuted}
            preload="none"
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
          />
          {!isPlaying && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/20">
              <div className="size-14 rounded-full bg-black/60 flex items-center justify-center backdrop-blur-sm">
                <Play className="size-7 text-white ml-1" fill="white" />
              </div>
            </div>
          )}
          {/* Mute/unmute toggle */}
          {isPlaying && (
            <button
              className="absolute bottom-2.5 right-2.5 z-10 size-8 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center text-white hover:bg-black/70 transition-colors"
              onClick={handleMuteToggle}
              aria-label={isMuted ? intl.formatMessage({ id: "noteCard.unmute", defaultMessage: "Unmute" }) : intl.formatMessage({ id: "noteCard.mute", defaultMessage: "Mute" })}
            >
              {isMuted ? (
                <VolumeX className="size-4" />
              ) : (
                <Volume2 className="size-4" />
              )}
            </button>
          )}
        </div>
        </MediaGate>
      )}

      {hashtags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {hashtags.slice(0, 5).map((tag) => (
            <Link
              key={tag}
              to={`/t/${encodeURIComponent(tag)}`}
              className="text-xs text-primary can-hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              #{tag}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

/** Inline content for kind 30311 live stream events. */
function StreamContent({ event }: { event: NostrEvent }) {
  const intl = useIntl();
  const title = getTag(event.tags, "title") || intl.formatMessage({ id: "noteCard.untitledStream", defaultMessage: "Untitled Stream" });
  const summary = getTag(event.tags, "summary");
  const imageUrl = sanitizeUrl(getTag(event.tags, "image"));
  const streamingUrl = sanitizeUrl(getTag(event.tags, "streaming"));
  const status = getEffectiveStreamStatus(event);
  const currentParticipants = getTag(event.tags, "current_participants");
  const statusConfig = getStreamStatusConfig(status, intl);

  const isLive = status === "live" && !!streamingUrl;

  const encodedId = useMemo(() => {
    const dTag = getTag(event.tags, "d") || "";
    return nip19.naddrEncode({
      kind: event.kind,
      pubkey: event.pubkey,
      identifier: dTag,
    });
  }, [event]);

  const { onClick: openPost } = useOpenPost(`/${encodedId}`);

  return (
    <div className="mt-2 space-y-2">
      {/* Stream player / thumbnail */}
      <div className="rounded-2xl overflow-hidden border border-border-subtle">
        {isLive ? (
          // Inline live player — clicks on the player are intercepted so they don't navigate away
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <LiveStreamPlayer
              src={streamingUrl}
              poster={imageUrl}
              title={title}
            />
            {/* Status + viewer overlay on top of the player */}
            <div className="absolute top-2 left-2 z-10 flex items-center gap-2 pointer-events-none">
              <Badge
                variant="outline"
                className={cn("text-[10px]", statusConfig.className)}
              >
                <div className="size-1.5 bg-white rounded-full animate-pulse mr-1" />
                {statusConfig.label}
              </Badge>
              {currentParticipants && (
                <span className="flex items-center gap-1 bg-black/60 text-white text-xs px-2 py-0.5 rounded">
                  <Users className="size-3" />
                  {currentParticipants}
                </span>
              )}
            </div>
          </div>
        ) : imageUrl ? (
          <div className="relative w-full aspect-video overflow-hidden bg-muted">
            <GatedImg
              src={imageUrl}
              alt=""
              className="w-full h-full object-cover"
              loading="lazy"
              onError={(e) => {
                (e.currentTarget.parentElement as HTMLElement).style.display =
                  "none";
              }}
              decoding="async"
            />
            <div className="absolute top-2 left-2">
              <Badge
                variant="outline"
                className={cn("text-[10px]", statusConfig.className)}
              >
                {statusConfig.label}
              </Badge>
            </div>
            {currentParticipants && (
              <div className="absolute bottom-2 right-2 flex items-center gap-1 bg-black/60 text-white text-xs px-2 py-0.5 rounded">
                <Users className="size-3" />
                {currentParticipants}
              </div>
            )}
          </div>
        ) : (
          // No image, no live stream — show a minimal placeholder with status
          <div className="flex items-center gap-3 px-3 py-2.5 bg-muted/40">
            <Radio className="size-4 text-primary shrink-0" />
            <Badge
              variant="outline"
              className={cn("text-[10px]", statusConfig.className)}
            >
              {status === "live" && (
                <div className="size-1.5 bg-white rounded-full animate-pulse mr-1" />
              )}
              {statusConfig.label}
            </Badge>
            {currentParticipants && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Users className="size-3" />
                {currentParticipants}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Title + summary — clickable to open stream details */}
      <button
        type="button"
        className="flex items-start gap-2 text-left w-full group"
        onClick={(e) => {
          e.stopPropagation();
          openPost(e);
        }}
      >
        <Radio className="size-4 text-primary shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-sm leading-snug line-clamp-2 group-hover:underline">
            {title}
          </h3>
          {summary && (
            <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
              {summary}
            </p>
          )}
        </div>
      </button>
    </div>
  );
}

export interface EventActionHeaderProps {
  /** Pubkey of the person performing the action. */
  pubkey: string;
  /** Lucide icon component shown to the left of the author name. */
  icon: React.ComponentType<{ className?: string }>;
  /**
   * Optional pre-rendered icon node that takes priority over `icon`. Use
   * this when the icon isn't a generic Lucide component — e.g. a reaction
   * emoji (`<ReactionEmoji>`) where the visual is data-driven. The node
   * is rendered as-is inside the same `w-11` slot, so it should size
   * itself (e.g. `className="size-4"`).
   */
  iconNode?: ReactNode;
  /** Optional className for the icon (defaults to text-primary). */
  iconClassName?: string;
  /** Verb phrase shown after the author name, e.g. "hid a" or "is streaming". */
  action: ReactNode;
  /** Optional noun shown after the verb, linked to a page route, e.g. "treasure" → /treasures. */
  noun?: string;
  /** Route to link the noun to, e.g. "/treasures". */
  nounRoute?: string;
  /**
   * Optional underlying event (reaction, zap, repost) that the verb should
   * link to. When provided, the entire verb (and the optional `extra`
   * suffix) is wrapped in a Link pointing at `/${nevent}` so the user
   * can navigate directly to the underlying event detail page.
   */
  actionEvent?: NostrEvent;
  /**
   * Optional inline content appended after the verb — used for the sats
   * amount on zap headers ("zapped · 1,234 sats"). Rendered inside the
   * same Link as the verb when `actionEvent` is set.
   */
  extra?: ReactNode;
}

/**
 * Picks the created / updated / fallback variant of an action header by the
 * event's `published_at` tag (mirrors `publishedAtAction`). `fallback` defaults to
 * `created`.
 */
function byPublishedAt<T>(event: NostrEvent, variants: { created: T; updated: T; fallback?: T }): T {
  const publishedAt = event.tags.find(([name]) => name === "published_at")?.[1];
  if (!publishedAt) return variants.fallback ?? variants.created;
  return publishedAt === String(event.created_at) ? variants.created : variants.updated;
}

/** Static config for deriving the action header from an event's kind and tags. */
interface KindHeaderConfig {
  icon: React.ComponentType<{ className?: string }>;
  iconClassName?: string;
  /**
   * Verb phrase shown after the author name, or a function that computes it
   * from the event. `<noun>…</noun>` chunks link to `nounRoute` when set.
   */
  message: MessageDescriptor | ((event: NostrEvent) => MessageDescriptor);
  /** ICU values for `message` derived from the event (e.g. a badge set's title). */
  values?: (event: NostrEvent) => Record<string, string>;
  nounRoute?: string;
}

const KIND_HEADER_MAP: Record<number, KindHeaderConfig> = {
  20: {
    icon: Camera,
    message: defineMessage({ id: "noteCard.header.photo", defaultMessage: "shared a <noun>photo</noun>" }),
    nounRoute: "/photos",
  },
  [MAGAZINE_KIND]: {
    icon: Newspaper,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.magazine.published", defaultMessage: "published a <noun>magazine</noun>" }),
      updated: defineMessage({ id: "noteCard.header.magazine.updated", defaultMessage: "updated a <noun>magazine</noun>" }),
    }),
  },
  [MAGAZINE_ISSUE_KIND]: {
    icon: Newspaper,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.magazineIssue.published", defaultMessage: "published a <noun>magazine issue</noun>" }),
      updated: defineMessage({ id: "noteCard.header.magazineIssue.updated", defaultMessage: "updated a <noun>magazine issue</noun>" }),
    }),
  },
  [EBOOK_KIND]: {
    icon: BookOpen,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.ebook.published", defaultMessage: "published an <noun>ebook</noun>" }),
      updated: defineMessage({ id: "noteCard.header.ebook.updated", defaultMessage: "updated an <noun>ebook</noun>" }),
    }),
  },
  4: {
    icon: Mail,
    message: defineMessage({ id: "noteCard.header.encryptedMessage", defaultMessage: "sent an <noun>encrypted message</noun>" }),
  },
  8211: {
    icon: Mail,
    message: defineMessage({ id: "noteCard.header.letter", defaultMessage: "sent a <noun>letter</noun>" }),
    nounRoute: "/letters",
  },
  [LOVE_LIST_KIND]: {
    icon: Heart,
    iconClassName: "text-red-500",
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.loveList.created", defaultMessage: "wrote their <noun>Love List</noun>" }),
      updated: defineMessage({ id: "noteCard.header.loveList.updated", defaultMessage: "updated their <noun>Love List</noun>" }),
      fallback: defineMessage({ id: "noteCard.header.loveList.updated", defaultMessage: "updated their <noun>Love List</noun>" }),
    }),
  },
  [TOP8_KIND]: {
    icon: Crown,
    iconClassName: "text-primary",
    // No nounRoute — /top-8 is the viewer's own editor, not an index of the
    // author's list, so linking the noun there would be a bait-and-switch.
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.top8.created", defaultMessage: "picked their <noun>Top 8</noun>" }),
      updated: defineMessage({ id: "noteCard.header.top8.updated", defaultMessage: "shuffled their <noun>Top 8</noun>" }),
      fallback: defineMessage({ id: "noteCard.header.top8.fallback", defaultMessage: "updated their <noun>Top 8</noun>" }),
    }),
  },
  [SNO_KIND]: {
    icon: Box,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.object.created", defaultMessage: "built a <noun>3D object</noun>" }),
      updated: defineMessage({ id: "noteCard.header.object.updated", defaultMessage: "updated a <noun>3D object</noun>" }),
    }),
    nounRoute: "/objects",
  },
  37516: {
    icon: ChestIcon,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.treasure.hid", defaultMessage: "hid a <noun>treasure</noun>" }),
      updated: defineMessage({ id: "noteCard.header.treasure.updated", defaultMessage: "updated a <noun>treasure</noun>" }),
    }),
    nounRoute: "/treasures",
  },
  7516: {
    icon: ChestIcon,
    message: defineMessage({ id: "noteCard.header.treasure.found", defaultMessage: "found a <noun>treasure</noun>" }),
    nounRoute: "/treasures",
  },
  [OCARINA_SONG_KIND]: {
    icon: OcarinaIcon,
    message: defineMessage({ id: "noteCard.header.ocarinaSong", defaultMessage: "played a <noun>song</noun>" }),
    nounRoute: "/ocarina",
  },
  37381: {
    icon: CardsIcon,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.deck.created", defaultMessage: "created a <noun>deck</noun>" }),
      updated: defineMessage({ id: "noteCard.header.deck.updated", defaultMessage: "updated a <noun>deck</noun>" }),
      fallback: defineMessage({ id: "noteCard.header.deck.shared", defaultMessage: "shared a <noun>deck</noun>" }),
    }),
    nounRoute: "/decks",
  },
  36767: {
    icon: Sparkles,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.theme.created", defaultMessage: "created a <noun>theme</noun>" }),
      updated: defineMessage({ id: "noteCard.header.theme.updated", defaultMessage: "updated a <noun>theme</noun>" }),
      fallback: defineMessage({ id: "noteCard.header.theme.shared", defaultMessage: "shared a <noun>theme</noun>" }),
    }),
    nounRoute: "/themes",
  },
  16767: {
    icon: Sparkles,
    // A 16767 is the theme the author is wearing, which may be someone else's
    // (credited inside the card), so it never claims they created it.
    message: (event) => isAdoptedActiveTheme(event)
      ? defineMessage({ id: "noteCard.header.activeTheme.using", defaultMessage: "is using a <noun>theme</noun>" })
      : defineMessage({ id: "noteCard.header.activeTheme.updated", defaultMessage: "updated their <noun>theme</noun>" }),
    nounRoute: "/themes",
  },
  30030: {
    icon: SmilePlus,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.emojiPack.created", defaultMessage: "created an <noun>emoji pack</noun>" }),
      updated: defineMessage({ id: "noteCard.header.emojiPack.updated", defaultMessage: "updated an <noun>emoji pack</noun>" }),
      fallback: defineMessage({ id: "noteCard.header.emojiPack.shared", defaultMessage: "shared an <noun>emoji pack</noun>" }),
    }),
    nounRoute: "/emojis",
  },
  30315: {
    icon: SmilePlus,
    message: defineMessage({ id: "noteCard.header.status", defaultMessage: "updated their <noun>status</noun>" }),
  },
  39701: {
    icon: Bookmark,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.webBookmark.created", defaultMessage: "bookmarked a <noun>web page</noun>" }),
      updated: defineMessage({ id: "noteCard.header.webBookmark.updated", defaultMessage: "updated a <noun>web page</noun>" }),
    }),
  },
  8: {
    icon: Award,
    message: defineMessage({ id: "noteCard.header.badgeAward", defaultMessage: "awarded a <noun>badge</noun>" }),
    nounRoute: "/badges",
  },
  30009: {
    icon: Award,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.badge.created", defaultMessage: "created a <noun>badge</noun>" }),
      updated: defineMessage({ id: "noteCard.header.badge.updated", defaultMessage: "updated a <noun>badge</noun>" }),
    }),
    nounRoute: "/badges",
  },
  10008: {
    icon: Award,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.profileBadges.created", defaultMessage: "created their <noun>badges</noun>" }),
      updated: defineMessage({ id: "noteCard.header.profileBadges.updated", defaultMessage: "updated their <noun>badges</noun>" }),
      fallback: defineMessage({ id: "noteCard.header.profileBadges.updated", defaultMessage: "updated their <noun>badges</noun>" }),
    }),
    nounRoute: "/badges",
  },
  30008: {
    icon: Award,
    message: (event) => {
      // Kind 30008 is overloaded: legacy NIP-58 profile badges
      // (`d=profile_badges`) vs. NIP-51 badge set (arbitrary `d`).
      if (isProfileBadgesEvent(event)) {
        return byPublishedAt(event, {
          created: defineMessage({ id: "noteCard.header.profileBadges.created", defaultMessage: "created their <noun>badges</noun>" }),
          updated: defineMessage({ id: "noteCard.header.profileBadges.updated", defaultMessage: "updated their <noun>badges</noun>" }),
          fallback: defineMessage({ id: "noteCard.header.profileBadges.updated", defaultMessage: "updated their <noun>badges</noun>" }),
        });
      }
      // Badge set — interpolate the set's title so the header reads
      // "Alice updated Super Mario Bros. badges" with "badges" linked.
      return parseBadgeSet(event)?.title
        ? byPublishedAt(event, {
          created: defineMessage({ id: "noteCard.header.badgeSet.createdTitled", defaultMessage: "created {title} <noun>badges</noun>" }),
          updated: defineMessage({ id: "noteCard.header.badgeSet.updatedTitled", defaultMessage: "updated {title} <noun>badges</noun>" }),
          fallback: defineMessage({ id: "noteCard.header.badgeSet.updatedTitled", defaultMessage: "updated {title} <noun>badges</noun>" }),
        })
        : byPublishedAt(event, {
          created: defineMessage({ id: "noteCard.header.badgeSet.created", defaultMessage: "created <noun>badges</noun>" }),
          updated: defineMessage({ id: "noteCard.header.badgeSet.updated", defaultMessage: "updated <noun>badges</noun>" }),
          fallback: defineMessage({ id: "noteCard.header.badgeSet.updated", defaultMessage: "updated <noun>badges</noun>" }),
        });
    },
    values: (event) => ({ title: parseBadgeSet(event)?.title ?? "" }),
    nounRoute: "/badges",
  },
  30311: {
    icon: Radio,
    iconClassName: undefined, // computed dynamically below
    message: (event) =>
      getEffectiveStreamStatus(event) === "live"
        ? defineMessage({ id: "noteCard.header.stream.live", defaultMessage: "is streaming" })
        : defineMessage({ id: "noteCard.header.stream.ended", defaultMessage: "streamed" }),
  },
  30312: {
    icon: Video,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.room.opened", defaultMessage: "opened a <noun>room</noun>" }),
      updated: defineMessage({ id: "noteCard.header.room.updated", defaultMessage: "updated a <noun>room</noun>" }),
    }),
  },
  30313: {
    icon: CalendarClock,
    message: (event) => {
      const status = event.tags.find(([n]) => n === "status")?.[1];
      if (status === "live") return defineMessage({ id: "noteCard.header.meeting.live", defaultMessage: "is hosting a <noun>meeting</noun>" });
      if (status === "ended") return defineMessage({ id: "noteCard.header.meeting.ended", defaultMessage: "hosted a <noun>meeting</noun>" });
      return defineMessage({ id: "noteCard.header.meeting.scheduled", defaultMessage: "scheduled a <noun>meeting</noun>" });
    },
  },
  32267: {
    icon: Package,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.softwareApp.published", defaultMessage: "published a software app" }),
      updated: defineMessage({ id: "noteCard.header.softwareApp.updated", defaultMessage: "updated a software app" }),
    }),
  },
  30063: {
    icon: Package,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.softwareRelease.published", defaultMessage: "published a software release" }),
      updated: defineMessage({ id: "noteCard.header.softwareRelease.updated", defaultMessage: "updated a software release" }),
    }),
  },
  3063: {
    icon: Package,
    message: defineMessage({ id: "noteCard.header.softwareAsset", defaultMessage: "published a software asset" }),
  },
  31990: {
    icon: Package,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.app.published", defaultMessage: "published an app" }),
      updated: defineMessage({ id: "noteCard.header.app.updated", defaultMessage: "updated an app" }),
    }),
  },
  30617: {
    icon: GitBranch,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.repo.created", defaultMessage: "created a <noun>repository</noun>" }),
      updated: defineMessage({ id: "noteCard.header.repo.updated", defaultMessage: "updated a <noun>repository</noun>" }),
      fallback: defineMessage({ id: "noteCard.header.repo.shared", defaultMessage: "shared a <noun>repository</noun>" }),
    }),
    nounRoute: "/development",
  },
  1617: {
    icon: FileText,
    message: defineMessage({ id: "noteCard.header.patch", defaultMessage: "submitted a <noun>patch</noun>" }),
    nounRoute: "/development",
  },
  1618: {
    icon: GitPullRequest,
    message: defineMessage({ id: "noteCard.header.pullRequest.opened", defaultMessage: "opened a <noun>pull request</noun>" }),
    nounRoute: "/development",
  },
  1619: {
    icon: GitPullRequestArrow,
    message: defineMessage({ id: "noteCard.header.pullRequest.updated", defaultMessage: "updated a <noun>pull request</noun>" }),
    nounRoute: "/development",
  },
  1621: {
    icon: CircleDot,
    message: defineMessage({ id: "noteCard.header.issue", defaultMessage: "opened an <noun>issue</noun>" }),
    nounRoute: "/development",
  },
  // NIP-34 status events (1630-1633) intentionally have no header entry:
  // whether the referenced root is an issue, patch, or pull request is
  // only known after fetching it, so GitStatusCard renders the precise
  // sentence ("Closed issue: ...", "Merged pull request: ...") itself.
  30618: {
    icon: GitBranch,
    message: defineMessage({ id: "noteCard.header.repoPush", defaultMessage: "pushed to a <noun>repository</noun>" }),
    nounRoute: "/development",
  },
  30817: {
    icon: FileCode,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.nip.proposed", defaultMessage: "proposed a <noun>NIP</noun>" }),
      updated: defineMessage({ id: "noteCard.header.nip.updated", defaultMessage: "updated a <noun>NIP</noun>" }),
    }),
    nounRoute: "/development",
  },
  15128: {
    icon: Rocket,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.nsite.deployed", defaultMessage: "deployed an <noun>nsite</noun>" }),
      updated: defineMessage({ id: "noteCard.header.nsite.redeployed", defaultMessage: "redeployed an <noun>nsite</noun>" }),
    }),
    nounRoute: "/development",
  },
  35128: {
    icon: Rocket,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.nsite.deployed", defaultMessage: "deployed an <noun>nsite</noun>" }),
      updated: defineMessage({ id: "noteCard.header.nsite.redeployed", defaultMessage: "redeployed an <noun>nsite</noun>" }),
    }),
    nounRoute: "/development",
  },
  5128: {
    icon: History,
    message: defineMessage({ id: "noteCard.header.nsite.snapshot", defaultMessage: "snapshotted an <noun>nsite</noun>" }),
    nounRoute: "/development",
  },
  9735: {
    icon: Zap,
    message: defineMessage({ id: "noteCard.header.zapped", defaultMessage: "zapped" }),
  },
  9802: {
    icon: Quote,
    message: defineMessage({ id: "noteCard.header.highlight", defaultMessage: "shared a <noun>highlight</noun>" }),
    nounRoute: "/highlights",
  },
  [TAROT_READING_KIND]: {
    icon: MoonStar,
    message: (event) =>
      readingTypeFromEvent(event) === "weekly"
        ? defineMessage({ id: "noteCard.header.tarot.weekly", defaultMessage: "shared a weekly <noun>tarot reading</noun>" })
        : defineMessage({ id: "noteCard.header.tarot.daily", defaultMessage: "shared a daily <noun>tarot reading</noun>" }),
    nounRoute: "/tarot",
  },
  [QUIZ_KIND]: {
    icon: ClipboardList,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.quiz.created", defaultMessage: "created a <noun>quiz</noun>" }),
      updated: defineMessage({ id: "noteCard.header.quiz.updated", defaultMessage: "updated their <noun>quiz</noun>" }),
      fallback: defineMessage({ id: "noteCard.header.quiz.shared", defaultMessage: "shared a <noun>quiz</noun>" }),
    }),
    nounRoute: "/quizzes",
  },
  [QUIZ_RESULT_KIND]: {
    icon: ClipboardCheck,
    message: defineMessage({ id: "noteCard.header.quizResult", defaultMessage: "got a <noun>quiz result</noun>" }),
    nounRoute: "/quizzes",
  },
  31871: {
    icon: ShieldCheck,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.attestation.published", defaultMessage: "published an <noun>attestation</noun>" }),
      updated: defineMessage({ id: "noteCard.header.attestation.updated", defaultMessage: "updated an <noun>attestation</noun>" }),
    }),
  },
  [REPORT_KIND]: {
    icon: Flag,
    // The noun varies with the target ("a post" / "a user" / "a file") and
    // links nowhere, so it's a select rather than a `<noun>` chunk.
    message: defineMessage({
      id: "noteCard.header.report",
      defaultMessage: "reported a {target, select, user {user} file {file} other {post}}",
    }),
    values: (event) => ({ target: reportTargetNoun(event) }),
  },
  33863: {
    icon: HandHeart,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.fundraiser.started", defaultMessage: "started a <noun>fundraiser</noun>" }),
      updated: defineMessage({ id: "noteCard.header.fundraiser.updated", defaultMessage: "updated their <noun>fundraiser</noun>" }),
      fallback: defineMessage({ id: "noteCard.header.fundraiser.shared", defaultMessage: "shared a <noun>fundraiser</noun>" }),
    }),
  },
  [CLASSIFIED_LISTING_KIND]: {
    icon: Tag,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.listing.created", defaultMessage: "listed a <noun>listing</noun>" }),
      updated: defineMessage({ id: "noteCard.header.listing.updated", defaultMessage: "updated a <noun>listing</noun>" }),
    }),
  },
  8333: {
    icon: Zap,
    message: defineMessage({ id: "noteCard.header.zapped", defaultMessage: "zapped" }),
  },
  31124: {
    icon: Egg,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.blobbi.created", defaultMessage: "created their <noun>Blobbi</noun>" }),
      updated: defineMessage({ id: "noteCard.header.blobbi.caredFor", defaultMessage: "cared for their <noun>Blobbi</noun>" }),
      fallback: defineMessage({ id: "noteCard.header.blobbi.caredFor", defaultMessage: "cared for their <noun>Blobbi</noun>" }),
    }),
    nounRoute: "/blobbi",
  },
  39089: {
    icon: PartyPopper,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.followPack.created", defaultMessage: "created a <noun>follow pack</noun>" }),
      updated: defineMessage({ id: "noteCard.header.followPack.updated", defaultMessage: "updated a <noun>follow pack</noun>" }),
      fallback: defineMessage({ id: "noteCard.header.followPack.shared", defaultMessage: "shared a <noun>follow pack</noun>" }),
    }),
    nounRoute: "/packs",
  },
  30000: {
    icon: Users,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.followSet.created", defaultMessage: "created a <noun>follow set</noun>" }),
      updated: defineMessage({ id: "noteCard.header.followSet.updated", defaultMessage: "updated a <noun>follow set</noun>" }),
      fallback: defineMessage({ id: "noteCard.header.followSet.shared", defaultMessage: "shared a <noun>follow set</noun>" }),
    }),
    nounRoute: "/packs",
  },
  36787: {
    icon: Music,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.track.shared", defaultMessage: "shared a <noun>track</noun>" }),
      updated: defineMessage({ id: "noteCard.header.track.updated", defaultMessage: "updated a <noun>track</noun>" }),
    }),
    nounRoute: "/music",
  },
  34139: {
    icon: ListMusic,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.playlist.created", defaultMessage: "created a <noun>playlist</noun>" }),
      updated: defineMessage({ id: "noteCard.header.playlist.updated", defaultMessage: "updated a <noun>playlist</noun>" }),
      fallback: defineMessage({ id: "noteCard.header.playlist.shared", defaultMessage: "shared a <noun>playlist</noun>" }),
    }),
    nounRoute: "/music",
  },
  2473: {
    icon: Bird,
    message: defineMessage({ id: "noteCard.header.bird", defaultMessage: "heard a <noun>bird</noun>" }),
  },
  30621: {
    icon: Stars,
    message: (event) => byPublishedAt(event, {
      created: defineMessage({ id: "noteCard.header.constellation.drew", defaultMessage: "drew a <noun>constellation</noun>" }),
      updated: defineMessage({ id: "noteCard.header.constellation.redrew", defaultMessage: "redrew a <noun>constellation</noun>" }),
    }),
  },
  3: {
    icon: UserCheck,
    message: defineMessage({ id: "noteCard.header.followList", defaultMessage: "updated their <noun>follow list</noun>" }),
  },
  10002: {
    icon: Server,
    message: defineMessage({ id: "noteCard.header.relayList", defaultMessage: "updated their <noun>relay list</noun>" }),
  },
  [TORRENT_KIND]: {
    icon: Magnet,
    message: defineMessage({ id: "noteCard.header.torrent", defaultMessage: "shared a <noun>torrent</noun>" }),
    nounRoute: "/torrents",
  },
  [EXTERNAL_IDENTITIES_KIND]: {
    icon: Link2,
    message: defineMessage({ id: "noteCard.header.linkedAccounts", defaultMessage: "updated their <noun>linked accounts</noun>" }),
  },
  0: {
    icon: UserRoundPen,
    message: defineMessage({ id: "noteCard.header.profile", defaultMessage: "updated their <noun>profile</noun>" }),
  },
};

/** Action header for an event kind listed in `KIND_HEADER_MAP`. */
function KindActionHeader({ event, config }: { event: NostrEvent; config: KindHeaderConfig }) {
  const { nounRoute } = config;
  const message = typeof config.message === "function" ? config.message(event) : config.message;
  const isLive = event.kind === 30311 && getEffectiveStreamStatus(event) === "live";

  return (
    <EventActionHeader
      pubkey={event.pubkey}
      icon={config.icon}
      iconClassName={
        event.kind === 30311
          ? isLive ? "text-primary" : "text-muted-foreground"
          : config.iconClassName
      }
      action={
        <FormattedMessage
          {...message}
          values={{
            ...config.values?.(event),
            noun: (chunks: ReactNode[]) => nounRoute ? (
              <Link
                to={nounRoute}
                className="can-hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {chunks}
              </Link>
            ) : (
              <>{chunks}</>
            ),
          }}
        />
      }
    />
  );
}

/** Generic action header: icon · [author name] [action] [linked noun] */
export function EventActionHeader({
  pubkey,
  icon: Icon,
  iconNode,
  iconClassName,
  action,
  noun,
  nounRoute,
  actionEvent,
  extra,
}: EventActionHeaderProps) {
  const author = useAuthor(pubkey);
  const intl = useIntl();
  const name = profileName(author.data?.metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const url = useProfileUrl(pubkey, author.data?.metadata);
  const actionHref = useMemo(
    () => (actionEvent ? `/${encodeEventAddress(actionEvent)}` : undefined),
    [actionEvent],
  );

  const verbContent = (
    <>
      {action}
      {extra ? <> {extra}</> : null}
    </>
  );

  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground mb-3 min-w-0">
      <div className="w-11 shrink-0 flex justify-end">
        {iconNode ?? (
          <Icon
            className={cn(
              "size-4 translate-y-px",
              iconClassName ?? "text-primary",
            )}
          />
        )}
      </div>
      <div className="flex items-center min-w-0">
        {author.isLoading ? (
          <Skeleton className="h-3 w-20 inline-block" />
        ) : (
          <ProfileHoverCard pubkey={pubkey} asChild>
            <Link
              to={url}
              className="font-medium can-hover:underline mr-1 truncate"
              onClick={(e) => e.stopPropagation()}
            >
              {author.data?.event ? (
                <EmojifiedText tags={author.data.event.tags}>
                  {name}
                </EmojifiedText>
              ) : (
                name
              )}
            </Link>
          </ProfileHoverCard>
        )}
        <span className={cn("shrink-0", author.isLoading && "ml-1")}>
          {actionHref ? (
            <Link
              to={actionHref}
              className="can-hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              {verbContent}
            </Link>
          ) : (
            verbContent
          )}
          {noun && nounRoute && (
            <>
              {" "}
              <Link
                to={nounRoute}
                className="can-hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {noun}
              </Link>
            </>
          )}
          {noun && !nounRoute && <> {noun}</>}
        </span>
      </div>
    </div>
  );
}

/** Badge icon per NIP-34 status kind for the action header. */
const GIT_STATUS_HEADER_ICONS: Record<number, React.ComponentType<{ className?: string }>> = {
  1630: CircleDot,
  1631: CircleCheck,
  1632: CircleX,
  1633: CircleDashed,
};

/**
 * Action header for NIP-34 status events (kinds 1630-1633), e.g.
 * "Alice closed an issue" / "Alice merged a pull request".
 *
 * Whether the referenced root is an issue, patch, or pull request is only
 * known after fetching it (kind 1631 alone means resolved/applied/merged
 * depending on the root's kind), so this can't be a static
 * `KIND_HEADER_MAP` entry. The root query shares its cache entry with the
 * one `GitStatusCard` makes, so no extra relay round-trip happens. Until
 * the root resolves, only the verb is shown ("Alice closed …").
 */
function GitStatusActionHeader({ event }: { event: NostrEvent }) {
  const rootRef = getGitRootRef(event);
  const repoRef = getGitRepoRef(event);

  const relayHints = [
    ...(rootRef?.relay ? [rootRef.relay] : []),
    ...(repoRef?.relay ? [repoRef.relay] : []),
    NGIT_RELAY,
  ];

  const { data: root } = useEvent(rootRef?.id, relayHints, repoRef?.pubkey);

  const noun = gitTicketNoun(root?.kind);
  // `gitTicketNoun` returns English nouns; map them to ICU select keys.
  const nounKey = noun === "pull request" ? "pullRequest" : noun;
  const verb = gitStatusVerb(event.kind, root?.kind);

  let action: ReactNode;
  if (event.kind === 1633) {
    // "marked a pull request as draft" — the trailing "as draft" rules
    // out the linked-noun pattern, so the noun stays unlinked.
    action = nounKey ? (
      <FormattedMessage
        id="noteCard.gitHeader.draftNoun"
        defaultMessage="marked {noun, select, issue {an issue} patch {a patch} other {a pull request}} as draft"
        values={{ noun: nounKey }}
      />
    ) : (
      <FormattedMessage id="noteCard.gitHeader.draft" defaultMessage="marked as draft" />
    );
  } else if (nounKey) {
    action = (
      <FormattedMessage
        id="noteCard.gitHeader.verbNoun"
        defaultMessage="{verb, select, reopened {reopened} applied {applied} merged {merged} resolved {resolved} closed {closed} other {updated}} {noun, select, issue {an <link>issue</link>} patch {a <link>patch</link>} other {a <link>pull request</link>}}"
        values={{
          verb,
          noun: nounKey,
          link: (chunks: ReactNode[]) => (
            <Link
              to="/development"
              className="can-hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              {chunks}
            </Link>
          ),
        }}
      />
    );
  } else {
    action = (
      <FormattedMessage
        id="noteCard.gitHeader.verb"
        defaultMessage="{verb, select, reopened {reopened} applied {applied} merged {merged} resolved {resolved} closed {closed} other {updated}}"
        values={{ verb }}
      />
    );
  }

  return (
    <EventActionHeader
      pubkey={event.pubkey}
      icon={GIT_STATUS_HEADER_ICONS[event.kind] ?? CircleDot}
      iconClassName="text-muted-foreground"
      action={action}
    />
  );
}
