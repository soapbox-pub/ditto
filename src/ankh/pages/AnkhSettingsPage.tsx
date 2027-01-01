import { relayUrlFrom } from '@ankh-protocol/ankh/address';
import { isIdentity } from '@ankh-protocol/ankh/algs';
import { PROFILE_KIND } from '@ankh-protocol/ankh/kinds';
import { allowOf, untilOf } from '@ankh-protocol/ankh/record';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link, useLocation } from 'react-router-dom';

import { IntroImage } from '@/components/IntroImage';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useLayoutOptions } from '@/contexts/LayoutContext';
import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useLoggedInAccounts } from '@/hooks/useLoggedInAccounts';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import { toast } from '@/hooks/useToast';

import { bringToFront, switchAnkhAccount } from '../accounts';
import { AnkhDeleteDialog } from '../components/AnkhDeleteDialog';
import { AnkhDevices } from '../components/AnkhDevices';
import { AnkhExperiment } from '../components/AnkhExperiment';
import { AnkhIcon } from '../components/AnkhIcon';
import { AnkhNostrAccount } from '../components/AnkhNostrAccount';
import { AnkhAvatar, useAnkhName } from '../components/AnkhPerson';
import { AnkhProfileForm } from '../components/AnkhProfileForm';
import { AnkhSecret } from '../components/AnkhSecret';
import { offerAnkh } from '../components/askForAnkh';
import { leaveAnkh } from '../components/leaveAnkh';
import { PostToBoth } from '../components/PostToBoth';
import { engine } from '../engine';
import { useAnkhRelays, useAnkhUser, useFrontProtocol } from '../hooks/useAnkh';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { useAnkhCopying } from '../hooks/useAnkhCopying';
import { useAnkhMutes } from '../hooks/useAnkhMutes';
import { useChosenAccount } from '../hooks/useNostrAccount';
import { isRelayForAll } from '../lib/relayUrls';
import { useNostrAccounts } from '../nostrAccounts';

const MOST_RELAYS = 8;
/** The most homes that a homes record names (spec 13 §1). */
const MOST_HOMES = 3;

function Section({ id, title, children }: { id?: string; title: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-3 px-4 py-5 border-b border-border-subtle last:border-0">
      <h2 className="font-bold text-lg">{title}</h2>
      {children}
    </section>
  );
}

/** Whether someone on Nostr is on Ankh as well. */
function OnAnkhToo() {
  const { me } = useAnkhUser();
  const { copies, setCopies, isUnlinked, relink, isRelinking } = useAnkhCopying();
  return (
    <section className="space-y-3 px-4 py-5 border-b border-border-subtle">
      <div className="flex items-center gap-4">
        <IntroImage src="/ankh-intro.png" size="w-28" />
        <div className="min-w-0 flex-1 space-y-2">
          <label className="flex items-center justify-between gap-4">
            <span className="flex flex-wrap items-center gap-2"><span className="font-bold text-lg"><FormattedMessage id="ankh.join.title" defaultMessage="Be on Ankh too" /></span><AnkhExperiment /></span>
            <Switch checked={!!me} onCheckedChange={(on) => (on ? offerAnkh() : me && void leaveAnkh(me))} />
          </label>
          <p className="text-sm text-muted-foreground">
            {me
              ? <FormattedMessage id="ankh.settings.turnOff" defaultMessage="Turning this off logs you out of Ankh here, and leaves what's there." />
              : <FormattedMessage id="ankh.join.description" defaultMessage="Ankh is a new network we're building, with accounts made to withstand quantum computers. Your posts go there as well, and Nostr stays as it is." />}
          </p>
        </div>
      </div>
      {copies !== undefined && <PostToBoth isOn={copies} onChange={setCopies} />}
      {isUnlinked && (
        <div className="inset-well flex items-center gap-3 p-3">
          <p className="min-w-0 flex-1 text-sm"><FormattedMessage id="ankh.settings.unlinked" defaultMessage="Ankh no longer has the link to your Nostr account, so your posts don't go there." /></p>
          <Button size="sm" className="gap-2 rounded-full" disabled={isRelinking} onClick={() => void relink()}>
            {isRelinking && <Loader2 className="size-4 animate-spin" />}<FormattedMessage id="ankh.settings.relink" defaultMessage="Link again" />
          </Button>
        </div>
      )}
    </section>
  );
}

/** Which of someone's two accounts comes first, for those who are on both networks. */
function ComesFirst({ me }: { me: string }) {
  const front = useFrontProtocol();
  const { currentUser, otherUsers, setLogin } = useLoggedInAccounts();
  const pubkey = useNostrAccounts()[me]?.pubkey;
  const nostr = [...(currentUser ? [currentUser] : []), ...otherUsers].find((a) => a.pubkey === pubkey);
  const copies = useChosenAccount()?.post;
  if (!nostr) return null;
  const [first, second] = front === 'nostr' ? ['Nostr', 'Ankh'] : ['Ankh', 'Nostr'];
  const change = () => {
    if (front === 'nostr') return void switchAnkhAccount(me);
    if (nostr !== currentUser) setLogin(nostr.id);
    bringToFront('nostr');
  };
  return (
    <Section title={<FormattedMessage id="ankh.settings.first" defaultMessage="Which comes first" />}>
      <p className="text-sm text-muted-foreground">
        <FormattedMessage id="ankh.settings.isFirst" defaultMessage="{network}: that's where you post." values={{ network: first }} />
        {copies && <>{' '}<FormattedMessage id="ankh.settings.getsCopy" defaultMessage="{network} gets a copy." values={{ network: second }} /></>}
      </p>
      <Button variant="outline" size="sm" className="rounded-full" onClick={change}>
        {front === 'nostr'
          ? <FormattedMessage id="ankh.settings.putAnkhFirst" defaultMessage="Put Ankh first" />
          : <FormattedMessage id="ankh.settings.putNostrFirst" defaultMessage="Put Nostr first" />}
      </Button>
    </Section>
  );
}

function Relays() {
  const intl = useIntl();
  const client = useQueryClient();
  const relays = useAnkhRelays();
  const { me } = useAnkhUser();
  const { updateConfig } = useAppContext();
  const { setHomes, attempt } = useAnkhActions();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<'add' | 'homes'>();
  const { data: homes, refetch } = useQuery({ queryKey: ['ankh', 'homes', me ?? ''], queryFn: async () => (await engine.homes(me!, relays)) ?? null, enabled: !!me });

  const set = (next: string[]) => {
    updateConfig((c) => ({ ...c, ankhRelays: next }));
    void client.invalidateQueries({ queryKey: ['ankh'] });
  };
  const add = async () => {
    setBusy('add');
    try {
      // A relay that's on Nostr too has the same address there, but for its scheme.
      const relay = relayUrlFrom(url.trim().replace(/^ws(s?):/i, 'http$1:'));
      if (!isRelayForAll(relay)) throw new Error('Not a relay that a web app can use');
      // Whether there's a relay there at all.
      await engine.query({ where: { kind: PROFILE_KIND }, limit: 1 }, [relay]);
      if (!relays.includes(relay)) set([...relays, relay]);
      setUrl('');
    } catch {
      toast({ title: intl.formatMessage({ id: 'ankh.settings.notARelay', defaultMessage: 'No Ankh relay answered at that address.' }), variant: 'destructive' });
    } finally {
      setBusy(undefined);
    }
  };
  // A home for files alone isn't among the relays that Ditto reads from, and stays.
  const files = homes?.files ?? [];
  const wanted = relays.filter((r) => !files.includes(r)).slice(0, MOST_HOMES - files.length);
  const moved = me && homes !== undefined && wanted.length > 0 && JSON.stringify(homes?.relays ?? []) !== JSON.stringify(wanted);

  return (
    <>
      <p className="text-sm text-muted-foreground">
        {me
          ? <FormattedMessage id="ankh.settings.relaysDescription" defaultMessage="Where Ditto reads Ankh from, and where your posts go." />
          : <FormattedMessage id="ankh.settings.relaysRead" defaultMessage="Where the posts from Ankh that you see come from." />}
      </p>
      <ul className="space-y-2">
        {relays.map((relay) => (
          <li key={relay} className="inset-well flex items-center gap-2 py-2 pl-4 pr-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{new URL(relay).host}</span>
            {homes?.relays.includes(relay) && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary"><FormattedMessage id="ankh.settings.home" defaultMessage="Home" /></span>}
            <Button variant="ghost" size="icon" className="size-8 rounded-full" onClick={() => set(relays.filter((r) => r !== relay))} aria-label={intl.formatMessage({ id: 'ankh.settings.removeRelay', defaultMessage: 'Remove {relay}' }, { relay })}><Trash2 className="size-4" /></Button>
          </li>
        ))}
      </ul>
      {relays.length < MOST_RELAYS && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="relay.example.com" inputMode="url" autoCapitalize="none" aria-label={intl.formatMessage({ id: 'ankh.settings.relayAddress', defaultMessage: 'Address of a relay' })} className="rounded-full text-base md:text-sm" />
          <Button type="submit" disabled={!url.trim() || !!busy} className="rounded-full">{busy === 'add' && <Loader2 className="size-4 animate-spin" />}<FormattedMessage id="ankh.settings.addRelay" defaultMessage="Add" /></Button>
        </form>
      )}
      {moved && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground"><FormattedMessage id="ankh.settings.homesDescription" defaultMessage="Your homes tell others where to find you. They aren't the relays above." /></p>
          <Button
            variant="outline"
            className="rounded-full"
            disabled={!!busy}
            onClick={() => {
              setBusy('homes');
              void attempt(() => setHomes(wanted, files)).then(() => refetch()).finally(() => setBusy(undefined));
            }}
          >
            {busy === 'homes' && <Loader2 className="size-4 animate-spin" />}<FormattedMessage id="ankh.settings.setHomes" defaultMessage="Make them my homes" />
          </Button>
        </div>
      )}
    </>
  );
}

function MutedPerson({ identity }: { identity: string }) {
  const name = useAnkhName(identity);
  const { mutesOf } = useAnkhMutes();
  const { unmute, attempt } = useAnkhActions();
  return (
    <li className="flex items-center gap-3 py-1.5">
      <AnkhAvatar identity={identity} className="size-9" />
      <bdi className="min-w-0 flex-1 truncate text-sm font-medium">{name}</bdi>
      <Button variant="outline" size="sm" className="rounded-full" onClick={() => void attempt(() => unmute(mutesOf(identity)))}><FormattedMessage id="ankh.settings.unmute" defaultMessage="Unmute" /></Button>
    </li>
  );
}

export function AnkhSettingsPage() {
  const intl = useIntl();
  const { config } = useAppContext();
  const { hash } = useLocation();
  const { me, account, ready } = useAnkhUser();
  const { user } = useCurrentUser();
  const isBesideNostr = useFrontProtocol() === 'nostr';
  const followsNostr = useNostrAccounts()[me ?? '']?.profileOf !== undefined;
  const { mutes } = useAnkhMutes();
  const main = useRef<HTMLElement>(null);
  const [deleting, setDeleting] = useState(false);
  const muted = [...new Set(mutes.map((e) => e.body.subject as string))].filter((s) => isIdentity(s));
  const local = account?.via === 'here' ? account : undefined;
  const key = account?.via === 'key' ? account.keyRecord : undefined;
  const keyUntil = key && untilOf(key);

  useSeoMeta({ title: `Ankh | ${config.appName}` });
  useLayoutOptions({});
  useEffect(() => {
    if (ready && hash) main.current?.querySelector(hash)?.scrollIntoView();
  }, [ready, hash]);

  return (
    <main ref={main} className="min-h-dvh">
      <PageHeader title="Ankh" icon={<AnkhIcon className="size-5" />} backTo="/settings" alwaysShowBack />
      {isBesideNostr && ready && <OnAnkhToo key={user?.pubkey} />}
      {!isBesideNostr && !me && ready && (
        <div className="space-y-4 px-8 py-12 text-center border-b border-border-subtle">
          <p className="text-muted-foreground"><FormattedMessage id="ankh.settings.loggedOut" defaultMessage="You aren't logged in to Ankh." /></p>
          <Button className="rounded-full" onClick={offerAnkh}><FormattedMessage id="ankh.login.submit" defaultMessage="Log in" /></Button>
        </div>
      )}
      {me && (
        <Section title={<FormattedMessage id="ankh.settings.profile" defaultMessage="Profile" />}>
          {followsNostr && <p className="text-sm text-muted-foreground"><FormattedMessage id="ankh.settings.profileOfNostr" defaultMessage="It's the same as your Nostr profile until you change it here." /></p>}
          <AnkhProfileForm key={me} />
        </Section>
      )}
      {local && (
        <Section id="secret" title={<FormattedMessage id="ankh.account.secret" defaultMessage="Your secret" />}>
          <p className="text-sm text-muted-foreground"><FormattedMessage id="ankh.settings.secretDescription" defaultMessage="It's how you log in on another device. Nobody can reset it." /></p>
          <AnkhSecret key={local.identity} account={local} />
        </Section>
      )}
      {local && <Section title={<FormattedMessage id="ankh.settings.devices" defaultMessage="Devices" />}><AnkhDevices key={local.identity} account={local} /></Section>}
      {key && (
        <Section title={<FormattedMessage id="ankh.settings.key" defaultMessage="Your key" />}>
          <p className="text-sm text-muted-foreground">
            {keyUntil
              ? <FormattedMessage id="ankh.settings.keyUntil" defaultMessage="You're logged in with a signing key, which works until {date} unless you revoke it." values={{ date: intl.formatDate(keyUntil, { dateStyle: 'medium' }) }} />
              : <FormattedMessage id="ankh.settings.keyDescription" defaultMessage="You're logged in with a signing key, which works until you revoke it." />}
            {allowOf(key) && <>{' '}<FormattedMessage id="ankh.settings.keyLimited" defaultMessage="It's only allowed to do some things." /></>}
            {' '}<FormattedMessage id="ankh.settings.keySecret" defaultMessage="To manage your keys and devices, use the app that has your secret." />
          </p>
        </Section>
      )}
      {account && !isBesideNostr && <Section id="nostr" title="Nostr"><AnkhNostrAccount key={account.identity} account={account} /></Section>}
      {me && <ComesFirst me={me} />}
      <Section title={<FormattedMessage id="ankh.settings.relays" defaultMessage="Relays" />}><Relays /></Section>
      {muted.length > 0 && <Section title={<FormattedMessage id="ankh.settings.muted" defaultMessage="Muted people" />}><ul>{muted.map((identity) => <MutedPerson key={identity} identity={identity} />)}</ul></Section>}
      <p className="px-4 py-5 text-sm"><Link to="/ankh/kinds" className="text-primary hover:underline"><FormattedMessage id="ankh.settings.kinds" defaultMessage="The kinds of record that Ditto uses" /></Link></p>
      {me && (
        <div className="flex justify-center py-6">
          <Button variant="ghost" className="rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setDeleting(true)}><FormattedMessage id="settings.deleteAccount" defaultMessage="Delete Account" /></Button>
        </div>
      )}
      <AnkhDeleteDialog open={deleting} onOpenChange={setDeleting} />
    </main>
  );
}
