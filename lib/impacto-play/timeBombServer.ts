import {
  createInitialTimeBombState,
  normalizeTimeBombState,
  type TimeBombState,
} from './timeBomb'

const TIME_BOMB_FEATURE = 'match_time_bomb'

function makeTimeBombModelKey(matchId: string, playerId: string) {
  return `${String(matchId)}:${String(playerId)}`
}

export async function loadTimeBombRuntime(
  sb: any,
  matchId: string,
  playerId: string,
  fallbackConfig?: {
    target?: number
    bonusPoints?: number
    bombaRelogioTarget?: number
    bombaRelogioPoints?: number
  }
): Promise<TimeBombState> {
  if (!matchId || !playerId) return createInitialTimeBombState(fallbackConfig)
  try {
    const { data: logs } = await sb
      .from('play_ai_logs')
      .select('error_msg, created_at')
      .eq('feature', TIME_BOMB_FEATURE)
      .eq('model', makeTimeBombModelKey(matchId, playerId))
      .order('created_at', { ascending: false })
      .limit(1)

    const latest = logs?.[0]
    if (latest?.error_msg) {
      const parsed = JSON.parse(String(latest.error_msg))
      return normalizeTimeBombState(parsed, fallbackConfig)
    }
  } catch (err) {
    console.warn('[impacto-play] loadTimeBombRuntime fallback warning:', err)
  }
  return createInitialTimeBombState(fallbackConfig)
}

export async function saveTimeBombRuntime(
  sb: any,
  matchId: string,
  playerId: string,
  state: TimeBombState
): Promise<void> {
  if (!matchId || !playerId) return
  try {
    await sb.from('play_ai_logs').insert({
      feature: TIME_BOMB_FEATURE,
      model: makeTimeBombModelKey(matchId, playerId),
      success: state.status !== 'failed',
      error_msg: JSON.stringify(state),
      player_id: playerId,
    })
  } catch (err) {
    console.warn('[impacto-play] saveTimeBombRuntime fallback warning:', err)
  }
}
