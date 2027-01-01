'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Loader2,
  MapPin,
  RotateCcw,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react'
import { GeoInteractiveMap } from '@/components/impacto-play/geoguess/GeoInteractiveMap'
import { GeoEducationalCard } from '@/components/impacto-play/geoguess/GeoEducationalCard'
import { formatDistanceKm } from '@/lib/impacto-play/geoguess/scoring'
import {
  GEOGUESS_EVENTS,
  GEOGUESS_MOMENTS,
  countryCodeToFlagEmoji,
  type GeoMapProvider,
  type GeoMomentId,
  type GeoRoundParticipantReveal,
  type GeoRoundReveal,
} from '@/lib/impacto-play/geoguess/types'
import { getGeoEventScoreMultiplier } from '@/lib/impacto-play/geoguess/geoEffectsConfig'

interface RoundHistoryItem {
  roundIndex: number
  completed: boolean
  roundScore: number
  timedOut: boolean
  maxScore: number
}

export interface GeoRoundResultStageProps {
  room: any
  rc: any
  reveal: GeoRoundReveal
  myPlayerId: string
  myRevealEntry: GeoRoundParticipantReveal | null
  animatedRoundScore?: number
  myScore: number
  roundHistory: RoundHistoryItem[]
  mapProvider: GeoMapProvider
  canUseSecondChance: boolean
  isSpectator: boolean
  isMatchFinished: boolean
  advancingNextRound: boolean
  activeMoments: GeoMomentId[]
  canAdvanceRound?: boolean
  nextRoundReady?: {
    roundIndex: number
    readyCount: number
    totalExpected: number
    myReady: boolean
    players: Array<{
      playerId: string
      playerName: string
      avatarUrl?: string | null
      ready: boolean
    }>
  } | null
  isEliminatedInSurvival?: boolean
  hasLeftMatch?: boolean
  leavingRoom?: boolean
  isBotOnlyRemaining?: boolean
  fastForwardingBots?: boolean
  onFastForwardBots?: () => void
  onLeaveAfterElimination?: () => void
  onStaySpectating?: () => void
  onEnterSurvivalWait?: () => void
  onBackToLobby: () => void
  onOpenReviewPhoto: () => void
  onUseSecondChance: () => void
  onContinue: () => void
}

interface ResultTier {
  emoji: string
  badge: string
  headline: string
  subline: string
  scoreGradient: string
  barGradient: string
  glowColor: string
  ringColor: string
  borderClass: string
  badgeClass: string
  auroraClass: string
  celebrate: boolean
}

function resolveResultTier(
  barPct: number,
  distanceKm: number | null,
  timedOutEmpty: boolean,
  hasEntry: boolean
): ResultTier {
  if (!hasEntry) {
    return {
      emoji: '👀',
      badge: 'RODADA REVELADA',
      headline: 'Destino descoberto!',
      subline: 'Confira a localização exata no mapa e o resultado dos participantes.',
      scoreGradient: 'from-cyan-200 via-sky-300 to-slate-200',
      barGradient: 'from-cyan-500/70 to-slate-500/70',
      glowColor: 'rgba(34,211,238,0.35)',
      ringColor: '#22d3ee',
      borderClass: 'border-cyan-400/35',
      badgeClass: 'bg-cyan-500/20 border-cyan-400/45 text-cyan-100',
      auroraClass: 'bg-cyan-500/16',
      celebrate: false,
    }
  }
  if (timedOutEmpty) {
    return {
      emoji: '⏱️',
      badge: 'TEMPO ESGOTADO',
      headline: 'O relógio venceu essa!',
      subline: 'Nenhum pin foi marcado nesta rodada — na próxima vai voar!',
      scoreGradient: 'from-rose-300 via-rose-400 to-orange-400',
      barGradient: 'from-rose-500/80 to-orange-500/70',
      glowColor: 'rgba(244,63,94,0.45)',
      ringColor: '#fb7185',
      borderClass: 'border-rose-400/35',
      badgeClass: 'bg-rose-500/20 border-rose-400/50 text-rose-100',
      auroraClass: 'bg-rose-500/20',
      celebrate: false,
    }
  }
  if (barPct >= 96 || (distanceKm !== null && distanceKm <= 15 && barPct >= 80)) {
    return {
      emoji: '🎯',
      badge: 'NA MOSCA!',
      headline: 'PRECISÃO LENDÁRIA!',
      subline: 'Você praticamente estacionou no endereço exato!',
      scoreGradient: 'from-yellow-200 via-amber-300 to-emerald-300',
      barGradient: 'from-emerald-400 via-yellow-300 to-amber-400',
      glowColor: 'rgba(250,204,21,0.55)',
      ringColor: '#facc15',
      borderClass: 'border-amber-400/45',
      badgeClass: 'bg-amber-400/20 border-amber-300/60 text-amber-100',
      auroraClass: 'bg-amber-400/22',
      celebrate: true,
    }
  }
  if (barPct >= 82) {
    return {
      emoji: '⚡',
      badge: 'PALPITE INCRÍVEL!',
      headline: 'Olhar de águia!',
      subline: 'Leitura geográfica digna de grande explorador!',
      scoreGradient: 'from-emerald-200 via-cyan-200 to-fuchsia-300',
      barGradient: 'from-emerald-400 via-cyan-300 to-fuchsia-400',
      glowColor: 'rgba(52,211,153,0.52)',
      ringColor: '#34d399',
      borderClass: 'border-emerald-400/45',
      badgeClass: 'bg-emerald-500/20 border-emerald-300/60 text-emerald-100',
      auroraClass: 'bg-emerald-400/22',
      celebrate: true,
    }
  }
  if (barPct >= 60) {
    return {
      emoji: '🧭',
      badge: 'MANDOU MUITO BEM!',
      headline: 'Rota certeira!',
      subline: 'Você acertou a região e somou uma bela pontuação!',
      scoreGradient: 'from-cyan-200 via-sky-300 to-emerald-300',
      barGradient: 'from-cyan-400 via-sky-400 to-emerald-400',
      glowColor: 'rgba(34,211,238,0.45)',
      ringColor: '#22d3ee',
      borderClass: 'border-cyan-400/40',
      badgeClass: 'bg-cyan-500/20 border-cyan-300/55 text-cyan-100',
      auroraClass: 'bg-cyan-400/20',
      celebrate: false,
    }
  }
  if (barPct >= 30) {
    return {
      emoji: '🌍',
      badge: 'BOA EXPLORAÇÃO!',
      headline: 'Expedição em andamento!',
      subline: 'Cada pista conta — use os detalhes abaixo para a próxima!',
      scoreGradient: 'from-indigo-200 via-violet-300 to-cyan-200',
      barGradient: 'from-indigo-400 via-violet-400 to-cyan-400',
      glowColor: 'rgba(129,140,248,0.45)',
      ringColor: '#818cf8',
      borderClass: 'border-indigo-400/35',
      badgeClass: 'bg-indigo-500/20 border-indigo-400/50 text-indigo-100',
      auroraClass: 'bg-indigo-500/20',
      celebrate: false,
    }
  }
  return {
    emoji: '🗺️',
    badge: 'QUASE LÁ!',
    headline: 'Próxima você crava!',
    subline: 'O planeta é gigante — descubra onde estávamos e vire o jogo!',
    scoreGradient: 'from-orange-200 via-amber-300 to-rose-300',
    barGradient: 'from-orange-400 via-amber-400 to-rose-400',
    glowColor: 'rgba(251,146,60,0.42)',
    ringColor: '#fb923c',
    borderClass: 'border-orange-400/35',
    badgeClass: 'bg-orange-500/20 border-orange-400/50 text-orange-100',
    auroraClass: 'bg-orange-500/18',
    celebrate: false,
  }
}

function getDistanceFunTag(
  distanceKm: number | null,
  timedOutEmpty: boolean,
  hasEntry: boolean
): string {
  if (!hasEntry) return 'Modo observador'
  if (timedOutEmpty || distanceKm === null) return 'Sem marcação'
  if (distanceKm < 5) return 'No quarteirão!'
  if (distanceKm < 25) return 'A um pulo!'
  if (distanceKm < 80) return 'Colado no alvo!'
  if (distanceKm < 250) return 'Na mesma região!'
  if (distanceKm < 700) return 'Quase lá!'
  if (distanceKm < 1800) return 'Mesmo continente!'
  if (distanceKm < 4500) return 'Longa viagem!'
  return 'Outro lado do globo!'
}

const CELEBRATION_SPARKS = [
  { id: 0, left: '10%', bottom: '18%', delay: '0s', tx: '-18px', ty: '-68px', color: 'bg-amber-300' },
  { id: 1, left: '22%', bottom: '12%', delay: '0.35s', tx: '14px', ty: '-82px', color: 'bg-emerald-300' },
  { id: 2, left: '38%', bottom: '10%', delay: '0.7s', tx: '-10px', ty: '-74px', color: 'bg-cyan-300' },
  { id: 3, left: '62%', bottom: '10%', delay: '0.2s', tx: '16px', ty: '-78px', color: 'bg-fuchsia-300' },
  { id: 4, left: '78%', bottom: '14%', delay: '0.55s', tx: '-14px', ty: '-70px', color: 'bg-yellow-200' },
  { id: 5, left: '90%', bottom: '20%', delay: '0.9s', tx: '18px', ty: '-64px', color: 'bg-emerald-300' },
]

const AnimatedRoundScore: React.FC<{
  target: number
  roundIndex: number
  timedOutEmpty: boolean
  scoreGradient: string
}> = React.memo(({ target, roundIndex, timedOutEmpty, scoreGradient }) => {
  const reduceMotion = useReducedMotion()
  const [display, setDisplay] = useState(0)

  useEffect(() => {
    if (timedOutEmpty || target === 0 || reduceMotion) {
      setDisplay(timedOutEmpty ? 0 : target)
      return
    }
    const duration = 820
    const start = performance.now()
    let raf = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplay(Math.round(target * eased))
      if (t < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, roundIndex, timedOutEmpty, reduceMotion])

  return (
    <span
      className={`text-3xl sm:text-5xl font-black play-display tabular-nums tracking-tight bg-gradient-to-r ${scoreGradient} bg-clip-text text-transparent leading-none`}
    >
      {timedOutEmpty ? '0' : `+${display.toLocaleString('pt-BR')}`}
    </span>
  )
})

const NOOP_SELECT_PIN = () => {}

export const GeoRoundResultStage: React.FC<GeoRoundResultStageProps> = ({
  room,
  rc,
  reveal,
  myPlayerId,
  myRevealEntry,
  myScore,
  roundHistory,
  mapProvider,
  canUseSecondChance,
  isSpectator,
  isMatchFinished,
  advancingNextRound,
  activeMoments,
  canAdvanceRound = true,
  nextRoundReady = null,
  isEliminatedInSurvival = false,
  hasLeftMatch = false,
  leavingRoom = false,
  isBotOnlyRemaining = false,
  fastForwardingBots = false,
  onFastForwardBots,
  onLeaveAfterElimination,
  onStaySpectating,
  onEnterSurvivalWait,
  onBackToLobby,
  onOpenReviewPhoto,
  onUseSecondChance,
  onContinue,
}) => {
  const reduceMotion = useReducedMotion()
  const revealTargetObj = useMemo(
    () => ({
      lat: reveal.destination.lat,
      lng: reveal.destination.lng,
      name: reveal.destination.name,
    }),
    [reveal.destination.lat, reveal.destination.lng, reveal.destination.name]
  )
  const revealParticipantsList = useMemo(
    () => reveal.participants || [],
    [reveal.participants]
  )
  const hasMyEntry = Boolean(myRevealEntry)
  const rScore = myRevealEntry?.roundScore ?? 0
  const rTimedOutEmpty = Boolean(
    myRevealEntry?.timedOut && (myRevealEntry.lat === null || myRevealEntry.lng === null)
  )
  const hasValidDistance = Boolean(
    myRevealEntry &&
      !rTimedOutEmpty &&
      myRevealEntry.lat !== null &&
      myRevealEntry.lng !== null &&
      Number.isFinite(myRevealEntry.distanceKm)
  )
  const rDist = hasValidDistance ? myRevealEntry!.distanceKm : null
  const roundMult = getGeoEventScoreMultiplier(reveal.eventId, room?.eventEffects)
  const currentRoundMax =
    roundMult > 1
      ? Math.round(5000 * roundMult)
      : roundHistory[reveal.roundIndex]?.maxScore || 5000
  const barPct = Math.min(100, Math.round((rScore / Math.max(1, currentRoundMax)) * 100))
  const tier = resolveResultTier(barPct, rDist, rTimedOutEmpty, hasMyEntry)
  const flag = countryCodeToFlagEmoji(reveal.destination.countryCode)
  const funDistanceTag = getDistanceFunTag(rDist, rTimedOutEmpty, hasMyEntry)

  const showReadyCounter = Boolean(
    !isMatchFinished && nextRoundReady && nextRoundReady.totalExpected > 1
  )
  const readyCount = nextRoundReady?.readyCount ?? 0
  const totalExpected = nextRoundReady?.totalExpected ?? 0
  const myReady = Boolean(nextRoundReady?.myReady)
  const waitingNames = useMemo(
    () =>
      (nextRoundReady?.players || [])
        .filter(p => !p.ready)
        .map(p => String(p.playerName || 'Jogador').split(' ')[0]),
    [nextRoundReady?.players]
  )

  // Combine reveal.myMoments and activeMoments uniquely for the holographic ribbon
  const momentIds = Array.from(
    new Set([...(reveal.myMoments || []), ...(activeMoments || [])])
  ).filter(id => Boolean(GEOGUESS_MOMENTS[id]))

  // Circular SVG accuracy gauge math
  const radius = 34
  const circumference = 2 * Math.PI * radius
  const strokeOffset = circumference * (1 - barPct / 100)

  return (
    <div className="min-h-[100dvh] flex flex-col bg-slate-950 pb-10">
      {/* 1. TOP HERO REVEAL MAP */}
      <div className="relative w-full h-[36dvh] sm:h-[46dvh] min-h-[230px] sm:min-h-[300px] max-h-[470px]">
        <GeoInteractiveMap
          key={`reveal-map-${room.id}-${reveal.roundIndex}`}
          mapScope={rc?.mapScope || 'world'}
          provider={mapProvider}
          selectedPin={null}
          onSelectPin={NOOP_SELECT_PIN}
          disabled
          myPlayerId={myPlayerId}
          revealTarget={revealTargetObj}
          revealParticipants={revealParticipantsList}
          className="w-full h-full rounded-none border-x-0 border-t-0 border-b-0"
        />

        {/* Smooth cinematic gradient dissolve into the showcase below */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-b from-transparent via-slate-950/45 to-slate-950 z-10"
        />

        {/* Top-left back + review photo */}
        <div
          style={{ top: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}
          className="absolute left-3 z-20 flex items-center gap-2"
        >
          <button
            type="button"
            onClick={onBackToLobby}
            className="w-10 h-10 rounded-2xl bg-slate-950/85 hover:bg-slate-900 border border-white/15 text-white flex items-center justify-center shadow-xl backdrop-blur-md cursor-pointer transition"
            aria-label="Sair da partida"
          >
            <ArrowLeft size={16} />
          </button>
          <button
            type="button"
            onClick={onOpenReviewPhoto}
            className="min-h-[40px] px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-2xl bg-slate-950/85 hover:bg-slate-900 border border-cyan-400/40 text-cyan-200 text-xs font-black inline-flex items-center gap-1.5 shadow-xl cursor-pointer backdrop-blur-md transition"
          >
            <Camera size={14} /> <span className="sm:hidden">Foto</span><span className="hidden sm:inline">Rever Foto</span>
          </button>
        </div>

        {/* Top-right compact scoreboard */}
        <div
          style={{ top: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}
          className="absolute right-3 z-20 px-3 sm:px-4 py-1.5 sm:py-2 rounded-2xl bg-slate-950/85 border border-white/15 shadow-xl backdrop-blur-md flex items-center gap-2.5 sm:gap-3.5 text-xs"
        >
          <div className="text-right">
            <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">Rodada</div>
            <div className="font-black text-white tabular-nums">
              {room.unlimitedRounds ? `${reveal.roundIndex + 1}∞` : `${reveal.roundIndex + 1}/${room.roundCount}`}
            </div>
          </div>
          <div className="w-px h-6 bg-white/15" />
          <div className="text-right">
            <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">Total</div>
            <div className="font-black text-emerald-300 tabular-nums">
              {myScore.toLocaleString('pt-BR')}
            </div>
          </div>
        </div>

        {/* Bottom-center sleek floating destination chip (keeps map pins unobstructed) */}
        <motion.div
          initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0.1 : 0.4 }}
          className="absolute bottom-8 left-1/2 -translate-x-1/2 z-20 max-w-[92vw]"
        >
          <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-slate-950/88 border border-white/20 backdrop-blur-xl shadow-2xl">
            <span className="text-xl leading-none shrink-0">{flag}</span>
            <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2 min-w-0">
              <span className="text-xs sm:text-sm font-black text-white truncate">
                {reveal.destination.name}
              </span>
              <span className="text-[10px] sm:text-[11px] font-bold text-slate-300 truncate">
                <span className="hidden sm:inline">· </span>{reveal.destination.city}, {reveal.destination.country}
              </span>
            </div>
            {reveal.newCountryStamped && (
              <span className="geo-stamp-slam shrink-0 px-2 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[9px] font-black uppercase tracking-wider shadow-lg">
                🛂 Novo Carimbo!
              </span>
            )}
          </div>
        </motion.div>
      </div>

      {/* 2. CENTERPIECE CINEMATIC SCORE SHOWCASE CARD */}
      <section className="relative z-20 -mt-6 max-w-2xl sm:max-w-3xl w-full mx-auto px-3 sm:px-5">
        <motion.div
          initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: reduceMotion ? 0.12 : 0.45, ease: [0.22, 1, 0.36, 1] }}
          className={`relative rounded-[1.6rem] sm:rounded-[1.85rem] bg-gradient-to-b from-slate-900/94 via-slate-950/96 to-slate-950/98 border ${tier.borderClass} p-3.5 sm:p-5 shadow-2xl overflow-hidden backdrop-blur-2xl`}
          style={{ boxShadow: `0 18px 48px -16px rgba(0,0,0,0.85), 0 0 36px -18px ${tier.glowColor}` }}
        >
          {/* Tier Aurora Glow */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-[420px] h-[160px] rounded-full blur-3xl opacity-60 ${tier.auroraClass}`}
          />

          {/* Subtle top specular hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
          />

          {/* Celebratory Floating Sparkles for high scores */}
          {tier.celebrate && !reduceMotion && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              {CELEBRATION_SPARKS.map(sp => (
                <span
                  key={sp.id}
                  className={`geo-float-spark absolute w-2 h-2 rounded-full ${sp.color} opacity-80`}
                  style={
                    {
                      left: sp.left,
                      bottom: sp.bottom,
                      animationDelay: sp.delay,
                      '--tx': sp.tx,
                      '--ty': sp.ty,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          )}

          <div className="relative z-10 space-y-3 sm:space-y-3.5">
            {/* Verdict Ribbon + Unlocked Moments */}
            <div className="flex flex-col items-center text-center gap-1.5">
              <motion.div
                initial={reduceMotion ? { opacity: 1 } : { scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: reduceMotion ? 0.1 : 0.35, ease: [0.22, 1, 0.36, 1] }}
                className={`inline-flex items-center gap-1.5 px-3 py-0.5 sm:py-1 rounded-full border text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.18em] shadow-md ${tier.badgeClass}`}
              >
                <span className="text-xs sm:text-sm leading-none">{tier.emoji}</span>
                <span>{tier.badge}</span>
              </motion.div>

              <div className="space-y-0.5">
                <h2 className="text-base sm:text-xl font-black text-white play-display tracking-tight leading-snug">
                  {tier.headline}
                </h2>
                <p className="text-[11px] sm:text-xs font-medium text-slate-400 leading-snug">{tier.subline}</p>
              </div>

              {momentIds.length > 0 || reveal.eventId ? (
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                  {reveal.eventId && GEOGUESS_EVENTS[reveal.eventId] && (
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-black shadow-lg ${
                        reveal.eventId === 'pontos_dobrados' || reveal.eventId === 'chefao_geografico'
                          ? 'bg-amber-500/25 border-amber-300/70 text-amber-100 shadow-[0_0_20px_rgba(245,158,11,0.45)]'
                          : GEOGUESS_EVENTS[reveal.eventId].badgeClass
                      }`}
                    >
                      <span>{GEOGUESS_EVENTS[reveal.eventId].emoji}</span>
                      <span>
                        {reveal.eventId === 'pontos_dobrados'
                          ? `Pontos Dobrados (${String(roundMult).replace('.', ',')}×)`
                          : GEOGUESS_EVENTS[reveal.eventId].name}
                      </span>
                    </span>
                  )}

                  {reveal.eventId === 'chefao_geografico' && (() => {
                    const valid = (reveal.participants || []).filter(
                      p => !p.timedOut && p.lat !== null && p.lng !== null && Number.isFinite(p.distanceKm)
                    )
                    if (valid.length === 0) return null
                    const bossWinner = [...valid].sort((a, b) => a.distanceKm - b.distanceKm)[0]
                    return (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500/30 to-yellow-400/25 border border-yellow-300/70 text-[10px] font-black text-yellow-100 shadow-lg">
                        👑 Mais Perto do Chefão: {bossWinner.playerName.split(' ')[0]} ({formatDistanceKm(bossWinner.distanceKm)})
                      </span>
                    )
                  })()}

                  {momentIds.map((mId, idx) => {
                    const m = GEOGUESS_MOMENTS[mId]
                    if (!m) return null
                    return (
                      <motion.span
                        key={mId}
                        initial={reduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.72, y: 8 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{
                          delay: reduceMotion ? 0 : 0.08 * idx,
                          type: 'spring',
                          stiffness: 280,
                          damping: 20,
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-950/85 border border-white/20 text-[10px] font-black text-white shadow-lg"
                        style={{ boxShadow: `0 0 18px -4px ${m.glow}` }}
                      >
                        <span>{m.emoji}</span>
                        <span
                          className={`bg-gradient-to-r ${m.gradient} bg-clip-text text-transparent tracking-wide`}
                        >
                          {m.label}
                        </span>
                      </motion.span>
                    )
                  })}
                </div>
              ) : null}
            </div>

            {/* Main Score Hero Row + Circular SVG Accuracy Gauge */}
            <div className="flex flex-row items-center justify-center gap-4 sm:gap-7">
              <div className="text-left">
                <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400 mb-0.5">
                  Pontuação da Rodada {reveal.roundIndex + 1}
                </div>
                <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2">
                  <AnimatedRoundScore
                    target={rScore}
                    roundIndex={reveal.roundIndex}
                    timedOutEmpty={rTimedOutEmpty || !hasMyEntry}
                    scoreGradient={tier.scoreGradient}
                  />
                  <span className="text-xs sm:text-base font-semibold text-slate-400 tabular-nums">
                    / {currentRoundMax.toLocaleString('pt-BR')} pts
                  </span>
                </div>
              </div>

              {/* Circular SVG Accuracy Gauge */}
              <div className="relative w-14 h-14 sm:w-[70px] sm:h-[70px] shrink-0 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 84 84" aria-hidden="true">
                  <circle
                    cx="42"
                    cy="42"
                    r={radius}
                    fill="none"
                    stroke="rgba(255,255,255,0.09)"
                    strokeWidth="6"
                  />
                  <motion.circle
                    cx="42"
                    cy="42"
                    r={radius}
                    fill="none"
                    stroke={tier.ringColor}
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    initial={{ strokeDashoffset: reduceMotion ? strokeOffset : circumference }}
                    animate={{ strokeDashoffset: strokeOffset }}
                    transition={{ duration: reduceMotion ? 0.1 : 0.9, ease: [0.22, 1, 0.36, 1] }}
                    style={{ filter: `drop-shadow(0 0 8px ${tier.glowColor})` }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                  <span className="text-sm sm:text-base font-black text-white tabular-nums">{barPct}%</span>
                  <span className="text-[7.5px] sm:text-[8.5px] font-bold uppercase tracking-wider text-slate-400 mt-0.5">
                    Precisão
                  </span>
                </div>
              </div>
            </div>

            {/* Ultra-Modern Liquid Neon Progress Bar */}
            <div className="max-w-xl mx-auto space-y-1">
              <div className="relative h-2 sm:h-2.5 rounded-full bg-white/[0.06] border border-white/10 overflow-hidden shadow-inner">
                {/* Milestone ticks */}
                <span aria-hidden="true" className="absolute top-0 bottom-0 left-1/4 w-px bg-white/15 z-10" />
                <span aria-hidden="true" className="absolute top-0 bottom-0 left-1/2 w-px bg-white/15 z-10" />
                <span aria-hidden="true" className="absolute top-0 bottom-0 left-3/4 w-px bg-white/15 z-10" />

                <motion.div
                  initial={{ scaleX: reduceMotion ? barPct / 100 : 0 }}
                  animate={{ scaleX: barPct / 100 }}
                  transition={{ duration: reduceMotion ? 0.1 : 0.9, ease: [0.22, 1, 0.36, 1] }}
                  className={`relative h-full w-full origin-left rounded-full bg-gradient-to-r ${tier.barGradient} overflow-hidden`}
                  style={{ boxShadow: `0 0 20px ${tier.glowColor}` }}
                >
                  {!reduceMotion && (
                    <span
                      aria-hidden="true"
                      className="geo-beam-sweep absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/70 to-transparent"
                    />
                  )}
                  {barPct > 3 && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white shadow-[0_0_10px_#ffffff]"
                    />
                  )}
                </motion.div>
              </div>
              <div className="flex justify-between text-[8.5px] font-semibold text-slate-500/90 tabular-nums px-0.5">
                <span>0</span>
                <span>25%</span>
                <span>50%</span>
                <span>75%</span>
                <span>{currentRoundMax.toLocaleString('pt-BR')}</span>
              </div>
            </div>

            {/* Discreet Luxury 3-Column Telemetry Strip */}
            <div className="relative rounded-2xl bg-white/[0.025] border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] overflow-clip">
              <div className="grid grid-cols-3 divide-x divide-white/[0.07]">
                {/* Col 1: Distance from Target */}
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
                    {funDistanceTag}
                  </span>
                </div>

                {/* Col 2: Revealed Location */}
                <div
                  className="px-2 sm:px-3.5 py-2 sm:py-2.5 flex flex-col items-center justify-center text-center gap-0.5 min-w-0"
                  title={`${reveal.destination.name} — ${reveal.destination.city}, ${reveal.destination.country}`}
                >
                  <div className="inline-flex items-center gap-1 text-[8.5px] sm:text-[9.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                    <MapPin size={10} className="text-emerald-300/80 shrink-0" />
                    <span className="sm:hidden">Local</span>
                    <span className="hidden sm:inline">Local Revelado</span>
                  </div>
                  <div className="flex items-center justify-center gap-1 max-w-full min-w-0">
                    <span className="text-xs sm:text-sm leading-none shrink-0">{flag}</span>
                    <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                      {reveal.destination.name}
                    </span>
                  </div>
                  <div className="flex items-center justify-center gap-1 max-w-full text-[9.5px] sm:text-[10.5px] font-medium text-slate-400/90">
                    <span className="truncate">
                      <span className="sm:hidden">{reveal.destination.continent}</span>
                      <span className="hidden sm:inline">
                        {reveal.destination.city} · {reveal.destination.continent}
                      </span>
                    </span>
                    {reveal.continentCompleted && (
                      <span className="shrink-0 text-amber-300 font-bold" title="Continente conquistado!">
                        👑
                      </span>
                    )}
                  </div>
                </div>

                {/* Col 3: Expedition & Rounds */}
                <div className="px-2 sm:px-3.5 py-2 sm:py-2.5 flex flex-col items-center justify-center text-center gap-0.5 min-w-0">
                  <div className="inline-flex items-center gap-1 text-[8.5px] sm:text-[9.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                    <Sparkles size={10} className="text-amber-300/80 shrink-0" />
                    <span className="sm:hidden">Expedição</span>
                    <span className="hidden sm:inline">Expedição &amp; Rodadas</span>
                  </div>
                  <div className="text-sm sm:text-base font-extrabold text-emerald-300/95 tabular-nums leading-tight truncate max-w-full">
                    {myScore.toLocaleString('pt-BR')}{' '}
                    <span className="text-[9.5px] sm:text-[10.5px] font-semibold text-slate-400">pts</span>
                  </div>
                  {roundHistory.length <= 1 ? (
                    <span className="text-[9.5px] sm:text-[10.5px] font-semibold text-cyan-200/85 tabular-nums truncate max-w-full">
                      R{(roundHistory[0]?.roundIndex ?? reveal.roundIndex) + 1}:{' '}
                      {(roundHistory[0]?.completed
                        ? roundHistory[0].roundScore
                        : myRevealEntry?.roundScore ?? 0
                      ).toLocaleString('pt-BR')}
                    </span>
                  ) : (
                    <span className="text-[9.5px] sm:text-[10.5px] font-medium text-slate-400/90 tabular-nums truncate max-w-full">
                      {room.unlimitedRounds
                        ? `Rodada ${reveal.roundIndex + 1}`
                        : `Rodada ${reveal.roundIndex + 1}/${room.roundCount}`}
                    </span>
                  )}
                </div>
              </div>

              {roundHistory.length > 1 && (
                <div className="border-t border-white/[0.06] bg-white/[0.015] px-2.5 py-1.5 flex items-center justify-center flex-wrap gap-1">
                  {roundHistory.map(rh => (
                    <span
                      key={rh.roundIndex}
                      className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums border ${
                        rh.roundIndex === reveal.roundIndex
                          ? 'bg-cyan-500/20 border-cyan-300/70 text-cyan-100'
                          : rh.completed
                            ? rh.timedOut
                              ? 'bg-rose-500/12 border-rose-400/35 text-rose-200'
                              : 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200'
                            : 'bg-white/[0.04] border-white/10 text-slate-500'
                      }`}
                    >
                      R{rh.roundIndex + 1}:{' '}
                      {rh.completed
                        ? rh.roundScore.toLocaleString('pt-BR')
                        : rh.roundIndex === reveal.roundIndex && myRevealEntry
                          ? myRevealEntry.roundScore.toLocaleString('pt-BR')
                          : '—'}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Survival elimination / Team X×X scoreboard banners */}
            {room.mode === 'sobrevivencia' && (() => {
              const elim = (reveal.participants || []).filter(p => p.eliminated)
              const iAmEliminated = Boolean(myRevealEntry?.eliminated || isEliminatedInSurvival)
              const aliveLeft = room.aliveTotalCount ?? (reveal.participants || []).filter(p => !p.eliminated).length
              const isSurvivalWinner = hasMyEntry && !iAmEliminated && (isMatchFinished || aliveLeft <= 1)
              const remainingText = aliveLeft === 1 ? 'Resta 1 na arena.' : `Restam ${aliveLeft} na arena.`
              return (
                <div className={`rounded-xl px-3.5 py-2.5 border text-center space-y-2 ${
                  iAmEliminated
                    ? 'geo-elim-shake bg-rose-950/50 border-rose-400/50 text-rose-100'
                    : isSurvivalWinner
                      ? 'bg-gradient-to-r from-amber-500/20 via-yellow-400/15 to-emerald-500/20 border-amber-300/60 text-amber-100 shadow-[0_0_24px_-8px_rgba(250,204,21,0.55)]'
                      : 'bg-orange-950/30 border-orange-400/30 text-orange-100'
                }`}>
                  <div className="space-y-0.5">
                    <div className="text-[11px] sm:text-xs font-bold">
                      {isSurvivalWinner
                        ? '👑 VITÓRIA NA ARENA! Você é o último sobrevivente e campeão!'
                        : !hasMyEntry && !iAmEliminated
                          ? `🔥 Rodada concluída! ${remainingText}`
                          : iAmEliminated
                            ? isMatchFinished
                              ? '💀 Você foi eliminado e a partida chegou ao fim!'
                              : isBotOnlyRemaining
                                ? `💀 Você foi eliminado! A disputa continua com ${aliveLeft} bots sobreviventes.`
                                : `💀 Você foi eliminado! ${remainingText}`
                            : `🔥 Você sobreviveu! ${remainingText}`}
                    </div>
                    {elim.length > 0 && (
                      <div className="text-[10px] opacity-85">
                        {isSurvivalWinner ? 'Último(s) eliminado(s):' : 'Eliminado(s):'}{' '}
                        <strong>{elim.map(e => e.playerName).join(', ')}</strong>
                      </div>
                    )}
                  </div>
                  {iAmEliminated && !isMatchFinished && (
                    hasLeftMatch ? (
                      <div className="text-[10px] font-bold text-amber-200/95">
                        👁️ Assistindo ao vivo • Sua pontuação está congelada até o encerramento
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2 pt-0.5">
                        {onEnterSurvivalWait ? (
                          <button
                            type="button"
                            onClick={onEnterSurvivalWait}
                            className="px-3.5 py-2 rounded-xl bg-orange-500/25 hover:bg-orange-500/40 border border-orange-300/60 text-orange-100 text-[11px] font-black cursor-pointer transition"
                          >
                            {isBotOnlyRemaining
                              ? `👀 Acompanhar Disputa Final (${aliveLeft} vivos)`
                              : `⏳ Aguardar Resultado Final (${room.survivalFinishedCount ?? 1}/${room.survivalTotalCount ?? 2})`}
                          </button>
                        ) : onStaySpectating ? (
                          <button
                            type="button"
                            onClick={onStaySpectating}
                            className="px-3.5 py-2 rounded-xl bg-cyan-500/22 hover:bg-cyan-500/35 border border-cyan-300/50 text-cyan-100 text-[11px] font-black cursor-pointer transition"
                          >
                            👁️ Continuar Assistindo até o Final
                          </button>
                        ) : null}
                        {isBotOnlyRemaining && onFastForwardBots && (
                          <button
                            type="button"
                            disabled={fastForwardingBots}
                            onClick={onFastForwardBots}
                            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 text-[11px] font-black cursor-pointer transition disabled:opacity-60"
                          >
                            {fastForwardingBots ? 'Simulando...' : '⚡ Ver Resultado Final Agora'}
                          </button>
                        )}
                        {onLeaveAfterElimination && (
                          <button
                            type="button"
                            disabled={leavingRoom || fastForwardingBots}
                            onClick={onLeaveAfterElimination}
                            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/18 border border-white/25 text-white text-[11px] font-black cursor-pointer transition disabled:opacity-50"
                          >
                            {leavingRoom ? 'Saindo...' : '🚪 Sair Agora (Ver Resultado Depois)'}
                          </button>
                        )}
                      </div>
                    )
                  )}
                </div>
              )
            })()}

            {Array.isArray(room.teamScores) && room.teamScores.length === 2 && (
              <div className="grid grid-cols-2 gap-2 max-w-md mx-auto">
                {room.teamScores.map((t: any) => {
                  const isBlue = t.team === 'Equipe Azul'
                  return (
                    <div
                      key={t.team}
                      className={`rounded-xl px-3 py-2 border text-center ${
                        isBlue
                          ? 'bg-sky-950/45 border-sky-400/45 text-sky-100'
                          : 'bg-amber-950/45 border-amber-400/45 text-amber-100'
                      }`}
                    >
                      <div className="text-[10px] font-black uppercase tracking-wider opacity-85">{t.team}</div>
                      <div className="text-base font-black tabular-nums">{Number(t.totalScore || 0).toLocaleString('pt-BR')} pts</div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Magnetic Action CTA Bar */}
            <div className="flex flex-col items-center justify-center gap-2 pt-0.5">
              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2 w-full sm:w-auto">
                {isMatchFinished ? (
                  <button
                    type="button"
                    disabled={advancingNextRound}
                    onClick={onContinue}
                    className="play-power-sheen w-full sm:w-auto min-h-[44px] px-7 py-2.5 sm:py-3 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 hover:brightness-110 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 shadow-[0_10px_28px_-10px_rgba(16,185,129,0.65)] cursor-pointer transition hover:-translate-y-0.5 disabled:opacity-75 disabled:cursor-wait"
                  >
                    {advancingNextRound ? (
                      <>
                        <Loader2 size={16} className="animate-spin" /> Decolando...
                      </>
                    ) : (
                      <>
                        <Trophy size={16} /> Ver Resumo Final
                        <span className="hidden sm:inline text-xs opacity-75 font-bold">(Espaço)</span>
                      </>
                    )}
                  </button>
                ) : canAdvanceRound ? (
                  myReady ? (
                    <button
                      type="button"
                      disabled
                      className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 sm:py-3 rounded-xl bg-emerald-500/20 border border-emerald-400/60 text-emerald-100 font-black text-sm inline-flex items-center justify-center gap-2.5 shadow-[0_8px_24px_-10px_rgba(16,185,129,0.45)] cursor-default"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 size={16} className="text-emerald-300 shrink-0" />
                        Pronto!
                      </span>
                      {showReadyCounter && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-950/60 border border-emerald-300/45 text-emerald-200 text-xs font-black tabular-nums">
                          <Loader2 size={12} className="animate-spin shrink-0" />
                          {readyCount}/{totalExpected} prontos
                        </span>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={advancingNextRound}
                      onClick={onContinue}
                      className="play-power-sheen w-full sm:w-auto min-h-[44px] px-7 py-2.5 sm:py-3 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 hover:brightness-110 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 shadow-[0_10px_28px_-10px_rgba(16,185,129,0.65)] cursor-pointer transition hover:-translate-y-0.5 disabled:opacity-75 disabled:cursor-wait"
                    >
                      {advancingNextRound ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          {showReadyCounter && !isSpectator ? 'Confirmando...' : 'Decolando...'}
                        </>
                      ) : (
                        <>
                          <span>Próxima Rodada</span>
                          <ArrowRight size={16} />
                          {showReadyCounter && (
                            <span className="px-2 py-0.5 rounded-full bg-slate-950/20 border border-slate-950/25 text-slate-950 text-[11px] font-black tabular-nums">
                              {readyCount}/{totalExpected} prontos
                            </span>
                          )}
                          <span className="hidden sm:inline text-xs opacity-75 font-bold">(Espaço)</span>
                        </>
                      )}
                    </button>
                  )
                ) : room.mode === 'sobrevivencia' && isEliminatedInSurvival && onEnterSurvivalWait ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2 w-full sm:w-auto">
                    {isBotOnlyRemaining && onFastForwardBots && (
                      <button
                        type="button"
                        disabled={fastForwardingBots}
                        onClick={onFastForwardBots}
                        className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-60"
                      >
                        {fastForwardingBots ? (
                          <>
                            <Loader2 size={15} className="animate-spin" /> Simulando...
                          </>
                        ) : (
                          <>⚡ Ver Resultado Final Agora</>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onEnterSurvivalWait}
                      className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-orange-500/30 to-amber-500/30 hover:from-orange-500/45 hover:to-amber-500/45 border border-orange-300/60 text-orange-100 text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 cursor-pointer transition"
                    >
                      <Loader2 size={15} className="animate-spin" />
                      {isBotOnlyRemaining
                        ? `👀 Acompanhar Arena (${room.aliveTotalCount ?? 2} vivos)`
                        : showReadyCounter
                          ? `⏳ Aguardar (${readyCount}/${totalExpected} prontos)`
                          : `⏳ Aguardar Resultado Final (${room.survivalFinishedCount ?? 1}/${room.survivalTotalCount ?? 2})`}
                    </button>
                  </div>
                ) : (
                  <div className="px-5 py-2.5 rounded-xl bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-xs font-black inline-flex items-center justify-center gap-2">
                    <Loader2 size={15} className="animate-spin" />
                    {showReadyCounter
                      ? `Aguardando jogadores (${readyCount}/${totalExpected} prontos)`
                      : 'Aguardando próxima rodada...'}
                  </div>
                )}
              </div>
              {showReadyCounter && canAdvanceRound && myReady && waitingNames.length > 0 && (
                <div className="text-[11px] font-semibold text-slate-400 text-center">
                  Aguardando: <span className="text-slate-200">{waitingNames.join(', ')}</span>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </section>

      {/* 3. EDUCATIONAL DEEP-DIVE CARD */}
      <div className="max-w-5xl w-full mx-auto px-3 sm:px-6 pt-5">
        <GeoEducationalCard
          reveal={reveal}
          myPlayerId={myPlayerId}
          isMatchFinished={isMatchFinished}
          onContinue={onContinue}
          hideScoreBox
          hideContinueButton
        />
      </div>
    </div>
  )
}
