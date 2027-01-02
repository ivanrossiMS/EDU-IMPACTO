import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { enrichInfiniteDestinationWithGemini } from '@/lib/impacto-play/geoguess/infiniteEngine'
import { normalizeLongitude } from '@/lib/impacto-play/geoguess/scoring'
import { resolveGeoScopeConfig } from '@/lib/impacto-play/geoguess/scopes'
import {
  getGlobalRaceTotalMs,
  isGlobalRaceRoomExpired,
  isParticipantRaceExpired,
  syncExpiredRaceParticipants,
} from '@/lib/impacto-play/geoguess/roomLifecycle'
import {
  advanceGlobalRaceBots,
  buildGeoMatchSummaryReadOnly,
  buildRoundReveal,
  computeRoundScore,
  ensureUnlimitedRoundsBuffer,
  evaluateSpecialMoments,
  finalizeGeoMatchForPlayer,
  finalizePendingGeoParticipants,
  haversineDistanceKm,
  loadGeoCosmeticsSafe,
  loadGeoPassport,
  loadGeoRoom,
  pruneStaleStreetGraphs,
  resolveGeoRoomLockKey,
  resolveMultiplayerRound,
  resolveRoomDestination,
  sanitizeRoomForClient,
  saveGeoRoom,
  withRoomLock,
} from '@/lib/impacto-play/geoguess/storageServer'
import { warmGeoMediaTiles } from '@/lib/impacto-play/geoguess/mediaProxyCache'
import { GEOGUESS_EVENTS, GEOGUESS_MODES } from '@/lib/impacto-play/geoguess/types'
import {
  getGeoEventScoreMultiplier,
  getGeoEventTimeOverrideSec,
  normalizeGeoEventEffects,
  normalizeGeoPowerEffects,
} from '@/lib/impacto-play/geoguess/geoEffectsConfig'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const t0 = performance.now()
  const { actor, errorResponse } = await resolvePlayActor(request)
  const tAuth = performance.now()
  if (errorResponse || !actor) return errorResponse!

  if (actor.isGuardianReadOnly || actor.isMirrorSession) {
    return NextResponse.json({ error: 'Modo somente leitura não registra palpites.' }, { status: 403 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const roomId = String(body?.roomId || '').trim()
    const hintMode = String(body?.mode || '').trim()
    const rawRoundIndex = Number(body?.roundIndex ?? 0)
    const timedOut = Boolean(body?.timedOut)
    const buzzerBeater = Boolean(body?.buzzerBeater)
    const rawLat = body?.lat
    const rawLng = body?.lng
    const hasPin = rawLat !== null && rawLat !== undefined && rawLng !== null && rawLng !== undefined
    const isEmptyTimeout = timedOut && !hasPin
    const lat = hasPin ? Number(rawLat) : null
    const rawLngNum = hasPin ? Number(rawLng) : null
    const lng = rawLngNum !== null && Number.isFinite(rawLngNum) ? normalizeLongitude(rawLngNum) : rawLngNum
    const secondLat = body?.secondLat !== undefined && body?.secondLat !== null ? Number(body.secondLat) : null
    const rawSecondLng = body?.secondLng !== undefined && body?.secondLng !== null ? Number(body.secondLng) : null
    const secondLng =
      rawSecondLng !== null && Number.isFinite(rawSecondLng) ? normalizeLongitude(rawSecondLng) : null
    const clientZoomScaleAtLock = Number(body?.zoomScaleAtLock || 1)
    const isSecondChance = Boolean(body?.isSecondChance)
    const clientPauseLeadMs = Math.max(0, Math.min(1500, Number(body?.clientPauseLeadMs || 0)))

    if (!roomId) {
      return NextResponse.json({ error: 'Sala inválida.' }, { status: 400 })
    }
    if (!isEmptyTimeout) {
      if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        return NextResponse.json({ error: 'Palpite inválido.' }, { status: 400 })
      }
      if (lat < -90 || lat > 90) {
        return NextResponse.json({ error: 'Coordenadas fora do planeta.' }, { status: 400 })
      }
    }
    if (secondLat !== null && (!Number.isFinite(secondLat) || secondLat < -90 || secondLat > 90)) {
      return NextResponse.json({ error: 'Segundo palpite fora dos limites.' }, { status: 400 })
    }

    const sb = getAdminClient()
    const lockKey = await resolveGeoRoomLockKey(sb, roomId)
    if (!lockKey) {
      return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 })
    }

    return await withRoomLock(lockKey, async () => {
      const tLock = performance.now()
      const loadPassportEarly = hintMode !== 'corrida_global'
      const [room, earlyPassport] = await Promise.all([
        loadGeoRoom(sb, lockKey),
        loadPassportEarly ? loadGeoPassport(sb, actor.playerId) : Promise.resolve(null),
      ])
      const tLoad = performance.now()
      const buildTimingHeader = (tSave: number, tFinal: number) => {
        const parts = [
          `auth;dur=${(tAuth - t0).toFixed(1)}`,
          `lock;dur=${(tLock - tAuth).toFixed(1)}`,
          `load;dur=${(tLoad - tLock).toFixed(1)}`,
          `save;dur=${(tSave - tLoad).toFixed(1)}`,
          `final;dur=${(tFinal - tSave).toFixed(1)}`,
          `total;dur=${(tFinal - t0).toFixed(1)}`,
        ]
        return { 'Server-Timing': parts.join(', ') }
      }
      if (!room) {
        return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 })
      }
      const modeDef = GEOGUESS_MODES.find(m => m.id === room.mode) || GEOGUESS_MODES[0]
      const isGlobalRace = room.mode === 'corrida_global'
      const passport = isGlobalRace ? null : (earlyPassport || (await loadGeoPassport(sb, actor.playerId)))
      const resolvedScope = resolveGeoScopeConfig(room.room_config?.geoScope, modeDef.mapScope)
      const participants = room.room_config?.participants || []
      const me = participants.find(p => p.playerId === actor.playerId)
      if (!me) {
        return NextResponse.json({ error: 'Você não está nesta partida.' }, { status: 403 })
      }
      if (me.eliminatedRound !== null) {
        return NextResponse.json({ error: 'Você já foi eliminado nesta partida de Sobrevivência.' }, { status: 400 })
      }
      if (me.hasLeft) {
        return NextResponse.json(
          { error: 'Você já saiu desta partida. Aguarde o encerramento para ver o resultado final.' },
          { status: 400 }
        )
      }

      const guessNowIso = new Date().toISOString()
      me.lastSeenAt = guessNowIso
      me.awaySince = null
      if (room.room_config) {
        room.room_config.lastActivityAt = guessNowIso
        if (room.host_player_id === actor.playerId) {
          room.room_config.hostLastSeenAt = guessNowIso
          room.room_config.hostAwaySince = null
        }
      }

      // Check Global Race expiry before scoring (shared clock with 3s buzzer-beater grace, legacy per-player fallback)
      if (isGlobalRace) {
        const nowMs = Date.now()
        const totalMs = getGlobalRaceTotalMs(room as any)
        const hasSharedRaceClock = Boolean(room.room_config?.raceEndsAt)
        const endsAtMs = room.room_config?.raceEndsAt
          ? new Date(room.room_config.raceEndsAt).getTime()
          : 0
        const hasPersonalClock = Boolean(me.raceClockStartedAt || me.raceFinishedAt)
        const myExpired =
          room.status === 'finished' ||
          (hasPersonalClock
            ? isParticipantRaceExpired(me, totalMs, nowMs, 3000)
            : hasSharedRaceClock
              ? endsAtMs > 0 && nowMs > endsAtMs + 3000
              : Boolean(room.room_config?.raceClockStartedAt) &&
                !room.room_config?.racePauseStartedAt &&
                endsAtMs > 0 &&
                nowMs > endsAtMs + 2500)
        if (myExpired) {
          if (!me.raceFinishedAt) {
            me.raceFinishedAt = new Date(nowMs).toISOString()
          }
          me.racePauseStartedAt = null
          syncExpiredRaceParticipants(room as any, nowMs)
          const activeHumans = participants.filter(p => !p.isBot && !p.hasLeft)
          const allHumansMarkedDone =
            activeHumans.length > 0 && activeHumans.every(p => Boolean(p.raceFinishedAt))
          const allFinished =
            room.status === 'finished' ||
            allHumansMarkedDone ||
            isGlobalRaceRoomExpired(room as any, nowMs, 0)
          if (!allFinished) {
            if (!hasSharedRaceClock) {
              await advanceGlobalRaceBots(sb, room, nowMs)
            }
            await saveGeoRoom(sb, room)
            const sanitizedWait = await sanitizeRoomForClient(sb, room, actor.playerId)
            return NextResponse.json({
              isMatchFinished: false,
              raceMode: true,
              waitingForRaceFinishers: true,
              room: sanitizedWait,
            })
          }
          const wasFinished = room.status === 'finished'
          if (room.room_config) {
            room.room_config.botsSimulatedToEnd = true
          }
          if (!wasFinished) {
            room.status = 'finished'
            room.ended_at = room.ended_at || new Date(nowMs).toISOString()
            room.room_config.closedReason = 'race_expired'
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

          let matchSummary = null
          const profile = await ensurePlayProfile(actor)
          const cosRes = await loadGeoCosmeticsSafe(sb, actor.playerId, profile)
          matchSummary = await finalizeGeoMatchForPlayer({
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
          if (!matchSummary) {
            matchSummary = await buildGeoMatchSummaryReadOnly({ sb, room, viewerPlayerId: actor.playerId })
          }
          const sanitizedRoom = await sanitizeRoomForClient(sb, room, actor.playerId, {
            prebuiltFinishedSummary: matchSummary,
          })
          return NextResponse.json({
            isMatchFinished: true,
            raceMode: true,
            matchSummary,
            room: sanitizedRoom,
          })
        }
      }

      if (!isGlobalRace && room.status === 'finished') {
        let matchSummary = null
        const profile = await ensurePlayProfile(actor)
        const cosRes = await loadGeoCosmeticsSafe(sb, actor.playerId, profile)
        matchSummary = await finalizeGeoMatchForPlayer({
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
        if (!matchSummary) {
          matchSummary = await buildGeoMatchSummaryReadOnly({ sb, room, viewerPlayerId: actor.playerId })
        }
        const finalMeta = room.rounds_payload[room.current_round]
        const finalDest = finalMeta ? await resolveRoomDestination(sb, room, finalMeta.destinationId) : null
        const reveal = finalDest
          ? buildRoundReveal({
              room,
              roundIndex: room.current_round,
              destination: finalDest,
              eventId: finalMeta?.eventId || null,
              viewerPlayerId: actor.playerId,
            })
          : null
        const sanitizedRoom = await sanitizeRoomForClient(sb, room, actor.playerId, {
          ...(finalDest ? { preloadedDest: finalDest } : {}),
          ...(reveal ? { prebuiltReveal: reveal } : {}),
          ...(matchSummary ? { prebuiltFinishedSummary: matchSummary } : {}),
        })
        return NextResponse.json({
          reveal,
          room: sanitizedRoom,
          isMatchFinished: true,
          roundResolved: true,
          matchSummary,
        })
      }

      if (isGlobalRace && room.status === 'playing') {
        const nowMs = Date.now()
        const nowIso = new Date(nowMs).toISOString()
        const totalMs = getGlobalRaceTotalMs(room as any)
        if (!me.raceClockStartedAt) {
          me.raceClockStartedAt = nowIso
          me.raceEndsAt = new Date(nowMs + totalMs).toISOString()
          me.racePausedTotalMs = 0
          me.racePauseStartedAt = null
          me.raceFinishedAt = null
        }
        if (!room.room_config?.raceClockStartedAt) {
          room.room_config.raceClockStartedAt = nowIso
          room.started_at = room.started_at || nowIso
          room.room_config.raceEndsAt = new Date(nowMs + totalMs).toISOString()
          room.room_config.racePausedTotalMs = 0
          room.room_config.racePauseStartedAt = null
        }
      }

      if (room.status !== 'playing') {
        return NextResponse.json({ error: 'A partida não está em uma rodada ativa.' }, { status: 409 })
      }

      const roundIndex = isGlobalRace ? (me.currentRoundIndex ?? 0) : room.current_round
      if (Number.isFinite(rawRoundIndex) && rawRoundIndex !== roundIndex) {
        return NextResponse.json(
          { error: 'Rodada desatualizada. Sincronizando com a sala...' },
          { status: 409 }
        )
      }
      const rMeta = room.rounds_payload[roundIndex]
      if (!rMeta) {
        return NextResponse.json({ error: 'Rodada inválida.' }, { status: 400 })
      }

      let dest = await resolveRoomDestination(sb, room, rMeta.destinationId)
      if (!dest) {
        return NextResponse.json({ error: 'Destino da rodada não encontrado.' }, { status: 404 })
      }

      const rKey = String(roundIndex)
      const roomEventEffects = normalizeGeoEventEffects(room.room_config?.eventEffects)
      const roomPowerEffects = normalizeGeoPowerEffects(room.room_config?.powerEffects)
      const activePowers = me.activeRoundPowers?.[rKey] || {}
      const doubleAllowed = Boolean(activePowers.palpite_duplo?.enableDoubleGuess)

      const alreadySub = me.roundSubmissions?.[rKey]
      if (alreadySub) {
        return NextResponse.json(
          { error: 'Seu palpite para esta rodada já foi registrado.' },
          { status: 409 }
        )
      }

      // Enforce server-side round deadline for non-race timed modes
      const serverBaseRoundDurSec =
        getGeoEventTimeOverrideSec(rMeta.eventId, roomEventEffects) ??
        Number(room.round_duration_sec || 60)
      const serverMyExtraSec = Number(activePowers.tempo_extra?.extraSeconds || 0)
      const serverRoundStartMs = room.round_started_at ? new Date(room.round_started_at).getTime() : 0
      const serverDeadlineExceeded =
        !isGlobalRace &&
        !room.room_config?.noRoundTimer &&
        serverRoundStartMs > 0 &&
        Date.now() > serverRoundStartMs + (serverBaseRoundDurSec + serverMyExtraSec + 8) * 1000
      const effectiveEmptyTimeout = isEmptyTimeout || serverDeadlineExceeded
      const useDouble =
        !effectiveEmptyTimeout &&
        doubleAllowed &&
        Number.isFinite(secondLat) &&
        Number.isFinite(secondLng)

      // Cap zoomScaleAtLock server-side during zoom_misterioso so clients cannot spoof bonus
      let effectiveZoomScaleAtLock = Number.isFinite(clientZoomScaleAtLock)
        ? Math.max(1, Math.min(3.8, clientZoomScaleAtLock))
        : 1
      if (modeDef.isMysteryZoom && room.round_started_at) {
        const elapsedSec = Math.max(0, (Date.now() - new Date(room.round_started_at).getTime()) / 1000)
        const baseDur = Number(room.round_duration_sec || 60)
        const myExtra = Number(activePowers.tempo_extra?.extraSeconds || 0)
        const minAllowedElapsed = Math.max(0, elapsedSec - 6)
        const serverRatio = Math.min(1, minAllowedElapsed / Math.max(1, baseDur + myExtra))
        const serverMaxZoom = Math.max(1, 3.8 - serverRatio * 2.8)
        effectiveZoomScaleAtLock = Math.min(effectiveZoomScaleAtLock, serverMaxZoom)
      }

      const bestDist = effectiveEmptyTimeout
        ? 20015
        : Math.min(
            haversineDistanceKm(lat!, lng!, dest.lat, dest.lng),
            useDouble ? haversineDistanceKm(secondLat!, secondLng!, dest.lat, dest.lng) : Infinity
          )

      const scoreRes = effectiveEmptyTimeout
        ? { baseScore: 0, multiplier: 1, zoomBonus: 0, finalScore: 0, shieldSaved: false }
        : computeRoundScore({
            distanceKm: bestDist,
            mapScope: resolvedScope.mapScope,
            customDecayKm: resolvedScope.decayKm,
            customPerfectKm: resolvedScope.perfectKm,
            eventId: rMeta.eventId,
            eventEffects: roomEventEffects,
            powerEffects: roomPowerEffects,
            mode: room.mode,
            zoomScaleAtLock: effectiveZoomScaleAtLock,
            doubleGuessUsed: useDouble,
          })

      const destCountryCode = dest.countryCode
      const isNewCountry = passport
        ? !passport.discoveredCountries.some(c => c.code === destCountryCode)
        : false
      const hitCountry = !effectiveEmptyTimeout && bestDist <= resolvedScope.countryThresholdKm
      const hitCity = !effectiveEmptyTimeout && bestDist <= resolvedScope.cityThresholdKm

      // Compute continent combo streak
      let combo = hitCountry ? 1 : 0
      for (let i = roundIndex - 1; i >= 0; i--) {
        if (me.roundSubmissions?.[String(i)]?.hitCountry) combo++
        else break
      }

      const prevStandings = [...participants].sort((a, b) => b.totalScore - a.totalScore)
      const prevRank = prevStandings.findIndex(p => p.playerId === actor.playerId) + 1

      me.totalScore += scoreRes.finalScore

      const nextStandings = [...participants].sort((a, b) => b.totalScore - a.totalScore)
      const nextRank = nextStandings.findIndex(p => p.playerId === actor.playerId) + 1
      const rankDelta = prevRank > 0 && nextRank > 0 ? prevRank - nextRank : 0

      const moments = effectiveEmptyTimeout
        ? []
        : evaluateSpecialMoments({
            distanceKm: bestDist,
            mapScope: resolvedScope.mapScope,
            customPerfectKm: resolvedScope.perfectKm,
            customCityKm: resolvedScope.cityThresholdKm,
            customCountryKm: resolvedScope.countryThresholdKm,
            destination: dest,
            isNewCountry,
            continentCombo: combo,
            rankDelta,
          })

      me.roundSubmissions[rKey] = {
        lat: effectiveEmptyTimeout ? null : lat,
        lng: effectiveEmptyTimeout ? null : lng,
        secondLat: useDouble ? secondLat : null,
        secondLng: useDouble ? secondLng : null,
        distanceKm: bestDist,
        roundScore: scoreRes.finalScore,
        hitCountry,
        hitCity,
        moments,
        shieldUsed: false,
        secondChanceUsed: false,
        timedOut: effectiveEmptyTimeout,
        lockedAt: new Date().toISOString(),
      }

      // ── BRANCH 1: CORRIDA GLOBAL (rapid-fire continuous pace, personal clock pauses during save/load, scores revealed at 00:00) ──
      if (isGlobalRace) {
        const raceNowMs = Date.now()
        const raceNowIso = new Date(raceNowMs).toISOString()
        const raceTotalMs = getGlobalRaceTotalMs(room as any)
        const maxTotalPauseMs = Math.min(90_000, Math.round(raceTotalMs * 0.5))
        // Consolidate & clear any pending pause before checking expiration so clock cannot stay frozen indefinitely
        if (me.racePauseStartedAt && !me.raceFinishedAt) {
          const prevPauseStartMs = new Date(me.racePauseStartedAt).getTime()
          const rawPauseMs = Number.isFinite(prevPauseStartMs) ? Math.max(0, raceNowMs - prevPauseStartMs) : 0
          const curPausedTotal = Number(me.racePausedTotalMs || 0)
          const allowedDelta = Math.max(0, Math.min(15_000, rawPauseMs, maxTotalPauseMs - curPausedTotal))
          me.racePausedTotalMs = curPausedTotal + allowedDelta
          if (me.raceClockStartedAt) {
            const newEndMs = new Date(me.raceClockStartedAt).getTime() + raceTotalMs + me.racePausedTotalMs
            me.raceEndsAt = new Date(newEndMs).toISOString()
          }
          me.racePauseStartedAt = null
        }
        const personalExpired = isParticipantRaceExpired(me, raceTotalMs, raceNowMs, 0)
        me.currentRoundIndex = roundIndex + 1
        me.energy = Math.min(
          roomPowerEffects.maxEnergy,
          (me.energy || 0) + roomPowerEffects.energyPerRound
        )
        if (buzzerBeater || personalExpired) {
          me.raceFinishedAt = raceNowIso
          me.racePauseStartedAt = null
        } else {
          // Pause the player's personal clock briefly from the click moment while saving & loading the next destination
          const canPauseMore = Number(me.racePausedTotalMs || 0) < maxTotalPauseMs
          if (canPauseMore) {
            me.racePauseStartedAt = new Date(raceNowMs - clientPauseLeadMs).toISOString()
          }
        }
        pruneStaleStreetGraphs(room)
        if (room.rounds_payload.length <= me.currentRoundIndex + 2) {
          await ensureUnlimitedRoundsBuffer(sb, room, me.currentRoundIndex + 6, {
            preferCuratedFast: true,
          })
        }
        await saveGeoRoom(sb, room)
        const tSave = performance.now()

        const nextMeta = room.rounds_payload[me.currentRoundIndex]
        const nextAfterMeta = room.rounds_payload[me.currentRoundIndex + 1]
        const nextPreloadedDest = nextMeta
          ? await resolveRoomDestination(sb, room, nextMeta.destinationId)
          : null
        if (nextPreloadedDest?.imageUrl) {
          warmGeoMediaTiles(nextPreloadedDest, 6)
        }
        if (nextAfterMeta) {
          void resolveRoomDestination(sb, room, nextAfterMeta.destinationId)
            .then(d => warmGeoMediaTiles(d, 6))
            .catch(() => undefined)
        }

        const sanitizedRoom = await sanitizeRoomForClient(sb, room, actor.playerId, {
          ...(nextPreloadedDest ? { preloadedDest: nextPreloadedDest } : {}),
        })
        const tFinal = performance.now()
        return NextResponse.json(
          {
            reveal: null,
            scoreBreakdown: null,
            completedRoundNumber: roundIndex + 1,
            room: sanitizedRoom,
            isMatchFinished: false,
            raceMode: true,
          },
          { headers: buildTimingHeader(tSave, tFinal) }
        )
      }

      const canUseSecondChance = false

      const isSolo = !modeDef.isMultiplayer && participants.length <= 1
      const aliveHumans = participants.filter(p => !p.isBot && !p.hasLeft && p.eliminatedRound === null)
      const missingAliveHumans = aliveHumans.filter(p => !p.roundSubmissions?.[rKey])

      // Verify server clock before allowing a client's timedOut flag to force-resolve other players
      const baseRoundDurSec =
        getGeoEventTimeOverrideSec(rMeta.eventId, roomEventEffects) ??
        Number(room.round_duration_sec || 60)
      const maxExtraSec = missingAliveHumans.reduce(
        (mx, p) => Math.max(mx, Number(p.activeRoundPowers?.[rKey]?.tempo_extra?.extraSeconds || 0)),
        0
      )
      const roundStartMs = room.round_started_at ? new Date(room.round_started_at).getTime() : 0
      const serverClockAllowsTimeoutResolve =
        !room.room_config?.noRoundTimer &&
        roundStartMs > 0 &&
        Date.now() >= roundStartMs + (baseRoundDurSec + maxExtraSec + 4) * 1000

      // ── BRANCH 2: MULTIPLAYER WAIT (other alive humans still guessing) ──
      if (
        !isSolo &&
        !canUseSecondChance &&
        missingAliveHumans.length > 0 &&
        (!timedOut || !serverClockAllowsTimeoutResolve)
      ) {
        await saveGeoRoom(sb, room)
        const tSave = performance.now()
        const sanitizedRoom = await sanitizeRoomForClient(sb, room, actor.playerId)
        const tFinal = performance.now()
        return NextResponse.json(
          {
            waitingForOthers: true,
            reveal: null,
            scoreBreakdown: null,
            room: sanitizedRoom,
            isMatchFinished: false,
            lockedCount: aliveHumans.length - missingAliveHumans.length,
            totalAliveHumans: aliveHumans.length,
          },
          { headers: buildTimingHeader(tSave, tFinal) }
        )
      }

      // ── BRANCH 3: RESOLVE ROUND (Solo OR all alive humans locked OR timed out) ──
      if (dest.id.startsWith('inf_')) {
        const enriched = await enrichInfiniteDestinationWithGemini(sb, dest, { nonBlocking: true })
        dest = enriched
        if (room.room_config?.dynamicDestinations) {
          room.room_config.dynamicDestinations[dest.id] = enriched
        }
      }
      let shouldFinish = false
      if (!isSolo && !canUseSecondChance) {
        const res = await resolveMultiplayerRound({
          sb,
          room,
          roundIndex,
          destination: dest,
          applyTimeoutToMissing: timedOut && missingAliveHumans.length > 0,
        })
        shouldFinish = res.shouldFinish
      } else {
        const isLastRound = roundIndex >= room.round_count - 1
        shouldFinish = isLastRound && !canUseSecondChance
        room.status = shouldFinish ? 'finished' : 'revealing'
        if (shouldFinish) room.ended_at = new Date().toISOString()
      }

      let matchSummary = null
      let tSave = performance.now()
      if (shouldFinish) {
        const [, profile] = await Promise.all([
          saveGeoRoom(sb, room),
          ensurePlayProfile(actor),
        ])
        tSave = performance.now()
        const [, cosRes] = await Promise.all([
          finalizePendingGeoParticipants(sb, room, {
            onlyLeftParticipants: true,
            excludePlayerIds: [actor.playerId],
          }),
          profile
            ? loadGeoCosmeticsSafe(sb, actor.playerId, profile)
            : Promise.resolve(null),
        ])
        if (profile && cosRes) {
          matchSummary = await finalizeGeoMatchForPlayer({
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
        if (!matchSummary) {
          matchSummary = await buildGeoMatchSummaryReadOnly({
            sb,
            room,
            viewerPlayerId: actor.playerId,
          })
        }
      } else {
        await saveGeoRoom(sb, room)
        tSave = performance.now()
        const nextMeta = room.rounds_payload[roundIndex + 1]
        if (nextMeta) {
          void resolveRoomDestination(sb, room, nextMeta.destinationId)
            .then(d => warmGeoMediaTiles(d, 6))
            .catch(() => undefined)
        }
      }

      const reveal = buildRoundReveal({
        room,
        roundIndex,
        destination: dest,
        eventId: rMeta.eventId,
        viewerPlayerId: actor.playerId,
        newCountryStamped: isNewCountry && hitCountry,
        continentCompleted: matchSummary?.newContinentsCompleted?.[0] || null,
      })

      const sanitizedRoom = await sanitizeRoomForClient(sb, room, actor.playerId, {
        preloadedDest: dest,
        prebuiltReveal: reveal,
        ...(matchSummary ? { prebuiltFinishedSummary: matchSummary } : {}),
      })
      const tFinal = performance.now()

      return NextResponse.json(
        {
          reveal,
          scoreBreakdown: scoreRes,
          room: sanitizedRoom,
          isMatchFinished: shouldFinish,
          roundResolved: true,
          canUseSecondChance,
          pendingFinalFinish: shouldFinish && canUseSecondChance,
          matchSummary,
        },
        { headers: buildTimingHeader(tSave, tFinal) }
      )
    })
  } catch (err: any) {
    console.error('[geoguess/guess POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao avaliar palpite.' }, { status: 500 })
  }
}
