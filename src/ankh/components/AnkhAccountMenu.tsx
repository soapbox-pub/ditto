// Switching between accounts, of either protocol, and what else is in the menu
// of one on Ankh.

import { KeyRound, LogOut, Pencil, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router-dom';

import { MenuDivider } from '@/components/ActionMenu';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useLoggedInAccounts } from '@/hooks/useLoggedInAccounts';
import { getAvatarShape } from '@/lib/avatarShape';
import { profileName } from '@/lib/getDisplayName';
import { cn } from '@/lib/utils';

import { bringToFront, switchAnkhAccount, useAnkhAccounts } from '../accounts';
import { useAnkhUser } from '../hooks/useAnkh';
import { personPath, shortIdentity } from '../lib/paths';
import { AnkhAvatar, useAnkhName } from './AnkhPerson';
import { AnkhStatusEditor } from './AnkhStatus';
import { leaveAnkh } from './leaveAnkh';

const ROW = 'mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-3 rounded-full px-2.5 py-2.5 text-left text-sm hover:bg-secondary/60 transition-colors focus-visible:outline-none focus-visible:bg-secondary/60';

/** An account's picture and name, as in the button that opens its menu. */
export function AnkhAccountName({ identity, avatarClassName }: { identity: string; avatarClassName?: string }) {
  const name = useAnkhName(identity);
  return (
    <>
      <AnkhAvatar identity={identity} className={cn('size-10', avatarClassName)} />
      <span className="flex min-w-0 flex-1 flex-col">
        <bdi className="truncate text-sm font-semibold">{name}</bdi>
        <span className="truncate text-xs text-muted-foreground">{shortIdentity(identity)}</span>
      </span>
    </>
  );
}

/** The Ankh accounts to switch to: all of them, or all but the one in front. */
export function AnkhAccountRows({ all, onDone }: { all?: boolean; onDone: () => void }) {
  const { accounts } = useAnkhAccounts();
  return (
    <>
      {(all ? accounts : accounts.slice(1)).map(({ identity }) => (
        <button key={identity} type="button" className={ROW} onClick={() => { void switchAnkhAccount(identity); onDone(); }}>
          <AnkhAccountName identity={identity} avatarClassName="size-9" />
        </button>
      ))}
    </>
  );
}

/** The Nostr accounts to switch to, when an Ankh one is in front. */
function NostrAccountRows({ onDone }: { onDone: () => void }) {
  const intl = useIntl();
  const { currentUser, otherUsers, setLogin } = useLoggedInAccounts();
  return (
    <>
      {(currentUser ? [currentUser, ...otherUsers] : otherUsers).map((account) => {
        const name = profileName(account.metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
        return (
          <button
            key={account.id}
            type="button"
            className={ROW}
            onClick={() => {
              if (account !== currentUser) setLogin(account.id);
              bringToFront('nostr');
              onDone();
            }}
          >
            <Avatar shape={getAvatarShape(account.metadata)} className="size-9 shrink-0">
              <AvatarImage src={account.metadata.picture} imeta={account.imeta?.picture} alt={name} />
              <AvatarFallback className="bg-primary/20 text-primary text-xs"><AvatarInitial name={name} id={account.pubkey} /></AvatarFallback>
            </Avatar>
            <span className="flex min-w-0 flex-col">
              <bdi className="truncate font-medium">{name}</bdi>
              <span className="truncate text-xs text-muted-foreground">Nostr</span>
            </span>
          </button>
        );
      })}
    </>
  );
}

const Action = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => <><span className="text-muted-foreground">{icon}</span><span className="truncate font-medium">{children}</span></>;

export function AnkhAccountMenu({ onDone, onAddAccount, showSelf = true }: { onDone: () => void; onAddAccount: () => void; showSelf?: boolean }) {
  const { account } = useAnkhUser();
  const { accounts } = useAnkhAccounts();
  const { currentUser } = useLoggedInAccounts();
  const name = useAnkhName(account?.identity);
  if (!account) return null;
  return (
    <div className="py-1.5">
      {showSelf && (
        <>
          <Link to={personPath(account.identity)} onClick={onDone} className={ROW}><AnkhAccountName identity={account.identity} avatarClassName="size-11" /></Link>
          <MenuDivider className="mx-4" />
        </>
      )}
      <AnkhStatusEditor className={cn(ROW, 'my-1')} formClassName="px-3 py-2" />
      <MenuDivider className="mx-4" />
      <Link to="/settings/ankh" onClick={onDone} className={ROW}><Action icon={<Pencil className="size-4" />}><FormattedMessage id="ankh.account.edit" defaultMessage="Edit profile" /></Action></Link>
      {account.via === 'here' && (
        <Link to="/settings/ankh#secret" onClick={onDone} className={ROW}>
          <Action icon={<KeyRound className="size-4" />}>
            {account.saved ? <FormattedMessage id="ankh.account.secret" defaultMessage="Your secret" /> : <FormattedMessage id="ankh.account.saveSecret" defaultMessage="Save your secret" />}
          </Action>
          {!account.saved && <span className="ml-auto size-2 rounded-full bg-primary" />}
        </Link>
      )}
      {(accounts.length > 1 || currentUser) && <MenuDivider className="mx-4" />}
      <AnkhAccountRows onDone={onDone} />
      <NostrAccountRows onDone={onDone} />
      <MenuDivider className="mx-4" />
      <button type="button" className={ROW} onClick={() => { onDone(); onAddAccount(); }}><Action icon={<UserPlus className="size-4" />}><FormattedMessage id="sidebar.addAccount" defaultMessage="Add another account" /></Action></button>
      <button type="button" className={cn(ROW, 'text-destructive hover:bg-destructive/10')} onClick={() => { onDone(); leaveAnkh(account.identity); }}>
        <LogOut className="size-4" /><span className="truncate font-medium"><FormattedMessage id="ankh.account.logOut" defaultMessage="Log out {name}" values={{ name: <bdi key="name">{name}</bdi> }} /></span>
      </button>
    </div>
  );
}
