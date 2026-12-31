-- ============================================================================
-- IMPACTO GEOGUESS — Migration Aditiva e Idempotente (Impacto Play)
-- Preserva 100% das tabelas, colunas e dados existentes do Quiz e do Snake.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Expandir constraints CHECK de game_id para incluir 'geoguess'
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'play_missions_game_id_check') THEN
    ALTER TABLE public.play_missions DROP CONSTRAINT play_missions_game_id_check;
  END IF;
  ALTER TABLE public.play_missions
    ADD CONSTRAINT play_missions_game_id_check
    CHECK (game_id IN ('global', 'quiz', 'snake', 'geoguess'));
EXCEPTION WHEN undefined_table THEN
  NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'play_achievements_game_id_check') THEN
    ALTER TABLE public.play_achievements DROP CONSTRAINT play_achievements_game_id_check;
  END IF;
  ALTER TABLE public.play_achievements
    ADD CONSTRAINT play_achievements_game_id_check
    CHECK (game_id IN ('global', 'quiz', 'snake', 'geoguess'));
EXCEPTION WHEN undefined_table THEN
  NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'play_player_game_stats_game_id_check') THEN
    ALTER TABLE public.play_player_game_stats DROP CONSTRAINT play_player_game_stats_game_id_check;
  END IF;
  ALTER TABLE public.play_player_game_stats
    ADD CONSTRAINT play_player_game_stats_game_id_check
    CHECK (game_id IN ('quiz', 'snake', 'geoguess'));
EXCEPTION WHEN undefined_table THEN
  NULL;
END $$;

-- 2. Campos de explorador e cosméticos GeoGuess no perfil compartilhado
ALTER TABLE public.play_profiles
  ADD COLUMN IF NOT EXISTS geo_explorer_xp INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS geo_explorer_title TEXT NOT NULL DEFAULT 'Viajante Iniciante',
  ADD COLUMN IF NOT EXISTS selected_geo_cosmetics JSONB NOT NULL DEFAULT '{"backpackId":"pack_classic","hatId":"hat_none","frameId":"frame_classic","markerId":"marker_pin_cyan","effectId":"effect_pulse","titleId":"title_auto"}'::jsonb,
  ADD COLUMN IF NOT EXISTS geo_unlocked_cosmetics JSONB NOT NULL DEFAULT '["pack_classic","hat_none","frame_classic","marker_pin_cyan","effect_pulse","title_auto"]'::jsonb;

-- 3. Banco de destinos reais geograficamente verificados
CREATE TABLE IF NOT EXISTS public.play_geoguess_destinations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  state_region TEXT DEFAULT '',
  country TEXT NOT NULL,
  country_code TEXT NOT NULL,
  continent TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  segments JSONB NOT NULL DEFAULT '["ef1","ef2","em"]'::jsonb,
  categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  disciplines JSONB NOT NULL DEFAULT '["geografia"]'::jsonb,
  biome TEXT DEFAULT '',
  climate TEXT DEFAULT '',
  language_name TEXT DEFAULT '',
  currency_name TEXT DEFAULT '',
  curiosity TEXT DEFAULT '',
  cultural_fact TEXT DEFAULT '',
  historical_fact TEXT DEFAULT '',
  environmental_fact TEXT DEFAULT '',
  sign_clue_original TEXT DEFAULT '',
  sign_clue_translated TEXT DEFAULT '',
  image_url TEXT NOT NULL,
  image_secondary_url TEXT,
  image_historical_url TEXT,
  image_historical_year INTEGER,
  image_attribution TEXT DEFAULT '',
  image_license TEXT DEFAULT '',
  image_source_url TEXT DEFAULT '',
  approval_status TEXT NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('approved', 'pending_ai', 'rejected')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT DEFAULT 'seed',
  times_played INTEGER NOT NULL DEFAULT 0,
  avg_error_km REAL NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_play_geo_dest_active
  ON public.play_geoguess_destinations (is_active, approval_status, continent, country_code);

CREATE INDEX IF NOT EXISTS idx_play_geo_dest_country
  ON public.play_geoguess_destinations (country_code, difficulty);

-- 4. Salas multiplayer e partidas do Impacto GeoGuess
CREATE TABLE IF NOT EXISTS public.play_geoguess_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE,
  host_player_id TEXT NOT NULL,
  host_name TEXT NOT NULL DEFAULT 'Host',
  host_role TEXT NOT NULL DEFAULT 'student' CHECK (host_role IN ('student', 'teacher', 'admin')),
  mode TEXT NOT NULL,
  title TEXT DEFAULT '',
  turma_nome TEXT DEFAULT '',
  serie_nome TEXT DEFAULT '',
  segment TEXT NOT NULL DEFAULT 'all',
  is_private BOOLEAN NOT NULL DEFAULT FALSE,
  allow_bots BOOLEAN NOT NULL DEFAULT TRUE,
  bot_difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (bot_difficulty IN ('easy', 'medium', 'hard')),
  max_players INTEGER NOT NULL DEFAULT 30,
  round_count INTEGER NOT NULL DEFAULT 5,
  round_duration_sec INTEGER NOT NULL DEFAULT 60,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'starting', 'playing', 'revealing', 'finished')),
  current_round INTEGER NOT NULL DEFAULT 0,
  round_started_at TIMESTAMPTZ,
  rounds_payload JSONB NOT NULL DEFAULT '[]'::jsonb,
  room_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  tournament_id UUID,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_play_geo_rooms_active
  ON public.play_geoguess_rooms (status, mode, created_at DESC);

-- 5. Participações e resultado individual por partida
CREATE TABLE IF NOT EXISTS public.play_geoguess_match_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID REFERENCES public.play_geoguess_rooms(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES public.play_profiles(player_id) ON DELETE CASCADE,
  player_name TEXT NOT NULL,
  turma TEXT DEFAULT '',
  serie TEXT DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'explorador_mundial',
  team TEXT,
  avatar_compose JSONB,
  geo_cosmetics JSONB,
  final_rank INTEGER,
  is_winner BOOLEAN NOT NULL DEFAULT FALSE,
  total_score INTEGER NOT NULL DEFAULT 0,
  avg_error_km REAL NOT NULL DEFAULT 0,
  best_error_km REAL NOT NULL DEFAULT 0,
  countries_hit INTEGER NOT NULL DEFAULT 0,
  perfect_guesses INTEGER NOT NULL DEFAULT 0,
  moments JSONB NOT NULL DEFAULT '[]'::jsonb,
  powers_used JSONB NOT NULL DEFAULT '[]'::jsonb,
  rounds_data JSONB NOT NULL DEFAULT '[]'::jsonb,
  eliminated_round INTEGER,
  xp_awarded INTEGER NOT NULL DEFAULT 0,
  coins_awarded INTEGER NOT NULL DEFAULT 0,
  geo_xp_awarded INTEGER NOT NULL DEFAULT 0,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  session_verified BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_play_geo_mp_player
  ON public.play_geoguess_match_players (player_id, joined_at DESC);

CREATE INDEX IF NOT EXISTS idx_play_geo_mp_room
  ON public.play_geoguess_match_players (room_id, total_score DESC);

-- 6. Passaporte Virtual do Explorador
CREATE TABLE IF NOT EXISTS public.play_geoguess_passport (
  player_id TEXT PRIMARY KEY REFERENCES public.play_profiles(player_id) ON DELETE CASCADE,
  geo_xp INTEGER NOT NULL DEFAULT 0,
  discovered_destinations JSONB NOT NULL DEFAULT '[]'::jsonb,
  discovered_countries JSONB NOT NULL DEFAULT '[]'::jsonb,
  discovered_monuments JSONB NOT NULL DEFAULT '[]'::jsonb,
  completed_continents JSONB NOT NULL DEFAULT '[]'::jsonb,
  stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Torneios Escolares & Campeonatos Interclasses
CREATE TABLE IF NOT EXISTS public.play_geoguess_tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'interclasses',
  segment TEXT NOT NULL DEFAULT 'all',
  turmas JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'active', 'finished')),
  reward_xp INTEGER NOT NULL DEFAULT 250,
  reward_coins INTEGER NOT NULL DEFAULT 120,
  reward_title TEXT DEFAULT 'Campeão Interclasses Geo',
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  standings JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT DEFAULT 'admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_play_geo_tournaments_status
  ON public.play_geoguess_tournaments (status, created_at DESC);

-- 8. Controle de consumo e custos de APIs externas
CREATE TABLE IF NOT EXISTS public.play_geoguess_api_usage (
  date_key TEXT PRIMARY KEY,
  wikimedia_calls INTEGER NOT NULL DEFAULT 0,
  nominatim_calls INTEGER NOT NULL DEFAULT 0,
  gemini_calls INTEGER NOT NULL DEFAULT 0,
  media_proxy_hits INTEGER NOT NULL DEFAULT 0,
  tile_sessions INTEGER NOT NULL DEFAULT 0,
  estimated_cost_brl NUMERIC(10, 4) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Habilita Realtime nas salas GeoGuess para lobby e placar ao vivo
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.play_geoguess_rooms;
  END IF;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;
