import { profileName } from '@/lib/getDisplayName';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import * as nip19 from '@/lib/nip19';
import type { NostrEvent } from '@nostrify/nostrify';
import { FileText, Clock } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { EmojifiedText } from '@/components/CustomEmoji';
import { ProfileHoverCard } from '@/components/ProfileHoverCard';
import { ExternalSourceLink } from '@/components/ExternalSourceLink';
import { ImetaImage } from '@/components/ImetaImage';
import { useAuthor } from '@/hooks/useAuthor';
import { useOpenPost } from '@/hooks/useOpenPost';
import { useProfileUrl } from '@/hooks/useProfileUrl';
import { formatReadingTime } from '@/lib/articleHelpers';
import { getAvatarShape } from '@/lib/avatarShape';
import { parseImetaMap, type ImetaEntry } from '@/lib/imeta';
import { sanitizeUrl } from '@/lib/sanitizeUrl';
import { cn } from '@/lib/utils';

/** Extract title / summary / cover image from a long-form article event. */
function extractArticleMeta(event: NostrEvent): {
  title?: string;
  summary?: string;
  image?: string;
  imageImeta?: ImetaEntry;
} {
  const getTag = (name: string) => event.tags.find(([n]) => n === name)?.[1];
  const rawImage = getTag('image');
  return {
    title: getTag('title'),
    summary: getTag('summary'),
    image: sanitizeUrl(rawImage),
    imageImeta: rawImage ? parseImetaMap(event.tags).get(rawImage) : undefined,
  };
}

interface EmbeddedArticleCardProps {
  event: NostrEvent;
  className?: string;
  /** When true, the author ProfileHoverCard is disabled (avoids nesting). */
  disableHoverCards?: boolean;
  /** When true, the author byline at the bottom is hidden. Used when the card
   *  is shown inside a context that already displays the author (e.g. a feed
   *  NoteCard with its own author header). */
  hideAuthor?: boolean;
  /** Original URL the article was linked from. When it points to a non-Ditto
   *  host, the card shows the source's favicon + hostname as an open link. */
  sourceUrl?: string;
}

/**
 * Long-form article (NIP-23) preview card. Laid out like a rich link preview:
 * a cover image on top, the title + summary below, and a small author byline
 * at the bottom. Used for both naddr embeds and nevent quotes of kind 30023.
 */
export function EmbeddedArticleCard({ event, className, disableHoverCards, hideAuthor, sourceUrl }: EmbeddedArticleCardProps) {
  const intl = useIntl();
  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const profileUrl = useProfileUrl(event.pubkey, metadata);
  const avatarShape = getAvatarShape(metadata);

  const { title, summary, image, imageImeta } = useMemo(() => extractArticleMeta(event), [event]);
  const readingTime = useMemo(() => formatReadingTime(event.content, intl), [event, intl]);

  const naddrId = useMemo(() => {
    const dTag = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
    return nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: dTag });
  }, [event]);
  const { onClick: openCard, onAuxClick: auxOpenCard } = useOpenPost(`/${naddrId}`, event);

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
        openCard(e);
      }}
      onAuxClick={(e) => {
        e.stopPropagation();
        auxOpenCard(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          openCard(e);
        }
      }}
    >
      {/* Cover image */}
      {image && (
        <div className="w-full overflow-hidden bg-muted">
          <ImetaImage
            src={image}
            imeta={imageImeta}
            alt=""
            className="w-full h-[180px] object-cover"
          />
        </div>
      )}

      <div className="px-3.5 py-2.5 space-y-1">
        {/* Title */}
        {title && (
          <p className="text-base font-semibold leading-snug line-clamp-2">
            {title}
          </p>
        )}

        {/* Summary */}
        {summary && (
          <p className="text-sm text-muted-foreground leading-relaxed line-clamp-2">
            {summary}
          </p>
        )}

        {/* Footer: author byline + article label + reading time */}
        <div className="flex items-center gap-1.5 pt-0.5 text-xs text-muted-foreground">
          {/* Author byline */}
          {!hideAuthor && (
            <>
              <MaybeProfileHoverCard pubkey={event.pubkey} disabled={disableHoverCards}>
                <Link
                  to={profileUrl}
                  className="flex items-center gap-1.5 min-w-0 w-fit hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Avatar shape={avatarShape} className="size-5 shrink-0">
                    <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
                    <AvatarFallback className="bg-primary/20 text-primary text-[10px]">
                      <AvatarInitial name={displayName} id={event.pubkey} />
                    </AvatarFallback>
                  </Avatar>
                  <span className="font-medium text-muted-foreground truncate">
                    {author.data?.event ? (
                      <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
                    ) : displayName}
                  </span>
                </Link>
              </MaybeProfileHoverCard>
              <span aria-hidden="true">·</span>
            </>
          )}

          <FileText className="size-3.5 shrink-0" />
          <span><FormattedMessage id="embeddedArticle.label" defaultMessage="Article" /></span>
          {readingTime && (
            <>
              <span aria-hidden="true">·</span>
              <Clock className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{readingTime}</span>
            </>
          )}

          <ExternalSourceLink url={sourceUrl} className="ml-auto" />
        </div>
      </div>
    </div>
  );
}

/** Conditionally wraps children in a ProfileHoverCard. */
function MaybeProfileHoverCard({ pubkey, disabled, children }: { pubkey: string; disabled?: boolean; children: React.ReactNode }) {
  if (disabled) {
    return <>{children}</>;
  }
  return (
    <ProfileHoverCard pubkey={pubkey} asChild>
      {children}
    </ProfileHoverCard>
  );
}
