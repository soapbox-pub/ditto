// Ditto's repost menu, for reposts that are Ankh records.

import { useMemo, type ReactNode } from 'react';
import { useIntl } from 'react-intl';

import { RepostMenuView } from '@/components/RepostMenuView';
import { toast } from '@/hooks/useToast';

import { useAnkhUser } from '../hooks/useAnkh';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { useMine } from '../hooks/useAnkhRecords';
import type { SubjectSource } from '../lib/subject';
import { askForAnkh } from './askForAnkh';

interface AnkhRepostMenuProps {
  of: SubjectSource;
  onQuote: () => void;
  children: ReactNode | ((isReposted: boolean) => ReactNode);
}

export function AnkhRepostMenu({ of, onQuote, children }: AnkhRepostMenuProps) {
  const intl = useIntl();
  const { me } = useAnkhUser();
  const { about, repost, unrepost, attempt } = useAnkhActions();
  const subject = useMemo(() => about(of), [about, of]);
  const { repost: mine } = useMine(subject.uri);

  return (
    <RepostMenuView
      isReposted={!!mine}
      onRepost={() => {
        if (!me) return askForAnkh();
        void attempt(() => repost(subject)).then((ok) => ok && toast({ title: intl.formatMessage({ id: 'repostMenu.reposted', defaultMessage: 'Reposted!' }) }));
      }}
      onUnrepost={() => {
        // Without an id it's still being published, so there's nothing to delete yet.
        if (mine?.id) void attempt(() => unrepost(mine)).then((ok) => ok && toast({ title: intl.formatMessage({ id: 'repostMenu.removed', defaultMessage: 'Repost removed' }) }));
      }}
      onQuote={() => (me ? onQuote() : askForAnkh())}
    >
      {children}
    </RepostMenuView>
  );
}
