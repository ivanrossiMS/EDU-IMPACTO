'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeft,
  Coins,
  Crown,
  Flame,
  Gift,
  Loader2,
  RotateCcw,
  Sparkles,
  Swords,
  Timer,
  Trophy,
  Zap,
} from 'lucide-react'
import { CRATE_TIER_META, RARITY_META, type CrateTier } from '@/lib/impacto-play/rewardCrate'
import type { CrateApiPayload } from '@/components/impacto-play/RewardCrateModal'
import {
  ALL_SNAKE_SKILL_COMBO_IDS,
  SNAKE_HATS,
  SNAKE_HEADS,
  SNAKE_POWERS,
  SNAKE_SKINS,
  SNAKE_SKILL_COMBOS,
  SNAKE_TRAILS,
  type SnakeCosmeticsSelection,
  type SnakeMatchResultSummary,
  type SnakeModeMeta,
  type SnakeSkinDef,
  type SnakeTeamStanding,
} from '@/lib/impacto-play/snake/types'
import {
  formatSnakeShortName,
  resolveSnakeShortNames,
} from '@/lib/impacto-play/snake/nameFormat'
import {
  drawCustomParticleShape,
  drawUltraModernSnake,
  getTrailParticleSpec,
} from '@/lib/impacto-play/snake/renderer'
import type { SnakeTrailParticleShape } from '@/lib/impacto-play/snake/physics'
import type { SnakeFinalLeaderboardEntry } from '@/lib/impacto-play/snake/leaderboard'
import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { AnimatedNumber } from '@/components/impacto-play/DuelResultCinematic'
import { cn } from '@/lib/utils'

export type { SnakeFinalLeaderboardEntry }

interface SnakeMatchFinishCinematicProps {
  open: boolean
  modeMeta: SnakeModeMeta
  player: {
    playerId: string
    displayName: string
    level: number
    turma?: string
    avatarUrl?: string
    backgroundUrl?: string | null
    borderUrl?: string | null
    stickerUrls?: string[]
    passivePowers?: PassivePowerId[]
    isStaffSpectator?: boolean
    isGuardianReadOnly?: boolean
  }
  cosmetics: SnakeCosmeticsSelection
  summary: SnakeMatchResultSummary
  xpAwarded: number
  coinsAwarded: number
  isStaffNoXp?: boolean
  leveledUp?: boolean
  oldLevel?: number
  newLevel?: number
  submittingFinish: boolean
  rewardsLoaded?: boolean
  startingPlayAgain: boolean
  finalLeaderboard: SnakeFinalLeaderboardEntry[]
  teamStandings?: SnakeTeamStanding[]
  crateEligible?: boolean
  crateChancePct?: number | null
  crateTier?: CrateTier | null
  crateClaimedReward?: CrateApiPayload | null
  onOpenCrate?: () => void
  onPlayAgain: () => void
  onBackToLobby: () => void
}

const RARITY_BADGE_META: Record<SnakeSkinDef['rarity'], { label: string; className: string }> = {
  common: {
    label: 'Comum',
    className: 'bg-slate-800/85 border-slate-400/35 text-slate-200',
  },
  rare: {
    label: 'Rara',
    className: 'bg-sky-950/85 border-sky-400/45 text-sky-200',
  },
  epic: {
    label: 'Épica',
    className: 'bg-fuchsia-950/85 border-fuchsia-400/45 text-fuchsia-200',
  },
  legendary: {
    label: 'Lendária',
    className: 'bg-amber-950/85 border-amber-400/55 text-amber-200',
  },
}

interface SnakeLiveMiniPreviewProps {
  cosmetics: SnakeCosmeticsSelection
  skin: SnakeSkinDef
  avatarUrl?: string
  isWinner: boolean
  reducedMotion: boolean
}

/**
 * Renders a crisp, Retina-scaled live mini preview of the player's equipped snake
 * (skin pattern, character head, hat, trail particles, and winner crown).
 */
const SnakeLiveMiniPreview: React.FC<SnakeLiveMiniPreviewProps> = ({
  cosmetics,
  skin,
  avatarUrl,
  isWinner,
  reducedMotion,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const W = 138
    const H = 46
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)

    let raf = 0
    let simTime = 0.35
    let lastTs = performance.now()
    let particleAccum = 0
    const particles: Array<{
      x: number
      y: number
      vx: number
      vy: number
      life: number
      color: string
      shape: SnakeTrailParticleShape
      rot: number
    }> = []

    const drawFrame = (dtSec: number, animate: boolean) => {
      if (animate) {
        simTime += dtSec
      }
      const simFrame = Math.floor(simTime * 28)

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)

      const bg = ctx.createRadialGradient(W * 0.5, H * 0.5, 4, W * 0.5, H * 0.5, W * 0.6)
      bg.addColorStop(0, `${skin.c1}26`)
      bg.addColorStop(1, 'rgba(2, 6, 23, 0.72)')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, W, H)

      const r = 8.0
      const segsCount = 11
      const segSpacing = r * 0.72
      const cx = W * 0.5
      const cy = H * 0.58
      const pointAt = (u: number) => ({
        x: cx + Math.sin(u) * (W * 0.31),
        y: cy + Math.sin(u * 2) * (H * 0.15),
      })

      let u = animate ? simTime * 1.1 + 0.35 : 0.35
      let prevPt = pointAt(u)
      const segs: Array<{ x: number; y: number }> = [prevPt]
      for (let i = 1; i < segsCount; i++) {
        let dist = 0
        let guard = 0
        while (dist < segSpacing && guard < 36) {
          u -= 0.045
          const nextPt = pointAt(u)
          dist += Math.hypot(nextPt.x - prevPt.x, nextPt.y - prevPt.y)
          prevPt = nextPt
          guard += 1
        }
        segs.push(prevPt)
      }

      if (animate) {
        particleAccum += dtSec
        if (particleAccum >= 0.08 && segs[segs.length - 1]) {
          particleAccum = 0
          const tail = segs[segs.length - 1]
          const spec = getTrailParticleSpec(cosmetics.trailId, simFrame)
          particles.push({
            x: tail.x,
            y: tail.y,
            vx: (Math.random() - 0.5) * 18,
            vy: (Math.random() - 0.5) * 18,
            life: 1,
            color: spec.color,
            shape: spec.shape,
            rot: Math.random() * Math.PI * 2,
          })
          if (particles.length > 18) particles.shift()
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        if (animate) {
          p.x += p.vx * dtSec
          p.y += p.vy * dtSec
          p.rot += dtSec * 2.2
          p.life -= dtSec * 1.35
        }
        if (p.life <= 0) {
          particles.splice(i, 1)
          continue
        }
        ctx.globalAlpha = Math.max(0, p.life)
        drawCustomParticleShape(ctx, p.x, p.y, 2.4, p.color, p.shape, p.rot)
      }
      ctx.globalAlpha = 1

      const head = segs[0]
      const neck = segs[1] || head
      const angle = Math.atan2(head.y - neck.y, head.x - neck.x)

      drawUltraModernSnake(
        ctx,
        {
          x: head.x,
          y: head.y,
          angle,
          targetAngle: angle,
          mass: 240,
          path: segs,
          skin,
          cosmetics,
          avatarUrl: avatarUrl || '/play/avatars/default-impacto.png',
          gulpWave: 0,
          blinkSeed: 12,
          activePower: null,
          frozenTicks: 0,
          spawnShieldTicks: 0,
          isCrownedLeader: cosmetics.hatId === 'crown' || isWinner,
        },
        simFrame,
        animate && simTime % 7 > 5.4,
        { overrideSegs: segs, overrideRadius: r }
      )
    }

    drawFrame(0, false)

    if (reducedMotion) {
      if (cosmetics.headId === 'capybara' && typeof Image !== 'undefined') {
        const rawUrl = avatarUrl || '/play/avatars/default-impacto.png'
        const resolvedUrl =
          rawUrl.startsWith('/play/avatars/') && rawUrl.endsWith('.png') && !rawUrl.includes('?')
            ? `${rawUrl}?v=2`
            : rawUrl
        const preload = new Image()
        preload.onload = () => drawFrame(0, false)
        preload.src = resolvedUrl
      }
      return
    }

    const tick = (nowTs: number) => {
      const dtSec = Math.min(0.05, Math.max(0, (nowTs - lastTs) / 1000))
      lastTs = nowTs
      drawFrame(dtSec, true)
      if (!document.hidden) {
        raf = requestAnimationFrame(tick)
      }
    }

    const onVisibility = () => {
      cancelAnimationFrame(raf)
      if (!document.hidden) {
        lastTs = performance.now()
        raf = requestAnimationFrame(tick)
      }
    }

    document.addEventListener('visibilitychange', onVisibility)
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [avatarUrl, cosmetics, isWinner, reducedMotion, skin])

  return (
    <div
      className="relative shrink-0 rounded-xl border border-white/15 bg-slate-950/90 overflow-hidden shadow-inner"
      style={{
        width: 138,
        height: 46,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.1), 0 0 18px ${skin.c1}24`,
      }}
    >
      <canvas ref={canvasRef} aria-hidden="true" className="block w-[138px] h-[46px]" />
    </div>
  )
}

const CONFETTI_PIECES = Array.from({ length: 28 }, (_, i) => {
  const colors = ['#facc15', '#22d3ee', '#f472b6', '#a78bfa', '#34d399', '#fb923c']
  return {
    id: i,
    leftPct: 3 + ((i * 11) % 94),
    delay: (i % 7) * 0.14,
    dur: 3.2 + (i % 5) * 0.45,
    rot: (i % 2 === 0 ? 1 : -1) * (160 + i * 24),
    color: colors[i % colors.length],
    size: 7 + (i % 4) * 3,
  }
})

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

function resolveHeadlineAndTheme(summary: SnakeMatchResultSummary) {
  const rank = Math.max(1, Number(summary.finalRank || 1))
  const isWinner = Boolean(summary.isWinner)
  const isTeamMode = summary.mode === 'equipes' || summary.mode === 'batalha_turmas'
  const isTop3 = rank <= 3

  if (isWinner) {
    return {
      kicker: 'VITÓRIA LENDÁRIA',
      title: isTeamMode ? 'EQUIPE CAMPEÃ!' : 'CAMPEÃO DA ARENA!',
      subtitle:
        isTeamMode && rank > 1
          ? 'Seu time dominou a arena IMPACTO - Snake!'
          : 'Você dominou a arena IMPACTO - Snake!',
      crest: '👑',
      accent: '#facc15',
      secondary: '#22d3ee',
      titleGradient: 'from-amber-200 via-yellow-300 to-cyan-300',
      backdrop: 'radial-gradient(circle at 50% 30%, rgba(250,204,21,0.28) 0%, rgba(6,12,28,0.96) 68%)',
      confetti: true,
    }
  }
  if (rank === 2) {
    return {
      kicker: 'PÓDIO DE ELITE',
      title: 'VICE-CAMPEÃO!',
      subtitle: 'Quase no topo — atuação incrível na arena!',
      crest: '🥈',
      accent: '#38bdf8',
      secondary: '#a78bfa',
      titleGradient: 'from-cyan-200 via-sky-300 to-violet-300',
      backdrop: 'radial-gradient(circle at 50% 30%, rgba(56,189,248,0.26) 0%, rgba(6,12,28,0.96) 68%)',
      confetti: true,
    }
  }
  if (isTop3) {
    return {
      kicker: 'PÓDIO CONQUISTADO',
      title: 'TOP 3 DA ARENA!',
      subtitle: 'Presença garantida entre os gigantes da partida!',
      crest: '🥉',
      accent: '#34d399',
      secondary: '#22d3ee',
      titleGradient: 'from-emerald-200 via-cyan-300 to-sky-300',
      backdrop: 'radial-gradient(circle at 50% 30%, rgba(52,211,153,0.25) 0%, rgba(6,12,28,0.96) 68%)',
      confetti: true,
    }
  }

  let funTitle = 'PARTIDA FINALIZADA!'
  let funSub = 'Boa corrida na arena! Cada partida fortalece sua evolução.'
  if (summary.eliminations >= 15) {
    funTitle = 'CAÇADOR IMPLACÁVEL!'
    funSub = `${summary.eliminations} abates registrados na arena!`
  } else if (summary.maxMass >= 4000) {
    funTitle = 'COLOSSO DA ARENA!'
    funSub = `Sua cobra alcançou ${summary.maxMass.toLocaleString('pt-BR')} de massa!`
  } else if (summary.powersUsedCount >= 10) {
    funTitle = 'MESTRE DOS PODERES!'
    funSub = `${summary.powersUsedCount} poderes táticos ativados na partida!`
  } else if ((summary.comboMasterTotal || 0) >= 2) {
    funTitle = 'COMBO MASTER!'
    funSub = `${summary.comboMasterTotal} combos de habilidade executados com maestria!`
  }

  return {
    kicker: `COLOCAÇÃO #${rank}`,
    title: funTitle,
    subtitle: funSub,
    crest: '🐍',
    accent: '#818cf8',
    secondary: '#22d3ee',
    titleGradient: 'from-cyan-200 via-indigo-200 to-fuchsia-300',
    backdrop: 'radial-gradient(circle at 50% 30%, rgba(99,102,241,0.26) 0%, rgba(6,12,28,0.97) 70%)',
    confetti: false,
  }
}

export const SnakeMatchFinishCinematic: React.FC<SnakeMatchFinishCinematicProps> = ({
  open,
  modeMeta,
  player,
  cosmetics,
  summary,
  xpAwarded,
  coinsAwarded,
  isStaffNoXp = false,
  leveledUp,
  newLevel,
  submittingFinish,
  rewardsLoaded = true,
  startingPlayAgain,
  finalLeaderboard,
  teamStandings = [],
  crateEligible = false,
  crateChancePct = null,
  crateTier = null,
  crateClaimedReward = null,
  onOpenCrate,
  onPlayAgain,
  onBackToLobby,
}) => {
  const reducedMotion = useReducedMotion()
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const [actionsReady, setActionsReady] = useState(false)
  const theme = resolveHeadlineAndTheme(summary)

  const skin = SNAKE_SKINS.find(s => s.id === cosmetics.skinId) || SNAKE_SKINS[0]
  const head = SNAKE_HEADS.find(h => h.id === cosmetics.headId) || SNAKE_HEADS[0]
  const hat = SNAKE_HATS.find(h => h.id === cosmetics.hatId) || SNAKE_HATS[0]
  const trail = SNAKE_TRAILS.find(t => t.id === cosmetics.trailId) || SNAKE_TRAILS[0]
  const rarityMeta = RARITY_BADGE_META[skin.rarity] || RARITY_BADGE_META.common
  const finalLeaderboardShortNames = useMemo(
    () => resolveSnakeShortNames(finalLeaderboard, 18),
    [finalLeaderboard]
  )

  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg) return
    if (open) {
      setActionsReady(false)
      if (!dlg.open) dlg.showModal()
      if (stageRef.current) {
        stageRef.current.scrollTop = 0
      }
      // Focus non-button scroll container so holding Space/Enter (Turbo) at match end never auto-clicks CTA buttons
      stageRef.current?.focus({ preventScroll: true })
      const unlockTimer = setTimeout(() => setActionsReady(true), 850)
      return () => clearTimeout(unlockTimer)
    }
    if (dlg.open) {
      dlg.close()
    }
  }, [open])

  if (!open) return null

  const displayLevel = newLevel || player.level || 1
  const isWinner = Boolean(summary.isWinner)
  const isReadOnly = Boolean(player.isStaffSpectator || player.isGuardianReadOnly)
  const powersUsedUnique = Array.isArray(summary.powersUsed) ? summary.powersUsed.slice(0, 8) : []
  const isLoadingFinalData = submittingFinish || (!isReadOnly && !rewardsLoaded)
  const showActionButtons = !isLoadingFinalData && actionsReady
  const playAgainDisabled = !showActionButtons || startingPlayAgain
  const backDisabled = !showActionButtons || startingPlayAgain

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="snake-finish-title"
      onCancel={e => {
        // Never auto-exit on Escape or ambient cancel; wait for explicit user button choice
        e.preventDefault()
      }}
      className="play-snake-finish-dialog z-50"
    >
      {/* Fixed Atmospheric Backdrop & Celebratory Particles (separate from scroll container) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden flex items-center justify-center"
        style={{
          background: theme.backdrop,
        }}
      >
        {/* Rotating volumetric sunburst rays */}
        {!reducedMotion && (
          <motion.div
            initial={{ opacity: 0, scale: 0.7, rotate: 0 }}
            animate={{ opacity: [0, 0.7, 0.42], scale: 1.35, rotate: 52 }}
            transition={{ duration: 2.6, ease: 'easeOut' }}
            className="w-[min(140vmax,1100px)] h-[min(140vmax,1100px)] shrink-0"
            style={{
              background: `repeating-conic-gradient(from 0deg, ${theme.accent}2b 0deg 8deg, transparent 8deg 24deg)`,
              maskImage: 'radial-gradient(circle, black 10%, transparent 66%)',
              WebkitMaskImage: 'radial-gradient(circle, black 10%, transparent 66%)',
            }}
          />
        )}

        {/* Expanding entrance shockwaves */}
        {!reducedMotion &&
          [0, 0.2].map((delay, idx) => (
            <motion.div
              key={idx}
              initial={{ opacity: 0.85, scale: 0.3 }}
              animate={{ opacity: 0, scale: 2.3 }}
              transition={{ duration: 1.15, delay, ease: 'easeOut' }}
              className="absolute w-72 h-72 rounded-full border-2"
              style={{ borderColor: idx === 0 ? theme.accent : theme.secondary }}
            />
          ))}

        {/* Celebratory confetti rain */}
        {!reducedMotion &&
          (theme.confetti ? CONFETTI_PIECES : CONFETTI_PIECES.slice(0, 12)).map(c => (
            <motion.span
              key={c.id}
              initial={{ y: '-8vh', opacity: 0, rotate: 0 }}
              animate={{ y: '108vh', opacity: [0, 1, 1, 0], rotate: c.rot }}
              transition={{ duration: c.dur, delay: c.delay, repeat: Infinity, ease: 'linear' }}
              style={{
                left: `${c.leftPct}%`,
                width: c.size,
                height: Math.round(c.size * 0.55),
                backgroundColor: c.color,
              }}
              className="absolute top-0 rounded-sm shadow-sm"
            />
          ))}
      </div>

      {/* Dedicated Scroll Container (keeps <dialog> overflow:hidden so top-layer scroll works reliably on mobile & DevTools) */}
      <div
        ref={stageRef}
        tabIndex={-1}
        className="play-snake-finish-scroll relative z-10 h-full w-full overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y select-none outline-none"
      >
        <div className="min-h-full w-full flex flex-col items-center px-3 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(2rem,env(safe-area-inset-bottom,0px))] sm:p-5">
          {/* Main Ultra-Modern Final Debrief Card */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.9, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            className="relative z-10 my-auto w-full max-w-[52rem] shrink-0 rounded-[1.5rem] sm:rounded-[2rem] bg-slate-950/90 border-2 p-3.5 sm:p-6 shadow-[0_30px_90px_rgba(2,6,23,0.9)] space-y-3 sm:space-y-4 overflow-hidden"
          style={{
            borderColor: `${theme.accent}66`,
            boxShadow: `0 28px 90px -15px ${theme.accent}55, inset 0 1px 0 rgba(255,255,255,0.16)`,
          }}
        >
          {/* Ambient top aura */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[36rem] h-64 rounded-full opacity-35"
            style={{
              background: `radial-gradient(ellipse at center, ${theme.accent}99 0%, ${theme.secondary}55 45%, transparent 72%)`,
            }}
          />

          {/* 1. Ultra-Modern Hero Champion Stage (Big Interactive Avatar + Telemetry + Live Snake Showcase) */}
          <header
            className="play-snake-finish-hero relative z-10 rounded-[1.25rem] sm:rounded-[1.65rem] border p-3.5 sm:p-5 overflow-hidden"
            style={
              {
                '--finish-accent': theme.accent,
                '--finish-secondary': theme.secondary,
              } as React.CSSProperties
            }
          >
            {/* Subtle Arena Dot Matrix inside Hero Stage */}
            <div aria-hidden="true" className="play-arena-grid-bg pointer-events-none absolute inset-0 opacity-25" />

            <div className="relative z-10 play-snake-finish-grid">
              {/* LEFT: Giant 3D Interactive Avatar Pedestal with Crown & Rank Medallion */}
              <motion.div
                initial={reducedMotion ? false : { scale: 0.78, opacity: 0, y: 12 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 20, delay: 0.05 }}
                className="relative shrink-0 flex flex-col items-center justify-center py-1"
              >
                {/* Volumetric Aurora Glow Behind Avatar */}
                <div
                  aria-hidden="true"
                  className="play-pedestal-pulse pointer-events-none absolute -inset-5 rounded-[3rem] opacity-55"
                  style={{
                    background: `radial-gradient(circle, ${theme.accent}66 0%, ${theme.secondary}38 48%, transparent 74%)`,
                  }}
                />

                {/* Rotating Orbital Energy Halo */}
                {!reducedMotion && (
                  <div
                    aria-hidden="true"
                    className="play-spin-slow pointer-events-none absolute -inset-2 rounded-[2.7rem] opacity-70"
                    style={{
                      background: `conic-gradient(from 0deg, transparent 0deg, ${theme.accent} 65deg, transparent 145deg, ${theme.secondary} 230deg, transparent 320deg)`,
                      maskImage: 'radial-gradient(farthest-side, transparent calc(100% - 3px), black calc(100% - 2px))',
                      WebkitMaskImage:
                        'radial-gradient(farthest-side, transparent calc(100% - 3px), black calc(100% - 2px))',
                    }}
                  />
                )}

                {/* Floating Crest Medallion (Crown / Medal / Snake) */}
                <motion.div
                  initial={reducedMotion ? false : { scale: 0.4, rotate: -18, y: 10 }}
                  animate={{ scale: 1, rotate: 0, y: 0 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 16, delay: 0.14 }}
                  aria-hidden="true"
                  className="play-snake-crest-float absolute -top-2 -left-2 sm:-top-3 sm:-left-3 z-30 w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl flex items-center justify-center text-lg sm:text-[1.7rem] border-2 shadow-xl"
                  style={{
                    background: `linear-gradient(145deg, rgba(15,23,42,0.95), rgba(30,41,59,0.92))`,
                    borderColor: theme.accent,
                    boxShadow: `0 10px 24px -6px ${theme.accent}aa, inset 0 1px 0 rgba(255,255,255,0.28)`,
                  }}
                >
                  {theme.crest}
                </motion.div>

                {/* Giant 3D Interactive Avatar */}
                <AvatarComposer
                  avatarUrl={player.avatarUrl || '/play/avatars/default-impacto.png'}
                  backgroundUrl={player.backgroundUrl}
                  borderUrl={player.borderUrl}
                  stickerUrls={player.stickerUrls || []}
                  size="lg"
                  className="play-snake-finish-avatar relative z-10 border-2 border-white/30"
                  isFloating={!reducedMotion}
                  interactiveGlow
                />

                {/* High-Contrast Metallic Rank Medallion */}
                <div
                  className="relative z-30 -mt-3.5 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-black text-slate-950 border-2 border-slate-950 shadow-xl tabular-nums"
                  style={{
                    background: `linear-gradient(135deg, #fef08a 0%, ${theme.accent} 45%, ${theme.secondary} 100%)`,
                    boxShadow: `0 8px 20px -4px ${theme.accent}99`,
                  }}
                >
                  {isWinner && <Crown size={12} strokeWidth={2.75} aria-hidden="true" />}
                  <span>#{summary.finalRank}</span>
                  {isWinner && <span className="tracking-wide uppercase text-[10px]">Campeão</span>}
                </div>
              </motion.div>

              {/* RIGHT: Telemetry Pills + Display Headline + Full Player Identity + Live Snake Showcase */}
              <div className="min-w-0 flex-1 w-full space-y-2.5">
                {/* Top Match Context Pills */}
                <div className="play-snake-finish-meta flex flex-wrap items-center gap-2">
                  <span
                    className="play-power-sheen inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] sm:text-[11px] font-black uppercase tracking-widest border text-white shadow-sm"
                    style={{
                      background: `${theme.accent}24`,
                      borderColor: `${theme.accent}70`,
                    }}
                  >
                    <Sparkles size={11} style={{ color: theme.accent }} aria-hidden="true" />
                    <span>{theme.kicker}</span>
                  </span>

                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold text-slate-100 border bg-slate-950/65"
                    style={{ borderColor: `${modeMeta.accentColor}55` }}
                  >
                    <span aria-hidden="true">{modeMeta.emoji}</span>
                    <span>{modeMeta.name}</span>
                  </span>

                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/65 border border-cyan-400/35 px-3 py-1 text-[11px] font-extrabold text-cyan-200 tabular-nums">
                    <Timer size={12} className="text-cyan-300" aria-hidden="true" />
                    <span>{formatDuration(summary.durationSeconds)}</span>
                  </span>
                </div>

                {/* Grand Display Headline & Subtitle */}
                <div className="space-y-1">
                  <h1
                    id="snake-finish-title"
                    className={cn(
                      'play-snake-finish-title font-black play-display uppercase tracking-tight text-transparent bg-clip-text bg-gradient-to-r drop-shadow-[0_6px_20px_rgba(2,6,23,0.75)]',
                      theme.titleGradient
                    )}
                  >
                    {theme.title}
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-200/90 font-semibold leading-snug">
                    {theme.subtitle}
                  </p>
                </div>

                {/* Player Identity + Live Animated Mini-Snake Showcase */}
                <div className="rounded-2xl bg-slate-950/70 border border-white/14 p-2.5 sm:p-3.5 space-y-2 sm:space-y-2.5 shadow-inner">
                  {/* Full Player Name + Turma + Level Pill */}
                  <div className="play-snake-player-row flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-sm sm:text-[15px] font-black text-white leading-tight break-words">
                        {player.displayName}
                      </span>
                      {player.turma && (
                        <span className="rounded-lg bg-white/8 border border-white/12 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                          {player.turma}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isStaffNoXp && leveledUp && newLevel && (
                        <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[10px] font-black px-2 py-0.5">
                          ✨ Subiu de nível!
                        </span>
                      )}
                      {isStaffNoXp ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-200 text-[10px] font-black px-2.5 py-0.5 shadow">
                          <span>Colaborador</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 text-slate-950 text-[11px] font-black px-2.5 py-0.5 shadow tabular-nums">
                          <span>Nv.{displayLevel}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Live Slithering Snake Canvas + Skin / Head / Hat / Trail Chips */}
                  <div className="flex flex-col sm:flex-row items-center gap-3 pt-2 border-t border-white/10">
                    <SnakeLiveMiniPreview
                      cosmetics={cosmetics}
                      skin={skin}
                      avatarUrl={player.avatarUrl}
                      isWinner={isWinner}
                      reducedMotion={Boolean(reducedMotion)}
                    />

                    <div className="flex-1 min-w-0 w-full space-y-1.5 text-center sm:text-left">
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                        <span
                          className="inline-block w-3 h-3 rounded-full border border-white/40 shrink-0"
                          style={{ background: `linear-gradient(135deg, ${skin.c1}, ${skin.c2}, ${skin.c3})` }}
                        />
                        <span className="text-xs font-black text-white">{skin.name}</span>
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 text-[10px] font-black leading-none',
                            rarityMeta.className
                          )}
                        >
                          {rarityMeta.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 text-[10px] font-bold text-slate-200">
                        <span className="inline-flex items-center gap-1 rounded-lg bg-white/[0.06] border border-white/10 px-2 py-0.5">
                          <span aria-hidden="true">{head.emoji}</span>
                          <span>{head.name}</span>
                        </span>

                        {hat.id !== 'none' && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-white/[0.06] border border-white/10 px-2 py-0.5">
                            <span aria-hidden="true">{hat.emoji}</span>
                            <span>{hat.name}</span>
                          </span>
                        )}

                        <span className="inline-flex items-center gap-1 rounded-lg bg-white/[0.06] border border-white/10 px-2 py-0.5">
                          <span aria-hidden="true">{trail.emoji}</span>
                          <span>{trail.name}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </header>

          {/* 2. Prominent XP & Coins Rewards Bar */}
          {isReadOnly ? (
            <div className="relative z-10 rounded-2xl bg-slate-900/75 border border-white/12 px-4 py-3 text-center text-xs font-bold text-slate-300">
              Modo Espectador / Leitura — partida encerrada sem alteração de saldo.
            </div>
          ) : isLoadingFinalData ? (
            <div
              role="status"
              aria-live="polite"
              className="relative z-10 space-y-2.5"
            >
              <div className="relative overflow-hidden rounded-2xl bg-slate-900/85 border border-cyan-400/35 p-3.5 sm:p-4 shadow-lg">
                {!reducedMotion && (
                  <motion.div
                    aria-hidden="true"
                    animate={{ x: ['-100%', '200%'] }}
                    transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                    className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-cyan-400/14 to-transparent"
                  />
                )}
                <div className="relative z-10 flex flex-col sm:flex-row items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 text-xs sm:text-sm font-black text-cyan-100">
                    <Loader2 size={17} className="animate-spin text-cyan-300 shrink-0" aria-hidden="true" />
                    <span>Calculando XP, moedas, caixa e troféus...</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
                    <span className="rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 px-2 py-0.5 motion-safe:animate-pulse">
                      ✨ XP
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-200 px-2 py-0.5 motion-safe:animate-pulse">
                      <Coins size={11} aria-hidden="true" />
                      <span>Moedas</span>
                    </span>
                    <span className="rounded-full bg-fuchsia-500/15 border border-fuchsia-400/35 text-fuchsia-200 px-2 py-0.5 motion-safe:animate-pulse">
                      🎁 Caixa
                    </span>
                  </div>
                </div>
              </div>

              <div aria-hidden="true" className="grid grid-cols-2 gap-2.5 sm:gap-3">
                <div className="h-[68px] sm:h-[78px] rounded-2xl bg-cyan-500/10 border border-cyan-400/20 p-3 flex items-center gap-2.5">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-cyan-400/15 motion-safe:animate-pulse shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-2.5 w-14 rounded-full bg-cyan-300/20 motion-safe:animate-pulse" />
                    <div className="h-4 w-20 rounded-full bg-white/15 motion-safe:animate-pulse" />
                  </div>
                </div>
                <div className="h-[68px] sm:h-[78px] rounded-2xl bg-amber-500/10 border border-amber-400/20 p-3 flex items-center gap-2.5">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-amber-400/15 motion-safe:animate-pulse shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-2.5 w-16 rounded-full bg-amber-300/20 motion-safe:animate-pulse" />
                    <div className="h-4 w-16 rounded-full bg-white/15 motion-safe:animate-pulse" />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.14 }}
              className="relative z-10 grid grid-cols-2 gap-2.5 sm:gap-3"
            >
              {isStaffNoXp ? (
                <div className="rounded-2xl bg-gradient-to-r from-amber-500/12 via-slate-900/75 to-slate-900/75 border border-amber-400/35 p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3 shadow-lg min-w-0">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-amber-500/18 border border-amber-300/35 text-amber-200 flex items-center justify-center shrink-0">
                    <Sparkles size={18} className="sm:w-[22px] sm:h-[22px]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-amber-200 truncate">
                      Modo Colaborador
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-slate-200 leading-snug">
                      Sem XP e fora do ranking
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-gradient-to-r from-cyan-500/22 via-sky-500/12 to-indigo-500/18 border border-cyan-400/45 p-3 sm:p-4 flex items-center justify-between gap-2 sm:gap-3 shadow-lg min-w-0">
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-cyan-500/25 border border-cyan-300/45 text-cyan-200 flex items-center justify-center shrink-0">
                      <Sparkles size={18} className="sm:w-[22px] sm:h-[22px]" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-cyan-200 truncate">
                        XP Ganho
                      </div>
                      <div className="text-lg sm:text-2xl font-black text-white tabular-nums leading-tight">
                        +<AnimatedNumber to={xpAwarded} /> XP
                      </div>
                    </div>
                  </div>
                  {leveledUp && newLevel && (
                    <span className="hidden sm:inline-flex shrink-0 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-[10px] font-black px-2.5 py-1 shadow">
                      SUBIU P/ NV.{newLevel}!
                    </span>
                  )}
                </div>
              )}

              <div className="rounded-2xl bg-gradient-to-r from-amber-500/22 via-yellow-500/12 to-orange-500/18 border border-amber-400/45 p-3 sm:p-4 flex items-center justify-between gap-2 sm:gap-3 shadow-lg min-w-0">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-amber-500/25 border border-amber-300/45 text-amber-200 flex items-center justify-center shrink-0">
                    <Coins size={18} className="sm:w-[22px] sm:h-[22px]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-amber-200 truncate">
                      Moedas Ganhas
                    </div>
                    <div className="text-lg sm:text-2xl font-black text-amber-300 tabular-nums leading-tight flex items-center gap-1.5">
                      <span>+<AnimatedNumber to={coinsAwarded} /></span>
                      <Coins size={18} className="sm:w-5 sm:h-5 text-amber-300 shrink-0" aria-hidden="true" />
                    </div>
                  </div>
                </div>
                <span className="hidden sm:inline text-[10px] font-bold text-amber-200/80 shrink-0">Saldo unificado</span>
              </div>
            </motion.div>
          )}

          {/* 2.5 Reward Crate Callout (same unified crate system as Quiz!) */}
          {!isReadOnly && !submittingFinish && crateEligible && onOpenCrate && (
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.16 }}
              className="relative z-10"
            >
              {(() => {
                const effectiveTier: CrateTier = crateClaimedReward?.tier || crateTier || 'bronze'
                const tierMeta = CRATE_TIER_META[effectiveTier]
                const wonRarity = crateClaimedReward ? RARITY_META[crateClaimedReward.winner.rarity] : null
                return (
                  <div
                    className={cn(
                      'rounded-2xl border p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg bg-gradient-to-r',
                      tierMeta.gradient,
                      tierMeta.borderClass
                    )}
                    style={{
                      boxShadow: `0 12px 34px -12px ${tierMeta.glowRgba}`,
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0 w-full sm:w-auto text-left">
                      <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-slate-950/65 border border-white/20 flex items-center justify-center text-2xl shrink-0 shadow">
                        {tierMeta.emoji}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-start gap-1.5">
                          <span className="text-[10px] font-black uppercase tracking-widest text-white/85">
                            {crateClaimedReward ? 'Caixa Coletada' : 'Caixa de Recompensa Desbloqueada'}
                          </span>
                          {wonRarity && (
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded-full text-[9px] font-black uppercase border bg-slate-950/70',
                                wonRarity.borderClass,
                                wonRarity.textClass
                              )}
                            >
                              {wonRarity.label}
                            </span>
                          )}
                        </div>
                        <div className="text-sm sm:text-base font-black text-white truncate">
                          {crateClaimedReward
                            ? crateClaimedReward.winner.name
                            : `${tierMeta.label} • Pronta para girar!`}
                        </div>
                        <p className="text-[11px] font-semibold text-white/80 truncate">
                          {crateClaimedReward
                            ? crateClaimedReward.winner.subtitle
                            : tierMeta.tagline}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={onOpenCrate}
                      className={cn(
                        'w-full sm:w-auto shrink-0 px-4 py-2.5 rounded-xl font-black text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition active:scale-[0.98]',
                        crateClaimedReward
                          ? 'bg-slate-950/75 hover:bg-slate-900 border border-white/25 text-white'
                          : 'play-power-sheen bg-gradient-to-r from-amber-300 via-yellow-300 to-orange-400 hover:brightness-110 text-slate-950 shadow-[0_8px_24px_rgba(250,204,21,0.45)]'
                      )}
                    >
                      <Gift size={15} aria-hidden="true" />
                      <span>{crateClaimedReward ? 'Ver Recompensa' : 'Abrir Caixa de Recompensa'}</span>
                    </button>
                  </div>
                )
              })()}
            </motion.div>
          )}

          {!isReadOnly && !submittingFinish && rewardsLoaded && !crateEligible && (
            <div className="relative z-10 rounded-2xl border border-white/10 bg-slate-900/60 px-3.5 py-2.5 flex items-center justify-center gap-2 text-[11px] font-bold text-slate-300">
              <span aria-hidden="true">🎲</span>
              <span>
                Caixa de Recompensa não sorteada nesta partida
                {typeof crateChancePct === 'number' ? ` (${crateChancePct}% de chance)` : ''}. Continue jogando!
              </span>
            </div>
          )}

          {/* 3. Discreet Ultra-Modern Single-Line Telemetry Strip */}
          <motion.dl
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.18 }}
            aria-label="Métricas da partida"
            className="relative z-10 grid grid-cols-4 divide-x divide-white/[0.08] rounded-2xl bg-slate-900/55 border border-white/[0.09] backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] overflow-hidden"
          >
            <div className="px-1.5 py-2 sm:px-3 sm:py-2.5 flex flex-col items-center justify-center text-center gap-1 min-w-0 transition-colors hover:bg-white/[0.025]">
              <dt className="flex items-center justify-center gap-1 text-[8.5px] min-[400px]:text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.04em] sm:tracking-wider text-slate-400 whitespace-nowrap truncate max-w-full">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400/75 shrink-0" aria-hidden="true" />
                <span>Massa Máx.</span>
              </dt>
              <dd className="text-sm sm:text-base font-black text-cyan-300 tabular-nums leading-none">
                <AnimatedNumber to={summary.maxMass} />
              </dd>
            </div>

            <div className="px-1.5 py-2 sm:px-3 sm:py-2.5 flex flex-col items-center justify-center text-center gap-1 min-w-0 transition-colors hover:bg-white/[0.025]">
              <dt className="flex items-center justify-center gap-1 text-[8.5px] min-[400px]:text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.04em] sm:tracking-wider text-slate-400 whitespace-nowrap truncate max-w-full">
                <span className="w-1.5 h-1.5 rounded-full bg-violet-400/75 shrink-0" aria-hidden="true" />
                <span>Largura Máx.</span>
              </dt>
              <dd className="text-sm sm:text-base font-black text-violet-300 tabular-nums leading-none">
                {summary.maxWidthScale.toFixed(1)}×
              </dd>
            </div>

            <div className="px-1.5 py-2 sm:px-3 sm:py-2.5 flex flex-col items-center justify-center text-center gap-1 min-w-0 transition-colors hover:bg-white/[0.025]">
              <dt className="flex items-center justify-center gap-1 text-[8.5px] min-[400px]:text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.04em] sm:tracking-wider text-slate-400 whitespace-nowrap truncate max-w-full">
                <Swords size={10} className="text-rose-400/80 shrink-0" aria-hidden="true" />
                <span>Abates</span>
              </dt>
              <dd className="flex items-center justify-center gap-1 text-sm sm:text-base font-black text-rose-300 tabular-nums leading-none">
                <AnimatedNumber to={summary.eliminations} />
                {summary.regicides > 0 && (
                  <span
                    title={`${summary.regicides} Regicídio${summary.regicides > 1 ? 's' : ''}`}
                    className="inline-flex items-center rounded-md bg-amber-400/15 border border-amber-400/30 px-1 py-0.5 text-[9px] font-black text-amber-300 leading-none"
                  >
                    👑{summary.regicides}
                  </span>
                )}
              </dd>
            </div>

            <div className="px-1.5 py-2 sm:px-3 sm:py-2.5 flex flex-col items-center justify-center text-center gap-1 min-w-0 transition-colors hover:bg-white/[0.025]">
              <dt className="flex items-center justify-center gap-1 text-[8.5px] min-[400px]:text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.04em] sm:tracking-wider text-slate-400 whitespace-nowrap truncate max-w-full">
                <Zap size={10} className="text-emerald-400/80 shrink-0" aria-hidden="true" />
                <span>Poderes</span>
              </dt>
              <dd className="flex items-center justify-center gap-1 text-sm sm:text-base font-black text-emerald-300 tabular-nums leading-none min-w-0">
                <AnimatedNumber to={summary.powersUsedCount} />
                {powersUsedUnique.length > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] leading-none opacity-85 truncate">
                    {powersUsedUnique.slice(0, 3).map(pid => (
                      <span key={pid} title={SNAKE_POWERS[pid]?.name}>
                        {SNAKE_POWERS[pid]?.icon}
                      </span>
                    ))}
                    {powersUsedUnique.length > 3 && (
                      <span className="text-[9px] font-bold text-emerald-200/80">
                        +{powersUsedUnique.length - 3}
                      </span>
                    )}
                  </span>
                )}
              </dd>
            </div>
          </motion.dl>

          {/* 4. Secondary Breakdown Strip + Final Podium Snapshot */}
          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            {/* Secondary Stats */}
            <div className="lg:col-span-5 rounded-2xl bg-white/[0.035] border border-white/10 p-3.5 space-y-2.5">
              <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                <Flame size={12} className="text-amber-300" aria-hidden="true" /> Detalhes da Corrida
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-slate-950/60 border border-white/8 px-3 py-2">
                  <div className="text-[10px] text-slate-400 font-bold">Pontuação</div>
                  <div className="text-sm font-black text-white tabular-nums">
                    {summary.finalScore.toLocaleString('pt-BR')}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/60 border border-white/8 px-3 py-2">
                  <div className="text-[10px] text-slate-400 font-bold">Gemas & Cometas</div>
                  <div className="text-sm font-black text-amber-300 tabular-nums">{summary.bonusGemsEaten}</div>
                </div>
                <div className="rounded-xl bg-slate-950/60 border border-white/8 px-3 py-2">
                  <div className="text-[10px] text-slate-400 font-bold">Mega Núcleos</div>
                  <div className="text-sm font-black text-emerald-300 tabular-nums">{summary.megaCoresEaten}</div>
                </div>
                <div className="rounded-xl bg-slate-950/60 border border-white/8 px-3 py-2">
                  <div className="text-[10px] text-slate-400 font-bold">Caixas Bônus</div>
                  <div className="text-sm font-black text-fuchsia-300 tabular-nums">{summary.mysteryBoxesOpened}</div>
                </div>
              </div>
              {(summary.comboMasterTotal || 0) > 0 && (
                <div className="pt-1 border-t border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-amber-300">
                    <span>⚡ COMBO MASTER ({summary.comboMasterTotal})</span>
                    <span className="tabular-nums text-emerald-300">
                      +{(summary.comboMasterBonusScore || 0).toLocaleString('pt-BR')} pts
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_SNAKE_SKILL_COMBO_IDS.filter(
                      cid => Number(summary.comboMasterCounts?.[cid] || 0) > 0
                    ).map(cid => {
                      const def = SNAKE_SKILL_COMBOS[cid]
                      const count = Number(summary.comboMasterCounts?.[cid] || 0)
                      return (
                        <span
                          key={cid}
                          title={def.description}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-black border"
                          style={{
                            borderColor: `${def.color}55`,
                            backgroundColor: `${def.color}18`,
                            color: '#f8fafc',
                          }}
                        >
                          <span>{def.icon}</span>
                          <span>{def.name}</span>
                          {count > 1 && <span className="text-amber-300 tabular-nums">×{count}</span>}
                        </span>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Final Arena Ranking Snapshot */}
            <div className="lg:col-span-7 rounded-2xl bg-white/[0.035] border border-white/10 p-3.5 space-y-2.5">
              {teamStandings.length > 0 && (
                <div className="space-y-1.5 pb-2 border-b border-white/10">
                  <div className="text-[10px] font-black uppercase tracking-widest text-cyan-300 flex items-center justify-between">
                    <span>🏆 Placar Coletivo ({modeMeta.name})</span>
                    <span>Times / Turmas</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {teamStandings.map((ts, tidx) => (
                      <div
                        key={ts.id}
                        className={cn(
                          'rounded-xl px-2.5 py-1.5 border flex items-center justify-between gap-2 text-xs',
                          ts.isMyTeam
                            ? 'bg-cyan-500/18 border-cyan-400/50 text-white font-black'
                            : 'bg-slate-950/60 border-white/10 text-slate-200'
                        )}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[11px] shrink-0">
                            {tidx === 0 ? '👑' : `${tidx + 1}.`}
                          </span>
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: ts.color }}
                          />
                          <span className="truncate">{ts.label}</span>
                        </div>
                        <span className="font-black text-cyan-200 tabular-nums shrink-0 text-[11px]">
                          {ts.score.toLocaleString('pt-BR')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <Trophy size={12} className="text-amber-300" aria-hidden="true" /> Placar Final da Arena
                </span>
                <span className="text-slate-400 tabular-nums">
                  {finalLeaderboard.length > 5 ? 'Role • ' : ''}
                  {finalLeaderboard.length}{' '}
                  {finalLeaderboard.length === 1 ? 'participante' : 'participantes'}
                </span>
              </div>

              <div
                role="list"
                aria-label="Classificação completa dos participantes"
                className="max-h-[240px] sm:max-h-[276px] overflow-y-auto play-snake-scroll touch-pan-y space-y-1.5 pr-1"
              >
                {finalLeaderboard.length === 0 ? (
                  <div className="rounded-xl bg-slate-950/55 px-3 py-4 text-center text-xs text-slate-400">
                    Classificação final registrada.
                  </div>
                ) : (
                  finalLeaderboard.map((entry, idx) => {
                    const isSurvival = modeMeta.id === 'sobrevivencia'
                    const isEliminated = isSurvival && entry.alive === false
                    const resolvedEntry = finalLeaderboardShortNames.get(entry.id)
                    const shortEntryName =
                      resolvedEntry?.shortName ?? formatSnakeShortName(entry.name, { maxLength: 18 })
                    const isBotEntry = resolvedEntry?.isBot ?? Boolean(entry.isBot)
                    return (
                      <div
                        key={entry.id}
                        role="listitem"
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-xs border transition-colors',
                          entry.isLocal
                            ? 'bg-cyan-500/18 border-cyan-400/50 text-white font-black'
                            : isEliminated
                              ? 'bg-slate-950/40 border-rose-500/20 text-slate-300'
                              : 'bg-slate-950/55 border-white/8 text-slate-200'
                        )}
                      >
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                          <span className="w-6 text-center font-black shrink-0 tabular-nums">
                            {idx === 0 ? '👑' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`}
                          </span>
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: entry.color }} />
                          <span title={entry.name} className="truncate">
                            {shortEntryName}
                          </span>
                          {isBotEntry && (
                            <span
                              aria-label="Bot"
                              className="shrink-0 rounded bg-slate-800/95 border border-white/12 px-1 py-[1px] text-[8px] font-black uppercase tracking-wider text-slate-300 leading-none"
                            >
                              BOT
                            </span>
                          )}
                          <span className="text-[10px] font-bold text-amber-300/90 shrink-0 tabular-nums">
                            Nv.{entry.level}
                          </span>
                          {isSurvival && entry.alive === false && (
                            <span className="rounded-md bg-rose-500/20 border border-rose-400/35 px-1.5 py-0.5 text-[9px] font-black text-rose-200 shrink-0 leading-none">
                              {entry.leftMatch ? 'Morto • Saiu' : 'Eliminado'}
                            </span>
                          )}
                          {isSurvival && entry.alive === true && (
                            <span className="rounded-md bg-emerald-500/18 border border-emerald-400/35 px-1.5 py-0.5 text-[9px] font-black text-emerald-200 shrink-0 leading-none">
                              Vivo
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 tabular-nums text-[11px]">
                          <span className="text-rose-300 font-bold">{entry.kills}⚔</span>
                          {modeMeta.id === 'contra_tempo' && typeof entry.score === 'number' ? (
                            <span className="font-black text-cyan-200" title={`Massa: ${entry.mass.toLocaleString('pt-BR')}`}>
                              {entry.score.toLocaleString('pt-BR')} pts
                            </span>
                          ) : (
                            <span className="font-black text-cyan-200">{entry.mass.toLocaleString('pt-BR')}</span>
                          )}
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          </div>

          {/* 5. Action Buttons (shown only after all final rewards & crate data have loaded) */}
          <div className="relative z-10 pt-1">
            <AnimatePresence mode="wait">
              {!showActionButtons ? (
                <motion.div
                  key="finish-actions-loading"
                  initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  role="status"
                  aria-live="polite"
                  className="relative overflow-hidden rounded-2xl bg-slate-900/85 border border-cyan-400/30 px-4 py-3.5 shadow-lg"
                >
                  <div className="flex items-center justify-center gap-2.5 text-xs sm:text-sm font-black text-cyan-100">
                    <Loader2 size={17} className="animate-spin text-cyan-300 shrink-0" aria-hidden="true" />
                    <span>Carregando recompensas finais...</span>
                  </div>
                  <div aria-hidden="true" className="mt-2.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    {reducedMotion ? (
                      <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-indigo-400" />
                    ) : (
                      <motion.div
                        animate={{ x: ['-100%', '180%'] }}
                        transition={{ duration: 1.25, repeat: Infinity, ease: 'easeInOut' }}
                        className="h-full w-1/2 rounded-full bg-gradient-to-r from-emerald-400 via-cyan-300 to-indigo-400 shadow-[0_0_12px_rgba(34,211,238,0.8)]"
                      />
                    )}
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="finish-actions-ready"
                  initial={reducedMotion ? false : { opacity: 0, y: 10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                  className="flex flex-col sm:flex-row gap-2.5 sm:gap-3"
                >
                  <button
                    type="button"
                    disabled={playAgainDisabled}
                    onClick={() => {
                      if (!playAgainDisabled) onPlayAgain()
                    }}
                    className="flex-1 min-h-[46px] sm:min-h-[50px] rounded-2xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-indigo-500 hover:brightness-110 text-slate-950 font-black py-3 px-5 text-sm flex items-center justify-center gap-2 cursor-pointer shadow-[0_14px_32px_-10px_rgba(34,211,238,0.6)] transition active:scale-[0.99] disabled:opacity-65 disabled:cursor-not-allowed"
                  >
                    {startingPlayAgain ? (
                      <>
                        <Loader2 size={17} className="animate-spin" aria-hidden="true" />
                        <span>Criando Nova Arena...</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw size={17} aria-hidden="true" />
                        <span>Jogar Novamente (Nova Sala)</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={backDisabled}
                    onClick={() => {
                      if (!backDisabled) onBackToLobby()
                    }}
                    className="flex-1 min-h-[46px] sm:min-h-[50px] rounded-2xl bg-white/12 hover:bg-white/20 border border-white/20 text-white font-black py-3 px-5 text-sm flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-65 disabled:cursor-not-allowed"
                  >
                    <ArrowLeft size={17} aria-hidden="true" />
                    <span>Sair para Início do Snake</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
        </div>
      </div>
    </dialog>
  )
}
