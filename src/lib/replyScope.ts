// What a reply on Nostr is scoped to (NIP-22): the root of its thread, and what
// it answers.

import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { NKinds, type NostrEvent, type NPool } from '@nostrify/nostrify';

import { asComment } from '@/ankh/lib/bodies';
import { externalOfUri, nostrTargetOf } from '@/ankh/lib/subject';
import { COMMENT_KINDS, getNip10ThreadRoot, nip22RefTag, type Nip10ThreadRoot } from '@/lib/nostrEvents';
import { isNostrId } from '@/lib/nostrId';
import { parseAddr } from '@/lib/parseAddr';

/** Root target for a compose action that isn't a Nostr event — a URL or a NIP-73 hashtag-style identifier (e.g. `bitcoin:tx:...`, `isbn:...`, `iso3166:...`). */
export type ExternalReplyRoot = URL | `#${string}`;

/** True if `replyTo` is an external (non-Nostr-event) root. */
function isExternalRoot(replyTo: NostrEvent | ExternalReplyRoot | undefined): replyTo is ExternalReplyRoot {
  return replyTo instanceof URL || typeof replyTo === 'string';
}

/**
 * Copy a NIP-22 comment's root scope (the uppercase `A`/`E`/`I` reference plus
 * `K`/`P`) so a reply to that comment carries the identical root forward — a
 * NIP-22 root is stable at every depth. Tags are copied verbatim, preserving
 * relay/pubkey hints, and reference tags are validated so a corrupt coordinate
 * like `A "0::"` (or an empty/invalid `E`/`P`) is dropped rather than
 * propagated. Returns `null` when no valid root reference survives, signalling
 * the caller to re-root the new thread at the parent comment instead.
 */
function copyCommentRootScope(parent: NostrEvent): string[][] | null {
  const tags: string[][] = [];
  let hasRootRef = false;

  for (const tag of parent.tags) {
    const [name, value] = tag;
    switch (name) {
      case 'I':
        if (value) { tags.push([...tag]); hasRootRef = true; }
        break;
      case 'A':
        if (parseAddr(value)) { tags.push([...tag]); hasRootRef = true; }
        break;
      case 'E':
        if (value && isNostrId(value)) { tags.push([...tag]); hasRootRef = true; }
        break;
      case 'K':
        if (value) tags.push([...tag]);
        break;
      case 'P':
        if (value && isNostrId(value)) tags.push([...tag]);
        break;
    }
  }

  return hasRootRef ? tags : null;
}

/**
 * Build the NIP-22 root scope (`E`/`A` + `K` + `P`) for the thread root a
 * NIP-10 reply belongs to, so replying to that reply continues its thread
 * instead of starting a new one rooted at the reply.
 */
function nip10RootScopeTags(root: Nip10ThreadRoot): string[][] {
  const tags: string[][] = [
    root.type === 'addr'
      ? nip22RefTag('A', root.addr, root.relayHint)
      : nip22RefTag('E', root.id, root.relayHint, root.pubkey),
    ['K', root.kind.toString()],
  ];

  // The root author is unknown when a NIP-10 `e` tag omits its pubkey hint;
  // NIP-22 only requires `P` when an author is available.
  if (root.pubkey) tags.push(['P', root.pubkey]);

  return tags;
}

/** The root scope and parent a NIP-22 comment should be published against. */
export interface ReplyScope {
  root: NostrEvent | ExternalReplyRoot;
  reply?: NostrEvent | ExternalReplyRoot;
  rootTags?: string[][];
}

/**
 * Resolve the NIP-22 root scope and parent item for a reply target.
 *
 * Ditto publishes every reply as a NIP-22 comment, kind 1 notes included (see
 * NIP.md), so this is the single place that decides what a new reply is scoped
 * to. Whatever the target is scoped to, the reply inherits: a comment carries
 * its root in uppercase tags, a NIP-10 reply names its root with a marked
 * `e`/`a` tag, and anything else is a root in its own right.
 */
export function resolveReplyScope(replyTo: NostrEvent | ExternalReplyRoot): ReplyScope {
  // External content (URL or NIP-73 identifier) is always the root itself.
  if (isExternalRoot(replyTo)) return { root: replyTo };

  if (COMMENT_KINDS.has(replyTo.kind)) {
    // Per NIP-22 the root scope is stable at every depth, so copy the parent
    // comment's uppercase root tags forward unchanged — preserving the real
    // root reference and its relay/pubkey hints — instead of reconstructing
    // them, which used to corrupt an E-referenced root into `A "0::"`. When
    // the parent carries no usable root reference (e.g. a legacy corrupt
    // "A 0::" comment), `copyCommentRootScope` returns null and the new
    // thread re-roots at the parent comment itself.
    return { root: replyTo, reply: replyTo, rootTags: copyCommentRootScope(replyTo) ?? undefined };
  }

  const threadRoot = getNip10ThreadRoot(replyTo);
  if (threadRoot) {
    return { root: replyTo, reply: replyTo, rootTags: nip10RootScopeTags(threadRoot) };
  }

  // A top-level event of any kind: it is both the root and the parent.
  return { root: replyTo };
}

/**
 * The same for an answer to an Ankh record, which is named by its URI, as
 * anything that isn't on Nostr is. A comment on Ankh may itself be in a thread
 * that starts elsewhere, even at a Nostr event, and then the answer is in that
 * thread too, so whoever reads it finds the answer.
 */
export async function resolveRecordScope(nostr: Pick<NPool, 'query'>, record: AnkhRecord): Promise<ReplyScope> {
  const parent = new URL(uriOf(record));
  const comment = asComment(record);
  const first = comment && (comment.ancestors[0] ?? comment.parent);
  if (!first) return { root: parent };

  const target = nostrTargetOf(first);
  if (!target) {
    const root = externalOfUri(first);
    return root ? { root, reply: parent } : { root: parent };
  }

  const addr = target.type === 'addr' ? target.addr : target.type === 'person' ? { kind: 0, pubkey: target.pubkey, identifier: '' } : undefined;
  const [event] = await nostr.query([
    target.type === 'event'
      ? { ids: [target.id], limit: 1 }
      : { kinds: [addr!.kind], authors: [addr!.pubkey], ...(NKinds.addressable(addr!.kind) ? { '#d': [addr!.identifier] } : {}), limit: 1 },
  ], { signal: AbortSignal.timeout(5000) }).catch(() => []);
  if (event) return { ...resolveReplyScope(event), reply: parent };
  if (addr) {
    return {
      root: parent,
      reply: parent,
      rootTags: [nip22RefTag('A', `${addr.kind}:${addr.pubkey}:${addr.identifier}`), ['K', String(addr.kind)], ['P', addr.pubkey]],
    };
  }
  // Without the event its kind isn't known, which its tags need.
  return { root: parent };
}
