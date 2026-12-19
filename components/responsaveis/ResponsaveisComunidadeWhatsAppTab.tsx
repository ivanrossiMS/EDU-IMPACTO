'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  Filter,
  Link2,
  Loader2,
  MessageCircle,
  Phone,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Smartphone,
  Sparkles,
  Users,
  X,
  Ban,
} from 'lucide-react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { useApiQuery } from '@/hooks/useApi'
import { usePedagogicoData } from '@/lib/dataContext'
import { useApp } from '@/lib/context'
import { formatPhone } from '@/lib/utils'
import { formatBrPhoneDisplay, normalizeBrWhatsappPhone } from '@/lib/notasWhatsapp'
import {
  buildDispatchTargets,
  buildWhatsappCommunitySendUrl,
  CONFIG_WHATSAPP_COMUNIDADE_KEY,
  DEFAULT_WHATSAPP_COMUNIDADE_CONFIG,
  DEFAULT_WHATSAPP_COMUNIDADE_TEMPLATE,
  exportComunidadeCsv,
  formatarMensagemComunidadeWhatsapp,
  getFirstDayOfCurrentMonthYyyyMmDd,
  getLocalDateRangeIsoBounds,
  getTodayLocalYyyyMmDd,
  LOCAL_WHATSAPP_COMUNIDADE_STORAGE_KEY,
  makeEnvioMapKey,
  shiftLocalDaysYyyyMmDd,
  validateWhatsappCommunityUrl,
  VARIAVEIS_TEMPLATE_COMUNIDADE,
  type ComunidadeDispatchItem,
  type ModoAberturaWhatsapp,
  type ModoLinkComunidade,
  type RegistroEnvioComunidade,
  type WhatsAppComunidadeConfig,
} from '@/lib/whatsappComunidade'

type DatePreset = 'todos' | 'hoje' | '7d' | '30d' | 'mes' | 'personalizado'
type ConviteStatusFiltro = 'pendentes' | 'enviados' | 'ignorados' | 'todos'
type WhatsappQualidadeFiltro = 'todos' | 'com_wpp' | 'possivel_fixo' | 'sem_wpp'
type OrderFiltro = 'recentes' | 'antigos' | 'nome'

const MIGRATION_SQL_SNIPPET = `-- Execute no SQL Editor do Supabase (arquivo: supabase/migrations/20261219000000_create_whatsapp_comunidade_envios.sql)
CREATE INDEX IF NOT EXISTS idx_responsaveis_created_at_desc ON public.responsaveis (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_aluno_responsavel_created_at_desc ON public.aluno_responsavel (created_at DESC);
CREATE TABLE IF NOT EXISTS public.whatsapp_comunidade_envios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  responsavel_id TEXT NOT NULL REFERENCES public.responsaveis(id) ON DELETE CASCADE,
  campanha_chave TEXT NOT NULL DEFAULT 'geral',
  segmento TEXT,
  link_comunidade TEXT NOT NULL DEFAULT '',
  telefone_normalizado TEXT NOT NULL DEFAULT '',
  telefone_exibicao TEXT,
  responsavel_nome TEXT,
  status TEXT NOT NULL DEFAULT 'enviado' CHECK (status IN ('enviado', 'ignorado')),
  enviado_por TEXT,
  enviado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  observacao TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_whatsapp_comunidade_resp_campanha_uq ON public.whatsapp_comunidade_envios (responsavel_id, campanha_chave);
ALTER TABLE public.whatsapp_comunidade_envios ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role gerencia whatsapp_comunidade_envios" ON public.whatsapp_comunidade_envios;
CREATE POLICY "Service role gerencia whatsapp_comunidade_envios" ON public.whatsapp_comunidade_envios FOR ALL USING (auth.jwt()->>'role' = 'service_role') WITH CHECK (auth.jwt()->>'role' = 'service_role');`

export interface ResponsaveisComunidadeWhatsAppTabProps {
  onPendingCountChange?: (count: number) => void
}

export function ResponsaveisComunidadeWhatsAppTab({
  onPendingCountChange,
}: ResponsaveisComunidadeWhatsAppTabProps) {
  const queryClient = useQueryClient()
  const { turmas = [], cfgNiveisEnsino = [] } = usePedagogicoData()
  const { currentUser } = useApp()
  const usuarioAtual = String(currentUser?.nome || currentUser?.email || 'Equipe').trim()

  // ── Configuração da Comunidade ─────────────────────────────────────────────
  const [config, setConfig] = useState<WhatsAppComunidadeConfig>(DEFAULT_WHATSAPP_COMUNIDADE_CONFIG)
  const [showConfigPanel, setShowConfigPanel] = useState<boolean>(false)
  const [savingConfig, setSavingConfig] = useState<boolean>(false)
  const [configLoaded, setConfigLoaded] = useState<boolean>(false)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  // ── Histórico de Envios ────────────────────────────────────────────────────
  const [enviosMap, setEnviosMap] = useState<Record<string, RegistroEnvioComunidade>>({})
  const [tableExists, setTableExists] = useState<boolean>(true)
  const [dismissedMigrationNotice, setDismissedMigrationNotice] = useState<boolean>(false)
  const [loadingEnvios, setLoadingEnvios] = useState<boolean>(true)

  // ── Filtros de Data (Server-Side) & Ordenação ──────────────────────────────
  const [datePreset, setDatePreset] = useState<DatePreset>('todos')
  const [dataInicio, setDataInicio] = useState<string>('')
  const [dataFim, setDataFim] = useState<string>('')
  const [dataCampo, setDataCampo] = useState<'cadastro' | 'vinculo'>('cadastro')
  const [statusRespFiltro, setStatusRespFiltro] = useState<'ativo' | 'inativo' | 'todos_com_inativos'>('ativo')
  const [orderFiltro, setOrderFiltro] = useState<OrderFiltro>('recentes')

  // ── Filtros Client-Side (Tipos, Turma, Segmento, Convite, Telefone) ────────
  // Padrão solicitado: Pedagógico + Financeiro ativos; Outro desativado
  const [filtroPedagogico, setFiltroPedagogico] = useState<boolean>(true)
  const [filtroFinanceiro, setFiltroFinanceiro] = useState<boolean>(true)
  const [filtroOutro, setFiltroOutro] = useState<boolean>(false)
  const [conviteStatusFiltro, setConviteStatusFiltro] = useState<ConviteStatusFiltro>('pendentes')
  const [segmentoFiltro, setSegmentoFiltro] = useState<string>('todos')
  const [turmaFiltro, setTurmaFiltro] = useState<string>('todas')
  const [whatsappQualFiltro, setWhatsappQualFiltro] = useState<WhatsappQualidadeFiltro>('todos')
  const [pularDuplicadosTelefone, setPularDuplicadosTelefone] = useState<boolean>(true)
  const [busca, setBusca] = useState<string>('')

  // ── Paginação ──────────────────────────────────────────────────────────────
  const [paginaAtual, setPaginaAtual] = useState<number>(1)
  const [itensPorPagina, setItensPorPagina] = useState<number>(25)

  // ── Edição Inline de Telefone & Modal Prévia ───────────────────────────────
  const [editingPhoneRespId, setEditingPhoneRespId] = useState<string | null>(null)
  const [editingPhoneValue, setEditingPhoneValue] = useState<string>('')
  const [savingPhoneId, setSavingPhoneId] = useState<string | null>(null)

  const [modalItem, setModalItem] = useState<ComunidadeDispatchItem | null>(null)
  const [modalCustomText, setModalCustomText] = useState<string>('')
  const [modalPhoneInput, setModalPhoneInput] = useState<string>('')
  const [lastSentItemKey, setLastSentItemKey] = useState<string | null>(null)

  // Carrega configuração (localStorage + servidor)
  useEffect(() => {
    try {
      const cached = localStorage.getItem(LOCAL_WHATSAPP_COMUNIDADE_STORAGE_KEY)
      if (cached) {
        const parsed = JSON.parse(cached)
        if (parsed && typeof parsed === 'object') {
          setConfig((prev) => ({ ...prev, ...parsed }))
        }
      }
    } catch {}

    let cancelled = false
    fetch(`/api/configuracoes?chave=${encodeURIComponent(CONFIG_WHATSAPP_COMUNIDADE_KEY)}`, {
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return
        const val = data?.valor
        if (val && typeof val === 'object') {
          const merged: WhatsAppComunidadeConfig = {
            ...DEFAULT_WHATSAPP_COMUNIDADE_CONFIG,
            ...val,
            linksPorSegmento: val.linksPorSegmento || {},
          }
          setConfig(merged)
          // Se ainda não houver link configurado, abre o painel automaticamente para facilitar
          const hasAnyLink =
            Boolean(merged.linkGlobal?.trim()) ||
            Object.values(merged.linksPorSegmento || {}).some((s) => Boolean(s?.link?.trim()))
          if (!hasAnyLink) setShowConfigPanel(true)
          try {
            localStorage.setItem(LOCAL_WHATSAPP_COMUNIDADE_STORAGE_KEY, JSON.stringify(merged))
          } catch {}
        } else {
          setShowConfigPanel(true)
        }
        setConfigLoaded(true)
      })
      .catch(() => {
        if (!cancelled) setConfigLoaded(true)
      })

    return () => {
      cancelled = true
    }
  }, [])

  // Carrega histórico de envios
  const fetchEnvios = useCallback(async () => {
    setLoadingEnvios(true)
    try {
      const res = await fetch('/api/responsaveis/whatsapp-comunidade/envios', {
        cache: 'no-store',
      })
      if (!res.ok) throw new Error('Erro ao buscar histórico')
      const json = await res.json()
      const nextMap: Record<string, RegistroEnvioComunidade> = {}
      for (const row of json.envios || []) {
        if (!row?.responsavel_id) continue
        const key = makeEnvioMapKey(row.responsavel_id, row.campanha_chave || 'geral')
        nextMap[key] = row
      }
      setEnviosMap(nextMap)
      setTableExists(json.tableExists !== false)
    } catch (err) {
      console.warn('[ComunidadeWhatsApp] Falha ao carregar envios:', err)
    } finally {
      setLoadingEnvios(false)
    }
  }, [])

  useEffect(() => {
    fetchEnvios()
  }, [fetchEnvios])

  // Bounds ISO com fuso local para enviar ao backend
  const { startIso, endIso } = useMemo(
    () => getLocalDateRangeIsoBounds(dataInicio, dataFim),
    [dataInicio, dataFim]
  )

  // Query dos responsáveis (com filtro de data + ordenação no servidor)
  const {
    data: responsaveisRes,
    isLoading: loadingResponsaveis,
    isFetching: fetchingResponsaveis,
    refetch: refetchResponsaveis,
  } = useApiQuery<{ data: any[]; total: number }>(
    [
      'responsaveis-whatsapp-comunidade',
      statusRespFiltro,
      startIso,
      endIso,
      dataCampo,
      orderFiltro,
    ],
    '/api/responsaveis',
    {
      all: 'true',
      status: statusRespFiltro,
      order: orderFiltro,
      data_campo: dataCampo,
      skip_auth_lookup: 'true',
      ...(startIso ? { data_inicio: startIso } : {}),
      ...(endIso ? { data_fim: endIso } : {}),
    },
    { staleTime: 30000 }
  )

  const responsaveisRaw = responsaveisRes?.data || []

  // Lista de segmentos conhecidos (cfgNiveisEnsino + turmas + alunos)
  const segmentosDisponiveis = useMemo(() => {
    const set = new Set<string>()
    for (const n of cfgNiveisEnsino || []) {
      if (n?.nome && n?.situacao !== 'inativo') set.add(String(n.nome).trim())
    }
    for (const t of (turmas || []) as any[]) {
      const seg = String(t?.dados?.segmento || t?.segmento || '').trim()
      if (seg) set.add(seg)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [cfgNiveisEnsino, turmas])

  // Lista de turmas filtradas por segmento (para o select de Turma)
  const turmasDisponiveis = useMemo(() => {
    const map = new Map<string, string>()
    for (const t of (turmas || []) as any[]) {
      const nome = String(t?.nome || '').trim()
      if (!nome) continue
      const seg = String(t?.dados?.segmento || t?.segmento || '').trim()
      if (segmentoFiltro !== 'todos' && seg !== segmentoFiltro) continue
      if (!map.has(nome)) map.set(nome, nome)
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [turmas, segmentoFiltro])

  // Constrói os alvos de disparo (1 por responsável em 'unico', ou 1 por segmento distinto em 'por_segmento')
  const allDispatchItems = useMemo(() => {
    return buildDispatchTargets({
      responsaveis: responsaveisRaw,
      turmas,
      config,
      enviosMap,
      incluirAlunosInativos: statusRespFiltro !== 'ativo',
    })
  }, [responsaveisRaw, turmas, config, enviosMap, statusRespFiltro])

  // Telefones que já receberam convite nesta campanha (para proteção anti-duplicidade)
  const invitedPhonesByCampaign = useMemo(() => {
    const map = new Map<string, Set<string>>()
    for (const rec of Object.values(enviosMap)) {
      if (rec?.status !== 'enviado') continue
      const norm = normalizeBrWhatsappPhone(rec.telefone_normalizado)
      if (!norm) continue
      const camp = rec.campanha_chave || 'geral'
      if (!map.has(camp)) map.set(camp, new Set())
      map.get(camp)!.add(norm)
    }
    return map
  }, [enviosMap])

  // Quantas vezes cada telefone aparece nos alvos ativos (para sinalizar pai/mãe com número compartilhado)
  const phoneOccurrencesByCampaign = useMemo(() => {
    const counts = new Map<string, number>()
    for (const it of allDispatchItems) {
      if (!it.phone.norm) continue
      const k = `${it.campanhaChave}::${it.phone.norm}`
      counts.set(k, (counts.get(k) || 0) + 1)
    }
    return counts
  }, [allDispatchItems])

  // Aplica filtros de Tipo, Segmento, Turma, Qualidade WhatsApp e Busca (antes do filtro de status do convite, para KPIs precisos)
  const itemsComFiltrosDePublico = useMemo(() => {
    const q = busca
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
    const qDigits = busca.replace(/\D/g, '')

    return allDispatchItems.filter((item) => {
      // Filtro de Tipo de Responsável (Pedagógico / Financeiro / Outro)
      const anyRoleFilterActive = filtroPedagogico || filtroFinanceiro || filtroOutro
      if (anyRoleFilterActive) {
        const matchesRole =
          (filtroPedagogico && item.isPedagogico) ||
          (filtroFinanceiro && item.isFinanceiro) ||
          (filtroOutro && item.isOutro)
        if (!matchesRole) return false
      }

      // Filtro de Segmento
      if (segmentoFiltro !== 'todos') {
        const hasSeg =
          item.segmentoAlvo === segmentoFiltro ||
          item.alunosResumo.some((a) => a.segmento === segmentoFiltro)
        if (!hasSeg) return false
      }

      // Filtro de Turma
      if (turmaFiltro !== 'todas') {
        const hasTurma = item.turmasLabels.includes(turmaFiltro)
        if (!hasTurma) return false
      }

      // Filtro de Qualidade do WhatsApp
      if (whatsappQualFiltro === 'com_wpp' && !item.phone.canSend) return false
      if (whatsappQualFiltro === 'possivel_fixo' && item.phone.status !== 'possible_landline') return false
      if (whatsappQualFiltro === 'sem_wpp' && item.phone.status !== 'missing_or_invalid') return false

      // Busca textual
      if (q) {
        const nomeNorm = item.responsavelNome
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        const alunosNorm = item.alunosResumo
          .map((a) => a.nome)
          .join(' ')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        const turmasNorm = item.turmasLabels
          .join(' ')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        const phoneMatch = qDigits.length >= 3 && item.phone.norm.includes(qDigits)
        const cpfMatch = qDigits.length >= 3 && item.cpf.replace(/\D/g, '').includes(qDigits)

        if (
          !nomeNorm.includes(q) &&
          !alunosNorm.includes(q) &&
          !turmasNorm.includes(q) &&
          !phoneMatch &&
          !cpfMatch
        ) {
          return false
        }
      }

      return true
    })
  }, [
    allDispatchItems,
    filtroPedagogico,
    filtroFinanceiro,
    filtroOutro,
    segmentoFiltro,
    turmaFiltro,
    whatsappQualFiltro,
    busca,
  ])

  // KPIs do recorte atual
  const stats = useMemo(() => {
    let total = itemsComFiltrosDePublico.length
    let comWpp = 0
    let enviados = 0
    let ignorados = 0
    let pendentes = 0
    let pendentesProntos = 0

    for (const item of itemsComFiltrosDePublico) {
      const st = item.envio?.status
      if (item.phone.canSend) comWpp++
      if (st === 'enviado') {
        enviados++
      } else if (st === 'ignorado') {
        ignorados++
      } else {
        pendentes++
        const phoneAlreadyInvited =
          pularDuplicadosTelefone &&
          item.phone.norm &&
          invitedPhonesByCampaign.get(item.campanhaChave)?.has(item.phone.norm)
        if (item.phone.canSend && item.linkComunidade && !phoneAlreadyInvited) {
          pendentesProntos++
        }
      }
    }

    const progressoPct = total > 0 ? Math.round(((enviados + ignorados) / total) * 100) : 0
    return { total, comWpp, enviados, ignorados, pendentes, pendentesProntos, progressoPct }
  }, [itemsComFiltrosDePublico, pularDuplicadosTelefone, invitedPhonesByCampaign])

  // Atualiza badge na aba pai
  useEffect(() => {
    onPendingCountChange?.(stats.pendentesProntos)
  }, [stats.pendentesProntos, onPendingCountChange])

  // Filtra pelo status do convite + ordenação client-side final
  const itemsFiltrados = useMemo(() => {
    const filtered = itemsComFiltrosDePublico.filter((item) => {
      const st = item.envio?.status
      if (conviteStatusFiltro === 'pendentes') return !st
      if (conviteStatusFiltro === 'enviados') return st === 'enviado'
      if (conviteStatusFiltro === 'ignorados') return st === 'ignorado'
      return true
    })

    if (orderFiltro === 'nome') {
      return [...filtered].sort((a, b) =>
        a.responsavelNome.localeCompare(b.responsavelNome, 'pt-BR')
      )
    }
    return filtered
  }, [itemsComFiltrosDePublico, conviteStatusFiltro, orderFiltro])

  // Próximo item elegível para o botão "Enviar Próximo Pendente"
  const nextEligibleItem = useMemo(() => {
    return itemsComFiltrosDePublico.find((item) => {
      if (item.envio?.status) return false
      if (!item.phone.canSend || !item.linkComunidade) return false
      if (
        pularDuplicadosTelefone &&
        item.phone.norm &&
        invitedPhonesByCampaign.get(item.campanhaChave)?.has(item.phone.norm)
      ) {
        return false
      }
      return true
    })
  }, [itemsComFiltrosDePublico, pularDuplicadosTelefone, invitedPhonesByCampaign])

  // Paginação
  const totalPaginas = Math.max(1, Math.ceil(itemsFiltrados.length / itensPorPagina))
  const paginaSegura = Math.min(paginaAtual, totalPaginas)
  const itemsPaginados = useMemo(() => {
    const start = (paginaSegura - 1) * itensPorPagina
    return itemsFiltrados.slice(start, start + itensPorPagina)
  }, [itemsFiltrados, paginaSegura, itensPorPagina])

  useEffect(() => {
    setPaginaAtual(1)
  }, [
    datePreset,
    dataInicio,
    dataFim,
    dataCampo,
    statusRespFiltro,
    filtroPedagogico,
    filtroFinanceiro,
    filtroOutro,
    conviteStatusFiltro,
    segmentoFiltro,
    turmaFiltro,
    whatsappQualFiltro,
    busca,
  ])

  // ── Handlers de Data Preset ────────────────────────────────────────────────
  const applyDatePreset = (preset: DatePreset) => {
    setDatePreset(preset)
    const hoje = getTodayLocalYyyyMmDd()
    if (preset === 'todos') {
      setDataInicio('')
      setDataFim('')
    } else if (preset === 'hoje') {
      setDataInicio(hoje)
      setDataFim(hoje)
    } else if (preset === '7d') {
      setDataInicio(shiftLocalDaysYyyyMmDd(-6))
      setDataFim(hoje)
    } else if (preset === '30d') {
      setDataInicio(shiftLocalDaysYyyyMmDd(-29))
      setDataFim(hoje)
    } else if (preset === 'mes') {
      setDataInicio(getFirstDayOfCurrentMonthYyyyMmDd())
      setDataFim(hoje)
    }
  }

  // ── Handlers de Configuração ───────────────────────────────────────────────
  const handleSaveConfig = async () => {
    if (config.modoLink === 'unico' && config.linkGlobal.trim()) {
      const check = validateWhatsappCommunityUrl(config.linkGlobal)
      if (!check.valid) {
        toast.error(check.message || 'Link global inválido.')
        return
      }
    }

    for (const [seg, entry] of Object.entries(config.linksPorSegmento || {})) {
      if (entry?.link?.trim()) {
        const check = validateWhatsappCommunityUrl(entry.link)
        if (!check.valid) {
          toast.error(`Link do segmento "${seg}": ${check.message}`)
          return
        }
      }
    }

    setSavingConfig(true)
    const payload: WhatsAppComunidadeConfig = {
      ...config,
      linkGlobal: config.linkGlobal.trim(),
      nomeComunidadeGlobal:
        config.nomeComunidadeGlobal.trim() || 'Comunidade Oficial de Pais e Responsáveis',
      updatedAt: new Date().toISOString(),
      updatedBy: usuarioAtual,
    }

    try {
      localStorage.setItem(LOCAL_WHATSAPP_COMUNIDADE_STORAGE_KEY, JSON.stringify(payload))
    } catch {}

    try {
      const res = await fetch('/api/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chave: CONFIG_WHATSAPP_COMUNIDADE_KEY,
          valor: payload,
        }),
      })
      if (!res.ok) throw new Error('Falha ao salvar configuração')
      setConfig(payload)
      toast.success('Configurações da Comunidade WhatsApp salvas!')
    } catch (e: any) {
      toast.error(e?.message || 'Erro ao salvar configurações.')
    } finally {
      setSavingConfig(false)
    }
  }

  const insertVariableAtCursor = (tag: string) => {
    const el = textareaRef.current
    const currentText = config.templateMensagem || ''
    if (!el) {
      setConfig((prev) => ({ ...prev, templateMensagem: currentText + tag }))
      return
    }
    const start = el.selectionStart ?? currentText.length
    const end = el.selectionEnd ?? currentText.length
    const nextText = currentText.slice(0, start) + tag + currentText.slice(end)
    setConfig((prev) => ({ ...prev, templateMensagem: nextText }))
    requestAnimationFrame(() => {
      el.focus()
      const pos = start + tag.length
      el.setSelectionRange(pos, pos)
    })
  }

  // ── Persistência de Envio / Desfazer / Ignorar ─────────────────────────────
  const persistRegistroEnvio = useCallback(
    async (
      item: ComunidadeDispatchItem,
      status: 'enviado' | 'ignorado',
      phoneOverride?: string
    ) => {
      const phoneNorm = normalizeBrWhatsappPhone(phoneOverride || item.phone.norm)
      const phoneDisp = phoneNorm ? formatBrPhoneDisplay(phoneNorm) : item.phone.display || ''
      const nowIso = new Date().toISOString()

      const record: RegistroEnvioComunidade = {
        responsavel_id: item.responsavelId,
        campanha_chave: item.campanhaChave,
        segmento: item.segmentoAlvo,
        link_comunidade: item.linkComunidade,
        telefone_normalizado: phoneNorm,
        telefone_exibicao: phoneDisp,
        responsavel_nome: item.responsavelNome,
        status,
        enviado_por: usuarioAtual,
        enviado_em: nowIso,
      }

      const mapKey = makeEnvioMapKey(item.responsavelId, item.campanhaChave)
      setEnviosMap((prev) => ({ ...prev, [mapKey]: record }))

      try {
        const res = await fetch('/api/responsaveis/whatsapp-comunidade/envios', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(record),
        })
        if (!res.ok) throw new Error('Falha ao registrar envio')
        const json = await res.json()
        if (json.tableExists !== undefined) setTableExists(json.tableExists !== false)
      } catch (err) {
        console.warn('[ComunidadeWhatsApp] Erro ao persistir envio:', err)
        toast.error('Não foi possível salvar o registro no servidor. Tente novamente.')
      }
    },
    [usuarioAtual]
  )

  const removerRegistroEnvio = useCallback(async (item: ComunidadeDispatchItem) => {
    const mapKey = makeEnvioMapKey(item.responsavelId, item.campanhaChave)
    setEnviosMap((prev) => {
      const next = { ...prev }
      delete next[mapKey]
      return next
    })

    try {
      await fetch(
        `/api/responsaveis/whatsapp-comunidade/envios?responsavel_id=${encodeURIComponent(
          item.responsavelId
        )}&campanha_chave=${encodeURIComponent(item.campanhaChave)}`,
        { method: 'DELETE' }
      )
    } catch (err) {
      console.warn('[ComunidadeWhatsApp] Erro ao remover envio:', err)
    }
  }, [])

  const buildMessageForItem = useCallback(
    (item: ComunidadeDispatchItem) => {
      return formatarMensagemComunidadeWhatsapp(config.templateMensagem, {
        responsavel: item.responsavelNome,
        alunos: item.alunosResumo.map((a) => a.nome),
        turmas: item.turmasLabels,
        segmento: item.segmentoAlvo,
        nomeComunidade: item.nomeComunidade,
        linkComunidade: item.linkComunidade,
        escola: 'Colégio Impacto',
      })
    },
    [config.templateMensagem]
  )

  const handleEnviarItem = useCallback(
    (
      item: ComunidadeDispatchItem,
      customText?: string,
      customPhone?: string
    ) => {
      if (!item.linkComunidade) {
        toast.error(
          item.segmentoAlvo
            ? `Configure o link da comunidade para "${item.segmentoAlvo}" (ou ative o Link Global) antes de enviar.`
            : 'Configure o link da comunidade do WhatsApp antes de enviar.'
        )
        setShowConfigPanel(true)
        return
      }

      const phoneToUse = customPhone !== undefined ? customPhone : item.phone.norm
      const normPhone = normalizeBrWhatsappPhone(phoneToUse)
      if (!normPhone) {
        toast.error(
          `${item.responsavelNome} não possui número de WhatsApp válido. Clique no lápis ao lado do telefone para informar.`
        )
        return
      }

      const texto = customText !== undefined ? customText : buildMessageForItem(item)
      const url = buildWhatsappCommunitySendUrl(normPhone, texto, config.modoAbertura)

      if (config.modoAbertura === 'app') {
        window.location.href = url
      } else {
        window.open(url, '_blank', 'noopener,noreferrer')
      }

      setLastSentItemKey(item.itemKey)
      void persistRegistroEnvio(item, 'enviado', normPhone)

      toast.success(`WhatsApp aberto para ${item.responsavelNome}`, {
        action: {
          label: 'Desfazer',
          onClick: () => {
            void removerRegistroEnvio(item)
            toast.info(`Envio de ${item.responsavelNome} revertido para Pendente.`)
          },
        },
      })
    },
    [buildMessageForItem, config.modoAbertura, persistRegistroEnvio, removerRegistroEnvio]
  )

  const handleEnviarProximo = useCallback(() => {
    if (!nextEligibleItem) {
      toast.info('Não há mais responsáveis pendentes com WhatsApp e link configurado neste filtro.')
      return
    }
    handleEnviarItem(nextEligibleItem)
  }, [nextEligibleItem, handleEnviarItem])

  // Atalho Alt+Enter para disparo rápido na fila
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key === 'Enter' && !modalItem) {
        const tag = (e.target as HTMLElement)?.tagName
        if (tag === 'TEXTAREA' || tag === 'INPUT') return
        e.preventDefault()
        handleEnviarProximo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleEnviarProximo, modalItem])

  // Salvar telefone inline direto no cadastro do responsável
  const handleSaveInlinePhone = async (respId: string) => {
    const cleanVal = editingPhoneValue.trim()
    setSavingPhoneId(respId)
    try {
      const res = await fetch('/api/responsaveis', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: respId, telefone: cleanVal }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Erro ao atualizar telefone')
      }
      toast.success('Telefone atualizado no cadastro do responsável!')
      setEditingPhoneRespId(null)
      setEditingPhoneValue('')
      queryClient.invalidateQueries({ queryKey: ['responsaveis-whatsapp-comunidade'] })
      queryClient.invalidateQueries({ queryKey: ['responsaveis'] })
    } catch (e: any) {
      toast.error(e?.message || 'Erro ao salvar telefone.')
    } finally {
      setSavingPhoneId(null)
    }
  }

  const handleCopyMessage = async (item: ComunidadeDispatchItem) => {
    const msg = buildMessageForItem(item)
    try {
      await navigator.clipboard.writeText(msg)
      toast.success(`Mensagem de ${item.responsavelNome} copiada!`)
    } catch {
      toast.error('Não foi possível copiar para a área de transferência.')
    }
  }

  const handleExportCsv = () => {
    if (itemsFiltrados.length === 0) {
      toast.info('Nenhum item no filtro atual para exportar.')
      return
    }
    const csv = exportComunidadeCsv(itemsFiltrados)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `comunidade_whatsapp_${getTodayLocalYyyyMmDd()}.csv`
    link.click()
    URL.revokeObjectURL(url)
    toast.success(`${itemsFiltrados.length} registro(s) exportado(s)!`)
  }

  // Amostra para prévia ao vivo no editor
  const previewSampleItem = useMemo<ComunidadeDispatchItem>(() => {
    if (itemsFiltrados.length > 0) return itemsFiltrados[0]
    if (allDispatchItems.length > 0) return allDispatchItems[0]
    return {
      itemKey: 'preview',
      responsavel: {},
      responsavelId: '000000',
      responsavelNome: 'Maria Silva',
      cpf: '',
      createdAt: new Date().toISOString(),
      ultimoVinculoEm: null,
      isResponsavelInativo: false,
      isFinanceiro: true,
      isPedagogico: true,
      isOutro: false,
      phone: {
        raw: '(67) 99999-0000',
        norm: '5567999990000',
        display: '(67) 99999-0000',
        status: 'valid_mobile',
        canSend: true,
      },
      alunosResumo: [
        {
          id: '1',
          nome: 'Lucas Silva',
          turmaNome: '6º Ano A',
          segmento: segmentosDisponiveis[0] || 'Ensino Fundamental II',
          inativo: false,
          parentesco: 'Mãe',
          isFinanceiro: true,
          isPedagogico: true,
          isOutro: false,
        },
      ],
      turmasLabels: ['6º Ano A'],
      segmentoAlvo: segmentosDisponiveis[0] || 'Ensino Fundamental II',
      isFallbackGlobal: false,
      campanhaChave: 'geral',
      linkComunidade: config.linkGlobal || 'https://chat.whatsapp.com/ExemploLinkComunidade',
      nomeComunidade: config.nomeComunidadeGlobal || 'Comunidade Oficial de Pais e Responsáveis',
      envio: null,
    }
  }, [itemsFiltrados, allDispatchItems, segmentosDisponiveis, config])

  const previewText = useMemo(() => {
    return formatarMensagemComunidadeWhatsapp(config.templateMensagem, {
      responsavel: previewSampleItem.responsavelNome,
      alunos: previewSampleItem.alunosResumo.map((a) => a.nome),
      turmas: previewSampleItem.turmasLabels,
      segmento: previewSampleItem.segmentoAlvo,
      nomeComunidade: previewSampleItem.nomeComunidade,
      linkComunidade:
        previewSampleItem.linkComunidade ||
        config.linkGlobal ||
        'https://chat.whatsapp.com/SeuLinkAqui',
      escola: 'Colégio Impacto',
    })
  }, [config.templateMensagem, config.linkGlobal, previewSampleItem])

  const globalLinkCheck = useMemo(
    () => (config.linkGlobal.trim() ? validateWhatsappCommunityUrl(config.linkGlobal) : null),
    [config.linkGlobal]
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Aviso se a tabela dedicada ainda não foi criada no Supabase */}
      {!tableExists && !dismissedMigrationNotice && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            padding: '12px 16px',
            borderRadius: 14,
            background: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertTriangle size={18} style={{ color: '#d97706', flexShrink: 0 }} />
            <div>
              <strong>Modo de compatibilidade ativo:</strong> a tabela{' '}
              <code>whatsapp_comunidade_envios</code> ainda não existe no Supabase (os envios estão
              sendo salvos normalmente em fallback). Rode a migração SQL no Supabase quando puder.
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(MIGRATION_SQL_SNIPPET)
                toast.success('SQL da migração copiado!')
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px',
                borderRadius: 8,
                border: '1px solid #f59e0b',
                background: '#fff',
                color: '#92400e',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              <Copy size={13} /> Copiar SQL
            </button>
            <button
              type="button"
              onClick={() => setDismissedMigrationNotice(true)}
              aria-label="Fechar aviso"
              style={{
                background: 'transparent',
                border: 'none',
                color: '#92400e',
                cursor: 'pointer',
                padding: 4,
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {/* ── Card de Configuração da Comunidade (Recolhível) ───────────────────── */}
      <div
        className="glass-card"
        style={{
          padding: 0,
          overflow: 'hidden',
          border: '1px solid #bbf7d0',
          background: '#fff',
          borderRadius: 16,
        }}
      >
        <div
          onClick={() => setShowConfigPanel((v) => !v)}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 20px',
            background: 'linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 100%)',
            borderBottom: showConfigPanel ? '1px solid #bbf7d0' : 'none',
            cursor: 'pointer',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 11,
                background: '#16a34a',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 10px rgba(22,163,74,0.25)',
              }}
            >
              <Settings2 size={18} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                Configuração do Link e Mensagem da Comunidade
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: config.modoLink === 'unico' ? '#dcfce7' : '#dbeafe',
                    color: config.modoLink === 'unico' ? '#15803d' : '#1d4ed8',
                  }}
                >
                  {config.modoLink === 'unico' ? 'Link Único (Todos)' : 'Links por Segmento'}
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: '#475569', marginTop: 2 }}>
                {configLoaded && config.linkGlobal
                  ? `Link principal: ${config.linkGlobal}`
                  : 'Clique aqui para configurar o link oficial da Comunidade do WhatsApp e o texto do convite.'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: '#15803d',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              {showConfigPanel ? 'Recolher' : 'Editar Link e Mensagem'}
              {showConfigPanel ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </span>
          </div>
        </div>

        {showConfigPanel && (
          <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Linha 1: Modo do Link & Modo de Abertura */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
                gap: 16,
              }}
            >
              {/* Modo de distribuição de link */}
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: '#334155', textTransform: 'uppercase', marginBottom: 8 }}>
                  Modo de Convite
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {(
                    [
                      {
                        id: 'unico',
                        label: '1 Link para Todos',
                        desc: 'Mesma comunidade para toda a escola',
                      },
                      {
                        id: 'por_segmento',
                        label: 'Link por Segmento',
                        desc: 'Infantil, Fundamental, Médio...',
                      },
                    ] as Array<{ id: ModoLinkComunidade; label: string; desc: string }>
                  ).map((opt) => {
                    const active = config.modoLink === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, modoLink: opt.id }))}
                        style={{
                          flex: 1,
                          minWidth: 140,
                          textAlign: 'left',
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: active ? '2px solid #16a34a' : '1px solid #cbd5e1',
                          background: active ? '#f0fdf4' : '#fff',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontSize: 13, fontWeight: 800, color: active ? '#15803d' : '#0f172a' }}>
                          {opt.label}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>{opt.desc}</div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Preferência de Abertura do WhatsApp */}
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: '#334155', textTransform: 'uppercase', marginBottom: 8 }}>
                  Onde abrir o WhatsApp ao clicar em Enviar
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {(
                    [
                      {
                        id: 'web',
                        label: 'WhatsApp Web (Navegador)',
                        desc: 'Usa api.whatsapp.com (universal)',
                      },
                      {
                        id: 'app',
                        label: 'App WhatsApp Desktop',
                        desc: 'Abre direto no app do Mac/Windows',
                      },
                    ] as Array<{ id: ModoAberturaWhatsapp; label: string; desc: string }>
                  ).map((opt) => {
                    const active = config.modoAbertura === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, modoAbertura: opt.id }))}
                        style={{
                          flex: 1,
                          minWidth: 150,
                          textAlign: 'left',
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: active ? '2px solid #2563eb' : '1px solid #cbd5e1',
                          background: active ? '#eff6ff' : '#fff',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontSize: 13, fontWeight: 800, color: active ? '#1d4ed8' : '#0f172a' }}>
                          {opt.label}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>{opt.desc}</div>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Link Global (usado no modo único ou como fallback no modo por segmento) */}
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Link2 size={15} style={{ color: '#16a34a' }} />
                  {config.modoLink === 'unico'
                    ? 'Link Oficial da Comunidade do WhatsApp'
                    : 'Link Global (Fallback quando um segmento não tiver link próprio)'}
                </div>
                {config.modoLink === 'por_segmento' && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={config.fallbackParaGlobal}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, fallbackParaGlobal: e.target.checked }))
                      }
                    />
                    Usar link global se faltar link no segmento
                  </label>
                )}
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                  gap: 12,
                }}
              >
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                    Nome da Comunidade (para variável {'{nome_comunidade}'})
                  </label>
                  <input
                    className="form-input"
                    value={config.nomeComunidadeGlobal}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, nomeComunidadeGlobal: e.target.value }))
                    }
                    placeholder="Ex.: Comunidade Oficial Colégio Impacto"
                    style={{ background: '#fff' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                    Link de Convite (https://chat.whatsapp.com/...)
                  </label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="form-input"
                      value={config.linkGlobal}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, linkGlobal: e.target.value }))
                      }
                      placeholder="https://chat.whatsapp.com/..."
                      style={{
                        background: '#fff',
                        flex: 1,
                        borderColor:
                          globalLinkCheck && !globalLinkCheck.valid ? '#ef4444' : undefined,
                      }}
                    />
                    {config.linkGlobal.trim() && (
                      <>
                        <button
                          type="button"
                          title="Testar link em nova aba"
                          onClick={() =>
                            window.open(config.linkGlobal.trim(), '_blank', 'noopener,noreferrer')
                          }
                          className="neo-btn neo-btn-secondary"
                          style={{ padding: '0 10px' }}
                        >
                          <ExternalLink size={14} />
                        </button>
                        <button
                          type="button"
                          title="Copiar link"
                          onClick={async () => {
                            await navigator.clipboard.writeText(config.linkGlobal.trim())
                            toast.success('Link copiado!')
                          }}
                          className="neo-btn neo-btn-secondary"
                          style={{ padding: '0 10px' }}
                        >
                          <Copy size={14} />
                        </button>
                      </>
                    )}
                  </div>
                  {globalLinkCheck && !globalLinkCheck.valid && (
                    <div style={{ fontSize: 11.5, color: '#dc2626', marginTop: 4, fontWeight: 600 }}>
                      {globalLinkCheck.message}
                    </div>
                  )}
                  {globalLinkCheck && globalLinkCheck.valid && !globalLinkCheck.isOfficialWhatsappLink && (
                    <div style={{ fontSize: 11.5, color: '#d97706', marginTop: 4, fontWeight: 600 }}>
                      {globalLinkCheck.message}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Links específicos por segmento */}
            {config.modoLink === 'por_segmento' && (
              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a' }}>
                  Links Específicos por Segmento Escolar
                </div>
                {segmentosDisponiveis.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: '#64748b' }}>
                    Nenhum segmento cadastrado em Níveis de Ensino / Turmas.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {segmentosDisponiveis.map((seg) => {
                      const entry = config.linksPorSegmento?.[seg] || {
                        link: '',
                        nomeComunidade: `Comunidade ${seg}`,
                      }
                      const check = entry.link.trim()
                        ? validateWhatsappCommunityUrl(entry.link)
                        : null
                      return (
                        <div
                          key={seg}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'minmax(160px, 220px) minmax(180px, 1fr) minmax(240px, 1.4fr)',
                            gap: 10,
                            alignItems: 'center',
                            background: '#fff',
                            padding: 10,
                            borderRadius: 10,
                            border: '1px solid #e2e8f0',
                          }}
                        >
                          <div style={{ fontSize: 13, fontWeight: 800, color: '#1e293b' }}>
                            {seg}
                          </div>
                          <input
                            className="form-input"
                            placeholder={`Nome (ex.: Comunidade ${seg})`}
                            value={entry.nomeComunidade}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                linksPorSegmento: {
                                  ...(prev.linksPorSegmento || {}),
                                  [seg]: {
                                    link: entry.link,
                                    nomeComunidade: e.target.value,
                                  },
                                },
                              }))
                            }
                          />
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input
                              className="form-input"
                              placeholder="https://chat.whatsapp.com/..."
                              value={entry.link}
                              onChange={(e) =>
                                setConfig((prev) => ({
                                  ...prev,
                                  linksPorSegmento: {
                                    ...(prev.linksPorSegmento || {}),
                                    [seg]: {
                                      link: e.target.value,
                                      nomeComunidade:
                                        entry.nomeComunidade || `Comunidade ${seg}`,
                                    },
                                  },
                                }))
                              }
                              style={{
                                flex: 1,
                                borderColor: check && !check.valid ? '#ef4444' : undefined,
                              }}
                            />
                            {entry.link.trim() && (
                              <button
                                type="button"
                                title="Testar link"
                                onClick={() =>
                                  window.open(entry.link.trim(), '_blank', 'noopener,noreferrer')
                                }
                                className="neo-btn neo-btn-secondary"
                                style={{ padding: '0 9px' }}
                              >
                                <ExternalLink size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Editor de Mensagem + Preview WhatsApp lado a lado */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
                gap: 16,
                alignItems: 'start',
              }}
            >
              {/* Editor */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <label style={{ fontSize: 13, fontWeight: 800, color: '#0f172a' }}>
                    Modelo da Mensagem de Convite
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setConfig((prev) => ({
                        ...prev,
                        templateMensagem: DEFAULT_WHATSAPP_COMUNIDADE_TEMPLATE,
                      }))
                      toast.info('Modelo padrão restaurado.')
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 12,
                      fontWeight: 700,
                      color: '#475569',
                      background: '#f1f5f9',
                      border: '1px solid #cbd5e1',
                      borderRadius: 8,
                      padding: '4px 10px',
                      cursor: 'pointer',
                    }}
                  >
                    <RotateCcw size={12} /> Restaurar Padrão
                  </button>
                </div>

                {/* Chips de Variáveis */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {VARIAVEIS_TEMPLATE_COMUNIDADE.map((v) => (
                    <button
                      key={v.tag}
                      type="button"
                      title={v.desc}
                      onClick={() => insertVariableAtCursor(v.tag)}
                      style={{
                        fontSize: 11.5,
                        fontWeight: 700,
                        padding: '4px 8px',
                        borderRadius: 8,
                        background: '#eff6ff',
                        border: '1px solid #bfdbfe',
                        color: '#1d4ed8',
                        cursor: 'pointer',
                      }}
                    >
                      + {v.tag}
                    </button>
                  ))}
                </div>

                <textarea
                  ref={textareaRef}
                  className="form-input"
                  rows={9}
                  value={config.templateMensagem}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, templateMensagem: e.target.value }))
                  }
                  style={{
                    fontFamily: 'inherit',
                    fontSize: 13,
                    lineHeight: 1.5,
                    resize: 'vertical',
                    background: '#fff',
                  }}
                />
              </div>

              {/* Pré-visualização estilo WhatsApp */}
              <div
                style={{
                  borderRadius: 14,
                  overflow: 'hidden',
                  border: '1px solid #cbd5e1',
                  background: '#efeae2',
                }}
              >
                <div
                  style={{
                    background: '#075e54',
                    color: '#fff',
                    padding: '10px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <MessageCircle size={16} />
                    <span style={{ fontSize: 12.5, fontWeight: 700 }}>
                      Pré-visualização ao vivo ({previewSampleItem.responsavelNome})
                    </span>
                  </div>
                  <span style={{ fontSize: 11, opacity: 0.85 }}>WhatsApp</span>
                </div>
                <div style={{ padding: 16 }}>
                  <div
                    style={{
                      background: '#d9fdd3',
                      color: '#111b21',
                      padding: '10px 14px',
                      borderRadius: '10px 0 10px 10px',
                      fontSize: 13,
                      lineHeight: 1.48,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.12)',
                    }}
                  >
                    {previewText}
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={handleSaveConfig}
                disabled={savingConfig}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '10px 20px',
                  borderRadius: 11,
                  border: 'none',
                  background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
                  color: '#fff',
                  fontSize: 13.5,
                  fontWeight: 800,
                  cursor: savingConfig ? 'wait' : 'pointer',
                  boxShadow: '0 4px 12px rgba(22, 163, 74, 0.25)',
                }}
              >
                {savingConfig ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                Salvar Configurações da Comunidade
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── KPIs + Barra Fixa de Disparo Rápido ("Modo Turbo") ───────────────── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
          gap: 12,
        }}
      >
        {[
          {
            label: 'No Filtro Atual',
            value: stats.total,
            color: '#0f172a',
            bg: '#fff',
            border: '#e2e8f0',
            icon: <Users size={16} style={{ color: '#3b82f6' }} />,
          },
          {
            label: 'Com WhatsApp Válido',
            value: stats.comWpp,
            color: '#0369a1',
            bg: '#f0f9ff',
            border: '#bae6fd',
            icon: <Smartphone size={16} style={{ color: '#0284c7' }} />,
          },
          {
            label: 'Pendentes (Prontos)',
            value: stats.pendentesProntos,
            sub: stats.pendentes !== stats.pendentesProntos ? `${stats.pendentes} no total` : undefined,
            color: '#b45309',
            bg: '#fffbeb',
            border: '#fde68a',
            icon: <Clock size={16} style={{ color: '#d97706' }} />,
          },
          {
            label: 'Já Enviados',
            value: stats.enviados,
            color: '#15803d',
            bg: '#f0fdf4',
            border: '#bbf7d0',
            icon: <CheckCircle2 size={16} style={{ color: '#16a34a' }} />,
          },
          {
            label: 'Progresso',
            value: `${stats.progressoPct}%`,
            color: '#6d28d9',
            bg: '#f5f3ff',
            border: '#ddd6fe',
            icon: <Sparkles size={16} style={{ color: '#7c3aed' }} />,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            style={{
              padding: '12px 14px',
              borderRadius: 14,
              background: kpi.bg,
              border: `1px solid ${kpi.border}`,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                {kpi.label}
              </span>
              {kpi.icon}
            </div>
            <div style={{ fontSize: 22, fontWeight: 900, color: kpi.color, lineHeight: 1.1 }}>
              {kpi.value}
            </div>
            {kpi.sub && <div style={{ fontSize: 11, color: '#92400e', fontWeight: 600 }}>{kpi.sub}</div>}
          </div>
        ))}
      </div>

      {/* Barra Sticky de Ação Rápida */}
      <div
        style={{
          position: 'sticky',
          top: 10,
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          padding: '12px 18px',
          borderRadius: 14,
          background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
          color: '#fff',
          boxShadow: '0 10px 24px rgba(15, 23, 42, 0.22)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Send size={15} style={{ color: '#4ade80' }} />
            Disparo Rápido da Comunidade
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.14)',
                color: '#e2e8f0',
              }}
            >
              {config.modoAbertura === 'app' ? 'App Desktop' : 'WhatsApp Web'}
            </span>
          </div>
          <div style={{ fontSize: 12, color: '#cbd5e1' }}>
            {nextEligibleItem
              ? `Próximo da fila: ${nextEligibleItem.responsavelNome} (${nextEligibleItem.phone.display}) — Atalho: Alt + Enter`
              : 'Nenhum responsável pendente pronto para disparo no filtro atual.'}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => {
              refetchResponsaveis()
              void fetchEnvios()
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '9px 12px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.08)',
              color: '#fff',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
            title="Atualizar lista e envios"
          >
            <RefreshCw size={14} className={fetchingResponsaveis || loadingEnvios ? 'animate-spin' : ''} />
            Atualizar
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '9px 12px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.08)',
              color: '#fff',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Download size={14} />
            Exportar CSV
          </button>

          <button
            type="button"
            onClick={handleEnviarProximo}
            disabled={!nextEligibleItem}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 18px',
              borderRadius: 11,
              border: 'none',
              background: nextEligibleItem
                ? 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)'
                : '#475569',
              color: '#fff',
              fontSize: 13.5,
              fontWeight: 800,
              cursor: nextEligibleItem ? 'pointer' : 'not-allowed',
              boxShadow: nextEligibleItem ? '0 4px 14px rgba(34, 197, 94, 0.35)' : 'none',
            }}
          >
            <MessageCircle size={16} />
            Enviar Próximo Pendente ({stats.pendentesProntos})
          </button>
        </div>
      </div>

      {/* ── Painel de Filtros ────────────────────────────────────────────────── */}
      <div
        className="glass-card"
        style={{
          padding: 16,
          background: '#fff',
          borderRadius: 16,
          border: '1px solid #e2e8f0',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        {/* Linha 1: Filtro de Data de Cadastro (Presets + De/Até + Campo) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            paddingBottom: 12,
            borderBottom: '1px solid #f1f5f9',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                fontWeight: 800,
                color: '#334155',
                textTransform: 'uppercase',
              }}
            >
              <Calendar size={14} style={{ color: '#2563eb' }} />
              Período:
            </span>
            {(
              [
                { id: 'todos', label: 'Qualquer data' },
                { id: 'hoje', label: 'Hoje' },
                { id: '7d', label: 'Últimos 7 dias' },
                { id: '30d', label: 'Últimos 30 dias' },
                { id: 'mes', label: 'Este mês' },
                { id: 'personalizado', label: 'Personalizado' },
              ] as Array<{ id: DatePreset; label: string }>
            ).map((p) => {
              const active = datePreset === p.id
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyDatePreset(p.id)}
                  style={{
                    padding: '5px 11px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: active ? '1px solid #2563eb' : '1px solid #cbd5e1',
                    background: active ? '#dbeafe' : '#f8fafc',
                    color: active ? '#1d4ed8' : '#475569',
                  }}
                >
                  {p.label}
                </button>
              )
            })}
          </div>

          {/* Inputs de De / Até + Seletor Cadastro vs Vínculo */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <select
              className="form-input"
              value={dataCampo}
              onChange={(e) => setDataCampo(e.target.value as 'cadastro' | 'vinculo')}
              style={{
                width: 'auto',
                height: 34,
                fontSize: 12,
                fontWeight: 700,
                background: '#f8fafc',
                padding: '0 10px',
              }}
              title="Qual data usar no filtro de período"
            >
              <option value="cadastro">Data de Cadastro</option>
              <option value="vinculo">Último Vínculo de Aluno</option>
            </select>

            <input
              type="date"
              className="form-input"
              value={dataInicio}
              onChange={(e) => {
                setDataInicio(e.target.value)
                setDatePreset('personalizado')
              }}
              style={{ width: 138, height: 34, fontSize: 12, padding: '0 8px' }}
              aria-label="Data inicial"
            />
            <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>até</span>
            <input
              type="date"
              className="form-input"
              value={dataFim}
              onChange={(e) => {
                setDataFim(e.target.value)
                setDatePreset('personalizado')
              }}
              style={{ width: 138, height: 34, fontSize: 12, padding: '0 8px' }}
              aria-label="Data final"
            />
          </div>
        </div>

        {/* Linha 2: Tipos de Responsável (Padrão: Pedagógico + Financeiro) + Anti-duplicidade */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#334155', textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Filter size={13} style={{ color: '#7c3aed' }} />
              Tipo de Responsável:
            </span>

            {[
              {
                label: 'Pedagógico',
                checked: filtroPedagogico,
                toggle: () => setFiltroPedagogico((v) => !v),
                color: '#7c3aed',
                bg: '#f3e8ff',
              },
              {
                label: 'Financeiro',
                checked: filtroFinanceiro,
                toggle: () => setFiltroFinanceiro((v) => !v),
                color: '#059669',
                bg: '#d1fae5',
              },
              {
                label: 'Outro',
                checked: filtroOutro,
                toggle: () => setFiltroOutro((v) => !v),
                color: '#d97706',
                bg: '#fef3c7',
              },
            ].map((role) => (
              <button
                key={role.label}
                type="button"
                onClick={role.toggle}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 12px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: role.checked ? `1.5px solid ${role.color}` : '1px solid #cbd5e1',
                  background: role.checked ? role.bg : '#fff',
                  color: role.checked ? role.color : '#64748b',
                }}
              >
                {role.checked && <Check size={12} />}
                {role.label}
              </button>
            ))}
          </div>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              fontSize: 12.5,
              fontWeight: 600,
              color: '#334155',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={pularDuplicadosTelefone}
              onChange={(e) => setPularDuplicadosTelefone(e.target.checked)}
            />
            Pular telefones já convidados na campanha (evita enviar 2x para o mesmo WhatsApp)
          </label>
        </div>

        {/* Linha 3: Busca + Dropdowns */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(220px, 1.5fr) repeat(auto-fit, minmax(155px, 1fr))',
            gap: 10,
          }}
        >
          <div style={{ position: 'relative' }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#94a3b8',
              }}
            />
            <input
              className="form-input"
              placeholder="Buscar responsável, aluno, telefone ou CPF..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              style={{ paddingLeft: 34, background: '#f8fafc', height: 38, fontSize: 13 }}
            />
          </div>

          <select
            className="form-input"
            value={conviteStatusFiltro}
            onChange={(e) => setConviteStatusFiltro(e.target.value as ConviteStatusFiltro)}
            style={{ background: '#f8fafc', height: 38, fontSize: 12.5, fontWeight: 700 }}
          >
            <option value="pendentes">Convite: Pendentes</option>
            <option value="enviados">Convite: Já Enviados</option>
            <option value="ignorados">Convite: Ignorados</option>
            <option value="todos">Convite: Todos</option>
          </select>

          <select
            className="form-input"
            value={segmentoFiltro}
            onChange={(e) => {
              setSegmentoFiltro(e.target.value)
              setTurmaFiltro('todas')
            }}
            style={{ background: '#f8fafc', height: 38, fontSize: 12.5, fontWeight: 700 }}
          >
            <option value="todos">Todos os Segmentos</option>
            {segmentosDisponiveis.map((seg) => (
              <option key={seg} value={seg}>
                {seg}
              </option>
            ))}
          </select>

          <select
            className="form-input"
            value={turmaFiltro}
            onChange={(e) => setTurmaFiltro(e.target.value)}
            style={{ background: '#f8fafc', height: 38, fontSize: 12.5, fontWeight: 700 }}
          >
            <option value="todas">Todas as Turmas</option>
            {turmasDisponiveis.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            className="form-input"
            value={whatsappQualFiltro}
            onChange={(e) => setWhatsappQualFiltro(e.target.value as WhatsappQualidadeFiltro)}
            style={{ background: '#f8fafc', height: 38, fontSize: 12.5, fontWeight: 700 }}
          >
            <option value="todos">WhatsApp: Todos</option>
            <option value="com_wpp">Com WhatsApp válido</option>
            <option value="possivel_fixo">Possível telefone fixo</option>
            <option value="sem_wpp">Sem WhatsApp / Inválido</option>
          </select>

          <select
            className="form-input"
            value={statusRespFiltro}
            onChange={(e) => setStatusRespFiltro(e.target.value as any)}
            style={{ background: '#f8fafc', height: 38, fontSize: 12.5, fontWeight: 700 }}
          >
            <option value="ativo">Responsáveis Ativos</option>
            <option value="inativo">Apenas Inativos</option>
            <option value="todos_com_inativos">Todos (c/ Inativos)</option>
          </select>

          <select
            className="form-input"
            value={orderFiltro}
            onChange={(e) => setOrderFiltro(e.target.value as OrderFiltro)}
            style={{ background: '#f8fafc', height: 38, fontSize: 12.5, fontWeight: 700 }}
          >
            <option value="recentes">Mais recentes primeiro</option>
            <option value="antigos">Mais antigos primeiro</option>
            <option value="nome">Ordem alfabética (A-Z)</option>
          </select>
        </div>
      </div>

      {/* ── Tabela de Responsáveis para Envio ────────────────────────────────── */}
      <div
        className="glass-card"
        style={{
          padding: 0,
          overflowX: 'auto',
          borderRadius: 16,
          border: '1px solid #e2e8f0',
          background: '#fff',
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 920 }}>
          <thead>
            <tr style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)', color: '#fff' }}>
              <th style={{ textAlign: 'left', padding: '13px 16px', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase' }}>
                Responsável & Cadastro
              </th>
              <th style={{ textAlign: 'left', padding: '13px 16px', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase' }}>
                Alunos / Turma / Segmento
              </th>
              <th style={{ textAlign: 'left', padding: '13px 16px', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase' }}>
                Tipo
              </th>
              <th style={{ textAlign: 'left', padding: '13px 16px', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase' }}>
                WhatsApp
              </th>
              <th style={{ textAlign: 'left', padding: '13px 16px', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase' }}>
                Comunidade / Status
              </th>
              <th style={{ textAlign: 'right', padding: '13px 16px', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase' }}>
                Ações Rápidas
              </th>
            </tr>
          </thead>
          <tbody>
            {loadingResponsaveis ? (
              <tr>
                <td colSpan={6} style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                    <Loader2 size={18} className="animate-spin" /> Carregando responsáveis...
                  </div>
                </td>
              </tr>
            ) : itemsPaginados.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>
                  Nenhum responsável encontrado para os filtros selecionados.
                </td>
              </tr>
            ) : (
              itemsPaginados.map((item) => {
                const isNext = nextEligibleItem?.itemKey === item.itemKey
                const isJustSent = lastSentItemKey === item.itemKey
                const phoneRepeatCount = item.phone.norm
                  ? phoneOccurrencesByCampaign.get(`${item.campanhaChave}::${item.phone.norm}`) || 0
                  : 0
                const phoneAlreadyInvitedElsewhere =
                  !item.envio &&
                  Boolean(item.phone.norm) &&
                  Boolean(invitedPhonesByCampaign.get(item.campanhaChave)?.has(item.phone.norm))

                const isEditingThisPhone = editingPhoneRespId === item.responsavelId

                return (
                  <tr
                    key={item.itemKey}
                    style={{
                      borderBottom: '1px solid #e2e8f0',
                      background: isJustSent
                        ? '#f0fdf4'
                        : isNext
                          ? '#eff6ff'
                          : '#fff',
                      transition: 'background 0.2s',
                    }}
                  >
                    {/* Responsável & Data de Cadastro */}
                    <td style={{ padding: '12px 16px', verticalAlign: 'top' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800, fontSize: 13.5, color: '#0f172a' }}>
                            {item.responsavelNome}
                          </span>
                          {isNext && (
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 800,
                                padding: '2px 7px',
                                borderRadius: 999,
                                background: '#2563eb',
                                color: '#fff',
                              }}
                            >
                              PRÓXIMO
                            </span>
                          )}
                          {item.isResponsavelInativo && (
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 800,
                                padding: '2px 7px',
                                borderRadius: 999,
                                background: '#fee2e2',
                                color: '#b91c1c',
                              }}
                            >
                              Inativo
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#64748b', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <span>
                            Cadastro:{' '}
                            <strong>
                              {item.createdAt
                                ? new Date(item.createdAt).toLocaleDateString('pt-BR')
                                : '—'}
                            </strong>
                          </span>
                          {item.ultimoVinculoEm && (
                            <span>
                              • Vínculo:{' '}
                              {new Date(item.ultimoVinculoEm).toLocaleDateString('pt-BR')}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Alunos / Turma / Segmento */}
                    <td style={{ padding: '12px 16px', verticalAlign: 'top' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {item.alunosResumo.length > 0 ? (
                          item.alunosResumo.map((alu) => (
                            <div
                              key={`${item.itemKey}-${alu.id}`}
                              style={{
                                fontSize: 12,
                                color: '#334155',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 5,
                                flexWrap: 'wrap',
                              }}
                            >
                              <span>{alu.nome}</span>
                              {alu.turmaNome && (
                                <span
                                  style={{
                                    fontSize: 10.5,
                                    padding: '1px 6px',
                                    borderRadius: 6,
                                    background: '#f1f5f9',
                                    color: '#475569',
                                    fontWeight: 700,
                                  }}
                                >
                                  {alu.turmaNome}
                                </span>
                              )}
                              {alu.segmento && (
                                <span
                                  style={{
                                    fontSize: 10.5,
                                    padding: '1px 6px',
                                    borderRadius: 6,
                                    background: '#eff6ff',
                                    color: '#1d4ed8',
                                    fontWeight: 700,
                                  }}
                                >
                                  {alu.segmento}
                                </span>
                              )}
                            </div>
                          ))
                        ) : (
                          <span style={{ fontSize: 12, color: '#94a3b8' }}>Sem aluno ativo vinculado</span>
                        )}
                      </div>
                    </td>

                    {/* Tipo */}
                    <td style={{ padding: '12px 16px', verticalAlign: 'top' }}>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {item.isFinanceiro && (
                          <span style={{ padding: '2px 8px', background: '#10b981', color: '#fff', borderRadius: 12, fontSize: 10.5, fontWeight: 700 }}>
                            Financeiro
                          </span>
                        )}
                        {item.isPedagogico && (
                          <span style={{ padding: '2px 8px', background: '#8b5cf6', color: '#fff', borderRadius: 12, fontSize: 10.5, fontWeight: 700 }}>
                            Pedagógico
                          </span>
                        )}
                        {item.isOutro && (
                          <span style={{ padding: '2px 8px', background: '#f59e0b', color: '#fff', borderRadius: 12, fontSize: 10.5, fontWeight: 700 }}>
                            Outro
                          </span>
                        )}
                      </div>
                    </td>

                    {/* WhatsApp (com edição inline) */}
                    <td style={{ padding: '12px 16px', verticalAlign: 'top' }}>
                      {isEditingThisPhone ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <input
                            className="form-input"
                            value={editingPhoneValue}
                            onChange={(e) => setEditingPhoneValue(formatPhone(e.target.value))}
                            placeholder="(67) 99999-9999"
                            style={{ width: 138, height: 32, fontSize: 12, padding: '0 8px' }}
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveInlinePhone(item.responsavelId)}
                            disabled={savingPhoneId === item.responsavelId}
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: 8,
                              border: 'none',
                              background: '#16a34a',
                              color: '#fff',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                            title="Salvar telefone"
                          >
                            {savingPhoneId === item.responsavelId ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Check size={14} />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPhoneRespId(null)
                              setEditingPhoneValue('')
                            }}
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: 8,
                              border: '1px solid #cbd5e1',
                              background: '#fff',
                              color: '#64748b',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                            title="Cancelar"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span
                              style={{
                                fontSize: 12.5,
                                fontWeight: 700,
                                color:
                                  item.phone.status === 'valid_mobile'
                                    ? '#0f172a'
                                    : item.phone.status === 'possible_landline'
                                      ? '#b45309'
                                      : '#dc2626',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <Phone size={12} />
                              {item.phone.display || 'Sem telefone'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPhoneRespId(item.responsavelId)
                                setEditingPhoneValue(item.phone.display || item.phone.raw || '')
                              }}
                              title="Editar telefone no cadastro"
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: '#64748b',
                                cursor: 'pointer',
                                padding: 2,
                              }}
                            >
                              <Edit2 size={12} />
                            </button>
                          </div>

                          {item.phone.status === 'possible_landline' && (
                            <span style={{ fontSize: 10.5, color: '#d97706', fontWeight: 700 }}>
                              Possível fixo (verifique WhatsApp)
                            </span>
                          )}
                          {phoneAlreadyInvitedElsewhere && (
                            <span style={{ fontSize: 10.5, color: '#7c3aed', fontWeight: 700 }}>
                              Este número já recebeu convite nesta campanha
                            </span>
                          )}
                          {!phoneAlreadyInvitedElsewhere && phoneRepeatCount > 1 && (
                            <span style={{ fontSize: 10.5, color: '#64748b' }}>
                              Compartilhado com {phoneRepeatCount - 1} outro(a) responsável
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Comunidade / Status */}
                    <td style={{ padding: '12px 16px', verticalAlign: 'top' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: item.linkComunidade ? '#0f172a' : '#dc2626',
                          }}
                        >
                          {item.linkComunidade
                            ? item.nomeComunidade
                            : 'Link não configurado'}
                        </span>

                        {item.envio?.status === 'enviado' ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              width: 'fit-content',
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: '#dcfce7',
                              color: '#15803d',
                              fontSize: 11,
                              fontWeight: 800,
                            }}
                          >
                            <CheckCircle2 size={12} />
                            Enviado em{' '}
                            {new Date(item.envio.enviado_em).toLocaleDateString('pt-BR')}
                            {item.envio.enviado_por ? ` (${item.envio.enviado_por.split(' ')[0]})` : ''}
                          </span>
                        ) : item.envio?.status === 'ignorado' ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              width: 'fit-content',
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: '#f1f5f9',
                              color: '#475569',
                              fontSize: 11,
                              fontWeight: 800,
                            }}
                          >
                            <Ban size={12} />
                            Ignorado
                          </span>
                        ) : (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              width: 'fit-content',
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: '#fef3c7',
                              color: '#b45309',
                              fontSize: 11,
                              fontWeight: 800,
                            }}
                          >
                            <Clock size={12} />
                            Pendente
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Ações Rápidas */}
                    <td style={{ padding: '12px 16px', textAlign: 'right', verticalAlign: 'middle' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => handleEnviarItem(item)}
                          disabled={!item.phone.canSend || !item.linkComunidade}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '7px 12px',
                            borderRadius: 9,
                            border: 'none',
                            background:
                              !item.phone.canSend || !item.linkComunidade
                                ? '#e2e8f0'
                                : item.envio?.status === 'enviado'
                                  ? '#0ea5e9'
                                  : '#16a34a',
                            color:
                              !item.phone.canSend || !item.linkComunidade ? '#94a3b8' : '#fff',
                            fontSize: 12,
                            fontWeight: 800,
                            cursor:
                              !item.phone.canSend || !item.linkComunidade
                                ? 'not-allowed'
                                : 'pointer',
                          }}
                          title={
                            !item.linkComunidade
                              ? 'Configure o link da comunidade primeiro'
                              : !item.phone.canSend
                                ? 'Cadastre um número de WhatsApp válido'
                                : 'Abrir WhatsApp com convite pronto'
                          }
                        >
                          <MessageCircle size={13} />
                          {item.envio?.status === 'enviado' ? 'Reenviar' : 'Enviar'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setModalItem(item)
                            setModalPhoneInput(item.phone.display || item.phone.raw || '')
                            setModalCustomText(buildMessageForItem(item))
                          }}
                          title="Visualizar / Editar mensagem antes de enviar"
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 8,
                            border: '1px solid #cbd5e1',
                            background: '#fff',
                            color: '#475569',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Eye size={14} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyMessage(item)}
                          title="Copiar mensagem personalizada"
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 8,
                            border: '1px solid #cbd5e1',
                            background: '#fff',
                            color: '#475569',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Copy size={14} />
                        </button>

                        {item.envio ? (
                          <button
                            type="button"
                            onClick={() => {
                              void removerRegistroEnvio(item)
                              toast.info(`${item.responsavelNome} voltou para Pendente.`)
                            }}
                            title="Voltar para Pendente"
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: 8,
                              border: '1px solid #cbd5e1',
                              background: '#fff',
                              color: '#64748b',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <RotateCcw size={14} />
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                void persistRegistroEnvio(item, 'enviado')
                                toast.success(`${item.responsavelNome} marcado como Enviado.`)
                              }}
                              title="Marcar manualmente como Já Enviado"
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 8,
                                border: '1px solid #bbf7d0',
                                background: '#f0fdf4',
                                color: '#15803d',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Check size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void persistRegistroEnvio(item, 'ignorado')
                                toast.info(`${item.responsavelNome} marcado como Ignorado.`)
                              }}
                              title="Ignorar / Não enviar convite"
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 8,
                                border: '1px solid #e2e8f0',
                                background: '#f8fafc',
                                color: '#64748b',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Ban size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Paginação */}
      {itemsFiltrados.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            padding: '10px 4px',
          }}
        >
          <div style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}>
            Exibindo{' '}
            <strong>
              {(paginaSegura - 1) * itensPorPagina + 1}–
              {Math.min(paginaSegura * itensPorPagina, itemsFiltrados.length)}
            </strong>{' '}
            de <strong>{itemsFiltrados.length}</strong> registro(s)
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <select
              className="form-input"
              value={itensPorPagina}
              onChange={(e) => {
                setItensPorPagina(Number(e.target.value))
                setPaginaAtual(1)
              }}
              style={{ width: 'auto', height: 34, fontSize: 12, fontWeight: 700, padding: '0 8px' }}
            >
              <option value={25}>25 por página</option>
              <option value={50}>50 por página</option>
              <option value={100}>100 por página</option>
            </select>

            <button
              type="button"
              disabled={paginaSegura <= 1}
              onClick={() => setPaginaAtual((p) => Math.max(1, p - 1))}
              className="neo-btn neo-btn-secondary"
              style={{ padding: '6px 10px' }}
            >
              <ChevronLeft size={15} />
            </button>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#1e293b', padding: '0 6px' }}>
              {paginaSegura} / {totalPaginas}
            </span>
            <button
              type="button"
              disabled={paginaSegura >= totalPaginas}
              onClick={() => setPaginaAtual((p) => Math.min(totalPaginas, p + 1))}
              className="neo-btn neo-btn-secondary"
              style={{ padding: '6px 10px' }}
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}

      {/* ── Modal Individual de Prévia / Edição ─────────────────────────────── */}
      {modalItem && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setModalItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 560,
              background: '#fff',
              borderRadius: 18,
              overflow: 'hidden',
              boxShadow: '0 24px 60px rgba(15, 23, 42, 0.3)',
            }}
          >
            <div
              style={{
                padding: '16px 20px',
                background: 'linear-gradient(135deg, #075e54 0%, #128c7e 100%)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ fontSize: 16, fontWeight: 800 }}>
                  Enviar Convite — {modalItem.responsavelNome}
                </div>
                <div style={{ fontSize: 12, opacity: 0.9 }}>
                  {modalItem.nomeComunidade}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalItem(null)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#fff',
                  cursor: 'pointer',
                  padding: 4,
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 4 }}>
                  WhatsApp de Destino
                </label>
                <input
                  className="form-input"
                  value={modalPhoneInput}
                  onChange={(e) => setModalPhoneInput(formatPhone(e.target.value))}
                  placeholder="(67) 99999-9999"
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 4 }}>
                  Mensagem Personalizada
                </label>
                <textarea
                  className="form-input"
                  rows={8}
                  value={modalCustomText}
                  onChange={(e) => setModalCustomText(e.target.value)}
                  style={{ fontFamily: 'inherit', fontSize: 13, lineHeight: 1.5 }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setModalItem(null)}
                  className="neo-btn neo-btn-secondary"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = modalItem
                    handleEnviarItem(target, modalCustomText, modalPhoneInput)
                    setModalItem(null)
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '10px 18px',
                    borderRadius: 10,
                    border: 'none',
                    background: '#16a34a',
                    color: '#fff',
                    fontSize: 13.5,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  <Send size={15} />
                  Enviar no WhatsApp
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
