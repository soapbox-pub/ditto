/**
 * Compact preview card for PressStr-style publications
 * (magazine kind 34609, magazine issue 39731, ebook 33953).
 *
 * Laid out like a book/magazine listing: a portrait cover on the left, title +
 * meta on the right. Clicking navigates to the publication's naddr detail page.
 * Used for both feed NoteCards and naddr / nevent quote embeds.
 */

import { profileName } from '@/lib/getDisplayName';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { NostrEvent } from '@nostrify/nostrify';
import { BookOpen, Newspaper, FileText } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { EmojifiedText } from '@/components/CustomEmoji';
import { ProfileHoverCard } from '@/components/ProfileHoverCard';
import { useAppContext } from '@/hooks/useAppContext';
import { useAuthor } from '@/hooks/useAuthor';
import { useOpenPost } from '@/hooks/useOpenPost';
import { useProfileUrl } from '@/hooks/useProfileUrl';
import { useStrangerMediaGate } from '@/hooks/useStrangerMediaGate';
import { getAvatarShape } from '@/lib/avatarShape';
import { isBlockedEvent } from '@/lib/blockedTerms';
import { getContentWarning } from '@/lib/contentWarning';
import { useMediaRevealed } from '@/lib/revealedMedia';
import { cn } from '@/lib/utils';
import {
  parsePublication,
  publicationNaddr,
  formatFileSize,
  MAGAZINE_KIND,
  MAGAZINE_ISSUE_KIND,
} from '@/lib/publications';

interface EmbeddedPublicationCardProps {
  event: NostrEvent;
  className?: string;
  /** When true, the author ProfileHoverCard is disabled (avoids nesting). */
  disableHoverCards?: boolean;
  /** When true, hides the author byline (context already shows the author). */
  hideAuthor?: boolean;
  /** When true, the caller already applied the content-warning guard to this event. */
  guarded?: boolean;
}

export function EmbeddedPublicationCard({
  event,
  className,
  disableHoverCards,
  hideAuthor,
  guarded,
}: EmbeddedPublicationCardProps) {
  const intl = useIntl();
  const { config } = useAppContext();
  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const profileUrl = useProfileUrl(event.pubkey, metadata);
  const avatarShape = getAvatarShape(metadata);

  const pub = useMemo(() => parsePublication(event), [event]);
  const naddrId = useMemo(() => publicationNaddr(event), [event]);

  const isMagazine = event.kind === MAGAZINE_KIND;
  const isIssue = event.kind === MAGAZINE_ISSUE_KIND;
  const kindLabel = isMagazine
    ? intl.formatMessage({ id: 'publicationCard.magazine', defaultMessage: 'Magazine' })
    : isIssue
      ? intl.formatMessage({ id: 'publicationCard.magazineIssue', defaultMessage: 'Magazine Issue' })
      : intl.formatMessage({ id: 'publicationCard.ebook', defaultMessage: 'Ebook' });
  const KindIcon = isMagazine || isIssue ? Newspaper : BookOpen;

  const { onClick: openCard, onAuxClick: auxOpenCard } = useOpenPost(`/${naddrId}`, event);
  // "Hide media from people I don't follow" — quotes may sit outside any
  // MediaGateProvider, so check directly. A reveal anywhere for this event
  // (e.g. on its own page) carries over.
  const strangerGated = useStrangerMediaGate(event.pubkey);
  const mediaRevealed = useMediaRevealed(event.id);
  const hideCover = strangerGated && !mediaRevealed;

  // Quote embeds bypass the content-warning guard, so apply the policy here:
  // drop the card on "hide", and on "blur" keep the cover art and summary off
  // screen (the image is never fetched) until the publication is opened.
  const cwReason = guarded ? undefined : getContentWarning(event);
  const warned = cwReason !== undefined && config.contentWarningPolicy !== 'show';
  if (author.data?.blocked || isBlockedEvent(event) || (cwReason !== undefined && config.contentWarningPolicy === 'hide')) {
    return null;
  }

  return (
    <div
      className={cn(
        'group flex gap-3 rounded-2xl border border-border-subtle p-3',
        'cursor-pointer transition-colors hover:bg-secondary/40',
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
      {/* Cover */}
      <div className="shrink-0">
        {pub.image && !warned && !hideCover ? (
          <img
            src={pub.image}
            alt=""
            loading="lazy"
            decoding="async"
            className={cn(
              'rounded-lg border border-border-subtle object-cover',
              isMagazine ? 'size-16' : 'h-24 w-16 aspect-[2/3]',
            )}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
        ) : (
          <div
            className={cn(
              'flex items-center justify-center rounded-lg border border-border-subtle bg-muted',
              isMagazine ? 'size-16' : 'h-24 w-16',
            )}
          >
            <KindIcon className="size-7 text-muted-foreground" />
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <KindIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{kindLabel}</span>
          {isIssue && pub.issue && <span className="text-primary"><FormattedMessage id="publicationCard.issue" defaultMessage="· Issue {issue}" values={{ issue: pub.issue }} /></span>}
        </div>

        <p className="mt-0.5 line-clamp-2 text-base font-semibold leading-snug">{pub.title}</p>

        {pub.authors.length > 0 && (
          <p className="line-clamp-1 text-sm text-muted-foreground"><FormattedMessage id="publicationCard.byAuthors" defaultMessage="by {authors}" values={{ authors: intl.formatList(pub.authors) }} /></p>
        )}

        {warned ? (
          <p className="mt-0.5 line-clamp-2 text-sm italic text-muted-foreground">
            {cwReason
              ? <FormattedMessage id="embeddedNote.contentWarningReason" defaultMessage="Content warning “{reason}”" values={{ reason: cwReason }} />
              : <FormattedMessage id="publicationCard.contentWarning" defaultMessage="Content warning" />}
          </p>
        ) : pub.summary && (
          <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{pub.summary}</p>
        )}

        <div className="mt-auto flex items-center gap-1.5 pt-1.5 text-xs text-muted-foreground">
          {!hideAuthor && (
            <>
              <MaybeProfileHoverCard pubkey={event.pubkey} disabled={disableHoverCards}>
                <Link
                  to={profileUrl}
                  className="flex w-fit min-w-0 items-center gap-1.5 hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Avatar shape={avatarShape} className="size-5 shrink-0">
                    <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
                    <AvatarFallback className="bg-primary/20 text-[10px] text-primary">
                      <AvatarInitial name={displayName} id={event.pubkey} />
                    </AvatarFallback>
                  </Avatar>
                  <span className="truncate font-medium text-muted-foreground">
                    {author.data?.event ? (
                      <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
                    ) : (
                      displayName
                    )}
                  </span>
                </Link>
              </MaybeProfileHoverCard>
              {!isMagazine && <span aria-hidden="true">·</span>}
            </>
          )}
          {!isMagazine && (
            <>
              <FileText className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{pub.format}</span>
              {typeof pub.size === 'number' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatFileSize(pub.size)}</span>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Conditionally wraps children in a ProfileHoverCard. */
function MaybeProfileHoverCard({
  pubkey,
  disabled,
  children,
}: {
  pubkey: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  if (disabled) {
    return <>{children}</>;
  }
  return (
    <ProfileHoverCard pubkey={pubkey} asChild>
      {children}
    </ProfileHoverCard>
  );
}
