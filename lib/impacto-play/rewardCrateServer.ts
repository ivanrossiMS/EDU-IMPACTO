import { randomInt } from 'node:crypto'
import { DEFAULT_CRATE_DROP_CHANCE_PCT, MAX_CRATE_DROP_CHANCE_PCT, MIN_CRATE_DROP_CHANCE_PCT } from './playConfig'
import {
  CRATE_TIERS_ORDER,
  evaluateCrateTier,
  rollCrateTier,
  type CrateEvaluationInput,
  type CrateSourceMode,
  type CrateTier,
  type CrateTierWeights,
} from './rewardCrate'

export type MatchCrateSource = Exclude<CrateSourceMode, 'pirate'>

export interface CrateDropResolution {
  eligible: boolean
  chancePct: number
  effectiveChancePct?: number
  alreadyClaimed: boolean
  alreadyRolled: boolean
  tier?: CrateTier | null
  tierWeights?: CrateTierWeights | null
  positionLabel?: string | null
}

export function makeCrateClaimKey(playerId: string, source: CrateSourceMode, matchId: string): string {
  return `play_crate:${playerId}:${source}:${matchId}`
}

export function makeCrateRollKey(playerId: string, source: MatchCrateSource, matchId: string): string {
  return `play_crate_roll:${playerId}:${source}:${matchId}`
}

export function makeCratePityKey(playerId: string): string {
  return `play_crate_pity:${playerId}`
}

export function clampCrateChancePct(value: unknown): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return DEFAULT_CRATE_DROP_CHANCE_PCT
  return Math.min(MAX_CRATE_DROP_CHANCE_PCT, Math.max(MIN_CRATE_DROP_CHANCE_PCT, Math.round(num)))
}

/**
 * Calcula a chance efetiva considerando proteção contra sequência de azar (pity):
 * - 0% nunca sorteia e 100% sempre sorteia.
 * - Entre 1% e 99%, falhas consecutivas aumentam progressivamente a chance até
 *   garantir 100% após no máximo ceil(100 / baseChance) - 1 falhas seguidas
 *   (ex.: em 60%, no máximo 1 falha; em 20%, no máximo 4 falhas).
 */
export function computeEffectiveCrateChancePct(
  baseChancePct: number,
  consecutiveMisses: number
): number {
  const safeChance = clampCrateChancePct(baseChancePct)
  if (safeChance <= 0) return 0
  if (safeChance >= 100) return 100

  const safeMisses = Number.isFinite(consecutiveMisses) ? Math.max(0, Math.floor(consecutiveMisses)) : 0
  if (safeMisses === 0) return safeChance

  const maxMissesBeforeGuarantee = Math.max(1, Math.ceil(100 / safeChance) - 1)
  if (safeMisses >= maxMissesBeforeGuarantee) {
    return 100
  }

  const boost = Math.round(((100 - safeChance) * safeMisses) / (maxMissesBeforeGuarantee + 1))
  return Math.min(99, safeChance + boost)
}

function isValidCrateTier(val: unknown): val is CrateTier {
  return typeof val === 'string' && (CRATE_TIERS_ORDER as string[]).includes(val)
}

function rollPercentUniform(chancePct: number): boolean {
  if (chancePct >= 100) return true
  if (chancePct <= 0) return false
  const thresholdBps = Math.round(chancePct * 100)
  return randomInt(0, 10_000) < thresholdBps
}

export function rollServerCrateTier(evaluationInput: CrateEvaluationInput): {
  tier: CrateTier
  tierWeights: CrateTierWeights
  positionLabel: string
} {
  const evalRes = evaluateCrateTier(evaluationInput)
  const randUnit = randomInt(0, 10_000) / 10_000
  const tier = rollCrateTier(evalRes, randUnit)
  return {
    tier,
    tierWeights: evalRes.tierWeights,
    positionLabel: evalRes.positionLabel,
  }
}

/**
 * Resolve ou sorteia de forma idempotente (1x por jogador+partida) se o jogador
 * ganhou uma Caixa de Recompensa ao concluir a partida (e qual Tier foi sorteado
 * com base na posição e desempenho), com proteção contra sequência de azar entre partidas.
 */
export async function resolveOrRollCrateDrop(params: {
  sb: any
  playerId: string
  source: MatchCrateSource
  matchId: string
  chancePct: number
  evaluationInput?: CrateEvaluationInput
}): Promise<CrateDropResolution> {
  const { sb, playerId, source, matchId, evaluationInput } = params
  const safeChance = clampCrateChancePct(params.chancePct)

  if (!playerId || !matchId) {
    return { eligible: false, chancePct: safeChance, alreadyClaimed: false, alreadyRolled: false }
  }

  const claimKey = makeCrateClaimKey(playerId, source, matchId)
  const rollKey = makeCrateRollKey(playerId, source, matchId)
  const pityKey = makeCratePityKey(playerId)

  const { data: existingRows } = await sb
    .from('configuracoes')
    .select('chave, valor')
    .in('chave', [claimKey, rollKey, pityKey])

  const claimRow = (existingRows || []).find((r: any) => r.chave === claimKey)
  if (claimRow?.valor && typeof claimRow.valor === 'object' && claimRow.valor.winner) {
    const claimedTier = isValidCrateTier(claimRow.valor.tier) ? claimRow.valor.tier : null
    const claimedWeights =
      claimRow.valor.evaluation?.tierWeights && typeof claimRow.valor.evaluation.tierWeights === 'object'
        ? (claimRow.valor.evaluation.tierWeights as CrateTierWeights)
        : null
    return {
      eligible: true,
      chancePct: safeChance,
      alreadyClaimed: true,
      alreadyRolled: true,
      tier: claimedTier,
      tierWeights: claimedWeights,
      positionLabel:
        typeof claimRow.valor.evaluation?.positionLabel === 'string'
          ? claimRow.valor.evaluation.positionLabel
          : null,
    }
  }

  const rollRow = (existingRows || []).find((r: any) => r.chave === rollKey)
  if (rollRow?.valor && typeof rollRow.valor === 'object' && typeof rollRow.valor.eligible === 'boolean') {
    const existingEligible = Boolean(rollRow.valor.eligible)
    let resolvedTier: CrateTier | null = isValidCrateTier(rollRow.valor.tier) ? rollRow.valor.tier : null
    let resolvedWeights: CrateTierWeights | null =
      rollRow.valor.tierWeights && typeof rollRow.valor.tierWeights === 'object'
        ? (rollRow.valor.tierWeights as CrateTierWeights)
        : null
    let resolvedLabel: string | null =
      typeof rollRow.valor.positionLabel === 'string' ? rollRow.valor.positionLabel : null

    // Backfill tier on eligible legacy roll records once if evaluationInput is now available
    if (existingEligible && !resolvedTier && evaluationInput) {
      const rolled = rollServerCrateTier(evaluationInput)
      resolvedTier = rolled.tier
      resolvedWeights = rolled.tierWeights
      resolvedLabel = rolled.positionLabel
      try {
        const table = sb.from('configuracoes')
        if (typeof table?.upsert === 'function') {
          await table.upsert(
            {
              chave: rollKey,
              valor: {
                ...rollRow.valor,
                tier: resolvedTier,
                tierWeights: resolvedWeights,
                positionLabel: resolvedLabel,
              },
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'chave' }
          )
        }
      } catch {
        // Non-fatal
      }
    }

    return {
      eligible: existingEligible,
      chancePct: clampCrateChancePct(rollRow.valor.chancePct ?? safeChance),
      effectiveChancePct:
        typeof rollRow.valor.effectiveChancePct === 'number'
          ? clampCrateChancePct(rollRow.valor.effectiveChancePct)
          : undefined,
      alreadyClaimed: false,
      alreadyRolled: true,
      tier: existingEligible ? resolvedTier : null,
      tierWeights: existingEligible ? resolvedWeights : null,
      positionLabel: existingEligible ? resolvedLabel : null,
    }
  }

  const pityRow = (existingRows || []).find((r: any) => r.chave === pityKey)
  const currentMisses =
    pityRow?.valor && typeof pityRow.valor === 'object' && Number.isFinite(Number(pityRow.valor.misses))
      ? Math.max(0, Math.floor(Number(pityRow.valor.misses)))
      : 0

  const effectiveChance = computeEffectiveCrateChancePct(safeChance, currentMisses)
  const eligible = rollPercentUniform(effectiveChance)
  const rolledTierInfo = eligible && evaluationInput ? rollServerCrateTier(evaluationInput) : null
  const nowIso = new Date().toISOString()

  const payload: Record<string, any> = {
    source,
    matchId,
    eligible,
    chancePct: safeChance,
    effectiveChancePct: effectiveChance,
    pityMissesBefore: currentMisses,
    rolledAt: nowIso,
  }
  if (rolledTierInfo) {
    payload.tier = rolledTierInfo.tier
    payload.tierWeights = rolledTierInfo.tierWeights
    payload.positionLabel = rolledTierInfo.positionLabel
  }

  const { error: insertErr } = await sb.from('configuracoes').insert({
    chave: rollKey,
    valor: payload,
    updated_at: nowIso,
  })

  if (insertErr) {
    const { data: raced } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', rollKey)
      .maybeSingle()
    if (raced?.valor && typeof raced.valor === 'object' && typeof raced.valor.eligible === 'boolean') {
      const racedEligible = Boolean(raced.valor.eligible)
      return {
        eligible: racedEligible,
        chancePct: clampCrateChancePct(raced.valor.chancePct ?? safeChance),
        effectiveChancePct:
          typeof raced.valor.effectiveChancePct === 'number'
            ? clampCrateChancePct(raced.valor.effectiveChancePct)
            : undefined,
        alreadyClaimed: false,
        alreadyRolled: true,
        tier: racedEligible && isValidCrateTier(raced.valor.tier) ? raced.valor.tier : null,
        tierWeights:
          racedEligible && raced.valor.tierWeights && typeof raced.valor.tierWeights === 'object'
            ? (raced.valor.tierWeights as CrateTierWeights)
            : null,
        positionLabel:
          racedEligible && typeof raced.valor.positionLabel === 'string' ? raced.valor.positionLabel : null,
      }
    }
  } else if (safeChance > 0) {
    const nextMisses = eligible ? 0 : currentMisses + 1
    try {
      const table = sb.from('configuracoes')
      if (typeof table?.upsert === 'function') {
        await table.upsert(
          {
            chave: pityKey,
            valor: {
              misses: nextMisses,
              lastSource: source,
              lastMatchId: matchId,
              updatedAt: nowIso,
            },
            updated_at: nowIso,
          },
          { onConflict: 'chave' }
        )
      }
    } catch {
      // Non-fatal: roll itself is already persisted
    }
  }

  return {
    eligible,
    chancePct: safeChance,
    effectiveChancePct: effectiveChance,
    alreadyClaimed: false,
    alreadyRolled: false,
    tier: rolledTierInfo?.tier ?? null,
    tierWeights: rolledTierInfo?.tierWeights ?? null,
    positionLabel: rolledTierInfo?.positionLabel ?? null,
  }
}
