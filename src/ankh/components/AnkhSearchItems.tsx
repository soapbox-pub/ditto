// What a search box suggests from Ankh.

import { FormattedMessage } from 'react-intl';

import { SearchPersonItemView } from '@/components/SearchPersonItem';
import { cn } from '@/lib/utils';

import { useMyAnkhFollows } from '../hooks/useAnkhFollows';
import type { AnkhSuggestion } from '../hooks/useAnkhSuggestions';
import { shortIdentity } from '../lib/paths';
import { AnkhIcon } from './AnkhIcon';
import { AnkhAvatar, useAnkhName } from './AnkhPerson';

interface ItemProps {
  isSelected: boolean;
  /** Whether it's in the sheet on phones, whose rows are larger. */
  inSheet?: boolean;
  onClick: () => void;
}

function Person({ identity, ...view }: ItemProps & { identity: string }) {
  const name = useAnkhName(identity);
  const { identities: followed } = useMyAnkhFollows();
  return (
    <SearchPersonItemView
      {...view}
      avatar={(className) => <AnkhAvatar identity={identity} className={className} />}
      name={<bdi>{name}</bdi>}
      identifier={shortIdentity(identity)}
      isKey
      isFollowed={followed.includes(identity)}
    />
  );
}

/** What was pasted, which may be anything. */
function Pasted({ isSelected, inSheet, onClick }: ItemProps) {
  return (
    <button
      type="button"
      data-search-item
      role="option"
      aria-selected={isSelected}
      onClick={onClick}
      // The text field keeps the focus.
      onMouseDown={(e) => e.preventDefault()}
      className={cn('flex w-full items-center gap-3 text-left transition-colors', inSheet ? 'px-4 py-3' : 'px-3 py-2.5', isSelected ? 'bg-accent text-accent-foreground' : 'hover:bg-secondary/60')}
    >
      <span className={cn('flex shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary', inSheet ? 'size-9' : 'size-10')}><AnkhIcon className="size-5" /></span>
      <span className="text-sm font-medium"><FormattedMessage id="ankh.search.open" defaultMessage="Open on Ankh" /></span>
    </button>
  );
}

interface AnkhSearchItemsProps extends Pick<ItemProps, 'inSheet'> {
  suggestions: AnkhSuggestion[];
  /** The index in `suggestions` of the one that the keyboard is on. */
  selected: number;
  onNavigate: (path: string) => void;
}

export function AnkhSearchItems({ suggestions, selected, inSheet, onNavigate }: AnkhSearchItemsProps) {
  return (
    <>
      {suggestions.map(({ path, identity }, i) => {
        const item: ItemProps = { isSelected: i === selected, inSheet, onClick: () => onNavigate(path) };
        return identity ? <Person key={path} identity={identity} {...item} /> : <Pasted key={path} {...item} />;
      })}
    </>
  );
}
