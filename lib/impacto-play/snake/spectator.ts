import type { SnakeEntity } from './physics'

export interface SpectatableSnakeSummary {
  id: string
  name: string
  level: number
  mass: number
  score: number
  kills: number
  isLocal: boolean
  isBot: boolean
  alive: boolean
  leftMatch?: boolean
  turma?: string
  team?: string
  turretColor: string
}

/**
 * Resolves which snake the arena camera should follow.
 * Keeps local snake when alive; otherwise respects `spectateTargetId` across
 * both remote human players and AI bots before falling back to any alive snake.
 */
export function resolveSpectateTarget(params: {
  localSnake: SnakeEntity
  spectateTargetId: string | null
  remoteSnakes: SnakeEntity[]
  bots: SnakeEntity[]
}): SnakeEntity {
  const { localSnake, spectateTargetId, remoteSnakes, bots } = params
  if (localSnake.alive) return localSnake

  const eligibleBots = bots.filter(b => !b.isClone && !b.isGoldenPinata)
  const candidates = [...remoteSnakes, ...eligibleBots]

  if (spectateTargetId) {
    const selected = candidates.find(s => s.id === spectateTargetId && s.alive)
    if (selected) return selected
  }

  return (
    remoteSnakes.find(r => r.alive) ||
    eligibleBots.find(b => b.alive) ||
    bots.find(b => b.alive) ||
    localSnake
  )
}

/**
 * Picks the previous or next alive non-local snake ID for quick camera cycling.
 */
export function pickAdjacentSpectateTargetId(
  candidates: Array<{ id: string; alive: boolean; isLocal?: boolean }>,
  currentTargetId: string | null | undefined,
  direction: 1 | -1
): string | null {
  const aliveTargets = candidates.filter(c => c.alive && !c.isLocal)
  if (aliveTargets.length === 0) return null

  const currentIdx = currentTargetId
    ? aliveTargets.findIndex(c => c.id === currentTargetId)
    : -1

  if (currentIdx < 0) {
    return direction === 1 ? aliveTargets[0].id : aliveTargets[aliveTargets.length - 1].id
  }

  const nextIdx = (currentIdx + direction + aliveTargets.length) % aliveTargets.length
  return aliveTargets[nextIdx].id
}
