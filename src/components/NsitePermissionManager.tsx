import { useCallback, useSyncExternalStore } from 'react';
import { Shield, X } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { MenuDivider } from '@/components/ActionMenu';
import {
  clearNsitePermissions,
  getNsiteAllowance,
  getPermissionLabel,
  removeNsitePermission,
  type NsiteAllowance,
  type NsitePermission,
} from '@/lib/nsitePermissions';

// ---------------------------------------------------------------------------
// Subscribe to localStorage changes so the component re-renders when
// permissions are modified (e.g. by the prompt granting a new permission).
// ---------------------------------------------------------------------------

const STORAGE_KEY = 'nostr:nsite-permissions';

function subscribe(callback: () => void): () => void {
  // Listen for changes from other tabs/windows.
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) callback();
  };
  window.addEventListener('storage', onStorage);

  // For same-tab mutations, we override the localStorage setter to also
  // dispatch a custom event. This is necessary because the `storage` event
  // only fires across tabs, not within the same tab.
  const onLocal = () => callback();
  window.addEventListener('nsite-permissions-changed', onLocal);

  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('nsite-permissions-changed', onLocal);
  };
}

let _snapshotCache: string | null = null;

function getSnapshot(): string | null {
  const current = localStorage.getItem(STORAGE_KEY);
  if (current !== _snapshotCache) {
    _snapshotCache = current;
  }
  return _snapshotCache;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

interface NsitePermissionManagerProps {
  /** Canonical nsite subdomain identifier. */
  siteId: string;
}

/**
 * Popover triggered from the nsite preview nav bar that shows and manages
 * stored permissions for the current site.
 */
export function NsitePermissionManager({ siteId }: NsitePermissionManagerProps) {
  const { user } = useCurrentUser();
  const { config } = useAppContext();
  const intl = useIntl();

  // Subscribe to permission changes so the list stays in sync.
  useSyncExternalStore(subscribe, getSnapshot);
  const allowance: NsiteAllowance | undefined = user
    ? getNsiteAllowance(siteId, user.pubkey)
    : undefined;
  const permissions = allowance?.permissions ?? [];

  const handleRemove = useCallback(
    (perm: NsitePermission) => {
      if (!user) return;
      removeNsitePermission(siteId, user.pubkey, {
        type: perm.type,
        kind: perm.kind,
        dTag: perm.dTag ?? null,
      });
    },
    [siteId, user],
  );

  const handleClearAll = useCallback(() => {
    if (!user) return;
    clearNsitePermissions(siteId, user.pubkey);
  }, [siteId, user]);

  // Don't render the manager if no user is logged in.
  if (!user) return null;

  const hasPermissions = permissions.length > 0;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={`h-7 w-7 p-0 shrink-0 ${hasPermissions ? 'text-primary' : ''}`}
          title={intl.formatMessage({ id: 'nsitePermissions.sitePermissions', defaultMessage: 'Site permissions' })}
          aria-label={intl.formatMessage({ id: 'nsitePermissions.sitePermissions', defaultMessage: 'Site permissions' })}
        >
          <Shield className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3">
          <p className="text-sm font-medium truncate"><FormattedMessage id="nsitePermissions.title" defaultMessage="Permissions" /></p>
          {hasPermissions && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-destructive can-hover:text-destructive"
              onClick={handleClearAll}
            >
              <FormattedMessage id="nsitePermissions.revokeAll" defaultMessage="Revoke all" />
            </Button>
          )}
        </div>

        <MenuDivider className="mx-4 shrink-0" />

        {/* Permission list */}
        <div className="max-h-64 overflow-y-auto">
          {!hasPermissions ? (
            <div className="px-4 py-6 text-center">
              <Shield className="size-8 text-muted-foreground/30 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">
                <FormattedMessage id="nsitePermissions.empty" defaultMessage="No permissions granted" />
              </p>
              <p className="text-xs text-muted-foreground/60 mt-1">
                <FormattedMessage id="nsitePermissions.emptyHint" defaultMessage="Permissions will appear here when the app requests them." />
              </p>
            </div>
          ) : (
            <div className="divide-y">
              {permissions.map((perm) => (
                <div
                  key={`${perm.type}-${perm.kind}-${perm.dTag ?? ''}`}
                  className="flex items-center gap-3 px-4 py-2.5"
                >
                  {/* Label */}
                  <span className="text-sm flex-1 min-w-0 truncate">
                    {getPermissionLabel(perm, config.appId, intl)}
                  </span>

                  {/* Remove */}
                  <button
                    type="button"
                    className="shrink-0 text-muted-foreground hover:text-destructive transition-colors"
                    onClick={() => handleRemove(perm)}
                    title={intl.formatMessage({ id: 'nsitePermissions.remove', defaultMessage: 'Remove' })}
                    aria-label={intl.formatMessage({ id: 'nsitePermissions.remove', defaultMessage: 'Remove' })}
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}


