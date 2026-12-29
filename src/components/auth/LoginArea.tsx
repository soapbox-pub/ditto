// NOTE: This file is stable and usually should not be modified.
// It is important that all functionality in this file is preserved, and should only be modified if explicitly requested.

import { useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { Button } from '@/components/ui/button.tsx';
import { LoginFlow } from './LoginFlow';
import { NostrLoginFlow } from './NostrLoginFlow';
import { useLoggedInAccounts } from '@/hooks/useLoggedInAccounts';
import { AccountSwitcher } from './AccountSwitcher';
import { useOnboarding } from '@/hooks/useOnboarding';
import { cn } from '@/lib/utils';

export interface LoginAreaProps {
  className?: string;
  /** An account on Ankh will do too. By default it's only Nostr, as what asks for this needs a Nostr account. */
  orAnkh?: boolean;
}

export function LoginArea({ className, orAnkh = false }: LoginAreaProps) {
  const { currentUser } = useLoggedInAccounts();
  const [loginDialogOpen, setLoginDialogOpen] = useState(false);
  const { startSignup, startNostrSignup } = useOnboarding();
  const signUp = orAnkh ? startSignup : startNostrSignup;

  const handleLogin = () => {
    setLoginDialogOpen(false);
  };

  return (
    <div className={cn("inline-flex items-center justify-center", className)}>
      {currentUser ? (
        <AccountSwitcher onAddAccountClick={() => setLoginDialogOpen(true)} />
      ) : (
        <div className="flex gap-3 justify-center">
          <Button
            onClick={() => setLoginDialogOpen(true)}
            className='flex items-center gap-2 px-4 py-2 rounded-full bg-primary text-primary-foreground w-full font-medium transition-all can-hover:bg-primary/90 animate-scale-in'
          >
            <span className='truncate'><FormattedMessage id="loginArea.logIn" defaultMessage="Log in" /></span>
          </Button><Button
            onClick={signUp}
            variant="outline"
            className="flex items-center gap-2 px-4 py-2 rounded-full font-medium transition-all"
          >
            <span><FormattedMessage id="loginArea.signUp" defaultMessage="Sign up" /></span>
          </Button>
        </div>
      )}

      {orAnkh ? (
        <LoginFlow isOpen={loginDialogOpen} onClose={() => setLoginDialogOpen(false)} onLogin={handleLogin} />
      ) : (
        <NostrLoginFlow
          isOpen={loginDialogOpen}
          onClose={() => setLoginDialogOpen(false)}
          onLogin={handleLogin}
          onSignupClick={startNostrSignup}
        />
      )}
    </div>
  );
}