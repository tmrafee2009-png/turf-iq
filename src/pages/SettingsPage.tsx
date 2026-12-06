import React, { useState } from 'react';
import { z } from 'zod';
import {
  Bot,
  Check,
  CloudUpload,
  Copy,
  Database,
  Download,
  KeyRound,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import type { ScoringRules, TurfDataset, UserRole } from '../types/domain';
import { SupabaseGuideModal } from '../components/common/SupabaseGuideModal';
import { compressImageFile } from '../utils/imageCompress';
import {
  exportFullBackupJson,
  exportMatchesCsv,
  exportPlayerStatsCsv,
} from '../utils/exportData';
import {
  clearAiSessionOverride,
  getAiRuntimeConfig,
  isAiConfigured,
  saveAiSessionOverride,
  type AiProvider,
} from '../services/aiCoach';

const BackupSchema = z.object({
  data: z.object({
    team: z.object({
      id: z.string(),
      name: z.string(),
    }).passthrough(),
    players: z.array(z.any()),
    matches: z.array(z.any()),
    matchPlayers: z.array(z.any()),
    matchEvents: z.array(z.any()),
  }).passthrough(),
});

export const SettingsPage: React.FC = () => {
  const {
    mode,
    connectionState,
    lastSyncedAt,
    dataset,
    currentProfile,
    playerStats,
    isAdmin,
    isDemoSampleLoaded,
    localMigrationInfo,
    updateTeamSettings,
    updateMemberRole,
    joinWorkspaceByCode,
    regenerateWorkspaceCode,
    migrateLocalStorageToCloud,
    clearLocalMigrationCache,
    switchDemoRole,
    loadDemoSample,
    resetDemoToEmpty,
    importDatasetBackup,
    notify,
  } = useClub();

  // Team Branding State
  const [teamName, setTeamName] = useState(dataset.team.name);
  const [description, setDescription] = useState(dataset.team.description);
  const [primaryColor, setPrimaryColor] = useState(dataset.team.primary_color);
  const [accentColor, setAccentColor] = useState(dataset.team.accent_color);
  const [logoBlob, setLogoBlob] = useState<Blob | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(dataset.team.logo_url);
  const [savingTeam, setSavingTeam] = useState(false);

  // Scoring & Analytics Rules State
  const [rules, setRules] = useState<ScoringRules>(dataset.team.scoring_rules);
  const [savingRules, setSavingRules] = useState(false);

  // AI Coach Runtime Settings (Session-only override)
  const initialAi = getAiRuntimeConfig();
  const [aiProvider, setAiProvider] = useState<AiProvider>(initialAi.provider);
  const [aiApiKey, setAiApiKey] = useState(initialAi.apiKey);
  const [aiBaseUrl, setAiBaseUrl] = useState(initialAi.baseUrl);
  const [aiModel, setAiModel] = useState(initialAi.model);
  const [aiProxyUrl, setAiProxyUrl] = useState(initialAi.proxyUrl);

  const [guideOpen, setGuideOpen] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joiningWorkspace, setJoiningWorkspace] = useState(false);
  const [rotatingCode, setRotatingCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [migratingLocal, setMigratingLocal] = useState(false);
  const [applyLocalBranding, setApplyLocalBranding] = useState(false);
  const [clearLocalAfter, setClearLocalAfter] = useState(false);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { blob, dataUrl } = await compressImageFile(file, 256, 0.85);
      setLogoBlob(blob);
      setLogoPreview(dataUrl);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Invalid logo image.');
    }
  };

  const handleSaveTeamBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim()) {
      notify('error', 'Team name cannot be empty.');
      return;
    }
    setSavingTeam(true);
    try {
      await updateTeamSettings(
        {
          name: teamName.trim(),
          description: description.trim(),
          primary_color: primaryColor,
          accent_color: accentColor,
          logo_url: logoPreview,
        },
        logoBlob,
        logoPreview,
      );
      setLogoBlob(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save team branding.');
    } finally {
      setSavingTeam(false);
    }
  };

  const handleSaveScoringRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRules(true);
    try {
      await updateTeamSettings({ scoring_rules: rules });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save scoring rules.');
    } finally {
      setSavingRules(false);
    }
  };

  const handleSaveAiConfig = (e: React.FormEvent) => {
    e.preventDefault();
    saveAiSessionOverride({
      provider: aiProvider,
      apiKey: aiApiKey.trim(),
      baseUrl: aiBaseUrl.trim(),
      model: aiModel.trim(),
      proxyUrl: aiProxyUrl.trim(),
    });
    notify('success', 'AI Coach runtime settings saved for this browser session.');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validated = BackupSchema.safeParse(parsed);
      if (!validated.success) {
        notify('error', 'Invalid TURF IQ backup JSON format.');
        return;
      }
      await importDatasetBackup(validated.data.data as unknown as TurfDataset);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to import backup.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white">
            Settings &amp; Administration
          </h1>
          <p className="text-xs text-slate-400">
            Configure club branding, scoring rules, member roles, AI Coach integration, and data backups.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setGuideOpen(true)}
          className="btn-secondary text-xs py-2"
        >
          <Database className="h-3.5 w-3.5 text-turf-400" />
          Database &amp; Auth Guide
        </button>
      </div>

      {/* Persistence & Auth Status */}
      <div className="card-surface p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck
            className={`h-5 w-5 shrink-0 mt-0.5 ${
              mode === 'supabase' ? 'text-emerald-400' : 'text-amber-400'
            }`}
          />
          <div className="text-xs space-y-1">
            <p className="font-bold text-white text-sm">
              {mode === 'supabase'
                ? `Connected to Supabase Cloud Persistence (${connectionState.toUpperCase()})`
                : 'Running in Local Demo Mode (Browser localStorage Only)'}
            </p>
            <p className="text-slate-400">
              Active User: <strong className="text-slate-200">{currentProfile?.full_name}</strong> •
              Role: <strong className="text-turf-400 uppercase">{currentProfile?.role}</strong>
              {mode === 'supabase' && lastSyncedAt && (
                <> • Last Sync: <span className="font-mono">{new Date(lastSyncedAt).toLocaleTimeString()}</span></>
              )}
            </p>
          </div>
        </div>

        {mode === 'demo' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => switchDemoRole(isAdmin ? 'player' : 'admin')}
              className="btn-secondary text-xs py-1.5 px-3"
            >
              Switch to {isAdmin ? 'Player' : 'Admin'} View
            </button>
            {!isDemoSampleLoaded ? (
              <button
                type="button"
                onClick={loadDemoSample}
                className="btn-primary text-xs py-1.5 px-3"
              >
                <Sparkles className="h-3.5 w-3.5" /> Load Sample Club
              </button>
            ) : (
              <button
                type="button"
                onClick={resetDemoToEmpty}
                className="btn-secondary text-xs py-1.5 px-3 text-rose-300 border-rose-500/30"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset to Empty
              </button>
            )}
          </div>
        )}
      </div>

      {/* Shared Team Workspace & Safe LocalStorage Cloud Migration (Supabase Mode) */}
      {mode === 'supabase' && (
        <div id="migration" className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="card-surface p-5 space-y-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-turf-400" />
              Shared Team Workspace Sync
            </h2>
            <p className="text-xs text-slate-400">
              Share this invite code with teammates on other phones or laptops so they join the
              exact same Turf IQ workspace with live Realtime updates.
            </p>

            <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[10px] uppercase text-slate-500 font-semibold">
                  Workspace Invite Code
                </p>
                <p className="font-mono text-lg font-extrabold tracking-widest text-turf-400">
                  {dataset.team.workspace_code || 'PRIMARY'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {dataset.team.workspace_code && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(dataset.team.workspace_code || '');
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    className="btn-secondary text-xs py-1.5 px-3"
                  >
                    {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedCode ? 'Copied' : 'Copy'}
                  </button>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    disabled={rotatingCode}
                    onClick={async () => {
                      setRotatingCode(true);
                      try {
                        await regenerateWorkspaceCode();
                      } catch (err) {
                        notify('error', err instanceof Error ? err.message : 'Failed to rotate code.');
                      } finally {
                        setRotatingCode(false);
                      }
                    }}
                    className="btn-ghost text-xs py-1.5 px-2.5"
                    title="Rotate invite code"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${rotatingCode ? 'animate-spin' : ''}`} />
                    Rotate
                  </button>
                )}
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!joinCodeInput.trim()) return;
                setJoiningWorkspace(true);
                try {
                  await joinWorkspaceByCode(joinCodeInput.trim());
                  setJoinCodeInput('');
                } catch (err) {
                  notify('error', err instanceof Error ? err.message : 'Unable to join workspace.');
                } finally {
                  setJoiningWorkspace(false);
                }
              }}
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="Enter another workspace code..."
                className="input-field flex-1 font-mono uppercase text-xs"
              />
              <button type="submit" disabled={joiningWorkspace} className="btn-secondary text-xs py-2">
                {joiningWorkspace ? 'Joining...' : 'Switch Workspace'}
              </button>
            </form>
          </div>

          <div className="card-surface p-5 space-y-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <CloudUpload className="h-4 w-4 text-sky-400" />
              Local Browser Data Migration
            </h2>
            {localMigrationInfo.hasData ? (
              <>
                <p className="text-xs text-slate-300">
                  Found existing localStorage data on this browser:{' '}
                  <strong className="text-white">{localMigrationInfo.playerCount} player(s)</strong>,{' '}
                  <strong className="text-white">{localMigrationInfo.matchCount} match(es)</strong>, and{' '}
                  <strong className="text-white">{localMigrationInfo.eventCount} event(s)</strong>.
                </p>

                {localMigrationInfo.migratedInfo && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-200">
                    Previously migrated {localMigrationInfo.migratedInfo.playersImported} players &amp;{' '}
                    {localMigrationInfo.migratedInfo.matchesImported} matches on{' '}
                    {new Date(localMigrationInfo.migratedInfo.migratedAt).toLocaleString()}.
                    Re-running safely skips duplicates.
                  </div>
                )}

                <div className="space-y-2 text-xs text-slate-300">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={applyLocalBranding}
                      onChange={(e) => setApplyLocalBranding(e.target.checked)}
                      className="rounded border-slate-700 bg-navy-900"
                    />
                    Also overwrite cloud team branding &amp; scoring rules
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={clearLocalAfter}
                      onChange={(e) => setClearLocalAfter(e.target.checked)}
                      className="rounded border-slate-700 bg-navy-900"
                    />
                    Clear browser localStorage copy after successful upload
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isAdmin ? (
                    <button
                      type="button"
                      disabled={migratingLocal}
                      onClick={async () => {
                        setMigratingLocal(true);
                        try {
                          await migrateLocalStorageToCloud({
                            updateTeamBranding: applyLocalBranding,
                            clearLocalAfter,
                          });
                        } catch (err) {
                          notify('error', err instanceof Error ? err.message : 'Migration failed.');
                        } finally {
                          setMigratingLocal(false);
                        }
                      }}
                      className="btn-primary text-xs"
                    >
                      <CloudUpload className="h-3.5 w-3.5" />
                      {migratingLocal ? 'Migrating...' : 'Migrate Local Data to Cloud'}
                    </button>
                  ) : (
                    <span className="text-xs text-amber-300">
                      Only a Team Admin can import local data into the shared cloud workspace.
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={clearLocalMigrationCache}
                    className="btn-ghost text-xs text-slate-400"
                  >
                    Discard Local Cache
                  </button>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-400">
                No unmigrated local browser demo data found on this device. All changes are stored
                directly in Supabase and synced across devices.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Team Branding + Scoring Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={handleSaveTeamBranding} className="card-surface p-5 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Palette className="h-4 w-4 text-turf-400" />
            Club Profile &amp; Branding
          </h2>

          <div className="flex items-center gap-4">
            {logoPreview ? (
              <img
                src={logoPreview}
                alt="Club Logo"
                className="h-14 w-14 rounded-2xl object-cover border border-slate-700"
              />
            ) : (
              <div
                className="h-14 w-14 rounded-2xl border border-turf-500/30 bg-turf-500/15 flex items-center justify-center font-extrabold text-turf-300"
                style={{ borderColor: `${primaryColor}66` }}
              >
                IQ
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <label className="btn-secondary text-xs py-1.5 cursor-pointer">
                <Upload className="h-3.5 w-3.5" /> Upload Logo
                <input
                  type="file"
                  accept="image/*"
                  disabled={!isAdmin}
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
              {logoPreview && isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setLogoBlob(null);
                    setLogoPreview(null);
                  }}
                  className="btn-ghost text-xs text-rose-300 py-1.5"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Team Name</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              className="input-field"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
            <textarea
              rows={2}
              disabled={!isAdmin}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input-field"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Primary Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  disabled={!isAdmin}
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="h-9 w-12 rounded-lg border border-slate-700 bg-navy-900 cursor-pointer"
                />
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="input-field font-mono text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Accent Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  disabled={!isAdmin}
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="h-9 w-12 rounded-lg border border-slate-700 bg-navy-900 cursor-pointer"
                />
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="input-field font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {isAdmin && (
            <button type="submit" disabled={savingTeam} className="btn-primary text-xs">
              <Save className="h-3.5 w-3.5" />
              {savingTeam ? 'Saving...' : 'Save Club Branding'}
            </button>
          )}
        </form>

        <form onSubmit={handleSaveScoringRules} className="card-surface p-5 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Sliders className="h-4 w-4 text-sky-400" />
            Statistics &amp; Scoring Rules
          </h2>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Win Pts</label>
              <input
                type="number"
                disabled={!isAdmin}
                value={rules.win_points}
                onChange={(e) => setRules({ ...rules, win_points: Number(e.target.value) || 0 })}
                className="input-field font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Draw Pts</label>
              <input
                type="number"
                disabled={!isAdmin}
                value={rules.draw_points}
                onChange={(e) => setRules({ ...rules, draw_points: Number(e.target.value) || 0 })}
                className="input-field font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Loss Pts</label>
              <input
                type="number"
                disabled={!isAdmin}
                value={rules.loss_points}
                onChange={(e) => setRules({ ...rules, loss_points: Number(e.target.value) || 0 })}
                className="input-field font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Clean Sheet Min (mins)
              </label>
              <input
                type="number"
                min={1}
                max={120}
                disabled={!isAdmin}
                value={rules.clean_sheet_min_minutes}
                onChange={(e) =>
                  setRules({ ...rules, clean_sheet_min_minutes: Number(e.target.value) || 1 })
                }
                className="input-field font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Chemistry Min Matches
              </label>
              <input
                type="number"
                min={1}
                max={50}
                disabled={!isAdmin}
                value={rules.min_matches_for_chemistry}
                onChange={(e) =>
                  setRules({ ...rules, min_matches_for_chemistry: Number(e.target.value) || 1 })
                }
                className="input-field font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Rating Board Min Apps
              </label>
              <input
                type="number"
                min={1}
                max={50}
                disabled={!isAdmin}
                value={rules.min_appearances_for_rating_board}
                onChange={(e) =>
                  setRules({
                    ...rules,
                    min_appearances_for_rating_board: Number(e.target.value) || 1,
                  })
                }
                className="input-field font-mono"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1 text-xs text-slate-300">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={rules.allow_self_attendance}
                onChange={(e) => setRules({ ...rules, allow_self_attendance: e.target.checked })}
                className="rounded border-slate-700 bg-navy-900"
              />
              Allow players to mark their own match availability
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={rules.allow_player_motm_vote}
                onChange={(e) => setRules({ ...rules, allow_player_motm_vote: e.target.checked })}
                className="rounded border-slate-700 bg-navy-900"
              />
              Allow players to cast Man of the Match votes
            </label>
          </div>

          {isAdmin && (
            <button type="submit" disabled={savingRules} className="btn-primary text-xs">
              <Save className="h-3.5 w-3.5" />
              {savingRules ? 'Saving...' : 'Save Scoring Rules'}
            </button>
          )}
        </form>
      </div>

      {/* Member Roles & Linked Players */}
      <div className="card-surface p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Users className="h-4 w-4 text-turf-400" />
            Member Access &amp; Player Linking ({dataset.profiles.length})
          </h2>
          <p className="text-xs text-slate-400">
            Assign Admin vs Player roles and link user accounts to squad profiles for self check-in.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-navy-900/80 text-[11px] uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-3.5 py-2.5">Member</th>
                <th className="px-3.5 py-2.5">Email</th>
                <th className="px-3.5 py-2.5">Role</th>
                <th className="px-3.5 py-2.5">Linked Squad Player</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {dataset.profiles.map((prof) => (
                <tr key={prof.id}>
                  <td className="px-3.5 py-2.5 font-semibold text-white">{prof.full_name}</td>
                  <td className="px-3.5 py-2.5 text-slate-400">{prof.email}</td>
                  <td className="px-3.5 py-2.5">
                    <select
                      disabled={!isAdmin}
                      value={prof.role}
                      onChange={(e) =>
                        void updateMemberRole(
                          prof.id,
                          e.target.value as UserRole,
                          prof.linked_player_id,
                        )
                      }
                      className="input-field py-1 px-2 text-xs w-28"
                      aria-label={`Role for ${prof.full_name}`}
                    >
                      <option value="admin">Admin</option>
                      <option value="player">Player</option>
                    </select>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <select
                      disabled={!isAdmin}
                      value={prof.linked_player_id ?? ''}
                      onChange={(e) =>
                        void updateMemberRole(
                          prof.id,
                          prof.role,
                          e.target.value || null,
                        )
                      }
                      className="input-field py-1 px-2 text-xs w-48"
                      aria-label={`Linked player for ${prof.full_name}`}
                    >
                      <option value="">Unlinked</option>
                      {dataset.players.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.preferred_position})
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* AI Coach Configuration + Data Backup & Export */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={handleSaveAiConfig} className="card-surface p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Bot className="h-4 w-4 text-turf-400" />
              AI Coach API Configuration
            </h2>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                isAiConfigured()
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {isAiConfigured() ? 'Configured' : 'Not Configured'}
            </span>
          </div>

          <p className="text-[11px] text-slate-400">
            For production, configure <code className="font-mono text-slate-300">VITE_AI_PROXY_URL</code>{' '}
            (e.g. <code className="font-mono">/.netlify/functions/ai-coach</code>) or{' '}
            <code className="font-mono">VITE_AI_API_KEY</code> in environment variables. Session overrides
            below are stored in <code className="font-mono">sessionStorage</code> only.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Provider</label>
              <select
                value={aiProvider}
                onChange={(e) => {
                  const p = e.target.value as AiProvider;
                  setAiProvider(p);
                  if (p === 'gemini') {
                    setAiBaseUrl('https://generativelanguage.googleapis.com/v1beta');
                    setAiModel('gemini-2.5-flash');
                  } else if (p === 'openai') {
                    setAiBaseUrl('https://api.openai.com/v1');
                    setAiModel('gpt-4o-mini');
                  }
                }}
                className="input-field text-xs"
              >
                <option value="openai">OpenAI</option>
                <option value="gemini">Google Gemini</option>
                <option value="custom">Custom OpenAI-Compatible</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Model</label>
              <input
                type="text"
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                className="input-field font-mono text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Session API Key (Optional)
            </label>
            <input
              type="password"
              value={aiApiKey}
              onChange={(e) => setAiApiKey(e.target.value)}
              placeholder="sk-... or AIza..."
              className="input-field font-mono text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">API Base URL</label>
              <input
                type="text"
                value={aiBaseUrl}
                onChange={(e) => setAiBaseUrl(e.target.value)}
                className="input-field font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Proxy URL (Optional)
              </label>
              <input
                type="text"
                value={aiProxyUrl}
                onChange={(e) => setAiProxyUrl(e.target.value)}
                placeholder="/.netlify/functions/ai-coach"
                className="input-field font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className="btn-primary text-xs">
              Save Session Config
            </button>
            <button
              type="button"
              onClick={() => {
                clearAiSessionOverride();
                const fresh = getAiRuntimeConfig();
                setAiProvider(fresh.provider);
                setAiApiKey(fresh.apiKey);
                setAiBaseUrl(fresh.baseUrl);
                setAiModel(fresh.model);
                setAiProxyUrl(fresh.proxyUrl);
                notify('info', 'Cleared session AI configuration override.');
              }}
              className="btn-ghost text-xs"
            >
              Reset to Env Defaults
            </button>
          </div>
        </form>

        {/* Data Export & Backup */}
        <div className="card-surface p-5 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Download className="h-4 w-4 text-sky-400" />
            Data Export &amp; Backups
          </h2>
          <p className="text-xs text-slate-400">
            Download complete JSON snapshots or spreadsheet-ready CSV exports of player stats and
            historical match logs.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => exportFullBackupJson(dataset)}
              className="btn-secondary justify-start text-xs"
            >
              <Download className="h-4 w-4 text-turf-400" />
              Full Club Backup (.json)
            </button>
            <button
              type="button"
              onClick={() => exportPlayerStatsCsv(playerStats)}
              className="btn-secondary justify-start text-xs"
            >
              <Download className="h-4 w-4 text-sky-400" />
              Player Statistics (.csv)
            </button>
            <button
              type="button"
              onClick={() => exportMatchesCsv(dataset.matches)}
              className="btn-secondary justify-start text-xs"
            >
              <Download className="h-4 w-4 text-amber-400" />
              Match History (.csv)
            </button>

            {(mode === 'demo' || isAdmin) && (
              <label className="btn-secondary justify-start text-xs cursor-pointer">
                <Upload className="h-4 w-4 text-emerald-400" />
                {mode === 'demo' ? 'Restore Demo Backup (.json)' : 'Import JSON Backup to Cloud'}
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportBackup}
                  className="hidden"
                />
              </label>
            )}
          </div>
        </div>
      </div>

      <SupabaseGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
};
