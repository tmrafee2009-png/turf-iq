export type Position = 'GK' | 'DEF' | 'MID' | 'FWD';

export type PlayingFoot = 'Right' | 'Left' | 'Both';

export type PlayerStatus = 'active' | 'inactive' | 'left';

export type UserRole = 'admin' | 'player';

export type MatchMode = 'internal_split' | 'vs_opponent';

export type MatchStatus = 'scheduled' | 'live' | 'paused' | 'completed' | 'cancelled';

export type MatchSide = 'A' | 'B' | 'unassigned';

export type AttendanceStatus = 'present' | 'late' | 'absent';

export type AvailabilityStatus = 'available' | 'unavailable' | 'maybe' | 'pending';

export type MatchEventType =
  | 'goal'
  | 'own_goal'
  | 'penalty_goal'
  | 'yellow_card'
  | 'red_card'
  | 'substitution'
  | 'save'
  | 'injury'
  | 'note';

export interface ScoringRules {
  win_points: number;
  draw_points: number;
  loss_points: number;
  clean_sheet_min_minutes: number;
  allow_self_attendance: boolean;
  allow_player_motm_vote: boolean;
  min_matches_for_chemistry: number;
  min_appearances_for_rating_board: number;
}

export interface Team {
  id: string;
  name: string;
  slug: string;
  workspace_code?: string | null;
  logo_url: string | null;
  primary_color: string;
  accent_color: string;
  description: string;
  scoring_rules: ScoringRules;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  team_id: string;
  email: string;
  full_name: string;
  role: UserRole;
  linked_player_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Player {
  id: string;
  team_id: string;
  name: string;
  avatar_url: string | null;
  preferred_position: Position;
  secondary_positions: Position[];
  jersey_number: number | null;
  playing_foot: PlayingFoot;
  strengths: string;
  weaknesses: string;
  notes: string;
  manual_rating: number | null;
  status: PlayerStatus;
  joined_at: string;
  left_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Match {
  id: string;
  team_id: string;
  title: string;
  match_date: string; // YYYY-MM-DD
  match_time: string; // HH:mm
  venue: string;
  opponent_name: string | null;
  match_mode: MatchMode;
  format_label: string; // '5v5' | '6v6' | '7v7' | 'custom' | '6v5' etc.
  team_a_name: string;
  team_b_name: string;
  team_a_size: number;
  team_b_size: number;
  team_a_formation: string;
  team_b_formation: string;
  team_a_score: number;
  team_b_score: number;
  duration_minutes: number;
  elapsed_seconds: number;
  status: MatchStatus;
  notes: string;
  ai_report: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MatchPlayer {
  id: string;
  match_id: string;
  player_id: string | null;
  player_name_snapshot: string;
  jersey_snapshot: number | null;
  preferred_position_snapshot: Position;
  side: MatchSide;
  role_slot: Position | 'SUB';
  slot_index: number;
  pitch_x: number;
  pitch_y: number;
  is_starter: boolean;
  attendance_status: AttendanceStatus;
  match_rating: number | null;
  minutes_played: number | null;
  created_at: string;
}

export interface MatchEvent {
  id: string;
  match_id: string;
  team_side: 'A' | 'B';
  event_type: MatchEventType;
  minute: number;
  player_id: string | null;
  player_name_snapshot: string;
  assist_player_id: string | null;
  assist_player_name_snapshot: string | null;
  secondary_player_id: string | null;
  secondary_player_name_snapshot: string | null;
  notes: string;
  created_at: string;
}

export interface MatchAvailability {
  id: string;
  match_id: string;
  player_id: string;
  status: AvailabilityStatus;
  note: string;
  updated_by: string | null;
  updated_at: string;
}

export interface MotmVote {
  id: string;
  match_id: string;
  voter_profile_id: string;
  voter_name: string;
  nominee_player_id: string | null;
  nominee_name_snapshot: string;
  created_at: string;
}

export interface PotmVote {
  id: string;
  team_id: string;
  month_key: string; // YYYY-MM
  voter_profile_id: string;
  voter_name: string;
  nominee_player_id: string | null;
  nominee_name_snapshot: string;
  created_at: string;
}

export interface Announcement {
  id: string;
  team_id: string;
  title: string;
  body: string;
  pinned: boolean;
  author_name: string;
  created_at: string;
}

export interface ActivityItem {
  id: string;
  team_id: string;
  action_type: string;
  summary: string;
  actor_name: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface TurfDataset {
  team: Team;
  players: Player[];
  matches: Match[];
  matchPlayers: MatchPlayer[];
  matchEvents: MatchEvent[];
  availability: MatchAvailability[];
  motmVotes: MotmVote[];
  potmVotes: PotmVote[];
  announcements: Announcement[];
  activities: ActivityItem[];
  profiles: Profile[];
}

export interface PositionStatsBreakdown {
  position: Position;
  appearances: number;
  goals: number;
  assists: number;
  wins: number;
  averageRating: number | null;
}

export interface MatchAppearanceLog {
  matchId: string;
  matchDate: string;
  title: string;
  formatLabel: string;
  side: MatchSide;
  roleSlot: Position | 'SUB';
  result: 'W' | 'D' | 'L';
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  rating: number | null;
  teamScore: number;
  opponentScore: number;
}

export interface ComputedPlayerStats {
  playerId: string;
  name: string;
  status: PlayerStatus;
  preferredPosition: Position;
  jerseyNumber: number | null;
  avatarUrl: string | null;
  appearances: number;
  starts: number;
  goals: number;
  assists: number;
  goalContributions: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number | null;
  cleanSheets: number;
  yellowCards: number;
  redCards: number;
  saves: number;
  motmAwards: number;
  averageRating: number | null;
  ratedAppearances: number;
  pointsPerGame: number | null;
  recentForm: ('W' | 'D' | 'L')[];
  positionBreakdown: PositionStatsBreakdown[];
  history: MatchAppearanceLog[];
}

export interface ChemistryPair {
  playerAId: string;
  playerAName: string;
  playerAPosition: Position;
  playerBId: string;
  playerBName: string;
  playerBPosition: Position;
  matchesTogether: number;
  winsTogether: number;
  drawsTogether: number;
  lossesTogether: number;
  winRateTogether: number | null;
  goalsForPerMatch: number | null;
  goalsAgainstPerMatch: number | null;
  goalDiffPerMatch: number | null;
  directGoalCombos: number; // A assisted B or B assisted A
  playerAWinRateApart: number | null;
  playerBWinRateApart: number | null;
  sufficientData: boolean;
  minRequiredMatches: number;
}

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  tier: 'bronze' | 'silver' | 'gold' | 'emerald';
  unlocked: boolean;
  progressText: string;
}
