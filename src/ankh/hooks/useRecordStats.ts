import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';

import { useExternalTally } from '@/hooks/useExternalReactions';
import { useEventStats } from '@/hooks/useTrending';

import { useAnkhStats, type Stats } from './useAnkhRecords';
import { useNostrCopy } from './useNostrCopies';

/** How many people did what with a record, on both networks. Nostr has no reposts of what isn't on it, but a copy is. */
export function useRecordStats(record: AnkhRecord): Stats {
  const uri = uriOf(record);
  const onAnkh = useAnkhStats(uri);
  const onNostr = useExternalTally(uri);
  const copy = useNostrCopy(record);
  // The copy's counts have the record's in them.
  const { data: ofBoth } = useEventStats(copy?.id, copy);
  if (copy) return { comments: ofBoth.replies, reposts: ofBoth.reposts, reactions: ofBoth.reactions };
  return {
    comments: onAnkh.comments + onNostr.comments,
    reposts: onAnkh.reposts,
    reactions: onAnkh.reactions + onNostr.reactions,
  };
}
