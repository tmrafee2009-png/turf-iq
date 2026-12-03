import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bar, Line } from 'react-chartjs-2';
import {
  Activity,
  Award,
  BarChart3,
  Download,
  GitCompare,
  Shield,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import { ensureChartsRegistered } from '../lib/charts';
import { Avatar, PositionBadge, StatusBadge } from '../components/common/Avatar';
import { EmptyState } from '../components/common/EmptyState';
import { exportPlayerStatsCsv } from '../utils/exportData';

ensureChartsRegistered();

export const AnalyticsPage: React.FC = () => {
  const { dataset, playerStats } = useClub();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramPlayerId = searchParams.get('playerId');

  const [statusFilter, setStatusFilter] = useState<'all' | 'active'>('all');
  const [comparePlayerId, setComparePlayerId] = useState<string>('');
  const [squadSort, setSquadSort] = useState<'goals' | 'assists' | 'appearances' | 'rating' | 'winRate'>('goals');

  const filteredPlayers = useMemo(
    () =>
      dataset.players
        .filter((p) => (statusFilter === 'active' ? p.status === 'active' : true))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [dataset.players, statusFilter],
  );

  const selectedPlayer = useMemo(
    () =>
      dataset.players.find((p) => p.id === paramPlayerId) ??
      filteredPlayers[0] ??
      dataset.players[0] ??
      null,
    [dataset.players, filteredPlayers, paramPlayerId],
  );

  useEffect(() => {
    if (selectedPlayer && paramPlayerId !== selectedPlayer.id && filteredPlayers.length > 0) {
      // Keep URL optional; only sync when user chooses from dropdown
    }
  }, [filteredPlayers.length, paramPlayerId, selectedPlayer]);

  const statsMap = useMemo(
    () => new Map(playerStats.map((s) => [s.playerId, s])),
    [playerStats],
  );

  const selectedStats = selectedPlayer ? statsMap.get(selectedPlayer.id) ?? null : null;
  const comparePlayer = dataset.players.find((p) => p.id === comparePlayerId) ?? null;
  const compareStats = comparePlayer ? statsMap.get(comparePlayer.id) ?? null : null;

  // Match-by-match trend chart for selected player
  const trendChartData = useMemo(() => {
    if (!selectedStats || selectedStats.history.length === 0) return null;
    const hist = selectedStats.history;
    return {
      labels: hist.map((h) => `${h.matchDate.slice(5)} (${h.formatLabel})`),
      datasets: [
        {
          label: 'Goals',
          data: hist.map((h) => h.goals),
          borderColor: '#10B981',
          backgroundColor: 'rgba(16, 185, 129, 0.2)',
          tension: 0.3,
          yAxisID: 'y',
        },
        {
          label: 'Assists',
          data: hist.map((h) => h.assists),
          borderColor: '#38BDF8',
          backgroundColor: 'rgba(56, 189, 248, 0.2)',
          tension: 0.3,
          yAxisID: 'y',
        },
        {
          label: 'Match Rating (1-10)',
          data: hist.map((h) => h.rating),
          borderColor: '#F59E0B',
          backgroundColor: 'rgba(245, 158, 11, 0.2)',
          tension: 0.3,
          spanGaps: true,
          yAxisID: 'y1',
        },
      ],
    };
  }, [selectedStats]);

  // Comparison chart when second player is selected
  const compareChartData = useMemo(() => {
    if (!selectedStats || !compareStats) return null;
    return {
      labels: ['Appearances', 'Goals', 'Assists', 'Wins', 'Clean Sheets', 'Avg Rating'],
      datasets: [
        {
          label: selectedStats.name,
          data: [
            selectedStats.appearances,
            selectedStats.goals,
            selectedStats.assists,
            selectedStats.wins,
            selectedStats.cleanSheets,
            selectedStats.averageRating ?? 0,
          ],
          backgroundColor: 'rgba(16, 185, 129, 0.75)',
          borderRadius: 6,
        },
        {
          label: compareStats.name,
          data: [
            compareStats.appearances,
            compareStats.goals,
            compareStats.assists,
            compareStats.wins,
            compareStats.cleanSheets,
            compareStats.averageRating ?? 0,
          ],
          backgroundColor: 'rgba(56, 189, 248, 0.75)',
          borderRadius: 6,
        },
      ],
    };
  }, [compareStats, selectedStats]);

  const sortedSquadStats = useMemo(() => {
    const list = [...playerStats].filter((s) =>
      statusFilter === 'active' ? s.status === 'active' : true,
    );
    list.sort((a, b) => {
      if (squadSort === 'goals') return b.goals - a.goals || b.assists - a.assists;
      if (squadSort === 'assists') return b.assists - a.assists || b.goals - a.goals;
      if (squadSort === 'appearances') return b.appearances - a.appearances;
      if (squadSort === 'rating') return (b.averageRating ?? -1) - (a.averageRating ?? -1);
      return (b.winRate ?? -1) - (a.winRate ?? -1);
    });
    return list;
  }, [playerStats, squadSort, statusFilter]);

  if (dataset.players.length === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No Player Data Yet"
        description="Register players and record completed matches to unlock real performance analytics, position breakdowns, and rating trends."
        action={
          <Link to="/players" className="btn-primary">
            Go to Squad Roster
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white">
            Player Performance Analytics
          </h1>
          <p className="text-xs text-slate-400">
            100% derived from recorded matches, events, attendance, and match ratings. No simulated metrics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active')}
            className="input-field sm:w-36"
            aria-label="Filter squad status"
          >
            <option value="all">All Players</option>
            <option value="active">Active Only</option>
          </select>

          <select
            value={selectedPlayer?.id ?? ''}
            onChange={(e) => setSearchParams({ playerId: e.target.value })}
            className="input-field sm:w-56"
            aria-label="Select player to inspect"
          >
            {filteredPlayers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.preferred_position})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => exportPlayerStatsCsv(sortedSquadStats)}
            className="btn-secondary py-2 text-xs"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* Selected Player Profile Card */}
      {selectedPlayer && selectedStats && (
        <>
          <div className="card-surface p-5 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <Avatar
                  name={selectedPlayer.name}
                  src={selectedPlayer.avatar_url}
                  jerseyNumber={selectedPlayer.jersey_number}
                  size="lg"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-extrabold text-white">{selectedPlayer.name}</h2>
                    <PositionBadge position={selectedPlayer.preferred_position} size="md" />
                    <StatusBadge status={selectedPlayer.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {selectedPlayer.playing_foot} foot
                    {selectedPlayer.secondary_positions.length > 0 &&
                      ` • Secondary: ${selectedPlayer.secondary_positions.join(', ')}`}
                    {selectedPlayer.manual_rating !== null &&
                      ` • Scouting Baseline: ${selectedPlayer.manual_rating.toFixed(1)}`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] uppercase font-bold text-slate-500 mr-1">
                  Recent Form:
                </span>
                {selectedStats.recentForm.length > 0 ? (
                  selectedStats.recentForm.map((res, idx) => (
                    <span
                      key={idx}
                      className={`h-7 w-7 rounded-lg flex items-center justify-center font-mono text-xs font-bold border ${
                        res === 'W'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                          : res === 'D'
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                            : 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                      }`}
                    >
                      {res}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-500">No completed matches yet</span>
                )}
              </div>
            </div>

            {/* KPI Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {[
                { label: 'Appearances', value: `${selectedStats.appearances}`, sub: `${selectedStats.starts} starts` },
                { label: 'Goals', value: `${selectedStats.goals}`, sub: `${selectedStats.goalContributions} G+A`, accent: 'text-turf-400' },
                { label: 'Assists', value: `${selectedStats.assists}`, sub: 'Recorded', accent: 'text-sky-400' },
                {
                  label: 'Win Rate',
                  value: selectedStats.winRate !== null ? `${selectedStats.winRate}%` : '—',
                  sub: `${selectedStats.wins}W-${selectedStats.draws}D-${selectedStats.losses}L`,
                },
                {
                  label: 'Avg Rating',
                  value: selectedStats.averageRating !== null ? selectedStats.averageRating.toFixed(2) : '—',
                  sub: `${selectedStats.ratedAppearances} rated`,
                  accent: 'text-amber-300',
                },
                {
                  label: 'Pts / Match',
                  value: selectedStats.pointsPerGame !== null ? selectedStats.pointsPerGame.toFixed(2) : '—',
                  sub: 'Club rules',
                },
                { label: 'Clean Sheets', value: `${selectedStats.cleanSheets}`, sub: '0 conceded' },
                {
                  label: 'MOTM',
                  value: `${selectedStats.motmAwards}`,
                  sub: `${selectedStats.yellowCards}Y / ${selectedStats.redCards}R`,
                },
              ].map((tile) => (
                <div
                  key={tile.label}
                  className="rounded-xl border border-slate-800 bg-navy-900/70 p-3"
                >
                  <p className="text-[10px] font-semibold uppercase text-slate-500">{tile.label}</p>
                  <p className={`mt-1 font-mono text-lg font-extrabold tabular-nums ${tile.accent ?? 'text-white'}`}>
                    {tile.value}
                  </p>
                  <p className="text-[10px] text-slate-500 tabular-nums">{tile.sub}</p>
                </div>
              ))}
            </div>

            {(selectedPlayer.strengths || selectedPlayer.weaknesses || selectedPlayer.notes) && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-slate-800 bg-navy-900/50 p-3">
                  <p className="font-bold text-emerald-400 mb-1">Strengths</p>
                  <p className="text-slate-300">{selectedPlayer.strengths || 'Not recorded'}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-navy-900/50 p-3">
                  <p className="font-bold text-amber-300 mb-1">Development Areas</p>
                  <p className="text-slate-300">{selectedPlayer.weaknesses || 'Not recorded'}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-navy-900/50 p-3">
                  <p className="font-bold text-sky-300 mb-1">Coach Notes</p>
                  <p className="text-slate-300">{selectedPlayer.notes || 'None'}</p>
                </div>
              </div>
            )}
          </div>

          {/* Trend & Comparison Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card-surface p-4 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-turf-400" />
                  Performance Over Time
                </h3>
                <p className="text-xs text-slate-400">
                  Match-by-match goals, assists &amp; ratings across all played formats
                </p>
              </div>
              {trendChartData ? (
                <div className="h-64">
                  <Line
                    data={trendChartData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: {
                        legend: { labels: { boxWidth: 10, color: '#cbd5e1', font: { size: 11 } } },
                      },
                      scales: {
                        y: {
                          type: 'linear',
                          position: 'left',
                          beginAtZero: true,
                          ticks: { stepSize: 1 },
                        },
                        y1: {
                          type: 'linear',
                          position: 'right',
                          min: 1,
                          max: 10,
                          grid: { drawOnChartArea: false },
                        },
                      },
                    }}
                  />
                </div>
              ) : (
                <div className="h-64 rounded-xl border border-dashed border-slate-800 flex items-center justify-center text-xs text-slate-500">
                  No completed appearances recorded for {selectedPlayer.name} yet.
                </div>
              )}
            </div>

            {/* Side-by-Side Comparison or Position Breakdown */}
            <div className="card-surface p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <GitCompare className="h-4 w-4 text-sky-400" />
                    Head-to-Head Player Comparison
                  </h3>
                  <p className="text-xs text-slate-400">
                    Compare recorded metrics with another squad member
                  </p>
                </div>
                <select
                  value={comparePlayerId}
                  onChange={(e) => setComparePlayerId(e.target.value)}
                  className="input-field py-1.5 text-xs w-48"
                  aria-label="Compare against player"
                >
                  <option value="">Select player to compare...</option>
                  {dataset.players
                    .filter((p) => p.id !== selectedPlayer.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.preferred_position})
                      </option>
                    ))}
                </select>
              </div>

              {compareChartData ? (
                <div className="h-64">
                  <Bar
                    data={compareChartData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: {
                        legend: { labels: { boxWidth: 10, color: '#cbd5e1', font: { size: 11 } } },
                      },
                      scales: { y: { beginAtZero: true } },
                    }}
                  />
                </div>
              ) : (
                <div className="space-y-2.5 pt-1">
                  <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-turf-400" />
                    Position-Specific Breakdown ({selectedPlayer.name})
                  </p>
                  {selectedStats.positionBreakdown.length === 0 ? (
                    <div className="h-48 rounded-xl border border-dashed border-slate-800 flex items-center justify-center text-xs text-slate-500">
                      Position ratings appear once completed match appearances are logged.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {selectedStats.positionBreakdown.map((pb) => (
                        <div
                          key={pb.position}
                          className="rounded-xl border border-slate-800 bg-navy-900/60 px-3.5 py-2.5 flex items-center justify-between text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <PositionBadge position={pb.position} size="md" />
                            <div>
                              <p className="font-semibold text-white">
                                {pb.appearances} appearance{pb.appearances === 1 ? '' : 's'}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {pb.wins} win{pb.wins === 1 ? '' : 's'} ({Math.round((pb.wins / pb.appearances) * 100)}%)
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-4 font-mono tabular-nums">
                            <span className="text-turf-400">{pb.goals}G</span>
                            <span className="text-sky-400">{pb.assists}A</span>
                            <span className="text-amber-300 font-bold">
                              {pb.averageRating !== null ? pb.averageRating.toFixed(2) : '—'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Match-by-Match Log for Selected Player */}
          <div className="card-surface overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Activity className="h-4 w-4 text-turf-400" />
                Recorded Match Log — {selectedPlayer.name}
              </h3>
              <span className="text-xs text-slate-400">
                {selectedStats.history.length} match{selectedStats.history.length === 1 ? '' : 'es'}
              </span>
            </div>

            {selectedStats.history.length === 0 ? (
              <p className="p-5 text-xs text-slate-500">No completed matches recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-navy-900/80 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Match</th>
                      <th className="px-4 py-2.5">Format</th>
                      <th className="px-4 py-2.5">Role</th>
                      <th className="px-4 py-2.5">Result</th>
                      <th className="px-4 py-2.5 text-right">Goals</th>
                      <th className="px-4 py-2.5 text-right">Assists</th>
                      <th className="px-4 py-2.5 text-right">Rating</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {[...selectedStats.history].reverse().map((log) => (
                      <tr key={log.matchId} className="hover:bg-slate-800/30">
                        <td className="px-4 py-2.5 font-mono text-slate-400 whitespace-nowrap">
                          {log.matchDate}
                        </td>
                        <td className="px-4 py-2.5">
                          <Link
                            to={`/history?matchId=${log.matchId}`}
                            className="font-semibold text-white hover:text-turf-400"
                          >
                            {log.title}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-300">{log.formatLabel}</td>
                        <td className="px-4 py-2.5">
                          <PositionBadge position={log.roleSlot} />
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums">
                          <span
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-bold ${
                              log.result === 'W'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : log.result === 'D'
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {log.result} ({log.teamScore}-{log.opponentScore})
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-turf-400 tabular-nums">
                          {log.goals}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-sky-400 tabular-nums">
                          {log.assists}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-amber-300 tabular-nums">
                          {log.rating !== null ? log.rating.toFixed(1) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Full Squad Leaderboard Table */}
      <div className="card-surface overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Users className="h-4 w-4 text-turf-400" />
            Squad Performance Table ({sortedSquadStats.length})
          </h2>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                ['goals', 'Goals'],
                ['assists', 'Assists'],
                ['appearances', 'Apps'],
                ['winRate', 'Win %'],
                ['rating', 'Avg Rating'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSquadSort(key)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border ${
                  squadSort === key
                    ? 'border-turf-500 bg-turf-500/20 text-turf-300'
                    : 'border-slate-800 bg-navy-900 text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-navy-900/80 text-[11px] uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-2.5">Player</th>
                <th className="px-4 py-2.5">Pos</th>
                <th className="px-4 py-2.5 text-right">Apps</th>
                <th className="px-4 py-2.5 text-right">
                  <Target className="inline h-3 w-3 mr-1" />G
                </th>
                <th className="px-4 py-2.5 text-right">A</th>
                <th className="px-4 py-2.5 text-right">G+A</th>
                <th className="px-4 py-2.5 text-right">Win %</th>
                <th className="px-4 py-2.5 text-right">CS</th>
                <th className="px-4 py-2.5 text-right">
                  <Award className="inline h-3 w-3 mr-1" />MOTM
                </th>
                <th className="px-4 py-2.5 text-right">Rating</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {sortedSquadStats.map((s) => (
                <tr
                  key={s.playerId}
                  onClick={() => setSearchParams({ playerId: s.playerId })}
                  className={`cursor-pointer transition-colors hover:bg-slate-800/40 ${
                    selectedPlayer?.id === s.playerId ? 'bg-turf-500/10' : ''
                  }`}
                >
                  <td className="px-4 py-2.5 font-semibold text-white">{s.name}</td>
                  <td className="px-4 py-2.5">
                    <PositionBadge position={s.preferredPosition} />
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{s.appearances}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-turf-400 tabular-nums">
                    {s.goals}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-sky-400 tabular-nums">
                    {s.assists}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {s.goalContributions}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {s.winRate !== null ? `${s.winRate}%` : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{s.cleanSheets}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{s.motmAwards}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-amber-300 tabular-nums">
                    {s.averageRating !== null ? s.averageRating.toFixed(2) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
