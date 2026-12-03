-- TURF IQ — Row Level Security Policies
-- Migration 002: Secure multi-role access control (Admin & Player)

ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motm_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.potm_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;

-- Security definer helpers
CREATE OR REPLACE FUNCTION public.current_user_team_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT team_id FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_team_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_linked_player_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT linked_player_id FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

-- TEAMS
CREATE POLICY "Team members can view their team"
  ON public.teams FOR SELECT
  TO authenticated
  USING (id = public.current_user_team_id());

CREATE POLICY "Team admins can update team settings"
  ON public.teams FOR UPDATE
  TO authenticated
  USING (id = public.current_user_team_id() AND public.is_team_admin())
  WITH CHECK (id = public.current_user_team_id() AND public.is_team_admin());

-- PROFILES
CREATE POLICY "Team members can view team profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (team_id = public.current_user_team_id());

CREATE POLICY "Users can update own non-role profile fields"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid() OR (team_id = public.current_user_team_id() AND public.is_team_admin()))
  WITH CHECK (
    (
      id = auth.uid()
      AND team_id = public.current_user_team_id()
      AND role = (SELECT role FROM public.profiles WHERE id = auth.uid())
    )
    OR (team_id = public.current_user_team_id() AND public.is_team_admin())
  );

-- PLAYERS
CREATE POLICY "Team members can view squad players"
  ON public.players FOR SELECT
  TO authenticated
  USING (team_id = public.current_user_team_id());

CREATE POLICY "Team admins can insert players"
  ON public.players FOR INSERT
  TO authenticated
  WITH CHECK (team_id = public.current_user_team_id() AND public.is_team_admin());

CREATE POLICY "Team admins can update players"
  ON public.players FOR UPDATE
  TO authenticated
  USING (team_id = public.current_user_team_id() AND public.is_team_admin())
  WITH CHECK (team_id = public.current_user_team_id() AND public.is_team_admin());

CREATE POLICY "Team admins can delete players"
  ON public.players FOR DELETE
  TO authenticated
  USING (team_id = public.current_user_team_id() AND public.is_team_admin());

-- MATCHES
CREATE POLICY "Team members can view matches"
  ON public.matches FOR SELECT
  TO authenticated
  USING (team_id = public.current_user_team_id());

CREATE POLICY "Team admins can manage matches"
  ON public.matches FOR ALL
  TO authenticated
  USING (team_id = public.current_user_team_id() AND public.is_team_admin())
  WITH CHECK (team_id = public.current_user_team_id() AND public.is_team_admin());

-- MATCH PLAYERS
CREATE POLICY "Team members can view match lineups"
  ON public.match_players FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    )
  );

CREATE POLICY "Team admins can manage match lineups"
  ON public.match_players FOR ALL
  TO authenticated
  USING (
    public.is_team_admin() AND EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    )
  )
  WITH CHECK (
    public.is_team_admin() AND EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    )
  );

-- MATCH EVENTS
CREATE POLICY "Team members can view match events"
  ON public.match_events FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    )
  );

CREATE POLICY "Team admins can manage match events"
  ON public.match_events FOR ALL
  TO authenticated
  USING (
    public.is_team_admin() AND EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    )
  )
  WITH CHECK (
    public.is_team_admin() AND EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    )
  );

-- MATCH AVAILABILITY
CREATE POLICY "Team members can view availability"
  ON public.match_availability FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    )
  );

CREATE POLICY "Admins or linked players can submit availability"
  ON public.match_availability FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    ) AND (
      public.is_team_admin()
      OR player_id = public.current_linked_player_id()
    )
  );

CREATE POLICY "Admins or linked players can update availability"
  ON public.match_availability FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    ) AND (
      public.is_team_admin()
      OR player_id = public.current_linked_player_id()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    ) AND (
      public.is_team_admin()
      OR player_id = public.current_linked_player_id()
    )
  );

CREATE POLICY "Team admins can delete availability"
  ON public.match_availability FOR DELETE
  TO authenticated
  USING (
    public.is_team_admin() AND EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    )
  );

-- MOTM VOTES
CREATE POLICY "Team members can view MOTM votes"
  ON public.motm_votes FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    )
  );

CREATE POLICY "Team members can cast their own MOTM vote"
  ON public.motm_votes FOR INSERT
  TO authenticated
  WITH CHECK (
    voter_profile_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id AND m.team_id = public.current_user_team_id()
    )
  );

CREATE POLICY "Voters can update their own MOTM vote"
  ON public.motm_votes FOR UPDATE
  TO authenticated
  USING (voter_profile_id = auth.uid())
  WITH CHECK (voter_profile_id = auth.uid());

-- POTM VOTES
CREATE POLICY "Team members can view POTM votes"
  ON public.potm_votes FOR SELECT
  TO authenticated
  USING (team_id = public.current_user_team_id());

CREATE POLICY "Team members can cast their own POTM vote"
  ON public.potm_votes FOR INSERT
  TO authenticated
  WITH CHECK (
    voter_profile_id = auth.uid()
    AND team_id = public.current_user_team_id()
  );

CREATE POLICY "Voters can update their own POTM vote"
  ON public.potm_votes FOR UPDATE
  TO authenticated
  USING (voter_profile_id = auth.uid())
  WITH CHECK (voter_profile_id = auth.uid());

-- ANNOUNCEMENTS
CREATE POLICY "Team members can view announcements"
  ON public.announcements FOR SELECT
  TO authenticated
  USING (team_id = public.current_user_team_id());

CREATE POLICY "Team admins can manage announcements"
  ON public.announcements FOR ALL
  TO authenticated
  USING (team_id = public.current_user_team_id() AND public.is_team_admin())
  WITH CHECK (team_id = public.current_user_team_id() AND public.is_team_admin());

-- ACTIVITIES
CREATE POLICY "Team members can view activity feed"
  ON public.activities FOR SELECT
  TO authenticated
  USING (team_id = public.current_user_team_id());

CREATE POLICY "Team members can log activities"
  ON public.activities FOR INSERT
  TO authenticated
  WITH CHECK (team_id = public.current_user_team_id());
