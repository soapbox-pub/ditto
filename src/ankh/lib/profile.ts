import type { Body } from '@ankh-protocol/ankh/record';

import { engine } from '../engine';
import type { PictureBody, ProfileBody } from './bodies';
import type { PreparedImage } from './images';

/** A profile as it's filled in. */
export interface AnkhProfileDraft {
  name: string;
  content: string;
  avatar?: PreparedImage;
  banner?: PreparedImage;
  /** The emoji that the avatar is cut out by, or `''` for none. It isn't part of the profile, but of how it looks. */
  shape?: string;
}

/** Puts what was filled in into a profile, over what's there already, whose other fields stay. */
export async function profileBody(me: string, draft: AnkhProfileDraft, before: ProfileBody, relays: string[]): Promise<Body> {
  const servers = draft.avatar || draft.banner ? await engine.fileServers(me, relays) : [];
  const upload = async (image: PreparedImage | undefined): Promise<PictureBody | undefined> => image && {
    ...(await engine.upload(me, image.bytes, image.type, servers)), width: image.width, height: image.height, thumbhash: image.thumbhash,
  };
  const [avatar, banner] = await Promise.all([upload(draft.avatar), upload(draft.banner)]);
  const { name: _name, content, ...rest } = before as Body;
  const next: Body = { ...rest, ...(avatar ? { avatar } : {}), ...(banner ? { banner } : {}) } as Body;
  if (draft.name.trim()) next.name = draft.name.trim();
  if (draft.content.trim()) next.content = draft.content.trim();
  // What marks places in the old text doesn't fit another.
  if (next.content !== content) for (const field of ['facets', 'mentions', 'topics']) delete next[field];
  return next;
}
