import { Eye, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** How a line under a cover's title is set. */
export const COVER_DETAIL = 'text-xs text-muted-foreground leading-relaxed';

interface RevealCoverProps {
  icon: LucideIcon;
  title: ReactNode;
  /** Why it's covered, in lines set as `COVER_DETAIL`. */
  details?: ReactNode;
  /** What the button says. */
  label: ReactNode;
  onReveal: () => void;
  /** Blurred shapes behind it, which give it its height. */
  children: ReactNode;
  className?: string;
}

/**
 * Stands for something that's hidden until the viewer asks for it. What it
 * stands for isn't mounted meanwhile, so none of it is fetched.
 */
export function RevealCover({ icon: Icon, title, details, label, onReveal, children, className }: RevealCoverProps) {
  return (
    <div className={cn('relative mt-2 rounded-xl overflow-hidden', className)}>
      <div className="bg-muted/40 blur-lg select-none" aria-hidden>{children}</div>

      {/* Centered overlay, over the shapes */}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-4 text-center">
        <div className="flex items-center justify-center size-10 rounded-full bg-background/80 shadow-sm backdrop-blur-sm">
          <Icon className="size-5 text-muted-foreground" />
        </div>
        <div className="space-y-1 max-w-xs">
          <p className="text-sm font-medium text-foreground">{title}</p>
          {details}
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5 mt-0.5 rounded-full px-5 bg-background/80 backdrop-blur-sm"
          onClick={(e) => {
            e.stopPropagation();
            onReveal();
          }}
        >
          <Eye className="size-3.5" />
          {label}
        </Button>
      </div>
    </div>
  );
}
