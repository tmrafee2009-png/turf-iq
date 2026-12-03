import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  Check,
  Clock,
  HelpCircle,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import type { AvailabilityStatus } from '../types/domain';
import { Avatar, PositionBadge } from '../components/common/Avatar';
import { EmptyState } from '../components/common/EmptyState';

function recommendFormatFromHeadcount(confirmedCount: number): {
  formatLabel: string;
  teamASize: number;
  teamBSize: number;
  explanation: string;
} {
  if (confirmedCount < 4) {
    return {
      formatLabel: 'Need more confirmations',
      teamASize: Math.max(1, Math.ceil(confirmedCount / 2)),
      teamBSize: Math.max(1, Math.floor(confirmedCount / 2)),
      explanation: `Only ${confirmedCount} confirmed so far. Wait for more responses or play a small-sided drill.`,
    };
  }
  if (confirmedCount % 2 === 0) {
    const perSide = Math.min(11, confirmedCount / 2);
    return {
      formatLabel: `${perSide}v${perSide}`,
      teamASize: perSide,
      teamBSize: perSide,
      explanation: `Even headcount (${confirmedCount} confirmed) splits cleanly into ${perSide}v${perSide}.`,
    };
  }
  // Odd number of confirmed players: support uneven teams OR even + 1 rotating sub
  const larger = Math.min(11, Math.ceil(confirmedCount / 2));
  const smaller = Math.min(11, Math.floor(confirmedCount / 2));
  return {
    formatLabel: `${larger}v${smaller} (or ${smaller}v${smaller} + 1 sub)`,
    teamASize: larger,
    teamBSize: smaller,
    explanation: `${confirmedCount} confirmed is odd — play uneven ${larger}v${smaller} or run ${smaller}v${smaller} with 1 rotating substitute.`,
  };
}

export const AvailabilityPage: React.FC = () => {
  const {
    dataset,
    currentProfile,
    isAdmin,
    setPlayerAvailability,
    notify,
  } = useClub();

  const upcomingMatches = useMemo(
    () =>
      dataset.matches
        .filter((m) => m.status === 'scheduled' || m.status === 'live' || m.status === 'paused')
        .sort((a, b) => a.match_date.localeCompare(b.match_date)),
    [dataset.matches],
  );

  const [selectedMatchId, setSelectedMatchId] = useState<string>(
    upcomingMatches[0]?.id ?? '',
  );

  const activeMatch =
    upcomingMatches.find((m) => m.id === selectedMatchId) ?? upcomingMatches[0] ?? null;

  const activePlayers = useMemo(
    () => dataset.players.filter((p) => p.status === 'active'),
    [dataset.players],
  );

  const matchAvailMap = useMemo(() => {
    const map = new Map<string, { status: AvailabilityStatus; note: string }>();
    if (!activeMatch) return map;
    for (const av of dataset.availability) {
      if (av.match_id === activeMatch.id) {
        map.set(av.player_id, { status: av.status, note: av.note });
      }
    }
    return map;
  }, [activeMatch, dataset.availability]);

  const counts = useMemo(() => {
    let available = 0;
    let maybe = 0;
    let unavailable = 0;
    let pending = 0;
    for (const p of activePlayers) {
      const st = matchAvailMap.get(p.id)?.status ?? 'pending';
      if (st === 'available') available += 1;
      else if (st === 'maybe') maybe += 1;
      else if (st === 'unavailable') unavailable += 1;
      else pending += 1;
    }
    return { available, maybe, unavailable, pending };
  }, [activePlayers, matchAvailMap]);

  const recommendation = recommendFormatFromHeadcount(counts.available);

  // Historical Attendance Rate per player across completed matches
  const attendanceHistory = useMemo(() => {
    const completedIds = new Set(
      dataset.matches.filter((m) => m.status === 'completed').map((m) => m.id),
    );
    const map = new Map<string, { total: number; present: number; late: number }>();
    for (const mp of dataset.matchPlayers) {
      if (!mp.player_id || !completedIds.has(mp.match_id)) continue;
      const cur = map.get(mp.player_id) ?? { total: 0, present: 0, late: 0 };
      cur.total += 1;
      if (mp.attendance_status === 'present') cur.present += 1;
      else if (mp.attendance_status === 'late') cur.late += 1;
      map.set(mp.player_id, cur);
    }
    return map;
  }, [dataset.matchPlayers, dataset.matches]);

  const handleSetStatus = async (playerId: string, status: AvailabilityStatus, note?: string) => {
    if (!activeMatch) return;
    try {
      const currentNote = note ?? matchAvailMap.get(playerId)?.note ?? '';
      await setPlayerAvailability(activeMatch.id, playerId, status, currentNote);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update availability.');
    }
  };

  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const canEditPlayer = (playerId: string) =>
    isAdmin ||
    (dataset.team.scoring_rules.allow_self_attendance &&
      currentProfile?.linked_player_id === playerId);

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white">
            Availability &amp; Match Check-In
          </h1>
          <p className="text-xs text-slate-400">
            Track player check-ins and dynamically choose the best match format from confirmed headcount.
          </p>
        </div>

        {upcomingMatches.length > 0 && (
          <select
            value={activeMatch?.id ?? ''}
            onChange={(e) => setSelectedMatchId(e.target.value)}
            className="input-field sm:w-72"
            aria-label="Select upcoming match"
          >
            {upcomingMatches.map((m) => (
              <option key={m.id} value={m.id}>
                {m.match_date} — {m.title} ({m.format_label})
              </option>
            ))}
          </select>
        )}
      </div>

      {!activeMatch ? (
        <EmptyState
          icon={CalendarCheck}
          title="No Upcoming Matches Scheduled"
          description="Schedule a match in Match Builder so players can mark themselves available or unavailable."
          action={
            isAdmin ? (
              <Link to="/match-builder" className="btn-primary">
                Schedule a Match
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Summary + Format Suggestion */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="card-surface p-4 lg:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-center">
                <p className="text-[11px] font-semibold text-emerald-300">Confirmed</p>
                <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                  {counts.available}
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-center">
                <p className="text-[11px] font-semibold text-amber-300">Maybe</p>
                <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                  {counts.maybe}
                </p>
              </div>
              <div className="rounded-xl border border-slate-700 bg-navy-900/70 p-3 text-center">
                <p className="text-[11px] font-semibold text-slate-400">Pending</p>
                <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                  {counts.pending}
                </p>
              </div>
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-center">
                <p className="text-[11px] font-semibold text-rose-300">Unavailable</p>
                <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                  {counts.unavailable}
                </p>
              </div>
            </div>

            <div className="card-surface p-4 border-turf-500/30 flex flex-col justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-turf-400 flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5" /> Recommended Format
                </p>
                <p className="mt-1 font-mono text-lg font-extrabold text-white">
                  {recommendation.formatLabel}
                </p>
                <p className="mt-1 text-xs text-slate-400">{recommendation.explanation}</p>
              </div>
              {isAdmin && (
                <Link
                  to={`/match-builder?matchId=${activeMatch.id}&teamA=${recommendation.teamASize}&teamB=${recommendation.teamBSize}`}
                  className="btn-primary py-2 text-xs"
                >
                  Apply to Match Builder
                </Link>
              )}
            </div>
          </div>

          {/* Player Check-In List */}
          <div className="card-surface overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Users className="h-4 w-4 text-turf-400" />
                Active Squad Check-In ({activePlayers.length})
              </h2>
              <span className="text-xs text-slate-400">
                {activeMatch.match_date} at {activeMatch.match_time}
              </span>
            </div>

            {activePlayers.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No active players in the squad yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {activePlayers.map((player) => {
                  const entry = matchAvailMap.get(player.id);
                  const current = entry?.status ?? 'pending';
                  const savedNote = entry?.note ?? '';
                  const draftKey = `${activeMatch.id}::${player.id}`;
                  const noteValue = noteDrafts[draftKey] ?? savedNote;
                  const hist = attendanceHistory.get(player.id);
                  const editable = canEditPlayer(player.id);

                  return (
                    <div
                      key={player.id}
                      className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={player.name}
                          src={player.avatar_url}
                          jerseyNumber={player.jersey_number}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-white">
                              {player.name}
                            </span>
                            <PositionBadge position={player.preferred_position} />
                          </div>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {hist
                              ? `Attendance history: ${hist.present + hist.late}/${hist.total} matches (${Math.round(((hist.present + hist.late) / hist.total) * 100)}%)`
                              : 'No past attendance recorded yet'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        {(editable || savedNote) && (
                          <input
                            type="text"
                            disabled={!editable}
                            value={noteValue}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({ ...prev, [draftKey]: e.target.value }))
                            }
                            onBlur={() => {
                              if (editable && noteValue.trim() !== savedNote.trim()) {
                                void handleSetStatus(player.id, current, noteValue.trim());
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && editable) {
                                e.currentTarget.blur();
                              }
                            }}
                            placeholder="Note (e.g. 10m late)"
                            className="input-field py-1.5 px-2.5 text-xs sm:w-44"
                          />
                        )}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {(
                            [
                              { id: 'available', label: 'In', icon: Check, activeCls: 'bg-emerald-500 text-navy-950 border-emerald-400' },
                              { id: 'maybe', label: 'Maybe', icon: HelpCircle, activeCls: 'bg-amber-500 text-navy-950 border-amber-400' },
                              { id: 'unavailable', label: 'Out', icon: X, activeCls: 'bg-rose-500 text-white border-rose-400' },
                              { id: 'pending', label: 'Pending', icon: Clock, activeCls: 'bg-slate-600 text-white border-slate-500' },
                            ] as const
                          ).map((opt) => {
                            const Icon = opt.icon;
                            const isSelected = current === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={!editable}
                                onClick={() => void handleSetStatus(player.id, opt.id, noteValue.trim())}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all min-h-[36px] ${
                                  isSelected
                                    ? opt.activeCls
                                    : 'border-slate-700 bg-navy-900 text-slate-400 hover:text-white disabled:opacity-40'
                                }`}
                              >
                                <Icon className="h-3.5 w-3.5" />
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
