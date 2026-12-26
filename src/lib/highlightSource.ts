import { NKinds, type NostrEvent } from '@nostrify/nostrify';
import { decode as nip19Decode } from 'nostr-tools/nip19';

import { extractHashtags } from '@/lib/hashtag';
import { isNostrId } from '@/lib/nostrId';

/**
 * Data attributes stamped onto rendered text containers (e.g. the `NoteContent`
 * wrapper) so a text-selection highlighter can recover the source event a
 * selection belongs to.
 *
 * The DOM only hands a highlighter the selected *string* — it has no idea which
 * Nostr event the text came from. By tagging the nearest enclosing element with
 * these attributes, a `Selection`-based handler can walk up from the selection's
 * anchor node to find the source and build a NIP-84 (kind 9802) Highlight.
 */
export const HIGHLIGHT_SOURCE_ATTR = {
  /** Hex event id of the source event (always present). */
  id: 'data-highlight-id',
  /** Hex pubkey of the source event author. */
  pubkey: 'data-highlight-pubkey',
  /** Numeric kind of the source event. */
  kind: 'data-highlight-kind',
  /** Addressable coordinate `kind:pubkey:d` for replaceable/addressable sources. */
  addr: 'data-highlight-addr',
} as const;

/** A source event resolved from the DOM, ready to build a NIP-84 highlight from. */
export interface HighlightSource {
  /** Hex event id. */
  id: string;
  /** Hex pubkey of the author. */
  pubkey: string;
  /** Numeric kind. */
  kind: number;
  /** Addressable coordinate `kind:pubkey:d`, for replaceable/addressable kinds only. */
  addr?: string;
}

/**
 * Build the set of `data-highlight-*` attributes for a source event. Spread the
 * result onto the element that wraps the event's rendered text.
 *
 * Returns an empty object when the event has no valid id, so the highlighter
 * never picks up a malformed reference.
 */
export function highlightSourceAttrs(event: NostrEvent | undefined): Record<string, string> {
  if (!event || !isNostrId(event.id) || !isNostrId(event.pubkey)) return {};

  const attrs: Record<string, string> = {
    [HIGHLIGHT_SOURCE_ATTR.id]: event.id,
    [HIGHLIGHT_SOURCE_ATTR.pubkey]: event.pubkey,
    [HIGHLIGHT_SOURCE_ATTR.kind]: String(event.kind),
  };

  if (NKinds.replaceable(event.kind) || NKinds.addressable(event.kind)) {
    const d = event.tags.find(([name]) => name === 'd')?.[1] ?? '';
    attrs[HIGHLIGHT_SOURCE_ATTR.addr] = `${event.kind}:${event.pubkey}:${NKinds.addressable(event.kind) ? d : ''}`;
  }

  return attrs;
}

/**
 * Read a {@link HighlightSource} back out of an element's dataset attributes.
 * Returns `undefined` if the element doesn't carry a valid highlight source.
 */
export function readHighlightSource(el: Element | null): HighlightSource | undefined {
  if (!el) return undefined;

  const id = el.getAttribute(HIGHLIGHT_SOURCE_ATTR.id);
  const pubkey = el.getAttribute(HIGHLIGHT_SOURCE_ATTR.pubkey);
  const kindStr = el.getAttribute(HIGHLIGHT_SOURCE_ATTR.kind);

  if (!id || !pubkey || !kindStr) return undefined;
  if (!isNostrId(id) || !isNostrId(pubkey)) return undefined;

  const kind = Number(kindStr);
  if (!Number.isInteger(kind)) return undefined;

  const addr = el.getAttribute(HIGHLIGHT_SOURCE_ATTR.addr) ?? undefined;

  return { id, pubkey, kind, addr };
}

/**
 * Walk up the DOM from a node to the nearest element carrying a highlight
 * source, returning the resolved {@link HighlightSource} or `undefined`.
 */
export function findHighlightSource(node: Node | null): HighlightSource | undefined {
  let el: Element | null = node instanceof Element ? node : node?.parentElement ?? null;
  while (el) {
    const source = readHighlightSource(el);
    if (source) return source;
    el = el.parentElement;
  }
  return undefined;
}

/** A URI with a scheme (`https://…`, `isbn:…`, `doi:…`) and no whitespace. */
const URI_RE = /^[a-z][a-z0-9+.-]*:\S+$/i;

/**
 * The non-Nostr source of a NIP-84 highlight, or `undefined` if it has none.
 *
 * The first `i` tag holding a URI wins (any URI, not only NIP-73 ids). Without
 * one it falls back to an `r` tag, by preference the one marked `source` and
 * never one marked `mention`, which can hold a URL or any other text.
 */
export function highlightExternalSource(tags: string[][]): string | undefined {
  for (const [name, value] of tags) {
    const uri = name === 'i' ? value?.trim() : undefined;
    if (uri && URI_RE.test(uri)) return uri;
  }
  const refs = tags.filter(([name, value, marker]) => name === 'r' && value?.trim() && marker !== 'mention');
  return (refs.find(([, , marker]) => marker === 'source') ?? refs[0])?.[1].trim();
}

/** Web URLs in a comment. */
const COMMENT_URL_RE = /https?:\/\/\S+/gi;

/**
 * Profile references in a comment, `nostr:`-prefixed or bare. The character
 * before one is matched rather than looked behind for, which iOS 15 can't do.
 */
const COMMENT_PROFILE_RE = /(?:nostr:|^|[^\p{L}\p{N}_/:.+=?&%#~\\-])((?:npub1|nprofile1)[023456789acdefghjklmnpqrstuvwxyz]+)/gu;

/**
 * Tags for what a highlight's comment refers to: `t` for hashtags, and per
 * NIP-84 `p` and `r` marked `mention`, which sets them apart from the
 * highlighted text's author and source.
 */
function commentTags(comment: string, author: string): string[][] {
  // NoteContent leaves the punctuation after a URL out of the link; so does this.
  const urls = new Set(comment.match(COMMENT_URL_RE)?.map((url) => url.replace(/[.,;:!?)\]]+$/, '')));
  // A `#fragment` or npub inside a URL belongs to the link.
  const text = comment.replace(COMMENT_URL_RE, ' ');

  const pubkeys = new Set<string>();
  for (const [, id] of text.matchAll(COMMENT_PROFILE_RE)) {
    try {
      const decoded = nip19Decode(id);
      if (decoded.type === 'npub') pubkeys.add(decoded.data);
      else if (decoded.type === 'nprofile') pubkeys.add(decoded.data.pubkey);
    } catch {
      // Not a valid reference.
    }
  }
  // Already tagged as the author.
  pubkeys.delete(author);

  return [
    ...[...new Set(extractHashtags(text))].map((t) => ['t', t]),
    ...[...pubkeys].map((pubkey) => ['p', pubkey, '', 'mention']),
    ...[...urls].map((url) => ['r', url, 'mention']),
  ];
}

/**
 * Build the tags for a NIP-84 (kind 9802) Highlight event.
 *
 * @param source   The resolved source event.
 * @param context  Optional surrounding prose containing the highlight verbatim.
 * @param comment  Optional commentary, tagged along with what it refers to.
 */
export function buildHighlightTags(source: HighlightSource, context?: string, comment?: string): string[][] {
  const tags: string[][] = [];

  // Source reference: `a` for addressable/replaceable, `e` for regular events.
  if (source.addr) {
    tags.push(['a', source.addr]);
  } else {
    tags.push(['e', source.id]);
  }

  // Attribute the original author (NIP-84 `author` role).
  tags.push(['p', source.pubkey, '', 'author']);

  // Surrounding context, when available and it actually contains the highlight.
  if (context) {
    tags.push(['context', context]);
  }

  // NIP-31 alt tag for clients that don't understand kind 9802.
  tags.push(['alt', 'Highlight']);

  const trimmedComment = comment?.trim();
  if (trimmedComment) {
    tags.push(['comment', trimmedComment], ...commentTags(trimmedComment, source.pubkey));
  }

  return tags;
}
