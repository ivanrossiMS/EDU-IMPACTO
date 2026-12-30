'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Film, Play, Sparkles, Square, X } from 'lucide-react'
import {
  ALL_SNAKE_POWER_IDS,
  SNAKE_POWERS,
  type SnakePowerId,
} from '@/lib/impacto-play/snake/types'
import {
  getSnakePowerDurationMs,
  getSnakePowerDurationSec,
  getSnakePowerDynamicDescription,
  type SnakePowerEffectsConfig,
} from '@/lib/impacto-play/snake/snakeArenaConfig'
import { snakeSfx } from '@/lib/impacto-play/snake/soundEffects'
import { SnakePowerCinematicOverlay } from '@/components/impacto-play/snake/SnakePowerCinematicOverlay'
import type { SnakeMidasCinematicState } from '@/components/impacto-play/snake/SnakeMidasCinematic'
import type { SnakeLightningWhipCinematicState } from '@/components/impacto-play/snake/SnakeLightningWhipCinematic'
import type { SnakePhoenixExplosionState } from '@/components/impacto-play/snake/SnakePhoenixExplosionCinematic'
import type {
  SnakeUniversalCinematicPowerId,
  SnakeUniversalPowerCinematicState,
} from '@/components/impacto-play/snake/SnakeUniversalPowerCinematic'

/**
 * Interactive full-screen cinematic showcase for Snake powers in the Powers Guide tab.
 * Non-staff users (students/guardians) only see powers enabled by school rules.
 */
interface SnakePowersShowcaseGridProps {
  powerEffects?: Partial<SnakePowerEffectsConfig> | null
  powerDurationMs?: number
  allowedPowers?: SnakePowerId[]
  powersEnabled?: boolean
  isStaff?: boolean
}

export const SnakePowersShowcaseGrid: React.FC<SnakePowersShowcaseGridProps> = ({
  powerEffects = null,
  powerDurationMs,
  allowedPowers,
  powersEnabled = true,
  isStaff = false,
}) => {
  const visiblePowerIds = useMemo<SnakePowerId[]>(() => {
    if (isStaff) return ALL_SNAKE_POWER_IDS
    if (!powersEnabled) return []
    if (!Array.isArray(allowedPowers)) return ALL_SNAKE_POWER_IDS
    return ALL_SNAKE_POWER_IDS.filter(pid => allowedPowers.includes(pid))
  }, [isStaff, powersEnabled, allowedPowers])
  const [previewPower, setPreviewPower] = useState<SnakePowerId | null>(null)
  const [remainingMs, setRemainingMs] = useState(0)
  const [activationSeq, setActivationSeq] = useState(0)
  const [whipSurgeSeq, setWhipSurgeSeq] = useState(0)
  const [midasCinematic, setMidasCinematic] = useState<SnakeMidasCinematicState | null>(null)
  const [lightningWhipCinematic, setLightningWhipCinematic] =
    useState<SnakeLightningWhipCinematicState | null>(null)
  const [phoenixExplosion, setPhoenixExplosion] = useState<SnakePhoenixExplosionState | null>(null)
  const [universalPowerCinematic, setUniversalPowerCinematic] =
    useState<SnakeUniversalPowerCinematicState | null>(null)
  const [autoShowIndex, setAutoShowIndex] = useState<number | null>(null)

  const clearTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([])

  const clearAllTimers = useCallback(() => {
    clearTimersRef.current.forEach(t => clearTimeout(t))
    clearTimersRef.current = []
  }, [])

  const stopPreview = useCallback(() => {
    clearAllTimers()
    setAutoShowIndex(null)
    setPreviewPower(null)
    setRemainingMs(0)
    setMidasCinematic(null)
    setLightningWhipCinematic(null)
    setPhoenixExplosion(null)
    setUniversalPowerCinematic(null)
  }, [clearAllTimers])

  const triggerPowerPreview = useCallback(
    (pid: SnakePowerId, mode: 'activate' | 'revive' = 'activate') => {
      clearAllTimers()
      const meta = SNAKE_POWERS[pid]
      const uid = `${Date.now()}-${Math.random()}`

      setPreviewPower(pid)
      setRemainingMs(getSnakePowerDurationMs(pid, powerEffects, powerDurationMs ?? meta.durationMs))
      setActivationSeq(s => s + 1)
      setMidasCinematic(null)
      setLightningWhipCinematic(null)
      setPhoenixExplosion(null)
      setUniversalPowerCinematic(null)

      if (mode === 'revive' && pid === 'phoenix') {
        snakeSfx.phoenixRevive()
        setPhoenixExplosion({ id: uid, keptMass: 650, massPct: 65, knockedBackCount: 3 })
      } else if (mode === 'revive' && pid === 'second_chance') {
        snakeSfx.phoenixRevive()
        setUniversalPowerCinematic({
          id: uid,
          powerId: 'second_chance',
          variant: 'revive',
          keptMass: 750,
          massPct: 75,
        })
      } else if (pid === 'midas_touch') {
        snakeSfx.power(pid)
        setMidasCinematic({ id: uid })
      } else if (pid === 'lightning_dash') {
        snakeSfx.power(pid)
        setLightningWhipCinematic({ id: uid })
        setWhipSurgeSeq(s => s + 1)
        const surgeTimer = setTimeout(() => {
          setWhipSurgeSeq(s => s + 1)
        }, 1250)
        clearTimersRef.current.push(surgeTimer)
      } else {
        snakeSfx.power(pid)
        setUniversalPowerCinematic({
          id: uid,
          powerId: pid as SnakeUniversalCinematicPowerId,
          variant: 'activate',
        })
      }

      const clearBurstTimer = setTimeout(() => {
        setMidasCinematic(null)
        setLightningWhipCinematic(null)
        setPhoenixExplosion(null)
        setUniversalPowerCinematic(null)
      }, 2250)
      clearTimersRef.current.push(clearBurstTimer)
    },
    [clearAllTimers, powerDurationMs, powerEffects]
  )

  // Countdown tick for HUD preview bar
  useEffect(() => {
    if (!previewPower) return
    const interval = setInterval(() => {
      setRemainingMs(prev => {
        if (prev <= 150) {
          return 0
        }
        return prev - 150
      })
    }, 150)
    return () => clearInterval(interval)
  }, [previewPower, activationSeq])

  // Auto-stop single preview after 3.6s when not in continuous showcase mode
  useEffect(() => {
    if (!previewPower || autoShowIndex !== null) return
    const t = setTimeout(() => {
      stopPreview()
    }, 3600)
    return () => clearTimeout(t)
  }, [previewPower, activationSeq, autoShowIndex, stopPreview])

  // Continuous showcase loop over visible powers
  useEffect(() => {
    if (autoShowIndex === null) return
    const pid = visiblePowerIds[autoShowIndex]
    if (!pid) {
      stopPreview()
      return
    }
    triggerPowerPreview(pid)
    const nextTimer = setTimeout(() => {
      if (autoShowIndex + 1 >= visiblePowerIds.length) {
        stopPreview()
      } else {
        setAutoShowIndex(autoShowIndex + 1)
      }
    }, 2600)
    return () => clearTimeout(nextTimer)
  }, [autoShowIndex, stopPreview, triggerPowerPreview, visiblePowerIds])

  useEffect(() => {
    if (previewPower && !visiblePowerIds.includes(previewPower)) {
      stopPreview()
    }
  }, [previewPower, stopPreview, visiblePowerIds])

  // Escape key dismisses preview
  useEffect(() => {
    if (!previewPower) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stopPreview()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [previewPower, stopPreview])

  useEffect(() => () => clearAllTimers(), [clearAllTimers])

  const stepPower = (dir: -1 | 1) => {
    if (visiblePowerIds.length === 0) return
    const idx = previewPower ? visiblePowerIds.indexOf(previewPower) : 0
    const safeIdx = idx >= 0 ? idx : 0
    const nextIdx = (safeIdx + dir + visiblePowerIds.length) % visiblePowerIds.length
    setAutoShowIndex(null)
    triggerPowerPreview(visiblePowerIds[nextIdx])
  }

  if (!isStaff && visiblePowerIds.length === 0) {
    return null
  }

  return (
    <>
      <div className="play-card rounded-2xl p-3.5 sm:p-4 border border-violet-400/30 bg-gradient-to-r from-violet-950/45 via-slate-900/75 to-cyan-950/45 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-violet-500/20 border border-violet-400/45 flex items-center justify-center shrink-0">
            <Sparkles size={18} className="text-violet-200" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-black text-white">
              Cinematics em Tela Cheia ({visiblePowerIds.length}{' '}
              {visiblePowerIds.length === 1 ? 'Poder' : 'Poderes'})
            </h3>
            <p className="text-[11px] text-slate-300">
              Clique em qualquer poder abaixo para testar a animação e o som em tela cheia!
            </p>
          </div>
        </div>
        {visiblePowerIds.length > 0 && (
          <button
            type="button"
            onClick={() => {
              if (autoShowIndex !== null) {
                stopPreview()
              } else {
                setAutoShowIndex(0)
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black border transition cursor-pointer bg-gradient-to-r from-violet-500/30 to-cyan-500/30 hover:from-violet-500/45 hover:to-cyan-500/45 border-violet-300/50 text-white shadow-lg"
          >
            {autoShowIndex !== null ? (
              <>
                <Square size={13} className="fill-current" /> Parar Show ({autoShowIndex + 1}/
                {visiblePowerIds.length})
              </>
            ) : (
              <>
                <Film size={14} /> Assistir Show{' '}
                {visiblePowerIds.length === 1 ? 'do Poder' : `dos ${visiblePowerIds.length} Poderes`}
              </>
            )}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {visiblePowerIds.map(pid => {
          const p = SNAKE_POWERS[pid]
          const isActivePreview = previewPower === pid
          const durSec = getSnakePowerDurationSec(pid, powerEffects, powerDurationMs ?? p.durationMs)
          const dynamicDesc = getSnakePowerDynamicDescription(pid, powerEffects, powerDurationMs)
          const isPowerAllowed =
            powersEnabled && (!Array.isArray(allowedPowers) || allowedPowers.includes(pid))
          return (
            <div
              key={pid}
              onClick={() => {
                setAutoShowIndex(null)
                triggerPowerPreview(pid)
              }}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setAutoShowIndex(null)
                  triggerPowerPreview(pid)
                }
              }}
              role="button"
              tabIndex={0}
              className={`group play-card rounded-2xl p-4 border transition-all cursor-pointer flex items-start gap-3 text-left hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${!isPowerAllowed ? 'opacity-65' : ''}`}
              style={{
                borderColor: isActivePreview ? p.color : 'rgba(255,255,255,0.12)',
                boxShadow: isActivePreview ? `0 0 24px ${p.color}55` : undefined,
              }}
            >
              <div
                className="w-11 h-11 rounded-2xl flex items-center justify-center text-xl shrink-0 border transition-transform group-hover:scale-110"
                style={{
                  background: `${p.color}22`,
                  borderColor: `${p.color}55`,
                  boxShadow: `0 0 16px ${p.color}28`,
                }}
              >
                {p.icon}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <h4 className="text-sm font-black text-white truncate">{p.name}</h4>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 shrink-0">
                      {durSec}s
                    </span>
                    {!isPowerAllowed && (
                      <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200 shrink-0">
                        Desativado
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-300 leading-snug">{dynamicDesc}</p>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-lg border transition-colors"
                    style={{
                      background: `${p.color}22`,
                      borderColor: `${p.color}55`,
                      color: '#ffffff',
                    }}
                  >
                    <Play size={10} className="fill-current" /> Testar Tela Cheia
                  </span>
                  {(pid === 'phoenix' || pid === 'second_chance') && (
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation()
                        setAutoShowIndex(null)
                        triggerPowerPreview(pid, 'revive')
                      }}
                      className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-lg border border-amber-300/50 bg-amber-500/20 hover:bg-amber-500/35 text-amber-100 transition cursor-pointer"
                    >
                      💥 Renascimento
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Full-Screen Preview Overlay (portaled above sidebar & transformed ancestors for true full-viewport display) */}
      {previewPower &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[70] pointer-events-none">
            <SnakePowerCinematicOverlay
              activePower={previewPower}
              powerRemainingMs={remainingMs}
              powerActivationSeq={activationSeq}
              whipSurgeSeq={whipSurgeSeq}
              toast={null}
              phoenixExplosion={phoenixExplosion}
              midasCinematic={midasCinematic}
              lightningWhipCinematic={lightningWhipCinematic}
              universalPowerCinematic={universalPowerCinematic}
              powerEffects={powerEffects}
            />
            <div className="pointer-events-auto fixed bottom-5 left-1/2 -translate-x-1/2 z-[75] flex items-center gap-2 rounded-full bg-slate-950/92 border border-white/20 px-3 py-1.5 shadow-2xl backdrop-blur-md">
              <button
                type="button"
                onClick={() => stepPower(-1)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition cursor-pointer"
                aria-label="Poder anterior"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-xs font-black text-white px-2 whitespace-nowrap">
                {SNAKE_POWERS[previewPower].icon} {SNAKE_POWERS[previewPower].name}
                {autoShowIndex !== null ? ` (${autoShowIndex + 1}/${visiblePowerIds.length})` : ''}
              </span>
              <button
                type="button"
                onClick={() => stepPower(1)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition cursor-pointer"
                aria-label="Próximo poder"
              >
                <ChevronRight size={16} />
              </button>
              <button
                type="button"
                onClick={stopPreview}
                className="inline-flex items-center gap-1 rounded-full bg-rose-500/25 hover:bg-rose-500/40 border border-rose-300/40 px-2.5 py-1 text-[11px] font-black text-rose-100 transition cursor-pointer"
              >
                <X size={12} /> Fechar
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
