import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNostr } from '@nostrify/react';
import { useNostrPublish } from '@/hooks/useNostrPublish';
import { rebroadcastEvent } from '@/lib/rebroadcastEvent';
import { stepExternalTally } from '@/hooks/useExternalReactions';
import { insertReplyIntoThreads } from '@/lib/insertReply';
import { commentTags, isEvent, type CommentTarget } from '@/lib/commentTags';

interface PostCommentParams {
  root: CommentTarget; // The root event to comment on
  reply?: CommentTarget; // Optional reply to another comment
  content: string;
  tags?: string[][]; // Additional tags (hashtags, mentions, imeta, etc.)
  /** Comment kind: 1111 (text, the default) or 1244 for a NIP-A0 voice comment. */
  kind?: number;
  /**
   * Pre-built uppercase root-scope tags, used verbatim instead of deriving them
   * from `root`. Set when replying to a NIP-22 comment: the parent already
   * carries the thread root, so its root scope is copied forward unchanged
   * rather than reconstructed. `root` is still used for cache/rebroadcast
   * bookkeeping.
   */
  rootTags?: string[][];
}

/**
 * Post a NIP-22 comment (kind 1111, or 1244 for voice) on an event.
 *
 * Ditto publishes every reply this way, kind 1 notes included — see the NIP-22
 * section of NIP.md for why it diverges from NIP-10 there.
 */
export function usePostComment() {
  const { nostr } = useNostr();
  const { mutateAsync: publishEvent } = useNostrPublish();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ root, reply, content, tags: extraTags, rootTags, kind = 1111 }: PostCommentParams) => {
      const tags = commentTags({ root, reply, rootTags, tags: extraTags });

      const event = await publishEvent({
        kind,
        content,
        tags,
      });

      // Rebroadcast the original event(s) alongside the comment (best-effort).
      // Only Nostr events (not URLs or NIP-73 identifiers) can be rebroadcast.
      if (reply && typeof reply !== 'string' && !(reply instanceof URL)) {
        rebroadcastEvent(nostr, reply);
      }
      if (typeof root !== 'string' && !(root instanceof URL)) {
        rebroadcastEvent(nostr, root);
      }

      return event;
    },
    onSuccess: (event, { root, reply = root }) => {
      // Show the comment immediately instead of refetching, which would race
      // the relay's write→read indexing and come back without it.
      insertReplyIntoThreads(queryClient, event, root);
      if (!isEvent(reply)) stepExternalTally(queryClient, reply.toString(), { comments: 1 });
    },
  });
}
