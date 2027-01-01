import { untilOf } from '@ankh-protocol/ankh/record';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useIntl } from 'react-intl';

import { toast } from '@/hooks/useToast';

import { addAnkhAccount } from '../accounts';
import { engine } from '../engine';
import type { AnkhAccount } from '../engine/types';
import { useAnkhRelays } from './useAnkh';

const compact = (text: string) => text.replace(/\s+/g, '');

/** Whether something pasted is an Ankh account's secret, or a signing key of one, by how it starts. */
export const isAnkhCredential = (text: string): boolean => /^ankh-(secret|key):/.test(compact(text));

/** Logs in to Ankh, and brings that account to the front. */
export function useAnkhLogin() {
  const intl = useIntl();
  const relays = useAnkhRelays();
  const client = useQueryClient();

  const enter = useCallback(async (account: AnkhAccount) => {
    await addAnkhAccount(account);
    void client.invalidateQueries({ queryKey: ['ankh'] });
  }, [client]);

  /** With an `ankh-key:`, or else a secret, which may lack its `ankh-secret:`. */
  const enterWith = useCallback(async (text: string) => {
    if (!compact(text).startsWith('ankh-key:')) return enter(await engine.restore(text, relays));
    const account = await engine.openKey(text, relays);
    await enter(account);
    const until = untilOf(account.keyRecord);
    if (until) {
      toast({
        title: intl.formatMessage({ id: 'ankh.login.keyEnds', defaultMessage: 'This key works until {date}' }, { date: intl.formatDate(until, { dateStyle: 'medium' }) }),
        description: intl.formatMessage({ id: 'ankh.login.keyEndsDescription', defaultMessage: 'After that, log in with a new one.' }),
      });
    }
  }, [enter, relays, intl]);

  return { enter, enterWith };
}
