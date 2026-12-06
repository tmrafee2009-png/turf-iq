import { createEmptyDataset } from '../data/demoSample';
import { isSupabaseConfigured, supabase, supabaseConfigError } from '../lib/supabaseClient';
import type {
  ActivityItem,
  Announcement,
  Match,
  MatchAvailability,
  MatchEvent,
  MatchPlayer,
  MotmVote,
  Player,
  PotmVote,
  Profile,
  Team,
  TurfDataset,
} from '../types/domain';

export const DEMO_STORAGE_KEY = 'turf_iq_demo_dataset_v1';
export const MIGRATED_META_KEY = 'turf_iq_local_migrated_v1';

export interface LocalMigrationMetadata {
  migratedAt: string;
  targetTeamId: string;
  playersImported: number;
  matchesImported: number;
}

export interface LocalStorageInspection {
  hasData: boolean;
  hasUnmigratedData: boolean;
  dataset: TurfDataset | null;
  playerCount: number;
  matchCount: number;
  eventCount: number;
  migratedInfo: LocalMigrationMetadata | null;
}

export interface MigrationSummary {
  playersImported: number;
  playersSkipped: number;
  matchesImported: number;
  matchesSkipped: number;
  eventsImported: number;
  announcementsImported: number;
}

export function loadDemoDataset(): TurfDataset {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as TurfDataset;
    }
  } catch {
    // ignore corrupted localStorage and re-create
  }
  const empty = createEmptyDataset();
  saveDemoDataset(empty);
  return empty;
}

export function saveDemoDataset(dataset: TurfDataset): void {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(dataset));
  } catch {
    // ignore storage quota errors gracefully
  }
}

export function inspectLocalStorageData(): LocalStorageInspection {
  let dataset: TurfDataset | null = null;
  let migratedInfo: LocalMigrationMetadata | null = null;

  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TurfDataset>;
      if (parsed && Array.isArray(parsed.players) && Array.isArray(parsed.matches)) {
        dataset = parsed as TurfDataset;
      }
    }
    const metaRaw = localStorage.getItem(MIGRATED_META_KEY);
    if (metaRaw) {
      migratedInfo = JSON.parse(metaRaw) as LocalMigrationMetadata;
    }
  } catch {
    // ignore invalid storage payloads
  }

  const playerCount = dataset?.players?.length ?? 0;
  const matchCount = dataset?.matches?.length ?? 0;
  const eventCount = dataset?.matchEvents?.length ?? 0;
  const hasData = Boolean(
    dataset && (playerCount > 0 || matchCount > 0 || (dataset.announcements?.length ?? 0) > 0),
  );

  return {
    hasData,
    hasUnmigratedData: hasData && !migratedInfo,
    dataset,
    playerCount,
    matchCount,
    eventCount,
    migratedInfo,
  };
}

export function markLocalStorageMigrated(meta: LocalMigrationMetadata): void {
  try {
    localStorage.setItem(MIGRATED_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage quota errors
  }
}

export function clearLocalDemoCache(): void {
  try {
    localStorage.removeItem(DEMO_STORAGE_KEY);
    localStorage.removeItem(MIGRATED_META_KEY);
  } catch {
    // ignore
  }
}

export function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback RFC4122 v4-compatible UUID generator so PostgreSQL UUID columns always accept IDs
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isUuid(val: string | null | undefined): val is string {
  return Boolean(
    val && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val),
  );
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length !== 2) return null;
    const mimeMatch = parts[0].match(/data:([^;]+);base64/i);
    const mime = mimeMatch ? mimeMatch[1] : 'image/webp';
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export async function fetchSupabaseDataset(userId: string): Promise<{
  dataset: TurfDataset;
  currentProfile: Profile;
}> {
  if (supabaseConfigError) {
    throw new Error(supabaseConfigError);
  }
  if (!supabase || !isSupabaseConfigured) {
    throw new Error('Supabase is not configured.');
  }

  const { data: profileRow, error: profileErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (profileErr || !profileRow) {
    throw new Error(profileErr?.message || 'Unable to load user profile.');
  }

  const currentProfile = profileRow as Profile;
  const teamId = currentProfile.team_id;

  const [
    teamRes,
    playersRes,
    matchesRes,
    profilesRes,
    announcementsRes,
    activitiesRes,
    potmRes,
  ] = await Promise.all([
    supabase.from('teams').select('*').eq('id', teamId).single(),
    supabase.from('players').select('*').eq('team_id', teamId).order('name', { ascending: true }),
    supabase.from('matches').select('*').eq('team_id', teamId).order('match_date', { ascending: false }),
    supabase.from('profiles').select('*').eq('team_id', teamId),
    supabase.from('announcements').select('*').eq('team_id', teamId).order('created_at', { ascending: false }),
    supabase.from('activities').select('*').eq('team_id', teamId).order('created_at', { ascending: false }).limit(40),
    supabase.from('potm_votes').select('*').eq('team_id', teamId),
  ]);

  if (teamRes.error || !teamRes.data) {
    throw new Error(teamRes.error?.message || 'Unable to load team configuration.');
  }
  const firstErr =
    playersRes.error ||
    matchesRes.error ||
    profilesRes.error ||
    announcementsRes.error ||
    activitiesRes.error ||
    potmRes.error;
  if (firstErr) {
    throw new Error(firstErr.message);
  }

  const matches = (matchesRes.data ?? []) as Match[];
  const matchIds = matches.map((m) => m.id);

  let matchPlayers: MatchPlayer[] = [];
  let matchEvents: MatchEvent[] = [];
  let availability: MatchAvailability[] = [];
  let motmVotes: MotmVote[] = [];

  if (matchIds.length > 0) {
    const [mpRes, meRes, avRes, mvRes] = await Promise.all([
      supabase.from('match_players').select('*').in('match_id', matchIds),
      supabase.from('match_events').select('*').in('match_id', matchIds).order('minute', { ascending: true }),
      supabase.from('match_availability').select('*').in('match_id', matchIds),
      supabase.from('motm_votes').select('*').in('match_id', matchIds),
    ]);
    const childErr = mpRes.error || meRes.error || avRes.error || mvRes.error;
    if (childErr) {
      throw new Error(childErr.message);
    }
    matchPlayers = (mpRes.data ?? []) as MatchPlayer[];
    matchEvents = (meRes.data ?? []) as MatchEvent[];
    availability = (avRes.data ?? []) as MatchAvailability[];
    motmVotes = (mvRes.data ?? []) as MotmVote[];
  }

  return {
    currentProfile,
    dataset: {
      team: teamRes.data as Team,
      players: (playersRes.data ?? []) as Player[],
      matches,
      matchPlayers,
      matchEvents,
      availability,
      motmVotes,
      potmVotes: (potmRes.data ?? []) as PotmVote[],
      announcements: (announcementsRes.data ?? []) as Announcement[],
      activities: (activitiesRes.data ?? []) as ActivityItem[],
      profiles: (profilesRes.data ?? []) as Profile[],
    },
  };
}

export async function uploadMediaToSupabase(
  bucket: 'player-avatars' | 'team-logos',
  objectPath: string,
  blob: Blob,
): Promise<string> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error('Supabase storage is unavailable in Demo Mode.');
  }
  const { error } = await supabase.storage.from(bucket).upload(objectPath, blob, {
    upsert: true,
    contentType: blob.type || 'image/webp',
  });
  if (error) throw new Error(error.message);
  const { data } = supabase.storage.from(bucket).getPublicUrl(objectPath);
  return `${data.publicUrl}?t=${Date.now()}`;
}

export async function migrateDatasetToSupabase(params: {
  incoming: TurfDataset;
  targetTeamId: string;
  currentUserId: string;
  updateTeamBranding?: boolean;
}): Promise<MigrationSummary> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error('Supabase is not configured.');
  }

  const { incoming, targetTeamId, currentUserId, updateTeamBranding = false } = params;

  const [existingPlayersRes, existingMatchesRes, existingAnnRes] = await Promise.all([
    supabase.from('players').select('id, name, jersey_number').eq('team_id', targetTeamId),
    supabase.from('matches').select('id, title, match_date').eq('team_id', targetTeamId),
    supabase.from('announcements').select('id, title, created_at').eq('team_id', targetTeamId),
  ]);

  if (existingPlayersRes.error) throw new Error(existingPlayersRes.error.message);
  if (existingMatchesRes.error) throw new Error(existingMatchesRes.error.message);
  if (existingAnnRes.error) throw new Error(existingAnnRes.error.message);

  const playerKey = (name: string, jersey: number | null) =>
    `${name.trim().toLowerCase()}::${jersey ?? 'none'}`;

  const existingPlayerMap = new Map<string, string>();
  for (const ep of existingPlayersRes.data ?? []) {
    existingPlayerMap.set(playerKey(ep.name as string, ep.jersey_number as number | null), ep.id as string);
  }

  const existingMatchMap = new Map<string, string>();
  for (const em of existingMatchesRes.data ?? []) {
    existingMatchMap.set(`${em.match_date as string}::${(em.title as string).trim().toLowerCase()}`, em.id as string);
  }

  const existingAnnSet = new Set(
    (existingAnnRes.data ?? []).map((a) => `${(a.title as string).trim().toLowerCase()}::${a.created_at as string}`),
  );

  // 1. Migrate Players (preserving ID mappings)
  const playerIdMap = new Map<string, string>();
  const playersToInsert: Array<Record<string, unknown>> = [];
  let playersSkipped = 0;

  for (const p of incoming.players ?? []) {
    const key = playerKey(p.name, p.jersey_number ?? null);
    const existingId = existingPlayerMap.get(key);
    if (existingId) {
      playerIdMap.set(p.id, existingId);
      playersSkipped += 1;
      continue;
    }

    const newId = isUuid(p.id) ? p.id : makeId();
    playerIdMap.set(p.id, newId);

    let avatarUrl = p.avatar_url ?? null;
    if (avatarUrl && avatarUrl.startsWith('data:image/')) {
      const blob = dataUrlToBlob(avatarUrl);
      if (blob) {
        try {
          avatarUrl = await uploadMediaToSupabase('player-avatars', `${targetTeamId}/${newId}.webp`, blob);
        } catch {
          avatarUrl = null;
        }
      } else {
        avatarUrl = null;
      }
    }

    playersToInsert.push({
      id: newId,
      team_id: targetTeamId,
      name: p.name,
      avatar_url: avatarUrl,
      preferred_position: p.preferred_position,
      secondary_positions: p.secondary_positions ?? [],
      jersey_number: p.jersey_number ?? null,
      playing_foot: p.playing_foot ?? 'Right',
      strengths: p.strengths ?? '',
      weaknesses: p.weaknesses ?? '',
      notes: p.notes ?? '',
      manual_rating: p.manual_rating ?? null,
      status: p.status ?? 'active',
      joined_at: p.joined_at ?? new Date().toISOString(),
      left_at: p.left_at ?? null,
    });
  }

  if (playersToInsert.length > 0) {
    const { error } = await supabase.from('players').insert(playersToInsert);
    if (error) throw new Error(`Failed migrating players: ${error.message}`);
  }

  // 2. Migrate Matches
  const matchIdMap = new Map<string, string>();
  const newlyInsertedMatchIds = new Set<string>();
  const matchesToInsert: Array<Record<string, unknown>> = [];
  let matchesSkipped = 0;

  for (const m of incoming.matches ?? []) {
    const mKey = `${m.match_date}::${m.title.trim().toLowerCase()}`;
    const existingId = existingMatchMap.get(mKey);
    if (existingId) {
      matchIdMap.set(m.id, existingId);
      matchesSkipped += 1;
      continue;
    }

    const newId = isUuid(m.id) ? m.id : makeId();
    matchIdMap.set(m.id, newId);
    newlyInsertedMatchIds.add(m.id);

    matchesToInsert.push({
      id: newId,
      team_id: targetTeamId,
      title: m.title,
      match_date: m.match_date,
      match_time: m.match_time ?? '20:00',
      venue: m.venue ?? '',
      opponent_name: m.opponent_name ?? null,
      match_mode: m.match_mode ?? 'internal_split',
      format_label: m.format_label ?? '6v6',
      team_a_name: m.team_a_name ?? 'Team A',
      team_b_name: m.team_b_name ?? 'Team B',
      team_a_size: m.team_a_size ?? 6,
      team_b_size: m.team_b_size ?? 6,
      team_a_formation: m.team_a_formation ?? '2-2-1',
      team_b_formation: m.team_b_formation ?? '2-2-1',
      team_a_score: m.team_a_score ?? 0,
      team_b_score: m.team_b_score ?? 0,
      duration_minutes: m.duration_minutes ?? 60,
      elapsed_seconds: m.elapsed_seconds ?? 0,
      status: m.status ?? 'scheduled',
      notes: m.notes ?? '',
      ai_report: m.ai_report ?? null,
      created_by: currentUserId,
    });
  }

  if (matchesToInsert.length > 0) {
    const { error } = await supabase.from('matches').insert(matchesToInsert);
    if (error) throw new Error(`Failed migrating matches: ${error.message}`);
  }

  // 3. Migrate Match Players & Match Events for newly migrated matches
  const matchPlayersToInsert = (incoming.matchPlayers ?? [])
    .filter((mp) => newlyInsertedMatchIds.has(mp.match_id))
    .map((mp) => ({
      id: makeId(),
      match_id: matchIdMap.get(mp.match_id)!,
      player_id: mp.player_id ? (playerIdMap.get(mp.player_id) ?? null) : null,
      player_name_snapshot: mp.player_name_snapshot,
      jersey_snapshot: mp.jersey_snapshot ?? null,
      preferred_position_snapshot: mp.preferred_position_snapshot ?? 'MID',
      side: mp.side ?? 'A',
      role_slot: mp.role_slot ?? 'MID',
      slot_index: mp.slot_index ?? 0,
      pitch_x: mp.pitch_x ?? 50,
      pitch_y: mp.pitch_y ?? 50,
      is_starter: mp.is_starter ?? true,
      attendance_status: mp.attendance_status ?? 'present',
      match_rating: mp.match_rating ?? null,
      minutes_played: mp.minutes_played ?? null,
    }));

  if (matchPlayersToInsert.length > 0) {
    const { error } = await supabase.from('match_players').insert(matchPlayersToInsert);
    if (error) throw new Error(`Failed migrating match lineups: ${error.message}`);
  }

  const matchEventsToInsert = (incoming.matchEvents ?? [])
    .filter((me) => newlyInsertedMatchIds.has(me.match_id))
    .map((me) => ({
      id: makeId(),
      match_id: matchIdMap.get(me.match_id)!,
      team_side: me.team_side,
      event_type: me.event_type,
      minute: me.minute,
      player_id: me.player_id ? (playerIdMap.get(me.player_id) ?? null) : null,
      player_name_snapshot: me.player_name_snapshot ?? '',
      assist_player_id: me.assist_player_id ? (playerIdMap.get(me.assist_player_id) ?? null) : null,
      assist_player_name_snapshot: me.assist_player_name_snapshot ?? null,
      secondary_player_id: me.secondary_player_id ? (playerIdMap.get(me.secondary_player_id) ?? null) : null,
      secondary_player_name_snapshot: me.secondary_player_name_snapshot ?? null,
      notes: me.notes ?? '',
    }));

  if (matchEventsToInsert.length > 0) {
    const { error } = await supabase.from('match_events').insert(matchEventsToInsert);
    if (error) throw new Error(`Failed migrating match events: ${error.message}`);
  }

  // 4. Migrate Availability for newly migrated matches & mapped players
  const availToUpsert = (incoming.availability ?? [])
    .filter((av) => newlyInsertedMatchIds.has(av.match_id) && playerIdMap.has(av.player_id))
    .map((av) => ({
      match_id: matchIdMap.get(av.match_id)!,
      player_id: playerIdMap.get(av.player_id)!,
      status: av.status,
      note: av.note ?? '',
      updated_by: currentUserId,
    }));

  if (availToUpsert.length > 0) {
    const { error } = await supabase
      .from('match_availability')
      .upsert(availToUpsert, { onConflict: 'match_id,player_id' });
    if (error) throw new Error(`Failed migrating availability: ${error.message}`);
  }

  // 5. Migrate Announcements
  const annToInsert = (incoming.announcements ?? [])
    .filter((a) => !existingAnnSet.has(`${a.title.trim().toLowerCase()}::${a.created_at}`))
    .map((a) => ({
      id: makeId(),
      team_id: targetTeamId,
      title: a.title,
      body: a.body,
      pinned: Boolean(a.pinned),
      author_name: a.author_name || 'Team Admin',
    }));

  if (annToInsert.length > 0) {
    const { error } = await supabase.from('announcements').insert(annToInsert);
    if (error) throw new Error(`Failed migrating announcements: ${error.message}`);
  }

  // 6. Optional Team Branding & Scoring Rules migration
  if (updateTeamBranding && incoming.team) {
    let logoUrl = incoming.team.logo_url ?? null;
    if (logoUrl && logoUrl.startsWith('data:image/')) {
      const blob = dataUrlToBlob(logoUrl);
      if (blob) {
        try {
          logoUrl = await uploadMediaToSupabase('team-logos', `${targetTeamId}/logo.webp`, blob);
        } catch {
          logoUrl = null;
        }
      } else {
        logoUrl = null;
      }
    }

    const { error } = await supabase
      .from('teams')
      .update({
        name: incoming.team.name,
        description: incoming.team.description,
        primary_color: incoming.team.primary_color,
        accent_color: incoming.team.accent_color,
        scoring_rules: incoming.team.scoring_rules,
        ...(logoUrl ? { logo_url: logoUrl } : {}),
      })
      .eq('id', targetTeamId);
    if (error) throw new Error(`Failed migrating team settings: ${error.message}`);
  }

  // Log migration activity
  await supabase.from('activities').insert({
    team_id: targetTeamId,
    action_type: 'data_migrated',
    summary: `Migrated ${playersToInsert.length} player(s) and ${matchesToInsert.length} match(es) to cloud workspace`,
    actor_name: 'Club Admin',
    metadata: {
      playersImported: playersToInsert.length,
      matchesImported: matchesToInsert.length,
      eventsImported: matchEventsToInsert.length,
    },
  });

  return {
    playersImported: playersToInsert.length,
    playersSkipped,
    matchesImported: matchesToInsert.length,
    matchesSkipped,
    eventsImported: matchEventsToInsert.length,
    announcementsImported: annToInsert.length,
  };
}
