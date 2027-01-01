// The buttons under a post, whichever network it's of, and wherever it's shown.

import { MessageCircle, MoreHorizontal, Zap } from 'lucide-react';
import { forwardRef, type ComponentPropsWithoutRef, type ElementType } from 'react';
import { useIntl } from 'react-intl';

import { AnimatedCount } from '@/components/AnimatedCount';
import { RepostIcon } from '@/components/icons/RepostIcon';
import { useFormatMoney } from '@/hooks/useFormatMoney';
import { impactLight } from '@/lib/haptics';
import { cn } from '@/lib/utils';

interface ActionButtonProps extends ComponentPropsWithoutRef<'button'> {
  /** Smaller on phones, where one more has to fit in the row. */
  compact?: boolean;
}

/** Takes the props and ref of a menu or dialog that it opens. */
const ActionButton = forwardRef<HTMLButtonElement, ActionButtonProps & { icon: ElementType<{ className?: string }> }>(
  ({ icon: Icon, compact, className, children, ...props }, ref) => (
    <button ref={ref} type="button" className={cn('flex items-center gap-1.5 rounded-full action-press', compact ? 'p-1.5 sm:p-2' : 'p-2', className)} {...props}>
      <Icon className={compact ? 'size-[18px] sm:size-5' : 'size-5'} />
      {children}
    </button>
  ),
);
ActionButton.displayName = 'ActionButton';

const PLAIN = 'text-muted-foreground can-hover:text-primary can-hover:bg-primary/10';

interface PressedProps extends Omit<ActionButtonProps, 'onClick'> {
  /** The tap isn't one on the post as well. */
  onPress: () => void;
}

export function ReplyButton({ count, onPress, title, ...props }: PressedProps & { count: number }) {
  const intl = useIntl();
  return (
    <ActionButton
      icon={MessageCircle}
      className={PLAIN}
      title={title ?? intl.formatMessage({ id: 'postActionBar.reply', defaultMessage: 'Reply' })}
      onClick={(e) => {
        e.stopPropagation();
        impactLight();
        onPress();
      }}
      {...props}
    >
      <AnimatedCount value={count} className="text-sm" />
    </ActionButton>
  );
}

/** Opens the menu that it's in. */
export const RepostButton = forwardRef<HTMLButtonElement, ActionButtonProps & { isReposted: boolean; /** Quotes count too. */ count: number }>(
  ({ isReposted, count, ...props }, ref) => {
    const intl = useIntl();
    return (
      <ActionButton
        ref={ref}
        icon={RepostIcon}
        className={isReposted ? 'text-accent can-hover:text-accent/80 can-hover:bg-accent/10' : 'text-muted-foreground can-hover:text-accent can-hover:bg-accent/10'}
        title={isReposted
          ? intl.formatMessage({ id: 'postActionBar.undoRepost', defaultMessage: 'Undo repost' })
          : intl.formatMessage({ id: 'postActionBar.repost', defaultMessage: 'Repost' })}
        {...props}
      >
        <AnimatedCount value={count} className="text-sm" />
      </ActionButton>
    );
  },
);
RepostButton.displayName = 'RepostButton';

/** Opens the dialog that it's in. */
export const ZapButton = forwardRef<HTMLButtonElement, ActionButtonProps & { /** In sats. */ amount: number }>(
  ({ amount, ...props }, ref) => {
    const intl = useIntl();
    const { format } = useFormatMoney();
    return (
      <ActionButton
        ref={ref}
        icon={Zap}
        className="text-muted-foreground can-hover:text-amber-500 can-hover:bg-amber-500/10"
        title={intl.formatMessage({ id: 'postActionBar.zap', defaultMessage: 'Zap' })}
        {...props}
      >
        <AnimatedCount value={amount} format={(n) => format(n, { layout: 'compact' })} className="text-sm" />
      </ActionButton>
    );
  },
);
ZapButton.displayName = 'ZapButton';

export function MoreButton({ onPress, ...props }: PressedProps) {
  const intl = useIntl();
  return (
    <ActionButton
      icon={MoreHorizontal}
      className={PLAIN}
      title={intl.formatMessage({ id: 'postActionBar.more', defaultMessage: 'More' })}
      onClick={(e) => {
        e.stopPropagation();
        onPress();
      }}
      {...props}
    />
  );
}
