import { profileName } from '@/lib/getDisplayName';
import { lazy, Suspense, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useNostr } from '@nostrify/react';
import { useQuery } from '@tanstack/react-query';
import * as nip19 from '@/lib/nip19';
import { Award, Bookmark, CalendarClock, ClipboardList, HandHeart, MessageSquareOff, Music, Radio, SmilePlus, Users, Video } from 'lucide-react';
import type { NostrEvent } from '@nostrify/nostrify';
import { FormattedMessage, useIntl } from 'react-intl';

const BlobbiStateCard = lazy(() => import('@/components/BlobbiStateCard').then(m => ({ default: m.BlobbiStateCard })));
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { Skeleton } from '@/components/ui/skeleton';
import { EmojifiedText } from '@/components/CustomEmoji';
import { EmbeddedCardShell } from '@/components/EmbeddedCardShell';
import { EmbeddedGitCard } from '@/components/EmbeddedGitCard';
import { BrokenEventFallback } from '@/components/BrokenEventFallback';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { parseBadgeDefinition, type BadgeData } from '@/lib/parseBadgeDefinition';
import { BadgeThumbnail } from '@/components/BadgeThumbnail';
import { parseProfileBadges } from '@/lib/parseProfileBadges';
import { useVerifiedBadgeRefs } from '@/hooks/useVerifiedBadgeRefs';
import { EmbeddedPeopleListCard } from '@/components/EmbeddedPeopleListCard';
import { EmbeddedRelayListCard } from '@/components/EmbeddedRelayListCard';
import { EmbeddedProfileCard } from '@/components/EmbeddedProfileCard';
import { EmbeddedMemoryCardCard } from '@/components/EmbeddedMemoryCardCard';
import { MEMORY_CARD_KIND } from '@/lib/memorycard';
import { EmbeddedSnoCard } from '@/components/EmbeddedSnoCard';
import { SNO_KIND } from '@/lib/sno';
import { isPeopleListKind } from '@/lib/packUtils';
import { EmbeddedArticleCard } from '@/components/EmbeddedArticleCard';
import { EmbeddedPublicationCard } from '@/components/EmbeddedPublicationCard';
import { GatedImg, MediaGateProvider } from '@/components/MediaGate';
import { EmbeddedAttestationCard } from '@/components/EmbeddedAttestationCard';
import { ATTESTATION_KIND } from '@/lib/attestation';
import { EmbeddedClassifiedListingCard } from '@/components/EmbeddedClassifiedListingCard';
import { CLASSIFIED_LISTING_KIND, parseClassifiedListing } from '@/lib/classifiedListing';
import { ExternalSourceLink } from '@/components/ExternalSourceLink';
import { ARTICLE_KINDS } from '@/lib/articleHelpers';
import { PUBLICATION_KINDS } from '@/lib/publications';
import { useAddrEvent, type AddrCoords } from '@/hooks/useEvent';
import { useAuthor } from '@/hooks/useAuthor';
import { useProfileUrl } from '@/hooks/useProfileUrl';
import { isProfileBadgesEvent } from '@/lib/badgeUtils';
import { CAMPAIGN_KIND, parseCampaign } from '@/lib/campaign';
import { QUIZ_KIND, parseQuiz } from '@/lib/quiz';
import { sanitizeUrl, externalUrl } from '@/lib/sanitizeUrl';
import { timeAgo } from '@/lib/timeAgo';
import { cn } from '@/lib/utils';
import { getKindLabel, getKindIcon } from '@/lib/extraKinds';
import { UnknownKindContent } from '@/components/UnknownKindContent';
import { ArmadaInviteEmbed } from '@/components/ArmadaInviteEmbed';
import { INVITE_BUNDLE_KIND, parseArmadaInvite, type ArmadaInvite } from '@/lib/armadaInvite';
import { Badge } from '@/components/ui/badge';
import { getEffectiveStreamStatus, getStreamStatusConfig } from '@/lib/streamStatus';

interface EmbeddedNaddrProps {
  /** The decoded naddr coordinates. */
  addr: AddrCoords;
  /** Optional relay hints from the naddr1 identifier or a `q`/`a` tag. */
  relays?: string[];
  className?: string;
  /** When true, ProfileHoverCards inside the card are disabled to prevent nested hover cards. */
  disableHoverCards?: boolean;
  /** Original URL the naddr was extracted from (e.g. a non-Ditto article link).
   *  When it points to a different host than the current app, the card offers
   *  an "Open" button so the source is still reachable. */
  sourceUrl?: string;
}

/** Maximum characters of content to show in the embedded preview. */
const MAX_CONTENT_LENGTH = 280;

/** Extract metadata from an addressable event's tags and content. */
function extractMetadata(event: NostrEvent): {
  title?: string;
  description?: string;
  image?: string;
} {
  const getTag = (name: string) => event.tags.find(([n]) => n === name)?.[1];

  let title = getTag('title') || getTag('name');
  let description = getTag('summary') || getTag('description');
  let image = getTag('image') || getTag('thumb') || getTag('banner');
  // NIP-31 fallback — the author's own "display me like this" string.
  const alt = getTag('alt');

  // Try parsing JSON content for additional metadata
  if (event.content) {
    try {
      const parsed: unknown = JSON.parse(event.content);
      if (typeof parsed === 'object' && parsed !== null) {
        // Anyone's content: take only strings, or a numeric title crashes the embed.
        const p = parsed as Record<string, unknown>;
        const asString = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
        title ||= asString(p.title);
        description ||= asString(p.description);
        image ||= (Array.isArray(p.images) ? asString(p.images[0]) : undefined) ?? asString(p.image);
      }
    } catch {
      // Content is not JSON — use it as description fallback
      if (!description && event.content.length > 0) {
        description = event.content;
      }
    }
  }

  // Final NIP-31 fallback — use alt for whichever field is still missing.
  if (!title && alt) title = alt;
  else if (!description && alt) description = alt;

  return { title, description, image };
}

/** Inline embedded card for an addressable Nostr event (naddr). */
export function EmbeddedNaddr(props: EmbeddedNaddrProps) {
  const { addr } = props;
  return (
    <ErrorBoundary
      fallback={<BrokenEventFallback compact className={props.className} />}
      resetKeys={[addr.kind, addr.pubkey, addr.identifier]}
    >
      <EmbeddedNaddrInner {...props} />
    </ErrorBoundary>
  );
}

function EmbeddedNaddrInner({ addr, relays, className, disableHoverCards, sourceUrl }: EmbeddedNaddrProps) {
  const { data: event, isLoading, isError } = useAddrEvent(addr, relays);

  // Encrypted community invite bundles (kind 33301) can never render as a plain
  // event — their content is NIP-44 encrypted and the unlock key lives in the
  // link's URL fragment, which a naddr coordinate doesn't carry. Recognize the
  // kind and offer to open it in a compatible app. When we have the original
  // source URL we pass it through so the card keeps the `#fragment` secret
  // needed to actually join.
  if (addr.kind === INVITE_BUNDLE_KIND) {
    const naddr = nip19.naddrEncode({ kind: addr.kind, pubkey: addr.pubkey, identifier: addr.identifier });
    const invite: ArmadaInvite = (sourceUrl && parseArmadaInvite(sourceUrl)) || {
      naddr,
      linkSigner: addr.pubkey,
      fragment: '',
      brand: 'armada',
      openUrl: `https://armada.buzz/invite/${naddr}`,
      armadaUrl: `https://armada.buzz/invite/${naddr}`,
      vectorUrl: `https://vectorapp.io/invite/${naddr}`,
      missingSecret: true,
    };
    return <ArmadaInviteEmbed invite={invite} className={className} />;
  }


  if (isLoading) {
    return <EmbeddedNaddrSkeleton className={className} />;
  }

  if (isError || !event) {
    return <EmbeddedNaddrTombstone addr={addr} relays={relays} className={className} />;
  }

  // Gate the quoted event's media on its own author, not the quoting post's.
  return (
    <MediaGateProvider pubkey={event.pubkey} eventId={event.id}>
      <EmbeddedNaddrBody event={event} className={className} disableHoverCards={disableHoverCards} sourceUrl={sourceUrl} />
    </MediaGateProvider>
  );
}

/** Route a fetched addressable event to its kind's compact card. */
function EmbeddedNaddrBody({ event, className, disableHoverCards, sourceUrl }: {
  event: NostrEvent;
  className?: string;
  disableHoverCards?: boolean;
  sourceUrl?: string;
}) {

  // Badge definitions get a compact showcase instead of a link-preview card
  if (event.kind === 30009) {
    return <EmbeddedBadgeCard event={event} className={className} />;
  }

  // Profile badges (kind 10008 / legacy 30008 with d=profile_badges) get a
  // compact badge row preview. NIP-51 badge sets (kind 30008 with arbitrary
  // d) fall through to the generic EmbeddedNaddrCard, which already renders
  // title / description / image from tags.
  if (isProfileBadgesEvent(event)) {
    return <EmbeddedProfileBadgesCard event={event} className={className} />;
  }

  // Blobbi state events render the pet visual inline
  if (event.kind === 31124) {
    return <EmbeddedBlobbiCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // Kind 33863 Fundraiser/Campaign — compact card with banner + title +
  // summary + "Fundraiser" badge so quote embeds read at a glance.
  // Falling through to the generic naddr card would still work (it
  // picks up title/summary), but we want the banner and the campaign
  // pill prominent.
  if (event.kind === CAMPAIGN_KIND) {
    return <EmbeddedCampaignCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // Simple Nostr Objects (kind 33331) carry a 3D object as JSON in content;
  // show a rendered still instead of the raw payload.
  if (event.kind === SNO_KIND) {
    return <EmbeddedSnoCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // Memory-card blocks (kind 38192) decode to a save icon + title instead of
  // dumping the 16 KB hex content as text.
  if (event.kind === MEMORY_CARD_KIND) {
    return <EmbeddedMemoryCardCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // People-list events (kind 30000 follow sets, 39089 follow packs) get a
  // dedicated card showing title + avatar stack + member count.
  if (isPeopleListKind(event.kind)) {
    return <EmbeddedPeopleListCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // NIP-65 relay lists (kind 10002) are replaceable, so they're addressed by
  // naddr with an empty identifier and land here rather than in EmbeddedNote.
  if (event.kind === 10002) {
    return <EmbeddedRelayListCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // Profile metadata (kind 0) is legacy-replaceable, so it too is addressed by
  // naddr with an empty identifier. Its `content` is JSON, not prose.
  if (event.kind === 0) {
    return <EmbeddedProfileCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // Kind 31871 attestations get a compact status card showing the state
  // pill + description instead of the generic title/description fallback.
  if (event.kind === ATTESTATION_KIND) {
    return <EmbeddedAttestationCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // Kind 37849 quizzes (see NIP.md) get a compact card with title, summary,
  // and question count. The generic fallback would work (title/summary tags)
  // but wouldn't show the question count or the "Quiz" label.
  if (event.kind === QUIZ_KIND) {
    return <EmbeddedQuizCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // NIP-38 user statuses (kind 30315) get a compact card showing the status
  // type pill + the status text. The generic naddr card would treat the
  // free-form status content as a "description", but this keeps it visually
  // consistent with how statuses render in the feed and detail page.
  if (event.kind === 30315) {
    return <EmbeddedStatusCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // NIP-53 Meeting Spaces (30312) and Meeting Room events (30313) get a
  // compact card with a Room/Meeting pill + title + summary + status.
  // The generic naddr card would render title/summary too, but wouldn't
  // surface the status or the room/meeting affordance.
  if (event.kind === 30312 || event.kind === 30313) {
    return <EmbeddedRoomCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // NIP-53 Live Activities (kind 30311) get a compact card with the stream
  // thumbnail, a LIVE/ENDED/PLANNED status badge, title, and summary. The
  // generic naddr card would render title/summary from tags but drop the
  // thumbnail and the status affordance that make a stream recognizable.
  if (event.kind === 30311) {
    return <EmbeddedStreamCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // NIP-B0 web bookmarks (kind 39701) get a compact link-preview card with a
  // "Bookmark" pill, thumbnail, title, and description drawn from the event's
  // own metadata tags.
  if (event.kind === 39701) {
    return <EmbeddedWebBookmarkCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // NIP-99 classified listings (kind 30402) get a compact product card:
  // photo, "Listing" pill with price, title. Malformed listings (no title)
  // fall through to the generic naddr card, which renders the NIP-31 `alt`.
  if (event.kind === CLASSIFIED_LISTING_KIND && parseClassifiedListing(event)) {
    return <EmbeddedClassifiedListingCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // NIP-34 repositories and repository state, and kind 30817 custom NIPs, get
  // the same compact card as quoted git events.
  if (event.kind === 30617 || event.kind === 30618 || event.kind === 30817) {
    return <EmbeddedGitCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  // Long-form articles (NIP-23) get a rich link-preview-style card: cover
  // image on top, title + summary, author byline at the bottom.
  if (ARTICLE_KINDS.has(event.kind)) {
    return <EmbeddedArticleCard event={event} className={className} disableHoverCards={disableHoverCards} sourceUrl={sourceUrl} />;
  }

  // Magazines, magazine issues, and ebooks get a compact cover + title card.
  if (PUBLICATION_KINDS.has(event.kind)) {
    return <EmbeddedPublicationCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  return <EmbeddedNaddrCard event={event} className={className} disableHoverCards={disableHoverCards} sourceUrl={sourceUrl} />;
}

/** Compact badge showcase for kind 30009 embeds — smaller version of the feed BadgeContent. */
function EmbeddedBadgeCard({ event, className }: { event: NostrEvent; className?: string }) {
  const navigate = useNavigate();
  const badge = useMemo(() => parseBadgeDefinition(event), [event]);

  const naddrId = useMemo(() => {
    const dTag = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
    return nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: dTag });
  }, [event]);

  if (!badge) return <EmbeddedNaddrCard event={event} className={className} />;

  const heroImage = badge.image
    ?? badge.thumbs.find((t) => t.dimensions === '512x512')?.url
    ?? badge.thumbs[0]?.url;

  return (
    <div
      className={cn(
        'group block rounded-2xl embed-bubble overflow-hidden',
        'hover:bg-secondary/70 transition-colors cursor-pointer',
        className,
      )}
      role="link"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        navigate(`/${naddrId}`);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          navigate(`/${naddrId}`);
        }
      }}
    >
      {/* Compact badge showcase */}
      <div className="relative isolate flex flex-col items-center py-6 overflow-hidden">
        {/* Rotating light rays — scaled down from the feed version */}
        <div
          className="absolute -z-10 pointer-events-none"
          aria-hidden="true"
          style={{
            width: 240,
            height: 240,
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -55%)',
          }}
        >
          <div
            className="w-full h-full animate-badge-spotlight"
            style={{
              background: `repeating-conic-gradient(
                hsl(var(--primary) / 0.08) 0deg 6deg,
                transparent 6deg 18deg
              )`,
              maskImage: 'radial-gradient(circle, black 15%, transparent 70%)',
              WebkitMaskImage: 'radial-gradient(circle, black 15%, transparent 70%)',
            }}
          />
        </div>

        {/* Badge image */}
        <div className="relative z-[1]">
          {heroImage ? (
            <GatedImg
              src={heroImage}
              alt={badge.name}
              className="size-20 rounded-xl object-cover drop-shadow-lg"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="size-20 rounded-xl bg-gradient-to-br from-primary/10 via-primary/5 to-transparent flex items-center justify-center">
              <Award className="size-8 text-primary/30" />
            </div>
          )}
        </div>

        {/* Badge info */}
        <div className="relative z-[1] mt-3 text-center px-4 max-w-xs">
          <p className="text-sm font-semibold leading-snug">{badge.name}</p>
          {badge.description && (
            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{badge.description}</p>
          )}
        </div>
      </div>
    </div>
  );
}

/** Maximum badge thumbnails to show in the embedded preview. */
const EMBED_BADGE_LIMIT = 6;

/** Compact badge list preview for kind 10008/30008 profile badges embeds. */
export function EmbeddedProfileBadgesCard({ event, className }: { event: NostrEvent; className?: string }) {
  const { nostr } = useNostr();
  const navigate = useNavigate();
  const intl = useIntl();
  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const profileUrl = useProfileUrl(event.pubkey, metadata);

  const listedRefs = useMemo(() => parseProfileBadges(event), [event]);
  // The list is the author's own claim; show only badges their issuer awarded.
  const { refs: badgeRefs } = useVerifiedBadgeRefs(event.pubkey, listedRefs);

  // Fetch badge definitions for the preview
  const { data: badgeDefs } = useQuery({
    queryKey: ['badge-definitions-embed', badgeRefs.map((r) => r.aTag).join(',')],
    queryFn: async () => {
      if (badgeRefs.length === 0) return [];
      const filters = badgeRefs.slice(0, EMBED_BADGE_LIMIT).map((ref) => ({
        kinds: [30009 as const],
        authors: [ref.pubkey],
        '#d': [ref.identifier],
        limit: 1,
      }));
      return nostr.query(filters);
    },
    enabled: badgeRefs.length > 0,
    staleTime: 5 * 60_000,
  });

  const badgeMap = useMemo(() => {
    const map = new Map<string, BadgeData>();
    if (!badgeDefs) return map;
    for (const ev of badgeDefs) {
      const parsed = parseBadgeDefinition(ev);
      if (!parsed) continue;
      map.set(`30009:${ev.pubkey}:${parsed.identifier}`, parsed);
    }
    return map;
  }, [badgeDefs]);

  const naddrId = useMemo(
    () => nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: '' }),
    [event.kind, event.pubkey],
  );

  const showRefs = badgeRefs.slice(0, EMBED_BADGE_LIMIT);
  const remaining = Math.max(0, badgeRefs.length - EMBED_BADGE_LIMIT);

  return (
    <div
      className={cn(
        'group block rounded-2xl embed-bubble overflow-hidden',
        'hover:bg-secondary/70 transition-colors cursor-pointer',
        className,
      )}
      role="link"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        navigate(`/${naddrId}`);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          navigate(`/${naddrId}`);
        }
      }}
    >
      <div className="px-3 py-2 space-y-2">
        {/* Author row */}
        <div className="flex items-center gap-2 min-w-0">
          {author.isLoading ? (
            <>
              <Skeleton className="size-5 rounded-full shrink-0" />
              <Skeleton className="h-3.5 w-24" />
            </>
          ) : (
            <>
              <Link
                to={profileUrl}
                className="shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <Avatar shape={avatarShape} className="size-5">
                  <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
                  <AvatarFallback className="bg-primary/20 text-primary text-[10px]">
                    <AvatarInitial name={displayName} id={event.pubkey} />
                  </AvatarFallback>
                </Avatar>
              </Link>
              <Link
                to={profileUrl}
                className="text-sm font-semibold truncate hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {author.data?.event ? (
                  <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
                ) : displayName}
              </Link>
            </>
          )}
          <span className="text-xs text-muted-foreground shrink-0">
            · {timeAgo(event.created_at, intl)}
          </span>
        </div>

        {/* Badge thumbnails row */}
        {showRefs.length > 0 && (
          <div className="flex items-center gap-1.5">
            {showRefs.map((ref) => {
              const badge = badgeMap.get(ref.aTag);
              if (!badge) return (
                <div key={ref.aTag} className="size-8 rounded-md bg-secondary flex items-center justify-center shrink-0">
                  <Award className="size-4 text-muted-foreground" />
                </div>
              );
              return (
                <BadgeThumbnail key={ref.aTag} badge={badge} size={32} gated />
              );
            })}
            {remaining > 0 && (
              <span className="text-[10px] text-muted-foreground font-medium ml-0.5">
                +{remaining}
              </span>
            )}
          </div>
        )}

        {/* Kind label */}
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Award className="size-3 shrink-0" />
          <FormattedMessage
            id="embeddedNaddr.badgeCount"
            defaultMessage="{count, plural, one {# badge} other {# badges}}"
            values={{ count: badgeRefs.length }}
          />
        </p>
      </div>
    </div>
  );
}

function EmbeddedNaddrCard({ event, className, disableHoverCards, sourceUrl }: { event: NostrEvent; className?: string; disableHoverCards?: boolean; sourceUrl?: string }) {
  const intl = useIntl();
  const naddrId = useMemo(() => {
    const dTag = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
    return nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: dTag });
  }, [event]);

  const openExternalUrl = useMemo(() => externalUrl(sourceUrl), [sourceUrl]);

  // Known kinds (articles, streams, themes, etc.) get rich title/description/
  // content rendering. Unknown kinds never do — we can't assume arbitrary
  // content is safe user-facing text, so we fall back to a NIP-31 `alt`
  // preview or a tombstone.
  const kindLabel = getKindLabel(intl, event.kind);
  const isKnownKind = kindLabel !== undefined;

  const { title, description } = useMemo(
    () => (isKnownKind ? extractMetadata(event) : { title: undefined, description: undefined }),
    [isKnownKind, event],
  );

  const truncatedDesc = useMemo(() => {
    if (!description) return undefined;
    if (description.length <= MAX_CONTENT_LENGTH) return description;
    return description.slice(0, MAX_CONTENT_LENGTH).trimEnd() + '…';
  }, [description]);

  // Kind label for context (e.g. "nsite" with icon)
  const kindMeta = useMemo(() => {
    if (!kindLabel) return undefined;
    return { label: kindLabel, Icon: getKindIcon(event.kind) };
  }, [kindLabel, event.kind]);

  return (
    <EmbeddedCardShell
      pubkey={event.pubkey}
      createdAt={event.created_at}
      navigateTo={naddrId}
      className={className}
      disableHoverCards={disableHoverCards}
    >
      {isKnownKind ? (
        <>
          {/* Title */}
          {title && (
            <p className="text-sm font-semibold leading-snug line-clamp-2">
              {title}
            </p>
          )}

          {/* Description */}
          {truncatedDesc && (
            <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">
              {truncatedDesc}
            </p>
          )}
        </>
      ) : (
        <UnknownKindContent event={event} className="mt-0" />
      )}

      {/* Kind label + external-source link */}
      {(kindMeta || openExternalUrl) && (
        <div className="flex items-center gap-2 flex-wrap">
          {kindMeta && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              {kindMeta.Icon && <kindMeta.Icon className="size-3 shrink-0" />}
              {kindMeta.label}
            </span>
          )}
          <ExternalSourceLink url={sourceUrl} className="ml-auto" />
        </div>
      )}
    </EmbeddedCardShell>
  );
}

/** Embedded card for kind 31124 Blobbi state events — renders the pet visual inline. */
function EmbeddedBlobbiCard({ event, className, disableHoverCards }: { event: NostrEvent; className?: string; disableHoverCards?: boolean }) {
  const naddrId = useMemo(() => {
    const dTag = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
    return nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: dTag });
  }, [event]);

  return (
    <EmbeddedCardShell
      pubkey={event.pubkey}
      createdAt={event.created_at}
      navigateTo={naddrId}
      className={className}
      disableHoverCards={disableHoverCards}
    >
      <Suspense fallback={<Skeleton className="h-24 w-full rounded-lg" />}>
        <BlobbiStateCard event={event} />
      </Suspense>
    </EmbeddedCardShell>
  );
}

/**
 * Compact inline card for kind 33863 Fundraiser/Campaign events.
 *
 * Quote embeds get banner + "Fundraiser" pill + title + summary so the
 * card reads at a glance. Malformed campaigns (missing `d` / `title` /
 * valid `w`) fall through to the generic {@link EmbeddedNaddrCard},
 * which still does something useful with the NIP-31 `alt` tag.
 */
function EmbeddedCampaignCard({
  event,
  className,
  disableHoverCards,
}: {
  event: NostrEvent;
  className?: string;
  disableHoverCards?: boolean;
}) {
  const campaign = useMemo(() => parseCampaign(event), [event]);

  const naddrId = useMemo(() => {
    const dTag = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
    return nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: dTag });
  }, [event]);

  if (!campaign) {
    return <EmbeddedNaddrCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  const banner = sanitizeUrl(campaign.banner);

  return (
    <EmbeddedCardShell
      pubkey={campaign.pubkey}
      createdAt={campaign.createdAt}
      navigateTo={naddrId}
      className={className}
      disableHoverCards={disableHoverCards}
    >
      <div className="relative w-full overflow-hidden rounded-lg aspect-[16/9] bg-gradient-to-br from-primary/15 via-primary/5 to-secondary">
        {banner ? (
          <GatedImg
            src={banner}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <HandHeart className="size-10 text-primary/40" />
          </div>
        )}
      </div>
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-primary">
        <HandHeart className="size-3" />
        <FormattedMessage id="embeddedNaddr.fundraiser" defaultMessage="Fundraiser" />
      </div>
      <p dir="auto" className="text-sm font-semibold leading-snug line-clamp-2 break-words">
        {campaign.title}
      </p>
      {campaign.summary && (
        <p dir="auto" className="text-xs text-muted-foreground leading-relaxed line-clamp-2 break-words">
          {campaign.summary}
        </p>
      )}
    </EmbeddedCardShell>
  );
}

/**
 * Compact inline card for kind 37849 quizzes (see NIP.md): title, summary,
 * question count. Malformed quizzes fall through to the generic
 * {@link EmbeddedNaddrCard}, which still renders the NIP-31 `alt` tag.
 */
function EmbeddedQuizCard({
  event,
  className,
  disableHoverCards,
}: {
  event: NostrEvent;
  className?: string;
  disableHoverCards?: boolean;
}) {
  const quiz = useMemo(() => parseQuiz(event), [event]);

  const naddrId = useMemo(() => {
    const dTag = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
    return nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: dTag });
  }, [event]);

  if (!quiz) {
    return <EmbeddedNaddrCard event={event} className={className} disableHoverCards={disableHoverCards} />;
  }

  const questionCount = quiz.questions.length;

  return (
    <EmbeddedCardShell
      pubkey={event.pubkey}
      createdAt={event.created_at}
      navigateTo={naddrId}
      className={className}
      disableHoverCards={disableHoverCards}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-primary">
        <ClipboardList className="size-3" />
        <FormattedMessage id="embeddedNaddr.quiz" defaultMessage="Quiz" />
      </div>
      <p dir="auto" className="text-sm font-semibold leading-snug line-clamp-2 break-words">
        {quiz.title}
      </p>
      {quiz.summary && (
        <p dir="auto" className="text-xs text-muted-foreground leading-relaxed line-clamp-2 break-words">
          {quiz.summary}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        <FormattedMessage
          id="embeddedNaddr.questionCount"
          defaultMessage="{count, plural, one {# question} other {# questions}}"
          values={{ count: questionCount }}
        />
      </p>
    </EmbeddedCardShell>
  );
}

/**
 * Compact inline card for NIP-53 Meeting Spaces (kind 30312) and Meeting
 * Room events (kind 30313). Shows a Room/Meeting pill, the title (from the
 * `title` or `room` tag), the summary, and the current status. The generic
 * {@link EmbeddedNaddrCard} would render title/summary from tags but has no
 * concept of the room/meeting status.
 */
function EmbeddedRoomCard({
  event,
  className,
  disableHoverCards,
}: {
  event: NostrEvent;
  className?: string;
  disableHoverCards?: boolean;
}) {
  const intl = useIntl();
  const isSpace = event.kind === 30312;
  const Icon = isSpace ? Video : CalendarClock;

  const getTag = (name: string) => event.tags.find(([n]) => n === name)?.[1];
  const title = getTag('title') || getTag('room') || (isSpace
    ? intl.formatMessage({ id: 'embeddedNaddr.untitledRoom', defaultMessage: 'Untitled Room' })
    : intl.formatMessage({ id: 'embeddedNaddr.untitledMeeting', defaultMessage: 'Untitled Meeting' }));
  const summary = getTag('summary');
  const status = getTag('status');

  const naddrId = useMemo(() => {
    const dTag = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
    return nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: dTag });
  }, [event]);

  return (
    <EmbeddedCardShell
      pubkey={event.pubkey}
      createdAt={event.created_at}
      navigateTo={naddrId}
      className={className}
      disableHoverCards={disableHoverCards}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-primary">
        <Icon className="size-3" />
        {isSpace
          ? <FormattedMessage id="embeddedNaddr.room" defaultMessage="Room" />
          : <FormattedMessage id="embeddedNaddr.meeting" defaultMessage="Meeting" />}
        {status && (
          <span className="ml-1 rounded-full bg-secondary/60 px-2 py-0.5 text-[10px] text-muted-foreground normal-case tracking-normal">
            {status}
          </span>
        )}
      </div>
      <p dir="auto" className="text-sm font-semibold leading-snug line-clamp-2 break-words">
        {title}
      </p>
      {summary && (
        <p dir="auto" className="text-xs text-muted-foreground leading-relaxed line-clamp-2 break-words">
          {summary}
        </p>
      )}
    </EmbeddedCardShell>
  );
}

/**
 * Compact inline card for NIP-53 Live Activities (kind 30311).
 *
 * Shows the stream thumbnail (from the `image` tag) with a status badge
 * (LIVE / ENDED / PLANNED) and viewer count overlaid, plus the title and
 * summary below. The generic {@link EmbeddedNaddrCard} would render the
 * title/summary text but drop the thumbnail and the status pill that make
 * a stream recognizable at a glance. Unlike the feed card, embeds never
 * play the stream inline — clicking opens the detail page.
 */
function EmbeddedStreamCard({
  event,
  className,
  disableHoverCards,
}: {
  event: NostrEvent;
  className?: string;
  disableHoverCards?: boolean;
}) {
  const intl = useIntl();
  const getTag = (name: string) => event.tags.find(([n]) => n === name)?.[1];
  const title = getTag('title') || intl.formatMessage({ id: 'embeddedNaddr.untitledStream', defaultMessage: 'Untitled Stream' });
  const summary = getTag('summary');
  const imageUrl = sanitizeUrl(getTag('image'));
  const currentParticipants = getTag('current_participants');
  const status = getEffectiveStreamStatus(event);
  const statusConfig = getStreamStatusConfig(status, intl);

  const naddrId = useMemo(() => {
    const dTag = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
    return nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: dTag });
  }, [event]);

  return (
    <EmbeddedCardShell
      pubkey={event.pubkey}
      createdAt={event.created_at}
      navigateTo={naddrId}
      className={className}
      disableHoverCards={disableHoverCards}
    >
      {/* Thumbnail with status + viewer overlay */}
      <div className="relative w-full overflow-hidden rounded-lg aspect-video bg-muted">
        {imageUrl ? (
          <GatedImg
            src={imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary/15 via-primary/5 to-secondary">
            <Radio className="size-10 text-primary/40" />
          </div>
        )}
        <div className="absolute top-2 left-2">
          <Badge variant="outline" className={cn('text-[10px]', statusConfig.className)}>
            {status === 'live' && (
              <div className="size-1.5 bg-white rounded-full animate-pulse mr-1" />
            )}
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

      {/* Title + summary */}
      <div className="flex items-start gap-2">
        <Radio className="size-4 text-primary shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <p dir="auto" className="text-sm font-semibold leading-snug line-clamp-2 break-words">
            {title}
          </p>
          {summary && (
            <p dir="auto" className="text-xs text-muted-foreground leading-relaxed line-clamp-2 break-words mt-0.5">
              {summary}
            </p>
          )}
        </div>
      </div>
    </EmbeddedCardShell>
  );
}

/**
 * Compact inline card for NIP-38 user statuses (kind 30315). Shows a
 * type pill ("Status" / "Listening to" / "<type> status") and the status
 * text. Custom emoji in the status render inline via {@link EmojifiedText}.
 */
function EmbeddedStatusCard({
  event,
  className,
  disableHoverCards,
}: {
  event: NostrEvent;
  className?: string;
  disableHoverCards?: boolean;
}) {
  const dTag = event.tags.find(([n]) => n === 'd')?.[1] ?? 'general';
  const isMusic = dTag === 'music';
  const text = event.content.trim();

  const isExpired = useMemo(() => {
    const expTag = event.tags.find(([n]) => n === 'expiration')?.[1];
    if (!expTag) return false;
    const t = parseInt(expTag, 10);
    return !Number.isNaN(t) && Math.floor(Date.now() / 1000) > t;
  }, [event.tags]);

  const naddrId = useMemo(() => {
    const d = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
    return nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: d });
  }, [event]);

  const Icon = isMusic ? Music : SmilePlus;
  const label = isMusic
    ? <FormattedMessage id="embeddedNaddr.listeningTo" defaultMessage="Listening to" />
    : dTag === 'general'
      ? <FormattedMessage id="embeddedNaddr.status" defaultMessage="Status" />
      : <FormattedMessage id="embeddedNaddr.typedStatus" defaultMessage="{type} status" values={{ type: dTag }} />;
  const cleared = !text || isExpired;

  return (
    <EmbeddedCardShell
      pubkey={event.pubkey}
      createdAt={event.created_at}
      navigateTo={naddrId}
      className={className}
      disableHoverCards={disableHoverCards}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <Icon className="size-3 shrink-0" />
        {label}
      </div>
      {cleared ? (
        <p className="text-xs italic text-muted-foreground">
          {isExpired
            ? <FormattedMessage id="embeddedNaddr.statusExpired" defaultMessage="This status has expired" />
            : <FormattedMessage id="embeddedNaddr.noStatus" defaultMessage="No status set" />}
        </p>
      ) : (
        <p dir="auto" className="text-sm font-medium leading-snug break-words line-clamp-3 text-foreground">
          <EmojifiedText tags={event.tags}>{text}</EmojifiedText>
        </p>
      )}
    </EmbeddedCardShell>
  );
}

/**
 * Compact inline card for NIP-B0 web bookmarks (kind 39701). Shows a "Bookmark"
 * pill, a thumbnail (from the `image` tag), the page title, and the description
 * — all drawn from the event's own metadata tags. The generic
 * {@link EmbeddedNaddrCard} would render title/description but drop the image
 * and the host affordance.
 */
function EmbeddedWebBookmarkCard({
  event,
  className,
  disableHoverCards,
}: {
  event: NostrEvent;
  className?: string;
  disableHoverCards?: boolean;
}) {
  const getTag = (name: string) => event.tags.find(([n]) => n === name)?.[1];
  const url = sanitizeUrl(getTag('r'));
  const title = getTag('title')?.trim();
  const description = getTag('description')?.trim();
  const image = sanitizeUrl(getTag('image'));
  const host = url ? new URL(url).hostname.replace(/^www\./, '') : getTag('d');

  const naddrId = useMemo(() => {
    const dTag = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
    return nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: dTag });
  }, [event]);

  return (
    <EmbeddedCardShell
      pubkey={event.pubkey}
      createdAt={event.created_at}
      navigateTo={naddrId}
      className={className}
      disableHoverCards={disableHoverCards}
    >
      {image && (
        <div className="relative w-full overflow-hidden rounded-lg bg-muted/30" style={{ aspectRatio: '1.91' }}>
          <GatedImg
            src={image}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover"
          />
        </div>
      )}
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-primary">
        <Bookmark className="size-3" />
        <FormattedMessage id="embeddedNaddr.bookmark" defaultMessage="Bookmark" />
      </div>
      {title && (
        <p dir="auto" className="text-sm font-semibold leading-snug line-clamp-2 break-words">
          {title}
        </p>
      )}
      {description && (
        <p dir="auto" className="text-xs text-muted-foreground leading-relaxed line-clamp-2 break-words">
          {description}
        </p>
      )}
      {host && (
        <p className="truncate text-[11px] text-muted-foreground">{host}</p>
      )}
    </EmbeddedCardShell>
  );
}

/** Tombstone shown when an addressable event could not be loaded. */
function EmbeddedNaddrTombstone({ addr, relays, className }: { addr: AddrCoords; relays?: string[]; className?: string }) {
  const navigate = useNavigate();

  const naddrId = useMemo(
    () => nip19.naddrEncode({
      kind: addr.kind,
      pubkey: addr.pubkey,
      identifier: addr.identifier,
      ...(relays?.length ? { relays } : {}),
    }),
    [addr, relays],
  );

  return (
    <div
      className={cn(
        'rounded-2xl border border-dashed border-border overflow-hidden',
        'hover:bg-secondary/40 transition-colors cursor-pointer',
        className,
      )}
      role="link"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        navigate(`/${naddrId}`);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          navigate(`/${naddrId}`);
        }
      }}
    >
      <div className="px-3.5 py-4 flex items-center gap-2 text-muted-foreground">
        <MessageSquareOff className="size-4 shrink-0" />
        <span className="text-sm"><FormattedMessage id="embedded.couldNotLoad" defaultMessage="This post could not be loaded" /></span>
      </div>
    </div>
  );
}

function EmbeddedNaddrSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('rounded-2xl embed-bubble overflow-hidden', className)}>
      <div className="px-3.5 py-2.5 space-y-2">
        <div className="flex items-center gap-2">
          <Skeleton className="size-5 rounded-full" />
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-3 w-10" />
        </div>
        <Skeleton className="h-4 w-3/4" />
        <div className="space-y-1.5">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
        </div>
      </div>
    </div>
  );
}
