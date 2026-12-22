import { afterEach, describe, expect, it, vi } from 'vitest';

import { sha256Hex } from '@/lib/nsiteBlossom';
import { fetchXdc, parseSha256, XdcHashMismatchError } from './webxdcFetch';

const GOOD = new TextEncoder().encode('the real app');
const EVIL = new TextEncoder().encode('something else');

function serve(bodies: Record<string, Uint8Array | number>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const body = bodies[url];
    if (typeof body === 'number' || body === undefined) return new Response(null, { status: typeof body === 'number' ? body : 404 });
    return new Response(body.slice());
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe('parseSha256', () => {
  it('accepts 64 hex characters, lowercased', () => {
    expect(parseSha256('AB'.repeat(32))).toBe('ab'.repeat(32));
    expect(parseSha256('ab'.repeat(31))).toBeUndefined();
    expect(parseSha256(undefined)).toBeUndefined();
  });
});

describe('fetchXdc', () => {
  it('returns bytes that match the hash', async () => {
    serve({ 'https://a.test/app.xdc': GOOD });
    const bytes = await fetchXdc(['https://a.test/app.xdc'], await sha256Hex(GOOD));
    expect(new TextDecoder().decode(bytes)).toBe('the real app');
  });

  it('skips a server that serves something else for the next one', async () => {
    serve({ 'https://evil.test/app.xdc': EVIL, 'https://good.test/app.xdc': GOOD });
    const bytes = await fetchXdc(['https://evil.test/app.xdc', 'https://good.test/app.xdc'], await sha256Hex(GOOD));
    expect(new TextDecoder().decode(bytes)).toBe('the real app');
  });

  it('refuses when no source matches', async () => {
    serve({ 'https://evil.test/app.xdc': EVIL, 'https://down.test/app.xdc': 500 });
    await expect(fetchXdc(['https://evil.test/app.xdc', 'https://down.test/app.xdc'], await sha256Hex(GOOD)))
      .rejects.toBeInstanceOf(XdcHashMismatchError);
  });

  it('trusts the first URL as before when the post has no hash', async () => {
    serve({ 'https://a.test/app.xdc': EVIL });
    const bytes = await fetchXdc(['https://a.test/app.xdc']);
    expect(new TextDecoder().decode(bytes)).toBe('something else');
  });
});
