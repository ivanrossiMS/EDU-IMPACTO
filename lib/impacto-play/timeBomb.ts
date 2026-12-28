export type TimeBombStatus = 'idle' | 'active' | 'detonated' | 'failed'

export interface TimeBombState {
  status: TimeBombStatus
  hits: number
  target: 3
  bonusPoints: 300
}

export const TIME_BOMB_TARGET = 3 as const
export const TIME_BOMB_BONUS_POINTS = 300 as const

export function createInitialTimeBombState(): TimeBombState {
  return {
    status: 'idle',
    hits: 0,
    target: TIME_BOMB_TARGET,
    bonusPoints: TIME_BOMB_BONUS_POINTS,
  }
}

export function normalizeTimeBombState(raw: unknown): TimeBombState {
  const def = createInitialTimeBombState()
  if (!raw || typeof raw !== 'object') return def
  const r = raw as Record<string, unknown>
  const status: TimeBombStatus =
    r.status === 'active' || r.status === 'detonated' || r.status === 'failed'
      ? r.status
      : 'idle'
  const hits = Math.max(0, Math.min(TIME_BOMB_TARGET, Math.round(Number(r.hits || 0))))
  return {
    status,
    hits,
    target: TIME_BOMB_TARGET,
    bonusPoints: TIME_BOMB_BONUS_POINTS,
  }
}

export function activateTimeBomb(params: {
  state: TimeBombState
  remainingQuestions: number
}): { ok: true; nextState: TimeBombState } | { ok: false; error: string } {
  const { state, remainingQuestions } = params
  if (state.status !== 'idle') {
    return {
      ok: false,
      error: 'A Bomba Relógio já foi ativada nesta partida.',
    }
  }
  if (remainingQuestions < TIME_BOMB_TARGET) {
    return {
      ok: false,
      error: 'São necessárias pelo menos 3 questões restantes na partida para armar a Bomba Relógio.',
    }
  }
  return {
    ok: true,
    nextState: {
      status: 'active',
      hits: 0,
      target: TIME_BOMB_TARGET,
      bonusPoints: TIME_BOMB_BONUS_POINTS,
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

  if (isCorrect && !wasSkipped) {
    const nextHits = Math.min(TIME_BOMB_TARGET, state.hits + 1)
    if (nextHits >= TIME_BOMB_TARGET) {
      return {
        nextState: {
          ...state,
          status: 'detonated',
          hits: TIME_BOMB_TARGET,
        },
        justProgressed: true,
        justDetonated: true,
        justFailed: false,
        bonusAwarded: TIME_BOMB_BONUS_POINTS,
      }
    }
    return {
      nextState: {
        ...state,
        status: 'active',
        hits: nextHits,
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
    },
    justProgressed: false,
    justDetonated: false,
    justFailed: true,
    bonusAwarded: 0,
  }
}
