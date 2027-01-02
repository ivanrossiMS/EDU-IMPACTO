import { turmaMatchesAllowed } from './scoring'
import { getGeoEventTimeOverrideSec } from './geoEffectsConfig'
import {
  GEOGUESS_EVENTS,
  GEOGUESS_MODES,
  roomUsesTeams,
  type GeoEventId,
  type GeoModeId,
  type GeoRematchRoomInfo,
} from './types'

export const GEO_ROOM_LIFECYCLE_LIMITS = {
  AWAY_GRACE_MS: 25_000,
  WAITING_CREATION_GRACE_MS: 60_000,
  WAITING_HEARTBEAT_TIMEOUT_MS: 90_000,
  WAITING_MAX_AGE_STUDENT_MS: 15 * 60 * 1000,
  WAITING_MAX_AGE_STAFF_MS: 45 * 60 * 1000,
  ACTIVE_IDLE_TIMEOUT_MS: 5 * 60 * 1000,
  ACTIVE_MAX_AGE_STUDENT_MS: 45 * 60 * 1000,
  ACTIVE_MAX_AGE_STAFF_MS: 90 * 60 * 1000,
  SOLO_IDLE_TIMEOUT_MS: 10 * 60 * 1000,
  SOLO_MAX_AGE_MS: 60 * 60 * 1000,
  RACE_END_GRACE_MS: 20_000,
  RACE_DISCONNECT_AUTO_FINISH_MS: 45_000,
  RACE_STALE_HEARTBEAT_FINISH_MS: 90_000,
  RACE_MAX_PAUSE_WHILE_WAITING_MS: 60_000,
  RACE_UNSTARTED_CLOCK_GRACE_MS: 60_000,
  ROUND_ABANDONED_BUFFER_SEC: 45,
  ROUND_SYNC_TIMEOUT_MS: 15_000,
  ROUND_SYNC_COUNTDOWN_MS: 2_200,
  SURVIVAL_BOT_STEP_INTERVAL_MS: 2_500,
  HEARTBEAT_WRITE_MIN_INTERVAL_MS: 15_000,
  POLL_TOUCH_MIN_INTERVAL_MS: 20_000,
} as const

export interface GeoRoomLifecycleParticipant {
  playerId: string
  playerName: string
  turma?: string
  isBot?: boolean
  isHost?: boolean
  eliminatedRound?: number | null
  roundSubmissions?: Record<string, any>
  lastSeenAt?: string | null
  awaySince?: string | null
  hasLeft?: boolean
  leftAt?: string | null
  leftReason?: 'eliminated_left' | 'voluntary_left' | null
  finalizedAt?: string | null
  raceClockStartedAt?: string | null
  raceEndsAt?: string | null
  racePauseStartedAt?: string | null
  racePausedTotalMs?: number
  raceFinishedAt?: string | null
}

export interface GeoRoomLifecycleRecord {
  id: string
  host_player_id: string
  host_name: string
  host_role: 'student' | 'teacher' | 'admin'
  mode: GeoModeId | string
  is_private: boolean
  max_players: number
  round_duration_sec: number
  status: 'waiting' | 'starting' | 'playing' | 'revealing' | 'finished'
  current_round: number
  round_started_at?: string | null
  rounds_payload?: Array<{ roundIndex: number; destinationId: string; eventId?: GeoEventId | null }>
  started_at?: string | null
  ended_at?: string | null
  created_at: string
  room_config?: {
    mode?: GeoModeId | string
    isLobbyRoom?: boolean
    openHumanCapacity?: boolean
    allowedTurmas?: string[]
    invitedPlayerId?: string | null
    invitedPlayerName?: string | null
    rematchRoomId?: string | null
    rematchCode?: string | null
    rematchGeneration?: number
    rematchCreatedByPlayerId?: string | null
    rematchCreatedByName?: string | null
    rematchCreatedAt?: string | null
    rematchSourceRoomId?: string | null
    rematchCount?: number
    rematchParticipantIds?: string[]
    rematchPreviousTeams?: Record<string, 'Equipe Azul' | 'Equipe Âmbar'>
    totalTimeSec?: number | null
    raceClockStartedAt?: string | null
    raceEndsAt?: string | null
    racePauseStartedAt?: string | null
    racePausedTotalMs?: number
    roundSync?: {
      roundIndex: number
      readyPlayerIds: string[]
      expectedPlayerIds: string[]
      barrierOpenedAt: string
      countdownStartAt: string | null
      goAt: string | null
    } | null
    nextRoundReady?: {
      roundIndex: number
      readyPlayerIds: string[]
      openedAt: string
    } | null
    stateRev?: number
    botsSimulatedToEnd?: boolean
    survivalBotAutoplay?: boolean
    survivalNextBotRoundAt?: string | null
    lastActivityAt?: string | null
    hostLastSeenAt?: string | null
    hostAwaySince?: string | null
    closedReason?: string | null
    participants?: GeoRoomLifecycleParticipant[]
    [key: string]: any
  }
}

export interface GeoRoomActorLite {
  playerId: string
  isStaff?: boolean
  turma?: string
}

function parseIsoMs(value?: string | null): number {
  if (!value) return 0
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) && ms > 0 ? ms : 0
}

export function getGlobalRaceTotalMs(room: GeoRoomLifecycleRecord): number {
  return Math.max(1000, Number(room.room_config?.totalTimeSec || room.round_duration_sec || 180) * 1000)
}

export function getParticipantRaceElapsedMs(
  p: GeoRoomLifecycleParticipant | null | undefined,
  totalMs: number,
  nowMs: number
): number {
  if (!p?.raceClockStartedAt) return 0
  if (p.raceFinishedAt) return totalMs
  const startMs = parseIsoMs(p.raceClockStartedAt)
  if (startMs <= 0) return 0
  const pauseStartMs = parseIsoMs(p.racePauseStartedAt)
  const refNow = pauseStartMs > 0 ? Math.min(nowMs, pauseStartMs) : nowMs
  const pausedMs = Math.max(0, Number(p.racePausedTotalMs || 0))
  return Math.max(0, Math.min(totalMs, refNow - startMs - pausedMs))
}

export function getParticipantRaceRemainingMs(
  p: GeoRoomLifecycleParticipant | null | undefined,
  totalMs: number,
  nowMs: number
): number {
  return Math.max(0, totalMs - getParticipantRaceElapsedMs(p, totalMs, nowMs))
}

export function isParticipantRaceExpired(
  p: GeoRoomLifecycleParticipant | null | undefined,
  totalMs: number,
  nowMs: number,
  graceMs = 0
): boolean {
  if (!p) return false
  if (p.raceFinishedAt) return true
  if (!p.raceClockStartedAt || p.racePauseStartedAt) return false
  const startMs = parseIsoMs(p.raceClockStartedAt)
  const pausedMs = Math.max(0, Number(p.racePausedTotalMs || 0))
  return startMs > 0 && nowMs - startMs - pausedMs >= totalMs + graceMs
}

export function hasUnresolvedSurvivalBotMatch(room: GeoRoomLifecycleRecord): boolean {
  if (room.mode !== 'sobrevivencia' || !room.started_at) return false
  const participants = Array.isArray(room.room_config?.participants)
    ? room.room_config.participants
    : []
  const alive = participants.filter(
    p => !p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)
  )
  return alive.length >= 2 && alive.filter(p => !p.isBot).length === 0
}

export function shouldAdvanceSurvivalBots(
  room: GeoRoomLifecycleRecord,
  nowMs = Date.now(),
  opts?: { ignoreTimer?: boolean }
): boolean {
  if (room.status !== 'playing' && room.status !== 'revealing') return false
  if (!hasUnresolvedSurvivalBotMatch(room)) return false
  if (opts?.ignoreTimer) return true
  const nextAtMs = parseIsoMs(room.room_config?.survivalNextBotRoundAt)
  return nextAtMs <= 0 || nowMs >= nextAtMs
}

export function sortGeoMatchParticipants<
  T extends {
    eliminatedRound?: number | null
    hasLeft?: boolean
    leftReason?: string | null
    totalScore?: number
    roundSubmissions?: Record<string, any>
  },
>(participants: T[], mode: GeoModeId | string): T[] {
  return [...participants].sort((a, b) => {
    if (mode === 'sobrevivencia') {
      const aAlive = !a.hasLeft && (a.eliminatedRound === null || a.eliminatedRound === undefined) ? 1 : 0
      const bAlive = !b.hasLeft && (b.eliminatedRound === null || b.eliminatedRound === undefined) ? 1 : 0
      if (aAlive !== bAlive) return bAlive - aAlive
      const aElim = a.eliminatedRound ?? -1
      const bElim = b.eliminatedRound ?? -1
      if (aElim !== bElim) return bElim - aElim
      const aVolLeft = a.hasLeft && a.leftReason === 'voluntary_left' ? 1 : 0
      const bVolLeft = b.hasLeft && b.leftReason === 'voluntary_left' ? 1 : 0
      if (aVolLeft !== bVolLeft) return aVolLeft - bVolLeft
      const scoreDiff = Number(b.totalScore || 0) - Number(a.totalScore || 0)
      if (scoreDiff !== 0) return scoreDiff
      return Object.keys(b.roundSubmissions || {}).length - Object.keys(a.roundSubmissions || {}).length
    }
    if (mode === 'corrida_global') {
      const scoreDiff = Number(b.totalScore || 0) - Number(a.totalScore || 0)
      if (scoreDiff !== 0) return scoreDiff
      const roundsDiff =
        Object.keys(b.roundSubmissions || {}).length - Object.keys(a.roundSubmissions || {}).length
      if (roundsDiff !== 0) return roundsDiff
      const aLeft = a.hasLeft ? 1 : 0
      const bLeft = b.hasLeft ? 1 : 0
      return aLeft - bLeft
    }
    return Number(b.totalScore || 0) - Number(a.totalScore || 0)
  })
}

export function syncExpiredRaceParticipants(
  room: GeoRoomLifecycleRecord,
  nowMs = Date.now()
): { mutated: boolean } {
  if (room.mode !== 'corrida_global' || room.status !== 'playing') {
    return { mutated: false }
  }
  const participants = Array.isArray(room.room_config?.participants)
    ? room.room_config.participants
    : []
  const activeHumans = participants.filter(p => !p.isBot && !p.hasLeft)
  if (activeHumans.length === 0) return { mutated: false }

  const totalMs = getGlobalRaceTotalMs(room)
  const nowIso = new Date(nowMs).toISOString()
  let mutated = false

  // Pass 1: stamp raceFinishedAt for every active human whose personal clock already expired
  for (const p of activeHumans) {
    if (!p.raceFinishedAt && isParticipantRaceExpired(p, totalMs, nowMs, 0)) {
      p.raceFinishedAt = nowIso
      p.racePauseStartedAt = null
      mutated = true
    }
  }

  const anyFinished = participants.some(
    p => !p.isBot && (Boolean(p.raceFinishedAt) || Boolean(p.hasLeft))
  )
  const startedMs = parseIsoMs(room.started_at)

  // Pass 2: prevent waiting deadlock from disconnected/away/stalled/unstarted racers
  for (const p of activeHumans) {
    if (p.raceFinishedAt) continue

    if (
      anyFinished ||
      (startedMs > 0 && nowMs - startedMs > GEO_ROOM_LIFECYCLE_LIMITS.RACE_STALE_HEARTBEAT_FINISH_MS)
    ) {
      const awayMs = parseIsoMs(p.awaySince)
      const seenMs = parseIsoMs(p.lastSeenAt)
      const awayTooLong =
        awayMs > 0 && nowMs - awayMs >= GEO_ROOM_LIFECYCLE_LIMITS.RACE_DISCONNECT_AUTO_FINISH_MS
      const staleTooLong =
        seenMs > 0 && nowMs - seenMs >= GEO_ROOM_LIFECYCLE_LIMITS.RACE_STALE_HEARTBEAT_FINISH_MS
      if (awayTooLong || staleTooLong) {
        p.raceFinishedAt = nowIso
        p.racePauseStartedAt = null
        mutated = true
        continue
      }
    }

    if (anyFinished && p.racePauseStartedAt) {
      const pauseStartMs = parseIsoMs(p.racePauseStartedAt)
      if (
        pauseStartMs > 0 &&
        nowMs - pauseStartMs >= GEO_ROOM_LIFECYCLE_LIMITS.RACE_MAX_PAUSE_WHILE_WAITING_MS
      ) {
        const deltaMs = Math.max(0, nowMs - pauseStartMs)
        p.racePausedTotalMs = Math.max(0, Number(p.racePausedTotalMs || 0)) + deltaMs
        p.racePauseStartedAt = null
        const startClockMs = parseIsoMs(p.raceClockStartedAt)
        if (startClockMs > 0) {
          p.raceEndsAt = new Date(startClockMs + totalMs + p.racePausedTotalMs).toISOString()
        }
        mutated = true
      }
    }

    if (
      anyFinished &&
      !p.raceClockStartedAt &&
      startedMs > 0 &&
      nowMs - startedMs >= GEO_ROOM_LIFECYCLE_LIMITS.RACE_UNSTARTED_CLOCK_GRACE_MS
    ) {
      p.raceClockStartedAt = nowIso
      p.raceEndsAt = new Date(nowMs + totalMs).toISOString()
      p.racePausedTotalMs = 0
      p.racePauseStartedAt = null
      mutated = true
    }
  }

  return { mutated }
}

export function isGlobalRaceRoomExpired(
  room: GeoRoomLifecycleRecord,
  nowMs: number,
  graceMs = 0
): boolean {
  if (room.mode !== 'corrida_global' || room.status !== 'playing') return false
  const totalMs = getGlobalRaceTotalMs(room)
  const participants = Array.isArray(room.room_config?.participants)
    ? room.room_config.participants
    : []
  const activeHumans = participants.filter(p => !p.isBot && !p.hasLeft)
  if (activeHumans.some(p => Boolean(p.raceClockStartedAt || p.raceFinishedAt))) {
    return (
      activeHumans.length > 0 &&
      activeHumans.every(p => isParticipantRaceExpired(p, totalMs, nowMs, graceMs))
    )
  }
  const endsAtMs = parseIsoMs(room.room_config?.raceEndsAt)
  return (
    Boolean(room.room_config?.raceClockStartedAt) &&
    !room.room_config?.racePauseStartedAt &&
    endsAtMs > 0 &&
    nowMs >= endsAtMs + graceMs
  )
}

function getLastActivityMs(room: GeoRoomLifecycleRecord): number {
  const cfg = room.room_config || {}
  const participants = Array.isArray(cfg.participants) ? cfg.participants : []
  let latest = Math.max(
    parseIsoMs(cfg.lastActivityAt),
    parseIsoMs(cfg.hostLastSeenAt),
    parseIsoMs(room.round_started_at),
    parseIsoMs(room.started_at),
    parseIsoMs(room.created_at)
  )
  for (const p of participants) {
    if (!p.isBot && !p.hasLeft) {
      const seen = parseIsoMs(p.lastSeenAt)
      if (seen > latest) latest = seen
    }
  }
  return latest
}

/**
 * Determines whether a room belongs to the multiplayer lobby ("Salas Abertas Agora").
 * Solo and Desafio Diário runs created without `isLobbyRoom: true` are never lobby rooms.
 */
export function isGeoLobbyRoom(room: GeoRoomLifecycleRecord | null | undefined): boolean {
  if (!room) return false
  if (typeof room.room_config?.isLobbyRoom === 'boolean') {
    return room.room_config.isLobbyRoom
  }
  const modeDef = GEOGUESS_MODES.find(m => m.id === room.mode)
  return Boolean(modeDef?.isMultiplayer) || room.host_role !== 'student' || room.status === 'waiting'
}

export function isParticipantCurrentlyAway(
  p: GeoRoomLifecycleParticipant | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!p) return false
  const awayMs = parseIsoMs(p.awaySince)
  return awayMs > 0 && nowMs - awayMs > GEO_ROOM_LIFECYCLE_LIMITS.AWAY_GRACE_MS
}

export function reconcileGeoRoomState(
  room: GeoRoomLifecycleRecord,
  nowMs = Date.now(),
  opts?: { skipRaceExpiryClose?: boolean }
): { shouldClose: boolean; reason: string | null; mutated: boolean } {
  if (room.status === 'finished') {
    return { shouldClose: false, reason: 'already_finished', mutated: false }
  }

  const nowIso = new Date(nowMs).toISOString()
  const isLobby = isGeoLobbyRoom(room)
  let isStaffHost = room.host_role === 'teacher' || room.host_role === 'admin'
  const createdMs = parseIsoMs(room.created_at)
  const lastActivityMs = getLastActivityMs(room)

  const closeRoom = (reason: string) => {
    room.status = 'finished'
    room.ended_at = room.ended_at || nowIso
    if (!room.room_config) room.room_config = {}
    room.room_config.closedReason = reason
    return { shouldClose: true, reason, mutated: true }
  }

  const cfg = room.room_config || {}
  const hostAwayMs = parseIsoMs(cfg.hostAwaySince)
  const hostLastSeenMs = parseIsoMs(cfg.hostLastSeenAt)

  // 1. Solo rooms (including Desafio Diário solo)
  // Do NOT close active solo games on brief 25s tab switches (AWAY_GRACE_MS); rely on idle/max-age timeouts.
  if (!isLobby) {
    if (createdMs > 0 && nowMs - createdMs > GEO_ROOM_LIFECYCLE_LIMITS.SOLO_MAX_AGE_MS) {
      return closeRoom('solo_expired')
    }
    if (lastActivityMs > 0 && nowMs - lastActivityMs > GEO_ROOM_LIFECYCLE_LIMITS.SOLO_IDLE_TIMEOUT_MS) {
      return closeRoom('solo_expired')
    }
    return { shouldClose: false, reason: null, mutated: false }
  }

  // 2. Multiplayer lobby in `waiting` state
  if (room.status === 'waiting') {
    let mutated = false
    const participants = Array.isArray(cfg.participants) ? cfg.participants : []
    const keptParticipants: GeoRoomLifecycleParticipant[] = []

    for (const p of participants) {
      if (p.isBot) {
        keptParticipants.push(p)
        continue
      }
      if (p.hasLeft) {
        mutated = true
        continue
      }
      const pAwayMs = parseIsoMs(p.awaySince)
      if (pAwayMs > 0 && nowMs - pAwayMs > GEO_ROOM_LIFECYCLE_LIMITS.AWAY_GRACE_MS) {
        mutated = true
        continue
      }
      const pSeenMs = parseIsoMs(p.lastSeenAt)
      if (pSeenMs > 0 && nowMs - pSeenMs > GEO_ROOM_LIFECYCLE_LIMITS.WAITING_HEARTBEAT_TIMEOUT_MS) {
        mutated = true
        continue
      }
      keptParticipants.push(p)
    }

    if (mutated) {
      if (!room.room_config) room.room_config = {}
      room.room_config.participants = keptParticipants
    }

    const hostEntry = keptParticipants.find(p => !p.isBot && p.playerId === room.host_player_id)
    const hostAwayExpired = hostAwayMs > 0 && nowMs - hostAwayMs > GEO_ROOM_LIFECYCLE_LIMITS.AWAY_GRACE_MS
    const hostHeartbeatExpired =
      hostLastSeenMs > 0 && nowMs - hostLastSeenMs > GEO_ROOM_LIFECYCLE_LIMITS.WAITING_HEARTBEAT_TIMEOUT_MS
    const hostMissing = !isStaffHost && !hostEntry

    // Never demote or prematurely close a staff-hosted lobby on a 25s tab switch / 90s heartbeat gap
    if (!isStaffHost && (hostAwayExpired || hostHeartbeatExpired || hostMissing)) {
      const nextHost = keptParticipants.find(p => !p.isBot && !p.hasLeft)
      if (nextHost) {
        room.host_player_id = nextHost.playerId
        room.host_name = nextHost.playerName
        room.host_role = 'student'
        isStaffHost = false
        for (const p of keptParticipants) {
          p.isHost = p.playerId === nextHost.playerId
        }
        if (!room.room_config) room.room_config = {}
        room.room_config.hostAwaySince = null
        room.room_config.hostLastSeenAt = nextHost.lastSeenAt || nowIso
        room.room_config.lastActivityAt = nowIso
        mutated = true
      } else {
        return closeRoom('host_disconnected')
      }
    }

    const remainingHumans = keptParticipants.filter(p => !p.isBot && !p.hasLeft)
    if (!isStaffHost && remainingHumans.length === 0) {
      return closeRoom('empty_lobby')
    }

    const maxWaitAge = isStaffHost
      ? GEO_ROOM_LIFECYCLE_LIMITS.WAITING_MAX_AGE_STAFF_MS
      : GEO_ROOM_LIFECYCLE_LIMITS.WAITING_MAX_AGE_STUDENT_MS
    if (createdMs > 0 && nowMs - createdMs > maxWaitAge) {
      return closeRoom('waiting_max_age')
    }

    if (
      !isStaffHost &&
      createdMs > 0 &&
      nowMs - createdMs > GEO_ROOM_LIFECYCLE_LIMITS.WAITING_CREATION_GRACE_MS &&
      lastActivityMs > 0 &&
      nowMs - lastActivityMs > GEO_ROOM_LIFECYCLE_LIMITS.WAITING_HEARTBEAT_TIMEOUT_MS
    ) {
      return closeRoom('waiting_heartbeat_timeout')
    }

    return { shouldClose: false, reason: null, mutated }
  }

  // 3. Active multiplayer match (`playing` / `revealing` / `starting`)
  if (room.mode === 'corrida_global' && !opts?.skipRaceExpiryClose) {
    if (isGlobalRaceRoomExpired(room, nowMs, GEO_ROOM_LIFECYCLE_LIMITS.RACE_END_GRACE_MS)) {
      return closeRoom('race_expired')
    }
  }

  const participants = Array.isArray(cfg.participants) ? cfg.participants : []
  const hasAnyHumanRecord = participants.some(p => !p.isBot)
  // Do NOT close an active match merely because humans briefly switched tabs (`awaySince`)
  const activeHumans = participants.filter(p => !p.isBot && !p.hasLeft)
  if (hasAnyHumanRecord && activeHumans.length === 0) {
    return closeRoom('no_active_humans')
  }

  if (lastActivityMs > 0 && nowMs - lastActivityMs > GEO_ROOM_LIFECYCLE_LIMITS.ACTIVE_IDLE_TIMEOUT_MS) {
    return closeRoom('active_idle_timeout')
  }

  const refStartMs = parseIsoMs(room.started_at) || createdMs
  const maxActiveAge = isStaffHost
    ? GEO_ROOM_LIFECYCLE_LIMITS.ACTIVE_MAX_AGE_STAFF_MS
    : GEO_ROOM_LIFECYCLE_LIMITS.ACTIVE_MAX_AGE_STUDENT_MS
  if (refStartMs > 0 && nowMs - refStartMs > maxActiveAge) {
    return closeRoom('active_max_age')
  }

  return { shouldClose: false, reason: null, mutated: false }
}

function cloneForReadCheck(room: GeoRoomLifecycleRecord): GeoRoomLifecycleRecord {
  const cfg = room.room_config || {}
  return {
    ...room,
    room_config: {
      ...cfg,
      participants: Array.isArray(cfg.participants)
        ? cfg.participants.map(p => ({ ...p }))
        : undefined,
    },
  }
}

export function isGeoRoomVisibleInLobby(
  room: GeoRoomLifecycleRecord,
  actor: GeoRoomActorLite,
  nowMs = Date.now()
): boolean {
  if (!room || room.status === 'finished') return false
  if (!isGeoLobbyRoom(room)) return false

  // Check expiry non-destructively against a shallow clone
  const probe = cloneForReadCheck(room)
  const rec = reconcileGeoRoomState(probe, nowMs)
  if (rec.shouldClose) return false

  const cfg = probe.room_config || {}
  const participants = Array.isArray(cfg.participants) ? cfg.participants : []
  const isHost = probe.host_player_id === actor.playerId
  const isInvited = Boolean(cfg.invitedPlayerId && cfg.invitedPlayerId === actor.playerId)
  const isRematchInvited = Boolean(
    Array.isArray(cfg.rematchParticipantIds) &&
      cfg.rematchParticipantIds.includes(actor.playerId)
  )
  const activeParticipant = participants.some(
    p => !p.isBot && !p.hasLeft && p.playerId === actor.playerId
  )

  if (probe.status === 'waiting') {
    const canSeePrivacy =
      Boolean(actor.isStaff) ||
      isHost ||
      isInvited ||
      isRematchInvited ||
      activeParticipant ||
      !probe.is_private
    if (!canSeePrivacy) return false

    if (
      !actor.isStaff &&
      !isHost &&
      !activeParticipant &&
      cfg.mode === 'interclasses' &&
      Array.isArray(cfg.allowedTurmas) &&
      cfg.allowedTurmas.length > 0
    ) {
      if (!turmaMatchesAllowed(String(actor.turma || ''), cfg.allowedTurmas)) {
        return false
      }
    }

    const activeHumans = participants.filter(p => !p.isBot && !p.hasLeft)
    const botCount = participants.filter(p => p.isBot).length
    const maxPlayers = Number(probe.max_players || 40)
    const isFullWithHumans =
      !cfg.openHumanCapacity && activeHumans.length >= maxPlayers && botCount === 0
    if (isFullWithHumans && !actor.isStaff && !isHost && !activeParticipant) {
      return false
    }

    return true
  }

  // Playing / revealing / starting: ONLY visible to staff, active participants, or staff host
  if (actor.isStaff) return true
  if (activeParticipant) return true
  if (isHost && probe.host_role !== 'student') return true
  return false
}

export function applyParticipantLeave(
  room: GeoRoomLifecycleRecord,
  actor: { playerId: string; isStaff?: boolean },
  nowMs = Date.now()
): {
  closed: boolean
  mutated: boolean
  checkRoundResolution: boolean
  needsSurvivalBotSimulation?: boolean
} {
  const nowIso = new Date(nowMs).toISOString()
  if (room.status === 'finished') {
    return { closed: true, mutated: false, checkRoundResolution: false }
  }

  if (!room.room_config) room.room_config = {}
  room.room_config.lastActivityAt = nowIso

  if (!isGeoLobbyRoom(room)) {
    room.status = 'finished'
    room.ended_at = room.ended_at || nowIso
    room.room_config.closedReason = 'solo_left'
    return { closed: true, mutated: true, checkRoundResolution: false }
  }

  const participants = Array.isArray(room.room_config.participants)
    ? room.room_config.participants
    : []

  if (room.status === 'waiting') {
    const nextParticipants = participants.filter(p => p.playerId !== actor.playerId)
    room.room_config.participants = nextParticipants

    const isHostLeaving = room.host_player_id === actor.playerId
    if (isHostLeaving) {
      const nextHost = nextParticipants.find(p => !p.isBot && !p.hasLeft)
      if (nextHost) {
        room.host_player_id = nextHost.playerId
        room.host_name = nextHost.playerName
        room.host_role = 'student'
        for (const p of nextParticipants) {
          p.isHost = p.playerId === nextHost.playerId
        }
        room.room_config.hostLastSeenAt = nextHost.lastSeenAt || nowIso
        room.room_config.hostAwaySince = null
      } else {
        room.status = 'finished'
        room.ended_at = room.ended_at || nowIso
        room.room_config.closedReason = 'host_left_empty'
        return { closed: true, mutated: true, checkRoundResolution: false }
      }
    }

    const remainingHumans = nextParticipants.filter(p => !p.isBot && !p.hasLeft)
    if (remainingHumans.length === 0 && room.host_role === 'student') {
      room.status = 'finished'
      room.ended_at = room.ended_at || nowIso
      room.room_config.closedReason = 'empty_lobby'
      return { closed: true, mutated: true, checkRoundResolution: false }
    }

    return { closed: false, mutated: true, checkRoundResolution: false }
  }

  // Active match (`playing` / `revealing` / `starting`)
  const leavingEntry = participants.find(p => !p.isBot && p.playerId === actor.playerId)
  if (leavingEntry) {
    leavingEntry.hasLeft = true
    leavingEntry.leftAt = nowIso
    leavingEntry.awaySince = null
    if (room.mode === 'sobrevivencia') {
      if (leavingEntry.eliminatedRound !== null && leavingEntry.eliminatedRound !== undefined) {
        leavingEntry.leftReason = 'eliminated_left'
      } else {
        leavingEntry.eliminatedRound = room.current_round
        leavingEntry.leftReason = 'voluntary_left'
      }
    } else if (room.mode === 'corrida_global') {
      leavingEntry.racePauseStartedAt = null
      leavingEntry.raceFinishedAt = leavingEntry.raceFinishedAt || nowIso
      leavingEntry.leftReason = 'voluntary_left'
    } else {
      leavingEntry.leftReason = 'voluntary_left'
    }
  }

  const activeHumans = participants.filter(p => !p.isBot && !p.hasLeft)

  // Global Race unpause: legacy room-level fallback only when participants don't track per-player clocks
  if (
    room.mode === 'corrida_global' &&
    activeHumans.length > 0 &&
    !activeHumans.some(p => Boolean(p.raceClockStartedAt)) &&
    room.room_config.racePauseStartedAt &&
    room.room_config.raceEndsAt
  ) {
    const pauseStartMs = parseIsoMs(room.room_config.racePauseStartedAt)
    const endsAtMs = parseIsoMs(room.room_config.raceEndsAt)
    if (pauseStartMs > 0 && endsAtMs > 0) {
      const deltaMs = Math.max(0, Math.min(120_000, nowMs - pauseStartMs))
      room.room_config.racePausedTotalMs = Number(room.room_config.racePausedTotalMs || 0) + deltaMs
      room.room_config.raceEndsAt = new Date(endsAtMs + deltaMs).toISOString()
    }
    room.room_config.racePauseStartedAt = null
  }

  if (activeHumans.length === 0 && (!actor.isStaff || Boolean(leavingEntry))) {
    const aliveOnExit = participants.filter(
      p => !p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)
    )
    const hasAnySubOnExit = participants.some(
      p => Object.keys(p.roundSubmissions || {}).length > 0
    )
    const needsSurvivalBotSimulation =
      room.mode === 'sobrevivencia' && aliveOnExit.length >= 2 && hasAnySubOnExit
    room.status = 'finished'
    room.ended_at = room.ended_at || nowIso
    room.room_config.closedReason = needsSurvivalBotSimulation
      ? 'survival_last_standing'
      : 'all_humans_left'
    return {
      closed: true,
      mutated: true,
      checkRoundResolution: false,
      ...(needsSurvivalBotSimulation ? { needsSurvivalBotSimulation: true } : {}),
    }
  }
  if (activeHumans.length === 0 && actor.isStaff && room.host_player_id === actor.playerId) {
    room.status = 'finished'
    room.ended_at = room.ended_at || nowIso
    room.room_config.closedReason = 'host_closed'
    return { closed: true, mutated: true, checkRoundResolution: false }
  }

  if (room.host_player_id === actor.playerId && activeHumans.length > 0) {
    const nextHost =
      activeHumans.find(p => p.eliminatedRound === null || p.eliminatedRound === undefined) ||
      activeHumans[0]
    room.host_player_id = nextHost.playerId
    room.host_name = nextHost.playerName
    room.host_role = 'student'
    for (const p of participants) {
      p.isHost = p.playerId === nextHost.playerId
    }
    room.room_config.hostLastSeenAt = nextHost.lastSeenAt || nowIso
    room.room_config.hostAwaySince = null
  }

  // Survival end-condition check when active humans remain
  if (room.mode === 'sobrevivencia') {
    const aliveAfter = participants.filter(
      p => !p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)
    )
    const aliveHumansAfter = aliveAfter.filter(p => !p.isBot)
    if (aliveAfter.length <= 1) {
      room.status = 'finished'
      room.ended_at = room.ended_at || nowIso
      room.room_config.closedReason = 'survival_last_standing'
      room.room_config.survivalBotAutoplay = false
      room.room_config.survivalNextBotRoundAt = null
      return { closed: true, mutated: true, checkRoundResolution: false }
    }
    if (aliveHumansAfter.length === 0 && aliveAfter.length >= 2) {
      room.room_config.survivalBotAutoplay = true
      room.room_config.survivalNextBotRoundAt = new Date(
        nowMs + GEO_ROOM_LIFECYCLE_LIMITS.SURVIVAL_BOT_STEP_INTERVAL_MS
      ).toISOString()
      return { closed: false, mutated: true, checkRoundResolution: false }
    }
  }

  // Global Race end-condition check when the last unfinished human leaves
  if (room.mode === 'corrida_global') {
    syncExpiredRaceParticipants(room, nowMs)
    if (activeHumans.length > 0 && isGlobalRaceRoomExpired(room, nowMs, 0)) {
      room.status = 'finished'
      room.ended_at = room.ended_at || nowIso
      room.room_config.closedReason = 'race_expired'
      return { closed: true, mutated: true, checkRoundResolution: false }
    }
  }

  if (room.status === 'playing' && room.room_config?.roundSync && !room.room_config.roundSync.countdownStartAt) {
    reconcileRoundSyncBarrier(room, nowMs)
  }

  return {
    closed: false,
    mutated: true,
    checkRoundResolution: room.status === 'playing' && room.mode !== 'corrida_global',
  }
}

export function createRoundSyncBarrier(
  roundIndex: number,
  expectedPlayerIds: string[],
  nowMs = Date.now()
): {
  roundIndex: number
  readyPlayerIds: string[]
  expectedPlayerIds: string[]
  barrierOpenedAt: string
  countdownStartAt: string | null
  goAt: string | null
} | null {
  const uniqueIds = Array.from(new Set(expectedPlayerIds.filter(Boolean)))
  if (uniqueIds.length < 2) return null
  return {
    roundIndex,
    readyPlayerIds: [],
    expectedPlayerIds: uniqueIds,
    barrierOpenedAt: new Date(nowMs).toISOString(),
    countdownStartAt: null,
    goAt: null,
  }
}

export function reconcileRoundSyncBarrier(
  room: GeoRoomLifecycleRecord,
  nowMs = Date.now()
): { mutated: boolean; released: boolean } {
  const sync = room.room_config?.roundSync
  if (room.status !== 'playing' || !sync) {
    return { mutated: false, released: false }
  }
  if (sync.countdownStartAt) {
    return { mutated: false, released: true }
  }

  const participants = Array.isArray(room.room_config?.participants)
    ? room.room_config.participants
    : []
  const aliveHumans = participants.filter(
    p => !p.isBot && !p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)
  )
  const nonAwayIds = aliveHumans
    .filter(p => !isParticipantCurrentlyAway(p, nowMs))
    .map(p => p.playerId)
  const requiredIds = nonAwayIds.length > 0 ? nonAwayIds : aliveHumans.map(p => p.playerId)
  const readySet = new Set(Array.isArray(sync.readyPlayerIds) ? sync.readyPlayerIds : [])
  const allReady = requiredIds.length === 0 || requiredIds.every(id => readySet.has(id))
  const openedMs = parseIsoMs(sync.barrierOpenedAt)
  const timedOut = openedMs > 0 && nowMs - openedMs >= GEO_ROOM_LIFECYCLE_LIMITS.ROUND_SYNC_TIMEOUT_MS

  if (!allReady && !timedOut) {
    return { mutated: false, released: false }
  }

  const countdownStartIso = new Date(nowMs).toISOString()
  const goAtMs = nowMs + GEO_ROOM_LIFECYCLE_LIMITS.ROUND_SYNC_COUNTDOWN_MS
  const goAtIso = new Date(goAtMs).toISOString()
  sync.countdownStartAt = countdownStartIso
  sync.goAt = goAtIso
  room.round_started_at = goAtIso

  if (
    room.mode === 'corrida_global' &&
    sync.roundIndex === 0 &&
    !room.room_config?.raceEndsAt
  ) {
    const totalMs = getGlobalRaceTotalMs(room)
    const endsAtIso = new Date(goAtMs + totalMs).toISOString()
    if (!room.room_config) room.room_config = {}
    room.room_config.raceClockStartedAt = goAtIso
    room.room_config.raceEndsAt = endsAtIso
    room.room_config.racePausedTotalMs = 0
    room.room_config.racePauseStartedAt = null
    for (const p of participants) {
      if (!p.isBot && !p.hasLeft) {
        p.raceClockStartedAt = goAtIso
        p.raceEndsAt = endsAtIso
        p.racePauseStartedAt = null
        p.racePausedTotalMs = 0
        p.raceFinishedAt = null
      }
    }
  }

  return { mutated: true, released: true }
}

export function shouldAutoResolveWaitingRound(
  room: GeoRoomLifecycleRecord,
  nowMs = Date.now()
): boolean {
  if (room.status !== 'playing' || room.mode === 'corrida_global') return false
  if (room.room_config?.roundSync && !room.room_config.roundSync.countdownStartAt) return false
  const participants = Array.isArray(room.room_config?.participants)
    ? room.room_config!.participants!
    : []
  const rKey = String(room.current_round)
  const aliveActiveHumans = participants.filter(
    p => !p.isBot && !p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)
  )
  if (aliveActiveHumans.length === 0) return false

  const lockedHumans = aliveActiveHumans.filter(p => Boolean(p.roundSubmissions?.[rKey]))
  const missingHumans = aliveActiveHumans.filter(p => !p.roundSubmissions?.[rKey])
  if (missingHumans.length === 0) return false

  if (lockedHumans.length > 0 && missingHumans.every(p => isParticipantCurrentlyAway(p, nowMs))) {
    return true
  }

  const roundMeta = room.rounds_payload?.[room.current_round]
  const effectiveDurationSec =
    getGeoEventTimeOverrideSec(roundMeta?.eventId, (room.room_config as any)?.eventEffects) ??
    Number(room.round_duration_sec || 60)
  const maxExtraSec = missingHumans.reduce((maxAcc, p: any) => {
    const extra = Number(p?.activeRoundPowers?.[rKey]?.tempo_extra?.extraSeconds || 0)
    return Math.max(maxAcc, Number.isFinite(extra) && extra > 0 ? extra : 0)
  }, 0)
  const roundStartMs = parseIsoMs(room.round_started_at)
  if (
    roundStartMs > 0 &&
    nowMs > roundStartMs + (effectiveDurationSec + maxExtraSec + GEO_ROOM_LIFECYCLE_LIMITS.ROUND_ABANDONED_BUFFER_SEC) * 1000
  ) {
    return true
  }

  return false
}

export function shouldAdvanceRevealingRound(
  room: GeoRoomLifecycleRecord,
  nowMs = Date.now()
): boolean {
  if (room.status !== 'revealing' || room.mode === 'corrida_global') return false
  const state = room.room_config?.nextRoundReady
  if (!state || state.roundIndex !== room.current_round) return false

  const participants = Array.isArray(room.room_config?.participants)
    ? room.room_config!.participants!
    : []
  const aliveHumans = participants.filter(
    p => !p.isBot && !p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)
  )
  if (aliveHumans.length === 0) return false

  const readySet = new Set(Array.isArray(state.readyPlayerIds) ? state.readyPlayerIds : [])
  const activeReadyCount = aliveHumans.filter(p => readySet.has(p.playerId)).length
  if (activeReadyCount === 0) return false

  const nonAwayIds = aliveHumans
    .filter(p => !isParticipantCurrentlyAway(p, nowMs))
    .map(p => p.playerId)
  const requiredIds = nonAwayIds.length > 0 ? nonAwayIds : aliveHumans.map(p => p.playerId)
  return requiredIds.every(id => readySet.has(id))
}

export function canReuseRematchRoom(
  candidate: GeoRoomLifecycleRecord | null | undefined,
  actorPlayerId: string,
  isStaff: boolean,
  nowMs = Date.now()
): {
  joinable: boolean
  isAlreadyIn: boolean
  isFull: boolean
  waitingHumans: GeoRoomLifecycleParticipant[]
} {
  if (!candidate) {
    return { joinable: false, isAlreadyIn: false, isFull: false, waitingHumans: [] }
  }
  const probe = cloneForReadCheck(candidate)
  const rec = reconcileGeoRoomState(probe, nowMs)
  if (rec.shouldClose || probe.status !== 'waiting') {
    return { joinable: false, isAlreadyIn: false, isFull: false, waitingHumans: [] }
  }
  const participants = Array.isArray(probe.room_config?.participants)
    ? probe.room_config!.participants!
    : []
  const waitingHumans = participants.filter(p => !p.isBot && !p.hasLeft)
  const isAlreadyIn =
    waitingHumans.some(p => p.playerId === actorPlayerId) ||
    probe.host_player_id === actorPlayerId
  const maxPlayers = Number(probe.max_players || 40)
  const isFull =
    !probe.room_config?.openHumanCapacity &&
    waitingHumans.length >= maxPlayers &&
    !participants.some(p => p.isBot)
  const joinable = isStaff || isAlreadyIn || !isFull
  return { joinable, isAlreadyIn, isFull, waitingHumans }
}

export function resolveRematchInvitedOpponent(
  oldRoom: GeoRoomLifecycleRecord,
  creatorPlayerId: string
): { invitedPlayerId: string | null; invitedPlayerName: string | null } {
  if (oldRoom.mode !== 'duelo_geografico' || !oldRoom.room_config?.invitedPlayerId) {
    return { invitedPlayerId: null, invitedPlayerName: null }
  }
  const participants = Array.isArray(oldRoom.room_config?.participants)
    ? oldRoom.room_config!.participants!
    : []
  const other = participants.find(p => !p.isBot && p.playerId !== creatorPlayerId)
  if (other?.playerId) {
    return {
      invitedPlayerId: other.playerId,
      invitedPlayerName: other.playerName || null,
    }
  }
  return { invitedPlayerId: null, invitedPlayerName: null }
}

export function selectParticipantTeamForJoin(params: {
  participants: Array<{ isBot?: boolean; hasLeft?: boolean; team?: string | null }>
  mode: GeoModeId | string
  teamFormat?: string | null
  teamSize?: number | null
  preferredTeam?: 'Equipe Azul' | 'Equipe Âmbar' | null
}): 'Equipe Azul' | 'Equipe Âmbar' | null {
  if (!roomUsesTeams(params.mode, params.teamFormat as any)) return null
  const active = params.participants.filter(p => !p.hasLeft)
  const teamSize = params.teamSize || null

  if (params.preferredTeam === 'Equipe Azul' || params.preferredTeam === 'Equipe Âmbar') {
    const prefHumans = active.filter(p => !p.isBot && p.team === params.preferredTeam).length
    if (!teamSize || prefHumans < teamSize) {
      return params.preferredTeam
    }
  }

  const blueHumans = active.filter(p => !p.isBot && p.team === 'Equipe Azul').length
  const amberHumans = active.filter(p => !p.isBot && p.team === 'Equipe Âmbar').length
  const blueTotal = active.filter(p => p.team === 'Equipe Azul').length
  const amberTotal = active.filter(p => p.team === 'Equipe Âmbar').length

  if (teamSize && blueTotal < teamSize && blueHumans <= amberHumans) {
    return 'Equipe Azul'
  }
  if (teamSize && amberTotal < teamSize) {
    return 'Equipe Âmbar'
  }
  return blueHumans <= amberHumans ? 'Equipe Azul' : 'Equipe Âmbar'
}

export function buildRematchRoomSummary(
  oldRoom: GeoRoomLifecycleRecord,
  rematchRoom: GeoRoomLifecycleRecord | null | undefined,
  nowMs = Date.now()
): GeoRematchRoomInfo | null {
  if (!rematchRoom) return null
  const probe = cloneForReadCheck(rematchRoom)
  const rec = reconcileGeoRoomState(probe, nowMs)
  if (rec.shouldClose || probe.status !== 'waiting') return null

  const participants = Array.isArray(probe.room_config?.participants)
    ? probe.room_config!.participants!
    : []
  const waitingHumans = participants.filter(p => !p.isBot && !p.hasLeft)
  const maxPlayers = Number(probe.max_players || 40)
  const isFull =
    !probe.room_config?.openHumanCapacity &&
    waitingHumans.length >= maxPlayers &&
    !participants.some(p => p.isBot)

  return {
    roomId: probe.id,
    code: String((probe as any).code || oldRoom.room_config?.rematchCode || ''),
    createdByPlayerId: String(
      oldRoom.room_config?.rematchCreatedByPlayerId || probe.host_player_id || ''
    ),
    createdByName: String(
      oldRoom.room_config?.rematchCreatedByName || probe.host_name || 'Explorador'
    ),
    waitingCount: waitingHumans.length,
    waitingNames: waitingHumans.map(p => p.playerName),
    isFull,
  }
}
