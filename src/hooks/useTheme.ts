import { useFrontProtocol } from "@/ankh/hooks/useAnkh";
import { useAnkhActions } from "@/ankh/hooks/useAnkhActions";
import { type Theme } from "@/contexts/AppContext";
import { type CoreThemeColors, type ThemeConfig } from "@/themes";
import { useAppContext } from "@/hooks/useAppContext";
import { useEncryptedSettings } from "@/hooks/useEncryptedSettings";
import { usePublishTheme } from "@/hooks/usePublishTheme";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { isCapturingSignupTheme, recordSignupThemeDraft } from "@/lib/signupTheme";
import { useRef, useCallback } from "react";
import { builtinThemes, buildThemeCssFromCore, resolveTheme, resolveThemeConfig } from "@/themes";

/**
 * Hook to get and set the active theme.
 *
 * - `setTheme(theme)` switches between "light", "dark", "system", and "custom".
 * - `applyCustomTheme(config)` sets theme to "custom" and applies the given ThemeConfig.
 *    Use this for presets and externally-sourced themes.
 *    Also accepts bare CoreThemeColors for backward compatibility.
 */
export function useTheme() {
  const { config, updateConfig } = useAppContext();
  const { updateSettings } = useEncryptedSettings();
  const { setActiveTheme } = usePublishTheme();
  const { user } = useCurrentUser();
  const isAnkhInFront = useFrontProtocol() === 'ankh';
  const { setLooks } = useAnkhActions();
  const debounceTimer = useRef<NodeJS.Timeout | undefined>(undefined);
  const autoPublishTimer = useRef<NodeJS.Timeout | undefined>(undefined);

  const syncToEncrypted = useCallback((patch: { theme?: Theme; customTheme?: ThemeConfig }) => {
    if (!user) return;
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }
    debounceTimer.current = setTimeout(() => {
      updateSettings.mutateAsync(patch).catch((error) => {
        console.error('Failed to sync theme to encrypted storage:', error);
      });
    }, 1000);
  }, [user, updateSettings]);

  /**
   * Debounced auto-publish of the custom theme to profile (kind 16767), and to
   * that of the Ankh account if it's the one in front.
   */
  const autoPublishTheme = useCallback((themeConfig: ThemeConfig) => {
    if (!(user || isAnkhInFront) || !config.autoShareTheme) return;
    if (autoPublishTimer.current) {
      clearTimeout(autoPublishTimer.current);
    }
    autoPublishTimer.current = setTimeout(() => {
      const failed = (error: unknown) => console.error('Failed to auto-publish theme to profile:', error);
      if (user) setActiveTheme({ themeConfig }).catch(failed);
      if (isAnkhInFront) setLooks({ theme: themeConfig }).catch(failed);
    }, 2000);
  }, [user, isAnkhInFront, config.autoShareTheme, setActiveTheme, setLooks]);

  /** Switch to a builtin theme (light, dark, system) or to "custom" (preserving existing customTheme). */
  const setTheme = useCallback((theme: Theme) => {
    // Disable all transitions while swapping theme to prevent animated flicker
    const noTransition = document.createElement('style');
    noTransition.textContent = '*, *::before, *::after { transition: none !important; }';
    document.head.appendChild(noTransition);

    // Apply CSS vars synchronously before React re-renders to eliminate flicker
    const resolved = resolveTheme(theme);
    const colors = resolved === 'custom'
      ? (config.customTheme?.colors ?? builtinThemes.dark)
      : resolveThemeConfig(resolved, config.themes).colors;
    const css = buildThemeCssFromCore(colors);
    let el = document.getElementById('theme-vars') as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = 'theme-vars';
      document.head.appendChild(el);
    }
    el.textContent = css;
    document.documentElement.className = resolved;

    // Re-enable transitions after the browser has painted the new theme
    requestAnimationFrame(() => noTransition.remove());

    // Update local immediately — preserve customTheme (including background) so it can be restored
    updateConfig((currentConfig) => ({
      ...currentConfig,
      theme,
    }));
    // During signup the chosen theme belongs to the account being created, which
    // doesn't exist yet — persisting here would write to, and prompt the signer
    // of, whatever account is currently logged in (the "add another account"
    // case). Buffer the pick and let the signup flow apply it to the new account
    // once it's active. See lib/signupTheme.ts.
    if (isCapturingSignupTheme()) {
      recordSignupThemeDraft({ theme });
    } else {
      syncToEncrypted({ theme });
    }
  }, [config.themes, config.customTheme?.colors, updateConfig, syncToEncrypted]);

  /**
   * Set theme to "custom" and apply the given theme config.
   * Accepts either ThemeConfig or bare CoreThemeColors (for backward compat).
   */
  const applyCustomTheme = useCallback((input: ThemeConfig | CoreThemeColors) => {
    // Normalize: if it looks like bare CoreThemeColors (has 'background' but no 'colors'), wrap it
    const themeConfig: ThemeConfig = 'colors' in input ? input : { colors: input };

    // Explicitly clear background if the new theme doesn't specify one,
    // so switching from a background preset to a non-background theme cleans up.
    const normalizedConfig: ThemeConfig = {
      ...themeConfig,
      background: themeConfig.background ?? undefined,
    };

    updateConfig((currentConfig) => ({
      ...currentConfig,
      theme: 'custom' as Theme,
      customTheme: normalizedConfig,
    }));
    // See setTheme: while a signup is in flight, buffer the pick instead of
    // persisting it or publishing to the profile under the previously-active
    // account.
    if (isCapturingSignupTheme()) {
      recordSignupThemeDraft({ theme: 'custom', customTheme: normalizedConfig });
    } else {
      syncToEncrypted({ theme: 'custom', customTheme: normalizedConfig });
      autoPublishTheme(normalizedConfig);
    }
  }, [updateConfig, syncToEncrypted, autoPublishTheme]);

  /** Update the autoShareTheme setting. */
  const setAutoShareTheme = useCallback((enabled: boolean) => {
    updateConfig((currentConfig) => ({
      ...currentConfig,
      autoShareTheme: enabled,
    }));
    if (user) {
      updateSettings.mutateAsync({ autoShareTheme: enabled }).catch((error) => {
        console.error('Failed to sync autoShareTheme to encrypted storage:', error);
      });
    }
  }, [user, updateConfig, updateSettings]);

  return {
    theme: config.theme,
    customTheme: config.customTheme,
    themes: config.themes,
    autoShareTheme: config.autoShareTheme,
    setTheme,
    applyCustomTheme,
    setAutoShareTheme,
  };
}
