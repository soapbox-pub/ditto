import { COMMENT_KIND, POST_KIND } from '@ankh-protocol/ankh/kinds';
import { AtSign, MessageCircle, UserPlus } from 'lucide-react';
import { FormattedMessage } from 'react-intl';

import { AnswerAction, NotificationRow } from '@/components/NotificationRow';

import type { AnkhNotification } from '../hooks/useAnkhNotifications';
import { useAnkhRecord } from '../hooks/useAnkhRecords';
import { asComment } from '../lib/bodies';
import { nounFor } from '../lib/kindNouns';
import { kindIn } from '../lib/paths';
import { ankhActors } from './ankhActors';
import { AnkhRecordCard } from './AnkhRecordCard';

/** What makes an answer a reply in a conversation, rather than a comment on something else. */
const CONVERSATION_KINDS = [POST_KIND, COMMENT_KIND];

/** New followers, or what someone wrote. Reactions and reposts can be in one row with Nostr's (see `ankhReactions`). */
export function AnkhNotificationRow({ notification: { type, records }, isNew }: { notification: AnkhNotification; isNew: boolean }) {
  const actors = ankhActors(records);
  if (type === 'follow') {
    return (
      <NotificationRow
        isNew={isNew}
        icon={<UserPlus className="size-4 text-primary" />}
        actors={actors}
        action={<FormattedMessage id="ankh.notification.did.follow" defaultMessage="{count, plural, one {followed you} other {followed you}}" values={{ count: actors.length }} />}
      />
    );
  }
  const [record] = records;
  const parentKind = kindIn(asComment(record)?.parent);
  return (
    <NotificationRow
      isNew={isNew}
      icon={type === 'comment' ? <MessageCircle className="size-4 text-primary" /> : <AtSign className="size-4 text-primary" />}
      actors={actors}
      action={type === 'comment'
        ? <AnswerAction noun={nounFor(parentKind)} isReply={CONVERSATION_KINDS.includes(parentKind ?? '')} />
        : <FormattedMessage id="notifications.action.mentioned" defaultMessage="mentioned you" />}
    >
      <AnkhRecordCard record={record} className="border-0" />
    </NotificationRow>
  );
}

/** What of the reader's was reacted to or reposted, whole. */
export function AnkhSubjectCard({ uri }: { uri: string }) {
  const { data: record } = useAnkhRecord(uri);
  return record ? <AnkhRecordCard record={record} className="border-0" /> : null;
}
