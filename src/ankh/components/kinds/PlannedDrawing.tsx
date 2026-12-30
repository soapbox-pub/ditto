// What the examples of the kinds in `planned.ts` look like: a sketch of each,
// until Ditto shows real ones.

import { Gamepad2, Heart, MousePointer2, Pin, Smile, Star, StarHalf, UserRound, type LucideIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { FormattedMessage, FormattedNumber } from 'react-intl';


import { cn } from '@/lib/utils';

import type { PlannedName } from '../../kinds/planned';
import { HEIDI, IVY } from '../../kinds/registry';
import { Deed, IvysArticle, IvysPost, Lantern, Name, Person, Portrait, Quoted, Row, Sealed, Themed, Title, Today, Topics, type Colors } from './drawing';
import { list, text, type Drawing } from './drawingValues';
import { KIND_ICONS } from './kindIcons';

const HeidiName = <Name of={HEIDI} />;
const IvyName = <Name of={IVY} />;
const Strong = ({ children }: { children: ReactNode }) => <strong className="font-semibold">{children}</strong>;
const Muted = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;

// ---------------------------------------------------------------------------
// Pictures

/** Mountains at sunset, for a book about them. */
function Sunset({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" preserveAspectRatio="xMidYMid slice" className={cn('shrink-0 rounded-xl', className)} aria-hidden="true">
      <path fill="#f7a35c" d="M0 0h64v64H0z" />
      <path fill="#fcd28d" d="M0 26h64v38H0z" />
      <circle cx="41" cy="32" r="8" fill="#fff1c9" />
      <path fill="#b9738c" d="m0 44 15-17 11 12 11-9 27 21v13H0z" />
      <path fill="#54407a" d="M0 52 14 40l12 10 14-13 24 18v9H0z" />
      <path fill="#2c2f63" d="M0 58q30-10 64 2v4H0z" />
    </svg>
  );
}

/** A Blobbi, in the colors of its record. */
function Pet({ looks, className }: { looks: Record<string, string>; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('shrink-0', className)} aria-hidden="true">
      <ellipse cx="32" cy="58" rx="18" ry="3" fill="currentColor" opacity=".12" />
      <path fill={looks.color} d="M32 7c4 0 4 5 8 8 9 5 15 13 15 24 0 12-10 18-23 18S9 51 9 39c0-11 6-19 15-24 4-3 4-8 8-8z" />
      <g fill={looks.secondColor} opacity=".85"><circle cx="19" cy="28" r="3.5" /><circle cx="46" cy="25" r="2.5" /><circle cx="49" cy="46" r="3" /><circle cx="17" cy="48" r="2.5" /></g>
      <g fill={looks.eyeColor}><ellipse cx="24" cy="37" rx="3.5" ry="4.5" /><ellipse cx="40" cy="37" rx="3.5" ry="4.5" /></g>
      <g fill="#fff"><circle cx="25.2" cy="35.2" r="1.3" /><circle cx="41.2" cy="35.2" r="1.3" /></g>
      <path fill="none" stroke={looks.eyeColor} strokeWidth="1.8" strokeLinecap="round" d="M28.5 45q3.5 3 7 0" />
    </svg>
  );
}

const PEBBLE = { color: '#7db8e8', secondColor: '#cfe6f7', eyeColor: '#26415c' };

const CatFace = ({ className }: { className?: string }) => <span className={cn('text-3xl leading-none', className)}>🐱</span>;

// ---------------------------------------------------------------------------
// Pieces

/** A picture beside a title and what's under it. */
function Beside({ picture, title, children }: { picture: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      {picture}
      <div className="min-w-0 space-y-1"><p className="text-lg font-bold leading-snug">{title}</p>{children}</div>
    </div>
  );
}

const Sign = ({ icon: Icon, className }: { icon: LucideIcon; className?: string }) => (
  <span className={cn('flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary', className)}><Icon className="size-7" /></span>
);

function Meter({ label, value, max = 100 }: { label: ReactNode; value: number; max?: number }) {
  return (
    <div className="grid grid-cols-[5rem_1fr] items-center gap-3 text-sm">
      <span className="truncate text-muted-foreground">{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-secondary"><span className="block h-full rounded-full bg-primary" style={{ width: `${(100 * value) / max}%` }} /></span>
    </div>
  );
}

const OnlyFor = ({ who }: { who: string }) => <Sealed><FormattedMessage id="ankh.kinds.preview.onlyFor" defaultMessage="Only {name} can open this" values={{ name: <Name of={who} /> }} /></Sealed>;

function Stars({ rating }: { rating: number }) {
  return (
    <div className="flex gap-1 text-amber-500">
      {[1, 2, 3, 4, 5].map((n) => {
        const Icon = rating === n * 2 - 1 ? StarHalf : Star;
        return <Icon key={n} className={cn('size-6', rating >= n * 2 - 1 ? 'fill-current' : 'opacity-30')} />;
      })}
    </div>
  );
}

/** The app that a post shares, and how it stands. */
const Board = ({ children }: { children?: ReactNode }) => (
  <div className="relative mx-auto grid w-48 grid-cols-6 overflow-hidden rounded-xl" aria-hidden="true">
    {Array.from({ length: 36 }, (_, i) => {
      const dark = (Math.floor(i / 6) + i) % 2 === 1;
      return <span key={i} className={cn('flex aspect-square items-center justify-center', dark ? 'bg-primary/40' : 'bg-primary/10')}>{dark && (i < 12 || i > 25) && <span className={cn('size-4 rounded-full shadow', i < 12 ? 'bg-foreground' : 'bg-primary')} />}</span>;
    })}
    {children}
  </div>
);

// ---------------------------------------------------------------------------

const DRAWINGS: Record<PlannedName, Drawing> = {
  'quiz': ({ body }) => {
    const [question] = body.questions as { content: string; options: { content: string }[] }[];
    return (
      <>
        <Title>{text(body.title)}</Title>
        <p>{question.content}</p>
        <div className="space-y-2">{question.options.map((o) => <div key={o.content} className="inset-well flex items-center gap-3 px-4 py-3"><span className="size-4 rounded-full border-2 border-muted-foreground/50" />{o.content}</div>)}</div>
      </>
    );
  },
  'quiz-result': ({ body }) => (
    <>
      <Person of={HEIDI}><Today /></Person>
      <p>{text(body.content)}</p>
      <div className="inset-well space-y-3 p-4">
        <Muted>Which element are you?</Muted>
        <Title>{(body.outcomes as { title: string }[])[0].title}</Title>
        {(body.scores as { name: string; score: number; max: number }[]).map((s) => <Meter key={s.name} label={s.name} value={s.score} max={s.max} />)}
      </div>
    </>
  ),
  'profile-badges': () => <div className="flex flex-col items-center gap-3"><Portrait of={HEIDI} className="size-16" /><Title>Heidi</Title><Lantern className="size-9 rounded-full" /></div>,
  'profile-pins': () => (
    <>
      <Pin className="size-5 rotate-45 fill-current text-primary" />
      <Person of={HEIDI} />
      <p className="text-lg">First snow on the pass this morning.</p>
    </>
  ),
  'topic-follow': ({ body }) => <Deed icon={KIND_ICONS['topic-follow']} by={HEIDI}><FormattedMessage id="ankh.kinds.preview.follow" defaultMessage="{name} follows {other}" values={{ name: HeidiName, other: <span className="text-primary">#{text(body.topic)}</span> }} /></Deed>,
  'people-list': ({ body }) => (
    <>
      <Title>{text(body.name)}</Title>
      <p className="text-muted-foreground">{text(body.summary)}</p>
      <div className="space-y-3">{list(body.people).map((of) => <Person key={of} of={of} />)}</div>
      <Topics of={body.topics} />
    </>
  ),
  'top-8': ({ body }) => (
    <div className="grid grid-cols-4 gap-3">
      {Array.from({ length: 8 }, (_, i) => {
        const of = list(body.people)[i];
        return (
          <div key={i} className="space-y-1.5 text-center text-sm">
            {of ? <Portrait of={of} className="size-full rounded-xl" /> : <span className="inset-well flex aspect-square items-center justify-center text-muted-foreground/50"><UserRound className="size-6" /></span>}
            <p className="truncate"><span className="text-muted-foreground">{i + 1}</span> {of && <Name of={of} />}</p>
          </div>
        );
      })}
    </div>
  ),
  'love-list': () => (
    <div className="flex items-center justify-center gap-4"><Portrait of={HEIDI} className="size-16" /><Heart className="size-8 fill-current text-rose-500" /><Portrait of={IVY} className="size-16" /></div>
  ),
  'posting-streak': ({ body }) => {
    const days = Math.floor((Date.parse(text(body.end)) - Date.parse(text(body.start))) / 86_400_000) + 1;
    return <Beside picture={<Sign icon={KIND_ICONS['posting-streak']} className="bg-orange-500/10 text-orange-500" />} title={<FormattedMessage id="ankh.kinds.preview.streak" defaultMessage="{days, plural, one {# day} other {# days}} in a row" values={{ days }} />}><Person of={HEIDI} /></Beside>;
  },
  'badge': ({ body }) => <div className="flex flex-col items-center gap-3 text-center"><Lantern className="size-24 rounded-full ring-4 ring-amber-400/60" /><Title>{text(body.name)}</Title><p className="text-muted-foreground">{text(body.summary)}</p></div>,
  'badge-award': ({ body }) => (
    <>
      <Deed icon={KIND_ICONS['badge-award']} by={IVY}><FormattedMessage id="ankh.kinds.preview.award" defaultMessage="{name} got a badge from {other}" values={{ name: IvyName, other: HeidiName }} /></Deed>
      <Beside picture={<Lantern className="size-14 rounded-full" />} title="First light"><p>{text(body.content)}</p></Beside>
    </>
  ),
  'letter': ({ body }) => {
    const paper = body.paper as { color: string; emoji: string };
    const [sticker] = body.stickers as { emoji: string; x: number; y: number; angle: number }[];
    const seal = body.seal as { color: string; emblem: { text: string } };
    return (
      <div className="relative -m-5 min-h-80 overflow-hidden p-8 font-serif text-lg text-[#3b2a20] sm:-m-6 sm:p-10" style={{ background: paper.color }}>
        <div className="absolute inset-0 grid grid-cols-6 place-items-center text-xl opacity-15" aria-hidden="true">{Array.from({ length: 36 }, (_, i) => <span key={i}>{paper.emoji}</span>)}</div>
        <span className="absolute -translate-x-1/2 -translate-y-1/2 text-5xl" style={{ left: `${sticker.x / 10}%`, top: `${sticker.y / 10}%`, rotate: `${sticker.angle}deg` }}>{sticker.emoji}</span>
        <div className="relative space-y-6 pt-24"><p>{text(body.content)}</p><p>{text(body.closing)}<br />{text(body.signature)}</p></div>
        <span className="absolute bottom-8 right-8 flex size-14 items-center justify-center rounded-full text-2xl text-white/80 shadow-md ring-4 ring-black/10" style={{ background: seal.color }}>{seal.emblem.text}</span>
      </div>
    );
  },
  'review': ({ body }) => (
    <>
      <Person of={HEIDI}><Today /></Person>
      <Stars rating={Number(body.rating)} />
      <p>{text(body.content)}</p>
      <div className="embed-bubble flex items-center gap-3 rounded-xl p-3"><Sunset className="h-14 w-10 rounded" /><Strong>{(body.refs as { title: string }[])[0].title}</Strong></div>
    </>
  ),
  'rsvp': ({ body }) => (
    <>
      <Deed icon={KIND_ICONS.rsvp} by={HEIDI}><FormattedMessage id="ankh.kinds.preview.rsvp" defaultMessage="{name} is going" values={{ name: HeidiName }} /></Deed>
      <p>{text(body.content)}</p>
      <Quoted by={IVY}><Strong>Signatures and soup</Strong></Quoted>
    </>
  ),
  'payment-methods': ({ body }) => <><Person of={HEIDI} /><div className="space-y-2">{list(body.methods).map((m) => { const [type, address] = m.split(':'); return <Row key={m} icon={KIND_ICONS['payment-methods']} side={<span className="capitalize">{type}</span>}>{address}</Row>; })}</div></>,
  'tip': ({ body }) => (
    <>
      <Deed icon={KIND_ICONS.tip} by={HEIDI}><FormattedMessage id="ankh.kinds.preview.tip" defaultMessage="{name} tipped {other} {amount}" values={{ name: HeidiName, other: IvyName, amount: <Strong><FormattedNumber value={(body.paid as { amount: number }).amount / 1000} /> sats</Strong> }} /></Deed>
      <p>{text(body.content)}</p>
      <IvysArticle />
    </>
  ),
  'theme': ({ body }) => <Themed colors={body.colors as Colors}><Title>{text(body.title)}</Title><p>{text(body.summary)}</p></Themed>,
  'emoji-pack': ({ body }) => (
    <>
      <Beside picture={<Sign icon={Smile} />} title={text(body.name)}><p>{text(body.summary)}</p></Beside>
      <div className="flex gap-3">{(body.emojis as { name: string }[]).map((e, i) => <div key={e.name} className="inset-well flex flex-1 flex-col items-center gap-2 p-3 text-sm"><CatFace className={i ? 'rotate-90' : ''} /><span className="text-muted-foreground">:{e.name}:</span></div>)}</div>
    </>
  ),
  'ocarina-song': ({ body }) => (
    <>
      <Title>{text(body.title)}</Title>
      <svg viewBox="0 0 200 70" className="w-full" aria-hidden="true">
        {[15, 25, 35, 45, 55].map((y) => <path key={y} stroke="currentColor" opacity=".25" d={`M0 ${y}h200`} />)}
        {(body.notes as { midi: number; halfBeats: number }[]).map((n, i) => {
          const y = 60 - (n.midi - 71) * 2.6;
          return <g key={i} className="text-primary"><ellipse cx={45 + i * 55} cy={y} rx="7" ry="5" fill="currentColor" transform={`rotate(-20 ${45 + i * 55} ${y})`} /><path stroke="currentColor" strokeWidth="2" d={y > 35 ? `M${51 + i * 55} ${y - 2}v-28` : `M${39 + i * 55} ${y + 2}v28`} /></g>;
        })}
      </svg>
      <IvysPost />
    </>
  ),
  'tarot-reading': ({ body }) => (
    <>
      <Person of={HEIDI}><Today /></Person>
      <div className="grid grid-cols-3 gap-3">
        {(body.cards as { card: string; reversed?: boolean }[]).map((c, i) => (
          <div key={c.card} className="space-y-2 text-center text-sm">
            <span className={cn('flex aspect-[3/5] items-center justify-center rounded-xl bg-gradient-to-b from-indigo-900 to-violet-700 text-4xl ring-2 ring-inset ring-amber-300/60', c.reversed && 'rotate-180')}>{['🏮', '⭐', '🏆'][i]}</span>
            <span className="block capitalize">{c.card.replaceAll('-', ' ')}</span>
          </div>
        ))}
      </div>
    </>
  ),
  'blobbi': ({ body }) => {
    const stats = body.stats as Record<string, number>;
    return (
      <div className="flex items-center gap-5">
        <div className="space-y-1 text-center"><Pet looks={body.looks as Record<string, string>} className="size-28" /><Strong>{text(body.name)}</Strong></div>
        <div className="min-w-0 flex-1 space-y-3">{Object.values(stats).map((value, i) => <div key={i} className="flex items-center gap-2 text-sm"><span>{['🍎', '💛', '🩹', '🫧', '⚡'][i]}</span><span className="h-2 flex-1 overflow-hidden rounded-full bg-secondary"><span className="block h-full rounded-full bg-primary" style={{ width: `${value}%` }} /></span></div>)}</div>
      </div>
    );
  },
  'blobbi-keeper': ({ body }) => {
    const [room] = body.rooms as { wall: { colors: string[] } }[];
    const [a, b] = room.wall.colors;
    return (
      <div className="-m-5 sm:-m-6">
        <div className="flex h-52 flex-col" style={{ background: `repeating-linear-gradient(90deg, ${a} 0 24px, ${b} 24px 48px)` } as CSSProperties}>
          <div className="mt-auto flex items-end justify-center gap-6 bg-gradient-to-t from-[#8a5a3c] from-40% to-transparent to-40% pb-4"><span className="text-5xl">🪴</span><Pet looks={PEBBLE} className="size-24" /></div>
        </div>
        <div className="flex items-center gap-3 p-5"><Portrait of={HEIDI} />{HeidiName}<span className="ms-auto flex items-center gap-1 text-sm font-semibold"><Star className="size-4 fill-current text-amber-500" />{text(body.level)}</span></div>
      </div>
    );
  },
  'blobbi-care': () => (
    <>
      <Deed icon={KIND_ICONS['blobbi-care']} by={HEIDI}><FormattedMessage id="ankh.kinds.preview.fed" defaultMessage="{name} fed {pet}" values={{ name: HeidiName, pet: <Strong>Pebble</Strong> }} /></Deed>
      <div className="flex items-center justify-center gap-2"><span className="text-4xl">🍎</span><Pet looks={PEBBLE} className="size-24" /></div>
    </>
  ),
  'memory-card-block': ({ body }) => (
    <>
      <Beside picture={<Sign icon={KIND_ICONS['memory-card-block']} />} title={text(body.name)}><code className="text-sm">{text(body.title)}</code></Beside>
      <div className="grid grid-cols-8 gap-2" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <span key={i} className={cn('aspect-square rounded-md', i === body.block ? 'bg-primary' : 'bg-secondary')} />)}</div>
    </>
  ),
  'webxdc-app': ({ body }) => <Beside picture={<Sign icon={Gamepad2} />} title={text(body.name)}><p>{text(body.summary)}</p><Topics of={body.topics} /></Beside>,
  'webxdc-update': ({ body }) => <><Board /><div className="text-center"><Strong>{text(body.summary)}</Strong><Muted>{text(body.info)}</Muted></div></>,
  'webxdc-signal': () => <Board><span className="absolute left-[55%] top-[40%] text-foreground"><MousePointer2 className="size-5 fill-current" /><span className="ms-3 rounded bg-foreground px-1.5 py-0.5 text-xs text-background">Heidi</span></span></Board>,
  'muted-words': () => <OnlyFor who={HEIDI} />,
  'private-bookmark': () => <OnlyFor who={HEIDI} />,
  'draft': () => <OnlyFor who={HEIDI} />,
  'quick-reactions': () => <OnlyFor who={HEIDI} />,
  'ditto-settings': () => <OnlyFor who={HEIDI} />,
  'encryption-key': ({ body }) => (
    <>
      <Row icon={KIND_ICONS['encryption-key']}><code>{text(body.publicKey)}</code></Row>
      <div className="flex items-center gap-2.5"><Portrait of={HEIDI} /><p><FormattedMessage id="ankh.kinds.preview.encryptionKey" defaultMessage="Encrypts for {name}" values={{ name: HeidiName }} /></p></div>
    </>
  ),
  'wrap': () => <OnlyFor who={IVY} />,
};

export function PlannedDrawing({ name, body }: { name: PlannedName; body: Record<string, unknown> }) {
  const Drawing = DRAWINGS[name];
  return <Drawing body={body} />;
}
