import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useIntl } from 'react-intl';
import { Link } from 'react-router-dom';

import { PollView, type PollVote, type VoterAvatarProps } from '@/components/PollView';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { timeAgo } from '@/lib/timeAgo';
import { cn } from '@/lib/utils';

import { engine } from '../engine';
import { useAnkhRelays, useAnkhUser } from '../hooks/useAnkh';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { useAnkhProfile } from '../hooks/useAnkhRecords';
import { POLL_VOTE_KIND } from '../kinds/definitions';
import type { PollBody } from '../lib/bodies';
import { personPath } from '../lib/paths';
import { AnkhAvatar, useAnkhName } from './AnkhPerson';
import { AnkhPicture } from './AnkhPicture';

/** The most votes counted one by one, as which count can't be left to a relay (see its page, `kinds/text`). */
const MOST_VOTES = 500;

/** Ankh's side of Ditto's poll. */
export function AnkhPoll({ record, poll }: { record: AnkhRecord; poll: PollBody }) {
  const uri = uriOf(record);
  const relays = useAnkhRelays();
  const { me } = useAnkhUser();
  const { vote, attempt } = useAnkhActions();
  const [busy, setBusy] = useState(false);
  const most = poll.maxChoices ?? 1;
  const options = useMemo(() => poll.options.map((text, i) => ({ id: String(i), text, images: [] })), [poll.options]);

  const { data: votes, isPending } = useQuery({
    queryKey: ['ankh', 'votes', uri],
    queryFn: async () => (await engine.query({ where: { kind: POLL_VOTE_KIND, 'body.subject': uri }, limit: MOST_VOTES }, relays)).records,
  });

  const counted = useMemo(() => {
    const byVoter = new Map<string, PollVote>();
    for (const v of votes ?? []) {
      const choices = v.body.choices as number[];
      const at = v.updated ?? v.published;
      if (byVoter.has(v.author) || choices.length > most || choices.some((c) => c >= poll.options.length)) continue;
      if (poll.end !== undefined && at > poll.end) continue;
      byVoter.set(v.author, { id: v.id, voter: v.author, votedAt: Math.floor(Date.parse(at) / 1000), optionIds: choices.map(String) });
    }
    return [...byVoter.values()];
  }, [votes, poll, most]);

  return (
    <PollView
      question={<p dir="auto" className="whitespace-pre-wrap">{poll.content}</p>}
      options={options}
      multiple={most > 1}
      maxChoices={most}
      ended={poll.end !== undefined && Date.parse(poll.end) <= Date.now()}
      votes={counted}
      me={me}
      canVote={!!me}
      isVoting={busy || isPending}
      onVote={async (ids) => {
        setBusy(true);
        await attempt(() => vote(record, ids.map(Number)));
        setBusy(false);
      }}
      VoterAvatar={VoterAvatar}
      VoterRow={VoterRow}
    />
  );
}

function VoterAvatar({ voter, className, style, fallbackClassName, fallbackStyle, children }: VoterAvatarProps) {
  const { profile } = useAnkhProfile(voter);
  const name = useAnkhName(voter);
  return (
    <Avatar className={cn('overflow-hidden', className)} style={style} title={name}>
      {profile.avatar
        ? <AnkhPicture picture={profile.avatar} className="size-full" />
        : <AvatarFallback className={fallbackClassName} style={fallbackStyle}><AvatarInitial name={profile.name} id={voter} /></AvatarFallback>}
      {children}
    </Avatar>
  );
}

function VoterRow({ vote, labels }: { vote: PollVote; labels: string[] }) {
  const intl = useIntl();
  const name = useAnkhName(vote.voter);
  return (
    <Link to={personPath(vote.voter)} className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors">
      <AnkhAvatar identity={vote.voter} className="size-10 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="font-bold text-sm truncate"><bdi>{name}</bdi></p>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="truncate">{labels.join(', ')}</span>
          <span className="shrink-0">{timeAgo(vote.votedAt, intl)}</span>
        </div>
      </div>
      <ChevronRight className="size-4 text-muted-foreground shrink-0" />
    </Link>
  );
}
