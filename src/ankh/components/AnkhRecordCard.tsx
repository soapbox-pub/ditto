// Ankh records as rows of a feed, as quotes, and in full. Each kind that people
// read has a body of its own; any other shows what it says of itself.

import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { AlertTriangle } from 'lucide-react';
import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router-dom';

import { EmbeddedCardFrame } from '@/components/EmbeddedCardShell';
import { EmbeddedNaddr } from '@/components/EmbeddedNaddr';
import { EmbeddedNote } from '@/components/EmbeddedNote';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ProfilePreview } from '@/components/ExternalContentHeader';
import { RepostIcon } from '@/components/icons/RepostIcon';
import { NoteCard } from '@/components/NoteCard';
import { ReplyContext } from '@/components/ReplyContext';
import { Skeleton } from '@/components/ui/skeleton';
import { useAddrEvent, useEvent } from '@/hooks/useEvent';
import { useMuteFilter } from '@/hooks/useMuteFilter';
import { useOpenPost } from '@/hooks/useOpenPost';
import { formatFullDate } from '@/lib/formatFullDate';
import { formatNumber } from '@/lib/formatNumber';
import { timeAgo } from '@/lib/timeAgo';
import { cn } from '@/lib/utils';

import type { AnkhFeedItem } from '../hooks/useAnkhFeed';
import { useAnkhMuteFilter } from '../hooks/useAnkhMuteFilter';
import { useAnkhProfile, useAnkhRecord } from '../hooks/useAnkhRecords';
import { useNostrVersion } from '../hooks/useNostrCopies';
import { useRecordStats } from '../hooks/useRecordStats';
import { asArticle, asComment, asPoll, asProfile, asReaction, asRepost, asText, hintsFor, kindName, refsOf, sharedOf, timeOf, type RefBody, type TextBody } from '../lib/bodies';
import { ankhPath } from '../lib/paths';
import { nostrTargetOf, type NostrTarget } from '../lib/subject';
import { AnkhActionBar } from './AnkhActionBar';
import { AnkhEmoji } from './AnkhEmoji';
import { AnkhMediaScope, AnkhWarning, useAnkhWarning } from './AnkhGate';
import { AnkhLabels } from './AnkhLabels';
import { AnkhMedia } from './AnkhMedia';
import { AnkhAvatarLink, AnkhName, AnkhPersonRow } from './AnkhPerson';
import { AnkhPicture } from './AnkhPicture';
import { AnkhPoll } from './AnkhPoll';
import { AnkhReactionEmoji } from './AnkhReactionButton';
import { AnkhReplyContext } from './AnkhReplyContext';
import { AnkhLink, AnkhText } from './AnkhText';

const AnkhArticle = lazy(() => import('./AnkhArticle').then((m) => ({ default: m.AnkhArticle })));

/** How tall a post in a feed may be before it's folded. */
const FOLD_PX = 400;
/** More text than fits above the fold isn't drawn until it's opened. */
const FOLDED_CHARACTERS = 2000;
/** How many of a pack's emoji its card shows. */
const MOST_EMOJIS = 24;

function When({ record }: { record: AnkhRecord }) {
  const intl = useIntl();
  const edited = record.updated !== undefined && record.updated !== record.published;
  return (
    <Link to={ankhPath(uriOf(record)) ?? '#'} onClick={(e) => e.stopPropagation()} title={intl.formatDate(record.published, { dateStyle: 'long', timeStyle: 'short' })} className="shrink-0 can-hover:underline whitespace-nowrap">
      {timeAgo(Math.floor(timeOf(record) / 1000), intl)}
      {edited && <> · <FormattedMessage id="ankh.card.edited" defaultMessage="edited" /></>}
    </Link>
  );
}

/** Who wrote it, and when. */
function AuthorInfo({ record }: { record: AnkhRecord }) {
  const { profile, isLoading } = useAnkhProfile(record.author);
  if (isLoading) return <div className="min-w-0 min-h-[42px] flex flex-col justify-center space-y-1.5"><Skeleton className="h-4 w-28" /><Skeleton className="h-3 w-36" /></div>;
  return (
    <div className="min-w-0 flex-1 min-h-[42px] flex flex-col justify-center">
      <div className="flex items-center gap-1.5">
        <AnkhName identity={record.author} className="font-bold text-[15px]" />
        <AnkhLabels of={profile.labels} />
      </div>
      <div className="flex items-center gap-1 text-sm text-muted-foreground min-w-0 pr-2"><When record={record} /><AnkhLabels of={record.body.labels} /></div>
    </div>
  );
}

/** Something on Nostr, or anywhere else, that a record names, in its own network's card. */
function Elsewhere({ uri, className, full }: { uri: string; className?: string; full?: boolean }) {
  const target = nostrTargetOf(uri);
  switch (target?.type) {
    case 'person': return <div className={cn('embed-bubble rounded-2xl overflow-hidden', className)}><ProfilePreview pubkey={target.pubkey} /></div>;
    case 'event': return <EmbeddedNote eventId={target.id} className={className} fullContent={full} />;
    case 'addr': return <EmbeddedNaddr addr={target.addr} className={className} />;
    default: return <p className={cn('text-sm truncate', className)}><AnkhLink uri={uri}>{uri}</AnkhLink></p>;
  }
}

/** Shows what another record names, or that it isn't there. */
export function AnkhQuote({ uri, hints, className, full, by }: { uri: string; hints?: string[]; className?: string; /** Not cut short. */ full?: boolean; /** Who quotes it. */ by?: string }) {
  const { data: record, isLoading } = useAnkhRecord(uri, hints);
  const isMuted = useAnkhMuteFilter(useMemo(() => (record ? [record] : []), [record]));
  const warning = useAnkhWarning(record);
  if (!uri.startsWith('ankh:')) return <Elsewhere uri={uri} className={className} full={full} />;
  if (warning?.policy === 'hide') return null;
  if (isLoading) return <Skeleton className={cn('h-24 rounded-2xl', className)} />;
  if (!record || isMuted(record)) {
    return (
      <div className={cn('embed-bubble rounded-2xl p-3 text-sm text-muted-foreground', className)}>
        {record ? <FormattedMessage id="ankh.card.mutedQuote" defaultMessage="Something you muted" /> : <FormattedMessage id="ankh.card.missing" defaultMessage="This isn't on your relays, or was deleted." />}
      </div>
    );
  }
  // A post that asks its author's own poll is the poll, as far as anyone reading it cares.
  if (record.author === by && asPoll(record)) return <Body record={record} />;
  return (
    <EmbeddedCardFrame
      to={ankhPath(uri) ?? '#'}
      createdAt={Math.floor(timeOf(record) / 1000)}
      className={className}
      author={(
        <>
          <AnkhAvatarLink identity={record.author} className="size-5 text-[10px]" />
          <AnkhName identity={record.author} className="text-sm font-semibold min-w-0" />
        </>
      )}
    >
      <div
        className={cn(!full && !asPoll(record) && 'max-h-72 overflow-hidden')}
        // What does something of its own in it doesn't open it.
        onClick={(e) => isControl(e) && e.stopPropagation()}
      >
        <Body record={record} quoted />
      </div>
    </EmbeddedCardFrame>
  );
}

/** A web page's preview, as its author's app wrote it (upstream's kinds/fields.md#previews). */
function Preview({ page }: { page: RefBody }) {
  let host: string;
  try {
    host = new URL(page.uri).host;
  } catch {
    return null;
  }
  return (
    <AnkhLink uri={page.uri} className="embed-bubble mt-2 block overflow-hidden rounded-2xl hover:bg-secondary/70 transition-colors">
      {page.image && <AnkhPicture gated picture={page.image} maxHeight="16rem" className="w-full" />}
      <span className="block p-3">
        <span className="block text-xs text-muted-foreground">{host}</span>
        <span className="block font-semibold text-sm">{page.title}</span>
        {page.summary && <span className="block text-sm text-muted-foreground line-clamp-2">{page.summary}</span>}
      </span>
    </AnkhLink>
  );
}

function previewOf(record: AnkhRecord, text: TextBody): RefBody | undefined {
  const refs = refsOf(record);
  const titled = (uri: string | undefined) => refs.find((r) => r.uri === uri && r.title && r.uri.startsWith('https://'));
  if (text.quote) return titled(text.quote);
  const facets = Array.isArray(record.body.facets) ? (record.body.facets as { feature?: { variant?: string; uri?: string } }[]) : [];
  for (const { feature } of facets) {
    const page = feature?.variant === 'link' ? titled(feature.uri) : undefined;
    if (page) return page;
  }
  return undefined;
}

/** Folds what's too tall for a feed. */
function Fold({ long, children }: { long: boolean; children: (open: boolean) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const inner = box.current?.firstElementChild;
    if (!inner) return;
    const observer = new ResizeObserver(() => setTall(inner.clientHeight > FOLD_PX));
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);
  const folds = tall || long;
  return (
    <>
      <div ref={box} className="relative overflow-hidden" style={folds && !open ? { maxHeight: FOLD_PX } : undefined}>
        <div>{children(open)}</div>
        {folds && !open && <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-background to-transparent pointer-events-none" />}
      </div>
      {folds && (
        <button
          type="button"
          className="mt-1 text-sm text-primary can-hover:underline"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(!open);
          }}
        >
          {open ? <FormattedMessage id="noteCard.showLess" defaultMessage="Show less" /> : <FormattedMessage id="noteCard.readMore" defaultMessage="Read more" />}
        </button>
      )}
    </>
  );
}

function TextRecord({ record, text, quoted, full }: { record: AnkhRecord; text: TextBody; quoted?: boolean; full?: boolean }) {
  const page = previewOf(record, text);
  const long = text.content.length > FOLDED_CHARACTERS;
  const words = (open: boolean) => (
    <AnkhText body={record.body} most={full || open ? undefined : FOLDED_CHARACTERS} className={cn(quoted ? 'text-sm' : 'text-[15px] leading-relaxed')} />
  );
  return (
    <AnkhWarning record={record} quoted={quoted}>
      {text.content && <div className={cn('break-words overflow-hidden', !quoted && (full ? 'mt-3' : 'mt-2'))}>{full || quoted ? words(false) : <Fold long={long}>{words}</Fold>}</div>}
      {text.media && text.media.length > 0 && <AnkhMedia media={text.media} by={record.author} quoted={quoted} />}
      {page && <Preview page={page} />}
      {text.quote && !page && (quoted
        // One quote deep is enough: the rest is a click away.
        ? <p className="mt-1.5 text-sm"><AnkhLink uri={text.quote}><FormattedMessage id="ankh.card.quotes" defaultMessage="Quotes something" /></AnkhLink></p>
        : <AnkhQuote uri={text.quote} hints={hintsFor(record, text.quote)} by={record.author} className="mt-2" />)}
    </AnkhWarning>
  );
}

/** What a record of a kind without a card says, by the fields that kinds share. */
function OtherRecord({ record, quoted }: { record: AnkhRecord; quoted?: boolean }) {
  const of = sharedOf(record);
  const name = of.title ?? of.name;
  const words = of.summary ?? of.content;
  const about = of.quote ?? of.subject;
  return (
    <AnkhWarning record={record} quoted={quoted}>
      <div className="object-card mt-2 overflow-hidden">
        {of.image && <AnkhPicture gated picture={of.image} maxHeight="16rem" className="w-full" />}
        <div className="p-3 space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{kindName(record.kind)?.replaceAll('-', ' ') ?? <FormattedMessage id="ankh.card.unknownKind" defaultMessage="A kind of record that Ditto doesn't know" />}</p>
          {of.icon && <AnkhPicture gated picture={of.icon} className="size-16 rounded-xl" />}
          {name && <p dir="auto" className="font-semibold">{name}</p>}
          {of.passage && <blockquote dir="auto" className="border-l-2 border-primary pl-3 whitespace-pre-wrap break-words line-clamp-6">{of.passage}</blockquote>}
          {words && <p dir="auto" className="text-sm whitespace-pre-wrap break-words line-clamp-6">{words}</p>}
          {of.emojis && of.emojis.length > 0 && <div className="flex flex-wrap gap-2 pt-1">{of.emojis.slice(0, MOST_EMOJIS).map((e) => <AnkhEmoji key={e.cid} emoji={e} className="size-8 object-contain" />)}</div>}
          {of.media.length > 0 && <AnkhMedia media={of.media} by={record.author} quoted={quoted} />}
          {about && <p className="text-sm truncate"><AnkhLink uri={about}>{about}</AnkhLink></p>}
        </div>
      </div>
    </AnkhWarning>
  );
}

/** What a record says, by its kind. */
function Body(props: { record: AnkhRecord; quoted?: boolean; full?: boolean }) {
  return <AnkhMediaScope record={props.record}><BodyOfKind {...props} /></AnkhMediaScope>;
}

function BodyOfKind({ record, quoted, full }: { record: AnkhRecord; quoted?: boolean; full?: boolean }) {
  const text = asText(record);
  if (text) return <TextRecord record={record} text={text} quoted={quoted} full={full} />;

  const article = asArticle(record);
  if (article) {
    if (full) return <Suspense fallback={<Skeleton className="mt-4 h-64 rounded-2xl" />}><AnkhWarning record={record}><AnkhArticle record={record} article={article} /></AnkhWarning></Suspense>;
    return (
      <AnkhWarning record={record} quoted={quoted}>
        <div className={cn('mt-2', !quoted && 'object-card')}>
          {article.image && <AnkhPicture gated picture={article.image} maxHeight="16rem" className="w-full" />}
          <div className={cn(!quoted && 'p-3', 'space-y-1')}>
            <h3 dir="auto" className="font-bold leading-snug">{article.title}</h3>
            <p dir="auto" className="text-sm text-muted-foreground line-clamp-3">{article.summary ?? article.content.replace(/[#*_`>[\]]|\(https?:[^)]*\)/g, '').slice(0, 280)}</p>
          </div>
        </div>
      </AnkhWarning>
    );
  }

  const poll = asPoll(record);
  if (poll) return <AnkhPoll record={record} poll={poll} />;

  if (asProfile(record)) return <div className="object-card mt-2"><AnkhPersonRow identity={record.author} /></div>;

  const reaction = asReaction(record);
  const target = asRepost(record) ?? reaction;
  if (target) {
    return (
      <>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
          {reaction && <AnkhReactionEmoji body={reaction} className="size-5 object-contain" />}
          {reaction ? <FormattedMessage id="ankh.card.reacted" defaultMessage="reacted" /> : <FormattedMessage id="ankh.card.reposted" defaultMessage="reposted" />}
        </p>
        {!quoted && <AnkhQuote uri={target.subject} hints={hintsFor(record, target.subject)} className="mt-2" />}
      </>
    );
  }
  return <OtherRecord record={record} quoted={quoted} />;
}

/** Whom a comment answers. Resting on it shows what they wrote, as it does for Nostr's. */
function Answers({ record }: { record: AnkhRecord }) {
  const parent = asComment(record)?.parent;
  const target = nostrTargetOf(parent);
  if (!parent) return null;
  if (target?.type === 'person') return <ReplyContext pubkeys={[target.pubkey]} />;
  if (target?.type === 'addr') return <ReplyContext pubkeys={[target.addr.pubkey]} />;
  if (target) return <AnswersEvent id={target.id} />;
  if (parent.startsWith('ankh:')) return <AnkhReplyContext uri={parent} hints={hintsFor(record, parent)} />;
  return (
    <div className="flex items-center flex-wrap gap-x-1 text-sm text-muted-foreground mt-2 mb-1 min-w-0 overflow-hidden">
      <FormattedMessage id="ankh.card.commentingOn" defaultMessage="Commenting on {page}" values={{ page: <AnkhLink key="page" uri={parent} className="text-primary truncate can-hover:underline">{parent}</AnkhLink> }} />
    </div>
  );
}

function AnswersEvent({ id }: { id: string }) {
  const { data: event } = useEvent(id);
  return <ReplyContext pubkeys={event ? [event.pubkey] : []} parentEventId={id} />;
}

/** Whether a click was on something that does something of its own, or bubbled out of a dialog. */
const isControl = (e: MouseEvent): boolean =>
  !e.currentTarget.contains(e.target as Node) || !!(e.target as HTMLElement).closest('a, button, input, textarea, video, audio, [role="dialog"], [role="radio"]');

/** Who passed it on, above it. */
export function RepostedBy({ reposts }: { reposts: AnkhRecord[] }) {
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground mb-3 min-w-0">
      <div className="w-11 shrink-0 flex justify-end"><RepostIcon className="size-4 translate-y-px text-accent" /></div>
      <div className="flex items-center min-w-0 gap-1">
        <FormattedMessage
          id="ankh.card.repostedBy"
          defaultMessage="{count, plural, one {{name} reposted} other {{name} and {others, number} more reposted}}"
          values={{ count: reposts.length, others: reposts.length - 1, name: <AnkhName key="name" identity={reposts[0].author} className="font-medium min-w-0" /> }}
        />
      </div>
    </div>
  );
}

interface AnkhRecordCardProps {
  record: AnkhRecord;
  reposts?: AnkhRecord[];
  /** One of a thread: a line leads to the next. */
  threaded?: boolean;
  /** The last of a thread: as narrow as the others, without a line. */
  threadedLast?: boolean;
  threadedLineClassName?: string;
  highlight?: boolean;
  /** Without its buttons. */
  compact?: boolean;
  className?: string;
}

function Card({ record, reposts = [], threaded, threadedLast, threadedLineClassName, highlight, compact, className }: AnkhRecordCardProps) {
  const open = useOpenPost(ankhPath(uriOf(record)) ?? '#');
  const narrow = threaded || threadedLast;
  const header = reposts.length > 0 && <RepostedBy reposts={reposts} />;
  const avatar = <AnkhAvatarLink identity={record.author} className={narrow ? 'size-10' : 'size-11'} />;
  const content = (
    <>
      <Answers record={record} />
      <Body record={record} />
      {!compact && <AnkhActionBar record={record} className="mt-3 -ml-2" />}
    </>
  );
  return (
    <article
      className={cn(
        'relative px-4 can-hover:bg-secondary/30 transition-colors cursor-pointer overflow-hidden',
        threaded ? 'pt-3 pb-0' : 'py-3 border-b border-border-subtle',
        highlight && 'motion-safe:animate-highlight-fade',
        className,
      )}
      onClick={(e) => {
        // Selecting text isn't opening it.
        if (!isControl(e) && !window.getSelection()?.toString()) open.onClick(e);
      }}
      onAuxClick={(e) => !isControl(e) && open.onAuxClick(e)}
    >
      {header}
      {narrow ? (
        <div className="flex gap-3">
          <div className="flex flex-col items-center">
            {avatar}
            {threaded && <div className={cn('w-0.5 flex-1 mt-2 rounded-full', threadedLineClassName || 'bg-foreground/20')} />}
          </div>
          <div className={cn('flex-1 min-w-0', threaded && 'pb-3')}>
            <AuthorInfo record={record} />
            {content}
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3">{avatar}<AuthorInfo record={record} /></div>
          {content}
        </>
      )}
    </article>
  );
}

/** The record that its page is about, in full. */
export function AnkhFocusedRecord({ record }: { record: AnkhRecord }) {
  const intl = useIntl();
  const { reposts, reactions } = useRecordStats(record);
  const count = (chunks: ReactNode) => <span className="font-bold text-foreground">{chunks}</span>;
  return (
    <article className="relative px-4 pt-3 pb-0">
      <div className="flex items-center gap-3"><AnkhAvatarLink identity={record.author} className="size-11" /><AuthorInfo record={record} /></div>
      <Body record={record} full />
      <div className="flex items-center gap-x-3 py-2 sidebar:py-2.5 mt-2 sidebar:mt-3 text-xs sidebar:text-sm text-muted-foreground">
        {reposts > 0 && <span className="shrink-0"><FormattedMessage id="postDetail.stats.reposts" defaultMessage="{count, plural, one {<b>{formatted}</b> Repost} other {<b>{formatted}</b> Reposts}}" values={{ count: reposts, formatted: formatNumber(reposts), b: count }} /></span>}
        {reactions > 0 && <span className="shrink-0">{count(formatNumber(reactions))} {intl.formatMessage({ id: 'postDetail.stats.likes', defaultMessage: '{count, plural, one {Like} other {Likes}}' }, { count: reactions })}</span>}
        <span className={cn('shrink-0', (reposts > 0 || reactions > 0) && 'ml-auto')}>{formatFullDate(Math.floor(timeOf(record) / 1000), intl)}</span>
      </div>
      <AnkhActionBar record={record} className="justify-between py-1 border-t border-b border-border-subtle -mx-4 px-4 gap-0" />
    </article>
  );
}

/** An Ankh record. One that breaks while it's drawn doesn't take the feed with it. */
export const AnkhRecordCard = memo(function AnkhRecordCard(props: AnkhRecordCardProps) {
  const { isReported, isInMutedThread } = useMuteFilter();
  const version = useNostrVersion(props.record);
  const warning = useAnkhWarning(props.record);
  if (warning?.policy === 'hide') return null;
  // Whoever reported a post on Nostr, or muted its conversation, won't see it as this one either.
  if (version && (isReported(version) || isInMutedThread(version))) return null;
  return (
    <ErrorBoundary
      resetKeys={[props.record.id]}
      fallback={<p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground border-b border-border-subtle"><AlertTriangle className="size-4" /><FormattedMessage id="ankh.card.broken" defaultMessage="This record could not be shown." /></p>}
    >
      <Card {...props} />
    </ErrorBoundary>
  );
});

/** Something on Nostr that someone on Ankh passed on: Nostr's own card, under who did. */
function RepostedFromNostr({ target, reposts, highlight }: { target: NostrTarget; reposts: AnkhRecord[]; highlight?: boolean }) {
  const byId = useEvent(target.type === 'event' ? target.id : undefined);
  const byAddr = useAddrEvent(target.type === 'addr' ? target.addr : target.type === 'person' ? { kind: 0, pubkey: target.pubkey, identifier: '' } : undefined);
  const { data: event, isLoading } = target.type === 'event' ? byId : byAddr;
  const { isMuted } = useMuteFilter();
  if (isLoading) return <AnkhCardSkeleton />;
  if (!event || isMuted(event)) return null;
  return <NoteCard event={event} header={<RepostedBy reposts={reposts} />} highlight={highlight} />;
}

/** A feed's row: a record, or one that's only known by its reposts so far. */
export const AnkhFeedCard = memo(function AnkhFeedCard({ item, highlight }: { item: AnkhFeedItem; highlight?: boolean }) {
  const first = item.reposts[0];
  // What was reposted came with the page, unless the relay doesn't have it.
  const { data, isLoading } = useAnkhRecord(item.record ? undefined : item.uri, first ? hintsFor(first, item.uri) : undefined);
  const late = item.record ? undefined : data;
  const isMuted = useAnkhMuteFilter(useMemo(() => (late ? [late] : []), [late]));
  const record = item.record ?? late;
  const target = nostrTargetOf(item.uri);
  if (target) return <RepostedFromNostr target={target} reposts={item.reposts} highlight={highlight} />;
  if (isLoading) return <AnkhCardSkeleton />;
  // The feed itself leaves out what's muted, where it does that, but for what it didn't have.
  if (!record || (late && isMuted(late))) return null;
  return <AnkhRecordCard record={record} reposts={item.reposts} highlight={highlight} />;
});

export function AnkhCardSkeleton({ threaded }: { threaded?: boolean }) {
  return (
    <div className={cn("px-4 py-3", !threaded && "border-b border-border-subtle")}>
      <div className="flex items-center gap-3">
        <Skeleton className="size-11 rounded-full shrink-0" />
        <div className="space-y-1.5"><Skeleton className="h-4 w-28" /><Skeleton className="h-3 w-16" /></div>
      </div>
      <div className="mt-3 space-y-1.5"><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /></div>
    </div>
  );
}
