// The kinds of Ankh record that Ditto uses or is to use, and a page about each with its whole
// definition: enough for another app to read and write the same.

import { slotFrom, type Definition, type Type } from '@ankh-protocol/ankh/kinds';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, Copy, FileJson } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { defineMessages, FormattedMessage, useIntl, type IntlShape } from 'react-intl';
import { Link, useParams } from 'react-router-dom';

import { CopyButton } from '@/components/EventJsonDialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useLayoutOptions } from '@/contexts/LayoutContext';
import { useAppContext } from '@/hooks/useAppContext';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import { useShareOrigin } from '@/hooks/useShareOrigin';
import { toast } from '@/hooks/useToast';
import { openUrl } from '@/lib/downloadFile';
import { cn } from '@/lib/utils';
import NotFound from '@/pages/NotFound';

import { AnkhIcon } from '../components/AnkhIcon';
import { JsonCode } from '../components/kinds/JsonCode';
import { KindHero } from '../components/kinds/KindHero';
import { KIND_ICONS } from '../components/kinds/kindIcons';
import { KindPreview } from '../components/kinds/KindPreview';
import { GROUPS, registeredKind, REGISTRY, type RegisteredKind } from '../kinds/all';
import { HEIDI } from '../kinds/registry';
import { loadKindTexts } from '../kinds/text';
import { compactJson } from '../lib/compactJson';

/** Characters of JSON that fit on a line of the page on a desktop. */
const WIDTH = 62;
/** Their names, which are the same in every language. */
const DEFINED_BY: Record<RegisteredKind['by'], string> = { ankh: 'Ankh', ditto: 'Ditto', 'ankh-kinds': 'Ankh Kinds' };
const NIP_MD = 'https://gitlab.com/soapbox-pub/ditto/-/blob/main/NIP.md';

const groups = defineMessages({
  posts: { id: 'ankh.kinds.group.posts', defaultMessage: 'Posts' },
  people: { id: 'ankh.kinds.group.people', defaultMessage: 'People' },
  places: { id: 'ankh.kinds.group.places', defaultMessage: 'Events and money' },
  whimsy: { id: 'ankh.kinds.group.whimsy', defaultMessage: 'Just for fun' },
  moderation: { id: 'ankh.kinds.group.moderation', defaultMessage: 'Moderation' },
  private: { id: 'ankh.kinds.group.private', defaultMessage: 'For your eyes only' },
  code: { id: 'ankh.kinds.group.code', defaultMessage: 'Apps' },
  core: { id: 'ankh.kinds.group.core', defaultMessage: 'Keys and accounts' },
  programs: { id: 'ankh.kinds.group.programs', defaultMessage: 'Between programs' },
});

function useKindTexts() {
  const { locale } = useIntl();
  return useQuery({ queryKey: ['ankh-kind-texts', locale], queryFn: () => loadKindTexts(locale), staleTime: Infinity, gcTime: Infinity }).data;
}

function OwnBadge() {
  return <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"><FormattedMessage id="ankh.kinds.ours" defaultMessage="Ditto's own" /></span>;
}

function PlannedBadge() {
  return <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground"><FormattedMessage id="ankh.kinds.planned" defaultMessage="Planned" /></span>;
}

export function AnkhKindsPage() {
  const intl = useIntl();
  const { config } = useAppContext();
  const texts = useKindTexts();
  const title = intl.formatMessage({ id: 'ankh.kinds.title', defaultMessage: 'Ankh kinds' });

  useSeoMeta({ title: `${title} | ${config.appName}` });
  useLayoutOptions({});

  return (
    <main className="min-h-dvh min-w-0 flex-1 pb-16">
      <KindHero icon={AnkhIcon} parent="Ankh" parentPath="/ankh" title={title}>
        <p className="text-lg"><FormattedMessage id="ankh.kinds.intro" defaultMessage="Everything on Ankh is a record, and a record's kind says what's in it. These are the kinds that Ditto reads and writes, and those planned for what else it writes on Nostr." /></p>
        <p className="text-muted-foreground"><FormattedMessage id="ankh.kinds.introOwn" defaultMessage="Some are defined by Ankh itself, some are from Ankh Kinds, a collection to pick from, and the rest are Ditto's. Any app can use them all: a kind is named by the hash of its definition, so nobody has to register it." /></p>
      </KindHero>
      {GROUPS.map((group) => (
        <section key={group} className="px-4 pt-10 sm:px-6">
          <h2 className="mb-4 text-2xl font-bold tracking-tight"><FormattedMessage {...groups[group]} /></h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {REGISTRY.filter((k) => k.group === group).map(({ name, by, planned }) => {
              const Icon = KIND_ICONS[name];
              return (
                <li key={name}>
                  <Link to={`/ankh/kinds/${name}`} className="object-card group flex h-full items-start gap-4 p-4 transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition-transform duration-300 motion-safe:group-hover:-rotate-6 motion-safe:group-hover:scale-110"><Icon className="size-5" /></span>
                    <span className="min-w-0 space-y-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-semibold">{texts?.kinds[name].title ?? <Skeleton className="h-5 w-24" />}</span>
                        {by === 'ditto' && <OwnBadge />}
                        {planned && <PlannedBadge />}
                      </span>
                      <span className="block text-sm leading-relaxed text-muted-foreground">{texts?.kinds[name].is ?? <Skeleton className="h-4 w-32" />}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="px-4 pt-10 text-muted-foreground sm:px-6">
        <FormattedMessage
          id="ankh.kinds.nostr"
          defaultMessage="Looking for Nostr? The kinds that Ditto made there are in <link>NIP.md</link>."
          values={{ link: (chunks) => <a href={NIP_MD} className="text-primary hover:underline" onClick={(e) => { e.preventDefault(); void openUrl(NIP_MD); }}>{chunks}</a> }}
        />
      </p>
    </main>
  );
}

/** A type as a developer would write it: `url[]`, or the name of one that the definition names. */
function typeName(type: Type): string {
  switch (type.type) {
    case 'array': return `${type.of ? typeName(type.of) : 'any'}[]`;
    case 'object': return type.fields ? `{ ${Object.keys(type.fields).map((f) => (type.required?.includes(f) ? f : `${f}?`)).join(', ')} }` : 'object';
    case 'union': return Object.keys(type.variants ?? {}).join(' | ');
    case 'ref': return type.to ?? 'ref';
    case 'string': return type.values ? type.values.map((v) => `"${v}"`).join(' | ') : 'string';
    default: return type.type;
  }
}

function limitOf(intl: IntlShape, { type, min, max }: Type): string | undefined {
  if (max === undefined) return undefined;
  if (type === 'string' || type === 'url') return intl.formatMessage({ id: 'ankh.kinds.limit.characters', defaultMessage: 'up to {max, number} characters' }, { max });
  if (type !== 'array' && type !== 'integer') return undefined;
  return min
    ? intl.formatMessage({ id: 'ankh.kinds.limit.range', defaultMessage: '{min, number} to {max, number}' }, { min, max })
    : intl.formatMessage({ id: 'ankh.kinds.limit.max', defaultMessage: 'up to {max, number}' }, { max });
}

/** Whether and how records of a kind can change. */
function editing(intl: IntlShape, { slot }: Definition): string {
  if (!slot) return intl.formatMessage({ id: 'ankh.kinds.editing.never', defaultMessage: 'Never changes once published' });
  if (slot.max === 0) return intl.formatMessage({ id: 'ankh.kinds.editing.single', defaultMessage: 'One per person, which can be edited' });
  if (slot.from) return intl.formatMessage({ id: 'ankh.kinds.editing.from', defaultMessage: 'One per person for each {fields}, which can be edited' }, { fields: intl.formatList(slot.from.filter((f) => f.startsWith('body.')).map((f) => f.slice('body.'.length))) });
  return intl.formatMessage({ id: 'ankh.kinds.editing.many', defaultMessage: 'Any number per person, and each can be edited' });
}

function readBy(intl: IntlShape, { publish, unlisted, readers }: Definition): string {
  if (publish === 'refuse') return intl.formatMessage({ id: 'ankh.kinds.readers.service', defaultMessage: "The service it's sent to" });
  if (unlisted) return intl.formatMessage({ id: 'ankh.kinds.readers.unlisted', defaultMessage: 'Whoever knows where to look' });
  if (!readers) return intl.formatMessage({ id: 'ankh.kinds.readers.everyone', defaultMessage: 'Everyone' });
  if (!readers.includes('author')) return intl.formatMessage({ id: 'ankh.kinds.readers.recipient', defaultMessage: "Whoever it's to, and the relay" });
  return readers.length > 1
    ? intl.formatMessage({ id: 'ankh.kinds.readers.both', defaultMessage: "Its author, whoever it's to, and the relay" })
    : intl.formatMessage({ id: 'ankh.kinds.readers.author', defaultMessage: 'Its author, and their relays' });
}

/** Kinds by their names, and other ids by their ends, or an example would be mostly ids. */
function shortened(value: unknown): string {
  const named = REGISTRY.reduce((json, { kind, name }) => json.replaceAll(kind, `<${name}>`), JSON.stringify(value))
    .replace(/did:key:([\w-]{8})[\w-]+([\w-]{4})/g, 'did:key:$1…$2')
    .replace(/bafkrei([a-z2-7]{4})[a-z2-7]+([a-z2-7]{4})/g, 'bafkrei$1…$2');
  return compactJson(JSON.parse(named), WIDTH);
}

/** As a record of the kind is before it's signed. */
function exampleOf({ definition, kind, body, slot, author = HEIDI, expires }: RegisteredKind) {
  const at = '2026-12-28T12:00:00.000Z';
  return {
    author,
    kind,
    ...(definition.slot ? { slot: slot ?? slotFrom(definition, { author, body }) ?? 'c6tzq4mwx2kfa' } : {}),
    published: at,
    ...(definition.slot ? { updated: at } : {}),
    ...(expires ? { expires } : {}),
    body,
  };
}

const PILL = 'inline-flex items-center gap-1.5 rounded-full bg-secondary px-3.5 py-1.5 text-sm font-semibold transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function CopyId({ kind }: { kind: string }) {
  const intl = useIntl();
  const [copied, setCopied] = useState(false);
  const Icon = copied ? Check : Copy;
  const copy = async () => {
    await navigator.clipboard.writeText(kind);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast({ title: intl.formatMessage({ id: 'eventJson.copied', defaultMessage: '{label} copied to clipboard' }, { label: intl.formatMessage({ id: 'ankh.kinds.id', defaultMessage: 'Kind id' }) }) });
  };
  return <button type="button" className={PILL} onClick={() => void copy()}><Icon className="size-3.5" aria-hidden /><FormattedMessage id="ankh.kinds.copyId" defaultMessage="Copy id" /></button>;
}

function Section({ title, action, children }: { title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-4 px-4 pt-14 sm:px-6">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Lines of a definition to show before being asked for the rest. */
const SOME_LINES = 24;

function DefinitionCode({ json, label }: { json: string; label: string }) {
  const [whole, setWhole] = useState(json.split('\n').length <= SOME_LINES + 8);
  return (
    <div className="object-card relative">
      <JsonCode label={label} className={cn(!whole && 'pb-16')}>{whole ? json : json.split('\n').slice(0, SOME_LINES).join('\n')}</JsonCode>
      {!whole && (
        <div className="absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-background to-transparent pb-4 pt-16">
          <button type="button" className={PILL} onClick={() => setWhole(true)}><FormattedMessage id="ankh.kinds.showAll" defaultMessage="Show all of it" /></button>
        </div>
      )}
    </div>
  );
}

/** The kinds before and after this one, as the list has them. */
function Neighbors({ of }: { of: RegisteredKind }) {
  const texts = useKindTexts();
  const ordered = GROUPS.flatMap((group) => REGISTRY.filter((k) => k.group === group));
  const at = ordered.indexOf(of);
  const [before, after] = [ordered[at - 1], ordered[at + 1]];
  const link = 'object-card flex items-center gap-3 p-4 font-semibold transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <nav className="grid grid-cols-2 gap-3 px-4 pt-14 sm:px-6">
      {before ? <Link to={`/ankh/kinds/${before.name}`} className={link}><ArrowLeft className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />{texts?.kinds[before.name].title}</Link> : <span />}
      {after && <Link to={`/ankh/kinds/${after.name}`} className={cn(link, 'justify-end text-end')}>{texts?.kinds[after.name].title}<ArrowRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden /></Link>}
    </nav>
  );
}

function KindDetail({ of }: { of: RegisteredKind }) {
  const intl = useIntl();
  const { config } = useAppContext();
  const texts = useKindTexts();
  const { name, definition, kind, by, planned, queries } = of;
  const text = texts?.kinds[name];
  const title = text?.title ?? name;
  const { fields, required = [] } = definition.body;
  const definitionJson = compactJson(definition, WIDTH);
  const file = `${useShareOrigin()}/files/${kind}.json`;
  const definitionLabel = intl.formatMessage({ id: 'ankh.kinds.definition', defaultMessage: 'Definition' });

  useSeoMeta({ title: `${title} | ${config.appName}`, description: text?.is });
  useLayoutOptions({});

  const facts = [
    [intl.formatMessage({ id: 'ankh.kinds.definedBy', defaultMessage: 'Defined by' }), DEFINED_BY[by]],
    [intl.formatMessage({ id: 'ankh.kinds.records', defaultMessage: 'Records' }), editing(intl, definition)],
    [intl.formatMessage({ id: 'ankh.kinds.readBy', defaultMessage: 'Read by' }), readBy(intl, definition)],
    ...(definition.key === 'root' ? [[intl.formatMessage({ id: 'ankh.kinds.signedBy', defaultMessage: 'Signed by' }), intl.formatMessage({ id: 'ankh.kinds.signedByRoot', defaultMessage: "The account's secret itself" })]] : []),
  ];

  return (
    <main className="min-h-dvh min-w-0 flex-1 pb-16">
      <KindHero icon={KIND_ICONS[name]} parent={<FormattedMessage id="ankh.kinds.title" defaultMessage="Ankh kinds" />} parentPath="/ankh/kinds" title={title}>
        <p className="text-lg">{text?.is ?? <Skeleton className="h-6 w-3/4" />}</p>
        <code dir="ltr" className="block break-all text-xs leading-5 text-muted-foreground">{kind}</code>
        <div className="flex flex-wrap items-center gap-2">
          <CopyId kind={kind} />
          <a href={file} className={PILL} onClick={(e) => { e.preventDefault(); void openUrl(file); }}><FileJson className="size-3.5" aria-hidden /><FormattedMessage id="ankh.kinds.file" defaultMessage="JSON file" /></a>
          {by === 'ditto' && <OwnBadge />}
          {planned && <PlannedBadge />}
        </div>
        {planned && (
          <p className="text-muted-foreground">
            {by === 'ditto'
              ? <FormattedMessage id="ankh.kinds.plannedNoteOwn" defaultMessage="Ditto doesn't read or write these yet, so the definition may still change." />
              : <FormattedMessage id="ankh.kinds.plannedNote" defaultMessage="Ditto doesn't read or write these yet." />}
          </p>
        )}
      </KindHero>

      <div className="space-y-8 px-4 sm:px-6">
        <figure className="object-card">
          <KindPreview of={of} />
          <figcaption className="flex items-baseline gap-2 border-t border-border-subtle px-4 pt-4 text-sm sm:px-5">
            <span className="font-semibold"><FormattedMessage id="ankh.kinds.record" defaultMessage="Record" /></span>
            <span className="text-muted-foreground"><FormattedMessage id="ankh.kinds.exampleNote" defaultMessage="Before it's signed, and with ids cut short." /></span>
          </figcaption>
          <JsonCode label={intl.formatMessage({ id: 'ankh.kinds.example', defaultMessage: 'Example' })}>{shortened(exampleOf(of))}</JsonCode>
        </figure>
        {text?.about && <div className="space-y-4 text-lg leading-relaxed">{text.about.map((p) => <p key={p}>{p}</p>)}</div>}
        <dl className="grid gap-x-6 gap-y-4 border-y border-border-subtle py-5 sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]">
          {facts.map(([term, value]) => <div key={term} className="space-y-1"><dt className="text-sm text-muted-foreground">{term}</dt><dd className="font-medium">{value}</dd></div>)}
        </dl>
      </div>

      <Section title={<FormattedMessage id="ankh.kinds.fields" defaultMessage="Fields" />}>
        <ul className="divide-y divide-border-subtle">
          {Object.entries(fields).sort(([a], [b]) => Number(required.includes(b)) - Number(required.includes(a))).map(([field, type]) => {
            const limit = limitOf(intl, type);
            return (
              <li key={field} className="grid gap-x-6 gap-y-1.5 py-4 first:pt-0 sm:grid-cols-[11rem_1fr]">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 sm:block sm:space-y-0.5">
                  <code className="font-semibold text-[color-mix(in_srgb,hsl(var(--primary))_60%,hsl(var(--foreground)))]">{field}</code>
                  <code className="block min-w-0 break-words text-xs leading-5 text-muted-foreground">{typeName(type)}</code>
                </div>
                <div className="space-y-1.5">
                  {texts ? <p>{text?.fields?.[field] ?? texts.fields[field]}</p> : <Skeleton className="h-5 w-2/3" />}
                  {(limit || required.includes(field)) && (
                    <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      {required.includes(field) && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"><FormattedMessage id="ankh.kinds.required" defaultMessage="Required" /></span>}
                      {limit}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Section>

      {Object.keys(queries).length > 0 && (
        <Section title={<FormattedMessage id="ankh.kinds.queries" defaultMessage="Queries" />}>
          <div className="object-card divide-y divide-border-subtle">
            {Object.entries(queries).map(([query, where]) => {
              const finds = texts?.queries[`${name}.${query}`] ?? texts?.queries[query];
              return (
                <div key={query}>
                  <div className="px-4 pt-4 font-medium sm:px-5">{finds ?? <Skeleton className="h-5 w-1/3" />}</div>
                  <JsonCode label={finds ?? query} className="pt-2">{shortened({ kind, ...where })}</JsonCode>
                </div>
              );
            })}
          </div>
        </Section>
      )}

      <Section title={<FormattedMessage id="ankh.kinds.definition" defaultMessage="Definition" />} action={<CopyButton text={definitionJson} label={definitionLabel} />}>
        <p className="text-muted-foreground"><FormattedMessage id="ankh.kinds.definitionNote" defaultMessage="Relays check every record of this kind against it, and its hash is the kind's id." /></p>
        <DefinitionCode json={definitionJson} label={definitionLabel} />
      </Section>

      <Neighbors of={of} />
    </main>
  );
}

export function AnkhKindPage() {
  const { name = '' } = useParams();
  const of = registeredKind(name);
  return of ? <KindDetail key={name} of={of} /> : <NotFound />;
}
