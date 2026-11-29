import { Quote, Undo2 } from 'lucide-react';
import { RepostIcon } from '@/components/icons/RepostIcon';
import { useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Slot } from '@radix-ui/react-slot';
import { useNostr } from '@nostrify/react';
import type { NostrEvent } from '@nostrify/nostrify';
import { impactLight } from '@/lib/haptics';

import { AnchoredPopover } from '@/components/AnchoredPopover';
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
import { EASE_SPRING, prefersReducedMotion } from '@/lib/motion';

interface RepostMenuProps {
  event: NostrEvent;
  children: React.ReactNode | ((isReposted: boolean) => React.ReactNode);
}

export function RepostMenu({ event, children }: RepostMenuProps) {
  const [open, setOpen] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const triggerRef = useRef<HTMLElement>(null);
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
    impactLight();
    // The arrows go round once. Half a turn lands the icon as it started.
    if (!prefersReducedMotion()) {
      triggerRef.current?.querySelector('svg')?.animate(
        [{ transform: 'rotate(0deg)' }, { transform: 'rotate(180deg)' }],
        { duration: 500, easing: EASE_SPRING },
      );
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
          setOpen(false);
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
    impactLight();

    // Optimistically mark as not reposted
    const prevRepostStatus = queryClient.getQueryData(['user-repost', event.id]);
    queryClient.setQueryData(['user-repost', event.id], null);

    deleteEvent(
      { eventId: repostEventId, eventKind: getRepostKind(event.kind) },
      {
        onSuccess: () => {
          toast({ title: intl.formatMessage({ id: 'repostMenu.removed', defaultMessage: 'Repost removed' }) });
          setOpen(false);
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

  const handleQuote = () => {
    setOpen(false);
    setQuoteOpen(true);
  };

  const menuContent = (
    <div className="w-full py-1.5">
      {isReposted ? (
        <button
          onClick={(e) => {
            e.stopPropagation();
            handleUnrepost();
          }}
          className="mx-1.5 w-[calc(100%-0.75rem)] rounded-full flex items-center gap-3 px-2.5 py-3 text-[15px] text-accent hover:bg-secondary/60 transition-colors"
        >
          <Undo2 className="size-5" />
          <span><FormattedMessage id="repostMenu.undo" defaultMessage="Undo repost" /></span>
        </button>
      ) : (
        <button
          onClick={(e) => {
            e.stopPropagation();
            handleRepost();
          }}
          className="mx-1.5 w-[calc(100%-0.75rem)] rounded-full flex items-center gap-3 px-2.5 py-3 text-[15px] text-foreground hover:bg-secondary/60 transition-colors"
        >
          <RepostIcon className="size-5" />
          <span><FormattedMessage id="repostMenu.repost" defaultMessage="Repost" /></span>
        </button>
      )}
      <button
        onClick={(e) => {
          e.stopPropagation();
          handleQuote();
        }}
        className="mx-1.5 w-[calc(100%-0.75rem)] rounded-full flex items-center gap-3 px-2.5 py-3 text-[15px] text-foreground hover:bg-secondary/60 transition-colors"
      >
        <Quote className="size-5" />
        <span><FormattedMessage id="repostMenu.quote" defaultMessage="Quote post" /></span>
      </button>
    </div>
  );

  const trigger = typeof children === 'function' ? children(isReposted) : children;

  return (
    <>
      <Slot
        ref={triggerRef}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(e: React.MouseEvent) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
      >
        {trigger}
      </Slot>
      <AnchoredPopover
        open={open}
        onOpenChange={setOpen}
        anchorRef={triggerRef}
        className="w-48 p-0 rounded-xl overflow-hidden"
        align="start"
        side="top"
        onClick={(e) => e.stopPropagation()}
      >
        {menuContent}
      </AnchoredPopover>
      <ReplyComposeModal 
        quotedEvent={event}
        open={quoteOpen}
        onOpenChange={setQuoteOpen}
      />
    </>
  );
}
