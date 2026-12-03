import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Edit3,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  Users,
  UserX,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import type { Player, PlayerStatus, PlayingFoot, Position } from '../types/domain';
import { Avatar, PositionBadge, StatusBadge } from '../components/common/Avatar';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { compressImageFile } from '../utils/imageCompress';
import { computePlayerAchievements } from '../utils/achievements';

interface PlayerFormState {
  name: string;
  preferred_position: Position;
  secondary_positions: Position[];
  jersey_number: string;
  playing_foot: PlayingFoot;
  strengths: string;
  weaknesses: string;
  notes: string;
  manual_rating: string;
  status: PlayerStatus;
}

const EMPTY_FORM: PlayerFormState = {
  name: '',
  preferred_position: 'MID',
  secondary_positions: [],
  jersey_number: '',
  playing_foot: 'Right',
  strengths: '',
  weaknesses: '',
  notes: '',
  manual_rating: '',
  status: 'active',
};

const POSITIONS: Position[] = ['GK', 'DEF', 'MID', 'FWD'];

export const PlayersPage: React.FC = () => {
  const {
    dataset,
    playerStats,
    isAdmin,
    addPlayer,
    updatePlayer,
    setPlayerStatus,
    removePlayerPreserveHistory,
    notify,
  } = useClub();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PlayerStatus>('all');
  const [posFilter, setPosFilter] = useState<'all' | Position>('all');
  const [sortBy, setSortBy] = useState<'name' | 'goals' | 'assists' | 'appearances' | 'rating'>('name');

  const [formOpen, setFormOpen] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);
  const [form, setForm] = useState<PlayerFormState>(EMPTY_FORM);
  const [avatarBlob, setAvatarBlob] = useState<Blob | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [detailPlayerId, setDetailPlayerId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Player | null>(null);

  const statsMap = useMemo(
    () => new Map(playerStats.map((s) => [s.playerId, s])),
    [playerStats],
  );

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dataset.players
      .filter((p) => (statusFilter === 'all' ? true : p.status === statusFilter))
      .filter((p) => (posFilter === 'all' ? true : p.preferred_position === posFilter))
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.preferred_position.toLowerCase().includes(q) ||
          (p.jersey_number !== null && String(p.jersey_number).includes(q)) ||
          p.strengths.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const sa = statsMap.get(a.id);
        const sb = statsMap.get(b.id);
        if (sortBy === 'goals') return (sb?.goals ?? 0) - (sa?.goals ?? 0);
        if (sortBy === 'assists') return (sb?.assists ?? 0) - (sa?.assists ?? 0);
        if (sortBy === 'appearances') return (sb?.appearances ?? 0) - (sa?.appearances ?? 0);
        if (sortBy === 'rating') {
          return (sb?.averageRating ?? b.manual_rating ?? 0) - (sa?.averageRating ?? a.manual_rating ?? 0);
        }
        return a.name.localeCompare(b.name);
      });
  }, [dataset.players, posFilter, search, sortBy, statsMap, statusFilter]);

  const openAddModal = () => {
    setEditingPlayer(null);
    setForm(EMPTY_FORM);
    setAvatarBlob(null);
    setAvatarPreview(null);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (player: Player) => {
    setEditingPlayer(player);
    setForm({
      name: player.name,
      preferred_position: player.preferred_position,
      secondary_positions: player.secondary_positions,
      jersey_number: player.jersey_number !== null ? String(player.jersey_number) : '',
      playing_foot: player.playing_foot,
      strengths: player.strengths,
      weaknesses: player.weaknesses,
      notes: player.notes,
      manual_rating: player.manual_rating !== null ? String(player.manual_rating) : '',
      status: player.status,
    });
    setAvatarBlob(null);
    setAvatarPreview(player.avatar_url);
    setFormError(null);
    setFormOpen(true);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { blob, dataUrl } = await compressImageFile(file, 256, 0.8);
      setAvatarBlob(blob);
      setAvatarPreview(dataUrl);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to process image.');
    }
  };

  const toggleSecondaryPos = (pos: Position) => {
    if (pos === form.preferred_position) return;
    setForm((prev) => ({
      ...prev,
      secondary_positions: prev.secondary_positions.includes(pos)
        ? prev.secondary_positions.filter((p) => p !== pos)
        : [...prev.secondary_positions, pos],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedName = form.name.trim();
    if (trimmedName.length < 2) {
      setFormError('Player name must be at least 2 characters.');
      return;
    }

    let jersey: number | null = null;
    if (form.jersey_number.trim() !== '') {
      const parsed = Number.parseInt(form.jersey_number, 10);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 99) {
        setFormError('Jersey number must be between 0 and 99.');
        return;
      }
      jersey = parsed;
    }

    let baselineRating: number | null = null;
    if (form.manual_rating.trim() !== '') {
      const parsed = Number.parseFloat(form.manual_rating);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 10) {
        setFormError('Baseline scouting rating must be between 1.0 and 10.0.');
        return;
      }
      baselineRating = Math.round(parsed * 10) / 10;
    }

    const payload = {
      name: trimmedName,
      avatar_url: avatarPreview,
      preferred_position: form.preferred_position,
      secondary_positions: form.secondary_positions.filter((p) => p !== form.preferred_position),
      jersey_number: jersey,
      playing_foot: form.playing_foot,
      strengths: form.strengths.trim(),
      weaknesses: form.weaknesses.trim(),
      notes: form.notes.trim(),
      manual_rating: baselineRating,
      status: form.status,
    };

    setSaving(true);
    try {
      if (editingPlayer) {
        await updatePlayer(
          editingPlayer.id,
          {
            ...payload,
            left_at:
              payload.status === 'left'
                ? editingPlayer.left_at ?? new Date().toISOString()
                : null,
          },
          avatarBlob,
          avatarPreview,
        );
      } else {
        await addPlayer(payload, avatarBlob, avatarPreview);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save player.');
    } finally {
      setSaving(false);
    }
  };

  const detailPlayer = dataset.players.find((p) => p.id === detailPlayerId) ?? null;
  const detailStats = detailPlayer ? statsMap.get(detailPlayer.id) ?? null : null;
  const detailBadges = detailStats ? computePlayerAchievements(detailStats) : [];

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white">Squad Roster</h1>
          <p className="text-xs text-slate-400">
            Flexible membership — add, deactivate, or retire players while preserving all historical match data.
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={openAddModal} className="btn-primary">
            <Plus className="h-4 w-4" />
            Add Player
          </button>
        )}
      </div>

      {/* Filters & Search */}
      <div className="card-surface p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, jersey #, strengths..."
            className="input-field pl-9"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | PlayerStatus)}
          className="input-field"
          aria-label="Filter by status"
        >
          <option value="all">All Statuses ({dataset.players.length})</option>
          <option value="active">
            Active ({dataset.players.filter((p) => p.status === 'active').length})
          </option>
          <option value="inactive">
            Inactive ({dataset.players.filter((p) => p.status === 'inactive').length})
          </option>
          <option value="left">
            Former ({dataset.players.filter((p) => p.status === 'left').length})
          </option>
        </select>

        <select
          value={posFilter}
          onChange={(e) => setPosFilter(e.target.value as 'all' | Position)}
          className="input-field"
          aria-label="Filter by position"
        >
          <option value="all">All Positions</option>
          {POSITIONS.map((pos) => (
            <option key={pos} value={pos}>
              {pos}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="input-field"
          aria-label="Sort players"
        >
          <option value="name">Sort: Name (A-Z)</option>
          <option value="goals">Sort: Goals</option>
          <option value="assists">Sort: Assists</option>
          <option value="appearances">Sort: Appearances</option>
          <option value="rating">Sort: Match / Scouting Rating</option>
        </select>
      </div>

      {/* Player Grid */}
      {filteredPlayers.length === 0 ? (
        <EmptyState
          icon={Users}
          title={dataset.players.length === 0 ? 'No Players Registered Yet' : 'No Matching Players'}
          description={
            dataset.players.length === 0
              ? 'Add players of any squad size. Turf IQ dynamically adapts match formats to whoever is active.'
              : 'Try adjusting your search query or filters.'
          }
          action={
            isAdmin && dataset.players.length === 0 ? (
              <button type="button" onClick={openAddModal} className="btn-primary">
                <Plus className="h-4 w-4" /> Register First Player
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredPlayers.map((player) => {
            const st = statsMap.get(player.id);
            return (
              <div
                key={player.id}
                className="card-surface p-4 flex flex-col justify-between gap-3.5 hover:border-slate-700 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setDetailPlayerId(player.id)}
                    className="flex items-center gap-3 text-left min-w-0 group"
                  >
                    <Avatar
                      name={player.name}
                      src={player.avatar_url}
                      jerseyNumber={player.jersey_number}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-bold text-white group-hover:text-turf-400 transition-colors">
                        {player.name}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <PositionBadge position={player.preferred_position} />
                        {player.secondary_positions.map((sp) => (
                          <span
                            key={sp}
                            className="rounded border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-400"
                          >
                            {sp}
                          </span>
                        ))}
                        <span className="text-[11px] text-slate-500">{player.playing_foot} foot</span>
                      </div>
                    </div>
                  </button>
                  <StatusBadge status={player.status} />
                </div>

                {/* Recorded Stats Strip */}
                <div className="grid grid-cols-5 gap-1.5 rounded-xl bg-navy-900/75 border border-slate-800/80 p-2.5 text-center">
                  <div>
                    <p className="text-[10px] text-slate-500">APPS</p>
                    <p className="font-mono text-sm font-bold text-white tabular-nums">
                      {st?.appearances ?? 0}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">GOALS</p>
                    <p className="font-mono text-sm font-bold text-turf-400 tabular-nums">
                      {st?.goals ?? 0}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">AST</p>
                    <p className="font-mono text-sm font-bold text-sky-400 tabular-nums">
                      {st?.assists ?? 0}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">WIN%</p>
                    <p className="font-mono text-sm font-bold text-slate-200 tabular-nums">
                      {st?.winRate !== null && st?.winRate !== undefined ? `${st.winRate}%` : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">RTG</p>
                    <p className="font-mono text-sm font-bold text-amber-300 tabular-nums">
                      {st?.averageRating !== null && st?.averageRating !== undefined
                        ? st.averageRating.toFixed(1)
                        : '—'}
                    </p>
                  </div>
                </div>

                {player.strengths && (
                  <p className="text-xs text-slate-400 line-clamp-1">
                    <span className="text-slate-500">Strengths:</span> {player.strengths}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => setDetailPlayerId(player.id)}
                    className="text-xs font-semibold text-turf-400 hover:underline"
                  >
                    View Profile
                  </button>

                  {isAdmin && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(player)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                        title="Edit player"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      {player.status === 'active' ? (
                        <button
                          type="button"
                          onClick={() => void setPlayerStatus(player.id, 'inactive')}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-amber-500/15 hover:text-amber-300"
                          title="Deactivate player"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void setPlayerStatus(player.id, 'active')}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-emerald-500/15 hover:text-emerald-300"
                          title="Reactivate player"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {player.status !== 'left' && (
                        <button
                          type="button"
                          onClick={() => void setPlayerStatus(player.id, 'left')}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-700 hover:text-slate-200"
                          title="Mark as left team (keeps in stats & history)"
                        >
                          <UserX className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(player)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Remove from roster (preserves match history)"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Player Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingPlayer ? `Edit ${editingPlayer.name}` : 'Register New Player'}
        subtitle="Any squad size supported. Ratings calculate automatically from matches once played."
        maxWidth="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex items-center gap-4">
            <Avatar
              name={form.name || '?'}
              src={avatarPreview}
              jerseyNumber={form.jersey_number ? Number(form.jersey_number) : null}
              size="lg"
            />
            <div>
              <label className="btn-secondary cursor-pointer text-xs py-2">
                <Upload className="h-3.5 w-3.5" />
                Upload Photo
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </label>
              <p className="mt-1 text-[11px] text-slate-500">
                Auto-compressed client-side for fast uploads on mobile networks.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">Full Name *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Kazi Mahir"
                className="input-field"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Jersey #</label>
              <input
                type="number"
                min={0}
                max={99}
                value={form.jersey_number}
                onChange={(e) => setForm({ ...form, jersey_number: e.target.value })}
                placeholder="10"
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Preferred Position</label>
              <select
                value={form.preferred_position}
                onChange={(e) => {
                  const pos = e.target.value as Position;
                  setForm({
                    ...form,
                    preferred_position: pos,
                    secondary_positions: form.secondary_positions.filter((p) => p !== pos),
                  });
                }}
                className="input-field"
              >
                {POSITIONS.map((pos) => (
                  <option key={pos} value={pos}>
                    {pos}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Playing Foot</label>
              <select
                value={form.playing_foot}
                onChange={(e) => setForm({ ...form, playing_foot: e.target.value as PlayingFoot })}
                className="input-field"
              >
                <option value="Right">Right</option>
                <option value="Left">Left</option>
                <option value="Both">Both</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Scouting Baseline (1-10)
              </label>
              <input
                type="number"
                step="0.1"
                min={1}
                max={10}
                value={form.manual_rating}
                onChange={(e) => setForm({ ...form, manual_rating: e.target.value })}
                placeholder="Optional (team balancer)"
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Secondary Positions
              </label>
              <div className="flex flex-wrap gap-2">
                {POSITIONS.filter((p) => p !== form.preferred_position).map((pos) => {
                  const active = form.secondary_positions.includes(pos);
                  return (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => toggleSecondaryPos(pos)}
                      className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                        active
                          ? 'border-turf-500 bg-turf-500/20 text-turf-300'
                          : 'border-slate-700 bg-navy-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      {pos}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Squad Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as PlayerStatus })}
                className="input-field"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive (On Break / Injured)</option>
                <option value="left">Left Team (Archive History)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Strengths</label>
              <input
                type="text"
                value={form.strengths}
                onChange={(e) => setForm({ ...form, strengths: e.target.value })}
                placeholder="e.g. Stamina, vision, 1v1 defending"
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Weaknesses</label>
              <input
                type="text"
                value={form.weaknesses}
                onChange={(e) => setForm({ ...form, weaknesses: e.target.value })}
                placeholder="e.g. Weak foot, tracking runners"
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Coach / Admin Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Availability preferences, kit size, tactical notes..."
              className="input-field"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFormOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : editingPlayer ? 'Save Changes' : 'Add to Squad'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Player Profile Inspection Modal */}
      <Modal
        open={Boolean(detailPlayer)}
        onClose={() => setDetailPlayerId(null)}
        title={detailPlayer?.name || ''}
        subtitle={
          detailPlayer
            ? `${detailPlayer.preferred_position} • ${detailPlayer.playing_foot} foot • Joined ${detailPlayer.joined_at.slice(0, 10)}`
            : ''
        }
        maxWidth="lg"
      >
        {detailPlayer && detailStats && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-navy-900/70 border border-slate-800 p-4">
              <div className="flex items-center gap-3.5">
                <Avatar
                  name={detailPlayer.name}
                  src={detailPlayer.avatar_url}
                  jerseyNumber={detailPlayer.jersey_number}
                  size="lg"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <PositionBadge position={detailPlayer.preferred_position} size="md" />
                    <StatusBadge status={detailPlayer.status} />
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400">
                    Scouting baseline:{' '}
                    <span className="font-mono text-slate-200">
                      {detailPlayer.manual_rating !== null ? detailPlayer.manual_rating.toFixed(1) : 'Not set'}
                    </span>{' '}
                    • Recorded Match Avg:{' '}
                    <span className="font-mono text-amber-300">
                      {detailStats.averageRating !== null ? detailStats.averageRating.toFixed(2) : 'No ratings yet'}
                    </span>
                  </p>
                </div>
              </div>
              <div className="flex gap-1.5">
                {detailStats.recentForm.length > 0 ? (
                  detailStats.recentForm.map((f, i) => (
                    <span
                      key={i}
                      className={`h-7 w-7 rounded-lg flex items-center justify-center font-mono text-xs font-bold ${
                        f === 'W'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : f === 'D'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                      }`}
                    >
                      {f}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-500">No form recorded</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 text-center">
              {[
                ['Apps', detailStats.appearances],
                ['Goals', detailStats.goals],
                ['Assists', detailStats.assists],
                ['W-D-L', `${detailStats.wins}-${detailStats.draws}-${detailStats.losses}`],
                ['Clean Sheets', detailStats.cleanSheets],
                ['MOTM', detailStats.motmAwards],
              ].map(([label, val]) => (
                <div key={String(label)} className="rounded-xl border border-slate-800 bg-navy-900/60 p-2.5">
                  <p className="text-[10px] uppercase text-slate-500">{label}</p>
                  <p className="mt-1 font-mono text-base font-bold text-white tabular-nums">{val}</p>
                </div>
              ))}
            </div>

            {(detailPlayer.strengths || detailPlayer.weaknesses || detailPlayer.notes) && (
              <div className="rounded-xl border border-slate-800 bg-navy-900/50 p-3.5 space-y-1.5 text-xs">
                {detailPlayer.strengths && (
                  <p className="text-slate-300">
                    <strong className="text-emerald-400">Strengths:</strong> {detailPlayer.strengths}
                  </p>
                )}
                {detailPlayer.weaknesses && (
                  <p className="text-slate-300">
                    <strong className="text-amber-300">Areas to improve:</strong> {detailPlayer.weaknesses}
                  </p>
                )}
                {detailPlayer.notes && (
                  <p className="text-slate-400">
                    <strong className="text-slate-200">Notes:</strong> {detailPlayer.notes}
                  </p>
                )}
              </div>
            )}

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                Achievement Milestones
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {detailBadges.map((b) => (
                  <div
                    key={b.id}
                    className={`rounded-xl border p-2.5 text-xs ${
                      b.unlocked
                        ? 'border-turf-500/40 bg-turf-500/10 text-slate-100'
                        : 'border-slate-800 bg-navy-900/40 text-slate-500 opacity-75'
                    }`}
                  >
                    <p className="font-bold">{b.title}</p>
                    <p className="text-[11px] mt-0.5">{b.progressText}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <Link
                to={`/analytics?playerId=${detailPlayer.id}`}
                onClick={() => setDetailPlayerId(null)}
                className="btn-secondary text-xs py-2"
              >
                <BarChart3 className="h-3.5 w-3.5 text-turf-400" />
                Full Performance &amp; Match Log
              </Link>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Removal (Preserving Match History) */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Remove Player From Roster?"
        maxWidth="sm"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 flex gap-3 text-xs text-sky-100">
              <ShieldAlert className="h-5 w-5 text-sky-400 shrink-0" />
              <div>
                <p className="font-semibold">Historical Match Records Are Preserved</p>
                <p className="mt-1 text-slate-300">
                  Removing <strong>{deleteTarget.name}</strong> unlinks them from the active squad
                  while keeping their name snapshot on all past match lineups, goals, and reports.
                  Tip: If you want to keep them on leaderboards too, use &ldquo;Mark as Left
                  Team&rdquo; instead.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="btn-secondary">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = deleteTarget.id;
                  setDeleteTarget(null);
                  await removePlayerPreserveHistory(id);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-400"
              >
                Remove From Roster
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
