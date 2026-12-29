// The devices that an account is logged in on, and removing one.

import { useState } from 'react';
import { Loader2, MonitorSmartphone } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';

import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/hooks/useToast';

import type { Device, LocalAccount } from '../engine/types';
import { useAnkhDevices, useRemoveAnkhDevice } from '../hooks/useAnkhDevices';
import { describeAnkhError } from '../lib/errors';

const host = (relay: string) => relay.replace(/^https:\/\//, '');

function RemoveDialog({ identity, device, onClose }: { identity: string; device: Device; onClose: () => void }) {
  const intl = useIntl();
  const { mutateAsync: remove, isPending, variables } = useRemoveAnkhDevice(identity);
  const act = async (lost: boolean) => {
    try {
      const missed = await remove({ slot: device.slot, lost });
      if (missed.length > 0) {
        toast({
          title: intl.formatMessage({ id: 'ankh.devices.missed', defaultMessage: "Some relays didn't hear of it" }),
          description: intl.formatMessage({ id: 'ankh.devices.missedDescription', defaultMessage: 'Remove it again once these are back: {relays}' }, { relays: intl.formatList(missed.map(host)) }),
          variant: 'destructive',
        });
      } else toast({ title: intl.formatMessage({ id: 'ankh.devices.removed', defaultMessage: 'Device removed' }) });
      onClose();
    } catch (e) {
      toast({ title: describeAnkhError(intl, e), variant: 'destructive' });
    }
  };
  return (
    <AlertDialog open onOpenChange={() => !isPending && onClose()}>
      <AlertDialogContent className="max-w-[400px] rounded-2xl p-6">
        <AlertDialogTitle className="text-base font-bold"><FormattedMessage id="ankh.devices.remove.title" defaultMessage="Remove this device?" /></AlertDialogTitle>
        <AlertDialogDescription>
          <FormattedMessage id="ankh.devices.remove.description" defaultMessage="It can't post as you any more. But if it has your secret, whoever holds it can log in again, and nobody can change your secret." />
        </AlertDialogDescription>
        <div className="flex flex-col gap-2">
          <Button className="rounded-full gap-2" disabled={isPending} onClick={() => void act(false)}>
            {isPending && !variables?.lost && <Loader2 className="size-4 animate-spin" />}<FormattedMessage id="ankh.devices.remove.unused" defaultMessage="I don't use it any more" />
          </Button>
          <Button variant="destructive" className="rounded-full gap-2" disabled={isPending} onClick={() => void act(true)}>
            {isPending && variables?.lost && <Loader2 className="size-4 animate-spin" />}<FormattedMessage id="ankh.devices.remove.lost" defaultMessage="It was lost or stolen" />
          </Button>
          <AlertDialogCancel className="rounded-full" disabled={isPending}><FormattedMessage id="common.cancel" defaultMessage="Cancel" /></AlertDialogCancel>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function AnkhDevices({ account }: { account: LocalAccount }) {
  const intl = useIntl();
  const { data: devices, isLoading, isError, refetch } = useAnkhDevices(account.identity);
  const [removing, setRemoving] = useState<Device>();
  const own = account.keyRecord.slot;
  const day = (time: string) => intl.formatDate(time, { dateStyle: 'medium' });
  const sorted = [...(devices ?? [])].sort((a, b) => Number(b.slot === own) - Number(a.slot === own) || (b.used ?? b.added).localeCompare(a.used ?? a.added));

  return (
    <>
      <p className="text-sm text-muted-foreground"><FormattedMessage id="ankh.devices.description" defaultMessage="Everywhere you're logged in. One that isn't used for 90 days drops off by itself." /></p>
      {isLoading && <Skeleton className="h-14 rounded-2xl" />}
      {isError && <Button variant="outline" size="sm" className="rounded-full" onClick={() => void refetch()}><FormattedMessage id="ankh.feed.retry" defaultMessage="Try again" /></Button>}
      <ul className="space-y-2">
        {sorted.map((device) => (
          <li key={device.slot} className="inset-well flex items-center gap-3 py-2 pl-4 pr-2 text-sm">
            <MonitorSmartphone className="size-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {device.slot === own
                  ? <FormattedMessage id="ankh.devices.this" defaultMessage="This device" />
                  : device.limited
                    ? <FormattedMessage id="ankh.devices.app" defaultMessage="An app with limits" />
                    : <FormattedMessage id="ankh.devices.other" defaultMessage="Another device" />}
              </p>
              <p className="text-xs text-muted-foreground">
                {device.used
                  ? <FormattedMessage id="ankh.devices.used" defaultMessage="Since {added} · last posted {used}" values={{ added: day(device.added), used: day(device.used) }} />
                  : <FormattedMessage id="ankh.devices.unused" defaultMessage="Since {added}" values={{ added: day(device.added) }} />}
              </p>
            </div>
            {device.slot !== own && <Button variant="ghost" size="sm" className="rounded-full text-destructive hover:text-destructive" onClick={() => setRemoving(device)}><FormattedMessage id="ankh.devices.remove" defaultMessage="Remove" /></Button>}
          </li>
        ))}
      </ul>
      {removing && <RemoveDialog identity={account.identity} device={removing} onClose={() => setRemoving(undefined)} />}
    </>
  );
}
