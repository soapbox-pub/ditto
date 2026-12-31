/**
 * Rich detail view for podcast episodes (kind 30054) and trailers (kind 30055).
 * Modeled after MusicDetailContent with play/pause hero, comments, and interactions.
 */

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FormattedMessage, useIntl, type IntlShape } from 'react-intl';
import { useGoBack } from '@/hooks/useGoBack';
import { ArrowLeft, Play, Pause, Podcast, Zap, Clock, Loader2 } from 'lucide-react';
import { RepostIcon } from '@/components/icons/RepostIcon';
import type { NostrEvent } from '@nostrify/nostrify';
import { useAuthor } from '@/hooks/useAuthor';
import { useProfileUrl } from '@/hooks/useProfileUrl';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useEventStats } from '@/hooks/useTrending';

import { useComments } from '@/hooks/useComments';
import { useMuteFilter } from '@/hooks/useMuteFilter';
import { getDisplayName } from '@/lib/getDisplayName';
import { formatTime } from '@/lib/formatTime';
import { formatNumber } from '@/lib/formatNumber';
import { useFormatMoney } from '@/hooks/useFormatMoney';
import { cn } from '@/lib/utils';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';

import { ReactionButton } from '@/components/ReactionButton';
import { RepostMenu } from '@/components/RepostMenu';
import { NoteMoreMenu } from '@/components/NoteMoreMenu';
import { ReplyComposeModal } from '@/components/ReplyComposeModal';
import { ZapDialog } from '@/components/ZapDialog';
import { InteractionsModal, type InteractionTab } from '@/components/InteractionsModal';
import { useWithAnkhReplies } from '@/ankh/hooks/useAnkhThread';
import { FlatThreadedReplyList } from '@/components/ThreadedReplyList';
import { useAudioPlayer } from '@/contexts/audioPlayerContextDef';
import { DecryptedImage } from '@/components/DecryptedImage';
import { TrackLoadNotice } from '@/components/AudioTrackStatus';
import { useTrackLoadState } from '@/hooks/useTrackLoadState';
import { parsePodcastEpisode, parsePodcastTrailer, episodeToAudioTrack, trailerToAudioTrack } from '@/lib/podcastHelpers';

/** Format a full date. */
function formatFullDate(ts: number, intl: IntlShape): string {
  return intl.formatDate(new Date(ts * 1000), {
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

export function PodcastDetailContent({ event }: { event: NostrEvent }) {
  const isEpisode = event.kind === 30054;
  return isEpisode ? <EpisodeDetail event={event} /> : <TrailerDetail event={event} />;
}

// ── Episode detail ────────────────────────────────────────────────────────────

function EpisodeDetail({ event }: { event: NostrEvent }) {
  const intl = useIntl();
  const goBack = useGoBack();
  const player = useAudioPlayer();
  const parsed = useMemo(() => parsePodcastEpisode(event), [event]);

  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = getDisplayName(metadata, event.pubkey);
  const profileUrl = useProfileUrl(event.pubkey, metadata);
  const { user } = useCurrentUser();

  const stats = useEventStats(event.id, event);
  const { isMuted } = useMuteFilter();

  const [replyOpen, setReplyOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [interactionsTab, setInteractionsTab] = useState<InteractionTab | null>(null);
  const loadState = useTrackLoadState(event.id);

  // Comments (NIP-22)
  const { data: commentsData, isLoading: commentsLoading } = useComments(event, 500);
  const nostrComments = useMemo(() => {
    const top = commentsData?.topLevelComments ?? [];
    return top.filter((r) => !isMuted(r)).map((reply) => ({ reply }));
  }, [commentsData?.topLevelComments, isMuted]);
  const comments = useWithAnkhReplies(event, nostrComments, { newestFirst: true });

  const hashtags = event.tags.filter(([n]) => n === 't').map(([, v]) => v);

  const isNowPlaying = player.currentTrack?.id === event.id;
  const dur = parsed?.duration ? formatTime(parsed.duration) : undefined;

  const handlePlay = () => {
    if (!parsed) return;
    if (isNowPlaying && player.isPlaying) {
      player.pause();
    } else if (isNowPlaying) {
      player.resume();
    } else {
      const track = episodeToAudioTrack(event, parsed);
      track.artist = displayName;
      track.artwork ??= metadata?.picture;
      player.playTrack(track);
    }
  };

  const zapAmount = stats.data?.zapAmount ?? 0;
  const { format: formatMoney } = useFormatMoney();

  return (
    <main className="">
      {/* Header */}
      <div className="flex items-center gap-4 px-4 mt-4 mb-4">
        <button onClick={goBack} className="p-1.5 -ml-1.5 rounded-full hover:bg-secondary/60 transition-colors">
          <ArrowLeft className="size-5" />
        </button>
        <h1 className="text-xl font-bold truncate">
          <FormattedMessage id="podcastDetail.episodeDetails" defaultMessage="Episode Details" />
        </h1>
      </div>

      {/* Hero: artwork + info side by side */}
      <div className="px-4 flex gap-5 items-start">
        {/* Artwork */}
        <div className="relative shrink-0 w-32 sm:w-40 aspect-square rounded-2xl overflow-hidden bg-muted shadow-lg">
          {parsed?.artwork ? (
            <DecryptedImage
              url={parsed.artwork}
              encryption={parsed.artworkEncryption}
              alt={parsed.title}
              className="w-full h-full object-cover"
              decoding="async"
              noticeFill
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-primary/10">
              <Podcast className="size-12 text-primary/30" />
            </div>
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0 space-y-2 pt-1">
          <h2 className="text-xl sm:text-2xl font-bold leading-tight">{parsed?.title ?? intl.formatMessage({ id: 'podcastDetail.untitled', defaultMessage: 'Untitled' })}</h2>

          <Link to={profileUrl} className="flex items-center gap-2 group" onClick={(e) => e.stopPropagation()}>
            <Avatar shape={avatarShape} className="size-6">
              <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
              <AvatarFallback className="bg-primary/20 text-primary text-[10px]"><AvatarInitial name={displayName} id={event.pubkey} /></AvatarFallback>
            </Avatar>
            <span className="text-sm text-muted-foreground group-hover:text-foreground transition-colors">{displayName}</span>
          </Link>

          {/* Hashtags */}
          {hashtags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {hashtags.map((tag) => (
                <Link
                  key={tag}
                  to={`/t/${encodeURIComponent(tag)}`}
                  className="text-xs px-2.5 py-1 rounded-full border border-border hover:border-primary/40 hover:bg-primary/5 transition-colors"
                >
                  {tag}
                </Link>
              ))}
            </div>
          )}

          {/* Action row */}
          <div className="flex items-center gap-2 pt-2">
            <button
              onClick={handlePlay}
              disabled={loadState.status === 'decrypting'}
              className={cn(
                'size-11 rounded-full flex items-center justify-center transition-colors disabled:cursor-progress',
                isNowPlaying && player.isPlaying
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-primary/15 text-primary hover:bg-primary/25',
              )}
              aria-label={isNowPlaying && player.isPlaying
                ? intl.formatMessage({ id: 'podcastDetail.pause', defaultMessage: 'Pause' })
                : intl.formatMessage({ id: 'podcastDetail.play', defaultMessage: 'Play' })}
            >
              {loadState.status === 'decrypting'
                ? <Loader2 className="size-5 animate-spin" />
                : isNowPlaying && player.isPlaying
                  ? <Pause className="size-5" fill="currentColor" />
                  : <Play className="size-5 ml-0.5" fill="currentColor" />}
            </button>

            <ReactionButton
              reactedEvent={event}
              reactionCount={stats.data?.reactions}
            />

            <RepostMenu event={event}>
              {(isReposted: boolean) => (
                <button
                  className={cn(
                    'size-11 rounded-full flex items-center justify-center transition-colors',
                    isReposted ? 'text-accent hover:bg-accent/10' : 'bg-secondary/50 text-muted-foreground hover:bg-secondary',
                  )}
                  title={intl.formatMessage({ id: 'podcastDetail.repost', defaultMessage: 'Repost' })}
                >
                  <RepostIcon className="size-5" />
                </button>
              )}
            </RepostMenu>

            {user && user.pubkey !== event.pubkey && (
              <ZapDialog target={event}>
                <button
                  className="size-11 rounded-full bg-secondary/50 text-muted-foreground hover:bg-secondary flex items-center justify-center transition-colors"
                  title={intl.formatMessage({ id: 'podcastDetail.zap', defaultMessage: 'Zap' })}
                >
                  <Zap className="size-5" />
                </button>
              </ZapDialog>
            )}

            {/* Zap stats */}
            {zapAmount > 0 && (
              <button onClick={() => setInteractionsTab('zaps')} className="ml-1 text-right hover:opacity-80">
                <p className="text-lg font-bold leading-tight">{formatMoney(zapAmount)}</p>
                <p className="text-xs text-muted-foreground">
                  <FormattedMessage
                    id="podcastDetail.zapCount"
                    defaultMessage="{count, plural, one {{formatted} zap} other {{formatted} zaps}}"
                    values={{ count: stats.data?.zapCount ?? 0, formatted: formatNumber(stats.data?.zapCount ?? 0) }}
                  />
                </p>
              </button>
            )}
          </div>

          {dur && (
            <p className="text-xs text-muted-foreground flex items-center gap-1 pt-1">
              <Clock className="size-3" />{dur}
            </p>
          )}

          <TrackLoadNotice trackId={event.id} className="pt-1" />
        </div>
      </div>

      {/* Description */}
      {parsed?.description && (
        <div className="px-4 mt-4">
          <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">{parsed.description}</p>
        </div>
      )}

      {/* Date */}
      <div className="px-4 mt-3 text-xs text-muted-foreground">
        {formatFullDate(parsed?.pubdate ?? event.created_at, intl)}
      </div>

      {/* Interactions tabs */}
      <div className="flex border-b border-border mt-4">
        <button
          onClick={() => setInteractionsTab('zaps')}
          className="flex-1 py-3 text-center text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors"
        >
          <FormattedMessage id="podcastDetail.topZappers" defaultMessage="Top Zappers" />
        </button>
        <button
          onClick={() => setReplyOpen(true)}
          className="flex-1 py-3 text-center text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors"
        >
          <FormattedMessage
            id="podcastDetail.comments"
            defaultMessage="Comments <muted>{count}</muted>"
            values={{
              count: formatNumber(comments.length || 0),
              muted: (chunks) => <span className="text-xs ml-1 opacity-70">{chunks}</span>,
            }}
          />
        </button>
        <button
          onClick={() => setInteractionsTab('reactions')}
          className="flex-1 py-3 text-center text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors"
        >
          <FormattedMessage
            id="podcastDetail.reactions"
            defaultMessage="Reactions <muted>{count}</muted>"
            values={{
              count: formatNumber(stats.data?.reactions || 0),
              muted: (chunks) => <span className="text-xs ml-1 opacity-70">{chunks}</span>,
            }}
          />
        </button>
      </div>

      {/* Comments list */}
      {comments.length > 0 && (
        <FlatThreadedReplyList replies={comments} />
      )}

      {comments.length === 0 && !commentsLoading && (
        <div className="py-10 text-center text-sm text-muted-foreground">
          <FormattedMessage id="podcastDetail.noComments" defaultMessage="No comments yet" />
        </div>
      )}

      {/* Dialogs */}
      <NoteMoreMenu event={event} open={moreMenuOpen} onOpenChange={setMoreMenuOpen} />
      <ReplyComposeModal event={event} open={replyOpen} onOpenChange={setReplyOpen} />
      {interactionsTab && (
        <InteractionsModal
          target={event}
          initialTab={interactionsTab}
          open={!!interactionsTab}
          onOpenChange={(open) => { if (!open) setInteractionsTab(null); }}
        />
      )}
    </main>
  );
}

// ── Trailer detail ────────────────────────────────────────────────────────────

function TrailerDetail({ event }: { event: NostrEvent }) {
  const intl = useIntl();
  const goBack = useGoBack();
  const player = useAudioPlayer();
  const parsed = useMemo(() => parsePodcastTrailer(event), [event]);

  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = getDisplayName(metadata, event.pubkey);
  const profileUrl = useProfileUrl(event.pubkey, metadata);
  const loadState = useTrackLoadState(event.id);

  const isNowPlaying = player.currentTrack?.id === event.id;

  const handlePlay = () => {
    if (!parsed) return;
    if (isNowPlaying && player.isPlaying) {
      player.pause();
    } else if (isNowPlaying) {
      player.resume();
    } else {
      const track = trailerToAudioTrack(event, parsed);
      track.artist = displayName;
      track.artwork ??= metadata?.picture;
      player.playTrack(track);
    }
  };

  return (
    <main className="">
      {/* Header */}
      <div className="flex items-center gap-4 px-4 mt-4 mb-4">
        <button onClick={goBack} className="p-1.5 -ml-1.5 rounded-full hover:bg-secondary/60 transition-colors">
          <ArrowLeft className="size-5" />
        </button>
        <h1 className="text-xl font-bold truncate">
          <FormattedMessage id="podcastDetail.trailerDetails" defaultMessage="Trailer Details" />
        </h1>
      </div>

      {/* Hero */}
      <div className="px-4 flex gap-5 items-start">
        <div className="shrink-0 w-32 sm:w-40 aspect-square rounded-2xl overflow-hidden bg-muted shadow-lg">
          <div className="w-full h-full flex items-center justify-center bg-primary/10">
            <Podcast className="size-12 text-primary/30" />
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-2 pt-1">
          <h2 className="text-xl sm:text-2xl font-bold leading-tight">{parsed?.title ?? intl.formatMessage({ id: 'podcastDetail.untitled', defaultMessage: 'Untitled' })}</h2>

          <Link to={profileUrl} className="flex items-center gap-2 group">
            <Avatar shape={avatarShape} className="size-6">
              <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
              <AvatarFallback className="bg-primary/20 text-primary text-[10px]"><AvatarInitial name={displayName} id={event.pubkey} /></AvatarFallback>
            </Avatar>
            <span className="text-sm text-muted-foreground group-hover:text-foreground transition-colors">{displayName}</span>
          </Link>

          {/* Play button */}
          <div className="pt-2">
            <button
              onClick={handlePlay}
              disabled={loadState.status === 'decrypting'}
              className={cn(
                'size-11 rounded-full flex items-center justify-center transition-colors disabled:cursor-progress',
                isNowPlaying && player.isPlaying
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-primary/15 text-primary hover:bg-primary/25',
              )}
              aria-label={isNowPlaying && player.isPlaying
                ? intl.formatMessage({ id: 'podcastDetail.pause', defaultMessage: 'Pause' })
                : intl.formatMessage({ id: 'podcastDetail.play', defaultMessage: 'Play' })}
            >
              {loadState.status === 'decrypting'
                ? <Loader2 className="size-5 animate-spin" />
                : isNowPlaying && player.isPlaying
                  ? <Pause className="size-5" fill="currentColor" />
                  : <Play className="size-5 ml-0.5" fill="currentColor" />}
            </button>
          </div>

          <TrackLoadNotice trackId={event.id} className="pt-1" />

          {parsed?.season && (
            <p className="text-xs text-muted-foreground pt-1">
              <FormattedMessage id="podcastDetail.season" defaultMessage="Season {season}" values={{ season: parsed.season }} />
            </p>
          )}
        </div>
      </div>

      {/* Date */}
      <div className="px-4 mt-3 text-xs text-muted-foreground">
        {formatFullDate(event.created_at, intl)}
      </div>
    </main>
  );
}
