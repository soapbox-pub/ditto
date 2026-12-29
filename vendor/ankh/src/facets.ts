// Facets: ranges of a post's, a comment's, a profile's or a message's text
// marked as a mention, a link, a topic or a custom emoji, or styled (kinds/fields.md#facets).

import type { Body } from './record.ts';

/** The styles of kinds/fields.md#facets. */
export const STYLES: readonly string[] = ['bold', 'italic', 'strikethrough', 'code'];

/** A facet, as `facetsOf` keeps it: code points `start` to `end` of `content`, how they look, and what they mark. */
export interface Facet {
  start: number;
  end: number;
  styles?: string[];
  feature?: { variant: 'mention'; uri: string } | { variant: 'link'; uri: string } | { variant: 'topic'; topic: string } | { variant: 'emoji'; cid: string };
}

/** The code points of `content` that a facet covers, `start` up to `end`. */
export function facetText(content: string, facet: Pick<Facet, 'start' | 'end'>): string {
  return [...content].slice(facet.start, facet.end).join('');
}

const strings = (x: unknown): Set<string> => new Set(Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : []);

/**
 * The facets of a valid body a client shows (kinds/fields.md#facets): those in order, each
 * starting where the one before ends or later, ending after it starts and
 * within `content`. Of each, the styles this client knows, and its feature if
 * it's a link, a mention in `mentions`, a topic in `topics` or an emoji in
 * `emojis`; one left with neither is plain text. A relay can't check
 * these, since a definition relates no field to another.
 */
export function facetsOf(body: Body): Facet[] {
  if (typeof body.content !== 'string' || !Array.isArray(body.facets)) return [];
  const length = [...body.content].length;
  const mentions = strings(body.mentions);
  const topics = strings(body.topics);
  const emojis = new Set(Array.isArray(body.emojis) ? (body.emojis as { cid: string }[]).map((e) => e.cid) : []);
  const shows = (x: NonNullable<Facet['feature']>): boolean => {
    switch (x.variant) {
      case 'mention':
        return mentions.has(x.uri);
      case 'link':
        return true;
      case 'topic':
        return topics.has(x.topic);
      case 'emoji':
        return emojis.has(x.cid);
    }
  };
  const kept: Facet[] = [];
  let after = 0;
  for (const { start, end, styles, feature } of body.facets as unknown as Facet[]) {
    if (start < after || end <= start || end > length) continue;
    after = end;
    const known = styles?.filter((s) => STYLES.includes(s)) ?? [];
    const shown = feature !== undefined && shows(feature);
    if (known.length || shown) kept.push({ start, end, ...(known.length ? { styles: known } : {}), ...(shown ? { feature } : {}) });
  }
  return kept;
}
