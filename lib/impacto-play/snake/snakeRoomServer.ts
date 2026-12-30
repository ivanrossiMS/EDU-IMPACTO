import {
  SNAKE_MODES,
  SNAKE_TEAM_COLORS,
  isSnakeTimedMode,
  type SnakeGameMode,
  type SnakeLobbyPlayer,
  type SnakeLobbyState,
  type SnakeRoomConfig,
  type SnakeTeamColor,
} from '@/lib/impacto-play/snake/types'

export const SNAKE_VIRTUAL_ROOMS_KEY = 'snake_virtual_rooms_v1'
const STALE_ROOM_MAX_AGE_MS = 45 * 60 * 1000
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function normalizeSnakeTurmaName(raw?: string | null): string {
  return String(raw || '')
    .split('•')[0]
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function extractAllowedTurmasFromRoom(room: any): string[] {
  const fromCfg = Array.isArray(room?.room_config?.allowedTurmas)
    ? room.room_config.allowedTurmas.map((t: any) => String(t || '').trim()).filter(Boolean)
    : []
  if (fromCfg.length > 0) return fromCfg
  const rawTurma = String(room?.turma_nome || '').trim()
  if (!rawTurma) return []
  return rawTurma
    .split(',')
    .map(t => t.trim())
    .filter(Boolean)
}

export function doesStudentTurmaMatchRoom(studentTurma: string | undefined | null, room: any): boolean {
  const studentNorm = normalizeSnakeTurmaName(studentTurma)
  if (!studentNorm || studentNorm === 'turma nao informada') return false
  const allowed = extractAllowedTurmasFromRoom(room)
  if (allowed.length === 0) return true
  return allowed.some(t => {
    const tNorm = normalizeSnakeTurmaName(t)
    return Boolean(tNorm) && tNorm === studentNorm
  })
}

export function isSnakeRoomVisibleToActor(
  room: any,
  actor: { playerId: string; isStaff?: boolean; turma?: string }
): boolean {
  if (!room) return false
  if (actor.isStaff) return true

  const mode = (room.mode || 'arena_global') as SnakeGameMode
  const isHost = String(room.host_player_id || '') === String(actor.playerId || '')
  const invitedId = String(room.room_config?.invitedPlayerId || '').trim()

  if (mode === 'duelo_1v1' && invitedId) {
    return isHost || invitedId === String(actor.playerId || '')
  }

  if (mode === 'batalha_turmas') {
    const allowed = extractAllowedTurmasFromRoom(room)
    if (allowed.length > 0) {
      return doesStudentTurmaMatchRoom(actor.turma, room)
    }
    return !room.is_private || isHost
  }

  if (!room.is_private) return true
  if (isHost) return true
  return false
}

export function canActorJoinSnakeRoom(
  room: any,
  actor: { playerId: string; isStaff?: boolean; turma?: string }
): { allowed: boolean; reason?: string } {
  if (!room) return { allowed: false, reason: 'Sala Snake não encontrada.' }
  if (actor.isStaff) return { allowed: true }

  const mode = (room.mode || 'arena_global') as SnakeGameMode
  const isHost = String(room.host_player_id || '') === String(actor.playerId || '')
  const invitedId = String(room.room_config?.invitedPlayerId || '').trim()

  if (mode === 'duelo_1v1' && invitedId) {
    if (isHost || invitedId === String(actor.playerId || '')) {
      return { allowed: true }
    }
    return {
      allowed: false,
      reason: 'Este Duelo 1x1 é exclusivo para o jogador desafiado.',
    }
  }

  if (mode === 'batalha_turmas') {
    const allowed = extractAllowedTurmasFromRoom(room)
    if (allowed.length > 0 && !doesStudentTurmaMatchRoom(actor.turma, room)) {
      return {
        allowed: false,
        reason: `Esta Batalha de Turmas é restrita a: ${allowed.join(', ')}.`,
      }
    }
  }

  return { allowed: true }
}

export async function readSnakeRoomConfig(sb: any, roomId: string): Promise<Partial<SnakeRoomConfig> | null> {
  try {
    const { data } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', `snake_room_cfg_${roomId}`)
      .maybeSingle()
    if (!data?.valor) return null
    return typeof data.valor === 'string' ? JSON.parse(data.valor) : data.valor
  } catch {
    return null
  }
}

export async function writeSnakeRoomConfig(
  sb: any,
  roomId: string,
  cfg: Partial<SnakeRoomConfig>
): Promise<void> {
  try {
    await sb
      .from('configuracoes')
      .upsert({ chave: `snake_room_cfg_${roomId}`, valor: JSON.stringify(cfg) }, { onConflict: 'chave' })
  } catch {}
}

export async function batchAttachSnakeRoomConfigs(sb: any, rooms: any[]): Promise<any[]> {
  const missingIds = Array.from(
    new Set(
      (rooms || [])
        .filter(r => r?.id && !r.room_config)
        .map(r => `snake_room_cfg_${String(r.id)}`)
    )
  )
  if (missingIds.length === 0) return rooms

  const cfgByRoomId = new Map<string, any>()
  try {
    const { data } = await sb
      .from('configuracoes')
      .select('chave, valor')
      .in('chave', missingIds)
    for (const row of data || []) {
      const rid = String(row?.chave || '').replace('snake_room_cfg_', '')
      if (!rid || !row?.valor) continue
      try {
        cfgByRoomId.set(rid, typeof row.valor === 'string' ? JSON.parse(row.valor) : row.valor)
      } catch {}
    }
  } catch {}

  return rooms.map(r => {
    if (!r || r.room_config) return r
    const cfg = cfgByRoomId.get(String(r.id))
    return cfg ? { ...r, room_config: cfg } : r
  })
}

export function assignBalancedSnakeTeam(
  players: SnakeLobbyPlayer[],
  activeTeams: SnakeTeamColor[] = SNAKE_TEAM_COLORS
): SnakeTeamColor {
  const pool = activeTeams.length > 0 ? activeTeams : SNAKE_TEAM_COLORS
  const counts = new Map<SnakeTeamColor, number>(pool.map(t => [t, 0]))
  for (const p of players) {
    if (p.team && counts.has(p.team)) {
      counts.set(p.team, (counts.get(p.team) || 0) + 1)
    }
  }
  let bestTeam = pool[0]
  let bestCount = Infinity
  for (const t of pool) {
    const c = counts.get(t) || 0
    if (c < bestCount) {
      bestCount = c
      bestTeam = t
    }
  }
  return bestTeam
}

export async function readSnakeLobbyState(sb: any, room: any): Promise<SnakeLobbyState> {
  const roomId = String(room?.id || '')
  const mode = (room?.mode || 'arena_global') as SnakeGameMode
  const defaultTeams: SnakeTeamColor[] =
    Array.isArray(room?.room_config?.activeTeams) && room.room_config.activeTeams.length >= 2
      ? room.room_config.activeTeams
      : [...SNAKE_TEAM_COLORS]
  try {
    const { data } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', `snake_room_lobby_${roomId}`)
      .maybeSingle()
    if (data?.valor) {
      const parsed = typeof data.valor === 'string' ? JSON.parse(data.valor) : data.valor
      if (parsed && Array.isArray(parsed.players)) {
        return {
          roomId,
          mode,
          activeTeams:
            Array.isArray(parsed.activeTeams) && parsed.activeTeams.length >= 2
              ? parsed.activeTeams
              : defaultTeams,
          teamsLocked: Boolean(parsed.teamsLocked),
          players: parsed.players,
          updatedAt: Number(parsed.updatedAt || Date.now()),
        }
      }
    }
  } catch {}

  return {
    roomId,
    mode,
    activeTeams: defaultTeams,
    teamsLocked: Boolean(room?.room_config?.teamsLocked),
    players: [],
    updatedAt: Date.now(),
  }
}

export async function writeSnakeLobbyState(sb: any, state: SnakeLobbyState): Promise<void> {
  try {
    await sb
      .from('configuracoes')
      .upsert(
        { chave: `snake_room_lobby_${state.roomId}`, valor: JSON.stringify(state) },
        { onConflict: 'chave' }
      )
  } catch {}
}

export async function upsertPlayerInSnakeLobby(
  sb: any,
  room: any,
  player: Omit<SnakeLobbyPlayer, 'joinedAt'>
): Promise<SnakeLobbyState> {
  const state = await readSnakeLobbyState(sb, room)
  const existingIdx = state.players.findIndex(p => p.playerId === player.playerId)
  const isEquipes = state.mode === 'equipes'
  const preAssignedTeam = room?.room_config?.teamAssignments?.[player.playerId] as SnakeTeamColor | undefined

  if (existingIdx >= 0) {
    const prev = state.players[existingIdx]
    const nextTeam = isEquipes
      ? player.team && state.activeTeams.includes(player.team)
        ? player.team
        : prev.team && state.activeTeams.includes(prev.team)
          ? prev.team
          : preAssignedTeam && state.activeTeams.includes(preAssignedTeam)
            ? preAssignedTeam
            : assignBalancedSnakeTeam(state.players, state.activeTeams)
      : prev.team || null
    state.players[existingIdx] = {
      ...prev,
      ...player,
      team: nextTeam,
      joinedAt: prev.joinedAt,
    }
  } else {
    const nextTeam = isEquipes
      ? player.team && state.activeTeams.includes(player.team)
        ? player.team
        : preAssignedTeam && state.activeTeams.includes(preAssignedTeam)
          ? preAssignedTeam
          : assignBalancedSnakeTeam(state.players, state.activeTeams)
      : null
    state.players.push({
      ...player,
      team: nextTeam,
      ready: Boolean(player.ready),
      joinedAt: Date.now(),
    })
  }
  state.updatedAt = Date.now()
  await writeSnakeLobbyState(sb, state)
  return state
}

export interface SnakeRoomTiming {
  startedAtMs: number | null
  endsAtMs: number | null
  remainingSeconds: number
  serverNowMs: number
}

export function getRoomDurationSeconds(room: any): number {
  const mode = (room?.mode || 'arena_global') as SnakeGameMode
  if (!isSnakeTimedMode(mode)) return 0
  const modeMeta = SNAKE_MODES.find(m => m.id === mode) || SNAKE_MODES[0]
  const raw = Number(room?.duration_seconds || modeMeta.defaultDurationSec || 180)
  return Math.max(30, Math.min(3600, Number.isFinite(raw) ? raw : 180))
}

export function computeSnakeRoomTiming(room: any, nowMs = Date.now()): SnakeRoomTiming {
  const mode = (room?.mode || 'arena_global') as SnakeGameMode
  if (!isSnakeTimedMode(mode)) {
    const startedAtRaw = room?.started_at
    const parsedStart = startedAtRaw ? new Date(startedAtRaw).getTime() : NaN
    return {
      startedAtMs: Number.isFinite(parsedStart) && parsedStart > 0 ? parsedStart : null,
      endsAtMs: null,
      remainingSeconds: 0,
      serverNowMs: nowMs,
    }
  }
  const durationSec = getRoomDurationSeconds(room)
  const startedAtRaw = room?.started_at
  if (startedAtRaw) {
    const startedAtMs = new Date(startedAtRaw).getTime()
    if (Number.isFinite(startedAtMs) && startedAtMs > 0) {
      const endsAtMs = startedAtMs + durationSec * 1000
      const remainingSeconds = Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000))
      return {
        startedAtMs,
        endsAtMs,
        remainingSeconds,
        serverNowMs: nowMs,
      }
    }
  }
  return {
    startedAtMs: null,
    endsAtMs: null,
    remainingSeconds: durationSec,
    serverNowMs: nowMs,
  }
}

export function isSnakeRoomExpired(room: any, nowMs = Date.now()): boolean {
  if (!room) return true
  if (room.status === 'finished') return true
  if (room.ended_at) {
    const endedMs = new Date(room.ended_at).getTime()
    if (Number.isFinite(endedMs) && endedMs <= nowMs) return true
  }

  const mode = (room.mode || 'arena_global') as SnakeGameMode
  if (room.started_at && mode !== 'sobrevivencia') {
    const timing = computeSnakeRoomTiming(room, nowMs)
    if (timing.endsAtMs !== null && nowMs >= timing.endsAtMs) {
      return true
    }
  }

  const refTimeMs = new Date(room.started_at || room.created_at || 0).getTime()
  if (Number.isFinite(refTimeMs) && refTimeMs > 0 && nowMs - refTimeMs > STALE_ROOM_MAX_AGE_MS) {
    return true
  }

  return false
}

export function enrichSnakeRoomWithTiming<T extends Record<string, any>>(room: T, nowMs = Date.now()): T & {
  server_now_ms: number
  ends_at: string | null
  remaining_seconds: number
} {
  const timing = computeSnakeRoomTiming(room, nowMs)
  return {
    ...room,
    server_now_ms: timing.serverNowMs,
    ends_at: timing.endsAtMs ? new Date(timing.endsAtMs).toISOString() : null,
    remaining_seconds: timing.remainingSeconds,
  }
}

export async function readVirtualSnakeRooms(sb: any): Promise<any[]> {
  try {
    const { data: cfgIndex } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', SNAKE_VIRTUAL_ROOMS_KEY)
      .maybeSingle()
    if (!cfgIndex?.valor) return []
    const parsed = typeof cfgIndex.valor === 'string' ? JSON.parse(cfgIndex.valor) : cfgIndex.valor
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export async function writeVirtualSnakeRooms(sb: any, rooms: any[]): Promise<void> {
  try {
    await sb
      .from('configuracoes')
      .upsert(
        { chave: SNAKE_VIRTUAL_ROOMS_KEY, valor: JSON.stringify(rooms.slice(0, 24)) },
        { onConflict: 'chave' }
      )
  } catch {}
}

export async function closeSnakeRoomInStore(sb: any, roomId: string): Promise<void> {
  const cleanId = String(roomId || '').trim()
  if (!cleanId) return
  const nowIso = new Date().toISOString()

  if (UUID_RE.test(cleanId)) {
    try {
      await sb
        .from('play_snake_rooms')
        .update({ status: 'finished', ended_at: nowIso })
        .eq('id', cleanId)
    } catch {}
  }

  const virtualRooms = await readVirtualSnakeRooms(sb)
  if (virtualRooms.some((r: any) => String(r?.id) === cleanId)) {
    const filtered = virtualRooms.filter((r: any) => String(r?.id) !== cleanId)
    await writeVirtualSnakeRooms(sb, filtered)
  }
}

export async function pruneAndEnrichSnakeRooms(
  sb: any,
  dbRooms: any[],
  nowMs = Date.now()
): Promise<any[]> {
  const virtualRooms = await readVirtualSnakeRooms(sb)
  const seen = new Set(dbRooms.map((r: any) => String(r.id)))
  const combined = [...dbRooms, ...virtualRooms.filter((r: any) => !seen.has(String(r?.id)))]

  const expiredDbIds: string[] = []
  const activeRooms: any[] = []
  let virtualChanged = false

  for (const r of combined) {
    if (!r) continue
    if (isSnakeRoomExpired(r, nowMs)) {
      if (r.virtual || !UUID_RE.test(String(r.id || ''))) {
        virtualChanged = true
      } else if (r.status !== 'finished') {
        expiredDbIds.push(String(r.id))
      }
      continue
    }
    activeRooms.push(enrichSnakeRoomWithTiming(r, nowMs))
  }

  const hydratedRooms = await batchAttachSnakeRoomConfigs(sb, activeRooms)

  if (expiredDbIds.length > 0) {
    const nowIso = new Date(nowMs).toISOString()
    try {
      await sb
        .from('play_snake_rooms')
        .update({ status: 'finished', ended_at: nowIso })
        .in('id', expiredDbIds)
    } catch {}
  }

  if (virtualChanged || virtualRooms.some((r: any) => isSnakeRoomExpired(r, nowMs))) {
    const activeVirtual = virtualRooms.filter((r: any) => r && !isSnakeRoomExpired(r, nowMs))
    await writeVirtualSnakeRooms(sb, activeVirtual)
  }

  return hydratedRooms
}
