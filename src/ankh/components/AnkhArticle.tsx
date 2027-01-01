import type { AnkhRecord } from '@ankh-protocol/ankh/record';
import type { Components } from 'react-markdown';
import Markdown from 'react-markdown';
import { useMemo } from 'react';
import remarkGfm from 'remark-gfm';
import type { Processor } from 'unified';

import { ARTICLE_PROSE_CLASSES } from '@/lib/articleHelpers';

import type { ArticleBody } from '../lib/bodies';
import { AnkhMediaGate } from './AnkhGate';
import { AnkhMedia } from './AnkhMedia';
import { AnkhPicture } from './AnkhPicture';
import { AnkhLink } from './AnkhText';

/** The addresses that AnkhLink decides about. Without this, `did:` and `ankh:` links would be emptied before it sees them. */
const keepUrl = (url: string) => (/^(?:https:|did:|ankh:|nostr:)/.test(url) ? url : '');

/** Ankh's Markdown is GitHub's without footnotes, which are plain text in it (`article.md` of ankh-kinds). */
function noFootnotes(this: Processor) {
  const data = this.data();
  (data.micromarkExtensions ??= []).push({ disable: { null: ['gfmFootnoteDefinition', 'gfmFootnoteCall', 'gfmPotentialFootnoteCall'] } });
}

/** An article in full. Its Markdown may show only the files that the record names, and HTML as text (`article.md` of ankh-kinds). */
export function AnkhArticle({ record, article }: { record: AnkhRecord; article: ArticleBody }) {
  const components = useMemo<Components>(() => ({
    a: ({ href, children }) => <AnkhLink uri={href ?? ''}>{children}</AnkhLink>,
    img: ({ src, alt }) => {
      const file = article.media?.find((m) => m.url === src);
      return file
        ? <span className="not-prose block"><AnkhMediaGate record={record}><AnkhMedia media={[file]} /></AnkhMediaGate></span>
        : <AnkhLink uri={typeof src === 'string' ? src : ''}>{alt || src}</AnkhLink>;
    },
    // A picture stands in a paragraph, and is more than a paragraph may hold.
    p: ({ children }) => <div className="my-4">{children}</div>,
  }), [article.media, record]);

  return (
    <div className="mt-4">
      <h1 dir="auto" className="text-2xl font-bold leading-tight">{article.title}</h1>
      {article.summary && <p dir="auto" className="mt-2 text-muted-foreground">{article.summary}</p>}
      {article.image && <AnkhMediaGate record={record}><AnkhPicture picture={article.image} maxHeight="24rem" className="mt-4 w-full rounded-2xl" /></AnkhMediaGate>}
      <div dir="auto" className={`${ARTICLE_PROSE_CLASSES} mt-4`}>
        <Markdown remarkPlugins={[remarkGfm, noFootnotes]} urlTransform={keepUrl} components={components}>{article.content}</Markdown>
      </div>
    </div>
  );
}
