'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowUpDown,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Compass,
  Crown,
  Flag,
  Flame,
  Globe,
  Lock,
  MapPin,
  Navigation,
  Search,
  Sparkles,
  Target,
  Trophy,
  X,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { PlayPaginationBar } from '@/components/impacto-play/PlayPaginationBar'
import { FormattedCounter } from '@/components/impacto-play/ranking/FormattedCounter'
import { getGeoCosmeticById } from '@/lib/impacto-play/geoguess/cosmetics'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import {
  ALL_GEO_CONTINENTS,
  CONTINENT_META,
  GEOGUESS_RANKS,
  GEO_CAREER_ERA_META,
  GEO_CAREER_PRESETS,
  countryCodeToFlagEmoji,
  type GeoCareerProgressionConfig,
  type GeoContinent,
  type GeoCosmeticsSelection,
  type GeoPassportCountry,
  type GeoPassportData,
  type GeoRankEra,
  type GeoRankRequirementCheck,
  type GeoSoloMedalTier,
} from '@/lib/impacto-play/geoguess/types'
import {
  GEO_MEDAL_ORDER,
  GEO_MEDAL_TIERS,
  getContinentMasteryTarget,
  getMedalMeta,
  getNextMedalInfo,
} from '@/lib/impacto-play/geoguess/scopes'
import { formatDistanceKm, reconcilePassportBestErrorKm } from '@/lib/impacto-play/geoguess/scoring'
import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'

export interface GeoPassportRankInfoProp {
  rank: any
  nextRank: any
  progressPct: number
  xpProgressPct?: number
  xpNeeded: number
  blockedByMilestones?: boolean
  nextRequirements?: GeoRankRequirementCheck[]
  missingNextRequirements?: GeoRankRequirementCheck[]
  careerConfig?: GeoCareerProgressionConfig
  ranks?: Array<any>
}

export interface GeoPassportHeroCardProps {
  playerName: string
  turma?: string
  passport: GeoPassportData
  rankInfo: GeoPassportRankInfoProp
  frameId?: string
  cosmetics?: GeoCosmeticsSelection
  avatarCompose?: {
    avatarUrl?: string | null
    backgroundUrl?: string | null
    borderUrl?: string | null
    stickerUrls?: string[]
    passivePowerIds?: PassivePowerId[]
  }
  asMainHeading?: boolean
  headerAction?: React.ReactNode
  readOnlyFamily?: boolean
  studentFirstName?: string
  isStaffMode?: boolean
  coins?: number
}

interface GeoPassportPanelProps {
  playerName: string
  turma?: string
  passport: GeoPassportData
  rankInfo: GeoPassportRankInfoProp
  continentProgress: Record<string, { total: number; discovered: number }>
  frameId?: string
  cosmetics?: GeoCosmeticsSelection
  avatarCompose?: {
    avatarUrl?: string | null
    backgroundUrl?: string | null
    borderUrl?: string | null
    stickerUrls?: string[]
    passivePowerIds?: PassivePowerId[]
  }
  hideHeroCard?: boolean
  readOnlyFamily?: boolean
  studentFirstName?: string
}

const CAREER_PRESET_LABELS: Record<string, { label: string; emoji: string; badgeClass: string }> = {
  padrao: { label: 'Padrão', emoji: '🌱', badgeClass: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200' },
  dificil: { label: 'Difícil', emoji: '🔥', badgeClass: 'bg-orange-500/15 border-orange-400/35 text-orange-200' },
  extremo: { label: 'Extremo', emoji: '💀', badgeClass: 'bg-rose-500/18 border-rose-400/40 text-rose-200' },
  lendario: { label: 'Lendário', emoji: '👑', badgeClass: 'bg-amber-500/18 border-amber-400/45 text-amber-200' },
  personalizado: { label: 'Personalizado', emoji: '⚙️', badgeClass: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200' },
}

const MEDALS_PAGE_SIZE = 6
const STAMPS_PAGE_SIZE = 16
const MONUMENTS_PAGE_SIZE = 8
const MAIN_CONTINENTS = ALL_GEO_CONTINENTS.filter(c => c !== 'Antártida')
const MEDAL_THRESHOLDS = GEO_MEDAL_TIERS.map(t => t.minPct)

type MedalFilter = 'all' | Exclude<GeoSoloMedalTier, 'none'>
type StampSort = 'precision' | 'visits' | 'name'
type AlbumSort = 'recent' | 'precision' | 'name'

interface FrameTheme {
  card: string
  topFoil: string
  orbPrimary: string
  orbSecondary: string
  xpGlow: string
  progressBar: string
}

const FRAME_THEMES: Record<string, FrameTheme> = {
  frame_classic: {
    card: 'from-[#0b1736]/95 via-[#091229]/95 to-[#16133a]/95 border-cyan-400/35 shadow-[0_24px_64px_-22px_rgba(6,182,212,0.35)]',
    topFoil: 'from-transparent via-cyan-300/75 to-transparent',
    orbPrimary: 'bg-cyan-500/20',
    orbSecondary: 'bg-indigo-500/25',
    xpGlow:
      'from-amber-500/18 via-slate-950/75 to-cyan-500/12 border-amber-300/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_12px_32px_-12px_rgba(245,158,11,0.3)]',
    progressBar: 'from-cyan-400 via-emerald-400 to-amber-300',
  },
  frame_emerald: {
    card: 'from-[#06251f]/95 via-[#07191f]/95 to-[#0b2732]/95 border-emerald-400/45 shadow-[0_24px_64px_-22px_rgba(16,185,129,0.38)]',
    topFoil: 'from-transparent via-emerald-300/80 to-transparent',
    orbPrimary: 'bg-emerald-500/22',
    orbSecondary: 'bg-teal-400/20',
    xpGlow:
      'from-emerald-500/18 via-slate-950/75 to-amber-400/15 border-emerald-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_12px_32px_-12px_rgba(16,185,129,0.32)]',
    progressBar: 'from-emerald-400 via-teal-300 to-amber-300',
  },
  frame_burgundy: {
    card: 'from-[#280c1c]/95 via-[#130c22]/95 to-[#200d31]/95 border-rose-400/45 shadow-[0_24px_64px_-22px_rgba(244,63,94,0.38)]',
    topFoil: 'from-transparent via-rose-300/80 to-transparent',
    orbPrimary: 'bg-rose-500/22',
    orbSecondary: 'bg-fuchsia-500/20',
    xpGlow:
      'from-rose-500/18 via-slate-950/75 to-amber-400/15 border-rose-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_12px_32px_-12px_rgba(244,63,94,0.32)]',
    progressBar: 'from-rose-400 via-fuchsia-400 to-amber-300',
  },
  frame_aurum: {
    card: 'from-[#271b07]/95 via-[#141118]/95 to-[#261605]/95 border-amber-300/55 shadow-[0_24px_64px_-22px_rgba(250,204,21,0.42)]',
    topFoil: 'from-transparent via-amber-200/90 to-transparent',
    orbPrimary: 'bg-amber-400/22',
    orbSecondary: 'bg-yellow-500/16',
    xpGlow:
      'from-amber-400/25 via-slate-950/75 to-yellow-500/16 border-amber-300/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_12px_32px_-12px_rgba(250,204,21,0.4)]',
    progressBar: 'from-amber-300 via-yellow-300 to-orange-400',
  },
}

const MEDAL_CARD_STYLES: Record<
  GeoSoloMedalTier,
  { border: string; foil: string; glow: string; bar: string }
> = {
  platinum: {
    border: 'border-cyan-300/45 hover:border-cyan-200/75',
    foil: 'from-transparent via-cyan-200/90 to-fuchsia-300/80',
    glow: 'shadow-[0_14px_34px_-16px_rgba(103,232,249,0.48)]',
    bar: 'from-cyan-300 via-fuchsia-300 to-emerald-200',
  },
  gold: {
    border: 'border-amber-400/45 hover:border-amber-300/75',
    foil: 'from-transparent via-amber-300/90 to-transparent',
    glow: 'shadow-[0_14px_34px_-16px_rgba(250,204,21,0.42)]',
    bar: 'from-yellow-300 via-amber-400 to-orange-400',
  },
  silver: {
    border: 'border-slate-300/35 hover:border-slate-200/65',
    foil: 'from-transparent via-slate-200/80 to-transparent',
    glow: 'shadow-[0_14px_34px_-16px_rgba(203,213,225,0.32)]',
    bar: 'from-slate-400 via-slate-100 to-slate-300',
  },
  bronze: {
    border: 'border-orange-400/40 hover:border-orange-300/70',
    foil: 'from-transparent via-orange-300/80 to-transparent',
    glow: 'shadow-[0_14px_34px_-16px_rgba(251,146,60,0.36)]',
    bar: 'from-amber-700 via-orange-400 to-amber-500',
  },
  none: {
    border: 'border-white/12 hover:border-white/25',
    foil: 'from-transparent via-white/25 to-transparent',
    glow: '',
    bar: 'from-cyan-500/80 to-indigo-400/80',
  },
}

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

function formatShortDatePtBr(iso?: string | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return SHORT_DATE_FORMATTER.format(date).replace(/\.$/g, '')
}

function getPrecisionTier(km: number | null): { label: string; badge: string; pillClass: string } {
  if (km === null) {
    return {
      label: 'Sem registro',
      badge: 'Aguardando palpite',
      pillClass: 'bg-slate-500/15 border-white/15 text-slate-300',
    }
  }
  if (km <= 5) {
    return {
      label: 'Mira Orbital',
      badge: 'Lendário',
      pillClass: 'bg-fuchsia-500/20 border-fuchsia-400/45 text-fuchsia-200',
    }
  }
  if (km <= 25) {
    return {
      label: 'Olhar de Águia',
      badge: 'Cirúrgico',
      pillClass: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200',
    }
  }
  if (km <= 150) {
    return {
      label: 'Navegador Fino',
      badge: 'Preciso',
      pillClass: 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200',
    }
  }
  return {
    label: 'Em Evolução',
    badge: 'Explorando',
    pillClass: 'bg-violet-500/20 border-violet-400/45 text-violet-200',
  }
}

function getErrorPrecisionBadge(km: number): { label: string; className: string } {
  const value = Number.isFinite(km) && km >= 0 ? km : 0
  if (value <= 5) {
    return {
      label: formatDistanceKm(value),
      className: 'bg-fuchsia-500/18 border-fuchsia-400/45 text-fuchsia-200',
    }
  }
  if (value <= 25) {
    return {
      label: formatDistanceKm(value),
      className: 'bg-emerald-500/18 border-emerald-400/45 text-emerald-200',
    }
  }
  if (value <= 150) {
    return {
      label: formatDistanceKm(value),
      className: 'bg-cyan-500/18 border-cyan-400/40 text-cyan-200',
    }
  }
  return {
    label: formatDistanceKm(value),
    className: 'bg-white/[0.06] border-white/15 text-slate-300',
  }
}

function scrollRefIntoView(el: HTMLElement | null) {
  if (!el) return
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  requestAnimationFrame(() => {
    el.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'nearest',
    })
  })
}

export const GeoPassportHeroCard: React.FC<GeoPassportHeroCardProps> = ({
  playerName,
  turma,
  passport,
  rankInfo,
  frameId = 'frame_classic',
  cosmetics,
  avatarCompose,
  asMainHeading = false,
  headerAction,
  readOnlyFamily = false,
  studentFirstName,
  isStaffMode = false,
  coins = 0,
}) => {
  const studentLabel = studentFirstName?.trim() || playerName.split(' ')[0] || 'o estudante'
  const reducedMotion = useReducedMotion()
  const theme = FRAME_THEMES[frameId] || FRAME_THEMES.frame_classic

  const effectiveBestErrorKm = useMemo(() => reconcilePassportBestErrorKm(passport), [passport])

  const bestPrecisionTarget = useMemo(() => {
    if (effectiveBestErrorKm === null) return null
    let bestMon: { label: string; flag: string; diff: number } | null = null
    for (const m of passport.discoveredMonuments || []) {
      const v = Number(m?.bestErrorKm)
      if (!Number.isFinite(v) || v < 0) continue
      const diff = Math.abs(v - effectiveBestErrorKm)
      if (!bestMon || diff < bestMon.diff) {
        bestMon = { label: m.name, flag: countryCodeToFlagEmoji(m.countryCode), diff }
      }
    }
    if (bestMon && bestMon.diff <= 0.05) {
      return { label: bestMon.label, flag: bestMon.flag }
    }
    let bestCountry: { label: string; flag: string; diff: number } | null = null
    for (const c of passport.discoveredCountries || []) {
      const v = Number(c?.bestErrorKm)
      if (!Number.isFinite(v) || v < 0) continue
      const diff = Math.abs(v - effectiveBestErrorKm)
      if (!bestCountry || diff < bestCountry.diff) {
        bestCountry = { label: c.name, flag: countryCodeToFlagEmoji(c.code), diff }
      }
    }
    if (bestCountry && bestCountry.diff <= 0.05) {
      return { label: bestCountry.label, flag: bestCountry.flag }
    }
    return bestMon
      ? { label: bestMon.label, flag: bestMon.flag }
      : bestCountry
        ? { label: bestCountry.label, flag: bestCountry.flag }
        : null
  }, [effectiveBestErrorKm, passport.discoveredCountries, passport.discoveredMonuments])

  const precisionTier = useMemo(() => getPrecisionTier(effectiveBestErrorKm), [effectiveBestErrorKm])

  const completedMainContinentsCount = useMemo(
    () => MAIN_CONTINENTS.filter(c => passport.completedContinents.includes(c)).length,
    [passport.completedContinents]
  )

  const soloMedalCount = useMemo(() => {
    return Object.values(passport.soloMedals || {}).filter(r => r && r.medal !== 'none').length
  }, [passport.soloMedals])

  const equippedTitle = useMemo(() => {
    if (!cosmetics?.titleId || cosmetics.titleId === 'title_auto') return null
    return getGeoCosmeticById(cosmetics.titleId)
  }, [cosmetics?.titleId])

  const equippedHat = useMemo(() => {
    if (!cosmetics?.hatId || cosmetics.hatId === 'hat_none') return null
    return getGeoCosmeticById(cosmetics.hatId)
  }, [cosmetics?.hatId])

  const equippedBackpack = useMemo(() => {
    if (!cosmetics?.backpackId || cosmetics.backpackId === 'pack_classic') return null
    return getGeoCosmeticById(cosmetics.backpackId)
  }, [cosmetics?.backpackId])

  const visibleFlags = useMemo(
    () => passport.discoveredCountries.slice(0, 8),
    [passport.discoveredCountries]
  )
  const extraFlagsCount = Math.max(0, passport.discoveredCountries.length - visibleFlags.length)

  const HeadingTag = asMainHeading ? 'h1' : 'h2'

  return (
    <motion.section
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      aria-label="Passaporte Oficial do Explorador"
      className={`relative overflow-clip rounded-[2rem] border bg-gradient-to-br p-5 sm:p-6 lg:p-7 space-y-4 ${theme.card}`}
    >
      {/* Atmospheric background layers */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r ${theme.topFoil}`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-24 -left-16 w-72 h-72 rounded-full blur-3xl ${theme.orbPrimary}`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-24 right-8 w-72 h-72 rounded-full blur-3xl ${theme.orbSecondary}`}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 240 240"
        className="pointer-events-none absolute -right-10 -top-6 w-64 h-64 sm:w-80 sm:h-80 text-white opacity-[0.06]"
        fill="none"
      >
        <circle cx="120" cy="120" r="102" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="120" cy="120" r="76" stroke="currentColor" strokeWidth="0.9" strokeDasharray="4 6" />
        <ellipse cx="120" cy="120" rx="102" ry="42" stroke="currentColor" strokeWidth="1" />
        <ellipse cx="120" cy="120" rx="46" ry="102" stroke="currentColor" strokeWidth="1" />
        <ellipse cx="120" cy="120" rx="76" ry="102" stroke="currentColor" strokeWidth="0.7" opacity="0.7" />
        <line x1="18" y1="120" x2="222" y2="120" stroke="currentColor" strokeWidth="0.9" />
        <line x1="120" y1="18" x2="120" y2="222" stroke="currentColor" strokeWidth="0.9" />
      </svg>

      <div className="relative z-10 space-y-4">
        {/* Band 1: Official Diplomatic Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/12 border border-amber-300/35 text-[10px] font-black uppercase tracking-[0.2em] text-amber-200">
              <Globe size={12} aria-hidden="true" />
              Passaporte Oficial • Colégio Impacto
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(passport.stats.dailyStreak || 0) > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500/16 border border-orange-400/35 text-[11px] font-black text-orange-200 tabular-nums">
                <Flame size={12} className="text-orange-300" aria-hidden="true" />
                {passport.stats.dailyStreak}d Diário
              </span>
            )}
            {soloMedalCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/16 border border-amber-400/35 text-[11px] font-black text-amber-200 tabular-nums">
                <Trophy size={12} className="text-amber-300" aria-hidden="true" />
                {soloMedalCount} {soloMedalCount === 1 ? 'medalha' : 'medalhas'}
              </span>
            )}
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/15 text-[11px] font-black text-slate-100 tabular-nums">
              <Compass size={12} className="text-cyan-300" aria-hidden="true" />
              NVL {rankInfo.rank.level}/{(rankInfo.ranks || GEOGUESS_RANKS).length}
            </span>
            {rankInfo.careerConfig?.preset && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider ${
                  (CAREER_PRESET_LABELS[rankInfo.careerConfig.preset] || CAREER_PRESET_LABELS.dificil).badgeClass
                }`}
              >
                <span>{(CAREER_PRESET_LABELS[rankInfo.careerConfig.preset] || CAREER_PRESET_LABELS.dificil).emoji}</span>
                <span>{(CAREER_PRESET_LABELS[rankInfo.careerConfig.preset] || CAREER_PRESET_LABELS.dificil).label}</span>
              </span>
            )}
            {headerAction}
          </div>
        </div>

        {/* Band 2: Identity Stage + Geo XP Holographic Vault */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            {/* Portrait / Explorer Crest */}
            <div className="relative shrink-0">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1.5 rounded-[1.85rem] bg-gradient-to-tr from-cyan-400/30 via-emerald-300/15 to-amber-300/30 blur-md"
              />
              {avatarCompose?.avatarUrl ? (
                <div className="relative rounded-3xl p-1 bg-slate-950/80 border border-white/20 shadow-xl">
                  <AvatarComposer
                    avatarUrl={avatarCompose.avatarUrl}
                    backgroundUrl={avatarCompose.backgroundUrl}
                    borderUrl={avatarCompose.borderUrl}
                    stickerUrls={avatarCompose.stickerUrls || []}
                    passivePowerIds={avatarCompose.passivePowerIds || []}
                    size="md"
                    interactiveGlow
                  />
                </div>
              ) : (
                <div className="relative w-[88px] h-[88px] rounded-3xl bg-gradient-to-br from-slate-900/95 via-slate-950 to-indigo-950/90 border border-white/20 shadow-xl flex items-center justify-center">
                  <span className="text-4xl drop-shadow" aria-hidden="true">
                    {rankInfo.rank.emoji}
                  </span>
                </div>
              )}
              <span
                title={rankInfo.rank.title}
                className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-slate-950/95 border border-amber-300/50 shadow-lg flex items-center justify-center text-base"
              >
                {rankInfo.rank.emoji}
              </span>
            </div>

            {/* Name, Rank, Cosmetics & Flag Ribbon */}
            <div className="min-w-0 space-y-2">
              <HeadingTag className="text-2xl sm:text-3xl font-black text-white play-display tracking-tight leading-tight truncate">
                {playerName}
              </HeadingTag>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-white/[0.08] border border-white/15 text-xs font-extrabold text-slate-100">
                  <span>{rankInfo.rank.emoji}</span>
                  <span>{rankInfo.rank.title}</span>
                </span>
                {equippedTitle && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-violet-500/18 border border-violet-400/35 text-xs font-bold text-violet-100">
                    <span>{equippedTitle.emoji}</span>
                    <span>{equippedTitle.name}</span>
                  </span>
                )}
                {turma && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-cyan-500/12 border border-cyan-400/25 text-[11px] font-bold text-cyan-100">
                    {turma}
                  </span>
                )}
                {equippedHat && (
                  <span
                    title={`Acessório: ${equippedHat.name}`}
                    className="inline-flex items-center px-2 py-0.5 rounded-lg bg-black/35 border border-white/10 text-xs"
                  >
                    {equippedHat.emoji}
                  </span>
                )}
                {equippedBackpack && (
                  <span
                    title={`Mochila: ${equippedBackpack.name}`}
                    className="inline-flex items-center px-2 py-0.5 rounded-lg bg-black/35 border border-white/10 text-xs"
                  >
                    {equippedBackpack.emoji}
                  </span>
                )}
              </div>

              {/* Stamped Flags Ribbon */}
              {visibleFlags.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  {visibleFlags.map(c => (
                    <span
                      key={c.code}
                      title={c.name}
                      className="w-7 h-6 rounded-md bg-black/35 border border-white/12 flex items-center justify-center text-sm hover:scale-110 hover:border-cyan-300/45 transition-transform cursor-default"
                    >
                      {countryCodeToFlagEmoji(c.code)}
                    </span>
                  ))}
                  {extraFlagsCount > 0 && (
                    <span className="h-6 px-2 rounded-md bg-white/[0.06] border border-white/12 inline-flex items-center text-[10px] font-black text-slate-300 tabular-nums">
                      +{extraFlagsCount}
                    </span>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 font-medium">
                  {readOnlyFamily
                    ? `As bandeiras aparecerão aqui conforme ${studentLabel} explorar novos países.`
                    : 'Jogue expedições para carimbar suas primeiras bandeiras aqui!'}
                </p>
              )}
            </div>
          </div>

          {/* Geo XP Holographic Vault OR Collaborator Coin Vault */}
          {isStaffMode ? (
            <div
              className={`play-power-sheen shrink-0 rounded-2xl border bg-gradient-to-br px-5 py-3.5 lg:min-w-[235px] ${theme.xpGlow}`}
            >
              <div className="flex items-center justify-between lg:justify-end gap-2 text-[10px] font-black uppercase tracking-[0.18em] text-amber-200">
                <Sparkles size={12} className="text-amber-300" aria-hidden="true" />
                <span>Modo Colaborador</span>
              </div>
              <div className="mt-1 text-2xl sm:text-3xl font-black bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent lg:text-right leading-none py-0.5 tabular-nums">
                🪙 {Number(coins || 0).toLocaleString('pt-BR')}
              </div>
              <div className="mt-1.5 text-[11px] font-bold text-slate-300 lg:text-right">
                Moedas p/ personalização • <span className="text-amber-200">Sem XP / Ranking</span>
              </div>
            </div>
          ) : (
          <div
            className={`play-power-sheen shrink-0 rounded-2xl border bg-gradient-to-br px-5 py-3.5 lg:min-w-[235px] ${theme.xpGlow}`}
          >
            <div className="flex items-center justify-between lg:justify-end gap-2 text-[10px] font-black uppercase tracking-[0.18em] text-slate-300">
              <Sparkles size={12} className="text-amber-300" aria-hidden="true" />
              <span>Experiência Geográfica</span>
            </div>
            <div className="mt-1 text-2xl sm:text-3xl font-black bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent lg:text-right leading-none py-0.5">
              <FormattedCounter value={passport.geoXp} suffix=" Geo XP" />
            </div>
            <div className="mt-1.5 text-[11px] font-bold text-slate-300 lg:text-right tabular-nums">
              {rankInfo.nextRank ? (
                rankInfo.blockedByMilestones && (rankInfo.missingNextRequirements?.length || 0) > 0 ? (
                  <span className="text-amber-200">
                    XP ok • falta:{' '}
                    {rankInfo.missingNextRequirements!
                      .slice(0, 2)
                      .map(r => `${r.emoji} ${Math.max(0, r.required - r.current)} ${r.key === 'countries' ? 'país(es)' : r.key === 'continents' ? 'cont.' : r.key === 'perfects' ? 'Perf.' : 'med.'}`)
                      .join(' · ')}
                  </span>
                ) : (
                  <>
                    Faltam{' '}
                    <span className="text-white font-black">
                      {rankInfo.xpNeeded.toLocaleString('pt-BR')} XP
                    </span>{' '}
                    p/{' '}
                    <span className="text-amber-200">
                      {rankInfo.nextRank.emoji} {rankInfo.nextRank.title}
                    </span>
                  </>
                )
              ) : (
                <span className="text-amber-200">👑 Patente Máxima Alcançada!</span>
              )}
            </div>
          </div>
          )}
        </div>

        {/* Band 3: Rank Journey Progress Track */}
        {!isStaffMode && (
        <div className="space-y-2 rounded-2xl bg-black/25 border border-white/[0.08] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
            <span className="text-slate-200 flex items-center gap-1.5">
              <span>{rankInfo.rank.emoji}</span>
              <span>{rankInfo.rank.title}</span>
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/12 text-white font-black tabular-nums">
              {rankInfo.progressPct}%
            </span>
            <span className="text-slate-300 flex items-center gap-1.5">
              {rankInfo.nextRank ? (
                <>
                  <span>{rankInfo.nextRank.emoji}</span>
                  <span>{rankInfo.nextRank.title}</span>
                </>
              ) : (
                <span className="text-amber-200">🏆 Patente Máxima</span>
              )}
            </span>
          </div>
          <div className="relative h-3 rounded-full bg-white/[0.08] overflow-clip border border-white/[0.06]">
            {/* Milestone ticks */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/4 w-px bg-white/15 z-10" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/15 z-10" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3/4 w-px bg-white/15 z-10" />
            <div
              className={`play-power-sheen relative h-full rounded-full bg-gradient-to-r transition-all duration-700 ease-out ${theme.progressBar}`}
              style={{ width: `${Math.max(4, Math.min(100, rankInfo.progressPct))}%` }}
            >
              <span
                aria-hidden="true"
                className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.9)]"
              />
            </div>
          </div>
        </div>
        )}

        {/* Band 4: Compact Quiet-Luxury KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {/* KPI 1: Países Carimbados */}
          <article className="group relative overflow-clip rounded-xl bg-white/[0.025] hover:bg-white/[0.045] backdrop-blur-md border border-white/[0.08] hover:border-white/[0.16] px-3 py-2.5 sm:px-3.5 transition-colors duration-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/45 to-transparent opacity-35 group-hover:opacity-90 transition-opacity duration-300"
            />
            <div className="flex items-center gap-1.5 min-w-0">
              <Flag size={11} className="text-cyan-300/75 shrink-0" aria-hidden="true" />
              <span className="text-[10px] font-semibold tracking-[0.02em] text-slate-400 truncate">
                Países Carimbados
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-1.5">
              <div className="text-lg sm:text-[1.25rem] font-semibold tracking-tight text-white/95 tabular-nums leading-none">
                <FormattedCounter value={passport.discoveredCountries.length} />
              </div>
            </div>
            <p className="mt-1 text-[10px] font-normal text-slate-400/75 truncate tabular-nums">
              {completedMainContinentsCount}/7 continentes dominados
            </p>
          </article>

          {/* KPI 2: Destinos Descobertos */}
          <article className="group relative overflow-clip rounded-xl bg-white/[0.025] hover:bg-white/[0.045] backdrop-blur-md border border-white/[0.08] hover:border-white/[0.16] px-3 py-2.5 sm:px-3.5 transition-colors duration-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/45 to-transparent opacity-35 group-hover:opacity-90 transition-opacity duration-300"
            />
            <div className="flex items-center gap-1.5 min-w-0">
              <MapPin size={11} className="text-emerald-300/75 shrink-0" aria-hidden="true" />
              <span className="text-[10px] font-semibold tracking-[0.02em] text-slate-400 truncate">
                Destinos Descobertos
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-1.5">
              <div className="text-lg sm:text-[1.25rem] font-semibold tracking-tight text-white/95 tabular-nums leading-none">
                <FormattedCounter value={passport.discoveredDestinations.length} />
              </div>
              <span className="text-[10px] font-medium text-emerald-200/65 tabular-nums shrink-0">
                {passport.discoveredMonuments.length} álbum
              </span>
            </div>
            <p className="mt-1 text-[10px] font-normal text-slate-400/75 truncate tabular-nums">
              {passport.stats.matchesPlayed}{' '}
              {passport.stats.matchesPlayed === 1 ? 'partida jogada' : 'partidas jogadas'}
            </p>
          </article>

          {/* KPI 3: Perfect Guesses */}
          <article className="group relative overflow-clip rounded-xl bg-white/[0.025] hover:bg-white/[0.045] backdrop-blur-md border border-white/[0.08] hover:border-white/[0.16] px-3 py-2.5 sm:px-3.5 transition-colors duration-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/45 to-transparent opacity-35 group-hover:opacity-90 transition-opacity duration-300"
            />
            <div className="flex items-center gap-1.5 min-w-0">
              <Sparkles size={11} className="text-amber-300/75 shrink-0" aria-hidden="true" />
              <span className="text-[10px] font-semibold tracking-[0.02em] text-slate-400 truncate">
                Perfect Guesses
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-1.5">
              <div className="text-lg sm:text-[1.25rem] font-semibold tracking-tight text-white/95 tabular-nums leading-none">
                <FormattedCounter value={passport.stats.perfectGuesses} />
              </div>
              <span className="text-[10px] font-medium text-amber-200/65 tabular-nums shrink-0">
                5K pts
              </span>
            </div>
            <p className="mt-1 text-[10px] font-normal text-slate-400/75 truncate tabular-nums">
              {passport.stats.bestScore > 0
                ? `Recorde ${passport.stats.bestScore.toLocaleString('pt-BR')} pts`
                : readOnlyFamily
                  ? 'Pontuação máxima por rodada: 5.000 pts'
                  : 'Acerte < 25 km p/ 5K!'}
            </p>
          </article>

          {/* KPI 4: Melhor Precisão */}
          <article
            title={
              passport.stats.avgErrorKm > 0
                ? `Erro médio: ${formatDistanceKm(passport.stats.avgErrorKm)}`
                : undefined
            }
            className="group relative overflow-clip rounded-xl bg-white/[0.025] hover:bg-white/[0.045] backdrop-blur-md border border-white/[0.08] hover:border-white/[0.16] px-3 py-2.5 sm:px-3.5 transition-colors duration-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-violet-300/45 to-transparent opacity-35 group-hover:opacity-90 transition-opacity duration-300"
            />
            <div className="flex items-center gap-1.5 min-w-0">
              <Target size={11} className="text-violet-300/75 shrink-0" aria-hidden="true" />
              <span className="text-[10px] font-semibold tracking-[0.02em] text-slate-400 truncate">
                Melhor Precisão
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-1.5">
              <div className="text-lg sm:text-[1.25rem] font-semibold tracking-tight text-white/95 tabular-nums leading-none">
                {effectiveBestErrorKm !== null ? formatDistanceKm(effectiveBestErrorKm) : '—'}
              </div>
              <span className="text-[10px] font-medium text-violet-200/70 truncate max-w-[82px]">
                {precisionTier.label}
              </span>
            </div>
            <p className="mt-1 text-[10px] font-normal text-slate-400/75 truncate tabular-nums">
              {bestPrecisionTarget
                ? `${bestPrecisionTarget.flag} ${bestPrecisionTarget.label}`
                : precisionTier.badge}
            </p>
          </article>
        </div>
      </div>
    </motion.section>
  )
}

export const GeoPassportPanel: React.FC<GeoPassportPanelProps> = ({
  playerName,
  turma,
  passport,
  rankInfo,
  continentProgress,
  frameId = 'frame_classic',
  cosmetics,
  avatarCompose,
  hideHeroCard = false,
  readOnlyFamily = false,
  studentFirstName,
}) => {
  const studentLabel = studentFirstName?.trim() || playerName.split(' ')[0] || 'o estudante'

  // Section filters, sorting & pagination states
  const [medalFilter, setMedalFilter] = useState<MedalFilter>('all')
  const [medalPage, setMedalPage] = useState(1)

  const [stampContinent, setStampContinent] = useState<'all' | GeoContinent>('all')
  const [stampSort, setStampSort] = useState<StampSort>('precision')
  const [stampPage, setStampPage] = useState(1)
  const [selectedCountry, setSelectedCountry] = useState<GeoPassportCountry | null>(null)

  const [albumOpen, setAlbumOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [albumContinent, setAlbumContinent] = useState<'all' | GeoContinent>('all')
  const [albumSort, setAlbumSort] = useState<AlbumSort>('recent')
  const [albumPage, setAlbumPage] = useState(1)
  const [careerEraFilter, setCareerEraFilter] = useState<'all' | GeoRankEra>('all')

  // Accessibility IDs & refs
  const albumPanelId = useId()
  const stampDialogTitleId = useId()
  const medalsSectionRef = useRef<HTMLElement | null>(null)
  const stampsSectionRef = useRef<HTMLElement | null>(null)
  const albumCardRef = useRef<HTMLElement | null>(null)
  const stampDialogRef = useRef<HTMLDialogElement | null>(null)
  const pointerDownOutsideStamp = useRef(false)

  const theme = FRAME_THEMES[frameId] || FRAME_THEMES.frame_classic

  // Sync native <dialog> for country stamp details
  useEffect(() => {
    const dialog = stampDialogRef.current
    if (!dialog) return

    if (selectedCountry && !dialog.open) {
      try {
        dialog.showModal()
      } catch {
        // Ignore if already open
      }
    } else if (!selectedCountry && dialog.open) {
      dialog.close()
    }
  }, [selectedCountry])

  const isOutsideStampDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = stampDialogRef.current
    if (!dialog) return false
    const rect = dialog.getBoundingClientRect()
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
  }

  const handleStampDialogPointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    pointerDownOutsideStamp.current = isOutsideStampDialog(e)
  }

  const handleStampDialogPointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if (pointerDownOutsideStamp.current && isOutsideStampDialog(e)) {
      stampDialogRef.current?.close()
    }
    pointerDownOutsideStamp.current = false
  }

  const completedMainContinentsCount = useMemo(
    () => MAIN_CONTINENTS.filter(c => passport.completedContinents.includes(c)).length,
    [passport.completedContinents]
  )

  // Solo medals data
  const allMedalRecords = useMemo(() => {
    return Object.values(passport.soloMedals || {})
      .filter(Boolean)
      .slice()
      .sort((a, b) => {
        const tierDiff = (GEO_MEDAL_ORDER[b.medal] ?? 0) - (GEO_MEDAL_ORDER[a.medal] ?? 0)
        if (tierDiff !== 0) return tierDiff
        return b.bestPct - a.bestPct
      })
  }, [passport.soloMedals])

  const medalCounts = useMemo(() => {
    const counts: Record<Exclude<GeoSoloMedalTier, 'none'>, number> = {
      platinum: 0,
      gold: 0,
      silver: 0,
      bronze: 0,
    }
    for (const r of allMedalRecords) {
      if (r.medal !== 'none') counts[r.medal] += 1
    }
    return counts
  }, [allMedalRecords])

  const soloMedalCount =
    medalCounts.platinum + medalCounts.gold + medalCounts.silver + medalCounts.bronze

  const filteredMedalRecords = useMemo(() => {
    if (medalFilter === 'all') return allMedalRecords
    return allMedalRecords.filter(r => r.medal === medalFilter)
  }, [allMedalRecords, medalFilter])

  const totalMedalPages = Math.max(1, Math.ceil(filteredMedalRecords.length / MEDALS_PAGE_SIZE))
  const safeMedalPage = Math.min(Math.max(1, medalPage), totalMedalPages)
  const paginatedMedalRecords = useMemo(() => {
    const start = (safeMedalPage - 1) * MEDALS_PAGE_SIZE
    return filteredMedalRecords.slice(start, start + MEDALS_PAGE_SIZE)
  }, [filteredMedalRecords, safeMedalPage])

  // Monuments indexed by country code
  const monumentsByCountry = useMemo(() => {
    const map = new Map<string, typeof passport.discoveredMonuments>()
    for (const m of passport.discoveredMonuments) {
      const key = String(m.countryCode || '').toUpperCase()
      const list = map.get(key)
      if (list) list.push(m)
      else map.set(key, [m])
    }
    return map
  }, [passport.discoveredMonuments])

  // Countries indexed by continent for mission cards
  const countriesByContinent = useMemo(() => {
    const map = new Map<GeoContinent, GeoPassportCountry[]>()
    for (const c of passport.discoveredCountries) {
      const list = map.get(c.continent)
      if (list) list.push(c)
      else map.set(c.continent, [c])
    }
    return map
  }, [passport.discoveredCountries])

  // Planetary mastery summary & closest continent
  const planetarySummary = useMemo(() => {
    let totalDiscovered = 0
    let totalCatalog = 0
    let closest: {
      continent: GeoContinent
      pct: number
      remaining: number
    } | null = null

    for (const cont of MAIN_CONTINENTS) {
      const p = continentProgress[cont] || { total: 0, discovered: 0 }
      totalDiscovered += p.discovered
      totalCatalog += p.total
      const done = passport.completedContinents.includes(cont)
      if (!done) {
        const target = getContinentMasteryTarget(p.total || 1)
        const pct = Math.min(100, Math.round((p.discovered / Math.max(1, target)) * 100))
        const remaining = Math.max(0, target - p.discovered)
        if (
          !closest ||
          pct > closest.pct ||
          (pct === closest.pct && remaining < closest.remaining)
        ) {
          closest = { continent: cont, pct, remaining }
        }
      }
    }

    const overallPct = Math.round((completedMainContinentsCount / MAIN_CONTINENTS.length) * 100)
    return { totalDiscovered, totalCatalog, closest, overallPct }
  }, [continentProgress, passport.completedContinents, completedMainContinentsCount])

  // Stamps filters & sorting
  const availableStampContinents = useMemo(() => {
    return ALL_GEO_CONTINENTS.map(cont => ({
      continent: cont,
      count: (countriesByContinent.get(cont) || []).length,
    })).filter(entry => entry.count > 0)
  }, [countriesByContinent])

  const filteredStamps = useMemo(() => {
    const base =
      stampContinent === 'all'
        ? passport.discoveredCountries
        : passport.discoveredCountries.filter(c => c.continent === stampContinent)
    const sorted = base.slice()
    sorted.sort((a, b) => {
      if (stampSort === 'precision') {
        const av = Number.isFinite(a.bestErrorKm) ? a.bestErrorKm : Infinity
        const bv = Number.isFinite(b.bestErrorKm) ? b.bestErrorKm : Infinity
        if (av !== bv) return av - bv
        return a.name.localeCompare(b.name, 'pt-BR')
      }
      if (stampSort === 'visits') {
        if (b.visits !== a.visits) return b.visits - a.visits
        return a.name.localeCompare(b.name, 'pt-BR')
      }
      return a.name.localeCompare(b.name, 'pt-BR')
    })
    return sorted
  }, [passport.discoveredCountries, stampContinent, stampSort])

  const totalStampPages = Math.max(1, Math.ceil(filteredStamps.length / STAMPS_PAGE_SIZE))
  const safeStampPage = Math.min(Math.max(1, stampPage), totalStampPages)
  const paginatedStamps = useMemo(() => {
    const start = (safeStampPage - 1) * STAMPS_PAGE_SIZE
    return filteredStamps.slice(start, start + STAMPS_PAGE_SIZE)
  }, [filteredStamps, safeStampPage])

  // Album filters & sorting
  const availableAlbumContinents = useMemo(() => {
    const counts = new Map<GeoContinent, number>()
    for (const m of passport.discoveredMonuments) {
      counts.set(m.continent, (counts.get(m.continent) || 0) + 1)
    }
    return ALL_GEO_CONTINENTS.map(cont => ({
      continent: cont,
      count: counts.get(cont) || 0,
    })).filter(entry => entry.count > 0)
  }, [passport.discoveredMonuments])

  const recentAlbumFlags = useMemo(() => {
    return passport.discoveredMonuments
      .slice()
      .sort((a, b) => new Date(b.discoveredAt).getTime() - new Date(a.discoveredAt).getTime())
      .slice(0, 5)
  }, [passport.discoveredMonuments])

  const filteredMonuments = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base = passport.discoveredMonuments.filter(m => {
      if (albumContinent !== 'all' && m.continent !== albumContinent) return false
      if (!q) return true
      return (
        m.name.toLowerCase().includes(q) ||
        m.country.toLowerCase().includes(q) ||
        m.curiosity.toLowerCase().includes(q)
      )
    })
    const sorted = base.slice()
    sorted.sort((a, b) => {
      if (albumSort === 'precision') {
        const av = Number.isFinite(a.bestErrorKm) ? a.bestErrorKm : Infinity
        const bv = Number.isFinite(b.bestErrorKm) ? b.bestErrorKm : Infinity
        if (av !== bv) return av - bv
        return a.name.localeCompare(b.name, 'pt-BR')
      }
      if (albumSort === 'name') {
        return a.name.localeCompare(b.name, 'pt-BR')
      }
      return new Date(b.discoveredAt).getTime() - new Date(a.discoveredAt).getTime()
    })
    return sorted
  }, [passport.discoveredMonuments, albumContinent, search, albumSort])

  const totalAlbumPages = Math.max(1, Math.ceil(filteredMonuments.length / MONUMENTS_PAGE_SIZE))
  const safeAlbumPage = Math.min(Math.max(1, albumPage), totalAlbumPages)
  const paginatedMonuments = useMemo(() => {
    const start = (safeAlbumPage - 1) * MONUMENTS_PAGE_SIZE
    return filteredMonuments.slice(start, start + MONUMENTS_PAGE_SIZE)
  }, [filteredMonuments, safeAlbumPage])

  // Career progression toward top rank (12 ranks, configurable via Admin)
  const effectiveRanks = useMemo(() => {
    if (Array.isArray(rankInfo.ranks) && rankInfo.ranks.length > 0) return rankInfo.ranks
    return GEOGUESS_RANKS.map(r => ({
      ...r,
      status:
        r.level < rankInfo.rank.level
          ? 'unlocked'
          : r.level === rankInfo.rank.level
            ? 'current'
            : r.level === rankInfo.rank.level + 1
              ? 'next'
              : 'locked',
      unlocked: r.level <= rankInfo.rank.level,
      xpMet: passport.geoXp >= r.minXp,
      milestonesMet: true,
      requirements: [] as GeoRankRequirementCheck[],
      bonusClaimed: false,
    }))
  }, [rankInfo.ranks, rankInfo.rank.level, passport.geoXp])

  const filteredCareerRanks = useMemo(() => {
    if (careerEraFilter === 'all') return effectiveRanks
    return effectiveRanks.filter((r: any) => r.era === careerEraFilter)
  }, [effectiveRanks, careerEraFilter])

  const maxRankXp = effectiveRanks[effectiveRanks.length - 1]?.minXp || 160000
  const overallCareerPct = Math.min(100, Math.round((Math.max(0, passport.geoXp) / Math.max(1, maxRankXp)) * 100))
  const careerTrackPct = Math.min(
    100,
    Math.max(
      0,
      Math.round(((Math.max(1, rankInfo.rank.level) - 1) / Math.max(1, effectiveRanks.length - 1)) * 100)
    )
  )
  const careerPresetMeta =
    CAREER_PRESET_LABELS[rankInfo.careerConfig?.preset || 'dificil'] || CAREER_PRESET_LABELS.dificil
  const requireMilestones = rankInfo.careerConfig?.requireMilestones !== false

  // Selected country monuments for dialog
  const selectedCountryMonuments = useMemo(() => {
    if (!selectedCountry) return []
    const key = String(selectedCountry.code || '').toUpperCase()
    return (monumentsByCountry.get(key) || [])
      .slice()
      .sort((a, b) => a.bestErrorKm - b.bestErrorKm)
  }, [selectedCountry, monumentsByCountry])

  // Handlers
  const handleMedalFilter = (next: MedalFilter) => {
    playSfx.click()
    setMedalFilter(next)
    setMedalPage(1)
  }

  const handleMedalPageChange = (nextPage: number) => {
    setMedalPage(Math.min(Math.max(1, nextPage), totalMedalPages))
    scrollRefIntoView(medalsSectionRef.current)
  }

  const handleStampContinent = (next: 'all' | GeoContinent) => {
    playSfx.click()
    setStampContinent(next)
    setStampPage(1)
  }

  const handleStampSort = (next: StampSort) => {
    playSfx.click()
    setStampSort(next)
    setStampPage(1)
  }

  const handleStampPageChange = (nextPage: number) => {
    setStampPage(Math.min(Math.max(1, nextPage), totalStampPages))
    scrollRefIntoView(stampsSectionRef.current)
  }

  const handleOpenStamp = (country: GeoPassportCountry) => {
    playSfx.click()
    setSelectedCountry(country)
  }

  const handleToggleAlbum = () => {
    playSfx.click()
    setAlbumOpen(prev => !prev)
  }

  const handleSearchChange = (value: string) => {
    setSearch(value)
    setAlbumPage(1)
  }

  const handleAlbumContinent = (next: 'all' | GeoContinent) => {
    playSfx.click()
    setAlbumContinent(next)
    setAlbumPage(1)
  }

  const handleAlbumSort = (next: AlbumSort) => {
    playSfx.click()
    setAlbumSort(next)
    setAlbumPage(1)
  }

  const handleAlbumPageChange = (nextPage: number) => {
    setAlbumPage(Math.min(Math.max(1, nextPage), totalAlbumPages))
    scrollRefIntoView(albumCardRef.current)
  }

  return (
    <div className="space-y-5">
      {/* Holographic Explorer Passport Hero Card */}
      {!hideHeroCard && (
        <GeoPassportHeroCard
          playerName={playerName}
          turma={turma}
          passport={passport}
          rankInfo={rankInfo}
          frameId={frameId}
          cosmetics={cosmetics}
          avatarCompose={avatarCompose}
          readOnlyFamily={readOnlyFamily}
          studentFirstName={studentFirstName}
        />
      )}

      {/* Section 1: Solo Medals Showcase */}
      <section
        ref={medalsSectionRef}
        aria-labelledby="passport-medals-heading"
        className="play-card relative overflow-clip rounded-[2rem] border border-amber-400/30 p-5 sm:p-6 space-y-4"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/70 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-14 w-56 h-56 rounded-full bg-amber-500/12 blur-3xl"
        />

        <div className="relative z-10 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400/25 to-orange-500/15 border border-amber-300/40 flex items-center justify-center text-amber-200 shrink-0 shadow-[0_8px_20px_-8px_rgba(251,191,36,0.45)]">
                <Trophy size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3
                  id="passport-medals-heading"
                  className="text-base sm:text-lg font-black text-white play-display tracking-tight"
                >
                  Vitrine de Medalhas Solo
                </h3>
                <p className="text-[11px] text-slate-400 font-medium truncate">
                  Mundo, Regiões & Países — recordes e evolução por território
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {allMedalRecords.length > 1 && (
                <button
                  type="button"
                  aria-pressed={medalFilter === 'all'}
                  onClick={() => handleMedalFilter('all')}
                  className={`px-2.5 py-1 rounded-full border text-[11px] font-black transition cursor-pointer tabular-nums focus-visible:outline-2 focus-visible:outline-amber-300 focus-visible:outline-offset-2 ${
                    medalFilter === 'all'
                      ? 'bg-amber-400/22 border-amber-300/60 text-amber-100 shadow-[0_0_16px_-6px_rgba(251,191,36,0.7)]'
                      : 'bg-white/[0.04] border-white/12 text-slate-300 hover:bg-white/[0.09] hover:text-white'
                  }`}
                >
                  Todas {allMedalRecords.length}
                </button>
              )}
              {GEO_MEDAL_TIERS.slice()
                .reverse()
                .map(t => {
                  const count = medalCounts[t.id]
                  const active = medalFilter === t.id
                  if (allMedalRecords.length <= 1) {
                    return (
                      <span
                        key={t.id}
                        title={`${t.label}: ${count}`}
                        className={`px-2.5 py-1 rounded-full border text-[11px] font-black tabular-nums ${t.badgeClass}`}
                      >
                        {t.emoji} {count}
                      </span>
                    )
                  }
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={active}
                      title={`Filtrar por ${t.label}`}
                      onClick={() => handleMedalFilter(active ? 'all' : t.id)}
                      className={`px-2.5 py-1 rounded-full border text-[11px] font-black transition cursor-pointer tabular-nums focus-visible:outline-2 focus-visible:outline-amber-300 focus-visible:outline-offset-2 ${
                        active
                          ? `${t.badgeClass} ring-1 ring-white/40`
                          : count > 0
                            ? `${t.badgeClass} opacity-85 hover:opacity-100`
                            : 'bg-white/[0.03] border-white/10 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {t.emoji} {count}
                    </button>
                  )
                })}
            </div>
          </div>

          {allMedalRecords.length === 0 ? (
            <div className="rounded-2xl bg-slate-950/60 border border-white/10 p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {GEO_MEDAL_TIERS.map(t => (
                  <div
                    key={t.id}
                    className={`rounded-2xl border p-3 text-center space-y-1 bg-slate-950/70 ${t.ringClass}`}
                  >
                    <div className="text-2xl" aria-hidden="true">
                      {t.emoji}
                    </div>
                    <div className="text-xs font-black">{t.label}</div>
                    <div className="text-[10px] font-bold opacity-80 tabular-nums">
                      ≥ {t.minPct}% pts
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-300 text-center">
                {readOnlyFamily
                  ? `Conforme ${studentLabel} jogar no Modo Solo, as medalhas conquistadas por país, região e mundo aparecerão nesta vitrine.`
                  : 'Jogue no Modo Solo escolhendo um país, região ou todo o mundo para desbloquear suas primeiras medalhas!'}
              </p>
            </div>
          ) : filteredMedalRecords.length === 0 ? (
            <div className="rounded-2xl bg-slate-950/60 border border-white/10 py-8 px-4 text-center space-y-2">
              <p className="text-xs text-slate-300 font-semibold">
                Nenhuma medalha deste nível conquistada ainda.
              </p>
              <button
                type="button"
                onClick={() => handleMedalFilter('all')}
                className="px-3 py-1.5 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/40 text-amber-100 text-[11px] font-black cursor-pointer transition"
              >
                Mostrar todos os territórios
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {paginatedMedalRecords.map(rec => {
                  const meta = getMedalMeta(rec.medal)
                  const style = MEDAL_CARD_STYLES[rec.medal] || MEDAL_CARD_STYLES.none
                  const nextInfo = getNextMedalInfo(rec.bestPct)
                  const achievedLabel = formatShortDatePtBr(rec.achievedAt)
                  const pctClamped = Math.max(0, Math.min(100, Math.round(rec.bestPct || 0)))

                  return (
                    <article
                      key={rec.scopeKey}
                      className={`group relative overflow-clip rounded-2xl bg-slate-950/70 border p-4 space-y-3 transition-all duration-200 hover:-translate-y-0.5 ${style.border} ${style.glow}`}
                    >
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r ${style.foil}`}
                      />

                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/12 flex items-center justify-center text-2xl shrink-0">
                            {rec.countryCode ? countryCodeToFlagEmoji(rec.countryCode) : '🌍'}
                          </span>
                          <div className="min-w-0">
                            <h4 className="text-sm font-black text-white truncate leading-tight">
                              {rec.scopeLabel}
                            </h4>
                            <p className="text-[10px] font-semibold text-slate-400 mt-0.5 tabular-nums">
                              {rec.attempts > 0
                                ? `${rec.attempts}× jogado`
                                : 'Território explorado'}
                            </p>
                          </div>
                        </div>

                        {meta ? (
                          <span
                            className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black shrink-0 inline-flex items-center gap-1 ${meta.badgeClass}`}
                          >
                            <span>{meta.emoji}</span>
                            <span>{meta.label}</span>
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full border border-white/12 bg-white/[0.05] text-[10px] font-black text-slate-300 shrink-0">
                            Em progresso
                          </span>
                        )}
                      </div>

                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-300 tabular-nums">
                          Recorde{' '}
                          <span className="text-white font-black">
                            {rec.bestScore.toLocaleString('pt-BR')} pts
                          </span>
                        </span>
                        <span className="text-xl font-black text-white tabular-nums leading-none">
                          {pctClamped}%
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="relative h-2 rounded-full bg-white/[0.08] overflow-clip border border-white/[0.05]">
                          {MEDAL_THRESHOLDS.map(threshold => (
                            <span
                              key={threshold}
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 w-px bg-white/25 z-10"
                              style={{ left: `${threshold}%` }}
                            />
                          ))}
                          <div
                            className={`h-full rounded-full bg-gradient-to-r transition-all duration-700 ease-out ${style.bar}`}
                            style={{ width: `${Math.max(3, pctClamped)}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
                          {nextInfo.nextTier === null ? (
                            <span className="text-cyan-200 font-black">
                              ✨ Platina Máxima conquistada!
                            </span>
                          ) : (
                            <span className="text-slate-300 tabular-nums truncate">
                              Faltam +{Math.max(1, nextInfo.minPct - pctClamped)}% p/{' '}
                              <span className="text-white font-bold">
                                {nextInfo.emoji} {nextInfo.label}
                              </span>
                            </span>
                          )}
                          {achievedLabel && (
                            <span className="text-slate-500 shrink-0 tabular-nums">
                              {achievedLabel}
                            </span>
                          )}
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>

              <PlayPaginationBar
                accent="amber"
                variant="docked"
                currentPage={safeMedalPage}
                totalItems={filteredMedalRecords.length}
                pageSize={MEDALS_PAGE_SIZE}
                onPageChange={handleMedalPageChange}
                itemLabel={{ singular: 'medalha', plural: 'medalhas' }}
                ariaLabel="Paginação da vitrine de medalhas solo"
                className="rounded-2xl border border-white/10"
              />
            </>
          )}
        </div>
      </section>

      {/* Section 2: Continental Mastery Missions (Balanced 4x2 Grid) */}
      <section
        aria-labelledby="passport-continents-heading"
        className="play-card relative overflow-clip rounded-[2rem] border border-emerald-400/25 p-5 sm:p-6 space-y-4"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/70 to-cyan-300/50"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 w-60 h-60 rounded-full bg-emerald-500/12 blur-3xl"
        />

        <div className="relative z-10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-400/25 to-cyan-500/15 border border-emerald-300/35 flex items-center justify-center text-emerald-200 shrink-0 shadow-[0_8px_20px_-8px_rgba(16,185,129,0.4)]">
                <Award size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3
                  id="passport-continents-heading"
                  className="text-base sm:text-lg font-black text-white play-display tracking-tight"
                >
                  Missões por Continente
                </h3>
                <p className="text-[11px] text-slate-400 font-medium truncate">
                  Explore destinos de cada continente para dominar o mapa-múndi
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/14 border border-emerald-400/35 text-[11px] font-black text-emerald-200 tabular-nums shrink-0">
              <Globe size={13} aria-hidden="true" />
              {completedMainContinentsCount}/7 continentes dominados
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {MAIN_CONTINENTS.map(cont => {
              const p = continentProgress[cont] || { total: 0, discovered: 0 }
              const done = passport.completedContinents.includes(cont)
              const target = getContinentMasteryTarget(p.total || 1)
              const pct = Math.min(100, Math.round((p.discovered / Math.max(1, target)) * 100))
              const remaining = Math.max(0, target - p.discovered)
              const meta = CONTINENT_META[cont]
              const contCountries = countriesByContinent.get(cont) || []
              const previewCountries = contCountries.slice(0, 4)
              const extraCountries = Math.max(0, contCountries.length - previewCountries.length)

              return (
                <article
                  key={cont}
                  className={`group relative overflow-clip rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-all duration-200 hover:-translate-y-0.5 ${
                    done
                      ? 'bg-emerald-500/14 border-emerald-400/50 shadow-[0_12px_30px_-16px_rgba(16,185,129,0.5)]'
                      : 'bg-slate-950/65 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-85"
                    style={{ backgroundColor: meta.color }}
                  />

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-8 h-8 rounded-xl border border-white/12 flex items-center justify-center text-base shrink-0"
                        style={{ backgroundColor: `${meta.color}24` }}
                      >
                        {meta.emoji}
                      </span>
                      <h4
                        title={cont}
                        className="text-xs font-black text-white truncate"
                      >
                        {meta.short}
                      </h4>
                    </div>

                    {done ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-black text-emerald-200 shrink-0">
                        <CheckCircle2 size={11} aria-hidden="true" />
                        Dominado
                      </span>
                    ) : (
                      <span className="text-xs font-black text-slate-200 tabular-nums shrink-0">
                        {pct}%
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="relative h-2 rounded-full bg-white/[0.08] overflow-clip border border-white/[0.05]">
                      <div
                        className="relative h-full rounded-full transition-all duration-700 ease-out"
                        style={{
                          width: `${pct > 0 ? Math.max(4, pct) : 0}%`,
                          backgroundColor: meta.color,
                        }}
                      >
                        {pct > 0 && (
                          <span
                            aria-hidden="true"
                            className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)]"
                          />
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] font-bold tabular-nums">
                      <span className="text-slate-200">
                        {p.discovered}/{target} p/ conquista
                      </span>
                      <span className="text-slate-400">{p.total} locais</span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2">
                    {previewCountries.length > 0 ? (
                      <div className="flex items-center gap-1 min-w-0">
                        {previewCountries.map(c => (
                          <span
                            key={c.code}
                            title={c.name}
                            className="text-sm leading-none"
                          >
                            {countryCodeToFlagEmoji(c.code)}
                          </span>
                        ))}
                        {extraCountries > 0 && (
                          <span className="text-[10px] font-black text-slate-400 tabular-nums ml-0.5">
                            +{extraCountries}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-[10px] font-medium text-slate-500">
                        Sem carimbos ainda
                      </span>
                    )}

                    <span
                      className={`text-[10px] font-black shrink-0 tabular-nums ${
                        done ? 'text-emerald-200' : 'text-slate-300'
                      }`}
                    >
                      {done ? '✨ Conquistado' : `Faltam ${remaining}`}
                    </span>
                  </div>
                </article>
              )
            })}

            {/* 8th Balanced Card: Planetary Mastery Summary */}
            <article className="play-power-sheen relative overflow-clip rounded-2xl border border-cyan-400/35 bg-gradient-to-br from-cyan-500/15 via-slate-950/80 to-violet-500/18 p-4 flex flex-col justify-between gap-3 shadow-[0_14px_34px_-16px_rgba(6,182,212,0.4)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-cyan-300/80 via-emerald-300/80 to-violet-300/80"
              />

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-cyan-500/20 border border-cyan-300/40 flex items-center justify-center text-cyan-200 shrink-0">
                    <Compass size={16} aria-hidden="true" />
                  </span>
                  <h4 className="text-xs font-black text-white truncate">
                    Domínio Planetário
                  </h4>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white/[0.08] border border-white/15 text-[10px] font-black text-cyan-200 tabular-nums">
                  {planetarySummary.overallPct}%
                </span>
              </div>

              <div className="space-y-1">
                <div className="text-2xl font-black text-white tabular-nums leading-none">
                  {completedMainContinentsCount}/7
                  <span className="ml-1.5 text-[11px] font-bold text-slate-300">
                    continentes
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-cyan-200/90 tabular-nums">
                  {planetarySummary.totalDiscovered.toLocaleString('pt-BR')} de{' '}
                  {planetarySummary.totalCatalog.toLocaleString('pt-BR')} locais mapeados
                </div>
              </div>

              <div className="pt-2 border-t border-white/10 text-[10px] font-bold text-slate-200 leading-snug">
                {planetarySummary.closest ? (
                  <>
                    <span className="text-slate-400">Mais próximo: </span>
                    <span className="text-white font-black">
                      {CONTINENT_META[planetarySummary.closest.continent].emoji}{' '}
                      {CONTINENT_META[planetarySummary.closest.continent].short}
                    </span>{' '}
                    <span className="text-cyan-200 tabular-nums">
                      ({planetarySummary.closest.pct}% —{' '}
                      {planetarySummary.closest.remaining === 1
                        ? 'falta 1'
                        : `faltam ${planetarySummary.closest.remaining}`}
                      )
                    </span>
                  </>
                ) : (
                  <span className="text-amber-200 font-black">
                    👑 Todos os continentes dominados!
                  </span>
                )}
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Section 3: Country Stamps & Flags Collection */}
      <section
        ref={stampsSectionRef}
        aria-labelledby="passport-stamps-heading"
        className="play-card relative overflow-clip rounded-[2rem] border border-cyan-400/25 p-5 sm:p-6 space-y-4"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/70 to-indigo-300/50"
        />

        <div className="relative z-10 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-cyan-400/25 to-indigo-500/15 border border-cyan-300/35 flex items-center justify-center text-cyan-200 shrink-0 shadow-[0_8px_20px_-8px_rgba(34,211,238,0.4)]">
                <Flag size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3
                  id="passport-stamps-heading"
                  className="text-base sm:text-lg font-black text-white play-display tracking-tight flex items-center gap-2 flex-wrap"
                >
                  <span>Carimbos e Bandeiras</span>
                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-[11px] font-black text-cyan-200 tabular-nums">
                    {passport.discoveredCountries.length}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400 font-medium truncate">
                  Clique em qualquer visto para inspecionar precisão, visitas e monumentos
                </p>
              </div>
            </div>

            {passport.discoveredCountries.length > 1 && (
              <div
                role="group"
                aria-label="Ordenar carimbos"
                className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-950/75 border border-white/10 self-start lg:self-auto"
              >
                <span className="px-1.5 text-slate-500 flex items-center" aria-hidden="true">
                  <ArrowUpDown size={12} />
                </span>
                {(
                  [
                    { id: 'precision', label: 'Precisão' },
                    { id: 'visits', label: 'Visitas' },
                    { id: 'name', label: 'A–Z' },
                  ] as const
                ).map(opt => {
                  const active = stampSort === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleStampSort(opt.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-1 ${
                        active
                          ? 'bg-cyan-500/25 border border-cyan-300/50 text-cyan-100'
                          : 'border border-transparent text-slate-400 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {availableStampContinents.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                aria-pressed={stampContinent === 'all'}
                onClick={() => handleStampContinent('all')}
                className={`shrink-0 px-3 py-1.5 rounded-full border text-[11px] font-black transition cursor-pointer tabular-nums ${
                  stampContinent === 'all'
                    ? 'bg-cyan-500/22 border-cyan-300/55 text-cyan-100'
                    : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                Todos ({passport.discoveredCountries.length})
              </button>
              {availableStampContinents.map(({ continent, count }) => {
                const meta = CONTINENT_META[continent]
                const active = stampContinent === continent
                return (
                  <button
                    key={continent}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleStampContinent(continent)}
                    className={`shrink-0 px-3 py-1.5 rounded-full border text-[11px] font-black transition cursor-pointer inline-flex items-center gap-1.5 tabular-nums ${
                      active
                        ? 'bg-cyan-500/22 border-cyan-300/55 text-cyan-100'
                        : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    <span>{meta.emoji}</span>
                    <span>{meta.short}</span>
                    <span className="opacity-70">{count}</span>
                  </button>
                )
              })}
            </div>
          )}

          {passport.discoveredCountries.length === 0 ? (
            <div className="rounded-2xl bg-slate-950/60 border border-dashed border-cyan-400/25 py-8 px-4 text-center space-y-1.5">
              <div className="text-3xl" aria-hidden="true">
                🛂
              </div>
              <p className="text-xs text-slate-300 font-semibold">
                {readOnlyFamily
                  ? `Os carimbos de países aparecerão aqui conforme ${studentLabel} realizar expedições.`
                  : 'Jogue uma expedição para conquistar seu primeiro carimbo de país no passaporte!'}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {paginatedStamps.map(c => {
                  const meta = CONTINENT_META[c.continent]
                  const precisionBadge = getErrorPrecisionBadge(c.bestErrorKm)
                  const countryMonCount = (
                    monumentsByCountry.get(String(c.code || '').toUpperCase()) || []
                  ).length

                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => handleOpenStamp(c)}
                      className="group relative overflow-clip text-left rounded-2xl bg-slate-950/75 border border-dashed border-cyan-400/30 hover:border-cyan-300/65 p-3.5 flex flex-col justify-between gap-3 transition-all duration-200 hover:-translate-y-0.5 hover:bg-slate-900/80 cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2"
                    >
                      {/* Watermark ISO code & visa seal */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -right-1 -top-2 font-black text-3xl tracking-tight text-white/[0.045] group-hover:text-cyan-300/[0.08] transition-colors select-none"
                      >
                        {c.code}
                      </span>

                      <div className="relative z-10 flex items-start gap-2.5 min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/12 flex items-center justify-center text-2xl shrink-0 group-hover:scale-105 transition-transform">
                          {countryCodeToFlagEmoji(c.code)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-black text-white truncate">
                              {c.name}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-cyan-500/12 border border-cyan-400/25 text-[8px] font-black tracking-[0.14em] text-cyan-200/90 uppercase shrink-0">
                              Visto
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 text-[10px] font-semibold text-slate-400">
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span className="truncate">{meta.short}</span>
                          </div>
                        </div>
                      </div>

                      <div className="relative z-10 flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-white/[0.08]">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/12 text-[10px] font-black text-slate-200 tabular-nums">
                            {c.visits}×
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-black tabular-nums inline-flex items-center gap-1 ${precisionBadge.className}`}
                          >
                            <Navigation size={9} aria-hidden="true" />
                            {precisionBadge.label}
                          </span>
                        </div>
                        {countryMonCount > 0 && (
                          <span
                            title={`${countryMonCount} ${countryMonCount === 1 ? 'monumento descoberto' : 'monumentos descobertos'}`}
                            className="px-1.5 py-0.5 rounded-full bg-emerald-500/14 border border-emerald-400/30 text-[10px] font-black text-emerald-200 tabular-nums"
                          >
                            🏛️ {countryMonCount}
                          </span>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>

              <PlayPaginationBar
                accent="cyan"
                variant="docked"
                currentPage={safeStampPage}
                totalItems={filteredStamps.length}
                pageSize={STAMPS_PAGE_SIZE}
                onPageChange={handleStampPageChange}
                itemLabel={{ singular: 'país', plural: 'países' }}
                ariaLabel="Paginação dos carimbos e bandeiras"
                className="rounded-2xl border border-white/10"
              />
            </>
          )}
        </div>
      </section>

      {/* Section 4: Album of Monuments & Curiosities */}
      <section
        ref={albumCardRef}
        className="play-card relative overflow-clip rounded-[2rem] border border-emerald-400/25 p-5 sm:p-6"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/65 to-transparent"
        />

        <h3 className="text-base font-black text-white">
          <button
            type="button"
            aria-expanded={albumOpen}
            aria-controls={albumPanelId}
            onClick={handleToggleAlbum}
            className="w-full min-h-[48px] flex items-center justify-between gap-3 text-left cursor-pointer rounded-2xl -m-1.5 p-1.5 hover:bg-white/[0.03] transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2"
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-400/25 to-teal-500/15 border border-emerald-300/35 flex items-center justify-center text-emerald-200 shrink-0">
                <BookOpen size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-2 flex-wrap">
                  <span className="text-base sm:text-lg font-black text-white play-display tracking-tight truncate">
                    Álbum de Monumentos & Curiosidades
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[11px] font-black text-emerald-200 tabular-nums shrink-0">
                    {passport.discoveredMonuments.length}{' '}
                    {passport.discoveredMonuments.length === 1 ? 'descoberto' : 'descobertos'}
                  </span>
                </span>
                <span className="block text-[11px] text-slate-400 font-medium truncate">
                  Arquivo histórico e cultural das expedições realizadas
                </span>
              </span>
            </span>

            <span className="flex items-center gap-2.5 shrink-0">
              {!albumOpen && recentAlbumFlags.length > 0 && (
                <span aria-hidden="true" className="hidden md:flex items-center -space-x-1.5">
                  {recentAlbumFlags.map(m => (
                    <span
                      key={m.id}
                      className="w-7 h-7 rounded-full bg-slate-900 border border-white/15 flex items-center justify-center text-sm shadow"
                    >
                      {countryCodeToFlagEmoji(m.countryCode)}
                    </span>
                  ))}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/12 border border-emerald-400/30 text-[11px] font-black text-emerald-100">
                <span>{albumOpen ? 'Recolher' : 'Explorar álbum'}</span>
                <ChevronDown
                  size={15}
                  aria-hidden="true"
                  className={`transition-transform duration-200 motion-reduce:transition-none ${
                    albumOpen ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </span>
          </button>
        </h3>

        {albumOpen && (
          <div id={albumPanelId} className="mt-4 pt-4 border-t border-white/10 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="relative w-full lg:w-80">
                <Search
                  size={14}
                  aria-hidden="true"
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={search}
                  onChange={e => handleSearchChange(e.target.value)}
                  placeholder="Buscar monumento, país ou curiosidade..."
                  aria-label="Buscar monumento, país ou curiosidade no álbum"
                  className="rounded-xl pl-9 pr-9 py-2 min-h-[42px] sm:min-h-[38px] text-base sm:text-xs w-full"
                />
                {search.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleSearchChange('')}
                    aria-label="Limpar busca"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5">
                <p className="text-[11px] text-slate-400 font-semibold tabular-nums">
                  {search.trim() || albumContinent !== 'all'
                    ? `${filteredMonuments.length} de ${passport.discoveredMonuments.length} monumentos`
                    : `${passport.discoveredMonuments.length} ${
                        passport.discoveredMonuments.length === 1
                          ? 'monumento no arquivo'
                          : 'monumentos no arquivo'
                      }`}
                </p>

                {passport.discoveredMonuments.length > 1 && (
                  <div
                    role="group"
                    aria-label="Ordenar álbum de monumentos"
                    className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-950/75 border border-white/10"
                  >
                    {(
                      [
                        { id: 'recent', label: 'Recentes' },
                        { id: 'precision', label: 'Precisão' },
                        { id: 'name', label: 'A–Z' },
                      ] as const
                    ).map(opt => {
                      const active = albumSort === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleAlbumSort(opt.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                            active
                              ? 'bg-emerald-500/22 border border-emerald-400/45 text-emerald-100'
                              : 'border border-transparent text-slate-400 hover:text-white hover:bg-white/[0.06]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            {availableAlbumContinents.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  aria-pressed={albumContinent === 'all'}
                  onClick={() => handleAlbumContinent('all')}
                  className={`shrink-0 px-3 py-1.5 rounded-full border text-[11px] font-black transition cursor-pointer tabular-nums ${
                    albumContinent === 'all'
                      ? 'bg-emerald-500/22 border-emerald-400/50 text-emerald-100'
                      : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  Todos ({passport.discoveredMonuments.length})
                </button>
                {availableAlbumContinents.map(({ continent, count }) => {
                  const meta = CONTINENT_META[continent]
                  const active = albumContinent === continent
                  return (
                    <button
                      key={continent}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleAlbumContinent(continent)}
                      className={`shrink-0 px-3 py-1.5 rounded-full border text-[11px] font-black transition cursor-pointer inline-flex items-center gap-1.5 tabular-nums ${
                        active
                          ? 'bg-emerald-500/22 border-emerald-400/50 text-emerald-100'
                          : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      <span>{meta.emoji}</span>
                      <span>{meta.short}</span>
                      <span className="opacity-70">{count}</span>
                    </button>
                  )
                })}
              </div>
            )}

            {filteredMonuments.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center rounded-2xl bg-slate-950/60 border border-white/10">
                {passport.discoveredMonuments.length === 0
                  ? readOnlyFamily
                    ? `Os monumentos e curiosidades descobertos por ${studentLabel} ficarão registrados neste arquivo educativo.`
                    : 'Jogue expedições para descobrir monumentos e curiosidades pelo mundo!'
                  : 'Nenhum monumento encontrado com os filtros atuais.'}
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {paginatedMonuments.map(m => {
                    const meta = CONTINENT_META[m.continent]
                    const precisionBadge = getErrorPrecisionBadge(m.bestErrorKm)
                    const discoveredDate = formatShortDatePtBr(m.discoveredAt)
                    return (
                      <article
                        key={m.id}
                        className="rounded-2xl bg-slate-950/70 border border-white/10 hover:border-emerald-400/35 p-4 flex flex-col justify-between gap-3 transition-colors"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xl shrink-0" aria-hidden="true">
                                {countryCodeToFlagEmoji(m.countryCode)}
                              </span>
                              <div className="min-w-0">
                                <h4 className="text-sm font-black text-white truncate leading-tight">
                                  {m.name}
                                </h4>
                                <span className="text-[10px] font-bold text-cyan-300">
                                  {m.country}
                                </span>
                              </div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-black shrink-0 tabular-nums inline-flex items-center gap-1 ${precisionBadge.className}`}
                            >
                              <span aria-hidden="true">🎯</span>
                              {precisionBadge.label}
                            </span>
                          </div>

                          <p className="rounded-xl bg-white/[0.03] border border-white/[0.06] border-l-2 border-l-emerald-400/65 px-3 py-2 text-xs text-slate-200 leading-relaxed">
                            {m.curiosity}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-slate-400">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span>{m.continent}</span>
                          </span>
                          {discoveredDate && (
                            <span className="inline-flex items-center gap-1 tabular-nums text-slate-500">
                              <Calendar size={10} aria-hidden="true" />
                              {discoveredDate}
                            </span>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>

                <PlayPaginationBar
                  accent="cyan"
                  variant="docked"
                  currentPage={safeAlbumPage}
                  totalItems={filteredMonuments.length}
                  pageSize={MONUMENTS_PAGE_SIZE}
                  onPageChange={handleAlbumPageChange}
                  itemLabel={{ singular: 'monumento', plural: 'monumentos' }}
                  ariaLabel="Paginação do álbum de monumentos e curiosidades"
                  className="rounded-2xl border border-white/10"
                />
              </>
            )}
          </div>
        )}
      </section>

      {/* Section 5: Explorer Ranks Roadmap (Visual Track + 3x3 Grid) */}
      <section
        aria-labelledby="passport-career-heading"
        className="play-card relative overflow-clip rounded-[2rem] border border-violet-400/30 p-5 sm:p-6 space-y-5"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-300/75 to-amber-300/60"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-12 w-60 h-60 rounded-full bg-violet-500/14 blur-3xl"
        />

        <div className="relative z-10 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-500/25 to-amber-400/20 border border-violet-300/40 flex items-center justify-center text-amber-200 shrink-0 shadow-[0_8px_20px_-8px_rgba(139,92,246,0.45)]">
                <Crown size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3
                  id="passport-career-heading"
                  className="text-base sm:text-lg font-black text-white play-display tracking-tight"
                >
                  Carreira de Explorador
                </h3>
                <p className="text-[11px] text-slate-400 font-medium">
                  {requireMilestones
                    ? `${effectiveRanks.length} patentes em 4 Eras — exige Geo XP + requisitos de maestria`
                    : `${effectiveRanks.length} patentes em 4 Eras acumulando Geo XP`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <span
                className={`px-2.5 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 ${careerPresetMeta.badgeClass}`}
              >
                <span>{careerPresetMeta.emoji}</span>
                <span>{careerPresetMeta.label}</span>
              </span>
              <span className="px-3 py-1 rounded-full bg-violet-500/18 border border-violet-400/35 text-[11px] font-black text-violet-100 tabular-nums">
                Patente {rankInfo.rank.level}/{effectiveRanks.length}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-amber-400/15 border border-amber-300/35 text-[11px] font-black text-amber-200 tabular-nums">
                {overallCareerPct}% ao topo
              </span>
            </div>
          </div>

          {/* Alert if student reached XP but still lacks Mastery Requirements */}
          {rankInfo.blockedByMilestones && rankInfo.nextRank && (
            <div className="rounded-2xl bg-amber-500/12 border border-amber-400/45 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-start gap-2 text-amber-100">
                <span className="text-base shrink-0" aria-hidden="true">⚠️</span>
                <div>
                  <div className="font-black">
                    Geo XP suficiente para {rankInfo.nextRank.emoji} {rankInfo.nextRank.title}!
                  </div>
                  <div className="text-[11px] text-amber-200/85">
                    {readOnlyFamily
                      ? `Assim que ${studentLabel} concluir os requisitos pendentes abaixo, a promoção e o bônus serão desbloqueados.`
                      : 'Cumpra os requisitos pendentes abaixo para desbloquear sua promoção e resgatar o bônus.'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Horizontal Milestone Track (12 ranks) */}
          <div className="overflow-x-auto no-scrollbar pb-1">
            <div className="relative flex items-center justify-between min-w-[680px] px-3 py-2">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-7 right-7 top-1/2 -translate-y-1/2 h-1 rounded-full bg-white/10"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-7 top-1/2 -translate-y-1/2 h-1 rounded-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-fuchsia-400 transition-all duration-700"
                style={{
                  width: `calc((100% - 3.5rem) * ${careerTrackPct / 100})`,
                }}
              />
              {effectiveRanks.map((r: any) => {
                const isCurrent = r.status === 'current' || r.level === rankInfo.rank.level
                const isUnlocked = r.status === 'unlocked' || r.level < rankInfo.rank.level
                const eraMeta = GEO_CAREER_ERA_META[(r.era || 'iniciacao') as GeoRankEra] || GEO_CAREER_ERA_META.iniciacao
                return (
                  <div
                    key={r.level}
                    title={`NVL ${r.level} (${eraMeta.label}): ${r.title} (${Number(r.minXp || 0).toLocaleString('pt-BR')} XP)`}
                    className={`relative z-10 w-9 h-9 rounded-full flex items-center justify-center text-base border transition-transform ${
                      isCurrent
                        ? 'bg-slate-950 border-amber-300 ring-4 ring-amber-400/25 scale-110 shadow-[0_0_24px_rgba(251,191,36,0.55)]'
                        : isUnlocked
                          ? 'bg-emerald-950/90 border-emerald-400/60 shadow-[0_0_12px_-4px_rgba(52,211,153,0.65)]'
                          : 'bg-slate-950/95 border-white/12 opacity-60 grayscale'
                    }`}
                  >
                    <span aria-hidden="true">{r.emoji}</span>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Era Filter Pills */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              aria-pressed={careerEraFilter === 'all'}
              onClick={() => {
                playSfx.click()
                setCareerEraFilter('all')
              }}
              className={`shrink-0 px-3 py-1.5 rounded-full border text-[11px] font-black transition cursor-pointer tabular-nums ${
                careerEraFilter === 'all'
                  ? 'bg-violet-500/25 border-violet-300/60 text-white'
                  : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              Todas ({effectiveRanks.length})
            </button>
            {(['iniciacao', 'exploracao', 'maestria', 'lenda'] as GeoRankEra[]).map(eraId => {
              const eraMeta = GEO_CAREER_ERA_META[eraId]
              const count = effectiveRanks.filter((r: any) => r.era === eraId).length
              const active = careerEraFilter === eraId
              return (
                <button
                  key={eraId}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    playSfx.click()
                    setCareerEraFilter(eraId)
                  }}
                  className={`shrink-0 px-3 py-1.5 rounded-full border text-[11px] font-black transition cursor-pointer inline-flex items-center gap-1.5 tabular-nums ${
                    active
                      ? `${eraMeta.badgeClass} ring-1 ring-white/35`
                      : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <span>{eraMeta.emoji}</span>
                  <span>{eraMeta.label}</span>
                  <span className="opacity-70">{count}</span>
                </button>
              )
            })}
          </div>

          {/* Rank Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredCareerRanks.map((r: any) => {
              const isCurrent = r.status === 'current' || r.level === rankInfo.rank.level
              const isUnlocked = r.status === 'unlocked' || r.level < rankInfo.rank.level
              const isNext = r.status === 'next' || r.level === rankInfo.rank.level + 1
              const xpRemaining = Math.max(0, Number(r.minXp || 0) - passport.geoXp)
              const eraMeta = GEO_CAREER_ERA_META[(r.era || 'iniciacao') as GeoRankEra] || GEO_CAREER_ERA_META.iniciacao
              const requirements: GeoRankRequirementCheck[] = Array.isArray(r.requirements) ? r.requirements : []
              const showBonus = (r.rewardXp > 0 || r.rewardCoins > 0) && rankInfo.careerConfig?.rankUpRewardsEnabled !== false

              return (
                <article
                  key={r.level}
                  className={`relative overflow-clip rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-all duration-200 ${
                    isCurrent
                      ? 'play-power-sheen bg-gradient-to-br from-amber-500/18 via-slate-950/85 to-violet-500/18 border-amber-300/65 ring-1 ring-amber-300/35 shadow-[0_16px_36px_-16px_rgba(251,191,36,0.48)]'
                      : isUnlocked
                        ? 'bg-slate-950/75 border-emerald-400/35 hover:border-emerald-300/55'
                        : isNext
                          ? 'bg-slate-950/75 border-violet-400/45 hover:border-violet-300/65'
                          : 'bg-slate-950/55 border-white/10 opacity-90 hover:opacity-100'
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${r.gradient} ${
                      isUnlocked || isCurrent ? 'opacity-100' : isNext ? 'opacity-70' : 'opacity-30'
                    }`}
                  />

                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center text-xl shrink-0 ${
                            isCurrent
                              ? 'bg-amber-400/20 border-amber-300/50'
                              : isUnlocked
                                ? 'bg-emerald-500/15 border-emerald-400/35'
                                : isNext
                                  ? 'bg-violet-500/15 border-violet-400/35'
                                  : 'bg-white/[0.04] border-white/10 grayscale'
                          }`}
                        >
                          {r.emoji}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400 tabular-nums">
                              NVL {String(r.level).padStart(2, '0')}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded-md border text-[8px] font-black uppercase ${eraMeta.badgeClass}`}>
                              {eraMeta.label}
                            </span>
                          </div>
                          <h4
                            className={`text-sm font-black truncate leading-tight mt-0.5 ${
                              isCurrent
                                ? 'text-amber-100'
                                : isUnlocked
                                  ? 'text-white'
                                  : isNext
                                    ? 'text-violet-100'
                                    : 'text-slate-200'
                            }`}
                          >
                            {r.title}
                          </h4>
                        </div>
                      </div>

                      {isCurrent ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-400/22 border border-amber-300/55 text-[10px] font-black text-amber-100 shrink-0">
                          ★ Atual
                        </span>
                      ) : isUnlocked ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/18 border border-emerald-400/40 text-[10px] font-black text-emerald-200 shrink-0 inline-flex items-center gap-1">
                          <CheckCircle2 size={10} aria-hidden="true" />
                          Feito
                        </span>
                      ) : isNext ? (
                        <span className="px-2 py-0.5 rounded-full bg-violet-500/22 border border-violet-400/45 text-[10px] font-black text-violet-100 shrink-0">
                          Próxima
                        </span>
                      ) : (
                        <span className="p-1 rounded-full bg-white/[0.04] border border-white/10 text-slate-500 shrink-0">
                          <Lock size={11} aria-hidden="true" />
                        </span>
                      )}
                    </div>

                    {/* Checklist of XP + Mastery Requirements */}
                    {r.level > 1 && (
                      <div className="space-y-1.5 rounded-xl bg-black/30 border border-white/[0.06] p-2.5 text-[10px]">
                        <div className="flex items-center justify-between gap-2 font-bold tabular-nums">
                          <span className={r.xpMet ? 'text-emerald-300' : 'text-slate-300'}>
                            {r.xpMet ? '✓' : '○'} Geo XP
                          </span>
                          <span className={r.xpMet ? 'text-emerald-200' : 'text-white'}>
                            {Math.min(passport.geoXp, r.minXp).toLocaleString('pt-BR')} / {Number(r.minXp || 0).toLocaleString('pt-BR')}
                          </span>
                        </div>
                        {requireMilestones &&
                          requirements.map(req => (
                            <div
                              key={req.key}
                              className="flex items-center justify-between gap-2 font-bold tabular-nums"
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

                  {/* Card Footer: Progress Bar / Reward Bonus */}
                  <div className="space-y-2 pt-1 border-t border-white/[0.06]">
                    {isCurrent && (
                      <div className="space-y-1">
                        <div className="h-1.5 rounded-full bg-white/10 overflow-clip">
                          <div
                            className={`h-full rounded-full bg-gradient-to-r ${theme.progressBar} transition-all duration-700`}
                            style={{ width: `${Math.max(4, Math.min(100, rankInfo.progressPct))}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10px] font-bold tabular-nums">
                          <span className="text-amber-200">
                            {Number(r.minXp || 0).toLocaleString('pt-BR')} XP base
                          </span>
                          <span className="text-white">
                            {rankInfo.nextRank
                              ? rankInfo.blockedByMilestones
                                ? 'Complete requisitos ↑'
                                : `${rankInfo.progressPct}% • faltam ${rankInfo.xpNeeded.toLocaleString('pt-BR')} XP`
                              : '100% • Patente Máxima!'}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[10px] font-bold tabular-nums">
                      {showBonus ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/12 border border-amber-400/25 text-amber-200">
                          {r.bonusClaimed ? '✓ Resgatado:' : '🎁'} +{Number(r.rewardXp).toLocaleString('pt-BR')} XP · +{Number(r.rewardCoins).toLocaleString('pt-BR')} 🪙
                        </span>
                      ) : (
                        <span className="text-slate-500">Patente inicial</span>
                      )}
                      {!isCurrent && (
                        <span className={isUnlocked ? 'text-emerald-300' : isNext ? 'text-violet-200' : 'text-slate-500'}>
                          {isUnlocked
                            ? 'Desbloqueada'
                            : xpRemaining > 0
                              ? `-${xpRemaining.toLocaleString('pt-BR')} XP`
                              : requireMilestones && !r.milestonesMet
                                ? 'Falta requisito'
                                : 'Pronta'}
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      {/* Native <dialog> for Country Stamp Inspection */}
      <dialog
        ref={stampDialogRef}
        aria-labelledby={stampDialogTitleId}
        onClose={() => {
          if (selectedCountry) setSelectedCountry(null)
        }}
        onPointerDown={handleStampDialogPointerDown}
        onPointerUp={handleStampDialogPointerUp}
        {...({ closedby: 'any' } as any)}
        className="play-dialog w-full max-w-lg"
      >
        {selectedCountry && (() => {
          const contMeta = CONTINENT_META[selectedCountry.continent]
          const firstVisitLabel = formatShortDatePtBr(selectedCountry.firstVisitedAt)
          const precisionBadge = getErrorPrecisionBadge(selectedCountry.bestErrorKm)
          const precisionInfo = getPrecisionTier(selectedCountry.bestErrorKm)

          return (
            <div className="play-card relative overflow-clip rounded-[2rem] border border-cyan-400/40 p-5 sm:p-6 space-y-5 shadow-[0_28px_72px_-16px_rgba(6,182,212,0.45)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/85 to-emerald-300/70"
              />

              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-12 h-12 rounded-2xl bg-slate-950/85 border border-white/15 flex items-center justify-center text-3xl shrink-0 shadow-lg">
                    {countryCodeToFlagEmoji(selectedCountry.code)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-[9px] font-black uppercase tracking-[0.16em] text-cyan-200">
                        Visto {selectedCountry.code}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/12 text-[10px] font-bold text-slate-200">
                        <span>{contMeta.emoji}</span>
                        <span>{selectedCountry.continent}</span>
                      </span>
                    </div>
                    <h1
                      id={stampDialogTitleId}
                      className="text-xl sm:text-2xl font-black text-white play-display tracking-tight truncate"
                    >
                      {selectedCountry.name}
                    </h1>
                    {firstVisitLabel && (
                      <p className="text-[11px] text-slate-400 font-medium inline-flex items-center gap-1 mt-0.5">
                        <Calendar size={11} aria-hidden="true" />
                        Primeiro carimbo em {firstVisitLabel}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  autoFocus
                  onClick={() => stampDialogRef.current?.close()}
                  aria-label="Fechar detalhes do carimbo"
                  className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/12 text-slate-200 hover:text-white flex items-center justify-center cursor-pointer transition shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>

              {/* 3 Mini KPIs */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 text-center">
                  <div className="text-lg font-black text-cyan-300 tabular-nums leading-none">
                    {selectedCountry.visits}×
                  </div>
                  <div className="mt-1 text-[10px] font-bold text-slate-400">Visitas</div>
                </div>
                <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 text-center">
                  <div
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-black tabular-nums ${precisionBadge.className}`}
                  >
                    {precisionBadge.label}
                  </div>
                  <div className="mt-1 text-[10px] font-bold text-slate-400 truncate">
                    {precisionInfo.label}
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 text-center">
                  <div className="text-lg font-black text-emerald-300 tabular-nums leading-none">
                    {selectedCountryMonuments.length}
                  </div>
                  <div className="mt-1 text-[10px] font-bold text-slate-400">
                    {selectedCountryMonuments.length === 1 ? 'Monumento' : 'Monumentos'}
                  </div>
                </div>
              </div>

              {/* Discovered Monuments in Country */}
              <div className="space-y-2.5">
                <h2 className="text-xs font-black uppercase tracking-[0.14em] text-slate-300 flex items-center gap-1.5">
                  <BookOpen size={13} className="text-emerald-300" aria-hidden="true" />
                  Monumentos Descobertos neste País
                </h2>
                {selectedCountryMonuments.length === 0 ? (
                  <p className="rounded-2xl bg-slate-950/60 border border-white/10 p-4 text-xs text-slate-400 text-center leading-relaxed">
                    Você já carimbou {selectedCountry.name}! Continue explorando este país para registrar monumentos e curiosidades no seu álbum.
                  </p>
                ) : (
                  <div className="max-h-60 overflow-y-auto overscroll-contain space-y-2 pr-1">
                    {selectedCountryMonuments.map(m => {
                      const monBadge = getErrorPrecisionBadge(m.bestErrorKm)
                      return (
                        <div
                          key={m.id}
                          className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-white truncate">
                              {m.name}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-black shrink-0 tabular-nums ${monBadge.className}`}
                            >
                              🎯 {monBadge.label}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 leading-relaxed">
                            {m.curiosity}
                          </p>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => stampDialogRef.current?.close()}
                  className="px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/32 border border-cyan-400/45 text-cyan-100 text-xs font-black cursor-pointer transition focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2"
                >
                  Fechar
                </button>
              </div>
            </div>
          )
        })()}
      </dialog>
    </div>
  )
}
