import type { NostrMetadata } from "@nostrify/nostrify";
import { useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Heart,
  Loader2,
} from "lucide-react";
import { generateSecretKey, getPublicKey } from "nostr-tools";
import * as nip19 from "@/lib/nip19";
import { FormattedMessage, useIntl } from "react-intl";
import { saveNsec } from "@/lib/credentialManager";
import { markNewKey } from "@/lib/keyBackup";
import { openUrl } from "@/lib/downloadFile";
import { sanitizeUrl } from "@/lib/sanitizeUrl";
import {
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { bringToFront, MAIN_PROTOCOL, type Protocol } from "@/ankh/accounts";
import { DittoLogo } from "@/components/DittoLogo";
import { IntroImage } from "@/components/IntroImage";
import { LoginSetup } from "@/components/LoginSetup";
import { MeetPeopleStep } from "@/components/onboarding/MeetPeopleStep";
import { ThemePicker } from "@/components/onboarding/ThemePicker";
import { usePrefetchWelcomePeople } from "@/hooks/useWelcomePeople";
import { ProfileCard } from "@/components/ProfileCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Toaster } from "@/components/ui/toaster";
import { useAppContext } from "@/hooks/useAppContext";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useEncryptedSettings, getLocalSettingsSync } from "@/hooks/useEncryptedSettings";
import { type SyncPhase, useInitialSync } from "@/hooks/useInitialSync";
import { useLoginActions } from "@/hooks/useLoginActions";
import { useNostrPublish } from "@/hooks/useNostrPublish";
import { OnboardingContext } from "@/hooks/useOnboarding";
import { useTheme } from "@/hooks/useTheme";
import { toast } from "@/hooks/useToast";
import { UploadStatus } from "@/components/AttachmentProgress";
import { useUploadProfileImage } from "@/hooks/useUploadProfileImage";
import { completeProfileImetaTags } from "@/lib/computeProfileImeta";
import { isValidAvatarShape } from "@/lib/avatarShape";
import { isAnimatedImage, METADATA_SCAN_BYTES } from "@/lib/imageMetadata";
import { describeUploadError, UPLOAD_ERROR_TOAST_MS } from '@/lib/uploadError';
import { isGifBytes } from "@/lib/runGifCrop";
import { getActivePubkey, subscribeActivePubkey } from "@/lib/activeAccount";
import {
  beginSignupThemeCapture,
  endSignupThemeCapture,
  takeSignupThemeDraft,
} from "@/lib/signupTheme";
import { resolveTheme, resolveThemeConfig } from "@/themes";
import { cn } from "@/lib/utils";

// Onboarding-only heavyweights: the avatar cropper (react-easy-crop) and the
// theme grid (font/color pickers). Lazy-loaded so the app shell doesn't pay
// for them on every startup — they only render inside the signup wizard.
const AnkhSignup = lazy(() =>
  import("@/ankh/components/AnkhSignup").then((m) => ({ default: m.AnkhSignup })),
);
const ImageCropDialog = lazy(() =>
  import("@/components/ImageCropDialog").then((m) => ({ default: m.ImageCropDialog })),
);

// ---------------------------------------------------------------------------
// InitialSyncGate
// ---------------------------------------------------------------------------

interface InitialSyncGateProps {
  children: ReactNode;
}

/**
 * Gates the main app behind an initial sync / setup flow for logged-in users.
 * - Logged-out users pass straight through.
 * - Logged-in users see a sync spinner, then either proceed (settings found)
 *   or walk through a brief questionnaire (fresh account / new device with no settings).
 * - Also provides `useOnboarding().startSignup()` for triggering signup from anywhere.
 *
 * The app, which has the toaster, isn't there or can't be seen while someone
 * signs up, so signup has one of its own.
 */
export function InitialSyncGate({ children }: InitialSyncGateProps) {
  const { user } = useCurrentUser();
  const { phase, markComplete } = useInitialSync();
  const { isLoading: settingsLoading } = useEncryptedSettings();
  const [preloadApp, setPreloadApp] = useState(false);
  // Which protocol an account is being made on.
  const [signup, setSignup] = useState<Protocol>();
  const signupActive = signup === "nostr";
  // Track whether we've shown the app at least once so we don't re-gate on
  // subsequent background refetches (e.g. window focus).
  const hasShownApp = useRef(false);

  // Whoever is joining Ditto may do so on either protocol, and gets the one
  // they pick in front. Whoever needs a Nostr account for one feature may be on
  // Ankh, and stays there.
  const [onlyNostr, setOnlyNostr] = useState(false);

  const startSignupOn = useCallback((protocol: Protocol) => {
    setOnlyNostr(false);
    setSignup(protocol);
  }, []);
  const startSignup = useCallback(() => startSignupOn(MAIN_PROTOCOL), [startSignupOn]);
  const startNostrSignup = useCallback(() => {
    setOnlyNostr(true);
    setSignup("nostr");
  }, []);

  const handleSignupComplete = useCallback(() => {
    setSignup(undefined);
    markComplete();
  }, [markComplete]);

  const onboardingActive = signup !== undefined || (!!user && phase === "not-found");
  const contextValue = useMemo(
    () => ({ startSignup, startSignupOn, startNostrSignup, active: onboardingActive }),
    [startSignup, startSignupOn, startNostrSignup, onboardingActive],
  );

  // An Ankh account is Ankh's own: nothing of Nostr's setup or sync belongs to it.
  if (signup === "ankh") {
    return (
      <OnboardingContext.Provider value={contextValue}>
        <Toaster />
        <Suspense fallback={<SyncScreen phase="syncing" />}>
          <AnkhSignup
            onComplete={() => setSignup(undefined)}
            onCancel={() => setSignup(undefined)}
            onNostr={() => startSignupOn("nostr")}
          />
        </Suspense>
      </OnboardingContext.Provider>
    );
  }

  // Signup flow takes priority (doesn't require a logged-in user yet)
  if (signupActive) {
    return (
      <OnboardingContext.Provider value={contextValue}>
        <Toaster />
        {preloadApp && <div className="invisible">{children}</div>}
        <SetupQuestionnaire
          onComplete={handleSignupComplete}
          onPreload={() => setPreloadApp(true)}
          isSignup
          onCreated={onlyNostr ? undefined : () => bringToFront("nostr")}
          onAnkh={onlyNostr ? undefined : () => startSignupOn("ankh")}
        />
      </OnboardingContext.Provider>
    );
  }

  // Don't show sync/onboarding when logged out — just show the app.
  // Reset hasShownApp so that re-login shows the spinner until settings load.
  if (!user) {
    hasShownApp.current = false;
    return (
      <OnboardingContext.Provider value={contextValue}>
        {children}
      </OnboardingContext.Provider>
    );
  }

  // Normal logged-in sync flow
  if (phase === "syncing" || phase === "found") {
    return (
      <OnboardingContext.Provider value={contextValue}>
        <SyncScreen phase={phase} />
      </OnboardingContext.Provider>
    );
  }

  if (phase === "not-found") {
    return (
      <OnboardingContext.Provider value={contextValue}>
        <Toaster />
        {preloadApp && <div className="invisible">{children}</div>}
        <SetupQuestionnaire
          onComplete={markComplete}
          onPreload={() => setPreloadApp(true)}
        />
      </OnboardingContext.Provider>
    );
  }

  // For returning users (phase === "complete"), decide whether to gate:
  // - If we have a local lastSync timestamp, localStorage is trustworthy and
  //   we can render immediately. NostrSync will hot-swap any differences in
  //   the background once the remote settings arrive.
  // - If there's NO local timestamp (e.g. localStorage was cleared, or settings
  //   were never synced on this browser), show the spinner until settings load
  //   so the user sees correct state from the start.
  // Only gate on the very first load — once the app has been shown, don't
  // re-gate on background refetches (e.g. window focus).
  if (phase === "complete" && settingsLoading && !hasShownApp.current) {
    const hasLocalSync = user ? getLocalSettingsSync(user.pubkey) > 0 : false;
    if (!hasLocalSync) {
      return (
        <OnboardingContext.Provider value={contextValue}>
          <SyncScreen phase="syncing" />
        </OnboardingContext.Provider>
      );
    }
  }

  hasShownApp.current = true;

  // idle or complete -> show app. Mount the post-login setup flow here (rather
  // than at the app root) so its full-screen notification/battery steps only
  // appear once sync and onboarding are done — never racing those overlays.
  return (
    <OnboardingContext.Provider value={contextValue}>
      {children}
      <LoginSetup />
    </OnboardingContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Sync Screen
// ---------------------------------------------------------------------------

function SyncScreen({ phase }: { phase: SyncPhase }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-8 px-6 text-center max-w-sm">
        {/* Logo with gentle pulse */}
        <div className="relative">
          <div className="absolute inset-0 rounded-full bg-primary/10 animate-ping opacity-30" />
          <DittoLogo size={72} className="relative" />
        </div>

        {/* Spinner */}
        <div className="flex flex-col items-center gap-4">
          <div className="relative w-10 h-10">
            <div className="absolute inset-0 rounded-full border-[2.5px] border-primary/20" />
            <div className="absolute inset-0 rounded-full border-[2.5px] border-transparent border-t-primary animate-spin" />
          </div>

          <div className="space-y-1.5">
            <p className="text-sm font-medium text-foreground">
              {phase === "found"
                ? <FormattedMessage id="onboarding.sync.restored" defaultMessage="Settings restored" />
                : <FormattedMessage id="onboarding.sync.syncing" defaultMessage="Syncing your settings..." />}
            </p>
            <p className="text-xs text-muted-foreground">
              {phase === "found"
                ? <FormattedMessage id="onboarding.sync.welcomeBack" defaultMessage="Welcome back! Loading your experience..." />
                : <FormattedMessage id="onboarding.sync.checking" defaultMessage="Checking for your preferences across devices" />}
            </p>
          </div>
        </div>

        {phase === "syncing" && (
          <div className="flex gap-1.5">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="w-1.5 h-1.5 rounded-full bg-primary/40 animate-pulse"
                style={{ animationDelay: `${i * 200}ms` }}
              />
            ))}
          </div>
        )}

        {phase === "found" && (
          <div className="flex items-center gap-2 text-primary">
            <Check className="w-4 h-4" />
            <span className="text-sm font-medium"><FormattedMessage id="onboarding.sync.allSet" defaultMessage="All set" /></span>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Setup Questionnaire
// ---------------------------------------------------------------------------

// Steps for signup (key, profile, and meeting people) vs. settings-only (existing login)
type SignupStep = "keygen" | "download" | "profile" | "follows";
type SettingsStep = "theme" | "outro";
type Step = SignupStep | SettingsStep;

const SIGNUP_STEPS: Step[] = [
  "theme",
  "keygen",
  "download",
  "profile",
  "follows",
  "outro",
];
const SETTINGS_STEPS: Step[] = ["theme", "outro"];

function SetupQuestionnaire({
  onComplete,
  onPreload,
  isSignup = false,
  onCreated,
  onAnkh,
}: {
  onComplete: () => void;
  onPreload: () => void;
  isSignup?: boolean;
  /** The new account is logged in, with the rest of signup still to come. */
  onCreated?: () => void;
  /** Offers to sign up on Ankh instead, before anything else is asked. */
  onAnkh?: () => void;
}) {
  const intl = useIntl();
  const { config } = useAppContext();
  const { user } = useCurrentUser();
  // Ready the people step's suggestions while the earlier signup steps are filled in.
  usePrefetchWelcomePeople(isSignup);
  const login = useLoginActions();
  const { setTheme, applyCustomTheme } = useTheme();

  const steps = isSignup ? SIGNUP_STEPS : SETTINGS_STEPS;

  const [step, setStep] = useState<Step>(steps[0]);

  // Signup-specific state
  const [nsec, setNsec] = useState("");

  // Derived pubkey for the just-generated nsec. Used as a defensive guard at
  // every signup publish site to ensure we sign with the *new* account, not a
  // previously logged-in one. Without this, a regression in useLoginActions's
  // auto-switch (or any future re-ordering of logins) could overwrite the
  // previous user's kind 0 metadata / kind 3 follow list during onboarding.
  const expectedPubkey = useMemo(() => {
    if (!nsec) return undefined;
    try {
      const decoded = nip19.decode(nsec);
      if (decoded.type !== "nsec") return undefined;
      return getPublicKey(decoded.data);
    } catch {
      return undefined;
    }
  }, [nsec]);

  // The signup theme step renders before the new key exists, and (in the "add
  // another account" flow) while a prior account is still the active signer.
  // Buffer theme picks for the duration of signup so they never persist to — or
  // prompt the extension of — that account. See lib/signupTheme.ts.
  useEffect(() => {
    if (!isSignup) return;
    beginSignupThemeCapture();
    return () => endSignupThemeCapture();
  }, [isSignup]);

  // Flush the buffered theme onto the new account once it's the active user AND
  // AppProvider has swapped its per-account config scope to it. Applying the
  // moment `user` flips isn't enough: the active-account marker (which drives
  // AppProvider's scoped storage key) resolves a beat later, so an immediate
  // write would land in the previously-active account's config and be discarded
  // when the scope catches up — leaving the new user themeless until a reload.
  //
  // `activePubkey` is that marker. Gating the apply on it — and flipping a state
  // flag first so the write happens in a LATER commit, after useLocalStorage has
  // re-read the new account's config — guarantees setTheme/applyCustomTheme
  // (local config + kind 30078 + kind 16767) target the new account and stick.
  const activePubkey = useSyncExternalStore(subscribeActivePubkey, getActivePubkey);
  const themeDraftApplied = useRef(false);
  const [newAccountScopeReady, setNewAccountScopeReady] = useState(false);

  useEffect(() => {
    if (!isSignup || themeDraftApplied.current || newAccountScopeReady) return;
    if (!expectedPubkey) return;
    if (user?.pubkey !== expectedPubkey || activePubkey !== expectedPubkey) return;
    setNewAccountScopeReady(true);
  }, [isSignup, expectedPubkey, user?.pubkey, activePubkey, newAccountScopeReady]);

  useEffect(() => {
    if (!newAccountScopeReady || themeDraftApplied.current) return;
    themeDraftApplied.current = true;
    endSignupThemeCapture();
    const draft = takeSignupThemeDraft();
    if (draft?.customTheme) {
      applyCustomTheme(draft.customTheme);
    } else if (draft?.theme) {
      setTheme(draft.theme);
    }
  }, [newAccountScopeReady, applyCustomTheme, setTheme]);

  const stepIndex = steps.indexOf(step);
  const progress = (stepIndex / (steps.length - 1)) * 100;

  const goTo = useCallback((target: Step) => setStep(target), []);

  const next = useCallback(() => {
    const i = steps.indexOf(step);
    if (i < steps.length - 1) {
      setStep(steps[i + 1]);
    }
  }, [step, steps]);

  const back = useCallback(() => {
    const i = steps.indexOf(step);
    if (i > 0) {
      setStep(steps[i - 1]);
    }
  }, [step, steps]);

  // Keygen handler — generates the key and advances to the save step.
  // The credential manager prompt is deferred until the user clicks "Continue".
  const handleGenerate = useCallback(() => {
    const sk = generateSecretKey();
    const encoded = nip19.nsecEncode(sk);
    setNsec(encoded);
    next();
  }, [next]);

  // Continue handler for the download step — saves the key via the best
  // available method (native credential manager on iOS/Android, file download
  // on web), logs in, and advances to the next step.
  //
  // If the user dismisses the iOS credential prompt, `saveNsec` resolves to
  // `'dismissed'` and we still advance — dismissal is a legitimate choice
  // (e.g. the user is saving the key in their own password manager).
  //
  // On Android, if the password manager doesn't save the key, `saveNsec`
  // opens the system "Save as" dialog. The user picks the location there, so
  // no confirmation is needed.
  //
  // Only unexpected errors (decode failure, filesystem write failure)
  // surface as a destructive toast.
  const handleDownloadContinue = useCallback(async () => {
    try {
      const decoded = nip19.decode(nsec);
      if (decoded.type !== "nsec") throw new Error("Invalid nsec");

      const pubkey = getPublicKey(decoded.data);
      const npub = nip19.npubEncode(pubkey);

      const saved = await saveNsec(npub, nsec, config.appName);

      login.nsec(nsec);
      onCreated?.();
      // A dismissed prompt leaves this device holding the only copy: guard
      // logout and keep reminding. A web key gets the protection pitch either way.
      markNewKey(pubkey, saved !== 'dismissed');
      next();
    } catch {
      toast({
        title: intl.formatMessage({ id: 'onboarding.download.saveFailed', defaultMessage: 'Save failed' }),
        description: intl.formatMessage({ id: 'onboarding.download.saveFailedDescription', defaultMessage: 'Could not save the key. Please copy it manually.' }),
        variant: "destructive",
      });
    }
  }, [nsec, login, next, onCreated, config.appName, intl]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      {/* Progress bar */}
      <div className="h-1 bg-muted">
        <div
          className="h-full bg-primary transition-all duration-500 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Content area */}
      <div className="flex-1 flex flex-col overflow-y-auto">
        <div
          className={cn(
            "w-full mx-auto px-6 py-12",
            // The people step is a long page that fills in while you look;
            // keep its header at the top instead of centering it.
            step === "follows" ? "max-w-2xl" : "max-w-md my-auto",
          )}
        >
          {/* Signup steps */}
          {step === "keygen" && <KeygenStep onGenerate={handleGenerate} />}

          {step === "download" && (
            <DownloadStep nsec={nsec} onContinue={handleDownloadContinue} />
          )}

          {step === "profile" && (
            <ProfileStep
              onNext={next}
              expectedPubkey={expectedPubkey}
            />
          )}

          {/* Settings steps */}
          {step === "theme" && (
            <ThemeStep
              onNext={next}
              onBack={back}
              isFirst={steps.indexOf("theme") === 0}
            />
          )}

          {onAnkh && step === steps[0] && (
            <div className="relative z-10 mt-4 flex justify-center">
              <Button variant="link" size="sm" className="text-muted-foreground" onClick={onAnkh}>
                <FormattedMessage id="onboarding.ankh" defaultMessage="Sign up with Ankh" />
              </Button>
            </div>
          )}

          {step === "follows" && (
            <MeetPeopleStep
              onNext={(didFollow) => {
                if (didFollow) onPreload();
                goTo("outro");
              }}
              onBack={back}
              expectedPubkey={expectedPubkey}
            />
          )}

          {step === "outro" && <OutroStep onComplete={onComplete} />}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Signup steps: Keygen, Download, Profile
// ---------------------------------------------------------------------------

function KeygenStep({ onGenerate }: { onGenerate: () => void }) {
  return (
    <div className="flex flex-col items-center text-center gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <DittoLogo size={80} />

      <div className="space-y-3">
        <h1 className="text-2xl font-bold tracking-tight">
          <FormattedMessage id="onboarding.keygen.title" defaultMessage="Create your account" />
        </h1>
        <p className="text-muted-foreground text-sm leading-relaxed max-w-xs mx-auto">
          <FormattedMessage
            id="onboarding.keygen.description"
            defaultMessage="It's on Nostr, so it belongs to you, not a company. Use it in other apps, and nobody can take it away."
          />
        </p>
      </div>

      <Button
        size="lg"
        className="w-full max-w-xs gap-2 rounded-full h-12"
        onClick={onGenerate}
      >
        <FormattedMessage id="onboarding.keygen.generate" defaultMessage="Create account" />
        <ChevronRight className="w-4 h-4" />
      </Button>
    </div>
  );
}

function DownloadStep({
  nsec,
  onContinue,
}: {
  nsec: string;
  onContinue: () => Promise<void> | void;
}) {
  const intl = useIntl();
  const { config } = useAppContext();
  const [showKey, setShowKey] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Wrap the continue handler in an in-flight guard so rapid double-taps
  // don't trigger multiple credential prompts. `finally` guarantees the
  // button is re-enabled even if the handler throws, so users can never
  // get stuck on a disabled button.
  const handleClick = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await onContinue();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-right-4 duration-400">
      <div className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight">
          <FormattedMessage id="onboarding.download.title" defaultMessage="Your secret key" />
        </h2>
        <p className="text-sm text-muted-foreground">
          <FormattedMessage
            id="onboarding.download.description"
            defaultMessage="This secret key controls your account on {appName}. You'll need it to log in later. Without it, you'll lose your account."
            values={{ appName: config.appName }}
          />
        </p>
      </div>

      <div className="relative">
        <Input
          type={showKey ? "text" : "password"}
          value={nsec}
          readOnly
          onFocus={(e) => e.currentTarget.select()}
          onClick={(e) => e.currentTarget.select()}
          className="pr-10 font-mono text-base md:text-sm"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute right-0 top-0 h-full px-3 can-hover:bg-transparent"
          onClick={() => setShowKey(!showKey)}
          aria-label={showKey
            ? intl.formatMessage({ id: 'onboarding.download.hideKey', defaultMessage: 'Hide key' })
            : intl.formatMessage({ id: 'onboarding.download.showKey', defaultMessage: 'Show key' })}
        >
          {showKey ? (
            <EyeOff className="h-4 w-4 text-muted-foreground" />
          ) : (
            <Eye className="h-4 w-4 text-muted-foreground" />
          )}
        </Button>
      </div>

      {showKey && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/20 rounded-lg border border-amber-200 dark:border-amber-800 animate-in fade-in slide-in-from-top-1 duration-200">
          <p className="text-xs text-amber-900 dark:text-amber-300">
            <FormattedMessage
              id="onboarding.download.warning"
              defaultMessage="NEVER share your secret key with anyone. Avoid screenshotting your key or pasting it anywhere except a password manager. If shared, others will be able to access your account."
            />{" "}
            <a
              href="https://soapbox.pub/blog/managing-nostr-keys/"
              onClick={(e) => {
                e.preventDefault();
                openUrl("https://soapbox.pub/blog/managing-nostr-keys/");
              }}
              className="underline underline-offset-2 hover:no-underline"
            >
              <FormattedMessage id="onboarding.download.learnMore" defaultMessage="Learn more" />
            </a>
          </p>
        </div>
      )}

      <Button
        size="lg"
        className="w-full gap-2 rounded-full h-12"
        onClick={handleClick}
        disabled={isSaving}
      >
        {isSaving ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" /> <FormattedMessage id="onboarding.saving" defaultMessage="Saving…" />
          </>
        ) : (
          <>
            <Download className="w-4 h-4" /> <FormattedMessage id="onboarding.download.save" defaultMessage="Save Key" />
          </>
        )}
      </Button>
    </div>
  );
}

function ProfileStep({
  onNext,
  expectedPubkey,
}: {
  onNext: () => void;
  /**
   * Hex pubkey of the just-generated signup key. When set, the publish
   * handler refuses to publish kind 0 unless the active signer matches —
   * a defensive guard against signing with a previously logged-in user's
   * key and overwriting their profile metadata.
   */
  expectedPubkey?: string;
}) {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const { mutateAsync: publishEvent, isPending: isPublishing } =
    useNostrPublish();
  const { prepare: prepareProfileImage, upload: uploadProfileImage, isPreparing, isPending: isUploading } = useUploadProfileImage();
  // imeta for every picture/banner uploaded here, offered to the kind 0 on publish.
  const uploadedImeta = useRef<string[][]>([]);
  const pickInputRef = useRef<HTMLInputElement>(null);
  const pendingField = useRef<"picture" | "banner">("picture");

  const [profileData, setProfileData] = useState<Partial<NostrMetadata>>({
    name: "",
    about: "",
    picture: "",
    banner: "",
    website: "",
    shape: "",
  });
  const [cropState, setCropState] = useState<{
    imageSrc: string;
    aspect: number;
    field: "picture" | "banner";
  } | null>(null);

  const handlePickImage = useCallback((field: "picture" | "banner") => {
    pendingField.current = field;
    pickInputRef.current?.click();
  }, []);

  const uploadImage = useCallback(
    async (file: File, field: "picture" | "banner") => {
      try {
        const { url, imeta } = await uploadProfileImage(file);
        uploadedImeta.current.unshift(imeta);
        setProfileData((prev) => ({ ...prev, [field]: url }));
      } catch (error) {
        console.error('Failed to upload image:', error);
        toast({
          title: intl.formatMessage({ id: 'settings.profile.uploadFailed', defaultMessage: 'Upload failed' }),
          description: describeUploadError(intl, error) ?? intl.formatMessage({ id: 'settings.profile.uploadFailedDescription', defaultMessage: 'Please try again.' }),
          duration: UPLOAD_ERROR_TOAST_MS,
          variant: "destructive",
        });
      }
    },
    [uploadProfileImage, intl],
  );

  const handleFileChosen = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const picked = e.target.files?.[0];
      if (!picked) return;
      e.target.value = "";
      const field = pendingField.current;
      const file = await prepareProfileImage(picked);
      if (!file) return;

      // GIFs are cropped frame by frame. Other animated images (APNG, animated
      // WebP) would be flattened by the crop canvas; upload them as-is.
      const head = new Uint8Array(await file.slice(0, METADATA_SCAN_BYTES).arrayBuffer());
      if (!isGifBytes(head) && isAnimatedImage(file.type, head)) {
        await uploadImage(file, field);
        return;
      }

      setCropState({
        imageSrc: URL.createObjectURL(file),
        aspect: field === "picture" ? 1 : 3,
        field,
      });
    },
    [prepareProfileImage, uploadImage],
  );

  const handleCropConfirm = useCallback(
    async (blob: Blob) => {
      if (!cropState) return;
      const { field, imageSrc } = cropState;
      URL.revokeObjectURL(imageSrc);
      setCropState(null);
      const gif = blob.type === "image/gif";
      const file = new File([blob], `${field}.${gif ? "gif" : "jpg"}`, { type: gif ? "image/gif" : "image/jpeg" });
      await uploadImage(file, field);
    },
    [cropState, uploadImage],
  );

  const handleCropCancel = useCallback(() => {
    if (cropState) URL.revokeObjectURL(cropState.imageSrc);
    setCropState(null);
  }, [cropState]);

  const handlePublishProfile = useCallback(async () => {
    if (!user) return;

    // Defensive guard: when this is the signup flow, only publish kind 0 if
    // the active signer matches the freshly generated key. If the
    // auto-switch in useLoginActions ever fails to promote the new login,
    // publishing here would sign with the *previous* user's signer and
    // overwrite their kind 0 metadata. Refuse rather than risk it.
    if (expectedPubkey && user.pubkey !== expectedPubkey) {
      toast({
        title: intl.formatMessage({ id: 'onboarding.profile.notSaved', defaultMessage: 'Profile not saved' }),
        description: intl.formatMessage({ id: 'onboarding.profile.notSavedDescription', defaultMessage: 'The new account is not active yet, so your profile was not published (this prevents overwriting another account). You can update it later from settings.' }),
        variant: "destructive",
      });
      return;
    }

    const hasData = Object.values(profileData).some((v) => v);
    if (hasData) {
      try {
        // Build the outgoing metadata, stripping empty strings and validating shape.
        const { shape, ...rest } = profileData;
        const data: Record<string, unknown> = { ...rest };
        if (shape && isValidAvatarShape(shape)) {
          data.shape = shape;
        }
        for (const key in data) {
          if (data[key] === "") delete data[key];
        }
        await publishEvent({ kind: 0, content: JSON.stringify(data), tags: await completeProfileImetaTags(data, uploadedImeta.current) });
        queryClient.invalidateQueries({ queryKey: ["logins"] });
        queryClient.invalidateQueries({ queryKey: ["author", user.pubkey] });
      } catch {
        toast({
          title: intl.formatMessage({ id: 'onboarding.profile.failed', defaultMessage: 'Profile failed' }),
          description: intl.formatMessage({ id: 'onboarding.profile.failedDescription', defaultMessage: 'Your account was created but profile setup failed. You can update it later.' }),
          variant: "destructive",
        });
      }
    }
    onNext();
  }, [user, profileData, publishEvent, queryClient, onNext, expectedPubkey, intl]);

  return (
    <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-right-4 duration-400">
      <div className="flex items-center gap-4">
        <IntroImage src="/profile-intro.png" />
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight">
            <FormattedMessage id="onboarding.profile.title" defaultMessage="Set up your profile" />
          </h2>
          <p className="text-sm text-muted-foreground">
            <FormattedMessage id="onboarding.profile.description" defaultMessage="Tell people a bit about yourself. You can always change this later." />
          </p>
        </div>
      </div>

      <input
        ref={pickInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChosen}
      />
      {cropState && (
        <Suspense fallback={null}>
          <ImageCropDialog
            open
            imageSrc={cropState.imageSrc}
            aspect={cropState.aspect}
            title={
              cropState.field === "picture"
                ? intl.formatMessage({ id: 'settings.profile.cropPictureTitle', defaultMessage: 'Crop Profile Picture' })
                : intl.formatMessage({ id: 'settings.profile.cropBannerTitle', defaultMessage: 'Crop Banner' })
            }
            onCancel={handleCropCancel}
            onCrop={handleCropConfirm}
          />
        </Suspense>
      )}

      <div className={cn(isPublishing && "opacity-50 pointer-events-none")}>
        <ProfileCard
          metadata={profileData}
          onChange={(patch) =>
            setProfileData((prev) => ({ ...prev, ...patch }))
          }
          onPickImage={handlePickImage}
          onAvatarShape={(shape) =>
            setProfileData((prev) => ({ ...prev, shape }))
          }
          showNip05={false}
        />
      </div>

      {isUploading && (
        <UploadStatus preparing={isPreparing} />
      )}

      <Button
        onClick={handlePublishProfile}
        className="w-full rounded-full h-11 gap-1.5"
        disabled={isPublishing || isUploading}
      >
        {isPublishing ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" /> <FormattedMessage id="onboarding.saving" defaultMessage="Saving…" />
          </>
        ) : (
          <>
            <FormattedMessage id="onboarding.continue" defaultMessage="Continue" /> <ChevronRight className="w-4 h-4" />
          </>
        )}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Settings steps
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Outro Step
// ---------------------------------------------------------------------------

function OutroStep({ onComplete }: { onComplete: () => void }) {
  return (
    <div className="flex flex-col items-center text-center gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="relative">
        <DittoLogo size={72} />
        <div className="absolute -bottom-1 -right-1 bg-primary/10 rounded-full p-1.5">
          <Heart className="w-5 h-5 text-primary fill-primary" />
        </div>
      </div>

      <div className="space-y-3 max-w-xs">
        <h2 className="text-2xl font-bold tracking-tight">
          <FormattedMessage id="onboarding.outro.title" defaultMessage="You're all set" />
        </h2>
        <p className="text-muted-foreground text-sm leading-relaxed">
          <FormattedMessage
            id="onboarding.outro.description"
            defaultMessage="That's it! Go find something wonderful, share something fun, and make yourself at home."
          />
        </p>
      </div>

      <Button
        size="lg"
        className="w-full max-w-xs gap-2 rounded-full h-12"
        onClick={onComplete}
      >
        <FormattedMessage id="onboarding.outro.go" defaultMessage="Let's go" />
        <ChevronRight className="w-4 h-4" />
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared nav buttons
// ---------------------------------------------------------------------------

function _StepNav({
  onBack,
  onNext,
  nextLabel,
}: {
  onBack: () => void;
  onNext: () => void;
  nextLabel?: string;
}) {
  return (
    <div className="flex gap-3">
      <Button
        variant="ghost"
        onClick={onBack}
        className="flex-1 rounded-full h-11"
      >
        <FormattedMessage id="onboarding.back" defaultMessage="Back" />
      </Button>
      <Button onClick={onNext} className="flex-1 rounded-full h-11 gap-1.5">
        {nextLabel ?? <FormattedMessage id="onboarding.continue" defaultMessage="Continue" />}
        <ChevronRight className="w-4 h-4" />
      </Button>
    </div>
  );
}
