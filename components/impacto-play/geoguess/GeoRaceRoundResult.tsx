'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  Loader2,
  Pause,
  Target,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react'
import { GeoInteractiveMap } from '@/components/impacto-play/geoguess/GeoInteractiveMap'
import { GeoDestinationStage } from '@/components/impacto-play/geoguess/GeoDestinationStage'
import { formatDistanceKm } from '@/lib/impacto-play/geoguess/scoring'
import {
  GEOGUESS_MOMENTS,
  countryCodeToFlagEmoji,
  type GeoMapProvider,
  type GeoRoundReveal,
} from '@/lib/impacto-play/geoguess/types'

export interface GeoRaceStandingRow {
  playerId: string
  playerName: string
  avatarUrl?: string | null
  isBot?: boolean
  hasLeft?: boolean
  totalScore: number
  roundsCompleted?: number
}

export interface GeoRaceRoundResultProps {
  roomId: string
  reveal: GeoRoundReveal
  myPlayerId: string
  mapScope: 'world' | 'brazil'
  mapProvider: GeoMapProvider
  raceRemainingSec: number
  raceTotalTimeSec: number
  isClockPaused: boolean
  liveRank: number | null
  prevRank: number | null
  totalParticipants: number
  totalScore: number
  roundsCompleted: number
  nextStageReady: boolean
  doublePointsMultiplier?: number
  standings?: GeoRaceStandingRow[]
  onContinue: () => void
}

function formatClockMMSS(totalSec: number): string {
  const s = Math.max(0, Math.ceil(totalSec))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

function getDistanceFunTag(
  km: number | null,
  timedOutEmpty: boolean,
  hasEntry: boolean
): string {
  if (!hasEntry) return 'Modo observador'
  if (timedOutEmpty || km === null) return 'Sem marcação'
  if (km < 5) return 'No quarteirão!'
  if (km < 25) return 'A um pulo!'
  if (km < 80) return 'Colado no alvo!'
  if (km < 250) return 'Na mesma região!'
  if (km < 700) return 'Quase lá!'
  if (km < 1800) return 'Mesmo continente!'
  if (km < 4500) return 'Longa viagem!'
  return 'Outro lado do globo!'
}

function resolveRaceTier(
  pct: number,
  distKm: number | null,
  timedOutEmpty: boolean,
  hasEntry: boolean
) {
  if (!hasEntry) {
    return {
      emoji: '👀',
      label: 'RODADA REVELADA',
      gradient: 'from-cyan-200 via-sky-300 to-slate-200',
      bar: 'from-cyan-500/70 to-slate-500/70',
      ring: '#22d3ee',
      glow: 'rgba(34,211,238,0.35)',
      border: 'border-cyan-400/35',
      badge: 'bg-cyan-500/20 border-cyan-400/45 text-cyan-100',
    }
  }
  if (timedOutEmpty) {
    return {
      emoji: '⏱️',
      label: 'SEM MARCAÇÃO',
      gradient: 'from-rose-300 via-rose-400 to-orange-400',
      bar: 'from-rose-500/80 to-orange-500/70',
      ring: '#fb7185',
      glow: 'rgba(244,63,94,0.45)',
      border: 'border-rose-400/40',
      badge: 'bg-rose-500/20 border-rose-400/50 text-rose-100',
    }
  }
  if (pct >= 96 || (distKm !== null && distKm <= 15 && pct >= 80)) {
    return {
      emoji: '🎯',
      label: 'NA MOSCA!',
      gradient: 'from-yellow-200 via-amber-300 to-emerald-300',
      bar: 'from-emerald-400 via-yellow-300 to-amber-400',
      ring: '#facc15',
      glow: 'rgba(250,204,21,0.52)',
      border: 'border-amber-400/50',
      badge: 'bg-amber-400/20 border-amber-300/60 text-amber-100',
    }
  }
  if (pct >= 80) {
    return {
      emoji: '⚡',
      label: 'PALPITE INCRÍVEL!',
      gradient: 'from-emerald-200 via-cyan-200 to-sky-300',
      bar: 'from-emerald-400 via-cyan-300 to-sky-400',
      ring: '#34d399',
      glow: 'rgba(52,211,153,0.48)',
      border: 'border-emerald-400/45',
      badge: 'bg-emerald-500/20 border-emerald-300/60 text-emerald-100',
    }
  }
  if (pct >= 55) {
    return {
      emoji: '🧭',
      label: 'MANDOU BEM!',
      gradient: 'from-cyan-200 via-sky-300 to-emerald-300',
      bar: 'from-cyan-400 via-sky-400 to-emerald-400',
      ring: '#22d3ee',
      glow: 'rgba(34,211,238,0.42)',
      border: 'border-cyan-400/45',
      badge: 'bg-cyan-500/20 border-cyan-300/55 text-cyan-100',
    }
  }
  if (pct >= 28) {
    return {
      emoji: '🌍',
      label: 'BOA EXPLORAÇÃO!',
      gradient: 'from-indigo-200 via-violet-300 to-cyan-200',
      bar: 'from-indigo-400 via-violet-400 to-cyan-400',
      ring: '#818cf8',
      glow: 'rgba(129,140,248,0.4)',
      border: 'border-indigo-400/40',
      badge: 'bg-indigo-500/20 border-indigo-400/50 text-indigo-100',
    }
  }
  return {
    emoji: '🗺️',
    label: 'QUASE LÁ!',
    gradient: 'from-orange-200 via-amber-300 to-rose-300',
    bar: 'from-orange-400 via-amber-400 to-rose-400',
    ring: '#fb923c',
    glow: 'rgba(251,146,60,0.4)',
    border: 'border-orange-400/40',
    badge: 'bg-orange-500/20 border-orange-400/50 text-orange-100',
  }
}

const AnimatedRaceScore: React.FC<{
  target: number
  roundIndex: number
  timedOutEmpty: boolean
  gradient: string
}> = React.memo(({ target, roundIndex, timedOutEmpty, gradient }) => {
  const reduceMotion = useReducedMotion()
  const [display, setDisplay] = useState(0)

  useEffect(() => {
    if (timedOutEmpty || reduceMotion || target === 0) {
      setDisplay(timedOutEmpty ? 0 : target)
      return
    }
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 720)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplay(Math.round(target * eased))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, roundIndex, timedOutEmpty, reduceMotion])

  return (
    <span
      className={`text-3xl sm:text-5xl font-black play-display tabular-nums tracking-tight bg-gradient-to-r ${gradient} bg-clip-text text-transparent leading-none`}
    >
      {timedOutEmpty ? '0' : `+${display.toLocaleString('pt-BR')}`}
    </span>
  )
})

export const GeoRaceRoundResult: React.FC<GeoRaceRoundResultProps> = ({
  roomId,
  reveal,
  myPlayerId,
  mapScope,
  mapProvider,
  raceRemainingSec,
  raceTotalTimeSec,
  isClockPaused,
  liveRank,
  prevRank,
  totalParticipants,
  totalScore,
  roundsCompleted,
  nextStageReady,
  doublePointsMultiplier = 2,
  standings = [],
  onContinue,
}) => {
  const reduceMotion = useReducedMotion()
  const [photoPreviewOpen, setPhotoPreviewOpen] = useState(false)

  const myEntry = useMemo(
    () => reveal.participants.find(p => p.playerId === myPlayerId) || null,
    [reveal.participants, myPlayerId]
  )

  const hasMyEntry = Boolean(myEntry)
  const rScore = myEntry?.roundScore ?? 0
  const rTimedOutEmpty = Boolean(
    myEntry?.timedOut && (myEntry.lat === null || myEntry.lng === null)
  )
  const hasValidDistance = Boolean(
    myEntry &&
      !rTimedOutEmpty &&
      myEntry.lat !== null &&
      myEntry.lng !== null &&
      Number.isFinite(myEntry.distanceKm)
  )
  const rDist = hasValidDistance ? myEntry!.distanceKm : null
  const maxScore =
    reveal.eventId === 'pontos_dobrados'
      ? Math.round(5000 * (doublePointsMultiplier || 2))
      : 5000
  const barPct = Math.min(100, Math.round((rScore / maxScore) * 100))
  const tier = resolveRaceTier(barPct, rDist, rTimedOutEmpty, hasMyEntry)
  const flag = countryCodeToFlagEmoji(reveal.destination.countryCode)
  const rankDelta =
    prevRank !== null && liveRank !== null && prevRank > liveRank ? prevRank - liveRank : 0

  const revealTargetObj = useMemo(
    () => ({
      lat: reveal.destination.lat,
      lng: reveal.destination.lng,
      name: reveal.destination.name,
    }),
    [reveal.destination.lat, reveal.destination.lng, reveal.destination.name]
  )

  // Keep map crisp & uncluttered: show my pin (+ any other human who completed this exact round)
  const visibleMapParticipants = useMemo(
    () => reveal.participants.filter(p => p.playerId === myPlayerId || !p.isBot),
    [reveal.participants, myPlayerId]
  )

  const radius = 30
  const circumference = 2 * Math.PI * radius
  const strokeOffset = circumference * (1 - barPct / 100)
  const timeUrgent = !isClockPaused && raceRemainingSec <= 20
  const timePct = Math.max(
    0,
    Math.min(100, Math.round((raceRemainingSec / Math.max(1, raceTotalTimeSec)) * 100))
  )

  const curiosityLine =
    reveal.destination.curiosity ||
    reveal.destination.culturalFact ||
    (reveal.destination.biome
      ? `Bioma ${reveal.destination.biome} • Clima ${reveal.destination.climate || 'variado'}`
      : '')

  const momentList = (reveal.myMoments || []).filter(m => Boolean(GEOGUESS_MOMENTS[m])).slice(0, 3)

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`Resultado da Rodada ${reveal.roundIndex + 1} da Corrida Global`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduceMotion ? 0.1 : 0.22 }}
      className="fixed inset-0 z-40 bg-slate-950/95 backdrop-blur-xl overflow-y-auto overscroll-contain flex flex-col sm:items-center sm:justify-center p-0 sm:p-5"
    >
      <motion.div
        initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: reduceMotion ? 0.1 : 0.34, ease: [0.22, 1, 0.36, 1] }}
        className={`relative w-full min-h-[100dvh] sm:min-h-0 sm:max-w-3xl sm:my-auto flex flex-col rounded-none sm:rounded-[1.85rem] bg-slate-950 border-0 sm:border ${tier.border} overflow-hidden shadow-2xl`}
        style={{ boxShadow: `0 20px 56px -16px rgba(0,0,0,0.9), 0 0 36px -18px ${tier.glow}` }}
      >
        {/* 1. TOP INTERACTIVE REVEAL MAP */}
        <div className="relative w-full flex-1 min-h-[210px] sm:flex-none sm:h-[42dvh] sm:min-h-[300px] sm:max-h-[440px] bg-slate-950">
          <div className="absolute inset-0">
            <GeoInteractiveMap
              key={`race-reveal-map-${roomId}-${reveal.roundIndex}`}
              mapScope={mapScope}
              provider={mapProvider}
              selectedPin={null}
              onSelectPin={() => {}}
              disabled
              myPlayerId={myPlayerId}
              revealTarget={revealTargetObj}
              revealParticipants={visibleMapParticipants}
              className="w-full h-full rounded-none border-0"
            />
          </div>

          {/* Gradient dissolve */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-b from-transparent via-slate-950/50 to-slate-950 z-10"
          />

          {/* Top-Left Chip + Rever Foto */}
          <div
            style={{ top: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}
            className="absolute left-2.5 sm:left-3 z-20 flex items-center gap-1.5 sm:gap-2"
          >
            <span className="px-2.5 sm:px-3 py-1.5 rounded-full bg-slate-950/88 border border-sky-400/45 text-[10px] sm:text-[11px] font-black text-sky-100 backdrop-blur-md shadow-xl inline-flex items-center gap-1 whitespace-nowrap">
              <span className="sm:hidden">🏁 R{reveal.roundIndex + 1}</span>
              <span className="hidden sm:inline">🏁 Rodada {reveal.roundIndex + 1} · Corrida Global</span>
            </span>
            <button
              type="button"
              onClick={() => setPhotoPreviewOpen(true)}
              className="px-2.5 sm:px-3 py-1.5 rounded-full bg-slate-950/88 hover:bg-slate-900 border border-cyan-400/40 text-[10px] sm:text-[11px] font-black text-cyan-200 backdrop-blur-md shadow-xl inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
            >
              <Camera size={12} /> <span className="sm:hidden">Foto</span><span className="hidden sm:inline">Rever Foto</span>
            </button>
          </div>

          {/* Top-Right Clock & Live Rank Pill */}
          <div
            style={{ top: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}
            className="absolute right-2.5 sm:right-3 z-20 flex items-center gap-1.5 sm:gap-2"
          >
            {liveRank !== null && (
              <div className="px-2.5 sm:px-3 py-1.5 rounded-full bg-slate-950/88 border border-white/15 text-[10px] sm:text-[11px] font-black text-white backdrop-blur-md shadow-xl tabular-nums inline-flex items-center gap-1 whitespace-nowrap">
                <Trophy size={11} className="text-amber-300" />
                <span>#{liveRank}</span>
                <span className="hidden sm:inline text-slate-400 font-bold">/ {totalParticipants}</span>
              </div>
            )}
            <div
              className={`px-3 py-1.5 rounded-full border backdrop-blur-md shadow-xl flex items-center gap-1.5 text-[11px] font-black font-mono tabular-nums ${
                isClockPaused
                  ? 'bg-emerald-950/90 border-emerald-400/55 text-emerald-200'
                  : timeUrgent
                    ? 'bg-rose-950/92 border-rose-400/70 text-rose-100'
                    : 'bg-slate-950/88 border-sky-400/45 text-sky-100'
              }`}
            >
              {isClockPaused ? (
                <Pause size={11} className="text-emerald-300 shrink-0" />
              ) : (
                <Clock size={11} className={timeUrgent ? 'text-rose-300' : 'text-sky-300'} />
              )}
              <span>{formatClockMMSS(raceRemainingSec)}</span>
              {isClockPaused ? (
                <span className="font-sans text-[9px] uppercase tracking-wider text-emerald-300 ml-0.5">
                  Pausado
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-sky-400 ml-0.5"
                />
              )}
            </div>
          </div>

          {/* Bottom-Center Destination Chip */}
          <div className="absolute bottom-6 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 max-w-[92%]">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-950/92 border border-white/20 backdrop-blur-xl shadow-2xl">
              <span className="text-lg leading-none shrink-0">{flag}</span>
              <span className="text-xs sm:text-sm font-black text-white truncate">
                {reveal.destination.name}
              </span>
              <span className="hidden sm:inline text-[11px] font-bold text-slate-300 truncate">
                · {reveal.destination.city}, {reveal.destination.country}
              </span>
              {reveal.newCountryStamped && (
                <span className="geo-stamp-slam shrink-0 px-2 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[9px] font-black uppercase tracking-wider">
                  🛂 Novo!
                </span>
              )}
            </div>
          </div>

          {/* Subtle timer progress strip along top edge */}
          <div className="absolute inset-x-0 top-0 h-1 bg-white/10 z-20">
            <div
              className={`h-full transition-all duration-300 ${
                isClockPaused ? 'bg-emerald-400' : timeUrgent ? 'bg-rose-400' : 'bg-gradient-to-r from-sky-400 to-emerald-400'
              }`}
              style={{ width: `${timePct}%` }}
            />
          </div>
        </div>

        {/* 2. SCORE & TELEMETRY SHOWCASE */}
        <div
          style={{ paddingBottom: 'max(0.85rem, env(safe-area-inset-bottom, 0px))' }}
          className={`relative z-20 shrink-0 -mt-4 sm:mt-0 rounded-t-[1.75rem] sm:rounded-none bg-gradient-to-b from-slate-900/96 via-slate-950/98 to-slate-950 border-t ${tier.border} sm:border-t-0 px-3.5 pt-3.5 sm:p-5 space-y-2.5 sm:space-y-3`}
        >
          <div
            aria-hidden="true"
            className="sm:hidden pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
          />
          {/* Legend & Tier Ribbon */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className={`inline-flex items-center gap-1.5 px-3 py-0.5 sm:py-1 rounded-full border text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.18em] ${tier.badge}`}>
              <span>{tier.emoji}</span>
              <span>{tier.label}</span>
            </span>

            {momentList.map(mId => {
              const m = GEOGUESS_MOMENTS[mId]
              return (
                <span
                  key={mId}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-900/90 border border-white/15 text-[10px] font-bold text-white"
                >
                  <span>{m.emoji}</span>
                  <span>{m.label}</span>
                </span>
              )
            })}
          </div>

          {/* Score + Circular SVG Precision Gauge */}
          <div className="flex items-center justify-center gap-4 sm:gap-7">
            <div className="text-center sm:text-left">
              <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400 mb-0.5">
                Pontos desta rodada
              </div>
              <div className="flex items-baseline gap-1.5 sm:gap-2">
                <AnimatedRaceScore
                  target={rScore}
                  roundIndex={reveal.roundIndex}
                  timedOutEmpty={rTimedOutEmpty || !hasMyEntry}
                  gradient={tier.gradient}
                />
                <span className="text-xs sm:text-base font-semibold text-slate-400 tabular-nums">
                  / {maxScore.toLocaleString('pt-BR')} pts
                </span>
              </div>
            </div>

            <div className="relative w-[60px] h-[60px] sm:w-[70px] sm:h-[70px] shrink-0 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 72 72" aria-hidden="true">
                <circle
                  cx="36"
                  cy="36"
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.09)"
                  strokeWidth="6"
                />
                <motion.circle
                  cx="36"
                  cy="36"
                  r={radius}
                  fill="none"
                  stroke={tier.ring}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  initial={{ strokeDashoffset: reduceMotion ? strokeOffset : circumference }}
                  animate={{ strokeDashoffset: strokeOffset }}
                  transition={{ duration: reduceMotion ? 0.1 : 0.72, ease: [0.22, 1, 0.36, 1] }}
                  style={{ filter: `drop-shadow(0 0 8px ${tier.glow})` }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                <span className="text-sm sm:text-base font-black text-white tabular-nums">{barPct}%</span>
                <span className="text-[6.5px] sm:text-[7.5px] font-bold uppercase tracking-tight text-slate-400 mt-0.5">Precisão</span>
              </div>
            </div>
          </div>

          {/* Liquid Neon Progress Bar (GPU scaleX) */}
          <div className="max-w-xl mx-auto">
            <div className="relative h-2 sm:h-2.5 rounded-full bg-white/[0.06] border border-white/10 overflow-hidden">
              <motion.div
                initial={{ scaleX: reduceMotion ? barPct / 100 : 0 }}
                animate={{ scaleX: Math.max(0, barPct / 100) }}
                transition={{ duration: reduceMotion ? 0.1 : 0.72, ease: [0.22, 1, 0.36, 1] }}
                style={{ transformOrigin: 'left', boxShadow: `0 0 18px ${tier.glow}` }}
                className={`h-full w-full rounded-full bg-gradient-to-r ${tier.bar}`}
              />
            </div>
          </div>

          {/* Discreet Luxury 3-Column Telemetry Strip */}
          <div className="relative rounded-2xl bg-white/[0.025] border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] overflow-clip">
            <div className="grid grid-cols-3 divide-x divide-white/[0.07]">
              {/* Col 1: Distance */}
              <div className="px-2 sm:px-3.5 py-2 sm:py-2.5 flex flex-col items-center justify-center text-center gap-0.5 min-w-0">
                <div className="inline-flex items-center gap-1 text-[8.5px] sm:text-[9.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  <Target size={10} className="text-cyan-300/80 shrink-0" />
                  <span className="sm:hidden">Distância</span>
                  <span className="hidden sm:inline">Distância do Alvo</span>
                </div>
                <div
                  className={`text-sm sm:text-base font-extrabold tabular-nums leading-tight truncate max-w-full ${
                    rTimedOutEmpty || rDist === null ? 'text-rose-300' : 'text-white'
                  }`}
                >
                  {rTimedOutEmpty || rDist === null ? '—' : formatDistanceKm(rDist)}
                </div>
                <span className="text-[9.5px] sm:text-[10.5px] font-medium text-slate-400/90 truncate max-w-full">
                  {getDistanceFunTag(rDist, rTimedOutEmpty, hasMyEntry)}
                </span>
              </div>

              {/* Col 2: Live Ranking */}
              <div className="px-2 sm:px-3.5 py-2 sm:py-2.5 flex flex-col items-center justify-center text-center gap-0.5 min-w-0">
                <div className="inline-flex items-center gap-1 text-[8.5px] sm:text-[9.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  <Trophy size={10} className="text-amber-300/80 shrink-0" />
                  <span className="sm:hidden">Ranking</span>
                  <span className="hidden sm:inline">Classificação Ao Vivo</span>
                </div>
                <div className="text-sm sm:text-base font-extrabold text-emerald-300/95 tabular-nums leading-tight truncate max-w-full">
                  {totalScore.toLocaleString('pt-BR')}{' '}
                  <span className="text-[9.5px] sm:text-[10.5px] font-semibold text-slate-400">pts</span>
                </div>
                <div className="flex items-center justify-center gap-1 text-[9.5px] sm:text-[10.5px] font-medium text-slate-400/90 tabular-nums max-w-full">
                  <span className="truncate">
                    {liveRank !== null ? `#${liveRank} de ${totalParticipants}` : `${roundsCompleted} feitos`}
                  </span>
                  {rankDelta > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-emerald-300 font-bold shrink-0">
                      <TrendingUp size={9} />+{rankDelta}
                    </span>
                  )}
                </div>
              </div>

              {/* Col 3: Location & Region */}
              <div
                className="px-2 sm:px-3.5 py-2 sm:py-2.5 flex flex-col items-center justify-center text-center gap-0.5 min-w-0"
                title={`${reveal.destination.name} — ${reveal.destination.city}, ${reveal.destination.country}`}
              >
                <div className="inline-flex items-center gap-1 text-[8.5px] sm:text-[9.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  <Compass size={10} className="text-emerald-300/80 shrink-0" />
                  <span className="sm:hidden">Local</span>
                  <span className="hidden sm:inline">Local &amp; Região</span>
                </div>
                <div className="flex items-center justify-center gap-1 max-w-full min-w-0">
                  <span className="text-xs sm:text-sm leading-none shrink-0">{flag}</span>
                  <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                    {reveal.destination.city || reveal.destination.name}
                  </span>
                </div>
                <span className="text-[9.5px] sm:text-[10.5px] font-medium text-slate-400/90 truncate max-w-full">
                  {reveal.destination.continent}
                </span>
              </div>
            </div>

            {curiosityLine && (
              <div className="border-t border-white/[0.06] bg-white/[0.015] px-3 py-1.5 text-center">
                <p
                  className="text-[10px] sm:text-[11px] font-medium text-slate-400 leading-snug line-clamp-1 sm:line-clamp-2"
                  title={curiosityLine}
                >
                  {curiosityLine}
                </p>
              </div>
            )}
          </div>

          {/* Discreet Luxury Match Standings */}
          {standings.length > 0 && (
            <div className="relative rounded-2xl bg-white/[0.025] border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] overflow-clip">
              <div className="px-3 py-1.5 border-b border-white/[0.06] bg-white/[0.015] flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-[8.5px] sm:text-[9.5px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                  <Trophy size={10} className="text-amber-300/80 shrink-0" />
                  <span>Classificação da Partida</span>
                </div>
                <span className="text-[9px] font-medium text-slate-500 tabular-nums">
                  {standings.length} {standings.length === 1 ? 'jogador' : 'jogadores'}
                </span>
              </div>

              <div className="max-h-[132px] sm:max-h-[150px] overflow-y-auto overscroll-contain divide-y divide-white/[0.05]">
                {standings.map((row, idx) => {
                  const isMe = row.playerId === myPlayerId
                  const posColor =
                    idx === 0
                      ? 'text-amber-300'
                      : idx === 1
                        ? 'text-slate-200'
                        : idx === 2
                          ? 'text-amber-500/90'
                          : 'text-slate-500'
                  const scoreColor = isMe
                    ? 'text-cyan-200'
                    : idx === 0
                      ? 'text-amber-200'
                      : 'text-emerald-300/90'

                  return (
                    <div
                      key={row.playerId}
                      className={`px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] transition-colors ${
                        isMe
                          ? 'bg-cyan-400/[0.11] text-white'
                          : row.hasLeft
                            ? 'text-slate-500 opacity-60'
                            : 'text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-5 shrink-0 font-black tabular-nums text-[10.5px] ${posColor}`}>
                          {idx + 1}º
                        </span>
                        <span className={`truncate ${isMe ? 'font-bold text-white' : 'font-medium text-slate-200'}`}>
                          {row.isBot ? '🤖 ' : ''}
                          {row.playerName}
                        </span>
                        {isMe && (
                          <span className="shrink-0 px-1.5 py-px rounded-full bg-cyan-400/15 border border-cyan-300/35 text-[8.5px] font-bold uppercase tracking-wider text-cyan-200">
                            Você
                          </span>
                        )}
                        {row.hasLeft && (
                          <span className="shrink-0 text-[8.5px] font-semibold uppercase tracking-wider text-slate-500">
                            saiu
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 tabular-nums">
                        {typeof row.roundsCompleted === 'number' && (
                          <span
                            className="px-1.5 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[9.5px] font-semibold text-slate-300 whitespace-nowrap"
                            title={`${row.roundsCompleted} ${row.roundsCompleted === 1 ? 'rodada completada' : 'rodadas completadas'}`}
                          >
                            {row.roundsCompleted} {row.roundsCompleted === 1 ? 'rodada' : 'rodadas'}
                          </span>
                        )}
                        <span className={`font-extrabold text-[11px] ${scoreColor}`}>
                          {Number(row.totalScore || 0).toLocaleString('pt-BR')}{' '}
                          <span className="text-[9px] font-semibold text-slate-400">pts</span>
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* 3. ACTION BAR */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-0.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.03] border border-white/[0.08] text-[10.5px] font-semibold">
              {nextStageReady ? (
                <>
                  <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                  <span className="text-emerald-200">Próximo destino pronto!</span>
                </>
              ) : (
                <>
                  <Loader2 size={13} className="animate-spin text-cyan-300 shrink-0" />
                  <span className="text-cyan-200">Carregando próximo 360°...</span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={onContinue}
              className="play-power-sheen w-full sm:w-auto min-h-[44px] px-7 py-2.5 sm:py-3 rounded-xl bg-gradient-to-r from-sky-400 via-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-[0_10px_28px_-10px_rgba(14,165,233,0.6)] transition hover:-translate-y-0.5 active:scale-[0.98]"
            >
              <span>⚡ Próximo Destino</span>
              <ArrowRight size={16} />
              <span className="hidden sm:inline text-[10px] opacity-75 font-bold">(Espaço)</span>
            </button>
          </div>
        </div>
      </motion.div>

      {/* Inline Photo Preview Modal */}
      {photoPreviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setPhotoPreviewOpen(false)}
        >
          <div
            className="relative w-full max-w-4xl h-[68dvh] rounded-3xl overflow-hidden border border-white/20 shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <GeoDestinationStage
              mediaToken={reveal.destination.mediaToken}
              hasSecondaryImage={false}
              hasHistoricalImage={Boolean(reveal.destination.hasHistoricalImage)}
              historicalYear={reveal.destination.historicalYear ?? null}
              eventId={reveal.eventId}
              isMysteryZoom={false}
              isHistoricalMode={false}
              isAerialMode={false}
              superZoomUnlocked
              isRevealed
              elapsedRatio={1}
              className="w-full h-full"
            />
            <button
              type="button"
              onClick={() => setPhotoPreviewOpen(false)}
              className="absolute top-3 right-3 z-20 w-9 h-9 rounded-full bg-slate-950/90 hover:bg-slate-900 border border-white/20 text-white flex items-center justify-center cursor-pointer"
              aria-label="Fechar foto"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}
    </motion.div>
  )
}
