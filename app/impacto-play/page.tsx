'use client'

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronRight,
  Flame,
  Gamepad2,
  Gift,
  Loader2,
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
import { TierBadge } from '@/components/impacto-play/TierBadge'
import { TiersAndLevelsModal } from '@/components/impacto-play/TiersAndLevelsModal'
import { FormattedCounter } from '@/components/impacto-play/ranking/FormattedCounter'
import { HubSkeleton, TeacherHubSkeleton } from '@/components/impacto-play/hub/HubSkeleton'
import { StudentHubHero } from '@/components/impacto-play/hub/StudentHubHero'
import { HubModePortals } from '@/components/impacto-play/hub/HubModePortals'
import { HubActivityPanels } from '@/components/impacto-play/hub/HubActivityPanels'
import { TeacherDashboardHub } from '@/components/impacto-play/hub/TeacherDashboardHub'
import { PLAY_THEMES } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { notifyPlayHudRefresh } from '@/lib/impacto-play/hudEvents'
import { GUARDIAN_MODE_CHANGE_EVENT, setGuardianPlayMode, usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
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
  const [pinInput, setPinInput] = useState('')
  const [joiningPin, setJoiningPin] = useState(false)
  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null)
  const [claimingMissionId, setClaimingMissionId] = useState<string | null>(null)
  const [showTiersModal, setShowTiersModal] = useState(false)
  const [activatingPlayMode, setActivatingPlayMode] = useState(false)
  const [celebration, setCelebration] = useState<RewardCelebrationPayload | null>(null)
  const shownAchievementIdsRef = useRef<Set<string>>(new Set())

  const withAlunoParam = useCallback(
    (href: string) => withPlayContext(href, requestedAlunoId),
    [withPlayContext, requestedAlunoId]
  )

  const loadData = useCallback(
    async (opts?: { alunoOverride?: string; silent?: boolean; skipAchievementCinematic?: boolean }) => {
      if (!opts?.silent) setLoading(true)
      try {
        const targetId = opts?.alunoOverride ?? requestedAlunoId
        const url = withPlayContext('/api/impacto-play/me', targetId)
        const res = await apiFetch(url, { cache: 'no-store' })
        if (!res.ok) throw new Error('Falha ao carregar dados do Impacto Play')
        const json = await res.json()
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
        setLoading(false)
      }
    },
    [requestedAlunoId, withPlayContext]
  )

  useEffect(() => {
    void loadData()
  }, [loadData])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleGuardianModeChange = () => {
      void loadData({ silent: true })
    }
    window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, handleGuardianModeChange)
    return () => window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, handleGuardianModeChange)
  }, [loadData])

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
    if (data?.actor?.isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível entrar em salas pela conta do aluno.')
      return
    }
    setJoiningRoomId(roomId)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Não foi possível entrar na sala.')
      playSfx.power()
      router.push(withAlunoParam(`/impacto-play/arena/${json.room.id}`))
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao entrar na sala.')
    } finally {
      setJoiningRoomId(null)
    }
  }

  const handleClaimMission = async (missionId: string) => {
    if (data?.actor?.isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível resgatar missões pela conta do aluno.')
      return
    }
    const missionSnapshot = (data?.missions || []).find((m: any) => m.id === missionId)
    setClaimingMissionId(missionId)
    playSfx.click()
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

      await loadData({ silent: true, skipAchievementCinematic: true })
      notifyPlayHudRefresh()
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível resgatar a missão.')
    } finally {
      setClaimingMissionId(null)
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
  } = data
  const isGuardian = Boolean(actor?.isGuardianReadOnly)
  const isStaff = Boolean(actor?.isStaff)
  const isAdmin = actor?.actorRole === 'admin' || Boolean(playConfigSummary?.isAdmin)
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
    const turmaDisplay = formatTurmaSerie(actor.turma || profile.turma, actor.serie || profile.serie)
    const firstName = String(profile.display_name || 'Estudante').split(' ')[0]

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
        await loadData({ alunoOverride: targetId, silent: true })
      } catch (err: any) {
        toast.error(err?.message || 'Não foi possível entrar no modo de jogo.')
      } finally {
        setActivatingPlayMode(false)
      }
    }

    return (
      <div className="space-y-4 sm:space-y-6">
        {/* Hero Card Familiar */}
        <header className="play-card rounded-2xl sm:rounded-[2rem] p-4 sm:p-8 relative overflow-hidden border border-white/15">
          <div aria-hidden="true" className="play-arena-grid-bg pointer-events-none absolute inset-0 opacity-30" />
          <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-cyan-500/15 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-violet-600/18 blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col lg:flex-row items-center justify-between gap-6">
            <div className="w-full lg:w-auto flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-left flex-1 min-w-0">
              <AvatarComposer
                avatarUrl={profile.selected_avatar_url}
                backgroundUrl={profile.selected_background_url}
                borderUrl={profile.selected_border_url}
                stickerUrls={profile.equipped_sticker_urls || []}
                size="lg"
                isFloating
                interactiveGlow
              />
              <div className="space-y-2.5 w-full sm:w-auto min-w-0 flex flex-col items-center sm:items-start">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-xs font-extrabold">
                  <Users size={13} aria-hidden="true" /> Acompanhamento Familiar
                </div>
                <h1 className="text-2xl sm:text-3xl font-black text-white play-display leading-tight play-card-title">
                  {profile.display_name}
                </h1>
                <p className="text-sm text-slate-300 font-semibold">{turmaDisplay}</p>
                <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      playSfx.click()
                      setShowTiersModal(true)
                    }}
                    className="cursor-pointer hover:brightness-110 transition-all rounded-xl"
                  >
                    <TierBadge wins={profile.duel_wins || 0} size="sm" />
                  </button>
                  <span className="px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-200 text-xs font-black inline-flex items-center gap-1.5">
                    <Flame size={13} className="text-amber-400" aria-hidden="true" />
                    {formatStreakLabel(profile.streak || 0)}
                  </span>
                </div>
              </div>
            </div>

            {linkedStudents.length > 0 && (
              <div className="w-full lg:w-80 rounded-2xl play-subcard p-4 space-y-2">
                <label htmlFor="hub-guardian-student" className="text-[11px] font-black uppercase tracking-widest text-slate-300 block">
                  Estudante Selecionado
                </label>
                {linkedStudents.length > 1 ? (
                  <select
                    id="hub-guardian-student"
                    value={actor.playerId}
                    onChange={e => router.push(withPlayContext('/impacto-play', e.target.value))}
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm font-bold text-white cursor-pointer focus:outline-none focus:border-violet-400"
                  >
                    {linkedStudents.map((s: any) => (
                      <option key={s.id} value={s.id}>
                        {s.nome}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="rounded-xl bg-slate-900/80 border border-white/15 px-3.5 py-2.5 text-sm font-bold text-white">
                    {profile.display_name}
                  </div>
                )}
                <p className="text-[11px] text-slate-400 leading-snug">
                  Modo família: acompanhe evolução, conquistas e posição no ranking em tempo real.
                </p>
              </div>
            )}
          </div>

          {/* Launch Dock: Jogar com o aluno */}
          <div className="relative z-10 mt-6 pt-5 border-t border-white/12">
            <div className="rounded-2xl border border-violet-400/35 bg-gradient-to-r from-violet-600/18 via-fuchsia-600/12 to-cyan-500/16 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_14px_38px_-18px_rgba(139,92,246,0.55)]">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-500 flex items-center justify-center text-white shadow-lg shadow-violet-600/40 shrink-0">
                  <Gamepad2 size={24} aria-hidden="true" />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base sm:text-lg font-black text-white play-display leading-tight">
                      Jogar junto com {firstName}
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-black uppercase tracking-wider">
                      Visão Completa do Aluno
                    </span>
                  </div>
                  <p className="text-xs sm:text-[13px] text-slate-200/90 leading-relaxed max-w-2xl">
                    Entre na arena como {firstName} para jogar todos os modos juntos, participar de salas ao vivo por PIN, desafiar colegas e personalizar a Capivara.
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-bold text-slate-200">
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-950/60 border border-white/10">⚡ Treino Solo</span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-950/60 border border-white/10">📺 Salas Ao Vivo &amp; PIN</span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-950/60 border border-white/10">⚔️ Duelos 1v1</span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-950/60 border border-white/10">🎭 Capivara &amp; Loja</span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-950/60 border border-white/10">🎯 Missões</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={activatingPlayMode}
                onClick={handleEnterStudentPlayMode}
                className="play-power-sheen min-h-[52px] px-6 sm:px-7 py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-500 hover:brightness-110 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] text-white font-black text-sm sm:text-[15px] inline-flex items-center justify-center gap-2.5 shadow-[0_14px_34px_-10px_rgba(139,92,246,0.7)] hover:shadow-[0_18px_40px_-8px_rgba(34,211,238,0.55)] border border-white/25 transition-all cursor-pointer disabled:opacity-65 shrink-0 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-3"
              >
                {activatingPlayMode ? (
                  <Loader2 size={19} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Gamepad2 size={20} aria-hidden="true" />
                )}
                <span>{activatingPlayMode ? 'Abrindo Arena...' : 'Jogar com o aluno'}</span>
                {!activatingPlayMode && (
                  <>
                    <Sparkles size={16} className="text-amber-200" aria-hidden="true" />
                    <ArrowRight size={17} aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* KPIs Familiares */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <div className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border-t-2 border-t-violet-400/60 space-y-1.5 sm:space-y-3">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-slate-300 leading-tight">Nível Atual</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-violet-500/20 text-violet-300 flex items-center justify-center shrink-0">
                <TrendingUp size={14} className="sm:w-4 sm:h-4" aria-hidden="true" />
              </div>
            </div>
            <div className="text-xl sm:text-3xl font-black text-white play-display">
              Nível <span className="text-violet-300">{levelProgress.level}</span>
            </div>
            <div className="space-y-1">
              <div className="w-full h-1.5 sm:h-2 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-violet-500 to-pink-500 rounded-full transition-all"
                  style={{ width: `${Math.max(4, levelProgress.percentage)}%` }}
                />
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-300 font-medium leading-snug">
                Faltam {xpRemaining.toLocaleString('pt-BR')} XP p/ Nív. {levelProgress.level + 1}
              </p>
            </div>
          </div>

          <div className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border-t-2 border-t-cyan-400/60 space-y-1.5 sm:space-y-3">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-slate-300 leading-tight">XP Acumulado</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-cyan-500/20 text-cyan-300 flex items-center justify-center shrink-0">
                <Zap size={14} className="sm:w-4 sm:h-4" aria-hidden="true" />
              </div>
            </div>
            <div className="text-xl sm:text-3xl font-black text-cyan-300 play-display">
              <FormattedCounter value={profile.xp || 0} />
            </div>
            <p className="text-[10px] sm:text-[11px] text-slate-300 font-medium leading-snug">
              Saldo: <strong className="text-amber-300">{(profile.coins || 0).toLocaleString('pt-BR')} moedas</strong>
            </p>
          </div>

          <div className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border-t-2 border-t-emerald-400/60 space-y-1.5 sm:space-y-3">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-slate-300 leading-tight">Vitórias</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                <Swords size={14} className="sm:w-4 sm:h-4" aria-hidden="true" />
              </div>
            </div>
            <div className="text-xl sm:text-3xl font-black text-emerald-300 play-display">
              <FormattedCounter value={profile.duel_wins || 0} />
            </div>
            <p className="text-[10px] sm:text-[11px] text-slate-300 font-medium leading-snug">
              {profile.duels_played || 0} {profile.duels_played === 1 ? 'partida' : 'partidas'}
            </p>
          </div>

          <div className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border-t-2 border-t-amber-400/60 space-y-1.5 sm:space-y-3">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-slate-300 leading-tight">Conquistas</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
                <Award size={14} className="sm:w-4 sm:h-4" aria-hidden="true" />
              </div>
            </div>
            <div className="text-xl sm:text-3xl font-black text-amber-300 play-display tabular-nums">
              {unlockedCount}
              <span className="text-sm sm:text-lg text-slate-400 font-bold">/{achievements.length}</span>
            </div>
            <p className="text-[10px] sm:text-[11px] text-slate-300 font-medium leading-snug">Troféus desbloqueados</p>
          </div>
        </div>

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

        {/* Missões do Período na Visão Família */}
        {(() => {
          const getMissionMetrics = (m: any) => {
            const target = Math.max(1, Number(m.target_count || 1))
            const current = Math.min(Number(m.current_count || 0), target)
            const isClaimed = Boolean(m.claimed_at)
            const isDone = Boolean(m.completed_at) || current >= target
            const isClaimable = isDone && !isClaimed
            return { target, current, isClaimed, isDone, isClaimable, pct: Math.min(100, Math.round((current / target) * 100)) }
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
          wins={profile.duel_wins || 0}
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
    return (
      <TeacherDashboardHub
        actor={actor}
        isAdmin={isAdmin}
        playConfigSummary={playConfigSummary}
        staffStats={staffStats}
        initialRooms={openRooms}
        onReloadHub={() => loadData({ silent: true })}
      />
    )
  }

  // ──────────────────────────────────────────────────────────────────────────
  // VISÃO PRINCIPAL DO ALUNO (ARENA GAMER)
  // ──────────────────────────────────────────────────────────────────────────
  const sidebarCounts = data.sidebarCounts
  const pendingDuelsCount =
    typeof sidebarCounts?.pendingDuelsCount === 'number'
      ? sidebarCounts.pendingDuelsCount
      : recentDuels.filter(
          (d: any) =>
            d.mode === 'challenge' &&
            !['completed', 'declined', 'expired', 'cancelled'].includes(d.status) &&
            (d.challenger_id === actor.playerId ? !d.challenger_turn_completed : d.challenged_id === actor.playerId ? !d.challenged_turn_completed : false)
        ).length
  const claimableMissionsCount =
    typeof sidebarCounts?.claimableMissionsCount === 'number'
      ? sidebarCounts.claimableMissionsCount
      : missions.filter(
          (m: any) =>
            (Boolean(m.completed_at) || (m.current_count || 0) >= (m.target_count || 1)) &&
            !m.claimed_at
        ).length
  const openRoomsCount =
    typeof sidebarCounts?.openRoomsCount === 'number' ? sidebarCounts.openRoomsCount : openRooms.length
  const activeEvent = playConfigSummary?.event?.active ? playConfigSummary.event : null

  return (
    <div className="space-y-5 sm:space-y-6">
      {activeEvent && (
        <div className="play-card rounded-2xl px-5 py-3 border border-amber-400/50 bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-violet-500/15 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles size={18} className="text-amber-300 shrink-0" />
            <span className="text-xs sm:text-sm font-black text-white truncate">
              Evento Ativo: <span className="text-amber-200">{activeEvent.name}</span>
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs font-black whitespace-nowrap shrink-0">
            {activeEvent.xpBonusPct !== 0 && (
              <span className="px-2.5 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200">
                {activeEvent.xpBonusPct > 0 ? `+${activeEvent.xpBonusPct}%` : `${activeEvent.xpBonusPct}%`} XP
              </span>
            )}
            {activeEvent.coinsBonusPct !== 0 && (
              <span className="px-2.5 py-1 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200">
                {activeEvent.coinsBonusPct > 0 ? `+${activeEvent.coinsBonusPct}%` : `${activeEvent.coinsBonusPct}%`} Moedas
              </span>
            )}
          </div>
        </div>
      )}

      <StudentHubHero
        profile={profile}
        levelProgress={levelProgress}
        unlockedAchievementsCount={unlockedCount}
        totalAchievementsCount={achievements.length}
        pinInput={pinInput}
        onPinChange={setPinInput}
        joiningPin={joiningPin}
        onJoinByPin={handleJoinByPin}
        onOpenTiersModal={() => setShowTiersModal(true)}
        withAlunoParam={withAlunoParam}
      />

      <HubModePortals
        openRoomsCount={openRoomsCount}
        pendingDuelsCount={pendingDuelsCount}
        coins={Number(profile.coins || 0)}
        tierName={tierInfo?.tier?.name || 'Bronze'}
        tierEmoji={tierInfo?.tier?.emoji || '🥉'}
        claimableMissionsCount={claimableMissionsCount}
        unlockedAchievementsCount={unlockedCount}
        totalAchievementsCount={achievements.length}
        withAlunoParam={withAlunoParam}
      />

      <HubActivityPanels
        playerId={actor.playerId}
        missions={missions}
        openRooms={openRooms}
        achievements={achievements}
        recentDuels={recentDuels}
        claimingMissionId={claimingMissionId}
        joiningRoomId={joiningRoomId}
        onClaimMission={handleClaimMission}
        onJoinRoom={handleJoinRoom}
        withAlunoParam={withAlunoParam}
      />

      <TiersAndLevelsModal
        open={showTiersModal}
        wins={profile.duel_wins || 0}
        xp={profile.xp || 0}
        level={levelProgress.level}
        streak={profile.streak || 0}
        rewardsInfo={playConfigSummary?.rewardsInfo}
        onClose={() => setShowTiersModal(false)}
      />

      <RewardAchievementCinematic
        payload={celebration}
        onDismiss={() => setCelebration(null)}
      />
    </div>
  )
}

export default function ImpactoPlayHubPage() {
  return (
    <Suspense fallback={<HubSkeleton />}>
      <ImpactoPlayHubInner />
    </Suspense>
  )
}
