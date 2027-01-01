/**
 * Which Ankh records get a link preview, and what each kind's is made of: what
 * `src/npanel/kinds.ts` is for Nostr's events, and drawn by the same card.
 *
 * Every record read here was checked against its kind's definition. Kinds that
 * nobody reads, such as keys and follows, have no preview, so their pages are
 * served as published.
 */

import { COMMENT_KIND, POST_KIND, PROFILE_KIND } from '@ankh-protocol/ankh/kinds';
import { facetsOf, type Facet } from '@ankh-protocol/ankh/facets';
import type { AnkhRecord } from '@ankh-protocol/ankh/record';

import type { Person } from '@/npanel/card';
import { escape, nostrPath, safeUrl } from '@/npanel/html';
import { type About, clamp, type Content, date, HIDDEN, list, MAX_CONTENT, type Name, paragraph, type Parts, shortNpub, truncate, webLink } from '@/npanel/kinds';

import { APP_KIND, ARTICLE_KIND, HIGHLIGHT_KIND, POLL_KIND, POLL_VOTE_KIND, PROFILE_THEME_KIND, USER_STATUS_KIND } from '../kinds/definitions';
import { asArticle, asPoll, asProfile, asReaction, asRepost, asText, asUserStatus, type MediaBody, type PollBody, refsOf, sharedOf, type TextBody, timeOf, warningOf } from '../lib/bodies';
import { ankhPath, shortIdentity } from '../lib/paths';

const MAX_NAME = 100;

/** What a record is about: a post passed on or reacted to, a poll voted in. */
export interface Subject {
  about: About;
  /** The record itself, if it's on Ankh. */
  record?: AnkhRecord;
}

/** Someone by their DID, and their profile if they have one. */
export function readPerson(identity: string, record: AnkhRecord | undefined): Person {
  const profile = (record && asProfile(record)) || {};
  const about = record && profile.content?.trim() ? marked(record) : undefined;
  return {
    id: identity,
    address: identity,
    short: shortIdentity(identity),
    name: (profile.name && clamp(profile.name, MAX_NAME)) || undefined,
    about: about?.source,
    aboutMarkup: about?.markup,
    picture: safeUrl(profile.avatar?.url),
    links: (profile.links ?? []).flatMap(({ url, title }) => {
      const safe = safeUrl(url);
      return safe ? [{ url: safe, title }] : [];
    }),
  };
}

/** What a record is about, for the kinds whose preview says so. */
export function subjectUri(record: AnkhRecord): string | undefined {
  if (record.kind === POLL_VOTE_KIND) return record.body.subject as string;
  return (asReaction(record) ?? asRepost(record))?.subject ?? asText(record)?.quote;
}

/** A record's parts, or undefined for a kind that isn't previewed. `subject` is what {@link subjectUri} names, where it was found. */
export function readRecord(record: AnkhRecord, subject?: Subject): Parts | undefined {
  const p: Parts = {
    author: record.author,
    published: Math.floor(timeOf(record) / 1000),
    content: HIDDEN,
    lead: '',
    extra: '',
  };
  const of = sharedOf(record);

  switch (record.kind) {
    case POST_KIND: case COMMENT_KIND: {
      const text = asText(record)!;
      const asked = subject?.record?.author === record.author ? asPoll(subject.record) : undefined;
      p.content = marked(record);
      // A poll is asked in a post that quotes it, which to anyone reading is the poll.
      if (asked) {
        p.lead = text.content ? marked(record).markup : '';
        poll(p, asked);
      } else {
        quote(p, record, text, subject?.about);
      }
      media(p, text.media);
      break;
    }
    case ARTICLE_KIND: {
      const article = asArticle(record)!;
      p.title = article.title;
      p.summary = article.summary;
      p.image = safeUrl(article.image?.url);
      p.content = { kind: 'markdown', source: withPaths(truncate(article.content, MAX_CONTENT)) };
      break;
    }
    case POLL_KIND: poll(p, asPoll(record)!); break;
    case POLL_VOTE_KIND: vote(p, record, subject); break;
    case HIGHLIGHT_KIND:
      p.content = of.passage ? { kind: 'quote', source: of.passage } : HIDDEN;
      p.summary = of.passage && `“${clamp(of.passage, 180)}”`;
      p.fallback = of.content;
      p.extra = (of.content ? paragraph(escape(of.content)) : '') + paragraph(`From ${link(of.quote!, of.quote!)}`);
      break;
    case APP_KIND: {
      p.title = of.name;
      p.summary = of.summary;
      p.image = safeUrl(of.icon?.url);
      const url = typeof record.body.url === 'string' ? safeUrl(record.body.url) : undefined;
      if (url) p.extra = paragraph(webLink(url, url));
      break;
    }
    case USER_STATUS_KIND:
      p.content = marked(record);
      p.named = (name) => ({ title: `${called(name, record.author)}'s status` });
      p.extra = asUserStatus(record)!.quote ? paragraph(link(of.quote!, of.quote!)) : '';
      break;
    case PROFILE_THEME_KIND:
      p.title = of.title ?? 'Profile theme';
      p.fallback = 'A theme';
      break;
    default: {
      const reaction = asReaction(record);
      const target = reaction ?? asRepost(record);
      if (!target) return undefined;
      let did = 'reposted';
      if (reaction) {
        const [first] = reaction.reactions;
        const emoji = reaction.emojis?.find((e) => e.cid === first);
        // A custom emoji's CID isn't something to read.
        did = emoji ? `reacted :${emoji.name}:` : first && !first.startsWith('baf') ? `reacted ${first}` : 'reacted';
        p.image = safeUrl(emoji?.url);
      }
      const about = subject?.about;
      const capital = did[0].toUpperCase() + did.slice(1);
      p.summary = about?.text ?? capital;
      p.image = about?.image ?? p.image;
      const to = reaction ? ' to' : '';
      p.lead = paragraph(`${escape(capital)}${to} ${link(target.subject, 'a post')}`);
      if (about) p.people = [about.author];
      p.named = (name) => ({ title: `${called(name, record.author)} ${did}${to} ${about ? label(about, name) : 'a post'}` });
    }
  }

  // What its author put behind a warning stays behind one: a preview has no way to ask first.
  const warning = warningOf(record);
  if (warning) {
    p.summary = `Content warning: ${warning}`;
    p.image = undefined;
    p.video = undefined;
    p.audio = undefined;
    p.content = HIDDEN;
    p.lead = '';
    p.extra = '';
  }
  return p;
}

/** Is a record shown by its author's page, rather than by one of its own? */
export const isOfPerson = (record: AnkhRecord): boolean =>
  record.kind === PROFILE_KIND || (record.kind === PROFILE_THEME_KIND && !record.body.colors);

/** Someone's name, or a short form of their DID or npub. */
const called = (name: Name, id: string): string => name(id) ?? (id.startsWith('did:') ? shortIdentity(id) : shortNpub(id));

/** What another record is about, as a title names it: “Its title”, or whose post it is. */
const label = (of: About, name: Name): string => (of.title ? `“${clamp(of.title, 80)}”` : `${called(name, of.author)}'s post`);

/** A link to what a record names: a page of Ditto's for what's on either network, or else the web page. */
function link(uri: string, text: string): string {
  const path = pathOf(uri);
  if (path) return `<a href="${escape(path)}">${escape(text === uri ? 'a post' : text)}</a>`;
  const url = safeUrl(uri);
  return url ? webLink(url, text) : escape(text);
}

const pathOf = (uri: string): string | undefined => ankhPath(uri) ?? nostrPath(uri)?.[0];

/** Markdown whose links to people and records on Ankh lead to their pages. */
const withPaths = (markdown: string): string =>
  markdown.replace(/\]\(\s*((?:ankh|did):[^\s)]+)\s*\)/g, (whole, uri: string) => {
    const path = ankhPath(uri);
    return path ? `](${path})` : whole;
  });

/** A record's text, with what its facets mark. */
function marked(record: AnkhRecord): Content & { kind: 'marked' } {
  const points = [...String(record.body.content ?? '')];
  const lines = (from: number, to?: number) => escape(points.slice(from, to).join('')).replace(/\r?\n/g, '<br>\n');
  let words = '';
  let markup = '';
  let at = 0;
  for (const facet of facetsOf(record.body)) {
    const before = points.slice(at, facet.start).join('');
    // A custom emoji is a picture in the app, and only a `:shortcode:` in a title or a description.
    words += before + (facet.feature?.variant === 'emoji' ? '' : points.slice(facet.start, facet.end).join(''));
    markup += lines(at, facet.start) + feature(facet, lines(facet.start, facet.end));
    at = facet.end;
  }
  words += points.slice(at).join('');
  markup += lines(at);
  return { kind: 'marked', source: words.trim(), markup: markup.trim() ? paragraph(markup) : '' };
}

function feature({ feature }: Facet, text: string): string {
  switch (feature?.variant) {
    case 'mention': case 'link': {
      const path = pathOf(feature.uri);
      if (path) return `<a href="${escape(path)}">${text}</a>`;
      const url = safeUrl(feature.uri);
      return url ? `<a href="${escape(url)}" rel="nofollow ugc">${text}</a>` : text;
    }
    case 'topic': return `<a href="/t/${encodeURIComponent(feature.topic)}">${text}</a>`;
    default: return text;
  }
}

/** A post's files: the first of each sort is the preview's, and all are shown. */
function media(p: Parts, files: MediaBody[] = []): void {
  for (const file of files) {
    const url = safeUrl(file.url);
    if (!url) continue;
    const alt = escape(file.alt ?? '');
    switch (file.variant) {
      case 'image':
        p.image ??= url;
        p.extra += paragraph(`<img src="${escape(url)}" alt="${alt}">`);
        break;
      case 'video': {
        const poster = safeUrl(file.poster.url);
        p.video ??= { url, type: file.type, width: file.width, height: file.height };
        p.image ??= poster;
        p.extra += paragraph(`<video src="${escape(url)}"${poster ? ` poster="${escape(poster)}"` : ''} controls preload="none"></video>`);
        break;
      }
      case 'audio':
        p.audio ??= { url, type: file.type };
        p.extra += paragraph(`<audio src="${escape(url)}" controls preload="none"></audio>`);
        break;
      case 'file':
        p.extra += paragraph(webLink(url, file.name));
    }
  }
}

/** What a post quotes: a page, as the post's author saw it, or something on either network. */
function quote(p: Parts, record: AnkhRecord, text: TextBody, about: About | undefined): void {
  const uri = text.quote;
  if (!uri) return;
  const page = refsOf(record).find((ref) => ref.uri === uri && ref.title);
  const title = page?.title ?? about?.title;
  const words = page?.summary ?? about?.text;
  p.fallback = title ?? words;
  // A web page's picture stands for a post that links it, unless it has its own. Another
  // post's doesn't: under this author's name, it would look like theirs.
  if (safeUrl(uri) && !text.media?.some(({ variant }) => variant === 'image' || variant === 'video')) p.image = safeUrl(page?.image?.url);
  p.extra = `<blockquote>\n${words ? paragraph(escape(clamp(words, 500))) : ''}${paragraph(link(uri, title ?? uri))}</blockquote>\n`;
}

function poll(p: Parts, { content, options, end }: PollBody): void {
  // Its question is its title, and its options what it says.
  p.title = clamp(content, 120);
  p.summary = options.join(' · ');
  p.content = p.title === content.trim() ? HIDDEN : { kind: 'text', source: content };
  p.extra = list(options.map(escape), options.length);
  if (end) p.extra += paragraph(`Ends ${date(Date.parse(end) / 1000)}`);
}

function vote(p: Parts, record: AnkhRecord, subject: Subject | undefined): void {
  const asked = subject?.record && asPoll(subject.record);
  const choices = (record.body.choices as number[]).map((i) => asked?.options[i]).filter((o): o is string => !!o);
  p.summary = choices.length ? `Voted ${choices.map((o) => `“${clamp(o, 60)}”`).join(', ')}` : 'Voted in a poll';
  p.lead = paragraph(`Voted in ${link(record.body.subject as string, 'a poll')}`);
  p.named = (name) => ({ title: `${called(name, record.author)} voted in ${asked ? `“${clamp(asked.content, 100)}”` : 'a poll'}` });
}
