'use client'

import React, { Suspense, useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeft,
  Swords,
  Plus,
  Loader2,
  X,
  Search,
  CheckCircle2,
  ChevronRight,
  Crown,
  Eye,
  Trophy,
  Zap,
  Users,
  Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { GUARDIAN_MODE_CHANGE_EVENT, usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import { TiersAndLevelsModal } from '@/components/impacto-play/TiersAndLevelsModal'
import { DuelConfigFields } from '@/components/impacto-play/DuelConfigFields'
import { PowerConfigSelector } from '@/components/impacto-play/PowerConfigSelector'
import { ALL_PLAY_POWER_IDS } from '@/lib/impacto-play/powerConfig'
import { resolveDuelQuestionBalancing } from '@/lib/impacto-play/roomBalancing'
import { PLAY_THEMES, getTierByWins, getTotalCompetitiveWins, type PlayDifficulty, type PlayPowerType, type PlayTheme } from '@/lib/impacto-play/types'
import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { notifyPlayHudRefresh, useImpactoPlayRefresh } from '@/lib/impacto-play/hudEvents'

interface ClassmateResult {
  id: string
  nome: string
  turma: string
  serie: string
  sameTurma?: boolean
  sameSerie?: boolean
  hasPlayProfile?: boolean
  level?: number
  tierName?: string
  tierEmoji?: string
  avatarUrl?: string | null
  backgroundUrl?: string | null
  borderUrl?: string | null
  passivePowers?: PassivePowerId[]
}

function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return 'AL'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

type DuelTab = 'all' | 'active' | 'pending' | 'history'

const DUEL_TAB_ORDER: DuelTab[] = ['all', 'active', 'pending', 'history']

function DuelosInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const reducedMotion = useReducedMotion()
  const { alunoId: ctxAlunoId, withPlayContext } = usePlayContextParams()
  const alunoId = searchParams?.get('alunoId') || ctxAlunoId || ''

  const [duels, setDuels] = useState<any[]>([])
  const [myProfile, setMyProfile] = useState<any>(null)
  const [myPlayerId, setMyPlayerId] = useState('')
  const [isReadOnly, setIsReadOnly] = useState(false)
  const [isMirrorSession, setIsMirrorSession] = useState(false)
  const [isStaffNoXp, setIsStaffNoXp] = useState(false)
  const [tab, setTab] = useState<DuelTab>('all')
  const [loading, setLoading] = useState(true)
  const [decliningId, setDecliningId] = useState<string | null>(null)

  const [showTiersModal, setShowTiersModal] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [oppId, setOppId] = useState('')
  const [oppSearch, setOppSearch] = useState('')
  const [myTurma, setMyTurma] = useState('')
  const [mySerie, setMySerie] = useState('')
  const [turmaClassmates, setTurmaClassmates] = useState<ClassmateResult[]>([])
  const [searchResults, setSearchResults] = useState<ClassmateResult[]>([])
  const [totalMatched, setTotalMatched] = useState(0)
  const [hasSearched, setHasSearched] = useState(false)
  const [searching, setSearching] = useState(false)
  const searchInputId = useId()
  const balanceLabelId = useId()
  const balanceDescId = useId()

  const [theme, setTheme] = useState<PlayTheme | ''>('')
  const [themeInvalid, setThemeInvalid] = useState(false)
  const themeTriggerRef = useRef<HTMLButtonElement | null>(null)
  const [difficulty, setDifficulty] = useState<PlayDifficulty>('medium')
  const [questionCount, setQuestionCount] = useState<5 | 8 | 10>(5)
  const [autoBalance, setAutoBalance] = useState(true)
  const [powersEnabled, setPowersEnabled] = useState(true)
  const [allowedPowers, setAllowedPowers] = useState<PlayPowerType[]>(() => [...ALL_PLAY_POWER_IDS])
  const [playConfigSummary, setPlayConfigSummary] = useState<any>(null)
  const [creating, setCreating] = useState(false)
  const [themeSelectOpen, setThemeSelectOpen] = useState(false)
  const [dialogContainer, setDialogContainer] = useState<HTMLDivElement | null>(null)
  const createTriggerRef = useRef<HTMLButtonElement | null>(null)
  const tabRefs = useRef<Record<DuelTab, HTMLButtonElement | null>>({
    all: null,
    active: null,
    pending: null,
    history: null,
  })

  const load = async () => {
    setLoading(true)
    try {
      const url = withPlayContext('/api/impacto-play/duels', alunoId)
      const [res, cfgRes] = await Promise.all([
        apiFetch(url, { cache: 'no-store' }),
        apiFetch(withPlayContext('/api/impacto-play/config', alunoId), { cache: 'no-store' }).catch(() => null),
      ])
      if (res.ok) {
        const json = await res.json()
        setDuels(json.duels || [])
        setMyProfile(json.myProfile || null)
        setMyTurma(json.myTurma || json.myProfile?.turma || '')
        setMySerie(json.mySerie || json.myProfile?.serie || '')
        setTurmaClassmates(Array.isArray(json.turmaClassmates) ? json.turmaClassmates : [])
        setMyPlayerId(json.myPlayerId || '')
        setIsReadOnly(Boolean(json.isReadOnly))
        setIsMirrorSession(Boolean(json.isMirrorSession))
        setIsStaffNoXp(Boolean(json.isStaffNoXp))
      }
      if (cfgRes && cfgRes.ok) {
        const cfgJson = await cfgRes.json()
        if (cfgJson?.summary) {
          setPlayConfigSummary(cfgJson.summary)
          const qDef = cfgJson.summary.rules?.defaultQuestionCount
          if (qDef === 5 || qDef === 8 || qDef === 10) {
            setQuestionCount(qDef)
          }
        }
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    if (typeof window === 'undefined') return
    const onGuardianModeChange = () => {
      void load()
    }
    window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, onGuardianModeChange)
    return () => window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, onGuardianModeChange)
  }, [alunoId])

  useImpactoPlayRefresh(() => {
    void load()
  })

  useEffect(() => {
    if (!showCreate) {
      setThemeSelectOpen(false)
      return
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !themeSelectOpen && !creating) {
        setShowCreate(false)
        requestAnimationFrame(() => createTriggerRef.current?.focus())
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showCreate, themeSelectOpen, creating])

  const computedWins = duels.filter(d => d.status === 'completed' && d.winner_id === myPlayerId).length
  const quizWinsCount = Math.max(computedWins, Number(myProfile?.duel_wins || 0))
  const snakeWinsCount = Number(myProfile?.snake_wins || 0)
  const winsCount = getTotalCompetitiveWins(quizWinsCount, snakeWinsCount)
  const { tier, nextTier, progressPercent, winsToNextTier } = getTierByWins(winsCount)

  const activeDuels = duels.filter(
    d => d.status === 'active' || (d.status === 'pending' && d.challenger_id === myPlayerId)
  )
  const pendingInvites = duels.filter(d => d.status === 'pending' && d.challenged_id === myPlayerId)
  const historyDuels = duels.filter(d => ['completed', 'declined', 'expired'].includes(d.status))

  const allDuels = [...duels].sort((a, b) => {
    const rank = (d: any) => {
      if (d.status === 'pending' && d.challenged_id === myPlayerId) return 0
      if (d.status === 'active' || (d.status === 'pending' && d.challenger_id === myPlayerId)) return 1
      return 2
    }
    return rank(a) - rank(b)
  })

  const filteredDuels =
    tab === 'all'
      ? allDuels
      : tab === 'pending'
        ? pendingInvites
        : tab === 'history'
          ? historyDuels
          : activeDuels

  const selectTab = (nextTab: DuelTab) => {
    playSfx.click()
    setTab(nextTab)
    tabRefs.current[nextTab]?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    })
  }

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const currentIdx = DUEL_TAB_ORDER.indexOf(tab)
    let nextIdx: number | null = null
    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % DUEL_TAB_ORDER.length
    else if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + DUEL_TAB_ORDER.length) % DUEL_TAB_ORDER.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = DUEL_TAB_ORDER.length - 1

    if (nextIdx === null) return
    e.preventDefault()
    const next = DUEL_TAB_ORDER[nextIdx]
    selectTab(next)
    tabRefs.current[next]?.focus()
  }

  const resetSearchModalState = () => {
    setOppSearch('')
    setOppId('')
    setSearchResults([])
    setTotalMatched(0)
    setHasSearched(false)
    setSearching(false)
  }

  const availableDuelPowers: PlayPowerType[] = Array.isArray(playConfigSummary?.rules?.allowedPowers)
    ? playConfigSummary.rules.allowedPowers
    : ALL_PLAY_POWER_IDS
  const duelPowersAllowedByConfig =
    playConfigSummary?.rules?.allowStudentPowers !== false && availableDuelPowers.length > 0

  const selectedOpponent =
    turmaClassmates.find(c => c.id === oppId) ||
    searchResults.find(c => c.id === oppId) ||
    null

  const balancePreview = resolveDuelQuestionBalancing({
    autoBalance,
    challenger: {
      serie: mySerie || myProfile?.serie,
      turma: myTurma,
      profileSerie: myProfile?.serie,
    },
    challenged: selectedOpponent
      ? {
          serie: selectedOpponent.serie,
          turma: selectedOpponent.turma,
        }
      : null,
  })

  const balanceDescription = !autoBalance
    ? `Mantém apenas o nível da sua turma (${balancePreview.challengerGradeLabel}), sem ajustar ao colega.`
    : !selectedOpponent
      ? 'Adapta automaticamente as perguntas considerando a turma/série dos dois alunos.'
      : balancePreview.hasGradeDifference
        ? `Equilibrado para ${balancePreview.balancedGradeLabel} (nível justo entre ${balancePreview.challengerGradeLabel} e ${balancePreview.challengedGradeLabel}).`
        : `Mesmo nível de turma (${balancePreview.resolvedGrade}): perguntas calibradas para os dois alunos.`

  const handleOpenCreateModal = () => {
    playSfx.click()
    resetSearchModalState()
    setTheme('')
    setThemeInvalid(false)
    setDifficulty('medium')
    const qDef = playConfigSummary?.rules?.defaultQuestionCount
    if (qDef === 5 || qDef === 8 || qDef === 10) {
      setQuestionCount(qDef)
    }
    setAutoBalance(true)
    setPowersEnabled(duelPowersAllowedByConfig)
    setAllowedPowers(duelPowersAllowedByConfig ? [...availableDuelPowers] : [])
    setShowCreate(true)
  }

  const handleCloseCreateModal = () => {
    if (creating) return
    setShowCreate(false)
    requestAnimationFrame(() => createTriggerRef.current?.focus())
  }

  const handleSearchClassmates = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const clean = oppSearch.trim()
    if (clean.length < 2) {
      toast.error('Digite pelo menos 2 letras do nome ou sobrenome para buscar.')
      return
    }
    playSfx.click()
    setSearching(true)
    setHasSearched(true)
    setOppId('')
    try {
      const qs = new URLSearchParams()
      qs.set('search', clean)
      const res = await apiFetch(withPlayContext(`/api/impacto-play/duels?${qs.toString()}`, alunoId), { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao buscar colegas.')
      setSearchResults(json.classmates || [])
      setTotalMatched(Number(json.totalMatched ?? (json.classmates || []).length))
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível buscar os alunos.')
      setSearchResults([])
      setTotalMatched(0)
    } finally {
      setSearching(false)
    }
  }

  const handleCreate = async () => {
    if (isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível criar desafios pela conta do aluno.')
      return
    }
    if (!oppId) {
      toast.error('Busque e selecione um colega para desafiar.')
      return
    }
    if (!theme) {
      setThemeInvalid(true)
      toast.error('Selecione o tema do duelo antes de enviar o desafio.')
      themeTriggerRef.current?.focus()
      return
    }
    setCreating(true)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/duels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengedId: oppId,
          theme,
          difficulty,
          questionCount,
          autoBalance,
          powersEnabled,
          allowedPowers,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao criar duelo')
      playSfx.power()
      notifyPlayHudRefresh()
      setShowCreate(false)
      router.push(withPlayContext(`/impacto-play/duelos/${json.duel.id}`, alunoId))
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao enviar desafio.')
    } finally {
      setCreating(false)
    }
  }

  const handleDeclineInvite = async (duelId: string) => {
    if (isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível recusar convites pela conta do aluno.')
      return
    }
    setDecliningId(duelId)
    playSfx.click()
    try {
      const res = await apiFetch(`/api/impacto-play/duels/${duelId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'decline' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Não foi possível recusar')
      toast.success('Convite recusado.')
      notifyPlayHudRefresh()
      await load()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao recusar convite.')
    } finally {
      setDecliningId(null)
    }
  }

  return (
    <div className="space-y-6">
      {!isReadOnly && (
        <div className="flex items-center justify-between gap-3">
          <Link
            href={withPlayContext('/impacto-play/quiz', alunoId)}
            onClick={() => playSfx.click()}
            className="inline-flex items-center gap-2 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/12 px-3.5 py-2 text-xs font-black text-slate-200 transition"
          >
            <ArrowLeft size={15} aria-hidden="true" /> Voltar ao Impacto - Quiz
          </Link>
        </div>
      )}

      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-white play-display flex items-center gap-2.5 sm:gap-3">
            <Swords className="text-rose-400 shrink-0" /> Duelos por Turno & Tiers
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1">
            Desafie colegas ativos a qualquer hora e suba até Grão-Mestre!
          </p>
        </div>

        {!isReadOnly && (
          playConfigSummary?.rules?.duelsEnabled === false ? (
            <span className="px-4 py-2.5 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs font-black text-center">
              Novos desafios pausados pela escola
            </span>
          ) : (
            <button
              ref={createTriggerRef}
              type="button"
              onClick={handleOpenCreateModal}
              className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-gradient-to-r from-rose-500 to-orange-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg cursor-pointer hover:brightness-110 transition-all"
            >
              <Plus size={16} /> Desafiar Colega
            </button>
          )
        )}
      </header>

      {/* Clickable Tier & Level Progression Bar */}
      <button
        type="button"
        onClick={() => {
          playSfx.click()
          setShowTiersModal(true)
        }}
        className="w-full text-left play-card play-card-hover rounded-2xl sm:rounded-3xl p-4 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 border border-white/15 hover:border-amber-400/50 cursor-pointer group"
      >
        <div className="flex items-center gap-4">
          <TierBadge wins={winsCount} size="lg" />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base font-black text-white">{tier.motText}</span>
              {isStaffNoXp ? (
                <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/35 text-[10px] font-black text-amber-200">
                  Colaborador • Sem XP
                </span>
              ) : (
                myProfile?.level && (
                  <span className="px-2 py-0.5 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-[10px] font-black text-cyan-200">
                    Nív. {myProfile.level}
                  </span>
                )
              )}
            </div>
            <div className="text-xs font-semibold text-slate-300 mt-0.5">
              {winsCount} {winsCount === 1 ? 'vitória' : 'vitórias'}{' '}
              {nextTier ? `• Faltam ${winsToNextTier} para ${nextTier.name}` : '• Tier máximo alcançado!'}
            </div>
          </div>
        </div>

        <div className="w-full sm:w-72 space-y-1.5">
          <div className="h-2.5 bg-slate-900/90 border border-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-400 to-rose-500 rounded-full transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <div className="flex items-center justify-end gap-1 text-[11px] font-black text-amber-300/90 group-hover:text-amber-200 transition-colors">
            <span>Ver níveis e requisitos</span>
            <ChevronRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>
      </button>

      <TiersAndLevelsModal
        open={showTiersModal}
        wins={winsCount}
        quizWins={quizWinsCount}
        snakeWins={snakeWinsCount}
        xp={Number(myProfile?.xp || 0)}
        level={Number(myProfile?.level || 1)}
        streak={Number(myProfile?.streak || 0)}
        rewardsInfo={playConfigSummary?.rewardsInfo}
        onClose={() => setShowTiersModal(false)}
      />

      {/* Filter Tabs — Segmented Control */}
      <div
        role="tablist"
        aria-label="Filtrar duelos"
        style={{ scrollSnapType: 'inline proximity' }}
        className="flex sm:inline-flex w-full sm:w-auto max-w-full items-center gap-1 p-1 rounded-2xl bg-slate-950/80 border border-white/10 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] overflow-x-auto no-scrollbar"
      >
        {[
          { id: 'all' as DuelTab, label: 'Todos', count: allDuels.length },
          { id: 'active' as DuelTab, label: 'Em andamento', count: activeDuels.length },
          { id: 'pending' as DuelTab, label: 'Convites', count: pendingInvites.length },
          { id: 'history' as DuelTab, label: 'Histórico', count: historyDuels.length },
        ].map(t => {
          const selected = tab === t.id
          const hasPendingAlert = t.id === 'pending' && t.count > 0
          return (
            <button
              key={t.id}
              ref={el => {
                tabRefs.current[t.id] = el
              }}
              type="button"
              role="tab"
              id={`duels-tab-${t.id}`}
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onKeyDown={handleTabKeyDown}
              onClick={() => selectTab(t.id)}
              style={{ scrollSnapAlign: 'start' }}
              className={`play-arena-tab relative flex-auto sm:flex-initial shrink-0 px-3 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                selected ? 'text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              {selected && !reducedMotion && (
                <motion.span
                  layoutId="duelos-filter-tab-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-violet-600/90 via-indigo-600/90 to-violet-500/85 border border-white/20 shadow-[0_6px_18px_-6px_rgba(124,58,237,0.7)]"
                />
              )}
              {selected && reducedMotion && (
                <span className="absolute inset-0 rounded-xl bg-gradient-to-r from-violet-600/90 to-indigo-600/90 border border-white/20" />
              )}
              <span className="relative z-10">{t.label}</span>
              {t.count > 0 && (
                <span
                  className={`relative z-10 min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-black tabular-nums inline-flex items-center justify-center leading-none ${
                    hasPendingAlert
                      ? 'bg-rose-500 text-white shadow-sm shadow-rose-500/40'
                      : selected
                        ? 'bg-white/20 text-white'
                        : 'bg-white/10 text-slate-200'
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      <div role="tabpanel" aria-labelledby={`duels-tab-${tab}`}>
      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin text-violet-400" size={32} />
        </div>
      ) : filteredDuels.length === 0 ? (
        <div className="play-card rounded-3xl p-12 text-center space-y-2.5">
          <div className="text-3xl">{tab === 'pending' ? '📬' : tab === 'history' ? '📜' : '⚔️'}</div>
          <p className="text-sm font-bold text-slate-200">
            {tab === 'all'
              ? 'Nenhum duelo encontrado.'
              : tab === 'pending'
                ? 'Nenhum convite recebido no momento.'
                : tab === 'history'
                  ? 'Nenhum duelo finalizado ainda.'
                  : 'Nenhum duelo em andamento.'}
          </p>
          <p className="text-xs text-slate-300">
            {isReadOnly
              ? 'Os duelos aparecerão aqui assim que o estudante iniciar desafios.'
              : 'Clique em "Desafiar Colega", digite o nome ou sobrenome e envie um desafio!'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-5">
          {filteredDuels.map((d, cardIdx) => {
            const isChallenger = d.challenger_id === myPlayerId
            const myName = isChallenger ? d.challenger_name : d.challenged_name
            const oppName = isChallenger ? d.challenged_name : d.challenger_name
            const myCardProf = (isChallenger ? d.challengerProfile : d.challengedProfile) || myProfile
            const oppCardProf = isChallenger ? d.challengedProfile : d.challengerProfile

            const myTurnDone = isChallenger ? Boolean(d.challenger_turn_completed) : Boolean(d.challenged_turn_completed)
            const oppTurnDone = isChallenger ? Boolean(d.challenged_turn_completed) : Boolean(d.challenger_turn_completed)
            const myScore = Number(isChallenger ? d.challenger_detailed_score || 0 : d.challenged_detailed_score || 0)
            const oppScore = Number(isChallenger ? d.challenged_detailed_score || 0 : d.challenger_detailed_score || 0)
            const myCorrect = Number(isChallenger ? d.challenger_score || 0 : d.challenged_score || 0)
            const oppCorrect = Number(isChallenger ? d.challenged_score || 0 : d.challenger_score || 0)

            const isCompleted = d.status === 'completed'
            const isDeclined = d.status === 'declined'
            const isExpired = d.status === 'expired'
            const isLiveDuel = !isCompleted && !isDeclined && !isExpired
            const isMyTurn = isLiveDuel && !myTurnDone
            const isWaitingRival = isLiveDuel && myTurnDone
            const won = isCompleted && d.winner_id === myPlayerId
            const draw = isCompleted && d.winner_id === 'draw'
            const oppWon = isCompleted && !won && !draw
            const duelHref = withPlayContext(`/impacto-play/duelos/${d.id}`, alunoId)

            const themeObj = PLAY_THEMES.find(t => t.id === d.theme) || PLAY_THEMES[0]
            const diffLabel =
              d.difficulty === 'easy' ? 'Fácil' : d.difficulty === 'hard' ? 'Difícil' : 'Médio'

            const totalBar = Math.max(1, myScore + oppScore)
            const myBarPct = Math.round((myScore / totalBar) * 100)

            const statusBadge = isDeclined
              ? { label: '🚫 Recusado', cls: 'bg-slate-800/90 border-white/15 text-slate-300', pulse: false }
              : isExpired
                ? { label: '⌛ Expirado', cls: 'bg-slate-800/90 border-white/15 text-slate-300', pulse: false }
                : isCompleted
                  ? won
                    ? { label: '🏆 Vitória!', cls: 'bg-amber-500/20 border-amber-400/50 text-amber-200', pulse: false }
                    : draw
                      ? { label: '🤝 Empate', cls: 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200', pulse: false }
                      : { label: '⚔️ Finalizado', cls: 'bg-violet-500/20 border-violet-400/45 text-violet-200', pulse: false }
                  : myTurnDone
                    ? { label: 'Aguardando Rival', cls: 'bg-amber-500/15 border-amber-400/40 text-amber-200', pulse: true }
                    : d.status === 'pending' && !isChallenger
                      ? { label: 'Novo Desafio!', cls: 'bg-rose-500/20 border-rose-400/50 text-rose-200', pulse: true }
                      : { label: 'Sua Vez!', cls: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200', pulse: true }

            return (
              <motion.div
                key={d.id}
                initial={reducedMotion ? false : { opacity: 0, y: 18, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.35, delay: Math.min(cardIdx * 0.05, 0.3), ease: 'easeOut' }}
                whileHover={reducedMotion ? undefined : { y: -5, scale: isLiveDuel ? 1.012 : 1 }}
                className={`group play-card relative rounded-2xl sm:rounded-[1.85rem] p-3.5 sm:p-5 border overflow-hidden flex flex-col justify-between gap-3 sm:gap-4 transition-all ${
                  won
                    ? 'border-amber-400/50 shadow-[0_14px_45px_-12px_rgba(251,191,36,0.28)]'
                    : isMyTurn
                      ? 'border-cyan-400/35 hover:border-cyan-300/75 shadow-[0_18px_50px_-14px_rgba(34,211,238,0.34),0_0_32px_-16px_rgba(16,185,129,0.32)]'
                      : isWaitingRival
                        ? 'border-violet-400/35 hover:border-amber-300/60 shadow-[0_18px_48px_-16px_rgba(168,85,247,0.32)]'
                        : 'border-white/15 hover:border-violet-400/55 shadow-[0_18px_45px_-18px_rgba(0,0,0,0.75)]'
                }`}
              >
                {/* Live Duel Cinematic Layers: Orbiting Neon Border, Arena Grid, Top Beam & Foil Sheen */}
                {isLiveDuel && (
                  <>
                    <div
                      aria-hidden="true"
                      className={`play-duel-live-border z-20 ${
                        isMyTurn ? 'play-duel-live-border--turn' : 'play-duel-live-border--wait'
                      }`}
                    >
                      <div className="play-duel-live-border-spinner" />
                    </div>

                    <div
                      aria-hidden="true"
                      className="play-arena-grid-bg pointer-events-none absolute inset-0 opacity-20 group-hover:opacity-35 transition-opacity"
                    />

                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-0 inset-x-0 h-[2px] z-20 ${
                        isMyTurn
                          ? 'bg-gradient-to-r from-emerald-400/80 via-cyan-300/95 to-violet-400/80'
                          : 'bg-gradient-to-r from-violet-400/70 via-amber-400/85 to-fuchsia-400/70'
                      }`}
                    />
                    <div
                      aria-hidden="true"
                      className="play-duel-header-beam pointer-events-none absolute top-0 left-0 h-[2px] w-1/3 z-20 bg-gradient-to-r from-transparent via-white to-transparent"
                    />

                    <div
                      aria-hidden="true"
                      className="play-duel-card-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 z-10 bg-gradient-to-r from-transparent via-white/20 to-transparent"
                    />
                  </>
                )}

                {/* Dual Volumetric Spotlights inside Card */}
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute -top-16 -left-16 w-48 h-48 rounded-full blur-3xl transition-opacity ${
                    isLiveDuel
                      ? 'play-aurora-orb opacity-35 group-hover:opacity-60'
                      : 'opacity-25 group-hover:opacity-45'
                  }`}
                  style={{
                    background: won
                      ? 'rgba(250,204,21,0.55)'
                      : isMyTurn
                        ? 'rgba(34,211,238,0.55)'
                        : themeObj.color
                          ? `${themeObj.color}88`
                          : 'rgba(34,211,238,0.48)',
                  }}
                />
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute -bottom-16 -right-16 w-48 h-48 rounded-full blur-3xl transition-opacity ${
                    isLiveDuel
                      ? 'play-aurora-orb-delayed opacity-35 group-hover:opacity-60'
                      : 'opacity-25 group-hover:opacity-45'
                  }`}
                  style={{
                    background: oppWon
                      ? 'rgba(250,204,21,0.55)'
                      : isMyTurn
                        ? 'rgba(168,85,247,0.5)'
                        : 'rgba(236,72,153,0.48)',
                  }}
                />

                {/* Card Header: Theme + Difficulty + Status Pill */}
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className="px-2.5 py-1 rounded-xl bg-slate-950/75 border border-white/12 text-[11px] font-black text-white flex items-center gap-1.5"
                      style={{ borderColor: `${themeObj.color}55` }}
                    >
                      <span>{themeObj.emoji}</span>
                      <span>{themeObj.label}</span>
                    </span>
                    <span className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-[10px] font-bold text-slate-300">
                      {diffLabel} • {d.question_count}Q
                    </span>
                    {d.auto_balance === true && d.auto_balance_grade ? (
                      <span className="px-2 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-[10px] font-bold text-cyan-200">
                        ⚖️ {d.auto_balance_grade}
                      </span>
                    ) : d.auto_balance === false ? (
                      <span className="px-2 py-1 rounded-lg bg-slate-800/80 border border-white/15 text-[10px] font-bold text-slate-300">
                        🎯 Nível fixo
                      </span>
                    ) : null}
                    {d.powers_enabled === false ? (
                      <span className="px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-400/30 text-[10px] font-bold text-rose-200">
                        🚫 Sem Poderes
                      </span>
                    ) : (
                      Array.isArray(d.allowed_powers) &&
                      d.allowed_powers.length < 8 && (
                        <span className="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-400/30 text-[10px] font-bold text-amber-200">
                          ⚡ {d.allowed_powers.length} Poderes
                        </span>
                      )
                    )}
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-full border text-[10px] font-black flex items-center gap-1.5 ${statusBadge.cls}`}
                  >
                    {statusBadge.pulse && (
                      <span
                        aria-hidden="true"
                        className="play-arena-beacon w-2 h-2 rounded-full bg-current"
                      />
                    )}
                    {statusBadge.label}
                  </span>
                </div>

                {/* VS Dual Avatar Showcase */}
                <div className="relative z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:gap-3 py-0.5 sm:py-1">
                  {/* Left Fighter: You */}
                  <div
                    className={`play-subcard relative rounded-xl sm:rounded-2xl pt-3.5 pb-2 px-2 sm:pt-4 sm:pb-3 sm:px-3 flex flex-col items-center text-center gap-1.5 sm:gap-2 border min-w-0 transition-colors ${
                      isMyTurn
                        ? 'border-cyan-400/45 bg-gradient-to-b from-cyan-500/12 via-slate-950/65 to-slate-950/80 shadow-[inset_0_0_24px_rgba(34,211,238,0.12)]'
                        : 'border-cyan-400/20 bg-slate-950/55'
                    }`}
                  >
                    {isMyTurn && (
                      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
                        <div
                          aria-hidden="true"
                          className="play-duel-pod-aura pointer-events-none absolute -top-6 inset-x-4 h-12 rounded-full bg-cyan-400/25 blur-xl"
                        />
                      </div>
                    )}
                    <div className="relative">
                      {won && (
                        <span className="absolute -top-2 -right-2 z-20 w-5 h-5 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-md">
                          <Crown size={11} />
                        </span>
                      )}
                      <AvatarComposer
                        avatarUrl={myCardProf?.selected_avatar_url}
                        backgroundUrl={myCardProf?.selected_background_url}
                        borderUrl={myCardProf?.selected_border_url}
                        stickerUrls={myCardProf?.equipped_sticker_urls}
                        passivePowerIds={myCardProf?.equipped_passive_powers || []}
                        size="md"
                        isFloating={won || isMyTurn}
                        animate={!reducedMotion && (won || isLiveDuel)}
                        interactiveGlow={isLiveDuel}
                      />
                    </div>
                    <div className="w-full min-w-0 space-y-1">
                      <div className="text-xs font-black text-white truncate">{myName}</div>
                      <div className="flex items-center justify-center gap-1 flex-wrap">
                        <span className="text-[10px] font-bold text-cyan-300">Nív. {myCardProf?.level || 1}</span>
                        <TierBadge wins={myCardProf?.duel_wins || 0} size="xs" showLabel={false} />
                      </div>
                    </div>
                    <div className="w-full pt-1.5 border-t border-white/10">
                      {isCompleted || myTurnDone ? (
                        <div className="text-[11px] font-black text-cyan-200 tabular-nums">
                          {myScore} pts <span className="text-emerald-300">({myCorrect}/{d.question_count})</span>
                        </div>
                      ) : (
                        <div className="text-[10px] font-black text-emerald-300 inline-flex items-center justify-center gap-1">
                          <span>🎯</span>
                          <span>Sua vez</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Center Kinetic VS Emblem */}
                  <div className="flex flex-col items-center justify-center gap-1">
                    <div className="relative flex items-center justify-center">
                      {isLiveDuel && (
                        <>
                          <div
                            aria-hidden="true"
                            className="play-duel-vs-ring pointer-events-none absolute w-10 h-10 sm:w-12 sm:h-12 rounded-full border border-cyan-300/60"
                          />
                          <div
                            aria-hidden="true"
                            className="play-spin-reverse pointer-events-none absolute w-12 h-12 sm:w-14 sm:h-14 rounded-full border border-dotted border-fuchsia-400/50"
                          />
                          <span
                            aria-hidden="true"
                            className="play-duel-spark-1 pointer-events-none absolute -top-1 left-1 w-1.5 h-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.9)]"
                          />
                          <span
                            aria-hidden="true"
                            className="play-duel-spark-2 pointer-events-none absolute -top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.9)]"
                          />
                          <span
                            aria-hidden="true"
                            className="play-duel-spark-3 pointer-events-none absolute top-0 w-1 h-1 rounded-full bg-fuchsia-300 shadow-[0_0_8px_rgba(240,171,252,0.9)]"
                          />
                        </>
                      )}
                      <div className="play-spin-slow absolute w-10 h-10 sm:w-12 sm:h-12 rounded-full border border-dashed border-violet-400/55" />
                      <div
                        className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-violet-600 via-fuchsia-600 to-rose-500 border border-white/30 flex items-center justify-center shadow-[0_0_22px_rgba(168,85,247,0.6)] group-hover:scale-110 transition-transform ${
                          isLiveDuel ? 'play-duel-vs-clash' : ''
                        }`}
                      >
                        <Swords size={14} className="text-white sm:w-4 sm:h-4" />
                      </div>
                    </div>
                    <span
                      className={`text-[8px] sm:text-[9px] font-black uppercase tracking-[0.2em] ${
                        isLiveDuel ? 'play-text-gradient-animated' : 'text-slate-400'
                      }`}
                    >
                      VS
                    </span>
                  </div>

                  {/* Right Fighter: Opponent */}
                  <div
                    className={`play-subcard relative rounded-xl sm:rounded-2xl pt-3.5 pb-2 px-2 sm:pt-4 sm:pb-3 sm:px-3 flex flex-col items-center text-center gap-1.5 sm:gap-2 border min-w-0 transition-colors ${
                      isWaitingRival && !oppTurnDone
                        ? 'border-fuchsia-400/40 bg-gradient-to-b from-fuchsia-500/10 via-slate-950/65 to-slate-950/80'
                        : 'border-pink-400/20 bg-slate-950/55'
                    }`}
                  >
                    {isWaitingRival && !oppTurnDone && (
                      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
                        <div
                          aria-hidden="true"
                          className="play-duel-pod-aura pointer-events-none absolute -top-6 inset-x-4 h-12 rounded-full bg-fuchsia-400/20 blur-xl"
                        />
                      </div>
                    )}
                    <div className="relative">
                      {oppWon && (
                        <span className="absolute -top-2 -right-2 z-20 w-5 h-5 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-md">
                          <Crown size={11} />
                        </span>
                      )}
                      <AvatarComposer
                        avatarUrl={oppCardProf?.selected_avatar_url}
                        backgroundUrl={oppCardProf?.selected_background_url}
                        borderUrl={oppCardProf?.selected_border_url}
                        stickerUrls={oppCardProf?.equipped_sticker_urls}
                        passivePowerIds={oppCardProf?.equipped_passive_powers || []}
                        size="md"
                        isFloating={oppWon || (isWaitingRival && !oppTurnDone)}
                        animate={!reducedMotion && (oppWon || isLiveDuel)}
                        interactiveGlow={isLiveDuel}
                      />
                    </div>
                    <div className="w-full min-w-0 space-y-1">
                      <div className="text-xs font-black text-white truncate">{oppName}</div>
                      <div className="flex items-center justify-center gap-1 flex-wrap">
                        <span className="text-[10px] font-bold text-pink-300">Nív. {oppCardProf?.level || 1}</span>
                        <TierBadge wins={oppCardProf?.duel_wins || 0} size="xs" showLabel={false} />
                      </div>
                    </div>
                    <div className="w-full pt-1.5 border-t border-white/10">
                      {isCompleted ? (
                        <div className="text-[11px] font-black text-pink-200 tabular-nums">
                          {oppScore} pts <span className="text-emerald-300">({oppCorrect}/{d.question_count})</span>
                        </div>
                      ) : oppTurnDone ? (
                        <div className="text-[10px] font-bold text-emerald-300">✓ Turno enviado</div>
                      ) : (
                        <div className="text-[10px] font-bold text-amber-200 animate-pulse">⏳ Aguardando</div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Comparative Bar if completed */}
                {isCompleted && (
                  <div className="relative z-10 h-1.5 w-full rounded-full bg-pink-500/40 overflow-hidden border border-white/10">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-400 to-violet-500 rounded-full transition-all"
                      style={{ width: `${myBarPct}%` }}
                    />
                  </div>
                )}

                {/* Card Footer Actions */}
                {!isDeclined && (
                  <div className="relative z-10 flex items-center gap-2.5 pt-1">
                    {!isReadOnly && d.status === 'pending' && !isChallenger && !myTurnDone && (
                      <button
                        type="button"
                        disabled={decliningId === d.id}
                        onClick={() => handleDeclineInvite(d.id)}
                        className="px-4 py-2.5 rounded-xl bg-slate-900/90 hover:bg-rose-500/20 border border-white/15 hover:border-rose-400/50 text-slate-200 hover:text-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50 transition-all"
                      >
                        {decliningId === d.id ? '...' : 'Recusar'}
                      </button>
                    )}

                    <Link
                      href={duelHref}
                      className={`play-power-sheen flex-1 py-2.5 px-4 rounded-xl text-white text-xs font-black flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
                        isCompleted
                          ? 'bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-110 shadow-lg shadow-violet-950/50'
                          : !isReadOnly && !myTurnDone
                            ? 'bg-gradient-to-r from-emerald-500 via-cyan-500 to-blue-600 hover:brightness-110 shadow-[0_10px_28px_-8px_rgba(34,211,238,0.65)]'
                            : 'bg-gradient-to-r from-violet-600/85 to-fuchsia-600/85 hover:brightness-110'
                      }`}
                    >
                      {isCompleted ? (
                        <>
                          <Trophy size={14} /> Ver Placar & Revisão
                        </>
                      ) : !isReadOnly && !myTurnDone ? (
                        <>
                          <Zap size={14} className="play-duel-zap-wiggle" /> Jogar Meu Turno
                        </>
                      ) : (
                        <>
                          <Eye size={14} /> Acompanhar Duelo
                        </>
                      )}
                    </Link>
                  </div>
                )}
              </motion.div>
            )
          })}
        </div>
      )}
      </div>

      {showCreate && (
        <div
          ref={setDialogContainer}
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-duel-modal-title"
          onClick={e => {
            if (e.target === e.currentTarget && !themeSelectOpen) {
              handleCloseCreateModal()
            }
          }}
          className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
        >
          <div className="play-card rounded-3xl max-w-xl w-full p-5 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto no-scrollbar">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 id="new-duel-modal-title" className="text-xl font-black text-white play-display">
                  Novo Desafio 1v1 por Turno
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Escolha um colega da sua turma ou busque qualquer colega ativo pelo nome.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseCreateModal}
                aria-label="Fechar janela de novo desafio"
                className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            {/* Explicit Form Search */}
            <form onSubmit={handleSearchClassmates} className="space-y-2.5">
              <label
                htmlFor={searchInputId}
                className="text-[11px] font-black uppercase tracking-wider text-slate-200 block"
              >
                Buscar Colega (nome ou sobrenome)
              </label>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    id={searchInputId}
                    name="classmateSearch"
                    type="text"
                    value={oppSearch}
                    onChange={e => {
                      const val = e.target.value
                      setOppSearch(val)
                      if (!val.trim()) {
                        setSearchResults([])
                        setTotalMatched(0)
                        setHasSearched(false)
                        setOppId('')
                      }
                    }}
                    placeholder="Ex: Silva, Marinho Fonseca, João..."
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="search"
                    autoFocus
                    className="w-full rounded-xl bg-slate-900/95 border border-white/20 pl-3.5 pr-8 py-2.5 text-sm text-white placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-1"
                  />
                  {oppSearch && (
                    <button
                      type="button"
                      onClick={resetSearchModalState}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                      aria-label="Limpar busca"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={searching}
                  className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {searching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
                  <span>Buscar</span>
                </button>
              </div>

              {/* Class Roster (before search) / Search Results Area */}
              <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-2.5 min-h-[160px] max-h-64 overflow-y-auto no-scrollbar">
                {searching ? (
                  <div className="h-36 flex flex-col items-center justify-center gap-2 text-slate-300 text-xs" role="status">
                    <Loader2 size={22} className="animate-spin text-violet-400" />
                    <span>Procurando alunos ativos...</span>
                  </div>
                ) : !hasSearched && loading && turmaClassmates.length === 0 ? (
                  <div className="h-36 flex flex-col items-center justify-center gap-2 text-slate-300 text-xs" role="status">
                    <Loader2 size={22} className="animate-spin text-violet-400" />
                    <span>Carregando colegas da sua turma...</span>
                  </div>
                ) : hasSearched && searchResults.length === 0 ? (
                  <div className="h-36 flex flex-col items-center justify-center text-center px-4 gap-1">
                    <p className="text-xs font-bold text-slate-200">
                      Nenhum aluno ativo encontrado para "{oppSearch.trim()}"
                    </p>
                    <p className="text-[11px] text-slate-300">
                      Tente buscar apenas por um sobrenome ou verifique a grafia.
                    </p>
                  </div>
                ) : !hasSearched && turmaClassmates.length === 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-slate-900/75 border border-white/10">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-emerald-200">
                        <Users size={13} className="text-emerald-300 shrink-0" aria-hidden="true" />
                        <span>Turma: {myTurma || 'Não informada'}</span>
                      </span>
                      <span className="text-[11px] font-bold text-slate-400">0 colegas</span>
                    </div>
                    <div className="h-24 flex flex-col items-center justify-center text-center px-4 gap-1">
                      <p className="text-xs font-bold text-slate-200">
                        Nenhum outro colega ativo nesta turma
                      </p>
                      <p className="text-[11px] text-slate-300 leading-snug">
                        Digite o primeiro nome, sobrenome ou nome completo e clique em <strong>Buscar</strong>.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {!hasSearched ? (
                      <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-400/25">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-emerald-200 min-w-0">
                          <Users size={13} className="text-emerald-300 shrink-0" aria-hidden="true" />
                          <span className="truncate">Turma: {myTurma || 'Sua turma'}</span>
                        </span>
                        <span className="text-[11px] font-bold text-emerald-100/90 shrink-0">
                          {turmaClassmates.length}{' '}
                          {turmaClassmates.length === 1 ? 'colega ativo' : 'colegas ativos'}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between px-1 pb-1 text-[11px] font-bold text-slate-300" role="status">
                        <span>
                          {totalMatched === 1
                            ? '1 aluno ativo encontrado'
                            : `${totalMatched} alunos ativos encontrados`}
                        </span>
                        {totalMatched > searchResults.length && (
                          <span className="text-amber-300">Mostrando top {searchResults.length} — refine com sobrenome</span>
                        )}
                      </div>
                    )}

                    {(hasSearched ? searchResults : turmaClassmates).map(c => {
                      const selected = oppId === c.id
                      return (
                        <button
                          key={c.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            playSfx.click()
                            setOppId(c.id)
                          }}
                          className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-1 ${
                            selected
                              ? 'bg-violet-600/35 border-violet-400 ring-1 ring-violet-400/50 text-white'
                              : 'bg-slate-900/80 border-white/10 hover:border-white/25 text-slate-200'
                          }`}
                        >
                          {c.hasPlayProfile ? (
                            <AvatarComposer
                              avatarUrl={c.avatarUrl || undefined}
                              backgroundUrl={c.backgroundUrl || undefined}
                              borderUrl={c.borderUrl || undefined}
                              passivePowerIds={c.passivePowers || []}
                              size="sm"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-slate-800 border border-white/15 flex items-center justify-center text-xs font-black text-cyan-200 shrink-0">
                              {getInitials(c.nome)}
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-black text-white leading-snug break-words">
                              {c.nome}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span className="text-[11px] font-semibold text-slate-300">
                                {c.turma || c.serie}
                              </span>
                              {c.sameTurma && (
                                <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/35 text-[10px] font-black text-emerald-200">
                                  Sua Turma
                                </span>
                              )}
                              {!c.sameTurma && c.sameSerie && (
                                <span className="px-1.5 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/35 text-[10px] font-black text-cyan-200">
                                  Mesma Série
                                </span>
                              )}
                              {c.hasPlayProfile && (
                                <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/30 text-[10px] font-black text-amber-200">
                                  {c.tierEmoji} Nív. {c.level}
                                </span>
                              )}
                            </div>
                          </div>

                          {selected && <CheckCircle2 size={18} className="text-violet-300 shrink-0" />}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </form>

            <DuelConfigFields
              theme={theme}
              onThemeChange={nextTheme => {
                setTheme(nextTheme)
                setThemeInvalid(false)
              }}
              themeInvalid={themeInvalid}
              themeTriggerRef={themeTriggerRef}
              difficulty={difficulty}
              onDifficultyChange={setDifficulty}
              questionCount={questionCount}
              onQuestionCountChange={setQuestionCount}
              portalContainer={dialogContainer}
              onThemeOpenChange={setThemeSelectOpen}
            />

            <section
              aria-label="Equilibrar perguntas de acordo com a turma dos alunos"
              className="rounded-2xl bg-slate-900/80 border border-white/15 p-3.5 sm:p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    aria-hidden="true"
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                      autoBalance
                        ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.18)]'
                        : 'bg-slate-800 border-white/10 text-slate-400'
                    }`}
                  >
                    <Sparkles size={18} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-black text-white flex items-center gap-2 flex-wrap">
                      <span id={balanceLabelId}>Equilibrar pela turma</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                          autoBalance
                            ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                            : 'bg-slate-800 border-white/10 text-slate-300'
                        }`}
                      >
                        {autoBalance
                          ? selectedOpponent && balancePreview.balancedGradeLabel
                            ? `Nível ${balancePreview.balancedGradeLabel}`
                            : 'Ativado'
                          : 'Desativado'}
                      </span>
                    </div>
                    <p id={balanceDescId} className="text-[11px] text-slate-300 leading-snug mt-0.5">
                      {balanceDescription}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={autoBalance}
                  aria-labelledby={balanceLabelId}
                  aria-describedby={balanceDescId}
                  onClick={() => {
                    playSfx.click()
                    setAutoBalance(prev => !prev)
                  }}
                  className={`w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2 ${
                    autoBalance ? 'bg-cyan-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      autoBalance ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </section>

            {!duelPowersAllowedByConfig ? (
              <div className="play-subcard rounded-2xl p-3 text-xs font-bold text-slate-300 border border-white/10">
                ⚡ Poderes desativados pela coordenação para duelos de alunos.
              </div>
            ) : (
              <PowerConfigSelector
                powersEnabled={powersEnabled}
                allowedPowers={allowedPowers}
                availablePowers={availableDuelPowers}
                maxPowersPerMatch={playConfigSummary?.rules?.maxPowersPerMatch}
                powerCosts={playConfigSummary?.rules?.powerCosts}
                powerEffects={playConfigSummary?.rules?.powerEffects}
                compact
                onChange={next => {
                  setPowersEnabled(next.powersEnabled)
                  setAllowedPowers(next.allowedPowers)
                }}
              />
            )}

            <button
              type="button"
              disabled={creating || !oppId}
              onClick={handleCreate}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-rose-500 to-orange-500 text-white font-black text-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shadow-lg"
            >
              {creating ? 'Gerando duelo...' : '⚔️ ENVIAR DESAFIO'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function DuelosPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-violet-400" size={32} />
        </div>
      }
    >
      <DuelosInner />
    </Suspense>
  )
}
