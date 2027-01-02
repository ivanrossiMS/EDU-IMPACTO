import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { applyRewardMultiplier, calcScaledDuelRewards, getEffectiveRewardMultipliers } from './playConfig'
import { getImpactoPlayConfig } from './playConfigServer'
import { applyMidasCoinBonus, isPassiveAllowedInMode } from './passivePowers'
import { loadPlayerPassivesBatch } from './passivePowersServer'
import { recordQuizMatchStats } from './quizStatsServer'
import { awardPlayProgress } from './serverAuth'
import type { PlayAnswerData } from './types'

export async function finalizeLiveRoomRewards(roomId: string) {
  const sb = getAdminClient()
  const { data: room } = await sb.from('play_live_rooms').select('*').eq('id', roomId).maybeSingle()
  if (!room) return

  const { data: players } = await sb
    .from('play_live_players')
    .select('*')
    .eq('room_id', roomId)
    .order('detailed_score', { ascending: false })

  if (!players || players.length === 0) return

  const cfg = await getImpactoPlayConfig()
  const liveMult = getEffectiveRewardMultipliers(cfg, 'live')
  const rewards = calcScaledDuelRewards(room.difficulty, room.total_questions, cfg, 'live')
  const topScore = players[0]?.detailed_score || 0
  const topPlayers = players.filter((p: any) => (p.detailed_score || 0) === topScore)
  const isDraw = players.length > 1 && topPlayers.length > 1 && topScore > 0

  const allowPassives = isPassiveAllowedInMode(room.mode)
  const playerIds = players.map((p: any) => String(p.player_id))
  const [passivesMap, roleRowsRes] = await Promise.all([
    allowPassives
      ? loadPlayerPassivesBatch(sb, playerIds, {
          passivePowersEnabled: cfg.rules.passivePowersEnabled,
          maxActive: cfg.rules.maxActivePassivePowers,
        })
      : Promise.resolve(new Map()),
    sb.from('play_profiles').select('player_id, role').in('player_id', playerIds),
  ])
  const roleByPlayerId = new Map<string, string>(
    (roleRowsRes?.data || []).map((r: any) => [String(r.player_id), String(r.role || 'student')])
  )

  await Promise.all(
    players.map(async (p, i) => {
      const playerRole = roleByPlayerId.get(String(p.player_id)) || 'student'
      const isStaffNoXp = playerRole !== 'student'
      const ansArr: PlayAnswerData[] = Array.isArray(p.answer_data) ? p.answer_data : []
      const correctCount = ansArr.filter(a => a.isCorrect).length
      const hasForfeit = Boolean(p.has_forfeit)
      const isWinner = !hasForfeit && !isDraw && i === 0 && players.length > 1

      let baseXp = isWinner ? rewards.winXP : isDraw ? rewards.drawXP : rewards.loseXP
      let baseCoins = isWinner ? rewards.winCoins : isDraw ? rewards.drawCoins : rewards.loseCoins

      if (
        !hasForfeit &&
        !isWinner &&
        !isDraw &&
        room.mode === 'classroom' &&
        cfg.classroomPodiumBonusesEnabled &&
        players.length >= 3
      ) {
        if (i === 1) {
          baseXp = Math.max(rewards.loseXP, Math.round((rewards.winXP * cfg.classroomPodium2ndPct) / 100))
          baseCoins = Math.max(rewards.loseCoins, Math.round((rewards.winCoins * cfg.classroomPodium2ndPct) / 100))
        } else if (i === 2) {
          baseXp = Math.max(rewards.loseXP, Math.round((rewards.winXP * cfg.classroomPodium3rdPct) / 100))
          baseCoins = Math.max(rewards.loseCoins, Math.round((rewards.winCoins * cfg.classroomPodium3rdPct) / 100))
        }
      }

      const xp = isStaffNoXp
        ? 0
        : hasForfeit
          ? applyRewardMultiplier(cfg.forfeitXp, liveMult.xpMultiplier)
          : baseXp + correctCount * rewards.xpPerCorrect
      const rawCoins = hasForfeit ? 0 : baseCoins + correctCount * rewards.coinsPerCorrect
      const playerPassives = allowPassives ? passivesMap.get(String(p.player_id)) || [] : []
      const coins =
        rawCoins > 0
          ? applyMidasCoinBonus(rawCoins, playerPassives, cfg.rules.passivePowerEffects).finalCoins
          : 0

      await awardPlayProgress(p.player_id, {
        xpToAdd: xp,
        coinsToAdd: coins,
        correctCount,
        isWin: isStaffNoXp ? false : isWinner,
        isPerfectMatch: isStaffNoXp
          ? false
          : !hasForfeit && Number(room.total_questions || 0) >= 5 && correctCount >= Number(room.total_questions || 0),
        duelCompleted: !isStaffNoXp,
        duelMode: 'realtime',
        applyStreakBonus: !isStaffNoXp,
      })

      if (isStaffNoXp) return null

      return recordQuizMatchStats(sb, {
        playerId: String(p.player_id),
        matchId: String(room.id),
        mode: 'realtime',
        isWin: isWinner,
        isDraw: !hasForfeit && isDraw && Number(p.detailed_score || 0) === topScore,
        isLoss: !isWinner && !(isDraw && Number(p.detailed_score || 0) === topScore),
        xpAwarded: xp,
        coinsAwarded: coins,
        correctCount,
        questionsCount: Number(room.total_questions || ansArr.length || 8),
        detailedScore: Number(p.detailed_score || 0),
        powersUsedCount: ansArr.filter(a => Boolean(a?.powerUsed)).length,
        playTimeSeconds: Math.round(ansArr.reduce((s, a) => s + Math.max(0, Number(a?.timeUsed || 0)), 0)),
      })
    })
  )

  if (players.length >= 2) {
    const p0 = players[0]
    const p1 = players[1]
    await sb.from('play_duels').insert({
      mode: 'challenge',
      challenger_id: p0.player_id,
      challenger_name: p0.player_name,
      challenged_id: p1.player_id,
      challenged_name: p1.player_name,
      theme: room.theme,
      difficulty: room.difficulty,
      question_count: room.total_questions,
      status: 'completed',
      challenger_score: p0.score || 0,
      challenged_score: p1.score || 0,
      challenger_detailed_score: p0.detailed_score || 0,
      challenged_detailed_score: p1.detailed_score || 0,
      challenger_turn_completed: true,
      challenged_turn_completed: true,
      winner_id: isDraw ? 'draw' : p0.player_id,
      completed_at: new Date().toISOString(),
    })
  }
}
