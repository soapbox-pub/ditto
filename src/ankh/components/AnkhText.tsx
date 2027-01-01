// A record's plain text, with what its facets mark (upstream's
// kinds/fields.md#facets): mentions, links, topics, custom emoji and styles.

import { isIdentity } from '@ankh-protocol/ankh/algs';
import { facetsOf, type Facet } from '@ankh-protocol/ankh/facets';
import type { Body } from '@ankh-protocol/ankh/record';
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { openUrl } from '@/lib/downloadFile';
import { sanitizeUrl } from '@/lib/sanitizeUrl';
import { cn } from '@/lib/utils';

import type { EmojiBody } from '../lib/bodies';
import { ankhPath, personPath } from '../lib/paths';
import { AnkhEmoji } from './AnkhEmoji';

const LINK = 'text-primary can-hover:underline break-words';

/** Links anywhere a record may lead: its own kind stay in the app, and only https leaves it. */
export function AnkhLink({ uri, children, className = LINK }: { uri: string; children: ReactNode; className?: string }) {
  const inside = ankhPath(uri);
  if (inside) return <Link to={inside} className={className} onClick={(e) => e.stopPropagation()}>{children}</Link>;
  // A Nostr account or event named here is shown by Ditto's other half.
  const nostr = /^nostr:((?:npub|nprofile|note|nevent|naddr)1[02-9ac-hj-np-z]+)$/.exec(uri)?.[1];
  if (nostr) return <Link to={`/${nostr}`} className={className} onClick={(e) => e.stopPropagation()}>{children}</Link>;
  const url = sanitizeUrl(uri);
  if (!url) return <>{children}</>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer nofollow ugc"
      className={className}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void openUrl(url);
      }}
    >
      {children}
    </a>
  );
}

function Marked({ facet, text, emojis }: { facet: Facet; text: string; emojis: EmojiBody[] }) {
  const { styles = [], feature } = facet;
  const styled = styles.length > 0 ? (
    <span className={cn(
      styles.includes('bold') && 'font-bold',
      styles.includes('italic') && 'italic',
      styles.includes('strikethrough') && 'line-through',
      styles.includes('code') && 'font-mono text-[0.9em] bg-secondary rounded px-1',
    )}>{text}</span>
  ) : text;
  switch (feature?.variant) {
    case 'mention':
      return isIdentity(feature.uri)
        ? <Link to={personPath(feature.uri)} className={LINK} onClick={(e) => e.stopPropagation()}>{styled}</Link>
        : <AnkhLink uri={feature.uri}>{styled}</AnkhLink>;
    case 'link':
      return <AnkhLink uri={feature.uri}>{styled}</AnkhLink>;
    case 'topic':
      return <Link to={`/t/${encodeURIComponent(feature.topic)}`} className={LINK} onClick={(e) => e.stopPropagation()}>{styled}</Link>;
    case 'emoji': {
      const emoji = emojis.find((e) => e.cid === feature.cid);
      return emoji ? <AnkhEmoji emoji={emoji}>{styled}</AnkhEmoji> : <>{styled}</>;
    }
    default:
      return <>{styled}</>;
  }
}

/** `most`: how many characters to draw, so that a book in a feed is only its first page. */
export function AnkhText({ body, className, most, inline }: { body: Body; className?: string; most?: number; /** Within a line of other text. */ inline?: boolean }) {
  const content = typeof body.content === 'string' ? body.content : '';
  const parts = useMemo(() => {
    const points = [...content];
    const end = Math.min(points.length, most ?? Infinity);
    const emojis = Array.isArray(body.emojis) ? (body.emojis as unknown as EmojiBody[]) : [];
    const out: ReactNode[] = [];
    let at = 0;
    for (const facet of facetsOf(body)) {
      if (facet.end > end) break;
      if (facet.start > at) out.push(points.slice(at, facet.start).join(''));
      out.push(<Marked key={facet.start} facet={facet} text={points.slice(facet.start, facet.end).join('')} emojis={emojis} />);
      at = facet.end;
    }
    out.push(points.slice(at, end).join(''));
    return out;
  }, [body, content, most]);
  if (!content) return null;
  if (inline) return <bdi className={className}>{parts}</bdi>;
  return <div dir="auto" className={cn('whitespace-pre-wrap break-words', className)}>{parts}</div>;
}
