import { cidOf } from '@ankh-protocol/ankh/codec';
import { DELETION_KIND } from '@ankh-protocol/ankh/kinds';
import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';

import { engine } from '../engine';
import { PROFILE_THEME_KIND } from '../kinds/definitions';
import { uploaderFor } from './attach';
import { asProfileTheme } from './bodies';
import { withHomes } from './homes';
import { changedLooks, type LooksChange } from './theme';

/**
 * Changes how `me`'s profile looks, starting from what relays have now: another
 * device may have changed the rest of it. Gives the record, or `null` when
 * there's nothing left for one to say.
 */
export async function publishLooks(me: string, change: LooksChange, relays: string[], nostrPubkey?: string): Promise<AnkhRecord | null> {
  const { records: [before] } = await engine.query({ where: { kind: PROFILE_THEME_KIND, slot: '', author: me }, limit: 1 }, await withHomes(me, relays));
  const body = await changedLooks(change, before && asProfileTheme(before), uploaderFor(me, relays), nostrPubkey);
  if (Object.keys(body).length === 0) {
    if (before) await engine.publish(me, { kind: DELETION_KIND, body: { addresses: [uriOf(before)] } }, relays);
    return null;
  }
  if (before && cidOf(before.body) === cidOf(body)) return before;
  return engine.publish(me, { kind: PROFILE_THEME_KIND, slot: '', ...(before ? { published: before.published } : {}), body }, relays, { replaces: before?.id ?? null });
}
