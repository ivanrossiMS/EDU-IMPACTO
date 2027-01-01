import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { buildPublicPlayConfigSummary, capEquippedStickers } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { getLevelProgress } from '@/lib/impacto-play/rewards'
import { loadPlayerPassivesBatch } from '@/lib/impacto-play/passivePowersServer'
import { createEmptyQuizStats, loadAllQuizStatsMap } from '@/lib/impacto-play/quizStatsServer'
import { createEmptySnakeStats, loadAllSnakeStatsMap } from '@/lib/impacto-play/snake/snakeStatsServer'
import { createEmptyGeoStats, loadAllGeoStatsMap } from '@/lib/impacto-play/geoguess/storageServer'
import { getTierByWins, getTotalCompetitiveWins } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

type RankingScope = 'escola' | 'serie' | 'turma'
type RankingSort =
  | 'xp'
  | 'wins'
  | 'streak'
  | 'level'
  | 'kills'
  | 'mass'
  | 'matches'
  | 'correct'
  | 'accuracy'
type RankingGame = 'all' | 'quiz' | 'snake' | 'geoguess'

const ALLOWED_SORTS_BY_GAME: Record<RankingGame, Set<RankingSort>> = {
  all: new Set(['xp', 'wins', 'matches', 'streak', 'level']),
  quiz: new Set(['xp', 'wins', 'correct', 'accuracy', 'matches', 'streak', 'level']),
  snake: new Set(['xp', 'wins', 'kills', 'mass', 'matches', 'streak', 'level']),
  geoguess: new Set(['xp', 'wins', 'matches', 'streak', 'level']),
}

function resolveSortForGame(rawSort: string, game: RankingGame): RankingSort {
  const candidate = rawSort as RankingSort
  if (ALLOWED_SORTS_BY_GAME[game].has(candidate)) return candidate
  return 'xp'
}

function isValidClassName(val?: string | null): boolean {
  const s = String(val || '').trim()
  if (!s || /^\d+$/.test(s)) return false
  const lower = s.toLowerCase()
  return lower !== 'turma não informada' && lower !== 'estudante' && lower !== 'escola'
}

function normalizeKey(val?: string | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function formatCleanTurma(turma?: string | null, serie?: string | null): string {
  if (isValidClassName(turma)) return String(turma).trim()
  const s = String(serie || '').trim()
  return s || 'Estudante Impacto'
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const rawScope = searchParams.get('scope') || 'escola'
  const rawSort = searchParams.get('sort') || 'xp'
  const rawGame = searchParams.get('game') || 'all'
  const scope: RankingScope =
    rawScope === 'turma' || rawScope === 'serie' ? rawScope : 'escola'
  const gameFilter: RankingGame =
    rawGame === 'snake' || rawGame === 'quiz'
      ? rawGame
      : rawGame === 'geoguess' || rawGame === 'geo'
        ? 'geoguess'
        : 'all'
  const sortBy: RankingSort = resolveSortForGame(rawSort, gameFilter)
  const requestedAlunoId = searchParams.get('alunoId')

  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  try {
    const sb = getAdminClient()
    const cfg = await getImpactoPlayConfig()
    const playConfigSummary = buildPublicPlayConfigSummary(cfg, actor.actorRole === 'admin')

    if (!actor.isStaff && !cfg.rules.rankingEnabled) {
      const cleanMyTurma = isValidClassName(actor.turma) ? String(actor.turma).trim() : ''
      const cleanMySerie = String(actor.serie || '').trim()
      return NextResponse.json({
        disabledByAdmin: true,
        game: gameFilter,
        sort: sortBy,
        ranking: [],
        myEntry: null,
        rivalAbove: null,
        totalInScope: 0,
        classRankings: [],
        summaryStats: {
          totalPlayers: 0,
          totalSchoolXp: 0,
          totalDuelsWon: 0,
          totalWins: 0,
          totalMatches: 0,
          totalEliminations: 0,
          bestMassSchool: 0,
          totalCorrect: 0,
          highestStreak: 0,
          activeTurmasCount: 0,
        },
        actor: {
          playerId: actor.playerId,
          actorRole: actor.actorRole,
          isStaff: actor.isStaff,
          isGuardianReadOnly: actor.isGuardianReadOnly,
          displayName: actor.displayName,
          turma: cleanMyTurma,
          serie: cleanMySerie,
          linkedStudents: actor.linkedStudents || [],
        },
        playConfigSummary,
        myTurma: cleanMyTurma,
        mySerie: cleanMySerie,
        myPlayerId: actor.playerId,
      })
    }

    if (!actor.isStaff) {
      await ensurePlayProfile(actor)
    }

    const { data, error } = await sb
      .from('play_profiles')
      .select(
        'player_id, display_name, role, turma, serie, unidade, level, xp, coins, streak, best_streak, duel_wins, duels_played, selected_avatar_url, selected_background_url, selected_border_url, equipped_sticker_urls, updated_at'
      )
      .eq('role', 'student')
      .limit(1000)

    if (error) throw error

    const allRows = Array.isArray(data) ? data : []
    const [passivesMap, snakeStatsMap, geoStatsMap, quizStatsMap] = await Promise.all([
      loadPlayerPassivesBatch(
        sb,
        allRows.map((r: any) => String(r.player_id)),
        {
          passivePowersEnabled: cfg.rules.passivePowersEnabled,
          maxActive: cfg.rules.maxActivePassivePowers,
        }
      ),
      loadAllSnakeStatsMap(sb),
      loadAllGeoStatsMap(sb),
      loadAllQuizStatsMap(sb, allRows),
    ])

    // Enrich rows with consistent computed level, cross-game wins, and per-game stats
    const enrichedAll = allRows.map((row: any) => {
      const pid = String(row.player_id)
      const xp = Number(row.xp || 0)
      const sStats = snakeStatsMap.get(pid) || createEmptySnakeStats()
      const gStats = geoStatsMap.get(pid) || createEmptyGeoStats()
      const qStats = quizStatsMap.get(pid) || createEmptyQuizStats()
      const duelWins = Math.max(Number(row.duel_wins || 0), qStats.wins)
      const duelsPlayed = Math.max(Number(row.duels_played || 0), qStats.matchesPlayed)
      const streak = Number(row.streak || 0)
      const bestStreak = Math.max(streak, Number(row.best_streak || 0))
      const levelProgress = getLevelProgress(xp)
      const effectiveLevel = Math.max(Number(row.level || 1), levelProgress.level)
      const stickers = capEquippedStickers(row.equipped_sticker_urls, cfg.rules.maxEquippedStickers)
      const totalWins = getTotalCompetitiveWins(duelWins, sStats.wins, gStats.wins)
      const totalMatches = duelsPlayed + sStats.matchesPlayed + gStats.matchesPlayed
      const tierInfo = getTierByWins(totalWins)
      const winRate =
        qStats.competitiveMatches > 0
          ? qStats.winRatePct
          : duelsPlayed > 0
            ? Math.round((duelWins / duelsPlayed) * 100)
            : 0

      return {
        player_id: pid,
        display_name: String(row.display_name || 'Estudante'),
        role: String(row.role || 'student'),
        turma: String(row.turma || ''),
        serie: String(row.serie || ''),
        unidade: String(row.unidade || ''),
        display_turma: formatCleanTurma(row.turma, row.serie),
        level: effectiveLevel,
        xp,
        coins:
          actor.isStaff || cfg.rules.showCoinsInRanking || pid === actor.playerId
            ? Number(row.coins || 0)
            : 0,
        streak,
        best_streak: bestStreak,
        duel_wins: duelWins,
        total_wins: totalWins,
        duels_played: duelsPlayed,
        total_matches: totalMatches,
        win_rate: winRate,
        quiz_stats: {
          matchesPlayed: qStats.matchesPlayed,
          competitiveMatches: qStats.competitiveMatches,
          wins: qStats.wins,
          losses: qStats.losses,
          draws: qStats.draws,
          xpEarned: qStats.xpEarned,
          correctTotal: qStats.correctTotal,
          questionsTotal: qStats.questionsTotal,
          accuracyPct: qStats.accuracyPct,
          bestScore: qStats.bestScore,
          winRatePct: qStats.winRatePct,
        },
        snake_stats: sStats,
        geoguess_stats: gStats,
        selected_avatar_url: row.selected_avatar_url || '/play/avatars/default-impacto.png',
        selected_background_url: row.selected_background_url || null,
        selected_border_url: row.selected_border_url || null,
        equipped_sticker_urls: stickers,
        equipped_passive_powers: passivesMap.get(pid) || [],
        updated_at: row.updated_at || null,
        level_progress: levelProgress,
        tier: tierInfo.tier,
        isCurrentPlayer: pid === actor.playerId,
      }
    })

    // Filter pool by active game so game-specific rankings only rank players who participated in that game
    const gamePool = enrichedAll.filter(p => {
      if (gameFilter === 'geoguess') {
        return p.geoguess_stats.matchesPlayed > 0 || p.geoguess_stats.xpEarned > 0
      }
      if (gameFilter === 'snake') {
        return (
          p.snake_stats.matchesPlayed > 0 ||
          p.snake_stats.xpEarned > 0 ||
          p.snake_stats.eliminationsTotal > 0 ||
          p.snake_stats.bestMass > 0
        )
      }
      if (gameFilter === 'quiz') {
        return (
          p.quiz_stats.matchesPlayed > 0 ||
          p.quiz_stats.xpEarned > 0 ||
          p.duel_wins > 0 ||
          p.duels_played > 0 ||
          p.quiz_stats.correctTotal > 0
        )
      }
      return true
    })

    const getPlayerGameXp = (p: (typeof enrichedAll)[number]) =>
      gameFilter === 'snake'
        ? p.snake_stats.xpEarned
        : gameFilter === 'geoguess'
          ? p.geoguess_stats.xpEarned
          : gameFilter === 'quiz'
            ? p.quiz_stats.xpEarned
            : p.xp

    const getPlayerGameWins = (p: (typeof enrichedAll)[number]) =>
      gameFilter === 'snake'
        ? p.snake_stats.wins
        : gameFilter === 'geoguess'
          ? p.geoguess_stats.wins
          : gameFilter === 'quiz'
            ? p.quiz_stats.wins
            : p.total_wins

    const getPlayerGameMatches = (p: (typeof enrichedAll)[number]) =>
      gameFilter === 'snake'
        ? p.snake_stats.matchesPlayed
        : gameFilter === 'geoguess'
          ? p.geoguess_stats.matchesPlayed
          : gameFilter === 'quiz'
            ? p.quiz_stats.matchesPlayed
            : p.total_matches

    // School-wide summary stats & class groupings aligned to active gameFilter
    const turmaGroups = new Map<
      string,
      {
        turma: string
        serie: string
        playerCount: number
        totalXp: number
        totalWins: number
        totalMatches: number
        totalEliminations: number
        bestMass: number
        totalCorrect: number
        bestStreak: number
        sumStreak: number
        mvp: (typeof enrichedAll)[number] | null
      }
    >()

    let totalSchoolXp = 0
    let totalWins = 0
    let totalMatches = 0
    let totalEliminations = 0
    let bestMassSchool = 0
    let totalCorrect = 0
    let highestStreak = 0

    for (const p of gamePool) {
      const pXp = getPlayerGameXp(p)
      const pWins = getPlayerGameWins(p)
      const pMatches = getPlayerGameMatches(p)
      const pKills = p.snake_stats.eliminationsTotal
      const pMass = p.snake_stats.bestMass
      const pCorrect = p.quiz_stats.correctTotal

      totalSchoolXp += pXp
      totalWins += pWins
      totalMatches += pMatches
      totalEliminations += pKills
      if (pMass > bestMassSchool) bestMassSchool = pMass
      totalCorrect += pCorrect
      if (p.streak > highestStreak) highestStreak = p.streak

      if (isValidClassName(p.turma)) {
        const key = normalizeKey(p.turma)
        const existing = turmaGroups.get(key)
        if (!existing) {
          turmaGroups.set(key, {
            turma: p.turma.trim(),
            serie: p.serie.trim(),
            playerCount: 1,
            totalXp: pXp,
            totalWins: pWins,
            totalMatches: pMatches,
            totalEliminations: pKills,
            bestMass: pMass,
            totalCorrect: pCorrect,
            bestStreak: p.streak,
            sumStreak: p.streak,
            mvp: p,
          })
        } else {
          existing.playerCount += 1
          existing.totalXp += pXp
          existing.totalWins += pWins
          existing.totalMatches += pMatches
          existing.totalEliminations += pKills
          if (pMass > existing.bestMass) existing.bestMass = pMass
          existing.totalCorrect += pCorrect
          existing.sumStreak += p.streak
          if (p.streak > existing.bestStreak) existing.bestStreak = p.streak
          if (!existing.serie && p.serie) existing.serie = p.serie.trim()

          const curMvp = existing.mvp
          const curMvpXp = curMvp ? getPlayerGameXp(curMvp) : -1
          const curMvpWins = curMvp ? getPlayerGameWins(curMvp) : -1
          if (!curMvp || pXp > curMvpXp || (pXp === curMvpXp && pWins > curMvpWins)) {
            existing.mvp = p
          }
        }
      }
    }

    const actorTurmaNorm = normalizeKey(actor.turma)
    const actorSerieNorm = normalizeKey(actor.serie)

    const classRankings = Array.from(turmaGroups.values())
      .map(g => ({
        turma: g.turma,
        serie: g.serie,
        playerCount: g.playerCount,
        totalXp: g.totalXp,
        avgXp: Math.round(g.totalXp / Math.max(1, g.playerCount)),
        totalWins: g.totalWins,
        totalMatches: g.totalMatches,
        totalEliminations: g.totalEliminations,
        bestMass: g.bestMass,
        totalCorrect: g.totalCorrect,
        bestStreak: g.bestStreak,
        avgStreak: Number((g.sumStreak / Math.max(1, g.playerCount)).toFixed(1)),
        isMyTurma: Boolean(actorTurmaNorm) && normalizeKey(g.turma) === actorTurmaNorm,
        mvp: g.mvp
          ? {
              player_id: g.mvp.player_id,
              display_name: g.mvp.display_name,
              xp: getPlayerGameXp(g.mvp),
              level: g.mvp.level,
              duel_wins: getPlayerGameWins(g.mvp),
              selected_avatar_url: g.mvp.selected_avatar_url,
              selected_background_url: g.mvp.selected_background_url,
              selected_border_url: g.mvp.selected_border_url,
              equipped_sticker_urls: g.mvp.equipped_sticker_urls,
            }
          : null,
      }))
      .sort((a, b) => {
        if (sortBy === 'wins') {
          return b.totalWins - a.totalWins || b.totalXp - a.totalXp || b.avgXp - a.avgXp
        }
        if (sortBy === 'kills') {
          return (
            b.totalEliminations - a.totalEliminations ||
            b.bestMass - a.bestMass ||
            b.totalXp - a.totalXp
          )
        }
        if (sortBy === 'mass') {
          return (
            b.bestMass - a.bestMass ||
            b.totalEliminations - a.totalEliminations ||
            b.totalXp - a.totalXp
          )
        }
        if (sortBy === 'correct') {
          return b.totalCorrect - a.totalCorrect || b.totalWins - a.totalWins || b.totalXp - a.totalXp
        }
        if (sortBy === 'matches') {
          return b.totalMatches - a.totalMatches || b.totalWins - a.totalWins || b.totalXp - a.totalXp
        }
        if (sortBy === 'streak') {
          return b.bestStreak - a.bestStreak || b.avgStreak - a.avgStreak || b.totalXp - a.totalXp
        }
        return b.totalXp - a.totalXp || b.avgXp - a.avgXp || b.totalWins - a.totalWins
      })
      .map((c, idx) => ({
        position: idx + 1,
        ...c,
      }))

    // Filter individual leaderboard by scope
    const scopedRows = gamePool.filter(p => {
      if (scope === 'turma' && isValidClassName(actor.turma)) {
        return normalizeKey(p.turma) === actorTurmaNorm
      }
      if (scope === 'serie' && actorSerieNorm) {
        const pSerieNorm = normalizeKey(p.serie)
        const pTurmaNorm = normalizeKey(p.turma)
        return pSerieNorm === actorSerieNorm || (!pSerieNorm && pTurmaNorm.includes(actorSerieNorm))
      }
      return true
    })

    // Sort individual leaderboard
    const sortedRows = [...scopedRows].sort((a, b) => {
      if (gameFilter === 'snake') {
        if (sortBy === 'wins') {
          return (
            b.snake_stats.wins - a.snake_stats.wins ||
            b.snake_stats.eliminationsTotal - a.snake_stats.eliminationsTotal ||
            b.snake_stats.xpEarned - a.snake_stats.xpEarned ||
            a.display_name.localeCompare(b.display_name, 'pt-BR')
          )
        }
        if (sortBy === 'kills') {
          return (
            b.snake_stats.eliminationsTotal - a.snake_stats.eliminationsTotal ||
            b.snake_stats.bestMass - a.snake_stats.bestMass ||
            b.snake_stats.xpEarned - a.snake_stats.xpEarned ||
            a.display_name.localeCompare(b.display_name, 'pt-BR')
          )
        }
        if (sortBy === 'mass') {
          return (
            b.snake_stats.bestMass - a.snake_stats.bestMass ||
            b.snake_stats.eliminationsTotal - a.snake_stats.eliminationsTotal ||
            b.snake_stats.xpEarned - a.snake_stats.xpEarned ||
            a.display_name.localeCompare(b.display_name, 'pt-BR')
          )
        }
        if (sortBy === 'matches') {
          return (
            b.snake_stats.matchesPlayed - a.snake_stats.matchesPlayed ||
            b.snake_stats.wins - a.snake_stats.wins ||
            b.snake_stats.xpEarned - a.snake_stats.xpEarned ||
            a.display_name.localeCompare(b.display_name, 'pt-BR')
          )
        }
        if (sortBy === 'streak') {
          return (
            b.streak - a.streak ||
            b.best_streak - a.best_streak ||
            b.snake_stats.xpEarned - a.snake_stats.xpEarned ||
            a.display_name.localeCompare(b.display_name, 'pt-BR')
          )
        }
        if (sortBy === 'level') {
          return (
            b.level - a.level ||
            b.snake_stats.xpEarned - a.snake_stats.xpEarned ||
            b.snake_stats.wins - a.snake_stats.wins ||
            a.display_name.localeCompare(b.display_name, 'pt-BR')
          )
        }
        return (
          b.snake_stats.xpEarned - a.snake_stats.xpEarned ||
          b.snake_stats.wins - a.snake_stats.wins ||
          b.snake_stats.eliminationsTotal - a.snake_stats.eliminationsTotal ||
          b.snake_stats.bestMass - a.snake_stats.bestMass ||
          a.display_name.localeCompare(b.display_name, 'pt-BR')
        )
      }

      if (gameFilter === 'quiz') {
        if (sortBy === 'wins') {
          return (
            b.quiz_stats.wins - a.quiz_stats.wins ||
            b.quiz_stats.winRatePct - a.quiz_stats.winRatePct ||
            b.quiz_stats.xpEarned - a.quiz_stats.xpEarned ||
            a.display_name.localeCompare(b.display_name, 'pt-BR')
          )
        }
        if (sortBy === 'correct') {
          return (
            b.quiz_stats.correctTotal - a.quiz_stats.correctTotal ||
            b.quiz_stats.accuracyPct - a.quiz_stats.accuracyPct ||
            b.quiz_stats.xpEarned - a.quiz_stats.xpEarned ||
            a.display_name.localeCompare(b.display_name, 'pt-BR')
          )
        }
        if (sortBy === 'accuracy') {
          const aQualified = a.quiz_stats.questionsTotal >= 5 ? 1 : 0
          const bQualified = b.quiz_stats.questionsTotal >= 5 ? 1 : 0
          return (
            bQualified - aQualified ||
            b.quiz_stats.accuracyPct - a.quiz_stats.accuracyPct ||
            b.quiz_stats.correctTotal - a.quiz_stats.correctTotal ||
            b.quiz_stats.xpEarned - a.quiz_stats.xpEarned ||
            a.display_name.localeCompare(b.display_name, 'pt-BR')
          )
        }
        if (sortBy === 'matches') {
          return (
            b.quiz_stats.matchesPlayed - a.quiz_stats.matchesPlayed ||
            b.quiz_stats.wins - a.quiz_stats.wins ||
            b.quiz_stats.xpEarned - a.quiz_stats.xpEarned ||
            a.display_name.localeCompare(b.display_name, 'pt-BR')
          )
        }
        if (sortBy === 'streak') {
          return (
            b.streak - a.streak ||
            b.best_streak - a.best_streak ||
            b.quiz_stats.xpEarned - a.quiz_stats.xpEarned ||
            a.display_name.localeCompare(b.display_name, 'pt-BR')
          )
        }
        if (sortBy === 'level') {
          return (
            b.level - a.level ||
            b.quiz_stats.xpEarned - a.quiz_stats.xpEarned ||
            b.quiz_stats.wins - a.quiz_stats.wins ||
            a.display_name.localeCompare(b.display_name, 'pt-BR')
          )
        }
        return (
          b.quiz_stats.xpEarned - a.quiz_stats.xpEarned ||
          b.quiz_stats.wins - a.quiz_stats.wins ||
          b.quiz_stats.correctTotal - a.quiz_stats.correctTotal ||
          b.xp - a.xp ||
          a.display_name.localeCompare(b.display_name, 'pt-BR')
        )
      }

      // gameFilter === 'geoguess'
      if (gameFilter === 'geoguess') {
        if (sortBy === 'wins') {
          return b.geoguess_stats.wins - a.geoguess_stats.wins || b.geoguess_stats.xpEarned - a.geoguess_stats.xpEarned
        }
        if (sortBy === 'matches') {
          return b.geoguess_stats.matchesPlayed - a.geoguess_stats.matchesPlayed || b.geoguess_stats.wins - a.geoguess_stats.wins
        }
        if (sortBy === 'streak') {
          return b.streak - a.streak || b.geoguess_stats.xpEarned - a.geoguess_stats.xpEarned
        }
        if (sortBy === 'level') {
          return b.level - a.level || b.geoguess_stats.xpEarned - a.geoguess_stats.xpEarned
        }
        return (
          b.geoguess_stats.xpEarned - a.geoguess_stats.xpEarned ||
          b.geoguess_stats.wins - a.geoguess_stats.wins ||
          b.geoguess_stats.countriesCount - a.geoguess_stats.countriesCount ||
          a.display_name.localeCompare(b.display_name, 'pt-BR')
        )
      }

      // gameFilter === 'all' (Unified Account Leaderboard: Quiz + Snake + GeoGuess)
      if (sortBy === 'wins') {
        return (
          b.total_wins - a.total_wins ||
          b.xp - a.xp ||
          b.total_matches - a.total_matches ||
          b.streak - a.streak ||
          a.display_name.localeCompare(b.display_name, 'pt-BR')
        )
      }
      if (sortBy === 'matches') {
        return (
          b.total_matches - a.total_matches ||
          b.total_wins - a.total_wins ||
          b.xp - a.xp ||
          a.display_name.localeCompare(b.display_name, 'pt-BR')
        )
      }
      if (sortBy === 'streak') {
        return (
          b.streak - a.streak ||
          b.best_streak - a.best_streak ||
          b.xp - a.xp ||
          b.total_wins - a.total_wins ||
          a.display_name.localeCompare(b.display_name, 'pt-BR')
        )
      }
      if (sortBy === 'level') {
        return (
          b.level - a.level ||
          b.xp - a.xp ||
          b.total_wins - a.total_wins ||
          a.display_name.localeCompare(b.display_name, 'pt-BR')
        )
      }
      return (
        b.xp - a.xp ||
        b.total_wins - a.total_wins ||
        b.streak - a.streak ||
        b.level - a.level ||
        a.display_name.localeCompare(b.display_name, 'pt-BR')
      )
    })

    const rankedAll = sortedRows.map((row, idx) => ({
      position: idx + 1,
      ...row,
    }))

    const topRanked = rankedAll
    const myIndex = rankedAll.findIndex(r => r.isCurrentPlayer)
    const myEntryBase = myIndex >= 0 ? rankedAll[myIndex] : null
    const rivalAboveBase = myIndex > 0 ? rankedAll[myIndex - 1] : null

    // Fetch unlocked achievements count for top 30 + current player
    const idsForAch = Array.from(
      new Set([
        ...topRanked.slice(0, 30).map(r => r.player_id),
        ...(myEntryBase ? [myEntryBase.player_id] : []),
        ...(rivalAboveBase ? [rivalAboveBase.player_id] : []),
      ])
    )

    const achCountMap = new Map<string, number>()
    if (idsForAch.length > 0) {
      const { data: achRows } = await sb
        .from('play_student_achievements')
        .select('player_id')
        .in('player_id', idsForAch)
      for (const a of achRows || []) {
        const pid = String(a.player_id)
        achCountMap.set(pid, (achCountMap.get(pid) || 0) + 1)
      }
    }

    const withAch = (row: (typeof rankedAll)[number]) => ({
      ...row,
      achievements_count: achCountMap.get(row.player_id) ?? null,
    })

    const ranking = topRanked.map(withAch)
    const myEntry = myEntryBase ? withAch(myEntryBase) : null
    const rivalAbove = rivalAboveBase ? withAch(rivalAboveBase) : null
    const myAccountRow = !actor.isStaff
      ? enrichedAll.find(r => r.isCurrentPlayer) || null
      : null

    const cleanMyTurma = isValidClassName(actor.turma) ? String(actor.turma).trim() : ''
    const cleanMySerie = String(actor.serie || '').trim()

    return NextResponse.json({
      game: gameFilter,
      sort: sortBy,
      ranking,
      myEntry,
      myAccountSummary: myAccountRow
        ? {
            totalWins: myAccountRow.total_wins,
            quizWins: myAccountRow.duel_wins,
            snakeWins: myAccountRow.snake_stats.wins,
            geoWins: myAccountRow.geoguess_stats?.wins || 0,
            xp: myAccountRow.xp,
            level: myAccountRow.level,
            streak: myAccountRow.streak,
          }
        : null,
      rivalAbove,
      totalInScope: rankedAll.length,
      classRankings,
      summaryStats: {
        totalPlayers: gamePool.length,
        totalSchoolXp,
        totalDuelsWon: totalWins,
        totalWins,
        totalMatches,
        totalEliminations,
        bestMassSchool,
        totalCorrect,
        highestStreak,
        activeTurmasCount: classRankings.length,
      },
      actor: {
        playerId: actor.playerId,
        actorRole: actor.actorRole,
        isStaff: actor.isStaff,
        isGuardianReadOnly: actor.isGuardianReadOnly,
        displayName: actor.displayName,
        turma: cleanMyTurma,
        serie: cleanMySerie,
        linkedStudents: actor.linkedStudents || [],
      },
      playConfigSummary,
      myTurma: cleanMyTurma,
      mySerie: cleanMySerie,
      myPlayerId: actor.playerId,
    })
  } catch (err: any) {
    console.error('[impacto-play/ranking]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar ranking.' }, { status: 500 })
  }
}
