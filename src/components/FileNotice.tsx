import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export interface FileNoticeProps {
  icon: LucideIcon;
  /** Why the file isn't there. */
  text: ReactNode;
  /** Whether it's about to be. */
  pending?: boolean;
  /**
   * Stretch to fill a positioned parent instead of flowing as a block. Use for
   * gallery tiles and lightbox slots, which size themselves.
   */
  fill?: boolean;
  className?: string;
  /** What can be done about it. */
  children?: ReactNode;
}

/** Stand-in for an attachment that isn't showing its contents. */
export function FileNotice({ icon: Icon, text, pending, fill, className, children }: FileNoticeProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2 bg-muted/50 text-muted-foreground',
        fill
          ? 'absolute inset-0 p-4'
          : 'my-2 min-h-32 rounded-xl border border-dashed border-border px-6 py-8',
        className,
      )}
    >
      <Icon className={cn('size-5 shrink-0', pending && 'motion-safe:animate-pulse')} aria-hidden />
      <p className="text-sm text-center text-balance">{text}</p>
      {children}
    </div>
  );
}
