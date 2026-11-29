import type { ReactNode } from 'react';
import { ChevronDown, Wrench } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Building blocks for Ditto's action sheets — the post menu, the profile menu,
 * and anything else that opens from a "…" button. Open with whatever the menu
 * is about, run flush to the sheet's top and sides (see `FLUSH_TOP_BUBBLE`),
 * then a row of round quick actions, groups of rows split by inset dividers,
 * an "Advanced" fold and a Close button.
 */

interface MenuItemProps {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  destructive?: boolean;
}

/** A full-width row with an icon and a label. */
export function MenuItem({ icon, label, onClick, destructive }: MenuItemProps) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        'mx-2 flex w-[calc(100%-1rem)] items-center gap-4 rounded-full px-3 py-3 text-[15px] transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:bg-secondary/60',
        destructive ? 'text-destructive' : 'text-muted-foreground',
      )}
    >
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0 truncate">{label}</span>
    </button>
  );
}

interface QuickActionProps {
  icon: ReactNode;
  label: string;
  /** Spoken instead of `label` when the visible label names a state, or is shortened. */
  ariaLabel?: string;
  /** Filled with the primary colour while the action is on (e.g. bookmarked). */
  active?: boolean;
  onClick: () => void;
}

/** A round icon button with its label underneath, for a menu's top row. */
export function QuickAction({ icon, label, ariaLabel, active, onClick }: QuickActionProps) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={active}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        'group flex w-20 flex-col items-center gap-1.5 text-xs focus-visible:outline-none',
        active ? 'text-primary' : 'text-muted-foreground',
      )}
    >
      <span
        className={cn(
          'flex size-12 items-center justify-center rounded-full transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring',
          active
            ? 'bg-primary text-primary-foreground group-hover:bg-primary/90'
            : 'bg-secondary group-hover:bg-secondary/70',
        )}
      >
        {icon}
      </span>
      {/* Up to two lines, so a longer label ("Write a letter") reads whole. */}
      <span className="max-w-full line-clamp-2 text-center leading-tight break-words">{label}</span>
    </button>
  );
}

/** The row of {@link QuickAction}s under a menu's header. */
export function QuickActions({ children }: { children: ReactNode }) {
  return <div className="flex items-start justify-evenly gap-2 px-4 pb-4">{children}</div>;
}

/**
 * Splits the menu's groups. With a label, the label breaks the line
 * ("— YOUR FEED ———") and names the group below; without one it's a plain
 * line inset from the menu's edges.
 */
export function MenuDivider({ label, uppercase, className }: { label?: string; uppercase?: boolean; className?: string }) {
  if (!label) return <div role="separator" className={cn('mx-5 h-px bg-border-subtle', className)} />;
  return (
    <div role="separator" aria-label={label} className="flex items-center gap-2.5 px-5 pt-3 pb-1">
      <span className="h-px w-3 shrink-0 bg-border-subtle" />
      <span
        className={cn(
          'min-w-0 truncate text-xs font-semibold text-muted-foreground',
          uppercase && 'uppercase tracking-wide',
        )}
      >
        {label}
      </span>
      <span className="h-px flex-1 bg-border-subtle" />
    </div>
  );
}

interface MenuAdvancedProps {
  label: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

/** Developer-ish tools, folded away under a row until asked for. */
export function MenuAdvanced({ label, open, onOpenChange, children }: MenuAdvancedProps) {
  return (
    <div className="py-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          onOpenChange(!open);
        }}
        className="mx-2 flex w-[calc(100%-1rem)] items-center gap-4 rounded-full px-3 py-3 text-[15px] text-muted-foreground transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:bg-secondary/60"
      >
        <Wrench className="size-5 shrink-0" />
        <span className="min-w-0 truncate">{label}</span>
        <ChevronDown className={cn('ml-auto size-4 shrink-0 opacity-70 motion-safe:transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="pb-1 [&>button]:pl-12 [&>button]:py-2.5 [&>button]:text-sm">
          {children}
        </div>
      )}
    </div>
  );
}

/** The full-width Close button at the bottom of a menu. */
export function MenuCloseButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <div className="py-1">
      <Button
        variant="ghost"
        className="mx-2 h-auto w-[calc(100%-1rem)] rounded-full py-3 text-[15px] font-medium text-muted-foreground can-hover:bg-secondary/60"
        onClick={onClick}
      >
        {children}
      </Button>
    </div>
  );
}
