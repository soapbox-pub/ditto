import { profileName } from '@/lib/getDisplayName';
import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Clock, X, ChevronRight } from 'lucide-react';
import { useNostr } from '@nostrify/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as nip19 from '@/lib/nip19';
import { FormattedMessage, useIntl } from 'react-intl';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useNostrPublish } from '@/hooks/useNostrPublish';
import { useAuthor } from '@/hooks/useAuthor';
import { useAuthors, type AuthorData } from '@/hooks/useAuthors';
import { useBlossomServers } from '@/hooks/useBlossomFallback';
import { NoteContent } from '@/components/NoteContent';
import { PollArena } from '@/components/PollArena';
import { PollOptionImages, PollOptionLabel, PollOptionZoomButton, pollTileGridClass } from '@/components/PollOptionLabel';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { EmojifiedText } from '@/components/CustomEmoji';
import { MediaGate } from '@/components/MediaGate';
import { VerifiedNip05Text } from '@/components/Nip05Badge';
import { getAvatarShape } from '@/lib/avatarShape';
import { parsePollOptions } from '@/lib/pollOptions';
import { rollbackQuery } from '@/lib/optimisticEvent';
import { timeAgo } from '@/lib/timeAgo';
import { cn } from '@/lib/utils';
import type { ProfileImeta } from '@/lib/profileImeta';
import type { NostrEvent } from '@nostrify/nostrify';

type PollOption = ReturnType<typeof parsePollOptions>[number];

function getTag(tags: string[][], name: string): string | undefined {
  return tags.find(([n]) => n === name)?.[1];
}

/** Deduplicate votes: keep one per pubkey (latest wins). */
function dedupeVotes(events: NostrEvent[]): NostrEvent[] {
  const map = new Map<string, NostrEvent>();
  for (const ev of events) {
    const existing = map.get(ev.pubkey);
    if (!existing || ev.created_at > existing.created_at) {
      map.set(ev.pubkey, ev);
    }
  }
  return Array.from(map.values());
}

/** Count votes per option ID from deduplicated vote events. */
function tallyVotes(
  votes: NostrEvent[],
  pollType: string,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const vote of votes) {
    const responseTags = vote.tags.filter(([n]) => n === 'response');
    if (pollType === 'singlechoice') {
      // Only first response counts
      const optionId = responseTags[0]?.[1];
      if (optionId) counts.set(optionId, (counts.get(optionId) ?? 0) + 1);
    } else {
      // Multiplechoice: first response per option ID
      const seen = new Set<string>();
      for (const [, optionId] of responseTags) {
        if (optionId && !seen.has(optionId)) {
          seen.add(optionId);
          counts.set(optionId, (counts.get(optionId) ?? 0) + 1);
        }
      }
    }
  }
  return counts;
}

/** Get voter events for a specific option ID. */
function getVotersForOption(
  votes: NostrEvent[],
  optionId: string,
  pollType: string,
): NostrEvent[] {
  return votes.filter((vote) => {
    const responseTags = vote.tags.filter(([n]) => n === 'response');
    if (pollType === 'singlechoice') {
      return responseTags[0]?.[1] === optionId;
    } else {
      return responseTags.some(([, id]) => id === optionId);
    }
  });
}

const EMPTY_AUTHORS: Map<string, AuthorData> = new Map();

/** Voter avatars shown in the stack. */
const AVATAR_STACK_SIZE = 6;

/** Clickable avatar stack + "N votes" label. */
function VoterAvatarsButton({
  votes,
  totalVotes,
  onClick,
  className,
}: {
  votes: NostrEvent[];
  totalVotes: number;
  onClick: () => void;
  className?: string;
}) {
  const intl = useIntl();
  const shown = useMemo(() => votes.slice(0, AVATAR_STACK_SIZE), [votes]);
  // Only fetch profiles for the avatars in the stack, not every voter.
  const shownPubkeys = useMemo(() => shown.map((vote) => vote.pubkey), [shown]);
  const { data: authorsMap } = useAuthors(shownPubkeys);
  return (
    <button onClick={onClick} className={cn('flex items-center gap-1.5 group', className)}>
      <div className="flex -space-x-1.5">
        {shown.map((vote) => {
          const authorData = authorsMap?.get(vote.pubkey);
          const metadata = authorData?.metadata;
          const avatarShape = getAvatarShape(metadata);
          const name = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
          return (
            <Avatar key={vote.pubkey} shape={avatarShape} className="size-5 ring-1 ring-background">
              <AvatarImage src={metadata?.picture} imeta={authorData?.imeta?.picture} alt={name} />
              <AvatarFallback className="bg-primary/20 text-primary text-[8px]">
                {name[0]?.toUpperCase()}
              </AvatarFallback>
            </Avatar>
          );
        })}
      </div>
      <span className="text-xs text-muted-foreground group-hover:text-foreground transition-colors">
        <FormattedMessage id="poll.voteCount" defaultMessage="{count, plural, one {# vote} other {# votes}}" values={{ count: totalVotes }} />
      </span>
    </button>
  );
}

export function PollContent({ event }: { event: NostrEvent }) {
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const { mutate: publishEvent } = useNostrPublish();

  const blossomServers = useBlossomServers();
  const options = useMemo(() => parsePollOptions(event.tags, blossomServers), [event.tags, blossomServers]);
  const hasImages = options.some((opt) => opt.images.length > 0);
  const pollType = getTag(event.tags, 'polltype') ?? 'singlechoice';
  const endsAt = getTag(event.tags, 'endsAt');
  const isExpired = endsAt ? Number(endsAt) < Math.floor(Date.now() / 1000) : false;

  // Modal state
  const [votersModalOpen, setVotersModalOpen] = useState(false);
  const [votersModalOptionId, setVotersModalOptionId] = useState<string | null>(null);

  // Fetch vote events
  const { data: votes } = useQuery<NostrEvent[]>({
    queryKey: ['poll-votes', event.id],
    queryFn: async ({ signal }) => {
      const filter: Record<string, unknown> = {
        kinds: [1018],
        '#e': [event.id],
        limit: 200,
      };
      if (endsAt) filter.until = Number(endsAt);
      const results = await nostr.query(
        [filter as { kinds: number[]; '#e': string[]; limit: number; until?: number }],
        { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) },
      );
      return dedupeVotes(results);
    },
    staleTime: 30_000,
  });

  const tally = useMemo(() => tallyVotes(votes ?? [], pollType), [votes, pollType]);
  const totalVotes = useMemo(() => {
    let sum = 0;
    for (const count of tally.values()) sum += count;
    return sum;
  }, [tally]);
  // Multiple-choice voters can pick several options, so count people, not picks.
  const voterCount = pollType === 'multiplechoice' ? (votes?.length ?? 0) : totalVotes;

  // Check if current user already voted
  const userVote = useMemo(() => {
    if (!user || !votes) return undefined;
    return votes.find((v) => v.pubkey === user.pubkey);
  }, [user, votes]);

  const hasVoted = !!userVote;
  const showResults = hasVoted || isExpired;

  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);

  const toggleOption = (optionId: string) => {
    if (pollType !== 'multiplechoice') {
      setSelectedOptions([optionId]);
      return;
    }
    setSelectedOptions((prev) =>
      prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId],
    );
  };

  const handleVote = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (selectedOptions.length === 0 || !user || hasVoted || isExpired) return;

    // Keep responses in the poll's option order.
    const responseTags = options
      .filter((opt) => selectedOptions.includes(opt.id))
      .map((opt) => ['response', opt.id]);

    const votesKey = ['poll-votes', event.id];
    // Snapshot for rollback if the publish fails.
    const snapshot = queryClient.getQueryData<NostrEvent[]>(votesKey);

    // Optimistically append the user's vote so the tally and "you voted"
    // state update instantly, before the relay round-trip.
    const optimisticVote: NostrEvent = {
      id: `optimistic-${event.id}-${user.pubkey}`,
      pubkey: user.pubkey,
      created_at: Math.floor(Date.now() / 1000),
      kind: 1018,
      tags: [
        ['e', event.id],
        ...responseTags,
      ],
      content: '',
      sig: '',
    };
    queryClient.setQueryData<NostrEvent[]>(votesKey, (prev) =>
      dedupeVotes([...(prev ?? []), optimisticVote]),
    );

    publishEvent({
      kind: 1018,
      content: '',
      tags: [
        ['e', event.id],
        ...responseTags,
      ],
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['poll-votes', event.id] });
      },
      onError: () => {
        rollbackQuery(queryClient, votesKey, snapshot);
      },
    });
  };

  const openVotersModal = (optionId: string | null) => {
    setVotersModalOptionId(optionId);
    setVotersModalOpen(true);
  };

  return (
    <div className="mt-2" onClick={(e) => e.stopPropagation()}>
      {/* Question */}
      <div className="text-[15px] leading-relaxed font-medium break-words">
        <NoteContent event={event} />
      </div>

      {/* Poll type + expiry badges + voter avatars + vote count */}
      <div className="flex items-center gap-2 mt-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground bg-secondary/60 px-2 py-0.5 rounded-full">
          <BarChart3 className="size-3" />
          {pollType === 'multiplechoice'
            ? <FormattedMessage id="poll.multipleChoice" defaultMessage="Multiple choice" />
            : <FormattedMessage id="poll.singleChoice" defaultMessage="Single choice" />}
        </span>
        {isExpired && (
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
          tags={event.tags}
          votes={votes ?? []}
          tally={tally}
          totalVotes={totalVotes}
          pollType={pollType}
          userPubkey={user?.pubkey}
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
                    <EmojifiedText tags={event.tags}>{opt.text}</EmojifiedText>
                  ) : opt.images.length > 0 ? (
                    <>
                      <PollOptionImages images={opt.images} alt={opt.text} variant="tile" />
                      {opt.text && (
                        <span className="line-clamp-2 break-words px-2.5 py-1.5">
                          <EmojifiedText tags={event.tags}>{opt.text}</EmojifiedText>
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="flex aspect-square w-full items-center justify-center break-words bg-secondary p-3 text-center">
                      <span className="line-clamp-4">
                        <EmojifiedText tags={event.tags}>{opt.text}</EmojifiedText>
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
              votes={votes ?? []}
              totalVotes={voterCount}
              onClick={() => openVotersModal(null)}
            />
          ) : (
            <span className="text-xs text-muted-foreground"><FormattedMessage id="poll.voteCount" defaultMessage="{count, plural, one {# vote} other {# votes}}" values={{ count: 0 }} /></span>
          )}
          {user && (
            <button
              onClick={handleVote}
              disabled={selectedOptions.length === 0}
              className={cn(
                'text-sm font-semibold px-4 py-1.5 rounded-full transition-colors',
                selectedOptions.length > 0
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
        allVotes={votes ?? []}
        options={options}
        tags={event.tags}
        pollType={pollType}
        initialOptionId={votersModalOptionId}
      />
    </div>
  );
}

/* ──── Poll Voters Modal ──── */

interface PollVotersModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  allVotes: NostrEvent[];
  options: PollOption[];
  tags: string[][];
  pollType: string;
  initialOptionId?: string | null;
}

function PollVotersModal({ open, onOpenChange, allVotes, options, tags, pollType, initialOptionId }: PollVotersModalProps) {
  const intl = useIntl();
  const [activeFilter, setActiveFilter] = useState<string | null>(initialOptionId ?? null);

  // Every voter's profile, but only once someone actually opens the list.
  const voterPubkeys = useMemo(() => (open ? allVotes.map((v) => v.pubkey) : []), [open, allVotes]);
  const { data: batchAuthors, isError: batchFailed } = useAuthors(voterPubkeys);
  // An empty map on failure makes every row fetch its own profile.
  const authorsMap = batchAuthors ?? (batchFailed ? EMPTY_AUTHORS : undefined);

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
    return getVotersForOption(allVotes, activeFilter, pollType);
  }, [allVotes, activeFilter, pollType]);

  // Tally per option for the count badges
  const tally = useMemo(() => tallyVotes(allVotes, pollType), [allVotes, pollType]);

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
                <VoterRow
                  key={vote.id}
                  vote={vote}
                  optionLabelMap={optionLabelMap}
                  pollType={pollType}
                  authorsMap={authorsMap}
                />
              ))}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

/* ──── Voter Row ──── */

interface VoterRowProps {
  vote: NostrEvent;
  optionLabelMap: Map<string, string>;
  pollType: string;
  authorsMap?: Map<string, { pubkey: string; event?: NostrEvent; metadata?: import('@nostrify/nostrify').NostrMetadata; imeta?: ProfileImeta }>;
}

function VoterRow({ vote, optionLabelMap, pollType, authorsMap }: VoterRowProps) {
  const intl = useIntl();
  // Use batch-fetched author data, falling back to an individual fetch only
  // if the batch finished without this voter.
  const individualAuthor = useAuthor(authorsMap && !authorsMap.has(vote.pubkey) ? vote.pubkey : undefined);
  const authorData = authorsMap?.get(vote.pubkey) ?? individualAuthor.data;
  const metadata = authorData?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });

  const nevent = useMemo(
    () => nip19.neventEncode({ id: vote.id, author: vote.pubkey }),
    [vote.id, vote.pubkey],
  );

  // Resolve which option(s) this person voted for
  const votedOptions = useMemo(() => {
    const responseTags = vote.tags.filter(([n]) => n === 'response');
    if (pollType === 'singlechoice') {
      const id = responseTags[0]?.[1];
      const label = id ? optionLabelMap.get(id) : undefined;
      return label ? [label] : [];
    }
    const labels: string[] = [];
    const seen = new Set<string>();
    for (const [, id] of responseTags) {
      if (id && !seen.has(id)) {
        seen.add(id);
        const label = optionLabelMap.get(id);
        if (label) labels.push(label);
      }
    }
    return labels;
  }, [vote.tags, pollType, optionLabelMap]);

  return (
    <Link
      to={`/${nevent}`}
      onClick={() => {
        // Close any open dialogs by dispatching escape
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      }}
      className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors"
    >
      <Avatar shape={avatarShape} className="size-10 shrink-0">
        <AvatarImage src={metadata?.picture} imeta={authorData?.imeta?.picture} alt={displayName} />
        <AvatarFallback className="bg-primary/20 text-primary text-sm">
          {displayName[0].toUpperCase()}
        </AvatarFallback>
      </Avatar>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-sm truncate">
            {authorData?.event ? (
              <EmojifiedText tags={authorData.event.tags}>{displayName}</EmojifiedText>
            ) : displayName}
          </span>
          {metadata?.nip05 && (
            <VerifiedNip05Text nip05={metadata.nip05} pubkey={vote.pubkey} className="text-xs text-muted-foreground truncate" />
          )}
        </div>
        <div className="flex items-center gap-2">
          {votedOptions.length > 0 && (
            <span className="text-xs text-muted-foreground truncate">
              {votedOptions.join(', ')}
            </span>
          )}
          <span className="text-xs text-muted-foreground shrink-0">{timeAgo(vote.created_at, intl)}</span>
        </div>
      </div>

      <ChevronRight className="size-4 text-muted-foreground shrink-0" />
    </Link>
  );
}


