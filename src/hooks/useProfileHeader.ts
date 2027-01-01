import { useCallback, useContext, useEffect, useRef, useState } from 'react';

import { PageUnderlayContext } from '@/contexts/PageUnderlayContext';
import { prefersReducedMotion } from '@/lib/motion';

/** Scroll distance (px) over which the profile header settles into its scrolled state. */
const SCROLL_RANGE_PX = 120;

/** Whether CSS can drive the scroll-linked header itself (see index.css). */
const SCROLL_TIMELINES = typeof CSS !== 'undefined' && CSS.supports?.('animation-timeline: scroll()') === true;

/** How long the banner takes to spring back after a pull (the `.ptr-follow` transition). */
const PULL_SPRING_BACK_MS = 450;

/** What scrolling somebody's page, and pulling it down to refresh it, do to its header (see `ProfileHeader.tsx`). */
export function useProfileHeader(refresh: () => Promise<unknown>) {
  const inUnderlay = useContext(PageUnderlayContext);

  // A pull to refresh lands on the feed: once the refresh is in (and the
  // banner has sprung back), the page glides down to the tabs. Unless the
  // user has scrolled off in the meantime.
  const tabsRef = useRef<HTMLDivElement>(null);
  const onPull = useCallback(async () => {
    await Promise.all([
      refresh(),
      new Promise((resolve) => setTimeout(resolve, PULL_SPRING_BACK_MS)),
    ]);
    const anchor = tabsRef.current;
    if (!anchor || window.scrollY > 0) return;
    // Scrolling down slides the top bar away, so the tabs stick just under the
    // device's safe area (the top bar's top padding), not under the bar.
    const topBar = document.querySelector('.push-transition-top-bar');
    const safeAreaTop = topBar ? parseFloat(getComputedStyle(topBar).paddingTop) || 0 : 0;
    const top = window.scrollY + anchor.getBoundingClientRect().top - safeAreaTop;
    window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [refresh]);

  // Scroll-linked header: the banner drifts and blurs and the avatar shrinks
  // as the page scrolls. Browsers with scroll-driven animations do it in CSS
  // (`.profile-scroll-linked`); elsewhere CSS reads --profile-scroll, 0–1
  // (see index.css), written per frame without re-rendering the page.
  const pageRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (inUnderlay || SCROLL_TIMELINES) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const progress = Math.min(Math.max(window.scrollY / SCROLL_RANGE_PX, 0), 1);
      // On the two elements that read it, not the page: a custom property
      // changed on <main> restyles everything under it, every frame.
      pageRef.current?.querySelectorAll<HTMLElement>('.profile-banner-scroll, .profile-avatar-shrink')
        .forEach((el) => el.style.setProperty('--profile-scroll', progress.toFixed(3)));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [inUnderlay]);

  // Once the name scrolls up under the top bar, the top bar shows it instead.
  const [nameEl, setNameEl] = useState<HTMLElement | null>(null);
  const [isNameAway, setNameAway] = useState(false);
  useEffect(() => {
    if (!nameEl || typeof IntersectionObserver === 'undefined') return;
    // Measured, not assumed: the bar's height includes the device's safe area.
    const topBar = document.querySelector('.push-transition-top-bar');
    const clearance = Math.round(topBar?.getBoundingClientRect().bottom ?? 0);
    const observer = new IntersectionObserver(
      ([entry]) => setNameAway(!entry.isIntersecting && entry.boundingClientRect.top < clearance),
      { rootMargin: `${-clearance}px 0px 0px 0px` },
    );
    observer.observe(nameEl);
    return () => {
      observer.disconnect();
      setNameAway(false);
    };
  }, [nameEl]);

  return {
    /** For the page's `<main>`, along with the class. */
    pageRef,
    pageClass: inUnderlay ? undefined : 'profile-scroll-linked',
    /** For its `<PullToRefresh indicator="none">`. */
    onPull,
    /** For an empty element right above the tabs. */
    tabsRef,
    nameRef: setNameEl,
    /** Whether the top bar has to show the name. */
    isNameAway,
  };
}
