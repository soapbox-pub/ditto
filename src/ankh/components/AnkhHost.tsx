// What Ankh needs once, wherever in the app the user is.

import { LoginFlow } from '@/components/auth/LoginFlow';

import { useFrontProtocol } from '../hooks/useAnkh';
import { useAnkhKeyRenewal } from '../hooks/useAnkhDevices';
import { useAnkhNotificationStream } from '../hooks/useAnkhNotifications';
import { useAnkhProfileUpkeep } from '../hooks/useJoiningAnkh';
import { useNostrLinkUpkeep } from '../hooks/useNostrAccount';
import { AnkhJoinDialog } from './AnkhJoinDialog';
import { AnkhLogoutGuard } from './AnkhSecret';
import { stopAskingForAnkh, useAskingForAnkh } from './askForAnkh';

export function AnkhHost() {
  const asking = useAskingForAnkh();
  const front = useFrontProtocol();
  useAnkhNotificationStream();
  useAnkhKeyRenewal();
  useNostrLinkUpkeep();
  useAnkhProfileUpkeep();
  return (
    <>
      {front === 'nostr'
        ? <AnkhJoinDialog isOpen={!!asking} isNeeded={asking === 'needed'} onClose={stopAskingForAnkh} />
        : <LoginFlow isOpen={!!asking} onClose={stopAskingForAnkh} onLogin={stopAskingForAnkh} />}
      <AnkhLogoutGuard />
    </>
  );
}
