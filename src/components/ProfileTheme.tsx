// The theme of a profile, for whoever visits it and for whoever's it is.

import { Copy, Eye, EyeOff, Loader2, Palette, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router-dom';

import { BackgroundPicker } from '@/components/BackgroundPicker';
import { FontSection } from '@/components/FontPicker';
import { ThemeSectionLabel } from '@/components/ThemeSectionLabel';
import { Button } from '@/components/ui/button';
import { ColorPicker } from '@/components/ui/color-picker';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useEncryptedSettings } from '@/hooks/useEncryptedSettings';
import { useFeedSettings } from '@/hooks/useFeedSettings';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { PortalContainerProvider } from '@/hooks/usePortalContainer';
import { useTheme } from '@/hooks/useTheme';
import { hexToHslString, hslStringToHex } from '@/lib/colorUtils';
import { resolveFontUrl, themeFontFamily } from '@/lib/fontLoader';
import { getStorageKey } from '@/lib/storageKey';
import { startThemePreview } from '@/lib/themePreview';
import { cn } from '@/lib/utils';
import { coreToTokens, toThemeVar, type ThemeConfig, type ThemeFont } from '@/themes';

const THEME_COLOR_MESSAGES = defineMessages({
  primary: { id: 'profile.theme.color.primary', defaultMessage: 'Primary' },
  text: { id: 'profile.theme.color.text', defaultMessage: 'Text' },
  background: { id: 'profile.theme.color.background', defaultMessage: 'Background' },
});

/** Someone else's theme, in the corner of their banner: to hide it, or to use it oneself. */
export function VisitedProfileTheme({ name, theme }: { name: string; theme: ThemeConfig }) {
  const intl = useIntl();
  const { config } = useAppContext();
  const { user } = useCurrentUser();
  const { feedSettings, updateFeedSettings } = useFeedSettings();
  const { updateSettings } = useEncryptedSettings();
  const [hasSeenInfo, setHasSeenInfo] = useLocalStorage(getStorageKey(config.appId, 'seen-profile-theme-info'), false);
  const [infoOpen, setInfoOpen] = useState(false);
  const shown = feedSettings.showCustomProfileThemes !== false;

  const show = async (showCustomProfileThemes: boolean) => {
    updateFeedSettings({ showCustomProfileThemes });
    if (user) await updateSettings.mutateAsync({ feedSettings: { ...feedSettings, showCustomProfileThemes } });
  };

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            aria-label={intl.formatMessage({ id: 'profile.theme.button', defaultMessage: 'Profile theme' })}
            className={cn(
              'absolute top-3 right-3 z-10 size-9 rounded-full backdrop-blur-sm border flex items-center justify-center transition-colors',
              shown
                ? 'bg-background/60 border-border/50 hover:bg-background/80'
                : 'bg-background/40 border-border/30 hover:bg-background/60',
            )}
          >
            {/* 3-burst pulse ring */}
            <span className={cn(
              'absolute inset-0 rounded-full animate-ping-3',
              shown ? 'bg-accent/30' : 'bg-primary/30',
            )} />
            <Palette className={cn(
              'size-4 relative',
              shown ? 'text-accent' : 'text-muted-foreground',
            )} />
            {/* Red notification dot — first time only */}
            {!hasSeenInfo && (
              <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-red-500 border-2 border-background" />
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="bottom" className="w-48">
          <DropdownMenuItem
            onClick={() => {
              if (hasSeenInfo) return void show(!shown);
              setInfoOpen(true);
              setHasSeenInfo(true);
            }}
            className="cursor-pointer"
          >
            {shown ? (
              <EyeOff className="size-4 mr-2" />
            ) : (
              <Eye className="size-4 mr-2" />
            )}
            {shown ? (
              <FormattedMessage id="profile.theme.hide" defaultMessage="Hide Theme" />
            ) : (
              <FormattedMessage id="profile.theme.show" defaultMessage="Show Theme" />
            )}
          </DropdownMenuItem>
          <DropdownMenuItem
            // The theme is already on screen here, so only ask for confirmation.
            onClick={() => startThemePreview(theme, { live: false })}
            className="cursor-pointer"
          >
            <Copy className="size-4 mr-2" />
            <FormattedMessage id="profile.theme.copy" defaultMessage="Copy Theme" />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* First-time custom theme info modal */}
      <Dialog open={infoOpen} onOpenChange={setInfoOpen}>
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
                  name,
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
                checked={shown}
                onCheckedChange={(checked) => void show(checked)}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              <FormattedMessage
                id="profile.themeInfo.changeLater"
                defaultMessage="You can change this anytime in <link>Personalize settings</link>."
                values={{
                  link: (chunks) => (
                    <Link to="/settings/personalize" className="text-primary hover:underline" onClick={() => setInfoOpen(false)}>
                      {chunks}
                    </Link>
                  ),
                }}
              />
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

const fontName = (font: ThemeFont | undefined) => font && resolveFontUrl(font.family, font.url) && font.family;
const hexColors = ({ colors }: ThemeConfig) => [colors.primary, colors.text, colors.background].map(hslStringToHex);

/**
 * What of a theme shows, to tell two apart: colors as hex, since they lose
 * precision on the way through it, and fonts by name, since a bundled one gets
 * its URL only when it's published. One without any is on this device alone, so
 * it can't be published at all.
 */
const looksOf = (theme: ThemeConfig, copied: boolean) => JSON.stringify([
  hexColors(theme), fontName(theme.font), fontName(theme.titleFont ?? theme.font),
  theme.background && (copied ? [theme.background.mode ?? 'cover', theme.background.surfaceOpacity] : theme.background),
]);

interface OwnProfileThemeProps {
  published: ThemeConfig | undefined;
  /** Each says whether it worked, having told the user if it didn't. */
  onPublish: (theme: ThemeConfig) => Promise<boolean>;
  onRemove: () => Promise<boolean>;
  isPending: boolean;
  /** Whether what's published has copies of the theme's files, at other URLs. */
  copiesFiles?: boolean;
  /** Uploads a font or picture. By default, to the Blossom servers of the Nostr account. */
  upload?: (file: File) => Promise<string>;
}

/** One's own theme, in the corner of one's banner: to publish the one Ditto has now, or to change or remove the published one. */
export function OwnProfileTheme({ published, onPublish, onRemove, isPending, copiesFiles = false, upload }: OwnProfileThemeProps) {
  const intl = useIntl();
  const { config } = useAppContext();
  const { theme, customTheme: ownCustomTheme } = useTheme();
  const [shareThemeOpen, setShareThemeOpen] = useState(false);
  const [removeThemeOpen, setRemoveThemeOpen] = useState(false);
  const [editProfileThemeOpen, setEditProfileThemeOpen] = useState(false);
  const [portalContainer, setPortalContainer] = useState<HTMLElement>();
  const editorRef = useCallback((node: HTMLElement | null) => setPortalContainer(node ?? undefined), []);

  // Themes that the user said not to publish aren't offered again until they change.
  const [dismissedSnapshot, setDismissedSnapshot] = useLocalStorage<string | null>(getStorageKey(config.appId, 'dismissed-share-theme-snapshot'), null);
  const snapshot = ownCustomTheme ? looksOf(ownCustomTheme, false) : null;
  const differs = !!published && !!ownCustomTheme && looksOf(published, copiesFiles) !== looksOf(ownCustomTheme, copiesFiles);
  const prompting = theme === 'custom' && !!ownCustomTheme && (!published || differs) && dismissedSnapshot !== snapshot;

  return (
    <>
      {/* Share theme prompt — own profile, custom theme not yet published */}
      {prompting && !differs && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              aria-label={intl.formatMessage({ id: 'profile.theme.button', defaultMessage: 'Profile theme' })}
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
      {prompting && differs && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <button
              aria-label={intl.formatMessage({ id: 'profile.theme.button', defaultMessage: 'Profile theme' })}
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
      {published && !prompting && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <button
              aria-label={intl.formatMessage({ id: 'profile.theme.button', defaultMessage: 'Profile theme' })}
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
              {differs ? (
                <FormattedMessage id="profile.shareTheme.updateTitle" defaultMessage="Update Your Profile Theme" />
              ) : (
                <FormattedMessage id="profile.shareTheme.title" defaultMessage="Share Your Theme" />
              )}
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground leading-relaxed">
              {differs ? (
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
                if (ownCustomTheme && await onPublish(ownCustomTheme)) setShareThemeOpen(false);
              }}
              disabled={isPending}
            >
              {isPending ? (
                <Loader2 className="size-4 animate-spin mr-2" />
              ) : null}
              {differs ? (
                <FormattedMessage id="profile.shareTheme.confirmUpdate" defaultMessage="Yes, update my theme" />
              ) : (
                <FormattedMessage id="profile.shareTheme.confirmApply" defaultMessage="Yes, apply my theme" />
              )}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setDismissedSnapshot(snapshot);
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
                if (await onRemove()) setRemoveThemeOpen(false);
              }}
              disabled={isPending}
            >
              {isPending ? (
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
        <DialogContent ref={editorRef} className="w-[calc(100%-2rem)] max-w-md max-h-[85vh] overflow-visible rounded-2xl p-0">
          <PortalContainerProvider value={portalContainer}>
            {published && (
              <ThemeEditor
                published={published}
                onSave={async (edited) => {
                  if (await onPublish(edited)) setEditProfileThemeOpen(false);
                }}
                isPending={isPending}
                upload={upload}
              />
            )}
          </PortalContainerProvider>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ThemeEditor({ published, onSave, isPending, upload }: { published: ThemeConfig; onSave: (theme: ThemeConfig) => void } & Pick<OwnProfileThemeProps, 'isPending' | 'upload'>) {
  const intl = useIntl();
  // An edited theme is no longer the creator's work, nor what they called it.
  const [theme, setTheme] = useState<ThemeConfig>(() => ({ colors: published.colors, font: published.font, titleFont: published.titleFont, background: published.background }));
  const change = (part: Partial<ThemeConfig>) => setTheme((now) => ({ ...now, ...part }));
  return (
    <div className="overflow-y-auto max-h-[85vh] p-6 space-y-4">
      <DialogHeader>
        <DialogTitle style={theme.titleFont?.family ? { fontFamily: `"${themeFontFamily(theme.titleFont)}", inherit` } : undefined}>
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
                value={hslStringToHex(theme.colors[key])}
                onChange={(hex) => change({ colors: { ...theme.colors, [key]: hexToHslString(hex) } })}
              />
            ))}
          </div>
        </div>

        {/* Fonts (body + title) */}
        <FontSection
          bodyFont={theme.font}
          onBodyFontChange={(font) => change({ font })}
          titleFont={theme.titleFont}
          onTitleFontChange={(titleFont) => change({ titleFont })}
          upload={upload}
        />

        {/* Background */}
        <BackgroundPicker value={theme.background} onChange={(background) => change({ background })} upload={upload} />
      </div>

      <DialogFooter>
        <Button
          className="w-full"
          onClick={() => onSave(theme)}
          disabled={isPending}
        >
          {isPending ? (
            <Loader2 className="size-4 animate-spin mr-2" />
          ) : null}
          <FormattedMessage id="profile.editTheme.save" defaultMessage="Save Profile Theme" />
        </Button>
      </DialogFooter>
    </div>
  );
}
