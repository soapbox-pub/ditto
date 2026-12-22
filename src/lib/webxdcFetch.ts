import { sha256Hex } from '@/lib/nsiteBlossom';

const SHA256_RE = /^[0-9a-f]{64}$/;

/** A NIP-94 `x` value (sha256 of the file) as lowercase hex, or undefined if malformed. */
export function parseSha256(value: string | undefined): string | undefined {
  const hex = value?.trim().toLowerCase();
  return hex && SHA256_RE.test(hex) ? hex : undefined;
}

/** Thrown when no source served bytes matching the file's `x` hash. */
export class XdcHashMismatchError extends Error {
  constructor(expected: string) {
    super(`No source served a .xdc matching sha256 ${expected}`);
    this.name = 'XdcHashMismatchError';
  }
}

/**
 * Fetch a `.xdc` archive. With `sha256` (the NIP-94 `x` of the event that
 * published it), the bytes are hashed before they're used, and a source that
 * serves anything else is skipped for the next of `urls`: a server can hand
 * back any archive it likes, and it would run as the app the post shows.
 * If none matches, this throws {@link XdcHashMismatchError} and the app is
 * never opened.
 *
 * Without `sha256` the first URL is fetched and trusted as it is, so apps
 * posted without an `x` tag keep working; nothing ties their bytes to the
 * post.
 */
export async function fetchXdc(urls: string[], sha256?: string, signal?: AbortSignal): Promise<Uint8Array> {
  const [first] = urls;
  if (!first) throw new Error('No .xdc URL');

  if (!sha256) {
    const res = await fetch(first, { signal });
    if (!res.ok) throw new Error(`Failed to fetch xdc: ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  let mismatch = false;
  let lastError: unknown;
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal });
      if (!res.ok) {
        lastError = new Error(`Failed to fetch xdc: ${res.status}`);
        continue;
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      if ((await sha256Hex(bytes)) === sha256) return bytes;
      mismatch = true;
    } catch (err) {
      if (signal?.aborted) throw err;
      lastError = err;
    }
  }
  throw mismatch ? new XdcHashMismatchError(sha256) : lastError ?? new Error('Failed to fetch xdc');
}
