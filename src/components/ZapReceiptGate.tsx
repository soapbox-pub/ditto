import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import type { NostrEvent } from '@nostrify/nostrify';

import { UnverifiedZapContext, useIsUnverifiedZap } from '@/contexts/UnverifiedZapContext';
import { cn } from '@/lib/utils';

import { useVerifiedOnchainZap } from '@/hooks/useOnchainZaps';
import { useZapReceiptVerdict } from '@/hooks/useZapReceiptCheck';
import { isDisplayableZap, type ZapReceiptVerdict } from '@/lib/zapReceipt';

/**
 * Renders `children` only once a zap checks out: a kind 9735 receipt must be
 * well-formed and signed by the recipient's lightning provider (see
 * `judgeZapReceipt`), and a kind 8333 on-chain zap must be verified against
 * its transaction (see `verifyOnchainZap`). A forged or failed zap renders
 * `fallback`; one still being checked renders `pending` (nothing by
 * default), so a forged zap never flashes in. An `unverified` receipt
 * renders `children` inside `UnverifiedZapContext`, so the card labels it
 * (see `UnverifiedZapLabel`). Pass the zapped event as `target` when it's
 * known: a receipt dated before it is forged. Anything else renders as-is.
 */
export function ZapReceiptGate({
  receipt,
  target,
  children,
  fallback = null,
  pending = null,
}: {
  receipt: NostrEvent;
  target?: NostrEvent;
  children: ReactNode;
  fallback?: ReactNode;
  pending?: ReactNode;
}) {
  const verdict: ZapReceiptVerdict = useZapReceiptVerdict(receipt, target);
  const onchain = useVerifiedOnchainZap(receipt.kind === 8333 ? receipt : undefined);
  if (receipt.kind === 8333) {
    if (onchain === undefined) return <>{pending}</>;
    return <>{onchain ? children : fallback}</>;
  }
  if (verdict === 'pending') return <>{pending}</>;
  if (!isDisplayableZap(verdict)) return <>{fallback}</>;
  return <UnverifiedZapContext.Provider value={verdict === 'unverified'}>{children}</UnverifiedZapContext.Provider>;
}

/**
 * Marks a zap receipt that couldn't be checked against a lightning provider
 * of the recipient's, so its sender and amount may be made up. With `own`,
 * the recipient is the user.
 */
export function UnverifiedZapLabel({ own, className }: { own?: boolean; className?: string }) {
  const intl = useIntl();
  return (
    <span
      className={cn('ml-1.5 shrink-0 rounded-full border border-border px-1.5 py-0.5 text-xs font-normal text-muted-foreground', className)}
      data-testid="zap-unverified-label"
      title={own
        ? intl.formatMessage({
          id: 'notifications.zapUnverified.title',
          defaultMessage: 'This receipt was not signed by a known lightning provider of yours, so the sender and amount may be made up.',
        })
        : intl.formatMessage({
          id: 'zapReceipt.unverified.title',
          defaultMessage: "This receipt was not signed by a known lightning provider of the recipient's, so the sender and amount may be made up.",
        })}
    >
      <FormattedMessage id="notifications.zapUnverified" defaultMessage="Unverified" />
    </span>
  );
}

/** Shown in place of a zap receipt (or, with `onchain`, an on-chain zap) that failed the check. */
export function UnverifiedZapNotice({ className, onchain }: { className?: string; onchain?: boolean }) {
  return (
    <p className={cn('text-sm text-muted-foreground', className)} data-testid="zap-unverified">
      {onchain ? (
        <FormattedMessage
          id="zapReceipt.onchainUnverified"
          defaultMessage="This on-chain zap couldn't be verified against its Bitcoin transaction, so it can't be trusted."
        />
      ) : (
        <FormattedMessage
          id="zapReceipt.forged"
          defaultMessage="This zap isn't signed by the recipient's wallet, so it can't be trusted."
        />
      )}
    </p>
  );
}

/** An {@link UnverifiedZapLabel}, shown only inside a gate that let an unverified receipt through. */
export function UnverifiedZapMark({ className }: { className?: string }) {
  return useIsUnverifiedZap() ? <UnverifiedZapLabel className={className} /> : null;
}
