// What the drawings of the examples of kinds are made of.

import { Lock, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { FormattedDate } from 'react-intl';

import { PollView, type PollVote, type VoterAvatarProps } from '@/components/PollView';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

import { HEIDI, IVY } from '../../kinds/registry';
import { list } from './drawingValues';

// ---------------------------------------------------------------------------
// The people of the examples, and what they wrote

const NAMES: Record<string, string> = { [HEIDI]: 'Heidi', [IVY]: 'Ivy' };

/** Their pictures are upstream's, from its site (`site/src/explain/preview.ts`). */
export function Portrait({ of, className }: { of: string; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('size-8 shrink-0 rounded-full', className)} aria-hidden="true">
      {of === HEIDI ? (
        <>
          <path fill="#8fc5ee" d="M0 0h64v64H0z" />
          <path fill="#5d76a8" d="M0 42 17 14l13 20L46 12l18 28v24H0z" />
          <path fill="#fff" d="m17 14-6 10 4-2 3 3 4-3zM46 12l-7 10 5-2 3 3 5-2z" />
          <path fill="#5a3420" d="M18 50V34a14 14 0 0 1 28 0v16z" />
          <path fill="#e8b48f" d="M28 40h8v11h-8z" />
          <ellipse cx="32" cy="35" rx="9" ry="10.5" fill="#f3c8a6" />
          <path fill="#5a3420" d="M22 34c1-9 6-11 11-11 6 0 9 4 9 11-5-1-9-3-11-7-1 4-4 6-9 7z" />
          <path fill="#cf3a1c" d="M9 64c1-12 10-16 19-16 1 3 7 3 8 0 9 0 18 4 19 16z" />
          <path fill="none" stroke="#5a3420" strokeWidth="1.6" strokeLinecap="round" d="M28.5 35.5v.6M35.5 35.5v.6M29 40.5c2 1.7 4 1.7 6 0" />
        </>
      ) : (
        <>
          <path fill="#cfe8c4" d="M0 0h64v64H0z" />
          <path fill="#1f7a4d" d="m32 8 7 13 15-3-5 14 7 11-16 1-8 12-8-12-16-1 7-11-5-14 15 3z" />
          <path fill="none" stroke="#cfe8c4" strokeWidth="2" strokeLinecap="round" d="M32 18v42M32 42 18 26M32 42l14-16" />
        </>
      )}
    </svg>
  );
}

export function Lantern({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('shrink-0 rounded-2xl', className)} aria-hidden="true">
      <path fill="#1d2140" d="M0 0h64v64H0z" />
      <circle cx="32" cy="36" r="22" fill="#f0ac24" opacity=".25" />
      <path fill="none" stroke="#e8e2d0" strokeWidth="3" d="M24 18a8 8 0 0 1 16 0" />
      <path fill="#e8e2d0" d="M22 18h20l3 6H19zM19 50h26v5H19z" />
      <path fill="#ffe3a0" d="M22 24h20v26H22z" />
      <path fill="#ea7a1c" d="M32 29c5 6 7 9 7 13a7 7 0 0 1-14 0c0-4 2-7 7-13z" />
      <path fill="#fff1c9" d="M32 38c2 3 3 4 3 6a3 3 0 0 1-6 0c0-2 1-3 3-6z" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// What drawings are made of


export const Name = ({ of }: { of: string }) => <strong className="font-semibold">{NAMES[of]}</strong>;

export function Person({ of, children }: { of: string; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      <Portrait of={of} />
      <span><Name of={of} /></span>
      {children && <span className="text-sm text-muted-foreground">{children}</span>}
    </div>
  );
}

export const Today = () => <FormattedDate value="2026-12-28T12:00:00.000Z" day="numeric" month="short" timeZone="UTC" />;

/** Something else that the record points to. */
export function Quoted({ by, children }: { by: string; children: ReactNode }) {
  return (
    <div className="embed-bubble space-y-2 rounded-xl p-3">
      <div className="flex items-center gap-2 text-sm"><Portrait of={by} className="size-5" /><Name of={by} /></div>
      <div>{children}</div>
    </div>
  );
}

export const IvysPost = () => <Quoted by={IVY}>How big is a post-quantum signature?</Quoted>;
export const IvysArticle = () => <Quoted by={IVY}><strong className="font-semibold">Why Ankh uses Falcon</strong></Quoted>;

const Topic = ({ children }: { children: string }) => <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-sm text-primary">#{children}</span>;
export const Topics = ({ of }: { of: unknown }) => <div className="flex flex-wrap gap-2">{list(of).map((t) => <Topic key={t}>{t}</Topic>)}</div>;

/** Someone doing something: a sign, and a sentence with their name. */
export function Deed({ icon: Icon, by, children }: { icon: LucideIcon; by: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="inset-well flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground"><Icon className="size-4" /></span>
      <Portrait of={by} />
      <p className="min-w-0">{children}</p>
    </div>
  );
}

export function Row({ icon: Icon, children, side }: { icon: LucideIcon; children: ReactNode; side?: ReactNode }) {
  return (
    <div className="inset-well flex items-center gap-3 px-3 py-2.5 text-sm">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {side && <span className="shrink-0 text-muted-foreground">{side}</span>}
    </div>
  );
}

export function Sealed({ children }: { children: ReactNode }) {
  return (
    <div className="inset-well space-y-3 p-4">
      <div className="space-y-2" aria-hidden="true">
        {['w-full', 'w-11/12', 'w-2/3'].map((w) => <div key={w} className={cn('h-2 rounded-full bg-muted-foreground/25', w)} />)}
      </div>
      <p className="flex items-center gap-2 text-sm text-muted-foreground"><Lock className="size-4 shrink-0" /><span>{children}</span></p>
    </div>
  );
}

export const Title = ({ children }: { children: ReactNode }) => <p className="text-xl font-bold leading-snug">{children}</p>;

/** A poll as people see it anywhere in Ditto. */
export function Poll({ votes = [] }: { votes?: PollVote[] }) {
  return (
    <PollView
      question="Which signature would you use for a chat app?"
      options={['Falcon-512', 'ML-DSA-44', 'Whatever is smallest'].map((label, i) => ({ id: String(i), text: label, images: [] }))}
      multiple={false}
      ended={false}
      votes={votes}
      me={HEIDI}
      canVote
      onVote={() => {}}
      VoterAvatar={PollPortrait}
      VoterRow={() => null}
    />
  );
}

function PollPortrait({ voter, className, style, children }: VoterAvatarProps) {
  return <span className={cn('relative block overflow-hidden rounded-full', className)} style={style}><Portrait of={voter} className="size-full" />{children}</span>;
}

export type Colors = Record<'background' | 'text' | 'primary', string>;

/** A page in the colors of a theme. */
export function Themed({ colors, shape, children }: { colors: Colors; shape?: string; children: ReactNode }) {
  return (
    <div className="-m-5 space-y-3 p-5 sm:-m-6 sm:p-6" style={{ background: colors.background, color: colors.text }}>
      <div className="-mx-5 -mt-5 h-20 sm:-mx-6 sm:-mt-6" style={{ background: `linear-gradient(100deg, ${colors.primary}, ${colors.background})` }} />
      {shape
        ? <Avatar shape={shape} className="-mt-12 size-[4.5rem]"><AvatarFallback className="bg-transparent"><Portrait of={HEIDI} className="size-full rounded-none" /></AvatarFallback></Avatar>
        : <Portrait of={HEIDI} className="-mt-12 size-[4.5rem]" />}
      {children}
      <div className="flex gap-2" aria-hidden="true">
        <span className="h-8 w-24 rounded-full" style={{ background: colors.primary }} />
        <span className="h-8 w-16 rounded-full opacity-25" style={{ background: colors.text }} />
      </div>
    </div>
  );
}
