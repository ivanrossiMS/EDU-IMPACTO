import { POWER_EFFECT_BOUNDS } from './powerEffects'

export type TimeBombStatus = 'idle' | 'active' | 'detonated' | 'failed'

export interface TimeBombState {
  status: TimeBombStatus
  hits: number
  target: number
  bonusPoints: number
}

export const TIME_BOMB_TARGET = 3 as const
export const TIME_BOMB_BONUS_POINTS = 300 as const

function resolveTimeBombConfig(config?: {
  target?: number
  bonusPoints?: number
  bombaRelogioTarget?: number
  bombaRelogioPoints?: number
}) {
  const rawTarget = config?.target ?? config?.bombaRelogioTarget ?? TIME_BOMB_TARGET
  const rawBonus = config?.bonusPoints ?? config?.bombaRelogioPoints ?? TIME_BOMB_BONUS_POINTS
  const target = Number.isFinite(Number(rawTarget))
    ? Math.min(
        POWER_EFFECT_BOUNDS.bombaRelogioTarget.max,
        Math.max(POWER_EFFECT_BOUNDS.bombaRelogioTarget.min, Math.round(Number(rawTarget)))
      )
    : TIME_BOMB_TARGET
  const bonusPoints = Number.isFinite(Number(rawBonus))
    ? Math.min(
        POWER_EFFECT_BOUNDS.bombaRelogioPoints.max,
        Math.max(POWER_EFFECT_BOUNDS.bombaRelogioPoints.min, Math.round(Number(rawBonus)))
      )
    : TIME_BOMB_BONUS_POINTS
  return { target, bonusPoints }
}

export function createInitialTimeBombState(config?: {
  target?: number
  bonusPoints?: number
  bombaRelogioTarget?: number
  bombaRelogioPoints?: number
}): TimeBombState {
  const { target, bonusPoints } = resolveTimeBombConfig(config)
  return {
    status: 'idle',
    hits: 0,
    target,
    bonusPoints,
  }
}

export function normalizeTimeBombState(
  raw: unknown,
  fallbackConfig?: {
    target?: number
    bonusPoints?: number
    bombaRelogioTarget?: number
    bombaRelogioPoints?: number
  }
): TimeBombState {
  const def = createInitialTimeBombState(fallbackConfig)
  if (!raw || typeof raw !== 'object') return def
  const r = raw as Record<string, unknown>
  const status: TimeBombStatus =
    r.status === 'active' || r.status === 'detonated' || r.status === 'failed'
      ? r.status
      : 'idle'

  // Enquanto ociosa (idle), acompanha os valores atuais da configuração da escola
  const resolved =
    status === 'idle'
      ? resolveTimeBombConfig(fallbackConfig)
      : resolveTimeBombConfig({
          target: typeof r.target === 'number' ? r.target : def.target,
          bonusPoints: typeof r.bonusPoints === 'number' ? r.bonusPoints : def.bonusPoints,
        })

  const hits = Math.max(0, Math.min(resolved.target, Math.round(Number(r.hits || 0))))
  return {
    status,
    hits,
    target: resolved.target,
    bonusPoints: resolved.bonusPoints,
  }
}

export function activateTimeBomb(params: {
  state: TimeBombState
  remainingQuestions: number
  target?: number
  bonusPoints?: number
  bombaRelogioTarget?: number
  bombaRelogioPoints?: number
}): { ok: true; nextState: TimeBombState } | { ok: false; error: string } {
  const { state, remainingQuestions } = params
  if (state.status !== 'idle') {
    return {
      ok: false,
      error: 'A Bomba Relógio já foi ativada nesta partida.',
    }
  }
  const resolved = resolveTimeBombConfig({
    target: params.target ?? params.bombaRelogioTarget ?? state.target,
    bonusPoints: params.bonusPoints ?? params.bombaRelogioPoints ?? state.bonusPoints,
  })
  if (remainingQuestions < resolved.target) {
    return {
      ok: false,
      error: `São necessárias pelo menos ${resolved.target} questões restantes na partida para armar a Bomba Relógio.`,
    }
  }
  return {
    ok: true,
    nextState: {
      status: 'active',
      hits: 0,
      target: resolved.target,
      bonusPoints: resolved.bonusPoints,
    },
  }
}

export interface TimeBombAnswerResult {
  nextState: TimeBombState
  justProgressed: boolean
  justDetonated: boolean
  justFailed: boolean
  bonusAwarded: number
}

export function advanceTimeBombOnAnswer(params: {
  state: TimeBombState
  isCorrect: boolean
  wasSkipped: boolean
}): TimeBombAnswerResult {
  const { state, isCorrect, wasSkipped } = params
  if (state.status !== 'active') {
    return {
      nextState: state,
      justProgressed: false,
      justDetonated: false,
      justFailed: false,
      bonusAwarded: 0,
    }
  }

  const target = Math.max(1, Math.round(Number(state.target || TIME_BOMB_TARGET)))
  const bonusPoints = Math.max(0, Math.round(Number(state.bonusPoints || TIME_BOMB_BONUS_POINTS)))

  if (isCorrect && !wasSkipped) {
    const nextHits = Math.min(target, state.hits + 1)
    if (nextHits >= target) {
      return {
        nextState: {
          ...state,
          status: 'detonated',
          hits: target,
          target,
          bonusPoints,
        },
        justProgressed: true,
        justDetonated: true,
        justFailed: false,
        bonusAwarded: bonusPoints,
      }
    }
    return {
      nextState: {
        ...state,
        status: 'active',
        hits: nextHits,
        target,
        bonusPoints,
      },
      justProgressed: true,
      justDetonated: false,
      justFailed: false,
      bonusAwarded: 0,
    }
  }

  return {
    nextState: {
      ...state,
      status: 'failed',
      hits: 0,
      target,
      bonusPoints,
    },
    justProgressed: false,
    justDetonated: false,
    justFailed: true,
    bonusAwarded: 0,
  }
}
