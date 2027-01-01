import type { Body } from '@ankh-protocol/ankh/record';

import { StatusEditorView, type StatusEditorProps } from '@/components/UserStatus';

import { useAnkhUser } from '../hooks/useAnkh';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { useAnkhStatus } from '../hooks/useAnkhRecords';
import type { UserStatusBody } from '../lib/bodies';
import { AnkhLink, AnkhText } from './AnkhText';

/** What someone is up to, in a line. If it's about something, all of it links there. */
export function AnkhStatus({ status: { quote, facets, ...status } }: { status: UserStatusBody }) {
  const marks = quote ? facets?.filter((f) => f.feature?.variant !== 'link') : facets;
  const text = <AnkhText inline body={{ ...status, ...(marks ? { facets: marks } : {}) } as unknown as Body} />;
  return quote ? <AnkhLink uri={quote} className="hover:underline">{text}</AnkhLink> : text;
}

/** The status of the Ankh account in use. */
export function AnkhStatusEditor(props: StatusEditorProps) {
  const { me } = useAnkhUser();
  const status = useAnkhStatus(me);
  const { setStatus, attempt } = useAnkhActions();
  return (
    <StatusEditorView
      // Another account's isn't to be edited in this one's place.
      key={me}
      {...props}
      shown={status && <AnkhStatus status={status} />}
      text={status?.content ?? ''}
      onSave={(text) => attempt(() => setStatus(text))}
    />
  );
}
