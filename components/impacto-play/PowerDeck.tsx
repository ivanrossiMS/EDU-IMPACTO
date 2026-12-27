'use client'

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, Lock, Sparkles, X, Zap } from 'lucide-react'
import { PLAY_POWERS, type PlayPowerType } from '@/lib/impacto-play/types'
import { MAX_ENERGY, MAX_POWERS_PER_MATCH } from '@/lib/impacto-play/scoring'

interface PowerDeckProps {
  energy: number
  usedPowers: PlayPowerType[]
  activePowers?: PlayPowerType[]
  disabledAll?: boolean
  hasReserve?: boolean
  fenixEligible?: boolean
  fenixRestoreStreak?: number
  allowedPowerIds?: PlayPowerType[]
  variant?: 'rail' | 'bar'
  onActivate: (powerId: PlayPowerType) => void
}

const DEFAULT_ORDER: PlayPowerType[] = [
  'shield',
  'dica',
  'freeze',
  'turbo',
  'swap',
  'eliminate',
  'segunda_chance',
  'queima',
  'aposta_maxima',
  'reflexo_relampago',
  'fenix',
  'detector_pegadinha',
]

const POWER_CATEGORIES: Array<{ id: string; label: string; ids: PlayPowerType[] }> = [
  { id: 'question', label: 'Ajuda na Questão', ids: ['eliminate', 'dica', 'detector_pegadinha', 'swap'] },
  {
    id: 'defense',
    label: 'Defesa & Tempo',
    ids: ['shield', 'freeze', 'reflexo_relampago', 'segunda_chance', 'fenix'],
  },
  { id: 'bonus', label: 'Multiplicadores', ids: ['turbo', 'queima', 'aposta_maxima'] },
]

const SHORT_LABELS: Partial<Record<PlayPowerType, string>> = {
  shield: 'Escudo',
  dica: 'Dica IA',
  freeze: 'Congelar',
  turbo: 'Turbo',
  swap: 'Trocar',
  eliminate: '50 / 50',
  segunda_chance: '2ª Chance',
  queima: 'Supernova',
  aposta_maxima: 'Aposta 2×',
  reflexo_relampago: 'Reflexo',
  fenix: 'Fênix',
  detector_pegadinha: 'Radar IA',
}

interface PowerArtworkProps {
  id: PlayPowerType
  color: string
  active: boolean
  disabled: boolean
  size?: number
  reducedMotion: boolean
}

const PowerArtwork: React.FC<PowerArtworkProps> = ({
  id,
  color,
  active,
  disabled,
  size = 22,
  reducedMotion,
}) => {
  const strokeColor = active ? '#67e8f9' : disabled ? '#94a3b8' : color
  const fillTint = active ? 'rgba(103, 232, 249, 0.25)' : disabled ? 'rgba(148, 163, 184, 0.12)' : `${color}33`

  const animateProps =
    !disabled && !reducedMotion
      ? active
        ? { scale: [1, 1.12, 1], rotate: id === 'freeze' ? [0, 12, -12, 0] : [0, -4, 4, 0] }
        : undefined
      : undefined

  const transitionProps = active
    ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' as const }
    : { type: 'spring' as const, stiffness: 420, damping: 20 }

  return (
    <motion.div
      animate={animateProps}
      transition={transitionProps}
      className="inline-flex items-center justify-center shrink-0"
    >
      {id === 'shield' && (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 2.5L4.5 5.8V11.6C4.5 16.5 7.7 20.8 12 22C16.3 20.8 19.5 16.5 19.5 11.6V5.8L12 2.5Z"
            fill={fillTint}
            stroke={strokeColor}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M12 5.4V18.6M8.5 10.5L12 7.8L15.5 10.5"
            stroke={strokeColor}
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.85"
          />
        </svg>
      )}

      {id === 'dica' && (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 2.2V3.8M4.8 5.2L6 6.4M19.2 5.2L18 6.4M3.2 12H4.8M19.2 12H20.8"
            stroke={strokeColor}
            strokeWidth="1.7"
            strokeLinecap="round"
            opacity={disabled ? 0.5 : 0.9}
          />
          <path
            d="M9 17.2H15M9.8 20H14.2M12 6C8.9 6 6.8 8.3 6.8 11C6.8 12.9 7.8 14.3 8.9 15.4C9.4 15.9 9.7 16.5 9.8 17.2H14.2C14.3 16.5 14.6 15.9 15.1 15.4C16.2 14.3 17.2 12.9 17.2 11C17.2 8.3 15.1 6 12 6Z"
            fill={fillTint}
            stroke={strokeColor}
            strokeWidth="1.85"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="11" r="1.4" fill={strokeColor} />
        </svg>
      )}

      {id === 'freeze' && (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <polygon
            points="12,7.5 15.9,9.75 15.9,14.25 12,16.5 8.1,14.25 8.1,9.75"
            fill={fillTint}
            stroke={strokeColor}
            strokeWidth="1.4"
          />
          <path
            d="M12 2.5V21.5M3.8 7.2L20.2 16.8M20.2 7.2L3.8 16.8M9.8 4.2L12 6.2L14.2 4.2M9.8 19.8L12 17.8L14.2 19.8M5 10.2L7.5 9.4L6.8 6.8M19 13.8L16.5 14.6L17.2 17.2M19 10.2L16.5 9.4L17.2 6.8M5 13.8L7.5 14.6L6.8 17.2"
            stroke={strokeColor}
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {id === 'turbo' && (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M13.6 2.5L5.2 13.2H11.5L10.4 21.5L18.8 10.8H12.5L13.6 2.5Z"
            fill={fillTint}
            stroke={strokeColor}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M3.5 8H6.5M17.5 16H20.5"
            stroke={strokeColor}
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.85"
          />
        </svg>
      )}

      {id === 'swap' && (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect
            x="3.5"
            y="4.5"
            width="17"
            height="15"
            rx="4"
            fill={fillTint}
            stroke={strokeColor}
            strokeWidth="1.4"
            opacity="0.55"
          />
          <path
            d="M7 9.5H17M14.2 6.8L17 9.5L14.2 12.2M17 14.5H7M9.8 11.8L7 14.5L9.8 17.2"
            stroke={strokeColor}
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {id === 'eliminate' && (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="6.5" cy="7.5" r="2.6" fill={fillTint} stroke={strokeColor} strokeWidth="1.8" />
          <circle cx="6.5" cy="16.5" r="2.6" fill={fillTint} stroke={strokeColor} strokeWidth="1.8" />
          <path
            d="M8.7 9.2L19.5 17.2M8.7 14.8L19.5 6.8"
            stroke={strokeColor}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path
            d="M15.5 12H20.5"
            stroke={strokeColor}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray="1.5 2.5"
            opacity="0.8"
          />
        </svg>
      )}

      {id === 'segunda_chance' && (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12.3" cy="12.5" r="6.8" fill={fillTint} />
          <path
            d="M6.2 8.5C7.6 5.9 10.3 4.4 13.4 4.7C17.2 5 20 8.2 20 12C20 15.9 16.9 19 13 19C10.2 19 7.8 17.3 6.7 14.9"
            stroke={strokeColor}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path
            d="M5.2 5.2L5.8 9L9.5 8.5"
            stroke={strokeColor}
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text
            x="12.6"
            y="12.7"
            textAnchor="middle"
            dominantBaseline="central"
            fill={strokeColor}
            fontSize="9"
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
          >
            2
          </text>
        </svg>
      )}

      {id === 'queima' && (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12.6 2.8C12.6 2.8 17.8 7 17.8 12.6C17.8 16.8 15.1 20.2 12 20.2C8.9 20.2 6.2 17.4 6.2 13.6C6.2 10.8 7.7 8.4 9 7.2C9 9.2 10.3 10.2 10.3 10.2C10.3 10.2 10.2 6.2 12.6 2.8Z"
            fill={fillTint}
            stroke={strokeColor}
            strokeWidth="1.85"
            strokeLinejoin="round"
          />
          <path
            d="M12 12.2C13.6 13.6 14.2 15.2 14.2 16.4C14.2 17.8 13.2 18.8 12 18.8C10.8 18.8 9.8 17.8 9.8 16.4C9.8 15.1 10.6 13.6 12 12.2Z"
            fill="#fde047"
            opacity={disabled ? 0.4 : 0.9}
          />
          <circle cx="18.2" cy="5.5" r="1.1" fill={strokeColor} opacity={disabled ? 0.35 : 0.9} />
        </svg>
      )}

      {id === 'aposta_maxima' && (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8.8" fill={fillTint} stroke={strokeColor} strokeWidth="1.75" />
          <circle cx="12" cy="12" r="5.1" stroke={strokeColor} strokeWidth="1.5" strokeDasharray="2.5 2" />
          <path
            d="M12 1.8V5.2M12 18.8V22.2M1.8 12H5.2M18.8 12H22.2"
            stroke={strokeColor}
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <polygon points="12,9.2 14.8,12 12,14.8 9.2,12" fill="#fde047" opacity={disabled ? 0.45 : 0.95} />
        </svg>
      )}

      {id === 'reflexo_relampago' && (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="13" r="8.2" fill={fillTint} stroke={strokeColor} strokeWidth="1.8" />
          <path
            d="M9.5 2.8H14.5M12 2.8V4.8M18 6.5L19.6 4.9"
            stroke={strokeColor}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M12.9 8.2L9.4 13.3H12.2L11.1 17.8L14.6 12.7H11.8L12.9 8.2Z"
            fill="#67e8f9"
            stroke={strokeColor}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {id === 'fenix' && (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 3.2C13.6 5.6 13.8 8.1 12 10.2C10.2 8.1 10.4 5.6 12 3.2Z"
            fill="#fde047"
            stroke={strokeColor}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M12 10.2C8.5 8.5 4.8 6.2 3 4.2C3.6 8.4 5.6 11.8 9.2 13.8C7.2 15.2 6.8 18 8.6 20.6C10.1 18.8 11.2 17.6 12 16.6C12.8 17.6 13.9 18.8 15.4 20.6C17.2 18 16.8 15.2 14.8 13.8C18.4 11.8 20.4 8.4 21 4.2C19.2 6.2 15.5 8.5 12 10.2Z"
            fill={fillTint}
            stroke={strokeColor}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {id === 'detector_pegadinha' && (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M6.5 6V12.2C6.5 15.5 9 18 12 18C15 18 17.5 15.5 17.5 12.2V6"
            stroke={strokeColor}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path d="M5.2 6H8.2M15.8 6H18.8" stroke="#fde047" strokeWidth="2.1" strokeLinecap="round" />
          <path
            d="M9.6 3.5C11 2.4 13 2.4 14.4 3.5M10.4 6.2C11.3 5.5 12.7 5.5 13.6 6.2"
            stroke={strokeColor}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="12" cy="11.5" r="2.1" fill={fillTint} stroke={strokeColor} strokeWidth="1.4" />
        </svg>
      )}
    </motion.div>
  )
}

export const PowerDeck: React.FC<PowerDeckProps> = ({
  energy,
  usedPowers,
  activePowers = [],
  disabledAll = false,
  hasReserve = true,
  fenixEligible = true,
  fenixRestoreStreak = 0,
  allowedPowerIds = DEFAULT_ORDER,
  variant = 'bar',
  onActivate,
}) => {
  const reducedMotion = Boolean(useReducedMotion())
  const limitReached = usedPowers.length >= MAX_POWERS_PER_MATCH
  const drawerRef = useRef<HTMLDialogElement>(null)
  const drawerPanelRef = useRef<HTMLDivElement>(null)
  const drawerTitleId = useId()
  const [drawerOpen, setDrawerOpen] = useState(false)

  const openDrawer = useCallback(() => {
    const dialog = drawerRef.current
    if (!dialog || dialog.open) return
    dialog.showModal()
    setDrawerOpen(true)
  }, [])

  const closeDrawer = useCallback(() => {
    const dialog = drawerRef.current
    if (!dialog || !dialog.open) return
    dialog.close()
  }, [])

  useEffect(() => {
    const dialog = drawerRef.current
    if (!dialog) return

    const handleClose = () => setDrawerOpen(false)
    dialog.addEventListener('close', handleClose)

    // Fallback for browsers without native `closedby="any"` support (e.g. Safari)
    const needsFallback = !('closedBy' in HTMLDialogElement.prototype)
    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return
      const panel = drawerPanelRef.current
      if (!panel) {
        dialog.close()
        return
      }
      const rect = panel.getBoundingClientRect()
      const insidePanel =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width
      if (!insidePanel) {
        dialog.close()
      }
    }

    if (needsFallback) {
      dialog.addEventListener('click', handleBackdropClick)
    }

    return () => {
      dialog.removeEventListener('close', handleClose)
      if (needsFallback) {
        dialog.removeEventListener('click', handleBackdropClick)
      }
    }
  }, [])

  const groupedPowers = useMemo(() => {
    const allowedSet = new Set(allowedPowerIds)
    const categorized = POWER_CATEGORIES.map(cat => ({
      ...cat,
      items: cat.ids.filter(id => allowedSet.has(id) && Boolean(PLAY_POWERS[id])),
    })).filter(cat => cat.items.length > 0)

    const covered = new Set(categorized.flatMap(c => c.items))
    const extras = allowedPowerIds.filter(id => !covered.has(id) && Boolean(PLAY_POWERS[id]))
    if (extras.length > 0) {
      categorized.push({ id: 'other', label: 'Outros', ids: extras, items: extras })
    }
    return categorized
  }, [allowedPowerIds])

  const getPowerState = useCallback(
    (pid: PlayPowerType) => {
      const p = PLAY_POWERS[pid]
      const isUsed = usedPowers.includes(pid)
      const isActive = activePowers.includes(pid)
      const noReserveForSwap = pid === 'swap' && !hasReserve
      const fenixNotReady = pid === 'fenix' && !fenixEligible
      const maxBetArmed = activePowers.includes('aposta_maxima')
      const defenseArmed = activePowers.includes('shield') || activePowers.includes('segunda_chance')
      const conflictWithMaxBet =
        (pid === 'aposta_maxima' && defenseArmed) ||
        ((pid === 'shield' || pid === 'segunda_chance') && maxBetArmed)
      const enoughEnergy = energy >= p.cost
      const isDisabled =
        disabledAll ||
        isUsed ||
        limitReached ||
        !enoughEnergy ||
        noReserveForSwap ||
        fenixNotReady ||
        conflictWithMaxBet
      return {
        p,
        isUsed,
        isActive,
        enoughEnergy,
        isDisabled,
        fenixNotReady,
        conflictWithMaxBet,
      }
    },
    [activePowers, disabledAll, energy, fenixEligible, hasReserve, limitReached, usedPowers]
  )

  if (allowedPowerIds.length === 0) {
    return (
      <div className="flex items-center justify-center gap-2 py-2 px-3 rounded-[14px] bg-slate-900/60 border border-white/10 text-xs font-semibold text-slate-300">
        <span>Modo Clássico — poderes desativados</span>
      </div>
    )
  }

  const barGridCols =
    allowedPowerIds.length <= 2
      ? 'grid-cols-2'
      : allowedPowerIds.length === 3
        ? 'grid-cols-3'
        : allowedPowerIds.length === 4
          ? 'grid-cols-4'
          : allowedPowerIds.length <= 8
            ? 'grid-cols-4 sm:grid-cols-8'
            : 'grid-cols-4 sm:grid-cols-6'

  const energyBadge = (
    <motion.div
      animate={energy > 0 && !reducedMotion ? { scale: [1, 1.08, 1] } : undefined}
      transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
      className="h-6 w-6 rounded-[8px] bg-gradient-to-br from-amber-400/25 to-orange-500/20 border border-amber-300/40 flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(251,191,36,0.28)]"
    >
      <Zap size={13} className="fill-amber-300 text-amber-300" />
    </motion.div>
  )

  const renderEnergySegments = (segmentClass: string) => (
    <div
      className={`flex items-center gap-1 ${variant === 'rail' ? 'flex-1 min-w-0' : ''}`}
      aria-label={`Energia ${energy} de ${MAX_ENERGY}`}
    >
      {Array.from({ length: MAX_ENERGY }).map((_, idx) => {
        const filled = idx < energy
        return (
          <motion.div
            key={idx}
            initial={false}
            animate={
              filled && !reducedMotion
                ? { scaleY: [0.85, 1.15, 1], opacity: 1 }
                : { scaleY: 1, opacity: filled ? 1 : 0.45 }
            }
            transition={{ duration: 0.32, delay: idx * 0.03 }}
            className={`h-2.5 ${segmentClass} -skew-x-12 rounded-[3px] border transition-colors ${
              filled
                ? 'bg-gradient-to-t from-amber-500 via-amber-300 to-yellow-200 border-yellow-200/75 shadow-[0_0_10px_rgba(251,191,36,0.55)]'
                : 'bg-slate-800/90 border-white/10'
            }`}
          />
        )
      })}
    </div>
  )

  const usesBadge = (
    <span
      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border tabular-nums whitespace-nowrap ${
        limitReached
          ? 'bg-white/[0.04] border-white/10 text-slate-400'
          : 'bg-violet-500/15 border-violet-400/35 text-violet-200'
      }`}
    >
      {usedPowers.length}/{MAX_POWERS_PER_MATCH} usos
    </span>
  )

  const powersDrawerButton = (
    <button
      type="button"
      onClick={openDrawer}
      aria-expanded={drawerOpen}
      aria-label="Abrir detalhes dos poderes"
      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-gradient-to-r from-cyan-500/15 to-violet-500/15 hover:from-cyan-500/25 hover:to-violet-500/25 border border-cyan-300/30 text-cyan-100 transition-all cursor-pointer shadow-sm shrink-0"
    >
      <Sparkles size={10} className="text-cyan-300" />
      <span>Poderes</span>
    </button>
  )

  return (
    <>
      <div className={variant === 'bar' ? 'space-y-2.5' : 'space-y-3'}>
        {/* Modern Plasma Energy Header */}
        {variant === 'rail' ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {energyBadge}
                {renderEnergySegments('flex-1 max-w-8')}
              </div>
              <span className="text-xs font-black text-amber-200 tabular-nums tracking-tight shrink-0">
                {energy}/{MAX_ENERGY}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              {usesBadge}
              {powersDrawerButton}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 shrink-0">
              {energyBadge}
              {renderEnergySegments('w-3.5 sm:w-5')}
              <span className="text-xs font-black text-amber-200 tabular-nums tracking-tight">
                {energy}/{MAX_ENERGY}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {usesBadge}
              {powersDrawerButton}
            </div>
          </div>
        )}

        {/* BAR VARIANT: 4x2 (mobile) / 8x1 (desktop) Expressive Arcade Squircle Grid */}
        {variant === 'bar' ? (
          <div className={`grid ${barGridCols} gap-1.5`} role="group" aria-label="Barra de poderes">
            {allowedPowerIds.map(pid => {
              if (!PLAY_POWERS[pid]) return null
              const { p, isUsed, isActive, enoughEnergy, isDisabled, fenixNotReady, conflictWithMaxBet } =
                getPowerState(pid)
              const shortLabel = SHORT_LABELS[pid] ?? p.label
              const hintSuffix = fenixNotReady
                ? ' (disponível após perder combo ≥ 2)'
                : conflictWithMaxBet
                  ? ' (incompatível com Aposta Máxima/Defesa ativa)'
                  : pid === 'fenix' && fenixRestoreStreak >= 2
                    ? ` (restaura combo ${fenixRestoreStreak}×)`
                    : ''

              return (
                <motion.button
                  key={pid}
                  type="button"
                  disabled={isDisabled}
                  whileHover={!isDisabled && !reducedMotion ? { y: -2, scale: 1.03 } : undefined}
                  whileTap={!isDisabled && !reducedMotion ? { scale: 0.93 } : undefined}
                  onClick={() => onActivate(pid)}
                  title={`${p.label} (${p.cost}⚡) — ${p.shortDesc}${hintSuffix}`}
                  aria-label={`${p.label}, custo ${p.cost} de energia. ${p.shortDesc}${hintSuffix}`}
                  className={`group relative h-[58px] rounded-[14px] border px-1.5 pt-2 pb-1.5 flex flex-col items-center justify-between transition-all overflow-hidden ${
                    isActive
                      ? 'bg-gradient-to-b from-cyan-500/25 to-slate-900/95 border-cyan-300/85 shadow-[0_0_20px_rgba(34,211,238,0.35)]'
                      : !isDisabled
                        ? 'bg-slate-900/85 hover:bg-slate-800/95 border-white/15 hover:border-white/35 cursor-pointer'
                        : isUsed
                          ? 'bg-slate-950/55 border-emerald-500/20 opacity-45 cursor-not-allowed'
                          : 'bg-slate-950/55 border-white/8 opacity-40 saturate-50 cursor-not-allowed'
                  }`}
                  style={
                    !isDisabled && !isActive
                      ? {
                          boxShadow: `0 6px 16px -8px ${p.glow}, inset 0 1px 0 rgba(255,255,255,0.12)`,
                        }
                      : undefined
                  }
                >
                  {/* Subtle top ambient aura */}
                  {!isDisabled && (
                    <div
                      className="absolute inset-0 opacity-20 group-hover:opacity-40 transition-opacity pointer-events-none"
                      style={{
                        background: `radial-gradient(circle at 50% 15%, ${p.color}, transparent 72%)`,
                      }}
                    />
                  )}

                  {/* Active animated halo */}
                  {isActive && !reducedMotion && (
                    <motion.div
                      animate={{ opacity: [0.35, 0.85, 0.35] }}
                      transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute inset-0 rounded-[14px] border border-cyan-300/80 pointer-events-none"
                    />
                  )}

                  {/* Top-right Cost / Status Micro-Pill */}
                  <div className="absolute top-1 right-1 z-20">
                    {isActive ? (
                      <span className="px-1 py-0.5 rounded-[5px] bg-cyan-400 text-slate-950 text-[8px] font-black uppercase leading-none shadow-sm">
                        On
                      </span>
                    ) : isUsed ? (
                      <span className="h-3.5 w-3.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 flex items-center justify-center text-emerald-300">
                        <Check size={8} strokeWidth={3} />
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded-[5px] text-[8.5px] font-black leading-none tabular-nums border ${
                          enoughEnergy && !limitReached
                            ? 'bg-amber-400/15 border-amber-300/40 text-amber-200'
                            : 'bg-slate-900/85 border-white/10 text-slate-400'
                        }`}
                      >
                        {!enoughEnergy && <Lock size={7} />}
                        {p.cost}⚡
                      </span>
                    )}
                  </div>

                  {/* Centered Expressive Icon */}
                  <div className="relative z-10 flex items-center justify-center pt-0.5 group-hover:scale-110 transition-transform duration-200">
                    <PowerArtwork
                      id={pid}
                      color={p.color}
                      active={isActive}
                      disabled={isDisabled}
                      size={22}
                      reducedMotion={reducedMotion}
                    />
                  </div>

                  {/* Crisp 1-word label for instant recognition */}
                  <span
                    className={`relative z-10 w-full text-center text-[10px] font-extrabold leading-none tracking-tight truncate ${
                      isActive ? 'text-cyan-100' : !isDisabled ? 'text-slate-100' : 'text-slate-400'
                    }`}
                  >
                    {shortLabel}
                  </span>
                </motion.button>
              )
            })}
          </div>
        ) : (
          /* RAIL VARIANT: Grouped & Animated Desktop Sidebar */
          <div className="space-y-3">
            {groupedPowers.map(group => (
              <div key={group.id} className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-0.5">
                  {group.label}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {group.items.map(pid => {
                    const { p, isUsed, isActive, enoughEnergy, isDisabled, fenixNotReady, conflictWithMaxBet } =
                      getPowerState(pid)
                    const extraDesc = fenixNotReady
                      ? 'Requer perda de combo ≥ 2'
                      : conflictWithMaxBet
                        ? 'Bloqueado pela Aposta Máxima'
                        : pid === 'fenix' && fenixRestoreStreak >= 2
                          ? `Restaura combo ${fenixRestoreStreak}×!`
                          : p.shortDesc

                    return (
                      <motion.button
                        key={pid}
                        type="button"
                        disabled={isDisabled}
                        whileHover={!isDisabled && !reducedMotion ? { y: -2, scale: 1.02 } : undefined}
                        whileTap={!isDisabled && !reducedMotion ? { scale: 0.96 } : undefined}
                        onClick={() => onActivate(pid)}
                        title={`${p.label} (${p.cost}⚡): ${p.desc}`}
                        className={`group relative rounded-[14px] border px-2.5 py-2 text-left transition-all overflow-hidden ${
                          isActive
                            ? 'bg-gradient-to-br from-cyan-500/20 to-slate-900/95 border-cyan-300/80 shadow-[0_0_18px_rgba(34,211,238,0.28)]'
                            : !isDisabled
                              ? 'bg-slate-900/85 hover:bg-slate-800/95 border-white/15 hover:border-white/30 cursor-pointer'
                              : isUsed
                                ? 'bg-slate-950/55 border-emerald-500/20 opacity-45 cursor-not-allowed'
                                : 'bg-slate-950/55 border-white/8 opacity-40 saturate-50 cursor-not-allowed'
                        }`}
                        style={
                          !isDisabled && !isActive
                            ? {
                                boxShadow: `0 6px 16px -8px ${p.glow}, inset 0 1px 0 rgba(255,255,255,0.1)`,
                              }
                            : undefined
                        }
                      >
                        {!isDisabled && (
                          <div
                            className="absolute inset-0 opacity-15 group-hover:opacity-35 transition-opacity pointer-events-none"
                            style={{
                              background: `radial-gradient(circle at 20% 20%, ${p.color}, transparent 75%)`,
                            }}
                          />
                        )}

                        <div className="relative z-10 flex items-center justify-between gap-1 mb-1">
                          <PowerArtwork
                            id={pid}
                            color={p.color}
                            active={isActive}
                            disabled={isDisabled}
                            size={19}
                            reducedMotion={reducedMotion}
                          />

                          {isActive ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[6px] bg-cyan-400 text-slate-950 text-[9px] font-black uppercase">
                              Ativo
                            </span>
                          ) : isUsed ? (
                            <span className="h-4 w-4 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300">
                              <Check size={10} strokeWidth={3} />
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[6px] text-[10px] font-black tabular-nums border ${
                                enoughEnergy && !limitReached
                                  ? 'bg-amber-400/15 border-amber-300/40 text-amber-200'
                                  : 'bg-slate-900/80 border-white/10 text-slate-400'
                              }`}
                            >
                              {!enoughEnergy && <Lock size={8} />}
                              {p.cost}⚡
                            </span>
                          )}
                        </div>

                        <div className="relative z-10 text-[11px] font-extrabold text-slate-100 leading-tight truncate">
                          {p.label}
                        </div>
                        <div className="relative z-10 text-[10px] text-slate-400 leading-tight truncate mt-0.5">
                          {extraDesc}
                        </div>
                      </motion.button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Native <dialog> Arsenal Drawer (On-Demand Disclosure with Light-Dismiss) */}
      <dialog
        ref={drawerRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        aria-labelledby={drawerTitleId}
        className="play-command-drawer"
      >
        <div
          ref={drawerPanelRef}
          className="mx-auto w-full max-w-lg sm:mb-6 rounded-t-3xl sm:rounded-3xl bg-slate-950/95 border border-white/15 shadow-2xl backdrop-blur-2xl p-4 sm:p-5 space-y-4 max-h-[82dvh] overflow-y-auto"
        >
          {/* Drawer Handle (mobile) + Header */}
          <div className="space-y-3">
            <div className="mx-auto h-1 w-10 rounded-full bg-white/20 sm:hidden" />
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 id={drawerTitleId} className="text-sm font-black text-white tracking-tight flex items-center gap-1.5">
                  <Sparkles size={15} className="text-cyan-300" />
                  Arsenal de Poderes
                </h2>
                <p className="text-[11px] text-slate-400">
                  Energia: <span className="text-amber-300 font-bold tabular-nums">{energy}/{MAX_ENERGY}⚡</span>
                  {' · '}
                  Usados: <span className="text-violet-300 font-bold tabular-nums">{usedPowers.length}/{MAX_POWERS_PER_MATCH}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Fechar arsenal de poderes"
                className="h-8 w-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-slate-300 cursor-pointer transition-colors"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Categorized Powers List */}
          <div className="space-y-4">
            {groupedPowers.map(group => (
              <div key={group.id} className="space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  {group.label}
                </div>
                <div className="space-y-1.5">
                  {group.items.map(pid => {
                    const { p, isUsed, isActive, enoughEnergy, isDisabled } = getPowerState(pid)

                    return (
                      <button
                        key={pid}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          onActivate(pid)
                          closeDrawer()
                        }}
                        className={`w-full rounded-[14px] border px-3 py-2.5 flex items-center gap-3 text-left transition-all ${
                          isActive
                            ? 'bg-cyan-500/15 border-cyan-300/75'
                            : !isDisabled
                              ? 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10 hover:border-white/25 cursor-pointer'
                              : 'bg-white/[0.02] border-white/5 opacity-45 cursor-not-allowed'
                        }`}
                      >
                        <div className="h-10 w-10 rounded-[12px] bg-slate-900/90 border border-white/12 flex items-center justify-center shrink-0">
                          <PowerArtwork
                            id={pid}
                            color={p.color}
                            active={isActive}
                            disabled={isDisabled}
                            size={22}
                            reducedMotion={reducedMotion}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-white">{p.label}</span>
                            {isActive && (
                              <span className="px-1.5 py-0.5 rounded-[6px] bg-cyan-400 text-slate-950 text-[9px] font-black uppercase">
                                Ativo
                              </span>
                            )}
                            {isUsed && (
                              <span className="px-1.5 py-0.5 rounded-[6px] bg-emerald-500/15 text-emerald-300 text-[9px] font-bold uppercase">
                                Usado
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 leading-snug mt-0.5">{p.desc}</p>
                        </div>

                        <div className="shrink-0">
                          {isUsed ? (
                            <Check size={15} className="text-emerald-400" />
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-[8px] text-[11px] font-black tabular-nums border ${
                                enoughEnergy && !limitReached
                                  ? 'bg-amber-400/15 border-amber-300/40 text-amber-200'
                                  : 'bg-white/[0.03] border-white/10 text-slate-500'
                              }`}
                            >
                              {!enoughEnergy && <Lock size={10} />}
                              {p.cost}⚡
                            </span>
                          )}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </dialog>
    </>
  )
}
