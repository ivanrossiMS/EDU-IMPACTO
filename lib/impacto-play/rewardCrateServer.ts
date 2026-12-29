import { DEFAULT_CRATE_DROP_CHANCE_PCT, MAX_CRATE_DROP_CHANCE_PCT, MIN_CRATE_DROP_CHANCE_PCT } from './playConfig'
import type { CrateSourceMode } from './rewardCrate'

export type MatchCrateSource = Exclude<CrateSourceMode, 'pirate'>

export interface CrateDropResolution {
  eligible: boolean
  chancePct: number
  alreadyClaimed: boolean
  alreadyRolled: boolean
}

export function makeCrateClaimKey(playerId: string, source: CrateSourceMode, matchId: string): string {
  return `play_crate:${playerId}:${source}:${matchId}`
}

export function makeCrateRollKey(playerId: string, source: MatchCrateSource, matchId: string): string {
  return `play_crate_roll:${playerId}:${source}:${matchId}`
}

export function clampCrateChancePct(value: unknown): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return DEFAULT_CRATE_DROP_CHANCE_PCT
  return Math.min(MAX_CRATE_DROP_CHANCE_PCT, Math.max(MIN_CRATE_DROP_CHANCE_PCT, Math.round(num)))
}

/**
 * Resolve ou sorteia de forma idempotente (1x por jogador+partida) se o jogador
 * ganhou uma Caixa de Recompensa ao concluir a partida, com base na porcentagem configurada.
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

  const { data: existingRows } = await sb
    .from('configuracoes')
    .select('chave, valor')
    .in('chave', [claimKey, rollKey])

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
      alreadyClaimed: false,
      alreadyRolled: true,
    }
  }

  const eligible =
    safeChance >= 100 ? true : safeChance <= 0 ? false : Math.random() * 100 < safeChance

  const payload = {
    source,
    matchId,
    eligible,
    chancePct: safeChance,
    rolledAt: new Date().toISOString(),
  }

  const { error: insertErr } = await sb.from('configuracoes').insert({
    chave: rollKey,
    valor: payload,
    updated_at: new Date().toISOString(),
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
        alreadyClaimed: false,
        alreadyRolled: true,
      }
    }
  }

  return {
    eligible,
    chancePct: safeChance,
    alreadyClaimed: false,
    alreadyRolled: false,
  }
}
