import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { resolveStudentSegment } from '@/lib/impacto-play/geoguess/scoring'
import {
  createGeoRoom,
  createGeoSessionToken,
  listVisibleGeoRooms,
  loadActiveGeoRoomsSnapshot,
  loadGeoCosmeticsSafe,
  reconcileAndLoadPlayerGeoRooms,
  resolveRoomDestination,
  sanitizeRoomForClient,
} from '@/lib/impacto-play/geoguess/storageServer'
import { warmGeoMediaTiles } from '@/lib/impacto-play/geoguess/mediaProxyCache'
import { GEOGUESS_MODES, type GeoEventId, type GeoModeId, type GeoPowerId } from '@/lib/impacto-play/geoguess/types'
import { normalizeGeoDifficulty } from '@/lib/impacto-play/geoguess/difficultyEngine'
import { notifyGeoDuelCreated } from '@/lib/impacto-play/pushEngine'

export const dynamic = 'force-dynamic'

function isWithinHours(startHHMM: string, endHHMM: string): boolean {
  const nowStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date())
  if (startHHMM <= endHHMM) return nowStr >= startHHMM && nowStr <= endHHMM
  return nowStr >= startHHMM || nowStr <= endHHMM
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const { actor, errorResponse } = await resolvePlayActor(request, searchParams.get('alunoId'))
  if (errorResponse || !actor) return errorResponse!

  try {
    const sb = getAdminClient()
    const prefetchedActiveRooms = await loadActiveGeoRoomsSnapshot(sb)
    const [rooms, playerRoomsState] = await Promise.all([
      listVisibleGeoRooms(sb, actor, { prefetchedActiveRooms }),
      !actor.isStaff
        ? reconcileAndLoadPlayerGeoRooms(sb, actor.playerId, { prefetchedActiveRooms })
        : Promise.resolve({ pendingMatches: [], recentSettledMatches: [] }),
    ])
    return NextResponse.json({
      rooms,
      pendingMatches: playerRoomsState.pendingMatches,
      recentSettledMatches: playerRoomsState.recentSettledMatches,
    })
  } catch (err: any) {
    return NextResponse.json({ rooms: [], error: err?.message || null })
  }
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isGuardianReadOnly || actor.isMirrorSession) {
    return NextResponse.json({ error: 'Modo somente leitura não permite criar salas.' }, { status: 403 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const sb = getAdminClient()
    const [cfg, profile] = await Promise.all([
      getImpactoPlayConfig(),
      !actor.isStaff ? ensurePlayProfile(actor) : Promise.resolve(null),
    ])

    if (!actor.isStaff && !cfg.rules.geoguessEnabled) {
      return NextResponse.json(
        { error: 'O Impacto - Geo está temporariamente pausado pela coordenação escolar.' },
        { status: 403 }
      )
    }

    if (!actor.isStaff && cfg.rules.geoguessHoursEnabled) {
      if (!isWithinHours(cfg.rules.geoguessHoursStart, cfg.rules.geoguessHoursEnd)) {
        return NextResponse.json(
          { error: `O Impacto - Geo está liberado apenas das ${cfg.rules.geoguessHoursStart} às ${cfg.rules.geoguessHoursEnd}.` },
          { status: 403 }
        )
      }
    }

    const rawMode = String(body?.mode || 'explorador_mundial') as GeoModeId
    const modeDef = GEOGUESS_MODES.find(m => m.id === rawMode) || GEOGUESS_MODES[0]

    if (!actor.isStaff && !cfg.rules.geoguessAllowedModes.includes(modeDef.id)) {
      return NextResponse.json(
        { error: `O modo "${modeDef.name}" está temporariamente desativado pela coordenação.` },
        { status: 403 }
      )
    }

    const isMultiplayerRoom = Boolean(body?.isLobbyRoom) || Boolean(modeDef.isMultiplayer)
    if (!actor.isStaff && isMultiplayerRoom && !cfg.rules.geoguessAllowStudentCreateRoom) {
      return NextResponse.json(
        { error: 'A criação de salas multiplayer está restrita a professores neste momento.' },
        { status: 403 }
      )
    }

    const cosRes = profile ? await loadGeoCosmeticsSafe(sb, actor.playerId, profile) : null
    const studentSegment = resolveStudentSegment(actor.serie, actor.turma)

    if (
      !actor.isStaff &&
      studentSegment !== 'all' &&
      !cfg.rules.geoguessAllowedSegments.includes(studentSegment)
    ) {
      return NextResponse.json(
        { error: 'Seu segmento escolar ainda não está liberado para o Impacto - Geo.' },
        { status: 403 }
      )
    }

    const schoolAllowedPowers = cfg.rules.geoguessAllowedPowers || []
    const requestedAllowedPowers: GeoPowerId[] = Array.isArray(body?.allowedPowers)
      ? Array.from(
          new Set(
            body.allowedPowers.filter((p: any): p is GeoPowerId => schoolAllowedPowers.includes(p))
          )
        )
      : schoolAllowedPowers
    const schoolAllowedEvents = cfg.rules.geoguessAllowedEvents || []
    const requestedAllowedEvents: GeoEventId[] = Array.isArray(body?.allowedEvents)
      ? Array.from(
          new Set(
            body.allowedEvents.filter((ev: any): ev is GeoEventId => schoolAllowedEvents.includes(ev))
          )
        )
      : schoolAllowedEvents

    const effectivePowersEnabled =
      body?.powersEnabled === true &&
      cfg.rules.geoguessPowersEnabled &&
      requestedAllowedPowers.length > 0
    const effectiveEventsEnabled =
      body?.eventsEnabled === true &&
      cfg.rules.geoguessEventsEnabled &&
      requestedAllowedEvents.length > 0

    const rawInvitedPlayerId = String(body?.invitedPlayerId || '').trim()
    let invitedPlayerId: string | null = null
    let invitedPlayerName: string | null = null

    if (modeDef.id === 'duelo_geografico' && rawInvitedPlayerId) {
      if (rawInvitedPlayerId === actor.playerId) {
        return NextResponse.json(
          { error: 'Selecione um colega diferente de você para o Duelo 1×1.' },
          { status: 400 }
        )
      }
      const { data: oppRow } = await sb
        .from('alunos')
        .select('id, nome, status')
        .eq('id', rawInvitedPlayerId)
        .maybeSingle()
      if (!oppRow || String(oppRow.status || '').toLowerCase() === 'inativo') {
        return NextResponse.json(
          { error: 'Aluno desafiado não encontrado ou inativo.' },
          { status: 400 }
        )
      }
      invitedPlayerId = String(oppRow.id)
      invitedPlayerName = String(oppRow.nome || body?.invitedPlayerName || 'Desafiado').trim()
    }

    const difficulty = modeDef.requiredDifficulty
      ? modeDef.requiredDifficulty
      : normalizeGeoDifficulty(body?.difficulty, studentSegment === 'ef1' ? 'easy' : 'medium')

    const room = await createGeoRoom({
      sb,
      host: {
        playerId: actor.playerId,
        displayName: actor.displayName,
        role: actor.isStaff ? (actor.actorRole === 'admin' ? 'admin' : 'teacher') : 'student',
        turma: actor.turma,
        serie: actor.serie,
        avatarUrl: profile?.selected_avatar_url || '/play/avatars/default-impacto.png',
        geoCosmetics: cosRes?.cosmetics,
      },
      mode: modeDef.id,
      title: body?.title,
      segment: body?.segment || studentSegment,
      roundCount:
        body?.roundCount ||
        (modeDef.defaultRounds !== 5 ? modeDef.defaultRounds : cfg.rules.geoguessDefaultRounds),
      roundDurationSec:
        body?.roundDurationSec ||
        (modeDef.id === 'explorador_mundial'
          ? cfg.rules.geoguessDefaultDurationSec
          : modeDef.defaultDurationSec),
      isPrivate: Boolean(body?.isPrivate),
      allowBots: false,
      botCount: 0,
      botDifficulty: body?.botDifficulty || 'medium',
      difficulty,
      allowedContinents: Array.isArray(body?.allowedContinents) ? body.allowedContinents : undefined,
      selectedDestinationIds:
        actor.isStaff && Array.isArray(body?.selectedDestinationIds)
          ? body.selectedDestinationIds
          : undefined,
      allowedTurmas: Array.isArray(body?.allowedTurmas) ? body.allowedTurmas : undefined,
      invitedPlayerId,
      invitedPlayerName,
      powersEnabled: effectivePowersEnabled,
      allowedPowers: effectivePowersEnabled ? requestedAllowedPowers : [],
      powerEffects: cfg.rules.geoguessPowerEffects,
      eventsEnabled: effectiveEventsEnabled,
      allowedEvents: effectiveEventsEnabled ? requestedAllowedEvents : [],
      schoolAllowedEvents: cfg.rules.geoguessEventsEnabled ? schoolAllowedEvents : [],
      eventEffects: cfg.rules.geoguessEventEffects,
      teacherThemeLabel: actor.isStaff ? body?.teacherThemeLabel || null : null,
      autoStart: !isMultiplayerRoom && !actor.isStaff,
      isLobbyRoom: isMultiplayerRoom,
      useInfiniteEngine: Boolean(body?.useInfiniteEngine) && cfg.rules.geoguessInfiniteModeEnabled !== false,
      allowStreetWalk: body?.allowStreetWalk !== false,
      geoScope: body?.geoScope || null,
      teamFormat: body?.teamFormat || null,
      teamSize: typeof body?.teamSize === 'number' ? body.teamSize : undefined,
      openHumanCapacity: body?.openHumanCapacity !== undefined ? Boolean(body.openHumanCapacity) : undefined,
      unlimitedRounds: body?.unlimitedRounds !== undefined ? Boolean(body.unlimitedRounds) : undefined,
      totalTimeSec: typeof body?.totalTimeSec === 'number' ? body.totalTimeSec : undefined,
      noRoundTimer: body?.noRoundTimer !== undefined ? Boolean(body.noRoundTimer) : undefined,
    })

    if (room.mode === 'duelo_geografico' && invitedPlayerId) {
      void notifyGeoDuelCreated({
        room,
        challengerName: actor.displayName,
        challengedId: invitedPlayerId,
        challengedName: invitedPlayerName || undefined,
      })
    }

    if (room.rounds_payload?.[0]) {
      const r0Meta = room.rounds_payload[0]
      void resolveRoomDestination(sb, room, r0Meta.destinationId)
        .then(d => warmGeoMediaTiles(d, 4))
        .catch(() => undefined)
    }

    const sessionToken = createGeoSessionToken(actor.playerId, room.id)
    const sanitized = await sanitizeRoomForClient(sb, room, actor.playerId)

    return NextResponse.json({
      room: sanitized,
      sessionToken,
      actor: {
        playerId: actor.playerId,
        displayName: actor.displayName,
        isStaff: Boolean(actor.isStaff),
        isGuardianReadOnly: Boolean(actor.isGuardianReadOnly),
        isMirrorSession: Boolean(actor.isMirrorSession),
      },
    })
  } catch (err: any) {
    console.error('[geoguess/rooms POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao criar partida Impacto - Geo.' }, { status: 500 })
  }
}
