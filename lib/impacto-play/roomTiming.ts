export const QUESTION_INTRO_ALLOWANCE_MS = 5_000
export const FREEZE_TOTAL_EXTRA_MS = 20_000
export const ROOM_ANSWER_NETWORK_GRACE_MS = 2_500

export function computeRoomRemainingSeconds(params: {
  questionStartedAt?: string | null
  timePerQuestion?: number | null
  nowMs?: number
  introOffsetMs?: number
  pausedMs?: number
  bonusMs?: number
}): number {
  const maxSeconds = Math.max(1, Number(params.timePerQuestion || 30))
  if (!params.questionStartedAt) return maxSeconds

  const startedAtMs = new Date(params.questionStartedAt).getTime()
  if (!Number.isFinite(startedAtMs)) return maxSeconds

  const nowMs = params.nowMs ?? Date.now()
  const introOffsetMs = Math.max(0, Number(params.introOffsetMs || 0))
  const pausedMs = Math.max(0, Number(params.pausedMs || 0))
  const bonusMs = Math.max(0, Number(params.bonusMs || 0))
  const rawElapsedMs = nowMs - startedAtMs - introOffsetMs - pausedMs - bonusMs
  const elapsedSec = Math.max(0, Math.floor(rawElapsedMs / 1000))
  return Math.max(0, maxSeconds - elapsedSec)
}

export function isRoomQuestionTimeExpiredServer(params: {
  questionStartedAt?: string | null
  timePerQuestion?: number | null
  nowMs?: number
  freezeUsed?: boolean
  freezeExtraMs?: number
  passiveExtraMs?: number
  powerAnimationPausedMs?: number
  introAllowanceMs?: number
  graceMs?: number
}): boolean {
  if (!params.questionStartedAt) return false

  const startedAtMs = new Date(params.questionStartedAt).getTime()
  if (!Number.isFinite(startedAtMs)) return false

  const baseMs = Math.max(1, Number(params.timePerQuestion || 30)) * 1000
  const introMs = Math.max(0, Number(params.introAllowanceMs ?? QUESTION_INTRO_ALLOWANCE_MS))
  const freezeExtraMs = params.freezeUsed
    ? Math.max(0, Number(params.freezeExtraMs ?? FREEZE_TOTAL_EXTRA_MS))
    : 0
  const passiveExtraMs = Math.max(0, Number(params.passiveExtraMs || 0))
  const powerAnimMs = Math.max(0, Number(params.powerAnimationPausedMs || 0))
  const graceMs = Math.max(0, Number(params.graceMs ?? ROOM_ANSWER_NETWORK_GRACE_MS))
  const elapsedMs = (params.nowMs ?? Date.now()) - startedAtMs

  return elapsedMs > baseMs + introMs + freezeExtraMs + passiveExtraMs + powerAnimMs + graceMs
}
