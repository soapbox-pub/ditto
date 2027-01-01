import { useCallback } from 'react';
import { useIntl } from 'react-intl';
import { useQueryClient } from '@tanstack/react-query';
import { useNostr } from '@nostrify/react';
import type { NostrEvent } from '@nostrify/nostrify';

import { AnkhReactionButton } from '@/ankh/components/AnkhReactionButton';
import { useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { useAnkhVersion } from '@/ankh/hooks/useNostrCopies';
import { ReactionButtonView } from '@/components/ReactionButtonView';
import { RenderResolvedEmoji } from '@/components/CustomEmoji';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useUserReaction } from '@/hooks/useUserReaction';
import { useNostrPublish } from '@/hooks/useNostrPublish';
import type { ResolvedEmoji } from '@/lib/customEmoji';
import { rebroadcastEvent } from '@/lib/rebroadcastEvent';
import { toastPublishError } from '@/lib/publishErrorToast';

interface ReactionButtonProps {
  /**
   * The event being reacted to. It is rebroadcast to relays alongside the
   * reaction (best-effort).
   */
  reactedEvent: NostrEvent;
  /** Current reaction count from stats. */
  reactionCount?: number;
  /** Optional extra class names. */
  className?: string;
  /** Show a filled heart icon instead of outline. */
  filledHeart?: boolean;
}

/** Reacts to a Nostr event, as whichever account is in front. An Ankh one reacts to the same post on Ankh, if it's there. */
export function ReactionButton({ reactedEvent, ...view }: ReactionButtonProps) {
  const front = useFrontProtocol();
  const version = useAnkhVersion(front === 'ankh' ? reactedEvent : undefined);
  return front === 'ankh'
    ? <AnkhReactionButton to={version ?? reactedEvent} {...view} />
    : <NostrReactionButton reactedEvent={reactedEvent} {...view} />;
}

function NostrReactionButton({ reactedEvent, ...view }: ReactionButtonProps) {
  const { id: eventId, pubkey: eventPubkey, kind: eventKind } = reactedEvent;
  const { user } = useCurrentUser();
  const { nostr } = useNostr();
  const { mutateAsync: publishReaction, mutate: publishEvent } = useNostrPublish();
  const queryClient = useQueryClient();
  const intl = useIntl();
  const userReaction = useUserReaction(eventId);

  const handleReact = useCallback((emoji: string, emojiTag?: [string, string, string]) => {
    if (!user) return;

    // Optimistic update
    const displayEmoji = (emoji === '+' || emoji === '') ? '👍' : emoji;
    queryClient.setQueryData<ResolvedEmoji>(['user-reaction', eventId], emojiTag
      ? { content: displayEmoji, url: emojiTag[2], name: emojiTag[1] }
      : { content: displayEmoji });

    const tags: string[][] = [['e', eventId], ['p', eventPubkey], ['k', String(eventKind)]];
    if (emojiTag) tags.push(emojiTag);

    // Chained on the promise rather than passed to `mutate`, whose callbacks
    // are skipped if the card unmounts meanwhile.
    publishReaction({ kind: 7, content: emoji, created_at: Math.floor(Date.now() / 1000), tags }).then(() => {
      // Rebroadcast the original event alongside the reaction (best-effort).
      rebroadcastEvent(nostr, reactedEvent);
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['event-interactions', eventId] });
      }, 3000);
    }).catch((error: unknown) => {
      queryClient.setQueryData(['user-reaction', eventId], null);
      toastPublishError(intl, error);
    });
  }, [user, eventId, eventPubkey, eventKind, reactedEvent, nostr, publishReaction, queryClient, intl]);

  const handleUnreact = useCallback(async () => {
    if (!user) return;

    // Optimistic update first, so the heart empties on tap.
    const prevReaction = queryClient.getQueryData(['user-reaction', eventId]);
    queryClient.setQueryData(['user-reaction', eventId], null);

    // Find the user's reactions to delete. The pool includes ones published
    // from this device that relays haven't indexed yet (see reconcileOwnEvents).
    let reactions: NostrEvent[];
    try {
      reactions = await nostr.query([{ kinds: [7], authors: [user.pubkey], '#e': [eventId] }]);
    } catch {
      queryClient.setQueryData(['user-reaction', eventId], prevReaction);
      return;
    }
    if (reactions.length === 0) return;

    publishEvent(
      // The `p` tag sends the deletion to the author's inbox relays, where
      // the reaction was delivered too (see useNostrPublish).
      {
        kind: 5,
        content: '',
        tags: [...reactions.map(({ id }) => ['e', id]), ['k', '7'], ['p', eventPubkey]],
      },
      {
        onSuccess: () => {
          setTimeout(() => {
            queryClient.invalidateQueries({ queryKey: ['event-interactions', eventId] });
            queryClient.invalidateQueries({ queryKey: ['user-reaction', eventId] });
          }, 3000);
        },
        onError: (error) => {
          queryClient.setQueryData(['user-reaction', eventId], prevReaction);
          toastPublishError(intl, error);
        },
      },
    );
  }, [user, nostr, eventId, eventPubkey, publishEvent, queryClient, intl]);

  return (
    <ReactionButtonView
      {...view}
      canReact={!!user}
      hasReacted={!!userReaction}
      reaction={userReaction && <RenderResolvedEmoji emoji={userReaction} className="h-5 w-5 object-contain leading-none translate-y-px" />}
      onReact={handleReact}
      onUnreact={() => void handleUnreact()}
    />
  );
}
