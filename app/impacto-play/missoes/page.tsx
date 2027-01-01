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
import { GUARDIAN_MODE_CHANGE_EVENT, usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { FormattedCounter } from '@/components/impacto-play/ranking/FormattedCounter'
import {
  RewardAchievementCinematic,
  type CelebratedAchievement,
  type RewardCelebrationPayload,
} from '@/components/impacto-play/RewardAchievementCinematic'
import { MissionCard } from '@/components/impacto-play/missions/MissionCard'
import { groupAndSortMissions } from '@/lib/impacto-play/missionUtils'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import {
  notifyPlayHudRefresh,
  triggerLevelUpCinematic,
  useImpactoPlayRefresh,
  type LevelUpCelebrationPayload,
} from '@/lib/impacto-play/hudEvents'
import { cn } from '@/lib/utils'

type MainTab = 'missoes' | 'conquistas'
type AchievementStatusFilter = 'all' | 'unlocked' | 'locked'
type MissionTypeFilter = 'all' | 'daily' | 'weekly' | 'epic'
type ScopeGameFilter = 'all' | 'quiz' | 'snake' | 'geoguess' | 'global'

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
  snake: { label: 'IMPACTO Snake', badgeClass: 'text-emerald-300 bg-emerald-500/18 border-emerald-400/40' },
  geoguess: { label: 'Impacto Geo', badgeClass: 'text-sky-300 bg-sky-500/18 border-sky-400/40' },
  cross_game: { label: 'Multi-Jogos', badgeClass: 'text-indigo-300 bg-indigo-500/18 border-indigo-400/40' },
  supremo: { label: 'Supremo', badgeClass: 'text-amber-200 bg-amber-500/20 border-amber-400/45' },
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
  const { alunoId: ctxAlunoId, withPlayContext } = usePlayContextParams()
  const alunoId = searchParams?.get('alunoId') || ctxAlunoId || ''
  const initialTabParam = searchParams?.get('tab') === 'conquistas' ? 'conquistas' : 'missoes'
  const rawGameParam = searchParams?.get('game')
  const initialGameParam: ScopeGameFilter =
    rawGameParam === 'quiz' ||
    rawGameParam === 'snake' ||
    rawGameParam === 'geoguess' ||
    rawGameParam === 'global'
      ? rawGameParam
      : rawGameParam === 'geo'
        ? 'geoguess'
        : 'all'
  const searchInputId = useId()

  const [missions, setMissions] = useState<any[]>([])
  const [achievements, setAchievements] = useState<any[]>([])
  const [isReadOnly, setIsReadOnly] = useState(false)
  const [isMirrorSession, setIsMirrorSession] = useState(false)
  const [loading, setLoading] = useState(true)
  const [claimingId, setClaimingId] = useState<string | null>(null)
  const [claimingAll, setClaimingAll] = useState(false)

  const [activeTab, setActiveTab] = useState<MainTab>(initialTabParam)

  useEffect(() => {
    setActiveTab(searchParams?.get('tab') === 'conquistas' ? 'conquistas' : 'missoes')
  }, [searchParams])
  const [showClaimedSection, setShowClaimedSection] = useState(false)
  const [missionTypeFilter, setMissionTypeFilter] = useState<MissionTypeFilter>('all')
  const [gameFilter, setGameFilter] = useState<ScopeGameFilter>(initialGameParam)

  useEffect(() => {
    const g = searchParams?.get('game')
    if (g === 'quiz' || g === 'snake' || g === 'geoguess' || g === 'global') {
      setGameFilter(g)
    } else if (g === 'geo') {
      setGameFilter('geoguess')
    }
  }, [searchParams])

  const [statusFilter, setStatusFilter] = useState<AchievementStatusFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')

  const [celebration, setCelebration] = useState<RewardCelebrationPayload | null>(null)
  const activeClaimTokenRef = useRef(0)
  const pendingLevelUpRef = useRef<{
    levelUp: LevelUpCelebrationPayload
    achievements: CelebratedAchievement[]
  } | null>(null)
  const shownAchievementIdsRef = useRef<Set<string>>(new Set())
  const tabRefs = useRef<Record<MainTab, HTMLButtonElement | null>>({
    missoes: null,
    conquistas: null,
  })

  const load = useCallback(
    async (notifyNew = true, silent = false) => {
      if (!silent) setLoading(true)
      try {
        const url = withPlayContext('/api/impacto-play/me', alunoId)
        const res = await apiFetch(url, { cache: 'no-store' })
        if (res.ok) {
          const json = await res.json()
          const allAchievements = Array.isArray(json.achievements) ? json.achievements : []
          const guardianReadOnly = Boolean(json.actor?.isGuardianReadOnly)
          const mirrorSession = Boolean(json.actor?.isMirrorSession)
          setMissions(json.missions || [])
          setAchievements(allAchievements)
          setIsReadOnly(guardianReadOnly)
          setIsMirrorSession(mirrorSession)
          if (guardianReadOnly) {
            setShowClaimedSection(true)
          }
          if (notifyNew) {
            notifyPlayHudRefresh()
          }
          const newlyIds: string[] = Array.isArray(json.newlyUnlockedAchievementIds)
            ? json.newlyUnlockedAchievementIds
            : []
          if (notifyNew && newlyIds.length > 0 && !guardianReadOnly && !mirrorSession) {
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
    [alunoId, withPlayContext]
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

  useImpactoPlayRefresh(() => {
    void load(false, true)
  })

  const handleClaim = async (missionId: string) => {
    if (isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível resgatar missões pela conta do aluno.')
      return
    }
    const missionSnapshot = missions.find(m => m.id === missionId)
    const claimToken = ++activeClaimTokenRef.current
    setClaimingId(missionId)
    setCelebration({
      pending: true,
      missionClaim: {
        id: missionId,
        type: missionSnapshot?.type,
        title: missionSnapshot?.title || 'Missão Concluída',
        description: missionSnapshot?.description,
        rewardXp: Number(missionSnapshot?.reward_xp || 0),
        rewardCoins: Number(missionSnapshot?.reward_coins || 0),
      },
    })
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

      if (json.leveledUp && json.newLevel) {
        const prof = json.profile
        pendingLevelUpRef.current = {
          levelUp: {
            playerId: prof?.player_id,
            oldLevel: Number(json.oldLevel || Math.max(1, Number(json.newLevel) - 1)),
            newLevel: Number(json.newLevel),
            totalXp: typeof prof?.xp === 'number' ? prof.xp : undefined,
            xpEarned: Number(json.rewardXp || 0),
            coinsEarned: Number(json.rewardCoins || 0),
            duelWins: prof?.duel_wins,
            displayName: prof?.display_name,
            avatar: prof
              ? {
                  avatarUrl: prof.selected_avatar_url,
                  backgroundUrl: prof.selected_background_url,
                  borderUrl: prof.selected_border_url,
                  stickerUrls: prof.equipped_sticker_urls,
                  passivePowers: prof.equipped_passive_powers || [],
                }
              : null,
            source: 'mission',
          },
          achievements: unlockedDetails,
        }
      } else {
        pendingLevelUpRef.current = null
      }

      const claimedAtIso = new Date().toISOString()
      setMissions(prev =>
        prev.map(m => (m.id === missionId ? { ...m, claimed_at: m.claimed_at || claimedAtIso } : m))
      )

      if (activeClaimTokenRef.current === claimToken) {
        setCelebration({
          pending: false,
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
          achievements: json.leveledUp ? [] : unlockedDetails,
        })
      }

      notifyPlayHudRefresh()
      void load(false, true)
    } catch (err: any) {
      if (activeClaimTokenRef.current === claimToken) {
        setCelebration(null)
      }
      toast.error(err?.message || 'Erro ao resgatar missão.')
    } finally {
      setClaimingId(null)
    }
  }

  const handleClaimAll = async () => {
    if (isMirrorSession || claimingAll) return
    const estXp = claimableMissions.reduce((acc, m) => acc + Number(m.reward_xp || 0), 0)
    const estCoins = claimableMissions.reduce((acc, m) => acc + Number(m.reward_coins || 0), 0)
    const estCount = Math.max(1, claimableMissions.length)
    const claimedIdsSnapshot = new Set(claimableMissions.map(m => m.id))
    const claimToken = ++activeClaimTokenRef.current

    setClaimingAll(true)
    setCelebration({
      pending: true,
      missionClaim: {
        id: 'claim-all',
        type: 'epic',
        title: `${estCount} Missões Resgatadas!`,
        description: 'Pacote completo de XP e Moedas creditado no Impacto Play.',
        rewardXp: estXp,
        rewardCoins: estCoins,
      },
    })
    try {
      const res = await apiFetch('/api/impacto-play/missions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'claim_all', gameFilter: 'all' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao resgatar missões')

      const unlockedDetails: CelebratedAchievement[] = Array.isArray(json.newlyUnlockedAchievementDetails)
        ? json.newlyUnlockedAchievementDetails
        : []
      unlockedDetails.forEach(a => shownAchievementIdsRef.current.add(a.id))

      const prof = json.profile
      if (json.leveledUp && json.newLevel) {
        pendingLevelUpRef.current = {
          levelUp: {
            playerId: prof?.player_id,
            oldLevel: Number(json.oldLevel || Math.max(1, Number(json.newLevel) - 1)),
            newLevel: Number(json.newLevel),
            totalXp: typeof prof?.xp === 'number' ? prof.xp : undefined,
            xpEarned: Number(json.rewardXp || 0),
            coinsEarned: Number(json.rewardCoins || 0),
            duelWins: prof?.duel_wins,
            displayName: prof?.display_name,
            avatar: prof
              ? {
                  avatarUrl: prof.selected_avatar_url,
                  backgroundUrl: prof.selected_background_url,
                  borderUrl: prof.selected_border_url,
                  stickerUrls: prof.equipped_sticker_urls,
                  passivePowers: prof.equipped_passive_powers || [],
                }
              : null,
            source: 'mission',
          },
          achievements: unlockedDetails,
        }
      } else {
        pendingLevelUpRef.current = null
      }

      const claimedAtIso = new Date().toISOString()
      const serverClaimedSet = new Set(
        Array.isArray(json.claimedMissions) ? json.claimedMissions.map((c: any) => c.id) : []
      )
      setMissions(prev =>
        prev.map(m =>
          serverClaimedSet.has(m.id) || claimedIdsSnapshot.has(m.id)
            ? { ...m, claimed_at: m.claimed_at || claimedAtIso }
            : m
        )
      )

      if (activeClaimTokenRef.current === claimToken) {
        setCelebration({
          pending: false,
          missionClaim: {
            id: 'claim-all',
            type: 'epic',
            title: `${json.claimedCount || estCount} Missões Resgatadas!`,
            description: 'Pacote completo de XP e Moedas creditado no Impacto Play.',
            rewardXp: Number(json.rewardXp || 0),
            rewardCoins: Number(json.rewardCoins || 0),
            leveledUp: Boolean(json.leveledUp),
            oldLevel: json.oldLevel,
            newLevel: json.newLevel,
          },
          achievements: json.leveledUp ? [] : unlockedDetails,
        })
      }

      notifyPlayHudRefresh()
      void load(false, true)
    } catch (err: any) {
      if (activeClaimTokenRef.current === claimToken) {
        setCelebration(null)
      }
      toast.error(err?.message || 'Erro ao resgatar missões.')
    } finally {
      setClaimingAll(false)
    }
  }

  // ── Mission Grouping & Sorting ──────────────────────────────────────────────
  const scopedMissions = useMemo(
    () =>
      missions.filter(m => {
        if (gameFilter !== 'all' && (m.game_id || 'quiz') !== gameFilter) return false
        if (missionTypeFilter !== 'all' && m.type !== missionTypeFilter) return false
        return true
      }),
    [missions, gameFilter, missionTypeFilter]
  )
  const scopedAchievements = useMemo(
    () =>
      achievements.filter(a => {
        if (gameFilter !== 'all' && (a.game_id || 'global') !== gameFilter) return false
        return true
      }),
    [achievements, gameFilter]
  )

  const {
    claimable: claimableMissions,
    inProgress: inProgressMissions,
    claimed: claimedMissions,
  } = useMemo(() => groupAndSortMissions(scopedMissions), [scopedMissions])

  // ── Achievements Stats & Filtering ──────────────────────────────────────────
  const unlockedList = useMemo(() => scopedAchievements.filter(a => a.unlocked), [scopedAchievements])
  const lockedList = useMemo(() => scopedAchievements.filter(a => !a.unlocked), [scopedAchievements])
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
    scopedAchievements.length > 0 ? Math.round((unlockedList.length / scopedAchievements.length) * 100) : 0

  const filteredAchievements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const base = scopedAchievements.filter(a => {
      if (statusFilter === 'unlocked' && !a.unlocked) return false
      if (statusFilter === 'locked' && a.unlocked) return false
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
  }, [scopedAchievements, searchQuery, statusFilter])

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

  const withAlunoParam = useCallback(
    (href: string) => withPlayContext(href, alunoId),
    [alunoId, withPlayContext]
  )

  const renderMissionCard = (m: any) => (
    <MissionCard
      key={m.id}
      mission={m}
      isReadOnly={isReadOnly}
      isMirrorSession={isMirrorSession}
      claiming={claimingId === m.id}
      showGameBadge={true}
      withAlunoParam={withAlunoParam}
      onClaim={id => void handleClaim(id)}
    />
  )

  const dailyActiveCount = useMemo(
    () => missions.filter(m => m.type === 'daily').length,
    [missions]
  )
  const weeklyActiveCount = useMemo(
    () => missions.filter(m => m.type === 'weekly').length,
    [missions]
  )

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
                {missionCompletedTotal}/{scopedMissions.length}
              </span>
            </div>

            <div className="play-subcard rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 text-center sm:min-w-[108px] border border-amber-400/25">
              <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-slate-300 block">
                Troféus
              </span>
              <span className="text-base sm:text-xl font-black text-amber-300 tabular-nums play-display">
                {unlockedList.length}/{scopedAchievements.length}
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
          className="relative z-10 flex sm:inline-flex w-full sm:w-auto p-1 rounded-2xl bg-slate-950/85 border border-white/12 shadow-inner gap-1"
        >
          {[
            {
              id: 'missoes' as MainTab,
              label: 'Missões',
              shortLabel: 'Missões',
              icon: Target,
              badge:
                claimableMissions.length > 0
                  ? `${claimableMissions.length} pronta${claimableMissions.length === 1 ? '' : 's'}`
                  : `${scopedMissions.length}`,
              badgeHighlight: claimableMissions.length > 0,
            },
            {
              id: 'conquistas' as MainTab,
              label: 'Mural de Conquistas',
              shortLabel: 'Conquistas',
              icon: Trophy,
              badge: `${unlockedList.length}/${scopedAchievements.length}`,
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
                  'play-arena-tab relative flex-auto sm:flex-initial min-w-0 px-2.5 sm:px-5 py-2.5 rounded-[12px] text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 sm:gap-2 overflow-hidden transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300',
                  selected ? 'text-white' : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
                )}
              >
                {selected && !reducedMotion && (
                  <motion.span
                    layoutId="missoes-main-tab-pill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-[12px] bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500/90 border border-white/25 shadow-[0_6px_20px_-6px_rgba(99,102,241,0.75),inset_0_1px_0_rgba(255,255,255,0.28)] -z-0"
                  />
                )}
                {selected && reducedMotion && (
                  <span className="absolute inset-0 rounded-[12px] bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500/90 border border-white/25 shadow-[0_6px_20px_-6px_rgba(99,102,241,0.75),inset_0_1px_0_rgba(255,255,255,0.28)] -z-0" />
                )}
                <Icon
                  size={15}
                  className={cn('relative z-10 shrink-0', selected ? 'text-white' : 'text-slate-400')}
                  aria-hidden="true"
                />
                <span className="relative z-10 whitespace-nowrap truncate">
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </span>
                <span
                  className={cn(
                    'relative z-10 shrink-0 px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums whitespace-nowrap border',
                    tab.badgeHighlight
                      ? 'bg-emerald-400 text-slate-950 border-emerald-200/70'
                      : selected
                        ? 'bg-slate-950/30 text-white border-white/20'
                        : 'bg-white/8 text-slate-300 border-white/10'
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
          {/* Rotation & Filter Toolbar */}
          <div className="play-card rounded-2xl p-3.5 sm:p-4 border border-white/12 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all' as MissionTypeFilter, label: 'Todas' },
                  { id: 'daily' as MissionTypeFilter, label: '⚡ Diárias' },
                  { id: 'weekly' as MissionTypeFilter, label: '🔥 Semanais' },
                  { id: 'epic' as MissionTypeFilter, label: '👑 Épicas' },
                ] as const
              ).map(f => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    setMissionTypeFilter(f.id)
                  }}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer',
                    missionTypeFilter === f.id
                      ? 'bg-violet-500/30 border-violet-400/60 text-white shadow'
                      : 'bg-slate-950/70 border-white/10 text-slate-300 hover:text-white'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 justify-between lg:justify-end">
              <span className="text-[11px] font-semibold text-slate-400">
                Rotação ativa • {dailyActiveCount} diárias hoje • {weeklyActiveCount} semanais
              </span>
              <div
                role="group"
                aria-label="Filtrar missões por jogo"
                className="w-full sm:w-auto max-w-full bg-slate-950/85 p-1 rounded-full border border-white/12 shadow-inner"
              >
                <div className="play-pills-scroller flex flex-nowrap items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar snap-x snap-proximity rounded-full">
                  {(
                    [
                      { id: 'all' as ScopeGameFilter, icon: '', label: 'Todos', fullLabel: 'Todos os Jogos', title: 'Todos os Jogos' },
                      { id: 'quiz' as ScopeGameFilter, icon: '⚡', label: 'Quiz', fullLabel: 'Impacto Quiz', title: '⚡ Impacto Quiz' },
                      { id: 'snake' as ScopeGameFilter, icon: '🐍', label: 'Snake', fullLabel: 'IMPACTO Snake', title: '🐍 IMPACTO Snake' },
                      { id: 'geoguess' as ScopeGameFilter, icon: '🌍', label: 'Geo', fullLabel: 'Impacto Geo', title: '🌍 Impacto Geo' },
                      { id: 'global' as ScopeGameFilter, icon: '🌟', label: 'Multi', fullLabel: 'Multi & Geral', title: '🌟 Multi & Geral' },
                    ] as const
                  ).map(g => (
                    <button
                      key={g.id}
                      type="button"
                      aria-pressed={gameFilter === g.id}
                      aria-label={g.fullLabel}
                      title={g.title}
                      onClick={e => {
                        playSfx.click()
                        setGameFilter(g.id)
                        e.currentTarget.scrollIntoView({
                          behavior: reducedMotion ? 'auto' : 'smooth',
                          block: 'nearest',
                          inline: 'nearest',
                        })
                      }}
                      className={cn(
                        'shrink-0 flex-1 sm:flex-initial snap-start inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-1.5 rounded-full border text-[11px] font-black leading-none transition-all cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-300',
                        gameFilter === g.id
                          ? 'bg-cyan-400 text-slate-950 border-cyan-200/80 shadow-[0_0_16px_rgba(34,211,238,0.28)]'
                          : 'border-transparent text-slate-300 hover:text-white hover:bg-white/6'
                      )}
                    >
                      {g.icon && (
                        <span aria-hidden="true" className="text-[11px] leading-none shrink-0">
                          {g.icon}
                        </span>
                      )}
                      <span>{g.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-6">
            {/* 1. Prontas para Resgatar — Sempre no topo! */}
            <AnimatePresence>
              {claimableMissions.length > 0 && (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-black text-emerald-300 flex items-center gap-2">
                      <Gift size={18} aria-hidden="true" />
                      <span>Prontas para Resgatar ({claimableMissions.length})</span>
                    </h2>
                    {claimableMissions.length > 1 && !isReadOnly && (
                      <button
                        type="button"
                        disabled={claimingAll}
                        onClick={() => void handleClaimAll()}
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 text-xs font-black px-3.5 py-1.5 cursor-pointer shadow-lg transition disabled:opacity-60"
                      >
                        <Gift size={13} aria-hidden="true" />
                        {claimingAll ? 'Resgatando Tudo...' : `Resgatar Todas (${claimableMissions.length})`}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                    {claimableMissions.map(m => renderMissionCard(m))}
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
                  {inProgressMissions.map(m => renderMissionCard(m))}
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
                    {claimedMissions.map(m => renderMissionCard(m))}
                  </div>
                )}
              </section>
            )}
          </div>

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
                  <span>Explorar Mural ({unlockedList.length}/{scopedAchievements.length})</span>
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
                    {unlockedList.length}/{scopedAchievements.length} ({overallPct}%)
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
                    { id: 'all' as AchievementStatusFilter, label: `Todas (${scopedAchievements.length})` },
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

            {/* Game Scope Filter + Overall Progress Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div
                role="group"
                aria-label="Filtrar conquistas por jogo"
                className="w-full sm:w-auto max-w-full bg-slate-950/85 p-1 rounded-full border border-white/12 shadow-inner"
              >
                <div className="play-pills-scroller flex flex-nowrap items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar snap-x snap-proximity rounded-full">
                  {(
                    [
                      { id: 'all' as ScopeGameFilter, icon: '', shortLabel: 'Todos', fullLabel: 'Todos os Jogos', title: 'Todos os Jogos' },
                      { id: 'quiz' as ScopeGameFilter, icon: '⚡', shortLabel: 'Quiz', fullLabel: 'Impacto Quiz', title: '⚡ Impacto Quiz' },
                      { id: 'snake' as ScopeGameFilter, icon: '🐍', shortLabel: 'Snake', fullLabel: 'IMPACTO Snake', title: '🐍 IMPACTO Snake' },
                      { id: 'geoguess' as ScopeGameFilter, icon: '🌍', shortLabel: 'Geo', fullLabel: 'Impacto Geo', title: '🌍 Impacto Geo' },
                      { id: 'global' as ScopeGameFilter, icon: '🌟', shortLabel: 'Multi', fullLabel: 'Multi & Geral', title: '🌟 Multi & Geral' },
                    ] as const
                  ).map(g => (
                    <button
                      key={g.id}
                      type="button"
                      aria-pressed={gameFilter === g.id}
                      aria-label={g.fullLabel}
                      title={g.title}
                      onClick={e => {
                        playSfx.click()
                        setGameFilter(g.id)
                        e.currentTarget.scrollIntoView({
                          behavior: reducedMotion ? 'auto' : 'smooth',
                          block: 'nearest',
                          inline: 'nearest',
                        })
                      }}
                      className={cn(
                        'shrink-0 flex-1 sm:flex-initial snap-start inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-1.5 rounded-full border text-[11px] font-black leading-none transition-all cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-300',
                        gameFilter === g.id
                          ? 'bg-cyan-400 text-slate-950 border-cyan-200/80 shadow-[0_0_16px_rgba(34,211,238,0.28)]'
                          : 'border-transparent text-slate-300 hover:text-white hover:bg-white/6'
                      )}
                    >
                      {g.icon && (
                        <span aria-hidden="true" className="text-[11px] leading-none shrink-0">
                          {g.icon}
                        </span>
                      )}
                      <span className="xl:hidden">{g.shortLabel}</span>
                      <span className="hidden xl:inline">{g.fullLabel}</span>
                    </button>
                  ))}
                </div>
              </div>
              <span className="text-[11px] font-semibold text-slate-400 tabular-nums shrink-0">
                Exibindo {filteredAchievements.length} troféu(s)
              </span>
            </div>

            <div className="h-2.5 w-full rounded-full bg-slate-950/90 border border-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-orange-400 to-emerald-400 transition-all duration-700"
                style={{ width: `${overallPct}%` }}
              />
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
                  setStatusFilter('all')
                  setGameFilter('all')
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
        onDismiss={() => {
          activeClaimTokenRef.current += 1
          setCelebration(null)
          const pending = pendingLevelUpRef.current
          if (pending) {
            pendingLevelUpRef.current = null
            triggerLevelUpCinematic({
              ...pending.levelUp,
              onAfterDismiss: () => {
                if (pending.achievements.length > 0) {
                  setCelebration({ achievements: pending.achievements })
                }
              },
            })
          }
        }}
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
