import { useMemo } from 'react';
import { useNostr } from '@nostrify/react';
import { useQueryClient } from '@tanstack/react-query';
import { useIntl } from 'react-intl';

import { AnkhReactionButton } from '@/ankh/components/AnkhReactionButton';
import { useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { useAnkhTally } from '@/ankh/hooks/useAnkhRecords';
import { uriOfExternal } from '@/ankh/lib/subject';
import { ReactionEmoji } from '@/components/CustomEmoji';
import { ReactionButtonView } from '@/components/ReactionButtonView';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import {
  externalUserReactionKey,
  stepExternalTally,
  useExternalReactionCount,
  useExternalUserReaction,
  type ExternalUserReaction,
} from '@/hooks/useExternalReactions';
import { useNostrPublish } from '@/hooks/useNostrPublish';
import { externalKind, type ExternalContent } from '@/lib/externalContent';
import { toastPublishError } from '@/lib/publishErrorToast';

// ---------------------------------------------------------------------------
// ExternalReactionButton
// ---------------------------------------------------------------------------

interface ExternalReactionButtonProps {
  /** Parsed NIP-73 external content. */
  content: ExternalContent;
  /** Icon size class (default "size-5"). */
  iconSize?: string;
  /** Display count from an external source (e.g. Bluesky like count). Falls back to the Nostr reaction count. */
  count?: number;
  /** Extra class names on the trigger button. */
  className?: string;
}

/**
 * A fully-featured reaction button for NIP-73 external content.
 *
 * Reacts as whichever account is in front, and shows the user's existing
 * reaction and the total count.
 */
export function ExternalReactionButton(props: ExternalReactionButtonProps) {
  const front = useFrontProtocol();
  const count = useExternalReactionCount(props.content);
  const { value } = props.content;
  const uri = useMemo(() => uriOfExternal(value), [value]);
  if (front !== 'ankh' || !uri) return <NostrExternalReactionButton identifier={value} count={props.count ?? count} iconSize={props.iconSize} className={props.className} />;
  return <AnkhExternalReactionButton uri={uri} count={props.count ?? count} iconSize={props.iconSize} className={props.className} />;
}

function AnkhExternalReactionButton({ uri, count, iconSize, className }: { uri: string; count: number; iconSize?: string; className?: string }) {
  const to = useMemo(() => new URL(uri), [uri]);
  const { reactions } = useAnkhTally(uri);
  return <AnkhReactionButton to={to} reactionCount={count + reactions} iconClassName={iconSize} className={className} />;
}

interface NostrExternalReactionButtonProps {
  /** The NIP-73 identifier of what's being reacted to. */
  identifier: string;
  iconSize?: string;
  count: number;
  className?: string;
}

/** Reacts on Nostr to something that isn't on it (NIP-25, kind 17). */
export function NostrExternalReactionButton({ identifier, iconSize, count, className }: NostrExternalReactionButtonProps) {
  const intl = useIntl();
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const { mutateAsync: publishEvent } = useNostrPublish();
  const queryClient = useQueryClient();
  const reaction = useExternalUserReaction(identifier);

  /** Shows a change at once, and takes it back if it fails. */
  const optimistic = async (next: ExternalUserReaction | null, step: 1 | -1, act: () => Promise<unknown>) => {
    if (!user) return;
    const key = externalUserReactionKey(user.pubkey, identifier);
    const count = (by: number) => {
      stepExternalTally(queryClient, identifier, { reactions: by });
      queryClient.setQueryData<number>(['external-reaction-count', identifier], (n) => (n === undefined ? n : Math.max(0, n + by)));
    };
    await queryClient.cancelQueries({ queryKey: key });
    const before = queryClient.getQueryData<ExternalUserReaction | null>(key);
    queryClient.setQueryData(key, next);
    count(step);
    try {
      await act();
    } catch (error) {
      queryClient.setQueryData(key, before ?? null);
      count(-step);
      toastPublishError(intl, error);
    }
  };

  const react = (emoji: string, emojiTag?: [string, string, string]) => {
    const tags: string[][] = [['k', externalKind(identifier)], ['i', identifier], ...(emojiTag ? [emojiTag] : [])];
    void optimistic({ emoji: emoji || '+', tags }, 1, () => publishEvent({ kind: 17, content: emoji, tags, created_at: Math.floor(Date.now() / 1000) }));
  };

  const unreact = () => void optimistic(null, -1, async () => {
    const reactions = await nostr.query([{ kinds: [17], authors: [user!.pubkey], '#i': [identifier] }], { signal: AbortSignal.timeout(10_000) });
    if (reactions.length === 0) return;
    await publishEvent({ kind: 5, content: '', tags: [...reactions.map(({ id }) => ['e', id]), ['k', '17']] });
  });

  return (
    <ReactionButtonView
      canReact={!!user}
      hasReacted={!!reaction}
      reaction={reaction && <ReactionEmoji content={reaction.emoji} tags={reaction.tags} className="h-5 w-5 object-contain leading-none translate-y-px" />}
      onReact={react}
      onUnreact={unreact}
      reactionCount={count}
      className={className}
      iconClassName={iconSize}
    />
  );
}
