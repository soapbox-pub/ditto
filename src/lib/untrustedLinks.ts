import type { NostrEvent } from '@nostrify/nostrify';

import { IMETA_MEDIA_URL_TEST_REGEX } from '@/lib/mediaUrls';

/**
 * Link posts from outside the reader's web of trust — a DISPLAY heuristic.
 *
 * Reply spam's whole point is a link, and its authors are keys nobody the
 * reader knows has ever followed. Measured on one account's threads, every
 * reply from outside its friends-of-friends network that carried a link was
 * spam (airdrop, "free SOL", "DM me" pitches), however it was worded, while
 * the strangers who wrote plain text were real people. So a post folds when
 * both hold:
 *
 *  - its author is outside the network (`isTrusted` is false), and
 *  - it links somewhere that isn't media: a picture, video or sound shared in
 *    a reply is ordinary, and renders inline rather than sending anyone off.
 *
 * A stranger's plain words always show, so a newcomer can still say hello, ask,
 * or disagree. And a stranger's link post shows once someone the reader trusts
 * (or the thread's author, `vouchers`) has answered it: real conversation
 * clears a newcomer. Answers only clear this rule, not the spam rules in
 * `replyFlood.ts`, since people do answer spam to call it out.
 *
 * Like the other fold rules, nothing is dropped: folded posts sit behind one
 * row, a click away.
 */

const URL_RUN = /https?:\/\/[^\s<>"]+/gi;
/** A Blossom blob path: the file's SHA-256, with or without an extension. */
const BLOB_PATH = /\/[0-9a-f]{64}(\.[a-z0-9]+)?$/i;

/** Whether `event` links anywhere other than media. */
export function hasOutsideLink(event: NostrEvent): boolean {
  const urls = event.content.match(URL_RUN);
  if (!urls) return false;
  let media: Set<string> | undefined;
  for (const raw of urls) {
    // Trailing punctuation belongs to the sentence, not the link.
    const url = raw.replace(/[.,;:!?)\]}'*_~]+$/, '');
    media ??= imetaUrls(event);
    if (media.has(url) || IMETA_MEDIA_URL_TEST_REGEX.test(url)) continue;
    let path: string;
    try {
      path = new URL(url).pathname;
    } catch {
      continue;
    }
    if (BLOB_PATH.test(path)) continue;
    return true;
  }
  return false;
}

function imetaUrls(event: NostrEvent): Set<string> {
  const urls = new Set<string>();
  for (const tag of event.tags) {
    if (tag[0] !== 'imeta') continue;
    for (const part of tag.slice(1)) {
      if (typeof part === 'string' && part.startsWith('url ')) urls.add(part.slice(4).trim());
    }
  }
  return urls;
}

export interface UntrustedLinkOptions {
  /** Whether a pubkey is in the reader's web of trust (or is the reader). */
  isTrusted: (pubkey: string) => boolean;
  /** Pubkeys whose answer clears a post besides trusted ones: a thread's author. */
  vouchers?: ReadonlySet<string>;
  /** The id of the post an event answers, for clearing answered posts. */
  parentOf?: (event: NostrEvent) => string | undefined;
}

/** The ids of link posts in `events` from outside the reader's web of trust. */
export function untrustedLinkIds(
  events: readonly NostrEvent[],
  { isTrusted, vouchers, parentOf }: UntrustedLinkOptions,
): Set<string> {
  const flagged = new Map<string, NostrEvent>();
  for (const event of events) {
    if (!isTrusted(event.pubkey) && hasOutsideLink(event)) flagged.set(event.id, event);
  }
  if (flagged.size === 0 || !parentOf) return new Set(flagged.keys());

  for (const event of events) {
    if (!isTrusted(event.pubkey) && !vouchers?.has(event.pubkey)) continue;
    const parentId = parentOf(event);
    const parent = parentId ? flagged.get(parentId) : undefined;
    if (parent && parent.pubkey !== event.pubkey) flagged.delete(parent.id);
  }
  return new Set(flagged.keys());
}
