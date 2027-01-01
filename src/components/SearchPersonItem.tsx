import type { ReactNode } from 'react';
import { UserRoundCheck } from 'lucide-react';
import { useIntl } from 'react-intl';

import { AvatarInitial } from '@/components/AvatarInitial';
import { EmojifiedText } from '@/components/CustomEmoji';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useNip05Verify } from '@/hooks/useNip05Verify';
import type { SearchProfile } from '@/hooks/useSearchProfiles';
import { getAvatarShape } from '@/lib/avatarShape';
import { profileName } from '@/lib/getDisplayName';
import * as nip19 from '@/lib/nip19';
import { parseProfileImeta } from '@/lib/profileImeta';
import { getProfileUrl } from '@/lib/profileUrl';
import { cn } from '@/lib/utils';

interface SearchPersonItemViewProps {
  /** Their picture, in the size that the class name says. */
  avatar: (className: string) => ReactNode;
  name: ReactNode;
  isBot?: boolean;
  /** What tells them from others of that name. */
  identifier: string;
  /** Whether that's a key rather than a name. */
  isKey: boolean;
  isSelected: boolean;
  isFollowed: boolean;
  /** Whether it's in the sheet on phones, whose rows are larger. */
  inSheet?: boolean;
  onClick: () => void;
}

/** A person whom a search box suggests, on either protocol. */
export function SearchPersonItemView({ avatar, name, isBot, identifier, isKey, isSelected, isFollowed, inSheet, onClick }: SearchPersonItemViewProps) {
  const intl = useIntl();
  return (
    <button
      type="button"
      data-search-item
      role="option"
      aria-selected={isSelected}
      className={cn(
        'w-full flex items-center gap-3 text-left transition-colors cursor-pointer',
        inSheet ? 'px-4 py-3' : 'px-3 py-2.5',
        isSelected ? 'bg-accent text-accent-foreground' : 'hover:bg-secondary/60',
      )}
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()} // Prevent input blur
    >
      <div className="relative shrink-0">
        {avatar(inSheet ? 'size-9' : 'size-10')}
        {isFollowed && (
          <span
            className="absolute -bottom-0.5 -right-0.5 size-4 rounded-full bg-primary flex items-center justify-center ring-2 ring-popover"
            title={intl.formatMessage({ id: 'search.following', defaultMessage: 'Following' })}
          >
            <UserRoundCheck className="size-2.5 text-primary-foreground" strokeWidth={3} />
          </span>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-sm truncate">{name}</span>
          {isBot && (
            <span className="text-xs text-primary" title={intl.formatMessage({ id: 'profileHoverCard.botAccount', defaultMessage: 'Bot account' })}>🤖</span>
          )}
        </div>
        <div className={cn('text-xs text-muted-foreground truncate', isKey && 'font-mono text-[11px]')}>{identifier}</div>
      </div>
    </button>
  );
}

interface SearchPersonItemProps extends Pick<SearchPersonItemViewProps, 'isSelected' | 'isFollowed' | 'inSheet'> {
  profile: SearchProfile;
  onClick: (profile: SearchProfile, profileUrl: string) => void;
}

/** Someone on Nostr whom a search box suggests. */
export function SearchPersonItem({ profile, onClick, ...view }: SearchPersonItemProps) {
  const intl = useIntl();
  const { metadata, pubkey, event } = profile;
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const nip05 = metadata.nip05;
  const { data: nip05Verified } = useNip05Verify(nip05, pubkey);

  // Format nip05 for display — strip leading underscore prefix; only show when verified
  const nip05Display = nip05Verified && nip05 ? (nip05.startsWith('_@') ? nip05.slice(2) : nip05) : undefined;

  return (
    <SearchPersonItemView
      {...view}
      avatar={(className) => (
        <Avatar shape={getAvatarShape(metadata)} className={className}>
          <AvatarImage src={metadata.picture} imeta={parseProfileImeta(event.tags, metadata)?.picture} alt={displayName} />
          <AvatarFallback className="bg-primary/20 text-primary text-sm">
            <AvatarInitial name={displayName} id={pubkey} />
          </AvatarFallback>
        </Avatar>
      )}
      name={<EmojifiedText tags={event.tags}>{displayName}</EmojifiedText>}
      isBot={metadata.bot}
      identifier={nip05Display || nip19.npubEncode(pubkey)}
      isKey={!nip05Display}
      onClick={() => onClick(profile, getProfileUrl(pubkey, metadata, nip05Verified))}
    />
  );
}
