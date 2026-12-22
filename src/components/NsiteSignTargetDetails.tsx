import type { ReactNode } from 'react';
import { defineMessages, useIntl } from 'react-intl';

import { getKindLabel } from '@/lib/kindLabels';
import { MAX_LISTED_TARGETS, type NsiteSignTarget } from '@/lib/nsiteSignTargets';
import { tryNpubEncode } from '@/lib/safeNip19';

const messages = defineMessages({
  url: { id: 'nsite.target.url', defaultMessage: 'Logs you in to' },
  method: { id: 'nsite.target.method', defaultMessage: 'Method' },
  action: { id: 'nsite.target.action', defaultMessage: 'Action' },
  server: { id: 'nsite.target.server', defaultMessage: 'Server' },
  anyServer: { id: 'nsite.target.anyServer', defaultMessage: 'Any Blossom server' },
  files: { id: 'nsite.target.files', defaultMessage: 'Files' },
  relay: { id: 'nsite.target.relay', defaultMessage: 'Logs you in to relay' },
  deletes: { id: 'nsite.target.deletes', defaultMessage: 'Deletes' },
  deleteCount: {
    id: 'nsite.target.deleteCount',
    defaultMessage: '{count, plural, =0 {nothing listed} one {# item} other {# items}}',
  },
  kinds: { id: 'nsite.target.kinds', defaultMessage: 'Kinds' },
  targets: { id: 'nsite.target.targets', defaultMessage: 'Targets' },
  preview: { id: 'nsite.target.preview', defaultMessage: 'Includes' },
  peer: { id: 'nsite.target.peer', defaultMessage: 'Signer message to' },
  wallet: { id: 'nsite.target.wallet', defaultMessage: 'Wallet request to' },
  walletWarning: {
    id: 'nsite.target.walletWarning',
    defaultMessage: "A wallet request can pay from your wallet. Its contents are encrypted, so what it asks for can't be shown.",
  },
  unknown: { id: 'nsite.target.unknown', defaultMessage: 'Not given' },
  more: { id: 'nsite.target.more', defaultMessage: 'and {count} more' },
  alwaysAsk: {
    id: 'nsite.target.alwaysAsk',
    defaultMessage: 'This acts as you elsewhere, so it is asked about every time.',
  },
});

function short(value: string): string {
  return value.length > 20 ? `${value.slice(0, 10)}…${value.slice(-6)}` : value;
}

/**
 * The specifics of a signature that is asked about every time: the URL and
 * method an HTTP auth unlocks, the Blossom action, servers and file hashes,
 * the relay an AUTH logs in to, what a deletion deletes, or the wallet a
 * wallet request goes to.
 */
export function NsiteSignTargetDetails({ target }: { target: NsiteSignTarget }) {
  const intl = useIntl();
  const unknown = intl.formatMessage(messages.unknown);

  const list = (values: string[], format: (v: string) => string = short): string => {
    const shown = values.slice(0, MAX_LISTED_TARGETS).map(format).join(', ');
    const rest = values.length - MAX_LISTED_TARGETS;
    return rest > 0 ? `${shown} ${intl.formatMessage(messages.more, { count: rest })}` : shown;
  };

  const rows: { label: string; value: ReactNode; mono?: boolean }[] = [];
  let note: string | undefined;
  switch (target.type) {
    case 'httpAuth':
      rows.push({ label: intl.formatMessage(messages.url), value: target.url ?? unknown, mono: true });
      rows.push({ label: intl.formatMessage(messages.method), value: target.method ?? unknown, mono: true });
      break;
    case 'blossomAuth':
      rows.push({ label: intl.formatMessage(messages.action), value: target.action ?? unknown, mono: true });
      rows.push({
        label: intl.formatMessage(messages.server),
        value: target.servers.length ? list(target.servers, (v) => v) : intl.formatMessage(messages.anyServer),
        mono: target.servers.length > 0,
      });
      if (target.hashes.length) rows.push({ label: intl.formatMessage(messages.files), value: list(target.hashes), mono: true });
      break;
    case 'relayAuth':
      rows.push({ label: intl.formatMessage(messages.relay), value: target.relay ?? unknown, mono: true });
      break;
    case 'deletion': {
      const count = target.ids.length + target.coordinates.length;
      rows.push({ label: intl.formatMessage(messages.deletes), value: intl.formatMessage(messages.deleteCount, { count }) });
      if (target.kinds.length) {
        rows.push({
          label: intl.formatMessage(messages.kinds),
          value: intl.formatList([...new Set(target.kinds)].slice(0, MAX_LISTED_TARGETS).map((k) => getKindLabel(intl, k))),
        });
      }
      if (count) rows.push({ label: intl.formatMessage(messages.targets), value: list([...target.ids, ...target.coordinates]), mono: true });
      for (const preview of target.previews) {
        rows.push({
          label: intl.formatMessage(messages.preview),
          value: `${getKindLabel(intl, preview.kind)}: ${preview.content || '—'}`,
        });
      }
      break;
    }
    case 'nip46':
      rows.push({
        label: intl.formatMessage(messages.peer),
        value: target.peer ? short(tryNpubEncode(target.peer) ?? target.peer) : unknown,
        mono: true,
      });
      break;
    case 'nwc':
      rows.push({
        label: intl.formatMessage(messages.wallet),
        value: target.wallet ? short(tryNpubEncode(target.wallet) ?? target.wallet) : unknown,
        mono: true,
      });
      note = intl.formatMessage(messages.walletWarning);
      break;
  }

  return (
    <div className="rounded-lg border border-border-subtle bg-muted/30 p-3 space-y-1.5" data-testid="nsite-sign-target">
      <dl className="space-y-1.5">
        {rows.map((row, i) => (
          <div key={i} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{row.label}</dt>
            <dd className={row.mono ? 'text-xs font-mono break-all' : 'text-sm break-words line-clamp-3'}>{row.value}</dd>
          </div>
        ))}
      </dl>
      {note && <p className="text-sm">{note}</p>}
      <p className="text-xs text-muted-foreground">{intl.formatMessage(messages.alwaysAsk)}</p>
    </div>
  );
}
