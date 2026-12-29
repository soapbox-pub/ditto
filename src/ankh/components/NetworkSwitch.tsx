import { useIntl } from 'react-intl';

import { useCurrentUser } from '@/hooks/useCurrentUser';
import { cn } from '@/lib/utils';

import { bringToFront, MAIN_PROTOCOL, useAnkhAccounts, type Protocol } from '../accounts';
import { useFrontProtocol } from '../hooks/useAnkh';

const NAMES: Record<Protocol, string> = { ankh: 'Ankh', nostr: 'Nostr' };

const NETWORKS: Protocol[] = MAIN_PROTOCOL === 'ankh' ? ['ankh', 'nostr'] : ['nostr', 'ankh'];

/** Which network a new post goes to, for someone with an account on both. Nobody else sees it. */
export function NetworkSwitch({ className }: { className?: string }) {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const { accounts } = useAnkhAccounts();
  const front = useFrontProtocol();
  if (!user || accounts.length === 0) return null;
  return (
    <div role="radiogroup" aria-label={intl.formatMessage({ id: 'ankh.network.label', defaultMessage: 'Post to' })} className={cn('inline-flex items-center gap-0.5 rounded-full bg-secondary p-0.5', className)}>
      {NETWORKS.map((protocol) => (
        <button
          key={protocol}
          type="button"
          role="radio"
          aria-checked={front === protocol}
          onClick={() => bringToFront(protocol)}
          className={cn('rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', front === protocol ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
        >
          {NAMES[protocol]}
        </button>
      ))}
    </div>
  );
}
