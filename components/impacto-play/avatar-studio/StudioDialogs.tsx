'use client'

import React, { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { Coins, Crown, ShoppingBag, Sparkles, Trophy, X } from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import {
  RARITY_META,
  bustLocalAsset,
  getHighestRarity,
  normalizeRarity,
  type AvatarCatalogItem,
  type AvatarProfile,
  type AvatarStageDraft,
} from '@/lib/impacto-play/avatarStudioMeta'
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
        // Fallback harmless if dialog already open
      }
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  const handleClose = () => {
    if (open) onClose()
  }

  // Safari fallback for light-dismiss (closedby="any")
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

// ─────────────────────────────────────────────────────────────────────────────
// 1. PURCHASE CONFIRMATION DIALOG (Single item OR Combo unlock)
// ─────────────────────────────────────────────────────────────────────────────
interface PurchaseConfirmDialogProps {
  open: boolean
  items: AvatarCatalogItem[]
  previewDraft: AvatarStageDraft
  passivePowerIds?: import('@/lib/impacto-play/passivePowers').PassivePowerId[]
  currentCoins: number
  busy: boolean
  onConfirm: (autoEquip: boolean) => void
  onClose: () => void
}

export const PurchaseConfirmDialog: React.FC<PurchaseConfirmDialogProps> = ({
  open,
  items,
  previewDraft,
  passivePowerIds = [],
  currentCoins,
  busy,
  onConfirm,
  onClose,
}) => {
  const { ref, handleClose, handlePointerDown, handlePointerUp } = useModalDialogSync(open, onClose)
  const totalCost = items.reduce((sum, it) => sum + Number(it.price_coins || 0), 0)
  const balanceAfter = Math.max(0, currentCoins - totalCost)
  const canAfford = currentCoins >= totalCost
  const isCombo = items.length > 1
  const mainItem = items[0]
  const highestRarity = getHighestRarity(items)
  const rarityMeta = RARITY_META[highestRarity]

  return (
    <dialog
      ref={ref}
      aria-labelledby="purchase-dialog-title"
      onClose={handleClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: 'any' } as any)}
      className="play-dialog w-full max-w-lg"
    >
      {open && mainItem && (
        <div className="play-card rounded-[2rem] p-6 sm:p-7 border border-white/20 shadow-[0_24px_80px_rgba(0,0,0,0.85)] space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider',
                  rarityMeta.pillClass
                )}
              >
                <span>{rarityMeta.symbol}</span>
                <span>{isCombo ? `${items.length} Itens • ${rarityMeta.label}` : rarityMeta.label}</span>
              </span>
              <h1 id="purchase-dialog-title" className="text-xl sm:text-2xl font-black text-white play-display">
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

          {/* Live Composed Preview */}
          <div className="rounded-3xl bg-slate-950/75 border border-white/12 p-5 flex flex-col sm:flex-row items-center gap-5">
            <AvatarComposer
              avatarUrl={previewDraft.avatarUrl}
              backgroundUrl={previewDraft.backgroundUrl}
              borderUrl={previewDraft.borderUrl}
              stickerUrls={previewDraft.stickerUrls}
              passivePowerIds={passivePowerIds}
              size="lg"
              isFloating
            />
            <div className="flex-1 space-y-2 text-center sm:text-left min-w-0">
              {isCombo ? (
                <ul className="space-y-1.5 text-xs text-slate-200">
                  {items.map(it => (
                    <li key={it.id} className="flex items-center justify-between gap-2">
                      <span className="font-bold truncate">{it.name}</span>
                      <span className="text-amber-300 font-black shrink-0">{it.price_coins} 🪙</span>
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
              Faltam <strong>{totalCost - currentCoins} moedas</strong>! Conclua partidas no Treino Solo, Duelos ou
              Missões para ganhar mais moedas.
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
interface ShowcaseDialogProps {
  open: boolean
  profile: AvatarProfile
  draft: AvatarStageDraft
  catalog: AvatarCatalogItem[]
  ownedCount: number
  onClose: () => void
}

export const ShowcaseDialog: React.FC<ShowcaseDialogProps> = ({
  open,
  profile,
  draft,
  catalog,
  ownedCount,
  onClose,
}) => {
  const { ref, handleClose, handlePointerDown, handlePointerUp } = useModalDialogSync(open, onClose)
  const itemByUrl = new Map(catalog.map(c => [c.asset_url, c]))
  const av = itemByUrl.get(draft.avatarUrl)
  const bg = draft.backgroundUrl ? itemByUrl.get(draft.backgroundUrl) : undefined
  const border = draft.borderUrl ? itemByUrl.get(draft.borderUrl) : undefined
  const rarity = RARITY_META[getHighestRarity([av, bg, border])]

  return (
    <dialog
      ref={ref}
      aria-labelledby="showcase-dialog-title"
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
              <Crown size={11} /> Card Impacto Play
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

          <div className="flex justify-center py-2">
            <AvatarComposer
              avatarUrl={draft.avatarUrl}
              backgroundUrl={draft.backgroundUrl}
              borderUrl={draft.borderUrl}
              stickerUrls={draft.stickerUrls}
              passivePowerIds={profile.equipped_passive_powers || []}
              size="2xl"
              isFloating
              interactiveGlow
            />
          </div>

          <div className="space-y-2">
            <h1 id="showcase-dialog-title" className="text-2xl font-black text-white play-display">
              {profile.display_name}
            </h1>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <TierBadge wins={profile.duel_wins || 0} size="sm" />
              <span className="px-3 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-black">
                Nível {profile.level || 1}
              </span>
              <span className="px-3 py-1 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-black">
                {ownedCount}/{catalog.length} itens
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-950/75 border border-white/12 p-3.5 text-left space-y-1.5 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-bold">Capivara:</span>
              <span className="text-white font-black truncate">{av?.name || 'Capy Clássica'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-bold">Fundo:</span>
              <span className="text-white font-bold truncate">{bg?.name || 'Padrão Arena'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-bold">Moldura:</span>
              <span className="text-white font-bold truncate">{border?.name || 'Sem moldura'}</span>
            </div>
          </div>

          <p className="text-[11px] text-slate-300">
            Passe o mouse ou arraste sobre o card para ver o brilho 3D holográfico!
          </p>
        </div>
      )}
    </dialog>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. EPIC UNLOCK CELEBRATION OVERLAY
// ─────────────────────────────────────────────────────────────────────────────
const CELEBRATION_SPARKS = Array.from({ length: 16 }, (_, i) => {
  const angle = ((i * 22.5 - 170) * Math.PI) / 180
  const dist = 24 + (i % 4) * 9
  const colors = ['#facc15', '#22d3ee', '#f472b6', '#a78bfa', '#34d399', '#fb923c']
  return {
    id: i,
    tx: Math.round(Math.cos(angle) * dist),
    ty: Math.round(Math.sin(angle) * dist),
    rot: (i % 2 === 0 ? 1 : -1) * (120 + i * 24),
    color: colors[i % colors.length],
    delay: (i % 4) * 0.04,
  }
})

interface UnlockCelebrationOverlayProps {
  items: AvatarCatalogItem[]
  newAchievementCount?: number
  onDismiss: () => void
}

export const UnlockCelebrationOverlay: React.FC<UnlockCelebrationOverlayProps> = ({
  items,
  newAchievementCount = 0,
  onDismiss,
}) => {
  const reducedMotion = useReducedMotion()
  const open = items.length > 0
  const main = items[0]
  const highest = getHighestRarity(items)
  const rarity = RARITY_META[normalizeRarity(highest)]

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss()
    }
    window.addEventListener('keydown', onKeyDown)
    const timer = setTimeout(onDismiss, 3600)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onDismiss])

  return (
    <AnimatePresence>
      {open && main && (
        <motion.div
          role="status"
          aria-live="polite"
          onClick={onDismiss}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[980] flex items-center justify-center p-4 cursor-pointer select-none overflow-hidden"
          style={{
            background: `radial-gradient(circle at 50% 45%, ${rarity.auraHex}38 0%, rgba(2,6,23,0.94) 72%)`,
            backdropFilter: 'blur(12px)',
          }}
        >
          {!reducedMotion && (
            <motion.div
              initial={{ opacity: 0, scale: 0.65, rotate: 0 }}
              animate={{ opacity: [0, 0.75, 0.4], scale: 1.35, rotate: 38 }}
              transition={{ duration: 2.2, ease: 'easeOut' }}
              className="absolute w-[140vmax] h-[140vmax] pointer-events-none"
              style={{
                background: `repeating-conic-gradient(from 0deg, ${rarity.auraHex}36 0deg 8deg, transparent 8deg 24deg)`,
                maskImage: 'radial-gradient(circle, black 10%, transparent 64%)',
                WebkitMaskImage: 'radial-gradient(circle, black 10%, transparent 64%)',
              }}
            />
          )}

          {!reducedMotion &&
            CELEBRATION_SPARKS.map(p => (
              <motion.div
                key={p.id}
                initial={{ x: 0, y: 0, scale: 0.3, opacity: 0, rotate: 0 }}
                animate={{
                  x: `${p.tx}vw`,
                  y: `${p.ty}vh`,
                  scale: 1.15,
                  opacity: [0, 1, 0],
                  rotate: p.rot,
                }}
                transition={{ duration: 1.8, delay: p.delay, ease: 'easeOut' }}
                className="absolute w-3 h-4 rounded-sm pointer-events-none"
                style={{ backgroundColor: p.color, boxShadow: `0 0 12px ${p.color}` }}
              />
            ))}

          <motion.div
            initial={{ scale: reducedMotion ? 0.96 : 0.75, y: reducedMotion ? 0 : 24, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.92, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 22 }}
            className="play-power-sheen relative z-10 max-w-md w-full rounded-[2.25rem] border-2 bg-slate-950/92 p-7 text-center space-y-5 shadow-2xl"
            style={{
              borderColor: rarity.auraHex,
              boxShadow: `0 0 80px 14px ${rarity.auraHex}55`,
            }}
          >
            <span
              className={cn(
                'inline-flex items-center gap-1.5 px-4 py-1 rounded-full border text-[11px] font-black uppercase tracking-[0.22em]',
                rarity.pillClass
              )}
            >
              <span>{rarity.symbol}</span>
              <span>Item Desbloqueado!</span>
            </span>

            <div className="flex justify-center py-2">
              <div className="w-36 h-36 rounded-3xl border border-white/15 bg-slate-900/80 flex items-center justify-center p-3 overflow-hidden shadow-2xl">
                <img
                  src={bustLocalAsset(main.asset_url)}
                  alt={main.name}
                  className={
                    main.type === 'background'
                      ? 'w-full h-full object-cover rounded-2xl'
                      : 'max-h-full max-w-full object-contain drop-shadow-[0_12px_18px_rgba(0,0,0,0.65)]'
                  }
                />
              </div>
            </div>

            <div className="space-y-1">
              <h2 className="text-2xl sm:text-3xl font-black text-white play-display">
                {items.length > 1 ? `${items.length} Itens Desbloqueados!` : main.name}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300">
                {items.length > 1
                  ? items.map(i => i.name).join(' • ')
                  : main.description}
              </p>
            </div>

            {newAchievementCount > 0 && (
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-xs font-black">
                <Trophy size={15} className="text-amber-300" />
                <span>
                  +{newAchievementCount}{' '}
                  {newAchievementCount === 1 ? 'Conquista desbloqueada!' : 'Conquistas desbloqueadas!'}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={onDismiss}
              className="px-5 py-2 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-xs font-black text-white cursor-pointer"
            >
              Continuar Personalizando
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

interface WalletPillProps {
  coins: number
}

export const AnimatedWalletPill: React.FC<WalletPillProps> = ({ coins }) => {
  const reducedMotion = useReducedMotion()
  const [displayCoins, setDisplayCoins] = useState(coins)
  const prevCoinsRef = useRef(coins)

  useEffect(() => {
    const startVal = prevCoinsRef.current
    if (reducedMotion || startVal === coins) {
      setDisplayCoins(coins)
      prevCoinsRef.current = coins
      return
    }
    let raf = 0
    const startTime = performance.now()
    const duration = 520
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplayCoins(Math.round(startVal + (coins - startVal) * eased))
      if (t < 1) {
        raf = requestAnimationFrame(tick)
      } else {
        prevCoinsRef.current = coins
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [coins, reducedMotion])

  return (
    <div className="px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl bg-gradient-to-br from-amber-500/20 via-orange-500/12 to-slate-900/90 border border-amber-400/45 shadow-[0_0_28px_rgba(251,191,36,0.18)] flex items-center gap-3 shrink-0">
      <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center">
        <Coins size={22} className="text-amber-300" />
      </div>
      <div>
        <span className="text-[10px] font-black uppercase tracking-widest text-amber-300 block">
          Minhas Moedas
        </span>
        <span className="text-xl sm:text-2xl font-black text-white tabular-nums play-display">
          {displayCoins.toLocaleString('pt-BR')}
        </span>
      </div>
    </div>
  )
}
