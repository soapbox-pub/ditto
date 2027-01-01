import { COMMENT_KIND, POST_KIND, PROFILE_KIND, REPOST_KIND } from '@ankh-protocol/ankh/kinds';
import type { MessageDescriptor } from 'react-intl';

import { notificationNouns } from '@/lib/notificationNouns';

import { APP_KIND, ARTICLE_KIND, HIGHLIGHT_KIND, POLL_KIND } from '../kinds/definitions';

const NOUNS: Record<string, MessageDescriptor> = {
  [PROFILE_KIND]: notificationNouns.profile,
  [POST_KIND]: notificationNouns.post,
  [COMMENT_KIND]: notificationNouns.comment,
  [REPOST_KIND]: notificationNouns.repost,
  [ARTICLE_KIND]: notificationNouns.article,
  [POLL_KIND]: notificationNouns.poll,
  [HIGHLIGHT_KIND]: notificationNouns.highlight,
  [APP_KIND]: notificationNouns.softwareApp,
};

/** What a notification calls something of the reader's that's of this kind. */
export const nounFor = (kind: string | undefined): MessageDescriptor => NOUNS[kind ?? ''] ?? notificationNouns.post;
