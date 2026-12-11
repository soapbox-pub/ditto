import { useMemo, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { FormattedMessage } from 'react-intl';
import { Link } from 'react-router-dom';
import type { NostrEvent } from '@nostrify/nostrify';

import { EmbeddedCardShell } from '@/components/EmbeddedCardShell';
import { ChestIcon } from '@/components/icons/ChestIcon';
import { GatedImg, MediaGateProvider } from '@/components/MediaGate';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppContext } from '@/hooks/useAppContext';
import { useAddrEvent } from '@/hooks/useEvent';
import { isBlockedEvent } from '@/lib/blockedTerms';
import { getContentWarning } from '@/lib/contentWarning';
import { parseAddr } from '@/lib/parseAddr';
import { tryNaddrEncode, tryNeventEncode } from '@/lib/safeNip19';
import { sanitizeUrl } from '@/lib/sanitizeUrl';

interface EmbeddedFoundLogCardProps {
  event: NostrEvent;
  className?: string;
  /** When true, ProfileHoverCards inside the card are disabled (avoids nesting). */
  disableHoverCards?: boolean;
}

/** The first usable `image` tag on a found log or treasure. */
function firstImage(event: NostrEvent): string | undefined {
  for (const [name, value] of event.tags) {
    const url = name === 'image' ? sanitizeUrl(value) : undefined;
    if (url) return url;
  }
}

/**
 * A quoted found log (kind 7516): which treasure was found, with a photo, and
 * what the finder wrote. The treasure's name and (usually) the photo live on
 * the geocache listing the log points to, so that's fetched too.
 */
export function EmbeddedFoundLogCard({ event, className, disableHoverCards }: EmbeddedFoundLogCardProps) {
  const { config } = useAppContext();

  const addr = useMemo(() => parseAddr(event.tags.find(([n]) => n === 'a')?.[1]), [event]);
  const { data: fetched, isLoading } = useAddrEvent(addr);
  const treasure = fetched && !isBlockedEvent(fetched) ? fetched : undefined;

  const cwReason = getContentWarning(event);
  if (isBlockedEvent(event) || (cwReason !== undefined && config.contentWarningPolicy === 'hide')) {
    return null;
  }
  const warned = cwReason !== undefined && config.contentWarningPolicy !== 'show';

  const treasureName = treasure?.tags.find(([n]) => n === 'name')?.[1]?.trim();
  const treasureWarned = !!treasure && getContentWarning(treasure) !== undefined && config.contentWarningPolicy !== 'show';
  const treasureImage = treasure && !treasureWarned ? firstImage(treasure) : undefined;
  const treasureNaddr = addr && tryNaddrEncode(addr);
  const photo = warned ? undefined : firstImage(event);
  const verified = event.tags.some(([n, v]) => n === 'verification' && !!v);
  const text = event.content.trim();

  const summary = (
    <>
      {photo ? (
        <Thumbnail key={photo} src={photo} />
      ) : treasure && treasureImage ? (
        // The listing's photo belongs to whoever hid the treasure, not the finder.
        <MediaGateProvider pubkey={treasure.pubkey} eventId={treasure.id}>
          <Thumbnail key={treasureImage} src={treasureImage} />
        </MediaGateProvider>
      ) : (
        <Thumbnail />
      )}
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <ChestIcon className="size-3.5 shrink-0 text-primary" aria-hidden />
            <FormattedMessage id="foundLog.foundTreasure" defaultMessage="Found a treasure" />
          </span>
          {verified && (
            <span className="inline-flex items-center gap-1 text-green-700 dark:text-green-400">
              <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
              <FormattedMessage id="foundLog.verified" defaultMessage="Verified" />
            </span>
          )}
        </div>
        {treasureName ? (
          <p dir="auto" className="line-clamp-2 break-words text-sm font-semibold leading-snug">{treasureName}</p>
        ) : isLoading && addr ? (
          <Skeleton className="h-4 w-32" />
        ) : null}
      </div>
    </>
  );
  const summaryClass = 'inset-well flex items-center gap-3 p-2';

  return (
    <EmbeddedCardShell
      pubkey={event.pubkey}
      createdAt={event.created_at}
      navigateTo={tryNeventEncode({ id: event.id, author: event.pubkey, kind: event.kind }) ?? ''}
      className={className}
      disableHoverCards={disableHoverCards}
    >
      <div className="space-y-2 py-1">
        {warned ? (
          <p className="text-sm italic text-muted-foreground">
            {cwReason
              ? <FormattedMessage id="embeddedNote.contentWarningReason" defaultMessage="Content warning “{reason}”" values={{ reason: cwReason }} />
              : <FormattedMessage id="embeddedNote.contentWarning" defaultMessage="Content warning" />}
          </p>
        ) : text && (
          <p dir="auto" className="line-clamp-4 whitespace-pre-line break-words text-sm leading-relaxed">{text}</p>
        )}

        {treasure && treasureNaddr ? (
          <Link
            to={`/${treasureNaddr}`}
            className={`${summaryClass} transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
            onClick={(e) => e.stopPropagation()}
            onAuxClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {summary}
          </Link>
        ) : (
          <div className={summaryClass}>{summary}</div>
        )}
      </div>
    </EmbeddedCardShell>
  );
}

/** Square photo, or a chest when there's no photo or it won't load. */
function Thumbnail({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <ChestIcon className="size-6" aria-hidden />
      </span>
    );
  }

  return (
    <GatedImg
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      className="size-14 shrink-0 rounded-lg object-cover"
      onError={() => setFailed(true)}
    />
  );
}
