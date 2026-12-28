import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { awardPlayProgress, ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { ensurePlayAvatarCatalogSeeded } from '@/lib/impacto-play/avatarCatalogSeed'
import {
  buildRouletteStrip,
  CRATE_TIER_META,
  evaluateCrateTier,
  rollCrateReward,
  type CrateMatchOutcome,
  type CrateSourceMode,
} from '@/lib/impacto-play/rewardCrate'
import { PASSIVE_POWERS_LIST } from '@/lib/impacto-play/passivePowers'
import { getPassivePowerDynamicCopy } from '@/lib/impacto-play/powerEffects'
import {
  getPlayerPassiveData,
  grantPlayerPassivePower,
  hasPirateTreasureUnlock,
} from '@/lib/impacto-play/passivePowersServer'
import { getCrateRewardMultipliers } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import type { PlayAnswerData } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

function makeClaimKey(playerId: string, source: CrateSourceMode, matchId: string) {
  return `play_crate:${playerId}:${source}:${matchId}`
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isStaff && !requestedAlunoId) {
    return NextResponse.json({
      crates: [],
      summary: {
        totalCrates: 0,
        totalBonusXp: 0,
        totalBonusCoins: 0,
        cosmeticsUnlocked: 0,
        tierCounts: { wood: 0, bronze: 0, silver: 0, gold: 0, diamond: 0 },
        rarityCounts: { common: 0, rare: 0, epic: 0, legendary: 0 },
      },
      isReadOnly: true,
      isMirrorSession: false,
    })
  }

  try {
    const sb = getAdminClient()
    const prefix = `play_crate:${actor.playerId}:%`
    const { data: rows, error } = await sb
      .from('configuracoes')
      .select('chave, valor, updated_at')
      .like('chave', prefix)
      .order('updated_at', { ascending: false })
      .limit(120)

    if (error) {
      throw new Error(error.message || 'Erro ao buscar histórico de caixas.')
    }

    const tierCounts = { wood: 0, bronze: 0, silver: 0, gold: 0, diamond: 0 }
    const rarityCounts = { common: 0, rare: 0, epic: 0, legendary: 0 }
    let totalBonusXp = 0
    let totalBonusCoins = 0
    let cosmeticsUnlocked = 0

    const crates = (rows || [])
      .map((row: any) => {
        const val = row?.valor
        if (!val || typeof val !== 'object' || !val.winner) return null
        const tier = (val.tier || 'wood') as keyof typeof tierCounts
        const rarity = (val.winner.rarity || 'common') as keyof typeof rarityCounts
        if (tier in tierCounts) tierCounts[tier]++
        if (rarity in rarityCounts) rarityCounts[rarity]++

        if (val.winner.kind === 'xp') {
          totalBonusXp += Number(val.winner.amount || 0)
        } else if (val.winner.kind === 'coins') {
          totalBonusCoins += Number(val.winner.amount || 0)
          if (val.winner.duplicateFallback?.xp) {
            totalBonusXp += Number(val.winner.duplicateFallback.xp || 0)
          }
        } else {
          cosmeticsUnlocked++
        }

        return {
          id: String(row.chave),
          source: val.source as CrateSourceMode,
          matchId: String(val.matchId || ''),
          outcome: val.outcome as CrateMatchOutcome,
          tier: val.tier,
          tierMeta: val.tierMeta || CRATE_TIER_META[tier],
          evaluation: val.evaluation,
          winner: val.winner,
          claimedAt: val.claimedAt || row.updated_at,
        }
      })
      .filter(Boolean)

    return NextResponse.json({
      crates,
      summary: {
        totalCrates: crates.length,
        totalBonusXp,
        totalBonusCoins,
        cosmeticsUnlocked,
        tierCounts,
        rarityCounts,
      },
      isReadOnly: actor.isGuardianReadOnly,
      isMirrorSession: Boolean(actor.isMirrorSession),
    })
  } catch (err: any) {
    console.error('[impacto-play/reward-crate GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar histórico de caixas.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo Visualização (Espelhar): não é possível abrir caixas pela conta do aluno.' },
      { status: 403 }
    )
  }
  if (actor.isGuardianReadOnly) {
    return NextResponse.json({ error: 'Responsáveis não podem abrir caixas de recompensa.' }, { status: 403 })
  }
  if (actor.isStaff) {
    return NextResponse.json({ error: 'Perfis docentes/administrativos não recebem caixas de jogador.' }, { status: 403 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const source = body?.source as CrateSourceMode
    const matchId = typeof body?.matchId === 'string' ? body.matchId.trim() : ''

    if (!['solo', 'duel', 'arena', 'pirate'].includes(source) || !matchId) {
      return NextResponse.json({ error: 'Parâmetros inválidos (source/matchId).' }, { status: 400 })
    }

    const sb = getAdminClient()
    const claimKey = makeClaimKey(actor.playerId, source, matchId)

    // Idempotência: se a caixa desta partida já foi aberta/gerada, retorna o mesmo resultado
    const { data: existingClaim } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', claimKey)
      .maybeSingle()

    if (existingClaim?.valor && typeof existingClaim.valor === 'object') {
      return NextResponse.json({
        ...(existingClaim.valor as Record<string, any>),
        alreadyClaimed: true,
      })
    }

    const [profile, cfg, passiveData] = await Promise.all([
      ensurePlayProfile(actor),
      getImpactoPlayConfig(),
      getPlayerPassiveData(sb, actor.playerId, { bypassCache: true }),
      ensurePlayAvatarCatalogSeeded(sb),
    ])

    let outcome: CrateMatchOutcome = source === 'solo' ? 'solo' : 'defeat'
    let correctCount = 0
    let totalQuestions = 5
    let detailedScore = 0
    let difficulty = 'medium'
    let pirateMatchMode: 'solo' | 'duel' | 'arena' | undefined

    if (source === 'pirate') {
      const unlocked = await hasPirateTreasureUnlock(sb, actor.playerId, matchId)
      if (!unlocked) {
        return NextResponse.json(
          { error: 'Baú do Tesouro Pirata ainda não foi desbloqueado nesta partida (acerte 3 questões seguidas após ativar o poder).' },
          { status: 403 }
        )
      }

      const rawMatchId = matchId.startsWith('match:') ? matchId.slice(6) : matchId
      let resolvedMode: 'solo' | 'duel' | 'arena' = 'duel'
      let resolvedDifficulty = 'medium'
      let resolvedScore = 420

      if (rawMatchId) {
        const [{ data: duel }, { data: room }] = await Promise.all([
          sb
            .from('play_duels')
            .select('mode, difficulty, challenger_id, challenger_answer_data, challenged_answer_data')
            .eq('id', rawMatchId)
            .maybeSingle(),
          sb
            .from('play_live_rooms')
            .select('mode, difficulty')
            .eq('id', rawMatchId)
            .maybeSingle(),
        ])

        if (duel) {
          resolvedMode = duel.mode === 'solo' ? 'solo' : 'duel'
          resolvedDifficulty = String(duel.difficulty || 'medium')
          const ansArr: PlayAnswerData[] =
            duel.challenger_id === actor.playerId
              ? Array.isArray(duel.challenger_answer_data)
                ? duel.challenger_answer_data
                : []
              : Array.isArray(duel.challenged_answer_data)
                ? duel.challenged_answer_data
                : []
          const firstThree = ansArr.slice(0, 3)
          if (firstThree.length > 0) {
            resolvedScore = firstThree.reduce((sum, a) => sum + Number(a?.pointsEarned || 0), 0)
          }
        } else if (room) {
          resolvedMode = 'arena'
          resolvedDifficulty = String(room.difficulty || 'medium')
          const { data: playerRow } = await sb
            .from('play_live_players')
            .select('answer_data')
            .eq('room_id', rawMatchId)
            .eq('player_id', actor.playerId)
            .maybeSingle()
          const ansArr: PlayAnswerData[] = Array.isArray(playerRow?.answer_data)
            ? playerRow.answer_data
            : []
          const firstThree = ansArr.slice(0, 3)
          if (firstThree.length > 0) {
            resolvedScore = firstThree.reduce((sum, a) => sum + Number(a?.pointsEarned || 0), 0)
          }
        }
      }

      pirateMatchMode = resolvedMode
      outcome = resolvedMode === 'solo' ? 'solo' : 'victory'
      correctCount = 3
      totalQuestions = 3
      detailedScore = resolvedScore
      difficulty = resolvedDifficulty
    } else if (source === 'solo' || source === 'duel') {
      const { data: duel } = await sb.from('play_duels').select('*').eq('id', matchId).maybeSingle()
      if (!duel) {
        return NextResponse.json({ error: 'Partida não encontrada.' }, { status: 404 })
      }
      if (duel.status !== 'completed') {
        return NextResponse.json({ error: 'A partida ainda não foi concluída.' }, { status: 409 })
      }
      const isChallenger = duel.challenger_id === actor.playerId
      const isChallenged = duel.challenged_id === actor.playerId
      if (!isChallenger && !isChallenged) {
        return NextResponse.json({ error: 'Você não participou desta partida.' }, { status: 403 })
      }

      totalQuestions = Math.max(1, Number(duel.question_count || 5))
      difficulty = String(duel.difficulty || 'medium')
      correctCount = Number(isChallenger ? duel.challenger_score || 0 : duel.challenged_score || 0)
      detailedScore = Number(
        isChallenger ? duel.challenger_detailed_score || 0 : duel.challenged_detailed_score || 0
      )

      if (source === 'solo') {
        outcome = 'solo'
      } else {
        outcome =
          duel.winner_id === actor.playerId
            ? 'victory'
            : duel.winner_id === 'draw'
              ? 'draw'
              : 'defeat'
      }
    } else {
      // arena (1v1, 2v2, classroom)
      const [{ data: room }, { data: players }] = await Promise.all([
        sb.from('play_live_rooms').select('*').eq('id', matchId).maybeSingle(),
        sb
          .from('play_live_players')
          .select('*')
          .eq('room_id', matchId)
          .order('detailed_score', { ascending: false }),
      ])

      if (!room) {
        return NextResponse.json({ error: 'Sala da Arena não encontrada.' }, { status: 404 })
      }
      if (room.status !== 'finished') {
        return NextResponse.json({ error: 'A partida da Arena ainda não foi finalizada.' }, { status: 409 })
      }

      const sorted = players || []
      const idx = sorted.findIndex((p: any) => p.player_id === actor.playerId)
      if (idx === -1) {
        return NextResponse.json({ error: 'Você não participou desta sala.' }, { status: 403 })
      }

      const meRow = sorted[idx]
      if (meRow.has_forfeit) {
        return NextResponse.json(
          { error: 'Jogadores que abandonaram a partida não recebem caixa de recompensa.' },
          { status: 403 }
        )
      }

      const ansArr: PlayAnswerData[] = Array.isArray(meRow.answer_data) ? meRow.answer_data : []
      correctCount = ansArr.filter(a => a.isCorrect).length
      totalQuestions = Math.max(1, Number(room.total_questions || ansArr.length || 5))
      detailedScore = Number(meRow.detailed_score || 0)
      difficulty = String(room.difficulty || 'medium')

      const topScore = Number(sorted[0]?.detailed_score || 0)
      const topPlayers = sorted.filter((p: any) => Number(p.detailed_score || 0) === topScore)
      const isDraw = sorted.length > 1 && topPlayers.length > 1 && topScore > 0

      if (isDraw && Number(meRow.detailed_score || 0) === topScore) {
        outcome = 'draw'
      } else if (idx === 0 && sorted.length > 1) {
        outcome = 'victory'
      } else if (idx <= 2 && sorted.length >= 3) {
        outcome = 'podium'
      } else {
        outcome = 'defeat'
      }
    }

    const [{ data: catalog }, { data: ownedRows }] = await Promise.all([
      sb
        .from('play_avatar_catalog')
        .select('id, name, type, rarity, asset_url, is_active')
        .eq('is_active', true),
      sb.from('play_student_avatars').select('catalog_item_id').eq('player_id', actor.playerId),
    ])

    const ownedSet = new Set<string>((ownedRows || []).map((r: any) => String(r.catalog_item_id)))
    const ownedPassiveSet = new Set<string>(passiveData.ownedPassiveIds)
    const passivePowersEnabled = cfg.rules.passivePowersEnabled !== false
    const crateMultipliers = getCrateRewardMultipliers(cfg, source)
    const evaluation = evaluateCrateTier({
      source,
      outcome,
      correctCount,
      totalQuestions,
      detailedScore,
      playerLevel: Number(profile.level || 1),
      difficulty,
      pirateMatchMode,
    })

    const effectivePassiveCatalog = PASSIVE_POWERS_LIST.map(p => {
      const dynamicCopy = getPassivePowerDynamicCopy(p.id, cfg.rules.passivePowerEffects)
      return dynamicCopy ? { ...p, ...dynamicCopy } : p
    })

    const winner = rollCrateReward({
      evaluation,
      source,
      catalog: (catalog || []) as any[],
      ownedItemIds: ownedSet,
      passiveCatalog: effectivePassiveCatalog,
      ownedPassiveIds: ownedPassiveSet,
      passivePowersEnabled,
      xpMultiplier: crateMultipliers.xpMultiplier,
      coinsMultiplier: crateMultipliers.coinsMultiplier,
    })

    const { items: rouletteItems, winnerIndex } = buildRouletteStrip({
      winner,
      evaluation,
      source,
      catalog: (catalog || []) as any[],
      passiveCatalog: effectivePassiveCatalog,
      passivePowersEnabled,
      xpMultiplier: crateMultipliers.xpMultiplier,
      coinsMultiplier: crateMultipliers.coinsMultiplier,
    })

    // Persiste o claim antes de entregar os prêmios para evitar duplicidade concorrente
    const payloadToSave = {
      source,
      matchId,
      outcome,
      tier: evaluation.tier,
      tierMeta: CRATE_TIER_META[evaluation.tier],
      evaluation,
      winner,
      rouletteItems,
      winnerIndex,
      claimedAt: new Date().toISOString(),
    }

    const { error: claimSaveErr } = await sb.from('configuracoes').insert({
      chave: claimKey,
      valor: payloadToSave,
      updated_at: new Date().toISOString(),
    })

    if (claimSaveErr) {
      // Se houve corrida, tenta ler o registro vencedor
      const { data: raced } = await sb
        .from('configuracoes')
        .select('valor')
        .eq('chave', claimKey)
        .maybeSingle()
      if (raced?.valor && typeof raced.valor === 'object') {
        return NextResponse.json({
          ...(raced.valor as Record<string, any>),
          alreadyClaimed: true,
        })
      }
    }

    // Entrega a recompensa no perfil do jogador
    let levelUpInfo: { leveledUp: boolean; oldLevel: number; newLevel: number; totalXp?: number } | null = null

    if (winner.kind === 'xp' && winner.amount) {
      const prog = await awardPlayProgress(actor.playerId, {
        xpToAdd: winner.amount,
      })
      if (prog?.leveledUp) {
        levelUpInfo = {
          leveledUp: true,
          oldLevel: prog.oldLevel,
          newLevel: prog.newLevel,
          totalXp: prog.profile?.xp,
        }
      }
    } else if (winner.kind === 'coins' && winner.amount) {
      const prog = await awardPlayProgress(actor.playerId, {
        coinsToAdd: winner.amount,
        xpToAdd: winner.duplicateFallback?.xp || 0,
      })
      if (prog?.leveledUp) {
        levelUpInfo = {
          leveledUp: true,
          oldLevel: prog.oldLevel,
          newLevel: prog.newLevel,
          totalXp: prog.profile?.xp,
        }
      }
    } else if (winner.kind === 'passive_power' && winner.passivePowerId) {
      await grantPlayerPassivePower(sb, actor.playerId, winner.passivePowerId)
    } else if (winner.catalogItemId) {
      await sb.from('play_student_avatars').upsert(
        {
          player_id: actor.playerId,
          catalog_item_id: winner.catalogItemId,
          acquisition_type: 'reward_crate',
        },
        { onConflict: 'player_id,catalog_item_id', ignoreDuplicates: true }
      )
    }

    return NextResponse.json({
      ...payloadToSave,
      alreadyClaimed: false,
      levelUpInfo,
    })
  } catch (err: any) {
    console.error('[impacto-play/reward-crate]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao gerar caixa de recompensa.' }, { status: 500 })
  }
}
