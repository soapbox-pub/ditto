// Makes or edits a tab of one's own Ankh profile. Loaded only when it's opened.

import {
  COMMENT_KIND, POST_KIND, REPOST_KIND,
} from '@ankh-protocol/ankh/kinds';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useIntl } from 'react-intl';

import { ProfileTabFormDialog, type ProfileTabForm } from '@/components/ProfileTabFormDialog';
import type { KindOption } from '@/components/SavedFeedFiltersEditor';
import { Input } from '@/components/ui/input';
import { useDebounce } from '@/hooks/useDebounce';
import type { TabMediaCategory } from '@/lib/tabMediaFilter';

import { useAnkhPeopleSearch } from '../hooks/useAnkhPeopleSearch';
import { APP_KIND, ARTICLE_KIND, HIGHLIGHT_KIND, POLL_KIND } from '../kinds/definitions';
import type { UsedName } from '../kinds/registry';
import { loadKindTexts } from '../kinds/text';
import type { ProfileTabBody } from '../lib/bodies';
import { MAX_TITLE, parseWords, wordsOf } from '../lib/profileTabs';
import { shortIdentity } from '../lib/paths';
import { AnkhAvatar, useAnkhName } from './AnkhPerson';
import { KIND_ICONS } from './kinds/kindIcons';

/** The kinds to choose from: those that make sense in a feed. */
const CHOICES: [UsedName, string][] = [
  ['post', POST_KIND], ['article', ARTICLE_KIND], ['comment', COMMENT_KIND], ['repost', REPOST_KIND], ['poll', POLL_KIND], ['highlight', HIGHLIGHT_KIND],
  ['app', APP_KIND],
];

/** The most people that a tab can name, by its kind's definition. */
const MOST_PEOPLE = 64;

type Media = NonNullable<ProfileTabBody['media']>[number];
const MEDIA: [TabMediaCategory, Media][] = [['images', 'image'], ['videos', 'video'], ['none', 'none']];

const formOf = (tab: ProfileTabBody | undefined): ProfileTabForm => ({
  label: tab?.title ?? '',
  kinds: tab?.kinds ?? [],
  media: new Set(MEDIA.filter(([, name]) => tab?.media?.includes(name)).map(([category]) => category)),
  query: tab ? wordsOf(tab) : '',
  scope: tab?.people ? 'people' : tab?.from === 'follows' ? 'contacts' : tab?.from === 'everyone' ? 'global' : 'me',
  people: tab?.people ?? [],
});

/** `before` may ask for media that the dialog doesn't have, which stay. */
function tabOf({ label, kinds, media, query, scope, people }: ProfileTabForm, before: ProfileTabBody | undefined): ProfileTabBody {
  const others = media.has('none') ? [] : (before?.media ?? []).filter((m) => !MEDIA.some(([, name]) => name === m));
  const chosen = [...MEDIA.filter(([category]) => media.has(category)).map(([, name]) => name), ...others];
  return {
    title: label,
    ...(scope === 'people' ? { people } : { from: ({ me: 'author', contacts: 'follows', global: 'everyone' } as const)[scope] }),
    ...(kinds.length > 0 ? { kinds } : {}),
    ...(chosen.length > 0 ? { media: chosen } : {}),
    ...parseWords(query),
  };
}

function PersonChip({ identity, onRemove }: { identity: string; onRemove: () => void }) {
  const intl = useIntl();
  return (
    <span className="inline-flex items-center gap-1.5 pl-1.5 pr-1 py-0.5 rounded-full bg-secondary border border-border text-xs max-w-[160px]">
      <AnkhAvatar identity={identity} className="size-4 text-[8px]" />
      <bdi className="truncate">{useAnkhName(identity)}</bdi>
      <button type="button" onClick={onRemove} className="shrink-0 text-muted-foreground hover:text-foreground transition-colors" aria-label={intl.formatMessage({ id: 'feedFilters.remove', defaultMessage: 'Remove' })}>
        <X className="size-3" />
      </button>
    </span>
  );
}

function Found({ identity, onPick }: { identity: string; onPick: () => void }) {
  return (
    <button type="button" onClick={onPick} className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:bg-secondary/60">
      <AnkhAvatar identity={identity} className="size-8" />
      <span className="min-w-0">
        <bdi className="block truncate text-sm font-semibold">{useAnkhName(identity)}</bdi>
        <span className="block truncate text-xs text-muted-foreground">{shortIdentity(identity)}</span>
      </span>
    </button>
  );
}

function PeoplePicker({ people, onChange }: { people: string[]; onChange: (people: string[]) => void }) {
  const intl = useIntl();
  const [text, setText] = useState('');
  const { data: found = [] } = useAnkhPeopleSearch(useDebounce(text, 250), 5);
  const others = text.trim() ? found.filter((p) => !people.includes(p)) : [];
  return (
    <div className="space-y-1.5">
      {people.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {people.map((p) => <PersonChip key={p} identity={p} onRemove={() => onChange(people.filter((other) => other !== p))} />)}
        </div>
      )}
      <div className="relative">
        <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground pointer-events-none" />
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={people.length >= MOST_PEOPLE}
          placeholder={intl.formatMessage({ id: 'profileSearch.placeholder', defaultMessage: 'Search people...' })}
          autoComplete="off"
          className="rounded-full bg-secondary/50 border border-border focus-visible:ring-1 focus-visible:ring-offset-0 text-base md:text-sm h-9 pl-10"
        />
      </div>
      {others.length > 0 && (
        <div className="inset-well overflow-hidden py-1">
          {others.map((p) => <Found key={p} identity={p} onPick={() => { onChange([...people, p]); setText(''); }} />)}
        </div>
      )}
    </div>
  );
}

interface AnkhTabDialogProps {
  tab: ProfileTabBody | undefined;
  taken: string[];
  onSave: (tab: ProfileTabBody) => void;
  onClose: () => void;
}

export default function AnkhTabDialog({ tab, taken, onSave, onClose }: AnkhTabDialogProps) {
  const intl = useIntl();
  const { data: texts } = useQuery({ queryKey: ['ankh', 'kind-texts', intl.locale], queryFn: () => loadKindTexts(intl.locale), staleTime: Infinity });
  const kindOptions = useMemo((): KindOption[] => CHOICES.map(([name, kind]) => ({
    value: kind,
    label: texts?.kinds[name].title ?? '',
    description: texts?.kinds[name].is ?? '',
    parentId: name,
    icon: KIND_ICONS[name],
  })), [texts]);
  return (
    <ProfileTabFormDialog
      open
      onOpenChange={onClose}
      isNew={!tab}
      initial={formOf(tab)}
      kindOptions={kindOptions}
      allowCustomKinds={false}
      taken={taken}
      maxTitle={MAX_TITLE}
      people={(people, onChange) => <PeoplePicker people={people} onChange={onChange} />}
      onSave={async (form) => onSave(tabOf(form, tab))}
    />
  );
}
