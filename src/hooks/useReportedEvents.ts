import { useMemo } from 'react';
import { useNostr } from '@nostrify/react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { useCurrentUser } from '@/hooks/useCurrentUser';
import { parseReport, REPORT_KIND } from '@/lib/report';

const EMPTY = new Set<string>();

function reportedEventsKey(pubkey: string) {
  return ['reported-events', pubkey] as const;
}

/**
 * Ids of the posts the logged-in user has reported (their own kind 1984s
 * naming an `e` target). Reporting a post says you don't want to see it, so
 * these are hidden like muted posts, on every device.
 *
 * Reports of a whole account (only a `p` tag) aren't included: muting is how
 * you hide a person.
 */
export function useReportedEventIds(): Set<string> {
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const pubkey = user?.pubkey;

  const { data } = useQuery<string[]>({
    queryKey: reportedEventsKey(pubkey ?? ''),
    queryFn: async ({ signal }) => {
      if (!pubkey) return [];
      const events = await nostr.query(
        [{ kinds: [REPORT_KIND], authors: [pubkey], limit: 500 }],
        { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) },
      );
      const ids: string[] = [];
      for (const event of events) {
        if (event.pubkey !== pubkey) continue;
        const id = parseReport(event)?.event?.id;
        if (id) ids.push(id);
      }
      // Keep ids added since the last fetch (a report just sent may not have
      // reached the relay this read hit), so a refetch never un-hides a post.
      const previous = queryClient.getQueryData<string[]>(reportedEventsKey(pubkey)) ?? [];
      return [...new Set([...previous, ...ids])];
    },
    enabled: !!pubkey,
    staleTime: 10 * 60 * 1000,
  });

  return useMemo(() => (data && data.length > 0 ? new Set(data) : EMPTY), [data]);
}

/** Hide a post the user just reported, without waiting for a refetch. */
export function addReportedEvent(queryClient: QueryClient, pubkey: string, eventId: string): void {
  queryClient.setQueryData<string[]>(reportedEventsKey(pubkey), (old) =>
    old?.includes(eventId) ? old : [...(old ?? []), eventId],
  );
}
