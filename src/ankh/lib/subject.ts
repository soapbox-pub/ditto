// What an Ankh record can be about: another record, or something elsewhere,
// such as a Nostr event, person or web page. It's named by its URI in the one
// form that all apps write (spec 02 §5.2), so that everything about it is found
// with one query. Nothing of the event itself is copied.

import { urlForm } from '@ankh-protocol/ankh/kinds';
import { refOf, uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import type { NostrEvent } from '@nostrify/nostrify';
import * as nip19 from '@/lib/nip19';

import { DITTO_RELAY } from '@/lib/appRelays';
import { COMMENT_KINDS, getNip10ThreadRoot, getParentEventHints } from '@/lib/nostrEvents';
import { isNostrId } from '@/lib/nostrId';
import { parseAddr, type ParsedAddr } from '@/lib/parseAddr';

import type { RefBody } from './bodies';
import { ankhPath } from './paths';

export interface Subject {
  uri: string;
  /** Who made it, by their URI, so that it's them who's told. */
  author?: string;
  /** What else is known of it, if anything. */
  ref?: RefBody;
  /** What's above it in its thread, the first first. */
  above: string[];
  /** How far below the first of its thread it is: 0 for the first. */
  depth: number;
}

/** Anything that Ditto lets one react to, answer, pass on or quote. */
export type SubjectSource = AnkhRecord | NostrEvent | URL | `#${string}`;

const MOST_RELAYS = 4;
/** Where Ditto says to find a Nostr event, as it does in Nostr's own tags. */
const NOSTR_HINT = urlForm(DITTO_RELAY)!;

export const isRecord = (x: unknown): x is AnkhRecord =>
  typeof x === 'object' && x !== null && 'author' in x && 'published' in x && typeof (x as { kind?: unknown }).kind === 'string';

export const nostrPersonUri = (pubkey: string): string => `nostr:${nip19.npubEncode(pubkey)}`;
export const nostrEventUri = (id: string): string => `nostr:${nip19.noteEncode(id)}`;
export const nostrAddrUri = ({ kind, pubkey, identifier }: ParsedAddr): string =>
  // A profile is its person.
  kind === 0 ? nostrPersonUri(pubkey) : `nostr:${nip19.naddrEncode({ kind, pubkey, identifier })}`;

const isReplaceable = (kind: number) => kind === 0 || kind === 3 || (kind >= 10_000 && kind < 20_000);
const isAddressableKind = (kind: number) => kind >= 30_000 && kind < 40_000;

/** A Nostr event's one URI: by its address if it has one, as its id changes with each edit. */
export function uriOfEvent(event: Pick<NostrEvent, 'id' | 'kind' | 'pubkey' | 'tags'>): string {
  if (!isReplaceable(event.kind) && !isAddressableKind(event.kind)) return nostrEventUri(event.id);
  const identifier = isAddressableKind(event.kind) ? (event.tags.find(([name]) => name === 'd')?.[1] ?? '') : '';
  return nostrAddrUri({ kind: event.kind, pubkey: event.pubkey, identifier });
}

/** The same for an event that nobody checked: undefined if it has none, as a preview of one that isn't signed yet. */
export function tryUriOfEvent(event: Parameters<typeof uriOfEvent>[0]): string | undefined {
  return isNostrId(event.id) && isNostrId(event.pubkey) ? uriOfEvent(event) : undefined;
}

/** The URI of web content or a NIP-73 identifier, or undefined if it has none that Ankh takes. */
export function uriOfExternal(content: URL | string): string | undefined {
  const text = content instanceof URL ? content.href : content.startsWith('isbn:') ? `urn:${content}` : content;
  if (!URL.canParse(text)) return undefined;
  const url = new URL(text);
  url.hash = '';
  return urlForm(url.href);
}

/** The other way round: what Nostr's `I` and `i` tags call something that's neither on Nostr nor a person. */
export function externalOfUri(uri: string): URL | undefined {
  const id = uri.replace(/^urn:(?=isbn:)/, '');
  return URL.canParse(id) ? new URL(id) : undefined;
}

/** The record that a NIP-22 comment answers, by its URI, if it answers one. */
export function ankhParentOf(event: Pick<NostrEvent, 'kind' | 'tags'>): string | undefined {
  if (!COMMENT_KINDS.has(event.kind)) return undefined;
  const uri = event.tags.find(([name]) => name === 'i')?.[1];
  return uri?.startsWith('ankh:') && ankhPath(uri) ? uri : undefined;
}

/** What a NIP-22 comment says is the first of its thread. */
function rootOfComment(event: NostrEvent): string | undefined {
  for (const [name, value] of event.tags) {
    if (name === 'A') {
      const addr = parseAddr(value);
      if (addr) return nostrAddrUri(addr);
    }
    if (name === 'E' && value && isNostrId(value)) return nostrEventUri(value);
    if (name === 'I' && value && URL.canParse(value)) return uriOfExternal(value);
  }
  return undefined;
}

/** A Nostr reply names the first of its thread and what it answers, but nothing between. */
function aboveEvent(event: NostrEvent): string[] {
  const nip10 = getNip10ThreadRoot(event);
  const addr = nip10?.type === 'addr' ? parseAddr(nip10.addr) : undefined;
  const root = event.kind === 1111 || event.kind === 1244
    ? rootOfComment(event)
    : addr ? nostrAddrUri(addr) : nip10?.type === 'event' && isNostrId(nip10.id) ? nostrEventUri(nip10.id) : undefined;
  if (!root) return [];
  const id = getParentEventHints(event)?.id;
  const parent = id && isNostrId(id) ? nostrEventUri(id) : ankhParentOf(event);
  return [...new Set([root, ...(parent ? [parent] : [])])];
}

export function subjectOf(source: SubjectSource, relays: readonly string[]): Subject {
  if (isRecord(source)) {
    const { ancestors, depth } = source.body;
    return {
      uri: uriOf(source),
      author: source.author,
      ref: refOf(source, relays.length > 0 ? relays.slice(0, MOST_RELAYS) : undefined) as unknown as RefBody,
      above: Array.isArray(ancestors) ? ancestors.filter((a): a is string => typeof a === 'string') : [],
      depth: typeof depth === 'number' ? depth : 0,
    };
  }
  if (source instanceof URL || typeof source === 'string') {
    const uri = uriOfExternal(source);
    if (!uri) throw new Error('Not something that has a URI');
    return { uri, above: [], depth: 0 };
  }
  const uri = uriOfEvent(source);
  const above = aboveEvent(source).filter((a) => a !== uri);
  return {
    uri,
    author: nostrPersonUri(source.pubkey),
    ref: { uri, relays: [NOSTR_HINT] },
    above,
    depth: above.length,
  };
}

/** What a `nostr:` URI names. */
export type NostrTarget =
  | { type: 'person'; pubkey: string }
  | { type: 'event'; id: string }
  | { type: 'addr'; addr: ParsedAddr };

export function nostrTargetOf(uri: string | undefined): NostrTarget | undefined {
  if (!uri?.startsWith('nostr:')) return undefined;
  try {
    const { type, data } = nip19.decode(uri.slice('nostr:'.length));
    switch (type) {
      case 'npub': return { type: 'person', pubkey: data };
      case 'nprofile': return { type: 'person', pubkey: data.pubkey };
      case 'note': return { type: 'event', id: data };
      case 'nevent': return { type: 'event', id: data.id };
      case 'naddr': return { type: 'addr', addr: { kind: data.kind, pubkey: data.pubkey, identifier: data.identifier } };
      default: return undefined;
    }
  } catch {
    return undefined;
  }
}
