export const MAX_LEVEL = 100

export function getXPForLevel(level: number): number {
  if (level <= 1) return 0
  if (level > MAX_LEVEL) return getXPForLevel(MAX_LEVEL)
  return Math.round(100 * (level - 1) + 35 * Math.pow(level - 1, 2))
}

export function calculateLevel(xp: number): number {
  if (xp <= 0) return 1
  let level = 1
  while (getXPForLevel(level + 1) <= xp) {
    level++
    if (level >= MAX_LEVEL) break
  }
  return level
}

export function getLevelProgress(xp: number) {
  const currentLevel = calculateLevel(xp)
  const xpForCurrentLevel = getXPForLevel(currentLevel)
  const xpForNextLevel = getXPForLevel(currentLevel + 1)
  const progressXP = Math.max(0, xp - xpForCurrentLevel)
  const totalNeededForNext = Math.max(1, xpForNextLevel - xpForCurrentLevel)
  const percentage = Math.min(Math.round((progressXP / totalNeededForNext) * 100), 100)

  return {
    level: currentLevel,
    xpInLevel: progressXP,
    xpNextLevel: totalNeededForNext,
    totalXPNext: xpForNextLevel,
    percentage,
  }
}

export const STREAK_BONUSES: { minDays: number; xp: number; coins: number; label: string }[] = [
  { minDays: 30, xp: 360, coins: 180, label: '🏆 Mestre da Consistência' },
  { minDays: 14, xp: 240, coins: 120, label: '💎 Duas Semanas Invicto' },
  { minDays: 7, xp: 150, coins: 75, label: '🔥 Uma Semana Consecutiva' },
  { minDays: 3, xp: 76, coins: 36, label: '⚡ Sequência em Alta' },
  { minDays: 1, xp: 20, coins: 10, label: '🌱 Mantendo o Ritmo' },
]

export function getStreakBonus(streak: number) {
  for (const tier of STREAK_BONUSES) {
    if (streak >= tier.minDays) return tier
  }
  return null
}

const PLAY_TIMEZONE = 'America/Sao_Paulo'

/**
 * Returns YYYY-MM-DD in America/Sao_Paulo timezone so daily missions,
 * solo daily caps, and streaks align with Brazilian school days.
 */
export function getBrasiliaDateParts(dateInput: Date | string = new Date()): {
  year: number
  month: number
  day: number
  dateKey: string
} {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
  const safeDate = isNaN(d.getTime()) ? new Date() : d
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone: PLAY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(safeDate)
  const [yStr, mStr, dStr] = formatted.split('-')
  return {
    year: Number(yStr),
    month: Number(mStr),
    day: Number(dStr),
    dateKey: formatted,
  }
}

export function getBrasiliaDateKey(dateInput: Date | string = new Date()): string {
  return getBrasiliaDateParts(dateInput).dateKey
}

export function getPeriodKey(type: string, dateInput: Date | string = new Date()): string {
  const { year, month, day, dateKey } = getBrasiliaDateParts(dateInput)
  if (type === 'daily') {
    return dateKey
  }
  if (type === 'weekly') {
    const startUtc = Date.UTC(year, 0, 1)
    const targetUtc = Date.UTC(year, month - 1, day)
    const startDay = new Date(startUtc).getUTCDay()
    const days = Math.floor((targetUtc - startUtc) / 86400000)
    const week = Math.ceil((days + startDay + 1) / 7)
    return `${year}-W${String(week).padStart(2, '0')}`
  }
  return 'all'
}

export function calculateNewStreak(currentStreak: number, lastStudyDateStr?: string | null): number {
  if (!lastStudyDateStr) return 1
  const nowParts = getBrasiliaDateParts(new Date())
  const lastParts = getBrasiliaDateParts(lastStudyDateStr)
  const d1 = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day)
  const d2 = Date.UTC(lastParts.year, lastParts.month - 1, lastParts.day)
  const diffDays = Math.round((d1 - d2) / 86400000)

  if (diffDays === 0) return Math.max(1, currentStreak)
  if (diffDays === 1) return currentStreak + 1
  return 1
}

export interface DuelRewards {
  winXP: number
  loseXP: number
  drawXP: number
  winCoins: number
  loseCoins: number
  drawCoins: number
  xpPerCorrect: number
  coinsPerCorrect: number
}

const DIFFICULTY_BONUSES: Record<string, { xp: number; coins: number }> = {
  easy: { xp: 28, coins: 12 },
  medium: { xp: 58, coins: 27 },
  hard: { xp: 117, coins: 55 },
}

const QUESTION_COUNT_BONUSES: Record<number, { xp: number; coins: number }> = {
  5: { xp: 0, coins: 0 },
  8: { xp: 28, coins: 12 },
  10: { xp: 58, coins: 23 },
}

const BASE = {
  winXP: 156,
  loseXP: 49,
  drawXP: 88,
  winCoins: 35,
  loseCoins: 16,
  drawCoins: 23,
  xpPerCorrect: 35,
  coinsPerCorrect: 6,
}

export function calcDuelRewards(difficulty: string, questionCount: number): DuelRewards {
  const diff = DIFFICULTY_BONUSES[difficulty] ?? DIFFICULTY_BONUSES.medium
  const qBonus = QUESTION_COUNT_BONUSES[questionCount] ?? QUESTION_COUNT_BONUSES[5]

  return {
    winXP: BASE.winXP + diff.xp + qBonus.xp,
    loseXP: BASE.loseXP + Math.floor(diff.xp / 4),
    drawXP: BASE.drawXP + Math.floor(diff.xp / 2),
    winCoins: BASE.winCoins + diff.coins + qBonus.coins,
    loseCoins: BASE.loseCoins,
    drawCoins: BASE.drawCoins + Math.floor(diff.coins / 3),
    xpPerCorrect: BASE.xpPerCorrect,
    coinsPerCorrect: BASE.coinsPerCorrect,
  }
}

export const PLAY_REWARDS = {
  FIRST_LOGIN_COINS: 200,
  SOLO_DAILY_LIMIT: 10,
  SOLO_COMPLETE_XP: 50,
  SOLO_COMPLETE_COINS: 14,
  SOLO_XP_PER_CORRECT: 20,
  SOLO_COINS_PER_CORRECT: 4,
  SOLO_PERFECT_BONUS_XP: 60,
  SOLO_PERFECT_BONUS_COINS: 18,
  SOLO_POST_LIMIT_XP: 10,
  SOLO_POST_LIMIT_COINS: 2,
} as const
