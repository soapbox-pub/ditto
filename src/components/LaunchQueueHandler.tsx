import { useEffect } from 'react';
import { useIntl } from 'react-intl';
import { useNavigate } from 'react-router-dom';

import { toast } from '@/hooks/useToast';
import { SHARE_ACTION } from '@/lib/webShareInbox';

/**
 * The origin the manifest's `scope_extensions` adds to the app. An install
 * from anywhere else (the Ditto nsite) is handed its links too, and serves the
 * same routes. Keep in sync with `public/manifest.webmanifest`.
 */
const EXTENDED_SCOPE_ORIGIN = 'https://ditto.pub';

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
 * Only targets in the app's own scope are followed, with the same `//` guard
 * as universal links in `DeepLinkHandler`. A target of `/` is the manifest's
 * `start_url`, i.e. a plain launch from the app icon: that only focuses the
 * window, so the user stays where they were.
 *
 * A no-op where the Launch Handler API isn't available (non-Chromium
 * browsers, Capacitor). Must be rendered inside a router.
 */
export function LaunchQueueHandler() {
  const navigate = useNavigate();
  const intl = useIntl();

  useEffect(() => {
    window.launchQueue?.setConsumer(({ targetURL }) => {
      if (!targetURL) return;

      let url: URL;
      try {
        url = new URL(targetURL);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin && url.origin !== EXTENDED_SCOPE_ORIGIN) return;
      if (url.pathname.startsWith('//')) return;

      const { pathname, search, hash } = window.location;

      // A share's target is the bare `share_target` action; what was shared is
      // in the POST, never in the launch. If the share opened this window, the
      // service worker has already redirected it to `/share?…` with the
      // content, which navigating here would throw away. If the window was
      // already open, the browser drops the POST, so say so rather than open
      // an empty composer.
      if (url.pathname === SHARE_ACTION) {
        if (pathname !== SHARE_ACTION) {
          toast({
            title: intl.formatMessage({
              id: 'launchQueue.shareLostTitle',
              defaultMessage: "That share didn't make it",
            }),
            description: intl.formatMessage({
              id: 'launchQueue.shareLostDescription',
              defaultMessage: "Your browser can't share into a window that's already open. Close Ditto and share it again.",
            }),
            variant: 'destructive',
          });
        }
        return;
      }

      const path = url.pathname + url.search + url.hash;
      // The launch that opened this window reports the URL it loaded.
      if (path === '/' || path === pathname + search + hash) return;
      navigate(path);
    });
  }, [navigate, intl]);

  return null;
}
