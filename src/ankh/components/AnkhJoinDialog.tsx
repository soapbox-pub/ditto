// Joining Ankh, for someone on Nostr: with an account that's made to go with
// theirs, or one that they have already. Their Nostr account stays in front.

import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/useToast';

import { useAnkhUser, useOtherAnkhAccounts } from '../hooks/useAnkh';
import { useJoiningAnkh } from '../hooks/useJoiningAnkh';
import { describeAnkhError, describeNostrSigning, NostrSigningError } from '../lib/errors';
import { AnkhAccountName } from './AnkhAccountMenu';
import { AnkhExperiment } from './AnkhExperiment';
import { AnkhIcon } from './AnkhIcon';
import { AnkhLoginDialog } from './AnkhLoginDialog';
import { AnkhSecret } from './AnkhSecret';

interface AnkhJoinDialogProps {
  isOpen: boolean;
  /** What the user wanted to do can't be done without an account. */
  isNeeded: boolean;
  onClose: () => void;
}

export function AnkhJoinDialog({ isOpen, isNeeded, onClose }: AnkhJoinDialogProps) {
  const intl = useIntl();
  const { account } = useAnkhUser();
  const others = useOtherAnkhAccounts();
  const { join, findJoined, create } = useJoiningAnkh();
  const [busy, setBusy] = useState<string>();
  const [isEntering, setEntering] = useState(false);
  const [elsewhere, setElsewhere] = useState<string[]>([]);
  const [made, setMade] = useState<string>();
  const mine = account?.via === 'here' && account.identity === made ? account : undefined;

  useEffect(() => {
    if (isOpen) return;
    setEntering(false);
    setElsewhere([]);
    setMade(undefined);
  }, [isOpen]);

  const joined = () => {
    onClose();
    toast({ title: intl.formatMessage({ id: 'ankh.join.joined', defaultMessage: "You're on Ankh too" }) });
  };

  const act = async (which: string, action: () => Promise<void>) => {
    setBusy(which);
    try {
      await action();
    } catch (e) {
      toast({ ...(e instanceof NostrSigningError ? describeNostrSigning(intl, e) : { title: describeAnkhError(intl, e) }), variant: 'destructive' });
    } finally {
      setBusy(undefined);
    }
  };

  const make = async () => setMade(await create());

  /** Makes an account, unless there's one on another device: what they post, and who follows them, would be split between the two. */
  const begin = async () => {
    const found = await findJoined();
    if (found.length > 0) setElsewhere(found);
    else await make();
  };

  return (
    <>
      <Dialog open={isOpen && !isEntering} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-w-[95vw] sm:max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl">
          {mine ? (
            <>
              <div className="space-y-2 text-center">
                <DialogTitle className="text-xl font-bold"><FormattedMessage id="ankh.join.joined" defaultMessage="You're on Ankh too" /></DialogTitle>
                <DialogDescription><FormattedMessage id="ankh.join.secret" defaultMessage="Save the secret code of your Ankh account. You need it to log in on another device, and nobody can reset it. Your Nostr account works without it." /></DialogDescription>
              </div>
              <AnkhSecret account={mine} />
              <Button variant={mine.saved ? 'default' : 'ghost'} className="w-full rounded-full" onClick={onClose}>
                {mine.saved ? <FormattedMessage id="common.done" defaultMessage="Done" /> : <FormattedMessage id="ankh.signup.later" defaultMessage="I'll save it later" />}
              </Button>
            </>
          ) : elsewhere.length > 0 ? (
            <>
              <div className="space-y-2 text-center">
                <DialogTitle className="text-xl font-bold"><FormattedMessage id="ankh.join.elsewhere" defaultMessage="You're on Ankh already" /></DialogTitle>
                <DialogDescription><FormattedMessage id="ankh.join.elsewhereDescription" defaultMessage="Your Nostr account has joined before. Log in to the same Ankh account here, so your posts and followers stay together." /></DialogDescription>
              </div>
              {elsewhere.map((identity) => (
                <div key={identity} className="flex items-center gap-3 rounded-2xl border border-border-subtle px-3 py-2"><AnkhAccountName identity={identity} avatarClassName="size-9" /></div>
              ))}
              <div className="flex flex-col gap-2">
                <Button size="lg" disabled={!!busy} className="h-12 w-full rounded-full" onClick={() => setEntering(true)}><FormattedMessage id="ankh.login.submit" defaultMessage="Log in" /></Button>
                <Button variant="link" size="sm" disabled={!!busy} className="gap-2 text-muted-foreground" onClick={() => void act('new', make)}>
                  {busy === 'new'
                    ? <><Loader2 className="size-4 animate-spin" /><FormattedMessage id="ankh.signup.creating" defaultMessage="Creating your account" /></>
                    : <FormattedMessage id="ankh.join.anew" defaultMessage="Make a new account instead" />}
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col items-center gap-3 text-center">
                <AnkhIcon className="size-10 text-primary" />
                <DialogTitle className="text-xl font-bold"><FormattedMessage id="ankh.join.title" defaultMessage="Be on Ankh too" /></DialogTitle>
                <AnkhExperiment />
                <DialogDescription>
                  {isNeeded && <><FormattedMessage id="ankh.join.needed" defaultMessage="You need an Ankh account for that." />{' '}</>}
                  <FormattedMessage id="ankh.join.description" defaultMessage="Ankh is a new network we're building, with accounts made to withstand quantum computers. Your posts go there as well, and Nostr stays as it is." />
                </DialogDescription>
                <p className="text-xs text-muted-foreground"><FormattedMessage id="ankh.join.caution" defaultMessage="While we're testing, the copies there may be erased. Anyone can see that both accounts are yours." /></p>
              </div>
              <div className="flex flex-col gap-2">
                {others.map((other) => (
                  <button key={other.identity} type="button" disabled={!!busy} className="flex w-full items-center gap-3 rounded-2xl border border-border-subtle px-3 py-2 text-left transition-colors can-hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50" onClick={() => void act(other.identity, () => join(other).then(joined))}>
                    <AnkhAccountName identity={other.identity} avatarClassName="size-9" />
                    {busy === other.identity ? <Loader2 className="size-4 animate-spin" /> : <span className="text-sm font-medium text-primary"><FormattedMessage id="ankh.join.use" defaultMessage="Use this one" /></span>}
                  </button>
                ))}
                <Button size="lg" disabled={!!busy} className="h-12 w-full gap-2 rounded-full" onClick={() => void act('new', begin)}>
                  {busy === 'new'
                    ? <><Loader2 className="size-4 animate-spin" /><FormattedMessage id="ankh.signup.creating" defaultMessage="Creating your account" /></>
                    : <FormattedMessage id="ankh.join.create" defaultMessage="Join Ankh" />}
                </Button>
                <Button variant="link" size="sm" disabled={!!busy} className="text-muted-foreground" onClick={() => setEntering(true)}><FormattedMessage id="ankh.join.already" defaultMessage="I'm on Ankh already" /></Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <AnkhLoginDialog isOpen={isOpen && isEntering} onClose={() => setEntering(false)} onLogin={joined} onAccount={join} />
    </>
  );
}
