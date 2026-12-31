import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { buildGeoCosmeticsCatalog } from '@/lib/impacto-play/geoguess/cosmetics'
import { getTodayDateKeyBr, resolveStudentSegment } from '@/lib/impacto-play/geoguess/scoring'
import {
  createEmptyGeoPassport,
  createEmptyGeoStats,
  getGeoInfiniteProviderStatus,
  getPlayerGeoStats,
  listVisibleGeoRooms,
  loadActiveGeoRoomsSnapshot,
  loadAllGeoDestinations,
  loadGeoCosmeticsSafe,
  loadGeoPassport,
  loadGeoRecentMatchesSafe,
  loadGeoTournaments,
  reconcileAndLoadPlayerGeoRooms,
} from '@/lib/impacto-play/geoguess/storageServer'
import { evaluateGeoCareerProgress } from '@/lib/impacto-play/geoguess/types'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  try {
    const sb = getAdminClient()
    const cfgPromise = getImpactoPlayConfig()
    const profilePromise = !actor.isStaff ? ensurePlayProfile(actor) : Promise.resolve(null)
    const activeRoomsPromise = loadActiveGeoRoomsSnapshot(sb)

    const [
      cfg,
      profile,
      playerRoomsState,
      destinations,
      openRooms,
      tournaments,
      passport,
      stats,
      cosmeticsRes,
      infiniteEngine,
      recentMatches,
    ] = await Promise.all([
      cfgPromise,
      profilePromise,
      !actor.isStaff
        ? activeRoomsPromise.then(active =>
            reconcileAndLoadPlayerGeoRooms(sb, actor.playerId, { prefetchedActiveRooms: active })
          )
        : Promise.resolve({ pendingMatches: [], recentSettledMatches: [] }),
      loadAllGeoDestinations(sb),
      activeRoomsPromise.then(active =>
        listVisibleGeoRooms(sb, actor, { prefetchedActiveRooms: active })
      ),
      loadGeoTournaments(sb),
      actor.isStaff ? Promise.resolve(createEmptyGeoPassport()) : loadGeoPassport(sb, actor.playerId),
      actor.isStaff ? Promise.resolve(createEmptyGeoStats()) : getPlayerGeoStats(sb, actor.playerId),
      actor.isStaff
        ? Promise.resolve({ cosmetics: null, unlockedCosmetics: [] as string[] })
        : profilePromise.then(p => loadGeoCosmeticsSafe(sb, actor.playerId, p)),
      cfgPromise.then(c => getGeoInfiniteProviderStatus(sb, c)),
      actor.isStaff ? Promise.resolve([] as any[]) : loadGeoRecentMatchesSafe(sb, actor.playerId, 40),
    ])

    const approvedDests = destinations.filter(d => d.isActive !== false && (d.approvalStatus || 'approved') === 'approved')
    const continentProgress = approvedDests.reduce<Record<string, { total: number; discovered: number }>>((acc, d) => {
      if (!acc[d.continent]) acc[d.continent] = { total: 0, discovered: 0 }
      acc[d.continent].total++
      if (passport.discoveredDestinations.includes(d.id)) acc[d.continent].discovered++
      return acc
    }, {})

    const discoveredPins = approvedDests
      .filter(d => passport.discoveredDestinations.includes(d.id))
      .map(d => ({
        id: d.id,
        name: d.name,
        city: d.city,
        country: d.country,
        countryCode: d.countryCode,
        continent: d.continent,
        lat: d.lat,
        lng: d.lng,
        curiosity: d.curiosity,
      }))

    const todayKey = getTodayDateKeyBr()
    const dailyCompletedToday = passport.stats.lastDailyKey === todayKey

    return NextResponse.json({
      actor,
      profile,
      segment: resolveStudentSegment(actor.serie, actor.turma),
      stats,
      passport,
      rankInfo: evaluateGeoCareerProgress(passport, cfg.rules.geoguessCareer),
      careerConfig: cfg.rules.geoguessCareer,
      continentProgress,
      discoveredPins,
      dailyCompletedToday,
      dailyDateKey: todayKey,
      cosmetics: cosmeticsRes.cosmetics,
      unlockedCosmetics: cosmeticsRes.unlockedCosmetics,
      shopCatalog: buildGeoCosmeticsCatalog(cfg.rules.geoguessShopPriceAdjustPct),
      openRooms,
      pendingMatches: playerRoomsState.pendingMatches,
      recentSettledMatches: playerRoomsState.recentSettledMatches,
      tournaments,
      recentMatches,
      infiniteEngine,
      catalogSummary: {
        totalApproved: approvedDests.length,
        brazilCount: approvedDests.filter(d => d.countryCode === 'BR').length,
        historicalCount: approvedDests.filter(d => Boolean(d.imageHistoricalUrl)).length,
        aerialCount: approvedDests.filter(d => d.categories.includes('aerea')).length,
        nightCount: approvedDests.filter(d => d.categories.includes('noturno')).length,
        polarCount: approvedDests.filter(d => d.categories.includes('polar')).length,
        pendingAiCount: actor.isStaff
          ? destinations.filter(d => d.approvalStatus === 'pending_ai').length
          : 0,
      },
      rules: {
        enabled: cfg.rules.geoguessEnabled,
        allowStudentCreateRoom: cfg.rules.geoguessAllowStudentCreateRoom,
        allowedModes: cfg.rules.geoguessAllowedModes,
        powersEnabled: cfg.rules.geoguessPowersEnabled,
        allowedPowers: cfg.rules.geoguessAllowedPowers,
        powerEffects: cfg.rules.geoguessPowerEffects,
        eventsEnabled: cfg.rules.geoguessEventsEnabled,
        allowedEvents: cfg.rules.geoguessAllowedEvents,
        eventEffects: cfg.rules.geoguessEventEffects,
        defaultRounds: cfg.rules.geoguessDefaultRounds,
        defaultDurationSec: cfg.rules.geoguessDefaultDurationSec,
        allowedSegments: cfg.rules.geoguessAllowedSegments,
        mapProvider: cfg.rules.geoguessMapProvider,
        infiniteModeEnabled: cfg.rules.geoguessInfiniteModeEnabled !== false,
        streetViewProvider: cfg.rules.geoguessStreetViewProvider || 'auto_free',
        imageQuality: cfg.rules.geoguessImageQuality || 'balanced',
        musicTrack: cfg.rules.geoguessMusicTrack || 'horizonte_classico',
        shopEnabled: cfg.rules.geoguessShopEnabled,
        shopPriceAdjustPct: cfg.rules.geoguessShopPriceAdjustPct,
        hoursEnabled: cfg.rules.geoguessHoursEnabled,
        hoursStart: cfg.rules.geoguessHoursStart,
        hoursEnd: cfg.rules.geoguessHoursEnd,
      },
    })
  } catch (err: any) {
    console.error('[geoguess/me]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar Impacto - Geo.' }, { status: 500 })
  }
}
