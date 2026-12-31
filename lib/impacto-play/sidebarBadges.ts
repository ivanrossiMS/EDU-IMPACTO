import {
  getCachedMissionsCatalog,
  selectActiveMissionsForPeriod,
} from './achievementsEngine'
import { getMissionProgressState } from './missionUtils'
import { loadPlayerPassivesBatch } from './passivePowersServer'
import { capEquippedStickers, type ImpactoPlayConfig } from './playConfig'
import { getImpactoPlayConfig } from './playConfigServer'
import { loadMatchPowerConfigsBatch } from './powerConfig'
import { sanitizeRoomForClient } from './roomBalancing'
import { getPeriodKey, type PlayActorContext } from './serverAuth'
import { isSnakeRoomVisibleToActor, pruneAndEnrichSnakeRooms } from './snake/snakeRoomServer'
import { listVisibleGeoRooms } from './geoguess/storageServer'

const WAITING_ROOM_TTL_MS = 45 * 60 * 1000
const ACTIVE_ROOM_TTL_MS = 2 * 60 * 60 * 1000
const STAFF_ACTIVE_ROOM_TTL_MS = 3 * 60 * 60 * 1000
const CLEANUP_THROTTLE_MS = 60 * 1000

const gBadges = globalThis as unknown as {
  __impactoPlayLastRoomCleanupAt?: number
}

export interface PlaySidebarBadgeCounts {
  openRoomsCount: number
  openSnakeRoomsCount?: number
  openGeoGuessRoomsCount?: number
  pendingDuelsCount: number
  claimableMissionsCount: number
  claimableSnakeMissionsCount?: number
  claimableGeoGuessMissionsCount?: number
  totalPendingCount: number
}

export function triggerStaleWaitingRoomCleanup(sb: any): void {
  const now = Date.now()
  if (gBadges.__impactoPlayLastRoomCleanupAt && now - gBadges.__impactoPlayLastRoomCleanupAt < CLEANUP_THROTTLE_MS) {
    return
  }
  gBadges.__impactoPlayLastRoomCleanupAt = now
  const fortyFiveMinAgo = new Date(now - WAITING_ROOM_TTL_MS).toISOString()
  void sb
    .from('play_live_rooms')
    .delete()
    .eq('status', 'waiting')
    .lt('created_at', fortyFiveMinAgo)
    .then(() => undefined, () => undefined)
}

function getMaxPlayersForMode(mode: string): number {
  if (mode === 'classroom') return 150
  if (mode === '2v2') return 4
  return 2
}

export async function getVisibleLiveRoomsForActor(
  sb: any,
  actor: PlayActorContext,
  options?: { includePowerConfig?: boolean; limit?: number }
): Promise<any[]> {
  triggerStaleWaitingRoomCleanup(sb)

  const now = Date.now()
  const waitingCutoffMs = now - WAITING_ROOM_TTL_MS
  const activeCutoffIso = new Date(
    now - (actor.isStaff ? STAFF_ACTIVE_ROOM_TTL_MS : ACTIVE_ROOM_TTL_MS)
  ).toISOString()

  const { data: rawRooms } = await sb
    .from('play_live_rooms')
    .select('*')
    .neq('status', 'finished')
    .gte('created_at', activeCutoffIso)
    .order('created_at', { ascending: false })
    .limit(options?.limit ?? 30)

  const freshRooms = (rawRooms || []).filter((r: any) => {
    const createdMs = r.created_at ? new Date(r.created_at).getTime() : now
    if (r.status === 'waiting') {
      return createdMs >= waitingCutoffMs
    }
    return true
  })

  const privacyFiltered = freshRooms.filter(
    (r: any) => !r.is_private || r.host_player_id === actor.playerId
  )

  if (privacyFiltered.length === 0) return []

  const roomIds = privacyFiltered.map((r: any) => r.id)
  const [{ data: players }, powerConfigs, cfg] = await Promise.all([
    sb
      .from('play_live_players')
      .select('room_id, player_id, player_name, level, avatar_compose, is_ready, has_forfeit')
      .in('room_id', roomIds),
    options?.includePowerConfig
      ? loadMatchPowerConfigsBatch(sb, privacyFiltered)
      : Promise.resolve(new Map()),
    getImpactoPlayConfig(),
  ])

  const nonClassroomPlayerIds: string[] = Array.from(
    new Set(
      (players || [])
        .filter((p: any) => {
          const rm = privacyFiltered.find((r: any) => r.id === p.room_id)
          return rm && rm.mode !== 'classroom' && p.avatar_compose?.passivePowers === undefined && p.player_id
        })
        .map((p: any) => String(p.player_id))
    )
  )
  const fallbackPassivesMap =
    nonClassroomPlayerIds.length > 0
      ? await loadPlayerPassivesBatch(sb, nonClassroomPlayerIds, {
          passivePowersEnabled: cfg.rules.passivePowersEnabled,
          maxActive: cfg.rules.maxActivePassivePowers,
        })
      : new Map()

  const roomModeById = new Map<string, string>(privacyFiltered.map((r: any) => [String(r.id), String(r.mode || '1v1')]))

  const playerMap: Record<string, any[]> = {}
  for (const p of players || []) {
    if (!playerMap[p.room_id]) playerMap[p.room_id] = []
    const rmMode = roomModeById.get(String(p.room_id)) || '1v1'
    const normalizedPlayer =
      p.avatar_compose && typeof p.avatar_compose === 'object'
        ? {
            ...p,
            avatar_compose: {
              ...p.avatar_compose,
              stickerUrls: capEquippedStickers(
                p.avatar_compose.stickerUrls,
                cfg.rules.maxEquippedStickers
              ),
              passivePowers:
                rmMode === 'classroom'
                  ? []
                  : Array.isArray(p.avatar_compose.passivePowers)
                    ? p.avatar_compose.passivePowers
                    : fallbackPassivesMap.get(String(p.player_id)) || [],
            },
          }
        : p
    playerMap[p.room_id].push(normalizedPlayer)
  }

  const visible: any[] = []
  for (const r of privacyFiltered) {
    const roomPlayers = playerMap[r.id] || []
    const myEntry = roomPlayers.find((p: any) => String(p.player_id) === String(actor.playerId))
    const isActiveParticipant = Boolean(myEntry && !myEntry.has_forfeit)
    const isHost = r.host_player_id === actor.playerId

    if (!actor.isStaff) {
      if (r.status !== 'waiting') {
        const isJoinableClassroom = r.mode === 'classroom' && !r.is_private
        if (!isJoinableClassroom && !isActiveParticipant && !isHost) {
          continue
        }
      }
    }

    const pCfg = options?.includePowerConfig ? powerConfigs.get(String(r.id)) : null
    const maxPlayers = getMaxPlayersForMode(r.mode)
    const sanitized = sanitizeRoomForClient({
      ...r,
      isHost,
      isParticipant: isActiveParticipant,
      isFull: roomPlayers.length >= maxPlayers,
      ...(options?.includePowerConfig
        ? {
            powers_enabled: pCfg?.powersEnabled ?? true,
            allowed_powers: pCfg?.allowedPowers,
          }
        : {}),
      players: roomPlayers.map(({ has_forfeit: _hf, ...rest }: any) => rest),
      playerCount: roomPlayers.length,
    })

    visible.push(sanitized)
  }

  return visible
}

export function isLiveRoomActionableForActor(
  room: any,
  actor: PlayActorContext,
  cfg: ImpactoPlayConfig
): boolean {
  if (actor.isStaff) {
    return room.status !== 'finished'
  }
  if (actor.isGuardianReadOnly) {
    return false
  }
  const isParticipantOrHost = Boolean(room.isParticipant || room.isHost)
  if (!cfg.rules.liveRoomsJoinEnabled && !isParticipantOrHost) {
    return false
  }
  if (isParticipantOrHost) return true
  if (room.mode === 'classroom') return !room.isFull
  return room.status === 'waiting' && !room.isFull
}

export function isDuelPendingForPlayer(duel: any, playerId: string): boolean {
  if (!duel || duel.mode !== 'challenge') return false
  if (['completed', 'declined', 'expired', 'cancelled'].includes(duel.status)) return false
  if (duel.challenger_id === playerId) return !duel.challenger_turn_completed
  if (duel.challenged_id === playerId) return !duel.challenged_turn_completed
  return false
}

export async function getPlaySidebarBadgeCounts(
  sb: any,
  actor: PlayActorContext,
  options?: {
    cfg?: ImpactoPlayConfig
    visibleRooms?: any[]
    missions?: any[]
    studentMissions?: any[]
  }
): Promise<PlaySidebarBadgeCounts & { guardianDisabledByAdmin: boolean }> {
  const cfg = options?.cfg || (await getImpactoPlayConfig())

  if ((actor.isGuardianUser || actor.isGuardianReadOnly) && !cfg.rules.guardianAccessEnabled) {
    return {
      openRoomsCount: 0,
      pendingDuelsCount: 0,
      claimableMissionsCount: 0,
      totalPendingCount: 0,
      guardianDisabledByAdmin: true,
    }
  }

  if (actor.isStaff) {
    const [rooms, snakeRoomsRes, geoRooms] = await Promise.all([
      options?.visibleRooms ? Promise.resolve(options.visibleRooms) : getVisibleLiveRoomsForActor(sb, actor),
      sb
        .from('play_snake_rooms')
        .select('id, status')
        .in('status', ['waiting', 'playing'])
        .limit(30)
        .then((r: any) => r, () => ({ data: [] })),
      listVisibleGeoRooms(sb, actor).catch(() => []),
    ])
    const openRoomsCount = rooms.filter(r => isLiveRoomActionableForActor(r, actor, cfg)).length
    const openSnakeRoomsCount = Array.isArray(snakeRoomsRes?.data) ? snakeRoomsRes.data.length : 0
    const openGeoGuessRoomsCount = Array.isArray(geoRooms) ? geoRooms.length : 0
    return {
      openRoomsCount,
      openSnakeRoomsCount,
      openGeoGuessRoomsCount,
      pendingDuelsCount: 0,
      claimableMissionsCount: 0,
      claimableSnakeMissionsCount: 0,
      claimableGeoGuessMissionsCount: 0,
      totalPendingCount: openRoomsCount,
      guardianDisabledByAdmin: false,
    }
  }

  const [rooms, duelsRes, missionsCatalog, studentMissionsRes, snakeRoomsRes, geoRooms] = await Promise.all([
    options?.visibleRooms ? Promise.resolve(options.visibleRooms) : getVisibleLiveRoomsForActor(sb, actor),
    sb
      .from('play_duels')
      .select('id, mode, status, challenger_id, challenged_id, challenger_turn_completed, challenged_turn_completed')
      .eq('mode', 'challenge')
      .in('status', ['pending', 'active'])
      .or(`challenger_id.eq."${actor.playerId}",challenged_id.eq."${actor.playerId}"`),
    options?.missions ? Promise.resolve(options.missions) : getCachedMissionsCatalog(sb),
    options?.studentMissions
      ? Promise.resolve({ data: options.studentMissions })
      : sb
          .from('play_student_missions')
          .select('mission_id, period_key, current_count, completed_at, claimed_at')
          .eq('player_id', actor.playerId),
    sb
      .from('play_snake_rooms')
      .select('*')
      .in('status', ['waiting', 'playing'])
      .order('created_at', { ascending: false })
      .limit(24)
      .then((r: any) => r, () => ({ data: [] })),
    listVisibleGeoRooms(sb, actor).catch(() => []),
  ])

  const openRoomsCount = rooms.filter(r => isLiveRoomActionableForActor(r, actor, cfg)).length
  const enrichedSnakeRooms = await pruneAndEnrichSnakeRooms(
    sb,
    Array.isArray(snakeRoomsRes?.data) ? snakeRoomsRes.data : []
  )
  const openSnakeRoomsCount = enrichedSnakeRooms.filter(r => isSnakeRoomVisibleToActor(r, actor)).length
  const openGeoGuessRoomsCount = Array.isArray(geoRooms) ? geoRooms.length : 0
  const pendingDuelsCount = (duelsRes?.data || []).filter((d: any) =>
    isDuelPendingForPlayer(d, actor.playerId)
  ).length

  const studentMissions = studentMissionsRes?.data || []
  const effectiveMissions = options?.missions
    ? options.missions
    : selectActiveMissionsForPeriod(missionsCatalog || [])
  let claimableMissionsCount = 0
  let claimableSnakeMissionsCount = 0
  let claimableGeoGuessMissionsCount = 0
  for (const m of effectiveMissions) {
    if (m.is_active === false) continue
    const pKey = getPeriodKey(m.type)
    const prog = studentMissions.find(
      (sm: any) => sm.mission_id === m.id && sm.period_key === pKey
    )
    if (!prog || prog.claimed_at) continue
    const state = getMissionProgressState({
      current_count: prog.current_count,
      target_count: m.target_count,
      completed_at: prog.completed_at,
      claimed_at: prog.claimed_at,
    })
    if (state.claimable) {
      claimableMissionsCount++
      if (m.game_id === 'snake' || m.game_id === 'global') {
        claimableSnakeMissionsCount++
      }
      if (m.game_id === 'geoguess' || m.game_id === 'global') {
        claimableGeoGuessMissionsCount++
      }
    }
  }

  const totalPendingCount = openRoomsCount + pendingDuelsCount + claimableMissionsCount
  return {
    openRoomsCount,
    openSnakeRoomsCount,
    openGeoGuessRoomsCount,
    pendingDuelsCount,
    claimableMissionsCount,
    claimableSnakeMissionsCount,
    claimableGeoGuessMissionsCount,
    totalPendingCount,
    guardianDisabledByAdmin: false,
  }
}
