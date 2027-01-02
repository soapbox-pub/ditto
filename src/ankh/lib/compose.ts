// What a user types, as the body of a post or a comment: plain text, with
// facets that mark ranges of it (upstream's kinds/fields.md#facets).

import { isIdentity } from '@ankh-protocol/ankh/algs';
import { urlForm } from '@ankh-protocol/ankh/kinds';
import type { Body } from '@ankh-protocol/ankh/record';

import type { EmojiBody, MediaBody, RefBody } from './bodies';
import { nostrAddrUri, nostrEventUri, nostrPersonUri, nostrTargetOf, type Subject } from './subject';

const MAX_FACETS = 256;
/** The most files that a post has. */
export const MAX_MEDIA = 20;
const MAX_MENTIONS = 128;
const MAX_TOPICS = 32;
/** The nearest of a thread's ancestors that a comment names, besides the first. */
const NEAREST_ANCESTORS = 31;

/** Ends a URL no later than its sentence. */
const URL_PATTERN = /https:\/\/[^\s<>"]+[^\s<>"'.,;:!?)\]}]/gu;
const TOPIC_PATTERN = /(?<![\p{L}\p{N}_&/#])#([\p{L}\p{M}\p{N}_·・ー]+)/gu;
/** What Ditto's composer puts in the text for someone or something on Nostr, or a user pastes. */
const NOSTR_PATTERN = /(?:nostr:)?\b(?:npub1|nprofile1|note1|nevent1|naddr1)[02-9ac-hj-np-z]+\b/gu;
const EMOJI_PATTERN = /:([\p{L}\p{M}\p{N}_-]{1,64}):/gu;
/** A topic as records have it. */
export const TOPIC_FORM = /^[\p{Ll}\p{Lm}\p{Lo}\p{M}\p{N}_·・ー]{1,64}$/u;

/** People picked while typing: what stands in the text for each, such as `@ivy`, and their URI: a DID, or `nostr:npub1…`. */
export type PickedMentions = ReadonlyMap<string, string>;

interface Mark {
  /** UTF-16 offsets, as regular expressions give. */
  from: number;
  to: number;
  feature: { variant: 'link'; uri: string } | { variant: 'topic'; topic: string } | { variant: 'mention'; uri: string } | { variant: 'emoji'; cid: string };
}

/** A Nostr identifier as a facet: a mention of a person, or a link to anything else, without its relays. */
function nostrFeature(text: string): Mark['feature'] | undefined {
  const target = nostrTargetOf(text.startsWith('nostr:') ? text : 'nostr:' + text);
  switch (target?.type) {
    case 'person': return { variant: 'mention', uri: nostrPersonUri(target.pubkey) };
    case 'event': return { variant: 'link', uri: nostrEventUri(target.id) };
    case 'addr': return { variant: 'link', uri: nostrAddrUri(target.addr) };
    default: return undefined;
  }
}

function marksIn(text: string, picked: PickedMentions, emojis: readonly EmojiBody[]): Mark[] {
  const marks: Mark[] = [];
  for (const m of text.matchAll(NOSTR_PATTERN)) {
    const feature = nostrFeature(m[0]);
    if (feature) marks.push({ from: m.index, to: m.index + m[0].length, feature });
  }
  for (const m of text.matchAll(EMOJI_PATTERN)) {
    const emoji = emojis.find((e) => e.name === m[1]);
    if (emoji) marks.push({ from: m.index, to: m.index + m[0].length, feature: { variant: 'emoji', cid: emoji.cid } });
  }
  for (const m of text.matchAll(URL_PATTERN)) {
    const uri = urlForm(m[0]);
    if (uri) marks.push({ from: m.index, to: m.index + m[0].length, feature: { variant: 'link', uri } });
  }
  for (const m of text.matchAll(TOPIC_PATTERN)) {
    const topic = m[1].toLowerCase();
    // A number alone is a place in a list, or an issue.
    if (TOPIC_FORM.test(topic) && !/^\p{N}+$/u.test(topic)) marks.push({ from: m.index, to: m.index + m[0].length, feature: { variant: 'topic', topic } });
  }
  // Longer names first, so that `@ivy` isn't found in `@ivy moss`.
  for (const [name, identity] of [...picked].sort(([a], [b]) => b.length - a.length)) {
    for (let from = text.indexOf(name); from >= 0; from = text.indexOf(name, from + name.length)) {
      marks.push({ from, to: from + name.length, feature: { variant: 'mention', uri: identity } });
    }
  }
  marks.sort((a, b) => a.from - b.from || b.to - a.to);
  const kept: Mark[] = [];
  for (const mark of marks) if (mark.from >= (kept.at(-1)?.to ?? 0)) kept.push(mark);
  return kept.slice(0, MAX_FACETS);
}

export interface Written {
  text: string;
  picked?: PickedMentions;
  media?: Body[];
  /** Custom emoji that the text may name, as `:name:`. */
  emojis?: EmojiBody[];
  /** What it passes on. */
  quote?: Subject;
  /** What to hide it for, such as `sensitive`. */
  labels?: string[];
  /** Of a web page that the text links, so that readers needn't ask it. */
  preview?: RefBody;
}

/** Takes the URLs that stand for files out of the text, and gives the files in the order they were in it. */
export function takeMedia(content: string, known: readonly (readonly [string, MediaBody])[]): { text: string; media: MediaBody[] } {
  const found = known.map(([url, body]) => ({ url, body, at: content.indexOf(url) })).filter(({ at }) => at >= 0).sort((a, b) => a.at - b.at).slice(0, MAX_MEDIA);
  let text = content;
  for (const { url } of found) text = text.replace(url, '');
  return { text: found.length > 0 ? text.replace(/[^\S\n]+$/gmu, '').replace(/\n{3,}/gu, '\n\n').trim() : text.trim(), media: found.map(({ body }) => body) };
}

const refsWith = (subjects: (Subject | undefined)[], preview?: RefBody): { refs?: Body[] } => {
  const refs = [...subjects.map((s) => s?.ref), preview].filter((r): r is RefBody => r !== undefined);
  const once = [...new Map(refs.map((r) => [r.uri, r])).values()];
  return once.length > 0 ? { refs: once as unknown as Body[] } : {};
};

/** The body of a post. */
export function postBody({ text, picked = new Map(), media = [], emojis = [], quote, labels = [], preview }: Written): Body {
  const content = text.trim();
  const marks = marksIn(content, picked, emojis);
  // Facets count code points, and strings are indexed by UTF-16 units.
  const points = (unit: number) => [...content.slice(0, unit)].length;
  const of = <V extends string>(variant: V) => marks.map((m) => m.feature).filter((f): f is Extract<Mark['feature'], { variant: V }> => f.variant === variant);
  const mentions = [...new Set([...of('mention').map((f) => f.uri), ...(quote?.author ? [quote.author] : [])])].slice(0, MAX_MENTIONS);
  const topics = [...new Set(of('topic').map((f) => f.topic))].slice(0, MAX_TOPICS);
  const used = emojis.filter((e) => marks.some(({ feature }) => feature.variant === 'emoji' && feature.cid === e.cid));
  return {
    content,
    ...(marks.length > 0 ? { facets: marks.map(({ from, to, feature }) => ({ start: points(from), end: points(to), feature })) } : {}),
    ...(used.length > 0 ? { emojis: used as unknown as Body[] } : {}),
    ...(mentions.length > 0 ? { mentions } : {}),
    ...(topics.length > 0 ? { topics } : {}),
    ...(media.length > 0 ? { media } : {}),
    ...(labels.length > 0 ? { labels } : {}),
    ...(quote ? { quote: quote.uri } : {}),
    ...refsWith([quote], preview),
  };
}

/** The body of a comment that answers `parent`: a record of any kind, or anything else with a URI. */
export function commentBody(parent: Subject, written: Written): Body {
  const body = postBody(written);
  const all = [...parent.above, parent.uri];
  const ancestors = all.length > NEAREST_ANCESTORS + 1 ? [all[0], ...all.slice(-NEAREST_ANCESTORS)] : all;
  const mentions = [...new Set([...(parent.author ? [parent.author] : []), ...(Array.isArray(body.mentions) ? body.mentions : [])])].slice(0, MAX_MENTIONS);
  return {
    ...body,
    parent: parent.uri,
    ancestors,
    depth: parent.depth + 1,
    ...(mentions.length > 0 ? { mentions } : {}),
    ...refsWith([parent, written.quote], written.preview),
  };
}

/** The text with other names for people it mentions: what `nameOf` gives for each one's URI, if anything. */
export function withMentions(text: string, picked: PickedMentions = new Map(), nameOf: (uri: string) => string | undefined): string {
  const content = text.trim();
  let out = '';
  let at = 0;
  for (const { from, to, feature } of marksIn(content, picked, [])) {
    const name = feature.variant === 'mention' ? nameOf(feature.uri) : undefined;
    if (!name) continue;
    out += content.slice(at, from) + name;
    at = to;
  }
  return out + content.slice(at);
}

/** The Ankh identities a record names, whose homes it goes to as well. */
export const peopleIn = (body: Body): string[] => (Array.isArray(body.mentions) ? body.mentions : []).filter(isIdentity);

/** A slot that's new each time, of characters that a URI takes as they are. */
export function newSlot(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz234567';
  return [...crypto.getRandomValues(new Uint8Array(13))].map((b) => alphabet[b % alphabet.length]).join('');
}

/** The first web page that a text links. */
export function firstLink(text: string): string | undefined {
  for (const { feature } of marksIn(text, new Map(), [])) if (feature.variant === 'link' && feature.uri.startsWith('https://')) return feature.uri;
  return undefined;
}
