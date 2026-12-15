import { useCallback } from 'react';
import { useNostr } from '@nostrify/react';
import { useQuery } from '@tanstack/react-query';
import type { NostrEvent } from '@nostrify/nostrify';

import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useFollowList } from '@/hooks/useFollowActions';
import { getContentWarning } from '@/lib/contentWarning';
import { parseReport, REPORT_KIND, type ReportType } from '@/lib/report';
import type { ContentWarningPolicy } from '@/contexts/AppContext';

/** How far back to look for reports by people you follow. */
const LOOKBACK_SECONDS = 30 * 24 * 60 * 60;

/** A post reported by people the user follows. */
export interface FollowReport {
  /** Who reported it, most recent first. */
  reporters: string[];
  /** The most recent report's type, when it's one of the NIP-56 values. */
  type?: ReportType;
  /** The most recent report's raw type string. */
  rawType?: string;
}

type FollowReportMap = Record<string, FollowReport>;

/**
 * Recent reports of posts by the people the user follows, keyed by the
 * reported event id. Only fetched when the opt-in "blur posts people you
 * follow reported" setting is on.
 */
function useFollowReportMap(): FollowReportMap | undefined {
  const { nostr } = useNostr();
  const { config } = useAppContext();
  const { user } = useCurrentUser();
  const { data: followList } = useFollowList();

  const enabled = config.blurFollowReported === true && !!user;
  const follows = followList?.pubkeys;

  const { data } = useQuery<FollowReportMap>({
    // The contact list's id changes whenever the follows do.
    queryKey: ['follow-reports', user?.pubkey ?? '', followList?.event?.id ?? ''],
    queryFn: async ({ signal }) => {
      const authors = (follows ?? []).filter((pubkey) => pubkey !== user?.pubkey);
      if (authors.length === 0) return {};
      const events = await nostr.query(
        [{
          kinds: [REPORT_KIND],
          authors,
          since: Math.floor(Date.now() / 1000) - LOOKBACK_SECONDS,
          limit: 1000,
        }],
        { signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) },
      );

      const authorSet = new Set(authors);
      const map: FollowReportMap = {};
      for (const event of [...events].sort((a, b) => b.created_at - a.created_at)) {
        // Relays aren't trusted to honor `authors`.
        if (!authorSet.has(event.pubkey)) continue;
        const report = parseReport(event);
        const id = report?.event?.id;
        if (!report || !id) continue;
        const entry = map[id];
        if (!entry) {
          map[id] = { reporters: [event.pubkey], type: report.type, rawType: report.rawType };
        } else if (!entry.reporters.includes(event.pubkey)) {
          entry.reporters.push(event.pubkey);
        }
      }
      return map;
    },
    enabled: enabled && !!follows,
    staleTime: 5 * 60 * 1000,
  });

  return enabled ? data : undefined;
}

export interface ContentWarningState {
  /**
   * The author's own warning (NIP-36 tag or a sensitive hashtag): the reason,
   * or `''` when they gave none. Undefined when the author didn't mark it.
   */
  reason?: string;
  /** Set when people the user follows reported the post (opt-in). */
  report?: FollowReport;
  /** What to do with the post. */
  policy: ContentWarningPolicy;
}

/**
 * A stable function telling whether an event should be guarded, and how: the
 * author's content warning, and — when the user opted in — reports by people
 * they follow. It returns undefined when neither applies. For filtering lists;
 * a single card uses {@link useContentWarningState}.
 *
 * A follow report blurs even under the "Always show" policy (turning the
 * setting on asked for exactly that), and hides under "Hide completely".
 * Your own posts are never treated as reported.
 */
export function useContentWarningOf(): (event: NostrEvent) => ContentWarningState | undefined {
  const { config } = useAppContext();
  const { user } = useCurrentUser();
  const map = useFollowReportMap();
  const selfPubkey = user?.pubkey;
  const policy = config.contentWarningPolicy;

  return useCallback((event: NostrEvent) => {
    const report = map && event.pubkey !== selfPubkey ? map[event.id] : undefined;
    const reason = getContentWarning(event);
    if (reason === undefined && !report) return undefined;
    return { reason, report, policy: report && policy === 'show' ? 'blur' : policy };
  }, [map, selfPubkey, policy]);
}

/** {@link useContentWarningOf} for one event. */
export function useContentWarningState(event: NostrEvent): ContentWarningState | undefined {
  return useContentWarningOf()(event);
}
