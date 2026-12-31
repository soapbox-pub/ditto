import { profileName } from '@/lib/getDisplayName';
import { useState, useMemo, useEffect } from 'react';
import { FormattedMessage, defineMessage, useIntl, type MessageDescriptor } from 'react-intl';
import { Link } from 'react-router-dom';
import { Quote, Heart, Zap, X, ChevronRight } from 'lucide-react';
import { RepostIcon } from '@/components/icons/RepostIcon';
import * as nip19 from '@/lib/nip19';
import type { NostrEvent } from '@nostrify/nostrify';

import { AdaptiveDialog, AdaptiveDialogContent, AdaptiveDialogTitle } from '@/components/AdaptiveDialog';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { Skeleton } from '@/components/ui/skeleton';
import { CustomEmojiImg, EmojifiedText, SenderEmojiImg } from '@/components/CustomEmoji';
import { EmojiSourceFooter } from '@/components/EmojiSourceFooter';
import { isCustomEmoji, isRenderableReactionKey, JUNK_REACTION_GLYPH } from '@/lib/customEmoji';
import { useEventInteractions, type RepostEntry, type QuoteEntry, type ReactionEntry, type ZapEntry } from '@/hooks/useEventInteractions';
import { useOnchainZaps, type OnchainZapEntry } from '@/hooks/useOnchainZaps';
import { useAuthor } from '@/hooks/useAuthor';
import { useMuteFilter } from '@/hooks/useMuteFilter';
import { VerifiedNip05Text } from '@/components/Nip05Badge';
import { timeAgo } from '@/lib/timeAgo';
import { formatNumber } from '@/lib/formatNumber';
import { useFormatMoney } from '@/hooks/useFormatMoney';
import { cn } from '@/lib/utils';
import { MenuDivider } from '@/components/ActionMenu';
import { UnverifiedZapLabel } from '@/components/ZapReceiptGate';

export type InteractionTab = 'reposts' | 'quotes' | 'reactions' | 'zaps';

/**
 * Unified zap row view-model. Kind 9735 (Lightning receipts) and kind 8333
 * (on-chain) both feed into this single shape so the Zaps tab can render
 * them in a single sorted list with identical UI. Callers should never
 * branch on rail when rendering — the whole point is visual parity.
 */
interface UnifiedZap {
  /** Unique key for React list diffing. */
  key: string;
  /** Pubkey of the zapper (sender). */
  senderPubkey: string;
  /** Amount in satoshis, already converted from millisats for 9735. */
  amountSats: number;
  /** Optional message (9735 zap-request content or 8333 event content). */
  message: string;
  /** Unix timestamp of the attestation event. */
  createdAt: number;
  /** Pubkey + event id used for the source-event nevent link. */
  linkPubkey: string;
  linkEventId: string;
  /** A Lightning receipt that couldn't be checked: labelled, and left out of the total. */
  unverified?: boolean;
}

interface InteractionsModalProps {
  /** The target event. Required so we can fetch on-chain zaps (kind 8333),
   * which need the full event to compute the `a` coordinate for
   * addressable kinds. */
  target: NostrEvent;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Which tab to show initially. */
  initialTab?: InteractionTab;
}

export function InteractionsModal({ target, open, onOpenChange, initialTab = 'reposts' }: InteractionsModalProps) {
  const intl = useIntl();
  const [activeTab, setActiveTab] = useState<InteractionTab>(initialTab);
  const { data, isLoading } = useEventInteractions(open ? target.id : undefined, open ? target.pubkey : undefined, target.created_at);
  const { zaps: onchainZaps, isLoading: isLoadingOnchain } = useOnchainZaps(
    open ? target : undefined,
  );
  const { isMuted } = useMuteFilter();

  // Sync active tab whenever initialTab changes (e.g. clicking a different stat while modal is already open)
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleOpenChange = (value: boolean) => {
    onOpenChange(value);
  };

  // Merge the two zap streams into a single chronologically-sorted list of
  // UnifiedZap view-models so ZapsTab doesn't have to branch on rail.
  const unifiedZaps = useMemo(
    () => mergeZaps(data?.zaps ?? [], onchainZaps),
    [data?.zaps, onchainZaps],
  );

  const reactions = useMemo(
    () => (data?.reactions ?? []).filter((r) => !isMuted(r.event)),
    [data?.reactions, isMuted],
  );

  const repostCount = data?.reposts.length ?? 0;
  const quoteCount = data?.quotes.length ?? 0;
  const reactionCount = reactions.length;
  const zapCount = unifiedZaps.length;

  const tabConfig: { key: InteractionTab; label: string; count: number; icon: React.ReactNode }[] = [
    { key: 'reposts', label: intl.formatMessage({ id: 'interactionsModal.tab.reposts', defaultMessage: 'Reposts' }), count: repostCount, icon: <RepostIcon className="size-4" /> },
    { key: 'quotes', label: intl.formatMessage({ id: 'interactionsModal.tab.quotes', defaultMessage: 'Quotes' }), count: quoteCount, icon: <Quote className="size-4" /> },
    { key: 'reactions', label: intl.formatMessage({ id: 'interactionsModal.tab.reactions', defaultMessage: 'Reactions' }), count: reactionCount, icon: <Heart className="size-4" /> },
    { key: 'zaps', label: intl.formatMessage({ id: 'interactionsModal.tab.zaps', defaultMessage: 'Zaps' }), count: zapCount, icon: <Zap className="size-4" /> },
  ];

  return (
    <AdaptiveDialog open={open} onOpenChange={handleOpenChange}>
       <AdaptiveDialogContent className="max-w-[460px] rounded-2xl p-0 gap-0 border-border overflow-hidden [&>button]:hidden" aria-describedby={undefined}>
        {/* Header */}
        <div className="flex items-center justify-between px-4 h-12 shrink-0">
          <AdaptiveDialogTitle className="text-base font-semibold">
            <FormattedMessage id="interactionsModal.title" defaultMessage="Post interactions" />
          </AdaptiveDialogTitle>
          <button
            onClick={() => onOpenChange(false)}
            aria-label={intl.formatMessage({ id: 'interactionsModal.close', defaultMessage: 'Close' })}
            className="p-1.5 -mr-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Tab bar */}
        <div className="flex shrink-0">
          {tabConfig.map(({ key, label, count, icon }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={cn(
                'flex-1 flex items-center justify-center gap-1 py-3 text-[13px] font-medium transition-colors relative hover:bg-secondary/40 px-1',
                activeTab === key ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {icon}
              <span className="hidden min-[400px]:inline">{label}</span>
              {count > 0 && (
                <span className={cn(
                  'text-xs tabular-nums',
                  activeTab === key ? 'text-foreground' : 'text-muted-foreground',
                )}>
                  {formatNumber(count)}
                </span>
              )}
              {activeTab === key && (
                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-10 h-0.5 bg-primary rounded-full" />
              )}
            </button>
          ))}
        </div>

        <MenuDivider className="mx-4 shrink-0" />

        {/* Content */}
        <div className="min-h-0 overflow-y-auto overscroll-contain sidebar:max-h-[60vh]">
          {isLoading || (activeTab === 'zaps' && isLoadingOnchain && unifiedZaps.length === 0) ? (
            <div className="divide-y divide-border-subtle">
              {Array.from({ length: 4 }).map((_, i) => (
                <InteractionRowSkeleton key={i} />
              ))}
            </div>
          ) : activeTab === 'reposts' ? (
            <RepostsTab reposts={data?.reposts ?? []} />
          ) : activeTab === 'quotes' ? (
            <QuotesTab quotes={data?.quotes ?? []} />
          ) : activeTab === 'reactions' ? (
            <ReactionsTab reactions={reactions} />
          ) : (
            <ZapsTab zaps={unifiedZaps} />
          )}
        </div>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

/* ──── Reposts Tab ──── */
function RepostsTab({ reposts }: { reposts: RepostEntry[] }) {
  if (reposts.length === 0) {
    return <EmptyState message={defineMessage({ id: 'interactionsModal.empty.reposts', defaultMessage: 'No reposts yet' })} />;
  }

  return (
    <div className="divide-y divide-border-subtle">
      {reposts.map((repost, i) => (
        <RepostRow key={`${repost.pubkey}-${i}`} entry={repost} />
      ))}
    </div>
  );
}

/* ──── Quotes Tab ──── */
function QuotesTab({ quotes }: { quotes: QuoteEntry[] }) {
  if (quotes.length === 0) {
    return <EmptyState message={defineMessage({ id: 'interactionsModal.empty.quotes', defaultMessage: 'No quotes yet' })} />;
  }

  return (
    <div className="divide-y divide-border-subtle">
      {quotes.map((quote, i) => (
        <QuoteRow key={`${quote.pubkey}-${i}`} quote={quote} />
      ))}
    </div>
  );
}

/** How many distinct custom emojis get an author-scoped pack lookup. */
const MAX_REMOTE_EMOJI_LOOKUPS = 6;

/* ──── Reactions Tab ──── */
function ReactionsTab({ reactions }: { reactions: ReactionEntry[] }) {
  // Summary of unique emojis with counts, sorted by popularity
  const emojiSummary = useMemo(() => {
    const counts = new Map<string, { count: number; url?: string; pubkey: string }>();
    for (const r of reactions) {
      const existing = counts.get(r.emoji);
      if (existing) {
        existing.count++;
      } else {
        counts.set(r.emoji, { count: 1, url: r.emojiUrl, pubkey: r.pubkey });
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1].count - a[1].count);
  }, [reactions]);

  // Distinct custom emojis used, so each origin pack is named + addable once
  // (rather than repeated per reactor row).
  const customEmojis = useMemo(() => {
    const seen = new Map<string, { url: string; name: string; pubkey: string }>();
    for (const [emoji, { url, pubkey }] of emojiSummary) {
      if (url && isCustomEmoji(emoji) && !seen.has(url)) {
        seen.set(url, { url, name: emoji.slice(1, -1), pubkey });
      }
    }
    return Array.from(seen.values());
  }, [emojiSummary]);

  if (reactions.length === 0) {
    return <EmptyState message={defineMessage({ id: 'interactionsModal.empty.reactions', defaultMessage: 'No reactions yet' })} />;
  }

  return (
    <div>
      {/* Emoji summary bar */}
      {emojiSummary.length > 1 && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-secondary/30 border-b border-border-subtle flex-wrap">
          {emojiSummary.map(([emoji, { count, url }]) => {
            const customName = isCustomEmoji(emoji) ? emoji.slice(1, -1) : undefined;
            return (
              <span key={emoji} className="inline-flex items-center gap-1 text-sm">
                {url && customName ? (
                  <CustomEmojiImg name={customName} url={url} className="inline-block h-5 w-5 object-contain" />
                ) : (
                  <span>{isRenderableReactionKey(emoji) ? emoji : JUNK_REACTION_GLYPH}</span>
                )}
                <span className="text-xs text-muted-foreground font-medium tabular-nums">{count}</span>
              </span>
            );
          })}
        </div>
      )}

      {/* Custom-emoji pack attribution — name each source pack and let the user
          add it in a tap. Renders only for emojis whose pack we can resolve. */}
      {customEmojis.length > 0 && (
        <div className="divide-y divide-border-subtle border-b border-border-subtle">
          {customEmojis.map((e, i) => (
            <EmojiSourceFooter
              key={e.url}
              url={e.url}
              name={e.name}
              // Chase unknown packs over a reactor's relays for the most-used
              // few only, so a post with dozens of custom reactions doesn't
              // fan out a lookup per emoji the moment the dialog opens.
              authorPubkey={i < MAX_REMOTE_EMOJI_LOOKUPS ? e.pubkey : undefined}
            />
          ))}
        </div>
      )}

      {/* Flat list — each row shows the emoji badge inline */}
      <div className="divide-y divide-border-subtle">
        {reactions.map((entry, i) => (
          <ReactionRow key={`${entry.pubkey}-${i}`} entry={entry} />
        ))}
      </div>
    </div>
  );
}

/* ──── Zaps Tab ────
 *
 * Renders both NIP-57 Lightning receipts (kind 9735) and Ditto's on-chain
 * zap attestations (kind 8333) in a single list. The two rails intentionally
 * look identical — same avatar, same name, same amber amount badge — because
 * the social meaning is the same: someone paid the author. Users can still
 * click through to the source event if they care about the mechanics.
 */
function ZapsTab({ zaps }: { zaps: UnifiedZap[] }) {
  const { format: formatMoney } = useFormatMoney();
  if (zaps.length === 0) {
    return <EmptyState message={defineMessage({ id: 'interactionsModal.empty.zaps', defaultMessage: 'No zaps yet' })} />;
  }

  // Unverified receipts are listed (labelled) but never counted.
  const counted = zaps.filter((z) => !z.unverified);
  const totalSats = counted.reduce((sum, z) => sum + z.amountSats, 0);

  return (
    <div>
      {/* Total */}
      <div className="flex items-center justify-center gap-2 px-4 py-3 bg-secondary/30 border-b border-border-subtle">
        <Zap className="size-4 text-amber-500 fill-amber-500" />
        <span className="text-sm font-bold text-amber-500">{formatMoney(totalSats)}</span>
        <span className="text-xs text-muted-foreground">
          <FormattedMessage
            id="interactionsModal.zapTotal"
            defaultMessage="from {count, plural, one {# zap} other {# zaps}}"
            values={{ count: counted.length }}
          />
        </span>
      </div>

      <div className="divide-y divide-border-subtle">
        {zaps.map((zap) => (
          <ZapRow key={zap.key} zap={zap} />
        ))}
      </div>
    </div>
  );
}

/* ──── Shared Row Components ──── */

function RepostRow({ entry }: { entry: RepostEntry }) {
  const intl = useIntl();
  const author = useAuthor(entry.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const nevent = useMemo(() => nip19.neventEncode({ id: entry.eventId, author: entry.pubkey }), [entry.eventId, entry.pubkey]);

  return (
    <Link
      to={`/${nevent}`}
      className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors"
    >
      <Avatar shape={avatarShape} className="size-10 shrink-0">
        <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
        <AvatarFallback className="bg-primary/20 text-primary text-sm">
          <AvatarInitial name={displayName} id={entry.pubkey} />
        </AvatarFallback>
      </Avatar>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-sm truncate">
            {author.data?.event ? (
              <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
            ) : displayName}
          </span>
          {metadata?.nip05 && (
            <VerifiedNip05Text nip05={metadata.nip05} pubkey={entry.pubkey} className="text-xs text-muted-foreground truncate" />
          )}
        </div>
        <span className="text-xs text-muted-foreground">{timeAgo(entry.createdAt, intl)}</span>
      </div>

      <ChevronRight className="size-4 text-muted-foreground shrink-0" />
    </Link>
  );
}

function ReactionRow({ entry }: { entry: ReactionEntry }) {
  const intl = useIntl();
  const author = useAuthor(entry.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const nevent = useMemo(() => nip19.neventEncode({ id: entry.eventId, author: entry.pubkey }), [entry.eventId, entry.pubkey]);
  const customName = isCustomEmoji(entry.emoji) ? entry.emoji.slice(1, -1) : undefined;

  return (
    <Link
      to={`/${nevent}`}
      className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors"
    >
      <Avatar shape={avatarShape} className="size-10 shrink-0">
        <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
        <AvatarFallback className="bg-primary/20 text-primary text-sm">
          <AvatarInitial name={displayName} id={entry.pubkey} />
        </AvatarFallback>
      </Avatar>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-sm truncate">
            {author.data?.event ? (
              <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
            ) : displayName}
          </span>
          {metadata?.nip05 && (
            <VerifiedNip05Text nip05={metadata.nip05} pubkey={entry.pubkey} className="text-xs text-muted-foreground truncate" />
          )}
        </div>
        <span className="text-xs text-muted-foreground">{timeAgo(entry.createdAt, intl)}</span>
      </div>

      {/* Reaction emoji badge */}
      <div className="flex items-center justify-center shrink-0 bg-secondary/60 rounded-full size-8">
        {entry.emojiUrl && customName ? (
          <SenderEmojiImg pubkey={entry.pubkey} name={customName} url={entry.emojiUrl} className="inline-block h-5 w-5 object-contain" />
        ) : (
          <span className="text-base leading-none">
            {isRenderableReactionKey(entry.emoji) ? entry.emoji : JUNK_REACTION_GLYPH}
          </span>
        )}
      </div>

      <ChevronRight className="size-4 text-muted-foreground shrink-0" />
    </Link>
  );
}


function ZapRow({ zap }: { zap: UnifiedZap }) {
  const intl = useIntl();
  const author = useAuthor(zap.senderPubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const nevent = useMemo(
    () => nip19.neventEncode({ id: zap.linkEventId, author: zap.linkPubkey }),
    [zap.linkEventId, zap.linkPubkey],
  );
  const { format: formatMoney } = useFormatMoney();

  return (
    <Link
      to={`/${nevent}`}
      className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors"
    >
      <Avatar shape={avatarShape} className="size-10 shrink-0">
        <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
        <AvatarFallback className="bg-primary/20 text-primary text-sm">
          <AvatarInitial name={displayName} id={zap.senderPubkey} />
        </AvatarFallback>
      </Avatar>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-sm truncate">
            {author.data?.event ? (
              <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
            ) : displayName}
          </span>
          {metadata?.nip05 && (
            <VerifiedNip05Text nip05={metadata.nip05} pubkey={zap.senderPubkey} className="text-xs text-muted-foreground truncate" />
          )}
          {zap.unverified && <UnverifiedZapLabel className="ml-0" />}
        </div>
        {zap.message && (
          <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{zap.message}</p>
        )}
      </div>

      {/* Zap amount badge — identical for Lightning + on-chain zaps by design. */}
      <div className="flex items-center gap-1 shrink-0 bg-amber-500/10 text-amber-500 rounded-full px-2.5 py-1">
        <Zap className="size-3.5 fill-amber-500" />
        <span className="text-xs font-bold tabular-nums">{formatMoney(zap.amountSats, { layout: 'compact' })}</span>
      </div>

      <ChevronRight className="size-4 text-muted-foreground shrink-0" />
    </Link>
  );
}

/**
 * Merge kind 9735 and kind 8333 zap entries into a single chronologically
 * sorted list (newest first). Dedup is handled upstream by the two query
 * hooks — this function trusts its inputs.
 */
function mergeZaps(lightning: ZapEntry[], onchain: OnchainZapEntry[]): UnifiedZap[] {
  const lnRows: UnifiedZap[] = lightning.map((z) => ({
    key: `ln:${z.eventId}`,
    senderPubkey: z.senderPubkey,
    amountSats: z.amountSats,
    message: z.message,
    createdAt: z.createdAt,
    linkPubkey: z.senderPubkey,
    linkEventId: z.eventId,
    unverified: z.unverified,
  }));

  const btcRows: UnifiedZap[] = onchain.map((z) => ({
    key: `btc:${z.event.id}`,
    senderPubkey: z.senderPubkey,
    amountSats: z.amountSats,
    message: z.comment,
    createdAt: z.createdAt,
    linkPubkey: z.senderPubkey,
    linkEventId: z.event.id,
  }));

  return [...lnRows, ...btcRows].sort((a, b) => b.createdAt - a.createdAt);
}

function QuoteRow({ quote }: { quote: QuoteEntry }) {
  const intl = useIntl();
  const author = useAuthor(quote.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const nevent = useMemo(() => nip19.neventEncode({ id: quote.eventId, author: quote.pubkey }), [quote.eventId, quote.pubkey]);

  return (
    <Link
      to={`/${nevent}`}
      className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors"
    >
      <Avatar shape={avatarShape} className="size-10 shrink-0">
        <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
        <AvatarFallback className="bg-primary/20 text-primary text-sm">
          <AvatarInitial name={displayName} id={quote.pubkey} />
        </AvatarFallback>
      </Avatar>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-sm truncate">
            {author.data?.event ? (
              <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
            ) : displayName}
          </span>
          {metadata?.nip05 && (
            <VerifiedNip05Text nip05={metadata.nip05} pubkey={quote.pubkey} className="text-xs text-muted-foreground truncate" />
          )}
        </div>
        {quote.content && (
          <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{quote.content}</p>
        )}
        <span className="text-xs text-muted-foreground">{timeAgo(quote.createdAt, intl)}</span>
      </div>
    </Link>
  );
}

function EmptyState({ message }: { message: MessageDescriptor }) {
  return (
    <div className="py-12 text-center text-muted-foreground text-sm">
      <FormattedMessage {...message} />
    </div>
  );
}

function InteractionRowSkeleton() {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Skeleton className="size-10 rounded-full shrink-0" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3 w-16" />
      </div>
    </div>
  );
}
