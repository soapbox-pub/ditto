import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';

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
