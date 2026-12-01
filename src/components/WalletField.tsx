import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Check, Copy, ExternalLink, QrCode, Send, Wallet } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';
import QRCode from 'qrcode';

import { WalletChainIcon } from '@/components/icons/WalletChainIcon';
import { MountOnOpen } from '@/components/MountOnOpen';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useToast } from '@/hooks/useToast';
import { openUrl } from '@/lib/downloadFile';
import { resolveSchemeUri } from '@/lib/schemeUri';
import { cn } from '@/lib/utils';
import type { WalletFieldInfo } from '@/lib/walletFields';

interface WalletFieldProps {
  info: WalletFieldInfo;
  /**
   * The profile's owner. The in-app Send action only shows on someone else's
   * profile, for a logged-in viewer.
   */
  ownerPubkey?: string;
  /** `card` for the profile sidebar, `inline` for the compact mobile list. */
  variant: 'card' | 'inline';
}

const iconButton =
  'inline-flex items-center justify-center p-1.5 rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Copy-to-clipboard with a short-lived "copied" state and a toast. */
function useCopyAddress(info: WalletFieldInfo) {
  const intl = useIntl();
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(info.address);
    } catch {
      return;
    }
    setCopied(true);
    toast({
      title: intl.formatMessage({ id: 'walletField.copied', defaultMessage: 'Copied' }),
      description: intl.formatMessage(
        { id: 'walletField.copiedDescription', defaultMessage: '{name} address copied to clipboard' },
        { name: info.chain.name },
      ),
    });
    setTimeout(() => setCopied(false), 2000);
  };

  return { copied, copy };
}

/** Whether to offer paying this address from the viewer's Ditto wallet. */
function useSendTarget(info: WalletFieldInfo, ownerPubkey: string | undefined) {
  const { user } = useCurrentUser();
  const navigate = useNavigate();
  if (!info.chain.inApp || !info.valid || !info.uri) return undefined;
  if (!user || !ownerPubkey || user.pubkey === ownerPubkey) return undefined;
  const target = resolveSchemeUri(info.uri);
  if (!target) return undefined;
  return () => navigate(target.path, { state: target.state });
}

/** An address that keeps its last characters visible when it's cut short. */
function AddressText({ address, className }: { address: string; className?: string }) {
  const tail = address.length > 16 ? address.slice(-6) : '';
  return (
    <span className={cn('flex min-w-0 font-mono', className)} title={address}>
      <span className="truncate">{tail ? address.slice(0, -6) : address}</span>
      {tail && <span className="shrink-0">{tail}</span>}
    </span>
  );
}

/**
 * A wallet address from a profile field (`$BTC`, `$XMR`, …): the chain's
 * logo and name, the address, and ways to pay it — copy, a QR code, the
 * block explorer, a wallet app, and Ditto's own wallet for Bitcoin and Monero.
 */
export function WalletField({ info, ownerPubkey, variant }: WalletFieldProps) {
  const intl = useIntl();
  const [qrOpen, setQrOpen] = useState(false);
  const { copied, copy } = useCopyAddress(info);
  const send = useSendTarget(info, ownerPubkey);
  const { chain } = info;
  const showInvalid = !info.valid && chain.id !== 'generic';

  const copyLabel = intl.formatMessage(
    { id: 'walletField.copyAddress', defaultMessage: 'Copy {name} address' },
    { name: chain.name },
  );
  const sendLabel = intl.formatMessage(
    { id: 'walletField.sendTitle', defaultMessage: 'Send {name} from your Ditto wallet' },
    { name: chain.name },
  );

  const qrButton = (
    <Dialog open={qrOpen} onOpenChange={setQrOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className={iconButton}
          aria-label={intl.formatMessage({ id: 'walletField.showQr', defaultMessage: 'Show QR code' })}
          title={intl.formatMessage({ id: 'walletField.showQr', defaultMessage: 'Show QR code' })}
        >
          <QrCode className="size-4" />
        </button>
      </DialogTrigger>
      {/* The dialog draws its QR code on mount; a closed dialog still mounts it. */}
      <MountOnOpen open={qrOpen}>
        <WalletQRDialog info={info} onSend={send && (() => { setQrOpen(false); send(); })} />
      </MountOnOpen>
    </Dialog>
  );

  const sendButton = send && (
    <button type="button" onClick={send} className={iconButton} aria-label={sendLabel} title={sendLabel}>
      <Send className="size-4" />
    </button>
  );

  const explorerHost = info.explorerUrl ? new URL(info.explorerUrl).host : undefined;
  const explorerLink = info.explorerUrl && (
    <a
      href={info.explorerUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={iconButton}
      aria-label={intl.formatMessage({ id: 'walletField.viewOnExplorer', defaultMessage: 'View on {host}' }, { host: explorerHost })}
      title={intl.formatMessage({ id: 'walletField.viewOnExplorer', defaultMessage: 'View on {host}' }, { host: explorerHost })}
    >
      <ExternalLink className="size-4" />
    </a>
  );

  if (variant === 'inline') {
    return (
      <div className="flex items-center gap-2 min-w-0">
        <WalletChainIcon chain={chain} className="size-5" />
        <span className="text-sm font-semibold shrink-0">{chain.name}</span>
        {showInvalid && (
          <AlertTriangle
            className="size-3.5 shrink-0 text-amber-600 dark:text-amber-500"
            aria-label={intl.formatMessage({ id: 'walletField.invalidShort', defaultMessage: 'Unrecognized {name} address' }, { name: chain.name })}
          />
        )}
        <AddressText address={info.address} className="text-sm text-muted-foreground" />
        <div className="flex items-center shrink-0 -my-1">
          <button type="button" onClick={copy} className={iconButton} aria-label={copyLabel} title={copyLabel}>
            {copied ? <Check className="size-4 text-green-500" /> : <Copy className="size-4" />}
          </button>
          {qrButton}
          {sendButton}
          {explorerLink}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 min-w-0">
        <WalletChainIcon chain={chain} className="size-5" />
        <span className="font-semibold text-sm shrink-0">{chain.name}</span>
        {info.customLabel && (
          <span className="text-xs text-muted-foreground truncate">{info.customLabel}</span>
        )}
        <div className="ml-auto flex items-center shrink-0 -my-1">
          {sendButton}
          {qrButton}
          {explorerLink}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <AddressText address={info.address} className="flex-1 inset-well rounded-lg px-3 py-2 text-xs" />
        <Button onClick={copy} size="sm" className="shrink-0 rounded-lg font-semibold text-xs h-8" aria-label={copyLabel}>
          {copied ? <Check className="size-3.5" /> : <FormattedMessage id="walletField.copy" defaultMessage="Copy" />}
        </Button>
      </div>
      {showInvalid && <InvalidNotice name={chain.name} />}
    </div>
  );
}

function InvalidNotice({ name }: { name: string }) {
  return (
    <p className="flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-500 leading-snug">
      <AlertTriangle className="size-3.5 shrink-0 mt-px" />
      <span>
        <FormattedMessage
          id="walletField.invalid"
          defaultMessage="This doesn't look like a valid {name} address. Double-check it before sending anything."
          values={{ name }}
        />
      </span>
    </p>
  );
}

/** QR code, full address, and the ways to pay it. */
function WalletQRDialog({ info, onSend }: { info: WalletFieldInfo; onSend?: () => void }) {
  const intl = useIntl();
  const [qrUrl, setQrUrl] = useState('');
  const { copied, copy } = useCopyAddress(info);
  const { chain } = info;

  useEffect(() => {
    QRCode.toDataURL(info.qrPayload, {
      width: 280,
      margin: 2,
      color: { dark: '#000000', light: '#FFFFFF' },
    }).then(setQrUrl).catch(console.error);
  }, [info.qrPayload]);

  return (
    <DialogContent className="sm:max-w-[360px] p-6 overflow-hidden rounded-2xl [&>button]:top-6 [&>button]:right-6">
      <div className="min-w-0 space-y-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <WalletChainIcon chain={chain} className="size-7" />
            <span>{chain.name}</span>
            {chain.id !== 'generic' && (
              <span className="text-xs font-semibold text-muted-foreground bg-secondary rounded-full px-2 py-0.5">
                {chain.ticker}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="flex justify-center">
          <div className="bg-white p-3 rounded-xl">
            {qrUrl ? (
              <img
                src={qrUrl}
                alt={intl.formatMessage({ id: 'walletField.qrAlt', defaultMessage: '{name} QR code' }, { name: chain.name })}
                className="size-[220px]"
                decoding="async"
              />
            ) : (
              <div className="size-[220px] bg-muted animate-pulse rounded" />
            )}
          </div>
        </div>

        {/* The whole address, wrapped, so it can be checked character by character. */}
        <button
          type="button"
          onClick={copy}
          aria-label={intl.formatMessage({ id: 'walletField.copyAddress', defaultMessage: 'Copy {name} address' }, { name: chain.name })}
          className="flex items-start gap-2 w-full inset-well hover:bg-secondary/70 transition-colors rounded-lg pl-3 pr-2.5 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="min-w-0 font-mono text-xs break-all">{info.address}</span>
          <span className="shrink-0 ml-auto">
            {copied ? <Check className="size-4 text-green-500" /> : <Copy className="size-4 text-muted-foreground" />}
          </span>
        </button>

        {!info.valid && chain.id !== 'generic' && <InvalidNotice name={chain.name} />}

        {chain.id === 'xmr' && info.valid && (
          <p className="text-xs text-muted-foreground leading-snug">
            <FormattedMessage
              id="walletField.moneroPrivate"
              defaultMessage="No explorer link here: Monero keeps balances and payments private. That's the point."
            />
          </p>
        )}

        {(onSend || info.uri) && (
          <div className="grid gap-2">
            {onSend && (
              <Button onClick={onSend} className="w-full rounded-lg">
                <Send className="size-4" />
                <FormattedMessage id="walletField.sendWithDitto" defaultMessage="Send with Ditto" />
              </Button>
            )}
            {info.uri && (
              <Button
                variant={onSend ? 'outline' : 'default'}
                className="w-full rounded-lg"
                onClick={() => { void openUrl(info.uri!); }}
              >
                <Wallet className="size-4" />
                <FormattedMessage id="walletField.openInWallet" defaultMessage="Open in a wallet app" />
              </Button>
            )}
          </div>
        )}
      </div>
    </DialogContent>
  );
}
