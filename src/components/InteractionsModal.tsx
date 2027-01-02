import { profileName } from '@/lib/getDisplayName';
import { useState, useMemo, useEffect, type ReactNode } from 'react';
import { FormattedMessage, defineMessage, useIntl, type MessageDescriptor } from 'react-intl';
import { Quote, Heart, Zap, X } from 'lucide-react';
import { RepostIcon } from '@/components/icons/RepostIcon';
import * as nip19 from '@/lib/nip19';
import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import type { NostrEvent } from '@nostrify/nostrify';

import { AnkhInteractionRow } from '@/ankh/components/AnkhInteractions';
import { AnkhReactionEmoji } from '@/ankh/components/AnkhReactionButton';
import { useAnkhInteractions } from '@/ankh/hooks/useAnkhInteractions';
import { useAnkhVersionUri, useCopiesAmong } from '@/ankh/hooks/useNostrCopies';
import { asReaction, timeOf } from '@/ankh/lib/bodies';
import { tryUriOfEvent } from '@/ankh/lib/subject';

import { AdaptiveDialog, AdaptiveDialogContent, AdaptiveDialogTitle } from '@/components/AdaptiveDialog';
import { InteractionRowView, ReactionBadge } from '@/components/InteractionRowView';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { Skeleton } from '@/components/ui/skeleton';
import { CustomEmojiImg, EmojifiedText, SenderEmojiImg } from '@/components/CustomEmoji';
import { EmojiSourceFooter } from '@/components/EmojiSourceFooter';
import { isCustomEmoji, isRenderableReactionKey, JUNK_REACTION_GLYPH } from '@/lib/customEmoji';
import { useEventInteractions, type RepostEntry, type QuoteEntry, type ReactionEntry, type ZapEntry } from '@/hooks/useEventInteractions';
import { useExternalReactors } from '@/hooks/useExternalReactions';
import { useOnchainZaps, type OnchainZapEntry } from '@/hooks/useOnchainZaps';
import { useAuthor } from '@/hooks/useAuthor';
import { useMuteFilter } from '@/hooks/useMuteFilter';
import { VerifiedNip05Text } from '@/components/Nip05Badge';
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
  /** The source event, which the row links to. */
  linkEventId: string;
  /** A Lightning receipt that couldn't be checked: labelled, and left out of the total. */
  unverified?: boolean;
}

/** What someone did, on either network. Each is drawn by its own network's row. */
type Mixed<T> = { protocol: 'nostr'; entry: T } | { protocol: 'ankh'; record: AnkhRecord };

const NO_EVENTS: NostrEvent[] = [];

/** Both networks' in one list, the newest first. */
function mix<T extends { createdAt: number }>(entries: readonly T[], records: readonly AnkhRecord[]): Mixed<T>[] {
  const time = (item: Mixed<T>) => (item.protocol === 'nostr' ? item.entry.createdAt * 1000 : timeOf(item.record));
  return [
    ...entries.map((entry): Mixed<T> => ({ protocol: 'nostr', entry })),
    ...records.map((record): Mixed<T> => ({ protocol: 'ankh', record })),
  ].sort((a, b) => time(b) - time(a));
}

export interface InteractionsDialogProps {
  /** What it's about on Nostr. The whole event, as on-chain zaps (kind 8333)
   * of addressable kinds are found by its `a` coordinate. */
  event?: NostrEvent;
  /** What it's about on Ankh. With both, they're the same post. */
  recordUri?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Which tab to show initially. */
  initialTab?: InteractionTab;
}

/** Who did what with a Nostr event, and with the same post on Ankh if it's there too. */
export function InteractionsModal({ target, ...dialog }: { target: NostrEvent } & Pick<InteractionsDialogProps, 'open' | 'onOpenChange' | 'initialTab'>) {
  const versionUri = useAnkhVersionUri(target);
  return <InteractionsDialog {...dialog} event={target} recordUri={versionUri} />;
}

/** Who did what with something, on both networks. */
export function InteractionsDialog({ event, recordUri, open, onOpenChange, initialTab = 'reposts' }: InteractionsDialogProps) {
  const intl = useIntl();
  const [activeTab, setActiveTab] = useState<InteractionTab>(initialTab);
  const target = open ? event : undefined;
  const { data, isLoading: isLoadingNostr } = useEventInteractions(target?.id, target?.pubkey, target?.created_at);
  const { zaps: onchainZaps, isLoading: isLoadingOnchain } = useOnchainZaps(target);
  // People on Ankh name either by its URI, and those on Nostr may name the record by its own.
  const external = useExternalReactors(open ? recordUri : undefined);
  const uris = useMemo(
    () => (open ? [target && tryUriOfEvent(target), recordUri].filter((uri) => uri !== undefined) : []),
    [open, target, recordUri],
  );
  const { data: onAnkh, isLoading: isLoadingAnkh } = useAnkhInteractions(uris);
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
    () => mix([...(data?.reactions ?? []), ...(external.data ?? [])].filter((r) => !isMuted(r.event)), onAnkh.reactions),
    [data?.reactions, external.data, onAnkh.reactions, isMuted],
  );
  const reposts = useMemo(() => mix(data?.reposts ?? [], onAnkh.reposts), [data?.reposts, onAnkh.reposts]);

  // A quote that was posted to both networks is listed once.
  const copies = useCopiesAmong(useMemo(() => data?.quotes.map((q) => q.event) ?? NO_EVENTS, [data?.quotes]), onAnkh.quotes);
  const quotes = useMemo(() => {
    const onNostr = data?.quotes ?? [];
    const listed = new Set([...onNostr.map((q) => tryUriOfEvent(q.event)), ...onAnkh.quotes.map(uriOf)]);
    // The original stays, whichever network it's on.
    const isExtra = (uri: string | undefined) => {
      const original = uri && copies.get(uri);
      return !!original && listed.has(original);
    };
    return mix(onNostr.filter((q) => !isExtra(tryUriOfEvent(q.event))), onAnkh.quotes.filter((e) => !isExtra(uriOf(e))));
  }, [data?.quotes, onAnkh.quotes, copies]);

  const lists = { reposts, quotes, reactions, zaps: unifiedZaps };
  // One network's list doesn't wait for the other's.
  const isLoading = lists[activeTab].length === 0 && (
    isLoadingNostr || (activeTab === 'zaps' ? isLoadingOnchain : isLoadingAnkh || (activeTab === 'reactions' && external.isLoading))
  );

  const repostCount = reposts.length;
  const quoteCount = quotes.length;
  const reactionCount = reactions.length;
  const zapCount = unifiedZaps.length;

  const tabConfig: { key: InteractionTab; label: string; count: number; icon: React.ReactNode }[] = [
    { key: 'reposts', label: intl.formatMessage({ id: 'interactionsModal.tab.reposts', defaultMessage: 'Reposts' }), count: repostCount, icon: <RepostIcon className="size-4" /> },
    { key: 'quotes', label: intl.formatMessage({ id: 'interactionsModal.tab.quotes', defaultMessage: 'Quotes' }), count: quoteCount, icon: <Quote className="size-4" /> },
    { key: 'reactions', label: intl.formatMessage({ id: 'interactionsModal.tab.reactions', defaultMessage: 'Reactions' }), count: reactionCount, icon: <Heart className="size-4" /> },
    // Ankh has no zaps.
    ...(event ? [{ key: 'zaps' as const, label: intl.formatMessage({ id: 'interactionsModal.tab.zaps', defaultMessage: 'Zaps' }), count: zapCount, icon: <Zap className="size-4" /> }] : []),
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
          {isLoading ? (
            <div className="divide-y divide-border-subtle">
              {Array.from({ length: 4 }).map((_, i) => (
                <InteractionRowSkeleton key={i} />
              ))}
            </div>
          ) : activeTab === 'reposts' ? (
            <RepostsTab reposts={reposts} />
          ) : activeTab === 'quotes' ? (
            <QuotesTab quotes={quotes} />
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
function RepostsTab({ reposts }: { reposts: Mixed<RepostEntry>[] }) {
  if (reposts.length === 0) {
    return <EmptyState message={defineMessage({ id: 'interactionsModal.empty.reposts', defaultMessage: 'No reposts yet' })} />;
  }

  return (
    <div className="divide-y divide-border-subtle">
      {reposts.map((repost) => (repost.protocol === 'ankh'
        ? <AnkhInteractionRow key={repost.record.id} record={repost.record} />
        : <PersonRow key={repost.entry.eventId} entry={repost.entry} />
      ))}
    </div>
  );
}

/* ──── Quotes Tab ──── */
function QuotesTab({ quotes }: { quotes: Mixed<QuoteEntry>[] }) {
  if (quotes.length === 0) {
    return <EmptyState message={defineMessage({ id: 'interactionsModal.empty.quotes', defaultMessage: 'No quotes yet' })} />;
  }

  return (
    <div className="divide-y divide-border-subtle">
      {quotes.map((quote) => (quote.protocol === 'ankh'
        ? <AnkhInteractionRow key={quote.record.id} record={quote.record} note={quote.record.body.content as string} />
        : <PersonRow key={quote.entry.eventId} entry={quote.entry} note={quote.entry.content} />
      ))}
    </div>
  );
}

/** How many distinct custom emojis get an author-scoped pack lookup. */
const MAX_REMOTE_EMOJI_LOOKUPS = 6;

/* ──── Reactions Tab ──── */
function ReactionsTab({ reactions }: { reactions: Mixed<ReactionEntry>[] }) {
  // Summary of unique emojis with counts, sorted by popularity
  const emojiSummary = useMemo(() => {
    const counts = new Map<string, { count: number; url?: string; pubkey?: string; record?: AnkhRecord }>();
    for (const r of reactions) {
      const emoji = r.protocol === 'nostr' ? r.entry.emoji : asReaction(r.record)?.reactions[0];
      if (!emoji) continue;
      const existing = counts.get(emoji);
      if (existing) existing.count++;
      else counts.set(emoji, r.protocol === 'nostr' ? { count: 1, url: r.entry.emojiUrl, pubkey: r.entry.pubkey } : { count: 1, record: r.record });
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1].count - a[1].count);
  }, [reactions]);

  // Distinct custom emojis used, so each origin pack is named + addable once
  // (rather than repeated per reactor row).
  const customEmojis = useMemo(() => {
    const seen = new Map<string, { url: string; name: string; pubkey: string }>();
    for (const [emoji, { url, pubkey }] of emojiSummary) {
      if (url && pubkey && isCustomEmoji(emoji) && !seen.has(url)) {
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
          {emojiSummary.map(([emoji, { count, url, record }]) => {
            const onAnkh = record && asReaction(record);
            const customName = isCustomEmoji(emoji) ? emoji.slice(1, -1) : undefined;
            return (
              <span key={emoji} className="inline-flex items-center gap-1 text-sm">
                {onAnkh ? (
                  <AnkhReactionEmoji body={onAnkh} className="inline-block h-5 w-5 object-contain" />
                ) : url && customName ? (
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
        {reactions.map((reaction) => (reaction.protocol === 'ankh'
          ? <AnkhReactionRow key={reaction.record.id} record={reaction.record} />
          : <ReactionRow key={reaction.entry.eventId} entry={reaction.entry} />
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

/** Someone on Nostr who did something, as a link to the event by which they did. */
function PersonRow({ entry, note, createdAt = entry.createdAt, aside, badge }: {
  entry: { pubkey: string; eventId: string; createdAt: number };
  note?: string;
  /** `null` leaves the time out. */
  createdAt?: number | null;
  aside?: ReactNode;
  badge?: ReactNode;
}) {
  const intl = useIntl();
  const author = useAuthor(entry.pubkey);
  const metadata = author.data?.metadata;
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const nevent = useMemo(() => nip19.neventEncode({ id: entry.eventId, author: entry.pubkey }), [entry.eventId, entry.pubkey]);

  return (
    <InteractionRowView
      to={`/${nevent}`}
      avatar={(
        <Avatar shape={getAvatarShape(metadata)} className="size-10 shrink-0">
          <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
          <AvatarFallback className="bg-primary/20 text-primary text-sm">
            <AvatarInitial name={displayName} id={entry.pubkey} />
          </AvatarFallback>
        </Avatar>
      )}
      name={author.data?.event ? <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText> : displayName}
      aside={(
        <>
          {metadata?.nip05 && (
            <VerifiedNip05Text nip05={metadata.nip05} pubkey={entry.pubkey} className="text-xs text-muted-foreground truncate" />
          )}
          {aside}
        </>
      )}
      note={note}
      createdAt={createdAt ?? undefined}
      badge={badge}
    />
  );
}

function ReactionRow({ entry }: { entry: ReactionEntry }) {
  const customName = isCustomEmoji(entry.emoji) ? entry.emoji.slice(1, -1) : undefined;
  return (
    <PersonRow
      entry={entry}
      badge={(
        <ReactionBadge>
          {entry.emojiUrl && customName ? (
            <SenderEmojiImg pubkey={entry.pubkey} name={customName} url={entry.emojiUrl} className="inline-block h-5 w-5 object-contain" />
          ) : (
            <span className="text-base leading-none">
              {isRenderableReactionKey(entry.emoji) ? entry.emoji : JUNK_REACTION_GLYPH}
            </span>
          )}
        </ReactionBadge>
      )}
    />
  );
}

function AnkhReactionRow({ record }: { record: AnkhRecord }) {
  const reaction = asReaction(record);
  return (
    <AnkhInteractionRow
      record={record}
      badge={reaction && <ReactionBadge><AnkhReactionEmoji body={reaction} className="h-5 w-5 object-contain" /></ReactionBadge>}
    />
  );
}

function ZapRow({ zap }: { zap: UnifiedZap }) {
  const { format: formatMoney } = useFormatMoney();
  return (
    <PersonRow
      entry={{ pubkey: zap.senderPubkey, eventId: zap.linkEventId, createdAt: zap.createdAt }}
      createdAt={null}
      note={zap.message}
      aside={zap.unverified && <UnverifiedZapLabel className="ml-0" />}
      // Identical for Lightning + on-chain zaps by design.
      badge={(
        <div className="flex items-center gap-1 shrink-0 bg-amber-500/10 text-amber-500 rounded-full px-2.5 py-1">
          <Zap className="size-3.5 fill-amber-500" />
          <span className="text-xs font-bold tabular-nums">{formatMoney(zap.amountSats, { layout: 'compact' })}</span>
        </div>
      )}
    />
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
    linkEventId: z.eventId,
    unverified: z.unverified,
  }));

  const btcRows: UnifiedZap[] = onchain.map((z) => ({
    key: `btc:${z.event.id}`,
    senderPubkey: z.senderPubkey,
    amountSats: z.amountSats,
    message: z.comment,
    createdAt: z.createdAt,
    linkEventId: z.event.id,
  }));

  return [...lnRows, ...btcRows].sort((a, b) => b.createdAt - a.createdAt);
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
