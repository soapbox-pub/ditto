import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { NewPostsPill } from '@/components/NewPostsPill';
import { PullToRefresh } from '@/components/PullToRefresh';
import { Button } from '@/components/ui/button';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { prefersReducedMotion } from '@/lib/motion';

import { AnkhEngineError } from '../engine';
import type { useAnkhArrivals, useAnkhFeed } from '../hooks/useAnkhFeed';
import { describeAnkhError } from '../lib/errors';
import { AnkhFeedRow } from './AnkhFeedRow';
import { AnkhCardSkeleton } from './AnkhRecordCard';

interface AnkhFeedListProps {
  feed: ReturnType<typeof useAnkhFeed>;
  empty: ReactNode;
  arrivals?: ReturnType<typeof useAnkhArrivals>;
  /** Whether the page that it's on is pulled to refresh as a whole. */
  isRefreshedByPage?: boolean;
}

/** A feed of only Ankh records, with its loading, empty and failed states. */
export function AnkhFeedList({ feed, empty, arrivals, isRefreshedByPage }: AnkhFeedListProps) {
  const intl = useIntl();
  const { items, isLoading, isError, error, refetch, isFetchNextPageError } = feed;
  const { scrollRef } = useInfiniteScroll({
    hasNextPage: feed.hasNextPage && !isFetchNextPageError,
    isFetchingNextPage: feed.isFetchingNextPage,
    fetchNextPage: () => void feed.fetchNextPage(),
    pageCount: feed.data?.pages.length,
  });
  if (isLoading) return <>{Array.from({ length: 5 }, (_, i) => <AnkhCardSkeleton key={i} />)}</>;
  const refresh = async () => {
    arrivals?.reset();
    await refetch();
  };
  const list = (
    <>
      {arrivals && (
        <NewPostsPill
          count={arrivals.count}
          onClick={() => {
            window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
            void refresh();
          }}
        />
      )}
      {items.map((item, i) => <AnkhFeedRow key={item.key} item={item} initialInView={i < 10} />)}
      {items.length === 0 && !feed.hasNextPage && (
        <div className="px-8 py-16 text-center text-muted-foreground">
          {!isError ? empty : error instanceof AnkhEngineError && error.code === 'outdated'
            ? describeAnkhError(intl, error)
            : <FormattedMessage id="ankh.feed.failed" defaultMessage="Your Ankh relays aren't answering." />}
        </div>
      )}
      {(isError || isFetchNextPageError) && (
        <div className="py-4 text-center">
          <Button variant="outline" size="sm" className="rounded-full" onClick={() => void (isFetchNextPageError ? feed.fetchNextPage() : refetch())}>
            <FormattedMessage id="ankh.feed.retry" defaultMessage="Try again" />
          </Button>
        </div>
      )}
      <div ref={scrollRef} className="py-2">{feed.isFetchingNextPage && <AnkhCardSkeleton />}</div>
    </>
  );
  return isRefreshedByPage ? list : <PullToRefresh onRefresh={refresh}>{list}</PullToRefresh>;
}
