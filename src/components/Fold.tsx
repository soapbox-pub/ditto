import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';

import { EmbedExpandContext } from '@/contexts/EmbedExpandContext';
import { isSlideRender } from '@/lib/pushTransition';
import { cn } from '@/lib/utils';

/** How tall a post may be in a feed, in pixels. Taller ones get folded. */
const POST_MAX_HEIGHT = 400;

/**
 * Characters of a folded post to render. Always taller than
 * {@link POST_MAX_HEIGHT} at feed type sizes, so a post longer than this is
 * folded either way; rendering the rest behind the fold only costs DOM.
 * Spam posts run to 40KB with 1,500+ links each — ~3,200 DOM nodes per card
 * for 550px of visible content, 70k nodes on one hashtag feed.
 */
export const FOLDED_CHARS = 2000;

/** How tall the text of a quote may be, in pixels. */
const QUOTE_MAX_HEIGHT = 260;

interface PostFoldProps {
  /** Its text is longer than {@link FOLDED_CHARS}, so it folds however tall it turns out. */
  isLong: boolean;
  /** It never folds, as when its height comes from its media and not from its text. */
  isWhole?: boolean;
  /** What's in it, which has only the start of a long text until it's open. */
  children: (isOpen: boolean) => ReactNode;
}

/** Folds what's too tall for a feed, in posts of either protocol, with "Read more" below it. */
export function PostFold({ isLong, isWhole = false, children }: PostFoldProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const truncated = !isWhole && (overflows || (isLong && !expanded));

  // Set once a quote inside a post that fit expands: the post keeps fitting
  // instead of clipping the quote the user just opened.
  const embedExpandedRef = useRef(false);
  const onEmbedExpand = useCallback(() => {
    if (!truncatedRef.current) embedExpandedRef.current = true;
  }, []);
  const truncatedRef = useRef(false);
  truncatedRef.current = truncated;

  const measure = useCallback(() => {
    const el = contentRef.current;
    if (el && !embedExpandedRef.current) setOverflows(el.scrollHeight > POST_MAX_HEIGHT);
  }, []);

  // Measure whenever the content's box changes — first layout, expanding a
  // clipped post, width changes, images loading in. ResizeObserver reports
  // after layout, so reading scrollHeight there is free; measuring in the
  // mount effect forced a layout of the whole feed for every card.
  const innerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  // Except on a slide or a return, where the first frame is one the user is
  // watching and the page is laid out before paint anyway (to put the scroll
  // back): there a long post is folded before it is painted, not a frame after.
  useLayoutEffect(() => {
    if (isSlideRender()) measure();
  }, [measure]);

  return (
    <>
      <div
        ref={contentRef}
        style={!expanded && truncated ? { maxHeight: POST_MAX_HEIGHT, overflow: 'hidden' } : undefined}
        className="relative"
      >
        <div ref={innerRef}>
          <EmbedExpandContext.Provider value={onEmbedExpand}>{children(expanded || isWhole)}</EmbedExpandContext.Provider>
        </div>
        {!expanded && truncated && (
          <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-background to-transparent pointer-events-none" />
        )}
      </div>
      {truncated && <FoldButton isOpen={expanded} onClick={() => setExpanded((v) => !v)} className="mt-1 text-sm can-hover:underline" />}
    </>
  );
}

interface QuoteFoldProps {
  /** There's a `<mark>` in it, which has to stay in sight. */
  hasMark?: boolean;
  children: ReactNode;
}

/** Height-capped text of a quote, of either protocol, with a fade and a Read more toggle when it overflows. */
export function QuoteFold({ hasMark = false, children }: QuoteFoldProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const onEmbedExpand = useContext(EmbedExpandContext);
  // When clipped, how far the inner content is shifted up so the highlighted
  // excerpt stays inside the visible window. 0 means "anchored at the top".
  const [highlightOffset, setHighlightOffset] = useState(0);

  const measure = useCallback(() => {
    const el = contentRef.current;
    if (!el) return;
    const doesOverflow = el.scrollHeight > QUOTE_MAX_HEIGHT;
    setOverflows(doesOverflow);

    // For NIP-84 highlights, the marked excerpt may sit far below the top of a
    // long source note. Clipping rigidly from the top would hide the entire
    // point of the embed behind "Read more". Instead, shift the content up so
    // the first `<mark>` lands inside the visible window.
    if (!doesOverflow || !hasMark) {
      setHighlightOffset(0);
      return;
    }

    const mark = el.querySelector('mark');
    if (!mark) {
      setHighlightOffset(0);
      return;
    }

    const contentTop = el.getBoundingClientRect().top;
    const markRect = mark.getBoundingClientRect();
    const markTop = markRect.top - contentTop;
    const markBottom = markRect.bottom - contentTop;

    // If the mark already fits inside the first window, leave it anchored.
    if (markBottom <= QUOTE_MAX_HEIGHT) {
      setHighlightOffset(0);
      return;
    }

    // Center the highlight in the window where possible, clamped so we never
    // scroll past the end of the content (which would reveal empty space).
    const markHeight = markBottom - markTop;
    const desired = markHeight >= QUOTE_MAX_HEIGHT
      ? markTop // taller-than-window highlight: pin its start to the top
      : markTop - (QUOTE_MAX_HEIGHT - markHeight) / 2;
    const maxOffset = el.scrollHeight - QUOTE_MAX_HEIGHT;
    setHighlightOffset(Math.max(0, Math.min(desired, maxOffset)));
  }, [hasMark]);

  // Measure whenever the content's box changes — first layout, width changes,
  // images and custom emoji loading in. ResizeObserver reports after layout,
  // so reading scrollHeight there is free; measuring in the mount effect
  // forced a layout of the whole page for every embed.
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  const clipped = !expanded && overflows;
  // Reset the offset to 0 when the user expands so all content is reachable.
  const offset = clipped ? highlightOffset : 0;

  // Fade the clipped edges with a mask rather than a painted gradient, so the
  // fade matches whatever surface the embed sits on.
  const mask = clipped
    ? `linear-gradient(to bottom, ${offset > 0 ? 'transparent, black 2rem' : 'black'}, black calc(100% - 2.5rem), transparent)`
    : undefined;

  return (
    <div>
      <div
        className="overflow-hidden"
        style={clipped ? { maxHeight: QUOTE_MAX_HEIGHT, maskImage: mask, WebkitMaskImage: mask } : undefined}
      >
        <div style={offset > 0 ? { marginTop: -offset } : undefined}>
          <div ref={contentRef}>{children}</div>
        </div>
      </div>
      {overflows && (
        <FoldButton
          isOpen={expanded}
          onClick={() => {
            if (!expanded) onEmbedExpand?.();
            setExpanded((v) => !v);
          }}
          className="mt-0.5 text-xs font-medium hover:underline"
        />
      )}
    </div>
  );
}

function FoldButton({ isOpen, onClick, className }: { isOpen: boolean; onClick: () => void; className: string }) {
  return (
    <button
      type="button"
      className={cn('text-primary', className)}
      aria-expanded={isOpen}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {isOpen
        ? <FormattedMessage id="noteCard.showLess" defaultMessage="Show less" />
        : <FormattedMessage id="noteCard.readMore" defaultMessage="Read more" />}
    </button>
  );
}
