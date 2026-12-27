-- Atualiza get_play_candidate_pool para garantir que o tema 'aleatorio' NUNCA inclua questões dos simulados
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
      (
        p_theme = 'aleatorio'
        AND q.theme <> 'simulados'
        AND q.origin <> 'simulados'
        AND q.simulado_questao_id IS NULL
      )
      OR (p_theme = 'simulados' AND (q.theme = 'simulados' OR q.origin IN ('simulados', 'manual', 'teacher')))
      OR (p_theme NOT IN ('aleatorio', 'simulados') AND q.theme = p_theme)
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
