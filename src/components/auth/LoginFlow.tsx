import { useEffect, useState } from 'react';

import { bringToFront, MAIN_PROTOCOL, type Protocol } from '@/ankh/accounts';
import { AnkhLoginDialog } from '@/ankh/components/AnkhLoginDialog';
import { useOnboarding } from '@/hooks/useOnboarding';

import { NostrLoginFlow } from './NostrLoginFlow';

export interface LoginFlowProps {
  isOpen: boolean;
  onClose: () => void;
  onLogin: () => void;
}

/** Logging in, to the main protocol unless the user asks for the other. */
export function LoginFlow({ isOpen, onClose, onLogin }: LoginFlowProps) {
  const [protocol, setProtocol] = useState<Protocol>(MAIN_PROTOCOL);
  const { startSignupOn } = useOnboarding();
  // On closing, so that it never opens with the last one's dialog.
  useEffect(() => {
    if (!isOpen) setProtocol(MAIN_PROTOCOL);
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
