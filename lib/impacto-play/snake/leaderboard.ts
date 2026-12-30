import type { SnakeEntity } from './physics'
import type { SnakeCosmeticsSelection, SnakeGameMode, SnakeSkinDef } from './types'

export interface SnakeFinalLeaderboardEntry {
  id: string
  name: string
  level: number
  mass: number
  score?: number
  kills: number
  isLocal: boolean
  isBot?: boolean
  alive?: boolean
  leftMatch?: boolean
  color: string
  turma?: string
  team?: string
}

export interface SnakeDepartedParticipant {
  id: string
  name: string
  level: number
  turma?: string
  team?: string
  skin: SnakeSkinDef
  cosmetics: SnakeCosmeticsSelection
  avatarUrl?: string
  mass: number
  kills: number
  score: number
  alive: false
  leftMatch: true
  eliminationSeq: number
}

/**
 * Converts a departed survival participant snapshot into a SnakeEntity
 * compatible with leaderboard, spectator, and final-ranking pipelines.
 */
export function toDepartedSnakeEntity(d: SnakeDepartedParticipant): SnakeEntity {
  return {
    id: d.id,
    name: d.name,
    level: d.level,
    turma: d.turma,
    team: d.team,
    isBot: false,
    isLocal: false,
    skin: d.skin,
    cosmetics: d.cosmetics,
    avatarUrl: d.avatarUrl,
    x: 0,
    y: 0,
    angle: 0,
    targetAngle: 0,
    mass: d.mass,
    alive: false,
    respawnTicks: 0,
    spawnShieldTicks: 0,
    boost: false,
    padBoostTicks: 0,
    path: [],
    gulpWave: 0,
    blinkSeed: 5,
    kills: d.kills,
    regicides: 0,
    deaths: 1,
    score: d.score,
    maxMass: d.mass,
    maxWidthScale: 1,
    multi: 1,
    multiTicks: 0,
    heldPower: null,
    activePower: null,
    powerTicks: 0,
    shieldCharges: 0,
    secondChanceArmed: false,
    phoenixArmed: false,
    frozenTicks: 0,
    eliminationSeq: d.eliminationSeq,
    leftMatch: true,
  }
}

/**
 * Sorts arena participants by mode rules.
 * In Sobrevivência, living snakes always rank ahead of eliminated/departed snakes,
 * and eliminated snakes are ordered by survival duration (later elimination ranks higher).
 */
export function sortSnakeRacers(racers: SnakeEntity[], mode: SnakeGameMode): SnakeEntity[] {
  return [...racers].sort((a, b) => {
    if (mode === 'sobrevivencia') {
      if (a.alive !== b.alive) {
        return a.alive ? -1 : 1
      }
      if (!a.alive && !b.alive) {
        const seqDiff = (b.eliminationSeq ?? 0) - (a.eliminationSeq ?? 0)
        if (seqDiff !== 0) return seqDiff
      }
      const massDiff = b.mass - a.mass
      if (massDiff !== 0) return massDiff
      return b.kills - a.kills
    }
    if (mode === 'contra_tempo') {
      const scoreDiff = b.score - a.score
      if (scoreDiff !== 0) return scoreDiff
      return b.mass - a.mass
    }
    const massDiff = b.mass - a.mass
    if (massDiff !== 0) return massDiff
    return b.kills - a.kills
  })
}

/**
 * Builds the full final leaderboard payload for all arena participants without truncating.
 */
export function buildSnakeFinalLeaderboard(
  sortedRacers: SnakeEntity[],
  localSnakeId: string
): SnakeFinalLeaderboardEntry[] {
  return sortedRacers.map(r => ({
    id: r.id,
    name: r.name,
    level: r.level,
    mass: Math.round(r.mass),
    score: Math.round(r.score),
    kills: r.kills,
    isLocal: r.id === localSnakeId,
    isBot: r.isBot,
    alive: r.alive,
    leftMatch: Boolean(r.leftMatch),
    color: r.skin.c1,
    turma: r.turma,
    team: r.team,
  }))
}
