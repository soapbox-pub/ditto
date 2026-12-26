import { useEffect, useRef, useState } from 'react';
import { FormattedMessage } from 'react-intl';

import { cn } from '@/lib/utils';

interface ClampedTextProps {
  text: string;
  /** Tailwind `line-clamp-*` class applied while collapsed. */
  clampClassName: string;
  /** Show the whole text with no toggle (detail view). */
  expanded?: boolean;
}

/** Plain body text cut to a few lines, with a "Read more" toggle when it doesn't fit. */
export function ClampedText({ text, clampClassName, expanded: alwaysExpanded = false }: ClampedTextProps) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [open, setOpen] = useState(false);
  const clamped = !alwaysExpanded && !open;

  // Only measurable while clamped; once opened, the last answer stands so
  // "Show less" stays put.
  useEffect(() => {
    const el = ref.current;
    if (!el || !clamped) return;
    const observer = new ResizeObserver(() => setOverflows(el.scrollHeight > el.clientHeight + 1));
    observer.observe(el);
    return () => observer.disconnect();
  }, [clamped, text]);

  return (
    <>
      <p
        ref={ref}
        dir="auto"
        className={cn(
          'text-[15px] leading-relaxed text-foreground/90 whitespace-pre-wrap break-words',
          clamped && clampClassName,
        )}
      >
        {text}
      </p>
      {!alwaysExpanded && overflows && (
        <button
          type="button"
          aria-expanded={open}
          className="mt-1 rounded text-sm text-primary can-hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={(e) => {
            e.stopPropagation();
            setOpen((v) => !v);
          }}
        >
          {open
            ? <FormattedMessage id="noteCard.showLess" defaultMessage="Show less" />
            : <FormattedMessage id="noteCard.readMore" defaultMessage="Read more" />}
        </button>
      )}
    </>
  );
}
