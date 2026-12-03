import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Award,
  Download,
  Edit3,
  FileText,
  Filter,
  History,
  PlayCircle,
  Printer,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import { PositionBadge } from '../components/common/Avatar';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { getMotmWinnerForMatch } from '../utils/analytics';
import { exportMatchesCsv } from '../utils/exportData';

export const HistoryPage: React.FC = () => {
  const { dataset, isAdmin, deleteMatch } = useClub();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramMatchId = searchParams.get('matchId');

  const [search, setSearch] = useState('');
  const [formatFilter, setFormatFilter] = useState('all');
  const [playerFilter, setPlayerFilter] = useState('all');
  const [resultFilter, setResultFilter] = useState<'all' | 'win_a' | 'draw' | 'win_b' | 'upcoming'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const uniqueFormats = useMemo(
    () => Array.from(new Set(dataset.matches.map((m) => m.format_label))).sort(),
    [dataset.matches],
  );

  // Include both current roster players AND historical snapshot names so departed players can still be filtered
  const playerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of dataset.players) {
      map.set(`id:${p.id}`, p.name);
    }
    for (const mp of dataset.matchPlayers) {
      if (mp.player_id) {
        if (!map.has(`id:${mp.player_id}`)) map.set(`id:${mp.player_id}`, mp.player_name_snapshot);
      } else {
        map.set(`name:${mp.player_name_snapshot}`, `${mp.player_name_snapshot} (Unlinked)`);
      }
    }
    return Array.from(map.entries()).map(([key, label]) => ({ key, label }));
  }, [dataset.matchPlayers, dataset.players]);

  const filteredMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...dataset.matches]
      .filter((m) => (formatFilter === 'all' ? true : m.format_label === formatFilter))
      .filter((m) => (dateFrom ? m.match_date >= dateFrom : true))
      .filter((m) => (dateTo ? m.match_date <= dateTo : true))
      .filter((m) => {
        if (resultFilter === 'all') return true;
        if (resultFilter === 'upcoming') return m.status !== 'completed' && m.status !== 'cancelled';
        if (m.status !== 'completed') return false;
        if (resultFilter === 'win_a') return m.team_a_score > m.team_b_score;
        if (resultFilter === 'win_b') return m.team_b_score > m.team_a_score;
        return m.team_a_score === m.team_b_score;
      })
      .filter((m) => {
        if (playerFilter === 'all') return true;
        const participants = dataset.matchPlayers.filter((mp) => mp.match_id === m.id);
        if (playerFilter.startsWith('id:')) {
          const pid = playerFilter.slice(3);
          return participants.some((mp) => mp.player_id === pid);
        }
        const snap = playerFilter.slice(5);
        return participants.some((mp) => mp.player_name_snapshot === snap);
      })
      .filter((m) => {
        if (!q) return true;
        return (
          m.title.toLowerCase().includes(q) ||
          m.venue.toLowerCase().includes(q) ||
          m.team_a_name.toLowerCase().includes(q) ||
          m.team_b_name.toLowerCase().includes(q) ||
          (m.opponent_name ?? '').toLowerCase().includes(q) ||
          m.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.match_date.localeCompare(a.match_date));
  }, [
    dataset.matchPlayers,
    dataset.matches,
    dateFrom,
    dateTo,
    formatFilter,
    playerFilter,
    resultFilter,
    search,
  ]);

  const selectedMatch = useMemo(
    () =>
      filteredMatches.find((m) => m.id === paramMatchId) ??
      dataset.matches.find((m) => m.id === paramMatchId) ??
      filteredMatches[0] ??
      null,
    [dataset.matches, filteredMatches, paramMatchId],
  );

  const selectedParticipants = useMemo(
    () =>
      selectedMatch
        ? dataset.matchPlayers
            .filter((mp) => mp.match_id === selectedMatch.id)
            .sort((a, b) => (a.is_starter === b.is_starter ? a.slot_index - b.slot_index : a.is_starter ? -1 : 1))
        : [],
    [dataset.matchPlayers, selectedMatch],
  );

  const selectedEvents = useMemo(
    () =>
      selectedMatch
        ? dataset.matchEvents
            .filter((e) => e.match_id === selectedMatch.id)
            .sort((a, b) => a.minute - b.minute)
        : [],
    [dataset.matchEvents, selectedMatch],
  );

  const motmWinner = useMemo(
    () => (selectedMatch ? getMotmWinnerForMatch(selectedMatch.id, dataset.motmVotes) : null),
    [dataset.motmVotes, selectedMatch],
  );

  const matchEventCountsByPlayer = useMemo(() => {
    const map = new Map<string, { goals: number; assists: number }>();
    for (const evt of selectedEvents) {
      if (evt.event_type === 'goal' || evt.event_type === 'penalty_goal') {
        const scorerKey = evt.player_id ?? `name:${evt.player_name_snapshot}`;
        const cur = map.get(scorerKey) ?? { goals: 0, assists: 0 };
        cur.goals += 1;
        map.set(scorerKey, cur);
        if (evt.assist_player_id || evt.assist_player_name_snapshot) {
          const assistKey = evt.assist_player_id ?? `name:${evt.assist_player_name_snapshot}`;
          const aCur = map.get(assistKey) ?? { goals: 0, assists: 0 };
          aCur.assists += 1;
          map.set(assistKey, aCur);
        }
      }
    }
    return map;
  }, [selectedEvents]);

  if (dataset.matches.length === 0) {
    return (
      <EmptyState
        icon={History}
        title="No Match History Yet"
        description="Once you build and play matches, full searchable scorecards, lineups, and printable match reports will appear here."
        action={
          isAdmin ? (
            <Link to="/match-builder" className="btn-primary">
              Build First Match
            </Link>
          ) : undefined
        }
      />
    );
  }

  const renderRosterTable = (title: string, rows: typeof selectedParticipants) => (
    <div className="rounded-xl border border-slate-800 print-card overflow-hidden">
      <div className="px-3.5 py-2 bg-navy-900/70 border-b border-slate-800 text-xs font-bold text-slate-200">
        {title} ({rows.length})
      </div>
      {rows.length === 0 ? (
        <p className="p-3 text-xs text-slate-500">No players logged on this side.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] uppercase text-slate-500 border-b border-slate-800">
              <tr>
                <th className="px-3 py-2">Player</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Att</th>
                <th className="px-3 py-2 text-right">Min</th>
                <th className="px-3 py-2 text-right">G / A</th>
                <th className="px-3 py-2 text-right">Rtg</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {rows.map((mp) => {
                const key = mp.player_id ?? `name:${mp.player_name_snapshot}`;
                const ga = matchEventCountsByPlayer.get(key) ?? { goals: 0, assists: 0 };
                return (
                  <tr key={mp.id}>
                    <td className="px-3 py-2 font-medium text-white">
                      {mp.player_name_snapshot}
                      {!mp.player_id && (
                        <span className="ml-1.5 text-[10px] text-slate-500">(Former)</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <PositionBadge position={mp.role_slot} />
                    </td>
                    <td className="px-3 py-2 capitalize text-slate-400">{mp.attendance_status}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-300">
                      {mp.minutes_played ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      <span className="text-turf-400">{ga.goals}</span> /{' '}
                      <span className="text-sky-400">{ga.assists}</span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-amber-300 tabular-nums">
                      {mp.match_rating !== null ? mp.match_rating.toFixed(1) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white">
            Match History &amp; Reports
          </h1>
          <p className="text-xs text-slate-400">
            Searchable archive across all formats. Snapshots preserve departed players&apos; match records.
          </p>
        </div>

        <button
          type="button"
          onClick={() => exportMatchesCsv(filteredMatches)}
          className="btn-secondary py-2 text-xs"
        >
          <Download className="h-3.5 w-3.5" /> Export Filtered CSV
        </button>
      </div>

      {/* Filters */}
      <div className="no-print card-surface p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, venue, opponent, notes..."
            className="input-field pl-9"
          />
        </div>

        <select
          value={formatFilter}
          onChange={(e) => setFormatFilter(e.target.value)}
          className="input-field"
          aria-label="Filter by format"
        >
          <option value="all">All Formats</option>
          {uniqueFormats.map((fmt) => (
            <option key={fmt} value={fmt}>
              {fmt}
            </option>
          ))}
        </select>

        <select
          value={playerFilter}
          onChange={(e) => setPlayerFilter(e.target.value)}
          className="input-field"
          aria-label="Filter by player"
        >
          <option value="all">All Players</option>
          {playerOptions.map((opt) => (
            <option key={opt.key} value={opt.key}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          value={resultFilter}
          onChange={(e) => setResultFilter(e.target.value as typeof resultFilter)}
          className="input-field"
          aria-label="Filter by result"
        >
          <option value="all">All Results</option>
          <option value="win_a">Side A / Club Wins</option>
          <option value="draw">Draws</option>
          <option value="win_b">Side B / Opponent Wins</option>
          <option value="upcoming">Scheduled / Live</option>
        </select>

        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="input-field px-2 text-xs"
            title="From date"
            aria-label="From date"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="input-field px-2 text-xs"
            title="To date"
            aria-label="To date"
          />
        </div>
      </div>

      {/* Master-Detail Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Match List */}
        <div className="no-print lg:col-span-4 space-y-2.5 max-h-[75vh] overflow-y-auto pr-1">
          {filteredMatches.length === 0 ? (
            <div className="card-surface p-6 text-center text-xs text-slate-500">
              <Filter className="h-5 w-5 mx-auto mb-2 text-slate-600" />
              No matches match your filter criteria.
            </div>
          ) : (
            filteredMatches.map((m) => {
              const active = selectedMatch?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSearchParams({ matchId: m.id })}
                  className={`w-full text-left card-surface p-3.5 transition-all ${
                    active
                      ? 'border-turf-500/60 bg-turf-500/10'
                      : 'hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>{m.match_date}</span>
                    <span className="font-mono text-turf-400 font-bold">{m.format_label}</span>
                  </div>
                  <p className="mt-1 truncate text-sm font-bold text-white">{m.title}</p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-slate-300">{m.team_a_name}</span>
                    <span className="font-mono font-extrabold text-white bg-navy-900 border border-slate-700 rounded px-2 py-0.5 tabular-nums shrink-0">
                      {m.team_a_score} - {m.team_b_score}
                    </span>
                    <span className="truncate text-slate-300 text-right">{m.team_b_name}</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                    <span>{m.venue || 'Venue TBD'}</span>
                    <span className="uppercase">{m.status}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Printable Match Report Detail */}
        <div className="lg:col-span-8">
          {selectedMatch ? (
            <div className="card-surface print-card p-5 space-y-5">
              {/* Report Actions */}
              <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <span className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-turf-400" />
                  Official Match Report
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="btn-primary py-1.5 px-3 text-xs"
                  >
                    <Printer className="h-3.5 w-3.5" /> Print / PDF Report
                  </button>
                  <Link
                    to={`/live?matchId=${selectedMatch.id}`}
                    className="btn-secondary py-1.5 px-3 text-xs"
                  >
                    <PlayCircle className="h-3.5 w-3.5 text-turf-400" /> Live Center
                  </Link>
                  {isAdmin && (
                    <>
                      <Link
                        to={`/match-builder?matchId=${selectedMatch.id}`}
                        className="btn-secondary py-1.5 px-3 text-xs"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </Link>
                      <button
                        type="button"
                        onClick={() => setDeleteTargetId(selectedMatch.id)}
                        className="btn-ghost py-1.5 px-2.5 text-xs text-rose-400 hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Scoreboard Banner */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <span>
                    {dataset.team.name} • {selectedMatch.match_date} at {selectedMatch.match_time}
                  </span>
                  <span className="font-mono font-bold text-turf-400">
                    {selectedMatch.format_label} • {selectedMatch.duration_minutes} mins •{' '}
                    {selectedMatch.status.toUpperCase()}
                  </span>
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold text-white">
                  {selectedMatch.title}
                </h2>
                {selectedMatch.venue && (
                  <p className="text-xs text-slate-400">Venue: {selectedMatch.venue}</p>
                )}

                <div className="rounded-2xl border border-slate-800 bg-navy-900/70 p-4 grid grid-cols-3 items-center gap-3">
                  <div className="text-center sm:text-right">
                    <p className="font-bold text-sm sm:text-base text-white">
                      {selectedMatch.team_a_name}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400">
                      Formation: {selectedMatch.team_a_formation}
                    </p>
                  </div>
                  <div className="text-center font-mono text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                    {selectedMatch.team_a_score} : {selectedMatch.team_b_score}
                  </div>
                  <div className="text-center sm:text-left">
                    <p className="font-bold text-sm sm:text-base text-white">
                      {selectedMatch.team_b_name}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400">
                      Formation: {selectedMatch.team_b_formation}
                    </p>
                  </div>
                </div>

                {motmWinner && (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 font-bold text-amber-200">
                      <Award className="h-4 w-4 text-amber-400" />
                      Man of the Match: {motmWinner.playerName}
                    </span>
                    <span className="font-mono text-amber-300">
                      {motmWinner.voteCount} vote{motmWinner.voteCount === 1 ? '' : 's'}
                    </span>
                  </div>
                )}
              </div>

              {/* Lineup & Performance Tables */}
              <div
                className={`grid gap-4 ${
                  selectedMatch.match_mode === 'internal_split'
                    ? 'grid-cols-1 xl:grid-cols-2'
                    : 'grid-cols-1'
                }`}
              >
                {renderRosterTable(
                  selectedMatch.team_a_name,
                  selectedParticipants.filter((mp) => mp.side === 'A'),
                )}
                {selectedMatch.match_mode === 'internal_split' &&
                  renderRosterTable(
                    selectedMatch.team_b_name,
                    selectedParticipants.filter((mp) => mp.side === 'B'),
                  )}
              </div>

              {selectedParticipants.some((mp) => mp.side === 'unassigned') &&
                renderRosterTable(
                  'Substitutes / Unassigned',
                  selectedParticipants.filter((mp) => mp.side === 'unassigned'),
                )}

              {/* Events Summary */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Match Events ({selectedEvents.length})
                </h3>
                {selectedEvents.length === 0 ? (
                  <p className="text-xs text-slate-500">No events recorded for this match.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedEvents.map((evt) => (
                      <div
                        key={evt.id}
                        className="rounded-xl border border-slate-800 bg-navy-900/50 px-3 py-2 text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-turf-400 mr-2">
                            {evt.minute}&apos;
                          </span>
                          <span className="font-semibold text-white">
                            {evt.player_name_snapshot}
                          </span>
                          {evt.assist_player_name_snapshot && (
                            <span className="text-slate-400">
                              {' '}
                              (ast. {evt.assist_player_name_snapshot})
                            </span>
                          )}
                          {evt.secondary_player_name_snapshot && (
                            <span className="text-sky-300">
                              {' '}
                              → {evt.secondary_player_name_snapshot}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] uppercase font-mono text-slate-400 shrink-0">
                          {evt.event_type.replace('_', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Notes & Saved AI Report */}
              {(selectedMatch.notes || selectedMatch.ai_report) && (
                <div className="space-y-3 pt-2 border-t border-slate-800">
                  {selectedMatch.notes && (
                    <div className="text-xs text-slate-300">
                      <p className="font-bold text-white mb-1">Organizer Match Notes</p>
                      <p className="leading-relaxed">{selectedMatch.notes}</p>
                    </div>
                  )}
                  {selectedMatch.ai_report && (
                    <div className="rounded-xl border border-turf-500/30 bg-navy-900/70 p-3.5 text-xs text-slate-200 space-y-1">
                      <p className="font-bold text-turf-400 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5" /> AI Tactical Summary
                      </p>
                      <p className="whitespace-pre-wrap leading-relaxed">
                        {selectedMatch.ai_report}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <EmptyState
              icon={History}
              title="Select a Match"
              description="Choose a match from the list to inspect full performance tables and printable match reports."
            />
          )}
        </div>
      </div>

      {/* Delete Match Modal */}
      <Modal
        open={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        title="Delete Match Record?"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-300">
            This will permanently delete the match, its lineup entries, events, availability, and
            MOTM votes, and recalculate player statistics accordingly.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTargetId(null)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!deleteTargetId) return;
                const target = deleteTargetId;
                setDeleteTargetId(null);
                await deleteMatch(target);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-400"
            >
              Delete Match
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
