import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import {
  DEFAULT_SNAKE_BOT_DIFFICULTY,
  SNAKE_MODES,
  normalizeSnakeBotDifficulty,
  type SnakeBotDifficulty,
  type SnakeGameMode,
  type SnakeRoomConfig,
} from '@/lib/impacto-play/snake/types'
import {
  createSnakeSessionToken,
  loadSnakeCosmeticsSafe,
} from '@/lib/impacto-play/snake/snakeStatsServer'
import {
  canActorJoinSnakeRoom,
  closeSnakeRoomInStore,
  enrichSnakeRoomWithTiming,
  isSnakeRoomExpired,
  isSnakeRoomVisibleToActor,
  pruneAndEnrichSnakeRooms,
  readSnakeLobbyState,
  readSnakeRoomConfig,
  readVirtualSnakeRooms,
  upsertPlayerInSnakeLobby,
  writeVirtualSnakeRooms,
} from '@/lib/impacto-play/snake/snakeRoomServer'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  try {
    const body = await request.json().catch(() => ({}))
    const cfg = await getImpactoPlayConfig()
    if (!cfg.rules.snakeEnabled && !actor.isStaff) {
      return NextResponse.json(
        { error: 'O jogo IMPACTO - Snake está temporariamente desativado pela coordenação.' },
        { status: 403 }
      )
    }

    const sb = getAdminClient()
    const profile = actor.isStaff ? null : await ensurePlayProfile(actor)
    const cosmeticsRes = await loadSnakeCosmeticsSafe(sb, actor.playerId, profile)

    const roomId = body?.roomId ? String(body.roomId).trim() : ''
    const code = body?.code ? String(body.code).trim() : ''
    const requestedMode = (body?.mode || 'arena_global') as SnakeGameMode
    const quickMatch = Boolean(body?.quickMatch)
    const forceNewRoom = Boolean(body?.forceNewRoom)
    const excludeRoomId = body?.excludeRoomId ? String(body.excludeRoomId).trim() : ''
    const hasExplicitDifficulty =
      body?.botDifficulty !== undefined &&
      body?.botDifficulty !== null &&
      String(body.botDifficulty).trim() !== ''
    const requestedDifficulty: SnakeBotDifficulty | null = hasExplicitDifficulty
      ? normalizeSnakeBotDifficulty(body.botDifficulty)
      : null

    let room: any = null
    const nowMs = Date.now()

    if (roomId) {
      const { data } = await sb
        .from('play_snake_rooms')
        .select('*')
        .eq('id', roomId)
        .maybeSingle()
        .then((r: any) => r, () => ({ data: null }))
      room = data
      if (!room) {
        const virtualRooms = await readVirtualSnakeRooms(sb)
        room = virtualRooms.find((r: any) => String(r?.id) === roomId) || null
      }
      if (!room) {
        return NextResponse.json({ error: 'Sala Snake não encontrada ou já encerrada.' }, { status: 404 })
      }
      if (isSnakeRoomExpired(room, nowMs)) {
        await closeSnakeRoomInStore(sb, String(room.id))
        return NextResponse.json({ error: 'Esta sala já foi encerrada.' }, { status: 410 })
      }
    } else if (code) {
      const { data } = await sb
        .from('play_snake_rooms')
        .select('*')
        .eq('code', code)
        .in('status', ['waiting', 'playing'])
        .maybeSingle()
        .then((r: any) => r, () => ({ data: null }))
      room = data
      if (!room) {
        const virtualRooms = await readVirtualSnakeRooms(sb)
        room = virtualRooms.find((r: any) => String(r?.code) === code) || null
      }
      if (!room || isSnakeRoomExpired(room, nowMs)) {
        if (room?.id) await closeSnakeRoomInStore(sb, String(room.id))
        return NextResponse.json({ error: 'Código de sala Snake não encontrado ou encerrado.' }, { status: 404 })
      }
    } else if (quickMatch && !forceNewRoom) {
      const { data: openRooms } = await sb
        .from('play_snake_rooms')
        .select('*')
        .eq('mode', requestedMode)
        .eq('is_private', false)
        .in('status', ['waiting', 'playing'])
        .order('created_at', { ascending: false })
        .limit(8)
        .then((r: any) => r, () => ({ data: [] }))

      const activePool = await pruneAndEnrichSnakeRooms(sb, Array.isArray(openRooms) ? openRooms : [], nowMs)
      room =
        activePool.find(
          (r: any) =>
            r.mode === requestedMode &&
            !r.is_private &&
            isSnakeRoomVisibleToActor(r, actor) &&
            (!excludeRoomId || String(r.id) !== excludeRoomId) &&
            (!requestedDifficulty ||
              normalizeSnakeBotDifficulty(r.room_config?.botDifficulty) === requestedDifficulty)
        ) || null
    }

    if (room && !room.room_config) {
      const loadedCfg = await readSnakeRoomConfig(sb, String(room.id))
      if (loadedCfg) {
        room = { ...room, room_config: loadedCfg }
      }
    }

    if (room) {
      const access = canActorJoinSnakeRoom(room, actor)
      if (!access.allowed) {
        return NextResponse.json(
          { error: access.reason || 'Você não tem permissão para entrar nesta sala.' },
          { status: 403 }
        )
      }
      if (
        !actor.isStaff &&
        !code &&
        !room.room_config?.invitedPlayerId &&
        !cfg.rules.snakeAllowedModes.includes((room.mode || 'arena_global') as SnakeGameMode)
      ) {
        return NextResponse.json(
          { error: 'Este modo do IMPACTO - Snake está temporariamente desativado pela coordenação.' },
          { status: 403 }
        )
      }
    }

    if (!room) {
      const modeCfg = SNAKE_MODES.find(m => m.id === requestedMode) || SNAKE_MODES[0]
      if (!actor.isStaff && !cfg.rules.snakeAllowedModes.includes(modeCfg.id)) {
        return NextResponse.json(
          { error: `O modo "${modeCfg.name}" está temporariamente desativado pela coordenação.` },
          { status: 403 }
        )
      }
      const newCode = String(Math.floor(100000 + Math.random() * 900000))
      const botsEnabled = actor.isStaff || cfg.rules.snakeBotsEnabled !== false
      const defaultBotCount =
        modeCfg.id === 'duelo_1v1' ? 1 : cfg.rules.snakeDefaultBotCount ?? 10
      const powersAllowed = actor.isStaff || cfg.rules.snakePowersEnabled !== false
      const insertRow = {
        code: newCode,
        host_player_id: actor.playerId,
        host_name: actor.displayName,
        host_role: actor.actorRole,
        mode: modeCfg.id,
        title: `${modeCfg.name} · Partida Rápida`,
        turma_nome: actor.turma || '',
        serie_nome: actor.serie || '',
        is_private: false,
        allow_bots: botsEnabled && defaultBotCount > 0,
        max_players: modeCfg.id === 'duelo_1v1' ? 2 : modeCfg.maxPlayers || 20,
        duration_seconds: cfg.rules.snakeDefaultDurationSec || modeCfg.defaultDurationSec,
        allowed_powers: powersAllowed
          ? actor.isStaff
            ? null
            : cfg.rules.snakeAllowedPowers
          : [],
        status: 'playing',
        started_at: new Date().toISOString(),
      }
      const { data: created, error } = await sb
        .from('play_snake_rooms')
        .insert(insertRow)
        .select('*')
        .maybeSingle()
        .then((r: any) => r, () => ({ data: null, error: true }))

      room =
        !error && created
          ? created
          : {
              id: `snake-${modeCfg.id}-${newCode}-${Date.now().toString(36)}`,
              ...insertRow,
              created_at: new Date().toISOString(),
              virtual: true,
            }
      const initialBotDifficulty =
        requestedDifficulty ?? cfg.rules.snakeDefaultBotDifficulty ?? DEFAULT_SNAKE_BOT_DIFFICULTY
      const quickRoomConfig: Partial<SnakeRoomConfig> = {
        startingMass: cfg.rules.snakeDefaultStartingMass || 160,
        botCount: botsEnabled ? defaultBotCount : 0,
        botDifficulty: initialBotDifficulty,
        powersEnabled: powersAllowed,
        minesEnabled: cfg.rules.snakeMinesEnabledByDefault !== false,
        allowedPowers: powersAllowed ? cfg.rules.snakeAllowedPowers : [],
        ...(modeCfg.id === 'batalha_turmas' && actor.turma ? { allowedTurmas: [actor.turma] } : {}),
      }
      room = { ...room, room_config: quickRoomConfig }
      await sb
        .from('configuracoes')
        .upsert(
          { chave: `snake_room_cfg_${room.id}`, valor: JSON.stringify(quickRoomConfig) },
          { onConflict: 'chave' }
        )
        .then(() => undefined, () => undefined)
      if (room.virtual) {
        const prevVirtual = await readVirtualSnakeRooms(sb)
        await writeVirtualSnakeRooms(sb, [room, ...prevVirtual.filter((r: any) => !isSnakeRoomExpired(r, nowMs))])
      }
    } else if (
      room.status === 'waiting' &&
      !actor.isStaff &&
      room.mode !== 'equipes' &&
      !(room.mode === 'duelo_1v1' && room.room_config?.invitedPlayerId)
    ) {
      const startedAtIso = room.started_at || new Date().toISOString()
      if (!room.virtual) {
        void sb
          .from('play_snake_rooms')
          .update({ status: 'playing', started_at: startedAtIso })
          .eq('id', room.id)
          .then(() => undefined, () => undefined)
      } else {
        const prevVirtual = await readVirtualSnakeRooms(sb)
        await writeVirtualSnakeRooms(
          sb,
          prevVirtual.map((r: any) =>
            String(r?.id) === String(room.id) ? { ...r, status: 'playing', started_at: startedAtIso } : r
          )
        )
      }
      room = { ...room, status: 'playing', started_at: startedAtIso }
    }

    const mode = (room.mode || 'arena_global') as SnakeGameMode
    const sessionToken = createSnakeSessionToken({
      playerId: actor.playerId,
      roomId: String(room.id),
      mode,
      issuedAt: Date.now(),
    })

    let lobbyState = null
    let team: string | null = null

    if (mode === 'equipes') {
      if (!actor.isStaff) {
        lobbyState = await upsertPlayerInSnakeLobby(sb, room, {
          playerId: actor.playerId,
          displayName: actor.displayName,
          level: profile?.level || 1,
          turma: actor.turma || '',
          avatarUrl: profile?.selected_avatar_url || '/play/avatars/default-impacto.png',
          backgroundUrl: profile?.selected_background_url || null,
          borderUrl: profile?.selected_border_url || null,
          isHost: String(room.host_player_id) === String(actor.playerId),
        })
        team =
          lobbyState.players.find(p => p.playerId === actor.playerId)?.team ||
          lobbyState.activeTeams[0] ||
          'azul'
      } else {
        lobbyState = await readSnakeLobbyState(sb, room)
      }
    } else if (mode === 'duelo_1v1' && room.status === 'waiting') {
      if (!actor.isStaff) {
        lobbyState = await upsertPlayerInSnakeLobby(sb, room, {
          playerId: actor.playerId,
          displayName: actor.displayName,
          level: profile?.level || 1,
          turma: actor.turma || '',
          avatarUrl: profile?.selected_avatar_url || '/play/avatars/default-impacto.png',
          backgroundUrl: profile?.selected_background_url || null,
          borderUrl: profile?.selected_border_url || null,
          ready: true,
          isHost: String(room.host_player_id) === String(actor.playerId),
        })
      } else {
        lobbyState = await readSnakeLobbyState(sb, room)
      }
    } else if (mode === 'batalha_turmas') {
      team = actor.turma || 'Impacto'
    }

    const enrichedRoom = enrichSnakeRoomWithTiming(room, Date.now())

    return NextResponse.json({
      room: enrichedRoom,
      lobbyState,
      sessionToken,
      team,
      snakeRuntimeRules: {
        powerDurationMs: cfg.rules.snakePowerDurationMs,
        powerBannerDurationMs: cfg.rules.snakePowerBannerDurationMs,
        weathersEnabled: cfg.rules.snakeWeathersEnabled,
        powersEnabled: cfg.rules.snakePowersEnabled,
        allowedPowers: cfg.rules.snakeAllowedPowers,
      },
      cosmetics: cosmeticsRes.cosmetics,
      unlockedCosmetics: cosmeticsRes.unlockedCosmetics,
      player: {
        playerId: actor.playerId,
        displayName: actor.displayName,
        turma: actor.turma || '',
        team,
        level: profile?.level || 1,
        xp: profile?.xp || 0,
        avatarUrl: profile?.selected_avatar_url || '/play/avatars/default-impacto.png',
        backgroundUrl: profile?.selected_background_url || null,
        borderUrl: profile?.selected_border_url || null,
        stickerUrls: Array.isArray(profile?.equipped_sticker_urls) ? profile.equipped_sticker_urls : [],
        passivePowers: Array.isArray(profile?.equipped_passive_powers) ? profile.equipped_passive_powers : [],
        isStaffSpectator: actor.isStaff,
        isGuardianReadOnly: actor.isGuardianReadOnly,
      },
    })
  } catch (err: any) {
    console.error('[impacto-play/snake/rooms/join POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao entrar na arena Snake.' }, { status: 500 })
  }
}
