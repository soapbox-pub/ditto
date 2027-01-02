// The pages of what's on Ankh, at the root like those of Nostr's identifiers:
// `/` and what follows `ankh:` in a URI (spec 02 §5), which starts with a DID,
// as no other path does.

import { formatLink, parseAddress, parseLink, parseRecordUri } from '@ankh-protocol/ankh/address';
import { isIdentity } from '@ankh-protocol/ankh/algs';

const ROOT = '/';
const SCHEME = 'ankh:';

/** What an Ankh page is of: a person by their DID, or a record by its URI. */
export type AnkhTarget =
  | { type: 'person'; identity: string }
  | { type: 'record'; uri: string; author: string; id: string }
  | { type: 'address'; uri: string; author: string; kind: string; slot: string };

export function targetOf(uri: string): AnkhTarget | undefined {
  if (isIdentity(uri)) return { type: 'person', identity: uri };
  const address = parseAddress(uri);
  if (address) return { type: 'address', uri, author: address.author, kind: address.kind, slot: address.slot };
  const record = parseRecordUri(uri);
  return record ? { type: 'record', uri, author: record.author, id: record.id } : undefined;
}

/** Whose record a URI is of, if it's of one. */
export function authorIn(uri: string | undefined): string | undefined {
  const target = uri ? targetOf(uri) : undefined;
  return target && target.type !== 'person' ? target.author : undefined;
}

/** What kind of record a URI is of, if it says: only an address does. */
export function kindIn(uri: string | undefined): string | undefined {
  const target = uri ? targetOf(uri) : undefined;
  return target?.type === 'address' ? target.kind : undefined;
}

/** The page of a person or a record. Undefined for anything else, such as a web page a post links. */
export function ankhPath(uri: string): string | undefined {
  if (!targetOf(uri)) return undefined;
  return ROOT + (uri.startsWith(SCHEME) ? uri.slice(SCHEME.length) : uri);
}

/** The page of someone whose identity is known to be one. */
export const personPath = (identity: string): string => ROOT + identity;

/** Is a path's first segment a DID, so that the page is Ankh's? */
export const isDidSegment = (segment: string): boolean => segment.startsWith('did:');

/** What the page at a path is of, and the relays its address names. */
export function readAnkhPath(pathname: string, search: string): { target: AnkhTarget; relays: string[] } | undefined {
  if (!pathname.startsWith(ROOT)) return undefined;
  const link = parseLink(SCHEME + pathname.slice(ROOT.length) + search);
  const target = link && targetOf(link.uri);
  return target ? { target, relays: link.relays } : undefined;
}

/** The page of whatever a user pasted: a DID, or an `ankh:` link with its relays. */
export function pathOfPasted(text: string): string | undefined {
  const trimmed = text.trim();
  const identity: boolean = isIdentity(trimmed);
  if (identity) return personPath(trimmed);
  const link = parseLink(trimmed);
  const path = link && ankhPath(link.uri);
  if (!path) return undefined;
  const at = trimmed.indexOf('?');
  return path + (at < 0 ? '' : trimmed.slice(at));
}

/** An `ankh:` link that says where to find what it leads to. */
export const ankhLink = (uri: string, relays: readonly string[]): string => formatLink(uri, relays.slice(0, 2));

/** A DID, short enough to show: its ends are what tell it apart. */
export const shortIdentity = (identity: string): string => `${identity.slice(8, 15)}…${identity.slice(-4)}`;
