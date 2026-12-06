import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  createDemoSampleDataset,
  createEmptyDataset,
} from '../data/demoSample';
import {
  isSupabaseConfigured,
  supabase,
  supabaseConfigError,
} from '../lib/supabaseClient';
import {
  clearLocalDemoCache,
  fetchSupabaseDataset,
  inspectLocalStorageData,
  loadDemoDataset,
  makeId,
  markLocalStorageMigrated,
  migrateDatasetToSupabase,
  saveDemoDataset,
  uploadMediaToSupabase,
  type LocalStorageInspection,
  type MigrationSummary,
} from '../services/repository';
import type {
  ActivityItem,
  Announcement,
  AvailabilityStatus,
  ChemistryPair,
  ComputedPlayerStats,
  Match,
  MatchAvailability,
  MatchEvent,
  MatchPlayer,
  Player,
  PlayerStatus,
  Profile,
  Team,
  TurfDataset,
  UserRole,
} from '../types/domain';
import {
  computeAllPlayerStats,
  computeTeamOverview,
  type TeamOverviewStats,
} from '../utils/analytics';
import { computeChemistryPairs } from '../utils/chemistry';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

export type SyncConnectionState =
  | 'demo'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline'
  | 'error';

interface ClubContextValue {
  mode: 'supabase' | 'demo';
  connectionState: SyncConnectionState;
  lastSyncedAt: string | null;
  loading: boolean;
  authLoading: boolean;
  isAuthenticated: boolean;
  error: string | null;
  dataset: TurfDataset;
  currentProfile: Profile | null;
  isAdmin: boolean;
  isDemoSampleLoaded: boolean;
  localMigrationInfo: LocalStorageInspection;
  playerStats: ComputedPlayerStats[];
  overview: TeamOverviewStats;
  chemistryPairs: ChemistryPair[];
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  notify: (type: ToastMessage['type'], text: string) => void;
  refreshData: () => Promise<void>;

  // Auth, Workspace & Migration controls
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    fullName: string,
    workspaceCode?: string,
  ) => Promise<void>;
  signOut: () => Promise<void>;
  joinWorkspaceByCode: (code: string) => Promise<void>;
  regenerateWorkspaceCode: () => Promise<string>;
  migrateLocalStorageToCloud: (options?: {
    updateTeamBranding?: boolean;
    clearLocalAfter?: boolean;
  }) => Promise<MigrationSummary>;
  clearLocalMigrationCache: () => void;
  switchDemoRole: (role: UserRole, linkedPlayerId?: string | null) => void;
  loadDemoSample: () => void;
  resetDemoToEmpty: () => void;
  importDatasetBackup: (incoming: TurfDataset) => Promise<void>;

  // Players
  addPlayer: (
    input: Omit<Player, 'id' | 'team_id' | 'created_at' | 'updated_at' | 'joined_at' | 'left_at'>,
    avatarBlob?: Blob | null,
    avatarDataUrl?: string | null,
  ) => Promise<Player>;
  updatePlayer: (
    playerId: string,
    patch: Partial<Player>,
    avatarBlob?: Blob | null,
    avatarDataUrl?: string | null,
  ) => Promise<void>;
  setPlayerStatus: (playerId: string, status: PlayerStatus) => Promise<void>;
  removePlayerPreserveHistory: (playerId: string) => Promise<void>;

  // Matches & Lineups
  createMatch: (
    matchInput: Omit<Match, 'id' | 'team_id' | 'created_at' | 'updated_at' | 'created_by'>,
    lineup: Array<Omit<MatchPlayer, 'id' | 'match_id' | 'created_at'>>,
  ) => Promise<Match>;
  updateMatch: (matchId: string, patch: Partial<Match>) => Promise<void>;
  saveMatchLineup: (
    matchId: string,
    lineup: Array<Omit<MatchPlayer, 'id' | 'match_id' | 'created_at'>>,
  ) => Promise<void>;
  deleteMatch: (matchId: string) => Promise<void>;

  // Live Match Center
  addMatchEvent: (eventInput: Omit<MatchEvent, 'id' | 'created_at'>) => Promise<void>;
  updateMatchEvent: (eventId: string, patch: Partial<MatchEvent>) => Promise<void>;
  deleteMatchEvent: (eventId: string) => Promise<void>;
  addPlayerToMatch: (
    matchId: string,
    item: Omit<MatchPlayer, 'id' | 'match_id' | 'created_at'>,
  ) => Promise<void>;
  removeMatchPlayer: (matchPlayerId: string) => Promise<void>;
  updateMatchPlayerRecord: (
    matchPlayerId: string,
    patch: Partial<
      Pick<
        MatchPlayer,
        | 'attendance_status'
        | 'match_rating'
        | 'minutes_played'
        | 'side'
        | 'role_slot'
        | 'is_starter'
        | 'slot_index'
        | 'pitch_x'
        | 'pitch_y'
      >
    >,
  ) => Promise<void>;
  completeMatch: (matchId: string) => Promise<void>;

  // Availability
  setPlayerAvailability: (
    matchId: string,
    playerId: string,
    status: AvailabilityStatus,
    note?: string,
  ) => Promise<void>;

  // Votes
  castMotmVote: (matchId: string, nomineePlayerId: string | null, nomineeName: string) => Promise<void>;
  castPotmVote: (monthKey: string, nomineePlayerId: string | null, nomineeName: string) => Promise<void>;

  // Club Admin
  addAnnouncement: (title: string, body: string, pinned: boolean) => Promise<void>;
  deleteAnnouncement: (id: string) => Promise<void>;
  updateTeamSettings: (
    patch: Partial<Team>,
    logoBlob?: Blob | null,
    logoDataUrl?: string | null,
  ) => Promise<void>;
  updateMemberRole: (profileId: string, role: UserRole, linkedPlayerId: string | null) => Promise<void>;
}

const ClubContext = createContext<ClubContextValue | undefined>(undefined);

function recalculateScoresFromEvents(events: MatchEvent[]): { scoreA: number; scoreB: number } {
  let scoreA = 0;
  let scoreB = 0;
  for (const evt of events) {
    if (evt.event_type === 'goal' || evt.event_type === 'penalty_goal') {
      if (evt.team_side === 'A') scoreA += 1;
      else scoreB += 1;
    } else if (evt.event_type === 'own_goal') {
      // Own goal by side A credits side B and vice versa
      if (evt.team_side === 'A') scoreB += 1;
      else scoreA += 1;
    }
  }
  return { scoreA, scoreB };
}

function upsertById<T extends { id: string }>(
  list: T[],
  item: T,
  prependOnInsert = false,
): T[] {
  const exists = list.some((entry) => entry.id === item.id);
  if (exists) {
    return list.map((entry) => (entry.id === item.id ? item : entry));
  }
  return prependOnInsert ? [item, ...list] : [...list, item];
}

export const ClubProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const mode: 'supabase' | 'demo' = isSupabaseConfigured ? 'supabase' : 'demo';
  const [dataset, setDataset] = useState<TurfDataset>(() =>
    mode === 'demo' ? loadDemoDataset() : createEmptyDataset(),
  );
  const [currentProfile, setCurrentProfile] = useState<Profile | null>(() =>
    mode === 'demo' ? loadDemoDataset().profiles[0] ?? null : null,
  );
  const [sessionUserId, setSessionUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(mode === 'supabase');
  const [authLoading, setAuthLoading] = useState<boolean>(mode === 'supabase');
  const [error, setError] = useState<string | null>(supabaseConfigError);
  const [connectionState, setConnectionState] = useState<SyncConnectionState>(() => {
    if (supabaseConfigError) return 'error';
    if (mode === 'demo') return 'demo';
    return typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'connecting';
  });
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [localMigrationInfo, setLocalMigrationInfo] = useState<LocalStorageInspection>(() =>
    inspectLocalStorageData(),
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const matchIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    matchIdsRef.current = new Set(dataset.matches.map((m) => m.id));
  }, [dataset.matches]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = makeId();
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const updateDemoDataset = useCallback((updater: (prev: TurfDataset) => TurfDataset) => {
    setDataset((prev) => {
      const next = updater(prev);
      saveDemoDataset(next);
      return next;
    });
  }, []);

  const logActivity = useCallback(
    async (actionType: string, summary: string, metadata: Record<string, unknown> = {}) => {
      const actor = currentProfile?.full_name || 'Organizer';
      if (mode === 'demo') {
        const item: ActivityItem = {
          id: makeId(),
          team_id: dataset.team.id,
          action_type: actionType,
          summary,
          actor_name: actor,
          metadata,
          created_at: new Date().toISOString(),
        };
        updateDemoDataset((prev) => ({
          ...prev,
          activities: [item, ...prev.activities].slice(0, 50),
        }));
      } else if (supabase && currentProfile) {
        const { data } = await supabase
          .from('activities')
          .insert({
            team_id: currentProfile.team_id,
            action_type: actionType,
            summary,
            actor_name: actor,
            metadata,
          })
          .select()
          .single();
        if (data) {
          setDataset((prev) => ({
            ...prev,
            activities: upsertById(prev.activities, data as ActivityItem, true).slice(0, 50),
          }));
        }
      }
    },
    [currentProfile, dataset.team.id, mode, updateDemoDataset],
  );

  const refreshData = useCallback(async () => {
    if (mode === 'demo') {
      const loaded = loadDemoDataset();
      setDataset(loaded);
      setCurrentProfile((prev) => {
        if (!prev) return loaded.profiles[0] ?? null;
        return loaded.profiles.find((p) => p.id === prev.id) ?? loaded.profiles[0] ?? null;
      });
      setConnectionState('demo');
      setLoading(false);
      return;
    }

    if (!supabase || !sessionUserId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { dataset: fetched, currentProfile: prof } = await fetchSupabaseDataset(sessionUserId);
      setDataset(fetched);
      setCurrentProfile(prof);
      setLastSyncedAt(new Date().toISOString());
      setLocalMigrationInfo(inspectLocalStorageData());
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionState('offline');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load club data from Supabase.';
      setError(msg);
      setConnectionState('error');
      notify('error', msg);
    } finally {
      setLoading(false);
    }
  }, [mode, notify, sessionUserId]);

  useEffect(() => {
    if (mode === 'demo') {
      setAuthLoading(false);
      setLoading(false);
      return;
    }
    if (!supabase) return;

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSessionUserId(data.session?.user?.id ?? null);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSessionUserId(session?.user?.id ?? null);
      setAuthLoading(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [mode]);

  useEffect(() => {
    if (mode === 'supabase' && sessionUserId) {
      void refreshData();
    } else if (mode === 'supabase' && !sessionUserId) {
      setLoading(false);
      setCurrentProfile(null);
      setConnectionState(supabaseConfigError ? 'error' : 'offline');
    }
  }, [mode, refreshData, sessionUserId]);

  // Network online/offline listeners + automatic resync on reconnect
  useEffect(() => {
    if (mode !== 'supabase') return;
    const handleOffline = () => setConnectionState('offline');
    const handleOnline = () => {
      setConnectionState('reconnecting');
      if (sessionUserId) {
        void refreshData();
      }
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [mode, refreshData, sessionUserId]);

  // Supabase Realtime multi-device workspace sync
  useEffect(() => {
    if (mode !== 'supabase' || !supabase || !sessionUserId || !currentProfile?.team_id) {
      return;
    }

    const teamId = currentProfile.team_id;
    setConnectionState((prev) => (prev === 'offline' ? 'offline' : 'connecting'));

    const markSynced = () => setLastSyncedAt(new Date().toISOString());

    const channel = supabase
      .channel(`turf-iq-workspace-${teamId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'teams', filter: `id=eq.${teamId}` },
        (payload) => {
          if (payload.eventType === 'UPDATE' && payload.new) {
            setDataset((prev) => ({ ...prev, team: payload.new as Team }));
            markSynced();
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'players', filter: `team_id=eq.${teamId}` },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new as Player;
            setDataset((prev) => ({
              ...prev,
              players: upsertById(prev.players, row).sort((a, b) => a.name.localeCompare(b.name)),
            }));
          } else if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as Partial<Player>)?.id;
            if (!oldId) return;
            setDataset((prev) => ({
              ...prev,
              players: prev.players.filter((p) => p.id !== oldId),
              matchPlayers: prev.matchPlayers.map((mp) =>
                mp.player_id === oldId ? { ...mp, player_id: null } : mp,
              ),
              matchEvents: prev.matchEvents.map((me) => ({
                ...me,
                player_id: me.player_id === oldId ? null : me.player_id,
                assist_player_id: me.assist_player_id === oldId ? null : me.assist_player_id,
                secondary_player_id: me.secondary_player_id === oldId ? null : me.secondary_player_id,
              })),
              motmVotes: prev.motmVotes.map((mv) =>
                mv.nominee_player_id === oldId ? { ...mv, nominee_player_id: null } : mv,
              ),
              potmVotes: prev.potmVotes.map((pv) =>
                pv.nominee_player_id === oldId ? { ...pv, nominee_player_id: null } : pv,
              ),
              profiles: prev.profiles.map((prof) =>
                prof.linked_player_id === oldId ? { ...prof, linked_player_id: null } : prof,
              ),
              availability: prev.availability.filter((av) => av.player_id !== oldId),
            }));
          }
          markSynced();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'matches', filter: `team_id=eq.${teamId}` },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new as Match;
            matchIdsRef.current.add(row.id);
            setDataset((prev) => ({
              ...prev,
              matches: upsertById(prev.matches, row, true).sort((a, b) =>
                b.match_date.localeCompare(a.match_date),
              ),
            }));
          } else if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as Partial<Match>)?.id;
            if (!oldId) return;
            matchIdsRef.current.delete(oldId);
            setDataset((prev) => ({
              ...prev,
              matches: prev.matches.filter((m) => m.id !== oldId),
              matchPlayers: prev.matchPlayers.filter((mp) => mp.match_id !== oldId),
              matchEvents: prev.matchEvents.filter((me) => me.match_id !== oldId),
              availability: prev.availability.filter((av) => av.match_id !== oldId),
              motmVotes: prev.motmVotes.filter((mv) => mv.match_id !== oldId),
            }));
          }
          markSynced();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles', filter: `team_id=eq.${teamId}` },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new as Profile;
            setDataset((prev) => ({
              ...prev,
              profiles: upsertById(prev.profiles, row),
            }));
            if (row.id === sessionUserId) {
              setCurrentProfile(row);
            }
          } else if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as Partial<Profile>)?.id;
            if (!oldId) return;
            setDataset((prev) => ({
              ...prev,
              profiles: prev.profiles.filter((p) => p.id !== oldId),
            }));
          }
          markSynced();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements', filter: `team_id=eq.${teamId}` },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new as Announcement;
            setDataset((prev) => ({
              ...prev,
              announcements: upsertById(prev.announcements, row, true),
            }));
          } else if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as Partial<Announcement>)?.id;
            if (!oldId) return;
            setDataset((prev) => ({
              ...prev,
              announcements: prev.announcements.filter((a) => a.id !== oldId),
            }));
          }
          markSynced();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'activities', filter: `team_id=eq.${teamId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as ActivityItem;
            setDataset((prev) => ({
              ...prev,
              activities: upsertById(prev.activities, row, true).slice(0, 50),
            }));
          } else if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as Partial<ActivityItem>)?.id;
            if (!oldId) return;
            setDataset((prev) => ({
              ...prev,
              activities: prev.activities.filter((a) => a.id !== oldId),
            }));
          }
          markSynced();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'potm_votes', filter: `team_id=eq.${teamId}` },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new as TurfDataset['potmVotes'][number];
            setDataset((prev) => ({
              ...prev,
              potmVotes: upsertById(prev.potmVotes, row),
            }));
          } else if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as Partial<TurfDataset['potmVotes'][number]>)?.id;
            if (!oldId) return;
            setDataset((prev) => ({
              ...prev,
              potmVotes: prev.potmVotes.filter((v) => v.id !== oldId),
            }));
          }
          markSynced();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'match_players' },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new as MatchPlayer;
            if (!matchIdsRef.current.has(row.match_id)) return;
            setDataset((prev) => ({
              ...prev,
              matchPlayers: upsertById(prev.matchPlayers, row),
            }));
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as Partial<MatchPlayer>;
            if (!oldRow?.id) return;
            if (oldRow.match_id && !matchIdsRef.current.has(oldRow.match_id)) return;
            setDataset((prev) => ({
              ...prev,
              matchPlayers: prev.matchPlayers.filter((mp) => mp.id !== oldRow.id),
            }));
          }
          markSynced();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'match_events' },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new as MatchEvent;
            if (!matchIdsRef.current.has(row.match_id)) return;
            setDataset((prev) => ({
              ...prev,
              matchEvents: upsertById(prev.matchEvents, row).sort((a, b) => a.minute - b.minute),
            }));
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as Partial<MatchEvent>;
            if (!oldRow?.id) return;
            if (oldRow.match_id && !matchIdsRef.current.has(oldRow.match_id)) return;
            setDataset((prev) => ({
              ...prev,
              matchEvents: prev.matchEvents.filter((me) => me.id !== oldRow.id),
            }));
          }
          markSynced();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'match_availability' },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new as MatchAvailability;
            if (!matchIdsRef.current.has(row.match_id)) return;
            setDataset((prev) => ({
              ...prev,
              availability: upsertById(prev.availability, row),
            }));
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as Partial<MatchAvailability>;
            if (!oldRow?.id) return;
            if (oldRow.match_id && !matchIdsRef.current.has(oldRow.match_id)) return;
            setDataset((prev) => ({
              ...prev,
              availability: prev.availability.filter((av) => av.id !== oldRow.id),
            }));
          }
          markSynced();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'motm_votes' },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new as TurfDataset['motmVotes'][number];
            if (!matchIdsRef.current.has(row.match_id)) return;
            setDataset((prev) => ({
              ...prev,
              motmVotes: upsertById(prev.motmVotes, row),
            }));
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as Partial<TurfDataset['motmVotes'][number]>;
            if (!oldRow?.id) return;
            if (oldRow.match_id && !matchIdsRef.current.has(oldRow.match_id)) return;
            setDataset((prev) => ({
              ...prev,
              motmVotes: prev.motmVotes.filter((mv) => mv.id !== oldRow.id),
            }));
          }
          markSynced();
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setConnectionState(
            typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'connected',
          );
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setConnectionState('reconnecting');
        } else if (status === 'CLOSED') {
          setConnectionState(
            typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting',
          );
        }
      });

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [currentProfile?.team_id, mode, sessionUserId]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error(supabaseConfigError || 'Supabase is not configured.');
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    if (err) throw new Error(err.message);
  }, []);

  const signUpWithEmail = useCallback(
    async (email: string, password: string, fullName: string, workspaceCode?: string) => {
      if (!supabase) throw new Error(supabaseConfigError || 'Supabase is not configured.');
      const trimmedCode = workspaceCode?.trim().toUpperCase();
      const { error: err } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            ...(trimmedCode ? { workspace_code: trimmedCode } : {}),
          },
        },
      });
      if (err) throw new Error(err.message);
    },
    [],
  );

  const signOut = useCallback(async () => {
    if (mode === 'supabase' && supabase) {
      await supabase.auth.signOut();
      setSessionUserId(null);
      setCurrentProfile(null);
      setDataset(createEmptyDataset());
      setConnectionState('offline');
    }
  }, [mode]);

  const joinWorkspaceByCode = useCallback(
    async (code: string) => {
      if (mode !== 'supabase' || !supabase || !sessionUserId) {
        throw new Error('Sign in with Supabase to join a shared workspace.');
      }
      const cleaned = code.trim().toUpperCase();
      if (!cleaned) throw new Error('Enter a workspace invite code.');
      const { error: rpcErr } = await supabase.rpc('join_workspace_by_code', { p_code: cleaned });
      if (rpcErr) throw new Error(rpcErr.message);
      await refreshData();
      notify('success', `Connected to workspace ${cleaned}.`);
    },
    [mode, notify, refreshData, sessionUserId],
  );

  const regenerateWorkspaceCode = useCallback(async (): Promise<string> => {
    if (mode !== 'supabase' || !supabase || !currentProfile) {
      throw new Error('Workspace invite codes are available in Supabase cloud mode.');
    }
    const { data, error: rpcErr } = await supabase.rpc('regenerate_workspace_code');
    if (rpcErr || !data) throw new Error(rpcErr?.message || 'Failed to rotate workspace code.');
    const nextCode = String(data);
    setDataset((prev) => ({
      ...prev,
      team: { ...prev.team, workspace_code: nextCode },
    }));
    notify('success', `Generated new workspace invite code: ${nextCode}`);
    return nextCode;
  }, [currentProfile, mode, notify]);

  const migrateLocalStorageToCloud = useCallback<ClubContextValue['migrateLocalStorageToCloud']>(
    async (options) => {
      if (mode !== 'supabase' || !currentProfile) {
        throw new Error('Connect and sign in to Supabase first to migrate local data.');
      }
      if (currentProfile.role !== 'admin') {
        throw new Error('Only a Team Admin can import local data into the shared cloud workspace.');
      }
      const inspection = inspectLocalStorageData();
      if (!inspection.dataset) {
        throw new Error('No local browser Turf IQ data found to migrate.');
      }
      const summary = await migrateDatasetToSupabase({
        incoming: inspection.dataset,
        targetTeamId: currentProfile.team_id,
        currentUserId: currentProfile.id,
        updateTeamBranding: options?.updateTeamBranding,
      });

      markLocalStorageMigrated({
        migratedAt: new Date().toISOString(),
        targetTeamId: currentProfile.team_id,
        playersImported: summary.playersImported,
        matchesImported: summary.matchesImported,
      });

      if (options?.clearLocalAfter) {
        clearLocalDemoCache();
      }

      setLocalMigrationInfo(inspectLocalStorageData());
      await refreshData();
      notify(
        'success',
        `Migrated ${summary.playersImported} player(s) and ${summary.matchesImported} match(es) to Supabase.`,
      );
      return summary;
    },
    [currentProfile, mode, notify, refreshData],
  );

  const clearLocalMigrationCache = useCallback(() => {
    clearLocalDemoCache();
    setLocalMigrationInfo(inspectLocalStorageData());
    notify('info', 'Cleared local browser demo cache.');
  }, [notify]);

  const switchDemoRole = useCallback(
    (role: UserRole, linkedPlayerId?: string | null) => {
      if (mode !== 'demo') return;
      const now = new Date().toISOString();
      const firstPlayerId = linkedPlayerId ?? dataset.players.find((p) => p.status === 'active')?.id ?? null;
      const nextProfile: Profile =
        role === 'admin'
          ? {
              id: 'demo-admin-profile',
              team_id: dataset.team.id,
              email: 'admin@turfiq.local',
              full_name: 'Club Organizer (Demo Admin)',
              role: 'admin',
              linked_player_id: firstPlayerId,
              created_at: now,
              updated_at: now,
            }
          : {
              id: 'demo-player-profile',
              team_id: dataset.team.id,
              email: 'player@turfiq.local',
              full_name:
                dataset.players.find((p) => p.id === firstPlayerId)?.name || 'Squad Player (Demo)',
              role: 'player',
              linked_player_id: firstPlayerId,
              created_at: now,
              updated_at: now,
            };
      setCurrentProfile(nextProfile);
      notify('info', `Switched Demo View to ${role.toUpperCase()} role.`);
    },
    [dataset.players, dataset.team.id, mode, notify],
  );

  const loadDemoSample = useCallback(() => {
    if (mode !== 'demo') return;
    const sample = createDemoSampleDataset();
    saveDemoDataset(sample);
    setDataset(sample);
    setCurrentProfile(sample.profiles[0]);
    notify('success', 'Loaded Demo Sandbox sample squad & match records.');
  }, [mode, notify]);

  const resetDemoToEmpty = useCallback(() => {
    if (mode !== 'demo') return;
    const empty = createEmptyDataset();
    saveDemoDataset(empty);
    setDataset(empty);
    setCurrentProfile(empty.profiles[0]);
    notify('info', 'Demo Sandbox reset to an empty squad.');
  }, [mode, notify]);

  const importDatasetBackup = useCallback(
    async (incoming: TurfDataset) => {
      if (mode === 'demo') {
        saveDemoDataset(incoming);
        setDataset(incoming);
        setCurrentProfile(incoming.profiles[0] ?? createEmptyDataset().profiles[0]);
        setLocalMigrationInfo(inspectLocalStorageData());
        notify('success', 'Backup restored into local Demo Sandbox.');
        return;
      }
      if (!currentProfile || currentProfile.role !== 'admin') {
        throw new Error('Only Team Admins can import JSON backups into the shared cloud workspace.');
      }
      const summary = await migrateDatasetToSupabase({
        incoming,
        targetTeamId: currentProfile.team_id,
        currentUserId: currentProfile.id,
        updateTeamBranding: false,
      });
      await refreshData();
      notify(
        'success',
        `Imported ${summary.playersImported} player(s) and ${summary.matchesImported} match(es) into Supabase.`,
      );
    },
    [currentProfile, mode, notify, refreshData],
  );

  // PLAYERS
  const addPlayer = useCallback<ClubContextValue['addPlayer']>(
    async (input, avatarBlob, avatarDataUrl) => {
      const now = new Date().toISOString();
      if (mode === 'demo') {
        const created: Player = {
          ...input,
          id: makeId(),
          team_id: dataset.team.id,
          avatar_url: avatarDataUrl ?? input.avatar_url ?? null,
          joined_at: now,
          left_at: input.status === 'left' ? now : null,
          created_at: now,
          updated_at: now,
        };
        updateDemoDataset((prev) => ({
          ...prev,
          players: [...prev.players, created],
        }));
        await logActivity('player_added', `Added ${created.name} (${created.preferred_position})`);
        notify('success', `${created.name} added to the squad.`);
        return created;
      }

      if (!supabase || !currentProfile) throw new Error('Not authenticated.');
      const newId = makeId();
      let avatarUrl = input.avatar_url ?? null;
      if (avatarBlob) {
        avatarUrl = await uploadMediaToSupabase('player-avatars', `${currentProfile.team_id}/${newId}.webp`, avatarBlob);
      }
      const { data, error: err } = await supabase
        .from('players')
        .insert({
          id: newId,
          team_id: currentProfile.team_id,
          ...input,
          avatar_url: avatarUrl,
          joined_at: now,
          left_at: input.status === 'left' ? now : null,
        })
        .select()
        .single();
      if (err || !data) throw new Error(err?.message || 'Failed to add player.');
      const created = data as Player;
      setDataset((prev) => ({
        ...prev,
        players: upsertById(prev.players, created).sort((a, b) => a.name.localeCompare(b.name)),
      }));
      await logActivity('player_added', `Added ${created.name} (${created.preferred_position})`);
      notify('success', `${created.name} added to the squad.`);
      return created;
    },
    [currentProfile, dataset.team.id, logActivity, mode, notify, updateDemoDataset],
  );

  const updatePlayer = useCallback<ClubContextValue['updatePlayer']>(
    async (playerId, patch, avatarBlob, avatarDataUrl) => {
      const now = new Date().toISOString();
      if (mode === 'demo') {
        updateDemoDataset((prev) => ({
          ...prev,
          players: prev.players.map((p) =>
            p.id === playerId
              ? {
                  ...p,
                  ...patch,
                  avatar_url:
                    avatarDataUrl !== undefined
                      ? avatarDataUrl
                      : 'avatar_url' in patch
                        ? (patch.avatar_url ?? null)
                        : p.avatar_url,
                  updated_at: now,
                }
              : p,
          ),
        }));
        notify('success', 'Player profile updated.');
        return;
      }

      if (!supabase || !currentProfile) throw new Error('Not authenticated.');
      let avatarUrl = patch.avatar_url;
      if (avatarBlob) {
        avatarUrl = await uploadMediaToSupabase('player-avatars', `${currentProfile.team_id}/${playerId}.webp`, avatarBlob);
      }
      const payload = { ...patch, ...(avatarUrl !== undefined ? { avatar_url: avatarUrl } : {}) };
      const { data, error: err } = await supabase
        .from('players')
        .update(payload)
        .eq('id', playerId)
        .select()
        .single();
      if (err || !data) throw new Error(err?.message || 'Failed to update player.');
      setDataset((prev) => ({
        ...prev,
        players: prev.players.map((p) => (p.id === playerId ? (data as Player) : p)),
      }));
      notify('success', 'Player profile updated.');
    },
    [currentProfile, mode, notify, updateDemoDataset],
  );

  const setPlayerStatus = useCallback(
    async (playerId: string, status: PlayerStatus) => {
      const player = dataset.players.find((p) => p.id === playerId);
      const leftAt = status === 'left' ? new Date().toISOString() : null;
      await updatePlayer(playerId, { status, left_at: leftAt });
      if (player) {
        await logActivity('player_status', `Marked ${player.name} as ${status}`);
      }
    },
    [dataset.players, logActivity, updatePlayer],
  );

  const removePlayerPreserveHistory = useCallback(
    async (playerId: string) => {
      const target = dataset.players.find((p) => p.id === playerId);
      if (!target) return;

      if (mode === 'demo') {
        updateDemoDataset((prev) => ({
          ...prev,
          players: prev.players.filter((p) => p.id !== playerId),
          // Preserve snapshot names on matchPlayers, matchEvents, motmVotes, potmVotes while unlinking player_id
          matchPlayers: prev.matchPlayers.map((mp) =>
            mp.player_id === playerId ? { ...mp, player_id: null } : mp,
          ),
          matchEvents: prev.matchEvents.map((me) => ({
            ...me,
            player_id: me.player_id === playerId ? null : me.player_id,
            assist_player_id: me.assist_player_id === playerId ? null : me.assist_player_id,
            secondary_player_id: me.secondary_player_id === playerId ? null : me.secondary_player_id,
          })),
          motmVotes: prev.motmVotes.map((mv) =>
            mv.nominee_player_id === playerId ? { ...mv, nominee_player_id: null } : mv,
          ),
          potmVotes: prev.potmVotes.map((pv) =>
            pv.nominee_player_id === playerId ? { ...pv, nominee_player_id: null } : pv,
          ),
          profiles: prev.profiles.map((prof) =>
            prof.linked_player_id === playerId ? { ...prof, linked_player_id: null } : prof,
          ),
          availability: prev.availability.filter((av) => av.player_id !== playerId),
        }));
      } else if (supabase) {
        // DB foreign keys use ON DELETE SET NULL on match_players, match_events, motm_votes, potm_votes
        const { error: err } = await supabase.from('players').delete().eq('id', playerId);
        if (err) throw new Error(err.message);
        await refreshData();
      }
      await logActivity('player_removed', `Removed ${target.name} from roster (historical match snapshots preserved)`);
      notify('info', `${target.name} removed. Past match records remain intact.`);
    },
    [dataset.players, logActivity, mode, notify, refreshData, updateDemoDataset],
  );

  // MATCHES & LINEUPS
  const createMatch = useCallback<ClubContextValue['createMatch']>(
    async (matchInput, lineup) => {
      const now = new Date().toISOString();
      if (mode === 'demo') {
        const matchId = makeId();
        const match: Match = {
          ...matchInput,
          id: matchId,
          team_id: dataset.team.id,
          created_by: currentProfile?.id ?? null,
          created_at: now,
          updated_at: now,
        };
        const matchPlayers: MatchPlayer[] = lineup.map((item) => ({
          ...item,
          id: makeId(),
          match_id: matchId,
          created_at: now,
        }));
        updateDemoDataset((prev) => ({
          ...prev,
          matches: [match, ...prev.matches],
          matchPlayers: [...prev.matchPlayers, ...matchPlayers],
        }));
        await logActivity('match_created', `Created ${match.format_label} match: ${match.title}`);
        notify('success', `Match "${match.title}" saved.`);
        return match;
      }

      if (!supabase || !currentProfile) throw new Error('Not authenticated.');
      const { data: mData, error: mErr } = await supabase
        .from('matches')
        .insert({
          ...matchInput,
          team_id: currentProfile.team_id,
          created_by: currentProfile.id,
        })
        .select()
        .single();
      if (mErr || !mData) throw new Error(mErr?.message || 'Failed to create match.');
      const createdMatch = mData as Match;

      let createdLineup: MatchPlayer[] = [];
      if (lineup.length > 0) {
        const { data: mpData, error: mpErr } = await supabase
          .from('match_players')
          .insert(lineup.map((item) => ({ ...item, match_id: createdMatch.id })))
          .select();
        if (mpErr) throw new Error(mpErr.message);
        createdLineup = (mpData ?? []) as MatchPlayer[];
      }

      setDataset((prev) => ({
        ...prev,
        matches: upsertById(prev.matches, createdMatch, true),
        matchPlayers: [
          ...prev.matchPlayers.filter((mp) => mp.match_id !== createdMatch.id),
          ...createdLineup,
        ],
      }));
      await logActivity('match_created', `Created ${createdMatch.format_label} match: ${createdMatch.title}`);
      notify('success', `Match "${createdMatch.title}" saved.`);
      return createdMatch;
    },
    [currentProfile, dataset.team.id, logActivity, mode, notify, updateDemoDataset],
  );

  const updateMatch = useCallback<ClubContextValue['updateMatch']>(
    async (matchId, patch) => {
      const now = new Date().toISOString();
      if (mode === 'demo') {
        updateDemoDataset((prev) => ({
          ...prev,
          matches: prev.matches.map((m) => (m.id === matchId ? { ...m, ...patch, updated_at: now } : m)),
        }));
        return;
      }
      if (!supabase) throw new Error('Not authenticated.');
      const { data, error: err } = await supabase
        .from('matches')
        .update(patch)
        .eq('id', matchId)
        .select()
        .single();
      if (err || !data) throw new Error(err?.message || 'Failed to update match.');
      setDataset((prev) => ({
        ...prev,
        matches: prev.matches.map((m) => (m.id === matchId ? (data as Match) : m)),
      }));
    },
    [mode, updateDemoDataset],
  );

  const saveMatchLineup = useCallback<ClubContextValue['saveMatchLineup']>(
    async (matchId, lineup) => {
      const now = new Date().toISOString();
      if (mode === 'demo') {
        const nextRows: MatchPlayer[] = lineup.map((item) => ({
          ...item,
          id: makeId(),
          match_id: matchId,
          created_at: now,
        }));
        updateDemoDataset((prev) => ({
          ...prev,
          matchPlayers: [...prev.matchPlayers.filter((mp) => mp.match_id !== matchId), ...nextRows],
        }));
        notify('success', 'Match lineup updated.');
        return;
      }

      if (!supabase) throw new Error('Not authenticated.');
      let inserted: MatchPlayer[] = [];
      const rpcRes = await supabase.rpc('replace_match_lineup', {
        p_match_id: matchId,
        p_lineup: lineup,
      });

      if (!rpcRes.error) {
        inserted = (rpcRes.data ?? []) as MatchPlayer[];
      } else {
        // Fallback when migration 004 RPC is not yet installed
        const { error: delErr } = await supabase.from('match_players').delete().eq('match_id', matchId);
        if (delErr) throw new Error(delErr.message);

        if (lineup.length > 0) {
          const { data, error: insErr } = await supabase
            .from('match_players')
            .insert(lineup.map((item) => ({ ...item, match_id: matchId })))
            .select();
          if (insErr) throw new Error(insErr.message);
          inserted = (data ?? []) as MatchPlayer[];
        }
      }

      setDataset((prev) => ({
        ...prev,
        matchPlayers: [...prev.matchPlayers.filter((mp) => mp.match_id !== matchId), ...inserted],
      }));
      notify('success', 'Match lineup updated.');
    },
    [mode, notify, updateDemoDataset],
  );

  const deleteMatch = useCallback(
    async (matchId: string) => {
      if (mode === 'demo') {
        updateDemoDataset((prev) => ({
          ...prev,
          matches: prev.matches.filter((m) => m.id !== matchId),
          matchPlayers: prev.matchPlayers.filter((mp) => mp.match_id !== matchId),
          matchEvents: prev.matchEvents.filter((me) => me.match_id !== matchId),
          availability: prev.availability.filter((av) => av.match_id !== matchId),
          motmVotes: prev.motmVotes.filter((mv) => mv.match_id !== matchId),
        }));
      } else if (supabase) {
        const { error: err } = await supabase.from('matches').delete().eq('id', matchId);
        if (err) throw new Error(err.message);
        setDataset((prev) => ({
          ...prev,
          matches: prev.matches.filter((m) => m.id !== matchId),
          matchPlayers: prev.matchPlayers.filter((mp) => mp.match_id !== matchId),
          matchEvents: prev.matchEvents.filter((me) => me.match_id !== matchId),
          availability: prev.availability.filter((av) => av.match_id !== matchId),
          motmVotes: prev.motmVotes.filter((mv) => mv.match_id !== matchId),
        }));
      }
      notify('info', 'Match deleted.');
    },
    [mode, notify, updateDemoDataset],
  );

  // LIVE MATCH CENTER EVENTS
  const syncScoreFromEvents = useCallback(
    async (matchId: string, matchEventsAfter: MatchEvent[]) => {
      const relevant = matchEventsAfter.filter((e) => e.match_id === matchId);
      const { scoreA, scoreB } = recalculateScoresFromEvents(relevant);
      await updateMatch(matchId, { team_a_score: scoreA, team_b_score: scoreB });
    },
    [updateMatch],
  );

  const addMatchEvent = useCallback<ClubContextValue['addMatchEvent']>(
    async (eventInput) => {
      const now = new Date().toISOString();
      if (mode === 'demo') {
        const created: MatchEvent = { ...eventInput, id: makeId(), created_at: now };
        const nextEvents = [...dataset.matchEvents, created];
        const relevant = nextEvents.filter((e) => e.match_id === eventInput.match_id);
        const { scoreA, scoreB } = recalculateScoresFromEvents(relevant);
        updateDemoDataset((prev) => ({
          ...prev,
          matchEvents: [...prev.matchEvents, created],
          matches: prev.matches.map((m) =>
            m.id === eventInput.match_id
              ? { ...m, team_a_score: scoreA, team_b_score: scoreB, updated_at: now }
              : m,
          ),
        }));
        notify('success', `Recorded ${created.event_type.replace('_', ' ')} (${created.minute}')`);
        return;
      }

      if (!supabase) throw new Error('Not authenticated.');
      const { data, error: err } = await supabase.from('match_events').insert(eventInput).select().single();
      if (err || !data) throw new Error(err?.message || 'Failed to save match event.');
      const created = data as MatchEvent;
      const nextEvents = upsertById(dataset.matchEvents, created);
      setDataset((prev) => ({
        ...prev,
        matchEvents: upsertById(prev.matchEvents, created),
      }));
      await syncScoreFromEvents(eventInput.match_id, nextEvents);
      notify('success', `Recorded ${created.event_type.replace('_', ' ')} (${created.minute}')`);
    },
    [dataset.matchEvents, mode, notify, syncScoreFromEvents, updateDemoDataset],
  );

  const updateMatchEvent = useCallback<ClubContextValue['updateMatchEvent']>(
    async (eventId, patch) => {
      const existing = dataset.matchEvents.find((e) => e.id === eventId);
      if (!existing) return;
      const now = new Date().toISOString();

      if (mode === 'demo') {
        const nextEvents = dataset.matchEvents.map((e) => (e.id === eventId ? { ...e, ...patch } : e));
        const { scoreA, scoreB } = recalculateScoresFromEvents(
          nextEvents.filter((e) => e.match_id === existing.match_id),
        );
        updateDemoDataset((prev) => ({
          ...prev,
          matchEvents: prev.matchEvents.map((e) => (e.id === eventId ? { ...e, ...patch } : e)),
          matches: prev.matches.map((m) =>
            m.id === existing.match_id
              ? { ...m, team_a_score: scoreA, team_b_score: scoreB, updated_at: now }
              : m,
          ),
        }));
        notify('success', 'Match event updated.');
        return;
      }

      if (!supabase) throw new Error('Not authenticated.');
      const { data, error: err } = await supabase
        .from('match_events')
        .update(patch)
        .eq('id', eventId)
        .select()
        .single();
      if (err || !data) throw new Error(err?.message || 'Failed to update event.');
      const updated = data as MatchEvent;
      const nextEvents = dataset.matchEvents.map((e) => (e.id === eventId ? updated : e));
      setDataset((prev) => ({
        ...prev,
        matchEvents: prev.matchEvents.map((e) => (e.id === eventId ? updated : e)),
      }));
      await syncScoreFromEvents(existing.match_id, nextEvents);
      notify('success', 'Match event updated.');
    },
    [dataset.matchEvents, mode, notify, syncScoreFromEvents, updateDemoDataset],
  );

  const deleteMatchEvent = useCallback(
    async (eventId: string) => {
      const existing = dataset.matchEvents.find((e) => e.id === eventId);
      if (!existing) return;
      const now = new Date().toISOString();

      if (mode === 'demo') {
        const nextEvents = dataset.matchEvents.filter((e) => e.id !== eventId);
        const { scoreA, scoreB } = recalculateScoresFromEvents(
          nextEvents.filter((e) => e.match_id === existing.match_id),
        );
        updateDemoDataset((prev) => ({
          ...prev,
          matchEvents: prev.matchEvents.filter((e) => e.id !== eventId),
          matches: prev.matches.map((m) =>
            m.id === existing.match_id
              ? { ...m, team_a_score: scoreA, team_b_score: scoreB, updated_at: now }
              : m,
          ),
        }));
        notify('info', 'Match event removed.');
        return;
      }

      if (!supabase) throw new Error('Not authenticated.');
      const { error: err } = await supabase.from('match_events').delete().eq('id', eventId);
      if (err) throw new Error(err.message);
      const nextEvents = dataset.matchEvents.filter((e) => e.id !== eventId);
      setDataset((prev) => ({ ...prev, matchEvents: nextEvents }));
      await syncScoreFromEvents(existing.match_id, nextEvents);
      notify('info', 'Match event removed.');
    },
    [dataset.matchEvents, mode, notify, syncScoreFromEvents, updateDemoDataset],
  );

  const addPlayerToMatch = useCallback<ClubContextValue['addPlayerToMatch']>(
    async (matchId, item) => {
      const now = new Date().toISOString();
      if (mode === 'demo') {
        const created: MatchPlayer = {
          ...item,
          id: makeId(),
          match_id: matchId,
          created_at: now,
        };
        updateDemoDataset((prev) => ({
          ...prev,
          matchPlayers: [...prev.matchPlayers, created],
        }));
        notify('success', `${created.player_name_snapshot} added to match sheet.`);
        return;
      }

      if (!supabase) throw new Error('Not authenticated.');
      const { data, error: err } = await supabase
        .from('match_players')
        .insert({ ...item, match_id: matchId })
        .select()
        .single();
      if (err || !data) throw new Error(err?.message || 'Failed to add player to match.');
      const created = data as MatchPlayer;
      setDataset((prev) => ({
        ...prev,
        matchPlayers: upsertById(prev.matchPlayers, created),
      }));
      notify('success', `${created.player_name_snapshot} added to match sheet.`);
    },
    [mode, notify, updateDemoDataset],
  );

  const removeMatchPlayer = useCallback<ClubContextValue['removeMatchPlayer']>(
    async (matchPlayerId) => {
      if (mode === 'demo') {
        updateDemoDataset((prev) => ({
          ...prev,
          matchPlayers: prev.matchPlayers.filter((mp) => mp.id !== matchPlayerId),
        }));
        notify('info', 'Removed player from match sheet.');
        return;
      }

      if (!supabase) throw new Error('Not authenticated.');
      const { error: err } = await supabase.from('match_players').delete().eq('id', matchPlayerId);
      if (err) throw new Error(err.message);
      setDataset((prev) => ({
        ...prev,
        matchPlayers: prev.matchPlayers.filter((mp) => mp.id !== matchPlayerId),
      }));
      notify('info', 'Removed player from match sheet.');
    },
    [mode, notify, updateDemoDataset],
  );

  const updateMatchPlayerRecord = useCallback<ClubContextValue['updateMatchPlayerRecord']>(
    async (matchPlayerId, patch) => {
      if (mode === 'demo') {
        updateDemoDataset((prev) => ({
          ...prev,
          matchPlayers: prev.matchPlayers.map((mp) =>
            mp.id === matchPlayerId ? { ...mp, ...patch } : mp,
          ),
        }));
        return;
      }
      if (!supabase) throw new Error('Not authenticated.');
      const { data, error: err } = await supabase
        .from('match_players')
        .update(patch)
        .eq('id', matchPlayerId)
        .select()
        .single();
      if (err || !data) throw new Error(err?.message || 'Failed to update player match record.');
      setDataset((prev) => ({
        ...prev,
        matchPlayers: prev.matchPlayers.map((mp) => (mp.id === matchPlayerId ? (data as MatchPlayer) : mp)),
      }));
    },
    [mode, updateDemoDataset],
  );

  const completeMatch = useCallback(
    async (matchId: string) => {
      const m = dataset.matches.find((item) => item.id === matchId);
      await updateMatch(matchId, { status: 'completed' });
      if (m) {
        await logActivity(
          'match_completed',
          `Final whistle: ${m.team_a_name} ${m.team_a_score} - ${m.team_b_score} ${m.team_b_name}`,
        );
      }
      notify('success', 'Match marked as completed and locked into player statistics.');
    },
    [dataset.matches, logActivity, notify, updateMatch],
  );

  // AVAILABILITY
  const setPlayerAvailability = useCallback<ClubContextValue['setPlayerAvailability']>(
    async (matchId, playerId, status, note = '') => {
      const now = new Date().toISOString();
      if (mode === 'demo') {
        updateDemoDataset((prev) => {
          const idx = prev.availability.findIndex(
            (a) => a.match_id === matchId && a.player_id === playerId,
          );
          if (idx >= 0) {
            const copy = [...prev.availability];
            copy[idx] = { ...copy[idx], status, note, updated_by: currentProfile?.id ?? null, updated_at: now };
            return { ...prev, availability: copy };
          }
          return {
            ...prev,
            availability: [
              ...prev.availability,
              {
                id: makeId(),
                match_id: matchId,
                player_id: playerId,
                status,
                note,
                updated_by: currentProfile?.id ?? null,
                updated_at: now,
              },
            ],
          };
        });
        return;
      }

      if (!supabase || !currentProfile) throw new Error('Not authenticated.');
      const { data, error: err } = await supabase
        .from('match_availability')
        .upsert(
          {
            match_id: matchId,
            player_id: playerId,
            status,
            note,
            updated_by: currentProfile.id,
          },
          { onConflict: 'match_id,player_id' },
        )
        .select()
        .single();
      if (err || !data) throw new Error(err?.message || 'Failed to update availability.');
      const saved = data as MatchAvailability;
      setDataset((prev) => {
        const exists = prev.availability.some((a) => a.id === saved.id || (a.match_id === matchId && a.player_id === playerId));
        return {
          ...prev,
          availability: exists
            ? prev.availability.map((a) => (a.match_id === matchId && a.player_id === playerId ? saved : a))
            : [...prev.availability, saved],
        };
      });
    },
    [currentProfile, mode, updateDemoDataset],
  );

  // VOTING
  const castMotmVote = useCallback<ClubContextValue['castMotmVote']>(
    async (matchId, nomineePlayerId, nomineeName) => {
      const voterId = currentProfile?.id || 'demo-admin-profile';
      const voterName = currentProfile?.full_name || 'Member';
      const now = new Date().toISOString();

      if (mode === 'demo') {
        updateDemoDataset((prev) => {
          const existingIdx = prev.motmVotes.findIndex(
            (v) => v.match_id === matchId && v.voter_profile_id === voterId,
          );
          const nextVote = {
            id: existingIdx >= 0 ? prev.motmVotes[existingIdx].id : makeId(),
            match_id: matchId,
            voter_profile_id: voterId,
            voter_name: voterName,
            nominee_player_id: nomineePlayerId,
            nominee_name_snapshot: nomineeName,
            created_at: now,
          };
          const list = [...prev.motmVotes];
          if (existingIdx >= 0) list[existingIdx] = nextVote;
          else list.push(nextVote);
          return { ...prev, motmVotes: list };
        });
        notify('success', `Voted ${nomineeName} as Man of the Match.`);
        return;
      }

      if (!supabase || !currentProfile) throw new Error('Not authenticated.');
      const { data, error: err } = await supabase
        .from('motm_votes')
        .upsert(
          {
            match_id: matchId,
            voter_profile_id: currentProfile.id,
            voter_name: voterName,
            nominee_player_id: nomineePlayerId,
            nominee_name_snapshot: nomineeName,
          },
          { onConflict: 'match_id,voter_profile_id' },
        )
        .select()
        .single();
      if (err || !data) throw new Error(err?.message || 'Failed to record MOTM vote.');
      const saved = data as TurfDataset['motmVotes'][number];
      setDataset((prev) => ({
        ...prev,
        motmVotes: [
          ...prev.motmVotes.filter(
            (v) => !(v.match_id === matchId && v.voter_profile_id === currentProfile.id),
          ),
          saved,
        ],
      }));
      notify('success', `Voted ${nomineeName} as Man of the Match.`);
    },
    [currentProfile, mode, notify, updateDemoDataset],
  );

  const castPotmVote = useCallback<ClubContextValue['castPotmVote']>(
    async (monthKey, nomineePlayerId, nomineeName) => {
      const voterId = currentProfile?.id || 'demo-admin-profile';
      const voterName = currentProfile?.full_name || 'Member';
      const now = new Date().toISOString();

      if (mode === 'demo') {
        updateDemoDataset((prev) => {
          const existingIdx = prev.potmVotes.findIndex(
            (v) => v.team_id === prev.team.id && v.month_key === monthKey && v.voter_profile_id === voterId,
          );
          const nextVote = {
            id: existingIdx >= 0 ? prev.potmVotes[existingIdx].id : makeId(),
            team_id: prev.team.id,
            month_key: monthKey,
            voter_profile_id: voterId,
            voter_name: voterName,
            nominee_player_id: nomineePlayerId,
            nominee_name_snapshot: nomineeName,
            created_at: now,
          };
          const list = [...prev.potmVotes];
          if (existingIdx >= 0) list[existingIdx] = nextVote;
          else list.push(nextVote);
          return { ...prev, potmVotes: list };
        });
        notify('success', `Voted ${nomineeName} for Player of the Month (${monthKey}).`);
        return;
      }

      if (!supabase || !currentProfile) throw new Error('Not authenticated.');
      const { data, error: err } = await supabase
        .from('potm_votes')
        .upsert(
          {
            team_id: currentProfile.team_id,
            month_key: monthKey,
            voter_profile_id: currentProfile.id,
            voter_name: voterName,
            nominee_player_id: nomineePlayerId,
            nominee_name_snapshot: nomineeName,
          },
          { onConflict: 'team_id,month_key,voter_profile_id' },
        )
        .select()
        .single();
      if (err || !data) throw new Error(err?.message || 'Failed to record POTM vote.');
      const saved = data as TurfDataset['potmVotes'][number];
      setDataset((prev) => ({
        ...prev,
        potmVotes: [
          ...prev.potmVotes.filter(
            (v) => !(v.month_key === monthKey && v.voter_profile_id === currentProfile.id),
          ),
          saved,
        ],
      }));
      notify('success', `Voted ${nomineeName} for Player of the Month.`);
    },
    [currentProfile, mode, notify, updateDemoDataset],
  );

  // ANNOUNCEMENTS & SETTINGS
  const addAnnouncement = useCallback<ClubContextValue['addAnnouncement']>(
    async (title, body, pinned) => {
      const author = currentProfile?.full_name || 'Team Admin';
      const now = new Date().toISOString();
      if (mode === 'demo') {
        const item: Announcement = {
          id: makeId(),
          team_id: dataset.team.id,
          title,
          body,
          pinned,
          author_name: author,
          created_at: now,
        };
        updateDemoDataset((prev) => ({
          ...prev,
          announcements: [item, ...prev.announcements],
        }));
        await logActivity('announcement', `Posted announcement: ${title}`);
        notify('success', 'Announcement posted.');
        return;
      }

      if (!supabase || !currentProfile) throw new Error('Not authenticated.');
      const { data, error: err } = await supabase
        .from('announcements')
        .insert({
          team_id: currentProfile.team_id,
          title,
          body,
          pinned,
          author_name: author,
        })
        .select()
        .single();
      if (err || !data) throw new Error(err?.message || 'Failed to post announcement.');
      setDataset((prev) => ({
        ...prev,
        announcements: upsertById(prev.announcements, data as Announcement, true),
      }));
      await logActivity('announcement', `Posted announcement: ${title}`);
      notify('success', 'Announcement posted.');
    },
    [currentProfile, dataset.team.id, logActivity, mode, notify, updateDemoDataset],
  );

  const deleteAnnouncement = useCallback(
    async (id: string) => {
      if (mode === 'demo') {
        updateDemoDataset((prev) => ({
          ...prev,
          announcements: prev.announcements.filter((a) => a.id !== id),
        }));
      } else if (supabase) {
        const { error: err } = await supabase.from('announcements').delete().eq('id', id);
        if (err) throw new Error(err.message);
        setDataset((prev) => ({
          ...prev,
          announcements: prev.announcements.filter((a) => a.id !== id),
        }));
      }
      notify('info', 'Announcement removed.');
    },
    [mode, notify, updateDemoDataset],
  );

  const updateTeamSettings = useCallback<ClubContextValue['updateTeamSettings']>(
    async (patch, logoBlob, logoDataUrl) => {
      const now = new Date().toISOString();
      if (mode === 'demo') {
        updateDemoDataset((prev) => ({
          ...prev,
          team: {
            ...prev.team,
            ...patch,
            logo_url:
              logoDataUrl !== undefined
                ? logoDataUrl
                : 'logo_url' in patch
                  ? (patch.logo_url ?? null)
                  : prev.team.logo_url,
            updated_at: now,
          },
        }));
        notify('success', 'Club settings saved.');
        return;
      }

      if (!supabase || !currentProfile) throw new Error('Not authenticated.');
      let logoUrl = patch.logo_url;
      if (logoBlob) {
        logoUrl = await uploadMediaToSupabase('team-logos', `${currentProfile.team_id}/logo.webp`, logoBlob);
      }
      const payload = { ...patch, ...(logoUrl !== undefined ? { logo_url: logoUrl } : {}) };
      const { data, error: err } = await supabase
        .from('teams')
        .update(payload)
        .eq('id', currentProfile.team_id)
        .select()
        .single();
      if (err || !data) throw new Error(err?.message || 'Failed to update team settings.');
      setDataset((prev) => ({ ...prev, team: data as Team }));
      notify('success', 'Club settings saved.');
    },
    [currentProfile, mode, notify, updateDemoDataset],
  );

  const updateMemberRole = useCallback<ClubContextValue['updateMemberRole']>(
    async (profileId, role, linkedPlayerId) => {
      const now = new Date().toISOString();
      if (mode === 'demo') {
        updateDemoDataset((prev) => ({
          ...prev,
          profiles: prev.profiles.map((p) =>
            p.id === profileId ? { ...p, role, linked_player_id: linkedPlayerId, updated_at: now } : p,
          ),
        }));
        notify('success', 'Member access updated.');
        return;
      }

      if (!supabase) throw new Error('Not authenticated.');
      const { data, error: err } = await supabase
        .from('profiles')
        .update({ role, linked_player_id: linkedPlayerId })
        .eq('id', profileId)
        .select()
        .single();
      if (err || !data) throw new Error(err?.message || 'Failed to update member role.');
      setDataset((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) => (p.id === profileId ? (data as Profile) : p)),
      }));
      notify('success', 'Member access updated.');
    },
    [mode, notify, updateDemoDataset],
  );

  const playerStats = useMemo(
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

  const overview = useMemo(
    () => computeTeamOverview(dataset.players, dataset.matches, playerStats),
    [dataset.matches, dataset.players, playerStats],
  );

  const chemistryPairs = useMemo(
    () =>
      computeChemistryPairs({
        players: dataset.players,
        matches: dataset.matches,
        matchPlayers: dataset.matchPlayers,
        matchEvents: dataset.matchEvents,
        minMatchesRequired: dataset.team.scoring_rules.min_matches_for_chemistry,
      }),
    [
      dataset.matchEvents,
      dataset.matchPlayers,
      dataset.matches,
      dataset.players,
      dataset.team.scoring_rules.min_matches_for_chemistry,
    ],
  );

  const isDemoSampleLoaded = useMemo(
    () => mode === 'demo' && dataset.players.some((p) => p.id === 'p-1'),
    [dataset.players, mode],
  );

  const value: ClubContextValue = {
    mode,
    connectionState,
    lastSyncedAt,
    loading,
    authLoading,
    isAuthenticated: mode === 'demo' || Boolean(sessionUserId),
    error,
    dataset,
    currentProfile,
    isAdmin: (currentProfile?.role ?? 'player') === 'admin',
    isDemoSampleLoaded,
    localMigrationInfo,
    playerStats,
    overview,
    chemistryPairs,
    toasts,
    dismissToast,
    notify,
    refreshData,
    signInWithEmail,
    signUpWithEmail,
    signOut,
    joinWorkspaceByCode,
    regenerateWorkspaceCode,
    migrateLocalStorageToCloud,
    clearLocalMigrationCache,
    switchDemoRole,
    loadDemoSample,
    resetDemoToEmpty,
    importDatasetBackup,
    addPlayer,
    updatePlayer,
    setPlayerStatus,
    removePlayerPreserveHistory,
    createMatch,
    updateMatch,
    saveMatchLineup,
    deleteMatch,
    addMatchEvent,
    updateMatchEvent,
    deleteMatchEvent,
    addPlayerToMatch,
    removeMatchPlayer,
    updateMatchPlayerRecord,
    completeMatch,
    setPlayerAvailability,
    castMotmVote,
    castPotmVote,
    addAnnouncement,
    deleteAnnouncement,
    updateTeamSettings,
    updateMemberRole,
  };

  return <ClubContext.Provider value={value}>{children}</ClubContext.Provider>;
};

export function useClub(): ClubContextValue {
  const ctx = useContext(ClubContext);
  if (!ctx) {
    throw new Error('useClub must be used inside ClubProvider');
  }
  return ctx;
}
