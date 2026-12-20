import type { NostrEvent } from '@nostrify/nostrify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  _resetPreferredBlossomServer,
  buildNsiteManifest,
  fetchVerifiedBlob,
  resolveNsiteServers,
  sha256Hex,
} from './nsiteBlossom';

const encoder = new TextEncoder();
const GOOD = encoder.encode('<html><body>genuine</body></html>');
const EVIL = encoder.encode('<html><script>steal()</script></html>');

function nsiteEvent(tags: string[][]): NostrEvent {
  return { id: 'a'.repeat(64), pubkey: 'b'.repeat(64), created_at: 0, kind: 15128, tags, content: '', sig: 'c'.repeat(128) };
}

/** Stub fetch with a per-server-base map of bodies (or a status). */
function stubFetch(bodies: Record<string, Uint8Array | number>) {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const base = url.slice(0, url.lastIndexOf('/'));
    const entry = bodies[base];
    if (entry === undefined) throw new TypeError('network error');
    if (typeof entry === 'number') return new Response(null, { status: entry });
    return new Response(entry.slice(), { status: 200 });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('fetchVerifiedBlob', () => {
  let hash: string;

  beforeEach(async () => {
    _resetPreferredBlossomServer();
    hash = await sha256Hex(GOOD);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('serves a body that matches the hash', async () => {
    const fetchFn = stubFetch({ 'https://a.example': GOOD });
    const body = await fetchVerifiedBlob(hash, ['https://a.example']);
    expect(new TextDecoder().decode(body)).toBe('<html><body>genuine</body></html>');
    expect(fetchFn).toHaveBeenCalledWith(`https://a.example/${hash}`);
  });

  it('accepts an uppercase manifest hash', async () => {
    stubFetch({ 'https://a.example': GOOD });
    const body = await fetchVerifiedBlob(hash.toUpperCase(), ['https://a.example']);
    expect(body).toEqual(GOOD);
  });

  it('rejects a mismatched body and tries the next server', async () => {
    const fetchFn = stubFetch({ 'https://evil.example': EVIL, 'https://good.example': GOOD });
    const body = await fetchVerifiedBlob(hash, ['https://evil.example', 'https://good.example']);
    expect(body).toEqual(GOOD);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('fails when every server returns mismatched bytes', async () => {
    stubFetch({ 'https://evil1.example': EVIL, 'https://evil2.example': EVIL });
    await expect(fetchVerifiedBlob(hash, ['https://evil1.example', 'https://evil2.example']))
      .rejects.toThrow(/does not match/);
  });

  it('does not promote a server that served mismatched bytes', async () => {
    stubFetch({ 'https://evil.example': EVIL, 'https://good.example': GOOD });
    await fetchVerifiedBlob(hash, ['https://evil.example', 'https://good.example']);
    const fetchFn = stubFetch({ 'https://evil.example': EVIL, 'https://good.example': GOOD });
    await fetchVerifiedBlob(hash, ['https://evil.example', 'https://good.example']);
    // The verified server is now preferred and tried first.
    expect(fetchFn.mock.calls[0][0]).toBe(`https://good.example/${hash}`);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('ignores http servers', async () => {
    const fetchFn = stubFetch({ 'http://plain.example': GOOD, 'https://good.example': GOOD });
    const body = await fetchVerifiedBlob(hash, ['http://plain.example', 'https://good.example']);
    expect(body).toEqual(GOOD);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0][0]).toBe(`https://good.example/${hash}`);
  });

  it('fails without fetching when only http servers are listed', async () => {
    const fetchFn = stubFetch({ 'http://plain.example': GOOD });
    await expect(fetchVerifiedBlob(hash, ['http://plain.example'])).rejects.toThrow();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('rejects a malformed hash', async () => {
    const fetchFn = stubFetch({ 'https://a.example': GOOD });
    await expect(fetchVerifiedBlob('../../etc', ['https://a.example'])).rejects.toThrow(/Invalid/);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('resolveNsiteServers', () => {
  it('keeps only https server tags', () => {
    const event = nsiteEvent([
      ['server', 'http://plain.example'],
      ['server', 'https://good.example'],
      ['server', 'not a url'],
      ['server', 'javascript:alert(1)'],
    ]);
    expect(resolveNsiteServers(event, ['https://app.example'])).toEqual(['https://good.example']);
  });

  it('falls back to https app servers when the event has none usable', () => {
    const event = nsiteEvent([['server', 'http://plain.example']]);
    expect(resolveNsiteServers(event, ['http://x.example', 'https://app.example'])).toEqual(['https://app.example']);
  });
});

describe('buildNsiteManifest', () => {
  it('keeps valid hashes, lowercased, and drops malformed ones', () => {
    const event = nsiteEvent([
      ['path', '/index.html', 'A'.repeat(64)],
      ['path', '/bad.js', 'xyz'],
    ]);
    const manifest = buildNsiteManifest(event);
    expect(manifest.get('/index.html')).toBe('a'.repeat(64));
    expect(manifest.has('/bad.js')).toBe(false);
  });
});
