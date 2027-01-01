import type { ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';

import { CopyButton } from '@/components/CopyButton';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface JsonDialogViewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** What sort of address it has, such as "nevent". */
  addressType: string;
  address: string;
  json: string;
  /** What's copied with the JSON, for the message that says so. */
  jsonLabel: string;
  /** What's below. */
  children?: ReactNode;
}

/** The address of an event or record, and all that's in it. */
export function JsonDialogView({ open, onOpenChange, title, addressType, address, json, jsonLabel, children }: JsonDialogViewProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* A press in here isn't one on the post that it was opened from. */}
      <DialogContent className="max-w-2xl max-h-[85dvh] flex flex-col gap-0 p-0 rounded-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <DialogHeader className="px-5 pt-5 pb-3 shrink-0">
          <DialogTitle className="text-base font-semibold">{title}</DialogTitle>
        </DialogHeader>

        <div className="px-5 pb-3 shrink-0">
          <p className="text-xs font-medium text-muted-foreground mb-1">{addressType}</p>
          <div className="relative flex items-center bg-muted rounded-lg px-3 py-2">
            <p className="font-mono text-xs break-all text-foreground/80 flex-1 pr-2 select-all">{address}</p>
            <CopyButton text={address} label={addressType} />
          </div>
        </div>

        <div className="px-5 pb-5 flex flex-col flex-1 min-h-0">
          <p className="text-xs font-medium text-muted-foreground mb-1">
            <FormattedMessage id="eventJson.rawJson" defaultMessage="Raw JSON" />
          </p>
          <div className="relative flex-1 min-h-0 overflow-auto rounded-lg bg-muted border border-border-subtle">
            <div className="sticky top-2 right-2 float-right mr-2">
              <CopyButton text={json} label={jsonLabel} />
            </div>
            <pre className="p-4 text-xs font-mono text-foreground/80 whitespace-pre leading-relaxed">{json}</pre>
          </div>
        </div>

        {children}
      </DialogContent>
    </Dialog>
  );
}
