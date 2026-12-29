'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion'
import {
  CheckCircle2,
  Crown,
  Flame,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import {
  CinematicRewardCanvas,
  type RewardBurstRequest,
} from '@/components/impacto-play/CinematicRewardCanvas'
import {
  SnakeCosmeticArtwork,
  SnakeLiveStageCanvas,
} from '@/components/impacto-play/snake/SnakeCosmeticArtwork'
import {
  SNAKE_RARITY_META,
  getHighestSnakeRarity,
  type SnakeCatalogItem,
} from '@/lib/impacto-play/snake/cosmeticsMeta'
import type { SnakeCosmeticsSelection } from '@/lib/impacto-play/snake/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

function useModalDialogSync(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null)
  const pointerDownOutside = useRef(false)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return

    if (open && !dialog.open) {
      try {
        dialog.showModal()
      } catch {
        // Ignore if already open
      }
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  const handleClose = () => {
    if (open) onClose()
  }

  const isOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = ref.current
    if (!dialog) return false
    const r = dialog.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    pointerDownOutside.current = isOutside(e)
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if (pointerDownOutside.current && isOutside(e)) {
      ref.current?.close()
    }
    pointerDownOutside.current = false
  }

  return { ref, handleClose, handlePointerDown, handlePointerUp }
}

const CATEGORY_LABEL: Record<string, string> = {
  skin: 'Skin 3D',
  head: 'Cabeça',
  hat: 'Acessório',
  trail: 'Rastro Turbo',
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. PURCHASE CONFIRMATION DIALOG (Single item OR Combo unlock)
// ─────────────────────────────────────────────────────────────────────────────
interface SnakePurchaseConfirmDialogProps {
  open: boolean
  items: SnakeCatalogItem[]
  previewCosmetics: SnakeCosmeticsSelection
  avatarUrl?: string
  currentCoins: number
  busy: boolean
  onConfirm: (autoEquip: boolean) => void
  onClose: () => void
}

export const SnakePurchaseConfirmDialog: React.FC<SnakePurchaseConfirmDialogProps> = ({
  open,
  items,
  previewCosmetics,
  avatarUrl,
  currentCoins,
  busy,
  onConfirm,
  onClose,
}) => {
  const { ref, handleClose, handlePointerDown, handlePointerUp } = useModalDialogSync(open, onClose)
  const totalCost = items.reduce((sum, it) => sum + Number(it.priceCoins || 0), 0)
  const balanceAfter = Math.max(0, currentCoins - totalCost)
  const canAfford = currentCoins >= totalCost
  const isCombo = items.length > 1
  const mainItem = items[0]
  const highestRarity = getHighestSnakeRarity(items)
  const rarityMeta = SNAKE_RARITY_META[highestRarity]

  return (
    <dialog
      ref={ref}
      aria-labelledby="snake-purchase-dialog-title"
      onClose={handleClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: 'any' } as any)}
      className="play-dialog w-full max-w-lg"
    >
      {open && mainItem && (
        <div className="play-card rounded-[2rem] p-5 sm:p-7 border border-white/20 shadow-[0_24px_80px_rgba(0,0,0,0.85)] space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider',
                  rarityMeta.pillClass
                )}
              >
                <span>{rarityMeta.symbol}</span>
                <span>{isCombo ? `${items.length} Itens • ${rarityMeta.label}` : `${CATEGORY_LABEL[mainItem.category]} • ${rarityMeta.label}`}</span>
              </span>
              <h1 id="snake-purchase-dialog-title" className="text-xl sm:text-2xl font-black text-white play-display">
                {isCombo ? 'Desbloquear Visual Completo?' : `Desbloquear ${mainItem.name}?`}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => ref.current?.close()}
              aria-label="Fechar janela de compra"
              className="p-2 rounded-xl bg-slate-900/90 border border-white/15 text-slate-300 hover:text-white cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          {/* Live Composed Snake Preview */}
          <div className="rounded-3xl bg-slate-950/75 border border-white/12 p-4 flex flex-col sm:flex-row items-center gap-4">
            <div
              className="w-full sm:w-48 h-28 rounded-2xl border border-white/12 overflow-hidden shrink-0"
              style={{ background: rarityMeta.spotlightBg }}
            >
              <SnakeLiveStageCanvas
                cosmetics={previewCosmetics}
                avatarUrl={avatarUrl}
                mass={360}
                turbo={mainItem.category === 'trail'}
                width={320}
                height={180}
                transparentBg
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex-1 space-y-2 text-center sm:text-left min-w-0 w-full">
              {isCombo ? (
                <ul className="space-y-1.5 text-xs text-slate-200">
                  {items.map(it => (
                    <li key={it.key} className="flex items-center justify-between gap-2">
                      <span className="font-bold truncate">
                        {CATEGORY_LABEL[it.category]}: {it.name}
                      </span>
                      <span className="text-amber-300 font-black shrink-0 tabular-nums">{it.priceCoins} 🪙</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <>
                  <div className="text-sm font-black text-white">{mainItem.name}</div>
                  <p className="text-xs text-slate-300 leading-relaxed">{mainItem.description}</p>
                </>
              )}
            </div>
          </div>

          {/* Wallet Calculation */}
          <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-950/80 border border-white/12 p-3.5 text-center">
            <div>
              <span className="text-[10px] font-black uppercase text-slate-400 block">Seu Saldo</span>
              <span className="text-base font-black text-white tabular-nums">{currentCoins} 🪙</span>
            </div>
            <div>
              <span className="text-[10px] font-black uppercase text-amber-300 block">Valor</span>
              <span className="text-base font-black text-amber-300 tabular-nums">-{totalCost} 🪙</span>
            </div>
            <div>
              <span className="text-[10px] font-black uppercase text-slate-400 block">Restará</span>
              <span
                className={cn(
                  'text-base font-black tabular-nums',
                  canAfford ? 'text-emerald-300' : 'text-rose-400'
                )}
              >
                {canAfford ? `${balanceAfter} 🪙` : 'Insuficiente'}
              </span>
            </div>
          </div>

          {!canAfford ? (
            <div className="rounded-2xl bg-rose-500/15 border border-rose-400/35 p-3.5 text-xs text-rose-200 font-semibold text-center">
              Faltam <strong>{totalCost - currentCoins} moedas</strong>! Jogue partidas de Arena Snake, Treino Solo ou conclua Missões para ganhar mais moedas.
            </div>
          ) : null}

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            {canAfford && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onConfirm(true)}
                  className="flex-1 min-h-11 py-3 px-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-pink-500 hover:brightness-110 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer disabled:opacity-50"
                >
                  <Sparkles size={16} />
                  <span>{busy ? 'Desbloqueando...' : 'Comprar & Equipar Agora'}</span>
                </button>
                {!isCombo && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onConfirm(false)}
                    className="min-h-11 py-3 px-4 rounded-2xl bg-white/10 hover:bg-white/18 border border-white/18 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <ShoppingBag size={14} />
                    <span>Só Guardar</span>
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              autoFocus
              onClick={() => ref.current?.close()}
              className="min-h-11 py-3 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-slate-200 font-bold text-xs cursor-pointer"
            >
              {canAfford ? 'Cancelar' : 'Entendi'}
            </button>
          </div>
        </div>
      )}
    </dialog>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. HOLOGRAPHIC COLLECTIBLE SHOWCASE MODAL ("MODO VITRINE")
// ─────────────────────────────────────────────────────────────────────────────
interface SnakeShowcaseDialogProps {
  open: boolean
  displayName: string
  level: number
  duelWins: number
  snakeWins: number
  avatarUrl?: string
  draft: SnakeCosmeticsSelection
  catalog: SnakeCatalogItem[]
  ownedCount: number
  onClose: () => void
}

export const SnakeShowcaseDialog: React.FC<SnakeShowcaseDialogProps> = ({
  open,
  displayName,
  level,
  duelWins,
  snakeWins,
  avatarUrl,
  draft,
  catalog,
  ownedCount,
  onClose,
}) => {
  const { ref, handleClose, handlePointerDown, handlePointerUp } = useModalDialogSync(open, onClose)
  const byKey = new Map(catalog.map(c => [c.key, c]))
  const sk = byKey.get(`skin:${draft.skinId}`)
  const hd = byKey.get(`head:${draft.headId}`)
  const ht = byKey.get(`hat:${draft.hatId}`)
  const tr = byKey.get(`trail:${draft.trailId}`)
  const rarity = SNAKE_RARITY_META[getHighestSnakeRarity([sk, hd, ht, tr])]

  return (
    <dialog
      ref={ref}
      aria-labelledby="snake-showcase-dialog-title"
      onClose={handleClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: 'any' } as any)}
      className="play-dialog w-full max-w-md"
    >
      {open && (
        <div
          className="play-card rounded-[2.25rem] p-6 sm:p-7 border-2 text-center space-y-5 relative overflow-hidden"
          style={{
            borderColor: `${rarity.auraHex}88`,
            boxShadow: `0 0 80px ${rarity.auraHex}44, 0 28px 64px rgba(0,0,0,0.85)`,
          }}
        >
          <div className="flex items-center justify-between">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider',
                rarity.pillClass
              )}
            >
              <Crown size={11} /> Card Arena Snake
            </span>
            <button
              type="button"
              autoFocus
              onClick={() => ref.current?.close()}
              aria-label="Fechar vitrine"
              className="p-2 rounded-xl bg-slate-900/90 border border-white/15 text-slate-300 hover:text-white cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          <div
            className="rounded-3xl border border-white/15 overflow-hidden shadow-2xl"
            style={{ background: rarity.spotlightBg }}
          >
            <SnakeLiveStageCanvas
              cosmetics={draft}
              avatarUrl={avatarUrl}
              mass={480}
              turbo
              width={480}
              height={240}
              transparentBg
              className="w-full h-48 object-cover"
            />
          </div>

          <div className="space-y-2">
            <h1 id="snake-showcase-dialog-title" className="text-2xl font-black text-white play-display">
              {displayName}
            </h1>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <TierBadge wins={duelWins + snakeWins} size="sm" />
              <span className="px-3 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-black">
                Nível {level}
              </span>
              <span className="px-3 py-1 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-black">
                {ownedCount}/{catalog.length} itens
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-950/75 border border-white/12 p-3.5 text-left space-y-1.5 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-bold">Skin:</span>
              <span className="text-white font-black truncate">{sk?.name || 'Aurora Cyber'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-bold">Cabeça:</span>
              <span className="text-white font-bold truncate">{hd?.emoji} {hd?.name || 'Olhos Clássicos'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-bold">Acessório:</span>
              <span className="text-white font-bold truncate">
                {ht?.id === 'none' ? 'Sem acessório' : `${ht?.emoji || ''} ${ht?.name || ''}`}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-bold">Rastro Turbo:</span>
              <span className="text-white font-bold truncate">{tr?.emoji} {tr?.name || 'Faíscas Neon'}</span>
            </div>
          </div>
        </div>
      )}
    </dialog>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. ULTRA-MODERN FULLSCREEN CINEMATIC UNLOCK CELEBRATION
// ─────────────────────────────────────────────────────────────────────────────
type CinematicAct = 'charge' | 'burst' | 'showcase'

export interface SnakeUnlockCelebrationPayload {
  items: SnakeCatalogItem[]
  previewCosmetics: SnakeCosmeticsSelection
  autoEquipped: boolean
}

interface SnakeUnlockCelebrationCinematicProps {
  payload: SnakeUnlockCelebrationPayload | null
  avatarUrl?: string
  onDismiss: () => void
}

export const SnakeUnlockCelebrationCinematic: React.FC<SnakeUnlockCelebrationCinematicProps> = ({
  payload,
  avatarUrl,
  onDismiss,
}) => {
  const reducedMotion = useReducedMotion()
  const [act, setAct] = useState<CinematicAct>('charge')
  const [bursts, setBursts] = useState<RewardBurstRequest[]>([])
  const [flashKey, setFlashKey] = useState(0)
  const [impactShake, setImpactShake] = useState(false)
  const burstSeqRef = useRef(0)
  const timersRef = useRef<number[]>([])

  // 3D Parallax Mouse Tilt on Showcase Card
  const tiltX = useMotionValue(0)
  const tiltY = useMotionValue(0)
  const springTiltX = useSpring(tiltX, { stiffness: 220, damping: 20 })
  const springTiltY = useSpring(tiltY, { stiffness: 220, damping: 20 })
  const rotateX = useTransform(springTiltY, [-0.5, 0.5], [10, -10])
  const rotateY = useTransform(springTiltX, [-0.5, 0.5], [-12, 12])

  const clearTimers = useCallback(() => {
    for (const t of timersRef.current) {
      window.clearTimeout(t)
    }
    timersRef.current = []
  }, [])

  const items = payload?.items || []
  const main = items[0]
  const highestRarity = getHighestSnakeRarity(items)
  const rarityMeta = SNAKE_RARITY_META[highestRarity]

  const getPaletteForRarity = useCallback(() => {
    if (highestRarity === 'legendary') {
      return ['#fbbf24', '#fef08a', '#f97316', '#e879f9', '#22d3ee', '#ffffff']
    }
    if (highestRarity === 'epic') {
      return ['#e879f9', '#a855f7', '#fbbf24', '#22d3ee', '#f472b6', '#ffffff']
    }
    if (highestRarity === 'rare') {
      return ['#22d3ee', '#38bdf8', '#818cf8', '#fbbf24', '#ffffff']
    }
    return ['#34d399', '#22d3ee', '#fbbf24', '#e2e8f0', '#ffffff']
  }, [highestRarity])

  const enqueueBurst = useCallback((b: Omit<RewardBurstRequest, 'id'>) => {
    burstSeqRef.current += 1
    setBursts(prev => [...prev.slice(-24), { ...b, id: burstSeqRef.current }])
  }, [])

  const fireGrandFinaleBursts = useCallback(() => {
    const colors = getPaletteForRarity()
    enqueueBurst({
      kind: 'radial',
      xRatio: 0.5,
      yRatio: 0.44,
      count: highestRarity === 'legendary' ? 92 : 68,
      colors,
      power: 1.25,
      includeCoins: true,
      includeXpOrbs: true,
    })
    enqueueBurst({
      kind: 'cannon',
      xRatio: 0.14,
      yRatio: 0.78,
      count: 34,
      colors,
      power: 1.15,
      angleRad: -Math.PI / 3.1,
      spreadRad: 0.55,
    })
    enqueueBurst({
      kind: 'cannon',
      xRatio: 0.86,
      yRatio: 0.78,
      count: 34,
      colors,
      power: 1.15,
      angleRad: (-Math.PI * 2.1) / 3.1,
      spreadRad: 0.55,
    })
    enqueueBurst({
      kind: 'firework',
      xRatio: 0.25,
      yRatio: 0.22,
      count: 32,
      colors,
    })
    enqueueBurst({
      kind: 'firework',
      xRatio: 0.75,
      yRatio: 0.2,
      count: 32,
      colors,
    })
  }, [enqueueBurst, getPaletteForRarity, highestRarity])

  const runSequence = useCallback(() => {
    clearTimers()
    if (!payload || items.length === 0) return

    if (reducedMotion) {
      setAct('showcase')
      playSfx.crateReveal(highestRarity)
      return
    }

    setAct('charge')
    playSfx.crateAppear()

    const t1 = window.setTimeout(() => {
      setAct('burst')
      setFlashKey(k => k + 1)
      setImpactShake(true)
      playSfx.crateReveal(highestRarity)
      if (highestRarity === 'legendary' || highestRarity === 'epic') {
        playSfx.victory()
      }
      fireGrandFinaleBursts()

      const tShake = window.setTimeout(() => setImpactShake(false), 380)
      timersRef.current.push(tShake)
    }, 460)

    const t2 = window.setTimeout(() => {
      setAct('showcase')
      const colors = getPaletteForRarity()
      enqueueBurst({
        kind: 'firework',
        xRatio: 0.5,
        yRatio: 0.16,
        count: 36,
        colors,
      })
    }, 780)

    timersRef.current.push(t1, t2)
  }, [
    clearTimers,
    enqueueBurst,
    fireGrandFinaleBursts,
    getPaletteForRarity,
    highestRarity,
    items.length,
    payload,
    reducedMotion,
  ])

  useEffect(() => {
    if (!payload || items.length === 0) {
      clearTimers()
      setBursts([])
      return
    }
    runSequence()
    return clearTimers
  }, [payload, items.length, runSequence, clearTimers])

  useEffect(() => {
    if (!payload) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onDismiss()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [payload, onDismiss])

  const handleReplayBurst = () => {
    playSfx.crateReveal(highestRarity)
    setFlashKey(k => k + 1)
    fireGrandFinaleBursts()
  }

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion) return
    const rect = e.currentTarget.getBoundingClientRect()
    const nx = (e.clientX - rect.left) / rect.width - 0.5
    const ny = (e.clientY - rect.top) / rect.height - 0.5
    tiltX.set(nx)
    tiltY.set(ny)
  }

  const handleCardPointerLeave = () => {
    tiltX.set(0)
    tiltY.set(0)
  }

  const open = Boolean(payload && main)

  return (
    <AnimatePresence>
      {open && main && payload && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Novo visual desbloqueado no Snake"
          initial={{ opacity: 0 }}
          animate={{
            opacity: 1,
            x: impactShake && !reducedMotion ? [0, -7, 7, -4, 4, 0] : 0,
            y: impactShake && !reducedMotion ? [0, 4, -5, 3, -2, 0] : 0,
          }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35 }}
          onClick={() => {
            if (act === 'charge') {
              clearTimers()
              setAct('showcase')
              fireGrandFinaleBursts()
            }
          }}
          className="fixed inset-0 z-[990] flex items-center justify-center p-4 sm:p-6 select-none overflow-hidden"
          style={{
            background: `radial-gradient(circle at 50% 42%, ${rarityMeta.auraHex}40 0%, rgba(15,23,42,0.88) 42%, rgba(2,6,23,0.97) 82%)`,
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
          }}
        >
          {/* Physics Particle & Firework Canvas */}
          <CinematicRewardCanvas
            active={open && !reducedMotion}
            bursts={bursts}
            ambientColors={getPaletteForRarity()}
            enableAmbient={act === 'showcase'}
          />

          {/* Twin Rotating Volumetric God-Rays */}
          {!reducedMotion && act !== 'charge' && (
            <>
              <div
                aria-hidden="true"
                className="play-spin-slow absolute w-[150vmax] h-[150vmax] pointer-events-none opacity-65"
                style={{
                  background: `repeating-conic-gradient(from 0deg, ${rarityMeta.auraHex}32 0deg 8deg, transparent 8deg 24deg)`,
                  maskImage: 'radial-gradient(circle, black 8%, transparent 62%)',
                  WebkitMaskImage: 'radial-gradient(circle, black 8%, transparent 62%)',
                }}
              />
              <div
                aria-hidden="true"
                className="play-spin-reverse absolute w-[125vmax] h-[125vmax] pointer-events-none opacity-40"
                style={{
                  background: `repeating-conic-gradient(from 12deg, ${rarityMeta.secondaryHex}2e 0deg 6deg, transparent 6deg 26deg)`,
                  maskImage: 'radial-gradient(circle, black 6%, transparent 56%)',
                  WebkitMaskImage: 'radial-gradient(circle, black 6%, transparent 56%)',
                }}
              />
            </>
          )}

          {/* Impact Screen Flash */}
          {!reducedMotion && flashKey > 0 && (
            <motion.div
              key={`flash-${flashKey}`}
              initial={{ opacity: 0.72 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.48, ease: 'easeOut' }}
              className="absolute inset-0 pointer-events-none bg-white"
            />
          )}

          {/* Top Close Button */}
          <button
            type="button"
            onClick={e => {
              e.stopPropagation()
              onDismiss()
            }}
            aria-label="Fechar celebração"
            className="fixed top-4 right-4 z-30 w-10 h-10 rounded-2xl bg-slate-900/80 hover:bg-slate-800 border border-white/15 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer backdrop-blur-md transition"
          >
            <X size={18} />
          </button>

          {/* ACT 1: CHARGING ENERGY CORE */}
          {act === 'charge' && (
            <motion.div
              initial={{ scale: 0.65, opacity: 0 }}
              animate={{ scale: [0.8, 1.12, 0.96, 1.24], opacity: 1 }}
              transition={{ duration: 0.46, ease: 'easeInOut' }}
              className="relative z-20 flex flex-col items-center gap-4 text-center"
            >
              <div
                className="w-28 h-28 rounded-full border-4 flex items-center justify-center shadow-2xl"
                style={{
                  borderColor: rarityMeta.auraHex,
                  background: `radial-gradient(circle, ${rarityMeta.auraHex}66 0%, rgba(15,23,42,0.92) 72%)`,
                  boxShadow: `0 0 70px 18px ${rarityMeta.auraHex}66`,
                }}
              >
                <Sparkles size={42} className="text-white animate-pulse" />
              </div>
              <p className="text-xs sm:text-sm font-black uppercase tracking-[0.28em] text-white drop-shadow">
                {highestRarity === 'legendary'
                  ? 'Forjando Item Lendário...'
                  : 'Desbloqueando Visual Snake...'}
              </p>
            </motion.div>
          )}

          {/* ACT 2 & 3: HERO COLLECTIBLE SHOWCASE CARD */}
          {act !== 'charge' && (
            <div style={{ perspective: 1100 }} className="relative z-20 max-w-md w-full">
              <motion.div
                onClick={e => e.stopPropagation()}
                onPointerMove={handleCardPointerMove}
                onPointerLeave={handleCardPointerLeave}
                style={{
                  ...(reducedMotion ? {} : { rotateX, rotateY, transformStyle: 'preserve-3d' as const }),
                  borderColor: rarityMeta.auraHex,
                  boxShadow: `0 0 90px 14px ${rarityMeta.auraHex}55, inset 0 1px 0 rgba(255,255,255,0.2)`,
                }}
                initial={{ scale: reducedMotion ? 0.96 : 0.45, y: reducedMotion ? 0 : 42, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 280, damping: 20 }}
                className="play-power-sheen relative rounded-[2.25rem] border-2 bg-slate-950/92 p-5 sm:p-7 text-center space-y-4 sm:space-y-5 shadow-2xl"
              >
                {/* Rarity + Unlock Kicker */}
                <div className="flex flex-col items-center gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 px-4 py-1 rounded-full border text-[11px] font-black uppercase tracking-[0.22em]',
                      rarityMeta.pillClass
                    )}
                  >
                    <span>{rarityMeta.symbol}</span>
                    <span>
                      {items.length > 1
                        ? `${items.length} Itens Desbloqueados!`
                        : `${rarityMeta.label} • Desbloqueado!`}
                    </span>
                  </span>
                </div>

                {/* Live Animated Snake Stage Showcase inside Hero Card */}
                <div
                  className="relative rounded-3xl border border-white/18 overflow-hidden shadow-2xl"
                  style={{ background: rarityMeta.spotlightBg }}
                >
                  <SnakeLiveStageCanvas
                    cosmetics={payload.previewCosmetics}
                    avatarUrl={avatarUrl}
                    mass={420}
                    turbo
                    width={520}
                    height={220}
                    transparentBg
                    className="w-full h-40 sm:h-44 object-cover"
                  />
                  <div className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-950/80 border border-white/15 text-[10px] font-black text-amber-300 backdrop-blur-sm">
                    <Flame size={11} /> Turbo Ativo
                  </div>
                </div>

                {/* Unlocked Item(s) Thumbnail Strip */}
                {items.length === 1 ? (
                  <div className="flex items-center gap-3 rounded-2xl bg-white/[0.04] border border-white/10 p-2.5 text-left">
                    <div
                      className="w-16 h-12 rounded-xl border border-white/12 overflow-hidden shrink-0"
                      style={{ background: rarityMeta.spotlightBg }}
                    >
                      <SnakeCosmeticArtwork
                        item={main}
                        avatarUrl={avatarUrl}
                        activeSkinId={payload.previewCosmetics.skinId}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
                        {CATEGORY_LABEL[main.category]}
                      </div>
                      <h2 className="text-lg sm:text-xl font-black text-white play-display leading-tight truncate">
                        {main.name}
                      </h2>
                      <p className="text-[11px] text-slate-300 line-clamp-2 leading-snug">
                        {main.description}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <h2 className="text-xl sm:text-2xl font-black text-white play-display">
                      Combo Personalizado Desbloqueado!
                    </h2>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {items.map(it => (
                        <span
                          key={it.key}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/8 border border-white/15 text-[11px] font-bold text-white"
                        >
                          <span>{it.emoji || '🎨'}</span>
                          <span>{it.name}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Equipped Status Pill */}
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-2xl bg-emerald-500/18 border border-emerald-400/45 text-emerald-200 text-xs font-black">
                  <CheckCircle2 size={15} className="text-emerald-300" />
                  <span>
                    {payload.autoEquipped
                      ? 'Equipado e pronto para a Arena!'
                      : 'Salvo na sua Garagem Snake!'}
                  </span>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center gap-2 pt-1">
                  {!reducedMotion && (
                    <button
                      type="button"
                      onClick={handleReplayBurst}
                      title="Disparar fogos novamente"
                      className="min-h-11 px-3.5 py-3 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-black text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <RotateCcw size={14} className="text-amber-300" />
                      <span>Fogos</span>
                    </button>
                  )}
                  <button
                    type="button"
                    autoFocus
                    onClick={onDismiss}
                    className="play-power-sheen flex-1 min-h-11 px-6 py-3 rounded-2xl bg-gradient-to-r from-cyan-500 via-violet-500 to-fuchsia-500 hover:brightness-110 text-sm font-black text-white shadow-lg cursor-pointer transition-all"
                  >
                    Continuar na Garagem
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
