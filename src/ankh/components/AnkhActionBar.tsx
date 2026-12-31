// What a reader can do with an Ankh record: Ditto's row of buttons under a post.

import { uriOf, type AnkhRecord } from '@ankh/ref/record';
import { MessageCircle, MoreHorizontal } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useIntl } from 'react-intl';

import { AnimatedCount } from '@/components/AnimatedCount';
import { NostrExternalReactionButton } from '@/components/ExternalReactionButton';
import { RepostIcon } from '@/components/icons/RepostIcon';
import { ReplyComposeModal } from '@/components/ReplyComposeModal';
import { impactLight } from '@/lib/haptics';
import { cn } from '@/lib/utils';

import { useFrontProtocol } from '../hooks/useAnkh';
import { useRecordStats } from '../hooks/useRecordStats';
import { AnkhMoreMenu } from './AnkhMoreMenu';
import { AnkhReactionButton } from './AnkhReactionButton';
import { AnkhRepostMenu } from './AnkhRepostMenu';
import { askForAnkh } from './askForAnkh';

const BUTTON = 'flex items-center gap-1.5 p-2 rounded-full action-press text-muted-foreground can-hover:text-primary can-hover:bg-primary/10';

export function AnkhActionBar({ record, className, children }: { record: AnkhRecord; className?: string; children?: ReactNode }) {
  const intl = useIntl();
  // Nostr can answer and react to a record too, by its URI (NIP-22, NIP-25). The rest needs Ankh.
  const front = useFrontProtocol();
  const uri = uriOf(record);
  const stats = useRecordStats(uri);
  const [replying, setReplying] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [menu, setMenu] = useState(false);

  return (
    <>
      <div className={cn('flex items-center gap-5', className)} onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          title={intl.formatMessage({ id: 'postActionBar.reply', defaultMessage: 'Reply' })}
          className={BUTTON}
          onClick={() => {
            impactLight();
            if (front) setReplying(true);
            else askForAnkh();
          }}
        >
          <MessageCircle className="size-5" />
          <AnimatedCount value={stats.comments} className="text-sm" />
        </button>
        <AnkhRepostMenu of={record} onQuote={() => setQuoting(true)}>
          {(isReposted: boolean) => (
            <button
              type="button"
              className={cn('flex items-center gap-1.5 p-2 rounded-full action-press', isReposted ? 'text-accent can-hover:text-accent/80 can-hover:bg-accent/10' : 'text-muted-foreground can-hover:text-accent can-hover:bg-accent/10')}
              title={isReposted ? intl.formatMessage({ id: 'postActionBar.undoRepost', defaultMessage: 'Undo repost' }) : intl.formatMessage({ id: 'postActionBar.repost', defaultMessage: 'Repost' })}
            >
              <RepostIcon className="size-5" />
              <AnimatedCount value={stats.reposts} className="text-sm" />
            </button>
          )}
        </AnkhRepostMenu>
        {front === 'nostr'
          ? <NostrExternalReactionButton identifier={uri} count={stats.reactions} />
          : <AnkhReactionButton to={record} reactionCount={stats.reactions} />}
        {children}
        <button type="button" title={intl.formatMessage({ id: 'postActionBar.more', defaultMessage: 'More' })} className={BUTTON} onClick={() => setMenu(true)}>
          <MoreHorizontal className="size-5" />
        </button>
      </div>
      <AnkhMoreMenu record={record} open={menu} onOpenChange={setMenu} />
      <ReplyComposeModal event={record} open={replying} onOpenChange={setReplying} />
      <ReplyComposeModal quotedEvent={record} open={quoting} onOpenChange={setQuoting} />
    </>
  );
}
