-- TURF IQ — Storage Buckets & Policies
-- Migration 003: Player Avatars and Team Logos

INSERT INTO storage.buckets (id, name, public)
VALUES
  ('player-avatars', 'player-avatars', TRUE),
  ('team-logos', 'team-logos', TRUE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read access for Turf IQ media"
  ON storage.objects FOR SELECT
  USING (bucket_id IN ('player-avatars', 'team-logos'));

CREATE POLICY "Authenticated users can upload Turf IQ media"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id IN ('player-avatars', 'team-logos'));

CREATE POLICY "Authenticated users can update Turf IQ media"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id IN ('player-avatars', 'team-logos'));

CREATE POLICY "Admins can delete Turf IQ media"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id IN ('player-avatars', 'team-logos') AND public.is_team_admin());
