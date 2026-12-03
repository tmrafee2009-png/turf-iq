import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar } from 'react-chartjs-2';
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Search,
  Sparkles,
  Waypoints,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import { ensureChartsRegistered } from '../lib/charts';
import { PositionBadge } from '../components/common/Avatar';
import { EmptyState } from '../components/common/EmptyState';
import { computeChemistryPairs } from '../utils/chemistry';

ensureChartsRegistered();

export const ChemistryPage: React.FC = () => {
  const { dataset } = useClub();

  const minRequired = dataset.team.scoring_rules.min_matches_for_chemistry;
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [onlySufficient, setOnlySufficient] = useState(false);
  const [includeInactive, setIncludeInactive] = useState(true);

  const pairs = useMemo(
    () =>
      computeChemistryPairs({
        players: dataset.players,
        matches: dataset.matches,
        matchPlayers: dataset.matchPlayers,
        matchEvents: dataset.matchEvents,
        minMatchesRequired: minRequired,
        includeInactive,
      }),
    [
      dataset.matchEvents,
      dataset.matchPlayers,
      dataset.matches,
      dataset.players,
      includeInactive,
      minRequired,
    ],
  );

  const filteredPairs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pairs.filter((pair) => {
      if (onlySufficient && !pair.sufficientData) return false;
      if (
        selectedPlayerId &&
        pair.playerAId !== selectedPlayerId &&
        pair.playerBId !== selectedPlayerId
      ) {
        return false;
      }
      if (q) {
        return (
          pair.playerAName.toLowerCase().includes(q) ||
          pair.playerBName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [onlySufficient, pairs, search, selectedPlayerId]);

  const establishedPairs = useMemo(() => pairs.filter((p) => p.sufficientData), [pairs]);

  const topGoalCombo = useMemo(() => {
    const sorted = [...pairs].sort((a, b) => b.directGoalCombos - a.directGoalCombos);
    return sorted[0] && sorted[0].directGoalCombos > 0 ? sorted[0] : null;
  }, [pairs]);

  const chartData = useMemo(() => {
    const sample = establishedPairs.slice(0, 8);
    if (sample.length === 0) return null;
    return {
      labels: sample.map(
        (p) => `${p.playerAName.split(' ')[0]} + ${p.playerBName.split(' ')[0]} (${p.matchesTogether}m)`,
      ),
      datasets: [
        {
          label: 'Win Rate Together (%)',
          data: sample.map((p) => p.winRateTogether ?? 0),
          backgroundColor: 'rgba(16, 185, 129, 0.8)',
          borderRadius: 6,
        },
        {
          label: 'Direct Goal Combos (G↔A)',
          data: sample.map((p) => p.directGoalCombos),
          backgroundColor: 'rgba(56, 189, 248, 0.8)',
          borderRadius: 6,
        },
      ],
    };
  }, [establishedPairs]);

  if (pairs.length === 0) {
    return (
      <EmptyState
        icon={Waypoints}
        title="No Partnership Data Recorded Yet"
        description="Chemistry metrics are computed strictly from completed matches where teammates played on the same side. Complete at least one match to start tracking pairings."
        action={
          <Link to="/match-builder" className="btn-primary">
            Build a Match
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white">Team Chemistry Engine</h1>
          <p className="text-xs text-slate-400">
            Observed partnership performance based on shared matches, win rates together vs apart, and direct goal-assist combinations.
          </p>
        </div>
      </div>

      {/* Methodological Honesty Notice */}
      <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 flex items-start gap-3 text-xs text-sky-100">
        <Info className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Sample-Size Transparency:</strong> Pairings with fewer than{' '}
          <span className="font-mono font-bold text-white">{minRequired} shared matches</span> are
          flagged as <em>Insufficient Sample</em>. Win rates together vs apart reflect observational
          match outcomes only and do not prove causation on small samples.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="card-surface p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Sampled Pairings
          </p>
          <p className="mt-1.5 font-mono text-2xl font-extrabold text-white tabular-nums">
            {pairs.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            <span className="text-emerald-400 font-semibold">{establishedPairs.length}</span> meet the{' '}
            {minRequired}+ match threshold
          </p>
        </div>

        <div className="card-surface p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-turf-400">
            Strongest Sampled Partnership
          </p>
          {establishedPairs[0] ? (
            <>
              <p className="mt-1.5 text-sm font-bold text-white truncate">
                {establishedPairs[0].playerAName} &amp; {establishedPairs[0].playerBName}
              </p>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                {establishedPairs[0].winRateTogether ?? 0}% win rate across{' '}
                {establishedPairs[0].matchesTogether} shared matches
              </p>
            </>
          ) : (
            <p className="mt-2 text-xs text-slate-500">
              Insufficient data — no pair has {minRequired}+ shared matches yet.
            </p>
          )}
        </div>

        <div className="card-surface p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
            Top Goal-Assist Link
          </p>
          {topGoalCombo ? (
            <>
              <p className="mt-1.5 text-sm font-bold text-white truncate">
                {topGoalCombo.playerAName} ↔ {topGoalCombo.playerBName}
              </p>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                {topGoalCombo.directGoalCombos} direct goal/assist combination
                {topGoalCombo.directGoalCombos === 1 ? '' : 's'}
              </p>
            </>
          ) : (
            <p className="mt-2 text-xs text-slate-500">No assisted goal links recorded yet.</p>
          )}
        </div>
      </div>

      {/* Filters & Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card-surface p-4 space-y-3">
          <h2 className="text-sm font-bold text-white">Filter Partnerships</h2>
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search player name..."
              className="input-field pl-9"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Focus on Specific Player
            </label>
            <select
              value={selectedPlayerId}
              onChange={(e) => setSelectedPlayerId(e.target.value)}
              className="input-field"
            >
              <option value="">All Teammate Pairs</option>
              {dataset.players
                .filter((p) => (includeInactive ? true : p.status === 'active'))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.preferred_position})
                  </option>
                ))}
            </select>
          </div>

          <div className="space-y-2 pt-1 text-xs text-slate-300">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={onlySufficient}
                onChange={(e) => setOnlySufficient(e.target.checked)}
                className="rounded border-slate-700 bg-navy-900"
              />
              Show sufficient data only ({minRequired}+ matches)
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeInactive}
                onChange={(e) => setIncludeInactive(e.target.checked)}
                className="rounded border-slate-700 bg-navy-900"
              />
              Include inactive &amp; former players
            </label>
          </div>
        </div>

        <div className="card-surface p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-white">
                Top Established Partnerships ({minRequired}+ Matches)
              </h2>
              <p className="text-xs text-slate-400">
                Win rate together (%) and direct goal-assist link count
              </p>
            </div>
          </div>

          {chartData ? (
            <div className="h-56">
              <Bar
                data={chartData}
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
            <div className="h-56 rounded-xl border border-dashed border-slate-800 flex flex-col items-center justify-center p-4 text-center text-xs text-slate-500">
              <AlertCircle className="h-5 w-5 text-amber-400 mb-2" />
              No pairing has played {minRequired}+ completed matches together yet. Check the table
              below for early-sample partnerships.
            </div>
          )}
        </div>
      </div>

      {/* Partnerships Table */}
      <div className="card-surface overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-turf-400" />
            Partnership Breakdown ({filteredPairs.length})
          </h2>
        </div>

        {filteredPairs.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">
            No partnerships match your current filter settings.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-navy-900/80 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">Partnership</th>
                  <th className="px-4 py-2.5">Sample Status</th>
                  <th className="px-4 py-2.5 text-right">Shared</th>
                  <th className="px-4 py-2.5 text-right">W-D-L</th>
                  <th className="px-4 py-2.5 text-right">Win % Together</th>
                  <th className="px-4 py-2.5 text-right">Apart Win %</th>
                  <th className="px-4 py-2.5 text-right">GD / Match</th>
                  <th className="px-4 py-2.5 text-right">G↔A Combos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredPairs.map((pair) => (
                  <tr key={`${pair.playerAId}-${pair.playerBId}`} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-white">{pair.playerAName}</span>
                        <PositionBadge position={pair.playerAPosition} />
                        <span className="text-slate-500">&amp;</span>
                        <span className="font-semibold text-white">{pair.playerBName}</span>
                        <PositionBadge position={pair.playerBPosition} />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {pair.sufficientData ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" /> Reliable ({pair.matchesTogether}m)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                          <AlertCircle className="h-3 w-3" /> Low Sample ({pair.matchesTogether}/{pair.minRequiredMatches})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {pair.matchesTogether}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                      {pair.winsTogether}-{pair.drawsTogether}-{pair.lossesTogether}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-turf-400 tabular-nums">
                      {pair.winRateTogether !== null ? `${pair.winRateTogether}%` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-400 tabular-nums">
                      {pair.playerAWinRateApart !== null ? `${pair.playerAWinRateApart}%` : '—'} /{' '}
                      {pair.playerBWinRateApart !== null ? `${pair.playerBWinRateApart}%` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {pair.goalDiffPerMatch !== null
                        ? `${pair.goalDiffPerMatch > 0 ? '+' : ''}${pair.goalDiffPerMatch}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-sky-400 tabular-nums">
                      {pair.directGoalCombos}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
