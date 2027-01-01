import { useCallback, useEffect, useRef, useState } from 'react';
import { type NLoginType, useNostrLogin } from '@nostrify/react/login';

import { ankhAccountsWith } from '@/ankh/accounts';
import { leaveAnkh } from '@/ankh/components/leaveAnkh';
import { KeySafetyDialog } from '@/components/auth/KeySafetyDialog';
import { useOnboarding } from '@/hooks/useOnboarding';
import { clearKeyReminder, keySafetyMarker, snoozeKeyReminder, useKeySafetyMarker } from '@/lib/keyBackup';
import { type LogoutRequest, useLogoutRequest } from '@/lib/logoutRequest';

/**
 * Answers {@link requestLogout}. Only an nsec login whose key signup made on
 * this device is held back: warned to back it up if that hasn't happened, or
 * given one last chance to copy it. Everything else goes at once, unless there's
 * an Ankh account that goes with it whose secret isn't saved yet.
 */
export function LogoutGuard() {
  const request = useLogoutRequest();
  const { logins, removeLogin } = useNostrLogin();
  const login = request ? (request.loginId ? logins.find((l) => l.id === request.loginId) : logins[0]) : undefined;
  // Decided once per request, so backing up from inside the dialog doesn't log out.
  const [held, setHeld] = useState<typeof request>(null);
  /** The request that's past that. */
  const going = useRef<typeof request>(null);
  const nsecLogin = login?.type === 'nsec' && held === request ? login : undefined;

  const logOut = useCallback(async (request: LogoutRequest, login: NLoginType) => {
    going.current = request;
    setHeld(null);
    // They're one person's, who would otherwise find themselves still logged in, as the other.
    if (!logins.some((l) => l.pubkey === login.pubkey && l.id !== login.id)) {
      for (const identity of ankhAccountsWith(login.pubkey)) if (!(await leaveAnkh(identity))) return request.resolve(false);
    }
    // The account is going away; nothing left to remind it about.
    if (login.type === 'nsec' && keySafetyMarker(login.pubkey)) clearKeyReminder(login.pubkey);
    removeLogin(login.id);
    request.resolve(true);
  }, [logins, removeLogin]);

  useEffect(() => {
    if (!request || held === request || going.current === request) return;
    if (!login) request.resolve(false);
    else if (login.type === 'nsec' && keySafetyMarker(login.pubkey)) setHeld(request);
    else void logOut(request, login);
  }, [request, held, login, logOut]);

  if (!request || !nsecLogin) return null;

  const cancel = () => request.resolve(false);

  return (
    <KeySafetyDialog
      open
      onOpenChange={(open) => { if (!open) cancel(); }}
      nsec={nsecLogin.data.nsec}
      pubkey={nsecLogin.pubkey}
      onLogout={() => void logOut(request, nsecLogin)}
    />
  );
}

/**
 * Asks a signup-made account to back up its key once the reminder is due (see
 * `lib/keyBackup.ts`), never over onboarding. Any dismissal snoozes it.
 */
export function KeySafetyReminder() {
  const { logins } = useNostrLogin();
  const active = logins[0]?.type === 'nsec' ? logins[0] : undefined;
  const marker = useKeySafetyMarker(active?.pubkey);
  const remindAt = marker?.remindAt ?? null;
  const backedUp = marker?.backedUp ?? false;
  const logoutRequest = useLogoutRequest();
  const { active: onboarding } = useOnboarding();
  const [due, setDue] = useState(false);
  // Latched so backing up from inside the dialog doesn't snap it shut.
  const [shown, setShown] = useState(false);
  const pending = due && remindAt !== null && !backedUp && !logoutRequest && !onboarding;

  const pubkey = active?.pubkey;
  useEffect(() => setShown(false), [pubkey]);

  useEffect(() => {
    if (pending) setShown(true);
  }, [pending]);

  // Backed up elsewhere (settings, another tab): nothing left to remind about.
  useEffect(() => {
    if (pubkey && backedUp && !shown) clearKeyReminder(pubkey);
  }, [pubkey, backedUp, shown]);

  useEffect(() => {
    setDue(false);
    if (remindAt === null) return;
    const wait = remindAt - Date.now();
    if (wait <= 0) {
      setDue(true);
      return;
    }
    // setTimeout overflows past ~24.8 days.
    const timer = setTimeout(() => setDue(true), Math.min(wait, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [remindAt]);

  if (!active) return null;

  return (
    <KeySafetyDialog
      open={shown && !logoutRequest}
      onOpenChange={(open) => {
        if (open) return;
        setShown(false);
        snoozeKeyReminder(active.pubkey);
      }}
      nsec={active.data.nsec}
      pubkey={active.pubkey}
    />
  );
}
