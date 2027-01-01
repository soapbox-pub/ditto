import { uriOf } from '@ankh-protocol/ankh/record';
import { AtSign, MessageCircle, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';
import { Link } from 'react-router-dom';

import { RepostIcon } from '@/components/icons/RepostIcon';
import { cn } from '@/lib/utils';

import type { AnkhNotification } from '../hooks/useAnkhNotifications';
import { useAnkhRecord } from '../hooks/useAnkhRecords';
import { asReaction } from '../lib/bodies';
import { ankhPath } from '../lib/paths';
import { AnkhAvatarLink, AnkhName } from './AnkhPerson';
import { AnkhReactionEmoji } from './AnkhReactionButton';
import { AnkhRecordCard } from './AnkhRecordCard';

const MOST_FACES = 5;

function iconOf({ type, records }: AnkhNotification): ReactNode {
  switch (type) {
    case 'follow': return <UserPlus className="size-4 text-primary" />;
    case 'repost': return <RepostIcon className="size-4 text-accent" />;
    case 'comment': return <MessageCircle className="size-4 text-primary" />;
    case 'mention': return <AtSign className="size-4 text-primary" />;
    case 'reaction': {
      const body = asReaction(records[0]);
      return <span className="flex size-4 items-center justify-center text-base leading-none">{body && <AnkhReactionEmoji body={body} className="size-4 object-contain" />}</span>;
    }
  }
}

const ACTIONS = {
  follow: <FormattedMessage id="ankh.notification.did.follow" defaultMessage="followed you" />,
  repost: <FormattedMessage id="ankh.notification.did.repost" defaultMessage="reposted your post" />,
  reaction: <FormattedMessage id="ankh.notification.did.reaction" defaultMessage="reacted to your post" />,
  comment: <FormattedMessage id="ankh.notification.did.comment" defaultMessage="replied to you" />,
  mention: <FormattedMessage id="ankh.notification.did.mention" defaultMessage="mentioned you" />,
} satisfies Record<AnkhNotification['type'], ReactNode>;

/** What was reacted to or reposted, whole, as Nostr's notifications have it. */
function About({ uri }: { uri: string }) {
  const { data: record } = useAnkhRecord(uri);
  return record ? <AnkhRecordCard record={record} className="border-0" /> : null;
}

export function AnkhNotificationRow({ notification, isNew }: { notification: AnkhNotification; isNew: boolean }) {
  const { type, records, uri } = notification;
  const people = [...new Set(records.map((e) => e.author))];
  const icon = iconOf(notification);
  const action = <Link to={ankhPath(uriOf(records[0])) ?? '#'} className="can-hover:underline">{ACTIONS[type]}</Link>;
  const person = (identity: string) => <AnkhName key={identity} identity={identity} className="font-bold" />;
  const shown = type === 'comment' || type === 'mention' ? records[0] : undefined;

  return (
    <div className={cn('relative border-b border-border-subtle', isNew && 'bg-primary/5')}>
      {isNew && <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary z-10" />}
      {people.length === 1 ? (
        <div className={cn('px-4 pt-3', type === 'follow' && 'pb-1')}>
          <div className="flex items-center gap-2 text-sm mb-2">
            <span className="shrink-0">{icon}</span>
            {person(people[0])}
            <span className="text-muted-foreground shrink-0">{action}</span>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2 px-4 pt-3 pb-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {people.slice(0, MOST_FACES).map((identity) => <AnkhAvatarLink key={identity} identity={identity} className="size-7 ring-2 ring-background text-[10px]" />)}
            {people.length > MOST_FACES && <span className="text-xs text-muted-foreground font-medium pl-0.5"><FormattedMessage id="notifications.moreActors" defaultMessage="+{count} more" values={{ count: people.length - MOST_FACES }} /></span>}
          </div>
          <div className="flex items-center gap-1.5 text-sm">
            <span className="shrink-0 text-muted-foreground">{icon}</span>
            <span className="font-medium min-w-0 truncate">
              {people.length === 2
                ? <FormattedMessage id="notifications.subject.two" defaultMessage="{first} and {second}" values={{ first: person(people[0]), second: person(people[1]) }} />
                : <FormattedMessage id="notifications.subject.many" defaultMessage="{first} and {count, plural, one {# other} other {# others}}" values={{ first: person(people[0]), count: people.length - 1 }} />}
            </span>
            <span className="text-muted-foreground shrink-0">{action}</span>
          </div>
        </div>
      )}
      {shown && <AnkhRecordCard record={shown} hideParent className="border-0" />}
      {uri && <About uri={uri} />}
    </div>
  );
}
