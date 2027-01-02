import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';

import { bytesToBase64, EXT_BY_MIME, filenameFromUrl } from '@/lib/downloadFile';
import { fetchDecryptedFile, type FileEncryption } from '@/lib/encryptedFile';

/**
 * Whether a native share sheet is available: the Capacitor plugin in the
 * native app (Android's WebView has no Web Share API), or `navigator.share`
 * in a browser that supports it. Where neither exists, sharing would only
 * copy the link, so callers can hide a separate "Share" action.
 */
export function canShare(): boolean {
  return Capacitor.isNativePlatform() || typeof navigator.share === 'function';
}

/**
 * Share a URL using the native share sheet when available,
 * falling back to copying to clipboard.
 *
 * @returns `'shared'` if the native share sheet was used,
 *          `'copied'` if the URL was copied to clipboard,
 *          `'cancelled'` if the user dismissed the share sheet.
 */
export async function shareOrCopy(url: string, title?: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Share.share({ url, title });
      return 'shared';
    } catch (error) {
      // The plugin rejects with "Share canceled" when the sheet is dismissed.
      if (error instanceof Error && /cancel/i.test(error.message)) {
        return 'cancelled';
      }
      // Some other error — fall through to clipboard
    }
  } else if (navigator.share) {
    try {
      await navigator.share({ url, title });
      return 'shared';
    } catch (error) {
      // User cancelled the share sheet — not an error
      if (error instanceof Error && error.name === 'AbortError') {
        return 'cancelled';
      }
      // Some other error — fall through to clipboard
    }
  }

  await navigator.clipboard.writeText(url);
  return 'copied';
}

/** Cache subfolder holding the last shared image. */
const SHARE_DIR = 'shared-media';

/**
 * A plain-ASCII filename ending in an image extension. Android picks the share
 * type from the extension, and Blossom URLs often don't have one.
 */
function imageFilename(url: string, mime: string | undefined): string {
  const name = filenameFromUrl(url).replace(/[^\w.-]/g, '_').replace(/^\.+/, '').slice(-100) || 'image';
  if (/\.(png|jpe?g|gif|webp|avif|heic|heif|svg|bmp)$/i.test(name)) return name;
  return `${name}.${EXT_BY_MIME[mime ?? ''] ?? 'jpg'}`;
}

/** Gets an image, when its URL serves something else or its bytes have to be checked first. */
type LoadImage = () => Promise<Blob>;

/** Save an image to the app's cache and return its `file:` URI. */
async function cacheImage(url: string, mime?: string, load?: LoadImage): Promise<string> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const directory = Directory.Cache;

  // The receiving app may read the file after the sheet closes, so the previous
  // share is cleaned up here rather than right after sharing.
  await Filesystem.rmdir({ path: SHARE_DIR, directory, recursive: true }).catch(() => {});
  // Android's `downloadFile` doesn't create missing folders.
  await Filesystem.mkdir({ path: SHARE_DIR, directory, recursive: true });

  let path: string;
  if (load) {
    const image = await load();
    path = `${SHARE_DIR}/${imageFilename(url, image.type)}`;
    await Filesystem.writeFile({ path, directory, data: bytesToBase64(new Uint8Array(await image.arrayBuffer())) });
  } else {
    // A native request, so hosts without CORS headers work too.
    path = `${SHARE_DIR}/${imageFilename(url, mime)}`;
    await Filesystem.downloadFile({ url, path, directory });
  }
  return (await Filesystem.getUri({ path, directory })).uri;
}

/** Decrypt an image that an event marks as encrypted. */
async function decryptImage(url: string, encryption: FileEncryption): Promise<Blob> {
  const { bytes, mime } = await fetchDecryptedFile(url, encryption);
  return new Blob([bytes], { type: mime });
}

/** Load an image into a `File` for the Web Share API. */
async function fetchImageFile(url: string, mime?: string, load?: LoadImage): Promise<File> {
  if (load) {
    const image = await load();
    return new File([image], imageFilename(url, image.type), { type: image.type });
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  const blob = await res.blob();
  const type = [blob.type, mime].find((t) => t?.startsWith('image/')) ?? 'image/jpeg';
  return new File([blob], imageFilename(url, type), { type });
}

/**
 * Share an image itself (not its link) using the native share sheet.
 *
 * Falls back to {@link shareOrCopy} with the image's URL when the file can't be
 * read or the browser can't share files. An encrypted image has no useful link
 * (the URL serves ciphertext), so that throws instead.
 *
 * `load` gets one that's encrypted or checked in another way, and `isSecret`
 * then says whether its URL is useless too.
 */
export async function shareImage(
  url: string,
  opts: { mime?: string; encryption?: FileEncryption; load?: LoadImage; isSecret?: boolean } = {},
): Promise<'shared' | 'copied' | 'cancelled'> {
  const { mime, encryption } = opts;
  const load = opts.load ?? (encryption && (() => decryptImage(url, encryption)));
  try {
    if (Capacitor.isNativePlatform()) {
      await Share.share({ files: [await cacheImage(url, mime, load)] });
    } else {
      const files = [await fetchImageFile(url, mime, load)];
      if (!navigator.canShare?.({ files })) throw new Error('This browser cannot share this file');
      await navigator.share({ files });
    }
    return 'shared';
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || /cancell?ed/i.test(error.message))) {
      return 'cancelled';
    }
    if (encryption || opts.isSecret) throw error;
    return shareOrCopy(url);
  }
}
