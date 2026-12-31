import { useContext, useLayoutEffect, useMemo, useRef } from 'react';

import { PageUnderlayContext } from '@/contexts/PageUnderlayContext';
import { useTheme } from '@/hooks/useTheme';
import { loadAndApplyFont, loadAndApplyTitleFont } from '@/lib/fontLoader';
import { usePageThemeOverride } from '@/lib/themePreview';
import { buildBackgroundCss, buildThemeCssFromCore, resolveTheme, resolveThemeConfig, type CoreThemeColors, type ThemeConfig } from '@/themes';

const VARS_STYLE_ID = 'theme-vars';
const BACKGROUND_STYLE_ID = 'theme-background';

function styleElement(id: string): HTMLStyleElement {
  const existing = document.getElementById(id) as HTMLStyleElement | null;
  if (existing) return existing;
  const made = document.createElement('style');
  made.id = id;
  document.head.appendChild(made);
  return made;
}

function paint({ colors, font, titleFont, background }: ThemeConfig): void {
  styleElement(VARS_STYLE_ID).textContent = buildThemeCssFromCore(colors);
  loadAndApplyFont(font);
  loadAndApplyTitleFont(titleFont);
  if (background?.url) {
    styleElement(BACKGROUND_STYLE_ID).textContent = buildBackgroundCss(background.url, background.mode, background.surfaceOpacity);
  } else {
    document.getElementById(BACKGROUND_STYLE_ID)?.remove();
  }
}

interface PaintOptions {
  /** Whether profile themes are shown at all: the visitor may have turned them off. */
  enabled: boolean;
  /** Whether it's known by now if the profile has a theme. */
  settled: boolean;
}

/** Paints the whole app in the theme of the profile on screen, until it's left. */
export function usePaintedProfileTheme(theme: ThemeConfig | undefined, { enabled, settled }: PaintOptions): void {
  const { theme: ownTheme, customTheme, themes } = useTheme();

  // The cleanup reads the *current* values (e.g. after "Copy Theme" was used),
  // not those from when the profile was opened.
  const own = useRef({ ownTheme, customTheme, themes });
  own.current = { ownTheme, customTheme, themes };

  // When the profile has no theme and the visitor has a custom one, fall back to
  // the system's light or dark, so the profile doesn't appear in the visitor's
  // colors. Only once that's certain, to avoid a flash on one's own profile,
  // where the custom theme is already right. With profile themes turned off the
  // visitor keeps their own everywhere, so there is nothing to fall back from.
  const fallback = enabled && settled && !theme && ownTheme === 'custom';
  const colors: CoreThemeColors | undefined = (enabled ? theme?.colors : undefined)
    ?? (fallback ? resolveThemeConfig(resolveTheme('system') as 'light' | 'dark', themes).colors : undefined);
  const [themed, font, titleFont, background] = [enabled && !!theme, theme?.font, theme?.titleFont, theme?.background];

  // The copy of this page under the next one (see BackSwipe) paints in the
  // theme captured when it was left, not over the page on screen.
  const inUnderlay = useContext(PageUnderlayContext);
  usePageThemeOverride(!!colors && !inUnderlay);

  const painted = useMemo((): ThemeConfig | undefined => {
    if (!colors) return undefined;
    if (!themed) return { colors };
    // Without a font of its own, a theme has Inter, or the visitor's custom one
    // would leak through. The display name takes the body's font by default.
    const body = font ?? { family: 'Inter' };
    return { colors, font: body, titleFont: titleFont ?? body, background };
  }, [colors, themed, font, titleFont, background]);

  useLayoutEffect(() => {
    if (!painted || inUnderlay) return;
    paint(painted);
    return () => {
      const { ownTheme, customTheme, themes } = own.current;
      const mode = resolveTheme(ownTheme);
      paint(mode === 'custom' ? (customTheme ?? { colors: resolveThemeConfig('dark', themes).colors }) : resolveThemeConfig(mode, themes));
    };
  }, [painted, inUnderlay]);
}
