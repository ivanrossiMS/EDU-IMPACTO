-- ============================================================================
-- IMPACTO PLAY — Anti-Repetição ML (Spaced Repetition), Organização por Turma
-- e Legibilidade de Enunciados/Alternativas
-- Seguro para re-execução (idempotente).
-- ============================================================================

-- ─── 1. EVOLUÇÃO DE play_question_bank ───────────────────────────────────────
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

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'play_question_bank_bloom_level_check'
  ) THEN
    ALTER TABLE public.play_question_bank
      ADD CONSTRAINT play_question_bank_bloom_level_check
      CHECK (bloom_level IS NULL OR bloom_level IN ('remember', 'understand', 'apply', 'analyze'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'play_question_bank_calibrated_difficulty_check'
  ) THEN
    ALTER TABLE public.play_question_bank
      ADD CONSTRAINT play_question_bank_calibrated_difficulty_check
      CHECK (calibrated_difficulty IS NULL OR calibrated_difficulty IN ('easy', 'medium', 'hard'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_play_qb_concept
  ON public.play_question_bank (theme, concept_tag)
  WHERE is_active = TRUE AND concept_tag IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_play_qb_grade_verified
  ON public.play_question_bank (grade_min, grade_max, grade_verified)
  WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_play_qb_concise
  ON public.play_question_bank (theme, is_concise)
  WHERE is_active = TRUE;

-- ─── 2. EVOLUÇÃO DE play_student_question_history (REPETIÇÃO ESPAÇADA) ───────
ALTER TABLE public.play_student_question_history
  ADD COLUMN IF NOT EXISTS seen_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS correct_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS wrong_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS consecutive_correct INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_time_used_ms INTEGER,
  ADD COLUMN IF NOT EXISTS next_review_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS mastered BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS concept_tag TEXT;

CREATE INDEX IF NOT EXISTS idx_play_sqh_review
  ON public.play_student_question_history (player_id, mastered, next_review_at)
  WHERE mastered = FALSE;

CREATE INDEX IF NOT EXISTS idx_play_sqh_concept_recent
  ON public.play_student_question_history (player_id, concept_tag, seen_at DESC)
  WHERE concept_tag IS NOT NULL;

-- Backfill leve para registros antigos sem next_review_at
UPDATE public.play_student_question_history
SET
  correct_count = CASE WHEN was_correct IS TRUE AND correct_count = 0 THEN 1 ELSE correct_count END,
  wrong_count = CASE WHEN was_correct IS FALSE AND wrong_count = 0 THEN 1 ELSE wrong_count END,
  consecutive_correct = CASE WHEN was_correct IS TRUE AND consecutive_correct = 0 THEN 1 ELSE consecutive_correct END,
  next_review_at = CASE
    WHEN was_correct IS TRUE THEN seen_at + INTERVAL '21 days'
    WHEN was_correct IS FALSE THEN seen_at + INTERVAL '3 days'
    ELSE seen_at + INTERVAL '2 days'
  END
WHERE next_review_at IS NULL;

-- ─── 3. RPC: REGISTRAR RESULTADO + CURVA DE REVISÃO + CALIBRAÇÃO EMPÍRICA ────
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
    player_id,
    question_id,
    theme,
    match_id,
    was_correct,
    seen_at,
    seen_count,
    correct_count,
    wrong_count,
    consecutive_correct,
    last_time_used_ms,
    next_review_at,
    mastered,
    concept_tag
  )
  VALUES (
    p_player_id,
    p_question_id,
    COALESCE(NULLIF(TRIM(p_theme), ''), 'aleatorio'),
    p_match_id,
    p_was_correct,
    NOW(),
    1,
    CASE WHEN p_was_correct IS TRUE THEN 1 ELSE 0 END,
    CASE WHEN p_was_correct IS FALSE THEN 1 ELSE 0 END,
    v_next_streak,
    p_time_used_ms,
    v_next_review,
    v_mastered,
    v_effective_concept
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

-- ─── 4. RPC: ACURÁCIA ADAPTATIVA POR TEMA (COM FALLBACK GLOBAL) ───────────────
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
      WHERE player_id = p_player_id
        AND theme = p_theme
        AND was_correct IS NOT NULL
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
    WHERE player_id = p_player_id
      AND was_correct IS NOT NULL
    ORDER BY seen_at DESC
    LIMIT p_last_n
  ) sub_g;

  RETURN COALESCE(v_global_acc, 0.5);
END;
$$;

-- ─── 5. RPC: POOL DE CANDIDATOS POR ALUNO (FIM DO LIMIT 400 GLOBAL) ───────────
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
    ON h.question_id = q.id
   AND h.player_id = p_player_id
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
