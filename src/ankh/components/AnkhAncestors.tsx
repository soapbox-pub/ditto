// What's above an answer in its thread, on whichever network each of it is.

import type { AnkhRecord } from '@ankh-protocol/ankh/record';

import { ExternalContentPreview, ProfilePreview } from '@/components/ExternalContentHeader';
import { NoteCard } from '@/components/NoteCard';
import { MissingAncestor } from '@/components/PostDetailShell';
import { useAddrEvent, useEvent } from '@/hooks/useEvent';

import { useAnkhRecord } from '../hooks/useAnkhRecords';
import { asComment, hintsFor } from '../lib/bodies';
import { ankhPath } from '../lib/paths';
import { nostrTargetOf, type NostrTarget } from '../lib/subject';
import { AnkhCardSkeleton, AnkhRecordCard } from './AnkhRecordCard';

/** The answers above what's being read. Farther up is a click away. */
const MOST_ANCESTORS = 8;

function NostrAncestor({ uri, target }: { uri: string; target: Exclude<NostrTarget, { type: 'person' }> }) {
  const byId = useEvent(target.type === 'event' ? target.id : undefined);
  const byAddr = useAddrEvent(target.type === 'addr' ? target.addr : undefined);
  const { data: event, isLoading } = target.type === 'event' ? byId : byAddr;
  if (isLoading) return <AnkhCardSkeleton threaded />;
  return event ? <NoteCard event={event} threaded /> : <MissingAncestor to={`/${uri.slice('nostr:'.length)}`} />;
}

/** Something that what's being read answers, on whichever network it is. */
function Ancestor({ uri, hints }: { uri: string; hints: string[] }) {
  const { data: record, isLoading } = useAnkhRecord(uri, hints);
  const target = nostrTargetOf(uri);
  if (target?.type === 'person') return <ProfilePreview pubkey={target.pubkey} />;
  if (target) return <NostrAncestor uri={uri} target={target} />;
  if (!uri.startsWith('ankh:')) return <ExternalContentPreview identifier={uri.replace(/^urn:(?=isbn:)/, '')} />;
  if (isLoading) return <AnkhCardSkeleton threaded />;
  return record ? <AnkhRecordCard record={record} threaded /> : <MissingAncestor to={ankhPath(uri)} />;
}

/** What an Ankh comment answers, the first of its thread first. Nothing for any other record. */
export function AnkhAncestorsOf({ record }: { record: AnkhRecord }) {
  const comment = asComment(record);
  if (!comment) return null;
  return [...new Set([...comment.ancestors, comment.parent])].slice(-MOST_ANCESTORS).map((uri) => <Ancestor key={uri} uri={uri} hints={hintsFor(record, uri)} />);
}

/** A record, and what's above it, for a Nostr comment that answers it. */
export function AnkhAncestors({ uri }: { uri: string }) {
  const { data: record } = useAnkhRecord(uri);
  return (
    <>
      {record && <AnkhAncestorsOf record={record} />}
      <Ancestor uri={uri} hints={[]} />
    </>
  );
}
