import { defineMessages, FormattedMessage, useIntl } from 'react-intl';

import { DeleteAccountView, type DeleteAccountItem } from '@/components/DeleteAccountView';
import { useRequestToVanish } from '@/hooks/useRequestToVanish';
import { useLoginActions } from '@/hooks/useLoginActions';
import { toast } from '@/hooks/useToast';

interface RequestToVanishDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const messages = defineMessages({
  profile: { id: 'requestToVanish.item.profile', defaultMessage: 'Your profile and metadata' },
  posts: { id: 'requestToVanish.item.posts', defaultMessage: 'All posts, replies, and reactions' },
  messages: { id: 'requestToVanish.item.messages', defaultMessage: 'Direct messages' },
  settings: { id: 'requestToVanish.item.settings', defaultMessage: 'Follow lists and settings' },
  other: { id: 'requestToVanish.item.other', defaultMessage: 'All other events submitted to the network' },
});

const DELETION_ITEMS: DeleteAccountItem[] = [
  { id: 'profile', label: messages.profile },
  { id: 'posts', label: messages.posts },
  { id: 'messages', label: messages.messages },
  { id: 'settings', label: messages.settings },
  { id: 'other', label: messages.other },
];

export function RequestToVanishDialog({ open, onOpenChange }: RequestToVanishDialogProps) {
  const intl = useIntl();
  const { mutateAsync: requestVanish, isPending } = useRequestToVanish();
  const { logout } = useLoginActions();

  const handleSubmit = async () => {
    try {
      await requestVanish({ relayUrls: ['ALL_RELAYS'], content: '' });

      toast({
        title: intl.formatMessage({ id: 'requestToVanish.success.title', defaultMessage: 'Account deleted' }),
        description: intl.formatMessage({ id: 'requestToVanish.success.description', defaultMessage: 'Your deletion request has been broadcast. You have been logged out.' }),
      });

      onOpenChange(false);
      await logout();
    } catch {
      toast({
        title: intl.formatMessage({ id: 'requestToVanish.error.title', defaultMessage: 'Failed to delete account' }),
        description: intl.formatMessage({ id: 'requestToVanish.error.description', defaultMessage: 'Something went wrong. You can try again.' }),
        variant: 'destructive',
      });
    }
  };

  return (
    <DeleteAccountView
      open={open}
      onOpenChange={onOpenChange}
      items={DELETION_ITEMS}
      isPending={isPending}
      onSubmit={() => void handleSubmit()}
      warning={(
        <FormattedMessage
          id="requestToVanish.warning"
          defaultMessage="This action is <b>irreversible</b>. Your account cannot be recovered after deletion. You will be logged out immediately."
          values={{ b: (chunks) => <span className="font-semibold text-destructive">{chunks}</span> }}
        />
      )}
    />
  );
}
