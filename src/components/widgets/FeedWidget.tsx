/**
 * Generic compact feed widget that queries Nostr events by kind and renders
 * them as a compact list. Used for Photos, Music, Articles, Events, Books widgets.
 */

import { profileName } from '@/lib/getDisplayName';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useIntl } from 'react-intl';
import * as nip19 from '@/lib/nip19';
import type { NostrEvent } from '@nostrify/nostrify';

import { useNostr } from '@nostrify/react';
import { useQuery } from '@tanstack/react-query';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuthor } from '@/hooks/useAuthor';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useFollowList } from '@/hooks/useFollowActions';
import { useCuratedAuthors } from '@/hooks/useCuratedAuthors';
import { getAvatarShape } from '@/lib/avatarShape';
import { timeAgo } from '@/lib/timeAgo';
import { isHiddenFromPublicFeeds } from '@/lib/nsfw';

interface FeedWidgetProps {
  /** Event kind(s) to fetch. */
  kinds: number[];
  /** Link to the full feed page. */
  feedPath: string;
  /** Label for "View all" link. */
  feedLabel: string;
  /** Number of items to show. */
  limit?: number;
  /** Empty state message. */
  emptyMessage?: string;
}

/** Compact feed widget showing recent events for given kind(s). */
export function FeedWidget({ kinds, feedPath, feedLabel, limit = 5, emptyMessage }: FeedWidgetProps) {
  const intl = useIntl();
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const { data: followData } = useFollowList();
  const { data: curatorFollows } = useCuratedAuthors();
  const followPubkeys = followData?.pubkeys;

  const emptyText = emptyMessage ?? intl.formatMessage({ id: 'widgets.feed.empty', defaultMessage: "No content yet." });

  const kindsKey = kinds.join(',');

  // Scope to followed authors when logged in, curator's follow list otherwise.
  const authors = user && followPubkeys?.length ? followPubkeys : curatorFollows;
  const authorsKey = user ? 'follows' : 'curator';

  const { data: events, isLoading } = useQuery({
    queryKey: ['widget-feed', kindsKey, authorsKey, limit],
    queryFn: async () => {
      // No curators: nobody to show, and an empty `authors` would match everyone.
      if (authors?.length === 0) return [];
      const events = await nostr.query([{ kinds, limit, ...(authors ? { authors } : {}) }]);
      // Without an authors filter this is a public feed.
      return authors ? events : events.filter((event) => !isHiddenFromPublicFeeds(event));
    },
    staleTime: 5 * 60_000,
    // Don't run until the appropriate follow list is resolved
    enabled: user ? followPubkeys !== undefined : curatorFollows !== undefined,
  });

  const filtered = useMemo(() => (events ?? []).slice(0, limit), [events, limit]);

  if (isLoading) {
    return (
      <div className="space-y-3 px-2 py-1">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Skeleton className="size-5 rounded-full" />
              <Skeleton className="h-3 w-20" />
            </div>
            <Skeleton className="h-3.5 w-full" />
          </div>
        ))}
      </div>
    );
  }

  if (filtered.length === 0) {
    return <p className="text-sm text-muted-foreground px-2 py-1">{emptyText}</p>;
  }

  return (
    <div>
      {filtered.map((event) => (
        <CompactEventCard key={event.id} event={event} />
      ))}
      <div className="pt-1 px-2">
        <Link to={feedPath} className="text-xs text-primary hover:underline">{feedLabel}</Link>
      </div>
    </div>
  );
}

/** Minimal event card for sidebar widgets. */
function CompactEventCard({ event }: { event: NostrEvent }) {
  const intl = useIntl();
  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: "Anonymous" });
  const encodedId = useMemo(() => nip19.neventEncode({ id: event.id, author: event.pubkey }), [event]);

  // Try to get a title from tags (articles, events, etc.)
  const title = event.tags.find(([name]) => name === 'title')?.[1];

  // Build a snippet from content
  const snippet = useMemo(() => {
    if (title) return title;
    const clean = event.content.replace(/https?:\/\/\S+/g, '').trim();
    if (clean.length > 100) return clean.slice(0, 100) + '...';
    return clean || intl.formatMessage({ id: 'widgets.common.media', defaultMessage: "(media)" });
  }, [event.content, title, intl]);

  return (
    <Link
      to={`/${encodedId}`}
      className="block hover:bg-secondary/60 px-2 py-1.5 rounded-lg transition-colors"
    >
      <div className="flex items-center gap-1.5">
        <Avatar shape={avatarShape} className="size-4">
          <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
          <AvatarFallback className="bg-primary/20 text-primary text-[8px]">
            <AvatarInitial name={displayName} id={event.pubkey} />
          </AvatarFallback>
        </Avatar>
        <span className="text-xs font-semibold truncate">{displayName}</span>
        <span className="text-xs text-muted-foreground shrink-0">&middot; {timeAgo(event.created_at, intl)}</span>
      </div>
      <p className="text-[13px] text-muted-foreground leading-snug line-clamp-2">{snippet}</p>
    </Link>
  );
}
