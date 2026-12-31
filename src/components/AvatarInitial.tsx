import { useIntl } from 'react-intl';

import { personHue } from '@/lib/personHue';
import { cn } from '@/lib/utils';

/** A hat and glasses, drawn in the text color to fill an avatar. The same as Armada's. */
function AnonymousFigure({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn('size-full', className)} fill="currentColor">
      <g transform="translate(12 12) scale(1.15) translate(-12 -9.8)">
        <path d="M7.6 8.6 8.7 4.3c.2-.7.8-1 1.5-.8l1.8.5 1.8-.5c.7-.2 1.3.1 1.5.8l1.1 4.3Z" />
        <rect x="3.6" y="8.9" width="16.8" height="1.9" rx=".95" />
        <g fill="none" stroke="currentColor" strokeWidth="1.4">
          <circle cx="8.9" cy="14" r="2.1" />
          <circle cx="15.1" cy="14" r="2.1" />
          <path d="M11 13.7q1-.7 2 0" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}

interface AvatarInitialProps {
  /** What they're called. "Anonymous", as shown for someone without a name, counts as none. */
  name: string | undefined;
  /** Their Nostr pubkey or Ankh identity, which gives someone without a name a color of their own. */
  id?: string;
  /** How many letters of the name to show. */
  letters?: number;
}

/**
 * What an avatar shows without a picture, on either network: the person's
 * initial, or a figure in a hat and glasses for someone without a name. The
 * figure's color covers the avatar, over the colors of its `AvatarFallback`.
 */
export function AvatarInitial({ name, id, letters = 1 }: AvatarInitialProps) {
  const intl = useIntl();
  const shown = name?.trim();
  // Some callers' fallback name isn't translated.
  const isAnonymous = !shown || shown === 'Anonymous' || shown === intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  if (!isAnonymous) return <>{[...shown].slice(0, letters).join('').toUpperCase()}</>;
  if (!id) return <AnonymousFigure />;

  const hue = personHue(id);
  return (
    <span
      aria-hidden="true"
      className="absolute inset-0 bg-muted"
      style={{
        backgroundImage: `linear-gradient(hsl(${hue} 70% 55% / 0.28), hsl(${hue} 70% 55% / 0.28))`,
        // Some of the theme's text color keeps it clear on light themes as well as dark ones.
        color: `color-mix(in oklab, hsl(${hue} 70% 50%) 70%, hsl(var(--foreground)))`,
      }}
    >
      <AnonymousFigure />
    </span>
  );
}
