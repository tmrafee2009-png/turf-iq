import React, { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  Award,
  BarChart3,
  Bot,
  CalendarCheck,
  Cloud,
  CloudOff,
  Database,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MoreHorizontal,
  PlayCircle,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  UploadCloud,
  Users,
  Waypoints,
  X,
} from 'lucide-react';
import { useClub } from '../../context/ClubContext';
import { SupabaseGuideModal } from '../common/SupabaseGuideModal';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Command' | 'Squad & Prep' | 'Intelligence' | 'Club';
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard, group: 'Command' },
  { to: '/live', label: 'Live Match Center', shortLabel: 'Live', icon: PlayCircle, group: 'Command' },
  { to: '/players', label: 'Player Squad', shortLabel: 'Squad', icon: Users, group: 'Squad & Prep' },
  { to: '/availability', label: 'Availability', shortLabel: 'Check-In', icon: CalendarCheck, group: 'Squad & Prep' },
  { to: '/match-builder', label: 'Match Builder', shortLabel: 'Builder', icon: Shield, group: 'Squad & Prep' },
  { to: '/analytics', label: 'Player Analytics', shortLabel: 'Stats', icon: BarChart3, group: 'Intelligence' },
  { to: '/chemistry', label: 'Team Chemistry', shortLabel: 'Chemistry', icon: Waypoints, group: 'Intelligence' },
  { to: '/ai-coach', label: 'AI Coach', shortLabel: 'AI Coach', icon: Bot, group: 'Intelligence' },
  { to: '/leaderboards', label: 'Leaderboards', shortLabel: 'Awards', icon: Award, group: 'Club' },
  { to: '/history', label: 'Match History', shortLabel: 'History', icon: History, group: 'Club' },
  { to: '/settings', label: 'Settings & Admin', shortLabel: 'Settings', icon: Settings, group: 'Club' },
];

const MOBILE_PRIMARY_ROUTES = ['/', '/match-builder', '/live', '/players'];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    mode,
    connectionState,
    lastSyncedAt,
    dataset,
    currentProfile,
    isAdmin,
    switchDemoRole,
    loadDemoSample,
    isDemoSampleLoaded,
    localMigrationInfo,
    refreshData,
    signOut,
    overview,
  } = useClub();
  const [moreOpen, setMoreOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const location = useLocation();

  const groups: NavItem['group'][] = ['Command', 'Squad & Prep', 'Intelligence', 'Club'];

  return (
    <div className="min-h-screen bg-navy-900 text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-800/80 bg-navy-950/90 backdrop-blur">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-800/80">
          {dataset.team.logo_url ? (
            <img
              src={dataset.team.logo_url}
              alt={dataset.team.name}
              className="h-10 w-10 rounded-xl object-cover ring-1 ring-slate-700"
            />
          ) : (
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-turf-500/30 bg-turf-500/15 shadow-glow"
              style={{ borderColor: `${dataset.team.primary_color}55` }}
            >
              <Activity className="h-5 w-5 text-turf-400" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold tracking-tight text-white text-base">
                TURF <span className="text-turf-400">IQ</span>
              </span>
              {overview.liveMatches > 0 && (
                <span className="inline-flex h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
              )}
            </div>
            <p className="truncate text-[11px] text-slate-400">{dataset.team.name}</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {groups.map((group) => (
            <div key={group}>
              <p className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {group}
              </p>
              <div className="space-y-0.5">
                {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-all ${
                          isActive
                            ? 'bg-turf-500/15 text-turf-400 border border-turf-500/25 shadow-sm'
                            : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
                        }`
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                      {item.to === '/live' && overview.liveMatches > 0 && (
                        <span className="ml-auto rounded-full bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-300">
                          LIVE
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-800/80 p-3 space-y-2.5">
          <div className="rounded-xl bg-navy-900 border border-slate-800 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-semibold text-white">
                {currentProfile?.full_name || 'Guest'}
              </span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                  isAdmin
                    ? 'bg-turf-500/20 text-turf-300'
                    : 'bg-sky-500/20 text-sky-300'
                }`}
              >
                {currentProfile?.role || 'player'}
              </span>
            </div>
            {mode === 'demo' ? (
              <div className="mt-2 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => switchDemoRole(isAdmin ? 'player' : 'admin')}
                  className="text-[11px] text-sky-400 hover:underline"
                >
                  Switch to {isAdmin ? 'Player' : 'Admin'} view
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void signOut()}
                className="mt-2 inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-300"
              >
                <LogOut className="h-3 w-3" /> Sign out
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Transparent Demo Mode or Cloud Status Top Bar */}
        <header className="no-print sticky top-0 z-30 border-b border-slate-800/80 bg-navy-900/90 backdrop-blur-md">
          {mode === 'supabase' && (
            <div className="border-b border-slate-800/70 bg-navy-950/70 px-3 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                {connectionState === 'connected' ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                    <Cloud className="h-3.5 w-3.5 text-emerald-400" />
                    Cloud Live Sync Active
                  </span>
                ) : connectionState === 'connecting' || connectionState === 'reconnecting' ? (
                  <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-400" />
                    {connectionState === 'connecting'
                      ? 'Connecting to workspace...'
                      : 'Reconnecting Realtime sync...'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-rose-300 font-medium">
                    <CloudOff className="h-3.5 w-3.5 text-rose-400" />
                    {connectionState === 'offline' ? 'Offline — changes paused' : 'Sync error'}
                  </span>
                )}
                {dataset.team.workspace_code && (
                  <span className="hidden sm:inline-flex items-center rounded-md border border-slate-700 bg-navy-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                    Code: {dataset.team.workspace_code}
                  </span>
                )}
                {lastSyncedAt && (
                  <span className="hidden md:inline text-[11px] text-slate-500 tabular-nums">
                    Synced {new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {isAdmin && localMigrationInfo.hasUnmigratedData && (
                  <Link
                    to="/settings#migration"
                    className="inline-flex items-center gap-1 rounded-lg bg-turf-500/20 border border-turf-500/40 px-2.5 py-1 text-[11px] font-semibold text-turf-300 hover:bg-turf-500/30"
                  >
                    <UploadCloud className="h-3 w-3" />
                    Migrate Local Data ({localMigrationInfo.playerCount}p / {localMigrationInfo.matchCount}m)
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => void refreshData()}
                  className="rounded-lg border border-slate-700/80 bg-navy-900 px-2 py-1 text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1"
                  title="Force refresh from Supabase"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span className="hidden sm:inline">Sync</span>
                </button>
              </div>
            </div>
          )}

          {mode === 'demo' && (
            <div className="bg-amber-500/10 border-b border-amber-500/25 px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-amber-200">
                <Database className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>
                  <strong>LOCAL DEMO MODE</strong> — Browser storage only (no Supabase connection; data won&apos;t sync across devices).
                </span>
              </div>
              <div className="flex items-center gap-2">
                {!isDemoSampleLoaded && (
                  <button
                    type="button"
                    onClick={loadDemoSample}
                    className="inline-flex items-center gap-1 rounded-lg bg-turf-500/20 border border-turf-500/35 px-2.5 py-1 text-[11px] font-semibold text-turf-300 hover:bg-turf-500/30"
                  >
                    <Sparkles className="h-3 w-3" />
                    Load Sample Club
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setGuideOpen(true)}
                  className="rounded-lg bg-amber-500/20 border border-amber-500/35 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30"
                >
                  Connect Supabase
                </button>
              </div>
            </div>
          )}

          {/* Mobile Top Header */}
          <div className="flex lg:hidden items-center justify-between px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-turf-500/15 border border-turf-500/30">
                <Activity className="h-4 w-4 text-turf-400" />
              </div>
              <div>
                <p className="text-sm font-extrabold tracking-tight text-white">
                  TURF <span className="text-turf-400">IQ</span>
                </p>
                <p className="text-[10px] text-slate-400 truncate max-w-[160px]">{dataset.team.name}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {mode === 'supabase' && (
            <div className="border-b border-slate-800/70 bg-navy-950/70 px-3 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                {connectionState === 'connected' ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                    <Cloud className="h-3.5 w-3.5 text-emerald-400" />
                    Cloud Live Sync Active
                  </span>
                ) : connectionState === 'connecting' || connectionState === 'reconnecting' ? (
                  <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-400" />
                    {connectionState === 'connecting'
                      ? 'Connecting to workspace...'
                      : 'Reconnecting Realtime sync...'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-rose-300 font-medium">
                    <CloudOff className="h-3.5 w-3.5 text-rose-400" />
                    {connectionState === 'offline' ? 'Offline — changes paused' : 'Sync error'}
                  </span>
                )}
                {dataset.team.workspace_code && (
                  <span className="hidden sm:inline-flex items-center rounded-md border border-slate-700 bg-navy-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                    Code: {dataset.team.workspace_code}
                  </span>
                )}
                {lastSyncedAt && (
                  <span className="hidden md:inline text-[11px] text-slate-500 tabular-nums">
                    Synced {new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {isAdmin && localMigrationInfo.hasUnmigratedData && (
                  <Link
                    to="/settings#migration"
                    className="inline-flex items-center gap-1 rounded-lg bg-turf-500/20 border border-turf-500/40 px-2.5 py-1 text-[11px] font-semibold text-turf-300 hover:bg-turf-500/30"
                  >
                    <UploadCloud className="h-3 w-3" />
                    Migrate Local Data ({localMigrationInfo.playerCount}p / {localMigrationInfo.matchCount}m)
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => void refreshData()}
                  className="rounded-lg border border-slate-700/80 bg-navy-900 px-2 py-1 text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1"
                  title="Force refresh from Supabase"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span className="hidden sm:inline">Sync</span>
                </button>
              </div>
            </div>
          )}

          {mode === 'demo' && (
                <button
                  type="button"
                  onClick={() => switchDemoRole(isAdmin ? 'player' : 'admin')}
                  className="rounded-lg border border-slate-700 bg-navy-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200"
                >
                  {isAdmin ? 'Admin' : 'Player'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                className="rounded-lg border border-slate-700 bg-navy-800 p-2 text-slate-300"
                aria-label="Open navigation menu"
              >
                <Menu className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-navy-950/95 backdrop-blur-md px-2 py-1.5 flex items-center justify-around">
        {NAV_ITEMS.filter((i) => MOBILE_PRIMARY_ROUTES.includes(i.to)).map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.to;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-medium min-w-[60px] ${
                active ? 'text-turf-400' : 'text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.shortLabel}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={`flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-medium min-w-[60px] ${
            moreOpen ? 'text-turf-400' : 'text-slate-400'
          }`}
        >
          <MoreHorizontal className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile Full Navigation Drawer */}
      {moreOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex flex-col justify-end">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMoreOpen(false)}
          />
          <div className="relative z-10 rounded-t-3xl border-t border-slate-800 bg-navy-900 p-5 max-h-[82vh] overflow-y-auto space-y-4 animate-fade-up">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-bold text-white">{dataset.team.name}</p>
                <p className="text-xs text-slate-400">
                  Signed in as {currentProfile?.full_name} ({currentProfile?.role})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMoreOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-xl border p-3 text-xs font-semibold ${
                        isActive
                          ? 'border-turf-500/40 bg-turf-500/15 text-turf-300'
                          : 'border-slate-800 bg-navy-800 text-slate-200'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>

            {mode === 'supabase' && (
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  void signOut();
                }}
                className="btn-secondary w-full text-rose-300 border-rose-500/30"
              >
                <LogOut className="h-4 w-4" /> Sign Out
              </button>
            )}
          </div>
        </div>
      )}

      <SupabaseGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
};
