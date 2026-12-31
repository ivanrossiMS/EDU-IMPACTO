'use client'

import React, { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, Copy, PlaneTakeoff, Users } from 'lucide-react'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface GeoAirportPinCardProps {
  code: string
  isPrivate: boolean
  humansCount: number
  botsCount?: number
  needsOpponent: boolean
  prefersReducedMotion: boolean
}

const DIGIT_RING = '0123456789'
const ALPHA_RING = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const STEP_MS = 115
const STAGGER_MS = 55

function getCascadeSequence(targetChar: string): string[] {
  const digitIdx = DIGIT_RING.indexOf(targetChar)
  if (digitIdx !== -1) {
    return [
      DIGIT_RING[(digitIdx - 2 + DIGIT_RING.length) % DIGIT_RING.length],
      DIGIT_RING[(digitIdx - 1 + DIGIT_RING.length) % DIGIT_RING.length],
      targetChar,
    ]
  }
  const alphaIdx = ALPHA_RING.indexOf(targetChar)
  if (alphaIdx !== -1) {
    return [
      ALPHA_RING[(alphaIdx - 2 + ALPHA_RING.length) % ALPHA_RING.length],
      ALPHA_RING[(alphaIdx - 1 + ALPHA_RING.length) % ALPHA_RING.length],
      targetChar,
    ]
  }
  return [targetChar]
}

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null
  const field = document.createElement('textarea')
  field.value = text
  field.setAttribute('readonly', '')
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0'
  document.body.append(field)
  field.select()
  try {
    return document.execCommand('copy')
  } finally {
    field.remove()
    previousFocus?.focus({ preventScroll: true })
  }
}

interface SplitFlapDigitProps {
  char: string
  index: number
  isPrivate: boolean
  prefersReducedMotion: boolean
}

const SplitFlapDigit: React.FC<SplitFlapDigitProps> = ({
  char,
  index,
  isPrivate,
  prefersReducedMotion,
}) => {
  const [displayChar, setDisplayChar] = useState(char)
  const [isRolling, setIsRolling] = useState(false)
  const [tickKey, setTickKey] = useState(0)

  useEffect(() => {
    const timers: Array<ReturnType<typeof setTimeout>> = []

    if (prefersReducedMotion) {
      setDisplayChar(char)
      setIsRolling(false)
      return
    }

    const sequence = getCascadeSequence(char)
    if (sequence.length <= 1) {
      setDisplayChar(char)
      setIsRolling(false)
      return
    }

    const baseDelay = index * STAGGER_MS

    sequence.forEach((toChar, stepIdx) => {
      const delay = baseDelay + stepIdx * STEP_MS
      timers.push(
        setTimeout(() => {
          setDisplayChar(toChar)
          setIsRolling(true)
          setTickKey((prev) => prev + 1)
        }, delay)
      )
    })

    const finishDelay = baseDelay + sequence.length * STEP_MS + 16
    timers.push(
      setTimeout(() => {
        setDisplayChar(char)
        setIsRolling(false)
      }, finishDelay)
    )

    return () => {
      timers.forEach(clearTimeout)
    }
  }, [char, index, prefersReducedMotion])

  return (
    <span
      className="geo-flap-cell"
      data-private={isPrivate ? 'true' : undefined}
      aria-hidden="true"
    >
      <span
        key={tickKey}
        className={cn(
          'geo-flap-glyph',
          isRolling && !prefersReducedMotion && 'geo-flap-glyph-tick'
        )}
      >
        {displayChar}
      </span>
    </span>
  )
}

export const GeoAirportPinCard: React.FC<GeoAirportPinCardProps> = ({
  code,
  isPrivate,
  humansCount,
  needsOpponent,
  prefersReducedMotion,
}) => {
  const cleanCode = String(code || '').trim().toUpperCase()
  const chars = cleanCode.split('')
  const showCenterDivider = chars.length === 6

  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [announcement, setAnnouncement] = useState('')
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastMessageRef = useRef('')

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  const reportCopy = (ok: boolean) => {
    if (timerRef.current) clearTimeout(timerRef.current)
    let message = ok ? 'PIN copiado' : 'Falha ao copiar PIN'
    if (message === lastMessageRef.current) {
      message += '\u00A0'
    }
    lastMessageRef.current = message

    setCopyState(ok ? 'copied' : 'failed')
    setAnnouncement('')
    requestAnimationFrame(() => setAnnouncement(message))

    timerRef.current = setTimeout(() => {
      setCopyState('idle')
      setAnnouncement('')
    }, 2000)
  }

  const handleCopyPin = async () => {
    if (!cleanCode) return
    playSfx.click()
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(cleanCode)
      } else {
        if (!legacyCopy(cleanCode)) throw new Error('Copy failed')
      }
      reportCopy(true)
    } catch {
      try {
        if (!legacyCopy(cleanCode)) throw new Error('Copy failed')
        reportCopy(true)
      } catch {
        reportCopy(false)
      }
    }
  }

  return (
    <section
      aria-label="Painel do PIN da sala"
      className="rounded-[14px] bg-[#050a15]/95 border border-white/12 shadow-[0_14px_32px_rgba(2,6,23,0.72),inset_0_1px_0_rgba(255,255,255,0.07)] overflow-hidden"
    >
      {/* Top Telemetry Strip */}
      <div className="px-3 sm:px-4 py-1.5 border-b border-white/[0.07] bg-white/[0.018] flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 min-w-0 text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.09em] text-slate-300">
          <PlaneTakeoff
            size={11}
            strokeWidth={2}
            aria-hidden="true"
            className={isPrivate ? 'text-amber-300 shrink-0' : 'text-cyan-300 shrink-0'}
          />
          <span className="truncate">
            {isPrivate
              ? 'Código PIN obrigatório para entrar'
              : 'PIN opcional para convidar amigos'}
          </span>
        </p>

        <span
          className={cn(
            'shrink-0 whitespace-nowrap rounded-[5px] border px-2 py-0.5 font-mono text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.08em] inline-flex items-center gap-1.5',
            needsOpponent
              ? 'bg-amber-950/55 border-amber-400/35 text-amber-200'
              : 'bg-emerald-950/55 border-emerald-400/35 text-emerald-200'
          )}
        >
          <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
            <span
              className={cn(
                'geo-solo-beacon-ping absolute inline-flex h-full w-full rounded-full opacity-75',
                needsOpponent ? 'bg-amber-300' : 'bg-emerald-300'
              )}
            />
            <span
              className={cn(
                'relative inline-flex h-1.5 w-1.5 rounded-full',
                needsOpponent ? 'bg-amber-400' : 'bg-emerald-400'
              )}
            />
          </span>
          <span>{needsOpponent ? 'Aguardando +1' : 'Pronto p/ iniciar'}</span>
        </span>
      </div>

      {/* Main Deck Body */}
      <div className="px-3 sm:px-4 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        {/* Split-Flap PIN + Copy Control */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-center md:justify-start gap-2 min-w-0">
          <div
            className="geo-flap-chassis max-w-full"
            data-copied={copyState === 'copied' ? 'true' : undefined}
          >
            <span className="sr-only">Código PIN da sala: {cleanCode}</span>
            {chars.map((char, idx) => (
              <React.Fragment key={`${idx}-${chars.length}`}>
                {showCenterDivider && idx === 3 && (
                  <span
                    aria-hidden="true"
                    className="flex flex-col items-center justify-center gap-1.5 px-1 shrink-0"
                  >
                    <span className={cn('w-1 h-1 rounded-full', isPrivate ? 'bg-amber-200/55' : 'bg-slate-400/75')} />
                    <span className={cn('w-1 h-1 rounded-full', isPrivate ? 'bg-amber-200/55' : 'bg-slate-400/75')} />
                  </span>
                )}
                <SplitFlapDigit
                  char={char}
                  index={idx}
                  isPrivate={isPrivate}
                  prefersReducedMotion={prefersReducedMotion}
                />
              </React.Fragment>
            ))}
          </div>

          <div className="inline-flex items-center shrink-0">
            <button
              type="button"
              onClick={handleCopyPin}
              data-copied={copyState === 'copied' ? '' : undefined}
              data-failed={copyState === 'failed' ? '' : undefined}
              className={cn(
                'min-h-[40px] sm:min-h-[46px] px-2.5 sm:px-3 rounded-[8px] border text-[11px] font-extrabold tracking-wide whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2 active:scale-[0.98]',
                copyState === 'copied'
                  ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-100'
                  : copyState === 'failed'
                    ? 'bg-rose-500/20 border-rose-400/55 text-rose-100'
                    : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/14 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
              )}
            >
              {copyState === 'copied' ? (
                <>
                  <Check size={13} strokeWidth={2.4} aria-hidden="true" />
                  <span>Copiado!</span>
                </>
              ) : copyState === 'failed' ? (
                <>
                  <AlertCircle size={13} strokeWidth={2.2} aria-hidden="true" />
                  <span>Falha ao copiar</span>
                </>
              ) : (
                <>
                  <Copy size={13} strokeWidth={2} aria-hidden="true" />
                  <span>Copiar PIN</span>
                </>
              )}
            </button>
            <span role="status" className="sr-only">
              {announcement}
            </span>
          </div>
        </div>

        {/* Segmented Departure-Board Counters */}
        <div className="flex items-center justify-center md:justify-end shrink-0">
          <div className="inline-flex items-stretch rounded-[8px] bg-[#02050c]/90 border border-white/[0.09] divide-x divide-white/[0.08] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)]">
            <div className="px-2.5 py-1.5 flex items-center gap-1.5 whitespace-nowrap">
              <Users size={12} strokeWidth={2} className="text-emerald-400/90 shrink-0" aria-hidden="true" />
              <span className="font-mono text-xs sm:text-[13px] font-extrabold tabular-nums text-emerald-200 leading-none">
                {humansCount}
              </span>
              <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.06em] text-slate-400 leading-none">
                {humansCount === 1 ? 'humano' : 'humanos'}
              </span>
            </div>

            <div className="px-2.5 py-1.5 flex items-center gap-1.5 whitespace-nowrap">
              <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.06em] text-cyan-200/90 leading-none">
                Somente Humanos
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
