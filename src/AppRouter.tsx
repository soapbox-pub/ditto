import { lazy, Suspense, useState } from "react";
import { Navigate, Route, Routes, unstable_HistoryRouter as HistoryRouter } from "react-router-dom";
import { useIntl } from "react-intl";
import { Box } from "lucide-react";
import { AnkhHost } from "@/ankh/components/AnkhHost";
import { useAnkhUser, useFrontProtocol } from "@/ankh/hooks/useAnkh";
import { personPath } from "@/ankh/lib/paths";
import { AudioNavigationGuard } from "@/components/AudioNavigationGuard";
import { BackButtonHandler } from "@/components/BackButtonHandler";
import { DeepLinkHandler } from "@/components/DeepLinkHandler";
import { LaunchQueueHandler } from "@/components/LaunchQueueHandler";
import { NativeNavHandler } from "@/components/NativeNavHandler";
import { HighlightSelectionButton } from "@/components/HighlightSelectionButton";
import { ThemePreviewBar } from "@/components/ThemePreviewBar";
import { MinimizedAudioBar } from "@/components/MinimizedAudioBar";
import { AudioPlayerProvider } from "@/contexts/AudioPlayerContext";
import { BlobbiActionsProvider } from "@/blobbi/companion/interaction/BlobbiActionsProvider";
import { sidebarItemIcon } from "@/lib/sidebarItems";
import { Toaster } from "./components/ui/toaster";
import { MainLayout } from "./components/MainLayout";
import { RoutePreloader } from "./components/RoutePreloader";
import { ScrollToTop } from "./components/ScrollToTop";
import { StreakStartedDialog } from "./components/StreakStartedDialog";
import { KeySafetyReminder, LogoutGuard } from "./components/auth/KeySafetyGuards";
import { VersionCheck } from "./components/VersionCheck";
import { useCurrentUserProfile } from "./hooks/useCurrentUser";
import { useProfileUrl } from "./hooks/useProfileUrl";
import { getExtraKindDef, getSectionKinds } from "./lib/extraKinds";
import { lazyWithPreload } from "./lib/lazyWithPreload";
import { createPushTransitionHistory } from "./lib/pushTransition";
import { PageRoutesContext } from "./contexts/PageUnderlayContext";

// Critical-path pages: eagerly loaded (landing + fallback)
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import { BlobbiCompanionGate } from "@/components/BlobbiCompanionGate";

// Lazy-loaded compose modal (pulls in emoji-mart ~620K)
const ReplyComposeModal = lazy(() => import("@/components/ReplyComposeModal").then(m => ({ default: m.ReplyComposeModal })));

// Lazy-loaded emoji packs page (Discover + My Packs tabs)
const EmojiPacksPage = lazy(() => import("./pages/EmojiPacksPage").then(m => ({ default: m.EmojiPacksPage })));

// HomePage eagerly imported all page components; now lazy-loaded
const WelcomeLabPage = lazy(() => import("./pages/WelcomeLabPage").then(m => ({ default: m.WelcomeLabPage })));
const HomePage = lazy(() => import("./pages/HomePage").then(m => ({ default: m.HomePage })));

// All other pages: code-split via React.lazy
const AdvancedSettingsPage = lazy(() => import("./pages/AdvancedSettingsPage").then(m => ({ default: m.AdvancedSettingsPage })));
const AIChatPage = lazy(() => import("./pages/AIChatPage").then(m => ({ default: m.AIChatPage })));
const AnkhPage = lazyWithPreload(() => import("./ankh/pages/AnkhPage").then(m => ({ default: m.AnkhPage })));
const AnkhKindsPage = lazy(() => import("./ankh/pages/AnkhKindsPage").then(m => ({ default: m.AnkhKindsPage })));
const AnkhKindPage = lazy(() => import("./ankh/pages/AnkhKindsPage").then(m => ({ default: m.AnkhKindPage })));
const AnkhSettingsPage = lazy(() => import("./ankh/pages/AnkhSettingsPage").then(m => ({ default: m.AnkhSettingsPage })));
const ArchivePage = lazy(() => import("./pages/ArchivePage").then(m => ({ default: m.ArchivePage })));
const ArticleEditorPage = lazy(() => import("./pages/ArticleEditorPage").then(m => ({ default: m.ArticleEditorPage })));
const BadgesPage = lazy(() => import("./pages/BadgesPage").then(m => ({ default: m.BadgesPage })));
const BlobbiPage = lazy(() => import("./pages/BlobbiPage").then(m => ({ default: m.BlobbiPage })));
const BlueskyPage = lazy(() => import("./pages/BlueskyPage").then(m => ({ default: m.BlueskyPage })));
const PeopleListsPage = lazy(() => import("./pages/PeopleListsPage").then(m => ({ default: m.PeopleListsPage })));
const BookmarksPage = lazy(() => import("./pages/BookmarksPage").then(m => ({ default: m.BookmarksPage })));
const BooksPage = lazy(() => import("./pages/BooksPage").then(m => ({ default: m.BooksPage })));
const ChangelogPage = lazy(() => import("./pages/ChangelogPage").then(m => ({ default: m.ChangelogPage })));
const ClientFeedPage = lazy(() => import("./pages/ClientFeedPage").then(m => ({ default: m.ClientFeedPage })));
const ContentPage = lazy(() => import("./pages/ContentPage").then(m => ({ default: m.ContentPage })));
const PersonalizePage = lazy(() => import("./pages/PersonalizePage").then(m => ({ default: m.PersonalizePage })));
const ContentSettingsPage = lazy(() => import("./pages/ContentSettingsPage").then(m => ({ default: m.ContentSettingsPage })));
const CSAEPolicyPage = lazy(() => import("./pages/CSAEPolicyPage").then(m => ({ default: m.CSAEPolicyPage })));
const DataSettingsPage = lazy(() => import("./pages/DataSettingsPage").then(m => ({ default: m.DataSettingsPage })));
const DomainFeedPage = lazy(() => import("./pages/DomainFeedPage").then(m => ({ default: m.DomainFeedPage })));
const EventsFeedPage = lazy(() => import("./pages/EventsFeedPage").then(m => ({ default: m.EventsFeedPage })));
const ExternalContentPage = lazy(() => import("./pages/ExternalContentPage").then(m => ({ default: m.ExternalContentPage })));
const GeotagPage = lazy(() => import("./pages/GeotagPage").then(m => ({ default: m.GeotagPage })));
const HashtagPage = lazy(() => import("./pages/HashtagPage").then(m => ({ default: m.HashtagPage })));
const HelpPage = lazy(() => import("./pages/HelpPage").then(m => ({ default: m.HelpPage })));
const ArticlesPage = lazy(() => import("./pages/ArticlesPage").then(m => ({ default: m.ArticlesPage })));
const KindFeedPage = lazy(() => import("./pages/KindFeedPage").then(m => ({ default: m.KindFeedPage })));
const LetterComposePage = lazy(() => import("./pages/LetterComposePage").then(m => ({ default: m.LetterComposePage })));
const LetterPreferencesPage = lazy(() => import("./pages/LetterPreferencesPage").then(m => ({ default: m.LetterPreferencesPage })));
const LettersPage = lazy(() => import("./pages/LettersPage").then(m => ({ default: m.LettersPage })));
const MagicSettingsPage = lazy(() => import("./pages/MagicSettingsPage").then(m => ({ default: m.MagicSettingsPage })));
const MemoryCardsPage = lazy(() => import("./pages/MemoryCardsPage").then(m => ({ default: m.MemoryCardsPage })));
const MusicPage = lazy(() => import("./pages/MusicPage").then(m => ({ default: m.MusicPage })));
const NetworkSettingsPage = lazy(() => import("./pages/NetworkSettingsPage").then(m => ({ default: m.NetworkSettingsPage })));
const NIP19Page = lazyWithPreload(() => import("./pages/NIP19Page").then(m => ({ default: m.NIP19Page })));
const NotificationSettings = lazy(() => import("./pages/NotificationSettings").then(m => ({ default: m.NotificationSettings })));
const NotificationsPage = lazyWithPreload(() => import("./pages/NotificationsPage").then(m => ({ default: m.NotificationsPage })));
const PhotosFeedPage = lazy(() => import("./pages/PhotosFeedPage").then(m => ({ default: m.PhotosFeedPage })));
const PodcastsFeedPage = lazy(() => import("./pages/PodcastsFeedPage").then(m => ({ default: m.PodcastsFeedPage })));
const PrivacyPolicyPage = lazy(() => import("./pages/PrivacyPolicyPage").then(m => ({ default: m.PrivacyPolicyPage })));
const ProtocolHandlerPage = lazy(() => import("./pages/ProtocolHandlerPage").then(m => ({ default: m.ProtocolHandlerPage })));
const ProfileSettings = lazy(() => import("./pages/ProfileSettings").then(m => ({ default: m.ProfileSettings })));
const RelayPage = lazy(() => import("./pages/RelayPage").then(m => ({ default: m.RelayPage })));
const SearchPage = lazyWithPreload(() => import("./pages/SearchPage").then(m => ({ default: m.SearchPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then(m => ({ default: m.SettingsPage })));
const SharePage = lazy(() => import("./pages/SharePage").then(m => ({ default: m.SharePage })));
const TarotPage = lazy(() => import("./pages/TarotPage").then(m => ({ default: m.TarotPage })));
const ThemesPage = lazy(() => import("./pages/ThemesPage").then(m => ({ default: m.ThemesPage })));
const Top8Page = lazy(() => import("./pages/Top8Page").then(m => ({ default: m.Top8Page })));
const TreasuresPage = lazy(() => import("./pages/TreasuresPage").then(m => ({ default: m.TreasuresPage })));
const QuizzesPage = lazy(() => import("./pages/QuizzesPage").then(m => ({ default: m.QuizzesPage })));
const CreateQuizPage = lazy(() => import("./pages/CreateQuizPage").then(m => ({ default: m.CreateQuizPage })));
const TrendsPage = lazy(() => import("./pages/TrendsPage").then(m => ({ default: m.TrendsPage })));
const UserListsPage = lazy(() => import("./pages/UserListsPage").then(m => ({ default: m.UserListsPage })));
const VideosFeedPage = lazy(() => import("./pages/VideosFeedPage").then(m => ({ default: m.VideosFeedPage })));
const VinesFeedPage = lazy(() => import("./pages/VinesFeedPage").then(m => ({ default: m.VinesFeedPage })));
const WalletPage = lazy(() => import("./pages/WalletPage").then(m => ({ default: m.WalletPage })));
const WalletSettingsPage = lazy(() => import("./pages/WalletSettingsPage").then(m => ({ default: m.WalletSettingsPage })));
const WebxdcFeedPage = lazy(() => import("./pages/WebxdcFeedPage").then(m => ({ default: m.WebxdcFeedPage })));
const WikipediaPage = lazy(() => import("./pages/WikipediaPage").then(m => ({ default: m.WikipediaPage })));
const WorldPage = lazy(() => import("./pages/WorldPage").then(m => ({ default: m.WorldPage })));
const RemoteLoginSuccessPage = lazy(() => import("./pages/RemoteLoginSuccessPage").then(m => ({ default: m.RemoteLoginSuccessPage })));

/**
 * Loaded once the app has settled, so the first tap on a post, a profile
 * (behind AnkhPage and NIP19Page) or a bottom-nav tab opens without a spinner.
 */
const ROUTE_PRELOADS = [AnkhPage.preload, NIP19Page.preload, NotificationsPage.preload, SearchPage.preload];

const pollsDef = getExtraKindDef("polls")!;
const colorsDef = getExtraKindDef("colors")!;
const decksDef = getExtraKindDef("decks")!;
const highlightsDef = getExtraKindDef("highlights")!;
const torrentsDef = getExtraKindDef("torrents")!;
const snoDef = getExtraKindDef("sno")!;
const ocarinaDef = getExtraKindDef("ocarina")!;

/** Polls feed page with a FAB that opens the compose modal (poll mode via + menu). */
function PollsFeedPage() {
  const [composeOpen, setComposeOpen] = useState(false);
  return (
    <>
      <KindFeedPage
        kind={pollsDef.kind}
        title={pollsDef.label}
        icon={sidebarItemIcon("polls", "size-5")}
        onFabClick={() => setComposeOpen(true)}
      />
      {composeOpen && (
        <Suspense fallback={null}>
          <ReplyComposeModal open={composeOpen} onOpenChange={setComposeOpen} initialMode="poll" />
        </Suspense>
      )}
    </>
  );
}

/** Redirects /profile to the user's own page: on Ankh, or their canonical Nostr profile URL (nip05 or npub). */
function ProfileRedirect() {
  const { user, metadata } = useCurrentUserProfile();
  const profileUrl = useProfileUrl(user?.pubkey ?? "", metadata);
  const { me, ready } = useAnkhUser();
  const front = useFrontProtocol();
  if (!ready) return null;
  if (me && front === "ankh") return <Navigate to={personPath(me)} replace />;
  if (!user) return <Navigate to="/" replace />;
  return <Navigate to={profileUrl} replace />;
}

export function AppRouter() {
  const intl = useIntl();
  // Forward navigations from the page slide in like a native push (see pushTransition).
  const [history] = useState(createPushTransitionHistory);

  // The app's routes, also rendered for the previous history entry under a
  // pushed page so a swipe back can drag it into view (see BackSwipe).
  const routes = (
    <>
      {import.meta.env.DEV && <Route path="/lab/welcome" element={<WelcomeLabPage />} />}

      {/* All routes share the persistent MainLayout (sidebar + nav) */}
      <Route element={<MainLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/feed" element={<Index />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/trends" element={<TrendsPage />} />
        <Route path="/profile" element={<ProfileRedirect />} />
         <Route path="/t/:tag" element={<HashtagPage />} />
         <Route path="/g/:geohash" element={<GeotagPage />} />
        <Route path="/feed/:domain" element={<DomainFeedPage />} />
        <Route path="/client/:name" element={<ClientFeedPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/settings/profile" element={<ProfileSettings />} />
        <Route path="/settings/feed" element={<ContentSettingsPage />} />
        <Route path="/settings/content" element={<ContentPage />} />
        <Route path="/settings/personalize" element={<PersonalizePage />} />
        <Route path="/settings/wallet" element={<WalletSettingsPage />} />
        <Route
          path="/settings/notifications"
          element={<NotificationSettings />}
        />
        <Route
          path="/settings/advanced"
          element={<AdvancedSettingsPage />}
        />
        <Route path="/settings/magic" element={<MagicSettingsPage />} />
        <Route path="/settings/ankh" element={<AnkhSettingsPage />} />
        {/* What's only about Ankh, and the old paths of its people and records, which are at the root now, below. */}
        <Route path="/ankh/kinds" element={<AnkhKindsPage />} />
        <Route path="/ankh/kinds/:name" element={<AnkhKindPage />} />
        <Route path="/ankh/*" element={<AnkhPage />} />
        <Route path="/settings/network" element={<NetworkSettingsPage />} />
        <Route path="/settings/data" element={<DataSettingsPage />} />
        <Route path="/lists" element={<UserListsPage />} />
        <Route path="/events" element={<EventsFeedPage />} />
        <Route path="/photos" element={<PhotosFeedPage />} />
        <Route path="/videos" element={<VideosFeedPage />} />
        {/* /streams redirects to /videos for backward compatibility */}
        <Route
          path="/streams"
          element={<Navigate to="/videos" replace />}
        />
        <Route path="/shorts" element={<VinesFeedPage />} />
        {/* /vines and /divines redirect to /shorts for backward compatibility */}
        <Route path="/vines" element={<Navigate to="/shorts" replace />} />
        <Route path="/divines" element={<Navigate to="/shorts" replace />} />
        <Route path="/music" element={<MusicPage />} />
        <Route path="/podcasts" element={<PodcastsFeedPage />} />
        <Route path="/polls" element={<PollsFeedPage />} />
        <Route path="/tarot" element={<TarotPage />} />
        <Route path="/treasures" element={<TreasuresPage />} />
        <Route path="/quizzes" element={<QuizzesPage />} />
        <Route path="/quizzes/new" element={<CreateQuizPage />} />
        <Route path="/memory-cards" element={<MemoryCardsPage />} />
        <Route path="/memory-cards/:npub" element={<MemoryCardsPage />} />
        <Route path="/memory-cards/:npub/:cardId" element={<MemoryCardsPage />} />
        <Route
          path="/colors"
          element={
            <KindFeedPage
              kind={colorsDef.kind}
              title={colorsDef.label}
              icon={sidebarItemIcon("colors", "size-5")}
            />
          }
        />
        <Route path="/packs" element={<PeopleListsPage />} />
        <Route path="/webxdc" element={<WebxdcFeedPage />} />
        <Route path="/articles/new" element={<ArticleEditorPage />} />
        <Route path="/articles/edit/:slug" element={<ArticleEditorPage />} />
        <Route path="/articles" element={<ArticlesPage />} />
        <Route
          path="/highlights"
          element={
            <KindFeedPage
              kind={highlightsDef.kind}
              title={highlightsDef.label}
              icon={sidebarItemIcon("highlights", "size-5")}
              showFAB={false}
            />
          }
        />
        <Route
          path="/torrents"
          element={
            <KindFeedPage
              kind={torrentsDef.kind}
              title={torrentsDef.label}
              icon={sidebarItemIcon("torrents", "size-5")}
              showFAB={false}
            />
          }
        />
        <Route
          path="/decks"
          element={
            <KindFeedPage
              kind={decksDef.kind}
              title={decksDef.label}
              icon={sidebarItemIcon("decks", "size-5")}
            />
          }
        />
        <Route
          path="/ocarina"
          element={
            <KindFeedPage
              kind={ocarinaDef.kind}
              title={ocarinaDef.label}
              icon={sidebarItemIcon("ocarina", "size-5")}
              showFAB={false}
            />
          }
        />
        <Route
          path="/objects"
          element={
            <KindFeedPage
              kind={snoDef.kind}
              title={snoDef.label}
              kindDef={snoDef}
              icon={<Box className="size-5" />}
              showFAB={false}
            />
          }
        />
        <Route path="/emojis" element={<EmojiPacksPage />} />
        <Route
          path="/development"
          element={
            <KindFeedPage
              kind={getSectionKinds("development")}
              title={intl.formatMessage({ id: "appRouter.development", defaultMessage: "Development" })}
              feedId="development"
              icon={sidebarItemIcon("development", "size-5")}
              showFAB={false}
            />
          }
        />
        <Route path="/themes" element={<ThemesPage />} />
        <Route path="/wallet" element={<WalletPage />} />
        <Route path="/bookmarks" element={<BookmarksPage />} />
        <Route path="/top-8" element={<Top8Page />} />
        <Route path="/ai-chat" element={<AIChatPage />} />
        <Route path="/blobbi" element={<BlobbiPage />} />
        <Route path="/world" element={<WorldPage />} />
        <Route path="/badges" element={<BadgesPage />} />
        <Route path="/books" element={<BooksPage />} />
        <Route path="/archive" element={<ArchivePage />} />
        <Route path="/bluesky" element={<BlueskyPage />} />
        <Route path="/wikipedia" element={<WikipediaPage />} />
        <Route path="/letters" element={<LettersPage />} />
        <Route path="/letters/compose" element={<LetterComposePage />} />
        <Route path="/settings/letters" element={<LetterPreferencesPage />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/safety" element={<CSAEPolicyPage />} />
        <Route path="/changelog" element={<ChangelogPage />} />
        <Route path="/r/*" element={<RelayPage />} />
        <Route
          path="/settings/lists"
          element={<Navigate to="/lists" replace />}
        />
        <Route path="/i/*" element={<ExternalContentPage />} />

        {/* Landing route for content shared into Ditto from another app's
            Share button (Android share targets). */}
        <Route path="/share" element={<SharePage />} />

        {/* Landing route for the web manifest's `bitcoin:`, `monero:`,
            and `nostr:` protocol handlers. */}
        <Route path="/open" element={<ProtocolHandlerPage />} />

        {/* Callback target for remote signers (e.g. Amber, Primal) after NIP-46 approval */}
        <Route path="/remoteloginsuccess" element={<RemoteLoginSuccessPage />} />
        {/* Deprecated auto-follow deep link: redirect home (route removed
            in 6e43342f because it published a kind 3 follow on mount). */}
        <Route path="/follow/:npub" element={<Navigate to="/" replace />} />
        {/* NIP-19 route for npub1, note1, naddr1, nevent1, nprofile1, and Ankh's people by their DIDs */}
        <Route path="/:nip19" element={<NIP19Page />} />
        {/* Ankh's records: /<did>/<id> and /<did>/<kind>/<slot>. Not found if it doesn't start with a DID. */}
        <Route path="/:did/:id" element={<AnkhPage />} />
        <Route path="/:did/:kind/:slot" element={<AnkhPage />} />
        {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
        <Route path="*" element={<NotFound />} />
      </Route>
    </>
  );

  return (
    <AudioPlayerProvider>
      {/* useTransitions={false} restores react-router v6's synchronous
          navigation. v7 defaults to wrapping every navigation in
          React.startTransition, which keeps the *previous* page on screen
          until the next route's render commits — so clicking a note left the
          feed frozen for the duration of PostDetailPage's render instead of
          swapping immediately. That regressed when react-router was bumped
          6 → 7 (npm audit fix). Opting out makes location updates a plain
          synchronous setState again: the route swaps on click, showing the
          detail route (or its Suspense skeleton) immediately. */}
      <HistoryRouter history={history} useTransitions={false}>
        <Toaster />
        <VersionCheck />
        <MinimizedAudioBar />
        <AudioNavigationGuard />
        <DeepLinkHandler />
        <LaunchQueueHandler />
        <NativeNavHandler />
        <BackButtonHandler />
        <ScrollToTop />
        <RoutePreloader preloads={ROUTE_PRELOADS} />
        <HighlightSelectionButton />
        <ThemePreviewBar />
        <StreakStartedDialog />
        <AnkhHost />
        <LogoutGuard />
        <KeySafetyReminder />
        <BlobbiActionsProvider>
          <BlobbiCompanionGate />
          <PageRoutesContext.Provider value={routes}>
            <Routes>{routes}</Routes>
          </PageRoutesContext.Provider>
        </BlobbiActionsProvider>
      </HistoryRouter>
    </AudioPlayerProvider>
  );
}
export default AppRouter;
