// 02 §5.1 and 04 §1: addresses, `ankh:<identity>/<kind>/<slot>`, and regular
// records' URIs, `ankh:<identity>/<id>`. Links (02 §5.3) are either, or a
// person, with relays to find it on.

import { isWellFormedIdentity } from './algs.ts';
import { decodeSlot, encodeSlot, isWellFormedCid, utf8 } from './codec.ts';

/** 02 §2.5: a slot is at most 512 bytes in UTF-8, so its address fits a `url` of 2,048 characters, at three for each byte (02 §5.1). */
export const MAX_SLOT_BYTES = 512;

const SCHEME = 'ankh:';

/** The parts of an address (04 §1). */
export interface Address {
  author: string;
  kind: string;
  slot: string;
}

/** 02 §5.1: an address as one string, with its slot percent-encoded: `ankh:<author>/<kind>/<slot>`. */
export function formatAddress(author: string, kind: string, slot: string): string {
  return `${SCHEME}${author}/${kind}/${encodeSlot(slot)}`;
}

/**
 * 02 §5.1: the parts of an address in its one canonical form: an identity, a
 * kind (a CID, 03 §2) and a slot. Undefined if it isn't one. The identity and
 * kind need only be well-formed, whether or not this version supports them, so
 * that an address of a later version's identity or kind is still one.
 */
export function parseAddress(s: unknown): Address | undefined {
  if (typeof s !== 'string' || !s.startsWith(SCHEME)) return undefined;
  const parts = s.slice(SCHEME.length).split('/');
  if (parts.length !== 3) return undefined;
  const [author, kind, encoded] = parts as [string, string, string];
  const slot = decodeSlot(encoded);
  if (!isWellFormedIdentity(author) || !isWellFormedCid(kind) || slot === undefined || utf8(slot).length > MAX_SLOT_BYTES) return undefined;
  return { author, kind, slot };
}

/** The parts of a regular record's URI (02 §5.1). */
export interface RecordUri {
  author: string;
  id: string;
}

/** 02 §5.1: a regular record's URI, `ankh:<author>/<id>`. */
export function formatRecordUri(author: string, id: string): string {
  return `${SCHEME}${author}/${id}`;
}

/**
 * 02 §5.1: the parts of a regular record's URI in its one form: an identity and
 * an id, both well-formed. Undefined if it isn't one.
 */
export function parseRecordUri(s: unknown): RecordUri | undefined {
  if (typeof s !== 'string' || !s.startsWith(SCHEME)) return undefined;
  const parts = s.slice(SCHEME.length).split('/');
  if (parts.length !== 2) return undefined;
  const [author, id] = parts as [string, string];
  return isWellFormedIdentity(author) && isWellFormedCid(id) ? { author, id } : undefined;
}

/** Is this a well-formed address in its one form (02 §5.1)? */
export function isAddress(x: unknown): x is string {
  return parseAddress(x) !== undefined;
}

/** 02 §5.3: how many of a link's relays count. */
export const MAX_LINK_RELAYS = 4;

/** A link's parts (02 §5.3): what it leads to, relays to find it on, and its other parameters, the first of each name. */
export interface Link {
  uri: string;
  relays: string[];
  parameters: Record<string, string>;
}

const LOOPBACK = /^(127\.\d+\.\d+\.\d+|localhost|\[::1\])$/i;
/** The hosts whose relays may use `http` (07 §1.1). */
const MAY_USE_HTTP = new RegExp(`${LOOPBACK.source}|\\.onion$`, 'i');

/** Is a URL on this machine, so that it means nothing to anyone elsewhere? */
export const isLoopback = (url: string): boolean => LOOPBACK.test(new URL(url).hostname);

/** 07 §1.1: a relay's URL, an origin and `/`: of `https`, or `http` on loopback or at a `.onion` address. */
export function isRelayUrl(x: unknown): x is string {
  if (typeof x !== 'string' || !URL.canParse(x)) return false;
  const { origin, protocol, hostname } = new URL(x);
  return x === `${origin}/` && (protocol === 'https:' || (protocol === 'http:' && MAY_USE_HTTP.test(hostname)));
}

/** 07 §1.2: what's at a path after a relay's origin. After the `path` in its information document, that's its base URL. */
export const atRelay = (relay: string, path: string): string => new URL(relay).origin + path;

/** A relay's URL in its one form (07 §1.1), from what someone typed, which may be a host alone. Throws if it can't be one. */
export function relayUrlFrom(typed: string): string {
  const s = typed.trim();
  let u: URL;
  try {
    const whole = /^[a-z][a-z0-9+.-]*:\/\//i.test(s);
    u = new URL(whole ? s : `https://${s}`);
    if (!whole && MAY_USE_HTTP.test(u.hostname)) u = new URL(`http://${s}`);
  } catch {
    throw new Error('That isn’t a URL. A relay’s is like https://relay.example.com.');
  }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && MAY_USE_HTTP.test(u.hostname))) throw new Error('A relay is at an https URL.');
  if (u.href !== `${u.origin}/`) throw new Error(`A relay’s URL ends with its host: ${u.origin}.`);
  return u.href;
}

/** What a parameter's value may have as it is: what a query may (RFC 3986 §3.4), but for what separates parameters, and `+`, which some read as a space. */
const parameterValue = (s: string) => encodeURIComponent(s).replace(/%(?:2F|3A|40|3F|2C|3B|24)/g, (x) => decodeURIComponent(x));

/** 02 §5.3: parameters, as a link has them after what it leads to. */
export const linkQuery = (parameters: readonly (readonly [string, string])[]): string => parameters.map(([name, value], i) => `${i ? '&' : '?'}${name}=${parameterValue(value)}`).join('');

/** 02 §5.3: the relays among a link's parameters that count. */
export function relaysIn(parameters: URLSearchParams): string[] {
  const relays = new Set(parameters.getAll('relay').filter((r) => isRelayUrl(r) && !(r.startsWith('http:') && isLoopback(r))));
  return [...relays].slice(0, MAX_LINK_RELAYS);
}

/** 02 §5.3: a link to a record or an address by its URI, or to a person by their DID. */
export function formatLink(to: string, relays: readonly string[] = [], parameters: Readonly<Record<string, string>> = {}): string {
  const uri = isWellFormedIdentity(to) ? SCHEME + to : to;
  const all = [...relays.map((r) => ['relay', r] as const), ...Object.entries(parameters)];
  return uri + all.map(([name, value], i) => `${i ? '&' : '?'}${name}=${parameterValue(value)}`).join('');
}

/** 02 §5.3: the parts of a link, a person's `uri` being their DID. Undefined if it leads to nothing with a URI. */
export function parseLink(s: unknown): Link | undefined {
  if (typeof s !== 'string' || !s.startsWith(SCHEME)) return undefined;
  const [before] = s.split('#', 1) as [string];
  const at = before.indexOf('?');
  const named = at < 0 ? before : before.slice(0, at);
  const person = named.slice(SCHEME.length);
  const uri = isWellFormedIdentity(person) ? person : isAddress(named) || parseRecordUri(named) ? named : undefined;
  if (uri === undefined) return undefined;
  const query = new URLSearchParams(at < 0 ? '' : before.slice(at));
  const parameters = new Map<string, string>();
  for (const [name, value] of query) if (name !== 'relay' && !parameters.has(name)) parameters.set(name, value);
  return { uri, relays: relaysIn(query), parameters: Object.fromEntries(parameters) };
}
