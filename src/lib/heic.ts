import { ImageDecodeError } from '@/lib/uploadError';

/** Quality of the JPEG a HEIC becomes; it may be resized and encoded once more. */
const JPEG_QUALITY = 0.92;

/** Longest a conversion may run before it counts as failed. */
const CONVERT_TIMEOUT_MS = 60_000;

const HEIC_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs']);

/**
 * Whether a file starts like a HEIC/HEIF photo. Read from its bytes, because
 * most desktop browsers report no type for one and phones sometimes name one
 * `.jpg`. AVIF shares the container but every browser draws it, so it doesn't count.
 */
export function isHeicBytes(head: Uint8Array): boolean {
  const ascii = (at: number) => String.fromCharCode(...head.subarray(at, at + 4));
  if (head.length < 16 || ascii(4) !== 'ftyp') return false;
  const boxSize = new DataView(head.buffer, head.byteOffset, head.byteLength).getUint32(0);
  const brands = [ascii(8)];
  for (let at = 16; at + 4 <= Math.min(boxSize, head.length); at += 4) brands.push(ascii(at));
  return brands.some((brand) => HEIC_BRANDS.has(brand)) && !brands.includes('avif');
}

/**
 * A version of a picked image that every viewer can open: a HEIC/HEIF photo
 * comes back as a JPEG, anything else as the same file.
 *
 * Re-encoding also drops the photo's metadata, including where it was taken.
 * Safari decodes HEIC itself; elsewhere a decoder (~800 kB) is loaded the first
 * time one is picked. Throws `ImageDecodeError` if the photo can't be read.
 */
export async function toViewableImage(file: File): Promise<File> {
  const head = new Uint8Array(await file.slice(0, 256).arrayBuffer());
  if (!isHeicBytes(head)) return file;

  let blob: Blob;
  try {
    blob = await decodeNatively(file) ?? await withTimeout(decodeWithLibrary(file));
  } catch (error) {
    throw new ImageDecodeError(error);
  }

  const name = file.name.replace(/\.[^.]*$/, '') || 'photo';
  return new File([blob], `${name}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
}

/** Undefined when the browser has no HEIC decoder. */
async function decodeNatively(file: File): Promise<Blob | undefined> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return undefined;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(bitmap, 0, 0);
    return await new Promise<Blob | undefined>((resolve) => {
      canvas.toBlob((blob) => resolve(blob ?? undefined), 'image/jpeg', JPEG_QUALITY);
    });
  } finally {
    bitmap.close();
  }
}

async function decodeWithLibrary(file: File): Promise<Blob> {
  // The `csp` build: the default one needs `unsafe-eval`.
  const { heicTo } = await import('heic-to/csp');
  return heicTo({ blob: file, type: 'image/jpeg', quality: JPEG_QUALITY });
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('HEIC conversion timed out')), CONVERT_TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(timer));
}
