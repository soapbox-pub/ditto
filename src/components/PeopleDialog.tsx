import type { ReactNode } from 'react';
import { Loader2, X } from 'lucide-react';
import { useIntl } from 'react-intl';

import { MenuDivider } from '@/components/ActionMenu';
import { AdaptiveDialog, AdaptiveDialogContent, AdaptiveDialogTitle } from '@/components/AdaptiveDialog';
import { Button } from '@/components/ui/button';

interface PeopleDialogViewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  isLoading: boolean;
  /** What it says instead of rows when there's nobody. */
  empty?: ReactNode;
  /** A compact `PersonRow` for each of them. */
  children: ReactNode;
}

/** Who follows someone, or whom they follow, on either protocol. */
export function PeopleDialogView({ open, onOpenChange, title, isLoading, empty, children }: PeopleDialogViewProps) {
  const intl = useIntl();
  return (
    <AdaptiveDialog open={open} onOpenChange={onOpenChange}>
      <AdaptiveDialogContent className="max-w-md p-0 gap-0 rounded-2xl overflow-hidden [&>button]:hidden" aria-describedby={undefined}>
        <div className="flex items-center justify-between px-4 py-3 shrink-0">
          <AdaptiveDialogTitle className="text-base font-bold">{title}</AdaptiveDialogTitle>
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full size-8"
            onClick={() => onOpenChange(false)}
            aria-label={intl.formatMessage({ id: 'widgets.common.close', defaultMessage: 'Close' })}
          >
            <X className="size-4" />
          </Button>
        </div>
        <MenuDivider className="mx-4 shrink-0" />
        <div className="min-h-0 overflow-y-auto overscroll-contain sidebar:max-h-[60vh]">
          {isLoading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : empty ? (
            <div className="py-12 text-center text-muted-foreground text-sm">{empty}</div>
          ) : children}
        </div>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
