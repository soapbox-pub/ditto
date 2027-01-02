import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router-dom';

import type { InteractionTab } from '@/components/InteractionsModal';
import { formatFullDate } from '@/lib/formatFullDate';
import { formatNumber } from '@/lib/formatNumber';
import { cn } from '@/lib/utils';

const bold = (chunks: ReactNode) => <span className="font-bold text-foreground">{chunks}</span>;

interface PostStatsProps {
  reposts?: number;
  quotes?: number;
  reactions?: number;
  zaps?: number;
  /** What most people reacted with, shown in place of a word. */
  emojis?: ReactNode;
  /** The app that it was written with. */
  client?: string;
  /** When it was written, in seconds. */
  at: number;
  /** Anything else about when. */
  note?: ReactNode;
  /** Shows who did it, for posts where that's known. */
  onOpen?: (tab: InteractionTab) => void;
}

/** The row under an opened post, whichever network it's of: how many people did what with it, and when it was written. */
export function PostStats({ reposts = 0, quotes = 0, reactions = 0, zaps = 0, emojis, client, at, note, onOpen }: PostStatsProps) {
  const intl = useIntl();
  const hasCounts = !!(reposts || quotes || reactions || zaps);
  const stat = (tab: InteractionTab, children: ReactNode, layout?: string, hover = 'hover:underline') => (onOpen
    ? <button type="button" onClick={() => onOpen(tab)} className={cn('shrink-0 whitespace-nowrap', layout, hover)}>{children}</button>
    : <span className={cn('shrink-0 whitespace-nowrap', layout)}>{children}</span>);
  return (
    <div className="flex items-center gap-x-3 py-2 sidebar:py-2.5 mt-2 sidebar:mt-3 text-xs sidebar:text-sm text-muted-foreground">
      {reposts > 0 && stat('reposts', (
        <FormattedMessage
          id="postDetail.stats.reposts"
          defaultMessage="{count, plural, one {<b>{formatted}</b> Repost} other {<b>{formatted}</b> Reposts}}"
          values={{ count: reposts, formatted: formatNumber(reposts), b: bold }}
        />
      ))}
      {quotes > 0 && stat('quotes', (
        <FormattedMessage
          id="postDetail.stats.quotes"
          defaultMessage="{count, plural, one {<b>{formatted}</b> Quote} other {<b>{formatted}</b> Quotes}}"
          values={{ count: quotes, formatted: formatNumber(quotes), b: bold }}
        />
      ))}
      {reactions > 0 && stat('reactions', (
        <>
          {bold(formatNumber(reactions))}
          {emojis || intl.formatMessage({ id: 'postDetail.stats.likes', defaultMessage: '{count, plural, one {Like} other {Likes}}' }, { count: reactions })}
        </>
      ), 'inline-flex items-center gap-1', 'hover:[&>span:first-child]:underline')}
      {zaps > 0 && stat('zaps', (
        <FormattedMessage
          id="postDetail.stats.zaps"
          defaultMessage="{count, plural, one {<b>{formatted}</b> Zap} other {<b>{formatted}</b> Zaps}}"
          values={{ count: zaps, formatted: formatNumber(zaps), b: bold }}
        />
      ))}
      <span className={cn('min-w-0 flex items-center gap-1.5', hasCounts && 'ml-auto')}>
        {client && (
          <>
            <Link to={`/client/${encodeURIComponent(client)}`} className="hover:underline truncate min-w-0" onClick={(e) => e.stopPropagation()}>{client}</Link>
            <span className="shrink-0">·</span>
          </>
        )}
        <span className="shrink-0">{formatFullDate(at, intl)}</span>
        {note && <><span className="shrink-0">·</span><span className="shrink-0">{note}</span></>}
      </span>
    </div>
  );
}
