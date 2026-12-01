'use client'
import { useSearchParams } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { useSupabaseArray } from '@/lib/useSupabaseCollection'
import { useApp } from '@/lib/context'
import { useSelectedStudent } from '@/lib/selectedStudentContext'
import { useData, EventoAgenda, newId } from '@/lib/dataContext'
import { useLocalStorage } from '@/lib/useLocalStorage'
import { useAgendaDigital } from '@/lib/agendaDigitalContext'
import React, { useState, useMemo, useEffect, useRef } from 'react'
import { Filter, Calendar, Sparkles, Smile, Star, Heart, Camera, Clock, MapPin, Loader2, Plus, Users, Globe, Edit2, Trash2, X, Upload, Search, UserCheck, Check, Eye, Info } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useAgendaRealtime } from '@/hooks/useAgendaRealtime'
import { TurmaDropdown } from '../components/TurmaDropdown'
import { useCollaboratorTurmas } from '../hooks/useCollaboratorTurmas'
import { SelecionarGruposModal } from '@/components/agenda/SelecionarGruposModal'
import { CalendarMonthToolbar } from '@/app/agenda-digital/components/agenda/CalendarMonthToolbar'
import { EVENTO_DESCRICAO_MAX_LENGTH, normalizeCalendarEvent, sanitizeEventDescription, getEventExclusiveUser, matchesExclusiveUser } from '@/lib/calendarEventUtils'

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

type TipoEvento = EventoAgenda['tipo']

const TIPO_CORES: Record<TipoEvento, string> = {
  aula: '#3b82f6', evento: '#f59e0b', prova: '#ef4444', reuniao: '#8b5cf6',
  feriado: '#6b7280', excursao: '#10b981', entrega: '#06b6d4', atividade: '#ec4899',
}
const TIPO_LABELS: Record<TipoEvento, string> = {
  aula: 'Aula', evento: 'Evento', prova: 'Prova/Avaliação', reuniao: 'Reunião',
  feriado: 'Feriado', excursao: 'Excursão', entrega: 'Entrega', atividade: 'Atividade'
}

function getDaysInMonth(year: number, month: number) { return new Date(year, month + 1, 0).getDate() }
function getFirstDayOfMonth(year: number, month: number) { return new Date(year, month, 1).getDay() }
function todayStr() {
  const h = new Date()
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`
}

interface SysUser { id: string; nome: string; email: string; cargo: string; perfil: string; status: 'ativo' | 'inativo'; twofa: boolean; ultimoAcesso: string }

// ── Visibilidade Selector (Interface Principal) ───────────────────────────────
function VisibilidadeSelector({
  turmasSel,
  usuarioSel,
  tipo,
  anoTodos,
  anosLetivos,
  onChangeAnoTodos,
  onOpenModal,
  onChangeTipo
}: {
  turmasSel: string[]
  usuarioSel: string
  tipo: '' | 'todos' | 'turmas' | 'usuario'
  anoTodos?: string
  anosLetivos?: string[]
  onChangeAnoTodos?: (ano: string) => void
  onOpenModal: (type: 'turmas' | 'usuario') => void
  onChangeTipo: (tipo: 'todos' | 'turmas' | 'usuario') => void
}) {
  const options = [
    { v: 'todos', label: 'Toda a instituição', short: 'Instituição', icon: Globe },
    { v: 'turmas', label: 'Grupos específicos', short: 'Grupos', icon: Users },
    { v: 'usuario', label: 'Usuário do sistema', short: 'Usuário', icon: UserCheck },
  ] as const

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="ad-vis-tabs">
        {options.map(opt => {
          const isActive = tipo === opt.v
          const IconComp = opt.icon
          return (
            <button
              key={opt.v}
              type="button"
              onClick={() => onChangeTipo(opt.v)}
              className={`ad-vis-tab-btn ${isActive ? 'active' : ''}`}
            >
              <span className="ad-vis-tab-icon">
                <IconComp size={14} strokeWidth={isActive ? 2.4 : 2} />
              </span>
              <span className="ad-vis-label-full">{opt.label}</span>
              <span className="ad-vis-label-short">{opt.short}</span>
            </button>
          )
        })}
      </div>

      {!tipo && (
        <div
          style={{
            padding: '11px 14px',
            background: 'rgba(245, 158, 11, 0.06)',
            borderRadius: 12,
            border: '1px dashed rgba(245, 158, 11, 0.35)',
            display: 'flex',
            alignItems: 'center',
            gap: 10
          }}
        >
          <div style={{ width: 26, height: 26, borderRadius: 8, background: 'rgba(245, 158, 11, 0.14)', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Info size={14} strokeWidth={2.4} />
          </div>
          <span style={{ fontSize: 12, color: '#b45309', fontWeight: 700, lineHeight: 1.35 }}>
            Selecione uma opção de público-alvo acima (Obrigatório).
          </span>
        </div>
      )}

      {tipo === 'todos' && (
        <div className="ad-vis-panel-all">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(16, 185, 129, 0.14)', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Globe size={15} strokeWidth={2.3} />
            </div>
            <span style={{ fontSize: 12, color: '#047857', fontWeight: 700, lineHeight: 1.3 }}>
              Visível para todos os usuários ativos no ano letivo selecionado.
            </span>
          </div>
          {anosLetivos && anosLetivos.length > 0 && onChangeAnoTodos && (
            <select
              className="form-select ad-ev-input"
              style={{
                border: '1.5px solid rgba(16, 185, 129, 0.35)',
                background: '#ffffff',
                color: '#065f46',
                fontWeight: 700,
                cursor: 'pointer'
              }}
              value={anoTodos || ''}
              onChange={(e) => onChangeAnoTodos(e.target.value)}
            >
              <option value="">Selecione o Ano Letivo (Obrigatório)</option>
              {anosLetivos.map(a => <option key={a} value={a}>Ano Letivo {a}</option>)}
            </select>
          )}
        </div>
      )}

      {tipo === 'turmas' && (
        <button
          type="button"
          onClick={() => onOpenModal('turmas')}
          className="ad-vis-picker-card"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
            <div style={{
              width: 34, height: 34, borderRadius: 10,
              background: turmasSel.length > 0 ? 'rgba(99, 102, 241, 0.12)' : '#f1f5f9',
              color: turmasSel.length > 0 ? '#4f46e5' : '#64748b',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
            }}>
              <Users size={16} strokeWidth={2.2} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1, textAlign: 'left' }}>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {turmasSel.length === 0 ? 'Nenhum grupo selecionado' : `${turmasSel.length} grupo(s) selecionado(s)`}
              </span>
              <span style={{ fontSize: 11, color: '#64748b', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {turmasSel.length === 0 ? 'Clique para selecionar turmas ou equipes' : turmasSel.join(', ')}
              </span>
            </div>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 10px', borderRadius: 8, background: 'rgba(99, 102, 241, 0.08)', color: '#4f46e5', fontSize: 11.5, fontWeight: 800, flexShrink: 0 }}>
            <Search size={13} strokeWidth={2.3} />
            <span>Selecionar</span>
          </div>
        </button>
      )}

      {tipo === 'usuario' && (
        <button
          type="button"
          onClick={() => onOpenModal('usuario')}
          className="ad-vis-picker-card"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
            <div style={{
              width: 34, height: 34, borderRadius: 10,
              background: usuarioSel && usuarioSel !== 'Todos' ? 'rgba(99, 102, 241, 0.12)' : '#f1f5f9',
              color: usuarioSel && usuarioSel !== 'Todos' ? '#4f46e5' : '#64748b',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
            }}>
              <UserCheck size={16} strokeWidth={2.2} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1, textAlign: 'left' }}>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {usuarioSel === 'Todos' || !usuarioSel ? 'Selecionar Usuário' : usuarioSel}
              </span>
              <span style={{ fontSize: 11, color: '#64748b', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {usuarioSel === 'Todos' || !usuarioSel ? 'Clique para buscar um usuário específico' : 'Usuário destinatário selecionado'}
              </span>
            </div>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 10px', borderRadius: 8, background: 'rgba(99, 102, 241, 0.08)', color: '#4f46e5', fontSize: 11.5, fontWeight: 800, flexShrink: 0 }}>
            <Search size={13} strokeWidth={2.3} />
            <span>Buscar</span>
          </div>
        </button>
      )}
    </div>
  )
}

const BLANK_EVENTO: Omit<EventoAgenda, 'id' | 'createdAt'> & { dataFim?: string } = {
  titulo: '', descricao: '', tipo: 'evento', data: '', horaInicio: '', horaFim: '',
  turmas: [], local: '', cor: '#f59e0b', recorrente: false, criadoPor: '',
  confirmacaoNecessaria: false, confirmados: [], unidade: '',
  diaTodo: false, dataFim: ''
}

function computeEventDateRange(start?: string, end?: string) {
  if (!start || !/^\d{4}-\d{2}-\d{2}$/.test(start)) {
    return { isMultiDay: false, hasWeekend: false, allDates: [] as string[], weekdayDates: [] as string[], weekendDates: [] as string[] }
  }
  if (!end || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end <= start) {
    const d = new Date(start + 'T12:00:00')
    if (isNaN(d.getTime())) {
      return { isMultiDay: false, hasWeekend: false, allDates: [] as string[], weekdayDates: [] as string[], weekendDates: [] as string[] }
    }
    const dow = d.getDay()
    const isWknd = dow === 0 || dow === 6
    return {
      isMultiDay: false,
      hasWeekend: isWknd,
      allDates: [start],
      weekdayDates: isWknd ? [] : [start],
      weekendDates: isWknd ? [start] : [],
    }
  }
  const startYear = parseInt(start.slice(0, 4), 10)
  const endYear = parseInt(end.slice(0, 4), 10)
  if (startYear < 1900 || endYear > 2100) {
    return { isMultiDay: false, hasWeekend: false, allDates: [start], weekdayDates: [start], weekendDates: [] as string[] }
  }
  const allDates: string[] = []
  const weekdayDates: string[] = []
  const weekendDates: string[] = []
  const curr = new Date(start + 'T12:00:00')
  const last = new Date(end + 'T12:00:00')
  if (isNaN(curr.getTime()) || isNaN(last.getTime())) {
    return { isMultiDay: false, hasWeekend: false, allDates: [start], weekdayDates: [start], weekendDates: [] as string[] }
  }
  let steps = 0
  while (curr <= last && steps < 400) {
    const yyyy = curr.getFullYear()
    const mm = String(curr.getMonth() + 1).padStart(2, '0')
    const dd = String(curr.getDate()).padStart(2, '0')
    const dateStr = `${yyyy}-${mm}-${dd}`
    const dow = curr.getDay()
    allDates.push(dateStr)
    if (dow === 0 || dow === 6) {
      weekendDates.push(dateStr)
    } else {
      weekdayDates.push(dateStr)
    }
    curr.setDate(curr.getDate() + 1)
    steps++
  }
  return {
    isMultiDay: allDates.length > 1,
    hasWeekend: weekendDates.length > 0,
    allDates,
    weekdayDates,
    weekendDates,
  }
}

// Caches removidos: utilizando API otimizada de aniversariantes

export default function ADCalendarioPage() {
  const { cfgCalendarioLetivo = [] } = useData()
  const [eventosAgenda, setEventosAgenda, { setLocal: setLocalEventos }] = useSupabaseArray<EventoAgenda>('agenda/eventos')
  const [turmas] = useSupabaseArray<any>('turmas')

  useAgendaRealtime({
    table: 'eventos_agenda',
    toastConfig: {
      enabled: true,
      insertMessage: (doc) => `Novo evento: ${doc.titulo || 'Sem título'}`,
      updateMessage: (doc) => `Evento atualizado: ${doc.titulo || 'Sem título'}`,
      icon: <Calendar size={18} color="#6366f1" />
    },
    onInsert: ({ new: newEvento }) => {
      const normalized = normalizeCalendarEvent(newEvento)
      if (setLocalEventos) {
        setLocalEventos((prev: any) => {
          if (prev.some((p: any) => p.id === normalized.id)) return prev;
          return [...prev, normalized];
        });
      }
    },
    onUpdate: ({ new: updatedEvento }) => {
      const normalized = normalizeCalendarEvent(updatedEvento)
      if (setLocalEventos) {
        setLocalEventos((prev: any) => prev.map((p: any) => p.id === normalized.id ? { ...p, ...normalized } : p));
      }
    },
    onDelete: ({ old }) => {
      if (setLocalEventos) {
        setLocalEventos((prev: any) => prev.filter((p: any) => p.id !== old?.id));
      }
    }
  });
  
  const {
    effectiveUser,
    isMirrorMode: isMirroring,
    isMasterAdmin,
    isEquipeEscolar,
    turmas: vinculatedTurmas,
    turmasDoAno,
    userGroups,
    vinculatedGroups,
    groupsDoAno,
    activeTurmas,
    activeGrupos,
    turmaOptions,
    selectedTurmaId,
    setSelectedTurmaId,
    selectedTurmaName,
    selectedAno,
    setSelectedAno,
    anosLetivos,
    anoVigente,
    isLoading: isLoadingTurmas
  } = useCollaboratorTurmas({ includeGroups: true })

  const [sysUsers] = useSupabaseArray<any>('configuracoes/usuarios?type=colaboradores&limit=1000')
  const usuariosAtivos = sysUsers || []
  const { chatGroups = [] } = useAgendaDigital()
  const searchParams = useSearchParams()

  const hoje = new Date()
  const [viewDate, setViewDate] = useState(new Date(hoje.getFullYear(), hoje.getMonth(), 1))
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [filtroTipo, setFiltroTipo] = useState<TipoEvento | 'todos'>('todos')
  const [mostrarTodos, setMostrarTodos] = useState(false)
  const [showModal, setShowModal] = useState(false)
  const [showSelectionModal, setShowSelectionModal] = useState<{ open: boolean, type: 'turmas' | 'usuario' }>({ open: false, type: 'turmas' })
  const [searchTermSelection, setSearchTermSelection] = useState('')
  const [modalAnoLetivo, setModalAnoLetivo] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Omit<EventoAgenda, 'id' | 'createdAt'> & { dataFim?: string }>(BLANK_EVENTO)
  const [ignorarFimDeSemana, setIgnorarFimDeSemana] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const [visibilidade, setVisibilidade] = useState<{ tipo: '' | 'todos' | 'turmas' | 'usuario'; turmasSel: string[]; usuario: string; usuarioId: string; usuarioEmail: string; anoTodos: string }>({
    tipo: '', turmasSel: [], usuario: 'Todos', usuarioId: '', usuarioEmail: '', anoTodos: ''
  })

  const dateRangeInfo = useMemo(() => computeEventDateRange(form.data, form.dataFim), [form.data, form.dataFim])

  const isPublicoAlvoValido = useMemo(() => {
    if (!visibilidade.tipo) return false
    if (visibilidade.tipo === 'todos') return anosLetivos.length === 0 || Boolean(visibilidade.anoTodos)
    if (visibilidade.tipo === 'turmas') return visibilidade.turmasSel.length > 0
    if (visibilidade.tipo === 'usuario') return Boolean(visibilidade.usuario && visibilidade.usuario !== 'Todos')
    return false
  }, [visibilidade, anosLetivos])

  const isSaveEnabled = useMemo(() => {
    if (isSaving) return false
    if (!isPublicoAlvoValido) return false
    if (!editingId && ignorarFimDeSemana && dateRangeInfo.isMultiDay && dateRangeInfo.hasWeekend && dateRangeInfo.weekdayDates.length === 0) {
      return false
    }
    return true
  }, [isSaving, isPublicoAlvoValido, editingId, ignorarFimDeSemana, dateRangeInfo])

  const queryId = searchParams?.get('id')
  const queryData = searchParams?.get('data')
  const [highlightedEventId, setHighlightedEventId] = useState<string | null>(null)
  const hasAutoOpenedEvent = useRef(false)

  useEffect(() => {
    if ((!queryId && !queryData) || hasAutoOpenedEvent.current) return

    const navigateToEvent = (ev: any) => {
      hasAutoOpenedEvent.current = true
      setHighlightedEventId(String(ev.id))
      if (ev.data) {
        const parts = String(ev.data).split('-')
        if (parts.length >= 2) {
          const evYear = parseInt(parts[0], 10)
          const evMonth = parseInt(parts[1], 10) - 1
          if (!isNaN(evYear) && !isNaN(evMonth)) {
            setViewDate(new Date(evYear, evMonth, 1))
          }
        }
        if (ev.data < todayStr()) {
          setMostrarTodos(true)
        }
        setSelectedDay(ev.data)
      }
      setTimeout(() => {
        const el = document.getElementById(`evento-${ev.id}`)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }, 450)
    }

    const cleanQueryId = queryId
      ? String(queryId).replace(/-reminder.*$/, '').replace(/-\d+$/, '').trim()
      : ''

    if (cleanQueryId && !cleanQueryId.startsWith('cal_')) {
      const target = (eventosAgenda || []).find((e: any) => String(e.id) === cleanQueryId)
      if (target) {
        navigateToEvent(target)
        return
      }
      fetch(`/api/agenda/eventos?id=${encodeURIComponent(cleanQueryId)}`)
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (data && Array.isArray(data) && data.length > 0) {
            const ev = data[0]
            setLocalEventos?.(prev => {
              const current = prev || []
              if (current.some((c: any) => String(c.id) === String(ev.id))) return current
              return [ev, ...current]
            })
            navigateToEvent(ev)
          }
        })
        .catch(err => console.error('Erro ao buscar evento por id:', err))
    } else if (queryData) {
      hasAutoOpenedEvent.current = true
      const parts = String(queryData).split('-')
      if (parts.length >= 2) {
        const evYear = parseInt(parts[0], 10)
        const evMonth = parseInt(parts[1], 10) - 1
        if (!isNaN(evYear) && !isNaN(evMonth)) {
          setViewDate(new Date(evYear, evMonth, 1))
        }
      }
      if (queryData < todayStr()) {
        setMostrarTodos(true)
      }
      setSelectedDay(queryData)
    }
  }, [queryId, queryData, eventosAgenda, setLocalEventos])

  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()
  const daysInMonth = getDaysInMonth(year, month)
  const firstDay = getFirstDayOfMonth(year, month)
  const today = todayStr()

  const getDateStr = (d: number) => `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

  // Filter events targeted to this student's class
  
  const eventosFiltrados = useMemo(() => {
    const norm = (s: any) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

    return (eventosAgenda || []).filter(e => {
      if (filtroTipo !== 'todos' && e.tipo !== filtroTipo) return false

      // 1. Mensagem/Evento direcionado exclusivamente a um único usuário
      const exclusiveUser = getEventExclusiveUser(e)
      if (exclusiveUser) {
        return matchesExclusiveUser(e, effectiveUser)
      }

      let targets: any = e.turmas || []
      if (typeof targets === 'string') {
        try { targets = JSON.parse(targets) } catch(err) { targets = [targets] }
      }
      if (!Array.isArray(targets)) targets = []

      if (targets.length === 0) return false

      // 2. Eventos gerais com ano (ex: TODOS:2026)
      const targetTodosAno = targets.find((t: string) => typeof t === 'string' && t.toUpperCase().startsWith('TODOS:'))
      if (targetTodosAno) {
        const anoTarget = targetTodosAno.split(':')[1]
        if (selectedAno !== 'todos' && selectedAno !== anoTarget) return false
        return true
      }

      // 3. Eventos gerais para toda a escola
      const isGlobalEvent = targets.some((t: any) => {
        const tl = norm(t)
        return tl === 'todos' || tl === 'toda a escola' || tl === 'todas'
      })
      if (isGlobalEvent) return true

      // 4. Se for Administrador Master e "Todos" estiver selecionado
      if (isMasterAdmin && selectedTurmaId === 'all') {
        return true
      }

      // 5. Alvos ativos a considerar conforme a seleção do usuário
      const targetTurmasToMatch = selectedTurmaId === 'all' ? turmasDoAno : activeTurmas
      const targetGruposToMatch = selectedTurmaId === 'all' ? groupsDoAno : activeGrupos

      // Match com as turmas vinculadas
      const matchTurma = targets.some((tc: any) => {
        const tclNorm = norm(tc)
        const tclStr = String(tc).trim()
        return targetTurmasToMatch.some(at => {
          const atId = String(at.id || '').trim()
          const atCod = String(at.codigo || '').trim()
          const atNomeNorm = norm(at.nome)
          return (
            (atId && atId === tclStr) ||
            (atCod && atCod === tclStr) ||
            (atNomeNorm && tclNorm && atNomeNorm === tclNorm)
          )
        })
      })
      if (matchTurma) return true

      // Match com os grupos vinculados
      const matchGrupo = targets.some((tc: any) => {
        const tclNorm = norm(tc)
        const tclStr = String(tc).trim()
        return targetGruposToMatch.some((ag: any) => {
          const agId = String(ag.id || '').trim()
          const agSync = String(ag.syncId || '').replace(/^sync-/, '').trim()
          const agNomeNorm = norm(ag.nome)
          return (
            (agId && agId === tclStr) ||
            (agSync && agSync === tclStr) ||
            (agNomeNorm && tclNorm && agNomeNorm === tclNorm)
          )
        })
      })
      if (matchGrupo) return true

      return false
    })
  }, [eventosAgenda, filtroTipo, effectiveUser, selectedAno, selectedTurmaId, isMasterAdmin, turmasDoAno, activeTurmas, groupsDoAno, activeGrupos])


  const eventosPorDia = (dateStr: string) => eventosFiltrados.filter(e => e.data === dateStr)
  const selectedEvents = selectedDay ? eventosPorDia(selectedDay) : []

  const handleAdd = async () => {
    if (isSaving) return
    if (!form.titulo.trim() || !form.data) return
    if (!visibilidade.tipo) {
      alert('Selecione o público-alvo do evento.')
      return
    }
    if (visibilidade.tipo === 'todos' && anosLetivos.length > 0 && !visibilidade.anoTodos) {
      alert('Selecione um Ano Letivo para Toda a instituição.')
      return
    }
    if (visibilidade.tipo === 'turmas' && visibilidade.turmasSel.length === 0) {
      alert('Selecione pelo menos um grupo ou turma para o público-alvo.')
      return
    }
    if (visibilidade.tipo === 'usuario' && (!visibilidade.usuario || visibilidade.usuario === 'Todos')) {
      alert('Selecione um usuário para o público-alvo.')
      return
    }
    const turmasList = visibilidade.tipo === 'turmas' ? visibilidade.turmasSel
      : visibilidade.tipo === 'todos' ? [`TODOS:${visibilidade.anoTodos}`]
      : []
    const cleanDescricao = sanitizeEventDescription(form.descricao)
    const previousEventos = eventosAgenda

    setIsSaving(true)
    try {
      if (editingId) {
        const existingEv = (eventosAgenda || []).find((e: any) => e.id === editingId)
        const updatedEvento: EventoAgenda = {
          ...(existingEv || ({} as any)),
          ...form,
          titulo: form.titulo.trim(),
          descricao: cleanDescricao,
          local: (form.local || '').trim(),
          id: editingId,
          dataFim: undefined,
          cor: TIPO_CORES[form.tipo] ?? '#f59e0b',
          turmas: turmasList,
          destino: visibilidade.tipo === 'todos' ? 'todos' : 'selecionados',
          ...(visibilidade.tipo === 'usuario'
            ? {
                visibilidadeUsuario: visibilidade.usuario,
                visibilidadeUsuarioId: visibilidade.usuarioId || null,
                visibilidadeUsuarioEmail: visibilidade.usuarioEmail || null,
              } as any
            : {
                visibilidadeUsuario: null,
                visibilidadeUsuarioId: null,
                visibilidadeUsuarioEmail: null,
              }),
        } as any
        if (setLocalEventos) {
          setLocalEventos((prev: any) => prev.map((e: any) => e.id === editingId ? updatedEvento : e))
        } else {
          setEventosAgenda((prev: any) => prev.map((e: any) => e.id === editingId ? updatedEvento : e))
        }
        const res = await fetch('/api/agenda/eventos', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatedEvento),
        })
        if (!res.ok) {
          throw new Error(await res.text().catch(() => 'Falha ao atualizar evento'))
        }
      } else {
        const range = computeEventDateRange(form.data, form.dataFim)
        const datesToCreate = (ignorarFimDeSemana && range.isMultiDay && range.hasWeekend)
          ? range.weekdayDates
          : (range.allDates.length > 0 ? range.allDates : [form.data])

        if (datesToCreate.length === 0) {
          alert('O intervalo selecionado contém apenas finais de semana. Desmarque a opção "Não inserir nos finais de semana" ou escolha outro período.')
          return
        }

        const creatorName =
          form.criadoPor && form.criadoPor !== 'Usuário'
            ? form.criadoPor
            : (effectiveUser?.nome || '')
        const novosEventos = datesToCreate.map(d => ({
          ...form,
          titulo: form.titulo.trim(),
          descricao: cleanDescricao,
          local: (form.local || '').trim(),
          criadoPor: creatorName,
          usuarioId: effectiveUser?.id || undefined,
          usuarioNome: creatorName || undefined,
          usuarioCargo: effectiveUser?.cargo || effectiveUser?.perfil || undefined,
          data: d,
          dataFim: undefined,
          cor: TIPO_CORES[form.tipo] ?? '#f59e0b',
          turmas: turmasList,
          destino: visibilidade.tipo === 'todos' ? 'todos' : 'selecionados',
          id: newId('EV'),
          createdAt: new Date().toISOString(),
          ...(visibilidade.tipo === 'usuario'
            ? {
                visibilidadeUsuario: visibilidade.usuario,
                visibilidadeUsuarioId: visibilidade.usuarioId || null,
                visibilidadeUsuarioEmail: visibilidade.usuarioEmail || null,
              } as any
            : {
                visibilidadeUsuario: null,
                visibilidadeUsuarioId: null,
                visibilidadeUsuarioEmail: null,
              }),
        }))
        if (setLocalEventos) {
          setLocalEventos((prev: any) => [...(prev || []), ...novosEventos])
        } else {
          setEventosAgenda((prev: any) => [...(prev || []), ...novosEventos])
        }
        const res = await fetch('/api/agenda/eventos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(novosEventos),
        })
        if (!res.ok) {
          throw new Error(await res.text().catch(() => 'Falha ao salvar novos eventos'))
        }
      }
      setForm({ ...BLANK_EVENTO, data: form.data })
      setIgnorarFimDeSemana(false)
      setVisibilidade({ tipo: '', turmasSel: [], usuario: 'Todos', usuarioId: '', usuarioEmail: '', anoTodos: '' })
      setEditingId(null)
      setShowModal(false)
    } catch (err) {
      console.error('[Calendario Colaborador] Erro ao salvar evento:', err)
      if (setLocalEventos) {
        setLocalEventos(previousEventos)
      }
      alert('Não foi possível salvar o evento no servidor. Verifique sua conexão e tente novamente.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (setLocalEventos) {
      setLocalEventos((prev: any) => (prev || []).filter((e: any) => e.id !== id))
    }
    try {
      const res = await fetch(`/api/agenda/eventos?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (!res.ok) {
        console.error('[Calendario Colaborador] Erro ao excluir no servidor:', await res.text())
      }
    } catch (err) {
      console.error('[Calendario Colaborador] Erro de rede ao excluir evento:', err)
    }
  }

  const handleEdit = (ev: EventoAgenda) => {
    setForm({
      titulo: ev.titulo || '', descricao: ev.descricao || '', tipo: ev.tipo, data: ev.data,
      horaInicio: ev.horaInicio || '', horaFim: ev.horaFim || '', local: ev.local || '',
      cor: ev.cor, recorrente: ev.recorrente, criadoPor: ev.criadoPor || '',
      confirmacaoNecessaria: ev.confirmacaoNecessaria, confirmados: ev.confirmados || [],
      unidade: ev.unidade || '', turmas: [],
      diaTodo: (ev as any).diaTodo || false,
      dataFim: '',
    })
    setIgnorarFimDeSemana(false)
    let t: '' | 'todos' | 'turmas' | 'usuario' = '';
    let turmasSel: string[] = [];
    let usuarioStr = 'Todos';
    let usuarioIdStr = '';
    let usuarioEmailStr = '';
    let anoTodosStr = '';

    const exclusiveUser = getEventExclusiveUser(ev)
    if (exclusiveUser) {
      t = 'usuario';
      usuarioStr = exclusiveUser.nome || 'Todos';
      usuarioIdStr = exclusiveUser.id || '';
      usuarioEmailStr = exclusiveUser.email || '';
    } else if (ev.turmas && ev.turmas.length > 0) {
      if (ev.turmas[0].startsWith('TODOS:')) {
        t = 'todos';
        anoTodosStr = ev.turmas[0].split(':')[1];
      } else if (ev.turmas[0] === 'TODOS' || ev.turmas[0] === 'TODA A ESCOLA' || ev.turmas[0] === 'TODAS') {
        t = 'todos';
      } else {
        t = 'turmas';
        turmasSel = ev.turmas;
      }
    }

    setVisibilidade({ tipo: t, turmasSel, usuario: usuarioStr, usuarioId: usuarioIdStr, usuarioEmail: usuarioEmailStr, anoTodos: anoTodosStr })
    setEditingId(ev.id)
    setShowModal(true)
  }

  const openNewEventoForDay = (dateStr: string) => {
    setForm({ ...BLANK_EVENTO, data: dateStr })
    setIgnorarFimDeSemana(false)
    setVisibilidade({ tipo: '', turmasSel: [], usuario: 'Todos', usuarioId: '', usuarioEmail: '', anoTodos: '' })
    setEditingId(null)
    setShowModal(true)
  }

  const proximosEventos = eventosFiltrados
    .filter(e => e.data > today)
    .sort((a, b) => (a.data + a.horaInicio) < (b.data + b.horaInicio) ? -1 : 1)
    .slice(0, 5)

  const [rawAniversariantes, setRawAniversariantes] = useState<any[]>([])
  const [loadingNivers, setLoadingNivers] = useState(false)
  const rawNiversCacheRef = useRef<Record<number, any[]>>({})

  useEffect(() => {
    const mesView = month + 1

    if (rawNiversCacheRef.current[mesView]) {
      setRawAniversariantes(rawNiversCacheRef.current[mesView])
      setLoadingNivers(false)
      return
    }

    let isCancelled = false
    const fetchNivers = async () => {
      setLoadingNivers(true)
      try {
        const req = await fetch(`/api/agenda/aniversariantes?mes=${mesView}&_t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' }
        })
        if (!req.ok) throw new Error('Falha ao buscar aniversariantes')
        const todos = await req.json()
        if (isCancelled) return
        
        const list = Array.isArray(todos) ? todos : []
        rawNiversCacheRef.current[mesView] = list
        setRawAniversariantes(list)
      } catch (e) {
        console.error('Erro ao buscar aniversariantes:', e)
      } finally {
        if (!isCancelled) setLoadingNivers(false)
      }
    }

    fetchNivers()
    return () => { isCancelled = true }
  }, [month])

  // Filtragem dos aniversariantes do mês vinculados ao professor (ou da turma/grupo selecionado)
  const aniversariantes = useMemo(() => {
    const mesView = month + 1
    const norm = (s: any) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

    // Alvos para filtro de aniversariantes: se 'all', turmas e grupos vinculados deste ano; se específico, o selecionado
    const targetTurmas = selectedTurmaId === 'all' ? turmasDoAno : activeTurmas
    const targetGrupos = selectedTurmaId === 'all' ? groupsDoAno : activeGrupos

    return (rawAniversariantes || []).filter((p: any) => {
      const data = p.dataNasc || p.data_nascimento || p.nascimento
      if (!data) return false

      let m = -1
      if (data.includes('-')) m = parseInt(data.split('-')[1])
      else if (data.includes('/')) m = parseInt(data.split('/')[1])
      if (m !== mesView) return false

      // Professores e equipe escolar visíveis para integração da equipe
      if (p.tipo !== 'Aluno') {
        return true
      }

      // Se for Administrador Master e "Todos" estiver selecionado, exibe todos os alunos das turmas do ano
      if (isMasterAdmin && selectedTurmaId === 'all') {
        return true
      }

      // Alunos: verificar se pertencem às turmas vinculadas do professor
      const pTurmaRaw = String(p.turma || p.dados?.turma || '').trim()
      const pTurmaNomeNorm = norm(p.turma_nome || p.turmaNome || p.dados?.turma_nome || '')
      const pTurmaRawNorm = norm(pTurmaRaw)
      const pTurmasArr = Array.isArray(p.turmas) ? p.turmas : []

      // 1. Match com as turmas vinculadas
      const matchTurma = targetTurmas.some(at => {
        const atId = String(at.id || '').trim()
        const atCodigo = String(at.codigo || '').trim()
        const atNomeNorm = norm(at.nome)

        return (
          (pTurmaRaw && (pTurmaRaw === atId || pTurmaRaw === atCodigo)) ||
          (pTurmaRawNorm && (pTurmaRawNorm === atNomeNorm || pTurmaRawNorm.includes(atNomeNorm) || atNomeNorm.includes(pTurmaRawNorm))) ||
          (pTurmaNomeNorm && (pTurmaNomeNorm === atNomeNorm || pTurmaNomeNorm.includes(atNomeNorm) || atNomeNorm.includes(pTurmaNomeNorm))) ||
          pTurmasArr.some((pt: any) => {
            const ptStr = String(pt).trim()
            const ptNorm = norm(pt)
            return ptStr === atId || ptStr === atCodigo || (ptNorm && (ptNorm === atNomeNorm || ptNorm.includes(atNomeNorm) || atNomeNorm.includes(ptNorm)))
          })
        )
      })

      if (matchTurma) return true

      // 2. Match com grupos vinculados onde o aluno é membro
      const pIdClean = String(p.id || '').replace(/^(a_|_ALU)/, '').trim().toLowerCase()
      const matchGrupo = targetGrupos.some((g: any) => {
        let aIds = g.alunosIds || g.dados?.alunosIds || g.membrosIds || []
        if (typeof aIds === 'string') {
          try { aIds = JSON.parse(aIds) } catch { aIds = [] }
        }
        if (!Array.isArray(aIds)) aIds = []
        return aIds.some((id: any) => {
          const clean = String(id).replace(/^(a_|_ALU)/, '').trim().toLowerCase()
          return clean === pIdClean || clean === String(p.id).toLowerCase()
        })
      })

      return matchGrupo
    }).map((p: any) => {
      const data = p.dataNasc || p.data_nascimento || p.nascimento
      let dia = -1
      if (data.includes('-')) dia = parseInt(data.split('-')[2])
      else if (data.includes('/')) dia = parseInt(data.split('/')[0])

      let isProximo = false
      if (mesView === (hoje.getMonth() + 1)) {
        const diaHoje = hoje.getDate()
        isProximo = dia === diaHoje
      }
      return { ...p, dia, isProximo }
    }).sort((a: any, b: any) => a.dia - b.dia)
  }, [rawAniversariantes, month, hoje, selectedTurmaId, turmasDoAno, activeTurmas, groupsDoAno, activeGrupos, isMasterAdmin])

  const [searchQuery, setSearchQuery] = useState('')

  // Events of the selected month filtered by search and type
  const meventosNoMes = useMemo(() => {
    return (eventosFiltrados || [])
      .filter(e => {
        if (!e.data) return false
        const [y, m] = e.data.split('-')
        return parseInt(y) === year && parseInt(m) === month + 1
      })
      .filter(e => {
        if (filtroTipo !== 'todos' && e.tipo !== filtroTipo) return false
        if (!searchQuery) return true
        const q = searchQuery.toLowerCase()
        return (
          e.titulo?.toLowerCase().includes(q) ||
          e.local?.toLowerCase().includes(q) ||
          e.descricao?.toLowerCase().includes(q)
        )
      })
      .sort((a, b) => (a.data + (a.horaInicio || '')).localeCompare(b.data + (b.horaInicio || '')))
  }, [eventosFiltrados, year, month, filtroTipo, searchQuery])

  const eventosPassadosCount = useMemo(() => {
    return meventosNoMes.filter(e => e.data < today).length
  }, [meventosNoMes, today])

  const eventosVisiveisNoMes = useMemo(() => {
    if (mostrarTodos) return meventosNoMes
    return meventosNoMes.filter(e => e.data >= today)
  }, [meventosNoMes, mostrarTodos, today])

  // Grouped by date for list presentation
  const meventosAgrupados = useMemo(() => {
    const groups: Record<string, typeof meventosNoMes> = {}
    eventosVisiveisNoMes.forEach(ev => {
      if (!groups[ev.data]) groups[ev.data] = []
      groups[ev.data].push(ev)
    })
    return groups
  }, [eventosVisiveisNoMes])

  return (
    <div className="ad-admin-page-container ad-mobile-optimized ad-calendar-mobile-container" style={{ minHeight: '100vh', paddingBottom: 130, fontFamily: 'Outfit, sans-serif', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
      <style dangerouslySetInnerHTML={{__html: `
        .ad-calendar-header {
          width: 100% !important;
          max-width: 100% !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
        }
        .ad-calendar-main-grid {
          display: grid !important;
          grid-template-columns: minmax(0, 1fr) 360px !important;
          gap: 24px !important;
          align-items: start !important;
          width: 100% !important;
          max-width: 100% !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
        }
        .ad-calendar-events-col,
        .ad-calendar-birthdays-col {
          width: 100% !important;
          max-width: 100% !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
        }
        .ad-calendar-timeline-row {
          display: flex !important;
          gap: 14px !important;
          align-items: stretch !important;
          width: 100% !important;
          max-width: 100% !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
        }
        .ad-calendar-date-card {
          width: 82px !important;
          min-width: 82px !important;
          max-width: 82px !important;
          flex-shrink: 0 !important;
          box-sizing: border-box !important;
        }
        .ad-calendar-event-card {
          flex: 1 1 0% !important;
          min-width: 0 !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
          overflow: hidden !important;
        }
        .ad-calendar-birthdays-card {
          width: 100% !important;
          max-width: 100% !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
        }

        @media (max-width: 992px) {
          .ad-calendar-main-grid {
            grid-template-columns: minmax(0, 1fr) !important;
            gap: 20px !important;
          }
        }
        @media (max-width: 640px) {
          .ad-calendar-header-main {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 12px !important;
          }
          .ad-calendar-actions-wrap {
            display: flex !important;
            flex-direction: row !important;
            align-items: center !important;
            width: 100% !important;
            gap: 8px !important;
          }
          .ad-calendar-dropdown-wrap {
            flex: 1 1 0 !important;
            min-width: 0 !important;
          }
          .ad-calendar-timeline-row {
            gap: 10px !important;
          }
          .ad-calendar-date-card {
            width: 68px !important;
            min-width: 68px !important;
            max-width: 68px !important;
            padding: 10px 4px !important;
            border-radius: 16px !important;
          }
          .ad-calendar-day-num {
            font-size: 22px !important;
          }
          .ad-calendar-event-card {
            padding: 12px 14px !important;
            border-radius: 16px !important;
          }
          .ad-calendar-birthdays-card {
            padding: 16px !important;
            border-radius: 20px !important;
          }
          .ad-calendar-birthdays-header {
            margin: -16px -16px 14px -16px !important;
            padding: 12px 16px !important;
          }
          .ad-calendar-birthday-item {
            padding: 8px 10px !important;
            gap: 8px !important;
          }
          .ad-calendar-birthday-avatar {
            width: 38px !important;
            height: 38px !important;
            font-size: 11px !important;
          }
          .ad-calendar-birthday-daybadge {
            padding: 4px 8px !important;
            border-radius: 10px !important;
          }
          .ad-calendar-birthday-daybadge-num {
            font-size: 13px !important;
          }
        }
        @media (max-width: 380px) {
          .ad-calendar-new-btn-text {
            display: none !important;
          }
        }

        /* ── Modal Novo / Editar Evento (Desktop & Mobile) ── */
        .ad-ev-modal-overlay {
          position: fixed !important;
          inset: 0 !important;
          background: rgba(15, 23, 42, 0.72) !important;
          backdrop-filter: blur(8px) !important;
          -webkit-backdrop-filter: blur(8px) !important;
          z-index: 100000 !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          padding: 16px !important;
          overflow: hidden !important;
          overscroll-behavior: contain !important;
          box-sizing: border-box !important;
        }
        .ad-ev-modal-card {
          width: 100% !important;
          max-width: 560px !important;
          max-height: 90dvh !important;
          background: #ffffff !important;
          border-radius: 26px !important;
          box-shadow: 0 28px 64px -12px rgba(15, 23, 42, 0.35), 0 0 0 1px rgba(226, 232, 240, 0.8) !important;
          display: flex !important;
          flex-direction: column !important;
          overflow: hidden !important;
          margin: auto !important;
          box-sizing: border-box !important;
          min-width: 0 !important;
          font-family: 'Outfit', sans-serif !important;
        }
        .ad-ev-modal-header {
          display: flex !important;
          align-items: center !important;
          justify-content: space-between !important;
          gap: 12px !important;
          padding: 20px 24px 16px !important;
          border-bottom: 1px solid #f1f5f9 !important;
          background: linear-gradient(180deg, #ffffff 0%, #fafbff 100%) !important;
          flex-shrink: 0 !important;
          box-sizing: border-box !important;
        }
        .ad-ev-modal-close {
          width: 36px !important;
          height: 36px !important;
          min-width: 36px !important;
          min-height: 36px !important;
          padding: 0 !important;
          border-radius: 12px !important;
          background: #f8fafc !important;
          border: 1px solid #e2e8f0 !important;
          color: #64748b !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          cursor: pointer !important;
          flex-shrink: 0 !important;
          transition: all 0.16s ease !important;
        }
        .ad-ev-modal-close:hover:not(:disabled) {
          background: #f1f5f9 !important;
          color: #0f172a !important;
          border-color: #cbd5e1 !important;
        }
        .ad-ev-modal-body {
          padding: 20px 24px !important;
          overflow-y: auto !important;
          overflow-x: hidden !important;
          overscroll-behavior: contain !important;
          display: flex !important;
          flex-direction: column !important;
          gap: 14px !important;
          flex: 1 1 auto !important;
          min-width: 0 !important;
          width: 100% !important;
          box-sizing: border-box !important;
        }
        .ad-ev-modal-footer {
          display: flex !important;
          align-items: center !important;
          justify-content: flex-end !important;
          gap: 10px !important;
          padding: 14px 24px 18px !important;
          border-top: 1px solid #f1f5f9 !important;
          background: #fafbff !important;
          flex-shrink: 0 !important;
          width: 100% !important;
          box-sizing: border-box !important;
        }
        .ad-ev-field {
          display: flex !important;
          flex-direction: column !important;
          min-width: 0 !important;
          width: 100% !important;
          box-sizing: border-box !important;
        }
        .ad-ev-label {
          font-size: 11px !important;
          font-weight: 800 !important;
          color: #475569 !important;
          text-transform: uppercase !important;
          letter-spacing: 0.04em !important;
          margin: 0 0 6px 0 !important;
          display: flex !important;
          align-items: center !important;
          gap: 5px !important;
          line-height: 1.2 !important;
          font-family: 'Outfit', sans-serif !important;
        }
        .ad-ev-input,
        .ad-ev-select {
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
          height: 44px !important;
          min-height: 44px !important;
          border-radius: 12px !important;
          font-size: 13.5px !important;
          font-weight: 600 !important;
          color: #0f172a !important;
          background: #f8fafc !important;
          border: 1.5px solid #e2e8f0 !important;
          padding: 0 12px !important;
          box-sizing: border-box !important;
          transition: all 0.16s ease !important;
          font-family: 'Outfit', 'Inter', sans-serif !important;
          outline: none !important;
          margin: 0 !important;
        }
        .ad-ev-input::placeholder {
          color: #94a3b8 !important;
          font-weight: 500 !important;
        }
        .ad-ev-input:focus,
        .ad-ev-select:focus {
          background: #ffffff !important;
          border-color: #6366f1 !important;
          box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.12) !important;
          outline: none !important;
        }
        .ad-ev-input:disabled,
        .ad-ev-select:disabled {
          opacity: 0.55 !important;
          cursor: not-allowed !important;
          background: #f1f5f9 !important;
        }
        .ad-ev-textarea {
          height: auto !important;
          min-height: 88px !important;
          max-height: 200px !important;
          padding: 10px 12px !important;
          line-height: 1.45 !important;
          resize: vertical !important;
        }
        .ad-ev-select-dot {
          padding-left: 30px !important;
          padding-right: 32px !important;
          cursor: pointer !important;
        }
        .ad-ev-input-icon {
          padding-left: 38px !important;
        }
        .ad-ev-grid-2 {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          gap: 12px !important;
          width: 100% !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
        }
        .ad-ev-allday-card {
          display: flex !important;
          align-items: center !important;
          justify-content: space-between !important;
          gap: 12px !important;
          padding: 11px 14px !important;
          background: #f8fafc !important;
          border-radius: 14px !important;
          border: 1.5px solid #e2e8f0 !important;
          cursor: pointer !important;
          user-select: none !important;
          transition: all 0.16s ease !important;
          width: 100% !important;
          box-sizing: border-box !important;
        }
        .ad-ev-allday-card:hover {
          border-color: #cbd5e1 !important;
          background: #f1f5f9 !important;
        }
        .ad-ev-allday-card:has(input:checked) {
          background: rgba(99, 102, 241, 0.06) !important;
          border-color: rgba(99, 102, 241, 0.35) !important;
        }
        .ad-ev-switch-track {
          width: 40px !important;
          height: 22px !important;
          border-radius: 999px !important;
          background: #cbd5e1 !important;
          position: relative !important;
          transition: background 0.2s ease !important;
          flex-shrink: 0 !important;
        }
        .ad-ev-allday-card:has(input:checked) .ad-ev-switch-track {
          background: #6366f1 !important;
        }
        .ad-ev-switch-thumb {
          width: 18px !important;
          height: 18px !important;
          border-radius: 50% !important;
          background: #ffffff !important;
          position: absolute !important;
          top: 2px !important;
          left: 2px !important;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2) !important;
          transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1) !important;
        }
        .ad-ev-allday-card:has(input:checked) .ad-ev-switch-thumb {
          transform: translateX(18px) !important;
        }
        .ad-ev-vis-box {
          padding: 14px !important;
          background: #f8fafc !important;
          border-radius: 18px !important;
          border: 1.5px solid #e2e8f0 !important;
          width: 100% !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
        }

        /* ── Visibilidade Selector Tabs & Picker Cards ── */
        .ad-vis-tabs {
          display: grid !important;
          grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
          gap: 6px !important;
          background: #eef2f6 !important;
          padding: 4px !important;
          border-radius: 13px !important;
          width: 100% !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
        }
        .ad-vis-tab-btn {
          min-width: 0 !important;
          padding: 8px 6px !important;
          border-radius: 10px !important;
          font-size: 11.5px !important;
          font-weight: 700 !important;
          background: transparent !important;
          border: 1px solid transparent !important;
          color: #64748b !important;
          cursor: pointer !important;
          transition: all 0.18s ease !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 6px !important;
          line-height: 1.2 !important;
          text-align: center !important;
          font-family: 'Outfit', sans-serif !important;
        }
        .ad-vis-tab-btn:hover {
          color: #334155 !important;
        }
        .ad-vis-tab-btn.active {
          background: #ffffff !important;
          color: #4f46e5 !important;
          border-color: rgba(99, 102, 241, 0.16) !important;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06) !important;
          font-weight: 800 !important;
        }
        .ad-vis-tab-icon {
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          flex-shrink: 0 !important;
        }
        .ad-vis-label-short {
          display: none !important;
        }
        .ad-vis-panel-all {
          padding: 12px 14px !important;
          background: rgba(16, 185, 129, 0.06) !important;
          border-radius: 13px !important;
          border: 1.5px dashed rgba(16, 185, 129, 0.3) !important;
          display: flex !important;
          flex-direction: column !important;
          gap: 10px !important;
        }
        .ad-vis-picker-card {
          width: 100% !important;
          padding: 11px 13px !important;
          background: #ffffff !important;
          border-radius: 13px !important;
          border: 1.5px solid #e2e8f0 !important;
          cursor: pointer !important;
          display: flex !important;
          align-items: center !important;
          justify-content: space-between !important;
          gap: 10px !important;
          transition: all 0.16s ease !important;
          text-align: left !important;
          box-sizing: border-box !important;
        }
        .ad-vis-picker-card:hover {
          border-color: #6366f1 !important;
          box-shadow: 0 4px 12px rgba(99, 102, 241, 0.08) !important;
        }
        .ad-ev-btn-cancel {
          height: 44px !important;
          min-height: 44px !important;
          padding: 0 18px !important;
          border-radius: 12px !important;
          font-family: 'Outfit', sans-serif !important;
          font-size: 13.5px !important;
          font-weight: 700 !important;
          color: #475569 !important;
          background: #ffffff !important;
          border: 1.5px solid #e2e8f0 !important;
          cursor: pointer !important;
          transition: all 0.15s ease !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
        }
        .ad-ev-btn-cancel:hover {
          background: #f1f5f9 !important;
          color: #0f172a !important;
        }
        .ad-ev-btn-save,
        .ad-ev-btn-submit {
          height: 44px !important;
          min-height: 44px !important;
          padding: 0 22px !important;
          border-radius: 12px !important;
          font-family: 'Outfit', sans-serif !important;
          font-size: 13.5px !important;
          font-weight: 800 !important;
          color: #ffffff !important;
          background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%) !important;
          border: none !important;
          box-shadow: 0 8px 20px -4px rgba(99, 102, 241, 0.45) !important;
          cursor: pointer !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 8px !important;
          transition: all 0.18s ease !important;
        }

        @media (max-width: 640px) {
          .ad-ev-modal-overlay {
            padding: 10px !important;
            align-items: center !important;
          }
          .ad-ev-modal-card {
            max-height: 92dvh !important;
            border-radius: 22px !important;
          }
          .ad-ev-modal-header {
            padding: 15px 16px 13px !important;
          }
          .ad-ev-modal-body {
            padding: 14px 16px !important;
            gap: 12px !important;
          }
          .ad-ev-modal-footer {
            padding: 12px 16px 14px !important;
            display: grid !important;
            grid-template-columns: 1fr 1.35fr !important;
            gap: 8px !important;
          }
          .ad-ev-btn-cancel,
          .ad-ev-btn-save,
          .ad-ev-btn-submit {
            width: 100% !important;
            height: 42px !important;
            min-height: 42px !important;
            padding: 0 12px !important;
            font-size: 13px !important;
          }
          .ad-ev-input,
          .ad-ev-select {
            height: 42px !important;
            min-height: 42px !important;
            font-size: 13px !important;
            padding: 0 10px !important;
            border-radius: 11px !important;
          }
          .ad-ev-textarea {
            height: auto !important;
            min-height: 82px !important;
            padding: 9px 10px !important;
          }
          .ad-ev-grid-2 {
            gap: 8px !important;
          }
          .ad-ev-label {
            font-size: 10.5px !important;
            margin-bottom: 5px !important;
          }
          .ad-ev-vis-box {
            padding: 12px !important;
            border-radius: 15px !important;
          }
          .ad-vis-tabs {
            gap: 4px !important;
            padding: 3.5px !important;
          }
          .ad-vis-tab-btn {
            flex-direction: column !important;
            gap: 3px !important;
            padding: 7px 4px !important;
            font-size: 10.5px !important;
          }
          .ad-vis-label-full {
            display: none !important;
          }
          .ad-vis-label-short {
            display: inline !important;
            white-space: nowrap !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            max-width: 100% !important;
          }
        }
        @media (max-width: 345px) {
          .ad-ev-grid-2 {
            grid-template-columns: minmax(0, 1fr) !important;
          }
        }
      `}} />

      {/* ─── ULTRA-MODERN HEADER ─── */}
      <div className="ad-calendar-header" style={{ marginBottom: 20 }}>
        <div className="ad-calendar-header-main" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <h1 className="page-title" style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 800, fontSize: 'clamp(22px, 3.5vw, 28px)', color: '#0f172a', margin: 0, letterSpacing: '-0.02em', lineHeight: 1.2 }}>
              Calendário de Turmas
            </h1>
            <p className="page-subtitle" style={{ color: '#64748b', fontSize: 13, fontWeight: 500, margin: '4px 0 0 0', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#6366f1', display: 'inline-block' }} />
              <span>
                {!mostrarTodos && eventosPassadosCount > 0
                  ? `${eventosVisiveisNoMes.length} próximo(s) • ${meventosNoMes.length} evento(s) no mês • ${year}`
                  : `${meventosNoMes.length} evento(s) no mês • ${year}`}
              </span>
            </p>
          </div>

          {/* Controls & Turma Dropdown */}
          <div className="ad-calendar-actions-wrap" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div className="ad-calendar-dropdown-wrap" style={{ minWidth: 220, flex: '1 1 auto' }}>
              <TurmaDropdown 
                turmaOptions={turmaOptions} 
                selectedTurmaId={selectedTurmaId} 
                setSelectedTurmaId={setSelectedTurmaId} 
                selectedTurmaName={selectedTurmaName}
                anosLetivos={anosLetivos}
                selectedAno={selectedAno}
                setSelectedAno={setSelectedAno}
              />
            </div>

            {!isMirroring && (
              <button 
                onClick={() => {
                  setForm({ ...BLANK_EVENTO, data: todayStr() })
                  setIgnorarFimDeSemana(false)
                  setVisibilidade({ tipo: '', turmasSel: [], usuario: 'Todos', usuarioId: '', usuarioEmail: '', anoTodos: '' })
                  setEditingId(null)
                  setShowModal(true)
                }}
                className="ad-calendar-new-btn"
                style={{
                  height: 48,
                  padding: '0 18px',
                  borderRadius: 14,
                  background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
                  color: '#fff',
                  border: 'none',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  boxShadow: '0 4px 14px rgba(99,102,241,0.28)',
                  transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                  whiteSpace: 'nowrap',
                  flexShrink: 0
                }}
              >
                <Plus size={16} strokeWidth={2.5} /> <span className="ad-calendar-new-btn-text">Novo Evento</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 📅 BARRA DO MÊS E FILTRO LADO A LADO */}
      <CalendarMonthToolbar
        year={year}
        month={month}
        isCurrentMonth={hoje.getFullYear() === year && hoje.getMonth() === month}
        mostrarTodos={mostrarTodos}
        eventosPassadosCount={eventosPassadosCount}
        totalEventosNoMes={meventosNoMes.length}
        onPrevMonth={() => setViewDate(new Date(year, month - 1, 1))}
        onNextMonth={() => setViewDate(new Date(year, month + 1, 1))}
        onToday={() => setViewDate(new Date(hoje.getFullYear(), hoje.getMonth(), 1))}
        onToggleMostrarTodos={() => setMostrarTodos(prev => !prev)}
      />

      {/* 🚀 LAYOUT PRINCIPAL EM LISTA (2 COLUNAS: LISTA DE EVENTOS + CARD DE ANIVERSARIANTES) */}
      <div className="ad-calendar-main-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', gap: 24, alignItems: 'start', width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }}>
        
        {/* 📋 COLUNA ESQUERDA: AGENDA DE EVENTOS EM LISTA TIMELINE */}
        <div className="ad-calendar-events-col" style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }}>
          
          {Object.keys(meventosAgrupados).length === 0 ? (
            /* Modern Empty State */
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              style={{
                background: '#fff',
                borderRadius: 24,
                padding: '60px 24px',
                textAlign: 'center',
                border: '1px solid #f1f5f9',
                boxShadow: '0 10px 30px rgba(0,0,0,0.02)'
              }}
            >
              <div style={{
                width: 72, height: 72, borderRadius: '50%',
                background: 'linear-gradient(135deg, #e0e7ff 0%, #c7d2fe 100%)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 16px auto', color: '#4338ca'
              }}>
                <Calendar size={36} />
              </div>
              <h3 style={{ fontSize: 18, fontWeight: 900, color: '#1e293b', margin: '0 0 6px 0' }}>
                {!mostrarTodos && eventosPassadosCount > 0
                  ? 'Não há próximos eventos neste mês'
                  : 'Nenhum evento encontrado'}
              </h3>
              <p style={{ fontSize: 13, color: '#64748b', maxWidth: 380, margin: '0 auto 20px auto' }}>
                {!mostrarTodos && eventosPassadosCount > 0
                  ? `Os ${eventosPassadosCount} evento(s) agendado(s) para ${MESES[month]} já foram realizados.`
                  : selectedDay
                    ? 'Não há compromissos agendados para a data selecionada.'
                    : 'Nenhum evento agendado para este mês.'}
              </p>
              {!mostrarTodos && eventosPassadosCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setMostrarTodos(true)}
                  style={{
                    padding: '10px 20px',
                    borderRadius: 14,
                    background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
                    color: '#fff',
                    border: 'none',
                    fontSize: 13,
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    boxShadow: '0 8px 16px rgba(99,102,241,0.25)'
                  }}
                >
                  <Eye size={15} />
                  <span>Mostrar todos ({meventosNoMes.length})</span>
                </button>
              ) : selectedDay ? (
                <button
                  onClick={() => setSelectedDay(null)}
                  style={{
                    padding: '10px 20px',
                    borderRadius: 14,
                    background: '#6366f1',
                    color: '#fff',
                    border: 'none',
                    fontSize: 13,
                    fontWeight: 800,
                    cursor: 'pointer',
                    boxShadow: '0 8px 16px rgba(99,102,241,0.25)'
                  }}
                >
                  Ver Todos os Eventos do Mês
                </button>
              ) : null}
            </motion.div>
          ) : (
            /* Timeline List Groups (Matching Reference Image) */
            Object.entries(meventosAgrupados).map(([dateStr, eventsList]) => {
              const [y, m, d] = dateStr.split('-')
              const isToday = dateStr === today
              const isPast = dateStr < today
              const dateObj = new Date(parseInt(y), parseInt(m) - 1, parseInt(d))
              const weekDayShort = dateObj.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').toUpperCase()
              const monthAbbr = MESES[parseInt(m) - 1].slice(0, 3).toUpperCase()

              const resolveRealColor = (evItem: any) => {
                const raw = evItem?.cor ?? TIPO_CORES[evItem?.tipo as TipoEvento] ?? '#6366f1'
                return String(raw).toLowerCase() === '#6b7280' ? '#06b6d4' : raw
              }
              const primaryColor = isPast ? '#94a3b8' : resolveRealColor(eventsList[0])
              const dateAccentColor = isPast ? '#94a3b8' : (isToday ? '#6366f1' : primaryColor)

              return (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  key={dateStr}
                  className="ad-calendar-timeline-row"
                  style={{
                    display: 'flex',
                    gap: 14,
                    alignItems: 'stretch',
                    width: '100%',
                    maxWidth: '100%',
                    minWidth: 0,
                    boxSizing: 'border-box',
                    opacity: isPast ? 0.72 : 1,
                    filter: isPast ? 'grayscale(0.65)' : 'none',
                    transition: 'all 0.25s ease'
                  }}
                >
                  {/* 🗓️ LEFT DATE CARD */}
                  <div 
                    className="ad-calendar-date-card"
                    style={{
                      width: 82,
                      minWidth: 82,
                      maxWidth: 82,
                      background: isPast
                        ? '#f1f5f9'
                        : isToday
                          ? 'linear-gradient(145deg, #6366f1 0%, #4f46e5 100%)'
                          : '#ffffff',
                      borderRadius: 20,
                      padding: '16px 8px',
                      border: isPast
                        ? '1px solid #e2e8f0'
                        : isToday
                          ? '1px solid #4f46e5'
                          : '1px solid #e2e8f0',
                      boxShadow: isPast
                        ? 'none'
                        : isToday
                          ? '0 8px 20px -4px rgba(79, 70, 229, 0.38)'
                          : '0 4px 14px rgba(15, 23, 42, 0.04)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      position: 'relative',
                      boxSizing: 'border-box'
                    }}
                  >
                    {isToday && (
                      <span style={{
                        position: 'absolute',
                        top: -9,
                        padding: '2px 9px',
                        background: '#ffffff',
                        color: '#4f46e5',
                        border: '1.5px solid #6366f1',
                        borderRadius: 10,
                        fontSize: 9,
                        fontWeight: 900,
                        letterSpacing: '0.05em',
                        boxShadow: '0 2px 8px rgba(79, 70, 229, 0.22)'
                      }}>
                        HOJE
                      </span>
                    )}
                    <span 
                      className="ad-calendar-day-num"
                      style={{
                        fontSize: 28,
                        fontWeight: 800,
                        color: isPast ? '#64748b' : isToday ? '#ffffff' : '#0f172a',
                        lineHeight: 1,
                        letterSpacing: '-0.02em',
                        fontFamily: 'Outfit, sans-serif'
                      }}
                    >
                      {String(parseInt(d)).padStart(2, '0')}
                    </span>
                    <span style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: isPast ? '#94a3b8' : isToday ? 'rgba(255, 255, 255, 0.92)' : primaryColor,
                      marginTop: 4,
                      letterSpacing: '0.05em',
                      textTransform: 'uppercase'
                    }}>
                      {monthAbbr}
                    </span>
                    <span style={{
                      fontSize: 10,
                      fontWeight: 600,
                      color: isPast ? '#94a3b8' : isToday ? 'rgba(255, 255, 255, 0.75)' : '#64748b',
                      marginTop: 2,
                      textTransform: 'uppercase'
                    }}>
                      {weekDayShort}
                    </span>
                  </div>

                  {/* 📋 RIGHT CONTENT CONTAINER */}
                  <div 
                    className="ad-calendar-event-card"
                    style={{
                      flex: '1 1 0%',
                      minWidth: 0,
                      maxWidth: '100%',
                      background: isPast
                        ? '#f8fafc'
                        : isToday
                          ? 'linear-gradient(135deg, #ffffff 0%, #f5f7ff 100%)'
                          : '#ffffff',
                      borderRadius: 20,
                      padding: '16px 20px',
                      border: isPast
                        ? '1px solid #e2e8f0'
                        : isToday
                          ? '1.5px solid rgba(99, 102, 241, 0.38)'
                          : '1px solid #e2e8f0',
                      boxShadow: isPast
                        ? 'none'
                        : isToday
                          ? '0 0 0 4px rgba(99, 102, 241, 0.08), 0 10px 26px -6px rgba(79, 70, 229, 0.14)'
                          : '0 4px 16px rgba(15, 23, 42, 0.04)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      position: 'relative',
                      boxSizing: 'border-box',
                      overflow: 'hidden'
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, width: '100%', minWidth: 0, boxSizing: 'border-box' }}>
                      {eventsList.map((ev, idx) => {
                        const isHighlighted = highlightedEventId === String(ev.id)
                        const color = isPast ? '#64748b' : resolveRealColor(ev)
                        return (
                          <div
                            key={ev.id}
                            id={`evento-${ev.id}`}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6,
                              paddingBottom: idx < eventsList.length - 1 ? 14 : 0,
                              borderBottom: idx < eventsList.length - 1 ? '1px solid #f1f5f9' : 'none',
                              position: 'relative',
                              zIndex: 2,
                              transition: 'all 0.3s ease',
                              ...(isHighlighted ? {
                                background: '#f5f3ff',
                                padding: '12px 14px',
                                borderRadius: 14,
                                border: '2px solid #6366f1',
                                boxShadow: '0 4px 18px rgba(99,102,241,0.22)'
                              } : {})
                            }}
                          >
                            {/* Top Row: Time Badge + Edit/Delete Actions */}
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                {eventsList.length > 1 && (
                                  <div style={{
                                    width: 7,
                                    height: 7,
                                    borderRadius: '50%',
                                    background: color,
                                    flexShrink: 0
                                  }} />
                                )}

                                <div style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  padding: '4px 10px',
                                  borderRadius: 10,
                                  background: isPast ? '#e2e8f0' : `${color}14`,
                                  color: isPast ? '#64748b' : color,
                                  border: isPast ? '1px solid #cbd5e1' : `1px solid ${color}35`,
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  letterSpacing: '0.01em'
                                }}>
                                  <Clock size={12} strokeWidth={2.2} />
                                  <span>{(ev as any).diaTodo ? 'Dia Todo' : ev.horaInicio || '08:00'}</span>
                                  {!((ev as any).diaTodo) && ev.horaFim && (
                                    <span style={{ opacity: 0.8 }}> - {ev.horaFim}</span>
                                  )}
                                </div>

                                <span style={{
                                  fontSize: 10,
                                  fontWeight: 800,
                                  padding: '3px 8px',
                                  borderRadius: 999,
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.04em',
                                  background: isPast ? '#f1f5f9' : (isToday ? '#eef2ff' : `${color}12`),
                                  color: isPast ? '#64748b' : (isToday ? '#4f46e5' : color),
                                  border: isPast ? '1px solid #cbd5e1' : (isToday ? '1px solid #c7d2fe' : `1px solid ${color}35`)
                                }}>
                                  {isPast ? 'Realizado' : (isToday ? 'Hoje' : TIPO_LABELS[ev.tipo] || 'Próximo')}
                                </span>
                                {(() => {
                                  const excUser = getEventExclusiveUser(ev)
                                  if (!excUser?.nome) return null
                                  return (
                                    <span style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                      fontSize: 10,
                                      fontWeight: 800,
                                      padding: '3px 8px',
                                      borderRadius: 999,
                                      background: isPast ? '#f1f5f9' : '#ede9fe',
                                      color: isPast ? '#64748b' : '#5b21b6',
                                      border: isPast ? '1px solid #cbd5e1' : '1px solid #ddd6fe'
                                    }}>
                                      <UserCheck size={10} strokeWidth={2.5} />
                                      <span>Exclusivo: {excUser.nome}</span>
                                    </span>
                                  )
                                })()}
                              </div>

                              {/* Action Buttons for Collaborator */}
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                                <button
                                  onClick={(e) => { e.stopPropagation(); handleEdit(ev as any); }}
                                  style={{
                                    width: 30,
                                    height: 30,
                                    borderRadius: 9,
                                    background: '#f8fafc',
                                    border: '1px solid #e2e8f0',
                                    color: '#4f46e5',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: 'pointer',
                                    transition: 'all 0.15s ease'
                                  }}
                                  title="Editar Evento"
                                >
                                  <Edit2 size={13} strokeWidth={2} />
                                </button>
                                <button
                                  onClick={(e) => { e.stopPropagation(); if (confirm('Excluir evento?')) handleDelete(ev.id); }}
                                  style={{
                                    width: 30,
                                    height: 30,
                                    borderRadius: 9,
                                    background: '#fff1f2',
                                    border: '1px solid #fecdd3',
                                    color: '#ef4444',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: 'pointer',
                                    transition: 'all 0.15s ease'
                                  }}
                                  title="Excluir Evento"
                                >
                                  <Trash2 size={13} strokeWidth={2} />
                                </button>
                              </div>
                            </div>

                            {/* Title & Description: Full width for fluid readability */}
                            <div>
                              <h4 style={{
                                fontSize: 14.5,
                                fontWeight: isPast ? 600 : 800,
                                color: isPast ? '#64748b' : '#0f172a',
                                margin: 0,
                                lineHeight: 1.4,
                                letterSpacing: '-0.01em',
                                wordBreak: 'break-word'
                              }}>
                                {ev.titulo}
                              </h4>
                              {ev.descricao && ev.descricao.trim() !== '' && (
                                <p style={{
                                  fontSize: 12.5,
                                  color: isPast ? '#94a3b8' : '#475569',
                                  margin: '4px 0 0 0',
                                  lineHeight: 1.48,
                                  fontWeight: 400,
                                  whiteSpace: 'pre-wrap',
                                  wordBreak: 'break-word',
                                  overflowWrap: 'anywhere'
                                }}>
                                  {ev.descricao}
                                </p>
                              )}
                              {ev.local && (
                                <div style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  color: isPast ? '#94a3b8' : '#475569',
                                  marginTop: 4
                                }}>
                                  <MapPin size={12} color={color} />
                                  <span>{ev.local}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </motion.div>
              )
            })
          )}

        </div>

        {/* 🎈 COLUNA DIREITA: APENAS O CARD DE ANIVERSARIANTES DO MÊS */}
        <div className="ad-calendar-birthdays-col" style={{ display: 'flex', flexDirection: 'column', gap: 20, width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }}>
          
          {/* 🎉 CARD DE ANIVERSARIANTES DO MÊS */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="ad-calendar-birthdays-card"
            style={{
              background: '#fff',
              borderRadius: 24,
              padding: '22px',
              boxShadow: '0 15px 35px rgba(236, 72, 153, 0.08)',
              border: '1px solid rgba(236, 72, 153, 0.15)',
              position: 'relative',
              overflow: 'hidden',
              width: '100%',
              maxWidth: '100%',
              minWidth: 0,
              boxSizing: 'border-box'
            }}
          >
            {/* Header Decorative Background */}
            <div 
              className="ad-calendar-birthdays-header"
              style={{
                margin: '-22px -22px 18px -22px',
                padding: '18px 22px',
                background: 'linear-gradient(135deg, #ec4899 0%, #f43f5e 100%)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                boxSizing: 'border-box',
                gap: 10
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Sparkles size={20} />
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h3 style={{ fontSize: 16, fontWeight: 900, margin: 0, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Aniversários do Mês</h3>
                  <span style={{ fontSize: 11, opacity: 0.9, fontWeight: 600 }}>{MESES[month]}</span>
                </div>
              </div>
              <div style={{ padding: '4px 10px', background: 'rgba(255,255,255,0.25)', borderRadius: 12, fontSize: 12, fontWeight: 900, flexShrink: 0 }}>
                {aniversariantes.length}
              </div>
            </div>

            {/* List of Birthdays */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 450, overflowY: 'auto', paddingRight: 2, width: '100%', minWidth: 0, boxSizing: 'border-box' }} className="ad-date-strip-scroll">
              {loadingNivers ? (
                <div style={{ textAlign: 'center', padding: '24px 0', fontSize: 12, color: '#94a3b8' }}>Carregando aniversariantes...</div>
              ) : aniversariantes.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '30px 10px' }}>
                  <div style={{ fontSize: 32, marginBottom: 6 }}>🎈</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#64748b' }}>Nenhum aniversariante neste mês</div>
                </div>
              ) : (
                aniversariantes.map((p, idx) => (
                  <motion.div
                    whileHover={{ x: 4 }}
                    key={p.id || idx}
                    className="ad-calendar-birthday-item"
                    style={{
                      display: 'flex',
                      gap: 12,
                      alignItems: 'center',
                      padding: '10px 14px',
                      borderRadius: 16,
                      background: p.isProximo ? 'linear-gradient(135deg, rgba(236, 72, 153, 0.08) 0%, rgba(244, 63, 94, 0.04) 100%)' : '#f8fafc',
                      border: p.isProximo ? '1.5px solid rgba(236, 72, 153, 0.3)' : '1px solid #f1f5f9',
                      width: '100%',
                      maxWidth: '100%',
                      minWidth: 0,
                      boxSizing: 'border-box'
                    }}
                  >
                    {/* Avatar */}
                    <div 
                      className="ad-calendar-birthday-avatar"
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: '50%',
                        flexShrink: 0,
                        background: p.foto ? `url(${p.foto}) center/cover` : 'linear-gradient(135deg, #f472b6 0%, #ec4899 100%)',
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 13,
                        fontWeight: 900,
                        boxShadow: '0 4px 10px rgba(236, 72, 153, 0.2)',
                        border: p.isProximo ? '2px solid #ec4899' : '2px solid #fff'
                      }}
                    >
                      {!p.foto && p.nome.split(' ').map((n:any)=>n[0]).join('').slice(0,2).toUpperCase()}
                    </div>

                    {/* Info */}
                    <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                      <div style={{ fontSize: 13, fontWeight: 900, color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {p.nome}
                      </div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {p.turma_nome || p.turma || (p.tipo === 'Aluno' ? 'Aluno' : (p.cargo || 'Colaborador'))}
                      </div>
                    </div>

                    {/* Day Badge */}
                    <div 
                      className="ad-calendar-birthday-daybadge"
                      style={{
                        padding: '6px 10px',
                        borderRadius: 12,
                        background: p.isProximo ? '#ec4899' : '#fff',
                        color: p.isProximo ? '#fff' : '#1e293b',
                        border: p.isProximo ? 'none' : '1px solid #e2e8f0',
                        textAlign: 'center',
                        flexShrink: 0,
                        boxShadow: p.isProximo ? '0 6px 12px rgba(236,72,153,0.3)' : 'none'
                      }}
                    >
                      <div style={{ fontSize: 9, fontWeight: 800, opacity: 0.8, textTransform: 'uppercase' }}>
                        {p.isProximo ? 'É HOJE' : 'DIA'}
                      </div>
                      <div className="ad-calendar-birthday-daybadge-num" style={{ fontSize: 15, fontWeight: 900, lineHeight: 1 }}>
                        {p.dia}
                      </div>
                    </div>
                  </motion.div>
                ))
              )}
            </div>
          </motion.div>
        </div>

      </div>

      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="ad-ev-modal-overlay"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setShowModal(false)
                  setEditingId(null)
                }
              }}
            >
              <motion.div
                initial={{ scale: 0.96, opacity: 0, y: 16 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.96, opacity: 0, y: 16 }}
                transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                className="ad-ev-modal-card"
              >
                {/* Header */}
                <div className="ad-ev-modal-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 12,
                        background: editingId
                          ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.16) 0%, rgba(217, 119, 6, 0.08) 100%)'
                          : 'linear-gradient(135deg, rgba(99, 102, 241, 0.16) 0%, rgba(79, 70, 229, 0.08) 100%)',
                        color: editingId ? '#d97706' : '#4f46e5',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        border: editingId ? '1px solid rgba(245, 158, 11, 0.25)' : '1px solid rgba(99, 102, 241, 0.22)'
                      }}
                    >
                      {editingId ? <Edit2 size={18} strokeWidth={2.4} /> : <Calendar size={19} strokeWidth={2.4} />}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 900, fontSize: 18, fontFamily: 'Outfit, sans-serif', color: '#0f172a', lineHeight: 1.2, letterSpacing: '-0.02em' }}>
                        {editingId ? 'Editar Evento' : 'Novo Evento'}
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 500, color: '#64748b', marginTop: 2 }}>
                        Preencha as informações e defina o público-alvo
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Fechar modal"
                    className="ad-ev-modal-close"
                    onClick={() => { setShowModal(false); setEditingId(null) }}
                  >
                    <X size={18} strokeWidth={2.4} />
                  </button>
                </div>

                {/* Body */}
                <div className="ad-ev-modal-body custom-scrollbar">
                  {/* Título do Evento */}
                  <div className="ad-ev-field">
                    <label htmlFor="ev-titulo" className="ad-ev-label">
                      Título do Evento
                    </label>
                    <input
                      id="ev-titulo"
                      name="titulo"
                      type="text"
                      className="form-input ad-ev-input"
                      value={form.titulo}
                      onChange={e => setForm(p => ({ ...p, titulo: e.target.value }))}
                      placeholder="Ex: Reunião Pedagógica"
                    />
                  </div>

                  {/* Datas (Início e Final) */}
                  <div className="ad-ev-grid-2">
                    <div className="ad-ev-field">
                      <label htmlFor="ev-data-inicio" className="ad-ev-label">
                        Data Início
                      </label>
                      <input
                        id="ev-data-inicio"
                        name="data"
                        className="form-input ad-ev-input"
                        type="date"
                        value={form.data}
                        onChange={e => {
                          const val = e.target.value
                          setForm(p => ({
                            ...p,
                            data: val,
                            dataFim: p.dataFim && val && p.dataFim < val ? val : p.dataFim
                          }))
                        }}
                      />
                    </div>
                    <div className="ad-ev-field">
                      <label htmlFor="ev-data-fim" className="ad-ev-label">
                        Data Final (Opc.)
                      </label>
                      <input
                        id="ev-data-fim"
                        name="dataFim"
                        className="form-input ad-ev-input"
                        type="date"
                        value={form.dataFim || ''}
                        min={form.data}
                        disabled={!!editingId}
                        onChange={e => setForm(p => ({ ...p, dataFim: e.target.value }))}
                      />
                    </div>
                  </div>

                  {!editingId && dateRangeInfo.isMultiDay && dateRangeInfo.hasWeekend && (
                    <label htmlFor="ignorarFimDeSemanaColab" className="ad-ev-allday-card">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                        <div style={{
                          width: 32,
                          height: 32,
                          borderRadius: 9,
                          background: ignorarFimDeSemana ? 'rgba(99, 102, 241, 0.14)' : 'rgba(245, 158, 11, 0.14)',
                          color: ignorarFimDeSemana ? '#4f46e5' : '#d97706',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          transition: 'all 0.16s ease'
                        }}>
                          <Calendar size={15} strokeWidth={2.3} />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>
                            Não inserir nos finais de semana
                          </div>
                          <div style={{
                            fontSize: 11,
                            fontWeight: 500,
                            color: ignorarFimDeSemana && dateRangeInfo.weekdayDates.length === 0 ? '#dc2626' : '#64748b',
                            marginTop: 1
                          }}>
                            {ignorarFimDeSemana
                              ? dateRangeInfo.weekdayDates.length === 0
                                ? 'Atenção: O período possui apenas sábado/domingo (0 dias úteis)'
                                : `Sábado e domingo ignorados • Serão criados ${dateRangeInfo.weekdayDates.length} ${dateRangeInfo.weekdayDates.length === 1 ? 'evento em dia útil' : 'eventos em dias úteis'}`
                              : `Período passa por ${dateRangeInfo.weekendDates.length} ${dateRangeInfo.weekendDates.length === 1 ? 'dia' : 'dias'} de fim de semana • Ative para pular sáb. e dom.`}
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        id="ignorarFimDeSemanaColab"
                        checked={Boolean(ignorarFimDeSemana)}
                        onChange={e => setIgnorarFimDeSemana(e.target.checked)}
                        style={{ position: 'absolute', opacity: 0, pointerEvents: 'none', width: 0, height: 0 }}
                      />
                      <div className="ad-ev-switch-track">
                        <div className="ad-ev-switch-thumb" />
                      </div>
                    </label>
                  )}

                  {/* Tipo de Evento */}
                  <div className="ad-ev-field">
                    <label htmlFor="ev-tipo" className="ad-ev-label">
                      Tipo de Evento
                    </label>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <span
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          left: 12,
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          background: TIPO_CORES[form.tipo] || '#6366f1',
                          boxShadow: `0 0 0 3px ${(TIPO_CORES[form.tipo] || '#6366f1')}22`,
                          pointerEvents: 'none',
                          zIndex: 1
                        }}
                      />
                      <select
                        id="ev-tipo"
                        name="tipo"
                        className="form-select ad-ev-input ad-ev-select-dot"
                        value={form.tipo}
                        onChange={e => setForm(p => ({ ...p, tipo: e.target.value as any }))}
                      >
                        {Object.entries(TIPO_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Toggle: Evento de Dia Inteiro */}
                  <label htmlFor="diaTodo" className="ad-ev-allday-card">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <div style={{
                        width: 32,
                        height: 32,
                        borderRadius: 9,
                        background: form.diaTodo ? 'rgba(99, 102, 241, 0.14)' : '#e2e8f0',
                        color: form.diaTodo ? '#4f46e5' : '#64748b',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        transition: 'all 0.16s ease'
                      }}>
                        <Clock size={15} strokeWidth={2.3} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>
                          Evento de Dia Inteiro
                        </div>
                        <div style={{ fontSize: 11, fontWeight: 500, color: '#64748b', marginTop: 1 }}>
                          {form.diaTodo ? 'Sem horário de início ou término específico' : 'Definir horário de início e término'}
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      id="diaTodo"
                      checked={Boolean(form.diaTodo)}
                      onChange={e => setForm(p => ({ ...p, diaTodo: e.target.checked as any }))}
                      style={{ position: 'absolute', opacity: 0, pointerEvents: 'none', width: 0, height: 0 }}
                    />
                    <div className="ad-ev-switch-track" aria-hidden="true">
                      <div className="ad-ev-switch-thumb" />
                    </div>
                  </label>

                  {/* Horários (Início e Término) */}
                  {!form.diaTodo && (
                    <div className="ad-ev-grid-2">
                      <div className="ad-ev-field">
                        <label htmlFor="ev-hora-inicio" className="ad-ev-label">
                          Horário Início
                        </label>
                        <input
                          id="ev-hora-inicio"
                          name="horaInicio"
                          className="form-input ad-ev-input"
                          type="time"
                          value={form.horaInicio}
                          onChange={e => setForm(p => ({ ...p, horaInicio: e.target.value }))}
                        />
                      </div>
                      <div className="ad-ev-field">
                        <label htmlFor="ev-hora-fim" className="ad-ev-label">
                          Horário Término
                        </label>
                        <input
                          id="ev-hora-fim"
                          name="horaFim"
                          className="form-input ad-ev-input"
                          type="time"
                          value={form.horaFim}
                          onChange={e => setForm(p => ({ ...p, horaFim: e.target.value }))}
                        />
                      </div>
                    </div>
                  )}

                  {/* Localização / Link */}
                  <div className="ad-ev-field">
                    <label htmlFor="ev-local" className="ad-ev-label">
                      Localização / Link
                    </label>
                    <input
                      id="ev-local"
                      name="local"
                      type="text"
                      className="form-input ad-ev-input"
                      value={form.local}
                      onChange={e => setForm(p => ({ ...p, local: e.target.value }))}
                      placeholder="Ex: Auditório, Sala 02 ou Google Meet"
                    />
                  </div>

                  {/* Descrição */}
                  <div className="ad-ev-field">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                      <label htmlFor="ev-descricao" className="ad-ev-label" style={{ marginBottom: 0 }}>
                        Descrição (Opc.)
                      </label>
                      <span style={{ fontSize: 10.5, fontWeight: 600, color: (form.descricao || '').length >= EVENTO_DESCRICAO_MAX_LENGTH ? '#dc2626' : '#94a3b8' }}>
                        {(form.descricao || '').length}/{EVENTO_DESCRICAO_MAX_LENGTH}
                      </span>
                    </div>
                    <textarea
                      id="ev-descricao"
                      name="descricao"
                      rows={3}
                      maxLength={EVENTO_DESCRICAO_MAX_LENGTH}
                      className="form-input ad-ev-input ad-ev-textarea"
                      value={form.descricao || ''}
                      onChange={e => setForm(p => ({ ...p, descricao: e.target.value }))}
                      placeholder="Ex: Trazer material específico, orientações ou detalhes do evento..."
                    />
                  </div>

                  {/* Público-alvo e Visibilidade */}
                  <div className="ad-ev-vis-box">
                    <div style={{ marginBottom: 10, display: 'flex', alignItems: 'center', gap: 7 }}>
                      <Globe size={15} style={{ color: '#6366f1', flexShrink: 0 }} strokeWidth={2.4} />
                      <span style={{ fontWeight: 800, fontSize: 12.5, color: '#0f172a', letterSpacing: '-0.01em' }}>
                        Público-alvo e Visibilidade
                      </span>
                    </div>
                    <VisibilidadeSelector
                      tipo={visibilidade.tipo}
                      turmasSel={visibilidade.turmasSel}
                      usuarioSel={visibilidade.usuario}
                      anoTodos={visibilidade.anoTodos}
                      anosLetivos={anosLetivos}
                      onChangeAnoTodos={(ano) => setVisibilidade(prev => ({ ...prev, anoTodos: ano }))}
                      onChangeTipo={(t) => setVisibilidade(prev => ({ ...prev, tipo: t }))}
                      onOpenModal={(type) => setShowSelectionModal({ open: true, type })}
                    />
                  </div>
                </div>

                {/* Footer */}
                <div className="ad-ev-modal-footer">
                  <button
                    type="button"
                    className="ad-ev-btn-cancel"
                    onClick={() => { setShowModal(false); setEditingId(null) }}
                  >
                    Descartar
                  </button>
                  <motion.button
                    type="button"
                    whileHover={isSaveEnabled ? { scale: 1.01 } : undefined}
                    whileTap={isSaveEnabled ? { scale: 0.98 } : undefined}
                    className="ad-ev-btn-save"
                    disabled={!isSaveEnabled}
                    style={!isSaveEnabled ? { opacity: 0.5, cursor: 'not-allowed', boxShadow: 'none' } : undefined}
                    onClick={handleAdd}
                  >
                    <Check size={16} strokeWidth={2.8} />
                    <span>{isSaving ? 'Salvando...' : 'Confirmar e Salvar'}</span>
                  </motion.button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* 🎯 Modal de Seleção de Grupos (Equipe Escolar e Turmas) */}
      <SelecionarGruposModal
        isOpen={showSelectionModal.open && showSelectionModal.type === 'turmas'}
        onClose={() => setShowSelectionModal(prev => ({ ...prev, open: false }))}
        selectedGrupos={visibilidade.turmasSel}
        onToggleGrupo={(t) => setVisibilidade(prev => ({
          ...prev,
          turmasSel: prev.turmasSel.includes(t) ? prev.turmasSel.filter(item => item !== t) : [...prev.turmasSel, t]
        }))}
        onChangeSelected={(selected) => setVisibilidade(prev => ({ ...prev, turmasSel: selected }))}
        turmas={isMasterAdmin ? turmas : vinculatedTurmas}
        grupos={isMasterAdmin ? chatGroups : vinculatedGroups}
        anosLetivos={anosLetivos}
        initialAno={modalAnoLetivo || (selectedAno !== 'todos' ? selectedAno : anoVigente || '2026')}
      />

      {/* 👤 Modal de Seleção de Usuário Único */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showSelectionModal.open && showSelectionModal.type === 'usuario' && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="ad-ev-modal-overlay"
              style={{ zIndex: 100010 }}
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowSelectionModal({ ...showSelectionModal, open: false })
              }}
            >
              <motion.div
                initial={{ scale: 0.95, y: 16 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.95, y: 16 }}
                className="ad-ev-modal-card"
                style={{ maxWidth: 460 }}
              >
                <div className="ad-ev-modal-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(99, 102, 241, 0.12)', color: '#4f46e5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <UserCheck size={18} strokeWidth={2.3} />
                    </div>
                    <h3 style={{ fontSize: 17, fontWeight: 900, color: '#0f172a', margin: 0 }}>Selecionar Usuário</h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Fechar seleção de usuário"
                    className="ad-ev-modal-close"
                    onClick={() => setShowSelectionModal({ ...showSelectionModal, open: false })}
                  >
                    <X size={18} strokeWidth={2.4} />
                  </button>
                </div>

                <div className="ad-ev-modal-body custom-scrollbar" style={{ gap: 12 }}>
                  <div style={{ position: 'relative', width: '100%' }}>
                    <Search size={16} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8', pointerEvents: 'none', zIndex: 2 }} />
                    <input
                      autoFocus
                      type="text"
                      className="form-input ad-ev-input ad-ev-input-icon"
                      placeholder="Buscar por nome, cargo ou e-mail..."
                      value={searchTermSelection}
                      onChange={e => setSearchTermSelection(e.target.value)}
                    />
                  </div>

                  <div style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, paddingRight: 2 }}>
                    {usuariosAtivos.filter((u: any) =>
                      (u.nome || '').toLowerCase().includes(searchTermSelection.toLowerCase()) ||
                      (u.cargo || '').toLowerCase().includes(searchTermSelection.toLowerCase()) ||
                      (u.email || '').toLowerCase().includes(searchTermSelection.toLowerCase())
                    ).map((u: any) => {
                      const uTargetId = String(u.auth_id || u.id || '')
                      const uTargetEmail = String(u.email || '').trim().toLowerCase()
                      const isSelected = Boolean(
                        (visibilidade.usuarioId && uTargetId && visibilidade.usuarioId === uTargetId) ||
                        (visibilidade.usuarioEmail && uTargetEmail && visibilidade.usuarioEmail === uTargetEmail) ||
                        (!visibilidade.usuarioId && visibilidade.usuario === u.nome)
                      )
                      return (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.98 }}
                          key={u.id}
                          onClick={() => {
                            setVisibilidade(prev => ({
                              ...prev,
                              usuario: u.nome,
                              usuarioId: uTargetId,
                              usuarioEmail: uTargetEmail,
                            }))
                            setShowSelectionModal({ ...showSelectionModal, open: false })
                          }}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            textAlign: 'left',
                            background: isSelected ? '#eff6ff' : '#f8fafc',
                            border: isSelected ? '1.5px solid #93c5fd' : '1.5px solid #f1f5f9',
                            borderRadius: 14,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                            cursor: 'pointer',
                            boxSizing: 'border-box'
                          }}
                        >
                          <div style={{ width: 38, height: 38, borderRadius: '50%', background: isSelected ? '#3b82f6' : '#e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 900, color: isSelected ? '#fff' : '#475569', flexShrink: 0 }}>
                            {(u.nome || 'U').slice(0, 2).toUpperCase()}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 800, color: isSelected ? '#1e40af' : '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {u.nome || 'Sem nome'}
                            </div>
                            <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {u.cargo || 'Colaborador'}
                            </div>
                          </div>
                          {isSelected && <Check size={17} color="#3b82f6" strokeWidth={3} />}
                        </motion.button>
                      )
                    })}
                  </div>
                </div>

                <div className="ad-ev-modal-footer">
                  <button
                    type="button"
                    className="ad-ev-btn-save"
                    style={{ width: '100%', flex: '1 1 100%' }}
                    onClick={() => setShowSelectionModal({ ...showSelectionModal, open: false })}
                  >
                    <Check size={16} strokeWidth={2.8} />
                    <span>Finalizar Seleção</span>
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  )
}
