'use client'

import React, { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Swords,
  Plus,
  Loader2,
  X,
  Clock,
  History,
  Search,
  CheckCircle2,
  ChevronRight,
  Crown,
  Eye,
  Trophy,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { GUARDIAN_MODE_CHANGE_EVENT } from '@/lib/impacto-play/guardianModeClient'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import { TiersAndLevelsModal } from '@/components/impacto-play/TiersAndLevelsModal'
import { DuelConfigFields } from '@/components/impacto-play/DuelConfigFields'
import { PowerConfigSelector } from '@/components/impacto-play/PowerConfigSelector'
import { ALL_PLAY_POWER_IDS } from '@/lib/impacto-play/powerConfig'
import { PLAY_THEMES, getTierByWins, type PlayDifficulty, type PlayPowerType, type PlayTheme } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'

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

function DuelosInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const reducedMotion = useReducedMotion()
  const alunoId = searchParams?.get('alunoId') || ''

  const [duels, setDuels] = useState<any[]>([])
  const [myProfile, setMyProfile] = useState<any>(null)
  const [myPlayerId, setMyPlayerId] = useState('')
  const [isReadOnly, setIsReadOnly] = useState(false)
  const [tab, setTab] = useState<'active' | 'pending' | 'history'>('active')
  const [loading, setLoading] = useState(true)
  const [decliningId, setDecliningId] = useState<string | null>(null)

  const [showTiersModal, setShowTiersModal] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [oppId, setOppId] = useState('')
  const [oppSearch, setOppSearch] = useState('')
  const [searchResults, setSearchResults] = useState<ClassmateResult[]>([])
  const [totalMatched, setTotalMatched] = useState(0)
  const [hasSearched, setHasSearched] = useState(false)
  const [searching, setSearching] = useState(false)

  const [theme, setTheme] = useState<PlayTheme>('aleatorio')
  const [difficulty, setDifficulty] = useState<PlayDifficulty>('medium')
  const [questionCount, setQuestionCount] = useState<5 | 8 | 10>(5)
  const [powersEnabled, setPowersEnabled] = useState(true)
  const [allowedPowers, setAllowedPowers] = useState<PlayPowerType[]>(() => [...ALL_PLAY_POWER_IDS])
  const [playConfigSummary, setPlayConfigSummary] = useState<any>(null)
  const [creating, setCreating] = useState(false)
  const [themeSelectOpen, setThemeSelectOpen] = useState(false)
  const [dialogContainer, setDialogContainer] = useState<HTMLDivElement | null>(null)
  const createTriggerRef = useRef<HTMLButtonElement | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const url = alunoId ? `/api/impacto-play/duels?alunoId=${encodeURIComponent(alunoId)}` : '/api/impacto-play/duels'
      const [res, cfgRes] = await Promise.all([
        apiFetch(url, { cache: 'no-store' }),
        apiFetch('/api/impacto-play/config', { cache: 'no-store' }).catch(() => null),
      ])
      if (res.ok) {
        const json = await res.json()
        setDuels(json.duels || [])
        setMyProfile(json.myProfile || null)
        setMyPlayerId(json.myPlayerId || '')
        setIsReadOnly(Boolean(json.isReadOnly))
      }
      if (cfgRes && cfgRes.ok) {
        const cfgJson = await cfgRes.json()
        if (cfgJson?.summary) setPlayConfigSummary(cfgJson.summary)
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
  const winsCount = Math.max(computedWins, Number(myProfile?.duel_wins || 0))
  const { tier, nextTier, progressPercent, winsToNextTier } = getTierByWins(winsCount)

  const activeDuels = duels.filter(
    d => d.status === 'active' || (d.status === 'pending' && d.challenger_id === myPlayerId)
  )
  const pendingInvites = duels.filter(d => d.status === 'pending' && d.challenged_id === myPlayerId)
  const historyDuels = duels.filter(d => ['completed', 'declined', 'expired'].includes(d.status))

  const filteredDuels =
    tab === 'pending' ? pendingInvites : tab === 'history' ? historyDuels : activeDuels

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

  const handleOpenCreateModal = () => {
    playSfx.click()
    resetSearchModalState()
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
      if (alunoId) qs.set('alunoId', alunoId)
      qs.set('search', clean)
      const res = await apiFetch(`/api/impacto-play/duels?${qs.toString()}`, { cache: 'no-store' })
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
    if (!oppId) {
      toast.error('Busque e selecione um colega para desafiar.')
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
          powersEnabled,
          allowedPowers,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao criar duelo')
      playSfx.power()
      setShowCreate(false)
      const targetSuffix = alunoId ? `?alunoId=${encodeURIComponent(alunoId)}` : ''
      router.push(`/impacto-play/duelos/${json.duel.id}${targetSuffix}`)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao enviar desafio.')
    } finally {
      setCreating(false)
    }
  }

  const handleDeclineInvite = async (duelId: string) => {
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
      await load()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao recusar convite.')
    } finally {
      setDecliningId(null)
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-white play-display flex items-center gap-3">
            <Swords className="text-rose-400" /> Duelos por Turno & Tiers
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            Desafie colegas ativos a qualquer hora e suba até Grão-Mestre!
          </p>
        </div>

        {!isReadOnly && (
          playConfigSummary?.rules?.duelsEnabled === false ? (
            <span className="px-4 py-2.5 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs font-black">
              Novos desafios pausados pela escola
            </span>
          ) : (
            <button
              ref={createTriggerRef}
              type="button"
              onClick={handleOpenCreateModal}
              className="px-5 py-3 rounded-2xl bg-gradient-to-r from-rose-500 to-orange-500 text-white font-black text-xs flex items-center gap-2 shadow-lg cursor-pointer hover:brightness-110 transition-all"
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
              {myProfile?.level && (
                <span className="px-2 py-0.5 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-[10px] font-black text-cyan-200">
                  Nív. {myProfile.level}
                </span>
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
        xp={Number(myProfile?.xp || 0)}
        level={Number(myProfile?.level || 1)}
        streak={Number(myProfile?.streak || 0)}
        rewardsInfo={playConfigSummary?.rewardsInfo}
        onClose={() => setShowTiersModal(false)}
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'active', label: 'Em Andamento', count: activeDuels.length, icon: <Swords size={14} /> },
          { id: 'pending', label: 'Convites Recebidos', count: pendingInvites.length, icon: <Clock size={14} /> },
          { id: 'history', label: 'Histórico', count: historyDuels.length, icon: <History size={14} /> },
        ].map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-all cursor-pointer ${
              tab === t.id
                ? 'bg-violet-600 border-violet-400/50 text-white shadow-md shadow-violet-900/30'
                : 'bg-slate-900/80 border-white/12 text-slate-300 hover:text-white hover:border-white/25'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
            {t.count > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                  t.id === 'pending' ? 'bg-rose-500 text-white' : 'bg-white/15 text-white'
                }`}
              >
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin text-violet-400" size={32} />
        </div>
      ) : filteredDuels.length === 0 ? (
        <div className="play-card rounded-3xl p-12 text-center space-y-2.5">
          <div className="text-3xl">{tab === 'pending' ? '📬' : tab === 'history' ? '📜' : '⚔️'}</div>
          <p className="text-sm font-bold text-slate-200">
            {tab === 'pending'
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
            const won = isCompleted && d.winner_id === myPlayerId
            const draw = isCompleted && d.winner_id === 'draw'
            const oppWon = isCompleted && !won && !draw
            const duelHref = `/impacto-play/duelos/${d.id}${alunoId ? `?alunoId=${encodeURIComponent(alunoId)}` : ''}`

            const themeObj = PLAY_THEMES.find(t => t.id === d.theme) || PLAY_THEMES[0]
            const diffLabel =
              d.difficulty === 'easy' ? 'Fácil' : d.difficulty === 'hard' ? 'Difícil' : 'Médio'

            const totalBar = Math.max(1, myScore + oppScore)
            const myBarPct = Math.round((myScore / totalBar) * 100)

            const statusBadge = isDeclined
              ? { label: '🚫 Recusado', cls: 'bg-slate-800/90 border-white/15 text-slate-300', pulse: false }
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
                whileHover={reducedMotion ? undefined : { y: -4 }}
                className={`group play-card relative rounded-2xl sm:rounded-[1.85rem] p-3.5 sm:p-5 border overflow-hidden flex flex-col justify-between gap-3 sm:gap-4 transition-all ${
                  won
                    ? 'border-amber-400/50 shadow-[0_14px_45px_-12px_rgba(251,191,36,0.28)]'
                    : !myTurnDone && !isCompleted && !isDeclined
                      ? 'border-cyan-400/40 hover:border-cyan-300/70 shadow-[0_14px_45px_-12px_rgba(34,211,238,0.22)]'
                      : 'border-white/15 hover:border-violet-400/55 shadow-[0_18px_45px_-18px_rgba(0,0,0,0.75)]'
                }`}
              >
                {/* Dual Volumetric Spotlights inside Card */}
                <div
                  className="pointer-events-none absolute -top-16 -left-16 w-48 h-48 rounded-full blur-3xl opacity-25 group-hover:opacity-45 transition-opacity"
                  style={{ background: won ? 'rgba(250,204,21,0.55)' : 'rgba(34,211,238,0.48)' }}
                />
                <div
                  className="pointer-events-none absolute -bottom-16 -right-16 w-48 h-48 rounded-full blur-3xl opacity-25 group-hover:opacity-45 transition-opacity"
                  style={{ background: oppWon ? 'rgba(250,204,21,0.55)' : 'rgba(236,72,153,0.45)' }}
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
                    {statusBadge.pulse && <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />}
                    {statusBadge.label}
                  </span>
                </div>

                {/* VS Dual Avatar Showcase */}
                <div className="relative z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:gap-3 py-0.5 sm:py-1">
                  {/* Left Fighter: You */}
                  <div className="play-subcard rounded-xl sm:rounded-2xl p-2 sm:p-3 flex flex-col items-center text-center gap-1.5 sm:gap-2 border border-cyan-400/20 bg-slate-950/55 min-w-0">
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
                        size="md"
                        isFloating={won || (!isCompleted && myTurnDone)}
                        animate={false}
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
                        <div className="text-[10px] font-bold text-emerald-300">🎯 Sua vez</div>
                      )}
                    </div>
                  </div>

                  {/* Center Kinetic VS Emblem */}
                  <div className="flex flex-col items-center justify-center gap-1">
                    <div className="relative flex items-center justify-center">
                      <div className="play-spin-slow absolute w-10 h-10 sm:w-12 sm:h-12 rounded-full border border-dashed border-violet-400/45" />
                      <div className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-violet-600 via-fuchsia-600 to-rose-500 border border-white/25 flex items-center justify-center shadow-[0_0_20px_rgba(168,85,247,0.5)] group-hover:scale-110 transition-transform">
                        <Swords size={14} className="text-white sm:w-4 sm:h-4" />
                      </div>
                    </div>
                    <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-[0.2em] text-slate-400">VS</span>
                  </div>

                  {/* Right Fighter: Opponent */}
                  <div className="play-subcard rounded-xl sm:rounded-2xl p-2 sm:p-3 flex flex-col items-center text-center gap-1.5 sm:gap-2 border border-pink-400/20 bg-slate-950/55 min-w-0">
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
                        size="md"
                        isFloating={oppWon}
                        animate={false}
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
                      className={`play-power-sheen flex-1 py-2.5 px-4 rounded-xl text-white text-xs font-black flex items-center justify-center gap-2 transition-all ${
                        isCompleted
                          ? 'bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-110 shadow-lg shadow-violet-950/50'
                          : !isReadOnly && !myTurnDone
                            ? 'bg-gradient-to-r from-emerald-500 via-cyan-500 to-blue-600 hover:brightness-110 shadow-lg shadow-cyan-950/50'
                            : 'bg-gradient-to-r from-violet-600/85 to-fuchsia-600/85 hover:brightness-110'
                      }`}
                    >
                      {isCompleted ? (
                        <>
                          <Trophy size={14} /> Ver Placar & Revisão
                        </>
                      ) : !isReadOnly && !myTurnDone ? (
                        <>
                          <Zap size={14} /> Jogar Meu Turno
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
                  Busque qualquer colega ativo pelo nome ou sobrenome.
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
              <label className="text-[11px] font-black uppercase tracking-wider text-slate-200 block">
                Buscar Colega (nome ou sobrenome)
              </label>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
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
                    autoFocus
                    className="w-full rounded-xl bg-slate-900/95 border border-white/20 pl-3.5 pr-8 py-2.5 text-sm text-white placeholder:text-slate-400"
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

              {/* Search Results Area */}
              <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-2.5 min-h-[140px] max-h-60 overflow-y-auto no-scrollbar">
                {searching ? (
                  <div className="h-32 flex flex-col items-center justify-center gap-2 text-slate-300 text-xs">
                    <Loader2 size={22} className="animate-spin text-violet-400" />
                    <span>Procurando alunos ativos...</span>
                  </div>
                ) : !hasSearched ? (
                  <div className="h-32 flex flex-col items-center justify-center text-center px-4 gap-1.5">
                    <Search size={22} className="text-violet-400/80" />
                    <p className="text-xs font-bold text-slate-200">
                      Nenhum aluno listado antes da busca
                    </p>
                    <p className="text-[11px] text-slate-300 leading-snug">
                      Digite o primeiro nome, sobrenome ou nome completo e clique em <strong>Buscar</strong>.
                    </p>
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="h-32 flex flex-col items-center justify-center text-center px-4 gap-1">
                    <p className="text-xs font-bold text-slate-200">
                      Nenhum aluno ativo encontrado para "{oppSearch.trim()}"
                    </p>
                    <p className="text-[11px] text-slate-300">
                      Tente buscar apenas por um sobrenome ou verifique a grafia.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-1 pb-1 text-[11px] font-bold text-slate-300">
                      <span>
                        {totalMatched === 1
                          ? '1 aluno ativo encontrado'
                          : `${totalMatched} alunos ativos encontrados`}
                      </span>
                      {totalMatched > searchResults.length && (
                        <span className="text-amber-300">Mostrando top {searchResults.length} — refine com sobrenome</span>
                      )}
                    </div>

                    {searchResults.map(c => {
                      const selected = oppId === c.id
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            playSfx.click()
                            setOppId(c.id)
                          }}
                          className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition-all cursor-pointer ${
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
              onThemeChange={setTheme}
              difficulty={difficulty}
              onDifficultyChange={setDifficulty}
              questionCount={questionCount}
              onQuestionCountChange={setQuestionCount}
              portalContainer={dialogContainer}
              onThemeOpenChange={setThemeSelectOpen}
            />

            {playConfigSummary?.rules?.allowStudentPowers === false ? (
              <div className="play-subcard rounded-2xl p-3 text-xs font-bold text-slate-300 border border-white/10">
                ⚡ Poderes desativados pela coordenação para duelos de alunos.
              </div>
            ) : (
              <PowerConfigSelector
                powersEnabled={powersEnabled}
                allowedPowers={allowedPowers}
                availablePowers={availableDuelPowers}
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
