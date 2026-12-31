import { NKinds, type NostrEvent } from '@nostrify/nostrify';

import { nip22RefTag } from '@/lib/nostrEvents';
import { isNostrId } from '@/lib/nostrId';

/** What a NIP-22 comment can be on: an event, a URL or a NIP-73 identifier. */
export type CommentTarget = NostrEvent | URL | `#${string}`;

/** The tags of a NIP-22 comment. */
export function commentTags({ root, reply, rootTags, tags: extraTags = [] }: {
  root: CommentTarget;
  /** What it answers, if that isn't the root. */
  reply?: CommentTarget;
  /** The root scope, used verbatim instead of deriving it from `root` (see `ReplyScope`). */
  rootTags?: string[][];
  /** Hashtags, mentions, imeta and so on. */
  tags?: string[][];
}): string[][] {
  // The reply event's own tags say where to find what it's about.
  const hints = extractHints(reply);
  const tags = [
    ...(rootTags?.length ? rootTags : makeCommentTags('root', root, hints)),
    // A top-level comment answers the root itself.
    ...makeCommentTags('reply', reply ?? root, hints),
  ];
  // Skip NIP-21 mention `p` tags for pubkeys the reply scope already tags: a
  // duplicate `p` would make the parent author ambiguous to readers that pick
  // the tag by position.
  const tagged = new Set(tags.filter(([name]) => name === 'p').map(([, value]) => value));
  return [...tags, ...extraTags.filter((tag) => tag[0] !== 'p' || !tagged.has(tag[1]))];
}

/** Build NIP-22 comment tags for a given scope and target, enriched with hints when available. */
function makeCommentTags(scope: 'root' | 'reply', target: CommentTarget, hints: Hints): string[][] {
  const tags: string[][] = [];
  const { aHints, eHints, pHints } = hints;

  if (typeof target === 'string') {
    tags.push(['I', target]);
  } else if (target instanceof URL) {
    tags.push(['I', target.toString()]);
  } else if ((NKinds.replaceable(target.kind) || NKinds.addressable(target.kind)) && isNostrId(target.pubkey)) {
    // Only emit an addressable coordinate when the pubkey is a valid hex id.
    // A blank/invalid pubkey would produce a malformed `A` like "0::"; in that
    // case fall through to referencing the root by its event id instead.
    const d = target.tags.find(([name]) => name === 'd')?.[1] ?? '';
    const addr = `${target.kind}:${target.pubkey}:${NKinds.addressable(target.kind) ? d : ''}`;
    tags.push(nip22RefTag('A', addr, aHints.get(addr)?.[0]));
  } else {
    // NIP-22 puts the referenced event's author at position [3]. We know it
    // first-hand from the target itself; the hint map only fills in the relay
    // (and the author for targets the parent event referenced by id alone).
    const [relayHint, authorHint] = eHints.get(target.id) ?? [];
    const pubkey = isNostrId(target.pubkey) ? target.pubkey : authorHint;
    tags.push(nip22RefTag('E', target.id, relayHint, pubkey));
  }
  if (typeof target === 'string') {
    tags.push(['K', '#']);
  } else if (target instanceof URL) {
    switch (target.protocol) {
      case 'http:':
      case 'https:':
        tags.push(['K', 'web']);
        break;
      default:
        tags.push(['K', target.protocol.replace(/:$/, '')]);
        break;
    }
  } else {
    tags.push(['K', target.kind.toString()]);
    // Skip a blank/invalid pubkey rather than emitting an empty `P` tag.
    if (isNostrId(target.pubkey)) {
      tags.push(['P', target.pubkey, ...pHints.get(target.pubkey) ?? []]);
    }
  }

  // Lowercase all tag names for reply scope
  if (scope === 'reply') {
    return tags.map(([name, ...values]) => [name.toLowerCase(), ...values]);
  }

  // Root scope: uppercase tags
  return tags;
}

interface Hints {
  /** Relay URL hints keyed by pubkey. */
  pHints: Map<string, string[]>;
  /** Relay URL and author hints keyed by event ID. */
  eHints: Map<string, string[]>;
  /** Relay URL hints keyed by addr (`kind:pubkey:d`). */
  aHints: Map<string, string[]>;
}

/** Extract relay/author hint maps from an event's tags (case-insensitive). */
function extractHints(target: CommentTarget | undefined): Hints {
  const pHints = new Map<string, string[]>();
  const eHints = new Map<string, string[]>();
  const aHints = new Map<string, string[]>();

  if (!isEvent(target)) {
    return { pHints, eHints, aHints };
  }

  for (const [name, value, ...hints] of target.tags) {
    const n = name?.toLowerCase();

    if (n === 'p') {
      try {
        const relayUrl = new URL(hints[0]);
        pHints.set(value, [relayUrl.href]);
      } catch {
        // Not a valid URL, ignore hints for this tag
      }
    } else if (n === 'a') {
      try {
        const relayUrl = new URL(hints[0]);
        aHints.set(value, [relayUrl.href]);
      } catch {
        // Not a valid URL, ignore hints for this tag
      }
    } else if (n === 'e') {
      const author = isNostrId(hints[1]) ? hints[1] : undefined;
      try {
        const relayUrl = new URL(hints[0]);
        eHints.set(value, [relayUrl.href, ...(author ? [author] : [])]);
      } catch {
        if (author) {
          eHints.set(value, ['', author]);
        }
      }
    }
  }

  return { pHints, eHints, aHints };
}

export function isEvent(target: CommentTarget | undefined): target is NostrEvent {
  return !!target && typeof target !== 'string' && !(target instanceof URL);
}
