// JSON in color, for the pages about kinds.

import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { cn } from '@/lib/utils';

import { registeredKind } from '../../kinds/all';

const TOKEN = /("(?:[^"\\]|\\.)*")(?=(\s*:)?)|-?\d+(?:\.\d+)?|\b(?:true|false|null)\b|[{}[\],:]+/g;

/** Examples say `<post>` for a kind's id. Those lead to that kind's page. */
function linked(text: string): ReactNode {
  return text.split(/(<[a-z0-9-]+>)/).map((piece, i) => {
    const name = i % 2 ? piece.slice(1, -1) : '';
    return registeredKind(name) ? <Link key={i} to={`/ankh/kinds/${name}`} className="underline decoration-dotted underline-offset-4 hover:decoration-solid">{piece}</Link> : piece;
  });
}

function colored(json: string): ReactNode[] {
  const out: ReactNode[] = [];
  let end = 0;
  for (const match of json.matchAll(TOKEN)) {
    const [text, string, colon] = match;
    if (match.index > end) out.push(json.slice(end, match.index));
    end = match.index + text.length;
    const key = match.index;
    if (string && colon) out.push(<span key={key} className="text-[color-mix(in_srgb,hsl(var(--primary))_60%,hsl(var(--foreground)))]">{text}</span>);
    else if (string) out.push(<span key={key} className="text-foreground">{linked(text)}</span>);
    else if (/^[{}[\],:]/.test(text)) out.push(<span key={key} className="text-muted-foreground">{text}</span>);
    else out.push(<span key={key} className="font-semibold text-foreground">{text}</span>);
  }
  out.push(json.slice(end));
  return out;
}

/** `label` says what it is to someone who can't see it, who can scroll it with the keyboard. */
export function JsonCode({ children, label, className }: { children: string; label: string; className?: string }) {
  const code = useMemo(() => colored(children), [children]);
  return (
    <pre dir="ltr" tabIndex={0} role="region" aria-label={label} className={cn('overflow-x-auto p-4 text-xs leading-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5', className)}>
      {code}
    </pre>
  );
}
