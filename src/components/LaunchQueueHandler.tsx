import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * Routes launches of the installed web app into the window that's already
 * open.
 *
 * The web manifest's `launch_handler` asks for `focus-existing`, so when the
 * installed app is launched while a Ditto window is open (a protocol handler
 * link, a link from another desktop app), the browser focuses that window
 * instead of opening a new one and hands the target URL to
 * `window.launchQueue`. This navigates there in place.
 *
 * Only same-origin targets are followed, with the same `//` guard as
 * universal links in `DeepLinkHandler`. A target of `/` is the manifest's
 * `start_url`, i.e. a plain launch from the app icon: that only focuses the
 * window, so the user stays where they were.
 *
 * A no-op where the Launch Handler API isn't available (non-Chromium
 * browsers, Capacitor). Must be rendered inside a `<BrowserRouter>`.
 */
export function LaunchQueueHandler() {
  const navigate = useNavigate();
  const location = useLocation();

  // The consumer is registered once; read the current route through a ref.
  const currentPath = useRef('');
  currentPath.current = location.pathname + location.search + location.hash;

  useEffect(() => {
    window.launchQueue?.setConsumer((params) => {
      if (!params.targetURL) return;

      let url: URL;
      try {
        url = new URL(params.targetURL);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.pathname.startsWith('//')) return;

      const path = url.pathname + url.search + url.hash;
      // The launch that opened this window reports the URL it loaded.
      if (path === '/' || path === currentPath.current) return;
      navigate(path);
    });
  }, [navigate]);

  return null;
}
