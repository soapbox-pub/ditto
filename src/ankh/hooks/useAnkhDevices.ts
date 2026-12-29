// The devices that can sign for an account, each by a key of its own, and
// keeping this one's key going (spec 01 §7).

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { keepKeyRecord } from '../accounts';
import { engine } from '../engine';
import type { LocalAccount } from '../engine/types';
import { useAnkhRelays, useAnkhUser } from './useAnkh';

/** A key with less time left than this is renewed. */
const RENEW_MS = 30 * 24 * 60 * 60_000;
/** Renewing takes a while and isn't urgent, so what the user came for goes first. */
const LATER_MS = 15_000;

const devicesKey = (identity: string) => ['ankh', 'devices', identity];

export function useAnkhDevices(identity: string) {
  const relays = useAnkhRelays();
  return useQuery({ queryKey: devicesKey(identity), queryFn: () => engine.devices(identity, relays) });
}

/** Has a device sign no more. Resolves to the relays that didn't hear of it. */
export function useRemoveAnkhDevice(identity: string) {
  const relays = useAnkhRelays();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ slot, lost }: { slot: string; lost: boolean }) => engine.removeDevice(identity, slot, lost, relays),
    onSettled: () => client.invalidateQueries({ queryKey: devicesKey(identity) }),
  });
}

/** When an account's key stops signing. Those from before keys had an end are to get one. */
const endOf = ({ keyRecord }: LocalAccount): number => (typeof keyRecord.body.until === 'string' ? Date.parse(keyRecord.body.until) : 0);

/** Renews the key of the account in use before it ends. For one place in the app that's always there. */
export function useAnkhKeyRenewal(): void {
  const relays = useAnkhRelays();
  const { account } = useAnkhUser();
  const local = account?.via === 'here' ? account : undefined;
  const end = local ? endOf(local) : 0;
  useQuery({
    queryKey: ['ankh', 'renewal', local?.identity ?? '', end],
    queryFn: async () => {
      if (end === 0 || end > Date.now()) await new Promise((done) => setTimeout(done, LATER_MS));
      await keepKeyRecord(await engine.extend(local!, relays));
      return true;
    },
    enabled: !!local && relays.length > 0 && end < Date.now() + RENEW_MS,
    staleTime: Infinity,
    // One that failed, as when offline, is tried again once there's a connection.
    retry: false,
    refetchOnReconnect: (query) => query.state.status === 'error',
  });
}
