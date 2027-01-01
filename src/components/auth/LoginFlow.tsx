import { useEffect, useMemo, useState } from 'react';

import { bringToFront, MAIN_PROTOCOL, type Protocol } from '@/ankh/accounts';
import { AnkhLoginDialog } from '@/ankh/components/AnkhLoginDialog';
import { getAnkhSigner } from '@/ankh/extension';
import { useOnboarding } from '@/hooks/useOnboarding';
import { getNip07Provider } from '@/lib/nip07';

import { NostrLoginFlow } from './NostrLoginFlow';

export interface LoginFlowProps {
  isOpen: boolean;
  onClose: () => void;
  onLogin: () => void;
}

/**
 * Logging in, to the main protocol unless the user asks for the other. Someone
 * whose browser has a signer for Ankh, and none for Nostr, starts with Ankh.
 */
export function LoginFlow({ isOpen, onClose, onLogin }: LoginFlowProps) {
  const [chosen, setProtocol] = useState<Protocol>();
  // Looked up on opening, as an extension may come after the page.
  const first = useMemo((): Protocol => (isOpen && getAnkhSigner() && !getNip07Provider() ? 'ankh' : MAIN_PROTOCOL), [isOpen]);
  const protocol = chosen ?? first;
  const { startSignupOn } = useOnboarding();
  // On closing, so that it never opens with the last one's dialog.
  useEffect(() => {
    if (!isOpen) setProtocol(undefined);
  }, [isOpen]);

  return (
    <>
      <AnkhLoginDialog
        isOpen={isOpen && protocol === 'ankh'}
        onClose={onClose}
        onLogin={onLogin}
        onSignupClick={() => startSignupOn('ankh')}
        onNostrClick={() => setProtocol('nostr')}
      />
      <NostrLoginFlow
        isOpen={isOpen && protocol === 'nostr'}
        onClose={onClose}
        onLogin={() => {
          bringToFront('nostr');
          onLogin();
        }}
        onSignupClick={() => startSignupOn('nostr')}
        onAnkhClick={() => setProtocol('ankh')}
        onAnkhLogin={onLogin}
      />
    </>
  );
}
