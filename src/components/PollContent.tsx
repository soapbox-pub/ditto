import { profileName } from '@/lib/getDisplayName';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useNostr } from '@nostrify/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as nip19 from '@/lib/nip19';
import { useIntl } from 'react-intl';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useNostrPublish } from '@/hooks/useNostrPublish';
import { useAuthor } from '@/hooks/useAuthor';
import { useBlossomServers } from '@/hooks/useBlossomFallback';
import { NoteContent } from '@/components/NoteContent';
import { PollView, type PollVote, type VoterAvatarProps } from '@/components/PollView';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { EmojifiedText } from '@/components/CustomEmoji';
import { VerifiedNip05Text } from '@/components/Nip05Badge';
import { getAvatarShape } from '@/lib/avatarShape';
import { parsePollOptions } from '@/lib/pollOptions';
import { rollbackQuery } from '@/lib/optimisticEvent';
import { timeAgo } from '@/lib/timeAgo';
import type { NostrEvent } from '@nostrify/nostrify';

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
/** Option IDs a vote counts toward: a single-choice poll takes only the first response. */
function votedOptionIds(vote: NostrEvent, multiple: boolean): string[] {
  const ids = vote.tags.filter(([n]) => n === 'response').map(([, id]) => id);
  if (!multiple) return ids[0] ? [ids[0]] : [];
  return [...new Set(ids.filter(Boolean))];
}

export function PollContent({ event }: { event: NostrEvent }) {
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const { mutate: publishEvent } = useNostrPublish();

  const blossomServers = useBlossomServers();
  const options = useMemo(() => parsePollOptions(event.tags, blossomServers), [event.tags, blossomServers]);
  const multiple = getTag(event.tags, 'polltype') === 'multiplechoice';
  const endsAt = getTag(event.tags, 'endsAt');
  const isExpired = endsAt ? Number(endsAt) < Math.floor(Date.now() / 1000) : false;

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
  const pollVotes = useMemo(
    () => (votes ?? []).map((v): PollVote => ({ id: v.id, voter: v.pubkey, votedAt: v.created_at, optionIds: votedOptionIds(v, multiple) })),
    [votes, multiple],
  );

  const handleVote = (optionIds: string[]) => {
    if (!user) return;
    const responseTags = optionIds.map((id) => ['response', id]);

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

  return (
    <PollView
      question={<NoteContent event={event} />}
      options={options}
      tags={event.tags}
      multiple={multiple}
      ended={isExpired}
      votes={pollVotes}
      me={user?.pubkey}
      canVote={!!user}
      onVote={handleVote}
      VoterAvatar={VoterAvatar}
      VoterRow={VoterRow}
    />
  );
}

function VoterAvatar({ voter, className, style, fallbackClassName, fallbackStyle, children }: VoterAvatarProps) {
  const intl = useIntl();
  const { data: author } = useAuthor(voter);
  const metadata = author?.metadata;
  const name = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  return (
    <Avatar shape={getAvatarShape(metadata)} className={className} style={style} title={name}>
      <AvatarImage src={metadata?.picture} imeta={author?.imeta?.picture} alt={name} />
      <AvatarFallback className={fallbackClassName} style={fallbackStyle}><AvatarInitial name={name} id={voter} /></AvatarFallback>
      {children}
    </Avatar>
  );
}

function VoterRow({ vote, labels }: { vote: PollVote; labels: string[] }) {
  const intl = useIntl();
  const { data: authorData } = useAuthor(vote.voter);
  const metadata = authorData?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });

  const nevent = useMemo(
    () => nip19.neventEncode({ id: vote.id, author: vote.voter }),
    [vote.id, vote.voter],
  );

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
          <AvatarInitial name={displayName} id={vote.voter} />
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
            <VerifiedNip05Text nip05={metadata.nip05} pubkey={vote.voter} className="text-xs text-muted-foreground truncate" />
          )}
        </div>
        <div className="flex items-center gap-2">
          {labels.length > 0 && (
            <span className="text-xs text-muted-foreground truncate">
              {labels.join(', ')}
            </span>
          )}
          <span className="text-xs text-muted-foreground shrink-0">{timeAgo(vote.votedAt, intl)}</span>
        </div>
      </div>

      <ChevronRight className="size-4 text-muted-foreground shrink-0" />
    </Link>
  );
}
