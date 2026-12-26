'use client'

import React, { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Crown,
  Flame,
  Gift,
  Lock,
  Search,
  Sparkles,
  Target,
  Trophy,
  X,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { GUARDIAN_MODE_CHANGE_EVENT } from '@/lib/impacto-play/guardianModeClient'
import { FormattedCounter } from '@/components/impacto-play/ranking/FormattedCounter'
import {
  RewardAchievementCinematic,
  type CelebratedAchievement,
  type RewardCelebrationPayload,
} from '@/components/impacto-play/RewardAchievementCinematic'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

type MainTab = 'missoes' | 'conquistas'
type MissionFilter = 'all' | 'claimable' | 'daily' | 'weekly' | 'epic' | 'claimed'
type AchievementStatusFilter = 'all' | 'unlocked' | 'locked'

const CATEGORY_TABS = [
  { id: 'all', label: 'Todas', emoji: '✨' },
  { id: 'questoes', label: 'Questões', emoji: '🧠' },
  { id: 'materias', label: 'Matérias', emoji: '📚' },
  { id: 'duelos', label: 'Duelos', emoji: '⚔️' },
  { id: 'nivel_xp', label: 'Nível & XP', emoji: '⚡' },
  { id: 'streak', label: 'Sequência', emoji: '🔥' },
  { id: 'avatar', label: 'Avatar & Loja', emoji: '🎭' },
  { id: 'missoes', label: 'Missões', emoji: '🎯' },
  { id: 'moedas', label: 'Moedas', emoji: '🪙' },
  { id: 'ranking', label: 'Ranking', emoji: '👑' },
  { id: 'geral', label: 'Geral', emoji: '🚀' },
  { id: 'supremo', label: 'Supremo', emoji: '🏆' },
] as const

const CATEGORY_LABEL_MAP: Record<string, { label: string; badgeClass: string }> = {
  questoes: { label: 'Questões', badgeClass: 'text-cyan-300 bg-cyan-500/15 border-cyan-400/30' },
  materias: { label: 'Matérias', badgeClass: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30' },
  duelos: { label: 'Duelos', badgeClass: 'text-rose-300 bg-rose-500/15 border-rose-400/30' },
  nivel: { label: 'Nível', badgeClass: 'text-violet-300 bg-violet-500/15 border-violet-400/30' },
  xp: { label: 'XP', badgeClass: 'text-violet-300 bg-violet-500/15 border-violet-400/30' },
  streak: { label: 'Sequência', badgeClass: 'text-orange-300 bg-orange-500/15 border-orange-400/30' },
  avatar: { label: 'Avatar & Loja', badgeClass: 'text-pink-300 bg-pink-500/15 border-pink-400/30' },
  missoes: { label: 'Missões', badgeClass: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30' },
  moedas: { label: 'Moedas', badgeClass: 'text-amber-300 bg-amber-500/15 border-amber-400/30' },
  ranking: { label: 'Ranking', badgeClass: 'text-yellow-300 bg-yellow-500/15 border-yellow-400/30' },
  geral: { label: 'Geral', badgeClass: 'text-sky-300 bg-sky-500/15 border-sky-400/30' },
  supremo: { label: 'Supremo', badgeClass: 'text-amber-200 bg-amber-500/20 border-amber-400/45' },
}

const MISSION_TYPE_META: Record<
  string,
  { label: string; emoji: string; badgeClass: string; iconBgClass: string }
> = {
  daily: {
    label: 'Diária',
    emoji: '⚡',
    badgeClass: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200',
    iconBgClass: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300',
  },
  weekly: {
    label: 'Semanal',
    emoji: '🔥',
    badgeClass: 'bg-violet-500/20 border-violet-400/35 text-violet-200',
    iconBgClass: 'bg-violet-500/15 border-violet-400/35 text-violet-300',
  },
  epic: {
    label: 'Épica',
    emoji: '👑',
    badgeClass: 'bg-amber-500/20 border-amber-400/45 text-amber-200',
    iconBgClass: 'bg-amber-500/15 border-amber-400/40 text-amber-300',
  },
}

function MissoesSkeleton() {
  return (
    <div className="space-y-6 play-ranking-skeleton" aria-busy="true" aria-label="Carregando missões e conquistas">
      <div className="play-card rounded-3xl p-6 space-y-5 border border-white/10">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2.5 flex-1">
            <div className="h-7 w-60 rounded-xl play-skeleton-block" />
            <div className="h-4 w-80 max-w-full rounded-lg play-skeleton-block" />
          </div>
          <div className="grid grid-cols-3 gap-2.5 sm:flex sm:gap-3">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-16 sm:w-28 rounded-2xl play-skeleton-block" />
            ))}
          </div>
        </div>
        <div className="h-11 w-72 rounded-2xl play-skeleton-block" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3, 4, 5, 6].map(i => (
          <div key={i} className="h-44 rounded-3xl play-skeleton-block border border-white/8" />
        ))}
      </div>
    </div>
  )
}

function MissoesInner() {
  const searchParams = useSearchParams()
  const reducedMotion = useReducedMotion()
  const alunoId = searchParams?.get('alunoId') || ''
  const initialTabParam = searchParams?.get('tab') === 'conquistas' ? 'conquistas' : 'missoes'
  const searchInputId = useId()

  const [missions, setMissions] = useState<any[]>([])
  const [achievements, setAchievements] = useState<any[]>([])
  const [isReadOnly, setIsReadOnly] = useState(false)
  const [loading, setLoading] = useState(true)
  const [claimingId, setClaimingId] = useState<string | null>(null)

  const [activeTab, setActiveTab] = useState<MainTab>(initialTabParam)

  useEffect(() => {
    setActiveTab(searchParams?.get('tab') === 'conquistas' ? 'conquistas' : 'missoes')
  }, [searchParams])
  const [missionFilter, setMissionFilter] = useState<MissionFilter>('all')
  const [showClaimedSection, setShowClaimedSection] = useState(false)

  const [statusFilter, setStatusFilter] = useState<AchievementStatusFilter>('all')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')

  const [celebration, setCelebration] = useState<RewardCelebrationPayload | null>(null)
  const shownAchievementIdsRef = useRef<Set<string>>(new Set())
  const tabRefs = useRef<Record<MainTab, HTMLButtonElement | null>>({
    missoes: null,
    conquistas: null,
  })

  const load = useCallback(
    async (notifyNew = true, silent = false) => {
      if (!silent) setLoading(true)
      try {
        const url = alunoId
          ? `/api/impacto-play/me?alunoId=${encodeURIComponent(alunoId)}`
          : '/api/impacto-play/me'
        const res = await apiFetch(url, { cache: 'no-store' })
        if (res.ok) {
          const json = await res.json()
          const allAchievements = Array.isArray(json.achievements) ? json.achievements : []
          setMissions(json.missions || [])
          setAchievements(allAchievements)
          setIsReadOnly(Boolean(json.actor?.isGuardianReadOnly))
          const newlyIds: string[] = Array.isArray(json.newlyUnlockedAchievementIds)
            ? json.newlyUnlockedAchievementIds
            : []
          if (notifyNew && newlyIds.length > 0 && !json.actor?.isGuardianReadOnly) {
            const freshIds = newlyIds.filter(id => !shownAchievementIdsRef.current.has(id))
            if (freshIds.length > 0) {
              freshIds.forEach(id => shownAchievementIdsRef.current.add(id))
              const freshIdSet = new Set(freshIds)
              const unlockedDetails: CelebratedAchievement[] = allAchievements.filter((a: any) =>
                freshIdSet.has(a.id)
              )
              if (unlockedDetails.length > 0) {
                setCelebration({ achievements: unlockedDetails })
              }
            }
          }
        }
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [alunoId]
  )

  useEffect(() => {
    void load(true, false)
    if (typeof window === 'undefined') return
    const onGuardianModeChange = () => {
      void load(false, true)
    }
    window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, onGuardianModeChange)
    return () => window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, onGuardianModeChange)
  }, [load])

  const handleClaim = async (missionId: string) => {
    const missionSnapshot = missions.find(m => m.id === missionId)
    setClaimingId(missionId)
    try {
      const res = await apiFetch('/api/impacto-play/missions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ missionId }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao resgatar')

      const unlockedDetails: CelebratedAchievement[] = Array.isArray(json.newlyUnlockedAchievementDetails)
        ? json.newlyUnlockedAchievementDetails
        : []
      unlockedDetails.forEach(a => shownAchievementIdsRef.current.add(a.id))

      setCelebration({
        missionClaim: {
          id: missionId,
          type: json.mission?.type || missionSnapshot?.type,
          title: json.mission?.title || missionSnapshot?.title || 'Missão Concluída',
          description: json.mission?.description || missionSnapshot?.description,
          rewardXp: Number(json.rewardXp || 0),
          rewardCoins: Number(json.rewardCoins || 0),
          leveledUp: Boolean(json.leveledUp),
          oldLevel: json.oldLevel,
          newLevel: json.newLevel,
        },
        achievements: unlockedDetails,
      })

      await load(false, true)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao resgatar missão.')
    } finally {
      setClaimingId(null)
    }
  }

  // ── Mission Grouping & Sorting ──────────────────────────────────────────────
  const { claimableMissions, inProgressMissions, claimedMissions } = useMemo(() => {
    const claimable: any[] = []
    const inProgress: any[] = []
    const claimed: any[] = []

    for (const m of missions) {
      const target = Math.max(1, Number(m.target_count || 1))
      const cur = Number(m.current_count || 0)
      const isDone = Boolean(m.completed_at) || cur >= target

      if (m.claimed_at) {
        claimed.push(m)
      } else if (isDone) {
        claimable.push(m)
      } else {
        inProgress.push(m)
      }
    }

    inProgress.sort((a, b) => {
      const pctA = Math.min(1, Number(a.current_count || 0) / Math.max(1, Number(a.target_count || 1)))
      const pctB = Math.min(1, Number(b.current_count || 0) / Math.max(1, Number(b.target_count || 1)))
      return pctB - pctA
    })

    return {
      claimableMissions: claimable,
      inProgressMissions: inProgress,
      claimedMissions: claimed,
    }
  }, [missions])

  const filteredMissionsList = useMemo(() => {
    if (missionFilter === 'all') return missions
    if (missionFilter === 'claimable') return claimableMissions
    if (missionFilter === 'claimed') return claimedMissions
    return [...claimableMissions, ...inProgressMissions, ...claimedMissions].filter(
      m => m.type === missionFilter
    )
  }, [claimableMissions, claimedMissions, inProgressMissions, missionFilter, missions])

  // ── Achievements Stats & Filtering ──────────────────────────────────────────
  const unlockedList = useMemo(() => achievements.filter(a => a.unlocked), [achievements])
  const lockedList = useMemo(() => achievements.filter(a => !a.unlocked), [achievements])
  const almostThereList = useMemo(
    () =>
      [...lockedList]
        .filter(a => Number(a.progress_pct || 0) > 0)
        .sort((a, b) => Number(b.progress_pct || 0) - Number(a.progress_pct || 0))
        .slice(0, 3),
    [lockedList]
  )
  const unlockedXpSum = useMemo(
    () => unlockedList.reduce((acc, a) => acc + Number(a.reward_xp || 0), 0),
    [unlockedList]
  )
  const overallPct =
    achievements.length > 0 ? Math.round((unlockedList.length / achievements.length) * 100) : 0

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { all: achievements.length }
    for (const a of achievements) {
      const key = a.category === 'nivel' || a.category === 'xp' ? 'nivel_xp' : a.category
      map[key] = (map[key] || 0) + 1
    }
    return map
  }, [achievements])

  const filteredAchievements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const base = achievements.filter(a => {
      if (statusFilter === 'unlocked' && !a.unlocked) return false
      if (statusFilter === 'locked' && a.unlocked) return false
      if (categoryFilter !== 'all') {
        if (categoryFilter === 'nivel_xp') {
          if (a.category !== 'nivel' && a.category !== 'xp') return false
        } else if (a.category !== categoryFilter) {
          return false
        }
      }
      if (q) {
        const hay = `${a.title || ''} ${a.description || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    return [...base].sort((a, b) => {
      if (statusFilter === 'all') {
        if (Boolean(a.unlocked) !== Boolean(b.unlocked)) return a.unlocked ? -1 : 1
        if (!a.unlocked && !b.unlocked && (b.progress_pct || 0) !== (a.progress_pct || 0)) {
          return (b.progress_pct || 0) - (a.progress_pct || 0)
        }
      } else if (statusFilter === 'locked') {
        if ((b.progress_pct || 0) !== (a.progress_pct || 0)) {
          return (b.progress_pct || 0) - (a.progress_pct || 0)
        }
      }
      return 0
    })
  }, [achievements, categoryFilter, searchQuery, statusFilter])

  const handleMainTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const next: MainTab = activeTab === 'missoes' ? 'conquistas' : 'missoes'
    playSfx.click()
    setActiveTab(next)
    tabRefs.current[next]?.focus()
  }

  const switchToConquistas = () => {
    playSfx.click()
    setActiveTab('conquistas')
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })
    }
  }

  const replayAchievement = (a: any) => {
    setCelebration({
      achievements: [
        {
          id: a.id,
          title: a.title,
          description: a.description,
          icon: a.icon,
          category: a.category,
          reward_xp: a.reward_xp,
          reward_coins: a.reward_coins,
        },
      ],
    })
  }

  const renderMissionCard = (m: any, variant: 'claimable' | 'active' | 'claimed') => {
    const target = Math.max(1, Number(m.target_count || 1))
    const current = Math.min(Number(m.current_count || 0), target)
    const pct = Math.min(100, Math.round((current / target) * 100))
    const typeMeta = MISSION_TYPE_META[m.type] || MISSION_TYPE_META.daily
    const canClaim = variant === 'claimable' && !isReadOnly

    return (
      <motion.article
        key={m.id}
        layout={!reducedMotion}
        initial={reducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className={cn(
          'rounded-2xl sm:rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-3.5 border transition-all relative overflow-hidden',
          variant === 'claimable'
            ? 'bg-gradient-to-br from-emerald-500/20 via-cyan-500/12 to-slate-950/92 border-emerald-400/60 shadow-[0_14px_38px_-14px_rgba(16,185,129,0.55)]'
            : variant === 'claimed'
              ? 'play-subcard border-emerald-400/18 opacity-80'
              : 'play-card play-card-hover border-white/12'
        )}
      >
        <div className="space-y-2.5">
          {/* Header: Type chip + Rewards */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span
              className={cn(
                'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider',
                typeMeta.badgeClass
              )}
            >
              <span aria-hidden="true">{typeMeta.emoji}</span>
              <span>{typeMeta.label}</span>
            </span>

            <div className="flex items-center gap-1.5 text-[11px] font-black tabular-nums">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-cyan-200">
                <Zap size={11} aria-hidden="true" /> +{m.reward_xp} XP
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-200">
                <Coins size={11} aria-hidden="true" /> +{m.reward_coins}
              </span>
            </div>
          </div>

          {/* Title & Description */}
          <div className="space-y-1">
            <h3 className="text-[15px] sm:text-base font-black text-white play-card-title leading-snug">
              {m.title}
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed play-card-desc">{m.description}</p>
          </div>
        </div>

        {/* Progress + Action */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center gap-3">
            <div className="flex-1 h-2.5 bg-slate-950/85 border border-white/10 rounded-full overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-500',
                  variant === 'claimable'
                    ? 'bg-gradient-to-r from-emerald-400 via-cyan-300 to-teal-400'
                    : variant === 'claimed'
                      ? 'bg-emerald-500/70'
                      : pct >= 50
                        ? 'bg-gradient-to-r from-cyan-400 to-violet-400'
                        : 'bg-gradient-to-r from-violet-500 to-fuchsia-400'
                )}
                style={{ width: `${Math.max(pct > 0 ? 5 : 0, pct)}%` }}
              />
            </div>
            <span
              className={cn(
                'text-xs font-black tabular-nums shrink-0',
                variant === 'claimable'
                  ? 'text-emerald-300'
                  : variant === 'claimed'
                    ? 'text-emerald-300/80'
                    : 'text-slate-100'
              )}
            >
              {current}/{target}
            </span>
          </div>

          {variant === 'claimed' ? (
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-300/90">
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>Recompensa Resgatada</span>
            </div>
          ) : canClaim ? (
            <button
              type="button"
              disabled={claimingId === m.id}
              onClick={() => handleClaim(m.id)}
              className="play-power-sheen w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-teal-300 hover:brightness-110 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 cursor-pointer disabled:opacity-60 transition-all"
            >
              <Gift size={15} aria-hidden="true" />
              <span>{claimingId === m.id ? 'Resgatando...' : 'RESGATAR RECOMPENSA'}</span>
            </button>
          ) : variant === 'claimable' && isReadOnly ? (
            <div className="text-[11px] font-bold text-emerald-200/80">
              Pronta para o aluno resgatar
            </div>
          ) : null}
        </div>
      </motion.article>
    )
  }

  if (loading) {
    return <MissoesSkeleton />
  }

  const missionCompletedTotal = claimableMissions.length + claimedMissions.length

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* ── COSMIC HERO HEADER + MAIN TABS ── */}
      <header className="play-card rounded-2xl sm:rounded-[2rem] p-4 sm:p-6 relative overflow-hidden border border-white/15 space-y-5">
        <div aria-hidden="true" className="play-arena-grid-bg pointer-events-none absolute inset-0 opacity-30" />
        <div
          aria-hidden="true"
          className="play-aurora-orb pointer-events-none absolute -top-24 -left-16 w-64 h-64 rounded-full bg-emerald-500/18 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="play-aurora-orb-delayed pointer-events-none absolute -bottom-24 right-10 w-64 h-64 rounded-full bg-amber-500/14 blur-3xl"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-black uppercase tracking-wider text-emerald-200">
                <Target size={12} aria-hidden="true" /> Central de Progresso
              </span>
              {claimableMissions.length > 0 && !isReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    setActiveTab('missoes')
                    setMissionFilter('claimable')
                  }}
                  className="play-power-sheen inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 text-[11px] font-black cursor-pointer shadow-lg hover:brightness-110 transition-all"
                >
                  <Gift size={12} aria-hidden="true" />
                  <span>
                    {claimableMissions.length}{' '}
                    {claimableMissions.length === 1 ? 'recompensa pronta!' : 'recompensas prontas!'}
                  </span>
                </button>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-white play-display play-text-gradient-animated">
              Missões & Conquistas
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Resgate recompensas diárias, semanais e desbloqueie troféus para acelerar seu XP e moedas.
            </p>
          </div>

          {/* 3 Clean KPI Stat Pills */}
          <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-3 shrink-0">
            <div className="play-subcard rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 text-center sm:min-w-[108px] border border-emerald-400/25">
              <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-slate-300 block">
                Missões
              </span>
              <span className="text-base sm:text-xl font-black text-emerald-300 tabular-nums play-display">
                {missionCompletedTotal}/{missions.length}
              </span>
            </div>

            <div className="play-subcard rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 text-center sm:min-w-[108px] border border-amber-400/25">
              <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-slate-300 block">
                Troféus
              </span>
              <span className="text-base sm:text-xl font-black text-amber-300 tabular-nums play-display">
                {unlockedList.length}/{achievements.length}
              </span>
            </div>

            <div className="play-subcard rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 text-center sm:min-w-[120px] border border-cyan-400/25">
              <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-slate-300 block">
                XP Troféus
              </span>
              <span className="text-base sm:text-xl font-black text-cyan-300 tabular-nums play-display">
                +<FormattedCounter value={unlockedXpSum} />
              </span>
            </div>
          </div>
        </div>

        {/* Accessible Primary Tablist */}
        <div
          role="tablist"
          aria-label="Seções de Missões e Conquistas"
          className="relative z-10 inline-flex w-full sm:w-auto p-1 rounded-2xl bg-slate-950/80 border border-white/12 gap-1"
        >
          {[
            {
              id: 'missoes' as MainTab,
              label: 'Missões',
              icon: Target,
              badge:
                claimableMissions.length > 0
                  ? `${claimableMissions.length} pronta${claimableMissions.length === 1 ? '' : 's'}`
                  : `${missions.length}`,
              badgeHighlight: claimableMissions.length > 0,
            },
            {
              id: 'conquistas' as MainTab,
              label: 'Mural de Conquistas',
              icon: Trophy,
              badge: `${unlockedList.length}/${achievements.length}`,
              badgeHighlight: false,
            },
          ].map(tab => {
            const selected = activeTab === tab.id
            const Icon = tab.icon
            return (
              <button
                key={tab.id}
                ref={el => {
                  tabRefs.current[tab.id] = el
                }}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onKeyDown={handleMainTabKeyDown}
                onClick={() => {
                  playSfx.click()
                  setActiveTab(tab.id)
                }}
                className={cn(
                  'play-arena-tab relative flex-1 sm:flex-initial px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 transition-colors cursor-pointer',
                  selected ? 'text-white' : 'text-slate-300 hover:text-white'
                )}
              >
                {selected && !reducedMotion && (
                  <motion.span
                    layoutId="missoes-main-tab-pill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-violet-600/80 via-indigo-600/80 to-cyan-600/70 border border-white/20 shadow-lg -z-0"
                  />
                )}
                {selected && reducedMotion && (
                  <span className="absolute inset-0 rounded-xl bg-gradient-to-r from-violet-600/80 to-cyan-600/70 border border-white/20 -z-0" />
                )}
                <Icon size={16} className="relative z-10 shrink-0" aria-hidden="true" />
                <span className="relative z-10 whitespace-nowrap">{tab.label}</span>
                <span
                  className={cn(
                    'relative z-10 px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums whitespace-nowrap',
                    tab.badgeHighlight
                      ? 'bg-emerald-400 text-slate-950'
                      : selected
                        ? 'bg-white/20 text-white'
                        : 'bg-white/10 text-slate-300'
                  )}
                >
                  {tab.badge}
                </span>
              </button>
            )
          })}
        </div>
      </header>

      {/* ══════════════════════════════════════════════════════════════════════════
          TAB 1: MISSÕES (ACTION-FIRST, CLEANLY GROUPED)
         ══════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'missoes' ? (
        <div role="tabpanel" aria-labelledby="tab-missoes" className="space-y-6">
          {/* Mission Filter Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'all' as MissionFilter, label: `Todas (${missions.length})` },
              ...(claimableMissions.length > 0
                ? [{ id: 'claimable' as MissionFilter, label: `🎁 Prontas (${claimableMissions.length})` }]
                : []),
              { id: 'daily' as MissionFilter, label: '⚡ Diárias' },
              { id: 'weekly' as MissionFilter, label: '🔥 Semanais' },
              { id: 'epic' as MissionFilter, label: '👑 Épicas' },
              { id: 'claimed' as MissionFilter, label: `✅ Resgatadas (${claimedMissions.length})` },
            ].map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  playSfx.click()
                  setMissionFilter(f.id)
                }}
                className={cn(
                  'px-3.5 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer',
                  missionFilter === f.id
                    ? f.id === 'claimable'
                      ? 'bg-emerald-400 border-emerald-300 text-slate-950 shadow-lg'
                      : 'bg-violet-600 border-violet-400/60 text-white shadow-md'
                    : 'bg-slate-900/80 border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          {missionFilter === 'all' ? (
            <div className="space-y-6">
              {/* 1. Prontas para Resgatar — Sempre no topo! */}
              <AnimatePresence>
                {claimableMissions.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm sm:text-base font-black text-emerald-300 flex items-center gap-2">
                        <Gift size={18} aria-hidden="true" />
                        <span>Prontas para Resgatar ({claimableMissions.length})</span>
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                      {claimableMissions.map(m => renderMissionCard(m, 'claimable'))}
                    </div>
                  </section>
                )}
              </AnimatePresence>

              {/* 2. Em Andamento — Ordenadas pelas mais próximas de concluir */}
              {inProgressMissions.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                      <Flame size={17} className="text-cyan-300" aria-hidden="true" />
                      <span>Em Andamento ({inProgressMissions.length})</span>
                    </h2>
                    <span className="text-[11px] font-semibold text-slate-400">
                      Ordenadas por progresso
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                    {inProgressMissions.map(m => renderMissionCard(m, 'active'))}
                  </div>
                </section>
              )}

              {/* 3. Já Resgatadas — Recolhida por padrão quando há missões ativas para evitar poluição visual */}
              {claimedMissions.length > 0 && (
                <section className="space-y-3 pt-1">
                  <button
                    type="button"
                    aria-expanded={showClaimedSection || inProgressMissions.length + claimableMissions.length === 0}
                    onClick={() => {
                      playSfx.click()
                      setShowClaimedSection(prev => !prev)
                    }}
                    className="w-full play-subcard hover:border-emerald-400/35 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 transition-all cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-black text-emerald-300">
                      <CheckCircle2 size={16} aria-hidden="true" />
                      <span>Missões já resgatadas neste período ({claimedMissions.length})</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-300">
                      <span>
                        {showClaimedSection || inProgressMissions.length + claimableMissions.length === 0
                          ? 'Ocultar'
                          : 'Mostrar'}
                      </span>
                      {showClaimedSection || inProgressMissions.length + claimableMissions.length === 0 ? (
                        <ChevronUp size={15} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={15} aria-hidden="true" />
                      )}
                    </span>
                  </button>

                  {(showClaimedSection || inProgressMissions.length + claimableMissions.length === 0) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                      {claimedMissions.map(m => renderMissionCard(m, 'claimed'))}
                    </div>
                  )}
                </section>
              )}
            </div>
          ) : filteredMissionsList.length === 0 ? (
            <div className="play-card rounded-3xl p-10 text-center space-y-2 border border-white/10">
              <p className="text-sm font-bold text-slate-200">Nenhuma missão encontrada neste filtro.</p>
              <button
                type="button"
                onClick={() => setMissionFilter('all')}
                className="text-xs font-black text-cyan-300 hover:underline cursor-pointer"
              >
                Ver todas as missões
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {filteredMissionsList.map(m => {
                const target = Math.max(1, Number(m.target_count || 1))
                const isDone = Boolean(m.completed_at) || Number(m.current_count || 0) >= target
                const variant = m.claimed_at ? 'claimed' : isDone ? 'claimable' : 'active'
                return renderMissionCard(m, variant)
              })}
            </div>
          )}

          {/* Compact Teaser: Próximas Conquistas (Quase lá!) */}
          {almostThereList.length > 0 && (
            <section className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-amber-400/25 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
                    <Trophy size={18} aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-black text-white play-display">
                      Conquistas Quase Lá!
                    </h2>
                    <p className="text-[11px] text-slate-300">
                      Falta pouco para desbloquear estes troféus bônus.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={switchToConquistas}
                  className="px-3.5 py-2 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/40 text-amber-200 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span>Explorar Mural ({unlockedList.length}/{achievements.length})</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-3">
                {almostThereList.map(a => {
                  const pct = Number(a.progress_pct ?? 0)
                  return (
                    <div
                      key={a.id}
                      className="play-subcard rounded-2xl p-3.5 border border-white/10 flex items-center gap-3"
                    >
                      <div className="w-11 h-11 rounded-xl bg-slate-950/85 border border-white/12 flex items-center justify-center text-2xl shrink-0">
                        {a.icon}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-white truncate">{a.title}</span>
                          <span className="text-[11px] font-black text-cyan-300 tabular-nums shrink-0">
                            {pct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-950/90 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-amber-400"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}
        </div>
      ) : (
        /* ══════════════════════════════════════════════════════════════════════════
           TAB 2: MURAL DE CONQUISTAS (ORGANIZADO, BUSCÁVEL E SEM TEXTOS CORTADOS)
           ══════════════════════════════════════════════════════════════════════════ */
        <div role="tabpanel" aria-labelledby="tab-conquistas" className="space-y-4 sm:space-y-5">
          <div className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-5 space-y-4 border border-white/14">
            {/* Top Summary + Search + Status */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <Trophy className="text-amber-400 shrink-0" size={20} aria-hidden="true" />
                  <h2 className="text-base sm:text-lg font-black text-white play-display">
                    Mural de Conquistas
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-xs font-black text-amber-200 tabular-nums">
                    {unlockedList.length}/{achievements.length} ({overallPct}%)
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  Clique no brilho ✨ de qualquer troféu desbloqueado para rever sua animação em tela cheia.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                {/* Search Box */}
                <div className="relative flex-1 sm:w-56">
                  <label htmlFor={searchInputId} className="sr-only">
                    Buscar conquistas
                  </label>
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id={searchInputId}
                    type="search"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Buscar troféu..."
                    className="w-full pl-8 pr-8 py-2 rounded-xl text-xs font-semibold focus:outline-none focus:border-amber-400/60"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Limpar busca"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  )}
                </div>

                {/* Status Filter Segmented Pills */}
                <div className="flex gap-1 bg-slate-950/85 p-1 rounded-xl border border-white/12 self-start sm:self-auto">
                  {[
                    { id: 'all' as AchievementStatusFilter, label: `Todas (${achievements.length})` },
                    { id: 'unlocked' as AchievementStatusFilter, label: `Conquistadas (${unlockedList.length})` },
                    { id: 'locked' as AchievementStatusFilter, label: `Faltam (${lockedList.length})` },
                  ].map(s => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        playSfx.click()
                        setStatusFilter(s.id)
                      }}
                      className={cn(
                        'px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-black transition-all cursor-pointer whitespace-nowrap',
                        statusFilter === s.id
                          ? 'bg-amber-400 text-slate-950 shadow'
                          : 'text-slate-300 hover:text-white'
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Overall Progress Bar */}
            <div className="h-2.5 w-full rounded-full bg-slate-950/90 border border-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-orange-400 to-emerald-400 transition-all duration-700"
                style={{ width: `${overallPct}%` }}
              />
            </div>

            {/* Category Filters — Responsive Wrap on Desktop so NO tab gets cut off */}
            <div className="flex gap-1.5 overflow-x-auto sm:overflow-visible sm:flex-wrap no-scrollbar pb-0.5">
              {CATEGORY_TABS.map(cat => {
                const count = categoryCounts[cat.id] ?? 0
                const selected = categoryFilter === cat.id
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      playSfx.click()
                      setCategoryFilter(cat.id)
                    }}
                    className={cn(
                      'px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border inline-flex items-center gap-1.5 transition-all cursor-pointer shrink-0',
                      selected
                        ? 'bg-violet-600 border-violet-400/60 text-white shadow-md'
                        : 'bg-slate-900/80 border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                    )}
                  >
                    <span aria-hidden="true">{cat.emoji}</span>
                    <span>{cat.label}</span>
                    <span
                      className={cn(
                        'text-[10px] font-black tabular-nums px-1.5 py-0.5 rounded-md',
                        selected ? 'bg-white/20 text-white' : 'bg-white/8 text-slate-400'
                      )}
                    >
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {filteredAchievements.length === 0 ? (
            <div className="play-card rounded-3xl p-10 text-center space-y-2.5 border border-white/10">
              <p className="text-sm font-bold text-slate-200">
                Nenhuma conquista encontrada para esse filtro.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('all')
                  setStatusFilter('all')
                  setSearchQuery('')
                }}
                className="text-xs font-black text-amber-300 hover:underline cursor-pointer"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {filteredAchievements.map(a => {
                const pct = Number(a.progress_pct ?? (a.unlocked ? 100 : 0))
                const cur = Number(a.current_count ?? 0)
                const req = Number(a.required_count ?? 1)
                const isClose = !a.unlocked && pct >= 60
                const isSupreme = a.category === 'supremo'
                const catMeta = CATEGORY_LABEL_MAP[a.category] || {
                  label: a.category,
                  badgeClass: 'text-slate-300 bg-white/10 border-white/15',
                }

                return (
                  <article
                    key={a.id}
                    className={cn(
                      'rounded-2xl sm:rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-3 border transition-all',
                      a.unlocked
                        ? isSupreme
                          ? 'bg-gradient-to-br from-amber-500/20 via-violet-950/60 to-slate-950/92 border-amber-300/65 shadow-lg shadow-amber-950/25 play-card-hover'
                          : 'bg-gradient-to-br from-amber-500/14 via-slate-900/90 to-emerald-500/10 border-amber-400/45 shadow-lg shadow-amber-950/15 play-card-hover'
                        : isClose
                          ? 'play-card border-cyan-400/45 play-card-hover'
                          : 'play-subcard border-white/10 opacity-85 hover:opacity-100'
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={cn(
                          'w-12 h-12 rounded-2xl flex items-center justify-center text-2xl sm:text-3xl shrink-0 border',
                          a.unlocked
                            ? 'bg-amber-500/20 border-amber-400/50 shadow-[0_0_20px_rgba(251,191,36,0.2)]'
                            : isClose
                              ? 'bg-cyan-500/15 border-cyan-400/35'
                              : 'bg-slate-950/85 border-white/10 grayscale-[45%]'
                        )}
                      >
                        {a.icon}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-1.5 flex-wrap">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-black',
                              catMeta.badgeClass
                            )}
                          >
                            {isSupreme && <Crown size={10} aria-hidden="true" />}
                            <span>{catMeta.label}</span>
                          </span>

                          <div className="flex items-center gap-1">
                            {a.unlocked ? (
                              <>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-black text-emerald-300">
                                  <CheckCircle2 size={10} aria-hidden="true" /> Desbloqueada
                                </span>
                                <button
                                  type="button"
                                  onClick={() => replayAchievement(a)}
                                  title="Rever animação do troféu"
                                  aria-label={`Rever animação da conquista ${a.title}`}
                                  className="p-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/30 border border-amber-300/35 text-amber-200 cursor-pointer transition-colors"
                                >
                                  <Sparkles size={11} aria-hidden="true" />
                                </button>
                              </>
                            ) : isClose ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-500/20 border border-orange-400/40 text-[10px] font-black text-orange-200">
                                <Flame size={10} aria-hidden="true" /> Quase lá!
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400">
                                <Lock size={10} aria-hidden="true" /> Bloqueada
                              </span>
                            )}
                          </div>
                        </div>

                        <h3 className="text-sm sm:text-[15px] font-black text-white leading-snug play-card-title">
                          {a.title}
                        </h3>
                        <p className="text-xs text-slate-300 leading-relaxed play-card-desc">
                          {a.description}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-white/8">
                      <div className="flex items-center justify-between text-[11px] font-black">
                        <div className="flex items-center gap-2">
                          {(a.reward_xp || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-cyan-300">
                              <Zap size={11} aria-hidden="true" /> +{a.reward_xp} XP
                            </span>
                          )}
                          {(a.reward_coins || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-amber-300">
                              <Coins size={11} aria-hidden="true" /> +{a.reward_coins}
                            </span>
                          )}
                        </div>
                        <span className={a.unlocked ? 'text-emerald-300 tabular-nums' : 'text-slate-200 tabular-nums'}>
                          {cur.toLocaleString('pt-BR')} / {req.toLocaleString('pt-BR')} ({pct}%)
                        </span>
                      </div>

                      <div className="h-2 w-full rounded-full bg-slate-950/90 border border-white/10 overflow-hidden">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all duration-500',
                            a.unlocked
                              ? 'bg-gradient-to-r from-amber-400 to-emerald-400'
                              : pct >= 60
                                ? 'bg-gradient-to-r from-cyan-400 to-violet-400'
                                : 'bg-slate-600'
                          )}
                          style={{ width: `${Math.max(pct > 0 ? 4 : 0, pct)}%` }}
                        />
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      )}

      <RewardAchievementCinematic
        payload={celebration}
        onDismiss={() => setCelebration(null)}
      />
    </div>
  )
}

export default function MissoesPage() {
  return (
    <Suspense fallback={<MissoesSkeleton />}>
      <MissoesInner />
    </Suspense>
  )
}
