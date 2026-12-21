/**
 * Owns the push transport for the whole app and keeps it current.
 *
 * - Selects and brings up a `PushAdapter` on mount, restoring prior state.
 * - Re-applies the subscriptions whenever what they're built from changes:
 *   the user, their notification preferences, read relays, or follow set.
 * - Keeps the user's mute list current wherever notifications are rendered
 *   (the service worker, the native apps), so they hide what the in-app
 *   notification list hides.
 * - Native apps follow the synced `notificationsEnabled` setting (on unless
 *   switched off); elsewhere push is a per-device choice made in settings.
 * - Pings transports whose registration expires, on launch and on return.
 * - Closes web push notifications at or before the synced read cursor.
 * - Turns web push off when the account it was set up for logs out, so a
 *   shared device stops showing that account's notifications and drops the
 *   worker's copy of its follows and decrypted mute list.
 *
 * Renders its children. Must be mounted inside NostrProvider and
 * NostrLoginProvider.
 */

import { useNostrLogin } from '@nostrify/react/login';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { PushNotificationsContext, type PushNotificationsContextType } from '@/contexts/PushNotificationsContext';
import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useEncryptedSettings } from '@/hooks/useEncryptedSettings';
import { useFollowList } from '@/hooks/useFollowActions';
import { useMuteList } from '@/hooks/useMuteList';
import { getKnownZappers, useZapReceiptCheck } from '@/hooks/useZapReceiptCheck';
import { getEffectiveRelays } from '@/lib/appRelays';
import { createPushAdapter } from '@/lib/push';
import { dismissReadNotifications } from '@/lib/push/dismissRead';
import type { PushContext, PushMutes, PushPreferences } from '@/lib/push/types';

export function PushNotificationsProvider({ children }: { children: ReactNode }) {
  const { config } = useAppContext();
  const { user } = useCurrentUser();
  const { logins } = useNostrLogin();
  const { settings, isLoading: settingsLoading } = useEncryptedSettings();
  const { data: followData } = useFollowList();
  const { muteItems } = useMuteList();

  // Picked from globals that don't change after load, so it never re-selects.
  // Brought up (and torn down) by the effect below.
  const [adapter] = useState(createPushAdapter);
  const [ready, setReady] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>(() => {
    if (!adapter.needsBrowserPermission) return 'granted';
    return typeof Notification !== 'undefined' ? Notification.permission : 'default';
  });

  const relays = useMemo(() => {
    const { relays } = getEffectiveRelays(config.relayMetadata, config.useAppRelays, config.useUserRelays);
    return relays.filter((relay) => relay.read).map((relay) => relay.url);
  }, [config.relayMetadata, config.useAppRelays, config.useUserRelays]);

  const follows = useMemo(() => followData?.pubkeys ?? [], [followData?.pubkeys]);
  const exemptFollows = config.exemptFollowsFromFilters === true;
  const profileMutes = config.muteWordsInProfiles === true;
  const mutes = useMemo<PushMutes>(() => {
    const mutes: PushMutes = {
      pubkeys: [],
      threads: [],
      hashtags: [],
      words: [],
      exemptFollows,
      profiles: profileMutes,
    };
    for (const item of muteItems) {
      switch (item.type) {
        case 'pubkey': mutes.pubkeys.push(item.value); break;
        case 'thread': mutes.threads.push(item.value); break;
        case 'hashtag': mutes.hashtags.push(item.value); break;
        case 'word': mutes.words.push(item.value); break;
      }
    }
    return mutes;
  }, [muteItems, exemptFollows, profileMutes]);
  const prefs = settings?.notificationPreferences ?? undefined;
  const style = settings?.notificationStyle ?? 'push';

  // The user's zappers, so push only watches zap receipts they signed. While
  // they're still being looked up, none (no zap pushes yet rather than
  // forged ones); if the lookup fails, the ones this device remembers.
  const { zappers: resolvedZappers, pending: zappersPending } = useZapReceiptCheck(user?.pubkey);
  const zappers = useMemo(() => {
    if (!user || zappersPending) return [];
    return resolvedZappers ?? getKnownZappers(config.appId, user.pubkey);
  }, [user, zappersPending, resolvedZappers, config.appId]);

  // Keep the latest context reachable from callbacks without rebuilding them.
  const contextRef = useRef<Omit<PushContext, 'pubkey'>>({});
  contextRef.current = { prefs, relays, follows, mutes, style, zappers };

  // ─── Bring the adapter up ─────────────────────────────────────────────────

  useEffect(() => {
    if (!adapter.supported) return;
    let cancelled = false;

    adapter.init().then(() => {
      if (cancelled) return;
      setReady(true);
      if (adapter.isEnabled()) {
        setEnabled(true);
        if (adapter.needsBrowserPermission) setPermission('granted');
      }
    }).catch((err) => {
      console.error('[push] Initialization failed:', err);
    });

    return () => {
      cancelled = true;
    };
  }, [adapter]);

  useEffect(() => () => adapter.destroy(), [adapter]);

  // ─── Actions ──────────────────────────────────────────────────────────────

  const requestPermission = useCallback(async () => {
    const result = await adapter.requestPermission();
    setPermission(result);
    return result;
  }, [adapter]);

  // The account web push was last set up for.
  const pushPubkey = useRef<string | undefined>(undefined);

  const enable = useCallback(async (userPubkey: string, prefsOverride?: PushPreferences) => {
    if (!adapter.supported) return;
    const context = contextRef.current;
    await adapter.enable({ ...context, prefs: prefsOverride ?? context.prefs, pubkey: userPubkey });
    pushPubkey.current = userPubkey;
    setEnabled(true);
  }, [adapter]);

  const disable = useCallback(async () => {
    await adapter.disable();
    pushPubkey.current = undefined;
    setEnabled(false);
  }, [adapter]);

  // ─── Keep the subscriptions current ───────────────────────────────────────

  // Stable content keys, so referentially-new arrays don't resubscribe.
  const followsKey = useMemo(() => follows.slice().sort().join(','), [follows]);
  const relaysKey = relays.join(',');
  const prefsKey = JSON.stringify(prefs ?? {});
  const mutesKey = JSON.stringify(mutes);
  const zappersKey = zappers.slice().sort().join(',');

  // Native: on/off is the synced setting. Wait for settings to load so the
  // first subscription doesn't briefly watch every type the user turned off.
  const nativeWanted = !!user && (settings?.notificationsEnabled ?? true);

  useEffect(() => {
    if (!ready || !adapter.followsSyncedSetting) return;
    // Wait for settings, and for the zapper lookup so a launch doesn't
    // resubscribe twice (first without zaps, then with them).
    if (user && (settingsLoading || zappersPending)) return;

    const run = nativeWanted && user
      ? adapter.enable({ ...contextRef.current, pubkey: user.pubkey }).then(() => setEnabled(true))
      : adapter.disable().then(() => setEnabled(false));

    run.catch((err) => console.error('[push] Failed to configure native notifications:', err));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adapter, ready, nativeWanted, user?.pubkey, settingsLoading, zappersPending, followsKey, relaysKey, prefsKey, mutesKey, zappersKey, style]);

  // Everywhere else: push is turned on from settings, and once on, follows
  // whatever it is built from. The adapter skips a set that would change
  // nothing, so this costs nothing on an ordinary launch.
  useEffect(() => {
    if (!ready || adapter.followsSyncedSetting || !enabled || !user || zappersPending) return;
    pushPubkey.current = user.pubkey;
    adapter.sync({ ...contextRef.current, pubkey: user.pubkey }).catch((err) => {
      console.error('[push] Failed to re-sync subscriptions:', err);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adapter, ready, enabled, user?.pubkey, zappersPending, followsKey, relaysKey, prefsKey, mutesKey, zappersKey]);

  // Logging out the account push was set up for turns it off. Switching to
  // another logged-in account instead moves it over (above). Native follows
  // the login already, through `nativeWanted`.
  useEffect(() => {
    const pubkey = pushPubkey.current;
    if (!pubkey || adapter.followsSyncedSetting || logins.some((login) => login.pubkey === pubkey)) return;
    disable().catch((err) => console.error('[push] Failed to disable after logout:', err));
  }, [adapter, logins, disable]);

  // Registrations that expire are pinged on launch and whenever Ditto comes
  // back to the foreground; the host rate-limits itself to once a day.
  useEffect(() => {
    if (!ready || !enabled || !user) return;
    const pubkey = user.pubkey;

    const keepAlive = () => {
      adapter.keepAlive({ ...contextRef.current, pubkey }).catch((err) => {
        console.warn('[push] Keep-alive failed:', err);
      });
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') keepAlive();
    };

    keepAlive();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [adapter, ready, enabled, user]);

  // Notifications the user has already read, here or on another device, leave
  // the tray. Re-checked on return, since some may have arrived while hidden.
  const notificationsCursor = settings?.notificationsCursor ?? 0;
  useEffect(() => {
    if (adapter.transport === 'native' || !user || notificationsCursor <= 0) return;

    const dismiss = () => void dismissReadNotifications(notificationsCursor);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') dismiss();
    };

    dismiss();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [adapter, user, notificationsCursor]);

  const value = useMemo<PushNotificationsContextType>(() => ({
    permission,
    enabled,
    supported: adapter.supported,
    transport: adapter.transport,
    requestPermission,
    enable,
    disable,
  }), [permission, enabled, adapter, requestPermission, enable, disable]);

  return (
    <PushNotificationsContext.Provider value={value}>
      {children}
    </PushNotificationsContext.Provider>
  );
}
