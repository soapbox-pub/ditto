import { NSchema as n, type NostrMetadata } from '@nostrify/nostrify';
import { z } from 'zod';

import { parseNip05Address } from '@/lib/nip05';
import { sanitizeUrl } from '@/lib/sanitizeUrl';

/**
 * NIP-05 also takes a bare domain (the root user `_@domain`), which
 * `n.metadata()`'s email check rejects. Kept as typed, not canonicalized.
 */
export const nip05FieldSchema = z.string().refine((value) => parseNip05Address(value) !== undefined);

/**
 * An image every viewer loads: https only. `n.metadata()` takes any URL, and
 * an `http:` one leaks each viewer's IP in cleartext.
 */
const imageUrlSchema = z.string().transform((value) => sanitizeUrl(value)).optional().catch(undefined);

/**
 * Kind 0 content → metadata. Built once: `n.json()` and `n.metadata()`
 * construct a new zod pipeline on every call.
 */
export const metadataSchema = n.json().pipe(n.metadata().extend({
  nip05: nip05FieldSchema.optional().catch(undefined),
  picture: imageUrlSchema,
  banner: imageUrlSchema,
}));

/**
 * Kind-0-style JSON content (profiles, app handlers) → metadata with every
 * standard field type-checked; `{}` when the content isn't a JSON object.
 * Anyone can publish anything here, so never `JSON.parse(...) as NostrMetadata`.
 */
export function parseMetadataContent(content: string | undefined): NostrMetadata {
  const result = metadataSchema.safeParse(content ?? '');
  return result.success ? result.data : {};
}

/**
 * Kind 0 custom `fields` (`[[label, value], ...]`), keeping only string pairs.
 * The values are rendered and `.trim()`med directly, so a numeric label from
 * any profile would otherwise crash whoever views it.
 */
export function parseProfileFields(content: string | undefined): Array<{ label: string; value: string }> {
  try {
    const parsed: unknown = JSON.parse(content ?? '');
    if (!parsed || typeof parsed !== 'object') return [];
    const fields = (parsed as Record<string, unknown>).fields;
    if (!Array.isArray(fields)) return [];
    const out: Array<{ label: string; value: string }> = [];
    for (const f of fields) {
      if (Array.isArray(f) && typeof f[0] === 'string' && typeof f[1] === 'string') {
        out.push({ label: f[0], value: f[1] });
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * A kind 0 `picture` or `banner` as published, if it's any URL — including
 * the non-https ones `metadataSchema` won't display. Edit forms prefill from
 * this, so saving a profile doesn't silently erase the user's image.
 */
export function publishedImageUrl(content: string | undefined, key: 'picture' | 'banner'): string | undefined {
  try {
    const parsed: unknown = JSON.parse(content ?? '');
    if (parsed === null || typeof parsed !== 'object') return undefined;
    const value = (parsed as Record<string, unknown>)[key];
    return typeof value === 'string' && URL.canParse(value) ? value : undefined;
  } catch {
    return undefined;
  }
}
