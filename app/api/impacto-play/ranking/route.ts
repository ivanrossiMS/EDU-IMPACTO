import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { buildPublicPlayConfigSummary, capEquippedStickers } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { getLevelProgress } from '@/lib/impacto-play/rewards'
import { loadPlayerPassivesBatch } from '@/lib/impacto-play/passivePowersServer'
import { getTierByWins } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

type RankingScope = 'escola' | 'serie' | 'turma'
type RankingSort = 'xp' | 'wins' | 'streak' | 'level'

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
  const scope: RankingScope =
    rawScope === 'turma' || rawScope === 'serie' ? rawScope : 'escola'
  const sortBy: RankingSort =
    rawSort === 'wins' || rawSort === 'streak' || rawSort === 'level' ? rawSort : 'xp'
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
        ranking: [],
        myEntry: null,
        rivalAbove: null,
        totalInScope: 0,
        classRankings: [],
        summaryStats: {
          totalPlayers: 0,
          totalSchoolXp: 0,
          totalDuelsWon: 0,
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
    const passivesMap = await loadPlayerPassivesBatch(
      sb,
      allRows.map((r: any) => String(r.player_id)),
      {
        passivePowersEnabled: cfg.rules.passivePowersEnabled,
        maxActive: cfg.rules.maxActivePassivePowers,
      }
    )

    // Enrich rows with consistent computed level, winRate & tier
    const enrichedAll = allRows.map((row: any) => {
      const xp = Number(row.xp || 0)
      const duelWins = Number(row.duel_wins || 0)
      const duelsPlayed = Number(row.duels_played || 0)
      const streak = Number(row.streak || 0)
      const bestStreak = Math.max(streak, Number(row.best_streak || 0))
      const levelProgress = getLevelProgress(xp)
      const effectiveLevel = Math.max(Number(row.level || 1), levelProgress.level)
      const tierInfo = getTierByWins(duelWins)
      const winRate = duelsPlayed > 0 ? Math.round((duelWins / duelsPlayed) * 100) : 0
      const stickers = capEquippedStickers(row.equipped_sticker_urls, cfg.rules.maxEquippedStickers)

      return {
        player_id: String(row.player_id),
        display_name: String(row.display_name || 'Estudante'),
        role: String(row.role || 'student'),
        turma: String(row.turma || ''),
        serie: String(row.serie || ''),
        unidade: String(row.unidade || ''),
        display_turma: formatCleanTurma(row.turma, row.serie),
        level: effectiveLevel,
        xp,
        coins: actor.isStaff || cfg.rules.showCoinsInRanking || String(row.player_id) === actor.playerId ? Number(row.coins || 0) : 0,
        streak,
        best_streak: bestStreak,
        duel_wins: duelWins,
        duels_played: duelsPlayed,
        win_rate: winRate,
        selected_avatar_url: row.selected_avatar_url || '/play/avatars/default-impacto.png',
        selected_background_url: row.selected_background_url || null,
        selected_border_url: row.selected_border_url || null,
        equipped_sticker_urls: stickers,
        equipped_passive_powers: passivesMap.get(String(row.player_id)) || [],
        updated_at: row.updated_at || null,
        level_progress: levelProgress,
        tier: tierInfo.tier,
        isCurrentPlayer: String(row.player_id) === actor.playerId,
      }
    })

    // School-wide summary stats
    const turmaGroups = new Map<
      string,
      {
        turma: string
        serie: string
        playerCount: number
        totalXp: number
        totalWins: number
        bestStreak: number
        sumStreak: number
        mvp: (typeof enrichedAll)[number] | null
      }
    >()

    let totalSchoolXp = 0
    let totalDuelsWon = 0
    let highestStreak = 0

    for (const p of enrichedAll) {
      totalSchoolXp += p.xp
      totalDuelsWon += p.duel_wins
      if (p.streak > highestStreak) highestStreak = p.streak

      if (isValidClassName(p.turma)) {
        const key = normalizeKey(p.turma)
        const existing = turmaGroups.get(key)
        if (!existing) {
          turmaGroups.set(key, {
            turma: p.turma.trim(),
            serie: p.serie.trim(),
            playerCount: 1,
            totalXp: p.xp,
            totalWins: p.duel_wins,
            bestStreak: p.streak,
            sumStreak: p.streak,
            mvp: p,
          })
        } else {
          existing.playerCount += 1
          existing.totalXp += p.xp
          existing.totalWins += p.duel_wins
          existing.sumStreak += p.streak
          if (p.streak > existing.bestStreak) existing.bestStreak = p.streak
          if (!existing.serie && p.serie) existing.serie = p.serie.trim()
          if (
            !existing.mvp ||
            p.xp > existing.mvp.xp ||
            (p.xp === existing.mvp.xp && p.duel_wins > existing.mvp.duel_wins)
          ) {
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
        bestStreak: g.bestStreak,
        avgStreak: Number((g.sumStreak / Math.max(1, g.playerCount)).toFixed(1)),
        isMyTurma: Boolean(actorTurmaNorm) && normalizeKey(g.turma) === actorTurmaNorm,
        mvp: g.mvp
          ? {
              player_id: g.mvp.player_id,
              display_name: g.mvp.display_name,
              xp: g.mvp.xp,
              level: g.mvp.level,
              duel_wins: g.mvp.duel_wins,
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
    const scopedRows = enrichedAll.filter(p => {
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
      if (sortBy === 'wins') {
        return (
          b.duel_wins - a.duel_wins ||
          b.xp - a.xp ||
          a.duels_played - b.duels_played ||
          b.streak - a.streak ||
          a.display_name.localeCompare(b.display_name, 'pt-BR')
        )
      }
      if (sortBy === 'streak') {
        return (
          b.streak - a.streak ||
          b.best_streak - a.best_streak ||
          b.xp - a.xp ||
          b.duel_wins - a.duel_wins ||
          a.display_name.localeCompare(b.display_name, 'pt-BR')
        )
      }
      if (sortBy === 'level') {
        return (
          b.level - a.level ||
          b.xp - a.xp ||
          b.duel_wins - a.duel_wins ||
          a.display_name.localeCompare(b.display_name, 'pt-BR')
        )
      }
      return (
        b.xp - a.xp ||
        b.duel_wins - a.duel_wins ||
        b.streak - a.streak ||
        b.level - a.level ||
        a.display_name.localeCompare(b.display_name, 'pt-BR')
      )
    })

    const rankedAll = sortedRows.map((row, idx) => ({
      position: idx + 1,
      ...row,
    }))

    const topRanked = rankedAll.slice(0, 100)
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

    const cleanMyTurma = isValidClassName(actor.turma) ? String(actor.turma).trim() : ''
    const cleanMySerie = String(actor.serie || '').trim()

    return NextResponse.json({
      ranking,
      myEntry,
      rivalAbove,
      totalInScope: rankedAll.length,
      classRankings,
      summaryStats: {
        totalPlayers: enrichedAll.length,
        totalSchoolXp,
        totalDuelsWon,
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
