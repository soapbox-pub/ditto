import { useState } from 'react';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import { FormattedMessage, useIntl } from 'react-intl';
import { RotateCcw } from 'lucide-react';
import { BlurFollowReportedSection, HideStrangerMediaSection, LinkPrivacySection, MuteSettingsInternals, SensitiveContentSection, VideoAutoplaySection } from '@/components/ContentSettings';
import { MuteListRecoveryDialog } from '@/components/MuteListRecoveryDialog';
import { PageHeader } from '@/components/PageHeader';
import { IntroImage } from '@/components/IntroImage';
import { HelpTip } from '@/components/HelpTip';
import { Button } from '@/components/ui/button';
import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';

export function ContentPage() {
  const intl = useIntl();
  const { config } = useAppContext();
  const { user } = useCurrentUser();
  const [recoveryOpen, setRecoveryOpen] = useState(false);

  useSeoMeta({
    title: `${intl.formatMessage({ id: 'settings.sections.content.label', defaultMessage: "Content" })} | ${intl.formatMessage({ id: 'settings.title', defaultMessage: "Settings" })} | ${config.appName}`,
    description: intl.formatMessage({ id: 'settings.sections.content.description', defaultMessage: "Muted users, hashtags, and sensitive content settings" }),
  });

  return (
    <main className="">
      {/* Header with back link */}
      <PageHeader
        backTo="/settings"
        alwaysShowBack
        titleContent={
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold"><FormattedMessage id="settings.sections.content.label" defaultMessage={"Content"} /></h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              <FormattedMessage id="settings.content.pageDescription" defaultMessage={"Mute users, hashtags, or words, and choose how sensitive content is shown. Mutes are encrypted and private."} />
            </p>
          </div>
        }
      />

      {/* Lead image — Content Control */}
      <div className="flex items-center gap-4 px-7 py-2">
        <IntroImage src="/mute-intro.png" size="w-28" />
        <div className="min-w-0">
          <h2 className="text-base font-semibold"><FormattedMessage id="settings.content.contentControl" defaultMessage={"Content Control"} /></h2>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            <FormattedMessage id="settings.content.contentControlDescription" defaultMessage={"You decide what shows up in your feeds."} />
          </p>
        </div>
      </div>

      <div className="px-4 pb-4 space-y-0">

        {/* Muted Content Section */}
        <div>
          <div className="relative px-3 py-3.5 flex items-center justify-between">
            <h2 className="text-base font-semibold flex items-center gap-1.5"><FormattedMessage id="settings.content.mutedContent" defaultMessage={"Muted Content"} /> <HelpTip faqId="report-content" /></h2>
            {user && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs gap-1.5 text-muted-foreground can-hover:text-foreground"
                onClick={() => setRecoveryOpen(true)}
              >
                <RotateCcw className="size-3.5" />
                <FormattedMessage id="settings.content.recovery" defaultMessage={"Recovery"} />
              </Button>
            )}
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
          </div>
          <div className="pb-4">
            <MuteSettingsInternals />
          </div>
        </div>

        {user && (
          <MuteListRecoveryDialog
            open={recoveryOpen}
            onOpenChange={setRecoveryOpen}
          />
        )}

        {/* Sensitive Content Section */}
        <div>
          <div className="relative px-3 py-3.5">
            <h2 className="text-base font-semibold flex items-center gap-1.5"><FormattedMessage id="settings.content.sensitiveContent" defaultMessage={"Sensitive Content"} /> <HelpTip faqId="report-content" /></h2>
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
          </div>
          <div className="pb-4">
            <SensitiveContentSection />
            <div className="px-3 pt-4">
              <HideStrangerMediaSection />
            </div>
            <div className="px-3 pt-4 empty:hidden">
              <BlurFollowReportedSection />
            </div>
          </div>
        </div>

        {/* Viewing Preferences Section */}
        <div>
          <div className="relative px-3 py-3.5">
            <h2 className="text-base font-semibold"><FormattedMessage id="settings.content.viewingPreferences" defaultMessage={"Viewing Preferences"} /></h2>
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
          </div>
          <div className="px-3 py-4 space-y-5">
            <VideoAutoplaySection />
          </div>
        </div>

        {/* Links Section */}
        <div>
          <div className="relative px-3 py-3.5">
            <h2 className="text-base font-semibold"><FormattedMessage id="settings.content.links" defaultMessage={"Links"} /></h2>
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
          </div>
          <div className="px-3 py-4 space-y-5">
            <LinkPrivacySection />
          </div>
        </div>

      </div>
    </main>
  );
}
