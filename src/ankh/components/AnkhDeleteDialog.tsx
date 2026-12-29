// Deleting the Ankh account in use, and all that it published.

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';

import { DeleteAccountView, type DeleteAccountItem } from '@/components/DeleteAccountView';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { toast } from '@/hooks/useToast';

import { removeAnkhAccount } from '../accounts';
import { engine } from '../engine';
import { useAnkhRelays, useAnkhUser } from '../hooks/useAnkh';
import { describeAnkhError } from '../lib/errors';

const messages = defineMessages({
  profile: { id: 'ankh.delete.profile', defaultMessage: 'Your profile, and whom you follow' },
  posts: { id: 'requestToVanish.item.posts', defaultMessage: 'All posts, replies, and reactions' },
  other: { id: 'ankh.delete.other', defaultMessage: 'Everything else you published on Ankh, from any app' },
});

const ITEMS: DeleteAccountItem[] = [
  { id: 'profile', label: messages.profile },
  { id: 'posts', label: messages.posts },
  { id: 'other', label: messages.other },
];

export function AnkhDeleteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const intl = useIntl();
  const client = useQueryClient();
  const relays = useAnkhRelays();
  const { account } = useAnkhUser();
  const [busy, setBusy] = useState(false);
  /** The relays that didn't take it last time. */
  const [missed, setMissed] = useState<string[]>([]);
  useEffect(() => {
    if (!open) setMissed([]);
  }, [open]);

  if (!account) return null;
  if (account.via !== 'here') {
    return (
      <AlertDialog open={open} onOpenChange={onOpenChange}>
        <AlertDialogContent className="max-w-[400px] rounded-2xl p-6">
          <AlertDialogTitle className="text-base font-bold"><FormattedMessage id="settings.deleteAccount" defaultMessage="Delete Account" /></AlertDialogTitle>
          <AlertDialogDescription>{account.via === 'key'
            ? <FormattedMessage id="ankh.delete.key" defaultMessage="Only your secret can delete an account, and you logged in with a key. Log in here with your secret first." />
            : <FormattedMessage id="ankh.delete.remote" defaultMessage="Only your secret can delete an account, and it's in the app you logged in with. Delete it there, or log in here with your secret first." />}</AlertDialogDescription>
          <AlertDialogCancel className="rounded-full"><FormattedMessage id="note.moreMenu.close" defaultMessage="Close" /></AlertDialogCancel>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  const erase = async () => {
    setBusy(true);
    try {
      const failed = await engine.erase(account.identity, relays, missed);
      if (failed.length > 0) return setMissed([...missed, ...failed]);
      onOpenChange(false);
      await removeAnkhAccount(account.identity);
      void client.resetQueries({ queryKey: ['ankh'] });
      toast({
        title: intl.formatMessage({ id: 'requestToVanish.success.title', defaultMessage: 'Account deleted' }),
        description: intl.formatMessage({ id: 'ankh.delete.done', defaultMessage: 'Your relays deleted what you published, and you have been logged out.' }),
      });
    } catch (e) {
      toast({ title: describeAnkhError(intl, e), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <DeleteAccountView
      open={open}
      onOpenChange={onOpenChange}
      items={ITEMS}
      isPending={busy}
      onSubmit={() => void erase()}
      submitLabel={missed.length > 0 ? <FormattedMessage id="ankh.delete.without" defaultMessage="Finish without them" /> : undefined}
      warning={missed.length > 0
        ? (
          <span role="alert">
            <FormattedMessage
              id="ankh.delete.missed"
              defaultMessage="These relays didn't delete anything: <b>{relays}</b>. Cancel to try again later, or finish without them, and they keep what they have."
              values={{ relays: intl.formatList(missed.map((url) => url.replace(/^https:\/\//, ''))), b: (chunks) => <span key="b" className="font-semibold text-destructive">{chunks}</span> }}
            />
          </span>
        )
        : (
          <FormattedMessage
            id="ankh.delete.warning"
            defaultMessage="This <b>can't be undone</b>. Your relays delete it all, but copies that others made may remain, and what others wrote to you stays. None of your devices can post until you log in again with your secret."
            values={{ b: (chunks) => <span key="b" className="font-semibold text-destructive">{chunks}</span> }}
          />
        )}
    />
  );
}
