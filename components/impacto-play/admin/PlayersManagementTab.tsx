'use client'

import React, { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Coins, Flame, Gift, Loader2, RotateCcw, Search, SlidersHorizontal, Trash2, Users, X, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'
import type { PlayAdminAuditEntry } from '@/lib/impacto-play/playConfig'

export interface AdminPlayerRow {
  player_id: string
  display_name: string
  turma: string
  serie: string
  level: number
  xp: number
  coins: number
  streak: number
  best_streak: number
  duel_wins: number
  total_wins?: number
  duels_played: number
  solo_duels_today: number
  quiz_stats?: {
    matchesPlayed: number
    wins: number
    xpEarned: number
    correctTotal: number
    accuracyPct: number
  }
  snake_stats?: {
    matchesPlayed: number
    wins: number
    xpEarned: number
    eliminationsTotal: number
    bestMass: number
  }
  selected_avatar_url: string
  selected_background_url?: string | null
  selected_border_url?: string | null
  equipped_passive_powers?: PassivePowerId[]
}

interface PlayersManagementTabProps {
  players: AdminPlayerRow[]
  turmas: string[]
  loading: boolean
  firstLoginCoins?: number
  onRefresh: (query?: string, turma?: string) => Promise<void>
  onAuditUpdate: (logs: PlayAdminAuditEntry[]) => void
}

export const PlayersManagementTab: React.FC<PlayersManagementTabProps> = ({
  players,
  turmas,
  loading,
  firstLoginCoins = 200,
  onRefresh,
  onAuditUpdate,
}) => {
  const [search, setSearch] = useState('')
  const [turmaFilter, setTurmaFilter] = useState('all')

  // Batch turma bonus
  const [batchTurma, setBatchTurma] = useState('')
  const [batchXp, setBatchXp] = useState(100)
  const [batchCoins, setBatchCoins] = useState(50)
  const [batchReason, setBatchReason] = useState('Bonificação coletiva por participação em aula')
  const [batchBusy, setBatchBusy] = useState(false)

  // Single player modal (<dialog>)
  const [editingPlayer, setEditingPlayer] = useState<AdminPlayerRow | null>(null)
  const [xpDelta, setXpDelta] = useState(0)
  const [coinsDelta, setCoinsDelta] = useState(0)
  const [streakVal, setStreakVal] = useState('')
  const [resetSoloToday, setResetSoloToday] = useState(false)
  const [adjustReason, setAdjustReason] = useState('')
  const [adjustBusy, setAdjustBusy] = useState(false)

  // Full student reset confirmation (<dialog>)
  const [resetTarget, setResetTarget] = useState<AdminPlayerRow | null>(null)
  const [grantStarterCoins, setGrantStarterCoins] = useState(false)
  const [resetReason, setResetReason] = useState('')
  const [resetConfirmChecked, setResetConfirmChecked] = useState(false)
  const [resetBusy, setResetBusy] = useState(false)

  const dialogRef = useRef<HTMLDialogElement>(null)
  const resetDialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg) return
    if (editingPlayer && !dlg.open) {
      dlg.showModal()
    } else if (!editingPlayer && dlg.open) {
      dlg.close()
    }
  }, [editingPlayer])

  useEffect(() => {
    const dlg = resetDialogRef.current
    if (!dlg) return
    if (resetTarget && !dlg.open) {
      dlg.showModal()
    } else if (!resetTarget && dlg.open) {
      dlg.close()
    }
  }, [resetTarget])

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void onRefresh(search, turmaFilter)
  }

  const openAdjustModal = (p: AdminPlayerRow) => {
    setEditingPlayer(p)
    setXpDelta(0)
    setCoinsDelta(0)
    setStreakVal('')
    setResetSoloToday(false)
    setAdjustReason('')
  }

  const openResetModal = (p: AdminPlayerRow) => {
    setEditingPlayer(null)
    setResetTarget(p)
    setGrantStarterCoins(false)
    setResetReason('')
    setResetConfirmChecked(false)
  }

  const handleConfirmResetPlayer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!resetTarget || !resetConfirmChecked) return
    setResetBusy(true)
    try {
      const res = await apiFetch('/api/impacto-play/admin/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_player',
          playerId: resetTarget.player_id,
          grantStarterCoins,
          reason: resetReason,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao zerar dados do aluno')
      toast.success(`Todos os dados de ${resetTarget.display_name} foram zerados!`)
      if (Array.isArray(json.auditLogs)) onAuditUpdate(json.auditLogs)
      setResetTarget(null)
      await onRefresh(search, turmaFilter)
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível zerar os dados do aluno.')
    } finally {
      setResetBusy(false)
    }
  }

  const handleApplyPlayerAdjust = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingPlayer) return
    setAdjustBusy(true)
    try {
      const res = await apiFetch('/api/impacto-play/admin/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'adjust_player',
          playerId: editingPlayer.player_id,
          xpDelta,
          coinsDelta,
          setStreak: streakVal.trim() === '' ? null : Number(streakVal),
          resetSoloToday,
          reason: adjustReason,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao ajustar jogador')
      toast.success(`Saldo de ${editingPlayer.display_name} atualizado!`)
      if (Array.isArray(json.auditLogs)) onAuditUpdate(json.auditLogs)
      setEditingPlayer(null)
      await onRefresh(search, turmaFilter)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao ajustar jogador.')
    } finally {
      setAdjustBusy(false)
    }
  }

  const handleBatchTurmaBonus = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!batchTurma) {
      toast.error('Selecione uma turma.')
      return
    }
    setBatchBusy(true)
    try {
      const res = await apiFetch('/api/impacto-play/admin/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'batch_turma_bonus',
          turmaNome: batchTurma,
          xpDelta: batchXp,
          coinsDelta: batchCoins,
          reason: batchReason,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao aplicar bônus')
      toast.success(`Bonificação aplicada para ${json.updatedCount} aluno(s) da turma ${batchTurma}!`)
      if (Array.isArray(json.auditLogs)) onAuditUpdate(json.auditLogs)
      await onRefresh(search, turmaFilter)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao bonificar turma.')
    } finally {
      setBatchBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Batch Turma Bonus Card */}
      <form onSubmit={handleBatchTurmaBonus} className="play-card rounded-3xl p-5 sm:p-6 space-y-4 border border-emerald-400/25">
        <div>
          <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
            <Gift size={18} className="text-emerald-300" />
            Bonificação Coletiva por Turma
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Premie (ou ajuste) todos os alunos ativos de uma turma de uma só vez por gincanas, projetos ou atividades em sala.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div className="space-y-1 lg:col-span-2">
            <label htmlFor="batch-turma" className="text-xs font-bold text-slate-200 block">
              Turma Alvo
            </label>
            <select
              id="batch-turma"
              value={batchTurma}
              onChange={e => setBatchTurma(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm font-bold"
            >
              <option value="">Selecione a turma...</option>
              {turmas.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="batch-xp" className="text-xs font-bold text-cyan-200 block">
              XP (+ ou -)
            </label>
            <input
              id="batch-xp"
              type="number"
              min={-20000}
              max={20000}
              value={batchXp}
              onChange={e => setBatchXp(Math.round(Number(e.target.value) || 0))}
              className="w-full rounded-xl px-3 py-2.5 text-sm font-black tabular-nums"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="batch-coins" className="text-xs font-bold text-amber-200 block">
              Moedas (+ ou -)
            </label>
            <input
              id="batch-coins"
              type="number"
              min={-20000}
              max={20000}
              value={batchCoins}
              onChange={e => setBatchCoins(Math.round(Number(e.target.value) || 0))}
              className="w-full rounded-xl px-3 py-2.5 text-sm font-black tabular-nums"
            />
          </div>

          <button
            type="submit"
            disabled={batchBusy || !batchTurma}
            className="h-[42px] px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:brightness-110 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
          >
            {batchBusy ? <Loader2 size={14} className="animate-spin" /> : <Gift size={14} />}
            <span>Aplicar à Turma</span>
          </button>
        </div>

        <div className="space-y-1">
          <label htmlFor="batch-reason" className="text-[11px] font-bold text-slate-300 block">
            Motivo / Registro na Auditoria
          </label>
          <input
            id="batch-reason"
            type="text"
            maxLength={140}
            value={batchReason}
            onChange={e => setBatchReason(e.target.value)}
            className="w-full rounded-xl px-3.5 py-2 text-xs font-semibold"
          />
        </div>
      </form>

      {/* Individual Search & Players Table */}
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <Users size={18} className="text-violet-300" />
              Ajuste Individual de Estudantes ({players.length})
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Adicione ou remova XP, Moedas, redefina Ofensiva ou zere o limite diário do Treino Solo.
            </p>
          </div>

          <search>
            <form onSubmit={handleFilterSubmit} className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <label htmlFor="admin-player-search" className="sr-only">
                  Buscar estudante
                </label>
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  id="admin-player-search"
                  type="search"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Nome, turma ou ID..."
                  className="rounded-xl pl-8 pr-3 py-2 text-xs font-semibold w-full sm:w-60"
                />
              </div>

              <label htmlFor="admin-player-turma" className="sr-only">
                Filtrar por turma
              </label>
              <select
                id="admin-player-turma"
                value={turmaFilter}
                onChange={e => {
                  const next = e.target.value
                  setTurmaFilter(next)
                  void onRefresh(search, next)
                }}
                className="rounded-xl px-3 py-2 text-xs font-bold"
              >
                <option value="all">Todas as turmas</option>
                {turmas.map(t => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black cursor-pointer"
              >
                Buscar
              </button>
            </form>
          </search>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="animate-spin text-violet-400" size={30} />
          </div>
        ) : players.length === 0 ? (
          <div className="play-subcard rounded-2xl p-8 text-center text-sm text-slate-300">
            Nenhum jogador encontrado para este filtro.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3">
            {players.map(p => (
              <div
                key={p.player_id}
                className="play-subcard rounded-2xl p-3 sm:p-4 flex items-center justify-between gap-2.5 sm:gap-3 border border-white/10"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarComposer
                    avatarUrl={p.selected_avatar_url}
                    backgroundUrl={p.selected_background_url}
                    borderUrl={p.selected_border_url}
                    passivePowerIds={p.equipped_passive_powers || []}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-black text-white truncate">{p.display_name}</div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {p.turma || p.serie || 'Estudante'} • Nível {p.level}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] font-extrabold tabular-nums">
                      <span className="text-cyan-300 inline-flex items-center gap-0.5">
                        <Zap size={11} /> {(p.xp || 0).toLocaleString('pt-BR')} XP
                      </span>
                      <span className="text-amber-300 inline-flex items-center gap-0.5">
                        <Coins size={11} /> {(p.coins || 0).toLocaleString('pt-BR')}
                      </span>
                      <span className="text-orange-300 inline-flex items-center gap-0.5">
                        <Flame size={11} /> {p.streak || 0}d
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] font-bold text-slate-400 tabular-nums">
                      <span className="text-violet-200/90">
                        ⚡ Quiz: {p.quiz_stats?.matchesPlayed ?? p.duels_played ?? 0}p · {p.quiz_stats?.wins ?? p.duel_wins ?? 0}V
                      </span>
                      <span className="text-emerald-200/90">
                        🐍 Snake: {p.snake_stats?.matchesPlayed ?? 0}p · {p.snake_stats?.wins ?? 0}V · {p.snake_stats?.eliminationsTotal ?? 0} abates
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openAdjustModal(p)}
                  className="px-3 py-2 rounded-xl bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/40 text-violet-100 text-xs font-black inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  <SlidersHorizontal size={13} />
                  <span>Ajustar</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Native <dialog> Modal for Individual Player Adjustment */}
      <dialog
        ref={dialogRef}
        aria-labelledby="adjust-player-dialog-title"
        onClose={() => setEditingPlayer(null)}
        className="play-dialog w-full"
      >
        {editingPlayer && (
          <form
            onSubmit={handleApplyPlayerAdjust}
            className="play-card rounded-3xl p-6 space-y-4 border border-white/20 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 id="adjust-player-dialog-title" className="text-lg font-black text-white play-display">
                  Ajustar Saldo: {editingPlayer.display_name}
                </h1>
                <p className="text-xs text-slate-300">
                  Atual: {editingPlayer.xp.toLocaleString('pt-BR')} XP (Nív. {editingPlayer.level}) •{' '}
                  {editingPlayer.coins.toLocaleString('pt-BR')} moedas • {editingPlayer.streak}d ofensiva
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPlayer(null)}
                aria-label="Fechar janela"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="adj-xp" className="text-xs font-bold text-cyan-200 block">
                  Adicionar / Remover XP
                </label>
                <input
                  id="adj-xp"
                  type="number"
                  autoFocus
                  min={-50000}
                  max={50000}
                  value={xpDelta}
                  onChange={e => setXpDelta(Math.round(Number(e.target.value) || 0))}
                  className="w-full rounded-xl px-3.5 py-2 text-sm font-black tabular-nums"
                />
                <div className="flex flex-wrap gap-1 pt-1">
                  {[-100, 50, 150, 500].map(v => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setXpDelta(cur => cur + v)}
                      className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-slate-200 cursor-pointer"
                    >
                      {v > 0 ? `+${v}` : v}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="adj-coins" className="text-xs font-bold text-amber-200 block">
                  Adicionar / Remover Moedas
                </label>
                <input
                  id="adj-coins"
                  type="number"
                  min={-50000}
                  max={50000}
                  value={coinsDelta}
                  onChange={e => setCoinsDelta(Math.round(Number(e.target.value) || 0))}
                  className="w-full rounded-xl px-3.5 py-2 text-sm font-black tabular-nums"
                />
                <div className="flex flex-wrap gap-1 pt-1">
                  {[-50, 25, 100, 300].map(v => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setCoinsDelta(cur => cur + v)}
                      className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-slate-200 cursor-pointer"
                    >
                      {v > 0 ? `+${v}` : v}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div className="space-y-1">
                <label htmlFor="adj-streak" className="text-xs font-bold text-orange-200 block">
                  Definir Ofensiva (dias) — opcional
                </label>
                <input
                  id="adj-streak"
                  type="number"
                  min={0}
                  max={3650}
                  value={streakVal}
                  onChange={e => setStreakVal(e.target.value)}
                  placeholder={`Manter (${editingPlayer.streak}d)`}
                  className="w-full rounded-xl px-3.5 py-2 text-xs font-bold"
                />
              </div>

              <label className="inline-flex items-center gap-2 pt-4 text-xs font-bold text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resetSoloToday}
                  onChange={e => setResetSoloToday(e.target.checked)}
                  className="accent-cyan-400"
                />
                <RotateCcw size={13} className="text-cyan-300" />
                <span>Zerar limite Solo hoje ({editingPlayer.solo_duels_today || 0})</span>
              </label>
            </div>

            <div className="space-y-1">
              <label htmlFor="adj-reason" className="text-xs font-bold text-slate-200 block">
                Motivo (registrado na auditoria)
              </label>
              <input
                id="adj-reason"
                type="text"
                maxLength={140}
                value={adjustReason}
                onChange={e => setAdjustReason(e.target.value)}
                placeholder="Ex: Destaque na Olimpíada de Matemática"
                className="w-full rounded-xl px-3.5 py-2 text-xs font-semibold"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                disabled={adjustBusy}
                onClick={() => openResetModal(editingPlayer)}
                className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
              >
                <Trash2 size={13} />
                <span>Zerar Tudo (Reiniciar do 0)</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingPlayer(null)}
                  className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={adjustBusy}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-pink-600 text-white text-xs font-black cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {adjustBusy && <Loader2 size={13} className="animate-spin" />}
                  <span>Confirmar Ajuste</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </dialog>

      {/* Native <dialog> Full Student Reset Confirmation */}
      <dialog
        ref={resetDialogRef}
        aria-labelledby="reset-player-dialog-title"
        onClose={() => setResetTarget(null)}
        className="play-dialog w-full"
      >
        {resetTarget && (
          <form
            onSubmit={handleConfirmResetPlayer}
            className="play-card rounded-3xl p-6 space-y-4 border border-rose-400/40 shadow-2xl max-w-lg mx-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/20 border border-rose-400/45 text-rose-300 flex items-center justify-center shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <h1 id="reset-player-dialog-title" className="text-lg font-black text-white play-display">
                    Zerar dados: {resetTarget.display_name}
                  </h1>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Atual: {resetTarget.xp.toLocaleString('pt-BR')} XP (Nív. {resetTarget.level}) •{' '}
                    {resetTarget.coins.toLocaleString('pt-BR')} moedas • {resetTarget.streak}d ofensiva
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                aria-label="Fechar janela"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="rounded-2xl bg-rose-950/40 border border-rose-400/25 p-3.5 text-xs text-slate-200 space-y-1.5">
              <div className="font-black text-rose-200">Esta ação reinicia o estudante completamente do 0:</div>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-300">
                <li>XP volta para <strong className="text-white">0</strong> e Nível para <strong className="text-white">1</strong>.</li>
                <li>Ofensiva (atual e recorde), vitórias e partidas (Quiz e Snake) voltam para <strong className="text-white">0</strong>.</li>
                <li>Histórico de duelos, partidas solo, salas ao vivo, partidas Snake e questões respondidas são apagados.</li>
                <li>Conquistas, missões, caixas de recompensa e itens comprados (Capivara e Garagem Snake) são removidos.</li>
              </ul>
            </div>

            <label className="play-subcard rounded-2xl p-3 border border-white/12 flex items-center justify-between gap-3 cursor-pointer">
              <div className="space-y-0.5">
                <div className="text-xs font-black text-white">Conceder moedas iniciais da escola</div>
                <p className="text-[11px] text-slate-400">
                  Se desmarcado, o saldo de moedas inicia em <strong className="text-white">0 🪙</strong>. Se marcado, inicia com <strong className="text-amber-200">{firstLoginCoins} 🪙</strong>.
                </p>
              </div>
              <input
                type="checkbox"
                checked={grantStarterCoins}
                onChange={e => setGrantStarterCoins(e.target.checked)}
                className="w-4 h-4 accent-amber-400 cursor-pointer shrink-0"
              />
            </label>

            <div className="space-y-1">
              <label htmlFor="reset-player-reason" className="text-xs font-bold text-slate-200 block">
                Motivo (registrado na auditoria)
              </label>
              <input
                id="reset-player-reason"
                type="text"
                maxLength={140}
                value={resetReason}
                onChange={e => setResetReason(e.target.value)}
                placeholder="Ex: Reinício completo para novo ciclo escolar / testes"
                className="w-full rounded-xl px-3.5 py-2 text-xs font-semibold"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-950/75 border border-rose-400/30 cursor-pointer">
              <input
                type="checkbox"
                checked={resetConfirmChecked}
                onChange={e => setResetConfirmChecked(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-rose-500 cursor-pointer shrink-0"
              />
              <span className="text-xs font-bold text-rose-100 leading-snug">
                Confirmo que desejo zerar todo o progresso, conquistas, histórico e itens comprados de{' '}
                <strong className="text-white">{resetTarget.display_name}</strong>.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                autoFocus
                onClick={() => setResetTarget(null)}
                disabled={resetBusy}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={resetBusy || !resetConfirmChecked}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer disabled:opacity-45 inline-flex items-center gap-1.5"
              >
                {resetBusy ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                <span>Zerar Tudo Agora</span>
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  )
}
