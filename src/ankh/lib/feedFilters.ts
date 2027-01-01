// What a feed of Ditto's asks Ankh for.

import {
  COMMENT_KIND, FOLLOW_KIND, POST_KIND, REPOST_KIND,
} from '@ankh-protocol/ankh/kinds';
import type { Filter } from '@ankh-protocol/ankh/query';

import { APP_KIND, ARTICLE_KIND, HIGHLIGHT_KIND, POLL_KIND } from '../kinds/definitions';

/** What feeds have. Polls aren't here: each is asked in a post that quotes it. */
const FEED_KINDS = [POST_KIND, REPOST_KIND, ARTICLE_KIND];

/** The most values that every relay takes in one condition (spec 10 §1.2). */
const MOST_AUTHORS = 1000;

const PICTURES: Filter = { kind: POST_KIND, 'body.media.variant': 'image' };
const VIDEOS: Filter = { kind: POST_KIND, 'body.media.variant': 'video' };
const kind = (k: string): Filter => ({ kind: k });

/** What isn't a copy of something on Nostr. `;` is the character after `:`. */
export const NO_NOSTR_COPIES: Filter = { source: { $not: { $gte: 'nostr:', $lt: 'nostr;' } } };

/** For the pages of one sort of thing, which are named by Nostr's kinds: the same sort of thing on Ankh, where it has it. */
const COUNTERPARTS: Record<number, Filter> = {
  20: PICTURES,
  21: VIDEOS, 22: VIDEOS, 34235: VIDEOS, 34236: VIDEOS,
  1068: kind(POLL_KIND),
  30023: kind(ARTICLE_KIND),
  32267: kind(APP_KIND), 31990: kind(APP_KIND),
  9802: kind(HIGHLIGHT_KIND),
};

export interface AnkhFeedChoice {
  /** The page's Nostr kinds, if it's a page of only some. */
  nostrKinds?: number[];
  /** Only by these. Otherwise by anyone. */
  authors?: string[];
  /** Whose follows `authors` are, so that a relay can look up more than a query can name. */
  follower?: string;
  topic?: string;
  /** Words to find. */
  text?: string;
  media?: 'image' | 'video';
  withComments?: boolean;
  /** Leaves out copies of Nostr posts, for a list by anyone that has Nostr's own: it's by Nostr's rules that the original is there or not. */
  besideNostr?: boolean;
}

/** Those of `what` that are by one of `authors`. */
export function by(what: Filter, authors: string[], follower: string | undefined): Filter {
  if (authors.length <= MOST_AUTHORS || !follower) return { ...what, author: { $in: authors.slice(0, MOST_AUTHORS) } };
  // `;` is the character after `:`, so these are the follows of people on Ankh (upstream's kinds/follow.md).
  const followed = { author: { $in: { $from: { kind: FOLLOW_KIND, author: follower, 'body.subject': { $gte: 'did:key:', $lt: 'did:key;' } }, $select: 'body.subject' } } } as unknown as Filter;
  if (!authors.includes(follower)) return { ...what, ...followed };
  const either: Filter = { $or: [{ author: follower }, followed] };
  return what.$or ? { $and: [what, either] } : { ...what, ...either };
}

/** The records of a feed, or undefined where Ankh has nothing of the sort. */
export function feedFilter({ nostrKinds, authors, follower, topic, text, media, withComments, besideNostr }: AnkhFeedChoice): Filter | undefined {
  let what: Filter;
  if (nostrKinds) {
    const found = [...new Set(nostrKinds.map((k) => COUNTERPARTS[k]).filter((f) => f !== undefined))];
    if (found.length === 0) return undefined;
    what = found.length === 1 ? found[0] : { $or: found };
  } else {
    // A repost has no words or files of its own to find.
    const kinds = text || media ? FEED_KINDS.filter((k) => k !== REPOST_KIND && (!media || k === POST_KIND)) : FEED_KINDS;
    what = { kind: { $in: withComments ? [...kinds, COMMENT_KIND] : kinds } };
  }
  return {
    ...(authors ? by(what, authors, follower) : what),
    ...(topic ? { 'body.topics': topic } : {}),
    ...(media ? { 'body.media.variant': media } : {}),
    ...(text ? { $text: text } : {}),
    ...(besideNostr ? NO_NOSTR_COPIES : {}),
  };
}
