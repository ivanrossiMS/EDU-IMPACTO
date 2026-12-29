'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { Activity, Cpu, Gamepad2, History, Library, Loader2, RefreshCw, ShieldAlert, Sparkles, Swords, Tv, Users } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import type { PlayAdminAuditEntry } from '@/lib/impacto-play/playConfig'

interface SystemStats {
  totalStudents: number
  activeBankQuestions: number
  byOrigin: { ai: number; simulados: number; manual: number }
  completedDuels: number
  finishedLiveRooms: number
  activeLiveRooms: number
  completedSnakeMatches?: number
  activeSnakeRooms?: number
  aiCacheHits: number
  aiCalls: number
}

interface SystemAndAuditTabProps {
  stats: SystemStats | null
  auditLogs: PlayAdminAuditEntry[]
  onRefreshAll: () => Promise<void>
  onAuditUpdate: (logs: PlayAdminAuditEntry[]) => void
}

export const SystemAndAuditTab: React.FC<SystemAndAuditTabProps> = ({
  stats,
  auditLogs,
  onRefreshAll,
  onAuditUpdate,
}) => {
  const [syncingLevels, setSyncingLevels] = useState(false)
  const [closingRooms, setClosingRooms] = useState(false)

  const handleRecalculateLevels = async () => {
    setSyncingLevels(true)
    try {
      const res = await apiFetch('/api/impacto-play/admin/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'recalculate_levels' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao sincronizar níveis')
      toast.success(`Níveis sincronizados! ${json.fixedCount} perfil(is) atualizado(s).`)
      if (Array.isArray(json.auditLogs)) onAuditUpdate(json.auditLogs)
      await onRefreshAll()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao recalcular níveis.')
    } finally {
      setSyncingLevels(false)
    }
  }

  const handleCloseStaleRooms = async () => {
    setClosingRooms(true)
    try {
      const res = await apiFetch('/api/impacto-play/admin/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'close_stale_rooms' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao limpar salas antigas')
      toast.success(`${json.closedCount} sala(s) inativa(s) encerrada(s).`)
      if (Array.isArray(json.auditLogs)) onAuditUpdate(json.auditLogs)
      await onRefreshAll()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao encerrar salas.')
    } finally {
      setClosingRooms(false)
    }
  }

  const totalAiRequests = (stats?.aiCacheHits || 0) + (stats?.aiCalls || 0)
  const cacheRate = totalAiRequests > 0 ? Math.round(((stats?.aiCacheHits || 0) / totalAiRequests) * 100) : 100

  return (
    <div className="space-y-6">
      {/* Health KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 space-y-1.5 sm:space-y-2 border-t-2 border-t-cyan-400/60">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-xs font-extrabold uppercase text-slate-300">
            <span className="truncate">Estudantes Ativos</span>
            <Users size={14} className="text-cyan-300 shrink-0 sm:w-4 sm:h-4" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white play-display tabular-nums">
            {(stats?.totalStudents ?? 0).toLocaleString('pt-BR')}
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-400 leading-snug">Perfis no Play</p>
        </div>

        <div className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 space-y-1.5 sm:space-y-2 border-t-2 border-t-violet-400/60">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-xs font-extrabold uppercase text-slate-300">
            <span className="truncate">Banco Questões</span>
            <Library size={14} className="text-violet-300 shrink-0 sm:w-4 sm:h-4" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white play-display tabular-nums">
            {(stats?.activeBankQuestions ?? 0).toLocaleString('pt-BR')}
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-400 leading-snug truncate">
            IA {stats?.byOrigin.ai ?? 0} • Sim. {stats?.byOrigin.simulados ?? 0} • Man. {stats?.byOrigin.manual ?? 0}
          </p>
        </div>

        <div className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 space-y-1.5 sm:space-y-2 border-t-2 border-t-emerald-400/60">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-xs font-extrabold uppercase text-slate-300">
            <span className="truncate">Partidas &amp; Salas</span>
            <Swords size={14} className="text-emerald-300 shrink-0 sm:w-4 sm:h-4" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white play-display tabular-nums">
            {((stats?.completedDuels ?? 0) + (stats?.finishedLiveRooms ?? 0) + (stats?.completedSnakeMatches ?? 0)).toLocaleString('pt-BR')}
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-400 leading-snug truncate">
            Quiz {(stats?.completedDuels ?? 0) + (stats?.finishedLiveRooms ?? 0)} • Snake {stats?.completedSnakeMatches ?? 0} • Ativas {(stats?.activeLiveRooms ?? 0) + (stats?.activeSnakeRooms ?? 0)}
          </p>
        </div>

        <div className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 space-y-1.5 sm:space-y-2 border-t-2 border-t-amber-400/60">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-xs font-extrabold uppercase text-slate-300">
            <span className="truncate">Economia IA</span>
            <Cpu size={14} className="text-amber-300 shrink-0 sm:w-4 sm:h-4" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-amber-300 play-display tabular-nums">{cacheRate}%</div>
          <p className="text-[10px] sm:text-[11px] text-slate-400 leading-snug truncate">
            {stats?.aiCacheHits ?? 0} reuso(s) vs. {stats?.aiCalls ?? 0} IA
          </p>
        </div>
      </div>

      {/* Maintenance Tools */}
      <section className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3.5 sm:space-y-4">
        <div>
          <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
            <Activity size={18} className="text-emerald-300" />
            Manutenção &amp; Atalhos Operacionais
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Ferramentas rápidas para manter o módulo sincronizado e limpo.
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3">
          <button
            type="button"
            disabled={syncingLevels}
            onClick={handleRecalculateLevels}
            className="play-subcard hover:border-cyan-400/45 rounded-2xl p-3 sm:p-4 text-left space-y-1 sm:space-y-1.5 cursor-pointer transition-colors disabled:opacity-50"
          >
            <div className="text-xs font-black text-cyan-200 flex items-center gap-1.5">
              {syncingLevels ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              <span>Sincronizar Níveis (XP)</span>
            </div>
            <p className="text-[11px] text-slate-400">Recalcula o nível de todos os estudantes com base no XP unificado.</p>
          </button>

          <button
            type="button"
            disabled={closingRooms}
            onClick={handleCloseStaleRooms}
            className="play-subcard hover:border-rose-400/45 rounded-2xl p-3 sm:p-4 text-left space-y-1 sm:space-y-1.5 cursor-pointer transition-colors disabled:opacity-50"
          >
            <div className="text-xs font-black text-rose-200 flex items-center gap-1.5">
              {closingRooms ? <Loader2 size={14} className="animate-spin" /> : <ShieldAlert size={14} />}
              <span>Limpar Salas Travadas</span>
            </div>
            <p className="text-[11px] text-slate-400">Encerra salas Quiz e Snake abertas há mais de 30 min sem conclusão.</p>
          </button>

          <Link
            href="/impacto-play/banco"
            className="play-subcard hover:border-violet-400/45 rounded-2xl p-3 sm:p-4 text-left space-y-1 sm:space-y-1.5 transition-colors"
          >
            <div className="text-xs font-black text-violet-200 flex items-center gap-1.5">
              <Sparkles size={14} />
              <span>Banco de Questões</span>
            </div>
            <p className="text-[11px] text-slate-400">Revisar, editar ou gerar questões com IA BNCC (Quiz).</p>
          </Link>

          <Link
            href="/impacto-play/professor"
            className="play-subcard hover:border-amber-400/45 rounded-2xl p-3 sm:p-4 text-left space-y-1 sm:space-y-1.5 transition-colors"
          >
            <div className="text-xs font-black text-amber-200 flex items-center gap-1.5">
              <Tv size={14} />
              <span>Estúdio Quiz</span>
            </div>
            <p className="text-[11px] text-slate-400">Abrir Arena Kahoot da turma ou importar de Simulados.</p>
          </Link>

          <Link
            href="/impacto-play/snake"
            className="play-subcard hover:border-emerald-400/45 rounded-2xl p-3 sm:p-4 text-left space-y-1 sm:space-y-1.5 transition-colors"
          >
            <div className="text-xs font-black text-emerald-200 flex items-center gap-1.5">
              <Gamepad2 size={14} />
              <span>Arena Snake (Lousa)</span>
            </div>
            <p className="text-[11px] text-slate-400">Abrir salas do IMPACTO - Snake ou acompanhar partidas ao vivo.</p>
          </Link>
        </div>
      </section>

      {/* Audit Log */}
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <History size={18} className="text-cyan-300" />
              Histórico de Auditoria Administrativa ({auditLogs.length})
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Registro automático de alterações nas taxas de XP/Moedas, regras e bonificações manuais.
            </p>
          </div>
        </div>

        {auditLogs.length === 0 ? (
          <div className="play-subcard rounded-2xl p-6 text-center text-xs text-slate-400">
            Nenhuma alteração registrada ainda. As próximas ações aparecerão aqui.
          </div>
        ) : (
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {auditLogs.map(log => {
              const dt = new Date(log.createdAt)
              const formattedDate = Number.isNaN(dt.getTime())
                ? log.createdAt
                : dt.toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    year: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
              return (
                <div
                  key={log.id}
                  className="play-subcard rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border border-white/10"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-black text-white">{log.summary}</div>
                    <div className="text-[11px] text-slate-400">
                      Por <strong className="text-cyan-200">{log.adminName}</strong>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-slate-400 tabular-nums shrink-0">
                    {formattedDate}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
