/**
 * Font loading utilities.
 *
 * Handles loading fonts from:
 * 1. Bundled fontsource packages (via dynamic import)
 * 2. Remote URLs (via @font-face injection)
 *
 * Also manages the CSS override that applies a custom font to the document.
 */

import type { ThemeFont } from '@/themes';
import { findBundledFont, loadBundledFont, resolveCssFamily } from '@/lib/fonts';
import { sanitizeCssUrl } from '@/lib/sanitizeUrl';

// ─── CSS string sanitisation ──────────────────────────────────────────

/**
 * Sanitize a string for safe interpolation into a double-quoted CSS context.
 * Uses an allowlist approach — only Unicode letters, numbers, spaces, hyphens,
 * underscores, apostrophes, and periods are permitted. Everything else is stripped.
 *
 * Use whenever event-sourced strings flow into a CSS declaration value
 * (e.g. `font-family`) to prevent CSS-string breakout.
 */
export function sanitizeCssString(value: string): string {
  return value.replace(/[^\p{L}\p{N} _\-'.]/gu, '');
}

// ─── @font-face injection for remote fonts ────────────────────────────

/** Style element ID for injected @font-face rules. */
const FONT_FACE_STYLE_ID = 'theme-font-faces';

/**
 * The CSS family name each remote font URL is registered under. A theme's `f`
 * tag names its own font, and `@font-face` rules are global: one called
 * "Inter Variable" would replace the app's own font on every page until a
 * reload. So the event's name is only ever a label, never a CSS family.
 */
const remoteFamilies = new Map<string, string>();

/**
 * Every code point but emoji, which always come from the device: a theme's font
 * must not redraw one emoji as another. Digits, ZWJ (Arabic and Indic shaping)
 * and the private-use area (icon fonts) stay in.
 */
const REMOTE_FONT_RANGE = [
  'U+0-20E2', 'U+20E4-2319', 'U+231C-23E8', 'U+23FB-25FF', 'U+27C0-2B1A', 'U+2B1D-2B4F',
  'U+2B51-2B54', 'U+2B56-FE0E', 'U+FE10-1EFFF', 'U+1FB00-E001F', 'U+E0080-10FFFF',
].join(', ');

/**
 * Register a remote font under a private family name, which it returns.
 * Idempotent per URL. Returns undefined for a URL that isn't safe to load.
 */
function injectFontFace(url: string): string | undefined {
  // The URL is event-sourced (themes come from other users' Nostr events).
  // Sanitize it to a well-formed https: href before interpolating into CSS —
  // otherwise an embedded `"` could break out of the `url("...")` string and
  // inject arbitrary CSS rules.
  const safeUrl = sanitizeCssUrl(url);
  if (!safeUrl) return undefined;

  const existing = remoteFamilies.get(safeUrl);
  if (existing) return existing;

  let style = document.getElementById(FONT_FACE_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = FONT_FACE_STYLE_ID;
    document.head.appendChild(style);
  }

  const family = `ditto-remote-font-${remoteFamilies.size + 1}`;
  style.textContent += `
@font-face {
  font-family: "${family}";
  src: url("${safeUrl}");
  font-display: swap;
  unicode-range: ${REMOTE_FONT_RANGE};
}`;
  remoteFamilies.set(safeUrl, family);
  return family;
}

/**
 * The CSS family name that draws a theme font, safe to put in a quoted
 * `font-family` value. A bundled font is matched by name and ignores the URL;
 * anything else with a URL is registered under a private name. A bare name
 * refers to a font installed on the device.
 */
export function themeFontFamily(font: ThemeFont): string {
  if (!findBundledFont(font.family) && font.url) {
    const remote = injectFontFace(font.url);
    if (remote) return remote;
  }
  return sanitizeCssString(resolveCssFamily(font.family));
}

// ─── Font override CSS ───────────────────────────────────────────────

/** Style element ID for font-family overrides. */
const FONT_OVERRIDE_STYLE_ID = 'theme-font-overrides';

/** Default font stack when no custom font is set. */
const DEFAULT_FONT_STACK = '"Inter Variable", Inter, system-ui, sans-serif';

/**
 * Apply a font-family override to the document.
 * The font applies globally to the html element (cascades to everything).
 *
 * Pass undefined to clear the override.
 */
export function applyFontOverride(font: ThemeFont | undefined): void {
  let style = document.getElementById(FONT_OVERRIDE_STYLE_ID) as HTMLStyleElement | null;

  if (!font) {
    // No custom font — remove override
    style?.remove();
    return;
  }

  if (!style) {
    style = document.createElement('style');
    style.id = FONT_OVERRIDE_STYLE_ID;
    document.head.appendChild(style);
  }

  const cssFamily = themeFontFamily(font);
  style.textContent = `html { font-family: "${cssFamily}", ${DEFAULT_FONT_STACK} !important; }\n`;
}

// ─── High-level font loading ──────────────────────────────────────────

/**
 * Load a theme font: the bundled one by that name, else its remote URL.
 */
export async function loadFont(font: ThemeFont): Promise<void> {
  if (await loadBundledFont(font.family)) return;
  themeFontFamily(font);
}

/** The latest font asked for, so a slow load can't land after a newer choice. */
let latestFont: ThemeFont | undefined;
let latestTitleFont: ThemeFont | undefined;

/**
 * Load a theme font and apply the CSS override.
 * This is the main entry point for applying a theme font.
 */
export async function loadAndApplyFont(font: ThemeFont | undefined): Promise<void> {
  latestFont = font;
  if (!font) {
    applyFontOverride(undefined);
    return;
  }

  await loadFont(font);
  if (latestFont === font) applyFontOverride(font);
}

// ─── Title Font CSS Override ──────────────────────────────────────────

/** Style element ID for title font CSS custom property. */
const TITLE_FONT_OVERRIDE_STYLE_ID = 'theme-title-font-overrides';

/**
 * Apply a CSS custom property `--title-font-family` to the document.
 * Components that render the profile display name read this variable.
 *
 * Pass undefined to clear the override.
 */
export function applyTitleFontOverride(font: ThemeFont | undefined): void {
  let style = document.getElementById(TITLE_FONT_OVERRIDE_STYLE_ID) as HTMLStyleElement | null;

  if (!font) {
    style?.remove();
    return;
  }

  if (!style) {
    style = document.createElement('style');
    style.id = TITLE_FONT_OVERRIDE_STYLE_ID;
    document.head.appendChild(style);
  }

  const cssFamily = themeFontFamily(font);
  style.textContent = `:root { --title-font-family: "${cssFamily}", ${DEFAULT_FONT_STACK}; }\n`;
}

/**
 * Load a title font and apply the CSS custom property override.
 */
export async function loadAndApplyTitleFont(font: ThemeFont | undefined): Promise<void> {
  latestTitleFont = font;
  if (!font) {
    applyTitleFontOverride(undefined);
    return;
  }

  await loadFont(font);
  if (latestTitleFont === font) applyTitleFontOverride(font);
}

/**
 * Resolve font URLs for publishing to Nostr.
 * For bundled fonts, returns the CDN URL. For others, preserves the existing URL.
 */
export function resolveFontUrl(family: string, existingUrl?: string): string | undefined {
  const bundled = findBundledFont(family);
  if (bundled) return bundled.cdnUrl;
  return existingUrl;
}
