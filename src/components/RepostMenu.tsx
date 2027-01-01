import { useState } from 'react';
import { useIntl } from 'react-intl';
import { useNostr } from '@nostrify/react';
import type { NostrEvent } from '@nostrify/nostrify';

import { AnkhRepostMenu } from '@/ankh/components/AnkhRepostMenu';
import { useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { useAnkhVersion } from '@/ankh/hooks/useNostrCopies';
import { RepostMenuView } from '@/components/RepostMenuView';
import { ReplyComposeModal } from '@/components/ReplyComposeModal';
import { useNostrPublish } from '@/hooks/useNostrPublish';
import { rebroadcastEvent } from '@/lib/rebroadcastEvent';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useDeleteEvent } from '@/hooks/useDeleteEvent';
import { useRepostStatus } from '@/hooks/useRepostStatus';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/hooks/useToast';
import { getRepostKind } from '@/lib/feedUtils';
import { DITTO_RELAY } from '@/lib/appRelays';

interface RepostMenuProps {
  event: NostrEvent;
  children: React.ReactNode | ((isReposted: boolean) => React.ReactNode);
}

/** Reposts or quotes a Nostr event, as whichever account is in front. An Ankh one passes on the same post on Ankh, if it's there. */
export function RepostMenu({ event, children }: RepostMenuProps) {
  const front = useFrontProtocol();
  const version = useAnkhVersion(front === 'ankh' ? event : undefined);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const onQuote = () => setQuoteOpen(true);
  return (
    <>
      {front === 'ankh'
        ? <AnkhRepostMenu of={version ?? event} onQuote={onQuote}>{children}</AnkhRepostMenu>
        : <NostrRepostMenu of={event} onQuote={onQuote}>{children}</NostrRepostMenu>}
      <ReplyComposeModal quotedEvent={event} open={quoteOpen} onOpenChange={setQuoteOpen} />
    </>
  );
}

function NostrRepostMenu({ of: event, onQuote, children }: { of: NostrEvent; onQuote: () => void; children: RepostMenuProps['children'] }) {
  const { user } = useCurrentUser();
  const { nostr } = useNostr();
  const { mutate: publishEvent } = useNostrPublish();
  const { mutate: deleteEvent } = useDeleteEvent();
  const repostEventId = useRepostStatus(event.id);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const intl = useIntl();

  const isReposted = !!repostEventId;

  const handleRepost = () => {
    if (!user) {
      toast({
        title: intl.formatMessage({ id: 'repostMenu.loginRequired', defaultMessage: 'Please log in to repost' }),
        variant: 'destructive',
      });
      return;
    }
    // Optimistically mark as reposted
    queryClient.setQueryData(['user-repost', event.id], 'optimistic');

    // Kind 6 for kind 1 notes, kind 16 (generic repost) for everything else
    const repostKind = getRepostKind(event.kind);
    const tags: string[][] = [
      ['e', event.id, DITTO_RELAY],
      ['p', event.pubkey],
    ];
    // Kind 16 generic reposts require a 'k' tag with the original event's kind
    if (repostKind === 16) {
      tags.push(['k', String(event.kind)]);
      // Addressable events (30000–39999) should include an 'a' tag per NIP-18
      if (event.kind >= 30000 && event.kind < 40000) {
        const dTag = event.tags.find(([name]) => name === 'd')?.[1] ?? '';
        tags.push(['a', `${event.kind}:${event.pubkey}:${dTag}`, DITTO_RELAY]);
      }
    }

    publishEvent(
      {
        kind: repostKind,
        content: '',
        created_at: Math.floor(Date.now() / 1000),
        tags,
      },
      {
        onSuccess: (repost) => {
          toast({ title: intl.formatMessage({ id: 'repostMenu.reposted', defaultMessage: 'Reposted!' }) });
          // The real id, so undoing right away deletes the actual repost.
          queryClient.setQueryData(['user-repost', event.id], repost.id);
          // Rebroadcast the original event alongside the repost (best-effort).
          rebroadcastEvent(nostr, event);
          // Delay invalidation so the relay has time to index the new event.
          setTimeout(() => {
            queryClient.invalidateQueries({ queryKey: ['event-interactions', event.id] });
            queryClient.invalidateQueries({ queryKey: ['user-repost', event.id] });
          }, 3000);
        },
        onError: () => {
          toast({
            title: intl.formatMessage({ id: 'repostMenu.repostFailed', defaultMessage: 'Failed to repost' }),
            variant: 'destructive',
          });
          // Revert optimistic updates
          queryClient.setQueryData(['user-repost', event.id], null);
        },
      }
    );
  };

  const handleUnrepost = () => {
    // Still publishing: there's no repost id to delete yet.
    if (!user || !repostEventId || repostEventId === 'optimistic') return;

    // Optimistically mark as not reposted
    const prevRepostStatus = queryClient.getQueryData(['user-repost', event.id]);
    queryClient.setQueryData(['user-repost', event.id], null);

    deleteEvent(
      { eventId: repostEventId, eventKind: getRepostKind(event.kind) },
      {
        onSuccess: () => {
          toast({ title: intl.formatMessage({ id: 'repostMenu.removed', defaultMessage: 'Repost removed' }) });
          setTimeout(() => {
            queryClient.invalidateQueries({ queryKey: ['event-interactions', event.id] });
            queryClient.invalidateQueries({ queryKey: ['user-repost', event.id] });
          }, 3000);
        },
        onError: () => {
          toast({
            title: intl.formatMessage({ id: 'repostMenu.removeFailed', defaultMessage: 'Failed to remove repost' }),
            variant: 'destructive',
          });
          // Revert optimistic updates
          queryClient.setQueryData(['user-repost', event.id], prevRepostStatus);
        },
      }
    );
  };

  return (
    <RepostMenuView isReposted={isReposted} onRepost={handleRepost} onUnrepost={handleUnrepost} onQuote={onQuote}>
      {children}
    </RepostMenuView>
  );
}
