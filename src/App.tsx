import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Activity, AlertTriangle, RefreshCw } from 'lucide-react';
import { ClubProvider, useClub } from './context/ClubContext';
import { supabaseConfigError } from './lib/supabaseClient';
import { AuthScreen } from './components/auth/AuthScreen';
import { AppShell } from './components/layout/AppShell';
import { ToastContainer } from './components/common/ToastContainer';
import { DashboardPage } from './pages/DashboardPage';

const LiveMatchPage = lazy(() =>
  import('./pages/LiveMatchPage').then((m) => ({ default: m.LiveMatchPage })),
);
const PlayersPage = lazy(() =>
  import('./pages/PlayersPage').then((m) => ({ default: m.PlayersPage })),
);
const AvailabilityPage = lazy(() =>
  import('./pages/AvailabilityPage').then((m) => ({ default: m.AvailabilityPage })),
);
const MatchBuilderPage = lazy(() =>
  import('./pages/MatchBuilderPage').then((m) => ({ default: m.MatchBuilderPage })),
);
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
);
const ChemistryPage = lazy(() =>
  import('./pages/ChemistryPage').then((m) => ({ default: m.ChemistryPage })),
);
const AiCoachPage = lazy(() =>
  import('./pages/AiCoachPage').then((m) => ({ default: m.AiCoachPage })),
);
const LeaderboardsPage = lazy(() =>
  import('./pages/LeaderboardsPage').then((m) => ({ default: m.LeaderboardsPage })),
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

const PageLoader: React.FC = () => (
  <div className="py-20 flex flex-col items-center justify-center gap-3 text-xs text-slate-400">
    <div className="h-7 w-7 rounded-full border-2 border-turf-500 border-t-transparent animate-spin" />
    <span>Loading module...</span>
  </div>
);

const MatchBuilderRoute: React.FC = () => {
  const location = useLocation();
  return <MatchBuilderPage key={location.search || 'new'} />;
};

const AppContent: React.FC = () => {
  const { authLoading, isAuthenticated, loading, error, refreshData, mode } = useClub();

  if (supabaseConfigError) {
    return (
      <div className="min-h-screen bg-navy-900 flex items-center justify-center p-4">
        <div className="max-w-lg w-full card-surface border-rose-500/40 p-6 space-y-3 text-sm text-rose-100">
          <div className="flex items-center gap-2 font-bold text-rose-300">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <span>Supabase Configuration Error</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-300">{supabaseConfigError}</p>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-navy-900 flex flex-col items-center justify-center gap-3 text-slate-300">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-turf-500/15 border border-turf-500/30">
          <Activity className="h-6 w-6 text-turf-400 animate-pulse" />
        </div>
        <p className="text-xs font-medium">Checking session...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthScreen />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-navy-900 flex flex-col items-center justify-center gap-3 text-slate-300">
        <div className="h-8 w-8 rounded-full border-2 border-turf-500 border-t-transparent animate-spin" />
        <p className="text-xs font-medium">Syncing club data...</p>
      </div>
    );
  }

  return (
    <AppShell>
      {mode === 'supabase' && error && (
        <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void refreshData()}
            className="btn-secondary py-1 px-2.5 text-xs"
          >
            <RefreshCw className="h-3 w-3" /> Retry
          </button>
        </div>
      )}

      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/live" element={<LiveMatchPage />} />
          <Route path="/players" element={<PlayersPage />} />
          <Route path="/availability" element={<AvailabilityPage />} />
          <Route path="/match-builder" element={<MatchBuilderRoute />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/chemistry" element={<ChemistryPage />} />
          <Route path="/ai-coach" element={<AiCoachPage />} />
          <Route path="/leaderboards" element={<LeaderboardsPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
};

export const App: React.FC = () => (
  <BrowserRouter>
    <ClubProvider>
      <AppContent />
      <ToastContainer />
    </ClubProvider>
  </BrowserRouter>
);

export default App;
