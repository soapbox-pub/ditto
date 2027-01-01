import { ChevronRight } from "lucide-react";
import { FormattedMessage } from "react-intl";

import { DittoLogo } from "@/components/DittoLogo";
import { ThemePicker } from "@/components/onboarding/ThemePicker";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/useTheme";
import { sanitizeUrl } from "@/lib/sanitizeUrl";
import { cn } from "@/lib/utils";
import { resolveTheme, resolveThemeConfig } from "@/themes";

/** Picking a look while signing up, on either network. */
export function ThemeStep({
  onNext,
  onBack,
  isFirst = false,
}: {
  onNext: () => void;
  onBack: () => void;
  isFirst?: boolean;
}) {
  const { theme, customTheme, themes } = useTheme();
  const resolved = resolveTheme(theme);
  const activeConfig = resolved === 'custom' ? customTheme : resolveThemeConfig(resolved, themes);
  const bgUrl = sanitizeUrl(activeConfig?.background?.url);

  return (
    <>
      {/* Background image — full screen behind everything */}
      {bgUrl && (
        <div
          className="fixed inset-0 z-0 bg-cover bg-center opacity-50 transition-all duration-700"
          style={{ backgroundImage: `url("${bgUrl}")` }}
        />
      )}

      {/* Center content — semi-transparent on desktop when bg is active */}
      <div
        className={cn(
          "relative z-10 flex flex-col gap-6 animate-in fade-in slide-in-from-right-4 duration-400",
          "sm:rounded-2xl sm:transition-[background-color,backdrop-filter] sm:duration-700",
          bgUrl
            ? "sm:bg-background/60 sm:backdrop-blur-md sm:-mx-4 sm:px-4 sm:py-4"
            : "",
        )}
      >
        <div className="flex flex-col items-center space-y-2 text-center">
          <DittoLogo size={48} className="mb-2" />
          <h2 className="text-xl font-semibold tracking-tight">
            <FormattedMessage id="onboarding.theme.title" defaultMessage="Choose your look" />
          </h2>
          <p className="text-sm text-muted-foreground">
            <FormattedMessage id="onboarding.theme.description" defaultMessage="Pick a theme that feels right." />
          </p>
        </div>

        <ThemePicker />

        {isFirst ? (
          <Button onClick={onNext} className="w-full rounded-full h-11 gap-1.5">
            <FormattedMessage id="onboarding.continue" defaultMessage="Continue" /> <ChevronRight className="w-4 h-4" />
          </Button>
        ) : (
          <div className="flex gap-3">
            <Button variant="ghost" onClick={onBack} className="flex-1 rounded-full h-11">
              <FormattedMessage id="onboarding.back" defaultMessage="Back" />
            </Button>
            <Button onClick={onNext} className="flex-1 rounded-full h-11 gap-1.5">
              <FormattedMessage id="onboarding.continue" defaultMessage="Continue" /> <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
