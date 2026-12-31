'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Crown,
  Eye,
  Flag,
  Flame,
  Globe,
  History,
  Lock,
  MapPin,
  Shield,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  Users,
  Zap,
} from 'lucide-react'
import { PlayPaginationBar } from '@/components/impacto-play/PlayPaginationBar'
import { FormattedCounter } from '@/components/impacto-play/ranking/FormattedCounter'
import {
  GeoPassportHeroCard,
  GeoPassportPanel,
} from '@/components/impacto-play/geoguess/GeoPassportPanel'
import {
  GEO_COSMETIC_CATEGORY_META,
  getGeoCosmeticById,
} from '@/lib/impacto-play/geoguess/cosmetics'
import {
  formatDistanceKm,
  reconcilePassportBestErrorKm,
} from '@/lib/impacto-play/geoguess/scoring'
import { getContinentMasteryTarget } from '@/lib/impacto-play/geoguess/scopes'
import {
  ALL_GEOGUESS_EVENT_IDS,
  ALL_GEOGUESS_POWER_IDS,
  ALL_GEO_CONTINENTS,
  CONTINENT_META,
  GEOGUESS_EVENTS,
  GEOGUESS_MODES,
  GEOGUESS_MOMENTS,
  GEOGUESS_POWERS,
  type GeoContinent,
  type GeoCosmeticCategory,
  type GeoCosmeticsSelection,
  type GeoEventId,
  type GeoModeId,
  type GeoMomentId,
  type GeoPassportData,
  type GeoPowerId,
  type GeoRarity,
} from '@/lib/impacto-play/geoguess/types'
import { cn } from '@/lib/utils'

const GeoGlobe3D = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoGlobe3D').then(m => m.GeoGlobe3D),
  {
    ssr: false,
    loading: () => (
      <div className="h-[310px] sm:h-[340px] w-full rounded-2xl bg-slate-950/70 border border-white/10 flex flex-col items-center justify-center gap-2 text-slate-400">
        <Globe size={28} className="text-cyan-400/70 animate-pulse" aria-hidden="true" />
        <span className="text-xs font-semibold">Carregando globo interativo...</span>
      </div>
    ),
  }
)

export type GeoFamilyTab = 'resumo' | 'passaporte' | 'expedicoes' | 'guia'

interface GeoFamilyTabDef {
  id: GeoFamilyTab
  label: string
  shortLabel: string
  icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean }>
  activeClass: string
  activeIndicatorColor: string
  activeIconClass: string
  idleIconClass: string
}

const GEO_FAMILY_TABS: readonly GeoFamilyTabDef[] = [
  {
    id: 'resumo',
    label: 'Resumo & Evolução',
    shortLabel: 'Resumo',
    icon: Compass,
    activeClass: 'bg-cyan-500/18 border-cyan-400/50 text-white shadow-[0_8px_22px_-12px_rgba(34,211,238,0.55)]',
    activeIndicatorColor: 'bg-cyan-300',
    activeIconClass: 'text-cyan-300',
    idleIconClass: 'text-cyan-400/75',
  },
  {
    id: 'passaporte',
    label: 'Passaporte & Álbum',
    shortLabel: 'Passaporte',
    icon: BookOpen,
    activeClass: 'bg-emerald-500/18 border-emerald-400/50 text-white shadow-[0_8px_22px_-12px_rgba(16,185,129,0.55)]',
    activeIndicatorColor: 'bg-emerald-300',
    activeIconClass: 'text-emerald-300',
    idleIconClass: 'text-emerald-400/75',
  },
  {
    id: 'expedicoes',
    label: 'Expedições',
    shortLabel: 'Expedições',
    icon: History,
    activeClass: 'bg-violet-500/18 border-violet-400/50 text-white shadow-[0_8px_22px_-12px_rgba(139,92,246,0.55)]',
    activeIndicatorColor: 'bg-violet-300',
    activeIconClass: 'text-violet-300',
    idleIconClass: 'text-violet-400/75',
  },
  {
    id: 'guia',
    label: 'Torneios & Guia',
    shortLabel: 'Torneios & Guia',
    icon: Trophy,
    activeClass: 'bg-amber-500/18 border-amber-400/50 text-white shadow-[0_8px_22px_-12px_rgba(245,158,11,0.55)]',
    activeIndicatorColor: 'bg-amber-300',
    activeIconClass: 'text-amber-300',
    idleIconClass: 'text-amber-400/75',
  },
] as const

const MAIN_CONTINENTS = ALL_GEO_CONTINENTS.filter(c => c !== 'Antártida')
const EXPEDITIONS_PAGE_SIZE = 8

const SEGMENT_LABELS: Record<string, string> = {
  ef1: 'Ensino Fundamental I',
  ef2: 'Ensino Fundamental II',
  em: 'Ensino Médio',
}

const MODE_GROUP_META: Record<string, { label: string; badgeClass: string }> = {
  aventura: { label: 'Aventura', badgeClass: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200' },
  competitivo: { label: 'Competitivo', badgeClass: 'bg-violet-500/15 border-violet-400/35 text-violet-200' },
  tematico: { label: 'Desafio Temático', badgeClass: 'bg-amber-500/15 border-amber-400/35 text-amber-200' },
  escolar: { label: 'Escolar & Equipe', badgeClass: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200' },
}

const RARITY_BADGE_META: Record<GeoRarity, { label: string; className: string }> = {
  common: { label: 'Comum', className: 'bg-slate-500/20 border-slate-400/35 text-slate-200' },
  rare: { label: 'Raro', className: 'bg-sky-500/20 border-sky-300/40 text-sky-200' },
  epic: { label: 'Épico', className: 'bg-violet-500/20 border-violet-300/45 text-violet-200' },
  legendary: { label: 'Lendário', className: 'bg-amber-400/22 border-amber-300/55 text-amber-100' },
}

const COSMETIC_SLOTS: Array<{ category: GeoCosmeticCategory; field: keyof GeoCosmeticsSelection }> = [
  { category: 'backpack', field: 'backpackId' },
  { category: 'hat', field: 'hatId' },
  { category: 'frame', field: 'frameId' },
  { category: 'marker', field: 'markerId' },
  { category: 'effect', field: 'effectId' },
  { category: 'title', field: 'titleId' },
]

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

function formatDateTimeBr(iso?: string | null): string {
  if (!iso) return 'Data indisponível'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Data indisponível'
  return DATE_TIME_FORMATTER.format(date).replace(/\./g, '')
}

function normalizeGeoFamilyTab(raw?: string | null): GeoFamilyTab {
  if (raw === 'passaporte') return 'passaporte'
  if (raw === 'expedicoes' || raw === 'historico') return 'expedicoes'
  if (raw === 'guia' || raw === 'torneios' || raw === 'poderes') return 'guia'
  return 'resumo'
}

function formatErrorValue(km: unknown): string {
  const value = Number(km)
  if (!Number.isFinite(value) || value < 0) return '—'
  return formatDistanceKm(value)
}

function getTournamentStatusLabel(status?: string): { label: string; className: string } {
  const clean = String(status || '').toLowerCase()
  if (clean === 'active' || clean === 'em_andamento' || clean === 'ativo') {
    return { label: 'Em andamento', className: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200' }
  }
  if (clean === 'finished' || clean === 'encerrado' || clean === 'finalizado') {
    return { label: 'Encerrado', className: 'bg-slate-500/20 border-slate-400/35 text-slate-300' }
  }
  return { label: 'Programado', className: 'bg-amber-500/20 border-amber-400/40 text-amber-200' }
}

export interface GeoFamilyViewProps {
  data: any
  initialTabParam?: string | null
  withPlayContext: (href: string, overrideAlunoId?: string) => string
}

type MatchScopeFilter = 'all' | 'solo' | 'multi'

export const GeoFamilyView: React.FC<GeoFamilyViewProps> = ({
  data,
  initialTabParam,
  withPlayContext,
}) => {
  const [activeTab, setActiveTab] = useState<GeoFamilyTab>(() => normalizeGeoFamilyTab(initialTabParam))
  const [focusContinent, setFocusContinent] = useState<GeoContinent | null>(null)
  const [matchFilter, setMatchFilter] = useState<MatchScopeFilter>('all')
  const [expeditionsPage, setExpeditionsPage] = useState(1)
  const tabRefs = useRef<Partial<Record<GeoFamilyTab, HTMLButtonElement | null>>>({})
  const expeditionsSectionRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (initialTabParam) {
      setActiveTab(normalizeGeoFamilyTab(initialTabParam))
    }
  }, [initialTabParam])

  const syncTabUrl = useCallback((nextTab: GeoFamilyTab) => {
    if (typeof window === 'undefined') return
    try {
      const url = new URL(window.location.href)
      if (url.searchParams.get('tab') !== nextTab) {
        url.searchParams.set('tab', nextTab)
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
      }
    } catch {}
  }, [])

  const selectTab = useCallback(
    (nextTab: GeoFamilyTab, opts?: { focus?: boolean }) => {
      setActiveTab(nextTab)
      syncTabUrl(nextTab)
      const el = tabRefs.current[nextTab]
      if (el) {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        if (opts?.focus) el.focus()
      }
    },
    [syncTabUrl]
  )

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % GEO_FAMILY_TABS.length
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + GEO_FAMILY_TABS.length) % GEO_FAMILY_TABS.length
    else if (e.key === 'Home') nextIndex = 0
    else if (e.key === 'End') nextIndex = GEO_FAMILY_TABS.length - 1
    if (nextIndex === null) return
    e.preventDefault()
    selectTab(GEO_FAMILY_TABS[nextIndex].id, { focus: true })
  }

  const passport: GeoPassportData = data.passport
  const rankInfo = data.rankInfo
  const stats = data.stats || {}
  const rules = data.rules || {}
  const tournaments: any[] = Array.isArray(data.tournaments) ? data.tournaments : []
  const discoveredPins: any[] = Array.isArray(data.discoveredPins) ? data.discoveredPins : []
  const recentMatches: any[] = Array.isArray(data.recentMatches) ? data.recentMatches : []
  const continentProgress: Record<string, { total: number; discovered: number }> = data.continentProgress || {}
  const catalogSummary = data.catalogSummary || {}
  const shopCatalog: any[] = Array.isArray(data.shopCatalog) ? data.shopCatalog : []
  const unlockedCosmetics: string[] = Array.isArray(data.unlockedCosmetics) ? data.unlockedCosmetics : []
  const cosmetics: GeoCosmeticsSelection = data.cosmetics || {
    backpackId: 'pack_classic',
    hatId: 'hat_none',
    frameId: 'frame_classic',
    markerId: 'marker_pin_cyan',
    effectId: 'effect_pulse',
    titleId: 'title_auto',
  }

  const playerDisplayName = String(data.profile?.display_name || data.actor?.displayName || 'Estudante')
  const firstName = playerDisplayName.split(' ')[0] || 'o estudante'
  const avatarCompose = data.profile
    ? {
        avatarUrl: data.profile.selected_avatar_url,
        backgroundUrl: data.profile.selected_background_url,
        borderUrl: data.profile.selected_border_url,
        stickerUrls: data.profile.equipped_sticker_urls || [],
        passivePowerIds: data.profile.equipped_passive_powers || [],
      }
    : undefined

  const effectiveBestErrorKm = useMemo(
    () => reconcilePassportBestErrorKm(passport),
    [passport]
  )

  const completedMainContinentsCount = useMemo(
    () => MAIN_CONTINENTS.filter(c => passport.completedContinents.includes(c)).length,
    [passport.completedContinents]
  )

  const matchesPlayed = Number(stats.matchesPlayed || passport.stats.matchesPlayed || 0)
  const totalWins = Number(stats.wins || 0)
  const winRatePct = matchesPlayed > 0 ? Math.round((totalWins / Math.max(1, matchesPlayed)) * 100) : 0
  const avgErrorKm = Number(stats.avgErrorKm || passport.stats.avgErrorKm || 0)

  const globePins = useMemo(
    () =>
      discoveredPins.map((p: any) => ({
        id: String(p.id),
        name: String(p.name || p.city || 'Destino'),
        country: String(p.country || ''),
        continent: p.continent as GeoContinent,
        lat: Number(p.lat),
        lng: Number(p.lng),
        color: CONTINENT_META[p.continent as GeoContinent]?.color || '#22d3ee',
      })),
    [discoveredPins]
  )

  const closestContinent = useMemo(() => {
    let best: { continent: GeoContinent; pct: number; remaining: number } | null = null
    for (const cont of MAIN_CONTINENTS) {
      if (passport.completedContinents.includes(cont)) continue
      const p = continentProgress[cont] || { total: 0, discovered: 0 }
      const target = getContinentMasteryTarget(p.total || 1)
      const pct = Math.min(100, Math.round((p.discovered / Math.max(1, target)) * 100))
      const remaining = Math.max(0, target - p.discovered)
      if (!best || pct > best.pct || (pct === best.pct && remaining < best.remaining)) {
        best = { continent: cont, pct, remaining }
      }
    }
    return best
  }, [continentProgress, passport.completedContinents])

  const normalizedMatches = useMemo(() => {
    return recentMatches.map((m: any, idx: number) => {
      const modeId = String(m.mode || 'explorador_mundial') as GeoModeId
      const modeDef = GEOGUESS_MODES.find(def => def.id === modeId)
      const isMulti = Boolean(modeDef?.isMultiplayer)
      const finalRank = Math.max(1, Number(m.final_rank || (m.is_winner ? 1 : 2)))
      const isWinner = Boolean(m.is_winner) || finalRank === 1
      const timestamp = String(m.finished_at || m.joined_at || '')
      return {
        key: String(m.id || m.room_id || `match-${idx}-${timestamp}`),
        modeId,
        modeName: modeDef?.name || 'Impacto - Geo',
        modeEmoji: modeDef?.emoji || '🌍',
        isMulti,
        finalRank,
        isWinner,
        totalScore: Math.max(0, Number(m.total_score || 0)),
        bestErrorKm: m.best_error_km,
        avgErrorKm: m.avg_error_km,
        countriesHit: Math.max(0, Number(m.countries_hit || 0)),
        perfectGuesses: Math.max(0, Number(m.perfect_guesses || 0)),
        geoXpAwarded: Math.max(0, Number(m.geo_xp_awarded || 0)),
        moments: Array.isArray(m.moments) ? (m.moments.map(String) as GeoMomentId[]) : [],
        powersUsed: Array.isArray(m.powers_used) ? (m.powers_used.map(String) as GeoPowerId[]) : [],
        timestamp,
      }
    })
  }, [recentMatches])

  const filteredMatches = useMemo(() => {
    if (matchFilter === 'solo') return normalizedMatches.filter(m => !m.isMulti)
    if (matchFilter === 'multi') return normalizedMatches.filter(m => m.isMulti)
    return normalizedMatches
  }, [normalizedMatches, matchFilter])

  const totalExpeditionPages = Math.max(1, Math.ceil(filteredMatches.length / EXPEDITIONS_PAGE_SIZE))
  const safeExpeditionsPage = Math.min(Math.max(1, expeditionsPage), totalExpeditionPages)
  const paginatedMatches = useMemo(() => {
    const start = (safeExpeditionsPage - 1) * EXPEDITIONS_PAGE_SIZE
    return filteredMatches.slice(start, start + EXPEDITIONS_PAGE_SIZE)
  }, [filteredMatches, safeExpeditionsPage])

  const expeditionsSummary = useMemo(() => {
    const total = normalizedMatches.length
    const wins = normalizedMatches.filter(m => m.isWinner).length
    const bestScore = normalizedMatches.reduce((max, m) => Math.max(max, m.totalScore), 0)
    let bestErr: number | null = null
    for (const m of normalizedMatches) {
      const v = Number(m.bestErrorKm)
      if (Number.isFinite(v) && v >= 0 && (bestErr === null || v < bestErr)) {
        bestErr = v
      }
    }
    return { total, wins, bestScore, bestErr }
  }, [normalizedMatches])

  const allowedModesList = useMemo(() => {
    const allowedSet = new Set<GeoModeId>(
      Array.isArray(rules.allowedModes) && rules.allowedModes.length > 0
        ? rules.allowedModes
        : GEOGUESS_MODES.map(m => m.id)
    )
    return GEOGUESS_MODES.filter(m => allowedSet.has(m.id))
  }, [rules.allowedModes])

  const allowedPowerSet = useMemo(
    () =>
      new Set<GeoPowerId>(
        Array.isArray(rules.allowedPowers) && rules.allowedPowers.length > 0
          ? rules.allowedPowers
          : ALL_GEOGUESS_POWER_IDS
      ),
    [rules.allowedPowers]
  )

  const allowedEventSet = useMemo(
    () =>
      new Set<GeoEventId>(
        Array.isArray(rules.allowedEvents) && rules.allowedEvents.length > 0
          ? rules.allowedEvents
          : ALL_GEOGUESS_EVENT_IDS
      ),
    [rules.allowedEvents]
  )

  const segmentLabel = SEGMENT_LABELS[String(data.segment || '')] || 'Ensino Escolar'
  const hoursLabel = rules.hoursEnabled
    ? `${rules.hoursStart || '07:00'} às ${rules.hoursEnd || '22:00'}`
    : 'Livre conforme rotina familiar'

  const nextRequirements: Array<{
    key: string
    label: string
    emoji: string
    current: number
    required: number
    met: boolean
  }> = Array.isArray(rankInfo?.nextRequirements) ? rankInfo.nextRequirements : []

  const getTabBadgeCount = (tabId: GeoFamilyTab): number => {
    if (tabId === 'passaporte') return passport.discoveredCountries.length
    if (tabId === 'expedicoes') return normalizedMatches.length
    if (tabId === 'guia') return tournaments.length
    return 0
  }

  return (
    <div className="space-y-5 sm:space-y-6 pb-8">
      {/* Official Explorer Passport Hero Card */}
      {passport && rankInfo && (
        <GeoPassportHeroCard
          playerName={playerDisplayName}
          turma={data.actor?.turma}
          passport={passport}
          rankInfo={rankInfo}
          frameId={cosmetics.frameId}
          cosmetics={cosmetics}
          avatarCompose={avatarCompose}
          asMainHeading
          readOnlyFamily
          studentFirstName={firstName}
          headerAction={
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-[10px] font-black uppercase tracking-wider">
              <Eye size={11} aria-hidden="true" /> Somente Leitura
            </span>
          }
        />
      )}

      {/* Family Navigation Tabs Dock — visible on ALL viewports (desktop, tablet & mobile) */}
      <div className="rounded-2xl sm:rounded-[1.35rem] bg-slate-950/80 border border-white/12 p-1.5 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_14px_34px_-18px_rgba(0,0,0,0.85)]">
        <div
          role="tablist"
          aria-label="Seções de acompanhamento do Impacto - Geo"
          style={{ scrollSnapType: 'inline proximity' }}
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar play-scroll-fade"
        >
          {GEO_FAMILY_TABS.map((tab, idx) => {
            const active = activeTab === tab.id
            const Icon = tab.icon
            const badgeCount = getTabBadgeCount(tab.id)
            return (
              <button
                key={tab.id}
                ref={el => {
                  tabRefs.current[tab.id] = el
                }}
                id={`geo-family-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                style={{ scrollSnapAlign: 'start' }}
                onClick={() => selectTab(tab.id)}
                onKeyDown={e => handleTabKeyDown(e, idx)}
                className={cn(
                  'relative flex-none md:flex-1 min-w-fit min-h-[44px] px-3.5 sm:px-4 py-2 rounded-xl border text-xs font-black inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-[-2px]',
                  active
                    ? tab.activeClass
                    : 'border-transparent bg-transparent text-slate-300 hover:text-white hover:bg-white/[0.06]'
                )}
              >
                <Icon
                  size={15}
                  aria-hidden={true}
                  className={cn('shrink-0', active ? tab.activeIconClass : tab.idleIconClass)}
                />
                <span className="sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
                {badgeCount > 0 && (
                  <span
                    className={cn(
                      'px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none tabular-nums',
                      active
                        ? 'bg-white/15 text-white border border-white/25'
                        : 'bg-white/[0.07] text-slate-300 border border-white/10'
                    )}
                  >
                    {badgeCount}
                  </span>
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'pointer-events-none absolute inset-x-3 bottom-0 h-[2.5px] rounded-full',
                      tab.activeIndicatorColor
                    )}
                  />
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Active Tab Panel */}
      <div role="tabpanel" aria-labelledby={`geo-family-tab-${activeTab}`} className="space-y-5">
        {/* ══════════════════════════════════════════════════════════════════
            TAB 1: RESUMO & EVOLUÇÃO
           ══════════════════════════════════════════════════════════════════ */}
        {activeTab === 'resumo' && (
          <div className="space-y-5">
            {/* Block A: Panorama de Desempenho Geográfico (6 clean cards) */}
            <section aria-labelledby="family-geo-kpi-heading" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div>
                  <h2
                    id="family-geo-kpi-heading"
                    className="text-base sm:text-lg font-black text-white play-display"
                  >
                    Panorama de Desempenho Geográfico
                  </h2>
                  <p className="text-xs text-slate-400">
                    Indicadores consolidados de {firstName} nas expedições do Colégio Impacto.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {/* 1. Expedições & Vitórias */}
                <article className="play-card rounded-2xl p-4 border border-white/12 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1.5">
                      <Compass size={13} className="text-cyan-300" aria-hidden="true" />
                      Expedições &amp; Vitórias
                    </span>
                    {matchesPlayed > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-black text-emerald-200 tabular-nums">
                        {winRatePct}% vitórias
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-2xl font-black text-white play-display tabular-nums">
                      <FormattedCounter value={matchesPlayed} />
                    </span>
                    <span className="text-xs font-bold text-slate-400 tabular-nums">
                      {matchesPlayed === 1 ? 'partida' : 'partidas'} •{' '}
                      <strong className="text-emerald-300">{totalWins}</strong>{' '}
                      {totalWins === 1 ? 'vitória' : 'vitórias'}
                    </span>
                  </div>
                </article>

                {/* 2. Precisão Geográfica */}
                <article className="play-card rounded-2xl p-4 border border-white/12 space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1.5">
                    <Target size={13} className="text-violet-300" aria-hidden="true" />
                    Precisão Geográfica
                  </span>
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-2xl font-black text-white play-display tabular-nums">
                      {effectiveBestErrorKm !== null ? formatDistanceKm(effectiveBestErrorKm) : '—'}
                    </span>
                    <span className="text-xs font-bold text-slate-400 tabular-nums">
                      melhor marca
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Erro médio:{' '}
                    <strong className="text-slate-200">
                      {avgErrorKm > 0 ? formatDistanceKm(avgErrorKm) : 'Sem registro'}
                    </strong>
                  </p>
                </article>

                {/* 3. Pontuação Recorde */}
                <article className="play-card rounded-2xl p-4 border border-white/12 space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1.5">
                    <Trophy size={13} className="text-amber-300" aria-hidden="true" />
                    Pontuação Recorde
                  </span>
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-2xl font-black text-amber-200 play-display tabular-nums">
                      {Number(passport.stats.bestScore || 0).toLocaleString('pt-BR')}
                    </span>
                    <span className="text-xs font-bold text-slate-400">pts</span>
                  </div>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Perfect Guesses (5K):{' '}
                    <strong className="text-amber-200">{Number(passport.stats.perfectGuesses || 0)}</strong>
                  </p>
                </article>

                {/* 4. Constância Diária */}
                <article className="play-card rounded-2xl p-4 border border-white/12 space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1.5">
                    <Flame size={13} className="text-orange-300" aria-hidden="true" />
                    Constância Diária
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-black text-white play-display tabular-nums">
                      {Number(passport.stats.dailyStreak || 0)}
                    </span>
                    <span className="text-xs font-bold text-slate-400">
                      {Number(passport.stats.dailyStreak || 0) === 1 ? 'dia seguido' : 'dias seguidos'}
                    </span>
                  </div>
                  <div>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold',
                        data.dailyCompletedToday
                          ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                          : 'bg-white/[0.05] border-white/12 text-slate-300'
                      )}
                    >
                      {data.dailyCompletedToday ? (
                        <>
                          <CheckCircle2 size={10} aria-hidden="true" /> Desafio de hoje concluído
                        </>
                      ) : (
                        <>
                          <Clock size={10} aria-hidden="true" /> Desafio de hoje ainda não feito
                        </>
                      )}
                    </span>
                  </div>
                </article>

                {/* 5. Cobertura Mundial */}
                <article className="play-card rounded-2xl p-4 border border-white/12 space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1.5">
                    <Globe size={13} className="text-emerald-300" aria-hidden="true" />
                    Cobertura Mundial
                  </span>
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-2xl font-black text-white play-display tabular-nums">
                      {passport.discoveredCountries.length}
                    </span>
                    <span className="text-xs font-bold text-slate-400">
                      {passport.discoveredCountries.length === 1 ? 'país carimbado' : 'países carimbados'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    {passport.discoveredDestinations.length} destinos •{' '}
                    <strong className="text-emerald-200">{completedMainContinentsCount}/7</strong> continentes
                  </p>
                </article>

                {/* 6. Recompensas no Geo */}
                <article className="play-card rounded-2xl p-4 border border-white/12 space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1.5">
                    <Sparkles size={13} className="text-cyan-300" aria-hidden="true" />
                    Recompensas no Geo
                  </span>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-xl font-black text-cyan-200 play-display tabular-nums">
                      +{Number(stats.xpEarned || 0).toLocaleString('pt-BR')} XP
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Moedas geradas para o perfil:{' '}
                    <strong className="text-amber-200">
                      +{Number(stats.coinsEarned || 0).toLocaleString('pt-BR')} moedas
                    </strong>
                  </p>
                </article>
              </div>
            </section>

            {/* Block B: Interactive 3D Globe (Read-Only) + Continental Progress */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <section
                aria-labelledby="family-globe-heading"
                className="lg:col-span-7 play-card rounded-3xl p-4 sm:p-5 border border-cyan-400/25 flex flex-col gap-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3
                      id="family-globe-heading"
                      className="text-base font-black text-white play-display flex items-center gap-2"
                    >
                      <Globe size={17} className="text-cyan-300" aria-hidden="true" />
                      Mapa 3D de Descobertas
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Gire o globo ou selecione um continente para visualizar os destinos descobertos.
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-[10px] font-black text-cyan-200 tabular-nums">
                    {globePins.length} {globePins.length === 1 ? 'ponto' : 'pontos'}
                  </span>
                </div>

                {/* Continent focus pills */}
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    aria-pressed={focusContinent === null}
                    onClick={() => setFocusContinent(null)}
                    className={cn(
                      'shrink-0 px-2.5 py-1 rounded-full border text-[11px] font-bold transition cursor-pointer',
                      focusContinent === null
                        ? 'bg-cyan-500/22 border-cyan-300/55 text-cyan-100'
                        : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08] hover:text-white'
                    )}
                  >
                    🌍 Mundo
                  </button>
                  {MAIN_CONTINENTS.map(cont => {
                    const meta = CONTINENT_META[cont]
                    const active = focusContinent === cont
                    return (
                      <button
                        key={cont}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFocusContinent(cont)}
                        className={cn(
                          'shrink-0 px-2.5 py-1 rounded-full border text-[11px] font-bold transition cursor-pointer inline-flex items-center gap-1',
                          active
                            ? 'bg-cyan-500/22 border-cyan-300/55 text-cyan-100'
                            : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08] hover:text-white'
                        )}
                      >
                        <span>{meta.emoji}</span>
                        <span>{meta.short}</span>
                      </button>
                    )
                  })}
                </div>

                <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-slate-950/70">
                  <GeoGlobe3D
                    pins={globePins}
                    focusContinent={focusContinent}
                    height={310}
                    interactive
                    showArcs={globePins.length > 1}
                  />
                  {globePins.length === 0 && (
                    <div className="px-4 py-2.5 bg-slate-950/85 border-t border-white/10 text-center text-[11px] text-slate-300">
                      Os pontos iluminados aparecerão no globo conforme {firstName} descobrir novos destinos.
                    </div>
                  )}
                </div>
              </section>

              <section
                aria-labelledby="family-continents-heading"
                className="lg:col-span-5 play-card rounded-3xl p-4 sm:p-5 border border-emerald-400/25 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3
                        id="family-continents-heading"
                        className="text-base font-black text-white play-display flex items-center gap-2"
                      >
                        <Award size={17} className="text-emerald-300" aria-hidden="true" />
                        Progresso por Continente
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {completedMainContinentsCount} de 7 continentes dominados
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-black text-emerald-200 tabular-nums">
                      {Math.round((completedMainContinentsCount / 7) * 100)}%
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {MAIN_CONTINENTS.map(cont => {
                      const p = continentProgress[cont] || { total: 0, discovered: 0 }
                      const target = getContinentMasteryTarget(p.total || 1)
                      const done = passport.completedContinents.includes(cont)
                      const pct = Math.min(100, Math.round((p.discovered / Math.max(1, target)) * 100))
                      const meta = CONTINENT_META[cont]
                      return (
                        <div key={cont} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-slate-200 inline-flex items-center gap-1.5 truncate">
                              <span>{meta.emoji}</span>
                              <span className="truncate">{meta.short}</span>
                            </span>
                            <span className="text-[11px] font-bold text-slate-300 tabular-nums shrink-0">
                              {done ? (
                                <span className="text-emerald-300 font-black">✓ Dominado</span>
                              ) : (
                                <>
                                  {p.discovered}/{target}{' '}
                                  <span className="text-slate-500">({pct}%)</span>
                                </>
                              )}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${pct > 0 ? Math.max(4, pct) : 0}%`,
                                backgroundColor: meta.color,
                              }}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {closestContinent && (
                    <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/25 px-3 py-2 text-[11px] text-slate-200">
                      <span className="text-slate-400">Mais próximo de dominar: </span>
                      <strong className="text-white">
                        {CONTINENT_META[closestContinent.continent].emoji}{' '}
                        {CONTINENT_META[closestContinent.continent].short}
                      </strong>{' '}
                      <span className="text-cyan-200 tabular-nums">
                        ({closestContinent.pct}% •{' '}
                        {closestContinent.remaining === 1
                          ? 'falta 1 destino'
                          : `faltam ${closestContinent.remaining} destinos`}
                        )
                      </span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => selectTab('passaporte')}
                  className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500/16 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-100 text-xs font-black inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  Abrir Passaporte Completo <ArrowRight size={14} aria-hidden="true" />
                </button>
              </section>
            </div>

            {/* Block C: Next Rank & Links + Recent Expeditions Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Next Rank + Shortcuts */}
              <section
                aria-labelledby="family-rank-heading"
                className="lg:col-span-5 play-card rounded-3xl p-4 sm:p-5 border border-violet-400/25 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-400/35 text-amber-200 flex items-center justify-center shrink-0">
                      <Crown size={17} aria-hidden="true" />
                    </span>
                    <div>
                      <h3 id="family-rank-heading" className="text-base font-black text-white play-display">
                        Próxima Patente
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        Evolução na carreira de explorador
                      </p>
                    </div>
                  </div>

                  {rankInfo.nextRank ? (
                    <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-black text-white inline-flex items-center gap-1.5">
                          <span>{rankInfo.nextRank.emoji}</span>
                          <span>{rankInfo.nextRank.title}</span>
                        </span>
                        <span className="text-xs font-black text-cyan-200 tabular-nums">
                          {rankInfo.progressPct}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-violet-400 via-cyan-400 to-emerald-400"
                          style={{ width: `${Math.max(4, Math.min(100, rankInfo.progressPct))}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-300 tabular-nums">
                        {rankInfo.xpNeeded > 0
                          ? `Faltam ${Number(rankInfo.xpNeeded).toLocaleString('pt-BR')} Geo XP para esta patente.`
                          : 'Geo XP necessário já foi atingido!'}
                      </p>
                      {nextRequirements.length > 0 && (
                        <div className="pt-2 border-t border-white/[0.08] space-y-1">
                          {nextRequirements.map(req => (
                            <div
                              key={req.key}
                              className="flex items-center justify-between gap-2 text-[11px] font-semibold tabular-nums"
                            >
                              <span className={req.met ? 'text-emerald-300' : 'text-slate-300'}>
                                {req.met ? '✓' : '○'} {req.emoji} {req.label}
                              </span>
                              <span className={req.met ? 'text-emerald-200' : 'text-slate-400'}>
                                {Math.min(req.current, req.required)}/{req.required}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-amber-500/12 border border-amber-400/35 p-4 text-center space-y-1">
                      <div className="text-2xl" aria-hidden="true">👑</div>
                      <p className="text-sm font-black text-amber-100">Patente Máxima Alcançada!</p>
                      <p className="text-[11px] text-amber-200/80">
                        {firstName} atingiu o topo da carreira no Impacto - Geo.
                      </p>
                    </div>
                  )}
                </div>

                {/* Quick follow-up links */}
                <div className="space-y-2 pt-3 border-t border-white/10">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Acompanhar Também
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    <Link
                      href={withPlayContext('/impacto-play/ranking?game=geoguess')}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-bold text-slate-200 hover:text-white transition"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Trophy size={13} className="text-amber-300" aria-hidden="true" />
                        Ranking Escolar (Geo)
                      </span>
                      <ArrowRight size={13} className="text-slate-400" aria-hidden="true" />
                    </Link>
                    <Link
                      href={withPlayContext('/impacto-play/missoes?game=geoguess')}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-bold text-slate-200 hover:text-white transition"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Target size={13} className="text-emerald-300" aria-hidden="true" />
                        Missões &amp; Conquistas Geo
                      </span>
                      <ArrowRight size={13} className="text-slate-400" aria-hidden="true" />
                    </Link>
                    <Link
                      href={withPlayContext('/impacto-play/historico?game=geo')}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-bold text-slate-200 hover:text-white transition"
                    >
                      <span className="inline-flex items-center gap-2">
                        <History size={13} className="text-cyan-300" aria-hidden="true" />
                        Histórico Completo do Play
                      </span>
                      <ArrowRight size={13} className="text-slate-400" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </section>

              {/* Recent Expeditions Preview */}
              <section
                aria-labelledby="family-recent-exp-heading"
                className="lg:col-span-7 play-card rounded-3xl p-4 sm:p-5 border border-white/12 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 id="family-recent-exp-heading" className="text-base font-black text-white play-display flex items-center gap-2">
                        <History size={17} className="text-violet-300" aria-hidden="true" />
                        Últimas Expedições
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        Resultados recentes registrados na conta de {firstName}
                      </p>
                    </div>
                  </div>

                  {normalizedMatches.length === 0 ? (
                    <div className="rounded-2xl bg-slate-950/60 border border-white/10 px-4 py-10 text-center space-y-2">
                      <div className="text-3xl" aria-hidden="true">🧭</div>
                      <p className="text-sm font-bold text-white">Nenhuma expedição concluída ainda</p>
                      <p className="text-xs text-slate-400 max-w-sm mx-auto">
                        Quando {firstName} finalizar partidas no Impacto - Geo, os placares, precisões e destinos acertados aparecerão aqui.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {normalizedMatches.slice(0, 3).map(match => (
                        <article
                          key={match.key}
                          className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/12 flex items-center justify-center text-xl shrink-0">
                              {match.modeEmoji}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <h4 className="text-sm font-black text-white truncate">
                                  {match.modeName}
                                </h4>
                                {match.isWinner && (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/18 border border-emerald-400/40 text-[10px] font-black text-emerald-200">
                                    Vitória
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                                <span>{formatDateTimeBr(match.timestamp)}</span>
                                <span>• #{match.finalRank}º lugar</span>
                                <span>• {match.countriesHit} {match.countriesHit === 1 ? 'país' : 'países'}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 tabular-nums">
                            <span className="text-sm font-black text-white">
                              {match.totalScore.toLocaleString('pt-BR')} pts
                            </span>
                            <span className="text-[11px] font-bold text-cyan-200">
                              {formatErrorValue(match.bestErrorKm)} • +{match.geoXpAwarded} Geo XP
                            </span>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>

                {normalizedMatches.length > 0 && (
                  <button
                    type="button"
                    onClick={() => selectTab('expedicoes')}
                    className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-violet-500/16 hover:bg-violet-500/25 border border-violet-400/35 text-violet-100 text-xs font-black inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    Ver todas as expedições ({normalizedMatches.length}) <ArrowRight size={14} aria-hidden="true" />
                  </button>
                )}
              </section>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            TAB 2: PASSAPORTE & ÁLBUM
           ══════════════════════════════════════════════════════════════════ */}
        {activeTab === 'passaporte' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <p className="text-xs text-slate-400">
                Visualização completa das medalhas, continentes, carimbos, monumentos e carreira de {firstName}.
              </p>
              <Link
                href={withPlayContext('/impacto-play/missoes?game=geoguess')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-100 text-xs font-black transition"
              >
                <Target size={13} aria-hidden="true" /> Missões &amp; Conquistas Geo →
              </Link>
            </div>

            <GeoPassportPanel
              playerName={playerDisplayName}
              turma={data.actor?.turma}
              passport={passport}
              rankInfo={rankInfo}
              continentProgress={continentProgress}
              frameId={cosmetics.frameId}
              cosmetics={cosmetics}
              avatarCompose={avatarCompose}
              hideHeroCard
              readOnlyFamily
              studentFirstName={firstName}
            />
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            TAB 3: EXPEDIÇÕES
           ══════════════════════════════════════════════════════════════════ */}
        {activeTab === 'expedicoes' && (
          <section ref={expeditionsSectionRef} className="space-y-4">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="play-card rounded-2xl p-3.5 border border-white/12">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Total Registrado
                </div>
                <div className="mt-1 text-xl font-black text-white tabular-nums">
                  {expeditionsSummary.total}
                </div>
              </div>
              <div className="play-card rounded-2xl p-3.5 border border-white/12">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Vitórias
                </div>
                <div className="mt-1 text-xl font-black text-emerald-300 tabular-nums">
                  {expeditionsSummary.wins}
                </div>
              </div>
              <div className="play-card rounded-2xl p-3.5 border border-white/12">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Melhor Pontuação
                </div>
                <div className="mt-1 text-xl font-black text-amber-200 tabular-nums">
                  {expeditionsSummary.bestScore.toLocaleString('pt-BR')}
                </div>
              </div>
              <div className="play-card rounded-2xl p-3.5 border border-white/12">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Melhor Precisão
                </div>
                <div className="mt-1 text-xl font-black text-cyan-200 tabular-nums">
                  {expeditionsSummary.bestErr !== null ? formatDistanceKm(expeditionsSummary.bestErr) : '—'}
                </div>
              </div>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div
                role="group"
                aria-label="Filtrar expedições por formato"
                className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-950/80 border border-white/10"
              >
                {(
                  [
                    { id: 'all', label: `Todas (${normalizedMatches.length})` },
                    { id: 'solo', label: 'Solo & Desafios' },
                    { id: 'multi', label: 'Multiplayer' },
                  ] as const
                ).map(opt => {
                  const active = matchFilter === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setMatchFilter(opt.id)
                        setExpeditionsPage(1)
                      }}
                      className={cn(
                        'px-3 py-1.5 rounded-lg text-[11px] font-black transition cursor-pointer',
                        active
                          ? 'bg-violet-500/24 border border-violet-400/50 text-white'
                          : 'border border-transparent text-slate-400 hover:text-white hover:bg-white/[0.05]'
                      )}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>

              <Link
                href={withPlayContext('/impacto-play/historico?game=geo')}
                className="text-xs font-bold text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1"
              >
                Histórico unificado <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>

            {filteredMatches.length === 0 ? (
              <div className="play-card rounded-3xl p-8 text-center space-y-2 border border-white/12">
                <div className="text-3xl" aria-hidden="true">🗺️</div>
                <h3 className="text-sm font-black text-white">Nenhuma expedição encontrada</h3>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  {normalizedMatches.length === 0
                    ? `Assim que ${firstName} concluir uma partida no Impacto - Geo, o relatório completo aparecerá aqui.`
                    : 'Nenhuma expedição corresponde ao filtro selecionado.'}
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  {paginatedMatches.map(match => (
                    <article
                      key={match.key}
                      className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-white/12 space-y-3.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/12 flex items-center justify-center text-2xl shrink-0">
                            {match.modeEmoji}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="text-sm sm:text-base font-black text-white truncate">
                                {match.modeName}
                              </h3>
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full border text-[10px] font-black uppercase',
                                  match.isMulti
                                    ? 'bg-violet-500/18 border-violet-400/35 text-violet-200'
                                    : 'bg-cyan-500/15 border-cyan-400/30 text-cyan-200'
                                )}
                              >
                                {match.isMulti ? 'Multiplayer' : 'Solo'}
                              </span>
                              {match.isWinner && (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-black text-emerald-200">
                                  🏆 Vitória
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 mt-0.5 inline-flex items-center gap-1.5 tabular-nums">
                              <Calendar size={11} aria-hidden="true" />
                              {formatDateTimeBr(match.timestamp)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className="px-2.5 py-1 rounded-xl bg-white/[0.06] border border-white/12 text-xs font-black text-white">
                            #{match.finalRank}º
                          </span>
                          <span className="px-2.5 py-1 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-xs font-black text-cyan-200">
                            +{match.geoXpAwarded} Geo XP
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                        <div className="rounded-xl bg-slate-950/65 border border-white/[0.08] px-2.5 py-2">
                          <div className="text-[10px] font-semibold text-slate-400">Pontuação</div>
                          <div className="text-xs sm:text-sm font-black text-white tabular-nums mt-0.5">
                            {match.totalScore.toLocaleString('pt-BR')} pts
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-950/65 border border-white/[0.08] px-2.5 py-2">
                          <div className="text-[10px] font-semibold text-slate-400">Melhor Precisão</div>
                          <div className="text-xs sm:text-sm font-black text-cyan-200 tabular-nums mt-0.5">
                            {formatErrorValue(match.bestErrorKm)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-950/65 border border-white/[0.08] px-2.5 py-2">
                          <div className="text-[10px] font-semibold text-slate-400">Erro Médio</div>
                          <div className="text-xs sm:text-sm font-black text-slate-200 tabular-nums mt-0.5">
                            {formatErrorValue(match.avgErrorKm)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-950/65 border border-white/[0.08] px-2.5 py-2">
                          <div className="text-[10px] font-semibold text-slate-400">Países</div>
                          <div className="text-xs sm:text-sm font-black text-emerald-200 tabular-nums mt-0.5">
                            {match.countriesHit}
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-950/65 border border-white/[0.08] px-2.5 py-2 col-span-2 sm:col-span-1">
                          <div className="text-[10px] font-semibold text-slate-400">Perfect (5K)</div>
                          <div className="text-xs sm:text-sm font-black text-amber-200 tabular-nums mt-0.5">
                            {match.perfectGuesses}
                          </div>
                        </div>
                      </div>

                      {(match.moments.length > 0 || match.powersUsed.length > 0) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/[0.08]">
                          {match.moments.map(mid => {
                            const momentDef = GEOGUESS_MOMENTS[mid]
                            if (!momentDef) return null
                            return (
                              <span
                                key={`mom-${mid}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/14 border border-amber-400/30 text-[10px] font-black text-amber-200"
                              >
                                <span aria-hidden="true">{momentDef.emoji}</span>
                                {momentDef.label}
                              </span>
                            )
                          })}
                          {match.powersUsed.map(pid => {
                            const pDef = GEOGUESS_POWERS[pid]
                            if (!pDef) return null
                            return (
                              <span
                                key={`pow-${pid}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/12 text-[10px] font-bold text-slate-200"
                              >
                                <span aria-hidden="true">{pDef.emoji}</span>
                                {pDef.name}
                              </span>
                            )
                          })}
                        </div>
                      )}
                    </article>
                  ))}
                </div>

                <PlayPaginationBar
                  accent="violet"
                  variant="docked"
                  currentPage={safeExpeditionsPage}
                  totalItems={filteredMatches.length}
                  pageSize={EXPEDITIONS_PAGE_SIZE}
                  onPageChange={nextPage => {
                    setExpeditionsPage(Math.min(Math.max(1, nextPage), totalExpeditionPages))
                    expeditionsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }}
                  itemLabel={{ singular: 'expedição', plural: 'expedições' }}
                  ariaLabel="Paginação das expedições"
                  className="rounded-2xl border border-white/10"
                />
              </>
            )}
          </section>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            TAB 4: TORNEIOS & GUIA
           ══════════════════════════════════════════════════════════════════ */}
        {activeTab === 'guia' && (
          <div className="space-y-5">
            {/* Section 1: School Rules & Transparency */}
            <section className="play-card rounded-3xl p-5 border border-cyan-400/25 space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-cyan-500/18 border border-cyan-400/35 text-cyan-200 flex items-center justify-center shrink-0">
                  <ShieldCheck size={18} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base sm:text-lg font-black text-white play-display">
                    Regras &amp; Configuração da Escola
                  </h2>
                  <p className="text-xs text-slate-400">
                    Parâmetros pedagógicos e de segurança definidos pelo Colégio Impacto.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Status do Impacto - Geo
                  </div>
                  <div
                    className={cn(
                      'text-sm font-black inline-flex items-center gap-1.5',
                      rules.enabled !== false ? 'text-emerald-300' : 'text-amber-300'
                    )}
                  >
                    {rules.enabled !== false ? (
                      <>
                        <CheckCircle2 size={14} aria-hidden="true" /> Ativo para alunos
                      </>
                    ) : (
                      <>
                        <Lock size={14} aria-hidden="true" /> Pausado pela escola
                      </>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Segmento Pedagógico
                  </div>
                  <div className="text-sm font-black text-white">{segmentLabel}</div>
                </div>

                <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Horário Permitido
                  </div>
                  <div className="text-sm font-black text-white">{hoursLabel}</div>
                </div>

                <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1">
                    <Users size={11} aria-hidden="true" /> Salas Multiplayer
                  </div>
                  <div className="text-sm font-black text-white">
                    {rules.allowStudentCreateRoom !== false
                      ? 'Permitidas para alunos'
                      : 'Somente professores'}
                  </div>
                </div>

                <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Modo 360° &amp; Recursos
                  </div>
                  <div className="text-xs font-bold text-slate-200 leading-snug">
                    {rules.infiniteModeEnabled !== false ? 'Street View 360° ativo' : 'Apenas acervo curado'} •{' '}
                    {rules.powersEnabled !== false ? 'Poderes ativos' : 'Poderes pausados'} •{' '}
                    {rules.eventsEnabled !== false ? 'Eventos ativos' : 'Eventos pausados'}
                  </div>
                </div>

                <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1">
                    <Flag size={11} aria-hidden="true" /> Acervo Verificado
                  </div>
                  <div className="text-sm font-black text-cyan-200 tabular-nums">
                    {Number(catalogSummary.totalApproved || 0)} destinos aprovados
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    {Number(catalogSummary.brazilCount || 0)} no Brasil
                  </div>
                </div>
              </div>
            </section>

            {/* Section 2: School Tournaments */}
            <section className="play-card rounded-3xl p-5 border border-amber-400/25 space-y-4">
              <div>
                <h2 className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2">
                  <Trophy size={18} className="text-amber-300" aria-hidden="true" />
                  Torneios Escolares &amp; Interclasses
                </h2>
                <p className="text-xs text-slate-400">
                  Disputas sazonais saudáveis organizadas entre turmas e segmentos.
                </p>
              </div>

              {tournaments.length === 0 ? (
                <div className="rounded-2xl bg-slate-950/60 border border-white/10 p-6 text-center space-y-1.5">
                  <Crown size={26} className="text-amber-300/80 mx-auto" aria-hidden="true" />
                  <p className="text-xs text-slate-300 max-w-md mx-auto">
                    Nenhum torneio escolar programado no momento. Quando a escola abrir um campeonato interclasses, as datas e premiações aparecerão aqui.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {tournaments.map((t: any) => {
                    const st = getTournamentStatusLabel(t.status)
                    return (
                      <article
                        key={t.id}
                        className="rounded-2xl bg-slate-950/70 border border-amber-400/25 p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-black text-white">{t.title}</h3>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full border text-[10px] font-black uppercase shrink-0',
                              st.className
                            )}
                          >
                            {st.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">{t.description}</p>
                        <div className="text-[11px] font-bold text-cyan-200 flex items-center gap-1.5 flex-wrap">
                          <MapPin size={12} aria-hidden="true" />
                          <span>
                            Prêmio: +{t.rewardXp} XP • +{t.rewardCoins} moedas
                            {t.rewardTitle ? ` • Título: ${t.rewardTitle}` : ''}
                          </span>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>

            {/* Section 3: Current Explorer Equipment (Read-Only) */}
            <section className="play-card rounded-3xl p-5 border border-white/12 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base sm:text-lg font-black text-white play-display">
                    Equipamento Atual de {firstName}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Itens cosméticos equipados no passaporte e nas partidas (somente visualização).
                  </p>
                </div>
                {shopCatalog.length > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/12 text-[11px] font-black text-slate-200 tabular-nums">
                    {unlockedCosmetics.length}/{shopCatalog.length} desbloqueados
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {COSMETIC_SLOTS.map(({ category, field }) => {
                  const catMeta = GEO_COSMETIC_CATEGORY_META[category]
                  const item = getGeoCosmeticById(cosmetics[field])
                  const rarityMeta = item ? RARITY_BADGE_META[item.rarity] : RARITY_BADGE_META.common
                  return (
                    <div
                      key={category}
                      className="rounded-2xl bg-slate-950/65 border border-white/10 p-3.5 flex items-center gap-3"
                    >
                      <span
                        className="w-11 h-11 rounded-xl border border-white/15 flex items-center justify-center text-2xl shrink-0"
                        style={{ backgroundColor: item ? `${item.accentColor}26` : 'rgba(255,255,255,0.06)' }}
                      >
                        {item?.emoji || catMeta.emoji}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                          {catMeta.label}
                        </div>
                        <div className="text-sm font-black text-white truncate">
                          {item?.name || 'Padrão'}
                        </div>
                        <span
                          className={cn(
                            'mt-1 inline-flex px-1.5 py-0.5 rounded-md border text-[9px] font-black uppercase',
                            rarityMeta.className
                          )}
                        >
                          {rarityMeta.label}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>

            {/* Section 4: Collapsible Read-Only Guides (<details> per Modern Web Guidance) */}
            <section className="space-y-3" aria-label="Guias educativos do jogo">
              <details className="group play-card rounded-3xl border border-white/12 overflow-hidden">
                <summary className="list-none cursor-pointer p-5 flex items-center justify-between gap-3 select-none hover:bg-white/[0.02] transition-colors">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-200 flex items-center justify-center shrink-0">
                      <Compass size={17} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm sm:text-base font-black text-white">
                        Modos de Expedição &amp; Desafios Ativos na Escola
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {allowedModesList.length} formatos pedagógicos disponíveis atualmente
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    size={18}
                    aria-hidden="true"
                    className="text-slate-400 shrink-0 transition-transform duration-200 group-open:rotate-180"
                  />
                </summary>
                <div className="px-5 pb-5 pt-2 border-t border-white/10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {allowedModesList.map(mode => {
                    const gMeta = MODE_GROUP_META[mode.group] || MODE_GROUP_META.aventura
                    return (
                      <article
                        key={mode.id}
                        className="rounded-2xl bg-slate-950/65 border border-white/10 p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xl shrink-0" aria-hidden="true">{mode.emoji}</span>
                            <h3 className="text-xs sm:text-sm font-black text-white truncate">
                              {mode.name}
                            </h3>
                          </div>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full border text-[9px] font-black uppercase shrink-0',
                              gMeta.badgeClass
                            )}
                          >
                            {gMeta.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 leading-relaxed">
                          {mode.description}
                        </p>
                      </article>
                    )
                  })}
                </div>
              </details>

              <details className="group play-card rounded-3xl border border-white/12 overflow-hidden">
                <summary className="list-none cursor-pointer p-5 flex items-center justify-between gap-3 select-none hover:bg-white/[0.02] transition-colors">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 flex items-center justify-center shrink-0">
                      <Sparkles size={17} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm sm:text-base font-black text-white">
                        Poderes Estratégicos ({ALL_GEOGUESS_POWER_IDS.length}) &amp; Eventos de Rodada ({ALL_GEOGUESS_EVENT_IDS.length})
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Guia informativo das mecânicas pedagógicas e de equilíbrio (sem simulação de áudio)
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    size={18}
                    aria-hidden="true"
                    className="text-slate-400 shrink-0 transition-transform duration-200 group-open:rotate-180"
                  />
                </summary>
                <div className="px-5 pb-5 pt-3 border-t border-white/10 space-y-5">
                  <div className="space-y-3">
                    <h3 className="text-xs font-black uppercase tracking-wider text-amber-200">
                      Poderes Estratégicos
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {ALL_GEOGUESS_POWER_IDS.map(pid => {
                        const p = GEOGUESS_POWERS[pid]
                        const enabled = rules.powersEnabled !== false && allowedPowerSet.has(pid)
                        const rMeta = RARITY_BADGE_META[p.rarity]
                        return (
                          <article
                            key={pid}
                            className={cn(
                              'rounded-2xl bg-slate-950/65 border p-3.5 space-y-2',
                              enabled ? 'border-white/12' : 'border-white/[0.06] opacity-65'
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xl shrink-0" aria-hidden="true">{p.emoji}</span>
                                <div className="min-w-0">
                                  <h4 className="text-xs font-black text-white truncate">{p.name}</h4>
                                  <span className="text-[10px] font-bold text-amber-200/90 inline-flex items-center gap-0.5 tabular-nums">
                                    <Zap size={9} aria-hidden="true" /> {p.energyCost} energia • {p.maxPerMatch}×/partida
                                  </span>
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-1 shrink-0">
                                <span className={cn('px-1.5 py-0.5 rounded-md border text-[9px] font-black uppercase', rMeta.className)}>
                                  {rMeta.label}
                                </span>
                                <span
                                  className={cn(
                                    'text-[9px] font-bold',
                                    enabled ? 'text-emerald-300' : 'text-amber-300'
                                  )}
                                >
                                  {enabled ? 'Ativo' : 'Pausado pela escola'}
                                </span>
                              </div>
                            </div>
                            <p className="text-[11px] text-slate-300 leading-relaxed">{p.description}</p>
                            <p className="text-[10px] text-cyan-200/80 flex items-start gap-1">
                              <Shield size={10} className="shrink-0 mt-0.5 text-cyan-300" aria-hidden="true" />
                              <span>{p.competitiveBalanceNote}</span>
                            </p>
                          </article>
                        )
                      })}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-xs font-black uppercase tracking-wider text-cyan-200">
                      Eventos Especiais de Rodada
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {ALL_GEOGUESS_EVENT_IDS.map(eid => {
                        const ev = GEOGUESS_EVENTS[eid]
                        const enabled = rules.eventsEnabled !== false && allowedEventSet.has(eid)
                        return (
                          <article
                            key={eid}
                            className={cn(
                              'rounded-2xl bg-slate-950/65 border p-3.5 space-y-1.5',
                              enabled ? 'border-white/12' : 'border-white/[0.06] opacity-65'
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xl shrink-0" aria-hidden="true">{ev.emoji}</span>
                                <h4 className="text-xs font-black text-white truncate">{ev.name}</h4>
                              </div>
                              <span
                                className={cn(
                                  'text-[9px] font-bold shrink-0',
                                  enabled ? 'text-emerald-300' : 'text-amber-300'
                                )}
                              >
                                {enabled ? 'Ativo' : 'Pausado pela escola'}
                              </span>
                            </div>
                            <p className="text-[11px] font-bold text-cyan-200/90">{ev.tagline}</p>
                            <p className="text-[11px] text-slate-300 leading-relaxed">{ev.description}</p>
                          </article>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </details>
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
