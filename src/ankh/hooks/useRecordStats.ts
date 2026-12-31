import { useExternalTally } from '@/hooks/useExternalReactions';

import { useAnkhStats, type Stats } from './useAnkhRecords';

/** How many people did what with a record, on both networks. Nostr has no reposts of what isn't on it. */
export function useRecordStats(uri: string): Stats {
  const onAnkh = useAnkhStats(uri);
  const onNostr = useExternalTally(uri);
  return {
    comments: onAnkh.comments + onNostr.comments,
    reposts: onAnkh.reposts,
    reactions: onAnkh.reactions + onNostr.reactions,
  };
}
