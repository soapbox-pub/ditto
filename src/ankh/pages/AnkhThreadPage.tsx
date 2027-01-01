import { useMemo } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { PostDetailShell } from '@/components/PostDetailShell';
import { PullToRefresh } from '@/components/PullToRefresh';
import { ThreadedReplyList } from '@/components/ThreadedReplyList';
import { useLayoutOptions } from '@/contexts/LayoutContext';
import { useAppContext } from '@/hooks/useAppContext';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import { useThreadFocus } from '@/hooks/useThreadFocus';
import { withAnkhReplies, withPair } from '@/lib/replyTree';
import { cn } from '@/lib/utils';

import { AnkhAncestorsOf } from '../components/AnkhAncestors';
import { useAnkhName } from '../components/AnkhPerson';
import { AnkhCardSkeleton, AnkhFocusedRecord } from '../components/AnkhRecordCard';
import { useAnkhRecord } from '../hooks/useAnkhRecords';
import { useAnkhThreadOfBoth } from '../hooks/useAnkhThread';
import { useNostrAnswers } from '../hooks/useNostrAnswers';
import { useCopiesAmong } from '../hooks/useNostrCopies';
import { asComment } from '../lib/bodies';
import { nostrEventUri } from '../lib/subject';

export function AnkhThreadPage({ uri, relays }: { uri: string; relays: string[] }) {
  const intl = useIntl();
  const { config } = useAppContext();
  const { data: record, isLoading, refetch } = useAnkhRecord(uri, relays);
  const name = useAnkhName(record?.author);
  const onNostr = useNostrAnswers(uri, record);
  const versionUri = onNostr.version && nostrEventUri(onNostr.version.id);
  const thread = useAnkhThreadOfBoth(uri, versionUri, relays);
  const among = useCopiesAmong(onNostr.events, thread.comments);
  const copies = useMemo(() => withPair(among, versionUri, uri), [among, versionUri, uri]);
  const replies = useMemo(() => withAnkhReplies(uri, onNostr.nodes, thread.comments, copies), [uri, onNostr.nodes, thread.comments, copies]);
  const comment = record ? asComment(record) : undefined;
  const title = record ? intl.formatMessage({ id: 'ankh.thread.title', defaultMessage: 'Post by {name}' }, { name }) : intl.formatMessage({ id: 'ankh.thread.untitled', defaultMessage: 'Post' });

  useSeoMeta({ title: `${title} | ${config.appName}`, description: typeof record?.body.content === 'string' ? record.body.content.slice(0, 200) : undefined });
  useLayoutOptions({ showFAB: false });

  const { focusedPostRef, ancestorRef } = useThreadFocus<HTMLDivElement>(comment?.parent);

  return (
    <PostDetailShell>
      <PullToRefresh onRefresh={async () => void (await Promise.all([refetch(), thread.refetch(), onNostr.refetch()]))}>
        {isLoading ? <AnkhCardSkeleton /> : !record ? (
          <p className="px-8 py-16 text-center text-muted-foreground"><FormattedMessage id="ankh.card.missing" defaultMessage="This isn't on your relays, or was deleted." /></p>
        ) : (
          <>
            <div ref={ancestorRef}><AnkhAncestorsOf record={record} /></div>
            <div className={cn(comment && 'min-h-thread-focus')}>
              <div ref={focusedPostRef}><AnkhFocusedRecord record={record} /></div>
              {thread.isLoading ? <AnkhCardSkeleton /> : <ThreadedReplyList roots={replies} />}
              {!thread.isLoading && !onNostr.isLoading && replies.length === 0 && !comment && (
                <p className="py-12 text-center text-muted-foreground text-sm"><FormattedMessage id="postDetail.noReplies" defaultMessage="No replies yet. Be the first to reply!" /></p>
              )}
            </div>
          </>
        )}
      </PullToRefresh>
    </PostDetailShell>
  );
}
