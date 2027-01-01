import type { ReactNode } from 'react';
import { FormattedMessage, type MessageDescriptor } from 'react-intl';

import { cn } from '@/lib/utils';

/** The most faces in a row, before the rest are only counted. */
const MOST_FACES = 5;

/** Someone who did what a notification says. */
export interface NotificationActor {
  key: string;
  avatar: ReactNode;
  /** Their name, which leads to them. */
  name: ReactNode;
}

/** Someone's reaction to something of the reader's, or repost of it. */
export interface NotificationReaction extends NotificationActor {
  /** Milliseconds. */
  time: number;
  icon: ReactNode;
  /** Its own page. */
  to: string;
}

interface NotificationRowProps {
  /** Whether the reader hadn't seen it before they came here. */
  isNew: boolean;
  icon: ReactNode;
  /** The newest first. */
  actors: readonly NotificationActor[];
  /** What they did, which comes after their names. */
  action: ReactNode;
  /** What they wrote, or what they did it to. */
  children?: ReactNode;
}

/** One notification, from either network or both. */
export function NotificationRow({ isNew, icon, actors, action, children }: NotificationRowProps) {
  const [first, second] = actors;
  const what = (
    <>
      <span className="flex size-4 shrink-0 items-center justify-center text-base leading-none">{icon}</span>
      {actors.length === 1 ? first.name : (
        <span className="font-medium min-w-0 truncate">
          {actors.length === 2
            ? <FormattedMessage id="notifications.subject.two" defaultMessage="{first} and {second}" values={{ first: first.name, second: second.name }} />
            : <FormattedMessage id="notifications.subject.many" defaultMessage="{first} and {count, plural, one {# other} other {# others}}" values={{ first: first.name, count: actors.length - 1 }} />}
        </span>
      )}
      <span className="text-muted-foreground shrink-0">{action}</span>
    </>
  );
  return (
    <div className={cn('relative border-b border-border-subtle', isNew && 'bg-primary/5')}>
      {isNew && <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary z-10" />}
      {actors.length === 1 ? (
        <div className={cn('px-4 pt-3', !children && 'pb-1')}>
          <div className="flex items-center gap-2 text-sm mb-2">{what}</div>
        </div>
      ) : (
        <div className="flex flex-col gap-2 px-4 pt-3 pb-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {actors.slice(0, MOST_FACES).map(({ key, avatar }) => <div key={key} className="shrink-0">{avatar}</div>)}
            {actors.length > MOST_FACES && (
              <span className="text-xs text-muted-foreground font-medium pl-0.5">
                <FormattedMessage id="notifications.moreActors" defaultMessage="+{count} more" values={{ count: actors.length - MOST_FACES }} />
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-sm">{what}</div>
        </div>
      )}
      {children}
    </div>
  );
}

/** That someone answered: a reply in a conversation, or a comment on anything else. */
export function AnswerAction({ noun, isReply }: { noun: MessageDescriptor; isReply: boolean }) {
  const values = { noun: <FormattedMessage {...noun} /> };
  return isReply
    ? <FormattedMessage id="notifications.action.replied" defaultMessage="replied to your {noun}" values={values} />
    : <FormattedMessage id="notifications.action.commented" defaultMessage="commented on your {noun}" values={values} />;
}
