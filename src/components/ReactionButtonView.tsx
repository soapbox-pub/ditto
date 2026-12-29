import { useState, useRef, useCallback, useEffect, type ReactNode } from 'react';
import { Heart } from 'lucide-react';
import { useIntl } from 'react-intl';

import { AnchoredPopover } from '@/components/AnchoredPopover';
import { AnimatedCount } from '@/components/AnimatedCount';
import { QuickReactMenu } from '@/components/QuickReactMenu';
import { isCustomEmoji } from '@/lib/customEmoji';
import { impactLight, impactMedium } from '@/lib/haptics';
import { EASE_SPRING, prefersReducedMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';

interface ReactionButtonViewProps {
  /** Whether there's an account to react as. */
  canReact: boolean;
  /** Called instead of opening the menu when there isn't. */
  onBlocked?: () => void;
  hasReacted: boolean;
  /** The user's own reaction, drawn in place of the heart. */
  reaction?: ReactNode;
  /** Publishes a reaction. Custom emojis come as `:shortcode:` with their emoji tag. */
  onReact: (emoji: string, emojiTag?: [string, string, string]) => void;
  /** Takes the user's reaction back. */
  onUnreact: () => void;
  /** Current reaction count from stats. */
  reactionCount?: number;
  /** Optional extra class names. */
  className?: string;
  /** Show a filled heart icon instead of outline. */
  filledHeart?: boolean;
  /** Size of the heart. */
  iconClassName?: string;
}

/**
 * Send-side reaction burst: particles radiating from the icon when the user
 * reacts — small copies of the chosen emoji, or pink dots as the fallback —
 * plus a shockwave ring and a squash-and-release pop of the icon itself.
 * Deterministic geometry: evenly spaced rays at a uniform radius so the
 * burst reads as a circle, angled so no ray points straight down into the
 * card's overflow-hidden edge. The spark/halo layers detonate 90ms after
 * the icon starts its squash (see the `reaction-*` animations in the
 * tailwind config) so the whole thing lands as one percussive hit.
 */
const BURST_RADIUS = 24;
const BURST_RAY_COUNT = 8;
const BURST_RAYS = Array.from({ length: BURST_RAY_COUNT }, (_, i) => {
  const angle = (i / BURST_RAY_COUNT) * Math.PI * 2 - Math.PI / 2 + Math.PI / BURST_RAY_COUNT;
  return {
    x: Math.cos(angle) * BURST_RADIUS,
    y: Math.sin(angle) * BURST_RADIUS,
    color: i % 2 === 0 ? '#ec4899' : '#f9a8d4',
  };
});

/** Covers the 90ms detonation delay + 0.6s spark animation. */
const BURST_DURATION_MS = 800;

/**
 * The reaction button and its menu, whichever protocol the reaction goes to:
 * whoever renders it says what the user's reaction is, and publishes it.
 */
export function ReactionButtonView({
  canReact,
  onBlocked,
  hasReacted,
  reaction,
  onReact,
  onUnreact,
  reactionCount = 0,
  className,
  filledHeart = false,
  iconClassName = 'size-5',
}: ReactionButtonViewProps) {
  const intl = useIntl();
  const [menuOpen, setMenuOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const iconRef = useRef<HTMLSpanElement>(null);
  const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const justClosedRef = useRef(false);
  const pickerExpandedRef = useRef(false);

  // The count moves on tap. Publishing then counts the reaction for real
  // (see pendingStats), which changes `reactionCount` and retires the guess.
  const [countDelta, setCountDelta] = useState(0);
  const [countBase, setCountBase] = useState(reactionCount);
  if (countBase !== reactionCount) {
    setCountBase(reactionCount);
    setCountDelta(0);
  }
  // A failed publish puts the heart back, and with it the count.
  const delta = (countDelta > 0 && !hasReacted) || (countDelta < 0 && hasReacted) ? 0 : countDelta;
  const shownCount = Math.max(0, reactionCount + delta);

  // Send-side burst feedback. Triggered explicitly from the two react paths
  // (double-click ❤️ and QuickReactMenu pick) rather than by watching
  // `hasReacted`, which also flips when the relay query resolves an old
  // reaction on load. The burst echoes the chosen emoji; custom emojis
  // (`:shortcode:` image reactions) fall back to pink dots since their
  // images turn to mud at particle size.
  const [burst, setBurst] = useState<{ emoji?: string } | null>(null);
  const triggerBurst = useCallback((emoji?: string) => {
    if (prefersReducedMotion()) return;
    setBurst({ emoji: emoji && !isCustomEmoji(emoji) ? emoji : undefined });
  }, []);
  useEffect(() => {
    if (!burst) return;
    const timeout = setTimeout(() => setBurst(null), BURST_DURATION_MS);
    return () => clearTimeout(timeout);
  }, [burst]);

  const react = (emoji: string, emojiTag?: [string, string, string]) => {
    triggerBurst(emoji === '+' || emoji === '' ? '👍' : emoji);
    setCountDelta(1);
    onReact(emoji, emojiTag);
  };

  const unreact = () => {
    setCountDelta(-1);
    // A small shrink as the reaction comes off.
    if (!prefersReducedMotion()) {
      iconRef.current?.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(0.7)' }, { transform: 'scale(1)' }],
        { duration: 280, easing: EASE_SPRING },
      );
    }
    onUnreact();
  };

  // Hover only for pointers that can hover. A first tap on Android WebView
  // emits emulated enter events before the click, so opening here would let
  // the click's toggle close the menu again, leaving just a sticky-hover heart.
  const handleMouseEnter = useCallback((e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (!canReact) return;
    if (hasReacted) return;
    if (justClosedRef.current) return;
    // Clear any pending close timeout
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    setMenuOpen(true);
  }, [canReact, hasReacted]);

  const handleMouseLeave = useCallback((e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    // Don't auto-close when the full emoji picker is open
    if (pickerExpandedRef.current) return;
    // Delay closing to allow user to move to the menu
    closeTimeoutRef.current = setTimeout(() => {
      setMenuOpen(false);
    }, 150);
  }, []);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={menuOpen}
        className={cn(
          'flex items-center gap-1.5 p-2 rounded-full action-press focus:outline-none',
          'text-muted-foreground can-hover:text-pink-500 can-hover:bg-pink-500/10',
          className,
          hasReacted && 'text-pink-500',
        )}
        title={intl.formatMessage({ id: 'reactionButton.react', defaultMessage: 'React' })}
        onClick={(e) => {
          e.stopPropagation();
          if (!canReact) {
            onBlocked?.();
            return;
          }
          if (hasReacted) {
            impactLight();
            unreact();
            return;
          }
          if (justClosedRef.current) return;
          setMenuOpen((prev) => !prev);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (!canReact) return;
          if (hasReacted) return;
          impactMedium();
          setMenuOpen(false);
          react('❤️');
        }}
        onPointerEnter={handleMouseEnter}
        onPointerLeave={handleMouseLeave}
      >
        <span className="relative flex items-center justify-center">
          <span
            ref={iconRef}
            className={cn(
              'flex items-center justify-center',
              burst && 'motion-safe:animate-reaction-pop',
            )}
          >
            {filledHeart ? (
              <Heart className="size-6" fill={hasReacted ? 'currentColor' : 'none'} />
            ) : hasReacted && reaction ? reaction : (
              <Heart className={iconClassName} />
            )}
          </span>
          {burst && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 flex items-center justify-center motion-reduce:hidden"
            >
              {/* Shockwave ring */}
              <span className="absolute size-6 rounded-full border-2 border-pink-500/60 animate-reaction-halo" />
              {BURST_RAYS.map((ray, i) => (
                <span
                  key={i}
                  className={cn(
                    'absolute animate-reaction-spark select-none',
                    !burst.emoji && 'size-1.5 rounded-full',
                  )}
                  style={{
                    fontSize: burst.emoji ? 12 : undefined,
                    lineHeight: burst.emoji ? 1 : undefined,
                    backgroundColor: burst.emoji ? undefined : ray.color,
                    '--spark-x': `${ray.x}px`,
                    '--spark-y': `${ray.y}px`,
                  } as React.CSSProperties}
                >
                  {burst.emoji}
                </span>
              ))}
            </span>
          )}
        </span>
        <AnimatedCount value={shownCount} className={cn('text-sm', hasReacted && 'text-pink-500')} />
      </button>
      <AnchoredPopover
        open={menuOpen}
        onOpenChange={(open) => {
          if (open && justClosedRef.current) return;
          if (!open) pickerExpandedRef.current = false;
          setMenuOpen(open);
        }}
        anchorRef={buttonRef}
        className="w-auto p-0 border-0 bg-transparent shadow-none"
        side="top"
        align="start"
        onClick={(e) => e.stopPropagation()}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onPointerEnter={handleMouseEnter}
        onPointerLeave={handleMouseLeave}
      >
        <QuickReactMenu
          onReact={react}
          onExpandChange={(expanded) => {
            pickerExpandedRef.current = expanded;
          }}
          onClose={() => {
            pickerExpandedRef.current = false;
            justClosedRef.current = true;
            setMenuOpen(false);
            setTimeout(() => {
              justClosedRef.current = false;
            }, 300);
          }}
        />
      </AnchoredPopover>
    </>
  );
}
