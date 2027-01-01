// The post menu, for Ankh records. It's laid out as Nostr's (`NoteMoreMenu`),
// less what Ankh has no way to do.

import { isAddressable, uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { AtSign, Bell, BellOff, Copy, FileJson, Flag, Link, Pencil, Share2, StickyNote, Trash2, VolumeX } from 'lucide-react';
import { useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link as RouterLink, useNavigate } from 'react-router-dom';

import { MenuAdvanced, MenuCloseButton, MenuDivider, MenuItem, QuickAction, QuickActions } from '@/components/ActionMenu';
import { AdaptiveDialog, AdaptiveDialogContent, AdaptiveDialogTitle } from '@/components/AdaptiveDialog';
import { CopyButton } from '@/components/EventJsonDialog';
import { MountOnOpen } from '@/components/MountOnOpen';
import { ReplyComposeModal } from '@/components/ReplyComposeModal';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useShareOrigin } from '@/hooks/useShareOrigin';
import { toast } from '@/hooks/useToast';
import { impactLight } from '@/lib/haptics';
import { canShare, shareOrCopy } from '@/lib/share';

import { useAnkhRelays, useAnkhUser } from '../hooks/useAnkh';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { useAnkhMutes } from '../hooks/useAnkhMutes';
import { useNostrCopying } from '../hooks/useNostrAccount';
import { kindPath } from '../kinds/registry';
import { asComment, asText } from '../lib/bodies';
import { ankhLink, ankhPath } from '../lib/paths';
import { useAnkhName } from './AnkhPerson';
import { AnkhQuote } from './AnkhRecordCard';
import { AnkhReportDialog } from './AnkhReportDialog';
import { askForAnkh } from './askForAnkh';

interface AnkhMoreMenuProps {
  record: AnkhRecord;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Mounted on first open, and kept after it closes, as the dialogs it opens outlive it. */
export function AnkhMoreMenu(props: AnkhMoreMenuProps) {
  return <MountOnOpen open={props.open}><Menu {...props} /></MountOnOpen>;
}

type Opened = 'report' | 'mention' | 'json' | 'edit' | 'delete';

function Menu({ record, open, onOpenChange }: AnkhMoreMenuProps) {
  const intl = useIntl();
  const navigate = useNavigate();
  const origin = useShareOrigin();
  const relays = useAnkhRelays();
  const { me } = useAnkhUser();
  const name = useAnkhName(record.author);
  const { mute, unmute, remove, attempt } = useAnkhActions();
  const { uncopy } = useNostrCopying();
  const deletePost = async () => {
    if (!(await attempt(() => remove(record)))) return;
    toast({ title: intl.formatMessage({ id: 'note.moreMenu.postDeleted', defaultMessage: 'Post deleted' }) });
    await uncopy(record).catch((e: unknown) => {
      console.error('Failed to delete a copy on Nostr:', e);
      toast({
        title: intl.formatMessage({ id: 'ankh.copy.deleteFailed', defaultMessage: 'Its copy on Nostr is still there' }),
        description: intl.formatMessage({ id: 'ankh.copy.deleteFailedDescription', defaultMessage: "Ditto couldn't delete that one. Log in to the Nostr account that it's from, and delete it there." }),
        variant: 'destructive',
      });
    });
  };
  const { mutesOf } = useAnkhMutes();
  const [opened, setOpened] = useState<Opened>();
  const [advanced, setAdvanced] = useState(false);

  const uri = uriOf(record);
  const path = ankhPath(uri)!;
  const root = asComment(record)?.ancestors[0] ?? uri;
  const [personMutes, threadMutes] = [mutesOf(record.author), mutesOf(root)];
  const mine = me === record.author;
  const json = JSON.stringify(record, null, 2);
  const aboutKind = kindPath(record.kind);
  const close = () => onOpenChange(false);

  // What the menu opened hands back to it when it's dismissed, unless it did its job.
  const done = useRef(false);
  const show = (what: Opened) => {
    if (!me && what !== 'json') {
      close();
      return askForAnkh();
    }
    close();
    done.current = false;
    setTimeout(() => setOpened(what), 150);
  };
  const back = (next: boolean) => {
    if (next) return;
    setOpened(undefined);
    setTimeout(() => !done.current && onOpenChange(true), 200);
  };
  const markDone = () => {
    done.current = true;
  };

  const act = (action: () => Promise<unknown>, title: string) => {
    impactLight();
    close();
    if (!me) return askForAnkh();
    void attempt(action).then((ok) => ok && toast({ title }));
  };
  const linkCopied = () => toast({ title: intl.formatMessage({ id: 'note.moreMenu.linkCopied', defaultMessage: 'Link copied to clipboard' }) });

  return (
    <>
      <AdaptiveDialog open={open} onOpenChange={onOpenChange}>
        <AdaptiveDialogContent className="max-w-md max-h-[85dvh] p-0 rounded-2xl [&>button]:hidden" overlayScrollbar aria-describedby={undefined}>
          <AdaptiveDialogTitle className="sr-only"><FormattedMessage id="note.moreMenu.title" defaultMessage="Post options" /></AdaptiveDialogTitle>
          <div className="px-4 pt-4 pb-6">
            <AnkhQuote uri={uri} className="p-1 rounded-3xl sidebar:rounded-2xl" />
          </div>

          <QuickActions>
            <QuickAction
              icon={<Link className="size-5" />}
              label={intl.formatMessage({ id: 'note.moreMenu.copyLink', defaultMessage: 'Copy link' })}
              onClick={() => {
                void navigator.clipboard.writeText(origin + path);
                linkCopied();
                close();
              }}
            />
            {canShare() && (
              <QuickAction
                icon={<Share2 className="size-5" />}
                label={intl.formatMessage({ id: 'note.moreMenu.share', defaultMessage: 'Share' })}
                onClick={() => {
                  close();
                  shareOrCopy(origin + path).then((how) => how === 'copied' && linkCopied()).catch(() => {});
                }}
              />
            )}
          </QuickActions>

          <MenuDivider />
          <div className="py-1">
            <MenuItem
              icon={<StickyNote className="size-5" />}
              label={intl.formatMessage({ id: 'note.moreMenu.viewDetails', defaultMessage: 'View post details' })}
              onClick={() => {
                navigate(path);
                close();
              }}
            />
          </div>

          {mine ? (
            <>
              <MenuDivider label={intl.formatMessage({ id: 'note.moreMenu.section.post', defaultMessage: 'Your post' })} uppercase />
              <div className="py-1">
                {isAddressable(record) && asText(record) && (
                  <MenuItem icon={<Pencil className="size-5" />} label={intl.formatMessage({ id: 'ankh.compose.title.edit', defaultMessage: 'Edit post' })} onClick={() => show('edit')} />
                )}
                <MenuItem icon={<Trash2 className="size-5" />} label={intl.formatMessage({ id: 'note.moreMenu.delete', defaultMessage: 'Delete post' })} onClick={() => show('delete')} destructive />
              </div>
            </>
          ) : (
            <>
              <MenuDivider label={intl.formatMessage({ id: 'note.moreMenu.section.feed', defaultMessage: 'Your feed' })} uppercase />
              <div className="py-1">
                {threadMutes.length > 0 ? (
                  <MenuItem
                    icon={<Bell className="size-5" />}
                    label={intl.formatMessage({ id: 'note.moreMenu.unmuteConversation', defaultMessage: 'Unmute Conversation' })}
                    onClick={() => act(() => unmute(threadMutes), intl.formatMessage({ id: 'note.moreMenu.conversationUnmuted', defaultMessage: 'Conversation unmuted' }))}
                  />
                ) : (
                  <MenuItem
                    icon={<BellOff className="size-5" />}
                    label={intl.formatMessage({ id: 'note.moreMenu.muteConversation', defaultMessage: 'Mute Conversation' })}
                    onClick={() => act(() => mute(root), intl.formatMessage({ id: 'note.moreMenu.conversationMuted', defaultMessage: 'Conversation muted' }))}
                  />
                )}
              </div>
              <MenuDivider label={intl.formatMessage({ id: 'note.moreMenu.section.user', defaultMessage: '@{name}' }, { name })} />
              <div className="py-1">
                <MenuItem icon={<AtSign className="size-5" />} label={intl.formatMessage({ id: 'note.moreMenu.mention', defaultMessage: 'Mention' })} onClick={() => show('mention')} />
                {personMutes.length > 0 ? (
                  <MenuItem
                    icon={<VolumeX className="size-5" />}
                    label={intl.formatMessage({ id: 'note.moreMenu.unmuteUser', defaultMessage: 'Unmute' })}
                    onClick={() => act(() => unmute(personMutes), intl.formatMessage({ id: 'note.moreMenu.userUnmuted', defaultMessage: 'Unmuted @{name}' }, { name }))}
                  />
                ) : (
                  <MenuItem
                    icon={<VolumeX className="size-5" />}
                    label={intl.formatMessage({ id: 'note.moreMenu.muteUser', defaultMessage: 'Mute' })}
                    onClick={() => act(() => mute(record.author), intl.formatMessage({ id: 'note.moreMenu.userMuted', defaultMessage: 'Muted @{name}' }, { name }))}
                  />
                )}
                <MenuItem icon={<Flag className="size-5" />} label={intl.formatMessage({ id: 'note.moreMenu.report', defaultMessage: 'Report' })} onClick={() => show('report')} destructive />
              </div>
            </>
          )}

          <MenuDivider />
          <MenuAdvanced label={<FormattedMessage id="note.moreMenu.advanced" defaultMessage="Advanced" />} open={advanced} onOpenChange={setAdvanced}>
            <MenuItem
              icon={<Copy className="size-5" />}
              label={intl.formatMessage({ id: 'ankh.menu.copyAddress', defaultMessage: 'Copy Ankh address' })}
              onClick={() => {
                void navigator.clipboard.writeText(ankhLink(uri, relays));
                toast({ title: intl.formatMessage({ id: 'ankh.menu.addressCopied', defaultMessage: 'Ankh address copied to clipboard' }) });
                close();
              }}
            />
            <MenuItem icon={<FileJson className="size-5" />} label={intl.formatMessage({ id: 'ankh.menu.json', defaultMessage: 'View Record JSON' })} onClick={() => show('json')} />
          </MenuAdvanced>

          <MenuDivider />
          <MenuCloseButton onClick={close}><FormattedMessage id="note.moreMenu.close" defaultMessage="Close" /></MenuCloseButton>
        </AdaptiveDialogContent>
      </AdaptiveDialog>

      <AnkhReportDialog subject={uri} id={record.id} open={opened === 'report'} onOpenChange={back} onDone={markDone} />

      {/* Its composer remembers whom the name stands for. */}
      <ReplyComposeModal open={opened === 'mention'} onOpenChange={back} onSuccess={markDone} mention={record.author} title={intl.formatMessage({ id: 'note.moreMenu.mentionComposeTitle', defaultMessage: 'New post' })} />
      {mine && <ReplyComposeModal open={opened === 'edit'} onOpenChange={back} onSuccess={markDone} edit={record} />}

      <Dialog open={opened === 'json'} onOpenChange={back}>
        <DialogContent className="max-w-2xl rounded-2xl" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FormattedMessage id="ankh.menu.record" defaultMessage="Ankh record" />
              <CopyButton text={json} label="JSON" />
            </DialogTitle>
          </DialogHeader>
          <pre className="inset-well max-h-[60dvh] overflow-auto rounded-lg p-3 text-xs whitespace-pre-wrap break-all">{json}</pre>
          {aboutKind && <RouterLink to={aboutKind} className="justify-self-start text-sm text-primary hover:underline"><FormattedMessage id="ankh.menu.aboutKind" defaultMessage="About this kind of record" /></RouterLink>}
        </DialogContent>
      </Dialog>

      <AlertDialog open={opened === 'delete'} onOpenChange={back}>
        <AlertDialogContent onClick={(e) => e.stopPropagation()}>
          <AlertDialogHeader>
            <AlertDialogTitle><FormattedMessage id="note.moreMenu.deleteConfirm.title" defaultMessage="Delete post?" /></AlertDialogTitle>
            <AlertDialogDescription><FormattedMessage id="ankh.delete.description" defaultMessage="Relays stop serving it, but someone may have a copy." /></AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel><FormattedMessage id="common.cancel" defaultMessage="Cancel" /></AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                markDone();
                void deletePost();
              }}
            >
              <FormattedMessage id="note.moreMenu.deleteConfirm.confirm" defaultMessage="Delete" />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
