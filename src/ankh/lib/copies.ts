// What someone on both networks posted on both. The original is on the network
// whose account is in front, and the other gets a copy, which names it: an event
// by a `proxy` tag (NIP-48), and a record by its `source` (spec 02 §2.10). A copy
// is written from what the user typed, at the same time as the original, and
// never made out of it.

import { cidHash, hex } from '@ankh-protocol/ankh/codec';
import type { AnkhRecord } from '@ankh-protocol/ankh/record';
import type { NostrEvent } from '@nostrify/nostrify';

import { extractHashtags } from '@/lib/hashtag';
import { extFromMime, urlExtension } from '@/lib/mediaUrls';
import { contentWarningTags, emojiTags } from '@/lib/noteTags';

import type { MediaBody, ProfileBody } from './bodies';
import { withMentions, type Written } from './compose';
import { ankhPath } from './paths';
import { nostrPersonUri, nostrTargetOf } from './subject';

const PROTOCOL = 'ankh';

export const proxyTag = (uri: string): string[] => ['proxy', uri, PROTOCOL];

/**
 * The record that an event says it's a copy of, by its URI. Anyone can say so:
 * whether it's true depends on whether its author is the record's (see
 * `useAnkhVersion`).
 */
export function recordCopiedBy(event: Pick<NostrEvent, 'tags'>): string | undefined {
  const uri = event.tags.find(([name, , protocol]) => name === 'proxy' && protocol === PROTOCOL)?.[1];
  return uri?.startsWith('ankh:') && ankhPath(uri) ? uri : undefined;
}

/** The event that a record says it's a copy of, by its id. It's as true as what `recordCopiedBy` gives (see `useNostrVersion`). */
export function eventCopiedBy(record: Pick<AnkhRecord, 'source'>): string | undefined {
  const target = nostrTargetOf(record.source);
  return target?.type === 'event' ? target.id : undefined;
}

/**
 * A file's address as Nostr's apps need it. Many tell a picture from a page by
 * how its address ends, and Ankh's have only a hash there (spec 11 §1). What's
 * after the `#` isn't sent to the relay.
 */
export function namedUrl({ url, type }: Pick<MediaBody, 'url' | 'type'>): string {
  const extension = extFromMime(type);
  return !extension || url.includes('#') || urlExtension(url) ? url : `${url}#.${extension}`;
}

/** NIP-92: what's known of a file that the content links. */
function imetaTag(media: MediaBody): string[] {
  const fields: [string, string | number | undefined][] = [
    ['url', namedUrl(media)],
    ['m', media.type],
    ['x', hex(cidHash(media.cid))],
    ['size', media.size],
    ['dim', 'width' in media ? `${media.width}x${media.height}` : undefined],
    ['duration', 'durationMs' in media ? Math.round(media.durationMs / 1000) : undefined],
    ['image', media.variant === 'video' ? namedUrl(media.poster) : undefined],
    ['summary', media.variant === 'file' ? media.name : undefined],
    ['alt', media.alt],
  ];
  return ['imeta', ...fields.flatMap(([name, value]) => (value === undefined ? [] : [`${name} ${value}`]))];
}

/** What a post passes on: an event, or the address of a page for what isn't on Nostr. */
export type CopiedQuote = { uri: string; tag: string[] } | { url: string };

/** The content and tags of a copy, but for those that say what it answers. */
export function copyOf(written: Written, { pubkeyOf, quote }: {
  /** The Nostr account of someone on Ankh, if they have one. */
  pubkeyOf: (identity: string) => string | undefined;
  quote?: CopiedQuote;
}): { content: string; tags: string[][] } {
  const people = new Set<string>();
  const text = withMentions(written.text, written.picked, (uri) => {
    const target = nostrTargetOf(uri);
    const pubkey = target ? (target.type === 'person' ? target.pubkey : undefined) : pubkeyOf(uri);
    if (!pubkey) return undefined;
    people.add(pubkey);
    return nostrPersonUri(pubkey);
  });
  const media = (written.media ?? []) as unknown as MediaBody[];
  const content = [
    text,
    media.map(namedUrl).join('\n'),
    quote && ('uri' in quote ? quote.uri : quote.url),
  ].filter(Boolean).join('\n\n');
  return {
    content,
    tags: [
      ...extractHashtags(text).map((t) => ['t', t]),
      ...[...people].map((pubkey) => ['p', pubkey]),
      ...(quote && 'tag' in quote ? [quote.tag] : []),
      ...(written.labels?.includes('sensitive') ? contentWarningTags() : []),
      ...emojiTags(text, (written.emojis ?? []).map(({ name, url }) => ({ shortcode: name, url }))),
      ...media.map(imetaTag),
    ],
  };
}

/** The fields of a Nostr profile (kind 0) that say the same as an Ankh one, for an account that's the same person's. */
export function metadataOf(profile: ProfileBody): Record<string, string> {
  const fields = {
    name: profile.name,
    about: profile.content,
    picture: profile.avatar?.url,
    banner: profile.banner?.url,
    website: profile.links?.[0]?.url,
  };
  return Object.fromEntries(Object.entries(fields).filter((f): f is [string, string] => !!f[1]));
}
