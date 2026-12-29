import { Quote, Undo2 } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';
import { Slot } from '@radix-ui/react-slot';

import { AnchoredPopover } from '@/components/AnchoredPopover';
import { RepostIcon } from '@/components/icons/RepostIcon';
import { impactLight } from '@/lib/haptics';
import { EASE_SPRING, prefersReducedMotion } from '@/lib/motion';

interface RepostMenuViewProps {
  isReposted: boolean;
  onRepost: () => void;
  onUnrepost: () => void;
  onQuote: () => void;
  children: ReactNode | ((isReposted: boolean) => ReactNode);
}

/** The menu behind a repost button, whichever protocol the repost goes to. */
export function RepostMenuView({ isReposted, onRepost, onUnrepost, onQuote, children }: RepostMenuViewProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLElement>(null);

  const handleRepost = () => {
    impactLight();
    setOpen(false);
    // The arrows go round once. Half a turn lands the icon as it started.
    if (!prefersReducedMotion()) {
      triggerRef.current?.querySelector('svg')?.animate(
        [{ transform: 'rotate(0deg)' }, { transform: 'rotate(180deg)' }],
        { duration: 500, easing: EASE_SPRING },
      );
    }
    onRepost();
  };

  const handleUnrepost = () => {
    impactLight();
    setOpen(false);
    onUnrepost();
  };

  const handleQuote = () => {
    setOpen(false);
    onQuote();
  };

  const menuContent = (
    <div className="w-full py-1.5">
      {isReposted ? (
        <button
          onClick={(e) => {
            e.stopPropagation();
            handleUnrepost();
          }}
          className="mx-1.5 w-[calc(100%-0.75rem)] rounded-full flex items-center gap-3 px-2.5 py-3 text-[15px] text-accent hover:bg-secondary/60 transition-colors"
        >
          <Undo2 className="size-5" />
          <span><FormattedMessage id="repostMenu.undo" defaultMessage="Undo repost" /></span>
        </button>
      ) : (
        <button
          onClick={(e) => {
            e.stopPropagation();
            handleRepost();
          }}
          className="mx-1.5 w-[calc(100%-0.75rem)] rounded-full flex items-center gap-3 px-2.5 py-3 text-[15px] text-foreground hover:bg-secondary/60 transition-colors"
        >
          <RepostIcon className="size-5" />
          <span><FormattedMessage id="repostMenu.repost" defaultMessage="Repost" /></span>
        </button>
      )}
      <button
        onClick={(e) => {
          e.stopPropagation();
          handleQuote();
        }}
        className="mx-1.5 w-[calc(100%-0.75rem)] rounded-full flex items-center gap-3 px-2.5 py-3 text-[15px] text-foreground hover:bg-secondary/60 transition-colors"
      >
        <Quote className="size-5" />
        <span><FormattedMessage id="repostMenu.quote" defaultMessage="Quote post" /></span>
      </button>
    </div>
  );

  const trigger = typeof children === 'function' ? children(isReposted) : children;

  return (
    <>
      <Slot
        ref={triggerRef}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(e: React.MouseEvent) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
      >
        {trigger}
      </Slot>
      <AnchoredPopover
        open={open}
        onOpenChange={setOpen}
        anchorRef={triggerRef}
        className="w-48 p-0 rounded-xl overflow-hidden"
        align="start"
        side="top"
        onClick={(e) => e.stopPropagation()}
      >
        {menuContent}
      </AnchoredPopover>
    </>
  );
}
