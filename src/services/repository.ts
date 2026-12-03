import { createEmptyDataset } from '../data/demoSample';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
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

const DEMO_STORAGE_KEY = 'turf_iq_demo_dataset_v1';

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

export function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function fetchSupabaseDataset(userId: string): Promise<{
  dataset: TurfDataset;
  currentProfile: Profile;
}> {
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
