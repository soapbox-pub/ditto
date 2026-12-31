import { useCallback, useMemo, useState } from 'react';
import { useEntryState } from '@/hooks/useEntryState';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import { ArrowLeft, Globe, MessageCircle, MessageSquare, MoreHorizontal, Repeat2, Star, AlertTriangle, PanelLeft, Trash2 } from 'lucide-react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { FormattedMessage, useIntl } from 'react-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useWithAnkhReplies } from '@/ankh/hooks/useAnkhThread';
import { ankhPath } from '@/ankh/lib/paths';
import type { FlatReply } from '@/lib/replyTree';
import { FlatThreadedReplyList } from '@/components/ThreadedReplyList';
import { ComposeBox } from '@/components/ComposeBox';
import { ReplyComposeModal } from '@/components/ReplyComposeModal';
import { ExternalReactionButton } from '@/components/ExternalReactionButton';
import { BookReviewFormDialog } from '@/components/BookReviewForm';
import { ProfileHoverCard } from '@/components/ProfileHoverCard';
import { SubHeaderBar } from '@/components/SubHeaderBar';
import { TabButton } from '@/components/TabButton';
import { ARC_OVERHANG_PX } from '@/components/ArcBackground';
import {
  UrlContentHeader,
  BookContentHeader,
  CountryContentHeader,
} from '@/components/ExternalContentHeader';
import { BitcoinTxHeader, BitcoinAddressHeader } from '@/components/BitcoinContentHeader';
import { PrecipitationEffect } from '@/components/PrecipitationEffect';
import { parseExternalUri, headerLabel, seoTitle, type ExternalContent } from '@/lib/externalContent';
import { ratingToStars } from '@/lib/bookstr';
import { formatNumber } from '@/lib/formatNumber';
import { useAppContext } from '@/hooks/useAppContext';
import { useWeather, getPrecipitation } from '@/hooks/useWeather';
import { useComments } from '@/hooks/useComments';
import { useBookReviews } from '@/hooks/useBookReviews';
import { useAuthor } from '@/hooks/useAuthor';
import { useProfileUrl } from '@/hooks/useProfileUrl';
import { useMuteFilter } from '@/hooks/useMuteFilter';
import { useLinkPreview } from '@/hooks/useLinkPreview';
import { useLayoutOptions } from '@/contexts/LayoutContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useFeedSettings } from '@/hooks/useFeedSettings';
import { useWikipediaSummary } from '@/hooks/useWikipediaSummary';
import { useWikidataEntity } from '@/hooks/useWikidataEntity';
import { useScryfallCard } from '@/hooks/useScryfallCard';
import { useToast } from '@/hooks/useToast';
import { getDisplayName } from '@/lib/getDisplayName';
import { timeAgo } from '@/lib/timeAgo';
import { extractWikipediaTitle, extractWikidataId, extractGathererCard } from '@/lib/linkEmbed';
import { cn } from '@/lib/utils';
import type { NostrEvent } from '@nostrify/nostrify';
import type { BookReview } from '@/lib/bookstr';
import NotFound from './NotFound';

// ---------------------------------------------------------------------------
// Action bar component for external content (comment + react + share)
// ---------------------------------------------------------------------------

interface ExternalActionBarProps {
  content: ExternalContent;
  /** Opens the comment composer. */
  onComment: () => void;
  /** Number of top-level comments on this content, for the comment button badge. */
  commentCount: number;
}

function ExternalActionBar({ content, onComment, commentCount }: ExternalActionBarProps) {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const { toast } = useToast();
  const identifier = content.value;
  const { addToSidebar, removeFromSidebar, orderedItems } = useFeedSettings();

  const isInSidebar = orderedItems.includes(identifier);

  const handleAddToSidebar = useCallback(() => {
    addToSidebar(identifier);
    toast({ title: intl.formatMessage({ id: 'externalContentPage.toast.addedToSidebar', defaultMessage: 'Added to sidebar' }) });
  }, [identifier, addToSidebar, toast, intl]);

  const handleRemoveFromSidebar = useCallback(() => {
    removeFromSidebar(identifier);
    toast({ title: intl.formatMessage({ id: 'externalContentPage.toast.removedFromSidebar', defaultMessage: 'Removed from sidebar' }) });
  }, [identifier, removeFromSidebar, toast, intl]);

  // Share compose modal state
  const [shareOpen, setShareOpen] = useState(false);

  return (
    <div className="flex items-center gap-1 px-4 py-2 border-b border-border">
      {/* Comment button — opens the compose modal, same as the FAB */}
      <button
        className="flex items-center gap-1.5 p-2 rounded-full transition-colors text-muted-foreground hover:text-sky-500 hover:bg-sky-500/10"
        title={intl.formatMessage({ id: 'externalContent.comment', defaultMessage: 'Comment' })}
        onClick={onComment}
      >
        <MessageCircle className="size-5" />
        {commentCount > 0 && <span className="text-sm tabular-nums">{formatNumber(commentCount)}</span>}
      </button>

      {/* Reaction button */}
      <ExternalReactionButton content={content} />

      {/* Share button — opens compose modal pre-filled with the URL */}
      <button
        className="flex items-center gap-1.5 p-2 rounded-full transition-colors text-muted-foreground hover:text-accent hover:bg-accent/10"
        title={intl.formatMessage({ id: 'externalContent.shareToFeed', defaultMessage: 'Share to feed' })}
        onClick={() => setShareOpen(true)}
      >
        <Repeat2 className="size-5" />
      </button>

      {/* Write Review button — only for ISBN content */}
      {content.type === 'isbn' && user && (
        <BookReviewFormDialog isbn={content.value.replace('isbn:', '')}>
          <button
            className="flex items-center gap-1.5 p-2 rounded-full transition-colors text-muted-foreground hover:text-amber-500 hover:bg-amber-500/10"
            title={intl.formatMessage({ id: 'externalContentPage.writeReview', defaultMessage: 'Write a review' })}
          >
            <Star className="size-5" />
          </button>
        </BookReviewFormDialog>
      )}

      {/* Spacer pushes the 3-dots menu to the right */}
      <div className="flex-1" />

      {/* 3-dots menu with sidebar action */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="p-2 rounded-full transition-colors text-muted-foreground hover:text-primary hover:bg-primary/10"
            title={intl.formatMessage({ id: 'externalContentPage.more', defaultMessage: 'More' })}
          >
            <MoreHorizontal className="size-5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {isInSidebar ? (
            <DropdownMenuItem onClick={handleRemoveFromSidebar} className="gap-3">
              <Trash2 className="size-4" />
              <FormattedMessage id="externalContentPage.removeFromSidebar" defaultMessage="Remove from sidebar" />
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={handleAddToSidebar} className="gap-3">
              <PanelLeft className="size-4" />
              <FormattedMessage id="externalContentPage.addToSidebar" defaultMessage="Add to sidebar" />
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {shareOpen && (
        <ReplyComposeModal
          open={shareOpen}
          onOpenChange={setShareOpen}
          initialContent={identifier}
          title={intl.formatMessage({ id: 'externalContent.shareToFeed', defaultMessage: 'Share to feed' })}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page component
// ---------------------------------------------------------------------------

export function ExternalContentPage() {
  const { '*': rawUri } = useParams();
  const location = useLocation();

  // Support both encoded URLs (/i/https%3A%2F%2F...) and bare URLs (/i/https://...?q=x).
  // For bare URLs the browser splits the target's query string into location.search,
  // so we reattach it. For encoded URLs we decode the whole thing.
  const uri = useMemo(() => {
    if (!rawUri) return '';
    // If the wildcard param looks already encoded (no "://" present), decode it.
    if (!rawUri.includes('://')) {
      try { return decodeURIComponent(rawUri); } catch { return rawUri; }
    }
    // Otherwise it's a bare URL — reattach any query string the browser separated out.
    return rawUri + location.search;
  }, [rawUri, location.search]);

  // Ankh's records have pages of their own.
  const onAnkh = uri.startsWith('ankh:') ? ankhPath(uri) : undefined;
  if (onAnkh) return <Navigate to={onAnkh} replace />;

  return <ExternalContentView uri={uri} />;
}

interface ExternalContentViewProps {
  /** The external content identifier (URL, `isbn:...`, `iso3166:...`, etc.). */
  uri: string;
  /**
   * Optional id of a comment to highlight and scroll to. Used when this view is
   * rendered as the detail page for a specific kind 1111 comment, so the focused
   * comment stands out within the full thread.
   */
  focusedEventId?: string;
}

/**
 * Renders the external-content discussion page body: a content-specific header,
 * action bar, and the full threaded comment list for the given identifier.
 *
 * Driven by a `uri` prop so it can be reused both by the `/i/*` route
 * ({@link ExternalContentPage}) and by the kind 1111 comment detail page, which
 * renders the same UI inline rather than forcing a second click into `/i/`.
 */
export function ExternalContentView({ uri, focusedEventId }: ExternalContentViewProps) {
  const intl = useIntl();
  const { config } = useAppContext();

  const content = useMemo(() => {
    if (!uri) return null;
    return parseExternalUri(uri);
  }, [uri]);

  // Fetch link preview for URL content to get the actual page title.
  const linkPreviewUrl = content?.type === 'url' ? content.value : null;
  const { data: linkPreview } = useLinkPreview(linkPreviewUrl);

  // For Wikipedia URLs, use the Wikipedia API for accurate titles.
  // For Wikidata URLs, resolve the entity's English Wikipedia sitelink and fall through
  // to the Wikipedia branch so the page title and back-link behave identically.
  const directWikiTitle = useMemo(() => linkPreviewUrl ? extractWikipediaTitle(linkPreviewUrl) : null, [linkPreviewUrl]);
  const wikidataId = useMemo(() => linkPreviewUrl ? extractWikidataId(linkPreviewUrl) : null, [linkPreviewUrl]);
  const { data: wikidataEntity } = useWikidataEntity(directWikiTitle ? null : wikidataId);
  const wikiTitle = directWikiTitle ?? wikidataEntity?.wikipediaTitle ?? null;
  const { data: wikiSummary } = useWikipediaSummary(wikiTitle);

  // For Gatherer URLs, look up the card on Scryfall for its real name. The
  // same query is made (and cached) by GathererCardHeader, so this adds no
  // extra network traffic.
  const gathererCard = useMemo(() => linkPreviewUrl ? extractGathererCard(linkPreviewUrl) : null, [linkPreviewUrl]);
  const scryfallLookup = useMemo(() => {
    if (!gathererCard) return null;
    return gathererCard.kind === 'multiverse'
      ? { kind: 'multiverse' as const, multiverseId: gathererCard.multiverseId }
      : { kind: 'set' as const, set: gathererCard.set, number: gathererCard.number, lang: gathererCard.lang };
  }, [gathererCard]);
  const { data: scryfallCard } = useScryfallCard(scryfallLookup);

  const resolvedTitle = wikiSummary?.title ?? scryfallCard?.name ?? linkPreview?.title;

  const pageTitle = resolvedTitle ?? (content ? headerLabel(content, intl) : intl.formatMessage({ id: 'externalContentPage.title', defaultMessage: 'External Content' }));

  useSeoMeta({ title: content ? (resolvedTitle ? `${resolvedTitle} | ${config.appName}` : seoTitle(content, config.appName, intl)) : intl.formatMessage({ id: 'externalContentPage.seoTitle', defaultMessage: 'External Content | {appName}' }, { appName: config.appName }) });

  // Build the NIP-73 identifier for comments.
  // For URLs, a URL object is used. For others (isbn:, iso3166:, etc.) the raw identifier
  // is passed to useComments for querying. The `#${string}` type is a marker for "non-URL
  // external identifier" — the runtime value is the plain identifier (e.g. `iso3166:VE`),
  // matching the format used in NIP-73 `I`/`i` tag values and consistent with PostDetailPage
  // and ComposeBox. ComposeBox/ReplyComposeModal do not accept this type.
  const commentRootUrl = useMemo((): URL | undefined => {
    if (!content || content.type !== 'url') return undefined;
    try { return new URL(content.value); } catch { return undefined; }
  }, [content]);

  const commentRootId = useMemo((): `#${string}` | undefined => {
    if (!content || content.type === 'url') return undefined;
    return content.value as `#${string}`;
  }, [content]);

  const commentRoot: URL | `#${string}` | undefined = commentRootUrl ?? commentRootId;

  const { isMuted } = useMuteFilter();
  const { data: commentsData, isLoading: commentsLoading } = useComments(commentRoot, 500);

  // Build a reply tree: direct replies each paired with their first sub-reply.
  const nostrReplies = useMemo(() => {
    const topLevel = commentsData?.topLevelComments ?? [];
    const filteredTopLevel = topLevel.filter((r) => !isMuted(r));

    // Country feeds are social feeds (newest-first); other types are threaded conversations (oldest-first)
    const sorted = [...filteredTopLevel].sort((a, b) =>
      content?.type === 'iso3166'
        ? b.created_at - a.created_at
        : a.created_at - b.created_at
    );

    return sorted.map((reply) => {
      const directReplies = commentsData?.getDirectReplies(reply.id) ?? [];
      return {
        reply,
        firstSubReply: directReplies[0] as import('@nostrify/nostrify').NostrEvent | undefined,
      };
    });
  }, [commentsData, isMuted, content?.type]);
  const orderedReplies = useWithAnkhReplies(commentRoot, nostrReplies, { newestFirst: content?.type === 'iso3166' });

  // FAB opens the comment compose dialog
  const [composeOpen, setComposeOpen] = useState(false);
  const openCompose = useCallback(() => setComposeOpen(true), []);

  // Weather-based precipitation effect for country pages
  const isCountry = content?.type === 'iso3166';
  const countryCode = isCountry ? content.code : null;
  const { data: weather } = useWeather(countryCode);
  const precipitation = useMemo(() => {
    if (!weather) return null;
    return getPrecipitation(weather.weatherCode);
  }, [weather]);

  useLayoutOptions({
    showFAB: true,
    onFabClick: openCompose,
  });

  if (!content || !uri) {
    return <NotFound />;
  }

  return (
    <main className="">
      {/* Precipitation overlay for country pages */}
      {precipitation?.type && (
        <PrecipitationEffect type={precipitation.type} intensity={precipitation.intensity} />
      )}

      {/* Non-sticky transparent header */}
      <div className="flex items-center gap-4 px-4 pt-4 pb-5">
        <Link
          to={content.type === 'isbn' ? '/books' : wikiTitle ? '/wikipedia' : '/'}
          className={cn(
            'p-2 rounded-full hover:bg-secondary transition-colors',
            content.type !== 'isbn' && !wikiTitle && 'sidebar:hidden',
          )}
        >
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="text-xl font-bold truncate">{pageTitle}</h1>
      </div>

      <div className="px-4 space-y-6 pb-4">
        {/* Content-specific header */}
        {content.type === 'url' && <UrlContentHeader url={content.value} />}
        {content.type === 'isbn' && <BookContentHeader isbn={content.value} />}
        {content.type === 'iso3166' && <CountryContentHeader code={content.code} />}
        {content.type === 'bitcoin-tx' && <BitcoinTxHeader txid={content.txid} />}
        {content.type === 'bitcoin-address' && <BitcoinAddressHeader address={content.address} />}
        {content.type === 'unknown' && (
          <div className="rounded-2xl border border-border-subtle p-5 text-center">
            <Globe className="size-8 mx-auto mb-2 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground break-all">{content.value}</p>
          </div>
        )}
      </div>

      {/* React / share action bar */}
      <ExternalActionBar
        content={content}
        onComment={openCompose}
        commentCount={orderedReplies.length}
      />

      {/* Comment compose dialog (opened via FAB or the Comment button) */}
      {commentRoot && <ReplyComposeModal event={commentRoot} open={composeOpen} onOpenChange={setComposeOpen} />}

      {/* ISBN pages get a tabbed interface with Comments + Reviews */}
      {content.type === 'isbn' ? (
        <BookContentTabs
          isbn={content.value.replace('isbn:', '')}
          commentRoot={commentRoot}
          orderedReplies={orderedReplies}
          commentsLoading={commentsLoading}
          focusedEventId={focusedEventId}
        />
      ) : (
        <ExternalCommentsSection
          commentRoot={commentRoot}
          orderedReplies={orderedReplies}
          commentsLoading={commentsLoading}
          focusedEventId={focusedEventId}
        />
      )}
    </main>
  );
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** Props shared by the comments section (both standalone and inside a tab). */
interface ExternalCommentsSectionProps {
  commentRoot: URL | `#${string}` | undefined;
  orderedReplies: FlatReply[];
  commentsLoading: boolean;
  /** Highlight the comment matching this id within the thread, if present. */
  focusedEventId?: string;
}

/** Inline compose box + threaded replies list (or loading/empty state). */
function ExternalCommentsSection({ commentRoot, orderedReplies, commentsLoading, focusedEventId }: ExternalCommentsSectionProps) {
  return (
    <>
      {commentRoot && <ComposeBox compact replyTo={commentRoot} />}
      <div>
        {commentsLoading ? (
          <CommentsSkeleton />
        ) : orderedReplies.length > 0 ? (
          <FlatThreadedReplyList replies={orderedReplies} focusedEventId={focusedEventId} />
        ) : (
          <CommentsEmptyState />
        )}
      </div>
    </>
  );
}

function CommentsSkeleton() {
  return (
    <div className="divide-y divide-border">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="px-4 py-3">
          <div className="flex gap-3">
            <Skeleton className="size-10 rounded-full shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-3 w-28" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function CommentsEmptyState() {
  return (
    <div className="py-12 text-center text-muted-foreground text-sm">
      <MessageSquare className="size-12 mx-auto mb-4 opacity-30" />
      <p className="text-lg font-medium mb-2">
        <FormattedMessage id="externalContentPage.noComments" defaultMessage="No comments yet" />
      </p>
      <p>
        <FormattedMessage id="externalContentPage.noCommentsHint" defaultMessage="Be the first to share your thoughts about this!" />
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Book Content Tabs (Comments + Reviews)
// ---------------------------------------------------------------------------

interface BookContentTabsProps {
  isbn: string;
  commentRoot: URL | `#${string}` | undefined;
  orderedReplies: FlatReply[];
  commentsLoading: boolean;
  focusedEventId?: string;
}

type BookTab = 'comments' | 'reviews';

function BookContentTabs({ isbn, commentRoot, orderedReplies, commentsLoading, focusedEventId }: BookContentTabsProps) {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const { data: reviews = [], isLoading: reviewsLoading } = useBookReviews(isbn);
  const [activeTab, setActiveTab] = useEntryState<BookTab>('book-tab', 'comments');

  const commentCount = orderedReplies.length;
  const reviewCount = reviews.length;

  return (
    <>
      <SubHeaderBar>
        <TabButton
          label={commentCount > 0
            ? intl.formatMessage({ id: 'externalContentPage.commentsTabCount', defaultMessage: 'Comments ({count})' }, { count: commentCount })
            : intl.formatMessage({ id: 'externalContentPage.commentsTab', defaultMessage: 'Comments' })}
          active={activeTab === 'comments'}
          onClick={() => setActiveTab('comments')}
        />
        <TabButton
          label={reviewCount > 0
            ? intl.formatMessage({ id: 'externalContentPage.reviewsTabCount', defaultMessage: 'Reviews ({count})' }, { count: reviewCount })
            : intl.formatMessage({ id: 'externalContentPage.reviewsTab', defaultMessage: 'Reviews' })}
          active={activeTab === 'reviews'}
          onClick={() => setActiveTab('reviews')}
        />
      </SubHeaderBar>
      <div style={{ height: ARC_OVERHANG_PX }} />

      {activeTab === 'comments' ? (
        <ExternalCommentsSection
          commentRoot={commentRoot}
          orderedReplies={orderedReplies}
          commentsLoading={commentsLoading}
          focusedEventId={focusedEventId}
        />
      ) : (
        <>
          {/* Write review CTA */}
          {user && (
            <div className="px-4 py-3 border-b border-border">
              <BookReviewFormDialog isbn={isbn}>
                <Button variant="outline" className="w-full">
                  <Star className="size-4 mr-2" />
                  <FormattedMessage id="bookReview.writeTitle" defaultMessage="Write a Review" />
                </Button>
              </BookReviewFormDialog>
            </div>
          )}

          {/* Reviews list */}
          {reviewsLoading ? (
            <CommentsSkeleton />
          ) : reviews.length > 0 ? (
            <div className="divide-y divide-border">
              {reviews.map(({ event, review }) => (
                <BookReviewCard key={event.id} event={event} review={review} />
              ))}
            </div>
          ) : (
            <div className="py-12 text-center text-muted-foreground text-sm">
              <Star className="size-12 mx-auto mb-4 opacity-30" />
              <p className="text-lg font-medium mb-2">
                <FormattedMessage id="externalContentPage.noReviews" defaultMessage="No reviews yet" />
              </p>
              <p>
                <FormattedMessage id="externalContentPage.noReviewsHint" defaultMessage="Be the first to review this book!" />
              </p>
            </div>
          )}
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Book Review Card (shown in Reviews tab)
// ---------------------------------------------------------------------------

function BookReviewCard({ event, review }: { event: NostrEvent; review: BookReview }) {
  const intl = useIntl();
  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = getDisplayName(metadata, event.pubkey);
  const profileUrl = useProfileUrl(event.pubkey, metadata);
  const [showSpoiler, setShowSpoiler] = useState(false);

  const starCount = review.rating !== undefined ? ratingToStars(review.rating) : 0;
  const hasSpoiler = !!review.contentWarning;

  return (
    <div className="px-4 py-3">
      <div className="flex gap-3">
        {/* Avatar */}
        {author.isLoading ? (
          <Skeleton className="size-10 rounded-full shrink-0" />
        ) : (
          <ProfileHoverCard pubkey={event.pubkey} asChild>
            <Link to={profileUrl} className="shrink-0">
              <Avatar shape={avatarShape} className="size-10">
                <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
                <AvatarFallback className="bg-primary/20 text-primary text-sm">
                  <AvatarInitial name={displayName} id={event.pubkey} />
                </AvatarFallback>
              </Avatar>
            </Link>
          </ProfileHoverCard>
        )}

        <div className="min-w-0 flex-1">
          {/* Author and time */}
          <div className="flex items-start justify-between">
            <div>
              <ProfileHoverCard pubkey={event.pubkey} asChild>
                <Link to={profileUrl} className="font-semibold text-sm hover:underline">
                  {displayName}
                </Link>
              </ProfileHoverCard>
              <p className="text-xs text-muted-foreground">{timeAgo(event.created_at, intl)}</p>
            </div>

            {/* Star rating */}
            {review.rating !== undefined && (
              <div className="flex items-center gap-1 shrink-0">
                {[...Array(5)].map((_, i) => (
                  <Star
                    key={i}
                    className={cn(
                      'size-3.5',
                      i < starCount
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-muted-foreground/30',
                    )}
                  />
                ))}
                <span className="text-xs text-muted-foreground ml-1">
                  {(review.rating * 5).toFixed(1)}
                </span>
              </div>
            )}
          </div>

          {/* Content with spoiler guard */}
          {hasSpoiler && !showSpoiler ? (
            <div className="mt-2 py-3 text-center space-y-2">
              <div className="flex items-center justify-center gap-2 text-orange-600">
                <AlertTriangle className="size-4" />
                <span className="text-sm font-medium">
                  <FormattedMessage id="externalContentPage.spoilerWarning" defaultMessage="Spoiler Warning" />
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{review.contentWarning}</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowSpoiler(true)}
              >
                <FormattedMessage id="externalContentPage.showReview" defaultMessage="Show Review" />
              </Button>
            </div>
          ) : (
            <div className="mt-2">
              {hasSpoiler && (
                <Badge variant="outline" className="text-orange-600 border-orange-200 dark:border-orange-800 mb-2">
                  <AlertTriangle className="size-3 mr-1" />
                  <FormattedMessage id="externalContentPage.containsSpoilers" defaultMessage="Contains Spoilers" />
                </Badge>
              )}
              {review.content ? (
                <p className="text-sm whitespace-pre-wrap break-words">{review.content}</p>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  <FormattedMessage id="externalContentPage.ratingOnly" defaultMessage="Rating only, no written review" />
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
