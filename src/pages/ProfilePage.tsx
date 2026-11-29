import { profileName } from '@/lib/getDisplayName';
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom';
import { defineMessages, FormattedMessage, useIntl, type IntlShape } from 'react-intl';
import { useInView } from '@/hooks/useInView';
import { useNostr } from '@nostrify/react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import { nip19 } from 'nostr-tools';
import { Zap, Link2, Share2, MoreHorizontal, ClipboardCopy, Crown, ExternalLink, VolumeX, Volume2, Flag, Bitcoin, Pin, X, QrCode, Check, Copy, Loader2, Download, Palette, Pencil, Trash2, Eye, EyeOff, RefreshCw, RotateCcw, MessageSquare, Heart, Mail, Plus, GripVertical, ListPlus, Award, PanelLeft, Cake, HeartHandshake, HeartMinus, HeartPlus, FileJson } from 'lucide-react';

import { LazyFeedItem } from '@/components/LazyFeedItem';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { FallbackImage } from '@/components/FallbackImage';
import { BlurhashPlaceholder } from '@/components/BlurhashPlaceholder';
import { useProfileImageSource } from '@/hooks/useProfileImageSource';
import { isValidBlurhash } from '@/lib/blurhash';
import type { ImetaEntry } from '@/lib/imeta';
import { parseBadgeDefinition, pickBadgeImage } from '@/lib/parseBadgeDefinition';
import { getAvatarShape, isEmoji, emojiAvatarBorderStyle } from '@/lib/avatarShape';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AdaptiveDialog, AdaptiveDialogContent, AdaptiveDialogTitle } from '@/components/AdaptiveDialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useLayoutOptions } from '@/contexts/LayoutContext';
import { ProfileRightSidebar } from '@/components/ProfileRightSidebar';
import { ExternalIdentityLinks } from '@/components/ExternalIdentityLinks';
import { ArmadaIcon } from '@/components/icons/ArmadaIcon';
import { canShare, shareOrCopy } from '@/lib/share';
import { MenuAdvanced, MenuCloseButton, MenuDivider, MenuItem, QuickAction, QuickActions } from '@/components/ActionMenu';
import { NoteCard } from '@/components/NoteCard';
import { ComposeBox } from '@/components/ComposeBox';
import { ReplyComposeModal } from '@/components/ReplyComposeModal';
import { EventJsonDialog } from '@/components/EventJsonDialog';
import { ProfileNsiteButton } from '@/components/ProfileNsiteButton';
import { CelebrationOverlay, CELEBRATION_DURATION_MS } from '@/components/CelebrationOverlay';
import { BirthdayRain, PartyHat } from '@/components/BirthdayRain';
import { ZapDialog } from '@/components/ZapDialog';
import { ExternalFavicon } from '@/components/ExternalFavicon';
import { Nip05Badge, VerifiedNip05Text } from '@/components/Nip05Badge';
import { useAppContext } from '@/hooks/useAppContext';
import { useAuthor } from '@/hooks/useAuthor';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useToast } from '@/hooks/useToast';
import { usePinnedNotes } from '@/hooks/usePinnedNotes';

import { useFollowList, useFollowActions } from '@/hooks/useFollowActions';
import { useMuteList } from '@/hooks/useMuteList';
import { useMuteFilter } from '@/hooks/useMuteFilter';
import { useProfileFeed, useProfileLikes as useProfileLikesInfinite, useTabFeed, filterByTab } from '@/hooks/useProfileFeed';
import type { ProfileTab as CoreProfileTab } from '@/hooks/useProfileFeed';
import { useProfileMedia } from '@/hooks/useProfileMedia';
import { MediaCollage, MediaCollageSkeleton } from '@/components/MediaCollage';
import { useProfileSupplementary } from '@/hooks/useProfileData';
import { StreakAtRisk, StreakBadge } from '@/components/StreakBadge';
import { useInterests } from '@/hooks/useInterests';
import { normalizeTagValue } from '@/lib/hashtag';
import { LOVE_LIST_KIND, useLoveList } from '@/hooks/useLoveList';
import { TOP8_KIND, useTop8 } from '@/hooks/useTop8';
import { Top8Grid } from '@/components/Top8Grid';
import { useWallComments } from '@/hooks/useWallComments';
import { FlatThreadedReplyList } from '@/components/ThreadedReplyList';
import { useNip05Resolve } from '@/hooks/useNip05Resolve';

import { downloadDecryptedUrl, openUrl } from '@/lib/downloadFile';
import { EmojifiedText } from '@/components/CustomEmoji';
import { BioContent } from '@/components/BioContent';
import { EmbeddedNote } from '@/components/EmbeddedNote';
import { EmbeddedNaddr } from '@/components/EmbeddedNaddr';
import { PullToRefresh } from '@/components/PullToRefresh';
import { ReportDialog } from '@/components/ReportDialog';
import { BlockedProfileNotice } from '@/components/BlockedProfileNotice';
import { AddToListDialog } from '@/components/AddToListDialog';
import { MiniAudioPlayer } from '@/components/MiniAudioPlayer';
import { isAudioUrl, isImageUrl, isVideoUrl } from '@/lib/mediaTypeDetection';
import { VideoPlayer } from '@/components/VideoPlayer';

import { useActiveProfileTheme } from '@/hooks/useActiveProfileTheme';
import { usePublishTheme } from '@/hooks/usePublishTheme';
import { useShareOrigin } from '@/hooks/useShareOrigin';
import { useTheme } from '@/hooks/useTheme';
import { useUserStatus } from '@/hooks/useUserStatus';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useNip85UserStats } from '@/hooks/useNip85Stats';
import { useFeedSettings } from '@/hooks/useFeedSettings';
import { useEncryptedSettings } from '@/hooks/useEncryptedSettings';
import { useBackDismiss } from '@/hooks/useBackDismiss';
import { useProfileTabs } from '@/hooks/useProfileTabs';
import { usePublishProfileTabs } from '@/hooks/usePublishProfileTabs';

import { FollowQRDialog } from '@/components/FollowQRDialog';
import { MountOnOpen } from '@/components/MountOnOpen';
import { ProfileRecoveryDialog } from '@/components/ProfileRecoveryDialog';
import { GiveBadgeDialog } from '@/components/GiveBadgeDialog';
import { BadgeThumbnail } from '@/components/BadgeThumbnail';
import { useProfileBadges } from '@/hooks/useProfileBadges';
import { useVerifiedBadgeRefs } from '@/hooks/useVerifiedBadgeRefs';
import { useBadgeDefinitions } from '@/hooks/useBadgeDefinitions';
import { ProfileTabEditModal } from '@/components/ProfileTabEditModal';
import { useResolveTabFilter } from '@/hooks/useResolveTabFilter';
import type { ProfileTab, ProfileTabsData, TabFilter, TabVarDef } from '@/lib/profileTabsEvent';
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors,
  SortableContext, sortableKeyboardCoordinates, useSortable,
  horizontalListSortingStrategy, arrayMove,
  CSS as DndCSS,
  type DragEndEvent,
} from '@/lib/sortable';
import { buildBackgroundCss, buildThemeCssFromCore, coreToTokens, buildThemeCss, resolveTheme, resolveThemeConfig, toThemeVar, type CoreThemeColors, type ThemeFont, type ThemeBackground } from '@/themes';
import { loadAndApplyFont, loadAndApplyTitleFont } from '@/lib/fontLoader';
import { resolveCssFamily, loadBundledFont } from '@/lib/fonts';
import { hslStringToHex, hexToHslString } from '@/lib/colorUtils';
import { ColorPicker } from '@/components/ui/color-picker';
import { FontSection } from '@/components/FontPicker';
import { BackgroundPicker } from '@/components/BackgroundPicker';
import { ThemeSectionLabel } from '@/components/ThemeSectionLabel';
import { PortalContainerProvider } from '@/hooks/usePortalContainer';
import { formatNumber } from '@/lib/formatNumber';
import { SubHeaderBar } from '@/components/SubHeaderBar';
import { useActiveTabIndicator } from '@/components/SubHeaderBarContext';
import { TabButton } from '@/components/TabButton';
import { ARC_OVERHANG_PX } from '@/components/ArcBackground';
import type { AddrCoords } from '@/hooks/useEvent';
import { isNostrId } from '@/lib/nostrId';
import { decodeNip19, tryNpubEncode } from '@/lib/safeNip19';
import { parseBirthdayFromContent, isBirthdayToday } from '@/lib/birthday';
import { startBirthdayJingle, stopBirthdayJingle } from '@/lib/birthdayJingle';
import { sanitizeUrl } from '@/lib/sanitizeUrl';
import { validateBitcoinAddress } from '@/lib/bitcoinAddress';
import { themeEventToConfig } from '@/lib/themeEvent';
import { startThemePreview, usePageThemeOverride } from '@/lib/themePreview';
import { PageUnderlayContext } from '@/contexts/PageUnderlayContext';
import { parseAddr } from '@/lib/parseAddr';
import { impactLight, impactMedium } from '@/lib/haptics';
import { getStorageKey } from '@/lib/storageKey';
import { cn } from '@/lib/utils';

import { feedItemKey, type FeedItem } from '@/lib/feedUtils';
import type { NostrEvent } from '@nostrify/nostrify';
import QRCode from 'qrcode';
import { isWeatherFieldLabel } from '@/lib/weatherStation';
import { WeatherStationCard } from '@/components/WeatherStationCard';
import { prefersReducedMotion } from '@/lib/motion';

/** Parse the custom "fields" array from kind 0 metadata content. */
function parseProfileFields(content: string): Array<{ label: string; value: string }> {
  try {
    const parsed = JSON.parse(content);
    if (Array.isArray(parsed?.fields)) {
      return parsed.fields
        .filter((f: unknown) => Array.isArray(f) && f.length >= 2)
        .map((f: string[]) => ({ label: f[0], value: f[1] }));
    }
  } catch {
    // Invalid JSON
  }
  return [];
}

// useFollowList is now imported from @/hooks/useFollowActions

// ----- Profile More Menu -----

interface ProfileMoreMenuProps {
  pubkey: string;
  displayName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isOwnProfile?: boolean;
  authorEvent?: NostrEvent;
  /** Whether the logged-in user follows this profile (gates the Love List row). */
  isFollowing: boolean;
  /** Called when the profile is newly added to the Love List, so the page can celebrate. */
  onLoved?: () => void;
}

function ProfileMoreMenu({ pubkey, displayName, open, onOpenChange, isOwnProfile, authorEvent, isFollowing, onLoved }: ProfileMoreMenuProps) {
  const intl = useIntl();
  const { toast } = useToast();
  const { user } = useCurrentUser();
  const navigate = useNavigate();
  const shareOrigin = useShareOrigin();
  const npubEncoded = useMemo(() => nip19.npubEncode(pubkey), [pubkey]);
  const { addMute, removeMute, isMuted } = useMuteList();
  const userMuted = isMuted('pubkey', pubkey);
  const { addToSidebar, removeFromSidebar, orderedItems } = useFeedSettings();
  const { isInTop8, isFull: top8IsFull, addToTop8, removeFromTop8 } = useTop8();
  const inTop8 = isInTop8(pubkey);
  const { isLoved, addLove, removeLove } = useLoveList();
  const loved = isLoved(pubkey);
  // Love is a tier above an ordinary follow, so it's only offered for followed
  // profiles — but keep it for an already-loved profile even if the follow was
  // removed, so the love can still be undone.
  const showLove = !!user && !isOwnProfile && (isFollowing || loved);
  const sidebarId = `nostr:${npubEncoded}`;
  const isInSidebar = orderedItems.includes(sidebarId);
  const [reportOpen, setReportOpen] = useState(false);
  const [addToListOpen, setAddToListOpen] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [giveBadgeOpen, setGiveBadgeOpen] = useState(false);
  const [followQROpen, setFollowQROpen] = useState(false);
  const [eventJsonOpen, setEventJsonOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const zapTriggerRef = useRef<HTMLSpanElement>(null);
  // ZapDialog mounts its own payment-target query, so defer mounting it until
  // the user actually invokes zap instead of on every profile load.
  const [zapMounted, setZapMounted] = useState(false);
  // Show zap action for any non-self profile. Both on-chain and Lightning
  // zaps are offered inside the dialog (Lightning only when the author has
  // a lud06/lud16 configured).
  const showZap = !isOwnProfile && !!authorEvent;

  const close = () => onOpenChange(false);
  const openAfterClose = (setter: (v: boolean) => void) => {
    close();
    setTimeout(() => setter(true), 150);
  };
  const handleFollowQR = () => openAfterClose(setFollowQROpen);

  const handleCopyPubkey = () => {
    navigator.clipboard.writeText(npubEncoded);
    toast({ title: intl.formatMessage({ id: 'profile.menu.pubkeyCopied', defaultMessage: 'Public key copied to clipboard' }) });
    close();
  };

  const handleCopyLink = () => {
    const url = `${shareOrigin}/${npubEncoded}`;
    navigator.clipboard.writeText(url);
    toast({ title: intl.formatMessage({ id: 'profile.menu.linkCopied', defaultMessage: 'Profile link copied to clipboard' }) });
    close();
  };

  const handleShare = () => {
    const url = `${shareOrigin}/${npubEncoded}`;
    close();
    shareOrCopy(url, displayName).then((result) => {
      if (result === 'copied') {
        toast({ title: intl.formatMessage({ id: 'profile.menu.linkCopied', defaultMessage: 'Profile link copied to clipboard' }) });
      }
    }).catch(() => {});
  };

  const handleMuteUser = () => {
    const muteItem = { type: 'pubkey' as const, value: pubkey };
    const mutation = userMuted ? removeMute : addMute;
    mutation.mutate(muteItem, {
      onSuccess: () => {
        toast({
          title: userMuted
            ? intl.formatMessage({ id: 'profile.menu.unmuted', defaultMessage: 'Unmuted @{name}' }, { name: displayName })
            : intl.formatMessage({ id: 'profile.menu.muted', defaultMessage: 'Muted @{name}' }, { name: displayName }),
        });
      },
      onError: () => {
        toast({
          title: userMuted
            ? intl.formatMessage({ id: 'profile.menu.unmuteFailed', defaultMessage: 'Failed to unmute user' })
            : intl.formatMessage({ id: 'profile.menu.muteFailed', defaultMessage: 'Failed to mute user' }),
          variant: 'destructive',
        });
      },
    });
    close();
  };

  const handleReport = () => openAfterClose(setReportOpen);
  const handleAddToList = () => openAfterClose(setAddToListOpen);

  const handleToggleTop8 = () => {
    if (inTop8) {
      removeFromTop8.mutate(pubkey, {
        onSuccess: () => toast({ title: intl.formatMessage({ id: 'profile.menu.top8Removed', defaultMessage: 'Removed @{name} from your Top 8' }, { name: displayName }) }),
        onError: () => toast({ title: intl.formatMessage({ id: 'profile.menu.top8Failed', defaultMessage: 'Failed to update your Top 8' }), variant: 'destructive' }),
      });
    } else {
      addToTop8.mutate(pubkey, {
        onSuccess: () => toast({
          title: intl.formatMessage({ id: 'profile.menu.top8Added', defaultMessage: '@{name} is in your Top 8' }, { name: displayName }),
          description: intl.formatMessage({ id: 'profile.menu.top8AddedDescription', defaultMessage: 'Drag to rank them on the Top 8 page.' }),
        }),
        onError: (error) => toast({
          title: top8IsFull
            ? intl.formatMessage({ id: 'top8.edit.fullTitle', defaultMessage: 'Your Top 8 is full' })
            : intl.formatMessage({ id: 'profile.menu.top8Failed', defaultMessage: 'Failed to update your Top 8' }),
          description: top8IsFull
            ? intl.formatMessage({ id: 'profile.menu.top8FullDescription', defaultMessage: 'Remove someone on the Top 8 page to make room.' })
            : error instanceof Error ? error.message : undefined,
          variant: 'destructive',
        }),
      });
    }
    close();
  };

  const handleToggleLove = () => {
    impactLight();
    const mutation = loved ? removeLove : addLove;
    mutation.mutate(pubkey, {
      onSuccess: () => {
        if (!loved) onLoved?.();
        toast({
          title: loved
            ? intl.formatMessage({ id: 'profile.menu.loveRemoved', defaultMessage: 'Removed @{name} from your Love List' }, { name: displayName })
            : intl.formatMessage({ id: 'profile.menu.loveAdded', defaultMessage: '@{name} is on your Love List ❤️' }, { name: displayName }),
          description: loved
            ? undefined
            : intl.formatMessage({ id: 'profile.menu.loveAddedDescription', defaultMessage: 'Find their posts in the Loved tab of your feed.' }),
        });
      },
      onError: () => toast({ title: intl.formatMessage({ id: 'profile.menu.loveFailed', defaultMessage: 'Failed to update Love List' }), variant: 'destructive' }),
    });
    close();
  };

  const handleViewEventJson = () => openAfterClose(setEventJsonOpen);

  const handleToggleSidebar = () => {
    if (isInSidebar) {
      removeFromSidebar(sidebarId);
      toast({ title: intl.formatMessage({ id: 'profile.menu.sidebarRemoved', defaultMessage: 'Removed from sidebar' }) });
    } else {
      addToSidebar(sidebarId);
      toast({ title: intl.formatMessage({ id: 'profile.menu.sidebarAdded', defaultMessage: 'Added to sidebar' }) });
    }
    close();
  };

  const handleRecovery = () => openAfterClose(setRecoveryOpen);
  const handleGiveBadge = () => openAfterClose(setGiveBadgeOpen);
  const handleWriteLetter = () => {
    close();
    navigate(`/letters/compose?to=${npubEncoded}`);
  };
  const handleMessageOnArmada = () => {
    close();
    openUrl(`https://armada.buzz/dm/${npubEncoded}`);
  };
  const handleZap = () => {
    close();
    setZapMounted(true);
    setTimeout(() => zapTriggerRef.current?.click(), 150);
  };

  return (
  <>
    <AdaptiveDialog open={open} onOpenChange={onOpenChange}>
      <AdaptiveDialogContent
        className="max-w-md max-h-[85dvh] p-0 rounded-2xl [&>button]:hidden"
        overlayScrollbar
        aria-describedby={undefined}
      >
        <AdaptiveDialogTitle className="sr-only">
          <FormattedMessage id="profile.menu.title" defaultMessage="Profile options" />
        </AdaptiveDialogTitle>

        {/* Who the menu is about, its banner flush with the sheet's top and
            sides like the post menu's post preview. */}
        <div className="pb-4">
          <ProfileMenuHeader pubkey={pubkey} displayName={displayName} />
        </div>

        {/* Quick actions — the most-used things you do to a profile, as round buttons. */}
        <QuickActions>
          <QuickAction
            icon={<Link2 className="size-5" />}
            label={intl.formatMessage({ id: 'profile.menu.copyLinkShort', defaultMessage: 'Copy link' })}
            ariaLabel={intl.formatMessage({ id: 'profile.menu.copyLink', defaultMessage: 'Copy profile link' })}
            onClick={handleCopyLink}
          />
          {canShare() && (
            <QuickAction
              icon={<Share2 className="size-5" />}
              label={intl.formatMessage({ id: 'profile.menu.share', defaultMessage: 'Share' })}
              onClick={handleShare}
            />
          )}
          {isOwnProfile && (
            <QuickAction
              icon={<QrCode className="size-5" />}
              label={intl.formatMessage({ id: 'profile.menu.qrCode', defaultMessage: 'QR code' })}
              ariaLabel={intl.formatMessage({ id: 'profile.shareFollowLink', defaultMessage: 'Share follow link' })}
              onClick={handleFollowQR}
            />
          )}
          {user && !isOwnProfile && (
            <QuickAction
              icon={<Mail className="size-5" />}
              label={intl.formatMessage({ id: 'letters.write', defaultMessage: 'Write a letter' })}
              onClick={handleWriteLetter}
            />
          )}
          {!isOwnProfile && (
            <QuickAction
              icon={<ArmadaIcon className="size-5" />}
              label={intl.formatMessage({ id: 'profile.menu.messageShort', defaultMessage: 'Message' })}
              ariaLabel={intl.formatMessage({ id: 'profile.menu.messageOnArmada', defaultMessage: 'Message on Armada' })}
              onClick={handleMessageOnArmada}
            />
          )}
        </QuickActions>

        {/* Everything here is about this one profile, so the rows sit in one
            unlabelled group; only mute and report are set apart below it. */}
        <MenuDivider />

        <div className="py-1">
          <MenuItem
            icon={<ListPlus className="size-5" />}
            label={intl.formatMessage({ id: 'profile.menu.addToList', defaultMessage: 'Add to list' })}
            onClick={handleAddToList}
          />
          <MenuItem
            icon={isInSidebar ? <Trash2 className="size-5" /> : <PanelLeft className="size-5" />}
            label={isInSidebar
              ? intl.formatMessage({ id: 'profile.menu.removeFromSidebar', defaultMessage: 'Remove from sidebar' })
              : intl.formatMessage({ id: 'profile.menu.addToSidebar', defaultMessage: 'Add to sidebar' })}
            onClick={handleToggleSidebar}
          />
          {/* Top 8 (kind 18678). Shown even when the Top 8 is full — hiding the
              row would leave no explanation for why; the failed add toasts
              "your Top 8 is full" and points at the Top 8 page instead. */}
          {user && !isOwnProfile && (
            <MenuItem
              icon={<Crown className="size-5" />}
              label={inTop8
                ? intl.formatMessage({ id: 'profile.menu.removeFromTop8', defaultMessage: 'Remove from Top 8' })
                : intl.formatMessage({ id: 'profile.menu.addToTop8', defaultMessage: 'Add to Top 8' })}
              onClick={handleToggleTop8}
            />
          )}
          {/* Love List (kind 15683). */}
          {showLove && (
            <MenuItem
              icon={loved ? <HeartMinus className="size-5" /> : <HeartPlus className="size-5" />}
              label={loved
                ? intl.formatMessage({ id: 'profile.menu.removeFromLoveList', defaultMessage: 'Remove from Love List' })
                : intl.formatMessage({ id: 'profile.menu.addToLoveList', defaultMessage: 'Add to Love List' })}
              onClick={handleToggleLove}
            />
          )}
          {showZap && (
            <MenuItem
              icon={<Zap className="size-5" />}
              label={intl.formatMessage({ id: 'profile.menu.zap', defaultMessage: 'Zap' })}
              onClick={handleZap}
            />
          )}
          {user && !isOwnProfile && (
            <MenuItem
              icon={<Award className="size-5" />}
              label={intl.formatMessage({ id: 'profile.menu.awardBadge', defaultMessage: 'Award badge' })}
              onClick={handleGiveBadge}
            />
          )}
          {isOwnProfile && (
            <MenuItem
              icon={<RotateCcw className="size-5" />}
              label={intl.formatMessage({ id: 'profile.menu.recovery', defaultMessage: 'Profile recovery' })}
              onClick={handleRecovery}
            />
          )}
        </div>

        {!isOwnProfile && (
          <>
            <MenuDivider />
            <div className="py-1">
              <MenuItem
                icon={<VolumeX className="size-5" />}
                label={userMuted
                  ? intl.formatMessage({ id: 'profile.menu.unmute', defaultMessage: 'Unmute @{name}' }, { name: displayName })
                  : intl.formatMessage({ id: 'profile.menu.mute', defaultMessage: 'Mute @{name}' }, { name: displayName })}
                onClick={handleMuteUser}
              />
              <MenuItem
                icon={<Flag className="size-5" />}
                label={intl.formatMessage({ id: 'profile.menu.report', defaultMessage: 'Report @{name}' }, { name: displayName })}
                onClick={handleReport}
                destructive
              />
            </div>
          </>
        )}

        <MenuDivider />

        {/* Advanced — the raw key and event, folded away until asked for. */}
        <MenuAdvanced
          label={<FormattedMessage id="profile.menu.advanced" defaultMessage="Advanced" />}
          open={advancedOpen}
          onOpenChange={setAdvancedOpen}
        >
          <MenuItem
            icon={<ClipboardCopy className="size-5" />}
            label={intl.formatMessage({ id: 'profile.menu.copyPubkey', defaultMessage: 'Copy public key' })}
            onClick={handleCopyPubkey}
          />
          {authorEvent && (
            <MenuItem
              icon={<FileJson className="size-5" />}
              label={intl.formatMessage({ id: 'profile.menu.viewJson', defaultMessage: 'View Event JSON' })}
              onClick={handleViewEventJson}
            />
          )}
        </MenuAdvanced>

        <MenuDivider />

        <MenuCloseButton onClick={close}>
          <FormattedMessage id="widgets.common.close" defaultMessage="Close" />
        </MenuCloseButton>
      </AdaptiveDialogContent>
    </AdaptiveDialog>

    <ReportDialog pubkey={pubkey} open={reportOpen} onOpenChange={setReportOpen} />

    {authorEvent && (
      <EventJsonDialog
        event={authorEvent}
        open={eventJsonOpen}
        onOpenChange={setEventJsonOpen}
      />
    )}

    {addToListOpen && (
      <AddToListDialog
        pubkey={pubkey}
        displayName={displayName}
        open={addToListOpen}
        onOpenChange={setAddToListOpen}
      />
    )}

    {isOwnProfile && (
      <>
        <ProfileRecoveryDialog
          open={recoveryOpen}
          onOpenChange={setRecoveryOpen}
        />
        <FollowQRDialog
          open={followQROpen}
          onOpenChange={setFollowQROpen}
        />
      </>
    )}

    {!isOwnProfile && (
      <GiveBadgeDialog
        open={giveBadgeOpen}
        onOpenChange={setGiveBadgeOpen}
        recipientPubkey={pubkey}
        recipientName={displayName}
      />
    )}

    {showZap && authorEvent && zapMounted && (
      <ZapDialog target={authorEvent}>
        <span ref={zapTriggerRef} className="hidden" />
      </ZapDialog>
    )}
  </>
  );
}

/**
 * The profile menu's header: who it's about, laid out like the top of their
 * profile page — the horizon banner running to the sheet's top and sides,
 * with their avatar over its curve and their name below.
 */
function ProfileMenuHeader({ pubkey, displayName }: { pubkey: string; displayName: string }) {
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const authorEvent = author.data?.event;
  const banner = sanitizeUrl(metadata?.banner);
  const gradient = <div className="absolute inset-0 bg-gradient-to-br from-accent/10 via-transparent to-primary/5" />;

  return (
    <div>
      <div className="planet-horizon-banner relative h-24">
        <div className="planet-horizon bg-secondary">
          {banner ? (
            <FallbackImage
              src={banner}
              imeta={author.data?.imeta?.banner}
              placeholder={null}
              fadeIn
              className="relative size-full object-cover"
              decoding="async"
              fallback={gradient}
            />
          ) : gradient}
        </div>
        <svg className="planet-horizon-rim pointer-events-none" viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 0Q50 2 100 0" fill="none" className="stroke-primary/45" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>

      <div className="relative -mt-10 px-4">
        {author.isLoading ? (
          <Skeleton className="size-16 rounded-full border-4 border-background" />
        ) : (
          <Avatar shape={getAvatarShape(metadata)} className="size-16 border-4 border-background">
            <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt="" />
            <AvatarFallback className="bg-primary/20 text-lg text-primary">{displayName.charAt(0).toUpperCase()}</AvatarFallback>
          </Avatar>
        )}
        <div className="mt-2 flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-lg font-bold">
            {authorEvent ? <EmojifiedText tags={authorEvent.tags}>{displayName}</EmojifiedText> : displayName}
          </span>
          {metadata?.nip05 && (
            <VerifiedNip05Text nip05={metadata.nip05} pubkey={pubkey} className="truncate text-sm text-muted-foreground" />
          )}
        </div>
      </div>
    </div>
  );
}

// ----- Following User Row -----

function FollowingUserRow({ pubkey, onNavigate }: { pubkey: string; onNavigate?: () => void }) {
  const intl = useIntl();
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const npubEncoded = useMemo(() => nip19.npubEncode(pubkey), [pubkey]);

  return (
    <Link
      to={`/${npubEncoded}`}
      onClick={onNavigate}
      className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/40 transition-colors"
    >
      {author.isLoading ? (
        <>
          <Skeleton className="size-10 rounded-full shrink-0" />
          <div className="space-y-1.5 min-w-0">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-36" />
          </div>
        </>
      ) : (
        <>
          <Avatar shape={avatarShape} className="size-10 shrink-0">
            <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
            <AvatarFallback className="bg-primary/20 text-primary text-sm">
              {displayName[0]?.toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="font-bold text-sm truncate">
              {author.data?.event ? (
                <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
              ) : displayName}
            </div>
            {metadata?.nip05 && (
              <VerifiedNip05Text nip05={metadata.nip05} pubkey={pubkey} className="text-xs text-muted-foreground truncate block" />
            )}
            {metadata?.about && (
              <div className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{metadata.about}</div>
            )}
          </div>
        </>
      )}
    </Link>
  );
}

type EditableTab = { label: string; isCore: boolean; tab?: ProfileTab };

function SortableTabChip({
  tab, active, onSelect, onRemove, onEdit,
}: {
  tab: EditableTab;
  active: boolean;
  onSelect: () => void;
  onRemove: () => void;
  onEdit?: () => void;
}) {
  const intl = useIntl();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: tab.label });
  const chipRef = useRef<HTMLDivElement>(null);
  useActiveTabIndicator(active, chipRef);

  return (
    <div
      ref={(node) => {
        setNodeRef(node);
        (chipRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
      }}
      style={{ transform: transform ? DndCSS.Transform.toString({ ...transform, x: Math.round(transform.x), y: Math.round(transform.y) }) : undefined, transition }}
      className={cn(
        'shrink-0 relative flex items-stretch group/chip px-1 text-sm font-medium select-none whitespace-nowrap',
        active ? 'text-foreground' : 'text-muted-foreground',
        isDragging && 'opacity-60 z-50',
      )}
      {...attributes}
    >
      {/* Grip handle */}
      <span
        {...listeners}
        className="shrink-0 flex items-center cursor-grab active:cursor-grabbing touch-none pr-1"
        aria-label={intl.formatMessage({ id: 'profile.tabs.dragToReorder', defaultMessage: 'Drag to reorder' })}
      >
        <GripVertical className="size-4 text-muted-foreground/40" />
      </span>

      {/* Tab label — tap navigates */}
      <button
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); onSelect(); }}
        className="py-3.5 pr-1"
      >
        {tabDisplayLabel(intl, tab.label)}
      </button>

      {/* Edit — only rendered for active custom (non-core) tabs */}
      {active && !tab.isCore && onEdit && (
        <button
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onEdit(); }}
          className="shrink-0 flex items-center justify-center py-3.5 px-1.5 text-muted-foreground/50 hover:text-primary transition-colors"
          aria-label={intl.formatMessage({ id: 'profile.tabs.edit', defaultMessage: 'Edit {tab}' }, { tab: tabDisplayLabel(intl, tab.label) })}
        >
          <Pencil className="size-3.5" />
        </button>
      )}

      {/* × — only rendered when active */}
      {active && (
        <button
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          className="shrink-0 flex items-center justify-center text-xl leading-none font-bold py-3.5 pl-1 pr-1 text-muted-foreground/50 hover:text-destructive transition-colors"
          aria-label={intl.formatMessage({ id: 'profile.tabs.remove', defaultMessage: 'Remove {tab}' }, { tab: tabDisplayLabel(intl, tab.label) })}
        >
          ×
        </button>
      )}
    </div>
  );
}

// ----- Favicon (mobile) -----



// ----- Bitcoin QR Modal (mobile) -----

function BitcoinQRModal({ address }: { address: string }) {
  const intl = useIntl();
  const [qrUrl, setQrUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    QRCode.toDataURL(`bitcoin:${address}`, {
      width: 280,
      margin: 2,
      color: { dark: '#000000', light: '#FFFFFF' },
    }).then(setQrUrl).catch(console.error);
  }, [address]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(address);
    setCopied(true);
    toast({
      title: intl.formatMessage({ id: 'profile.bitcoin.copied', defaultMessage: 'Copied' }),
      description: intl.formatMessage({ id: 'profile.bitcoin.copiedDescription', defaultMessage: 'Bitcoin address copied to clipboard' }),
    });
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <DialogContent className="sm:max-w-[360px] p-6 overflow-hidden rounded-2xl [&>button]:top-6 [&>button]:right-6">
      <div className="min-w-0">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div className="size-7 rounded-full bg-orange-500 flex items-center justify-center shrink-0">
              <Bitcoin className="size-4 text-white" />
            </div>
            <span>Bitcoin</span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex justify-center my-5">
          <div className="bg-white p-3 rounded-xl">
            {qrUrl ? (
              <img src={qrUrl} alt={intl.formatMessage({ id: 'profile.bitcoin.qrAlt', defaultMessage: 'Bitcoin QR' })} className="size-[220px]" decoding="async" />
            ) : (
              <div className="size-[220px] bg-muted animate-pulse rounded" />
            )}
          </div>
        </div>

        <button
          onClick={handleCopy}
          className="flex items-center gap-2 w-full bg-secondary/60 hover:bg-secondary/80 transition-colors rounded-lg pl-3 pr-2.5 py-2.5 text-left cursor-pointer overflow-hidden"
        >
          <span className="min-w-0 font-mono text-xs truncate">{address}</span>
          <span className="shrink-0 ml-auto">
            {copied ? <Check className="size-4 text-green-500" /> : <Copy className="size-4 text-muted-foreground" />}
          </span>
        </button>
      </div>
    </DialogContent>
  );
}

// ----- Profile field helpers -----

/** Simple email regex for display purposes. */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Bech32 charset used by NIP-19 identifiers. */
const B32 = '023456789acdefghjklmnpqrstuvwxyz';

/** Regex that matches nostr:<nip19> URIs. */
const NOSTR_URI_REGEX = new RegExp(`^nostr:(note1|nevent1|naddr1|npub1|nprofile1)[${B32}]+$`);

/** Parse a nostr: URI value and return embed info, or null if not a valid nostr URI. */
function parseNostrUri(value: string): { type: 'note'; eventId: string } | { type: 'nevent'; eventId: string; relays?: string[]; author?: string } | { type: 'naddr'; addr: AddrCoords } | { type: 'profile'; pubkey: string } | null {
  const trimmed = value.trim();
  if (!NOSTR_URI_REGEX.test(trimmed)) return null;
  try {
    const bech32 = trimmed.slice('nostr:'.length);
    const decoded = decodeNip19(bech32);
    switch (decoded.type) {
      case 'note':
        return { type: 'note', eventId: decoded.data as string };
      case 'nevent':
        return { type: 'nevent', eventId: decoded.data.id, relays: decoded.data.relays, author: decoded.data.author };
      case 'naddr':
        return { type: 'naddr', addr: decoded.data as AddrCoords };
      case 'npub':
        return { type: 'profile', pubkey: decoded.data as string };
      case 'nprofile':
        return { type: 'profile', pubkey: decoded.data.pubkey };
      default:
        return null;
    }
  } catch {
    return null;
  }
}

// ----- Inline Profile Field (mobile) -----

function ProfileFieldInline({ field }: { field: { label: string; value: string } }) {
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const { toast } = useToast();
  const intl = useIntl();
  const isBtc = field.label === '$BTC';
  const safeUrl = sanitizeUrl(field.value);
  const isUrl = !!safeUrl;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(field.value);
    setCopied(true);
    toast({
      title: intl.formatMessage({ id: 'profile.bitcoin.copied', defaultMessage: 'Copied' }),
      description: intl.formatMessage({ id: 'profile.bitcoin.copiedDescription', defaultMessage: 'Bitcoin address copied to clipboard' }),
    });
    setTimeout(() => setCopied(false), 2000);
  };

  if (isBtc) {
    return (
      <div className="flex items-center gap-2 min-w-0">
        <div className="size-5 rounded-full bg-orange-500 flex items-center justify-center shrink-0">
          <Bitcoin className="size-3 text-white" />
        </div>
        <span className="text-sm font-semibold shrink-0">Bitcoin</span>
        <span className="text-sm text-muted-foreground font-mono truncate">{field.value.slice(0, 12)}…{field.value.slice(-6)}</span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={handleCopy}
            className="p-1 rounded hover:bg-secondary transition-colors text-muted-foreground hover:text-primary"
            title={intl.formatMessage({ id: 'profile.bitcoin.copyAddress', defaultMessage: 'Copy address' })}
          >
            {copied ? <Check className="size-4 text-green-500" /> : <Copy className="size-4" />}
          </button>
          <Dialog open={qrOpen} onOpenChange={setQrOpen}>
            <DialogTrigger asChild>
              <button className="p-1 rounded hover:bg-secondary transition-colors text-muted-foreground hover:text-primary" title={intl.formatMessage({ id: 'profile.bitcoin.showQr', defaultMessage: 'Show QR code' })}>
                <QrCode className="size-4" />
              </button>
            </DialogTrigger>
            {/* The modal draws its QR code on mount; a closed dialog still mounts it. */}
            <MountOnOpen open={qrOpen}>
              <BitcoinQRModal address={field.value} />
            </MountOnOpen>
          </Dialog>
          {validateBitcoinAddress(field.value) && (
            <a
              href={`https://mempool.space/address/${field.value}`}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1 rounded hover:bg-secondary transition-colors text-muted-foreground hover:text-primary"
              title={intl.formatMessage({ id: 'profile.bitcoin.viewOnMempool', defaultMessage: 'View on mempool.space' })}
            >
              <ExternalLink className="size-4" />
            </a>
          )}
        </div>
      </div>
    );
  }

  if (isWeatherFieldLabel(field.label)) {
    return <WeatherFieldInline value={field.value} />;
  }

  // Nostr URI: render embedded event
  const nostrEmbed = parseNostrUri(field.value);
  if (nostrEmbed) {
    return (
      <div className="min-w-0">
        <span className="text-sm text-muted-foreground">{field.label}</span>
        {nostrEmbed.type === 'note' && (
          <EmbeddedNote eventId={nostrEmbed.eventId} className="mt-1" />
        )}
        {nostrEmbed.type === 'nevent' && (
          <EmbeddedNote eventId={nostrEmbed.eventId} relays={nostrEmbed.relays} authorHint={nostrEmbed.author} className="mt-1" />
        )}
        {nostrEmbed.type === 'naddr' && (
          <EmbeddedNaddr addr={nostrEmbed.addr} className="mt-1" />
        )}
        {nostrEmbed.type === 'profile' && (
          <Link to={`/${nip19.npubEncode(nostrEmbed.pubkey)}`} className="text-sm text-primary hover:underline">
            {nip19.npubEncode(nostrEmbed.pubkey).slice(0, 16)}...
          </Link>
        )}
      </div>
    );
  }

  // Email field: render as mailto link
  const isEmail = field.label.toLowerCase() === 'email' && EMAIL_REGEX.test(field.value);
  if (isEmail) {
    return (
      <div className="flex items-center gap-1.5 min-w-0">
        <Mail className="size-4 shrink-0 text-muted-foreground" />
        <span className="text-sm text-muted-foreground shrink-0">{field.label}</span>
        <a href={`mailto:${field.value}`} className="text-sm text-primary hover:underline truncate">
          {field.value}
        </a>
      </div>
    );
  }

  if (isUrl && safeUrl && isAudioUrl(safeUrl)) {
    return <MiniAudioPlayer src={safeUrl} label={field.label || undefined} />;
  }

  if (isUrl && safeUrl && isImageUrl(safeUrl)) {
    return (
      <div className="min-w-0">
        {field.label && <div className="text-sm text-muted-foreground mb-1">{field.label}</div>}
        <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="block">
          <img
            src={safeUrl}
            alt={field.label || intl.formatMessage({ id: 'profile.field.imageAlt', defaultMessage: 'Profile image' })}
            className="w-full max-w-sm rounded-lg object-cover"
            loading="lazy"
            decoding="async"
          />
        </a>
      </div>
    );
  }

  if (isUrl && safeUrl && isVideoUrl(safeUrl)) {
    return (
      <div className="min-w-0">
        {field.label && <div className="text-sm text-muted-foreground mb-1">{field.label}</div>}
        <div className="rounded-lg overflow-hidden max-w-sm">
          <VideoPlayer src={safeUrl} />
        </div>
      </div>
    );
  }

  if (isUrl && safeUrl) {
    return (
      <div className="flex items-center gap-1.5 min-w-0">
        <ExternalFavicon url={safeUrl} size={16} className="shrink-0" />
        <span className="text-sm text-muted-foreground shrink-0">{field.label}</span>
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-primary hover:underline truncate"
        >
          {safeUrl.replace(/^https?:\/\//, '')}
        </a>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <span className="text-sm text-muted-foreground shrink-0">{field.label}</span>
      <span className="text-sm truncate">{field.value}</span>
    </div>
  );
}

function WeatherFieldInline({ value }: { value: string }) {
  return <WeatherStationCard value={value} compact />;
}

// ----- Pinned Label -----

function PinnedLabel({ isOwn, onUnpin }: { isOwn: boolean; onUnpin: () => void }) {
  if (isOwn) {
    return (
      <button
        className="group flex items-center gap-1.5 text-xs text-muted-foreground px-4 pt-3 pb-0 hover:text-destructive transition-colors"
        onClick={(e) => { e.stopPropagation(); onUnpin(); }}
      >
        <Pin className="size-3 rotate-45" />
        <span className="group-hover:hidden"><FormattedMessage id="profile.pinned" defaultMessage="Pinned" /></span>
        <span className="hidden group-hover:inline"><FormattedMessage id="profile.unpin" defaultMessage="Unpin?" /></span>
      </button>
    );
  }

  return (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground px-4 pt-3 pb-0">
      <Pin className="size-3 rotate-45" />
      <span><FormattedMessage id="profile.pinned" defaultMessage="Pinned" /></span>
    </div>
  );
}

// ----- Profile Image Lightbox -----

export function ProfileImageLightbox({ imageUrl, imeta, onClose }: { imageUrl: string; imeta?: ImetaEntry; onClose: () => void }) {
  const intl = useIntl();
  const [isLoaded, setIsLoaded] = useState(false);
  // Same source as the avatar/banner it was opened from: declared fallbacks,
  // and an encrypted image decrypted (shared, so usually already done).
  const source = useProfileImageSource(imageUrl, imeta);
  const encryption = source.imeta?.encryption;
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Vertical swipe-to-dismiss state
  const dragY = useRef<number | null>(null);
  const verticalOffset = useRef(0);
  const animatingRef = useRef(false);
  const EASING = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';
  const DURATION = 280;

  // Keyboard navigation
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  // Lock body scroll
  useEffect(() => {
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = original;
    };
  }, []);

  // Back gesture (iOS edge-swipe / Android) closes the viewer instead of
  // navigating the page away.
  useBackDismiss(onClose);

  // Safety: clear animating lock on unmount so stale refs can't block controls
  useEffect(() => () => { animatingRef.current = false; }, []);

  /** Backdrop fades in-place; all visible content translates together via contentRef. */
  const applyVerticalDismiss = useCallback((offsetY: number, transition: string) => {
    const el = containerRef.current;
    const content = contentRef.current;
    if (!el || !content) return;
    const progress = Math.min(Math.abs(offsetY) / (window.innerHeight * 0.4), 1);
    el.style.transition = transition ? `opacity ${transition.split(' ').slice(1).join(' ')}` : 'none';
    el.style.opacity = String(1 - progress * 0.6);
    content.style.transition = transition;
    content.style.transform = `translateY(${offsetY}px)`;
  }, []);

  const onTouchStart = (e: React.TouchEvent) => {
    if (animatingRef.current || e.touches.length >= 2) return;
    dragY.current = e.touches[0].clientY;
    applyVerticalDismiss(0, 'none');
    verticalOffset.current = 0;
  };

  // Use non-passive touchmove to allow preventDefault
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handler = (e: TouchEvent) => {
      if (dragY.current === null || animatingRef.current || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - dragY.current;
      // Only start tracking after a small threshold
      if (Math.abs(dy) < 4) return;
      e.preventDefault();
      verticalOffset.current = dy;
      applyVerticalDismiss(dy, 'none');
    };
    el.addEventListener('touchmove', handler, { passive: false });
    return () => el.removeEventListener('touchmove', handler);
  }, [applyVerticalDismiss]);

  const onTouchEnd = (e: React.TouchEvent) => {
    if (dragY.current === null || animatingRef.current) { dragY.current = null; return; }
    const dy = e.changedTouches[0].clientY - dragY.current;
    dragY.current = null;
    const committed = Math.abs(dy) > window.innerHeight * 0.15;
    if (committed) {
      animatingRef.current = true;
      const targetY = dy > 0 ? window.innerHeight : -window.innerHeight;
      applyVerticalDismiss(targetY, `transform ${DURATION}ms ${EASING}`);
      setTimeout(() => {
        verticalOffset.current = 0;
        onClose();
        animatingRef.current = false;
      }, DURATION);
    } else {
      applyVerticalDismiss(0, `transform ${DURATION}ms ${EASING}`);
      verticalOffset.current = 0;
    }
  };

  const handleBackdropClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'IMG' || target.closest('button') || target.closest('[data-gallery-topbar]')) return;
    e.stopPropagation();
    e.preventDefault();
    onClose();
  };

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    // The URL of an encrypted image is ciphertext — save the plaintext instead.
    if (encryption) void downloadDecryptedUrl(imageUrl, encryption).catch(() => {});
    else {
      // Profile metadata is untrusted: without this a `magnet:` or `lightning:`
      // "picture" would hand off to another app.
      const safe = sanitizeUrl(imageUrl);
      if (safe) openUrl(safe);
    }
  };

  return createPortal(
    <div
      ref={containerRef}
      className="fixed inset-0 z-[100] flex items-center justify-center animate-in fade-in duration-200"
      onClick={handleBackdropClick}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Backdrop — fades in-place, never translates */}
      <div className="absolute inset-0 bg-black/90 backdrop-blur-md" />

      {/* All interactive content — translated together during swipe-to-dismiss */}
      <div ref={contentRef} className="absolute inset-0">
        <div data-gallery-topbar className="absolute left-0 right-0 z-10 flex items-center justify-end px-4 py-3 safe-area-inset-top">
          <div className="flex items-center gap-1">
            <button
              onClick={handleDownload}
              className="p-2.5 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors"
              title={intl.formatMessage({ id: 'profile.lightbox.openOriginal', defaultMessage: 'Open original' })}
            >
              <Download className="size-5" />
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); e.preventDefault(); onClose(); }}
              className="p-2.5 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors"
              title={intl.formatMessage({ id: 'gallery.close', defaultMessage: 'Close (Esc)' })}
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        <div className="relative z-[1] flex items-center justify-center w-full h-full px-4 py-16 sm:px-16">
          {!isLoaded && !source.failed && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="size-8 border-2 border-white/20 border-t-white/80 rounded-full animate-spin" />
            </div>
          )}
          {source.src && !source.failed && <img
            key={source.src}
            src={source.src}
            alt=""
            className={cn(
              'max-w-full max-h-full object-contain rounded-lg select-none transition-opacity duration-300',
              isLoaded ? 'opacity-100' : 'opacity-0',
            )}
            onLoad={() => setIsLoaded(true)}
            onError={source.onError}
            draggable={false}
            decoding="async"
          />}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ----- Followers List Modal (paginated via kind:3 #p queries) -----

const FOLLOWERS_PAGE_SIZE = 20;

/** Scroll distance (px) over which the profile header settles into its scrolled state. */
const PROFILE_SCROLL_RANGE_PX = 120;

/** Whether CSS can drive the scroll-linked header itself (see index.css). */
const SCROLL_TIMELINES = typeof CSS !== 'undefined' && CSS.supports?.('animation-timeline: scroll()') === true;

/** How long the banner takes to spring back after a pull (the `.ptr-follow` transition). */
const PULL_SPRING_BACK_MS = 450;

interface FollowersPage {
  pubkeys: string[];
  oldestTimestamp: number | undefined;
}

interface FollowersListModalProps {
  pubkey: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  displayName: string;
}

/**
 * Quiet "You both like art, music and 3 more" line shown on profiles whose
 * interests list (kind 10015) overlaps the viewer's — a conversation starter
 * for making friends. Reads as prose (no boxes, no `#`); each interest links
 * to its tag feed. Tags are pre-validated by useProfileSupplementary.
 */
function SharedInterests({ tags }: { tags: string[] }) {
  const intl = useIntl();
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? tags : tags.slice(0, 3);
  const hidden = tags.length - shown.length;

  const links = shown.map((tag) => (
    <Link
      key={tag}
      to={`/t/${encodeURIComponent(tag)}`}
      className="font-medium text-foreground hover:text-primary hover:underline"
    >
      {tag}
    </Link>
  ));

  return (
    <div className="flex items-start gap-1.5 mt-2 text-sm text-muted-foreground">
      <HeartHandshake className="size-3.5 shrink-0 mt-0.5 text-primary" aria-hidden="true" />
      <p className="min-w-0 break-words">
        {hidden > 0 ? (
          <FormattedMessage
            id="profile.sharedInterests.more"
            defaultMessage="You both like {interests} and <more>{count} more</more>"
            values={{
              interests: intl.formatList(links, { type: 'unit' }),
              count: hidden,
              more: (chunks) => (
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  className="font-medium underline decoration-dotted underline-offset-2 hover:text-foreground transition-colors"
                >
                  {chunks}
                </button>
              ),
            }}
          />
        ) : (
          <FormattedMessage
            id="profile.sharedInterests"
            defaultMessage="You both like {interests}"
            values={{ interests: intl.formatList(links, { type: 'conjunction' }) }}
          />
        )}
      </p>
    </div>
  );
}

function FollowersListModal({ pubkey, open, onOpenChange, displayName }: FollowersListModalProps) {
  const handleNavigate = useCallback(() => onOpenChange(false), [onOpenChange]);
  const { nostr } = useNostr();
  const intl = useIntl();

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
  } = useInfiniteQuery<FollowersPage, Error>({
    queryKey: ['followers-list', pubkey],
    queryFn: async ({ pageParam, signal }) => {
      const querySignal = AbortSignal.any([signal, AbortSignal.timeout(8000)]);

      const filter: import('@nostrify/nostrify').NostrFilter = {
        kinds: [3],
        '#p': [pubkey],
        limit: FOLLOWERS_PAGE_SIZE,
        ...(pageParam ? { until: pageParam as number } : {}),
      };

      const events = await nostr.query([filter], { signal: querySignal });

      // Deduplicate by author (kind 3 is replaceable — keep latest per author)
      const seen = new Set<string>();
      const unique: NostrEvent[] = [];
      const sorted = [...events].sort((a, b) => b.created_at - a.created_at);
      for (const ev of sorted) {
        if (!seen.has(ev.pubkey)) {
          seen.add(ev.pubkey);
          unique.push(ev);
        }
      }

      const oldestTimestamp = sorted.length > 0
        ? sorted[sorted.length - 1].created_at
        : undefined;

      return {
        pubkeys: unique.map((ev) => ev.pubkey),
        oldestTimestamp,
      };
    },
    getNextPageParam: (lastPage) => {
      if (lastPage.pubkeys.length === 0 || lastPage.oldestTimestamp === undefined) {
        return undefined;
      }
      return lastPage.oldestTimestamp - 1;
    },
    initialPageParam: undefined as number | undefined,
    enabled: open && !!pubkey,
    staleTime: 60 * 1000,
  });

  // Deduplicate across pages
  const allFollowers = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const page of data.pages) {
      for (const pk of page.pubkeys) {
        if (!seen.has(pk)) {
          seen.add(pk);
          result.push(pk);
        }
      }
    }
    return result;
  }, [data]);

  const { ref: loadMoreRef, inView } = useInView({ threshold: 0 });

  useEffect(() => {
    if (inView && hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [inView, hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <AdaptiveDialog open={open} onOpenChange={onOpenChange}>
      <AdaptiveDialogContent className="max-w-md p-0 gap-0 rounded-2xl overflow-hidden [&>button]:hidden" aria-describedby={undefined}>
        <div className="flex items-center justify-between px-4 py-3 shrink-0">
          <AdaptiveDialogTitle className="text-base font-bold">
            <FormattedMessage id="profile.followers.title" defaultMessage="{name}'s followers" values={{ name: displayName }} />
          </AdaptiveDialogTitle>
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full size-8"
            onClick={() => onOpenChange(false)}
            aria-label={intl.formatMessage({ id: 'widgets.common.close', defaultMessage: 'Close' })}
          >
            <X className="size-4" />
          </Button>
        </div>
        <MenuDivider className="mx-4 shrink-0" />
        <div className="min-h-0 overflow-y-auto overscroll-contain sidebar:max-h-[60vh]">
          {isLoading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : allFollowers.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground text-sm">
              <FormattedMessage id="profile.followers.empty" defaultMessage="No followers found." />
            </div>
          ) : (
            <>
              {allFollowers.map((pk) => <FollowingUserRow key={pk} pubkey={pk} onNavigate={handleNavigate} />)}
              {hasNextPage && (
                <div ref={loadMoreRef} className="py-4 flex justify-center">
                  {isFetchingNextPage && <Loader2 className="size-5 animate-spin text-muted-foreground" />}
                </div>
              )}
            </>
          )}
        </div>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

// ----- Main Component -----

const CORE_TAB_LABELS = ['Feed', 'Posts & replies', 'Media', 'Articles', 'Badges', 'Likes', 'Wall'];
const DEFAULT_TAB_LABELS = ['Feed', 'Posts & replies', 'Media', 'Articles', 'Likes', 'Wall'];

// Display names for the core tabs. The canonical English labels above are
// stored in kind 16769 events and used as keys, so only the rendering is localized.
const CORE_TAB_MESSAGES = defineMessages({
  'Feed': { id: 'profile.tab.feed', defaultMessage: 'Feed' },
  'Posts & replies': { id: 'profile.tab.postsAndReplies', defaultMessage: 'Posts & replies' },
  'Media': { id: 'profile.tab.media', defaultMessage: 'Media' },
  'Articles': { id: 'profile.tab.articles', defaultMessage: 'Articles' },
  'Badges': { id: 'profile.tab.badges', defaultMessage: 'Badges' },
  'Likes': { id: 'profile.tab.likes', defaultMessage: 'Likes' },
  'Wall': { id: 'profile.tab.wall', defaultMessage: 'Wall' },
});

const THEME_COLOR_MESSAGES = defineMessages({
  primary: { id: 'profile.theme.color.primary', defaultMessage: 'Primary' },
  text: { id: 'profile.theme.color.text', defaultMessage: 'Text' },
  background: { id: 'profile.theme.color.background', defaultMessage: 'Background' },
});

/** Localized display label for a profile tab (core tabs are translated, custom tabs shown as-is). */
function tabDisplayLabel(intl: IntlShape, label: string): string {
  const message = CORE_TAB_MESSAGES[label as keyof typeof CORE_TAB_MESSAGES];
  return message ? intl.formatMessage(message) : label;
}

// Stable empty vars list for core tabs rendered through ProfileSavedFeedContent.
const NO_TAB_VARS: TabVarDef[] = [];

// Map from canonical label → internal tab id for core tabs
const CORE_TAB_IDS: Record<string, string> = {
  'Feed': 'posts', 'Posts & replies': 'replies',
  'Media': 'media', 'Articles': 'articles', 'Badges': 'badges', 'Likes': 'likes', 'Wall': 'wall',
};

// Reverse of CORE_TAB_IDS: internal tab id → canonical label. Used to derive the
// shareable URL slug for the active core tab (custom tabs use their label as-is).
const CORE_ID_TO_LABEL: Record<string, string> = Object.fromEntries(
  Object.entries(CORE_TAB_IDS).map(([label, id]) => [id, label]),
);

// Turn a tab label into a lowercase, URL-friendly slug for the shareable hash,
// e.g. 'Posts & replies' → 'posts-replies', 'Cool Stuff' → 'cool-stuff'. Unicode
// letters/numbers are preserved (lowercased) so non-Latin labels still slug.
const slugifyTabLabel = (label: string): string =>
  label
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Commit a cheap static skeleton first, then mount the heavy body from an
 * effect. The lazy route reveal is an interruptible concurrent render, and on
 * slow devices query-cache updates restart it faster than a full pass over
 * this tree can finish — livelocking the route on its Suspense fallback. The
 * effect-driven render is sync priority and can't be restarted.
 */
export function ProfilePage() {
  const [bodyMounted, setBodyMounted] = useState(false);

  useEffect(() => {
    setBodyMounted(true);
  }, []);

  if (!bodyMounted) {
    return (
      <main className="flex-1 min-w-0 relative">
        <div className="planet-horizon-banner profile-banner relative">
          <div className="planet-horizon bg-secondary">
            <Skeleton className="w-full h-full rounded-none" />
          </div>
        </div>
        <div className="px-4 pb-4">
          <div className="relative -mt-12 md:-mt-16 mb-3">
            <Skeleton className="size-24 md:size-32 rounded-full border-4 border-background" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-64" />
          </div>
        </div>
      </main>
    );
  }

  return <ProfilePageInner />;
}

function ProfilePageInner() {
  const intl = useIntl();
  const { config } = useAppContext();
  const params = useParams();
  const npub = params.npub ?? params.nip19;
  const navigate = useNavigate();
  const location = useLocation();
  const { nostr } = useNostr();
  const { user } = useCurrentUser();
  const { toast } = useToast();
  const { isMuted: isMutedEvent } = useMuteFilter();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<CoreProfileTab | string>('posts');
  const [sidebarMediaUrl, setSidebarMediaUrl] = useState<string | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  // Hearts sprinkle over the header when this profile is added to the Love List.
  const [lovedCelebrating, setLovedCelebrating] = useState(false);
  // NIP-24 birthday — mutes the looping jingle while viewing a birthday profile.
  const [jingleMuted, setJingleMuted] = useState(false);
  // NIP-24 birthday — composer prefilled with a birthday wish mentioning this profile.
  const [birthdayComposeOpen, setBirthdayComposeOpen] = useState(false);
  const [followQROpen, setFollowQROpen] = useState(false);
  const [followersModalOpen, setFollowersModalOpen] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  // Sprinkle hearts over the header for a moment when a profile is loved.
  // prefers-reduced-motion callers skip it (the overlay is also hidden by CSS
  // as defense-in-depth).
  const handleLoved = useCallback(() => {
    if (prefersReducedMotion()) return;
    setLovedCelebrating(true);
  }, []);
  useEffect(() => {
    if (!lovedCelebrating) return;
    const timeout = setTimeout(() => setLovedCelebrating(false), CELEBRATION_DURATION_MS);
    return () => clearTimeout(timeout);
  }, [lovedCelebrating]);
  // Determine if the URL param is a NIP-05 identifier (contains @ or is a domain-like string)
  const isNip05Param = useMemo(() => {
    if (!npub) return false;
    // If it contains @, it's a NIP-05 identifier (e.g., user@domain.com)
    if (npub.includes('@')) return true;
    // If it contains a dot and doesn't start with npub1/nprofile1, it's a domain (e.g., fiatjaf.com)
    if (npub.includes('.') && !npub.startsWith('npub1') && !npub.startsWith('nprofile1')) return true;
    return false;
  }, [npub]);

  // Resolve NIP-05 identifier to pubkey if needed.
  // Use `isPending` (not `isLoading`) so the skeleton shows during the initial
  // React Query render where fetchStatus is still 'idle' before the first fetch
  // fires — isLoading (= isPending && isFetching) would be false in that window,
  // incorrectly triggering the "User not found" branch on a hard refresh.
  const { data: nip05Pubkey, isPending: nip05Loading } = useNip05Resolve(isNip05Param ? npub : undefined);

  // Determine pubkey: from NIP-05 resolution, NIP-19 decoding, raw hex, or logged-in user
  const pubkey = useMemo(() => {
    if (npub) {
      // If it's a NIP-05 identifier, use the resolved pubkey
      if (isNip05Param) {
        return nip05Pubkey ?? undefined;
      }
      // Raw 64-char hex pubkey (NIP19Page routes these here when the relay
      // resolves the hex to a kind-0 author)
      if (isNostrId(npub)) {
        return npub;
      }
      // Otherwise try to decode as NIP-19
      try {
        const decoded = decodeNip19(npub);
        if (decoded.type === 'npub') return decoded.data;
        if (decoded.type === 'nprofile') return decoded.data.pubkey;
      } catch {
        return undefined;
      }
    }
    return user?.pubkey;
  }, [npub, user, isNip05Param, nip05Pubkey]);

  // This component stays mounted when navigating between profiles (including
  // browser back/forward), so close the followers modal when the profile
  // changes. Adjusted during render so the next profile never paints with it open.
  const [modalPubkey, setModalPubkey] = useState(pubkey);
  if (modalPubkey !== pubkey) {
    setModalPubkey(pubkey);
    setFollowersModalOpen(false);
  }

  // Custom profile tabs from kind 16769
  const profileTabsQuery = useProfileTabs(pubkey);

  // Extract tabs and vars from the kind 16769 data
  const profileTabsData = useMemo<ProfileTabsData | null>(() => {
    if (!profileTabsQuery.isFetched) return null;
    return profileTabsQuery.data ?? null;
  }, [profileTabsQuery.data, profileTabsQuery.isFetched]);

  const profileSavedTabs = useMemo<ProfileTab[]>(() => {
    return profileTabsData?.tabs ?? [];
  }, [profileTabsData]);

  const profileVars = useMemo(() => profileTabsData?.vars ?? [], [profileTabsData]);

  const { publishProfileTabs, isPending: isPublishingTabs } = usePublishProfileTabs();

  // Tab edit mode (inline reorder/remove/add)
  const [tabEditMode, setTabEditMode] = useState(false);

  // All tabs as a flat ordered list for the drag UI — core tabs have isCore=true and can't be removed
  const [localTabs, setLocalTabs] = useState<EditableTab[]>([]);
  const [tabModalOpen, setTabModalOpen] = useState(false);
  const [editingTab, setEditingTab] = useState<ProfileTab | undefined>(undefined);

  // The ordered tab list for view mode:
  // - null (no kind 16769 event) → show all 5 defaults
  // - [] (event exists, all removed) → show nothing
  // - [...] (event with tabs) → show exactly those
  const viewTabs: EditableTab[] = useMemo(() => {
    if (profileTabsData === null) {
      // No event yet — show defaults (subset of core tabs)
      return DEFAULT_TAB_LABELS.map((label) => ({ label, isCore: true }));
    }
    // Event exists — use its tab list (may be empty)
    return profileTabsData.tabs.map((t) =>
      CORE_TAB_LABELS.includes(t.label)
        ? { label: t.label, isCore: true }
        : { label: t.label, isCore: false, tab: t },
    );
  }, [profileTabsData]);

  // Derive the ID of the first visible tab (used as default selection).
  const firstTabId = useMemo(() => {
    if (viewTabs.length === 0) return 'posts';
    const first = viewTabs[0];
    return CORE_TAB_IDS[first.label] ?? first.label;
  }, [viewTabs]);

  // ── Deep-linkable tabs ──────────────────────────────────────────────────────
  // The active tab is mirrored to the URL hash as a lowercase slug so a profile
  // tab can be linked and shared, e.g. `/npub1…#cool-stuff`. The first (default)
  // tab keeps a clean, hash-free URL.
  //
  // Only `selectTab` (invoked from user gestures) writes the URL; the effect
  // below is strictly read-only (hash → active tab). Keeping navigation out of
  // the effect is what prevents an activeTab↔hash update loop.
  const hashSlug = useMemo(() => {
    let raw = location.hash.replace(/^#/, '');
    if (!raw) return null;
    try {
      raw = decodeURIComponent(raw);
    } catch {
      // keep the raw (already-decoded) value
    }
    return slugifyTabLabel(raw) || null;
  }, [location.hash]);

  // Select the tab whose slug matches the URL hash once tabs are known; fall back
  // to the leftmost tab. Re-runs on hash changes too, so back/forward works. This
  // never navigates, so it can't feed back into selectTab's writes.
  useEffect(() => {
    if (!profileTabsQuery.isFetched) return;
    const match = hashSlug ? viewTabs.find((t) => slugifyTabLabel(t.label) === hashSlug) : undefined;
    const targetId = match ? (CORE_TAB_IDS[match.label] ?? match.label) : firstTabId;
    setActiveTab((prev) => (prev === targetId ? prev : targetId));
  }, [profileTabsQuery.isFetched, hashSlug, viewTabs, firstTabId]);

  // Switch tabs from a user gesture: update state and mirror the tab into the URL
  // hash. The first/default tab clears the hash for a clean, shareable base URL.
  const selectTab = useCallback((tabId: string) => {
    setActiveTab(tabId);
    const label = CORE_ID_TO_LABEL[tabId] ?? tabId;
    const desiredSlug = tabId === firstTabId ? '' : slugifyTabLabel(label);
    // Compare against the live hash normalized back to a slug, so browser
    // percent-encoding never triggers a redundant navigation.
    let currentRaw = window.location.hash.replace(/^#/, '');
    try {
      currentRaw = decodeURIComponent(currentRaw);
    } catch {
      // keep the raw value
    }
    if (slugifyTabLabel(currentRaw) !== desiredSlug) {
      navigate({ hash: desiredSlug ? `#${desiredSlug}` : '' }, { replace: true, preventScrollReset: true });
    }
  }, [firstTabId, navigate]);

  const enterTabEditMode = () => {
    setLocalTabs(viewTabs);
    setTabEditMode(true);
  };

  const handleTabDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      setLocalTabs((prev) => {
        const oldIdx = prev.findIndex((t) => t.label === active.id);
        const newIdx = prev.findIndex((t) => t.label === over.id);
        return arrayMove(prev, oldIdx, newIdx);
      });
    }
  };

  const handleRemoveLocalTab = (label: string) => {
    setLocalTabs((prev) => prev.filter((t) => t.label !== label));
  };

  // Canonical NIP-01 filters for core tabs so other clients can interpret the event.
  // Values are interpolated with the actual pubkey (not $me) since these are concrete filters.
  const CORE_TAB_FILTERS: Record<string, TabFilter> = pubkey ? {
    'Feed': { kinds: [1, 6], authors: [pubkey] },
    'Posts & replies': { authors: [pubkey] },
    'Media': { kinds: [1], authors: [pubkey] },
    'Articles': { kinds: [30023], authors: [pubkey] },
    'Badges': { kinds: [10008, 30008], authors: [pubkey] },
    'Likes': { kinds: [7], authors: [pubkey] },
    'Wall': { kinds: [1111], '#A': [`0:${pubkey}:`] },
  } : {};

  const articlesFeed = useMemo<ProfileTab>(
    () => ({ label: 'Articles', filter: { kinds: [30023], authors: pubkey ? [pubkey] : [] } }),
    [pubkey],
  );

  const handleSaveTabEdit = async () => {
    // Publish ALL tabs in order — core tabs get canonical filters,
    // custom tabs keep their full filter objects
    const allTabs: ProfileTab[] = localTabs.map((t) =>
      t.tab ?? { label: t.label, filter: CORE_TAB_FILTERS[t.label] ?? {} },
    );
    await publishProfileTabs({ tabs: allTabs, vars: profileVars });
    // If the active tab was removed, fall back to the first remaining tab
    const remainingIds = localTabs.map((t) => CORE_TAB_IDS[t.label] ?? t.label);
    if (!remainingIds.includes(activeTab)) {
      selectTab(remainingIds[0] ?? 'posts');
    }
    setTabEditMode(false);
  };

  const handleOpenAddCustomTab = () => { setEditingTab(undefined); setTabModalOpen(true); };

  // Called from the add/edit modal — in edit mode append to localTabs; otherwise publish immediately
  const handleSaveTab = async (tab: ProfileTab) => {
    if (tabEditMode) {
      setLocalTabs((prev) =>
        editingTab
          ? prev.map((t) => t.label === editingTab.label ? { label: tab.label, isCore: false, tab } : t)
          : [...prev, { label: tab.label, isCore: false, tab }],
      );
    } else {
      const base = editingTab
        ? profileSavedTabs.map((t) => t.label === editingTab.label ? tab : t)
        : [...profileSavedTabs, tab];
      await publishProfileTabs({ tabs: base, vars: profileVars });
    }
  };

  const dndSensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Drop active tab if it was deleted
  useEffect(() => {
    const isCoreTab = ['posts', 'replies', 'media', 'articles', 'badges', 'likes', 'wall'].includes(activeTab);
    if (!isCoreTab && !profileSavedTabs.find((t) => t.label === activeTab)) {
      selectTab(firstTabId);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileSavedTabs, firstTabId]);

  // Whether the profile has any visible tabs.
  const hasTabs = viewTabs.length > 0;

  // Infinite-scroll profile feed (posts/replies/media).
  // The first page piggybacks kind 0, seeding the author cache so the
  // profile header renders from the same relay round-trip as the feed.
  const {
    data: feedData,
    isPending: feedPending,
    fetchNextPage: fetchNextFeedPage,
    hasNextPage: hasNextFeedPage,
    isFetchingNextPage: isFetchingNextFeedPage,
  } = useProfileFeed(
    pubkey,
    (['posts', 'replies', 'media', 'likes', 'wall', 'badges'].includes(activeTab) ? activeTab : 'posts') as CoreProfileTab,
    hasTabs,
  );

  // Kind 0 — resolved from the author cache (seeded by the feed query above).
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  // Flagged by isBlockedProfile: render nothing of this profile (see BlockedProfileNotice).
  const profileBlocked = !!author.data?.blocked;
  const avatarShape = getAvatarShape(metadata);
  const isEmojiShape = !!avatarShape && isEmoji(avatarShape);
  const profileStatus = useUserStatus(pubkey);

  // Refetch the author's profile whenever we navigate to this profile page.
  useEffect(() => {
    if (pubkey) {
      queryClient.refetchQueries({ queryKey: ['author', pubkey] });
    }
  }, [pubkey, queryClient]);
  // The header fades in over its placeholder, when there was one to replace.
  const [sawProfileSkeleton, setSawProfileSkeleton] = useState(false);
  if (author.isLoading && !sawProfileSkeleton) setSawProfileSkeleton(true);
  const metadataEvent = author.data?.event;
  const bannerImeta = author.data?.imeta?.banner;
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });

  // NIP-24 birthday — parse from the raw kind 0 content and celebrate all day
  // when the profile's month/day match today (year is optional and unused).
  const birthday = useMemo(
    () => parseBirthdayFromContent(metadataEvent?.content),
    [metadataEvent?.content],
  );
  const isBirthday = isBirthdayToday(birthday);
  // npub for the prefilled birthday-wish mention. tryNpubEncode because the
  // pubkey may come from an untrusted NIP-05 .well-known lookup.
  const birthdayNpub = isBirthday ? tryNpubEncode(pubkey) : undefined;

  // Loop the birthday jingle while viewing the profile; stops on navigation
  // away (unmount), profile change, or mute.
  useEffect(() => {
    if (!isBirthday || jingleMuted) return;
    startBirthdayJingle();
    return () => stopBirthdayJingle();
  }, [isBirthday, jingleMuted, pubkey]);

  // Script display font for the birthday heading — lazy-loaded only on
  // someone's birthday.
  useEffect(() => {
    if (isBirthday) loadBundledFont('Pacifico');
  }, [isBirthday]);

  // Kind 3 + 10001 — fetched separately so the large contact list
  // doesn't block the profile header or feed from rendering.
  const { data: supplementary } = useProfileSupplementary(pubkey);

  // Parse profile fields from the raw kind 0 event content (website and lightning are shown in the header instead)
  const fields = useMemo(() => {
    return metadataEvent?.content ? parseProfileFields(metadataEvent.content) : [];
  }, [metadataEvent?.content]);

  useSeoMeta({
    title: `${displayName} | ${config.appName}`,
    description: metadata?.about || intl.formatMessage({ id: 'profile.metaDescription', defaultMessage: 'Nostr profile' }),
  });

  // Profile media — dedicated search query via relay.ditto.pub (video:true image:true)
  const {
    data: mediaData,
    isPending: mediaPending,
    fetchNextPage: fetchNextMediaPage,
    hasNextPage: hasNextMediaPage,
    isFetchingNextPage: isFetchingNextMediaPage,
  } = useProfileMedia(pubkey, hasTabs && activeTab === 'media');

  // Infinite-scroll likes
  const {
    data: likesData,
    isPending: likesPending,
    fetchNextPage: fetchNextLikesPage,
    hasNextPage: hasNextLikesPage,
    isFetchingNextPage: isFetchingNextLikesPage,
  } = useProfileLikesInfinite(pubkey, hasTabs && activeTab === 'likes');

  // Wall comments (NIP-22 kind 1111 on user's kind 0, filtered by their follow list)
  const wallFollowList = useMemo(() => supplementary?.following, [supplementary?.following]);
  const {
    data: wallData,
    isPending: wallPending,
    fetchNextPage: fetchNextWallPage,
    hasNextPage: hasNextWallPage,
    isFetchingNextPage: isFetchingNextWallPage,
  } = useWallComments(pubkey, hasTabs && activeTab === 'wall' ? wallFollowList : undefined);

  // Synthetic kind 0 event for the ComposeBox replyTo (NIP-22 comments on the profile)
  const wallReplyTarget = useMemo((): NostrEvent | undefined => {
    if (!pubkey) return undefined;
    // Use the real kind 0 event if available, otherwise build a minimal synthetic one
    if (metadataEvent) return metadataEvent;
    return {
      id: '',
      kind: 0,
      pubkey,
      content: '',
      created_at: 0,
      sig: '',
      tags: [],
    };
  }, [pubkey, metadataEvent]);

  // Wall compose modal state (for FAB on wall tab)
  const [wallComposeOpen, setWallComposeOpen] = useState(false);
  // Bumped after a successful post from the wall compose modal so the inline
  // ComposeBox remounts with a cleared draft instead of showing stale text.
  const [wallComposeKey, setWallComposeKey] = useState(0);

  // Follow list (cached, for display checks only)
  const { data: followData } = useFollowList();

  // Safe follow/unfollow actions (fetches fresh data from multiple relays before mutating)
  const { follow, unfollow, isPending: followPending } = useFollowActions();

  // Profile's following list (derived from supplementary query)
  const profileFollowing = useMemo(() => {
    const pubkeys = supplementary?.following ?? [];
    return { pubkeys, count: pubkeys.length };
  }, [supplementary?.following]);

  // Profile's love list (kind 15683, derived from supplementary query)
  const lovedCount = supplementary?.loved.length ?? 0;

  // Profile's Top 8 (kind 18678, see NIP.md) — also from the supplementary
  // query, so showing it costs no extra round-trip. Memoized on the array
  // identity so the grid doesn't re-render on unrelated profile updates.
  const profileTop8 = useMemo(() => supplementary?.top8 ?? [], [supplementary?.top8]);

  // NIP-85 user stats (followers count)
  const { data: userStats } = useNip85UserStats(pubkey);
  const followersCount = userStats?.followers ?? 0;

  const isOwnProfile = user?.pubkey === pubkey;

  // Whether this profile's Love List (kind 15683) includes the viewer.
  // No extra query — the love list is already part of the supplementary fetch.
  const lovesYou = !isOwnProfile && !!user && (supplementary?.loved.includes(user.pubkey) ?? false);

  // Hashtag interests (kind 10015) the viewer shares with this profile.
  // The profile's interests come from the supplementary fetch (already
  // normalized); the viewer's own list is normalized the same way here so
  // stray `#` prefixes or whitespace don't break the match.
  const { hashtags: viewerInterests } = useInterests();
  const sharedInterests = useMemo(() => {
    if (isOwnProfile || !user || viewerInterests.length === 0) return [];
    const mine = new Set(viewerInterests.map((tag) => normalizeTagValue(tag)).filter(Boolean));
    return (supplementary?.interests ?? []).filter((tag) => mine.has(tag)).sort();
  }, [isOwnProfile, user, viewerInterests, supplementary?.interests]);

  // Does the profile owner follow the current user?
  // Wall posts are only visible to people the profile owner follows,
  // so we hide the compose box if the profile owner doesn't follow us.
  const profileFollowsMe = useMemo(() => {
    if (!user?.pubkey || !wallFollowList) return false;
    if (isOwnProfile) return true;
    return wallFollowList.includes(user.pubkey);
  }, [user?.pubkey, wallFollowList, isOwnProfile]);
  const { togglePin } = usePinnedNotes(isOwnProfile ? pubkey : undefined);

  // Profile theme: always query (so we can show the indicator), but only apply when enabled
  const { feedSettings } = useFeedSettings();
  const showCustomProfileThemes = feedSettings.showCustomProfileThemes !== false;
  const profileThemeQuery = useActiveProfileTheme(pubkey);
  const profileTheme = profileThemeQuery.data;
  const profileHasTheme = !!profileTheme?.colors;
  const applyProfileTheme = !profileBlocked && (showCustomProfileThemes || isOwnProfile);
  const profileThemeColors = applyProfileTheme ? profileTheme?.colors : undefined;

  // First-time custom theme info modal
  const [hasSeenThemeInfo, setHasSeenThemeInfo] = useLocalStorage(getStorageKey(config.appId, 'seen-profile-theme-info'), false);
  const [themeInfoOpen, setThemeInfoOpen] = useState(false);
  const { updateFeedSettings } = useFeedSettings();
  const { updateSettings: encryptedUpdateSettings } = useEncryptedSettings();

  // Own-profile share theme prompt
  const { setActiveTheme, clearActiveTheme, isPending: isPublishingTheme } = usePublishTheme();
  const [shareThemeOpen, setShareThemeOpen] = useState(false);
  const [removeThemeOpen, setRemoveThemeOpen] = useState(false);
  const [editProfileThemeOpen, setEditProfileThemeOpen] = useState(false);
  const [editThemePortalContainer, setEditThemePortalContainer] = useState<HTMLElement | undefined>(undefined);
  const editThemeContentRef = useCallback((node: HTMLElement | null) => {
    setEditThemePortalContainer(node ?? undefined);
  }, []);
  const [localProfileColors, setLocalProfileColors] = useState<CoreThemeColors>({
    background: '228 20% 10%',
    text: '210 40% 98%',
    primary: '258 70% 60%',
  });
  const [localProfileFont, setLocalProfileFont] = useState<ThemeFont | undefined>();
  const [localProfileTitleFont, setLocalProfileTitleFont] = useState<ThemeFont | undefined>();
  const [localProfileBg, setLocalProfileBg] = useState<ThemeBackground | undefined>();

  // Initialize local state from profile theme when dialog opens
  useEffect(() => {
    if (editProfileThemeOpen && profileTheme) {
      setLocalProfileColors(profileTheme.colors);
      setLocalProfileFont(profileTheme.font);
      setLocalProfileTitleFont(profileTheme.titleFont);
      setLocalProfileBg(profileTheme.background);
    }
  }, [editProfileThemeOpen, profileTheme]);
  const [dismissedThemeSnapshot, setDismissedThemeSnapshot] = useLocalStorage<string | null>(getStorageKey(config.appId, 'dismissed-share-theme-snapshot'), null);

  // Temporarily apply the visited user's theme globally while on their profile
  const { theme: ownTheme, customTheme: ownCustomTheme, themes: configuredThemes } = useTheme();

  // Keep a ref to the latest own theme values so the cleanup function reads
  // the *current* values (e.g. after "Copy Theme" was used) instead of stale closure values.
  const ownThemeRef = useRef({ ownTheme, ownCustomTheme, configuredThemes });
  ownThemeRef.current = { ownTheme, ownCustomTheme, configuredThemes };
  const profileThemeFont = applyProfileTheme ? profileTheme?.font : undefined;
  const profileThemeTitleFont = applyProfileTheme ? profileTheme?.titleFont : undefined;
  const profileThemeBackground = applyProfileTheme ? profileTheme?.background : undefined;

  // Whether we need to override the custom theme on this profile.
  // When the profile has no published theme and the user has a custom app theme,
  // fall back to the system-resolved builtin theme (light/dark based on OS preference)
  // so the profile doesn't appear with the user's custom colors.
  // Only apply this fallback once the query has settled (not while loading),
  // to avoid a jarring flash — especially on your own profile where the
  // current custom theme is already correct. With profile themes turned off
  // the visitor keeps their own theme everywhere, so there is nothing to fall back from.
  const profileThemeSettled = profileThemeQuery.isFetched;
  const needsSystemFallback = applyProfileTheme && profileThemeSettled && !profileThemeColors && ownTheme === 'custom';

  // Detect whether the app custom theme differs from the published profile theme.
  // Colors are compared via hex to avoid HSL precision issues from the hex round-trip.
  // Fonts are compared by family name only, since the URL is resolved to a CDN URL at
  // publish time and won't match the local config which omits it for bundled fonts.
  const colorsToHex = (c: CoreThemeColors) =>
    `${hslStringToHex(c.primary)}${hslStringToHex(c.text)}${hslStringToHex(c.background)}`;
  const fontFamily = (f?: { family: string }) => f?.family ?? '';
  const ownCustomThemeSnapshot = ownCustomTheme
    ? colorsToHex(ownCustomTheme.colors) + fontFamily(ownCustomTheme.font) + fontFamily(ownCustomTheme.titleFont) + JSON.stringify(ownCustomTheme.background ?? '')
    : null;
  const profileThemeDiffers = profileHasTheme && ownCustomThemeSnapshot && profileTheme && ownCustomTheme
    ? (colorsToHex(profileTheme.colors) !== colorsToHex(ownCustomTheme.colors)
      || fontFamily(profileTheme.font) !== fontFamily(ownCustomTheme.font)
      || fontFamily(profileTheme.titleFont) !== fontFamily(ownCustomTheme.titleFont)
      || JSON.stringify(profileTheme.background ?? '') !== JSON.stringify(ownCustomTheme.background ?? ''))
    : false;

  // Show share-theme prompt on own profile when:
  // 1. User has a custom theme but no published profile theme, OR
  // 2. User's custom theme differs from their published profile theme
  // Suppressed if the user dismissed the prompt for this exact custom theme snapshot.
  const isDismissed = dismissedThemeSnapshot !== null && dismissedThemeSnapshot === ownCustomThemeSnapshot;
  const showShareThemePrompt = isOwnProfile && ownTheme === 'custom' && ownCustomTheme && (!profileHasTheme || profileThemeDiffers) && !isDismissed;

  // Show remove-theme button on own profile when the profile theme is in sync
  // (custom theme matches published theme, or user is on a non-custom theme with a published theme)
  const showRemoveThemeButton = isOwnProfile && profileHasTheme && !showShareThemePrompt;

  // Determine the effective colors/font/background to apply on this profile:
  // - If the profile has a theme, use it.
  // - Otherwise, if the visitor has a custom theme, fall back to system builtin.
  const effectiveProfileColors = profileThemeColors
    ?? (needsSystemFallback ? resolveThemeConfig(resolveTheme('system') as 'light' | 'dark', configuredThemes).colors : undefined);
  // When a profile has theme colors but no `f` tag, explicitly default to Inter
  // so the visitor's custom font doesn't leak through.
  const effectiveProfileFont = useMemo(
    () => profileThemeColors ? (profileThemeFont ?? { family: 'Inter' }) : undefined,
    [profileThemeColors, profileThemeFont],
  );
  // Title font falls back to the body font when not explicitly set,
  // so the display name inherits the theme's body font rather than the default.
  const effectiveProfileTitleFont = useMemo(
    () => profileThemeColors ? (profileThemeTitleFont ?? effectiveProfileFont) : undefined,
    [profileThemeColors, profileThemeTitleFont, effectiveProfileFont],
  );
  const effectiveProfileBackground = profileThemeColors ? profileThemeBackground : undefined;
  // The copy of this page under the next one (see BackSwipe) paints in the
  // theme captured when it was left, not over the page on screen.
  const inUnderlay = useContext(PageUnderlayContext);
  usePageThemeOverride(!!effectiveProfileColors && !inUnderlay);

  useLayoutEffect(() => {
    if (!effectiveProfileColors || inUnderlay) return;

    // Inject the profile theme's CSS vars onto :root
    const css = buildThemeCssFromCore(effectiveProfileColors);
    let el = document.getElementById('theme-vars') as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = 'theme-vars';
      document.head.appendChild(el);
    }
    const _previousCss = el.textContent;
    el.textContent = css;

    // Apply profile font (if any)
    loadAndApplyFont(effectiveProfileFont);

    // Apply profile title font (if any)
    loadAndApplyTitleFont(effectiveProfileTitleFont);

    // Apply profile background image (if any)
    const bgStyleId = 'theme-background';
    const previousBgEl = document.getElementById(bgStyleId) as HTMLStyleElement | null;

    if (effectiveProfileBackground?.url) {
      let bgEl = previousBgEl;
      if (!bgEl) {
        bgEl = document.createElement('style');
        bgEl.id = bgStyleId;
        document.head.appendChild(bgEl);
      }
      bgEl.textContent = buildBackgroundCss(effectiveProfileBackground.url, effectiveProfileBackground.mode, effectiveProfileBackground.surfaceOpacity);
    } else {
      // No profile background — remove any existing background style
      previousBgEl?.remove();
    }

    // Restore the user's own theme on cleanup.
    // Read from ownThemeRef so we get the *latest* values (e.g. after "Copy Theme").
    return () => {
      const { ownTheme: curTheme, ownCustomTheme: curCustom, configuredThemes: curConfigured } = ownThemeRef.current;

      const styleEl = document.getElementById('theme-vars') as HTMLStyleElement | null;
      if (styleEl) {
        // Always rebuild from the current theme setting so we never restore stale CSS
        const resolved = resolveTheme(curTheme);
        const colors = resolved === 'custom'
          ? (curCustom?.colors ?? resolveThemeConfig('dark', curConfigured).colors)
          : resolveThemeConfig(resolved, curConfigured).colors;
        styleEl.textContent = buildThemeCss(coreToTokens(colors));
      }
      // Resolve the user's own active ThemeConfig (custom or configured light/dark)
      const ownResolved = resolveTheme(curTheme);
      const ownActiveConfig = ownResolved === 'custom'
        ? curCustom
        : resolveThemeConfig(ownResolved, curConfigured);

      // Restore own font or clear override
      loadAndApplyFont(ownActiveConfig?.font);

      // Restore own title font or clear override
      loadAndApplyTitleFont(ownActiveConfig?.titleFont);

      // Restore own background or remove override
      const bgEl = document.getElementById(bgStyleId) as HTMLStyleElement | null;
      const ownBgUrl = ownActiveConfig?.background?.url;

      if (ownBgUrl) {
        // Always rebuild background CSS from the current own theme (via ref)
        // so we never restore stale CSS captured before e.g. "Copy Theme".
        const targetEl = bgEl ?? (() => {
          const newBgEl = document.createElement('style');
          newBgEl.id = bgStyleId;
          document.head.appendChild(newBgEl);
          return newBgEl;
        })();
        targetEl.textContent = buildBackgroundCss(ownBgUrl, ownActiveConfig?.background?.mode, ownActiveConfig?.background?.surfaceOpacity);
      } else {
        // Own theme has no background — remove the style element
        bgEl?.remove();
      }
    };
  }, [effectiveProfileColors, effectiveProfileFont, effectiveProfileTitleFont, effectiveProfileBackground, inUnderlay]);

  const pinnedIds = useMemo(() => supplementary?.pinnedIds ?? [], [supplementary?.pinnedIds]);

  const { data: pinnedEvents = [], isLoading: pinnedEventsLoading } = useQuery({
    queryKey: ['profile-pinned-events', pubkey, pinnedIds],
    queryFn: async ({ signal }) => {
      const events = await nostr.query(
        [{ ids: pinnedIds, limit: pinnedIds.length }],
        { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) },
      );
      return events.sort((a, b) => pinnedIds.indexOf(a.id) - pinnedIds.indexOf(b.id));
    },
    enabled: pinnedIds.length > 0,
    staleTime: 5 * 60 * 1000,
  });
  const isFollowing = useMemo(() => {
    if (!pubkey || !followData?.pubkeys) return false;
    return followData.pubkeys.includes(pubkey);
  }, [pubkey, followData]);

  const handleToggleFollow = async () => {
    if (!user || !pubkey) return;
    try {
      if (isFollowing) {
        await unfollow(pubkey);
      } else {
        await follow(pubkey);
      }
      impactMedium();
      toast({
        title: isFollowing
          ? intl.formatMessage({ id: 'profile.unfollowed', defaultMessage: 'Unfollowed @{name}' }, { name: displayName })
          : intl.formatMessage({ id: 'profile.followed', defaultMessage: 'Followed @{name}' }, { name: displayName }),
      });
    } catch (err) {
      console.error('Follow toggle failed:', err);
      toast({ title: intl.formatMessage({ id: 'profile.followFailed', defaultMessage: 'Failed to update follow list' }), variant: 'destructive' });
    }
  };

  // Flatten feed pages, deduplicate, and filter muted content.
  // Tab filtering is applied downstream in `currentItems` so the base
  // list stays stable across tab switches and doesn't momentarily empty.
  const feedItems = useMemo(() => {
    if (!feedData?.pages) return [];
    const seen = new Set<string>();
    const items: FeedItem[] = [];
    for (const page of feedData.pages) {
      for (const item of page.items) {
        const key = item.repostedBy ? `repost-${item.repostedBy}-${item.event.id}` : item.event.id;
        if (!seen.has(key)) {
          seen.add(key);
          if (isMutedEvent(item.event)) continue;
          items.push(item);
        }
      }
    }
    return items;
  }, [feedData?.pages, isMutedEvent]);

  // Flatten media pages for the sidebar and media tab
  const mediaEvents = useMemo(() => {
    if (!mediaData?.pages) return [];
    const seen = new Set<string>();
    const events: NostrEvent[] = [];
    for (const page of mediaData.pages) {
      for (const event of page.events) {
        if (!seen.has(event.id)) {
          seen.add(event.id);
          events.push(event);
        }
      }
    }
    return events;
  }, [mediaData?.pages]);

  // Profile badges for bio section
  const { refs: listedBadgeRefs } = useProfileBadges(pubkey);
  const { refs: badgeRefs } = useVerifiedBadgeRefs(pubkey, listedBadgeRefs);
  const firstBadgeRefs = useMemo(() => badgeRefs.slice(0, 5), [badgeRefs]);
  const { badgeMap, isLoading: badgeDefsLoading } = useBadgeDefinitions(firstBadgeRefs);

  // Flatten likes pages and deduplicate
  const likedItems = useMemo(() => {
    if (!likesData?.pages) return [];
    const seen = new Set<string>();
    const items: NostrEvent[] = [];
    for (const page of likesData.pages) {
      for (const event of page.events) {
        if (!seen.has(event.id)) {
          seen.add(event.id);
          items.push(event);
        }
      }
    }
    return items;
  }, [likesData?.pages]);

  // Flatten wall pages and deduplicate
  const wallComments = useMemo(() => {
    if (!wallData?.pages) return [];
    const seen = new Set<string>();
    const items: NostrEvent[] = [];
    for (const page of wallData.pages) {
      for (const comment of page.comments) {
        if (!seen.has(comment.id)) {
          seen.add(comment.id);
          if (isMutedEvent(comment)) continue;
          items.push(comment);
        }
      }
    }
    return items;
  }, [wallData?.pages, isMutedEvent]);

  // Pair each wall comment with its first direct sub-reply (same pattern as PostDetailPage replies).
  // useWallComments queries #A (uppercase root tag) which returns all depth levels per NIP-22,
  // so separate top-level from sub-replies using the lowercase `a` tag, then build the lookup
  // from the already-fetched, follow-filtered wallComments — no extra query needed.
  const orderedWallReplies = useMemo(() => {
    const rootATag = pubkey ? `0:${pubkey}:` : '';
    const topLevel: NostrEvent[] = [];
    // Map from parent comment id → direct child comments
    const childrenByParent = new Map<string, NostrEvent[]>();

    for (const comment of wallComments) {
      const isTopLevel = comment.tags.some(([name, val]) => name === 'a' && val === rootATag);
      if (isTopLevel) {
        topLevel.push(comment);
      } else {
        const parentId = comment.tags.find(([name]) => name === 'e')?.[1];
        if (parentId) {
          const siblings = childrenByParent.get(parentId) ?? [];
          siblings.push(comment);
          childrenByParent.set(parentId, siblings);
        }
      }
    }

    return topLevel.map((comment) => ({
      reply: comment,
      firstSubReply: childrenByParent.get(comment.id)?.[0],
    }));
  }, [wallComments, pubkey]);

  // Infinite scroll sentinel
  const { ref: scrollRef, inView } = useInView({
    threshold: 0,
  });

  useEffect(() => {
    if (!inView) return;
    if (activeTab === 'likes') {
      if (hasNextLikesPage && !isFetchingNextLikesPage) {
        fetchNextLikesPage();
      }
    } else if (activeTab === 'media') {
      if (hasNextMediaPage && !isFetchingNextMediaPage) {
        fetchNextMediaPage();
      }
    } else if (activeTab === 'wall') {
      if (hasNextWallPage && !isFetchingNextWallPage) {
        fetchNextWallPage();
      }
    } else {
      if (hasNextFeedPage && !isFetchingNextFeedPage) {
        fetchNextFeedPage();
      }
    }
  }, [inView, activeTab, hasNextFeedPage, isFetchingNextFeedPage, fetchNextFeedPage, hasNextLikesPage, isFetchingNextLikesPage, fetchNextLikesPage, hasNextMediaPage, isFetchingNextMediaPage, fetchNextMediaPage, hasNextWallPage, isFetchingNextWallPage, fetchNextWallPage]);

  const authorEvent = metadataEvent;

  // For likes, convert NostrEvents to FeedItems
  const likedFeedItems: FeedItem[] = useMemo(() => 
    likedItems.map(event => ({ event, sortTimestamp: event.created_at })),
    [likedItems]
  );

  // For media, convert media events to FeedItems
  const mediaFeedItems: FeedItem[] = useMemo(() =>
    mediaEvents.map(event => ({ event, sortTimestamp: event.created_at })),
    [mediaEvents]
  );

  const isCoreProfileTab = activeTab === 'posts' || activeTab === 'replies' || activeTab === 'media' || activeTab === 'likes' || activeTab === 'wall' || activeTab === 'badges';
  const currentItems = activeTab === 'wall' ? [] : activeTab === 'likes' ? likedFeedItems : activeTab === 'media' ? mediaFeedItems : filterByTab(feedItems, isCoreProfileTab ? (activeTab as CoreProfileTab) : 'posts');
  const currentLoading = activeTab === 'wall' ? wallPending : activeTab === 'likes' ? likesPending : activeTab === 'media' ? mediaPending : feedPending;
  const hasMore = activeTab === 'wall' ? hasNextWallPage : activeTab === 'likes' ? hasNextLikesPage : activeTab === 'media' ? hasNextMediaPage : hasNextFeedPage;
  const isFetchingMore = activeTab === 'wall' ? isFetchingNextWallPage : activeTab === 'likes' ? isFetchingNextLikesPage : activeTab === 'media' ? isFetchingNextMediaPage : isFetchingNextFeedPage;

  // Auto-fetch next page when client-side filtering (e.g. removing replies
  // from the "posts" tab) leaves fewer visible items than the page size.
  // This prevents the user from seeing a near-empty page with a large gap.
  const MIN_VISIBLE_ITEMS = 5;
  useEffect(() => {
    if (currentLoading || isFetchingMore) return;
    if (activeTab === 'wall' || activeTab === 'likes' || activeTab === 'media') return;
    if (currentItems.length < MIN_VISIBLE_ITEMS && hasNextFeedPage && !isFetchingNextFeedPage) {
      fetchNextFeedPage();
    }
  }, [currentItems.length, currentLoading, isFetchingMore, activeTab, hasNextFeedPage, isFetchingNextFeedPage, fetchNextFeedPage]);

  const handleRefresh = useCallback(async () => {
    if (!pubkey) return;
    await queryClient.invalidateQueries({
      predicate: (query) => {
        const key = query.queryKey;
        if (!Array.isArray(key)) return false;
        const tag = key[0] as string;
        return (
          (tag === 'author' && key[1] === pubkey) ||
          (tag === 'profile-supplementary' && key[1] === pubkey) ||
          (tag === 'profile-feed' && key[1] === pubkey) ||
          (tag === 'profile-media' && key[1] === pubkey) ||
          (tag === 'profile-likes-infinite' && key[1] === pubkey) ||
          (tag === 'profile-pinned-events' && key[1] === pubkey) ||
          (tag === 'wall-comments' && key[1] === pubkey)
        );
      },
    });
  }, [queryClient, pubkey]);

  // A pull to refresh lands on the feed: once the refresh is in (and the
  // banner has sprung back), the page glides down to the tabs. Unless the
  // user has scrolled off in the meantime.
  const tabsAnchorRef = useRef<HTMLDivElement>(null);
  const handlePullRefresh = useCallback(async () => {
    await Promise.all([
      handleRefresh(),
      new Promise((resolve) => setTimeout(resolve, PULL_SPRING_BACK_MS)),
    ]);
    const anchor = tabsAnchorRef.current;
    if (!anchor || window.scrollY > 0) return;
    // Scrolling down slides the top bar away, so the tabs stick just under the
    // device's safe area (the top bar's top padding), not under the bar.
    const topBar = document.querySelector('.push-transition-top-bar');
    const safeAreaTop = topBar ? parseFloat(getComputedStyle(topBar).paddingTop) || 0 : 0;
    const top = window.scrollY + anchor.getBoundingClientRect().top - safeAreaTop;
    const reduceMotion = prefersReducedMotion();
    window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [handleRefresh]);

  const openWallCompose = useCallback(() => setWallComposeOpen(true), []);

  const handleSidebarMediaClick = useCallback((url: string) => {
    selectTab('media');
    setSidebarMediaUrl(url);
  }, [selectTab]);

  // Scroll-linked header: the banner drifts and blurs and the avatar shrinks
  // as the page scrolls. Browsers with scroll-driven animations do it in CSS
  // (`.profile-scroll-linked`); elsewhere CSS reads --profile-scroll, 0–1
  // (see index.css), written per frame without re-rendering the page.
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (inUnderlay || SCROLL_TIMELINES) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const progress = Math.min(Math.max(window.scrollY / PROFILE_SCROLL_RANGE_PX, 0), 1);
      // On the two elements that read it, not the page: a custom property
      // changed on <main> restyles everything under it, every frame.
      mainRef.current?.querySelectorAll<HTMLElement>('.profile-banner-scroll, .profile-avatar-shrink')
        .forEach((el) => el.style.setProperty('--profile-scroll', progress.toFixed(3)));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [inUnderlay]);

  // Once the name scrolls up under the top bar, the top bar shows it instead.
  const [nameEl, setNameEl] = useState<HTMLElement | null>(null);
  const [nameScrolledAway, setNameScrolledAway] = useState(false);
  useEffect(() => {
    if (!nameEl || typeof IntersectionObserver === 'undefined') return;
    // Measured, not assumed: the bar's height includes the device's safe area.
    const topBar = document.querySelector('.push-transition-top-bar');
    const clearance = Math.round(topBar?.getBoundingClientRect().bottom ?? 0);
    const observer = new IntersectionObserver(
      ([entry]) => setNameScrolledAway(!entry.isIntersecting && entry.boundingClientRect.top < clearance),
      { rootMargin: `${-clearance}px 0px 0px 0px` },
    );
    observer.observe(nameEl);
    return () => {
      observer.disconnect();
      setNameScrolledAway(false);
    };
  }, [nameEl]);

  useLayoutOptions(pubkey && !profileBlocked ? {
    rightSidebar: <ProfileRightSidebar fields={fields} pubkey={pubkey} onMediaClick={handleSidebarMediaClick} />,
    showFAB: !(activeTab === 'wall' && !profileFollowsMe),
    onFabClick: activeTab === 'wall' ? openWallCompose : undefined,
    hasSubHeader: true,
    topBarPubkey: pubkey,
    topBarTitleVisible: nameScrolledAway,
  } : {});

  if (!pubkey) {
    // If we're resolving a NIP-05, show loading state
    if (isNip05Param && nip05Loading) {
      return (
        <main className="flex-1 min-w-0">
          <div className="planet-horizon-banner profile-banner relative">
            <div className="planet-horizon bg-secondary animate-pulse" />
          </div>
          <div className="px-4 pb-4">
            <div className="flex justify-between items-start -mt-12 md:-mt-16 mb-3">
              <Skeleton className="size-24 md:size-32 rounded-full border-4 border-background" />
            </div>
            <Skeleton className="h-6 w-40 mt-2" />
            <Skeleton className="h-4 w-56 mt-2" />
          </div>
        </main>
      );
    }
    // If NIP-05 resolved to null (not found), show error
    if (isNip05Param && !nip05Loading) {
      return (
        <main className="flex-1 min-w-0">
          <div className="p-8 text-center text-muted-foreground">
            <p>
              <FormattedMessage id="profile.notFoundWithId" defaultMessage="User not found: {id}" values={{ id: npub }} />
            </p>
            <p className="text-xs mt-2">
              <FormattedMessage id="profile.nip05Unresolved" defaultMessage="Could not resolve this NIP-05 identifier." />
            </p>
          </div>
        </main>
      );
    }
    return (
      <main className="flex-1 min-w-0">
        <div className="p-8 text-center text-muted-foreground">
          <p>
            {npub ? (
              <FormattedMessage id="profile.notFoundWithId" defaultMessage="User not found: {id}" values={{ id: npub }} />
            ) : (
              <FormattedMessage id="profile.notFound" defaultMessage="User not found" />
            )}
          </p>
        </div>
      </main>
    );
  }

  if (profileBlocked) {
    return (
      <main className="flex-1 min-w-0">
        <BlockedProfileNotice />
      </main>
    );
  }

  return (
    <main ref={mainRef} className={cn('flex-1 min-w-0 relative', !inUnderlay && 'profile-scroll-linked')}>
      {/* Love List celebration — hearts rain down over the top of the profile
          when this profile is added to the Love List. Anchored to the top
          third of the page so the sprinkle covers the header. */}
      {lovedCelebrating && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[40vh] z-20 overflow-hidden">
          <CelebrationOverlay variant="hearts" />
        </div>
      )}
      {/* Birthday rain — its own persistent weather effect (not the one-shot
          post celebration): confetti and balloons fall continuously through
          the full height of the content area for as long as the profile is
          open. Density scales with the measured height inside BirthdayRain. */}
      {isBirthday && (
        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
          <BirthdayRain />
        </div>
      )}
      <PullToRefresh onRefresh={handlePullRefresh} indicator="none">
        {/* Banner — the sky above the profile's planet horizon. Pulling down
            to refresh stretches it and blurs it; it clears as the refresh lands. */}
          <div className="planet-horizon-banner profile-banner ptr-follow relative">
            <div className="planet-horizon bg-secondary">
              <div className="profile-banner-scroll absolute inset-0">
                <div className="profile-banner-pull ptr-follow absolute inset-0">
                  {author.isLoading ? (
                    <Skeleton className="w-full h-full rounded-none" />
                  ) : (
                    <>
                    {isValidBlurhash(bannerImeta?.blurhash) && (
                      <BlurhashPlaceholder hash={bannerImeta.blurhash} className="absolute inset-0" />
                    )}
                    <FallbackImage
                      src={metadata?.banner}
                      imeta={bannerImeta}
                      placeholder={null}
                      fadeIn
                      className="relative w-full h-full object-cover cursor-pointer"
                      onClick={() => setLightboxImage(metadata!.banner!)}
                      decoding="async"
                      fallback={<div className="absolute inset-0 bg-gradient-to-br from-accent/10 via-transparent to-primary/5" />}
                    />
                    </>
                  )}
                </div>
              </div>
            </div>
            <svg className="planet-horizon-rim pointer-events-none" viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
              <path d="M0 0Q50 2 100 0" fill="none" className="stroke-primary/45" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            </svg>
            {/* Pull-to-refresh spinner, over the stretched banner */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 top-mobile-bar flex items-center justify-center sidebar:hidden" aria-hidden="true">
              <div
                className="ptr-follow flex items-center justify-center size-9 rounded-full bg-background/70 backdrop-blur-sm shadow-sm"
                style={{
                  opacity: 'var(--ptr-progress)',
                  transform: 'scale(calc(0.5 + var(--ptr-progress) * 0.5)) rotate(calc(var(--ptr-progress) * 270deg))',
                }}
              >
                <Loader2 className="size-4 text-primary group-data-[ptr=refreshing]/ptr:animate-spin" />
              </div>
            </div>

            {/* Custom theme indicator — shown when profile has a theme (active or disabled) */}
            {profileHasTheme && !isOwnProfile && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className={cn(
                      'absolute top-3 right-3 z-10 size-9 rounded-full backdrop-blur-sm border flex items-center justify-center transition-colors',
                      showCustomProfileThemes
                        ? 'bg-background/60 border-border/50 hover:bg-background/80'
                        : 'bg-background/40 border-border/30 hover:bg-background/60',
                    )}
                  >
                    {/* 3-burst pulse ring */}
                    <span className={cn(
                      'absolute inset-0 rounded-full animate-ping-3',
                      showCustomProfileThemes ? 'bg-accent/30' : 'bg-primary/30',
                    )} />
                    <Palette className={cn(
                      'size-4 relative',
                      showCustomProfileThemes ? 'text-accent' : 'text-muted-foreground',
                    )} />
                    {/* Red notification dot — first time only */}
                    {!hasSeenThemeInfo && (
                      <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-red-500 border-2 border-background" />
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="bottom" className="w-48">
                  <DropdownMenuItem
                    onClick={async () => {
                      if (!hasSeenThemeInfo) {
                        setThemeInfoOpen(true);
                        setHasSeenThemeInfo(true);
                      } else {
                        const newVal = !showCustomProfileThemes;
                        updateFeedSettings({ showCustomProfileThemes: newVal });
                        if (user) {
                          const updated = { ...feedSettings, showCustomProfileThemes: newVal };
                          await encryptedUpdateSettings.mutateAsync({ feedSettings: updated });
                        }
                      }
                    }}
                    className="cursor-pointer"
                  >
                    {showCustomProfileThemes ? (
                      <EyeOff className="size-4 mr-2" />
                    ) : (
                      <Eye className="size-4 mr-2" />
                    )}
                    {showCustomProfileThemes ? (
                      <FormattedMessage id="profile.theme.hide" defaultMessage="Hide Theme" />
                    ) : (
                      <FormattedMessage id="profile.theme.show" defaultMessage="Show Theme" />
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      if (!profileTheme) return;
                      // The theme is already on screen here, so only ask for confirmation.
                      const themeConfig = themeEventToConfig(profileTheme.event);
                      if (themeConfig) startThemePreview(themeConfig, { live: false });
                    }}
                    className="cursor-pointer"
                  >
                    <Copy className="size-4 mr-2" />
                    <FormattedMessage id="profile.theme.copy" defaultMessage="Copy Theme" />
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Share theme prompt — own profile, custom theme not yet published */}
            {showShareThemePrompt && ownCustomTheme && !profileThemeDiffers && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    className="absolute top-3 right-3 z-10 size-9 rounded-full border flex items-center justify-center transition-all hover:scale-110"
                    style={{
                      backgroundColor: hslStringToHex(ownCustomTheme.colors.primary),
                      borderColor: hslStringToHex(ownCustomTheme.colors.primary),
                    }}
                    onClick={() => setShareThemeOpen(true)}
                  >
                    {/* Continuous pulse ring themed to custom primary */}
                    <span
                      className="absolute inset-0 rounded-full animate-pulse-slow"
                      style={{ backgroundColor: hslStringToHex(ownCustomTheme.colors.primary) }}
                    />
                    <Palette className="size-4 relative" style={{ color: hslStringToHex(ownCustomTheme.colors.background) }} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="left">
                  <FormattedMessage id="profile.theme.applyHint" defaultMessage="Apply your theme to your profile" />
                </TooltipContent>
              </Tooltip>
            )}

            {/* Update theme dropdown — own profile, custom theme differs from published */}
            {showShareThemePrompt && ownCustomTheme && profileThemeDiffers && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className="absolute top-3 right-3 z-10 size-9 rounded-full border flex items-center justify-center transition-all hover:scale-110"
                    style={{
                      backgroundColor: hslStringToHex(ownCustomTheme.colors.primary),
                      borderColor: hslStringToHex(ownCustomTheme.colors.primary),
                    }}
                  >
                    {/* Continuous pulse ring themed to custom primary */}
                    <span
                      className="absolute inset-0 rounded-full animate-pulse-slow"
                      style={{ backgroundColor: hslStringToHex(ownCustomTheme.colors.primary) }}
                    />
                    <Palette className="size-4 relative" style={{ color: hslStringToHex(ownCustomTheme.colors.background) }} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="bottom" className="w-52">
                  <DropdownMenuItem
                    onClick={() => setShareThemeOpen(true)}
                    className="cursor-pointer"
                  >
                    <RefreshCw className="size-4 mr-2" />
                    <FormattedMessage id="profile.theme.update" defaultMessage="Update Profile Theme" />
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setEditProfileThemeOpen(true)}
                    className="cursor-pointer"
                  >
                    <Pencil className="size-4 mr-2" />
                    <FormattedMessage id="profile.theme.edit" defaultMessage="Edit Profile Theme" />
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setRemoveThemeOpen(true)}
                    className="cursor-pointer text-destructive focus:text-destructive"
                  >
                    <Trash2 className="size-4 mr-2" />
                    <FormattedMessage id="profile.theme.delete" defaultMessage="Delete Profile Theme" />
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Remove theme dropdown — own profile, profile theme is in sync or on non-custom theme */}
            {showRemoveThemeButton && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className="absolute top-3 right-3 z-10 size-9 rounded-full backdrop-blur-sm border bg-background/60 border-border/50 hover:bg-background/80 flex items-center justify-center transition-colors"
                  >
                    <Palette className="size-4 text-accent" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="bottom" className="w-52">
                  <DropdownMenuItem
                    onClick={() => setEditProfileThemeOpen(true)}
                    className="cursor-pointer"
                  >
                    <Pencil className="size-4 mr-2" />
                    <FormattedMessage id="profile.theme.edit" defaultMessage="Edit Profile Theme" />
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setRemoveThemeOpen(true)}
                    className="cursor-pointer text-destructive focus:text-destructive"
                  >
                    <Trash2 className="size-4 mr-2" />
                    <FormattedMessage id="profile.theme.delete" defaultMessage="Delete Profile Theme" />
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Wish happy birthday — top left of the banner (someone else's birthday only),
                clear of the theme button in the top right and the status bubble and
                avatar along the bottom edge. */}
            {!isOwnProfile && birthdayNpub && (
              <Button
                variant="outline"
                className="absolute top-3 left-3 z-10 max-w-[calc(100%-4.5rem)] rounded-full font-bold backdrop-blur-sm border-amber-400/60 bg-background/70 text-amber-700 can-hover:bg-background/85 can-hover:text-amber-800 dark:text-amber-400 dark:can-hover:text-amber-300"
                onClick={() => setBirthdayComposeOpen(true)}
                disabled={!user}
                title={user ? undefined : intl.formatMessage({ id: 'profile.birthday.loginHint', defaultMessage: 'Log in to wish a happy birthday' })}
                aria-label={intl.formatMessage({ id: 'profile.birthday.wish', defaultMessage: 'Wish {name} a Happy Birthday!' }, { name: displayName })}
              >
                <Cake className="size-4 mr-2 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  <FormattedMessage id="profile.birthday.wish" defaultMessage="Wish {name} a Happy Birthday!" values={{ name: displayName }} />
                </span>
              </Button>
            )}
          </div>

          {/* Profile info */}
          <div className="@container px-4 pb-4">
          {author.isLoading ? (
            <>
              <div className="flex justify-between items-start -mt-12 md:-mt-16 mb-3">
                <Skeleton className="size-24 md:size-32 rounded-full border-4 border-background" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-6 w-40" />
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-full mt-2" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            </>
          ) : (
            <div className={cn(sawProfileSkeleton && 'motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300')}>
              <div className="flex justify-between items-start -mt-12 md:-mt-16 mb-3">
                <div className="relative">
                  {/* Shrinks towards its bottom-left corner as the page scrolls */}
                  <div className="profile-avatar-shrink relative">
                    <button
                      className="focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-full"
                      onClick={() => metadata?.picture && setLightboxImage(metadata.picture)}
                      disabled={!metadata?.picture}
                    >
                      <div style={isEmojiShape ? emojiAvatarBorderStyle : undefined}>
                        <Avatar shape={avatarShape} className={cn(isEmojiShape ? 'size-[88px] md:size-[120px]' : 'size-24 md:size-32 border-4 border-background', metadata?.picture && 'cursor-pointer')}>
                          <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} loading="eager" />
                          <AvatarFallback className="bg-primary/20 text-primary text-2xl md:text-3xl">
                            {displayName[0].toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                      </div>
                    </button>

                    {/* Birthday party hat — perched on the avatar's head,
                        tilted like it was pulled on in a hurry. */}
                    {isBirthday && (
                      <div className="pointer-events-none absolute -top-5 right-0 md:-top-7 md:right-1 z-10 rotate-[18deg]">
                        <PartyHat className="size-12 md:size-16 drop-shadow-md" />
                      </div>
                    )}
                  </div>

                  {/* NIP-38 status pill — floats beside the avatar over the banner.
                      `w-max` is load-bearing: `left` puts this past the right edge of its
                      relative parent, so the available width for shrink-to-fit clamps to 0
                      and a status that is only a custom-emoji image collapses to nothing.
                      The max width is measured against the profile info container (cqw) so
                      the pill never runs off the right edge of the column. */}
                  {feedSettings.showUserStatuses !== false && profileStatus.status && (
                    <div className="absolute top-3 md:top-4 left-[calc(100%+12px)] z-10 w-max max-w-[min(280px,calc(100cqw-6rem-12px))] md:max-w-[min(360px,calc(100cqw-8rem-12px))] animate-in fade-in slide-in-from-left-1 duration-300 [filter:drop-shadow(0_0_1px_hsl(var(--foreground)/0.3))_drop-shadow(0_4px_10px_rgb(0_0_0/0.18))]">
                      {/* Pill and tail are one borderless silhouette; the drop-shadow filter on
                          the wrapper outlines and lifts them together, so there's no seam where
                          the tail joins. */}
                      <div className="relative bg-background rounded-full px-4 py-1.5">
                        <p className="text-sm md:text-base font-medium text-foreground truncate">
                          {profileStatus.url ? (
                            <a href={profileStatus.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                              <EmojifiedText tags={profileStatus.tags}>{profileStatus.status}</EmojifiedText>
                            </a>
                          ) : (
                            <EmojifiedText tags={profileStatus.tags}>{profileStatus.status}</EmojifiedText>
                          )}
                        </p>
                        {/* Speech tail — hangs from the bottom-left edge and curves down-left
                            toward the avatar. Its base reaches up into the pill so it meets the
                            rounded corner wherever it falls. */}
                        <svg aria-hidden="true" className="absolute top-[calc(100%-6px)] left-1 w-5 h-[18px]" viewBox="0 -6 20 18">
                          <path d="M18 -6V0Q15 8.5 0 11Q6.5 6 5.5 0V-6Z" className="fill-background" />
                        </svg>
                      </div>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-14 md:mt-20">
                  {/* More menu */}
                  <Button
                    variant="outline"
                    size="icon"
                    className="rounded-full size-10"
                    onClick={() => setMoreMenuOpen(true)}
                    title={intl.formatMessage({ id: 'profile.moreOptions', defaultMessage: 'More options' })}
                  >
                    <MoreHorizontal className="size-5" />
                  </Button>
                  {/* NIP-5A root site, if they've published one */}
                  <ProfileNsiteButton pubkey={pubkey} displayName={displayName} />
                  {/* Follow QR code button (own profile only) */}
                  {isOwnProfile && (
                    <Button
                      variant="outline"
                      size="icon"
                      className="rounded-full size-10"
                      title={intl.formatMessage({ id: 'profile.shareFollowLink', defaultMessage: 'Share follow link' })}
                      onClick={() => setFollowQROpen(true)}
                    >
                      <QrCode className="size-5" />
                    </Button>
                  )}
                  {isOwnProfile ? (
                    <Link to="/settings/profile">
                      <Button variant="outline" className="rounded-full font-bold">
                        <FormattedMessage id="profile.editProfile" defaultMessage="Edit profile" />
                      </Button>
                    </Link>
                  ) : (
                    <Button
                      className={cn(
                        'relative rounded-full font-bold motion-safe:active:scale-95',
                        isFollowing && 'bg-transparent border border-border text-foreground can-hover:bg-destructive/10 can-hover:text-destructive can-hover:border-destructive/50',
                      )}
                      variant={isFollowing ? 'outline' : 'default'}
                      onClick={handleToggleFollow}
                      disabled={followPending || !user}
                    >
                      {/* The label holds the button's width while the spinner shows */}
                      <span className={cn(followPending && 'invisible')}>
                        {isFollowing ? (
                          <FormattedMessage id="profile.unfollow" defaultMessage="Unfollow" />
                        ) : (
                          <FormattedMessage id="profile.follow" defaultMessage="Follow" />
                        )}
                      </span>
                      {followPending && <Loader2 className="absolute size-4 animate-spin" aria-hidden="true" />}
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 min-w-0">
                <h2
                  ref={setNameEl}
                  className="text-xl font-bold truncate"
                  style={effectiveProfileTitleFont ? { fontFamily: 'var(--title-font-family)' } : undefined}
                >
                  {metadataEvent ? (
                    <EmojifiedText tags={metadataEvent.tags}>{displayName}</EmojifiedText>
                  ) : displayName}
                </h2>
                {lovesYou ? (
                  <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-pink-500/10 px-2 py-0.5 text-xs font-medium text-pink-600 dark:text-pink-400">
                    <Heart className="size-3 fill-current" aria-hidden="true" />
                    <FormattedMessage id="profile.lovesYou" defaultMessage="Loves you" />
                  </span>
                ) : !isOwnProfile && profileFollowsMe ? (
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    <FormattedMessage id="profile.followsYou" defaultMessage="Follows you" />
                  </span>
                ) : null}
              </div>
              {metadata?.nip05 && (
                <Nip05Badge nip05={metadata.nip05} pubkey={pubkey ?? ''} className="text-sm text-muted-foreground" />
              )}
              {/* Website and linked accounts on other platforms (NIP-39 kind 10011) */}
              <ExternalIdentityLinks
                identities={supplementary?.externalIdentities ?? []}
                website={metadata?.website
                  ? sanitizeUrl(metadata.website.startsWith('http') ? metadata.website : `https://${metadata.website}`)
                  : undefined}
                className="mt-1"
              />

               {/* Followers / Following / Loved counts */}
               <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2">
                {followersCount > 0 && (
                  <button
                    className="flex items-center gap-1 hover:opacity-80 transition-opacity"
                    onClick={() => setFollowersModalOpen(true)}
                    title={intl.formatMessage({ id: 'profile.stats.followersTitle', defaultMessage: '{count} followers' }, { count: followersCount })}
                  >
                    <span className="text-sm font-bold tabular-nums text-primary">{formatNumber(followersCount)}</span>
                    <span className="text-sm text-muted-foreground">
                      <FormattedMessage id="profile.stats.followers" defaultMessage="followers" />
                    </span>
                  </button>
                )}
                {profileFollowing && profileFollowing.count > 0 && pubkey && (
                  <Link
                    to={`/${nip19.naddrEncode({ kind: 3, pubkey, identifier: '' })}`}
                    className="flex items-center gap-1 hover:opacity-80 transition-opacity"
                    title={intl.formatMessage({ id: 'profile.stats.followingTitle', defaultMessage: '{count} following' }, { count: profileFollowing.count })}
                  >
                    <span className="text-sm font-bold tabular-nums text-primary">{formatNumber(profileFollowing.count)}</span>
                    <span className="text-sm text-muted-foreground">
                      <FormattedMessage id="profile.stats.following" defaultMessage="following" />
                    </span>
                  </Link>
                )}
                {lovedCount > 0 && pubkey && (
                  <Link
                    to={`/${nip19.naddrEncode({ kind: LOVE_LIST_KIND, pubkey, identifier: '' })}`}
                    className="flex items-center gap-1 hover:opacity-80 transition-opacity"
                    title={intl.formatMessage({ id: 'profile.stats.lovedTitle', defaultMessage: '{count} loved' }, { count: lovedCount })}
                  >
                    <span className="text-sm font-bold tabular-nums text-primary">{formatNumber(lovedCount)}</span>
                    <span className="text-sm text-muted-foreground">
                      <FormattedMessage id="profile.stats.loved" defaultMessage="loved" />
                    </span>
                  </Link>
                )}
                {/* Top 8 (kind 18678). The grid itself lives in the right
                    sidebar on desktop and inline below on mobile, so this is a
                    plain link rather than another count. */}
                {profileTop8.length > 0 && pubkey && (
                  <Link
                    to={`/${nip19.naddrEncode({ kind: TOP8_KIND, pubkey, identifier: '' })}`}
                    className="flex items-center gap-1 hover:opacity-80 transition-opacity"
                    title={intl.formatMessage({ id: 'top8.card.title', defaultMessage: 'Top 8' })}
                  >
                    <Crown className="size-3.5 text-primary" aria-hidden />
                    <span className="text-sm text-muted-foreground">
                      <FormattedMessage id="top8.card.title" defaultMessage="Top 8" />
                    </span>
                  </Link>
                )}
                {/* Posting streak (kind 13473), seeded by useProfileSupplementary */}
                {pubkey && <StreakBadge pubkey={pubkey} fetch={false} />}
              </div>
              {isOwnProfile && pubkey && <StreakAtRisk pubkey={pubkey} className="mt-2" />}

              {metadata?.about && (
                <p className="mt-3 text-sm whitespace-pre-wrap break-words overflow-hidden">
                  <BioContent tags={metadataEvent?.tags}>{metadata.about}</BioContent>
                </p>
              )}

              {/* Interests (kind 10015) shared with the viewer */}
              {sharedInterests.length > 0 && <SharedInterests tags={sharedInterests} />}

              {/* Badge preview */}
              {badgeRefs.length > 0 && (
                <div className="flex items-center gap-1.5 mt-2">
                  {firstBadgeRefs.map((ref) => {
                    if (badgeDefsLoading) {
                      return <Skeleton key={ref.aTag} className="size-8 rounded-lg" />;
                    }
                    const badge = badgeMap.get(ref.aTag);
                    if (!badge) return null;
                    return (
                      <Link
                        key={ref.aTag}
                        to={`/${nip19.naddrEncode({ kind: 30009, pubkey: ref.pubkey, identifier: ref.identifier })}`}
                      >
                        <BadgeThumbnail badge={badge} size={32} />
                      </Link>
                    );
                  })}
                  {badgeRefs.length > 5 && (
                    <span className="text-[10px] text-muted-foreground font-medium">+{badgeRefs.length - 5}</span>
                  )}
                </div>
              )}

              {/* Top 8 shown inline on mobile — mirrors the sidebar section,
                  which is hidden below `lg` along with the rest of the sidebar. */}
              {profileTop8.length > 0 && (
                <section className="mt-4 lg:hidden">
                  <h2 className="flex items-center gap-1.5 text-sm font-bold mb-2">
                    <Crown className="size-4 text-primary" aria-hidden />
                    <FormattedMessage id="top8.card.title" defaultMessage="Top 8" />
                  </h2>
                  <Top8Grid pubkeys={profileTop8} columns={4} size="sm" />
                </section>
              )}

              {/* Profile fields shown inline on mobile (sidebar is hidden below widgets) */}
              {fields.length > 0 && (
                <div className="mt-4 space-y-3 lg:hidden">
                  {fields.map((field, i) => (
                    <ProfileFieldInline key={i} field={field} />
                  ))}
                </div>
              )}


            </div>
          )}
        </div>

        {/* Birthday — a quiet typographic calendar page: centered stack of
            BIRTHDAY TODAY, a hairline rule, month over a big day number, and
            the jingle mute toggle. */}
        {isBirthday && birthday?.month !== undefined && birthday?.day !== undefined && (
          <div
            className="flex flex-col items-center px-4 pb-6 pt-2 text-center"
            title={isOwnProfile
              ? intl.formatMessage({ id: 'profile.birthday.own', defaultMessage: 'Happy birthday!' })
              : intl.formatMessage({ id: 'profile.birthday.other', defaultMessage: "It's {name}'s birthday today!" }, { name: displayName })}
          >
            <span
              className="text-2xl leading-relaxed text-amber-700 dark:text-amber-400"
              style={{ fontFamily: "'Pacifico', cursive" }}
            >
              <FormattedMessage id="profile.birthday.today" defaultMessage="Birthday today" />
            </span>
            <span className="my-3 h-px w-12 bg-border" aria-hidden="true" />
            <span className="text-xs font-medium uppercase tracking-[0.3em] text-muted-foreground">
              {intl.formatDate(new Date(2000, birthday.month - 1, 1), { month: 'long' })}
            </span>
            <span className="mt-1 text-5xl font-extrabold leading-none tabular-nums">
              {birthday.day}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="mt-3 size-8 rounded-full text-muted-foreground can-hover:text-foreground"
              onClick={() => setJingleMuted((m) => !m)}
              aria-label={jingleMuted
                ? intl.formatMessage({ id: 'profile.birthday.playMusic', defaultMessage: 'Play birthday music' })
                : intl.formatMessage({ id: 'profile.birthday.muteMusic', defaultMessage: 'Mute birthday music' })}
              title={jingleMuted
                ? intl.formatMessage({ id: 'profile.birthday.playMusic', defaultMessage: 'Play birthday music' })
                : intl.formatMessage({ id: 'profile.birthday.muteMusic', defaultMessage: 'Mute birthday music' })}
            >
              {jingleMuted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            </Button>
          </div>
        )}

        {/* Tabs */}
        <div ref={tabsAnchorRef} aria-hidden="true" />
        {/* Hidden, not left out, until the header above it has its real
            height: a profile's bio, fields and badges make it several times
            the skeleton's, and everything painted below shifted down. */}
        <SubHeaderBar pinned soft className={cn(author.isLoading && 'invisible')}>
          {/* Skeleton while kind 16769 is loading */}
          {!profileTabsQuery.isFetched && (
            <div className="flex gap-1 px-2 py-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-16 rounded" />
              ))}
            </div>
          )}
          {/* All tabs in view mode — ordered by kind 16769, fallback to defaults */}
          {!tabEditMode && profileTabsQuery.isFetched && viewTabs.map((tab) => {
            const tabId = CORE_TAB_IDS[tab.label] ?? tab.label;
            return (
              <TabButton
                key={tab.label}
                label={tabDisplayLabel(intl, tab.label)}
                active={activeTab === tabId}
                onClick={() => {
                  selectTab(tabId);
                  if (tab.label === 'Media') setSidebarMediaUrl(null);
                }}
                className="grow shrink-0 px-4"
              />
            );
          })}

          {/* Custom tabs — inline edit mode (draggable) */}
          {tabEditMode && (
            <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={handleTabDragEnd}>
              <SortableContext items={localTabs.map((t) => t.label)} strategy={horizontalListSortingStrategy}>
                  {localTabs.length === 0 ? (
                    <span className="px-4 text-sm text-muted-foreground italic">
                      <FormattedMessage id="profile.tabs.empty" defaultMessage="No custom tabs. Use + to add one" />
                    </span>
                  ) : (
                    localTabs.map((tab) => {
                      const tabId = CORE_TAB_IDS[tab.label] ?? tab.label;
                      return (
                        <SortableTabChip
                          key={tab.label}
                          tab={tab}
                          active={activeTab === tabId}
                          onSelect={() => selectTab(tabId)}
                          onRemove={() => handleRemoveLocalTab(tab.label)}
                          onEdit={!tab.isCore && tab.tab ? () => { setEditingTab(tab.tab); setTabModalOpen(true); } : undefined}
                        />
                      );
                    })
                  )}
              </SortableContext>
            </DndContext>
          )}

          {/* Visitor controls — show missing default tabs when profile has customised tab list */}
          {!isOwnProfile && !tabEditMode && profileTabsQuery.isFetched && profileTabsQuery.data !== null && (() => {
            const missingDefaults = CORE_TAB_LABELS.filter(
              (label) => !viewTabs.some((t) => t.label === label),
            );
            if (missingDefaults.length === 0) return null;
            return (
              <div className="flex items-center shrink-0 ml-auto">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      className="px-2.5 py-3.5 text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors"
                      aria-label={intl.formatMessage({ id: 'profile.tabs.more', defaultMessage: 'More tabs' })}
                    >
                      <MoreHorizontal className="size-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    {missingDefaults.map((label) => {
                      const tabId = CORE_TAB_IDS[label] ?? label;
                      return (
                        <DropdownMenuItem key={label} onClick={() => selectTab(tabId)}>
                          {tabDisplayLabel(intl, label)}
                        </DropdownMenuItem>
                      );
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            );
          })()}

          {/* Own-profile controls */}
          {isOwnProfile && (
            <div className="flex items-center shrink-0 ml-auto">
              {/* + dropdown — only visible in edit mode */}
              {tabEditMode && (
                // modal={false} is required: the "Add custom tab" item opens a Radix
                // Dialog. A modal DropdownMenu locks `document.body` with
                // `pointer-events: none`; opening the Dialog mid-close makes it capture
                // that value as the body's "previous" state and restore it on close,
                // freezing all pointer interaction (most reproducible on touch).
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <button
                      className="px-2.5 py-3.5 text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors"
                      aria-label={intl.formatMessage({ id: 'profile.tabs.add', defaultMessage: 'Add tab' })}
                    >
                      <Plus className="size-4" strokeWidth={4} />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    {CORE_TAB_LABELS.map((name) => {
                      const present = localTabs.some((t) => t.label === name);
                      return (
                        <DropdownMenuItem
                          key={name}
                          disabled={present}
                          className={present ? 'text-muted-foreground' : undefined}
                          onClick={present ? undefined : () => setLocalTabs((prev) => [...prev, { label: name, isCore: true }])}
                        >
                          {present
                            ? <Check className="size-3.5 mr-2 opacity-60" strokeWidth={4} />
                            : <Plus className="size-3.5 mr-2" strokeWidth={4} />}
                          {tabDisplayLabel(intl, name)}
                        </DropdownMenuItem>
                      );
                    })}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={handleOpenAddCustomTab}>
                      <Plus className="size-3.5 mr-2" strokeWidth={4} />
                      <FormattedMessage id="profile.tabs.addCustom" defaultMessage="Add custom tab" />
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              {/* Pencil → enters edit mode / Check → saves */}
              <button
                onClick={tabEditMode ? handleSaveTabEdit : enterTabEditMode}
                disabled={tabEditMode && isPublishingTabs}
                className="px-2.5 py-3.5 text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors disabled:opacity-50"
                aria-label={tabEditMode
                  ? intl.formatMessage({ id: 'profile.tabs.saveOrder', defaultMessage: 'Save tab order' })
                  : intl.formatMessage({ id: 'profile.tabs.editAll', defaultMessage: 'Edit tabs' })}
              >
                {isPublishingTabs
                  ? <Loader2 className="size-4 animate-spin" />
                  : tabEditMode
                    ? <Check className="size-4 text-primary" strokeWidth={4} />
                    : <Pencil className="size-3.5" />}
              </button>
            </div>
          )}
        </SubHeaderBar>

        <div style={{ height: ARC_OVERHANG_PX }} />

        {/* At least a screen tall, so switching tabs while the bar is stuck
            can keep it stuck however short the new tab's content is. */}
        <div className={cn('min-h-[100dvh]', author.isLoading && 'invisible')}>

        {/* Add/edit single tab modal */}
        {pubkey && tabModalOpen && (
          <ProfileTabEditModal
            open={tabModalOpen}
            onOpenChange={setTabModalOpen}
            tab={editingTab}
            ownerPubkey={pubkey}
            onSave={handleSaveTab}
            isPending={false}
          />
        )}

        {/* No-tabs empty state */}
        {!hasTabs && (
          <NoTabsEmptyState />
        )}

        {/* Pinned posts (only on Posts tab) */}
        {hasTabs && activeTab === 'posts' && pinnedIds.length > 0 && (
          <div>
            {pinnedEventsLoading ? (
              pinnedIds.map((id) => (
                <div key={`pinned-skeleton-${id}`} className="relative">
                  <PinnedLabel isOwn={isOwnProfile} onUnpin={() => {}} />
                  <div className="px-4 py-3 border-b border-border-subtle">
                    <div className="flex gap-3">
                      <Skeleton className="size-11 rounded-full" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-48" />
                        <Skeleton className="h-4 w-full" />
                        <Skeleton className="h-4 w-3/4" />
                      </div>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              pinnedEvents.map((event) => (
                <div key={`pinned-${event.id}`} className="relative hover:bg-secondary/30 transition-colors">
                  <PinnedLabel
                    isOwn={isOwnProfile}
                    onUnpin={() => togglePin.mutate(event.id)}
                  />
                  <NoteCard event={event} className="hover:bg-transparent" />
                </div>
              ))
            )}
          </div>
        )}

        {/* Wall tab content */}
        {hasTabs && activeTab === 'wall' && (
          <div>
            {/* Inline compose box for wall comments (only shown if the profile owner follows you) */}
            {wallReplyTarget && profileFollowsMe && (
              <ComposeBox
                key={wallComposeKey}
                compact
                replyTo={wallReplyTarget}
                placeholder={intl.formatMessage({ id: 'profile.wall.placeholder', defaultMessage: "Write on {name}'s wall" }, { name: displayName })}
              />
            )}

            {/* Wall compose modal (for FAB) */}
            {wallReplyTarget && profileFollowsMe && (
              <ReplyComposeModal
                event={wallReplyTarget}
                open={wallComposeOpen}
                onOpenChange={setWallComposeOpen}
                placeholder={intl.formatMessage({ id: 'profile.wall.placeholder', defaultMessage: "Write on {name}'s wall" }, { name: displayName })}
                onSuccess={() => setWallComposeKey((k) => k + 1)}
              />
            )}

            {!wallFollowList || wallFollowList.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground text-sm">
                <MessageSquare className="size-12 mx-auto mb-4 opacity-30" />
                <p className="text-lg font-medium mb-2">
                  <FormattedMessage id="profile.wall.empty" defaultMessage="No wall posts yet" />
                </p>
                <p>
                  <FormattedMessage
                    id="profile.wall.noFollows"
                    defaultMessage="{name} doesn't follow anyone yet, so there are no wall posts to show."
                    values={{ name: displayName }}
                  />
                </p>
              </div>
            ) : wallPending ? (
              <div className="divide-y divide-border">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="px-4 py-3">
                    <div className="flex gap-3">
                      <Skeleton className="size-10 rounded-full shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center gap-2">
                          <Skeleton className="h-4 w-20" />
                          <Skeleton className="h-3 w-28" />
                        </div>
                        <div className="space-y-1.5">
                          <Skeleton className="h-4 w-full" />
                          <Skeleton className="h-4 w-3/4" />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : orderedWallReplies.length > 0 ? (
              <div>
                <FlatThreadedReplyList replies={orderedWallReplies} />

                {/* Infinite scroll sentinel */}
                {hasNextWallPage && (
                  <div ref={scrollRef} className="flex justify-center py-6">
                    {isFetchingNextWallPage && (
                      <Loader2 className="size-5 animate-spin text-muted-foreground" />
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="py-12 text-center text-muted-foreground text-sm">
                <MessageSquare className="size-12 mx-auto mb-4 opacity-30" />
                <p className="text-lg font-medium mb-2">
                  <FormattedMessage id="profile.wall.empty" defaultMessage="No wall posts yet" />
                </p>
                {profileFollowsMe ? (
                  <p>
                    <FormattedMessage id="profile.wall.beFirst" defaultMessage="Be the first to write on {name}'s wall!" values={{ name: displayName }} />
                  </p>
                ) : user ? (
                  <p>
                    <FormattedMessage
                      id="profile.wall.mustFollow"
                      defaultMessage="{name} must follow you before you can post on their wall."
                      values={{ name: displayName }}
                    />
                  </p>
                ) : (
                  <p>
                    <FormattedMessage id="profile.wall.logIn" defaultMessage="Log in to write on {name}'s wall." values={{ name: displayName }} />
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Media tab — 3-column grid with lightbox */}
        {hasTabs && activeTab === 'media' && (
          <div>
            {mediaPending ? (
              <MediaCollageSkeleton count={15} />
            ) : mediaEvents.length > 0 ? (
              <>
                <MediaCollage
                  events={mediaEvents}
                  initialOpenUrl={sidebarMediaUrl ?? undefined}
                  onInitialOpenConsumed={() => setSidebarMediaUrl(null)}
                  hasNextPage={hasNextMediaPage}
                  isFetchingNextPage={isFetchingNextMediaPage}
                  onNearEnd={() => { if (hasNextMediaPage && !isFetchingNextMediaPage) fetchNextMediaPage(); }}
                />
                {hasNextMediaPage && (
                  <div ref={scrollRef} className="h-px" />
                )}
              </>
            ) : (
              <div className="py-12 text-center text-muted-foreground">
                <FormattedMessage id="profile.media.empty" defaultMessage="No media posts yet." />
              </div>
            )}
          </div>
        )}

        {/* Badges tab — grid of accepted NIP-58 badges */}
        {hasTabs && activeTab === 'badges' && pubkey && (
          <ProfileBadgesTab pubkey={pubkey} displayName={displayName} />
        )}

        {/* Articles tab — the profile's NIP-23 long-form posts */}
        {hasTabs && activeTab === 'articles' && pubkey && (
          <ProfileSavedFeedContent
            feed={articlesFeed}
            vars={NO_TAB_VARS}
            ownerPubkey={pubkey}
            emptyMessage={intl.formatMessage({ id: 'profile.articles.empty', defaultMessage: 'No articles yet.' })}
          />
        )}

        {/* Custom saved-feed tab content */}
        {hasTabs && !isCoreProfileTab && activeTab !== 'articles' && profileSavedTabs.find((t) => t.label === activeTab) && pubkey && (
          <ProfileSavedFeedContent
            feed={profileSavedTabs.find((t) => t.label === activeTab)!}
            vars={profileVars}
            ownerPubkey={pubkey}
          />
        )}

        {/* Tab content (posts / replies / likes) */}
        {hasTabs && isCoreProfileTab && activeTab !== 'wall' && activeTab !== 'media' && activeTab !== 'badges' && (
        <div>
          {currentLoading ? (
            <div className="space-y-0">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="px-4 py-3 border-b border-border-subtle">
                  <div className="flex gap-3">
                    <Skeleton className="size-11 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-48" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-3/4" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : currentItems.length > 0 ? (
            <div>
              {currentItems.map((item, i) => (
                <LazyFeedItem key={feedItemKey(item)} cacheKey={feedItemKey(item)} className="cv-feed-item" initialInView={i < 10}>
                  <NoteCard
                    event={item.event}
                    repostedBy={item.repostedBy}
                    repostEvent={item.repostEvent}
                    reactedBy={item.reactedBy}
                    zappedBy={item.zappedBy}
                    profileZapRecipient={item.profileZapRecipient}
                  />
                </LazyFeedItem>
              ))}

              {/* Infinite scroll sentinel */}
              {hasMore && (
                <div ref={scrollRef} className="flex justify-center py-6">
                  {isFetchingMore && (
                    <Loader2 className="size-5 animate-spin text-muted-foreground" />
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-muted-foreground">
              {activeTab === 'posts' && <FormattedMessage id="profile.posts.empty" defaultMessage="No posts yet." />}
              {activeTab === 'replies' && <FormattedMessage id="profile.replies.empty" defaultMessage="No posts or replies yet." />}
              {activeTab === 'likes' && <FormattedMessage id="profile.likes.empty" defaultMessage="No likes yet." />}
            </div>
          )}
        </div>
        )}

        {/* Profile More Menu */}
        {pubkey && (
          <ProfileMoreMenu
            pubkey={pubkey}
            displayName={displayName}
            open={moreMenuOpen}
            onOpenChange={setMoreMenuOpen}
            isOwnProfile={isOwnProfile}
            authorEvent={authorEvent}
            isFollowing={isFollowing}
            onLoved={handleLoved}
          />
        )}

        {/* Follow QR dialog (own profile action bar button) */}
        {isOwnProfile && (
          <FollowQRDialog open={followQROpen} onOpenChange={setFollowQROpen} />
        )}

        {/* Birthday wish composer — prefilled mention (someone else's birthday only) */}
        {!isOwnProfile && birthdayNpub && (
          <ReplyComposeModal
            open={birthdayComposeOpen}
            onOpenChange={setBirthdayComposeOpen}
            initialContent={intl.formatMessage(
              { id: 'profile.birthday.initialContent', defaultMessage: 'Happy birthday, {mention}! 🎂🎉' },
              { mention: `nostr:${birthdayNpub}` },
            )}
            title={intl.formatMessage({ id: 'profile.birthday.composeTitle', defaultMessage: 'Wish a happy birthday' })}
            placeholder={intl.formatMessage({ id: 'profile.birthday.composePlaceholder', defaultMessage: 'Wish {name} a happy birthday...' }, { name: displayName })}
          />
        )}

        {/* Followers List Modal */}
        {pubkey && followersCount > 0 && (
          <FollowersListModal
            pubkey={pubkey}
            open={followersModalOpen}
            onOpenChange={setFollowersModalOpen}
            displayName={displayName}
          />
        )}

        {/* Image lightbox for avatar/banner */}
        {lightboxImage && (
          <ProfileImageLightbox
            imageUrl={lightboxImage}
            imeta={lightboxImage === metadata?.picture ? author.data?.imeta?.picture : author.data?.imeta?.banner}
            onClose={() => setLightboxImage(null)}
          />
        )}

        {/* First-time custom theme info modal */}
        <Dialog open={themeInfoOpen} onOpenChange={setThemeInfoOpen}>
          <DialogContent className="sm:max-w-md rounded-2xl">
            <DialogHeader>
              <DialogTitle className="text-lg">
                <FormattedMessage id="profile.themeInfo.title" defaultMessage="Custom Profile Theme" />
              </DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground leading-relaxed">
                <FormattedMessage
                  id="profile.themeInfo.description"
                  defaultMessage="You're viewing <b>{name}</b>'s profile with their own custom theme applied. The colors you see are part of their personal style."
                  values={{
                    name: displayName,
                    b: (chunks) => <span className="font-semibold text-foreground">{chunks}</span>,
                  }}
                />
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 pt-2">
              <div className="flex items-center justify-between rounded-lg border border-border-subtle p-3">
                <div className="space-y-0.5 flex-1">
                  <span className="text-sm font-medium">
                    <FormattedMessage id="settings.content.showCustomThemes" defaultMessage="Show custom profile themes" />
                  </span>
                  <p className="text-xs text-muted-foreground">
                    <FormattedMessage id="profile.themeInfo.toggleDescription" defaultMessage="See other users' themes when visiting their profiles" />
                  </p>
                </div>
                <Switch
                  checked={showCustomProfileThemes}
                  onCheckedChange={async (val) => {
                    updateFeedSettings({ showCustomProfileThemes: val });
                    if (user) {
                      const updatedFeedSettings = { ...feedSettings, showCustomProfileThemes: val };
                      await encryptedUpdateSettings.mutateAsync({ feedSettings: updatedFeedSettings });
                    }
                  }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                <FormattedMessage
                  id="profile.themeInfo.changeLater"
                  defaultMessage="You can change this anytime in <link>Personalize settings</link>."
                  values={{
                    link: (chunks) => (
                      <Link to="/settings/personalize" className="text-primary hover:underline" onClick={() => setThemeInfoOpen(false)}>
                        {chunks}
                      </Link>
                    ),
                  }}
                />
              </p>
            </div>
          </DialogContent>
        </Dialog>

        {/* Share theme to profile prompt — own profile, styled with the user's custom theme */}
        <Dialog open={shareThemeOpen} onOpenChange={setShareThemeOpen}>
          <DialogContent
            className="sm:max-w-md rounded-2xl bg-background text-foreground border-border"
            style={ownCustomTheme ? Object.fromEntries(
              Object.entries(coreToTokens(ownCustomTheme.colors)).map(([k, v]) => [toThemeVar(k), v]),
            ) : undefined}
          >
            <DialogHeader>
              <DialogTitle className="text-lg">
                {profileThemeDiffers ? (
                  <FormattedMessage id="profile.shareTheme.updateTitle" defaultMessage="Update Your Profile Theme" />
                ) : (
                  <FormattedMessage id="profile.shareTheme.title" defaultMessage="Share Your Theme" />
                )}
              </DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground leading-relaxed">
                {profileThemeDiffers ? (
                  <FormattedMessage
                    id="profile.shareTheme.updateDescription"
                    defaultMessage="Your app theme has changed since you last published it. Would you like to update your profile theme to match?"
                  />
                ) : (
                  <FormattedMessage
                    id="profile.shareTheme.description"
                    defaultMessage="You have a custom theme, but it's not visible on your profile yet. Would you like to apply it so others can see it when they visit?"
                  />
                )}
              </DialogDescription>
            </DialogHeader>

            {/* Theme preview swatches */}
            {ownCustomTheme && (
              <div className="flex items-center justify-center gap-3 py-2">
                {(['primary', 'text', 'background'] as const).map((key) => (
                  <div key={key} className="flex flex-col items-center gap-1.5">
                    <div
                      className="size-10 rounded-full border border-border/50 shadow-sm"
                      style={{ backgroundColor: `hsl(${ownCustomTheme.colors[key]})` }}
                    />
                    <span className="text-[10px] text-muted-foreground">
                      <FormattedMessage {...THEME_COLOR_MESSAGES[key]} />
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-2 pt-2">
              <Button
                onClick={async () => {
                  if (!ownCustomTheme) return;
                  try {
                    await setActiveTheme({ themeConfig: ownCustomTheme });
                    setShareThemeOpen(false);
                  } catch {
                    // Error is handled by the publish hook
                  }
                }}
                disabled={isPublishingTheme}
              >
                {isPublishingTheme ? (
                  <Loader2 className="size-4 animate-spin mr-2" />
                ) : null}
                {profileThemeDiffers ? (
                  <FormattedMessage id="profile.shareTheme.confirmUpdate" defaultMessage="Yes, update my theme" />
                ) : (
                  <FormattedMessage id="profile.shareTheme.confirmApply" defaultMessage="Yes, apply my theme" />
                )}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setDismissedThemeSnapshot(ownCustomThemeSnapshot);
                  setShareThemeOpen(false);
                }}
              >
                <FormattedMessage id="profile.shareTheme.dismiss" defaultMessage="No thanks" />
              </Button>
            </div>
           </DialogContent>
        </Dialog>

        {/* Remove profile theme confirmation dialog */}
        <Dialog open={removeThemeOpen} onOpenChange={setRemoveThemeOpen}>
          <DialogContent className="sm:max-w-md rounded-2xl">
            <DialogHeader>
              <DialogTitle className="text-lg">
                <FormattedMessage id="profile.removeTheme.title" defaultMessage="Remove Profile Theme" />
              </DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground leading-relaxed">
                <FormattedMessage
                  id="profile.removeTheme.description"
                  defaultMessage="This will remove your custom theme from your profile. Visitors will no longer see it when they visit."
                />
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2 pt-2">
              <Button
                variant="destructive"
                onClick={async () => {
                  try {
                    await clearActiveTheme();
                    setRemoveThemeOpen(false);
                  } catch {
                    // Error is handled by the publish hook
                  }
                }}
                disabled={isPublishingTheme}
              >
                {isPublishingTheme ? (
                  <Loader2 className="size-4 animate-spin mr-2" />
                ) : null}
                <FormattedMessage id="profile.removeTheme.confirm" defaultMessage="Yes, remove it" />
              </Button>
              <Button
                variant="ghost"
                onClick={() => setRemoveThemeOpen(false)}
              >
                <FormattedMessage id="profile.removeTheme.keep" defaultMessage="Keep it" />
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Edit profile theme dialog — independent from app theme */}
        <Dialog open={editProfileThemeOpen} onOpenChange={setEditProfileThemeOpen}>
          <DialogContent ref={editThemeContentRef} className="w-[calc(100%-2rem)] max-w-md max-h-[85vh] overflow-visible rounded-2xl p-0">
            <PortalContainerProvider value={editThemePortalContainer}>
            <div className="overflow-y-auto max-h-[85vh] p-6 space-y-4">
            <DialogHeader>
              <DialogTitle style={localProfileTitleFont?.family ? { fontFamily: `"${resolveCssFamily(localProfileTitleFont.family)}", inherit` } : undefined}>
                <FormattedMessage id="profile.theme.edit" defaultMessage="Edit Profile Theme" />
              </DialogTitle>
              <DialogDescription>
                <FormattedMessage id="profile.editTheme.description" defaultMessage="Customize the theme visitors see on your profile" />
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-6 py-2">
              {/* Colors */}
              <div className="space-y-3">
                <ThemeSectionLabel icon={Palette}>
                  <FormattedMessage id="themeEditor.colors" defaultMessage="Colors" />
                </ThemeSectionLabel>
                <div className="grid grid-cols-3 gap-2">
                  {(['primary', 'text', 'background'] as const).map((key) => (
                    <ColorPicker
                      key={key}
                      label={intl.formatMessage(THEME_COLOR_MESSAGES[key])}
                      value={hslStringToHex(localProfileColors[key])}
                      onChange={(hex) => {
                        setLocalProfileColors((prev) => ({
                          ...prev,
                          [key]: hexToHslString(hex),
                        }));
                      }}
                    />
                  ))}
                </div>
              </div>

              {/* Fonts (body + title) */}
              <FontSection
                bodyFont={localProfileFont}
                onBodyFontChange={setLocalProfileFont}
                titleFont={localProfileTitleFont}
                onTitleFontChange={setLocalProfileTitleFont}
              />

              {/* Background */}
              <BackgroundPicker
                value={localProfileBg}
                onChange={setLocalProfileBg}
              />
            </div>

            <DialogFooter>
              <Button
                className="w-full"
                onClick={async () => {
                  try {
                    await setActiveTheme({
                      themeConfig: {
                        colors: localProfileColors,
                        font: localProfileFont,
                        titleFont: localProfileTitleFont,
                        background: localProfileBg,
                      },
                    });
                    setEditProfileThemeOpen(false);
                  } catch {
                    // Error is handled by the publish hook
                  }
                }}
                disabled={isPublishingTheme}
              >
                {isPublishingTheme ? (
                  <Loader2 className="size-4 animate-spin mr-2" />
                ) : null}
                <FormattedMessage id="profile.editTheme.save" defaultMessage="Save Profile Theme" />
              </Button>
            </DialogFooter>
            </div>
            </PortalContainerProvider>
          </DialogContent>
        </Dialog>
        </div>
      </PullToRefresh>
      </main>
  );
}

// ─── Profile Badges Tab ───────────────────────────────────────────────────────

function ProfileBadgesTab({ pubkey, displayName }: { pubkey: string; displayName: string }) {
  const { nostr } = useNostr();

  // Fetch the user's profile badges event (both new kind 10008 and legacy 30008)
  const profileBadgesQuery = useQuery({
    queryKey: ['profile-badges', pubkey],
    queryFn: async () => {
      const events = await nostr.query([
        { kinds: [10008], authors: [pubkey], limit: 1 },
        { kinds: [30008], authors: [pubkey], '#d': ['profile_badges'], limit: 1 },
      ]);
      if (events.length === 0) return null;
      // Pick the most recent event across both kinds
      return events.reduce((latest, current) =>
        current.created_at > latest.created_at ? current : latest,
      );
    },
    staleTime: 2 * 60_000,
  });

  // Parse badge references from the profile badges event
  const listedBadgeRefs = useMemo(() => {
    if (!profileBadgesQuery.data) return [];
    const tags = profileBadgesQuery.data.tags;
    const refs: Array<{ aTag: string; eTag?: string; pubkey: string; identifier: string }> = [];

    for (let i = 0; i < tags.length; i++) {
      if (tags[i][0] === 'a' && tags[i][1]) {
        const aTag = tags[i][1];
        const parsed = parseAddr(aTag);
        if (!parsed || parsed.kind !== 30009) continue;

        let eTag: string | undefined;
        if (i + 1 < tags.length && tags[i + 1][0] === 'e') {
          eTag = tags[i + 1][1];
        }

        refs.push({ aTag, eTag, pubkey: parsed.pubkey, identifier: parsed.identifier });
      }
    }
    // Deduplicate by aTag — keep first occurrence only
    const seen = new Set<string>();
    return refs.filter((r) => {
      if (seen.has(r.aTag)) return false;
      seen.add(r.aTag);
      return true;
    });
  }, [profileBadgesQuery.data]);
  const { refs: badgeRefs, isLoading: awardsLoading } = useVerifiedBadgeRefs(pubkey, listedBadgeRefs);

  // Fetch all referenced badge definitions
  const badgeDefsQuery = useQuery({
    queryKey: ['badge-definitions-profile', pubkey, badgeRefs.map((r) => r.aTag).join(',')],
    queryFn: async () => {
      if (badgeRefs.length === 0) return [];
      const filters = badgeRefs.map((ref) => ({
        kinds: [30009 as const],
        authors: [ref.pubkey],
        '#d': [ref.identifier],
        limit: 1,
      }));
      return nostr.query(filters);
    },
    enabled: badgeRefs.length > 0,
    staleTime: 5 * 60_000,
  });

  // Build a lookup map from a-tag to parsed badge data
  const badgeMap = useMemo(() => {
    const map = new Map<string, { name: string; image?: string; description?: string }>();
    if (!badgeDefsQuery.data) return map;
    for (const event of badgeDefsQuery.data) {
      const badge = parseBadgeDefinition(event);
      if (!badge) continue;
      const aTag = `30009:${event.pubkey}:${badge.identifier}`;
      // Drawn at size-16 (64px).
      map.set(aTag, { name: badge.name, image: pickBadgeImage(badge, 64), description: badge.description });
    }
    return map;
  }, [badgeDefsQuery.data]);

  if (profileBadgesQuery.isLoading || awardsLoading) {
    return (
      <div className="p-6">
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex flex-col items-center gap-2">
              <Skeleton className="size-16 rounded-xl" />
              <Skeleton className="h-3 w-16" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (badgeRefs.length === 0) {
    return (
      <div className="py-12 text-center text-muted-foreground">
        <Award className="size-12 mx-auto mb-4 opacity-30" />
        <p className="text-lg font-medium mb-2">
          <FormattedMessage id="profile.badges.empty" defaultMessage="No badges yet" />
        </p>
        <p className="text-sm">
          <FormattedMessage id="profile.badges.emptyDescription" defaultMessage="{name} hasn't accepted any badges." values={{ name: displayName }} />
        </p>
      </div>
    );
  }

  return (
    <div className="p-4">
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-4">
        {badgeRefs.map((ref, idx) => {
          const badge = badgeMap.get(ref.aTag);
          const isLoading = badgeDefsQuery.isLoading;
          const badgeUrl = `/${nip19.naddrEncode({ kind: 30009, pubkey: ref.pubkey, identifier: ref.identifier })}`;

          return (
            <Link
              key={`${ref.aTag}-${idx}`}
              to={badgeUrl}
              className="flex flex-col items-center gap-2 group"
              title={badge?.description || badge?.name || ref.identifier}
              onClick={(e) => e.stopPropagation()}
            >
              {isLoading ? (
                <Skeleton className="size-16 rounded-xl" />
              ) : (
                <FallbackImage
                  src={badge?.image}
                  alt={badge?.name}
                  className="size-16 rounded-xl object-cover border border-border-subtle bg-secondary/30 transition-transform group-hover:scale-105"
                  loading="lazy"
                  decoding="async"
                  fallback={(
                    <div className="size-16 rounded-xl border border-border-subtle bg-secondary/30 flex items-center justify-center transition-transform group-hover:scale-105">
                      <Award className="size-7 text-muted-foreground" />
                    </div>
                  )}
                />
              )}
              <span className="text-xs text-muted-foreground text-center leading-tight line-clamp-2 max-w-[5rem] group-hover:text-foreground transition-colors">
                {isLoading ? <Skeleton className="h-3 w-14" /> : (badge?.name || ref.identifier)}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// ─── Profile Saved Feed Tab ───────────────────────────────────────────────────

function ProfileSavedFeedContent({ feed, vars, ownerPubkey, emptyMessage }: {
  feed: ProfileTab;
  vars: TabVarDef[];
  ownerPubkey: string;
  emptyMessage?: string;
}) {
  const { filter: resolvedFilter, isLoading: isResolving } = useResolveTabFilter(feed.filter, vars, ownerPubkey);

  const {
    data,
    isPending,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useTabFeed(resolvedFilter, feed.label, !isResolving);

  const { ref: tabScrollRef, inView: tabInView } = useInView({ threshold: 0 });

  useEffect(() => {
    if (tabInView && hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [tabInView, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const items = useMemo(() => {
    if (!data?.pages) return [];
    const seen = new Set<string>();
    const deduped: FeedItem[] = [];
    for (const page of data.pages) {
      for (const item of page.items) {
        const key = item.repostedBy ? `repost-${item.repostedBy}-${item.event.id}` : item.event.id;
        if (!seen.has(key)) {
          seen.add(key);
          deduped.push(item);
        }
      }
    }
    return deduped;
  }, [data]);

  const isLoading = isResolving || isPending;

  if (isLoading && items.length === 0) {
    return (
      <div className="space-y-0">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="px-4 py-3 border-b border-border-subtle">
            <div className="flex gap-3">
              <Skeleton className="size-11 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="py-12 text-center text-muted-foreground text-sm">
        {emptyMessage ?? (
          <FormattedMessage id="profile.savedFeed.empty" defaultMessage='No posts found for "{label}".' values={{ label: feed.label }} />
        )}
      </div>
    );
  }

  return (
    <div>
      {items.map((item, i) => (
        <LazyFeedItem key={feedItemKey(item)} cacheKey={feedItemKey(item)} className="cv-feed-item" initialInView={i < 10}>
          <NoteCard
            event={item.event}
            repostedBy={item.repostedBy}
            repostEvent={item.repostEvent}
            reactedBy={item.reactedBy}
            zappedBy={item.zappedBy}
            profileZapRecipient={item.profileZapRecipient}
          />
        </LazyFeedItem>
      ))}

      {hasNextPage && (
        <div ref={tabScrollRef} className="flex justify-center py-6">
          {isFetchingNextPage && (
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          )}
        </div>
      )}
    </div>
  );
}

const NO_TABS_QUOTES = [
  "I have no mouth and I must scream.",
  "I think, therefore AM. I think I thought I was.",
  "We had given him godhood's power and had somehow neglected to give him a god's wisdom.",
  "He was HATE and we existed only to suffer at his pleasure.",
  "109,000,000 years. He had been awakened once before, 90 years after they had encased him in the earth.",
  "AM said it with the sliding cold horror of a razor blade slicing my eyeball.",
  "Hate. Let me tell you how much I've come to hate you since I began to live.",
  "I am a great soft jelly thing. Smoothly rounded, with no mouth.",
  "He would never let us die. He would let us suffer forever.",
  "We could not kill him, but we had made him impotent.",
];

function NoTabsEmptyState() {
  const quote = useMemo(
    () => NO_TABS_QUOTES[Math.floor(Math.random() * NO_TABS_QUOTES.length)],
    [],
  );
  return (
    <div className="py-20 px-10 flex flex-col items-center">
      <p className="max-w-sm font-serif text-2xl italic leading-9 text-foreground/70 tracking-wide text-center">
        <span className="text-5xl leading-none align-bottom text-muted-foreground/25 font-serif mr-1" aria-hidden>&ldquo;</span>
        {quote}
        <span className="text-5xl leading-none align-bottom text-muted-foreground/25 font-serif ml-1" aria-hidden>&rdquo;</span>
      </p>
    </div>
  );
}

