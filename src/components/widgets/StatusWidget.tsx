import { FormattedMessage } from 'react-intl';

import { AnkhStatusEditor } from '@/ankh/components/AnkhStatus';
import { useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { StatusEditor } from '@/components/UserStatus';

/** The status of the account in front, to edit in place. */
export function StatusWidget() {
  const front = useFrontProtocol();
  if (!front) {
    return <p className="text-sm text-muted-foreground px-2"><FormattedMessage id="widgets.status.loginPrompt" defaultMessage="Log in to set a status." /></p>;
  }
  const Editor = front === 'ankh' ? AnkhStatusEditor : StatusEditor;
  return (
    <Editor
      className="w-full rounded-lg px-2 py-1.5"
      formClassName="px-2"
      prompt={<span className="text-xs"><FormattedMessage id="widgets.status.setPrompt" defaultMessage="Click to set a status..." /></span>}
    />
  );
}
