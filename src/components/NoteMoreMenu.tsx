import { profileName } from '@/lib/getDisplayName';
import { useMemo, useRef, useState } from 'react';
import { nip19 } from 'nostr-tools';
import { useNavigate } from 'react-router-dom';
import { FormattedMessage, useIntl } from 'react-intl';

import {
  Bookmark,
  ChevronDown,
  Link,
  Share2,
  Wrench,
  AtSign,
  Bell,
  BellOff,
  VolumeX,
  Flag,
  Pin,
  FileJson,
  FilePenLine,
  Trash2,
  StickyNote,
  ListPlus,
  PanelLeft,
  RotateCcw,
  EyeOff,
  Bug,
} from 'lucide-react';
import { AdaptiveDialog, AdaptiveDialogContent, AdaptiveDialogTitle } from '@/components/AdaptiveDialog';
import { usePresence } from '@/hooks/usePresence';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { EmbeddedPost } from '@/components/EmbeddedPost';
import { EventRecoveryDialog } from '@/components/EventRecoveryDialog';
import { MountOnOpen } from '@/components/MountOnOpen';
import { ReplyComposeModal } from '@/components/ReplyComposeModal';
import { ReportDialog } from '@/components/ReportDialog';
import { AddToListDialog } from '@/components/AddToListDialog';
import { BugReportDialog } from '@/components/BugReportDialog';
import { EventJsonDialog } from '@/components/EventJsonDialog';
import { OcarinaSongDialog } from '@/components/OcarinaSongDialog';
import { OcarinaIcon } from '@/components/icons/OcarinaIcon';
import { RawEventEditDialog } from '@/components/RawEventEditDialog';
import { useBookmarks } from '@/hooks/useBookmarks';
import { usePinnedNotes } from '@/hooks/usePinnedNotes';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useAuthor } from '@/hooks/useAuthor';
import { useMuteList } from '@/hooks/useMuteList';
import { useDeleteEvent } from '@/hooks/useDeleteEvent';
import { useAppContext } from '@/hooks/useAppContext';
import { getEffectiveBlossomServers } from '@/lib/appBlossom';
import { blobHashFromUrl, blobsInEvent, deleteBlobs } from '@/lib/blossomDelete';
import { useFeedSettings } from '@/hooks/useFeedSettings';
import { useEncryptedSettings } from '@/hooks/useEncryptedSettings';
import { useShareOrigin } from '@/hooks/useShareOrigin';
import { getFeedKindInfo } from '@/lib/extraKinds';
import { encodeEventAddress } from '@/lib/encodeEvent';
import { isReplaceableLikeKind } from '@/lib/eventKinds';
import { getNsiteSubdomain, isNsiteKind } from '@/lib/nsiteSubdomain';
import { toast } from '@/hooks/useToast';
import { impactLight } from '@/lib/haptics';
import { primeOcarina } from '@/lib/ocarinaAudio';
import { OCARINA_SONG_KIND } from '@/lib/ocarinaSong';
import { canShare, shareOrCopy } from '@/lib/share';
import { cn } from '@/lib/utils';
import type { NostrEvent } from '@nostrify/nostrify';

/** The sheet's close (vaul's 0.5s), which outlasts the dialog's. */
const MENU_EXIT_MS = 500;

interface NoteMoreMenuProps {
  event: NostrEvent;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface MenuItemProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  destructive?: boolean;
}

function MenuItem({ icon, label, onClick, destructive }: MenuItemProps) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        'flex items-center gap-4 w-full px-5 py-3 text-[15px] transition-colors hover:bg-secondary/60',
        destructive ? 'text-destructive' : 'text-muted-foreground',
      )}
    >
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0 truncate">{label}</span>
    </button>
  );
}

interface QuickActionProps {
  icon: React.ReactNode;
  label: string;
  /** Spoken instead of `label` when the visible label names a state, not the action. */
  ariaLabel?: string;
  /** Filled with the primary colour while the action is on (e.g. bookmarked). */
  active?: boolean;
  onClick: () => void;
}

/** A round icon button with its label underneath, for the menu's top row. */
function QuickAction({ icon, label, ariaLabel, active, onClick }: QuickActionProps) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={active}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        'group flex w-20 flex-col items-center gap-1.5 text-xs focus-visible:outline-none',
        active ? 'text-primary' : 'text-muted-foreground',
      )}
    >
      <span
        className={cn(
          'flex size-12 items-center justify-center rounded-full transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring',
          active
            ? 'bg-primary text-primary-foreground group-hover:bg-primary/90'
            : 'bg-secondary group-hover:bg-secondary/70',
        )}
      >
        {icon}
      </span>
      <span className="max-w-full truncate">{label}</span>
    </button>
  );
}

/**
 * Splits the menu's groups. With a label, the label breaks the line
 * ("— YOUR FEED ———") and names the group below; without one it's a plain
 * line inset from the menu's edges.
 */
function MenuDivider({ label, uppercase }: { label?: string; uppercase?: boolean }) {
  if (!label) return <div role="separator" className="mx-5 h-px bg-border-subtle" />;
  return (
    <div role="separator" aria-label={label} className="flex items-center gap-2.5 px-5 pt-3 pb-1">
      <span className="h-px w-3 shrink-0 bg-border-subtle" />
      <span
        className={cn(
          'min-w-0 truncate text-xs font-semibold text-muted-foreground',
          uppercase && 'uppercase tracking-wide',
        )}
      >
        {label}
      </span>
      <span className="h-px flex-1 bg-border-subtle" />
    </div>
  );
}

/** Encode the NIP-19 identifier for an event — naddr for replaceable/addressable, nevent otherwise. */
function encodeEventNip19(event: NostrEvent): string {
  return encodeEventAddress(event);
}

/**
 * Mounted on first open: every feed card owns one, and the menu runs the
 * bookmark, pin, mute, settings and author hooks and mounts six dialogs.
 * Stays mounted after closing, so the dialogs it opens and the toasts of the
 * mutations it started outlive the menu itself.
 */
export function NoteMoreMenu(props: NoteMoreMenuProps) {
  return (
    <MountOnOpen open={props.open}>
      <NoteMoreMenuImpl {...props} />
    </MountOnOpen>
  );
}

function NoteMoreMenuImpl({ event, open, onOpenChange }: NoteMoreMenuProps) {
  // These states live here (not in NoteMoreMenuContent) so they persist after the menu closes
  const [reportOpen, setReportOpen] = useState(false);
  const [mentionComposeOpen, setMentionComposeOpen] = useState(false);
  const [addToListOpen, setAddToListOpen] = useState(false);
  const [eventJsonOpen, setEventJsonOpen] = useState(false);
  const [editJsonOpen, setEditJsonOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [hideConfirmOpen, setHideConfirmOpen] = useState(false);
  const [bugReportOpen, setBugReportOpen] = useState(false);
  const [ocarinaOpen, setOcarinaOpen] = useState(false);

  const intl = useIntl();
  const { user } = useCurrentUser();
  const { config } = useAppContext();
  const { mutate: deleteEvent, isPending: isDeleting } = useDeleteEvent();
  const { feedSettings, updateFeedSettings } = useFeedSettings();
  const { updateSettings } = useEncryptedSettings();

  // Feed-visibility only applies to non-kind-1 events whose kind maps to a feed
  // toggle. Kind 1 posts are the baseline feed content and aren't hideable from
  // here; kinds with no feed toggle (overlays, sidebar-only) get no item.
  const feedKind = event.kind === 1 ? undefined : getFeedKindInfo(event.kind);
  const feedKindLabel = feedKind ? intl.formatMessage(feedKind.label) : undefined;

  // Bookmark / pin / mute mutations live in the PARENT — which stays mounted
  // while the menu Content unmounts on close. In TanStack Query v5, callbacks
  // passed to mutate() at the call site are dropped when the calling component
  // unmounts, so if these lived in the (unmounting) Content the success/error
  // toasts would silently never fire. See NoteMoreMenuContent unmount at
  // `{menuMounted && (...)}` below.
  const { isBookmarked, toggleBookmark } = useBookmarks();
  const { isPinned, togglePin } = usePinnedNotes(user?.pubkey);
  const { addMute, removeMute, isMuted } = useMuteList();

  const bookmarked = isBookmarked(event.id);

  // A dialog opened from the menu hands back to the menu when it's dismissed,
  // so backing out of one lands where you started. One that finished its job
  // (report sent, post deleted, mention posted…) calls `markDone` first, and
  // closes for good. The delete and hide confirmations close by setting their
  // state directly on success, which skips `backToMenu` the same way.
  const doneRef = useRef(false);
  const markDone = () => { doneRef.current = true; };
  const openFromMenu = (setDialogOpen: (open: boolean) => void) => {
    onOpenChange(false);
    doneRef.current = false;
    setTimeout(() => setDialogOpen(true), 150);
  };
  const backToMenu = (setDialogOpen: (open: boolean) => void) => (next: boolean) => {
    setDialogOpen(next);
    if (next) return;
    // Wait out the dialog's close (and any onSuccess that runs after it).
    setTimeout(() => {
      if (doneRef.current) {
        doneRef.current = false;
        return;
      }
      onOpenChange(true);
    }, 200);
  };

  // Mounted only while open (a feed holds hundreds of these), and for the
  // length of the close after, so the sheet or dialog animates away.
  const { mounted: menuMounted } = usePresence(open, MENU_EXIT_MS);
  const pinned = isPinned(event.id);
  const userMuted = isMuted('pubkey', event.pubkey);
  // Conversation = the thread root: a NIP-22 comment names it with the
  // uppercase `E` tag, a NIP-10 reply with an `e` tag marked "root". Falls
  // back to this event's own id when it is itself a root. Muting stores an
  // 'e' thread entry.
  const rootTag = event.tags.find(([name]) => name === 'E')
    ?? event.tags.find(([name, , , marker]) => name === 'e' && marker === 'root');
  const threadId = rootTag?.[1] ?? event.id;
  const conversationMuted = isMuted('thread', threadId);
  const author = useAuthor(event.pubkey);
  const displayName = profileName(author.data?.metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });

  const nip19Id = encodeEventNip19(event);
  const mentionContent = `nostr:${nip19.npubEncode(event.pubkey)} `;

  const handleBookmark = () => {
    impactLight();
    toggleBookmark.mutate(event.id, {
      onSuccess: () => {
        toast({ title: bookmarked ? intl.formatMessage({ id: 'note.moreMenu.bookmarkRemoved', defaultMessage: 'Removed from bookmarks' }) : intl.formatMessage({ id: 'note.moreMenu.bookmarkAdded', defaultMessage: 'Added to bookmarks' }) });
      },
      onError: () => {
        toast({ title: intl.formatMessage({ id: 'note.moreMenu.bookmarkFailed', defaultMessage: 'Failed to update bookmarks' }), variant: 'destructive' });
      },
    });
    onOpenChange(false);
  };

  const handleTogglePin = () => {
    impactLight();
    togglePin.mutate(event.id, {
      onSuccess: () => {
        toast({ title: pinned ? intl.formatMessage({ id: 'note.moreMenu.unpinned', defaultMessage: 'Unpinned from profile' }) : intl.formatMessage({ id: 'note.moreMenu.pinned', defaultMessage: 'Pinned to profile' }) });
      },
      onError: () => {
        toast({ title: intl.formatMessage({ id: 'note.moreMenu.pinFailed', defaultMessage: 'Failed to update pinned posts' }), variant: 'destructive' });
      },
    });
    onOpenChange(false);
  };

  const handleMuteConversation = () => {
    impactLight();
    const mutation = conversationMuted ? removeMute : addMute;
    mutation.mutate(
      { type: 'thread', value: threadId },
      {
        onSuccess: () => {
          toast({ title: conversationMuted ? intl.formatMessage({ id: 'note.moreMenu.conversationUnmuted', defaultMessage: 'Conversation unmuted' }) : intl.formatMessage({ id: 'note.moreMenu.conversationMuted', defaultMessage: 'Conversation muted' }) });
        },
        onError: () => {
          toast({
            title: conversationMuted ? intl.formatMessage({ id: 'note.moreMenu.unmuteConversationFailed', defaultMessage: 'Failed to unmute conversation' }) : intl.formatMessage({ id: 'note.moreMenu.muteConversationFailed', defaultMessage: 'Failed to mute conversation' }),
            variant: 'destructive',
          });
        },
      },
    );
    onOpenChange(false);
  };

  const handleMuteUser = () => {
    const muteItem = { type: 'pubkey' as const, value: event.pubkey };
    const mutation = userMuted ? removeMute : addMute;
    mutation.mutate(muteItem, {
      onSuccess: () => {
        toast({ title: userMuted ? intl.formatMessage({ id: 'note.moreMenu.userUnmuted', defaultMessage: 'Unmuted @{name}' }, { name: displayName }) : intl.formatMessage({ id: 'note.moreMenu.userMuted', defaultMessage: 'Muted @{name}' }, { name: displayName }) });
      },
      onError: () => {
        toast({ title: userMuted ? intl.formatMessage({ id: 'note.moreMenu.unmuteUserFailed', defaultMessage: 'Failed to unmute user' }) : intl.formatMessage({ id: 'note.moreMenu.muteUserFailed', defaultMessage: 'Failed to mute user' }), variant: 'destructive' });
      },
    });
    onOpenChange(false);
  };

  // Media the post attached on Blossom, which deleting the post can also remove.
  // Never the author's current avatar or banner, even if the post reused them.
  const blossomServers = useMemo(
    () => getEffectiveBlossomServers(config.blossomServerMetadata, config.useAppBlossomServers),
    [config.blossomServerMetadata, config.useAppBlossomServers],
  );
  const isOwnPost = !!user && user.pubkey === event.pubkey;
  const profileMetadata = author.data?.metadata;
  const postBlobs = useMemo(() => {
    if (!isOwnPost) return { hashes: [], origins: [] };
    const blobs = blobsInEvent(event, blossomServers);
    const keep = new Set(
      [profileMetadata?.picture, profileMetadata?.banner]
        .map((url) => (url ? blobHashFromUrl(url) : undefined))
        .filter(Boolean),
    );
    return { ...blobs, hashes: blobs.hashes.filter((hash) => !keep.has(hash)) };
  }, [isOwnPost, event, blossomServers, profileMetadata?.picture, profileMetadata?.banner]);
  const [deleteMedia, setDeleteMedia] = useState(false);

  const handleDelete = () => {
    const dTag = event.tags.find(([name]) => name === 'd')?.[1];
    const mediaToDelete = deleteMedia && user ? postBlobs : undefined;
    deleteEvent(
      { eventId: event.id, eventKind: event.kind, eventPubkey: event.pubkey, eventDTag: dTag },
      {
        onSuccess: () => {
          setDeleteConfirmOpen(false);
          toast({ title: intl.formatMessage({ id: 'note.moreMenu.postDeleted', defaultMessage: 'Post deleted' }) });
          // Only once the post itself is gone, so a failed delete never leaves a post with broken media.
          if (mediaToDelete && user && mediaToDelete.hashes.length > 0) {
            deleteBlobs(mediaToDelete.hashes, [...blossomServers, ...mediaToDelete.origins], user.signer)
              .then(({ deleted, failed }) => {
                if (failed === 0) {
                  toast({ title: intl.formatMessage({ id: 'note.moreMenu.mediaDeleted', defaultMessage: '{count, plural, one {Deleted its file} other {Deleted its # files}} from your media servers' }, { count: deleted }) });
                } else {
                  toast({ title: intl.formatMessage({ id: 'note.moreMenu.mediaDeleteFailed', defaultMessage: "{count, plural, one {Couldn't delete # file} other {Couldn't delete # files}} from your media servers" }, { count: failed }), variant: 'destructive' });
                }
              })
              .catch(() => {
                toast({ title: intl.formatMessage({ id: 'note.moreMenu.mediaDeleteFailed', defaultMessage: "{count, plural, one {Couldn't delete # file} other {Couldn't delete # files}} from your media servers" }, { count: mediaToDelete.hashes.length }), variant: 'destructive' });
              });
          }
        },
        onError: () => {
          toast({ title: intl.formatMessage({ id: 'note.moreMenu.deleteFailed', defaultMessage: 'Failed to delete post' }), variant: 'destructive' });
        },
      },
    );
  };

  const handleHideFromFeed = () => {
    if (!feedKind) return;
    const { feedKey } = feedKind;
    updateFeedSettings({ [feedKey]: false });
    if (user) {
      updateSettings
        .mutateAsync({ feedSettings: { ...feedSettings, [feedKey]: false } })
        .catch(() => {});
    }
    setHideConfirmOpen(false);
    toast({
      title: intl.formatMessage(
        { id: 'note.moreMenu.hideFromFeed.toast', defaultMessage: "You won't see {type} in your feed anymore" },
        { type: feedKindLabel },
      ),
    });
  };

  return (
    <>
      {menuMounted && (
        <NoteMoreMenuContent
          event={event}
          open={open}
          onOpenChange={onOpenChange}
          bookmarked={bookmarked}
          pinned={pinned}
          userMuted={userMuted}
          conversationMuted={conversationMuted}
          displayName={displayName}
          onBookmark={handleBookmark}
          onTogglePin={handleTogglePin}
          onMuteConversation={handleMuteConversation}
          onMuteUser={handleMuteUser}
          onReport={() => openFromMenu(setReportOpen)}
          onMention={() => openFromMenu(setMentionComposeOpen)}
          onReportBug={() => openFromMenu(setBugReportOpen)}
          onAddToList={() => openFromMenu(setAddToListOpen)}
          onViewEventJson={() => openFromMenu(setEventJsonOpen)}
          onPlayOcarina={() => {
            // Wake audio inside the tap; the song starts once its dialog opens.
            primeOcarina();
            openFromMenu(setOcarinaOpen);
          }}
          onEditEventJson={() => openFromMenu(setEditJsonOpen)}
          onDelete={() => {
            setDeleteMedia(false);
            openFromMenu(setDeleteConfirmOpen);
          }}
          onRestore={() => openFromMenu(setRecoveryOpen)}
          hideFromFeedType={feedKindLabel}
          onHideFromFeed={() => openFromMenu(setHideConfirmOpen)}
        />
      )}

      <ReportDialog event={event} open={reportOpen} onOpenChange={backToMenu(setReportOpen)} onDone={markDone} />

      <BugReportDialog event={event} open={bugReportOpen} onOpenChange={backToMenu(setBugReportOpen)} onDone={markDone} />

      <OcarinaSongDialog event={event} open={ocarinaOpen} onOpenChange={backToMenu(setOcarinaOpen)} onDone={markDone} />

      <ReplyComposeModal
        open={mentionComposeOpen}
        onOpenChange={backToMenu(setMentionComposeOpen)}
        onSuccess={markDone}
        initialContent={mentionContent}
        title={intl.formatMessage({ id: 'note.moreMenu.mentionComposeTitle', defaultMessage: 'New post' })}
      />

      <AddToListDialog
        pubkey={event.pubkey}
        open={addToListOpen}
        onOpenChange={backToMenu(setAddToListOpen)}
      />

      <EventJsonDialog
        event={event}
        nip19Id={nip19Id}
        open={eventJsonOpen}
        onOpenChange={backToMenu(setEventJsonOpen)}
      />

      {isOwnPost && isReplaceableLikeKind(event.kind) && (
        <RawEventEditDialog
          event={event}
          open={editJsonOpen}
          onOpenChange={backToMenu(setEditJsonOpen)}
          onDone={markDone}
          fromMenu
        />
      )}

      <EventRecoveryDialog
        event={event}
        open={recoveryOpen}
        onOpenChange={backToMenu(setRecoveryOpen)}
        onDone={markDone}
      />

      {feedKind && (
        <AlertDialog open={hideConfirmOpen} onOpenChange={backToMenu(setHideConfirmOpen)}>
          <AlertDialogContent onClick={(e) => e.stopPropagation()}>
            <AlertDialogHeader>
              <AlertDialogTitle>
                <FormattedMessage
                  id="note.moreMenu.hideFromFeed.title"
                  defaultMessage="Stop showing {type}?"
                  values={{ type: feedKindLabel }}
                />
              </AlertDialogTitle>
              <AlertDialogDescription>
                <FormattedMessage
                  id="note.moreMenu.hideFromFeed.description"
                  defaultMessage="{type} will no longer appear anywhere in your feeds, not just this one. You can turn them back on anytime in Settings → Home Feed."
                  values={{ type: feedKindLabel }}
                />
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>
                <FormattedMessage id="note.moreMenu.hideFromFeed.cancel" defaultMessage="Cancel" />
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  handleHideFromFeed();
                }}
              >
                <FormattedMessage id="note.moreMenu.hideFromFeed.confirm" defaultMessage="Stop showing" />
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      <AlertDialog open={deleteConfirmOpen} onOpenChange={backToMenu(setDeleteConfirmOpen)}>
        <AlertDialogContent onClick={(e) => e.stopPropagation()}>
          <AlertDialogHeader>
            <AlertDialogTitle><FormattedMessage id="note.moreMenu.deleteConfirm.title" defaultMessage="Delete post?" /></AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage
                id="note.moreMenu.deleteConfirm.description"
                defaultMessage="This will request deletion from relays. Some relays may still keep a copy of the original event. This action cannot be undone."
              />
            </AlertDialogDescription>
          </AlertDialogHeader>
          {postBlobs.hashes.length > 0 && (
            <div className="flex items-start gap-3 rounded-lg bg-secondary p-3">
              <Checkbox
                id={`delete-media-${event.id}`}
                checked={deleteMedia}
                onCheckedChange={(checked) => setDeleteMedia(checked === true)}
                disabled={isDeleting}
                className="mt-0.5"
              />
              <div className="space-y-1">
                <Label htmlFor={`delete-media-${event.id}`} className="leading-snug">
                  <FormattedMessage
                    id="note.moreMenu.deleteConfirm.deleteMedia"
                    defaultMessage="Also delete {count, plural, one {its attached file} other {its # attached files}} from your media servers"
                    values={{ count: postBlobs.hashes.length }}
                  />
                </Label>
                <p className="text-sm text-muted-foreground">
                  <FormattedMessage
                    id="note.moreMenu.deleteConfirm.deleteMediaHint"
                    defaultMessage="{count, plural, one {Other posts using the same file will lose it too.} other {Other posts using these files will lose them too.}}"
                    values={{ count: postBlobs.hashes.length }}
                  />
                </p>
              </div>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}><FormattedMessage id="common.cancel" defaultMessage="Cancel" /></AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting
                ? <FormattedMessage id="articles.mine.deleting" defaultMessage="Deleting..." />
                : <FormattedMessage id="note.moreMenu.deleteConfirm.confirm" defaultMessage="Delete" />}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

interface NoteMoreMenuContentProps extends NoteMoreMenuProps {
  bookmarked: boolean;
  pinned: boolean;
  userMuted: boolean;
  conversationMuted: boolean;
  displayName: string;
  onBookmark: () => void;
  onTogglePin: () => void;
  onMuteConversation: () => void;
  onMuteUser: () => void;
  onReport: () => void;
  onMention: () => void;
  onReportBug: () => void;
  onAddToList: () => void;
  onViewEventJson: () => void;
  onPlayOcarina: () => void;
  onEditEventJson: () => void;
  onDelete: () => void;
  onRestore: () => void;
  /** Label of the content type to hide, or undefined when hiding isn't applicable. */
  hideFromFeedType?: string;
  onHideFromFeed: () => void;
}

function NoteMoreMenuContent({ event, open, onOpenChange, bookmarked, pinned, userMuted, conversationMuted, displayName, onBookmark, onTogglePin, onMuteConversation, onMuteUser, onReport, onMention, onReportBug, onAddToList, onViewEventJson, onPlayOcarina, onEditEventJson, onDelete, onRestore, hideFromFeedType, onHideFromFeed }: NoteMoreMenuContentProps) {
  const intl = useIntl();
  const navigate = useNavigate();
  const { user } = useCurrentUser();
  const shareOrigin = useShareOrigin();
  const isOwnPost = user?.pubkey === event.pubkey;
  const isRestorable = isOwnPost && isReplaceableLikeKind(event.kind);
  const { addToSidebar, removeFromSidebar, orderedItems } = useFeedSettings();
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const nip19Id = encodeEventNip19(event);
  const nostrUri = `nostr:${nip19Id}`;

  // Nsite events (root sites, named sites, and snapshots) use the nsite://
  // scheme in the sidebar for auto-play behavior.
  // A named site without a canonical subdomain is pinned by its nostr: URI.
  const nsiteSubdomain = isNsiteKind(event.kind) ? getNsiteSubdomain(event) : undefined;
  const nsiteUri = nsiteSubdomain ? `nsite://${nsiteSubdomain}` : undefined;
  const sidebarUri = nsiteUri ?? nostrUri;
  const isInSidebar = orderedItems.includes(sidebarUri);

  const close = () => onOpenChange(false);

  const handleViewPostDetails = () => {
    navigate(`/${nip19Id}`);
    close();
  };

  const handleCopyLink = () => {
    const url = `${shareOrigin}/${nip19Id}`;
    navigator.clipboard.writeText(url);
    toast({ title: intl.formatMessage({ id: 'note.moreMenu.linkCopied', defaultMessage: 'Link copied to clipboard' }) });
    close();
  };

  const handleShare = () => {
    const url = `${shareOrigin}/${nip19Id}`;
    close();
    shareOrCopy(url).then((result) => {
      if (result === 'copied') {
        toast({ title: intl.formatMessage({ id: 'note.moreMenu.linkCopied', defaultMessage: 'Link copied to clipboard' }) });
      }
    }).catch(() => {});
  };

  const handleToggleSidebar = () => {
    if (isInSidebar) {
      removeFromSidebar(sidebarUri);
      toast({ title: intl.formatMessage({ id: 'note.moreMenu.sidebarRemoved', defaultMessage: 'Removed from sidebar' }) });
    } else {
      addToSidebar(sidebarUri);
      toast({ title: intl.formatMessage({ id: 'note.moreMenu.sidebarAdded', defaultMessage: 'Added to sidebar' }) });
    }
    close();
  };

  return (
    <AdaptiveDialog open={open} onOpenChange={onOpenChange}>
      <AdaptiveDialogContent
        className="max-w-md max-h-[85dvh] p-0 rounded-2xl [&>button]:hidden"
        overlayScrollbar
        sheetTintTop
        aria-describedby={undefined}
      >
        <AdaptiveDialogTitle className="sr-only"><FormattedMessage id="note.moreMenu.title" defaultMessage="Post options" /></AdaptiveDialogTitle>

        {/* Post preview — delegates to the shared EmbeddedPost used by quote
            posts and reply indicators so every surface renders events the same way. */}
        {/* Flush with the sheet's top and sides, rounded only below, so the
            post reads as the sheet's header rather than a bubble inside it. */}
        <div className="pb-4">
          <EmbeddedPost
            event={event}
            disableHoverCards
            className="rounded-t-none border-x-0 border-t-0"
          />
        </div>

        {/* Quick actions — the most-used things you do to a post, as round buttons. */}
        <div className="flex justify-evenly gap-2 px-4 pb-4">
          <QuickAction
            icon={<Bookmark className={cn('size-5', bookmarked && 'fill-current')} />}
            label={bookmarked ? intl.formatMessage({ id: 'note.moreMenu.bookmarked', defaultMessage: 'Bookmarked' }) : intl.formatMessage({ id: 'note.moreMenu.bookmark', defaultMessage: 'Bookmark' })}
            ariaLabel={bookmarked ? intl.formatMessage({ id: 'note.moreMenu.removeBookmark', defaultMessage: 'Remove Bookmark' }) : undefined}
            active={bookmarked}
            onClick={onBookmark}
          />
          <QuickAction
            icon={<Link className="size-5" />}
            label={intl.formatMessage({ id: 'note.moreMenu.copyLink', defaultMessage: 'Copy link' })}
            onClick={handleCopyLink}
          />
          {canShare() && (
            <QuickAction
              icon={<Share2 className="size-5" />}
              label={intl.formatMessage({ id: 'note.moreMenu.share', defaultMessage: 'Share' })}
              onClick={handleShare}
            />
          )}
          {event.kind !== OCARINA_SONG_KIND && (
            <QuickAction
              icon={<OcarinaIcon className="size-5" />}
              label={intl.formatMessage({ id: 'note.moreMenu.playAsSong', defaultMessage: 'Play as song' })}
              ariaLabel={intl.formatMessage({ id: 'note.moreMenu.playOcarina', defaultMessage: 'Play as an ocarina song' })}
              onClick={onPlayOcarina}
            />
          )}
        </div>

        <MenuDivider />

        <div className="py-1">
          <MenuItem
            icon={<StickyNote className="size-5" />}
            label={intl.formatMessage({ id: 'note.moreMenu.viewDetails', defaultMessage: 'View post details' })}
            onClick={handleViewPostDetails}
          />
          <MenuItem
            icon={isInSidebar ? <Trash2 className="size-5" /> : <PanelLeft className="size-5" />}
            label={isInSidebar ? intl.formatMessage({ id: 'note.moreMenu.removeFromSidebar', defaultMessage: 'Remove from sidebar' }) : intl.formatMessage({ id: 'note.moreMenu.addToSidebar', defaultMessage: 'Add to sidebar' })}
            onClick={handleToggleSidebar}
          />
        </div>

        {(hideFromFeedType || !isOwnPost) && (
          <>
            <MenuDivider label={intl.formatMessage({ id: 'note.moreMenu.section.feed', defaultMessage: 'Your feed' })} uppercase />
            <div className="py-1">
              {!isOwnPost && (
                <MenuItem
                  icon={conversationMuted ? <Bell className="size-5" /> : <BellOff className="size-5" />}
                  label={conversationMuted ? intl.formatMessage({ id: 'note.moreMenu.unmuteConversation', defaultMessage: 'Unmute Conversation' }) : intl.formatMessage({ id: 'note.moreMenu.muteConversation', defaultMessage: 'Mute Conversation' })}
                  onClick={onMuteConversation}
                />
              )}
              {hideFromFeedType && (
                <MenuItem
                  icon={<EyeOff className="size-5" />}
                  label={intl.formatMessage(
                    { id: 'note.moreMenu.hideFromFeed.action', defaultMessage: 'Stop showing {type}' },
                    { type: hideFromFeedType },
                  )}
                  onClick={onHideFromFeed}
                />
              )}
            </div>
          </>
        )}

        {isOwnPost ? (
          <>
            <MenuDivider label={intl.formatMessage({ id: 'note.moreMenu.section.post', defaultMessage: 'Your post' })} uppercase />
            <div className="py-1">
              <MenuItem
                icon={<Pin className={cn('size-5', pinned && 'fill-current')} />}
                label={pinned ? intl.formatMessage({ id: 'note.moreMenu.unpin', defaultMessage: 'Unpin from profile' }) : intl.formatMessage({ id: 'note.moreMenu.pin', defaultMessage: 'Pin on profile' })}
                onClick={onTogglePin}
              />
              <MenuItem
                icon={<Trash2 className="size-5" />}
                label={intl.formatMessage({ id: 'note.moreMenu.delete', defaultMessage: 'Delete post' })}
                onClick={onDelete}
                destructive
              />
            </div>
          </>
        ) : (
          <>
            <MenuDivider label={intl.formatMessage({ id: 'note.moreMenu.section.user', defaultMessage: '@{name}' }, { name: displayName })} />
            <div className="py-1">
              <MenuItem
                icon={<AtSign className="size-5" />}
                label={intl.formatMessage({ id: 'note.moreMenu.mention', defaultMessage: 'Mention' })}
                onClick={onMention}
              />
              {user && (
                <MenuItem
                  icon={<ListPlus className="size-5" />}
                  label={intl.formatMessage({ id: 'note.moreMenu.addToList', defaultMessage: 'Add to list' })}
                  onClick={onAddToList}
                />
              )}
              <MenuItem
                icon={<VolumeX className="size-5" />}
                label={userMuted ? intl.formatMessage({ id: 'note.moreMenu.unmuteUser', defaultMessage: 'Unmute' }) : intl.formatMessage({ id: 'note.moreMenu.muteUser', defaultMessage: 'Mute' })}
                onClick={onMuteUser}
              />
              <MenuItem
                icon={<Flag className="size-5" />}
                label={intl.formatMessage({ id: 'note.moreMenu.report', defaultMessage: 'Report' })}
                onClick={onReport}
                destructive
              />
            </div>
          </>
        )}

        <MenuDivider />

        {/* Advanced — developer-ish tools, folded away until asked for. */}
        <div className="py-1">
          <button
            type="button"
            aria-expanded={advancedOpen}
            onClick={(e) => {
              e.stopPropagation();
              setAdvancedOpen((v) => !v);
            }}
            className="flex items-center gap-4 w-full px-5 py-3 text-[15px] text-muted-foreground transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:bg-secondary/60"
          >
            <Wrench className="size-5 shrink-0" />
            <span className="min-w-0 truncate">
              <FormattedMessage id="note.moreMenu.advanced" defaultMessage="Advanced" />
            </span>
            <ChevronDown className={cn('ml-auto size-4 shrink-0 opacity-70 motion-safe:transition-transform', advancedOpen && 'rotate-180')} />
          </button>
          {advancedOpen && (
            <div className="pb-1 [&>button]:pl-14 [&>button]:py-2.5 [&>button]:text-sm">
              <MenuItem
                icon={<FileJson className="size-5" />}
                label={intl.formatMessage({ id: 'note.moreMenu.viewJson', defaultMessage: 'View Event JSON' })}
                onClick={onViewEventJson}
              />
              {isRestorable && (
                <MenuItem
                  icon={<FilePenLine className="size-5" />}
                  label={intl.formatMessage({ id: 'note.moreMenu.editJson', defaultMessage: 'Edit Event JSON' })}
                  onClick={onEditEventJson}
                />
              )}
              {isRestorable && (
                <MenuItem
                  icon={<RotateCcw className="size-5" />}
                  label={intl.formatMessage({ id: 'note.moreMenu.restore', defaultMessage: 'Restore previous version' })}
                  onClick={onRestore}
                />
              )}
              <MenuItem
                icon={<Bug className="size-5" />}
                label={intl.formatMessage({ id: 'note.moreMenu.reportBug', defaultMessage: 'Report a bug with this post' })}
                onClick={onReportBug}
              />
            </div>
          )}
        </div>

        <MenuDivider />

        <div className="py-1">
          <Button
            variant="ghost"
            className="w-full h-auto py-3 text-[15px] font-medium text-muted-foreground can-hover:bg-secondary/60 rounded-none"
            onClick={close}
          >
            <FormattedMessage id="note.moreMenu.close" defaultMessage="Close" />
          </Button>
        </div>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
