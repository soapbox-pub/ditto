import { useCallback, useMemo } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { Button } from '@/components/ui/button';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useFollowList, useFollowActions } from '@/hooks/useFollowActions';
import { useToast } from '@/hooks/useToast';
import { impactMedium } from '@/lib/haptics';
import { cn } from '@/lib/utils';

interface FollowButtonProps {
  /** The pubkey of the user to follow/unfollow. */
  pubkey: string;
  /** Optional class name overrides. */
  className?: string;
  /** Button size variant. Defaults to "sm". */
  size?: 'default' | 'sm' | 'lg' | 'icon';
}

/**
 * Reusable follow / unfollow button.
 *
 * Hides itself when the target is the logged-in user or when nobody is logged in.
 * An Ankh account follows Nostr people too, by Ankh records.
 */
export function FollowButton({ pubkey, className, size = 'sm' }: FollowButtonProps) {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const front = useFrontProtocol();
  const { data: followData } = useFollowList();
  const { isPending, follow, unfollow } = useFollowActions();
  const { toast } = useToast();

  const isFollowing = useMemo(() => {
    if (!followData?.pubkeys) return false;
    return followData.pubkeys.includes(pubkey);
  }, [pubkey, followData]);

  const handleToggleFollow = useCallback(async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!front) return;

    try {
      if (isFollowing) {
        await unfollow(pubkey);
        impactMedium();
        toast({ title: intl.formatMessage({ id: 'followButton.unfollowed', defaultMessage: 'Unfollowed' }) });
      } else {
        await follow(pubkey);
        impactMedium();
        toast({ title: intl.formatMessage({ id: 'followButton.followed', defaultMessage: 'Followed' }) });
      }
    } catch (err) {
      console.error('Follow toggle failed:', err);
      toast({ title: intl.formatMessage({ id: 'followButton.failed', defaultMessage: 'Failed to update follow list' }), variant: 'destructive' });
    }
  }, [front, pubkey, isFollowing, follow, unfollow, toast, intl]);

  // Don't render for own profile or when logged out
  if (!front || user?.pubkey === pubkey) return null;

  return <FollowButtonView isFollowing={isFollowing} isPending={isPending} onClick={handleToggleFollow} className={className} size={size} />;
}

interface FollowButtonViewProps extends Omit<FollowButtonProps, 'pubkey'> {
  isFollowing: boolean;
  isPending: boolean;
  onClick: (e: React.MouseEvent) => void;
}

/** What a follow button looks like, whichever protocol the person is on. */
export function FollowButtonView({ isFollowing, isPending, onClick, className, size = 'sm' }: FollowButtonViewProps) {
  return (
    <Button
      type="button"
      size={size}
      variant={isFollowing ? 'outline' : 'default'}
      className={cn(
        'rounded-full font-bold',
        isFollowing && 'bg-background border border-border text-foreground can-hover:bg-destructive can-hover:text-destructive-foreground can-hover:border-destructive',
        className,
      )}
      onClick={onClick}
      disabled={isPending}
    >
      {isPending
        ? '...'
        : isFollowing
          ? <FormattedMessage id="followButton.unfollow" defaultMessage="Unfollow" />
          : <FormattedMessage id="followButton.follow" defaultMessage="Follow" />}
    </Button>
  );
}
