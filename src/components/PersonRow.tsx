import type { ReactNode } from 'react';
import type { NostrEvent, NostrMetadata } from '@nostrify/nostrify';
import { UserRoundCheck } from 'lucide-react';
import { useIntl } from 'react-intl';
import { Link } from 'react-router-dom';

import { AvatarInitial } from '@/components/AvatarInitial';
import { EmojifiedText } from '@/components/CustomEmoji';
import { VerifiedNip05Text } from '@/components/Nip05Badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuthor } from '@/hooks/useAuthor';
import { getAvatarShape } from '@/lib/avatarShape';
import { profileName } from '@/lib/getDisplayName';
import * as nip19 from '@/lib/nip19';
import { parseProfileImeta } from '@/lib/profileImeta';
import { cn } from '@/lib/utils';

interface PersonRowViewProps {
  /** The path of their profile. */
  to: string;
  onClick?: () => void;
  isLoading?: boolean;
  /** Their picture, in the size that the class name says. */
  avatar: (className: string) => ReactNode;
  /** Whether to mark them as someone whom the reader follows. */
  isFollowed?: boolean;
  name: ReactNode;
  /** What tells them from others of that name. */
  handle?: ReactNode;
  about?: ReactNode;
  /** At the end of the row, such as a button to follow them. */
  action?: ReactNode;
  /** Smaller, for dialogs. */
  compact?: boolean;
}

/** A person in a list, of either protocol. */
export function PersonRowView({ to, onClick, isLoading, avatar, isFollowed, name, handle, about, action, compact }: PersonRowViewProps) {
  const intl = useIntl();
  const size = compact ? 'size-10' : 'size-11';
  return (
    <Link
      to={to}
      onClick={onClick}
      className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/40 transition-colors focus-visible:outline-none focus-visible:bg-secondary/60"
    >
      {isLoading ? <PersonRowSkeleton compact={compact} /> : (
        <>
          <div className="relative shrink-0">
            {avatar(size)}
            {isFollowed && (
              <span
                className="absolute -bottom-0.5 -right-0.5 size-[18px] rounded-full bg-primary flex items-center justify-center ring-2 ring-background"
                title={intl.formatMessage({ id: 'search.following', defaultMessage: 'Following' })}
              >
                <UserRoundCheck className="size-2.5 text-primary-foreground" strokeWidth={3} />
              </span>
            )}
          </div>
          <div className={cn('flex-1 min-w-0', compact ? 'text-xs' : 'text-sm')}>
            <div className={cn('flex items-center gap-1.5 font-bold', compact ? 'text-sm' : 'text-[15px]')}>{name}</div>
            {handle && <div className="text-muted-foreground truncate">{handle}</div>}
            {about && <div className={cn('text-muted-foreground mt-0.5 break-words', compact ? 'line-clamp-1' : 'line-clamp-2')}>{about}</div>}
          </div>
          {action}
        </>
      )}
    </Link>
  );
}

/** What stands for a {@link PersonRowView}'s content until it's there. */
export function PersonRowSkeleton({ compact }: { compact?: boolean }) {
  return (
    <>
      <Skeleton className={cn('rounded-full shrink-0', compact ? 'size-10' : 'size-11')} />
      <div className="flex-1 min-w-0 space-y-1.5">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3 w-36" />
      </div>
    </>
  );
}

interface PersonRowProps extends Pick<PersonRowViewProps, 'onClick' | 'compact' | 'isFollowed'> {
  pubkey: string;
  /** Their profile, if it's known already. */
  profile?: { metadata: NostrMetadata; event?: Pick<NostrEvent, 'tags'> };
}

/** Someone on Nostr in a list. */
export function PersonRow({ pubkey, profile, ...view }: PersonRowProps) {
  const intl = useIntl();
  const { data, isLoading } = useAuthor(profile ? undefined : pubkey);
  const { metadata, event } = profile ?? data ?? {};
  const tags = event?.tags ?? [];
  const name = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });

  return (
    <PersonRowView
      {...view}
      to={`/${nip19.npubEncode(pubkey)}`}
      isLoading={isLoading && !profile}
      avatar={(className) => (
        <Avatar shape={getAvatarShape(metadata)} className={className}>
          <AvatarImage src={metadata?.picture} imeta={parseProfileImeta(tags, metadata)?.picture} alt={name} />
          <AvatarFallback className="bg-primary/20 text-primary text-sm">
            <AvatarInitial name={name} id={pubkey} />
          </AvatarFallback>
        </Avatar>
      )}
      name={(
        <>
          <span className="truncate"><EmojifiedText tags={tags}>{name}</EmojifiedText></span>
          {metadata?.bot && <span className="text-xs" title={intl.formatMessage({ id: 'profileHoverCard.botAccount', defaultMessage: 'Bot account' })}>🤖</span>}
        </>
      )}
      handle={metadata?.nip05 && <VerifiedNip05Text nip05={metadata.nip05} pubkey={pubkey} />}
      about={metadata?.about && <EmojifiedText tags={tags}>{metadata.about}</EmojifiedText>}
    />
  );
}
