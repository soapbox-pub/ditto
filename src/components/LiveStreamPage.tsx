import { useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useGoBack } from '@/hooks/useGoBack';
import { Users, Radio, Zap, Clock, ChevronDown, ChevronUp } from 'lucide-react';
import type { NostrEvent } from '@nostrify/nostrify';
import { defineMessages, FormattedMessage, useIntl, type IntlShape } from 'react-intl';
import { useSeoMeta } from '@/hooks/useSeoMeta';

import { useLayoutOptions } from '@/contexts/LayoutContext';
import { PageHeader } from '@/components/PageHeader';
import { LiveStreamPlayer } from '@/components/LiveStreamPlayer';
import { LiveStreamChat } from '@/components/LiveStreamChat';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ZapDialog } from '@/components/ZapDialog';
import { Button } from '@/components/ui/button';
import { ProfileHoverCard } from '@/components/ProfileHoverCard';
import { EmojifiedText } from '@/components/CustomEmoji';
import { Nip05Badge } from '@/components/Nip05Badge';
import { useAppContext } from '@/hooks/useAppContext';
import { useAuthor } from '@/hooks/useAuthor';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { getDisplayName } from '@/lib/getDisplayName';
import { useProfileUrl } from '@/hooks/useProfileUrl';
import { getEffectiveStreamStatus } from '@/lib/streamStatus';
import { cn } from '@/lib/utils';
import { sanitizeUrl } from '@/lib/sanitizeUrl';
import { getProvenParticipants, type LiveParticipant } from '@/lib/liveActivityParticipants';

/** Extract the first value of a tag by name. */
function getTag(tags: string[][], name: string): string | undefined {
  return tags.find(([n]) => n === name)?.[1];
}


const STATUS_LABELS = defineMessages({
  live: { id: 'liveStream.status.live', defaultMessage: 'LIVE' },
  ended: { id: 'liveStream.status.ended', defaultMessage: 'ENDED' },
  planned: { id: 'liveStream.status.planned', defaultMessage: 'PLANNED' },
  unknown: { id: 'liveStream.status.unknown', defaultMessage: 'UNKNOWN' },
});

/** Status badge colors and labels. */
function getStatusConfig(intl: IntlShape, status: string | undefined) {
  switch (status) {
    case 'live':
      return { label: intl.formatMessage(STATUS_LABELS.live), className: 'bg-red-600 hover:bg-red-600 text-white border-red-600 animate-pulse' };
    case 'ended':
      return { label: intl.formatMessage(STATUS_LABELS.ended), className: 'bg-muted text-muted-foreground border-border' };
    case 'planned':
      return { label: intl.formatMessage(STATUS_LABELS.planned), className: 'bg-blue-600/90 hover:bg-blue-600/90 text-white border-blue-600' };
    default:
      return { label: status?.toUpperCase() || intl.formatMessage(STATUS_LABELS.unknown), className: 'bg-muted text-muted-foreground border-border' };
  }
}

/** Format a unix timestamp to a readable date/time. */
function formatDateTime(intl: IntlShape, timestamp: number): string {
  return intl.formatDate(timestamp * 1000, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

interface LiveStreamPageProps {
  event: NostrEvent;
}

export function LiveStreamPage({ event }: LiveStreamPageProps) {
  const intl = useIntl();
  const { config } = useAppContext();
  const goBack = useGoBack();
  const { user } = useCurrentUser();
  const [descExpanded, setDescExpanded] = useState(false);

  const title = getTag(event.tags, 'title') || intl.formatMessage({ id: 'liveStream.untitled', defaultMessage: 'Untitled Stream' });
  const summary = getTag(event.tags, 'summary');
  const streamUrl = sanitizeUrl(getTag(event.tags, 'streaming'));
  const recordingUrl = sanitizeUrl(getTag(event.tags, 'recording'));
  const imageUrl = sanitizeUrl(getTag(event.tags, 'image'));
  const rawStatus = getTag(event.tags, 'status');
  const status = getEffectiveStreamStatus(event);
  const currentParticipants = getTag(event.tags, 'current_participants');
  const starts = getTag(event.tags, 'starts');
  const hashtags = event.tags.filter(([n]) => n === 't').map(([, v]) => v);
  // Only participants who signed the stream's coordinate (NIP-53 proof): a
  // bare p tag is the publisher's claim, and anyone can name anyone.
  const participants = useMemo(() => getProvenParticipants(event), [event]);

  const statusConfig = getStatusConfig(intl, status);
  const hasDescription = !!(summary || hashtags.length > 0 || participants.length > 0);

  // Build the a-tag for live chat: 30311:<pubkey>:<d-tag>
  const dTag = getTag(event.tags, 'd') || '';
  const aTag = `30311:${event.pubkey}:${dTag}`;

  // The URL to play: use the raw status tag (not the staleness heuristic)
  // so that streams marked live always try the streaming URL first.
  const playUrl = rawStatus === 'ended' ? (recordingUrl || streamUrl) : streamUrl;

  useSeoMeta({ title: `${title} - ${config.appName}` });

  // Lock body scroll below lg (where the chat is inline in the viewport-locked layout)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const apply = (matches: boolean) => {
      document.body.style.overflow = matches ? 'hidden' : '';
    };
    apply(mq.matches);
    const handler = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener('change', handler);
    return () => {
      mq.removeEventListener('change', handler);
      document.body.style.overflow = '';
    };
  }, []);

  const chatSidebar = (
    <aside className="hidden lg:flex lg:flex-col lg:w-[340px] lg:shrink-0 h-screen sticky top-0">
      <LiveStreamChat aTag={aTag} className="h-full" />
    </aside>
  );

  const hasDetails = !!(summary || hashtags.length > 0 || participants.length > 0);
  const hasExpandable = hasDescription || hasDetails;

  useLayoutOptions({ rightSidebar: chatSidebar, noOverscroll: true });

  /** Details block — always visible on desktop, expandable on mobile.
   *  On mobile this also includes the author row.
   */
  const detailsBlock = (
    <div className="space-y-4">
      {/* Author — mobile only (desktop shows it above) */}
      <div className="lg:hidden">
        <StreamAuthorRow event={event} participants={participants} />
      </div>

      {/* Summary */}
      {summary && (
        <p className="text-sm text-muted-foreground leading-relaxed">{summary}</p>
      )}

      {/* Hashtags */}
      {hashtags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {hashtags.map((tag) => (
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

      {/* Participants list */}
      {participants.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-border">
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <FormattedMessage id="liveStream.participants" defaultMessage="Participants" />
          </h3>
          <div className="space-y-2">
            {participants.map((p) => (
              <ParticipantRow key={p.pubkey} pubkey={p.pubkey} role={p.role} />
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <main className="max-lg:flex max-lg:flex-col max-lg:livestream-height max-lg:overflow-hidden">
        {/* Header */}
        <PageHeader
          title={intl.formatMessage({ id: 'liveStream.title', defaultMessage: 'Live Stream' })}
          onBack={goBack}
          alwaysShowBack
          className="shrink-0 sidebar:sticky sidebar:top-0 z-10 mt-2 mb-2 sidebar:mt-4 sidebar:mb-4"
        >
          <Badge variant="outline" className={cn('ml-auto shrink-0', statusConfig.className)}>
            {status === 'live' && <Radio className="size-3 mr-1" />}
            {statusConfig.label}
          </Badge>
        </PageHeader>

        {/* Video Player */}
        <div className="lg:px-4 shrink-0">
          {playUrl ? (
            <LiveStreamPlayer
              src={playUrl}
              poster={imageUrl}
              className="w-full"
              title={title}
            />
          ) : (
            <div className="aspect-video lg:rounded-2xl bg-muted flex items-center justify-center border-y lg:border border-border-subtle">
              <div className="text-center space-y-2">
                <Radio className="size-8 text-muted-foreground/40 mx-auto" />
                <p className="text-sm text-muted-foreground">
                  {status === 'planned'
                    ? <FormattedMessage id="liveStream.notStarted" defaultMessage="Stream has not started yet" />
                    : <FormattedMessage id="liveStream.noUrl" defaultMessage="No stream URL available" />}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Stream compact info — always visible */}
        <div className="px-4 mt-2 sidebar:mt-4 space-y-2 sidebar:space-y-3 shrink-0">
          {/* Title row with zap button on the right */}
          <div className="flex items-start gap-3">
            <div className="flex-1 min-w-0 space-y-2">
              <h2 className="text-lg font-bold leading-snug">{title}</h2>
              {/* Meta row */}
              <div className="flex items-center gap-3 text-sm text-muted-foreground flex-wrap">
                {currentParticipants && (
                  <span className="flex items-center gap-1">
                    <Users className="size-3.5" />
                    <FormattedMessage id="liveStream.watching" defaultMessage="{count} watching" values={{ count: currentParticipants }} />
                  </span>
                )}
                {starts && (
                  <span className="flex items-center gap-1">
                    <Clock className="size-3.5" />
                    {formatDateTime(intl, parseInt(starts))}
                  </span>
                )}
              </div>
            </div>
            {/* Zap button — right-aligned */}
            {user && <ZapButton event={event} />}
          </div>

          {/* Author / Host — desktop only (on mobile it's inside the expandable details) */}
          <div className="hidden lg:block">
            <StreamAuthorRow event={event} participants={participants} />
          </div>

          {/* Mobile: expandable details toggle */}
          {hasExpandable && (
            <button
              onClick={() => setDescExpanded((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors lg:hidden"
            >
              {descExpanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
              {descExpanded
                ? <FormattedMessage id="liveStream.hideDetails" defaultMessage="Hide details" />
                : <FormattedMessage id="liveStream.showDetails" defaultMessage="Show details" />}
            </button>
          )}

          {/* Mobile: collapsible details */}
          {descExpanded && (
            <div className="lg:hidden">
              {detailsBlock}
            </div>
          )}

          {/* Desktop: always show details */}
          <div className="hidden lg:block">
            {detailsBlock}
          </div>
        </div>

        {/* Mobile chat — fills remaining viewport, scrollbox sits above bottom nav */}
        <div className="lg:hidden mt-2 border-t border-border flex-1 min-h-0 overflow-hidden">
          <LiveStreamChat aTag={aTag} className="h-full" />
        </div>

        {/* Bottom spacer (desktop only) */}
        <div className="hidden lg:block h-8" />
      </main>
    </>
  );
}

/**
 * The stream's identity is its publisher, the key that signed it. A host
 * named in a p tag is shown beside them ("with @name") only when that
 * host's NIP-53 proof verifies; otherwise any stream could pose as anyone's.
 */
export function StreamAuthorRow({ event, participants }: { event: NostrEvent; participants: LiveParticipant[] }) {
  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = getDisplayName(metadata, event.pubkey);
  const profileUrl = useProfileUrl(event.pubkey, metadata);

  const host = participants.find((p) => p.proven && p.role?.toLowerCase() === 'host' && p.pubkey !== event.pubkey);

  if (author.isLoading) {
    return (
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-full shrink-0" />
        <div className="space-y-1">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3 w-20" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <ProfileHoverCard pubkey={event.pubkey} asChild>
        <Link to={profileUrl}>
          <Avatar shape={avatarShape} className="size-10">
            <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
            <AvatarFallback className="bg-primary/20 text-primary text-sm">
              <AvatarInitial name={displayName} id={event.pubkey} />
            </AvatarFallback>
          </Avatar>
        </Link>
      </ProfileHoverCard>
      <div className="min-w-0">
        <ProfileHoverCard pubkey={event.pubkey} asChild>
          <Link to={profileUrl} className="font-semibold text-sm hover:underline block truncate" data-testid="stream-publisher">
            {author.data?.event ? (
              <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
            ) : displayName}
          </Link>
        </ProfileHoverCard>
        <div className="flex items-center gap-1.5 min-w-0">
          {metadata?.nip05 && (
            <Nip05Badge nip05={metadata.nip05} pubkey={event.pubkey} className="text-xs text-muted-foreground" iconSize={12} />
          )}
          {host && <StreamHostLine pubkey={host.pubkey} />}
        </div>
      </div>
    </div>
  );
}

/** "with @name" for a host whose participation proof verified. */
function StreamHostLine({ pubkey }: { pubkey: string }) {
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const name = getDisplayName(metadata, pubkey);
  const profileUrl = useProfileUrl(pubkey, metadata);
  return (
    <span className="text-xs text-muted-foreground truncate min-w-0" data-testid="stream-host">
      <FormattedMessage
        id="liveStream.withHost"
        defaultMessage="with {host}"
        values={{
          host: (
            <ProfileHoverCard pubkey={pubkey} asChild>
              <Link to={profileUrl} className="font-medium text-foreground hover:underline">
                @{author.data?.event ? <EmojifiedText tags={author.data.event.tags}>{name}</EmojifiedText> : name}
              </Link>
            </ProfileHoverCard>
          ),
        }}
      />
    </span>
  );
}

function ZapButton({ event }: { event: NostrEvent }) {
  // ZapDialog handles the self-zap guard internally, so we only need to
  // render the trigger. On-chain zaps are always available for any author;
  // Lightning is an opt-in tab inside the dialog.
  return (
    <ZapDialog target={event}>
      <Button variant="outline" size="icon" className="shrink-0 size-9 rounded-full text-amber-500 can-hover:text-amber-400 can-hover:bg-amber-500/10">
        <Zap className="size-4" />
      </Button>
    </ZapDialog>
  );
}

function ParticipantRow({ pubkey, role }: { pubkey: string; role?: string }) {
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = getDisplayName(metadata, pubkey);
  const profileUrl = useProfileUrl(pubkey, metadata);

  return (
    <div className="flex items-center gap-2.5">
      <ProfileHoverCard pubkey={pubkey} asChild>
        <Link to={profileUrl} className="shrink-0">
          <Avatar shape={avatarShape} className="size-7">
            <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
            <AvatarFallback className="bg-primary/20 text-primary text-[10px]">
              <AvatarInitial name={displayName} id={pubkey} />
            </AvatarFallback>
          </Avatar>
        </Link>
      </ProfileHoverCard>
      <ProfileHoverCard pubkey={pubkey} asChild>
        <Link to={profileUrl} className="text-sm font-medium hover:underline truncate">
          {author.data?.event ? (
            <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
          ) : displayName}
        </Link>
      </ProfileHoverCard>
      {role && (
        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 shrink-0 ml-auto">
          {role}
        </Badge>
      )}
    </div>
  );
}
