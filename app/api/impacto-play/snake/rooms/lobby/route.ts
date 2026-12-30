import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import {
  SNAKE_TEAM_COLORS,
  normalizeSnakeBotDifficulty,
  type SnakeTeamColor,
} from '@/lib/impacto-play/snake/types'
import {
  assignBalancedSnakeTeam,
  batchAttachSnakeRoomConfigs,
  canActorJoinSnakeRoom,
  enrichSnakeRoomWithTiming,
  isSnakeRoomExpired,
  readSnakeLobbyState,
  readSnakeRoomConfig,
  readVirtualSnakeRooms,
  writeSnakeLobbyState,
  writeSnakeRoomConfig,
  writeVirtualSnakeRooms,
} from '@/lib/impacto-play/snake/snakeRoomServer'

export const dynamic = 'force-dynamic'

async function loadRoomById(sb: any, roomId: string): Promise<any | null> {
  const { data } = await sb
    .from('play_snake_rooms')
    .select('*')
    .eq('id', roomId)
    .maybeSingle()
    .then((r: any) => r, () => ({ data: null }))

  let room = data
  if (!room) {
    const virtualRooms = await readVirtualSnakeRooms(sb)
    room = virtualRooms.find((r: any) => String(r?.id) === roomId) || null
  }
  if (!room) return null
  const [hydrated] = await batchAttachSnakeRoomConfigs(sb, [room])
  return hydrated || room
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const roomId = String(searchParams.get('roomId') || '').trim()
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  if (!roomId) {
    return NextResponse.json({ error: 'roomId obrigatório.' }, { status: 400 })
  }

  try {
    const sb = getAdminClient()
    const room = await loadRoomById(sb, roomId)
    if (!room || isSnakeRoomExpired(room)) {
      return NextResponse.json({ error: 'Sala não encontrada ou já encerrada.' }, { status: 404 })
    }

    const access = canActorJoinSnakeRoom(room, actor)
    if (!access.allowed) {
      return NextResponse.json({ error: access.reason || 'Acesso negado.' }, { status: 403 })
    }

    const lobbyState = await readSnakeLobbyState(sb, room)
    return NextResponse.json({
      room: enrichSnakeRoomWithTiming(room),
      lobbyState,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao carregar lobby.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  try {
    const body = await request.json().catch(() => ({}))
    const roomId = String(body?.roomId || '').trim()
    const action = String(body?.action || '').trim()
    if (!roomId || !action) {
      return NextResponse.json({ error: 'roomId e action obrigatórios.' }, { status: 400 })
    }

    const sb = getAdminClient()
    const room = await loadRoomById(sb, roomId)
    if (!room || isSnakeRoomExpired(room)) {
      return NextResponse.json({ error: 'Sala não encontrada ou encerrada.' }, { status: 404 })
    }

    const access = canActorJoinSnakeRoom(room, actor)
    if (!access.allowed) {
      return NextResponse.json({ error: access.reason || 'Acesso negado.' }, { status: 403 })
    }

    const isHost = String(room.host_player_id || '') === String(actor.playerId || '') || actor.isStaff
    const state = await readSnakeLobbyState(sb, room)

    if (action === 'switch_team') {
      const targetPlayerId = String(body?.targetPlayerId || actor.playerId).trim()
      const nextTeam = String(body?.team || '') as SnakeTeamColor
      if (!SNAKE_TEAM_COLORS.includes(nextTeam) || !state.activeTeams.includes(nextTeam)) {
        return NextResponse.json({ error: 'Cor de time inválida ou desativada.' }, { status: 400 })
      }
      if (targetPlayerId !== actor.playerId && !isHost) {
        return NextResponse.json({ error: 'Apenas o host pode mover outros jogadores.' }, { status: 403 })
      }
      if (state.teamsLocked && !isHost) {
        return NextResponse.json({ error: 'O host travou a troca de times.' }, { status: 403 })
      }

      const idx = state.players.findIndex(p => p.playerId === targetPlayerId)
      if (idx >= 0) {
        state.players[idx] = { ...state.players[idx], team: nextTeam }
        state.updatedAt = Date.now()
        await writeSnakeLobbyState(sb, state)
      }
      return NextResponse.json({ lobbyState: state })
    }

    if (action === 'set_active_teams') {
      if (!isHost) {
        return NextResponse.json({ error: 'Apenas o host pode alterar as cores ativas.' }, { status: 403 })
      }
      const rawTeams = Array.isArray(body?.activeTeams) ? body.activeTeams : []
      const cleanTeams = Array.from(
        new Set(rawTeams.filter((t: any): t is SnakeTeamColor => SNAKE_TEAM_COLORS.includes(t)))
      ) as SnakeTeamColor[]
      if (cleanTeams.length < 2) {
        return NextResponse.json({ error: 'Selecione pelo menos 2 cores para os times.' }, { status: 400 })
      }
      state.activeTeams = cleanTeams
      // Rebalance any player currently in a deactivated team
      const validPlayers = state.players.filter(p => p.team && cleanTeams.includes(p.team))
      for (const p of state.players) {
        if (!p.team || !cleanTeams.includes(p.team)) {
          p.team = assignBalancedSnakeTeam(validPlayers, cleanTeams)
          validPlayers.push(p)
        }
      }
      state.updatedAt = Date.now()
      await writeSnakeLobbyState(sb, state)
      const prevCfg = (await readSnakeRoomConfig(sb, roomId)) || room.room_config || {}
      await writeSnakeRoomConfig(sb, roomId, { ...prevCfg, activeTeams: cleanTeams })
      return NextResponse.json({ lobbyState: state })
    }

    if (action === 'toggle_lock') {
      if (!isHost) {
        return NextResponse.json({ error: 'Apenas o host pode travar/destravar times.' }, { status: 403 })
      }
      state.teamsLocked = !state.teamsLocked
      state.updatedAt = Date.now()
      await writeSnakeLobbyState(sb, state)
      return NextResponse.json({ lobbyState: state })
    }

    if (action === 'randomize_teams') {
      if (!isHost) {
        return NextResponse.json({ error: 'Apenas o host pode sortear os times.' }, { status: 403 })
      }
      const shuffled = [...state.players].sort(() => Math.random() - 0.5)
      shuffled.forEach((p, idx) => {
        p.team = state.activeTeams[idx % state.activeTeams.length]
      })
      state.players = shuffled
      state.updatedAt = Date.now()
      await writeSnakeLobbyState(sb, state)
      return NextResponse.json({ lobbyState: state })
    }

    if (action === 'set_ready') {
      const readyVal = Boolean(body?.ready)
      const idx = state.players.findIndex(p => p.playerId === actor.playerId)
      if (idx >= 0) {
        state.players[idx] = { ...state.players[idx], ready: readyVal }
        state.updatedAt = Date.now()
        await writeSnakeLobbyState(sb, state)
      }
      return NextResponse.json({ lobbyState: state })
    }

    if (action === 'leave_lobby') {
      const nextPlayers = state.players.filter(p => p.playerId !== actor.playerId)
      if (nextPlayers.length !== state.players.length) {
        state.players = nextPlayers
        state.updatedAt = Date.now()
        await writeSnakeLobbyState(sb, state)
      }
      return NextResponse.json({ lobbyState: state })
    }

    if (action === 'set_bot_difficulty') {
      if (!isHost) {
        return NextResponse.json({ error: 'Apenas o host pode alterar a dificuldade dos bots.' }, { status: 403 })
      }
      const nextDiff = normalizeSnakeBotDifficulty(body?.botDifficulty)
      const prevCfg = (await readSnakeRoomConfig(sb, roomId)) || room.room_config || {}
      const nextCfg = { ...prevCfg, botDifficulty: nextDiff }
      await writeSnakeRoomConfig(sb, roomId, nextCfg)
      if (room.virtual) {
        const virtualRooms = await readVirtualSnakeRooms(sb)
        await writeVirtualSnakeRooms(
          sb,
          virtualRooms.map((r: any) =>
            String(r?.id) === String(room.id) ? { ...r, room_config: nextCfg } : r
          )
        )
      }
      return NextResponse.json({
        room: enrichSnakeRoomWithTiming({ ...room, room_config: nextCfg }),
        lobbyState: state,
        botDifficulty: nextDiff,
      })
    }

    if (action === 'start_match') {
      if (!isHost) {
        return NextResponse.json({ error: 'Apenas o host pode iniciar a partida.' }, { status: 403 })
      }

      const nowIso = new Date().toISOString()
      const allowBotsOverride = typeof body?.allowBots === 'boolean' ? body.allowBots : undefined
      const teamAssignments: Record<string, SnakeTeamColor> = {}
      for (const p of state.players) {
        if (p.team && state.activeTeams.includes(p.team)) {
          teamAssignments[p.playerId] = p.team
        }
      }

      const prevCfg = (await readSnakeRoomConfig(sb, roomId)) || room.room_config || {}
      const nextCfg = {
        ...prevCfg,
        activeTeams: state.activeTeams,
        teamsLocked: state.teamsLocked,
        teamAssignments,
        ...(allowBotsOverride !== undefined
          ? { botCount: allowBotsOverride ? Math.max(1, Number(prevCfg.botCount || 1)) : 0 }
          : {}),
      }
      await writeSnakeRoomConfig(sb, roomId, nextCfg)

      const updateFields: Record<string, any> = {
        status: 'playing',
        started_at: room.started_at || nowIso,
      }
      if (allowBotsOverride !== undefined) {
        updateFields.allow_bots = allowBotsOverride
      }

      if (!room.virtual) {
        await sb
          .from('play_snake_rooms')
          .update(updateFields)
          .eq('id', room.id)
          .then(() => undefined, () => undefined)
      } else {
        const virtualRooms = await readVirtualSnakeRooms(sb)
        await writeVirtualSnakeRooms(
          sb,
          virtualRooms.map((r: any) =>
            String(r?.id) === String(room.id)
              ? { ...r, ...updateFields, room_config: nextCfg }
              : r
          )
        )
      }

      const updatedRoom = enrichSnakeRoomWithTiming({
        ...room,
        ...updateFields,
        room_config: nextCfg,
      })

      return NextResponse.json({
        room: updatedRoom,
        lobbyState: state,
      })
    }

    return NextResponse.json({ error: 'Ação de lobby desconhecida.' }, { status: 400 })
  } catch (err: any) {
    console.error('[impacto-play/snake/rooms/lobby POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro no lobby Snake.' }, { status: 500 })
  }
}
