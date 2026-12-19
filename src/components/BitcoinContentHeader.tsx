import { useEffect, useState, type ReactNode } from 'react';
import { FormattedMessage, useIntl, type IntlShape } from 'react-intl';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bitcoin,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Hash,
  Layers,
  RefreshCw,
  Weight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useBitcoinTx } from '@/hooks/useBitcoinTx';
import { useBitcoinAddress } from '@/hooks/useBitcoinAddress';
import { satsToBTC, satsToUSD, formatSats, formatBTC } from '@/lib/bitcoinMoney';
import type { TxDetail, TxInput, TxOutput } from '@/lib/bitcoin';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function truncateMiddle(str: string, startLen = 8, endLen = 8): string {
  if (str.length <= startLen + endLen + 3) return str;
  return `${str.slice(0, startLen)}...${str.slice(-endLen)}`;
}

/**
 * A link from one chain page to another (a transaction's addresses, an
 * address's transactions), rendered as a button that navigates in the app
 * rather than an `<a href>`.
 *
 * The chain is an endless graph: every transaction links to its addresses and
 * every address to its transactions, so as real links these pages hand a
 * crawler billions of URLs. One headless-browser spider spent from Nov 2026
 * fetching ~100,000 of them a day from ditto.pub, each page load also pulling
 * the explorer API through the visitor. Without an href there is nothing to
 * harvest, while people can still click through.
 */
function ChainLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(to)} className={`text-left cursor-pointer ${className ?? ''}`}>
      {children}
    </button>
  );
}

/** Ask search engines not to index chain pages or follow anything on them. */
function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
}

function CopyButton({ text }: { text: string }) {
  const intl = useIntl();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard not available
    }
  };

  return (
    <button
      onClick={handleCopy}
      className="p-1 rounded hover:bg-muted/50 transition-colors text-muted-foreground hover:text-foreground cursor-pointer"
      title={intl.formatMessage({ id: 'bitcoin.copy', defaultMessage: 'Copy' })}
      aria-label={intl.formatMessage({ id: 'bitcoin.copy', defaultMessage: 'Copy' })}
    >
      {copied ? <Check className="size-3.5 text-green-500" /> : <Copy className="size-3.5" />}
    </button>
  );
}

/** Format a unix timestamp as a readable date string. */
function formatBlockTime(timestamp: number, intl: IntlShape): string {
  const date = new Date(timestamp * 1000);
  return intl.formatDate(date, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/** Format a large number with locale separators. */
function formatNumber(n: number, locale: string): string {
  return n.toLocaleString(locale);
}

// ---------------------------------------------------------------------------
// Bitcoin Transaction Header
// ---------------------------------------------------------------------------

export function BitcoinTxHeader({ txid }: { txid: string }) {
  const intl = useIntl();
  const { tx, btcPrice, isLoading, error } = useBitcoinTx(txid);
  useNoIndex();

  if (isLoading) return <TxSkeleton />;

  if (error || !tx) {
    return (
      <div className="rounded-2xl border border-border-subtle p-6 text-center space-y-3">
        <Bitcoin className="size-10 mx-auto text-muted-foreground/40" />
        <p className="text-sm text-destructive"><FormattedMessage id="bitcoin.tx.loadFailed" defaultMessage="Failed to load transaction" /></p>
        <p className="text-xs text-muted-foreground font-mono break-all">{txid}</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border-subtle overflow-hidden">
      {/* Header */}
      <div className="p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className={`flex items-center justify-center size-10 rounded-full ${
            tx.confirmed
              ? 'bg-green-500/10 text-green-600 dark:text-green-400'
              : 'bg-orange-500/10 text-orange-600 dark:text-orange-400'
          }`}>
            {tx.confirmed ? <Check className="size-5" /> : <Clock className="size-5" />}
          </div>
          <div>
            <h2 className="text-lg font-bold">
              {tx.confirmed
                ? <FormattedMessage id="bitcoin.tx.confirmed" defaultMessage="Confirmed" />
                : <FormattedMessage id="bitcoin.tx.unconfirmed" defaultMessage="Unconfirmed" />}
            </h2>
            {tx.blockTime && (
              <p className="text-sm text-muted-foreground">{formatBlockTime(tx.blockTime, intl)}</p>
            )}
          </div>
        </div>

        {/* Transaction ID */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider"><FormattedMessage id="bitcoin.tx.transactionId" defaultMessage="Transaction ID" /></p>
          <div className="flex items-center gap-2">
            <p className="text-sm font-mono text-foreground break-all">{tx.txid}</p>
            <CopyButton text={tx.txid} />
          </div>
        </div>

        {/* Stats grid */}
        <div className="grid grid-cols-2 gap-3">
          {tx.confirmed && tx.blockHeight !== undefined && (
            <StatCard icon={<Layers className="size-3.5" />} label={<FormattedMessage id="bitcoin.tx.block" defaultMessage="Block" />} value={formatNumber(tx.blockHeight, intl.locale)} />
          )}
          <StatCard icon={<Weight className="size-3.5" />} label={<FormattedMessage id="bitcoin.tx.size" defaultMessage="Size" />} value={`${formatNumber(tx.weight / 4, intl.locale)} vB`} />
          <StatCard
            icon={<Bitcoin className="size-3.5" />}
            label={<FormattedMessage id="bitcoin.tx.fee" defaultMessage="Fee" />}
            value={`${formatSats(tx.fee, intl.locale)} sat`}
            subtitle={`${(tx.fee / (tx.weight / 4)).toFixed(1)} sat/vB`}
          />
          <StatCard
            icon={<Hash className="size-3.5" />}
            label={<FormattedMessage id="bitcoin.tx.amount" defaultMessage="Amount" />}
            value={`${formatBTC(tx.totalOutput)} BTC`}
            subtitle={btcPrice ? satsToUSD(tx.totalOutput, btcPrice, intl.locale) : undefined}
          />
        </div>
      </div>

      {/* Inputs → Outputs flow */}
      <div className="border-t border-border">
        <TxFlow tx={tx} btcPrice={btcPrice} />
      </div>

      {/* Footer: link to mempool.space */}
      <div className="border-t border-border px-5 py-2.5">
        <a
          href={`https://mempool.space/tx/${txid}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <Bitcoin className="size-3.5" />
          <span><FormattedMessage id="bitcoin.viewOnMempool" defaultMessage="View on mempool.space" /></span>
          <ExternalLink className="size-3" />
        </a>
      </div>
    </div>
  );
}

function StatCard({ icon, label, value, subtitle }: { icon: React.ReactNode; label: React.ReactNode; value: string; subtitle?: string }) {
  return (
    <div className="rounded-xl bg-secondary/40 px-3.5 py-2.5 space-y-0.5">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        <span>{label}</span>
      </div>
      <p className="text-sm font-semibold">{value}</p>
      {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
    </div>
  );
}

/** Inputs → Outputs visualization, mempool.space-style. */
function TxFlow({ tx, btcPrice }: { tx: TxDetail; btcPrice?: number }) {
  return (
    <div className="p-4 space-y-3">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground uppercase tracking-wider px-1">
        <span><FormattedMessage id="bitcoin.tx.inputs" defaultMessage="{count, plural, one {# Input} other {# Inputs}}" values={{ count: tx.inputs.length }} /></span>
        <ArrowRight className="size-3" />
        <span><FormattedMessage id="bitcoin.tx.outputs" defaultMessage="{count, plural, one {# Output} other {# Outputs}}" values={{ count: tx.outputs.length }} /></span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Inputs */}
        <div className="space-y-1.5">
          {tx.inputs.slice(0, 10).map((input, i) => (
            <TxInputRow key={`${input.txid}-${input.vout}-${i}`} input={input} btcPrice={btcPrice} />
          ))}
          {tx.inputs.length > 10 && (
            <p className="text-xs text-muted-foreground text-center py-1">
              <FormattedMessage id="bitcoin.tx.moreInputs" defaultMessage="{count, plural, one {+# more input} other {+# more inputs}}" values={{ count: tx.inputs.length - 10 }} />
            </p>
          )}
        </div>

        {/* Outputs */}
        <div className="space-y-1.5">
          {tx.outputs.slice(0, 10).map((output, i) => (
            <TxOutputRow key={`${output.address ?? 'op_return'}-${i}`} output={output} btcPrice={btcPrice} />
          ))}
          {tx.outputs.length > 10 && (
            <p className="text-xs text-muted-foreground text-center py-1">
              <FormattedMessage id="bitcoin.tx.moreOutputs" defaultMessage="{count, plural, one {+# more output} other {+# more outputs}}" values={{ count: tx.outputs.length - 10 }} />
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function TxInputRow({ input, btcPrice }: { input: TxInput; btcPrice?: number }) {
  const intl = useIntl();
  if (input.isCoinbase) {
    return (
      <div className="rounded-lg bg-amber-500/5 border border-amber-500/20 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-amber-600 dark:text-amber-400">Coinbase</span>
          <span className="text-xs font-mono">{formatBTC(input.value)} BTC</span>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg bg-red-500/5 border border-red-500/10 px-3 py-2 space-y-0.5">
      <div className="flex items-center justify-between gap-2">
        {input.address ? (
          <ChainLink
            to={`/i/bitcoin:address:${input.address}`}
            className="text-xs font-mono text-red-600 dark:text-red-400 hover:underline truncate"
          >
            {truncateMiddle(input.address, 10, 6)}
          </ChainLink>
        ) : (
          <span className="text-xs text-muted-foreground"><FormattedMessage id="bitcoin.tx.unknownAddress" defaultMessage="Unknown" /></span>
        )}
        <span className="text-xs font-mono shrink-0">{formatBTC(input.value)} BTC</span>
      </div>
      {btcPrice !== undefined && (
        <p className="text-[10px] text-muted-foreground text-right">{satsToUSD(input.value, btcPrice, intl.locale)}</p>
      )}
    </div>
  );
}

function TxOutputRow({ output, btcPrice }: { output: TxOutput; btcPrice?: number }) {
  const intl = useIntl();
  const isOpReturn = output.scriptpubkeyType === 'op_return';

  if (isOpReturn) {
    return (
      <div className="rounded-lg bg-secondary/60 border border-border-subtle px-3 py-2">
        <span className="text-xs text-muted-foreground">OP_RETURN</span>
      </div>
    );
  }

  return (
    <div className="rounded-lg bg-green-500/5 border border-green-500/10 px-3 py-2 space-y-0.5">
      <div className="flex items-center justify-between gap-2">
        {output.address ? (
          <ChainLink
            to={`/i/bitcoin:address:${output.address}`}
            className="text-xs font-mono text-green-600 dark:text-green-400 hover:underline truncate"
          >
            {truncateMiddle(output.address, 10, 6)}
          </ChainLink>
        ) : (
          <span className="text-xs text-muted-foreground"><FormattedMessage id="bitcoin.tx.unknownAddress" defaultMessage="Unknown" /></span>
        )}
        <span className="text-xs font-mono shrink-0">{formatBTC(output.value)} BTC</span>
      </div>
      {btcPrice !== undefined && (
        <p className="text-[10px] text-muted-foreground text-right">{satsToUSD(output.value, btcPrice, intl.locale)}</p>
      )}
    </div>
  );
}

function TxSkeleton() {
  return (
    <div className="rounded-2xl border border-border-subtle overflow-hidden">
      <div className="p-5 space-y-4">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-3.5 w-40" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-4 w-full" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
        </div>
      </div>
      <div className="border-t border-border p-4 space-y-3">
        <Skeleton className="h-3 w-32" />
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-12 rounded-lg" />
            <Skeleton className="h-12 rounded-lg" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-12 rounded-lg" />
            <Skeleton className="h-12 rounded-lg" />
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Bitcoin Address Header
// ---------------------------------------------------------------------------

export function BitcoinAddressHeader({ address }: { address: string }) {
  const intl = useIntl();
  const { addressDetail, btcPrice, isLoading, error, refetch } = useBitcoinAddress(address);
  useNoIndex();

  if (isLoading) return <AddressSkeleton />;

  if (error || !addressDetail) {
    return (
      <div className="rounded-2xl border border-border-subtle p-6 text-center space-y-3">
        <Bitcoin className="size-10 mx-auto text-muted-foreground/40" />
        <p className="text-sm text-destructive"><FormattedMessage id="bitcoin.address.loadFailed" defaultMessage="Failed to load address" /></p>
        <p className="text-xs text-muted-foreground font-mono break-all">{address}</p>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          <RefreshCw className="size-3.5 mr-1.5" />
          <FormattedMessage id="bitcoin.address.retry" defaultMessage="Retry" />
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border-subtle overflow-hidden">
      {/* Header */}
      <div className="p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center size-10 rounded-full bg-primary/10 text-primary">
            <Bitcoin className="size-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold"><FormattedMessage id="bitcoin.address.title" defaultMessage="Bitcoin Address" /></h2>
            <p className="text-xs text-muted-foreground">
              <FormattedMessage
                id="bitcoin.address.transactionCount"
                defaultMessage="{count, plural, one {# transaction} other {# transactions}}"
                values={{ count: addressDetail.txCount + addressDetail.pendingTxCount }}
              />
            </p>
          </div>
        </div>

        {/* Address */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider"><FormattedMessage id="bitcoin.address.address" defaultMessage="Address" /></p>
          <div className="flex items-center gap-2">
            <p className="text-sm font-mono text-foreground break-all">{address}</p>
            <CopyButton text={address} />
          </div>
        </div>

        {/* Balance hero */}
        <div className="rounded-xl bg-secondary/40 p-4 text-center space-y-1">
          <p className="text-xs text-muted-foreground uppercase tracking-wider"><FormattedMessage id="bitcoin.address.balance" defaultMessage="Balance" /></p>
          <p className="text-3xl font-bold tracking-tight">
            {btcPrice ? satsToUSD(addressDetail.totalBalance, btcPrice, intl.locale) : `${formatBTC(addressDetail.totalBalance)} BTC`}
          </p>
          <p className="text-sm text-muted-foreground">
            {formatBTC(addressDetail.totalBalance)} BTC
          </p>
          {addressDetail.pendingBalance !== 0 && (
            <p className="flex items-center justify-center gap-1 text-xs text-orange-500 dark:text-orange-400 pt-1">
              <RefreshCw className="size-3 animate-spin" />
              <FormattedMessage
                id="bitcoin.address.pending"
                defaultMessage="{amount} pending"
                values={{
                  amount: btcPrice
                    ? satsToUSD(addressDetail.pendingBalance, btcPrice, intl.locale)
                    : `${formatBTC(addressDetail.pendingBalance)} BTC`,
                }}
              />
            </p>
          )}
        </div>

        {/* Stats grid */}
        <div className="grid grid-cols-2 gap-3">
          <StatCard
            icon={<ArrowDownLeft className="size-3.5" />}
            label={<FormattedMessage id="bitcoin.address.totalReceived" defaultMessage="Total Received" />}
            value={`${formatBTC(addressDetail.totalReceived)} BTC`}
            subtitle={btcPrice ? satsToUSD(addressDetail.totalReceived, btcPrice, intl.locale) : undefined}
          />
          <StatCard
            icon={<ArrowUpRight className="size-3.5" />}
            label={<FormattedMessage id="bitcoin.address.totalSent" defaultMessage="Total Sent" />}
            value={`${formatBTC(addressDetail.totalSent)} BTC`}
            subtitle={btcPrice ? satsToUSD(addressDetail.totalSent, btcPrice, intl.locale) : undefined}
          />
        </div>
      </div>

      {/* Recent Transactions */}
      {addressDetail.recentTxs.length > 0 && (
        <div className="border-t border-border">
          <div className="px-5 py-3">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              <FormattedMessage id="bitcoin.address.recentTransactions" defaultMessage="Recent Transactions" />
            </p>
          </div>
          <div className="divide-y divide-border">
            {addressDetail.recentTxs.slice(0, 10).map((tx) => (
              <AddressTxRow key={tx.txid} tx={tx} btcPrice={btcPrice} />
            ))}
          </div>
          {addressDetail.recentTxs.length > 10 && (
            <div className="px-5 py-3 text-center">
              <p className="text-xs text-muted-foreground">
                <FormattedMessage
                  id="bitcoin.address.moreTransactions"
                  defaultMessage="{count, plural, one {# more transaction} other {# more transactions}}"
                  values={{ count: addressDetail.txCount - 10 }}
                />
              </p>
            </div>
          )}
        </div>
      )}

      {/* Footer: link to mempool.space */}
      <div className="border-t border-border px-5 py-2.5">
        <a
          href={`https://mempool.space/address/${address}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <Bitcoin className="size-3.5" />
          <span><FormattedMessage id="bitcoin.viewOnMempool" defaultMessage="View on mempool.space" /></span>
          <ExternalLink className="size-3" />
        </a>
      </div>
    </div>
  );
}

function AddressTxRow({ tx, btcPrice }: { tx: { txid: string; amount: number; type: 'receive' | 'send'; confirmed: boolean; timestamp?: number }; btcPrice?: number }) {
  const intl = useIntl();
  const isReceive = tx.type === 'receive';

  return (
    <ChainLink
      to={`/i/bitcoin:tx:${tx.txid}`}
      className="flex w-full items-center justify-between py-3 px-5 hover:bg-muted/50 transition-colors"
    >
      <div className="flex items-center gap-3">
        <div className={`flex items-center justify-center size-8 rounded-full ${
          isReceive
            ? 'bg-green-500/10 text-green-600 dark:text-green-400'
            : 'bg-red-500/10 text-red-600 dark:text-red-400'
        }`}>
          {isReceive ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
        </div>
        <div>
          <p className="text-sm font-medium">
            {isReceive
              ? <FormattedMessage id="bitcoin.address.received" defaultMessage="Received" />
              : <FormattedMessage id="bitcoin.address.sent" defaultMessage="Sent" />}
          </p>
          <p className="text-xs text-muted-foreground font-mono">{truncateMiddle(tx.txid, 8, 8)}</p>
        </div>
      </div>
      <div className="text-right">
        <p className={`text-sm font-medium ${
          isReceive ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'
        }`}>
          {isReceive ? '+' : '-'}{formatBTC(tx.amount)} BTC
        </p>
        {btcPrice && (
          <p className="text-xs text-muted-foreground">
            {satsToUSD(tx.amount, btcPrice, intl.locale)}
          </p>
        )}
      </div>
    </ChainLink>
  );
}

function AddressSkeleton() {
  return (
    <div className="rounded-2xl border border-border-subtle overflow-hidden">
      <div className="p-5 space-y-4">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-3.5 w-24" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-4 w-full" />
        </div>
        <div className="rounded-xl bg-secondary/40 p-4 space-y-2 flex flex-col items-center">
          <Skeleton className="h-3 w-12" />
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-4 w-28" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Compact previews (used in NoteCard embeds, hover cards, etc.)
// ---------------------------------------------------------------------------

/** Compact preview for a Bitcoin transaction — fetches real data. */
export function BitcoinTxPreview({ txid, link }: { txid: string; link: string }) {
  const intl = useIntl();
  const { tx, btcPrice, isLoading } = useBitcoinTx(txid);

  if (isLoading) {
    return (
      <div className="px-4 py-3 border-b border-border">
        <div className="flex items-center gap-3">
          <Skeleton className="size-12 rounded-lg shrink-0" />
          <div className="flex-1 min-w-0 space-y-1.5">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        </div>
      </div>
    );
  }

  const amount = tx ? tx.totalOutput : 0;
  const fee = tx?.fee ?? 0;

  return (
    <Link
      to={link}
      className="flex items-center gap-3 px-4 py-3 border-b border-border hover:bg-secondary/30 transition-colors"
    >
      <div className="size-12 rounded-lg bg-orange-500/10 flex items-center justify-center shrink-0">
        <Bitcoin className="size-5 text-orange-600 dark:text-orange-400" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Bitcoin className="size-3 shrink-0" />
          <span><FormattedMessage id="bitcoin.preview.transaction" defaultMessage="Bitcoin Transaction" /></span>
          {tx && (
            <span className={tx.confirmed
              ? 'text-green-600 dark:text-green-400'
              : 'text-yellow-600 dark:text-yellow-400'
            }>
              {tx.confirmed
                ? <FormattedMessage id="bitcoin.tx.confirmed" defaultMessage="Confirmed" />
                : <FormattedMessage id="bitcoin.tx.unconfirmed" defaultMessage="Unconfirmed" />}
            </span>
          )}
        </div>
        <p className="text-sm font-medium truncate mt-0.5">
          {tx ? `${satsToBTC(amount)} BTC` : truncateMiddle(txid, 12, 8)}
          {tx && btcPrice ? (
            <span className="text-muted-foreground font-normal"> ({satsToUSD(amount, btcPrice, intl.locale)})</span>
          ) : null}
        </p>
        {tx && (
          <p className="text-xs text-muted-foreground truncate">
            {tx.blockHeight
              ? <FormattedMessage id="bitcoin.preview.feeAndBlock" defaultMessage="Fee {fee} sats · Block {height}" values={{ fee: formatSats(fee, intl.locale), height: formatNumber(tx.blockHeight, intl.locale) }} />
              : <FormattedMessage id="bitcoin.preview.fee" defaultMessage="Fee {fee} sats" values={{ fee: formatSats(fee, intl.locale) }} />}
          </p>
        )}
      </div>
      <ExternalLink className="size-4 text-muted-foreground shrink-0" />
    </Link>
  );
}

/** Compact preview for a Bitcoin address — fetches real data. */
export function BitcoinAddressPreview({ address, link }: { address: string; link: string }) {
  const intl = useIntl();
  const { addressDetail, btcPrice, isLoading } = useBitcoinAddress(address);

  if (isLoading) {
    return (
      <div className="px-4 py-3 border-b border-border">
        <div className="flex items-center gap-3">
          <Skeleton className="size-12 rounded-lg shrink-0" />
          <div className="flex-1 min-w-0 space-y-1.5">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        </div>
      </div>
    );
  }

  const balance = addressDetail?.totalBalance ?? 0;
  const txCount = addressDetail ? addressDetail.txCount + addressDetail.pendingTxCount : 0;

  return (
    <Link
      to={link}
      className="flex items-center gap-3 px-4 py-3 border-b border-border hover:bg-secondary/30 transition-colors"
    >
      <div className="size-12 rounded-lg bg-orange-500/10 flex items-center justify-center shrink-0">
        <Bitcoin className="size-5 text-orange-600 dark:text-orange-400" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Bitcoin className="size-3 shrink-0" />
          <span><FormattedMessage id="bitcoin.address.title" defaultMessage="Bitcoin Address" /></span>
        </div>
        <p className="text-sm font-medium truncate mt-0.5">
          {addressDetail ? `${satsToBTC(balance)} BTC` : truncateMiddle(address, 12, 8)}
          {addressDetail && btcPrice ? (
            <span className="text-muted-foreground font-normal"> ({satsToUSD(balance, btcPrice, intl.locale)})</span>
          ) : null}
        </p>
        {addressDetail && (
          <p className="text-xs text-muted-foreground truncate">
            <FormattedMessage
              id="bitcoin.address.transactionCount"
              defaultMessage="{count, plural, one {# transaction} other {# transactions}}"
              values={{ count: txCount }}
            />
            {' · '}
            <span className="font-mono">{truncateMiddle(address, 8, 6)}</span>
          </p>
        )}
      </div>
      <ExternalLink className="size-4 text-muted-foreground shrink-0" />
    </Link>
  );
}
