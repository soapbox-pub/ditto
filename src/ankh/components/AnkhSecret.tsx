// Showing an account's secret so that its owner can keep it.

import { Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { SecretField } from '@/components/SecretField';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/useToast';

import { markSecretSaved, removeAnkhAccount, useAnkhAccounts } from '../accounts';
import type { LocalAccount } from '../engine/types';
import { useLeaving } from './leaveAnkh';

/** An account's secret, with a button to copy it. Copying it counts as having saved it. */
export function AnkhSecret({ account }: { account: LocalAccount }) {
  const intl = useIntl();
  const [shown, setShown] = useState(false);

  const copied = async () => {
    await markSecretSaved(account.identity);
    toast({ title: intl.formatMessage({ id: 'ankh.secret.copied', defaultMessage: 'Code copied. Keep it in a password manager.' }) });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(account.secret);
    } catch {
      // Then it's there to select and copy by hand.
      setShown(true);
      return;
    }
    await copied();
  };

  return (
    <div className="space-y-4">
      <SecretField
        value={account.secret}
        labels={{
          field: intl.formatMessage({ id: 'ankh.secret.label', defaultMessage: 'Your Ankh secret' }),
          show: intl.formatMessage({ id: 'ankh.secret.show', defaultMessage: 'Show the secret' }),
          hide: intl.formatMessage({ id: 'ankh.secret.hide', defaultMessage: 'Hide the secret' }),
        }}
        isShown={shown}
        onShownChange={setShown}
        onCopiedByHand={() => void copied()}
      />
      <Button onClick={() => void copy()} className="w-full gap-2 rounded-full h-12">
        <Copy className="size-4" /><FormattedMessage id="ankh.secret.copy" defaultMessage="Copy the code" />
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        <FormattedMessage id="ankh.secret.warning" defaultMessage="Whoever has it is you. Never send it to anyone." />
      </p>
    </div>
  );
}

/** Logs an account out, but not before its secret has been saved, as nobody else has a copy. */
export function AnkhLogoutGuard() {
  const leaving = useLeaving();
  const { accounts } = useAnkhAccounts();
  const account = accounts.find((a) => a.identity === leaving?.identity);
  const held = account?.via === 'here' && !account.saved;
  // Once it's held, saving the secret must not log the user out under their hands.
  const [holding, setHolding] = useState(false);

  useEffect(() => {
    if (!leaving) return setHolding(false);
    if (held) return setHolding(true);
    if (holding) return;
    if (account) void removeAnkhAccount(account.identity);
    leaving.done(true);
  }, [leaving, held, holding, account]);

  if (!leaving || !holding || account?.via !== 'here') return null;
  return (
    <Dialog open onOpenChange={() => leaving.done(false)}>
      {/* No autofocus: it would land on the secret and select it. */}
      <DialogContent className="max-w-sm" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogTitle><FormattedMessage id="ankh.logout.title" defaultMessage="Save your Ankh secret first" /></DialogTitle>
        <DialogDescription><FormattedMessage id="ankh.logout.description" defaultMessage="It's the only way back into your Ankh account, and only this device has it. Nobody can reset it for you." /></DialogDescription>
        <AnkhSecret account={account} />
        <Button
          variant="ghost"
          className="rounded-full text-destructive"
          onClick={() => {
            void removeAnkhAccount(account.identity);
            leaving.done(true);
          }}
        >
          {account.saved
            ? <FormattedMessage id="ankh.logout.now" defaultMessage="Log out" />
            : <FormattedMessage id="ankh.logout.anyway" defaultMessage="Log out and lose the Ankh account" />}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
