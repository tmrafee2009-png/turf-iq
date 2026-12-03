import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  CheckSquare,
  PlayCircle,
  Save,
  Scale,
  Shuffle,
  Sliders,
  Sparkles,
  Users,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import type { MatchMode, MatchPlayer, Player } from '../types/domain';
import {
  buildFormationSlots,
  getDefaultFormationId,
  getFormationsForSize,
  parseCustomFormation,
} from '../utils/formations';
import {
  generateBalancedTeams,
  generateRandomTeams,
  getEffectivePlayerRating,
} from '../utils/teamGenerator';
import {
  DraggablePoolChip,
  TacticalPitch,
  type PitchNodeAssignment,
} from '../components/tactics/TacticalPitch';
import { EmptyState } from '../components/common/EmptyState';

interface SlotMap {
  A: Array<string | null>;
  B: Array<string | null>;
}

const UnassignedDropBench: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { setNodeRef, isOver } = useDroppable({ id: 'pool::unassigned' });
  return (
    <div
      ref={setNodeRef}
      className={`rounded-xl border p-3 transition-colors ${
        isOver
          ? 'border-amber-400 bg-amber-500/10'
          : 'border-slate-800 bg-navy-900/70'
      }`}
    >
      {children}
    </div>
  );
};

export const MatchBuilderPage: React.FC = () => {
  const {
    dataset,
    playerStats,
    isAdmin,
    createMatch,
    updateMatch,
    saveMatchLineup,
    notify,
  } = useClub();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const editingMatchId = searchParams.get('matchId');
  const existingMatch = useMemo(
    () => dataset.matches.find((m) => m.id === editingMatchId) ?? null,
    [dataset.matches, editingMatchId],
  );

  const paramTeamA = Number.parseInt(searchParams.get('teamA') || '', 10);
  const paramTeamB = Number.parseInt(searchParams.get('teamB') || '', 10);

  const [title, setTitle] = useState(
    existingMatch?.title ?? 'Turf Match Session',
  );
  const [matchDate, setMatchDate] = useState(
    existingMatch?.match_date ?? new Date().toISOString().slice(0, 10),
  );
  const [matchTime, setMatchTime] = useState(existingMatch?.match_time ?? '20:00');
  const [venue, setVenue] = useState(existingMatch?.venue ?? '');
  const [matchMode, setMatchMode] = useState<MatchMode>(
    existingMatch?.match_mode ?? 'internal_split',
  );
  const [opponentName, setOpponentName] = useState(existingMatch?.opponent_name ?? '');
  const [teamAName, setTeamAName] = useState(existingMatch?.team_a_name ?? 'Emerald Bibs');
  const [teamBName, setTeamBName] = useState(existingMatch?.team_b_name ?? 'Slate XI');
  const [durationMinutes, setDurationMinutes] = useState(
    existingMatch?.duration_minutes ?? 60,
  );

  const [teamASize, setTeamASize] = useState<number>(
    Number.isFinite(paramTeamA) && paramTeamA >= 1
      ? paramTeamA
      : existingMatch?.team_a_size ?? 6,
  );
  const [teamBSize, setTeamBSize] = useState<number>(
    Number.isFinite(paramTeamB) && paramTeamB >= 1
      ? paramTeamB
      : existingMatch?.team_b_size ?? 6,
  );

  const [teamAFormation, setTeamAFormation] = useState<string>(
    existingMatch?.team_a_formation ?? getDefaultFormationId(teamASize),
  );
  const [teamBFormation, setTeamBFormation] = useState<string>(
    existingMatch?.team_b_formation ?? getDefaultFormationId(teamBSize),
  );
  const [customFormA, setCustomFormA] = useState('');
  const [customFormB, setCustomFormB] = useState('');

  const [includeInactive, setIncludeInactive] = useState(false);
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>(() => {
    if (existingMatch) {
      const existingIds = dataset.matchPlayers
        .filter((mp) => mp.match_id === existingMatch.id && mp.player_id)
        .map((mp) => mp.player_id as string);
      if (existingIds.length > 0) return existingIds;
    }
    return dataset.players.filter((p) => p.status === 'active').map((p) => p.id);
  });

  const [slotAssignments, setSlotAssignments] = useState<SlotMap>(() => {
    const aArr = Array<string | null>(teamASize).fill(null);
    const bArr = Array<string | null>(teamBSize).fill(null);
    if (existingMatch) {
      const rows = dataset.matchPlayers.filter((mp) => mp.match_id === existingMatch.id);
      for (const r of rows) {
        if (!r.player_id) continue;
        if (r.side === 'A' && r.slot_index >= 0 && r.slot_index < teamASize) {
          aArr[r.slot_index] = r.player_id;
        } else if (r.side === 'B' && r.slot_index >= 0 && r.slot_index < teamBSize) {
          bArr[r.slot_index] = r.player_id;
        }
      }
    }
    return { A: aArr, B: bArr };
  });

  const [activePitchTab, setActivePitchTab] = useState<'A' | 'B'>('A');
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const statsMap = useMemo(
    () => new Map(playerStats.map((s) => [s.playerId, s])),
    [playerStats],
  );

  // Sync formation defaults and array length when team sizes change
  useEffect(() => {
    const presetsA = getFormationsForSize(teamASize);
    if (!presetsA.some((p) => p.id === teamAFormation) && !parseCustomFormation(teamAFormation, teamASize)) {
      setTeamAFormation(presetsA[0].id);
    }
    setSlotAssignments((prev) => ({
      ...prev,
      A: Array.from({ length: teamASize }, (_, idx) => prev.A[idx] ?? null),
    }));
  }, [teamASize, teamAFormation]);

  useEffect(() => {
    const presetsB = getFormationsForSize(teamBSize);
    if (!presetsB.some((p) => p.id === teamBFormation) && !parseCustomFormation(teamBFormation, teamBSize)) {
      setTeamBFormation(presetsB[0].id);
    }
    setSlotAssignments((prev) => ({
      ...prev,
      B: Array.from({ length: teamBSize }, (_, idx) => prev.B[idx] ?? null),
    }));
  }, [teamBSize, teamBFormation]);

  useEffect(() => {
    if (matchMode === 'vs_opponent') {
      setTeamAName(dataset.team.name);
      setTeamBName(opponentName.trim() || 'Opponent');
    }
  }, [dataset.team.name, matchMode, opponentName]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
  );

  const eligiblePool = useMemo(
    () =>
      dataset.players.filter((p) =>
        includeInactive ? p.status !== 'left' : p.status === 'active',
      ),
    [dataset.players, includeInactive],
  );

  const playerMap = useMemo(
    () => new Map(dataset.players.map((p) => [p.id, p])),
    [dataset.players],
  );

  const selectedPlayers = useMemo(
    () =>
      selectedPlayerIds
        .map((id) => playerMap.get(id))
        .filter((p): p is Player => Boolean(p)),
    [playerMap, selectedPlayerIds],
  );

  const availabilityByPlayer = useMemo(() => {
    const map = new Map<string, string>();
    if (!existingMatch) return map;
    for (const av of dataset.availability) {
      if (av.match_id === existingMatch.id) {
        map.set(av.player_id, av.status);
      }
    }
    return map;
  }, [dataset.availability, existingMatch]);

  const slotsA = useMemo(
    () => buildFormationSlots(teamASize, teamAFormation),
    [teamAFormation, teamASize],
  );
  const slotsB = useMemo(
    () => buildFormationSlots(teamBSize, teamBFormation),
    [teamBFormation, teamBSize],
  );

  const nodesA: PitchNodeAssignment[] = slotsA.map((slot, idx) => {
    const pid = slotAssignments.A[idx] ?? null;
    const player = pid ? playerMap.get(pid) ?? null : null;
    return {
      slot,
      player,
      effectiveRating: player ? getEffectivePlayerRating(player, statsMap) : null,
    };
  });

  const nodesB: PitchNodeAssignment[] = slotsB.map((slot, idx) => {
    const pid = slotAssignments.B[idx] ?? null;
    const player = pid ? playerMap.get(pid) ?? null : null;
    return {
      slot,
      player,
      effectiveRating: player ? getEffectivePlayerRating(player, statsMap) : null,
    };
  });

  const assignedSet = useMemo(() => {
    const s = new Set<string>();
    slotAssignments.A.forEach((id) => id && s.add(id));
    slotAssignments.B.forEach((id) => id && s.add(id));
    return s;
  }, [slotAssignments]);

  const unassignedPlayers = useMemo(
    () => selectedPlayers.filter((p) => !assignedSet.has(p.id)),
    [assignedSet, selectedPlayers],
  );

  const balanceMetrics = useMemo(() => {
    const calcSide = (ids: Array<string | null>) => {
      const assigned = ids
        .map((id) => (id ? playerMap.get(id) : undefined))
        .filter((p): p is Player => Boolean(p));
      if (assigned.length === 0) return { count: 0, avg: 0 };
      const sum = assigned.reduce(
        (acc, p) => acc + getEffectivePlayerRating(p, statsMap),
        0,
      );
      return { count: assigned.length, avg: Math.round((sum / assigned.length) * 100) / 100 };
    };
    const a = calcSide(slotAssignments.A);
    const b = calcSide(slotAssignments.B);
    return {
      aAvg: a.avg,
      bAvg: b.avg,
      diff: Math.round(Math.abs(a.avg - b.avg) * 100) / 100,
    };
  }, [playerMap, slotAssignments, statsMap]);

  const moveOrSwapPlayer = (
    playerId: string,
    toSide: 'A' | 'B' | 'unassigned',
    toSlotIndex: number,
  ) => {
    setSlotAssignments((prev) => {
      const nextA = [...prev.A];
      const nextB = [...prev.B];

      // Locate source position of dragged/selected player
      const srcAIdx = nextA.indexOf(playerId);
      const srcBIdx = nextB.indexOf(playerId);

      // Remove from source first
      if (srcAIdx !== -1) nextA[srcAIdx] = null;
      if (srcBIdx !== -1) nextB[srcBIdx] = null;

      if (toSide === 'unassigned') {
        return { A: nextA, B: nextB };
      }

      const targetArr = toSide === 'A' ? nextA : nextB;
      const displaced = targetArr[toSlotIndex] ?? null;
      targetArr[toSlotIndex] = playerId;

      // If target slot had a player and source was a pitch slot, swap them!
      if (displaced && displaced !== playerId) {
        if (srcAIdx !== -1) nextA[srcAIdx] = displaced;
        else if (srcBIdx !== -1) nextB[srcBIdx] = displaced;
      }

      return { A: nextA, B: nextB };
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const activeData = event.active.data.current as
      | { playerId: string; fromSide: 'A' | 'B' | 'unassigned'; fromSlotIndex: number }
      | undefined;
    if (!activeData || !event.over) return;

    const overId = String(event.over.id);
    if (overId === 'pool::unassigned') {
      moveOrSwapPlayer(activeData.playerId, 'unassigned', -1);
      return;
    }

    const overData = event.over.data.current as
      | { toSide: 'A' | 'B'; toSlotIndex: number }
      | undefined;
    if (overData) {
      moveOrSwapPlayer(activeData.playerId, overData.toSide, overData.toSlotIndex);
    }
  };

  const handleSelectSlot = (
    side: 'A' | 'B',
    slotIndex: number,
    currentPlayerId: string | null,
  ) => {
    if (selectedTokenId) {
      if (selectedTokenId === currentPlayerId) {
        setSelectedTokenId(null);
      } else {
        moveOrSwapPlayer(selectedTokenId, side, slotIndex);
        setSelectedTokenId(null);
      }
      return;
    }
    if (currentPlayerId) {
      setSelectedTokenId(currentPlayerId);
    }
  };

  const applyFormatPreset = (size: number) => {
    setTeamASize(size);
    setTeamBSize(matchMode === 'vs_opponent' ? size : size);
  };

  const runGenerator = (kind: 'balanced' | 'random') => {
    if (selectedPlayers.length === 0) {
      notify('error', 'Select available players first before generating lineups.');
      return;
    }
    const targetBSize = matchMode === 'vs_opponent' ? 0 : teamBSize;
    const res =
      kind === 'balanced'
        ? generateBalancedTeams(
            selectedPlayers,
            teamASize,
            targetBSize,
            teamAFormation,
            teamBFormation,
            statsMap,
          )
        : generateRandomTeams(
            selectedPlayers,
            teamASize,
            targetBSize,
            teamAFormation,
            teamBFormation,
            statsMap,
          );

    const nextA = Array<string | null>(teamASize).fill(null);
    const nextB = Array<string | null>(teamBSize).fill(null);

    res.teamA.forEach((a) => {
      if (a.slot && a.slot.slotIndex < teamASize) {
        nextA[a.slot.slotIndex] = a.player.id;
      }
    });
    res.teamB.forEach((b) => {
      if (b.slot && b.slot.slotIndex < teamBSize) {
        nextB[b.slot.slotIndex] = b.player.id;
      }
    });

    setSlotAssignments({ A: nextA, B: nextB });
    notify(
      'success',
      kind === 'balanced'
        ? `Generated balanced squads (Rating diff: ${res.ratingDiff.toFixed(2)})`
        : 'Generated randomized teams.',
    );
  };

  const formatLabel =
    teamASize === teamBSize ? `${teamASize}v${teamBSize}` : `${teamASize}v${teamBSize}`;

  const handleSaveMatch = async (launchLive: boolean) => {
    if (!title.trim()) {
      notify('error', 'Match title is required.');
      return;
    }

    const existingByPlayerId = new Map(
      existingMatch
        ? dataset.matchPlayers
            .filter((mp) => mp.match_id === existingMatch.id && mp.player_id)
            .map((mp) => [mp.player_id as string, mp])
        : [],
    );

    const lineupRows: Array<Omit<MatchPlayer, 'id' | 'match_id' | 'created_at'>> = [];

    nodesA.forEach((node) => {
      if (!node.player) return;
      const prevRow = existingByPlayerId.get(node.player.id);
      lineupRows.push({
        player_id: node.player.id,
        player_name_snapshot: node.player.name,
        jersey_snapshot: node.player.jersey_number,
        preferred_position_snapshot: node.player.preferred_position,
        side: 'A',
        role_slot: node.slot.role,
        slot_index: node.slot.slotIndex,
        pitch_x: node.slot.x,
        pitch_y: node.slot.y,
        is_starter: true,
        attendance_status: prevRow?.attendance_status ?? 'present',
        match_rating: prevRow?.match_rating ?? null,
        minutes_played: prevRow?.minutes_played ?? durationMinutes,
      });
    });

    if (matchMode === 'internal_split') {
      nodesB.forEach((node) => {
        if (!node.player) return;
        const prevRow = existingByPlayerId.get(node.player.id);
        lineupRows.push({
          player_id: node.player.id,
          player_name_snapshot: node.player.name,
          jersey_snapshot: node.player.jersey_number,
          preferred_position_snapshot: node.player.preferred_position,
          side: 'B',
          role_slot: node.slot.role,
          slot_index: node.slot.slotIndex,
          pitch_x: node.slot.x,
          pitch_y: node.slot.y,
          is_starter: true,
          attendance_status: prevRow?.attendance_status ?? 'present',
          match_rating: prevRow?.match_rating ?? null,
          minutes_played: prevRow?.minutes_played ?? durationMinutes,
        });
      });
    }

    // Add selected unassigned players as substitutes on Side A (vs opponent) or unassigned bench
    unassignedPlayers.forEach((p, idx) => {
      const prevRow = existingByPlayerId.get(p.id);
      lineupRows.push({
        player_id: p.id,
        player_name_snapshot: p.name,
        jersey_snapshot: p.jersey_number,
        preferred_position_snapshot: p.preferred_position,
        side: matchMode === 'vs_opponent' ? 'A' : 'unassigned',
        role_slot: 'SUB',
        slot_index: idx,
        pitch_x: 50,
        pitch_y: 95,
        is_starter: false,
        attendance_status: prevRow?.attendance_status ?? 'present',
        match_rating: prevRow?.match_rating ?? null,
        minutes_played: prevRow?.minutes_played ?? 0,
      });
    });

    setSaving(true);
    try {
      const matchPayload = {
        title: title.trim(),
        match_date: matchDate,
        match_time: matchTime,
        venue: venue.trim(),
        opponent_name: matchMode === 'vs_opponent' ? opponentName.trim() || 'Opponent' : null,
        match_mode: matchMode,
        format_label: formatLabel,
        team_a_name: teamAName.trim() || 'Team A',
        team_b_name: teamBName.trim() || 'Team B',
        team_a_size: teamASize,
        team_b_size: teamBSize,
        team_a_formation: teamAFormation,
        team_b_formation: teamBFormation,
        team_a_score: existingMatch?.team_a_score ?? 0,
        team_b_score: existingMatch?.team_b_score ?? 0,
        duration_minutes: durationMinutes,
        elapsed_seconds: existingMatch?.elapsed_seconds ?? 0,
        status: launchLive ? ('live' as const) : existingMatch?.status ?? ('scheduled' as const),
        notes: existingMatch?.notes ?? '',
        ai_report: existingMatch?.ai_report ?? null,
      };

      let savedId = existingMatch?.id;
      if (existingMatch) {
        await updateMatch(existingMatch.id, matchPayload);
        await saveMatchLineup(existingMatch.id, lineupRows);
      } else {
        const created = await createMatch(matchPayload, lineupRows);
        savedId = created.id;
      }

      if (launchLive && savedId) {
        navigate(`/live?matchId=${savedId}`);
      } else {
        navigate('/availability');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save match.');
    } finally {
      setSaving(false);
    }
  };

  if (!isAdmin) {
    return (
      <EmptyState
        icon={Users}
        title="Admin Access Required"
        description="Only Team Admins can create matches and configure tactical lineups. Players can confirm availability or vote for MOTM."
      />
    );
  }

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white">
            {existingMatch ? 'Edit Match & Tactics' : 'Dynamic Match Builder'}
          </h1>
          <p className="text-xs text-slate-400">
            Supports 5v5, 6v6, 7v7, custom formats, uneven team sizes, and drag-and-drop tactical boards.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveMatch(false)}
            className="btn-secondary"
          >
            <Save className="h-4 w-4" />
            Save Scheduled
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveMatch(true)}
            className="btn-primary"
          >
            <PlayCircle className="h-4 w-4" />
            Save &amp; Start Live
          </button>
        </div>
      </div>

      {/* Match Details & Dynamic Format Controls */}
      <div className="card-surface p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Match Title *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Thursday Night Turf Clash"
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Date</label>
            <input
              type="date"
              value={matchDate}
              onChange={(e) => setMatchDate(e.target.value)}
              className="input-field"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Time</label>
              <input
                type="time"
                value={matchTime}
                onChange={(e) => setMatchTime(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Mins</label>
              <input
                type="number"
                min={10}
                max={180}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value) || 60)}
                className="input-field"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Match Mode</label>
            <select
              value={matchMode}
              onChange={(e) => setMatchMode(e.target.value as MatchMode)}
              className="input-field"
            >
              <option value="internal_split">Internal Split (Team A vs Team B)</option>
              <option value="vs_opponent">Club vs External Opponent</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Venue / Turf</label>
            <input
              type="text"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="e.g. Arena Turf North"
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Side A Label</label>
            <input
              type="text"
              value={teamAName}
              onChange={(e) => setTeamAName(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {matchMode === 'vs_opponent' ? 'Opponent Name' : 'Side B Label'}
            </label>
            <input
              type="text"
              value={matchMode === 'vs_opponent' ? opponentName : teamBName}
              onChange={(e) =>
                matchMode === 'vs_opponent'
                  ? setOpponentName(e.target.value)
                  : setTeamBName(e.target.value)
              }
              placeholder={matchMode === 'vs_opponent' ? 'e.g. Metro Strikers' : 'Slate XI'}
              className="input-field"
            />
          </div>
        </div>

        {/* Dynamic Format & Uneven Size Selector */}
        <div className="pt-2 border-t border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Sliders className="h-3.5 w-3.5 text-turf-400" />
              Match Format:{' '}
              <span className="font-mono text-turf-400 font-bold">{formatLabel}</span>
              {teamASize !== teamBSize && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                  Uneven Format
                </span>
              )}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[5, 6, 7, 8, 9, 11].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => applyFormatPreset(sz)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-bold transition-colors ${
                    teamASize === sz && teamBSize === sz
                      ? 'border-turf-500 bg-turf-500/20 text-turf-300'
                      : 'border-slate-700 bg-navy-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {sz}v{sz}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-navy-900 px-3 py-1.5">
              <span className="text-xs text-slate-400">Side A Players:</span>
              <input
                type="number"
                min={1}
                max={15}
                value={teamASize}
                onChange={(e) =>
                  setTeamASize(Math.max(1, Math.min(15, Number(e.target.value) || 1)))
                }
                className="w-14 rounded-lg border border-slate-700 bg-navy-800 px-2 py-1 text-center font-mono text-xs font-bold text-white"
              />
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-navy-900 px-3 py-1.5">
              <span className="text-xs text-slate-400">Side B Players:</span>
              <input
                type="number"
                min={1}
                max={15}
                value={teamBSize}
                onChange={(e) =>
                  setTeamBSize(Math.max(1, Math.min(15, Number(e.target.value) || 1)))
                }
                className="w-14 rounded-lg border border-slate-700 bg-navy-800 px-2 py-1 text-center font-mono text-xs font-bold text-white"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Player Selection Pool */}
      <div className="card-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">
              Select Available Players ({selectedPlayerIds.length} / {eligiblePool.length})
            </h2>
            <p className="text-[11px] text-slate-400">
              Tap players to toggle availability for this match, then auto-split or drag onto the pitch.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-400">
              <input
                type="checkbox"
                checked={includeInactive}
                onChange={(e) => setIncludeInactive(e.target.checked)}
                className="rounded border-slate-700 bg-navy-900"
              />
              Include Inactive
            </label>
            {existingMatch && (
              <button
                type="button"
                onClick={() => {
                  const availIds = eligiblePool
                    .filter((p) => availabilityByPlayer.get(p.id) === 'available')
                    .map((p) => p.id);
                  setSelectedPlayerIds(availIds);
                }}
                className="btn-ghost text-xs text-emerald-300"
              >
                <CheckSquare className="h-3.5 w-3.5" /> Confirmed Only
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedPlayerIds(eligiblePool.map((p) => p.id))}
              className="btn-ghost text-xs"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedPlayerIds([]);
                setSlotAssignments({
                  A: Array(teamASize).fill(null),
                  B: Array(teamBSize).fill(null),
                });
              }}
              className="btn-ghost text-xs text-rose-300"
            >
              Clear
            </button>
          </div>
        </div>

        {eligiblePool.length === 0 ? (
          <p className="text-xs text-slate-500">
            No active players registered yet. Add players in Squad Roster first.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {eligiblePool.map((player) => {
              const selected = selectedPlayerIds.includes(player.id);
              const avStatus = availabilityByPlayer.get(player.id);
              return (
                <button
                  key={player.id}
                  type="button"
                  onClick={() => {
                    if (selected) {
                      setSelectedPlayerIds((prev) => prev.filter((id) => id !== player.id));
                      moveOrSwapPlayer(player.id, 'unassigned', -1);
                    } else {
                      setSelectedPlayerIds((prev) => [...prev, player.id]);
                    }
                  }}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all ${
                    selected
                      ? 'border-turf-500/60 bg-turf-500/15 text-white'
                      : 'border-slate-800 bg-navy-900/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="font-mono text-[10px] font-bold text-turf-400">
                    {player.preferred_position}
                  </span>
                  <span>{player.name}</span>
                  {avStatus === 'available' && (
                    <span className="h-2 w-2 rounded-full bg-emerald-400" title="Confirmed In" />
                  )}
                  {avStatus === 'maybe' && (
                    <span className="h-2 w-2 rounded-full bg-amber-400" title="Maybe" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Team Generator + Tactical Board */}
      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <div className="card-surface p-4 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => runGenerator('balanced')}
                className="btn-primary text-xs py-2"
              >
                <Scale className="h-4 w-4" />
                Balanced Generator
              </button>
              <button
                type="button"
                onClick={() => runGenerator('random')}
                className="btn-secondary text-xs py-2"
              >
                <Shuffle className="h-4 w-4" />
                Random Split
              </button>
              <span className="text-xs text-slate-400">
                Drag players onto pitch slots — or tap a player then tap a slot to swap.
              </span>
            </div>

            {matchMode === 'internal_split' && (
              <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-navy-900 px-3 py-1.5 text-xs font-mono tabular-nums">
                <span className="text-turf-400">A: {balanceMetrics.aAvg.toFixed(2)}</span>
                <span className="text-slate-600">|</span>
                <span className="text-sky-400">B: {balanceMetrics.bAvg.toFixed(2)}</span>
                <span className="text-slate-600">|</span>
                <span className="text-amber-300">Δ {balanceMetrics.diff.toFixed(2)}</span>
              </div>
            )}
          </div>

          {/* Unassigned Bench Pool */}
          <UnassignedDropBench>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                Unassigned / Bench Pool ({unassignedPlayers.length})
              </p>
              {selectedTokenId && (
                <button
                  type="button"
                  onClick={() => {
                    moveOrSwapPlayer(selectedTokenId, 'unassigned', -1);
                    setSelectedTokenId(null);
                  }}
                  className="text-xs font-semibold text-amber-300 hover:underline"
                >
                  Move Selected to Bench
                </button>
              )}
            </div>
            {unassignedPlayers.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                All selected players are currently placed on the tactical pitch. Drop here to unassign.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {unassignedPlayers.map((p) => (
                  <DraggablePoolChip
                    key={p.id}
                    player={p}
                    effectiveRating={getEffectivePlayerRating(p, statsMap)}
                    selected={selectedTokenId === p.id}
                    onClick={() =>
                      setSelectedTokenId((prev) => (prev === p.id ? null : p.id))
                    }
                  />
                ))}
              </div>
            )}
          </UnassignedDropBench>

          {/* Mobile Pitch Side Switcher */}
          {matchMode === 'internal_split' && (
            <div className="grid grid-cols-2 gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => setActivePitchTab('A')}
                className={`rounded-xl py-2 text-xs font-bold border ${
                  activePitchTab === 'A'
                    ? 'border-turf-500 bg-turf-500/20 text-turf-300'
                    : 'border-slate-800 bg-navy-900 text-slate-400'
                }`}
              >
                {teamAName} ({teamASize}p)
              </button>
              <button
                type="button"
                onClick={() => setActivePitchTab('B')}
                className={`rounded-xl py-2 text-xs font-bold border ${
                  activePitchTab === 'B'
                    ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                    : 'border-slate-800 bg-navy-900 text-slate-400'
                }`}
              >
                {teamBName} ({teamBSize}p)
              </button>
            </div>
          )}

          {/* Formation Selectors + Interactive Pitches */}
          <div
            className={`grid gap-6 ${
              matchMode === 'internal_split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1 max-w-xl mx-auto'
            }`}
          >
            {/* Side A */}
            <div className={`${matchMode === 'internal_split' && activePitchTab !== 'A' ? 'hidden lg:block' : ''} space-y-3`}>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={teamAFormation}
                  onChange={(e) => setTeamAFormation(e.target.value)}
                  className="input-field py-1.5 text-xs flex-1"
                  aria-label="Team A formation"
                >
                  {getFormationsForSize(teamASize).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                  {!getFormationsForSize(teamASize).some((f) => f.id === teamAFormation) && (
                    <option value={teamAFormation}>{teamAFormation} (Custom)</option>
                  )}
                </select>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={customFormA}
                    onChange={(e) => setCustomFormA(e.target.value)}
                    placeholder={`Custom (sum ${Math.max(1, teamASize - 1)})`}
                    className="input-field py-1.5 text-xs w-32"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const parsed = parseCustomFormation(customFormA, teamASize, true);
                      if (!parsed) {
                        notify(
                          'error',
                          `Custom lines must sum to ${teamASize - 1} outfielders (e.g. for ${teamASize}p: ${Math.max(1, teamASize - 2)}-1).`,
                        );
                        return;
                      }
                      setTeamAFormation(parsed.id);
                      setCustomFormA('');
                    }}
                    className="btn-secondary py-1.5 px-2.5 text-xs"
                  >
                    Apply
                  </button>
                </div>
              </div>

              <TacticalPitch
                side="A"
                teamName={teamAName}
                formationLabel={teamAFormation}
                nodes={nodesA}
                selectedPlayerId={selectedTokenId}
                onSelectSlot={handleSelectSlot}
              />
            </div>

            {/* Side B (when internal split) */}
            {matchMode === 'internal_split' && (
              <div className={`${activePitchTab !== 'B' ? 'hidden lg:block' : ''} space-y-3`}>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={teamBFormation}
                    onChange={(e) => setTeamBFormation(e.target.value)}
                    className="input-field py-1.5 text-xs flex-1"
                    aria-label="Team B formation"
                  >
                    {getFormationsForSize(teamBSize).map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                    {!getFormationsForSize(teamBSize).some((f) => f.id === teamBFormation) && (
                      <option value={teamBFormation}>{teamBFormation} (Custom)</option>
                    )}
                  </select>
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={customFormB}
                      onChange={(e) => setCustomFormB(e.target.value)}
                      placeholder={`Custom (sum ${Math.max(1, teamBSize - 1)})`}
                      className="input-field py-1.5 text-xs w-32"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const parsed = parseCustomFormation(customFormB, teamBSize, true);
                        if (!parsed) {
                          notify(
                            'error',
                            `Custom lines must sum to ${teamBSize - 1} outfielders.`,
                          );
                          return;
                        }
                        setTeamBFormation(parsed.id);
                        setCustomFormB('');
                      }}
                      className="btn-secondary py-1.5 px-2.5 text-xs"
                    >
                      Apply
                    </button>
                  </div>
                </div>

                <TacticalPitch
                  side="B"
                  teamName={teamBName}
                  formationLabel={teamBFormation}
                  nodes={nodesB}
                  selectedPlayerId={selectedTokenId}
                  onSelectSlot={handleSelectSlot}
                />
              </div>
            )}
          </div>
        </div>
      </DndContext>
    </div>
  );
};
