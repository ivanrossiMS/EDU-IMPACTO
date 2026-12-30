'use client'

import React from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { SNAKE_SKILL_COMBOS, type SnakeSkillComboId } from '@/lib/impacto-play/snake/types'

export interface SnakeComboMasterCinematicState {
  id: string
  comboId: SnakeSkillComboId
  bonusScore: number
  comboCountInMatch: number
}

interface SnakeComboMasterCinematicProps {
  combo: SnakeComboMasterCinematicState | null
}

const COMBO_SHARDS = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * Math.PI * 2 + (i % 2) * 0.16
  const distVw = 18 + (i % 4) * 6.5
  const distVh = 10 + (i % 3) * 5.5
  return {
    id: i,
    txVw: Math.cos(angle) * distVw,
    tyVh: Math.sin(angle) * distVh,
    rot: (i % 2 === 0 ? 1 : -1) * (90 + (i % 3) * 50),
    delay: (i % 4) * 0.025,
    dur: 0.72 + (i % 3) * 0.12,
  }
})

/**
 * Full-viewport GPU-composited cinematic showcase for COMBO MASTER skill achievements.
 * Pointer-events remain disabled so the player keeps full steering & turbo control.
 */
export const SnakeComboMasterCinematic: React.FC<SnakeComboMasterCinematicProps> = React.memo(
  ({ combo }) => {
    const prefersReduced = useReducedMotion()
    const def = combo ? SNAKE_SKILL_COMBOS[combo.comboId] : null

    return (
      <div className="pointer-events-none fixed inset-0 z-[39] overflow-hidden select-none">
        <AnimatePresence>
          {combo && def && (
            <motion.div
              key={combo.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="absolute inset-0 flex items-start justify-center pt-[10.5vh] md:pt-[11.5vh] px-4"
            >
              {/* Atmospheric edge-safe radial sweep */}
              {!prefersReduced && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: [0, 0.72, 0.3, 0] }}
                  transition={{ duration: 1.85, ease: 'easeOut' }}
                  className="absolute inset-0"
                  style={{
                    background: `radial-gradient(circle at 50% 18%, ${def.color}32 0%, ${def.secondaryColor}18 36%, transparent 68%)`,
                  }}
                />
              )}

              {/* Edge-only perimeter pulse */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.7, 0] }}
                transition={{ duration: 1.65, ease: 'easeOut' }}
                className="absolute inset-0"
                style={{
                  boxShadow: `inset 0 0 110px ${def.color}66, inset 0 0 36px ${def.secondaryColor}55`,
                }}
              />

              {/* Celebratory radial burst particles */}
              {!prefersReduced &&
                COMBO_SHARDS.map(sh => (
                  <motion.span
                    key={`cmb-shard-${sh.id}`}
                    initial={{ opacity: 0, x: 0, y: 0, scale: 0.4, rotate: 0 }}
                    animate={{
                      opacity: [0, 1, 0],
                      x: `${sh.txVw}vw`,
                      y: `${sh.tyVh}vh`,
                      scale: [0.45, 1.15, 0.3],
                      rotate: sh.rot,
                    }}
                    transition={{ duration: sh.dur, delay: sh.delay, ease: 'easeOut' }}
                    className="absolute top-[15vh] text-base md:text-xl drop-shadow-[0_0_10px_rgba(255,255,255,0.5)]"
                  >
                    {sh.id % 3 === 0 ? def.icon : sh.id % 2 === 0 ? '⚡' : '✨'}
                  </motion.span>
                ))}

              {/* Main COMBO MASTER Crest Banner */}
              <motion.div
                initial={
                  prefersReduced
                    ? { opacity: 0 }
                    : { opacity: 0, y: -28, scale: 0.82 }
                }
                animate={
                  prefersReduced
                    ? { opacity: 1 }
                    : {
                        opacity: [0, 1, 1, 0],
                        y: [-28, 0, 0, -14],
                        scale: [0.82, 1.05, 1, 0.96],
                      }
                }
                transition={{
                  duration: 2.15,
                  times: [0, 0.14, 0.82, 1],
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="relative max-w-md w-full rounded-3xl bg-slate-950/92 backdrop-blur-xl border-2 px-4 py-3 sm:px-5 sm:py-3.5 shadow-[0_24px_70px_-10px_rgba(2,6,23,0.95)] overflow-hidden"
                style={{
                  borderColor: `${def.color}bb`,
                  boxShadow: `0 0 54px -6px ${def.color}88, inset 0 1px 0 rgba(255,255,255,0.22)`,
                }}
              >
                {/* Animated top accent light bar */}
                <div
                  aria-hidden="true"
                  className="absolute inset-x-6 top-0 h-[2.5px] rounded-full"
                  style={{
                    background: `linear-gradient(90deg, transparent, ${def.color}, #ffffff, ${def.secondaryColor}, transparent)`,
                  }}
                />

                <div className="relative z-10 flex items-center gap-3.5">
                  {/* Animated Crest Medallion */}
                  <motion.div
                    initial={prefersReduced ? false : { rotate: -18, scale: 0.6 }}
                    animate={prefersReduced ? false : { rotate: [0, -6, 4, 0], scale: 1 }}
                    transition={{ duration: 0.55, ease: 'easeOut' }}
                    className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center text-2xl sm:text-3xl shrink-0 border-2 shadow-xl"
                    style={{
                      background: `linear-gradient(135deg, ${def.color}44, ${def.secondaryColor}33)`,
                      borderColor: `${def.color}cc`,
                      boxShadow: `0 0 24px ${def.color}77`,
                    }}
                  >
                    {def.icon}
                  </motion.div>

                  {/* Text Details */}
                  <div className="min-w-0 flex-1 text-left">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="text-[9.5px] font-black uppercase tracking-[0.18em] px-2 py-0.5 rounded-full border text-slate-950"
                        style={{
                          background: `linear-gradient(90deg, ${def.color}, ${def.secondaryColor})`,
                          borderColor: '#ffffff66',
                        }}
                      >
                        COMBO MASTER
                      </span>
                      {combo.comboCountInMatch > 1 && (
                        <span className="text-[9.5px] font-black px-1.5 py-0.5 rounded-full bg-white/12 border border-white/20 text-amber-200 tabular-nums">
                          {combo.comboCountInMatch}× NA PARTIDA
                        </span>
                      )}
                    </div>
                    <h3
                      className="text-base sm:text-lg font-black uppercase tracking-tight text-white truncate mt-0.5 play-display"
                      style={{ textShadow: `0 0 18px ${def.color}88` }}
                    >
                      {def.name}!
                    </h3>
                    <p className="text-[11px] font-semibold text-slate-200/95 truncate">
                      {def.description}
                    </p>
                  </div>

                  {/* Bonus Score Pill */}
                  <div
                    className="shrink-0 rounded-2xl px-2.5 py-1.5 border text-center"
                    style={{
                      background: `${def.color}26`,
                      borderColor: `${def.color}88`,
                    }}
                  >
                    <div className="text-[9px] font-black uppercase tracking-wider text-slate-200">
                      BÔNUS
                    </div>
                    <div
                      className="text-sm sm:text-base font-black tabular-nums leading-tight"
                      style={{ color: def.secondaryColor }}
                    >
                      +{combo.bonusScore}
                    </div>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    )
  }
)

SnakeComboMasterCinematic.displayName = 'SnakeComboMasterCinematic'
