import { useSeoMeta } from '@/hooks/useSeoMeta';
import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { ChevronRight, Settings } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { defineMessage, FormattedMessage, useIntl, type MessageDescriptor } from 'react-intl';
import { PageHeader } from '@/components/PageHeader';
import { MAIN_PROTOCOL } from '@/ankh/accounts';
import { useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useAppContext } from '@/hooks/useAppContext';
import { IntroImage } from '@/components/IntroImage';
import { useLayoutOptions } from '@/contexts/LayoutContext';
import { toast } from '@/hooks/useToast';

const AnkhDeleteDialog = lazy(() => import('@/ankh/components/AnkhDeleteDialog').then(m => ({ default: m.AnkhDeleteDialog })));
const RequestToVanishDialog = lazy(() => import('@/components/RequestToVanishDialog').then(m => ({ default: m.RequestToVanishDialog })));

interface SettingsSection {
  id: string;
  label: MessageDescriptor;
  description: MessageDescriptor;
  illustration?: string;
  path: string;
  requiresAuth?: boolean;
}

const ankhSection: SettingsSection = {
  id: 'ankh',
  label: defineMessage({ id: 'settings.sections.ankh.label', defaultMessage: 'Ankh' }),
  description: MAIN_PROTOCOL === 'ankh'
    ? defineMessage({ id: 'settings.sections.ankh.description', defaultMessage: 'Your Ankh profile, secret, and relays' })
    : defineMessage({ id: 'settings.sections.ankh.experiment', defaultMessage: 'An experimental network that you can be on as well' }),
  illustration: '/profile-intro.png',
  path: '/settings/ankh',
};

const settingsSections: SettingsSection[] = [
  ...(MAIN_PROTOCOL === 'ankh' ? [ankhSection] : []),
  {
    id: 'profile',
    label: defineMessage({ id: 'settings.sections.profile.label', defaultMessage: 'Profile' }),
    description: defineMessage({ id: 'settings.sections.profile.description', defaultMessage: 'Edit your display name, bio, and avatar' }),
    illustration: '/profile-intro.png',
    path: '/settings/profile',
    requiresAuth: true,
  },
  {
    id: 'personalize',
    label: defineMessage({ id: 'settings.sections.personalize.label', defaultMessage: 'Personalize' }),
    description: defineMessage({ id: 'settings.sections.personalize.description', defaultMessage: 'Your theme, quick reactions, and custom emojis' }),
    illustration: '/theme-intro.png',
    path: '/settings/personalize',
  },
  {
    id: 'feed',
    label: defineMessage({ id: 'settings.sections.feed.label', defaultMessage: 'Home Feed' }),
    description: defineMessage({ id: 'settings.sections.feed.description', defaultMessage: 'Choose what types of posts appear in your home feed' }),
    illustration: '/community-intro.png',
    path: '/settings/feed',
  },
  {
    id: 'content',
    label: defineMessage({ id: 'settings.sections.content.label', defaultMessage: 'Content' }),
    description: defineMessage({ id: 'settings.sections.content.description', defaultMessage: 'Muted users, hashtags, and sensitive content settings' }),
    illustration: '/mute-intro.png',
    path: '/settings/content',
  },
  {
    id: 'network',
    label: defineMessage({ id: 'settings.sections.network.label', defaultMessage: 'Network' }),
    description: defineMessage({ id: 'settings.sections.network.description', defaultMessage: 'Relays and file upload servers' }),
    illustration: '/relay-intro.png',
    path: '/settings/network',
    requiresAuth: true,
  },
  {
    id: 'data',
    label: defineMessage({ id: 'settings.sections.data.label', defaultMessage: 'Import & Export' }),
    description: defineMessage({ id: 'settings.sections.data.description', defaultMessage: 'Back up your events, or restore them to the network' }),
    illustration: '/data-intro.png',
    path: '/settings/data',
    requiresAuth: true,
  },
  {
    id: 'notifications',
    label: defineMessage({ id: 'settings.sections.notifications.label', defaultMessage: 'Notifications' }),
    description: defineMessage({ id: 'settings.sections.notifications.description', defaultMessage: 'Configure push notification preferences' }),
    illustration: '/notification-intro.png',
    path: '/settings/notifications',
    requiresAuth: true,
  },
  ...(MAIN_PROTOCOL === 'ankh' ? [] : [ankhSection]),
  {
    id: 'advanced',
    label: defineMessage({ id: 'settings.sections.advanced.label', defaultMessage: 'Advanced' }),
    description: defineMessage({ id: 'settings.sections.advanced.description', defaultMessage: 'Wallet, system, and power user settings' }),
    illustration: '/advanced-intro.png',
    path: '/settings/advanced',
  },
  {
    id: 'magic',
    label: defineMessage({ id: 'settings.sections.magic.label', defaultMessage: 'Magic' }),
    description: defineMessage({ id: 'settings.sections.magic.description', defaultMessage: 'Enchanted cursor effects and mystical interface powers' }),
    illustration: '/magic-intro.png',
    path: '/settings/magic',
  },
];

export function SettingsPage() {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const front = useFrontProtocol();
  const { config, updateConfig } = useAppContext();
  const navigate = useNavigate();
  const [sigilFlash, setSigilFlash] = useState(false);
  const [sigilVisible, setSigilVisible] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const inactivityTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (config.magicMouse) return;
    inactivityTimer.current = setTimeout(() => setSigilVisible(true), 2 * 60 * 1000);
    return () => {
      if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
    };
  }, [config.magicMouse]);
  useLayoutOptions({});

  useSeoMeta({
    title: `${intl.formatMessage({ id: 'settings.title', defaultMessage: "Settings" })} | ${config.appName}`,
    description: intl.formatMessage({ id: 'settings.metaDescription', defaultMessage: "Manage your {appName} settings" }, { appName: config.appName }),
  });

  // Magic section only appears in the menu once unlocked, and Ankh's to whoever
  // could be on it as well as on Nostr, unless it's what comes first.
  const visibleSections = settingsSections.filter(
    (section) => (!section.requiresAuth || user)
      && (section.id !== 'magic' || config.magicMouse)
      && (section.id !== 'ankh' || front || MAIN_PROTOCOL === 'ankh'),
  );

  function unlockMagic() {
    if (config.magicMouse) {
      navigate('/settings/magic');
      return;
    }
    setSigilFlash(true);
    setTimeout(() => setSigilFlash(false), 1000);
    updateConfig((c) => ({ ...c, magicMouse: true }));
    toast({
      title: intl.formatMessage({ id: 'settings.magicUnlocked', defaultMessage: "✨ Magical potential unlocked" }),
      description: intl.formatMessage({ id: 'settings.magicUnlockedDescription', defaultMessage: "You have awakened the arcane. Your cursor now burns with enchanted fire." }),
    });
  }

  return (
    <main className="relative min-h-screen">
      {/* Page header */}
      <PageHeader title={intl.formatMessage({ id: 'settings.title', defaultMessage: "Settings" })} icon={<Settings className="size-5" />} backTo="/" />

      {/* Codex heading + exposition */}
      <div className="px-7 pb-4 pt-4 text-center space-y-2.5">
        <p className="text-xs text-muted-foreground leading-relaxed select-none">
          <FormattedMessage id="settings.intro" defaultMessage={"Shape your identity, tune your feed, and manage how you connect to the Nostr network."} /><br /><FormattedMessage id="settings.introSub" defaultMessage={"Everything you need to make this place feel like yours."} />
        </p>
        <p className="text-[10px] tracking-[0.5em] uppercase text-primary/60 select-none pt-6"><FormattedMessage id="settings.codex" defaultMessage={"Codex of Configuration"} /></p>
      </div>

      {/* Tome ornament */}
      <div className="flex items-center gap-3 px-6 pb-5">
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-primary/40 to-primary/60" />
        <span className="text-primary/50 text-xs tracking-[0.3em] select-none">✦</span>
        <div className="h-px flex-1 bg-gradient-to-l from-transparent via-primary/40 to-primary/60" />
      </div>

      {/* Settings menu */}
      <div className="px-4">
        {visibleSections.map((section, i) => {
          return (
            <div key={section.id}>
              <div
                className="flex items-center gap-4 px-3 py-2 my-1 cursor-pointer rounded-xl transition-colors hover:bg-muted/60 active:bg-muted/80 group"
                onClick={() => navigate(section.path)}
              >
                <div className="flex items-center justify-center size-20 shrink-0">
                  {section.illustration && (
                    <IntroImage src={section.illustration} size="w-22" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold"><FormattedMessage {...section.label} /></p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    <FormattedMessage {...section.description} />
                  </p>
                </div>
                <ChevronRight className="size-4 text-primary/40 shrink-0 group-hover:text-primary/70 transition-colors" strokeWidth={4} />
              </div>
              {i < visibleSections.length - 1 && (
                <div className="mx-6 h-px bg-primary/10" />
              )}
            </div>
          );
        })}
      </div>

      {/* Delete Account */}
      {front && (
        <div className="flex justify-center pt-4 pb-1">
          <button
            onClick={() => setDeleteAccountOpen(true)}
            className="text-xs text-destructive-foreground bg-destructive/80 hover:bg-destructive rounded-full px-4 py-1.5 transition-colors"
          >
            <FormattedMessage id="settings.deleteAccount" defaultMessage={"Delete Account"} />
          </button>
        </div>
      )}

      {/* The account in front. Nostr's is also in advanced settings, and Ankh's in its own. */}
      {front && (
        <Suspense fallback={null}>
          {front === 'ankh'
            ? <AnkhDeleteDialog open={deleteAccountOpen} onOpenChange={setDeleteAccountOpen} />
            : <RequestToVanishDialog open={deleteAccountOpen} onOpenChange={setDeleteAccountOpen} />}
        </Suspense>
      )}

      {/* Bottom ornament */}
      <div className="flex items-center gap-3 px-6 pt-4 pb-2">
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-primary/20 to-primary/30" />
        <span className="text-primary/30 text-[10px] tracking-[0.4em] select-none">◆</span>
        <div className="h-px flex-1 bg-gradient-to-l from-transparent via-primary/20 to-primary/30" />
      </div>

      {/* Version footer */}
      <Link to="/changelog" className="block text-center text-[11px] text-muted-foreground/50 hover:text-muted-foreground transition-colors select-none pt-1 pb-2">
        v{import.meta.env.VERSION}{import.meta.env.COMMIT_TAG ? '' : '+'} ({intl.formatDate(new Date(import.meta.env.BUILD_DATE))})
      </Link>

      {/* Magic sigil — appears after 2 min inactivity, only when magic is locked */}
      {!config.magicMouse && sigilVisible && (<div className="flex justify-center pt-16 pb-12">
        <button
          onClick={unlockMagic}
          className="relative group focus:outline-none"
          aria-label={config.magicMouse ? intl.formatMessage({ id: 'settings.openMagic', defaultMessage: "Open Magic settings" }) : intl.formatMessage({ id: 'settings.unlockMagic', defaultMessage: "Unlock magical potential" })}
        >
          {/* Ambient radial glow pool — tight, close to the image */}
          <div
            className="absolute inset-0 rounded-full blur-xl animate-pulse-slow"
            style={{
              background: 'radial-gradient(circle, hsl(var(--primary) / 0.2), transparent 60%)',
              opacity: sigilFlash ? 1 : undefined,
              transform: sigilFlash ? 'scale(1.5)' : undefined,
              transition: 'opacity 0.8s, transform 0.8s',
            }}
          />
          <div
            className={!sigilFlash && !config.magicMouse ? 'animate-sigil-glow' : undefined}
            style={sigilFlash || config.magicMouse ? {
              opacity: sigilFlash ? 1 : 0.55,
              filter: sigilFlash
                ? 'drop-shadow(0 0 20px hsl(var(--primary))) drop-shadow(0 0 40px hsl(var(--primary) / 0.4))'
                : 'drop-shadow(0 0 8px hsl(var(--primary) / 0.7))',
              transform: sigilFlash ? 'scale(1.12)' : 'scale(1)',
              transition: 'opacity 0.8s, filter 0.8s, transform 0.5s',
            } : undefined}
          >
            <IntroImage src="/magic-intro.png" size="w-72" />
          </div>
        </button>
      </div>)}
    </main>
  );
}
