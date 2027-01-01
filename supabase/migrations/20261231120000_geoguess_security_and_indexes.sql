-- Impacto Geo: Security Hardening (RLS + remove public Realtime full-row leak + unique constraints + indexes)
-- All Impacto Geo API routes run server-side via service_role (getAdminClient()), which bypasses RLS.
-- Enabling RLS with no permissive anon/authenticated policies closes direct client reads/writes to answers/coordinates.

ALTER TABLE IF EXISTS public.play_geoguess_destinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.play_geoguess_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.play_geoguess_match_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.play_geoguess_passport ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.play_geoguess_tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.play_geoguess_api_usage ENABLE ROW LEVEL SECURITY;

-- Stop broadcasting full play_geoguess_rooms JSONB rows (which contain target coordinates & street graphs)
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime DROP TABLE public.play_geoguess_rooms;
EXCEPTION
  WHEN undefined_table OR undefined_object OR invalid_parameter_value THEN
    NULL;
  WHEN OTHERS THEN
    NULL;
END $$;

-- Deduplicate historical match_player rows before adding unique constraint
DO $$
BEGIN
  IF to_regclass('public.play_geoguess_match_players') IS NOT NULL THEN
    DELETE FROM public.play_geoguess_match_players a
    USING public.play_geoguess_match_players b
    WHERE a.ctid < b.ctid
      AND a.room_id = b.room_id
      AND a.player_id = b.player_id;

    CREATE UNIQUE INDEX IF NOT EXISTS idx_geoguess_match_players_room_player_uidx
      ON public.play_geoguess_match_players (room_id, player_id);
  END IF;
END $$;

-- Query indexes matching host cleanup and lobby/reconciliation scans
DO $$
BEGIN
  IF to_regclass('public.play_geoguess_rooms') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_geoguess_rooms_host_status
      ON public.play_geoguess_rooms (host_player_id, status);

    CREATE INDEX IF NOT EXISTS idx_geoguess_rooms_status_created
      ON public.play_geoguess_rooms (status, created_at DESC);
  END IF;
END $$;
