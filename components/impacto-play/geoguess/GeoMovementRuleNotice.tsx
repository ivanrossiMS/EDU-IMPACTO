'use client'

import React, { useEffect, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Footprints, Lock, X } from 'lucide-react'

export interface GeoMovementRuleNoticeProps {
  visible: boolean
  canMove: boolean
  is360Stage: boolean
  isMysteryZoom?: boolean
  isHistoricalMode?: boolean
  durationMs?: number
  onDismiss: () => void
}

export const GeoMovementRuleNotice: React.FC<GeoMovementRuleNoticeProps> = ({
  visible,
  canMove,
  is360Stage,
  isMysteryZoom = false,
  isHistoricalMode = false,
  durationMs = 3400,
  onDismiss,
}) => {
  const reduceMotion = useReducedMotion()
  const onDismissRef = useRef(onDismiss)
  onDismissRef.current = onDismiss

  useEffect(() => {
    if (!visible) return
    const timer = setTimeout(() => {
      onDismissRef.current()
    }, durationMs)
    return () => clearTimeout(timer)
  }, [visible, durationMs])

  useEffect(() => {
    if (!visible) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismissRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [visible])

  const eyebrowLabel = canMove
    ? 'Andar 360°'
    : is360Stage
      ? '360° Fixo'
      : 'Sem Mover'

  const subtitle = canMove
    ? 'Caminhe pelas ruas · Gire 360°'
    : is360Stage
      ? 'Apenas girar 360° e dar zoom'
      : isMysteryZoom
        ? 'Revelação progressiva · Sem deslocamento'
        : isHistoricalMode
          ? 'Foto histórica · Use apenas o zoom'
          : 'Imagem 2D ajustada · Use o zoom para investigar'

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={canMove ? 'move-allowed' : 'move-blocked'}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.14 : 0.24 }}
          className="fixed inset-0 z-[45] pointer-events-none flex items-center justify-center px-5"
        >
          <motion.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            transition={{
              duration: reduceMotion ? 0.14 : 0.34,
              ease: [0.16, 1, 0.3, 1],
            }}
            onPointerDown={e => e.stopPropagation()}
            onClick={e => {
              e.stopPropagation()
              onDismissRef.current()
            }}
            className="pointer-events-auto cursor-pointer relative inline-flex items-center gap-3 w-auto max-w-[min(calc(100vw-2.5rem),340px)] rounded-2xl bg-[#070b14]/78 backdrop-blur-2xl border border-white/[0.14] px-3.5 py-2.5 sm:px-4 sm:py-3 overflow-hidden shadow-[0_18px_48px_-10px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.14)]"
          >
            {/* Top specular hairline */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-px w-2/3 ${
                canMove
                  ? 'bg-gradient-to-r from-transparent via-emerald-300/65 to-transparent'
                  : 'bg-gradient-to-r from-transparent via-amber-200/65 to-transparent'
              }`}
            />

            {/* Subtle localized radial tint behind left icon */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: canMove
                  ? 'radial-gradient(circle at 14% 50%, rgba(16,185,129,0.16), transparent 52%)'
                  : 'radial-gradient(circle at 14% 50%, rgba(245,158,11,0.15), transparent 52%)',
              }}
            />

            {/* Left icon emblem */}
            <div
              className={`relative z-10 w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center border ring-1 ring-inset ring-white/[0.08] ${
                canMove
                  ? 'bg-emerald-500/[0.12] border-emerald-300/30 text-emerald-200'
                  : 'bg-amber-400/[0.12] border-amber-200/30 text-amber-200'
              }`}
            >
              {canMove ? (
                <Footprints size={17} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Lock size={16} strokeWidth={2} aria-hidden="true" />
              )}
            </div>

            {/* Center text block */}
            <div className="relative z-10 min-w-0 text-left pr-1">
              <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.2em] leading-none">
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    canMove
                      ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]'
                      : 'bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.8)]'
                  }`}
                />
                <span className={canMove ? 'text-emerald-200/90' : 'text-amber-200/90'}>
                  {eyebrowLabel}
                </span>
              </div>
              <p className="text-[14px] sm:text-[15px] font-semibold tracking-[-0.01em] text-white/95 leading-snug mt-0.5">
                {canMove ? 'É permitido mover' : 'Não é permitido mover'}
              </p>
              <p className="text-[11px] font-normal text-slate-300/80 leading-tight mt-0.5 truncate">
                {subtitle}
              </p>
            </div>

            {/* Discreet close control */}
            <button
              type="button"
              aria-label="Fechar aviso de movimentação"
              onPointerDown={e => e.stopPropagation()}
              onClick={e => {
                e.stopPropagation()
                onDismissRef.current()
              }}
              className="relative z-10 self-start -mr-1 -mt-0.5 w-6 h-6 shrink-0 rounded-full text-slate-400/75 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/50"
            >
              <X size={12} aria-hidden="true" />
            </button>

            {/* Bottom ultra-thin hairline progress bar */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 inset-x-0 h-[1.5px] bg-white/[0.06]"
            >
              <motion.div
                key={`move-notice-bar-${canMove ? 'ok' : 'no'}-${durationMs}`}
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: durationMs / 1000, ease: 'linear' }}
                className={`h-full w-full origin-left ${
                  canMove
                    ? 'bg-gradient-to-r from-emerald-300/85 via-teal-200/80 to-emerald-400/40'
                    : 'bg-gradient-to-r from-amber-200/85 via-amber-300/80 to-amber-400/40'
                }`}
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
