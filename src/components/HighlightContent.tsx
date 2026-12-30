import { useMemo, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { Link } from 'react-router-dom';
import { ExternalLink, Quote } from 'lucide-react';
import * as nip19 from '@/lib/nip19';
import type { NostrEvent } from '@nostrify/nostrify';

import { EmbeddedNote } from '@/components/EmbeddedNote';
import { EmbeddedNaddr } from '@/components/EmbeddedNaddr';
import { GatedLinkEmbed } from '@/components/LinkEmbed';
import { NoteContent } from '@/components/NoteContent';
import { highlightExternalSource } from '@/lib/highlightSource';
import { isNostrId } from '@/lib/nostrId';
import { parseAddr, type ParsedAddr } from '@/lib/parseAddr';
import { sanitizeUrl } from '@/lib/sanitizeUrl';
import { cn } from '@/lib/utils';

interface HighlightContentProps {
  event: NostrEvent;
  /** When true, render a larger variant for the detail page. */
  expanded?: boolean;
  className?: string;
  /** When true, skip the embedded source event preview (used inside embeds to avoid nesting). */
  disableSourceEmbed?: boolean;
  /** When true, links in the comment stay inline (used while it's being typed, so no half-written URL is previewed). */
  disableCommentEmbeds?: boolean;
}

/** Extract the hostname (without leading `www.`) from a URL, or `undefined` on failure. */
function hostnameOf(url: string): string | undefined {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

/**
 * Renders a NIP-84 Highlight event (kind 9802).
 *
 * - `content` is the highlighted excerpt — displayed as a blockquote-style pull
 *   quote with an accent border.
 * - A `context` tag (if present and containing the highlight verbatim) wraps
 *   the highlight in its surrounding paragraph with the highlighted portion
 *   visually emphasized. If the context does not contain the highlight, the
 *   tag is treated as malformed and ignored.
 * - The source is shown as either an embedded Nostr event card (`a` tag for
 *   addressable events like wiki/articles, `e` tag for regular events) or, for
 *   non-Nostr sources (an `i` tag's URI, else an `r` tag), a rich link preview
 *   when it's a web URL and the plain text otherwise.
 */
export function HighlightContent({ event, expanded = false, className, disableSourceEmbed = false, disableCommentEmbeds = false }: HighlightContentProps) {
  const { highlight, context, source } = useMemo(() => {
    const rawHighlight = event.content.trim();

    // NIP-84 `context` tag: surrounding prose that contains the highlight.
    // Only treat it as valid if the highlight appears verbatim inside it —
    // otherwise the tag is malformed and we ignore it.
    const contextTag = event.tags.find(([n]) => n === 'context')?.[1]?.trim();
    const contextText = contextTag && rawHighlight && contextTag.includes(rawHighlight)
      ? contextTag
      : undefined;

    // Source precedence: `a` (addressable event) > `e` (regular event) >
    // external (`i` URI > `r`). Skip tags marked `mention` (NIP-84
    // quote-highlight attribution).
    const aTag = event.tags.find(([n, , , marker]) => n === 'a' && marker !== 'mention')?.[1];
    const eTag = event.tags.find(([n, , , marker]) => n === 'e' && marker !== 'mention');
    const external = highlightExternalSource(event.tags);

    let src:
      | { kind: 'addr'; addr: ParsedAddr; relays?: string[] }
      | { kind: 'event'; id: string; relays?: string[]; authorHint?: string }
      | { kind: 'url'; url: string }
      | { kind: 'text'; text: string }
      | undefined;

    if (aTag) {
      const addr = parseAddr(aTag);
      if (addr) {
        const relayHint = event.tags.find(([n, v]) => n === 'a' && v === aTag)?.[2];
        src = { kind: 'addr', addr, relays: relayHint ? [relayHint] : undefined };
      }
    }
    if (!src && eTag?.[1]) {
      const [, id, relayHint, , authorHint] = eTag;
      // Drop the source entirely if the event id isn't a valid 64-char hex —
      // any downstream `neventEncode` would crash on it.
      if (isNostrId(id)) {
        src = {
          kind: 'event',
          id,
          relays: relayHint ? [relayHint] : undefined,
          authorHint: isNostrId(authorHint) ? authorHint : undefined,
        };
      }
    }
    if (!src && external) {
      // A web URL gets a link preview; any other URI or text is shown as is.
      const sanitized = sanitizeUrl(external);
      src = sanitized ? { kind: 'url', url: sanitized } : { kind: 'text', text: external };
    }

    return { highlight: rawHighlight, context: contextText, source: src };
  }, [event.tags, event.content]);

  // Optional NIP-84 `comment`: the highlighter's own commentary, shown above
  // the quoted source like the text of a quote post.
  const comment = event.tags.find(([n]) => n === 'comment')?.[1]?.trim() || undefined;
  // Without the id: text selected in the comment isn't the highlight's own
  // content, so highlighting it would quote words the source card never shows.
  const commentEvent = useMemo(
    () => comment ? { ...event, id: '', content: comment } : undefined,
    [event, comment],
  );

  // When the source is a regular Nostr event we can render it as a quote card
  // with the excerpt marked *inside* the original note — one cohesive element,
  // just like a quote post. Articles (`a`) and URLs (`r`) don't render their
  // full body in the embed, so they keep the blockquote + "Highlighted from"
  // layout. The compact `disableSourceEmbed` path (inside other embeds) also
  // keeps the blockquote.
  const renderAsQuote = source?.kind === 'event' && !disableSourceEmbed;

  const commentBlock = commentEvent
    ? (
      <NoteContent
        event={commentEvent}
        disableEmbeds={disableCommentEmbeds || disableSourceEmbed}
        disableNoteEmbeds={disableCommentEmbeds || disableSourceEmbed}
        className={cn('text-foreground', expanded ? 'text-[17px] leading-relaxed' : 'text-[15px] leading-relaxed')}
      />
    )
    : null;

  if (renderAsQuote && source?.kind === 'event') {
    return (
      <div className={cn(expanded ? 'mt-3 space-y-3' : 'mt-2 space-y-2.5', className)}>
        {commentBlock}
        <EmbeddedNote
          eventId={source.id}
          relays={source.relays}
          authorHint={source.authorHint}
          highlightText={highlight}
          className="my-0"
        />
      </div>
    );
  }

  // The blockquote: highlight text with a prominent left accent border.
  // When `context` is present, render the context with the highlighted portion
  // wrapped in a `<mark>` so the reader sees the selection in situ.
  const quoteBlock = context
    ? <ContextualHighlight context={context} highlight={highlight} expanded={expanded} />
    : <Blockquote text={highlight} expanded={expanded} />;

  return (
    <div className={cn(expanded ? 'mt-3 space-y-3' : 'mt-2 space-y-2.5', className)}>
      {commentBlock}
      {quoteBlock}

      {/* Source attribution */}
      {source && !disableSourceEmbed && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            <Quote className="size-3" />
            <FormattedMessage id="highlight.highlightedFrom" defaultMessage="Highlighted from" />
          </div>
          {source.kind === 'addr' ? (
            <EmbeddedNaddr addr={source.addr} className="my-0" />
          ) : source.kind === 'event' ? (
            <EmbeddedNote
              eventId={source.id}
              relays={source.relays}
              authorHint={source.authorHint}
              className="my-0"
            />
          ) : source.kind === 'url' ? (
            <GatedLinkEmbed url={source.url} showActions={false} />
          ) : (
            <p dir="auto" className="break-words text-sm text-muted-foreground">{source.text}</p>
          )}
        </div>
      )}

      {/* Compact source link when embeds are disabled (e.g. inside another embed) */}
      {source && disableSourceEmbed && (
        <SourceChipCompact source={source} />
      )}
    </div>
  );
}

/** Pull-quote style highlighted text. */
function Blockquote({ text, expanded }: { text: string; expanded: boolean }) {
  if (!text) {
    // Per NIP-84, content may be empty for highlights of non-text media.
    return (
      <div
        className={cn(
          'rounded-xl border border-dashed border-border px-4 py-3 text-center text-sm text-muted-foreground',
        )}
      >
        <FormattedMessage id="highlight.highlightedMedia" defaultMessage="Highlighted media" />
      </div>
    );
  }
  return (
    <blockquote
      className={cn(
        'rounded-r-xl border-l-4 border-primary/70 bg-primary/5 px-4 py-3',
      )}
    >
      <p
        className={cn(
          'whitespace-pre-wrap break-words font-serif text-foreground',
          expanded ? 'text-[17px] leading-relaxed' : 'text-[15px] leading-relaxed',
        )}
      >
        {text}
      </p>
    </blockquote>
  );
}

/**
 * Render the `context` paragraph with the highlighted portion emphasized.
 *
 * The caller guarantees the highlight is present verbatim in the context,
 * so we always wrap the matching span in `<mark>`. Long contexts are cut to
 * the text around the highlight, with a toggle to show the whole thing.
 */
function ContextualHighlight({
  context,
  highlight,
  expanded,
}: {
  context: string;
  highlight: string;
  expanded: boolean;
}) {
  const [showFull, setShowFull] = useState(false);

  const matchIndex = context.indexOf(highlight);
  const excerpt = useMemo(
    () => excerptAround(context, matchIndex, matchIndex + highlight.length),
    [context, matchIndex, highlight.length],
  );
  const trimmed = excerpt.trimmedStart || excerpt.trimmedEnd;

  const before = showFull ? context.slice(0, matchIndex) : excerpt.before;
  const after = showFull ? context.slice(matchIndex + highlight.length) : excerpt.after;

  return (
    <blockquote
      className={cn(
        'rounded-r-xl border-l-4 border-primary/70 bg-primary/5 px-4 py-3',
      )}
    >
      <p
        className={cn(
          'whitespace-pre-wrap break-words font-serif',
          expanded ? 'text-[17px] leading-relaxed' : 'text-[15px] leading-relaxed',
        )}
      >
        {!showFull && excerpt.trimmedStart && <span className="text-muted-foreground">… </span>}
        <span className="text-muted-foreground">{before}</span>
        <mark className="rounded bg-primary/25 px-0.5 text-foreground">{highlight}</mark>
        <span className="text-muted-foreground">{after}</span>
        {!showFull && excerpt.trimmedEnd && <span className="text-muted-foreground"> …</span>}
      </p>
      {trimmed && (
        <button
          type="button"
          className="mt-2 rounded text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={showFull}
          onClick={(e) => {
            e.stopPropagation();
            setShowFull((v) => !v);
          }}
        >
          {showFull
            ? <FormattedMessage id="highlight.showLessContext" defaultMessage="Show less" />
            : <FormattedMessage id="highlight.showFullContext" defaultMessage="Show full context" />}
        </button>
      )}
    </blockquote>
  );
}

/** Most context to show before and after the highlight, in characters. */
const CONTEXT_BEFORE_MAX = 240;
const CONTEXT_AFTER_MAX = 160;

/**
 * Cut `context` down to the text around the highlight at `[start, end)`:
 * the paragraph(s) it sits in, then at most a few sentences either side of it,
 * so a long context (a whole email or article) doesn't bury the highlight.
 */
function excerptAround(context: string, start: number, end: number): {
  before: string;
  after: string;
  trimmedStart: boolean;
  trimmedEnd: boolean;
} {
  // Paragraph bounds: the blank lines nearest the highlight on either side.
  let from = 0;
  let to = context.length;
  for (const m of context.matchAll(/\n[ \t]*\n/g)) {
    const mEnd = m.index + m[0].length;
    if (mEnd <= start) from = mEnd;
    else if (m.index >= end) {
      to = m.index;
      break;
    }
  }

  // Character caps, broken at a sentence end if there is one, else a space.
  if (start - from > CONTEXT_BEFORE_MAX) {
    const window = context.slice(start - CONTEXT_BEFORE_MAX, start);
    const sentence = window.search(/[.!?]["')\]]?\s+\S/);
    const offset = sentence !== -1
      ? window.slice(sentence).search(/\s\S/) + 1 + sentence
      : window.search(/\s\S/) + 1;
    from = start - CONTEXT_BEFORE_MAX + (offset > 0 ? offset : 0);
  }
  if (to - end > CONTEXT_AFTER_MAX) {
    const window = context.slice(end, end + CONTEXT_AFTER_MAX);
    const sentenceEnds = [...window.matchAll(/[.!?]["')\]]?(?=\s)/g)];
    const lastSentence = sentenceEnds.at(-1);
    if (lastSentence) {
      to = end + lastSentence.index + lastSentence[0].length;
    } else {
      const space = window.search(/\s\S*$/);
      to = end + (space > 0 ? space : CONTEXT_AFTER_MAX);
    }
  }

  const before = context.slice(from, start);
  const after = context.slice(end, to);
  return {
    before: from > 0 ? before.trimStart() : before,
    after: to < context.length ? after.trimEnd() : after,
    trimmedStart: from > 0,
    trimmedEnd: to < context.length,
  };
}

/** Compact source indicator used when embeds are suppressed. */
function SourceChipCompact({
  source,
}: {
  source:
    | { kind: 'addr'; addr: { kind: number; pubkey: string; identifier: string } }
    | { kind: 'event'; id: string }
    | { kind: 'url'; url: string }
    | { kind: 'text'; text: string };
}) {
  if (source.kind === 'text') {
    return (
      <span dir="auto" className="inline-flex items-center gap-1 text-[11px] text-muted-foreground break-all">
        <Quote className="size-3 shrink-0" />
        {source.text}
      </span>
    );
  }

  if (source.kind === 'url') {
    const host = hostnameOf(source.url) ?? source.url;
    return (
      <a
        href={source.url}
        target="_blank"
        rel="noopener noreferrer nofollow ugc"
        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:underline"
        onClick={(e) => e.stopPropagation()}
      >
        <ExternalLink className="size-3" />
        {host}
      </a>
    );
  }

  const to = source.kind === 'addr'
    ? `/${nip19.naddrEncode(source.addr)}`
    : `/${nip19.neventEncode({ id: source.id })}`;

  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:underline"
      onClick={(e) => e.stopPropagation()}
    >
      <Quote className="size-3" />
      <FormattedMessage id="highlight.highlightedFromNostr" defaultMessage="Highlighted from Nostr" />
    </Link>
  );
}
