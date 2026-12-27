import { useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { AlertTriangle, Eye, Loader2 } from 'lucide-react';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useMoneroRecord } from '@/hooks/useMoneroRecord';
import { usePaymentTargets, useRemovePaymentTarget } from '@/hooks/usePaymentTargets';
import { useToast } from '@/hooks/useToast';
import { formatXMR } from '@/lib/monero/units';
import { findMoneroTarget } from '@/lib/paymentTargets';

/** Typed to confirm. The same in every language, so it isn't translated. */
const CONFIRM_WORD = 'DELETE';

/**
 * Deletes the account's Monero wallet, seed included.
 *
 * A quiet link at the very bottom of the wallet settings, and only when there
 * is a wallet to delete. The record is the only copy of the seed Ditto has, so
 * the dialog offers the seed one last time and asks for a typed confirmation.
 */
export function DeleteMoneroWallet() {
  const { user } = useCurrentUser();
  const { hasStoredRecord } = useMoneroRecord();
  const [open, setOpen] = useState(false);

  if (!user || !hasStoredRecord) return null;

  return (
    <div className="px-1 pt-8">
      <Button
        variant="link"
        size="sm"
        onClick={() => setOpen(true)}
        className="h-auto p-0 text-xs text-muted-foreground can-hover:text-destructive"
      >
        <FormattedMessage id="settings.monero.delete.open" defaultMessage="Delete Monero wallet…" />
      </Button>
      {/* Mounted per opening and per account, so a revealed seed or a typed
          confirmation never carries over. */}
      {open && <DeleteDialog key={user.pubkey} pubkey={user.pubkey} onClose={() => setOpen(false)} />}
    </div>
  );
}

function DeleteDialog({ pubkey, onClose }: { pubkey: string; onClose: () => void }) {
  const intl = useIntl();
  const { toast } = useToast();
  const { record, isLoading, deleteRecord } = useMoneroRecord();
  const { targets } = usePaymentTargets(pubkey);
  const { mutateAsync: removeTarget } = useRemovePaymentTarget();

  const [seedShown, setSeedShown] = useState(false);
  const [savedSeed, setSavedSeed] = useState(false);
  const [removeAddress, setRemoveAddress] = useState(true);
  const [confirmation, setConfirmation] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const target = findMoneroTarget(targets);
  const publicTarget = record && target?.authority === record.address ? target : undefined;
  const balance = record?.state ? BigInt(record.state.balance) : 0n;

  const canDelete =
    !isLoading && !isDeleting && savedSeed && confirmation.trim().toUpperCase() === CONFIRM_WORD;

  const handleDelete = async () => {
    if (!canDelete) return;
    setError(null);
    setIsDeleting(true);

    try {
      await deleteRecord.mutateAsync();
    } catch (err) {
      setError(err instanceof Error ? err.message : intl.formatMessage({ id: 'settings.monero.delete.failed', defaultMessage: "Couldn't delete the wallet. Try again." }));
      // The wallet on screen may have just changed to another device's, so the
      // confirmation has to be given again.
      setSavedSeed(false);
      setConfirmation('');
      setIsDeleting(false);
      return;
    }

    let addressLeft = false;
    if (publicTarget && removeAddress) {
      try {
        await removeTarget(publicTarget);
      } catch (err) {
        console.warn('Failed to remove Monero payment target:', err);
        addressLeft = true;
      }
    }

    toast({
      title: intl.formatMessage({ id: 'settings.monero.delete.done', defaultMessage: 'Monero wallet deleted' }),
      ...(addressLeft && {
        description: intl.formatMessage({
          id: 'settings.monero.delete.addressLeft',
          defaultMessage: "Its address is still on your profile, though. Remove it in your profile settings so nobody pays a wallet you can't open.",
        }),
        variant: 'destructive' as const,
      }),
    });
    onClose();
  };

  return (
    <AlertDialog open onOpenChange={(next) => !next && !isDeleting && onClose()}>
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>
            <FormattedMessage id="settings.monero.delete.title" defaultMessage="Delete your Monero wallet?" />
          </AlertDialogTitle>
          <AlertDialogDescription>
            <FormattedMessage
              id="settings.monero.delete.description"
              defaultMessage="This removes the wallet and its seed from your account, on every device. You can set up a new one afterwards."
            />
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="flex gap-3 rounded-lg bg-destructive/10 p-3">
          <AlertTriangle className="size-5 shrink-0 text-destructive" />
          <div className="space-y-2 text-sm">
            <p className="font-medium">
              <FormattedMessage
                id="settings.monero.delete.warning"
                defaultMessage="Without the seed, any Monero in this wallet is gone forever. Nobody can get it back, including us."
              />
            </p>
            {balance > 0n && (
              <p>
                <FormattedMessage
                  id="settings.monero.delete.balance"
                  defaultMessage="Last known balance: {amount} XMR"
                  values={{ amount: formatXMR(balance) }}
                />
              </p>
            )}
            {!record && !isLoading && (
              <p>
                <FormattedMessage
                  id="settings.monero.delete.unreadable"
                  defaultMessage="Ditto can't read this wallet right now, so it can't show you the seed. If your signer turned down the request, reload and try again before deleting."
                />
              </p>
            )}
          </div>
        </div>

        {record && (seedShown ? (
          <div className="space-y-2">
            <p className="inset-well select-all break-words rounded-lg p-3 font-mono text-sm leading-relaxed">
              {record.seed}
            </p>
            <p className="text-xs text-muted-foreground">
              <FormattedMessage
                id="settings.monero.delete.restoreHeight"
                defaultMessage="Restore height: {height}. Save it too, it makes restoring much faster."
                values={{ height: <span className="select-all font-mono">{record.restoreHeight}</span> }}
              />
            </p>
            {record.hasPassphrase && (
              <p className="text-xs text-muted-foreground">
                <FormattedMessage
                  id="settings.monero.delete.passphrase"
                  defaultMessage="You'll also need this wallet's passphrase. Ditto never stored it."
                />
              </p>
            )}
          </div>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setSeedShown(true)}>
            <Eye className="mr-1.5 size-3.5" />
            <FormattedMessage id="settings.monero.delete.showSeed" defaultMessage="Show my seed" />
          </Button>
        ))}

        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <Checkbox
            checked={savedSeed}
            onCheckedChange={(checked) => setSavedSeed(checked === true)}
            disabled={isDeleting}
            className="mt-0.5"
          />
          <FormattedMessage
            id="settings.monero.delete.saved"
            defaultMessage="I've saved my seed, or I don't need what's in this wallet."
          />
        </label>

        {publicTarget && (
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <Checkbox
              checked={removeAddress}
              onCheckedChange={(checked) => setRemoveAddress(checked === true)}
              disabled={isDeleting}
              className="mt-0.5"
            />
            <FormattedMessage
              id="settings.monero.delete.removeAddress"
              defaultMessage="Take this wallet's address off my profile, so nobody sends Monero to it."
            />
          </label>
        )}

        <div className="space-y-2">
          <Label htmlFor="delete-monero-confirm">
            <FormattedMessage
              id="settings.monero.delete.typeToConfirm"
              defaultMessage="Type {word} to confirm"
              values={{ word: CONFIRM_WORD }}
            />
          </Label>
          <Input
            id="delete-monero-confirm"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            disabled={isDeleting}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="text-base md:text-sm"
          />
        </div>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>
            <FormattedMessage id="common.cancel" defaultMessage="Cancel" />
          </AlertDialogCancel>
          <Button variant="destructive" onClick={() => void handleDelete()} disabled={!canDelete}>
            {isDeleting && <Loader2 className="mr-2 size-4 animate-spin" />}
            <FormattedMessage id="settings.monero.delete.action" defaultMessage="Delete wallet" />
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
