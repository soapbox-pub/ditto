import { profileName } from '@/lib/getDisplayName';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { FormattedMessage, useIntl } from 'react-intl';
import * as nip19 from '@/lib/nip19';
import type { NostrEvent } from '@nostrify/nostrify';

import { useNostr } from '@nostrify/react';
import { useQuery } from '@tanstack/react-query';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { EmojifiedText } from '@/components/CustomEmoji';
import { useAuthor } from '@/hooks/useAuthor';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useFollowList } from '@/hooks/useFollowActions';
import { useCuratedAuthors } from '@/hooks/useCuratedAuthors';
import { isHiddenFromPublicFeeds } from '@/lib/nsfw';
import { getAvatarShape } from '@/lib/avatarShape';
import { timeAgo } from '@/lib/timeAgo';
import { sanitizeUrl } from '@/lib/sanitizeUrl';
import { parseImetaEntries } from '@/lib/imeta';
import { DecryptedImage } from '@/components/DecryptedImage';
import { type FileEncryption } from '@/lib/encryptedFile';

/** Parse the first imeta image URL from a kind 20 photo event. Sanitizes the URL at the parse layer. */
function parseFirstPhoto(tags: string[][]): { url: string; alt?: string; encryption?: FileEncryption } | undefined {
  for (const entry of parseImetaEntries(tags)) {
    const url = sanitizeUrl(entry.url);
    if (url) return { url, alt: entry.alt, encryption: entry.encryption };
  }
  return undefined;
}

/** Rich photo widget showing the latest photo from follows. */
export function PhotoWidget() {
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const { data: followData } = useFollowList();
  const { data: curatorFollows } = useCuratedAuthors();

  const followPubkeys = followData?.pubkeys;
  const authors = user && followPubkeys?.length ? followPubkeys : curatorFollows;
  const authorsKey = user ? 'follows' : 'curator';

  const { data: event, isLoading } = useQuery<NostrEvent | null>({
    queryKey: ['widget-photo', authorsKey],
    queryFn: async () => {
      // No curators: nobody to show, and an empty `authors` would match everyone.
      if (authors?.length === 0) return null;
      const events = await nostr.query([{ kinds: [20], limit: 1, ...(authors ? { authors } : {}) }]);
      // Without an authors filter this is a public feed.
      return (authors ? events[0] : events.find((e) => !isHiddenFromPublicFeeds(e))) ?? null;
    },
    staleTime: 5 * 60_000,
    enabled: user ? followPubkeys !== undefined : curatorFollows !== undefined,
  });

  if (isLoading) {
    return (
      <div className="space-y-2 py-1">
        <Skeleton className="w-full aspect-[4/3] rounded-lg" />
        <div className="flex items-center gap-2">
          <Skeleton className="size-5 rounded-full" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>
    );
  }

  if (!event) {
    return <p className="text-sm text-muted-foreground px-2 py-1"><FormattedMessage id="widgets.photo.empty" defaultMessage={"No photos yet."} /></p>;
  }

  return <PhotoCard event={event} />;
}

function PhotoCard({ event }: { event: NostrEvent }) {
  const intl = useIntl();
  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: "Anonymous" });
  const encodedId = useMemo(() => nip19.neventEncode({ id: event.id, author: event.pubkey }), [event]);

  const photo = useMemo(() => parseFirstPhoto(event.tags), [event.tags]);
  const caption = event.content?.trim();

  if (!photo) return null;

  return (
    <Link to={`/${encodedId}`} className="block group">
      {/* Photo */}
      <div className="rounded-lg border border-border-subtle overflow-hidden">
        <DecryptedImage
          url={photo.url}
          encryption={photo.encryption}
          alt={photo.alt ?? caption ?? intl.formatMessage({ id: 'widgets.photo.alt', defaultMessage: "Photo" })}
          className="w-full object-cover max-h-[220px] group-hover:scale-[1.02] transition-transform duration-300"
          loading="lazy"
          decoding="async"
        />
      </div>

      {/* Author + caption */}
      <div className="mt-2 px-2 space-y-1">
        <div className="flex items-center gap-1.5">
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
        {caption && (
          <p className="text-[13px] text-muted-foreground leading-snug line-clamp-2">{caption}</p>
        )}
      </div>
    </Link>
  );
}
