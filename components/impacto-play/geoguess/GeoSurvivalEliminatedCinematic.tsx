'use client'

import React, { useCallback, useEffect, useMemo, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { CloudRain, MapPin, Target, Trophy } from 'lucide-react'
import { formatDistanceKm } from '@/lib/impacto-play/geoguess/scoring'
import { countryCodeToFlagEmoji } from '@/lib/impacto-play/geoguess/types'

export interface GeoSurvivalEliminatedData {
  id: string
  roundNumber: number
  totalScore: number
  roundScore: number
  distanceKm: number | null
  timedOut?: boolean
  aliveLeft: number
  totalParticipants: number
  isMatchFinished: boolean
  destinationName: string
  city: string
  country: string
  countryCode: string
}

const SAD_LINES = [
  'Que pena... Sua jornada na arena terminou nesta rodada.',
  'Não foi dessa vez... O sinal se perdeu e você deixou a disputa.',
  'Infelizmente você caiu nesta rodada — na próxima você volta mais forte.',
]

const RAIN_DROPS = Array.from({ length: 20 }, (_, i) => {
  const leftPct = ((i * 17.3 + 4.5) % 94) + 3
  const delaySec = ((i * 0.37) % 2.4).toFixed(2)
  const durationSec = (2.1 + (i % 5) * 0.38).toFixed(2)
  const heightPx = 36 + (i % 4) * 18
  const opacity = (0.14 + (i % 3) * 0.08).toFixed(2)
  return {
    id: i,
    left: `${leftPct.toFixed(1)}%`,
    height: `${heightPx}px`,
    animationDelay: `${delaySec}s`,
    animationDuration: `${durationSec}s`,
    opacity: Number(opacity),
  }
})

function hashString(str: string): number {
  let h = 0
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0
  }
  return Math.abs(h)
}

export const GeoSurvivalEliminatedCinematic: React.FC<{
  data: GeoSurvivalEliminatedData | null
  onDone: () => void
}> = ({ data, onDone }) => {
  const reduceMotion = useReducedMotion()
  const canDismissRef = useRef(false)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  const holdMs = data ? (reduceMotion ? 2200 : 3800) : 0

  useEffect(() => {
    if (!data) {
      canDismissRef.current = false
      return
    }

    canDismissRef.current = false
    const guardDelay = reduceMotion ? 200 : 450
    const guardTimer = window.setTimeout(() => {
      canDismissRef.current = true
    }, guardDelay)

    const autoDismissTimer = window.setTimeout(() => {
      onDoneRef.current()
    }, holdMs)

    return () => {
      window.clearTimeout(guardTimer)
      window.clearTimeout(autoDismissTimer)
    }
  }, [data, holdMs, reduceMotion])

  const handleBackdropClick = useCallback(() => {
    if (!canDismissRef.current) return
    onDoneRef.current()
  }, [])

  const handleManualDismiss = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    onDoneRef.current()
  }, [])

  const copy = useMemo(() => {
    if (!data) {
      return { emoji: '😢', stamp: 'FIM DA LINHA', line: '' }
    }
    if (data.timedOut) {
      return {
        emoji: '⏳',
        stamp: 'TEMPO ESGOTADO',
        line: 'O tempo acabou antes do palpite... Que pena, não deu dessa vez.',
      }
    }
    if (data.distanceKm !== null && data.distanceKm <= 500) {
      return {
        emoji: '💔',
        stamp: 'POR POUCO',
        line: 'Tão perto do alvo... Foi por muito pouco, que pena!',
      }
    }
    if (data.distanceKm !== null && data.distanceKm > 5000) {
      return {
        emoji: '🌧️',
        stamp: 'FORA DA ARENA',
        line: 'O destino estava bem longe... Infelizmente sua jornada terminou aqui.',
      }
    }
    const idx = hashString(data.id)
    return {
      emoji: '😢',
      stamp: idx % 2 === 0 ? 'FIM DA LINHA' : 'FORA DA ARENA',
      line: SAD_LINES[idx % SAD_LINES.length],
    }
  }, [data])

  const flag = data ? countryCodeToFlagEmoji(data.countryCode) : ''
  const watermarkText = data ? `R${data.roundNumber}` : 'FIM'

  return (
    <AnimatePresence>
      {data && (
        <motion.div
          key={data.id}
          role="status"
          aria-live="assertive"
          aria-label={`Você foi eliminado na rodada ${data.roundNumber}. Pontuação total: ${data.totalScore.toLocaleString('pt-BR')} pontos.`}
          onClick={handleBackdropClick}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.985 }}
          transition={{ duration: reduceMotion ? 0.18 : 0.36, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[110] flex items-center justify-center overflow-hidden select-none cursor-pointer"
        >
          {/* Layer 0: Somber Slate-Crimson Melancholic Backdrop */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[#020617]"
            style={{
              backgroundColor: '#020617',
              backgroundImage:
                'radial-gradient(circle at 50% 44%, rgba(51,65,85,0.42) 0%, rgba(136,19,55,0.22) 34%, rgba(2,6,23,0.97) 70%, #020617 100%)',
            }}
          />

          {/* Subtle Cold Grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.12]"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(148,163,184,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.18) 1px, transparent 1px)',
              backgroundSize: '58px 58px',
              maskImage: 'radial-gradient(circle at 50% 46%, black 14%, transparent 74%)',
              WebkitMaskImage: 'radial-gradient(circle at 50% 46%, black 14%, transparent 74%)',
            }}
          />

          {/* Layer 1: Soft Cinematic Raindrops (No Fireworks) */}
          {!reduceMotion && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              {RAIN_DROPS.map(drop => (
                <span
                  key={drop.id}
                  className="geo-elim-raindrop absolute -top-20 w-[1.5px] rounded-full bg-gradient-to-b from-transparent via-slate-300/60 to-slate-200/80"
                  style={{
                    left: drop.left,
                    height: drop.height,
                    opacity: drop.opacity,
                    animationDelay: drop.animationDelay,
                    animationDuration: drop.animationDuration,
                  }}
                />
              ))}
            </div>
          )}

          {/* Somber Edge Vignette */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 border border-slate-500/25 shadow-[inset_0_0_120px_rgba(15,23,42,0.85)]"
          />

          {/* Discreet Watermark */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <span className="text-[10rem] sm:text-[18rem] md:text-[22rem] font-black play-display tracking-tighter leading-none text-slate-300/[0.045]">
              {watermarkText}
            </span>
          </div>

          {/* Layer 2: Top Cinema Letterbox Bar */}
          <motion.div
            initial={reduceMotion ? { opacity: 1 } : { scaleY: 0, opacity: 0 }}
            animate={{ scaleY: 1, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scaleY: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.3, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'top' }}
            className="absolute top-0 inset-x-0 z-30 h-10 sm:h-11 bg-slate-950/90 border-b border-slate-500/25 backdrop-blur-md px-3.5 sm:px-6 flex items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-rose-400/80 shadow-[0_0_8px_rgba(251,113,133,0.6)] shrink-0" />
              <span className="font-mono text-[9.5px] sm:text-[11px] font-bold uppercase tracking-[0.16em] sm:tracking-[0.2em] text-slate-300 truncate">
                SINAL PERDIDO // SOBREVIVÊNCIA · RODADA {data.roundNumber}
              </span>
            </div>
            <div className="font-mono text-[9.5px] sm:text-[11px] font-bold uppercase tracking-[0.12em] sm:tracking-[0.14em] text-slate-300 tabular-nums shrink-0">
              {data.isMatchFinished ? 'ARENA ENCERRADA' : `RESTAM ${data.aliveLeft} NA ARENA`}
            </div>
          </motion.div>

          {/* Layer 2: Bottom Cinema Letterbox Bar */}
          <motion.div
            initial={reduceMotion ? { opacity: 1 } : { scaleY: 0, opacity: 0 }}
            animate={{ scaleY: 1, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scaleY: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.3, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'bottom' }}
            className="absolute bottom-0 inset-x-0 z-30 h-11 sm:h-12 bg-slate-950/90 border-t border-slate-500/25 backdrop-blur-md px-3.5 sm:px-6 flex items-center justify-between gap-3"
          >
            <div
              aria-hidden="true"
              className="geo-5k-progress-drain absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-rose-500/80 via-slate-400/70 to-slate-600/60"
              style={{ '--geo-5k-dur': `${holdMs}ms` } as React.CSSProperties}
            />
            <div className="font-mono text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.16em] sm:tracking-[0.18em] text-slate-400 truncate">
              IMPACTO - GEO · <span className="text-rose-300/90">ELIMINAÇÃO</span>
            </div>
            <button
              type="button"
              onClick={handleManualDismiss}
              className="px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-rose-950/80 border border-rose-400/35 font-mono text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-200 hover:text-rose-100 transition cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300/70"
            >
              Continuar (Espaço)
            </button>
          </motion.div>

          {/* Layer 3: Centered Melancholic Stage */}
          <div className="relative z-30 flex items-center justify-center w-full max-w-3xl px-4 py-14">
            {/* Subtle Fading Radar Rings */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute w-64 h-64 sm:w-80 sm:h-80 md:w-[23rem] md:h-[23rem] flex items-center justify-center"
            >
              <div className="geo-orbit-spin absolute inset-0 rounded-full border border-dashed border-slate-400/25" />
              <div className="absolute inset-8 rounded-full border border-rose-400/35 opacity-70" />
            </div>

            {/* Foreground Stack */}
            <div className="relative z-10 flex flex-col items-center text-center px-3 sm:px-5 max-w-2xl w-full gap-3 sm:gap-4">
              {/* Eyebrow Pill */}
              <motion.div
                initial={reduceMotion ? { opacity: 1 } : { y: -12, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: reduceMotion ? 0.1 : 0.42, ease: [0.22, 1, 0.36, 1] }}
                className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-950/82 border border-slate-500/40 text-slate-200 shadow-lg backdrop-blur-md"
              >
                <CloudRain size={14} className="text-slate-300 shrink-0" aria-hidden="true" />
                <span className="text-[10px] sm:text-xs font-bold uppercase tracking-[0.2em]">
                  {data.timedOut
                    ? `TEMPO ESGOTADO · RODADA ${data.roundNumber}`
                    : `SOBREVIVÊNCIA · RODADA ${data.roundNumber}`}
                </span>
              </motion.div>

              {/* Somber Frosted Medallion + Subtle Stamp */}
              <div className="relative flex items-center justify-center my-0.5">
                <div className="geo-elim-badge-float relative w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-gradient-to-br from-slate-800/85 via-slate-900/95 to-rose-950/75 border border-rose-400/40 flex items-center justify-center backdrop-blur-xl shadow-[0_14px_44px_rgba(2,6,23,0.9),0_0_32px_rgba(136,19,55,0.3)]">
                  <span className="text-5xl sm:text-6xl leading-none select-none opacity-95">
                    {copy.emoji}
                  </span>
                </div>
                <span
                  aria-hidden="true"
                  className="geo-elim-stamp absolute -right-4 sm:-right-8 -bottom-1 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-md bg-rose-950/90 border border-rose-400/45 text-rose-200 font-bold text-[9.5px] sm:text-[10.5px] uppercase tracking-[0.14em] shadow-lg backdrop-blur-md"
                >
                  {copy.stamp}
                </span>
              </div>

              {/* Centered Headline */}
              <div className="px-2 py-0.5 geo-elim-title-slam">
                <h2 className="text-4xl sm:text-6xl md:text-7xl font-black play-display tracking-tight leading-[1.02] bg-gradient-to-b from-slate-100 via-rose-200 to-rose-400/90 bg-clip-text text-transparent drop-shadow-[0_8px_28px_rgba(2,6,23,0.85)]">
                  VOCÊ FOI ELIMINADO
                </h2>
              </div>

              {/* Subtle Divider + Empathetic Sad Copy */}
              <div className="flex flex-col items-center gap-2.5 w-full max-w-lg">
                <motion.div
                  aria-hidden="true"
                  initial={{ scaleX: reduceMotion ? 1 : 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: reduceMotion ? 0.1 : 0.6, delay: reduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="h-px w-full origin-center bg-gradient-to-r from-transparent via-rose-400/45 to-transparent"
                />
                <motion.p
                  initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reduceMotion ? 0.1 : 0.45, delay: reduceMotion ? 0 : 0.28 }}
                  className="text-sm sm:text-base font-medium text-slate-300 leading-relaxed max-w-md"
                >
                  {copy.line}
                </motion.p>
              </div>

              {/* 3 Sober Telemetry Chips */}
              <motion.div
                initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduceMotion ? 0.1 : 0.42, delay: reduceMotion ? 0 : 0.38 }}
                className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 pt-0.5"
              >
                <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-slate-950/85 border border-slate-500/30 text-xs font-bold text-slate-200 tabular-nums shadow-lg">
                  <CloudRain size={13} className="text-rose-300/80" aria-hidden="true" />
                  <span>Até R{data.roundNumber}</span>
                </div>

                <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-slate-950/85 border border-slate-500/30 text-xs font-bold text-slate-200 tabular-nums shadow-lg">
                  <Trophy size={13} className="text-slate-400" aria-hidden="true" />
                  <span>{data.totalScore.toLocaleString('pt-BR')} pts</span>
                </div>

                <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-slate-950/85 border border-slate-500/30 text-xs font-bold text-slate-200 tabular-nums shadow-lg">
                  <Target size={13} className="text-slate-400" aria-hidden="true" />
                  <span>
                    {data.timedOut || data.distanceKm === null
                      ? 'Sem pin'
                      : formatDistanceKm(data.distanceKm)}
                  </span>
                </div>
              </motion.div>

              {/* Revealed Destination Pill */}
              <motion.div
                initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduceMotion ? 0.1 : 0.42, delay: reduceMotion ? 0 : 0.46 }}
                className="inline-flex flex-wrap items-center justify-center gap-2 px-4 py-1.5 rounded-2xl bg-slate-950/85 border border-white/10 backdrop-blur-xl shadow-xl max-w-[92vw]"
              >
                <span className="text-lg leading-none shrink-0">{flag}</span>
                <MapPin size={12} className="text-rose-300/80 shrink-0" aria-hidden="true" />
                <span className="text-xs font-bold text-slate-100 truncate max-w-[200px] sm:max-w-xs">
                  {data.destinationName}
                </span>
                <span className="text-[11px] font-medium text-slate-400 truncate">
                  {data.city ? `${data.city}, ` : ''}
                  {data.country}
                </span>
              </motion.div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
