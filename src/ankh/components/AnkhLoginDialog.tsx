// Logging in to Ankh: by the extension at `window.ankh`, which is asked first
// if there is one, with the secret code, with a signing key, or by an app on
// another device that keeps the secret.

import { ExternalLink, Loader2, Puzzle, Smartphone } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { QRCodeCanvas } from '@/components/ui/qrcode';
import { useAppContext } from '@/hooks/useAppContext';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useShareOrigin } from '@/hooks/useShareOrigin';

import { AnkhEngineError, engine } from '../engine';
import type { AnkhAccount } from '../engine/types';
import { getAnkhSigner } from '../extension';
import { useAnkhRelays } from '../hooks/useAnkh';
import { useAnkhLogin } from '../hooks/useAnkhLogin';
import { describeAnkhError, describeNostrSigning, NostrSigningError } from '../lib/errors';
import { AnkhIcon } from './AnkhIcon';

/** Waits for a signer on another device to take the link it shows. */
function Signer({ onAccount, onError }: { onAccount: (account: AnkhAccount) => Promise<void>; onError: (error: unknown) => void }) {
  const relays = useAnkhRelays();
  const { config } = useAppContext();
  const origin = useShareOrigin();
  const isMobile = useIsMobile();
  const [uri, setUri] = useState<string>();
  const callbacks = useRef({ onAccount, onError });
  callbacks.current = { onAccount, onError };

  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        const invitation = await engine.invite(relays, { name: config.appName, url: origin });
        if (gone) return;
        setUri(invitation.uri);
        const account = await engine.invited();
        if (!gone) await callbacks.current.onAccount(account);
      } catch (e) {
        // Closing it is what ends the wait for a signer that never came.
        if (!gone && !(e instanceof AnkhEngineError && e.code === 'no-invitation')) callbacks.current.onError(e);
      }
    })();
    return () => {
      gone = true;
      void engine.uninvite().catch(() => {});
    };
  }, [relays, config.appName, origin]);

  if (!uri) return <div className="flex h-64 items-center justify-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="rounded-2xl bg-white p-3"><QRCodeCanvas value={uri} size={224} level="L" /></div>
      <p className="text-center text-sm text-muted-foreground"><FormattedMessage id="ankh.login.scan" defaultMessage="Scan this with the app that has your account, and approve it there." /></p>
      {isMobile && (
        <Button asChild variant="outline" className="w-full gap-2 rounded-full">
          <a href={uri}><ExternalLink className="size-4" /><FormattedMessage id="ankh.login.openApp" defaultMessage="Open it on this device" /></a>
        </Button>
      )}
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" /><FormattedMessage id="ankh.login.waiting" defaultMessage="Waiting for approval" /></p>
    </div>
  );
}

interface AnkhLoginDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onLogin: () => void;
  onSignupClick?: () => void;
  onNostrClick?: () => void;
  /** Does something else with the account than put it in front. */
  onAccount?: (account: AnkhAccount) => Promise<void>;
}

export function AnkhLoginDialog({ isOpen, onClose, onLogin, onSignupClick, onNostrClick, onAccount }: AnkhLoginDialogProps) {
  const intl = useIntl();
  const { enter, enterWith, enterByExtension } = useAnkhLogin(onAccount);
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [signer, setSigner] = useState(false);
  /** Nothing is shown while the extension asks, as it has a window of its own. */
  const [shown, setShown] = useState(false);

  const failed = (e: unknown) => {
    setError(e instanceof NostrSigningError ? describeNostrSigning(intl, e).title : describeAnkhError(intl, e));
    setSigner(false);
  };
  const done = () => {
    onLogin();
    onClose();
  };
  const attempt = async (logIn: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await logIn();
      done();
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  };

  // Read from the effect without asking again whenever one of them changes.
  const latest = useRef({ enterByExtension, done, failed });
  latest.current = { enterByExtension, done, failed };
  // The one in flight, so that an effect that runs again (StrictMode) doesn't ask twice.
  const asking = useRef<Promise<void>>(undefined);

  useEffect(() => {
    if (!isOpen) {
      setSecret('');
      setError(undefined);
      setBusy(false);
      setSigner(false);
      setShown(false);
      return;
    }
    if (!getAnkhSigner()) return setShown(true);
    let gone = false;
    asking.current ??= latest.current.enterByExtension().finally(() => {
      asking.current = undefined;
    });
    asking.current.then(() => {
      if (!gone) latest.current.done();
    }, (e: unknown) => {
      if (gone) return;
      // Whoever said no wants another way in, and no word of it.
      if (!(e instanceof AnkhEngineError && e.code === 'not-allowed')) latest.current.failed(e);
      setShown(true);
    });
    return () => {
      gone = true;
    };
  }, [isOpen]);

  return (
    <Dialog open={isOpen && shown} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[95vw] sm:max-w-sm rounded-2xl">
        <div className="flex flex-col items-center gap-2 text-center">
          <AnkhIcon className="size-10 text-primary" />
          <DialogTitle className="text-xl font-bold"><FormattedMessage id="ankh.login.title" defaultMessage="Log in" /></DialogTitle>
          <DialogDescription><FormattedMessage id="ankh.login.description" defaultMessage="With your secret code." /></DialogDescription>
        </div>

        {signer ? <Signer onAccount={(account) => enter(account).then(done)} onError={failed} /> : (
          <div className="space-y-3">
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void attempt(() => enterWith(secret));
              }}
            >
              <Input
                type="password"
                autoComplete="current-password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="ankh-secret:…"
                aria-label={intl.formatMessage({ id: 'ankh.login.code', defaultMessage: 'Secret code' })}
                aria-invalid={!!error}
                className="h-12 rounded-full px-5 text-base md:text-sm"
              />
              {error && <p role="alert" className="px-2 text-sm text-destructive">{error}</p>}
              <Button type="submit" disabled={busy || !secret.trim()} className="w-full gap-2 rounded-full h-12">
                {busy && <Loader2 className="size-4 animate-spin" />}
                <FormattedMessage id="ankh.login.submit" defaultMessage="Log in" />
              </Button>
            </form>
            {getAnkhSigner() && (
              <Button variant="outline" disabled={busy} onClick={() => void attempt(enterByExtension)} className="w-full gap-2 rounded-full">
                <Puzzle className="size-4" /><FormattedMessage id="ankh.login.extension" defaultMessage="Use your extension" />
              </Button>
            )}
            <Button variant="outline" disabled={busy} onClick={() => { setError(undefined); setSigner(true); }} className="w-full gap-2 rounded-full">
              <Smartphone className="size-4" /><FormattedMessage id="ankh.login.device" defaultMessage="Use another device" />
            </Button>
          </div>
        )}

        <div className="flex flex-col items-center gap-1 border-t border-border-subtle pt-3 text-sm">
          {signer && <Button variant="link" size="sm" onClick={() => setSigner(false)}><FormattedMessage id="ankh.login.back" defaultMessage="Back" /></Button>}
          {onNostrClick && <Button variant="link" size="sm" onClick={onNostrClick}><FormattedMessage id="ankh.login.nostr" defaultMessage="Log in with Nostr" /></Button>}
          {onSignupClick && <Button variant="link" size="sm" onClick={() => { onClose(); onSignupClick(); }}><FormattedMessage id="ankh.login.signup" defaultMessage="New here? Sign up" /></Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
