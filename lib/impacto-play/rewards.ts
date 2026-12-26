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

export function calculateNewStreak(currentStreak: number, lastStudyDateStr?: string | null): number {
  if (!lastStudyDateStr) return 1
  const now = new Date()
  const lastDate = new Date(lastStudyDateStr)
  const d1 = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const d2 = new Date(lastDate.getFullYear(), lastDate.getMonth(), lastDate.getDate())
  const diffDays = Math.round((d1.getTime() - d2.getTime()) / 86400000)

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
  SOLO_DAILY_LIMIT: 15,
  SOLO_COMPLETE_XP: 65,
  SOLO_COMPLETE_COINS: 18,
  SOLO_XP_PER_CORRECT: 22,
  SOLO_COINS_PER_CORRECT: 4,
  SOLO_PERFECT_BONUS_XP: 90,
  SOLO_PERFECT_BONUS_COINS: 25,
  SOLO_POST_LIMIT_XP: 10,
  SOLO_POST_LIMIT_COINS: 2,
} as const
