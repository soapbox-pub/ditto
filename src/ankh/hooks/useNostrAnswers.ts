// What was said on Nostr about Ankh records, which it names by their URIs
// (NIP-22 comments on NIP-73 identifiers).

import type { AnkhRecord } from '@ankh/ref/record';
import { useMemo } from 'react';

import { useComments } from '@/hooks/useComments';
import { useAddrEvent, useEvent } from '@/hooks/useEvent';
import { useMuteFilter } from '@/hooks/useMuteFilter';
import { nostrAnswersToAnkh } from '@/lib/replyTree';

import { asComment } from '../lib/bodies';
import { externalOfUri, nostrTargetOf } from '../lib/subject';

const LIMIT = 500;

/**
 * The Nostr comments in a record's thread. Nostr asks for them by the first of
 * the thread, which may be on Nostr itself, so there may be others than those
 * below the record: `withAnkhReplies` leaves them out.
 */
export function useNostrAnswers(uri: string, record: AnkhRecord | null | undefined) {
  const { isMuted } = useMuteFilter();
  const comment = record ? asComment(record) : undefined;
  const first = comment && (comment.ancestors[0] ?? comment.parent);
  const target = nostrTargetOf(first);
  const byId = useEvent(target?.type === 'event' ? target.id : undefined);
  const byAddr = useAddrEvent(target?.type === 'addr' ? target.addr : target?.type === 'person' ? { kind: 0, pubkey: target.pubkey, identifier: '' } : undefined);
  const event = (target?.type === 'event' ? byId : byAddr).data;
  const itself = useMemo(() => new URL(uri), [uri]);
  const elsewhere = useMemo(() => (first ? externalOfUri(first) : undefined), [first]);

  const direct = useComments(itself, LIMIT);
  const thread = useComments(target ? event ?? undefined : elsewhere, LIMIT);

  const nodes = useMemo(() => {
    const events = [...(direct.data?.allComments ?? []), ...(thread.data?.allComments ?? [])];
    return nostrAnswersToAnkh([...new Map(events.map((e) => [e.id, e])).values()].filter((e) => !isMuted(e)));
  }, [direct.data, thread.data, isMuted]);

  return {
    nodes,
    isLoading: direct.isLoading || thread.isLoading,
    refetch: () => Promise.all([direct.refetch(), ...(first ? [thread.refetch()] : [])]),
  };
}
