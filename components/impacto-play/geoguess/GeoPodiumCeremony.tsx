'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  Compass,
  Crown,
  Gift,
  Loader2,
  MapPin,
  RotateCcw,
  Sparkles,
  Star,
  Target,
  Trophy,
  Zap,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import type { CrateApiPayload } from '@/components/impacto-play/RewardCrateModal'
import { GeoInteractiveMap } from '@/components/impacto-play/geoguess/GeoInteractiveMap'
import { formatDistanceKm } from '@/lib/impacto-play/geoguess/scoring'
import { GEO_MEDAL_TIERS, computeSoloMedalPct } from '@/lib/impacto-play/geoguess/scopes'
import { geoSfx } from '@/lib/impacto-play/geoguess/soundEngine'
import { CRATE_TIER_META, RARITY_META, type CrateTier } from '@/lib/impacto-play/rewardCrate'
import { cn } from '@/lib/utils'
import {
  GEOGUESS_MOMENTS,
  countryCodeToFlagEmoji,
  type GeoContinent,
  type GeoMapProvider,
  type GeoMatchRoundSummary,
  type GeoMomentId,
  type GeoRematchRoomInfo,
  type GeoSoloMedalTier,
  type GeoSurvivalRoundLog,
} from '@/lib/impacto-play/geoguess/types'

export interface GeoPodiumCeremonyProps {
  roomId: string
  mapProvider?: GeoMapProvider
  restarting?: boolean
  rematchInfo?: GeoRematchRoomInfo | null
  isReadOnly?: boolean
  crateClaimedReward?: CrateApiPayload | null
  onOpenCrate?: () => void
  onCinematicComplete?: () => void
  summary: {
    rank: number
    isWinner: boolean
    isSolo?: boolean
    isSpectatorSummary?: boolean
    alreadyCompletedDailyToday?: boolean
    modeId?: string
    modeName?: string
    mapScope?: 'world' | 'brazil'
    maxPossibleScore?: number
    durationSeconds?: number
    roundSummaries?: GeoMatchRoundSummary[]
    totalScore: number
    avgErrorKm: number
    bestErrorKm: number
    countriesHit: number
    citiesHit?: number
    perfectGuesses: number
    moments: GeoMomentId[]
    xpAwarded: number
    coinsAwarded: number
    geoXpAwarded: number
    isStaffNoXp?: boolean
    geoRankUp?: { level?: number; title: string; emoji: string; bonusXp?: number; bonusCoins?: number } | null
    newlyDiscoveredCountries: number
    newContinentsCompleted: GeoContinent[]
    crateEligible?: boolean
    crateChancePct?: number | null
    crateTier?: string | null
    crateTierWeights?: Record<string, number> | null
    cratePositionLabel?: string | null
    crateAlreadyClaimed?: boolean
    crateClaimedSummary?: {
      tier?: string | null
      winner?: {
        name?: string
        subtitle?: string
        rarity?: 'common' | 'rare' | 'epic' | 'legendary'
      }
    } | null
    rewardsClaimed?: boolean
    soloMedal?: GeoSoloMedalTier
    previousSoloMedal?: GeoSoloMedalTier
    isNewRecord?: boolean
    medalUpgraded?: boolean
    scopeLabel?: string
    teamStandings?: Array<{ team: string; totalScore: number; members: number }> | null
    turmaStandings?: Array<{ turma: string; totalScore: number; avgScore: number; members: number }> | null
    winningTeam?: string | null
    leftEarly?: boolean
    leftReason?: string | null
    eliminatedRound?: number | null
    unlimitedRounds?: boolean
    roundsCompleted?: number
    totalMatchRounds?: number
    survivalArenaTimeline?: GeoSurvivalRoundLog[]
    podium: Array<{
      rank: number
      playerId: string
      playerName: string
      turma?: string
      team?: string | null
      avatarUrl: string
      totalScore: number
      isBot?: boolean
      hasLeft?: boolean
      leftReason?: string | null
      eliminatedRound?: number | null
      roundsCompleted?: number
      avgErrorKm?: number | null
      bestErrorKm?: number | null
      countriesHit?: number
      survivedAll?: boolean
    }>
  }
  myPlayerId: string
  onPlayAgain: () => void
  onPlaySameMode?: () => void
  onBackToLobby: () => void
}

type CeremonyStage = 'intro' | 'reveal' | 'highlights' | 'card'
type TierKey = 'platinum' | 'gold' | 'silver' | 'bronze' | 'explorer'

interface CeremonyTheme {
  tierId: TierKey
  emoji: string
  badgeLabel: string
  headline: string
  funSubline: string
  stars: number
  scoreGradient: string
  barGradient: string
  ringColor: string
  glowColor: string
  borderClass: string
  badgeClass: string
  auroraPrimary: string
  auroraSecondary: string
  medallionBg: string
  backdropRadial: string
  celebrate: boolean
  isPlatinum: boolean
  nextGoalText: string
}

const CONFETTI_PARTICLES = Array.from({ length: 36 }, (_, i) => {
  const angleDeg = i * (360 / 36) + (i % 3 === 0 ? -5 : i % 3 === 1 ? 4 : 0)
  const rad = (angleDeg * Math.PI) / 180
  const dist = 110 + (i % 4) * 56
  const cx = `${Math.round(Math.cos(rad) * dist)}px`
  const cy = `${Math.round(Math.sin(rad) * dist)}px`
  const rot = `${(i % 2 === 0 ? 1 : -1) * (180 + (i % 5) * 65)}deg`
  const delay = `${((i % 9) * 0.04).toFixed(3)}s`
  const colors = [
    'bg-amber-300',
    'bg-cyan-300',
    'bg-emerald-300',
    'bg-fuchsia-300',
    'bg-yellow-200',
    'bg-sky-300',
    'bg-rose-300',
  ]
  const shape = i % 3 === 0 ? 'w-2.5 h-2.5 rounded-full' : i % 3 === 1 ? 'w-3 h-1.5 rounded-sm' : 'w-2 h-2 rotate-45 rounded-[2px]'
  return { id: i, cx, cy, rot, delay, color: colors[i % colors.length], shape }
})

function computeExplorerArchetype(
  summary: GeoPodiumCeremonyProps['summary'],
  pct: number,
  roundsCount: number
): { emoji: string; title: string; subtitle: string } {
  const isRace = summary.modeId === 'corrida_global'
  if (isRace && summary.isWinner && roundsCount >= 6) {
    return {
      emoji: '👑',
      title: 'Lenda da Corrida',
      subtitle: 'Velocidade e precisão no topo absoluto!',
    }
  }
  if (isRace && roundsCount >= 7) {
    return {
      emoji: '🏎️',
      title: 'Relâmpago Global',
      subtitle: 'Voando pelos continentes sem perder o foco!',
    }
  }
  if (summary.perfectGuesses >= 2 || (summary.bestErrorKm > 0 && summary.bestErrorKm < 25)) {
    return {
      emoji: '🎯',
      title: 'Sniper Orbital',
      subtitle: 'Mira digna de satélite de última geração!',
    }
  }
  if (summary.countriesHit >= Math.max(4, Math.ceil(roundsCount * 0.75)) && roundsCount > 0) {
    return {
      emoji: '🌍',
      title: 'Cidadão do Mundo',
      subtitle: 'Reconhece qualquer bandeira, língua ou paisagem!',
    }
  }
  if (pct >= 60) {
    return {
      emoji: '⚡',
      title: 'Olhar de Águia',
      subtitle: 'Leitura geográfica afiada em cada rodada!',
    }
  }
  return {
    emoji: '🧭',
    title: 'Explorador Destemido',
    subtitle: 'Coragem total para desbravar cada canto do planeta!',
  }
}

const MILESTONES = GEO_MEDAL_TIERS.map(t => ({
  pct: t.minPct,
  emoji: t.emoji,
  label: t.label,
}))

function formatDuration(sec?: number): string {
  const s = Math.max(0, Math.round(sec || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

function getDistanceVibe(km: number): string {
  if (km <= 0) return 'Sem distância registrada'
  if (km < 30) return 'Mira cirúrgica!'
  if (km < 180) return 'Visão de águia!'
  if (km < 900) return 'Na região certa!'
  if (km < 2500) return 'Boa noção global!'
  if (km < 6000) return 'Cruzando oceanos!'
  return 'Aventura intercontinental!'
}

function computeStars(totalScore: number, pct: number): number {
  if (totalScore <= 0) return 0
  if (pct >= 96) return 5
  if (pct >= 80) return 4
  if (pct >= 60) return 3
  if (pct >= 40) return 2
  return 1
}

function computeNextGoalText(totalScore: number, maxScore: number, pct: number, roundsCount?: number): string {
  if (totalScore <= 0 && (roundsCount ?? 0) === 0) {
    return 'Jogue uma partida completa para desbloquear medalhas!'
  }
  const exactPct = (Math.max(0, totalScore) / Math.max(1, maxScore)) * 100
  if (exactPct >= 96) return '💎 Topo absoluto! Você atingiu a maestria Platina!'
  const target =
    exactPct >= 80
      ? { label: 'Platina 💎', pct: 96 }
      : exactPct >= 60
        ? { label: 'Ouro 🥇', pct: 80 }
        : exactPct >= 40
          ? { label: 'Prata 🥈', pct: 60 }
          : { label: 'Bronze 🥉', pct: 40 }
  const neededScore = Math.max(1, Math.ceil((target.pct / 100) * maxScore) - totalScore)
  const pctGap = Math.max(1, target.pct - pct)
  return `Faltam +${pctGap}% (${neededScore.toLocaleString('pt-BR')} pts) para ${target.label}`
}

function resolveCeremonyTheme(params: {
  isSolo: boolean
  isWinner: boolean
  rank: number
  pct: number
  totalScore: number
  maxScore: number
  soloMedal?: GeoSoloMedalTier
  roundsCount?: number
}): CeremonyTheme {
  const { isSolo, isWinner, rank, pct, totalScore, maxScore, soloMedal, roundsCount } = params

  const effectiveWinner = Boolean(isWinner) && totalScore > 0
  const exactPct = (Math.max(0, totalScore) / Math.max(1, maxScore)) * 100
  const stars = computeStars(totalScore, pct)
  const nextGoalText = computeNextGoalText(totalScore, maxScore, pct, roundsCount)

  if (totalScore <= 0) {
    return {
      tierId: 'explorer',
      emoji: '🧭',
      badgeLabel: 'Partida Encerrada',
      headline: 'SEM PONTUAÇÃO NESTA PARTIDA',
      funSubline: 'Nenhum palpite pontuou nesta expedição — tente novamente para conquistar medalhas!',
      stars: 0,
      scoreGradient: 'from-cyan-200 via-emerald-200 to-sky-200',
      barGradient: 'from-cyan-400 via-sky-400 to-emerald-400',
      ringColor: '#22d3ee',
      glowColor: 'rgba(34,211,238,0.42)',
      borderClass: 'border-cyan-400/35',
      badgeClass: 'bg-cyan-500/15 border-cyan-300/45 text-cyan-100',
      auroraPrimary: 'bg-cyan-500/20',
      auroraSecondary: 'bg-emerald-500/18',
      medallionBg: 'from-cyan-400/28 via-sky-500/22 to-emerald-400/24',
      backdropRadial: 'bg-[radial-gradient(circle_at_50%_44%,rgba(6,182,212,0.3),rgba(16,185,129,0.18)_42%,rgba(2,6,23,0.985)_84%)]',
      celebrate: false,
      isPlatinum: false,
      nextGoalText,
    }
  }

  const derivedTier: TierKey =
    isSolo && soloMedal && soloMedal !== 'none'
      ? soloMedal
      : !isSolo && effectiveWinner
        ? 'gold'
        : exactPct >= 96
          ? 'platinum'
          : exactPct >= 80
            ? 'gold'
            : exactPct >= 60
              ? 'silver'
              : exactPct >= 40
                ? 'bronze'
                : 'explorer'

  if (derivedTier === 'platinum') {
    return {
      tierId: 'platinum',
      emoji: '💎',
      badgeLabel: isSolo ? 'Medalha de Platina' : 'Lenda da Partida',
      headline: 'PERFEIÇÃO LENDÁRIA!',
      funSubline: 'Seu GPS mental deveria ser estudado pela ciência!',
      stars,
      scoreGradient: 'from-fuchsia-200 via-cyan-100 to-amber-200',
      barGradient: 'from-cyan-300 via-fuchsia-400 to-amber-300',
      ringColor: '#67e8f9',
      glowColor: 'rgba(103,232,249,0.58)',
      borderClass: 'border-cyan-300/55',
      badgeClass: 'bg-gradient-to-r from-cyan-400/25 via-fuchsia-400/25 to-amber-300/25 border-cyan-200/70 text-white geo-platinum-holo',
      auroraPrimary: 'bg-cyan-400/25',
      auroraSecondary: 'bg-fuchsia-500/22',
      medallionBg: 'from-cyan-400/35 via-fuchsia-500/30 to-amber-300/35',
      backdropRadial: 'bg-[radial-gradient(circle_at_50%_44%,rgba(34,211,238,0.34),rgba(192,132,252,0.22)_40%,rgba(2,6,23,0.985)_84%)]',
      celebrate: true,
      isPlatinum: true,
      nextGoalText,
    }
  }

  if (derivedTier === 'gold') {
    return {
      tierId: 'gold',
      emoji: isSolo ? '🥇' : '👑',
      badgeLabel: isSolo ? 'Medalha de Ouro' : effectiveWinner ? 'Campeão da Expedição!' : 'Medalha de Ouro',
      headline: effectiveWinner && !isSolo ? (pct >= 60 ? 'CAMPEÃO SUPREMO!' : 'CAMPEÃO DA EXPEDIÇÃO!') : 'EXPEDIÇÃO DOURADA!',
      funSubline:
        effectiveWinner && !isSolo
          ? pct >= 60
            ? 'Navegação impecável! Você dominou o globo com estilo.'
            : 'Vitória garantida na arena! Melhore sua precisão para alcançar Ouro e Platina!'
          : 'Navegação impecável! Você dominou o globo com estilo.',
      stars,
      scoreGradient: 'from-yellow-200 via-amber-300 to-emerald-200',
      barGradient: 'from-emerald-400 via-yellow-300 to-amber-400',
      ringColor: '#facc15',
      glowColor: 'rgba(250,204,21,0.55)',
      borderClass: 'border-amber-400/50',
      badgeClass: 'bg-amber-400/20 border-amber-300/65 text-amber-100',
      auroraPrimary: 'bg-amber-400/25',
      auroraSecondary: 'bg-emerald-500/18',
      medallionBg: 'from-yellow-300/35 via-amber-500/28 to-orange-500/25',
      backdropRadial: 'bg-[radial-gradient(circle_at_50%_44%,rgba(250,204,21,0.32),rgba(16,185,129,0.2)_42%,rgba(2,6,23,0.985)_84%)]',
      celebrate: true,
      isPlatinum: false,
      nextGoalText,
    }
  }

  if (derivedTier === 'silver') {
    return {
      tierId: 'silver',
      emoji: '🥈',
      badgeLabel: isSolo ? 'Medalha de Prata' : `${rank}º Lugar • Prata`,
      headline: 'OLHAR DE ÁGUIA!',
      funSubline: 'Sensacional! Você passou muito perto de uma pontuação épica.',
      stars,
      scoreGradient: 'from-white via-cyan-100 to-slate-200',
      barGradient: 'from-cyan-400 via-sky-300 to-emerald-300',
      ringColor: '#94a3b8',
      glowColor: 'rgba(148,163,184,0.48)',
      borderClass: 'border-slate-300/45',
      badgeClass: 'bg-slate-300/18 border-slate-200/60 text-slate-100',
      auroraPrimary: 'bg-slate-300/20',
      auroraSecondary: 'bg-cyan-400/20',
      medallionBg: 'from-slate-200/30 via-sky-300/20 to-slate-500/25',
      backdropRadial: 'bg-[radial-gradient(circle_at_50%_44%,rgba(148,163,184,0.28),rgba(34,211,238,0.18)_42%,rgba(2,6,23,0.985)_84%)]',
      celebrate: true,
      isPlatinum: false,
      nextGoalText,
    }
  }

  if (derivedTier === 'bronze') {
    return {
      tierId: 'bronze',
      emoji: '🥉',
      badgeLabel: isSolo ? 'Medalha de Bronze' : `${rank}º Lugar • Bronze`,
      headline: 'BÚSSOLA AFIADA!',
      funSubline: 'Ótima jornada pelo planeta — mais uma rodada e o Ouro é seu!',
      stars,
      scoreGradient: 'from-orange-200 via-amber-200 to-yellow-100',
      barGradient: 'from-orange-400 via-amber-400 to-emerald-400',
      ringColor: '#fb923c',
      glowColor: 'rgba(251,146,60,0.48)',
      borderClass: 'border-orange-400/42',
      badgeClass: 'bg-orange-500/20 border-orange-300/55 text-orange-100',
      auroraPrimary: 'bg-orange-500/22',
      auroraSecondary: 'bg-amber-400/16',
      medallionBg: 'from-orange-400/32 via-amber-600/24 to-yellow-500/20',
      backdropRadial: 'bg-[radial-gradient(circle_at_50%_44%,rgba(251,146,60,0.28),rgba(245,158,11,0.16)_42%,rgba(2,6,23,0.985)_84%)]',
      celebrate: false,
      isPlatinum: false,
      nextGoalText,
    }
  }

  return {
    tierId: 'explorer',
    emoji: '🧭',
    badgeLabel: isSolo ? 'Explorador em Evolução' : `${rank}º Lugar`,
    headline: 'MISSÃO CUMPRIDA!',
    funSubline: 'O mapa é gigante e cada expedição deixa seu radar mais forte!',
    stars,
    scoreGradient: 'from-cyan-200 via-emerald-200 to-sky-200',
    barGradient: 'from-cyan-400 via-sky-400 to-emerald-400',
    ringColor: '#22d3ee',
    glowColor: 'rgba(34,211,238,0.42)',
    borderClass: 'border-cyan-400/35',
    badgeClass: 'bg-cyan-500/15 border-cyan-300/45 text-cyan-100',
    auroraPrimary: 'bg-cyan-500/20',
    auroraSecondary: 'bg-emerald-500/18',
    medallionBg: 'from-cyan-400/28 via-sky-500/22 to-emerald-400/24',
    backdropRadial: 'bg-[radial-gradient(circle_at_50%_44%,rgba(6,182,212,0.3),rgba(16,185,129,0.18)_42%,rgba(2,6,23,0.985)_84%)]',
    celebrate: false,
    isPlatinum: false,
    nextGoalText,
  }
}

function useCountUp(target: number, active: boolean, durationMs = 950): number {
  const reduceMotion = useReducedMotion()
  const [val, setVal] = useState(0)

  useEffect(() => {
    if (!active) {
      setVal(0)
      return
    }
    if (reduceMotion || target === 0) {
      setVal(target)
      return
    }
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs)
      const eased = 1 - Math.pow(1 - t, 3)
      setVal(Math.round(target * eased))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, active, durationMs, reduceMotion])

  return val
}

export const GeoPodiumCeremony: React.FC<GeoPodiumCeremonyProps> = ({
  roomId,
  mapProvider = 'openfreemap',
  restarting = false,
  rematchInfo = null,
  isReadOnly = false,
  crateClaimedReward = null,
  onOpenCrate,
  onCinematicComplete,
  summary,
  myPlayerId,
  onPlayAgain,
  onPlaySameMode,
  onBackToLobby,
}) => {
  const reduceMotion = useReducedMotion()
  const [stage, setStage] = useState<CeremonyStage>(() => (reduceMotion ? 'card' : 'intro'))
  const [replayNonce, setReplayNonce] = useState(0)
  const [focusedRoundIndex, setFocusedRoundIndex] = useState<number | null>(null)
  const [showAllLeaderboard, setShowAllLeaderboard] = useState(false)
  const [showAllRounds, setShowAllRounds] = useState(false)
  const cinematicCompleteFiredRef = useRef(false)

  useEffect(() => {
    cinematicCompleteFiredRef.current = false
    setShowAllLeaderboard(false)
    setShowAllRounds(false)
  }, [roomId])

  useEffect(() => {
    if (stage === 'card' && !cinematicCompleteFiredRef.current) {
      cinematicCompleteFiredRef.current = true
      onCinematicComplete?.()
    }
  }, [stage, onCinematicComplete])

  const mapSectionRef = useRef<HTMLDivElement | null>(null)
  const audioPlayedForNonceRef = useRef<number>(-1)

  const podiumList = Array.isArray(summary.podium) ? summary.podium : []
  const momentsList = Array.isArray(summary.moments) ? summary.moments : []
  const newContinentsList = Array.isArray(summary.newContinentsCompleted) ? summary.newContinentsCompleted : []
  const totalScore = Number(summary.totalScore || 0)
  const xpAwarded = Number(summary.xpAwarded || 0)
  const coinsAwarded = Number(summary.coinsAwarded || 0)
  const geoXpAwarded = Number(summary.geoXpAwarded || 0)
  const countriesHit = Number(summary.countriesHit || 0)
  const avgErrorKm = Number(summary.avgErrorKm || 0)
  const bestErrorKm = Number(summary.bestErrorKm || 0)
  const newlyDiscoveredCountries = Number(summary.newlyDiscoveredCountries || 0)

  const isSolo = Boolean(summary.isSolo || podiumList.length <= 1)
  const isGlobalRace = summary.modeId === 'corrida_global'
  const isSurvival = summary.modeId === 'sobrevivencia'
  const effectiveWinner = Boolean(summary.isWinner) && totalScore > 0
  const anyPodiumScore = podiumList.some(p => p.totalScore > 0)
  const rounds = Array.isArray(summary.roundSummaries) ? summary.roundSummaries : []
  const survivalTimeline = Array.isArray(summary.survivalArenaTimeline)
    ? summary.survivalArenaTimeline
    : []
  const displayRoundsCount = rounds.length || Number(summary.roundsCompleted || 0)
  const totalArenaRounds = isSurvival
    ? Math.max(
        displayRoundsCount,
        Number(summary.totalMatchRounds || 0),
        survivalTimeline.length
      )
    : displayRoundsCount
  const survivalChampion = isSurvival && podiumList.length > 0 && podiumList[0].totalScore > 0
    ? podiumList[0]
    : null
  const maxScore = Number(summary.maxPossibleScore || 0) || Math.max(5000, displayRoundsCount * 5000 || 25000)
  const pct = computeSoloMedalPct(totalScore, maxScore)
  const exactPct = (Math.max(0, totalScore) / Math.max(1, maxScore)) * 100

  const archetype = useMemo(
    () => computeExplorerArchetype(summary, pct, displayRoundsCount),
    [summary, pct, displayRoundsCount]
  )

  const theme = useMemo(() => {
    const base = resolveCeremonyTheme({
      isSolo,
      isWinner: effectiveWinner,
      rank: Number(summary.rank || 1),
      pct,
      totalScore,
      maxScore,
      soloMedal: summary.soloMedal,
      roundsCount: displayRoundsCount,
    })
    if (isSurvival && !isSolo && totalScore > 0) {
      if (effectiveWinner) {
        return {
          ...base,
          badgeLabel: '👑 Último Sobrevivente',
          headline: 'ÚLTIMO SOBREVIVENTE!',
          funSubline: `Você superou todos os ${Math.max(1, podiumList.length - 1)} adversários até o fim da arena!`,
          nextGoalText: `🏆 Campeão absoluto de ${podiumList.length} participantes · ${totalArenaRounds} rodadas`,
        }
      }
      return {
        ...base,
        nextGoalText: `Você ficou em ${summary.rank}º de ${podiumList.length} · Sobreviveu ${displayRoundsCount} de ${Math.max(displayRoundsCount, totalArenaRounds)} rodadas`,
      }
    }
    return base
  }, [
    isSolo,
    isSurvival,
    effectiveWinner,
    summary.rank,
    pct,
    totalScore,
    maxScore,
    summary.soloMedal,
    displayRoundsCount,
    podiumList.length,
    totalArenaRounds,
  ])

  const bestRound = useMemo(() => {
    if (rounds.length === 0) return null
    let best: GeoMatchRoundSummary | null = null
    for (const r of rounds) {
      if (r.roundScore <= 0) continue
      if (!best || r.roundScore > best.roundScore) best = r
    }
    return best
  }, [rounds])

  const avgSecondsPerRound = useMemo(() => {
    const count = Math.max(1, displayRoundsCount || 1)
    return Math.round((summary.durationSeconds || 0) / count)
  }, [summary.durationSeconds, displayRoundsCount])

  // If reduced motion turns on, settle straight into final card state
  useEffect(() => {
    if (reduceMotion && stage !== 'card') {
      setStage('card')
    }
  }, [reduceMotion, stage])

  // 3-Act Choreographed Cinematic Timeline: intro (1300ms) -> reveal (waits for user click) -> highlights (waits for user click)
  useEffect(() => {
    if (reduceMotion) return
    if (stage === 'intro') {
      const toReveal = setTimeout(() => setStage('reveal'), 1300)
      return () => clearTimeout(toReveal)
    }
  }, [stage, replayNonce, reduceMotion])

  // Synced fanfare audio across acts (guarded against StrictMode double-play)
  useEffect(() => {
    if (reduceMotion) return
    if (stage === 'intro') {
      geoSfx.finaleIntro()
      return
    }
    if (stage !== 'reveal') return
    if (audioPlayedForNonceRef.current === replayNonce) return
    audioPlayedForNonceRef.current = replayNonce
    if (!isSolo && podiumList.length >= 2) {
      const t3 = setTimeout(() => geoSfx.podiumStep(3), 120)
      const t2 = setTimeout(() => geoSfx.podiumStep(2), 420)
      const t1 = setTimeout(() => geoSfx.finaleVictoryFanfare(effectiveWinner), 760)
      return () => {
        clearTimeout(t3)
        clearTimeout(t2)
        clearTimeout(t1)
      }
    }
    if (
      isSolo &&
      (theme.tierId === 'bronze' ||
        theme.tierId === 'silver' ||
        theme.tierId === 'gold' ||
        theme.tierId === 'platinum')
    ) {
      geoSfx.medalUnlock(theme.tierId)
    } else {
      geoSfx.finaleVictoryFanfare(effectiveWinner)
    }
  }, [stage, replayNonce, isSolo, podiumList.length, effectiveWinner, theme.tierId, reduceMotion])

  const skipCinematic = useCallback(() => {
    setStage('card')
  }, [])

  const advanceStage = useCallback(() => {
    setStage(prev => {
      if (prev === 'intro') return 'reveal'
      if (prev === 'reveal') return 'highlights'
      return 'card'
    })
  }, [])

  const replayCinematic = useCallback(() => {
    setFocusedRoundIndex(null)
    setShowAllLeaderboard(false)
    setShowAllRounds(false)
    setStage('intro')
    setReplayNonce(n => n + 1)
  }, [])

  // Keyboard navigation (Escape skips all; Space/Enter advances act-by-act when no interactive control is focused)
  useEffect(() => {
    if (stage === 'card') return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault()
        skipCinematic()
        return
      }
      if (e.code === 'Space' || e.code === 'Enter') {
        const target = e.target as HTMLElement | null
        const active = document.activeElement as HTMLElement | null
        const isInteractive = (el: HTMLElement | null) =>
          Boolean(el && el.closest('button, a, input, select, textarea, [role="button"]'))
        if (isInteractive(target) || isInteractive(active)) return
        e.preventDefault()
        advanceStage()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [stage, skipCinematic, advanceStage])

  const animatedOdometer = useCountUp(totalScore, stage === 'intro' || stage === 'reveal' || stage === 'highlights', 1200)
  const animatedCardScore = useCountUp(totalScore, stage === 'card', 950)
  const animatedXp = useCountUp(xpAwarded, stage === 'card', 750)
  const animatedCoins = useCountUp(coinsAwarded, stage === 'card', 820)
  const animatedGeoXp = useCountUp(geoXpAwarded, stage === 'card', 900)

  const handleToggleRoundFocus = (roundIndex: number) => {
    setFocusedRoundIndex(prev => {
      const next = prev === roundIndex ? null : roundIndex
      if (next !== null && mapSectionRef.current) {
        const rect = mapSectionRef.current.getBoundingClientRect()
        if (rect.top < 0 || rect.bottom < 160) {
          mapSectionRef.current.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
        }
      }
      return next
    })
  }

  // Circular SVG accuracy gauge math
  const gaugeRadius = 38
  const gaugeCircumference = 2 * Math.PI * gaugeRadius
  const gaugeOffset = gaugeCircumference * (1 - pct / 100)

  const top3 = podiumList.slice(0, 3)
  const orderedVisual = [top3[1], top3[0], top3[2]].filter(Boolean)
  const canCollapseLeaderboard = podiumList.length > 4
  const displayedStandings = useMemo(() => {
    if (!canCollapseLeaderboard || showAllLeaderboard) return podiumList
    const topSlice = podiumList.slice(0, 3)
    const myRow = podiumList.find(p => p.playerId === myPlayerId)
    if (myRow && myRow.rank > 3 && !topSlice.some(p => p.playerId === myRow.playerId)) {
      return [...topSlice, myRow]
    }
    return topSlice
  }, [canCollapseLeaderboard, showAllLeaderboard, podiumList, myPlayerId])
  const canCollapseRounds = rounds.length > 5
  const displayedRounds = canCollapseRounds && !showAllRounds ? rounds.slice(0, 4) : rounds
  const showOverlay = stage !== 'card' && !reduceMotion

  const focusedRoundObj =
    focusedRoundIndex !== null ? rounds.find(r => r.roundIndex === focusedRoundIndex) || null : null

  return (
    <div className="min-h-[100dvh] bg-slate-950 flex flex-col overflow-x-clip">
      {/* ================================================================= */}
      {/* FULL-SCREEN CINEMATIC REVEAL OVERLAY (Skippable via Esc / Click)  */}
      {/* ================================================================= */}
      <AnimatePresence>
        {showOverlay && (
          <motion.div
            key={`cinematic-${replayNonce}`}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.06 }}
            transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
            className={`fixed inset-0 z-[95] flex items-center justify-center overflow-hidden bg-[#020617] ${theme.backdropRadial}`}
          >
            {/* Ambient Perspective Coordinate Grid */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.14]"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(34,211,238,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.4) 1px, transparent 1px)',
                backgroundSize: '56px 56px',
                maskImage: 'radial-gradient(circle at 50% 48%, black 18%, transparent 76%)',
                WebkitMaskImage: 'radial-gradient(circle at 50% 48%, black 18%, transparent 76%)',
              }}
            />

            {/* Aurora Orbs */}
            <div
              aria-hidden="true"
              className={`geo-aura-breathe pointer-events-none absolute -top-12 left-1/4 w-80 h-80 rounded-full blur-3xl ${theme.auroraPrimary}`}
            />
            <div
              aria-hidden="true"
              className={`geo-aura-breathe pointer-events-none absolute -bottom-12 right-1/4 w-80 h-80 rounded-full blur-3xl ${theme.auroraSecondary}`}
            />

            {/* Top Cinema Letterbox HUD */}
            <div className="absolute top-0 inset-x-0 z-20 h-11 bg-slate-950/85 border-b border-white/10 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)] shrink-0" />
                <span className="font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-[0.2em] text-slate-200 truncate">
                  SAT-LINK // CERIMÔNIA FINAL
                </span>
              </div>
              <span className="font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-[0.18em] text-cyan-200 truncate shrink-0">
                {summary.modeName || (isSolo ? 'Expedição Solo' : 'Multiplayer')}
              </span>
            </div>

            {/* Bottom Cinema Letterbox HUD */}
            <div className="absolute bottom-0 inset-x-0 z-20 h-11 bg-slate-950/85 border-t border-white/10 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3">
              <span className="font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-[0.18em] text-slate-400 truncate">
                {stage === 'intro'
                  ? 'ATO I · DECODIFICANDO TELEMETRIA...'
                  : stage === 'reveal'
                    ? 'ATO II · CLASSIFICAÇÃO CONFIRMADA'
                    : 'ATO III · DESTAQUES DA JORNADA'}
              </span>
              <button
                type="button"
                onClick={skipCinematic}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 font-mono text-[10px] font-black uppercase tracking-wider text-slate-200 hover:text-white transition cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-200 focus-visible:outline-offset-2"
              >
                Pular (Esc)
              </button>
            </div>

            {/* Soft Spotlight Beam */}
            <div
              aria-hidden="true"
              className="geo-spotlight-sweep pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[420px] h-[70vh] bg-gradient-to-b from-amber-200/18 via-cyan-300/8 to-transparent blur-2xl"
            />

            {/* 36-Particle Radial Confetti & Starlight Explosion (outside scroll container) */}
            {stage === 'reveal' && theme.celebrate && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden"
              >
                {CONFETTI_PARTICLES.map(p => (
                  <span
                    key={p.id}
                    className={`geo-confetti-burst absolute ${p.shape} ${p.color} shadow-sm`}
                    style={
                      {
                        '--cx': p.cx,
                        '--cy': p.cy,
                        '--rot': p.rot,
                        animationDelay: p.delay,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </div>
            )}

            {/* Center Stage */}
            <AnimatePresence mode="wait">
              {stage === 'intro' ? (
                <motion.div
                  key="stage-intro"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.12 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="relative z-10 flex flex-col items-center text-center gap-5 px-6 max-w-lg w-full"
                >
                  {/* Checkered or Sparkle Eyebrow */}
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-950/80 border border-white/20 shadow-xl text-[11px] font-black uppercase tracking-[0.24em] text-amber-200">
                    {isGlobalRace ? '🏁 BANDEIRA QUADRICULADA!' : '✨ EXPEDIÇÃO CONCLUÍDA!'}
                  </div>

                  {/* Dual-Gyroscope Holographic Wireframe Globe */}
                  <div className="relative w-44 h-44 sm:w-48 sm:h-48 flex items-center justify-center" style={{ perspective: '800px' }}>
                    <div
                      aria-hidden="true"
                      className="geo-pulse-ring absolute inset-2 rounded-full border-2 border-cyan-400/55"
                    />
                    <div
                      aria-hidden="true"
                      className="geo-gyro-ring-a absolute inset-0 rounded-full border-2 border-cyan-300/65"
                    />
                    <div
                      aria-hidden="true"
                      className="geo-gyro-ring-b absolute inset-4 rounded-full border-2 border-dashed border-emerald-300/65"
                    />
                    <svg aria-hidden="true" viewBox="0 0 120 120" className="w-28 h-28 drop-shadow-[0_0_24px_rgba(34,211,238,0.45)]">
                      <circle cx="60" cy="60" r="46" fill="rgba(14,165,233,0.14)" stroke="rgba(103,232,249,0.7)" strokeWidth="1.5" />
                      <ellipse cx="60" cy="60" rx="46" ry="14" fill="none" stroke="rgba(103,232,249,0.55)" strokeWidth="1" />
                      <ellipse cx="60" cy="40" rx="40" ry="8" fill="none" stroke="rgba(52,211,153,0.45)" strokeWidth="0.9" />
                      <ellipse cx="60" cy="80" rx="40" ry="8" fill="none" stroke="rgba(52,211,153,0.45)" strokeWidth="0.9" />
                      <g className="geo-globe-drift">
                        <ellipse cx="60" cy="60" rx="16" ry="46" fill="none" stroke="rgba(250,204,21,0.55)" strokeWidth="1" />
                        <ellipse cx="60" cy="60" rx="32" ry="46" fill="none" stroke="rgba(34,211,238,0.5)" strokeWidth="0.9" />
                      </g>
                    </svg>
                    {/* Simultaneous SVG Accuracy Ring */}
                    <svg className="absolute inset-4 -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
                      <circle cx="60" cy="60" r="54" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3.5" />
                      <motion.circle
                        cx="60"
                        cy="60"
                        r="54"
                        fill="none"
                        stroke={theme.ringColor}
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeDasharray={2 * Math.PI * 54}
                        initial={{ strokeDashoffset: 2 * Math.PI * 54 }}
                        animate={{ strokeDashoffset: 2 * Math.PI * 54 * (1 - pct / 100) }}
                        transition={{ duration: 1.15, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </svg>
                    <div className="absolute z-10 w-14 h-14 rounded-full bg-slate-950/88 border border-white/25 flex items-center justify-center shadow-[0_0_32px_rgba(250,204,21,0.45)]">
                      <Trophy size={26} className="text-amber-300" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {isGlobalRace && (
                      <div className="text-xs font-black uppercase tracking-[0.2em] text-sky-300 tabular-nums">
                        {displayRoundsCount} {displayRoundsCount === 1 ? 'destino conquistado' : 'destinos conquistados'}
                      </div>
                    )}
                    <div className="text-5xl sm:text-6xl font-black play-display tabular-nums text-white tracking-tight">
                      {animatedOdometer.toLocaleString('pt-BR')}
                      <span className="text-lg font-bold text-slate-400 ml-2">pts</span>
                    </div>
                  </div>

                  <div className="relative w-full max-w-xs h-2.5 rounded-full bg-slate-900/90 border border-cyan-400/35 overflow-hidden">
                    <div className="h-full w-full bg-gradient-to-r from-cyan-500/40 via-emerald-400/70 to-amber-400/40" />
                    <div
                      aria-hidden="true"
                      className="geo-beam-sweep absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/85 to-transparent"
                    />
                  </div>
                </motion.div>
              ) : stage === 'reveal' ? (
                <motion.div
                  key="stage-reveal"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.08 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="relative z-10 flex flex-col items-center text-center gap-4 px-5 max-w-2xl w-full max-h-[calc(100dvh-5.5rem)] overflow-y-auto py-4 sm:py-6"
                >
                  {!isSolo && top3.length >= 2 ? (
                    <>
                      {/* Dramatic Animated 3-Step Multiplayer Podium Reveal */}
                      <div className="space-y-1.5 geo-title-pop">
                        <div className={`inline-flex items-center gap-1.5 px-4 py-1 rounded-full border text-[11px] font-black uppercase tracking-[0.2em] ${theme.badgeClass}`}>
                          {summary.isSpectatorSummary
                            ? '👀 RESUMO DA PARTIDA (ESPECTADOR)'
                            : !anyPodiumScore
                              ? '🧭 PARTIDA ENCERRADA'
                              : summary.teamStandings && summary.teamStandings.length >= 2 && summary.winningTeam === null
                                ? '🤝 EMPATE ENTRE EQUIPES!'
                                : summary.teamStandings && summary.winningTeam && summary.isWinner
                                  ? `🏆 VITÓRIA DA ${summary.winningTeam.toUpperCase()}!`
                                  : effectiveWinner
                                    ? `🏆 VOCÊ É O CAMPEÃO! #1 DE ${podiumList.length}`
                                    : totalScore > 0 && summary.rank <= 3
                                      ? `${summary.rank === 2 ? '🥈' : '🥉'} PÓDIO GARANTIDO! #${summary.rank} DE ${podiumList.length}`
                                      : `🚀 #${summary.rank} DE ${podiumList.length} EXPLORADORES`}
                        </div>
                        <h2
                          className={`text-3xl sm:text-5xl font-black play-display tracking-tight bg-gradient-to-r ${theme.scoreGradient} bg-clip-text text-transparent`}
                        >
                          {summary.isSpectatorSummary
                            ? 'RESULTADO FINAL'
                            : !anyPodiumScore
                              ? 'SEM PONTUAÇÃO'
                              : summary.teamStandings && summary.teamStandings.length >= 2 && summary.winningTeam === null
                                ? 'EMPATE ÉPICO!'
                                : summary.teamStandings && summary.winningTeam
                                  ? summary.isWinner
                                    ? 'EQUIPE CAMPEÃ!'
                                    : 'FIM DA BATALHA!'
                                  : effectiveWinner
                                    ? 'CAMPANHA LENDÁRIA!'
                                    : isGlobalRace
                                      ? 'FIM DA CORRIDA!'
                                      : theme.headline}
                        </h2>
                      </div>

                      <div className="relative flex items-end justify-center gap-3 sm:gap-5 w-full max-w-lg pt-3">
                        {/* Golden Spotlight behind #1 */}
                        {anyPodiumScore && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-44 h-64 bg-gradient-to-t from-amber-400/20 via-yellow-300/12 to-transparent blur-2xl rounded-full"
                          />
                        )}
                        {orderedVisual.map(entry => {
                          const isFirst = entry.rank === 1
                          const showCrown = isFirst && entry.totalScore > 0
                          const riseDelay = entry.rank === 3 ? '0.08s' : entry.rank === 2 ? '0.38s' : '0.72s'
                          const colCls = isFirst
                            ? 'h-36 sm:h-44 bg-gradient-to-t from-amber-600/45 via-amber-400/25 to-yellow-200/25 border-amber-300/75 shadow-[0_0_40px_rgba(250,204,21,0.3)]'
                            : entry.rank === 2
                              ? 'h-28 sm:h-32 bg-gradient-to-t from-slate-500/40 to-slate-200/25 border-slate-300/60'
                              : 'h-22 sm:h-26 bg-gradient-to-t from-orange-800/45 to-amber-500/25 border-orange-400/60'
                          return (
                            <div
                              key={entry.playerId}
                              className="geo-podium-rise flex flex-col items-center gap-2 flex-1 max-w-[155px] relative z-10"
                              style={{ animationDelay: riseDelay }}
                            >
                              {showCrown && (
                                <span className="geo-crown-float text-3xl leading-none drop-shadow-[0_4px_12px_rgba(250,204,21,0.85)]">
                                  👑
                                </span>
                              )}
                              <AvatarComposer
                                avatarUrl={entry.avatarUrl || '/play/avatars/default-impacto.png'}
                                size={isFirst ? 'lg' : 'md'}
                                isFloating={showCrown}
                              />
                              <div className="text-xs sm:text-sm font-black text-white truncate max-w-full">
                                {entry.isBot ? '🤖 ' : ''}
                                {entry.playerName.split(' ')[0]}
                                {entry.playerId === myPlayerId ? ' (Você)' : ''}
                              </div>
                              <div className={`w-full rounded-t-2xl border-t-2 border-x-2 flex flex-col items-center justify-center p-2 ${colCls}`}>
                                <div className="text-2xl sm:text-3xl">
                                  {!anyPodiumScore ? '—' : isFirst ? '🥇' : entry.rank === 2 ? '🥈' : '🥉'}
                                </div>
                                <div className="text-xs sm:text-sm font-black text-white tabular-nums">
                                  {entry.totalScore.toLocaleString('pt-BR')}
                                </div>
                                {typeof entry.roundsCompleted === 'number' && (
                                  <div className="text-[9.5px] sm:text-[10px] font-bold text-slate-200/80 tabular-nums mt-0.5">
                                    {entry.roundsCompleted} {entry.roundsCompleted === 1 ? 'rodada' : 'rodadas'}
                                  </div>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>

                      {/* Archetype Pill */}
                      <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-950/85 border border-cyan-400/45 text-xs font-black text-cyan-100 shadow-xl">
                        <span>{archetype.emoji}</span>
                        <span>Seu Título: {archetype.title}</span>
                      </div>
                    </>
                  ) : (
                    <>
                      {/* Solo Holographic Medallion Slam + Staggered 5 Stars */}
                      <div className="relative flex items-center justify-center w-36 h-36 sm:w-44 sm:h-44">
                        <div
                          aria-hidden="true"
                          className="geo-shockwave absolute inset-0 rounded-full border-2"
                          style={{ borderColor: theme.ringColor }}
                        />
                        <div
                          aria-hidden="true"
                          className="geo-shockwave absolute inset-0 rounded-full border"
                          style={{ borderColor: '#ffffff', animationDelay: '0.16s' }}
                        />
                        <div
                          className={`geo-medal-slam relative z-10 w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-gradient-to-br ${theme.medallionBg} border-2 border-white/50 flex items-center justify-center backdrop-blur-xl`}
                          style={{ boxShadow: `0 0 60px ${theme.glowColor}, inset 0 0 24px rgba(255,255,255,0.22)` }}
                        >
                          <span className="text-6xl sm:text-7xl leading-none select-none drop-shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
                            {theme.emoji}
                          </span>
                        </div>
                      </div>

                      {/* Staggered 5-Star Pop-in */}
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 4, 5].map(idx => {
                          const filled = idx <= theme.stars
                          return (
                            <span
                              key={idx}
                              className="geo-star-pop inline-flex"
                              style={{ animationDelay: `${0.18 + idx * 0.08}s` }}
                            >
                              <Star
                                size={22}
                                className={
                                  filled
                                    ? 'text-amber-300 fill-amber-300 drop-shadow-[0_0_10px_rgba(252,211,77,0.85)]'
                                    : 'text-slate-700 fill-slate-800'
                                }
                              />
                            </span>
                          )
                        })}
                      </div>

                      {(summary.isNewRecord || summary.medalUpgraded) && (
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          {summary.isNewRecord && (
                            <span className="geo-stamp-slam px-3.5 py-1 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 text-xs font-black uppercase tracking-wider shadow-xl">
                              🔥 Novo Recorde!
                            </span>
                          )}
                          {summary.medalUpgraded && (
                            <span className="geo-stamp-slam px-3.5 py-1 rounded-full bg-gradient-to-r from-fuchsia-400 to-cyan-300 text-slate-950 text-xs font-black uppercase tracking-wider shadow-xl">
                              ⬆️ Medalha Promovida!
                            </span>
                          )}
                        </div>
                      )}

                      <div className="space-y-1.5 geo-title-pop">
                        <div className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border text-[11px] font-black uppercase tracking-[0.2em] ${theme.badgeClass}`}>
                          <span>{theme.badgeLabel}</span>
                        </div>
                        <h2
                          className={`text-4xl sm:text-6xl font-black play-display tracking-tight bg-gradient-to-r ${theme.scoreGradient} bg-clip-text text-transparent`}
                        >
                          {theme.headline}
                        </h2>
                        <p className="text-sm sm:text-base font-medium text-slate-200 max-w-md mx-auto">
                          {archetype.emoji} <strong>{archetype.title}</strong> — {archetype.subtitle}
                        </p>
                      </div>

                      <div className="inline-flex items-baseline gap-2 px-6 py-2.5 rounded-2xl bg-slate-950/80 border border-white/15 backdrop-blur-md shadow-2xl">
                        <span className="text-3xl sm:text-4xl font-black text-white tabular-nums play-display">
                          {totalScore.toLocaleString('pt-BR')}
                        </span>
                        <span className="text-sm font-bold text-slate-400 tabular-nums">
                          / {maxScore.toLocaleString('pt-BR')} pts · {pct}%
                        </span>
                      </div>
                    </>
                  )}

                  <motion.button
                    type="button"
                    onClick={() => setStage('highlights')}
                    initial={{ opacity: 0, y: 12, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ delay: 0.78, duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                    className="group play-power-sheen relative mt-1 w-full max-w-[260px] sm:w-auto sm:min-w-[220px] min-h-[50px] px-7 py-3 rounded-2xl bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 border border-white/35 text-slate-950 font-black text-sm sm:text-base tracking-wide inline-flex items-center justify-center gap-2.5 cursor-pointer shadow-[0_14px_36px_-10px_rgba(34,211,238,0.72),inset_0_1px_0_rgba(255,255,255,0.65)] transition-[transform,filter,box-shadow] duration-150 ease-out hover:brightness-110 hover:-translate-y-0.5 hover:shadow-[0_18px_42px_-8px_rgba(34,211,238,0.85),inset_0_1px_0_rgba(255,255,255,0.75)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-cyan-200 focus-visible:outline-offset-3 shrink-0"
                  >
                    <span>Continuar</span>
                    <span
                      aria-hidden="true"
                      className="w-7 h-7 rounded-full bg-slate-950/15 flex items-center justify-center transition-transform duration-200 group-hover:translate-x-0.5"
                    >
                      <ArrowRight size={16} strokeWidth={2.75} />
                    </span>
                  </motion.button>
                </motion.div>
              ) : (
                <motion.div
                  key="stage-highlights"
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 1.05 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="relative z-10 flex flex-col items-center text-center gap-5 px-5 max-w-2xl w-full max-h-[calc(100dvh-5.5rem)] overflow-y-auto py-4 sm:py-6"
                >
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-black uppercase tracking-[0.2em] text-cyan-200">
                      {archetype.emoji} {archetype.title}
                    </span>
                    <h2 className="text-3xl sm:text-4xl font-black text-white play-display">
                      Destaques da Sua Expedição
                    </h2>
                  </div>

                  <div className="geo-stagger-list grid grid-cols-1 sm:grid-cols-3 gap-3 w-full">
                    <div
                      className="geo-stagger-item rounded-2xl bg-slate-950/85 border border-emerald-400/40 p-4 space-y-1 shadow-xl"
                      style={{ '--sibling-index': 1 } as React.CSSProperties}
                    >
                      <div className="text-2xl">🎯</div>
                      <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">Melhor Palpite</div>
                      <div className="text-xl font-black text-white tabular-nums">
                        {bestRound ? formatDistanceKm(bestRound.distanceKm) : bestErrorKm > 0 ? formatDistanceKm(bestErrorKm) : '—'}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {bestRound ? bestRound.destinationName : 'Precisão registrada'}
                      </div>
                    </div>

                    <div
                      className="geo-stagger-item rounded-2xl bg-slate-950/85 border border-cyan-400/40 p-4 space-y-1 shadow-xl"
                      style={{ '--sibling-index': 2 } as React.CSSProperties}
                    >
                      <div className="text-2xl">🌍</div>
                      <div className="text-[10px] font-black uppercase tracking-wider text-cyan-300">Jornada & Países</div>
                      <div className="text-xl font-black text-white tabular-nums">
                        {displayRoundsCount} {displayRoundsCount === 1 ? 'destino' : 'destinos'}
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {countriesHit} {countriesHit === 1 ? 'país acertado' : 'países acertados'}
                      </div>
                    </div>

                    <div
                      className="geo-stagger-item rounded-2xl bg-slate-950/85 border border-amber-400/40 p-4 space-y-1 shadow-xl"
                      style={{ '--sibling-index': 3 } as React.CSSProperties}
                    >
                      <div className="text-2xl">🎁</div>
                      <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                        {summary.isStaffNoXp ? 'Modo Colaborador' : 'Recompensas'}
                      </div>
                      <div className="text-xl font-black text-amber-200 tabular-nums">
                        {summary.isStaffNoXp ? `+${coinsAwarded} moedas` : `+${xpAwarded} XP`}
                      </div>
                      <div className="text-[11px] text-slate-300 tabular-nums">
                        {summary.isStaffNoXp
                          ? 'Sem XP • Fora do Ranking'
                          : `+${coinsAwarded} moedas • +${geoXpAwarded} Geo XP`}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={skipCinematic}
                    className="group play-power-sheen relative w-full max-w-[300px] sm:w-auto sm:min-w-[260px] min-h-[50px] px-7 py-3 rounded-2xl bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 border border-white/35 text-slate-950 font-black text-sm sm:text-base tracking-wide inline-flex items-center justify-center gap-2.5 cursor-pointer shadow-[0_14px_36px_-10px_rgba(34,211,238,0.72),inset_0_1px_0_rgba(255,255,255,0.65)] transition-[transform,filter,box-shadow] duration-150 ease-out hover:brightness-110 hover:-translate-y-0.5 hover:shadow-[0_18px_42px_-8px_rgba(34,211,238,0.85),inset_0_1px_0_rgba(255,255,255,0.75)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-cyan-200 focus-visible:outline-offset-3 shrink-0"
                  >
                    <span>Ver Relatório Completo</span>
                    <span
                      aria-hidden="true"
                      className="w-7 h-7 rounded-full bg-slate-950/15 flex items-center justify-center transition-transform duration-200 group-hover:translate-x-0.5"
                    >
                      <ArrowRight size={16} strokeWidth={2.75} />
                    </span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================= */}
      {/* 1. SEAMLESS TOP SUMMARY MAP HERO                                  */}
      {/* ================================================================= */}
      <div
        ref={mapSectionRef}
        className="relative w-full h-[24dvh] sm:h-[38dvh] min-h-[176px] sm:min-h-[250px] max-h-[230px] sm:max-h-[400px] shrink-0"
      >
        {rounds.length > 0 ? (
          <GeoInteractiveMap
            key={`summary-map-${roomId}`}
            mapScope={summary.mapScope || 'world'}
            provider={mapProvider}
            selectedPin={null}
            onSelectPin={() => {}}
            disabled
            summaryRounds={rounds}
            focusedRoundIndex={focusedRoundIndex}
            className="w-full h-full rounded-none border-x-0 border-t-0 border-b-0"
          />
        ) : (
          <div className={`w-full h-full ${theme.backdropRadial} relative overflow-hidden`}>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.14]"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(34,211,238,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.4) 1px, transparent 1px)',
                backgroundSize: '48px 48px',
              }}
            />
          </div>
        )}

        {/* Smooth gradient dissolve into the bento card */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20 sm:h-28 bg-gradient-to-b from-transparent via-slate-950/55 to-slate-950 z-10"
        />

        {/* Floating Top-Left Back Button */}
        <button
          type="button"
          onClick={onBackToLobby}
          aria-label="Voltar ao lobby"
          style={{ top: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}
          className="absolute left-3 z-20 min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-2xl bg-slate-950/82 hover:bg-slate-900 border border-white/15 text-xs font-black text-white shadow-xl backdrop-blur-md cursor-pointer transition hover:-translate-y-0.5"
        >
          <ArrowLeft size={14} aria-hidden="true" /> <span className="hidden sm:inline">Voltar ao Lobby</span>
        </button>

        {/* Floating Top-Right Replay Cinematic Button */}
        {!reduceMotion && (
          <button
            type="button"
            onClick={replayCinematic}
            style={{ top: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}
            className="absolute right-3 z-20 min-h-[44px] sm:min-h-[40px] inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-2xl bg-slate-950/82 hover:bg-slate-900 border border-cyan-400/40 text-xs font-black text-cyan-200 shadow-xl backdrop-blur-md cursor-pointer transition hover:-translate-y-0.5"
          >
            <Sparkles size={14} aria-hidden="true" /> <span className="sm:hidden">Replay</span><span className="hidden sm:inline">Rever Animação</span>
          </button>
        )}

        {/* Floating Bottom-Center Legend & Focused Round Reset Pill */}
        <div className="absolute bottom-7 sm:bottom-10 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 max-w-[92vw]">
          <div className="flex items-center gap-2.5 sm:gap-3 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-slate-950/88 border border-white/15 text-[9.5px] sm:text-[10px] font-black text-slate-200 backdrop-blur-md shadow-xl">
            <span className="inline-flex items-center gap-1 sm:gap-1.5">
              <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" /> Local Real
            </span>
            <span className="inline-flex items-center gap-1 sm:gap-1.5">
              <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]" /> Seu Palpite
            </span>
          </div>

          {focusedRoundObj && (
            <button
              type="button"
              onClick={() => setFocusedRoundIndex(null)}
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-[9.5px] sm:text-[10px] font-black shadow-xl cursor-pointer transition"
            >
              <MapPin size={11} aria-hidden="true" /> Rodada {focusedRoundObj.roundIndex + 1} focada • Ver todas
            </button>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 2. ULTRA-MODERN GLASSMORPHIC BENTO RESULT CARD                    */}
      {/* ================================================================= */}
      <div
        style={{ paddingBottom: 'max(1.5rem, calc(env(safe-area-inset-bottom, 0px) + 0.75rem))' }}
        className="relative z-20 -mt-6 sm:-mt-8 max-w-4xl w-full mx-auto px-2.5 sm:px-6"
      >
        <motion.div
          key={`result-card-${replayNonce}`}
          initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 22, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: reduceMotion ? 0.12 : 0.48, ease: [0.22, 1, 0.36, 1] }}
          className={`relative rounded-[1.6rem] sm:rounded-[2.25rem] bg-gradient-to-b from-slate-900/95 via-slate-950/96 to-slate-950 border ${theme.borderClass} p-3.5 sm:p-7 shadow-2xl overflow-hidden backdrop-blur-2xl space-y-3.5 sm:space-y-5`}
          style={{
            boxShadow: `0 28px 70px -18px rgba(0,0,0,0.9), 0 0 56px -22px ${theme.glowColor}`,
          }}
        >
          {/* Top specular hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent"
          />

          {/* Subtle dot-grid texture */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage: 'radial-gradient(rgba(255,255,255,0.65) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          />

          {/* Dual Ambient Aurora Blobs */}
          <div
            aria-hidden="true"
            className={`geo-aura-breathe pointer-events-none absolute -top-24 left-1/4 w-96 h-56 rounded-full blur-3xl ${theme.auroraPrimary}`}
          />
          <div
            aria-hidden="true"
            className={`geo-aura-breathe pointer-events-none absolute -bottom-24 right-1/4 w-80 h-56 rounded-full blur-3xl ${theme.auroraSecondary}`}
          />

          {/* Top Badges Strip */}
          <div className="relative z-10 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span
              className={`inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-full border text-[10px] sm:text-[11px] font-black uppercase tracking-[0.12em] sm:tracking-[0.18em] shadow-lg ${theme.badgeClass}`}
            >
              {isSolo ? <span>{theme.emoji}</span> : <Crown size={12} aria-hidden="true" />}
              <span>{theme.badgeLabel}</span>
            </span>

            <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-cyan-100 shadow-lg">
              <span>{archetype.emoji}</span>
              <span>{archetype.title}</span>
            </span>

            {(summary.modeName || summary.scopeLabel) && (
              <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-white/[0.06] border border-white/12 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-200">
                <Compass size={11} className="text-cyan-300 shrink-0" aria-hidden="true" />
                {summary.modeName || summary.scopeLabel}
                {summary.scopeLabel && summary.modeName && summary.scopeLabel !== summary.modeName
                  ? ` • ${summary.scopeLabel}`
                  : ''}
              </span>
            )}

            {summary.isNewRecord && (
              <span className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-200 text-[10px] sm:text-[11px] font-black uppercase tracking-wider">
                🔥 Novo Recorde!
              </span>
            )}

            {summary.medalUpgraded && (
              <span className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-fuchsia-400/20 border border-fuchsia-300/60 text-fuchsia-100 text-[10px] sm:text-[11px] font-black uppercase tracking-wider">
                ⬆️ Medalha Promovida!
              </span>
            )}
            {isSurvival && typeof summary.eliminatedRound === 'number' && (
              <span className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-100 text-[10px] sm:text-[11px] font-black tracking-wide">
                💀 Eliminado na R{summary.eliminatedRound + 1} de {Math.max(summary.eliminatedRound + 1, totalArenaRounds)}
              </span>
            )}
            {summary.leftEarly && (
              <span className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-amber-500/18 border border-amber-400/45 text-amber-100 text-[10px] sm:text-[11px] font-black tracking-wide">
                {summary.leftReason === 'eliminated_left'
                  ? '🔥 Resultado consolidado após o fim da partida'
                  : '🚪 Saída antecipada • Pontuação contabilizada até sua saída'}
              </span>
            )}
          </div>

          {/* Centerpiece: Floating Medallion + Headline & Score + Circular Accuracy Gauge */}
          <div className="relative z-10 flex flex-row items-center justify-between gap-2.5 sm:gap-6 px-0.5 sm:px-3">
            {/* Left/Center: Medallion + Headline + Score */}
            <div className="flex items-center gap-2.5 sm:gap-5 text-left min-w-0 flex-1">
              <div className="relative w-12 h-12 sm:w-24 sm:h-24 shrink-0 hidden min-[360px]:flex items-center justify-center">
                <div
                  aria-hidden="true"
                  className="geo-orbit-spin absolute inset-0 rounded-full border-2 border-dashed border-white/25"
                />
                <div
                  className={`relative z-10 w-10 h-10 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br ${theme.medallionBg} border-2 border-white/45 flex items-center justify-center shadow-2xl backdrop-blur-md`}
                  style={{ boxShadow: `0 0 36px -6px ${theme.glowColor}` }}
                >
                  <span className="text-2xl sm:text-[2.6rem] leading-none select-none">{theme.emoji}</span>
                </div>
              </div>

              <div className="space-y-0.5 sm:space-y-1 min-w-0 flex-1">
                <h1 className="text-base sm:text-2xl font-black text-white play-display tracking-tight leading-tight [text-wrap:balance]">
                  {theme.headline}
                </h1>
                <p className="text-[11px] sm:text-sm text-slate-300 font-medium leading-snug line-clamp-2 sm:line-clamp-none max-w-md [text-wrap:pretty]">
                  {theme.funSubline}
                </p>
                <div className="flex flex-wrap items-baseline justify-start gap-1 sm:gap-2 pt-0.5 sm:pt-1.5">
                  <span
                    className={`text-2xl sm:text-5xl font-black play-display tabular-nums tracking-tight bg-gradient-to-r ${theme.scoreGradient} bg-clip-text text-transparent leading-none`}
                  >
                    {animatedCardScore.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-xs sm:text-lg font-bold text-slate-400 tabular-nums">
                    / {maxScore.toLocaleString('pt-BR')} pts
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Circular SVG Accuracy Gauge + 5-Star Indicator */}
            <div className="flex flex-col items-center gap-1 sm:gap-2 shrink-0">
              <div className="relative w-[70px] h-[70px] sm:w-28 sm:h-28 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
                  <circle
                    cx="48"
                    cy="48"
                    r={gaugeRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.09)"
                    strokeWidth="8"
                  />
                  <motion.circle
                    cx="48"
                    cy="48"
                    r={gaugeRadius}
                    fill="none"
                    stroke={theme.ringColor}
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={gaugeCircumference}
                    initial={{ strokeDashoffset: reduceMotion ? gaugeOffset : gaugeCircumference }}
                    animate={{ strokeDashoffset: gaugeOffset }}
                    transition={{ duration: reduceMotion ? 0.1 : 1.0, ease: [0.22, 1, 0.36, 1] }}
                    style={{ filter: `drop-shadow(0 0 10px ${theme.glowColor})` }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                  <span className="text-base sm:text-2xl font-black text-white tabular-nums">{pct}%</span>
                  <span className="text-[7px] sm:text-[8px] font-black uppercase tracking-wider text-slate-400 mt-0.5 sm:mt-1">
                    Aproveit.
                  </span>
                </div>
              </div>

              {/* 5-Star Tier Indicator */}
              <div className="flex items-center gap-0.5 sm:gap-1" aria-label={`${theme.stars} de 5 estrelas`}>
                {[1, 2, 3, 4, 5].map(idx => {
                  const filled = idx <= theme.stars
                  return (
                    <Star
                      key={idx}
                      aria-hidden="true"
                      className={cn(
                        'w-2.5 h-2.5 sm:w-3.5 sm:h-3.5',
                        filled ? 'text-amber-300 fill-amber-300 drop-shadow-[0_0_6px_rgba(252,211,77,0.75)]' : 'text-slate-700 fill-slate-800'
                      )}
                    />
                  )
                })}
              </div>
            </div>
          </div>

          {/* Liquid Neon Mastery Bar (GPU-composited scaleX) + Milestones */}
          <div className="relative z-10 max-w-2xl mx-auto space-y-1.5 sm:space-y-2.5 pt-0">
            <div className="relative h-2.5 sm:h-4 rounded-full bg-slate-950/90 border border-white/15 overflow-hidden shadow-inner">
              {MILESTONES.map(ms => (
                <span
                  key={ms.pct}
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-px bg-white/20 z-10"
                  style={{ left: `${ms.pct}%` }}
                />
              ))}

              <motion.div
                initial={{ scaleX: reduceMotion ? pct / 100 : 0 }}
                animate={{ scaleX: Math.max(0, pct / 100) }}
                transition={{ duration: reduceMotion ? 0.1 : 1.0, ease: [0.22, 1, 0.36, 1] }}
                style={{ transformOrigin: 'left', boxShadow: `0 0 22px ${theme.glowColor}` }}
                className={`relative h-full w-full rounded-full bg-gradient-to-r ${theme.barGradient} overflow-hidden`}
              >
                {!reduceMotion && (
                  <span
                    aria-hidden="true"
                    className="geo-beam-sweep absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/70 to-transparent"
                  />
                )}
              </motion.div>

              {pct > 2 && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 sm:w-3 sm:h-3 rounded-full bg-white shadow-[0_0_12px_#ffffff] z-20"
                  style={{ left: `${Math.min(99, pct)}%` }}
                />
              )}
            </div>

            <div className="relative h-3.5 sm:h-4 text-[9px] sm:text-[10px] font-bold text-slate-400">
              {MILESTONES.map(ms => {
                const reached = exactPct >= ms.pct
                return (
                  <span
                    key={ms.pct}
                    className={`absolute -translate-x-1/2 inline-flex items-center gap-0.5 whitespace-nowrap ${
                      reached ? 'text-white font-black' : 'text-slate-500'
                    }`}
                    style={{ left: `${ms.pct}%` }}
                  >
                    <span>{ms.emoji}</span>
                    <span className="hidden sm:inline">{ms.pct}%</span>
                  </span>
                )
              })}
            </div>

            <div className="flex justify-center pt-0.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-0.5 sm:py-1 rounded-full bg-white/[0.06] border border-white/12 text-[10px] sm:text-[11px] font-bold text-slate-200">
                <Sparkles size={11} className="text-amber-300 shrink-0" aria-hidden="true" />
                <span>{theme.nextGoalText}</span>
              </span>
            </div>
          </div>

          {/* Multiplayer Podium & Team Standings (Strictly Hidden in Solo) */}
          {!isSolo && orderedVisual.length > 0 && (
            <div className="relative z-10 space-y-2.5 sm:space-y-4 pt-0.5 sm:pt-2">
              {summary.alreadyCompletedDailyToday && (
                <div className="rounded-2xl px-4 py-2.5 bg-amber-500/12 border border-amber-400/35 text-center text-xs font-bold text-amber-100">
                  ℹ️ Você já garantiu as recompensas do Desafio Diário de hoje — esta tentativa conta apenas como treino!
                </div>
              )}

              {summary.teamStandings && summary.teamStandings.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {summary.teamStandings.map(ts => {
                    const isTie =
                      summary.teamStandings!.length >= 2 && summary.winningTeam === null
                    const isWinTeam = !isTie && summary.winningTeam === ts.team
                    return (
                      <div
                        key={ts.team}
                        className={`px-4 py-2 rounded-2xl border text-xs font-black flex items-center gap-2.5 ${
                          isWinTeam
                            ? 'bg-amber-400/18 border-amber-300/60 text-amber-100 shadow-lg'
                            : isTie
                              ? 'bg-cyan-500/15 border-cyan-300/50 text-cyan-100'
                              : 'bg-slate-950/70 border-white/12 text-slate-300'
                        }`}
                      >
                        {isWinTeam && <span>🏆</span>}
                        {isTie && <span>🤝</span>}
                        <span>{ts.team}</span>
                        <span className="tabular-nums text-white">{ts.totalScore.toLocaleString('pt-BR')} pts</span>
                      </div>
                    )
                  })}
                </div>
              )}

              {summary.turmaStandings && summary.turmaStandings.length > 0 && (
                <div className="rounded-2xl bg-amber-950/25 border border-amber-400/35 p-3.5 sm:p-4 space-y-2 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-amber-200 inline-flex items-center gap-1.5">
                      <Trophy size={13} className="text-amber-300" /> Classificação por Turma
                    </span>
                    <span className="text-[10px] font-black text-amber-200/80 tabular-nums">
                      {summary.turmaStandings.length} turma{summary.turmaStandings.length !== 1 ? 's' : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {summary.turmaStandings.map((tr, tIdx) => (
                      <div
                        key={tr.turma}
                        className={`rounded-xl px-3 py-2 border flex items-center justify-between gap-2 text-xs ${
                          tIdx === 0
                            ? 'bg-amber-400/15 border-amber-300/55 text-amber-50'
                            : 'bg-slate-950/60 border-white/10 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-black text-amber-300 shrink-0">
                            {tIdx === 0 ? '🥇' : tIdx === 1 ? '🥈' : tIdx === 2 ? '🥉' : `${tIdx + 1}º`}
                          </span>
                          <span className="font-black truncate">{tr.turma}</span>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            ({tr.members} jog.)
                          </span>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <div className="font-black text-white">
                            {tr.avgScore.toLocaleString('pt-BR')} <span className="text-[9px] text-slate-400">média</span>
                          </div>
                          <div className="text-[9px] text-amber-200/80">
                            {tr.totalScore.toLocaleString('pt-BR')} total
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-end justify-center gap-2 sm:gap-5 pt-1 sm:pt-2">
                {orderedVisual.map((entry, idx) => {
                  const isFirst = entry.rank === 1
                  const showCrown = isFirst && entry.totalScore > 0
                  const heightCls = isFirst
                    ? 'h-[76px] sm:h-36 bg-gradient-to-t from-amber-600/35 to-yellow-300/25 border-amber-300/65 shadow-[0_0_32px_rgba(250,204,21,0.22)]'
                    : entry.rank === 2
                      ? 'h-[62px] sm:h-28 bg-gradient-to-t from-slate-500/35 to-slate-200/22 border-slate-300/55'
                      : 'h-[52px] sm:h-24 bg-gradient-to-t from-orange-800/35 to-amber-600/22 border-orange-400/55'
                  return (
                    <motion.div
                      key={entry.playerId}
                      initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 24 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        delay: reduceMotion ? 0 : idx * 0.1,
                        duration: reduceMotion ? 0.1 : 0.5,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="flex flex-col items-center gap-1 sm:gap-2 flex-1 max-w-[120px] sm:max-w-[148px]"
                    >
                      {showCrown && <span className="text-base sm:text-xl leading-none -mb-0.5">👑</span>}
                      <AvatarComposer
                        avatarUrl={entry.avatarUrl || '/play/avatars/default-impacto.png'}
                        size={isFirst ? 'md' : 'sm'}
                        className={
                          isFirst
                            ? 'w-16 h-16 rounded-2xl border-2 border-white/25 sm:w-28 sm:h-28 sm:rounded-[1.75rem]'
                            : 'w-12 h-12 rounded-xl sm:w-20 sm:h-20 sm:rounded-3xl'
                        }
                        isFloating={showCrown}
                      />
                      <div className="text-[11px] sm:text-xs font-black text-white truncate max-w-full">
                        {entry.isBot ? '🤖 ' : ''}
                        {entry.playerName.split(' ')[0]}
                        {entry.playerId === myPlayerId ? ' (Você)' : ''}
                      </div>
                      <div className={`w-full rounded-t-xl sm:rounded-t-2xl border-t border-x flex flex-col items-center justify-center p-1.5 sm:p-2 ${heightCls}`}>
                        <div className="text-base sm:text-2xl leading-none">
                          {!anyPodiumScore ? '—' : isFirst ? '🥇' : entry.rank === 2 ? '🥈' : '🥉'}
                        </div>
                        <div className="text-[11px] sm:text-xs font-black text-white tabular-nums mt-0.5">
                          {entry.totalScore.toLocaleString('pt-BR')}
                        </div>
                        {typeof entry.roundsCompleted === 'number' && (
                          <div className="text-[9px] sm:text-[9.5px] font-bold text-slate-200/80 tabular-nums leading-tight mt-0.5">
                            {entry.roundsCompleted} {entry.roundsCompleted === 1 ? 'rodada' : 'rodadas'}
                          </div>
                        )}
                        {isSurvival && (
                          <div className="text-[8.5px] font-black mt-0.5 leading-tight">
                            {entry.survivedAll || (isFirst && entry.eliminatedRound === null) ? (
                              <span className="text-amber-200">👑 Sobrevivente</span>
                            ) : typeof entry.eliminatedRound === 'number' ? (
                              <span className="text-rose-200/90">💀 R{entry.eliminatedRound + 1}</span>
                            ) : null}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )
                })}
              </div>
              {/* Survival Champion Spotlight Card */}
              {survivalChampion && (
                <div className="rounded-2xl bg-gradient-to-br from-amber-500/18 via-slate-950/90 to-orange-950/40 border border-amber-300/55 p-3.5 sm:p-4 text-left space-y-3 shadow-[0_0_32px_-14px_rgba(250,204,21,0.5)]">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarComposer
                        avatarUrl={survivalChampion.avatarUrl || '/play/avatars/default-impacto.png'}
                        size="md"
                        isFloating
                      />
                      <div className="min-w-0">
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/22 border border-amber-300/55 text-[9.5px] font-black uppercase tracking-wider text-amber-100">
                          <Crown size={11} aria-hidden="true" /> Campeão da Sobrevivência
                        </div>
                        <div className="text-sm sm:text-base font-black text-white truncate mt-0.5">
                          {survivalChampion.isBot ? '🤖 ' : ''}
                          {survivalChampion.playerName}
                          {survivalChampion.playerId === myPlayerId ? ' (Você)' : ''}
                          {survivalChampion.turma && !survivalChampion.isBot ? (
                            <span className="ml-1.5 text-[10px] font-bold text-amber-200/90">
                              · {survivalChampion.turma}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[10.5px] sm:text-[11px] font-bold text-slate-300">
                          Último sobrevivente de {podiumList.length} participantes · {totalArenaRounds}{' '}
                          {totalArenaRounds === 1 ? 'rodada disputada' : 'rodadas disputadas'}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="rounded-xl bg-slate-950/75 border border-amber-400/25 px-2.5 py-2 text-center">
                      <div className="text-[9px] font-black uppercase tracking-wider text-amber-200/80">
                        Pontuação
                      </div>
                      <div className="text-sm font-black text-amber-200 tabular-nums">
                        {survivalChampion.totalScore.toLocaleString('pt-BR')}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-950/75 border border-white/10 px-2.5 py-2 text-center">
                      <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">
                        Sobreviveu
                      </div>
                      <div className="text-sm font-black text-white tabular-nums">
                        {survivalChampion.roundsCompleted ?? totalArenaRounds} rod.
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-950/75 border border-cyan-400/20 px-2.5 py-2 text-center">
                      <div className="text-[9px] font-black uppercase tracking-wider text-cyan-200/80">
                        Erro Médio
                      </div>
                      <div className="text-sm font-black text-cyan-200 tabular-nums">
                        {typeof survivalChampion.avgErrorKm === 'number' && survivalChampion.avgErrorKm > 0
                          ? formatDistanceKm(survivalChampion.avgErrorKm)
                          : '—'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-950/75 border border-emerald-400/20 px-2.5 py-2 text-center">
                      <div className="text-[9px] font-black uppercase tracking-wider text-emerald-200/80">
                        Melhor / Países
                      </div>
                      <div className="text-sm font-black text-emerald-200 tabular-nums truncate">
                        {typeof survivalChampion.bestErrorKm === 'number' && survivalChampion.bestErrorKm > 0
                          ? formatDistanceKm(survivalChampion.bestErrorKm)
                          : `${survivalChampion.countriesHit ?? 0} países`}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Full Standings Leaderboard (Multiplayer & Corrida Global) */}
              {podiumList.length > 0 && (
                <div className="rounded-xl sm:rounded-2xl bg-slate-950/68 border border-white/12 p-2.5 sm:p-4 space-y-2 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-slate-200 inline-flex items-center gap-1.5">
                      <Trophy size={13} className="text-amber-300" aria-hidden="true" /> Classificação Completa
                    </span>
                    <span className="text-[10px] font-black text-slate-400 tabular-nums">
                      {podiumList.length} participantes
                    </span>
                  </div>
                  <div className={cn('space-y-1.5', (showAllLeaderboard || !canCollapseLeaderboard) && 'sm:max-h-64 sm:overflow-y-auto sm:pr-1')}>
                    {displayedStandings.map(row => {
                      const isMe = row.playerId === myPlayerId
                      const topScore = Math.max(1, podiumList[0]?.totalScore || 1)
                      const relPct = Math.min(100, Math.round((row.totalScore / topScore) * 100))
                      return (
                        <div
                          key={row.playerId}
                          className={`rounded-lg sm:rounded-xl px-2 sm:px-3 py-1.5 sm:py-2 flex items-center gap-2 sm:gap-2.5 border transition ${
                            isMe
                              ? 'bg-cyan-500/15 border-cyan-300/65 shadow-[0_0_18px_-6px_rgba(34,211,238,0.45)]'
                              : 'bg-white/[0.03] border-white/[0.08]'
                          }`}
                        >
                          <span className="w-5 sm:w-7 text-center text-[11px] sm:text-xs font-black tabular-nums shrink-0 text-slate-300">
                            {!anyPodiumScore
                              ? '—'
                              : row.rank === 1
                                ? '🥇'
                                : row.rank === 2
                                  ? '🥈'
                                  : row.rank === 3
                                    ? '🥉'
                                    : `${row.rank}º`}
                          </span>
                          <AvatarComposer
                            avatarUrl={row.avatarUrl || '/play/avatars/default-impacto.png'}
                            size="xs"
                            className="w-8 h-8 rounded-lg sm:w-10 sm:h-10 sm:rounded-xl"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className={`text-[11px] sm:text-xs font-black truncate ${isMe ? 'text-white' : 'text-slate-200'}`}>
                                {row.isBot ? '🤖 ' : ''}
                                {row.playerName.split(' ')[0]}
                                {isMe ? ' (Você)' : ''}
                              </span>
                              {row.turma && !row.isBot && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/18 border border-amber-400/35 text-[8.5px] sm:text-[9px] font-black text-amber-200 shrink-0">
                                  {row.turma}
                                </span>
                              )}
                              {typeof row.roundsCompleted === 'number' && (
                                <span className="px-1.5 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/35 text-[8.5px] sm:text-[9px] font-black text-sky-200 tabular-nums shrink-0">
                                  <span className="sm:hidden">{row.roundsCompleted} rod.</span>
                                  <span className="hidden sm:inline">
                                    {row.roundsCompleted} {row.roundsCompleted === 1 ? 'rodada' : 'rodadas'}
                                  </span>
                                </span>
                              )}
                              {isSurvival && (row.survivedAll || (row.rank === 1 && row.eliminatedRound === null && anyPodiumScore)) && (
                                <span className="px-1.5 py-0.5 rounded-full bg-amber-400/22 border border-amber-300/55 text-[8.5px] sm:text-[9px] font-black text-amber-100 shrink-0">
                                  👑 Campeão
                                </span>
                              )}
                              {summary.modeId === 'sobrevivencia' &&
                                typeof row.eliminatedRound === 'number' && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500/18 border border-rose-400/40 text-[8.5px] sm:text-[9px] font-black text-rose-200 tabular-nums shrink-0">
                                    💀 R{row.eliminatedRound + 1}
                                  </span>
                                )}
                              {isSurvival && typeof row.avgErrorKm === 'number' && row.avgErrorKm > 0 && (
                                <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[8.5px] sm:text-[9px] font-bold text-slate-300 tabular-nums shrink-0">
                                  Ø {formatDistanceKm(row.avgErrorKm)}
                                </span>
                              )}
                              {row.hasLeft && row.leftReason === 'voluntary_left' && (
                                <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[8.5px] sm:text-[9px] font-black text-amber-200 shrink-0">
                                  Saiu
                                </span>
                              )}
                            </div>
                            <div className="h-1 sm:h-1.5 rounded-full bg-white/10 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  isMe
                                    ? 'bg-gradient-to-r from-cyan-400 to-emerald-400'
                                    : row.rank === 1
                                      ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
                                      : 'bg-slate-400/70'
                                }`}
                                style={{ width: `${relPct}%` }}
                              />
                            </div>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <div className={`text-xs sm:text-sm font-black ${isMe ? 'text-cyan-200' : 'text-emerald-300'}`}>
                              {row.totalScore.toLocaleString('pt-BR')}
                            </div>
                            <div className="text-[8.5px] sm:text-[9px] font-bold text-slate-500">pts</div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  {canCollapseLeaderboard && (
                    <button
                      type="button"
                      onClick={() => setShowAllLeaderboard(v => !v)}
                      className="w-full min-h-[38px] sm:min-h-[34px] rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[11px] font-black text-cyan-200 inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
                    >
                      {showAllLeaderboard ? (
                        <>
                          <span>Mostrar menos</span>
                          <ChevronUp size={14} aria-hidden="true" />
                        </>
                      ) : (
                        <>
                          <span>Ver todos os {podiumList.length} participantes</span>
                          <ChevronDown size={14} aria-hidden="true" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
              {/* Survival Arena Round-by-Round Timeline */}
              {isSurvival && survivalTimeline.length > 0 && (
                <details
                  open={survivalTimeline.some(t => !t.playedByViewer)}
                  className="rounded-xl sm:rounded-2xl bg-slate-950/70 border border-orange-400/30 p-3 sm:p-4 text-left group"
                >
                  <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-[11px] sm:text-xs font-black uppercase tracking-wider text-orange-200">
                    <span className="inline-flex items-center gap-1.5">
                      🔥 Desfecho da Arena (Rodada a Rodada)
                    </span>
                    <span className="text-[10px] font-bold text-slate-400 tabular-nums inline-flex items-center gap-1">
                      {survivalTimeline.length} rodadas
                      <ChevronDown size={14} className="transition-transform group-open:rotate-180" aria-hidden="true" />
                    </span>
                  </summary>
                  <div className="mt-3 space-y-1.5 max-h-72 overflow-y-auto pr-1">
                    {survivalTimeline.map(log => (
                      <div
                        key={`surv-log-${log.roundIndex}`}
                        className={`rounded-xl px-2.5 sm:px-3 py-2 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-[11px] ${
                          !log.playedByViewer
                            ? 'bg-orange-950/25 border-orange-400/30'
                            : 'bg-white/[0.03] border-white/[0.08]'
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-white/15 text-[10px] font-black text-white tabular-nums shrink-0">
                            R{log.roundIndex + 1}
                          </span>
                          <span aria-hidden="true" className="text-sm shrink-0">
                            {countryCodeToFlagEmoji(log.countryCode)}
                          </span>
                          <div className="min-w-0">
                            <div className="font-black text-white truncate">
                              {log.destinationName}
                              {!log.playedByViewer && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-orange-500/20 border border-orange-400/40 text-[8.5px] font-black uppercase text-orange-200">
                                  Pós-eliminação
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {log.city ? `${log.city}, ` : ''}
                              {log.country}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 shrink-0 text-[10px] tabular-nums">
                          {log.roundWinnerPlayerName && (
                            <span className="text-emerald-300 font-bold">
                              🎯 {log.roundWinnerIsBot ? '🤖 ' : ''}
                              {log.roundWinnerPlayerName.split(' ')[0]}
                              {log.roundWinnerDistanceKm !== null
                                ? ` (${formatDistanceKm(log.roundWinnerDistanceKm)})`
                                : ''}
                            </span>
                          )}
                          {log.eliminatedPlayerName ? (
                            <span className="text-rose-200 font-black">
                              💀 {log.eliminatedIsBot ? '🤖 ' : ''}
                              {log.eliminatedPlayerName.split(' ')[0]}
                              {log.eliminatedDistanceKm !== null
                                ? ` (${formatDistanceKm(log.eliminatedDistanceKm)})`
                                : ''}
                            </span>
                          ) : (
                            <span className="text-amber-200 font-bold">🛡️ Escudo salvou!</span>
                          )}
                          <span className="text-slate-400 font-bold">
                            {log.aliveAfterCount} {log.aliveAfterCount === 1 ? 'vivo' : 'vivos'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}

          {/* 4 Vibrant Telemetry KPI Bento Cards */}
          <div className="geo-stagger-list relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
            <div
              className="geo-stagger-item rounded-xl sm:rounded-2xl bg-slate-950/75 border border-cyan-400/25 p-2.5 sm:p-3.5 flex items-center gap-2.5 text-left sm:flex-col sm:items-center sm:text-center sm:gap-1 transition hover:-translate-y-0.5 hover:border-cyan-300/45"
              style={{ '--sibling-index': 1 } as React.CSSProperties}
            >
              <div className="w-8 h-8 rounded-lg sm:rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center shrink-0">
                <MapPin size={15} className="text-cyan-300" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1 sm:w-full space-y-0.5">
                <div className="text-sm sm:text-lg font-black text-white tabular-nums leading-tight truncate">
                  {avgErrorKm > 0 ? formatDistanceKm(avgErrorKm) : '—'}
                </div>
                <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-cyan-200/80 truncate">
                  Erro Médio
                </div>
                <div className="text-[9.5px] sm:text-[10px] text-slate-400 font-medium truncate">
                  {getDistanceVibe(avgErrorKm)}
                </div>
              </div>
            </div>

            <div
              className="geo-stagger-item rounded-xl sm:rounded-2xl bg-slate-950/75 border border-emerald-400/25 p-2.5 sm:p-3.5 flex items-center gap-2.5 text-left sm:flex-col sm:items-center sm:text-center sm:gap-1 transition hover:-translate-y-0.5 hover:border-emerald-300/45"
              style={{ '--sibling-index': 2 } as React.CSSProperties}
            >
              <div className="w-8 h-8 rounded-lg sm:rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
                <Target size={15} className="text-emerald-300" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1 sm:w-full space-y-0.5">
                <div className="text-sm sm:text-lg font-black text-emerald-200 tabular-nums leading-tight truncate">
                  {bestRound ? formatDistanceKm(bestRound.distanceKm) : bestErrorKm > 0 ? formatDistanceKm(bestErrorKm) : '—'}
                </div>
                <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-emerald-200/80 truncate">
                  Melhor Palpite
                </div>
                <div className="text-[9.5px] sm:text-[10px] text-slate-400 font-medium truncate">
                  {bestRound ? `R${bestRound.roundIndex + 1} • ${bestRound.country || bestRound.destinationName}` : 'Tente cravar na próxima!'}
                </div>
              </div>
            </div>

            <div
              className="geo-stagger-item rounded-xl sm:rounded-2xl bg-slate-950/75 border border-violet-400/25 p-2.5 sm:p-3.5 flex items-center gap-2.5 text-left sm:flex-col sm:items-center sm:text-center sm:gap-1 transition hover:-translate-y-0.5 hover:border-violet-300/45"
              style={{ '--sibling-index': 3 } as React.CSSProperties}
            >
              <div className="w-8 h-8 rounded-lg sm:rounded-xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center shrink-0">
                <Trophy size={15} className="text-violet-300" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1 sm:w-full space-y-0.5">
                {isGlobalRace ? (
                  <>
                    <div className="text-sm sm:text-lg font-black text-violet-200 tabular-nums leading-tight truncate">
                      {displayRoundsCount} {displayRoundsCount === 1 ? 'destino' : 'destinos'}
                    </div>
                    <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-violet-200/80 truncate">
                      Destinos & Países
                    </div>
                    <div className="text-[9.5px] sm:text-[10px] text-slate-400 font-medium tabular-nums truncate">
                      {countriesHit} {countriesHit === 1 ? 'país certo' : 'países certos'}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-sm sm:text-lg font-black text-violet-200 tabular-nums leading-tight truncate">
                      {countriesHit}/{Math.max(1, displayRoundsCount || 5)}
                    </div>
                    <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-violet-200/80 truncate">
                      Países Certos
                    </div>
                    <div className="flex items-center justify-start sm:justify-center gap-1 pt-0.5">
                      {Array.from({ length: Math.min(8, Math.max(1, displayRoundsCount || 5)) }, (_, i) => (
                        <span
                          key={i}
                          className={`w-2 h-2 rounded-full ${
                            i < countriesHit
                              ? 'bg-violet-400 shadow-[0_0_6px_rgba(167,139,250,0.85)]'
                              : 'bg-white/15'
                          }`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div
              className="geo-stagger-item rounded-xl sm:rounded-2xl bg-slate-950/75 border border-amber-400/25 p-2.5 sm:p-3.5 flex items-center gap-2.5 text-left sm:flex-col sm:items-center sm:text-center sm:gap-1 transition hover:-translate-y-0.5 hover:border-amber-300/45"
              style={{ '--sibling-index': 4 } as React.CSSProperties}
            >
              <div className="w-8 h-8 rounded-lg sm:rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                <Clock size={15} className="text-amber-300" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1 sm:w-full space-y-0.5">
                <div className="text-sm sm:text-lg font-black text-amber-200 tabular-nums leading-tight truncate">
                  {formatDuration(summary.durationSeconds)}
                </div>
                <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-amber-200/80 truncate">
                  Tempo Total
                </div>
                <div className="text-[9.5px] sm:text-[10px] text-slate-400 font-medium tabular-nums truncate">
                  {displayRoundsCount > 0
                    ? `~${avgSecondsPerRound}s por ${isGlobalRace ? 'destino' : 'rodada'}`
                    : 'Partida encerrada'}
                </div>
              </div>
            </div>
          </div>

          {/* Interactive "Resumo por Rodada" Flight Log */}
          {rounds.length > 0 && (
            <div className="relative z-10 text-left space-y-2 pt-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-black uppercase tracking-wider text-slate-200">
                    <Compass size={14} className="text-emerald-300" aria-hidden="true" /> Resumo por Rodada
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white/[0.08] text-[10px] font-black text-slate-300 tabular-nums">
                    {rounds.length}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {focusedRoundIndex !== null ? (
                    <button
                      type="button"
                      onClick={() => setFocusedRoundIndex(null)}
                      className="text-[11px] font-black text-cyan-300 hover:text-cyan-200 cursor-pointer underline underline-offset-2"
                    >
                      Mostrar todas no mapa
                    </button>
                  ) : (
                    <span className="text-[10px] font-bold text-slate-400">
                      <span className="sm:hidden">Toque p/ mapa</span>
                      <span className="hidden sm:inline">Toque numa rodada para focar no mapa</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="geo-stagger-list space-y-1.5 sm:space-y-2">
                {displayedRounds.map((r, i) => {
                  const rPct = Math.min(100, Math.round((r.roundScore / Math.max(1, r.maxScore)) * 100))
                  const isFocused = focusedRoundIndex === r.roundIndex
                  const isBest = Boolean(bestRound && bestRound.roundIndex === r.roundIndex && r.roundScore > 0)
                  const isBullseye = !r.timedOut && rPct >= 96

                  const badgeTone = r.timedOut
                    ? 'bg-rose-950 border-rose-400/60 text-rose-200'
                    : rPct >= 80
                      ? 'bg-emerald-950 border-emerald-400/65 text-emerald-100'
                      : rPct >= 45
                        ? 'bg-cyan-950 border-cyan-400/60 text-cyan-100'
                        : 'bg-orange-950 border-orange-400/60 text-orange-100'

                  const barTone = r.timedOut
                    ? 'bg-rose-500/70'
                    : rPct >= 80
                      ? 'bg-gradient-to-r from-emerald-400 to-yellow-300'
                      : rPct >= 45
                        ? 'bg-gradient-to-r from-cyan-400 to-emerald-400'
                        : 'bg-gradient-to-r from-orange-400 to-amber-300'

                  return (
                    <button
                      key={r.roundIndex}
                      type="button"
                      onClick={() => handleToggleRoundFocus(r.roundIndex)}
                      aria-pressed={isFocused}
                      className={`geo-stagger-item w-full text-left rounded-xl sm:rounded-2xl px-2.5 py-2 sm:px-3.5 sm:py-3 flex items-center gap-2.5 sm:gap-3 border transition cursor-pointer ${
                        isFocused
                          ? 'bg-cyan-500/12 border-cyan-300/70 shadow-[0_0_24px_-6px_rgba(34,211,238,0.45)]'
                          : 'bg-slate-950/72 hover:bg-slate-900/90 border-white/10 hover:border-white/25'
                      }`}
                      style={{ '--sibling-index': i + 1 } as React.CSSProperties}
                    >
                      <span className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-lg sm:text-xl shrink-0">
                        <span aria-hidden="true">{countryCodeToFlagEmoji(r.countryCode)}</span>
                        <span
                          className={`absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full border text-[10px] font-black flex items-center justify-center tabular-nums shadow ${badgeTone}`}
                        >
                          {r.roundIndex + 1}
                        </span>
                      </span>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-black text-white truncate min-w-0">
                            {r.destinationName}
                          </span>
                          <span className="text-xs sm:text-sm font-black text-emerald-300 tabular-nums shrink-0">
                            {r.roundScore.toLocaleString('pt-BR')} pts
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[10.5px] sm:text-[11px] text-slate-400 truncate">
                              {r.city ? `${r.city}, ` : ''}
                              {r.country}
                            </span>
                            {isBest && (
                              <span className="px-1.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/50 text-amber-200 text-[8.5px] sm:text-[9px] font-black whitespace-nowrap shrink-0">
                                <span className="sm:hidden">⭐ Melhor</span>
                                <span className="hidden sm:inline">⭐ Melhor Rodada</span>
                              </span>
                            )}
                            {isBullseye && !isBest && (
                              <span className="px-1.5 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/50 text-emerald-200 text-[8.5px] sm:text-[9px] font-black whitespace-nowrap shrink-0">
                                🎯 Na Mosca!
                              </span>
                            )}
                            {r.timedOut && (
                              <span className="px-1.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-200 text-[8.5px] sm:text-[9px] font-black whitespace-nowrap shrink-0">
                                ⏱️ Esgotado
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0 tabular-nums">
                            <span className={`text-[10px] font-bold ${r.timedOut ? 'text-rose-300' : 'text-cyan-300'}`}>
                              {r.timedOut ? 'Tempo esgotado' : formatDistanceKm(r.distanceKm)}
                            </span>
                            {isFocused && (
                              <span className="text-[9px] font-black text-cyan-200" aria-label="Focada no mapa">
                                📍
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="h-1 sm:h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <motion.div
                            initial={{ scaleX: reduceMotion ? rPct / 100 : 0 }}
                            animate={{ scaleX: Math.max(0, rPct / 100) }}
                            transition={{
                              delay: reduceMotion ? 0 : 0.1 + i * 0.06,
                              duration: reduceMotion ? 0.1 : 0.65,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            style={{ transformOrigin: 'left' }}
                            className={`h-full w-full rounded-full ${barTone}`}
                          />
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>

              {canCollapseRounds && (
                <button
                  type="button"
                  onClick={() => setShowAllRounds(v => !v)}
                  className="w-full min-h-[38px] sm:min-h-[34px] rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[11px] font-black text-emerald-200 inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  {showAllRounds ? (
                    <>
                      <span>Mostrar menos</span>
                      <ChevronUp size={14} aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      <span>Ver todas as {rounds.length} rodadas</span>
                      <ChevronDown size={14} aria-hidden="true" />
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {/* Animated Rewards Vault */}
          <div className="relative z-10 space-y-2.5 sm:space-y-3 pt-0.5">
            {summary.isStaffNoXp ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
                <div className="rounded-xl sm:rounded-2xl bg-gradient-to-b from-amber-500/20 to-amber-950/35 border border-amber-400/45 p-3 sm:p-4 text-center shadow-lg">
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center mx-auto mb-1">
                    <Coins className="w-4 h-4 text-amber-200" aria-hidden="true" />
                  </div>
                  <div className="text-base sm:text-xl font-black text-amber-200 tabular-nums leading-tight">+{animatedCoins}</div>
                  <div className="text-[10px] font-black uppercase tracking-wider text-amber-200/85">Moedas ganhas p/ personalização</div>
                </div>
                <div className="rounded-xl sm:rounded-2xl bg-slate-900/75 border border-white/15 p-3 sm:p-4 text-center flex flex-col items-center justify-center gap-1 shadow-lg">
                  <div className="text-xs sm:text-sm font-black text-slate-100">👤 Modo Colaborador</div>
                  <div className="text-[10.5px] font-semibold text-slate-300">
                    Partida sem XP, sem Geo XP e fora do ranking escolar.
                  </div>
                </div>
              </div>
            ) : (
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <div className="rounded-xl sm:rounded-2xl bg-gradient-to-b from-cyan-500/18 to-cyan-950/35 border border-cyan-400/35 p-2 sm:p-3.5 text-center transition hover:-translate-y-0.5 hover:border-cyan-300/60 shadow-lg">
                <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-cyan-400/20 border border-cyan-300/40 flex items-center justify-center mx-auto mb-1 shadow-[0_0_16px_rgba(34,211,238,0.28)]">
                  <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-200" aria-hidden="true" />
                </div>
                <div className="text-sm sm:text-lg font-black text-white tabular-nums leading-tight">+{animatedXp}</div>
                <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-wide sm:tracking-wider text-cyan-200/80">XP Impacto</div>
              </div>

              <div className="rounded-xl sm:rounded-2xl bg-gradient-to-b from-amber-500/18 to-amber-950/35 border border-amber-400/35 p-2 sm:p-3.5 text-center transition hover:-translate-y-0.5 hover:border-amber-300/60 shadow-lg">
                <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center mx-auto mb-1 shadow-[0_0_16px_rgba(251,191,36,0.28)]">
                  <Coins className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-200" aria-hidden="true" />
                </div>
                <div className="text-sm sm:text-lg font-black text-amber-200 tabular-nums leading-tight">+{animatedCoins}</div>
                <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-wide sm:tracking-wider text-amber-200/80">Moedas</div>
              </div>

              <div className="rounded-xl sm:rounded-2xl bg-gradient-to-b from-emerald-500/18 to-emerald-950/35 border border-emerald-400/35 p-2 sm:p-3.5 text-center transition hover:-translate-y-0.5 hover:border-emerald-300/60 shadow-lg">
                <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-emerald-400/20 border border-emerald-300/40 flex items-center justify-center mx-auto mb-1 shadow-[0_0_16px_rgba(52,211,153,0.28)]">
                  <Compass className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-200" aria-hidden="true" />
                </div>
                <div className="text-sm sm:text-lg font-black text-emerald-200 tabular-nums leading-tight">+{animatedGeoXp}</div>
                <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-wide sm:tracking-wider text-emerald-200/80">Geo XP</div>
              </div>
            </div>
            )}

            {/* Highlights */}
            {(summary.geoRankUp ||
              newContinentsList.length > 0 ||
              newlyDiscoveredCountries > 0 ||
              momentsList.length > 0) && (
              <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2 pt-0.5">
                {summary.geoRankUp && (
                  <span className="px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-amber-500/20 border border-amber-300/60 text-amber-100 text-[10.5px] sm:text-xs font-black shadow-md">
                    🎉 Novo Título: {summary.geoRankUp.emoji} {summary.geoRankUp.title}
                    {(summary.geoRankUp.bonusXp || 0) > 0 || (summary.geoRankUp.bonusCoins || 0) > 0
                      ? ` (+${summary.geoRankUp.bonusXp || 0} XP · +${summary.geoRankUp.bonusCoins || 0} 🪙)`
                      : '!'}
                  </span>
                )}
                {newContinentsList.map(c => (
                  <span
                    key={c}
                    className="px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-emerald-500/20 border border-emerald-300/55 text-emerald-100 text-[10.5px] sm:text-xs font-black shadow-md"
                  >
                    🌍 Continente Dominado: {c}!
                  </span>
                ))}
                {newlyDiscoveredCountries > 0 && (
                  <span className="px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-cyan-500/20 border border-cyan-300/50 text-cyan-100 text-[10.5px] sm:text-xs font-black shadow-md">
                    🛂 +{newlyDiscoveredCountries} {newlyDiscoveredCountries === 1 ? 'País Novo!' : 'Países Novos!'}
                  </span>
                )}
                {momentsList.slice(0, 4).map(m => (
                  <span
                    key={m}
                    className="px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-violet-500/20 border border-violet-400/45 text-violet-100 text-[10px] sm:text-[11px] font-black"
                  >
                    {GEOGUESS_MOMENTS[m]?.emoji} {GEOGUESS_MOMENTS[m]?.label}
                  </span>
                ))}
              </div>
            )}

            {/* Unified Reward Crate Callout Card (same system as Quiz & Snake) */}
            {!isReadOnly && !summary.isSpectatorSummary && summary.crateEligible && onOpenCrate && (() => {
              const claimedWinner =
                crateClaimedReward?.winner || summary.crateClaimedSummary?.winner || null
              const isClaimed = Boolean(
                crateClaimedReward || summary.crateAlreadyClaimed || claimedWinner
              )
              const rawTier =
                crateClaimedReward?.tier ||
                summary.crateClaimedSummary?.tier ||
                summary.crateTier
              const effectiveTier: CrateTier =
                typeof rawTier === 'string' && rawTier in CRATE_TIER_META
                  ? (rawTier as CrateTier)
                  : 'bronze'
              const tierMeta = CRATE_TIER_META[effectiveTier]
              const wonRarity =
                claimedWinner?.rarity && claimedWinner.rarity in RARITY_META
                  ? RARITY_META[claimedWinner.rarity]
                  : null
              return (
                <div
                  className={cn(
                    'rounded-xl sm:rounded-2xl border p-2.5 sm:p-4 flex flex-row items-center justify-between gap-2.5 sm:gap-3 shadow-lg bg-gradient-to-r',
                    tierMeta.gradient,
                    tierMeta.borderClass
                  )}
                  style={{
                    boxShadow: `0 12px 34px -12px ${tierMeta.glowRgba}`,
                  }}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 text-left">
                    <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-slate-950/65 border border-white/20 flex items-center justify-center text-lg sm:text-2xl shrink-0 shadow">
                      {tierMeta.emoji}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-start gap-1 sm:gap-1.5">
                        <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider sm:tracking-widest text-white/85">
                          {isClaimed ? 'Caixa Coletada' : 'Caixa Desbloqueada'}
                        </span>
                        {wonRarity && (
                          <span
                            className={cn(
                              'px-1.5 sm:px-2 py-0.5 rounded-full text-[8.5px] sm:text-[9px] font-black uppercase border bg-slate-950/70',
                              wonRarity.borderClass,
                              wonRarity.textClass
                            )}
                          >
                            {wonRarity.label}
                          </span>
                        )}
                      </div>
                      <div className="text-xs sm:text-base font-black text-white truncate">
                        {claimedWinner?.name || `${tierMeta.label} • Pronta para girar!`}
                      </div>
                      <p className="text-[10px] sm:text-[11px] font-semibold text-white/80 truncate">
                        {claimedWinner?.subtitle || summary.cratePositionLabel || tierMeta.tagline}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onOpenCrate}
                    className={cn(
                      'shrink-0 min-h-[40px] sm:min-h-[42px] px-3 sm:px-4 py-2 rounded-xl font-black text-[11px] sm:text-xs whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer transition active:scale-[0.98]',
                      isClaimed
                        ? 'bg-slate-950/75 hover:bg-slate-900 border border-white/25 text-white'
                        : 'play-power-sheen bg-gradient-to-r from-amber-300 via-yellow-300 to-orange-400 hover:brightness-110 text-slate-950 shadow-[0_8px_24px_rgba(250,204,21,0.45)]'
                    )}
                  >
                    <Gift size={14} aria-hidden="true" />
                    <span className="sm:hidden">{isClaimed ? 'Ver Prêmio' : 'Abrir'}</span>
                    <span className="hidden sm:inline">{isClaimed ? 'Ver Recompensa' : 'Abrir Caixa de Recompensa'}</span>
                  </button>
                </div>
              )
            })()}

            {!isReadOnly &&
              !summary.isSpectatorSummary &&
              summary.rewardsClaimed !== false &&
              !summary.crateEligible &&
              !summary.alreadyCompletedDailyToday &&
              summary.leftReason !== 'voluntary_left' &&
              typeof summary.crateChancePct === 'number' &&
              summary.crateChancePct > 0 && (
              <div className="rounded-xl sm:rounded-2xl border border-white/10 bg-slate-900/60 px-3 sm:px-3.5 py-2 sm:py-2.5 flex items-center justify-center gap-2 text-[10.5px] sm:text-[11px] font-bold text-slate-300">
                <span aria-hidden="true">🎲</span>
                <span>
                  Caixa de Recompensa não sorteada nesta expedição ({summary.crateChancePct}% de chance). Continue explorando!
                </span>
              </div>
            )}
          </div>

          {/* Rematch Waiting Pill */}
          {!isReadOnly &&
            rematchInfo &&
            !rematchInfo.isFull &&
            rematchInfo.waitingCount > 0 && (() => {
              const firstNames = (rematchInfo.waitingNames || [])
                .map(n => String(n || '').trim().split(/\s+/)[0])
                .filter(Boolean)
              const label =
                firstNames.length === 0
                  ? `${rematchInfo.waitingCount} jogador(es) já na nova sala`
                  : firstNames.length === 1
                    ? `${firstNames[0]} já está na nova sala • 1 aguardando`
                    : firstNames.length === 2
                      ? `${firstNames[0]} e ${firstNames[1]} já estão na nova sala • ${rematchInfo.waitingCount} aguardando`
                      : `${firstNames[0]}, ${firstNames[1]} e +${rematchInfo.waitingCount - 2} já estão na nova sala`
              return (
                <motion.div
                  initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  className="relative z-10 flex justify-center"
                >
                  <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-100 text-[11px] sm:text-xs font-bold shadow-[0_0_20px_rgba(16,185,129,0.2)]">
                    <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                    </span>
                    <span>{label}</span>
                  </div>
                </motion.div>
              )
            })()}

          {/* Magnetic Action Dock */}
          <div className="relative z-10 grid grid-cols-[1.35fr_1fr] sm:flex sm:flex-row items-stretch sm:items-center justify-center gap-2 sm:gap-3 pt-1 sm:pt-2">
            <button
              type="button"
              disabled={restarting}
              onClick={onPlaySameMode || onPlayAgain}
              className="play-power-sheen min-h-[46px] sm:min-h-[52px] px-3.5 sm:px-8 py-2.5 sm:py-4 rounded-xl sm:rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 text-slate-950 font-black text-xs sm:text-base whitespace-nowrap inline-flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer shadow-[0_14px_36px_-10px_rgba(16,185,129,0.75)] transition hover:brightness-110 hover:-translate-y-0.5 active:scale-[0.98] disabled:opacity-70 disabled:cursor-wait"
            >
              {restarting ? (
                <>
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />{' '}
                  {rematchInfo && !rematchInfo.isFull ? 'Entrando na sala...' : 'Preparando...'}
                </>
              ) : (
                <>
                  <RotateCcw size={16} aria-hidden="true" />{' '}
                  {rematchInfo && !rematchInfo.isFull ? 'Entrar na Nova Sala' : 'Jogar Novamente'}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onBackToLobby}
              className="min-h-[46px] sm:min-h-[52px] px-3 sm:px-6 py-2.5 sm:py-4 rounded-xl sm:rounded-2xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-white font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition hover:-translate-y-0.5 active:scale-[0.98] backdrop-blur-md"
            >
              <span aria-hidden="true">🗺️</span>
              <span className="min-[380px]:hidden">Lobby</span>
              <span className="hidden min-[380px]:inline">Voltar ao Lobby</span>
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
