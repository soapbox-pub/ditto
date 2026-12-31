/**
 * UserListsPage
 *
 * Settings sub-page for managing NIP-51 Follow Sets (kind 30000).
 */
import { profileName } from '@/lib/getDisplayName';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import * as nip19 from '@/lib/nip19';
import {
  Info, Plus, Trash2, Scroll, Users, Pencil,
  Check, X, Pin, Loader2,
} from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';
import { cn } from '@/lib/utils';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

import {
  Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { IntroImage } from '@/components/IntroImage';
import { PageHeader } from '@/components/PageHeader';
import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useUserLists } from '@/hooks/useUserLists';
import { usePinnedList } from '@/hooks/usePinnedList';
import { useSavedFeeds } from '@/hooks/useSavedFeeds';
import { useAuthor } from '@/hooks/useAuthor';
import { toast } from '@/hooks/useToast';
import type { UserList } from '@/hooks/useUserLists';


// ─── Mini Avatar ──────────────────────────────────────────────────────────────

function MiniAvatar({ pubkey }: { pubkey: string }) {
  const intl = useIntl();
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) ?? intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  return (
    <Avatar shape={avatarShape} className="size-7 border-2 border-background shrink-0">
      <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
      <AvatarFallback className="bg-primary/20 text-primary text-[10px]">
        <AvatarInitial name={displayName} id={pubkey} />
      </AvatarFallback>
    </Avatar>
  );
}

// ─── List Row ─────────────────────────────────────────────────────────────────

function ListRow({ list, onDelete }: { list: UserList; onDelete: (list: UserList) => void }) {
  const navigate = useNavigate();
  const { user } = useCurrentUser();
  const [editing, setEditing] = useState(false);
  const [renameValue, setRenameValue] = useState(list.title);
  const { renameList } = useUserLists();
  const intl = useIntl();
  const { isPinned, isPending: pinPending, togglePin } = usePinnedList(30000, user?.pubkey ?? '', list.id, list.title);

  const handleRename = () => {
    if (!renameValue.trim() || renameValue.trim() === list.title) {
      setEditing(false);
      setRenameValue(list.title);
      return;
    }
    renameList.mutate(
      { listId: list.id, title: renameValue },
      {
        onSuccess: () => { toast({ title: intl.formatMessage({ id: 'userLists.renamed', defaultMessage: 'List renamed' }) }); setEditing(false); },
        onError: () => { toast({ title: intl.formatMessage({ id: 'userLists.renameFailed', defaultMessage: 'Failed to rename' }), variant: 'destructive' }); setEditing(false); },
      },
    );
  };

  const previewPubkeys = list.pubkeys.slice(0, 4);

  return (
    <>
      <div
        className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/40 transition-colors cursor-pointer group"
        onClick={() => {
          if (editing || !user) return;
          const addr = nip19.naddrEncode({ kind: 30000, pubkey: user.pubkey, identifier: list.id });
          navigate(`/${addr}`);
        }}
      >
        {/* Avatar stack */}
        <div className="flex -space-x-1.5 shrink-0 w-16 overflow-hidden">
          {previewPubkeys.length > 0 ? previewPubkeys.map((pk) => (
            <MiniAvatar key={pk} pubkey={pk} />
          )) : (
            <div className="size-7 rounded-full bg-muted border-2 border-background flex items-center justify-center">
              <Users className="size-3 text-muted-foreground" />
            </div>
          )}
        </div>

        {/* Label / rename input */}
        <div className="flex-1 min-w-0" onClick={(e) => editing && e.stopPropagation()}>
          {editing ? (
            <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
              <Input
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRename();
                  if (e.key === 'Escape') { setEditing(false); setRenameValue(list.title); }
                }}
                className="h-7 text-base md:text-sm focus-visible:ring-0 focus-visible:ring-offset-0"
                autoFocus
              />
              <Button size="icon" variant="ghost" className="size-7 shrink-0" onClick={handleRename}>
                <Check className="size-3.5" />
              </Button>
              <Button size="icon" variant="ghost" className="size-7 shrink-0" onClick={() => { setEditing(false); setRenameValue(list.title); }}>
                <X className="size-3.5" />
              </Button>
            </div>
          ) : (
            <div>
              <span className="text-sm font-medium truncate block">{list.title}</span>
              <span className="text-xs text-muted-foreground">
                <FormattedMessage
                  id="userLists.peopleCount"
                  defaultMessage="{count, plural, one {# person} other {# people}}"
                  values={{ count: list.pubkeys.length }}
                />
              </span>
            </div>
          )}
        </div>

        {/* Pin — always visible once pinned, so the row shows it's on the home feed */}
        {!editing && user && (
          <Button
            size="icon"
            variant="ghost"
            className={cn(
              'size-7 shrink-0 transition-opacity focus-visible:opacity-100',
              isPinned
                ? 'text-primary can-hover:text-primary'
                : 'text-muted-foreground can-hover:text-foreground opacity-0 group-hover:opacity-100',
            )}
            onClick={(e) => { e.stopPropagation(); togglePin(); }}
            disabled={pinPending}
            aria-pressed={isPinned}
            title={isPinned
              ? intl.formatMessage({ id: 'peopleList.unpinTitle', defaultMessage: 'Remove this list from your home feed tabs' })
              : intl.formatMessage({ id: 'peopleList.pinTitle', defaultMessage: 'Add this list as a tab on your home feed' })}
          >
            {pinPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : isPinned ? (
              <Pin className="size-3.5 fill-current" />
            ) : (
              <Pin className="size-3.5" />
            )}
          </Button>
        )}

        {/* Action buttons — visible on hover */}
        {!editing && (
          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" onClick={(e) => e.stopPropagation()}>
            <Button
              size="icon"
              variant="ghost"
              className="size-7 text-muted-foreground can-hover:text-foreground"
              onClick={() => { setEditing(true); setRenameValue(list.title); }}
              title={intl.formatMessage({ id: 'userLists.rename', defaultMessage: 'Rename' })}
            >
              <Pencil className="size-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="size-7 text-muted-foreground can-hover:text-destructive"
              onClick={() => onDelete(list)}
              title={intl.formatMessage({ id: 'userLists.delete', defaultMessage: 'Delete' })}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        )}
      </div>

    </>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export function UserListsPage() {
  const intl = useIntl();
  const { config } = useAppContext();
  const { user } = useCurrentUser();
  const { lists, isLoading, createList, deleteList } = useUserLists();
  const { savedFeeds, removeSavedFeed } = useSavedFeeds();

  useSeoMeta({
    title: intl.formatMessage({ id: 'userLists.seoTitle', defaultMessage: 'Lists | Settings | {appName}' }, { appName: config.appName }),
    description: intl.formatMessage({ id: 'userLists.seoDescription', defaultMessage: 'Manage your lists on Nostr.' }),
  });

  const [newListName, setNewListName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<UserList | null>(null);

  if (!user) return <Navigate to="/settings" replace />;

  const handleCreate = () => {
    if (!newListName.trim() || createList.isPending) return;
    createList.mutate(
      { title: newListName.trim() },
      {
        onSuccess: () => {
          toast({ title: intl.formatMessage({ id: 'userLists.created', defaultMessage: 'List "{name}" created' }, { name: newListName.trim() }) });
          setNewListName('');
        },
        onError: () => {
          toast({ title: intl.formatMessage({ id: 'userLists.createFailed', defaultMessage: 'Failed to create list' }), variant: 'destructive' });
        },
      },
    );
  };

  const handleDeleteConfirm = () => {
    if (!deleteTarget) return;
    deleteList.mutate(
      { listId: deleteTarget.id },
      {
        onSuccess: () => {
          toast({ title: intl.formatMessage({ id: 'userLists.deleted', defaultMessage: 'List "{name}" deleted' }, { name: deleteTarget.title }) });
          // Drop its home feed tab too, or it lingers as an empty tab.
          const pointer = `a:30000:${user.pubkey}:${deleteTarget.id}`;
          const pinned = savedFeeds.find((f) => f.vars.some((v) => v.pointer === pointer));
          if (pinned) void removeSavedFeed(pinned.id).catch(() => {});
          setDeleteTarget(null);
        },
        onError: () => {
          toast({ title: intl.formatMessage({ id: 'userLists.deleteFailed', defaultMessage: 'Failed to delete list' }), variant: 'destructive' });
          setDeleteTarget(null);
        },
      },
    );
  };

  return (
    <main>
      {/* Header */}
      <PageHeader title={intl.formatMessage({ id: 'userLists.title', defaultMessage: 'Lists' })} icon={<Scroll className="size-5" />}>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8 rounded-full text-muted-foreground can-hover:text-foreground">
              <Info className="size-4" />
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-xs p-6">
            <div className="flex flex-col items-center text-center gap-4">
              <div className="text-primary [&>svg]:size-10">
                <Scroll className="size-10" />
              </div>
              <DialogTitle className="text-lg">
                <FormattedMessage id="userLists.title" defaultMessage="Lists" />
              </DialogTitle>
              <DialogDescription className="text-sm leading-relaxed">
                <FormattedMessage
                  id="userLists.info"
                  defaultMessage="Organize people into lists. Lists are stored on Nostr so they follow you across clients."
                />
              </DialogDescription>
            </div>
          </DialogContent>
        </Dialog>
      </PageHeader>

      <div className="p-4">
        {/* Intro block */}
        <div className="flex items-center gap-4 px-3 pt-2 pb-4">
          <IntroImage src="/lists-intro.png" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">
              <FormattedMessage id="userLists.title" defaultMessage="Lists" />
            </h2>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
              <FormattedMessage
                id="userLists.intro"
                defaultMessage="Group people into named lists. Use any list as the source for a custom feed, or filter searches by list members."
              />
            </p>
          </div>
        </div>

        {/* Create new list */}
        <div className="flex gap-2 mb-4">
          <Input
            placeholder={intl.formatMessage({ id: 'userLists.newPlaceholder', defaultMessage: 'New list name…' })}
            value={newListName}
            onChange={(e) => setNewListName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleCreate(); }}
            disabled={createList.isPending}
          />
          <Button
            onClick={handleCreate}
            disabled={!newListName.trim() || createList.isPending}
            className="shrink-0 gap-1.5"
          >
            <Plus className="size-4" />
            <FormattedMessage id="userLists.create" defaultMessage="Create" />
          </Button>
        </div>

        {/* Your Lists */}
        <div>
          <div className="relative px-3 py-3.5">
            <h2 className="text-base font-semibold">
              <FormattedMessage id="userLists.yourLists" defaultMessage="Your Lists" />
              {!isLoading && lists.length > 0 && (
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  {lists.length}
                </span>
              )}
            </h2>
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
          </div>
          <div className="pt-2 pb-2">
            {isLoading ? (
              <div className="space-y-1 px-1">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="flex -space-x-1.5 w-10">
                      <Skeleton className="size-7 rounded-full" />
                      <Skeleton className="size-7 rounded-full" />
                    </div>
                    <div className="flex-1 space-y-1">
                      <Skeleton className="h-3.5 w-28" />
                      <Skeleton className="h-3 w-16" />
                    </div>
                  </div>
                ))}
              </div>
            ) : lists.length === 0 ? (
              <p className="px-3 py-4 text-sm text-muted-foreground">
                <FormattedMessage
                  id="userLists.empty"
                  defaultMessage="No lists yet. Create one above, or add users from the … menu on notes and profiles."
                />
              </p>
            ) : (
              <div className="space-y-0.5 px-1">
                {lists.map((list) => (
                  <ListRow key={list.id} list={list} onDelete={setDeleteTarget} />
                ))}
              </div>
            )}
          </div>
        </div>

        <p className="text-xs text-muted-foreground px-3 pt-4 leading-relaxed">
          <FormattedMessage id="userLists.footer" defaultMessage="Lists are stored on Nostr (NIP-51) and sync across clients." />
        </p>
      </div>

      {/* Delete confirm dialog */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage id="userLists.deleteTitle" defaultMessage="Delete list?" />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage
                id="userLists.deleteDescription"
                defaultMessage='This will delete "{name}" and its {count, plural, one {# member} other {# members}}. This action cannot be undone.'
                values={{ name: deleteTarget?.title, count: deleteTarget?.pubkeys.length ?? 0 }}
              />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <FormattedMessage id="common.cancel" defaultMessage="Cancel" />
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              <FormattedMessage id="userLists.delete" defaultMessage="Delete" />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
