// What a search box suggests from Ankh.

import { FormattedMessage } from 'react-intl';

import { cn } from '@/lib/utils';

import type { AnkhSuggestion } from '../hooks/useAnkhSuggestions';
import { useAnkhProfile } from '../hooks/useAnkhRecords';
import { shortIdentity } from '../lib/paths';
import { AnkhAvatar } from './AnkhPerson';
import { AnkhIcon } from './AnkhIcon';

function Person({ identity }: { identity: string }) {
  const { profile } = useAnkhProfile(identity);
  return (
    <>
      <AnkhAvatar identity={identity} className="size-10" />
      <span className="min-w-0 flex-1">
        <bdi className="block truncate text-sm font-semibold">{profile.name?.trim() || shortIdentity(identity)}</bdi>
        <span className="block truncate text-xs text-muted-foreground">Ankh · {shortIdentity(identity)}</span>
      </span>
    </>
  );
}

/** `selected` is the index in `suggestions` of the one that the keyboard is on. */
export function AnkhSearchItems({ suggestions, selected, onNavigate }: { suggestions: AnkhSuggestion[]; selected: number; onNavigate: (path: string) => void }) {
  return (
    <>
      {suggestions.map(({ path, identity }, i) => (
        <button
          key={path}
          type="button"
          data-search-item
          role="option"
          aria-selected={i === selected}
          onClick={() => onNavigate(path)}
          // The text field keeps the focus.
          onMouseDown={(e) => e.preventDefault()}
          className={cn('flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors', i === selected ? 'bg-accent text-accent-foreground' : 'hover:bg-secondary/60')}
        >
          {identity ? <Person identity={identity} /> : (
            <>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><AnkhIcon className="size-5" /></span>
              <span className="text-sm font-medium"><FormattedMessage id="ankh.search.open" defaultMessage="Open on Ankh" /></span>
            </>
          )}
        </button>
      ))}
    </>
  );
}
