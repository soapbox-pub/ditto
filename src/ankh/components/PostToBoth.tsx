import { FormattedMessage } from 'react-intl';

import { Switch } from '@/components/ui/switch';

import { useFrontProtocol } from '../hooks/useAnkh';

/** Whether what someone posts goes to both of their linked accounts. It's the only place to choose that. */
export function PostToBoth({ isOn, onChange }: { isOn: boolean; onChange: (isOn: boolean) => void }) {
  // A poll is on one network, as votes on two couldn't be counted together.
  const network = useFrontProtocol() === 'ankh' ? 'Ankh' : 'Nostr';
  return (
    <label className="flex items-center justify-between gap-4 py-1">
      <span className="space-y-0.5">
        <span className="block text-sm font-medium"><FormattedMessage id="ankh.nostr.copies" defaultMessage="Post to both" /></span>
        <span className="block text-xs text-muted-foreground"><FormattedMessage id="ankh.nostr.copiesDescription" defaultMessage="What you post in Ditto on this device goes to both Ankh and Nostr. Polls only go to {network}." values={{ network }} /></span>
      </span>
      <Switch checked={isOn} onCheckedChange={onChange} />
    </label>
  );
}
