import crypto from 'node:crypto'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { applyRewardMultiplier, getEffectiveRewardMultipliers } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { evaluateCrateTier } from '@/lib/impacto-play/rewardCrate'
import { resolveOrRollCrateDrop } from '@/lib/impacto-play/rewardCrateServer'
import { awardPlayProgress, getPeriodKey } from '@/lib/impacto-play/serverAuth'
import {
  getActiveMissionIdSetForPeriod,
  getCachedMissionsCatalog,
} from '@/lib/impacto-play/achievementsEngine'
import {
  ALL_SNAKE_SKILL_COMBO_IDS,
  DEFAULT_SNAKE_COSMETICS,
  SNAKE_MODES,
  type SnakeCosmeticsSelection,
  type SnakeGameMode,
  type SnakeMatchResultSummary,
  type SnakePowerId,
  type SnakeSkillComboId,
} from './types'

const SNAKE_TOKEN_SECRET =
  process.env.SUPABASE_SERVICE_ROLE_KEY?.slice(0, 32) ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.slice(0, 32) ||
  'impacto-snake-dev-secret-key'

export function createSnakeSessionToken(params: {
  playerId: string
  roomId: string
  mode: SnakeGameMode
  issuedAt: number
}): string {
  const payload = `${params.playerId}:${params.roomId}:${params.mode}:${params.issuedAt}`
  const sig = crypto.createHmac('sha256', SNAKE_TOKEN_SECRET).update(payload).digest('hex').slice(0, 24)
  return `${payload}:${sig}`
}

export function verifySnakeSessionToken(
  token: string,
  expectedPlayerId: string
): { valid: boolean; roomId: string; mode: SnakeGameMode; issuedAt: number } | null {
  const parts = String(token || '').split(':')
  if (parts.length !== 5) return null
  const [playerId, roomId, mode, issuedAtStr, sig] = parts
  if (playerId !== expectedPlayerId) return null
  const issuedAt = Number(issuedAtStr)
  if (!Number.isFinite(issuedAt)) return null
  const payload = `${playerId}:${roomId}:${mode}:${issuedAt}`
  const expectedSig = crypto
    .createHmac('sha256', SNAKE_TOKEN_SECRET)
    .update(payload)
    .digest('hex')
    .slice(0, 24)
  if (sig !== expectedSig) return null
  if (!SNAKE_MODES.some(m => m.id === mode)) return null
  return { valid: true, roomId, mode: mode as SnakeGameMode, issuedAt }
}

export interface PlayerSnakeStatsSnapshot {
  matchesPlayed: number
  wins: number
  losses: number
  xpEarned: number
  coinsEarned: number
  eliminationsTotal: number
  bestEliminationsMatch: number
  bestScore: number
  bestMass: number
  bestWidthScale: number
  powersUsedTotal: number
  megaCoresEaten: number
  gemsEaten: number
  playTimeSeconds: number
  extraStats: Record<string, any>
}

export function createEmptySnakeStats(): PlayerSnakeStatsSnapshot {
  return {
    matchesPlayed: 0,
    wins: 0,
    losses: 0,
    xpEarned: 0,
    coinsEarned: 0,
    eliminationsTotal: 0,
    bestEliminationsMatch: 0,
    bestScore: 0,
    bestMass: 0,
    bestWidthScale: 1,
    powersUsedTotal: 0,
    megaCoresEaten: 0,
    gemsEaten: 0,
    playTimeSeconds: 0,
    extraStats: {},
  }
}

export async function getPlayerSnakeStats(sb: any, playerId: string): Promise<PlayerSnakeStatsSnapshot> {
  try {
    const { data, error } = await sb
      .from('play_player_game_stats')
      .select('*')
      .eq('player_id', playerId)
      .eq('game_id', 'snake')
      .maybeSingle()

    if (!error && data) {
      return {
        matchesPlayed: Number(data.matches_played || 0),
        wins: Number(data.wins || 0),
        losses: Number(data.losses || 0),
        xpEarned: Number(data.xp_earned || 0),
        coinsEarned: Number(data.coins_earned || 0),
        eliminationsTotal: Number(data.eliminations_total || 0),
        bestEliminationsMatch: Number(data.best_eliminations_match || 0),
        bestScore: Number(data.best_score || 0),
        bestMass: Number(data.best_mass || 0),
        bestWidthScale: Number(data.best_width_scale || 1),
        powersUsedTotal: Number(data.powers_used_total || 0),
        megaCoresEaten: Number(data.mega_cores_eaten || 0),
        gemsEaten: Number(data.gems_eaten || 0),
        playTimeSeconds: Number(data.play_time_seconds || 0),
        extraStats: (data.extra_stats && typeof data.extra_stats === 'object' ? data.extra_stats : {}) as Record<
          string,
          any
        >,
      }
    }
  } catch {
    // fallback below
  }

  try {
    const { data: cfgRow } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', `snake_player_stats_${playerId}`)
      .maybeSingle()
    if (cfgRow?.valor) {
      const parsed = typeof cfgRow.valor === 'string' ? JSON.parse(cfgRow.valor) : cfgRow.valor
      const s = parsed?.stats
      if (s) {
        return {
          matchesPlayed: Number(s.matches_played || 0),
          wins: Number(s.wins || 0),
          losses: Number(s.losses || 0),
          xpEarned: Number(s.xp_earned || 0),
          coinsEarned: Number(s.coins_earned || 0),
          eliminationsTotal: Number(s.eliminations_total || 0),
          bestEliminationsMatch: Number(s.best_eliminations_match || 0),
          bestScore: Number(s.best_score || 0),
          bestMass: Number(s.best_mass || 0),
          bestWidthScale: Number(s.best_width_scale || 1),
          powersUsedTotal: Number(s.powers_used_total || 0),
          megaCoresEaten: Number(s.mega_cores_eaten || 0),
          gemsEaten: Number(s.gems_eaten || 0),
          playTimeSeconds: Number(s.play_time_seconds || 0),
          extraStats: (s.extra_stats && typeof s.extra_stats === 'object' ? s.extra_stats : {}) as Record<string, any>,
        }
      }
    }
  } catch {
    // ignore fallback errors
  }

  return createEmptySnakeStats()
}

export async function loadAllSnakeStatsMap(sb: any): Promise<Map<string, PlayerSnakeStatsSnapshot>> {
  const map = new Map<string, PlayerSnakeStatsSnapshot>()
  try {
    const { data, error } = await sb
      .from('play_player_game_stats')
      .select('*')
      .eq('game_id', 'snake')
      .limit(1000)

    if (!error && Array.isArray(data)) {
      for (const row of data) {
        if (!row?.player_id) continue
        map.set(String(row.player_id), {
          matchesPlayed: Number(row.matches_played || 0),
          wins: Number(row.wins || 0),
          losses: Number(row.losses || 0),
          xpEarned: Number(row.xp_earned || 0),
          coinsEarned: Number(row.coins_earned || 0),
          eliminationsTotal: Number(row.eliminations_total || 0),
          bestEliminationsMatch: Number(row.best_eliminations_match || 0),
          bestScore: Number(row.best_score || 0),
          bestMass: Number(row.best_mass || 0),
          bestWidthScale: Number(row.best_width_scale || 1),
          powersUsedTotal: Number(row.powers_used_total || 0),
          megaCoresEaten: Number(row.mega_cores_eaten || 0),
          gemsEaten: Number(row.gems_eaten || 0),
          playTimeSeconds: Number(row.play_time_seconds || 0),
          extraStats: (row.extra_stats && typeof row.extra_stats === 'object' ? row.extra_stats : {}) as Record<string, any>,
        })
      }
    }
  } catch {
    // table may not exist yet
  }

  try {
    const { data: cfgRows } = await sb
      .from('configuracoes')
      .select('chave, valor')
      .like('chave', 'snake_player_stats_%')
      .limit(1000)
    for (const r of cfgRows || []) {
      const pid = String(r.chave || '').replace('snake_player_stats_', '')
      if (!pid || map.has(pid)) continue
      const parsed = typeof r.valor === 'string' ? JSON.parse(r.valor) : r.valor
      const s = parsed?.stats
      if (!s) continue
      map.set(pid, {
        matchesPlayed: Number(s.matches_played || 0),
        wins: Number(s.wins || 0),
        losses: Number(s.losses || 0),
        xpEarned: Number(s.xp_earned || 0),
        coinsEarned: Number(s.coins_earned || 0),
        eliminationsTotal: Number(s.eliminations_total || 0),
        bestEliminationsMatch: Number(s.best_eliminations_match || 0),
        bestScore: Number(s.best_score || 0),
        bestMass: Number(s.best_mass || 0),
        bestWidthScale: Number(s.best_width_scale || 1),
        powersUsedTotal: Number(s.powers_used_total || 0),
        megaCoresEaten: Number(s.mega_cores_eaten || 0),
        gemsEaten: Number(s.gems_eaten || 0),
        playTimeSeconds: Number(s.play_time_seconds || 0),
        extraStats: (s.extra_stats && typeof s.extra_stats === 'object' ? s.extra_stats : {}) as Record<string, any>,
      })
    }
  } catch {
    // ignore fallback errors
  }

  return map
}

export async function loadSnakeRecentMatchesSafe(sb: any, playerId: string | null, limit = 80): Promise<any[]> {
  try {
    let q = sb
      .from('play_snake_match_players')
      .select('*')
      .order('joined_at', { ascending: false })
      .limit(limit)
    if (playerId) q = q.eq('player_id', playerId)
    const { data, error } = await q
    if (!error && Array.isArray(data) && data.length > 0) return data
  } catch {
    // fallback below
  }

  try {
    if (playerId) {
      const { data: cfgRow } = await sb
        .from('configuracoes')
        .select('valor')
        .eq('chave', `snake_player_stats_${playerId}`)
        .maybeSingle()
      if (cfgRow?.valor) {
        const parsed = typeof cfgRow.valor === 'string' ? JSON.parse(cfgRow.valor) : cfgRow.valor
        if (Array.isArray(parsed?.recentMatches)) return parsed.recentMatches.slice(0, limit)
      }
    } else {
      const { data: cfgRows } = await sb
        .from('configuracoes')
        .select('valor')
        .like('chave', 'snake_player_stats_%')
        .limit(120)
      const combined: any[] = []
      for (const r of cfgRows || []) {
        const parsed = typeof r.valor === 'string' ? JSON.parse(r.valor) : r.valor
        if (Array.isArray(parsed?.recentMatches)) combined.push(...parsed.recentMatches)
      }
      return combined
        .sort((a, b) => new Date(b.joined_at || b.finished_at || 0).getTime() - new Date(a.joined_at || a.finished_at || 0).getTime())
        .slice(0, limit)
    }
  } catch {
    // ignore
  }
  return []
}

export async function loadSnakeCosmeticsSafe(sb: any, playerId: string, profile?: any): Promise<{
  cosmetics: SnakeCosmeticsSelection
  unlockedCosmetics: string[]
}> {
  const fromProfile = extractSnakeCosmeticsFromProfile(profile)
  if (
    profile?.selected_snake_skin_id ||
    profile?.selected_snake_head_id ||
    Array.isArray(profile?.snake_unlocked_cosmetics)
  ) {
    return fromProfile
  }

  try {
    const { data: cfgRow } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', `snake_cosmetics_${playerId}`)
      .maybeSingle()
    if (cfgRow?.valor) {
      const parsed = typeof cfgRow.valor === 'string' ? JSON.parse(cfgRow.valor) : cfgRow.valor
      return {
        cosmetics: {
          skinId: String(parsed?.cosmetics?.skinId || fromProfile.cosmetics.skinId),
          headId: (parsed?.cosmetics?.headId || fromProfile.cosmetics.headId) as any,
          hatId: (parsed?.cosmetics?.hatId || fromProfile.cosmetics.hatId) as any,
          trailId: (parsed?.cosmetics?.trailId || fromProfile.cosmetics.trailId) as any,
        },
        unlockedCosmetics: Array.isArray(parsed?.unlockedCosmetics)
          ? Array.from(new Set([...fromProfile.unlockedCosmetics, ...parsed.unlockedCosmetics.map(String)]))
          : fromProfile.unlockedCosmetics,
      }
    }
  } catch {
    // ignore
  }
  return fromProfile
}

export function extractSnakeCosmeticsFromProfile(profile: any): {
  cosmetics: SnakeCosmeticsSelection
  unlockedCosmetics: string[]
} {
  const unlocked = Array.isArray(profile?.snake_unlocked_cosmetics)
    ? profile.snake_unlocked_cosmetics.map((x: any) => String(x))
    : ['aurora_cyber', 'pearl_lunar', 'classic', 'capybara', 'none', 'neon_sparks']

  return {
    cosmetics: {
      skinId: String(profile?.selected_snake_skin_id || DEFAULT_SNAKE_COSMETICS.skinId),
      headId: (profile?.selected_snake_head_id || DEFAULT_SNAKE_COSMETICS.headId) as any,
      hatId: (profile?.selected_snake_hat_id || DEFAULT_SNAKE_COSMETICS.hatId) as any,
      trailId: (profile?.selected_snake_trail_id || DEFAULT_SNAKE_COSMETICS.trailId) as any,
    },
    unlockedCosmetics: Array.from(new Set(unlocked)),
  }
}

export async function recordSnakeMatchOutcome(params: {
  playerId: string
  playerName: string
  turma?: string
  summary: SnakeMatchResultSummary
  avatarCompose?: Record<string, any> | null
  cosmetics?: SnakeCosmeticsSelection
  sessionVerified: boolean
  isStaffPlayer?: boolean
}) {
  const sb = getAdminClient()
  const [cfg, profRoleRes] = await Promise.all([
    getImpactoPlayConfig({ bypassCache: true }),
    sb
      .from('play_profiles')
      .select('role')
      .eq('player_id', params.playerId)
      .maybeSingle()
      .then((r: any) => r?.data || null, () => null),
  ])
  const effectiveIsStaff = Boolean(
    params.isStaffPlayer || (profRoleRes && profRoleRes.role !== 'student')
  )
  const { playerId, summary } = params

  // Anti-cheat & minimum valid match validation
  const safeDuration = Math.max(10, Math.min(900, Math.round(summary.durationSeconds || 30)))
  const effectiveIsWinner =
    Boolean(summary.isWinner) &&
    !summary.earlyExit &&
    (safeDuration >= 30 || summary.mode === 'sobrevivencia')
  const countsAsCompletedMatch =
    !summary.earlyExit
      ? safeDuration >= 45 || (summary.mode === 'sobrevivencia' && safeDuration >= 20) || effectiveIsWinner
      : safeDuration >= 60

  const countsAsActivity = countsAsCompletedMatch || (!summary.earlyExit && safeDuration >= 20)

  const safeMass = Math.max(40, Math.min(25_000, Math.round(summary.maxMass || 100)))
  const safeWidthScale = Math.max(1, Math.min(6.5, Number(summary.maxWidthScale || 1)))
  const safeElims = countsAsActivity ? Math.max(0, Math.min(60, Math.round(summary.eliminations || 0))) : 0
  const safeRegicides = countsAsActivity ? Math.max(0, Math.min(safeElims, Math.round(summary.regicides || 0))) : 0
  const safePowers = countsAsActivity ? Math.max(0, Math.min(50, Math.round(summary.powersUsedCount || 0))) : 0
  const safeGems = countsAsActivity ? Math.max(0, Math.min(150, Math.round(summary.bonusGemsEaten || 0))) : 0
  const safeMega = countsAsActivity ? Math.max(0, Math.min(30, Math.round(summary.megaCoresEaten || 0))) : 0
  const safeMysteryBoxes = countsAsActivity ? Math.max(0, Math.min(40, Math.round(summary.mysteryBoxesOpened || 0))) : 0
  const safeButterflies = countsAsActivity ? Math.max(0, Math.min(30, Math.round(summary.butterfliesCaught || 0))) : 0
  const safeCosmicKeys = countsAsActivity ? Math.max(0, Math.min(20, Math.round(summary.cosmicKeysCollected || 0))) : 0
  const safeChambers = countsAsActivity ? Math.max(0, Math.min(10, Math.round(summary.chambersOpened || 0))) : 0
  const safeUfos = countsAsActivity ? Math.max(0, Math.min(20, Math.round(summary.ufosIntercepted || 0))) : 0
  const safeTrainGems = countsAsActivity ? Math.max(0, Math.min(80, Math.round(summary.trainGemsEaten || 0))) : 0
  const rawComboCounts =
    summary.comboMasterCounts && typeof summary.comboMasterCounts === 'object'
      ? summary.comboMasterCounts
      : {}
  const safeComboCounts: Partial<Record<SnakeSkillComboId, number>> = {}
  let computedComboTotal = 0
  for (const cid of ALL_SNAKE_SKILL_COMBO_IDS) {
    const val = countsAsActivity
      ? Math.max(0, Math.min(25, Math.round(Number(rawComboCounts[cid] || 0))))
      : 0
    if (val > 0) {
      safeComboCounts[cid] = val
      computedComboTotal += val
    }
  }
  const safeCombosTotal = countsAsActivity
    ? Math.max(computedComboTotal, Math.min(60, Math.round(summary.comboMasterTotal || 0)))
    : 0
  const safeCombosBonus = countsAsActivity
    ? Math.max(0, Math.min(20_000, Math.round(summary.comboMasterBonusScore || 0)))
    : 0
  const safeDeaths = Math.max(0, Math.round(summary.deaths || 0))
  const safeScore = Math.max(0, Math.min(80_000, Math.round(summary.finalScore || safeMass)))

  // Base reward calibration (balanced against unified XP level curve & Quiz modes)
  const rawXp =
    !countsAsActivity
      ? 0
      : Math.min(
          175,
          Math.round(
            (countsAsCompletedMatch ? 20 : 8) +
              Math.min(55, Math.floor(safeMass / 55)) +
              Math.min(48, safeElims * 6) +
              Math.min(20, safeMega * 8) +
              (effectiveIsWinner ? 35 : 0) +
              Math.min(25, Math.floor(safeDuration / 12))
          )
        )
  const rawCoins =
    !countsAsActivity
      ? 0
      : Math.min(
          65,
          Math.round(
            (countsAsCompletedMatch ? 7 : 2) +
              Math.min(20, Math.floor(safeMass / 140)) +
              Math.min(20, safeElims * 3) +
              Math.min(10, Math.floor(safeGems / 2)) +
              (effectiveIsWinner ? 15 : 0)
          )
        )

  const snakeMult = getEffectiveRewardMultipliers(cfg, 'snake')
  const xpAwarded = effectiveIsStaff ? 0 : applyRewardMultiplier(rawXp, snakeMult.xpMultiplier)
  const coinsAwarded = applyRewardMultiplier(rawCoins, snakeMult.coinsMultiplier)

  // 1. Insert match record (graceful fallback if SQL migration hasn't run yet)
  const isUuidRoom =
    typeof summary.roomId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(summary.roomId)

  const matchInsertPayload = {
    room_id: isUuidRoom ? summary.roomId : null,
    player_id: playerId,
    player_name: params.playerName,
    turma: params.turma || '',
    mode: summary.mode,
    avatar_compose: params.avatarCompose || null,
    snake_cosmetics: params.cosmetics || null,
    final_rank: summary.finalRank || 1,
    is_winner: effectiveIsWinner,
    final_score: safeScore,
    max_mass: safeMass,
    max_width_scale: safeWidthScale,
    eliminations: safeElims,
    regicides: safeRegicides,
    deaths: safeDeaths,
    bonus_gems_eaten: safeGems,
    mega_cores_eaten: safeMega,
    powers_used_count: safePowers,
    powers_used: Array.isArray(summary.powersUsed) ? summary.powersUsed.slice(0, 30) : [],
    xp_awarded: xpAwarded,
    coins_awarded: coinsAwarded,
    duration_seconds: safeDuration,
    session_verified: params.sessionVerified,
    finished_at: new Date().toISOString(),
  }

  const { error: matchInsertErr } = await sb
    .from('play_snake_match_players')
    .insert(matchInsertPayload)

  // 2. Upsert aggregated Snake stats
  const prev = await getPlayerSnakeStats(sb, playerId)
  const nextExtra = { ...(prev.extraStats || {}) }
  if (effectiveIsWinner && countsAsCompletedMatch && safeDeaths === 0) {
    nextExtra.undefeatedWins = Number(nextExtra.undefeatedWins || 0) + 1
  }
  if (effectiveIsWinner && summary.mode === 'sobrevivencia') {
    nextExtra.survivorWins = Number(nextExtra.survivorWins || 0) + 1
  }
  if (effectiveIsWinner && summary.mode === 'duelo_1v1') {
    nextExtra.duel1v1Wins = Number(nextExtra.duel1v1Wins || 0) + 1
  }
  if (safeRegicides > 0) {
    nextExtra.regicidesTotal = Number(nextExtra.regicidesTotal || 0) + safeRegicides
  }
  if (safeMysteryBoxes > 0) {
    nextExtra.mysteryBoxesOpenedTotal = Number(nextExtra.mysteryBoxesOpenedTotal || 0) + safeMysteryBoxes
  }
  if (safeButterflies > 0) {
    nextExtra.butterfliesCaughtTotal = Number(nextExtra.butterfliesCaughtTotal || 0) + safeButterflies
  }
  if (safeCosmicKeys > 0) {
    nextExtra.cosmicKeysCollectedTotal = Number(nextExtra.cosmicKeysCollectedTotal || 0) + safeCosmicKeys
  }
  if (safeChambers > 0) {
    nextExtra.chambersOpenedTotal = Number(nextExtra.chambersOpenedTotal || 0) + safeChambers
  }
  if (safeUfos > 0) {
    nextExtra.ufosInterceptedTotal = Number(nextExtra.ufosInterceptedTotal || 0) + safeUfos
  }
  if (safeTrainGems > 0) {
    nextExtra.trainGemsEatenTotal = Number(nextExtra.trainGemsEatenTotal || 0) + safeTrainGems
  }
  if (safeCombosTotal > 0) {
    const prevCombos =
      nextExtra.comboMasterCounts && typeof nextExtra.comboMasterCounts === 'object'
        ? nextExtra.comboMasterCounts
        : {}
    const mergedCombos: Record<string, number> = {}
    for (const cid of ALL_SNAKE_SKILL_COMBO_IDS) {
      mergedCombos[cid] = Number(prevCombos[cid] || 0) + Number(safeComboCounts[cid] || 0)
    }
    nextExtra.comboMasterCounts = mergedCombos
    nextExtra.comboMasterTotal = Number(nextExtra.comboMasterTotal || 0) + safeCombosTotal
    nextExtra.comboMasterBonusScore = Number(nextExtra.comboMasterBonusScore || 0) + safeCombosBonus
  }
  const todayMissionKey = getPeriodKey('daily')
  const prevDailyStats =
    nextExtra.dailyMissionStats &&
    typeof nextExtra.dailyMissionStats === 'object' &&
    nextExtra.dailyMissionStats.dateKey === todayMissionKey
      ? nextExtra.dailyMissionStats
      : { dateKey: todayMissionKey, butterflies: 0, mysteryBoxes: 0 }
  nextExtra.dailyMissionStats = {
    dateKey: todayMissionKey,
    butterflies: Number(prevDailyStats.butterflies || 0) + safeButterflies,
    mysteryBoxes: Number(prevDailyStats.mysteryBoxes || 0) + safeMysteryBoxes,
  }
  const usedSet = new Set<SnakePowerId>(Array.isArray(summary.powersUsed) ? summary.powersUsed : [])
  if (usedSet.size > 0) {
    const prevPowers = Array.isArray(nextExtra.distinctPowersUsed)
      ? nextExtra.distinctPowersUsed.map(String)
      : []
    nextExtra.distinctPowersUsed = Array.from(new Set([...prevPowers, ...Array.from(usedSet)])).slice(0, 30)
  }
  if (usedSet.has('phoenix') || usedSet.has('second_chance')) {
    nextExtra.phoenixOrSecondChanceUsed = Number(nextExtra.phoenixOrSecondChanceUsed || 0) + 1
  }

  const nextStats = {
    player_id: playerId,
    game_id: 'snake',
    matches_played: prev.matchesPlayed + (countsAsCompletedMatch ? 1 : 0),
    wins: prev.wins + (effectiveIsWinner ? 1 : 0),
    losses: prev.losses + (!effectiveIsWinner && countsAsCompletedMatch ? 1 : 0),
    draws: 0,
    xp_earned: prev.xpEarned + xpAwarded,
    coins_earned: prev.coinsEarned + coinsAwarded,
    eliminations_total: prev.eliminationsTotal + safeElims,
    best_eliminations_match: Math.max(prev.bestEliminationsMatch, safeElims),
    best_score: Math.max(prev.bestScore, safeScore),
    best_mass: countsAsActivity ? Math.max(prev.bestMass, safeMass) : prev.bestMass,
    best_width_scale: countsAsActivity ? Math.max(prev.bestWidthScale, safeWidthScale) : prev.bestWidthScale,
    powers_used_total: prev.powersUsedTotal + safePowers,
    mega_cores_eaten: prev.megaCoresEaten + safeMega,
    gems_eaten: prev.gemsEaten + safeGems,
    play_time_seconds: prev.playTimeSeconds + safeDuration,
    extra_stats: nextExtra,
    updated_at: new Date().toISOString(),
  }

  const statsUpsertRes = effectiveIsStaff
    ? { error: null }
    : await sb
        .from('play_player_game_stats')
        .upsert(nextStats, { onConflict: 'player_id,game_id' })
  const statsUpsertErr = statsUpsertRes?.error || null

  if (!effectiveIsStaff && (matchInsertErr || statsUpsertErr)) {
    try {
      const { data: existingCfg } = await sb
        .from('configuracoes')
        .select('valor')
        .eq('chave', `snake_player_stats_${playerId}`)
        .maybeSingle()
      let prevRecent: any[] = []
      if (existingCfg?.valor) {
        const parsed = typeof existingCfg.valor === 'string' ? JSON.parse(existingCfg.valor) : existingCfg.valor
        if (Array.isArray(parsed?.recentMatches)) prevRecent = parsed.recentMatches
      }
      const nextRecent = [
        {
          id: `snake-local-${Date.now()}`,
          raw_room_id: String(summary.roomId),
          ...matchInsertPayload,
          joined_at: new Date().toISOString(),
        },
        ...prevRecent,
      ].slice(0, 60)
      await sb.from('configuracoes').upsert(
        {
          chave: `snake_player_stats_${playerId}`,
          valor: JSON.stringify({ stats: nextStats, recentMatches: nextRecent }),
        },
        { onConflict: 'chave' }
      )
    } catch {
      // ignore fallback errors
    }
  }

  // 3. Increment Snake-specific & Cross-game missions cleanly (skipped completely in collaborator mode)
  if (!effectiveIsStaff) {
    const missionsCatalog = await getCachedMissionsCatalog(sb)
    const rotatedMissionIds = getActiveMissionIdSetForPeriod(missionsCatalog || [])
    const isSnakePodium =
      !summary.earlyExit && countsAsCompletedMatch && (effectiveIsWinner || Number(summary.finalRank || 99) <= 3)
    const isSnakeUndefeatedWin =
      effectiveIsWinner && countsAsCompletedMatch && safeDeaths === 0
    const snakeCriteriaIncrements: Record<string, number> = {
      snake_match_completed: countsAsCompletedMatch ? 1 : 0,
      snake_win: effectiveIsWinner ? 1 : 0,
      snake_podium: isSnakePodium ? 1 : 0,
      snake_undefeated_win: isSnakeUndefeatedWin ? 1 : 0,
      snake_elimination: safeElims,
      snake_gems_eaten: safeGems,
      snake_powers_used: safePowers,
      snake_mega_cores: safeMega,
      snake_max_mass: countsAsActivity ? safeMass : 0,
      snake_survivor_win: effectiveIsWinner && summary.mode === 'sobrevivencia' ? 1 : 0,
      snake_regicide: safeRegicides,
      snake_mystery_boxes: safeMysteryBoxes,
      snake_butterflies: safeButterflies,
      snake_chambers_opened: safeChambers,
    }

    const matchingMissions = (missionsCatalog || []).filter(
      (m: any) =>
        m.is_active !== false &&
        rotatedMissionIds.has(m.id) &&
        snakeCriteriaIncrements[m.criteria] > 0
    )
    if (matchingMissions.length > 0) {
      const { data: existingRows } = await sb
        .from('play_student_missions')
        .select('*')
        .eq('player_id', playerId)
        .in(
          'mission_id',
          matchingMissions.map((m: any) => m.id)
        )

      const byKey = new Map<string, any>()
      for (const r of existingRows || []) {
        byKey.set(`${r.mission_id}:${r.period_key}`, r)
      }

      const nowIso = new Date().toISOString()
      const upserts: Array<{
        player_id: string
        mission_id: string
        period_key: string
        current_count: number
        completed_at: string | null
      }> = []

      for (const m of matchingMissions) {
        const pKey = getPeriodKey(m.type)
        const prevRow = byKey.get(`${m.id}:${pKey}`)
        if (prevRow?.claimed_at) continue
        const target = Math.max(1, Number(m.target_count || 1))
        if (prevRow?.completed_at && Number(prevRow.current_count || 0) >= target) continue
        const inc = snakeCriteriaIncrements[m.criteria] || 0
        const nextCount =
          m.criteria === 'snake_max_mass'
            ? Math.max(Number(prevRow?.current_count || 0), inc)
            : Number(prevRow?.current_count || 0) + inc
        upserts.push({
          player_id: playerId,
          mission_id: m.id,
          period_key: pKey,
          current_count: nextCount,
          completed_at: nextCount >= target ? nowIso : null,
        })
      }

      if (upserts.length > 0) {
        await sb
          .from('play_student_missions')
          .upsert(upserts, { onConflict: 'player_id,mission_id,period_key' })
          .then(() => undefined, () => undefined)
      }
    }
  }

  // 4. Award shared XP, Coins & Streak on play_profiles WITHOUT modifying Quiz duel_wins / duels_played!
  // For collaborator accounts (role !== 'student'), awardPlayProgress credits coins ONLY (0 XP / 0 streak / 0 achievements).
  const progressRes = await awardPlayProgress(playerId, {
    xpToAdd: effectiveIsStaff ? 0 : xpAwarded,
    coinsToAdd: coinsAwarded,
    applyStreakBonus: !effectiveIsStaff,
  })

  // Server-authoritative Reward Crate eligibility & tier calibration for Snake match end:
  // Configurable % drop chance on any finished match (regardless of win/loss, excluding early exits).
  const canRollSnakeCrate = !summary.earlyExit || countsAsCompletedMatch
  const finalRank = Math.max(1, Number(summary.finalRank || 1))
  const isTeamSnakeMode = summary.mode === 'batalha_turmas' || summary.mode === 'equipes'
  const totalParticipants = Math.max(
    finalRank,
    Number(summary.totalParticipants || (summary.mode === 'duelo_1v1' ? 2 : 10))
  )
  const teamRank =
    typeof summary.teamRank === 'number' && summary.teamRank >= 1
      ? Math.round(summary.teamRank)
      : undefined
  const totalTeams =
    typeof summary.totalTeams === 'number' && summary.totalTeams >= 2
      ? Math.round(summary.totalTeams)
      : undefined
  const effectiveIsDraw = Boolean(summary.isDraw) && !effectiveIsWinner && !summary.earlyExit
  const effectivePosition = isTeamSnakeMode && teamRank ? teamRank : finalRank
  const effectivePoolSize = isTeamSnakeMode && totalTeams ? totalTeams : totalParticipants
  const crateOutcome = effectiveIsWinner
    ? 'victory'
    : effectiveIsDraw
      ? 'draw'
      : effectivePoolSize >= 3 && (effectivePosition === 2 || (effectivePosition === 3 && effectivePoolSize >= 4))
        ? 'podium'
        : 'defeat'
  const playerLevel = Number(progressRes?.profile?.level || 1)
  const crateEvalInput = {
    source: 'snake' as const,
    outcome: crateOutcome as 'victory' | 'draw' | 'podium' | 'defeat',
    correctCount: 1,
    totalQuestions: 1,
    detailedScore: safeScore,
    playerLevel,
    rank: finalRank,
    totalParticipants,
    teamBased: isTeamSnakeMode,
    teamRank,
    totalTeams,
    snakeStats: {
      mode: summary.mode,
      finalRank,
      totalParticipants,
      teamRank,
      totalTeams,
      isWinner: effectiveIsWinner,
      isDraw: effectiveIsDraw,
      maxMass: safeMass,
      eliminations: safeElims,
      bonusGemsEaten: safeGems,
      megaCoresEaten: safeMega,
      durationSeconds: safeDuration,
      finalScore: safeScore,
    },
  }

  const crateDrop = canRollSnakeCrate
    ? await resolveOrRollCrateDrop({
        sb,
        playerId,
        source: 'snake',
        matchId: String(summary.roomId),
        chancePct: cfg.rewardCrateChancePct,
        evaluationInput: crateEvalInput,
      })
    : { eligible: false, chancePct: cfg.rewardCrateChancePct, alreadyClaimed: false, alreadyRolled: false }

  const crateEligible = crateDrop.eligible
  const crateEval = evaluateCrateTier(crateEvalInput)
  const resolvedCrateTier = crateEligible ? (crateDrop.tier || crateEval.tier) : null
  const resolvedCrateWeights = crateEligible ? (crateDrop.tierWeights || crateEval.tierWeights) : null
  const resolvedPositionLabel = crateDrop.positionLabel || crateEval.positionLabel

  const receiptKey = `play_snake_match_receipt:${playerId}:${String(summary.roomId)}`
  await sb
    .from('configuracoes')
    .upsert(
      {
        chave: receiptKey,
        valor: {
          roomId: String(summary.roomId),
          playerId,
          mode: summary.mode,
          finalRank,
          totalParticipants,
          teamRank: teamRank ?? null,
          totalTeams: totalTeams ?? null,
          isWinner: effectiveIsWinner,
          isDraw: effectiveIsDraw,
          maxMass: safeMass,
          eliminations: safeElims,
          bonusGemsEaten: safeGems,
          megaCoresEaten: safeMega,
          comboMasterCounts: safeComboCounts,
          comboMasterTotal: safeCombosTotal,
          comboMasterBonusScore: safeCombosBonus,
          durationSeconds: safeDuration,
          finalScore: safeScore,
          crateEligible,
          crateChancePct: crateDrop.chancePct,
          crateTier: resolvedCrateTier,
          crateTierWeights: resolvedCrateWeights,
          cratePositionLabel: resolvedPositionLabel,
          recordedAt: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'chave' }
    )
    .then(() => undefined, () => undefined)

  return {
    xpAwarded,
    coinsAwarded,
    isStaffNoXp: effectiveIsStaff,
    profile: progressRes?.profile || null,
    leveledUp: effectiveIsStaff ? false : Boolean(progressRes?.leveledUp),
    oldLevel: effectiveIsStaff ? 1 : progressRes?.oldLevel || 1,
    newLevel: effectiveIsStaff ? 1 : progressRes?.newLevel || 1,
    newlyUnlockedAchievements: effectiveIsStaff ? [] : progressRes?.newlyUnlockedAchievements || [],
    newlyUnlockedAchievementDetails: effectiveIsStaff ? [] : progressRes?.newlyUnlockedAchievementDetails || [],
    snakeStats: nextStats,
    isWinner: effectiveIsWinner,
    crateEligible,
    crateChancePct: crateDrop.chancePct,
    crateTier: resolvedCrateTier,
    crateTierWeights: resolvedCrateWeights,
    cratePositionLabel: resolvedPositionLabel,
    crateMatchId: String(summary.roomId),
  }
}
