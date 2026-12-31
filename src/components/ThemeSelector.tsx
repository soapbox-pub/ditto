import { useState, useEffect, useMemo, useCallback, useRef, type RefCallback } from 'react';
import { Check, Palette, Pencil, Plus, Trash2, ChevronDown, ChevronUp, ChevronLeft, ChevronRight as ChevronRightIcon, RotateCcw, Loader2 } from 'lucide-react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { builtinThemeLabels } from '@/lib/themeLabels';
import { type Theme } from '@/contexts/AppContext';
import { useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { useTheme } from '@/hooks/useTheme';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { usePublishTheme } from '@/hooks/usePublishTheme';
import { useUserThemes } from '@/hooks/useUserThemes';
import { useToast } from '@/hooks/useToast';
import type { ThemeDefinition } from '@/lib/themeEvent';
import { themePresets, coreToTokens, resolveTheme, resolveThemeConfig, type CoreThemeColors, type ThemeTokens, type ThemeConfig, type ThemesConfig, type ThemeFont, type ThemeBackground } from '@/themes';
import { hslStringToHex, hexToHslString } from '@/lib/colorUtils';
import { ColorPicker } from '@/components/ui/color-picker';
import { FontSection } from '@/components/FontPicker';
import { ThemeSectionLabel } from '@/components/ThemeSectionLabel';
import { BackgroundPicker } from '@/components/BackgroundPicker';
import { ThumbnailImage } from '@/components/ThumbnailImage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import { PortalContainerProvider } from '@/hooks/usePortalContainer';

/** Extracts HSL color string from a theme token value like "258 70% 55%" */
function hsl(value: string): string {
  return `hsl(${value})`;
}

/** Core color keys exposed in the editor, in display order */
const CORE_KEYS: (keyof CoreThemeColors)[] = ['primary', 'text', 'background'];

/** Human-readable labels for core color keys */
const COLOR_LABELS = defineMessages({
  primary: { id: 'themeSelector.color.primary', defaultMessage: 'Primary' },
  text: { id: 'themeSelector.color.text', defaultMessage: 'Text' },
  background: { id: 'themeSelector.color.background', defaultMessage: 'Background' },
});


/** Get the effective CoreThemeColors for the current theme */
function getEffectiveColors(theme: Theme, customTheme?: ThemeConfig, themes?: ThemesConfig): CoreThemeColors {
  if (theme === 'custom' && customTheme) return customTheme.colors;
  const resolved = resolveTheme(theme);
  if (resolved === 'custom') return customTheme?.colors ?? resolveThemeConfig('dark', themes).colors;
  return resolveThemeConfig(resolved, themes).colors;
}

/** Mini preview card for a theme with known tokens */
function ThemePreviewCard({
  colors,
  isActive,
  backgroundUrl,
  children,
}: {
  colors: CoreThemeColors;
  isActive: boolean;
  backgroundUrl?: string;
  children?: React.ReactNode;
}) {
  const tokens = useMemo(() => coreToTokens(colors), [colors]);

  return (
    <>
      {/* Mini preview */}
      <div
        className="aspect-[4/3] rounded-lg overflow-hidden relative"
        style={{ backgroundColor: hsl(tokens.background) }}
      >
        {/* Background image layer */}
        {backgroundUrl && (
          <ThumbnailImage
            src={backgroundUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-40"
            decoding="async"
          />
        )}
        {/* Content preview area */}
        <div className="p-1.5 pt-3 space-y-1 relative">
          {/* Simulated text lines */}
          <div
            className="h-1 w-3/4 rounded-full"
            style={{ backgroundColor: hsl(tokens.foreground), opacity: 0.6 }}
          />
          <div
            className="h-1 w-1/2 rounded-full"
            style={{ backgroundColor: hsl(tokens.mutedForeground), opacity: 0.4 }}
          />
          {/* Simulated button */}
          <div className="pt-0.5">
            <div
              className="h-2 w-8 rounded-sm"
              style={{ backgroundColor: hsl(tokens.primary) }}
            />
          </div>
        </div>

        {/* Active check mark */}
        {isActive && (
          <div className="absolute top-1 left-1 size-4 rounded-full flex items-center justify-center"
            style={{ backgroundColor: hsl(tokens.primary) }}
          >
            <Check className="size-2.5" style={{ color: hsl(tokens.primaryForeground) }} />
          </div>
        )}

        {children}
      </div>
    </>
  );
}

/** Simulated page content for a ThemeCard, drawn in a theme's own colors */
function ThemeCardArt({ tokens, backgroundUrl, className }: { tokens: ThemeTokens; backgroundUrl?: string; className?: string }) {
  return (
    <div className={cn('relative overflow-hidden', className)} style={{ backgroundColor: hsl(tokens.background) }}>
      {backgroundUrl && (
        <ThumbnailImage
          src={backgroundUrl}
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-40"
          decoding="async"
        />
      )}
      <div className="p-3 pt-5 space-y-2 relative">
        <div className="h-2 w-3/4 rounded-full" style={{ backgroundColor: hsl(tokens.foreground), opacity: 0.6 }} />
        <div className="h-2 w-1/2 rounded-full" style={{ backgroundColor: hsl(tokens.mutedForeground), opacity: 0.4 }} />
        <div className="pt-1">
          <div className="h-4 w-1/3 min-w-8 rounded-sm" style={{ backgroundColor: hsl(tokens.primary) }} />
        </div>
      </div>
    </div>
  );
}

/**
 * A theme option on the Themes page, styled like the theme cards in the feed:
 * a mockup in the theme's colors over a title bar in the theme's card color.
 */
export function ThemeCard({
  tokens,
  darkTokens,
  backgroundUrl,
  label,
  isActive,
  onSelect,
  onEdit,
  editLabel,
}: {
  tokens: ThemeTokens;
  /** When set, the mockup is split between `tokens` (left) and these (right), as for the System theme. */
  darkTokens?: ThemeTokens;
  backgroundUrl?: string;
  label: string;
  isActive: boolean;
  onSelect: () => void;
  onEdit?: () => void;
  editLabel?: string;
}) {
  return (
    <div
      className={cn(
        'relative rounded-xl overflow-hidden border transition-shadow',
        isActive ? 'border-primary ring-1 ring-primary' : 'border-border-subtle',
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={isActive}
        className="block w-full text-left transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <div className="aspect-[4/3] relative flex">
          <ThemeCardArt tokens={tokens} backgroundUrl={backgroundUrl} className="flex-1" />
          {darkTokens && <ThemeCardArt tokens={darkTokens} className="flex-1" />}
          {isActive && (
            <div
              className="absolute top-2 left-2 size-5 rounded-full flex items-center justify-center"
              style={{ backgroundColor: hsl(tokens.primary) }}
            >
              <Check className="size-3" style={{ color: hsl(tokens.primaryForeground) }} />
            </div>
          )}
        </div>
        <div
          className={cn('h-9 flex items-center px-2.5', onEdit && 'pr-10')}
          style={{ backgroundColor: hsl(tokens.card) }}
        >
          <span className="text-xs font-semibold truncate" style={{ color: hsl(tokens.foreground) }}>
            {label}
          </span>
        </div>
      </button>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          aria-label={editLabel}
          className="absolute bottom-1 right-1 size-7 rounded-full flex items-center justify-center transition-colors hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{ color: hsl(tokens.mutedForeground) }}
        >
          <Pencil className="size-3.5" />
        </button>
      )}
    </div>
  );
}

/** A single theme button used inside ThemeGrid */
function ThemeButton({
  isActive,
  label,
  truncate = false,
  scroll = false,
  carousel = false,
  onClick,
  children,
}: {
  isActive: boolean;
  label: string;
  truncate?: boolean;
  scroll?: boolean;
  carousel?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      className={cn(
        'relative group rounded-xl border-2 p-1 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        isActive ? 'border-primary shadow-sm' : 'border-border hover:border-primary/40',
        scroll && 'flex-1',
        carousel && 'w-full',
      )}
      onClick={onClick}
    >
      {children}
      <p className={cn(
        'mt-1.5 text-xs font-medium text-center transition-colors',
        isActive ? 'text-foreground' : 'text-muted-foreground',
        truncate && 'truncate',
      )}>
        {label}
      </p>
    </button>
  );
}

/**
 * Renders the grid of theme options (builtins + presets + user themes).
 * Applies selection immediately via `useTheme`. Calls `onSelect` after
 * each pick so callers (e.g. onboarding) can react without duplicating logic.
 */
export function ThemeGrid({
  onSelect,
  editingTheme,
  onEditingThemeChange,
  columns = 'responsive',
  limit,
}: {
  /** Called after any theme is selected. */
  onSelect?: () => void;
  /** Currently-editing user theme (for active state). Pass null if not in editor mode. */
  editingTheme?: ThemeDefinition | null;
  /** Callback to update editing theme state in the parent. */
  onEditingThemeChange?: (def: ThemeDefinition | null) => void;
  /**
   * Layout mode:
   * - 'responsive': 2-col grid on mobile, 3-col at sidebar breakpoint (900px)
   * - 'sm': 2-col grid on mobile, 3-col at sm (640px)
   * - '2': always 2-col grid
   * - 'scroll': horizontal scrolling strip on mobile, 3-col grid at sm+
   */
  columns?: 'responsive' | 'sm' | '2' | 'scroll';
  /** Maximum number of themes to display. When set, the list is truncated after this many items. */
  limit?: number;
}) {
  const intl = useIntl();
  const { theme, customTheme, themes, setTheme, applyCustomTheme } = useTheme();
  const { user } = useCurrentUser();
  const userThemes = useUserThemes(user?.pubkey);

  const builtinOptions: { id: Theme; label: string }[] = [
    { id: 'system', label: intl.formatMessage(builtinThemeLabels.system) },
    { id: 'light', label: intl.formatMessage(builtinThemeLabels.light) },
    { id: 'dark', label: intl.formatMessage(builtinThemeLabels.dark) },
  ];

  const presetOptions = Object.entries(themePresets).map(([id, preset]) => ({
    id,
    label: intl.formatMessage(preset.label),
    colors: preset.colors,
    font: preset.font,
    titleFont: preset.titleFont,
    background: preset.background,
  }));

  const isPresetActive = (presetColors: CoreThemeColors): boolean => {
    if (theme !== 'custom' || !customTheme) return false;
    return JSON.stringify(customTheme.colors) === JSON.stringify(presetColors);
  };

  const isUserThemeActive = (def: ThemeDefinition): boolean => {
    return editingTheme?.identifier === def.identifier && theme === 'custom';
  };

  const handleSelectBuiltin = useCallback((id: Theme) => {
    onEditingThemeChange?.(null);
    setTheme(id);
    onSelect?.();
  }, [setTheme, onSelect, onEditingThemeChange]);

  const handleSelectPreset = useCallback((preset: { colors: CoreThemeColors; font?: ThemeConfig['font']; titleFont?: ThemeConfig['titleFont']; background?: ThemeConfig['background'] }) => {
    onEditingThemeChange?.(null);
    applyCustomTheme({ colors: preset.colors, font: preset.font, titleFont: preset.titleFont, background: preset.background });
    onSelect?.();
  }, [applyCustomTheme, onSelect, onEditingThemeChange]);

  const handleSelectUserTheme = useCallback((def: ThemeDefinition) => {
    onEditingThemeChange?.(def);
    applyCustomTheme({ colors: def.colors, font: def.font, titleFont: def.titleFont, background: def.background, title: def.title });
    onSelect?.();
  }, [applyCustomTheme, onSelect, onEditingThemeChange]);

  const isScroll = columns === 'scroll';

  // Carousel state for scroll mode (mobile only)
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activePage, setActivePage] = useState(0);

  // Build a flat list of item descriptors (needed for carousel auto-select)
  type ItemDescriptor = {
    key: string;
    label: string;
    truncate: boolean;
    onSelect: () => void;
    preview: React.ReactNode;
    isActive: boolean;
  };

  const buildItems = (): ItemDescriptor[] => {
    const items: ItemDescriptor[] = [];

    for (const option of builtinOptions) {
      if (option.id === 'system') {
        const isActive = theme === 'system';
        const lightTokens = coreToTokens(resolveThemeConfig('light', themes).colors);
        const darkTokens = coreToTokens(resolveThemeConfig('dark', themes).colors);
        items.push({
          key: 'system',
          label: option.label,
          truncate: false,
          onSelect: () => handleSelectBuiltin('system'),
          isActive,
          preview: (
            <div className="aspect-[4/3] rounded-lg overflow-hidden relative">
              <SystemHalf tokens={lightTokens} side="left" />
              <SystemHalf tokens={darkTokens} side="right" />
              {isActive && (
                <div className="absolute top-1 left-1 size-4 rounded-full flex items-center justify-center"
                  style={{ backgroundColor: hsl(lightTokens.primary) }}
                >
                  <Check className="size-2.5" style={{ color: hsl(lightTokens.primaryForeground) }} />
                </div>
              )}
            </div>
          ),
        });
      } else {
        const colors = resolveThemeConfig(option.id as 'light' | 'dark', themes).colors;
        const isActive = theme === option.id;
        items.push({
          key: option.id,
          label: option.label,
          truncate: false,
          onSelect: () => handleSelectBuiltin(option.id),
          isActive,
          preview: <ThemePreviewCard colors={colors} isActive={isActive} />,
        });
      }
    }

    for (const preset of presetOptions) {
      const isActive = isPresetActive(preset.colors);
      items.push({
        key: preset.id,
        label: preset.label,
        truncate: false,
        onSelect: () => handleSelectPreset(preset),
        isActive,
        preview: <ThemePreviewCard colors={preset.colors} isActive={isActive} backgroundUrl={preset.background?.url} />,
      });
    }

    for (const def of (userThemes.data ?? [])) {
      const isActive = isUserThemeActive(def);
      items.push({
        key: `user:${def.identifier}`,
        label: def.title,
        truncate: true,
        onSelect: () => handleSelectUserTheme(def),
        isActive,
        preview: <ThemePreviewCard colors={def.colors} isActive={isActive} backgroundUrl={def.background?.url} />,
      });
    }

    return items;
  };

  const allItems = limit ? buildItems().slice(0, limit) : buildItems();

  if (isScroll) {
    // Auto-select the theme that scrolls into view
    const handleScroll = () => {
      const el = scrollRef.current;
      if (!el) return;
      const page = Math.round(el.scrollLeft / el.clientWidth);
      if (page !== activePage) {
        setActivePage(page);
        allItems[page]?.onSelect();
      }
    };

    const goToPage = (page: number) => {
      const el = scrollRef.current;
      if (!el) return;
      el.scrollTo({ left: page * el.clientWidth, behavior: 'smooth' });
    };

    const canPrev = activePage > 0;
    const canNext = activePage < allItems.length - 1;

    return (
      <>
        {/* Mobile carousel */}
        <div className="sm:hidden space-y-3">
          <div className="flex items-center gap-2">
            {/* Left arrow */}
            <button
              onClick={() => goToPage(activePage - 1)}
              disabled={!canPrev}
              className={cn(
                'shrink-0 size-8 flex items-center justify-center rounded-full',
                'bg-muted border border-border shadow-sm',
                'transition-opacity duration-200',
                canPrev ? 'opacity-100' : 'opacity-0 pointer-events-none',
              )}
            >
              <ChevronLeft className="size-4" />
            </button>

            {/* Scroll container — 1 card per page, swipeable */}
            <div
              ref={scrollRef}
              onScroll={handleScroll}
              className="flex flex-1 overflow-x-auto scrollbar-none snap-x snap-mandatory"
              style={{ scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' } as React.CSSProperties}
            >
              {allItems.map((item) => (
                <div key={item.key} className="shrink-0 w-full snap-start">
                  <ThemeButton
                    isActive={item.isActive}
                    label={item.label}
                    truncate={item.truncate}
                    onClick={item.onSelect}
                    carousel
                  >
                    {item.preview}
                  </ThemeButton>
                </div>
              ))}
            </div>

            {/* Right arrow */}
            <button
              onClick={() => goToPage(activePage + 1)}
              disabled={!canNext}
              className={cn(
                'shrink-0 size-8 flex items-center justify-center rounded-full',
                'bg-muted border border-border shadow-sm',
                'transition-opacity duration-200',
                canNext ? 'opacity-100' : 'opacity-0 pointer-events-none',
              )}
            >
              <ChevronRightIcon className="size-4" />
            </button>
          </div>

          {/* Dot indicators */}
          <div className="flex justify-center gap-1.5">
            {allItems.map((_, i) => (
              <button
                key={i}
                onClick={() => goToPage(i)}
                className={cn(
                  'rounded-full transition-all duration-200',
                  i === activePage
                    ? 'w-4 h-1.5 bg-primary'
                    : 'w-1.5 h-1.5 bg-muted-foreground/30 hover:bg-muted-foreground/60',
                )}
              />
            ))}
          </div>
        </div>

        {/* Desktop grid */}
        <div className="hidden sm:grid sm:grid-cols-3 gap-3">
          {allItems.map((item) => (
            <ThemeButton
              key={item.key}
              isActive={item.isActive}
              label={item.label}
              truncate={item.truncate}
              onClick={item.onSelect}
            >
              {item.preview}
            </ThemeButton>
          ))}
        </div>
      </>
    );
  }

  const gridClass =
    columns === '2' ? 'grid grid-cols-2 gap-3'
    : columns === 'sm' ? 'grid grid-cols-2 sm:grid-cols-3 gap-3'
    : 'grid grid-cols-2 sidebar:grid-cols-3 gap-3';

  return (
    <div className={gridClass}>
      {allItems.map((item) => (
        <ThemeButton
          key={item.key}
          isActive={item.isActive}
          label={item.label}
          truncate={item.truncate}
          onClick={item.onSelect}
        >
          {item.preview}
        </ThemeButton>
      ))}
    </div>
  );
}

interface ThemeSelectorProps {
  /** Controls the builder dialog from the parent (e.g., FAB or header button). */
  builderOpen?: boolean;
  /** Callback when the builder dialog open state changes. `mode` is set when the selector asks for a specific mode. */
  onBuilderOpenChange?: (open: boolean, mode?: 'new' | 'edit') => void;
  /** Whether the builder starts a new theme or edits the selected one. */
  builderMode?: 'new' | 'edit';
}

export function ThemeSelector({ builderOpen, onBuilderOpenChange, builderMode = 'new' }: ThemeSelectorProps = {}) {
  const intl = useIntl();
  const { theme, customTheme, themes, autoShareTheme, setTheme, applyCustomTheme, setAutoShareTheme } = useTheme();
  const front = useFrontProtocol();
  const { user } = useCurrentUser();
  const { publishTheme, deleteTheme, isPending: isPublishing } = usePublishTheme();
  const { toast } = useToast();

  // The user theme currently selected (and applied)
  const [editingTheme, setEditingTheme] = useState<ThemeDefinition | null>(null);
  // The theme the builder dialog edits; null when building a new theme
  const builderTheme = builderMode === 'edit' ? editingTheme : null;

  // Portal container for popovers inside the builder dialog (so scroll works)
  const [builderPortalContainer, setBuilderPortalContainer] = useState<HTMLElement | undefined>(undefined);
  const builderContentRef: RefCallback<HTMLElement> = useCallback((node) => {
    setBuilderPortalContainer(node ?? undefined);
  }, []);

  // Builder scroll indicators
  const builderScrollRef = useRef<HTMLDivElement>(null);
  const [builderCanScrollUp, setBuilderCanScrollUp] = useState(false);
  const [builderCanScrollDown, setBuilderCanScrollDown] = useState(false);
  const updateBuilderScroll = useCallback(() => {
    const el = builderScrollRef.current;
    if (!el) return;
    setBuilderCanScrollUp(el.scrollTop > 0);
    setBuilderCanScrollDown(el.scrollTop + el.clientHeight < el.scrollHeight - 1);
  }, []);
  // Re-check scroll on open and when content might change size
  useEffect(() => {
    if (!builderOpen) return;
    // Defer so DOM has settled
    const raf = requestAnimationFrame(updateBuilderScroll);
    return () => cancelAnimationFrame(raf);
  }, [builderOpen, updateBuilderScroll, builderTheme, user]);

  // Publish dialog state
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [publishTitle, setPublishTitle] = useState('');
  const [publishDescription, setPublishDescription] = useState('');

  /** The effective colors for the current theme (used in the color editor) */
  const effectiveColors = getEffectiveColors(theme, customTheme, themes);

  // Snapshot of theme state when the builder dialog opens, for reset functionality
  const [snapshot, setSnapshot] = useState<{
    colors: CoreThemeColors;
    font: ThemeFont | undefined;
    titleFont: ThemeFont | undefined;
    background: ThemeBackground | undefined;
  } | null>(null);

  // Capture snapshot when builder opens
  useEffect(() => {
    if (builderOpen) {
      setSnapshot({
        colors: getEffectiveColors(theme, customTheme, themes),
        font: customTheme?.font,
        titleFont: customTheme?.titleFont,
        background: customTheme?.background,
      });
    } else {
      setSnapshot(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [builderOpen]);

  /** Whether anything has changed from the snapshot */
  const hasChanges = snapshot !== null && (
    JSON.stringify(effectiveColors) !== JSON.stringify(snapshot.colors) ||
    JSON.stringify(customTheme?.font) !== JSON.stringify(snapshot.font) ||
    JSON.stringify(customTheme?.titleFont) !== JSON.stringify(snapshot.titleFont) ||
    JSON.stringify(customTheme?.background) !== JSON.stringify(snapshot.background)
  );

  /** Reset all theme values to the snapshot */
  const handleReset = useCallback(() => {
    if (!snapshot) return;
    applyCustomTheme({ ...customTheme, colors: snapshot.colors, font: snapshot.font, titleFont: snapshot.titleFont, background: snapshot.background });
  }, [snapshot, customTheme, applyCustomTheme]);

  /** Handle a color change from the inline editor */
  const handleColorChange = useCallback((key: keyof CoreThemeColors, hex: string) => {
    const hslValue = hexToHslString(hex);
    const newColors = { ...effectiveColors, [key]: hslValue };
    applyCustomTheme({ ...customTheme, colors: newColors, source: undefined });
  }, [effectiveColors, applyCustomTheme, customTheme]);

  /** Open the publish dialog for a new theme */
  const handlePublishNew = useCallback(() => {
    setPublishTitle('');
    setPublishDescription('');
    setPublishDialogOpen(true);
  }, []);

  /** Update the currently-editing theme */
  const handleUpdateTheme = useCallback(async () => {
    if (!builderTheme) return;
    try {
      const themeConfig: ThemeConfig = { ...customTheme, colors: effectiveColors };
      await publishTheme({
        themeConfig,
        title: builderTheme.title,
        description: builderTheme.description,
        identifier: builderTheme.identifier,
      });
      setEditingTheme({
        ...builderTheme,
        colors: effectiveColors,
        font: customTheme?.font,
        titleFont: customTheme?.titleFont,
        background: customTheme?.background,
      });
      toast({
        title: intl.formatMessage({ id: 'themeSelector.updated', defaultMessage: '"{title}" updated' }, { title: builderTheme.title }),
        description: intl.formatMessage({ id: 'themeSelector.updatedDescription', defaultMessage: 'Your theme has been saved and republished.' }),
      });
    } catch (error) {
      console.error('Failed to update theme:', error);
      toast({
        title: intl.formatMessage({ id: 'themeSelector.updateFailed', defaultMessage: 'Update failed' }),
        description: intl.formatMessage({ id: 'themeSelector.updateFailedDescription', defaultMessage: 'Could not update your theme.' }),
        variant: 'destructive',
      });
    }
  }, [builderTheme, customTheme, effectiveColors, publishTheme, toast, intl]);

  /** Submit the publish dialog */
  const handlePublishSubmit = useCallback(async () => {
    if (!publishTitle.trim()) {
      toast({
        title: intl.formatMessage({ id: 'themeSelector.titleRequired', defaultMessage: 'Title required' }),
        description: intl.formatMessage({ id: 'themeSelector.titleRequiredDescription', defaultMessage: 'Give your theme a name.' }),
        variant: 'destructive',
      });
      return;
    }
    try {
      const themeConfig: ThemeConfig = { ...customTheme, colors: effectiveColors };
      const identifier = await publishTheme({
        themeConfig,
        title: publishTitle.trim(),
        description: publishDescription.trim() || undefined,
      });
      setPublishDialogOpen(false);
      setEditingTheme({
        identifier,
        title: publishTitle.trim(),
        description: publishDescription.trim() || undefined,
        colors: effectiveColors,
        font: customTheme?.font,
        titleFont: customTheme?.titleFont,
        background: customTheme?.background,
        event: {} as ThemeDefinition['event'],
      });
      // Further changes in this session now update the theme just published
      onBuilderOpenChange?.(true, 'edit');
      toast({
        title: intl.formatMessage({ id: 'themeSelector.published', defaultMessage: 'Theme published!' }),
        description: intl.formatMessage({ id: 'themeSelector.publishedDescription', defaultMessage: '"{title}" is now available on Nostr.' }, { title: publishTitle.trim() }),
      });
    } catch (error) {
      console.error('Failed to publish theme:', error);
      toast({
        title: intl.formatMessage({ id: 'themeSelector.publishFailed', defaultMessage: 'Publish failed' }),
        description: intl.formatMessage({ id: 'themeSelector.publishFailedDescription', defaultMessage: 'Could not publish your theme.' }),
        variant: 'destructive',
      });
    }
  }, [publishTitle, publishDescription, customTheme, effectiveColors, publishTheme, onBuilderOpenChange, toast, intl]);

  /** Delete the currently-editing theme */
  const handleDeleteTheme = useCallback(async () => {
    if (!builderTheme) return;
    try {
      await deleteTheme(builderTheme);
      toast({
        title: intl.formatMessage({ id: 'themeSelector.deleted', defaultMessage: 'Theme deleted' }),
        description: intl.formatMessage({ id: 'themeSelector.deletedDescription', defaultMessage: '"{title}" has been removed.' }, { title: builderTheme.title }),
      });
      setEditingTheme(null);
      setTheme('system');
      onBuilderOpenChange?.(false);
    } catch (error) {
      console.error('Failed to delete theme:', error);
      toast({
        title: intl.formatMessage({ id: 'themeSelector.deleteFailed', defaultMessage: 'Delete failed' }),
        description: intl.formatMessage({ id: 'themeSelector.deleteFailedDescription', defaultMessage: 'Could not delete your theme.' }),
        variant: 'destructive',
      });
    }
  }, [builderTheme, deleteTheme, toast, setTheme, onBuilderOpenChange, intl]);

  /** Close the builder. A new theme left unpublished no longer matches the selected one. */
  const handleBuilderOpenChange = useCallback((open: boolean) => {
    if (!open && builderMode === 'new' && hasChanges) {
      setEditingTheme(null);
    }
    onBuilderOpenChange?.(open);
  }, [builderMode, hasChanges, onBuilderOpenChange]);

  // ── Build sectioned item lists ──
  const userThemes = useUserThemes(user?.pubkey);

  const builtinOptions: { id: Theme; label: string }[] = [
    { id: 'system', label: intl.formatMessage(builtinThemeLabels.system) },
    { id: 'light', label: intl.formatMessage(builtinThemeLabels.light) },
    { id: 'dark', label: intl.formatMessage(builtinThemeLabels.dark) },
  ];

  const presetOptions = Object.entries(themePresets).map(([id, preset]) => ({
    id,
    label: intl.formatMessage(preset.label),
    colors: preset.colors,
    font: preset.font,
    titleFont: preset.titleFont,
    background: preset.background,
  }));

  const isPresetActive = (presetColors: CoreThemeColors): boolean => {
    if (theme !== 'custom' || !customTheme) return false;
    return JSON.stringify(customTheme.colors) === JSON.stringify(presetColors);
  };

  const isUserThemeActive = (def: ThemeDefinition): boolean => {
    return editingTheme?.identifier === def.identifier && theme === 'custom';
  };

  const handleSelectBuiltin = useCallback((id: Theme) => {
    setEditingTheme(null);
    setTheme(id);
  }, [setTheme]);

  const handleSelectPreset = useCallback((preset: { colors: CoreThemeColors; font?: ThemeConfig['font']; titleFont?: ThemeConfig['titleFont']; background?: ThemeConfig['background'] }) => {
    setEditingTheme(null);
    applyCustomTheme({ colors: preset.colors, font: preset.font, titleFont: preset.titleFont, background: preset.background });
  }, [applyCustomTheme]);

  const handleSelectUserTheme = useCallback((def: ThemeDefinition) => {
    setEditingTheme(def);
    applyCustomTheme({ colors: def.colors, font: def.font, titleFont: def.titleFont, background: def.background, title: def.title });
  }, [applyCustomTheme]);

  const handleEditUserTheme = useCallback((def: ThemeDefinition) => {
    handleSelectUserTheme(def);
    onBuilderOpenChange?.(true, 'edit');
  }, [handleSelectUserTheme, onBuilderOpenChange]);

  type SectionItem = {
    key: string;
    label: string;
    onSelect: () => void;
    tokens: ThemeTokens;
    darkTokens?: ThemeTokens;
    backgroundUrl?: string;
    isActive: boolean;
    onEdit?: () => void;
  };

  // Build items by category
  const buildBuiltinItems = (): SectionItem[] =>
    builtinOptions.map((option) => {
      if (option.id === 'system') {
        return {
          key: 'system',
          label: option.label,
          onSelect: () => handleSelectBuiltin('system'),
          isActive: theme === 'system',
          tokens: coreToTokens(resolveThemeConfig('light', themes).colors),
          darkTokens: coreToTokens(resolveThemeConfig('dark', themes).colors),
        };
      }
      return {
        key: option.id,
        label: option.label,
        onSelect: () => handleSelectBuiltin(option.id),
        isActive: theme === option.id,
        tokens: coreToTokens(resolveThemeConfig(option.id as 'light' | 'dark', themes).colors),
      };
    });

  const buildPresetItems = (): SectionItem[] =>
    presetOptions.map((preset) => ({
      key: preset.id,
      label: preset.label,
      onSelect: () => handleSelectPreset(preset),
      isActive: isPresetActive(preset.colors),
      tokens: coreToTokens(preset.colors),
      backgroundUrl: preset.background?.url,
    }));

  const buildUserThemeItems = (): SectionItem[] =>
    (userThemes.data ?? []).map((def) => ({
      key: `user:${def.identifier}`,
      label: def.title,
      onSelect: () => handleSelectUserTheme(def),
      onEdit: () => handleEditUserTheme(def),
      isActive: isUserThemeActive(def),
      tokens: coreToTokens(def.colors),
      backgroundUrl: def.background?.url,
    }));

  const builtinItems = buildBuiltinItems();
  const presetItems = buildPresetItems();
  const userThemeItems = buildUserThemeItems();

  const gridClass = 'grid grid-cols-2 sidebar:grid-cols-3 gap-3';

  const renderCard = (item: SectionItem) => (
    <ThemeCard
      key={item.key}
      tokens={item.tokens}
      darkTokens={item.darkTokens}
      backgroundUrl={item.backgroundUrl}
      label={item.label}
      isActive={item.isActive}
      onSelect={item.onSelect}
      onEdit={item.onEdit}
      editLabel={intl.formatMessage({ id: 'themeSelector.editThemeNamed', defaultMessage: 'Edit "{title}"' }, { title: item.label })}
    />
  );

  return (
    <div className="space-y-6">
      {/* ── My Themes ── */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
          <FormattedMessage id="themeSelector.myThemes" defaultMessage="My Themes" />
        </h3>
        {userThemeItems.length > 0 ? (
          <div className={gridClass}>
            {userThemeItems.map(renderCard)}
            <button
              type="button"
              onClick={() => onBuilderOpenChange?.(true, 'new')}
              className="rounded-xl border-2 border-dashed border-border hover:border-primary/40 flex flex-col items-center justify-center gap-2 min-h-32 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="size-10 rounded-full bg-muted flex items-center justify-center group-hover:bg-primary/10 transition-colors">
                <Plus className="size-5 text-muted-foreground group-hover:text-primary transition-colors" />
              </div>
              <span className="text-xs font-medium text-muted-foreground group-hover:text-foreground transition-colors">
                <FormattedMessage id="themeSelector.newTheme" defaultMessage="New Theme" />
              </span>
            </button>
          </div>
        ) : (
          <button
            onClick={() => onBuilderOpenChange?.(true, 'new')}
            className="w-full rounded-xl border-2 border-dashed border-border hover:border-primary/40 p-6 flex flex-col items-center gap-3 text-center transition-colors group"
          >
            <div className="size-10 rounded-full bg-muted flex items-center justify-center group-hover:bg-primary/10 transition-colors">
              <Plus className="size-5 text-muted-foreground group-hover:text-primary transition-colors" />
            </div>
            <p className="text-sm text-muted-foreground">
              <FormattedMessage id="themeSelector.createFirst" defaultMessage="Create and share your first custom theme" />
            </p>
          </button>
        )}
      </div>

      {/* ── Presets ── */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
          <FormattedMessage id="themeSelector.presets" defaultMessage="Presets" />
        </h3>
        <div className={gridClass}>
          {[...builtinItems, ...presetItems].map(renderCard)}
        </div>
      </div>

      {/* ── Builder Dialog ── */}
      <Dialog open={builderOpen ?? false} onOpenChange={handleBuilderOpenChange}>
        <DialogContent ref={builderContentRef} className="w-[calc(100%-2rem)] max-w-md max-h-[85vh] overflow-visible rounded-2xl p-0">
          <PortalContainerProvider value={builderPortalContainer}>
          {hasChanges && (
            <button
              onClick={handleReset}
              className="absolute left-4 top-4 z-10 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            >
              <RotateCcw className="size-4" />
              <span className="sr-only"><FormattedMessage id="imageCrop.reset" defaultMessage="Reset" /></span>
            </button>
          )}
          <div className="relative max-h-[85vh] flex flex-col">
            {/* Top scroll indicator */}
            <div
              className={cn(
                'pointer-events-none absolute top-0 left-0 right-0 z-[1] flex justify-center py-1 transition-opacity duration-200',
                builderCanScrollUp ? 'opacity-100' : 'opacity-0',
              )}
            >
              <ChevronUp className="size-4 text-muted-foreground" />
            </div>
            {/* Bottom scroll indicator */}
            <div
              className={cn(
                'pointer-events-none absolute bottom-0 left-0 right-0 z-[1] flex justify-center py-1 transition-opacity duration-200',
                builderCanScrollDown ? 'opacity-100' : 'opacity-0',
              )}
            >
              <ChevronDown className="size-4 text-muted-foreground" />
            </div>
          <div
            className="overflow-y-auto flex-1 p-6 space-y-4"
            ref={builderScrollRef}
            onScroll={updateBuilderScroll}
          >
          <DialogHeader className="text-center">
            <DialogTitle className="text-center" style={{ fontFamily: 'var(--title-font-family, inherit)' }}>{builderTheme
              ? <FormattedMessage id="themeSelector.editTheme" defaultMessage="Edit Theme" />
              : <FormattedMessage id="themeSelector.newTheme" defaultMessage="New Theme" />}</DialogTitle>
            <DialogDescription className="text-center">
              {builderTheme
                ? <FormattedMessage id="themeSelector.editing" defaultMessage='Editing "{title}"' values={{ title: builderTheme.title }} />
                : <FormattedMessage id="themeSelector.newThemeHint" defaultMessage="Starts from your current look. Pick colors, fonts and a background, then publish it as your own." />}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6 py-2">
            {/* Colors */}
            <div className="space-y-3">
              <ThemeSectionLabel icon={Palette}>
                <FormattedMessage id="themeEditor.colors" defaultMessage="Colors" />
              </ThemeSectionLabel>
              <div className="grid grid-cols-3 gap-2">
                {CORE_KEYS.map((key) => (
                  <ColorPicker
                    key={key}
                    label={intl.formatMessage(COLOR_LABELS[key])}
                    value={hslStringToHex(effectiveColors[key])}
                    onChange={(hex) => handleColorChange(key, hex)}
                  />
                ))}
              </div>
            </div>

            {/* Fonts (body + title) */}
            <FontSection
              bodyFont={theme === 'custom' ? customTheme?.font : undefined}
              onBodyFontChange={(font) => {
                const currentColors = customTheme?.colors ?? {
                  background: '228 20% 10%',
                  text: '210 40% 98%',
                  primary: '258 70% 60%',
                };
                applyCustomTheme({ ...customTheme, colors: currentColors, font, source: undefined });
              }}
              titleFont={theme === 'custom' ? customTheme?.titleFont : undefined}
              onTitleFontChange={(titleFont) => {
                const currentColors = customTheme?.colors ?? {
                  background: '228 20% 10%',
                  text: '210 40% 98%',
                  primary: '258 70% 60%',
                };
                applyCustomTheme({ ...customTheme, colors: currentColors, titleFont, source: undefined });
              }}
            />

            {/* Background */}
            <BackgroundPicker />

            {/* Auto-share toggle */}
            {front && (
              <div className="border-t border-border-subtle pt-5">
                <div className="flex items-center justify-between gap-4">
                  <Label htmlFor="auto-share-theme-dialog" className="flex flex-col gap-1 cursor-pointer">
                    <span className="text-sm font-medium"><FormattedMessage id="themeSelector.syncWithProfile" defaultMessage="Sync with Profile" /></span>
                    <span className="text-xs text-muted-foreground font-normal">
                      <FormattedMessage id="themeSelector.syncWithProfileHint" defaultMessage="Turn off to display different theme on profile than everywhere else" />
                    </span>
                  </Label>
                  <Switch
                    id="auto-share-theme-dialog"
                    checked={autoShareTheme}
                    onCheckedChange={setAutoShareTheme}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Action buttons */}
          {user && (
            <div className="space-y-3 pt-2">
              <div className="flex flex-col gap-2">
                {builderTheme && (
                  <Button
                    className="w-full"
                    onClick={handleUpdateTheme}
                    disabled={isPublishing}
                  >
                    {isPublishing && <Loader2 className="size-4 animate-spin" />}
                    {isPublishing
                      ? <FormattedMessage id="themeSelector.updating" defaultMessage="Updating..." />
                      : <FormattedMessage id="themeSelector.updateTheme" defaultMessage='Update "{title}"' values={{ title: builderTheme.title }} />}
                  </Button>
                )}
                <Button
                  variant={builderTheme ? 'ghost' : 'default'}
                  className="w-full"
                  onClick={handlePublishNew}
                >
                  {builderTheme
                    ? <FormattedMessage id="themeSelector.saveAsNew" defaultMessage="Save as New Theme" />
                    : <FormattedMessage id="themeSelector.publishNew" defaultMessage="Publish New Theme" />}
                </Button>
              </div>

              {/* Advanced section with delete */}
              {builderTheme && (
                <Collapsible>
                  <CollapsibleTrigger className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors group">
                    <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" />
                    <FormattedMessage id="settings.profile.advanced" defaultMessage="Advanced" />
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="pt-3">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleDeleteTheme}
                        disabled={isPublishing}
                        className="text-destructive can-hover:text-destructive can-hover:bg-destructive/10"
                      >
                        <Trash2 className="size-3.5 mr-1.5" />
                        <FormattedMessage id="themeSelector.deleteTheme" defaultMessage="Delete Theme" />
                      </Button>
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              )}
            </div>
          )}
          </div>
          </div>
          </PortalContainerProvider>
        </DialogContent>
      </Dialog>

      {/* ── Publish Dialog ── */}
      <Dialog open={publishDialogOpen} onOpenChange={setPublishDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle><FormattedMessage id="themeSelector.publishTheme" defaultMessage="Publish Theme" /></DialogTitle>
            <DialogDescription>
              <FormattedMessage id="themeSelector.publishDescription" defaultMessage="Share your theme on Nostr. Others can browse, preview, and use it." />
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex rounded-lg overflow-hidden h-8">
              {CORE_KEYS.map((key) => (
                <div
                  key={key}
                  className="flex-1"
                  style={{ backgroundColor: hslStringToHex(effectiveColors[key]) }}
                />
              ))}
            </div>
            <div className="space-y-2">
              <Label htmlFor="theme-title"><FormattedMessage id="themeSelector.titleLabel" defaultMessage="Title" /></Label>
              <Input
                id="theme-title"
                value={publishTitle}
                onChange={(e) => setPublishTitle(e.target.value)}
                placeholder={intl.formatMessage({ id: 'themeSelector.titlePlaceholder', defaultMessage: 'e.g. My Dark Theme' })}
                maxLength={80}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="theme-description"><FormattedMessage id="themeSelector.descriptionLabel" defaultMessage="Description (optional)" /></Label>
              <Textarea
                id="theme-description"
                value={publishDescription}
                onChange={(e) => setPublishDescription(e.target.value)}
                placeholder={intl.formatMessage({ id: 'themeSelector.descriptionPlaceholder', defaultMessage: 'A sleek dark theme with purple accents...' })}
                maxLength={200}
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handlePublishSubmit} disabled={isPublishing || !publishTitle.trim()}>
              <Palette className="size-4 mr-1.5" />
              {isPublishing
                ? <FormattedMessage id="themeSelector.publishing" defaultMessage="Publishing..." />
                : <FormattedMessage id="themeSelector.publish" defaultMessage="Publish" />}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Half of the system theme preview (light or dark side) */
function SystemHalf({ tokens, side }: { tokens: ThemeTokens; side: 'left' | 'right' }) {
  return (
    <div
      className={cn('absolute inset-0', side === 'right' && 'left-1/2')}
      style={{ backgroundColor: hsl(tokens.background), ...(side === 'left' ? { width: '50%' } : {}) }}
    >
      <div className="h-2.5 w-full" style={{ backgroundColor: hsl(tokens.card) }} />
      <div className="p-1.5 space-y-1">
        <div className="h-1 w-3/4 rounded-full" style={{ backgroundColor: hsl(tokens.foreground), opacity: 0.6 }} />
        <div className="h-1 w-1/2 rounded-full" style={{ backgroundColor: hsl(tokens.mutedForeground), opacity: 0.4 }} />
        <div className="pt-0.5">
          <div className="h-2 w-8 rounded-sm" style={{ backgroundColor: hsl(tokens.primary) }} />
        </div>
      </div>
    </div>
  );
}
