// The top of the pages about kinds: a flower in the theme's colors, with the
// kind's own sign in the middle of it.

import type { ComponentType, ReactNode } from 'react';
import { useId } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

/** From the outside in: petals, how long and wide each is, how far the ring is turned, and its two colors. */
const RINGS = [
  { petals: 12, length: 300, width: 82, turn: 15, tip: 'color-mix(in srgb, hsl(var(--primary)) 70%, #ff7ab8)', base: 'color-mix(in srgb, hsl(var(--primary)) 25%, hsl(var(--background)))' },
  { petals: 12, length: 236, width: 66, turn: 0, tip: 'color-mix(in srgb, hsl(var(--primary)) 45%, #ffb36b)', base: 'color-mix(in srgb, hsl(var(--primary)) 45%, hsl(var(--background)))' },
  { petals: 12, length: 172, width: 50, turn: 15, tip: 'color-mix(in srgb, hsl(var(--primary)) 85%, white)', base: 'color-mix(in srgb, hsl(var(--primary)) 40%, hsl(var(--background)))' },
  { petals: 10, length: 112, width: 38, turn: 0, tip: 'color-mix(in srgb, hsl(var(--primary)) 35%, #ffd9a0)', base: 'color-mix(in srgb, hsl(var(--primary)) 80%, hsl(var(--background)))' },
];

const petal = (length: number, width: number) =>
  `M0 0C${width * 0.35} ${-length * 0.2} ${width} ${-length * 0.62} 0 ${-length}C${-width} ${-length * 0.62} ${-width * 0.35} ${-length * 0.2} 0 0Z`;

function Flower({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="-300 -300 600 600" className={className} aria-hidden="true">
      <defs>
        {RINGS.map(({ length, tip, base }, i) => (
          <linearGradient key={length} id={`${id}${i}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={-length}>
            <stop offset="0.2" style={{ stopColor: base }} />
            <stop offset="1" style={{ stopColor: tip }} />
          </linearGradient>
        ))}
        <radialGradient id={`${id}middle`}>
          <stop offset="0.35" style={{ stopColor: 'hsl(var(--background))' }} stopOpacity="0.85" />
          <stop offset="1" style={{ stopColor: 'hsl(var(--background))' }} stopOpacity="0" />
        </radialGradient>
      </defs>
      {RINGS.map(({ petals, length, width, turn }, i) => (
        <g key={length} fill={`url(#${id}${i})`} style={{ stroke: 'hsl(var(--background))' }} strokeOpacity="0.45" strokeWidth="1.5">
          {Array.from({ length: petals }, (_, n) => (
            <g key={n} transform={`rotate(${turn + (n * 360) / petals})`}>
              <path d={petal(length, width)} />
              <path d={`M0 ${-length * 0.3}V${-length * 0.86}`} style={{ stroke: 'white' }} strokeOpacity="0.16" />
            </g>
          ))}
        </g>
      ))}
      <circle r="92" fill={`url(#${id}middle)`} />
    </svg>
  );
}

interface KindHeroProps {
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  /** What the page is part of, and the way back there. */
  parent: ReactNode;
  parentPath: string;
  title: ReactNode;
  children: ReactNode;
}

export function KindHero({ icon: Icon, parent, parentPath, title, children }: KindHeroProps) {
  return (
    <header className="relative isolate overflow-hidden px-4 pb-10 pt-6 sm:px-6 sm:pt-10">
      {/* Centered on the sign. It fades toward the words, and into the page. */}
      <div
        className="pointer-events-none absolute right-16 top-24 -z-10 size-[30rem] -translate-y-1/2 translate-x-1/2 sm:right-28 sm:top-36 sm:size-[42rem]"
        style={{ maskImage: 'radial-gradient(closest-side, black 35%, rgb(0 0 0 / 0.35) 65%, transparent)', WebkitMaskImage: 'radial-gradient(closest-side, black 35%, rgb(0 0 0 / 0.35) 65%, transparent)' }}
      >
        <Flower className="size-full" />
      </div>
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-background from-30% via-background/70 via-55% to-transparent" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-32 bg-gradient-to-t from-background to-transparent" />
      <Icon className="absolute right-16 top-24 size-12 -translate-y-1/2 translate-x-1/2 text-foreground sm:right-28 sm:top-36 sm:size-16" strokeWidth={1.5} />

      <div className="pr-28 sm:pr-52">
        <Link to={parentPath} className="-ml-1 inline-flex items-center gap-1.5 rounded-full px-1 py-1 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
          {parent}
        </Link>
        <h1 className="mt-3 flex min-h-20 items-center text-balance text-4xl font-bold leading-tight tracking-tight sm:min-h-24 sm:text-5xl sm:leading-tight">{title}</h1>
      </div>
      <div className="relative mt-3 space-y-4 sm:max-w-md">{children}</div>
    </header>
  );
}
