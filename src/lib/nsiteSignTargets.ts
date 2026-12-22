import type { NostrEvent } from '@nostrify/nostrify';

import type { NsiteEventTemplate } from '@/lib/nsiteDestructive';

/**
 * Kinds an nsite may never get a remembered grant to sign: each one acts
 * with the user's identity somewhere else, so one grant would let the site
 * do it silently, again and again.
 *
 * - 5: deletion of the user's events
 * - 22242: relay AUTH (NIP-42), logging in to a relay as the user
 * - 24242: Blossom authorization, uploading or deleting the user's files
 * - 27235: HTTP auth (NIP-98), logging in to a web service as the user
 * - 24133: NIP-46 remote signing messages
 * - 23194: Nostr Wallet Connect requests (NIP-47), paying from a wallet
 */
export const NEVER_REMEMBER_SIGN_KINDS: ReadonlySet<number> = new Set([5, 22242, 24242, 27235, 24133, 23194]);

/** What a never-remembered signature acts on, for the prompt to show. */
export type NsiteSignTarget =
  | { type: 'httpAuth'; url?: string; method?: string }
  | { type: 'blossomAuth'; action?: string; servers: string[]; hashes: string[] }
  | { type: 'relayAuth'; relay?: string }
  | {
    type: 'deletion';
    ids: string[];
    coordinates: string[];
    kinds: number[];
    /** The targeted events found locally or on relays, for a preview. */
    previews: { id: string; kind: number; content: string }[];
  }
  | { type: 'nip46'; peer?: string }
  | { type: 'nwc'; wallet?: string };

function stringTags(tags: unknown): string[][] {
  if (!Array.isArray(tags)) return [];
  return tags.filter((t): t is string[] => Array.isArray(t) && t.every((v) => typeof v === 'string'));
}

function first(tags: string[][], name: string): string | undefined {
  return tags.find(([n]) => n === name)?.[1];
}

function all(tags: string[][], name: string): string[] {
  return [...new Set(tags.flatMap(([n, v]) => (n === name && v ? [v] : [])))];
}

/** How many targets the prompt lists before "and N more". */
export const MAX_LISTED_TARGETS = 5;

/**
 * Describe what signing `template` would act on, for kinds in
 * {@link NEVER_REMEMBER_SIGN_KINDS}. `found` is whatever was looked up for
 * the event already (for a deletion, its targets), used for previews.
 */
export function describeSignTarget(template: NsiteEventTemplate, found: NostrEvent[] = []): NsiteSignTarget | undefined {
  const tags = stringTags(template.tags);
  switch (template.kind) {
    case 27235:
      return { type: 'httpAuth', url: first(tags, 'u'), method: first(tags, 'method')?.toUpperCase() };
    case 24242:
      return {
        type: 'blossomAuth',
        action: first(tags, 't'),
        servers: all(tags, 'server'),
        hashes: all(tags, 'x'),
      };
    case 22242:
      return { type: 'relayAuth', relay: first(tags, 'relay') };
    case 5: {
      const ids = all(tags, 'e');
      const previews = found
        .filter((e) => ids.includes(e.id))
        .slice(0, 3)
        .map((e) => ({ id: e.id, kind: e.kind, content: e.content.slice(0, 140) }));
      return {
        type: 'deletion',
        ids,
        coordinates: all(tags, 'a'),
        kinds: all(tags, 'k').map(Number).filter((k) => Number.isInteger(k) && k >= 0),
        previews,
      };
    }
    case 24133:
      return { type: 'nip46', peer: first(tags, 'p') };
    case 23194:
      return { type: 'nwc', wallet: first(tags, 'p') };
    default:
      return undefined;
  }
}
