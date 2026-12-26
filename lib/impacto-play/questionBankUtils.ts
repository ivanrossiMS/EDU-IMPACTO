import { PLAY_THEMES, type PlayDifficulty, type PlayTheme } from './types'

export type BankOriginFilter = 'all' | 'ai' | 'simulados' | 'manual'
export type BankStatusFilter = 'active' | 'inactive' | 'all'
export type BankSortKey = 'newest' | 'most_used' | 'least_used' | 'quality'

export const BANK_ORIGIN_META: Record<
  string,
  { label: string; shortLabel: string; badgeClass: string; group: 'ai' | 'simulados' | 'manual' }
> = {
  ai: {
    label: 'Gerada por IA',
    shortLabel: 'IA',
    badgeClass: 'bg-amber-500/20 border-amber-400/40 text-amber-200',
    group: 'ai',
  },
  simulados: {
    label: 'Simulados & Provas',
    shortLabel: 'Simulados',
    badgeClass: 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200',
    group: 'simulados',
  },
  manual: {
    label: 'Manual do Professor',
    shortLabel: 'Manual',
    badgeClass: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200',
    group: 'manual',
  },
  teacher: {
    label: 'Manual do Professor',
    shortLabel: 'Docente',
    badgeClass: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200',
    group: 'manual',
  },
}

export const GRADE_YEAR_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 1, label: '1º Ano EF' },
  { value: 2, label: '2º Ano EF' },
  { value: 3, label: '3º Ano EF' },
  { value: 4, label: '4º Ano EF' },
  { value: 5, label: '5º Ano EF' },
  { value: 6, label: '6º Ano EF' },
  { value: 7, label: '7º Ano EF' },
  { value: 8, label: '8º Ano EF' },
  { value: 9, label: '9º Ano EF' },
  { value: 10, label: '1º Ano EM' },
  { value: 11, label: '2º Ano EM' },
  { value: 12, label: '3º Ano EM' },
]

export function formatShortGradeLabel(year: number): string {
  const safe = Math.min(12, Math.max(1, Math.round(Number(year) || 1)))
  if (safe >= 10) return `${safe - 9}º EM`
  return `${safe}º Ano`
}

export function formatGradeRangeLabel(gradeMin?: number | null, gradeMax?: number | null): string {
  const min = Math.min(12, Math.max(1, Math.round(Number(gradeMin || 1))))
  const max = Math.min(12, Math.max(min, Math.round(Number(gradeMax || 12))))
  if (min === 1 && max === 12) return '1º Ano ao 3º EM'
  if (min === max) return formatShortGradeLabel(min)
  return `${formatShortGradeLabel(min)} – ${formatShortGradeLabel(max)}`
}

export function getOriginMeta(origin?: string | null) {
  const key = String(origin || 'ai').toLowerCase()
  return (
    BANK_ORIGIN_META[key] || {
      label: 'Banco Escolar',
      shortLabel: key || 'Banco',
      badgeClass: 'bg-slate-700/60 border-white/15 text-slate-200',
      group: 'manual' as const,
    }
  )
}

export function getThemeMeta(theme?: string | null) {
  const found = PLAY_THEMES.find(t => t.id === theme)
  return found || { id: (theme || 'aleatorio') as PlayTheme, emoji: '🎯', label: String(theme || 'Geral'), color: '#a78bfa', desc: '' }
}

export function getDifficultyMeta(diff?: PlayDifficulty | string | null) {
  if (diff === 'easy') return { id: 'easy' as const, label: 'Fácil', cls: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200' }
  if (diff === 'hard') return { id: 'hard' as const, label: 'Difícil', cls: 'bg-rose-500/15 border-rose-400/35 text-rose-200' }
  return { id: 'medium' as const, label: 'Médio', cls: 'bg-amber-500/15 border-amber-400/35 text-amber-200' }
}

export interface BankStatRow {
  origin?: string | null
  theme?: string | null
  disciplina_nome?: string | null
  is_active?: boolean | null
  usage_count?: number | null
}

export interface BankStatsSummary {
  totalActive: number
  totalInactive: number
  byOrigin: {
    ai: number
    simulados: number
    manual: number
  }
  totalReuses: number
  byTheme: Record<string, number>
  disciplinas: string[]
  cacheHits: number
  aiCalls: number
}

export function computeBankStatsSummary(
  rows: BankStatRow[],
  aiTelemetry?: { cacheHits?: number; aiCalls?: number }
): BankStatsSummary {
  let totalActive = 0
  let totalInactive = 0
  let totalReuses = 0
  const byOrigin = { ai: 0, simulados: 0, manual: 0 }
  const byTheme: Record<string, number> = {}
  const discSet = new Set<string>()

  for (const r of rows) {
    const active = r.is_active !== false
    if (active) {
      totalActive++
      const meta = getOriginMeta(r.origin)
      byOrigin[meta.group]++
      const th = String(r.theme || 'aleatorio')
      byTheme[th] = (byTheme[th] || 0) + 1
    } else {
      totalInactive++
    }
    totalReuses += Math.max(0, Number(r.usage_count || 0))
    const disc = String(r.disciplina_nome || '').trim()
    if (disc) discSet.add(disc)
  }

  return {
    totalActive,
    totalInactive,
    byOrigin,
    totalReuses,
    byTheme,
    disciplinas: Array.from(discSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    cacheHits: Math.max(0, Number(aiTelemetry?.cacheHits || 0)),
    aiCalls: Math.max(0, Number(aiTelemetry?.aiCalls || 0)),
  }
}
