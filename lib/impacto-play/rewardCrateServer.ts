import { randomInt } from 'node:crypto'
import { DEFAULT_CRATE_DROP_CHANCE_PCT, MAX_CRATE_DROP_CHANCE_PCT, MIN_CRATE_DROP_CHANCE_PCT } from './playConfig'
import type { CrateSourceMode } from './rewardCrate'

export type MatchCrateSource = Exclude<CrateSourceMode, 'pirate'>

export interface CrateDropResolution {
  eligible: boolean
  chancePct: number
  effectiveChancePct?: number
  alreadyClaimed: boolean
  alreadyRolled: boolean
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

function rollPercentUniform(chancePct: number): boolean {
  if (chancePct >= 100) return true
  if (chancePct <= 0) return false
  const thresholdBps = Math.round(chancePct * 100)
  return randomInt(0, 10_000) < thresholdBps
}

/**
 * Resolve ou sorteia de forma idempotente (1x por jogador+partida) se o jogador
 * ganhou uma Caixa de Recompensa ao concluir a partida, com base na porcentagem configurada
 * e proteção contra sequência de azar entre partidas.
 */
export async function resolveOrRollCrateDrop(params: {
  sb: any
  playerId: string
  source: MatchCrateSource
  matchId: string
  chancePct: number
}): Promise<CrateDropResolution> {
  const { sb, playerId, source, matchId } = params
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
    return {
      eligible: true,
      chancePct: safeChance,
      alreadyClaimed: true,
      alreadyRolled: true,
    }
  }

  const rollRow = (existingRows || []).find((r: any) => r.chave === rollKey)
  if (rollRow?.valor && typeof rollRow.valor === 'object' && typeof rollRow.valor.eligible === 'boolean') {
    return {
      eligible: Boolean(rollRow.valor.eligible),
      chancePct: clampCrateChancePct(rollRow.valor.chancePct ?? safeChance),
      effectiveChancePct:
        typeof rollRow.valor.effectiveChancePct === 'number'
          ? clampCrateChancePct(rollRow.valor.effectiveChancePct)
          : undefined,
      alreadyClaimed: false,
      alreadyRolled: true,
    }
  }

  const pityRow = (existingRows || []).find((r: any) => r.chave === pityKey)
  const currentMisses =
    pityRow?.valor && typeof pityRow.valor === 'object' && Number.isFinite(Number(pityRow.valor.misses))
      ? Math.max(0, Math.floor(Number(pityRow.valor.misses)))
      : 0

  const effectiveChance = computeEffectiveCrateChancePct(safeChance, currentMisses)
  const eligible = rollPercentUniform(effectiveChance)
  const nowIso = new Date().toISOString()

  const payload = {
    source,
    matchId,
    eligible,
    chancePct: safeChance,
    effectiveChancePct: effectiveChance,
    pityMissesBefore: currentMisses,
    rolledAt: nowIso,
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
      return {
        eligible: Boolean(raced.valor.eligible),
        chancePct: clampCrateChancePct(raced.valor.chancePct ?? safeChance),
        effectiveChancePct:
          typeof raced.valor.effectiveChancePct === 'number'
            ? clampCrateChancePct(raced.valor.effectiveChancePct)
            : undefined,
        alreadyClaimed: false,
        alreadyRolled: true,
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
  }
}
