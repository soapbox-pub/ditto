import { useEffect, useRef } from 'react';

import { useArrivedByScrollRestore } from '@/hooks/useIsScrollRestore';
import { holdChromeUntilUserScroll } from '@/hooks/useScrollDirection';

/** How far down the screen (0–1) a reply's focused post sits at most, with its thread above. */
const THREAD_FOCUS_RATIO = 0.4;

/**
 * Keeps the post that a page is about where it is while what it answers loads
 * above it. `parent` names what it answers, if anything.
 */
export function useThreadFocus<T extends HTMLElement>(parent: string | undefined) {
  const focusedPostRef = useRef<T>(null);
  const ancestorRef = useRef<HTMLDivElement>(null);
  // Not on a return, which puts the page back where it was left
  // (ScrollToTop), nor in the copy of the previous page under a pushed one
  // (BackSwipe): the pin scrolls the window, which there is another page's.
  const isReturn = useArrivedByScrollRestore();
  useEffect(() => {
    if (!parent || !focusedPostRef.current || isReturn) return;

    const post = focusedPostRef.current;
    // The thread above stays in view, up to THREAD_FOCUS_RATIO of the screen,
    // so a short parent isn't scrolled away. The bars keep showing: the app
    // moved the page, not the reader.
    holdChromeUntilUserScroll();

    // Brief highlight pulse so the user can locate the focused post
    post.style.transition = "background-color 0.3s ease";
    post.style.backgroundColor = "hsl(var(--primary) / 0.06)";
    const pulseTimer = setTimeout(() => {
      post.style.backgroundColor = "";
      // Clean up inline styles after transition completes
      setTimeout(() => {
        post.style.transition = "";
      }, 300);
    }, 1500);

    const ancestor = ancestorRef.current;
    if (!ancestor) return () => clearTimeout(pulseTimer);

    // Anchor the post ourselves: native anchoring misses replaced nodes and
    // scrollY 0, WKWebView has none, and both at once would double-correct.
    const root = document.documentElement;
    const prevOverflowAnchor = root.style.overflowAnchor;
    root.style.overflowAnchor = "none";
    // Hold the post at its place, or higher while the thread above is shorter
    // than that, measuring where it actually is rather than tallying the
    // ancestors' resizes: an ancestor that renders long and then collapses can
    // push the scroll past the end of the page, which the browser clamps, and
    // a tally never recovers from the clamp. `min-h-thread-focus` keeps the
    // page tall enough for the post to reach its place. Until the reader
    // scrolls themselves.
    const place = window.innerHeight * THREAD_FOCUS_RATIO;
    let pinned = true;
    const hold = () => {
      if (!pinned) return;
      const top = post.getBoundingClientRect().top;
      const drift = top - Math.min(place, top + window.scrollY);
      if (Math.abs(drift) >= 1) window.scrollBy(0, drift);
    };
    hold();
    const observer = new ResizeObserver(hold);
    observer.observe(ancestor);
    observer.observe(document.body);
    const INPUT_EVENTS = ["wheel", "touchstart", "keydown"] as const;
    const forgive = () => { pinned = false; };
    for (const type of INPUT_EVENTS) window.addEventListener(type, forgive, { capture: true, passive: true });
    return () => {
      observer.disconnect();
      for (const type of INPUT_EVENTS) window.removeEventListener(type, forgive, true);
      root.style.overflowAnchor = prevOverflowAnchor;
      clearTimeout(pulseTimer);
    };
  }, [parent, isReturn]);
  return { focusedPostRef, ancestorRef };
}
