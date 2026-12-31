import { FormattedMessage, useIntl } from 'react-intl';

import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { EmojifiedText } from '@/components/CustomEmoji';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuthor } from '@/hooks/useAuthor';
import { useRecipientIdentity } from '@/hooks/useRecipientIdentity';
import { getAvatarShape } from '@/lib/avatarShape';
import { profileName } from '@/lib/getDisplayName';
import { cn } from '@/lib/utils';

/**
 * "To" row naming who a zap or payment goes to: the avatar and name of the
 * pubkey that will be paid, with its verified NIP-05 or shortened npub.
 * Always drawn from the key being paid, never from the thing being zapped,
 * so a stream or post can't present itself as someone else while the money
 * goes to its publisher.
 */
export function ZapRecipientRow({ pubkey, className }: { pubkey: string; className?: string }) {
  const intl = useIntl();
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const name = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const identity = useRecipientIdentity(metadata?.nip05, pubkey);

  return (
    <div className={cn('flex items-center gap-3 rounded-2xl inset-well px-3 py-2 min-w-0', className)} data-testid="zap-recipient">
      {author.isLoading ? (
        <Skeleton className="size-9 rounded-full shrink-0" />
      ) : (
        <Avatar shape={getAvatarShape(metadata)} className="size-9 shrink-0">
          <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={name} />
          <AvatarFallback className="bg-primary/20 text-primary text-sm"><AvatarInitial name={name} id={pubkey} /></AvatarFallback>
        </Avatar>
      )}
      <div className="min-w-0 flex-1">
        <div className="text-[11px] text-muted-foreground leading-tight">
          <FormattedMessage id="zapDialog.recipient.to" defaultMessage="To" />
        </div>
        <div className="text-sm font-medium truncate" data-testid="zap-recipient-name">
          {author.isLoading ? <Skeleton className="h-4 w-24 mt-0.5" /> : author.data?.event
            ? <EmojifiedText tags={author.data.event.tags}>{name}</EmojifiedText>
            : name}
        </div>
        <div className={cn('text-xs text-muted-foreground truncate', !identity.verified && 'font-mono')}>
          {identity.text}
        </div>
      </div>
    </div>
  );
}
