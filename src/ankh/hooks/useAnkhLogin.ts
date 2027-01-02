import { untilOf } from '@ankh-protocol/ankh/record';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useIntl } from 'react-intl';

import { useAppContext } from '@/hooks/useAppContext';
import { useShareOrigin } from '@/hooks/useShareOrigin';
import { toast } from '@/hooks/useToast';

import { addAnkhAccount } from '../accounts';
import { AnkhEngineError, engine } from '../engine';
import type { AnkhAccount } from '../engine/types';
import { askExtension } from '../extension';
import { wanted } from '../lib/signerPermissions';
import { useAnkhRelays } from './useAnkh';

const compact = (text: string) => text.replace(/\s+/g, '');

/** Whether something pasted is an Ankh account's secret, or a signing key of one, by how it starts. */
export const isAnkhCredential = (text: string): boolean => /^ankh-(secret|key):/.test(compact(text));

/** Logs in to Ankh, and brings that account to the front, or does with it what `take` does. */
export function useAnkhLogin(take?: (account: AnkhAccount) => Promise<void>) {
  const intl = useIntl();
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const { config: { appName } } = useAppContext();
  const origin = useShareOrigin();

  const enter = useCallback(async (account: AnkhAccount) => {
    await (take ? take(account) : addAnkhAccount(account));
    void client.invalidateQueries({ queryKey: ['ankh'] });
  }, [client, take]);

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

  /** With an account that the user picks in the extension at `window.ankh`. Call it right after a click, or it may refuse to ask. */
  const enterByExtension = useCallback(async () => {
    const answer = await askExtension({ method: 'connect', params: { ...wanted(relays), client: { name: appName, url: origin } } });
    if ('error' in answer) throw new AnkhEngineError(answer.error);
    await enter(await engine.connected(answer.result));
  }, [enter, relays, appName, origin]);

  return { enter, enterWith, enterByExtension };
}
