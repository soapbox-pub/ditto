import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';

import { RepostIcon } from '@/components/icons/RepostIcon';
import type { NotificationActor, NotificationReaction } from '@/components/NotificationRow';

import { asReaction, timeOf } from '../lib/bodies';
import { ankhPath } from '../lib/paths';
import { AnkhMediaScope } from './AnkhGate';
import { AnkhAvatarLink, AnkhName } from './AnkhPerson';
import { AnkhReactionEmoji } from './AnkhReactionButton';

const actorOf = ({ author }: AnkhRecord): NotificationActor => ({
  key: author,
  avatar: <AnkhAvatarLink identity={author} className="size-7 ring-2 ring-background text-[10px]" />,
  name: <AnkhName identity={author} className="font-bold" />,
});

/** The newest record of each author. */
const oneEach = (records: readonly AnkhRecord[]): AnkhRecord[] => {
  const authors = new Set<string>();
  return records.filter(({ author }) => !authors.has(author) && authors.add(author));
};

/** Who did what a notification from Ankh says. */
export const ankhActors = (records: readonly AnkhRecord[]): NotificationActor[] => oneEach(records).map(actorOf);

/** Their reactions to one thing, or reposts of it, for a row that may have Nostr's as well. */
export const ankhReactions = (records: readonly AnkhRecord[]): NotificationReaction[] => oneEach(records).map((record) => {
  const body = asReaction(record);
  return {
    ...actorOf(record),
    time: timeOf(record),
    icon: body ? <AnkhMediaScope record={record}><AnkhReactionEmoji body={body} className="size-4 object-contain" /></AnkhMediaScope> : <RepostIcon className="size-4 text-accent" />,
    to: ankhPath(uriOf(record)) ?? '#',
  };
});
