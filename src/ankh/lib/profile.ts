import type { Body } from '@ankh-protocol/ankh/record';
import type { NostrMetadata } from '@nostrify/nostrify';

import { profileName } from '@/lib/getDisplayName';
import { sanitizeUrl } from '@/lib/sanitizeUrl';

import { engine } from '../engine';
import { fetchFile } from './attach';
import { MAX_NAME, type PictureBody, type ProfileBody } from './bodies';
import { prepareImage, type PreparedImage } from './images';

const MAX_CONTENT = 10_000;

/** A profile as it's filled in. */
export interface AnkhProfileDraft {
  name: string;
  content: string;
  /** A new picture, or `null` if the one that was there is taken off. */
  avatar?: PreparedImage | null;
  banner?: PreparedImage;
  /** The emoji that the avatar is cut out by, or `''` for none. It isn't part of the profile, but of how it looks. */
  shape?: string;
}

/** Puts what was filled in into a profile, over what's there already, whose other fields stay. */
export async function profileBody(me: string, draft: AnkhProfileDraft, before: ProfileBody, relays: string[]): Promise<Body> {
  const servers = draft.avatar || draft.banner ? await engine.fileServers(me, relays) : [];
  const upload = async (image: PreparedImage | null | undefined): Promise<PictureBody | undefined> => image ? {
    ...(await engine.upload(me, image.bytes, image.type, servers)), width: image.width, height: image.height, thumbhash: image.thumbhash,
  } : undefined;
  const [avatar, banner] = await Promise.all([upload(draft.avatar), upload(draft.banner)]);
  const { name: _name, content, ...rest } = before as Body;
  const next: Body = { ...rest, ...(avatar ? { avatar } : {}), ...(banner ? { banner } : {}) } as Body;
  if (draft.avatar === null) delete next.avatar;
  if (draft.name.trim()) next.name = draft.name.trim();
  if (draft.content.trim()) next.content = draft.content.trim();
  // What marks places in the old text doesn't fit another.
  if (next.content !== content) for (const field of ['facets', 'mentions', 'topics']) delete next[field];
  return next;
}

/** What a Nostr profile says, as an Ankh one, over what's there already. A picture that can't be had is left out. */
export async function profileFromNostr(me: string, metadata: NostrMetadata, before: ProfileBody, relays: string[]): Promise<Body> {
  const picture = async (from: string | undefined, as: 'avatar' | 'image') => {
    const url = sanitizeUrl(from);
    return url ? fetchFile(url).then((file) => prepareImage(file, as)).catch(() => undefined) : undefined;
  };
  const text = (from: unknown, most: number) => (typeof from === 'string' ? [...from.trim()].slice(0, most).join('') : '');
  const [avatar, banner] = await Promise.all([picture(metadata.picture, 'avatar'), picture(metadata.banner, 'image')]);
  const { avatar: _avatar, banner: _banner, links: _links, ...rest } = before;
  const draft = { name: text(profileName(metadata), MAX_NAME), content: text(metadata.about, MAX_CONTENT), avatar, banner };
  const website = sanitizeUrl(metadata.website);
  return { ...(await profileBody(me, draft, rest, relays)), ...(website ? { links: [{ url: website }] } : {}) };
}
