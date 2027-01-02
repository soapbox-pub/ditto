import type { NostrEvent } from '@nostrify/nostrify';

import { MoreButton, ReplyButton, RepostButton, ZapButton } from '@/components/ActionButtons';
import { ReactionButton } from '@/components/ReactionButton';
import { RepostMenu } from '@/components/RepostMenu';
import { ZapMenu } from '@/components/ZapMenu';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useEventStats, type EventStats } from '@/hooks/useTrending';
import { isPeopleListKind, parsePeopleList } from '@/lib/packUtils';
import { cn } from '@/lib/utils';

interface PostActionBarProps {
  event: NostrEvent;
  /** Label and action for the first (reply/comments) button. */
  replyLabel?: string;
  onReply: () => void;
  onMore: () => void;
  /** Extra classes on the outer wrapper div. */
  className?: string;
  /** Optional extra buttons rendered after the Reaction button. */
  extraButtons?: React.ReactNode;
  /** Use compact sizing (smaller icons/padding on mobile). */
  compact?: boolean;
  /** Counts to show instead of the provider's (see `useLiveEventStats`). */
  stats?: EventStats;
}

export function PostActionBar({
  event,
  replyLabel,
  onReply,
  onMore,
  className,
  extraButtons,
  compact,
  stats: statsOverride,
}: PostActionBarProps) {
  const { user } = useCurrentUser();
  // Zap button shows for any logged-in user except on their own posts.
  // Exception: people-list events the user authored — they can't zap
  // themselves, but they CAN zap-all-members of their own list (as long as
  // the list has non-self members). The ZapMenu handles the menu-vs-direct
  // decision based on the event kind.
  const isOwnEvent = !!user && user.pubkey === event.pubkey;
  const hasOtherMembers = isPeopleListKind(event.kind)
    && parsePeopleList(event).pubkeys.some((pk) => pk !== user?.pubkey);
  const canZapAuthor = !!user && (!isOwnEvent || hasOtherMembers);

  const { data: providerStats } = useEventStats(event.id, event);
  const stats = statsOverride ?? providerStats;

  return (
    <div className={cn('flex items-center justify-between py-1 border-t border-b border-border-subtle', className)}>
      <ReplyButton title={replyLabel} count={stats?.replies ?? 0} compact={compact} onPress={onReply} />

      <RepostMenu event={event}>
        {(isReposted: boolean) => <RepostButton isReposted={isReposted} count={(stats?.reposts ?? 0) + (stats?.quotes ?? 0)} compact={compact} />}
      </RepostMenu>

      <ReactionButton
        reactedEvent={event}
        reactionCount={stats?.reactions}
      />

      {extraButtons}

      {canZapAuthor && (
        <ZapMenu event={event}>
          <ZapButton amount={stats?.zapAmount ?? 0} compact={compact} />
        </ZapMenu>
      )}

      <MoreButton compact={compact} onPress={onMore} />
    </div>
  );
}
