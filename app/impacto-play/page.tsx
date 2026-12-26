'use client'

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Flame,
  Gamepad2,
  History,
  Library,
  Loader2,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  TrendingUp,
  Trophy,
  Tv,
  Users,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import { TiersAndLevelsModal } from '@/components/impacto-play/TiersAndLevelsModal'
import { FormattedCounter } from '@/components/impacto-play/ranking/FormattedCounter'
import { HubSkeleton } from '@/components/impacto-play/hub/HubSkeleton'
import { StudentHubHero } from '@/components/impacto-play/hub/StudentHubHero'
import { HubModePortals } from '@/components/impacto-play/hub/HubModePortals'
import { HubActivityPanels } from '@/components/impacto-play/hub/HubActivityPanels'
import { DIFFICULTY_META, MODE_META } from '@/components/impacto-play/arena/types'
import { PLAY_THEMES, type PlayDifficulty, type PlayRoomMode } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { GUARDIAN_MODE_CHANGE_EVENT, setGuardianPlayMode } from '@/lib/impacto-play/guardianModeClient'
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
  const router = useRouter()
  const searchParams = useSearchParams()
  const requestedAlunoId = searchParams?.get('alunoId') || ''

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
    (href: string) => {
      if (!requestedAlunoId) return href
      return href.includes('?')
        ? `${href}&alunoId=${encodeURIComponent(requestedAlunoId)}`
        : `${href}?alunoId=${encodeURIComponent(requestedAlunoId)}`
    },
    [requestedAlunoId]
  )

  const loadData = useCallback(
    async (opts?: { alunoOverride?: string; silent?: boolean; skipAchievementCinematic?: boolean }) => {
      if (!opts?.silent) setLoading(true)
      try {
        const targetId = opts?.alunoOverride ?? requestedAlunoId
        const url = targetId
          ? `/api/impacto-play/me?alunoId=${encodeURIComponent(targetId)}`
          : '/api/impacto-play/me'
        const res = await apiFetch(url, { cache: 'no-store' })
        if (!res.ok) throw new Error('Falha ao carregar dados do Impacto Play')
        const json = await res.json()
        setData(json)

        const newlyIds: string[] = Array.isArray(json.newlyUnlockedAchievementIds)
          ? json.newlyUnlockedAchievementIds
          : []
        if (!opts?.skipAchievementCinematic && !json.actor?.isGuardianReadOnly && newlyIds.length > 0) {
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
    [requestedAlunoId]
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
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível resgatar a missão.')
    } finally {
      setClaimingMissionId(null)
    }
  }

  if (loading || !data) {
    return <HubSkeleton />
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
        await setGuardianPlayMode({ enabled: true, alunoId: targetId })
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

          <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-left">
              <AvatarComposer
                avatarUrl={profile.selected_avatar_url}
                backgroundUrl={profile.selected_background_url}
                borderUrl={profile.selected_border_url}
                stickerUrls={profile.equipped_sticker_urls || []}
                size="lg"
                isFloating
                interactiveGlow
              />
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-xs font-extrabold">
                  <Users size={13} aria-hidden="true" /> Acompanhamento Familiar
                </div>
                <h1 className="text-2xl sm:text-3xl font-black text-white play-display leading-tight">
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
                    onChange={e => router.push(`/impacto-play?alunoId=${encodeURIComponent(e.target.value)}`)}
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
                  href={`/impacto-play/historico?alunoId=${encodeURIComponent(actor.playerId)}`}
                  className="text-xs font-bold text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1"
                >
                  Histórico <ChevronRight size={14} aria-hidden="true" />
                </Link>
                <Link
                  href={`/impacto-play/duelos?alunoId=${encodeURIComponent(actor.playerId)}`}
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
                href={`/impacto-play/missoes?alunoId=${encodeURIComponent(actor.playerId)}`}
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
    const activeEvent = playConfigSummary?.event?.active ? playConfigSummary.event : null
    const xpRate = playConfigSummary?.xpAdjustPct ?? 0
    const coinsRate = playConfigSummary?.coinsAdjustPct ?? 0

    const staffTools = [
      ...(isAdmin
        ? [
            {
              href: '/impacto-play/configuracoes',
              title: 'Configurações & Economia',
              desc: 'Ajuste XP e Moedas em %, ative eventos multiplicadores, controle modos e premie turmas.',
              icon: <Settings size={21} className="md:w-6 md:h-6" aria-hidden="true" />,
              iconClass: 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/25',
              desktopTopBorder: 'md:border-t-cyan-400/80',
            },
          ]
        : []),
      {
        href: '/impacto-play/professor',
        title: 'Arena Ao Vivo da Turma',
        desc: 'Projete o PIN e QR Code na lousa. Os alunos respondem no celular e o pódio atualiza ao vivo.',
        icon: <Tv size={21} className="md:w-6 md:h-6" aria-hidden="true" />,
        iconClass: 'bg-violet-500/20 text-violet-300 border border-violet-400/25',
        desktopTopBorder: 'md:border-t-violet-400/60',
      },
      {
        href: '/impacto-play/banco',
        title: 'Banco de Questões Unificado',
        desc: 'Reúne questões da IA, Simulados e Manuais para editar, filtrar e reutilizar economizando tokens.',
        icon: <Library size={21} className="md:w-6 md:h-6" aria-hidden="true" />,
        iconClass: 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/25',
        desktopTopBorder: 'md:border-t-cyan-400/60',
      },
      {
        href: '/impacto-play/professor?tab=importar',
        title: 'Importar de Simulados',
        desc: 'Reaproveite questões já cadastradas em Simulados e Provas diretamente nas batalhas dos alunos.',
        icon: <BookOpen size={21} className="md:w-6 md:h-6" aria-hidden="true" />,
        iconClass: 'bg-indigo-500/20 text-indigo-300 border border-indigo-400/25',
        desktopTopBorder: 'md:border-t-indigo-400/60',
      },
      {
        href: '/impacto-play/professor?tab=ia',
        title: 'Gerar Questões com IA',
        desc: 'Crie lotes inéditos alinhados à BNCC com Gemini IA e alimente automaticamente o banco.',
        icon: <Sparkles size={21} className="md:w-6 md:h-6" aria-hidden="true" />,
        iconClass: 'bg-pink-500/20 text-pink-300 border border-pink-400/25',
        desktopTopBorder: 'md:border-t-pink-400/60',
      },
      {
        href: '/impacto-play/historico',
        title: 'Histórico das Salas',
        desc: 'Veja participantes, pontuações, vencedores e o relatório completo de perguntas e respostas.',
        icon: <History size={21} className="md:w-6 md:h-6" aria-hidden="true" />,
        iconClass: 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/25',
        desktopTopBorder: 'md:border-t-emerald-400/60',
      },
      {
        href: '/impacto-play/ranking',
        title: 'Ranking & Engajamento',
        desc: 'Acompanhe os estudantes mais engajados por XP, sequência de estudos e vitórias na escola.',
        icon: <Trophy size={21} className="md:w-6 md:h-6" aria-hidden="true" />,
        iconClass: 'bg-amber-500/20 text-amber-300 border border-amber-400/25',
        desktopTopBorder: 'md:border-t-amber-400/60',
      },
    ]

    return (
      <div className="space-y-4 sm:space-y-8">
        <header className="play-card rounded-2xl sm:rounded-[2rem] p-4 sm:p-8 relative overflow-hidden border border-white/15">
          <div aria-hidden="true" className="play-arena-grid-bg pointer-events-none absolute inset-0 opacity-30" />
          <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-violet-600/20 blur-3xl" />

          <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 sm:gap-6">
            <div className="space-y-2">
              <div className="play-pill-balance items-center">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full bg-violet-500/20 border border-violet-400/35 text-violet-200 text-[11px] sm:text-xs font-extrabold">
                  <ShieldCheck size={12} aria-hidden="true" /> {isAdmin ? 'Administração • Impacto Play' : 'Central Docente • Impacto Play'}
                </div>
                {activeEvent && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] sm:text-xs font-black">
                    <Sparkles size={11} /> {activeEvent.name} (+{activeEvent.xpBonusPct}% XP / +{activeEvent.coinsBonusPct}% 🪙)
                  </span>
                )}
                {(xpRate !== 0 || coinsRate !== 0) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-[11px] sm:text-xs font-extrabold">
                    Taxa Global: {xpRate >= 0 ? `+${xpRate}` : xpRate}% XP • {coinsRate >= 0 ? `+${coinsRate}` : coinsRate}% 🪙
                  </span>
                )}
              </div>
              <h1 className="text-2xl sm:text-4xl font-black text-white play-display play-card-title">
                Olá, <span className="play-text-gradient">{actor.displayName.split(' ')[0]}</span>! 🎮
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed play-card-desc">
                Crie arenas ao vivo estilo Kahoot com QR Code para projetar em sala, importe questões do Banco de Simulados ou gere quizzes inéditos com IA BNCC.
              </p>
            </div>
            <div className="flex items-center gap-2.5 w-full lg:w-auto shrink-0">
              {isAdmin && (
                <Link
                  href="/impacto-play/configuracoes"
                  onClick={() => playSfx.click()}
                  className="px-3.5 py-3 sm:px-5 sm:py-4 rounded-xl sm:rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/40 text-cyan-200 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-all shrink-0 whitespace-nowrap"
                >
                  <Settings size={16} className="sm:w-[18px] sm:h-[18px]" aria-hidden="true" />
                  <span className="sm:hidden">Config.</span>
                  <span className="hidden sm:inline">CONFIGURAÇÕES</span>
                </Link>
              )}
              <Link
                href="/impacto-play/professor"
                onClick={() => playSfx.click()}
                className="play-power-sheen flex-1 lg:flex-initial px-4 py-3 sm:px-6 sm:py-4 rounded-xl sm:rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-pink-600 hover:brightness-110 text-white font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-xl shadow-violet-900/40 transition-all whitespace-nowrap"
              >
                <Tv size={17} className="sm:w-[19px] sm:h-[19px]" aria-hidden="true" />
                <span>CRIAR ARENA KAHOOT</span>
                <ArrowRight size={15} className="sm:w-[17px] sm:h-[17px]" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </header>

        <section aria-label="Ferramentas da Arena" className="space-y-2.5 md:space-y-0">
          <div className="flex items-center justify-between px-1 md:hidden">
            <h2 className="text-[11px] font-black uppercase tracking-widest text-slate-400">
              Ferramentas da Arena
            </h2>
            <span className="text-[11px] font-bold text-slate-400 tabular-nums">
              {staffTools.length} acessos
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 md:gap-5">
            {staffTools.map(tool => (
              <Link
                key={tool.href}
                href={tool.href}
                onClick={() => playSfx.click()}
                className={`play-card play-card-hover group rounded-2xl md:rounded-3xl p-3.5 md:p-6 flex flex-row md:flex-col items-center md:items-start gap-3.5 md:gap-0 md:space-y-3 border border-white/12 md:border-t-2 ${tool.desktopTopBorder}`}
              >
                <div className={`w-11 h-11 md:w-12 md:h-12 rounded-xl md:rounded-2xl flex items-center justify-center shrink-0 ${tool.iconClass}`}>
                  {tool.icon}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5 md:space-y-1.5">
                  <h2 className="text-[15px] md:text-lg font-black text-white play-display leading-snug play-card-title">
                    {tool.title}
                  </h2>
                  <p className="text-[11px] md:text-xs text-slate-300/90 leading-snug md:leading-relaxed line-clamp-2 md:line-clamp-none play-card-desc">
                    {tool.desc}
                  </p>
                </div>
                <ChevronRight
                  size={17}
                  className="text-slate-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0 md:hidden"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        </section>

        {/* Salas Ao Vivo Abertas */}
        <div className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3 sm:space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-black text-white play-display">
              Salas Ativas Agora ({openRooms.length})
            </h2>
            <Link href="/impacto-play/arena" className="text-xs font-bold text-violet-300 hover:underline">
              Ver Lobby Completo →
            </Link>
          </div>
          {openRooms.length === 0 ? (
            <p className="text-xs sm:text-sm text-slate-300 py-2 sm:py-4">Nenhuma sala ao vivo em andamento no momento.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
              {openRooms.map((r: any) => {
                const modeMeta = MODE_META[(r.mode as PlayRoomMode) || '1v1'] || MODE_META['1v1']
                const diffMeta = DIFFICULTY_META[(r.difficulty as PlayDifficulty) || 'medium'] || DIFFICULTY_META.medium
                const themeObj = PLAY_THEMES.find(t => t.id === r.theme)
                const canOpenTelao = r.mode === 'classroom' && r.host_player_id === actor.playerId
                const cardBody = (
                  <>
                    <div className="min-w-0 space-y-1">
                      <div className="text-xs font-black text-violet-300 uppercase truncate">
                        {modeMeta.emoji} {modeMeta.label} {r.code ? `• PIN ${r.code}` : ''}
                      </div>
                      <div className="text-sm font-bold text-white truncate">
                        {r.title || themeObj?.label || r.theme}
                      </div>
                      <div className="text-[11px] text-slate-300 truncate">
                        Host: {r.host_name} • {diffMeta.label}
                      </div>
                    </div>
                    {canOpenTelao && <ArrowRight size={16} className="text-slate-300 shrink-0" aria-hidden="true" />}
                  </>
                )
                return canOpenTelao ? (
                  <Link
                    key={r.id}
                    href={`/impacto-play/arena/${r.id}`}
                    className="p-3 sm:p-4 rounded-xl sm:rounded-2xl play-subcard hover:border-violet-400/50 transition-all flex items-center justify-between gap-3"
                  >
                    {cardBody}
                  </Link>
                ) : (
                  <div
                    key={r.id}
                    className="p-3 sm:p-4 rounded-xl sm:rounded-2xl play-subcard flex items-center justify-between gap-3"
                  >
                    {cardBody}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    )
  }

  // ──────────────────────────────────────────────────────────────────────────
  // VISÃO PRINCIPAL DO ALUNO (ARENA GAMER)
  // ──────────────────────────────────────────────────────────────────────────
  const pendingDuelsCount = recentDuels.filter(
    (d: any) => d.status === 'pending' && d.challenged_id === actor.playerId
  ).length
  const claimableMissionsCount = missions.filter(
    (m: any) => (m.current_count || 0) >= (m.target_count || 1) && !m.claimed_at
  ).length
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
        openRoomsCount={openRooms.length}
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
