import { AlertTriangle, Loader2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { FormattedMessage, type MessageDescriptor } from 'react-intl';

import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';

export interface DeleteAccountItem {
  id: string;
  label: MessageDescriptor;
}

interface DeleteAccountViewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What goes, each to be checked before the button works. */
  items: readonly DeleteAccountItem[];
  /** What to know before, under the boxes. */
  warning: ReactNode;
  isPending: boolean;
  onSubmit: () => void;
  submitLabel?: ReactNode;
}

/** Asks before an account is deleted, whichever protocol it's on. */
export function DeleteAccountView({ open, onOpenChange, items, warning, isPending, onSubmit, submitLabel }: DeleteAccountViewProps) {
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const allChecked = items.every((item) => checked.has(item.id));

  const toggle = (id: string) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  // Reset when dialog closes.
  useEffect(() => {
    if (!open) setChecked(new Set());
  }, [open]);

  return (
    <AlertDialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <AlertDialogContent className="max-w-[400px] rounded-2xl p-6 gap-0 border-destructive/40">
        {/* Title */}
        <div className="mb-4">
          <AlertDialogTitle className="text-base font-bold flex items-center gap-2">
            <AlertTriangle className="size-5 text-destructive shrink-0" />
            <FormattedMessage id="settings.deleteAccount" defaultMessage="Delete Account" />
          </AlertDialogTitle>
          <AlertDialogDescription className="text-sm text-muted-foreground mt-1">
            <FormattedMessage
              id="requestToVanish.description"
              defaultMessage="This will <b>permanently delete your data</b>. Check each box to confirm you understand what will be removed:"
              values={{ b: (chunks) => <span className="font-semibold text-destructive">{chunks}</span> }}
            />
          </AlertDialogDescription>
        </div>

        {/* Checkbox list */}
        <div className="space-y-3 mb-5">
          {items.map((item) => (
            <label
              key={item.id}
              className="flex items-center gap-3 cursor-pointer select-none"
            >
              <Checkbox
                checked={checked.has(item.id)}
                onCheckedChange={() => toggle(item.id)}
                className="border-destructive/60 data-[state=checked]:bg-destructive data-[state=checked]:border-destructive"
              />
              <span className="text-sm text-muted-foreground"><FormattedMessage {...item.label} /></span>
            </label>
          ))}
        </div>

        {/* Warning */}
        <p className="text-xs text-muted-foreground leading-relaxed mb-5">
          {warning}
        </p>

        {/* Actions */}
        <div className="flex gap-3">
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            <FormattedMessage id="common.cancel" defaultMessage="Cancel" />
          </Button>
          <Button
            className="flex-1 gap-1.5 bg-destructive text-destructive-foreground can-hover:bg-destructive/90 disabled:opacity-40"
            onClick={onSubmit}
            disabled={!allChecked || isPending}
          >
            {isPending ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                <FormattedMessage id="articles.mine.deleting" defaultMessage="Deleting..." />
              </>
            ) : (
              submitLabel ?? <FormattedMessage id="settings.deleteAccount" defaultMessage="Delete Account" />
            )}
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
