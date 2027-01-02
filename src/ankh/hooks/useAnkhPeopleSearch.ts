import { PROFILE_KIND } from '@ankh-protocol/ankh/kinds';
import type { AnkhRecord } from '@ankh-protocol/ankh/record';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { containsBlockedTerm } from '@/lib/blockedTerms';

import { MAIN_PROTOCOL, type Protocol } from '../accounts';
import { engine } from '../engine';
import { readProfile } from '../lib/blocked';
import { useAnkhRelays, useFrontProtocol } from './useAnkh';
import { useMyAnkhFollows } from './useAnkhFollows';
import { useAnkhMuteFilter } from './useAnkhMuteFilter';
import { keepRecords } from './useAnkhRecords';
import { fetchNostrLink, useNostrLinksOf } from './useNostrLinks';

const LIMIT = 10;
const NONE: AnkhRecord[] = [];

/** People whose name has a word starting with `text`, without those who are blocked or whom the reader muted, and those whom they follow first. */
export function useAnkhPeopleSearch(text: string): string[] {
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const { identities: follows } = useMyAnkhFollows();
  const words = text.trim();
  const { data = NONE } = useQuery({
    queryKey: ['ankh', 'people', words.toLowerCase()],
    queryFn: async () => {
      const { records } = await engine.query({ where: { kind: PROFILE_KIND, 'body.name': { $autocomplete: words } }, limit: LIMIT }, relays);
      keepRecords(client, records);
      // Who's on Nostr too is known before they're shown, or some would go away again at once.
      await Promise.allSettled(records.map((e) => fetchNostrLink(client, e.author, relays)));
      return records;
    },
    enabled: words.length > 0 && relays.length > 0 && !containsBlockedTerm(words),
    placeholderData: (before) => before,
  });
  const isMuted = useAnkhMuteFilter(data);
  return useMemo(() => {
    const found = data.filter((e) => !isMuted(e) && !readProfile(e).blocked).map((e) => e.author);
    const followed = new Set(follows);
    return [...found.filter((identity) => followed.has(identity)), ...found.filter((identity) => !followed.has(identity))];
  }, [data, isMuted, follows]);
}

interface OnceOptions<T> {
  /** Undefined for what isn't a person. Has to be the same function each time. */
  pubkeyOf: (found: T) => string | undefined;
  /** The network that whoever is on both is shown of: that of the account in front, unless it says. */
  first?: Protocol;
  /** The most people of Ankh's. */
  most?: number;
}

/** What a search found on each network, with whoever is on both only once. */
export function useOncePerPerson<T>(onAnkh: string[], onNostr: T[], { pubkeyOf, first, most = LIMIT }: OnceOptions<T>): [string[], T[]] {
  const accounts = useNostrLinksOf(onAnkh);
  const front = useFrontProtocol() ?? MAIN_PROTOCOL;
  const kept = first ?? front;
  return useMemo(() => {
    if (kept === 'ankh') {
      const shown = onAnkh.slice(0, most);
      const there = new Set(shown.map((identity) => accounts.get(identity)));
      return [shown, onNostr.filter((found) => !there.has(pubkeyOf(found) ?? ''))];
    }
    const there = new Set(onNostr.map(pubkeyOf));
    return [onAnkh.filter((identity) => !there.has(accounts.get(identity) ?? '')).slice(0, most), onNostr];
  }, [onAnkh, onNostr, accounts, pubkeyOf, kept, most]);
}
