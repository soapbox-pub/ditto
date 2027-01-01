// How a profile looks: its theme, and the shape of its avatar. There's one
// record for both, so changing either keeps the other.

import type { Body } from '@ankh-protocol/ankh/record';

import { hexToHslString, hslStringToHex } from '@/lib/colorUtils';
import { resolveFontUrl } from '@/lib/fontLoader';
import { THEME_DEFINITION_KIND } from '@/lib/themeEvent';
import type { ThemeConfig, ThemeFont, ThemeSource } from '@/themes';

import type { FileRef } from '../engine/types';
import { fetchFile, type Upload } from './attach';
import type { PictureBody, ProfileThemeBody, ThemeFontBody } from './bodies';
import { prepareImage } from './images';
import { nostrAddrUri, nostrPersonUri, nostrTargetOf } from './subject';

const MAX_FONT_BYTES = 4 * 1024 * 1024;
const MAX_TITLE = 256;
const MAX_FAMILY = 128;

/** The fields that are the theme's, and not the avatar's shape or something newer that Ditto doesn't know. */
const THEME_FIELDS = ['title', 'colors', 'fonts', 'background', 'theme', 'mentions', 'refs'];

/** Whoever made a theme on Nostr, if that's where it's from. */
function sourceOf({ theme, mentions }: ProfileThemeBody): ThemeSource | undefined {
  const made = nostrTargetOf(theme);
  if (made?.type === 'addr' && made.addr.kind === THEME_DEFINITION_KIND) return { pubkey: made.addr.pubkey, identifier: made.addr.identifier };
  for (const uri of mentions ?? []) {
    const by = nostrTargetOf(uri);
    if (by?.type === 'person') return { pubkey: by.pubkey };
  }
  return undefined;
}

/** The theme that a record has, if it has more than a shape. Its files are where the record says, not checked yet. */
export function themeConfigOf(body: ProfileThemeBody | undefined): ThemeConfig | undefined {
  if (!body?.colors) return undefined;
  const { colors, title, fonts, background } = body;
  const font = (f: ThemeFontBody | undefined): ThemeFont | undefined => f && { family: f.family, url: f.url };
  return {
    colors: { background: hexToHslString(colors.background), text: hexToHslString(colors.text), primary: hexToHslString(colors.primary) },
    ...(title ? { title } : {}),
    font: font(fonts?.body),
    titleFont: font(fonts?.title),
    background: background && {
      url: background.url,
      mode: background.mode,
      dimensions: [background.width, background.height].join('x'),
      mimeType: background.type,
      ...(background.surfacePercent !== undefined ? { surfaceOpacity: background.surfacePercent / 100 } : {}),
    },
    source: sourceOf(body),
  };
}

type Uploaded = { font: FileRef } | { picture: PictureBody };

/** What was uploaded for themes, by its URL and by that of what it's a copy of, so that nothing is uploaded twice. */
const uploads = new Map<string, Uploaded>();

const FONT_TYPES: Record<string, string> = { '774f4632': 'font/woff2', '774f4646': 'font/woff', '4f54544f': 'font/otf', '00010000': 'font/ttf', '74727565': 'font/ttf' };

/** What sort of font bytes are, by how they start. Browsers and servers rarely know. */
const fontType = (bytes: Uint8Array): string | undefined => FONT_TYPES[[...bytes.slice(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join('')];

/** Uploads a font or picture for a theme, and gives its URL. */
export async function uploadForTheme(file: File, upload: Upload): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = fontType(bytes);
  if (type) {
    if (bytes.length > MAX_FONT_BYTES) throw new Error('The font is too large');
    const font = await upload(bytes, type);
    uploads.set(font.url, { font });
    return font.url;
  }
  const made = await prepareImage(file, 'image');
  const { width, height, thumbhash } = made;
  const picture = { ...(await upload(made.bytes, made.type)), width, height, thumbhash };
  uploads.set(picture.url, { picture });
  return picture.url;
}

/** A copy of a theme's file, unless it's one already. */
async function copied(url: string, upload: Upload): Promise<Uploaded> {
  const before = uploads.get(url);
  if (before) return before;
  const copy = uploads.get(await uploadForTheme(await fetchFile(url), upload))!;
  uploads.set(url, copy);
  return copy;
}

async function fontBody(font: ThemeFont | undefined, before: (ThemeFontBody | undefined)[], upload: Upload): Promise<ThemeFontBody | undefined> {
  const url = font && resolveFontUrl(font.family, font.url);
  // One that's only on this device can't be shown to others.
  if (!font || !url) return undefined;
  const same = before.find((f) => f && f.family === font.family && f.url === font.url);
  if (same) return same;
  const copy = await copied(url, upload);
  return 'font' in copy ? { family: [...font.family].slice(0, MAX_FAMILY).join(''), ...copy.font } : undefined;
}

async function backgroundBody(background: ThemeConfig['background'], before: ProfileThemeBody['background'], upload: Upload): Promise<ProfileThemeBody['background']> {
  if (!background) return undefined;
  let picture: PictureBody | undefined;
  if (before?.url === background.url) {
    const { url, type, cid, size, width, height, thumbhash } = before;
    picture = { url, type, cid, size, width, height, ...(thumbhash ? { thumbhash } : {}) };
  } else {
    const copy = await copied(background.url, upload);
    picture = 'picture' in copy ? copy.picture : undefined;
  }
  return picture && {
    ...picture,
    mode: background.mode ?? 'cover',
    ...(background.surfaceOpacity !== undefined ? { surfacePercent: Math.round(Math.min(1, Math.max(0, background.surfaceOpacity)) * 100) } : {}),
  };
}

/** A change to how a profile looks. What isn't given stays, and `null` takes it away. */
export interface LooksChange {
  shape?: string | null;
  theme?: ThemeConfig | null;
}

/** A record's body with a change made to it. Empty if nothing is left. `not` is a pubkey that isn't to be named, being the same person's. */
export async function changedLooks({ shape, theme }: LooksChange, before: ProfileThemeBody | undefined, upload: Upload, not?: string): Promise<Body> {
  const next = { ...before } as Record<string, unknown>;
  if (shape !== undefined) {
    if (shape) next.shape = shape;
    else delete next.shape;
  }
  if (theme !== undefined) for (const field of THEME_FIELDS) delete next[field];
  if (theme) {
    const fonts = [before?.fonts?.body, before?.fonts?.title];
    const body = await fontBody(theme.font, fonts, upload);
    // In that order, so that one font for both is uploaded once.
    const title = await fontBody(theme.titleFont, fonts, upload);
    const background = await backgroundBody(theme.background, before?.background, upload);
    const source = theme.source?.pubkey === not ? undefined : theme.source;
    Object.assign(next, {
      ...(theme.title?.trim() ? { title: [...theme.title.trim()].slice(0, MAX_TITLE).join('') } : {}),
      colors: { background: hslStringToHex(theme.colors.background), text: hslStringToHex(theme.colors.text), primary: hslStringToHex(theme.colors.primary) },
      ...(body || title ? { fonts: { ...(body ? { body } : {}), ...(title ? { title } : {}) } } : {}),
      ...(background ? { background } : {}),
      ...(source?.identifier !== undefined ? { theme: nostrAddrUri({ kind: THEME_DEFINITION_KIND, pubkey: source.pubkey, identifier: source.identifier }) } : {}),
      ...(source ? { mentions: [nostrPersonUri(source.pubkey)] } : {}),
    });
  }
  return ('shape' in next || 'colors' in next ? next : {}) as Body;
}
