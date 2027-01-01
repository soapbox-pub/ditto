// The user's settings for what to cover up, applied to Ankh records: content
// warnings, and media from people they don't follow.

import type { AnkhRecord } from '@ankh-protocol/ankh/record';
import { Eye, ImageOff, ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';

import { Button } from '@/components/ui/button';
import { useAppContext } from '@/hooks/useAppContext';
import { revealMedia, useMediaRevealed } from '@/lib/revealedMedia';

import { useAnkhUser } from '../hooks/useAnkh';
import { useMyAnkhFollows } from '../hooks/useAnkhFollows';
import { warningOf } from '../lib/bodies';

const labels = defineMessages({
  'spoiler': { id: 'ankh.label.spoiler', defaultMessage: 'Spoiler' },
  'sensitive': { id: 'ankh.label.sensitive', defaultMessage: 'Sensitive' },
  'graphic-media': { id: 'ankh.label.graphic', defaultMessage: 'Violence or injury' },
  'nudity': { id: 'ankh.label.nudity', defaultMessage: 'Nudity' },
  'sexual': { id: 'ankh.label.sexual', defaultMessage: 'Sexual' },
  'porn': { id: 'ankh.label.porn', defaultMessage: 'Sexually explicit' },
});

function Cover({ id, icon, title, children }: { id: string; icon: ReactNode; title: ReactNode; children: ReactNode }) {
  return (
    <div className="mt-2 flex flex-col items-center gap-2.5 rounded-2xl bg-secondary px-4 py-8 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-background text-muted-foreground">{icon}</span>
      <p className="text-sm font-medium">{title}</p>
      <Button
        variant="outline"
        size="sm"
        className="gap-1.5 rounded-full px-5"
        onClick={(e) => {
          e.stopPropagation();
          revealMedia(id);
        }}
      >
        <Eye className="size-3.5" />
        {children}
      </Button>
    </div>
  );
}

/** Covers a record that its author labelled, as the user set it. */
export function AnkhWarning({ record, children }: { record: AnkhRecord; children: ReactNode }) {
  const intl = useIntl();
  const { config } = useAppContext();
  const { me } = useAnkhUser();
  const id = `ankh-warning:${record.id}`;
  const revealed = useMediaRevealed(id);
  const warning = warningOf(record) as keyof typeof labels | undefined;
  if (!warning || revealed || config.contentWarningPolicy === 'show' || record.author === me) return <>{children}</>;
  return (
    <Cover id={id} icon={<ShieldAlert className="size-5" />} title={intl.formatMessage(labels[warning])}>
      <FormattedMessage id="contentWarningGuard.showContent" defaultMessage="Show Content" />
    </Cover>
  );
}

/** Covers pictures and videos from strangers, for those who asked for that. */
export function AnkhMediaGate({ record, children }: { record: AnkhRecord; children: ReactNode }) {
  const { config } = useAppContext();
  const { me } = useAnkhUser();
  const { identities } = useMyAnkhFollows();
  const id = `ankh-media:${record.id}`;
  const revealed = useMediaRevealed(id);
  if (!config.hideMediaFromStrangers || revealed || record.author === me || identities.includes(record.author)) return <>{children}</>;
  return (
    <Cover id={id} icon={<ImageOff className="size-5" />} title={<FormattedMessage id="ankh.media.stranger" defaultMessage="Media from someone you don't follow" />}>
      <FormattedMessage id="ankh.media.show" defaultMessage="Show media" />
    </Cover>
  );
}
