import { profileName } from '@/lib/getDisplayName';
import { useState, useId, useMemo, useCallback } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useNavigate, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronUp, LogOut, UserPlus, Loader2, QrCode } from 'lucide-react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { SidebarNavList } from '@/components/SidebarNavItem';
import { SidebarMoreMenu } from '@/components/SidebarMoreMenu';
import { PortalContainerProvider } from '@/hooks/usePortalContainer';

import { LoginArea } from '@/components/auth/LoginArea';
import { LinkFooter } from '@/components/LinkFooter';
import { EmojifiedText } from '@/components/CustomEmoji';
import { AnkhAccountMenu, AnkhAccountName, AnkhAccountRows } from '@/ankh/components/AnkhAccountMenu';
import { useAnkhUser, useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { personPath } from '@/ankh/lib/paths';
import { LoginFlow } from '@/components/auth/LoginFlow';
import { FollowQRDialog } from '@/components/FollowQRDialog';
import { VerifiedNip05Text } from '@/components/Nip05Badge';
import { useCurrentUserProfile } from '@/hooks/useCurrentUser';
import { requestLogout } from '@/lib/logoutRequest';
import { useLoggedInAccounts, type Account } from '@/hooks/useLoggedInAccounts';
import { useFeedSettings } from '@/hooks/useFeedSettings';
import { useHasUnreadNotifications } from '@/hooks/useHasUnreadNotifications';
import { useProfileUrl } from '@/hooks/useProfileUrl';
import { sanitizeUrl } from '@/lib/sanitizeUrl';
import { isItemActive } from '@/lib/sidebarItems';
import { useAppContext } from '@/hooks/useAppContext';
import { useTheme } from '@/hooks/useTheme';
import { useVisualViewportVar } from '@/hooks/useVisualViewportVar';
import { useUserStatus } from '@/hooks/useUserStatus';
import { usePublishStatus } from '@/hooks/usePublishStatus';
import { useToast } from '@/hooks/useToast';
import { Input } from '@/components/ui/input';
import { MenuDivider } from '@/components/ActionMenu';
import { resolveTheme, resolveThemeConfig } from '@/themes';

/** Total width of the drawer background layer: 300px drawer + 36px arc overhang. */
const DRAWER_BG_WIDTH = 336;

/** Build the shared clip-path style for the drawer arc background layers. */
function drawerClipStyle(clipId: string): React.CSSProperties {
  return { width: DRAWER_BG_WIDTH, clipPath: `url(#${clipId})` };
}

/**
 * Null-rendering child that keeps `--visual-viewport-height` up to date while
 * the drawer is open (Radix unmounts the sheet's children on close).
 */
function VisualViewportVar() {
  useVisualViewportVar();
  return null;
}

interface MobileDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MobileDrawer({ open, onOpenChange }: MobileDrawerProps) {
  const intl = useIntl();
  const clipId = `${useId()}-drawer-arc-clip`;
  const clipStyle = drawerClipStyle(clipId);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, metadata, imeta, event: currentUserEvent } = useCurrentUserProfile();
  const currentUserAvatarShape = getAvatarShape(metadata);
  const nostrProfileUrl = useProfileUrl(user?.pubkey ?? '', metadata);
  const { me } = useAnkhUser();
  const front = useFrontProtocol();
  const onAnkh = front === 'ankh';
  const userProfileUrl = me && onAnkh ? personPath(me) : nostrProfileUrl;
  const { otherUsers, setLogin } = useLoggedInAccounts();
  const { orderedItems, hiddenItems, addToSidebar, addDividerToSidebar, removeFromSidebar, updateSidebarOrder } = useFeedSettings();
  const { config } = useAppContext();
  const homePage = config.homePage;
  const hasUnread = useHasUnreadNotifications();
  const [editing, setEditing] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [accountExpanded, setAccountExpanded] = useState(false);
  const [loginDialogOpen, setLoginDialogOpen] = useState(false);
  const [followQROpen, setFollowQROpen] = useState(false);
  const { theme, customTheme, themes } = useTheme();

  // NIP-38 status
  const userStatus = useUserStatus(user?.pubkey);
  const publishStatus = usePublishStatus();
  const { toast } = useToast();
  const [statusEditing, setStatusEditing] = useState(false);
  const [statusDraft, setStatusDraft] = useState('');

  // Portal container for menus opened inside the drawer (e.g. the "More..."
  // menu with its search input). Portaling them into the sheet keeps them
  // inside the dialog's RemoveScroll + FocusScope boundary so they stay
  // interactable on touch devices.
  const [portalContainer, setPortalContainer] = useState<HTMLElement | undefined>(undefined);
  const sheetContentRef = useCallback((node: HTMLDivElement | null) => {
    setPortalContainer(node ?? undefined);
  }, []);

  /** Compute the background image style for the drawer, mirroring the body background. */
  const bgStyle = useMemo<React.CSSProperties>(() => {
    const resolved = resolveTheme(theme);
    const activeConfig = resolved === 'custom' ? customTheme : resolveThemeConfig(resolved, themes);
    const bgUrl = sanitizeUrl(activeConfig?.background?.url);
    if (!bgUrl) return {};
    const bgMode = activeConfig?.background?.mode ?? 'cover';
    if (bgMode === 'tile') {
      return { backgroundColor: 'transparent', backgroundImage: `url("${bgUrl}")`, backgroundRepeat: 'repeat', backgroundSize: 'auto' };
    }
    return { backgroundColor: 'transparent', backgroundImage: `url("${bgUrl}")`, backgroundSize: 'cover', backgroundRepeat: 'no-repeat', backgroundPosition: 'center' };
  }, [theme, customTheme, themes]);

  const hasBgImage = Object.keys(bgStyle).length > 0;

  const visibleItems = useMemo(() => {
    // Remove dividers that have no real items above them (at the top or right after another divider).
    return orderedItems.filter((id, i) => {
      if (id !== 'divider') return true;
      const prevNonDivider = orderedItems.slice(0, i).some((prev) => prev !== 'divider');
      return prevNonDivider;
    });
  }, [orderedItems]);

  const visibleHiddenItems = hiddenItems;

  const handleClose = () => { onOpenChange(false); setMoreMenuOpen(false); };
  const handleLogout = async () => {
    handleClose();
    if (await requestLogout()) navigate('/');
  };
  const getDisplayName = (account: Account) => profileName(account.metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: "Anonymous" });
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: "Anonymous" });

  return (
    <>
        <Sheet open={open} onOpenChange={(v) => { if (!v) setMoreMenuOpen(false); onOpenChange(v); }}>
        {/* Sized to the visual viewport so the drawer shrinks above the
            keyboard where it overlays the page (iOS), keeping the More menu's
            trigger, and the menu anchored to it, out from under the keyboard. */}
        <SheetContent ref={sheetContentRef} side="left" className="w-[300px] p-0 gap-0 border-r-border flex flex-col overflow-visible top-[var(--visual-viewport-offset-top,0px)] bottom-auto h-[var(--visual-viewport-height,100%)]">
          <VisualViewportVar />
          <PortalContainerProvider value={portalContainer}>
          {/* SVG clip path definition for the drawer + arc shape.
              The clip path uses objectBoundingBox units so the arc scales with the
              background layer. The 0.893 ratio ≈ DRAWER_WIDTH / DRAWER_BG_WIDTH
              (300 / 336), placing the arc's apex at the right edge of the visible
              drawer while the extra 36px overflows for the curved bulge. */}
          <svg className="absolute" width="0" height="0" aria-hidden="true">
            <defs>
              <clipPath id={clipId} clipPathUnits="objectBoundingBox">
                <path d="M0,0 L0.893,0 Q1,0.5 0.893,1 L0,1 Z" />
              </clipPath>
            </defs>
          </svg>
          {/* Background layer: 300px drawer + 36px arc overhang = 336px total.
              Clipped to the drawer+arc shape so the background image (if any) flows
              seamlessly through both regions. */}
          <div
            className="absolute top-0 left-0 bottom-0 pointer-events-none bg-background"
            style={{ ...bgStyle, ...clipStyle }}
          />
          {hasBgImage && (
            <div
              className="absolute top-0 left-0 bottom-0 bg-background/70 pointer-events-none"
              style={clipStyle}
            />
          )}
          <SheetTitle className="sr-only">
            <FormattedMessage id="mobileDrawer.title" defaultMessage="Navigation menu" />
          </SheetTitle>

          {front ? (
            <div className="flex flex-col h-full relative">
              {/* User row with caret */}
              <button
                onClick={() => setAccountExpanded((v) => !v)}
                className="flex items-center gap-3 px-3 hover:bg-secondary/60 transition-colors w-full text-left"
                style={{ minHeight: `calc(3rem + var(--safe-area-inset-top, env(safe-area-inset-top, 0px)))`, paddingTop: `var(--safe-area-inset-top, env(safe-area-inset-top, 0px))` }}
              >
                {me && onAnkh ? <AnkhAccountName identity={me} avatarClassName="size-7" /> : (
                <>
                <Avatar shape={currentUserAvatarShape} className="size-7 shrink-0">
                  <AvatarImage src={metadata?.picture} imeta={imeta?.picture} alt={displayName} />
                  <AvatarFallback className="bg-primary/20 text-primary text-xs">
                    {displayName[0].toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="flex flex-col min-w-0 flex-1">
                  <span className="font-semibold text-sm truncate">
                    {currentUserEvent && profileName(metadata)
                      ? <EmojifiedText tags={currentUserEvent.tags}>{profileName(metadata) || ''}</EmojifiedText>
                      : displayName}
                  </span>
                  {metadata?.nip05 && (
                    <VerifiedNip05Text nip05={metadata.nip05} pubkey={user?.pubkey ?? ''} className="text-xs text-muted-foreground truncate" />
                  )}
                </div>
                </>
                )}
                {accountExpanded
                  ? <ChevronUp className="size-4 text-muted-foreground shrink-0 mr-1" />
                  : <ChevronDown className="size-4 text-muted-foreground shrink-0 mr-1" />
                }
              </button>

              {/* Expanded account actions */}
              {accountExpanded && onAnkh && <AnkhAccountMenu showSelf={false} onDone={handleClose} onAddAccount={() => setLoginDialogOpen(true)} />}
              {accountExpanded && !onAnkh && (
                <div>
                  {/* Status editor */}
                  <div className="py-1">
                    {statusEditing ? (
                      <div className="px-3 py-2 space-y-2">
                        <Input
                          value={statusDraft}
                          onChange={(e) => setStatusDraft(e.target.value.slice(0, 80))}
                          placeholder={intl.formatMessage({ id: 'sidebar.statusPlaceholder', defaultMessage: "What are you up to?" })}
                          className="h-8 text-base md:text-sm"
                          maxLength={80}
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const text = statusDraft.trim();
                              publishStatus.mutateAsync({ status: text }).then(() => {
                                setStatusEditing(false);
                                setStatusDraft('');
                                toast({ title: text ? intl.formatMessage({ id: 'sidebar.statusUpdated', defaultMessage: "Status updated" }) : intl.formatMessage({ id: 'sidebar.statusCleared', defaultMessage: "Status cleared" }) });
                              });
                            } else if (e.key === 'Escape') {
                              setStatusEditing(false);
                              setStatusDraft('');
                            }
                          }}
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => {
                              const text = statusDraft.trim();
                              publishStatus.mutateAsync({ status: text }).then(() => {
                                setStatusEditing(false);
                                setStatusDraft('');
                                toast({ title: text ? intl.formatMessage({ id: 'sidebar.statusUpdated', defaultMessage: "Status updated" }) : intl.formatMessage({ id: 'sidebar.statusCleared', defaultMessage: "Status cleared" }) });
                              });
                            }}
                            disabled={publishStatus.isPending}
                            className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                          >
                            {publishStatus.isPending ? <Loader2 className="size-3 animate-spin" /> : <FormattedMessage id="common.save" defaultMessage={"Save"} />}
                          </button>
                          {userStatus.status && (
                            <button
                              onClick={() => {
                                publishStatus.mutateAsync({ status: '' }).then(() => {
                                  setStatusEditing(false);
                                  setStatusDraft('');
                                  toast({ title: intl.formatMessage({ id: 'sidebar.statusCleared', defaultMessage: "Status cleared" }) });
                                });
                              }}
                              disabled={publishStatus.isPending}
                              className="text-xs font-medium text-destructive hover:underline disabled:opacity-50"
                            >
                              <FormattedMessage id="common.clear" defaultMessage={"Clear"} />
                            </button>
                          )}
                          <button
                            onClick={() => { setStatusEditing(false); setStatusDraft(''); }}
                            className="text-xs text-muted-foreground hover:underline ml-auto"
                          >
                            <FormattedMessage id="common.cancel" defaultMessage={"Cancel"} />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setStatusEditing(true);
                          setStatusDraft(userStatus.status ?? '');
                        }}
                        className="mx-1.5 w-[calc(100%-0.75rem)] rounded-full flex items-center gap-3 px-1.5 py-2.5 text-sm hover:bg-secondary/60 transition-colors"
                      >
                        {userStatus.status ? (
                          <span className="truncate text-muted-foreground italic text-xs pr-1"><EmojifiedText tags={userStatus.tags}>{userStatus.status}</EmojifiedText></span>
                        ) : (
                          <span className="text-muted-foreground"><FormattedMessage id="sidebar.setStatus" defaultMessage={"Set a status"} /></span>
                        )}
                      </button>
                    )}
                  </div>
                  {/* Split from the status by a line inset from the drawer's
                      edges, like the post menu's, not a full-width border. */}
                  <MenuDivider className="mx-3" />
                  <div className="py-1">
                  {otherUsers.map((account) => (
                    <button
                      key={account.id}
                      onClick={() => { setLogin(account.id); handleClose(); }}
                      className="mx-1.5 w-[calc(100%-0.75rem)] rounded-full flex items-center gap-3 px-1.5 py-2 hover:bg-secondary/60 transition-colors"
                    >
                      <Avatar shape={getAvatarShape(account.metadata)} className="size-7 shrink-0">
                        <AvatarImage src={account.metadata.picture} imeta={account.imeta?.picture} alt={getDisplayName(account)} />
                        <AvatarFallback className="bg-primary/20 text-primary text-xs">
                          {getDisplayName(account).charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex flex-col min-w-0">
                        <span className="text-sm font-medium truncate">
                          {account.event
                            ? <EmojifiedText tags={account.event.tags}>{getDisplayName(account)}</EmojifiedText>
                            : getDisplayName(account)}
                        </span>
                        {account.metadata.nip05 && (
                          <VerifiedNip05Text nip05={account.metadata.nip05} pubkey={account.pubkey} className="text-xs text-muted-foreground truncate" />
                        )}
                      </div>
                    </button>
                  ))}
                  <AnkhAccountRows all onDone={handleClose} />
                  <button
                    onClick={() => { handleClose(); setFollowQROpen(true); }}
                    className="mx-1.5 w-[calc(100%-0.75rem)] rounded-full flex items-center gap-4 px-2.5 py-2.5 text-sm font-normal text-muted-foreground hover:bg-secondary/60 transition-colors"
                  >
                    <QrCode className="size-5 shrink-0" />
                    <span><FormattedMessage id="sidebar.shareProfile" defaultMessage={"Share profile"} /></span>
                  </button>
                  <button
                    onClick={() => { handleClose(); setLoginDialogOpen(true); }}
                    className="mx-1.5 w-[calc(100%-0.75rem)] rounded-full flex items-center gap-4 px-2.5 py-2.5 text-sm font-normal text-muted-foreground hover:bg-secondary/60 transition-colors"
                  >
                    <UserPlus className="size-5 shrink-0" />
                    <span><FormattedMessage id="sidebar.addAccount" defaultMessage={"Add another account"} /></span>
                  </button>
                  <button
                    onClick={handleLogout}
                    className="mx-1.5 w-[calc(100%-0.75rem)] rounded-full flex items-center gap-4 px-2.5 py-2.5 text-sm font-normal text-destructive hover:bg-destructive/10 transition-colors"
                  >
                    <LogOut className="size-5 shrink-0" />
                    <span><FormattedMessage id="sidebar.logOutAs" defaultMessage={"Log out @{name}"} values={{ name: profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: "Anonymous" }) }} /></span>
                  </button>
                  </div>
                </div>
              )}

              {/* Nav items — scrollable */}
              <nav
                className="flex flex-col gap-0.5 flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-1"
              >
                <div className="contents">
                  <SidebarNavList
                    items={visibleItems}
                    editing={editing}
                    onRemove={removeFromSidebar}
                    onReorder={updateSidebarOrder}
                    isActive={(id) => isItemActive(id, location.pathname, location.search, userProfileUrl, homePage)}
                    getOnClick={() => handleClose}
                    getProfilePath={(id) => id === 'profile' ? userProfileUrl : undefined}
                    getShowIndicator={(id) => id === 'notifications' ? hasUnread : undefined}
                    linkClassName="text-base"
                    homePage={homePage}
                  />
                  <SidebarMoreMenu
                    editing={editing}
                    hiddenItems={visibleHiddenItems}
                    onDoneEditing={() => setEditing(false)}
                    onStartEditing={() => setEditing(true)}
                    onAdd={addToSidebar}
                    onAddDivider={addDividerToSidebar}
                    onNavigate={handleClose}
                    open={moreMenuOpen}
                    onOpenChange={setMoreMenuOpen}
                    homePage={homePage}
                  />
                </div>
              </nav>

              <div className="px-2 safe-area-bottom">
                <LinkFooter onNavigate={handleClose} />
              </div>
            </div>
          ) : (
            <div className="flex flex-col h-full relative">
              {/* Login prompt */}
              <div
                className="flex items-center gap-3 px-4 border-b border-border"
                style={{ minHeight: `calc(3rem + var(--safe-area-inset-top, env(safe-area-inset-top, 0px)))`, paddingTop: `var(--safe-area-inset-top, env(safe-area-inset-top, 0px))` }}
              >
                <LoginArea orAnkh className="w-full flex" />
              </div>

              {/* Nav items — scrollable */}
              <nav className="flex flex-col gap-0.5 flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-1">
                <div className="contents">
                  <SidebarNavList
                    items={visibleItems}
                    editing={false}
                    onRemove={removeFromSidebar}
                    onReorder={updateSidebarOrder}
                    isActive={(id) => isItemActive(id, location.pathname, location.search, userProfileUrl, homePage)}
                    getOnClick={() => handleClose}
                    getProfilePath={(id) => id === 'profile' ? userProfileUrl : undefined}
                    getShowIndicator={(id) => id === 'notifications' ? hasUnread : undefined}
                    linkClassName="text-base"
                    homePage={homePage}
                  />
                  <SidebarMoreMenu
                    editing={false}
                    hiddenItems={visibleHiddenItems}
                    onDoneEditing={() => setEditing(false)}
                    onStartEditing={() => setEditing(true)}
                    onAdd={addToSidebar}
                    onAddDivider={addDividerToSidebar}
                    onNavigate={handleClose}
                    open={moreMenuOpen}
                    onOpenChange={setMoreMenuOpen}
                    homePage={homePage}
                  />
                </div>
              </nav>

              <div className="px-2 safe-area-bottom">
                <LinkFooter onNavigate={handleClose} />
              </div>
            </div>
          )}
          </PortalContainerProvider>
        </SheetContent>
      </Sheet>

      <LoginFlow
        isOpen={loginDialogOpen}
        onClose={() => setLoginDialogOpen(false)}
        onLogin={() => setLoginDialogOpen(false)}
      />
      <FollowQRDialog open={followQROpen} onOpenChange={setFollowQROpen} />
    </>
  );
}
