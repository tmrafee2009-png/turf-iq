import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  Crown,
  Medal,
  Star,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import { Avatar, PositionBadge } from '../components/common/Avatar';
import { EmptyState } from '../components/common/EmptyState';
import { computeAllPlayerStats } from '../utils/analytics';
import { computePlayerAchievements } from '../utils/achievements';

export const LeaderboardsPage: React.FC = () => {
  const { dataset, currentProfile, castPotmVote } = useClub();

  const currentMonthKey = new Date().toISOString().slice(0, 7);

  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonthKey]);
    for (const m of dataset.matches) {
      if (m.match_date.length >= 7) set.add(m.match_date.slice(0, 7));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [currentMonthKey, dataset.matches]);

  const [scope, setScope] = useState<'all_time' | 'monthly'>('all_time');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [selectedBadgePlayerId, setSelectedBadgePlayerId] = useState<string>(
    dataset.players[0]?.id ?? '',
  );

  const scopedStats = useMemo(
    () =>
      computeAllPlayerStats({
        players: dataset.players,
        matches: dataset.matches,
        matchPlayers: dataset.matchPlayers,
        matchEvents: dataset.matchEvents,
        motmVotes: dataset.motmVotes,
        scoringRules: dataset.team.scoring_rules,
        monthKey: scope === 'monthly' ? selectedMonth : undefined,
      }),
    [
      dataset.matchEvents,
      dataset.matchPlayers,
      dataset.matches,
      dataset.motmVotes,
      dataset.players,
      dataset.team.scoring_rules,
      scope,
      selectedMonth,
    ],
  );

  const allTimeStats = useMemo(
    () =>
      computeAllPlayerStats({
        players: dataset.players,
        matches: dataset.matches,
        matchPlayers: dataset.matchPlayers,
        matchEvents: dataset.matchEvents,
        motmVotes: dataset.motmVotes,
        scoringRules: dataset.team.scoring_rules,
      }),
    [
      dataset.matchEvents,
      dataset.matchPlayers,
      dataset.matches,
      dataset.motmVotes,
      dataset.players,
      dataset.team.scoring_rules,
    ],
  );

  const minRatingApps = dataset.team.scoring_rules.min_appearances_for_rating_board;

  const topScorers = useMemo(
    () =>
      [...scopedStats]
        .filter((s) => s.goals > 0)
        .sort((a, b) => b.goals - a.goals || b.assists - a.assists),
    [scopedStats],
  );

  const topAssisters = useMemo(
    () =>
      [...scopedStats]
        .filter((s) => s.assists > 0)
        .sort((a, b) => b.assists - a.assists || b.goals - a.goals),
    [scopedStats],
  );

  const topAppearances = useMemo(
    () =>
      [...scopedStats]
        .filter((s) => s.appearances > 0)
        .sort((a, b) => b.appearances - a.appearances || b.wins - a.wins),
    [scopedStats],
  );

  const topRatings = useMemo(
    () =>
      [...scopedStats]
        .filter((s) => s.averageRating !== null && s.appearances >= minRatingApps)
        .sort((a, b) => (b.averageRating ?? 0) - (a.averageRating ?? 0)),
    [minRatingApps, scopedStats],
  );

  // POTM voting for selectedMonth
  const monthVotes = useMemo(
    () => dataset.potmVotes.filter((v) => v.month_key === selectedMonth),
    [dataset.potmVotes, selectedMonth],
  );

  const myPotmVote = useMemo(
    () =>
      monthVotes.find(
        (v) => v.voter_profile_id === (currentProfile?.id ?? 'demo-admin-profile'),
      ) ?? null,
    [currentProfile?.id, monthVotes],
  );

  const potmTallies = useMemo(() => {
    const map = new Map<string, { name: string; count: number; playerId: string | null }>();
    for (const v of monthVotes) {
      const key = v.nominee_player_id ?? `name:${v.nominee_name_snapshot}`;
      const existing = map.get(key) ?? {
        name: v.nominee_name_snapshot,
        count: 0,
        playerId: v.nominee_player_id,
      };
      existing.count += 1;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [monthVotes]);

  const badgePlayer =
    allTimeStats.find((s) => s.playerId === selectedBadgePlayerId) ?? allTimeStats[0] ?? null;
  const playerBadges = badgePlayer ? computePlayerAchievements(badgePlayer) : [];

  if (dataset.players.length === 0) {
    return (
      <EmptyState
        icon={Trophy}
        title="No Leaderboard Data Yet"
        description="Add players and record matches to populate goal, assist, appearance, and rating leaderboards."
        action={
          <Link to="/players" className="btn-primary">
            Add Players
          </Link>
        }
      />
    );
  }

  const renderBoard = (
    title: string,
    icon: React.ReactNode,
    rows: typeof scopedStats,
    metricLabel: string,
    getValue: (s: (typeof scopedStats)[number]) => string,
    emptyText: string,
  ) => (
    <div className="card-surface overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          {icon}
          {title}
        </h2>
        <span className="text-[11px] uppercase text-slate-500 font-semibold">{metricLabel}</span>
      </div>
      {rows.length === 0 ? (
        <p className="p-6 text-center text-xs text-slate-500">{emptyText}</p>
      ) : (
        <div className="divide-y divide-slate-800/70">
          {rows.slice(0, 6).map((s, idx) => (
            <Link
              key={s.playerId}
              to={`/analytics?playerId=${s.playerId}`}
              className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-800/40 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-5 text-center font-mono text-xs font-extrabold ${
                    idx === 0
                      ? 'text-amber-300'
                      : idx === 1
                        ? 'text-slate-300'
                        : idx === 2
                          ? 'text-amber-600'
                          : 'text-slate-500'
                  }`}
                >
                  #{idx + 1}
                </span>
                <Avatar name={s.name} src={s.avatarUrl} jerseyNumber={s.jerseyNumber} size="xs" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">{s.name}</p>
                  <p className="text-[10px] text-slate-500">
                    {s.appearances} app{s.appearances === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <PositionBadge position={s.preferredPosition} />
                <span className="font-mono text-sm font-extrabold text-turf-400 tabular-nums min-w-[44px] text-right">
                  {getValue(s)}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header & Timeframe Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white">
            Leaderboards &amp; Achievements
          </h1>
          <p className="text-xs text-slate-400">
            Monthly and all-time club honors, milestone badges, and Player of the Month voting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-800 bg-navy-950 p-1">
            <button
              type="button"
              onClick={() => setScope('all_time')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                scope === 'all_time' ? 'bg-turf-500 text-navy-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              All-Time
            </button>
            <button
              type="button"
              onClick={() => setScope('monthly')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                scope === 'monthly' ? 'bg-turf-500 text-navy-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              Monthly
            </button>
          </div>

          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="input-field py-2 text-xs w-36"
            aria-label="Select month"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4 Leaderboards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {renderBoard(
          'Top Scorers',
          <Target className="h-4 w-4 text-turf-400" />,
          topScorers,
          'Goals',
          (s) => String(s.goals),
          'No goals recorded in this period.',
        )}
        {renderBoard(
          'Top Assisters',
          <Award className="h-4 w-4 text-sky-400" />,
          topAssisters,
          'Assists',
          (s) => String(s.assists),
          'No assists recorded in this period.',
        )}
        {renderBoard(
          'Most Appearances',
          <Users className="h-4 w-4 text-emerald-400" />,
          topAppearances,
          'Apps',
          (s) => String(s.appearances),
          'No match appearances in this period.',
        )}
        {renderBoard(
          `Highest Match Rating (Min ${minRatingApps} apps)`,
          <Star className="h-4 w-4 text-amber-400" />,
          topRatings,
          'Avg',
          (s) => (s.averageRating !== null ? s.averageRating.toFixed(2) : '—'),
          `No players meet the ${minRatingApps}-appearance rating threshold yet.`,
        )}
      </div>

      {/* Player of the Month Voting */}
      <div className="card-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Crown className="h-4 w-4 text-amber-400" />
              Player of the Month Voting ({selectedMonth})
            </h2>
            <p className="text-xs text-slate-400">
              Cast or update your vote for standout performance during {selectedMonth}.
            </p>
          </div>
          {potmTallies[0] && (
            <span className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-300">
              Leading: {potmTallies[0].name} ({potmTallies[0].count} vote
              {potmTallies[0].count === 1 ? '' : 's'})
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {dataset.players
            .filter((p) => p.status !== 'left')
            .map((player) => {
              const votesForPlayer =
                potmTallies.find((t) => t.playerId === player.id || t.name === player.name)
                  ?.count ?? 0;
              const isSelected = myPotmVote?.nominee_player_id === player.id;
              return (
                <button
                  key={player.id}
                  type="button"
                  onClick={() => void castPotmVote(selectedMonth, player.id, player.name)}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all ${
                    isSelected
                      ? 'border-amber-400 bg-amber-500/15 text-white'
                      : 'border-slate-800 bg-navy-900/70 text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      name={player.name}
                      src={player.avatar_url}
                      jerseyNumber={player.jersey_number}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold">{player.name}</p>
                      <p className="text-[10px] text-slate-400">{player.preferred_position}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                      {votesForPlayer}
                    </span>
                    <p className="text-[10px] text-slate-500">{isSelected ? 'Your Vote' : 'Vote'}</p>
                  </div>
                </button>
              );
            })}
        </div>
      </div>

      {/* Milestone Achievement Badges */}
      <div className="card-surface p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Medal className="h-4 w-4 text-turf-400" />
              Club Milestone Achievements
            </h2>
            <p className="text-xs text-slate-400">
              All-time career badges unlocked from verified completed match records.
            </p>
          </div>
          <select
            value={badgePlayer?.playerId ?? ''}
            onChange={(e) => setSelectedBadgePlayerId(e.target.value)}
            className="input-field sm:w-64"
            aria-label="Inspect player achievements"
          >
            {allTimeStats.map((s) => (
              <option key={s.playerId} value={s.playerId}>
                {s.name} ({computePlayerAchievements(s).filter((b) => b.unlocked).length}/9 badges)
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {playerBadges.map((badge) => (
            <div
              key={badge.id}
              className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 ${
                badge.unlocked
                  ? 'border-turf-500/40 bg-turf-500/10'
                  : 'border-slate-800 bg-navy-900/50 opacity-75'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-white">{badge.title}</span>
                  <span className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase bg-navy-950 border border-slate-700 text-slate-300">
                    {badge.tier}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">{badge.description}</p>
                <p className="mt-1.5 font-mono text-[11px] font-semibold text-turf-300">
                  {badge.progressText}
                </p>
              </div>
              {badge.unlocked && <CheckCircle2 className="h-4 w-4 text-turf-400 shrink-0" />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
