import type { ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';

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

interface DeletePostDialogViewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What deleting it does, and what it can't. */
  description: ReactNode;
  /** It stays open until it's done. */
  isDeleting: boolean;
  onDelete: () => void;
  /** What else could be deleted along with it. */
  children?: ReactNode;
}

/** Asks before a post is deleted, on either protocol. */
export function DeletePostDialogView({ open, onOpenChange, description, isDeleting, onDelete, children }: DeletePostDialogViewProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent onClick={(e) => e.stopPropagation()}>
        <AlertDialogHeader>
          <AlertDialogTitle><FormattedMessage id="note.moreMenu.deleteConfirm.title" defaultMessage="Delete post?" /></AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}><FormattedMessage id="common.cancel" defaultMessage="Cancel" /></AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              onDelete();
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
  );
}
