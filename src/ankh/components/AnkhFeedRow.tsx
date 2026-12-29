import { memo } from 'react';

import { LazyFeedItem } from '@/components/LazyFeedItem';
import { cn } from '@/lib/utils';

import type { AnkhFeedItem } from '../hooks/useAnkhFeed';
import { AnkhFeedCard } from './AnkhRecordCard';

/** One row of a long feed: drawn when it's near the screen, and grown open if a refresh brought it. */
export const AnkhFeedRow = memo(function AnkhFeedRow({ item, initialInView, arrived }: { item: AnkhFeedItem; initialInView: boolean; arrived?: boolean }) {
  return (
    <div className={cn('grid grid-cols-[minmax(0,1fr)]', arrived && 'motion-safe:animate-feed-row-in')}>
      <div className={cn('min-h-0 min-w-0', arrived && 'overflow-hidden')}>
        <LazyFeedItem cacheKey={item.key} className="cv-feed-item" initialInView={initialInView}>
          <AnkhFeedCard item={item} highlight={arrived} />
        </LazyFeedItem>
      </div>
    </div>
  );
});
