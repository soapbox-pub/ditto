import { useMemo } from 'react';
import { useIntl } from 'react-intl';

import { ProfileTabFormDialog, type ProfileTabForm } from '@/components/ProfileTabFormDialog';
import { AuthorChip, AuthorFilterDropdown, ListPackPicker } from '@/components/SavedFeedFiltersEditor';
import { useFollowPacks } from '@/hooks/useFollowPacks';
import { useMatchedListId, useUserLists } from '@/hooks/useUserLists';
import { buildKindOptions, parseSelectedKinds } from '@/lib/feedFilterUtils';
import type { ProfileTab, TabFilter } from '@/lib/profileTabsEvent';
import { buildTabSearch, parseMediaSearch } from '@/lib/tabMediaFilter';

interface ProfileTabEditModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Existing tab to edit. If undefined, creates a new tab. */
  tab?: ProfileTab;
  /** Names that other tabs have. */
  taken?: string[];
  /** The profile owner's pubkey — the author when the scope is 'me'. */
  ownerPubkey: string;
  /** Called with the resulting tab on save. */
  onSave: (tab: ProfileTab) => Promise<void>;
  isPending?: boolean;
}

/** What a tab's filter says, as the dialog has it. */
function formOf(tab: ProfileTab | undefined, ownerPubkey: string): ProfileTabForm {
  const filter: TabFilter = tab?.filter ?? { authors: [ownerPubkey] };
  const authors = Array.isArray(filter.authors) ? filter.authors as string[] : [];
  const isMe = authors.length === 1 && authors[0] === ownerPubkey;
  const isContacts = authors.includes('$follows');
  const { query, categories } = parseMediaSearch(typeof filter.search === 'string' ? filter.search : '');
  return {
    label: tab?.label ?? '',
    kinds: parseSelectedKinds(filter),
    media: categories,
    query,
    scope: isMe ? 'me' : isContacts ? 'contacts' : authors.length > 0 ? 'people' : 'global',
    people: isMe || isContacts ? [] : authors.filter((a) => !a.startsWith('$')),
  };
}

function tabOf({ label, kinds, media, query, scope, people }: ProfileTabForm, ownerPubkey: string): ProfileTab {
  // `$follows` is a variable, which the event's `var` tags define.
  const authors = { me: [ownerPubkey], contacts: ['$follows'], people, global: [] }[scope];
  const search = buildTabSearch(query, media);
  const numbers = kinds.map(Number).filter((n) => !isNaN(n) && n > 0);
  return {
    label,
    filter: {
      ...(authors.length > 0 ? { authors } : {}),
      ...(search ? { search } : {}),
      ...(numbers.length > 0 ? { kinds: numbers } : {}),
    },
  };
}

function PeoplePicker({ people, onChange }: { people: string[]; onChange: (people: string[]) => void }) {
  const { lists } = useUserLists();
  const { data: followPacks = [] } = useFollowPacks();
  const list = useMatchedListId(people);
  return (
    <div className="space-y-1.5">
      {people.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {people.map((pubkey) => <AuthorChip key={pubkey} pubkey={pubkey} onRemove={() => onChange(people.filter((p) => p !== pubkey))} />)}
        </div>
      )}
      <AuthorFilterDropdown onCommit={(pubkey) => onChange(people.includes(pubkey) ? people : [...people, pubkey])} />
      <ListPackPicker lists={lists} followPacks={followPacks} value={list} onSelectPubkeys={onChange} />
    </div>
  );
}

/** Adds or edits a custom tab of a Nostr profile (kind 16769). */
export function ProfileTabEditModal({ open, onOpenChange, tab, taken, ownerPubkey, onSave, isPending }: ProfileTabEditModalProps) {
  const intl = useIntl();
  const kindOptions = useMemo(() => buildKindOptions(intl), [intl]);
  return (
    <ProfileTabFormDialog
      key={`${open}:${tab?.label ?? ''}`}
      open={open}
      onOpenChange={onOpenChange}
      isNew={!tab}
      initial={formOf(tab, ownerPubkey)}
      kindOptions={kindOptions}
      taken={taken}
      people={(people, onChange) => <PeoplePicker people={people} onChange={onChange} />}
      onSave={(form) => onSave(tabOf(form, ownerPubkey))}
      isPending={isPending}
    />
  );
}
