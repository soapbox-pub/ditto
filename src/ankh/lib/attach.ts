// Files as Ankh records take them (upstream's kinds/media.md), from those that
// Ditto's composer and pickers give: read, made to fit, and uploaded.

import { MAX_AVATAR_BYTES, MAX_IMAGE_BYTES } from '@ankh-protocol/ankh/kinds';

import type { AttachmentStage } from '@/components/AttachmentProgress';
import { readFileMeta, type FileMeta } from '@/lib/fileMetadata';
import { toViewableImage } from '@/lib/heic';
import { bestMime, fileCategory } from '@/lib/mediaUrls';
import { prepareVideo } from '@/lib/video/processVideo';

import { engine } from '../engine';
import type { FileRef } from '../engine/types';
import type { EmojiBody, MediaBody, PictureBody } from './bodies';
import { largePicture, prepareImage, readThumb, type PreparedImage } from './images';

const MAX_NAME = 255;
/** What's fetched from elsewhere to be attached. */
const MAX_FETCHED_BYTES = 30 * 1024 * 1024;

export type Upload = (bytes: Uint8Array, type: string) => Promise<FileRef>;

/** Uploads as `me`, to their file servers. */
export function uploaderFor(me: string, relays: string[]): Upload {
  let servers: Promise<string[]> | undefined;
  return async (bytes, type) => engine.upload(me, bytes, type, await (servers ??= engine.fileServers(me, relays)));
}

/** A media type as records have it: lowercase, without parameters. */
const plainType = (type: string): string => type.split(';')[0].trim().toLowerCase() || 'application/octet-stream';
const bytesOf = async (blob: Blob): Promise<Uint8Array> => new Uint8Array(await blob.arrayBuffer());
const field = (meta: FileMeta, name: string): string | undefined => meta.fields.find(([n]) => n === name)?.[1];

async function uploadPicture(picture: PreparedImage, upload: Upload): Promise<PictureBody> {
  const { width, height, thumbhash } = picture;
  return { ...(await upload(picture.bytes, picture.type)), width, height, thumbhash };
}

/** A moving picture stays as it is, as drawing it again would stop it. */
async function pictureBody(file: File, upload: Upload, large: boolean): Promise<PictureBody> {
  if (file.type === 'image/gif') {
    const { width, height, thumbhash } = await readThumb(file);
    const bytes = await bytesOf(file);
    if (bytes.length <= MAX_IMAGE_BYTES) return { ...(await upload(bytes, file.type)), width, height, thumbhash };
    // One too large to load unasked moves once it's opened.
    return { ...(await uploadPicture(await prepareImage(file, 'image'), upload)), full: { ...(await upload(bytes, file.type)), width, height } };
  }
  const small = await prepareImage(file, 'image');
  const body = await uploadPicture(small, upload);
  const full = large ? await largePicture(file, small) : undefined;
  return full ? { ...body, full: { ...(await upload(full.bytes, full.type)), width: full.width, height: full.height } } : body;
}

async function videoBody(file: File, upload: Upload, onStage: (stage: AttachmentStage) => void): Promise<MediaBody | undefined> {
  let last = 0;
  onStage({ step: 'compressing', progress: 0 });
  const prepared = await prepareVideo(file, {
    onProgress: (progress) => {
      const percent = Math.floor(progress * 100);
      if (percent !== last) onStage({ step: 'compressing', progress });
      last = percent;
    },
  });
  const [width, height] = (field(prepared.meta, 'dim') ?? '').split('x').map(Number);
  const durationMs = Math.round(Number(field(prepared.meta, 'duration')) * 1000);
  // Without a picture of it, nobody could tell what they'd be loading.
  if (!prepared.meta.preview || !(width > 0) || !(height > 0) || !(durationMs > 0)) return undefined;
  onStage({ step: 'uploading' });
  const [video, poster] = await Promise.all([
    bytesOf(prepared.file).then((bytes) => upload(bytes, plainType(prepared.file.type))),
    prepareImage(prepared.meta.preview, 'image').then((picture) => uploadPicture(picture, upload)),
  ]);
  return { variant: 'video', ...video, width, height, durationMs, poster };
}

/** Uploads a file as whichever of the four sorts it can be: what can't be shown is one to save. */
export async function attachFile(file: File, upload: Upload, { large = false, onStage = () => {} }: { large?: boolean; onStage?: (stage: AttachmentStage) => void } = {}): Promise<MediaBody> {
  const dot = file.name.lastIndexOf('.');
  const type = plainType(bestMime(file.type, dot > 0 ? file.name.slice(dot + 1).toLowerCase() : ''));
  const typed = type === file.type ? file : new File([file], file.name, { type });

  if (type.startsWith('image/')) {
    onStage({ step: 'preparing' });
    // What a camera adds may say where it was taken, so a picture that can't be
    // read isn't sent as it is. A drawing has none of that.
    if (type !== 'image/svg+xml') {
      const body = await pictureBody(await toViewableImage(typed), upload, large);
      return { variant: 'image', ...body };
    }
  }
  if (fileCategory(type) === 'video') {
    const video = await videoBody(typed, upload, onStage);
    if (video) return video;
  }
  onStage({ step: 'uploading' });
  if (type.startsWith('audio/')) {
    const durationMs = Math.round(Number(field(await readFileMeta(typed, type), 'duration')) * 1000);
    if (durationMs > 0) return { variant: 'audio', ...(await upload(await bytesOf(typed), type)), durationMs };
  }
  return { variant: 'file', ...(await upload(await bytesOf(typed), type)), name: [...(file.name || 'file')].slice(0, MAX_NAME).join('') };
}

export async function fetchFile(url: string): Promise<File> {
  const response = await fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit' });
  if (!response.ok) throw new Error('The file could not be fetched');
  const blob = await response.blob();
  if (blob.size > MAX_FETCHED_BYTES) throw new Error('The file is too large');
  const name = new URL(url).pathname.split('/').pop() || 'file';
  return new File([blob], name, { type: blob.type });
}

/** A GIF or sticker that was picked: a copy of it, so that readers don't ask where it came from. */
export async function attachUrl(url: string, upload: Upload): Promise<MediaBody> {
  return attachFile(await fetchFile(url), upload);
}

const emojis = new Map<string, Promise<EmojiBody>>();

/** A custom emoji from its picture. It's uploaded once, however often it's used. */
export function emojiFrom(name: string, url: string, me: string, upload: Upload): Promise<EmojiBody> {
  const key = [me, name, url].join(' ');
  let emoji = emojis.get(key);
  if (!emoji) {
    emoji = (async () => {
      const file = await fetchFile(url);
      const bytes = await bytesOf(file);
      const drawn = /^image\/(?:webp|png|jpeg|gif|avif)$/.test(file.type);
      if (drawn && bytes.length <= MAX_AVATAR_BYTES) {
        const { width, height } = await readThumb(file);
        return { ...(await upload(bytes, file.type)), width, height, name };
      }
      const small = await prepareImage(file, 'emoji');
      return { ...(await upload(small.bytes, small.type)), width: small.width, height: small.height, name };
    })();
    emojis.set(key, emoji);
    // The next one to use it tries again.
    emoji.catch(() => emojis.delete(key));
  }
  return emoji;
}
