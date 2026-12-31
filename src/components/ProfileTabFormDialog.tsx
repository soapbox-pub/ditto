// The dialog that a tab of a profile is made in: its name, and what's in it.
// Nostr and Ankh each turn that into a filter of their own.

import { useCallback, useState, type ReactNode } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { Check, Globe, Loader2, User, Users, UserSearch } from 'lucide-react';

import { MultiKindPicker, ScopeToggle, type KindOption, type ScopeOption } from '@/components/SavedFeedFiltersEditor';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { PortalContainerProvider } from '@/hooks/usePortalContainer';
import { TAB_MEDIA_CATEGORIES, TAB_MEDIA_ICONS, type TabMediaCategory } from '@/lib/tabMediaFilter';
import { cn } from '@/lib/utils';

export type ProfileAuthorScope = 'me' | 'contacts' | 'people' | 'global';

/** What's in a tab, whichever protocol it's of. */
export interface ProfileTabForm {
  label: string;
  /** None for all. */
  kinds: string[];
  media: Set<TabMediaCategory>;
  /** Words to find. */
  query: string;
  scope: ProfileAuthorScope;
  /** Who it's from, if the scope is `people`. */
  people: string[];
}

const scopeMessages = defineMessages({
  me: { id: 'profileTabEdit.scope.me', defaultMessage: 'Me' },
  contacts: { id: 'profileTabEdit.scope.contacts', defaultMessage: 'Contacts' },
  people: { id: 'profileTabEdit.scope.people', defaultMessage: 'People' },
  global: { id: 'profileTabEdit.scope.global', defaultMessage: 'Global' },
});

const PROFILE_SCOPE_ICONS: { value: ProfileAuthorScope; icon: ScopeOption<ProfileAuthorScope>['icon'] }[] = [
  { value: 'me', icon: User },
  { value: 'contacts', icon: Users },
  { value: 'people', icon: UserSearch },
  { value: 'global', icon: Globe },
];

const mediaMessages = defineMessages({
  images: { id: 'profileTabEdit.media.images', defaultMessage: 'Images' },
  videos: { id: 'profileTabEdit.media.videos', defaultMessage: 'Videos' },
  none: { id: 'profileTabEdit.media.none', defaultMessage: 'No media' },
});

interface ProfileTabFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isNew: boolean;
  /** What it starts with. Read once, so a dialog for another tab needs another key. */
  initial: ProfileTabForm;
  kindOptions: KindOption[];
  /** Whether a kind that isn't among the options can be typed as a number. */
  allowCustomKinds?: boolean;
  /** Names that other tabs have, which this one can't. */
  taken?: string[];
  maxTitle?: number;
  /** What the people of the `people` scope are picked with. */
  people: (people: string[], onChange: (people: string[]) => void) => ReactNode;
  onSave: (form: ProfileTabForm) => Promise<void>;
  isPending?: boolean;
}

export function ProfileTabFormDialog({ open, onOpenChange, isNew, initial, kindOptions, allowCustomKinds, taken = [], maxTitle, people, onSave, isPending = false }: ProfileTabFormDialogProps) {
  const intl = useIntl();
  const scopeOptions = PROFILE_SCOPE_ICONS.map(({ value, icon }) => ({ value, icon, label: intl.formatMessage(scopeMessages[value]) }));
  const [label, setLabel] = useState(initial.label);
  const [query, setQuery] = useState(initial.query);
  const [mediaCategories, setMediaCategories] = useState(initial.media);
  const [authorScope, setAuthorScope] = useState(initial.scope);
  const [authors, setAuthors] = useState(initial.people);
  const [selectedKinds, setSelectedKinds] = useState(initial.kinds);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | undefined>(undefined);
  const dialogContentRef = useCallback((node: HTMLElement | null) => {
    setPortalContainer(node ?? undefined);
  }, []);

  const title = label.trim();
  const isTaken = taken.some((t) => t.toLowerCase() === title.toLowerCase());
  const canSave = !!title && !isTaken && !isPending && (authorScope !== 'people' || authors.length > 0);

  // Toggle a media category. Images/Videos combine (inclusive OR); "No media"
  // is the opposite of having media, so it's mutually exclusive with them.
  const toggleMediaCategory = (category: TabMediaCategory) => {
    const next = new Set(mediaCategories);
    if (next.has(category)) {
      next.delete(category);
    } else if (category === 'none') {
      next.clear();
      next.add('none');
    } else {
      next.delete('none');
      next.add(category);
    }
    setMediaCategories(next);
  };

  const handleSave = async () => {
    if (!canSave) return;
    await onSave({ label: title, kinds: selectedKinds, media: mediaCategories, query: query.trim(), scope: authorScope, people: authorScope === 'people' ? authors : [] });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent ref={dialogContentRef} className="max-w-sm max-h-[90dvh] overflow-y-auto">
        <PortalContainerProvider value={portalContainer}>
        <DialogHeader>
          <DialogTitle>
            {isNew
              ? <FormattedMessage id="profileTabEdit.addTitle" defaultMessage="Add profile tab" />
              : <FormattedMessage id="profileTabEdit.editTitle" defaultMessage="Edit tab" />}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5 py-1">
          {/* Tab name */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide"><FormattedMessage id="profileTabEdit.tabName" defaultMessage="Tab name" /></span>
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleSave(); }}
              placeholder={intl.formatMessage({ id: 'profileTabEdit.tabNamePlaceholder', defaultMessage: 'e.g. My Art, Bitcoin posts...' })}
              autoFocus
              className="h-9"
              maxLength={maxTitle}
              aria-invalid={isTaken}
            />
            {isTaken && <p className="text-xs text-destructive"><FormattedMessage id="profileTabEdit.taken" defaultMessage="There's already a tab with that name." /></p>}
          </div>

          <Separator />

          {/* Kind multi-select */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide"><FormattedMessage id="profileTabEdit.contentKinds" defaultMessage="Content Kinds" /></span>
            <MultiKindPicker
              selectedKinds={selectedKinds}
              options={kindOptions}
              onChange={setSelectedKinds}
              allowCustom={allowCustomKinds}
            />
          </div>

          <Separator />

          {/* Media content type — Images/Videos combine; "No media" is exclusive */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide"><FormattedMessage id="sidebar.section.media" defaultMessage="Media" /></span>
            <div className="rounded-lg border border-border-subtle overflow-hidden flex">
              {TAB_MEDIA_CATEGORIES.map((value) => {
                const Icon = TAB_MEDIA_ICONS[value];
                const active = mediaCategories.has(value);
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleMediaCategory(value)}
                    className={cn(
                      'flex-1 flex items-center justify-center gap-1.5 py-2 text-sm font-medium transition-colors',
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-secondary/40 text-muted-foreground hover:bg-secondary hover:text-foreground',
                    )}
                  >
                    <Icon className="size-3.5 shrink-0" />
                    <FormattedMessage {...mediaMessages[value]} />
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {mediaCategories.has('none')
                ? <FormattedMessage id="profileTabEdit.media.noneHint" defaultMessage="Only show posts without media." />
                : mediaCategories.has('images') && mediaCategories.has('videos')
                  ? <FormattedMessage id="profileTabEdit.media.anyHint" defaultMessage="Only show posts with media (images or videos)." />
                  : mediaCategories.has('images')
                    ? <FormattedMessage id="profileTabEdit.media.imagesHint" defaultMessage="Only show posts with images." />
                    : mediaCategories.has('videos')
                      ? <FormattedMessage id="profileTabEdit.media.videosHint" defaultMessage="Only show posts with videos." />
                      : <FormattedMessage id="profileTabEdit.media.allHint" defaultMessage="Show all posts, with or without media." />}
            </p>
          </div>

          <Separator />

          {/* Filter by word */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide"><FormattedMessage id="profileTabEdit.filterByWord" defaultMessage="Filter by Word" /></span>
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={intl.formatMessage({ id: 'profileTabEdit.wordPlaceholder', defaultMessage: 'e.g. photography, travel...' })}
              className="bg-secondary/50 border-border focus-visible:ring-1 h-9 text-base md:text-sm"
            />
          </div>

          <Separator />

          {/* Author scope */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide"><FormattedMessage id="profileTabEdit.authors" defaultMessage="Authors" /></span>
            <ScopeToggle<ProfileAuthorScope> value={authorScope} options={scopeOptions} onChange={setAuthorScope} size="md" />
            {authorScope === 'people' ? people(authors, setAuthors) : (
              <p className="text-xs text-muted-foreground leading-relaxed">
                {authorScope === 'me' && <FormattedMessage id="profileTabEdit.scope.meHint" defaultMessage="Only show your own posts." />}
                {authorScope === 'contacts' && <FormattedMessage id="profileTabEdit.scope.contactsHint" defaultMessage="Show posts from people you follow." />}
                {authorScope === 'global' && <FormattedMessage id="profileTabEdit.scope.globalHint" defaultMessage="Show posts from everyone." />}
              </p>
            )}
          </div>
        </div>

        <DialogFooter className="flex-col gap-2 pt-3 sm:flex-col">
          <Button className="w-full gap-2" onClick={handleSave} disabled={!canSave}>
            {isPending
              ? <Loader2 className="size-4 animate-spin" />
              : <Check className="size-4" />}
            {isNew
              ? <FormattedMessage id="settings.feed.addTab" defaultMessage="Add tab" />
              : <FormattedMessage id="profileTabEdit.saveChanges" defaultMessage="Save changes" />}
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => onOpenChange(false)} disabled={isPending}>
            <FormattedMessage id="common.cancel" defaultMessage="Cancel" />
          </Button>
        </DialogFooter>
        </PortalContainerProvider>
      </DialogContent>
    </Dialog>
  );
}
