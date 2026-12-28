import { parseGradeContext, resolveStudentGradeInfo, yearToCanonicalGradeLabel } from './gradeResolution'

export interface DuelBalanceResolution {
  autoBalance: boolean
  resolvedGrade: string
  resolvedTurma: string | undefined
  balancedGradeLabel: string | null
  challengerGradeLabel: string
  challengedGradeLabel: string
  hasGradeDifference: boolean
}

export interface DuelBalanceConfig {
  autoBalance: boolean
  autoBalanceGrade: string | null
}

/**
 * Resolves the effective grade and class (`turma`) for a 1v1 duel based on
 * whether class/grade balancing (`autoBalance`) is enabled.
 */
export function resolveDuelQuestionBalancing(params: {
  autoBalance?: boolean
  challenger: {
    serie?: string | null
    turma?: string | null
    profileSerie?: string | null
  }
  challenged?: {
    serie?: string | null
    turma?: string | null
  } | null
}): DuelBalanceResolution {
  const autoBalance = params.autoBalance !== false
  const myGrade = resolveStudentGradeInfo({
    serie: params.challenger.serie,
    turma: params.challenger.turma,
    profileSerie: params.challenger.profileSerie,
  })
  const oppGrade = resolveStudentGradeInfo({
    serie: params.challenged?.serie,
    turma: params.challenged?.turma,
  })

  const myTurmaClean = String(params.challenger.turma || '').trim() || undefined
  const oppTurmaClean = String(params.challenged?.turma || '').trim() || undefined

  const hasGradeDifference =
    myGrade.isExplicit &&
    oppGrade.isExplicit &&
    (myGrade.year !== oppGrade.year || myGrade.isEarlyChildhood !== oppGrade.isEarlyChildhood)

  if (!autoBalance) {
    const resolvedGrade = myGrade.isExplicit
      ? myGrade.label
      : oppGrade.isExplicit
        ? oppGrade.label
        : myGrade.label
    return {
      autoBalance: false,
      resolvedGrade,
      resolvedTurma: myTurmaClean || oppTurmaClean,
      balancedGradeLabel: null,
      challengerGradeLabel: myGrade.label,
      challengedGradeLabel: oppGrade.label,
      hasGradeDifference,
    }
  }

  let pickOpponent = false
  if (oppGrade.isExplicit && myGrade.isExplicit) {
    if (oppGrade.isEarlyChildhood && !myGrade.isEarlyChildhood) {
      pickOpponent = true
    } else if (!oppGrade.isEarlyChildhood && myGrade.isEarlyChildhood) {
      pickOpponent = false
    } else if (oppGrade.year < myGrade.year) {
      pickOpponent = true
    }
  } else if (oppGrade.isExplicit && !myGrade.isExplicit) {
    pickOpponent = true
  }

  const resolvedGrade = pickOpponent ? oppGrade.label : myGrade.label
  const resolvedTurma = pickOpponent ? oppTurmaClean || myTurmaClean : myTurmaClean || oppTurmaClean

  return {
    autoBalance: true,
    resolvedGrade,
    resolvedTurma,
    balancedGradeLabel: resolvedGrade,
    challengerGradeLabel: myGrade.label,
    challengedGradeLabel: oppGrade.label,
    hasGradeDifference,
  }
}

const DUEL_BALANCE_CACHE_TTL_MS = 300_000

const gBalanceCache = globalThis as unknown as {
  __impactoPlayDuelBalanceCache?: Map<string, { config: DuelBalanceConfig; expiresAt: number }>
}

function getDuelBalanceCache() {
  if (!gBalanceCache.__impactoPlayDuelBalanceCache) {
    gBalanceCache.__impactoPlayDuelBalanceCache = new Map()
  }
  return gBalanceCache.__impactoPlayDuelBalanceCache
}

function setCachedDuelBalanceConfig(duelId: string, config: DuelBalanceConfig) {
  const cache = getDuelBalanceCache()
  if (cache.size > 500) cache.clear()
  cache.set(String(duelId), { config, expiresAt: Date.now() + DUEL_BALANCE_CACHE_TTL_MS })
}

export async function saveDuelBalanceConfig(
  sb: any,
  duelId: string,
  config: DuelBalanceConfig
): Promise<void> {
  setCachedDuelBalanceConfig(duelId, config)

  const { error } = await sb
    .from('play_duels')
    .update({
      auto_balance: config.autoBalance,
      auto_balance_grade: config.autoBalanceGrade,
    })
    .eq('id', duelId)

  if (!error) return

  try {
    await sb.from('play_ai_logs').insert({
      feature: 'duel_balance_config',
      model: String(duelId),
      success: config.autoBalance,
      error_msg: JSON.stringify({
        autoBalance: config.autoBalance,
        autoBalanceGrade: config.autoBalanceGrade,
      }),
      player_id: null,
    })
  } catch (err) {
    console.warn('[impacto-play] saveDuelBalanceConfig fallback warning:', err)
  }
}

export async function loadDuelBalanceConfigsBatch(
  sb: any,
  rows: any[]
): Promise<Map<string, DuelBalanceConfig>> {
  const map = new Map<string, DuelBalanceConfig>()
  const needLogLookupIds: string[] = []
  const cache = getDuelBalanceCache()
  const now = Date.now()

  for (const r of rows || []) {
    if (!r?.id) continue
    const id = String(r.id)
    if (typeof r.auto_balance === 'boolean') {
      const cfg: DuelBalanceConfig = {
        autoBalance: r.auto_balance,
        autoBalanceGrade: r.auto_balance_grade ? String(r.auto_balance_grade) : null,
      }
      map.set(id, cfg)
      setCachedDuelBalanceConfig(id, cfg)
    } else {
      const cached = cache.get(id)
      if (cached && cached.expiresAt > now) {
        map.set(id, cached.config)
      } else {
        needLogLookupIds.push(id)
      }
    }
  }

  if (needLogLookupIds.length > 0) {
    try {
      const { data: logs } = await sb
        .from('play_ai_logs')
        .select('model, success, error_msg, created_at')
        .eq('feature', 'duel_balance_config')
        .in('model', needLogLookupIds)
        .order('created_at', { ascending: false })

      const seen = new Set<string>()
      for (const lg of logs || []) {
        const id = String(lg.model || '')
        if (!id || seen.has(id)) continue
        seen.add(id)
        try {
          const parsed = JSON.parse(String(lg.error_msg || '{}'))
          const cfg: DuelBalanceConfig = {
            autoBalance: parsed.autoBalance ?? Boolean(lg.success),
            autoBalanceGrade: parsed.autoBalanceGrade ? String(parsed.autoBalanceGrade) : null,
          }
          map.set(id, cfg)
          setCachedDuelBalanceConfig(id, cfg)
        } catch {}
      }
    } catch {}
  }

  for (const id of needLogLookupIds) {
    if (!map.has(id)) {
      map.set(id, { autoBalance: true, autoBalanceGrade: null })
    }
  }

  return map
}

export function isPublicOpenRoomCode(code?: string | null): boolean {
  const clean = String(code || '').trim()
  return !clean || clean.startsWith('OPEN-')
}

export function sanitizeRoomForClient<T extends Record<string, any>>(room: T): T {
  if (!room) return room
  const needsPin = Boolean(room.is_private) || room.mode === 'classroom'
  if (!needsPin || isPublicOpenRoomCode(room.code)) {
    return { ...room, code: null }
  }
  return room
}

export function yearToGradeLabel(year: number, isEarlyChildhood = false): string {
  return yearToCanonicalGradeLabel(year, isEarlyChildhood)
}

export function parseValidGradeYear(raw?: string | null): number | null {
  const parsed = parseGradeContext(raw)
  return parsed.isExplicit ? parsed.year : null
}

export interface LowestGradeResolution {
  minYear: number
  maxYear: number
  label: string
  isEarlyChildhood: boolean
  explicitCount: number
  distinctYearsCount: number
  gradeGap: number
  allLabels: string[]
}

export function resolveLowestGradeFromSeries(
  seriesList: Array<string | null | undefined>
): LowestGradeResolution | null {
  const parsed = seriesList
    .map(s => parseGradeContext(s))
    .filter(p => p.isExplicit)

  if (parsed.length === 0) return null
  const hasEarlyChildhood = parsed.some(p => p.isEarlyChildhood)
  const years = parsed.map(p => (p.isEarlyChildhood ? 0 : p.year))
  const minEffective = Math.min(...years)
  const maxEffective = Math.max(...years)
  const allLabels = Array.from(new Set(parsed.map(p => p.label)))

  if (hasEarlyChildhood) {
    return {
      minYear: 1,
      maxYear: Math.max(1, ...parsed.map(p => p.year)),
      label: yearToCanonicalGradeLabel(1, true),
      isEarlyChildhood: true,
      explicitCount: parsed.length,
      distinctYearsCount: new Set(years).size,
      gradeGap: Math.max(0, maxEffective - minEffective),
      allLabels,
    }
  }

  const minYear = Math.min(...parsed.map(p => p.year))
  const maxYear = Math.max(...parsed.map(p => p.year))
  return {
    minYear,
    maxYear,
    label: yearToCanonicalGradeLabel(minYear, false),
    isEarlyChildhood: false,
    explicitCount: parsed.length,
    distinctYearsCount: new Set(years).size,
    gradeGap: Math.max(0, maxYear - minYear),
    allLabels,
  }
}

export interface ParticipantGradeSource {
  serie?: string | null
  turma?: string | null
  className?: string | null
  profileSerie?: string | null
  profileTurma?: string | null
}

/**
 * Resolves the lowest explicit grade across multiple room participants, checking
 * each player's `serie`, `turma`/`className`, and profile fallbacks.
 */
export function resolveLowestGradeFromParticipants(
  participants: ParticipantGradeSource[]
): LowestGradeResolution | null {
  const resolved = (participants || [])
    .map(p =>
      resolveStudentGradeInfo({
        serie: p.serie || p.profileSerie,
        turma: p.turma || p.className || p.profileTurma,
        profileSerie: p.profileSerie || p.profileTurma,
      })
    )
    .filter(g => g.isExplicit)

  if (resolved.length === 0) return null
  const hasEarlyChildhood = resolved.some(p => p.isEarlyChildhood)
  const effectiveYears = resolved.map(p => (p.isEarlyChildhood ? 0 : p.year))
  const minEffective = Math.min(...effectiveYears)
  const maxEffective = Math.max(...effectiveYears)
  const allLabels = Array.from(new Set(resolved.map(p => p.label)))

  if (hasEarlyChildhood) {
    return {
      minYear: 1,
      maxYear: Math.max(1, ...resolved.map(p => p.year)),
      label: yearToCanonicalGradeLabel(1, true),
      isEarlyChildhood: true,
      explicitCount: resolved.length,
      distinctYearsCount: new Set(effectiveYears).size,
      gradeGap: Math.max(0, maxEffective - minEffective),
      allLabels,
    }
  }

  const minYear = Math.min(...resolved.map(p => p.year))
  const maxYear = Math.max(...resolved.map(p => p.year))
  return {
    minYear,
    maxYear,
    label: yearToCanonicalGradeLabel(minYear, false),
    isEarlyChildhood: false,
    explicitCount: resolved.length,
    distinctYearsCount: new Set(effectiveYears).size,
    gradeGap: Math.max(0, maxYear - minYear),
    allLabels,
  }
}
