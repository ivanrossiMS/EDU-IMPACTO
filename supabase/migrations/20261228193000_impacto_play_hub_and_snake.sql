-- ============================================================================
-- IMPACTO PLAY HUB MULTI-JOGOS + IMPACTO SNAKE — Migration Aditiva Idempotente
-- Preserva 100% das tabelas, colunas e dados existentes do Impacto - Quiz.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Classificação por jogo nas tabelas compartilhadas de Missões e Conquistas
ALTER TABLE public.play_missions
  ADD COLUMN IF NOT EXISTS game_id TEXT NOT NULL DEFAULT 'quiz';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'play_missions_game_id_check'
  ) THEN
    ALTER TABLE public.play_missions
      ADD CONSTRAINT play_missions_game_id_check
      CHECK (game_id IN ('global', 'quiz', 'snake'));
  END IF;
END $$;

ALTER TABLE public.play_achievements
  ADD COLUMN IF NOT EXISTS game_id TEXT NOT NULL DEFAULT 'quiz';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'play_achievements_game_id_check'
  ) THEN
    ALTER TABLE public.play_achievements
      ADD CONSTRAINT play_achievements_game_id_check
      CHECK (game_id IN ('global', 'quiz', 'snake'));
  END IF;
END $$;

-- 2. Customização compartilhada do IMPACTO - Snake no perfil do jogador
ALTER TABLE public.play_profiles
  ADD COLUMN IF NOT EXISTS selected_snake_skin_id TEXT DEFAULT 'aurora_cyber',
  ADD COLUMN IF NOT EXISTS selected_snake_head_id TEXT DEFAULT 'classic',
  ADD COLUMN IF NOT EXISTS selected_snake_hat_id TEXT DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS selected_snake_trail_id TEXT DEFAULT 'neon_sparks',
  ADD COLUMN IF NOT EXISTS snake_unlocked_cosmetics JSONB NOT NULL DEFAULT '["aurora_cyber","pearl_lunar","classic","capybara","none","neon_sparks"]'::jsonb;

-- 3. Estatísticas agregadas por jogo (mantém duel_wins/duels_played do Quiz intocados)
CREATE TABLE IF NOT EXISTS public.play_player_game_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id TEXT NOT NULL REFERENCES public.play_profiles(player_id) ON DELETE CASCADE,
  game_id TEXT NOT NULL CHECK (game_id IN ('quiz', 'snake')),
  matches_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  xp_earned INTEGER NOT NULL DEFAULT 0,
  coins_earned INTEGER NOT NULL DEFAULT 0,
  eliminations_total INTEGER NOT NULL DEFAULT 0,
  best_eliminations_match INTEGER NOT NULL DEFAULT 0,
  best_score INTEGER NOT NULL DEFAULT 0,
  best_mass INTEGER NOT NULL DEFAULT 0,
  best_width_scale REAL NOT NULL DEFAULT 1.0,
  powers_used_total INTEGER NOT NULL DEFAULT 0,
  mega_cores_eaten INTEGER NOT NULL DEFAULT 0,
  gems_eaten INTEGER NOT NULL DEFAULT 0,
  play_time_seconds INTEGER NOT NULL DEFAULT 0,
  extra_stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (player_id, game_id)
);

CREATE INDEX IF NOT EXISTS idx_play_pgs_ranking
  ON public.play_player_game_stats (game_id, xp_earned DESC, wins DESC, eliminations_total DESC);

CREATE INDEX IF NOT EXISTS idx_play_pgs_kills
  ON public.play_player_game_stats (game_id, eliminations_total DESC, best_mass DESC);

-- 4. Salas do IMPACTO - Snake (7 Modos de Jogo)
CREATE TABLE IF NOT EXISTS public.play_snake_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE,
  host_player_id TEXT NOT NULL,
  host_name TEXT NOT NULL DEFAULT 'Host',
  host_role TEXT NOT NULL DEFAULT 'student' CHECK (host_role IN ('student', 'teacher', 'admin')),
  mode TEXT NOT NULL CHECK (mode IN (
    'arena_global',
    'batalha_turmas',
    'sobrevivencia',
    'chuva_bonus',
    'duelo_1v1',
    'equipes',
    'contra_tempo'
  )),
  title TEXT DEFAULT '',
  turma_nome TEXT DEFAULT '',
  serie_nome TEXT DEFAULT '',
  is_private BOOLEAN NOT NULL DEFAULT FALSE,
  allow_bots BOOLEAN NOT NULL DEFAULT TRUE,
  max_players INTEGER NOT NULL DEFAULT 20,
  duration_seconds INTEGER NOT NULL DEFAULT 180,
  allowed_powers JSONB,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'starting', 'playing', 'finished')),
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_play_snake_rooms_active
  ON public.play_snake_rooms (status, mode, created_at DESC);

-- 5. Participações e Resultado Individual por Partida no IMPACTO - Snake
CREATE TABLE IF NOT EXISTS public.play_snake_match_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID REFERENCES public.play_snake_rooms(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES public.play_profiles(player_id) ON DELETE CASCADE,
  player_name TEXT NOT NULL,
  turma TEXT DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'arena_global',
  team TEXT,
  avatar_compose JSONB,
  snake_cosmetics JSONB,
  final_rank INTEGER,
  is_winner BOOLEAN NOT NULL DEFAULT FALSE,
  final_score INTEGER NOT NULL DEFAULT 0,
  max_mass INTEGER NOT NULL DEFAULT 0,
  max_width_scale REAL NOT NULL DEFAULT 1.0,
  eliminations INTEGER NOT NULL DEFAULT 0,
  regicides INTEGER NOT NULL DEFAULT 0,
  deaths INTEGER NOT NULL DEFAULT 0,
  bonus_gems_eaten INTEGER NOT NULL DEFAULT 0,
  mega_cores_eaten INTEGER NOT NULL DEFAULT 0,
  powers_used_count INTEGER NOT NULL DEFAULT 0,
  powers_used JSONB NOT NULL DEFAULT '[]'::jsonb,
  xp_awarded INTEGER NOT NULL DEFAULT 0,
  coins_awarded INTEGER NOT NULL DEFAULT 0,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  session_verified BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_play_smp_player
  ON public.play_snake_match_players (player_id, joined_at DESC);

CREATE INDEX IF NOT EXISTS idx_play_smp_room
  ON public.play_snake_match_players (room_id, final_score DESC);

-- Habilita Realtime nas salas Snake para lobby e placar docente
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.play_snake_rooms;
  END IF;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;
