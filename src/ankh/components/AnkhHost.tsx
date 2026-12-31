// What Ankh needs once, wherever in the app the user is.

import { useOnboarding } from '@/hooks/useOnboarding';

import { useAnkhKeyRenewal } from '../hooks/useAnkhDevices';
import { useAnkhNotificationStream } from '../hooks/useAnkhNotifications';
import { useNostrLinkUpkeep } from '../hooks/useNostrAccount';
import { AnkhLoginDialog } from './AnkhLoginDialog';
import { AnkhLogoutGuard } from './AnkhSecret';
import { stopAskingForAnkh, useAskingForAnkh } from './askForAnkh';

export function AnkhHost() {
  const asking = useAskingForAnkh();
  const { startSignupOn } = useOnboarding();
  useAnkhNotificationStream();
  useAnkhKeyRenewal();
  useNostrLinkUpkeep();
  return (
    <>
      <AnkhLoginDialog isOpen={asking} onClose={stopAskingForAnkh} onLogin={stopAskingForAnkh} onSignupClick={() => startSignupOn('ankh')} />
      <AnkhLogoutGuard />
    </>
  );
}
