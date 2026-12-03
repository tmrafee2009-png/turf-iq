-- TURF IQ — Initial Database Schema
-- Migration 001: Core tables, constraints, indexes, and auth bootstrap trigger

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Teams (Club configuration & scoring rules)
CREATE TABLE IF NOT EXISTS public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'TURF IQ FC',
  slug TEXT UNIQUE NOT NULL DEFAULT 'turf-iq-fc',
  logo_url TEXT,
  primary_color TEXT NOT NULL DEFAULT '#10B981',
  accent_color TEXT NOT NULL DEFAULT '#38BDF8',
  description TEXT NOT NULL DEFAULT 'Casual turf football club powered by TURF IQ analytics.',
  scoring_rules JSONB NOT NULL DEFAULT '{
    "win_points": 3,
    "draw_points": 1,
    "loss_points": 0,
    "clean_sheet_min_minutes": 20,
    "allow_self_attendance": true,
    "allow_player_motm_vote": true,
    "min_matches_for_chemistry": 3,
    "min_appearances_for_rating_board": 1
  }'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Players (Dynamic squad roster — supports active, inactive, and former players)
CREATE TABLE IF NOT EXISTS public.players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  avatar_url TEXT,
  preferred_position TEXT NOT NULL DEFAULT 'MID' CHECK (preferred_position IN ('GK', 'DEF', 'MID', 'FWD')),
  secondary_positions TEXT[] NOT NULL DEFAULT '{}',
  jersey_number INTEGER CHECK (jersey_number IS NULL OR (jersey_number >= 0 AND jersey_number <= 99)),
  playing_foot TEXT NOT NULL DEFAULT 'Right' CHECK (playing_foot IN ('Right', 'Left', 'Both')),
  strengths TEXT NOT NULL DEFAULT '',
  weaknesses TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  manual_rating NUMERIC(3,1) CHECK (manual_rating IS NULL OR (manual_rating >= 1.0 AND manual_rating <= 10.0)),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'left')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Profiles (Auth user role & optional linked player profile)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('admin', 'player')),
  linked_player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Matches (Supports 5v5, 6v6, 7v7, custom, and uneven team sizes)
CREATE TABLE IF NOT EXISTS public.matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  match_date DATE NOT NULL,
  match_time TEXT NOT NULL DEFAULT '20:00',
  venue TEXT NOT NULL DEFAULT '',
  opponent_name TEXT,
  match_mode TEXT NOT NULL DEFAULT 'internal_split' CHECK (match_mode IN ('internal_split', 'vs_opponent')),
  format_label TEXT NOT NULL DEFAULT '6v6',
  team_a_name TEXT NOT NULL DEFAULT 'Team Alpha',
  team_b_name TEXT NOT NULL DEFAULT 'Team Bravo',
  team_a_size INTEGER NOT NULL DEFAULT 6 CHECK (team_a_size >= 1 AND team_a_size <= 22),
  team_b_size INTEGER NOT NULL DEFAULT 6 CHECK (team_b_size >= 1 AND team_b_size <= 22),
  team_a_formation TEXT NOT NULL DEFAULT '1-2-2-1',
  team_b_formation TEXT NOT NULL DEFAULT '1-2-2-1',
  team_a_score INTEGER NOT NULL DEFAULT 0 CHECK (team_a_score >= 0),
  team_b_score INTEGER NOT NULL DEFAULT 0 CHECK (team_b_score >= 0),
  duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes >= 5 AND duration_minutes <= 180),
  elapsed_seconds INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_seconds >= 0),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'live', 'paused', 'completed', 'cancelled')),
  notes TEXT NOT NULL DEFAULT '',
  ai_report TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Match Players (Lineups, pitch coordinates, attendance & post-match ratings)
-- Preserves snapshot fields so historical match records survive even if a player is deleted.
CREATE TABLE IF NOT EXISTS public.match_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  player_name_snapshot TEXT NOT NULL,
  jersey_snapshot INTEGER,
  preferred_position_snapshot TEXT NOT NULL DEFAULT 'MID',
  side TEXT NOT NULL DEFAULT 'A' CHECK (side IN ('A', 'B', 'unassigned')),
  role_slot TEXT NOT NULL DEFAULT 'MID',
  slot_index INTEGER NOT NULL DEFAULT 0,
  pitch_x NUMERIC(5,2) NOT NULL DEFAULT 50,
  pitch_y NUMERIC(5,2) NOT NULL DEFAULT 50,
  is_starter BOOLEAN NOT NULL DEFAULT TRUE,
  attendance_status TEXT NOT NULL DEFAULT 'present' CHECK (attendance_status IN ('present', 'late', 'absent')),
  match_rating NUMERIC(3,1) CHECK (match_rating IS NULL OR (match_rating >= 1.0 AND match_rating <= 10.0)),
  minutes_played INTEGER CHECK (minutes_played IS NULL OR (minutes_played >= 0 AND minutes_played <= 180)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Match Events (Goals, assists, cards, substitutions, saves, notes)
CREATE TABLE IF NOT EXISTS public.match_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  team_side TEXT NOT NULL CHECK (team_side IN ('A', 'B')),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'goal', 'own_goal', 'penalty_goal', 'yellow_card', 'red_card', 'substitution', 'save', 'injury', 'note'
  )),
  minute INTEGER NOT NULL DEFAULT 1 CHECK (minute >= 0 AND minute <= 180),
  player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  player_name_snapshot TEXT NOT NULL DEFAULT '',
  assist_player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  assist_player_name_snapshot TEXT,
  secondary_player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  secondary_player_name_snapshot TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Match Availability (Pre-match player check-in)
CREATE TABLE IF NOT EXISTS public.match_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('available', 'unavailable', 'maybe', 'pending')),
  note TEXT NOT NULL DEFAULT '',
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, player_id)
);

-- 8. Man of the Match Votes
CREATE TABLE IF NOT EXISTS public.motm_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  voter_profile_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  voter_name TEXT NOT NULL DEFAULT '',
  nominee_player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  nominee_name_snapshot TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, voter_profile_id)
);

-- 9. Player of the Month Votes
CREATE TABLE IF NOT EXISTS public.potm_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  month_key TEXT NOT NULL CHECK (month_key ~ '^\d{4}-\d{2}$'),
  voter_profile_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  voter_name TEXT NOT NULL DEFAULT '',
  nominee_player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  nominee_name_snapshot TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (team_id, month_key, voter_profile_id)
);

-- 10. Team Announcements
CREATE TABLE IF NOT EXISTS public.announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  body TEXT NOT NULL,
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  author_name TEXT NOT NULL DEFAULT 'Team Admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Audit / Activity Feed
CREATE TABLE IF NOT EXISTS public.activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  actor_name TEXT NOT NULL DEFAULT 'System',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_players_team_status ON public.players(team_id, status);
CREATE INDEX IF NOT EXISTS idx_matches_team_date ON public.matches(team_id, match_date DESC);
CREATE INDEX IF NOT EXISTS idx_match_players_match ON public.match_players(match_id);
CREATE INDEX IF NOT EXISTS idx_match_players_player ON public.match_players(player_id);
CREATE INDEX IF NOT EXISTS idx_match_events_match ON public.match_events(match_id, minute);
CREATE INDEX IF NOT EXISTS idx_match_availability_match ON public.match_availability(match_id);
CREATE INDEX IF NOT EXISTS idx_motm_votes_match ON public.motm_votes(match_id);
CREATE INDEX IF NOT EXISTS idx_potm_votes_team_month ON public.potm_votes(team_id, month_key);
CREATE INDEX IF NOT EXISTS idx_activities_team_created ON public.activities(team_id, created_at DESC);

-- Updated-at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_teams_updated_at ON public.teams;
CREATE TRIGGER trg_teams_updated_at BEFORE UPDATE ON public.teams
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_players_updated_at ON public.players;
CREATE TRIGGER trg_players_updated_at BEFORE UPDATE ON public.players
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_matches_updated_at ON public.matches;
CREATE TRIGGER trg_matches_updated_at BEFORE UPDATE ON public.matches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_match_availability_updated_at ON public.match_availability;
CREATE TRIGGER trg_match_availability_updated_at BEFORE UPDATE ON public.match_availability
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Bootstrap team and profile on first Supabase Auth sign-up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team_id UUID;
  v_profile_count INTEGER;
BEGIN
  SELECT id INTO v_team_id FROM public.teams ORDER BY created_at ASC LIMIT 1;

  IF v_team_id IS NULL THEN
    INSERT INTO public.teams (name, slug)
    VALUES ('TURF IQ FC', 'turf-iq-fc')
    RETURNING id INTO v_team_id;
  END IF;

  SELECT COUNT(*) INTO v_profile_count FROM public.profiles;

  INSERT INTO public.profiles (id, team_id, email, full_name, role)
  VALUES (
    NEW.id,
    v_team_id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'member'), '@', 1)),
    CASE WHEN v_profile_count = 0 THEN 'admin' ELSE 'player' END
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
