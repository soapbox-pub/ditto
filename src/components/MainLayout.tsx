import { Suspense, useContext, useState, useMemo, useCallback, useRef, useEffect, lazy } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { LeftSidebar } from '@/components/LeftSidebar';
import { MobileTopBar } from '@/components/MobileTopBar';
import { MobileDrawer } from '@/components/MobileDrawer';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { FloatingComposeButton } from '@/components/FloatingComposeButton';
import { CursorFireEffect } from '@/components/CursorFireEffect';
import { BackSwipe } from '@/components/BackSwipe';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { CenterColumnContext, ComposeContext, DrawerContext, LayoutStore, LayoutStoreContext, NavHiddenContext, useLayoutSnapshot } from '@/contexts/LayoutContext';
import { NsitePlayerContext, type NsitePlayerState } from '@/contexts/NsitePlayerContext';
import { PageUnderlayContext } from '@/contexts/PageUnderlayContext';
import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useScrollDirection } from '@/hooks/useScrollDirection';
import { cn } from '@/lib/utils';

const WidgetSidebar = lazy(() => import('@/components/WidgetSidebar').then((m) => ({ default: m.WidgetSidebar })));
// Lazy-load the compose modal (pulls in emoji-mart ~620K) — only mounted while open.
const ReplyComposeModal = lazy(() => import('@/components/ReplyComposeModal').then((m) => ({ default: m.ReplyComposeModal })));

/** Neutral fallback shown in the content area while a lazy page chunk is loading. */
function PageSkeleton() {
  return (
    /* Main column placeholder — mirrors the Outlet wrapper's border + bg classes.
       No right-sidebar placeholder: the sidebar lives outside this Suspense
       boundary and stays mounted while page chunks load. */
    <main className="flex-1 min-w-0 min-h-screen sidebar:border-l sidebar:border-r border-border-subtle bg-surface sidebar:max-w-[600px] flex items-center justify-center">
      <div className="relative w-10 h-10">
        <div className="absolute inset-0 rounded-full border-[2.5px] border-primary/20" />
        <div className="absolute inset-0 rounded-full border-[2.5px] border-transparent border-t-primary animate-spin" />
      </div>
    </main>
  );
}

/** Inner component that reads layout options from the context store. */
function MainLayoutInner() {
  const { rightSidebar, showFAB = false, fabKind = 1, fabHref, onFabClick, fabIcon, wrapperClassName, noOverscroll, noMaxWidth, scrollContainer, hasSubHeader, hideTopBar, hideBottomNav, topBarPubkey, topBarTitleVisible } = useLayoutSnapshot();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const [composeOpen, setComposeOpen] = useState(false);
  const openCompose = useCallback(() => setComposeOpen(true), []);
  const centerColumnRef = useRef<HTMLDivElement>(null);
  const [centerColumnEl, setCenterColumnEl] = useState<HTMLElement | null>(null);
  const { config } = useAppContext();
  const { user } = useCurrentUser();
  const { hidden: navHidden } = useScrollDirection(scrollContainer);
  const location = useLocation();
  // Right sidebars (WidgetSidebar and the ones pages provide) hide themselves
  // with CSS below Tailwind's `lg` breakpoint (1024px). Skip *mounting* them
  // entirely there so phones don't pay for their lazy chunks, relay queries,
  // and render work.
  const showRightSidebar = useMediaQuery('(min-width: 1024px)');
  // The hidden copy of the previous page under a pushed one (see BackSwipe):
  // just the page column, without the chrome the real layout already shows.
  const inUnderlay = useContext(PageUnderlayContext);

  // Global "n" hotkey opens the compose modal from anywhere. Ignored while the
  // user is typing in an input/textarea/contenteditable, or when a modifier is
  // held (so it doesn't hijack browser/OS shortcuts). Requires a logged-in user
  // since the composer can't publish otherwise.
  useEffect(() => {
    if (!user || inUnderlay) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'n' && e.key !== 'N') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.isContentEditable ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT'
      ) {
        return;
      }
      e.preventDefault();
      setComposeOpen(true);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [user, inUnderlay]);

  if (inUnderlay) {
    return (
      <div
        className={cn("page-frame flex justify-center mx-auto max-w-[1200px]", wrapperClassName)}
        // The top bar this page would have, for a swipe back to draw the bar towards.
        data-underlay-top-bar={hideTopBar ? 'none' : hasSubHeader ? 'flat' : 'arc'}
      >
        {/* Without the top bar in flow above it, the column keeps the bar's
            padding but not the margin that pulls it up behind the bar. */}
        <div
          className={cn("relative z-0 flex-1 min-w-0 bg-surface", !hideTopBar && "-mt-mobile-bar")}
          style={hideTopBar ? undefined : { marginTop: 0 }}
        >
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        </div>
      </div>
    );
  }

  return (
    <CenterColumnContext.Provider value={centerColumnEl}>
    <ComposeContext.Provider value={openCompose}>
    <DrawerContext.Provider value={openDrawer}>
    <NavHiddenContext.Provider value={navHidden}>
      {/* Magic Mouse fire particle overlay */}
      {config.magicMouse && <CursorFireEffect />}

      {/* Mobile top bar - only on small screens, hidden when page requests immersive mode */}
      {!hideTopBar && <MobileTopBar onAvatarClick={() => setDrawerOpen(true)} hasSubHeader={hasSubHeader} titlePubkey={topBarPubkey} titleVisible={topBarTitleVisible} />}

      {/* Status-bar backdrop: fades in as the top bar scrolls away so the page
          never runs under the clock and battery (see .chrome-follow-scrim). */}
      {!hideTopBar && (
        <div
          aria-hidden
          className="fixed top-0 inset-x-0 z-20 bg-background pointer-events-none sidebar:hidden chrome-follow-scrim"
          style={{ height: 'var(--safe-area-inset-top, env(safe-area-inset-top, 0px))' }}
        />
      )}

      {/* Mobile drawer */}
      <MobileDrawer open={drawerOpen} onOpenChange={setDrawerOpen} />

      {/* Main layout - three column on desktop */}
      <div className={cn("page-frame flex justify-center mx-auto max-w-[1200px]", wrapperClassName)}>
        {/* Desktop left sidebar - hidden below sidebar breakpoint */}
        <LeftSidebar />

        {/* Main content: inside Suspense so both sidebars persist while lazy pages load */}
        <Suspense fallback={<PageSkeleton />}>
          {/* -mt-mobile-bar pulls content up behind the mobile top bar so the
              transparent SVG header arc and page content overlap seamlessly.
              The corresponding padding-top (set in CSS) prevents content from
              being hidden. This depends on MobileTopBar having a transparent /
              semi-transparent background — a solid top bar would obscure the
              content underneath. Only active below the sidebar breakpoint. */}
          <div
            ref={(el) => { centerColumnRef.current = el; setCenterColumnEl(el); }}
            data-push-source
            className={cn("relative z-0 flex-1 min-w-0 sidebar:border-l sidebar:border-r border-border-subtle bg-surface", !hideTopBar && "-mt-mobile-bar", !noMaxWidth && "sidebar:max-w-[600px]", !noOverscroll && "pb-overscroll")}
          >
            <ErrorBoundary
              resetKeys={[location.pathname]}
            >
              <Outlet />
            </ErrorBoundary>

            {/* Desktop FAB — sticky within the feed column so it stays
                anchored to the bottom-right of the content area, not the
                viewport. Hidden below the sidebar breakpoint where the
                mobile fixed FAB takes over. */}
            {showFAB && (
              <div className="hidden sidebar:block sticky bottom-6 z-30 pointer-events-none">
                <div className="flex justify-end pr-4">
                  <div className="pointer-events-auto">
                    <FloatingComposeButton kind={fabKind} href={fabHref} onFabClick={onFabClick} icon={fabIcon} />
                  </div>
                </div>
              </div>
            )}
          </div>
        </Suspense>

        {/* Right sidebar — page-provided sidebar, or the widget sidebar.
            Kept OUTSIDE the page Suspense so it persists (like LeftSidebar)
            while lazy page chunks load, instead of blanking out between
            navigations. Only mounted at `lg`+ — below that it would be
            CSS-hidden anyway, so phones skip its chunks and queries. That
            includes a page's own sidebar: the profile's media grid and the
            live stream's chat used to mount invisibly on phones. */}
        <Suspense fallback={<div className="w-1/4 max-w-[300px] shrink-0 hidden lg:block" />}>
          {showRightSidebar && (rightSidebar ?? <WidgetSidebar />)}
        </Suspense>
      </div>

      {/* Swipe right on a pushed page to go back, with the previous page underneath.
          Its tab bar shows where it rests: a swipe brings the bars back. */}
      <NavHiddenContext.Provider value={false}>
        <BackSwipe column={centerColumnEl} />
      </NavHiddenContext.Provider>

      {/* Mobile bottom nav - only on small screens, slides out on scroll */}
      {!hideBottomNav && <MobileBottomNav />}

      {/* Mobile FAB — fixed to viewport, hidden on desktop where the
          in-column sticky FAB (above) takes over. Mirrors bottom nav
          hide/show transition on scroll. */}
      {showFAB && (
        <div
          className="fixed bottom-fab right-6 z-30 pointer-events-none chrome-follow sidebar:hidden"
          style={{ transform: `translateY(calc(var(--chrome-hide, 0) * (var(--bottom-nav-height) + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))))` }}
        >
          <div className="pointer-events-auto">
            <FloatingComposeButton kind={fabKind} href={fabHref} onFabClick={onFabClick} icon={fabIcon} />
          </div>
        </div>
      )}

      {/* Global compose modal — opened via the `n` hotkey or useOpenCompose().
          Lazy-loaded and only mounted while open (pulls in emoji-mart ~620K). */}
      {composeOpen && (
        <Suspense fallback={null}>
          <ReplyComposeModal open={composeOpen} onOpenChange={setComposeOpen} />
        </Suspense>
      )}
    </NavHiddenContext.Provider>
    </DrawerContext.Provider>
    </ComposeContext.Provider>
    </CenterColumnContext.Provider>
  );
}

/**
 * Persistent layout shell rendered once by the router.
 * Provides a LayoutStore so child pages can configure layout options
 * (e.g. showFAB, custom right sidebar) via the `useLayoutOptions` hook.
 */
export function MainLayout() {
  const store = useMemo(() => new LayoutStore(), []);
  const [activeSubdomain, setActiveSubdomain] = useState<string | null>(null);
  const nsitePlayer = useMemo<NsitePlayerState>(
    () => ({ activeSubdomain, setActiveSubdomain }),
    [activeSubdomain],
  );

  return (
    <LayoutStoreContext.Provider value={store}>
      <NsitePlayerContext.Provider value={nsitePlayer}>
        <MainLayoutInner />
      </NsitePlayerContext.Provider>
    </LayoutStoreContext.Provider>
  );
}
