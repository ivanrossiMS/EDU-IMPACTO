import type { MatchPowerConfig } from './powerConfig'
import { unpackOptionsAndQuestionImages } from './questionMedia'
import {
  computePlayerBestStreak,
  getValidRoomAnswers,
  type RoomHistoryListItem,
  type RoomParticipantProfileMeta,
  type RoomTeamSummary,
  type RoomWinnerSummary,
} from './roomHistory'
import {
  PLAY_THEMES,
  type PlayAnswerData,
  type PlayAvatarCompose,
  type PlayDifficulty,
  type PlayPowerType,
  type PlayTheme,
} from './types'

export type UnifiedHistoryMode = 'solo' | 'challenge' | '1v1' | '2v2' | 'classroom'

export type UnifiedHistoryOutcome =
  | 'victory'
  | 'defeat'
  | 'draw'
  | 'completed'
  | 'in_progress'
  | 'declined'
  | 'forfeit'

export interface UnifiedHistoryListItem {
  id: string
  gameId?: 'quiz' | 'snake' | 'geoguess'
  sourceType: 'duel' | 'room' | 'snake' | 'geoguess'
  mode: UnifiedHistoryMode
  title: string
  theme: PlayTheme
  difficulty: PlayDifficulty
  status: string
  outcome: UnifiedHistoryOutcome
  createdAt: string
  completedAt: string | null
  totalQuestions: number
  answeredCount: number
  correctCount: number
  accuracyPct: number
  detailedScore: number
  avgTimeUsed: number
  maxStreak: number
  powersUsed: PlayPowerType[]
  powersEnabled: boolean
  allowedPowers: PlayPowerType[]
  code: string | null
  turmaNome: string
  hostName: string
  participantCount: number
  myRank: number | null
  myTurnDone: boolean
  oppTurnDone: boolean
  isChallenger: boolean
  opponentName: string | null
  opponentScore: number | null
  opponentCorrect: number | null
  opponentAvatar: PlayAvatarCompose | null
  myAvatar: PlayAvatarCompose | null
  winners: RoomWinnerSummary[]
  isDraw: boolean
  teamSummary: RoomTeamSummary | null
  hasDetailsAvailable: boolean
  isStaffRoomView: boolean
  avgRoomAccuracy: number | null
  snakeMeta?: {
    snakeMode: string
    snakeModeLabel: string
    maxMass: number
    maxWidthScale: number
    eliminations: number
    regicides: number
    deaths: number
    finalScore: number
    bonusGemsEaten: number
    megaCoresEaten: number
    powersUsed: string[]
    durationSeconds: number
    xpAwarded: number
    coinsAwarded: number
    finalRank: number
    playerName: string
  }
  geoguessMeta?: {
    geoMode: string
    geoModeLabel: string
    roomId?: string | null
    isPendingSettlement?: boolean
    leftEarly?: boolean
    leftReason?: string | null
    eliminatedRound?: number | null
    aliveTotalCount?: number
    raceRemainingMs?: number | null
    avgErrorKm: number
    bestErrorKm: number
    countriesHit: number
    perfectGuesses: number
    finalRank: number
    totalScore: number
    durationSeconds: number
    xpAwarded: number
    coinsAwarded: number
    geoXpAwarded: number
    moments: string[]
    powersUsed: string[]
  }
}

export interface GeoGuessModeStatItem {
  mode: string
  label: string
  matches: number
  wins: number
  bestScore: number
  countriesHit: number
}

export interface GeoGuessDetailedStats {
  matchesPlayed: number
  wins: number
  losses: number
  winRatePct: number
  countriesCount: number
  monumentsCount: number
  perfectGuesses: number
  bestScore: number
  avgErrorKm: number
  bestErrorKm: number | null
  geoXp: number
  completedContinents: string[]
  modeBreakdown: GeoGuessModeStatItem[]
}

export interface SnakeModeStatItem {
  mode: string
  label: string
  matches: number
  wins: number
  bestMass: number
  eliminations: number
}

export interface SnakePowerUsageStat {
  powerId: string
  count: number
}

export interface SnakeTrendPoint {
  id: string
  mode: string
  modeLabel: string
  maxMass: number
  eliminations: number
  finalRank: number
  isWinner: boolean
  date: string
}

export interface SnakeDetailedStats {
  matchesPlayed: number
  wins: number
  losses: number
  winRatePct: number
  podiumCount: number
  bestMass: number
  avgMass: number
  bestWidthScale: number
  bestScore: number
  eliminationsTotal: number
  bestEliminationsMatch: number
  avgEliminations: number
  regicidesTotal: number
  megaCoresEaten: number
  gemsEaten: number
  powersUsedTotal: number
  playTimeSeconds: number
  avgDurationSeconds: number
  xpEarned: number
  coinsEarned: number
  modeBreakdown: SnakeModeStatItem[]
  powersBreakdown: SnakePowerUsageStat[]
  recentTrend: SnakeTrendPoint[]
}

export interface UnifiedModeStat {
  mode: UnifiedHistoryMode
  count: number
  completedCount: number
  winsCount: number
  accuracyPct: number
  totalScore: number
  bestScore: number
}

export interface UnifiedThemeStat {
  theme: PlayTheme
  count: number
  correctCount: number
  answeredCount: number
  accuracyPct: number
  bestScore: number
}

export interface UnifiedPowerStat {
  power: PlayPowerType
  count: number
}

export interface UnifiedTrendPoint {
  id: string
  sourceType: 'duel' | 'room' | 'snake' | 'geoguess'
  mode: UnifiedHistoryMode
  theme: PlayTheme
  label: string
  accuracyPct: number
  score: number
  outcome: UnifiedHistoryOutcome
  date: string
}

export interface UnifiedHistoryStats {
  totalMatches: number
  participatedMatches: number
  completedMatches: number
  inProgressMatches: number
  winsCount: number
  drawsCount: number
  lossesCount: number
  winRatePct: number
  totalQuestionsAnswered: number
  totalCorrect: number
  overallAccuracyPct: number
  totalDetailedScore: number
  bestScore: number
  bestStreak: number
  avgTimeUsed: number
  modeBreakdown: Record<UnifiedHistoryMode, UnifiedModeStat>
  themeBreakdown: UnifiedThemeStat[]
  powersUsage: UnifiedPowerStat[]
  recentTrend: UnifiedTrendPoint[]
}

export interface UnifiedDuelQuestionOptionReport {
  id: string
  text: string
  imageUrl?: string
  isCorrect: boolean
}

export interface UnifiedDuelSideAnswer {
  playerId: string
  playerName: string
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

export interface UnifiedDuelQuestionReport {
  id: string
  order: number
  isReserveSwap: boolean
  questionText: string
  questionImages: string[]
  options: UnifiedDuelQuestionOptionReport[]
  correctOptionId: string | null
  correctOptionText: string
  hint: string
  explanation: string
  myAnswer: UnifiedDuelSideAnswer | null
  opponentAnswer: UnifiedDuelSideAnswer | null
}

export interface UnifiedDuelSideSummary {
  playerId: string
  playerName: string
  level: number
  duelWins: number
  turma: string
  serie: string
  avatarCompose: PlayAvatarCompose | null
  correctCount: number
  answeredCount: number
  detailedScore: number
  accuracyPct: number
  avgTimeUsed: number
  maxStreak: number
  totalSpeedBonus: number
  totalStreakBonus: number
  powersUsed: PlayPowerType[]
  shieldsActivated: number
  turnCompleted: boolean
  isWinner: boolean
  isCurrentPlayer: boolean
}

export interface UnifiedDuelDetail {
  duel: {
    id: string
    mode: 'solo' | 'challenge'
    theme: PlayTheme
    difficulty: PlayDifficulty
    questionCount: number
    status: string
    outcome: UnifiedHistoryOutcome
    winnerId: string | null
    createdAt: string
    completedAt: string | null
    powersEnabled: boolean
    allowedPowers: PlayPowerType[]
  }
  isCompleted: boolean
  mySide: UnifiedDuelSideSummary
  opponentSide: UnifiedDuelSideSummary | null
  questions: UnifiedDuelQuestionReport[]
}

function getThemeLabel(theme: string): string {
  return PLAY_THEMES.find(t => t.id === theme)?.label || theme
}

/**
 * `finalizeLiveRoomRewards` insere um registro sintético em `play_duels` (mode='challenge',
 * answer_data=[] e 0 linhas em `play_duel_questions`) apenas para contabilidade de ranking.
 * Excluímos esses registros sintéticos no histórico unificado para evitar duplicidade com `play_live_rooms`.
 */
export function isSyntheticLiveRoomDuelRow(duel: any, duelQuestionCount: number): boolean {
  if (!duel || duel.mode !== 'challenge' || duel.status !== 'completed') return false
  const cArr = Array.isArray(duel.challenger_answer_data) ? duel.challenger_answer_data : []
  const dArr = Array.isArray(duel.challenged_answer_data) ? duel.challenged_answer_data : []
  return duelQuestionCount === 0 && cArr.length === 0 && dArr.length === 0
}

function summarizeDuelAnswers(rawAnswers: unknown, totalQuestions: number, fallbackScore?: number) {
  const allAnswers = getValidRoomAnswers(rawAnswers)
  const questionAnswers = allAnswers.filter(a => Boolean(a.questionId))
  const answeredCount = questionAnswers.length
  const computedCorrect = questionAnswers.filter(a => Boolean(a.isCorrect)).length
  const correctCount = Math.max(0, Number(fallbackScore ?? computedCorrect))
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

  const maxStreak = computePlayerBestStreak(allAnswers)
  const powersUsed = Array.from(
    new Set(
      allAnswers
        .map(a => a.powerUsed)
        .filter((p): p is PlayPowerType => Boolean(p))
    )
  )
  const shieldsActivated = allAnswers.filter(a => Boolean(a.shieldActivated)).length
  const totalSpeedBonus = questionAnswers.reduce((s, a) => s + Number(a.speedBonus || 0), 0)
  const totalStreakBonus = questionAnswers.reduce((s, a) => s + Number(a.streakBonus || 0), 0)

  return {
    allAnswers,
    questionAnswers,
    answeredCount,
    correctCount,
    accuracyPct,
    avgTimeUsed,
    maxStreak,
    powersUsed,
    shieldsActivated,
    totalSpeedBonus,
    totalStreakBonus,
  }
}

export function buildUnifiedDuelHistoryItem(params: {
  duel: any
  actorPlayerId: string
  powerConfig: MatchPowerConfig
  profileMap?: Map<string, RoomParticipantProfileMeta>
}): UnifiedHistoryListItem {
  const { duel, actorPlayerId, powerConfig, profileMap = new Map() } = params
  const isSolo = duel.mode === 'solo'
  const totalQuestions = Math.max(1, Number(duel.question_count || 5))
  const theme = (duel.theme || 'aleatorio') as PlayTheme
  const difficulty = (duel.difficulty || 'medium') as PlayDifficulty

  const isChallenger = isSolo || String(duel.challenger_id) === String(actorPlayerId)
  const myId = isChallenger ? String(duel.challenger_id || '') : String(duel.challenged_id || '')
  const oppId = isSolo ? '' : isChallenger ? String(duel.challenged_id || '') : String(duel.challenger_id || '')

  const myAnswerRaw = isChallenger ? duel.challenger_answer_data : duel.challenged_answer_data
  const myFallbackScore = isChallenger ? duel.challenger_score : duel.challenged_score
  const myDetailedScore = Number(
    isChallenger ? duel.challenger_detailed_score || 0 : duel.challenged_detailed_score || 0
  )

  const myStats = summarizeDuelAnswers(myAnswerRaw, totalQuestions, myFallbackScore)

  const oppScore = isSolo
    ? null
    : Number(isChallenger ? duel.challenged_detailed_score || 0 : duel.challenger_detailed_score || 0)
  const oppCorrect = isSolo
    ? null
    : Number(isChallenger ? duel.challenged_score || 0 : duel.challenger_score || 0)
  const opponentName = isSolo
    ? null
    : String((isChallenger ? duel.challenged_name : duel.challenger_name) || 'Colega')

  const myTurnDone = isChallenger
    ? Boolean(duel.challenger_turn_completed) || duel.status === 'completed'
    : Boolean(duel.challenged_turn_completed) || duel.status === 'completed'
  const oppTurnDone = isSolo
    ? true
    : isChallenger
      ? Boolean(duel.challenged_turn_completed) || duel.status === 'completed'
      : Boolean(duel.challenger_turn_completed) || duel.status === 'completed'

  let outcome: UnifiedHistoryOutcome
  if (duel.status === 'declined') {
    outcome = 'declined'
  } else if (duel.status === 'expired') {
    outcome = 'declined'
  } else if (duel.status === 'completed') {
    if (isSolo) {
      outcome = 'completed'
    } else if (duel.winner_id === actorPlayerId) {
      outcome = 'victory'
    } else if (duel.winner_id === 'draw') {
      outcome = 'draw'
    } else {
      outcome = 'defeat'
    }
  } else {
    outcome = 'in_progress'
  }

  const myProf = profileMap.get(myId)
  const oppProf = oppId ? profileMap.get(oppId) : undefined

  const title = isSolo
    ? `Treino Solo • ${getThemeLabel(theme)}`
    : `Duelo vs ${opponentName || 'Colega'}`

  return {
    id: String(duel.id),
    sourceType: 'duel',
    mode: isSolo ? 'solo' : 'challenge',
    title,
    theme,
    difficulty,
    status: String(duel.status || 'active'),
    outcome,
    createdAt: String(duel.created_at || new Date().toISOString()),
    completedAt: duel.completed_at ? String(duel.completed_at) : null,
    totalQuestions,
    answeredCount: myStats.answeredCount,
    correctCount: myStats.correctCount,
    accuracyPct: myStats.accuracyPct,
    detailedScore: myDetailedScore,
    avgTimeUsed: myStats.avgTimeUsed,
    maxStreak: myStats.maxStreak,
    powersUsed: myStats.powersUsed,
    powersEnabled: powerConfig.powersEnabled,
    allowedPowers: powerConfig.allowedPowers,
    code: null,
    turmaNome: String(duel.turma_nome || ''),
    hostName: String(duel.challenger_name || 'Estudante'),
    participantCount: isSolo ? 1 : 2,
    myRank:
      outcome === 'victory'
        ? 1
        : outcome === 'defeat'
          ? 2
          : outcome === 'draw'
            ? 1
            : null,
    myTurnDone,
    oppTurnDone,
    isChallenger,
    opponentName,
    opponentScore: oppScore,
    opponentCorrect: oppCorrect,
    opponentAvatar: oppProf?.avatarCompose || null,
    myAvatar: myProf?.avatarCompose || null,
    winners: [],
    isDraw: outcome === 'draw',
    teamSummary: null,
    hasDetailsAvailable: duel.status === 'completed',
    isStaffRoomView: false,
    avgRoomAccuracy: null,
  }
}

export function buildUnifiedRoomHistoryItem(
  roomItem: RoomHistoryListItem,
  actorPlayerId: string,
  playersInRoom: any[] = []
): UnifiedHistoryListItem {
  const myRow = roomItem.myResult
  const myRawPlayer = playersInRoom.find(p => String(p.player_id) === String(actorPlayerId)) || null
  const myStats = myRawPlayer ? summarizeDuelAnswers(myRawPlayer.answer_data, roomItem.totalQuestions, myRow?.correctCount) : null

  let outcome: UnifiedHistoryOutcome = 'completed'
  if (myRow) {
    if (myRow.hasForfeit) {
      outcome = 'forfeit'
    } else if (myRow.isWinner && roomItem.isDraw) {
      outcome = 'draw'
    } else if (myRow.isWinner) {
      outcome = 'victory'
    } else if (roomItem.mode === '2v2' && roomItem.teamSummary?.winningTeam) {
      if (roomItem.teamSummary.winningTeam === 'draw') outcome = 'draw'
      else if (roomItem.teamSummary.winningTeam === myRow.team) outcome = 'victory'
      else outcome = 'defeat'
    } else if (roomItem.mode === '1v1') {
      outcome = 'defeat'
    } else {
      outcome = 'completed'
    }
  }

  const oppPlayer =
    myRow && roomItem.mode === '1v1'
      ? playersInRoom.find(p => String(p.player_id) !== String(actorPlayerId)) || null
      : null

  const fallbackTitle =
    roomItem.mode === 'classroom'
      ? `Arena Turma • ${getThemeLabel(roomItem.theme)}`
      : roomItem.mode === '2v2'
        ? `Sala 2v2 • ${getThemeLabel(roomItem.theme)}`
        : oppPlayer
          ? `Sala 1v1 vs ${oppPlayer.player_name}`
          : `Sala 1v1 • ${getThemeLabel(roomItem.theme)}`

  return {
    id: roomItem.id,
    sourceType: 'room',
    mode: roomItem.mode,
    title: roomItem.title || fallbackTitle,
    theme: roomItem.theme,
    difficulty: roomItem.difficulty,
    status: 'finished',
    outcome,
    createdAt: roomItem.createdAt,
    completedAt: roomItem.createdAt,
    totalQuestions: roomItem.totalQuestions,
    answeredCount: myRow ? myRow.answeredCount : 0,
    correctCount: myRow ? myRow.correctCount : 0,
    accuracyPct: myRow ? myRow.accuracyPct : roomItem.avgRoomAccuracy,
    detailedScore: myRow ? myRow.detailedScore : roomItem.winners[0]?.detailedScore || 0,
    avgTimeUsed: myRow ? myRow.avgTimeUsed : 0,
    maxStreak: myRow ? myRow.maxStreak : 0,
    powersUsed: myStats?.powersUsed || [],
    powersEnabled: roomItem.powersEnabled,
    allowedPowers: roomItem.allowedPowers,
    code: roomItem.code,
    turmaNome: roomItem.turmaNome,
    hostName: roomItem.hostName,
    participantCount: roomItem.participantCount,
    myRank: myRow ? myRow.rank : null,
    myTurnDone: true,
    oppTurnDone: true,
    isChallenger: roomItem.isHost,
    opponentName: oppPlayer ? String(oppPlayer.player_name || 'Rival') : null,
    opponentScore: oppPlayer ? Number(oppPlayer.detailed_score || 0) : null,
    opponentCorrect: oppPlayer ? Number(oppPlayer.score || 0) : null,
    opponentAvatar: (oppPlayer?.avatar_compose || null) as PlayAvatarCompose | null,
    myAvatar: (myRawPlayer?.avatar_compose || null) as PlayAvatarCompose | null,
    winners: roomItem.winners,
    isDraw: roomItem.isDraw,
    teamSummary: roomItem.teamSummary,
    hasDetailsAvailable: true,
    isStaffRoomView: !myRow,
    avgRoomAccuracy: roomItem.avgRoomAccuracy,
  }
}

const SNAKE_MODE_LABELS: Record<string, string> = {
  arena_global: 'Arena Global',
  batalha_turmas: 'Batalha de Turmas',
  sobrevivencia: 'Sobrevivência',
  chuva_bonus: 'Chuva de Bônus',
  duelo_1v1: 'Duelo 1x1',
  equipes: 'Equipes',
  contra_tempo: 'Contra o Tempo',
}

export function buildSnakeMatchHistoryItem(
  row: any,
  actorAvatar?: PlayAvatarCompose | null
): UnifiedHistoryListItem {
  const sMode = String(row.mode || 'arena_global')
  const modeLabel = SNAKE_MODE_LABELS[sMode] || 'Arena Snake'
  const finalRank = Math.max(1, Number(row.final_rank || (row.is_winner ? 1 : 2)))
  const isWinner = Boolean(row.is_winner) || finalRank === 1
  const maxMass = Number(row.max_mass || 0)
  const eliminations = Number(row.eliminations || 0)
  const finalScore = Number(row.final_score || maxMass)
  const powersUsed = Array.isArray(row.powers_used) ? row.powers_used.map(String) : []
  const created = String(row.joined_at || row.finished_at || new Date().toISOString())
  const completed = String(row.finished_at || row.joined_at || created)

  const outcome: UnifiedHistoryOutcome = isWinner
    ? 'victory'
    : sMode === 'duelo_1v1'
      ? 'defeat'
      : 'completed'

  return {
    id: String(row.id || `snake-${created}`),
    gameId: 'snake',
    sourceType: 'snake',
    mode: sMode === 'duelo_1v1' ? '1v1' : 'classroom',
    title: `IMPACTO Snake · ${modeLabel}`,
    theme: 'aleatorio',
    difficulty: 'medium',
    status: 'finished',
    outcome,
    createdAt: created,
    completedAt: completed,
    totalQuestions: 0,
    answeredCount: 0,
    correctCount: 0,
    accuracyPct: 0,
    detailedScore: finalScore,
    avgTimeUsed: 0,
    maxStreak: 0,
    powersUsed: [],
    powersEnabled: true,
    allowedPowers: [],
    code: null,
    turmaNome: String(row.turma || ''),
    hostName: String(row.player_name || 'Arena'),
    participantCount: 1,
    myRank: finalRank,
    myTurnDone: true,
    oppTurnDone: true,
    isChallenger: true,
    opponentName: null,
    opponentScore: null,
    opponentCorrect: null,
    opponentAvatar: null,
    myAvatar: (row.avatar_compose as PlayAvatarCompose) || actorAvatar || null,
    winners: isWinner
      ? [
          {
            playerId: String(row.player_id || ''),
            playerName: String(row.player_name || 'Jogador'),
            detailedScore: finalScore,
            correctCount: eliminations,
            avatarCompose: (row.avatar_compose as PlayAvatarCompose) || actorAvatar || null,
          },
        ]
      : [],
    isDraw: false,
    teamSummary: null,
    hasDetailsAvailable: false,
    isStaffRoomView: false,
    avgRoomAccuracy: null,
    snakeMeta: {
      snakeMode: sMode,
      snakeModeLabel: modeLabel,
      maxMass,
      maxWidthScale: Number(row.max_width_scale || 1),
      eliminations,
      regicides: Number(row.regicides || 0),
      deaths: Number(row.deaths || 0),
      finalScore,
      bonusGemsEaten: Number(row.bonus_gems_eaten || 0),
      megaCoresEaten: Number(row.mega_cores_eaten || 0),
      powersUsed,
      durationSeconds: Number(row.duration_seconds || 0),
      xpAwarded: Number(row.xp_awarded || 0),
      coinsAwarded: Number(row.coins_awarded || 0),
      finalRank,
      playerName: String(row.player_name || 'Jogador'),
    },
  }
}

export function computeSnakeDetailedStats(
  snakeItems: UnifiedHistoryListItem[],
  snapshot?: {
    matchesPlayed?: number
    wins?: number
    losses?: number
    xpEarned?: number
    coinsEarned?: number
    eliminationsTotal?: number
    bestEliminationsMatch?: number
    bestScore?: number
    bestMass?: number
    bestWidthScale?: number
    powersUsedTotal?: number
    megaCoresEaten?: number
    gemsEaten?: number
    playTimeSeconds?: number
    extraStats?: Record<string, any>
  } | null
): SnakeDetailedStats {
  const modeMap = new Map<string, SnakeModeStatItem>()
  const powerCounts = new Map<string, number>()

  let itemWins = 0
  let podiumCount = 0
  let sumMass = 0
  let bestMassFromItems = 0
  let bestWidthFromItems = 1
  let bestScoreFromItems = 0
  let sumElims = 0
  let bestElimsFromItems = 0
  let sumRegicides = 0
  let sumMega = 0
  let sumGems = 0
  let sumDuration = 0
  let sumXp = 0
  let sumCoins = 0
  let sumPowers = 0

  for (const item of snakeItems) {
    const m = item.snakeMeta
    if (!m) continue
    const won = item.outcome === 'victory' || m.finalRank === 1
    if (won) itemWins += 1
    if (m.finalRank <= 3) podiumCount += 1

    sumMass += m.maxMass
    if (m.maxMass > bestMassFromItems) bestMassFromItems = m.maxMass
    if (m.maxWidthScale > bestWidthFromItems) bestWidthFromItems = m.maxWidthScale
    if (m.finalScore > bestScoreFromItems) bestScoreFromItems = m.finalScore

    sumElims += m.eliminations
    if (m.eliminations > bestElimsFromItems) bestElimsFromItems = m.eliminations
    sumRegicides += m.regicides
    sumMega += m.megaCoresEaten
    sumGems += m.bonusGemsEaten
    sumDuration += m.durationSeconds
    sumXp += m.xpAwarded
    sumCoins += m.coinsAwarded
    sumPowers += m.powersUsed.length

    for (const p of m.powersUsed) {
      powerCounts.set(p, (powerCounts.get(p) || 0) + 1)
    }

    const existingMode = modeMap.get(m.snakeMode) || {
      mode: m.snakeMode,
      label: m.snakeModeLabel,
      matches: 0,
      wins: 0,
      bestMass: 0,
      eliminations: 0,
    }
    existingMode.matches += 1
    if (won) existingMode.wins += 1
    if (m.maxMass > existingMode.bestMass) existingMode.bestMass = m.maxMass
    existingMode.eliminations += m.eliminations
    modeMap.set(m.snakeMode, existingMode)
  }

  const matchesPlayed = Math.max(snakeItems.length, Number(snapshot?.matchesPlayed || 0))
  const wins = Math.max(itemWins, Number(snapshot?.wins || 0))
  const losses = Math.max(0, matchesPlayed - wins, Number(snapshot?.losses || 0))
  const winRatePct = matchesPlayed > 0 ? Math.round((wins / matchesPlayed) * 100) : 0
  const bestMass = Math.max(bestMassFromItems, Number(snapshot?.bestMass || 0))
  const avgMass = snakeItems.length > 0 ? Math.round(sumMass / snakeItems.length) : bestMass
  const eliminationsTotal = Math.max(sumElims, Number(snapshot?.eliminationsTotal || 0))
  const avgEliminations =
    snakeItems.length > 0
      ? Number((sumElims / snakeItems.length).toFixed(1))
      : matchesPlayed > 0
        ? Number((eliminationsTotal / matchesPlayed).toFixed(1))
        : 0
  const playTimeSeconds = Math.max(sumDuration, Number(snapshot?.playTimeSeconds || 0))
  const avgDurationSeconds =
    snakeItems.length > 0
      ? Math.round(sumDuration / snakeItems.length)
      : matchesPlayed > 0
        ? Math.round(playTimeSeconds / matchesPlayed)
        : 0

  const modeBreakdown = Array.from(modeMap.values()).sort(
    (a, b) => b.matches - a.matches || b.bestMass - a.bestMass
  )
  const powersBreakdown = Array.from(powerCounts.entries())
    .map(([powerId, count]) => ({ powerId, count }))
    .sort((a, b) => b.count - a.count)

  const recentTrend: SnakeTrendPoint[] = snakeItems
    .slice(0, 10)
    .reverse()
    .map(item => {
      const m = item.snakeMeta!
      return {
        id: item.id,
        mode: m.snakeMode,
        modeLabel: m.snakeModeLabel,
        maxMass: m.maxMass,
        eliminations: m.eliminations,
        finalRank: m.finalRank,
        isWinner: item.outcome === 'victory' || m.finalRank === 1,
        date: item.completedAt || item.createdAt,
      }
    })

  return {
    matchesPlayed,
    wins,
    losses,
    winRatePct,
    podiumCount,
    bestMass,
    avgMass,
    bestWidthScale: Math.max(bestWidthFromItems, Number(snapshot?.bestWidthScale || 1)),
    bestScore: Math.max(bestScoreFromItems, Number(snapshot?.bestScore || 0)),
    eliminationsTotal,
    bestEliminationsMatch: Math.max(
      bestElimsFromItems,
      Number(snapshot?.bestEliminationsMatch || 0)
    ),
    avgEliminations,
    regicidesTotal: Math.max(
      sumRegicides,
      Number(snapshot?.extraStats?.regicidesTotal || 0)
    ),
    megaCoresEaten: Math.max(sumMega, Number(snapshot?.megaCoresEaten || 0)),
    gemsEaten: Math.max(sumGems, Number(snapshot?.gemsEaten || 0)),
    powersUsedTotal: Math.max(sumPowers, Number(snapshot?.powersUsedTotal || 0)),
    playTimeSeconds,
    avgDurationSeconds,
    xpEarned: Math.max(sumXp, Number(snapshot?.xpEarned || 0)),
    coinsEarned: Math.max(sumCoins, Number(snapshot?.coinsEarned || 0)),
    modeBreakdown,
    powersBreakdown,
    recentTrend,
  }
}

const GEOGUESS_MODE_LABELS: Record<string, string> = {
  explorador_mundial: 'Explorador Mundial',
  brasil_explorer: 'Mapa do Brasil',
  duelo_geografico: 'Duelo Geográfico',
  world_battle: 'World Battle',
  sobrevivencia: 'Sobrevivência',
  corrida_global: 'Corrida Global',
  // 45 novos desafios temáticos
  praias_paradisiacas: 'Praias Paradisíacas',
  ilhas_mundo: 'Ilhas do Mundo',
  vulcoes: 'Vulcões',
  montanhas_famosas: 'Montanhas Famosas',
  cachoeiras: 'Cachoeiras',
  desertos: 'Desertos',
  lagos_rios: 'Lagos e Rios',
  florestas_tropicais: 'Florestas Tropicais',
  cavernas: 'Cavernas',
  parques_nacionais: 'Parques Nacionais',
  geleiras: 'Geleiras',
  dunas: 'Dunas',
  maravilhas_naturais: 'Maravilhas Naturais',
  torres_famosas: 'Torres Famosas',
  pontes_famosas: 'Pontes Famosas',
  arranha_ceus: 'Arranha-céus & Maiores Prédios',
  monumentos_historicos: 'Monumentos Históricos',
  castelos: 'Castelos',
  palacios: 'Palácios',
  catedrais_igrejas: 'Catedrais e Igrejas',
  templos_religiosos: 'Templos Religiosos',
  pracas_famosas: 'Praças Famosas',
  museus: 'Museus',
  piramides: 'Pirâmides',
  patrimonios_unesco: 'Patrimônios da UNESCO',
  maravilhas_mundo: 'Maravilhas do Mundo (Antigas e Novas)',
  estadios_futebol: 'Estádios de Futebol',
  estadios_olimpicos: 'Estádios Olímpicos',
  autodromos_f1: 'Autódromos de Fórmula 1',
  arenas_esportivas: 'Arenas Esportivas',
  quadras_tenis: 'Quadras de Tênis Famosas',
  estadios_copa: 'Estádios de Copa do Mundo',
  centros_esportivos: 'Centros Esportivos',
  shoppings: 'Shoppings',
  parques_diversoes: 'Parques de Diversões',
  parques_aquaticos: 'Parques Aquáticos',
  cenarios_filmes: 'Cenários de Filmes',
  locais_historicos: 'Locais Históricos',
  universidades_famosas: 'Universidades Famosas',
  zoologicos: 'Zoológicos',
  aquarios: 'Aquários',
  teatros: 'Teatros',
  restaurantes_iconicos: 'Restaurantes Icônicos',
  mercados_tradicionais: 'Mercados Tradicionais',
  acontecimentos_historicos: 'Grandes Acontecimentos Históricos',
  // Legados preservados para exibição de partidas antigas
  monumentos_misteriosos: 'Monumentos Misteriosos',
  capitais_mundo: 'Capitais do Mundo',
  natureza_selvagem: 'Natureza Selvagem',
  bandeiras_culturas: 'Bandeiras e Culturas',
  vista_aerea: 'Vista Aérea',
  zoom_misterioso: 'Zoom Misterioso',
  passado_presente: 'Passado e Presente',
  ilhas_misteriosas: 'Ilhas Misteriosas',
  expedicao_polar: 'Expedição Polar',
  cumes_montanhas: 'Cumes & Cordilheiras',
  desertos_mundo: 'Desertos do Mundo',
  praias_paraisos: 'Praias & Litorais',
  florestas_selvas: 'Florestas & Selvas',
  mundo_noturno: 'Mundo Noturno',
  visao_fragmentada: 'Visão Fragmentada',
  cartografo_cego: 'Cartógrafo Cego',
  sem_fronteiras_pro: 'Planeta Sem Fronteiras',
  desafio_relampago: 'Desafio Relâmpago 20s',
  expedicao_cooperativa: 'Expedição Cooperativa',
  interclasses: 'Interclasses',
  desafio_diario: 'Desafio Diário',
}

export function buildGeoGuessMatchHistoryItem(
  row: any,
  actorAvatar?: PlayAvatarCompose | null
): UnifiedHistoryListItem {
  const gMode = String(row.mode || 'explorador_mundial')
  const modeLabel = GEOGUESS_MODE_LABELS[gMode] || 'Impacto - Geo'
  const finalRank = Math.max(1, Number(row.final_rank || (row.is_winner ? 1 : 2)))
  const isWinner = Boolean(row.is_winner) || finalRank === 1
  const totalScore = Math.max(0, Number(row.total_score || 0))
  const avgErrorKm = Math.max(0, Math.round(Number(row.avg_error_km || 0)))
  const rawBestErr = Number(row.best_error_km)
  const bestErrorKm =
    Number.isFinite(rawBestErr) && rawBestErr >= 0 ? Number(rawBestErr.toFixed(3)) : 0
  const countriesHit = Math.max(0, Number(row.countries_hit || 0))
  const perfectGuesses = Math.max(0, Number(row.perfect_guesses || 0))
  const moments = Array.isArray(row.moments) ? row.moments.map(String) : []
  const powersUsed = Array.isArray(row.powers_used) ? row.powers_used.map(String) : []
  const created = String(row.joined_at || row.finished_at || new Date().toISOString())
  const completed = String(row.finished_at || row.joined_at || created)

  const outcome: UnifiedHistoryOutcome = isWinner
    ? 'victory'
    : gMode === 'duelo_geografico'
      ? 'defeat'
      : 'completed'

  return {
    id: String(row.id || row.room_id || `geo-${created}`),
    gameId: 'geoguess',
    sourceType: 'geoguess',
    mode: gMode === 'duelo_geografico' ? '1v1' : 'classroom',
    title: `Impacto - Geo · ${modeLabel}`,
    theme: 'geografia',
    difficulty: 'medium',
    status: 'finished',
    outcome,
    createdAt: created,
    completedAt: completed,
    totalQuestions: 0,
    answeredCount: 0,
    correctCount: countriesHit,
    accuracyPct: 0,
    detailedScore: totalScore,
    avgTimeUsed: 0,
    maxStreak: 0,
    powersUsed: [],
    powersEnabled: true,
    allowedPowers: [],
    code: null,
    turmaNome: String(row.turma || ''),
    hostName: String(row.player_name || 'Explorador'),
    participantCount: 1,
    myRank: finalRank,
    myTurnDone: true,
    oppTurnDone: true,
    isChallenger: true,
    opponentName: null,
    opponentScore: null,
    opponentCorrect: null,
    opponentAvatar: null,
    myAvatar: (row.avatar_compose as PlayAvatarCompose) || actorAvatar || null,
    winners: isWinner
      ? [
          {
            playerId: String(row.player_id || ''),
            playerName: String(row.player_name || 'Explorador'),
            detailedScore: totalScore,
            correctCount: countriesHit,
            avatarCompose: (row.avatar_compose as PlayAvatarCompose) || actorAvatar || null,
          },
        ]
      : [],
    isDraw: false,
    teamSummary: null,
    hasDetailsAvailable: false,
    isStaffRoomView: false,
    avgRoomAccuracy: null,
    geoguessMeta: {
      geoMode: gMode,
      geoModeLabel: modeLabel,
      roomId: row.room_id ? String(row.room_id) : null,
      eliminatedRound: row.eliminated_round ?? null,
      avgErrorKm,
      bestErrorKm,
      countriesHit,
      perfectGuesses,
      finalRank,
      totalScore,
      durationSeconds: Number(row.duration_seconds || 0),
      xpAwarded: Number(row.xp_awarded || 0),
      coinsAwarded: Number(row.coins_awarded || 0),
      geoXpAwarded: Number(row.geo_xp_awarded || 0),
      moments,
      powersUsed,
    },
  }
}

export function buildGeoGuessPendingHistoryItem(
  pending: {
    id: string
    code?: string | null
    mode: string
    modeName?: string
    title?: string
    isSolo?: boolean
    hasLeft?: boolean
    leftReason?: string | null
    myScore?: number
    myRoundsCompleted?: number
    myEliminatedRound?: number | null
    aliveTotalCount?: number
    raceRemainingMs?: number | null
    createdAt?: string
    startedAt?: string | null
  },
  actor: { playerId: string; displayName: string; turma?: string },
  actorAvatar?: PlayAvatarCompose | null
): UnifiedHistoryListItem {
  const gMode = String(pending.mode || 'explorador_mundial')
  const modeLabel = GEOGUESS_MODE_LABELS[gMode] || pending.modeName || 'Impacto - Geo'
  const created = String(pending.startedAt || pending.createdAt || new Date().toISOString())
  const totalScore = Math.max(0, Number(pending.myScore || 0))
  return {
    id: `geo-pending-${pending.id}`,
    gameId: 'geoguess',
    sourceType: 'geoguess',
    mode: pending.isSolo ? 'solo' : gMode === 'duelo_geografico' ? '1v1' : 'classroom',
    title: `Impacto - Geo · ${modeLabel}`,
    theme: 'geografia',
    difficulty: 'medium',
    status: 'in_progress',
    outcome: 'in_progress',
    createdAt: created,
    completedAt: null,
    totalQuestions: 0,
    answeredCount: Number(pending.myRoundsCompleted || 0),
    correctCount: 0,
    accuracyPct: 0,
    detailedScore: totalScore,
    avgTimeUsed: 0,
    maxStreak: 0,
    powersUsed: [],
    powersEnabled: true,
    allowedPowers: [],
    code: pending.code || null,
    turmaNome: String(actor.turma || ''),
    hostName: String(actor.displayName || 'Explorador'),
    participantCount: Math.max(1, Number(pending.aliveTotalCount || 1)),
    myRank: null,
    myTurnDone: Boolean(pending.hasLeft),
    oppTurnDone: false,
    isChallenger: true,
    opponentName: null,
    opponentScore: null,
    opponentCorrect: null,
    opponentAvatar: null,
    myAvatar: actorAvatar || null,
    winners: [],
    isDraw: false,
    teamSummary: null,
    hasDetailsAvailable: false,
    isStaffRoomView: false,
    avgRoomAccuracy: null,
    geoguessMeta: {
      geoMode: gMode,
      geoModeLabel: modeLabel,
      roomId: pending.id,
      isPendingSettlement: true,
      leftEarly: Boolean(pending.hasLeft),
      leftReason: pending.leftReason || null,
      eliminatedRound: pending.myEliminatedRound ?? null,
      aliveTotalCount: Number(pending.aliveTotalCount || 0),
      raceRemainingMs: pending.raceRemainingMs ?? null,
      avgErrorKm: 0,
      bestErrorKm: 0,
      countriesHit: 0,
      perfectGuesses: 0,
      finalRank: 1,
      totalScore,
      durationSeconds: 0,
      xpAwarded: 0,
      coinsAwarded: 0,
      geoXpAwarded: 0,
      moments: [],
      powersUsed: [],
    },
  }
}

export function computeGeoGuessDetailedStats(
  geoItems: UnifiedHistoryListItem[],
  snapshot?: {
    matchesPlayed?: number
    wins?: number
    losses?: number
    bestScore?: number
    extraStats?: Record<string, any>
  } | null
): GeoGuessDetailedStats {
  const modeMap = new Map<string, GeoGuessModeStatItem>()
  let itemWins = 0
  let bestScoreFromItems = 0
  let sumErr = 0
  let bestErrFromItems: number | null = null
  let sumCountries = 0
  let sumPerfects = 0

  let completedCount = 0
  for (const item of geoItems) {
    if (item.outcome === 'in_progress') continue
    const m = item.geoguessMeta
    if (!m) continue
    completedCount += 1
    const won = item.outcome === 'victory' || m.finalRank === 1
    if (won) itemWins += 1
    if (m.totalScore > bestScoreFromItems) bestScoreFromItems = m.totalScore
    sumErr += m.avgErrorKm
    const hasValidBestErr = m.bestErrorKm > 0 || m.perfectGuesses > 0 || m.totalScore > 0
    if (hasValidBestErr && (bestErrFromItems === null || m.bestErrorKm < bestErrFromItems)) {
      bestErrFromItems = m.bestErrorKm
    }
    sumCountries += m.countriesHit
    sumPerfects += m.perfectGuesses

    const ex = modeMap.get(m.geoMode) || {
      mode: m.geoMode,
      label: m.geoModeLabel,
      matches: 0,
      wins: 0,
      bestScore: 0,
      countriesHit: 0,
    }
    ex.matches += 1
    if (won) ex.wins += 1
    if (m.totalScore > ex.bestScore) ex.bestScore = m.totalScore
    ex.countriesHit += m.countriesHit
    modeMap.set(m.geoMode, ex)
  }

  const matchesPlayed = Math.max(completedCount, Number(snapshot?.matchesPlayed || 0))
  const wins = Math.max(itemWins, Number(snapshot?.wins || 0))
  const losses = Math.max(0, matchesPlayed - wins, Number(snapshot?.losses || 0))
  const winRatePct = matchesPlayed > 0 ? Math.round((wins / matchesPlayed) * 100) : 0
  const extra = snapshot?.extraStats || {}
  const avgErrorKm =
    completedCount > 0
      ? Math.round(sumErr / completedCount)
      : Number(extra.avgErrorKm || 0)
  const hasValidExtraBestErr =
    typeof extra.bestErrorKm === 'number' &&
    extra.bestErrorKm >= 0 &&
    (extra.bestErrorKm > 0 ||
      Number(extra.perfectGuesses || 0) > 0 ||
      (bestErrFromItems !== null && bestErrFromItems === 0))
  const bestErrorKm = hasValidExtraBestErr
    ? bestErrFromItems === null
      ? extra.bestErrorKm
      : Math.min(bestErrFromItems, extra.bestErrorKm)
    : bestErrFromItems

  return {
    matchesPlayed,
    wins,
    losses,
    winRatePct,
    countriesCount: Math.max(sumCountries > 0 ? 1 : 0, Number(extra.countriesCount || 0)),
    monumentsCount: Number(extra.monumentsCount || 0),
    perfectGuesses: Math.max(sumPerfects, Number(extra.perfectGuesses || 0)),
    bestScore: Math.max(bestScoreFromItems, Number(snapshot?.bestScore || 0)),
    avgErrorKm,
    bestErrorKm,
    geoXp: Number(extra.geoXp || 0),
    completedContinents: Array.isArray(extra.completedContinents) ? extra.completedContinents : [],
    modeBreakdown: Array.from(modeMap.values()).sort(
      (a, b) => b.matches - a.matches || b.bestScore - a.bestScore
    ),
  }
}

export function computeUnifiedHistoryStats(items: UnifiedHistoryListItem[]): UnifiedHistoryStats {
  const modes: UnifiedHistoryMode[] = ['solo', 'challenge', '1v1', '2v2', 'classroom']
  const modeBreakdown = {} as Record<UnifiedHistoryMode, UnifiedModeStat>
  for (const m of modes) {
    modeBreakdown[m] = {
      mode: m,
      count: 0,
      completedCount: 0,
      winsCount: 0,
      accuracyPct: 0,
      totalScore: 0,
      bestScore: 0,
    }
  }

  const themeMap = new Map<
    PlayTheme,
    { count: number; correctCount: number; answeredCount: number; bestScore: number }
  >()
  const powerCounts = new Map<PlayPowerType, number>()
  const modeCorrectAcc = new Map<UnifiedHistoryMode, { correct: number; answered: number }>()

  let participatedMatches = 0
  let completedMatches = 0
  let inProgressMatches = 0
  let winsCount = 0
  let drawsCount = 0
  let lossesCount = 0
  let totalQuestionsAnswered = 0
  let totalCorrect = 0
  let totalDetailedScore = 0
  let bestScore = 0
  let bestStreak = 0
  let timeSum = 0
  let timeCount = 0

  for (const item of items) {
    if (item.gameId === 'snake' || item.gameId === 'geoguess') continue
    const mb = modeBreakdown[item.mode]
    mb.count += 1
    if (item.outcome === 'in_progress') {
      inProgressMatches += 1
    } else if (item.outcome !== 'declined') {
      completedMatches += 1
      mb.completedCount += 1
    }

    const isPlayed = !item.isStaffRoomView && (item.answeredCount > 0 || item.outcome !== 'in_progress')
    if (isPlayed && item.outcome !== 'declined') {
      participatedMatches += 1
      if (item.outcome === 'victory') {
        winsCount += 1
        mb.winsCount += 1
      } else if (item.outcome === 'draw') {
        drawsCount += 1
      } else if (item.outcome === 'defeat' || item.outcome === 'forfeit') {
        lossesCount += 1
      }

      if (item.answeredCount > 0) {
        totalQuestionsAnswered += item.answeredCount
        totalCorrect += item.correctCount
        const mc = modeCorrectAcc.get(item.mode) || { correct: 0, answered: 0 }
        mc.correct += item.correctCount
        mc.answered += item.answeredCount
        modeCorrectAcc.set(item.mode, mc)

        const tm = themeMap.get(item.theme) || {
          count: 0,
          correctCount: 0,
          answeredCount: 0,
          bestScore: 0,
        }
        tm.count += 1
        tm.correctCount += item.correctCount
        tm.answeredCount += item.answeredCount
        if (item.detailedScore > tm.bestScore) tm.bestScore = item.detailedScore
        themeMap.set(item.theme, tm)
      }

      totalDetailedScore += item.detailedScore
      mb.totalScore += item.detailedScore
      if (item.detailedScore > mb.bestScore) mb.bestScore = item.detailedScore
      if (item.detailedScore > bestScore) bestScore = item.detailedScore
      if (item.maxStreak > bestStreak) bestStreak = item.maxStreak
      if (item.avgTimeUsed > 0) {
        timeSum += item.avgTimeUsed
        timeCount += 1
      }

      for (const p of item.powersUsed) {
        powerCounts.set(p, (powerCounts.get(p) || 0) + 1)
      }
    } else if (item.isStaffRoomView) {
      // Para professor/admin que apenas hospedou salas sem responder como jogador
      const mc = modeCorrectAcc.get(item.mode) || { correct: 0, answered: 0 }
      const roomAcc = item.avgRoomAccuracy ?? 0
      mc.correct += roomAcc
      mc.answered += 100
      modeCorrectAcc.set(item.mode, mc)
    }
  }

  for (const m of modes) {
    const mc = modeCorrectAcc.get(m)
    modeBreakdown[m].accuracyPct =
      mc && mc.answered > 0 ? Math.min(100, Math.round((mc.correct / mc.answered) * 100)) : 0
  }

  const competitivePlayed = winsCount + drawsCount + lossesCount
  const winRatePct =
    competitivePlayed > 0 ? Math.round((winsCount / competitivePlayed) * 100) : 0

  const overallAccuracyPct =
    totalQuestionsAnswered > 0
      ? Math.min(100, Math.round((totalCorrect / totalQuestionsAnswered) * 100))
      : 0

  const avgTimeUsed = timeCount > 0 ? Number((timeSum / timeCount).toFixed(1)) : 0

  const themeBreakdown: UnifiedThemeStat[] = Array.from(themeMap.entries())
    .map(([theme, t]) => ({
      theme,
      count: t.count,
      correctCount: t.correctCount,
      answeredCount: t.answeredCount,
      accuracyPct:
        t.answeredCount > 0 ? Math.min(100, Math.round((t.correctCount / t.answeredCount) * 100)) : 0,
      bestScore: t.bestScore,
    }))
    .sort((a, b) => b.accuracyPct - a.accuracyPct || b.count - a.count)

  const powersUsage: UnifiedPowerStat[] = Array.from(powerCounts.entries())
    .map(([power, count]) => ({ power, count }))
    .sort((a, b) => b.count - a.count)

  const recentTrend: UnifiedTrendPoint[] = items
    .filter(i => i.outcome !== 'in_progress' && i.outcome !== 'declined' && i.answeredCount > 0)
    .slice(0, 12)
    .reverse()
    .map(i => ({
      id: i.id,
      sourceType: i.sourceType,
      mode: i.mode,
      theme: i.theme,
      label: getThemeLabel(i.theme),
      accuracyPct: i.accuracyPct,
      score: i.detailedScore,
      outcome: i.outcome,
      date: i.completedAt || i.createdAt,
    }))

  const quizMatchesCount = items.filter(i => i.gameId !== 'snake' && i.gameId !== 'geoguess').length

  return {
    totalMatches: quizMatchesCount,
    participatedMatches,
    completedMatches,
    inProgressMatches,
    winsCount,
    drawsCount,
    lossesCount,
    winRatePct,
    totalQuestionsAnswered,
    totalCorrect,
    overallAccuracyPct,
    totalDetailedScore,
    bestScore,
    bestStreak,
    avgTimeUsed,
    modeBreakdown,
    themeBreakdown,
    powersUsage,
    recentTrend,
  }
}

export function buildUnifiedDuelDetail(params: {
  duel: any
  questions: any[]
  actorPlayerId: string
  powerConfig: MatchPowerConfig
  profileMap?: Map<string, RoomParticipantProfileMeta>
}): UnifiedDuelDetail | null {
  const { duel, questions, actorPlayerId, powerConfig, profileMap = new Map() } = params
  if (!duel) return null

  const isSolo = duel.mode === 'solo'
  const isChallenger = isSolo || String(duel.challenger_id) === String(actorPlayerId)
  const isCompleted = duel.status === 'completed'

  // Anti-cheat: nunca expõe gabarito/alternativas/explicação se o duelo ou solo não foi concluído
  if (!isCompleted) {
    return null
  }

  const totalQuestions = Math.max(1, Number(duel.question_count || questions.length || 5))
  const myId = isChallenger ? String(duel.challenger_id || '') : String(duel.challenged_id || '')
  const myName = String((isChallenger ? duel.challenger_name : duel.challenged_name) || 'Você')
  const oppId = isSolo ? '' : isChallenger ? String(duel.challenged_id || '') : String(duel.challenger_id || '')
  const oppName = isSolo ? '' : String((isChallenger ? duel.challenged_name : duel.challenger_name) || 'Rival')

  const myAnsRaw = isChallenger ? duel.challenger_answer_data : duel.challenged_answer_data
  const oppAnsRaw = isSolo ? [] : isChallenger ? duel.challenged_answer_data : duel.challenger_answer_data

  const myStats = summarizeDuelAnswers(
    myAnsRaw,
    totalQuestions,
    isChallenger ? duel.challenger_score : duel.challenged_score
  )
  const oppStats = isSolo
    ? null
    : summarizeDuelAnswers(
        oppAnsRaw,
        totalQuestions,
        isChallenger ? duel.challenged_score : duel.challenger_score
      )

  const myScore = Number(
    isChallenger ? duel.challenger_detailed_score || 0 : duel.challenged_detailed_score || 0
  )
  const oppScore = isSolo
    ? 0
    : Number(isChallenger ? duel.challenged_detailed_score || 0 : duel.challenger_detailed_score || 0)

  const myProf = profileMap.get(myId)
  const oppProf = oppId ? profileMap.get(oppId) : undefined

  const outcome: UnifiedHistoryOutcome = isSolo
    ? 'completed'
    : duel.winner_id === actorPlayerId
      ? 'victory'
      : duel.winner_id === 'draw'
        ? 'draw'
        : 'defeat'

  const mySide: UnifiedDuelSideSummary = {
    playerId: myId,
    playerName: myName,
    level: myProf?.level || 1,
    duelWins: myProf?.duelWins || 0,
    turma: myProf?.turma || '',
    serie: myProf?.serie || '',
    avatarCompose: myProf?.avatarCompose || null,
    correctCount: myStats.correctCount,
    answeredCount: myStats.answeredCount,
    detailedScore: myScore,
    accuracyPct: myStats.accuracyPct,
    avgTimeUsed: myStats.avgTimeUsed,
    maxStreak: myStats.maxStreak,
    totalSpeedBonus: myStats.totalSpeedBonus,
    totalStreakBonus: myStats.totalStreakBonus,
    powersUsed: myStats.powersUsed,
    shieldsActivated: myStats.shieldsActivated,
    turnCompleted: true,
    isWinner: !isSolo && duel.winner_id === myId,
    isCurrentPlayer: true,
  }

  const opponentSide: UnifiedDuelSideSummary | null =
    isSolo || !oppStats
      ? null
      : {
          playerId: oppId,
          playerName: oppName,
          level: oppProf?.level || 1,
          duelWins: oppProf?.duelWins || 0,
          turma: oppProf?.turma || '',
          serie: oppProf?.serie || '',
          avatarCompose: oppProf?.avatarCompose || null,
          correctCount: oppStats.correctCount,
          answeredCount: oppStats.answeredCount,
          detailedScore: oppScore,
          accuracyPct: oppStats.accuracyPct,
          avgTimeUsed: oppStats.avgTimeUsed,
          maxStreak: oppStats.maxStreak,
          totalSpeedBonus: oppStats.totalSpeedBonus,
          totalStreakBonus: oppStats.totalStreakBonus,
          powersUsed: oppStats.powersUsed,
          shieldsActivated: oppStats.shieldsActivated,
          turnCompleted: true,
          isWinner: duel.winner_id === oppId,
          isCurrentPlayer: false,
        }

  const myAnsMap = new Map<string, PlayAnswerData>(
    myStats.questionAnswers.map(a => [String(a.questionId), a])
  )
  const oppAnsMap = new Map<string, PlayAnswerData>(
    (oppStats?.questionAnswers || []).map(a => [String(a.questionId), a])
  )

  const usedQuestionIds = new Set<string>([
    ...Array.from(myAnsMap.keys()),
    ...Array.from(oppAnsMap.keys()),
  ])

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

  const mapAnswer = (
    ans: PlayAnswerData | undefined,
    pid: string,
    pname: string,
    optionTextById: Map<string, string>
  ): UnifiedDuelSideAnswer | null => {
    if (!ans) {
      return {
        playerId: pid,
        playerName: pname,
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
    }
    const isTimeout = ans.selectedOptionId === 'timeout_skip'
    const selId = isTimeout ? null : String(ans.selectedOptionId || '')
    return {
      playerId: pid,
      playerName: pname,
      selectedOptionId: selId,
      selectedOptionText: selId ? optionTextById.get(selId) ?? null : null,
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

  const questionReports: UnifiedDuelQuestionReport[] = combinedQs.map(({ q, order, isReserveSwap }) => {
    const qId = String(q.id)
    const { options: rawOpts, questionImages } = unpackOptionsAndQuestionImages(
      q.options,
      q.question_images
    )
    const optionTextById = new Map<string, string>(
      rawOpts.map(o => [String(o.id), String(o.text || (o.imageUrl ? '[Imagem]' : ''))])
    )
    const correctOpt = rawOpts.find(o => Boolean(o.isCorrect)) || null

    return {
      id: qId,
      order,
      isReserveSwap,
      questionText: String(q.question_text || ''),
      questionImages,
      options: rawOpts.map(o => ({
        id: String(o.id),
        text: String(o.text || ''),
        ...(o.imageUrl ? { imageUrl: o.imageUrl } : {}),
        isCorrect: Boolean(o.isCorrect),
      })),
      correctOptionId: correctOpt ? String(correctOpt.id) : null,
      correctOptionText: correctOpt ? String(correctOpt.text || '') : '',
      hint: String(q.hint || ''),
      explanation: String(q.explanation || ''),
      myAnswer: mapAnswer(myAnsMap.get(qId), myId, myName, optionTextById),
      opponentAnswer: isSolo ? null : mapAnswer(oppAnsMap.get(qId), oppId, oppName, optionTextById),
    }
  })

  return {
    duel: {
      id: String(duel.id),
      mode: isSolo ? 'solo' : 'challenge',
      theme: (duel.theme || 'aleatorio') as PlayTheme,
      difficulty: (duel.difficulty || 'medium') as PlayDifficulty,
      questionCount: totalQuestions,
      status: String(duel.status || 'completed'),
      outcome,
      winnerId: duel.winner_id ? String(duel.winner_id) : null,
      createdAt: String(duel.created_at || ''),
      completedAt: duel.completed_at ? String(duel.completed_at) : null,
      powersEnabled: powerConfig.powersEnabled,
      allowedPowers: powerConfig.allowedPowers,
    },
    isCompleted: true,
    mySide,
    opponentSide,
    questions: questionReports,
  }
}
