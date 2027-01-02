import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { awardPlayProgress, ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { ensurePlayAvatarCatalogSeeded } from '@/lib/impacto-play/avatarCatalogSeed'
import {
  applyRolledTier,
  buildRouletteStrip,
  CRATE_TIER_META,
  CRATE_TIERS_ORDER,
  evaluateCrateTier,
  resolveGeoCrateOutcome,
  rollCrateReward,
  type CrateEvaluationInput,
  type CrateMatchOutcome,
  type CrateSourceMode,
  type CrateTier,
  type GeoCrateStats,
} from '@/lib/impacto-play/rewardCrate'
import {
  isGeoChallengeMode,
  isGeoHardcoreMode,
} from '@/lib/impacto-play/achievementsEngine'
import { GEOGUESS_MODES } from '@/lib/impacto-play/geoguess/types'
import {
  makeCrateClaimKey,
  resolveOrRollCrateDrop,
  rollServerCrateTier,
} from '@/lib/impacto-play/rewardCrateServer'
import { resolveRoomWinners } from '@/lib/impacto-play/roomHistory'
import { PASSIVE_POWERS_LIST } from '@/lib/impacto-play/passivePowers'
import { getPassivePowerDynamicCopy } from '@/lib/impacto-play/powerEffects'
import {
  getPlayerPassiveData,
  grantPlayerPassivePower,
  hasPirateTreasureUnlock,
} from '@/lib/impacto-play/passivePowersServer'
import { getCrateRewardMultipliers } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { loadSnakeCosmeticsSafe } from '@/lib/impacto-play/snake/snakeStatsServer'
import type { PlayAnswerData } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isGuardianReadOnly && !requestedAlunoId) {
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

  try {
    const body = await request.json().catch(() => ({}))
    const source = body?.source as CrateSourceMode
    const matchId = typeof body?.matchId === 'string' ? body.matchId.trim() : ''

    if (!['solo', 'duel', 'arena', 'pirate', 'snake', 'geoguess'].includes(source) || !matchId) {
      return NextResponse.json({ error: 'Parâmetros inválidos (source/matchId).' }, { status: 400 })
    }

    const sb = getAdminClient()
    const claimKey = makeCrateClaimKey(actor.playerId, source, matchId)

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
      getImpactoPlayConfig({ bypassCache: true }),
      getPlayerPassiveData(sb, actor.playerId, { bypassCache: true }),
      ensurePlayAvatarCatalogSeeded(sb),
    ])

    let outcome: CrateMatchOutcome = source === 'solo' ? 'solo' : 'defeat'
    let correctCount = 0
    let totalQuestions = 5
    let detailedScore = 0
    let difficulty = 'medium'
    let rank: number | undefined
    let totalParticipants: number | undefined
    let teamBased: boolean | undefined
    let teamRank: number | undefined
    let totalTeams: number | undefined
    let pirateMatchMode: 'solo' | 'duel' | 'arena' | undefined
    let preRolledTier: CrateTier | null = null
    let snakeStats: CrateEvaluationInput['snakeStats']
    let geoStats: GeoCrateStats | undefined

    if (source === 'snake') {
      const receiptKey = `play_snake_match_receipt:${actor.playerId}:${matchId}`
      const isUuidMatch = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        matchId
      )

      const [{ data: receiptRow }, { data: matchRow }, { data: fallbackStatsRow }] = await Promise.all([
        sb.from('configuracoes').select('valor').eq('chave', receiptKey).maybeSingle(),
        isUuidMatch
          ? sb
              .from('play_snake_match_players')
              .select('*')
              .eq('room_id', matchId)
              .eq('player_id', actor.playerId)
              .order('finished_at', { ascending: false })
              .limit(1)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        sb
          .from('configuracoes')
          .select('valor')
          .eq('chave', `snake_player_stats_${actor.playerId}`)
          .maybeSingle(),
      ])

      const receipt =
        receiptRow?.valor && typeof receiptRow.valor === 'object' ? (receiptRow.valor as any) : null
      let recentMatch: any = null
      if (!receipt && !matchRow && fallbackStatsRow?.valor) {
        try {
          const parsed =
            typeof fallbackStatsRow.valor === 'string'
              ? JSON.parse(fallbackStatsRow.valor)
              : fallbackStatsRow.valor
          if (Array.isArray(parsed?.recentMatches)) {
            recentMatch = parsed.recentMatches.find(
              (m: any) => String(m?.room_id || '') === matchId || String(m?.raw_room_id || '') === matchId
            )
          }
        } catch {}
      }

      const resolved = receipt || matchRow || recentMatch
      if (!resolved) {
        return NextResponse.json(
          { error: 'Partida Snake não encontrada para resgate de caixa.' },
          { status: 404 }
        )
      }

      const isWinner = Boolean(resolved.isWinner ?? resolved.is_winner)
      const isDraw = Boolean(resolved.isDraw ?? resolved.is_draw) && !isWinner
      const snakeMode = String(resolved.mode || 'arena_global')
      const finalRank = Math.max(1, Number(resolved.finalRank ?? resolved.final_rank ?? 1))
      const isTeamSnake = snakeMode === 'batalha_turmas' || snakeMode === 'equipes'
      const resolvedTotalParticipants = Math.max(
        finalRank,
        Number(resolved.totalParticipants ?? resolved.total_participants ?? (snakeMode === 'duelo_1v1' ? 2 : 10))
      )
      const resolvedTeamRank =
        typeof resolved.teamRank === 'number' && resolved.teamRank >= 1 ? resolved.teamRank : undefined
      const resolvedTotalTeams =
        typeof resolved.totalTeams === 'number' && resolved.totalTeams >= 2 ? resolved.totalTeams : undefined
      const maxMass = Math.max(40, Number(resolved.maxMass ?? resolved.max_mass ?? 160))
      const eliminations = Math.max(0, Number(resolved.eliminations ?? 0))
      const bonusGemsEaten = Math.max(0, Number(resolved.bonusGemsEaten ?? resolved.bonus_gems_eaten ?? 0))
      const megaCoresEaten = Math.max(0, Number(resolved.megaCoresEaten ?? resolved.mega_cores_eaten ?? 0))
      const durationSeconds = Math.max(10, Number(resolved.durationSeconds ?? resolved.duration_seconds ?? 60))
      const finalScore = Math.max(0, Number(resolved.finalScore ?? resolved.final_score ?? maxMass))

      const effPos = isTeamSnake && resolvedTeamRank ? resolvedTeamRank : finalRank
      const effPool = isTeamSnake && resolvedTotalTeams ? resolvedTotalTeams : resolvedTotalParticipants
      outcome = isWinner
        ? 'victory'
        : isDraw
          ? 'draw'
          : effPool >= 3 && (effPos === 2 || (effPos === 3 && effPool >= 4))
            ? 'podium'
            : 'defeat'
      correctCount = 1
      totalQuestions = 1
      detailedScore = finalScore
      rank = finalRank
      totalParticipants = resolvedTotalParticipants
      teamBased = isTeamSnake
      teamRank = resolvedTeamRank
      totalTeams = resolvedTotalTeams
      snakeStats = {
        mode: snakeMode,
        finalRank,
        totalParticipants: resolvedTotalParticipants,
        teamRank: resolvedTeamRank,
        totalTeams: resolvedTotalTeams,
        isWinner,
        isDraw,
        maxMass,
        eliminations,
        bonusGemsEaten,
        megaCoresEaten,
        durationSeconds,
        finalScore,
      }

      if (receipt && receipt.crateEligible === false) {
        return NextResponse.json(
          { error: `Que pena! A Caixa de Recompensa não foi sorteada nesta partida (${cfg.rewardCrateChancePct}% de chance).` },
          { status: 403 }
        )
      }

      if (receipt && typeof receipt.crateTier === 'string' && (CRATE_TIERS_ORDER as string[]).includes(receipt.crateTier)) {
        preRolledTier = receipt.crateTier as CrateTier
      }

      if (!receipt || typeof receipt.crateEligible !== 'boolean' || !preRolledTier) {
        const drop = await resolveOrRollCrateDrop({
          sb,
          playerId: actor.playerId,
          source: 'snake',
          matchId,
          chancePct: cfg.rewardCrateChancePct,
          evaluationInput: {
            source: 'snake',
            outcome,
            correctCount,
            totalQuestions,
            detailedScore,
            playerLevel: Number(profile.level || 1),
            rank,
            totalParticipants,
            teamBased,
            teamRank,
            totalTeams,
            snakeStats,
          },
        })
        if (!drop.eligible) {
          return NextResponse.json(
            { error: `Que pena! A Caixa de Recompensa não foi sorteada nesta partida (${drop.chancePct}% de chance).` },
            { status: 403 }
          )
        }
        if (drop.tier) preRolledTier = drop.tier
      }
    } else if (source === 'geoguess') {
      const receiptKey = `play_geoguess_match_receipt:${actor.playerId}:${matchId}`
      const isUuidMatch = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        matchId
      )

      const [{ data: receiptRow }, { data: matchRow }, { data: fallbackStatsRow }] = await Promise.all([
        sb.from('configuracoes').select('valor').eq('chave', receiptKey).maybeSingle(),
        isUuidMatch
          ? sb
              .from('play_geoguess_match_players')
              .select('*')
              .eq('room_id', matchId)
              .eq('player_id', actor.playerId)
              .order('finished_at', { ascending: false })
              .limit(1)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        sb
          .from('configuracoes')
          .select('valor')
          .eq('chave', `geoguess_player_stats_${actor.playerId}`)
          .maybeSingle(),
      ])

      const receipt =
        receiptRow?.valor && typeof receiptRow.valor === 'object' ? (receiptRow.valor as any) : null
      let recentMatch: any = null
      if (!receipt && !matchRow && fallbackStatsRow?.valor) {
        try {
          const parsed =
            typeof fallbackStatsRow.valor === 'string'
              ? JSON.parse(fallbackStatsRow.valor)
              : fallbackStatsRow.valor
          if (Array.isArray(parsed?.recentMatches)) {
            recentMatch = parsed.recentMatches.find(
              (m: any) => String(m?.room_id || '') === matchId || String(m?.id || '') === matchId
            )
          }
        } catch {}
      }

      const resolved = receipt || matchRow || recentMatch
      if (!resolved) {
        return NextResponse.json(
          { error: 'Partida Impacto - Geo não encontrada para resgate de caixa.' },
          { status: 404 }
        )
      }

      const isVoluntaryLeft =
        resolved.leftReason === 'voluntary_left' ||
        (Boolean(resolved.leftEarly) &&
          resolved.leftReason !== 'eliminated_left' &&
          resolved.eliminatedRound == null &&
          resolved.eliminated_round == null)
      if (isVoluntaryLeft) {
        return NextResponse.json(
          { error: 'Jogadores que abandonaram a partida não recebem caixa de recompensa.' },
          { status: 403 }
        )
      }

      const geoMode = String(resolved.mode || 'explorador_mundial')
      const modeDef = GEOGUESS_MODES.find(m => m.id === geoMode)
      const isWinner = Boolean(resolved.isWinner ?? resolved.is_winner)
      const isDraw = Boolean(resolved.isDraw) && !isWinner
      const finalRank = Math.max(1, Number(resolved.rank ?? resolved.final_rank ?? 1))
      const totalPart = Math.max(
        finalRank,
        Number(
          resolved.totalParticipants ??
            resolved.total_participants ??
            (modeDef?.isMultiplayer ? 2 : 1)
        )
      )
      const isSoloGeo =
        typeof resolved.isSolo === 'boolean'
          ? resolved.isSolo
          : (!modeDef?.isMultiplayer && totalPart <= 1) || totalPart <= 1
      const isTeamGeo = Boolean(resolved.teamBased)
      const resolvedTeamRank =
        typeof resolved.teamRank === 'number' && resolved.teamRank >= 1
          ? Math.round(resolved.teamRank)
          : undefined
      const resolvedTotalTeams =
        typeof resolved.totalTeams === 'number' && resolved.totalTeams >= 2
          ? Math.round(resolved.totalTeams)
          : undefined
      const countriesHit = Math.max(0, Number(resolved.countriesHit ?? resolved.countries_hit ?? 0))
      const citiesHit = Math.max(0, Number(resolved.citiesHit ?? resolved.cities_hit ?? 0))
      const perfectGuesses = Math.max(0, Number(resolved.perfectGuesses ?? resolved.perfect_guesses ?? 0))
      const avgErrorKm = Math.max(0, Number(resolved.avgErrorKm ?? resolved.avg_error_km ?? 0))
      const durationSeconds = Math.max(0, Number(resolved.durationSeconds ?? resolved.duration_seconds ?? 0))
      const roundsFromData =
        resolved.rounds_data && typeof resolved.rounds_data === 'object'
          ? Object.keys(resolved.rounds_data).length
          : 0
      const roundCount = Math.max(1, Number(resolved.roundCount ?? (roundsFromData || 5)))
      const totalScore = Math.max(0, Number(resolved.totalScore ?? resolved.total_score ?? 0))
      const maxPossibleScore = Math.max(5000, Number(resolved.maxPossibleScore || roundCount * 5000))
      const soloMedal = typeof resolved.soloMedal === 'string' ? resolved.soloMedal : undefined

      outcome = resolveGeoCrateOutcome({
        isSolo: isSoloGeo,
        isWinner,
        isDraw,
        rank: finalRank,
        totalParticipants: totalPart,
        teamBased: isTeamGeo,
        teamRank: resolvedTeamRank,
        totalTeams: resolvedTotalTeams,
      })
      correctCount = countriesHit
      totalQuestions = roundCount
      detailedScore = totalScore
      rank = finalRank
      totalParticipants = totalPart
      teamBased = isTeamGeo
      teamRank = resolvedTeamRank
      totalTeams = resolvedTotalTeams
      geoStats = {
        mode: geoMode,
        isSolo: isSoloGeo,
        isDraw,
        isHardcore: isGeoHardcoreMode(geoMode),
        isChallenge: isGeoChallengeMode(geoMode),
        totalScore,
        maxPossibleScore,
        roundsPlayed: roundCount,
        countriesHit,
        citiesHit,
        perfectGuesses,
        avgErrorKm,
        soloMedal,
        finalRank,
        totalParticipants: totalPart,
        teamBased: isTeamGeo,
        teamRank: resolvedTeamRank,
        totalTeams: resolvedTotalTeams,
        durationSeconds,
      }

      if (receipt && receipt.crateEligible === false) {
        return NextResponse.json(
          { error: `Que pena! A Caixa de Recompensa não foi sorteada nesta expedição (${cfg.rewardCrateChancePct}% de chance).` },
          { status: 403 }
        )
      }

      if (receipt && typeof receipt.crateTier === 'string' && (CRATE_TIERS_ORDER as string[]).includes(receipt.crateTier)) {
        preRolledTier = receipt.crateTier as CrateTier
      }

      if (!receipt || typeof receipt.crateEligible !== 'boolean' || !preRolledTier) {
        const drop = await resolveOrRollCrateDrop({
          sb,
          playerId: actor.playerId,
          source: 'geoguess',
          matchId,
          chancePct: cfg.rewardCrateChancePct,
          evaluationInput: {
            source: 'geoguess',
            outcome,
            correctCount,
            totalQuestions,
            detailedScore,
            playerLevel: Number(profile.level || 1),
            rank,
            totalParticipants,
            teamBased,
            teamRank,
            totalTeams,
            geoStats,
          },
        })
        if (!drop.eligible) {
          return NextResponse.json(
            { error: `Que pena! A Caixa de Recompensa não foi sorteada nesta expedição (${drop.chancePct}% de chance).` },
            { status: 403 }
          )
        }
        if (drop.tier) preRolledTier = drop.tier
      }
    } else if (source === 'pirate') {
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
      if (source === 'solo' && duel.mode !== 'solo') {
        return NextResponse.json({ error: 'Tipo de partida inválido para Treino Solo.' }, { status: 400 })
      }
      if (source === 'duel' && duel.mode === 'solo') {
        return NextResponse.json({ error: 'Tipo de partida inválido para Duelo.' }, { status: 400 })
      }
      if (duel.status !== 'completed') {
        return NextResponse.json({ error: 'A partida ainda não foi concluída.' }, { status: 409 })
      }
      const isChallenger = duel.challenger_id === actor.playerId
      const isChallenged = duel.challenged_id === actor.playerId
      if (source === 'solo' ? !isChallenger : !isChallenger && !isChallenged) {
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
        rank = outcome === 'defeat' ? 2 : 1
        totalParticipants = 2
      }

      const drop = await resolveOrRollCrateDrop({
        sb,
        playerId: actor.playerId,
        source,
        matchId,
        chancePct: cfg.rewardCrateChancePct,
        evaluationInput: {
          source,
          outcome,
          correctCount,
          totalQuestions,
          detailedScore,
          playerLevel: Number(profile.level || 1),
          difficulty,
          rank,
          totalParticipants,
        },
      })
      if (!drop.eligible) {
        return NextResponse.json(
          {
            error: `Que pena! A Caixa de Recompensa não foi sorteada nesta partida (${drop.chancePct}% de chance).`,
          },
          { status: 403 }
        )
      }
      if (drop.tier) preRolledTier = drop.tier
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
      const meRow = sorted.find((p: any) => p.player_id === actor.playerId)
      if (!meRow) {
        return NextResponse.json({ error: 'Você não participou desta sala.' }, { status: 403 })
      }
      if (meRow.has_forfeit) {
        return NextResponse.json(
          { error: 'Jogadores que abandonaram a partida não recebem caixa de recompensa.' },
          { status: 403 }
        )
      }

      const { sorted: canonicalSorted, winners, isDraw, teamSummary } = resolveRoomWinners(
        sorted,
        room.mode
      )
      const activePool = canonicalSorted.filter(p => !p.hasForfeit)
      const rankPool = activePool.length > 0 ? activePool : canonicalSorted
      const hasTeamOpposition =
        room.mode === '2v2' &&
        sorted.some((p: any) => (p.team || 'A') === 'A') &&
        sorted.some((p: any) => (p.team || 'A') === 'B')

      const iWon = hasTeamOpposition
        ? Boolean(
            teamSummary?.winningTeam &&
              teamSummary.winningTeam !== 'draw' &&
              teamSummary.winningTeam === (meRow.team || 'A')
          )
        : Boolean(!isDraw && winners.some(w => w.playerId === actor.playerId))
      const isMatchDraw = hasTeamOpposition ? teamSummary?.winningTeam === 'draw' : isDraw
      const myRank = Math.max(1, rankPool.findIndex(p => p.playerId === actor.playerId) + 1)
      const activeCount = Math.max(1, rankPool.length)

      const ansArr: PlayAnswerData[] = Array.isArray(meRow.answer_data) ? meRow.answer_data : []
      correctCount = ansArr.filter(a => a.isCorrect).length
      totalQuestions = Math.max(1, Number(room.total_questions || ansArr.length || 5))
      detailedScore = Number(meRow.detailed_score || 0)
      difficulty = String(room.difficulty || 'medium')
      outcome = iWon
        ? 'victory'
        : isMatchDraw
          ? 'draw'
          : activeCount >= 3 && (myRank === 2 || (myRank === 3 && activeCount >= 4))
            ? 'podium'
            : 'defeat'
      rank = myRank
      totalParticipants = activeCount
      teamBased = hasTeamOpposition
      teamRank = hasTeamOpposition ? (iWon || isMatchDraw ? 1 : 2) : undefined
      totalTeams = hasTeamOpposition ? 2 : undefined

      const drop = await resolveOrRollCrateDrop({
        sb,
        playerId: actor.playerId,
        source: 'arena',
        matchId,
        chancePct: cfg.rewardCrateChancePct,
        evaluationInput: {
          source: 'arena',
          outcome,
          correctCount,
          totalQuestions,
          detailedScore,
          playerLevel: Number(profile.level || 1),
          difficulty,
          rank,
          totalParticipants,
          teamBased,
          teamRank,
          totalTeams,
        },
      })
      if (!drop.eligible) {
        return NextResponse.json(
          {
            error: `Que pena! A Caixa de Recompensa não foi sorteada nesta partida (${drop.chancePct}% de chance).`,
          },
          { status: 403 }
        )
      }
      if (drop.tier) preRolledTier = drop.tier
    }

    const includeAvatarItems = cfg.rewardCrateIncludeAvatarItems !== false
    const includeSnakeItems = cfg.rewardCrateIncludeSnakeItems !== false

    const [{ data: catalog }, { data: ownedRows }, snakeState] = await Promise.all([
      includeAvatarItems
        ? sb
            .from('play_avatar_catalog')
            .select('id, name, type, rarity, asset_url, is_active')
            .eq('is_active', true)
        : Promise.resolve({ data: [] as any[] }),
      includeAvatarItems
        ? sb.from('play_student_avatars').select('catalog_item_id').eq('player_id', actor.playerId)
        : Promise.resolve({ data: [] as any[] }),
      includeSnakeItems
        ? loadSnakeCosmeticsSafe(sb, actor.playerId, profile)
        : Promise.resolve({ cosmetics: null, unlockedCosmetics: [] as string[] }),
    ])

    const ownedSet = new Set<string>((ownedRows || []).map((r: any) => String(r.catalog_item_id)))
    const ownedSnakeSet = new Set<string>((snakeState?.unlockedCosmetics || []).map(String))
    const ownedPassiveSet = new Set<string>(passiveData.ownedPassiveIds)
    const passivePowersEnabled = cfg.rules.passivePowersEnabled !== false
    const crateMultipliers = getCrateRewardMultipliers(cfg, source)
    const evaluationInput: CrateEvaluationInput = {
      source,
      outcome,
      correctCount,
      totalQuestions,
      detailedScore,
      playerLevel: Number(profile.level || 1),
      difficulty,
      rank,
      totalParticipants,
      teamBased,
      teamRank,
      totalTeams,
      pirateMatchMode,
      snakeStats,
      geoStats,
    }
    const baseEvaluation = evaluateCrateTier(evaluationInput)
    const rolledTier = preRolledTier || rollServerCrateTier(evaluationInput).tier
    const evaluation = applyRolledTier(
      baseEvaluation,
      rolledTier,
      Number(profile.level || 1),
      outcome
    )

    const effectivePassiveCatalog = PASSIVE_POWERS_LIST.map(p => {
      const dynamicCopy = getPassivePowerDynamicCopy(p.id, cfg.rules.passivePowerEffects)
      return dynamicCopy ? { ...p, ...dynamicCopy } : p
    })

    const effectiveXpMult = actor.isStaff ? 0 : crateMultipliers.xpMultiplier
    const winner = rollCrateReward({
      evaluation,
      source,
      catalog: (catalog || []) as any[],
      ownedItemIds: ownedSet,
      includeAvatarItems,
      includeSnakeItems,
      ownedSnakeItemIds: ownedSnakeSet,
      passiveCatalog: effectivePassiveCatalog,
      ownedPassiveIds: ownedPassiveSet,
      passivePowersEnabled,
      xpMultiplier: effectiveXpMult,
      coinsMultiplier: crateMultipliers.coinsMultiplier,
    })

    const { items: rouletteItems, winnerIndex } = buildRouletteStrip({
      winner,
      evaluation,
      source,
      catalog: (catalog || []) as any[],
      includeAvatarItems,
      includeSnakeItems,
      passiveCatalog: effectivePassiveCatalog,
      passivePowersEnabled,
      xpMultiplier: effectiveXpMult,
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
      if (!actor.isStaff) {
        const prog = await awardPlayProgress(actor.playerId, {
          xpToAdd: winner.amount,
          lightweightAchievements: true,
        })
        if (prog?.leveledUp) {
          levelUpInfo = {
            leveledUp: true,
            oldLevel: prog.oldLevel,
            newLevel: prog.newLevel,
            totalXp: prog.profile?.xp,
          }
        }
      }
    } else if (winner.kind === 'coins' && winner.amount) {
      const prog = await awardPlayProgress(actor.playerId, {
        coinsToAdd: winner.amount,
        xpToAdd: actor.isStaff ? 0 : winner.duplicateFallback?.xp || 0,
        lightweightAchievements: true,
      })
      if (!actor.isStaff && prog?.leveledUp) {
        levelUpInfo = {
          leveledUp: true,
          oldLevel: prog.oldLevel,
          newLevel: prog.newLevel,
          totalXp: prog.profile?.xp,
        }
      }
    } else if (winner.kind === 'passive_power' && winner.passivePowerId) {
      await grantPlayerPassivePower(sb, actor.playerId, winner.passivePowerId)
    } else if (winner.snakeItemId) {
      const latestSnakeState = await loadSnakeCosmeticsSafe(sb, actor.playerId, profile)
      const nextUnlocked = Array.from(
        new Set([...latestSnakeState.unlockedCosmetics, winner.snakeItemId])
      )
      await sb
        .from('play_profiles')
        .update({
          snake_unlocked_cosmetics: nextUnlocked,
          updated_at: new Date().toISOString(),
        })
        .eq('player_id', actor.playerId)

      await sb.from('configuracoes').upsert(
        {
          chave: `snake_cosmetics_${actor.playerId}`,
          valor: JSON.stringify({
            cosmetics: latestSnakeState.cosmetics,
            unlockedCosmetics: nextUnlocked,
          }),
        },
        { onConflict: 'chave' }
      )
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
