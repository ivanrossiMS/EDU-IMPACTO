'use client'

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Award,
  CheckCircle2,
  ChevronRight,
  Coins,
  Flame,
  Gamepad2,
  Gift,
  Globe,
  Library,
  Loader2,
  Settings,
  ShieldAlert,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Users,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { useApp } from '@/lib/context'
import { isFamilyOrStudent } from '@/lib/auth/moduleRouting'
import { apiFetch } from '@/lib/api/apiClient'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { PlaySelect, type PlaySelectOption } from '@/components/impacto-play/PlayFormControls'
import { TiersAndLevelsModal } from '@/components/impacto-play/TiersAndLevelsModal'
import { FormattedCounter } from '@/components/impacto-play/ranking/FormattedCounter'
import { HubSkeleton, TeacherHubSkeleton } from '@/components/impacto-play/hub/HubSkeleton'
import { GeoGuessGameIcon, QuizGameIcon, SnakeGameIcon } from '@/components/impacto-play/hub/GamePortalIcons'
import { MultiGameHubView } from '@/components/impacto-play/hub/MultiGameHubView'
import { TeacherDashboardHub } from '@/components/impacto-play/hub/TeacherDashboardHub'
import { PLAY_THEMES, getTierByWins, getTotalCompetitiveWins } from '@/lib/impacto-play/types'
import { getMissionProgressState } from '@/lib/impacto-play/missionUtils'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import {
  notifyPlayHudRefresh,
  triggerLevelUpCinematic,
  useImpactoPlayRefresh,
  type LevelUpCelebrationPayload,
} from '@/lib/impacto-play/hudEvents'
import {
  GUARDIAN_MODE_CHANGE_EVENT,
  setGuardianPlayMode,
  usePlayContextParams,
  writePlayFamilyContextCookie,
  type GuardianModeChangeDetail,
} from '@/lib/impacto-play/guardianModeClient'
import {
  RewardAchievementCinematic,
  type CelebratedAchievement,
  type RewardCelebrationPayload,
} from '@/components/impacto-play/RewardAchievementCinematic'

function formatStreakLabel(streak: number) {
  const n = Number(streak || 0)
  return n === 1 ? '1 dia seguido' : `${n} dias seguidos`
}

function formatTurmaSerie(turma?: string, serie?: string) {
  const t = (turma || '').trim()
  const s = (serie || '').trim()
  const validTurma = t && !/^\d+$/.test(t) ? t : ''
  if (validTurma && s && !validTurma.toLowerCase().includes(s.toLowerCase())) {
    return `${validTurma} • ${s}`
  }
  return validTurma || s || 'Estudante Impacto'
}

function ImpactoPlayHubInner() {
  const { currentUser } = useApp()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { alunoId: ctxAlunoId, mirrorResponsavelId, withPlayContext } = usePlayContextParams()
  const requestedAlunoId = searchParams?.get('alunoId') || ctxAlunoId || ''
  const likelyStaffLoading = Boolean(currentUser) && !isFamilyOrStudent(currentUser) && !requestedAlunoId

  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [claimingMissionId, setClaimingMissionId] = useState<string | null>(null)
  const [claimingAllMissions, setClaimingAllMissions] = useState(false)
  const [showTiersModal, setShowTiersModal] = useState(false)
  const [activatingPlayMode, setActivatingPlayMode] = useState(false)
  const [celebration, setCelebration] = useState<RewardCelebrationPayload | null>(null)
  const activeClaimTokenRef = useRef(0)
  const pendingLevelUpRef = useRef<{
    levelUp: LevelUpCelebrationPayload
    achievements: CelebratedAchievement[]
  } | null>(null)
  const shownAchievementIdsRef = useRef<Set<string>>(new Set())
  const loadSeqRef = useRef(0)

  const withAlunoParam = useCallback(
    (href: string) => withPlayContext(href, requestedAlunoId),
    [withPlayContext, requestedAlunoId]
  )

  const loadData = useCallback(
    async (opts?: { alunoOverride?: string; silent?: boolean; skipAchievementCinematic?: boolean }) => {
      const seq = ++loadSeqRef.current
      if (!opts?.silent) setLoading(true)
      try {
        const targetId = opts?.alunoOverride ?? requestedAlunoId
        let url = withPlayContext('/api/impacto-play/me', targetId)
        if (
          !targetId &&
          typeof window !== 'undefined' &&
          new URLSearchParams(window.location.search).get('origem') === 'modulo'
        ) {
          url += (url.includes('?') ? '&' : '?') + 'origem=modulo'
        }
        const res = await apiFetch(url, { cache: 'no-store' })
        if (!res.ok) throw new Error('Falha ao carregar dados do Impacto Play')
        const json = await res.json()
        if (seq !== loadSeqRef.current) return
        setData(json)

        const newlyIds: string[] = Array.isArray(json.newlyUnlockedAchievementIds)
          ? json.newlyUnlockedAchievementIds
          : []
        if (!opts?.skipAchievementCinematic && !json.actor?.isGuardianReadOnly && !json.actor?.isMirrorSession && newlyIds.length > 0) {
          const freshIds = newlyIds.filter(id => !shownAchievementIdsRef.current.has(id))
          if (freshIds.length > 0) {
            freshIds.forEach(id => shownAchievementIdsRef.current.add(id))
            const freshIdSet = new Set(freshIds)
            const unlockedDetails: CelebratedAchievement[] = (json.achievements || []).filter((a: any) =>
              freshIdSet.has(a.id)
            )
            if (unlockedDetails.length > 0) {
              setCelebration({ achievements: unlockedDetails })
            }
          }
        }
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao carregar Impacto Play.')
      } finally {
        if (seq === loadSeqRef.current) {
          setLoading(false)
        }
      }
    },
    [requestedAlunoId, withPlayContext]
  )

  useEffect(() => {
    void loadData()
  }, [loadData])

  useImpactoPlayRefresh(() => {
    void loadData({ silent: true })
  })

  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleGuardianModeChange = (ev: Event) => {
      const detail = (ev as CustomEvent<GuardianModeChangeDetail>).detail
      if (detail) {
        setData((prev: any) =>
          prev?.actor
            ? {
                ...prev,
                actor: {
                  ...prev.actor,
                  isGuardianPlayMode: Boolean(detail.enabled),
                  isGuardianReadOnly: !detail.enabled,
                  actorRole: detail.enabled ? 'student' : 'guardian',
                },
              }
            : prev
        )
      }
      void loadData({ silent: true })
    }
    window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, handleGuardianModeChange)
    return () => window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, handleGuardianModeChange)
  }, [loadData])

  const handleClaimMission = async (missionId: string) => {
    if (data?.actor?.isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível resgatar missões pela conta do aluno.')
      return
    }
    const missionSnapshot = (data?.missions || []).find((m: any) => m.id === missionId)
    const claimToken = ++activeClaimTokenRef.current
    setClaimingMissionId(missionId)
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
      if (!res.ok) throw new Error(json.error || 'Erro ao resgatar missão')

      const unlockedDetails: CelebratedAchievement[] = Array.isArray(json.newlyUnlockedAchievementDetails)
        ? json.newlyUnlockedAchievementDetails
        : []
      unlockedDetails.forEach(a => shownAchievementIdsRef.current.add(a.id))

      const prof = json.profile || data?.profile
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
      setData((prev: any) =>
        prev
          ? {
              ...prev,
              profile: json.profile ? { ...prev.profile, ...json.profile } : prev.profile,
              missions: Array.isArray(prev.missions)
                ? prev.missions.map((m: any) =>
                    m.id === missionId ? { ...m, claimed_at: m.claimed_at || claimedAtIso } : m
                  )
                : prev.missions,
            }
          : prev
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
      void loadData({ silent: true, skipAchievementCinematic: true })
    } catch (err: any) {
      if (activeClaimTokenRef.current === claimToken) {
        setCelebration(null)
      }
      toast.error(err?.message || 'Não foi possível resgatar a missão.')
    } finally {
      setClaimingMissionId(null)
    }
  }

  const handleClaimAllMissions = async () => {
    if (data?.actor?.isMirrorSession || claimingAllMissions) return
    const claimableList = (data?.missions || []).filter(
      (m: any) => !m.claimed_at && (m.completed_at || Number(m.current_count || 0) >= Number(m.target_count || 1))
    )
    const estXp = claimableList.reduce((acc: number, m: any) => acc + Number(m.reward_xp || 0), 0)
    const estCoins = claimableList.reduce((acc: number, m: any) => acc + Number(m.reward_coins || 0), 0)
    const estCount = Math.max(1, claimableList.length)
    const claimToken = ++activeClaimTokenRef.current

    setClaimingAllMissions(true)
    setCelebration({
      pending: true,
      missionClaim: {
        id: 'batch-hub',
        type: 'epic',
        title: `${estCount} Missões Resgatadas!`,
        description: 'Pacote unificado do Hub Impacto Play creditado no seu perfil.',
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

      const prof = json.profile || data?.profile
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
      setData((prev: any) =>
        prev
          ? {
              ...prev,
              profile: json.profile ? { ...prev.profile, ...json.profile } : prev.profile,
              missions: Array.isArray(prev.missions)
                ? prev.missions.map((m: any) =>
                    serverClaimedSet.has(m.id) ? { ...m, claimed_at: m.claimed_at || claimedAtIso } : m
                  )
                : prev.missions,
            }
          : prev
      )

      if (activeClaimTokenRef.current === claimToken) {
        setCelebration({
          pending: false,
          missionClaim: {
            id: 'batch-hub',
            type: 'epic',
            title: `${json.claimedCount || estCount} Missões Resgatadas!`,
            description: 'Pacote unificado do Hub Impacto Play creditado no seu perfil.',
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
      void loadData({ silent: true, skipAchievementCinematic: true })
    } catch (err: any) {
      if (activeClaimTokenRef.current === claimToken) {
        setCelebration(null)
      }
      toast.error(err?.message || 'Não foi possível resgatar as missões.')
    } finally {
      setClaimingAllMissions(false)
    }
  }

  if (loading || !data) {
    return likelyStaffLoading ? <TeacherHubSkeleton /> : <HubSkeleton />
  }

  if (data.guardianDisabledByAdmin) {
    return (
      <div className="play-card rounded-3xl p-8 max-w-lg mx-auto text-center space-y-4 my-10">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400/35 text-amber-300 flex items-center justify-center mx-auto">
          <ShieldAlert size={28} />
        </div>
        <h1 className="text-2xl font-black text-white play-display">Acompanhamento Familiar Pausado</h1>
        <p className="text-sm text-slate-300">
          A coordenação escolar pausou temporariamente a visualização do Impacto Play pelo perfil de responsável.
        </p>
      </div>
    )
  }

  const {
    actor,
    profile,
    levelProgress,
    tierInfo,
    playConfigSummary,
    staffStats,
    missions = [],
    achievements = [],
    recentDuels = [],
    openRooms = [],
    openSnakeRooms = [],
    openGeoGuessRooms = [],
    snakeStats,
    geoguessStats,
    snakeCosmetics,
    snakeUnlockedCosmetics = [],
    quizStats,
  } = data
  const isGuardian = Boolean(actor?.isGuardianReadOnly)
  const isStaff = Boolean(actor?.isStaff)
  const isAdmin = actor?.actorRole === 'admin' || Boolean(playConfigSummary?.isAdmin)
  const snakeEnabled = playConfigSummary?.rules?.snakeEnabled !== false
  const snakeModesCount = Array.isArray(playConfigSummary?.rules?.snakeAllowedModes)
    ? playConfigSummary.rules.snakeAllowedModes.length
    : 7
  const snakePowersCount =
    playConfigSummary?.rules?.snakePowersEnabled === false
      ? 0
      : Array.isArray(playConfigSummary?.rules?.snakeAllowedPowers)
        ? playConfigSummary.rules.snakeAllowedPowers.length
        : 19
  const geoguessEnabled = playConfigSummary?.rules?.geoguessEnabled !== false
  const geoguessModesCount = Array.isArray(playConfigSummary?.rules?.geoguessAllowedModes)
    ? playConfigSummary.rules.geoguessAllowedModes.length
    : 16
  const geoguessPowersCount =
    playConfigSummary?.rules?.geoguessPowersEnabled === false
      ? 0
      : Array.isArray(playConfigSummary?.rules?.geoguessAllowedPowers)
        ? playConfigSummary.rules.geoguessAllowedPowers.length
        : 16
  const unlockedCount = achievements.filter((a: any) => a.unlocked).length
  const sortedAchievements = [...achievements].sort(
    (a: any, b: any) => Number(Boolean(b.unlocked)) - Number(Boolean(a.unlocked))
  )

  // ──────────────────────────────────────────────────────────────────────────
  // VISÃO DO RESPONSÁVEL (SOMENTE ACOMPANHAMENTO FAMILIAR)
  // ──────────────────────────────────────────────────────────────────────────
  if (isGuardian) {
    const linkedStudents = actor.linkedStudents || []
    const xpRemaining = Math.max(0, (levelProgress.xpNextLevel || 0) - (levelProgress.xpInLevel || 0))
    const xpPct = Math.min(100, Math.max(4, Number(levelProgress.percentage || 0)))
    const turmaDisplay = formatTurmaSerie(actor.turma || profile.turma, actor.serie || profile.serie)
    const firstName = String(profile.display_name || 'Estudante').split(' ')[0]
    const totalCompetitiveWins = getTotalCompetitiveWins(profile.duel_wins, snakeStats?.wins)
    const totalMatches = Number(profile.duels_played || 0) + Number(snakeStats?.matchesPlayed || 0)
    const resolvedTier = tierInfo?.tier || getTierByWins(totalCompetitiveWins).tier

    const studentSelectOptions: PlaySelectOption[] = linkedStudents.map((s: any) => ({
      value: String(s.id),
      label: String(s.nome || 'Estudante'),
      description: String(s.turma || s.serie || '').trim() || undefined,
    }))

    const handleSwitchGuardianStudent = (nextId: string) => {
      if (!nextId || nextId === String(actor.playerId)) return
      writePlayFamilyContextCookie(nextId)
      router.push(withPlayContext('/impacto-play', nextId))
    }

    const handleEnterStudentPlayMode = async () => {
      if (activatingPlayMode) return
      setActivatingPlayMode(true)
      playSfx.click()
      try {
        const targetId = actor.playerId || requestedAlunoId
        await setGuardianPlayMode({
          enabled: true,
          alunoId: targetId,
          espelharResponsavelId: actor.mirrorGuardianId || mirrorResponsavelId || undefined,
        })
        playSfx.power()
        toast.success(`Visão de aluno ativada! Agora você pode jogar com ${firstName}.`)
      } catch (err: any) {
        toast.error(err?.message || 'Não foi possível entrar no modo de jogo.')
      } finally {
        setActivatingPlayMode(false)
      }
    }

    return (
      <div className="space-y-4 sm:space-y-5">
        {/* Barra Superior Discreta: Seleção do Estudante + Jogar com o aluno */}
        <div
          role="region"
          aria-label="Seleção do estudante e acesso ao modo de jogo"
          className="rounded-xl sm:rounded-2xl border border-white/10 bg-slate-900/72 px-2.5 py-2 sm:px-3.5 sm:py-2 shadow-[0_8px_24px_-16px_rgba(0,0,0,0.75)] backdrop-blur-md"
        >
          <div className="flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-cyan-500/15 border border-cyan-400/25 text-cyan-300 flex items-center justify-center shrink-0">
                <Users size={14} aria-hidden="true" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-semibold text-cyan-300/85 leading-none mb-0.5 truncate">
                  Visão Família
                </div>

                {linkedStudents.length > 1 ? (
                  <PlaySelect
                    ariaLabel="Selecionar estudante"
                    size="xs"
                    value={String(actor.playerId)}
                    onValueChange={handleSwitchGuardianStudent}
                    options={studentSelectOptions}
                    className="h-7 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-xs max-w-[195px] sm:max-w-[260px]"
                  />
                ) : (
                  <p className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight">
                    {profile.display_name}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={activatingPlayMode}
              onClick={handleEnterStudentPlayMode}
              className="play-power-sheen min-h-[34px] px-3 sm:px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-500 hover:brightness-110 active:scale-[0.98] text-white font-extrabold text-[11px] sm:text-xs inline-flex items-center justify-center gap-1.5 shadow-md shadow-violet-900/40 border border-white/20 transition-all cursor-pointer disabled:opacity-65 shrink-0 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2"
            >
              {activatingPlayMode ? (
                <Loader2 size={13} className="animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <Gamepad2 size={14} className="shrink-0" aria-hidden="true" />
              )}
              <span className="min-[380px]:hidden">{activatingPlayMode ? 'Abrindo...' : 'Jogar c/ aluno'}</span>
              <span className="hidden min-[380px]:inline">
                {activatingPlayMode ? 'Abrindo Arena...' : 'Jogar com o aluno'}
              </span>
              {!activatingPlayMode && (
                <Sparkles size={12} className="hidden sm:inline text-amber-200 shrink-0" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Hero Card Familiar Unificado (Avatar + Identidade + Estatísticas de Luxo) */}
        <header className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 relative overflow-hidden border border-white/12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
          />
          <div aria-hidden="true" className="play-arena-grid-bg pointer-events-none absolute inset-0 opacity-20" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 -right-28 w-80 h-80 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(6,182,212,0.16) 0%, rgba(6,182,212,0.05) 45%, transparent 72%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-28 -left-28 w-80 h-80 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(124,58,237,0.18) 0%, rgba(124,58,237,0.06) 45%, transparent 72%)',
            }}
          />

          <div className="relative z-10 space-y-4">
            {/* Identidade + Avatar */}
            <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-5 text-center sm:text-left">
              <div className="shrink-0">
                <AvatarComposer
                  avatarUrl={profile.selected_avatar_url}
                  backgroundUrl={profile.selected_background_url}
                  borderUrl={profile.selected_border_url}
                  stickerUrls={profile.equipped_sticker_urls || []}
                  passivePowerIds={profile.equipped_passive_powers || []}
                  size="lg"
                  isFloating
                  interactiveGlow
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1.5 flex flex-col items-center sm:items-start">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-300/85">
                  <Sparkles size={11} className="text-amber-300" aria-hidden="true" />
                  Acompanhamento Familiar
                </span>
                <h1 className="text-xl sm:text-2xl font-black text-white play-display leading-tight">
                  {profile.display_name}
                </h1>
                <p className="text-xs font-medium tracking-wide text-slate-400">{turmaDisplay}</p>

                <div className="pt-1 flex justify-center sm:justify-start">
                  <div className="inline-flex flex-wrap min-[380px]:flex-nowrap items-center justify-center rounded-2xl min-[380px]:rounded-full bg-white/[0.04] backdrop-blur-md border border-white/[0.09] p-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] max-w-full">
                    <button
                      type="button"
                      onClick={() => {
                        playSfx.click()
                        setShowTiersModal(true)
                      }}
                      title="Ver todas as patentes e recompensas"
                      className="inline-flex items-center gap-1 rounded-full px-2.5 sm:px-3 py-1 text-[11px] font-semibold text-slate-200 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-1"
                    >
                      <span aria-hidden="true" className="text-xs leading-none">
                        {resolvedTier.emoji}
                      </span>
                      <span className={resolvedTier.text}>{resolvedTier.name}</span>
                    </button>
                    <span aria-hidden="true" className="w-px h-3 bg-white/10 shrink-0" />
                    <span className="inline-flex items-center gap-1 rounded-full px-2.5 sm:px-3 py-1 text-[11px] font-medium text-slate-300 whitespace-nowrap tabular-nums">
                      <Flame size={11} className="text-amber-400/80 shrink-0" aria-hidden="true" />
                      <span>{formatStreakLabel(profile.streak || 0)}</span>
                    </span>
                    <span aria-hidden="true" className="w-px h-3 bg-white/10 shrink-0" />
                    <span
                      title={`${Number(profile.coins || 0).toLocaleString('pt-BR')} moedas`}
                      className="inline-flex items-center gap-1 rounded-full px-2.5 sm:px-3 py-1 text-[11px] font-medium text-slate-300 whitespace-nowrap tabular-nums"
                    >
                      <Coins size={11} className="text-amber-300/80 shrink-0" aria-hidden="true" />
                      <span>{(profile.coins || 0).toLocaleString('pt-BR')} moedas</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Telemetria Unificada Discreta */}
            <div className="rounded-2xl bg-slate-950/60 border border-white/[0.08] backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] overflow-hidden">
              <dl className="grid grid-cols-4 divide-x divide-white/[0.06]">
                {/* Nível */}
                <div className="px-1.5 py-2 sm:px-3.5 sm:py-2.5 transition-colors hover:bg-white/[0.02] min-w-0 flex flex-col items-center text-center sm:items-start sm:text-left">
                  <dt className="flex items-center justify-center sm:justify-start gap-1 text-[8.5px] min-[400px]:text-[9.5px] sm:text-[10px] font-semibold uppercase tracking-[0.03em] sm:tracking-[0.08em] text-slate-400 leading-none max-w-full">
                    <TrendingUp size={10} className="text-violet-400/80 shrink-0 sm:w-3 sm:h-3" aria-hidden="true" />
                    <span className="truncate">Nível</span>
                  </dt>
                  <dd className="mt-1 text-sm sm:text-base font-bold tracking-tight text-slate-50 play-display tabular-nums leading-none whitespace-nowrap">
                    <span className="text-[10px] sm:text-xs font-semibold text-slate-400 mr-0.5">Nv.</span>
                    {levelProgress.level}
                  </dd>
                  <dd className="mt-0.5 text-[10px] font-medium text-slate-400/90 truncate max-w-full tabular-nums">
                    -{xpRemaining.toLocaleString('pt-BR')} XP
                  </dd>
                </div>

                {/* XP Total */}
                <div className="px-1.5 py-2 sm:px-3.5 sm:py-2.5 transition-colors hover:bg-white/[0.02] min-w-0 flex flex-col items-center text-center sm:items-start sm:text-left">
                  <dt className="flex items-center justify-center sm:justify-start gap-1 text-[8.5px] min-[400px]:text-[9.5px] sm:text-[10px] font-semibold uppercase tracking-[0.03em] sm:tracking-[0.08em] text-slate-400 leading-none max-w-full">
                    <Zap size={10} className="text-cyan-400/80 shrink-0 sm:w-3 sm:h-3" aria-hidden="true" />
                    <span className="truncate">XP Total</span>
                  </dt>
                  <dd className="mt-1 text-sm sm:text-base font-bold tracking-tight text-slate-50 play-display tabular-nums leading-none whitespace-nowrap">
                    <FormattedCounter value={profile.xp || 0} />
                  </dd>
                  <dd className="mt-0.5 text-[10px] font-medium text-slate-400/90 truncate max-w-full">
                    Acumulado
                  </dd>
                </div>

                {/* Vitórias */}
                <div className="px-1.5 py-2 sm:px-3.5 sm:py-2.5 transition-colors hover:bg-white/[0.02] min-w-0 flex flex-col items-center text-center sm:items-start sm:text-left">
                  <dt className="flex items-center justify-center sm:justify-start gap-1 text-[8.5px] min-[400px]:text-[9.5px] sm:text-[10px] font-semibold uppercase tracking-[0.03em] sm:tracking-[0.08em] text-slate-400 leading-none max-w-full">
                    <Swords size={10} className="text-emerald-400/80 shrink-0 sm:w-3 sm:h-3" aria-hidden="true" />
                    <span className="truncate">Vitórias</span>
                  </dt>
                  <dd className="mt-1 text-sm sm:text-base font-bold tracking-tight text-slate-50 play-display tabular-nums leading-none whitespace-nowrap">
                    <FormattedCounter value={totalCompetitiveWins} />
                  </dd>
                  <dd className="mt-0.5 text-[10px] font-medium text-slate-400/90 truncate max-w-full tabular-nums">
                    {totalMatches} {totalMatches === 1 ? 'partida' : 'partidas'}
                  </dd>
                </div>

                {/* Conquistas */}
                <div className="px-1.5 py-2 sm:px-3.5 sm:py-2.5 transition-colors hover:bg-white/[0.02] min-w-0 flex flex-col items-center text-center sm:items-start sm:text-left">
                  <dt className="flex items-center justify-center sm:justify-start gap-1 text-[8.5px] min-[400px]:text-[9.5px] sm:text-[10px] font-semibold uppercase tracking-[0.03em] sm:tracking-[0.08em] text-slate-400 leading-none max-w-full">
                    <Award size={10} className="text-amber-400/80 shrink-0 sm:w-3 sm:h-3" aria-hidden="true" />
                    <span className="truncate">Conquistas</span>
                  </dt>
                  <dd className="mt-1 text-sm sm:text-base font-bold tracking-tight text-slate-50 play-display tabular-nums leading-none whitespace-nowrap">
                    {unlockedCount}
                    <span className="text-[10px] sm:text-xs font-medium text-slate-500 ml-0.5">/{achievements.length}</span>
                  </dd>
                  <dd className="mt-0.5 text-[10px] font-medium text-slate-400/90 truncate max-w-full">Troféus</dd>
                </div>
              </dl>

              {/* Barra fina de evolução do nível */}
              <div className="border-t border-white/[0.07] bg-white/[0.015] px-3 py-2 sm:px-4 sm:py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-400 tabular-nums">
                  <span>
                    Progresso p/ <strong className="font-semibold text-slate-200">Nível {levelProgress.level + 1}</strong>
                  </span>
                  <span>
                    {(levelProgress.xpInLevel || 0).toLocaleString('pt-BR')} /{' '}
                    {(levelProgress.xpNextLevel || 0).toLocaleString('pt-BR')} XP
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={xpPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Progresso para o nível ${levelProgress.level + 1}`}
                  className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-400/90 via-cyan-400/90 to-emerald-400/85 transition-all duration-500"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Atividade Recente e Conquistas */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
          <div className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-400/30 text-violet-300 flex items-center justify-center">
                  <Swords size={18} aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-white play-display">Últimas Partidas e Treinos</h2>
                  <p className="text-xs text-slate-400">Histórico recente de atividade</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Link
                  href={withAlunoParam('/impacto-play/historico')}
                  className="text-xs font-bold text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1"
                >
                  Histórico <ChevronRight size={14} aria-hidden="true" />
                </Link>
                <Link
                  href={withAlunoParam('/impacto-play/duelos')}
                  className="text-xs font-bold text-violet-300 hover:text-violet-200 inline-flex items-center gap-1"
                >
                  Duelos <ChevronRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </div>

            {recentDuels.length === 0 ? (
              <div className="flex-1 rounded-2xl play-subcard p-8 flex flex-col items-center justify-center text-center gap-3">
                <div className="w-14 h-14 rounded-2xl bg-violet-500/15 border border-violet-400/25 flex items-center justify-center text-2xl">
                  🎮
                </div>
                <div className="space-y-1 max-w-sm">
                  <h3 className="text-sm font-extrabold text-white">Nenhuma partida registrada ainda</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Quando {profile.display_name.split(' ')[0]} participar de um Treino Solo, Duelo ou Arena Kahoot em sala, os resultados e taxas de acerto aparecerão aqui.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentDuels.slice(0, 5).map((d: any) => {
                  const themeObj = PLAY_THEMES.find(t => t.id === d.theme)
                  return (
                    <div
                      key={d.id}
                      className="flex items-center justify-between p-4 rounded-2xl play-subcard hover:border-violet-400/35 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-white truncate">
                          {d.mode === 'solo'
                            ? 'Treino Solo Adaptativo'
                            : `Duelo vs ${d.challenger_id === actor.playerId ? d.challenged_name : d.challenger_name}`}
                        </div>
                        <div className="text-xs text-slate-300 mt-0.5">
                          Tema: {themeObj?.label || d.theme} • {d.question_count} questões
                        </div>
                      </div>
                      <span className="text-xs font-black px-3 py-1.5 rounded-xl bg-violet-500/20 border border-violet-400/30 text-violet-200 shrink-0 tabular-nums">
                        {d.challenger_id === actor.playerId ? d.challenger_score : d.challenged_score}/{d.question_count} acertos
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4 sm:space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-300 flex items-center justify-center">
                  <Trophy size={18} aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-white play-display">Conquistas Recentes</h2>
                  <p className="text-xs text-slate-400">
                    {unlockedCount} de {achievements.length} troféus conquistados
                  </p>
                </div>
              </div>
              <Link
                href={withAlunoParam('/impacto-play/missoes')}
                className="text-xs font-bold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1"
              >
                Ver todas <ChevronRight size={14} aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              {sortedAchievements.slice(0, 6).map((a: any) => (
                <div
                  key={a.id}
                  className={`p-3 sm:p-4 rounded-2xl border flex items-start gap-3 transition-all ${
                    a.unlocked
                      ? 'bg-gradient-to-br from-amber-500/18 to-orange-500/8 border-amber-400/45 shadow-lg shadow-amber-950/20'
                      : 'play-subcard opacity-75'
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl bg-black/25 flex items-center justify-center text-2xl shrink-0">
                    {a.icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="text-xs font-black text-white truncate">{a.title}</div>
                      {a.unlocked && <CheckCircle2 size={14} className="text-emerald-400 shrink-0" aria-hidden="true" />}
                    </div>
                    <p className="text-[11px] text-slate-300 leading-snug mt-1 line-clamp-2">{a.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Impacto - Geo · Acompanhamento Geográfico (Visão Família) */}
        <section
          aria-label="Acompanhamento geográfico no Impacto - Geo"
          className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-cyan-400/25 bg-gradient-to-br from-cyan-950/35 via-slate-950/75 to-slate-950/85 relative overflow-hidden"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/60 to-transparent"
          />
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/18 border border-cyan-400/35 text-cyan-200 flex items-center justify-center shrink-0">
                <Globe size={19} aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-black text-white play-display">
                    Impacto - Geo · Acompanhamento Geográfico
                  </h2>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-[10px] font-black uppercase tracking-wider text-cyan-200">
                    {String(geoguessStats?.explorerTitle || 'Explorador')}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Evolução de {firstName} pelo globo, países carimbados, precisão e relatório de expedições.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
              <div className="grid grid-cols-4 gap-2 sm:gap-2.5 text-center">
                <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] px-2.5 py-2 min-w-[64px]">
                  <div className="text-[10px] font-semibold text-slate-400">Países</div>
                  <div className="text-sm font-black text-cyan-200 tabular-nums">
                    {Number(geoguessStats?.countriesCount || 0)}
                  </div>
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] px-2.5 py-2 min-w-[64px]">
                  <div className="text-[10px] font-semibold text-slate-400">Partidas</div>
                  <div className="text-sm font-black text-white tabular-nums">
                    {Number(geoguessStats?.matchesPlayed || 0)}
                  </div>
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] px-2.5 py-2 min-w-[64px]">
                  <div className="text-[10px] font-semibold text-slate-400">Vitórias</div>
                  <div className="text-sm font-black text-emerald-300 tabular-nums">
                    {Number(geoguessStats?.wins || 0)}
                  </div>
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] px-2.5 py-2 min-w-[74px]">
                  <div className="text-[10px] font-semibold text-slate-400">Geo XP</div>
                  <div className="text-sm font-black text-amber-200 tabular-nums">
                    {Number(geoguessStats?.geoXp || 0).toLocaleString('pt-BR')}
                  </div>
                </div>
              </div>

              <Link
                href={withAlunoParam('/impacto-play/geo')}
                onClick={() => playSfx.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/40 px-3.5 py-2.5 text-xs font-black text-cyan-100 whitespace-nowrap transition"
              >
                Ver Passaporte &amp; Relatório Geo <ChevronRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* Missões do Período na Visão Família */}
        {(() => {
          const getMissionMetrics = (m: any) => {
            const st = getMissionProgressState(m)
            return {
              target: st.target,
              current: st.current,
              isClaimed: st.claimed,
              isDone: st.completed,
              isClaimable: st.claimable,
              pct: st.pct,
            }
          }

          const completedMissionsCount = missions.filter((m: any) => getMissionMetrics(m).isDone).length
          const claimableMissionsCount = missions.filter((m: any) => getMissionMetrics(m).isClaimable).length
          const claimedMissionsCount = missions.filter((m: any) => getMissionMetrics(m).isClaimed).length

          const sortedFamilyMissions = [...missions].sort((a: any, b: any) => {
            const ma = getMissionMetrics(a)
            const mb = getMissionMetrics(b)
            const rankA = ma.isClaimable ? 0 : ma.isClaimed ? 1 : 2
            const rankB = mb.isClaimable ? 0 : mb.isClaimed ? 1 : 2
            if (rankA !== rankB) return rankA - rankB
            return mb.pct - ma.pct
          })

          return (
            <div className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
                    <Target size={18} aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-lg font-black text-white play-display">Missões do Período</h2>
                    <p className="text-xs text-slate-400">
                      {completedMissionsCount} de {missions.length} concluídas
                      {claimedMissionsCount > 0 ? ` • ${claimedMissionsCount} resgatada${claimedMissionsCount === 1 ? '' : 's'}` : ''}
                      {claimableMissionsCount > 0 ? ` • ${claimableMissionsCount} pronta${claimableMissionsCount === 1 ? '' : 's'} para o aluno resgatar` : ''}
                    </p>
                  </div>
                </div>
                <Link
                  href={`/impacto-play/missoes?alunoId=${encodeURIComponent(actor.playerId)}`}
                  className="text-xs font-bold text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1"
                >
                  Ver missões <ChevronRight size={14} aria-hidden="true" />
                </Link>
              </div>

              {sortedFamilyMissions.length === 0 ? (
                <div className="rounded-2xl play-subcard p-6 text-center text-xs text-slate-300">
                  Nenhuma missão ativa no momento.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                  {sortedFamilyMissions.slice(0, 4).map((m: any) => {
                    const { target, current, isClaimed, isClaimable, pct } = getMissionMetrics(m)
                    return (
                      <div
                        key={m.id}
                        className={`p-3.5 rounded-2xl border flex flex-col justify-between gap-2.5 ${
                          isClaimable
                            ? 'bg-emerald-500/15 border-emerald-400/45'
                            : isClaimed
                              ? 'play-subcard border-emerald-400/25'
                              : 'play-subcard'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">
                              {m.type === 'daily' ? 'Diária' : m.type === 'weekly' ? 'Semanal' : 'Épica'}
                            </span>
                            {isClaimed ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-300">
                                <CheckCircle2 size={11} aria-hidden="true" /> Feita
                              </span>
                            ) : isClaimable ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-black text-cyan-200">
                                <Gift size={11} aria-hidden="true" /> Pronta
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold text-slate-300 tabular-nums">
                                {current}/{target}
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-black text-white leading-snug">{m.title}</div>
                          <p className="text-[11px] text-slate-300 leading-snug line-clamp-2">{m.description}</p>
                        </div>
                        <div className="space-y-1">
                          <div className="h-1.5 w-full rounded-full bg-slate-950/85 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isClaimed || isClaimable
                                  ? 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                                  : 'bg-gradient-to-r from-violet-500 to-fuchsia-400'
                              }`}
                              style={{ width: `${Math.max(pct > 0 ? 5 : 0, pct)}%` }}
                            />
                          </div>
                          <div className="text-[10px] font-bold text-slate-300 tabular-nums text-right">
                            {current}/{target}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })()}

        <TiersAndLevelsModal
          open={showTiersModal}
          wins={getTotalCompetitiveWins(profile.duel_wins, snakeStats?.wins)}
          quizWins={profile.duel_wins || 0}
          snakeWins={snakeStats?.wins || 0}
          xp={profile.xp || 0}
          level={levelProgress.level}
          streak={profile.streak || 0}
          rewardsInfo={playConfigSummary?.rewardsInfo}
          onClose={() => setShowTiersModal(false)}
        />
      </div>
    )
  }

  // ──────────────────────────────────────────────────────────────────────────
  // VISÃO DO PROFESSOR / STAFF
  // ──────────────────────────────────────────────────────────────────────────
  if (isStaff) {
    const openQuizCount = openRooms.length
    const openSnakeCount = openSnakeRooms.length
    const openGeoCount = openGeoGuessRooms.length
    const activeQuestionsCount = Number(staffStats?.activeQuestionsCount || 0)

    return (
      <div className="space-y-5">
        <div className="play-card rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 border border-white/12 relative overflow-hidden flex flex-wrap items-center justify-between gap-3">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent"
          />
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3 py-1 text-[11px] font-black text-emerald-200 whitespace-nowrap">
              <Gamepad2 size={13} aria-hidden="true" />
              <span>Hub dos Jogos</span>
            </span>
            <span className="text-xs font-bold text-slate-300">
              Escolha um jogo para gerenciar ou projetar em sala de aula.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/impacto-play/banco"
              onClick={() => playSfx.click()}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-violet-500/16 hover:bg-violet-500/26 border border-violet-400/35 px-3.5 py-2 text-xs font-black text-violet-100 transition whitespace-nowrap focus-visible:outline-2 focus-visible:outline-violet-300 focus-visible:outline-offset-2"
            >
              <Library size={13} aria-hidden="true" />
              <span>Banco de Questões</span>
            </Link>
            <Link
              href="/impacto-play/geo/admin"
              onClick={() => playSfx.click()}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/16 hover:bg-cyan-500/26 border border-cyan-400/35 px-3.5 py-2 text-xs font-black text-cyan-100 transition whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2"
            >
              <Globe size={13} aria-hidden="true" />
              <span>Destinos Geo</span>
            </Link>
            {isAdmin && (
              <Link
                href="/impacto-play/configuracoes"
                onClick={() => playSfx.click()}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-amber-500/16 hover:bg-amber-500/26 border border-amber-400/35 px-3.5 py-2 text-xs font-black text-amber-100 transition whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-300 focus-visible:outline-offset-2"
              >
                <Settings size={13} aria-hidden="true" />
                <span>Configurações</span>
              </Link>
            )}
          </div>
        </div>

        {/* Portais dos Jogos no Hub Docente */}
        <section aria-label="Jogos disponíveis" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Impacto - Quiz */}
          <article className="group relative isolate play-card rounded-3xl p-5 border border-violet-400/35 hover:border-violet-300/75 bg-gradient-to-br from-violet-600/20 via-indigo-950/45 to-slate-950 flex flex-col justify-between gap-4 overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_42px_-16px_rgba(139,92,246,0.48)] has-[a.play-portal-primary-link:focus-visible]:outline-2 has-[a.play-portal-primary-link:focus-visible]:outline-violet-300 has-[a.play-portal-primary-link:focus-visible]:outline-offset-2">
            <div
              aria-hidden="true"
              className="-z-10 pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-300/55 to-transparent"
            />
            <div
              aria-hidden="true"
              className="-z-10 pointer-events-none absolute -top-14 -right-14 w-44 h-44 rounded-full bg-violet-500/20 blur-3xl group-hover:bg-violet-400/30 transition-colors"
            />

            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="inline-flex items-center min-w-0 truncate whitespace-nowrap rounded-full bg-violet-500/20 border border-violet-400/40 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-violet-200">
                  Arena &amp; Conhecimento
                </span>
                {openQuizCount > 0 ? (
                  <span className="inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap rounded-full bg-emerald-500/20 border border-emerald-400/45 px-2.5 py-0.5 text-[10px] font-black text-emerald-200 tabular-nums">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                    {openQuizCount} {openQuizCount === 1 ? 'sala' : 'salas'}
                  </span>
                ) : activeQuestionsCount > 0 ? (
                  <span className="inline-flex items-center shrink-0 whitespace-nowrap rounded-full bg-white/[0.06] border border-white/15 px-2.5 py-0.5 text-[10px] font-black text-slate-200 tabular-nums">
                    {activeQuestionsCount.toLocaleString('pt-BR')} questões
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-3.5 min-w-0">
                <QuizGameIcon size="md" />
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-black text-white play-display leading-tight truncate">
                    <Link
                      href="/impacto-play/quiz"
                      onClick={() => playSfx.click()}
                      className="play-portal-primary-link after:content-[''] after:absolute after:inset-0 after:z-[1] focus-visible:outline-none"
                    >
                      Impacto - Quiz
                    </Link>
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed line-clamp-2 mt-1">
                    Arena Kahoot ao vivo, salas por PIN e banco pedagógico com IA.
                  </p>
                </div>
              </div>
            </div>

            <footer className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
              <Link
                href="/impacto-play/professor"
                onClick={() => playSfx.click()}
                className="relative z-[2] inline-flex items-center gap-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.13] border border-white/12 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:text-white transition whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
              >
                Criar Arena
              </Link>
              <span
                aria-hidden="true"
                className="pointer-events-none inline-flex items-center gap-1 rounded-xl bg-violet-500/25 border border-violet-400/45 px-3 py-1.5 text-xs font-black text-violet-100 shrink-0 group-hover:bg-violet-500/38 transition"
              >
                Abrir
                <ChevronRight size={14} className="transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </footer>
          </article>

          {/* IMPACTO - Snake */}
          <article
            className={`group relative isolate play-card rounded-3xl p-5 border flex flex-col justify-between gap-4 overflow-hidden transition-all duration-200 has-[a.play-portal-primary-link:focus-visible]:outline-2 has-[a.play-portal-primary-link:focus-visible]:outline-emerald-300 has-[a.play-portal-primary-link:focus-visible]:outline-offset-2 ${
              snakeEnabled
                ? 'border-emerald-400/35 hover:border-emerald-300/80 bg-gradient-to-br from-emerald-500/20 via-cyan-950/40 to-slate-950 hover:-translate-y-0.5 hover:shadow-[0_18px_42px_-16px_rgba(16,185,129,0.45)]'
                : 'border-white/15 bg-slate-950/75 opacity-80'
            }`}
          >
            <div
              aria-hidden="true"
              className="-z-10 pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/55 to-transparent"
            />
            <div
              aria-hidden="true"
              className="-z-10 pointer-events-none absolute -top-14 -right-14 w-44 h-44 rounded-full bg-emerald-500/20 blur-3xl group-hover:bg-cyan-400/28 transition-colors"
            />

            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="inline-flex items-center min-w-0 truncate whitespace-nowrap rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-200">
                  Lousa &amp; Arcade
                </span>
                {!snakeEnabled ? (
                  <span className="inline-flex items-center shrink-0 whitespace-nowrap rounded-full bg-rose-500/20 border border-rose-400/45 px-2.5 py-0.5 text-[10px] font-black text-rose-200">
                    Pausado
                  </span>
                ) : openSnakeCount > 0 ? (
                  <span className="inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap rounded-full bg-emerald-500/20 border border-emerald-400/45 px-2.5 py-0.5 text-[10px] font-black text-emerald-200 tabular-nums">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                    {openSnakeCount} {openSnakeCount === 1 ? 'sala' : 'salas'}
                  </span>
                ) : (
                  <span className="inline-flex items-center shrink-0 whitespace-nowrap rounded-full bg-cyan-500/18 border border-cyan-400/35 px-2.5 py-0.5 text-[10px] font-black text-cyan-200 tabular-nums">
                    {snakeModesCount} {snakeModesCount === 1 ? 'modo' : 'modos'}
                    {snakePowersCount > 0
                      ? ` · ${snakePowersCount} ${snakePowersCount === 1 ? 'poder' : 'poderes'}`
                      : ''}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3.5 min-w-0">
                <SnakeGameIcon size="md" />
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-black text-white play-display leading-tight truncate">
                    <Link
                      href="/impacto-play/snake"
                      onClick={() => playSfx.click()}
                      className="play-portal-primary-link after:content-[''] after:absolute after:inset-0 after:z-[1] focus-visible:outline-none"
                    >
                      IMPACTO - Snake
                    </Link>
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed line-clamp-2 mt-1">
                    Salas arcade na lousa em tempo real com modos cooperativos e poderes.
                  </p>
                </div>
              </div>
            </div>

            <footer className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
              <Link
                href="/impacto-play/snake?tab=salas"
                onClick={() => playSfx.click()}
                className="relative z-[2] inline-flex items-center gap-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.13] border border-white/12 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:text-white transition whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
              >
                Salas ao Vivo
              </Link>
              <span
                aria-hidden="true"
                className="pointer-events-none inline-flex items-center gap-1 rounded-xl bg-emerald-500/25 border border-emerald-400/45 px-3 py-1.5 text-xs font-black text-emerald-100 shrink-0 group-hover:bg-emerald-500/38 transition"
              >
                Abrir
                <ChevronRight size={14} className="transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </footer>
          </article>

          {/* Impacto - Geo */}
          <article
            className={`group relative isolate play-card rounded-3xl p-5 border flex flex-col justify-between gap-4 overflow-hidden transition-all duration-200 has-[a.play-portal-primary-link:focus-visible]:outline-2 has-[a.play-portal-primary-link:focus-visible]:outline-cyan-300 has-[a.play-portal-primary-link:focus-visible]:outline-offset-2 ${
              geoguessEnabled
                ? 'border-cyan-400/35 hover:border-cyan-300/80 bg-gradient-to-br from-cyan-500/20 via-sky-950/45 to-slate-950 hover:-translate-y-0.5 hover:shadow-[0_18px_42px_-16px_rgba(6,182,212,0.48)]'
                : 'border-white/15 bg-slate-950/75 opacity-80'
            }`}
          >
            <div
              aria-hidden="true"
              className="-z-10 pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/60 to-transparent"
            />
            <div
              aria-hidden="true"
              className="-z-10 pointer-events-none absolute -top-14 -right-14 w-44 h-44 rounded-full bg-cyan-500/20 blur-3xl group-hover:bg-amber-400/25 transition-colors"
            />

            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="inline-flex items-center min-w-0 truncate whitespace-nowrap rounded-full bg-cyan-500/20 border border-cyan-400/45 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-cyan-200">
                  Exploração 3D
                </span>
                {!geoguessEnabled ? (
                  <span className="inline-flex items-center shrink-0 whitespace-nowrap rounded-full bg-rose-500/20 border border-rose-400/45 px-2.5 py-0.5 text-[10px] font-black text-rose-200">
                    Pausado
                  </span>
                ) : openGeoCount > 0 ? (
                  <span className="inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap rounded-full bg-emerald-500/20 border border-emerald-400/45 px-2.5 py-0.5 text-[10px] font-black text-emerald-200 tabular-nums">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                    {openGeoCount} {openGeoCount === 1 ? 'sala' : 'salas'}
                  </span>
                ) : (
                  <span className="inline-flex items-center shrink-0 whitespace-nowrap rounded-full bg-amber-500/18 border border-amber-400/35 px-2.5 py-0.5 text-[10px] font-black text-amber-200 tabular-nums">
                    {geoguessModesCount} {geoguessModesCount === 1 ? 'modo' : 'modos'}
                    {geoguessPowersCount > 0
                      ? ` · ${geoguessPowersCount} ${geoguessPowersCount === 1 ? 'poder' : 'poderes'}`
                      : ''}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3.5 min-w-0">
                <GeoGuessGameIcon size="md" />
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-black text-white play-display leading-tight truncate">
                    <Link
                      href="/impacto-play/geo"
                      onClick={() => playSfx.click()}
                      className="play-portal-primary-link after:content-[''] after:absolute after:inset-0 after:z-[1] focus-visible:outline-none"
                    >
                      Impacto - Geo
                    </Link>
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed line-clamp-2 mt-1">
                    Globo 3D, destinos reais verificados, torneios interclasses e curadoria IA.
                  </p>
                </div>
              </div>
            </div>

            <footer className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
              <Link
                href="/impacto-play/geo/admin"
                onClick={() => playSfx.click()}
                className="relative z-[2] inline-flex items-center gap-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.13] border border-white/12 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:text-white transition whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white/70 focus-visible:outline-offset-2"
              >
                Destinos &amp; IA
              </Link>
              <span
                aria-hidden="true"
                className="pointer-events-none inline-flex items-center gap-1 rounded-xl bg-cyan-500/25 border border-cyan-400/45 px-3 py-1.5 text-xs font-black text-cyan-100 shrink-0 group-hover:bg-cyan-500/38 transition"
              >
                Abrir
                <ChevronRight size={14} className="transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </footer>
          </article>
        </section>

        <TeacherDashboardHub
          actor={actor}
          isAdmin={isAdmin}
          playConfigSummary={playConfigSummary}
          staffStats={staffStats}
          initialRooms={openRooms}
          onReloadHub={() => loadData({ silent: true })}
        />
      </div>
    )
  }

  // ──────────────────────────────────────────────────────────────────────────
  // VISÃO PRINCIPAL DO ALUNO (HUB MULTI-JOGOS LIMPO — SEM MISTURAR OS JOGOS)
  // ──────────────────────────────────────────────────────────────────────────
  const sidebarCounts = data.sidebarCounts
  const openRoomsCount =
    typeof sidebarCounts?.openRoomsCount === 'number' ? sidebarCounts.openRoomsCount : openRooms.length
  const activeEvent = playConfigSummary?.event?.active ? playConfigSummary.event : null
  const turmaDisplay = formatTurmaSerie(actor.turma || profile.turma, actor.serie || profile.serie)

  return (
    <>
      <MultiGameHubView
        profile={profile}
        levelProgress={levelProgress}
        tierInfo={tierInfo}
        turmaDisplay={turmaDisplay}
        missions={missions}
        achievements={achievements}
        snakeStats={snakeStats}
        geoguessStats={geoguessStats}
        quizStats={quizStats}
        snakeCosmetics={snakeCosmetics}
        unlockedSnakeCosmeticsCount={
          Array.isArray(snakeUnlockedCosmetics) && snakeUnlockedCosmetics.length > 0
            ? snakeUnlockedCosmetics.length
            : 6
        }
        openQuizRoomsCount={openRoomsCount}
        snakeEnabled={snakeEnabled}
        geoguessEnabled={geoguessEnabled}
        openGeoGuessRoomsCount={Array.isArray(openGeoGuessRooms) ? openGeoGuessRooms.length : 0}
        snakeModesCount={snakeModesCount}
        snakePowersCount={snakePowersCount}
        geoguessModesCount={geoguessModesCount}
        geoguessPowersCount={geoguessPowersCount}
        activeEvent={activeEvent}
        claimingMissionId={claimingMissionId}
        claimingAllMissions={claimingAllMissions}
        onClaimMission={id => void handleClaimMission(id)}
        onClaimAllMissions={() => void handleClaimAllMissions()}
        onOpenTiersModal={() => setShowTiersModal(true)}
        withAlunoParam={withAlunoParam}
      />

      <TiersAndLevelsModal
        open={showTiersModal}
        wins={getTotalCompetitiveWins(profile.duel_wins, snakeStats?.wins)}
        quizWins={profile.duel_wins || 0}
        snakeWins={snakeStats?.wins || 0}
        xp={profile.xp || 0}
        level={levelProgress.level}
        streak={profile.streak || 0}
        rewardsInfo={playConfigSummary?.rewardsInfo}
        onClose={() => setShowTiersModal(false)}
      />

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
    </>
  )
}

export default function ImpactoPlayHubPage() {
  return (
    <Suspense fallback={<HubSkeleton />}>
      <ImpactoPlayHubInner />
    </Suspense>
  )
}
