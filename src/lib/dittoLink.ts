import type { AddrCoords } from '@/hooks/useEvent';
import { ankhPath, readAnkhPath } from '@/ankh/lib/paths';
import { nostrAddrUri, nostrEventUri, nostrPersonUri } from '@/ankh/lib/subject';
import * as nip19 from '@/lib/nip19';

/** What a link to one of Ditto's own pages leads to, on either network. */
export type DittoLink =
  | { type: 'person'; pubkey: string }
  | { type: 'event'; id: string; relays?: string[]; author?: string }
  | { type: 'addr'; addr: AddrCoords; relays?: string[] }
  | { type: 'ankh'; uri: string; relays: string[] };

const DITTO_ORIGIN = 'https://ditto.pub';
const NIP19_PATH = /^\/((?:npub|nprofile|note|nevent|naddr)1[02-9ac-hj-np-z]+)\/?$/;

/**
 * Reads a link to a person or a post on Ditto, by the identifiers that are at
 * its root: Nostr's (`/nevent1…`) and Ankh's (`/did:key:…`). That's on
 * ditto.pub, or wherever this copy of Ditto is or shares its links as.
 * Undefined for its other pages, and for all other sites.
 */
export function readDittoLink(url: string, shareOrigin?: string): DittoLink | undefined {
  if (!URL.canParse(url)) return undefined;
  const { origin, pathname, search } = new URL(url);
  const isOurs = origin === DITTO_ORIGIN || origin === window.location.origin
    || (!!shareOrigin && URL.canParse(shareOrigin) && origin === new URL(shareOrigin).origin);
  if (!isOurs) return undefined;

  const id = NIP19_PATH.exec(pathname)?.[1];
  if (id) return readNip19(id);

  // Some apps encode the colons of a DID. A slot stays as it is.
  const path = pathname.replace(/^\/did%3A[^/]+/i, (did) => did.replace(/%3A/gi, ':')).replace(/^(\/[^/]+)\/$/, '$1');
  const found = readAnkhPath(path, search);
  if (!found) return undefined;
  const { target, relays } = found;
  return { type: 'ankh', uri: target.type === 'person' ? target.identity : target.uri, relays };
}

function readNip19(id: string): DittoLink | undefined {
  try {
    const { type, data } = nip19.decode(id);
    switch (type) {
      case 'npub': return { type: 'person', pubkey: data };
      case 'nprofile': return { type: 'person', pubkey: data.pubkey };
      case 'note': return { type: 'event', id: data };
      case 'nevent': return { type: 'event', id: data.id, relays: data.relays, author: data.author };
      case 'naddr': {
        const { kind, pubkey, identifier, relays } = data;
        return { type: 'addr', addr: { kind, pubkey, identifier }, relays };
      }
    }
  } catch {
    // Mistyped: a link like any other.
  }
  return undefined;
}

/** What it leads to, by the URI that Ankh records name it by. */
export function uriOfDittoLink(link: DittoLink): string {
  switch (link.type) {
    case 'person': return nostrPersonUri(link.pubkey);
    case 'event': return nostrEventUri(link.id);
    case 'addr': return nostrAddrUri(link.addr);
    case 'ankh': return link.uri;
  }
}

/** The page in the app of something on Ankh that a link leads to. */
export const pathOfAnkhLink = ({ uri }: { uri: string }): string => ankhPath(uri) ?? '#';
