import { useMemo, useState, useCallback, lazy, Suspense } from 'react';
import { Plus, Check, Loader2, Pencil } from 'lucide-react';
import type { NostrEvent } from '@nostrify/nostrify';
import { useNostr } from '@nostrify/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FormattedMessage, useIntl } from 'react-intl';

import { Button } from '@/components/ui/button';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { emojiPackPicture, useAddEmojiPack, useRemoveEmojiPack } from '@/hooks/useEmojiPacks';
import { useToast } from '@/hooks/useToast';
import { CustomEmojiImg } from '@/components/CustomEmoji';
import { MediaGate, useMediaGate } from '@/components/MediaGate';
import { FallbackImage } from '@/components/FallbackImage';
import { cn } from '@/lib/utils';
import { optimisticPatchEventTags, rollbackEvent, toggleTag } from '@/lib/optimisticEvent';
import { describePublishError } from '@/lib/publishError';

const EmojiPackDialog = lazy(() => import('@/components/EmojiPackDialog').then(m => ({ default: m.EmojiPackDialog })));

/** Maximum emojis to show in the preview grid before truncating. */
const PREVIEW_LIMIT = 24;

/** Parsed emoji pack data. */
export interface EmojiPackData {
  identifier: string;
  name: string;
  picture?: string;
  about?: string;
  emojis: Array<{ shortcode: string; url: string }>;
}

/** Parse a kind 30030 emoji pack event into structured data. */
function parseEmojiPack(event: NostrEvent): EmojiPackData | null {
  if (event.kind !== 30030) return null;

  const identifier = event.tags.find(([n]) => n === 'd')?.[1];
  if (!identifier) return null;

  const name = event.tags.find(([n]) => n === 'name')?.[1] || identifier;
  const picture = emojiPackPicture(event);
  const about = event.tags.find(([n]) => n === 'about')?.[1];

  const emojis: Array<{ shortcode: string; url: string }> = [];
  for (const tag of event.tags) {
    if (tag[0] === 'emoji' && tag[1] && tag[2]) {
      emojis.push({ shortcode: tag[1], url: tag[2] });
    }
  }

  return { identifier, name, picture, about, emojis };
}

interface EmojiPackContentProps {
  event: NostrEvent;
}

/**
 * Renders an emoji pack (kind 30030) as an inline card in the feed.
 * Shows the pack name, description, emoji grid preview, and an add/remove button.
 */
export function EmojiPackContent({ event }: EmojiPackContentProps) {
  const intl = useIntl();
  const pack = useMemo(() => parseEmojiPack(event), [event]);
  const mediaGated = useMediaGate().active;
  const { user } = useCurrentUser();
  const { nostr } = useNostr();
  const { mutateAsync: addPack } = useAddEmojiPack();
  const { mutateAsync: removePack } = useRemoveEmojiPack();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [isPending, setIsPending] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const isOwnPack = user?.pubkey === event.pubkey;

  // Fetch the user's kind 10030 emoji list to check if this pack is already added
  const emojiListQuery = useQuery({
    queryKey: ['emoji-list', user?.pubkey],
    queryFn: async () => {
      if (!user) return null;
      const events = await nostr.query([{
        kinds: [10030],
        authors: [user.pubkey],
        limit: 1,
      }]);
      return events[0] ?? null;
    },
    enabled: !!user,
    staleTime: 60_000,
  });

  // Check if user already has this pack in their kind 10030 list
  const packRef = `30030:${event.pubkey}:${pack?.identifier ?? ''}`;
  const isAdded = useMemo(() => {
    if (!emojiListQuery.data) return false;
    return emojiListQuery.data.tags.some(
      ([n, v]) => n === 'a' && v === packRef,
    );
  }, [emojiListQuery.data, packRef]);

  const handleTogglePack = useCallback(async () => {
    if (!user || !pack) return;
    setIsPending(true);

    const emojiListKey = ['emoji-list', user.pubkey];
    // Optimistically toggle the `a` pack reference so the button flips
    // immediately. Snapshot for rollback on error.
    const snapshot = optimisticPatchEventTags(queryClient, emojiListKey, {
      kind: 10030,
      pubkey: user.pubkey,
      transform: (tags) => toggleTag(tags, 'a', packRef),
    });

    try {
      // Read-modify-write against the fresh list (never the query cache) so
      // a stale or missing cached list can't wipe the user's other packs.
      if (isAdded) {
        await removePack({ coord: packRef });
      } else {
        await addPack({ pubkey: event.pubkey, identifier: pack.identifier });
      }

      toast({
        title: isAdded
          ? intl.formatMessage({ id: 'emojiPack.removed', defaultMessage: 'Pack removed' })
          : intl.formatMessage({ id: 'emojiPack.added', defaultMessage: 'Pack added' }),
        description: isAdded
          ? intl.formatMessage({ id: 'emojiPack.removedDescription', defaultMessage: '"{name}" removed from your emoji collection.' }, { name: pack.name })
          : intl.formatMessage({ id: 'emojiPack.addedDescription', defaultMessage: '"{name}" added to your emoji collection!' }, { name: pack.name }),
      });
    } catch (error) {
      console.error('Failed to update emoji list:', error);
      rollbackEvent(queryClient, emojiListKey, snapshot);
      const { description, values } = describePublishError(error);
      toast({
        title: intl.formatMessage({ id: 'emojiPack.failedDescription', defaultMessage: 'Could not update your emoji collection.' }),
        description: intl.formatMessage(description, values),
        variant: 'destructive',
      });
    } finally {
      setIsPending(false);
    }
  }, [user, pack, event.pubkey, isAdded, packRef, addPack, removePack, queryClient, toast, intl]);

  if (!pack) return null;

  const showEmojis = expanded ? pack.emojis : pack.emojis.slice(0, PREVIEW_LIMIT);
  const remaining = expanded ? 0 : pack.emojis.length - PREVIEW_LIMIT;

  return (
    <div className="mt-3 space-y-3">
      {/* Pack header */}
      <div className="flex items-start gap-3">
        <FallbackImage
          gated
          src={pack.picture}
          alt={pack.name}
          className="size-12 rounded-lg object-cover shrink-0 border border-border-subtle"
          decoding="async"
        />
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-[15px] truncate">{pack.name}</h3>
          {pack.about && (
            <p className="text-sm text-muted-foreground line-clamp-2 mt-0.5">{pack.about}</p>
          )}
        </div>
      </div>

      {/* Emoji grid preview — one reveal for the whole pack when held */}
      {showEmojis.length > 0 && mediaGated && <MediaGate className="mt-0" />}
      {showEmojis.length > 0 && !mediaGated && (
        <div className="object-card p-3">
          <div className="flex flex-wrap gap-1.5">
            {showEmojis.map((emoji) => (
              <div
                key={emoji.shortcode}
                className="group relative"
                title={`:${emoji.shortcode}:`}
              >
                <CustomEmojiImg
                  name={emoji.shortcode}
                  url={emoji.url}
                  className="size-8 object-contain rounded transition-transform group-hover:scale-125"
                />
              </div>
            ))}
            {remaining > 0 && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setExpanded(true); }}
                className="flex items-center justify-center size-8 rounded bg-muted text-muted-foreground text-xs font-medium hover:bg-accent hover:text-accent-foreground transition-colors cursor-pointer"
              >
                +{remaining}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Action buttons */}
      <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
        {user && (
          <Button
            variant={isAdded ? 'secondary' : 'default'}
            size="sm"
            className={cn(
              'h-8 text-xs gap-1.5',
              isAdded && 'text-muted-foreground',
            )}
            disabled={isPending}
            onClick={handleTogglePack}
          >
            {isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : isAdded ? (
              <Check className="size-3.5" />
            ) : (
              <Plus className="size-3.5" />
            )}
            {isAdded
              ? <FormattedMessage id="emojiPack.addedButton" defaultMessage="Added" />
              : <FormattedMessage id="emojiPack.addToCollection" defaultMessage="Add to Collection" />}
          </Button>
        )}
        {isOwnPack && (
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5"
            onClick={() => setEditOpen(true)}
          >
            <Pencil className="size-3.5" />
            <FormattedMessage id="settings.feed.edit" defaultMessage="Edit" />
          </Button>
        )}
      </div>

      {/* Edit dialog (lazy loaded) */}
      {editOpen && (
        <Suspense fallback={null}>
          <EmojiPackDialog open={editOpen} onOpenChange={setEditOpen} editEvent={event} />
        </Suspense>
      )}
    </div>
  );
}
