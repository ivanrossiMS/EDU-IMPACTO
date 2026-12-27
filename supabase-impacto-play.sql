-- ============================================================================
-- IMPACTO PLAY — Schema Completo para Supabase (Módulo Educacional Gamificado)
-- Execute este script no Supabase → SQL Editor → New Query → Run
-- Seguro para re-execução (idempotente).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ─── 1. PERFIL GAMIFICADO DO JOGADOR ─────────────────────────────────────────
-- player_id usa TEXT para compatibilidade nativa com alunos.id e system_users.id
CREATE TABLE IF NOT EXISTS public.play_profiles (
  player_id TEXT PRIMARY KEY,
  auth_user_id UUID,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'teacher', 'admin')),
  display_name TEXT NOT NULL DEFAULT 'Jogador',
  aluno_id TEXT,
  turma TEXT DEFAULT '',
  serie TEXT DEFAULT '',
  unidade TEXT DEFAULT '',
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  coins INTEGER NOT NULL DEFAULT 200,
  streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  duel_wins INTEGER NOT NULL DEFAULT 0,
  duels_played INTEGER NOT NULL DEFAULT 0,
  solo_duels_today INTEGER NOT NULL DEFAULT 0,
  solo_duels_date TEXT DEFAULT '',
  last_study_date TIMESTAMPTZ,
  selected_avatar_url TEXT DEFAULT '/play/avatars/default-impacto.png',
  selected_background_url TEXT,
  selected_border_url TEXT,
  equipped_sticker_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  sound_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_play_profiles_xp ON public.play_profiles (xp DESC);
CREATE INDEX IF NOT EXISTS idx_play_profiles_wins ON public.play_profiles (duel_wins DESC);
CREATE INDEX IF NOT EXISTS idx_play_profiles_turma ON public.play_profiles (turma);

-- ─── 2. BANCO MESTRE DE QUESTÕES (DB-FIRST + SIMULADOS + IA) ─────────────────
CREATE TABLE IF NOT EXISTS public.play_question_bank (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  theme TEXT NOT NULL,
  subtopic TEXT,
  disciplina_nome TEXT,
  grade_min INTEGER NOT NULL DEFAULT 1,
  grade_max INTEGER NOT NULL DEFAULT 12,
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  question_text TEXT NOT NULL UNIQUE,
  question_images JSONB NOT NULL DEFAULT '[]'::jsonb,
  options JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{id, text, imageUrl?, isCorrect}]
  hint TEXT DEFAULT '',
  explanation TEXT DEFAULT '',
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  bncc TEXT,
  simulado_questao_id TEXT,
  origin TEXT NOT NULL DEFAULT 'ai' CHECK (origin IN ('ai', 'simulados', 'manual', 'teacher')),
  created_by TEXT,
  quality_score FLOAT NOT NULL DEFAULT 0.85,
  usage_count INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.play_question_bank ADD COLUMN IF NOT EXISTS question_images JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_play_qb_lookup
  ON public.play_question_bank (theme, grade_min, grade_max, difficulty)
  WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_play_qb_usage
  ON public.play_question_bank (usage_count ASC)
  WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_play_qb_origin_created
  ON public.play_question_bank (origin, is_active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_play_ai_logs_feature
  ON public.play_ai_logs (feature, cache_hit, created_at DESC);

-- ─── 3. HISTÓRICO ANTI-REPETIÇÃO + ACURÁCIA ADAPTATIVA ───────────────────────
CREATE TABLE IF NOT EXISTS public.play_student_question_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id TEXT NOT NULL REFERENCES public.play_profiles(player_id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.play_question_bank(id) ON DELETE CASCADE,
  theme TEXT NOT NULL,
  match_id TEXT,
  was_correct BOOLEAN,
  seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (player_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_play_sqh_recent
  ON public.play_student_question_history (player_id, theme, seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_play_sqh_accuracy
  ON public.play_student_question_history (player_id, seen_at DESC)
  WHERE was_correct IS NOT NULL;

-- ─── 4. SALAS AO VIVO (1v1, 2v2 E ARENA KAHOOT DA TURMA) ─────────────────────
CREATE TABLE IF NOT EXISTS public.play_live_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE,
  host_player_id TEXT NOT NULL,
  host_name TEXT NOT NULL DEFAULT 'Host',
  host_role TEXT NOT NULL DEFAULT 'student' CHECK (host_role IN ('student', 'teacher', 'admin')),
  mode TEXT NOT NULL DEFAULT '1v1' CHECK (mode IN ('1v1', '2v2', 'classroom')),
  title TEXT DEFAULT '',
  theme TEXT NOT NULL DEFAULT 'aleatorio',
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  turma_nome TEXT DEFAULT '',
  serie_nome TEXT DEFAULT '',
  is_private BOOLEAN NOT NULL DEFAULT FALSE,
  auto_balance BOOLEAN NOT NULL DEFAULT FALSE,
  auto_balance_grade TEXT,
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'starting', 'question_open', 'question_reveal', 'leaderboard', 'playing', 'finished')),
  current_question INTEGER NOT NULL DEFAULT 0,
  total_questions INTEGER NOT NULL DEFAULT 8,
  time_per_question INTEGER NOT NULL DEFAULT 30,
  question_started_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Permite salas públicas sem PIN (code NULL) e configuração flexível de poderes
ALTER TABLE public.play_live_rooms ALTER COLUMN code DROP NOT NULL;
ALTER TABLE public.play_live_rooms ADD COLUMN IF NOT EXISTS powers_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.play_live_rooms ADD COLUMN IF NOT EXISTS allowed_powers JSONB;

CREATE INDEX IF NOT EXISTS idx_play_rooms_status
  ON public.play_live_rooms (status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.play_live_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.play_live_rooms(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL DEFAULT 'Aluno',
  class_name TEXT DEFAULT '',
  level INTEGER NOT NULL DEFAULT 1,
  avatar_compose JSONB,
  team TEXT DEFAULT 'A',
  score INTEGER NOT NULL DEFAULT 0,
  detailed_score INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  energy INTEGER NOT NULL DEFAULT 0,
  is_ready BOOLEAN NOT NULL DEFAULT FALSE,
  has_answered_current BOOLEAN NOT NULL DEFAULT FALSE,
  has_forfeit BOOLEAN NOT NULL DEFAULT FALSE,
  answer_data JSONB NOT NULL DEFAULT '[]'::jsonb,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (room_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_play_live_players_room
  ON public.play_live_players (room_id, detailed_score DESC);

CREATE INDEX IF NOT EXISTS idx_play_live_players_player
  ON public.play_live_players (player_id, joined_at DESC);

-- Questões da sala (NÃO expostas diretamente via RLS ao cliente!)
CREATE TABLE IF NOT EXISTS public.play_live_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.play_live_rooms(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  question_text TEXT NOT NULL,
  question_images JSONB NOT NULL DEFAULT '[]'::jsonb,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  hint TEXT DEFAULT '',
  explanation TEXT DEFAULT '',
  bank_question_id UUID
);

ALTER TABLE public.play_live_questions ADD COLUMN IF NOT EXISTS question_images JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_play_live_questions_room
  ON public.play_live_questions (room_id, sort_order ASC);

-- ─── 5. DUELOS ASSÍNCRONOS E SOLO ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.play_duels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mode TEXT NOT NULL DEFAULT 'challenge' CHECK (mode IN ('solo', 'challenge', 'homework')),
  challenger_id TEXT NOT NULL,
  challenger_name TEXT NOT NULL DEFAULT '',
  challenged_id TEXT,
  challenged_name TEXT DEFAULT '',
  turma_nome TEXT DEFAULT '',
  theme TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'medium',
  question_count INTEGER NOT NULL DEFAULT 8,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'completed', 'expired', 'declined')),
  challenger_score INTEGER NOT NULL DEFAULT 0,
  challenged_score INTEGER NOT NULL DEFAULT 0,
  challenger_detailed_score INTEGER NOT NULL DEFAULT 0,
  challenged_detailed_score INTEGER NOT NULL DEFAULT 0,
  challenger_answer_data JSONB NOT NULL DEFAULT '[]'::jsonb,
  challenged_answer_data JSONB NOT NULL DEFAULT '[]'::jsonb,
  challenger_turn_completed BOOLEAN NOT NULL DEFAULT FALSE,
  challenged_turn_completed BOOLEAN NOT NULL DEFAULT FALSE,
  winner_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

ALTER TABLE public.play_duels ADD COLUMN IF NOT EXISTS powers_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.play_duels ADD COLUMN IF NOT EXISTS allowed_powers JSONB;
ALTER TABLE public.play_duels ADD COLUMN IF NOT EXISTS auto_balance BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.play_duels ADD COLUMN IF NOT EXISTS auto_balance_grade TEXT;

CREATE INDEX IF NOT EXISTS idx_play_duels_players
  ON public.play_duels (challenger_id, challenged_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.play_duel_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  duel_id UUID NOT NULL REFERENCES public.play_duels(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  question_text TEXT NOT NULL,
  question_images JSONB NOT NULL DEFAULT '[]'::jsonb,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  hint TEXT DEFAULT '',
  explanation TEXT DEFAULT '',
  bank_question_id UUID,
  challenger_answer_id TEXT,
  challenged_answer_id TEXT
);

ALTER TABLE public.play_duel_questions ADD COLUMN IF NOT EXISTS question_images JSONB NOT NULL DEFAULT '[]'::jsonb;

-- ─── 6. CATÁLOGO E INVENTÁRIO DE AVATARES (CAPIVARAS) ─────────────────────────
CREATE TABLE IF NOT EXISTS public.play_avatar_catalog (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('avatar', 'background', 'border', 'sticker')),
  rarity TEXT NOT NULL DEFAULT 'common' CHECK (rarity IN ('common', 'rare', 'epic', 'legendary')),
  asset_url TEXT NOT NULL,
  price_coins INTEGER NOT NULL DEFAULT 0,
  is_free BOOLEAN NOT NULL DEFAULT FALSE,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.play_student_avatars (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id TEXT NOT NULL REFERENCES public.play_profiles(player_id) ON DELETE CASCADE,
  catalog_item_id TEXT NOT NULL REFERENCES public.play_avatar_catalog(id) ON DELETE CASCADE,
  acquisition_type TEXT NOT NULL DEFAULT 'purchase',
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (player_id, catalog_item_id)
);

-- ─── 7. MISSÕES E CONQUISTAS ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.play_missions (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('daily', 'weekly', 'epic')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  criteria TEXT NOT NULL,
  target_count INTEGER NOT NULL DEFAULT 1,
  reward_xp INTEGER NOT NULL DEFAULT 50,
  reward_coins INTEGER NOT NULL DEFAULT 20,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.play_student_missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id TEXT NOT NULL REFERENCES public.play_profiles(player_id) ON DELETE CASCADE,
  mission_id TEXT NOT NULL REFERENCES public.play_missions(id) ON DELETE CASCADE,
  period_key TEXT NOT NULL DEFAULT 'all', -- YYYY-MM-DD para diárias, YYYY-Www para semanais
  current_count INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  claimed_at TIMESTAMPTZ,
  UNIQUE (player_id, mission_id, period_key)
);

CREATE TABLE IF NOT EXISTS public.play_achievements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '🏆',
  category TEXT NOT NULL DEFAULT 'geral',
  criteria TEXT NOT NULL,
  required_count INTEGER NOT NULL DEFAULT 1,
  reward_xp INTEGER NOT NULL DEFAULT 100,
  reward_coins INTEGER NOT NULL DEFAULT 40
);

CREATE TABLE IF NOT EXISTS public.play_student_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id TEXT NOT NULL REFERENCES public.play_profiles(player_id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES public.play_achievements(id) ON DELETE CASCADE,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (player_id, achievement_id)
);

-- ─── 8. LOG DE OBSERVABILIDADE IA ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.play_ai_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  feature TEXT NOT NULL,
  model TEXT NOT NULL,
  response_ms INTEGER,
  cache_hit BOOLEAN DEFAULT FALSE,
  success BOOLEAN DEFAULT TRUE,
  error_msg TEXT,
  player_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 9. FUNÇÕES RPC UTILITÁRIAS ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_play_student_accuracy(
  p_player_id TEXT,
  p_last_n INTEGER DEFAULT 20
)
RETURNS FLOAT
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    AVG(CASE WHEN was_correct THEN 1.0 ELSE 0.0 END),
    0.5
  )
  FROM (
    SELECT was_correct
    FROM public.play_student_question_history
    WHERE player_id = p_player_id
      AND was_correct IS NOT NULL
    ORDER BY seen_at DESC
    LIMIT p_last_n
  ) sub;
$$;

CREATE OR REPLACE FUNCTION public.increment_play_question_usage(p_question_id UUID)
RETURNS void
LANGUAGE sql
AS $$
  UPDATE public.play_question_bank
  SET usage_count = usage_count + 1
  WHERE id = p_question_id;
$$;

-- Evolução Anti-Repetição ML, Calibração por Turma e Legibilidade (idempotente)
ALTER TABLE public.play_question_bank
  ADD COLUMN IF NOT EXISTS concept_tag TEXT,
  ADD COLUMN IF NOT EXISTS target_answer_norm TEXT,
  ADD COLUMN IF NOT EXISTS bloom_level TEXT,
  ADD COLUMN IF NOT EXISTS attempts_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS correct_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_time_ms BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS calibrated_difficulty TEXT,
  ADD COLUMN IF NOT EXISTS grade_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_concise BOOLEAN,
  ADD COLUMN IF NOT EXISTS embedding REAL[];

ALTER TABLE public.play_student_question_history
  ADD COLUMN IF NOT EXISTS seen_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS correct_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS wrong_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS consecutive_correct INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_time_used_ms INTEGER,
  ADD COLUMN IF NOT EXISTS next_review_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS mastered BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS concept_tag TEXT;

CREATE INDEX IF NOT EXISTS idx_play_qb_concept
  ON public.play_question_bank (theme, concept_tag)
  WHERE is_active = TRUE AND concept_tag IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_play_qb_grade_verified
  ON public.play_question_bank (grade_min, grade_max, grade_verified)
  WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_play_sqh_review
  ON public.play_student_question_history (player_id, mastered, next_review_at)
  WHERE mastered = FALSE;

CREATE OR REPLACE FUNCTION public.record_play_question_outcome(
  p_player_id TEXT,
  p_question_id UUID,
  p_theme TEXT,
  p_match_id TEXT DEFAULT NULL,
  p_was_correct BOOLEAN DEFAULT NULL,
  p_time_used_ms INTEGER DEFAULT NULL,
  p_assisted BOOLEAN DEFAULT FALSE,
  p_concept_tag TEXT DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_prev_streak INTEGER := 0;
  v_next_streak INTEGER := 0;
  v_next_review TIMESTAMPTZ;
  v_mastered BOOLEAN := FALSE;
  v_effective_concept TEXT;
  v_attempts INTEGER;
  v_corrects INTEGER;
  v_acc FLOAT;
BEGIN
  IF p_player_id IS NULL OR p_question_id IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE(NULLIF(TRIM(p_concept_tag), ''), q.concept_tag)
  INTO v_effective_concept
  FROM public.play_question_bank q
  WHERE q.id = p_question_id;

  SELECT COALESCE(h.consecutive_correct, 0)
  INTO v_prev_streak
  FROM public.play_student_question_history h
  WHERE h.player_id = p_player_id AND h.question_id = p_question_id;

  IF p_was_correct IS NULL THEN
    v_next_streak := 0;
    v_next_review := NOW() + INTERVAL '2 days';
    v_mastered := FALSE;
  ELSIF p_was_correct = FALSE OR p_assisted = TRUE THEN
    v_next_streak := 0;
    v_next_review := NOW() + INTERVAL '3 days';
    v_mastered := FALSE;
  ELSE
    v_next_streak := v_prev_streak + 1;
    IF v_next_streak >= 3 THEN
      v_mastered := TRUE;
      v_next_review := NOW() + INTERVAL '180 days';
    ELSIF v_next_streak = 2 THEN
      v_mastered := FALSE;
      v_next_review := NOW() + INTERVAL '60 days';
    ELSE
      v_mastered := FALSE;
      v_next_review := NOW() + INTERVAL '21 days';
    END IF;
  END IF;

  INSERT INTO public.play_student_question_history (
    player_id, question_id, theme, match_id, was_correct, seen_at,
    seen_count, correct_count, wrong_count, consecutive_correct,
    last_time_used_ms, next_review_at, mastered, concept_tag
  )
  VALUES (
    p_player_id, p_question_id, COALESCE(NULLIF(TRIM(p_theme), ''), 'aleatorio'),
    p_match_id, p_was_correct, NOW(), 1,
    CASE WHEN p_was_correct IS TRUE THEN 1 ELSE 0 END,
    CASE WHEN p_was_correct IS FALSE THEN 1 ELSE 0 END,
    v_next_streak, p_time_used_ms, v_next_review, v_mastered, v_effective_concept
  )
  ON CONFLICT (player_id, question_id) DO UPDATE SET
    theme = EXCLUDED.theme,
    match_id = COALESCE(EXCLUDED.match_id, public.play_student_question_history.match_id),
    was_correct = COALESCE(EXCLUDED.was_correct, public.play_student_question_history.was_correct),
    seen_at = NOW(),
    seen_count = public.play_student_question_history.seen_count + 1,
    correct_count = public.play_student_question_history.correct_count + CASE WHEN EXCLUDED.was_correct IS TRUE THEN 1 ELSE 0 END,
    wrong_count = public.play_student_question_history.wrong_count + CASE WHEN EXCLUDED.was_correct IS FALSE THEN 1 ELSE 0 END,
    consecutive_correct = v_next_streak,
    last_time_used_ms = COALESCE(EXCLUDED.last_time_used_ms, public.play_student_question_history.last_time_used_ms),
    next_review_at = v_next_review,
    mastered = v_mastered,
    concept_tag = COALESCE(EXCLUDED.concept_tag, public.play_student_question_history.concept_tag);

  IF p_was_correct IS NOT NULL THEN
    UPDATE public.play_question_bank
    SET
      attempts_count = attempts_count + 1,
      correct_count = correct_count + CASE WHEN p_was_correct THEN 1 ELSE 0 END,
      total_time_ms = total_time_ms + COALESCE(GREATEST(0, p_time_used_ms), 0)
    WHERE id = p_question_id
    RETURNING attempts_count, correct_count INTO v_attempts, v_corrects;

    IF v_attempts >= 15 THEN
      v_acc := v_corrects::FLOAT / GREATEST(1, v_attempts);
      UPDATE public.play_question_bank
      SET calibrated_difficulty = CASE
        WHEN v_acc > 0.85 THEN 'easy'
        WHEN v_acc < 0.45 THEN 'hard'
        ELSE 'medium'
      END
      WHERE id = p_question_id;
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_play_student_accuracy_themed(
  p_player_id TEXT,
  p_theme TEXT DEFAULT NULL,
  p_last_n INTEGER DEFAULT 20
)
RETURNS FLOAT
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_theme_count INTEGER := 0;
  v_theme_acc FLOAT;
  v_global_acc FLOAT;
BEGIN
  IF p_theme IS NOT NULL AND TRIM(p_theme) <> '' AND p_theme <> 'aleatorio' THEN
    SELECT COUNT(*), AVG(CASE WHEN was_correct THEN 1.0 ELSE 0.0 END)
    INTO v_theme_count, v_theme_acc
    FROM (
      SELECT was_correct
      FROM public.play_student_question_history
      WHERE player_id = p_player_id AND theme = p_theme AND was_correct IS NOT NULL
      ORDER BY seen_at DESC
      LIMIT p_last_n
    ) sub_t;

    IF v_theme_count >= 5 AND v_theme_acc IS NOT NULL THEN
      RETURN v_theme_acc;
    END IF;
  END IF;

  SELECT COALESCE(AVG(CASE WHEN was_correct THEN 1.0 ELSE 0.0 END), 0.5)
  INTO v_global_acc
  FROM (
    SELECT was_correct
    FROM public.play_student_question_history
    WHERE player_id = p_player_id AND was_correct IS NOT NULL
    ORDER BY seen_at DESC
    LIMIT p_last_n
  ) sub_g;

  RETURN COALESCE(v_global_acc, 0.5);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_play_candidate_pool(
  p_player_id TEXT,
  p_theme TEXT,
  p_grade_min INTEGER,
  p_grade_max INTEGER,
  p_limit INTEGER DEFAULT 280
)
RETURNS SETOF public.play_question_bank
LANGUAGE sql
STABLE
AS $$
  SELECT q.*
  FROM public.play_question_bank q
  LEFT JOIN public.play_student_question_history h
    ON h.question_id = q.id AND h.player_id = p_player_id
  WHERE q.is_active = TRUE
    AND q.grade_min <= p_grade_max
    AND q.grade_max >= p_grade_min
    AND (
      p_theme = 'aleatorio'
      OR (p_theme = 'simulados' AND (q.theme = 'simulados' OR q.origin IN ('simulados', 'manual', 'teacher')))
      OR q.theme = p_theme
    )
  ORDER BY
    CASE
      WHEN h.id IS NULL THEN 0
      WHEN h.mastered = FALSE AND (h.next_review_at IS NULL OR h.next_review_at <= NOW()) THEN 1
      ELSE 2
    END ASC,
    CASE WHEN q.grade_verified THEN 0 ELSE 1 END ASC,
    CASE WHEN COALESCE(q.is_concise, TRUE) THEN 0 ELSE 1 END ASC,
    md5(q.id::text || COALESCE(p_player_id, '') || to_char(NOW(), 'IYYY-IW')) ASC
  LIMIT GREATEST(40, LEAST(500, COALESCE(p_limit, 280)));
$$;

-- ─── 10. REALTIME + REPLICA IDENTITY FULL ────────────────────────────────────
ALTER TABLE public.play_live_rooms REPLICA IDENTITY FULL;
ALTER TABLE public.play_live_players REPLICA IDENTITY FULL;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'play_live_rooms'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.play_live_rooms;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'play_live_players'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.play_live_players;
  END IF;
END $$;

-- ─── 11. ROW LEVEL SECURITY (ANTI-CHEAT) ─────────────────────────────────────
-- Apenas play_live_rooms e play_live_players têm SELECT público para autenticados
-- para suportar assinaturas Supabase Realtime no placar/lobby.
-- Questões com gabarito (play_question_bank, play_live_questions, play_duel_questions)
-- e perfis/stats são manipulados exclusivamente pelo backend Next.js (Service Role).
ALTER TABLE public.play_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_question_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_student_question_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_live_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_live_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_live_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_duels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_duel_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_avatar_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_student_avatars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_student_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_student_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_ai_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "play_live_rooms_auth_select" ON public.play_live_rooms;
CREATE POLICY "play_live_rooms_auth_select"
  ON public.play_live_rooms FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "play_live_players_auth_select" ON public.play_live_players;
CREATE POLICY "play_live_players_auth_select"
  ON public.play_live_players FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "play_avatar_catalog_auth_select" ON public.play_avatar_catalog;
CREATE POLICY "play_avatar_catalog_auth_select"
  ON public.play_avatar_catalog FOR SELECT TO authenticated USING (is_active = true);

-- ─── 12. SEEDS INICIAIS (AVATARES CAPIVARA, MISSÕES E CONQUISTAS) ────────────
INSERT INTO public.play_avatar_catalog (id, name, description, type, rarity, asset_url, price_coins, is_free, is_featured, is_active, sort_order)
VALUES
  -- Avatares Capivaras (34 modelos completos)
  ('capy-default',          'Capy Clássica',       'A mascote oficial do Colégio Impacto!',                     'avatar', 'common',    '/play/avatars/default-impacto.png',           0,   true,  true,  true, 1),
  ('capy-impacto-joinha',   'Capy Impacto Joinha', 'Visual oficial Colégio Impacto desejando boa prova!',       'avatar', 'common',    '/play/avatars/capy_impacto_joinha.png',       0,   true,  true,  true, 2),
  ('capy-base',             'Capy Estudiosa',      'Pronta para qualquer desafio.',                             'avatar', 'common',    '/play/avatars/3d/capy_base.png',              0,   true,  false, true, 3),
  ('capy-3d-student',       'Capy Acadêmica',      'Uniforme impecável e foco total.',                          'avatar', 'common',    '/play/avatars/3d/capy_3d_student.png',        80,  false, true,  true, 4),
  ('capy-premade-happy',    'Capy Alegre',         'Comemorando cada acerto na arena!',                         'avatar', 'common',    '/play/avatars/premade/capybara_happy.png',    90,  false, false, true, 5),
  ('capy-premade-student',  'Capy Colegial',       'Com lápis gigante pronto para anotar tudo.',                'avatar', 'common',    '/play/avatars/premade/capybara_student.png',  100, false, false, true, 6),
  ('capy-premade-waving',   'Capy Amigável',       'Sempre pronta para fazer novos rivais nos duelos.',         'avatar', 'common',    '/play/avatars/premade/capybara_waving.png',   110, false, false, true, 7),
  ('capy-premade-walking',  'Capy Aventureira',    'Mochila nas costas rumo ao topo do ranking.',               'avatar', 'common',    '/play/avatars/premade/capybara_walking.png',  120, false, false, true, 8),
  ('capy-premade-sleeping', 'Capy Soneca',         'Recarregando as energias após a maratona de estudos.',      'avatar', 'common',    '/play/avatars/premade/capybara_sleeping.png', 110, false, false, true, 9),
  ('capy-gamer',            'Capy Gamer',          'Headset ligado, reflexos no máximo!',                       'avatar', 'rare',      '/play/avatars/3d/capy_gamer.png',             150, false, true,  true, 10),
  ('capy-premade-reading',  'Capy Leitora',        'Focada em interpretação de texto e literatura.',            'avatar', 'rare',      '/play/avatars/premade/capybara_reading.png',  150, false, false, true, 11),
  ('capy-artist',           'Capy Artista',        'Criatividade sem limites.',                                 'avatar', 'rare',      '/play/avatars/3d/capy_artist.png',            160, false, false, true, 12),
  ('capy-sporty',           'Capy Atleta',         'Energia e espírito de equipe.',                             'avatar', 'rare',      '/play/avatars/3d/capy_sporty.png',            160, false, false, true, 13),
  ('capy-premade-tongue',   'Capy Brincalhona',    'Descontraindo antes do próximo duelo ao vivo.',             'avatar', 'rare',      '/play/avatars/premade/capybara_tongue.png',   160, false, false, true, 14),
  ('capy-premade-pointing', 'Capy Estratégica',    'Já descobriu qual alternativa é a correta!',                'avatar', 'rare',      '/play/avatars/premade/capybara_pointing.png', 170, false, false, true, 15),
  ('capy-scientist',        'Capy Cientista',      'Mestre da química e dos experimentos.',                     'avatar', 'rare',      '/play/avatars/3d/capy_scientist.png',         180, false, false, true, 16),
  ('capy-explorer',         'Capy Exploradora',    'Pronta para desvendar a geografia.',                        'avatar', 'rare',      '/play/avatars/3d/capy_explorer.png',          180, false, false, true, 17),
  ('capy-premade-cheering', 'Capy Torcedora',      'Vibrando com cada combo da turma!',                         'avatar', 'rare',      '/play/avatars/premade/capybara_cheering.png', 180, false, false, true, 18),
  ('capy-premade-gamer',    'Capy Controle Pro',   'Mãos rápidas no joystick e nos poderes.',                   'avatar', 'rare',      '/play/avatars/premade/capybara_gamer.png',    190, false, false, true, 19),
  ('capy-premade-cool',     'Capy Estilosa',       'Óculos escuros e confiança de campeã.',                     'avatar', 'rare',      '/play/avatars/premade/capybara_cool.png',     200, false, true,  true, 20),
  ('capy-3d-chef',          'Capy Chef',           'Cozinhando respostas perfeitas.',                           'avatar', 'epic',      '/play/avatars/3d/capy_3d_chef.png',           260, false, false, true, 21),
  ('capy-premade-love',     'Capy Apaixonada',     'Apaixonada por aprender coisas novas!',                     'avatar', 'epic',      '/play/avatars/premade/capybara_love.png',     260, false, false, true, 22),
  ('capy-premade-beach',    'Capy Verão',          'Clima leve até nos desafios mais difíceis.',                'avatar', 'epic',      '/play/avatars/premade/capybara_beach.png',    270, false, false, true, 23),
  ('capy-3d-detective',     'Capy Detetive',       'Nenhuma pegadinha escapa dela.',                            'avatar', 'epic',      '/play/avatars/3d/capy_3d_detective.png',      280, false, true,  true, 24),
  ('capy-3d-doctor',        'Capy Doutora',        'Especialista em ciências biológicas.',                      'avatar', 'epic',      '/play/avatars/3d/capy_3d_doctor.png',         280, false, false, true, 25),
  ('capy-premade-angry',    'Capy Determinada',    'Foco feroz para virar qualquer duelo!',                     'avatar', 'epic',      '/play/avatars/premade/capybara_angry.png',    290, false, false, true, 26),
  ('capy-3d-winter',        'Capy Inverno',        'Fria e calculista no cronômetro.',                          'avatar', 'epic',      '/play/avatars/3d/capy_3d_winter.png',         300, false, false, true, 27),
  ('capy-premade-cowboy',   'Capy Cowboy',         'O gatilho mais rápido do quiz.',                            'avatar', 'epic',      '/play/avatars/premade/capybara_cowboy.png',   310, false, false, true, 28),
  ('capy-3d-pilot',         'Capy Piloto',         'Velocidade máxima nos combos!',                             'avatar', 'epic',      '/play/avatars/3d/capy_3d_pilot.png',          320, false, false, true, 29),
  ('capy-3d-pirate',        'Capy Pirata',         'Em busca do tesouro de XP.',                                'avatar', 'epic',      '/play/avatars/3d/capy_3d_pirate.png',         340, false, false, true, 30),
  ('capy-3d-ninja',         'Capy Ninja',          'Responde em menos de 3 segundos!',                          'avatar', 'legendary', '/play/avatars/3d/capy_3d_ninja.png',          500, false, true,  true, 31),
  ('capy-3d-wizard',        'Capy Maga',           'Domina todos os poderes da arena.',                         'avatar', 'legendary', '/play/avatars/3d/capy_3d_wizard.png',         550, false, true,  true, 32),
  ('capy-3d-hero',          'Capy Super-Heroína',  'A lenda invencível da escola.',                             'avatar', 'legendary', '/play/avatars/3d/capy_3d_hero.png',           650, false, true,  true, 33),
  ('capy-3d-king',          'Capy Rei',            'Coroa reservada aos Grão-Mestres.',                         'avatar', 'legendary', '/play/avatars/3d/capy_3d_king.png',           850, false, true,  true, 34),

  -- Fundos (6 modelos)
  ('bg-blue-gradient',      'Fundo Céu Cósmico',   'Gradiente espacial azulado.',                               'background', 'common',    '/play/avatars/bg/blue_gradient.svg',       0,   true,  false, true, 40),
  ('bg-classroom',          'Sala de Aula',        'O ambiente clássico dos estudantes dedicados.',             'background', 'common',    '/play/avatars/bg/classroom.svg',           120, false, false, true, 41),
  ('bg-emerald-forest',     'Floresta Esmeralda',  'Paisagem natural iluminada e serena.',                      'background', 'rare',      '/play/avatars/bg/emerald_forest.svg',      240, false, false, true, 42),
  ('bg-gold-sunset',        'Pôr do Sol Dourado',  'Brilho quente de final de tarde vitorioso.',                'background', 'rare',      '/play/avatars/bg/gold_sunset.svg',         280, false, false, true, 43),
  ('bg-galaxy',             'Galáxia do Saber',    'Nebulosa profunda para mentes que exploram o infinito.',    'background', 'epic',      '/play/avatars/bg/galaxy.svg',              360, false, true,  true, 44),
  ('bg-neon-city',          'Cidade Neon',         'Luzes futuristas para os competidores mais modernos.',      'background', 'legendary', '/play/avatars/bg/neon_city.svg',           520, false, true,  true, 45),

  -- Bordas / Molduras (5 modelos)
  ('border-simple',         'Borda Neon Clássica', 'Moldura limpa para seu avatar.',                            'border', 'common',    '/play/avatars/borders/simple.svg',            0,   true,  false, true, 50),
  ('border-silver',         'Moldura de Prata',    'Acabamento metálico elegante e refinado.',                  'border', 'rare',      '/play/avatars/borders/silver.svg',            200, false, false, true, 51),
  ('border-gold',           'Moldura de Ouro',     'Brilhante e rara para grandes campeões.',                   'border', 'epic',      '/play/avatars/borders/gold.svg',              420, false, true,  true, 52),
  ('border-cosmic',         'Moldura Cósmica',     'Aura dupla violeta e magenta vibrante.',                    'border', 'epic',      '/play/avatars/borders/cosmic.svg',            480, false, false, true, 53),
  ('border-diamond',        'Moldura Diamante',    'Cristalina e lendária — o ápice do estilo.',                'border', 'legendary', '/play/avatars/borders/diamond.svg',           780, false, true,  true, 54),

  -- Stickers / Adesivos (6 modelos)
  ('sticker-lightning',     'Raio Relâmpago',      'Energia pura em cada questão.',                             'sticker', 'common',    '/play/avatars/stickers/lightning.svg',       75,  false, false, true, 60),
  ('sticker-star',          'Estrela Dourada',     'Brilho especial no seu card.',                              'sticker', 'rare',      '/play/avatars/stickers/star.svg',            90,  false, false, true, 61),
  ('sticker-rocket',        'Foguete do Conhecimento', 'Aprendizado na velocidade da luz!',                     'sticker', 'rare',      '/play/avatars/stickers/rocket.svg',          160, false, false, true, 62),
  ('sticker-medal',         'Medalha do Saber',    'Honraria dos estudantes mais dedicados.',                   'sticker', 'rare',      '/play/avatars/stickers/medal.svg',           220, false, false, true, 63),
  ('sticker-trophy',        'Troféu Arena',        'Símbolo de conquistas inesquecíveis.',                      'sticker', 'epic',      '/play/avatars/stickers/trophy.svg',          340, false, false, true, 64),
  ('sticker-crown',         'Coroa do Campeão',    'Reservada aos líderes do ranking.',                         'sticker', 'legendary', '/play/avatars/stickers/crown.svg',           490, false, true,  true, 65)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.play_missions (id, type, title, description, criteria, target_count, reward_xp, reward_coins) VALUES
  ('daily-solo-1', 'daily', 'Aquecimento Diário', 'Complete 1 partida no Treino Solo hoje.', 'duel_solo_completed', 1, 45, 15),
  ('daily-challenge-1', 'daily', 'Duelo de Rivais', 'Conclua 1 desafio contra um colega hoje.', 'duel_challenge_completed', 1, 65, 25),
  ('daily-correct-5', 'daily', 'Mira Certeira', 'Acerte 5 questões hoje em qualquer modo.', 'question_correct', 5, 55, 18),
  ('daily-realtime-1', 'daily', 'Adrenalina Ao Vivo', 'Participe de 1 duelo ao vivo ou Arena da Turma.', 'duel_realtime_completed', 1, 75, 25),
  ('weekly-duels-5', 'weekly', 'Guerreiro da Semana', 'Conclua 5 partidas na semana em qualquer modo.', 'duel_completed', 5, 160, 50),
  ('weekly-solo-5', 'weekly', 'Treino Consistente', 'Complete 5 partidas no Treino Solo esta semana.', 'duel_solo_completed', 5, 140, 55),
  ('weekly-challenge-3', 'weekly', 'Semana de Combate', 'Complete 3 duelos por turno contra colegas na semana.', 'duel_challenge_completed', 3, 180, 65),
  ('weekly-correct-25', 'weekly', 'Maratona do Saber', 'Acerte 25 questões esta semana.', 'question_correct', 25, 220, 65),
  ('weekly-realtime-3', 'weekly', 'Estrela da Lousa', 'Participe de 3 batalhas Ao Vivo esta semana.', 'duel_realtime_completed', 3, 200, 70),
  ('epic-avatar-1', 'epic', 'Estilo Próprio', 'Personalize seu avatar na Loja/Estúdio.', 'avatar_customized', 1, 60, 20),
  ('epic-correct-150', 'epic', 'Sábio Imparável', 'Acumule 150 respostas corretas na jornada.', 'question_correct', 150, 600, 220),
  ('epic-duels-25', 'epic', 'Lenda do Coliseu', 'Complete 25 batalhas no Impacto Play.', 'duel_completed', 25, 700, 300)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.play_achievements (id, title, description, icon, category, criteria, required_count, reward_xp, reward_coins) VALUES
  ('ach-first-play', 'Primeiro Passo', 'Entrou na arena do Impacto Play pela primeira vez.', '🚀', 'geral', 'login', 1, 15, 10),
  ('ach-early-bird', 'Alvorada de Ouro', 'Estudou e respondeu desafios bem cedo, antes das 8h.', '🌅', 'geral', 'early_bird', 1, 45, 20),
  ('ach-night-owl', 'Voo da Coruja', 'Manteve o foco estudando após as 22h.', '🦉', 'geral', 'night_owl', 1, 45, 20),
  ('ach-weekend-study', 'Saber Não Tem Folga', 'Respondeu desafios no sábado ou domingo.', '📆', 'geral', 'weekend_study', 1, 45, 20),
  ('ach-correct-1', 'Código Quebrado', 'Acertou sua primeira questão na arena.', '🧠', 'questoes', 'question_correct', 1, 25, 10),
  ('ach-correct-5', 'Mente Focada', 'Provou seu valor acertando 5 questões no total.', '💡', 'questoes', 'question_correct', 5, 45, 20),
  ('ach-correct-10', 'Analista do Saber', 'Analisou e acertou 10 questões com precisão.', '📊', 'questoes', 'question_correct', 10, 65, 25),
  ('ach-correct-25', 'Mente Afiada', 'Alcançou 25 respostas corretas.', '🎯', 'questoes', 'question_correct', 25, 110, 45),
  ('ach-correct-50', 'Meio Caminho Andado', 'Cinquenta acertos! O conhecimento está se solidificando.', '🌟', 'questoes', 'question_correct', 50, 180, 70),
  ('ach-correct-100', 'Enciclopédia Viva', 'Incríveis 100 acertos acumulados!', '📚', 'questoes', 'question_correct', 100, 280, 110),
  ('ach-correct-200', 'Mestre da Lógica', 'Alcançou impressionantes 200 questões corretas.', '🧙‍♂️', 'questoes', 'question_correct', 200, 500, 200),
  ('ach-correct-500', 'Entidade Cósmica', '500 acertos! Sua mente transcendeu os limites do comum.', '🌌', 'questoes', 'question_correct', 500, 1000, 400),
  ('ach-math-10', 'O Pitágoras Moderno', '10 acertos em Matemática na arena.', '🧮', 'materias', 'math_correct', 10, 75, 30),
  ('ach-math-50', 'Oráculo da Equação', '50 acertos magistrais em Matemática!', '📐', 'materias', 'math_correct', 50, 260, 110),
  ('ach-port-10', 'Domínio das Palavras', '10 acertos impecáveis em Português.', '📖', 'materias', 'portuguese_correct', 10, 75, 30),
  ('ach-port-50', 'Escriba Ancestral', '50 acertos brilhantes em Português!', '✒️', 'materias', 'portuguese_correct', 50, 260, 110),
  ('ach-sci-10', 'A Química Natural', 'Desvendou o universo com 10 acertos em Ciências.', '🔬', 'materias', 'science_correct', 10, 75, 30),
  ('ach-sci-50', 'O Físico Quântico', '50 acertos em Ciências da Natureza!', '🧪', 'materias', 'science_correct', 50, 260, 110),
  ('ach-hist-10', 'Guardião do Tempo', 'Dominou o passado com 10 acertos em História.', '🏺', 'materias', 'history_correct', 10, 75, 30),
  ('ach-hist-50', 'Imperador da História', '50 acertos fulminantes em História!', '🏛️', 'materias', 'history_correct', 50, 260, 110),
  ('ach-geo-10', 'Cidadão do Mundo', 'Explorou o planeta com 10 acertos em Geografia.', '🌍', 'materias', 'geography_correct', 10, 75, 30),
  ('ach-geo-50', 'Efeito Bússola', '50 acertos formidáveis em Geografia!', '🧭', 'materias', 'geography_correct', 50, 260, 110),
  ('ach-polymath-5', 'O Polímata Vencedor', 'Acertou pelo menos 3 questões em 5 temas ou matérias distintas.', '🎓', 'materias', 'subjects_mastered', 5, 160, 70),
  ('ach-win-1', 'Primeira Vitória', 'Venceu seu primeiro duelo competitivo.', '⚔️', 'duelos', 'duel_win', 1, 50, 20),
  ('ach-win-10', 'Imbatível na Turma', 'Acumulou 10 vitórias em duelos.', '👑', 'duelos', 'duel_win', 10, 180, 70),
  ('ach-win-25', 'Mestre dos Duelos', '25 vitórias conquistadas na arena!', '🥇', 'duelos', 'duel_win', 25, 380, 150),
  ('ach-win-50', 'Imperador da Arena', '50 vitórias! Seu trono no topo da arena é inabalável.', '🌋', 'duelos', 'duel_win', 50, 750, 300),
  ('ach-duels-1', 'Primeiro Combate', 'Completou sua primeira partida na arena.', '🥊', 'duelos', 'duel_completed', 1, 35, 15),
  ('ach-duels-5', 'Gladiador em Ascensão', 'Disputou 5 partidas no Impacto Play.', '🛡️', 'duelos', 'duel_completed', 5, 95, 40),
  ('ach-duels-20', 'Coliseu Pessoal', '20 partidas concluídas. Seu nome já ressoa na arena!', '🏟️', 'duelos', 'duel_completed', 20, 240, 95),
  ('ach-duels-50', 'Veterano da Arena', '50 batalhas de conhecimento concluídas!', '🔱', 'duelos', 'duel_completed', 50, 520, 210),
  ('ach-solo-1', 'Lobo Solitário', 'Completou seu primeiro Desafio Solo adaptativo.', '🎮', 'duelos', 'duel_solo_completed', 1, 30, 15),
  ('ach-solo-10', 'Solitário Implacável', '10 Treinos Solo concluídos com foco total.', '🧘', 'duelos', 'duel_solo_completed', 10, 120, 50),
  ('ach-solo-50', 'Mestre das Sombras', '50 Treinos Solo concluídos. Disciplina pura!', '🌑', 'duelos', 'duel_solo_completed', 50, 400, 160),
  ('ach-chal-1', 'O Desafiador', 'Enfrentou um colega em seu primeiro Duelo 1v1 por Turno.', '⚔️', 'duelos', 'duel_challenge_completed', 1, 45, 20),
  ('ach-chal-10', 'Caçador de Rivais', '10 desafios por turno contra colegas concluídos!', '💀', 'duelos', 'duel_challenge_completed', 10, 180, 75),
  ('ach-rt-1', 'Iniciante Ao Vivo', 'Participou da sua primeira Sala Ao Vivo ou Kahoot da Turma.', '📺', 'duelos', 'duel_realtime_completed', 1, 55, 25),
  ('ach-rt-5', 'Combatente Ao Vivo', '5 batalhas ao vivo disputadas em tempo real.', '🔴', 'duelos', 'duel_realtime_completed', 5, 150, 60),
  ('ach-rt-20', 'Gladiador Digital', '20 batalhas ao vivo! Reflexos de campeão.', '⚡', 'duelos', 'duel_realtime_completed', 20, 360, 150),
  ('ach-lvl-2', 'Primeira Evolução', 'Atingiu o Nível 2 no Impacto Play.', '🌱', 'nivel', 'level', 2, 30, 15),
  ('ach-lvl-5', 'Avanço de Tier', 'Nível 5 alcançado! Você deixou de ser iniciante.', '🥉', 'nivel', 'level', 5, 70, 35),
  ('ach-lvl-10', 'Status de Veterano', 'Nível 10! Seu nome já se destaca na escola.', '🥈', 'nivel', 'level', 10, 150, 70),
  ('ach-lvl-20', 'Potencial Desbloqueado', 'Chegou ao Nível 20! Evolução imparável.', '💎', 'nivel', 'level', 20, 320, 140),
  ('ach-lvl-50', 'Herdeiro do Status', 'Alcançou o esplendor do Nível 50!', '💥', 'nivel', 'level', 50, 800, 380),
  ('ach-xp-1000', 'O Primeiro Milênio', 'Acumulou 1.000 XP no Impacto Play.', '☄️', 'xp', 'xp', 1000, 70, 35),
  ('ach-xp-5000', 'Alta Voltagem', 'Alcançou impressionantes 5.000 XP de jornada.', '✨', 'xp', 'xp', 5000, 180, 85),
  ('ach-xp-10000', 'Titã do Conhecimento', '10.000 XP! Você é referência entre os estudantes.', '🔮', 'xp', 'xp', 10000, 360, 170),
  ('ach-xp-50000', 'O Supremo', '50.000 XP! Marca lendária para poucos escolhidos.', '👑', 'xp', 'xp', 50000, 1000, 450),
  ('ach-coins-200', 'Primeiro Tesouro', 'Acumulou 400 moedas em caixa jogando na arena.', '🪙', 'moedas', 'coins', 400, 40, 0),
  ('ach-coins-500', 'Cofre Cheio', 'Manteve 800 moedas guardadas para itens épicos.', '💰', 'moedas', 'coins', 800, 80, 0),
  ('ach-coins-1000', 'Riqueza Contida', 'Alcançou 1.500 moedas simultâneas em conta!', '🐷', 'moedas', 'coins', 1500, 160, 0),
  ('ach-coins-3000', 'Banqueiro da Arena', 'Incríveis 3.500 moedas acumuladas!', '🏦', 'moedas', 'coins', 3500, 350, 0),
  ('ach-streak-2', 'A Chama se Acende', 'Manteve o foco por 2 dias seguidos.', '🕯️', 'streak', 'streak', 2, 30, 15),
  ('ach-streak-3', 'Pegando Ritmo', 'Estudou e jogou por 3 dias seguidos.', '🔥', 'streak', 'streak', 3, 50, 20),
  ('ach-streak-7', 'Semana Invicta', 'Manteve sequência de 7 dias consecutivos!', '💎', 'streak', 'streak', 7, 140, 55),
  ('ach-streak-15', 'Ritmo Implacável', '15 dias seguidos estudando e competindo!', '⚡', 'streak', 'streak', 15, 280, 110),
  ('ach-streak-30', 'Hábito Cristalizado', '30 dias seguidos de ofensiva! Disciplina absoluta.', '🏆', 'streak', 'streak', 30, 600, 250),
  ('ach-avatar', 'Identidade Visual', 'Personalizou sua Capivara no estúdio após entrar em combate ou comprar um item.', '🎭', 'avatar', 'avatar_customized', 1, 20, 10),
  ('ach-item-buy-1', 'O Primeiro Luxo', 'Comprou seu primeiro item na Loja de Capivaras.', '🛍️', 'avatar', 'items_purchased', 1, 35, 15),
  ('ach-items-5', 'Guarda-Roupa Premium', 'Desbloqueou 5 novos itens além dos iniciais na Loja de Capivaras.', '👕', 'avatar', 'items_owned', 5, 80, 35),
  ('ach-items-12', 'Museu Pessoal', 'Possui 12 novos itens desbloqueados no seu estúdio!', '🏺', 'avatar', 'items_owned', 12, 220, 90),
  ('ach-full-avatar', 'Obra de Arte', 'Equipou Capivara, Fundo e Borda personalizados juntos.', '🎨', 'avatar', 'full_avatar', 1, 45, 20),
  ('ach-stickers-1', 'Grafite Digital', 'Equipou pelo menos 1 sticker estiloso no avatar.', '✨', 'avatar', 'stickers_equipped', 1, 30, 15),
  ('ach-rare-item', 'Gosto Elevado', 'Desbloqueou um item Raro ou superior na Loja.', '💠', 'avatar', 'rare_item', 1, 100, 0),
  ('ach-legendary-item', 'Cintilante', 'Conquistou um item Lendário na Loja de Capivaras!', '🌟', 'avatar', 'legendary_item', 1, 280, 0),
  ('ach-missions-1', 'Missão Dada...', '...é missão cumprida! Resgatou sua primeira missão.', '🎯', 'missoes', 'missions_completed', 1, 40, 15),
  ('ach-missions-5', 'Primeiras Caçadas', 'Concluiu 5 missões na arena.', '🏹', 'missoes', 'missions_completed', 5, 90, 35),
  ('ach-missions-10', 'Caçador Experiente', '10 missões completadas e resgatadas!', '♟️', 'missoes', 'missions_completed', 10, 180, 75),
  ('ach-missions-25', 'Mestre das Missões', '25 missões concluídas! Dedicação exemplar.', '🦸', 'missoes', 'missions_completed', 25, 400, 160),
  ('ach-mission-epic', 'Glória Épica', 'Completou sua primeira missão Épica!', '🌋', 'missoes', 'epic_mission', 1, 260, 110),
  ('ach-rank-10', 'No Topo da Pirâmide', 'Entrou no Top 10 do Ranking Escolar (mín. 3 partidas, 300 XP e 10 competidores ativos).', '🏔️', 'ranking', 'ranking_position', 1, 100, 40),
  ('ach-rank-3', 'Pódio Escolar', 'Alcançou o Top 3 do Ranking Escolar (mín. 5 partidas, 600 XP e 10 competidores ativos).', '🥉', 'ranking', 'ranking_top3', 1, 200, 85),
  ('ach-rank-1', 'Trono Incontestado', 'Alcançou o 1º LUGAR no Ranking (mín. 10 partidas, 1.200 XP e 10 competidores ativos).', '👑', 'ranking', 'ranking_first', 1, 400, 180),
  ('ach-all-30', 'Colecionador de Elite', 'Desbloqueou 30 conquistas diferentes no Impacto Play.', '🎖️', 'supremo', 'all_achievements', 30, 600, 250),
  ('ach-all-60', 'IMPACTO ABSOLUTO', 'Desbloqueou 60 conquistas! Nome imortal no Hall da Fama.', '🏆', 'supremo', 'all_achievements', 60, 1800, 800)
ON CONFLICT (id) DO NOTHING;
