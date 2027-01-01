// Muting people and conversations from Ankh's side, who or which may be on Nostr
// too. It has to hold on both, or the version of a post that's left would take
// the place of the one that's hidden.

import { useMuteList } from '@/hooks/useMuteList';

import { nostrPersonUri, nostrTargetOf } from '../lib/subject';
import { useAnkhUser, useFrontProtocol } from './useAnkh';
import { useAnkhActions } from './useAnkhActions';
import { useAnkhMutes } from './useAnkhMutes';
import { useFindAnkhRecord } from './useAnkhRecords';
import { useFindNostrVersion } from './useNostrCopies';
import { useNostrLink } from './useNostrLinks';

interface Muting {
  isMuted: boolean;
  /** Undefined if it takes an account that the reader doesn't have. */
  toggle: (() => Promise<unknown>) | undefined;
}

/**
 * Mutes someone who's on Ankh. While Nostr is in front, that's done on Nostr if
 * they're there too: it covers both accounts, and holds in other apps as well.
 */
export function useMutingPerson(identity: string): Muting {
  const { me } = useAnkhUser();
  const front = useFrontProtocol();
  const { link } = useNostrLink(identity);
  const { mutesOf } = useAnkhMutes();
  const { mute, unmute } = useAnkhActions();
  const { isMuted, addMute, removeMute } = useMuteList();
  const own = mutesOf(identity);
  const onNostr = link && { type: 'pubkey' as const, value: link.pubkey };
  if (onNostr && isMuted(onNostr.type, onNostr.value)) {
    // That takes back mutes on Ankh as well, of whoever is known there to be the same person.
    const left = own.filter((e) => !mutesOf(nostrPersonUri(onNostr.value)).includes(e));
    return { isMuted: true, toggle: () => removeMute.mutateAsync(onNostr).then(() => unmute(left)) };
  }
  if (own.length > 0) return { isMuted: true, toggle: () => unmute(own) };
  if (onNostr && front === 'nostr') return { isMuted: false, toggle: () => addMute.mutateAsync(onNostr) };
  return { isMuted: false, toggle: me ? () => mute(identity) : undefined };
}

/** Mutes the conversation below what's at a URI, which may be on either network. */
export function useMutingThread(root: string): Muting {
  const { me } = useAnkhUser();
  const front = useFrontProtocol();
  const { mutesOf } = useAnkhMutes();
  const { mute, unmute } = useAnkhActions();
  const { isMuted, addMute, removeMute } = useMuteList();
  const findRecord = useFindAnkhRecord();
  const findVersion = useFindNostrVersion();
  const target = nostrTargetOf(root);
  if (target?.type === 'event') {
    const thread = { type: 'thread' as const, value: target.id };
    const muted = isMuted(thread.type, thread.value);
    return { isMuted: muted, toggle: front && (() => (muted ? removeMute : addMute).mutateAsync(thread)) };
  }
  const own = mutesOf(root);
  const muted = own.length > 0;
  return {
    isMuted: muted,
    toggle: me ? async () => {
      await (muted ? unmute(own) : mute(root));
      const first = await findRecord(root);
      const version = first && await findVersion(first);
      if (version) await (muted ? removeMute : addMute).mutateAsync({ type: 'thread', value: version.id });
    } : undefined,
  };
}
