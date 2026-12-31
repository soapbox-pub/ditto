/**
 * Rich detail view for music tracks (kind 36787) and playlists (kind 34139).
 * Shown when navigating to a track/playlist's naddr page.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { FormattedMessage, useIntl, type IntlShape } from 'react-intl';
import { Link } from 'react-router-dom';
import { useGoBack } from '@/hooks/useGoBack';
import { ArrowLeft, Play, Pause, Music, ListMusic, Disc3, Zap, Clock, Calendar, Tag, Loader2 } from 'lucide-react';
import { RepostIcon } from '@/components/icons/RepostIcon';
import type { NostrEvent } from '@nostrify/nostrify';
import * as nip19 from '@/lib/nip19';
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
import { parseMusicTrack, parseMusicPlaylist, toAudioTrack } from '@/lib/musicHelpers';
import { usePlaylistTracks } from '@/hooks/usePlaylistTracks';
import { MusicTrackRowSkeleton } from '@/components/music/MusicTrackRow';


/** Format a full date. */
function formatFullDate(ts: number, intl: IntlShape): string {
  return intl.formatDate(new Date(ts * 1000), {
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

export function MusicDetailContent({ event }: { event: NostrEvent }) {
  const isTrack = event.kind === 36787;
  return isTrack ? <TrackDetail event={event} /> : <PlaylistDetail event={event} />;
}

// ── Track detail ──────────────────────────────────────────────────────────────

function TrackDetail({ event }: { event: NostrEvent }) {
  const intl = useIntl();
  const goBack = useGoBack();
  const player = useAudioPlayer();
  const parsed = useMemo(() => parseMusicTrack(event), [event]);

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
  const [imgError, setImgError] = useState(false);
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
      player.playTrack(toAudioTrack(event, parsed));
    }
  };

  const zapAmount = stats.data?.zapAmount ?? 0;
  const { format: formatMoney } = useFormatMoney();

  return (
    <main className="">
      {/* Header */}
      <div className="flex items-center gap-4 px-4 mt-4 mb-4">
        <button onClick={goBack} className="p-2 -ml-2 rounded-full hover:bg-secondary transition-colors">
          <ArrowLeft className="size-5" />
        </button>
        <h1 className="text-xl font-bold truncate"><FormattedMessage id="musicDetail.trackDetails" defaultMessage="Track Details" /></h1>
      </div>

      {/* Hero: artwork + info side by side */}
      <div className="px-4 flex gap-5 items-start">
        {/* Artwork */}
        <div className="relative shrink-0 w-32 sm:w-40 aspect-square rounded-2xl overflow-hidden bg-muted shadow-lg">
          {parsed?.artwork && !imgError ? (
            <DecryptedImage
              url={parsed.artwork}
              encryption={parsed.artworkEncryption}
              alt={parsed.title}
              className="w-full h-full object-cover"
              onError={() => setImgError(true)}
              decoding="async"
              noticeFill
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-primary/10">
              <Music className="size-12 text-primary/30" />
            </div>
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0 space-y-2 pt-1">
          <h2 className="text-xl sm:text-2xl font-bold leading-tight">{parsed?.title ?? <FormattedMessage id="musicDetail.untitled" defaultMessage="Untitled" />}</h2>
          {parsed?.artist && <p className="text-base text-muted-foreground">{parsed.artist}</p>}
          {!parsed?.artist && (
            <Link to={profileUrl} className="flex items-center gap-2 group" onClick={(e) => e.stopPropagation()}>
              <Avatar shape={avatarShape} className="size-6">
                <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
                <AvatarFallback className="bg-primary/20 text-primary text-[10px]"><AvatarInitial name={displayName} id={event.pubkey} /></AvatarFallback>
              </Avatar>
              <span className="text-sm text-muted-foreground group-hover:text-foreground transition-colors">{displayName}</span>
            </Link>
          )}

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
              aria-label={isNowPlaying && player.isPlaying ? intl.formatMessage({ id: 'musicDetail.pause', defaultMessage: 'Pause' }) : intl.formatMessage({ id: 'musicDetail.play', defaultMessage: 'Play' })}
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
                  title={intl.formatMessage({ id: 'musicDetail.repost', defaultMessage: 'Repost' })}
                >
                  <RepostIcon className="size-5" />
                </button>
              )}
            </RepostMenu>

            {user && user.pubkey !== event.pubkey && (
              <ZapDialog target={event}>
                <button
                  className="size-11 rounded-full bg-secondary/50 text-muted-foreground hover:bg-secondary flex items-center justify-center transition-colors"
                  title={intl.formatMessage({ id: 'musicDetail.zap', defaultMessage: 'Zap' })}
                >
                  <Zap className="size-5" />
                </button>
              </ZapDialog>
            )}

            {/* Zap stats */}
            {zapAmount > 0 && (
              <button onClick={() => setInteractionsTab('zaps')} className="ml-1 text-right hover:opacity-80">
                <p className="text-lg font-bold leading-tight">{formatMoney(zapAmount)}</p>
                <p className="text-xs text-muted-foreground"><FormattedMessage
                    id="musicDetail.zapCount"
                    defaultMessage="{count, plural, one {{formatted} zap} other {{formatted} zaps}}"
                    values={{ count: stats.data?.zapCount ?? 0, formatted: formatNumber(stats.data?.zapCount ?? 0) }}
                  /></p>
              </button>
            )}
          </div>

          {dur && (
            <p className="text-xs text-muted-foreground flex items-center gap-1 pt-1">
              <Clock className="size-3" />{dur}
              {parsed?.album && <> · {parsed.album}</>}
            </p>
          )}

          <TrackLoadNotice trackId={event.id} className="pt-1" />
        </div>
      </div>

      {/* Description */}
      {event.content && (
        <div className="px-4 mt-4">
          <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">{event.content}</p>
        </div>
      )}

      {/* Date + client */}
      <div className="px-4 mt-3 text-xs text-muted-foreground">
        {formatFullDate(event.created_at, intl)}
      </div>

      {/* Interactions tabs */}
      <div className="flex border-b border-border mt-4">
        <button
          onClick={() => setInteractionsTab('zaps')}
          className="flex-1 py-3 text-center text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors"
        >
          <FormattedMessage id="musicDetail.topZappers" defaultMessage="Top Zappers" />
        </button>
        <button
          onClick={() => setReplyOpen(true)}
          className="flex-1 py-3 text-center text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors"
        >
          <FormattedMessage id="musicDetail.comments" defaultMessage="Comments" /> <span className="text-xs ml-1 opacity-70">{formatNumber(comments.length || 0)}</span>
        </button>
        <button
          onClick={() => setInteractionsTab('reactions')}
          className="flex-1 py-3 text-center text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors"
        >
          <FormattedMessage id="musicDetail.reactions" defaultMessage="Reactions" /> <span className="text-xs ml-1 opacity-70">{formatNumber(stats.data?.reactions || 0)}</span>
        </button>
      </div>

      {/* Comments list */}
      {comments.length > 0 && (
        <FlatThreadedReplyList replies={comments} />
      )}

      {comments.length === 0 && !commentsLoading && (
        <div className="py-10 text-center text-sm text-muted-foreground">
          <FormattedMessage id="musicDetail.noComments" defaultMessage="No comments yet" />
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

// ── Playlist description with expand/collapse ────────────────────────────────

const DESC_LINE_CLAMP = 3;

/** Collapsible description that truncates after ~3 lines with a "more" toggle. */
function PlaylistDescription({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Check if the text overflows the clamped height
    setClamped(el.scrollHeight > el.clientHeight + 1);
  }, [text]);

  return (
    <div className="px-4 mt-4">
      <p
        ref={ref}
        className={cn(
          'text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap',
          !expanded && 'line-clamp-[3]',
        )}
        style={!expanded ? { WebkitLineClamp: DESC_LINE_CLAMP } : undefined}
      >
        {text}
      </p>
      {(clamped || expanded) && (
        <button
          onClick={() => setExpanded((v) => !v)}
          className="text-xs text-primary font-medium mt-1 hover:underline"
        >
          {expanded ? <FormattedMessage id="musicDetail.showLess" defaultMessage="Show less" /> : <FormattedMessage id="musicDetail.showMore" defaultMessage="Show more" />}
        </button>
      )}
    </div>
  );
}

// ── Playlist detail ───────────────────────────────────────────────────────────

function PlaylistDetail({ event }: { event: NostrEvent }) {
  const intl = useIntl();
  const goBack = useGoBack();
  const player = useAudioPlayer();
  const parsed = useMemo(() => parseMusicPlaylist(event), [event]);
  const [imgError, setImgError] = useState(false);
  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = getDisplayName(metadata, event.pubkey);
  const profileUrl = useProfileUrl(event.pubkey, metadata);

  // Resolve track references to actual events
  const { data: trackEvents, isLoading: tracksLoading } = usePlaylistTracks(parsed?.trackRefs ?? []);

  // Build AudioTrack[] for the player
  const audioTracks = useMemo(() => {
    if (!trackEvents) return [];
    return trackEvents
      .map((ev) => {
        const p = parseMusicTrack(ev);
        return p ? toAudioTrack(ev, p) : null;
      })
      .filter((t): t is NonNullable<typeof t> => t !== null);
  }, [trackEvents]);

  // Cover art: playlist's own artwork, or first track's artwork as fallback.
  // The borrowed one may be an encrypted `thumb`, so it carries its params.
  const coverArt = useMemo(() => {
    if (parsed?.artwork && !imgError) return { url: parsed.artwork };
    if (!trackEvents || trackEvents.length === 0) return undefined;
    const firstTrack = parseMusicTrack(trackEvents[0]);
    if (!firstTrack?.artwork) return undefined;
    return { url: firstTrack.artwork, encryption: firstTrack.artworkEncryption };
  }, [parsed?.artwork, imgError, trackEvents]);

  const trackCount = parsed?.trackRefs.length ?? 0;
  const isAlbum = parsed?.isAlbum ?? false;
  const FallbackIcon = isAlbum ? Disc3 : ListMusic;

  // Check if the player is currently playing this playlist
  const isPlayingThisPlaylist = audioTracks.length > 0
    && player.playlist.length > 0
    && player.playlist[0]?.id === audioTracks[0]?.id
    && player.playlist.length === audioTracks.length;

  const handlePlayAll = () => {
    if (audioTracks.length === 0) return;
    if (isPlayingThisPlaylist && player.isPlaying) {
      player.pause();
    } else if (isPlayingThisPlaylist) {
      player.resume();
    } else {
      player.playPlaylist(audioTracks, 0);
    }
  };

  const handlePlayFromIndex = (index: number) => {
    if (audioTracks.length === 0) return;
    player.playPlaylist(audioTracks, index);
  };

  return (
    <main className="">
      {/* Header */}
      <div className="flex items-center gap-4 px-4 mt-4 mb-4">
        <button onClick={goBack} className="p-2 -ml-2 rounded-full hover:bg-secondary transition-colors">
          <ArrowLeft className="size-5" />
        </button>
        <h1 className="text-xl font-bold truncate">
          {isAlbum ? <FormattedMessage id="musicDetail.albumDetails" defaultMessage="Album Details" /> : <FormattedMessage id="musicDetail.playlistDetails" defaultMessage="Playlist Details" />}
        </h1>
      </div>

      {/* Hero */}
      <div className="px-4 flex gap-5 items-start">
        <div className="relative shrink-0 w-32 sm:w-40 aspect-square rounded-2xl overflow-hidden bg-muted shadow-lg">
          {coverArt ? (
            <DecryptedImage
              url={coverArt.url}
              encryption={coverArt.encryption}
              alt={parsed?.title ?? ''}
              className="w-full h-full object-cover"
              onError={() => setImgError(true)}
              decoding="async"
              noticeFill
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-primary/10">
              <FallbackIcon className="size-12 text-primary/30" />
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-2 pt-1">
          <div className="flex items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-bold leading-tight">{parsed?.title ?? <FormattedMessage id="musicDetail.untitled" defaultMessage="Untitled" />}</h2>
          </div>

          {isAlbum && (
            <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primary w-fit">
              <Disc3 className="size-3" /><FormattedMessage id="musicDetail.album" defaultMessage="Album" />
            </span>
          )}

          <Link to={profileUrl} className="flex items-center gap-2 group">
            <Avatar shape={avatarShape} className="size-6">
              <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
              <AvatarFallback className="bg-primary/20 text-primary text-[10px]"><AvatarInitial name={displayName} id={event.pubkey} /></AvatarFallback>
            </Avatar>
            <span className="text-sm text-muted-foreground group-hover:text-foreground transition-colors">{displayName}</span>
          </Link>

          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            {trackCount > 0 && (
              <span className="flex items-center gap-1">
                <ListMusic className="size-3" />
                <FormattedMessage
                  id="musicDetail.trackCount"
                  defaultMessage="{count, plural, one {# track} other {# tracks}}"
                  values={{ count: trackCount }}
                />
              </span>
            )}
            {parsed?.released && (
              <span className="flex items-center gap-1">
                <Calendar className="size-3" />{parsed.released}
              </span>
            )}
            {parsed?.label && (
              <span className="flex items-center gap-1">
                <Tag className="size-3" />{parsed.label}
              </span>
            )}
          </div>

          {/* Play All button */}
          {audioTracks.length > 0 && (
            <button
              onClick={handlePlayAll}
              className={cn(
                'flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors mt-1',
                isPlayingThisPlaylist && player.isPlaying
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-primary/15 text-primary hover:bg-primary/25',
              )}
            >
              {isPlayingThisPlaylist && player.isPlaying
                ? <><Pause className="size-4" fill="currentColor" /><FormattedMessage id="musicDetail.pause" defaultMessage="Pause" /></>
                : <><Play className="size-4 ml-0.5" fill="currentColor" /><FormattedMessage id="musicDetail.playAll" defaultMessage="Play All" /></>}
            </button>
          )}
        </div>
      </div>

      {parsed?.description && (
        <PlaylistDescription text={parsed.description} />
      )}

      <div className="px-4 mt-3 text-xs text-muted-foreground">
        {formatFullDate(event.created_at, intl)}
      </div>

      {/* Track list */}
      {(trackCount > 0) && (
        <div className="mt-6">
          <div className="px-4 mb-2">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide"><FormattedMessage id="musicDetail.tracks" defaultMessage="Tracks" /></h3>
          </div>

          {tracksLoading ? (
            <div>
              {Array.from({ length: Math.min(trackCount, 8) }).map((_, i) => (
                <MusicTrackRowSkeleton key={i} />
              ))}
            </div>
          ) : trackEvents && trackEvents.length > 0 ? (
            <div>
              {trackEvents.map((trackEvent, index) => (
                <PlaylistTrackRow
                  key={trackEvent.id}
                  event={trackEvent}
                  index={index}
                  onPlayFromIndex={handlePlayFromIndex}
                />
              ))}
            </div>
          ) : (
            <p className="px-4 py-6 text-sm text-muted-foreground text-center">
              <FormattedMessage id="musicDetail.noTracks" defaultMessage="No tracks could be loaded." />
            </p>
          )}
        </div>
      )}
    </main>
  );
}

/**
 * Track row within a playlist context. Clicking play starts the full playlist
 * from this track's index rather than playing just the single track.
 */
function PlaylistTrackRow({
  event,
  index,
  onPlayFromIndex,
}: {
  event: NostrEvent;
  index: number;
  onPlayFromIndex: (index: number) => void;
}) {
  const intl = useIntl();
  const player = useAudioPlayer();
  const parsed = useMemo(() => parseMusicTrack(event), [event]);
  const [imgError, setImgError] = useState(false);
  const loadState = useTrackLoadState(event.id);

  const naddrPath = useMemo(() => {
    const d = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
    return '/' + nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: d });
  }, [event]);

  if (!parsed) return null;

  const isNowPlaying = player.currentTrack?.id === event.id;
  const dur = parsed.duration ? formatTime(parsed.duration) : undefined;

  const handlePlay = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isNowPlaying && player.isPlaying) {
      player.pause();
    } else if (isNowPlaying) {
      player.resume();
    } else {
      onPlayFromIndex(index);
    }
  };

  return (
    <Link
      to={naddrPath}
      className={cn(
        'flex items-center gap-3 px-4 py-2.5 transition-colors cursor-pointer group',
        isNowPlaying ? 'bg-primary/5' : 'hover:bg-secondary/30',
      )}
    >
      {/* Index / Play button */}
      <button
        onClick={handlePlay}
        disabled={loadState.status === 'decrypting'}
        className="size-8 flex items-center justify-center shrink-0 disabled:cursor-progress"
        aria-label={isNowPlaying && player.isPlaying ? intl.formatMessage({ id: 'musicDetail.pause', defaultMessage: 'Pause' }) : intl.formatMessage({ id: 'musicDetail.play', defaultMessage: 'Play' })}
      >
        {loadState.status === 'decrypting' ? (
          <Loader2 className="size-4 text-primary animate-spin" />
        ) : isNowPlaying && player.isPlaying ? (
          <Pause className="size-4 text-primary" fill="currentColor" />
        ) : (
          <>
            <span className="text-sm text-muted-foreground group-hover:hidden tabular-nums">
              {index + 1}
            </span>
            <Play className="size-4 text-muted-foreground hidden group-hover:block" fill="currentColor" />
          </>
        )}
      </button>

      {/* Artwork */}
      <div className="relative size-12 rounded-lg overflow-hidden shrink-0 bg-muted">
        {parsed.artwork && !imgError ? (
          <DecryptedImage
            url={parsed.artwork}
            encryption={parsed.artworkEncryption}
            alt={parsed.title}
            className="size-full object-cover"
            loading="lazy"
            onError={() => setImgError(true)}
            decoding="async"
            noticeFill
          />
        ) : (
          <div className="size-full flex items-center justify-center bg-primary/10">
            <Music className="size-5 text-primary/30" />
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <p className={cn(
          'text-sm font-medium truncate',
          isNowPlaying && 'text-primary',
        )}>
          {parsed.title}
        </p>
        {loadState.status === 'ready'
          ? <p className="text-xs text-muted-foreground truncate">{parsed.artist}</p>
          : <TrackLoadNotice trackId={event.id} />}
      </div>

      {/* Duration */}
      {dur && (
        <span className="text-xs text-muted-foreground tabular-nums shrink-0">{dur}</span>
      )}
    </Link>
  );
}
