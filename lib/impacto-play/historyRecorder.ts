export interface RecordQuestionOutcomeInput {
  playerId: string
  questionId: string
  theme: string
  matchId?: string | null
  wasCorrect: boolean | null
  timeUsedMs?: number | null
  assisted?: boolean
  conceptTag?: string | null
}

/**
 * Persists a student's question outcome using the spaced-repetition RPC when available,
 * gracefully falling back to legacy upsert if the latest SQL migration is not yet applied.
 */
export async function recordQuestionOutcome(sb: any, input: RecordQuestionOutcomeInput): Promise<void> {
  if (!input.playerId || !input.questionId) return

  const cleanTimeMs =
    typeof input.timeUsedMs === 'number' && Number.isFinite(input.timeUsedMs)
      ? Math.max(0, Math.round(input.timeUsedMs))
      : null

  try {
    const { error } = await sb.rpc('record_play_question_outcome', {
      p_player_id: input.playerId,
      p_question_id: input.questionId,
      p_theme: input.theme || 'aleatorio',
      p_match_id: input.matchId || null,
      p_was_correct: input.wasCorrect,
      p_time_used_ms: cleanTimeMs,
      p_assisted: Boolean(input.assisted),
      p_concept_tag: input.conceptTag || null,
    })
    if (!error) return
  } catch {
    // Fallback below if RPC is not deployed yet
  }

  // Legacy fallback: preserve seen_at + was_correct without breaking older schemas
  await sb
    .from('play_student_question_history')
    .upsert(
      {
        player_id: input.playerId,
        question_id: input.questionId,
        theme: input.theme || 'aleatorio',
        match_id: input.matchId || null,
        was_correct: input.wasCorrect,
        seen_at: new Date().toISOString(),
      },
      { onConflict: 'player_id,question_id' }
    )
    .then(
      () => {},
      () => {}
    )
}
