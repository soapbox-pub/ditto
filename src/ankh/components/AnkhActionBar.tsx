// What a reader can do with an Ankh record: Ditto's row of buttons under a post.

import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { useState, type ReactNode } from 'react';

import { MoreButton, ReplyButton, RepostButton } from '@/components/ActionButtons';
import { NostrExternalReactionButton } from '@/components/ExternalReactionButton';
import { NoteMoreMenu } from '@/components/NoteMoreMenu';
import { ReactionButton } from '@/components/ReactionButton';
import { ReplyComposeModal } from '@/components/ReplyComposeModal';
import { RepostMenu } from '@/components/RepostMenu';
import { cn } from '@/lib/utils';

import { useAnkhUser, useFrontProtocol } from '../hooks/useAnkh';
import { useNostrVersion } from '../hooks/useNostrCopies';
import { useRecordStats } from '../hooks/useRecordStats';
import { AnkhMoreMenu } from './AnkhMoreMenu';
import { AnkhReactionButton } from './AnkhReactionButton';
import { AnkhRepostMenu } from './AnkhRepostMenu';
import { askForAnkh } from './askForAnkh';

export function AnkhActionBar({ record, className, children }: { record: AnkhRecord; className?: string; children?: ReactNode }) {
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

  const repostButton = (isReposted: boolean) => <RepostButton isReposted={isReposted} count={stats.reposts} />;

  return (
    <>
      <div className={cn('flex items-center gap-5', className)} onClick={(e) => e.stopPropagation()}>
        <ReplyButton count={stats.comments} onPress={() => (front ? setReplying(true) : askForAnkh())} />
        {onNostr
          ? <RepostMenu event={onNostr}>{repostButton}</RepostMenu>
          : <AnkhRepostMenu of={record} onQuote={() => setQuoting(true)}>{repostButton}</AnkhRepostMenu>}
        {onNostr
          ? <ReactionButton reactedEvent={onNostr} reactionCount={stats.reactions} />
          : front === 'nostr' && !me
            ? <NostrExternalReactionButton identifier={uriOf(record)} count={stats.reactions} />
            : <AnkhReactionButton to={record} reactionCount={stats.reactions} />}
        {children}
        <MoreButton onPress={() => setMenu(true)} />
      </div>
      {onNostr && !me
        ? <NoteMoreMenu event={onNostr} open={menu} onOpenChange={setMenu} />
        : <AnkhMoreMenu record={record} open={menu} onOpenChange={setMenu} />}
      <ReplyComposeModal event={record} open={replying} onOpenChange={setReplying} />
      <ReplyComposeModal quotedEvent={record} open={quoting} onOpenChange={setQuoting} />
    </>
  );
}
