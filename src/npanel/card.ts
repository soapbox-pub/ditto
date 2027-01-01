/**
 * What a page about a post or a person says about it, in the shape npanel
 * takes: the fields a link preview shows, the article a search engine reads,
 * and the page as schema.org describes it. One look for both networks: what a
 * Nostr event says is read in `kinds.ts`, and what an Ankh record does in
 * `src/ankh/npanel/records.ts`.
 */

import type { NostrEvent } from '@nostrify/nostrify';
import * as nip19 from '@/lib/nip19';

import { encodeEventAddress } from '@/lib/encodeEvent';

import { escape, renderMarkdown, renderText, safeUrl } from './html';
import { clamp, contentSource, contentText, date, MAX_CONTENT, parseObject, read, type Audio, type Parts, shortNpub, truncate, type Video, withoutEmoji } from './kinds';

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 200;
const MAX_NAME = 100;
/** The longest a post's line in a profile's list of them is. */
const MAX_LISTED = 140;

/** What `preview()` returns to npanel. */
export interface Preview {
  title?: string;
  description?: string;
  body?: string;
  image?: string | Promise<Blob | null>;
  type?: string;
  twitter?: 'summary' | 'summary_large_image';
  video?: { url: string; type: string; width?: number; height?: number };
  audio?: { url: string; type: string };
  published?: number;
  /** The one URL of the several that show the same thing. */
  canonical?: string;
  jsonLd?: Record<string, unknown>;
}

/** Where the page is, and what the app serving it is called. */
export interface Page {
  /** The page's canonical URL, which may not be the one asked for. */
  url: string;
  origin: string;
  appName: string;
}

/** Someone on either network, as far as a preview says who they are. */
export interface Person {
  /** What {@link Parts.author} and `people` name them by: a pubkey, or a DID. */
  id: string;
  /** Their npub or DID, which their page is at. */
  address: string;
  /** What to call them if they have no name. */
  short: string;
  name?: string;
  about?: string;
  /** `about` as markup, where it's more than plain text. */
  aboutMarkup?: string;
  picture?: string;
  links: { url: string; title?: string }[];
  nip05?: string;
}

/** A post in the list on its author's page. */
export interface Listed {
  path: string;
  text?: string;
  /** When, in seconds. */
  at: number;
}

/** A kind 0, as far as a preview reads it. */
export interface Profile extends Person {
  pubkey: string;
  /** Everything else it says, for a profile's own image. */
  fields: Record<string, unknown>;
}

export function readProfile(event: NostrEvent | undefined, pubkey: string): Profile {
  const fields = event && event.pubkey === pubkey && event.kind === 0 ? parseObject(event.content) : {};
  const field = (key: string) => (typeof fields[key] === 'string' ? (fields[key] as string).trim() || undefined : undefined);
  // A name that's all custom emoji keeps its shortcodes: they're all it has.
  const named = field('display_name') ?? field('displayName') ?? field('name');
  const name = named && event ? withoutEmoji(named, event.tags) || named : named;
  const about = field('about');
  const nip05 = field('nip05');
  const website = safeUrl(field('website'));
  return {
    pubkey,
    id: pubkey,
    address: nip19.npubEncode(pubkey),
    short: shortNpub(pubkey),
    name: name && clamp(name, MAX_NAME),
    about: about && truncate(about, MAX_CONTENT),
    picture: safeUrl(field('picture')),
    links: website ? [{ url: website }] : [],
    nip05: nip05 && clamp(nip05, MAX_NAME),
    fields,
  };
}

/** Their name, or a shortened npub or DID for someone without one. */
export function displayName(person: Person): string {
  return person.name ?? person.short;
}

function person(profile: Person, page: Page): Record<string, unknown> {
  return withoutNulls({ '@type': 'Person', name: displayName(profile), identifier: profile.address, url: `${page.origin}/${profile.address}`, image: profile.picture });
}

/**
 * A profile's preview, with links to their newest posts: a
 * crawler that finds a profile finds their posts from it, and from each of
 * those the profiles it mentions. Its image is the avatar, small, unless the
 * caller draws one.
 */
export function profilePreview(profile: Person, page: Page, posts: Listed[] = []): Preview {
  const name = displayName(profile);
  let body = `<article>\n<header>\n<h1>${escape(name)}</h1>\n`;
  if (profile.nip05) body += `<p>${escape(profile.nip05.replace(/^_@/, ''))}</p>\n`;
  body += '</header>\n';
  if (profile.picture) body += `<p><img src="${escape(profile.picture)}" alt="${escape(name)}"></p>\n`;
  if (profile.about) body += profile.aboutMarkup ?? renderText(profile.about);
  for (const { url, title } of profile.links) body += `<p><a href="${escape(url)}" rel="me nofollow ugc">${escape(title ?? url)}</a></p>\n`;
  if (posts.length) body += `<section>\n<h2>Posts</h2>\n<ul>\n${posts.map(listItem).join('')}</ul>\n</section>\n`;
  body += '</article>\n';

  const description = profile.about ? describe(profile.about) : undefined;
  return {
    title: `${name} on ${page.appName}`,
    description,
    body,
    image: profile.picture,
    twitter: 'summary',
    type: 'profile',
    canonical: page.url,
    jsonLd: withoutNulls({ '@context': 'https://schema.org', '@type': 'ProfilePage', url: page.url, mainEntity: withoutNulls({ ...person(profile, page), description }) }),
  };
}

/**
 * A preview from what {@link read} made of an event, or `readRecord` of a
 * record, whoever it's attributed to, and the others it names, where they were
 * found. `kind` is a Nostr event's.
 */
export function eventPreview(kind: number | undefined, parts: Parts, profile: Person, page: Page, people: Person[] = []): Preview {
  const author = displayName(profile);
  const name = (id: string) => (id === profile.id ? profile : people.find((p) => p.id === id))?.name;
  const named = parts.named?.(name);
  const description = describe(mapText(parts.summary ?? contentText(parts.content) ?? named?.fallback ?? parts.fallback, (text) => withoutEmoji(text, parts.emoji ?? [])));
  const style = parts.content.kind === 'markdown' ? 'article' : parts.video ? 'video' : parts.audio ? 'audio' : 'post';
  const headline = named?.title ?? parts.title;
  const title = headline ? clamp(headline, MAX_TITLE) : undefined;

  let body = '<article>\n<header>\n';
  if (title) body += `<h1>${escape(title)}</h1>\n`;
  body += `<p><a href="/${escape(profile.address)}" rel="author">${escape(author)}</a> · ${time(parts.published)}</p>\n`;
  body += parts.lead + '</header>\n';

  // Media an event names only in its tags is shown too; what its text, or
  // what follows it, names is shown there.
  const source = contentSource(parts.content);
  const unshown = (url: string) => !source.includes(url) && !parts.extra.includes(escape(url));
  if (parts.video && unshown(parts.video.url)) {
    const poster = parts.image ? ` poster="${escape(parts.image)}"` : '';
    body += `<p><video src="${escape(parts.video.url)}"${poster} controls preload="none"></video></p>\n`;
  } else if (parts.image && unshown(parts.image)) {
    body += `<p><img src="${escape(parts.image)}" alt=""></p>\n`;
  }
  if (parts.audio && !parts.video && unshown(parts.audio.url)) {
    body += `<p><audio src="${escape(parts.audio.url)}" controls preload="none"></audio></p>\n`;
  }
  switch (parts.content.kind) {
    case 'text': body += renderText(parts.content.source); break;
    case 'markdown': body += renderMarkdown(parts.content.source); break;
    case 'marked': body += parts.content.markup; break;
    case 'quote': body += `<blockquote>\n${renderText(parts.content.source)}</blockquote>\n`; break;
    case 'code': body += `<pre><code>${escape(parts.content.source)}</code></pre>\n`; break;
  }
  body += parts.extra + '</article>\n';

  const shownTitle = title ?? `${author} on ${page.appName}`;
  // The event's own image is drawn large; an avatar standing in for one is a
  // square, and drawn small beside the text.
  const image = parts.image ?? profile.picture;
  const published = new Date(parts.published * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const media = (m: Video | Audio | undefined, type: string) =>
    m && withoutNulls({ '@type': type, name: shownTitle, contentUrl: m.url, encodingFormat: m.type, uploadDate: published, thumbnailUrl: type === 'VideoObject' ? parts.image : undefined });

  return {
    title: shownTitle,
    description,
    body,
    image,
    twitter: parts.image ? 'summary_large_image' : 'summary',
    // A music track is a song; other audio — a podcast, a voice message — has no type of its own.
    type: style === 'video' ? 'video.other' : style === 'audio' && kind === 36787 ? 'music.song' : 'article',
    video: parts.video,
    audio: parts.audio,
    published: parts.published,
    canonical: page.url,
    jsonLd: withoutNulls({
      '@context': 'https://schema.org',
      '@type': style === 'article' ? 'Article' : 'SocialMediaPosting',
      headline: [...(title ?? description ?? shownTitle)].slice(0, 110).join(''),
      description,
      url: page.url,
      mainEntityOfPage: page.url,
      datePublished: published,
      image,
      video: media(parts.video, 'VideoObject'),
      audio: media(parts.audio, 'AudioObject'),
      author: person(profile, page),
    }),
  };
}

/** An event in its author's list of posts. */
export function listed(event: NostrEvent): Listed {
  const parts = read(event);
  return { path: `/${encodeEventAddress(event)}`, text: parts && wordsOf(parts), at: event.created_at };
}

/** What something is called, or else what it says. */
export function wordsOf(parts: Parts): string | undefined {
  return parts.title ?? mapText(parts.summary ?? contentText(parts.content) ?? parts.fallback, (text) => withoutEmoji(text, parts.emoji ?? []));
}

/** A post in a profile's list: what it says, linked to its page, and when. */
function listItem({ path, text, at }: Listed): string {
  return `<li><a href="${escape(path)}">${escape((text && clamp(text, MAX_LISTED)) || 'A post')}</a> · ${time(at)}</li>\n`;
}

function mapText(text: string | undefined, fn: (text: string) => string): string | undefined {
  return text === undefined ? undefined : fn(text);
}

/** Text cut to a description's length, on one line. */
function describe(text: string | undefined): string | undefined {
  return text ? clamp(text, MAX_DESCRIPTION) || undefined : undefined;
}

/** A `<time>`, for a person and for a machine. */
function time(at: number): string {
  const when = new Date(at * 1000);
  if (Number.isNaN(when.getTime())) return '';
  return `<time datetime="${when.toISOString().replace(/\.\d{3}Z$/, 'Z')}">${date(at)}</time>`;
}

function withoutNulls<T extends Record<string, unknown>>(value: T): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== null));
}
