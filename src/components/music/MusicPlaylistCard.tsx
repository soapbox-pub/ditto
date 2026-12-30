import { useMemo, useState } from 'react';
import { Disc3, ListMusic } from 'lucide-react';
import { Link } from 'react-router-dom';
import { FormattedMessage } from 'react-intl';
import * as nip19 from '@/lib/nip19';
import type { NostrEvent } from '@nostrify/nostrify';
import { parseMusicPlaylist } from '@/lib/musicHelpers';
import { usePlaylistCoverArt } from '@/hooks/usePlaylistCoverArt';
import { Skeleton } from '@/components/ui/skeleton';

interface MusicPlaylistCardProps {
  /** The music playlist event. */
  event: NostrEvent;
}

/**
 * Playlist card for horizontal scroll sections and the Playlists tab grid.
 *
 * Layout: [square artwork] + [title] + [track count]
 *
 * **States**:
 * - Default: Artwork with title and track count below
 * - No artwork: Gradient fallback with ListMusic icon
 */
export function MusicPlaylistCard({ event }: MusicPlaylistCardProps) {
  const parsed = useMemo(() => parseMusicPlaylist(event), [event]);

  const naddrPath = useMemo(() => {
    const d = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
    return '/' + nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: d });
  }, [event]);

  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set());

  // Fall back to first track's artwork when playlist has none or it failed to load
  const playlistArt = parsed?.artwork && !failedUrls.has(parsed.artwork) ? parsed.artwork : undefined;
  const coverArt = usePlaylistCoverArt(playlistArt, parsed?.trackRefs ?? []);
  const displayArt = coverArt && !failedUrls.has(coverArt) ? coverArt : undefined;

  if (!parsed) return null;

  const trackCount = parsed.trackRefs.length;

  return (
    <Link to={naddrPath} className="w-[160px] shrink-0 cursor-pointer group">
      {/* Artwork */}
      <div className="w-full aspect-square rounded-xl overflow-hidden">
        {displayArt ? (
          <img
            src={displayArt}
            alt={parsed.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            onError={() => setFailedUrls((prev) => new Set(prev).add(displayArt))}
            decoding="async"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-primary/15 via-primary/5 to-transparent flex items-center justify-center">
            <ListMusic className="size-10 text-primary/20" />
          </div>
        )}
      </div>

      {/* Info */}
      <p className="text-sm font-medium truncate mt-2 group-hover:text-primary transition-colors">
        {parsed.title}
      </p>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {parsed.isAlbum && (
          <span className="inline-flex items-center gap-0.5 font-medium text-primary/70">
            <Disc3 className="size-3" />
            <FormattedMessage id="musicPlaylist.album" defaultMessage="Album" />
          </span>
        )}
        {parsed.isAlbum && trackCount > 0 && <span>·</span>}
        {trackCount > 0 && (
          <span>
            <FormattedMessage
              id="musicPlaylist.trackCount"
              defaultMessage="{count, plural, one {# track} other {# tracks}}"
              values={{ count: trackCount }}
            />
          </span>
        )}
      </div>
    </Link>
  );
}

/** Loading skeleton matching MusicPlaylistCard dimensions. */
export function MusicPlaylistCardSkeleton() {
  return (
    <div className="w-[160px] shrink-0">
      <Skeleton className="w-full aspect-square rounded-xl" />
      <Skeleton className="h-4 w-3/4 mt-2" />
      <Skeleton className="h-3 w-12 mt-1" />
    </div>
  );
}
