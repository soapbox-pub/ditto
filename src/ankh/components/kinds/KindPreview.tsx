// What the example of each kind looks like to whoever uses it, drawn from the
// record under it. Only names, pictures and what a record points to aren't in
// it: an app fetches those.

import { Globe, KeyRound, Lock, Server } from 'lucide-react';
import { FormattedMessage } from 'react-intl';

import { cn } from '@/lib/utils';

import type { RegisteredKind } from '../../kinds/all';
import type { PlannedName } from '../../kinds/planned';
import { HEIDI, IVY, type UsedName } from '../../kinds/registry';
import { shortIdentity } from '../../lib/paths';
import { Deed, IvysArticle, IvysPost, Lantern, Name, Person, Poll, Portrait, Row, Sealed, Themed, Title, Today, Topics, type Colors } from './drawing';
import { list, text, type Drawing } from './drawingValues';
import { KIND_ICONS } from './kindIcons';
import { PlannedDrawing } from './PlannedDrawing';

const DRAWINGS: Record<UsedName, Drawing> = {
  'post': ({ body }) => (
    <>
      <Person of={HEIDI}><Today /></Person>
      <p className="text-lg">{text(body.content).split(/(#\w+)/).map((piece, i) => (i % 2 ? <span key={i} className="text-primary">{piece}</span> : piece))}</p>
    </>
  ),
  'article': ({ body }) => {
    const [first, heading] = text(body.content).split('\n\n');
    return (
      <>
        <p className="text-2xl font-bold leading-snug">{text(body.title)}</p>
        <p className="text-muted-foreground">{text(body.summary)}</p>
        <Person of={HEIDI}><Today /></Person>
        <p>{first}</p>
        <p className="font-bold">{heading.replace(/^#+ /, '')}</p>
        <Topics of={body.topics} />
      </>
    );
  },
  'comment': ({ body }) => (
    <>
      <IvysArticle />
      <div className="space-y-2 border-l-2 border-border-subtle pl-4">
        <Person of={HEIDI}><Today /></Person>
        <p>{text(body.content)}</p>
      </div>
    </>
  ),
  'reaction': ({ body }) => (
    <>
      <IvysPost />
      <div className="flex items-center gap-3">
        {list(body.reactions).map((r) => <span key={r} className="inset-well rounded-full px-3 py-1 text-lg">{r}</span>)}
        <Person of={HEIDI} />
      </div>
    </>
  ),
  'repost': () => (
    <>
      <Deed icon={KIND_ICONS.repost} by={HEIDI}><FormattedMessage id="ankh.kinds.preview.repost" defaultMessage="{name} reposted" values={{ name: <Name of={HEIDI} /> }} /></Deed>
      <IvysPost />
    </>
  ),
  'poll': () => <Poll />,
  'poll-vote': () => (
    <Poll votes={[{ id: 'heidi', voter: HEIDI, votedAt: 1, optionIds: ['0'] }, { id: 'ivy', voter: IVY, votedAt: 1, optionIds: ['2'] }]} />
  ),
  'highlight': ({ body }) => (
    <>
      <Person of={HEIDI}><Today /></Person>
      <p>{text(body.content)}</p>
      <blockquote className="border-l-4 border-primary pl-4 text-lg leading-relaxed">
        <mark className="box-decoration-clone rounded bg-primary/15 px-1 text-foreground">{text(body.passage)}</mark>
      </blockquote>
      <IvysArticle />
    </>
  ),
  'profile': ({ body }) => (
    <div className="-m-5 sm:-m-6">
      <div className="h-20 bg-gradient-to-r from-primary/60 to-primary/20" />
      <div className="space-y-2 px-5 pb-5 sm:px-6 sm:pb-6">
        <Portrait of={HEIDI} className="-mt-9 size-[4.5rem] ring-4 ring-background" />
        <p className="text-xl font-bold">{text(body.name)}</p>
        <p>{text(body.content)}</p>
        {(body.links as { url: string; title: string }[]).map((l) => <p key={l.url} className="text-sm text-primary">{l.title}</p>)}
      </div>
    </div>
  ),
  'profile-theme': ({ body }) => <Themed colors={body.colors as Colors} shape={text(body.shape)}><Title>Heidi</Title><p>Mountains, trains and signatures.</p></Themed>,
  'profile-tabs': ({ body }) => (
    <>
      <Person of={HEIDI} />
      <div className="flex gap-6 border-b border-border-subtle">{(body.tabs as { title: string }[]).map((t, i) => <span key={t.title} className={cn('pb-2 font-semibold', i ? 'text-muted-foreground' : 'border-b-2 border-primary')}>{t.title}</span>)}</div>
      <p>The night train to Vienna has a new dining car.</p>
    </>
  ),
  'user-status': ({ body }) => <div className="flex items-center gap-4"><Portrait of={HEIDI} className="size-14" /><div className="space-y-1"><Name of={HEIDI} /><p className="inset-well rounded-full px-3 py-1 text-sm">{text(body.content)}</p></div></div>,
  'follow': () => <Deed icon={KIND_ICONS.follow} by={HEIDI}><FormattedMessage id="ankh.kinds.preview.follow" defaultMessage="{name} follows {other}" values={{ name: <Name of={HEIDI} />, other: <Name of={IVY} /> }} /></Deed>,
  'nostr-link': ({ body }) => (
    <>
      <Deed icon={KIND_ICONS['nostr-link']} by={HEIDI}><FormattedMessage id="ankh.kinds.preview.nostrLink" defaultMessage="{name} is also on Nostr:" values={{ name: <Name of={HEIDI} /> }} /></Deed>
      <Row icon={Globe}><span className="block truncate">{text(body.subject)}</span></Row>
    </>
  ),
  'mute': () => (
    <>
      <Deed icon={KIND_ICONS.mute} by={HEIDI}><FormattedMessage id="ankh.kinds.preview.mute" defaultMessage="{name} muted {other}" values={{ name: <Name of={HEIDI} />, other: <Name of={IVY} /> }} /></Deed>
      <p className="flex items-center gap-2 text-sm text-muted-foreground"><Lock className="size-4" /><FormattedMessage id="ankh.kinds.preview.private" defaultMessage="Nobody else gets to know" /></p>
    </>
  ),
  'report': ({ body }) => (
    <>
      <Deed icon={KIND_ICONS.report} by={HEIDI}><FormattedMessage id="ankh.kinds.preview.report" defaultMessage="{name} reported this as {reason}" values={{ name: <Name of={HEIDI} />, reason: <strong className="font-semibold">{text(body.reason)}</strong> }} /></Deed>
      <p>{text(body.content)}</p>
      <IvysPost />
    </>
  ),
  'app': ({ body }) => (
    <div className="flex gap-4">
      <Lantern className="size-16" />
      <div className="min-w-0 space-y-1">
        <Title>{text(body.name)}</Title>
        <p>{text(body.summary)}</p>
        <p className="text-sm text-muted-foreground">{text(body.license)}</p>
      </div>
    </div>
  ),
  'signing-key': ({ body }) => (
    <>
      <Row icon={KeyRound}><code>{text(body.publicKey)}</code></Row>
      <div className="flex items-center gap-2.5"><Portrait of={HEIDI} /><p><FormattedMessage id="ankh.kinds.preview.key" defaultMessage="Signs for {name}" values={{ name: <Name of={HEIDI} /> }} /></p></div>
    </>
  ),
  'homes': ({ body }) => (
    <>
      <div className="flex items-center gap-2.5"><Portrait of={HEIDI} /><p><FormattedMessage id="ankh.kinds.preview.homes" defaultMessage="Where to find {name}" values={{ name: <Name of={HEIDI} /> }} /></p></div>
      <div className="space-y-2">{list(body.relays).map((url, i) => <Row key={url} icon={Server} side={i + 1}>{new URL(url).host}</Row>)}</div>
    </>
  ),
  'deletion': () => <Deed icon={KIND_ICONS.deletion} by={HEIDI}><FormattedMessage id="ankh.kinds.preview.deletion" defaultMessage="{name} deleted a post" values={{ name: <Name of={HEIDI} /> }} /></Deed>,
  'erasure': () => <Deed icon={KIND_ICONS.erasure} by={HEIDI}><FormattedMessage id="ankh.kinds.preview.erasure" defaultMessage="{name} erased everything they published" values={{ name: <Name of={HEIDI} /> }} /></Deed>,
  'auth': ({ body }) => (
    <>
      <Title><FormattedMessage id="ankh.kinds.preview.auth" defaultMessage="Sign in to {host}" values={{ host: new URL(text(body.url)).host }} /></Title>
      <Person of={HEIDI} />
    </>
  ),
  'connection-request': () => <Sealed><FormattedMessage id="ankh.kinds.preview.request" defaultMessage="Only whoever scans the code can open this" /></Sealed>,
  'connection-message': ({ body }) => (
    <>
      <div className="flex flex-wrap items-center gap-2 font-mono text-sm"><span className="inset-well px-2 py-1">{shortIdentity(HEIDI)}</span><span className="text-muted-foreground">→</span><span className="inset-well px-2 py-1">{shortIdentity(text(body.to))}</span></div>
      <Sealed><FormattedMessage id="ankh.kinds.preview.message" defaultMessage="Only the other program can open this" /></Sealed>
    </>
  ),
};

/** A picture of the example, not to be used: `inert` keeps its buttons from doing anything. */
export function KindPreview({ of }: { of: RegisteredKind }) {
  const Drawing = DRAWINGS[of.name as UsedName];
  return (
    <div className="bg-gradient-to-br from-primary/25 via-primary/10 to-primary/5 px-4 py-8 sm:px-10 sm:py-10">
      <div inert className="mx-auto max-w-md select-none space-y-4 overflow-hidden rounded-2xl bg-background p-5 shadow-xl shadow-black/10 sm:p-6">{of.planned ? <PlannedDrawing name={of.name as PlannedName} body={of.body} /> : <Drawing body={of.body} />}</div>
    </div>
  );
}
