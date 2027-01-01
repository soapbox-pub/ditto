// Pictures as Ankh records take them: small enough to load unasked, with their
// size in pixels and a ThumbHash (upstream's kinds/media.md). Drawing one again
// also leaves out what the camera added, such as where it was taken.

import { b64u } from '@ankh-protocol/ankh/codec';
import { MAX_AVATAR_BYTES, MAX_IMAGE_BYTES } from '@ankh-protocol/ankh/kinds';
import { rgbaToThumbHash } from 'thumbhash';

export interface PreparedImage {
  bytes: Uint8Array;
  type: string;
  width: number;
  height: number;
  thumbhash: string;
}

const LIMITS = {
  avatar: { bytes: MAX_AVATAR_BYTES, side: 512 },
  image: { bytes: MAX_IMAGE_BYTES, side: 2048 },
  emoji: { bytes: MAX_AVATAR_BYTES, side: 256 },
};
/** The longest side that a ThumbHash is made from. */
const THUMB_SIDE = 100;
const QUALITIES = [0.85, 0.7, 0.5];
const FULL_QUALITY = 0.92;

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

function draw(source: ImageBitmap, side: number, square: boolean): HTMLCanvasElement {
  const cut = square ? Math.min(source.width, source.height) : undefined;
  const [w, h] = [cut ?? source.width, cut ?? source.height];
  const scale = Math.min(1, side / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas');
  context.drawImage(source, (source.width - w) / 2, (source.height - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** A picture's size, and the ThumbHash that stands for it. */
export async function readThumb(file: Blob, square = false): Promise<{ width: number; height: number; thumbhash: string }> {
  const source = await createImageBitmap(file);
  try {
    return { width: source.width, height: source.height, thumbhash: thumbhashOf(source, square) };
  } finally {
    source.close();
  }
}

function thumbhashOf(source: ImageBitmap, square: boolean): string {
  const thumb = draw(source, THUMB_SIDE, square);
  const pixels = thumb.getContext('2d')!.getImageData(0, 0, thumb.width, thumb.height);
  return b64u.encode(rgbaToThumbHash(thumb.width, thumb.height, pixels.data));
}

/** A larger copy to open, for those who send pictures in full. Undefined if there's no more to see in it. */
export async function largePicture(file: Blob, small: PreparedImage): Promise<Omit<PreparedImage, 'thumbhash'> | undefined> {
  const source = await createImageBitmap(file);
  try {
    if (Math.max(source.width, source.height) <= Math.max(small.width, small.height)) return undefined;
    const canvas = draw(source, Math.max(source.width, source.height), false);
    const blob = await toBlob(canvas, 'image/jpeg', FULL_QUALITY);
    return blob ? { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type, width: canvas.width, height: canvas.height } : undefined;
  } finally {
    source.close();
  }
}

/** Scales and compresses a picture until it fits. An avatar is cut square. */
export async function prepareImage(file: Blob, as: keyof typeof LIMITS): Promise<PreparedImage> {
  const { bytes: most, side: longest } = LIMITS[as];
  const source = await createImageBitmap(file);
  try {
    const thumbhash = thumbhashOf(source, as === 'avatar');

    for (let side = longest; side >= 32; side = Math.round(side * 0.75)) {
      const canvas = draw(source, side, as === 'avatar');
      for (const quality of QUALITIES) {
        // A browser that can't write WebP writes PNG instead, which is far larger than JPEG.
        let blob = await toBlob(canvas, 'image/webp', quality);
        if (blob?.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality);
        if (blob && blob.size <= most) {
          return { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type, width: canvas.width, height: canvas.height, thumbhash };
        }
      }
    }
  } finally {
    source.close();
  }
  throw new Error('The picture does not fit');
}
