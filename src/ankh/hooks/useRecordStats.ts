import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';

import { useExternalTally } from '@/hooks/useExternalReactions';
import { useEventStats } from '@/hooks/useTrending';

import { useAnkhStats, type Stats } from './useAnkhRecords';
import { useNostrVersion } from './useNostrCopies';

/** How many people did what with a record, on both networks. Nostr has no reposts of what isn't on it, but the same post may be. */
export function useRecordStats(record: AnkhRecord): Stats {
  const uri = uriOf(record);
  const onAnkh = useAnkhStats(uri);
  const onNostr = useExternalTally(uri);
  const version = useNostrVersion(record);
  // The counts of the same post on Nostr have the record's in them.
  const { data: ofBoth } = useEventStats(version?.id, version, uri);
  if (version) return { comments: ofBoth.replies, reposts: ofBoth.reposts, reactions: ofBoth.reactions };
  return {
    comments: onAnkh.comments + onNostr.comments,
    reposts: onAnkh.reposts,
    reactions: onAnkh.reactions + onNostr.reactions,
  };
}
