import { useSeoMeta } from '@/hooks/useSeoMeta';
import { defineMessage, FormattedMessage, useIntl, type MessageDescriptor } from 'react-intl';
import { Navigate } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { RelayListManager } from '@/components/RelayListManager';
import { RelayAccessSettings } from '@/components/RelayAccessSettings';
import { BlossomSettings } from '@/components/BlossomSettings';
import { IntroImage } from '@/components/IntroImage';
import { HelpTip } from '@/components/HelpTip';
import { Label } from '@/components/ui/label';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useAppContext } from '@/hooks/useAppContext';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { DEFAULT_POW_CATEGORIES, POW_CATEGORIES, type PowCategory } from '@/lib/pow';
import type { AppConfig } from '@/contexts/AppContext';

const IMAGE_QUALITY_OPTIONS: { value: AppConfig['imageQuality']; label: MessageDescriptor }[] = [
  { value: 'compressed', label: defineMessage({ id: 'settings.network.imageQuality.compressed', defaultMessage: 'Compressed' }) },
  { value: 'original', label: defineMessage({ id: 'settings.network.imageQuality.original', defaultMessage: 'Original' }) },
];

/** Bits offered; at 20 a 1 KB post already takes seconds on a desktop. */
const POW_CHOICES = [0, 4, 8, 12, 16, 20];

const POW_CATEGORY_LABELS: Record<PowCategory, { label: MessageDescriptor; description: MessageDescriptor }> = {
  notes: {
    label: defineMessage({ id: 'settings.network.pow.notes', defaultMessage: 'Posts' }),
    description: defineMessage({ id: 'settings.network.pow.notesDescription', defaultMessage: "Notes, photos, videos, polls and torrents" }),
  },
  comments: {
    label: defineMessage({ id: 'settings.network.pow.comments', defaultMessage: 'Replies' }),
    description: defineMessage({ id: 'settings.network.pow.commentsDescription', defaultMessage: "Anything you say under someone else's post" }),
  },
  voice: {
    label: defineMessage({ id: 'settings.network.pow.voice', defaultMessage: "Voice notes" }),
    description: defineMessage({ id: 'settings.network.pow.voiceDescription', defaultMessage: "Recorded posts, and recorded replies too" }),
  },
  longform: {
    label: defineMessage({ id: 'settings.network.pow.longform', defaultMessage: 'Articles & highlights' }),
    description: defineMessage({ id: 'settings.network.pow.longformDescription', defaultMessage: "Long reads, plus the passages you mark up in them" }),
  },
  reports: {
    label: defineMessage({ id: 'settings.network.pow.reports', defaultMessage: 'Reports' }),
    description: defineMessage({ id: 'settings.network.pow.reportsDescription', defaultMessage: "Flagging spam or abuse" }),
  },
  reposts: {
    label: defineMessage({ id: 'settings.network.pow.reposts', defaultMessage: 'Reposts' }),
    description: defineMessage({ id: 'settings.network.pow.repostsDescription', defaultMessage: "Passing someone's post along to your followers" }),
  },
  reactions: {
    label: defineMessage({ id: 'settings.network.pow.reactions', defaultMessage: 'Reactions' }),
    description: defineMessage({ id: 'settings.network.pow.reactionsDescription', defaultMessage: "Likes and emoji. Tapping these all day? Leave it off." }),
  },
  other: {
    label: defineMessage({ id: 'settings.network.pow.other', defaultMessage: 'Everything else' }),
    description: defineMessage({ id: 'settings.network.pow.otherDescription', defaultMessage: 'Profile, follows, lists, settings, livestream chat and signer requests' }),
  },
};

export function NetworkSettingsPage() {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const { config, updateConfig } = useAppContext();

  useSeoMeta({
    title: `${intl.formatMessage({ id: 'settings.sections.network.label', defaultMessage: "Network" })} | ${intl.formatMessage({ id: 'settings.title', defaultMessage: "Settings" })} | ${config.appName}`,
    description: intl.formatMessage({ id: 'settings.network.metaDescription', defaultMessage: "Manage relays and file upload servers" }),
  });

  if (!user) {
    return <Navigate to="/settings" replace />;
  }

  return (
    <main className="">
      {/* Header with back link */}
      <PageHeader
        backTo="/settings"
        alwaysShowBack
        titleContent={
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold flex items-center gap-1.5"><FormattedMessage id="settings.sections.network.label" defaultMessage={"Network"} /> <HelpTip faqId="what-is-nostr" /></h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              <FormattedMessage id="settings.network.pageDescription" defaultMessage={"Relays are servers that store and distribute content across the Nostr network. Blossom servers handle file uploads."} />
            </p>
          </div>
        }
      />

      <div className="p-4">
        {/* Intro */}
        <div className="flex items-center gap-4 px-3 pt-2 pb-4">
          <IntroImage src="/relay-intro.png" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold"><FormattedMessage id="settings.network.networkConnections" defaultMessage={"Network Connections"} /></h2>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
              <FormattedMessage id="settings.network.networkConnectionsDescription" defaultMessage={"Manage your relay connections. Relays are servers that store and distribute Nostr events across the network."} />
            </p>
          </div>
        </div>

        {/* Relays */}
        <div>
          <div className="relative px-3 py-3.5">
            <h2 className="text-base font-semibold flex items-center gap-1.5"><FormattedMessage id="settings.network.relays" defaultMessage={"Relays"} /> <HelpTip faqId="what-are-relays" /></h2>
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
          </div>
          <div className="pt-2 pb-4">
            <RelayListManager />
          </div>
        </div>

        {/* Relay sign-in and blocking */}
        <div>
          <div className="relative px-3 py-3.5">
            <h2 className="text-base font-semibold"><FormattedMessage id="settings.network.relayAccess" defaultMessage={"Relay Privacy"} /></h2>
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
          </div>
          <div className="pt-4 pb-4">
            <RelayAccessSettings />
          </div>
        </div>

        {/* Blossom Servers */}
        <div>
          <div className="relative px-3 py-3.5">
            <h2 className="text-base font-semibold flex items-center gap-1.5"><FormattedMessage id="settings.network.blossomServers" defaultMessage={"Blossom Servers"} /> <HelpTip faqId="what-are-blossom" /></h2>
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
          </div>
          <div className="pt-2 pb-4">
            <BlossomSettings />
          </div>
        </div>

        {/* Image Upload Quality */}
        <div>
          <div className="relative px-3 py-3.5">
            <h2 className="text-base font-semibold"><FormattedMessage id="settings.network.imageUploads" defaultMessage={"Image Uploads"} /></h2>
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
          </div>
          <div className="pt-4 pb-4 px-3 space-y-3">
            <div className="space-y-1.5">
              <Label className="text-sm font-medium"><FormattedMessage id="settings.network.uploadQuality" defaultMessage={"Upload quality"} /></Label>
              <p className="text-xs text-muted-foreground leading-relaxed">
                <FormattedMessage id="settings.network.uploadQualityDescription" defaultMessage={"Compressed resizes large images and picks the smallest format. Original uploads images exactly as-is."} />
              </p>
            </div>
            <div className="inline-flex items-center gap-0.5 p-1 bg-muted/50 rounded-lg">
              {IMAGE_QUALITY_OPTIONS.map(({ value, label }) => (
                <button
                  key={value}
                  onClick={() => updateConfig((prev) => ({ ...prev, imageQuality: value }))}
                  className={cn(
                    'px-4 py-1.5 text-sm font-medium rounded-md transition-all',
                    config.imageQuality === value
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <FormattedMessage {...label} />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Proof of Work */}
        <div>
          <div className="relative px-3 py-3.5">
            <h2 className="text-base font-semibold"><FormattedMessage id="settings.network.proofOfWork" defaultMessage="Proof of Work" /></h2>
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
          </div>
          <div className="pt-4 pb-4 px-3 space-y-3">
            <div className="space-y-1.5">
              <Label className="text-sm font-medium"><FormattedMessage id="settings.network.powDifficulty" defaultMessage="Difficulty" /></Label>
              <p className="text-xs text-muted-foreground leading-relaxed">
                <FormattedMessage id="settings.network.powDifficultyDescription" defaultMessage="Work this device does before publishing, so relays that ask for it accept your posts (NIP-13). Each extra bit doubles how long that takes." />
              </p>
            </div>
            <div className="inline-flex flex-wrap items-center gap-0.5 p-1 bg-muted/50 rounded-lg">
              {POW_CHOICES.map((bits) => (
                <button
                  key={bits}
                  onClick={() => updateConfig((prev) => ({ ...prev, powDifficulty: bits === 0 ? undefined : bits }))}
                  aria-pressed={(config.powDifficulty ?? 0) === bits}
                  className={cn(
                    'px-4 py-1.5 text-sm font-medium rounded-md transition-all',
                    (config.powDifficulty ?? 0) === bits
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {bits === 0
                    ? <FormattedMessage id="settings.network.powOff" defaultMessage="Off" />
                    : <FormattedMessage id="settings.network.powBits" defaultMessage="{bits, plural, one {# bit} other {# bits}}" values={{ bits }} />}
                </button>
              ))}
            </div>
            {(config.powDifficulty ?? 0) > 0 && (
              <div className="pt-3 space-y-1.5">
                <Label className="text-sm font-medium"><FormattedMessage id="settings.network.powWhatToMine" defaultMessage="Spend it on" /></Label>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  <FormattedMessage id="settings.network.powWhatToMineDescription" defaultMessage="Pick which of your events get the extra work. Sign-ins, zap requests and upload tokens always skip it." />
                </p>
                <div className="divide-y divide-border-subtle">
                  {POW_CATEGORIES.map((category) => {
                    const id = `pow-${category}`;
                    const { label, description } = POW_CATEGORY_LABELS[category];
                    const chosen = config.powCategories ?? DEFAULT_POW_CATEGORIES;
                    return (
                      <div key={category} className="flex items-center justify-between gap-4 py-3">
                        <div className="min-w-0">
                          <Label htmlFor={id} className="text-sm font-medium"><FormattedMessage {...label} /></Label>
                          <p className="text-xs text-muted-foreground mt-0.5"><FormattedMessage {...description} /></p>
                        </div>
                        <Switch
                          id={id}
                          checked={chosen.includes(category)}
                          onCheckedChange={(on) => updateConfig((prev) => {
                            const current = prev.powCategories ?? DEFAULT_POW_CATEGORIES;
                            const next = POW_CATEGORIES.filter((c) => c === category ? on : current.includes(c));
                            return { ...prev, powCategories: next };
                          })}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
