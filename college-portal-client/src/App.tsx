import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams, useLocation, useSearchParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppAppearanceProvider } from './context/AppAppearanceContext';
import { NotificationsProvider } from './context/NotificationsContext';
import { Layout, AuthLayout } from './components/layout/Layout';
import { PageFallback } from './components/layout/PageFallback';
import { InstallPrompt } from './components/layout/InstallPrompt';
import { SecretTerminal } from './components/ambient/SecretTerminal';
import { DiaryRequiredNotice } from './components/DiaryRequiredNotice';
import { Toaster } from 'sonner';

// Routes are split per page so the initial bundle only carries the shell and
// the current page. Chunks are prefetched while the browser is idle, which
// makes the first visit to each page feel instant without bloating startup.
const loadLoginPage = () => import('./pages/auth/LoginPage').then(m => ({ default: m.LoginPage }));
const loadWelcomePage = () => import('./pages/auth/WelcomePage').then(m => ({ default: m.WelcomePage }));
const loadCompleteProfilePage = () => import('./pages/auth/CompleteProfilePage').then(m => ({ default: m.CompleteProfilePage }));
const loadClaimPrimaryAdminPage = () => import('./pages/auth/ClaimPrimaryAdminPage').then(m => ({ default: m.ClaimPrimaryAdminPage }));
const loadHomePage = () => import('./pages/home/HomePage').then(m => ({ default: m.HomePage }));
const loadSchedulePage = () => import('./pages/schedule/SchedulePage').then(m => ({ default: m.SchedulePage }));
const loadGradesPage = () => import('./pages/grades/GradesPage').then(m => ({ default: m.GradesPage }));
const loadNewsPage = () => import('./pages/news/NewsPage').then(m => ({ default: m.NewsPage }));
const loadAdminPage = () => import('./pages/admin/AdminPage').then(m => ({ default: m.AdminPage }));
const loadProfilePage = () => import('./pages/profile/ProfilePage').then(m => ({ default: m.ProfilePage }));
const loadPublicProfilePage = () => import('./pages/profile/PublicProfilePage').then(m => ({ default: m.PublicProfilePage }));
const loadReferralLandingPage = () => import('./pages/referrals/ReferralLandingPage').then(m => ({ default: m.ReferralLandingPage }));
const loadClubsPage = () => import('./pages/clubs/ClubsPage').then(m => ({ default: m.ClubsPage }));
const loadClubDetailPage = () => import('./pages/clubs/ClubDetailPage').then(m => ({ default: m.ClubDetailPage }));
const loadChatsPage = () => import('./pages/chats/ChatsPage').then(m => ({ default: m.ChatsPage }));
const loadChatDetailPage = () => import('./pages/chats/ChatDetailPage').then(m => ({ default: m.ChatDetailPage }));
const loadSharePage = () => import('./pages/chats/SharePage').then(m => ({ default: m.SharePage }));
const loadCollegeInfoPage = () => import('./pages/college/CollegeInfoPage').then(m => ({ default: m.CollegeInfoPage }));
const loadCollegeMapPage = () => import('./pages/college/CollegeMapPage').then(m => ({ default: m.CollegeMapPage }));
const loadCollegeConstantsPage = () => import('./pages/college/CollegeConstantsPage').then(m => ({ default: m.CollegeConstantsPage }));
const loadGamesPage = () => import('./pages/games/GamesPage').then(m => ({ default: m.GamesPage }));
const loadKnowledgeBasePage = () => import('./pages/knowledge/KnowledgeBasePage').then(m => ({ default: m.KnowledgeBasePage }));
const MarketPage = lazy(() => import('./pages/market/MarketPage').then(m => ({ default: m.MarketPage })));
const MarketListingPage = lazy(() => import('./pages/market/MarketListingPage').then(m => ({ default: m.MarketListingPage })));
const MarketListingFormPage = lazy(() => import('./pages/market/MarketListingFormPage').then(m => ({ default: m.MarketListingFormPage })));
const loadEscapeGamePage = () => import('./pages/games/escape/EscapeGamePage');
const loadWord404Page = () => import('./pages/games/word404/Word404Page');
const loadConnect4Page = () => import('./pages/games/connect4/Connect4Page');
const loadDoomPage = () => import('./pages/games/doom/DoomPage');

const LoginPage = lazy(loadLoginPage);
const WelcomePage = lazy(loadWelcomePage);
const CompleteProfilePage = lazy(loadCompleteProfilePage);
const ClaimPrimaryAdminPage = lazy(loadClaimPrimaryAdminPage);
const HomePage = lazy(loadHomePage);
const SchedulePage = lazy(loadSchedulePage);
const GradesPage = lazy(loadGradesPage);
const NewsPage = lazy(loadNewsPage);
const AdminPage = lazy(loadAdminPage);
const ProfilePage = lazy(loadProfilePage);
const PublicProfilePage = lazy(loadPublicProfilePage);
const ReferralLandingPage = lazy(loadReferralLandingPage);
const ClubsPage = lazy(loadClubsPage);
const ClubDetailPage = lazy(loadClubDetailPage);
const ChatsPage = lazy(loadChatsPage);
const ChatDetailPage = lazy(loadChatDetailPage);
const CapAgentPage = lazy(() => import('./pages/chats/CapAgentPage'));
const SharePage = lazy(loadSharePage);
const CollegeInfoPage = lazy(loadCollegeInfoPage);
const CollegeMapPage = lazy(loadCollegeMapPage);
const CollegeConstantsPage = lazy(loadCollegeConstantsPage);
const GamesPage = lazy(loadGamesPage);
const KnowledgeBasePage = lazy(loadKnowledgeBasePage);
const EscapeGamePage = lazy(loadEscapeGamePage);
const Word404Page = lazy(loadWord404Page);
const Connect4Page = lazy(loadConnect4Page);
const SpaceCombatPage = lazy(() => import('./pages/games/space-combat/SpaceCombatPage'));
const DoomPage = lazy(loadDoomPage);

// The heavy game engine loads on demand only, everything else is warmed up.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({ children, allowedRoles }: { children: React.ReactNode; allowedRoles?: ('Student' | 'Admin')[] }) {
  const { user, isLoading, isAuthenticated } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary-500 border-t-transparent" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/welcome" replace />;
  }

  if (user?.requiresProfileSetup && location.pathname !== '/complete-profile') {
    return <Navigate to="/complete-profile" replace />;
  }

  if (allowedRoles && user && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading, isAuthenticated, hasAnyPermission } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary-500 border-t-transparent" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/welcome" replace />;
  }

  // Full admins and users with at least one granted admin right may enter.
  if (user && user.role !== 'Admin' && !hasAnyPermission) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary-500 border-t-transparent" />
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={user?.requiresProfileSetup ? '/complete-profile' : '/'} replace />;
  }

  return <>{children}</>;
}

function UserProfileRoute() {
  const { userId } = useParams<{ userId: string }>();
  const { user } = useAuth();

  // Administrators keep the full management view; everyone else sees the
  // contact-free public profile.
  if (userId && user && user.role !== 'Admin') {
    return <PublicProfilePage userId={userId} />;
  }

  return <ProfilePage />;
}

/** Старый адрес страницы предмета → /grades с тем же выбранным предметом. */
function GradesSubjectRedirect() {
  const [searchParams] = useSearchParams();
  const subject = searchParams.get('subject');
  return <Navigate to={subject ? `/grades?subject=${encodeURIComponent(subject)}` : '/grades'} replace />;
}

/** Кружки открываются как обычный чат: старый адрес /clubs/:id → панель чатов. */
function ClubChatRedirect() {
  const { clubId } = useParams<{ clubId: string }>();
  const [searchParams] = useSearchParams();
  const invite = searchParams.get('invite');
  sessionStorage.setItem('chats-page:tab', 'clubs');
  const target = clubId ? `/chats/club/${clubId}${invite ? `?invite=${encodeURIComponent(invite)}` : ''}` : '/chats';
  return <Navigate to={target} replace />;
}

/**
 * Раннер «Побег от Физики / 1С» доступен только пользователям с привязанным
 * электронным дневником: он подтверждает статус студента колледжа, а рейтинг
 * игры ведётся среди реальных студентов. Администратору вход не требуется.
 */
function DiaryGate({ children, title, text }: { children: React.ReactNode; title: string; text: string }) {
  const { user } = useAuth();
  if (user && ((user.studentProfile?.externalStudentId ?? 0) > 0 || user.role === 'Admin')) return <>{children}</>;
  return (
    <div className="max-w-xl mx-auto">
      <DiaryRequiredNotice title={title} text={text} />
    </div>
  );
}

function AppRoutes() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
      <Route path="/login" element={
        <PublicRoute>
          <AuthLayout>
            <LoginPage />
          </AuthLayout>
        </PublicRoute>
      } />

      <Route path="/welcome" element={
        <PublicRoute>
          <WelcomePage />
        </PublicRoute>
      } />

      {/* Публичная реферальная ссылка: код сохраняется и применяется после входа. */}
      <Route path="/r/:code" element={<ReferralLandingPage />} />

      <Route path="/complete-profile" element={
        <ProtectedRoute>
          <CompleteProfilePage />
        </ProtectedRoute>
      } />

      <Route element={
        <ProtectedRoute>
          <Layout />
        </ProtectedRoute>
      }>
        <Route index element={<HomePage />} />
        <Route path="schedule" element={<SchedulePage />} />
        <Route path="grades" element={<GradesPage />} />
        {/* Старый адрес страницы предмета: выбор предмета живёт внутри /grades. */}
        <Route path="grades/subject" element={<GradesSubjectRedirect />} />
        {/* Объединённая страница оценок/успеваемости; старый alias остаётся. */}
        <Route path="performance" element={<Navigate to="/grades" replace />} />
        <Route path="news" element={<NewsPage />} />
        <Route path="knowledge" element={<KnowledgeBasePage />} />
        <Route path="market" element={<MarketPage />} />
        <Route path="market/new" element={<MarketListingFormPage />} />
        <Route path="market/:listingId" element={<MarketListingPage />} />
        <Route path="market/:listingId/edit" element={<MarketListingFormPage />} />
        <Route path="clubs" element={<ClubsPage />} />
        {/* Старый адрес кружка: чат кружка живёт внутри вкладки чатов. */}
        <Route path="clubs/:clubId" element={<ClubChatRedirect />} />
        <Route path="chats" element={<ChatsPage />}>
          <Route path="agent" element={<CapAgentPage />} />
          <Route path=":chatId" element={<ChatDetailPage />} />
          {/* Кружок в той же правой панели: слева список, справа чат. */}
          <Route path="club/:clubId" element={<ClubDetailPage />} />
        </Route>
        {/* Android «Поделиться → KKEP.ka» (manifest share_target) приёмник */}
        <Route path="share" element={<SharePage />} />
        <Route path="games" element={<GamesPage />} />
        <Route path="games/escape" element={
          <DiaryGate
            title="Игры — только для студентов"
            text="Чтобы играть, привяжите электронный дневник в профиле. Он нужен, чтобы мы могли проверить, что вы студент колледжа: рейтинг игры ведётся среди реальных студентов."
          >
            <EscapeGamePage />
          </DiaryGate>
        } />
        <Route path="games/word404" element={<Word404Page />} />
        <Route path="games/connect4" element={<Connect4Page />} />
        <Route path="games/space-combat" element={<SpaceCombatPage />} />
        <Route path="games/doom" element={<DoomPage />} />
        <Route path="college-info" element={<CollegeInfoPage />} />
        <Route path="college-info/map" element={<CollegeMapPage />} />
        <Route path="college-info/constants" element={<CollegeConstantsPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="users/:userId" element={<UserProfileRoute />} />
        <Route path="admin" element={
          <AdminRoute>
            <AdminPage />
          </AdminRoute>
        } />
      </Route>

      <Route path="YesIAmAdmin" element={
        <ProtectedRoute>
          <ClaimPrimaryAdminPage />
        </ProtectedRoute>
      } />

      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Toaster position="top-right" richColors closeButton />
      <InstallPrompt />
      <BrowserRouter>
        <AuthProvider>
          <AppAppearanceProvider>
            <NotificationsProvider>
              {/* Пасхалка: терминал по клавише ~ — доступен везде в портале */}
              <SecretTerminal />
              <AppRoutes />
            </NotificationsProvider>
          </AppAppearanceProvider>
        </AuthProvider>
        <ReactQueryDevtools initialIsOpen={false} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
