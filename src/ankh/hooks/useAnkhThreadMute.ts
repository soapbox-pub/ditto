// A conversation that's muted on Nostr is muted on Ankh as well if its first
// post is there too, as people answered it there.

import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { useNostr } from '@nostrify/react';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { fetchEventById } from '@/hooks/useEvent';
import { useNostrStorage } from '@/hooks/useNostrStorage';

import { useAnkhUser } from './useAnkh';
import { useAnkhActions } from './useAnkhActions';
import { mutesKey, subjectOfMute } from './useAnkhMutes';
import { useFindAnkhVersion } from './useNostrCopies';

/** Has Ankh know whether a conversation is muted, by the id of its first post on Nostr. */
export function useAnkhThreadMute(): (id: string, muted: boolean) => Promise<void> {
  const { nostr } = useNostr();
  const { store } = useNostrStorage();
  const client = useQueryClient();
  const { me } = useAnkhUser();
  const { mute, unmute } = useAnkhActions();
  const findVersion = useFindAnkhVersion();
  return useCallback(async (id, muted) => {
    const first = me && await fetchEventById({ nostr, store, queryClient: client }, id);
    const version = first && await findVersion(first);
    if (!version) return;
    const uri = uriOf(version);
    const own = (client.getQueryData<AnkhRecord[]>(mutesKey(me)) ?? []).filter((e) => subjectOfMute(e) === uri);
    if (muted && own.length === 0) await mute(uri);
    if (!muted && own.length > 0) await unmute(own);
  }, [nostr, store, client, me, mute, unmute, findVersion]);
}
