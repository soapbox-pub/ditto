/**
 * Link previews for what's on Ankh: a person's page, `/<did>`, and a record's,
 * `/<did>/<id>` or `/<did>/<kind>/<slot>`. `src/npanel/preview.ts` hands these
 * over, and says where and how previews are run.
 *
 * npanel's sandbox asks Nostr's relays for a script, and checks what they send.
 * Ankh's relays are asked with `fetch`, so the records are checked here, by the
 * same `Reader` as in the app: their kinds' definitions, and their signatures.
 */

import { HOMES_KIND, POST_KIND, PROFILE_KIND } from '@ankh-protocol/ankh/kinds';
import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import type { NostrEvent, NostrFilter } from '@nostrify/nostrify';
import type { NRelay } from '@nostrify/types';

import { isValidAvatarShape } from '@/lib/avatarShape';
import { hexToHslString } from '@/lib/colorUtils';
import { eventPreview, type Listed, type Page, type Person, type Preview, profilePreview, readProfile, wordsOf } from '@/npanel/card';
import { DEFAULT_COLORS, drawProfile, drawTheme } from '@/npanel/draw';
import { about } from '@/npanel/kinds';
import type { CoreThemeColors } from '@/themes';

import { type Ask, askRelay, Reader } from '../engine/relays';
import type { AnkhQuery } from '../engine/types';
import { ARTICLE_KIND, PROFILE_THEME_KIND } from '../kinds/definitions';
import { asProfileTheme, type ProfileThemeBody, timeOf } from '../lib/bodies';
import { ankhPath, movedAnkhPath, personPath, readAnkhPath, targetOf } from '../lib/paths';
import { DITTO_ANKH_RELAYS, isRelayForAll } from '../lib/relayUrls';
import { nostrTargetOf } from '../lib/subject';
import { isOfPerson, readPerson, readRecord, type Subject, subjectUri } from './records';

interface Context {
  appName: string;
  /** The relays that this build of Ditto reads, if it's set to use others than usual. */
  relays: unknown;
  nostr: NRelay;
  signal: AbortSignal;
}

/** How many posts a person's page lists. */
const MAX_POSTS = 20;
/**
 * From how many of its author's devices they may be. Each has a key of its own,
 * whose root signature takes a fifth of a second to check in npanel's
 * interpreter, and a crawler is sent the page as published after 2.5 seconds.
 */
const MAX_KEYS = 2;
/** How many of someone's homes are asked for what Ditto's relays lack: npanel lets a preview fetch 16 times in all. */
const MAX_HOMES = 2;

export async function ankhPreview(url: URL, { appName, relays: configured, nostr, signal }: Context): Promise<Preview | null> {
  // A crawler may have encoded the colons of a DID. A slot stays as it is.
  const pathname = url.pathname.replace(/^(?:\/ankh)?\/[^/]+/, decodeURIComponent);
  const found = readAnkhPath((movedAnkhPath(pathname) ?? pathname).replace(/^(\/[^/]+)\/$/, '$1'), '');
  if (!found) return null;
  const { target } = found;
  const identity = target.type === 'person' ? target.identity : target.author;

  const own = Array.isArray(configured) ? configured.filter(isRelayForAll) : [];
  const relays = own.length > 0 ? own : DITTO_ANKH_RELAYS;
  const reader = new Reader();
  const ask = async (query: AnkhQuery, of = relays, by?: Ask) => (await reader.page(query, of, by)).records;
  /** The same, from someone's homes if Ditto's relays have nothing. */
  const askHomes = async (query: AnkhQuery, of: string): Promise<AnkhRecord[]> => {
    const records = await ask(query);
    if (records.length > 0) return records;
    const [homes] = await ask({ where: { author: of, kind: HOMES_KIND, slot: '' }, limit: 1 });
    const listed = Array.isArray(homes?.body.relays) ? homes.body.relays : [];
    const more = listed.filter(isRelayForAll).filter((relay) => !relays.includes(relay)).slice(0, MAX_HOMES);
    return more.length > 0 ? ask(query, more).catch(() => []) : [];
  };
  const pageAt = (path: string): Page => ({ url: url.origin + path, origin: url.origin, appName });

  /** Someone's page: who they are, drawn as their profile looks, and what they wrote last. */
  const ofPerson = async (): Promise<Preview | null> => {
    const [about, posts] = await Promise.all([
      askHomes({ where: { author: identity, kind: { $in: [PROFILE_KIND, PROFILE_THEME_KIND] }, slot: '' }, limit: 2 }, identity),
      ask({ where: { author: identity, kind: { $in: [POST_KIND, ARTICLE_KIND] } }, limit: MAX_POSTS }, relays, askFewKeys),
    ]);
    // A DID needs no profile to be someone's, but one that nothing is known of may be nobody's.
    if (about.length === 0 && posts.length === 0) return null;
    const person = readPerson(identity, about.find((e) => e.kind === PROFILE_KIND));
    const theme = about.map(asProfileTheme).find((t) => t !== undefined);
    const shape = isValidAvatarShape(theme?.shape) ? theme.shape : undefined;
    return {
      ...profilePreview(person, pageAt(personPath(identity)), posts.map(listed)),
      image: drawProfile(colorsOf(theme) ?? DEFAULT_COLORS, theme?.background?.url, person.picture, shape),
      twitter: 'summary_large_image',
    };
  };

  if (target.type === 'person') return ofPerson();

  // A record's URI says whose it is, so both are asked for at once.
  const recordAt = async (uri: string, author: string) => (await askHomes({ where: { 'meta.uri': uri }, limit: 1 }, author)).find((e) => uriOf(e) === uri);
  const personOf = async (did: string) => readPerson(did, (await ask({ where: { author: did, kind: PROFILE_KIND, slot: '' }, limit: 1 })).find((e) => e.author === did));
  const nostrPersonOf = async (pubkey: string) => readProfile((await nostr.query([{ kinds: [0], authors: [pubkey], limit: 1 }], { signal }))[0], pubkey);

  /** What a record is about, on either network. */
  const subjectAt = async (uri: string | undefined): Promise<Subject | undefined> => {
    const on = uri?.startsWith('ankh:') ? targetOf(uri) : undefined;
    if (on && on.type !== 'person') {
      const record = await recordAt(on.uri, on.author);
      const parts = record && readRecord(record);
      return parts && { record, about: { author: record.author, title: parts.title, text: parts.summary ?? wordsOf({ ...parts, title: undefined }), image: parts.image } };
    }
    const filter = nostrFilter(uri);
    const event: NostrEvent | undefined = filter && (await nostr.query([{ ...filter, limit: 1 }], { signal }))[0];
    const of = about(event);
    return of && { about: of };
  };

  const [record, author] = await Promise.all([recordAt(target.uri, identity), personOf(identity)]);
  if (!record) return null;
  if (isOfPerson(record)) return ofPerson();

  const subject = await subjectAt(subjectUri(record));
  const parts = readRecord(record, subject);
  if (!parts) return null;
  const people: Person[] = await Promise.all((parts.people ?? []).filter((id) => id !== identity).map((id) => (id.startsWith('did:') ? personOf(id) : nostrPersonOf(id))));

  const preview = eventPreview(undefined, parts, author, pageAt(ankhPath(target.uri)!), people);
  const colors = colorsOf(asProfileTheme(record));
  return colors ? { ...preview, image: drawTheme(colors, asProfileTheme(record)?.background?.url), twitter: 'summary_large_image' } : preview;
}

/** Asks for records, and leaves out those of all but the first few keys before they're checked. */
const askFewKeys: Ask = async (relay, query, signal) => {
  const page = await askRelay(relay, query, signal);
  const keys = [...new Set(page.records.map((e) => e.key))].slice(0, MAX_KEYS);
  return { ...page, records: page.records.filter((e) => keys.includes(e.key)) };
};

function colorsOf(theme: ProfileThemeBody | undefined): CoreThemeColors | undefined {
  const colors = theme?.colors;
  return colors && { background: hexToHslString(colors.background), text: hexToHslString(colors.text), primary: hexToHslString(colors.primary) };
}

/** A record in its author's list of posts. */
function listed(record: AnkhRecord): Listed {
  const parts = readRecord(record);
  return { path: ankhPath(uriOf(record))!, text: parts && wordsOf(parts), at: Math.floor(timeOf(record) / 1000) };
}

/** Where the Nostr event that a `nostr:` URI names is found. */
function nostrFilter(uri: string | undefined): NostrFilter | undefined {
  const target = nostrTargetOf(uri);
  switch (target?.type) {
    case 'event': return { ids: [target.id] };
    case 'addr': {
      const { kind, pubkey, identifier } = target.addr;
      return { kinds: [kind], authors: [pubkey], ...(kind >= 30_000 && kind < 40_000 ? { '#d': [identifier] } : {}) };
    }
    default: return undefined;
  }
}
