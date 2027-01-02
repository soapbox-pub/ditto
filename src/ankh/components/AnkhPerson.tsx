// People on Ankh: their pictures and names, and following them.

import { useIntl } from 'react-intl';
import { Link } from 'react-router-dom';
import { useState, type MouseEvent, type ReactNode } from 'react';

import { FollowButton, FollowButtonView, ProfileFollowButtonView } from '@/components/FollowButton';
import { PersonRowView } from '@/components/PersonRow';
import { HoverCardTrigger, ProfileHoverCardView } from '@/components/ProfileHoverCard';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { toast } from '@/hooks/useToast';
import { isValidAvatarShape } from '@/lib/avatarShape';
import { impactMedium } from '@/lib/haptics';
import { cn } from '@/lib/utils';

import { useAnkhUser, useFrontProtocol } from '../hooks/useAnkh';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { useMyAnkhFollows } from '../hooks/useAnkhFollows';
import { useAnkhProfile, useAnkhProfileTheme, useAnkhStatus } from '../hooks/useAnkhRecords';
import { useNostrLink } from '../hooks/useNostrLinks';
import { asFollow } from '../lib/bodies';
import { personPath, shortIdentity } from '../lib/paths';
import { AnkhPicture } from './AnkhPicture';
import { AnkhStatus } from './AnkhStatus';
import { askForAnkh } from './askForAnkh';

/** What to call someone: the name they gave, or "Anonymous". */
export function useAnkhName(identity: string | undefined): string {
  const intl = useIntl();
  const { profile } = useAnkhProfile(identity);
  return profile.name?.trim() || (identity ? intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' }) : '');
}

interface AnkhAvatarProps {
  identity: string;
  className?: string;
  /** Whether it's set off from what's behind it, such as a banner. */
  outlined?: boolean;
}

/** Someone's picture, cut out in the shape that they chose. */
export function AnkhAvatar({ identity, className, outlined }: AnkhAvatarProps) {
  const { profile } = useAnkhProfile(identity);
  const { theme } = useAnkhProfileTheme(identity);
  const name = useAnkhName(identity);
  const shape = isValidAvatarShape(theme?.shape) ? theme.shape : undefined;
  return (
    <Avatar shape={shape} outlined={outlined} className={cn('text-sm', className)}>
      {profile.avatar ? <AnkhPicture picture={profile.avatar} className="size-full" /> : (
        <AvatarFallback className="bg-primary/20 text-primary"><AvatarInitial name={profile.name} id={identity} /></AvatarFallback>
      )}
      <span className="sr-only">{name}</span>
    </Avatar>
  );
}

/** Who someone is, for a pointer that rests on their name or picture. */
function HoverCard({ identity }: { identity: string }) {
  const { profile } = useAnkhProfile(identity);
  const name = useAnkhName(identity);
  const status = useAnkhStatus(identity);
  return (
    <ProfileHoverCardView
      profileUrl={personPath(identity)}
      banner={profile.banner && <AnkhPicture picture={profile.banner} className="size-full" />}
      followButton={<AnkhFollowButton identity={identity} />}
      avatar={<AnkhAvatar identity={identity} outlined className="size-16 text-lg" />}
      name={<bdi>{name}</bdi>}
      handle={<span className="truncate">{shortIdentity(identity)}</span>}
      bio={profile.content}
      status={status && <AnkhStatus status={status} />}
    />
  );
}

/** Someone's name, as a link to them. */
export function AnkhName({ identity, className, at }: { identity: string; className?: string; /** With an `@` before it. */ at?: boolean }) {
  const name = useAnkhName(identity);
  return (
    <HoverCardTrigger card={<HoverCard identity={identity} />} asChild>
      <Link to={personPath(identity)} onClick={(e) => e.stopPropagation()} className={cn('can-hover:underline truncate', className)}>
        {at && '@'}<bdi>{name}</bdi>
      </Link>
    </HoverCardTrigger>
  );
}

/** A picture that leads to whose it is. */
export function AnkhAvatarLink({ identity, className }: { identity: string; className?: string }) {
  return (
    <HoverCardTrigger card={<HoverCard identity={identity} />} asChild>
      <Link to={personPath(identity)} onClick={(e) => e.stopPropagation()} className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <AnkhAvatar identity={identity} className={className} />
      </Link>
    </HoverCardTrigger>
  );
}

interface AnkhFollowButtonProps {
  identity: string;
  className?: string;
  /** Whether it's the one on their own page. */
  onPage?: boolean;
}

export function AnkhFollowButton({ identity, className, onPage }: AnkhFollowButtonProps) {
  const intl = useIntl();
  const { me } = useAnkhUser();
  const front = useFrontProtocol();
  // Whoever is only on Nostr follows them there, if they're there too.
  const onNostr = useNostrLink(front === 'nostr' && !me ? identity : undefined);
  const { records, isLoaded } = useMyAnkhFollows();
  const { follow, unfollow, attempt } = useAnkhActions();
  const [busy, setBusy] = useState(false);
  if (me === identity || (!front && !onPage)) return null;
  if (onNostr.link) return <FollowButton pubkey={onNostr.link.pubkey} className={className} onPage={onPage} />;
  const mine = records.find((e) => asFollow(e)?.subject === identity);

  const toggle = async () => {
    setBusy(true);
    const ok = await attempt(() => (mine ? unfollow(mine) : follow(identity)));
    setBusy(false);
    if (!ok) return;
    impactMedium();
    toast({ title: mine ? intl.formatMessage({ id: 'followButton.unfollowed', defaultMessage: 'Unfollowed' }) : intl.formatMessage({ id: 'followButton.followed', defaultMessage: 'Followed' }) });
  };

  const button = {
    isFollowing: !!mine,
    isPending: busy || onNostr.isLoading || (!!me && !isLoaded),
    onClick: (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (me) void toggle();
      else askForAnkh();
    },
  };
  return onPage ? <ProfileFollowButtonView {...button} disabled={!front} /> : <FollowButtonView {...button} className={className} />;
}

interface AnkhPersonRowProps {
  identity: string;
  onClick?: () => void;
  /** Whether to mark them as someone whom the reader follows. */
  isFollowed?: boolean;
  /** At the end of the row. */
  action?: ReactNode;
  /** Smaller, for dialogs. */
  compact?: boolean;
}

/** Someone on Ankh in a list, as `PersonRow` is for someone on Nostr. */
export function AnkhPersonRow({ identity, ...view }: AnkhPersonRowProps) {
  const { profile, isLoading } = useAnkhProfile(identity);
  const name = useAnkhName(identity);
  return (
    <PersonRowView
      {...view}
      to={personPath(identity)}
      isLoading={isLoading}
      avatar={(className) => <AnkhAvatar identity={identity} className={className} />}
      name={<bdi className="truncate">{name}</bdi>}
      about={profile.content?.trim() || shortIdentity(identity)}
    />
  );
}
