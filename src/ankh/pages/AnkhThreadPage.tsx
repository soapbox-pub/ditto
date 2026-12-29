import { useMemo } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { ExternalContentPreview, ProfilePreview } from '@/components/ExternalContentHeader';
import { NoteCard } from '@/components/NoteCard';
import { MissingAncestor, PostDetailShell } from '@/components/PostDetailShell';
import { PullToRefresh } from '@/components/PullToRefresh';
import { ThreadedReplyList } from '@/components/ThreadedReplyList';
import { useLayoutOptions } from '@/contexts/LayoutContext';
import { useAppContext } from '@/hooks/useAppContext';
import { useAddrEvent, useEvent } from '@/hooks/useEvent';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import { useThreadFocus } from '@/hooks/useThreadFocus';
import { withAnkhReplies } from '@/lib/replyTree';
import { cn } from '@/lib/utils';

import { useAnkhName } from '../components/AnkhPerson';
import { AnkhCardSkeleton, AnkhFocusedRecord, AnkhRecordCard } from '../components/AnkhRecordCard';
import { useAnkhRecord } from '../hooks/useAnkhRecords';
import { useAnkhThread } from '../hooks/useAnkhThread';
import { asComment, hintsFor } from '../lib/bodies';
import { ankhPath } from '../lib/paths';
import { nostrTargetOf, type NostrTarget } from '../lib/subject';

/** The answers above what's being read. Farther up is a click away. */
const MOST_ANCESTORS = 8;

function NostrAncestor({ uri, target }: { uri: string; target: Exclude<NostrTarget, { type: 'person' }> }) {
  const byId = useEvent(target.type === 'event' ? target.id : undefined);
  const byAddr = useAddrEvent(target.type === 'addr' ? target.addr : undefined);
  const { data: event, isLoading } = target.type === 'event' ? byId : byAddr;
  if (isLoading) return <AnkhCardSkeleton threaded />;
  return event ? <NoteCard event={event} threaded /> : <MissingAncestor to={`/${uri.slice('nostr:'.length)}`} />;
}

/** Something that what's being read answers, on whichever network it is. */
function Ancestor({ uri, hints }: { uri: string; hints: string[] }) {
  const { data: record, isLoading } = useAnkhRecord(uri, hints);
  const target = nostrTargetOf(uri);
  if (target?.type === 'person') return <ProfilePreview pubkey={target.pubkey} />;
  if (target) return <NostrAncestor uri={uri} target={target} />;
  if (!uri.startsWith('ankh:')) return <ExternalContentPreview identifier={uri.replace(/^urn:(?=isbn:)/, '')} />;
  if (isLoading) return <AnkhCardSkeleton threaded />;
  return record ? <AnkhRecordCard record={record} threaded /> : <MissingAncestor to={ankhPath(uri)} />;
}

export function AnkhThreadPage({ uri, relays }: { uri: string; relays: string[] }) {
  const intl = useIntl();
  const { config } = useAppContext();
  const { data: record, isLoading, refetch } = useAnkhRecord(uri, relays);
  const name = useAnkhName(record?.author);
  const thread = useAnkhThread(uri, relays);
  const replies = useMemo(() => withAnkhReplies(uri, [], thread.comments), [uri, thread.comments]);
  const comment = record ? asComment(record) : undefined;
  const ancestors = comment ? [...new Set([...comment.ancestors, comment.parent])].slice(-MOST_ANCESTORS) : [];
  const title = record ? intl.formatMessage({ id: 'ankh.thread.title', defaultMessage: 'Post by {name}' }, { name }) : intl.formatMessage({ id: 'ankh.thread.untitled', defaultMessage: 'Post' });

  useSeoMeta({ title: `${title} | ${config.appName}`, description: typeof record?.body.content === 'string' ? record.body.content.slice(0, 200) : undefined });
  useLayoutOptions({ showFAB: false });

  const { focusedPostRef, ancestorRef } = useThreadFocus<HTMLDivElement>(comment?.parent);

  return (
    <PostDetailShell>
      <PullToRefresh onRefresh={async () => void (await Promise.all([refetch(), thread.refetch()]))}>
        {isLoading ? <AnkhCardSkeleton /> : !record ? (
          <p className="px-8 py-16 text-center text-muted-foreground"><FormattedMessage id="ankh.card.missing" defaultMessage="This isn't on your relays, or was deleted." /></p>
        ) : (
          <>
            <div ref={ancestorRef}>{ancestors.map((a) => <Ancestor key={a} uri={a} hints={hintsFor(record, a)} />)}</div>
            <div className={cn(ancestors.length > 0 && 'min-h-thread-focus')}>
              <div ref={focusedPostRef}><AnkhFocusedRecord record={record} /></div>
              {thread.isLoading ? <AnkhCardSkeleton /> : <ThreadedReplyList roots={replies} />}
              {!thread.isLoading && replies.length === 0 && !comment && (
                <p className="py-12 text-center text-muted-foreground text-sm"><FormattedMessage id="postDetail.noReplies" defaultMessage="No replies yet. Be the first to reply!" /></p>
              )}
            </div>
          </>
        )}
      </PullToRefresh>
    </PostDetailShell>
  );
}
