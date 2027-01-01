'use client'

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { TiersAndLevelsModal } from '@/components/impacto-play/TiersAndLevelsModal'
import { getTotalCompetitiveWins } from '@/lib/impacto-play/types'
import { HubSkeleton } from '@/components/impacto-play/hub/HubSkeleton'
import { StudentHubHero } from '@/components/impacto-play/hub/StudentHubHero'
import { HubActivityPanels } from '@/components/impacto-play/hub/HubActivityPanels'
import { TeacherDashboardHub } from '@/components/impacto-play/hub/TeacherDashboardHub'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import {
  notifyPlayHudRefresh,
  triggerLevelUpCinematic,
  useImpactoPlayRefresh,
  type LevelUpCelebrationPayload,
} from '@/lib/impacto-play/hudEvents'
import {
  GUARDIAN_MODE_CHANGE_EVENT,
  usePlayContextParams,
  type GuardianModeChangeDetail,
} from '@/lib/impacto-play/guardianModeClient'
import {
  RewardAchievementCinematic,
  type CelebratedAchievement,
  type RewardCelebrationPayload,
} from '@/components/impacto-play/RewardAchievementCinematic'

function ImpactoQuizPortalInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { alunoId: ctxAlunoId, withPlayContext } = usePlayContextParams()
  const requestedAlunoId = searchParams?.get('alunoId') || ctxAlunoId || ''

  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [pinInput, setPinInput] = useState('')
  const [joiningPin, setJoiningPin] = useState(false)
  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null)
  const [claimingMissionId, setClaimingMissionId] = useState<string | null>(null)
  const [showTiersModal, setShowTiersModal] = useState(false)
  const [celebration, setCelebration] = useState<RewardCelebrationPayload | null>(null)
  const activeClaimTokenRef = useRef(0)
  const pendingLevelUpRef = useRef<{
    levelUp: LevelUpCelebrationPayload
    achievements: CelebratedAchievement[]
  } | null>(null)

  const withAlunoParam = useCallback(
    (href: string) => withPlayContext(href, requestedAlunoId),
    [withPlayContext, requestedAlunoId]
  )

  const loadData = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoading(true)
      try {
        const url = withPlayContext('/api/impacto-play/me', requestedAlunoId)
        const res = await apiFetch(url, { cache: 'no-store' })
        if (!res.ok) throw new Error('Falha ao carregar Impacto - Quiz')
        const json = await res.json()
        setData(json)
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao carregar Impacto - Quiz.')
      } finally {
        setLoading(false)
      }
    },
    [requestedAlunoId, withPlayContext]
  )

  useEffect(() => {
    void loadData()
    const onChange = (_ev: Event) => void loadData({ silent: true })
    window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, onChange)
    return () => window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, onChange)
  }, [loadData])

  useImpactoPlayRefresh(() => {
    void loadData({ silent: true })
  })

  const handleJoinByPin = async (cleanCode: string) => {
    if (data?.actor?.isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível entrar em salas pela conta do aluno.')
      return
    }
    setJoiningPin(true)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleanCode }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Sala não encontrada')
      playSfx.power()
      router.push(withAlunoParam(`/impacto-play/arena/${json.room.id}`))
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível entrar na sala.')
    } finally {
      setJoiningPin(false)
    }
  }

  const handleJoinRoom = async (roomId: string) => {
    setJoiningRoomId(roomId)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Sala indisponível')
      playSfx.power()
      router.push(withAlunoParam(`/impacto-play/arena/${json.room.id}`))
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao entrar na sala.')
    } finally {
      setJoiningRoomId(null)
    }
  }

  const handleClaimMission = async (missionId: string) => {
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
      const prof = json.profile || data?.profile
      if (json.leveledUp && json.newLevel) {
        pendingLevelUpRef.current = {
          levelUp: {
            playerId: prof?.player_id,
            oldLevel: Number(json.oldLevel || 1),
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
      void loadData({ silent: true })
    } catch (err: any) {
      if (activeClaimTokenRef.current === claimToken) {
        setCelebration(null)
      }
      toast.error(err?.message || 'Não foi possível resgatar a missão.')
    } finally {
      setClaimingMissionId(null)
    }
  }

  if (loading || !data) {
    return <HubSkeleton />
  }

  if (data.actor?.isStaff) {
    const isAdmin = data.actor?.actorRole === 'admin' || Boolean(data.playConfigSummary?.isAdmin)
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/impacto-play"
            className="inline-flex items-center gap-2 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/12 px-3.5 py-2 text-xs font-black text-slate-200 transition"
          >
            <ArrowLeft size={15} aria-hidden="true" /> Voltar ao Hub dos Jogos
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/20 border border-violet-400/40 px-3 py-1 text-xs font-black text-violet-200">
            <Sparkles size={13} aria-hidden="true" /> IMPACTO - Quiz (Visão Docente)
          </span>
        </div>

        <TeacherDashboardHub
          actor={data.actor}
          isAdmin={isAdmin}
          playConfigSummary={data.playConfigSummary}
          staffStats={data.staffStats}
          initialRooms={data.openRooms || []}
          onReloadHub={() => loadData({ silent: true })}
        />
      </div>
    )
  }

  if (data.actor?.isGuardianReadOnly || !data.profile) {
    return (
      <div className="play-card rounded-3xl p-8 max-w-lg mx-auto text-center space-y-4 my-10 border border-white/12">
        <h1 className="text-xl font-black text-white play-display">Modo Família (Somente Leitura)</h1>
        <p className="text-sm text-slate-300">
          Volte ao Hub dos Jogos e ative &ldquo;Jogar com o aluno&rdquo; para entrar no Impacto - Quiz.
        </p>
        <Link
          href={withAlunoParam('/impacto-play')}
          className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-pink-600 px-5 py-2.5 text-xs font-black text-white"
        >
          <ArrowLeft size={15} aria-hidden="true" /> Voltar ao Hub dos Jogos
        </Link>
      </div>
    )
  }

  const {
    actor,
    profile,
    levelProgress,
    playConfigSummary,
    missions = [],
    achievements = [],
    recentDuels = [],
    openRooms = [],
  } = data

  const quizMissions = missions.filter((m: any) => m.game_id !== 'snake' && m.game_id !== 'geoguess')
  const quizAchievements = achievements.filter((a: any) => a.game_id !== 'snake' && a.game_id !== 'geoguess')
  const unlockedCount = quizAchievements.filter((a: any) => a.unlocked).length

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={withAlunoParam('/impacto-play')}
          className="inline-flex items-center gap-2 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/12 px-3.5 py-2 text-xs font-black text-slate-200 transition"
        >
          <ArrowLeft size={15} aria-hidden="true" /> Voltar ao Hub dos Jogos
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/20 border border-violet-400/40 px-3 py-1 text-xs font-black text-violet-200">
          <Sparkles size={13} /> IMPACTO - Quiz (Arena, Solo & Duelos)
        </span>
      </div>

      <StudentHubHero
        profile={profile}
        levelProgress={levelProgress}
        totalWins={getTotalCompetitiveWins(profile.duel_wins, data.snakeStats?.wins, data.geoguessStats?.wins)}
        unlockedAchievementsCount={unlockedCount}
        totalAchievementsCount={quizAchievements.length}
        pinInput={pinInput}
        onPinChange={setPinInput}
        joiningPin={joiningPin}
        onJoinByPin={handleJoinByPin}
        onOpenTiersModal={() => setShowTiersModal(true)}
        withAlunoParam={withAlunoParam}
      />

      <HubActivityPanels
        playerId={actor.playerId}
        missions={quizMissions}
        openRooms={openRooms}
        achievements={quizAchievements}
        recentDuels={recentDuels}
        claimingMissionId={claimingMissionId}
        joiningRoomId={joiningRoomId}
        onClaimMission={handleClaimMission}
        onJoinRoom={handleJoinRoom}
        withAlunoParam={withAlunoParam}
      />

      <TiersAndLevelsModal
        open={showTiersModal}
        wins={getTotalCompetitiveWins(profile.duel_wins, data.snakeStats?.wins, data.geoguessStats?.wins)}
        quizWins={profile.duel_wins || 0}
        snakeWins={data.snakeStats?.wins || 0}
        geoWins={data.geoguessStats?.wins || 0}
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
    </div>
  )
}

export default function ImpactoQuizPortalPage() {
  return (
    <Suspense fallback={<HubSkeleton />}>
      <ImpactoQuizPortalInner />
    </Suspense>
  )
}
