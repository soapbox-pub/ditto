/**
 * Ditto's link previews, for npanel to show crawlers.
 *
 * npanel runs this for a crawler asking for one of the pages `routes` names —
 * `/npub1…`, `/nevent1…`, `/naddr1…` or `/name@domain` — in a QuickJS sandbox
 * with an `OffscreenCanvas` that draws text in the gateway's fonts. It's built
 * into `dist/.well-known/npanel/preview.js` by `vite.config.ts`. What it
 * returns is all a crawler gets: `null` leaves the page as published.
 *
 * Every kind Ditto renders has a preview (`kinds.ts`), with the event's own
 * title, description and image, and the event as an article a search engine
 * can read. Profiles, themes and color moments get images drawn the way
 * ditto-server drew them (`draw.ts`), and a Blobbi is drawn as the app draws
 * it (`blobbi.ts`).
 *
 * A preview says who did what: "Alex reacted 👍 to Sam's post", with the
 * post's words and picture. So it fetches the event a reaction, vote, award
 * or status change is about, and the profiles of the people its title names.
 * A bird detection gets the bird's picture from Wikipedia (`species.ts`), a
 * book review the book's title and cover from Open Library (`books.ts`).
 *
 * A profile's page links to their newest posts, so a crawler can find them.
 * Every page names its canonical URL — a profile's npub, an event's address
 * as the app links it — so `/npub1…`, `/nprofile1…` and `/name@domain` are
 * one page to a search engine, as are `/note1…` and `/nevent1…`.
 *
 * The pages of what's on Ankh, `/did:key:…`, are `src/ankh/npanel/preview.ts`'s.
 * It's imported only for them, so that no other page waits for the kinds'
 * hashes and the signature schemes that loading it works out.
 */

import type { NostrEvent, NostrFilter } from '@nostrify/nostrify';
import type { NRelay } from '@nostrify/types';
import * as nip19 from '@/lib/nip19';

import { getAvatarShape } from '@/lib/avatarShape';
import { getColors } from '@/lib/colorMomentUtils';
import { encodeEventAddress } from '@/lib/encodeEvent';
import { ACTIVE_THEME_KIND, parseActiveProfileTheme, parseThemeDefinition, THEME_DEFINITION_KIND } from '@/lib/themeEvent';

import { blobbiPicture } from './blobbi';
import { book } from './books';
import { eventPreview, listed, type Page, type Preview, profilePreview, readProfile } from './card';
import { DEFAULT_COLORS, drawPalette, drawProfile, drawSvg, drawTheme, type Layout, LAYOUTS } from './draw';
import { escape } from './html';
import { birdNames, isHex64, paragraph, read, reference, reviewedIsbn, SUPPORTED, tag, who } from './kinds';
import { heard, species, wikidataId } from './species';

interface Context {
  nostr: NRelay;
  signal: AbortSignal;
}

const COLOR_MOMENT_KIND = 3367;
const BIRD_DETECTION_KIND = 2473;
const BOOK_REVIEW_KIND = 31985;
const BLOBBI_KIND = 31124;

/** What a profile's page lists of their posts: notes, pictures, videos and articles. */
const POST_KINDS = [1, 20, 21, 22, 30023];
/** How many: npanel lets a preview have 50 events in all. */
const MAX_POSTS = 20;

export default {
  /**
   * The pages previewed, as URLPattern pathnames: one segment that is a NIP-19
   * entity or a NIP-05 name, with or without an `@` in front, as `preview`
   * reads it. Everything else is never run for, and keeps one page for
   * everyone.
   */
  routes: [
    String.raw`/:id((?:@|%40)?n(?:pub|profile|ote|event|addr)1[02-9ac-hj-np-z]+){/}?`,
    String.raw`/:name((?:@|%40)?[\w.+-]+(?:@|%40)[\w-]+(?:\.[\w-]+)+){/}?`,
    // Someone on Ankh, or a record of theirs, where such pages are and where they were.
    String.raw`{/ankh}?/:did(did(?::|%3[Aa])key(?::|%3[Aa])[\w-]+){/:rest(.*)}?`,
  ],

  async preview(request: Request, { nostr, signal }: Context): Promise<Preview | null> {
    const url = new URL(request.url);
    const config = dittoConfig();
    const appName = typeof config.appName === 'string' && config.appName ? config.appName : 'Ditto';

    if (/^\/(?:ankh\/)?did(?::|%3a)/i.test(url.pathname)) {
      const { ankhPreview } = await import('@/ankh/npanel/preview');
      return ankhPreview(url, { appName, relays: config.ankhRelays, nostr, signal });
    }

    const segment = decodeURIComponent(url.pathname.slice(1)).replace(/^@/, '').replace(/\/$/, '');
    const first = async (filter: NostrFilter) => (await nostr.query([{ ...filter, limit: 1 }], { signal }))[0];

    const found = await subject(segment, first);
    if (!found) return null;
    const { event } = found;
    // A profile is at its npub, and an event at the address the app links
    // it by, whichever of the paths that show it was asked for.
    const path = event.kind === 0 ? nip19.npubEncode(event.pubkey) : encodeEventAddress(event);
    const page: Page = { url: `${url.origin}/${path}`, origin: url.origin, appName };

    if (event.kind === 0) {
      const [theme, posts] = await Promise.all([
        first({ kinds: [ACTIVE_THEME_KIND], authors: [event.pubkey] }),
        nostr.query([{ kinds: POST_KINDS, authors: [event.pubkey], limit: MAX_POSTS }], { signal }),
      ]);
      return profile(event, theme, posts, page);
    }

    // At once: the event it's about, for a kind whose preview is made of one
    // — what was reacted to, voted in, closed, awarded or found — and what
    // Wikipedia says of a bird heard, or Open Library of a book reviewed.
    const filter = reference(event);
    const wikidata = event.kind === BIRD_DETECTION_KIND ? wikidataId(event) : undefined;
    const isbn = event.kind === BOOK_REVIEW_KIND ? reviewedIsbn(event) : undefined;
    const [ref, sighted, reviewed] = await Promise.all([
      filter ? first(filter) : undefined,
      wikidata ? species(wikidata, signal) : undefined,
      isbn ? book(isbn, signal) : undefined,
    ]);

    const parts = read(event, ref);
    if (!parts) return null;
    if (event.kind === BIRD_DETECTION_KIND) {
      // Who heard what, with the bird's picture.
      const names = birdNames(event);
      const bird = sighted?.name ?? names.common ?? names.scientific;
      if (bird) parts.named = (name) => ({ title: heard(who(name, event.pubkey), bird) });
      parts.image = sighted?.image ?? parts.image;
      parts.summary = sighted?.extract ?? parts.summary;
    }
    if (reviewed) {
      // Who reviewed what, with its cover.
      const what = reviewed.author ? `${reviewed.title} by ${reviewed.author}` : reviewed.title;
      parts.named = (name) => ({ title: `${who(name, event.pubkey)} reviewed ${what}` });
      parts.lead = paragraph(escape(what)) + parts.lead;
      parts.image = reviewed.cover ?? parts.image;
    }

    // The profiles of whoever it's attributed to — a repost's original
    // author, a zap's sender — and of the others its title names, in one
    // query, but for the one fetched beside it.
    const pubkeys = [...new Set([parts.author, ...(parts.people ?? [])])];
    const wanted = pubkeys.filter((pubkey) => pubkey !== found.profile?.pubkey);
    const profiles = wanted.length ? await nostr.query([{ kinds: [0], authors: wanted, limit: wanted.length }], { signal }) : [];
    if (found.profile) profiles.push(found.profile);
    const profileOf = (pubkey: string) => readProfile(newest(profiles.filter((p) => p.pubkey === pubkey)), pubkey);
    const preview = eventPreview(event.kind, parts, profileOf(parts.author), page, pubkeys.map(profileOf));

    switch (event.kind) {
      case ACTIVE_THEME_KIND:
      case THEME_DEFINITION_KIND: {
        const theme = event.kind === THEME_DEFINITION_KIND ? parseThemeDefinition(event) : parseActiveProfileTheme(event);
        return { ...preview, image: drawTheme(theme?.colors ?? DEFAULT_COLORS, theme?.background?.url), twitter: 'summary_large_image' };
      }
      case COLOR_MOMENT_KIND: {
        const colors = getColors(event.tags);
        if (!colors.length) return preview;
        const layout = tag(event, 'layout');
        const content = event.content.trim();
        // One or two characters of content are an emoji drawn on top.
        const emoji = [...content].length <= 2 && /\p{Extended_Pictographic}/u.test(content) ? content : undefined;
        const image = drawPalette(colors, LAYOUTS.includes(layout as Layout) ? layout as Layout : 'horizontal', emoji);
        return { ...preview, image, twitter: 'summary_large_image' };
      }
      case BLOBBI_KIND: {
        const picture = blobbiPicture(event);
        return picture ? { ...preview, image: drawSvg(picture), twitter: 'summary_large_image' } : preview;
      }
      default:
        return preview;
    }
  },
};

/** A profile's preview: its avatar, cut to its shape, drawn on its theme, or on the default colours if it has none. */
function profile(event: NostrEvent, theme: NostrEvent | undefined, posts: NostrEvent[], page: Page): Preview {
  const profile = readProfile(event, event.pubkey);
  const preview = profilePreview(profile, page, posts.filter((post) => post.pubkey === event.pubkey).map(listed));
  const shape = getAvatarShape(profile.fields);
  const active = theme ? parseActiveProfileTheme(theme) : null;
  return {
    ...preview,
    image: drawProfile(active?.colors ?? DEFAULT_COLORS, active?.background?.url, profile.picture, shape),
    twitter: 'summary_large_image',
  };
}

/** The event a page's path names, if it's of a kind previewed here, and its author's profile, where that came along. */
async function subject(
  segment: string,
  first: (filter: NostrFilter) => Promise<NostrEvent | undefined>,
): Promise<{ event: NostrEvent; profile?: NostrEvent } | undefined> {
  const profileOf = async (pubkey: string) => mapEvent(await first({ kinds: [0], authors: [pubkey] }));

  if (segment.includes('@')) {
    const pubkey = await nip05(segment);
    return pubkey ? profileOf(pubkey) : undefined;
  }

  let decoded: nip19.DecodedResult;
  try {
    decoded = nip19.decode(segment);
  } catch {
    return undefined;
  }
  switch (decoded.type) {
    case 'npub':
      return profileOf(decoded.data);
    case 'nprofile':
      return profileOf(decoded.data.pubkey);
    case 'note':
      return mapEvent(await first({ ids: [decoded.data] }));
    case 'nevent': {
      const { id, author, kind } = decoded.data;
      // An nevent that says it's of a kind with no preview isn't worth a query.
      if (kind !== undefined && !SUPPORTED.includes(kind)) return undefined;
      if (!author || !isHex64(author)) return mapEvent(await first({ ids: [id] }));
      const [event, profile] = await Promise.all([first({ ids: [id] }), first({ kinds: [0], authors: [author] })]);
      // Asking again by its author looks on the relays they write to.
      const found = event ?? await first({ ids: [id], authors: [author] });
      return found && { event: found, profile };
    }
    case 'naddr': {
      const { kind, pubkey, identifier } = decoded.data;
      if (!SUPPORTED.includes(kind)) return undefined;
      const address: NostrFilter = kind >= 30000 && kind < 40000 ? { kinds: [kind], authors: [pubkey], '#d': [identifier] } : { kinds: [kind], authors: [pubkey] };
      const [event, profile] = await Promise.all([first(address), kind === 0 ? undefined : first({ kinds: [0], authors: [pubkey] })]);
      return event && { event, profile };
    }
    default:
      return undefined;
  }
}

function newest(events: NostrEvent[]): NostrEvent | undefined {
  return events.reduce<NostrEvent | undefined>((a, b) => (!a || b.created_at > a.created_at ? b : a), undefined);
}

function mapEvent(event: NostrEvent | undefined): { event: NostrEvent } | undefined {
  return event && { event };
}

/** The pubkey a NIP-05 name stands for. */
async function nip05(address: string): Promise<string | undefined> {
  const at = address.lastIndexOf('@');
  const name = address.slice(0, at).toLowerCase() || '_';
  const domain = address.slice(at + 1).toLowerCase();
  try {
    const response = await fetch(`https://${domain}/.well-known/nostr.json?name=${encodeURIComponent(name)}`);
    if (!response.ok) return undefined;
    const document = await response.json() as { names?: Record<string, unknown> };
    const pubkey = document.names?.[name];
    return typeof pubkey === 'string' && isHex64(pubkey.toLowerCase()) ? pubkey.toLowerCase() : undefined;
  } catch {
    return undefined;
  }
}

/** The app serving the page, as its build was configured. */
function dittoConfig(): { appName?: unknown; ankhRelays?: unknown } {
  try {
    return (JSON.parse(import.meta.env.DITTO_CONFIG) as object | null) ?? {};
  } catch {
    return {};
  }
}
