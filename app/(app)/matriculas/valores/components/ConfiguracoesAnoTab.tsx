'use client'

import React, { useState, useEffect, useMemo, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Settings, Plus, Trash2, Copy, Save, RotateCcw, ArrowUp, ArrowDown,
  GraduationCap, Percent, Calendar, Layers, Clock, MessageSquare, FileText,
  Download, Check, AlertTriangle, Sparkles, X, HeartHandshake, BookOpen,
  Award, ShieldCheck, CheckCircle2, Edit3
} from 'lucide-react'
import {
  CampanhaCorTema,
  CampanhaEtapaConfig,
  CloneSectionKey,
  ConvenioConfig,
  DescontoAtalhoConfig,
  DiariaConfig,
  GradeDescontoColunaConfig,
  MaterialConfig,
  SegmentoTurnoData,
  SerieConfig,
  ValoresAnoConfig,
  ValoresWhatsAppTemplate,
} from '../types'
import {
  buildDefaultConfig2027,
  buildEmptyAnoConfig,
  cloneConfigFromYear,
  deepClone,
} from '../defaults'

export interface ConfiguracoesAnoTabProps {
  anoLetivo: string
  anosDisponiveis: string[]
  allConfigs: ValoresAnoConfig[]
  currentConfig: ValoresAnoConfig | null
  onSaveConfig: (config: ValoresAnoConfig) => void
  onDirtyChange?: (dirty: boolean) => void
  currentUserName: string
  globalConvenios?: any[]
  showToast: (msg: string) => void
}

type ConfigSubTab =
  | 'series'
  | 'descontos'
  | 'campanha'
  | 'servicos'
  | 'ampliacaoPeriodo'
  | 'templatesWhatsApp'
  | 'proposta'

const SUB_TABS: { id: ConfigSubTab; label: string; icon: React.ReactNode }[] = [
  { id: 'series', label: 'Séries & Valores', icon: <GraduationCap size={15} /> },
  { id: 'descontos', label: 'Descontos & Convênios', icon: <Percent size={15} /> },
  { id: 'campanha', label: 'Campanha de Matrícula', icon: <Calendar size={15} /> },
  { id: 'servicos', label: 'Serviços Opcionais', icon: <Layers size={15} /> },
  { id: 'ampliacaoPeriodo', label: 'Ampliação de Período', icon: <Clock size={15} /> },
  { id: 'templatesWhatsApp', label: 'Mensagens WhatsApp', icon: <MessageSquare size={15} /> },
  { id: 'proposta', label: 'Identidade da Proposta', icon: <FileText size={15} /> },
]

const MESES_CALENDARIO_OPTIONS: { label: string; value: string }[] = [
  { label: 'Sem expiração (Regular)', value: 'null' },
  { label: 'Janeiro', value: '0' },
  { label: 'Fevereiro', value: '1' },
  { label: 'Março', value: '2' },
  { label: 'Abril', value: '3' },
  { label: 'Maio', value: '4' },
  { label: 'Junho', value: '5' },
  { label: 'Julho', value: '6' },
  { label: 'Agosto', value: '7' },
  { label: 'Setembro', value: '8' },
  { label: 'Outubro', value: '9' },
  { label: 'Novembro', value: '10' },
  { label: 'Dezembro', value: '11' },
]

const SEGMENTOS_SUGERIDOS = [
  'Período Estendido',
  'Villa Baby',
  'Educação Infantil',
  'Fundamental I',
  'Fundamental II',
  'Ensino Médio',
]

function makeId(prefix: string, name?: string) {
  const slug = (name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 20)
  return `${prefix}-${slug || 'item'}-${Date.now().toString(36).slice(-4)}-${Math.random().toString(36).slice(2, 5)}`
}

function fmtMoney(val: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
}

function parseSafeNumber(raw: string, allowDecimal = true): number {
  const normalized = raw.replace(',', '.')
  const n = allowDecimal ? parseFloat(normalized) : parseInt(normalized, 10)
  if (!Number.isFinite(n) || n < 0) return 0
  return n
}

export default function ConfiguracoesAnoTab({
  anoLetivo,
  anosDisponiveis,
  allConfigs,
  currentConfig,
  onSaveConfig,
  onDirtyChange,
  currentUserName,
  globalConvenios = [],
  showToast,
}: ConfiguracoesAnoTabProps) {
  const [subTab, setSubTab] = useState<ConfigSubTab>('series')
  const [draft, setDraft] = useState<ValoresAnoConfig | null>(() =>
    currentConfig ? deepClone(currentConfig) : null
  )
  const [isDirty, setIsDirty] = useState(false)
  const [validationErrors, setValidationErrors] = useState<string[]>([])

  // Seleção ativa para sub-abas
  const [activeTemplateId, setActiveTemplateId] = useState<string>('')
  const [newModalidadeText, setNewModalidadeText] = useState('')
  const templateTextareaRef = useRef<HTMLTextAreaElement>(null)

  // Modal "Puxar de Outro Ano"
  const [isCloneModalOpen, setIsCloneModalOpen] = useState(false)
  const [cloneSourceYear, setCloneSourceYear] = useState<string>('')
  const [cloneReplaceYearRefs, setCloneReplaceYearRefs] = useState<boolean>(true)
  const [cloneTemplateMergeMode, setCloneTemplateMergeMode] = useState<'replace' | 'append'>('replace')
  const [cloneSections, setCloneSections] = useState<Record<CloneSectionKey, boolean>>({
    series: true,
    descontos: true,
    campanha: true,
    servicos: true,
    ampliacaoPeriodo: true,
    templatesWhatsApp: true,
    proposta: true,
  })

  // Sincroniza rascunho quando troca o ano letivo ou quando o banco salva/carrega
  const lastLoadedSignatureRef = useRef<string>('')
  useEffect(() => {
    const sig = `${anoLetivo}::${currentConfig ? currentConfig.atualizadoEm : 'null'}`
    if (lastLoadedSignatureRef.current !== sig) {
      lastLoadedSignatureRef.current = sig
      setDraft(currentConfig ? deepClone(currentConfig) : null)
      setIsDirty(false)
      setValidationErrors([])
      setActiveTemplateId(currentConfig?.templatesWhatsApp?.[0]?.id || '')
    }
  }, [anoLetivo, currentConfig])

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  // Anos disponíveis para clonar (que já possuem alguma configuração salva e são diferentes do ano atual)
  const otherConfiguredYears = useMemo(() => {
    return allConfigs
      .filter(c => String(c.ano) !== String(anoLetivo))
      .sort((a, b) => Number(b.ano) - Number(a.ano))
  }, [allConfigs, anoLetivo])

  const updateDraft = (updater: (prev: ValoresAnoConfig) => ValoresAnoConfig) => {
    setDraft(prev => {
      if (!prev) return prev
      const next = updater(prev)
      return next
    })
    setIsDirty(true)
    setValidationErrors([])
  }

  const handleStartFromScratch = () => {
    const empty = buildEmptyAnoConfig(anoLetivo, currentUserName)
    setDraft(empty)
    setIsDirty(true)
    setActiveTemplateId(empty.templatesWhatsApp[0]?.id || '')
    setValidationErrors([])
  }

  const handleOpenCloneModal = (onlyWhatsApp = false) => {
    if (otherConfiguredYears.length === 0) {
      showToast('⚠️ Não há outro ano letivo configurado para importar.')
      return
    }
    setCloneSourceYear(otherConfiguredYears[0].ano)
    setCloneReplaceYearRefs(true)
    setCloneTemplateMergeMode(onlyWhatsApp && draft ? 'append' : 'replace')
    if (onlyWhatsApp) {
      setCloneSections({
        series: false,
        descontos: false,
        campanha: false,
        servicos: false,
        ampliacaoPeriodo: false,
        templatesWhatsApp: true,
        proposta: false,
      })
    } else {
      setCloneSections({
        series: true,
        descontos: true,
        campanha: true,
        servicos: true,
        ampliacaoPeriodo: true,
        templatesWhatsApp: true,
        proposta: true,
      })
    }
    setIsCloneModalOpen(true)
  }

  const handleConfirmClone = () => {
    const source = allConfigs.find(c => String(c.ano) === String(cloneSourceYear))
    if (!source) {
      showToast('❌ Selecione um ano de origem válido.')
      return
    }
    const anySectionSelected = Object.values(cloneSections).some(Boolean)
    if (!anySectionSelected) {
      showToast('⚠️ Selecione pelo menos uma seção para puxar.')
      return
    }

    const cloned = cloneConfigFromYear(source, anoLetivo, draft, {
      sections: cloneSections,
      replaceYearRefs: cloneReplaceYearRefs,
      templateMergeMode: cloneTemplateMergeMode,
      updatedBy: currentUserName,
    })

    setDraft(cloned)
    setIsDirty(true)
    setIsCloneModalOpen(false)
    setValidationErrors([])
    if (cloned.templatesWhatsApp.length > 0 && !activeTemplateId) {
      setActiveTemplateId(cloned.templatesWhatsApp[0].id)
    }
    showToast(`📥 Dados importados de ${source.ano} para o rascunho de ${anoLetivo}! Clique em Salvar para confirmar.`)
  }

  const validateConfig = (cfg: ValoresAnoConfig): string[] => {
    const errs: string[] = []

    cfg.series.forEach((s, idx) => {
      if (!s.nome.trim()) errs.push(`Séries: o item #${idx + 1} está sem nome.`)
      if (s.mensalidadeBase < 0 || Number.isNaN(s.mensalidadeBase)) errs.push(`Séries: mensalidade inválida em "${s.nome || `#${idx + 1}`}".`)
      if (s.anuidadeBase < 0 || Number.isNaN(s.anuidadeBase)) errs.push(`Séries: anuidade inválida em "${s.nome || `#${idx + 1}`}".`)
    })

    if (cfg.descontos.maxSliderPct < 0 || cfg.descontos.maxSliderPct > 100) {
      errs.push('Descontos: percentual máximo do slider deve ficar entre 0% e 100%.')
    }

    cfg.descontos.convenios.forEach((c, idx) => {
      if (!c.nome.trim()) errs.push(`Convênios: o item #${idx + 1} está sem nome.`)
      if (c.desconto < 0 || c.desconto > 100) errs.push(`Convênios: desconto inválido em "${c.nome || `#${idx + 1}`}".`)
    })

    if (cfg.campanha.maxParcelasGeral < 1 || cfg.campanha.maxParcelasGeral > 24) {
      errs.push('Campanha: parcelamento máximo deve estar entre 1x e 24x.')
    }

    const activeEtapas = cfg.campanha.etapas.filter(e => e.ativo !== false)
    if (cfg.series.some(s => s.ativo !== false) && activeEtapas.length === 0) {
      errs.push('Campanha: mantenha pelo menos 1 etapa ativa quando houver séries ativas.')
    }

    cfg.campanha.etapas.forEach((e, idx) => {
      if (!e.mes.trim()) errs.push(`Campanha: a etapa #${idx + 1} está sem nome.`)
      if (e.aVistaPct < 0 || e.aVistaPct > 100) errs.push(`Campanha: % à vista inválido em "${e.mes}".`)
      if (e.parceladoPct < 0 || e.parceladoPct > 100) errs.push(`Campanha: % parcelado inválido em "${e.mes}".`)
      if (e.maxParcelas < 1 || e.maxParcelas > 24) errs.push(`Campanha: parcelas inválidas em "${e.mes}".`)
    })

    if (cfg.servicos.maxParcelasMaterial < 1 || cfg.servicos.maxParcelasMaterial > 24) {
      errs.push('Serviços: parcelamento máximo do material deve ser entre 1x e 24x.')
    }

    cfg.servicos.materiais.forEach((m, idx) => {
      if (!m.nome.trim()) errs.push(`Materiais: o item #${idx + 1} está sem nome.`)
      if (m.valor < 0) errs.push(`Materiais: valor negativo em "${m.nome || `#${idx + 1}`}".`)
    })

    cfg.ampliacaoPeriodo.forEach((seg, idx) => {
      if (!seg.segmento.trim()) errs.push(`Ampliação de Período: o segmento #${idx + 1} está sem nome.`)
    })

    cfg.templatesWhatsApp.forEach((tpl, idx) => {
      if (!tpl.titulo.trim()) errs.push(`WhatsApp: o modelo #${idx + 1} está sem título.`)
    })

    return errs
  }

  const handleSave = () => {
    if (!draft) return
    const errs = validateConfig(draft)
    if (errs.length > 0) {
      setValidationErrors(errs)
      showToast(`⚠️ Corrija ${errs.length} pendência(s) antes de salvar.`)
      return
    }

    const sanitized: ValoresAnoConfig = {
      ...deepClone(draft),
      id: String(anoLetivo),
      ano: String(anoLetivo),
      atualizadoEm: new Date().toISOString(),
      atualizadoPor: currentUserName,
      series: [...draft.series].map((s, idx) => ({
        ...s,
        ordem: idx + 1,
        anuidadeBase: s.anuidadeAutomatica !== false ? Number((s.mensalidadeBase * 12).toFixed(2)) : s.anuidadeBase,
      })),
      descontos: {
        ...draft.descontos,
        atalhos: [...draft.descontos.atalhos].sort((a, b) => a.val - b.val),
        gradeColunas: [...draft.descontos.gradeColunas].sort((a, b) => a.pct - b.pct),
      },
      campanha: {
        ...draft.campanha,
        etapas: [...draft.campanha.etapas].map((e, idx) => ({ ...e, ordem: idx + 1 })),
      },
      ampliacaoPeriodo: draft.ampliacaoPeriodo.map(seg => ({
        ...seg,
        doisDias: {
          intermediario: {
            adicional: seg.doisDias.intermediario.adicional,
            totalMensal: Number((seg.meioPeriodoBase + seg.doisDias.intermediario.adicional).toFixed(2)),
          },
          integral: {
            adicional: seg.doisDias.integral.adicional,
            totalMensal: Number((seg.meioPeriodoBase + seg.doisDias.integral.adicional).toFixed(2)),
          },
        },
        tresDias: {
          intermediario: {
            adicional: seg.tresDias.intermediario.adicional,
            totalMensal: Number((seg.meioPeriodoBase + seg.tresDias.intermediario.adicional).toFixed(2)),
          },
          integral: {
            adicional: seg.tresDias.integral.adicional,
            totalMensal: Number((seg.meioPeriodoBase + seg.tresDias.integral.adicional).toFixed(2)),
          },
        },
      })),
    }

    lastLoadedSignatureRef.current = `${anoLetivo}::${sanitized.atualizadoEm}`
    onSaveConfig(sanitized)
    setDraft(sanitized)
    setIsDirty(false)
    setValidationErrors([])
    showToast(`✅ Configurações do Ano Letivo ${anoLetivo} salvas com sucesso!`)
  }

  const handleDiscard = () => {
    if (!isDirty) return
    if (confirm('Descartar todas as alterações não salvas deste rascunho?')) {
      setDraft(currentConfig ? deepClone(currentConfig) : null)
      setIsDirty(false)
      setValidationErrors([])
      showToast('↩️ Alterações descartadas.')
    }
  }

  const moveArrayItem = <T,>(arr: T[], idx: number, dir: -1 | 1): T[] => {
    const target = idx + dir
    if (target < 0 || target >= arr.length) return arr
    const copy = [...arr]
    const [removed] = copy.splice(idx, 1)
    copy.splice(target, 0, removed)
    return copy
  }

  const activeTemplate = useMemo(() => {
    if (!draft || draft.templatesWhatsApp.length === 0) return null
    return draft.templatesWhatsApp.find(t => t.id === activeTemplateId) || draft.templatesWhatsApp[0]
  }, [draft, activeTemplateId])

  const insertPlaceholderInTemplate = (placeholder: string) => {
    if (!activeTemplate) return
    const ta = templateTextareaRef.current
    if (!ta) {
      updateDraft(prev => ({
        ...prev,
        templatesWhatsApp: prev.templatesWhatsApp.map(t =>
          t.id === activeTemplate.id ? { ...t, conteudo: t.conteudo + placeholder } : t
        ),
      }))
      return
    }
    const start = ta.selectionStart ?? activeTemplate.conteudo.length
    const end = ta.selectionEnd ?? activeTemplate.conteudo.length
    const nextText =
      activeTemplate.conteudo.slice(0, start) +
      placeholder +
      activeTemplate.conteudo.slice(end)
    updateDraft(prev => ({
      ...prev,
      templatesWhatsApp: prev.templatesWhatsApp.map(t =>
        t.id === activeTemplate.id ? { ...t, conteudo: nextText } : t
      ),
    }))
    setTimeout(() => {
      ta.focus()
      const pos = start + placeholder.length
      ta.setSelectionRange(pos, pos)
    }, 0)
  }

  // Styles compartilhados
  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px 11px',
    borderRadius: 10,
    border: '1px solid #cbd5e1',
    background: '#ffffff',
    fontSize: 12,
    fontWeight: 600,
    color: '#0f172a',
    outline: 'none',
    boxSizing: 'border-box',
  }

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: 10.5,
    fontWeight: 800,
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
    marginBottom: 4,
  }

  // ─── ESTADO VAZIO (ANO LETIVO AINDA NÃO CONFIGURADO) ───
  if (!draft) {
    return (
      <>
        <div
          style={{
            background: '#ffffff',
            borderRadius: 20,
            border: '1px solid #e2e8f0',
            boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #1e3a8a 100%)',
              padding: '22px 28px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div>
              <span style={{ fontSize: 11, fontWeight: 800, color: '#93c5fd', textTransform: 'uppercase' }}>
                Colégio Impacto • Ano Letivo {anoLetivo}
              </span>
              <h2 style={{ fontSize: 20, fontWeight: 900, color: '#ffffff', margin: '2px 0 0', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Settings size={20} color="#60a5fa" />
                Configurações Comerciais ({anoLetivo})
              </h2>
            </div>
          </div>

          <div
            style={{
              padding: '56px 24px',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 14,
            }}
          >
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: 18,
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Settings size={30} color="#2563eb" />
            </div>

            <div>
              <h3 style={{ fontSize: 18, fontWeight: 900, color: '#0f172a', margin: '0 0 6px' }}>
                O Ano Letivo {anoLetivo} ainda não possui tabela configurada
              </h3>
              <p style={{ fontSize: 13, color: '#64748b', margin: 0, maxWidth: 520, lineHeight: 1.5 }}>
                Você pode clonar séries, valores, descontos, campanhas, serviços e mensagens de WhatsApp de outro ano já cadastrado ou iniciar uma configuração limpa do zero.
              </p>
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 }}>
              {otherConfiguredYears.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleOpenCloneModal(false)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '11px 22px',
                    borderRadius: 12,
                    border: 'none',
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                    color: '#ffffff',
                    fontSize: 13,
                    fontWeight: 800,
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(37,99,235,0.28)',
                  }}
                >
                  <Download size={16} />
                  Puxar Configurações de Outro Ano
                </button>
              )}

              <button
                type="button"
                onClick={handleStartFromScratch}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '11px 22px',
                  borderRadius: 12,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#1e293b',
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: 'pointer',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                }}
              >
                <Plus size={16} />
                Criar Configuração do Zero
              </button>
            </div>
          </div>
        </div>

        {/* Modal Puxar de Outro Ano */}
        {renderCloneModal()}
      </>
    )
  }

  function renderCloneModal() {
    return (
      <AnimatePresence>
        {isCloneModalOpen && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 99999,
              background: 'rgba(15, 23, 42, 0.65)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 20,
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              style={{
                background: '#ffffff',
                borderRadius: 20,
                width: '100%',
                maxWidth: 600,
                maxHeight: '90vh',
                overflowY: 'auto',
                padding: 26,
                boxShadow: '0 25px 50px -12px rgba(0,0,0,0.28)',
                display: 'flex',
                flexDirection: 'column',
                gap: 18,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ padding: 9, borderRadius: 12, background: '#eff6ff', color: '#2563eb' }}>
                    <Download size={20} />
                  </div>
                  <div>
                    <h3 style={{ fontSize: 17, fontWeight: 900, color: '#0f172a', margin: 0 }}>
                      Puxar Configurações para {anoLetivo}
                    </h3>
                    <p style={{ fontSize: 12, color: '#64748b', margin: '2px 0 0' }}>
                      Escolha o ano de origem e quais blocos deseja importar para o rascunho.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCloneModalOpen(false)}
                  style={{ background: '#f1f5f9', border: 'none', borderRadius: 8, padding: 6, cursor: 'pointer' }}
                >
                  <X size={18} color="#64748b" />
                </button>
              </div>

              {/* Origem */}
              <div>
                <label style={labelStyle}>Ano Letivo de Origem:</label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {otherConfiguredYears.map(cfg => {
                    const isSel = String(cloneSourceYear) === String(cfg.ano)
                    return (
                      <button
                        key={cfg.ano}
                        type="button"
                        onClick={() => setCloneSourceYear(cfg.ano)}
                        style={{
                          padding: '9px 16px',
                          borderRadius: 10,
                          border: isSel ? '2px solid #2563eb' : '1px solid #cbd5e1',
                          background: isSel ? '#eff6ff' : '#ffffff',
                          color: isSel ? '#1d4ed8' : '#334155',
                          fontSize: 12.5,
                          fontWeight: 800,
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: 2,
                        }}
                      >
                        <span>Ano {cfg.ano}</span>
                        <span style={{ fontSize: 10, fontWeight: 600, color: '#64748b' }}>
                          {cfg.series.length} séries • {cfg.templatesWhatsApp.length} mensagens
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Blocos */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>O que importar:</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() =>
                        setCloneSections({
                          series: true,
                          descontos: true,
                          campanha: true,
                          servicos: true,
                          ampliacaoPeriodo: true,
                          templatesWhatsApp: true,
                          proposta: true,
                        })
                      }
                      style={{ background: 'none', border: 'none', fontSize: 11, fontWeight: 700, color: '#2563eb', cursor: 'pointer' }}
                    >
                      Marcar Tudo
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCloneSections({
                          series: false,
                          descontos: false,
                          campanha: false,
                          servicos: false,
                          ampliacaoPeriodo: false,
                          templatesWhatsApp: false,
                          proposta: false,
                        })
                      }
                      style={{ background: 'none', border: 'none', fontSize: 11, fontWeight: 700, color: '#64748b', cursor: 'pointer' }}
                    >
                      Desmarcar Tudo
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 8 }}>
                  {(
                    [
                      { key: 'series', label: 'Séries, Mensalidades e Anuidades' },
                      { key: 'descontos', label: 'Descontos, Grade e Convênios' },
                      { key: 'campanha', label: 'Campanha de Matrícula Antecipada' },
                      { key: 'servicos', label: 'Serviços Opcionais e Idades' },
                      { key: 'ampliacaoPeriodo', label: 'Ampliação de Período (2x e 3x)' },
                      { key: 'templatesWhatsApp', label: 'Gerador de Mensagens (WhatsApp)' },
                      { key: 'proposta', label: 'Identidade e Rodapés da Proposta' },
                    ] as { key: CloneSectionKey; label: string }[]
                  ).map(item => {
                    const checked = cloneSections[item.key]
                    return (
                      <label
                        key={item.key}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '9px 12px',
                          borderRadius: 10,
                          background: checked ? '#eff6ff' : '#f8fafc',
                          border: checked ? '1.5px solid #3b82f6' : '1px solid #e2e8f0',
                          cursor: 'pointer',
                          fontSize: 12,
                          fontWeight: 700,
                          color: '#1e293b',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={e => setCloneSections(prev => ({ ...prev, [item.key]: e.target.checked }))}
                          style={{ width: 15, height: 15, accentColor: '#2563eb' }}
                        />
                        <span>{item.label}</span>
                      </label>
                    )
                  })}
                </div>
              </div>

              {/* Opções de mesclagem para WhatsApp */}
              {cloneSections.templatesWhatsApp && draft && (
                <div style={{ padding: 12, borderRadius: 12, background: '#f0fdf4', border: '1px solid #bbf7d0', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: '#065f46' }}>
                    Ao importar modelos do Gerador de Mensagens:
                  </span>
                  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#1e293b', cursor: 'pointer' }}>
                      <input
                        type="radio"
                        name="tplMerge"
                        checked={cloneTemplateMergeMode === 'replace'}
                        onChange={() => setCloneTemplateMergeMode('replace')}
                        style={{ accentColor: '#059669' }}
                      />
                      Substituir modelos atuais de {anoLetivo}
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#1e293b', cursor: 'pointer' }}>
                      <input
                        type="radio"
                        name="tplMerge"
                        checked={cloneTemplateMergeMode === 'append'}
                        onChange={() => setCloneTemplateMergeMode('append')}
                        style={{ accentColor: '#059669' }}
                      />
                      Adicionar junto aos modelos atuais
                    </label>
                  </div>
                </div>
              )}

              {/* Atualização automática do ano */}
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={cloneReplaceYearRefs}
                  onChange={e => setCloneReplaceYearRefs(e.target.checked)}
                  style={{ width: 16, height: 16, marginTop: 2, accentColor: '#d97706' }}
                />
                <div>
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#92400e', display: 'block' }}>
                    Atualizar automaticamente referências do ano ({cloneSourceYear || '...'} → {anoLetivo})
                  </span>
                  <span style={{ fontSize: 11, color: '#b45309' }}>
                    Substitui menções como "{cloneSourceYear || '2027'}" por "{anoLetivo}" nos títulos, mensagens de WhatsApp e datas de corte.
                  </span>
                </div>
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
                <button
                  type="button"
                  onClick={() => setIsCloneModalOpen(false)}
                  style={{
                    padding: '9px 18px',
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    color: '#475569',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmClone}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '9px 20px',
                    borderRadius: 10,
                    border: 'none',
                    background: '#2563eb',
                    color: '#ffffff',
                    fontSize: 12,
                    fontWeight: 900,
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(37,99,235,0.25)',
                  }}
                >
                  <Download size={15} />
                  Importar para Rascunho
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* ─── CABEÇALHO & AÇÕES GERAIS ─── */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: 20,
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #1e3a8a 100%)',
            padding: '20px 26px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 14,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: '#93c5fd', textTransform: 'uppercase' }}>
                Editor Comercial • Ano Letivo {anoLetivo}
              </span>
              {isDirty ? (
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    color: '#fef3c7',
                    background: 'rgba(245, 158, 11, 0.25)',
                    border: '1px solid rgba(251, 191, 36, 0.5)',
                    padding: '2px 9px',
                    borderRadius: 12,
                  }}
                >
                  ● Alterações não salvas
                </span>
              ) : (
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    color: '#a7f3d0',
                    background: 'rgba(16, 185, 129, 0.2)',
                    border: '1px solid rgba(52, 211, 153, 0.4)',
                    padding: '2px 9px',
                    borderRadius: 12,
                  }}
                >
                  ✓ Sincronizado com o Banco
                </span>
              )}
            </div>
            <h2 style={{ fontSize: 20, fontWeight: 900, color: '#ffffff', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Settings size={20} color="#60a5fa" />
              Configurações Completas ({anoLetivo})
            </h2>
            {currentConfig?.atualizadoEm && (
              <p style={{ fontSize: 11.5, color: '#cbd5e1', margin: '3px 0 0' }}>
                Última atualização: {new Date(currentConfig.atualizadoEm).toLocaleString('pt-BR')}
                {currentConfig.atualizadoPor ? ` • por ${currentConfig.atualizadoPor}` : ''}
              </p>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {otherConfiguredYears.length > 0 && (
              <button
                type="button"
                onClick={() => handleOpenCloneModal(false)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '9px 14px',
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.28)',
                  background: 'rgba(255,255,255,0.12)',
                  color: '#ffffff',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                <Download size={15} />
                Puxar de Outro Ano
              </button>
            )}

            {isDirty && (
              <button
                type="button"
                onClick={handleDiscard}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '9px 14px',
                  borderRadius: 10,
                  border: '1px solid rgba(248,113,113,0.4)',
                  background: 'rgba(239,68,68,0.18)',
                  color: '#fecaca',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                <RotateCcw size={14} />
                Descartar
              </button>
            )}

            <button
              type="button"
              onClick={handleSave}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '9px 18px',
                borderRadius: 10,
                border: 'none',
                background: isDirty
                  ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
                  : 'rgba(255,255,255,0.2)',
                color: '#ffffff',
                fontSize: 12.5,
                fontWeight: 900,
                cursor: 'pointer',
                boxShadow: isDirty ? '0 4px 14px rgba(16,185,129,0.35)' : 'none',
              }}
            >
              <Save size={15} />
              Salvar Configurações ({anoLetivo})
            </button>
          </div>
        </div>

        {/* Sub-abas */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '12px 20px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
          {SUB_TABS.map(tab => {
            const active = subTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 14px',
                  borderRadius: 10,
                  border: active ? '1px solid #2563eb' : '1px solid #e2e8f0',
                  background: active ? '#2563eb' : '#ffffff',
                  color: active ? '#ffffff' : '#475569',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                  boxShadow: active ? '0 2px 8px rgba(37,99,235,0.22)' : 'none',
                }}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>

        {/* Erros de validação */}
        {validationErrors.length > 0 && (
          <div style={{ margin: '14px 20px 0', padding: '12px 16px', borderRadius: 12, background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 900, marginBottom: 4 }}>
              <AlertTriangle size={16} />
              Corrija os itens abaixo antes de salvar:
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, fontWeight: 600 }}>
              {validationErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Conteúdo da Sub-aba */}
        <div style={{ padding: 22 }}>
          {/* ══════════ 1. SÉRIES & VALORES ══════════ */}
          {subTab === 'series' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 900, color: '#0f172a', margin: 0 }}>
                    Séries, Turnos e Mensalidades Base ({draft.series.length})
                  </h3>
                  <p style={{ fontSize: 12, color: '#64748b', margin: '2px 0 0' }}>
                    Tudo o que você cadastrar ou editar aqui reflete imediatamente no Simulador, Tabela de Matrículas e Grade de Mensalidades.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const nova: SerieConfig = {
                      id: makeId('serie', `nova-${draft.series.length + 1}`),
                      nome: '',
                      detalhe: '',
                      segmento: 'Fundamental I',
                      mensalidadeBase: 0,
                      anuidadeBase: 0,
                      anuidadeAutomatica: true,
                      materiaisSugeridosIds: [],
                      keywordsAutoDetect: [],
                      temaCard: 'padrao',
                      ordem: draft.series.length + 1,
                      ativo: true,
                    }
                    updateDraft(prev => ({ ...prev, series: [...prev.series, nova] }))
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '9px 16px',
                    borderRadius: 10,
                    border: 'none',
                    background: '#2563eb',
                    color: '#ffffff',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={15} />
                  Adicionar Série / Modalidade
                </button>
              </div>

              {draft.series.length === 0 ? (
                <div style={{ padding: 36, textAlign: 'center', borderRadius: 14, border: '1.5px dashed #cbd5e1', background: '#f8fafc', color: '#64748b', fontSize: 13 }}>
                  Nenhuma série cadastrada ainda. Clique em <strong>"Adicionar Série / Modalidade"</strong> ou use <strong>"Puxar de Outro Ano"</strong>.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {draft.series.map((serie, idx) => {
                    const autoAnuidade = serie.anuidadeAutomatica !== false
                    return (
                      <div
                        key={serie.id}
                        style={{
                          padding: 16,
                          borderRadius: 14,
                          border: serie.ativo !== false ? '1px solid #cbd5e1' : '1px dashed #cbd5e1',
                          background: serie.ativo !== false ? '#f8fafc' : '#f1f5f9',
                          opacity: serie.ativo !== false ? 1 : 0.72,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 12,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 11, fontWeight: 900, background: '#1e293b', color: '#ffffff', padding: '3px 8px', borderRadius: 8 }}>
                              #{idx + 1}
                            </span>
                            <span style={{ fontSize: 13.5, fontWeight: 900, color: '#0f172a' }}>
                              {serie.nome || 'Nova Série (sem nome)'}
                            </span>
                            <span style={{ fontSize: 11, fontWeight: 800, color: '#2563eb', background: '#eff6ff', padding: '2px 8px', borderRadius: 6 }}>
                              {fmtMoney(serie.mensalidadeBase)}/mês
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, color: '#334155', cursor: 'pointer', marginRight: 6 }}>
                              <input
                                type="checkbox"
                                checked={serie.ativo !== false}
                                onChange={e =>
                                  updateDraft(prev => ({
                                    ...prev,
                                    series: prev.series.map(s => (s.id === serie.id ? { ...s, ativo: e.target.checked } : s)),
                                  }))
                                }
                                style={{ accentColor: '#059669' }}
                              />
                              Ativa
                            </label>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => updateDraft(prev => ({ ...prev, series: moveArrayItem(prev.series, idx, -1) }))}
                              title="Mover para cima"
                              style={{ padding: 6, borderRadius: 8, border: '1px solid #cbd5e1', background: '#ffffff', cursor: idx === 0 ? 'not-allowed' : 'pointer', opacity: idx === 0 ? 0.4 : 1 }}
                            >
                              <ArrowUp size={13} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === draft.series.length - 1}
                              onClick={() => updateDraft(prev => ({ ...prev, series: moveArrayItem(prev.series, idx, 1) }))}
                              title="Mover para baixo"
                              style={{ padding: 6, borderRadius: 8, border: '1px solid #cbd5e1', background: '#ffffff', cursor: idx === draft.series.length - 1 ? 'not-allowed' : 'pointer', opacity: idx === draft.series.length - 1 ? 0.4 : 1 }}
                            >
                              <ArrowDown size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const dup: SerieConfig = {
                                  ...deepClone(serie),
                                  id: makeId('serie', `${serie.nome}-copia`),
                                  nome: `${serie.nome} (Cópia)`,
                                  ordem: draft.series.length + 1,
                                }
                                updateDraft(prev => ({ ...prev, series: [...prev.series, dup] }))
                              }}
                              title="Duplicar série"
                              style={{ padding: 6, borderRadius: 8, border: '1px solid #cbd5e1', background: '#ffffff', cursor: 'pointer', color: '#2563eb' }}
                            >
                              <Copy size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(prev => ({
                                  ...prev,
                                  series: prev.series.filter(s => s.id !== serie.id),
                                }))
                              }
                              title="Excluir série"
                              style={{ padding: 6, borderRadius: 8, border: '1px solid #fecaca', background: '#fef2f2', cursor: 'pointer', color: '#dc2626' }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                          <div>
                            <label style={labelStyle}>Nome da Série / Modalidade *</label>
                            <input
                              type="text"
                              value={serie.nome}
                              placeholder="Ex: 1º ao 5º ano (Meio Período)"
                              onChange={e =>
                                updateDraft(prev => ({
                                  ...prev,
                                  series: prev.series.map(s => (s.id === serie.id ? { ...s, nome: e.target.value } : s)),
                                }))
                              }
                              style={inputStyle}
                            />
                          </div>

                          <div>
                            <label style={labelStyle}>Segmento</label>
                            <input
                              type="text"
                              list={`seg-list-${serie.id}`}
                              value={serie.segmento}
                              onChange={e =>
                                updateDraft(prev => ({
                                  ...prev,
                                  series: prev.series.map(s => (s.id === serie.id ? { ...s, segmento: e.target.value } : s)),
                                }))
                              }
                              style={inputStyle}
                            />
                            <datalist id={`seg-list-${serie.id}`}>
                              {SEGMENTOS_SUGERIDOS.map(seg => (
                                <option key={seg} value={seg} />
                              ))}
                            </datalist>
                          </div>

                          <div>
                            <label style={labelStyle}>Detalhe / Subtítulo (opcional)</label>
                            <input
                              type="text"
                              value={serie.detalhe || ''}
                              placeholder="Ex: Almoço cortesia"
                              onChange={e =>
                                updateDraft(prev => ({
                                  ...prev,
                                  series: prev.series.map(s => (s.id === serie.id ? { ...s, detalhe: e.target.value } : s)),
                                }))
                              }
                              style={inputStyle}
                            />
                          </div>

                          <div>
                            <label style={labelStyle}>Mensalidade Base (R$)</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={serie.mensalidadeBase}
                              onChange={e => {
                                const val = parseSafeNumber(e.target.value)
                                updateDraft(prev => ({
                                  ...prev,
                                  series: prev.series.map(s =>
                                    s.id === serie.id
                                      ? {
                                          ...s,
                                          mensalidadeBase: val,
                                          anuidadeBase: s.anuidadeAutomatica !== false ? Number((val * 12).toFixed(2)) : s.anuidadeBase,
                                        }
                                      : s
                                  ),
                                }))
                              }}
                              style={inputStyle}
                            />
                          </div>

                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                              <label style={{ ...labelStyle, marginBottom: 0 }}>Anuidade (R$)</label>
                              <label style={{ fontSize: 10, fontWeight: 700, color: '#2563eb', display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                                <input
                                  type="checkbox"
                                  checked={autoAnuidade}
                                  onChange={e =>
                                    updateDraft(prev => ({
                                      ...prev,
                                      series: prev.series.map(s =>
                                        s.id === serie.id
                                          ? {
                                              ...s,
                                              anuidadeAutomatica: e.target.checked,
                                              anuidadeBase: e.target.checked ? Number((s.mensalidadeBase * 12).toFixed(2)) : s.anuidadeBase,
                                            }
                                          : s
                                      ),
                                    }))
                                  }
                                />
                                12x Auto
                              </label>
                            </div>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={autoAnuidade}
                              value={autoAnuidade ? Number((serie.mensalidadeBase * 12).toFixed(2)) : serie.anuidadeBase}
                              onChange={e => {
                                const val = parseSafeNumber(e.target.value)
                                updateDraft(prev => ({
                                  ...prev,
                                  series: prev.series.map(s => (s.id === serie.id ? { ...s, anuidadeBase: val } : s)),
                                }))
                              }}
                              style={{ ...inputStyle, background: autoAnuidade ? '#e2e8f0' : '#ffffff' }}
                            />
                          </div>

                          <div>
                            <label style={labelStyle}>Tema na Proposta</label>
                            <select
                              value={serie.temaCard || 'padrao'}
                              onChange={e =>
                                updateDraft(prev => ({
                                  ...prev,
                                  series: prev.series.map(s =>
                                    s.id === serie.id ? { ...s, temaCard: e.target.value as any } : s
                                  ),
                                }))
                              }
                              style={inputStyle}
                            >
                              <option value="padrao">Tabela Padrão (Azul)</option>
                              <option value="integral">Turno Integral (Roxo)</option>
                              <option value="intermediario">Turno Intermediário (Ciano)</option>
                            </select>
                          </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
                          <div>
                            <label style={labelStyle}>Palavras-chave p/ Detecção na Busca de Alunos (vírgula)</label>
                            <input
                              type="text"
                              value={(serie.keywordsAutoDetect || []).join(', ')}
                              placeholder="Ex: 6º, 7º, 8º, 9º, fundamental ii"
                              onChange={e => {
                                const list = e.target.value
                                  .split(',')
                                  .map(x => x.trim())
                                  .filter(Boolean)
                                updateDraft(prev => ({
                                  ...prev,
                                  series: prev.series.map(s =>
                                    s.id === serie.id ? { ...s, keywordsAutoDetect: list } : s
                                  ),
                                }))
                              }}
                              style={inputStyle}
                            />
                          </div>

                          <div>
                            <label style={labelStyle}>Material(is) Sugerido(s) ao Marcar "Sugerido"</label>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {draft.servicos.materiais.length === 0 ? (
                                <span style={{ fontSize: 11, color: '#64748b' }}>Cadastre materiais na aba Serviços Opcionais.</span>
                              ) : (
                                draft.servicos.materiais.map(mat => {
                                  const selected = (serie.materiaisSugeridosIds || []).includes(mat.id)
                                  return (
                                    <button
                                      key={mat.id}
                                      type="button"
                                      onClick={() =>
                                        updateDraft(prev => ({
                                          ...prev,
                                          series: prev.series.map(s => {
                                            if (s.id !== serie.id) return s
                                            const cur = s.materiaisSugeridosIds || []
                                            const next = selected ? cur.filter(x => x !== mat.id) : [...cur, mat.id]
                                            return { ...s, materiaisSugeridosIds: next }
                                          }),
                                        }))
                                      }
                                      style={{
                                        padding: '4px 9px',
                                        borderRadius: 7,
                                        fontSize: 10.5,
                                        fontWeight: 700,
                                        border: selected ? '1px solid #7c3aed' : '1px solid #cbd5e1',
                                        background: selected ? '#f3e8ff' : '#ffffff',
                                        color: selected ? '#6d28d9' : '#475569',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      {selected ? '✓ ' : ''}{mat.nome}
                                    </button>
                                  )
                                })
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* ══════════ 2. DESCONTOS & CONVÊNIOS ══════════ */}
          {subTab === 'descontos' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              {/* Slider máximo */}
              <div style={{ padding: 16, borderRadius: 14, background: '#fffbeb', border: '1px solid #fde68a', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h4 style={{ fontSize: 14, fontWeight: 900, color: '#92400e', margin: 0 }}>Limite do Slider de Desconto no Simulador</h4>
                  <p style={{ fontSize: 11.5, color: '#b45309', margin: '2px 0 0' }}>
                    Define o percentual máximo na barra deslizante do Card 2 (digitação manual aceita até 100%).
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={draft.descontos.maxSliderPct}
                    onChange={e =>
                      updateDraft(prev => ({
                        ...prev,
                        descontos: { ...prev.descontos, maxSliderPct: Math.min(100, parseSafeNumber(e.target.value)) },
                      }))
                    }
                    style={{ ...inputStyle, width: 90, textAlign: 'center', fontWeight: 900 }}
                  />
                  <span style={{ fontSize: 13, fontWeight: 900, color: '#92400e' }}>%</span>
                </div>
              </div>

              {/* Atalhos Rápidos */}
              <div style={{ padding: 16, borderRadius: 14, border: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h4 style={{ fontSize: 14, fontWeight: 900, color: '#0f172a', margin: 0 }}>Atalhos Rápidos de Desconto (Simulador)</h4>
                    <span style={{ fontSize: 11.5, color: '#64748b' }}>Botões clicáveis logo abaixo das séries no Card 2.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const novo: DescontoAtalhoConfig = { id: makeId('atalho'), val: 0, label: 'Novo %', isConvenio: false }
                      updateDraft(prev => ({
                        ...prev,
                        descontos: { ...prev.descontos, atalhos: [...prev.descontos.atalhos, novo] },
                      }))
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '7px 12px', borderRadius: 8, border: 'none', background: '#d97706', color: '#ffffff', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}
                  >
                    <Plus size={14} /> Novo Atalho
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
                  {draft.descontos.atalhos.map(at => (
                    <div key={at.id} style={{ padding: 10, borderRadius: 10, background: '#ffffff', border: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={at.val}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            descontos: {
                              ...prev.descontos,
                              atalhos: prev.descontos.atalhos.map(x =>
                                x.id === at.id ? { ...x, val: Math.min(100, parseSafeNumber(e.target.value)) } : x
                              ),
                            },
                          }))
                        }
                        style={{ ...inputStyle, width: 64, textAlign: 'center' }}
                      />
                      <input
                        type="text"
                        value={at.label}
                        placeholder="Rótulo do botão"
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            descontos: {
                              ...prev.descontos,
                              atalhos: prev.descontos.atalhos.map(x => (x.id === at.id ? { ...x, label: e.target.value } : x)),
                            },
                          }))
                        }
                        style={{ ...inputStyle, flex: 1 }}
                      />
                      <label title="Indica se é faixa de convênio" style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 10, fontWeight: 700, color: '#475569', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(at.isConvenio)}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              descontos: {
                                ...prev.descontos,
                                atalhos: prev.descontos.atalhos.map(x =>
                                  x.id === at.id ? { ...x, isConvenio: e.target.checked } : x
                                ),
                              },
                            }))
                          }
                        />
                        Conv.
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft(prev => ({
                            ...prev,
                            descontos: {
                              ...prev.descontos,
                              atalhos: prev.descontos.atalhos.filter(x => x.id !== at.id),
                            },
                          }))
                        }
                        style={{ padding: 5, borderRadius: 7, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Colunas da Grade de Mensalidades */}
              <div style={{ padding: 16, borderRadius: 14, border: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h4 style={{ fontSize: 14, fontWeight: 900, color: '#0f172a', margin: 0 }}>Colunas da Aba "Grade de Mensalidades"</h4>
                    <span style={{ fontSize: 11.5, color: '#64748b' }}>Faixas de desconto exibidas na tabela comparativa da Aba 3.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const col: GradeDescontoColunaConfig = { id: makeId('grade'), pct: 10, label: '10% DESC.', destaqueConvenio: false }
                      updateDraft(prev => ({
                        ...prev,
                        descontos: { ...prev.descontos, gradeColunas: [...prev.descontos.gradeColunas, col] },
                      }))
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '7px 12px', borderRadius: 8, border: 'none', background: '#78350f', color: '#ffffff', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}
                  >
                    <Plus size={14} /> Nova Coluna
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 8 }}>
                  {draft.descontos.gradeColunas.map(col => (
                    <div key={col.id} style={{ padding: 10, borderRadius: 10, background: '#ffffff', border: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={col.pct}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              descontos: {
                                ...prev.descontos,
                                gradeColunas: prev.descontos.gradeColunas.map(x =>
                                  x.id === col.id ? { ...x, pct: Math.min(100, parseSafeNumber(e.target.value)) } : x
                                ),
                              },
                            }))
                          }
                          style={{ ...inputStyle, width: 64, textAlign: 'center' }}
                        />
                        <input
                          type="text"
                          value={col.label}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              descontos: {
                                ...prev.descontos,
                                gradeColunas: prev.descontos.gradeColunas.map(x => (x.id === col.id ? { ...x, label: e.target.value } : x)),
                              },
                            }))
                          }
                          style={{ ...inputStyle, flex: 1 }}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft(prev => ({
                              ...prev,
                              descontos: {
                                ...prev.descontos,
                                gradeColunas: prev.descontos.gradeColunas.filter(x => x.id !== col.id),
                              },
                            }))
                          }
                          style={{ padding: 5, borderRadius: 7, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: '#9f1239', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={Boolean(col.destaqueConvenio)}
                            onChange={e =>
                              updateDraft(prev => ({
                                ...prev,
                                descontos: {
                                  ...prev.descontos,
                                  gradeColunas: prev.descontos.gradeColunas.map(x =>
                                    x.id === col.id ? { ...x, destaqueConvenio: e.target.checked } : x
                                  ),
                                },
                              }))
                            }
                          />
                          Destaque Convênio
                        </label>
                        {col.destaqueConvenio && (
                          <input
                            type="text"
                            placeholder="Subtexto (ex: Parceiros)"
                            value={col.badgeTexto || ''}
                            onChange={e =>
                              updateDraft(prev => ({
                                ...prev,
                                descontos: {
                                  ...prev.descontos,
                                  gradeColunas: prev.descontos.gradeColunas.map(x =>
                                    x.id === col.id ? { ...x, badgeTexto: e.target.value } : x
                                  ),
                                },
                              }))
                            }
                            style={{ ...inputStyle, padding: '4px 8px', fontSize: 11, flex: 1 }}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Convênios */}
              <div style={{ padding: 16, borderRadius: 14, border: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h4 style={{ fontSize: 14, fontWeight: 900, color: '#0f172a', margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <HeartHandshake size={16} color="#be123c" />
                      Convênios & Descontos Familiares ({draft.descontos.convenios.length})
                    </h4>
                    <span style={{ fontSize: 11.5, color: '#64748b' }}>Lista unificada exibida na aba "Serviços & Convênios" e no simulador.</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {globalConvenios.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const imported: ConvenioConfig[] = globalConvenios
                            .filter((c: any) => c && (c.nome || c.empresa))
                            .map((c: any) => ({
                              id: makeId('conv', c.nome || c.empresa),
                              nome: String(c.nome || c.empresa),
                              desconto: Number(c.desconto ?? c.percentual ?? 11) || 11,
                              desc: String(c.desc || c.descricao || 'Convênio cadastrado no ERP'),
                              ativo: true,
                            }))
                          if (imported.length === 0) {
                            showToast('⚠️ Nenhum convênio válido encontrado em cfgConvenios.')
                            return
                          }
                          updateDraft(prev => ({
                            ...prev,
                            descontos: {
                              ...prev.descontos,
                              convenios: [...prev.descontos.convenios, ...imported],
                            },
                          }))
                          showToast(`📥 ${imported.length} convênio(s) puxado(s) do cadastro global!`)
                        }}
                        style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '7px 12px', borderRadius: 8, border: '1px solid #fecdd3', background: '#fff1f2', color: '#be123c', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}
                      >
                        <Download size={14} /> Puxar do Cadastro Global
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const conv: ConvenioConfig = { id: makeId('conv'), nome: '', desconto: 11, desc: '', ativo: true }
                        updateDraft(prev => ({
                          ...prev,
                          descontos: { ...prev.descontos, convenios: [...prev.descontos.convenios, conv] },
                        }))
                      }}
                      style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '7px 12px', borderRadius: 8, border: 'none', background: '#be123c', color: '#ffffff', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}
                    >
                      <Plus size={14} /> Novo Convênio
                    </button>
                  </div>
                </div>

                {draft.descontos.convenios.length === 0 ? (
                  <div style={{ padding: 20, textAlign: 'center', color: '#64748b', fontSize: 12 }}>Nenhum convênio cadastrado para este ano.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {draft.descontos.convenios.map(conv => (
                      <div key={conv.id} style={{ padding: 10, borderRadius: 10, background: '#ffffff', border: '1px solid #cbd5e1', display: 'grid', gridTemplateColumns: '1.4fr 90px 1.6fr auto auto', gap: 8, alignItems: 'center' }}>
                        <input
                          type="text"
                          placeholder="Nome da empresa/categoria"
                          value={conv.nome}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              descontos: {
                                ...prev.descontos,
                                convenios: prev.descontos.convenios.map(x => (x.id === conv.id ? { ...x, nome: e.target.value } : x)),
                              },
                            }))
                          }
                          style={inputStyle}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            value={conv.desconto}
                            onChange={e =>
                              updateDraft(prev => ({
                                ...prev,
                                descontos: {
                                  ...prev.descontos,
                                  convenios: prev.descontos.convenios.map(x =>
                                    x.id === conv.id ? { ...x, desconto: Math.min(100, parseSafeNumber(e.target.value)) } : x
                                  ),
                                },
                              }))
                            }
                            style={{ ...inputStyle, textAlign: 'center' }}
                          />
                          <span style={{ fontSize: 11, fontWeight: 800, color: '#64748b' }}>%</span>
                        </div>
                        <input
                          type="text"
                          placeholder="Descrição / Regra"
                          value={conv.desc}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              descontos: {
                                ...prev.descontos,
                                convenios: prev.descontos.convenios.map(x => (x.id === conv.id ? { ...x, desc: e.target.value } : x)),
                              },
                            }))
                          }
                          style={inputStyle}
                        />
                        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={conv.ativo !== false}
                            onChange={e =>
                              updateDraft(prev => ({
                                ...prev,
                                descontos: {
                                  ...prev.descontos,
                                  convenios: prev.descontos.convenios.map(x =>
                                    x.id === conv.id ? { ...x, ativo: e.target.checked } : x
                                  ),
                                },
                              }))
                            }
                          />
                          Ativo
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft(prev => ({
                              ...prev,
                              descontos: {
                                ...prev.descontos,
                                convenios: prev.descontos.convenios.filter(x => x.id !== conv.id),
                              },
                            }))
                          }
                          style={{ padding: 6, borderRadius: 7, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ══════════ 3. CAMPANHA DE MATRÍCULA ══════════ */}
          {subTab === 'campanha' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ padding: 16, borderRadius: 14, background: '#ecfdf5', border: '1px solid #a7f3d0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, alignItems: 'center' }}>
                <div>
                  <label style={{ ...labelStyle, color: '#065f46' }}>Título da Campanha (Card 3)</label>
                  <input
                    type="text"
                    value={draft.campanha.nomeCampanha}
                    onChange={e =>
                      updateDraft(prev => ({ ...prev, campanha: { ...prev.campanha, nomeCampanha: e.target.value } }))
                    }
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={{ ...labelStyle, color: '#065f46' }}>Parcelamento Máximo no Cartão (sem juros)</label>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={draft.campanha.maxParcelasGeral}
                    onChange={e =>
                      updateDraft(prev => ({
                        ...prev,
                        campanha: { ...prev.campanha, maxParcelasGeral: Math.max(1, parseSafeNumber(e.target.value, false)) },
                      }))
                    }
                    style={inputStyle}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', paddingTop: 12 }}>
                  <input
                    type="checkbox"
                    checked={draft.campanha.desmarcarMesesPassados !== false}
                    onChange={e =>
                      updateDraft(prev => ({
                        ...prev,
                        campanha: { ...prev.campanha, desmarcarMesesPassados: e.target.checked },
                      }))
                    }
                    style={{ width: 16, height: 16, marginTop: 2, accentColor: '#059669' }}
                  />
                  <div>
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#065f46', display: 'block' }}>
                      Desmarcar meses já passados automaticamente
                    </span>
                    <span style={{ fontSize: 10.5, color: '#047857' }}>
                      Ex.: em Novembro não seleciona Outubro; em Dezembro não seleciona Out/Nov.
                    </span>
                  </div>
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <h4 style={{ fontSize: 15, fontWeight: 900, color: '#0f172a', margin: 0 }}>
                  Etapas & Percentuais da Campanha ({draft.campanha.etapas.length})
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    const nova: CampanhaEtapaConfig = {
                      id: makeId('etapa'),
                      mes: 'Nova Etapa',
                      labelProposta: 'Nova Etapa',
                      mesCalendario: null,
                      tag: 'Condição Especial',
                      aVistaPct: 10,
                      parceladoPct: 5,
                      maxParcelas: draft.campanha.maxParcelasGeral || 5,
                      destaque: 'Até 10% OFF',
                      descricao: '10% à vista ou 5% parcelado',
                      corTema: 'blue',
                      ordem: draft.campanha.etapas.length + 1,
                      ativo: true,
                    }
                    updateDraft(prev => ({ ...prev, campanha: { ...prev.campanha, etapas: [...prev.campanha.etapas, nova] } }))
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: 'none', background: '#059669', color: '#ffffff', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}
                >
                  <Plus size={14} /> Nova Etapa
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {draft.campanha.etapas.map((etapa, idx) => (
                  <div
                    key={etapa.id}
                    style={{
                      padding: 14,
                      borderRadius: 14,
                      border: '1px solid #cbd5e1',
                      background: etapa.ativo !== false ? '#f8fafc' : '#f1f5f9',
                      opacity: etapa.ativo !== false ? 1 : 0.7,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 11, fontWeight: 900, background: '#064e3b', color: '#ffffff', padding: '2px 8px', borderRadius: 8 }}>
                          Etapa #{idx + 1}
                        </span>
                        <span style={{ fontSize: 13.5, fontWeight: 900, color: '#0f172a' }}>{etapa.mes || 'Sem nome'}</span>
                        <span style={{ fontSize: 11, fontWeight: 800, color: '#047857', background: '#ecfdf5', padding: '2px 8px', borderRadius: 6 }}>
                          À vista: {etapa.aVistaPct}% | Parc.: {etapa.parceladoPct}%
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, cursor: 'pointer', marginRight: 6 }}>
                          <input
                            type="checkbox"
                            checked={etapa.ativo !== false}
                            onChange={e =>
                              updateDraft(prev => ({
                                ...prev,
                                campanha: {
                                  ...prev.campanha,
                                  etapas: prev.campanha.etapas.map(x => (x.id === etapa.id ? { ...x, ativo: e.target.checked } : x)),
                                },
                              }))
                            }
                          />
                          Ativa
                        </label>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            updateDraft(prev => ({
                              ...prev,
                              campanha: { ...prev.campanha, etapas: moveArrayItem(prev.campanha.etapas, idx, -1) },
                            }))
                          }
                          style={{ padding: 5, borderRadius: 7, border: '1px solid #cbd5e1', background: '#ffffff', cursor: idx === 0 ? 'not-allowed' : 'pointer', opacity: idx === 0 ? 0.4 : 1 }}
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draft.campanha.etapas.length - 1}
                          onClick={() =>
                            updateDraft(prev => ({
                              ...prev,
                              campanha: { ...prev.campanha, etapas: moveArrayItem(prev.campanha.etapas, idx, 1) },
                            }))
                          }
                          style={{ padding: 5, borderRadius: 7, border: '1px solid #cbd5e1', background: '#ffffff', cursor: idx === draft.campanha.etapas.length - 1 ? 'not-allowed' : 'pointer', opacity: idx === draft.campanha.etapas.length - 1 ? 0.4 : 1 }}
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft(prev => ({
                              ...prev,
                              campanha: {
                                ...prev.campanha,
                                etapas: prev.campanha.etapas.filter(x => x.id !== etapa.id),
                              },
                            }))
                          }
                          style={{ padding: 5, borderRadius: 7, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
                      <div>
                        <label style={labelStyle}>Nome da Etapa *</label>
                        <input
                          type="text"
                          value={etapa.mes}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              campanha: {
                                ...prev.campanha,
                                etapas: prev.campanha.etapas.map(x => (x.id === etapa.id ? { ...x, mes: e.target.value } : x)),
                              },
                            }))
                          }
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Rótulo na Proposta</label>
                        <input
                          type="text"
                          value={etapa.labelProposta ?? etapa.mes}
                          placeholder="Ex: A partir de Jan"
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              campanha: {
                                ...prev.campanha,
                                etapas: prev.campanha.etapas.map(x =>
                                  x.id === etapa.id ? { ...x, labelProposta: e.target.value } : x
                                ),
                              },
                            }))
                          }
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Mês no Calendário</label>
                        <select
                          value={etapa.mesCalendario === null || etapa.mesCalendario === undefined ? 'null' : String(etapa.mesCalendario)}
                          onChange={e => {
                            const val = e.target.value === 'null' ? null : Number(e.target.value)
                            updateDraft(prev => ({
                              ...prev,
                              campanha: {
                                ...prev.campanha,
                                etapas: prev.campanha.etapas.map(x => (x.id === etapa.id ? { ...x, mesCalendario: val } : x)),
                              },
                            }))
                          }}
                          style={inputStyle}
                        >
                          {MESES_CALENDARIO_OPTIONS.map(opt => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label style={labelStyle}>% Desc. À Vista</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={etapa.aVistaPct}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              campanha: {
                                ...prev.campanha,
                                etapas: prev.campanha.etapas.map(x =>
                                  x.id === etapa.id ? { ...x, aVistaPct: Math.min(100, parseSafeNumber(e.target.value)) } : x
                                ),
                              },
                            }))
                          }
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>% Desc. Parcelado</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={etapa.parceladoPct}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              campanha: {
                                ...prev.campanha,
                                etapas: prev.campanha.etapas.map(x =>
                                  x.id === etapa.id ? { ...x, parceladoPct: Math.min(100, parseSafeNumber(e.target.value)) } : x
                                ),
                              },
                            }))
                          }
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Badge / Destaque</label>
                        <input
                          type="text"
                          value={etapa.destaque}
                          placeholder="Ex: Até 20% OFF"
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              campanha: {
                                ...prev.campanha,
                                etapas: prev.campanha.etapas.map(x => (x.id === etapa.id ? { ...x, destaque: e.target.value } : x)),
                              },
                            }))
                          }
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Descrição Curta</label>
                        <input
                          type="text"
                          value={etapa.descricao}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              campanha: {
                                ...prev.campanha,
                                etapas: prev.campanha.etapas.map(x => (x.id === etapa.id ? { ...x, descricao: e.target.value } : x)),
                              },
                            }))
                          }
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Cor da Tabela</label>
                        <select
                          value={etapa.corTema}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              campanha: {
                                ...prev.campanha,
                                etapas: prev.campanha.etapas.map(x =>
                                  x.id === etapa.id ? { ...x, corTema: e.target.value as CampanhaCorTema } : x
                                ),
                              },
                            }))
                          }
                          style={inputStyle}
                        >
                          <option value="emerald">Verde (Destaque)</option>
                          <option value="blue">Azul</option>
                          <option value="amber">Âmbar</option>
                          <option value="slate">Neutro (Padrão)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ══════════ 4. SERVIÇOS OPCIONAIS ══════════ */}
          {subTab === 'servicos' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Materiais Didáticos */}
              <div style={{ padding: 16, borderRadius: 14, border: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <h4 style={{ fontSize: 14, fontWeight: 900, color: '#581c87', margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <BookOpen size={16} color="#7c3aed" />
                      Materiais Didáticos & Livros ({draft.servicos.materiais.length})
                    </h4>
                    <span style={{ fontSize: 11.5, color: '#64748b' }}>Lista de livros/apostilas exibida no Card 4 e na aba Serviços.</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#ffffff', padding: '5px 10px', borderRadius: 8, border: '1px solid #d8b4fe' }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#6d28d9' }}>Máx. parcelas:</span>
                      <input
                        type="number"
                        min="1"
                        max="24"
                        value={draft.servicos.maxParcelasMaterial}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: { ...prev.servicos, maxParcelasMaterial: Math.max(1, parseSafeNumber(e.target.value, false)) },
                          }))
                        }
                        style={{ ...inputStyle, width: 56, padding: '4px 6px', textAlign: 'center' }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const novo: MaterialConfig = {
                          id: makeId('mat'),
                          nome: '',
                          segmento: '',
                          valor: 0,
                          tipo: 'anual',
                          ativo: true,
                        }
                        updateDraft(prev => ({
                          ...prev,
                          servicos: { ...prev.servicos, materiais: [...prev.servicos.materiais, novo] },
                        }))
                      }}
                      style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '7px 12px', borderRadius: 8, border: 'none', background: '#7c3aed', color: '#ffffff', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}
                    >
                      <Plus size={14} /> Novo Material
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {draft.servicos.materiais.map(mat => (
                    <div key={mat.id} style={{ padding: 10, borderRadius: 10, background: '#ffffff', border: '1px solid #cbd5e1', display: 'grid', gridTemplateColumns: '1.5fr 1.2fr 120px auto auto', gap: 8, alignItems: 'center' }}>
                      <input
                        type="text"
                        placeholder="Nome do material"
                        value={mat.nome}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: {
                              ...prev.servicos,
                              materiais: prev.servicos.materiais.map(x => (x.id === mat.id ? { ...x, nome: e.target.value } : x)),
                            },
                          }))
                        }
                        style={inputStyle}
                      />
                      <input
                        type="text"
                        placeholder="Segmento / Série"
                        value={mat.segmento}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: {
                              ...prev.servicos,
                              materiais: prev.servicos.materiais.map(x => (x.id === mat.id ? { ...x, segmento: e.target.value } : x)),
                            },
                          }))
                        }
                        style={inputStyle}
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={mat.valor}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: {
                              ...prev.servicos,
                              materiais: prev.servicos.materiais.map(x =>
                                x.id === mat.id ? { ...x, valor: parseSafeNumber(e.target.value) } : x
                              ),
                            },
                          }))
                        }
                        style={inputStyle}
                      />
                      <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={mat.ativo !== false}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              servicos: {
                                ...prev.servicos,
                                materiais: prev.servicos.materiais.map(x =>
                                  x.id === mat.id ? { ...x, ativo: e.target.checked } : x
                                ),
                              },
                            }))
                          }
                        />
                        Ativo
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: {
                              ...prev.servicos,
                              materiais: prev.servicos.materiais.filter(x => x.id !== mat.id),
                            },
                          }))
                        }
                        style={{ padding: 6, borderRadius: 7, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Diárias e DP */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
                {/* Diárias */}
                <div style={{ padding: 16, borderRadius: 14, border: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h4 style={{ fontSize: 14, fontWeight: 900, color: '#1e40af', margin: 0 }}>Diárias Adicionais</h4>
                    <button
                      type="button"
                      onClick={() => {
                        const d: DiariaConfig = { id: makeId('diaria'), nome: 'Nova Diária', valor: 0, ativo: true }
                        updateDraft(prev => ({
                          ...prev,
                          servicos: { ...prev.servicos, diarias: [...prev.servicos.diarias, d] },
                        }))
                      }}
                      style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 8, border: 'none', background: '#2563eb', color: '#ffffff', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
                    >
                      <Plus size={13} /> Diária
                    </button>
                  </div>
                  {draft.servicos.diarias.map(diaria => (
                    <div key={diaria.id} style={{ padding: 8, borderRadius: 10, background: '#ffffff', border: '1px solid #cbd5e1', display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input
                        type="text"
                        value={diaria.nome}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: {
                              ...prev.servicos,
                              diarias: prev.servicos.diarias.map(x => (x.id === diaria.id ? { ...x, nome: e.target.value } : x)),
                            },
                          }))
                        }
                        style={{ ...inputStyle, flex: 1 }}
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={diaria.valor}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: {
                              ...prev.servicos,
                              diarias: prev.servicos.diarias.map(x =>
                                x.id === diaria.id ? { ...x, valor: parseSafeNumber(e.target.value) } : x
                              ),
                            },
                          }))
                        }
                        style={{ ...inputStyle, width: 100 }}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: {
                              ...prev.servicos,
                              diarias: prev.servicos.diarias.filter(x => x.id !== diaria.id),
                            },
                          }))
                        }
                        style={{ padding: 6, borderRadius: 7, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Progressão Parcial (DP) */}
                <div style={{ padding: 16, borderRadius: 14, border: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h4 style={{ fontSize: 14, fontWeight: 900, color: '#92400e', margin: 0 }}>Progressão Parcial (DP)</h4>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={draft.servicos.dp.ativo}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: { ...prev.servicos, dp: { ...prev.servicos.dp, ativo: e.target.checked } },
                          }))
                        }
                      />
                      Habilitada
                    </label>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label style={labelStyle}>Valor Mensal por Matéria (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={draft.servicos.dp.valorPorMateria}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: {
                              ...prev.servicos,
                              dp: { ...prev.servicos.dp, valorPorMateria: parseSafeNumber(e.target.value) },
                            },
                          }))
                        }
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Máximo de Matérias</label>
                      <input
                        type="number"
                        min="1"
                        max="10"
                        value={draft.servicos.dp.maxMaterias}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: {
                              ...prev.servicos,
                              dp: { ...prev.servicos.dp, maxMaterias: Math.max(1, Math.min(10, parseSafeNumber(e.target.value, false))) },
                            },
                          }))
                        }
                        style={inputStyle}
                      />
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Descrição / Regra</label>
                    <input
                      type="text"
                      value={draft.servicos.dp.descricao}
                      onChange={e =>
                        updateDraft(prev => ({
                          ...prev,
                          servicos: { ...prev.servicos, dp: { ...prev.servicos.dp, descricao: e.target.value } },
                        }))
                      }
                      style={inputStyle}
                    />
                  </div>
                </div>
              </div>

              {/* Extracurriculares + Idades */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
                {/* Extracurriculares */}
                <div style={{ padding: 16, borderRadius: 14, border: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h4 style={{ fontSize: 14, fontWeight: 900, color: '#1e40af', margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Award size={16} color="#2563eb" />
                      Atividades Extracurriculares
                    </h4>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={draft.servicos.extracurriculares.ativo}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: {
                              ...prev.servicos,
                              extracurriculares: { ...prev.servicos.extracurriculares, ativo: e.target.checked },
                            },
                          }))
                        }
                      />
                      Habilitadas
                    </label>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label style={labelStyle}>Valor Mensal (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={draft.servicos.extracurriculares.valorMensal}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: {
                              ...prev.servicos,
                              extracurriculares: {
                                ...prev.servicos.extracurriculares,
                                valorMensal: parseSafeNumber(e.target.value),
                              },
                            },
                          }))
                        }
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Frequência</label>
                      <input
                        type="text"
                        value={draft.servicos.extracurriculares.frequenciaTexto}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            servicos: {
                              ...prev.servicos,
                              extracurriculares: {
                                ...prev.servicos.extracurriculares,
                                frequenciaTexto: e.target.value,
                              },
                            },
                          }))
                        }
                        style={inputStyle}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={labelStyle}>Modalidades Disponíveis</label>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                      {draft.servicos.extracurriculares.modalidades.map(mod => (
                        <span
                          key={mod}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '4px 10px',
                            borderRadius: 8,
                            background: '#dbeafe',
                            color: '#1e40af',
                            fontSize: 11.5,
                            fontWeight: 800,
                          }}
                        >
                          {mod}
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft(prev => ({
                                ...prev,
                                servicos: {
                                  ...prev.servicos,
                                  extracurriculares: {
                                    ...prev.servicos.extracurriculares,
                                    modalidades: prev.servicos.extracurriculares.modalidades.filter(x => x !== mod),
                                  },
                                },
                              }))
                            }
                            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: '#1e40af', display: 'flex' }}
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="text"
                        placeholder="Nova modalidade (ex: Judô)"
                        value={newModalidadeText}
                        onChange={e => setNewModalidadeText(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' && newModalidadeText.trim()) {
                            e.preventDefault()
                            const val = newModalidadeText.trim()
                            if (!draft.servicos.extracurriculares.modalidades.includes(val)) {
                              updateDraft(prev => ({
                                ...prev,
                                servicos: {
                                  ...prev.servicos,
                                  extracurriculares: {
                                    ...prev.servicos.extracurriculares,
                                    modalidades: [...prev.servicos.extracurriculares.modalidades, val],
                                  },
                                },
                              }))
                            }
                            setNewModalidadeText('')
                          }
                        }}
                        style={{ ...inputStyle, flex: 1 }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const val = newModalidadeText.trim()
                          if (!val) return
                          if (!draft.servicos.extracurriculares.modalidades.includes(val)) {
                            updateDraft(prev => ({
                              ...prev,
                              servicos: {
                                ...prev.servicos,
                                extracurriculares: {
                                  ...prev.servicos.extracurriculares,
                                  modalidades: [...prev.servicos.extracurriculares.modalidades, val],
                                },
                              },
                            }))
                          }
                          setNewModalidadeText('')
                        }}
                        style={{ padding: '0 14px', borderRadius: 8, border: 'none', background: '#2563eb', color: '#ffffff', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}
                      >
                        Incluir
                      </button>
                    </div>
                  </div>
                </div>

                {/* Idades por Nível */}
                <div style={{ padding: 16, borderRadius: 14, border: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h4 style={{ fontSize: 14, fontWeight: 900, color: '#065f46', margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <ShieldCheck size={16} color="#059669" />
                      Idades por Nível (Corte Etário)
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft(prev => ({
                          ...prev,
                          servicos: {
                            ...prev.servicos,
                            idadesCorte: {
                              ...prev.servicos.idadesCorte,
                              itens: [...prev.servicos.idadesCorte.itens, { id: makeId('idade'), nivel: 'Novo Nível', idade: '' }],
                            },
                          },
                        }))
                      }
                      style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 8, border: 'none', background: '#059669', color: '#ffffff', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
                    >
                      <Plus size={13} /> Nível
                    </button>
                  </div>
                  <div>
                    <label style={labelStyle}>Data de Corte (ex: 31/03/{anoLetivo})</label>
                    <input
                      type="text"
                      value={draft.servicos.idadesCorte.dataCorteTexto}
                      onChange={e =>
                        updateDraft(prev => ({
                          ...prev,
                          servicos: {
                            ...prev.servicos,
                            idadesCorte: { ...prev.servicos.idadesCorte, dataCorteTexto: e.target.value },
                          },
                        }))
                      }
                      style={inputStyle}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {draft.servicos.idadesCorte.itens.map(it => (
                      <div key={it.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                          type="text"
                          value={it.nivel}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              servicos: {
                                ...prev.servicos,
                                idadesCorte: {
                                  ...prev.servicos.idadesCorte,
                                  itens: prev.servicos.idadesCorte.itens.map(x => (x.id === it.id ? { ...x, nivel: e.target.value } : x)),
                                },
                              },
                            }))
                          }
                          style={{ ...inputStyle, flex: 1 }}
                        />
                        <input
                          type="text"
                          value={it.idade}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              servicos: {
                                ...prev.servicos,
                                idadesCorte: {
                                  ...prev.servicos.idadesCorte,
                                  itens: prev.servicos.idadesCorte.itens.map(x => (x.id === it.id ? { ...x, idade: e.target.value } : x)),
                                },
                              },
                            }))
                          }
                          style={{ ...inputStyle, width: 110 }}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft(prev => ({
                              ...prev,
                              servicos: {
                                ...prev.servicos,
                                idadesCorte: {
                                  ...prev.servicos.idadesCorte,
                                  itens: prev.servicos.idadesCorte.itens.filter(x => x.id !== it.id),
                                },
                              },
                            }))
                          }
                          style={{ padding: 6, borderRadius: 7, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ══════════ 5. AMPLIAÇÃO DE PERÍODO ══════════ */}
          {subTab === 'ampliacaoPeriodo' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 900, color: '#0f172a', margin: 0 }}>
                    Ampliação de Período (Contraturno 2x e 3x) ({draft.ampliacaoPeriodo.length})
                  </h3>
                  <p style={{ fontSize: 12, color: '#64748b', margin: '2px 0 0' }}>
                    O Total Mensal de cada modalidade é calculado automaticamente (Meio Período Base + Adicional).
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const novo: SegmentoTurnoData = {
                      id: makeId('amp'),
                      segmento: 'Novo Segmento',
                      subtitulo: 'Turmas / Séries',
                      iconType: 'custom',
                      meioPeriodoBase: 0,
                      doisDias: {
                        intermediario: { adicional: 0, totalMensal: 0 },
                        integral: { adicional: 0, totalMensal: 0 },
                      },
                      tresDias: {
                        intermediario: { adicional: 0, totalMensal: 0 },
                        integral: { adicional: 0, totalMensal: 0 },
                      },
                    }
                    updateDraft(prev => ({ ...prev, ampliacaoPeriodo: [...prev.ampliacaoPeriodo, novo] }))
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 10, border: 'none', background: '#2563eb', color: '#ffffff', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}
                >
                  <Plus size={15} /> Novo Segmento
                </button>
              </div>

              {draft.ampliacaoPeriodo.length === 0 ? (
                <div style={{ padding: 36, textAlign: 'center', borderRadius: 14, border: '1.5px dashed #cbd5e1', background: '#f8fafc', color: '#64748b', fontSize: 13 }}>
                  Nenhum segmento configurado para Ampliação de Período em {anoLetivo}.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {draft.ampliacaoPeriodo.map(seg => (
                    <div key={seg.id} style={{ padding: 16, borderRadius: 14, border: '1px solid #cbd5e1', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <span style={{ fontSize: 14, fontWeight: 900, color: '#0f172a' }}>
                          {seg.segmento || 'Segmento'} ({seg.subtitulo})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft(prev => ({
                              ...prev,
                              ampliacaoPeriodo: prev.ampliacaoPeriodo.filter(x => x.id !== seg.id),
                            }))
                          }
                          style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 7, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          <Trash2 size={13} /> Remover
                        </button>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                        <div>
                          <label style={labelStyle}>Nome do Segmento</label>
                          <input
                            type="text"
                            value={seg.segmento}
                            onChange={e =>
                              updateDraft(prev => ({
                                ...prev,
                                ampliacaoPeriodo: prev.ampliacaoPeriodo.map(x =>
                                  x.id === seg.id ? { ...x, segmento: e.target.value } : x
                                ),
                              }))
                            }
                            style={inputStyle}
                          />
                        </div>
                        <div>
                          <label style={labelStyle}>Subtítulo</label>
                          <input
                            type="text"
                            value={seg.subtitulo}
                            onChange={e =>
                              updateDraft(prev => ({
                                ...prev,
                                ampliacaoPeriodo: prev.ampliacaoPeriodo.map(x =>
                                  x.id === seg.id ? { ...x, subtitulo: e.target.value } : x
                                ),
                              }))
                            }
                            style={inputStyle}
                          />
                        </div>
                        <div>
                          <label style={labelStyle}>Ícone</label>
                          <select
                            value={seg.iconType}
                            onChange={e =>
                              updateDraft(prev => ({
                                ...prev,
                                ampliacaoPeriodo: prev.ampliacaoPeriodo.map(x =>
                                  x.id === seg.id ? { ...x, iconType: e.target.value as any } : x
                                ),
                              }))
                            }
                            style={inputStyle}
                          >
                            <option value="baby">Villa Baby</option>
                            <option value="infantil">Educação Infantil</option>
                            <option value="fund1">Fundamental I</option>
                            <option value="fund2">Fundamental II</option>
                            <option value="medio">Ensino Médio</option>
                            <option value="custom">Padrão Escola</option>
                          </select>
                        </div>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <label style={{ ...labelStyle, marginBottom: 0 }}>Meio Período Base (R$)</label>
                            {draft.series.length > 0 && (
                              <select
                                value=""
                                onChange={e => {
                                  const found = draft.series.find(s => s.id === e.target.value)
                                  if (!found) return
                                  const base = found.mensalidadeBase
                                  updateDraft(prev => ({
                                    ...prev,
                                    ampliacaoPeriodo: prev.ampliacaoPeriodo.map(x =>
                                      x.id === seg.id
                                        ? {
                                            ...x,
                                            meioPeriodoBase: base,
                                            doisDias: {
                                              intermediario: {
                                                adicional: x.doisDias.intermediario.adicional,
                                                totalMensal: base + x.doisDias.intermediario.adicional,
                                              },
                                              integral: {
                                                adicional: x.doisDias.integral.adicional,
                                                totalMensal: base + x.doisDias.integral.adicional,
                                              },
                                            },
                                            tresDias: {
                                              intermediario: {
                                                adicional: x.tresDias.intermediario.adicional,
                                                totalMensal: base + x.tresDias.intermediario.adicional,
                                              },
                                              integral: {
                                                adicional: x.tresDias.integral.adicional,
                                                totalMensal: base + x.tresDias.integral.adicional,
                                              },
                                            },
                                          }
                                        : x
                                    ),
                                  }))
                                }}
                                style={{ fontSize: 10, color: '#2563eb', border: 'none', background: 'transparent', fontWeight: 700, cursor: 'pointer' }}
                              >
                                <option value="">Puxar de série...</option>
                                {draft.series.map(s => (
                                  <option key={s.id} value={s.id}>
                                    {s.nome} ({fmtMoney(s.mensalidadeBase)})
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={seg.meioPeriodoBase}
                            onChange={e => {
                              const base = parseSafeNumber(e.target.value)
                              updateDraft(prev => ({
                                ...prev,
                                ampliacaoPeriodo: prev.ampliacaoPeriodo.map(x =>
                                  x.id === seg.id
                                    ? {
                                        ...x,
                                        meioPeriodoBase: base,
                                        doisDias: {
                                          intermediario: {
                                            adicional: x.doisDias.intermediario.adicional,
                                            totalMensal: base + x.doisDias.intermediario.adicional,
                                          },
                                          integral: {
                                            adicional: x.doisDias.integral.adicional,
                                            totalMensal: base + x.doisDias.integral.adicional,
                                          },
                                        },
                                        tresDias: {
                                          intermediario: {
                                            adicional: x.tresDias.intermediario.adicional,
                                            totalMensal: base + x.tresDias.intermediario.adicional,
                                          },
                                          integral: {
                                            adicional: x.tresDias.integral.adicional,
                                            totalMensal: base + x.tresDias.integral.adicional,
                                          },
                                        },
                                      }
                                    : x
                                ),
                              }))
                            }}
                            style={inputStyle}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
                        {/* 2x na semana */}
                        <div style={{ padding: 12, borderRadius: 10, background: '#ffffff', border: '1px solid #bfdbfe', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                          <div style={{ gridColumn: '1 / -1', fontSize: 11, fontWeight: 900, color: '#1d4ed8' }}>
                            2x por semana (Adicional R$)
                          </div>
                          <div>
                            <label style={labelStyle}>Intermediário (+)</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={seg.doisDias.intermediario.adicional}
                              onChange={e => {
                                const ad = parseSafeNumber(e.target.value)
                                updateDraft(prev => ({
                                  ...prev,
                                  ampliacaoPeriodo: prev.ampliacaoPeriodo.map(x =>
                                    x.id === seg.id
                                      ? {
                                          ...x,
                                          doisDias: {
                                            ...x.doisDias,
                                            intermediario: { adicional: ad, totalMensal: x.meioPeriodoBase + ad },
                                          },
                                        }
                                      : x
                                  ),
                                }))
                              }}
                              style={inputStyle}
                            />
                            <span style={{ fontSize: 10, fontWeight: 700, color: '#475569' }}>
                              Total: {fmtMoney(seg.meioPeriodoBase + seg.doisDias.intermediario.adicional)}
                            </span>
                          </div>
                          <div>
                            <label style={labelStyle}>Integral (+)</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={seg.doisDias.integral.adicional}
                              onChange={e => {
                                const ad = parseSafeNumber(e.target.value)
                                updateDraft(prev => ({
                                  ...prev,
                                  ampliacaoPeriodo: prev.ampliacaoPeriodo.map(x =>
                                    x.id === seg.id
                                      ? {
                                          ...x,
                                          doisDias: {
                                            ...x.doisDias,
                                            integral: { adicional: ad, totalMensal: x.meioPeriodoBase + ad },
                                          },
                                        }
                                      : x
                                  ),
                                }))
                              }}
                              style={inputStyle}
                            />
                            <span style={{ fontSize: 10, fontWeight: 700, color: '#475569' }}>
                              Total: {fmtMoney(seg.meioPeriodoBase + seg.doisDias.integral.adicional)}
                            </span>
                          </div>
                        </div>

                        {/* 3x na semana */}
                        <div style={{ padding: 12, borderRadius: 10, background: '#ffffff', border: '1px solid #d8b4fe', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                          <div style={{ gridColumn: '1 / -1', fontSize: 11, fontWeight: 900, color: '#6d28d9' }}>
                            3x por semana (Adicional R$)
                          </div>
                          <div>
                            <label style={labelStyle}>Intermediário (+)</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={seg.tresDias.intermediario.adicional}
                              onChange={e => {
                                const ad = parseSafeNumber(e.target.value)
                                updateDraft(prev => ({
                                  ...prev,
                                  ampliacaoPeriodo: prev.ampliacaoPeriodo.map(x =>
                                    x.id === seg.id
                                      ? {
                                          ...x,
                                          tresDias: {
                                            ...x.tresDias,
                                            intermediario: { adicional: ad, totalMensal: x.meioPeriodoBase + ad },
                                          },
                                        }
                                      : x
                                  ),
                                }))
                              }}
                              style={inputStyle}
                            />
                            <span style={{ fontSize: 10, fontWeight: 700, color: '#475569' }}>
                              Total: {fmtMoney(seg.meioPeriodoBase + seg.tresDias.intermediario.adicional)}
                            </span>
                          </div>
                          <div>
                            <label style={labelStyle}>Integral (+)</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={seg.tresDias.integral.adicional}
                              onChange={e => {
                                const ad = parseSafeNumber(e.target.value)
                                updateDraft(prev => ({
                                  ...prev,
                                  ampliacaoPeriodo: prev.ampliacaoPeriodo.map(x =>
                                    x.id === seg.id
                                      ? {
                                          ...x,
                                          tresDias: {
                                            ...x.tresDias,
                                            integral: { adicional: ad, totalMensal: x.meioPeriodoBase + ad },
                                          },
                                        }
                                      : x
                                  ),
                                }))
                              }}
                              style={inputStyle}
                            />
                            <span style={{ fontSize: 10, fontWeight: 700, color: '#475569' }}>
                              Total: {fmtMoney(seg.meioPeriodoBase + seg.tresDias.integral.adicional)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ══════════ 6. GERADOR DE MENSAGENS WHATSAPP ══════════ */}
          {subTab === 'templatesWhatsApp' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 900, color: '#0f172a', margin: 0 }}>
                    Modelos do Gerador de Mensagens • Ano {anoLetivo} ({draft.templatesWhatsApp.length})
                  </h3>
                  <p style={{ fontSize: 12, color: '#64748b', margin: '2px 0 0' }}>
                    Cada ano letivo tem seus próprios textos. Use "Puxar de Outro Ano" para importar modelos com atualização automática do ano.
                  </p>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {otherConfiguredYears.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleOpenCloneModal(true)}
                      style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: '1px solid #bbf7d0', background: '#ecfdf5', color: '#047857', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}
                    >
                      <Download size={14} /> Puxar Mensagens de Outro Ano
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const novo: ValoresWhatsAppTemplate = {
                        id: makeId('tpl'),
                        titulo: `NOVO MODELO (${anoLetivo})`,
                        descricao: '',
                        conteudo: `🏫 *COLÉGIO IMPACTO • ANO LETIVO ${anoLetivo}*\n\nOlá, {{responsavel}}!\n`,
                      }
                      updateDraft(prev => ({ ...prev, templatesWhatsApp: [...prev.templatesWhatsApp, novo] }))
                      setActiveTemplateId(novo.id)
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: 'none', background: '#059669', color: '#ffffff', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}
                  >
                    <Plus size={14} /> Novo Modelo
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 310px) 1fr', gap: 16, alignItems: 'start' }}>
                {/* Lista lateral de modelos */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 500, overflowY: 'auto', paddingRight: 4 }}>
                  {draft.templatesWhatsApp.map((tpl, idx) => {
                    const isSel = activeTemplate?.id === tpl.id
                    return (
                      <div
                        key={tpl.id}
                        onClick={() => setActiveTemplateId(tpl.id)}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 12,
                          border: isSel ? '2px solid #059669' : '1px solid #e2e8f0',
                          background: isSel ? '#ecfdf5' : '#ffffff',
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 800, color: isSel ? '#065f46' : '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {tpl.titulo || '(Sem título)'}
                          </div>
                          {tpl.descricao && (
                            <div style={{ fontSize: 10, color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {tpl.descricao}
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 3, flexShrink: 0 }} onClick={e => e.stopPropagation()}>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => updateDraft(prev => ({ ...prev, templatesWhatsApp: moveArrayItem(prev.templatesWhatsApp, idx, -1) }))}
                            style={{ padding: 4, borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', cursor: idx === 0 ? 'not-allowed' : 'pointer', opacity: idx === 0 ? 0.35 : 1 }}
                          >
                            <ArrowUp size={11} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.templatesWhatsApp.length - 1}
                            onClick={() => updateDraft(prev => ({ ...prev, templatesWhatsApp: moveArrayItem(prev.templatesWhatsApp, idx, 1) }))}
                            style={{ padding: 4, borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', cursor: idx === draft.templatesWhatsApp.length - 1 ? 'not-allowed' : 'pointer', opacity: idx === draft.templatesWhatsApp.length - 1 ? 0.35 : 1 }}
                          >
                            <ArrowDown size={11} />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Editor do modelo selecionado */}
                {activeTemplate ? (
                  <div style={{ padding: 16, borderRadius: 14, border: '1px solid #cbd5e1', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 900, color: '#065f46', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Edit3 size={15} /> Editando Modelo
                      </span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => {
                            const dup: ValoresWhatsAppTemplate = {
                              ...deepClone(activeTemplate),
                              id: makeId('tpl'),
                              titulo: `${activeTemplate.titulo} (Cópia)`,
                            }
                            updateDraft(prev => ({ ...prev, templatesWhatsApp: [...prev.templatesWhatsApp, dup] }))
                            setActiveTemplateId(dup.id)
                          }}
                          style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#ffffff', color: '#2563eb', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          <Copy size={12} /> Duplicar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            updateDraft(prev => {
                              const next = prev.templatesWhatsApp.filter(x => x.id !== activeTemplate.id)
                              setActiveTemplateId(next[0]?.id || '')
                              return { ...prev, templatesWhatsApp: next }
                            })
                          }}
                          style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 8, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          <Trash2 size={12} /> Excluir
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div>
                        <label style={labelStyle}>Título do Modelo *</label>
                        <input
                          type="text"
                          value={activeTemplate.titulo}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              templatesWhatsApp: prev.templatesWhatsApp.map(t =>
                                t.id === activeTemplate.id ? { ...t, titulo: e.target.value } : t
                              ),
                            }))
                          }
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Descrição Curta (opcional)</label>
                        <input
                          type="text"
                          value={activeTemplate.descricao || ''}
                          onChange={e =>
                            updateDraft(prev => ({
                              ...prev,
                              templatesWhatsApp: prev.templatesWhatsApp.map(t =>
                                t.id === activeTemplate.id ? { ...t, descricao: e.target.value } : t
                              ),
                            }))
                          }
                          style={inputStyle}
                        />
                      </div>
                    </div>

                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                        <label style={{ ...labelStyle, marginBottom: 0 }}>Variáveis Dinâmicas (clique para inserir):</label>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {[
                            { tag: '{{ano}}', label: 'Ano' },
                            { tag: '{{aluno}}', label: 'Aluno' },
                            { tag: '{{responsavel}}', label: 'Responsável' },
                            { tag: '{{series}}', label: 'Séries' },
                            { tag: '{{mensalidade}}', label: 'Mensalidade' },
                            { tag: '{{matricula}}', label: 'Matrícula' },
                          ].map(v => (
                            <button
                              key={v.tag}
                              type="button"
                              onClick={() => insertPlaceholderInTemplate(v.tag)}
                              style={{
                                padding: '3px 8px',
                                borderRadius: 6,
                                border: '1px solid #a7f3d0',
                                background: '#ecfdf5',
                                color: '#047857',
                                fontSize: 10.5,
                                fontWeight: 800,
                                cursor: 'pointer',
                              }}
                            >
                              + {v.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <textarea
                        ref={templateTextareaRef}
                        rows={13}
                        value={activeTemplate.conteudo}
                        onChange={e =>
                          updateDraft(prev => ({
                            ...prev,
                            templatesWhatsApp: prev.templatesWhatsApp.map(t =>
                              t.id === activeTemplate.id ? { ...t, conteudo: e.target.value } : t
                            ),
                          }))
                        }
                        style={{
                          width: '100%',
                          padding: 12,
                          borderRadius: 12,
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          fontSize: 12,
                          color: '#0f172a',
                          fontFamily: 'monospace',
                          lineHeight: 1.5,
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <div style={{ padding: 30, textAlign: 'center', borderRadius: 14, border: '1.5px dashed #cbd5e1', color: '#64748b', fontSize: 13 }}>
                    Nenhum modelo de WhatsApp cadastrado para {anoLetivo}. Clique em "Novo Modelo" ou "Puxar Mensagens de Outro Ano".
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ══════════ 7. IDENTIDADE DA PROPOSTA ══════════ */}
          {subTab === 'proposta' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                <div>
                  <label style={labelStyle}>Nome da Instituição na Proposta</label>
                  <input
                    type="text"
                    value={draft.proposta.nomeInstituicao}
                    onChange={e =>
                      updateDraft(prev => ({
                        ...prev,
                        proposta: { ...prev.proposta, nomeInstituicao: e.target.value },
                      }))
                    }
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Subtítulo do Cabeçalho</label>
                  <input
                    type="text"
                    value={draft.proposta.subtituloProposta}
                    onChange={e =>
                      updateDraft(prev => ({
                        ...prev,
                        proposta: { ...prev.proposta, subtituloProposta: e.target.value },
                      }))
                    }
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Selo Oficial da Proposta</label>
                  <input
                    type="text"
                    value={draft.proposta.seloProposta}
                    onChange={e =>
                      updateDraft(prev => ({
                        ...prev,
                        proposta: { ...prev.proposta, seloProposta: e.target.value },
                      }))
                    }
                    style={inputStyle}
                  />
                </div>
              </div>

              <div>
                <label style={labelStyle}>Rodapé da Aba "Tabela de Matrículas"</label>
                <input
                  type="text"
                  value={draft.proposta.observacaoTabelaMatriculas}
                  onChange={e =>
                    updateDraft(prev => ({
                      ...prev,
                      proposta: { ...prev.proposta, observacaoTabelaMatriculas: e.target.value },
                    }))
                  }
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={labelStyle}>Rodapé da Aba "Grade de Mensalidades"</label>
                <input
                  type="text"
                  value={draft.proposta.observacaoGradeMensalidades}
                  onChange={e =>
                    updateDraft(prev => ({
                      ...prev,
                      proposta: { ...prev.proposta, observacaoGradeMensalidades: e.target.value },
                    }))
                  }
                  style={inputStyle}
                />
              </div>

              {String(anoLetivo) === '2027' && (
                <div style={{ paddingTop: 10, borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm('Restaurar todas as configurações de 2027 para os valores originais de fábrica?')) {
                        const def2027 = buildDefaultConfig2027(undefined, currentUserName)
                        setDraft(def2027)
                        setIsDirty(true)
                        showToast('🔄 Padrão original de 2027 carregado no rascunho. Clique em Salvar para aplicar.')
                      }
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#475569', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}
                  >
                    <RotateCcw size={14} /> Restaurar Padrão de Fábrica (2027)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Barra fixa inferior de salvar quando houver alterações */}
      {isDirty && (
        <div
          style={{
            position: 'sticky',
            bottom: 16,
            zIndex: 30,
            background: '#0f172a',
            color: '#ffffff',
            padding: '12px 20px',
            borderRadius: 16,
            boxShadow: '0 12px 30px rgba(15, 23, 42, 0.35)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <span style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={16} color="#fbbf24" />
            Você possui alterações não salvas para o Ano Letivo {anoLetivo}.
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={handleDiscard}
              style={{ padding: '8px 14px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: '#e2e8f0', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
            >
              Descartar
            </button>
            <button
              type="button"
              onClick={handleSave}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 18px', borderRadius: 9, border: 'none', background: '#10b981', color: '#ffffff', fontSize: 12, fontWeight: 900, cursor: 'pointer' }}
            >
              <CheckCircle2 size={15} />
              Salvar Alterações
            </button>
          </div>
        </div>
      )}

      {/* Modal Puxar de Outro Ano */}
      {renderCloneModal()}
    </div>
  )
}
