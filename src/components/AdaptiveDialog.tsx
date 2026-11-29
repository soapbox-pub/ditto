import { createContext, useContext, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '@/components/ui/drawer';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/utils';

/** Whether the surrounding AdaptiveDialog is showing as a bottom sheet. */
const AsSheetContext = createContext(false);

interface AdaptiveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

/**
 * A dialog on wide screens and a bottom sheet on phones, which the finger can
 * drag down to dismiss (vaul), like a native action sheet. Phones are the
 * same width the mobile chrome uses (below the `sidebar` breakpoint).
 *
 * Built like `Dialog`: put an {@link AdaptiveDialogContent} inside, with an
 * {@link AdaptiveDialogTitle} (and optionally {@link AdaptiveDialogDescription}).
 */
export function AdaptiveDialog({ open, onOpenChange, children }: AdaptiveDialogProps) {
  const asSheet = useMediaQuery('(max-width: 899px)');

  return (
    <AsSheetContext.Provider value={asSheet}>
      {asSheet ? (
        <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
          {children}
        </Drawer>
      ) : (
        <Dialog open={open} onOpenChange={onOpenChange}>
          {children}
        </Dialog>
      )}
    </AsSheetContext.Provider>
  );
}

interface AdaptiveDialogContentProps extends Omit<ComponentPropsWithoutRef<typeof DialogContent>, 'className'> {
  /** Classes for the centered dialog (wide screens). */
  className?: string;
  /** Classes for the sheet's body (phones), a scrolling flex column. */
  sheetClassName?: string;
  /**
   * On wide screens, scroll the dialog's body with a scrollbar that floats
   * over the content instead of taking width from it, so the layout doesn't
   * shift when the body grows tall enough to scroll. Give `className` a
   * max height and no `overflow-y-auto`; the scroll area fills it. Phones
   * already hide scrollbars, so the sheet is unchanged.
   */
  overlayScrollbar?: boolean;
  /**
   * On phones, tint the sheet's grab-handle strip like an `embed-bubble`, for
   * content that opens with a flush bubble (e.g. a post preview) so its tint
   * reaches the sheet's top edge instead of starting below the handle.
   */
  sheetTintTop?: boolean;
}

export function AdaptiveDialogContent({ className, sheetClassName, overlayScrollbar, sheetTintTop, children, ...props }: AdaptiveDialogContentProps) {
  const asSheet = useContext(AsSheetContext);

  if (asSheet) {
    return (
      <DrawerContent className={cn('max-h-[90dvh] border-border-subtle safe-area-bottom', sheetTintTop && 'sheet-tint-top')} {...props}>
        <div className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain', sheetClassName)}>
          {children}
        </div>
      </DrawerContent>
    );
  }

  if (overlayScrollbar) {
    return (
      <DialogContent className={cn('block overflow-hidden', className)} {...props}>
        {/* Each level inherits the dialog's max height, so the viewport is
            what scrolls; a percentage height wouldn't resolve against a
            max-height alone. */}
        <ScrollArea className="max-h-[inherit] [&>[data-radix-scroll-area-viewport]]:max-h-[inherit]">
          {children}
        </ScrollArea>
      </DialogContent>
    );
  }

  return (
    <DialogContent className={className} {...props}>
      {children}
    </DialogContent>
  );
}

export function AdaptiveDialogTitle(props: ComponentPropsWithoutRef<typeof DialogTitle>) {
  const Title = useContext(AsSheetContext) ? DrawerTitle : DialogTitle;
  return <Title {...props} />;
}

export function AdaptiveDialogDescription(props: ComponentPropsWithoutRef<typeof DialogDescription>) {
  const Description = useContext(AsSheetContext) ? DrawerDescription : DialogDescription;
  return <Description {...props} />;
}
