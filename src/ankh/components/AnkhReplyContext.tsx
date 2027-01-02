import { FormattedMessage } from 'react-intl';

import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';

import { authorIn } from '../lib/paths';
import { AnkhName } from './AnkhPerson';
import { AnkhQuote } from './AnkhRecordCard';

/** Whose record an answer is to, whichever network the answer is on. Resting on it shows the record. */
export function AnkhReplyContext({ uri, hints, className }: { uri: string; hints?: string[]; className?: string }) {
  const author = authorIn(uri);
  if (!author) return null;
  return (
    <div className={className ?? 'flex items-center flex-wrap gap-x-1 text-sm text-muted-foreground mt-2 mb-1 min-w-0 overflow-hidden'}>
      <HoverCard openDelay={300} closeDelay={150}>
        <HoverCardTrigger asChild><span className="shrink-0 cursor-pointer hover:underline"><FormattedMessage id="replyContext.replyingTo" defaultMessage="Replying to" /></span></HoverCardTrigger>
        <HoverCardContent side="bottom" align="start" sideOffset={4} className="w-80 p-0 rounded-2xl shadow-lg" onClick={(e) => e.stopPropagation()}>
          <AnkhQuote uri={uri} hints={hints} className="border-0 rounded-none" />
        </HoverCardContent>
      </HoverCard>
      <AnkhName identity={author} at className="text-primary max-w-[200px]" />
    </div>
  );
}
