// Getting, saving and sharing the files that records name.

import { downloadBinaryFile, EXT_BY_MIME, inertFilename } from '@/lib/downloadFile';
import { shareImage } from '@/lib/share';

import { engine } from '../engine';
import type { FileRef } from '../engine/types';
import type { PictureBody } from './bodies';

/** A file's bytes, once they're known to be the ones its author named. */
export const loadFile = ({ url, cid, size, type, secret }: FileRef): Promise<Blob> =>
  engine.file({ url, cid, size, type, ...(secret ? { secret } : {}) });

export async function saveFile(file: FileRef, name: string): Promise<void> {
  const blob = await loadFile(file);
  await downloadBinaryFile(inertFilename(name), new Uint8Array(await blob.arrayBuffer()));
}

/** A picture's largest version. */
const largest = (picture: PictureBody): FileRef => picture.full ?? picture;

/** Saves a picture as large as there is one. `name` is without an extension. */
export async function savePicture(picture: PictureBody, name = largest(picture).cid): Promise<void> {
  const file = largest(picture);
  const ext = EXT_BY_MIME[file.type];
  await saveFile(file, ext ? `${name}.${ext}` : name);
}

export function sharePicture(picture: PictureBody): ReturnType<typeof shareImage> {
  const file = largest(picture);
  return shareImage(file.url, { load: () => loadFile(file), isSecret: !!file.secret });
}
