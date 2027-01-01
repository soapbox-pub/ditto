// The tabs of a profile: each is a small feed (`kinds/definitions/profile-tabs.json`).

import { isIdentity } from '@ankh-protocol/ankh/algs';
import { cidOf } from '@ankh-protocol/ankh/codec';
import { COMMENT_KIND, DELETION_KIND, POST_KIND, REPOST_KIND } from '@ankh-protocol/ankh/kinds';
import type { Filter } from '@ankh-protocol/ankh/query';
import { uriOf, type AnkhRecord, type Body } from '@ankh-protocol/ankh/record';

import { engine } from '../engine';
import { ARTICLE_KIND, HIGHLIGHT_KIND, PROFILE_TABS_KIND } from '../kinds/definitions';
import type { ProfileTabBody } from './bodies';
import { TOPIC_FORM } from './compose';
import { by } from './feedFilters';
import { withHomes } from './homes';

/** The most tabs, and the longest title and words, that the kind's definition allows. */
export const MOST_TABS = 16;
export const MAX_TITLE = 64;
const MAX_WORDS = 256;
const MOST_TOPICS = 32;

export type CoreTab = 'posts' | 'replies' | 'media' | 'articles';

/**
 * The tabs of a profile whose owner chose none. They're published in full, so
 * that any app can show them, with these titles in every language.
 */
export const CORE_TABS: Record<CoreTab, ProfileTabBody> = {
  posts: { title: 'Posts', from: 'author', kinds: [POST_KIND, REPOST_KIND, ARTICLE_KIND] },
  replies: { title: 'Replies', from: 'author', kinds: [COMMENT_KIND] },
  media: { title: 'Media', from: 'author', kinds: [POST_KIND], media: ['image', 'video'] },
  articles: { title: 'Articles', from: 'author', kinds: [ARTICLE_KIND] },
};
const CORE_NAMES = Object.keys(CORE_TABS) as CoreTab[];

const formOf = (tab: ProfileTabBody): string => cidOf(tab as unknown as Body);
const coreForms = new Map(CORE_NAMES.map((name) => [formOf(CORE_TABS[name]), name]));

/** Which of the usual tabs one is, if it's one of them. */
export const coreTabOf = (tab: ProfileTabBody): CoreTab | undefined => coreForms.get(formOf(tab));

/** What a tab has that names no kinds. Polls aren't here: each is asked in a post that quotes it. */
const ANY_KIND = [POST_KIND, REPOST_KIND, ARTICLE_KIND, COMMENT_KIND, HIGHLIGHT_KIND];

/** The records of a tab, or undefined if it can have none here. `follows` are the people on Ankh whom the profile's owner follows. */
export function tabFilter(tab: ProfileTabBody, owner: string, follows: string[]): Filter | undefined {
  const { from, people, kinds = ANY_KIND, media, topics, words } = tab;
  const and: Filter[] = [];
  if (media) {
    const some = media.filter((m) => m !== 'none');
    const either: Filter[] = [
      ...(some.length > 0 ? [{ 'body.media.variant': { $in: some } }] : []),
      // Reposts have none of their own, whatever they pass on.
      ...(media.includes('none') ? [{ kind: { $ne: REPOST_KIND }, 'body.media.variant': { $exists: false } }] : []),
    ];
    and.push(either.length === 1 ? either[0] : { $or: either });
  }
  if (people || from !== 'everyone') {
    const authors = people ? people.filter(isIdentity) : from === 'author' ? [owner] : follows;
    if (authors.length === 0) return undefined;
    and.push(by({}, authors, people ? undefined : owner));
  }
  return {
    kind: { $in: kinds },
    ...(topics ? { 'body.topics': { $in: topics } } : {}),
    ...(and.length > 0 ? { $and: and } : {}),
    ...(words ? { $text: words } : {}),
  };
}

/** What someone typed to look for: words, and hashtags for topics. */
export function parseWords(text: string): Pick<ProfileTabBody, 'words' | 'topics'> {
  const parts = text.trim().split(/\s+/);
  const topicOf = (part: string) => (part.startsWith('#') && TOPIC_FORM.test(part.slice(1).toLowerCase()) ? part.slice(1).toLowerCase() : undefined);
  const topics = [...new Set(parts.map(topicOf).filter((t) => t !== undefined))].slice(0, MOST_TOPICS);
  const words = [...parts.filter((part) => topicOf(part) === undefined).join(' ')].slice(0, MAX_WORDS).join('');
  return { ...(topics.length > 0 ? { topics } : {}), ...(words ? { words } : {}) };
}

export const wordsOf = ({ words, topics = [] }: ProfileTabBody): string => [...topics.map((t) => '#' + t), ...(words ? [words] : [])].join(' ');

/** Publishes `me`'s tabs, in place of what relays have now. Gives the record, or `null` when there's no need of one. */
export async function publishTabs(me: string, tabs: ProfileTabBody[], relays: string[]): Promise<AnkhRecord | null> {
  const { records: [before] } = await engine.query({ where: { kind: PROFILE_TABS_KIND, slot: '', author: me }, limit: 1 }, await withHomes(me, relays));
  const body = { tabs } as unknown as Body;
  if (tabs.length === CORE_NAMES.length && tabs.every((tab, i) => coreTabOf(tab) === CORE_NAMES[i])) {
    if (before) await engine.publish(me, { kind: DELETION_KIND, body: { addresses: [uriOf(before)] } }, relays);
    return null;
  }
  if (before && cidOf(before.body) === cidOf(body)) return before;
  return engine.publish(me, { kind: PROFILE_TABS_KIND, slot: '', ...(before ? { published: before.published } : {}), body }, relays, { replaces: before?.id ?? null });
}
