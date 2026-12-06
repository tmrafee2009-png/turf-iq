-- TURF IQ — Realtime Sync, Shared Workspace Join Codes, Atomic Lineups & Hardened RLS
-- Migration 004

-- 1. Workspace Invite Code on Teams
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS workspace_code TEXT;

UPDATE public.teams
SET workspace_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
WHERE workspace_code IS NULL OR trim(workspace_code) = '';

ALTER TABLE public.teams
  ALTER COLUMN workspace_code SET DEFAULT upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  ALTER COLUMN workspace_code SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'teams_workspace_code_key'
  ) THEN
    ALTER TABLE public.teams ADD CONSTRAINT teams_workspace_code_key UNIQUE (workspace_code);
  END IF;
END $$;

-- 2. Allow auth sign-up to join a specific workspace if workspace_code is supplied in metadata,
--    otherwise attach to the primary workspace (preserving seamless single-club onboarding).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team_id UUID;
  v_requested_code TEXT;
  v_profile_count INTEGER;
BEGIN
  v_requested_code := upper(trim(COALESCE(NEW.raw_user_meta_data->>'workspace_code', '')));

  IF v_requested_code <> '' THEN
    SELECT id INTO v_team_id
    FROM public.teams
    WHERE upper(workspace_code) = v_requested_code
    LIMIT 1;
  END IF;

  IF v_team_id IS NULL THEN
    SELECT id INTO v_team_id FROM public.teams ORDER BY created_at ASC LIMIT 1;
  END IF;

  IF v_team_id IS NULL THEN
    INSERT INTO public.teams (name, slug)
    VALUES ('TURF IQ FC', 'turf-iq-fc')
    RETURNING id INTO v_team_id;
  END IF;

  SELECT COUNT(*) INTO v_profile_count FROM public.profiles WHERE team_id = v_team_id;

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

-- 3. Authenticated members can switch/join a shared workspace via its workspace_code.
--    Always assigns 'player' role unless they are the very first member of that workspace.
CREATE OR REPLACE FUNCTION public.join_workspace_by_code(p_code TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_target_team_id UUID;
  v_member_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id INTO v_target_team_id
  FROM public.teams
  WHERE upper(workspace_code) = upper(trim(p_code))
  LIMIT 1;

  IF v_target_team_id IS NULL THEN
    RAISE EXCEPTION 'Invalid workspace invite code';
  END IF;

  SELECT COUNT(*) INTO v_member_count
  FROM public.profiles
  WHERE team_id = v_target_team_id AND id <> v_uid;

  UPDATE public.profiles
  SET
    team_id = v_target_team_id,
    linked_player_id = NULL,
    role = CASE WHEN v_member_count = 0 THEN 'admin' ELSE 'player' END
  WHERE id = v_uid;

  RETURN v_target_team_id;
END;
$$;

-- 4. Admin-only helper to rotate workspace invite code
CREATE OR REPLACE FUNCTION public.regenerate_workspace_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team_id UUID := public.current_user_team_id();
  v_new_code TEXT;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_team_admin() THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  v_new_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  UPDATE public.teams
  SET workspace_code = v_new_code
  WHERE id = v_team_id;

  RETURN v_new_code;
END;
$$;

-- 5. Atomic lineup replacement RPC (prevents partial wipe if insert fails)
CREATE OR REPLACE FUNCTION public.replace_match_lineup(p_match_id UUID, p_lineup JSONB)
RETURNS SETOF public.match_players
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team_id UUID := public.current_user_team_id();
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_team_admin() THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.matches m WHERE m.id = p_match_id AND m.team_id = v_team_id
  ) THEN
    RAISE EXCEPTION 'Match not found in your workspace';
  END IF;

  DELETE FROM public.match_players WHERE match_id = p_match_id;

  IF jsonb_typeof(p_lineup) = 'array' AND jsonb_array_length(p_lineup) > 0 THEN
    RETURN QUERY
    INSERT INTO public.match_players (
      match_id,
      player_id,
      player_name_snapshot,
      jersey_snapshot,
      preferred_position_snapshot,
      side,
      role_slot,
      slot_index,
      pitch_x,
      pitch_y,
      is_starter,
      attendance_status,
      match_rating,
      minutes_played
    )
    SELECT
      p_match_id,
      NULLIF(elem->>'player_id', '')::UUID,
      COALESCE(elem->>'player_name_snapshot', ''),
      CASE WHEN elem->>'jersey_snapshot' IS NULL OR elem->>'jersey_snapshot' = '' THEN NULL ELSE (elem->>'jersey_snapshot')::INTEGER END,
      COALESCE(elem->>'preferred_position_snapshot', 'MID'),
      COALESCE(elem->>'side', 'A'),
      COALESCE(elem->>'role_slot', 'MID'),
      COALESCE((elem->>'slot_index')::INTEGER, 0),
      COALESCE((elem->>'pitch_x')::NUMERIC, 50),
      COALESCE((elem->>'pitch_y')::NUMERIC, 50),
      COALESCE((elem->>'is_starter')::BOOLEAN, TRUE),
      COALESCE(elem->>'attendance_status', 'present'),
      CASE WHEN elem->>'match_rating' IS NULL OR elem->>'match_rating' = '' THEN NULL ELSE (elem->>'match_rating')::NUMERIC END,
      CASE WHEN elem->>'minutes_played' IS NULL OR elem->>'minutes_played' = '' THEN NULL ELSE (elem->>'minutes_played')::INTEGER END
    FROM jsonb_array_elements(p_lineup) AS elem
    RETURNING *;
  END IF;
END;
$$;

-- 6. Enforce team scoring_rules flags on RLS for self-attendance and player MOTM voting
DROP POLICY IF EXISTS "Admins or linked players can submit availability" ON public.match_availability;
CREATE POLICY "Admins or linked players can submit availability"
  ON public.match_availability FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    ) AND (
      public.is_team_admin()
      OR (
        player_id = public.current_linked_player_id()
        AND COALESCE((SELECT (t.scoring_rules->>'allow_self_attendance')::boolean FROM public.teams t WHERE t.id = public.current_user_team_id()), TRUE)
      )
    )
  );

DROP POLICY IF EXISTS "Admins or linked players can update availability" ON public.match_availability;
CREATE POLICY "Admins or linked players can update availability"
  ON public.match_availability FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    ) AND (
      public.is_team_admin()
      OR (
        player_id = public.current_linked_player_id()
        AND COALESCE((SELECT (t.scoring_rules->>'allow_self_attendance')::boolean FROM public.teams t WHERE t.id = public.current_user_team_id()), TRUE)
      )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    ) AND (
      public.is_team_admin()
      OR (
        player_id = public.current_linked_player_id()
        AND COALESCE((SELECT (t.scoring_rules->>'allow_self_attendance')::boolean FROM public.teams t WHERE t.id = public.current_user_team_id()), TRUE)
      )
    )
  );

DROP POLICY IF EXISTS "Team members can cast their own MOTM vote" ON public.motm_votes;
CREATE POLICY "Team members can cast their own MOTM vote"
  ON public.motm_votes FOR INSERT
  TO authenticated
  WITH CHECK (
    voter_profile_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    )
    AND (
      public.is_team_admin()
      OR COALESCE((SELECT (t.scoring_rules->>'allow_player_motm_vote')::boolean FROM public.teams t WHERE t.id = public.current_user_team_id()), TRUE)
    )
  );

DROP POLICY IF EXISTS "Voters can update their own MOTM vote" ON public.motm_votes;
CREATE POLICY "Voters can update their own MOTM vote"
  ON public.motm_votes FOR UPDATE
  TO authenticated
  USING (voter_profile_id = auth.uid())
  WITH CHECK (
    voter_profile_id = auth.uid()
    AND (
      public.is_team_admin()
      OR COALESCE((SELECT (t.scoring_rules->>'allow_player_motm_vote')::boolean FROM public.teams t WHERE t.id = public.current_user_team_id()), TRUE)
    )
  );

-- 7. Scope storage uploads/updates to the admin's own team folder
DROP POLICY IF EXISTS "Authenticated users can upload Turf IQ media" ON storage.objects;
CREATE POLICY "Team admins can upload Turf IQ media"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('player-avatars', 'team-logos')
    AND public.is_team_admin()
    AND (storage.foldername(name))[1] = public.current_user_team_id()::text
  );

DROP POLICY IF EXISTS "Authenticated users can update Turf IQ media" ON storage.objects;
CREATE POLICY "Team admins can update Turf IQ media"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN ('player-avatars', 'team-logos')
    AND public.is_team_admin()
    AND (storage.foldername(name))[1] = public.current_user_team_id()::text
  );

DROP POLICY IF EXISTS "Admins can delete Turf IQ media" ON storage.objects;
CREATE POLICY "Team admins can delete Turf IQ media"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('player-avatars', 'team-logos')
    AND public.is_team_admin()
    AND (storage.foldername(name))[1] = public.current_user_team_id()::text
  );

-- 8. Enable Supabase Realtime (postgres_changes) across all workspace tables
ALTER TABLE public.teams REPLICA IDENTITY FULL;
ALTER TABLE public.profiles REPLICA IDENTITY FULL;
ALTER TABLE public.players REPLICA IDENTITY FULL;
ALTER TABLE public.matches REPLICA IDENTITY FULL;
ALTER TABLE public.match_players REPLICA IDENTITY FULL;
ALTER TABLE public.match_events REPLICA IDENTITY FULL;
ALTER TABLE public.match_availability REPLICA IDENTITY FULL;
ALTER TABLE public.motm_votes REPLICA IDENTITY FULL;
ALTER TABLE public.potm_votes REPLICA IDENTITY FULL;
ALTER TABLE public.announcements REPLICA IDENTITY FULL;
ALTER TABLE public.activities REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'teams',
    'profiles',
    'players',
    'matches',
    'match_players',
    'match_events',
    'match_availability',
    'motm_votes',
    'potm_votes',
    'announcements',
    'activities'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN undefined_object THEN NULL;
    END;
  END LOOP;
END $$;
