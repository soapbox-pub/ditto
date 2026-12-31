import { profileName } from '@/lib/getDisplayName';
import { useEffect, useState } from 'react';
import * as nip19 from '@/lib/nip19';
import QRCode from 'qrcode';
import { Copy, Check } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';

import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useAuthor } from '@/hooks/useAuthor';
import { useShareOrigin } from '@/hooks/useShareOrigin';
import { getThemedQRColors } from '@/lib/qrColors';

interface FollowQRDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function FollowQRDialog({ open, onOpenChange }: FollowQRDialogProps) {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const author = useAuthor(user?.pubkey ?? '');
  const shareOrigin = useShareOrigin();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const metadata = author.data?.metadata;
  const displayName = user ? profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' }) : '';

  // Links to the profile, where following is an explicit tap. There used to be
  // a dedicated /follow/:npub landing page that published a contact-list update
  // on mount — merely opening the link was enough to rewrite the visitor's
  // social graph — so the route is gone and this shares the profile instead.
  const npub = user ? nip19.npubEncode(user.pubkey) : '';
  const followUrl = npub ? `${shareOrigin}/${npub}` : '';

  useEffect(() => {
    if (!followUrl || !open) return;

    const { dark, light } = getThemedQRColors();

    QRCode.toDataURL(followUrl, {
      width: 400,
      margin: 2,
      color: { dark, light },
      errorCorrectionLevel: 'M',
    })
      .then(setQrDataUrl)
      .catch(console.error);
  }, [followUrl, open]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(followUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  if (!user) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm p-6 flex flex-col items-center gap-5 rounded-2xl">
        <DialogTitle className="sr-only">
          <FormattedMessage id="followQr.title" defaultMessage="Share follow link" />
        </DialogTitle>

        {/* Avatar + name */}
        <div className="flex flex-col items-center gap-2">
          <Avatar shape={getAvatarShape(metadata)} className="size-16 ring-2 ring-secondary">
            <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
            <AvatarFallback className="text-xl font-semibold">
              <AvatarInitial name={displayName} id={user?.pubkey} />
            </AvatarFallback>
          </Avatar>
          <p className="text-sm text-muted-foreground text-center">
            <FormattedMessage
              id="followQr.scanToFollow"
              defaultMessage="Scan to follow <b>{name}</b>"
              values={{ name: displayName, b: (chunks) => <span className="text-foreground font-medium">{chunks}</span> }}
            />
          </p>
        </div>

        {/* QR code */}
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={intl.formatMessage({ id: 'followQr.qrAlt', defaultMessage: 'Follow QR code' })}
            className="w-full rounded-xl border border-border-subtle"
            style={{ imageRendering: 'pixelated' }}
            decoding="async"
          />
        ) : (
          <div className="w-full aspect-square rounded-xl border border-border-subtle bg-muted animate-pulse" />
        )}

        {/* Copy link */}
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          {copied
            ? <Check className="size-3.5 text-primary flex-shrink-0" />
            : <Copy className="size-3.5 flex-shrink-0" />}
          <span className="truncate max-w-64">{followUrl}</span>
        </button>
      </DialogContent>
    </Dialog>
  );
}
