// Being on Ankh besides Nostr, for someone whose Nostr account stays in front.

import { cidOf } from '@ankh-protocol/ankh/codec';
import { PROFILE_KIND } from '@ankh-protocol/ankh/kinds';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';

import { useCurrentUser, useCurrentUserProfile } from '@/hooks/useCurrentUser';
import { getAvatarShape } from '@/lib/avatarShape';

import { addAnkhAccount, removeAnkhAccount, useAnkhAccounts } from '../accounts';
import { engine } from '../engine';
import type { AnkhAccount, LocalAccount } from '../engine/types';
import { asProfile } from '../lib/bodies';
import { profileFromNostr } from '../lib/profile';
import { publishLooks } from '../lib/publishLooks';
import { nostrAccountOf, setNostrAccountOf, useNostrAccounts } from '../nostrAccounts';
import { useAnkhRelays, useAnkhUser } from './useAnkh';
import { profileKey, profileThemeKey } from './useAnkhRecords';
import { useNostrLinking } from './useNostrAccount';

/**
 * One that was made and couldn't be linked yet, for when it's tried again, and the
 * Nostr account that it's for: a relay may have the link all the same, so for
 * anyone else here it would give away that the two are one person.
 */
let made: { pubkey: string; account: LocalAccount } | undefined;

export function useJoiningAnkh() {
  const { user } = useCurrentUser();
  const relays = useAnkhRelays();
  const { accounts } = useAnkhAccounts();
  const { link } = useNostrLinking();

  return useMemo(() => {
    /** Links an account to the Nostr one in use. One that isn't here yet only stays if that works. */
    const join = async (account: AnkhAccount): Promise<void> => {
      if (!user) throw new Error('Nobody is logged in to Nostr');
      const isNew = !accounts.some((a) => a.identity === account.identity);
      await addAnkhAccount(account, 'nostr');
      try {
        await link(account.identity, { pubkey: user.pubkey });
      } catch (e) {
        if (isNew) await removeAnkhAccount(account.identity);
        throw e;
      }
    };

    return {
      join,
      /** The accounts that go with the Nostr one in use already and aren't here, as someone may have joined on another device. */
      findJoined: async (): Promise<string[]> => {
        if (!user) throw new Error('Nobody is logged in to Nostr');
        const links = await engine.ankhLinks([user.pubkey], relays);
        return links.map(({ identity }) => identity).filter((identity) => identity !== made?.account.identity && !accounts.some((a) => a.identity === identity));
      },
      /** Makes an account that goes with the Nostr one in use, and has its profile. */
      create: async (): Promise<string> => {
        if (!user) throw new Error('Nobody is logged in to Nostr');
        if (made?.pubkey !== user.pubkey) made = { pubkey: user.pubkey, account: await engine.create(relays) };
        const { account } = made;
        await join(account);
        made = undefined;
        const mine = nostrAccountOf(account.identity);
        if (mine) setNostrAccountOf(account.identity, { ...mine, profileOf: 0 });
        return account.identity;
      },
    };
  }, [user, relays, accounts, link]);
}

/**
 * Has the Ankh profile say what the Nostr one does, for an account that was made
 * to go with it, until it's changed by itself. One that fails is tried again
 * with the next change, or the next time that Ditto starts.
 */
export function useAnkhProfileUpkeep(): void {
  const { metadata, event } = useCurrentUserProfile();
  const { me } = useAnkhUser();
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const mine = useNostrAccounts()[me ?? ''];
  const tried = useRef<string>(undefined);

  useEffect(() => {
    if (!me || !metadata || !event || mine?.profileOf === undefined || event.pubkey !== mine.pubkey || event.created_at <= mine.profileOf) return;
    if (tried.current === event.id) return;
    tried.current = event.id;
    void (async () => {
      const { records: [before] } = await engine.query({ where: { kind: PROFILE_KIND, slot: '', author: me }, limit: 1 }, relays);
      const body = await profileFromNostr(me, metadata, (before && asProfile(before)) || {}, relays);
      // Changed by itself in the meantime, or it's another account's turn.
      const now = nostrAccountOf(me);
      if (now?.profileOf === undefined || now.pubkey !== event.pubkey) return;
      if (!before || cidOf(before.body) !== cidOf(body)) {
        const record = await engine.publish(me, { kind: PROFILE_KIND, slot: '', ...(before ? { published: before.published } : {}), body }, relays, { replaces: before?.id ?? null });
        client.setQueryData(profileKey(me), record);
      }
      client.setQueryData(profileThemeKey(me), await publishLooks(me, { shape: getAvatarShape(metadata) ?? null }, relays));
      tried.current = undefined;
      setNostrAccountOf(me, { ...now, profileOf: event.created_at });
    })().catch((e) => console.warn('The Ankh account still has the old profile:', e));
  }, [me, metadata, event, mine, relays, client]);
}
