// The tabs of a profile, which its owner can reorder, remove and add to right
// in the bar. Nostr and Ankh each say what a tab of their own is made of (`T`).

import { useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Check, GripVertical, Loader2, MoreHorizontal, Pencil, Plus } from 'lucide-react';

import { SubHeaderBar } from '@/components/SubHeaderBar';
import { useActiveTabIndicator } from '@/components/SubHeaderBarContext';
import { TabButton } from '@/components/TabButton';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import type { TabRef } from '@/hooks/useProfileTab';
import {
  arrayMove, closestCenter, CSS as DndCSS, DndContext, horizontalListSortingStrategy, KeyboardSensor, PointerSensor, SortableContext,
  sortableKeyboardCoordinates, useSensor, useSensors, useSortable, type DragEndEvent,
} from '@/lib/sortable';
import { cn } from '@/lib/utils';

export interface ProfileTabItem<T> extends TabRef {
  /** What people read, in their language. */
  label: string;
  /** What's in it, if its owner made it. Without, it's one of the usual ones. */
  tab?: T;
}

const BUTTON = 'px-2.5 py-3.5 text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors';

function SortableTabChip<T>({ tab, active, onSelect, onRemove, onEdit }: {
  tab: ProfileTabItem<T>;
  active: boolean;
  onSelect: () => void;
  onRemove: () => void;
  onEdit?: () => void;
}) {
  const intl = useIntl();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: tab.id });
  const chipRef = useRef<HTMLDivElement>(null);
  useActiveTabIndicator(active, chipRef);

  return (
    <div
      ref={(node) => {
        setNodeRef(node);
        (chipRef as MutableRefObject<HTMLDivElement | null>).current = node;
      }}
      style={{ transform: transform ? DndCSS.Transform.toString({ ...transform, x: Math.round(transform.x), y: Math.round(transform.y) }) : undefined, transition }}
      className={cn(
        'shrink-0 relative flex items-stretch group/chip px-1 text-sm font-medium select-none whitespace-nowrap',
        active ? 'text-foreground' : 'text-muted-foreground',
        isDragging && 'opacity-60 z-50',
      )}
      {...attributes}
    >
      {/* Grip handle */}
      <span
        {...listeners}
        className="shrink-0 flex items-center cursor-grab active:cursor-grabbing touch-none pr-1"
        aria-label={intl.formatMessage({ id: 'profile.tabs.dragToReorder', defaultMessage: 'Drag to reorder' })}
      >
        <GripVertical className="size-4 text-muted-foreground/40" />
      </span>

      {/* Tab label — tap navigates */}
      <button
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); onSelect(); }}
        className="py-3.5 pr-1"
      >
        {tab.label}
      </button>

      {/* Edit — only for the active tab, if it's the owner's own */}
      {active && onEdit && (
        <button
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onEdit(); }}
          className="shrink-0 flex items-center justify-center py-3.5 px-1.5 text-muted-foreground/50 hover:text-primary transition-colors"
          aria-label={intl.formatMessage({ id: 'profile.tabs.edit', defaultMessage: 'Edit {tab}' }, { tab: tab.label })}
        >
          <Pencil className="size-3.5" />
        </button>
      )}

      {/* × — only for the active tab */}
      {active && (
        <button
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          className="shrink-0 flex items-center justify-center text-xl leading-none font-bold py-3.5 pl-1 pr-1 text-muted-foreground/50 hover:text-destructive transition-colors"
          aria-label={intl.formatMessage({ id: 'profile.tabs.remove', defaultMessage: 'Remove {tab}' }, { tab: tab.label })}
        >
          ×
        </button>
      )}
    </div>
  );
}

export interface TabEditorProps<T> {
  /** The tab to edit, or nothing for a new one. */
  tab: T | undefined;
  /** The titles that the profile's other tabs have. */
  taken: string[];
  onSave: (item: ProfileTabItem<T>) => void;
  onClose: () => void;
}

interface ProfileTabBarProps<T> {
  /** Nothing while they're loading. */
  tabs: ProfileTabItem<T>[] | undefined;
  /** The usual ones, which can be put back once they're removed. */
  core: ProfileTabItem<T>[];
  active: string;
  onSelect: (tab: ProfileTabItem<T>) => void;
  /** Whether it's the reader's own profile. */
  isOwn: boolean;
  /** Whether the owner chose the tabs, so that visitors may miss some. */
  isCustom: boolean;
  /** The most tabs that there can be. */
  most?: number;
  /** Publishes them, and says whether that worked, having told the user if it didn't. */
  onSave: (tabs: ProfileTabItem<T>[]) => Promise<boolean>;
  /** The dialog that a tab is made in. */
  editor: (props: TabEditorProps<T>) => ReactNode;
  className?: string;
}

export function ProfileTabBar<T>({ tabs, core, active, onSelect, isOwn, isCustom, most = Infinity, onSave, editor, className }: ProfileTabBarProps<T>) {
  const intl = useIntl();
  /** The tabs as they'll be, while they're being changed. */
  const [draft, setDraft] = useState<ProfileTabItem<T>[]>();
  /** What the dialog is open for: a tab, or `null` for a new one. */
  const [editing, setEditing] = useState<ProfileTabItem<T> | null>();
  const [isSaving, setSaving] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    const ok = await onSave(draft);
    setSaving(false);
    if (!ok) return;
    setDraft(undefined);
    if (draft.length > 0 && !draft.some((t) => t.id === active)) onSelect(draft[0]);
  };

  const handleDragEnd = ({ active: dragged, over }: DragEndEvent) => {
    if (!over || dragged.id === over.id) return;
    setDraft((now) => now && arrayMove(now, now.findIndex((t) => t.id === dragged.id), now.findIndex((t) => t.id === over.id)));
  };

  const missing = isCustom && tabs ? core.filter((c) => !tabs.some((t) => t.id === c.id)) : [];
  const isFull = !!draft && draft.length >= most;

  return (
    <>
      <SubHeaderBar pinned soft className={className}>
        {!tabs && (
          <div className="flex gap-1 px-2 py-2">
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-8 w-16 rounded" />)}
          </div>
        )}
        {!draft && tabs?.map((tab) => (
          <TabButton key={tab.id} label={tab.label} active={active === tab.id} onClick={() => onSelect(tab)} className="grow shrink-0 px-4" />
        ))}

        {draft && (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={draft.map((t) => t.id)} strategy={horizontalListSortingStrategy}>
              {draft.length === 0 && (
                <span className="px-4 text-sm text-muted-foreground italic">
                  <FormattedMessage id="profile.tabs.empty" defaultMessage="No custom tabs. Use + to add one" />
                </span>
              )}
              {draft.map((tab) => (
                <SortableTabChip
                  key={tab.id}
                  tab={tab}
                  active={active === tab.id}
                  onSelect={() => onSelect(tab)}
                  onRemove={() => setDraft(draft.filter((t) => t.id !== tab.id))}
                  onEdit={tab.tab ? () => setEditing(tab) : undefined}
                />
              ))}
            </SortableContext>
          </DndContext>
        )}

        {/* Visitors still get to the usual tabs that the owner left out */}
        {!isOwn && missing.length > 0 && (
          <div className="flex items-center shrink-0 ml-auto">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className={BUTTON} aria-label={intl.formatMessage({ id: 'profile.tabs.more', defaultMessage: 'More tabs' })}>
                  <MoreHorizontal className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {missing.map((tab) => <DropdownMenuItem key={tab.id} onClick={() => onSelect(tab)}>{tab.label}</DropdownMenuItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}

        {isOwn && tabs && (
          <div className="flex items-center shrink-0 ml-auto">
            {draft && (
              // modal={false} is required: the "Add custom tab" item opens a Radix
              // Dialog. A modal DropdownMenu locks `document.body` with
              // `pointer-events: none`; opening the Dialog mid-close makes it capture
              // that value as the body's "previous" state and restore it on close,
              // freezing all pointer interaction (most reproducible on touch).
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button className={BUTTON} aria-label={intl.formatMessage({ id: 'profile.tabs.add', defaultMessage: 'Add tab' })}>
                    <Plus className="size-4" strokeWidth={4} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  {core.map((tab) => {
                    const present = draft.some((t) => t.id === tab.id);
                    return (
                      <DropdownMenuItem
                        key={tab.id}
                        disabled={present || isFull}
                        className={present ? 'text-muted-foreground' : undefined}
                        onClick={() => setDraft([...draft, tab])}
                      >
                        {present
                          ? <Check className="size-3.5 mr-2 opacity-60" strokeWidth={4} />
                          : <Plus className="size-3.5 mr-2" strokeWidth={4} />}
                        {tab.label}
                      </DropdownMenuItem>
                    );
                  })}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={isFull} onClick={() => setEditing(null)}>
                    <Plus className="size-3.5 mr-2" strokeWidth={4} />
                    <FormattedMessage id="profile.tabs.addCustom" defaultMessage="Add custom tab" />
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Pencil → starts changing them / Check → saves */}
            <button
              onClick={() => (draft ? void save() : setDraft(tabs))}
              disabled={isSaving}
              className={cn(BUTTON, 'disabled:opacity-50')}
              aria-label={draft
                ? intl.formatMessage({ id: 'profile.tabs.saveOrder', defaultMessage: 'Save tab order' })
                : intl.formatMessage({ id: 'profile.tabs.editAll', defaultMessage: 'Edit tabs' })}
            >
              {isSaving
                ? <Loader2 className="size-4 animate-spin" />
                : draft
                  ? <Check className="size-4 text-primary" strokeWidth={4} />
                  : <Pencil className="size-3.5" />}
            </button>
          </div>
        )}
      </SubHeaderBar>

      {draft && editing !== undefined && editor({
        tab: editing?.tab,
        taken: [...core, ...draft].filter((t) => t.id !== editing?.id).map((t) => t.title),
        onSave: (item) => {
          setDraft(editing ? draft.map((t) => (t.id === editing.id ? item : t)) : [...draft, item]);
          // Its title may be another now, and so its id.
          if (editing && editing.id === active) onSelect(item);
        },
        onClose: () => setEditing(undefined),
      })}
    </>
  );
}
