// People on Ankh: their pictures and names, and following them.

import { useIntl } from 'react-intl';
import { Link } from 'react-router-dom';
import { useState } from 'react';

import { FollowButton, FollowButtonView } from '@/components/FollowButton';
import { HoverCardTrigger } from '@/components/ProfileHoverCard';
import { StatusLine } from '@/components/UserStatus';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { toast } from '@/hooks/useToast';
import { isValidAvatarShape, shapedAvatarBorderStyle } from '@/lib/avatarShape';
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
  const picture = (
    <>
      {profile.avatar ? <AnkhPicture picture={profile.avatar} className="size-full" /> : (
        <AvatarFallback className="bg-primary/20 text-primary"><AvatarInitial name={profile.name} id={identity} /></AvatarFallback>
      )}
      <span className="sr-only">{name}</span>
    </>
  );
  // A border would be cut off with the rest, so the outline follows the shape.
  if (shape && outlined) {
    return <div className={cn('shrink-0 p-1 text-sm', className)} style={shapedAvatarBorderStyle}><Avatar shape={shape} className="size-full">{picture}</Avatar></div>;
  }
  return <Avatar shape={shape} className={cn('text-sm', outlined && 'border-4 border-background', className)}>{picture}</Avatar>;
}

/** Who someone is, for a pointer that rests on their name or picture. */
function HoverCard({ identity }: { identity: string }) {
  const { profile } = useAnkhProfile(identity);
  const name = useAnkhName(identity);
  const status = useAnkhStatus(identity);
  return (
    <>
      <div className="h-16 bg-secondary relative">
        {profile.banner && <AnkhPicture picture={profile.banner} className="size-full" />}
        <div className="absolute top-2 right-2"><AnkhFollowButton identity={identity} /></div>
      </div>
      <div className="px-4 pb-4">
        <div className="relative -mt-8 mb-2">
          <Link to={personPath(identity)}><AnkhAvatar identity={identity} outlined className="size-16 text-lg" /></Link>
        </div>
        <Link to={personPath(identity)} className="font-bold text-[15px] hover:underline block truncate"><bdi>{name}</bdi></Link>
        <p className="text-sm text-muted-foreground mt-0.5 truncate">{shortIdentity(identity)}</p>
        {profile.content && <p dir="auto" className="text-sm text-muted-foreground mt-2 whitespace-pre-wrap break-words line-clamp-3">{profile.content}</p>}
        {status && <StatusLine><AnkhStatus status={status} /></StatusLine>}
      </div>
    </>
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

export function AnkhFollowButton({ identity, className }: { identity: string; className?: string }) {
  const intl = useIntl();
  const { me } = useAnkhUser();
  const front = useFrontProtocol();
  // Whoever is only on Nostr follows them there, if they're there too.
  const onNostr = useNostrLink(front === 'nostr' && !me ? identity : undefined);
  const { records, isLoaded } = useMyAnkhFollows();
  const { follow, unfollow, attempt } = useAnkhActions();
  const [busy, setBusy] = useState(false);
  if (!front || me === identity) return null;
  if (onNostr.link) return <FollowButton pubkey={onNostr.link.pubkey} className={className} />;
  const mine = records.find((e) => asFollow(e)?.subject === identity);

  const toggle = async () => {
    setBusy(true);
    const ok = await attempt(() => (mine ? unfollow(mine) : follow(identity)));
    setBusy(false);
    if (!ok) return;
    impactMedium();
    toast({ title: mine ? intl.formatMessage({ id: 'followButton.unfollowed', defaultMessage: 'Unfollowed' }) : intl.formatMessage({ id: 'followButton.followed', defaultMessage: 'Followed' }) });
  };

  return (
    <FollowButtonView
      isFollowing={!!mine}
      isPending={busy || onNostr.isLoading || (!!me && !isLoaded)}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (me) void toggle();
        else askForAnkh();
      }}
    />
  );
}

/** A person in a list: who they are, what they say of themselves, and a button to follow them. */
export function AnkhPersonRow({ identity, onSelect }: { identity: string; onSelect?: () => void }) {
  const { profile } = useAnkhProfile(identity);
  const name = useAnkhName(identity);
  return (
    <Link to={personPath(identity)} onClick={onSelect} className="flex items-center gap-3 px-4 py-3 border-b border-border-subtle hover:bg-secondary/30 transition-colors focus-visible:outline-none focus-visible:bg-secondary/60">
      <AnkhAvatar identity={identity} className="size-11" />
      <div className="min-w-0 flex-1">
        <p className="font-bold text-[15px] truncate"><bdi>{name}</bdi></p>
        <p className="text-sm text-muted-foreground truncate">{profile.content?.trim() || shortIdentity(identity)}</p>
      </div>
      <AnkhFollowButton identity={identity} />
    </Link>
  );
}
