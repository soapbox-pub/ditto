import { useMemo, useState, type CSSProperties, type ComponentType, type ReactNode } from 'react';
import { BarChart3, Clock, X } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';
import { PollArena } from '@/components/PollArena';
import { PollOptionImages, PollOptionLabel, PollOptionZoomButton, pollTileGridClass } from '@/components/PollOptionLabel';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { EmojifiedText } from '@/components/CustomEmoji';
import { MediaGate } from '@/components/MediaGate';
import type { PollOptionLabelParts } from '@/lib/pollOptions';
import { cn } from '@/lib/utils';

export type PollOption = PollOptionLabelParts & { id: string };

/** Someone's one vote, whichever protocol it was cast on. */
export interface PollVote {
  id: string;
  /** Who voted: a pubkey, or an Ankh identity. */
  voter: string;
  /** Unix seconds. */
  votedAt: number;
  /** What it counts toward, each once. */
  optionIds: string[];
}

export interface VoterAvatarProps {
  voter: string;
  className?: string;
  style?: CSSProperties;
  fallbackClassName?: string;
  fallbackStyle?: CSSProperties;
  /** Drawn over the picture. */
  children?: ReactNode;
}

/** Both fetch the voter's profile themselves, from their own protocol. */
export type VoterAvatarComponent = ComponentType<VoterAvatarProps>;
export type VoterRowComponent = ComponentType<{ vote: PollVote; /** What they voted for. */ labels: string[] }>;

interface PollViewProps {
  question: ReactNode;
  options: PollOption[];
  /** The poll's tags, for custom emoji in option labels. */
  tags?: string[][];
  multiple: boolean;
  /** The most options one vote may name, if there's a limit. */
  maxChoices?: number;
  ended: boolean;
  /** One per voter. */
  votes: PollVote[];
  me?: string;
  canVote: boolean;
  isVoting?: boolean;
  onVote: (optionIds: string[]) => void;
  VoterAvatar: VoterAvatarComponent;
  VoterRow: VoterRowComponent;
}

const NO_TAGS: string[][] = [];

/** Count votes per option ID. */
function tallyVotes(votes: PollVote[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { optionIds } of votes) {
    for (const id of optionIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/** Voter avatars shown in the stack. */
const AVATAR_STACK_SIZE = 6;

/** Clickable avatar stack + "N votes" label. */
function VoterAvatarsButton({
  votes,
  totalVotes,
  onClick,
  VoterAvatar,
}: {
  votes: PollVote[];
  totalVotes: number;
  onClick: () => void;
  VoterAvatar: VoterAvatarComponent;
}) {
  return (
    <button onClick={onClick} className="flex items-center gap-1.5 group">
      <div className="flex -space-x-1.5">
        {votes.slice(0, AVATAR_STACK_SIZE).map((vote) => (
          <VoterAvatar key={vote.voter} voter={vote.voter} className="size-5 ring-1 ring-background" fallbackClassName="bg-primary/20 text-primary text-[8px]" />
        ))}
      </div>
      <span className="text-xs text-muted-foreground group-hover:text-foreground transition-colors">
        <FormattedMessage id="poll.voteCount" defaultMessage="{count, plural, one {# vote} other {# votes}}" values={{ count: totalVotes }} />
      </span>
    </button>
  );
}

/** A poll, whichever protocol it's from: `PollContent` and `AnkhPoll` say what's in it. */
export function PollView({ question, options, tags = NO_TAGS, multiple, maxChoices = Infinity, ended, votes, me, canVote, isVoting = false, onVote, VoterAvatar, VoterRow }: PollViewProps) {
  const hasImages = options.some((opt) => opt.images.length > 0);

  // Modal state
  const [votersModalOpen, setVotersModalOpen] = useState(false);
  const [votersModalOptionId, setVotersModalOptionId] = useState<string | null>(null);

  const tally = useMemo(() => tallyVotes(votes), [votes]);
  const totalVotes = useMemo(() => {
    let sum = 0;
    for (const count of tally.values()) sum += count;
    return sum;
  }, [tally]);
  // Multiple-choice voters can pick several options, so count people, not picks.
  const voterCount = multiple ? votes.length : totalVotes;

  const showResults = ended || (!!me && votes.some((v) => v.voter === me));

  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);

  const toggleOption = (optionId: string) => {
    if (!multiple) {
      setSelectedOptions([optionId]);
      return;
    }
    setSelectedOptions((prev) => {
      if (prev.includes(optionId)) return prev.filter((id) => id !== optionId);
      return prev.length < maxChoices ? [...prev, optionId] : prev;
    });
  };

  const handleVote = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (selectedOptions.length === 0 || !canVote || showResults) return;
    // Keep responses in the poll's option order.
    onVote(options.map((opt) => opt.id).filter((id) => selectedOptions.includes(id)));
  };

  const openVotersModal = (optionId: string | null) => {
    setVotersModalOptionId(optionId);
    setVotersModalOpen(true);
  };

  return (
    <div className="mt-2" onClick={(e) => e.stopPropagation()}>
      {/* Question */}
      <div className="text-[15px] leading-relaxed font-medium break-words">
        {question}
      </div>

      {/* Poll type + expiry badges + voter avatars + vote count */}
      <div className="flex items-center gap-2 mt-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground bg-secondary/60 px-2 py-0.5 rounded-full">
          <BarChart3 className="size-3" />
          {multiple
            ? <FormattedMessage id="poll.multipleChoice" defaultMessage="Multiple choice" />
            : <FormattedMessage id="poll.singleChoice" defaultMessage="Single choice" />}
        </span>
        {ended && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground bg-secondary/60 px-2 py-0.5 rounded-full">
            <Clock className="size-3" />
            <FormattedMessage id="poll.ended" defaultMessage="Ended" />
          </span>
        )}

        {/* Total vote count pushed to the right */}
        {showResults && (
          <button
            onClick={() => openVotersModal(null)}
            className="ml-auto text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <FormattedMessage id="poll.voteCount" defaultMessage="{count, plural, one {# vote} other {# votes}}" values={{ count: voterCount }} />
          </button>
        )}
      </div>

      {/* One reveal for every option image when the post's media is gated */}
      {hasImages && <MediaGate className="mt-3" />}

      {/* Results: voters walk to the side or slice they picked */}
      {showResults && (
        <PollArena
          options={options}
          tags={tags}
          votes={votes}
          tally={tally}
          totalVotes={totalVotes}
          VoterAvatar={VoterAvatar}
          me={me}
          onOpenVoters={openVotersModal}
        />
      )}

      {/* Options: a grid of image tiles when any option has an image */}
      {!showResults && (
        <div className={cn('mt-3', hasImages ? pollTileGridClass(options.length) : 'space-y-2')}>
          {options.map((opt) => {
            const isSelected = selectedOptions.includes(opt.id);

            return (
              <div key={opt.id} className="relative">
                <button
                  onClick={() => toggleOption(opt.id)}
                  aria-pressed={isSelected}
                  className={cn(
                    'w-full text-left rounded-lg border border-border-subtle text-sm transition-colors',
                    hasImages ? 'flex flex-col overflow-hidden' : 'px-3 py-2.5',
                    isSelected
                      ? 'border-primary bg-primary/10 font-semibold'
                      : 'border-border-subtle hover:bg-secondary/40',
                  )}
                >
                  {!hasImages ? (
                    <EmojifiedText tags={tags}>{opt.text}</EmojifiedText>
                  ) : opt.images.length > 0 ? (
                    <>
                      <PollOptionImages images={opt.images} alt={opt.text} variant="tile" />
                      {opt.text && (
                        <span className="line-clamp-2 break-words px-2.5 py-1.5">
                          <EmojifiedText tags={tags}>{opt.text}</EmojifiedText>
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="flex aspect-square w-full items-center justify-center break-words bg-secondary p-3 text-center">
                      <span className="line-clamp-4">
                        <EmojifiedText tags={tags}>{opt.text}</EmojifiedText>
                      </span>
                    </span>
                  )}
                </button>
                <PollOptionZoomButton images={opt.images} className="absolute right-2 top-2" />
              </div>
            );
          })}
        </div>
      )}

      {/* Vote button + voter avatars (voting mode only) */}
      {!showResults && (
        <div className="flex items-center justify-between mt-3">
          {voterCount > 0 ? (
            <VoterAvatarsButton
              votes={votes}
              totalVotes={voterCount}
              onClick={() => openVotersModal(null)}
              VoterAvatar={VoterAvatar}
            />
          ) : (
            <span className="text-xs text-muted-foreground"><FormattedMessage id="poll.voteCount" defaultMessage="{count, plural, one {# vote} other {# votes}}" values={{ count: 0 }} /></span>
          )}
          {canVote && (
            <button
              onClick={handleVote}
              disabled={selectedOptions.length === 0 || isVoting}
              className={cn(
                'text-sm font-semibold px-4 py-1.5 rounded-full transition-colors',
                selectedOptions.length > 0 && !isVoting
                  ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                  : 'bg-secondary text-muted-foreground cursor-not-allowed',
              )}
            >
              <FormattedMessage id="poll.vote" defaultMessage="Vote" />
            </button>
          )}
        </div>
      )}

      {/* Voters Modal */}
      <PollVotersModal
        open={votersModalOpen}
        onOpenChange={setVotersModalOpen}
        allVotes={votes}
        options={options}
        tags={tags}
        VoterRow={VoterRow}
        initialOptionId={votersModalOptionId}
      />
    </div>
  );
}

/* ──── Poll Voters Modal ──── */

interface PollVotersModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  allVotes: PollVote[];
  options: PollOption[];
  tags: string[][];
  VoterRow: VoterRowComponent;
  initialOptionId?: string | null;
}

function PollVotersModal({ open, onOpenChange, allVotes, options, tags, VoterRow, initialOptionId }: PollVotersModalProps) {
  const intl = useIntl();
  const [activeFilter, setActiveFilter] = useState<string | null>(initialOptionId ?? null);

  // Sync filter when modal opens with a specific option
  useMemo(() => {
    if (open) setActiveFilter(initialOptionId ?? null);
  }, [open, initialOptionId]);

  // Build a map from option ID to label for display
  const optionLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of options) {
      map.set(opt.id, opt.text || intl.formatMessage({ id: 'poll.imageOption', defaultMessage: 'Image' }));
    }
    return map;
  }, [options, intl]);

  // Filter voters based on active filter
  const filteredVoters = useMemo(() => {
    if (activeFilter === null) return allVotes;
    return allVotes.filter((vote) => vote.optionIds.includes(activeFilter));
  }, [allVotes, activeFilter]);

  // Tally per option for the count badges
  const tally = useMemo(() => tallyVotes(allVotes), [allVotes]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[460px] rounded-2xl p-0 gap-0 border-border overflow-hidden [&>button]:hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 h-12">
          <DialogTitle className="text-base font-semibold"><FormattedMessage id="poll.voters" defaultMessage="Voters" /></DialogTitle>
          <button
            onClick={() => onOpenChange(false)}
            aria-label={intl.formatMessage({ id: 'poll.closeVoters', defaultMessage: 'Close' })}
            className="p-1.5 -mr-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Option filter bars — scrollable when more than 3 */}
        <ScrollArea className={cn('px-4', options.length > 2 && 'max-h-[120px]')}>
          <div className="space-y-1.5">
            {/* "All" bar */}
            <button
              onClick={() => setActiveFilter(null)}
              className={cn(
                'relative w-full overflow-hidden rounded-lg border border-border-subtle transition-colors text-left',
                activeFilter === null ? 'border-primary' : 'border-border-subtle hover:border-muted-foreground/40',
              )}
            >
              <div
                className={cn(
                  'absolute inset-0 transition-all duration-500',
                  activeFilter === null ? 'bg-primary/15' : 'bg-secondary/40',
                )}
                style={{ width: '100%' }}
              />
              <div className="relative flex items-center justify-between px-3 py-2">
                <span className={cn('text-sm', activeFilter === null && 'font-semibold')}>
                  <FormattedMessage id="poll.allVotes" defaultMessage="All" />
                </span>
                <span className="text-sm font-medium tabular-nums text-muted-foreground shrink-0 ml-3">
                  {allVotes.length}
                </span>
              </div>
            </button>

            {/* Per-option bars */}
            {options.map((opt) => {
              const count = tally.get(opt.id) ?? 0;
              const pct = allVotes.length > 0 ? Math.round((count / allVotes.length) * 100) : 0;
              const isActive = activeFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => setActiveFilter(opt.id)}
                  className={cn(
                    'relative w-full overflow-hidden rounded-lg border border-border-subtle transition-colors text-left',
                    isActive ? 'border-primary' : 'border-border-subtle hover:border-muted-foreground/40',
                  )}
                >
                  <div
                    className={cn(
                      'absolute inset-0 transition-all duration-500',
                      isActive ? 'bg-primary/15' : 'bg-secondary/40',
                    )}
                    style={{ width: `${pct}%` }}
                  />
                  <div className="relative flex items-center justify-between px-3 py-2">
                    <span className={cn('text-sm min-w-0', isActive && 'font-semibold')}>
                      <PollOptionLabel option={opt} tags={tags} />
                    </span>
                    <span className="text-sm font-medium tabular-nums text-muted-foreground shrink-0 ml-3">
                      {count}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </ScrollArea>

        {/* Primary accent divider — only when scrollbox is active */}
        {options.length > 2 && <div className="mx-4 h-1 bg-primary rounded-full" />}

        {/* Voter list */}
        <ScrollArea className="max-h-[60vh]">
          {filteredVoters.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground text-sm">
              <FormattedMessage id="poll.noVotes" defaultMessage="No votes yet" />
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filteredVoters.map((vote) => (
                <VoterRow key={vote.id} vote={vote} labels={vote.optionIds.flatMap((id) => optionLabelMap.get(id) ?? [])} />
              ))}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
