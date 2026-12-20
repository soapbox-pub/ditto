import type { NostrEvent } from '@nostrify/nostrify';

/** A lowercase hex SHA-256 digest. */
const SHA256_RE = /^[0-9a-f]{64}$/;

/**
 * Build the path→sha256 manifest from a nsite event's `path` tags.
 * Each path tag has the format: ["path", "/file/path", "<sha256>"].
 * Tags whose hash isn't a 64-character hex digest are dropped, since no blob
 * could ever be verified against them.
 */
export function buildNsiteManifest(event: NostrEvent): Map<string, string> {
  const manifest = new Map<string, string>();
  for (const tag of event.tags) {
    if (tag[0] === 'path' && tag[1] && tag[2]) {
      const hash = tag[2].toLowerCase();
      if (SHA256_RE.test(hash)) manifest.set(tag[1], hash);
    }
  }
  return manifest;
}

/** Whether a Blossom server URL may be fetched from: well-formed and HTTPS. */
function isAllowedServer(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Resolve the Blossom servers for a nsite event.
 * Prefers the `server` tags on the event; falls back to the provided app
 * servers. Only `https:` URLs are kept, from either source.
 */
export function resolveNsiteServers(event: NostrEvent, appServers: string[]): string[] {
  const eventServers = event.tags
    .filter(([name, url]) => name === 'server' && typeof url === 'string')
    .map(([, url]) => url)
    .filter(isAllowedServer);

  return eventServers.length > 0 ? eventServers : appServers.filter(isAllowedServer);
}

/** Lowercase hex SHA-256 of some bytes. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Module-level preferred server. Once a Blossom server serves a blob that
 * matches its hash, it is promoted here so subsequent requests try it first —
 * avoiding the round-trip penalty of 404s on servers that don't have the
 * content.
 */
let preferredServer: string | null = null;

/** Reset the preferred server (tests only). */
export function _resetPreferredBlossomServer(): void {
  preferredServer = null;
}

/**
 * Fetch a blob by its sha256 from Blossom servers, returning its bytes only
 * when they hash to `sha256`.
 *
 * Blossom is content-addressed, but nothing makes a server honour that: a
 * malicious or compromised server listed for a site could hand back different
 * HTML or script, which would then run under the genuine site's sandbox
 * origin and permission grants. So every body is hashed before it is used; a
 * body that doesn't match is discarded and the next server is tried. If no
 * server returns matching bytes, this throws and nothing is served.
 *
 * Non-`https:` servers are skipped. If a server previously served a verified
 * blob (the "preferred" server), it is tried first.
 */
export async function fetchVerifiedBlob(sha256: string, servers: string[]): Promise<Uint8Array> {
  const expected = sha256.toLowerCase();
  if (!SHA256_RE.test(expected)) {
    throw new Error(`Invalid blob hash ${sha256}`);
  }

  const allowed = servers.filter(isAllowedServer);
  let lastError: unknown;

  /** Try a single server. Returns verified bytes on success, or null. */
  async function tryServer(server: string): Promise<Uint8Array | null> {
    const base = server.replace(/\/+$/, '');
    const url = `${base}/${expected}`;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const body = new Uint8Array(await res.arrayBuffer());
      const actual = await sha256Hex(body);
      if (actual !== expected) {
        lastError = new Error(`Blob from ${base} does not match hash ${expected}`);
        return null;
      }
      preferredServer = server;
      return body;
    } catch (err) {
      lastError = err;
    }
    return null;
  }

  // Try the preferred server first if it's in the list.
  const preferred = preferredServer && allowed.includes(preferredServer) ? preferredServer : null;
  if (preferred) {
    const body = await tryServer(preferred);
    if (body) return body;
  }

  // Fall through to the full list, skipping the preferred (already tried).
  for (const server of allowed) {
    if (server === preferred) continue;
    const body = await tryServer(server);
    if (body) return body;
  }

  throw lastError ?? new Error(`Failed to fetch blob ${expected} from all servers`);
}
