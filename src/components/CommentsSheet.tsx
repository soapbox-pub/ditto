/**
 * CommentsModal — a centered rounded modal for displaying and composing
 * comments/replies on any Nostr event.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useIntl } from 'react-intl';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { useCloseOnBack } from '@/hooks/useCloseOnBack';
import { useNostr } from '@nostrify/react';
import { useQuery } from '@tanstack/react-query';
import { PortalContainerProvider } from '@/hooks/usePortalContainer';
import type { NostrEvent } from '@nostrify/nostrify';
import { useAuthor } from '@/hooks/useAuthor';
import { useProfileUrl } from '@/hooks/useProfileUrl';
import { getDisplayName } from '@/lib/getDisplayName';
import { timeAgo } from '@/lib/timeAgo';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { Skeleton } from '@/components/ui/skeleton';
import { ProfileHoverCard } from '@/components/ProfileHoverCard';
import { ComposeBox } from '@/components/ComposeBox';

function getTag(tags: string[][], name: string): string | undefined {
  return tags.find(([n]) => n === name)?.[1];
}

// ── data hook ─────────────────────────────────────────────────────────────────

function useEventComments(event: NostrEvent | undefined, open: boolean) {
  const { nostr } = useNostr();

  const aTag = event
    ? `${event.kind}:${event.pubkey}:${getTag(event.tags, 'd') ?? ''}`
    : undefined;

  return useQuery<NostrEvent[]>({
    queryKey: ['event-comments', aTag ?? event?.id ?? ''],
    queryFn: async ({ signal }) => {
      if (!event) return [];
      const abort = AbortSignal.any([signal, AbortSignal.timeout(5000)]);
      const filters =
        event.kind >= 30000 && event.kind < 40000 && aTag
          ? [{ kinds: [1111, 1244], '#A': [aTag], limit: 80 }]
          : event.kind === 1
          ? [
              { kinds: [1, 1111], '#e': [event.id], limit: 80 },
              { kinds: [1111], '#E': [event.id], limit: 80 },
            ]
          : [{ kinds: [1111], '#e': [event.id], limit: 80 }];
      const events = await nostr.query(filters, { signal: abort });
      const seen = new Set<string>();
      return events
        .filter((e) => { if (seen.has(e.id)) return false; seen.add(e.id); return true; })
        .sort((a, b) => b.created_at - a.created_at);
    },
    // Prefetched while closed so opening is instant; only polls while open.
    enabled: !!event,
    staleTime: 15_000,
    refetchInterval: open ? 20_000 : false,
  });
}

// ── comment row ───────────────────────────────────────────────────────────────

function CommentRow({ event }: { event: NostrEvent }) {
  const intl = useIntl();
  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = getDisplayName(metadata, event.pubkey);
  const profileUrl = useProfileUrl(event.pubkey, metadata);

  return (
    <div className="flex gap-2.5 px-4 py-2.5 hover:bg-muted/30 transition-colors">
      <ProfileHoverCard pubkey={event.pubkey} asChild>
        <Link to={profileUrl} className="shrink-0">
          {author.isLoading ? (
            <Skeleton className="size-7 rounded-full" />
          ) : (
            <Avatar shape={avatarShape} className="size-7">
              <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
              <AvatarFallback className="text-[10px] bg-primary/20 text-primary">
                <AvatarInitial name={displayName} id={event.pubkey} />
              </AvatarFallback>
            </Avatar>
          )}
        </Link>
      </ProfileHoverCard>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-1.5 mb-0.5">
          <ProfileHoverCard pubkey={event.pubkey} asChild>
            <Link to={profileUrl} className="text-xs font-semibold hover:underline truncate max-w-[140px]">
              {displayName}
            </Link>
          </ProfileHoverCard>
          <span className="text-[10px] text-muted-foreground shrink-0">{timeAgo(event.created_at, intl)}</span>
        </div>
        <p className="text-xs text-foreground/90 leading-relaxed break-words line-clamp-4">
          {event.content}
        </p>
      </div>
    </div>
  );
}

function CommentSkeleton() {
  return (
    <div className="flex gap-2.5 px-4 py-2.5">
      <Skeleton className="size-7 rounded-full shrink-0" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-3/4" />
      </div>
    </div>
  );
}

// ── modal ─────────────────────────────────────────────────────────────────────

interface CommentsModalProps {
  event: NostrEvent | undefined;
  open: boolean;
  onClose: () => void;
}

export function CommentsSheet({ event, open, onClose }: CommentsModalProps) {
  const { data: rawComments = [], isLoading, dataUpdatedAt, isStale, refetch } = useEventComments(event, open);
  useCloseOnBack(open, onClose);

  // Polling is paused while closed, so catch up when the sheet opens.
  useEffect(() => {
    if (open && isStale) refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on open
  }, [open]);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | undefined>(undefined);

  // Only show comments once the query has actually fetched for this event.
  // `dataUpdatedAt === 0` means the query has never resolved — show nothing.
  const comments = useMemo(() => {
    if (dataUpdatedAt === 0) return [];
    const seen = new Set<string>();
    return rawComments.filter((e) => seen.has(e.id) ? false : (seen.add(e.id), true));
  }, [rawComments, dataUpdatedAt]);

  const modalRef = useCallback((node: HTMLDivElement | null) => {
    setPortalContainer(node ?? undefined);
  }, []);

  if (!open) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-sm cursor-pointer animate-in fade-in-0 duration-200"
        onClick={(e) => { e.stopPropagation(); onClose(); }}
      />

      {/* Modal — centered, rounded */}
      <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 pointer-events-none">
        <div
          ref={modalRef}
          className="pointer-events-auto w-full max-w-lg max-h-[80vh] flex flex-col bg-background/90 backdrop-blur-md rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 fade-in-0 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          <PortalContainerProvider value={portalContainer}>
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 shrink-0">
              <h3 className="font-semibold text-sm">{event?.kind === 1 ? 'Replies' : 'Comments'}</h3>
              <button
                className="p-1.5 rounded-full hover:bg-secondary transition-colors text-muted-foreground"
                onClick={onClose}
              >
                <X className="size-4" strokeWidth={4} />
              </button>
            </div>

            {/* Compose — top */}
            {event && (
              <div className="shrink-0 -mb-px overflow-hidden">
                <ComposeBox replyTo={event} compact placeholder={event?.kind === 1 ? 'Add a reply…' : 'Add a comment…'} />
              </div>
            )}

            {/* Comment list */}
            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-border/50">
              {isLoading ? (
                <div className="py-2">
                  {Array.from({ length: 5 }).map((_, i) => <CommentSkeleton key={i} />)}
                </div>
              ) : comments.length === 0 ? (
                <div className="flex items-center justify-center h-32">
                  <p className="text-sm text-muted-foreground">
                  {event?.kind === 1 ? 'No replies yet. Be the first!' : 'No comments yet. Be the first!'}
                </p>
                </div>
              ) : (
                comments.map((reply) => <CommentRow key={reply.id} event={reply} />)
              )}
            </div>
          </PortalContainerProvider>
        </div>
      </div>
    </>
  );
}
