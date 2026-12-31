import { useIntl } from 'react-intl';

import { useCurrentUser } from '@/hooks/useCurrentUser';
import { cn } from '@/lib/utils';

import { bringToFront, MAIN_PROTOCOL, useAnkhAccounts, type Protocol } from '../accounts';
import { useFrontProtocol } from '../hooks/useAnkh';
import { useNostrCopying } from '../hooks/useNostrAccount';

type Choice = Protocol | 'both';

const NETWORKS: Protocol[] = MAIN_PROTOCOL === 'ankh' ? ['ankh', 'nostr'] : ['nostr', 'ankh'];

/** Which network a new post goes to, for someone with an account on both. Nobody else sees it. */
export function NetworkSwitch({ className }: { className?: string }) {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const { accounts } = useAnkhAccounts();
  const { copies, setCopies } = useNostrCopying();
  const front = useFrontProtocol();
  if (!user || accounts.length === 0) return null;
  const names: Record<Choice, string> = { both: intl.formatMessage({ id: 'ankh.network.both', defaultMessage: 'Both' }), ankh: 'Ankh', nostr: 'Nostr' };
  const chosen: Choice | undefined = front === 'ankh' && copies ? 'both' : front;
  return (
    <div role="radiogroup" aria-label={intl.formatMessage({ id: 'ankh.network.label', defaultMessage: 'Post to' })} className={cn('inline-flex items-center gap-0.5 rounded-full bg-secondary p-0.5', className)}>
      {([...(copies === undefined ? [] : ['both']), ...NETWORKS] as Choice[]).map((choice) => (
        <button
          key={choice}
          type="button"
          role="radio"
          aria-checked={chosen === choice}
          onClick={() => {
            if (choice !== 'nostr' && copies !== undefined) setCopies(choice === 'both');
            bringToFront(choice === 'nostr' ? 'nostr' : 'ankh');
          }}
          className={cn('rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3', chosen === choice ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
        >
          {names[choice]}
        </button>
      ))}
    </div>
  );
}
