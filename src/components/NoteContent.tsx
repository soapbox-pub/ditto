import { Fragment, useMemo, useState, useCallback, type ReactNode } from 'react';
import { type NostrEvent, type NostrMetadata } from '@nostrify/nostrify';
import { Link } from 'react-router-dom';
import { FormattedMessage, useIntl } from 'react-intl';
import { AvatarInitial } from '@/components/AvatarInitial';
import * as nip19 from '@/lib/nip19';
import { useAuthor } from '@/hooks/useAuthor';
import { getDisplayName } from '@/lib/getDisplayName';
import { getAvatarShape } from '@/lib/avatarShape';
import { LinkEmbed } from '@/components/LinkEmbed';
import { EmbeddedNote } from '@/components/EmbeddedNote';
import { EmbeddedNaddr } from '@/components/EmbeddedNaddr';
import { AnkhQuote } from '@/ankh/components/AnkhRecordCard';
import { PersonRow } from '@/components/PersonRow';
import { ArmadaInviteEmbed } from '@/components/ArmadaInviteEmbed';
import { LightningInvoiceCard } from '@/components/LightningInvoiceCard';
import { VideoFileCard } from '@/components/VideoFileCard';
import { FileAttachmentCard } from '@/components/FileAttachmentCard';
import { VideoPlayer } from '@/components/VideoPlayer';
import { AudioVisualizer } from '@/components/AudioVisualizer';
import { WebxdcEmbed } from '@/components/WebxdcEmbed';
import { ImageGallery, InlinePicture, Lightbox } from '@/components/ImageGallery';
import { NostrMention } from '@/components/NostrMention';
import { HeldLinkPreview, MediaGate, useMediaGate } from '@/components/MediaGate';
import { EmojiSourcePopover } from '@/components/EmojiSourcePopover';
import { buildEmojiMap } from '@/lib/customEmoji';
import { useCustomEmojis } from '@/hooks/useCustomEmojis';
import { useBlossomFallback } from '@/hooks/useBlossomFallback';
import { useDecryptedFile } from '@/hooks/useDecryptedFile';
import { EncryptedFileNotice } from '@/components/EncryptedFileNotice';
import { type FileEncryption } from '@/lib/encryptedFile';
import { COUNTRIES } from '@/lib/countries';
import { IMAGE_URL_REGEX, EMBED_MEDIA_URL_REGEX, fileCategory, isFileUrl, isUnplayableVideo, mimeFromExt } from '@/lib/mediaUrls';
import { declaredMediaType } from '@/lib/mediaUtils';
import { parseBlossomUri, resolveBlossomUri, type BlossomUri } from '@/lib/blossomUri';
import { useBlossomUri } from '@/hooks/useBlossomUri';
import { useAppContext } from '@/hooks/useAppContext';
import { getEffectiveBlossomServers } from '@/lib/appBlossom';
import { parseImetaEntries, parseImetaMap, type ImetaEntry } from '@/lib/imeta';
import { sanitizeUrl } from '@/lib/sanitizeUrl';
import { parseArmadaInvite, type ArmadaInvite } from '@/lib/armadaInvite';
import { pathOfAnkhLink, readDittoLink } from '@/lib/dittoLink';
import { isNostrId } from '@/lib/nostrId';
import { parseBitcoinUri } from '@/lib/esploraApi';
import { isBitcoinAuthority, isLightningAuthority } from '@/lib/paymentTargets';
import { PaymentUriLink } from '@/components/PaymentUriLink';
import { HASHTAG_PATTERN } from '@/lib/hashtag';
import { stripTrackingParams } from '@/lib/trackingParams';
import { highlightSourceAttrs } from '@/lib/highlightSource';
import { cn } from '@/lib/utils';
import type { AddrCoords } from '@/hooks/useEvent';
import { decodeNip19 } from '@/lib/safeNip19';
import { GREENTEXT_LINE_REGEX, STRIKETHROUGH_REGEX } from '@/lib/noteFormatting';

interface NoteContentProps {
  event: NostrEvent;
  className?: string;
  /** When true, renders URLs as inline links instead of link preview cards / embeds. */
  disableEmbeds?: boolean;
  /** When true, hides thumbnail images in link preview cards (useful when a cover image is already shown). */
  hideEmbedImages?: boolean;
  /** When true, nested nostr:nevent/note/naddr embeds render as inline links instead of cards.
   *  Used inside embedded quote cards to prevent unbounded recursive nesting. */
  disableNoteEmbeds?: boolean;
  /** When true, images, galleries, and video/audio players are suppressed (rendered as
   *  whitespace) while link preview cards and other non-media embeds are preserved.
   *  Used inside embedded quote cards to keep them lightweight. */
  disableMediaEmbeds?: boolean;
  /** Root wrapper element. Defaults to `'div'`. Use `'span'` when embedding
   *  inside an already-block container (e.g. inside a markdown `<p>`). */
  as?: 'div' | 'span';
  /** When true, leading/trailing whitespace on the edge text tokens is preserved
   *  instead of trimmed. Use when this instance renders only a fragment of a larger
   *  block (e.g. a single text leaf between markdown inline elements), so the spaces
   *  separating it from sibling nodes (links, emphasis) survive. */
  preserveEdgeWhitespace?: boolean;
  /** When set, occurrences of this substring in plain-text tokens are wrapped
   *  in `<mark>` (used to highlight a NIP-84 excerpt inside its source note). */
  highlightText?: string;
}

/**
 * Wrap occurrences of `highlight` within `nodes` (the emojified output of a
 * text token) in `<mark>`. Only matches inside plain string segments —
 * emoji/image nodes are passed through untouched. Matching tolerates
 * whitespace differences (runs of whitespace match any whitespace run) so a
 * highlight captured with normalized whitespace still matches the source's
 * literal text, including across linebreaks.
 */
function markHighlight(nodes: ReactNode[], highlight: string): ReactNode[] {
  const needle = highlight.replace(/\s+/g, ' ').trim();
  if (!needle) return nodes;

  // Tolerant pattern: escape each word, join with `\s+` so any whitespace run
  // (including newlines) between words matches.
  const pattern = needle
    .split(' ')
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');
  const re = new RegExp(pattern, 'gi');

  const result: ReactNode[] = [];
  let key = 0;

  for (const node of nodes) {
    if (typeof node !== 'string') {
      result.push(node);
      continue;
    }

    re.lastIndex = 0;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let matched = false;

    while ((match = re.exec(node)) !== null) {
      matched = true;
      if (match.index > lastIndex) result.push(node.slice(lastIndex, match.index));
      result.push(
        <mark key={`mark-${key++}`} className="rounded bg-primary/25 text-foreground">
          {match[0]}
        </mark>,
      );
      lastIndex = match.index + match[0].length;
      if (match[0].length === 0) re.lastIndex++; // guard against zero-width loops
    }

    if (!matched) {
      result.push(node);
    } else if (lastIndex < node.length) {
      result.push(node.slice(lastIndex));
    }
  }

  return result;
}

/** Apply {@link markHighlight} only when a highlight string is provided. */
function maybeMark(nodes: ReactNode[], highlight: string | undefined): ReactNode[] {
  return highlight ? markHighlight(nodes, highlight) : nodes;
}

/** Regex matching `:shortcode:` patterns in text. */
const SHORTCODE_REGEX = /:([a-zA-Z0-9_-]+):/g;

/**
 * Replaces `:shortcode:` patterns in text with inline custom emoji images.
 * Each is tappable to show which pack it came from (see EmojiSourcePopover).
 */
function emojify(
  text: string,
  emojiMap: Map<string, string>,
  imgClassName?: string,
  authorPubkey?: string,
): ReactNode[] {
  if (emojiMap.size === 0) return [text];

  const result: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  SHORTCODE_REGEX.lastIndex = 0;

  while ((match = SHORTCODE_REGEX.exec(text)) !== null) {
    const [fullMatch, shortcode] = match;
    const url = emojiMap.get(shortcode);

    if (!url) continue;

    if (match.index > lastIndex) {
      result.push(text.substring(lastIndex, match.index));
    }

    result.push(
      <EmojiSourcePopover
        key={`emoji-${match.index}`}
        name={shortcode}
        url={url}
        imgClassName={imgClassName}
        authorPubkey={authorPubkey}
      />,
    );

    lastIndex = match.index + fullMatch.length;
  }

  if (lastIndex < text.length) {
    result.push(text.substring(lastIndex));
  }

  return result.length > 0 ? result : [text];
}

/** Bech32 charset used by NIP-19 identifiers. */
const BECH32_CHARS = '023456789acdefghjklmnpqrstuvwxyz';

/** Regex to extract an naddr1 identifier from a URL path. */
const NADDR_IN_URL_REGEX = new RegExp(`naddr1[${BECH32_CHARS}]{10,}`, 'i');

/**
 * Character class matching what may immediately precede a bare (non-`nostr:`-prefixed)
 * NIP-19 identifier. Without this guard, an npub buried inside a larger token —
 * `ncontainer.io/npub1…/alpine:latest`, `npub1….txt` — is mistaken for a mention.
 * Path separators, dots, colons, and URL punctuation are excluded along with word
 * characters; `@` is excluded too, since the pattern consumes an optional `@`
 * prefix of its own.
 *
 * Written as a negated class rather than a lookbehind: iOS 15 WKWebView (the
 * app's deployment target) predates lookbehind support and would throw on the
 * `new RegExp` call. The matched character is captured so callers can re-emit it
 * as text.
 */
const BARE_NIP19_BOUNDARY = '[^\\p{L}\\p{N}_/:.@+=?&%#~\\\\-]';

/** Try to extract naddr coordinates from a URL containing an naddr1 identifier. */
function extractNaddrFromUrl(url: string): { addr: AddrCoords; relays?: string[] } | null {
  const match = url.match(NADDR_IN_URL_REGEX);
  if (!match) return null;
  try {
    const decoded = nip19.decode(match[0]);
    if (decoded.type === 'naddr') {
      const { kind, pubkey, identifier, relays } = decoded.data;
      return { addr: { kind, pubkey, identifier }, relays };
    }
  } catch {
    // invalid naddr
  }
  return null;
}

/** Regex matching flag emoji: pairs of Regional Indicator Symbol letters (U+1F1E6–U+1F1FF). */
const FLAG_EMOJI_REGEX = /([\u{1F1E6}-\u{1F1FF}]{2})/gu;

/**
 * Convert a flag emoji (pair of Regional Indicator Symbols) to an ISO 3166-1 alpha-2 code.
 * Returns the code if it maps to a known country, otherwise null.
 */
function flagToCountryCode(flag: string): string | null {
  const codePoints = [...flag];
  if (codePoints.length !== 2) return null;
  const a = codePoints[0].codePointAt(0)! - 0x1F1E6 + 65;
  const b = codePoints[1].codePointAt(0)! - 0x1F1E6 + 65;
  const code = String.fromCharCode(a) + String.fromCharCode(b);
  return COUNTRIES[code] ? code : null;
}

/**
 * Process an array of ReactNodes (from emojify), splitting any string nodes
 * to wrap flag emojis in <Link> elements pointing to /i/iso3166:<CODE>.
 */
function linkifyFlags(nodes: ReactNode[]): ReactNode[] {
  const result: ReactNode[] = [];
  let keyIdx = 0;

  for (const node of nodes) {
    if (typeof node !== 'string') {
      result.push(node);
      continue;
    }

    let lastIndex = 0;
    FLAG_EMOJI_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = FLAG_EMOJI_REGEX.exec(node)) !== null) {
      const flag = match[1];
      const code = flagToCountryCode(flag);
      if (!code) continue;

      if (match.index > lastIndex) {
        result.push(node.substring(lastIndex, match.index));
      }

      result.push(
        <Link
          key={`flag-${keyIdx++}`}
          to={`/i/iso3166:${code}`}
          className="hover:opacity-70 transition-opacity"
          onClick={(e) => e.stopPropagation()}
        >
          {flag}
        </Link>,
      );

      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < node.length) {
      result.push(node.substring(lastIndex));
    } else if (lastIndex === 0) {
      result.push(node);
    }
  }

  return result;
}

/**
 * Most link-preview cards one note renders; later standalone URLs render as
 * plain links. Each card fetches from the preview proxy and lays out an embed,
 * and nothing else bounds them: spam posts carrying thousands of URLs, one
 * per line, mounted a card per URL — thousands of fetches at once, which ran
 * the browser out of request slots and froze the page for tens of seconds.
 */
const MAX_LINK_EMBEDS = 5;

/** A parsed token from note content. */
type ContentToken =
  | { type: 'text'; value: string }
  | { type: 'image-embed'; url: string }
  | { type: 'image-gallery'; urls: string[] }
  | { type: 'media-embed'; url: string }
  | { type: 'file-embed'; url: string }
  | { type: 'link-embed'; url: string }
  | { type: 'inline-link'; url: string }
  | { type: 'mention'; pubkey: string }
  | { type: 'nevent-embed'; eventId: string; relays?: string[]; author?: string }
  | { type: 'naddr-embed'; addr: AddrCoords; relays?: string[]; url?: string }
  | { type: 'person-embed'; pubkey: string }
  | { type: 'ankh-embed'; uri: string; relays: string[] }
  | { type: 'armada-invite'; invite: ArmadaInvite }
  | { type: 'nostr-link'; id: string; raw: string }
  | { type: 'hashtag'; tag: string; raw: string }
  | { type: 'relay-link'; url: string }
  | { type: 'lightning-invoice'; invoice: string }
  | { type: 'payment-uri'; scheme: 'bitcoin' | 'lightning'; uri: string; address: string }
  | { type: 'blossom-uri'; uri: BlossomUri; raw: string };

/**
 * Whether a token renders as its own block rather than inline in the text.
 * Tokens that fall back to inline links (note embeds in quotes, link previews
 * and invoices with embeds off) stay inline.
 */
function isBlockToken(token: ContentToken, disableEmbeds: boolean, disableNoteEmbeds: boolean): boolean {
  return token.type === 'image-embed' || token.type === 'image-gallery' || token.type === 'media-embed'
    || token.type === 'file-embed' || token.type === 'blossom-uri'
    || (token.type === 'link-embed' && !disableEmbeds)
    || ((token.type === 'nevent-embed' || token.type === 'naddr-embed' || token.type === 'person-embed' || token.type === 'ankh-embed') && !disableNoteEmbeds)
    || (token.type === 'lightning-invoice' && !disableEmbeds);
}

/** A run of note text, flagged when it belongs to a greentext line. */
interface TextSegment {
  text: string;
  green: boolean;
}

/**
 * Split the text tokens into greentext runs, keyed by token index. A
 * greentext line stays green through to its end, including the text
 * after any link or hashtag in the middle of it. A block embed starts a new
 * line, since the whitespace around it was stripped during tokenization.
 */
function greentextSegments(
  tokens: ContentToken[],
  startsAtLineStart: boolean,
  disableEmbeds: boolean,
  disableNoteEmbeds: boolean,
): Map<number, TextSegment[]> {
  const result = new Map<number, TextSegment[]>();
  let atLineStart = startsAtLineStart;
  let green = false;

  tokens.forEach((token, i) => {
    if (token.type !== 'text') {
      atLineStart = isBlockToken(token, disableEmbeds, disableNoteEmbeds);
      if (atLineStart) green = false;
      return;
    }

    const segments: TextSegment[] = [];
    for (const line of token.value.match(/[^\n]*\n|[^\n]+/g) ?? []) {
      if (atLineStart) green = GREENTEXT_LINE_REGEX.test(line);
      const prev = segments[segments.length - 1];
      if (prev && prev.green === green) {
        prev.text += line;
      } else {
        segments.push({ text: line, green });
      }
      atLineStart = line.endsWith('\n');
    }
    result.set(i, segments);
  });

  return result;
}

/** Split text into plain and struck-through runs (the `~~` markers dropped). */
function strikethroughRuns(text: string): { text: string; struck: boolean }[] {
  const runs: { text: string; struck: boolean }[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(STRIKETHROUGH_REGEX)) {
    if (match.index > lastIndex) runs.push({ text: text.slice(lastIndex, match.index), struck: false });
    runs.push({ text: match[1], struck: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length || runs.length === 0) runs.push({ text: text.slice(lastIndex), struck: false });
  return runs;
}

/** Trailing punctuation that ends a sentence rather than a URI. */
const TRAILING_PUNCT_REGEX = /[.,;:!?)\]]+$/;

/**
 * Validate a `bitcoin:` (BIP-21) or `lightning:` URI from note content.
 * Returns the address it pays, or `null` when the payload isn't a well-formed
 * address — an unvalidated string must never be offered as a payment target.
 */
function parsePaymentUri(raw: string): { scheme: 'bitcoin' | 'lightning'; address: string } | null {
  const bip21 = parseBitcoinUri(raw);
  if (bip21) {
    if (bip21.address && isBitcoinAuthority(bip21.address)) return { scheme: 'bitcoin', address: bip21.address };
    if (!bip21.address && bip21.sp && isBitcoinAuthority(bip21.sp)) return { scheme: 'bitcoin', address: bip21.sp };
    return null;
  }
  const lightning = /^lightning:(.+)$/i.exec(raw);
  if (lightning && isLightningAuthority(lightning[1])) {
    return { scheme: 'lightning', address: lightning[1] };
  }
  return null;
}

/**
 * Regex segment matching a single visual emoji unit, including:
 * - ZWJ sequences (e.g. 👨‍👩‍👧‍👦, 👩‍💻)
 * - Skin tone / hair style modifiers (e.g. 👋🏽)
 * - Flag sequences (Regional Indicator pairs, e.g. 🇺🇸)
 * - Keycap sequences (e.g. 1️⃣)
 * - Tag sequences (e.g. 🏴󠁧󠁢󠁷󠁬󠁳󠁿)
 * - Basic presentation emojis (with or without VS16)
 */
const EMOJI_UNIT = [
  // ZWJ sequences: emoji (+ optional modifier) joined by ZWJ, repeated
  '(?:' +
    '(?:\\p{Emoji_Presentation}|\\p{Emoji}\\uFE0F)' +     // base emoji
    '[\\u{1F3FB}-\\u{1F3FF}]?' +                           // optional skin tone
    '(?:\\u200D(?:\\p{Emoji_Presentation}|\\p{Emoji}\\uFE0F)[\\u{1F3FB}-\\u{1F3FF}]?)+' + // ZWJ + next
  ')',
  // Flag sequences (two Regional Indicator symbols)
  '(?:[\\u{1F1E6}-\\u{1F1FF}]{2})',
  // Keycap sequences: digit/# /* + VS16 + combining enclosing keycap
  '(?:[0-9#*]\\uFE0F\\u20E3)',
  // Tag sequences (subdivision flags): 🏴 + tag chars + cancel tag
  '(?:\\u{1F3F4}[\\u{E0020}-\\u{E007E}]+\\u{E007F})',
  // Single emoji with optional skin tone modifier
  '(?:(?:\\p{Emoji_Presentation}|\\p{Emoji}\\uFE0F)[\\u{1F3FB}-\\u{1F3FF}]?)',
].join('|');

/** NIP-30 custom emoji shortcode pattern. */
const CUSTOM_EMOJI_SHORTCODE = ':([a-zA-Z0-9_-]+):';

/** Regex matching a string of only NIP-30 custom emoji shortcodes and/or unicode emojis (with optional whitespace). Max 10 visual emojis. */
const EMOJI_OR_CUSTOM_ONLY_REGEX = new RegExp(
  `^\\s*(?:(?:${CUSTOM_EMOJI_SHORTCODE}|${EMOJI_UNIT})\\s*){1,10}$`,
  'u',
);

/** Check if a string contains only unicode emojis and/or NIP-30 custom emoji shortcodes (and whitespace). */
function isOnlyEmojisOrCustom(text: string, emojiMap: Map<string, string>): boolean {
  if (!EMOJI_OR_CUSTOM_ONLY_REGEX.test(text)) return false;
  // Verify all shortcodes in the text actually resolve to a custom emoji
  const shortcodeMatches = text.matchAll(/:([a-zA-Z0-9_-]+):/g);
  for (const m of shortcodeMatches) {
    if (!emojiMap.has(m[1])) return false;
  }
  return true;
}

const EMOJI_OR_CUSTOM_UNIT_REGEX = new RegExp(`${CUSTOM_EMOJI_SHORTCODE}|${EMOJI_UNIT}`, 'gu');

/** How many emoji (native or `:shortcode:`) an emoji-only text holds. */
function countEmojiUnits(text: string): number {
  return [...text.matchAll(EMOJI_OR_CUSTOM_UNIT_REGEX)].length;
}


/** Parses content of text note events so that URLs and hashtags are linkified. */
export function NoteContent({
  event,
  className,
  disableEmbeds = false,
  hideEmbedImages = false,
  disableNoteEmbeds = false,
  disableMediaEmbeds = false,
  as: Wrapper = 'div',
  highlightText,
  preserveEdgeWhitespace = false,
}: NoteContentProps) {
  const { config } = useAppContext();
  const blossomServers = useMemo(
    () => getEffectiveBlossomServers(config.blossomServerMetadata, config.useAppBlossomServers),
    [config.blossomServerMetadata, config.useAppBlossomServers],
  );

  // Canonicalize links on the way in as well as on the way out: a URL that
  // arrived from another client, a repost, or a note predating the setting
  // still carries its share/click ids, and rendering it hands them to whatever
  // fetches the link — the link-preview unfurler included, which runs before
  // any click.
  const cleanLinks = config.stripTrackingParams !== false;

  const tokens = useMemo(() => {
    const text = event.content;

    // URLs declared in an imeta tag are matched to their metadata by exact
    // string, so rewriting one would orphan its dimensions, blurhash and
    // decryption key. An uploaded attachment has no tracking to strip anyway.
    const imetaEntries = parseImetaEntries(event.tags);
    const imetaUrls = new Set(imetaEntries.map((entry) => entry.url));
    const imetaMimes = new Map(imetaEntries.map((entry) => [entry.url, entry.mime?.toLowerCase()]));
    // Match: BOLT11 invoices | URLs | nostr:-prefixed NIP-19 ids | @-prefixed or bare NIP-19 ids | hashtags
    // BOLT11: optional "lightning:" prefix + lnbc/lntb/lnbcrt/lntbs + bech32 data (case-insensitive)
    // A `nostr:` id can appear anywhere, but a bare one must start at a token
    // boundary (with optional @ prefix that gets consumed) so identifiers
    // embedded in paths and other compound tokens stay plain text.
    const regex = new RegExp(
      '(?:lightning:)?(ln(?:bc|tb|bcrt|tbs)\\d*[munp]?1[023456789acdefghjklmnpqrstuvwxyz]+)'
      + '|((?:https?|wss?):\\/\\/[^\\s]+)'
      + '|nostr:(npub1|note1|nprofile1|nevent1|naddr1)([023456789acdefghjklmnpqrstuvwxyz]+)'
      + `|(^|${BARE_NIP19_BOUNDARY})@?(npub1|note1|nprofile1|nevent1|naddr1)([023456789acdefghjklmnpqrstuvwxyz]+)`
      + `|(${HASHTAG_PATTERN})`
      + '|(blossom:[a-f0-9]{64}\\.[a-z0-9]+(?:\\?[^\\s]*)?)'
      // bitcoin: BIP-21 URIs and lightning: addresses / LNURLs (a lightning:
      // BOLT11 invoice is claimed by the first branch).
      + '|((?:bitcoin|lightning):[^\\s<>"]+)',
      'giu',
    );

    const result: ContentToken[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let hadMatches = false;
    let linkEmbeds = 0;

    while ((match = regex.exec(text)) !== null) {
      let [fullMatch] = match;
      const bolt11 = match[1];
      let url = match[2];
      const hashtag = match[8];
      const blossom = match[9];
      const paymentUri = match[10];
      const { 3: nostrPrefix, 4: nostrData, 5: bareBoundary, 6: barePrefix, 7: bareData } = match;
      let index = match.index;
      hadMatches = true;

      // The character preceding a bare NIP-19 id was consumed to prove the id
      // starts a token. It belongs to the text before the match, so hand it back.
      if (bareBoundary) {
        index += bareBoundary.length;
        fullMatch = fullMatch.slice(bareBoundary.length);
      }

      // Add text before this match
      if (index > lastIndex) {
        result.push({ type: 'text', value: text.substring(lastIndex, index) });
      }

      if (bolt11) {
        result.push({ type: 'lightning-invoice', invoice: bolt11.toLowerCase() });
      } else if (url) {
        // Strip common trailing punctuation that's likely not part of the URL
        // This handles cases like "(https://example.com)" or "Check this: https://example.com."
        const trailingPunctMatch = url.match(/^(.*?)([.,;:!?)\]]+)$/);
        if (trailingPunctMatch) {
          const [, urlWithoutPunct] = trailingPunctMatch;
          // Only strip the punctuation if the URL without it is still valid
          if (urlWithoutPunct && urlWithoutPunct.length > 10) {
            url = urlWithoutPunct;
            fullMatch = urlWithoutPunct;
            // The punctuation will be part of the next text token
          }
        }

        // Canonicalize before anything classifies, renders or fetches the
        // link. `fullMatch` is deliberately left alone — it measures how much
        // of the original text this token consumed.
        if (cleanLinks && !imetaUrls.has(url)) {
          url = stripTrackingParams(url);
        }

        // WebSocket relay URLs → link to internal relay page
        if (/^wss?:\/\//i.test(url)) {
          result.push({ type: 'relay-link', url });
          lastIndex = index + fullMatch.length;
          continue;
        }

        // Image URLs → render inline at their position in the text
        if (IMAGE_URL_REGEX.test(url)) {
          if (result.length > 0) {
            const prev = result[result.length - 1];
            if (prev.type === 'text') {
              prev.value = prev.value.replace(/\s+$/, '');
            }
          }
          result.push({ type: 'image-embed', url });
          lastIndex = index + fullMatch.length;
          // Strip leading whitespace that follows the image URL
          const remaining = text.substring(lastIndex);
          const leadingWs = remaining.match(/^\s+/);
          if (leadingWs) {
            lastIndex += leadingWs[0].length;
          }
          continue;
        }

        // Non-image media URLs (video, audio, webxdc) — render inline at their position.
        if (EMBED_MEDIA_URL_REGEX.test(url)) {
          if (result.length > 0) {
            const prev = result[result.length - 1];
            if (prev.type === 'text') {
              prev.value = prev.value.replace(/\s+$/, '');
            }
          }
          result.push({ type: 'media-embed', url });
          lastIndex = index + fullMatch.length;
          // Strip leading whitespace that follows the media URL
          const remaining = text.substring(lastIndex);
          const leadingWs = remaining.match(/^\s+/);
          if (leadingWs) {
            lastIndex += leadingWs[0].length;
          }
          continue;
        }

        // Extension-less URLs typed by their imeta (Blossom hashes), and files
        // of every other type: images and players by MIME, everything else as
        // an attachment card rather than an unfurled "web page".
        const declaredMime = imetaMimes.get(url);
        const declared = declaredMime && declaredMime !== 'text/html' ? fileCategory(declaredMime) : undefined;
        const blockType = declared === 'image'
          ? 'image-embed'
          : declared === 'video' || declared === 'audio' || declared === 'webxdc'
            ? 'media-embed'
            : declared || isFileUrl(url)
              ? 'file-embed'
              : undefined;
        if (blockType) {
          if (result.length > 0) {
            const prev = result[result.length - 1];
            if (prev.type === 'text') {
              prev.value = prev.value.replace(/\s+$/, '');
            }
          }
          result.push({ type: blockType, url });
          lastIndex = index + fullMatch.length;
          const remaining = text.substring(lastIndex);
          const leadingWs = remaining.match(/^\s+/);
          if (leadingWs) {
            lastIndex += leadingWs[0].length;
          }
          continue;
        }

        // Determine if this URL ends a line (not followed by more text).
        // A URL gets a preview card when nothing meaningful follows it on
        // the same line (i.e., it ends the line or the content).
        const afterUrl = text.substring(index + fullMatch.length);
        const nextNewline = afterUrl.indexOf('\n');
        const lineSuffix = nextNewline === -1 ? afterUrl : afterUrl.substring(0, nextNewline);
        const isEndOfLine = lineSuffix.trim() === '';

        // Check if the URL contains an naddr1 identifier → embed as Nostr event + preserve link
        const naddrFromUrl = extractNaddrFromUrl(url);
        const armadaInvite = parseArmadaInvite(url);
        if (armadaInvite) {
          // Encrypted community invite (kind 33301). Its bundle content is
          // NIP-44 encrypted, so never let it fall through to the generic
          // naddr embed — render an "open in a compatible app" card instead.
          result.push({ type: 'armada-invite', invite: armadaInvite });
        } else if (naddrFromUrl) {
          result.push({ type: 'naddr-embed', addr: naddrFromUrl.addr, relays: naddrFromUrl.relays, url });
        } else if (isEndOfLine && linkEmbeds < MAX_LINK_EMBEDS) {
          // Standalone URL at end of line → rich embed (YouTube, Tweet, or link
          // preview). A link to something on Ditto is the thing itself, as if quoted.
          linkEmbeds++;
          const ditto = disableEmbeds ? undefined : readDittoLink(url, config.shareOrigin);
          switch (ditto?.type) {
            case 'person': result.push({ type: 'person-embed', pubkey: ditto.pubkey }); break;
            case 'event': result.push({ type: 'nevent-embed', eventId: ditto.id, relays: ditto.relays, author: ditto.author }); break;
            case 'ankh': result.push({ type: 'ankh-embed', uri: ditto.uri, relays: ditto.relays }); break;
            default: result.push({ type: 'link-embed', url });
          }
        } else {
          // Inline URL mid-sentence, or past the embed cap → plain clickable link
          result.push({ type: 'inline-link', url });
        }
      } else if ((nostrPrefix && nostrData) || (barePrefix && bareData)) {
        // Handle both nostr:-prefixed and bare NIP-19 identifiers
        const prefix = nostrPrefix || barePrefix;
        const data = nostrData || bareData;
        try {
          const nostrId = `${prefix}${data}`;
          const decoded = decodeNip19(nostrId);

          if (decoded.type === 'npub') {
            result.push({ type: 'mention', pubkey: decoded.data });
          } else if (decoded.type === 'nprofile') {
            result.push({ type: 'mention', pubkey: decoded.data.pubkey });
          } else if (decoded.type === 'note') {
            result.push({ type: 'nevent-embed', eventId: decoded.data as string });
          } else if (decoded.type === 'nevent') {
            result.push({
              type: 'nevent-embed',
              eventId: decoded.data.id,
              relays: decoded.data.relays,
              author: decoded.data.author,
            });
          } else if (decoded.type === 'naddr') {
            const bareInvite = parseArmadaInvite(nostrId);
            if (bareInvite) {
              // A bare invite-bundle naddr with no fragment: encrypted, can't
              // render as a plain event. Surface it as an incomplete invite.
              result.push({ type: 'armada-invite', invite: bareInvite });
            } else {
              const { kind, pubkey, identifier, relays } = decoded.data;
              result.push({ type: 'naddr-embed', addr: { kind, pubkey, identifier }, relays });
            }
          } else {
            result.push({ type: 'nostr-link', id: nostrId, raw: fullMatch });
          }
        } catch {
          result.push({ type: 'text', value: fullMatch });
        }
      } else if (hashtag) {
        const tag = hashtag.slice(1);
        result.push({ type: 'hashtag', tag, raw: hashtag });
      } else if (blossom) {
        const uri = parseBlossomUri(blossom);
        if (uri) {
          // Trim trailing whitespace on the preceding text token so the blob
          // renders as its own block, mirroring image/media URL handling.
          if (result.length > 0) {
            const prev = result[result.length - 1];
            if (prev.type === 'text') {
              prev.value = prev.value.replace(/\s+$/, '');
            }
          }
          // Resolve image blobs to a concrete URL up front and emit an
          // `image-embed` token so consecutive blossom images group into a
          // gallery and share the lightbox, exactly like http image URLs.
          // (InlineImage still swaps across Blossom servers on load error.)
          // Non-image blobs stay as `blossom-uri` tokens and render as their
          // own players / download links.
          if (declaredMediaType(blossom, imetaMimes.get(blossom)) === 'image') {
            const [resolved] = resolveBlossomUri(uri, blossomServers);
            if (resolved) {
              result.push({ type: 'image-embed', url: resolved });
            } else {
              result.push({ type: 'blossom-uri', uri, raw: blossom });
            }
          } else {
            result.push({ type: 'blossom-uri', uri, raw: blossom });
          }
          lastIndex = index + fullMatch.length;
          const remaining = text.substring(lastIndex);
          const leadingWs = remaining.match(/^\s+/);
          if (leadingWs) {
            lastIndex += leadingWs[0].length;
          }
          continue;
        }
        // Unparseable → leave as plain text.
        result.push({ type: 'text', value: fullMatch });
      } else if (paymentUri) {
        // Punctuation closing the sentence goes back to the following text.
        const uri = paymentUri.replace(TRAILING_PUNCT_REGEX, '');
        fullMatch = uri;
        const parsed = parsePaymentUri(uri);
        if (parsed) {
          result.push({ type: 'payment-uri', uri, ...parsed });
        } else {
          result.push({ type: 'text', value: fullMatch });
        }
      }

      lastIndex = index + fullMatch.length;
    }

    // Add any remaining text
    if (lastIndex < text.length) {
      result.push({ type: 'text', value: text.substring(lastIndex) });
    }

    if (result.length === 0 && !hadMatches) {
      result.push({ type: 'text', value: text });
    }

    // Enrich nevent/naddr embed tokens with relay hints from `q` tags when
    // the URI itself didn't include any.  This ensures quote posts whose
    // inline identifier was encoded without relay hints can still resolve
    // the quoted event via the relay hint stored in the q tag. A `q` tag
    // holds an event id for nevents and a `kind:pubkey:d` coordinate for naddrs.
    const qTagMap = new Map<string, { relay?: string; author?: string }>();
    for (const tag of event.tags) {
      if (tag[0] === 'q' && tag[1]) {
        // The author hint ends up in nip19 encoders and `authors` filters,
        // which choke on anything that isn't 64-char hex.
        qTagMap.set(tag[1], { relay: tag[2] || undefined, author: isNostrId(tag[3]) ? tag[3] : undefined });
      }
    }
    if (qTagMap.size > 0) {
      for (const token of result) {
        if (token.type === 'nevent-embed') {
          const qInfo = qTagMap.get(token.eventId);
          if (qInfo) {
            if ((!token.relays || token.relays.length === 0) && qInfo.relay) {
              token.relays = [qInfo.relay];
            }
            if (!token.author && qInfo.author) {
              token.author = qInfo.author;
            }
          }
        } else if (token.type === 'naddr-embed' && (!token.relays || token.relays.length === 0)) {
          const qInfo = qTagMap.get(`${token.addr.kind}:${token.addr.pubkey}:${token.addr.identifier}`);
          if (qInfo?.relay) {
            token.relays = [qInfo.relay];
          }
        }
      }
    }

    // Append media-embed tokens for imeta-declared media URLs not found in the content.
    // Some clients attach audio/video/webxdc via imeta tags without including the URL in
    // the content string. Without this, those attachments would be silently dropped.
    // Only scan for text note kinds — other kinds (DMs, calendar events, etc.) may use
    // imeta tags for different purposes.
    const TEXT_NOTE_KINDS = new Set([1, 11, 1111]);
    if (TEXT_NOTE_KINDS.has(event.kind)) {
      const contentMediaUrls = new Set(
        result
          .filter((t): t is { type: 'media-embed' | 'file-embed' | 'image-embed'; url: string } =>
            t.type === 'media-embed' || t.type === 'file-embed' || t.type === 'image-embed')
          .map((t) => t.url),
      );
      for (const { url: rawUrl, mime } of imetaEntries) {
        const url = sanitizeUrl(rawUrl);
        if (!url || contentMediaUrls.has(url) || contentMediaUrls.has(rawUrl)) continue;
        const category = mime && mime !== 'text/html' ? fileCategory(mime) : undefined;
        if (category === 'audio' || category === 'video' || category === 'webxdc') {
          result.push({ type: 'media-embed', url });
        } else if (category && category !== 'image') {
          result.push({ type: 'file-embed', url });
        }
      }
    }

    // Collapse excessive whitespace around block-level tokens (link-preview, youtube-embed)
    // Preserve formatting but prevent too much stacking with the card's own spacing.
    // Tokens that fall back to inline links (note embeds in quotes, link
    // previews and invoices with embeds off) keep their surrounding spaces.
    for (let i = 0; i < result.length; i++) {
      const token = result[i];
      if (isBlockToken(token, disableEmbeds, disableNoteEmbeds)) {
        // Strip all trailing whitespace from the preceding text token.
        // The block's own margin (my-2.5) handles spacing, so preserved
        // newlines just add redundant blank lines under whitespace-pre-wrap.
        if (i > 0) {
          const prev = result[i - 1];
          if (prev.type === 'text') {
            prev.value = prev.value.replace(/\s+$/, '');
          }
        }
        // Strip all leading whitespace from the following text token.
        if (i < result.length - 1) {
          const next = result[i + 1];
          if (next.type === 'text') {
            next.value = next.value.replace(/^\s+/, '');
          }
        }
      }
    }

    // Trim leading/trailing whitespace from edge text tokens.
    // Skipped when this instance is only a fragment of a larger block (e.g. a
    // markdown text leaf sitting between inline links/emphasis) — there the
    // edge spaces are meaningful separators between sibling nodes.
    if (!preserveEdgeWhitespace && result.length > 0) {
      const first = result[0];
      if (first.type === 'text') {
        first.value = first.value.replace(/^\s+/, '');
      }
      const last = result[result.length - 1];
      if (last.type === 'text') {
        last.value = last.value.replace(/\s+$/, '');
      }
    }

    // Filter out empty text tokens
    return result.filter((t) => !(t.type === 'text' && t.value === ''));
  }, [event, preserveEdgeWhitespace, blossomServers, cleanLinks, config.shareOrigin, disableEmbeds, disableNoteEmbeds]);

  // Build emoji map for NIP-30 custom emoji rendering.
  // Merge the event's own emoji tags with the viewer's custom emoji collection
  // so shortcodes render even when the published event omitted the tag.
  const { emojis: viewerEmojis } = useCustomEmojis();
  // A gated sender's own emoji tags would load images from wherever they
  // point; their shortcodes fall back to the viewer's collection, or stay text.
  const gated = useMediaGate().active;
  const emojiMap = useMemo(() => {
    const map = gated ? new Map<string, string>() : buildEmojiMap(event.tags);
    // Viewer's collection is a fallback — event tags take priority
    for (const e of viewerEmojis) {
      if (!map.has(e.shortcode)) {
        map.set(e.shortcode, e.url);
      }
    }
    return map;
  }, [event.tags, viewerEmojis, gated]);

  // Parse imeta tags — used by ImageGallery (dim/blurhash) and inline media embeds
  const imetaMap = useMemo(() => parseImetaMap(event.tags), [event.tags]);

  // Only fetch author data when there are media embeds that need it (video artist, audio avatar)
  const hasMedia = tokens.some((t) => t.type === 'media-embed');
  const intl = useIntl();
  const author = useAuthor(hasMedia ? event.pubkey : undefined);
  const authorMetadata = author.data?.metadata;
  const authorDisplayName = useMemo(
    () => getDisplayName(authorMetadata, event.pubkey) ?? intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' }),
    [authorMetadata, event.pubkey, intl],
  );

  // Group consecutive image-embed tokens (≥2) into image-gallery tokens
  const groupedTokens = useMemo(() => {
    const result: ContentToken[] = [];
    let i = 0;
    while (i < tokens.length) {
      const token = tokens[i];
      if (token.type === 'image-embed') {
        // Collect this and any immediately following image-embed tokens
        const run: string[] = [token.url];
        let j = i + 1;
        while (j < tokens.length && tokens[j].type === 'image-embed') {
          run.push((tokens[j] as { type: 'image-embed'; url: string }).url);
          j++;
        }
        if (run.length >= 2) {
          result.push({ type: 'image-gallery', urls: run });
        } else {
          result.push(token);
        }
        i = j;
      } else {
        result.push(token);
        i++;
      }
    }
    return result;
  }, [tokens]);

  // Collect all inline image URLs (in order) for the shared lightbox
  const allImages = useMemo(
    () => groupedTokens.flatMap((t) => {
      if (t.type === 'image-embed') return [t.url];
      if (t.type === 'image-gallery') return t.urls;
      return [];
    }),
    [groupedTokens],
  );

  // Per-slot metadata for the shared lightbox — chiefly the decryption key.
  const lightboxMeta = useMemo(
    () => allImages.map((url) => imetaMap.get(url) ?? {}),
    [allImages, imetaMap],
  );

  // Shared lightbox state for inline images
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const closeLightbox = useCallback(() => setLightboxIndex(null), []);
  const goNext = useCallback(() => setLightboxIndex((p) => (p !== null ? (p + 1) % allImages.length : null)), [allImages.length]);
  const goPrev = useCallback(() => setLightboxIndex((p) => (p !== null ? (p - 1 + allImages.length) % allImages.length : null)), [allImages.length]);

  // Check if content is only emojis — unicode and/or NIP-30 custom emojis (single text token)
  const isEmojiOnly = groupedTokens.length === 1 && groupedTokens[0].type === 'text' && isOnlyEmojisOrCustom(groupedTokens[0].value, emojiMap);
  // Emoji-only notes render extra large; a lone single emoji larger still.
  const isSingleEmoji = isEmojiOnly && groupedTokens[0].type === 'text' && countEmojiUnits(groupedTokens[0].value) === 1;

  // A fragment of a larger block (a markdown text leaf) doesn't start a line.
  const greentext = useMemo(
    () => greentextSegments(groupedTokens, !preserveEdgeWhitespace, disableEmbeds, disableNoteEmbeds),
    [groupedTokens, preserveEdgeWhitespace, disableEmbeds, disableNoteEmbeds],
  );

  // Build a map from grouped token index → starting image list index for lightbox positioning
  const tokenImageIndex = useMemo(() => {
    const map = new Map<number, number>();
    let imgCount = 0;
    groupedTokens.forEach((t, i) => {
      if (t.type === 'image-embed') {
        map.set(i, imgCount++);
      } else if (t.type === 'image-gallery') {
        map.set(i, imgCount);
        imgCount += t.urls.length;
      }
    });
    return map;
  }, [groupedTokens]);

  return (
    <Wrapper dir="auto" {...highlightSourceAttrs(event)} className={cn('whitespace-pre-wrap break-words overflow-hidden', className, isEmojiOnly && (isSingleEmoji ? 'text-5xl leading-normal' : 'text-4xl leading-tight'))}>
      {groupedTokens.map((token, i) => {
        switch (token.type) {
          case 'text': {
            const imgClassName = isEmojiOnly ? cn('inline object-contain align-text-bottom', isSingleEmoji ? 'h-12 w-12' : 'h-10 w-10') : undefined;
            return (
              <span key={i}>
                {(greentext.get(i) ?? [{ text: token.value, green: false }]).map((segment, j) => (
                  <span key={j} className={segment.green ? 'text-greentext' : undefined}>
                    {strikethroughRuns(segment.text).map((run, k) => {
                      const nodes = linkifyFlags(maybeMark(emojify(run.text, emojiMap, imgClassName, event.pubkey), highlightText));
                      return run.struck ? <del key={k}>{nodes}</del> : <Fragment key={k}>{nodes}</Fragment>;
                    })}
                  </span>
                ))}
              </span>
            );
          }
          case 'image-embed': {
            if (disableEmbeds || disableMediaEmbeds) {
              // In preview contexts (triple-dot menu, quote cards) media is
              // rendered elsewhere or omitted. Render nothing — surrounding
              // text whitespace is already collapsed during tokenization, so
              // emitting a newline here only adds a redundant blank line.
              return null;
            }
            const imgIndex = tokenImageIndex.get(i) ?? 0;
            return (
              <MediaGate key={i}>
                <InlineImage
                  url={token.url}
                  index={imgIndex}
                  encryption={imetaMap.get(token.url)?.encryption}
                  onClick={(e) => { e.stopPropagation(); setLightboxIndex(imgIndex); }}
                />
              </MediaGate>
            );
          }
          case 'image-gallery': {
            if (disableEmbeds || disableMediaEmbeds) {
              return null;
            }
            const galleryStartIndex = tokenImageIndex.get(i) ?? 0;
            const galleryLightboxIndex =
              lightboxIndex !== null &&
              lightboxIndex >= galleryStartIndex &&
              lightboxIndex < galleryStartIndex + token.urls.length
                ? lightboxIndex - galleryStartIndex
                : null;
            return (
              <MediaGate key={i}>
                <ImageGallery
                  images={token.urls}
                  maxVisible={4}
                  maxGridHeight="480px"
                  imetaMap={imetaMap}
                  lightboxIndex={galleryLightboxIndex}
                  onLightboxOpen={(idx) => { setLightboxIndex(galleryStartIndex + idx); }}
                  onLightboxClose={closeLightbox}
                />
              </MediaGate>
            );
          }
          case 'link-embed':
            if (disableEmbeds) {
              return (
                <a
                  key={i}
                  href={token.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline break-all"
                  onClick={(e) => e.stopPropagation()}
                >
                  {token.url}
                </a>
              );
            }
            // A gated sender's previews and rich embeds stay bare links.
            if (gated) {
              return <HeldLinkPreview key={i} url={token.url} />;
            }
            return <LinkEmbed key={i} url={token.url} className="my-2.5" hideImage={hideEmbedImages} />;
          case 'inline-link':
            return (
              <a
                key={i}
                href={token.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline break-all"
                onClick={(e) => e.stopPropagation()}
              >
                {token.url}
              </a>
            );
          case 'media-embed': {
            if (disableEmbeds || disableMediaEmbeds) {
              return null;
            }
            const imeta = imetaMap.get(token.url);
            const mime = imeta?.mime ?? '';
            const isWebxdc = mime === 'application/x-webxdc' || mime === 'application/vnd.webxdc+zip' || token.url.endsWith('.xdc');
            const isAudio = mime.startsWith('audio/') || /\.(mp3|mpga|wav|ogg|flac|m4a|aac|opus)(\?[^\s]*)?$/i.test(token.url);
            if (isWebxdc && imeta) {
              return (
                <MediaGate key={i}>
                  <WebxdcEmbed
                    url={token.url}
                    uuid={imeta.webxdc}
                    name={imeta.summary}
                    icon={imeta.thumbnail}
                    sha256={imeta.x}
                    fallbacks={imeta.fallbacks}
                    encryption={imeta.encryption}
                  />
                </MediaGate>
              );
            }
            return (
              <MediaGate key={i}>
                <MediaEmbed
                  url={token.url}
                  imeta={imeta}
                  isAudio={isAudio}
                  authorMetadata={authorMetadata}
                  authorPictureImeta={author.data?.imeta?.picture}
                  authorDisplayName={authorDisplayName}
                  authorPubkey={event.pubkey}
                />
              </MediaGate>
            );
          }
          case 'file-embed': {
            const imeta = imetaMap.get(token.url);
            if (disableEmbeds || disableMediaEmbeds) {
              return (
                <a
                  key={i}
                  href={token.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline break-all"
                  onClick={(e) => e.stopPropagation()}
                >
                  {imeta?.alt?.trim() || token.url}
                </a>
              );
            }
            return <FileAttachmentCard key={i} url={token.url} imeta={imeta} />;
          }
          case 'nevent-embed':
            if (disableNoteEmbeds) {
              const neventId = nip19.neventEncode({ id: token.eventId, ...(token.author ? { author: token.author } : {}), ...(token.relays?.length ? { relays: token.relays } : {}) });
              return (
                <Link
                  key={i}
                  to={`/${neventId}`}
                  className="text-primary hover:underline break-all"
                  onClick={(e) => e.stopPropagation()}
                >
                  {neventId.slice(0, 16)}…
                </Link>
              );
            }
            return <EmbeddedNote key={i} eventId={token.eventId} relays={token.relays} authorHint={token.author} fallbackAuthorHint={event.pubkey} className="my-2.5" />;
          case 'naddr-embed':
            if (disableNoteEmbeds) {
              const naddrId = nip19.naddrEncode({ kind: token.addr.kind, pubkey: token.addr.pubkey, identifier: token.addr.identifier });
              return (
                <Link
                  key={i}
                  to={`/${naddrId}`}
                  className="text-primary hover:underline break-all"
                  onClick={(e) => e.stopPropagation()}
                >
                  {naddrId.slice(0, 16)}…
                </Link>
              );
            }
            // Both bare `nostr:naddr1…` references and `https://…/naddr1…`
            // links render as the rich card. The raw URL is intentionally not
            // shown above it — the card itself links to the content, matching
            // how nevent/link embeds behave. When the naddr came from a
            // non-Ditto URL the card surfaces an "Open" button via `sourceUrl`.
            return <EmbeddedNaddr key={i} addr={token.addr} relays={token.relays} className="my-2.5" sourceUrl={token.url} />;
          case 'person-embed':
            if (disableNoteEmbeds) return <NostrMention key={i} pubkey={token.pubkey} />;
            return (
              <div key={i} className="my-2.5 embed-bubble rounded-2xl overflow-hidden whitespace-normal">
                <PersonRow pubkey={token.pubkey} />
              </div>
            );
          case 'ankh-embed':
            if (disableNoteEmbeds) {
              const path = pathOfAnkhLink(token);
              return (
                <Link
                  key={i}
                  to={path}
                  className="text-primary hover:underline break-all"
                  onClick={(e) => e.stopPropagation()}
                >
                  {path.slice(1, 17)}…
                </Link>
              );
            }
            return <AnkhQuote key={i} uri={token.uri} hints={token.relays} className="my-2.5" />;
          case 'armada-invite':
            return <ArmadaInviteEmbed key={i} invite={token.invite} />;
          case 'mention':
            return <NostrMention key={i} pubkey={token.pubkey} />;
          case 'nostr-link':
            return (
              <Link
                key={i}
                to={`/${token.id}`}
                className="text-primary hover:underline break-all"
                onClick={(e) => e.stopPropagation()}
              >
                {token.raw}
              </Link>
            );
          case 'hashtag':
            return (
              <Link
                key={i}
                to={`/t/${token.tag}`}
                className="text-primary hover:underline break-all"
                onClick={(e) => e.stopPropagation()}
              >
                {token.raw}
              </Link>
            );
          case 'relay-link':
            return (
              <Link
                key={i}
                to={`/r/${encodeURIComponent(token.url)}`}
                className="text-primary hover:underline break-all"
                onClick={(e) => e.stopPropagation()}
              >
                {token.url}
              </Link>
            );
          case 'lightning-invoice':
            if (disableEmbeds) {
              return <span key={i} className="text-primary break-all">{token.invoice}</span>;
            }
            return <LightningInvoiceCard key={i} invoice={token.invoice} />;
          case 'payment-uri':
            return <PaymentUriLink key={i} scheme={token.scheme} uri={token.uri} address={token.address} />;
          case 'blossom-uri':
            if (disableEmbeds || disableMediaEmbeds) {
              return null;
            }
            return (
              <MediaGate key={i}>
                <BlossomEmbed
                  uri={token.uri}
                  raw={token.raw}
                  artist={authorDisplayName}
                  avatarUrl={authorMetadata?.picture}
                  avatarImeta={author.data?.imeta?.picture}
                  avatarFallback={<AvatarInitial name={authorDisplayName} id={event.pubkey} />}
                  avatarShape={getAvatarShape(authorMetadata)}
                />
              </MediaGate>
            );
        }
      })}

      {/* Shared lightbox for standalone inline images (not gallery groups) */}
      {lightboxIndex !== null && !groupedTokens.some(
        (t, i) =>
          t.type === 'image-gallery' &&
          lightboxIndex >= (tokenImageIndex.get(i) ?? 0) &&
          lightboxIndex < (tokenImageIndex.get(i) ?? 0) + t.urls.length,
      ) && (
        <Lightbox
          images={allImages}
          currentIndex={lightboxIndex}
          onClose={closeLightbox}
          onNext={goNext}
          onPrev={goPrev}
          mediaMeta={lightboxMeta}
        />
      )}
    </Wrapper>
  );
}

/** Inline image thumbnail that opens the shared lightbox on click.
 *  Uses a min-height placeholder to prevent layout shifts while loading. */
function InlineImage({ url, index, encryption, onClick }: {
  url: string;
  /** Which of the post's pictures it is. */
  index: number;
  /** Present when `url` serves ciphertext that must be decrypted before display. */
  encryption?: FileEncryption;
  onClick: (e: React.MouseEvent) => void;
}) {
  const fallback = useBlossomFallback(url);
  const decrypted = useDecryptedFile(url, encryption);
  const [loaded, setLoaded] = useState(false);

  if (decrypted.encrypted && !decrypted.src) {
    return (
      <EncryptedFileNotice
        loading={decrypted.loading}
        unsupported={decrypted.unsupported}
        tooLarge={decrypted.tooLarge}
        byteSize={decrypted.byteSize}
        onDecryptAnyway={decrypted.decryptAnyway}
      />
    );
  }

  return (
    <InlinePicture index={index} onClick={onClick}>
      <div className={cn('relative w-full rounded-lg overflow-hidden', !loaded && 'bg-muted')} style={!loaded ? { minHeight: 200 } : undefined}>
        <img
          src={decrypted.encrypted ? decrypted.src : fallback.src}
          alt=""
          className="block w-full h-auto rounded-lg"
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => { setLoaded(true); if (!decrypted.encrypted) fallback.onError(); }}
          decoding="async"
        />
      </div>
    </InlinePicture>
  );
}

/**
 * Inline video or audio attachment. Encrypted sources are decrypted to an
 * object URL first — including the poster, which the sender encrypts under the
 * same key as the file itself.
 */
function MediaEmbed({ url, imeta, isAudio, authorMetadata, authorPictureImeta, authorDisplayName, authorPubkey }: {
  url: string;
  imeta?: ImetaEntry;
  isAudio: boolean;
  authorMetadata?: NostrMetadata;
  authorPictureImeta?: ImetaEntry;
  authorDisplayName: string;
  authorPubkey: string;
}) {
  if (isAudio) {
    return (
      <AudioVisualizer
        src={url}
        mime={imeta?.mime}
        encryption={imeta?.encryption}
        avatarUrl={authorMetadata?.picture}
        avatarImeta={authorPictureImeta}
        avatarFallback={<AvatarInitial name={authorDisplayName} id={authorPubkey} />}
        avatarShape={getAvatarShape(authorMetadata)}
      />
    );
  }

  // A container no browser can decode (AVI, WMV, FLV, …) would only ever show
  // a dead player, so offer the file instead. Encrypted files stay on the
  // player path, which is what decrypts them.
  if (!imeta?.encryption && isUnplayableVideo(url, imeta?.mime)) {
    const size = imeta?.size ? Number(imeta.size) : undefined;
    return <VideoFileCard url={url} mime={imeta?.mime} size={size && Number.isFinite(size) ? size : undefined} />;
  }

  return (
    <VideoPlayer
      src={url}
      poster={imeta?.thumbnail}
      encryption={imeta?.encryption}
      dim={imeta?.dim}
      blurhash={imeta?.blurhash}
      artist={authorDisplayName}
    />
  );
}

interface BlossomEmbedProps {
  uri: BlossomUri;
  raw: string;
  artist?: string;
  avatarUrl?: string;
  avatarImeta?: ImetaEntry;
  avatarFallback?: ReactNode;
  avatarShape?: ReturnType<typeof getAvatarShape>;
}

/**
 * Renders a BUD-10 `blossom:` URI. The URI is resolved to a concrete HTTPS URL
 * (via `xs` server hints then the user's Blossom servers), then displayed as an
 * image, video, or audio player based on the file extension. Non-media blobs
 * (pdf, bin, …) fall back to a download link. If no server can serve the blob,
 * a plain link to the first candidate is shown.
 */
function BlossomEmbed({ uri, raw, artist, avatarUrl, avatarImeta, avatarFallback, avatarShape }: BlossomEmbedProps) {
  const { src, onError, failed } = useBlossomUri(uri);
  const [loaded, setLoaded] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const mime = mimeFromExt(uri.ext);
  const category = declaredMediaType(raw, mime) ?? 'file';

  // No resolvable server, or every candidate failed to load: show a link so the
  // reference isn't silently lost.
  if (!src || failed) {
    return (
      <a
        href={src}
        target="_blank"
        rel="noopener noreferrer"
        className="text-primary hover:underline break-all"
        onClick={(e) => e.stopPropagation()}
      >
        {raw}
      </a>
    );
  }

  if (category === 'image') {
    return (
      <>
        <button
          type="button"
          className="block my-2 rounded-lg overflow-hidden w-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={(e) => { e.stopPropagation(); setLightboxOpen(true); }}
        >
          <div className={cn('relative w-full rounded-lg overflow-hidden', !loaded && 'bg-muted')} style={!loaded ? { minHeight: 200 } : undefined}>
            <img
              src={src}
              alt=""
              className="block w-full h-auto rounded-lg hover:opacity-90 transition-opacity"
              loading="lazy"
              onLoad={() => setLoaded(true)}
              onError={() => { setLoaded(true); onError(); }}
              decoding="async"
            />
          </div>
        </button>
        {lightboxOpen && (
          <Lightbox
            images={[src]}
            currentIndex={0}
            onClose={() => setLightboxOpen(false)}
            onNext={() => {}}
            onPrev={() => {}}
          />
        )}
      </>
    );
  }

  if (category === 'video') {
    return <VideoPlayer src={src} artist={artist} />;
  }

  if (category === 'audio') {
    return (
      <AudioVisualizer
        src={src}
        mime={mime}
        avatarUrl={avatarUrl}
        avatarImeta={avatarImeta}
        avatarFallback={avatarFallback}
        avatarShape={avatarShape}
      />
    );
  }

  // Non-media blob (pdf, bin, …) — link to download it.
  return (
    <a
      href={src}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2 my-2 px-3 py-2 rounded-lg border border-border-subtle bg-muted/40 hover:bg-muted text-primary break-all"
      onClick={(e) => e.stopPropagation()}
    >
      <span className="font-medium"><FormattedMessage id="noteContent.blossomFile" defaultMessage="Blossom file" /></span>
      <span className="text-muted-foreground text-sm">
        {uri.sha256.slice(0, 8)}…{uri.ext ? `.${uri.ext}` : ''}
        {typeof uri.size === 'number' ? ` · ${formatBytes(uri.size)}` : ''}
      </span>
    </a>
  );
}

/** Human-readable byte size (e.g. "1.2 MB"). */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

