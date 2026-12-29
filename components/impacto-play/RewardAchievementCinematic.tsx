'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion'
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Coins,
  Crown,
  Flame,
  Gift,
  RotateCcw,
  Sparkles,
  Star,
  Trophy,
  X,
  Zap,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import {
  CinematicRewardCanvas,
  type RewardBurstKind,
  type RewardBurstRequest,
} from '@/components/impacto-play/CinematicRewardCanvas'

export interface CelebratedMissionClaim {
  id?: string
  type?: 'daily' | 'weekly' | 'epic' | string
  title: string
  description?: string
  rewardXp: number
  rewardCoins: number
  leveledUp?: boolean
  oldLevel?: number
  newLevel?: number
}

export interface CelebratedAchievement {
  id: string
  title: string
  description?: string
  icon?: string
  category?: string
  reward_xp?: number
  reward_coins?: number
}

export interface RewardCelebrationPayload {
  pending?: boolean
  missionClaim?: CelebratedMissionClaim | null
  achievements?: CelebratedAchievement[]
}

export interface RewardAchievementCinematicProps {
  payload: RewardCelebrationPayload | null
  onDismiss: () => void
}

type StageKind = 'mission' | 'achievement'
type ActPhase = 'charge' | 'burst' | 'showcase'

interface ThemePalette {
  kicker: string
  chargeLabel: string
  borderClass: string
  badgeClass: string
  titleGradient: string
  accentHex: string
  secondaryHex: string
  tertiaryHex: string
  glowRgba: string
  backdropRadial: string
  particleColors: string[]
}

function getMissionTheme(type?: string, isBatch?: boolean): ThemePalette {
  if (isBatch) {
    return {
      kicker: 'Mega Pacote Cósmico',
      chargeLabel: 'Abrindo Pacote Completo de Missões...',
      borderClass: 'border-amber-300/65',
      badgeClass: 'bg-gradient-to-r from-amber-500/25 via-fuchsia-500/25 to-cyan-500/25 border-amber-300/55 text-amber-100',
      titleGradient: 'from-amber-200 via-yellow-100 to-cyan-200',
      accentHex: '#fbbf24',
      secondaryHex: '#22d3ee',
      tertiaryHex: '#e879f9',
      glowRgba: 'rgba(251, 191, 36, 0.5)',
      backdropRadial:
        'radial-gradient(circle at 50% 38%, rgba(251,191,36,0.22), rgba(168,85,247,0.2) 34%, rgba(34,211,238,0.12) 56%, rgba(2,6,23,0.95) 84%)',
      particleColors: ['#fbbf24', '#fef08a', '#22d3ee', '#e879f9', '#34d399', '#ffffff'],
    }
  }
  if (type === 'epic') {
    return {
      kicker: 'Missão Épica',
      chargeLabel: 'Quebrando Selo Épico...',
      borderClass: 'border-fuchsia-400/65',
      badgeClass: 'bg-fuchsia-500/22 border-fuchsia-300/50 text-fuchsia-100',
      titleGradient: 'from-fuchsia-200 via-amber-200 to-violet-200',
      accentHex: '#e879f9',
      secondaryHex: '#fbbf24',
      tertiaryHex: '#a855f7',
      glowRgba: 'rgba(232, 121, 249, 0.48)',
      backdropRadial:
        'radial-gradient(circle at 50% 38%, rgba(217,70,239,0.24), rgba(139,92,246,0.22) 38%, rgba(2,6,23,0.96) 80%)',
      particleColors: ['#e879f9', '#fbbf24', '#a855f7', '#f472b6', '#fef08a', '#ffffff'],
    }
  }
  if (type === 'weekly') {
    return {
      kicker: 'Missão Semanal',
      chargeLabel: 'Liberando Recompensa Semanal...',
      borderClass: 'border-emerald-400/60',
      badgeClass: 'bg-emerald-500/22 border-emerald-300/50 text-emerald-100',
      titleGradient: 'from-emerald-200 via-teal-100 to-amber-200',
      accentHex: '#34d399',
      secondaryHex: '#fbbf24',
      tertiaryHex: '#2dd4bf',
      glowRgba: 'rgba(52, 211, 153, 0.44)',
      backdropRadial:
        'radial-gradient(circle at 50% 38%, rgba(16,185,129,0.24), rgba(20,184,166,0.18) 38%, rgba(2,6,23,0.96) 80%)',
      particleColors: ['#34d399', '#6ee7b7', '#fbbf24', '#2dd4bf', '#ffffff'],
    }
  }
  return {
    kicker: 'Missão Diária',
    chargeLabel: 'Coletando Bônus Diário...',
    borderClass: 'border-cyan-400/60',
    badgeClass: 'bg-cyan-500/22 border-cyan-300/50 text-cyan-100',
    titleGradient: 'from-cyan-200 via-sky-100 to-amber-200',
    accentHex: '#22d3ee',
    secondaryHex: '#fbbf24',
    tertiaryHex: '#818cf8',
    glowRgba: 'rgba(34, 211, 238, 0.44)',
    backdropRadial:
      'radial-gradient(circle at 50% 38%, rgba(6,182,212,0.24), rgba(59,130,246,0.18) 38%, rgba(2,6,23,0.96) 80%)',
    particleColors: ['#22d3ee', '#7dd3fc', '#fbbf24', '#818cf8', '#ffffff'],
  }
}

function getAchievementTheme(category?: string, isMulti = false): ThemePalette {
  if (isMulti) {
    return {
      kicker: 'Galeria Lendária',
      chargeLabel: 'Reunindo Coleção de Troféus...',
      borderClass: 'border-amber-300/65',
      badgeClass: 'bg-amber-500/22 border-amber-300/55 text-amber-100',
      titleGradient: 'from-amber-200 via-yellow-100 to-orange-200',
      accentHex: '#fbbf24',
      secondaryHex: '#f97316',
      tertiaryHex: '#e879f9',
      glowRgba: 'rgba(251, 191, 36, 0.48)',
      backdropRadial:
        'radial-gradient(circle at 50% 35%, rgba(245,158,11,0.26), rgba(168,85,247,0.16) 42%, rgba(2,6,23,0.96) 82%)',
      particleColors: ['#fbbf24', '#fde047', '#f97316', '#e879f9', '#38bdf8', '#ffffff'],
    }
  }
  switch (category) {
    case 'snake':
      return {
        kicker: 'Arena Snake',
        chargeLabel: 'Forjando Insígnia da Arena...',
        borderClass: 'border-emerald-400/65',
        badgeClass: 'bg-emerald-500/22 border-emerald-300/55 text-emerald-100',
        titleGradient: 'from-emerald-200 via-lime-200 to-amber-200',
        accentHex: '#34d399',
        secondaryHex: '#a3e635',
        tertiaryHex: '#fbbf24',
        glowRgba: 'rgba(52, 211, 153, 0.46)',
        backdropRadial:
          'radial-gradient(circle at 50% 36%, rgba(16,185,129,0.25), rgba(132,204,22,0.15) 40%, rgba(2,6,23,0.96) 82%)',
        particleColors: ['#34d399', '#a3e635', '#fbbf24', '#2dd4bf', '#ffffff'],
      }
    case 'duelos':
      return {
        kicker: 'Glória nos Duelos',
        chargeLabel: 'Consagrando Vitória de Duelo...',
        borderClass: 'border-rose-400/65',
        badgeClass: 'bg-rose-500/22 border-rose-300/55 text-rose-100',
        titleGradient: 'from-rose-200 via-amber-200 to-orange-200',
        accentHex: '#fb7185',
        secondaryHex: '#fbbf24',
        tertiaryHex: '#f97316',
        glowRgba: 'rgba(251, 113, 133, 0.46)',
        backdropRadial:
          'radial-gradient(circle at 50% 36%, rgba(244,63,94,0.24), rgba(245,158,11,0.16) 40%, rgba(2,6,23,0.96) 82%)',
        particleColors: ['#fb7185', '#fbbf24', '#f97316', '#fde047', '#ffffff'],
      }
    case 'questoes':
    case 'materias':
      return {
        kicker: 'Sabedoria Acadêmica',
        chargeLabel: 'Registrando Feito de Conhecimento...',
        borderClass: 'border-sky-400/65',
        badgeClass: 'bg-sky-500/22 border-sky-300/55 text-sky-100',
        titleGradient: 'from-sky-200 via-cyan-100 to-amber-200',
        accentHex: '#38bdf8',
        secondaryHex: '#fbbf24',
        tertiaryHex: '#818cf8',
        glowRgba: 'rgba(56, 189, 248, 0.46)',
        backdropRadial:
          'radial-gradient(circle at 50% 36%, rgba(14,165,233,0.24), rgba(99,102,241,0.18) 40%, rgba(2,6,23,0.96) 82%)',
        particleColors: ['#38bdf8', '#22d3ee', '#fbbf24', '#818cf8', '#ffffff'],
      }
    case 'supremo':
    case 'streak':
      return {
        kicker: 'Conquista Suprema',
        chargeLabel: 'Coroando Marco Histórico...',
        borderClass: 'border-violet-400/70',
        badgeClass: 'bg-violet-500/25 border-violet-300/60 text-violet-100',
        titleGradient: 'from-amber-200 via-fuchsia-200 to-violet-200',
        accentHex: '#c084fc',
        secondaryHex: '#fbbf24',
        tertiaryHex: '#f472b6',
        glowRgba: 'rgba(192, 132, 252, 0.5)',
        backdropRadial:
          'radial-gradient(circle at 50% 36%, rgba(168,85,247,0.28), rgba(245,158,11,0.18) 40%, rgba(2,6,23,0.96) 82%)',
        particleColors: ['#c084fc', '#fbbf24', '#f472b6', '#fde047', '#ffffff'],
      }
    default:
      return {
        kicker: 'Troféu Oficial',
        chargeLabel: 'Desbloqueando Nova Conquista...',
        borderClass: 'border-amber-400/65',
        badgeClass: 'bg-amber-500/22 border-amber-300/55 text-amber-100',
        titleGradient: 'from-amber-200 via-yellow-100 to-orange-200',
        accentHex: '#fbbf24',
        secondaryHex: '#fb923c',
        tertiaryHex: '#fde047',
        glowRgba: 'rgba(251, 191, 36, 0.48)',
        backdropRadial:
          'radial-gradient(circle at 50% 36%, rgba(245,158,11,0.25), rgba(234,88,12,0.16) 40%, rgba(2,6,23,0.96) 82%)',
        particleColors: ['#fbbf24', '#fde047', '#fb923c', '#38bdf8', '#ffffff'],
      }
  }
}

interface RarityInfo {
  label: string
  pillClass: string
}

function getAchievementRarity(ach: CelebratedAchievement): RarityInfo {
  const xp = Number(ach.reward_xp || 0)
  if (ach.category === 'supremo' || xp >= 250) {
    return {
      label: 'LENDÁRIA',
      pillClass: 'bg-gradient-to-r from-amber-400/25 via-fuchsia-500/25 to-violet-500/25 border-amber-300/65 text-amber-100',
    }
  }
  if (xp >= 120) {
    return {
      label: 'ÉPICA',
      pillClass: 'bg-fuchsia-500/22 border-fuchsia-300/55 text-fuchsia-100',
    }
  }
  if (xp >= 60) {
    return {
      label: 'RARA',
      pillClass: 'bg-sky-500/22 border-sky-300/55 text-sky-100',
    }
  }
  return {
    label: 'OFICIAL',
    pillClass: 'bg-emerald-500/20 border-emerald-300/45 text-emerald-100',
  }
}

const CATEGORY_LABELS: Record<string, string> = {
  geral: 'Geral',
  questoes: 'Questões',
  materias: 'Matérias',
  duelos: 'Duelos',
  streak: 'Ofensiva',
  xp: 'XP & Evolução',
  moedas: 'Tesouro',
  nivel: 'Patentes',
  avatar: 'Estilo & Avatar',
  ranking: 'Ranking',
  missoes: 'Missões',
  cross_game: 'Multi-Jogos',
  snake: 'Arena Snake',
  supremo: 'Supremo',
}

function getMissionFunFlavor(claim: CelebratedMissionClaim, isBatch: boolean): string {
  if (isBatch) {
    return 'Combo devastador! Todo o pacote de recompensas já brilha na sua conta.'
  }
  if (claim.type === 'epic') {
    return 'Feito lendário registrado! Poucos jogadores chegam tão longe com tanta categoria.'
  }
  if (claim.type === 'weekly') {
    return 'Disciplina de campeão! A sua semana no Impacto Play acaba de render ouro.'
  }
  return 'Missão cumprida com estilo! Continue nesse ritmo para liberar ainda mais troféus.'
}

const AnimatedCounter: React.FC<{ to: number; reducedMotion: boolean }> = ({ to, reducedMotion }) => {
  const [val, setVal] = useState(reducedMotion ? to : 0)

  useEffect(() => {
    if (reducedMotion || to <= 0) {
      setVal(to)
      return
    }
    let raf = 0
    const duration = Math.min(1150, Math.max(460, 420 + Math.sqrt(to) * 24))
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3.2)
      setVal(Math.round(to * eased))
      if (t < 1) {
        raf = requestAnimationFrame(step)
      }
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to, reducedMotion])

  return <span className="tabular-nums">{val.toLocaleString('pt-BR')}</span>
}

export const RewardAchievementCinematic: React.FC<RewardAchievementCinematicProps> = ({
  payload,
  onDismiss,
}) => {
  const reducedMotion = Boolean(useReducedMotion())
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const primaryBtnRef = useRef<HTMLButtonElement | null>(null)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const burstSeqRef = useRef(0)

  const isPending = Boolean(payload?.pending)
  const hasMission = Boolean(payload?.missionClaim)
  const achievements = useMemo(() => payload?.achievements || [], [payload?.achievements])
  const hasAchievements = achievements.length > 0
  const isOpen = Boolean(payload && (hasMission || hasAchievements))

  const [stage, setStage] = useState<StageKind>('mission')
  const [act, setAct] = useState<ActPhase>(reducedMotion && !isPending ? 'showcase' : 'charge')
  const [shakeTick, setShakeTick] = useState(0)
  const [tapCombo, setTapCombo] = useState(0)
  const [bursts, setBursts] = useState<RewardBurstRequest[]>([])

  const pendingRef = useRef(isPending)
  pendingRef.current = isPending
  const chargeReadyRef = useRef(false)
  const burstFiredRef = useRef(false)
  const prevSessionKeyRef = useRef<string | null>(null)

  // 3D holographic pointer-tracking stage tilt
  const mouseX = useMotionValue(0)
  const mouseY = useMotionValue(0)
  const smoothX = useSpring(mouseX, { stiffness: 145, damping: 18 })
  const smoothY = useSpring(mouseY, { stiffness: 145, damping: 18 })
  const rotateY = useTransform(smoothX, [-0.5, 0.5], [-6.5, 6.5])
  const rotateX = useTransform(smoothY, [-0.5, 0.5], [5.5, -5.5])

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(t => clearTimeout(t))
    timersRef.current = []
  }, [])

  const pushBurst = useCallback(
    (req: Omit<RewardBurstRequest, 'id'>) => {
      if (reducedMotion) return
      burstSeqRef.current += 1
      const id = burstSeqRef.current
      setBursts(prev => [...prev.slice(-28), { ...req, id }])
    },
    [reducedMotion]
  )

  const claim = payload?.missionClaim
  const isBatchClaim = Boolean(
    claim?.id === 'claim-all' || (claim?.id && claim.id.startsWith('batch-'))
  )

  const theme = useMemo(() => {
    if (stage === 'mission' && claim) {
      return getMissionTheme(claim.type, isBatchClaim)
    }
    return getAchievementTheme(achievements[0]?.category, achievements.length > 1)
  }, [stage, claim, isBatchClaim, achievements])

  const fireStageGrandFinale = useCallback(
    (targetStage: StageKind, targetTheme: ThemePalette) => {
      const hasCoins =
        targetStage === 'mission'
          ? (claim?.rewardCoins ?? 0) > 0
          : achievements.some(a => (a.reward_coins ?? 0) > 0)
      const hasXp =
        targetStage === 'mission'
          ? (claim?.rewardXp ?? 0) > 0
          : achievements.some(a => (a.reward_xp ?? 0) > 0)

      setAct('burst')
      setShakeTick(s => s + 1)

      if (targetStage === 'mission') {
        playSfx.rewardBurst({
          isEpic: claim?.type === 'epic' || isBatchClaim,
          hasCoins,
          hasXp,
        })
      } else {
        playSfx.achievementFanfare(achievements.length)
      }

      if (!reducedMotion) {
        // Center explosive nova burst
        pushBurst({
          kind: 'radial',
          xRatio: 0.5,
          yRatio: 0.44,
          count: 115,
          power: 1.18,
          colors: targetTheme.particleColors,
          includeCoins: hasCoins,
          includeXpOrbs: hasXp,
        })
        // Corner confetti cannons
        pushBurst({
          kind: 'cannon',
          xRatio: 0.06,
          yRatio: 0.94,
          angleRad: -Math.PI / 3.1,
          spreadRad: 0.56,
          count: 42,
          power: 1.14,
          colors: targetTheme.particleColors,
          includeCoins: hasCoins,
        })
        pushBurst({
          kind: 'cannon',
          xRatio: 0.94,
          yRatio: 0.94,
          angleRad: -(2.1 * Math.PI) / 3.1,
          spreadRad: 0.56,
          count: 42,
          power: 1.14,
          colors: targetTheme.particleColors,
          includeCoins: hasCoins,
        })
        // Skyrocket fireworks in upper corners
        pushBurst({
          kind: 'firework',
          xRatio: 0.18,
          yRatio: 0.22,
          count: 1,
          colors: targetTheme.particleColors,
        })
        pushBurst({
          kind: 'firework',
          xRatio: 0.82,
          yRatio: 0.2,
          count: 1,
          colors: targetTheme.particleColors,
        })
      }

      const tShowcase = setTimeout(() => {
        setAct('showcase')
        requestAnimationFrame(() => {
          primaryBtnRef.current?.focus({ preventScroll: true })
        })
        if (!reducedMotion && hasCoins) {
          pushBurst({
            kind: 'coins',
            xRatio: 0.5,
            yRatio: 0.42,
            count: 26,
            power: 0.85,
            colors: ['#fbbf24', '#fef08a'],
          })
        }
      }, reducedMotion ? 0 : 620)
      timersRef.current.push(tShowcase)
    },
    [achievements, claim, isBatchClaim, pushBurst, reducedMotion]
  )

  const fireStageGrandFinaleRef = useRef(fireStageGrandFinale)
  fireStageGrandFinaleRef.current = fireStageGrandFinale

  const resolveThemeForStage = useCallback(
    (targetStage: StageKind) =>
      targetStage === 'mission' && claim
        ? getMissionTheme(claim.type, isBatchClaim)
        : getAchievementTheme(achievements[0]?.category, achievements.length > 1),
    [achievements, claim, isBatchClaim]
  )

  const runStageChoreography = useCallback(
    (targetStage: StageKind, withAnticipation: boolean) => {
      clearTimers()
      setStage(targetStage)
      setTapCombo(0)
      setBursts([])
      chargeReadyRef.current = !withAnticipation
      burstFiredRef.current = false

      const nextTheme = resolveThemeForStage(targetStage)

      if (reducedMotion) {
        if (pendingRef.current) {
          setAct('charge')
          return
        }
        burstFiredRef.current = true
        setAct('showcase')
        if (targetStage === 'mission') {
          playSfx.rewardBurst({
            isEpic: claim?.type === 'epic' || isBatchClaim,
            hasCoins: (claim?.rewardCoins ?? 0) > 0,
            hasXp: (claim?.rewardXp ?? 0) > 0,
          })
        } else {
          playSfx.achievementFanfare(achievements.length)
        }
        return
      }

      if (!withAnticipation) {
        if (pendingRef.current) {
          chargeReadyRef.current = true
          setAct('charge')
          return
        }
        burstFiredRef.current = true
        fireStageGrandFinaleRef.current(targetStage, nextTheme)
        return
      }

      setAct('charge')
      playSfx.rewardAnticipation(
        targetStage === 'mission'
          ? claim?.type === 'epic' || isBatchClaim
          : achievements.length > 1 || achievements.some(a => (a.reward_xp ?? 0) >= 120)
      )

      const minChargeMs = targetStage === 'mission' ? 380 : 340
      const tBurst = setTimeout(() => {
        chargeReadyRef.current = true
        if (!pendingRef.current && !burstFiredRef.current) {
          burstFiredRef.current = true
          fireStageGrandFinaleRef.current(targetStage, resolveThemeForStage(targetStage))
        }
      }, minChargeMs)
      timersRef.current.push(tBurst)
    },
    [achievements, claim, clearTimers, isBatchClaim, reducedMotion, resolveThemeForStage]
  )

  const sessionKey = isOpen
    ? hasMission
      ? `mission:${claim?.id || claim?.title || 'single'}`
      : `ach:${achievements.map(a => a.id).join(',')}`
    : null

  // Open/close Top-Layer <dialog> and start initial choreography only on open or new sessionKey
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (isOpen && sessionKey) {
      if (!dialog.open) {
        try {
          dialog.showModal()
        } catch {}
      }
      if (prevSessionKeyRef.current !== sessionKey) {
        prevSessionKeyRef.current = sessionKey
        const initialStage: StageKind = hasMission ? 'mission' : 'achievement'
        runStageChoreography(initialStage, true)
        const focusTimer = setTimeout(() => {
          primaryBtnRef.current?.focus({ preventScroll: true })
        }, 120)
        timersRef.current.push(focusTimer)
      }
    } else {
      prevSessionKeyRef.current = null
      chargeReadyRef.current = false
      burstFiredRef.current = false
      clearTimers()
      setAct(reducedMotion ? 'showcase' : 'charge')
      if (dialog.open) {
        dialog.close()
      }
    }
  }, [isOpen, sessionKey, hasMission, clearTimers, reducedMotion, runStageChoreography])

  // Clear timers on unmount
  useEffect(() => clearTimers, [clearTimers])

  // When an optimistic pending claim resolves from the server, release the burst immediately if charge min time elapsed
  useEffect(() => {
    if (!isOpen || isPending || burstFiredRef.current) return
    if (reducedMotion) {
      burstFiredRef.current = true
      setAct('showcase')
      if (stage === 'mission') {
        playSfx.rewardBurst({
          isEpic: claim?.type === 'epic' || isBatchClaim,
          hasCoins: (claim?.rewardCoins ?? 0) > 0,
          hasXp: (claim?.rewardXp ?? 0) > 0,
        })
      } else {
        playSfx.achievementFanfare(achievements.length)
      }
      return
    }
    if (chargeReadyRef.current) {
      burstFiredRef.current = true
      fireStageGrandFinaleRef.current(stage, resolveThemeForStage(stage))
    }
  }, [isOpen, isPending, reducedMotion, stage, claim, isBatchClaim, achievements, resolveThemeForStage])

  const dismissAll = useCallback(() => {
    clearTimers()
    playSfx.click()
    onDismiss()
  }, [clearTimers, onDismiss])

  const handleAdvanceOrClose = useCallback(() => {
    if (act === 'charge') {
      // Allow impatient click to jump straight into the explosion!
      runStageChoreography(stage, false)
      return
    }
    if (stage === 'mission' && hasAchievements) {
      runStageChoreography('achievement', false)
      return
    }
    dismissAll()
  }, [act, dismissAll, hasAchievements, runStageChoreography, stage])

  const handleReplay = () => {
    if (reducedMotion) return
    playSfx.click()
    runStageChoreography(stage, true)
  }

  const spawnInteractiveBurst = (
    clientX: number,
    clientY: number,
    kind: RewardBurstKind = 'radial',
    includeCoins = false
  ) => {
    if (reducedMotion) return
    const xRatio = Math.min(0.95, Math.max(0.05, clientX / Math.max(1, window.innerWidth)))
    const yRatio = Math.min(0.95, Math.max(0.05, clientY / Math.max(1, window.innerHeight)))
    setTapCombo(c => {
      const next = c + 1
      playSfx.celebrationPop(next)
      return next
    })
    pushBurst({
      kind,
      xRatio,
      yRatio,
      count: kind === 'coins' ? 22 : 34,
      power: 0.78,
      colors: theme.particleColors,
      includeCoins: includeCoins || tapCombo % 2 === 0,
      includeXpOrbs: tapCombo % 2 === 1,
    })
  }

  const handleBackdropTap = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isOpen || reducedMotion) return
    if ((e.target as HTMLElement).closest('button, a, [data-no-backdrop-tap="true"]')) return
    if (act === 'charge') {
      runStageChoreography(stage, false)
      return
    }
    spawnInteractiveBurst(e.clientX, e.clientY, 'radial', true)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion) return
    const w = Math.max(1, window.innerWidth)
    const h = Math.max(1, window.innerHeight)
    mouseX.set(e.clientX / w - 0.5)
    mouseY.set(e.clientY / h - 0.5)
  }

  const totalAchXp = useMemo(
    () => achievements.reduce((acc, a) => acc + Number(a.reward_xp || 0), 0),
    [achievements]
  )
  const totalAchCoins = useMemo(
    () => achievements.reduce((acc, a) => acc + Number(a.reward_coins || 0), 0),
    [achievements]
  )

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="reward-cinematic-title"
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = ''
        if (isOpen) dismissAll()
      }}
      className="play-reward-dialog"
    >
      {isOpen && (
        <div
          key={`${stage}-${shakeTick}`}
          onPointerDown={handleBackdropTap}
          onPointerMove={handlePointerMove}
          className={cn(
            'relative w-full h-full flex items-center justify-center p-3.5 sm:p-6 overflow-hidden select-none',
            !reducedMotion && act !== 'charge' && 'play-reward-impact-shake'
          )}
          style={{ background: theme.backdropRadial }}
        >
          {/* 60fps Canvas 2D Physics Layer (Fireworks, Coins, XP Orbs, Confetti & Ripples) */}
          <CinematicRewardCanvas
            active={!reducedMotion && act !== 'charge'}
            bursts={bursts}
            ambientColors={theme.particleColors}
            enableAmbient={act === 'showcase'}
          />

          {/* Cinema Letterbox Top/Bottom Vignette Framing */}
          {!reducedMotion && (
            <>
              <motion.div
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.34, ease: 'easeOut' }}
                className="fixed top-0 inset-x-0 h-6 sm:h-9 bg-slate-950/90 origin-top border-b border-white/10 pointer-events-none z-10 flex items-center justify-between px-4 sm:px-6 text-[10px] font-black uppercase tracking-[0.22em] text-slate-400"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles size={11} style={{ color: theme.accentHex }} aria-hidden="true" />
                  Impacto Play • Celebração Oficial
                </span>
                <span className="hidden sm:inline text-slate-500">
                  {stage === 'mission' ? theme.kicker : `${achievements.length} Conquista${achievements.length > 1 ? 's' : ''}`}
                </span>
              </motion.div>
              <motion.div
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.34, ease: 'easeOut' }}
                className="fixed bottom-0 inset-x-0 h-6 sm:h-9 bg-slate-950/90 origin-bottom border-t border-white/10 pointer-events-none z-10 flex items-center justify-center px-4 text-[10px] font-bold tracking-wide text-slate-400"
              >
                {tapCombo >= 1 ? (
                  <span className="inline-flex items-center gap-1.5 text-amber-300 font-black uppercase tracking-[0.18em]">
                    <Flame size={11} aria-hidden="true" />
                    Combo Festa x{tapCombo}!
                  </span>
                ) : (
                  <span>Toque em qualquer lugar da tela para soltar fogos & moedas</span>
                )}
              </motion.div>
            </>
          )}

          {/* Volumetric Rotating Fullscreen God-Rays */}
          {!reducedMotion && act !== 'charge' && (
            <motion.div
              key={`rays-${stage}-${shakeTick}`}
              initial={{ opacity: 0, scale: 0.52, rotate: 0 }}
              animate={{ opacity: [0, 0.78, 0.42], scale: 1.5, rotate: 58 }}
              transition={{ duration: 3.6, ease: 'easeOut' }}
              className="absolute w-[155vmax] h-[155vmax] pointer-events-none"
              style={{
                background: `repeating-conic-gradient(from 0deg, ${theme.accentHex}30 0deg 6deg, transparent 6deg 20deg)`,
                maskImage: 'radial-gradient(circle, black 8%, transparent 66%)',
                WebkitMaskImage: 'radial-gradient(circle, black 8%, transparent 66%)',
              }}
            />
          )}

          {/* Radial Center Impact Flash */}
          {!reducedMotion && act === 'burst' && (
            <motion.div
              key={`flash-${stage}-${shakeTick}`}
              initial={{ opacity: 0.65, scale: 0.4 }}
              animate={{ opacity: 0, scale: 2.4 }}
              transition={{ duration: 0.58, ease: 'easeOut' }}
              className="fixed inset-0 pointer-events-none z-10"
              style={{
                background: `radial-gradient(circle, rgba(255,255,255,0.45) 0%, ${theme.accentHex}44 30%, transparent 65%)`,
              }}
            />
          )}

          {/* Concentric Expanding Shockwave Rings */}
          {!reducedMotion &&
            act !== 'charge' &&
            [0, 0.14, 0.28].map((delay, idx) => (
              <motion.div
                key={`shock-${stage}-${shakeTick}-${idx}`}
                initial={{ scale: 0.18, opacity: 0.9 }}
                animate={{ scale: 4.4, opacity: 0 }}
                transition={{ duration: 1.45, delay, ease: 'easeOut' }}
                className="absolute w-64 h-64 rounded-full border-2 pointer-events-none"
                style={{
                  borderColor:
                    idx === 0
                      ? theme.accentHex
                      : idx === 1
                        ? theme.secondaryHex
                        : theme.tertiaryHex,
                  boxShadow: `0 0 55px 8px ${theme.glowRgba}`,
                }}
              />
            ))}

          {/* Supersonic Twin Light Streaks */}
          {!reducedMotion &&
            act !== 'charge' &&
            [20, 80].map((topPct, idx) => (
              <motion.div
                key={`beam-${stage}-${shakeTick}-${idx}`}
                initial={{ x: idx === 0 ? '-65vw' : '115vw', opacity: 0 }}
                animate={{ x: idx === 0 ? '115vw' : '-65vw', opacity: [0, 0.85, 0] }}
                transition={{ duration: 1.05, delay: 0.05 * idx, ease: 'easeOut' }}
                className="absolute h-0.5 w-80 pointer-events-none rounded-full"
                style={{
                  top: `${topPct}vh`,
                  background: `linear-gradient(90deg, transparent, ${theme.accentHex}, #ffffff, ${theme.secondaryHex}, transparent)`,
                  boxShadow: `0 0 22px ${theme.glowRgba}`,
                }}
              />
            ))}

          {/* ACT 1: ANTICIPATION / VAULT UNLOCK OVERDRIVE */}
          <AnimatePresence mode="wait">
            {act === 'charge' ? (
              <motion.div
                key={`act-charge-${stage}`}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.24 }}
                transition={{ duration: 0.22 }}
                className="relative z-30 w-full max-w-md rounded-3xl bg-slate-950/92 border border-white/20 p-6 sm:p-8 text-center space-y-5 backdrop-blur-2xl shadow-[0_0_90px_rgba(251,191,36,0.28)]"
              >
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/8 border border-white/15 text-[11px] font-black uppercase tracking-[0.22em] text-amber-200">
                  <Sparkles size={13} className="text-amber-300" aria-hidden="true" />
                  {theme.kicker}
                </div>

                <div className="relative mx-auto w-24 h-24 rounded-3xl bg-slate-900 border-2 border-amber-300/60 flex items-center justify-center shadow-2xl">
                  <span
                    aria-hidden="true"
                    className="play-spin-slow absolute -inset-3 rounded-full border-2 border-dashed border-amber-300/45"
                  />
                  {stage === 'mission' ? (
                    <Gift size={42} className="text-amber-300 drop-shadow-[0_0_18px_rgba(251,191,36,0.85)]" />
                  ) : (
                    <Trophy size={42} className="text-amber-300 drop-shadow-[0_0_18px_rgba(251,191,36,0.85)]" />
                  )}
                </div>

                <div className="space-y-2.5">
                  <h1
                    id="reward-cinematic-title"
                    className="text-xl sm:text-2xl font-black text-white play-display tracking-tight"
                  >
                    {theme.chargeLabel}
                  </h1>
                  <div className="relative h-3.5 w-full rounded-full bg-slate-900 border border-white/15 overflow-hidden p-0.5">
                    <motion.div
                      initial={{ scaleX: 0.42 }}
                      animate={{ scaleX: isPending ? 0.88 : 1 }}
                      transition={{ duration: 0.36, ease: [0.2, 0.88, 0.3, 1] }}
                      className="h-full w-full origin-left rounded-full relative overflow-hidden"
                      style={{
                        background: `linear-gradient(90deg, ${theme.accentHex}, ${theme.secondaryHex}, ${theme.tertiaryHex})`,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="play-xp-plasma absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/75 to-transparent"
                      />
                    </motion.div>
                  </div>
                </div>

                <button
                  ref={primaryBtnRef}
                  type="button"
                  onClick={handleAdvanceOrClose}
                  className="text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  {isPending ? 'Confirmando recompensa...' : 'Toque para acelerar →'}
                </button>
              </motion.div>
            ) : stage === 'mission' && claim ? (
              /* ACT 2 & 3 — MISSION CLAIM HERO VAULT SHOWCASE */
              <motion.div
                key={`mission-showcase-${shakeTick}`}
                initial={{ opacity: 0, scale: reducedMotion ? 0.98 : 0.72, y: reducedMotion ? 0 : 26 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={
                  reducedMotion
                    ? { duration: 0.16 }
                    : { type: 'spring', stiffness: 265, damping: 18 }
                }
                style={reducedMotion ? undefined : { rotateX, rotateY, transformPerspective: 1150 }}
                className={cn(
                  'play-power-sheen relative z-30 w-full max-w-2xl rounded-[2.2rem] sm:rounded-[2.6rem] border-2 bg-slate-950/90 p-5 sm:p-8 text-center space-y-5 backdrop-blur-2xl overflow-hidden',
                  theme.borderClass
                )}
              >
                {/* Luminous inner halo */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[2.2rem] sm:rounded-[2.6rem]"
                  style={{
                    boxShadow: `inset 0 0 48px ${theme.accentHex}26, 0 0 110px 14px ${theme.glowRgba}`,
                  }}
                />

                {/* Top Control Strip */}
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border text-[11px] font-black uppercase tracking-[0.2em]',
                        theme.badgeClass
                      )}
                    >
                      <CheckCircle2 size={13} aria-hidden="true" />
                      <span>{theme.kicker}</span>
                    </span>

                    {claim.leveledUp && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/60 text-[11px] font-black text-amber-100">
                        <Crown size={12} aria-hidden="true" />
                        Nív. {claim.oldLevel ?? '?'} → {claim.newLevel ?? '?'}!
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!reducedMotion && (
                      <button
                        type="button"
                        onClick={handleReplay}
                        aria-label="Rever animação de recompensa"
                        title="Rever animação"
                        className="p-2 rounded-xl bg-white/8 hover:bg-white/16 border border-white/12 text-slate-200 hover:text-white transition-colors cursor-pointer"
                      >
                        <RotateCcw size={15} aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={dismissAll}
                      aria-label="Fechar comemoração"
                      className="p-2 rounded-xl bg-white/8 hover:bg-white/16 border border-white/12 text-slate-200 hover:text-white transition-colors cursor-pointer"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Floating 3D Emblem Stage */}
                <div className="relative z-10 flex flex-col items-center pt-1">
                  <div className="relative flex items-center justify-center">
                    {!reducedMotion && (
                      <>
                        <div
                          className="play-spin-slow absolute w-40 h-40 sm:w-44 sm:h-44 rounded-full opacity-55"
                          style={{
                            background: `conic-gradient(from 0deg, transparent, ${theme.accentHex}, transparent, ${theme.secondaryHex}, transparent)`,
                          }}
                        />
                        <div
                          className="play-spin-reverse absolute w-32 h-32 sm:w-36 sm:h-36 rounded-full opacity-40"
                          style={{
                            background: `conic-gradient(from 90deg, transparent, #ffffff, transparent, ${theme.tertiaryHex}, transparent)`,
                          }}
                        />
                      </>
                    )}

                    <motion.div
                      initial={{ scale: reducedMotion ? 1 : 0.68, rotate: reducedMotion ? 0 : -12 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={
                        reducedMotion
                          ? { duration: 0.1 }
                          : { type: 'spring', stiffness: 360, damping: 14 }
                      }
                      className="relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-[1.8rem] border-2 bg-slate-950/95 flex items-center justify-center shadow-2xl"
                      style={{
                        borderColor: theme.accentHex,
                        boxShadow: `0 0 48px ${theme.glowRgba}, inset 0 1px 0 rgba(255,255,255,0.28)`,
                      }}
                    >
                      {isBatchClaim ? (
                        <Crown
                          size={48}
                          className="text-amber-300 drop-shadow-[0_6px_16px_rgba(251,191,36,0.75)]"
                          aria-hidden="true"
                        />
                      ) : claim.type === 'epic' ? (
                        <Flame
                          size={48}
                          className="text-fuchsia-300 drop-shadow-[0_6px_16px_rgba(232,121,249,0.75)]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Gift
                          size={46}
                          className="text-cyan-200 drop-shadow-[0_6px_16px_rgba(34,211,238,0.75)]"
                          aria-hidden="true"
                        />
                      )}
                    </motion.div>
                  </div>
                </div>

                {/* Headline & Mission Details */}
                <div className="relative z-10 space-y-2">
                  <h1
                    id="reward-cinematic-title"
                    className={cn(
                      'text-3xl sm:text-5xl font-black uppercase tracking-tight play-display bg-gradient-to-r bg-clip-text text-transparent',
                      theme.titleGradient
                    )}
                  >
                    Recompensa Resgatada!
                  </h1>
                  <p className="text-base sm:text-xl font-black text-white leading-snug">
                    {claim.title}
                  </p>
                  {claim.description && (
                    <p className="text-xs sm:text-sm font-medium text-slate-300 max-w-lg mx-auto">
                      {claim.description}
                    </p>
                  )}
                  <p className="text-[11px] sm:text-xs font-semibold text-amber-200/85 max-w-md mx-auto">
                    {getMissionFunFlavor(claim, isBatchClaim)}
                  </p>
                </div>

                {/* Interactive Animated Reward Loot Pods */}
                <div
                  className={cn(
                    'relative z-10 grid gap-3 sm:gap-4 max-w-lg mx-auto',
                    claim.rewardXp > 0 && claim.rewardCoins > 0 ? 'grid-cols-2' : 'grid-cols-1 max-w-xs'
                  )}
                >
                  {claim.rewardXp > 0 && (
                    <motion.button
                      type="button"
                      onClick={e => spawnInteractiveBurst(e.clientX, e.clientY, 'radial', false)}
                      whileHover={reducedMotion ? undefined : { scale: 1.03, y: -2 }}
                      whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                      className="group relative rounded-2xl border border-cyan-400/45 bg-gradient-to-br from-cyan-500/20 via-sky-500/12 to-slate-900/90 p-4 sm:p-5 text-left shadow-[0_0_32px_rgba(34,211,238,0.18)] cursor-pointer overflow-hidden"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-200">
                          Experiência
                        </span>
                        <Zap size={16} className="text-cyan-300 group-hover:scale-110 transition-transform" aria-hidden="true" />
                      </div>
                      <div className="text-2xl sm:text-4xl font-black text-white play-display leading-none">
                        +<AnimatedCounter to={claim.rewardXp} reducedMotion={reducedMotion} />
                        <span className="ml-1.5 text-sm sm:text-base font-extrabold text-cyan-300">XP</span>
                      </div>
                    </motion.button>
                  )}

                  {claim.rewardCoins > 0 && (
                    <motion.button
                      type="button"
                      onClick={e => spawnInteractiveBurst(e.clientX, e.clientY, 'coins', true)}
                      whileHover={reducedMotion ? undefined : { scale: 1.03, y: -2 }}
                      whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                      className="group relative rounded-2xl border border-amber-400/50 bg-gradient-to-br from-amber-500/22 via-orange-500/12 to-slate-900/90 p-4 sm:p-5 text-left shadow-[0_0_32px_rgba(251,191,36,0.2)] cursor-pointer overflow-hidden"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-200">
                          Moedas Impacto
                        </span>
                        <Coins size={16} className="text-amber-300 group-hover:scale-110 transition-transform" aria-hidden="true" />
                      </div>
                      <div className="text-2xl sm:text-4xl font-black text-amber-100 play-display leading-none">
                        +<AnimatedCounter to={claim.rewardCoins} reducedMotion={reducedMotion} />
                      </div>
                    </motion.button>
                  )}
                </div>

                {/* Footer CTA */}
                <div className="relative z-10 pt-1 flex flex-col items-center gap-2.5">
                  <button
                    ref={primaryBtnRef}
                    type="button"
                    autoFocus
                    onClick={handleAdvanceOrClose}
                    className="play-power-sheen w-full sm:w-auto min-w-[240px] px-8 py-3.5 rounded-2xl font-black text-sm sm:text-base text-slate-950 inline-flex items-center justify-center gap-2 shadow-2xl cursor-pointer transition-transform active:scale-95 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
                    style={{
                      background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
                    }}
                  >
                    {hasAchievements ? (
                      <>
                        <Trophy size={17} aria-hidden="true" />
                        <span>
                          Revelar {achievements.length}{' '}
                          {achievements.length === 1 ? 'Conquista!' : 'Conquistas!'}
                        </span>
                        <ArrowRight size={17} aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        <Sparkles size={17} aria-hidden="true" />
                        <span>Continuar Aventura</span>
                        <ArrowRight size={17} aria-hidden="true" />
                      </>
                    )}
                  </button>

                  {hasAchievements && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-200">
                      <Star size={12} className="text-amber-300" aria-hidden="true" />
                      +{achievements.length}{' '}
                      {achievements.length === 1
                        ? 'nova conquista aguardando para ser revelada!'
                        : 'novas conquistas aguardando na galeria!'}
                    </span>
                  )}
                </div>
              </motion.div>
            ) : (
              /* ACT 2 & 3 — ACHIEVEMENT UNLOCK SPOTLIGHT OR MULTI-TROPHY COLLECTION */
              <motion.div
                key={`ach-showcase-${shakeTick}-${achievements.length}`}
                initial={{ opacity: 0, scale: reducedMotion ? 0.98 : 0.74, y: reducedMotion ? 0 : 24 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={
                  reducedMotion
                    ? { duration: 0.16 }
                    : { type: 'spring', stiffness: 260, damping: 18 }
                }
                style={reducedMotion ? undefined : { rotateX, rotateY, transformPerspective: 1150 }}
                className={cn(
                  'play-power-sheen relative z-30 w-full rounded-[2.2rem] sm:rounded-[2.6rem] border-2 bg-slate-950/90 p-5 sm:p-8 text-center space-y-5 backdrop-blur-2xl overflow-hidden',
                  achievements.length > 1 ? 'max-w-4xl' : 'max-w-2xl',
                  theme.borderClass
                )}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[2.2rem] sm:rounded-[2.6rem]"
                  style={{
                    boxShadow: `inset 0 0 48px ${theme.accentHex}26, 0 0 110px 14px ${theme.glowRgba}`,
                  }}
                />

                {/* Top Control Strip */}
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border text-[11px] font-black uppercase tracking-[0.2em]',
                        theme.badgeClass
                      )}
                    >
                      <Trophy size={13} aria-hidden="true" />
                      <span>
                        {achievements.length === 1
                          ? CATEGORY_LABELS[achievements[0].category || ''] || theme.kicker
                          : `${achievements.length} Conquistas Épicas`}
                      </span>
                    </span>

                    {achievements.length === 1 && (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-3 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider',
                          getAchievementRarity(achievements[0]).pillClass
                        )}
                      >
                        <Star size={11} aria-hidden="true" />
                        {getAchievementRarity(achievements[0]).label}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!reducedMotion && (
                      <button
                        type="button"
                        onClick={handleReplay}
                        aria-label="Rever animação de conquista"
                        title="Rever animação"
                        className="p-2 rounded-xl bg-white/8 hover:bg-white/16 border border-white/12 text-slate-200 hover:text-white transition-colors cursor-pointer"
                      >
                        <RotateCcw size={15} aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={dismissAll}
                      aria-label="Fechar conquista"
                      className="p-2 rounded-xl bg-white/8 hover:bg-white/16 border border-white/12 text-slate-200 hover:text-white transition-colors cursor-pointer"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {achievements.length === 1 ? (
                  /* SINGLE TROPHY SPOTLIGHT */
                  <>
                    <div className="relative z-10 flex flex-col items-center pt-1">
                      <div className="relative flex items-center justify-center">
                        {!reducedMotion && (
                          <>
                            <div
                              className="play-spin-slow absolute w-44 h-44 sm:w-48 sm:h-48 rounded-full opacity-55"
                              style={{
                                background: `conic-gradient(from 0deg, transparent, ${theme.accentHex}, transparent, ${theme.secondaryHex}, transparent)`,
                              }}
                            />
                            <div
                              className="play-spin-reverse absolute w-36 h-36 sm:w-40 sm:h-40 rounded-full opacity-40"
                              style={{
                                background: `conic-gradient(from 120deg, transparent, #ffffff, transparent, ${theme.tertiaryHex}, transparent)`,
                              }}
                            />
                          </>
                        )}

                        <motion.button
                          type="button"
                          onClick={e => spawnInteractiveBurst(e.clientX, e.clientY, 'radial', true)}
                          initial={{ scale: reducedMotion ? 1 : 0.62, y: reducedMotion ? 0 : -14 }}
                          animate={{ scale: 1, y: 0 }}
                          whileHover={reducedMotion ? undefined : { scale: 1.07 }}
                          whileTap={reducedMotion ? undefined : { scale: 0.94 }}
                          transition={
                            reducedMotion
                              ? { duration: 0.1 }
                              : { type: 'spring', stiffness: 340, damping: 14 }
                          }
                          aria-label={`Troféu ${achievements[0].title}`}
                          className="relative z-10 w-28 h-28 sm:w-32 sm:h-32 rounded-[2rem] border-2 bg-slate-950/95 flex items-center justify-center shadow-2xl cursor-pointer"
                          style={{
                            borderColor: theme.accentHex,
                            boxShadow: `0 0 54px ${theme.glowRgba}, inset 0 1px 0 rgba(255,255,255,0.28)`,
                          }}
                        >
                          <span className="text-5xl sm:text-6xl leading-none drop-shadow-[0_10px_24px_rgba(251,191,36,0.55)]">
                            {achievements[0].icon || '🏆'}
                          </span>
                        </motion.button>
                      </div>
                    </div>

                    <div className="relative z-10 space-y-2">
                      <h1
                        id="reward-cinematic-title"
                        className={cn(
                          'text-3xl sm:text-5xl font-black uppercase tracking-tight play-display bg-gradient-to-r bg-clip-text text-transparent',
                          theme.titleGradient
                        )}
                      >
                        Conquista Desbloqueada!
                      </h1>
                      <p className="text-lg sm:text-2xl font-black text-white leading-tight">
                        {achievements[0].title}
                      </p>
                      {achievements[0].description && (
                        <p className="text-xs sm:text-sm font-medium text-slate-300 max-w-lg mx-auto leading-relaxed">
                          {achievements[0].description}
                        </p>
                      )}
                      <p className="text-[11px] font-semibold text-amber-200/80">
                        Eternizada para sempre no seu Mural de Conquistas!
                      </p>
                    </div>

                    {((achievements[0].reward_xp || 0) > 0 || (achievements[0].reward_coins || 0) > 0) && (
                      <div className="relative z-10 flex items-center justify-center gap-3 flex-wrap pt-1">
                        {(achievements[0].reward_xp || 0) > 0 && (
                          <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-cyan-500/18 border border-cyan-400/45 text-cyan-200 font-black text-sm shadow-[0_0_24px_rgba(34,211,238,0.18)]">
                            <Zap size={15} aria-hidden="true" />+
                            <AnimatedCounter to={achievements[0].reward_xp || 0} reducedMotion={reducedMotion} /> XP
                          </span>
                        )}
                        {(achievements[0].reward_coins || 0) > 0 && (
                          <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-amber-500/20 border border-amber-400/50 text-amber-200 font-black text-sm shadow-[0_0_24px_rgba(251,191,36,0.2)]">
                            <Coins size={15} aria-hidden="true" />+
                            <AnimatedCounter to={achievements[0].reward_coins || 0} reducedMotion={reducedMotion} />{' '}
                            Moedas
                          </span>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  /* MULTI-TROPHY WALL */
                  <>
                    <div className="relative z-10 space-y-2.5">
                      <div className="flex items-center justify-center gap-2">
                        <Award size={32} className="text-amber-300 drop-shadow-[0_0_16px_rgba(251,191,36,0.75)]" aria-hidden="true" />
                      </div>
                      <h1
                        id="reward-cinematic-title"
                        className={cn(
                          'text-3xl sm:text-5xl font-black uppercase tracking-tight play-display bg-gradient-to-r bg-clip-text text-transparent',
                          theme.titleGradient
                        )}
                      >
                        Nova Coleção de Troféus!
                      </h1>
                      <p className="text-xs sm:text-sm font-semibold text-slate-300">
                        Toque em qualquer troféu abaixo para estourar fogos extras na coleção!
                      </p>

                      {(totalAchXp > 0 || totalAchCoins > 0) && (
                        <div className="inline-flex flex-wrap items-center justify-center gap-2 pt-0.5">
                          {totalAchXp > 0 && (
                            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-cyan-500/18 border border-cyan-400/45 text-xs font-black text-cyan-200">
                              <Zap size={13} aria-hidden="true" />
                              Total +<AnimatedCounter to={totalAchXp} reducedMotion={reducedMotion} /> XP
                            </span>
                          )}
                          {totalAchCoins > 0 && (
                            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-xs font-black text-amber-200">
                              <Coins size={13} aria-hidden="true" />
                              Total +<AnimatedCounter to={totalAchCoins} reducedMotion={reducedMotion} /> Moedas
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div
                      className={cn(
                        'relative z-10 play-reward-scroll grid gap-3 text-left max-h-[44dvh] overflow-y-auto pr-1 py-1',
                        achievements.length === 2
                          ? 'grid-cols-1 sm:grid-cols-2 max-w-2xl mx-auto'
                          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                      )}
                    >
                      {achievements.map((ach, idx) => {
                        const rarity = getAchievementRarity(ach)
                        return (
                          <motion.button
                            key={ach.id}
                            type="button"
                            onClick={e => spawnInteractiveBurst(e.clientX, e.clientY, 'radial', true)}
                            initial={{ opacity: 0, y: reducedMotion ? 0 : 18, scale: reducedMotion ? 1 : 0.9 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            whileHover={reducedMotion ? undefined : { scale: 1.03, y: -2 }}
                            whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                            transition={{
                              delay: reducedMotion ? 0 : Math.min(0.45, idx * 0.07),
                              type: 'spring',
                              stiffness: 300,
                              damping: 20,
                            }}
                            className="group relative rounded-2xl border border-amber-400/40 bg-gradient-to-br from-slate-900/95 via-slate-900/90 to-amber-500/12 p-3.5 flex items-start gap-3 text-left shadow-lg hover:border-amber-300/80 transition-colors cursor-pointer"
                          >
                            <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-300/45 flex items-center justify-center text-2xl shrink-0 group-hover:scale-110 transition-transform shadow-inner">
                              {ach.icon || '🏆'}
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center justify-between gap-1.5">
                                <span
                                  className={cn(
                                    'px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider',
                                    rarity.pillClass
                                  )}
                                >
                                  {rarity.label}
                                </span>
                                {ach.category && (
                                  <span className="text-[10px] font-bold text-slate-400 truncate">
                                    {CATEGORY_LABELS[ach.category] || ach.category}
                                  </span>
                                )}
                              </div>
                              <p className="font-black text-white text-sm leading-tight truncate">
                                {ach.title}
                              </p>
                              {ach.description && (
                                <p className="text-[11px] text-slate-300 line-clamp-2 leading-snug">
                                  {ach.description}
                                </p>
                              )}
                              <div className="flex items-center gap-2.5 pt-0.5 text-[11px] font-extrabold">
                                {(ach.reward_xp || 0) > 0 && (
                                  <span className="text-cyan-300">+{ach.reward_xp} XP</span>
                                )}
                                {(ach.reward_coins || 0) > 0 && (
                                  <span className="text-amber-300">+{ach.reward_coins} 🪙</span>
                                )}
                              </div>
                            </div>
                          </motion.button>
                        )
                      })}
                    </div>
                  </>
                )}

                {/* Footer CTA */}
                <div className="relative z-10 pt-1 flex flex-col items-center gap-2">
                  <button
                    ref={primaryBtnRef}
                    type="button"
                    autoFocus
                    onClick={handleAdvanceOrClose}
                    className="play-power-sheen w-full sm:w-auto min-w-[230px] px-8 py-3.5 rounded-2xl font-black text-sm sm:text-base text-slate-950 inline-flex items-center justify-center gap-2 shadow-2xl cursor-pointer transition-transform active:scale-95 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
                    style={{
                      background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
                    }}
                  >
                    <Sparkles size={17} aria-hidden="true" />
                    <span>Continuar</span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </dialog>
  )
}

export default RewardAchievementCinematic
