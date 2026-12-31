import { profileName } from '@/lib/getDisplayName';
import { useMemo } from 'react';
import { Users, PartyPopper, UserCheck } from 'lucide-react';
import type { NostrEvent } from '@nostrify/nostrify';
import { useIntl } from 'react-intl';

import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { EmbeddedCardShell } from '@/components/EmbeddedCardShell';
import { useAuthor } from '@/hooks/useAuthor';
import { useAuthors } from '@/hooks/useAuthors';
import { encodeEventAddress } from '@/lib/encodeEvent';
import { formatPeopleListTitle, parsePeopleList, getDisplayPubkeys } from '@/lib/packUtils';
import { sanitizeUrl } from '@/lib/sanitizeUrl';
import { GatedImg } from '@/components/MediaGate';

/** Max avatars shown in the embedded preview stack. */
const EMBED_AVATAR_LIMIT = 6;

interface EmbeddedPeopleListCardProps {
  event: NostrEvent;
  className?: string;
  disableHoverCards?: boolean;
}

/**
 * Compact embedded card for people-list events — kind 3 (follow list),
 * 30000 (follow set), and 39089 (follow pack).
 *
 * The generic `EmbeddedNoteCard` / `EmbeddedNaddrCard` fallbacks render an
 * empty shell for these kinds because the meaningful data (the list of
 * pubkeys) lives in `p` tags, not in `content` or title tags. This card
 * shows the title, an avatar stack, and a member count — matching the
 * visual language of the full feed card `PeopleListContent`.
 */
export function EmbeddedPeopleListCard({ event, className, disableHoverCards }: EmbeddedPeopleListCardProps) {
  // For kind 3 follow lists we synthesize a title from the author's display name.
  const needsAuthorMeta = event.kind === 3;
  const author = useAuthor(needsAuthorMeta ? event.pubkey : '');
  const authorMetadata = needsAuthorMeta ? author.data?.metadata : undefined;

  const intl = useIntl();
  const parsed = useMemo(
    () => parsePeopleList(event, {
      authorMetadata,
      authorDisplayName: authorMetadata?.name || authorMetadata?.display_name,
    }),
    [event, authorMetadata],
  );
  const { description, image, pubkeys, variant } = parsed;
  const title = formatPeopleListTitle(intl, parsed);

  const nip19Id = useMemo(() => encodeEventAddress(event), [event]);

  const previewPubkeys = useMemo(
    () => getDisplayPubkeys(event, pubkeys).slice(0, EMBED_AVATAR_LIMIT),
    [event, pubkeys],
  );
  const { data: membersMap } = useAuthors(previewPubkeys);

  const safeImage = useMemo(() => sanitizeUrl(image), [image]);

  const TitleIcon = variant === 'follow-list' ? UserCheck : variant === 'follow-set' ? Users : PartyPopper;
  const memberLabel = intl.formatMessage({ id: 'teamSoapbox.memberCount', defaultMessage: '{count, plural, one {# member} other {# members}}' }, { count: pubkeys.length });

  return (
    <EmbeddedCardShell
      pubkey={event.pubkey}
      createdAt={event.created_at}
      navigateTo={nip19Id}
      className={className}
      disableHoverCards={disableHoverCards}
    >
      {/* Title with variant icon */}
      <div className="flex items-center gap-1.5 min-w-0">
        <TitleIcon className="size-3.5 text-primary shrink-0" />
        <p className="text-sm font-semibold leading-snug line-clamp-1">
          {title}
        </p>
      </div>

      {/* Description */}
      {description && (
        <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
          {description}
        </p>
      )}

      {/* Cover image — only for packs/sets that declare one */}
      {safeImage && (
        <div className="rounded-lg overflow-hidden">
          <GatedImg
            src={safeImage}
            alt={title}
            className="w-full max-h-[140px] object-cover"
            loading="lazy"
            onError={(e) => {
              (e.currentTarget.parentElement as HTMLElement).style.display = 'none';
            }}
            decoding="async"
          />
        </div>
      )}

      {/* Avatar stack + member count */}
      {pubkeys.length > 0 && (
        <div className="flex items-center gap-2">
          <div className="flex -space-x-1.5">
            {previewPubkeys.map((pk) => {
              const member = membersMap?.get(pk);
              const name = profileName(member?.metadata) || 'Anonymous';
              const shape = getAvatarShape(member?.metadata);
              return (
                <Avatar
                  key={pk}
                  shape={shape}
                  className="size-5 ring-1 ring-background"
                >
                  <AvatarImage src={member?.metadata?.picture} imeta={member?.imeta?.picture} alt={name} />
                  <AvatarFallback className="bg-primary/20 text-primary text-[9px]">
                    <AvatarInitial name={name} id={pk} />
                  </AvatarFallback>
                </Avatar>
              );
            })}
          </div>
          <span className="text-[11px] text-muted-foreground">
            {memberLabel}
          </span>
        </div>
      )}
    </EmbeddedCardShell>
  );
}
