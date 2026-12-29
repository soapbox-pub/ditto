import { defineMessages, FormattedMessage } from 'react-intl';

import { cn } from '@/lib/utils';

/** Labels that say something of a person or a post, and hide nothing (upstream's kinds/fields.md#labels). */
const labels = defineMessages({
  'bot': { id: 'ankh.person.bot', defaultMessage: 'Bot' },
  'parody': { id: 'ankh.person.parody', defaultMessage: 'Parody' },
  'ai-generated': { id: 'ankh.label.aiGenerated', defaultMessage: 'Made with AI' },
  'strong-language': { id: 'ankh.label.strongLanguage', defaultMessage: 'Strong language' },
  'sponsored': { id: 'ankh.label.sponsored', defaultMessage: 'Sponsored' },
});

export function AnkhLabels({ of, className }: { of: unknown; className?: string }) {
  if (!Array.isArray(of)) return null;
  const shown = (Object.keys(labels) as (keyof typeof labels)[]).filter((label) => of.includes(label));
  return shown.map((label) => (
    <span key={label} className={cn('shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground', className)}>
      <FormattedMessage {...labels[label]} />
    </span>
  ));
}
