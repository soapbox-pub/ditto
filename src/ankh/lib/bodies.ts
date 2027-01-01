// The bodies of the kinds that Ditto shows. Every record that leaves the
// engine was checked against its kind's definition, so reading its body as one
// of these is safe, except for what a definition can't say (which is noted).

import {
  COMMENT_KIND, FOLLOW_KIND, POST_KIND, PROFILE_KIND, REACTION_KIND, REPOST_KIND,
} from '@ankh-protocol/ankh/kinds';
import { facetsOf, type Facet } from '@ankh-protocol/ankh/facets';
import type { AnkhRecord } from '@ankh-protocol/ankh/record';

import { isSensitiveHashtag } from '@/lib/contentWarning';

import type { FileRef } from '../engine/types';
import { ARTICLE_KIND, knownKinds, POLL_KIND, PROFILE_TABS_KIND, PROFILE_THEME_KIND, USER_STATUS_KIND } from '../kinds/definitions';

export interface PictureBody extends FileRef {
  width: number;
  height: number;
  thumbhash?: string;
  alt?: string;
  full?: FileRef & { width: number; height: number };
}

export interface EmojiBody extends FileRef {
  width: number;
  height: number;
  name: string;
}

export type MediaBody =
  | (PictureBody & { variant: 'image' })
  | (FileRef & { variant: 'video'; width: number; height: number; durationMs: number; poster: PictureBody; alt?: string; loop?: boolean })
  | (FileRef & { variant: 'audio'; durationMs: number; alt?: string })
  | (FileRef & { variant: 'file'; name: string; alt?: string });

export interface RefBody {
  uri: string;
  id?: string;
  relays?: string[];
  protocol?: string;
  title?: string;
  summary?: string;
  image?: PictureBody;
}

/** The most characters of a profile's name (upstream's kinds/profile.md). */
export const MAX_NAME = 64;

export interface ProfileBody {
  name?: string;
  avatar?: PictureBody;
  banner?: PictureBody;
  content?: string;
  links?: { url: string; title?: string }[];
  location?: string;
  labels?: string[];
}

export interface ThemeFontBody extends FileRef {
  family: string;
}

/** How a profile looks. It has a shape, colors or both, and the rest only with colors that it goes with. */
export interface ProfileThemeBody {
  /** An emoji that the avatar is cut out by. */
  shape?: string;
  title?: string;
  /** As `#rrggbb`. */
  colors?: Record<'background' | 'text' | 'primary', string>;
  fonts?: { body?: ThemeFontBody; title?: ThemeFontBody };
  background?: PictureBody & { mode: 'cover' | 'tile'; surfacePercent?: number };
  theme?: string;
  mentions?: string[];
}

/** What someone is up to, until it expires. */
export interface UserStatusBody {
  content: string;
  /** What it's about. */
  quote?: string;
  emojis?: EmojiBody[];
  facets?: Facet[];
}

/** A tab that someone made for their profile: a feed of what all of this is true of. */
export interface ProfileTabBody {
  title: string;
  /** Whose records it has: the profile's owner's, those of whom they follow, or anyone's. */
  from?: 'author' | 'follows' | 'everyone';
  /** Whose records it has, instead of `from`. */
  people?: string[];
  kinds?: string[];
  /** Any of these, `none` being for records without any. */
  media?: ('image' | 'video' | 'audio' | 'file' | 'none')[];
  topics?: string[];
  words?: string;
}

/** What a post, a comment and an article have in common. */
export interface TextBody {
  content: string;
  mentions?: string[];
  topics?: string[];
  quote?: string;
  labels?: string[];
  media?: MediaBody[];
  refs?: RefBody[];
  emojis?: EmojiBody[];
}

export interface CommentBody extends TextBody {
  parent: string;
  ancestors: string[];
  depth: number;
}

export interface ArticleBody extends TextBody {
  title: string;
  summary?: string;
  image?: PictureBody;
}

export interface PollBody {
  content: string;
  options: string[];
  maxChoices?: number;
  end?: string;
}

export interface SubjectBody {
  subject: string;
  mentions?: string[];
  refs?: RefBody[];
}

export interface ReactionBody extends SubjectBody {
  reactions: string[];
  emojis?: EmojiBody[];
}

const reader = <T>(...kinds: string[]) => (record: AnkhRecord): T | undefined =>
  kinds.includes(record.kind) ? (record.body as unknown as T) : undefined;

export const asProfile = reader<ProfileBody>(PROFILE_KIND);
export const asProfileTheme = reader<ProfileThemeBody>(PROFILE_THEME_KIND);
export const asUserStatus = reader<UserStatusBody>(USER_STATUS_KIND);
export const asProfileTabs = reader<{ tabs: ProfileTabBody[] }>(PROFILE_TABS_KIND);
export const asText = reader<TextBody>(POST_KIND, COMMENT_KIND);
export const asComment = reader<CommentBody>(COMMENT_KIND);
export const asArticle = reader<ArticleBody>(ARTICLE_KIND);
export const asPoll = reader<PollBody>(POLL_KIND);
export const asRepost = reader<SubjectBody>(REPOST_KIND);
export const asReaction = reader<ReactionBody>(REACTION_KIND);
export const asFollow = reader<SubjectBody>(FOLLOW_KIND);

/** What a client that wants no surprises hides a record's text and media for (upstream's kinds/fields.md#labels). */
const HIDES_ALL = ['spoiler', 'sensitive'];
const HIDES_MEDIA = ['graphic-media', 'nudity', 'sexual', 'porn'];

/** The first label for which a record is to be hidden until asked for, or `sensitive` if it only has a hashtag for that, as `getContentWarning` has it for Nostr. */
export function warningOf(record: AnkhRecord): string | undefined {
  const { labels, topics } = record.body;
  const label = Array.isArray(labels) ? labels.find((l): l is string => typeof l === 'string' && [...HIDES_ALL, ...HIDES_MEDIA].includes(l)) : undefined;
  return label ?? (Array.isArray(topics) && topics.some((t) => typeof t === 'string' && isSensitiveHashtag(t)) ? 'sensitive' : undefined);
}

/** The fields that kinds share (upstream's kinds/fields.md), of a record that Ditto has no card for. */
export interface SharedBody {
  title?: string;
  name?: string;
  summary?: string;
  content?: string;
  /** What a highlight picked out. */
  passage?: string;
  image?: PictureBody;
  icon?: PictureBody;
  emojis?: EmojiBody[];
  quote?: string;
  subject?: string;
  media: MediaBody[];
}

/** What a kind says of a field with one of these names is for that kind alone, so each is taken only if it's what's meant here. */
export function sharedOf({ kind, body }: Pick<AnkhRecord, 'kind' | 'body'>): SharedBody {
  // Kinds that nobody here knows weren't checked.
  if (!kindName(kind)) return { media: [] };
  const text = (x: unknown) => (typeof x === 'string' && x.trim() ? x : undefined);
  const object = (x: unknown) => (typeof x === 'object' && x !== null && !Array.isArray(x) ? x : undefined);
  const picture = (x: unknown) => (object(x) && 'cid' in (x as object) && 'width' in (x as object) ? (x as PictureBody) : undefined);
  const list = <T>(x: unknown, member: string) => (Array.isArray(x) && x.every((e) => object(e) && member in (e as object)) ? (x as T[]) : undefined);
  return {
    title: text(body.title),
    name: text(body.name),
    summary: text(body.summary),
    content: text(body.content),
    passage: text(body.passage),
    image: picture(body.image),
    icon: picture(body.icon),
    emojis: list(body.emojis, 'cid'),
    quote: text(body.quote),
    subject: text(body.subject),
    media: list<MediaBody>(body.media, 'variant') ?? [],
  };
}

/** What a kind's definition calls it, such as `container-image`, for those that Ditto has no card for. */
export const kindName = (kind: string): string | undefined => knownKinds(kind)?.name;

export const timeOf = (record: AnkhRecord): number => Date.parse(record.published);

/** Whether a record's text names someone. Its `mentions` have whoever it answers as well, who's told of it either way. */
export const namesPerson = (record: AnkhRecord, identity: string): boolean =>
  facetsOf(record.body).some(({ feature }) => feature?.variant === 'mention' && feature.uri === identity);

export const refsOf = (record: AnkhRecord): RefBody[] => (Array.isArray(record.body.refs) ? (record.body.refs as unknown as RefBody[]) : []);

/** The relays that a record says to find another on. */
export const hintsFor = (record: AnkhRecord, uri: string | undefined): string[] => refsOf(record).find((r) => r.uri === uri)?.relays ?? [];
