/**
 * App-wide background sync for the Monero wallet.
 *
 * Mounted once, near the root, by `<MoneroBackgroundSync />`. When the logged-in
 * account has a Monero wallet this opens its session, syncs it to the chain
 * tip, and leaves wallet2 polling — on every page, not just `/wallet`. What
 * that buys is the IndexedDB cache staying close to the tip, so opening the
 * wallet page is fast instead of starting a scan from wherever the last visit
 * left off.
 *
 * It publishes **nothing**. Pushing the balance snapshot to relays from here
 * meant a public, timestamped event every time money moved; that now happens
 * only from the wallet page and only on an interval. See
 * `shouldPublishSnapshot` in `src/lib/monero/record.ts`.
 *
 * ## Only in a Web Worker
 *
 * This runs **only where `Worker` exists**, because wallet2's emscripten build
 * has pthreads disabled and a scan is measured in minutes. In a worker that
 * cost is invisible; on the main thread it would freeze the entire app —
 * scrolling, typing, everything — for a user who came to read their feed and
 * never mentioned Monero. Where workers are unavailable, syncing stays where
 * it is today: the wallet page, mounted by `useMoneroWallet`, behind a progress
 * bar that explains the wait. See `supportsWebWorkers()`.
 *
 * ## What it costs
 *
 * `monero-ts` is ~6.6 MB (module plus worker) and this fetches it on any page
 * for anyone with a wallet, which is a real departure from the lazy loading in
 * `src/lib/monero/client.ts`. That is inherent in syncing off the wallet page.
 * It is deferred past first paint (see `STARTUP_DELAY_MS`) so it competes with
 * the initial render as little as possible, and users with no Monero wallet are
 * unaffected — nothing is fetched for them.
 */
import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { moneroRecordQueryKeys, useMoneroRecord } from '@/hooks/useMoneroRecord';
import { isBackgroundQuiet, onBackgroundQuiet } from '@/lib/backgroundQuiet';
import { shutdownMonero, supportsWebWorkers } from '@/lib/monero/client';
import { hasWalletCache } from '@/lib/monero/cache';
import { pickReachableNode } from '@/lib/monero/nodes';
import {
  closeSession,
  discardWallet,
  getSession,
  persistCache,
  startBackgroundSync,
  stopBackgroundSync,
  syncWallet,
  watchBalances,
  type MoneroSession,
} from '@/lib/monero/wallet';

/** How often wallet2 polls the node for new blocks. Matches the wallet page. */
const SYNC_PERIOD_MS = 30_000;

/**
 * How often the cache is flushed, regardless of events.
 *
 * `watchBalances` covers anything that moves a balance. This catches what it
 * doesn't — a pending transaction confirming, an output unlocking — and makes
 * sure the IndexedDB cache is written even in a tab that stays open for hours,
 * so a reload doesn't rescan.
 */
const CHECKPOINT_MS = 5 * 60 * 1000;

/**
 * How long to wait after the wallet record resolves before opening.
 *
 * Long enough to stay out of the way of first paint and the app's own startup
 * queries, short enough that a payment arriving while the user reads their feed
 * still shows up on this visit.
 */
const STARTUP_DELAY_MS = 5_000;

/**
 * Keep the Monero wallet synced on every page, in a Web Worker.
 *
 * Returns nothing: the wallet page reads state through `useMoneroWallet`, which
 * shares the same underlying session (memoized per pubkey in
 * `src/lib/monero/wallet.ts`), so there is nothing for a caller to consume.
 */
export function useMoneroBackgroundSync(): void {
  const { user } = useCurrentUser();
  const { config } = useAppContext();
  const queryClient = useQueryClient();
  const { record, isDeleted } = useMoneroRecord();

  const pubkey = user?.pubkey ?? '';
  const hasWallet = !!record;

  /**
   * Drop the previous account's wallet material when the account changes.
   *
   * Both record queries are `gcTime: Infinity` and the decrypted one holds the
   * **seed**, so nothing evicts them on its own: after a switch or a logout,
   * A's seed would otherwise stay in memory for the rest of the page's life —
   * reachable by an XSS with no signer prompt, which is precisely the exposure
   * an extension or bunker login is supposed to avoid. Tearing down
   * `monero-ts` as well releases the worker pool and its wasm heap, so a later
   * login doesn't inherit the previous account's worker state.
   *
   * This lives here rather than in `useMoneroWallet` because this hook is
   * mounted once for the whole app: the wallet page may never have rendered.
   */
  const seenPubkey = useRef(pubkey);
  useEffect(() => {
    const previous = seenPubkey.current;
    if (previous === pubkey) return;
    seenPubkey.current = pubkey;

    if (!previous) return;

    for (const key of moneroRecordQueryKeys(previous)) {
      queryClient.removeQueries({ queryKey: key });
    }

    // Close before shutting down, so the cache is flushed while the worker
    // pool still exists. `closeSession` is a no-op for an unknown pubkey, and
    // its own teardown already runs from the effect below.
    void (async () => {
      await closeSession(previous);
      await shutdownMonero();
    })();
  }, [pubkey, queryClient]);

  // The wallet was deleted, possibly from another tab or device: drop what this
  // one still holds, so it can't be mistaken for a wallet that exists.
  useEffect(() => {
    if (pubkey && isDeleted) void discardWallet(pubkey);
  }, [pubkey, isDeleted]);

  // Read through refs inside the loop rather than depending on them. The record
  // object is replaced on every refetch, and depending on it would tear the
  // session down and reopen it in a loop — restarting a scan each time.
  const recordRef = useRef(record);
  recordRef.current = record;
  const nodeUrlsRef = useRef(config.moneroNodes);
  nodeUrlsRef.current = config.moneroNodes;

  useEffect(() => {
    if (!pubkey || !hasWallet) return;

    // Without a worker, syncing is confined to the wallet page.
    if (!supportsWebWorkers()) return;

    let cancelled = false;
    let session: MoneroSession | null = null;
    let detachListener: (() => Promise<void>) | null = null;
    let checkpoint: ReturnType<typeof setInterval> | undefined;
    /** The catch-up in progress, aborted when the app goes quiet (see catchUp). */
    let catchingUp: AbortController | null = null;
    // The first catch-up reached the tip; from then on wallet2 polls, and
    // `polling` tracks whether it still is (see applyQuiet).
    let ready = false;
    let polling = false;
    /** The quiet stop or start in progress, if any (see applyQuiet). */
    let transition: Promise<void> = Promise.resolve();

    /**
     * Flush wallet2's cache to IndexedDB.
     *
     * Deliberately does **not** publish a snapshot to relays. It used to, on
     * every balance change, which meant this hook announced the timing of
     * every payment the account made or received in a public event — on a
     * privacy coin, and from every page of the app. Publishing now happens
     * only from the wallet page, throttled; see `shouldPublishSnapshot`.
     *
     * The cache is the part that matters here anyway: it is what keeps the
     * next open from rescanning, and it never leaves the device.
     */
    const checkpointCache = async () => {
      if (!session || cancelled || !polling) return;
      try {
        await persistCache(session);
      } catch (error) {
        console.warn('Monero background checkpoint failed:', error);
      }
    };

    const start = async () => {
      const current = recordRef.current;
      if (!current || cancelled) return;

      // A passphrase-protected wallet can only be rebuilt from its seed with
      // the passphrase, which is deliberately not stored. With no local cache
      // to open instead, opening here would derive a *different* wallet and
      // cache it. `getSession` now refuses that outright, but there's no point
      // provoking the error on every page load: the prompt belongs on the
      // wallet page, so leave it to do the work.
      if (current.hasPassphrase && !(await hasWalletCache(pubkey))) return;
      if (cancelled) return;

      try {
        const nodeUrl = await pickReachableNode(nodeUrlsRef.current);
        if (cancelled) return;

        session = await getSession(pubkey, current, nodeUrl);
        if (cancelled) {
          // Logged out mid-open. Unlike the wallet page — which leaves the
          // session cached for a remount — this cleanup means the account
          // changed, so the session has to go.
          await closeSession(pubkey);
          return;
        }

        detachListener = await watchBalances(session, () => {
          void checkpointCache();
        });
      } catch (error) {
        // Nothing is rendering this. A background sync that can't reach a node
        // is not worth interrupting the user over — the wallet page surfaces
        // the same failure with a Retry button when they go looking.
        console.warn('Monero background sync failed:', error);
        return;
      }

      if (!isBackgroundQuiet()) void catchUp();
    };

    /**
     * The first catch-up. Progress isn't reported anywhere — no UI is watching
     * — but this is what writes the cache after a cold start, so opening the
     * wallet page doesn't start a scan from wherever the last visit left off.
     *
     * Going quiet aborts it. A scan far behind the tip runs for many minutes,
     * downloading every block since the last one cached, and in a process the
     * notification service keeps alive it went on all night; `syncWallet`
     * saves how far it got, and coming back resumes from there.
     */
    const catchUp = async () => {
      if (!session || cancelled || ready || catchingUp) return;
      const controller = new AbortController();
      catchingUp = controller;
      try {
        await syncWallet(session, { signal: controller.signal });
        if (cancelled) return;
        ready = true;
        checkpoint = setInterval(() => void checkpointCache(), CHECKPOINT_MS);
        // Start polling, unless the app went quiet just as the scan finished.
        applyQuiet();
      } catch (error) {
        if (!controller.signal.aborted) console.warn('Monero background sync failed:', error);
      } finally {
        catchingUp = null;
        // Came back while the aborted scan was still winding down.
        if (controller.signal.aborted && !cancelled && !isBackgroundQuiet()) void catchUp();
      }
    };

    /**
     * Backgrounded (see `@/lib/backgroundQuiet`), wallet2 stops polling the
     * node — a hidden tab, or an Android process a persistent-notifications
     * foreground service keeps alive, otherwise polled every 30s all night — and
     * picks up from its last height on resume. Stops and starts run one at a
     * time, each against the quiet state when its turn comes, so a quick
     * flip back can't start polling while the stop is still in flight. Before
     * the first catch-up has finished, quiet aborts it and resuming restarts it.
     */
    const applyQuiet = () => {
      if (!session || cancelled) return;
      if (!ready) {
        if (isBackgroundQuiet()) catchingUp?.abort();
        else void catchUp();
        return;
      }
      const current = session;
      transition = transition.then(async () => {
        if (cancelled) return;
        const quiet = isBackgroundQuiet();
        if (quiet && polling) {
          polling = false;
          await stopBackgroundSync(current);
          // Flush on the way down: a backgrounded app may be killed before
          // the next checkpoint, and the cache is what spares a rescan.
          await persistCache(current);
        } else if (!quiet && !polling) {
          polling = true;
          try {
            await startBackgroundSync(current, SYNC_PERIOD_MS);
          } catch (error) {
            polling = false;
            console.warn('Monero background sync failed to resume:', error);
          }
        }
      }).catch(() => {});
    };
    const unsubscribeQuiet = onBackgroundQuiet(applyQuiet);

    const startupTimer = setTimeout(() => void start(), STARTUP_DELAY_MS);

    return () => {
      cancelled = true;
      catchingUp?.abort();
      unsubscribeQuiet();
      clearTimeout(startupTimer);
      clearInterval(checkpoint);

      // This cleanup only runs when the account changed or the wallet was
      // deleted, so the session belongs to nobody now and closing it is right.
      // `closeSession` flushes the cache on the way out.
      void (async () => {
        await detachListener?.().catch(() => {});
        if (!session) return;
        await transition;
        await stopBackgroundSync(session);
        await closeSession(pubkey);
      })();
    };
  }, [pubkey, hasWallet]);
}
