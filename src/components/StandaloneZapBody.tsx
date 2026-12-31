import type { NostrEvent } from "@nostrify/nostrify";
import { UnverifiedZapLabel } from '@/components/ZapReceiptGate';
import { useIsUnverifiedZap } from '@/contexts/UnverifiedZapContext';
import { Zap } from "lucide-react";
import { FormattedMessage, useIntl } from "react-intl";
import { Link } from "react-router-dom";

import { EmojifiedText } from "@/components/CustomEmoji";
import { EmbeddedNote } from "@/components/EmbeddedNote";
import { NoteContent } from "@/components/NoteContent";
import { ProfileHoverCard } from "@/components/ProfileHoverCard";
import { AvatarInitial } from "@/components/AvatarInitial";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthor } from "@/hooks/useAuthor";
import { useEvent } from "@/hooks/useEvent";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { useProfileUrl } from "@/hooks/useProfileUrl";
import { getAvatarShape } from "@/lib/avatarShape";
import { getDisplayName } from "@/lib/getDisplayName";
import { timeAgo } from "@/lib/timeAgo";

interface StandaloneZapBodyProps {
  /** The zap event (kind 9735 / 8333). */
  event: NostrEvent;
  /** Validated sender pubkey, if it could be resolved. */
  sender?: string;
  /** Amount in sats (0 if unknown). */
  amountSats: number;
  /** The zap comment, if any. */
  message: string;
  /** Validated recipient pubkey (sender excluded), if any. */
  recipient?: string;
  /** Validated hex id of the zapped event, if any. */
  zappedEventId?: string;
}

/**
 * A zap shown as a post in its own right (e.g. surfaced in a feed because
 * someone reacted to it): one card reading "sender zapped recipient", the
 * amount, the comment, and — when the zap targeted a note — that note inside
 * the card. A direct profile zap (kind 0 target, or no target) stops at the
 * recipient, since a quoted profile would repeat the same person.
 */
export function StandaloneZapBody({ event, sender, amountSats, message, recipient, zappedEventId }: StandaloneZapBodyProps) {
  const unverified = useIsUnverifiedZap();
  const intl = useIntl();
  const { format: formatMoney } = useFormatMoney();
  const target = useEvent(zappedEventId, undefined, recipient);
  const showTarget = !!zappedEventId && !!target.data && target.data.kind !== 0;

  const senderNode = sender
    ? <PersonChip pubkey={sender} />
    : (
      <span className="font-semibold text-foreground">
        <FormattedMessage id="common.anonymous" defaultMessage="Anonymous" />
      </span>
    );

  return (
    <div className="object-card px-4 py-3">
      <div className="flex items-start gap-3 min-w-0">
        <div className="flex items-center justify-center size-10 rounded-full bg-amber-500/10 shrink-0">
          <Zap className="size-5 text-amber-500 fill-amber-500" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[15px] text-muted-foreground min-w-0">
            {recipient ? (
              <FormattedMessage
                id="noteCard.standaloneZap.sentence"
                defaultMessage="{sender} zapped {recipient}"
                values={{ sender: senderNode, recipient: <PersonChip pubkey={recipient} /> }}
              />
            ) : (
              <FormattedMessage
                id="noteCard.standaloneZap.sentenceNoRecipient"
                defaultMessage="{sender} zapped"
                values={{ sender: senderNode }}
              />
            )}
          </div>
          <div className="flex items-baseline gap-1.5 mt-0.5">
            {amountSats > 0 && (
              <span className="text-xl font-bold leading-tight text-amber-500">{formatMoney(amountSats)}</span>
            )}
            {amountSats > 0 && <span className="text-sm text-muted-foreground">·</span>}
            <span className="text-sm text-muted-foreground whitespace-nowrap">{timeAgo(event.created_at, intl)}</span>
            {unverified && <UnverifiedZapLabel />}
          </div>
        </div>
      </div>

      {message && (
        <div className="mt-2 whitespace-pre-wrap break-words">
          <NoteContent event={{ ...event, content: message }} className="text-[15px] leading-relaxed" />
        </div>
      )}

      {zappedEventId && target.isLoading && <Skeleton className="mt-3 h-20 w-full rounded-2xl" />}
      {showTarget && (
        <EmbeddedNote eventId={zappedEventId} authorHint={recipient} className="mt-3" />
      )}
    </div>
  );
}

function PersonChip({ pubkey }: { pubkey: string }) {
  const author = useAuthor(pubkey);
  const meta = author.data?.metadata;
  const name = getDisplayName(meta, pubkey);
  const url = useProfileUrl(pubkey, meta);

  return (
    <ProfileHoverCard pubkey={pubkey} asChild>
      <Link
        to={url}
        className="inline-flex items-center gap-1.5 min-w-0 max-w-full font-semibold text-foreground can-hover:underline"
        onClick={(e) => e.stopPropagation()}
      >
        <Avatar shape={getAvatarShape(meta)} className="size-6 shrink-0">
          <AvatarImage src={meta?.picture} imeta={author.data?.imeta?.picture} alt={name} />
          <AvatarFallback className="bg-primary/20 text-primary text-[10px]">
            <AvatarInitial name={name} id={pubkey} />
          </AvatarFallback>
        </Avatar>
        <span className="truncate">
          {author.data?.event ? <EmojifiedText tags={author.data.event.tags}>{name}</EmojifiedText> : name}
        </span>
      </Link>
    </ProfileHoverCard>
  );
}
