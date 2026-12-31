'use client'

import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { Check, Coins, FastForward, Gift, Loader2, Sparkles, X, Zap } from 'lucide-react'
import {
  CRATE_TIER_META,
  CRATE_TIERS_ORDER,
  RARITY_META,
  type CrateEvaluationResult,
  type CrateMatchOutcome,
  type CrateRewardItem,
  type CrateSourceMode,
  type CrateTier,
} from '@/lib/impacto-play/rewardCrate'
import { apiFetch } from '@/lib/api/apiClient'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { notifyPlayHudRefresh, triggerLevelUpCinematic } from '@/lib/impacto-play/hudEvents'
import { buildSnakeCatalog, type SnakeCatalogItem } from '@/lib/impacto-play/snake/cosmeticsMeta'
import { SnakeCosmeticArtwork } from '@/components/impacto-play/snake/SnakeCosmeticArtwork'
import { toast } from 'sonner'

export interface RewardCrateModalProps {
  open: boolean
  source: CrateSourceMode
  matchId: string
  onClose: () => void
  onRewardClaimed?: (payload: CrateApiPayload) => void
}

export interface CrateApiPayload {
  source: CrateSourceMode
  matchId: string
  outcome: CrateMatchOutcome
  tier: CrateTier
  tierMeta: (typeof CRATE_TIER_META)[CrateTier]
  evaluation: CrateEvaluationResult
  winner: CrateRewardItem
  rouletteItems: CrateRewardItem[]
  winnerIndex: number
  alreadyClaimed: boolean
  levelUpInfo?: {
    leveledUp: boolean
    oldLevel: number
    newLevel: number
    totalXp?: number
  } | null
}

type CratePhase = 'loading' | 'ready' | 'spinning' | 'revealed' | 'error'

const CARD_WIDTH = 148
const CARD_GAP = 12
const STRIDE = CARD_WIDTH + CARD_GAP
const SPIN_DURATION_MS = 4800

// Dedup concurrent / StrictMode double-mounts and preserve unspun rolls in the current tab
const inflightCrateRequests = new Map<string, Promise<CrateApiPayload>>()
const unspunCratePayloads = new Map<string, CrateApiPayload>()

function makeCrateSessionKey(source: CrateSourceMode, matchId: string): string {
  return `${source}:${matchId}`
}

function withCurrentPlayQuery(path: string): string {
  if (typeof window === 'undefined') return path
  try {
    const current = new URLSearchParams(window.location.search)
    if (current.get('origem') === 'modulo') return path
    const forward = new URLSearchParams()
    for (const key of ['alunoId', 'espelhar_aluno', 'espelhar_responsavel']) {
      const val = current.get(key)?.trim()
      if (val) forward.set(key, val)
    }
    const extra = forward.toString()
    if (!extra) return path
    return `${path}${path.includes('?') ? '&' : '?'}${extra}`
  } catch {
    return path
  }
}

function fetchCratePayload(source: CrateSourceMode, matchId: string): Promise<CrateApiPayload> {
  const key = makeCrateSessionKey(source, matchId)
  const unspun = unspunCratePayloads.get(key)
  if (unspun) {
    return Promise.resolve(unspun)
  }
  const existing = inflightCrateRequests.get(key)
  if (existing) {
    return existing
  }

  const req = apiFetch(withCurrentPlayQuery('/api/impacto-play/reward-crate'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source, matchId }),
  })
    .then(async res => {
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || 'Não foi possível carregar a caixa.')
      return json as CrateApiPayload
    })
    .then(data => {
      if (!data.alreadyClaimed) {
        unspunCratePayloads.set(key, data)
      }
      return data
    })
    .finally(() => {
      inflightCrateRequests.delete(key)
    })

  inflightCrateRequests.set(key, req)
  return req
}

const CONFETTI_PIECES = Array.from({ length: 24 }, (_, i) => {
  const angle = ((i * 15 - 175) * Math.PI) / 180
  const dist = 110 + (i % 5) * 42
  const colors = ['#facc15', '#38bdf8', '#c084fc', '#f472b6', '#34d399', '#fb923c']
  return {
    id: i,
    x: Math.cos(angle) * dist,
    y: Math.sin(angle) * dist - 20,
    rot: (i % 2 === 0 ? 1 : -1) * (180 + i * 25),
    color: colors[i % colors.length],
    size: 6 + (i % 3) * 3,
  }
})

const SNAKE_CATALOG_MAP = new Map<string, SnakeCatalogItem>(
  buildSnakeCatalog(0).map(item => [item.key, item])
)

function RewardVisual({ item, size = 'md' }: { item: CrateRewardItem; size?: 'sm' | 'md' | 'lg' }) {
  const iconSize = size === 'lg' ? 54 : size === 'sm' ? 28 : 36
  if (item.snakeCategory && item.snakeItemId) {
    const snakeItem = SNAKE_CATALOG_MAP.get(`${item.snakeCategory}:${item.snakeItemId}`)
    if (snakeItem) {
      return (
        <div
          className={`relative flex items-center justify-center overflow-hidden rounded-2xl bg-slate-950/65 border border-white/15 ${
            size === 'lg' ? 'w-32 h-32 p-1.5' : 'w-20 h-20 p-1'
          }`}
        >
          <SnakeCosmeticArtwork item={snakeItem} animated={size === 'lg'} />
        </div>
      )
    }
  }
  if (item.kind === 'xp') {
    return (
      <div className="flex flex-col items-center justify-center gap-1">
        <div
          className={`rounded-2xl bg-gradient-to-br from-cyan-400/25 to-violet-500/30 border border-cyan-300/45 flex items-center justify-center shadow-[0_0_24px_rgba(34,211,238,0.35)] ${
            size === 'lg' ? 'w-28 h-28' : 'w-16 h-16'
          }`}
        >
          <Zap size={iconSize} className="text-cyan-300 drop-shadow-[0_0_10px_rgba(34,211,238,0.8)]" />
        </div>
      </div>
    )
  }
  if (item.kind === 'coins') {
    return (
      <div className="flex flex-col items-center justify-center gap-1">
        <div
          className={`rounded-2xl bg-gradient-to-br from-amber-400/25 to-orange-500/30 border border-amber-300/50 flex items-center justify-center shadow-[0_0_24px_rgba(250,204,21,0.35)] ${
            size === 'lg' ? 'w-28 h-28' : 'w-16 h-16'
          }`}
        >
          <Coins size={iconSize} className="text-amber-300 drop-shadow-[0_0_10px_rgba(250,204,21,0.8)]" />
        </div>
      </div>
    )
  }
  if (item.kind === 'passive_power') {
    const c1 = item.passiveColor || '#facc15'
    const c2 = item.passiveSecondaryColor || '#f97316'
    return (
      <div className="flex flex-col items-center justify-center gap-1">
        <div
          className={`rounded-2xl border-2 border-amber-300/75 flex items-center justify-center relative overflow-hidden ${
            size === 'lg' ? 'w-28 h-28' : 'w-16 h-16'
          }`}
          style={{
            background: `linear-gradient(135deg, ${c1}38 0%, rgba(15,23,42,0.92) 55%, ${c2}38 100%)`,
            boxShadow: `0 0 28px ${c1}66`,
          }}
        >
          <span className={size === 'lg' ? 'text-6xl leading-none drop-shadow-xl' : 'text-3xl leading-none drop-shadow'}>
            {item.passiveEmoji || '✨'}
          </span>
        </div>
      </div>
    )
  }
  if (item.assetUrl) {
    return (
      <div
        className={`relative flex items-center justify-center overflow-hidden rounded-2xl bg-slate-950/55 border border-white/15 ${
          size === 'lg' ? 'w-32 h-32 p-2' : 'w-20 h-20 p-1.5'
        }`}
      >
        <img
          src={item.assetUrl}
          alt={item.name}
          className={`w-full h-full ${item.kind === 'background' ? 'object-cover rounded-xl' : 'object-contain'}`}
        />
      </div>
    )
  }
  return <Gift size={iconSize} className="text-violet-300" />
}

export const RewardCrateModal: React.FC<RewardCrateModalProps> = ({
  open,
  source,
  matchId,
  onClose,
  onRewardClaimed,
}) => {
  const reducedMotion = useReducedMotion()
  const titleId = useId()
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const stripRef = useRef<HTMLDivElement | null>(null)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const rafRef = useRef<number | null>(null)
  const revealTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastTickIdxRef = useRef<number>(-1)
  const claimFiredRef = useRef(false)
  const onRewardClaimedRef = useRef(onRewardClaimed)
  onRewardClaimedRef.current = onRewardClaimed
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const [phase, setPhase] = useState<CratePhase>('loading')
  const [payload, setPayload] = useState<CrateApiPayload | null>(null)
  const [errorMsg, setErrorMsg] = useState<string>('')
  const needleTopRef = useRef<HTMLDivElement>(null)
  const needleBottomRef = useRef<HTMLDivElement>(null)
  const needlePulsePhaseRef = useRef(false)
  const [equipping, setEquipping] = useState(false)
  const [equipped, setEquipped] = useState(false)

  // Manage native <dialog> top-layer open/close
  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg) return
    if (open && !dlg.open) {
      try {
        dlg.showModal()
      } catch {}
    } else if (!open && dlg.open) {
      dlg.close()
    }
  }, [open])

  const stopSpin = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (revealTimeoutRef.current !== null) {
      clearTimeout(revealTimeoutRef.current)
      revealTimeoutRef.current = null
    }
  }, [])

  const finishReveal = useCallback(
    (data: CrateApiPayload) => {
      stopSpin()
      unspunCratePayloads.delete(makeCrateSessionKey(source, matchId))
      unspunCratePayloads.delete(makeCrateSessionKey(data.source, data.matchId))
      setPhase('revealed')
      playSfx.crateReveal(data.winner.rarity)
      if (!claimFiredRef.current) {
        claimFiredRef.current = true
        onRewardClaimedRef.current?.(data)
      }
      notifyPlayHudRefresh()
    },
    [stopSpin, source, matchId]
  )

  // Fetch crate payload once per open session (independent of callback identity)
  useEffect(() => {
    if (!open || !matchId) return
    let cancelled = false
    stopSpin()
    claimFiredRef.current = false
    setPhase('loading')
    setPayload(null)
    setErrorMsg('')
    setEquipped(false)
    setEquipping(false)

    fetchCratePayload(source, matchId)
      .then(data => {
        if (cancelled) return
        setPayload(data)
        playSfx.crateAppear()
        const key = makeCrateSessionKey(source, matchId)
        const shouldSpinFirst = !data.alreadyClaimed || unspunCratePayloads.has(key)
        if (shouldSpinFirst) {
          setPhase('ready')
        } else {
          setPhase('revealed')
          if (!claimFiredRef.current) {
            claimFiredRef.current = true
            onRewardClaimedRef.current?.(data)
          }
          notifyPlayHudRefresh()
        }
      })
      .catch(err => {
        if (cancelled) return
        setErrorMsg(err?.message || 'Erro ao abrir caixa de recompensa.')
        setPhase('error')
      })

    return () => {
      cancelled = true
      stopSpin()
    }
  }, [open, source, matchId, stopSpin])

  const startSpin = useCallback(() => {
    if (!payload) return
    if (reducedMotion) {
      finishReveal(payload)
      return
    }
    lastTickIdxRef.current = -1
    setPhase('spinning')
  }, [payload, reducedMotion, finishReveal])

  // Drive the CS:GO-style roulette animation once the spinning DOM is mounted
  useEffect(() => {
    if (!open || phase !== 'spinning' || !payload) return

    const vp = viewportRef.current
    const strip = stripRef.current
    if (!vp || !strip) {
      finishReveal(payload)
      return
    }

    let cancelled = false
    const vpWidth = vp.clientWidth || 640
    const centerX = vpWidth / 2
    // Random realistic sub-card offset inside the winner card (±34px)
    const jitter = (Math.random() - 0.5) * (CARD_WIDTH * 0.46)
    const targetCenterOfWinner = payload.winnerIndex * STRIDE + CARD_WIDTH / 2 + jitter
    const finalTranslateX = centerX - targetCenterOfWinner
    const startTranslateX = centerX - CARD_WIDTH / 2

    strip.style.transform = `translate3d(${startTranslateX}px, 0, 0)`

    const startTime = performance.now()

    const tick = (now: number) => {
      if (cancelled) return
      const elapsed = now - startTime
      const t = Math.min(1, elapsed / SPIN_DURATION_MS)
      // CS:GO-style quartic-quintic deceleration curve: fast start, long suspenseful crawl
      const eased = 1 - Math.pow(1 - t, 4.3)
      const currentX = startTranslateX + (finalTranslateX - startTranslateX) * eased

      strip.style.transform = `translate3d(${currentX}px, 0, 0)`

      // Which card index is currently under the center needle?
      const offsetFromLeft = centerX - currentX
      const currentCardIdx = Math.floor(offsetFromLeft / STRIDE)
      if (currentCardIdx !== lastTickIdxRef.current && currentCardIdx >= 0) {
        lastTickIdxRef.current = currentCardIdx
        playSfx.crateTick(t)
        needlePulsePhaseRef.current = !needlePulsePhaseRef.current
        const scaleStyle = needlePulsePhaseRef.current ? 'scale(1.12)' : 'scale(1)'
        if (needleTopRef.current) needleTopRef.current.style.transform = scaleStyle
        if (needleBottomRef.current) needleBottomRef.current.style.transform = scaleStyle
      }

      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        rafRef.current = null
        revealTimeoutRef.current = setTimeout(() => {
          revealTimeoutRef.current = null
          if (!cancelled) finishReveal(payload)
        }, 260)
      }
    }

    rafRef.current = requestAnimationFrame(tick)

    return () => {
      cancelled = true
      stopSpin()
    }
  }, [open, phase, payload, finishReveal, stopSpin])

  const handleClose = useCallback(() => {
    if (phase === 'spinning') return
    stopSpin()
    onCloseRef.current()
    if (phase === 'revealed' && payload?.levelUpInfo?.leveledUp && !payload.alreadyClaimed) {
      triggerLevelUpCinematic({
        oldLevel: payload.levelUpInfo.oldLevel,
        newLevel: payload.levelUpInfo.newLevel,
        totalXp: payload.levelUpInfo.totalXp,
        source:
          source === 'duel'
            ? 'duel'
            : source === 'arena'
              ? 'arena'
              : source === 'snake'
                ? 'snake'
                : source === 'geoguess'
                  ? 'geoguess'
                  : 'solo',
      })
    }
  }, [phase, stopSpin, payload, source])

  const handleEquipNow = async () => {
    if (equipping || equipped) return
    if (payload?.winner.snakeCategory && payload?.winner.snakeItemId) {
      setEquipping(true)
      try {
        const res = await apiFetch(withCurrentPlayQuery('/api/impacto-play/snake/customize'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            category: payload.winner.snakeCategory,
            itemId: payload.winner.snakeItemId,
            autoEquip: true,
          }),
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(json?.error || 'Não foi possível equipar o item do Snake.')
        setEquipped(true)
        playSfx.rewardClaim()
        notifyPlayHudRefresh()
        toast.success(`${payload.winner.name} equipado no seu Snake!`)
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao equipar item do Snake.')
      } finally {
        setEquipping(false)
      }
      return
    }
    if (payload?.winner.kind === 'passive_power' && payload.winner.passivePowerId) {
      setEquipping(true)
      try {
        const res = await apiFetch(withCurrentPlayQuery('/api/impacto-play/avatar'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'equip_passive',
            passiveId: payload.winner.passivePowerId,
          }),
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(json?.error || 'Não foi possível ativar o poder passivo.')
        setEquipped(true)
        playSfx.rewardClaim()
        notifyPlayHudRefresh()
        toast.success(`${payload.winner.name} ativado na sua Capivara!`)
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao ativar poder passivo.')
      } finally {
        setEquipping(false)
      }
      return
    }
    if (!payload?.winner.catalogItemId) return
    setEquipping(true)
    try {
      const res = await apiFetch(withCurrentPlayQuery('/api/impacto-play/avatar'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'equip',
          itemId: payload.winner.catalogItemId,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || 'Não foi possível equipar o item.')
      setEquipped(true)
      playSfx.rewardClaim()
      notifyPlayHudRefresh()
      toast.success(`${payload.winner.name} equipado no seu perfil!`)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao equipar item.')
    } finally {
      setEquipping(false)
    }
  }

  const tierMeta = payload ? CRATE_TIER_META[payload.tier] : CRATE_TIER_META.wood
  const winnerRarity = payload ? RARITY_META[payload.winner.rarity] : RARITY_META.common
  const isEquipableWinner = Boolean(
    payload?.winner &&
      ((['avatar', 'sticker', 'background', 'border'].includes(payload.winner.kind) && payload.winner.catalogItemId) ||
        (payload.winner.snakeCategory && payload.winner.snakeItemId) ||
        (payload.winner.kind === 'passive_power' && payload.winner.passivePowerId))
  )

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={e => {
        e.preventDefault()
        if (phase !== 'spinning') handleClose()
      }}
      className="play-crate-dialog"
    >
      <div className="relative min-h-full w-full flex flex-col items-center px-3 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] sm:p-6">
        {/* Radial Cinematic Backdrop */}
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            background:
              phase === 'revealed'
                ? `radial-gradient(circle at 50% 45%, ${winnerRarity.glowRgba.replace(/0\.\d+\)/, '0.26)')} 0%, rgba(2,6,23,0.92) 72%)`
                : `radial-gradient(circle at 50% 45%, ${tierMeta.glowRgba.replace(/0\.\d+\)/, '0.24)')} 0%, rgba(2,6,23,0.92) 72%)`,
          }}
        />

        <div className="relative z-10 my-auto w-full max-w-3xl rounded-[1.5rem] sm:rounded-[2rem] border border-white/15 bg-slate-950/94 shadow-[0_24px_90px_rgba(0,0,0,0.85)] overflow-hidden p-4 sm:p-8 text-center">
          {/* Top Bar */}
          <div className="flex items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2">
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border bg-gradient-to-r ${tierMeta.gradient} ${tierMeta.borderClass} text-white shadow`}
              >
                {tierMeta.emoji} {tierMeta.label}
              </span>
              {payload?.evaluation && (
                <span className="hidden sm:inline-flex px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-bold text-slate-300">
                  {payload.evaluation.positionLabel
                    ? `${payload.evaluation.positionLabel} • Força ${payload.evaluation.powerScore}`
                    : `${source === 'snake' || source === 'geoguess' ? 'Desempenho' : 'Precisão'} ${payload.evaluation.accuracyPct}% • Força ${payload.evaluation.powerScore}`}
                </span>
              )}
            </div>
            {phase !== 'spinning' && (
              <button
                type="button"
                onClick={handleClose}
                aria-label="Fechar caixa de recompensa"
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            )}
          </div>

          {/* LOADING */}
          {phase === 'loading' && (
            <div className="py-16 flex flex-col items-center justify-center gap-3">
              <Loader2 size={38} className="animate-spin text-amber-300" />
              <p className="text-sm font-bold text-slate-300">Preparando sua Caixa de Recompensa...</p>
            </div>
          )}

          {/* ERROR */}
          {phase === 'error' && (
            <div className="py-12 space-y-4">
              <p className="text-sm font-semibold text-rose-300">{errorMsg}</p>
              <button
                type="button"
                onClick={handleClose}
                className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-bold text-white cursor-pointer"
              >
                Fechar
              </button>
            </div>
          )}

          {/* READY TO SPIN */}
          {phase === 'ready' && payload && (
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              className="py-4 space-y-6"
            >
              <div className="space-y-1.5">
                <h1 id={titleId} className="text-2xl sm:text-3xl font-black text-white play-display">
                  {source === 'pirate' ? '🏴‍☠️ Baú do Tesouro Pirata!' : 'Caixa de Recompensa Pronta!'}
                </h1>
                <p className="text-xs sm:text-sm text-slate-300">
                  {source === 'pirate'
                    ? 'Você acertou 3 questões seguidas com o Tesouro Pirata! Gire a roleta e descubra seu saque dos mares!'
                    : source === 'solo'
                      ? 'Caixa sorteada no Treino Solo! Jogue Duelos e Arena para desbloquear Caixas Ouro e Diamante!'
                      : source === 'snake'
                        ? `${tierMeta.tagline} • ${payload.outcome === 'victory' ? 'Vitória conquistada na arena Snake!' : 'Caixa sorteada na arena Snake!'}`
                        : source === 'geoguess'
                          ? payload.outcome === 'solo' || payload.evaluation?.isSolo
                            ? 'Caixa sorteada na Expedição Solo! Jogue modos Multiplayer do Impacto - Geo para desbloquear Caixas Ouro e Diamante!'
                            : `${tierMeta.tagline} • ${
                                payload.outcome === 'victory'
                                  ? 'Vitória conquistada na expedição Impacto - Geo!'
                                  : payload.outcome === 'draw'
                                    ? 'Empate disputado no topo do Impacto - Geo!'
                                    : 'Caixa sorteada na expedição Impacto - Geo!'
                              }`
                          : tierMeta.tagline}
                </p>
                {payload.evaluation?.tierWeights && (
                  <div className="pt-1 flex flex-col items-center gap-1.5">
                    {payload.evaluation.positionLabel && (
                      <span className="text-[11px] font-black text-amber-200/95">
                        {payload.evaluation.positionLabel}
                      </span>
                    )}
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {CRATE_TIERS_ORDER.map(t => {
                        const pct = payload.evaluation.tierWeights[t] ?? 0
                        if (pct <= 0) return null
                        const meta = CRATE_TIER_META[t]
                        const isRolled = payload.tier === t
                        return (
                          <span
                            key={t}
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border tabular-nums ${
                              isRolled
                                ? 'bg-amber-400/20 border-amber-300/70 text-white shadow-[0_0_12px_rgba(250,204,21,0.3)]'
                                : 'bg-white/[0.04] border-white/10 text-slate-300'
                            }`}
                          >
                            {meta.emoji} {meta.label.replace('Caixa ', '')} {pct}%
                          </span>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 3D Stylized Floating Crate */}
              <div className="relative mx-auto w-44 h-44 flex items-center justify-center">
                <div
                  className="absolute inset-0 rounded-full blur-2xl opacity-65"
                  style={{ background: tierMeta.glowRgba }}
                />
                <motion.div
                  animate={
                    reducedMotion
                      ? undefined
                      : {
                          y: [0, -10, 0],
                          rotate: [0, -1.8, 1.8, 0],
                        }
                  }
                  transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                  className={`relative w-36 h-36 rounded-3xl bg-gradient-to-br ${tierMeta.gradient} border-2 ${tierMeta.borderClass} shadow-[0_20px_50px_rgba(0,0,0,0.65)] flex flex-col items-center justify-center gap-1`}
                >
                  <div className="absolute inset-x-3 top-3 h-1.5 rounded-full bg-white/25" />
                  <span className="text-6xl drop-shadow-[0_6px_14px_rgba(0,0,0,0.6)]">{tierMeta.emoji}</span>
                  <span className="text-[10px] font-black uppercase tracking-widest text-white/90">
                    {payload.tier.toUpperCase()}
                  </span>
                </motion.div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  autoFocus
                  onClick={startSpin}
                  className="play-power-sheen px-8 py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-500 hover:brightness-110 text-slate-950 font-black text-base shadow-[0_12px_36px_rgba(250,204,21,0.45)] inline-flex items-center gap-2 cursor-pointer transition-transform active:scale-95"
                >
                  <Sparkles size={18} /> GIRAR E ABRIR CAIXA
                </button>
              </div>
            </motion.div>
          )}

          {/* CS:GO ROULETTE SPINNING */}
          {phase === 'spinning' && payload && (
            <div className="py-6 space-y-6">
              <div className="space-y-1">
                <h1 id={titleId} className="text-xl sm:text-2xl font-black text-white play-display">
                  Sorteando Recompensa...
                </h1>
                <p className="text-xs text-slate-400">Poderes Passivos Lendários • Capivaras • Stickers • Snake • XP • Moedas</p>
              </div>

              {/* Roulette Viewport */}
              <div
                ref={viewportRef}
                className="relative w-full h-52 rounded-2xl bg-slate-900/95 border border-white/15 shadow-[inset_0_0_40px_rgba(0,0,0,0.85)] overflow-hidden flex items-center play-crate-roulette-mask"
              >
                {/* Center Selector Needle */}
                <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center justify-between">
                  <div
                    ref={needleTopRef}
                    className="w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-t-[14px] border-t-amber-400 drop-shadow-[0_0_10px_rgba(250,204,21,0.95)] transition-transform duration-75"
                  />
                  <div className="w-0.5 flex-1 bg-gradient-to-b from-amber-400 via-yellow-200 to-amber-400 shadow-[0_0_16px_rgba(250,204,21,0.95)]" />
                  <div
                    ref={needleBottomRef}
                    className="w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-b-[14px] border-b-amber-400 drop-shadow-[0_0_10px_rgba(250,204,21,0.95)] transition-transform duration-75"
                  />
                </div>

                {/* Scrolling Strip */}
                <div
                  ref={stripRef}
                  className="flex items-center will-change-transform"
                  style={{ gap: `${CARD_GAP}px` }}
                >
                  {payload.rouletteItems.map((item, idx) => {
                    const rm = RARITY_META[item.rarity]
                    return (
                      <div
                        key={`${item.id}-${idx}`}
                        style={{ width: `${CARD_WIDTH}px` }}
                        className={`shrink-0 h-40 rounded-2xl bg-gradient-to-b ${rm.bgClass} border-2 ${rm.borderClass} p-2.5 flex flex-col items-center justify-between shadow-lg relative overflow-hidden`}
                      >
                        <div
                          className="absolute inset-x-0 bottom-0 h-1.5"
                          style={{ backgroundColor: rm.colorHex }}
                        />
                        <span className={`text-[10px] font-black uppercase tracking-wider ${rm.textClass}`}>
                          {rm.label}
                        </span>
                        <RewardVisual item={item} size="sm" />
                        <p className="text-[11px] font-extrabold text-white line-clamp-2 leading-tight px-1">
                          {item.name}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => finishReveal(payload)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-bold text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FastForward size={14} /> Pular Animação
              </button>
            </div>
          )}

          {/* EXPLOSIVE REVEAL */}
          {phase === 'revealed' && payload && (
            <AnimatePresence mode="wait">
              <motion.div
                key={payload.winner.id}
                initial={reducedMotion ? false : { opacity: 0, scale: 0.85, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="py-4 space-y-5 relative"
              >
                {/* Confetti for Rare / Epic / Legendary */}
                {!reducedMotion && payload.winner.rarity !== 'common' && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible">
                    {CONFETTI_PIECES.map(p => (
                      <motion.span
                        key={p.id}
                        initial={{ x: 0, y: 0, opacity: 1, scale: 0.6, rotate: 0 }}
                        animate={{ x: p.x, y: p.y, opacity: 0, scale: 1.1, rotate: p.rot }}
                        transition={{ duration: 1.25, ease: 'easeOut' }}
                        style={{
                          position: 'absolute',
                          width: p.size,
                          height: p.size,
                          backgroundColor: p.color,
                          borderRadius: p.id % 2 === 0 ? '999px' : '2px',
                        }}
                      />
                    ))}
                  </div>
                )}

                <div className="space-y-1">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-widest border ${winnerRarity.borderClass} bg-white/5 ${winnerRarity.textClass}`}
                  >
                    <Sparkles size={12} /> {winnerRarity.label} • {payload.winner.subtitle}
                  </span>
                  <h1
                    id={titleId}
                    className="text-2xl sm:text-4xl font-black text-white play-display pt-1"
                  >
                    {payload.winner.name}
                  </h1>
                  {payload.alreadyClaimed && (
                    <p className="text-[11px] font-bold text-slate-400">
                      Recompensa desta partida já resgatada anteriormente.
                    </p>
                  )}
                </div>

                {/* Glowing Winner Showcase */}
                <div className="relative mx-auto w-48 h-48 flex items-center justify-center">
                  <div
                    className="absolute inset-0 rounded-full blur-2xl opacity-75"
                    style={{ background: winnerRarity.glowRgba }}
                  />
                  <div
                    className={`relative w-44 h-44 rounded-3xl bg-gradient-to-b ${winnerRarity.bgClass} border-2 ${winnerRarity.borderClass} flex items-center justify-center shadow-[0_20px_60px_rgba(0,0,0,0.7)]`}
                  >
                    <RewardVisual item={payload.winner} size="lg" />
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  {isEquipableWinner && (
                    <button
                      type="button"
                      disabled={equipping || equipped}
                      onClick={handleEquipNow}
                      className={`px-5 py-3 rounded-2xl font-black text-sm inline-flex items-center gap-2 transition-all cursor-pointer ${
                        equipped
                          ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                          : 'bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-100'
                      }`}
                    >
                      {equipping ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : equipped ? (
                        <Check size={16} />
                      ) : (
                        <Sparkles size={16} />
                      )}
                      {equipped
                        ? payload.winner.snakeItemId
                          ? 'Equipado no Snake!'
                          : 'Ativado na Capivara!'
                        : payload.winner.kind === 'passive_power'
                          ? 'Ativar na Capivara'
                          : payload.winner.snakeItemId
                            ? 'Equipar no Snake'
                            : 'Equipar Agora'}
                    </button>
                  )}

                  <button
                    type="button"
                    autoFocus
                    onClick={handleClose}
                    className="play-power-sheen px-7 py-3 rounded-2xl bg-gradient-to-r from-violet-500 to-fuchsia-500 hover:brightness-110 text-white font-black text-sm shadow-[0_10px_30px_rgba(168,85,247,0.4)] cursor-pointer"
                  >
                    Coletar e Continuar
                  </button>
                </div>
              </motion.div>
            </AnimatePresence>
          )}
        </div>
      </div>
    </dialog>
  )
}
