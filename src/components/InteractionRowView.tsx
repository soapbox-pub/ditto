import type { ReactNode } from 'react';
import { useIntl } from 'react-intl';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';

import { timeAgo } from '@/lib/timeAgo';

interface InteractionRowViewProps {
  to: string;
  avatar: ReactNode;
  name: ReactNode;
  /** What follows the name, such as a verified address. */
  aside?: ReactNode;
  /** What they wrote with it. */
  note?: string;
  /** Unix seconds. */
  createdAt?: number;
  /** What they did, such as the emoji they reacted with. */
  badge?: ReactNode;
}

/** Someone who did something with a post. Nostr and Ankh each say who. */
export function InteractionRowView({ to, avatar, name, aside, note, createdAt, badge }: InteractionRowViewProps) {
  const intl = useIntl();
  return (
    <Link to={to} className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors">
      {/* The name follows, so it needn't be read out twice. */}
      <div aria-hidden className="shrink-0">{avatar}</div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-sm truncate">{name}</span>
          {aside}
        </div>
        {note && <p dir="auto" className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{note}</p>}
        {createdAt !== undefined && <span className="text-xs text-muted-foreground">{timeAgo(createdAt, intl)}</span>}
      </div>
      {badge}
      <ChevronRight className="size-4 text-muted-foreground shrink-0" />
    </Link>
  );
}

/** The round badge that holds the emoji of a reaction. */
export function ReactionBadge({ children }: { children: ReactNode }) {
  return <div className="flex items-center justify-center shrink-0 bg-secondary/60 rounded-full size-8">{children}</div>;
}
