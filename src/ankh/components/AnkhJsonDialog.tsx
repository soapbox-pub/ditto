import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router-dom';

import { JsonDialogView } from '@/components/JsonDialog';

import { useAnkhRelays } from '../hooks/useAnkh';
import { kindPath } from '../kinds/registry';
import { ankhLink } from '../lib/paths';

/** A record's address, and all that's in it. */
export function AnkhJsonDialog({ record, open, onOpenChange }: { record: AnkhRecord; open: boolean; onOpenChange: (open: boolean) => void }) {
  const intl = useIntl();
  const relays = useAnkhRelays();
  const aboutKind = kindPath(record.kind);
  return (
    <JsonDialogView
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage id="ankh.menu.record" defaultMessage="Ankh record" />}
      addressType={intl.formatMessage({ id: 'ankh.json.address', defaultMessage: 'Ankh address' })}
      address={ankhLink(uriOf(record), relays)}
      json={JSON.stringify(record, null, 2)}
      jsonLabel={intl.formatMessage({ id: 'ankh.json.record', defaultMessage: 'Record JSON' })}
    >
      {aboutKind && (
        <p className="px-5 pb-5 shrink-0 text-sm">
          <Link to={aboutKind} className="text-primary hover:underline"><FormattedMessage id="ankh.menu.aboutKind" defaultMessage="About this kind of record" /></Link>
        </p>
      )}
    </JsonDialogView>
  );
}
