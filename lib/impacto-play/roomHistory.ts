import { sanitizeRoomForClient } from './roomBalancing'
import { unpackOptionsAndQuestionImages } from './questionMedia'
import type { MatchPowerConfig } from './powerConfig'
import type {
  PlayAnswerData,
  PlayAvatarCompose,
  PlayDifficulty,
  PlayPowerType,
  PlayRoomMode,
  PlayTheme,
} from './types'

export interface RoomParticipantProfileMeta {
  turma?: string
  serie?: string
  level?: number
  duelWins?: number
  avatarCompose?: PlayAvatarCompose | null
}

export interface RoomWinnerSummary {
  playerId: string
  playerName: string
  detailedScore: number
  correctCount: number
  avatarCompose: PlayAvatarCompose | null
  team?: string
}

export interface RoomTeamSummary {
  teamAScore: number
  teamBScore: number
  teamACorrect: number
  teamBCorrect: number
  winningTeam: 'A' | 'B' | 'draw' | null
}

export interface RoomParticipantReport {
  rank: number
  playerId: string
  playerName: string
  className: string
  serie: string
  level: number
  duelWins: number
  team: string
  avatarCompose: PlayAvatarCompose | null
  score: number
  detailedScore: number
  answeredCount: number
  accuracyPct: number
  avgTimeUsed: number
  maxStreak: number
  powersUsed: PlayPowerType[]
  shieldsActivated: number
  hasForfeit: boolean
  isWinner: boolean
  isCurrentPlayer: boolean
  joinedAt: string
}

export interface RoomQuestionOptionReport {
  id: string
  text: string
  imageUrl?: string
  isCorrect: boolean
  selectedCount: number
  selectedPct: number
}

export interface RoomQuestionParticipantAnswer {
  playerId: string
  playerName: string
  className: string
  avatarCompose: PlayAvatarCompose | null
  selectedOptionId: string | null
  selectedOptionText: string | null
  isCorrect: boolean
  isTimeout: boolean
  notAnswered: boolean
  timeUsed: number
  pointsEarned: number
  speedBonus: number
  streakBonus: number
  comboMultiplier: number
  energyBurnBonus?: number
  maxBetActive?: boolean
  doubleChoiceActive?: boolean
  bombaRelogioBonusPoints?: number
  powerUsed?: PlayPowerType
  shieldActivated?: boolean
}

export interface RoomQuestionReport {
  id: string
  order: number
  isReserveSwap: boolean
  questionText: string
  questionImages: string[]
  options: RoomQuestionOptionReport[]
  correctOptionId: string | null
  correctOptionText: string
  hint: string
  explanation: string
  answeredCount: number
  correctCount: number
  timeoutCount: number
  accuracyPct: number
  avgTimeUsed: number
  myAnswer: RoomQuestionParticipantAnswer | null
  participantAnswers: RoomQuestionParticipantAnswer[]
}

export interface RoomHistoryListItem {
  id: string
  code: string | null
  mode: PlayRoomMode
  title: string
  theme: PlayTheme
  difficulty: PlayDifficulty
  turmaNome: string
  serieNome: string
  hostPlayerId: string
  hostName: string
  hostRole: 'student' | 'teacher' | 'admin'
  totalQuestions: number
  timePerQuestion: number
  createdAt: string
  powersEnabled: boolean
  allowedPowers: PlayPowerType[]
  autoBalance: boolean
  autoBalanceGrade: string | null
  participantCount: number
  winners: RoomWinnerSummary[]
  isDraw: boolean
  teamSummary: RoomTeamSummary | null
  topParticipants: Array<{
    rank: number
    playerId: string
    playerName: string
    detailedScore: number
    correctCount: number
    accuracyPct: number
    avatarCompose: PlayAvatarCompose | null
    isWinner: boolean
    hasForfeit: boolean
  }>
  myResult: {
    rank: number
    playerId: string
    detailedScore: number
    correctCount: number
    answeredCount: number
    accuracyPct: number
    avgTimeUsed: number
    maxStreak: number
    isWinner: boolean
    hasForfeit: boolean
    team: string
  } | null
  isHost: boolean
  avgRoomAccuracy: number
}

export interface RoomHistoryDetail {
  room: {
    id: string
    code: string | null
    mode: PlayRoomMode
    title: string
    theme: PlayTheme
    difficulty: PlayDifficulty
    turmaNome: string
    serieNome: string
    hostPlayerId: string
    hostName: string
    hostRole: 'student' | 'teacher' | 'admin'
    totalQuestions: number
    timePerQuestion: number
    createdAt: string
    questionStartedAt: string | null
    powersEnabled: boolean
    allowedPowers: PlayPowerType[]
    autoBalance: boolean
    autoBalanceGrade: string | null
  }
  isHost: boolean
  canViewAllParticipantAnswers: boolean
  winners: RoomWinnerSummary[]
  isDraw: boolean
  teamSummary: RoomTeamSummary | null
  participants: RoomParticipantReport[]
  myResult: RoomParticipantReport | null
  questions: RoomQuestionReport[]
  stats: {
    participantCount: number
    finishedCount: number
    forfeitCount: number
    avgScore: number
    avgAccuracy: number
    highestScore: number
    totalAnswersSubmitted: number
  }
}

export function isCleanClassText(val?: string | null): boolean {
  const s = String(val || '').trim()
  if (!s || /^\d+$/.test(s)) return false
  const low = s.toLowerCase()
  return low !== 'turma não informada' && low !== 'estudante'
}

export function formatCleanParticipantClass(
  className?: string | null,
  turma?: string | null,
  serie?: string | null
): string {
  if (isCleanClassText(className)) return String(className).trim()
  if (isCleanClassText(turma)) return String(turma).trim()
  if (isCleanClassText(serie)) return String(serie).trim()
  return ''
}

export function getValidRoomAnswers(raw: unknown): Array<PlayAnswerData & { forfeit?: boolean; timeout?: boolean }> {
  if (!Array.isArray(raw)) return []
  return raw.filter((item): item is PlayAnswerData & { forfeit?: boolean; timeout?: boolean } =>
    Boolean(item && typeof item === 'object')
  )
}

export function computePlayerBestStreak(answerData: unknown): number {
  const list = getValidRoomAnswers(answerData)
  let current = 0
  let best = 0
  for (const a of list) {
    if (!a.questionId && a.forfeit) continue
    if (a.isCorrect || a.shieldActivated) {
      current += 1
      if (current > best) best = current
    } else {
      current = 0
    }
  }
  return best
}

export function computePlayerMatchStats(player: any, totalQuestions: number) {
  const allAnswers = getValidRoomAnswers(player?.answer_data)
  const questionAnswers = allAnswers.filter(a => Boolean(a.questionId))
  const answeredCount = questionAnswers.length
  const computedCorrect = questionAnswers.filter(a => Boolean(a.isCorrect)).length
  const correctCount = Math.max(0, Number(player?.score ?? computedCorrect))
  const denominator = Math.max(1, answeredCount > 0 ? answeredCount : Number(totalQuestions || 1))
  const accuracyPct =
    answeredCount > 0 ? Math.min(100, Math.round((correctCount / denominator) * 100)) : 0

  const timed = questionAnswers.filter(
    a => a.selectedOptionId !== 'timeout_skip' && Number.isFinite(Number(a.timeUsed)) && Number(a.timeUsed) > 0
  )
  const avgTimeUsed =
    timed.length > 0
      ? Number((timed.reduce((sum, a) => sum + Number(a.timeUsed || 0), 0) / timed.length).toFixed(1))
      : 0

  const maxStreak = Math.max(Number(player?.streak || 0), computePlayerBestStreak(allAnswers))
  const powersUsed = Array.from(
    new Set(
      allAnswers
        .map(a => a.powerUsed)
        .filter((p): p is PlayPowerType => Boolean(p))
    )
  )
  const shieldsActivated = allAnswers.filter(a => Boolean(a.shieldActivated)).length

  return {
    questionAnswers,
    answeredCount,
    correctCount,
    accuracyPct,
    avgTimeUsed,
    maxStreak,
    powersUsed,
    shieldsActivated,
  }
}

export function resolveRoomWinners(players: any[], mode: PlayRoomMode | string) {
  const enriched = (players || []).map(p => {
    const stats = computePlayerMatchStats(p, 1)
    return {
      raw: p,
      playerId: String(p.player_id || ''),
      playerName: String(p.player_name || 'Aluno'),
      detailedScore: Number(p.detailed_score || 0),
      score: Math.max(0, Number(p.score ?? stats.correctCount)),
      avgTimeUsed: stats.avgTimeUsed,
      hasForfeit: Boolean(p.has_forfeit),
      avatarCompose: (p.avatar_compose || null) as PlayAvatarCompose | null,
      team: String(p.team || 'A'),
    }
  })

  const sorted = [...enriched].sort((a, b) => {
    if (a.hasForfeit !== b.hasForfeit) return a.hasForfeit ? 1 : -1
    if (b.detailedScore !== a.detailedScore) return b.detailedScore - a.detailedScore
    if (b.score !== a.score) return b.score - a.score
    if (a.avgTimeUsed > 0 && b.avgTimeUsed > 0 && a.avgTimeUsed !== b.avgTimeUsed) {
      return a.avgTimeUsed - b.avgTimeUsed
    }
    return a.playerName.localeCompare(b.playerName, 'pt-BR')
  })

  const eligible = sorted.filter(p => !p.hasForfeit)
  const topScore = eligible.length > 0 ? eligible[0].detailedScore : 0
  const topWinners =
    topScore > 0 ? eligible.filter(p => p.detailedScore === topScore) : []
  const isDraw = topWinners.length > 1

  const winners: RoomWinnerSummary[] = topWinners.map(w => ({
    playerId: w.playerId,
    playerName: w.playerName,
    detailedScore: w.detailedScore,
    correctCount: w.score,
    avatarCompose: w.avatarCompose,
    team: w.team,
  }))

  let teamSummary: RoomTeamSummary | null = null
  if (mode === '2v2') {
    const teamA = enriched.filter(p => p.team === 'A')
    const teamB = enriched.filter(p => p.team === 'B')
    const teamAScore = teamA.reduce((s, p) => s + p.detailedScore, 0)
    const teamBScore = teamB.reduce((s, p) => s + p.detailedScore, 0)
    const teamACorrect = teamA.reduce((s, p) => s + p.score, 0)
    const teamBCorrect = teamB.reduce((s, p) => s + p.score, 0)
    const winningTeam: 'A' | 'B' | 'draw' | null =
      teamAScore === 0 && teamBScore === 0
        ? null
        : teamAScore > teamBScore
          ? 'A'
          : teamBScore > teamAScore
            ? 'B'
            : 'draw'
    teamSummary = {
      teamAScore,
      teamBScore,
      teamACorrect,
      teamBCorrect,
      winningTeam,
    }
  }

  return {
    sorted,
    winners,
    isDraw,
    topScore,
    teamSummary,
  }
}

export function buildRoomHistoryListItem(params: {
  room: any
  players: any[]
  actorPlayerId: string
  powerConfig: MatchPowerConfig
}): RoomHistoryListItem {
  const { room, players, actorPlayerId, powerConfig } = params
  const safeRoom = sanitizeRoomForClient(room)
  const totalQuestions = Math.max(1, Number(safeRoom.total_questions || 8))
  const mode = (safeRoom.mode || '1v1') as PlayRoomMode

  const { sorted, winners, isDraw, teamSummary } = resolveRoomWinners(players, mode)
  const winnerIds = new Set(winners.map(w => w.playerId))

  const ranked = sorted.map((entry, idx) => {
    const stats = computePlayerMatchStats(entry.raw, totalQuestions)
    return {
      rank: idx + 1,
      playerId: entry.playerId,
      playerName: entry.playerName,
      detailedScore: entry.detailedScore,
      correctCount: stats.correctCount,
      answeredCount: stats.answeredCount,
      accuracyPct: stats.accuracyPct,
      avgTimeUsed: stats.avgTimeUsed,
      maxStreak: stats.maxStreak,
      avatarCompose: entry.avatarCompose,
      isWinner: winnerIds.has(entry.playerId),
      hasForfeit: entry.hasForfeit,
      team: entry.team,
    }
  })

  const activeRanked = ranked.filter(r => r.answeredCount > 0)
  const avgRoomAccuracy =
    activeRanked.length > 0
      ? Math.round(activeRanked.reduce((s, r) => s + r.accuracyPct, 0) / activeRanked.length)
      : 0

  const myRow = ranked.find(r => r.playerId === actorPlayerId) || null

  return {
    id: String(safeRoom.id),
    code: safeRoom.code ? String(safeRoom.code) : null,
    mode,
    title: String(safeRoom.title || ''),
    theme: (safeRoom.theme || 'aleatorio') as PlayTheme,
    difficulty: (safeRoom.difficulty || 'medium') as PlayDifficulty,
    turmaNome: String(safeRoom.turma_nome || ''),
    serieNome: String(safeRoom.serie_nome || ''),
    hostPlayerId: String(safeRoom.host_player_id || ''),
    hostName: String(safeRoom.host_name || 'Anfitrião'),
    hostRole: (safeRoom.host_role || 'student') as 'student' | 'teacher' | 'admin',
    totalQuestions,
    timePerQuestion: Number(safeRoom.time_per_question || 30),
    createdAt: String(safeRoom.created_at || new Date().toISOString()),
    powersEnabled: powerConfig.powersEnabled,
    allowedPowers: powerConfig.allowedPowers,
    autoBalance: Boolean(safeRoom.auto_balance),
    autoBalanceGrade: safeRoom.auto_balance_grade || null,
    participantCount: ranked.length,
    winners,
    isDraw,
    teamSummary,
    topParticipants: ranked.slice(0, 3).map(r => ({
      rank: r.rank,
      playerId: r.playerId,
      playerName: r.playerName,
      detailedScore: r.detailedScore,
      correctCount: r.correctCount,
      accuracyPct: r.accuracyPct,
      avatarCompose: r.avatarCompose,
      isWinner: r.isWinner,
      hasForfeit: r.hasForfeit,
    })),
    myResult: myRow
      ? {
          rank: myRow.rank,
          playerId: myRow.playerId,
          detailedScore: myRow.detailedScore,
          correctCount: myRow.correctCount,
          answeredCount: myRow.answeredCount,
          accuracyPct: myRow.accuracyPct,
          avgTimeUsed: myRow.avgTimeUsed,
          maxStreak: myRow.maxStreak,
          isWinner: myRow.isWinner,
          hasForfeit: myRow.hasForfeit,
          team: myRow.team,
        }
      : null,
    isHost: String(safeRoom.host_player_id || '') === actorPlayerId,
    avgRoomAccuracy,
  }
}

export function buildRoomHistoryDetail(params: {
  room: any
  players: any[]
  questions: any[]
  actorPlayerId: string
  canViewAllParticipantAnswers: boolean
  canViewOpponentSummaryPerQuestion?: boolean
  powerConfig: MatchPowerConfig
  profileMap?: Map<string, RoomParticipantProfileMeta>
}): RoomHistoryDetail | null {
  const {
    room,
    players,
    questions,
    actorPlayerId,
    canViewAllParticipantAnswers,
    canViewOpponentSummaryPerQuestion = false,
    powerConfig,
    profileMap = new Map(),
  } = params

  // Nunca expõe perguntas, gabarito ou respostas enquanto a sala não estiver finalizada
  if (!room || room.status !== 'finished') {
    return null
  }

  const safeRoom = sanitizeRoomForClient(room)
  const totalQuestions = Math.max(1, Number(safeRoom.total_questions || questions.length || 8))
  const mode = (safeRoom.mode || '1v1') as PlayRoomMode

  const { sorted, winners, isDraw, teamSummary } = resolveRoomWinners(players, mode)
  const winnerIds = new Set(winners.map(w => w.playerId))

  const participants: RoomParticipantReport[] = sorted.map((entry, idx) => {
    const p = entry.raw
    const prof = profileMap.get(entry.playerId)
    const stats = computePlayerMatchStats(p, totalQuestions)
    const baseCompose = entry.avatarCompose || prof?.avatarCompose || null
    const avatarCompose =
      baseCompose && mode !== 'classroom' && !baseCompose.passivePowers && prof?.avatarCompose?.passivePowers
        ? { ...baseCompose, passivePowers: prof.avatarCompose.passivePowers }
        : baseCompose
    const serie = String((avatarCompose as any)?.serie || prof?.serie || '')
    const className = formatCleanParticipantClass(p.class_name, prof?.turma, serie)

    return {
      rank: idx + 1,
      playerId: entry.playerId,
      playerName: entry.playerName,
      className,
      serie,
      level: Number(p.level || prof?.level || 1),
      duelWins: Number(prof?.duelWins || 0),
      team: entry.team,
      avatarCompose,
      score: stats.correctCount,
      detailedScore: entry.detailedScore,
      answeredCount: stats.answeredCount,
      accuracyPct: stats.accuracyPct,
      avgTimeUsed: stats.avgTimeUsed,
      maxStreak: stats.maxStreak,
      powersUsed: stats.powersUsed,
      shieldsActivated: stats.shieldsActivated,
      hasForfeit: entry.hasForfeit,
      isWinner: winnerIds.has(entry.playerId),
      isCurrentPlayer: entry.playerId === actorPlayerId,
      joinedAt: String(p.joined_at || safeRoom.created_at || ''),
    }
  })

  const participantById = new Map(participants.map(p => [p.playerId, p]))
  const rawAnswersByPlayer = new Map<string, Map<string, PlayAnswerData>>()
  const usedQuestionIds = new Set<string>()

  for (const p of players || []) {
    const pid = String(p.player_id || '')
    const qMap = new Map<string, PlayAnswerData>()
    for (const ans of getValidRoomAnswers(p.answer_data)) {
      if (ans.questionId) {
        qMap.set(String(ans.questionId), ans)
        usedQuestionIds.add(String(ans.questionId))
      }
    }
    rawAnswersByPlayer.set(pid, qMap)
  }

  const orderedRawQs = [...(questions || [])].sort(
    (a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0)
  )
  const mainQs = orderedRawQs.slice(0, totalQuestions)
  const mainIdSet = new Set(mainQs.map(q => String(q.id)))
  const usedReserves = orderedRawQs
    .slice(totalQuestions)
    .filter(q => usedQuestionIds.has(String(q.id)) && !mainIdSet.has(String(q.id)))

  const combinedQs = [
    ...mainQs.map((q, idx) => ({ q, order: idx + 1, isReserveSwap: false })),
    ...usedReserves.map((q, idx) => ({ q, order: mainQs.length + idx + 1, isReserveSwap: true })),
  ]

  const questionsReport: RoomQuestionReport[] = combinedQs.map(({ q, order, isReserveSwap }) => {
    const qId = String(q.id)
    const { options: rawOpts, questionImages } = unpackOptionsAndQuestionImages(q.options)
    const optionTextById = new Map<string, string>(
      rawOpts.map(o => [String(o.id), String(o.text || (o.imageUrl ? '[Imagem]' : ''))])
    )
    const correctOpt = rawOpts.find(o => Boolean(o.isCorrect)) || null

    const optionCounts: Record<string, number> = {}
    for (const o of rawOpts) {
      optionCounts[String(o.id)] = 0
    }

    let answeredCount = 0
    let correctCount = 0
    let timeoutCount = 0
    let timeSum = 0
    let timedCount = 0
    let myAnswer: RoomQuestionParticipantAnswer | null = null
    const allParticipantAnswers: RoomQuestionParticipantAnswer[] = []

    for (const part of participants) {
      const ans = rawAnswersByPlayer.get(part.playerId)?.get(qId)
      let row: RoomQuestionParticipantAnswer

      if (!ans) {
        row = {
          playerId: part.playerId,
          playerName: part.playerName,
          className: part.className,
          avatarCompose: part.avatarCompose,
          selectedOptionId: null,
          selectedOptionText: null,
          isCorrect: false,
          isTimeout: false,
          notAnswered: true,
          timeUsed: 0,
          pointsEarned: 0,
          speedBonus: 0,
          streakBonus: 0,
          comboMultiplier: 1,
        }
      } else {
        const isTimeout = ans.selectedOptionId === 'timeout_skip'
        const selId = isTimeout ? null : String(ans.selectedOptionId || '')
        const selText = selId ? optionTextById.get(selId) ?? null : null
        answeredCount += 1
        if (ans.isCorrect) correctCount += 1
        if (isTimeout) timeoutCount += 1
        if (selId && selId in optionCounts) {
          optionCounts[selId] += 1
        }
        if (!isTimeout && Number.isFinite(Number(ans.timeUsed)) && Number(ans.timeUsed) > 0) {
          timeSum += Number(ans.timeUsed)
          timedCount += 1
        }

        row = {
          playerId: part.playerId,
          playerName: part.playerName,
          className: part.className,
          avatarCompose: part.avatarCompose,
          selectedOptionId: selId,
          selectedOptionText: selText,
          isCorrect: Boolean(ans.isCorrect),
          isTimeout,
          notAnswered: false,
          timeUsed: Number(ans.timeUsed || 0),
          pointsEarned: Number(ans.pointsEarned || 0),
          speedBonus: Number(ans.speedBonus || 0),
          streakBonus: Number(ans.streakBonus || 0),
          comboMultiplier: Number(ans.comboMultiplier || 1),
          energyBurnBonus: ans.energyBurnBonus ? Number(ans.energyBurnBonus) : undefined,
          maxBetActive: Boolean(ans.maxBetActive),
          doubleChoiceActive: Boolean(ans.doubleChoiceActive),
          bombaRelogioBonusPoints: ans.bombaRelogioBonusPoints ? Number(ans.bombaRelogioBonusPoints) : undefined,
          powerUsed: ans.powerUsed,
          shieldActivated: Boolean(ans.shieldActivated),
        }
      }

      if (part.playerId === actorPlayerId && !row.notAnswered) {
        myAnswer = row
      }

      if (canViewAllParticipantAnswers) {
        allParticipantAnswers.push(row)
      } else if (canViewOpponentSummaryPerQuestion && part.playerId !== actorPlayerId) {
        allParticipantAnswers.push({
          ...row,
          selectedOptionId: null,
          selectedOptionText: null,
        })
      }
    }

    const totalSelections = Math.max(1, answeredCount)
    const options: RoomQuestionOptionReport[] = rawOpts.map(o => {
      const oid = String(o.id)
      const count = optionCounts[oid] || 0
      return {
        id: oid,
        text: String(o.text || ''),
        ...(o.imageUrl ? { imageUrl: o.imageUrl } : {}),
        isCorrect: Boolean(o.isCorrect),
        selectedCount: count,
        selectedPct: answeredCount > 0 ? Math.round((count / totalSelections) * 100) : 0,
      }
    })

    return {
      id: qId,
      order,
      isReserveSwap,
      questionText: String(q.question_text || ''),
      questionImages,
      options,
      correctOptionId: correctOpt ? String(correctOpt.id) : null,
      correctOptionText: correctOpt ? String(correctOpt.text || '') : '',
      hint: String(q.hint || ''),
      explanation: String(q.explanation || ''),
      answeredCount,
      correctCount,
      timeoutCount,
      accuracyPct: answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0,
      avgTimeUsed: timedCount > 0 ? Number((timeSum / timedCount).toFixed(1)) : 0,
      myAnswer,
      participantAnswers: allParticipantAnswers,
    }
  })

  const forfeitCount = participants.filter(p => p.hasForfeit).length
  const finishedCount = participants.length - forfeitCount
  const activeForStats = participants.filter(p => p.answeredCount > 0)
  const avgScore =
    participants.length > 0
      ? Math.round(participants.reduce((s, p) => s + p.detailedScore, 0) / participants.length)
      : 0
  const avgAccuracy =
    activeForStats.length > 0
      ? Math.round(activeForStats.reduce((s, p) => s + p.accuracyPct, 0) / activeForStats.length)
      : 0
  const highestScore = participants.length > 0 ? participants[0].detailedScore : 0
  const totalAnswersSubmitted = participants.reduce((s, p) => s + p.answeredCount, 0)

  return {
    room: {
      id: String(safeRoom.id),
      code: safeRoom.code ? String(safeRoom.code) : null,
      mode,
      title: String(safeRoom.title || ''),
      theme: (safeRoom.theme || 'aleatorio') as PlayTheme,
      difficulty: (safeRoom.difficulty || 'medium') as PlayDifficulty,
      turmaNome: String(safeRoom.turma_nome || ''),
      serieNome: String(safeRoom.serie_nome || ''),
      hostPlayerId: String(safeRoom.host_player_id || ''),
      hostName: String(safeRoom.host_name || 'Anfitrião'),
      hostRole: (safeRoom.host_role || 'student') as 'student' | 'teacher' | 'admin',
      totalQuestions,
      timePerQuestion: Number(safeRoom.time_per_question || 30),
      createdAt: String(safeRoom.created_at || ''),
      questionStartedAt: safeRoom.question_started_at ? String(safeRoom.question_started_at) : null,
      powersEnabled: powerConfig.powersEnabled,
      allowedPowers: powerConfig.allowedPowers,
      autoBalance: Boolean(safeRoom.auto_balance),
      autoBalanceGrade: safeRoom.auto_balance_grade || null,
    },
    isHost: String(safeRoom.host_player_id || '') === actorPlayerId,
    canViewAllParticipantAnswers,
    winners,
    isDraw,
    teamSummary,
    participants,
    myResult: participantById.get(actorPlayerId) || null,
    questions: questionsReport,
    stats: {
      participantCount: participants.length,
      finishedCount,
      forfeitCount,
      avgScore,
      avgAccuracy,
      highestScore,
      totalAnswersSubmitted,
    },
  }
}
