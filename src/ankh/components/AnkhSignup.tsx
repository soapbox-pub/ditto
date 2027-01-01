// Joining Ditto with an Ankh account: what that is, a theme, who you are, your
// secret.

import { PROFILE_KIND } from '@ankh-protocol/ankh/kinds';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { DittoLogo } from '@/components/DittoLogo';
import { ThemePicker } from '@/components/onboarding/ThemePicker';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUserProfile } from '@/hooks/useCurrentUser';
import { toast } from '@/hooks/useToast';
import { profileName } from '@/lib/getDisplayName';
import * as nip19 from '@/lib/nip19';
import { beginSignupThemeCapture, endSignupThemeCapture, takeSignupThemeDraft } from '@/lib/signupTheme';

import { addAnkhAccount, MAIN_PROTOCOL, useAnkhAccounts } from '../accounts';
import { engine } from '../engine';
import type { LocalAccount } from '../engine/types';
import { useAnkhRelays } from '../hooks/useAnkh';
import { profileKey, profileThemeKey } from '../hooks/useAnkhRecords';
import { useNostrLinking } from '../hooks/useNostrAccount';
import { describeAnkhError } from '../lib/errors';
import { publishLooks } from '../lib/publishLooks';
import { profileBody, type AnkhProfileDraft } from '../lib/profile';
import { AnkhExperiment } from './AnkhExperiment';
import { AnkhIcon } from './AnkhIcon';
import { AnkhProfileFields } from './AnkhProfileForm';
import { AnkhSecret } from './AnkhSecret';

type Step = 'about' | 'theme' | 'profile' | 'secret';

interface AnkhSignupProps {
  onComplete: () => void;
  onCancel: () => void;
  onNostr: () => void;
}

export function AnkhSignup({ onComplete, onCancel, onNostr }: AnkhSignupProps) {
  const intl = useIntl();
  const relays = useAnkhRelays();
  const client = useQueryClient();
  const { user, metadata } = useCurrentUserProfile();
  const { config } = useAppContext();
  const { accounts } = useAnkhAccounts();
  const [steps] = useState<Step[]>([
    // Whoever takes the smaller of two choices should know what it is.
    ...(MAIN_PROTOCOL === 'ankh' ? [] : ['about' as const]),
    // The theme belongs to the Nostr account that's logged in, if one is.
    ...(user ? [] : ['theme' as const]),
    'profile', 'secret',
  ]);
  const [step, setStep] = useState<Step>(steps[0]);
  const goOn = () => setStep(steps[steps.indexOf(step) + 1]);
  const [draft, setDraft] = useState<AnkhProfileDraft>({ name: '', content: '' });
  const [made, setMade] = useState<LocalAccount>();
  const [busy, setBusy] = useState(false);
  // Most people are on the main network, so a newcomer who isn't would have few to talk to.
  const [onNostrToo, setOnNostrToo] = useState(!user && MAIN_PROTOCOL === 'nostr');
  const { link } = useNostrLinking();
  const nostrName = user && (profileName(metadata) || `${nip19.npubEncode(user.pubkey).slice(0, 12)}…`);
  const account = accounts.find((a): a is LocalAccount => a.via === 'here' && a.identity === made?.identity);

  // A theme picked here is the new account's, not that of one that's logged in already.
  useEffect(() => {
    beginSignupThemeCapture();
    return () => {
      endSignupThemeCapture();
      takeSignupThemeDraft();
    };
  }, []);

  const create = async () => {
    setBusy(true);
    try {
      let mine = made;
      if (!mine) {
        mine = await engine.create(relays);
        // It's kept before anything else can go wrong: the account exists now.
        await addAnkhAccount(mine);
        setMade(mine);
      }
      const body = await profileBody(mine.identity, draft, {}, relays);
      if (Object.keys(body).length > 0) {
        client.setQueryData(profileKey(mine.identity), await engine.publish(mine.identity, { kind: PROFILE_KIND, slot: '', body }, relays));
      }
      const theme = steps.includes('theme') && config.autoShareTheme && config.theme === 'custom' ? config.customTheme : undefined;
      if (draft.shape || theme) {
        // The account is fine without it, and it can be set later.
        const looks = await publishLooks(mine.identity, { shape: draft.shape || null, theme }, relays).catch((e) => console.error('Failed to publish the look of a new profile:', e));
        if (looks) client.setQueryData(profileThemeKey(mine.identity), looks);
      }
      if (onNostrToo) {
        // The account is fine without it too.
        await link(mine.identity, user ? { pubkey: user.pubkey } : 'own').catch((e) => {
          console.error('Failed to link a Nostr account:', e);
          toast({
            title: intl.formatMessage({ id: 'ankh.signup.nostrFailed', defaultMessage: "Your account is ready, but it isn't on Nostr yet" }),
            description: intl.formatMessage({ id: 'ankh.signup.nostrFailedDescription', defaultMessage: 'You can link a Nostr account in your Ankh settings.' }),
            variant: 'destructive',
          });
        });
      }
      setStep('secret');
    } catch (e) {
      toast({ title: describeAnkhError(intl, e), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const next = 'w-full gap-2 rounded-full h-12';
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="h-1 bg-muted safe-area-top">
        <div className="h-full bg-primary transition-all duration-500 ease-out" style={{ width: `${((steps.indexOf(step) + 1) / steps.length) * 100}%` }} />
      </div>
      <div className="flex flex-1 flex-col overflow-y-auto">
        <div key={step} className="mx-auto my-auto w-full max-w-md space-y-8 px-6 py-12 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-4 motion-safe:duration-300">
          {step === 'about' && (
            <>
              <div className="flex flex-col items-center gap-4 text-center">
                <AnkhIcon className="size-16 text-primary" />
                <h1 className="text-2xl font-bold tracking-tight"><FormattedMessage id="onboarding.ankh" defaultMessage="Sign up with Ankh" /></h1>
                <AnkhExperiment />
                <p className="text-sm text-muted-foreground"><FormattedMessage id="ankh.signup.about" defaultMessage="Ankh is a new network we're building, with accounts made to withstand quantum computers. Few people are on it yet, and while we're testing, what's there may be erased." /></p>
              </div>
              <Button size="lg" className={next} onClick={goOn}><FormattedMessage id="ankh.signup.continue" defaultMessage="Continue" /><ChevronRight className="size-4" /></Button>
            </>
          )}
          {step === 'theme' && (
            <>
              <div className="flex flex-col items-center gap-4 text-center">
                <DittoLogo size={72} />
                <h1 className="text-2xl font-bold tracking-tight"><FormattedMessage id="ankh.signup.theme" defaultMessage="Pick a look" /></h1>
              </div>
              <ThemePicker />
              <Button size="lg" className={next} onClick={goOn}><FormattedMessage id="ankh.signup.continue" defaultMessage="Continue" /><ChevronRight className="size-4" /></Button>
            </>
          )}
          {step === 'profile' && (
            <>
              <div className="space-y-2">
                <h1 className="text-2xl font-bold tracking-tight"><FormattedMessage id="ankh.signup.profile" defaultMessage="Who are you?" /></h1>
                <p className="text-sm text-muted-foreground"><FormattedMessage id="ankh.signup.profileDescription" defaultMessage="Anything you like. You can change it later, or leave it empty for now." /></p>
              </div>
              <AnkhProfileFields draft={draft} onChange={setDraft} />
              <label className="flex items-center justify-between gap-4">
                <span className="min-w-0 space-y-0.5">
                  <span className="block text-sm font-medium">
                    {nostrName
                      ? <FormattedMessage id="ankh.signup.linkNostr" defaultMessage="Link to {name} on Nostr" values={{ name: <bdi>{nostrName}</bdi> }} />
                      : <FormattedMessage id="ankh.signup.onNostr" defaultMessage="Be on Nostr too" />}
                  </span>
                  <span className="block text-xs text-muted-foreground"><FormattedMessage id="ankh.signup.onNostrDescription" defaultMessage="Your posts go to both networks. Anyone can see that both accounts are yours." /></span>
                </span>
                <Switch checked={onNostrToo} onCheckedChange={setOnNostrToo} disabled={busy} />
              </label>
              <Button size="lg" className={next} disabled={busy} onClick={() => void create()}>
                {busy ? <><Loader2 className="size-4 animate-spin" /><FormattedMessage id="ankh.signup.creating" defaultMessage="Creating your account" /></> : <FormattedMessage id="ankh.signup.create" defaultMessage="Create account" />}
              </Button>
            </>
          )}
          {step === 'secret' && account && (
            <>
              <div className="space-y-2 text-center">
                <h1 className="text-2xl font-bold tracking-tight"><FormattedMessage id="ankh.signup.secret" defaultMessage="Save your secret code" /></h1>
                <p className="text-sm text-muted-foreground"><FormattedMessage id="ankh.signup.secretDescription" defaultMessage="It's how you log in elsewhere. There's no password, and nobody can reset it, so keep it somewhere safe, like a password manager." /></p>
              </div>
              <AnkhSecret account={account} />
              <Button size="lg" variant={account.saved ? 'default' : 'ghost'} className={next} onClick={onComplete}>
                {account.saved ? <FormattedMessage id="ankh.signup.finish" defaultMessage="Let's go" /> : <FormattedMessage id="ankh.signup.later" defaultMessage="I'll save it later" />}
              </Button>
            </>
          )}
          {step !== 'secret' && !made && (
            <div className="flex flex-col items-center gap-1">
              <Button variant="link" size="sm" disabled={busy} onClick={onNostr}><FormattedMessage id="ankh.signup.nostr" defaultMessage="Sign up with Nostr instead" /></Button>
              <Button variant="link" size="sm" disabled={busy} className="text-muted-foreground" onClick={onCancel}><FormattedMessage id="common.cancel" defaultMessage="Cancel" /></Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
