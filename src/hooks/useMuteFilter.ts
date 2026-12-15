import { useCallback, useMemo } from 'react';
import type { NostrEvent } from '@nostrify/nostrify';

import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useFollowList } from '@/hooks/useFollowActions';
import { useMuteList, type MuteListItem } from '@/hooks/useMuteList';
import { useProfileWordMutes } from '@/hooks/useProfileWordMutes';
import { useReportedEventIds } from '@/hooks/useReportedEvents';
import { createMuteMatcher, muteAuthor } from '@/lib/muteHelpers';

export interface UseMuteFilterReturn {
  /** Raw mute list items (same as `useMuteList().muteItems`). */
  muteItems: MuteListItem[];
  /**
   * Whether an event should be hidden by the user's mute list.
   * Muted hashtags and words are never applied to the current user's own
   * posts. When the `exemptFollowsFromFilters` setting is enabled, they are
   * likewise not applied to accounts the user follows — explicit pubkey and
   * thread mutes still are. When `muteWordsInProfiles` is enabled, events by
   * an author whose loaded profile contains a muted word are hidden too.
   * Posts the user reported are always hidden.
   */
  isMuted: (event: NostrEvent) => boolean;
  /**
   * Whether `event` is a muted thread or a reply inside one — for checking
   * the post a reaction, repost, or zap targets.
   */
  isInMutedThread: (event: NostrEvent) => boolean;
  /**
   * Whether the user reported `event`. Reported posts are hidden too
   * (`isMuted` is true for them); this tells the two apart for copy.
   */
  isReported: (event: NostrEvent) => boolean;
}

/**
 * Mute-list event filter that honors the "Don't filter people you follow"
 * setting (`config.exemptFollowsFromFilters`) and the "Check profiles for
 * muted words" setting (`config.muteWordsInProfiles`).
 *
 * Prefer this over calling `isEventMuted(event, muteItems)` directly so the
 * follow exemption is applied consistently across feeds, threads, and guards.
 */
export function useMuteFilter(): UseMuteFilterReturn {
  const { config } = useAppContext();
  const { user } = useCurrentUser();
  const { muteItems } = useMuteList();
  const { data: followList } = useFollowList();

  const exemptFollows = config.exemptFollowsFromFilters === true;
  const followPubkeys = followList?.pubkeys;

  // Only materialize the follow set when the exemption is on, so the returned
  // callback (and everything memoized on it) is unaffected otherwise.
  const exemptPubkeys = useMemo(() => {
    if (!exemptFollows || !followPubkeys?.length) return undefined;
    return new Set(followPubkeys);
  }, [exemptFollows, followPubkeys]);

  const matcher = useMemo(() => createMuteMatcher(muteItems), [muteItems]);
  const profileMutedAuthors = useProfileWordMutes(
    config.muteWordsInProfiles === true ? matcher.wordsKey : '',
  );

  const selfPubkey = user?.pubkey;
  const reportedIds = useReportedEventIds();

  const isReported = useCallback(
    (event: NostrEvent): boolean => reportedIds.has(event.id),
    [reportedIds],
  );

  const isMuted = useCallback((event: NostrEvent): boolean => {
    if (reportedIds.has(event.id)) return true;
    if (muteItems.length === 0) return false;
    // A zap is judged by its sender, not the wallet service that signed it.
    const author = muteAuthor(event);
    const skipContentMutes = author === selfPubkey ||
      exemptPubkeys?.has(author) === true;
    if (matcher.isMuted(event, { skipContentMutes })) return true;
    return !skipContentMutes && profileMutedAuthors.has(author);
  }, [reportedIds, muteItems, matcher, exemptPubkeys, selfPubkey, profileMutedAuthors]);

  return { muteItems, isMuted, isInMutedThread: matcher.inMutedThread, isReported };
}
