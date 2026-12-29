import { calcScaledDuelRewards, calcScaledSoloRewards } from './playConfig'
import { getImpactoPlayConfig } from './playConfigServer'
import { isSyntheticLiveRoomDuelRow } from './unifiedHistory'
import type { PlayAnswerData } from './types'

export interface PlayerQuizStatsSnapshot {
  matchesPlayed: number
  competitiveMatches: number
  wins: number
  losses: number
  draws: number
  xpEarned: number
  coinsEarned: number
  correctTotal: number
  questionsTotal: number
  bestScore: number
  powersUsedTotal: number
  playTimeSeconds: number
  accuracyPct: number
  winRatePct: number
  extraStats: Record<string, any>
}

export function createEmptyQuizStats(): PlayerQuizStatsSnapshot {
  return {
    matchesPlayed: 0,
    competitiveMatches: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    xpEarned: 0,
    coinsEarned: 0,
    correctTotal: 0,
    questionsTotal: 0,
    bestScore: 0,
    powersUsedTotal: 0,
    playTimeSeconds: 0,
    accuracyPct: 0,
    winRatePct: 0,
    extraStats: {},
  }
}

function hydrateQuizStatsFromRow(row: any): PlayerQuizStatsSnapshot {
  const extra =
    row?.extra_stats && typeof row.extra_stats === 'object'
      ? (row.extra_stats as Record<string, any>)
      : {}
  const matchesPlayed = Math.max(0, Number(row?.matches_played || 0))
  const wins = Math.max(0, Number(row?.wins || 0))
  const losses = Math.max(0, Number(row?.losses || 0))
  const draws = Math.max(0, Number(row?.draws || 0))
  const competitiveMatches = Math.max(
    wins + losses + draws,
    Number(extra.competitiveMatches || 0)
  )
  const correctTotal = Math.max(0, Number(extra.correctTotal || 0))
  const questionsTotal = Math.max(correctTotal, Number(extra.questionsTotal || 0))

  return {
    matchesPlayed,
    competitiveMatches,
    wins,
    losses,
    draws,
    xpEarned: Math.max(0, Number(row?.xp_earned || 0)),
    coinsEarned: Math.max(0, Number(row?.coins_earned || 0)),
    correctTotal,
    questionsTotal,
    bestScore: Math.max(0, Number(row?.best_score || 0)),
    powersUsedTotal: Math.max(0, Number(row?.powers_used_total || 0)),
    playTimeSeconds: Math.max(0, Number(row?.play_time_seconds || 0)),
    accuracyPct:
      questionsTotal > 0 ? Math.min(100, Math.round((correctTotal / questionsTotal) * 100)) : 0,
    winRatePct:
      competitiveMatches > 0 ? Math.min(100, Math.round((wins / competitiveMatches) * 100)) : 0,
    extraStats: extra,
  }
}

async function readStoredQuizStatsRow(sb: any, playerId: string): Promise<any | null> {
  try {
    const { data, error } = await sb
      .from('play_player_game_stats')
      .select('*')
      .eq('player_id', playerId)
      .eq('game_id', 'quiz')
      .maybeSingle()
    if (!error && data) return data
  } catch {
    // fallback below
  }

  try {
    const { data: cfgRow } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', `quiz_player_stats_${playerId}`)
      .maybeSingle()
    if (cfgRow?.valor) {
      const parsed = typeof cfgRow.valor === 'string' ? JSON.parse(cfgRow.valor) : cfgRow.valor
      if (parsed?.stats) return parsed.stats
    }
  } catch {
    // ignore fallback errors
  }

  return null
}

async function persistQuizStatsBatch(sb: any, payloads: any[]): Promise<void> {
  if (payloads.length === 0) return

  let tableFailed = false
  try {
    const { error } = await sb
      .from('play_player_game_stats')
      .upsert(payloads, { onConflict: 'player_id,game_id' })
    if (error) tableFailed = true
  } catch {
    tableFailed = true
  }

  if (tableFailed) {
    await Promise.all(
      payloads.map(row =>
        sb
          .from('configuracoes')
          .upsert(
            {
              chave: `quiz_player_stats_${row.player_id}`,
              valor: JSON.stringify({ stats: row }),
            },
            { onConflict: 'chave' }
          )
          .then(() => undefined, () => undefined)
      )
    )
  }
}

function formatSupabaseInVal(v: string): string {
  return /[ ,()\/"]/.test(v) ? `"${v.replace(/"/g, '\\"')}"` : v
}

function buildPayloadFromStats(
  playerId: string,
  s: PlayerQuizStatsSnapshot
): Record<string, any> {
  return {
    player_id: playerId,
    game_id: 'quiz',
    matches_played: s.matchesPlayed,
    wins: s.wins,
    losses: s.losses,
    draws: s.draws,
    xp_earned: s.xpEarned,
    coins_earned: s.coinsEarned,
    eliminations_total: 0,
    best_eliminations_match: 0,
    best_score: s.bestScore,
    best_mass: 0,
    best_width_scale: 1,
    powers_used_total: s.powersUsedTotal,
    mega_cores_eaten: 0,
    gems_eaten: 0,
    play_time_seconds: s.playTimeSeconds,
    extra_stats: {
      ...s.extraStats,
      competitiveMatches: s.competitiveMatches,
      correctTotal: s.correctTotal,
      questionsTotal: s.questionsTotal,
    },
    updated_at: new Date().toISOString(),
  }
}

/**
 * Reconstructs historical Quiz stats for players who do not yet have an
 * up-to-date `play_player_game_stats` (game_id='quiz') record.
 */
async function reconstructHistoricalQuizStats(
  sb: any,
  playerIds: string[],
  profileById: Map<string, { duels_played?: number; duel_wins?: number }>,
  options?: { excludeMatchId?: string; persist?: boolean }
): Promise<Map<string, PlayerQuizStatsSnapshot>> {
  const result = new Map<string, PlayerQuizStatsSnapshot>()
  if (playerIds.length === 0) return result

  const cfg = await getImpactoPlayConfig()
  const targetSet = new Set(playerIds)
  const acc = new Map<
    string,
    {
      matchesPlayed: number
      competitiveMatches: number
      wins: number
      losses: number
      draws: number
      xpEarned: number
      coinsEarned: number
      correctTotal: number
      questionsTotal: number
      bestScore: number
      powersUsedTotal: number
      playTimeSeconds: number
      soloMatches: number
      challengeMatches: number
      liveMatches: number
      recordedIds: string[]
    }
  >()

  const getAcc = (pid: string) => {
    let cur = acc.get(pid)
    if (!cur) {
      cur = {
        matchesPlayed: 0,
        competitiveMatches: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        xpEarned: 0,
        coinsEarned: 0,
        correctTotal: 0,
        questionsTotal: 0,
        bestScore: 0,
        powersUsedTotal: 0,
        playTimeSeconds: 0,
        soloMatches: 0,
        challengeMatches: 0,
        liveMatches: 0,
        recordedIds: [],
      }
      acc.set(pid, cur)
    }
    return cur
  }

  const formattedIds = playerIds.map(formatSupabaseInVal).join(',')

  const [{ data: duelsData }, { data: liveEntriesData }] = await Promise.all([
    sb
      .from('play_duels')
      .select(
        'id, mode, status, difficulty, question_count, challenger_id, challenged_id, winner_id, challenger_score, challenged_score, challenger_detailed_score, challenged_detailed_score, challenger_answer_data, challenged_answer_data'
      )
      .eq('status', 'completed')
      .or(`challenger_id.in.(${formattedIds}),challenged_id.in.(${formattedIds})`)
      .limit(2000),
    sb
      .from('play_live_players')
      .select('room_id, player_id, score, detailed_score, has_forfeit, answer_data')
      .in('player_id', playerIds)
      .limit(2000),
  ])

  const duelsList = (duelsData || []).filter(
    (d: any) => !options?.excludeMatchId || String(d.id) !== String(options.excludeMatchId)
  )

  const suspectSyntheticIds = duelsList
    .filter((d: any) => {
      if (d?.mode !== 'challenge' || d?.status !== 'completed') return false
      const cArr = Array.isArray(d.challenger_answer_data) ? d.challenger_answer_data : []
      const dArr = Array.isArray(d.challenged_answer_data) ? d.challenged_answer_data : []
      return cArr.length === 0 && dArr.length === 0
    })
    .map((d: any) => String(d.id))

  const liveRoomIds = Array.from(
    new Set(
      (liveEntriesData || [])
        .map((r: any) => String(r.room_id || ''))
        .filter((rid: string) => rid && (!options?.excludeMatchId || rid !== String(options.excludeMatchId)))
    )
  )

  const [duelQuestionsRes, liveRoomsRes, liveStandingsRes] = await Promise.all([
    suspectSyntheticIds.length > 0
      ? sb.from('play_duel_questions').select('duel_id').in('duel_id', suspectSyntheticIds)
      : Promise.resolve({ data: [] as any[] }),
    liveRoomIds.length > 0
      ? sb
          .from('play_live_rooms')
          .select('id, mode, difficulty, total_questions, status')
          .in('id', liveRoomIds)
          .eq('status', 'finished')
      : Promise.resolve({ data: [] as any[] }),
    liveRoomIds.length > 0
      ? sb
          .from('play_live_players')
          .select('room_id, player_id, detailed_score, has_forfeit')
          .in('room_id', liveRoomIds)
      : Promise.resolve({ data: [] as any[] }),
  ])

  const challengeWithQuestions = new Set<string>(
    (duelQuestionsRes?.data || []).map((r: any) => String(r.duel_id))
  )

  const analyzeAnswers = (raw: unknown, fallbackCorrect: number, fallbackTotal: number) => {
    const arr: PlayAnswerData[] = Array.isArray(raw) ? raw : []
    const qAns = arr.filter(a => Boolean(a?.questionId))
    const correct = qAns.length > 0 ? qAns.filter(a => Boolean(a.isCorrect)).length : Math.max(0, fallbackCorrect)
    const total = Math.max(correct, qAns.length > 0 ? qAns.length : fallbackTotal)
    const powers = arr.filter(a => Boolean(a?.powerUsed)).length
    const timeSec = Math.round(
      qAns.reduce((s, a) => s + Math.max(0, Number(a?.timeUsed || 0)), 0)
    )
    return { correct, total, powers, timeSec }
  }

  for (const d of duelsList) {
    const qCount = challengeWithQuestions.has(String(d.id)) ? 1 : 0
    if (isSyntheticLiveRoomDuelRow(d, qCount)) continue

    const isSolo = d.mode === 'solo'
    const totalQuestions = Math.max(1, Number(d.question_count || 5))

    if (isSolo) {
      const pid = String(d.challenger_id || '')
      if (!targetSet.has(pid)) continue
      const entry = getAcc(pid)
      const ans = analyzeAnswers(d.challenger_answer_data, Number(d.challenger_score || 0), totalQuestions)
      const detScore = Math.max(0, Number(d.challenger_detailed_score || 0))
      const scaled = calcScaledSoloRewards(
        {
          correctCount: ans.correct,
          totalQuestions,
          withinDailyCap: true,
        },
        cfg
      )

      entry.matchesPlayed += 1
      entry.soloMatches += 1
      entry.correctTotal += ans.correct
      entry.questionsTotal += ans.total
      entry.bestScore = Math.max(entry.bestScore, detScore)
      entry.powersUsedTotal += ans.powers
      entry.playTimeSeconds += ans.timeSec
      entry.xpEarned += scaled.xpEarned
      entry.coinsEarned += scaled.coinsEarned
      if (entry.recordedIds.length < 40) entry.recordedIds.push(String(d.id))
      continue
    }

    if (d.mode === 'challenge') {
      const rewards = calcScaledDuelRewards(d.difficulty || 'medium', totalQuestions, cfg, 'duels')
      const cDet = Number(d.challenger_detailed_score ?? d.challenger_score ?? 0)
      const dDet = Number(d.challenged_detailed_score ?? d.challenged_score ?? 0)
      const resolvedWinner =
        d.winner_id || (cDet > dDet ? d.challenger_id : dDet > cDet ? d.challenged_id : 'draw')

      for (const side of ['challenger', 'challenged'] as const) {
        const pid = String(side === 'challenger' ? d.challenger_id || '' : d.challenged_id || '')
        if (!pid || !targetSet.has(pid)) continue
        const entry = getAcc(pid)
        const ans = analyzeAnswers(
          side === 'challenger' ? d.challenger_answer_data : d.challenged_answer_data,
          Number(side === 'challenger' ? d.challenger_score || 0 : d.challenged_score || 0),
          totalQuestions
        )
        const detScore = Math.max(0, side === 'challenger' ? cDet : dDet)
        const isWin = resolvedWinner === pid
        const isDraw = resolvedWinner === 'draw'

        entry.matchesPlayed += 1
        entry.competitiveMatches += 1
        entry.challengeMatches += 1
        if (isWin) entry.wins += 1
        else if (isDraw) entry.draws += 1
        else entry.losses += 1
        entry.correctTotal += ans.correct
        entry.questionsTotal += ans.total
        entry.bestScore = Math.max(entry.bestScore, detScore)
        entry.powersUsedTotal += ans.powers
        entry.playTimeSeconds += ans.timeSec
        entry.xpEarned +=
          (isWin ? rewards.winXP : isDraw ? rewards.drawXP : rewards.loseXP) +
          ans.correct * rewards.xpPerCorrect
        entry.coinsEarned +=
          (isWin ? rewards.winCoins : isDraw ? rewards.drawCoins : rewards.loseCoins) +
          ans.correct * rewards.coinsPerCorrect
        if (entry.recordedIds.length < 40) entry.recordedIds.push(String(d.id))
      }
    }
  }

  const finishedRoomMap = new Map<string, any>()
  for (const rm of liveRoomsRes?.data || []) {
    if (rm?.id) finishedRoomMap.set(String(rm.id), rm)
  }

  const standingsByRoom = new Map<string, any[]>()
  for (const lp of liveStandingsRes?.data || []) {
    const rid = String(lp?.room_id || '')
    if (!rid) continue
    const arr = standingsByRoom.get(rid) || []
    arr.push(lp)
    standingsByRoom.set(rid, arr)
  }

  const seenPlayerRoom = new Set<string>()
  for (const le of liveEntriesData || []) {
    const pid = String(le?.player_id || '')
    const rid = String(le?.room_id || '')
    if (!pid || !rid || !targetSet.has(pid)) continue
    if (options?.excludeMatchId && rid === String(options.excludeMatchId)) continue
    const room = finishedRoomMap.get(rid)
    if (!room) continue
    const pairKey = `${pid}:${rid}`
    if (seenPlayerRoom.has(pairKey)) continue
    seenPlayerRoom.add(pairKey)

    const participants = [...(standingsByRoom.get(rid) || [])].sort(
      (a, b) => Number(b.detailed_score || 0) - Number(a.detailed_score || 0)
    )
    const topScore = Number(participants[0]?.detailed_score || 0)
    const topPlayers = participants.filter(p => Number(p.detailed_score || 0) === topScore)
    const isDrawRoom = participants.length > 1 && topPlayers.length > 1 && topScore > 0
    const myRankIdx = participants.findIndex(p => String(p.player_id) === pid)
    const hasForfeit = Boolean(le.has_forfeit)
    const isWinner = !hasForfeit && !isDrawRoom && myRankIdx === 0 && participants.length > 1
    const isDraw = !hasForfeit && isDrawRoom && Number(le.detailed_score || 0) === topScore

    const totalQuestions = Math.max(1, Number(room.total_questions || 8))
    const rewards = calcScaledDuelRewards(room.difficulty || 'medium', totalQuestions, cfg, 'live')
    const ans = analyzeAnswers(le.answer_data, Number(le.score || 0), totalQuestions)
    const detScore = Math.max(0, Number(le.detailed_score || 0))

    const entry = getAcc(pid)
    entry.matchesPlayed += 1
    entry.competitiveMatches += 1
    entry.liveMatches += 1
    if (isWinner) entry.wins += 1
    else if (isDraw) entry.draws += 1
    else entry.losses += 1
    entry.correctTotal += ans.correct
    entry.questionsTotal += ans.total
    entry.bestScore = Math.max(entry.bestScore, detScore)
    entry.powersUsedTotal += ans.powers
    entry.playTimeSeconds += ans.timeSec
    entry.xpEarned += hasForfeit
      ? cfg.forfeitXp
      : (isWinner ? rewards.winXP : isDraw ? rewards.drawXP : rewards.loseXP) +
        ans.correct * rewards.xpPerCorrect
    entry.coinsEarned += hasForfeit
      ? 0
      : (isWinner ? rewards.winCoins : isDraw ? rewards.drawCoins : rewards.loseCoins) +
        ans.correct * rewards.coinsPerCorrect
    if (entry.recordedIds.length < 40) entry.recordedIds.push(rid)
  }

  const payloadsToPersist: any[] = []
  for (const pid of playerIds) {
    const entry = getAcc(pid)
    const profMeta = profileById.get(pid)
    const matchesPlayed = Math.max(entry.matchesPlayed, Number(profMeta?.duels_played || 0))
    const wins = Math.max(entry.wins, Number(profMeta?.duel_wins || 0))
    const competitiveMatches = Math.max(entry.competitiveMatches, wins + entry.losses + entry.draws)
    const snapshot: PlayerQuizStatsSnapshot = {
      matchesPlayed,
      competitiveMatches,
      wins,
      losses: entry.losses,
      draws: entry.draws,
      xpEarned: entry.xpEarned,
      coinsEarned: entry.coinsEarned,
      correctTotal: entry.correctTotal,
      questionsTotal: entry.questionsTotal,
      bestScore: entry.bestScore,
      powersUsedTotal: entry.powersUsedTotal,
      playTimeSeconds: entry.playTimeSeconds,
      accuracyPct:
        entry.questionsTotal > 0
          ? Math.min(100, Math.round((entry.correctTotal / entry.questionsTotal) * 100))
          : 0,
      winRatePct:
        competitiveMatches > 0 ? Math.min(100, Math.round((wins / competitiveMatches) * 100)) : 0,
      extraStats: {
        competitiveMatches,
        correctTotal: entry.correctTotal,
        questionsTotal: entry.questionsTotal,
        soloMatches: entry.soloMatches,
        challengeMatches: entry.challengeMatches,
        liveMatches: entry.liveMatches,
        recordedMatchIds: entry.recordedIds,
      },
    }
    result.set(pid, snapshot)
    if (options?.persist && (matchesPlayed > 0 || wins > 0 || entry.xpEarned > 0)) {
      payloadsToPersist.push(buildPayloadFromStats(pid, snapshot))
    }
  }

  if (options?.persist && payloadsToPersist.length > 0) {
    await persistQuizStatsBatch(sb, payloadsToPersist)
  }

  return result
}

export async function getPlayerQuizStats(
  sb: any,
  playerId: string,
  profileMeta?: { duels_played?: number; duel_wins?: number } | null
): Promise<PlayerQuizStatsSnapshot> {
  const existingRow = await readStoredQuizStatsRow(sb, playerId)
  if (existingRow) {
    const hydrated = hydrateQuizStatsFromRow(existingRow)
    const profPlayed = Number(profileMeta?.duels_played || 0)
    const profWins = Number(profileMeta?.duel_wins || 0)
    if (hydrated.matchesPlayed >= profPlayed && hydrated.wins >= profWins) {
      return hydrated
    }
  }

  const profileMap = new Map<string, { duels_played?: number; duel_wins?: number }>()
  if (profileMeta) profileMap.set(playerId, profileMeta)
  const reconstructed = await reconstructHistoricalQuizStats(sb, [playerId], profileMap, {
    persist: true,
  })
  return reconstructed.get(playerId) || createEmptyQuizStats()
}

export async function loadAllQuizStatsMap(
  sb: any,
  profiles?: Array<{ player_id: string; duels_played?: number; duel_wins?: number; xp?: number }>
): Promise<Map<string, PlayerQuizStatsSnapshot>> {
  const map = new Map<string, PlayerQuizStatsSnapshot>()

  try {
    const { data, error } = await sb
      .from('play_player_game_stats')
      .select('*')
      .eq('game_id', 'quiz')
      .limit(1000)

    if (!error && Array.isArray(data)) {
      for (const row of data) {
        if (!row?.player_id) continue
        map.set(String(row.player_id), hydrateQuizStatsFromRow(row))
      }
    }
  } catch {
    // table may not exist yet
  }

  try {
    const { data: cfgRows } = await sb
      .from('configuracoes')
      .select('chave, valor')
      .like('chave', 'quiz_player_stats_%')
      .limit(1000)

    for (const r of cfgRows || []) {
      const pid = String(r.chave || '').replace('quiz_player_stats_', '')
      if (!pid || map.has(pid)) continue
      const parsed = typeof r.valor === 'string' ? JSON.parse(r.valor) : r.valor
      if (parsed?.stats) {
        map.set(pid, hydrateQuizStatsFromRow(parsed.stats))
      }
    }
  } catch {
    // ignore fallback errors
  }

  if (Array.isArray(profiles) && profiles.length > 0) {
    const profileById = new Map<string, { duels_played?: number; duel_wins?: number }>()
    const needsBackfillIds: string[] = []

    for (const p of profiles) {
      const pid = String(p.player_id)
      const profPlayed = Number(p.duels_played || 0)
      const profWins = Number(p.duel_wins || 0)
      profileById.set(pid, { duels_played: profPlayed, duel_wins: profWins })

      const existing = map.get(pid)
      const missingOrStale =
        (!existing && (profPlayed > 0 || profWins > 0)) ||
        (existing && (existing.matchesPlayed < profPlayed || existing.wins < profWins))

      if (missingOrStale) {
        needsBackfillIds.push(pid)
      }
    }

    if (needsBackfillIds.length > 0) {
      const reconstructed = await reconstructHistoricalQuizStats(
        sb,
        needsBackfillIds.slice(0, 250),
        profileById,
        { persist: true }
      )
      for (const [pid, snap] of reconstructed.entries()) {
        map.set(pid, snap)
      }
    }
  }

  return map
}

export async function recordQuizMatchStats(
  sb: any,
  params: {
    playerId: string
    matchId?: string
    mode: 'solo' | 'challenge' | 'realtime'
    isWin?: boolean
    isDraw?: boolean
    isLoss?: boolean
    xpAwarded: number
    coinsAwarded: number
    correctCount: number
    questionsCount: number
    detailedScore: number
    powersUsedCount?: number
    playTimeSeconds?: number
  }
): Promise<void> {
  try {
    const { playerId, matchId } = params
    const existingRow = await readStoredQuizStatsRow(sb, playerId)

    let base: PlayerQuizStatsSnapshot
    if (existingRow) {
      base = hydrateQuizStatsFromRow(existingRow)
    } else {
      const profRes = await sb
        .from('play_profiles')
        .select('duels_played, duel_wins')
        .eq('player_id', playerId)
        .maybeSingle()
      const profMap = new Map<string, { duels_played?: number; duel_wins?: number }>()
      if (profRes?.data) {
        // Subtract 1 if caller already incremented duels_played/duel_wins via awardPlayProgress
        profMap.set(playerId, {
          duels_played: Math.max(0, Number(profRes.data.duels_played || 0) - 1),
          duel_wins: Math.max(
            0,
            Number(profRes.data.duel_wins || 0) - (params.isWin ? 1 : 0)
          ),
        })
      }
      const reconstructed = await reconstructHistoricalQuizStats(sb, [playerId], profMap, {
        excludeMatchId: matchId,
        persist: false,
      })
      base = reconstructed.get(playerId) || createEmptyQuizStats()
    }

    const prevRecorded: string[] = Array.isArray(base.extraStats?.recordedMatchIds)
      ? base.extraStats.recordedMatchIds.map(String)
      : []
    if (matchId && prevRecorded.includes(String(matchId))) {
      return
    }

    const isCompetitive = params.mode !== 'solo'
    const nextMatchesPlayed = base.matchesPlayed + 1
    const nextCompetitive = base.competitiveMatches + (isCompetitive ? 1 : 0)
    const nextWins = base.wins + (params.isWin ? 1 : 0)
    const nextDraws = base.draws + (params.isDraw ? 1 : 0)
    const nextLosses = base.losses + (params.isLoss ? 1 : 0)
    const nextXp = base.xpEarned + Math.max(0, Math.round(params.xpAwarded || 0))
    const nextCoins = base.coinsEarned + Math.max(0, Math.round(params.coinsAwarded || 0))
    const nextCorrect = base.correctTotal + Math.max(0, Math.round(params.correctCount || 0))
    const nextQuestions =
      base.questionsTotal +
      Math.max(Math.round(params.correctCount || 0), Math.round(params.questionsCount || 0))
    const nextBestScore = Math.max(base.bestScore, Math.max(0, Math.round(params.detailedScore || 0)))
    const nextPowers = base.powersUsedTotal + Math.max(0, Math.round(params.powersUsedCount || 0))
    const nextTime = base.playTimeSeconds + Math.max(0, Math.round(params.playTimeSeconds || 0))
    const nextRecordedIds = matchId
      ? [String(matchId), ...prevRecorded].slice(0, 40)
      : prevRecorded

    const updated: PlayerQuizStatsSnapshot = {
      matchesPlayed: nextMatchesPlayed,
      competitiveMatches: nextCompetitive,
      wins: nextWins,
      losses: nextLosses,
      draws: nextDraws,
      xpEarned: nextXp,
      coinsEarned: nextCoins,
      correctTotal: nextCorrect,
      questionsTotal: nextQuestions,
      bestScore: nextBestScore,
      powersUsedTotal: nextPowers,
      playTimeSeconds: nextTime,
      accuracyPct:
        nextQuestions > 0 ? Math.min(100, Math.round((nextCorrect / nextQuestions) * 100)) : 0,
      winRatePct:
        nextCompetitive > 0 ? Math.min(100, Math.round((nextWins / nextCompetitive) * 100)) : 0,
      extraStats: {
        ...(base.extraStats || {}),
        competitiveMatches: nextCompetitive,
        correctTotal: nextCorrect,
        questionsTotal: nextQuestions,
        soloMatches: Number(base.extraStats?.soloMatches || 0) + (params.mode === 'solo' ? 1 : 0),
        challengeMatches:
          Number(base.extraStats?.challengeMatches || 0) + (params.mode === 'challenge' ? 1 : 0),
        liveMatches: Number(base.extraStats?.liveMatches || 0) + (params.mode === 'realtime' ? 1 : 0),
        recordedMatchIds: nextRecordedIds,
      },
    }

    await persistQuizStatsBatch(sb, [buildPayloadFromStats(playerId, updated)])
  } catch (err) {
    console.warn('[impacto-play] Falha ao gravar quizStatsServer (não-fatal):', err)
  }
}
