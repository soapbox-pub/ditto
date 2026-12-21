import type { ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';
import type { NostrEvent } from '@nostrify/nostrify';

import { cn } from '@/lib/utils';

import { useZapReceiptVerdict } from '@/hooks/useZapReceiptCheck';
import { isDisplayableZap, type ZapReceiptVerdict } from '@/lib/zapReceipt';

/**
 * Renders `children` only once a kind 9735 zap receipt checks out: well-formed
 * and signed by the recipient's lightning provider (see `judgeZapReceipt`).
 * A forged receipt renders `fallback`; one still being checked renders
 * `pending` (nothing by default), so a forged zap never flashes in.
 * Anything other than a kind 9735 renders as-is.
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
  if (verdict === 'pending') return <>{pending}</>;
  if (!isDisplayableZap(verdict)) return <>{fallback}</>;
  return <>{children}</>;
}

/** Shown in place of a zap receipt that failed the check. */
export function UnverifiedZapNotice({ className }: { className?: string }) {
  return (
    <p className={cn('text-sm text-muted-foreground', className)} data-testid="zap-unverified">
      <FormattedMessage
        id="zapReceipt.forged"
        defaultMessage="This zap isn't signed by the recipient's wallet, so it can't be trusted."
      />
    </p>
  );
}
