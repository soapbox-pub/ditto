import { profileName } from '@/lib/getDisplayName';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import * as nip19 from '@/lib/nip19';
import { Zap } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';
import type { NostrEvent } from '@nostrify/nostrify';

import { EmojifiedText } from '@/components/CustomEmoji';
import { PeopleAvatarStack } from '@/components/PeopleAvatarStack';
import { ProfileHoverCard } from '@/components/ProfileHoverCard';

import { useAuthor } from '@/hooks/useAuthor';
import { useFormatMoney } from '@/hooks/useFormatMoney';
import { extractOnchainZapRecipients, useVerifiedOnchainZap } from '@/hooks/useOnchainZaps';
import { extractZapAmount, extractZapMessage } from '@/hooks/useEventInteractions';

import { isNostrId } from '@/lib/nostrId';

interface ZapContentProps {
  /** The zap event itself (kind 9735 Lightning receipt or kind 8333 on-chain). */
  event: NostrEvent;
  /**
   * If set, this is a profile-targeted zap and this pubkey is the
   * primary recipient (from the event's first `p` tag). Renders a muted
   * "Zapped @recipient" context line above the amount. For kind 8333
   * events with multiple `p` tags, the line is replaced with an avatar
   * stack and a "Zapped N people" label regardless of this prop. Omit
   * for note-zaps — those use `zappedBy` overlays on the target note.
   */
  recipientPubkey?: string;
}

/**
 * Renders the body of a standalone zap card: a muted "Zapped @recipient"
 * context line (for profile-targeted zaps), the prominent amber amount,
 * and the optional sender comment. Used inside `NoteCard`'s content
 * block for kind 9735 / 8333 events.
 *
 * For kind 8333 multi-recipient zaps (NIP-BC batch form with several `p`
 * tags) the recipient line collapses into an avatar stack and an
 * aggregate "Zapped N people" label.
 */
export function ZapContent({ event, recipientPubkey }: ZapContentProps) {
  const isOnchain = event.kind === 8333;

  // For on-chain zaps, verify the claimed amount against the underlying
  // Bitcoin transaction. Lightning zaps are trusted via the LNURL
  // server's signature, so we read the amount directly.
  const verified = useVerifiedOnchainZap(isOnchain ? event : undefined);
  const isVerifying = isOnchain && verified === undefined;
  const failedVerification = isOnchain && verified === null;

  // Multi-recipient detection — only applies to on-chain zaps. Lightning
  // receipts have a single `p` tag by spec.
  const recipientPubkeys = useMemo(
    () => (isOnchain ? extractOnchainZapRecipients(event) : []),
    [event, isOnchain],
  );
  const isMultiRecipient = isOnchain && recipientPubkeys.length > 1;

  // An on-chain zap's `amount` tag is self-reported, so only the verified
  // amount is ever shown: nothing while verifying, nothing if it fails.
  const sats = useMemo(() => {
    if (isOnchain) return verified?.amountSats ?? 0;
    return Math.floor(extractZapAmount(event) / 1000);
  }, [event, isOnchain, verified]);

  // Lightning zap messages live inside the embedded NIP-57 zap-request
  // JSON; on-chain zaps put the comment directly in `content`.
  const message = isOnchain ? event.content.trim() : extractZapMessage(event);

  const { format: formatMoney } = useFormatMoney();

  return (
    <div className="mt-2 space-y-2">
      {isMultiRecipient ? (
        <ZapMultiRecipientLine pubkeys={recipientPubkeys} />
      ) : recipientPubkey && isNostrId(recipientPubkey) ? (
        <ZapRecipientLine pubkey={recipientPubkey} />
      ) : null}

      {(sats > 0 || failedVerification || isVerifying) && (
        <div className="flex items-baseline gap-2 flex-wrap">
          {sats > 0 && (
            <span className="text-3xl font-bold text-amber-500 tabular-nums">
              {formatMoney(sats)}
            </span>
          )}
          {failedVerification ? (
            <span className="text-xs text-muted-foreground">
              <FormattedMessage id="zapContent.unverified" defaultMessage="unverified" />
            </span>
          ) : isVerifying ? (
            <span className="text-xs text-muted-foreground">
              <FormattedMessage id="zapContent.verifying" defaultMessage="verifying…" />
            </span>
          ) : null}
        </div>
      )}

      {message && (
        <p className="text-[15px] leading-relaxed text-foreground whitespace-pre-wrap break-words">
          {message}
        </p>
      )}
    </div>
  );
}

/** Muted "⚡ Zapped @recipient" context line, modeled on ProfileCommentContext. */
function ZapRecipientLine({ pubkey }: { pubkey: string }) {
  const intl = useIntl();
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const displayName = profileName(metadata) ?? intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const npubEncoded = useMemo(() => nip19.npubEncode(pubkey), [pubkey]);

  return (
    <div className="flex items-center gap-x-1 text-sm text-muted-foreground min-w-0 overflow-hidden">
      <Zap className="size-3.5 text-amber-500 shrink-0" />
      <FormattedMessage
        id="zapContent.zappedUser"
        defaultMessage="<label>Zapped</label> {user}"
        values={{
          label: (chunks) => <span className="shrink-0">{chunks}</span>,
          user: (
            <ProfileHoverCard pubkey={pubkey} asChild>
              <Link
                to={`/${npubEncoded}`}
                className="text-primary hover:underline truncate"
                onClick={(e) => e.stopPropagation()}
              >
                @{author.data?.event ? (
                  <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
                ) : (
                  displayName
                )}
              </Link>
            </ProfileHoverCard>
          ),
        }}
      />
    </div>
  );
}

/**
 * Muted "⚡ Zapped {N} people" context line with an overlapping avatar
 * stack, shown for kind 8333 multi-recipient batch zaps.
 */
function ZapMultiRecipientLine({ pubkeys }: { pubkeys: string[] }) {
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground min-w-0">
      <Zap className="size-3.5 text-amber-500 shrink-0" />
      <span className="shrink-0">
        <FormattedMessage
          id="zapContent.zappedPeople"
          defaultMessage="Zapped {count, plural, one {# person} other {# people}}"
          values={{ count: pubkeys.length }}
        />
      </span>
      <PeopleAvatarStack pubkeys={pubkeys} size="sm" maxVisible={5} />
    </div>
  );
}
