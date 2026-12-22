import type { ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';
import type { NostrEvent } from '@nostrify/nostrify';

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
 * default), so a forged zap never flashes in. Anything else renders as-is.
 */
export function ZapReceiptGate({
  receipt,
  children,
  fallback = null,
  pending = null,
}: {
  receipt: NostrEvent;
  children: ReactNode;
  fallback?: ReactNode;
  pending?: ReactNode;
}) {
  const verdict: ZapReceiptVerdict = useZapReceiptVerdict(receipt);
  const onchain = useVerifiedOnchainZap(receipt.kind === 8333 ? receipt : undefined);
  if (receipt.kind === 8333) {
    if (onchain === undefined) return <>{pending}</>;
    return <>{onchain ? children : fallback}</>;
  }
  if (verdict === 'pending') return <>{pending}</>;
  if (!isDisplayableZap(verdict)) return <>{fallback}</>;
  return <>{children}</>;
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
