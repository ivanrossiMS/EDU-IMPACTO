import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { notifySnakeDuelCreated } from '@/lib/impacto-play/pushEngine'
import {
  SNAKE_MODES,
  SNAKE_TEAM_COLORS,
  normalizeSnakeBotDifficulty,
  type SnakeGameMode,
  type SnakeRoomConfig,
  type SnakeTeamColor,
} from '@/lib/impacto-play/snake/types'
import { createSnakeSessionToken } from '@/lib/impacto-play/snake/snakeStatsServer'
import {
  enrichSnakeRoomWithTiming,
  isSnakeRoomVisibleToActor,
  pruneAndEnrichSnakeRooms,
  readVirtualSnakeRooms,
  writeSnakeLobbyState,
  writeVirtualSnakeRooms,
} from '@/lib/impacto-play/snake/snakeRoomServer'

export const dynamic = 'force-dynamic'

function generatePinCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000))
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  try {
    const sb = getAdminClient()
    const nowMs = Date.now()

    const { data, error } = await sb
      .from('play_snake_rooms')
      .select('*')
      .in('status', ['waiting', 'playing'])
      .order('created_at', { ascending: false })
      .limit(32)

    const dbRooms: any[] = !error && Array.isArray(data) ? data : []
    const rawRooms = await pruneAndEnrichSnakeRooms(sb, dbRooms, nowMs)

    const visible = rawRooms
      .filter((r: any) => isSnakeRoomVisibleToActor(r, actor))
      .map((r: any) => ({
        ...r,
        isInvitedDuel: Boolean(
          r.mode === 'duelo_1v1' &&
            r.room_config?.invitedPlayerId &&
            String(r.room_config.invitedPlayerId) === String(actor.playerId)
        ),
      }))

    return NextResponse.json({ rooms: visible, fallbackMode: Boolean(error) })
  } catch (err: any) {
    return NextResponse.json({ rooms: [], error: err?.message || null })
  }
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  try {
    const body = await request.json().catch(() => ({}))
    const cfg = await getImpactoPlayConfig()
    const rawMode = String(body?.mode || 'arena_global') as SnakeGameMode
    const modeCfg = SNAKE_MODES.find(m => m.id === rawMode) || SNAKE_MODES[0]

    if (!cfg.rules.snakeEnabled && !actor.isStaff) {
      return NextResponse.json(
        { error: 'O jogo IMPACTO - Snake está temporariamente desativado pela coordenação.' },
        { status: 403 }
      )
    }

    if (!actor.isStaff && !cfg.rules.snakeAllowStudentCreateRoom) {
      return NextResponse.json(
        { error: 'A criação de salas personalizadas no IMPACTO - Snake está restrita a professores.' },
        { status: 403 }
      )
    }

    if (!actor.isStaff && !cfg.rules.snakeAllowedModes.includes(modeCfg.id)) {
      return NextResponse.json(
        { error: `O modo "${modeCfg.name}" está temporariamente desativado pela coordenação.` },
        { status: 403 }
      )
    }

    const sb = getAdminClient()
    const profile = await ensurePlayProfile(actor)
    const code = generatePinCode()
    const rawCfg = body?.roomConfig || {}
    const spectatorHost = Boolean(actor.isStaff && body?.spectatorHost === true)

    // 1. Batalha de Turmas:
    // - Aluno: vem sempre travado na própria turma (sem possibilidade de editar)
    // - Staff: pode selecionar uma ou mais turmas
    let allowedTurmas: string[] = []
    let turmaNome = String(body?.turmaNome || actor.turma || '').trim()
    if (rawMode === 'batalha_turmas') {
      if (!actor.isStaff) {
        turmaNome = String(actor.turma || '').trim()
        allowedTurmas = turmaNome ? [turmaNome] : []
      } else {
        const requestedList = Array.isArray(body?.allowedTurmas)
          ? body.allowedTurmas
          : Array.isArray(rawCfg.allowedTurmas)
            ? rawCfg.allowedTurmas
            : turmaNome
              ? [turmaNome]
              : []
        allowedTurmas = Array.from(
          new Set(requestedList.map((t: any) => String(t || '').trim()).filter(Boolean))
        )
        turmaNome = allowedTurmas.join(', ')
      }
    }

    // 2. Duelo 1v1 com aluno buscado & notificação exclusiva:
    const invitedPlayerIdRaw = String(
      body?.invitedPlayerId || rawCfg.invitedPlayerId || ''
    ).trim()
    let invitedPlayerId: string | null = null
    let invitedPlayerName: string | null = null

    if (rawMode === 'duelo_1v1' && invitedPlayerIdRaw) {
      if (invitedPlayerIdRaw === actor.playerId) {
        return NextResponse.json(
          { error: 'Selecione um colega diferente de você para o Duelo 1x1.' },
          { status: 400 }
        )
      }
      const { data: oppRow } = await sb
        .from('alunos')
        .select('id, nome, status')
        .eq('id', invitedPlayerIdRaw)
        .maybeSingle()
      if (!oppRow || String(oppRow.status || '').toLowerCase() === 'inativo') {
        return NextResponse.json(
          { error: 'Aluno desafiado não encontrado ou inativo.' },
          { status: 400 }
        )
      }
      invitedPlayerId = String(oppRow.id)
      invitedPlayerName = String(oppRow.nome || body?.invitedPlayerName || 'Desafiado').trim()
    } else if (rawMode === 'duelo_1v1' && !actor.isStaff && body?.requireOpponent !== false) {
      return NextResponse.json(
        { error: 'Busque e selecione o aluno adversário para criar o Duelo 1x1.' },
        { status: 400 }
      )
    }

    // 3. Equipes: abre em Lobby de Times (waiting) para ajustar cores e companheiros
    const activeTeams: SnakeTeamColor[] =
      Array.isArray(rawCfg.activeTeams) && rawCfg.activeTeams.length >= 2
        ? rawCfg.activeTeams.filter((t: any): t is SnakeTeamColor => SNAKE_TEAM_COLORS.includes(t))
        : [...SNAKE_TEAM_COLORS]

    // Toda sala criada (qualquer modo e qualquer criador) abre na sala de lobby ('waiting')
    // e só inicia após o organizador clicar para iniciar a partida.
    const startsInLobby = true

    const title =
      String(body?.title || '').trim().slice(0, 64) ||
      (rawMode === 'duelo_1v1' && invitedPlayerName
        ? `Duelo 1x1 · ${actor.displayName.split(' ')[0]} vs ${invitedPlayerName.split(' ')[0]}`
        : `${modeCfg.name} · ${turmaNome || actor.displayName}`)

    const durationSeconds = Math.max(
      60,
      Math.min(
        600,
        Number(body?.durationSeconds || cfg.rules.snakeDefaultDurationSec || modeCfg.defaultDurationSec)
      )
    )
    const defaultBotCount =
      rawMode === 'duelo_1v1' ? (invitedPlayerId ? 0 : 1) : cfg.rules.snakeDefaultBotCount ?? 10
    const requestedBotCount =
      rawCfg.botCount !== undefined ? Number(rawCfg.botCount) : defaultBotCount
    const botsGloballyAllowed = actor.isStaff || cfg.rules.snakeBotsEnabled !== false
    const allowBots =
      botsGloballyAllowed &&
      (body?.allowBots !== undefined
        ? Boolean(body.allowBots) && requestedBotCount > 0
        : requestedBotCount > 0)

    // Duelo 1v1 direcionado sempre é privado (visível apenas ao criador e ao desafiado)
    const isPrivate = rawMode === 'duelo_1v1' && invitedPlayerId ? true : Boolean(body?.isPrivate)
    const maxPlayers = Math.max(
      2,
      Math.min(40, Number(body?.maxPlayers || (rawMode === 'duelo_1v1' ? 2 : modeCfg.maxPlayers || 20)))
    )
    const globalPowersAllowed = actor.isStaff || cfg.rules.snakePowersEnabled !== false
    const powersEnabled = globalPowersAllowed && rawCfg.powersEnabled !== false
    const globalAllowedSet = new Set(cfg.rules.snakeAllowedPowers || [])
    const requestedAllowedPowers = Array.isArray(body?.allowedPowers)
      ? body.allowedPowers
      : Array.isArray(rawCfg.allowedPowers)
        ? rawCfg.allowedPowers
        : []
    const allowedPowers = actor.isStaff
      ? requestedAllowedPowers
      : requestedAllowedPowers.length > 0
        ? requestedAllowedPowers.filter((p: any) => globalAllowedSet.has(p))
        : cfg.rules.snakeAllowedPowers

    const defaultMass = cfg.rules.snakeDefaultStartingMass || 160
    const effectiveStartingMass: 160 | 320 | 550 =
      rawCfg.startingMass === 320 || rawCfg.startingMass === 550 || rawCfg.startingMass === 160
        ? rawCfg.startingMass
        : defaultMass

    const roomConfig: SnakeRoomConfig & { spectatorHost?: boolean } = {
      startingMass: effectiveStartingMass,
      botCount: allowBots
        ? Math.max(0, Math.min(18, Number.isFinite(requestedBotCount) ? requestedBotCount : defaultBotCount))
        : 0,
      botDifficulty: normalizeSnakeBotDifficulty(
        rawCfg.botDifficulty ?? body?.botDifficulty ?? cfg.rules.snakeDefaultBotDifficulty
      ),
      bonusDensity: rawCfg.bonusDensity === 'frenzy' || rawMode === 'chuva_bonus' ? 'frenzy' : 'normal',
      powersEnabled,
      minesEnabled:
        rawCfg.minesEnabled !== undefined
          ? Boolean(rawCfg.minesEnabled)
          : cfg.rules.snakeMinesEnabledByDefault !== false,
      allowedPowers: powersEnabled ? allowedPowers : [],
      ...(spectatorHost ? { spectatorHost: true } : {}),
      ...(allowedTurmas.length > 0 ? { allowedTurmas } : {}),
      ...(invitedPlayerId ? { invitedPlayerId, invitedPlayerName } : {}),
      ...(rawMode === 'equipes' ? { activeTeams, teamsLocked: false } : {}),
    }

    const insertRow = {
      code,
      host_player_id: actor.playerId,
      host_name: actor.displayName,
      host_role: actor.actorRole,
      mode: modeCfg.id,
      title,
      turma_nome: turmaNome,
      serie_nome: actor.serie || '',
      is_private: isPrivate,
      allow_bots: allowBots,
      max_players: maxPlayers,
      duration_seconds: durationSeconds,
      allowed_powers: powersEnabled && allowedPowers.length > 0 ? allowedPowers : powersEnabled ? null : [],
      status: startsInLobby ? 'waiting' : 'playing',
      started_at: startsInLobby ? null : new Date().toISOString(),
    }

    const { data: created, error } = await sb
      .from('play_snake_rooms')
      .insert(insertRow)
      .select('*')
      .maybeSingle()

    const fallbackRoomId = `snake-${modeCfg.id}-${code}-${Date.now().toString(36)}`
    const baseRoom =
      !error && created
        ? { ...created, room_config: roomConfig }
        : {
            id: fallbackRoomId,
            ...insertRow,
            room_config: roomConfig,
            created_at: new Date().toISOString(),
            virtual: true,
          }
    const room = enrichSnakeRoomWithTiming(baseRoom)

    // Salva configuração estendida da sala + índice virtual caso a tabela ainda não exista
    await sb
      .from('configuracoes')
      .upsert(
        { chave: `snake_room_cfg_${room.id}`, valor: JSON.stringify(roomConfig) },
        { onConflict: 'chave' }
      )
      .then(() => undefined, () => undefined)

    if (startsInLobby) {
      const initialPlayers = spectatorHost
        ? []
        : [
            {
              playerId: actor.playerId,
              displayName: actor.displayName,
              level: Number(profile?.level || 1),
              turma: actor.isStaff ? '' : actor.turma || '',
              avatarUrl: profile?.selected_avatar_url || '/play/avatars/default-impacto.png',
              backgroundUrl: profile?.selected_background_url || null,
              borderUrl: profile?.selected_border_url || null,
              team: rawMode === 'equipes' ? activeTeams[0] : null,
              ready: true,
              isHost: true,
              joinedAt: Date.now(),
            },
          ]
      await writeSnakeLobbyState(sb, {
        roomId: String(room.id),
        mode: rawMode,
        activeTeams,
        teamsLocked: false,
        players: initialPlayers,
        updatedAt: Date.now(),
      })
    }

    if (error || !created) {
      const prevList = await readVirtualSnakeRooms(sb)
      const nextList = await pruneAndEnrichSnakeRooms(sb, [room, ...prevList])
      await writeVirtualSnakeRooms(sb, nextList)
    }

    if (rawMode === 'duelo_1v1' && invitedPlayerId) {
      void notifySnakeDuelCreated({
        room,
        challengerName: actor.displayName,
        challengedId: invitedPlayerId,
        challengedName: invitedPlayerName || undefined,
      })
    }

    const sessionToken = createSnakeSessionToken({
      playerId: actor.playerId,
      roomId: String(room.id),
      mode: modeCfg.id,
      issuedAt: Date.now(),
    })

    return NextResponse.json({
      room,
      sessionToken,
      isSpectatorHost: spectatorHost,
    })
  } catch (err: any) {
    console.error('[impacto-play/snake/rooms POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao criar sala Snake.' }, { status: 500 })
  }
}
