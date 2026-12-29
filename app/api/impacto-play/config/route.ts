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

    const auditSummary = isReset
      ? 'Restaurou todas as configurações do Impacto Play para o padrão de fábrica.'
      : `XP global: ${formatAdjustmentLabel(saved.xpAdjustPct)} • Moedas globais: ${formatAdjustmentLabel(saved.coinsAdjustPct)} • Loja: ${formatAdjustmentLabel(saved.shopPriceAdjustPct)} • Caixas/partida: ${saved.rewardCrateChancePct}% • Poderes/partida: máx ${saved.rules.maxPowersPerMatch} • Stickers: máx ${saved.rules.maxEquippedStickers} • Passivos: ${saved.rules.passivePowersEnabled ? `ON (máx ${saved.rules.maxActivePassivePowers})` : 'OFF'} • Animação poderes: ${(saved.rules.powerAnimationDurationMs / 1000).toFixed(1).replace('.0', '')}s • Animação passivos: ${(saved.rules.passiveAnimationDurationMs / 1000).toFixed(1).replace('.0', '')}s • IA: ${saved.aiBehavior.languageStyle}/${saved.aiBehavior.gradeAdaptationMode}${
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
        rewardCrateChancePct: saved.rewardCrateChancePct,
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
