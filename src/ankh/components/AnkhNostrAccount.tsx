// Which Nostr account goes with the Ankh one in use.

import { useQuery } from '@tanstack/react-query';
import { KeyRound, Loader2, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { NostrLoginFlow } from '@/components/auth/NostrLoginFlow';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useAuthor } from '@/hooks/useAuthor';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { toast } from '@/hooks/useToast';
import { getAvatarShape } from '@/lib/avatarShape';
import { profileName } from '@/lib/getDisplayName';
import * as nip19 from '@/lib/nip19';
import { SignerRejectedError } from '@/lib/signerAccount';

import { AnkhEngineError } from '../engine';
import type { AnkhAccount } from '../engine/types';
import { useNostrCopying, useNostrLinking } from '../hooks/useNostrAccount';
import { useNostrLink } from '../hooks/useNostrLinks';
import { describeAnkhError } from '../lib/errors';

function Row({ pubkey, note, children }: { pubkey: string; note?: ReactNode; children: ReactNode }) {
  const { data } = useAuthor(pubkey);
  const name = profileName(data?.metadata) || `${nip19.npubEncode(pubkey).slice(0, 12)}…`;
  return (
    <li className="inset-well flex items-center gap-3 py-2 pl-3 pr-2">
      <Avatar shape={getAvatarShape(data?.metadata)} className="size-9">
        <AvatarImage src={data?.metadata?.picture} alt="" />
        <AvatarFallback className="bg-primary/20 text-primary text-sm"><AvatarInitial name={profileName(data?.metadata)} id={pubkey} /></AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <bdi className="block truncate text-sm font-medium">{name}</bdi>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {children}
    </li>
  );
}

export function AnkhNostrAccount({ account }: { account: AnkhAccount }) {
  const intl = useIntl();
  const me = account.identity;
  const { users } = useCurrentUser();
  const { link: current, isLoading, isError, refetch } = useNostrLink(me);
  const { link, unlink, ownPubkey } = useNostrLinking();
  const { copies, setCopies } = useNostrCopying();
  const [busy, setBusy] = useState<string>();
  const [adding, setAdding] = useState(false);
  // An account that Ditto may only use from afar doesn't have its secret here.
  const { data: own } = useQuery({ queryKey: ['ankh', 'own-nostr-pubkey', me], queryFn: () => ownPubkey(me), enabled: account.via === 'here', staleTime: Infinity });

  const act = async (which: string, action: () => Promise<void>) => {
    setBusy(which);
    try {
      await action();
    } catch (e) {
      console.error('Failed to change the linked Nostr account:', e);
      if (e instanceof AnkhEngineError) toast({ title: describeAnkhError(intl, e), variant: 'destructive' });
      else {
        toast({
          title: intl.formatMessage({ id: 'ankh.nostr.failed', defaultMessage: "That Nostr account didn't sign" }),
          description: e instanceof SignerRejectedError ? undefined : intl.formatMessage({ id: 'ankh.nostr.failedDescription', defaultMessage: "Check that its signer is open, then try again. If it's a remote signer, it may need your OK." }),
          variant: 'destructive',
        });
      }
    } finally {
      setBusy(undefined);
    }
  };

  const linked = current?.pubkey;
  const here = [...new Set(users.map((u) => u.pubkey))];
  const linkButton = (which: string, name: string, action: () => Promise<void>) => (
    <Button size="sm" className="gap-2 rounded-full" disabled={!!busy} onClick={() => void act(which, action)} aria-label={name}>
      {busy === which && <Loader2 className="size-4 animate-spin" />}<FormattedMessage id="ankh.nostr.link" defaultMessage="Link" />
    </Button>
  );
  const unlinkButton = (
    <Button variant="outline" size="sm" className="gap-2 rounded-full" disabled={!!busy} onClick={() => void act('none', () => unlink(me))}>
      {busy === 'none' && <Loader2 className="size-4 animate-spin" />}<FormattedMessage id="ankh.nostr.unlink" defaultMessage="Unlink" />
    </Button>
  );

  return (
    <>
      <p className="text-sm text-muted-foreground"><FormattedMessage id="ankh.nostr.description" defaultMessage="Link a Nostr account to post to both networks at once. Anyone can see that the two are both yours." /></p>
      {isLoading ? <Skeleton className="h-14 w-full rounded-2xl" /> : isError ? (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground"><FormattedMessage id="ankh.error.unavailable" defaultMessage="The relay isn't answering. Check your connection and try again." /></p>
          <Button variant="outline" size="sm" className="rounded-full" onClick={() => void refetch()}><FormattedMessage id="ankh.copy.retry" defaultMessage="Try again" /></Button>
        </div>
      ) : (
        <>
          <ul className="space-y-2">
            {linked && !here.includes(linked) && (
              <Row pubkey={linked} note={<FormattedMessage id="ankh.nostr.notHere" defaultMessage="Linked, but not logged in here. Log in to it to post to both." />}>{unlinkButton}</Row>
            )}
            {here.map((pubkey) => (
              <Row key={pubkey} pubkey={pubkey} note={linked === pubkey && <FormattedMessage id="ankh.nostr.linked" defaultMessage="Linked" />}>
                {linked === pubkey ? unlinkButton : linkButton(pubkey, intl.formatMessage({ id: 'ankh.nostr.linkThis', defaultMessage: 'Link this Nostr account' }), () => link(me, { pubkey }))}
              </Row>
            ))}
            {own && !here.includes(own) && (
              <li className="inset-well flex items-center gap-3 py-2 pl-3 pr-2">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><KeyRound className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium"><FormattedMessage id="ankh.nostr.own" defaultMessage="A Nostr account of its own" /></p>
                  <p className="text-xs text-muted-foreground"><FormattedMessage id="ankh.nostr.ownDescription" defaultMessage="Made from your Ankh secret, so there's nothing more to save." /></p>
                </div>
                {linkButton('own', intl.formatMessage({ id: 'ankh.nostr.linkOwn', defaultMessage: 'Link a Nostr account made from your Ankh secret' }), () => link(me, 'own'))}
              </li>
            )}
          </ul>
          <Button variant="ghost" size="sm" className="gap-2 rounded-full" disabled={!!busy} onClick={() => setAdding(true)}>
            <Plus className="size-4" /><FormattedMessage id="ankh.nostr.add" defaultMessage="Log in to another Nostr account" />
          </Button>
          {copies !== undefined && (
            <label className="flex items-center justify-between gap-4 py-1">
              <span className="space-y-0.5">
                <span className="block text-sm font-medium"><FormattedMessage id="ankh.nostr.copies" defaultMessage="Post to both" /></span>
                <span className="block text-xs text-muted-foreground"><FormattedMessage id="ankh.nostr.copiesDescription" defaultMessage="What you post on Ankh from this device goes to Nostr too. You can change it for each post." /></span>
              </span>
              <Switch checked={copies} onCheckedChange={setCopies} />
            </label>
          )}
        </>
      )}
      <NostrLoginFlow isOpen={adding} onClose={() => setAdding(false)} onLogin={() => setAdding(false)} />
    </>
  );
}
