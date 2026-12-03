import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, Line } from 'react-chartjs-2';
import {
  Activity,
  Award,
  Calendar,
  CalendarCheck,
  Database,
  Megaphone,
  PlayCircle,
  Plus,
  Shield,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import { ensureChartsRegistered } from '../lib/charts';
import { Avatar, PositionBadge } from '../components/common/Avatar';
import { Modal } from '../components/common/Modal';
import { computeAllPlayerStats } from '../utils/analytics';

ensureChartsRegistered();

export const DashboardPage: React.FC = () => {
  const {
    mode,
    dataset,
    overview,
    isAdmin,
    isDemoSampleLoaded,
    loadDemoSample,
    resetDemoToEmpty,
    addAnnouncement,
    deleteAnnouncement,
  } = useClub();

  const [annOpen, setAnnOpen] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annPinned, setAnnPinned] = useState(true);
  const [savingAnn, setSavingAnn] = useState(false);

  const currentMonthKey = new Date().toISOString().slice(0, 7);

  const monthWinner = useMemo(() => {
    const votes = dataset.potmVotes.filter((v) => v.month_key === currentMonthKey);
    if (votes.length > 0) {
      const counts = new Map<string, { name: string; count: number; playerId: string | null }>();
      for (const v of votes) {
        const key = v.nominee_player_id ?? v.nominee_name_snapshot;
        const cur = counts.get(key) ?? {
          name: v.nominee_name_snapshot,
          count: 0,
          playerId: v.nominee_player_id,
        };
        cur.count += 1;
        counts.set(key, cur);
      }
      const sorted = Array.from(counts.values()).sort((a, b) => b.count - a.count);
      return {
        source: 'votes' as const,
        name: sorted[0].name,
        detail: `${sorted[0].count} vote${sorted[0].count === 1 ? '' : 's'} this month`,
        playerId: sorted[0].playerId,
      };
    }

    const monthlyStats = computeAllPlayerStats({
      players: dataset.players,
      matches: dataset.matches,
      matchPlayers: dataset.matchPlayers,
      matchEvents: dataset.matchEvents,
      motmVotes: dataset.motmVotes,
      scoringRules: dataset.team.scoring_rules,
      monthKey: currentMonthKey,
    })
      .filter((s) => s.appearances > 0)
      .sort(
        (a, b) =>
          (b.averageRating ?? 0) - (a.averageRating ?? 0) ||
          b.goalContributions - a.goalContributions,
      );

    if (monthlyStats.length === 0) return null;
    const leader = monthlyStats[0];
    return {
      source: 'stats' as const,
      name: leader.name,
      detail:
        leader.averageRating !== null
          ? `${leader.averageRating.toFixed(1)} avg rating • ${leader.goals}G ${leader.assists}A`
          : `${leader.goals}G ${leader.assists}A in ${leader.appearances} apps`,
      playerId: leader.playerId,
    };
  }, [
    currentMonthKey,
    dataset.matchEvents,
    dataset.matchPlayers,
    dataset.matches,
    dataset.motmVotes,
    dataset.players,
    dataset.potmVotes,
    dataset.team.scoring_rules,
  ]);

  const completedMatches = useMemo(
    () =>
      dataset.matches
        .filter((m) => m.status === 'completed')
        .sort((a, b) => b.match_date.localeCompare(a.match_date)),
    [dataset.matches],
  );

  const upcomingMatches = useMemo(
    () =>
      dataset.matches
        .filter((m) => m.status === 'scheduled' || m.status === 'live' || m.status === 'paused')
        .sort((a, b) => a.match_date.localeCompare(b.match_date)),
    [dataset.matches],
  );

  // Chart 1: Goals scored across recent completed matches
  const goalsChartData = useMemo(() => {
    const chrono = [...completedMatches].slice(0, 8).reverse();
    return {
      labels: chrono.map((m) => `${m.match_date.slice(5)} (${m.format_label})`),
      datasets: [
        {
          label: 'Team A / Club Goals',
          data: chrono.map((m) => m.team_a_score),
          borderColor: '#10B981',
          backgroundColor: 'rgba(16, 185, 129, 0.16)',
          fill: true,
          tension: 0.35,
          pointRadius: 4,
        },
        {
          label: 'Team B / Opponent Goals',
          data: chrono.map((m) => m.team_b_score),
          borderColor: '#38BDF8',
          backgroundColor: 'rgba(56, 189, 248, 0.08)',
          fill: true,
          tension: 0.35,
          pointRadius: 4,
        },
      ],
    };
  }, [completedMatches]);

  // Chart 2: Squad positional spread (active players)
  const positionChartData = useMemo(() => {
    const active = dataset.players.filter((p) => p.status === 'active');
    const counts = {
      GK: active.filter((p) => p.preferred_position === 'GK').length,
      DEF: active.filter((p) => p.preferred_position === 'DEF').length,
      MID: active.filter((p) => p.preferred_position === 'MID').length,
      FWD: active.filter((p) => p.preferred_position === 'FWD').length,
    };
    return {
      labels: ['GK', 'DEF', 'MID', 'FWD'],
      datasets: [
        {
          label: 'Active Players',
          data: [counts.GK, counts.DEF, counts.MID, counts.FWD],
          backgroundColor: ['#F59E0B', '#38BDF8', '#10B981', '#F43F5E'],
          borderRadius: 8,
        },
      ],
    };
  }, [dataset.players]);

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setSavingAnn(true);
    try {
      await addAnnouncement(annTitle.trim(), annBody.trim(), annPinned);
      setAnnTitle('');
      setAnnBody('');
      setAnnOpen(false);
    } finally {
      setSavingAnn(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header + Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            {dataset.team.name}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-400">
            {dataset.team.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/availability" className="btn-secondary">
            <CalendarCheck className="h-4 w-4 text-sky-400" />
            Check Availability
          </Link>
          {isAdmin && (
            <>
              <Link to="/players" className="btn-secondary">
                <UserPlus className="h-4 w-4 text-turf-400" />
                Add Player
              </Link>
              <Link to="/match-builder" className="btn-primary">
                <Plus className="h-4 w-4" />
                Build Match
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Empty Demo Sandbox Helper */}
      {mode === 'demo' && dataset.players.length === 0 && (
        <div className="card-surface border-turf-500/30 bg-gradient-to-br from-turf-500/10 via-navy-800 to-sky-500/10 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-turf-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-turf-300">
              <Database className="h-3 w-3" /> Demo Sandbox Ready
            </div>
            <h2 className="text-base font-bold text-white">
              Start fresh or explore with a sample turf squad
            </h2>
            <p className="text-xs text-slate-300 max-w-2xl">
              TURF IQ never invents production stats. Your club starts clean so every statistic comes
              from real matches — or load our optional 13-player sample sandbox to preview charts,
              5v5/6v6/7v7/6v5 formats, and team chemistry right away.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button type="button" onClick={loadDemoSample} className="btn-primary">
              <Sparkles className="h-4 w-4" />
              Load Sample Sandbox
            </button>
            <Link to="/players" className="btn-secondary">
              Add First Real Player
            </Link>
          </div>
        </div>
      )}

      {mode === 'demo' && isDemoSampleLoaded && (
        <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-200">
          <span>
            Viewing <strong>Optional Sample Sandbox Data</strong> (13 players across 5v5, 6v6, 7v7 &amp; 6v5 matches).
          </span>
          <button
            type="button"
            onClick={resetDemoToEmpty}
            className="font-semibold text-sky-300 hover:text-white underline"
          >
            Clear Sample &amp; Start Empty
          </button>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="card-surface p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Squad Roster</span>
            <Users className="h-4 w-4 text-turf-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {overview.totalPlayers}
          </p>
          <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
            <span className="text-emerald-400 font-semibold">{overview.activePlayers} active</span>
            {' • '}
            <span className="text-amber-300">{overview.inactivePlayers} inactive</span>
            {overview.leftPlayers > 0 && ` • ${overview.leftPlayers} former`}
          </p>
        </div>

        <div className="card-surface p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Matches Played</span>
            <Shield className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {overview.matchesPlayed}
          </p>
          <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
            {overview.upcomingMatches} upcoming
            {overview.liveMatches > 0 && (
              <span className="text-rose-400 font-semibold"> • {overview.liveMatches} live</span>
            )}
          </p>
        </div>

        <div className="card-surface p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Club Record (vs Opp)</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {overview.clubWins}W-{overview.clubDraws}D-{overview.clubLosses}L
          </p>
          <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
            +{overview.internalMatches} internal scrimmage{overview.internalMatches === 1 ? '' : 's'}
          </p>
        </div>

        <div className="card-surface p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Recorded Goals</span>
            <Target className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {overview.totalGoalsRecorded}
          </p>
          <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
            {overview.avgGoalsPerMatch !== null
              ? `${overview.avgGoalsPerMatch} goals/match avg`
              : 'No completed matches yet'}
          </p>
        </div>
      </div>

      {/* Spotlight Leaders: Top Scorer, Top Assister, Player of the Month */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <div className="card-surface p-4 flex items-center gap-3.5">
          <Avatar
            name={overview.topScorer?.name || '?'}
            src={overview.topScorer?.avatarUrl}
            jerseyNumber={overview.topScorer?.jerseyNumber}
          />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-turf-400">
              Top Scorer
            </p>
            {overview.topScorer ? (
              <>
                <p className="truncate text-sm font-bold text-white">{overview.topScorer.name}</p>
                <p className="text-xs text-slate-400 tabular-nums">
                  {overview.topScorer.goals} goals in {overview.topScorer.appearances} apps
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-500 mt-0.5">No goals recorded yet</p>
            )}
          </div>
          {overview.topScorer && <PositionBadge position={overview.topScorer.preferredPosition} />}
        </div>

        <div className="card-surface p-4 flex items-center gap-3.5">
          <Avatar
            name={overview.topAssister?.name || '?'}
            src={overview.topAssister?.avatarUrl}
            jerseyNumber={overview.topAssister?.jerseyNumber}
          />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
              Top Assister
            </p>
            {overview.topAssister ? (
              <>
                <p className="truncate text-sm font-bold text-white">{overview.topAssister.name}</p>
                <p className="text-xs text-slate-400 tabular-nums">
                  {overview.topAssister.assists} assists in {overview.topAssister.appearances} apps
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-500 mt-0.5">No assists recorded yet</p>
            )}
          </div>
          {overview.topAssister && (
            <PositionBadge position={overview.topAssister.preferredPosition} />
          )}
        </div>

        <div className="card-surface p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400">
            <Award className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              Player of the Month ({currentMonthKey})
            </p>
            {monthWinner ? (
              <>
                <p className="truncate text-sm font-bold text-white">{monthWinner.name}</p>
                <p className="text-xs text-slate-400 truncate">
                  {monthWinner.source === 'votes' ? 'Fan/Squad Vote: ' : 'Rating Leader: '}
                  {monthWinner.detail}
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-500 mt-0.5">No votes or matches this month</p>
            )}
          </div>
          <Link to="/leaderboards" className="text-xs font-semibold text-amber-300 hover:underline">
            Vote
          </Link>
        </div>
      </div>

      {/* Performance Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card-surface p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-white">Match Scoring Trend</h2>
              <p className="text-xs text-slate-400">
                Goals recorded per completed match (all formats)
              </p>
            </div>
            <Link to="/analytics" className="text-xs font-semibold text-turf-400 hover:underline">
              Full Analytics
            </Link>
          </div>
          {completedMatches.length > 0 ? (
            <div className="h-56">
              <Line
                data={goalsChartData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: { labels: { boxWidth: 10, color: '#cbd5e1', font: { size: 11 } } },
                  },
                  scales: {
                    y: { beginAtZero: true, ticks: { stepSize: 1 } },
                  },
                }}
              />
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
              Complete your first match to visualize scoring trends.
            </div>
          )}
        </div>

        <div className="card-surface p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-white">Active Position Balance</h2>
              <p className="text-xs text-slate-400">Current squad tactical distribution</p>
            </div>
          </div>
          {overview.activePlayers > 0 ? (
            <div className="h-56">
              <Bar
                data={positionChartData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { display: false } },
                  scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } },
                }}
              />
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
              Add active players to inspect position balance.
            </div>
          )}
        </div>
      </div>

      {/* Matches (Recent & Upcoming) + Announcements & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card-surface p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Calendar className="h-4 w-4 text-turf-400" />
              Upcoming &amp; Recent Matches
            </h2>
            <Link to="/history" className="text-xs font-semibold text-turf-400 hover:underline">
              View All
            </Link>
          </div>

          {upcomingMatches.length === 0 && completedMatches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
              No matches scheduled or recorded yet. Create one in Match Builder.
            </div>
          ) : (
            <div className="space-y-2.5">
              {upcomingMatches.slice(0, 3).map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-turf-500/25 bg-navy-900/70 p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          m.status === 'live'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-sky-500/20 text-sky-300'
                        }`}
                      >
                        {m.status}
                      </span>
                      <span className="font-mono text-[11px] text-turf-400">{m.format_label}</span>
                      <span className="text-[11px] text-slate-400">{m.match_date}</span>
                    </div>
                    <p className="mt-1 truncate text-sm font-semibold text-white">{m.title}</p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {m.team_a_name} vs {m.team_b_name} • {m.venue || 'Venue TBD'}
                    </p>
                  </div>
                  <Link
                    to={`/live?matchId=${m.id}`}
                    className="btn-secondary py-1.5 px-3 text-xs shrink-0"
                  >
                    <PlayCircle className="h-3.5 w-3.5 text-turf-400" />
                    Open
                  </Link>
                </div>
              ))}

              {completedMatches.slice(0, 3).map((m) => (
                <Link
                  key={m.id}
                  to={`/history?matchId=${m.id}`}
                  className="block rounded-xl border border-slate-800 bg-navy-900/40 p-3 hover:border-slate-700 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>
                      {m.match_date} • <span className="font-mono text-slate-300">{m.format_label}</span>
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                      Completed
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-slate-200">{m.team_a_name}</span>
                    <span className="font-mono text-sm font-bold text-white tabular-nums px-2 py-0.5 rounded bg-navy-800 border border-slate-700">
                      {m.team_a_score} - {m.team_b_score}
                    </span>
                    <span className="truncate text-xs font-semibold text-slate-200 text-right">
                      {m.team_b_name}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Announcements & Activity Feed */}
        <div className="card-surface p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-amber-400" />
              Announcements &amp; Activity
            </h2>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setAnnOpen(true)}
                className="text-xs font-semibold text-turf-400 hover:underline"
              >
                + Post Notice
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {dataset.announcements.slice(0, 3).map((ann) => (
              <div
                key={ann.id}
                className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 space-y-1"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-bold text-amber-200">{ann.title}</p>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => void deleteAnnouncement(ann.id)}
                      className="text-slate-500 hover:text-rose-400"
                      aria-label="Delete announcement"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{ann.body}</p>
                <p className="text-[10px] text-slate-500">
                  {ann.author_name} • {ann.created_at.slice(0, 10)}
                </p>
              </div>
            ))}

            <div className="pt-1 border-t border-slate-800/80 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Activity className="h-3 w-3" /> Recent Club Activity
              </p>
              {dataset.activities.length === 0 ? (
                <p className="text-xs text-slate-500">No recent activities logged yet.</p>
              ) : (
                dataset.activities.slice(0, 5).map((act) => (
                  <div key={act.id} className="flex items-start justify-between gap-2 text-xs">
                    <span className="text-slate-300">{act.summary}</span>
                    <span className="text-[10px] text-slate-500 shrink-0 tabular-nums">
                      {act.created_at.slice(5, 10)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      <Modal open={annOpen} onClose={() => setAnnOpen(false)} title="Post Club Announcement" maxWidth="sm">
        <form onSubmit={handlePostAnnouncement} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Title</label>
            <input
              type="text"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="e.g. Turf Pitch 2 Confirmed for Thursday"
              className="input-field"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Message</label>
            <textarea
              rows={3}
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Details about kickoff time, kits, or turf fees..."
              className="input-field"
              required
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={annPinned}
              onChange={(e) => setAnnPinned(e.target.checked)}
              className="rounded border-slate-700 bg-navy-900 text-turf-500"
            />
            Pin to top of Dashboard
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAnnOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={savingAnn} className="btn-primary">
              {savingAnn ? 'Posting...' : 'Publish'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
