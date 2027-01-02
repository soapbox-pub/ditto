// What was said on Nostr about Ankh records, which it names by their URIs
// (NIP-22 comments on NIP-73 identifiers).

import type { AnkhRecord } from '@ankh-protocol/ankh/record';
import { useMemo } from 'react';

import { useComments } from '@/hooks/useComments';
import { useAddrEvent, useEvent } from '@/hooks/useEvent';
import { useMuteFilter } from '@/hooks/useMuteFilter';
import { useReplies } from '@/hooks/useReplies';
import { nostrAnswersToAnkh } from '@/lib/replyTree';

import { asComment } from '../lib/bodies';
import { externalOfUri, nostrTargetOf } from '../lib/subject';
import { useNostrVersion } from './useNostrCopies';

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

  // Most on Nostr know only the same post there, if there is one.
  const version = useNostrVersion(record);
  const toVersion = useReplies(version?.id);

  const events = useMemo(() => {
    const all = [...(direct.data?.allComments ?? []), ...(thread.data?.allComments ?? []), ...(toVersion.data ?? [])];
    return [...new Map(all.map((e) => [e.id, e])).values()].filter((e) => !isMuted(e));
  }, [direct.data, thread.data, toVersion.data, isMuted]);
  const nodes = useMemo(() => nostrAnswersToAnkh(events, version?.id), [events, version?.id]);

  return {
    events,
    nodes,
    /** The same post on Nostr. */
    version,
    isLoading: direct.isLoading || thread.isLoading || toVersion.isLoading,
    refetch: () => Promise.all([direct.refetch(), ...(first ? [thread.refetch()] : []), ...(version ? [toVersion.refetch()] : [])]),
  };
}
