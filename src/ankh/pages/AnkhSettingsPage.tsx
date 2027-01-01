import { relayUrlFrom } from '@ankh-protocol/ankh/address';
import { isIdentity } from '@ankh-protocol/ankh/algs';
import { PROFILE_KIND } from '@ankh-protocol/ankh/kinds';
import { allowOf, untilOf } from '@ankh-protocol/ankh/record';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link, useLocation } from 'react-router-dom';

import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLayoutOptions } from '@/contexts/LayoutContext';
import { useAppContext } from '@/hooks/useAppContext';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import { toast } from '@/hooks/useToast';

import { AnkhDeleteDialog } from '../components/AnkhDeleteDialog';
import { AnkhDevices } from '../components/AnkhDevices';
import { AnkhIcon } from '../components/AnkhIcon';
import { AnkhNostrAccount } from '../components/AnkhNostrAccount';
import { AnkhAvatar, useAnkhName } from '../components/AnkhPerson';
import { AnkhProfileForm } from '../components/AnkhProfileForm';
import { AnkhSecret } from '../components/AnkhSecret';
import { askForAnkh } from '../components/askForAnkh';
import { engine } from '../engine';
import { useAnkhRelays, useAnkhUser } from '../hooks/useAnkh';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { useAnkhMutes } from '../hooks/useAnkhMutes';
import { isRelayForAll } from '../lib/relayUrls';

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
      <p className="text-sm text-muted-foreground"><FormattedMessage id="ankh.settings.relaysDescription" defaultMessage="Where Ditto reads Ankh from, and where your posts go." /></p>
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
  const { mutes } = useAnkhMutes();
  const main = useRef<HTMLElement>(null);
  const [deleting, setDeleting] = useState(false);
  const muted = [...new Set(mutes.map((e) => e.body.subject as string))].filter((s) => isIdentity(s));
  const local = account?.via === 'here' ? account : undefined;
  const key = account?.via === 'key' ? account.keyRecord : undefined;
  const keyUntil = key && untilOf(key);

  useSeoMeta({ title: `${intl.formatMessage({ id: 'ankh.settings.title', defaultMessage: 'Ankh account' })} | ${config.appName}` });
  useLayoutOptions({});
  useEffect(() => {
    if (ready && hash) main.current?.querySelector(hash)?.scrollIntoView();
  }, [ready, hash]);

  return (
    <main ref={main} className="min-h-dvh">
      <PageHeader title={intl.formatMessage({ id: 'ankh.settings.title', defaultMessage: 'Ankh account' })} icon={<AnkhIcon className="size-5" />} backTo="/settings" alwaysShowBack />
      {!me && ready && (
        <div className="space-y-4 px-8 py-12 text-center border-b border-border-subtle">
          <p className="text-muted-foreground"><FormattedMessage id="ankh.settings.loggedOut" defaultMessage="You aren't logged in to Ankh." /></p>
          <Button className="rounded-full" onClick={askForAnkh}><FormattedMessage id="ankh.login.submit" defaultMessage="Log in" /></Button>
        </div>
      )}
      {me && <Section title={<FormattedMessage id="ankh.settings.profile" defaultMessage="Profile" />}><AnkhProfileForm key={me} /></Section>}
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
      {account && <Section id="nostr" title="Nostr"><AnkhNostrAccount key={account.identity} account={account} /></Section>}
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
