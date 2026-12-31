import { profileName } from '@/lib/getDisplayName';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { FormattedMessage, useIntl } from 'react-intl';
import { Play, Pause, Music, Clock, Loader2 } from 'lucide-react';
import * as nip19 from '@/lib/nip19';
import type { NostrEvent } from '@nostrify/nostrify';

import { useNostr } from '@nostrify/react';
import { useQuery } from '@tanstack/react-query';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { EmojifiedText } from '@/components/CustomEmoji';
import { useAudioPlayer } from '@/contexts/audioPlayerContextDef';
import { DecryptedImage } from '@/components/DecryptedImage';
import { TrackLoadNotice } from '@/components/AudioTrackStatus';
import { useTrackLoadState } from '@/hooks/useTrackLoadState';
import { useAuthor } from '@/hooks/useAuthor';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useFollowList } from '@/hooks/useFollowActions';
import { useCuratedAuthors } from '@/hooks/useCuratedAuthors';
import { isHiddenFromPublicFeeds } from '@/lib/nsfw';
import { parseMusicTrack, toAudioTrack } from '@/lib/musicHelpers';
import { getAvatarShape } from '@/lib/avatarShape';
import { timeAgo } from '@/lib/timeAgo';
import { formatTime } from '@/lib/formatTime';
import { cn } from '@/lib/utils';

/** Rich music widget showing the latest track with playback controls. */
export function MusicWidget() {
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const { data: followData } = useFollowList();
  const { data: curatorFollows } = useCuratedAuthors();

  const followPubkeys = followData?.pubkeys;
  const authors = user && followPubkeys?.length ? followPubkeys : curatorFollows;
  const authorsKey = user ? 'follows' : 'curator';

  const { data: event, isLoading } = useQuery<NostrEvent | null>({
    queryKey: ['widget-music', authorsKey],
    queryFn: async () => {
      // No curators: nobody to show, and an empty `authors` would match everyone.
      if (authors?.length === 0) return null;
      const events = await nostr.query([{ kinds: [36787], limit: 1, ...(authors ? { authors } : {}) }]);
      // Without an authors filter this is a public feed.
      return (authors ? events[0] : events.find((e) => !isHiddenFromPublicFeeds(e))) ?? null;
    },
    staleTime: 5 * 60_000,
    enabled: user ? followPubkeys !== undefined : curatorFollows !== undefined,
  });

  if (isLoading) {
    return (
      <div className="space-y-2 py-1">
        <Skeleton className="w-full aspect-square rounded-lg" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-3 w-1/2" />
        <div className="flex items-center gap-2">
          <Skeleton className="size-5 rounded-full" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>
    );
  }

  if (!event) {
    return <p className="text-sm text-muted-foreground px-2 py-1"><FormattedMessage id="widgets.music.empty" defaultMessage={"No music yet."} /></p>;
  }

  return <MusicCard event={event} />;
}

function MusicCard({ event }: { event: NostrEvent }) {
  const intl = useIntl();
  const player = useAudioPlayer();
  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: "Anonymous" });

  const parsed = useMemo(() => parseMusicTrack(event), [event]);
  const loadState = useTrackLoadState(event.id);
  const encodedId = useMemo(() => {
    const d = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
    return nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: d });
  }, [event]);

  if (!parsed) return null;

  const isNowPlaying = player.currentTrack?.id === event.id;
  const decrypting = loadState.status === 'decrypting';
  const dur = parsed.duration ? formatTime(parsed.duration) : undefined;

  const handlePlay = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isNowPlaying && player.isPlaying) {
      player.pause();
    } else if (isNowPlaying) {
      player.resume();
    } else {
      const track = toAudioTrack(event, parsed);
      track.artwork ??= metadata?.picture;
      player.playTrack(track);
    }
  };

  return (
    <div className="space-y-2">
      {/* Artwork with play overlay */}
      <div
        className={cn(
          'relative rounded-lg border border-border-subtle overflow-hidden cursor-pointer',
          isNowPlaying && 'ring-2 ring-primary',
        )}
        onClick={handlePlay}
      >
        {parsed.artwork ? (
          <DecryptedImage
            url={parsed.artwork}
            encryption={parsed.artworkEncryption}
            alt={parsed.title}
            className="w-full aspect-square object-cover"
            loading="lazy"
            decoding="async"
            noticeClassName="aspect-square"
          />
        ) : (
          <div className="w-full aspect-square bg-secondary flex items-center justify-center">
            <Music className="size-12 text-muted-foreground/40" />
          </div>
        )}
        <div className="absolute inset-0 flex items-center justify-center bg-black/0 hover:bg-black/15 transition-colors">
          <div
            className={cn(
              'size-12 rounded-full flex items-center justify-center transition-colors',
              (isNowPlaying && player.isPlaying) || decrypting
                ? 'bg-primary text-primary-foreground'
                : 'bg-primary/15 text-primary hover:bg-primary/25 backdrop-blur-sm',
            )}
          >
            {decrypting
              ? <Loader2 className="size-5 animate-spin" />
              : isNowPlaying && player.isPlaying
                ? <Pause className="size-5" fill="currentColor" />
                : <Play className="size-5 ml-0.5" fill="currentColor" />}
          </div>
        </div>
      </div>

      {/* Track info */}
      <Link to={`/${encodedId}`} className="block px-2 space-y-1 group">
        <p className="text-sm font-semibold leading-snug truncate group-hover:text-primary transition-colors">
          {parsed.title}
        </p>
        {parsed.artist && (
          <p className="text-xs text-muted-foreground truncate">{parsed.artist}</p>
        )}
        <TrackLoadNotice trackId={event.id} />
        {dur && (
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="size-3 shrink-0" />
            <span>{dur}</span>
          </div>
        )}

        {/* Author row */}
        <div className="flex items-center gap-1.5 pt-0.5">
          <Avatar shape={avatarShape} className="size-4">
            <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
            <AvatarFallback className="bg-primary/20 text-primary text-[8px]">
              <AvatarInitial name={displayName} id={event.pubkey} />
            </AvatarFallback>
          </Avatar>
          <span className="text-xs font-semibold truncate">
            {author.data?.event ? (
              <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
            ) : displayName}
          </span>
          <span className="text-xs text-muted-foreground shrink-0">&middot; {timeAgo(event.created_at, intl)}</span>
        </div>
      </Link>
    </div>
  );
}
