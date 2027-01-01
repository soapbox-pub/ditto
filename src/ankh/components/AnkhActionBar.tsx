// What a reader can do with an Ankh record: Ditto's row of buttons under a post.

import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { MessageCircle, MoreHorizontal } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useIntl } from 'react-intl';

import { AnimatedCount } from '@/components/AnimatedCount';
import { NostrExternalReactionButton } from '@/components/ExternalReactionButton';
import { RepostIcon } from '@/components/icons/RepostIcon';
import { NoteMoreMenu } from '@/components/NoteMoreMenu';
import { ReactionButton } from '@/components/ReactionButton';
import { ReplyComposeModal } from '@/components/ReplyComposeModal';
import { RepostMenu } from '@/components/RepostMenu';
import { impactLight } from '@/lib/haptics';
import { cn } from '@/lib/utils';

import { useAnkhUser, useFrontProtocol } from '../hooks/useAnkh';
import { useNostrVersion } from '../hooks/useNostrCopies';
import { useRecordStats } from '../hooks/useRecordStats';
import { AnkhMoreMenu } from './AnkhMoreMenu';
import { AnkhReactionButton } from './AnkhReactionButton';
import { AnkhRepostMenu } from './AnkhRepostMenu';
import { askForAnkh } from './askForAnkh';

const BUTTON = 'flex items-center gap-1.5 p-2 rounded-full action-press text-muted-foreground can-hover:text-primary can-hover:bg-primary/10';

export function AnkhActionBar({ record, className, children }: { record: AnkhRecord; className?: string; children?: ReactNode }) {
  const intl = useIntl();
  // Whoever has Nostr in front acts on the same post there, if there is one, and otherwise on Ankh, if they're on it.
  // Nostr can also answer and react to a record by its URI (NIP-22, NIP-25), but nothing else.
  const front = useFrontProtocol();
  const { me } = useAnkhUser();
  const version = useNostrVersion(record);
  const onNostr = front === 'nostr' ? version : undefined;
  const stats = useRecordStats(record);
  const [replying, setReplying] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [menu, setMenu] = useState(false);

  const repostButton = (isReposted: boolean) => (
    <button
      type="button"
      className={cn('flex items-center gap-1.5 p-2 rounded-full action-press', isReposted ? 'text-accent can-hover:text-accent/80 can-hover:bg-accent/10' : 'text-muted-foreground can-hover:text-accent can-hover:bg-accent/10')}
      title={isReposted ? intl.formatMessage({ id: 'postActionBar.undoRepost', defaultMessage: 'Undo repost' }) : intl.formatMessage({ id: 'postActionBar.repost', defaultMessage: 'Repost' })}
    >
      <RepostIcon className="size-5" />
      <AnimatedCount value={stats.reposts} className="text-sm" />
    </button>
  );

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
        {onNostr
          ? <RepostMenu event={onNostr}>{repostButton}</RepostMenu>
          : <AnkhRepostMenu of={record} onQuote={() => setQuoting(true)}>{repostButton}</AnkhRepostMenu>}
        {onNostr
          ? <ReactionButton reactedEvent={onNostr} reactionCount={stats.reactions} />
          : front === 'nostr' && !me
            ? <NostrExternalReactionButton identifier={uriOf(record)} count={stats.reactions} />
            : <AnkhReactionButton to={record} reactionCount={stats.reactions} />}
        {children}
        <button type="button" title={intl.formatMessage({ id: 'postActionBar.more', defaultMessage: 'More' })} className={BUTTON} onClick={() => setMenu(true)}>
          <MoreHorizontal className="size-5" />
        </button>
      </div>
      {onNostr && !me
        ? <NoteMoreMenu event={onNostr} open={menu} onOpenChange={setMenu} />
        : <AnkhMoreMenu record={record} open={menu} onOpenChange={setMenu} />}
      <ReplyComposeModal event={record} open={replying} onOpenChange={setReplying} />
      <ReplyComposeModal quotedEvent={record} open={quoting} onOpenChange={setQuoting} />
    </>
  );
}
