import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  Award,
  Bot,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  Pause,
  Play,
  Plus,
  Printer,
  Shield,
  Sparkles,
  Square,
  Target,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import type {
  AttendanceStatus,
  MatchEvent,
  MatchEventType,
  MatchPlayer,
  Position,
} from '../types/domain';
import { Avatar, PositionBadge } from '../components/common/Avatar';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { getMotmWinnerForMatch } from '../utils/analytics';
import { isAiConfigured, runAiCoachAnalysis } from '../services/aiCoach';

const EVENT_TYPE_LABELS: Record<MatchEventType, string> = {
  goal: 'Goal',
  penalty_goal: 'Penalty Goal',
  own_goal: 'Own Goal',
  yellow_card: 'Yellow Card',
  red_card: 'Red Card',
  substitution: 'Substitution',
  save: 'Key Save',
  injury: 'Injury',
  note: 'Match Note',
};

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const LiveMatchPage: React.FC = () => {
  const {
    dataset,
    currentProfile,
    playerStats,
    chemistryPairs,
    isAdmin,
    updateMatch,
    addMatchEvent,
    updateMatchEvent,
    deleteMatchEvent,
    addPlayerToMatch,
    removeMatchPlayer,
    updateMatchPlayerRecord,
    completeMatch,
    castMotmVote,
    notify,
  } = useClub();

  const [searchParams, setSearchParams] = useSearchParams();
  const paramMatchId = searchParams.get('matchId');

  const orderedMatches = useMemo(() => {
    const rank = (status: string) =>
      status === 'live' ? 0 : status === 'paused' ? 1 : status === 'scheduled' ? 2 : status === 'completed' ? 3 : 4;
    return [...dataset.matches].sort(
      (a, b) => rank(a.status) - rank(b.status) || b.match_date.localeCompare(a.match_date),
    );
  }, [dataset.matches]);

  const activeMatch = useMemo(
    () =>
      orderedMatches.find((m) => m.id === paramMatchId) ??
      orderedMatches[0] ??
      null,
    [orderedMatches, paramMatchId],
  );

  // Local clock synced from active match
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(activeMatch?.elapsed_seconds ?? 0);
  useEffect(() => {
    setElapsedSeconds(activeMatch?.elapsed_seconds ?? 0);
  }, [activeMatch?.id, activeMatch?.elapsed_seconds]);

  useEffect(() => {
    if (!activeMatch || activeMatch.status !== 'live') return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeMatch?.id, activeMatch?.status]);

  const currentMatchMinute = Math.max(1, Math.ceil(elapsedSeconds / 60));

  const matchPlayers = useMemo(
    () =>
      activeMatch
        ? dataset.matchPlayers
            .filter((mp) => mp.match_id === activeMatch.id)
            .sort((a, b) => (a.is_starter === b.is_starter ? a.slot_index - b.slot_index : a.is_starter ? -1 : 1))
        : [],
    [activeMatch, dataset.matchPlayers],
  );

  const matchEvents = useMemo(
    () =>
      activeMatch
        ? dataset.matchEvents
            .filter((e) => e.match_id === activeMatch.id)
            .sort((a, b) => a.minute - b.minute || a.created_at.localeCompare(b.created_at))
        : [],
    [activeMatch, dataset.matchEvents],
  );

  const matchVotes = useMemo(
    () => (activeMatch ? dataset.motmVotes.filter((v) => v.match_id === activeMatch.id) : []),
    [activeMatch, dataset.motmVotes],
  );

  const motmWinner = useMemo(
    () => (activeMatch ? getMotmWinnerForMatch(activeMatch.id, dataset.motmVotes) : null),
    [activeMatch, dataset.motmVotes],
  );

  const myMotmVote = useMemo(
    () =>
      matchVotes.find((v) => v.voter_profile_id === (currentProfile?.id ?? 'demo-admin-profile')) ??
      null,
    [currentProfile?.id, matchVotes],
  );

  const voteCounts = useMemo(() => {
    const map = new Map<string, { name: string; count: number; playerId: string | null }>();
    for (const v of matchVotes) {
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
  }, [matchVotes]);

  // Event modal state
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<MatchEvent | null>(null);
  const [evtType, setEvtType] = useState<MatchEventType>('goal');
  const [evtSide, setEvtSide] = useState<'A' | 'B'>('A');
  const [evtMinute, setEvtMinute] = useState<number>(1);
  const [evtPlayerId, setEvtPlayerId] = useState<string>('');
  const [evtAssistId, setEvtAssistId] = useState<string>('');
  const [evtSubOnId, setEvtSubOnId] = useState<string>('');
  const [evtNotes, setEvtNotes] = useState<string>('');
  const [savingEvt, setSavingEvt] = useState(false);

  // Add latecomer modal
  const [addPlayerOpen, setAddPlayerOpen] = useState(false);
  const [latePlayerId, setLatePlayerId] = useState('');
  const [lateSide, setLateSide] = useState<'A' | 'B' | 'unassigned'>('A');
  const [lateRole, setLateRole] = useState<Position | 'SUB'>('SUB');

  // Match notes + clock edit + AI report
  const [notesDraft, setNotesDraft] = useState(activeMatch?.notes ?? '');
  useEffect(() => {
    setNotesDraft(activeMatch?.notes ?? '');
  }, [activeMatch?.id, activeMatch?.notes]);

  const [clockEditOpen, setClockEditOpen] = useState(false);
  const [clockMinInput, setClockMinInput] = useState('0');
  const [durationInput, setDurationInput] = useState('60');
  const [generatingAi, setGeneratingAi] = useState(false);
  const [activeTab, setActiveTab] = useState<'timeline' | 'lineups' | 'motm'>('timeline');

  const sideAPlayers = matchPlayers.filter((mp) => mp.side === 'A');
  const sideBPlayers = matchPlayers.filter((mp) => mp.side === 'B');
  const benchPlayers = matchPlayers.filter((mp) => mp.side === 'unassigned');

  const playersNotInMatch = useMemo(() => {
    const presentIds = new Set(matchPlayers.map((mp) => mp.player_id).filter(Boolean));
    return dataset.players.filter((p) => p.status !== 'left' && !presentIds.has(p.id));
  }, [dataset.players, matchPlayers]);

  const activeSquadFallback = useMemo(
    () =>
      dataset.players
        .filter((p) => p.status === 'active')
        .map((p) => ({
          id: `roster-${p.id}`,
          player_id: p.id as string | null,
          player_name_snapshot: p.name,
          role_slot: p.preferred_position as Position | 'SUB',
          is_starter: false,
        })),
    [dataset.players],
  );

  const openNewEventModal = (type: MatchEventType, side: 'A' | 'B' = 'A') => {
    setEditingEvent(null);
    setEvtType(type);
    setEvtSide(side);
    setEvtMinute(currentMatchMinute);
    const sidePool = side === 'A' ? sideAPlayers : sideBPlayers;
    const pool = sidePool.length > 0 ? sidePool : activeSquadFallback;
    setEvtPlayerId(pool[0]?.player_id ?? '');
    setEvtAssistId('');
    setEvtSubOnId(benchPlayers[0]?.player_id ?? '');
    setEvtNotes('');
    setEventModalOpen(true);
  };

  const openEditEventModal = (evt: MatchEvent) => {
    setEditingEvent(evt);
    setEvtType(evt.event_type);
    setEvtSide(evt.team_side);
    setEvtMinute(evt.minute);
    setEvtPlayerId(evt.player_id ?? '');
    setEvtAssistId(evt.assist_player_id ?? '');
    setEvtSubOnId(evt.secondary_player_id ?? '');
    setEvtNotes(evt.notes);
    setEventModalOpen(true);
  };

  const resolvePlayerName = (playerId: string | null, fallback: string): string => {
    if (!playerId) return fallback;
    const fromSheet = matchPlayers.find((mp) => mp.player_id === playerId);
    if (fromSheet) return fromSheet.player_name_snapshot;
    const fromRoster = dataset.players.find((p) => p.id === playerId);
    return fromRoster?.name ?? fallback;
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatch) return;

    const isOpponentGoal =
      activeMatch.match_mode === 'vs_opponent' && evtSide === 'B' && evtType !== 'note';
    const playerName =
      evtType === 'note'
        ? 'Match Official'
        : isOpponentGoal && !evtPlayerId
          ? activeMatch.team_b_name
          : resolvePlayerName(evtPlayerId || null, 'Unspecified Player');

    if (evtType !== 'note' && !evtPlayerId && !isOpponentGoal) {
      notify('error', 'Select a player for this match event.');
      return;
    }

    const assistPlayerId =
      (evtType === 'goal' || evtType === 'penalty_goal') && evtAssistId && evtAssistId !== evtPlayerId
        ? evtAssistId
        : null;
    const assistName = assistPlayerId ? resolvePlayerName(assistPlayerId, '') : null;

    const subOnId = evtType === 'substitution' && evtSubOnId ? evtSubOnId : null;
    const subOnName = subOnId ? resolvePlayerName(subOnId, '') : null;

    const payload = {
      match_id: activeMatch.id,
      team_side: evtSide,
      event_type: evtType,
      minute: Math.max(0, Math.min(180, Number(evtMinute) || 0)),
      player_id: evtPlayerId || null,
      player_name_snapshot: playerName,
      assist_player_id: assistPlayerId,
      assist_player_name_snapshot: assistName,
      secondary_player_id: subOnId,
      secondary_player_name_snapshot: subOnName,
      notes: evtNotes.trim(),
    };

    setSavingEvt(true);
    try {
      if (editingEvent) {
        await updateMatchEvent(editingEvent.id, payload);
      } else {
        await addMatchEvent(payload);
        // For substitutions, automatically reflect starter/sub swap if both rows are on match sheet
        if (evtType === 'substitution' && evtPlayerId && subOnId) {
          const offRow = matchPlayers.find((mp) => mp.player_id === evtPlayerId);
          const onRow = matchPlayers.find((mp) => mp.player_id === subOnId);
          if (offRow) {
            await updateMatchPlayerRecord(offRow.id, { is_starter: false });
          }
          if (onRow) {
            await updateMatchPlayerRecord(onRow.id, {
              side: evtSide,
              is_starter: true,
              role_slot: offRow?.role_slot === 'SUB' ? onRow.preferred_position_snapshot : (offRow?.role_slot ?? 'MID'),
            });
          }
        }
      }
      setEventModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save event.');
    } finally {
      setSavingEvt(false);
    }
  };

  const handleClockAction = async (nextStatus: 'live' | 'paused' | 'scheduled' | 'cancelled') => {
    if (!activeMatch) return;
    try {
      await updateMatch(activeMatch.id, {
        status: nextStatus,
        elapsed_seconds: elapsedSeconds,
      });
      notify('info', `Match status updated to ${nextStatus.toUpperCase()}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update match status.');
    }
  };

  const handleCompleteMatch = async () => {
    if (!activeMatch) return;
    try {
      await updateMatch(activeMatch.id, { elapsed_seconds: elapsedSeconds });
      await completeMatch(activeMatch.id);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to complete match.');
    }
  };

  const handleAddLatePlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatch || !latePlayerId) return;
    const player = dataset.players.find((p) => p.id === latePlayerId);
    if (!player) return;

    await addPlayerToMatch(activeMatch.id, {
      player_id: player.id,
      player_name_snapshot: player.name,
      jersey_snapshot: player.jersey_number,
      preferred_position_snapshot: player.preferred_position,
      side: lateSide,
      role_slot: lateRole,
      slot_index: matchPlayers.length,
      pitch_x: 50,
      pitch_y: lateRole === 'SUB' ? 95 : 50,
      is_starter: lateRole !== 'SUB',
      attendance_status: 'present',
      match_rating: null,
      minutes_played: activeMatch.duration_minutes,
    });
    setLatePlayerId('');
    setAddPlayerOpen(false);
  };

  const handleGenerateAiPostMatchReport = async () => {
    if (!activeMatch) return;
    if (!isAiConfigured()) {
      notify('error', 'Configure an AI API key or proxy in Settings first.');
      return;
    }
    setGeneratingAi(true);
    try {
      const report = await runAiCoachAnalysis({
        promptType: 'post_match_report',
        teamName: dataset.team.name,
        players: dataset.players,
        matches: dataset.matches,
        playerStats,
        chemistryPairs,
        targetMatch: activeMatch,
        targetMatchPlayers: matchPlayers,
        targetMatchEvents: matchEvents,
      });
      await updateMatch(activeMatch.id, { ai_report: report });
      notify('success', 'AI post-match tactical report saved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'AI report generation failed.');
    } finally {
      setGeneratingAi(false);
    }
  };

  if (orderedMatches.length === 0 || !activeMatch) {
    return (
      <EmptyState
        icon={Shield}
        title="No Matches Available"
        description="Build a match in Dynamic Match Builder to start tracking live scores, events, attendance, and Man of the Match voting."
        action={
          isAdmin ? (
            <Link to="/match-builder" className="btn-primary">
              <Plus className="h-4 w-4" /> Create Match
            </Link>
          ) : undefined
        }
      />
    );
  }

  const canVoteMotm = isAdmin || dataset.team.scoring_rules.allow_player_motm_vote;
  const sideSpecificPool =
    evtSide === 'A'
      ? sideAPlayers
      : activeMatch.match_mode === 'internal_split'
        ? sideBPlayers
        : [];
  const sideCandidatesForEvent =
    evtSide === 'B' && activeMatch.match_mode === 'vs_opponent'
      ? []
      : sideSpecificPool.length > 0
        ? sideSpecificPool
        : activeSquadFallback;
  const subOnCandidates = [
    ...benchPlayers,
    ...(evtSide === 'A' ? sideAPlayers : sideBPlayers).filter((mp) => !mp.is_starter),
  ];

  const renderPlayerRow = (mp: MatchPlayer) => {
    const avatarUrl = mp.player_id
      ? dataset.players.find((p) => p.id === mp.player_id)?.avatar_url
      : null;

    return (
      <div
        key={mp.id}
        className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-800/70 last:border-b-0"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Avatar
            name={mp.player_name_snapshot}
            src={avatarUrl}
            jerseyNumber={mp.jersey_snapshot}
            size="sm"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-semibold text-white">
                {mp.player_name_snapshot}
              </span>
              <PositionBadge position={mp.role_slot} />
              {!mp.is_starter && (
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                  Sub
                </span>
              )}
            </div>
            <p className="text-[10px] text-slate-500">
              {mp.side === 'unassigned' ? 'Bench / Pool' : mp.side === 'A' ? activeMatch.team_a_name : activeMatch.team_b_name}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Attendance Status */}
          <select
            disabled={!isAdmin}
            value={mp.attendance_status}
            onChange={(e) =>
              void updateMatchPlayerRecord(mp.id, {
                attendance_status: e.target.value as AttendanceStatus,
              })
            }
            aria-label={`Attendance for ${mp.player_name_snapshot}`}
            className={`rounded-lg border px-2 py-1 text-[11px] font-semibold bg-navy-900 ${
              mp.attendance_status === 'present'
                ? 'border-emerald-500/40 text-emerald-300'
                : mp.attendance_status === 'late'
                  ? 'border-amber-500/40 text-amber-300'
                  : 'border-rose-500/40 text-rose-300'
            }`}
          >
            <option value="present">Present</option>
            <option value="late">Late</option>
            <option value="absent">Absent</option>
          </select>

          {/* Minutes Played */}
          <label className="flex items-center gap-1 rounded-lg border border-slate-700 bg-navy-900 px-2 py-1 text-[11px] text-slate-400">
            <span>Min</span>
            <input
              type="number"
              min={0}
              max={180}
              disabled={!isAdmin}
              defaultValue={mp.minutes_played ?? activeMatch.duration_minutes}
              onBlur={(e) => {
                const val = Math.max(0, Math.min(180, Number.parseInt(e.target.value, 10) || 0));
                if (val !== mp.minutes_played) {
                  void updateMatchPlayerRecord(mp.id, { minutes_played: val });
                }
              }}
              className="w-10 bg-transparent text-right font-mono text-white focus:outline-none tabular-nums"
            />
          </label>

          {/* Rating 1.0 - 10.0 */}
          <label className="flex items-center gap-1 rounded-lg border border-slate-700 bg-navy-900 px-2 py-1 text-[11px] text-slate-400">
            <span>Rtg</span>
            <input
              type="number"
              step="0.1"
              min={1}
              max={10}
              placeholder="—"
              disabled={!isAdmin}
              defaultValue={mp.match_rating ?? ''}
              onBlur={(e) => {
                const raw = e.target.value.trim();
                if (raw === '') {
                  if (mp.match_rating !== null) {
                    void updateMatchPlayerRecord(mp.id, { match_rating: null });
                  }
                  return;
                }
                const parsed = Math.max(1, Math.min(10, Math.round(Number.parseFloat(raw) * 10) / 10));
                if (Number.isFinite(parsed) && parsed !== mp.match_rating) {
                  void updateMatchPlayerRecord(mp.id, { match_rating: parsed });
                }
              }}
              className="w-11 bg-transparent text-right font-mono font-bold text-amber-300 focus:outline-none tabular-nums"
            />
          </label>

          {isAdmin && (
            <button
              type="button"
              onClick={() => void removeMatchPlayer(mp.id)}
              title="Remove from match sheet"
              className="rounded-lg p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Top Bar */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white">Live Match Center</h1>
          <p className="text-xs text-slate-400">
            Real-time scorekeeping, events, substitutions, attendance, ratings &amp; MOTM voting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeMatch.id}
            onChange={(e) => setSearchParams({ matchId: e.target.value })}
            className="input-field sm:w-72"
            aria-label="Select match"
          >
            {orderedMatches.map((m) => (
              <option key={m.id} value={m.id}>
                [{m.status.toUpperCase()}] {m.match_date} — {m.title}
              </option>
            ))}
          </select>
          {isAdmin && (
            <Link to={`/match-builder?matchId=${activeMatch.id}`} className="btn-secondary py-2 text-xs">
              <Edit3 className="h-3.5 w-3.5" /> Edit Lineup
            </Link>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-secondary py-2 text-xs"
          >
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
        </div>
      </div>

      {/* Match Broadcast Scoreboard */}
      <div className="card-surface print-card p-5 space-y-4 border-turf-500/25 bg-gradient-to-br from-navy-800 via-navy-800 to-pitch-800/40">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-bold uppercase text-[11px] ${
                activeMatch.status === 'live'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : activeMatch.status === 'paused'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : activeMatch.status === 'completed'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
              }`}
            >
              {activeMatch.status === 'live' && (
                <span className="h-2 w-2 rounded-full bg-rose-400 animate-ping" />
              )}
              {activeMatch.status}
            </span>
            <span className="font-mono text-turf-400 font-bold">{activeMatch.format_label}</span>
            <span className="text-slate-400">
              {activeMatch.match_date} • {activeMatch.match_time}
              {activeMatch.venue ? ` • ${activeMatch.venue}` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2 font-mono text-xs text-slate-300">
            <Clock className="h-3.5 w-3.5 text-turf-400" />
            <span className="text-base font-extrabold text-white tabular-nums">
              {formatClock(elapsedSeconds)}
            </span>
            <span className="text-slate-400">/ {activeMatch.duration_minutes}m</span>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setClockMinInput(String(Math.floor(elapsedSeconds / 60)));
                  setDurationInput(String(activeMatch.duration_minutes));
                  setClockEditOpen(true);
                }}
                className="no-print text-[11px] text-sky-400 hover:underline ml-1"
              >
                Adjust
              </button>
            )}
          </div>
        </div>

        {/* Scoreboard Row */}
        <div className="grid grid-cols-3 items-center gap-3 py-2">
          <div className="text-center sm:text-right">
            <p className="text-sm sm:text-lg font-extrabold text-white truncate">
              {activeMatch.team_a_name}
            </p>
            <p className="text-[11px] font-mono text-turf-400">
              {activeMatch.team_a_formation} ({activeMatch.team_a_size}p)
            </p>
          </div>

          <div className="flex items-center justify-center gap-2 sm:gap-3">
            <span className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-navy-950/90 border border-slate-700 font-mono text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
              {activeMatch.team_a_score}
            </span>
            <span className="font-mono text-lg text-slate-500">:</span>
            <span className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-navy-950/90 border border-slate-700 font-mono text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
              {activeMatch.team_b_score}
            </span>
          </div>

          <div className="text-center sm:text-left">
            <p className="text-sm sm:text-lg font-extrabold text-white truncate">
              {activeMatch.team_b_name}
            </p>
            <p className="text-[11px] font-mono text-sky-400">
              {activeMatch.team_b_formation} ({activeMatch.team_b_size}p)
            </p>
          </div>
        </div>

        {/* Admin Clock & Status Controls */}
        {isAdmin && (
          <div className="no-print pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {activeMatch.status !== 'live' && (
                <button
                  type="button"
                  onClick={() => void handleClockAction('live')}
                  className="btn-primary py-1.5 px-3 text-xs"
                >
                  <Play className="h-3.5 w-3.5" />
                  {activeMatch.status === 'paused' ? 'Resume Match' : 'Kick Off / Go Live'}
                </button>
              )}
              {activeMatch.status === 'live' && (
                <button
                  type="button"
                  onClick={() => void handleClockAction('paused')}
                  className="btn-secondary py-1.5 px-3 text-xs text-amber-300 border-amber-500/30"
                >
                  <Pause className="h-3.5 w-3.5" />
                  Pause / Half-Time
                </button>
              )}
              {activeMatch.status !== 'completed' && (
                <button
                  type="button"
                  onClick={() => void handleCompleteMatch()}
                  className="btn-secondary py-1.5 px-3 text-xs text-emerald-300 border-emerald-500/30"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Full Time (Save Stats)
                </button>
              )}
              {activeMatch.status === 'scheduled' && (
                <button
                  type="button"
                  onClick={() => void handleClockAction('cancelled')}
                  className="btn-ghost py-1.5 px-2.5 text-xs text-rose-300"
                >
                  <Square className="h-3.5 w-3.5" />
                  Cancel
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => openNewEventModal('goal', 'A')}
                className="rounded-lg border border-turf-500/40 bg-turf-500/15 px-2.5 py-1.5 text-xs font-semibold text-turf-300 hover:bg-turf-500/25"
              >
                + Goal ({activeMatch.team_a_name.split(' ')[0]})
              </button>
              <button
                type="button"
                onClick={() => openNewEventModal('goal', 'B')}
                className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/25"
              >
                + Goal ({activeMatch.team_b_name.split(' ')[0]})
              </button>
              <button
                type="button"
                onClick={() => openNewEventModal('substitution', 'A')}
                className="rounded-lg border border-slate-700 bg-navy-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600"
              >
                + Sub
              </button>
              <button
                type="button"
                onClick={() => openNewEventModal('yellow_card', 'A')}
                className="rounded-lg border border-slate-700 bg-navy-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600"
              >
                + Card / Event
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Section Tabs */}
      <div className="no-print flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: 'timeline', label: `Match Timeline (${matchEvents.length})`, icon: Target },
            { id: 'lineups', label: `Attendance & Ratings (${matchPlayers.length})`, icon: Users },
            { id: 'motm', label: `MOTM & Match Report (${matchVotes.length})`, icon: Award },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'border-turf-500/50 bg-turf-500/15 text-turf-300'
                  : 'border-slate-800 bg-navy-800 text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Timeline */}
      {activeTab === 'timeline' && (
        <div className="card-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">Event Timeline</h2>
            {isAdmin && (
              <button
                type="button"
                onClick={() => openNewEventModal('note', 'A')}
                className="text-xs font-semibold text-turf-400 hover:underline"
              >
                + Add Match Note
              </button>
            )}
          </div>

          {matchEvents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-500">
              No events logged yet. Record goals, assists, cards, saves, or substitutions above.
            </div>
          ) : (
            <div className="space-y-2">
              {matchEvents.map((evt) => {
                const isSideA = evt.team_side === 'A';
                const teamLabel = isSideA ? activeMatch.team_a_name : activeMatch.team_b_name;
                return (
                  <div
                    key={evt.id}
                    className="rounded-xl border border-slate-800 bg-navy-900/70 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-xs font-bold text-turf-400 w-9 shrink-0 tabular-nums">
                        {evt.minute}&apos;
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase shrink-0 ${
                          evt.event_type === 'goal' || evt.event_type === 'penalty_goal'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : evt.event_type === 'own_goal'
                              ? 'bg-rose-500/20 text-rose-300'
                              : evt.event_type === 'yellow_card'
                                ? 'bg-amber-500/20 text-amber-300'
                                : evt.event_type === 'red_card'
                                  ? 'bg-rose-600/25 text-rose-200'
                                  : evt.event_type === 'substitution'
                                    ? 'bg-sky-500/20 text-sky-300'
                                    : 'bg-slate-700 text-slate-200'
                        }`}
                      >
                        {EVENT_TYPE_LABELS[evt.event_type]}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {evt.event_type === 'substitution'
                            ? `OFF: ${evt.player_name_snapshot}${evt.secondary_player_name_snapshot ? ` → ON: ${evt.secondary_player_name_snapshot}` : ''}`
                            : evt.player_name_snapshot}
                          {evt.assist_player_name_snapshot && (
                            <span className="font-normal text-slate-400">
                              {' '}
                              (Assist: {evt.assist_player_name_snapshot})
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {teamLabel}
                          {evt.notes ? ` • ${evt.notes}` : ''}
                        </p>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="no-print flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditEventModal(evt)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                          title="Edit event"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteMatchEvent(evt.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                          title="Delete event"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Attendance, Minutes & Ratings */}
      {activeTab === 'lineups' && (
        <div className="space-y-4">
          {isAdmin && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setLatePlayerId(playersNotInMatch[0]?.id ?? '');
                  setAddPlayerOpen(true);
                }}
                disabled={playersNotInMatch.length === 0}
                className="btn-secondary text-xs py-2"
              >
                <UserPlus className="h-3.5 w-3.5 text-turf-400" />
                Add Player to Match Sheet ({playersNotInMatch.length} available)
              </button>
            </div>
          )}

          <div
            className={`grid gap-4 ${
              activeMatch.match_mode === 'internal_split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            <div className="card-surface overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-turf-500/5">
                <span className="text-xs font-bold text-turf-300">
                  {activeMatch.team_a_name} ({sideAPlayers.length})
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {activeMatch.team_a_formation}
                </span>
              </div>
              {sideAPlayers.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">No players assigned to Side A.</p>
              ) : (
                sideAPlayers.map(renderPlayerRow)
              )}
            </div>

            {activeMatch.match_mode === 'internal_split' && (
              <div className="card-surface overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-sky-500/5">
                  <span className="text-xs font-bold text-sky-300">
                    {activeMatch.team_b_name} ({sideBPlayers.length})
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    {activeMatch.team_b_formation}
                  </span>
                </div>
                {sideBPlayers.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">No players assigned to Side B.</p>
                ) : (
                  sideBPlayers.map(renderPlayerRow)
                )}
              </div>
            )}
          </div>

          {benchPlayers.length > 0 && (
            <div className="card-surface overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300">
                  Substitutes / Unassigned Bench ({benchPlayers.length})
                </span>
              </div>
              {benchPlayers.map(renderPlayerRow)}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MOTM Voting & Match Report */}
      {activeTab === 'motm' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* MOTM Voting */}
          <div className="card-surface p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Award className="h-4 w-4 text-amber-400" />
                  Man of the Match Voting
                </h2>
                <p className="text-xs text-slate-400">
                  {canVoteMotm
                    ? 'Select the standout performer from this match.'
                    : 'Only Team Admins can record MOTM votes per club rules.'}
                </p>
              </div>
              {motmWinner && (
                <span className="rounded-lg bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 text-xs font-bold text-amber-300">
                  Leader: {motmWinner.playerName} ({motmWinner.voteCount})
                </span>
              )}
            </div>

            {matchPlayers.length === 0 ? (
              <p className="text-xs text-slate-500">No match participants to vote on yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {matchPlayers
                  .filter((mp) => mp.attendance_status !== 'absent')
                  .map((mp) => {
                    const isVoted =
                      myMotmVote &&
                      ((mp.player_id && myMotmVote.nominee_player_id === mp.player_id) ||
                        myMotmVote.nominee_name_snapshot === mp.player_name_snapshot);
                    const tally =
                      voteCounts.find(
                        (vc) =>
                          (mp.player_id && vc.playerId === mp.player_id) ||
                          vc.name === mp.player_name_snapshot,
                      )?.count ?? 0;

                    return (
                      <button
                        key={mp.id}
                        type="button"
                        disabled={!canVoteMotm}
                        onClick={() =>
                          void castMotmVote(
                            activeMatch.id,
                            mp.player_id,
                            mp.player_name_snapshot,
                          )
                        }
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-all ${
                          isVoted
                            ? 'border-amber-400 bg-amber-500/15 text-white'
                            : 'border-slate-800 bg-navy-900/70 text-slate-300 hover:border-slate-700 disabled:opacity-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{mp.player_name_snapshot}</p>
                          <p className="text-[10px] text-slate-400">
                            {mp.role_slot}
                            {mp.match_rating ? ` • Rtg ${mp.match_rating.toFixed(1)}` : ''}
                          </p>
                        </div>
                        <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                          {tally} vote{tally === 1 ? '' : 's'}
                        </span>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Match Notes & Post-Match Tactical Report */}
          <div className="card-surface p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <FileText className="h-4 w-4 text-turf-400" />
                Match Notes &amp; Tactical Report
              </h2>
              <Link
                to={`/history?matchId=${activeMatch.id}`}
                className="text-xs font-semibold text-turf-400 hover:underline"
              >
                Printable Sheet
              </Link>
            </div>

            <div className="space-y-2">
              <textarea
                rows={3}
                disabled={!isAdmin}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Key tactical observations, turf conditions, turning points..."
                className="input-field text-xs"
              />
              {isAdmin && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await updateMatch(activeMatch.id, { notes: notesDraft.trim() });
                      notify('success', 'Match notes saved.');
                    }}
                    className="btn-secondary py-1.5 px-3 text-xs"
                  >
                    Save Notes
                  </button>
                  <button
                    type="button"
                    disabled={generatingAi}
                    onClick={() => void handleGenerateAiPostMatchReport()}
                    className="btn-primary py-1.5 px-3 text-xs"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    {generatingAi ? 'Generating AI Report...' : 'Generate AI Post-Match Report'}
                  </button>
                </div>
              )}
            </div>

            {activeMatch.ai_report ? (
              <div className="rounded-xl border border-turf-500/30 bg-navy-900/80 p-3.5 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-turf-400 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" /> Saved AI Post-Match Report
                </p>
                <div className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {activeMatch.ai_report}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-800 bg-navy-900/50 p-3 text-xs text-slate-400">
                {isAiConfigured()
                  ? 'Click "Generate AI Post-Match Report" to analyze this match using your configured AI provider.'
                  : 'No AI API key is currently configured. Add one in Settings (or .env) to generate AI post-match reports, or record manual notes above.'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Event Create / Edit Modal */}
      <Modal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title={editingEvent ? 'Edit Match Event' : 'Record Match Event'}
        maxWidth="md"
      >
        <form onSubmit={handleSaveEvent} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Event Type</label>
              <select
                value={evtType}
                onChange={(e) => setEvtType(e.target.value as MatchEventType)}
                className="input-field"
              >
                {(Object.keys(EVENT_TYPE_LABELS) as MatchEventType[]).map((t) => (
                  <option key={t} value={t}>
                    {EVENT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Team Side</label>
              <select
                value={evtSide}
                onChange={(e) => {
                  const s = e.target.value as 'A' | 'B';
                  setEvtSide(s);
                  const pool = s === 'A' ? sideAPlayers : sideBPlayers;
                  setEvtPlayerId(pool[0]?.player_id ?? '');
                  setEvtAssistId('');
                }}
                className="input-field"
              >
                <option value="A">{activeMatch.team_a_name} (Side A)</option>
                <option value="B">{activeMatch.team_b_name} (Side B)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Minute</label>
              <input
                type="number"
                min={0}
                max={180}
                value={evtMinute}
                onChange={(e) => setEvtMinute(Number(e.target.value) || 0)}
                className="input-field"
              />
            </div>
          </div>

          {evtType !== 'note' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {evtType === 'substitution' ? 'Player Coming OFF' : 'Player'}
                </label>
                {activeMatch.match_mode === 'vs_opponent' && evtSide === 'B' ? (
                  <div className="rounded-xl border border-slate-700 bg-navy-900 px-3 py-2.5 text-xs text-slate-300">
                    External Opponent ({activeMatch.team_b_name})
                  </div>
                ) : (
                  <select
                    value={evtPlayerId}
                    onChange={(e) => setEvtPlayerId(e.target.value)}
                    className="input-field"
                  >
                    <option value="">Select player...</option>
                    {sideCandidatesForEvent.map((mp) => (
                      <option key={mp.id} value={mp.player_id ?? ''}>
                        {mp.player_name_snapshot} ({mp.role_slot})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {(evtType === 'goal' || evtType === 'penalty_goal') &&
                !(activeMatch.match_mode === 'vs_opponent' && evtSide === 'B') && (
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Assist (Optional)
                    </label>
                    <select
                      value={evtAssistId}
                      onChange={(e) => setEvtAssistId(e.target.value)}
                      className="input-field"
                    >
                      <option value="">Unassisted / Solo</option>
                      {sideCandidatesForEvent
                        .filter((mp) => mp.player_id && mp.player_id !== evtPlayerId)
                        .map((mp) => (
                          <option key={mp.id} value={mp.player_id ?? ''}>
                            {mp.player_name_snapshot}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

              {evtType === 'substitution' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Player Coming ON <ArrowLeftRight className="inline h-3 w-3 text-sky-400" />
                  </label>
                  <select
                    value={evtSubOnId}
                    onChange={(e) => setEvtSubOnId(e.target.value)}
                    className="input-field"
                  >
                    <option value="">Select substitute...</option>
                    {subOnCandidates.map((mp) => (
                      <option key={mp.id} value={mp.player_id ?? ''}>
                        {mp.player_name_snapshot} ({mp.role_slot})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Notes (Optional)</label>
            <input
              type="text"
              value={evtNotes}
              onChange={(e) => setEvtNotes(e.target.value)}
              placeholder="e.g. Top corner volley, tactical change..."
              className="input-field"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEventModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={savingEvt} className="btn-primary">
              {savingEvt ? 'Saving...' : editingEvent ? 'Update Event' : 'Save Event'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Latecomer Player Modal */}
      <Modal
        open={addPlayerOpen}
        onClose={() => setAddPlayerOpen(false)}
        title="Add Player to Match Sheet"
        maxWidth="sm"
      >
        <form onSubmit={handleAddLatePlayer} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Player</label>
            <select
              value={latePlayerId}
              onChange={(e) => setLatePlayerId(e.target.value)}
              className="input-field"
              required
            >
              <option value="">Select player...</option>
              {playersNotInMatch.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.preferred_position})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Side</label>
              <select
                value={lateSide}
                onChange={(e) => setLateSide(e.target.value as 'A' | 'B' | 'unassigned')}
                className="input-field"
              >
                <option value="A">{activeMatch.team_a_name}</option>
                {activeMatch.match_mode === 'internal_split' && (
                  <option value="B">{activeMatch.team_b_name}</option>
                )}
                <option value="unassigned">Bench / Unassigned</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Role Slot</label>
              <select
                value={lateRole}
                onChange={(e) => setLateRole(e.target.value as Position | 'SUB')}
                className="input-field"
              >
                <option value="SUB">SUB</option>
                <option value="GK">GK</option>
                <option value="DEF">DEF</option>
                <option value="MID">MID</option>
                <option value="FWD">FWD</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddPlayerOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Add to Match
            </button>
          </div>
        </form>
      </Modal>

      {/* Adjust Match Clock & Duration Modal */}
      <Modal
        open={clockEditOpen}
        onClose={() => setClockEditOpen(false)}
        title="Adjust Match Clock & Duration"
        maxWidth="sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const mins = Math.max(0, Math.min(180, Number.parseInt(clockMinInput, 10) || 0));
            const dur = Math.max(5, Math.min(180, Number.parseInt(durationInput, 10) || 60));
            const nextSec = mins * 60;
            setElapsedSeconds(nextSec);
            await updateMatch(activeMatch.id, { elapsed_seconds: nextSec, duration_minutes: dur });
            setClockEditOpen(false);
            notify('success', 'Match clock updated.');
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Elapsed Minutes
              </label>
              <input
                type="number"
                min={0}
                max={180}
                value={clockMinInput}
                onChange={(e) => setClockMinInput(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Match Duration (mins)
              </label>
              <input
                type="number"
                min={5}
                max={180}
                value={durationInput}
                onChange={(e) => setDurationInput(e.target.value)}
                className="input-field"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setClockEditOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Save Clock
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
