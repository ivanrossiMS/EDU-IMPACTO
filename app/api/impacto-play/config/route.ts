import { NextResponse } from 'next/server'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import {
  buildAdjustedRewardsPreview,
  buildPublicPlayConfigSummary,
  createDefaultImpactoPlayConfig,
  formatAdjustmentLabel,
  getBoostEventStatus,
} from '@/lib/impacto-play/playConfig'
import {
  getImpactoPlayConfig,
  getPlayAdminAuditLogs,
  recordPlayAdminAudit,
  saveImpactoPlayConfig,
} from '@/lib/impacto-play/playConfigServer'
import { notifyBoostEventActivated } from '@/lib/impacto-play/pushEngine'
import { ALL_GEOGUESS_EVENT_IDS, ALL_GEOGUESS_POWER_IDS } from '@/lib/impacto-play/geoguess/types'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  try {
    const isAdmin = actor.actorRole === 'admin'
    const config = await getImpactoPlayConfig({ bypassCache: isAdmin })
    const summary = buildPublicPlayConfigSummary(config, isAdmin)

    if (!isAdmin) {
      return NextResponse.json({
        isAdmin: false,
        summary,
      })
    }

    const [preview, auditLogs] = await Promise.all([
      Promise.resolve(buildAdjustedRewardsPreview(config)),
      getPlayAdminAuditLogs(40),
    ])

    return NextResponse.json({
      isAdmin: true,
      config,
      summary,
      preview,
      eventStatus: getBoostEventStatus(config),
      auditLogs,
    })
  } catch (err: any) {
    console.error('[impacto-play/config GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar configurações.' }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.actorRole !== 'admin') {
    return NextResponse.json(
      { error: 'Apenas administradores, diretores e coordenadores podem alterar estas configurações.' },
      { status: 403 }
    )
  }

  try {
    const previousConfig = await getImpactoPlayConfig({ bypassCache: true }).catch(() => null)
    const body = await request.json().catch(() => ({}))
    const isReset = body?.action === 'reset_defaults'
    const payload = isReset ? createDefaultImpactoPlayConfig() : body?.config ?? body

    const saved = await saveImpactoPlayConfig(payload, {
      playerId: actor.playerId,
      displayName: actor.displayName,
    })

    if (!isReset) {
      void notifyBoostEventActivated({ config: saved, previousConfig })
    }

    const summary = buildPublicPlayConfigSummary(saved, true)
    const preview = buildAdjustedRewardsPreview(saved)
    const eventStatus = getBoostEventStatus(saved)

    const snakeXpPct = saved.modes.snake?.xpAdjustPct ?? 0
    const snakeCoinsPct = saved.modes.snake?.coinsAdjustPct ?? 0
    const spd = saved.rules.snakeMovementSpeeds
    const fmtPct = (v: number) => (v >= 0 ? `+${v}%` : `${v}%`)
    const hasCustomSpeed =
      spd.normalSpeedPct !== 0 ||
      spd.turboSpeedPct !== 0 ||
      spd.boostPadSpeedPct !== 0 ||
      spd.turnRatePct !== 0 ||
      spd.turboDrainPct !== 0
    const speedTag = hasCustomSpeed
      ? `, vel. Normal ${fmtPct(spd.normalSpeedPct)} / Turbo ${fmtPct(spd.turboSpeedPct)} / Esteira ${fmtPct(spd.boostPadSpeedPct)} / Giro ${fmtPct(spd.turnRatePct)}`
      : ''
    const geoCareer = saved.rules.geoguessCareer
    const geoCareerTag = `Carreira Geo: ${geoCareer.preset} (XP ${fmtPct(geoCareer.xpScalePct)}, ganho ${fmtPct(geoCareer.geoXpGainAdjustPct)}, reqs ${geoCareer.requireMilestones ? `ON ${fmtPct(geoCareer.milestoneScalePct)}` : 'OFF'}) • Metas missões: ${fmtPct(saved.rules.missionDifficultyAdjustPct)}`
    const geoEffectsTag = `Geo (poderes ${saved.rules.geoguessPowersEnabled ? saved.rules.geoguessAllowedPowers.length : 0}/${ALL_GEOGUESS_POWER_IDS.length}, eventos ${saved.rules.geoguessEventsEnabled ? saved.rules.geoguessAllowedEvents.length : 0}/${ALL_GEOGUESS_EVENT_IDS.length}, chance ${saved.rules.geoguessEventEffects.eventChancePct}%, ${saved.rules.geoguessEventEffects.doublePointsMultiplier}×)`
    const auditSummary = isReset
      ? 'Restaurou todas as configurações do Impacto Play (Quiz, Snake & Geo) para o padrão de fábrica.'
      : `XP global: ${formatAdjustmentLabel(saved.xpAdjustPct)} • Moedas globais: ${formatAdjustmentLabel(saved.coinsAdjustPct)} • Loja Capivaras: ${formatAdjustmentLabel(saved.shopPriceAdjustPct)} • Loja Snake: ${formatAdjustmentLabel(saved.rules.snakeShopPriceAdjustPct)} • Snake (${saved.rules.snakeEnabled ? 'ON' : 'OFF'}, modos ${saved.rules.snakeAllowedModes.length}/7, poderes ${saved.rules.snakePowersEnabled ? saved.rules.snakeAllowedPowers.length : 0}/19, elementos ${saved.rules.snakeArenaElements.enabled ? saved.rules.snakeArenaElements.enabledElements.length : 0}/15, eventos ${saved.rules.snakeSpecialEvents.enabled ? saved.rules.snakeSpecialEvents.allowedEvents.length : 0}/2, música ${saved.rules.snakeMusicEnabled ? saved.rules.snakeMusicTrack : 'OFF'}, XP ${fmtPct(snakeXpPct)}, 🪙 ${fmtPct(snakeCoinsPct)}${speedTag}) • ${geoEffectsTag} • Impacto - Geo Img: ${saved.rules.geoguessImageQuality} • Música: ${saved.rules.geoguessMusicTrack} • ${geoCareerTag} • Caixas/partida: ${saved.rewardCrateChancePct}% • Poderes Quiz: máx ${saved.rules.maxPowersPerMatch} • Stickers: máx ${saved.rules.maxEquippedStickers} • Passivos: ${saved.rules.passivePowersEnabled ? `ON (máx ${saved.rules.maxActivePassivePowers})` : 'OFF'} • IA: ${saved.aiBehavior.languageStyle}/${saved.aiBehavior.gradeAdaptationMode}${
          saved.event.enabled ? ` • Evento: ${saved.event.name}` : ''
        }`

    const auditLogs = await recordPlayAdminAudit({
      adminId: actor.playerId,
      adminName: actor.displayName,
      action: isReset ? 'reset_config' : 'update_config',
      summary: auditSummary,
      details: {
        xpAdjustPct: saved.xpAdjustPct,
        coinsAdjustPct: saved.coinsAdjustPct,
        shopPriceAdjustPct: saved.shopPriceAdjustPct,
        snakeModeAdjust: saved.modes.snake,
        snakeEnabled: saved.rules.snakeEnabled,
        snakeBotsEnabled: saved.rules.snakeBotsEnabled,
        snakeAllowStudentCreateRoom: saved.rules.snakeAllowStudentCreateRoom,
        snakeAllowedModesCount: saved.rules.snakeAllowedModes.length,
        snakePowersEnabled: saved.rules.snakePowersEnabled,
        snakeAllowedPowersCount: saved.rules.snakeAllowedPowers.length,
        snakePowerDurationMs: saved.rules.snakePowerDurationMs,
        snakePowerBannerDurationMs: saved.rules.snakePowerBannerDurationMs,
        snakeMovementSpeeds: saved.rules.snakeMovementSpeeds,
        snakePowerEffects: saved.rules.snakePowerEffects,
        snakeArenaElements: saved.rules.snakeArenaElements,
        snakeSpecialEvents: saved.rules.snakeSpecialEvents,
        snakeMusicEnabled: saved.rules.snakeMusicEnabled,
        snakeMusicTrack: saved.rules.snakeMusicTrack,
        snakeShopEnabled: saved.rules.snakeShopEnabled,
        snakeShopPriceAdjustPct: saved.rules.snakeShopPriceAdjustPct,
        geoguessImageQuality: saved.rules.geoguessImageQuality,
        geoguessMusicTrack: saved.rules.geoguessMusicTrack,
        geoguessPowersEnabled: saved.rules.geoguessPowersEnabled,
        geoguessAllowedPowersCount: saved.rules.geoguessAllowedPowers.length,
        geoguessPowerEffects: saved.rules.geoguessPowerEffects,
        geoguessEventsEnabled: saved.rules.geoguessEventsEnabled,
        geoguessAllowedEventsCount: saved.rules.geoguessAllowedEvents.length,
        geoguessEventEffects: saved.rules.geoguessEventEffects,
        geoguessCareer: saved.rules.geoguessCareer,
        missionDifficultyAdjustPct: saved.rules.missionDifficultyAdjustPct,
        rewardCrateChancePct: saved.rewardCrateChancePct,
        rewardCrateIncludeAvatarItems: saved.rewardCrateIncludeAvatarItems,
        rewardCrateIncludeSnakeItems: saved.rewardCrateIncludeSnakeItems,
        maxPowersPerMatch: saved.rules.maxPowersPerMatch,
        maxEquippedStickers: saved.rules.maxEquippedStickers,
        powerCosts: saved.rules.powerCosts,
        powerEffects: saved.rules.powerEffects,
        passivePowerPrices: saved.rules.passivePowerPrices,
        passivePowerEffects: saved.rules.passivePowerEffects,
        passivePowersEnabled: saved.rules.passivePowersEnabled,
        maxActivePassivePowers: saved.rules.maxActivePassivePowers,
        powerAnimationDurationMs: saved.rules.powerAnimationDurationMs,
        passiveAnimationDurationMs: saved.rules.passiveAnimationDurationMs,
        eventEnabled: saved.event.enabled,
        aiBehavior: saved.aiBehavior,
      },
    })

    return NextResponse.json({
      success: true,
      config: saved,
      summary,
      preview,
      eventStatus,
      auditLogs,
    })
  } catch (err: any) {
    console.error('[impacto-play/config PUT]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao salvar configurações.' }, { status: 500 })
  }
}
