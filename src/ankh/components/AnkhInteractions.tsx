// Who did what with a record, and what people on Ankh did with anything, for the
// dialog that both networks share.

import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import type { ReactNode } from 'react';

import { InteractionRowView } from '@/components/InteractionRowView';
import { InteractionsDialog, type InteractionsDialogProps } from '@/components/InteractionsModal';

import { useNostrVersion } from '../hooks/useNostrCopies';
import { timeOf } from '../lib/bodies';
import { ankhPath } from '../lib/paths';
import { AnkhAvatar, useAnkhName } from './AnkhPerson';

/** Someone on Ankh who reacted, reposted or quoted, as a link to the record by which they did. */
export function AnkhInteractionRow({ record, note, badge }: { record: AnkhRecord; note?: string; badge?: ReactNode }) {
  const name = useAnkhName(record.author);
  return (
    <InteractionRowView
      to={ankhPath(uriOf(record)) ?? '#'}
      avatar={<AnkhAvatar identity={record.author} className="size-10 shrink-0" />}
      name={<bdi>{name}</bdi>}
      note={note}
      createdAt={Math.floor(timeOf(record) / 1000)}
      badge={badge}
    />
  );
}

/** Who did what with a record, and with the same post on Nostr if it's there too. */
export function AnkhInteractionsModal({ record, ...dialog }: { record: AnkhRecord } & Pick<InteractionsDialogProps, 'open' | 'onOpenChange' | 'initialTab'>) {
  const version = useNostrVersion(record);
  return <InteractionsDialog {...dialog} event={version} recordUri={uriOf(record)} />;
}
