import { after, NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import {
  applyParticipantLeave,
  createRoundSyncBarrier,
  GEO_ROOM_LIFECYCLE_LIMITS,
  getGlobalRaceTotalMs,
  getParticipantRaceRemainingMs,
  hasUnresolvedSurvivalBotMatch,
  isGeoLobbyRoom,
  isGlobalRaceRoomExpired,
  reconcileGeoRoomState,
  reconcileRoundSyncBarrier,
  shouldAdvanceRevealingRound,
  shouldAdvanceSurvivalBots,
  shouldAutoResolveWaitingRound,
  syncExpiredRaceParticipants,
} from '@/lib/impacto-play/geoguess/roomLifecycle'
import {
  advanceGlobalRaceBots,
  advanceSurvivalBots,
  buildBalancedBotParticipants,
  buildGeoMatchSummaryReadOnly,
  createGeoMediaToken,
  createGeoSessionToken,
  ensureUnlimitedRoundsBuffer,
  finalizeGeoMatchForPlayer,
  finalizePendingGeoParticipants,
  loadGeoCosmeticsSafe,
  loadGeoRoom,
  mutateGeoRoomAtomic,
  pruneStaleStreetGraphs,
  resolveGeoRoomLockKey,
  resolveMultiplayerRound,
  resolveOrCreateGeoRematchRoom,
  resolveRoomDestination,
  sanitizeRoomForClient,
  saveGeoRoom,
  withRoomLock,
} from '@/lib/impacto-play/geoguess/storageServer'
import { warmGeoMediaTiles } from '@/lib/impacto-play/geoguess/mediaProxyCache'
import {
  GEOGUESS_EVENTS,
  GEOGUESS_MODES,
  roomUsesTeams,
  type GeoDifficulty,
} from '@/lib/impacto-play/geoguess/types'
import {
  getGeoEventTimeOverrideSec,
  normalizeGeoPowerEffects,
} from '@/lib/impacto-play/geoguess/geoEffectsConfig'

export const dynamic = 'force-dynamic'

async function ensurePlayerReceiptAndSummary(sb: any, room: any, actor: any) {
  const isParticipant = (room.room_config?.participants || []).some(
    (p: any) => !p.isBot && p.playerId === actor.playerId
  )
  if (isParticipant) {
    const { data: existingReceipt } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', `play_geoguess_match_receipt:${actor.playerId}:${room.id}`)
      .maybeSingle()
    if (!existingReceipt?.valor) {
      const profile = await ensurePlayProfile(actor)
      const cosRes = await loadGeoCosmeticsSafe(sb, actor.playerId, profile)
      return await finalizeGeoMatchForPlayer({
        sb,
        room,
        playerId: actor.playerId,
        playerName: actor.displayName,
        turma: actor.isStaff ? '' : actor.turma,
        avatarCompose: {
          avatarUrl: profile?.selected_avatar_url,
          backgroundUrl: profile?.selected_background_url,
          borderUrl: profile?.selected_border_url,
          stickerUrls: profile?.equipped_sticker_urls,
        },
        geoCosmetics: cosRes.cosmetics,
      })
    }
    return await buildGeoMatchSummaryReadOnly({
      sb,
      room,
      viewerPlayerId: actor.playerId,
      receipt: existingReceipt.valor,
    })
  }
  return await buildGeoMatchSummaryReadOnly({
    sb,
    room,
    viewerPlayerId: actor.playerId,
  })
}

async function advanceRevealingGeoRoom(
  sb: any,
  room: any,
  nowMs: number
): Promise<{ finished: boolean; nextIdx: number }> {
  const nextIdx = room.current_round + 1
  if (room.room_config?.unlimitedRounds) {
    await ensureUnlimitedRoundsBuffer(sb, room, nextIdx + 3)
  }

  if (!room.room_config) {
    room.room_config = { mode: room.mode, segment: room.segment }
  }
  room.room_config.nextRoundReady = null

  const shouldFinish = !room.room_config?.unlimitedRounds && nextIdx >= room.round_count
  if (shouldFinish) {
    room.status = 'finished'
    room.ended_at = room.ended_at || new Date(nowMs).toISOString()
    return { finished: true, nextIdx }
  }

  const participants = room.room_config?.participants || []
  const aliveNextHumans = participants.filter(
    (p: any) => !p.isBot && !p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)
  )
  const nextSync = createRoundSyncBarrier(
    nextIdx,
    aliveNextHumans.map((p: any) => p.playerId),
    nowMs
  )
  room.current_round = nextIdx
  room.status = 'playing'
  room.room_config.roundSync = nextSync
  room.round_started_at = nextSync ? null : new Date(nowMs).toISOString()
  const powerEffects = normalizeGeoPowerEffects(room.room_config?.powerEffects)
  for (const p of participants) {
    if (!p.isBot && (p.eliminatedRound === null || p.eliminatedRound === undefined)) {
      p.energy = Math.min(powerEffects.maxEnergy, (p.energy || 0) + powerEffects.energyPerRound)
    }
  }
  pruneStaleStreetGraphs(room)
  return { finished: false, nextIdx }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await context.params
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  try {
    const sb = getAdminClient()
    let room = await loadGeoRoom(sb, decodeURIComponent(roomId))
    if (!room) {
      return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 })
    }

    const initialParticipants = room.room_config?.participants || []
    const canViewRoom =
      actor.isStaff ||
      room.host_player_id === actor.playerId ||
      initialParticipants.some(p => p.playerId === actor.playerId) ||
      room.room_config?.invitedPlayerId === actor.playerId ||
      Boolean(
        Array.isArray(room.room_config?.rematchParticipantIds) &&
          room.room_config.rematchParticipantIds.includes(actor.playerId)
      ) ||
      (room.status === 'waiting' && !room.is_private && isGeoLobbyRoom(room))
    if (!canViewRoom) {
      return NextResponse.json({ error: 'Você não tem permissão para visualizar esta sala.' }, { status: 403 })
    }

    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString()
    const reqUrl = new URL(request.url)
    const syncOnly = reqUrl.searchParams.get('syncOnly') === '1'

    if (syncOnly) {
      const syncProbe = structuredClone(room)
      if (
        syncProbe.status === 'playing' &&
        syncProbe.room_config?.roundSync &&
        !syncProbe.room_config.roundSync.countdownStartAt &&
        reconcileRoundSyncBarrier(syncProbe as any, nowMs).mutated
      ) {
        const atomicRes = await mutateGeoRoomAtomic(sb, room.id, fresh => {
          if (
            fresh.status === 'playing' &&
            fresh.room_config?.roundSync &&
            !fresh.room_config.roundSync.countdownStartAt
          ) {
            const res = reconcileRoundSyncBarrier(fresh as any, Date.now())
            return { dirty: res.mutated, result: res.released }
          }
          return { dirty: false, result: Boolean(fresh.room_config?.roundSync?.countdownStartAt) }
        })
        if (atomicRes.room) room = atomicRes.room
      }

      const syncNowMs = Date.now()
      const syncParts = room.room_config?.participants || []
      const isGlobalRaceSync = room.mode === 'corrida_global'
      const rawSync = room.room_config?.roundSync || null
      const mePart = syncParts.find(p => p.playerId === actor.playerId) || null
      const activeRoundIdx = isGlobalRaceSync
        ? Math.min(Math.max(0, (room.rounds_payload?.length || 1) - 1), Math.max(0, mePart?.currentRoundIndex ?? 0))
        : room.current_round
      const syncApplies = Boolean(
        room.status === 'playing' &&
          rawSync &&
          (isGlobalRaceSync
            ? activeRoundIdx === 0 && rawSync.roundIndex === 0
            : rawSync.roundIndex === room.current_round)
      )
      const aliveHumansForSync = syncApplies
        ? syncParts.filter(
            p => !p.isBot && !p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)
          )
        : []
      const readySet = new Set(
        syncApplies && Array.isArray(rawSync?.readyPlayerIds) ? rawSync!.readyPlayerIds : []
      )
      const stateRev = Number(room.room_config?.stateRev || 0)
      const compactRoundSync = syncApplies && rawSync
        ? {
            roundIndex: rawSync.roundIndex,
            released: Boolean(rawSync.countdownStartAt),
            readyPlayerIds: aliveHumansForSync.filter(p => readySet.has(p.playerId)).map(p => p.playerId),
            readyCount: aliveHumansForSync.filter(p => readySet.has(p.playerId)).length,
            totalExpected: aliveHumansForSync.length,
            myReady: readySet.has(actor.playerId),
            countdownStartAt: rawSync.countdownStartAt || null,
            goAt: rawSync.goAt || null,
            barrierOpenedAt: rawSync.barrierOpenedAt || null,
            timeoutMs: GEO_ROOM_LIFECYCLE_LIMITS.ROUND_SYNC_TIMEOUT_MS,
            serverNowMs: syncNowMs,
            stateRev,
            players: aliveHumansForSync.map(p => ({
              playerId: p.playerId,
              playerName: p.playerName,
              avatarUrl: p.avatarUrl || null,
              ready: readySet.has(p.playerId),
            })),
          }
        : null
      const syncWaiting = Boolean(compactRoundSync && !compactRoundSync.released)
      const raceTotalMs = getGlobalRaceTotalMs(room as any)
      const raceClockStarted = isGlobalRaceSync
        ? !syncWaiting &&
          Boolean(
            mePart?.raceClockStartedAt ||
              mePart?.raceFinishedAt ||
              room.room_config?.raceEndsAt ||
              room.room_config?.raceClockStartedAt
          )
        : false
      const raceRemainingMs = isGlobalRaceSync
        ? syncWaiting || !raceClockStarted
          ? raceTotalMs
          : mePart?.raceClockStartedAt || mePart?.raceFinishedAt
            ? getParticipantRaceRemainingMs(mePart, raceTotalMs, syncNowMs)
            : room.room_config?.raceEndsAt
              ? Math.max(0, Math.min(raceTotalMs, new Date(room.room_config.raceEndsAt).getTime() - syncNowMs))
              : raceTotalMs
        : null

      return NextResponse.json({
        syncOnly: true,
        id: room.id,
        status: room.status,
        currentRound: activeRoundIdx,
        stateRev,
        serverNowMs: syncNowMs,
        roundStartedAt: room.round_started_at,
        roundSync: compactRoundSync,
        raceClockStarted,
        raceRemainingMs,
      })
    }

    // Dry check first without mutating outside lock
    const probeCopy = structuredClone(room)
    const probeRec = reconcileGeoRoomState(probeCopy, nowMs, { skipRaceExpiryClose: true })
    const probeSync =
      probeCopy.status === 'playing' &&
      probeCopy.room_config?.roundSync &&
      !probeCopy.room_config.roundSync.countdownStartAt
        ? reconcileRoundSyncBarrier(probeCopy as any, nowMs)
        : { mutated: false }
    const probeRaceNeedsSync =
      probeCopy.mode === 'corrida_global' &&
      probeCopy.status === 'playing' &&
      (syncExpiredRaceParticipants(probeCopy as any, nowMs).mutated ||
        isGlobalRaceRoomExpired(probeCopy as any, nowMs, 0) ||
        (probeCopy.room_config?.participants || []).some(p => p.isBot))
    let needsLockedSync =
      probeRec.mutated ||
      probeRec.shouldClose ||
      probeSync.mutated ||
      probeRaceNeedsSync ||
      shouldAdvanceSurvivalBots(probeCopy, nowMs) ||
      shouldAutoResolveWaitingRound(probeCopy, nowMs) ||
      shouldAdvanceRevealingRound(probeCopy, nowMs)

    if (!needsLockedSync && probeCopy.status !== 'finished') {
      const participants = probeCopy.room_config?.participants || []
      const me = participants.find(p => !p.isBot && !p.hasLeft && p.playerId === actor.playerId)
      if (me) {
        const prevSeenMs = me.lastSeenAt ? new Date(me.lastSeenAt).getTime() : 0
        if (
          me.awaySince ||
          nowMs - prevSeenMs >= GEO_ROOM_LIFECYCLE_LIMITS.POLL_TOUCH_MIN_INTERVAL_MS
        ) {
          needsLockedSync = true
        }
      }
      if (!needsLockedSync && probeCopy.host_player_id === actor.playerId) {
        const prevHostSeenMs = probeCopy.room_config?.hostLastSeenAt
          ? new Date(probeCopy.room_config.hostLastSeenAt).getTime()
          : 0
        if (
          probeCopy.room_config?.hostAwaySince ||
          nowMs - prevHostSeenMs >= GEO_ROOM_LIFECYCLE_LIMITS.POLL_TOUCH_MIN_INTERVAL_MS
        ) {
          needsLockedSync = true
        }
      }
    }

    if (needsLockedSync) {
      let transitionedToFinished = false
      const atomicRes = await mutateGeoRoomAtomic(sb, room.id, async fresh => {
        const wasFinished = fresh.status === 'finished'
        const rec = reconcileGeoRoomState(fresh, nowMs, { skipRaceExpiryClose: true })
        let dirty = rec.mutated || rec.shouldClose

        // Touch presence lightly on polling without writing to DB on every 2.5s poll
        if (fresh.status !== 'finished') {
          const participants = fresh.room_config?.participants || []
          const me = participants.find(p => !p.isBot && !p.hasLeft && p.playerId === actor.playerId)
          if (me) {
            const prevSeenMs = me.lastSeenAt ? new Date(me.lastSeenAt).getTime() : 0
            if (
              me.awaySince ||
              nowMs - prevSeenMs >= GEO_ROOM_LIFECYCLE_LIMITS.POLL_TOUCH_MIN_INTERVAL_MS
            ) {
              me.lastSeenAt = nowIso
              me.awaySince = null
              fresh.room_config.lastActivityAt = nowIso
              dirty = true
            }
          }
          if (fresh.host_player_id === actor.playerId) {
            const prevHostSeenMs = fresh.room_config?.hostLastSeenAt
              ? new Date(fresh.room_config.hostLastSeenAt).getTime()
              : 0
            if (
              fresh.room_config?.hostAwaySince ||
              nowMs - prevHostSeenMs >= GEO_ROOM_LIFECYCLE_LIMITS.POLL_TOUCH_MIN_INTERVAL_MS
            ) {
              fresh.room_config.hostLastSeenAt = nowIso
              fresh.room_config.hostAwaySince = null
              fresh.room_config.lastActivityAt = nowIso
              dirty = true
            }
          }
        }

        if (fresh.status === 'playing' && fresh.room_config?.roundSync && !fresh.room_config.roundSync.countdownStartAt) {
          const syncBarrierRes = reconcileRoundSyncBarrier(fresh as any, nowMs)
          if (syncBarrierRes.mutated) dirty = true
        }

        if (fresh.mode === 'corrida_global' && fresh.status === 'playing') {
          const hasBots = (fresh.room_config?.participants || []).some(p => p.isBot)
          const hasSharedRaceClock = Boolean(fresh.room_config?.raceEndsAt)
          const syncRes = syncExpiredRaceParticipants(fresh as any, nowMs)
          const mutatedBots = hasBots && !hasSharedRaceClock
            ? await advanceGlobalRaceBots(sb, fresh, nowMs)
            : false
          if (isGlobalRaceRoomExpired(fresh as any, nowMs, 0)) {
            if (fresh.room_config) fresh.room_config.botsSimulatedToEnd = true
            fresh.status = 'finished'
            fresh.ended_at = new Date(nowMs).toISOString()
            fresh.room_config.closedReason = 'race_expired'
            if (hasBots && !hasSharedRaceClock) {
              await advanceGlobalRaceBots(sb, fresh, nowMs, { allowFinished: true })
            }
            dirty = true
          } else if (syncRes.mutated || mutatedBots) {
            dirty = true
          }
        }

        if (shouldAdvanceSurvivalBots(fresh, nowMs)) {
          const survRes = await advanceSurvivalBots(sb, fresh, nowMs)
          if (survRes.mutated) dirty = true
        }

        if (rec.shouldClose && hasUnresolvedSurvivalBotMatch(fresh)) {
          const anySub = (fresh.room_config?.participants || []).some(
            p => Object.keys(p.roundSubmissions || {}).length > 0
          )
          if (anySub) {
            await advanceSurvivalBots(sb, fresh, nowMs, { fastForward: true, allowFinished: true })
            dirty = true
          }
        }

        if (shouldAutoResolveWaitingRound(fresh, nowMs)) {
          const rMeta = fresh.rounds_payload[fresh.current_round]
          const dest = rMeta ? await resolveRoomDestination(sb, fresh, rMeta.destinationId) : null
          if (dest) {
            await resolveMultiplayerRound({
              sb,
              room: fresh,
              roundIndex: fresh.current_round,
              destination: dest,
              applyTimeoutToMissing: true,
            })
            fresh.room_config.lastActivityAt = nowIso
            dirty = true
          }
        }

        if (shouldAdvanceRevealingRound(fresh, nowMs)) {
          await advanceRevealingGeoRoom(sb, fresh, nowMs)
          fresh.room_config.lastActivityAt = nowIso
          dirty = true
        }

        return { dirty, result: !wasFinished && fresh.status === 'finished' }
      })
      if (atomicRes.room) {
        room = atomicRes.room
        transitionedToFinished = Boolean(atomicRes.result)
      }
      if (transitionedToFinished && room) {
        await finalizePendingGeoParticipants(sb, room, { onlyLeftParticipants: true })
      }
    }

    const requestedSpectateId =
      new URL(request.url).searchParams.get('spectatePlayerId')?.trim() || null
    const viewerPart = (room.room_config?.participants || []).find(
      p => p.playerId === actor.playerId
    )
    const canSpectateTarget = Boolean(
      actor.isStaff ||
        actor.isGuardianReadOnly ||
        actor.isMirrorSession ||
        Boolean(viewerPart?.hasLeft) ||
        (viewerPart?.eliminatedRound !== null && viewerPart?.eliminatedRound !== undefined) ||
        Boolean(viewerPart?.raceFinishedAt) ||
        Boolean(
          room.mode !== 'corrida_global' &&
            viewerPart &&
            !viewerPart.isBot &&
            !viewerPart.hasLeft &&
            viewerPart.roundSubmissions?.[String(room.current_round)]
        )
    )
    const sanitized = await sanitizeRoomForClient(sb, room, actor.playerId, {
      spectatePlayerId: canSpectateTarget ? requestedSpectateId : null,
    })
    return NextResponse.json({
      room: sanitized,
      actor: {
        playerId: actor.playerId,
        displayName: actor.displayName,
        isStaff: Boolean(actor.isStaff),
        isGuardianReadOnly: Boolean(actor.isGuardianReadOnly),
        isMirrorSession: Boolean(actor.isMirrorSession),
      },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao carregar sala.' }, { status: 500 })
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await context.params
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isGuardianReadOnly || actor.isMirrorSession) {
    return NextResponse.json({ error: 'Modo somente leitura não permite alterar a sala.' }, { status: 403 })
  }

  try {
    const decodedId = decodeURIComponent(roomId)
    const body = await request.json().catch(() => ({}))
    const action = String(body?.action || '')
    const sb = getAdminClient()
    const lockKey = await resolveGeoRoomLockKey(sb, decodedId)
    if (!lockKey) {
      return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 })
    }

    // Atomic CAS fast-path for round-start ready barrier (prevents lost updates across concurrent serverless workers)
    if (action === 'player_round_ready') {
      const atomicReady = await mutateGeoRoomAtomic(sb, lockKey, fresh => {
        const nowReadyMs = Date.now()
        const nowReadyIso = new Date(nowReadyMs).toISOString()
        const freshParts = fresh.room_config?.participants || []
        const activeMe = freshParts.find(
          p =>
            !p.isBot &&
            !p.hasLeft &&
            (p.eliminatedRound === null || p.eliminatedRound === undefined) &&
            p.playerId === actor.playerId
        )
        let dirty = false
        if (fresh.status === 'playing' && fresh.room_config?.roundSync) {
          const reqRound = Number(body?.roundIndex ?? fresh.current_round)
          if (fresh.room_config.roundSync.roundIndex === reqRound) {
            if (!Array.isArray(fresh.room_config.roundSync.readyPlayerIds)) {
              fresh.room_config.roundSync.readyPlayerIds = []
            }
            if (activeMe && !fresh.room_config.roundSync.readyPlayerIds.includes(activeMe.playerId)) {
              fresh.room_config.roundSync.readyPlayerIds.push(activeMe.playerId)
              dirty = true
            }
            const barrierRes = reconcileRoundSyncBarrier(fresh as any, nowReadyMs)
            if (barrierRes.mutated) dirty = true
            if (activeMe) {
              activeMe.lastSeenAt = nowReadyIso
              activeMe.awaySince = null
              fresh.room_config.lastActivityAt = nowReadyIso
              dirty = true
            }
            if (fresh.host_player_id === actor.playerId && fresh.room_config.hostAwaySince) {
              fresh.room_config.hostLastSeenAt = nowReadyIso
              fresh.room_config.hostAwaySince = null
              dirty = true
            }
          }
        }
        return {
          dirty,
          result: {
            barrierReleased: Boolean(fresh.room_config?.roundSync?.countdownStartAt),
          },
        }
      })
      if (!atomicReady.room) {
        return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 })
      }
      const sanitizedReady = await sanitizeRoomForClient(sb, atomicReady.room, actor.playerId)
      return NextResponse.json({
        room: sanitizedReady,
        roundSync: sanitizedReady.roundSync,
        barrierReleased: Boolean(atomicReady.result?.barrierReleased),
        serverNowMs: Date.now(),
        stateRev: Number(atomicReady.room.room_config?.stateRev || 0),
      })
    }

    return await withRoomLock(lockKey, async () => {
      const room = await loadGeoRoom(sb, lockKey)
      if (!room) {
        return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 })
      }
      const modeDef = GEOGUESS_MODES.find(m => m.id === room.mode) || GEOGUESS_MODES[0]
      const nowMs = Date.now()
      const nowIso = new Date(nowMs).toISOString()
      const isHostOrStaff = actor.isStaff || room.host_player_id === actor.playerId
      const participants = room.room_config?.participants || []

      const touchActorPresence = () => {
        if (!room.room_config) room.room_config = { mode: room.mode, segment: room.segment }
        room.room_config.lastActivityAt = nowIso
        const me = (room.room_config.participants || []).find(p => !p.isBot && p.playerId === actor.playerId)
        if (me) {
          me.lastSeenAt = nowIso
          me.awaySince = null
        }
        if (room.host_player_id === actor.playerId) {
          room.room_config.hostLastSeenAt = nowIso
          room.room_config.hostAwaySince = null
        }
      }

      let isMatchFinished = false
      let matchSummary = null
      let didAdvanceNextRound = false
      const tNextStart = action === 'next_round' ? performance.now() : 0

      if (action === 'heartbeat') {
        if (room.status !== 'finished') {
          const rec = reconcileGeoRoomState(room, nowMs)
          let shouldSave = rec.mutated || rec.shouldClose
          if (!rec.shouldClose) {
            const me = (room.room_config?.participants || []).find(
              p => !p.isBot && !p.hasLeft && p.playerId === actor.playerId
            )
            if (me) {
              const prevMs = me.lastSeenAt ? new Date(me.lastSeenAt).getTime() : 0
              if (
                me.awaySince ||
                nowMs - prevMs >= GEO_ROOM_LIFECYCLE_LIMITS.HEARTBEAT_WRITE_MIN_INTERVAL_MS
              ) {
                me.lastSeenAt = nowIso
                me.awaySince = null
                room.room_config.lastActivityAt = nowIso
                shouldSave = true
              }
            }
            if (room.host_player_id === actor.playerId) {
              const prevHostMs = room.room_config?.hostLastSeenAt
                ? new Date(room.room_config.hostLastSeenAt).getTime()
                : 0
              if (
                room.room_config?.hostAwaySince ||
                nowMs - prevHostMs >= GEO_ROOM_LIFECYCLE_LIMITS.HEARTBEAT_WRITE_MIN_INTERVAL_MS
              ) {
                room.room_config.hostLastSeenAt = nowIso
                room.room_config.hostAwaySince = null
                room.room_config.lastActivityAt = nowIso
                shouldSave = true
              }
            }
          }
          if (shouldSave) {
            await saveGeoRoom(sb, room)
          }
        }
        return NextResponse.json({
          ok: true,
          status: room.status,
          closedBeforeStart: Boolean(room.status === 'finished' && !room.started_at),
        })
      } else if (action === 'mark_away') {
        if (room.status !== 'finished') {
          const me = (room.room_config?.participants || []).find(
            p => !p.isBot && !p.hasLeft && p.playerId === actor.playerId
          )
          let touched = false
          if (me && !me.awaySince) {
            me.awaySince = nowIso
            touched = true
          }
          if (room.host_player_id === actor.playerId && !room.room_config?.hostAwaySince) {
            room.room_config.hostAwaySince = nowIso
            touched = true
          }
          if (touched) {
            await saveGeoRoom(sb, room)
          }
        }
        return NextResponse.json({ ok: true })
      } else if (action === 'leave_room') {
        const tLeaveStart = performance.now()
        const wasFinished = room.status === 'finished'
        const leaveRes = applyParticipantLeave(room, { playerId: actor.playerId, isStaff: actor.isStaff }, nowMs)
        if (
          leaveRes.closed &&
          !wasFinished &&
          room.mode === 'corrida_global' &&
          (room.started_at || room.room_config?.raceClockStartedAt)
        ) {
          const allParts = room.room_config.participants || []
          const hasBots = allParts.some(p => p.isBot)
          const hasAnyHumanSub = allParts.some(
            p => !p.isBot && Object.keys(p.roundSubmissions || {}).length > 0
          )
          if (hasBots && hasAnyHumanSub) {
            room.room_config.racePauseStartedAt = null
            room.room_config.botsSimulatedToEnd = true
            const endMs = room.room_config.raceEndsAt
              ? new Date(room.room_config.raceEndsAt).getTime()
              : nowMs
            await advanceGlobalRaceBots(sb, room, Math.max(nowMs, endMs), { allowFinished: true })
          }
        }
        if (
          leaveRes.needsSurvivalBotSimulation &&
          !wasFinished &&
          room.mode === 'sobrevivencia'
        ) {
          await advanceSurvivalBots(sb, room, nowMs, { fastForward: true, allowFinished: true })
        }
        if (leaveRes.checkRoundResolution && room.status === 'playing' && room.mode !== 'corrida_global') {
          const rKey = String(room.current_round)
          const aliveActiveHumans = (room.room_config?.participants || []).filter(
            p => !p.isBot && !p.hasLeft && p.eliminatedRound === null
          )
          const missingActive = aliveActiveHumans.filter(p => !p.roundSubmissions?.[rKey])
          if (aliveActiveHumans.length > 0 && missingActive.length === 0) {
            const rMeta = room.rounds_payload[room.current_round]
            const dest = rMeta ? await resolveRoomDestination(sb, room, rMeta.destinationId) : null
            if (dest) {
              await resolveMultiplayerRound({
                sb,
                room,
                roundIndex: room.current_round,
                destination: dest,
                applyTimeoutToMissing: true,
              })
            }
          }
        }
        let advancedRound = false
        if (room.status === 'revealing' && shouldAdvanceRevealingRound(room, nowMs)) {
          await advanceRevealingGeoRoom(sb, room, nowMs)
          advancedRound = true
        }
        if (leaveRes.mutated || advancedRound) {
          await saveGeoRoom(sb, room)
        }
        if (!wasFinished && room.status === 'finished') {
          const roomSnapshot = structuredClone(room)
          after(async () => {
            try {
              await finalizePendingGeoParticipants(sb, roomSnapshot, { onlyLeftParticipants: true })
            } catch (err) {
              console.error('[geoguess] deferred leave finalize error:', err)
            }
          })
        }
        let advancePayload: {
          roundIndex: number
          status: string
          mediaToken: string | null
          isPanorama360: boolean
          isHistoricalMode: boolean
          hasHistoricalImage: boolean
        } | null = null
        if (advancedRound && room.status === 'playing') {
          const nextMeta = room.rounds_payload[room.current_round]
          const dest = nextMeta ? await resolveRoomDestination(sb, room, nextMeta.destinationId) : null
          if (dest) {
            const useHistorical = Boolean(modeDef.isHistoricalMode && dest.imageHistoricalUrl)
            const slot: 'primary' | 'historical' = useHistorical ? 'historical' : 'primary'
            const isDyn = dest.id.startsWith('inf_')
            advancePayload = {
              roundIndex: room.current_round,
              status: room.status,
              mediaToken: createGeoMediaToken(dest.id, slot, isDyn ? room.id : undefined, isDyn ? 0 : undefined),
              isPanorama360: Boolean(dest.isPanorama360),
              isHistoricalMode: useHistorical,
              hasHistoricalImage: Boolean(dest.imageHistoricalUrl),
            }
            warmGeoMediaTiles(dest, 6)
          }
        }
        const dur = (performance.now() - tLeaveStart).toFixed(1)
        return NextResponse.json(
          {
            ok: true,
            closed: room.status === 'finished',
            pendingSettlement: room.status !== 'finished',
            advancedRound,
            ...(advancePayload ? { advancePayload } : {}),
          },
          { headers: { 'Server-Timing': `leave_room;dur=${dur}` } }
        )
      }

      if (action === 'start_match') {
        if (!isHostOrStaff) {
          return NextResponse.json({ error: 'Apenas o host pode iniciar.' }, { status: 403 })
        }
        reconcileGeoRoomState(room, nowMs)
        if (room.status === 'finished') {
          await saveGeoRoom(sb, room)
          return NextResponse.json({ error: 'Esta sala foi encerrada.' }, { status: 409 })
        }
        if (room.status !== 'waiting') {
          return NextResponse.json({ error: 'A partida já foi iniciada.' }, { status: 409 })
        }
        const activeHumans = (room.room_config?.participants || []).filter(p => !p.isBot && !p.hasLeft)
        if (
          modeDef.isMultiplayer &&
          activeHumans.length < 2
        ) {
          return NextResponse.json(
            { error: 'Aguarde pelo menos 2 jogadores humanos na sala para iniciar!' },
            { status: 400 }
          )
        }
        if (room.mode === 'world_battle' && roomUsesTeams(room.mode, room.room_config?.teamFormat)) {
          const blueCount = activeHumans.filter(p => p.team === 'Equipe Azul').length
          const amberCount = activeHumans.filter(p => p.team === 'Equipe Âmbar').length
          if (blueCount < 1 || amberCount < 1) {
            return NextResponse.json(
              { error: 'Cada equipe precisa ter pelo menos 1 jogador humano para iniciar a Batalha!' },
              { status: 400 }
            )
          }
        }
        const syncBarrier = createRoundSyncBarrier(
          0,
          activeHumans.map(p => p.playerId),
          nowMs
        )
        room.status = 'playing'
        room.current_round = 0
        room.started_at = nowIso
        room.round_started_at = syncBarrier ? null : nowIso
        room.room_config.roundSync = syncBarrier
        touchActorPresence()
        if (room.mode === 'corrida_global') {
          const totalSec = Number(room.room_config?.totalTimeSec || room.round_duration_sec || 180)
          room.room_config.totalTimeSec = totalSec
          room.room_config.noRoundTimer = true
          room.room_config.racePausedTotalMs = 0
          room.room_config.racePauseStartedAt = null
          if (syncBarrier) {
            // Clocks will be stamped simultaneously for all humans when roundSync releases
            room.room_config.raceClockStartedAt = null
            room.room_config.raceEndsAt = null
            for (const p of activeHumans) {
              p.currentRoundIndex = 0
              p.raceClockStartedAt = null
              p.raceEndsAt = null
              p.racePauseStartedAt = null
              p.racePausedTotalMs = 0
              p.raceFinishedAt = null
            }
          } else {
            const clockStartMs = nowMs + 4500
            const clockStartIso = new Date(clockStartMs).toISOString()
            const endsAtIso = new Date(clockStartMs + totalSec * 1000).toISOString()
            room.room_config.raceClockStartedAt = clockStartIso
            room.room_config.raceEndsAt = endsAtIso
            for (const p of activeHumans) {
              p.currentRoundIndex = 0
              p.raceClockStartedAt = clockStartIso
              p.raceEndsAt = endsAtIso
              p.racePauseStartedAt = null
              p.racePausedTotalMs = 0
              p.raceFinishedAt = null
            }
          }
        }
        await saveGeoRoom(sb, room)
        const r0Meta = room.rounds_payload[0]
        if (r0Meta) {
          void resolveRoomDestination(sb, room, r0Meta.destinationId)
            .then(d => warmGeoMediaTiles(d, 6))
            .catch(() => undefined)
        }
      } else if (action === 'player_round_ready') {
        const activeMe = participants.find(
          p =>
            !p.isBot &&
            !p.hasLeft &&
            (p.eliminatedRound === null || p.eliminatedRound === undefined) &&
            p.playerId === actor.playerId
        )
        if (room.status === 'playing' && room.room_config?.roundSync) {
          const reqRound = Number(body?.roundIndex ?? room.current_round)
          if (room.room_config.roundSync.roundIndex === reqRound) {
            if (activeMe && !room.room_config.roundSync.readyPlayerIds.includes(activeMe.playerId)) {
              room.room_config.roundSync.readyPlayerIds.push(activeMe.playerId)
            }
            reconcileRoundSyncBarrier(room as any, nowMs)
            touchActorPresence()
            await saveGeoRoom(sb, room)
          }
        }
        const sanitizedReady = await sanitizeRoomForClient(sb, room, actor.playerId)
        return NextResponse.json({
          room: sanitizedReady,
          barrierReleased: Boolean(room.room_config?.roundSync?.countdownStartAt),
        })
      } else if (action === 'race_clock_start') {
        const activeMe = participants.find(p => !p.isBot && !p.hasLeft && p.playerId === actor.playerId)
        if (!isHostOrStaff && !activeMe) {
          return NextResponse.json({ error: 'Sem permissão para controlar o cronômetro.' }, { status: 403 })
        }
        if (room.mode === 'corrida_global' && room.status === 'playing' && !room.room_config?.raceEndsAt) {
          const nowMs = Date.now()
          const nowIso = new Date(nowMs).toISOString()
          const totalMs = getGlobalRaceTotalMs(room as any)
          let mutated = false
          if (activeMe && !activeMe.raceClockStartedAt && !activeMe.raceFinishedAt) {
            activeMe.raceClockStartedAt = nowIso
            activeMe.raceEndsAt = new Date(nowMs + totalMs).toISOString()
            activeMe.racePausedTotalMs = 0
            activeMe.racePauseStartedAt = null
            activeMe.raceFinishedAt = null
            mutated = true
          }
          if (!room.room_config.raceClockStartedAt) {
            room.room_config.raceClockStartedAt = nowIso
            room.started_at = nowIso
            room.room_config.raceEndsAt = new Date(nowMs + totalMs).toISOString()
            room.room_config.racePausedTotalMs = 0
            room.room_config.racePauseStartedAt = null
            mutated = true
          }
          if (mutated) {
            await saveGeoRoom(sb, room)
          }
        }
      } else if (action === 'race_clock_pause') {
        const activeMe = participants.find(p => !p.isBot && !p.hasLeft && p.playerId === actor.playerId)
        if (!isHostOrStaff && !activeMe) {
          return NextResponse.json({ error: 'Sem permissão para pausar o cronômetro.' }, { status: 403 })
        }
        const totalMs = getGlobalRaceTotalMs(room as any)
        const maxTotalPauseMs = Math.min(90_000, Math.round(totalMs * 0.5))
        if (room.mode === 'corrida_global' && room.status === 'playing') {
          const pauseIso = new Date(nowMs).toISOString()
          let mutated = false
          if (
            activeMe &&
            activeMe.raceClockStartedAt &&
            !activeMe.racePauseStartedAt &&
            !activeMe.raceFinishedAt &&
            Number(activeMe.racePausedTotalMs || 0) < maxTotalPauseMs
          ) {
            activeMe.racePauseStartedAt = pauseIso
            mutated = true
          }
          const humanCount = participants.filter(p => !p.isBot && !p.hasLeft).length
          if (
            humanCount <= 1 &&
            room.room_config.raceClockStartedAt &&
            !room.room_config.racePauseStartedAt &&
            Number(room.room_config.racePausedTotalMs || 0) < maxTotalPauseMs
          ) {
            room.room_config.racePauseStartedAt = pauseIso
            mutated = true
          }
          if (mutated) {
            await saveGeoRoom(sb, room)
          }
        }
        if (body?.light === true) {
          return NextResponse.json({
            ok: true,
            racePaused: Boolean(activeMe?.racePauseStartedAt),
            raceRemainingMs: activeMe
              ? getParticipantRaceRemainingMs(activeMe, totalMs, nowMs)
              : totalMs,
          })
        }
      } else if (action === 'race_clock_resume') {
        const activeMe = participants.find(p => !p.isBot && !p.hasLeft && p.playerId === actor.playerId)
        if (!isHostOrStaff && !activeMe) {
          return NextResponse.json({ error: 'Sem permissão para retomar o cronômetro.' }, { status: 403 })
        }
        const totalMs = getGlobalRaceTotalMs(room as any)
        const maxTotalPauseMs = Math.min(90_000, Math.round(totalMs * 0.5))
        if (room.mode === 'corrida_global' && room.status === 'playing') {
          let mutated = false
          if (activeMe && activeMe.racePauseStartedAt && !activeMe.raceFinishedAt) {
            const pauseStartMs = new Date(activeMe.racePauseStartedAt).getTime()
            const rawDeltaMs = Math.max(0, nowMs - pauseStartMs)
            const curPausedTotal = Number(activeMe.racePausedTotalMs || 0)
            // Cap single pause at 25s AND cumulative pause budget across the match
            const deltaMs = Math.max(0, Math.min(maxTotalPauseMs - curPausedTotal, Math.min(25_000, rawDeltaMs)))
            activeMe.racePausedTotalMs = curPausedTotal + deltaMs
            if (activeMe.raceClockStartedAt) {
              const startMs = new Date(activeMe.raceClockStartedAt).getTime()
              const newPersonalEndMs = startMs + totalMs + activeMe.racePausedTotalMs
              activeMe.raceEndsAt = new Date(newPersonalEndMs).toISOString()
              const currentRoomEndMs = room.room_config.raceEndsAt
                ? new Date(room.room_config.raceEndsAt).getTime()
                : 0
              if (newPersonalEndMs > currentRoomEndMs) {
                room.room_config.raceEndsAt = activeMe.raceEndsAt
              }
            }
            activeMe.racePauseStartedAt = null
            mutated = true
          }
          const humanCount = participants.filter(p => !p.isBot && !p.hasLeft).length
          if (humanCount <= 1 && room.room_config.racePauseStartedAt && room.room_config.raceEndsAt) {
            const pauseStartMs = new Date(room.room_config.racePauseStartedAt).getTime()
            const curRoomPaused = Number(room.room_config.racePausedTotalMs || 0)
            const deltaMs = Math.max(
              0,
              Math.min(25_000, Math.max(0, nowMs - pauseStartMs), maxTotalPauseMs - curRoomPaused)
            )
            room.room_config.racePausedTotalMs = curRoomPaused + deltaMs
            room.room_config.raceEndsAt = new Date(new Date(room.room_config.raceEndsAt).getTime() + deltaMs).toISOString()
            room.room_config.racePauseStartedAt = null
            mutated = true
          }
          if (mutated) {
            await saveGeoRoom(sb, room)
          }
        }
        if (body?.light === true) {
          return NextResponse.json({
            ok: true,
            racePaused: Boolean(activeMe?.racePauseStartedAt),
            raceRemainingMs: activeMe
              ? getParticipantRaceRemainingMs(activeMe, totalMs, nowMs)
              : totalMs,
          })
        }
      } else if (action === 'update_bots' || action === 'fill_bots') {
        return NextResponse.json(
          { error: 'Bots foram desativados no multiplayer. As partidas são exclusivas entre jogadores humanos.' },
          { status: 400 }
        )
      } else if (action === 'select_team') {
        if (room.status !== 'waiting') {
          return NextResponse.json({ error: 'Só é possível trocar de equipe no lobby de espera.' }, { status: 400 })
        }
        if (!roomUsesTeams(room.mode, room.room_config?.teamFormat)) {
          return NextResponse.json({ error: 'Esta sala não utiliza equipes.' }, { status: 400 })
        }
        const team = body?.team === 'Equipe Âmbar' ? 'Equipe Âmbar' : 'Equipe Azul'
        const me = participants.find(p => !p.hasLeft && p.playerId === actor.playerId)
        if (me && me.team !== team) {
          const sourceTeam = me.team === 'Equipe Âmbar' ? 'Equipe Âmbar' : me.team === 'Equipe Azul' ? 'Equipe Azul' : (team === 'Equipe Âmbar' ? 'Equipe Azul' : 'Equipe Âmbar')
          const teamSize = room.room_config?.teamSize || null
          const targetMembers = participants.filter(p => !p.hasLeft && p.team === team)
          if (teamSize && targetMembers.length >= teamSize) {
            // Try swapping with a bot in the target team
            const botInTarget = targetMembers.find(p => p.isBot)
            if (!botInTarget) {
              return NextResponse.json({ error: `${team} já está completa!` }, { status: 409 })
            }
            botInTarget.team = sourceTeam
          }
          me.team = team
          touchActorPresence()
          await saveGeoRoom(sb, room)
        }
      } else if (action === 'move_participant_team') {
        if (!isHostOrStaff) {
          return NextResponse.json({ error: 'Apenas o host pode mover jogadores entre equipes.' }, { status: 403 })
        }
        if (room.status !== 'waiting') {
          return NextResponse.json({ error: 'Só é possível organizar equipes no lobby de espera.' }, { status: 400 })
        }
        if (!roomUsesTeams(room.mode, room.room_config?.teamFormat)) {
          return NextResponse.json({ error: 'Esta sala não utiliza equipes.' }, { status: 400 })
        }
        const team = body?.team === 'Equipe Âmbar' ? 'Equipe Âmbar' : 'Equipe Azul'
        const targetPlayerId = String(body?.targetPlayerId || '')
        const target = participants.find(p => !p.hasLeft && p.playerId === targetPlayerId)
        if (!target) {
          return NextResponse.json({ error: 'Jogador não encontrado na sala.' }, { status: 404 })
        }
        if (target.team !== team) {
          const sourceTeam = target.team === 'Equipe Âmbar' ? 'Equipe Âmbar' : 'Equipe Azul'
          const swapWithPlayerId = body?.swapWithPlayerId ? String(body.swapWithPlayerId) : null
          let swapped = false

          if (swapWithPlayerId) {
            const swapPeer = participants.find(
              p => !p.hasLeft && p.playerId === swapWithPlayerId && p.team === team
            )
            if (swapPeer) {
              swapPeer.team = sourceTeam
              target.team = team
              swapped = true
            }
          }

          if (!swapped) {
            const teamSize = room.room_config?.teamSize || null
            const targetMembers = participants.filter(p => !p.hasLeft && p.team === team)
            if (teamSize && targetMembers.length >= teamSize) {
              const swapCandidate =
                targetMembers.find(p => p.isBot) ||
                targetMembers.find(p => !p.isHost) ||
                targetMembers[targetMembers.length - 1]
              if (swapCandidate) {
                swapCandidate.team = sourceTeam
              }
            }
            target.team = team
          }

          touchActorPresence()
          await saveGeoRoom(sb, room)
        }
      } else if (action === 'shuffle_teams') {
        if (!isHostOrStaff) {
          return NextResponse.json({ error: 'Apenas o host pode embaralhar as equipes.' }, { status: 403 })
        }
        if (room.status !== 'waiting') {
          return NextResponse.json({ error: 'Só é possível organizar equipes no lobby de espera.' }, { status: 400 })
        }
        if (!roomUsesTeams(room.mode, room.room_config?.teamFormat)) {
          return NextResponse.json({ error: 'Esta sala não utiliza equipes.' }, { status: 400 })
        }
        const active = participants.filter(p => !p.hasLeft)
        if (active.length >= 2) {
          const prevSignature = active.map(p => `${p.playerId}:${p.team}`).join('|')
          const teamSize = room.room_config?.teamSize || null
          const maxCap = teamSize ?? active.length
          const isOdd = active.length % 2 === 1
          const blueTarget = Math.min(
            maxCap,
            isOdd && Math.random() < 0.5 ? Math.floor(active.length / 2) : Math.ceil(active.length / 2)
          )

          let shuffled = [...active]
          for (let attempt = 0; attempt < 6; attempt++) {
            const candidate = [...active]
            for (let i = candidate.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1))
              const tmp = candidate[i]
              candidate[i] = candidate[j]
              candidate[j] = tmp
            }
            const nextSignature = active
              .map(p => {
                const idx = candidate.findIndex(c => c.playerId === p.playerId)
                const nextTeam = idx < blueTarget ? 'Equipe Azul' : 'Equipe Âmbar'
                return `${p.playerId}:${nextTeam}`
              })
              .join('|')
            shuffled = candidate
            if (nextSignature !== prevSignature) break
          }

          shuffled.forEach((p, idx) => {
            p.team = idx < blueTarget ? 'Equipe Azul' : 'Equipe Âmbar'
          })
          touchActorPresence()
          await saveGeoRoom(sb, room)
        }
      } else if (action === 'resolve_round_timeout') {
        const activeMe = participants.find(p => !p.isBot && !p.hasLeft && p.playerId === actor.playerId)
        if (!isHostOrStaff && !activeMe) {
          return NextResponse.json({ error: 'Sem permissão para resolver esta rodada.' }, { status: 403 })
        }
        if (room.status === 'playing' && room.mode !== 'corrida_global') {
          const rKey = String(room.current_round)
          const rMeta = room.rounds_payload[room.current_round]
          const effectiveDurationSec =
            getGeoEventTimeOverrideSec(rMeta?.eventId, room.room_config?.eventEffects) ??
            Number(room.round_duration_sec || 60)
          const missingHumans = participants.filter(
            p => !p.isBot && !p.hasLeft && p.eliminatedRound === null && !p.roundSubmissions?.[rKey]
          )
          const maxExtraSec = missingHumans.reduce(
            (mx, p) => Math.max(mx, Number(p.activeRoundPowers?.[rKey]?.tempo_extra?.extraSeconds || 0)),
            0
          )
          const roundStartMs = room.round_started_at ? new Date(room.round_started_at).getTime() : 0
          const clockExpired =
            !room.room_config?.noRoundTimer &&
            roundStartMs > 0 &&
            Date.now() >= roundStartMs + (effectiveDurationSec + maxExtraSec + 10) * 1000
          if (actor.isStaff || clockExpired) {
            const dest = rMeta ? await resolveRoomDestination(sb, room, rMeta.destinationId) : null
            if (dest) {
              const { shouldFinish } = await resolveMultiplayerRound({
                sb,
                room,
                roundIndex: room.current_round,
                destination: dest,
                applyTimeoutToMissing: true,
              })
              await saveGeoRoom(sb, room)
              if (shouldFinish) {
                isMatchFinished = true
                await finalizePendingGeoParticipants(sb, room, {
                  onlyLeftParticipants: true,
                  excludePlayerIds: [actor.playerId],
                })
                matchSummary = await ensurePlayerReceiptAndSummary(sb, room, actor)
              }
            }
          }
        }
      } else if (action === 'next_round') {
        if (room.mode === 'corrida_global') {
          return NextResponse.json({ error: 'Corrida Global avança automaticamente por jogador.' }, { status: 400 })
        }
        const me = participants.find(p => p.playerId === actor.playerId)
        const activeMe = participants.find(
          p =>
            !p.isBot &&
            !p.hasLeft &&
            (p.eliminatedRound === null || p.eliminatedRound === undefined) &&
            p.playerId === actor.playerId
        )
        if (
          room.mode === 'sobrevivencia' &&
          !actor.isStaff &&
          (!me || me.eliminatedRound !== null || me.hasLeft)
        ) {
          return NextResponse.json(
            { error: 'Você foi eliminado. A arena continuará automaticamente com os sobreviventes.' },
            { status: 403 }
          )
        }
        const canVoteReady =
          Boolean(activeMe) || actor.isStaff || (!modeDef.isMultiplayer && isHostOrStaff)

        if (!canVoteReady) {
          return NextResponse.json({ error: 'Apenas jogadores ativos podem avançar para a próxima rodada.' }, { status: 403 })
        }
        if (room.status === 'playing') {
          const currentSanitized = await sanitizeRoomForClient(sb, room, actor.playerId)
          return NextResponse.json({ room: currentSanitized, advanced: true })
        }
        if (room.status === 'finished') {
          didAdvanceNextRound = true
          isMatchFinished = true
          matchSummary = await ensurePlayerReceiptAndSummary(sb, room, actor)
        } else if (room.status !== 'revealing') {
          return NextResponse.json({ error: 'A rodada ainda não foi revelada.' }, { status: 409 })
        } else {
          const aliveHumansInSurv =
            room.mode === 'sobrevivencia'
              ? participants.filter(p => !p.isBot && !p.hasLeft && p.eliminatedRound === null)
              : []
          if (room.mode === 'sobrevivencia' && aliveHumansInSurv.length === 0) {
            const survRes = await advanceSurvivalBots(sb, room, nowMs, {
              fastForward: Boolean(body?.fastForward),
            })
            await saveGeoRoom(sb, room)
            didAdvanceNextRound = true
            if (survRes.finished) {
              isMatchFinished = true
              await finalizePendingGeoParticipants(sb, room, {
                onlyLeftParticipants: true,
                excludePlayerIds: [actor.playerId],
              })
              matchSummary = await ensurePlayerReceiptAndSummary(sb, room, actor)
            }
          } else {
            if (typeof body?.roundIndex === 'number' && body.roundIndex !== room.current_round) {
              const sanitizedStale = await sanitizeRoomForClient(sb, room, actor.playerId)
              return NextResponse.json({ room: sanitizedStale, advanced: false })
            }
            if (!room.room_config) {
              room.room_config = { mode: room.mode, segment: room.segment }
            }
            if (
              !room.room_config.nextRoundReady ||
              room.room_config.nextRoundReady.roundIndex !== room.current_round
            ) {
              room.room_config.nextRoundReady = {
                roundIndex: room.current_round,
                readyPlayerIds: [],
                openedAt: nowIso,
              }
            }
            if (
              activeMe &&
              !room.room_config.nextRoundReady.readyPlayerIds.includes(activeMe.playerId)
            ) {
              room.room_config.nextRoundReady.readyPlayerIds.push(activeMe.playerId)
            }
            touchActorPresence()

            const staffForceAdvance = Boolean(actor.isStaff && !activeMe)
            const readyToAdvance =
              staffForceAdvance ||
              !modeDef.isMultiplayer ||
              shouldAdvanceRevealingRound(room, nowMs)

            if (readyToAdvance) {
              const advRes = await advanceRevealingGeoRoom(sb, room, nowMs)
              await saveGeoRoom(sb, room)
              didAdvanceNextRound = true
              if (advRes.finished) {
                isMatchFinished = true
                await finalizePendingGeoParticipants(sb, room, {
                  onlyLeftParticipants: true,
                  excludePlayerIds: [actor.playerId],
                })
                matchSummary = await ensurePlayerReceiptAndSummary(sb, room, actor)
              } else {
                const nextMeta = room.rounds_payload[advRes.nextIdx]
                if (nextMeta) {
                  void resolveRoomDestination(sb, room, nextMeta.destinationId)
                    .then(d => warmGeoMediaTiles(d, 6))
                    .catch(() => undefined)
                }
              }
            } else {
              await saveGeoRoom(sb, room)
              didAdvanceNextRound = false
              if (body?.lightVote === true) {
                const aliveHumansNow = participants.filter(
                  p =>
                    !p.isBot &&
                    !p.hasLeft &&
                    (p.eliminatedRound === null || p.eliminatedRound === undefined)
                )
                const readySetNow = new Set(room.room_config.nextRoundReady?.readyPlayerIds || [])
                const readyIdsNow = aliveHumansNow
                  .filter(p => readySetNow.has(p.playerId))
                  .map(p => p.playerId)
                const compactNextRoundReady = {
                  roundIndex: room.current_round,
                  readyPlayerIds: readyIdsNow,
                  readyCount: readyIdsNow.length,
                  totalExpected: aliveHumansNow.length,
                  myReady: readySetNow.has(actor.playerId),
                  players: aliveHumansNow.map(p => ({
                    playerId: p.playerId,
                    playerName: p.playerName,
                    avatarUrl: p.avatarUrl || null,
                    ready: readySetNow.has(p.playerId),
                  })),
                }
                const dur = (performance.now() - tNextStart).toFixed(1)
                return NextResponse.json(
                  {
                    ok: true,
                    advanced: false,
                    nextRoundReady: compactNextRoundReady,
                  },
                  { headers: { 'Server-Timing': `next_vote;dur=${dur}` } }
                )
              }
            }
          }
        }
      } else if (action === 'advance_survival_bots') {
        const me = participants.find(p => p.playerId === actor.playerId)
        if (!isHostOrStaff && !me) {
          return NextResponse.json({ error: 'Você não participou desta sala.' }, { status: 403 })
        }
        if (room.mode !== 'sobrevivencia') {
          return NextResponse.json(
            { error: 'Ação disponível apenas no modo Sobrevivência.' },
            { status: 400 }
          )
        }
        const aliveHumansInSurv = participants.filter(
          p => !p.isBot && !p.hasLeft && p.eliminatedRound === null
        )
        if (aliveHumansInSurv.length > 0 && room.status !== 'finished') {
          return NextResponse.json(
            { error: 'Ainda há jogadores humanos vivos na arena.' },
            { status: 409 }
          )
        }
        if (room.status !== 'finished') {
          const simRes = await advanceSurvivalBots(sb, room, nowMs, {
            fastForward: body?.fastForward !== false,
          })
          if (simRes.mutated) {
            await saveGeoRoom(sb, room)
          }
        }
        if (room.status === 'finished') {
          isMatchFinished = true
          await finalizePendingGeoParticipants(sb, room, {
            onlyLeftParticipants: true,
            excludePlayerIds: [actor.playerId],
          })
          matchSummary = await ensurePlayerReceiptAndSummary(sb, room, actor)
        }
      } else if (action === 'finish_race') {
        const activeMe = participants.find(p => !p.isBot && !p.hasLeft && p.playerId === actor.playerId)
        if (!isHostOrStaff && !activeMe) {
          return NextResponse.json({ error: 'Sem permissão para finalizar esta corrida.' }, { status: 403 })
        }
        if (room.mode === 'corrida_global') {
          const isStaffForce = Boolean(actor.isStaff && body?.forceFinish === true)
          const hasSharedRaceClock = Boolean(room.room_config?.raceEndsAt)
          const endsAtMs = hasSharedRaceClock ? new Date(room.room_config!.raceEndsAt!).getTime() : 0
          const hasPersonalClock = Boolean(activeMe?.raceClockStartedAt || activeMe?.raceFinishedAt)
          const totalMs = getGlobalRaceTotalMs(room as any)
          const myRemMs = hasPersonalClock
            ? getParticipantRaceRemainingMs(activeMe, totalMs, nowMs)
            : hasSharedRaceClock
              ? Math.max(0, endsAtMs - nowMs)
              : 0
          if (!isStaffForce && room.status !== 'finished') {
            if (hasPersonalClock ? myRemMs > 1500 : hasSharedRaceClock && endsAtMs > 0 && nowMs < endsAtMs - 1000) {
              return NextResponse.json({ error: 'O cronômetro da corrida ainda está ativo.' }, { status: 400 })
            }
          }
          if (activeMe && !activeMe.raceFinishedAt) {
            activeMe.raceFinishedAt = new Date(nowMs).toISOString()
            activeMe.racePauseStartedAt = null
          }
          syncExpiredRaceParticipants(room as any, nowMs)
          const activeHumans = participants.filter(p => !p.isBot && !p.hasLeft)
          const allHumansMarkedDone =
            activeHumans.length > 0 && activeHumans.every(p => Boolean(p.raceFinishedAt))
          const allFinished =
            isStaffForce ||
            room.status === 'finished' ||
            allHumansMarkedDone ||
            isGlobalRaceRoomExpired(room as any, nowMs, 0)
          if (allFinished) {
            const wasFinished = room.status === 'finished'
            if (room.room_config) {
              room.room_config.botsSimulatedToEnd = true
            }
            if (!wasFinished) {
              room.status = 'finished'
              room.ended_at = new Date(nowMs).toISOString()
              room.room_config.closedReason = isStaffForce ? 'host_closed' : 'race_expired'
            }
            if (!hasSharedRaceClock) {
              await advanceGlobalRaceBots(sb, room, nowMs, { allowFinished: true })
            }
            await saveGeoRoom(sb, room)
            if (!wasFinished) {
              await finalizePendingGeoParticipants(sb, room, {
                onlyLeftParticipants: true,
                excludePlayerIds: [actor.playerId],
              })
            }
            isMatchFinished = true
            matchSummary = await ensurePlayerReceiptAndSummary(sb, room, actor)
          } else {
            if (!hasSharedRaceClock) {
              await advanceGlobalRaceBots(sb, room, nowMs)
            }
            await saveGeoRoom(sb, room)
            const sanitizedWait = await sanitizeRoomForClient(sb, room, actor.playerId)
            return NextResponse.json({
              room: sanitizedWait,
              isMatchFinished: false,
              waitingForRaceFinishers: true,
              matchSummary: null,
            })
          }
        }
      } else if (action === 'claim_summary') {
        const me = participants.find(p => p.playerId === actor.playerId)
        if (!actor.isStaff && !me) {
          return NextResponse.json({ error: 'Você não participou desta sala.' }, { status: 403 })
        }
        if (!room.started_at) {
          const sanitizedEarly = await sanitizeRoomForClient(sb, room, actor.playerId)
          return NextResponse.json({ room: sanitizedEarly, isMatchFinished: true, matchSummary: null })
        }
        const anyMatchSubmission = participants.some(p => Object.keys(p.roundSubmissions || {}).length > 0)
        if (!anyMatchSubmission) {
          const sanitizedEarly = await sanitizeRoomForClient(sb, room, actor.playerId)
          return NextResponse.json({ room: sanitizedEarly, isMatchFinished: true, matchSummary: null })
        }
        if (room.status === 'finished') {
          isMatchFinished = true
          matchSummary = await ensurePlayerReceiptAndSummary(sb, room, actor)
        } else {
          const sanitizedOpen = await sanitizeRoomForClient(sb, room, actor.playerId)
          return NextResponse.json({
            room: sanitizedOpen,
            isMatchFinished: false,
            pendingSettlement: true,
            matchSummary: null,
          })
        }
      } else if (action === 'coop_message') {
        if (room.mode !== 'expedicao_cooperativa') {
          return NextResponse.json({ error: 'Chat disponível apenas no modo Cooperativo.' }, { status: 400 })
        }
        const activeMe = participants.find(p => !p.isBot && !p.hasLeft && p.playerId === actor.playerId)
        if (!isHostOrStaff && !activeMe) {
          return NextResponse.json({ error: 'Apenas jogadores ativos da sala podem enviar mensagens.' }, { status: 403 })
        }
        const text = String(body?.text || '').trim().slice(0, 180)
        if (text) {
          room.room_config.coopMessages = [
            ...(room.room_config.coopMessages || []).slice(-29),
            {
              id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              playerId: actor.playerId,
              playerName: actor.displayName.split(' ')[0],
              team: activeMe?.team || 'Equipe Azul',
              text,
              ts: Date.now(),
            },
          ]
          touchActorPresence()
          await saveGeoRoom(sb, room)
        }
      } else if (action === 'rematch') {
        const result = await resolveOrCreateGeoRematchRoom({
          sb,
          oldRoom: room,
          actor,
        })
        if (result.statusError) {
          return NextResponse.json(
            { error: result.statusError.error },
            { status: result.statusError.status }
          )
        }
        const sessionToken = createGeoSessionToken(actor.playerId, result.room.id)
        const sanitizedRematch = await sanitizeRoomForClient(sb, result.room, actor.playerId)
        return NextResponse.json({
          room: sanitizedRematch,
          sessionToken,
          rematchCreated: result.rematchCreated,
          joinedExistingRematch: result.joinedExistingRematch,
          isSpectator: Boolean(actor.isStaff),
          actor: {
            playerId: actor.playerId,
            displayName: actor.displayName,
            isStaff: Boolean(actor.isStaff),
            isGuardianReadOnly: Boolean(actor.isGuardianReadOnly),
            isMirrorSession: Boolean(actor.isMirrorSession),
          },
        })
      } else if (action === 'close_room') {
        const tCloseStart = performance.now()
        if (!isHostOrStaff) return NextResponse.json({ error: 'Sem permissão para encerrar.' }, { status: 403 })
        const wasFinished = room.status === 'finished'
        room.status = 'finished'
        room.ended_at = nowIso
        room.room_config.closedReason = 'host_closed'
        await saveGeoRoom(sb, room)
        if (!wasFinished && room.started_at) {
          const roomSnapshot = structuredClone(room)
          after(async () => {
            try {
              await finalizePendingGeoParticipants(sb, roomSnapshot, {
                onlyLeftParticipants: true,
                excludePlayerIds: [actor.playerId],
              })
            } catch (err) {
              console.error('[geoguess] deferred close finalize error:', err)
            }
          })
        }
        const dur = (performance.now() - tCloseStart).toFixed(1)
        return NextResponse.json(
          { ok: true, closed: true },
          { headers: { 'Server-Timing': `close_room;dur=${dur}` } }
        )
      }

      const sanitized = await sanitizeRoomForClient(sb, room, actor.playerId, {
        ...(matchSummary ? { prebuiltFinishedSummary: matchSummary } : {}),
      })
      const extraHeaders =
        action === 'next_round' && tNextStart > 0
          ? { 'Server-Timing': `next_round;dur=${(performance.now() - tNextStart).toFixed(1)}` }
          : undefined
      return NextResponse.json(
        {
          room: sanitized,
          ...(action === 'next_round' ? { advanced: didAdvanceNextRound } : {}),
          ...(isMatchFinished ? { isMatchFinished: true, matchSummary } : matchSummary ? { matchSummary } : {}),
        },
        extraHeaders ? { headers: extraHeaders } : undefined
      )
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar sala.' }, { status: 500 })
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await context.params
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isGuardianReadOnly || actor.isMirrorSession) {
    return NextResponse.json({ error: 'Modo somente leitura não permite encerrar salas.' }, { status: 403 })
  }

  try {
    const sb = getAdminClient()
    const decodedId = decodeURIComponent(roomId)
    const lockKey = await resolveGeoRoomLockKey(sb, decodedId)
    if (!lockKey) return NextResponse.json({ ok: true })
    return await withRoomLock(lockKey, async () => {
      const room = await loadGeoRoom(sb, lockKey)
      if (!room) return NextResponse.json({ ok: true })
      if (!actor.isStaff && room.host_player_id !== actor.playerId) {
        return NextResponse.json({ error: 'Sem permissão.' }, { status: 403 })
      }
      room.status = 'finished'
      room.ended_at = new Date().toISOString()
      if (!room.room_config) room.room_config = { mode: room.mode, segment: room.segment }
      room.room_config.closedReason = 'host_closed'
      await saveGeoRoom(sb, room)
      return NextResponse.json({ ok: true })
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao encerrar sala.' }, { status: 500 })
  }
}
