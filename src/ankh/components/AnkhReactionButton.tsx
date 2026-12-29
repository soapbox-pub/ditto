// Ditto's reaction button, for reactions that are Ankh records: to a record, or
// to anything else that Ditto shows, such as a Nostr event.

import { useMemo } from 'react';

import { ReactionButtonView } from '@/components/ReactionButtonView';

import { useAnkhUser } from '../hooks/useAnkh';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { useMine } from '../hooks/useAnkhRecords';
import { asReaction, type ReactionBody } from '../lib/bodies';
import type { SubjectSource } from '../lib/subject';
import { AnkhEmoji } from './AnkhEmoji';
import { askForAnkh } from './askForAnkh';

/** The first of a reaction's emoji, which is the one that Ditto shows. */
export function AnkhReactionEmoji({ body, className }: { body: ReactionBody; className?: string }) {
  const [first] = body.reactions;
  const emoji = body.emojis?.find((e) => e.cid === first);
  if (emoji) return <AnkhEmoji emoji={emoji} className={className} />;
  // A custom emoji's CID isn't something to read.
  return <span className="text-lg leading-none">{!first || first.startsWith('baf') ? '❓' : first}</span>;
}

interface AnkhReactionButtonProps {
  to: SubjectSource;
  reactionCount?: number;
  className?: string;
  filledHeart?: boolean;
  iconClassName?: string;
}

export function AnkhReactionButton({ to, ...view }: AnkhReactionButtonProps) {
  const { me } = useAnkhUser();
  const { about, react, customEmoji, attempt } = useAnkhActions();
  const subject = useMemo(() => about(to), [about, to]);
  const { reaction } = useMine(subject.uri);
  const mine = reaction && asReaction(reaction);

  return (
    <ReactionButtonView
      {...view}
      canReact={!!me}
      onBlocked={askForAnkh}
      hasReacted={!!mine}
      reaction={mine && <AnkhReactionEmoji body={mine} className="h-5 w-5 object-contain leading-none translate-y-px" />}
      onReact={(emoji, tag) => void attempt(async () => react(subject, tag ? await customEmoji(tag[1], tag[2]) : emoji, reaction))}
      onUnreact={() => void attempt(() => react(subject, undefined, reaction))}
    />
  );
}
