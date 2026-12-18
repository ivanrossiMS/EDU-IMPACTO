'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  FileSignature,
  Image as ImageIcon,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  type AtaAssinatura,
  type AtaCabecalhoConfig,
  type AtaCabecalhoPerfil,
  type AtaDisciplinaItem,
  type AtaGlobalConfig,
  type AtaGradeKeyConfig,
  type AtaRegraAprovacao,
  type AtaRodapeConfig,
  type AtaStatusOption,
  buildGradeKey,
  DEFAULT_ATA_GLOBAL_CONFIG,
  normalizeSubjectKey,
  normStr,
} from '@/lib/ataResultadosEngine'
import { IMPACTO_LOGO_DATA_URI } from '@/components/ui/impactoLogoBase64'

// Redimensiona preservando transparência PNG quando aplicável
async function resizeImagePreservingAlpha(
  file: File,
  maxWidth = 420,
  maxHeight = 260
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result || '')
      if (!dataUrl.startsWith('data:image/')) {
        resolve(dataUrl)
        return
      }
      const img = new Image()
      img.onload = () => {
        let w = img.width
        let h = img.height
        if (w > maxWidth || h > maxHeight) {
          const ratio = Math.min(maxWidth / w, maxHeight / h)
          w = Math.round(w * ratio)
          h = Math.round(h * ratio)
        }
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(dataUrl)
          return
        }
        ctx.drawImage(img, 0, 0, w, h)
        const isPng = file.type === 'image/png' || file.type === 'image/webp'
        resolve(canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.88))
      }
      img.onerror = () => resolve(dataUrl)
      img.src = dataUrl
    }
    reader.onerror = () => reject(new Error('Falha ao ler imagem'))
    reader.readAsDataURL(file)
  })
}

/* ── Native <dialog> Wrapper (Modern Web Guidance) ── */
function NativeDialog({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 860,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  maxWidth?: number
  children: React.ReactNode
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const titleId = useId()

  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg) return
    if (open && !dlg.open) {
      dlg.showModal()
    } else if (!open && dlg.open) {
      dlg.close()
    }
  }, [open])

  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg) return
    const handleClose = () => {
      dlg.returnValue = ''
      onClose()
    }
    dlg.addEventListener('close', handleClose)

    // Light-dismiss fallback para navegadores sem `closedby`
    let pressedOutside = false
    const isOutside = (e: PointerEvent) => {
      const r = dlg.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e)
    }
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dlg.close()
      }
      pressedOutside = false
    }
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      dlg.addEventListener('pointerdown', onPointerDown)
      dlg.addEventListener('pointerup', onPointerUp)
    }

    return () => {
      dlg.removeEventListener('close', handleClose)
      dlg.removeEventListener('pointerdown', onPointerDown)
      dlg.removeEventListener('pointerup', onPointerUp)
    }
  }, [onClose])

  if (!open) return null

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as any)}
      className="ata-native-dialog"
      style={{
        width: 'min(95vw, ' + maxWidth + 'px)',
        maxHeight: '90vh',
        border: 'none',
        borderRadius: 20,
        padding: 0,
        margin: 'auto',
        background: '#ffffff',
        color: '#0f172a',
        boxShadow: '0 25px 60px -15px rgba(15, 23, 42, 0.35)',
        overflow: 'hidden',
      }}
    >
      <style>{`
        .ata-native-dialog[open] {
          display: flex;
          flex-direction: column;
        }
        .ata-native-dialog:modal {
          overscroll-behavior: contain;
        }
        .ata-native-dialog::backdrop {
          background: rgba(15, 23, 42, 0.65);
          backdrop-filter: blur(5px);
          overflow: hidden;
          overscroll-behavior: contain;
        }
      `}</style>

      <div
        style={{
          padding: '18px 24px',
          background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
          color: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexShrink: 0,
        }}
      >
        <div>
          <h1
            id={titleId}
            style={{
              margin: 0,
              fontSize: 18,
              fontWeight: 800,
              color: '#ffffff',
              fontFamily: 'Outfit, sans-serif',
            }}
          >
            {title}
          </h1>
          {subtitle && (
            <p style={{ margin: '2px 0 0 0', fontSize: 12, color: 'rgba(255,255,255,0.78)' }}>
              {subtitle}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Fechar janela"
          style={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            border: 'none',
            background: 'rgba(255,255,255,0.14)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <X size={18} />
        </button>
      </div>

      <div style={{ padding: '20px 24px', overflowY: 'auto', flex: 1, minHeight: 0 }}>
        {children}
      </div>
    </dialog>
  )
}

/* ═══════════════════════════════════════════════════════════════════════════
   1. MODAL DE DISCIPLINAS POR SÉRIE / SEGMENTO (E OVERRIDE DE TURMA)
   ═══════════════════════════════════════════════════════════════════════════ */
export function AtaDisciplinasModal({
  open,
  onClose,
  globalConfig,
  cfgNiveisEnsino,
  cfgSeries,
  cfgDisciplinas,
  turmaAtual,
  disciplinasDetectadas = [],
  disciplinasAtuaisDaTurma = [],
  onSaveGlobalGrade,
  onSaveTurmaOverride,
  onClearTurmaOverride,
  hasTurmaOverride,
}: {
  open: boolean
  onClose: () => void
  globalConfig: AtaGlobalConfig
  cfgNiveisEnsino: any[]
  cfgSeries: any[]
  cfgDisciplinas: any[]
  turmaAtual?: any | null
  disciplinasDetectadas?: string[]
  disciplinasAtuaisDaTurma?: AtaDisciplinaItem[]
  onSaveGlobalGrade: (grade: AtaGradeKeyConfig) => Promise<void>
  onSaveTurmaOverride?: (disciplinas: AtaDisciplinaItem[]) => Promise<void>
  onClearTurmaOverride?: () => Promise<void>
  hasTurmaOverride?: boolean
}) {
  const segmentosOpts = useMemo(() => {
    const base = (cfgNiveisEnsino || []).map((n: any) => ({
      codigo: String(n.codigo || n.nome || ''),
      nome: String(n.nome || n.codigo || ''),
      id: String(n.id || ''),
    }))
    if (base.length > 0) return base
    return [
      { id: 'EI', codigo: 'EI', nome: 'Educação Infantil' },
      { id: 'EF1', codigo: 'EF1', nome: 'Ensino Fundamental I' },
      { id: 'EF2', codigo: 'EF2', nome: 'Ensino Fundamental II' },
      { id: 'EM', codigo: 'EM', nome: 'Ensino Médio' },
    ]
  }, [cfgNiveisEnsino])

  const [segmentoSel, setSegmentoSel] = useState<string>('')
  const [serieSel, setSerieSel] = useState<string>('__default__')
  const [escopoTurma, setEscopoTurma] = useState<boolean>(false)
  const [lista, setLista] = useState<AtaDisciplinaItem[]>([])
  const [novaDiscNome, setNovaDiscNome] = useState('')
  const [saving, setSaving] = useState(false)

  // Inicializa seleção com segmento/série da turma aberta (se houver)
  useEffect(() => {
    if (!open) return
    if (turmaAtual) {
      const segTurma = String(turmaAtual.segmento || turmaAtual.dados?.segmento || '').trim()
      const serieTurma = String(turmaAtual.serie || turmaAtual.dados?.serie || '').trim()
      const matchedSeg = segmentosOpts.find(
        (s) => normStr(s.nome) === normStr(segTurma) || normStr(s.codigo) === normStr(segTurma)
      )
      setSegmentoSel(matchedSeg?.nome || segTurma || segmentosOpts[0]?.nome || '')
      setSerieSel(serieTurma || '__default__')
      setEscopoTurma(Boolean(hasTurmaOverride))
    } else {
      setSegmentoSel(segmentosOpts[0]?.nome || '')
      setSerieSel('__default__')
      setEscopoTurma(false)
    }
  }, [open, turmaAtual, segmentosOpts, hasTurmaOverride])

  // Carrega a grade correspondente ao Segmento + Série selecionado (ou da turma)
  useEffect(() => {
    if (!open) return
    if (escopoTurma && turmaAtual) {
      setLista(
        (disciplinasAtuaisDaTurma || []).map((d, i) => ({ ...d, ordem: i }))
      )
      return
    }
    const key = buildGradeKey(segmentoSel, serieSel)
    const entries = Object.values(globalConfig.gradesPorSerieSegmento || {})
    const found =
      globalConfig.gradesPorSerieSegmento?.[key] ||
      entries.find(
        (g) =>
          normStr(g.segmento) === normStr(segmentoSel) &&
          normStr(g.serie) === normStr(serieSel)
      )
    if (found && Array.isArray(found.disciplinas)) {
      setLista([...found.disciplinas].sort((a, b) => a.ordem - b.ordem))
    } else if (
      turmaAtual &&
      normStr(serieSel) === normStr(turmaAtual.serie || turmaAtual.dados?.serie) &&
      disciplinasAtuaisDaTurma.length > 0
    ) {
      setLista(disciplinasAtuaisDaTurma.map((d, i) => ({ ...d, ordem: i })))
    } else {
      setLista([])
    }
  }, [open, segmentoSel, serieSel, escopoTurma, globalConfig.gradesPorSerieSegmento, turmaAtual, disciplinasAtuaisDaTurma])

  const seriesDoSegmento = useMemo(() => {
    const segObj = segmentosOpts.find((s) => normStr(s.nome) === normStr(segmentoSel) || normStr(s.codigo) === normStr(segmentoSel))
    const list = (cfgSeries || []).filter((sr: any) => {
      if (!segObj) return true
      return sr.nivelEnsinoId === segObj.id || normStr(sr.nivelEnsinoId) === normStr(segObj.codigo)
    })
    const names = Array.from(new Set(list.map((s: any) => String(s.nome || '').trim()).filter(Boolean)))
    if (turmaAtual) {
      const ts = String(turmaAtual.serie || turmaAtual.dados?.serie || '').trim()
      if (ts && !names.some((n) => normStr(n) === normStr(ts))) {
        names.unshift(ts)
      }
    }
    return names
  }, [cfgSeries, segmentosOpts, segmentoSel, turmaAtual])

  const addDisciplina = (nomeRaw: string, naoReprobatoria = false) => {
    const nome = nomeRaw.trim().toUpperCase()
    if (!nome) return
    if (lista.some((d) => normalizeSubjectKey(d.nome) === normalizeSubjectKey(nome))) return
    setLista((prev) => [
      ...prev,
      {
        id: `disc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        nome,
        naoReprobatoria: naoReprobatoria || normStr(nome).includes('principios sociologicos'),
        ordem: prev.length,
      },
    ])
  }

  const moveItem = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir
    if (nextIdx < 0 || nextIdx >= lista.length) return
    const copy = [...lista]
    const [item] = copy.splice(idx, 1)
    copy.splice(nextIdx, 0, item)
    setLista(copy.map((d, i) => ({ ...d, ordem: i })))
  }

  const handleImportarDetectadas = () => {
    if (disciplinasDetectadas.length === 0) return
    const next = [...lista]
    for (const rawNome of disciplinasDetectadas) {
      const nomeUp = rawNome.trim().toUpperCase()
      if (!nomeUp) continue
      if (!next.some((d) => normalizeSubjectKey(d.nome) === normalizeSubjectKey(nomeUp))) {
        next.push({
          id: `disc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          nome: nomeUp,
          naoReprobatoria: normStr(nomeUp).includes('principios sociologicos'),
          ordem: next.length,
        })
      }
    }
    setLista(next.map((d, i) => ({ ...d, ordem: i })))
  }

  const handleImportarPadraoErp = () => {
    const segObj = segmentosOpts.find((s) => normStr(s.nome) === normStr(segmentoSel) || normStr(s.codigo) === normStr(segmentoSel))
    const matching = (cfgDisciplinas || []).filter((d: any) => {
      if (d.situacao === 'inativa') return false
      if (!segObj || !Array.isArray(d.niveisEnsino) || d.niveisEnsino.length === 0) return true
      return d.niveisEnsino.some(
        (ne: string) => normStr(ne) === normStr(segObj.codigo) || normStr(ne) === normStr(segObj.nome)
      )
    })
    const next = [...lista]
    for (const d of matching) {
      const nomeUp = String(d.nome || '').trim().toUpperCase()
      if (!nomeUp) continue
      if (!next.some((x) => normalizeSubjectKey(x.nome) === normalizeSubjectKey(nomeUp))) {
        next.push({
          id: `disc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          nome: nomeUp,
          naoReprobatoria: normStr(nomeUp).includes('principios sociologicos'),
          ordem: next.length,
        })
      }
    }
    setLista(next.map((d, i) => ({ ...d, ordem: i })))
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const ordered = lista.map((d, i) => ({ ...d, ordem: i }))
      if (escopoTurma && onSaveTurmaOverride) {
        await onSaveTurmaOverride(ordered)
      } else {
        const key = buildGradeKey(segmentoSel, serieSel)
        await onSaveGlobalGrade({
          key,
          segmento: segmentoSel || 'Geral',
          serie: serieSel || '__default__',
          disciplinas: ordered,
        })
      }
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title="Disciplinas da Ata por Série e Segmento"
      subtitle="Defina a ordem exata das colunas, nomes alternativos e disciplinas não reprobatórias."
      maxWidth={880}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {turmaAtual && (
          <div
            style={{
              display: 'flex',
              gap: 8,
              padding: 6,
              borderRadius: 12,
              background: '#f1f5f9',
              border: '1px solid #e2e8f0',
            }}
          >
            <button
              type="button"
              onClick={() => setEscopoTurma(false)}
              style={{
                flex: 1,
                padding: '9px 12px',
                borderRadius: 8,
                border: 'none',
                background: !escopoTurma ? '#ffffff' : 'transparent',
                color: !escopoTurma ? '#1e3a8a' : '#64748b',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                boxShadow: !escopoTurma ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              Configurar por Série / Segmento (Padrão)
            </button>
            <button
              type="button"
              onClick={() => setEscopoTurma(true)}
              style={{
                flex: 1,
                padding: '9px 12px',
                borderRadius: 8,
                border: 'none',
                background: escopoTurma ? '#ffffff' : 'transparent',
                color: escopoTurma ? '#0f766e' : '#64748b',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                boxShadow: escopoTurma ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              Personalizar apenas para {turmaAtual.nome}
            </button>
          </div>
        )}

        {!escopoTurma && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 5 }}>
                Segmento / Nível de Ensino
              </label>
              <select
                className="form-input"
                value={segmentoSel}
                onChange={(e) => setSegmentoSel(e.target.value)}
                style={{ height: 40, borderRadius: 10 }}
              >
                {segmentosOpts.map((s) => (
                  <option key={s.id || s.codigo} value={s.nome}>
                    {s.nome} ({s.codigo})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 5 }}>
                Série / Ano Escolar
              </label>
              <select
                className="form-input"
                value={serieSel}
                onChange={(e) => setSerieSel(e.target.value)}
                style={{ height: 40, borderRadius: 10 }}
              >
                <option value="__default__">Padrão de todo o Segmento</option>
                {seriesDoSegmento.map((sr) => (
                  <option key={sr} value={sr}>
                    {sr}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Adicionar Disciplina */}
        <div
          style={{
            padding: 14,
            borderRadius: 12,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              className="form-input"
              placeholder="Digite o nome da disciplina (ex: MATEMÁTICA)"
              value={novaDiscNome}
              onChange={(e) => setNovaDiscNome(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addDisciplina(novaDiscNome)
                  setNovaDiscNome('')
                }
              }}
              style={{ flex: '1 1 240px', height: 38, borderRadius: 9 }}
            />
            <button
              type="button"
              onClick={() => {
                addDisciplina(novaDiscNome)
                setNovaDiscNome('')
              }}
              style={{
                height: 38,
                padding: '0 16px',
                borderRadius: 9,
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Plus size={15} /> Adicionar
            </button>
            {disciplinasDetectadas.length > 0 && (
              <button
                type="button"
                onClick={handleImportarDetectadas}
                style={{
                  height: 38,
                  padding: '0 14px',
                  borderRadius: 9,
                  border: '1px solid #99f6e4',
                  background: '#f0fdfa',
                  color: '#0f766e',
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Sparkles size={14} /> Importar dos Boletins ({disciplinasDetectadas.length})
              </button>
            )}
            <button
              type="button"
              onClick={handleImportarPadraoErp}
              style={{
                height: 38,
                padding: '0 14px',
                borderRadius: 9,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                fontWeight: 700,
                fontSize: 12.5,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <BookOpen size={14} /> Puxar do Cadastro ERP
            </button>
          </div>
        </div>

        {/* Lista ordenável */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#475569' }}>
              {lista.length} {lista.length === 1 ? 'disciplina configurada' : 'disciplinas configuradas'} (ordem da esquerda para direita na Ata)
            </span>
            {escopoTurma && hasTurmaOverride && onClearTurmaOverride && (
              <button
                type="button"
                onClick={async () => {
                  await onClearTurmaOverride()
                  setEscopoTurma(false)
                }}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#dc2626',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <RotateCcw size={13} /> Voltar ao padrão da Série/Segmento
              </button>
            )}
          </div>

          {lista.length === 0 ? (
            <div
              style={{
                padding: '28px 16px',
                textAlign: 'center',
                borderRadius: 12,
                border: '1px dashed #cbd5e1',
                color: '#64748b',
                fontSize: 13,
              }}
            >
              Nenhuma disciplina configurada para esta seleção. Use os botões acima para importar dos boletins/ERP ou adicione manualmente.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {lista.map((disc, idx) => (
                <div
                  key={disc.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: '1px solid #e2e8f0',
                    background: '#ffffff',
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 7,
                      background: '#eff6ff',
                      color: '#1d4ed8',
                      fontWeight: 800,
                      fontSize: 12,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {idx + 1}
                  </span>

                  <input
                    className="form-input"
                    value={disc.nome}
                    onChange={(e) => {
                      const val = e.target.value
                      setLista((prev) =>
                        prev.map((item) => (item.id === disc.id ? { ...item, nome: val } : item))
                      )
                    }}
                    placeholder="Nome na Ata"
                    style={{ flex: '1 1 200px', height: 34, fontSize: 12.5, fontWeight: 700 }}
                  />

                  <input
                    className="form-input"
                    value={(disc.aliases || []).join(', ')}
                    onChange={(e) => {
                      const aliases = e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)
                      setLista((prev) =>
                        prev.map((item) => (item.id === disc.id ? { ...item, aliases } : item))
                      )
                    }}
                    placeholder="Nomes alternativos no boletim (ex: Português, LP)"
                    title="Se no boletim o nome vier diferente, liste aqui separado por vírgula"
                    style={{ flex: '1 1 190px', height: 34, fontSize: 12 }}
                  />

                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      color: disc.naoReprobatoria ? '#b45309' : '#475569',
                      background: disc.naoReprobatoria ? '#fef3c7' : '#f8fafc',
                      border: `1px solid ${disc.naoReprobatoria ? '#fcd34d' : '#e2e8f0'}`,
                      padding: '5px 10px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                    title="Disciplinas não reprobatórias não entram na contagem de matérias abaixo da média para PP ou Reprovação"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(disc.naoReprobatoria)}
                      onChange={(e) => {
                        const checked = e.target.checked
                        setLista((prev) =>
                          prev.map((item) =>
                            item.id === disc.id ? { ...item, naoReprobatoria: checked } : item
                          )
                        )
                      }}
                    />
                    Não reprobatória
                  </label>

                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      onClick={() => moveItem(idx, -1)}
                      disabled={idx === 0}
                      aria-label="Mover para cima"
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 7,
                        border: '1px solid #e2e8f0',
                        background: '#fff',
                        cursor: idx === 0 ? 'not-allowed' : 'pointer',
                        opacity: idx === 0 ? 0.4 : 1,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveItem(idx, 1)}
                      disabled={idx === lista.length - 1}
                      aria-label="Mover para baixo"
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 7,
                        border: '1px solid #e2e8f0',
                        background: '#fff',
                        cursor: idx === lista.length - 1 ? 'not-allowed' : 'pointer',
                        opacity: idx === lista.length - 1 ? 0.4 : 1,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLista((prev) => prev.filter((item) => item.id !== disc.id))}
                      aria-label="Remover disciplina"
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 7,
                        border: '1px solid #fecaca',
                        background: '#fef2f2',
                        color: '#dc2626',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 12, borderTop: '1px solid #e2e8f0' }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              height: 40,
              padding: '0 18px',
              borderRadius: 10,
              border: '1px solid #cbd5e1',
              background: '#fff',
              color: '#334155',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            style={{
              height: 40,
              padding: '0 22px',
              borderRadius: 10,
              border: 'none',
              background: '#16a34a',
              color: '#fff',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Save size={15} /> {saving ? 'Salvando...' : escopoTurma ? 'Salvar nesta Turma' : 'Salvar na Série/Segmento'}
          </button>
        </div>
      </div>
    </NativeDialog>
  )
}

/* ═══════════════════════════════════════════════════════════════════════════
   2. MODAL DE CABEÇALHO, LOGO, TEXTOS E ASSINATURAS
   ═══════════════════════════════════════════════════════════════════════════ */
export function AtaCabecalhoRodapeModal({
  open,
  onClose,
  cabecalhoInicial,
  cabecalhosPerfisInicial,
  perfilAtivoId,
  cabecalhoIdOverride,
  cfgNiveisEnsino = [],
  rodapeInicial,
  assinaturasInicial,
  turmaNome,
  hasTurmaOverride,
  hasTurmaCabCustom,
  onSave,
  onResetTurmaOverride,
}: {
  open: boolean
  onClose: () => void
  cabecalhoInicial: AtaCabecalhoConfig
  cabecalhosPerfisInicial: AtaCabecalhoPerfil[]
  perfilAtivoId?: string
  cabecalhoIdOverride?: string | null
  cfgNiveisEnsino?: any[]
  rodapeInicial: AtaRodapeConfig
  assinaturasInicial: AtaAssinatura[]
  turmaNome?: string
  hasTurmaOverride?: boolean
  hasTurmaCabCustom?: boolean
  onSave: (payload: {
    cabecalho: AtaCabecalhoConfig
    cabecalhosPerfis: AtaCabecalhoPerfil[]
    rodape: AtaRodapeConfig
    assinaturas: AtaAssinatura[]
    escopo: 'global' | 'turma'
    selectedTurmaPerfilId?: string | null
    turmaCabPersonalizado?: boolean
  }) => Promise<void>
  onResetTurmaOverride?: () => Promise<void>
}) {
  const [tab, setTab] = useState<'cabecalho' | 'textos' | 'assinaturas'>('cabecalho')
  const [perfis, setPerfis] = useState<AtaCabecalhoPerfil[]>(cabecalhosPerfisInicial)
  const [activePerfilId, setActivePerfilId] = useState<string>(
    perfilAtivoId || cabecalhosPerfisInicial[0]?.id || 'cabecalho-padrao'
  )
  const [turmaCab, setTurmaCab] = useState<AtaCabecalhoConfig>(cabecalhoInicial)
  const [turmaPerfilId, setTurmaPerfilId] = useState<string>(cabecalhoIdOverride || '')
  const [turmaCabEdited, setTurmaCabEdited] = useState<boolean>(Boolean(hasTurmaCabCustom))
  const [rod, setRod] = useState<AtaRodapeConfig>(rodapeInicial)
  const [sigs, setSigs] = useState<AtaAssinatura[]>(assinaturasInicial)
  const [escopo, setEscopo] = useState<'global' | 'turma'>(turmaNome && hasTurmaOverride ? 'turma' : 'global')
  const [saving, setSaving] = useState(false)
  const logoInputRef = useRef<HTMLInputElement | null>(null)

  const segmentosOpts = useMemo(() => {
    const base = (cfgNiveisEnsino || [])
      .map((n: any) => ({
        codigo: String(n.codigo || n.nome || '').trim(),
        nome: String(n.nome || n.codigo || '').trim(),
      }))
      .filter((n) => n.codigo || n.nome)
    if (base.length > 0) return base
    return [
      { codigo: 'EI', nome: 'Educação Infantil' },
      { codigo: 'EF1', nome: 'Ensino Fundamental I' },
      { codigo: 'EF2', nome: 'Ensino Fundamental II' },
      { codigo: 'EM', nome: 'Ensino Médio' },
      { codigo: 'EJA', nome: 'EJA' },
    ]
  }, [cfgNiveisEnsino])

  useEffect(() => {
    if (!open) return
    const clonedPerfis =
      cabecalhosPerfisInicial && cabecalhosPerfisInicial.length > 0
        ? cabecalhosPerfisInicial.map((p) => ({
            ...p,
            segmentos: [...(p.segmentos || [])],
            cabecalho: {
              ...p.cabecalho,
              linhasAtos: [...(p.cabecalho?.linhasAtos || [])],
            },
          }))
        : [
            {
              id: 'cabecalho-padrao',
              nomePerfil: 'Padrão da Escola',
              segmentos: [],
              isDefault: true,
              cabecalho: cabecalhoInicial,
            },
          ]
    setPerfis(clonedPerfis)
    const initialId =
      clonedPerfis.find((p) => p.id === perfilAtivoId)?.id ||
      clonedPerfis.find((p) => p.isDefault)?.id ||
      clonedPerfis[0].id
    setActivePerfilId(initialId)
    setTurmaCab(cabecalhoInicial)
    setTurmaPerfilId(cabecalhoIdOverride || '')
    setTurmaCabEdited(Boolean(hasTurmaCabCustom))
    setRod(rodapeInicial)
    setSigs(assinaturasInicial)
    setEscopo(turmaNome && hasTurmaOverride ? 'turma' : 'global')
  }, [
    open,
    cabecalhoInicial,
    cabecalhosPerfisInicial,
    perfilAtivoId,
    cabecalhoIdOverride,
    rodapeInicial,
    assinaturasInicial,
    turmaNome,
    hasTurmaOverride,
    hasTurmaCabCustom,
  ])

  const activePerfil = useMemo(
    () => perfis.find((p) => p.id === activePerfilId) || perfis[0],
    [perfis, activePerfilId]
  )

  const cab: AtaCabecalhoConfig =
    escopo === 'turma' ? turmaCab : activePerfil?.cabecalho || cabecalhoInicial

  const setCab = (updater: (prev: AtaCabecalhoConfig) => AtaCabecalhoConfig) => {
    if (escopo === 'turma') {
      setTurmaCab((prev) => updater(prev))
      setTurmaCabEdited(true)
      return
    }
    setPerfis((prev) =>
      prev.map((p) => (p.id === activePerfil?.id ? { ...p, cabecalho: updater(p.cabecalho) } : p))
    )
  }

  const handleAddPerfil = () => {
    const baseCab = activePerfil?.cabecalho || cabecalhoInicial
    const novoId = `cab-${Date.now()}`
    const novo: AtaCabecalhoPerfil = {
      id: novoId,
      nomePerfil: `Cabeçalho ${perfis.length + 1}`,
      segmentos: [],
      isDefault: false,
      cabecalho: {
        ...baseCab,
        linhasAtos: [...(baseCab.linhasAtos || [])],
      },
    }
    setPerfis((prev) => [...prev, novo])
    setActivePerfilId(novoId)
  }

  const handleDuplicatePerfil = () => {
    if (!activePerfil) return
    const novoId = `cab-${Date.now()}`
    const novo: AtaCabecalhoPerfil = {
      id: novoId,
      nomePerfil: `${activePerfil.nomePerfil} (Cópia)`,
      segmentos: [],
      isDefault: false,
      cabecalho: {
        ...activePerfil.cabecalho,
        linhasAtos: [...(activePerfil.cabecalho?.linhasAtos || [])],
      },
    }
    setPerfis((prev) => [...prev, novo])
    setActivePerfilId(novoId)
  }

  const handleDeletePerfil = (id: string) => {
    if (perfis.length <= 1) return
    setPerfis((prev) => {
      const remaining = prev.filter((p) => p.id !== id)
      if (!remaining.some((p) => p.isDefault) && remaining[0]) {
        remaining[0] = { ...remaining[0], isDefault: true }
      }
      if (activePerfilId === id && remaining[0]) {
        setActivePerfilId(remaining[0].id)
      }
      return remaining
    })
  }

  const handleSetDefaultPerfil = (id: string) => {
    setPerfis((prev) => prev.map((p) => ({ ...p, isDefault: p.id === id })))
  }

  const handleToggleSegmentoPerfil = (segCodigoOrNome: string, segAltNome?: string) => {
    if (!activePerfil) return
    const targetNorm = normStr(segCodigoOrNome)
    const altNorm = normStr(segAltNome || '')
    setPerfis((prev) =>
      prev.map((p) => {
        const currentSegs = p.segmentos || []
        const hasSeg = currentSegs.some(
          (s) => normStr(s) === targetNorm || (altNorm && normStr(s) === altNorm)
        )
        if (p.id === activePerfil.id) {
          if (hasSeg) {
            return {
              ...p,
              segmentos: currentSegs.filter(
                (s) => normStr(s) !== targetNorm && (!altNorm || normStr(s) !== altNorm)
              ),
            }
          }
          return {
            ...p,
            segmentos: [...currentSegs, segCodigoOrNome],
          }
        }
        // Garante que o mesmo segmento não fique ambíguo em dois cabeçalhos
        return {
          ...p,
          segmentos: currentSegs.filter(
            (s) => normStr(s) !== targetNorm && (!altNorm || normStr(s) !== altNorm)
          ),
        }
      })
    )
  }

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const dataUrl = await resizeImagePreservingAlpha(file, 450, 260)
    setCab((prev) => ({ ...prev, logoDataUrl: dataUrl }))
    e.target.value = ''
  }

  const handleUploadSigImg = async (sigId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const dataUrl = await resizeImagePreservingAlpha(file, 420, 180)
    setSigs((prev) =>
      prev.map((s) => (s.id === sigId ? { ...s, imagemDataUrl: dataUrl } : s))
    )
    e.target.value = ''
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const defaultCab = (perfis.find((p) => p.isDefault) || perfis[0])?.cabecalho || cab
      await onSave({
        cabecalho: escopo === 'turma' ? turmaCab : defaultCab,
        cabecalhosPerfis: perfis,
        rodape: rod,
        assinaturas: sigs,
        escopo,
        selectedTurmaPerfilId: escopo === 'turma' ? turmaPerfilId || null : undefined,
        turmaCabPersonalizado: escopo === 'turma' ? turmaCabEdited : undefined,
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title="Personalizar Cabeçalho, Logo, Textos e Assinaturas"
      subtitle="Cadastre múltiplos modelos de cabeçalho por segmento (ex: EF e EM) ou personalize apenas esta turma."
      maxWidth={900}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {turmaNome && (
          <div style={{ display: 'flex', gap: 8, padding: 6, borderRadius: 12, background: '#f1f5f9', border: '1px solid #e2e8f0' }}>
            <button
              type="button"
              onClick={() => setEscopo('global')}
              style={{
                flex: 1,
                padding: '8px 12px',
                borderRadius: 8,
                border: 'none',
                background: escopo === 'global' ? '#fff' : 'transparent',
                color: escopo === 'global' ? '#1e3a8a' : '#64748b',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              Modelos por Segmento / Padrão da Escola
            </button>
            <button
              type="button"
              onClick={() => setEscopo('turma')}
              style={{
                flex: 1,
                padding: '8px 12px',
                borderRadius: 8,
                border: 'none',
                background: escopo === 'turma' ? '#fff' : 'transparent',
                color: escopo === 'turma' ? '#0f766e' : '#64748b',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              Aplicar apenas nesta Turma ({turmaNome})
            </button>
          </div>
        )}

        {/* Tabs */}
        <div role="tablist" style={{ display: 'flex', gap: 6, borderBottom: '1px solid #e2e8f0' }}>
          {[
            { id: 'cabecalho', label: 'Cabeçalhos e Logo', icon: ImageIcon },
            { id: 'textos', label: 'Textos (Abertura e Rodapé)', icon: Layers },
            { id: 'assinaturas', label: `Assinaturas (${sigs.length})`, icon: FileSignature },
          ].map((t) => {
            const Icon = t.icon
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id as any)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '10px 14px',
                  border: 'none',
                  background: 'transparent',
                  borderBottom: `3px solid ${active ? '#2563eb' : 'transparent'}`,
                  color: active ? '#1d4ed8' : '#64748b',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                <Icon size={15} />
                {t.label}
              </button>
            )
          })}
        </div>

        {/* ABA 1: CABEÇALHO E LOGO */}
        {tab === 'cabecalho' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {escopo === 'global' ? (
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#1e3a8a' }}>
                      Modelos de Cabeçalho ({perfis.length})
                    </div>
                    <div style={{ fontSize: 11.5, color: '#475569' }}>
                      Crie quantos cabeçalhos quiser (ex: EF e Ensino Médio) e vincule cada um aos segmentos correspondentes.
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={handleAddPerfil}
                      style={{
                        padding: '6px 11px',
                        borderRadius: 8,
                        border: 'none',
                        background: '#2563eb',
                        color: '#fff',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <Plus size={13} /> Novo Cabeçalho
                    </button>
                    <button
                      type="button"
                      onClick={handleDuplicatePerfil}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 8,
                        border: '1px solid #93c5fd',
                        background: '#fff',
                        color: '#1d4ed8',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Copy size={12} /> Duplicar
                    </button>
                  </div>
                </div>

                {/* Lista de perfis */}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {perfis.map((p) => {
                    const isSel = p.id === activePerfil?.id
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setActivePerfilId(p.id)}
                        style={{
                          padding: '8px 12px',
                          borderRadius: 10,
                          border: isSel ? '2px solid #2563eb' : '1px solid #cbd5e1',
                          background: isSel ? '#ffffff' : '#f8fafc',
                          color: isSel ? '#1e3a8a' : '#334155',
                          textAlign: 'left',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                          minWidth: 165,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 12.5 }}>
                          <span>{p.nomePerfil || 'Sem nome'}</span>
                          {p.isDefault && (
                            <span style={{ fontSize: 9.5, padding: '1px 6px', borderRadius: 999, background: '#dcfce7', color: '#166534', fontWeight: 800 }}>
                              Padrão
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 10.5, color: '#64748b', fontWeight: 600 }}>
                          {p.segmentos?.length
                            ? `Segmentos: ${p.segmentos.join(', ')}`
                            : 'Sem segmento específico'}
                        </div>
                      </button>
                    )
                  })}
                </div>

                {activePerfil && (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: '#ffffff',
                      border: '1px solid #dbeafe',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                      <div style={{ flex: 1, minWidth: 220 }}>
                        <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
                          Nome de Identificação do Cabeçalho
                        </label>
                        <input
                          className="form-input"
                          value={activePerfil.nomePerfil}
                          onChange={(e) => {
                            const val = e.target.value
                            setPerfis((prev) =>
                              prev.map((p) => (p.id === activePerfil.id ? { ...p, nomePerfil: val } : p))
                            )
                          }}
                          placeholder="Ex: Colégio Impacto — Ensino Médio"
                          style={{ height: 36, fontSize: 13 }}
                        />
                      </div>

                      {!activePerfil.isDefault && (
                        <button
                          type="button"
                          onClick={() => handleSetDefaultPerfil(activePerfil.id)}
                          style={{
                            height: 36,
                            padding: '0 12px',
                            borderRadius: 8,
                            border: '1px solid #fde68a',
                            background: '#fffbeb',
                            color: '#b45309',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <Star size={13} /> Definir como Padrão
                        </button>
                      )}

                      {perfis.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeletePerfil(activePerfil.id)}
                          style={{
                            height: 36,
                            padding: '0 12px',
                            borderRadius: 8,
                            border: '1px solid #fecaca',
                            background: '#fef2f2',
                            color: '#dc2626',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <Trash2 size={13} /> Excluir
                        </button>
                      )}
                    </div>

                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 6 }}>
                        Aplicar automaticamente para os Segmentos:
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {segmentosOpts.map((seg) => {
                          const selected = (activePerfil.segmentos || []).some(
                            (s) => normStr(s) === normStr(seg.codigo) || normStr(s) === normStr(seg.nome)
                          )
                          return (
                            <button
                              key={`${seg.codigo}-${seg.nome}`}
                              type="button"
                              onClick={() => handleToggleSegmentoPerfil(seg.codigo || seg.nome, seg.nome)}
                              style={{
                                padding: '5px 10px',
                                borderRadius: 999,
                                border: selected ? '1px solid #2563eb' : '1px solid #cbd5e1',
                                background: selected ? '#2563eb' : '#f8fafc',
                                color: selected ? '#fff' : '#334155',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                              }}
                            >
                              {selected && <Check size={12} />}
                              {seg.codigo && seg.nome && seg.codigo !== seg.nome
                                ? `${seg.codigo} · ${seg.nome}`
                                : seg.nome || seg.codigo}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: '#f0fdfa',
                  border: '1px solid #99f6e4',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 800, color: '#0f766e' }}>
                      Escolher modelo de cabeçalho para {turmaNome}
                    </div>
                    <div style={{ fontSize: 11.5, color: '#475569' }}>
                      Selecione um cabeçalho cadastrado ou edite os campos abaixo apenas para esta turma.
                    </div>
                  </div>
                  <select
                    className="form-input"
                    value={turmaPerfilId}
                    onChange={(e) => {
                      const id = e.target.value
                      setTurmaPerfilId(id)
                      setTurmaCabEdited(false)
                      const found = perfis.find((p) => p.id === id)
                      if (found) {
                        setTurmaCab({
                          ...found.cabecalho,
                          linhasAtos: [...(found.cabecalho?.linhasAtos || [])],
                        })
                      }
                    }}
                    style={{ height: 36, minWidth: 260, fontSize: 12.5, fontWeight: 700 }}
                  >
                    <option value="">Automático pelo Segmento</option>
                    {perfis.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nomePerfil}
                        {p.segmentos?.length ? ` (${p.segmentos.join(', ')})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                {turmaCabEdited && (
                  <div style={{ fontSize: 11, color: '#0f766e', fontWeight: 700 }}>
                    Editando detalhes exclusivos para esta turma (sobrepõe o modelo selecionado).
                  </div>
                )}
              </div>
            )}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                padding: 14,
                borderRadius: 12,
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                flexWrap: 'wrap',
              }}
            >
              <div
                onClick={() => logoInputRef.current?.click()}
                style={{
                  width: 96,
                  height: 82,
                  borderRadius: 10,
                  border: '2px dashed #cbd5e1',
                  background: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  cursor: 'pointer',
                }}
              >
                {cab.logoDataUrl ? (
                  <img src={cab.logoDataUrl} alt="Logo" style={{ maxWidth: '90%', maxHeight: '90%', objectFit: 'contain' }} />
                ) : (
                  <Upload size={22} color="#94a3b8" />
                )}
              </div>
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, color: '#0f172a', marginBottom: 4 }}>
                  Logo do Cabeçalho
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  >
                    <Upload size={13} /> Enviar Logo
                  </button>
                  <button
                    type="button"
                    onClick={() => setCab((p) => ({ ...p, logoDataUrl: IMPACTO_LOGO_DATA_URI }))}
                    style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                  >
                    Restaurar Logo Padrão
                  </button>
                  {cab.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setCab((p) => ({ ...p, logoDataUrl: null }))}
                      style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                    >
                      Remover
                    </button>
                  )}
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: '#475569', fontWeight: 600 }}>
                  Altura do logo: {cab.logoHeightPx || 72}px
                  <input
                    type="range"
                    min={44}
                    max={115}
                    value={cab.logoHeightPx || 72}
                    onChange={(e) => setCab((p) => ({ ...p, logoHeightPx: Number(e.target.value) }))}
                  />
                </label>
                <input ref={logoInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleUploadLogo} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
                  Nome da Instituição (Linha 1)
                </label>
                <input
                  className="form-input"
                  value={cab.nomeEscola}
                  onChange={(e) => setCab((p) => ({ ...p, nomeEscola: e.target.value }))}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
                  Endereço / Cidade-UF
                </label>
                <input
                  className="form-input"
                  value={cab.endereco}
                  onChange={(e) => setCab((p) => ({ ...p, endereco: e.target.value }))}
                />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                  Linhas de Atos Legais / Autorização
                </label>
                <button
                  type="button"
                  onClick={() => setCab((p) => ({ ...p, linhasAtos: [...(p.linhasAtos || []), ''] }))}
                  style={{ border: 'none', background: '#eff6ff', color: '#1d4ed8', padding: '4px 10px', borderRadius: 7, fontSize: 11.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  <Plus size={12} /> Adicionar linha
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(cab.linhasAtos || []).map((linha, idx) => (
                  <div key={idx} style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="form-input"
                      value={linha}
                      onChange={(e) => {
                        const val = e.target.value
                        setCab((p) => ({
                          ...p,
                          linhasAtos: p.linhasAtos.map((l, i) => (i === idx ? val : l)),
                        }))
                      }}
                      placeholder="Ex: Criação: Ata nº 01, de 11 de agosto de 1994."
                      style={{ flex: 1, height: 36, fontSize: 12.5 }}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCab((p) => ({
                          ...p,
                          linhasAtos: p.linhasAtos.filter((_, i) => i !== idx),
                        }))
                      }
                      style={{ width: 34, height: 36, borderRadius: 8, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
                  Título Central
                </label>
                <input
                  className="form-input"
                  value={cab.titulo}
                  onChange={(e) => setCab((p) => ({ ...p, titulo: e.target.value }))}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
                  Subtítulo (use {'{ano}'} para ano dinâmico)
                </label>
                <input
                  className="form-input"
                  value={cab.subtituloTemplate}
                  onChange={(e) => setCab((p) => ({ ...p, subtituloTemplate: e.target.value }))}
                />
              </div>
            </div>
          </div>
        )}

        {/* ABA 2: TEXTOS DE ABERTURA E RODAPÉ */}
        {tab === 'textos' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ padding: 12, borderRadius: 10, background: '#eff6ff', border: '1px solid #bfdbfe', fontSize: 12, color: '#1e40af' }}>
              <strong>Variáveis disponíveis:</strong>{' '}
              <code>{'{data_extenso}'}</code>, <code>{'{serie}'}</code>, <code>{'{segmento}'}</code>,{' '}
              <code>{'{turno}'}</code>, <code>{'{turma}'}</code>, <code>{'{ano}'}</code>,{' '}
              <code>{'{data_hoje}'}</code>, <code>{'{assinatura_1_nome}'}</code>, <code>{'{assinatura_2_nome}'}</code>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
                Texto de Abertura (acima da tabela)
              </label>
              <textarea
                className="form-input"
                rows={3}
                value={cab.textoAberturaTemplate}
                onChange={(e) => setCab((p) => ({ ...p, textoAberturaTemplate: e.target.value }))}
                style={{ padding: 10, fontSize: 13, lineHeight: 1.5, resize: 'vertical' }}
              />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <label style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                  Nota / Observação logo abaixo da tabela
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={rod.mostrarNotaTabela}
                    onChange={(e) => setRod((p) => ({ ...p, mostrarNotaTabela: e.target.checked }))}
                  />
                  Exibir na Ata
                </label>
              </div>
              <textarea
                className="form-input"
                rows={2}
                value={rod.notaTabela}
                onChange={(e) => setRod((p) => ({ ...p, notaTabela: e.target.value }))}
                placeholder="Ex: O componente curricular Princípios Sociológicos de Convivência é de caráter não reprobatório..."
                style={{ padding: 10, fontSize: 13, lineHeight: 1.5, resize: 'vertical' }}
              />
            </div>

            {[
              {
                keyToggle: 'mostrarNotaPP' as const,
                keyText: 'notaPP' as const,
                label: 'Observação de Aprovado com P.P (Art. 59)',
                defaultText: DEFAULT_ATA_GLOBAL_CONFIG.rodape.notaPP || '',
              },
              {
                keyToggle: 'mostrarNotaProgressao' as const,
                keyText: 'notaProgressao' as const,
                label: 'Observação de Progressão Continuada (Art. 59)',
                defaultText: DEFAULT_ATA_GLOBAL_CONFIG.rodape.notaProgressao || '',
              },
            ].map((obs) => {
              const checked = Boolean(rod[obs.keyToggle])
              const currentText = rod[obs.keyText] ?? obs.defaultText
              return (
                <div key={obs.keyText}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                      {obs.label}
                    </label>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                      {currentText !== obs.defaultText && (
                        <button
                          type="button"
                          onClick={() =>
                            setRod((p) => ({
                              ...p,
                              [obs.keyText]: obs.defaultText,
                            }))
                          }
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: '#2563eb',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                            padding: 0,
                          }}
                        >
                          Restaurar texto padrão
                        </button>
                      )}
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setRod((p) => ({
                              ...p,
                              [obs.keyToggle]: e.target.checked,
                              [obs.keyText]:
                                e.target.checked && !String(p[obs.keyText] ?? '').trim()
                                  ? obs.defaultText
                                  : p[obs.keyText],
                            }))
                          }
                        />
                        Exibir na Ata
                      </label>
                    </div>
                  </div>
                  <textarea
                    className="form-input"
                    rows={2}
                    value={currentText}
                    onChange={(e) => setRod((p) => ({ ...p, [obs.keyText]: e.target.value }))}
                    placeholder={obs.defaultText}
                    style={{
                      padding: 10,
                      fontSize: 13,
                      lineHeight: 1.5,
                      resize: 'vertical',
                      opacity: checked ? 1 : 0.72,
                    }}
                  />
                </div>
              )
            })}

            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
                Texto de Encerramento (abaixo da tabela)
              </label>
              <textarea
                className="form-input"
                rows={3}
                value={rod.textoEncerramento}
                onChange={(e) => setRod((p) => ({ ...p, textoEncerramento: e.target.value }))}
                style={{ padding: 10, fontSize: 13, lineHeight: 1.5, resize: 'vertical' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
                Local e Data (use {'{data_hoje}'} ou digite uma data fixa)
              </label>
              <input
                className="form-input"
                value={rod.localData}
                onChange={(e) => setRod((p) => ({ ...p, localData: e.target.value }))}
                placeholder="Campo Grande-MS, {data_hoje}"
              />
            </div>
          </div>
        )}

        {/* ABA 3: ASSINATURAS */}
        {tab === 'assinaturas' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12.5, color: '#64748b' }}>
                Configure as assinaturas exibidas ao final da Ata (pode incluir imagem da rubrica/assinatura).
              </span>
              <button
                type="button"
                onClick={() =>
                  setSigs((p) => [
                    ...p,
                    { id: `sig-${Date.now()}`, nome: '', cargo: '', portaria: '', imagemDataUrl: null },
                  ])
                }
                style={{
                  padding: '7px 14px',
                  borderRadius: 9,
                  border: 'none',
                  background: '#2563eb',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Plus size={14} /> Nova Assinatura
              </button>
            </div>

            {sigs.map((sig, idx) => (
              <div
                key={sig.id}
                style={{
                  padding: 14,
                  borderRadius: 12,
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 800, fontSize: 12.5, color: '#1e3a8a' }}>
                    Assinatura #{idx + 1}
                  </span>
                  {sigs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSigs((p) => p.filter((s) => s.id !== sig.id))}
                      style={{ border: 'none', background: 'transparent', color: '#dc2626', fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      <Trash2 size={13} /> Remover
                    </button>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr 1.2fr', gap: 10 }}>
                  <input
                    className="form-input"
                    placeholder="Nome completo"
                    value={sig.nome}
                    onChange={(e) =>
                      setSigs((p) => p.map((s) => (s.id === sig.id ? { ...s, nome: e.target.value } : s)))
                    }
                  />
                  <input
                    className="form-input"
                    placeholder="Cargo (ex: Secretária)"
                    value={sig.cargo}
                    onChange={(e) =>
                      setSigs((p) => p.map((s) => (s.id === sig.id ? { ...s, cargo: e.target.value } : s)))
                    }
                  />
                  <input
                    className="form-input"
                    placeholder="Portaria (ex: Portaria 005/2021)"
                    value={sig.portaria || ''}
                    onChange={(e) =>
                      setSigs((p) => p.map((s) => (s.id === sig.id ? { ...s, portaria: e.target.value } : s)))
                    }
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <label
                    style={{
                      padding: '6px 12px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      background: '#fff',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <Upload size={13} /> {sig.imagemDataUrl ? 'Trocar imagem da assinatura' : 'Anexar imagem da assinatura (opcional)'}
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => handleUploadSigImg(sig.id, e)}
                    />
                  </label>
                  {sig.imagemDataUrl && (
                    <>
                      <img src={sig.imagemDataUrl} alt="Assinatura" style={{ height: 32, border: '1px solid #e2e8f0', borderRadius: 6, background: '#fff', padding: '2px 6px' }} />
                      <button
                        type="button"
                        onClick={() =>
                          setSigs((p) =>
                            p.map((s) => (s.id === sig.id ? { ...s, imagemDataUrl: null } : s))
                          )
                        }
                        style={{ border: 'none', background: 'transparent', color: '#dc2626', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                      >
                        Remover imagem
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingTop: 12, borderTop: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
          <div>
            {turmaNome && hasTurmaOverride && onResetTurmaOverride && (
              <button
                type="button"
                onClick={async () => {
                  await onResetTurmaOverride()
                  onClose()
                }}
                style={{ border: 'none', background: 'transparent', color: '#dc2626', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <RotateCcw size={14} /> Restaurar cabeçalho automático e padrão da escola nesta turma
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              onClick={onClose}
              style={{ height: 40, padding: '0 18px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              style={{ height: 40, padding: '0 22px', borderRadius: 10, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Save size={15} /> {saving ? 'Salvando...' : escopo === 'turma' ? 'Salvar nesta Turma' : 'Salvar Modelos & Padrão'}
            </button>
          </div>
        </div>
      </div>
    </NativeDialog>
  )
}

/* ═══════════════════════════════════════════════════════════════════════════
   3. MODAL DE STATUS DE RESULTADO FINAL (CRIAR NOVOS + EDITAR)
   ═══════════════════════════════════════════════════════════════════════════ */
const PRESET_COLORS = [
  { name: 'Verde', bg: '#dcfce7', text: '#166534', border: '#86efac' },
  { name: 'Azul', bg: '#e0f2fe', text: '#0369a1', border: '#7dd3fc' },
  { name: 'Vermelho', bg: '#fee2e2', text: '#b91c1c', border: '#fca5a5' },
  { name: 'Âmbar', bg: '#fef3c7', text: '#92400e', border: '#fcd34d' },
  { name: 'Índigo', bg: '#e0e7ff', text: '#3730a3', border: '#a5b4fc' },
  { name: 'Laranja', bg: '#ffedd5', text: '#9a3412', border: '#fdba74' },
  { name: 'Cinza', bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' },
]

export function AtaStatusModal({
  open,
  onClose,
  statusOptions,
  onSave,
}: {
  open: boolean
  onClose: () => void
  statusOptions: AtaStatusOption[]
  onSave: (next: AtaStatusOption[]) => Promise<void>
}) {
  const [list, setList] = useState<AtaStatusOption[]>(statusOptions)
  const [novoLabel, setNovoLabel] = useState('')
  const [novoColorIdx, setNovoColorIdx] = useState(4)
  const [novoOcultarNotas, setNovoOcultarNotas] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) setList(statusOptions)
  }, [open, statusOptions])

  const handleAdd = () => {
    const label = novoLabel.trim()
    if (!label) return
    if (list.some((s) => normStr(s.label) === normStr(label))) return
    const c = PRESET_COLORS[novoColorIdx] || PRESET_COLORS[4]
    setList((prev) => [
      ...prev,
      {
        id: `st-${Date.now()}`,
        label,
        tipo: 'custom',
        corBg: c.bg,
        corTexto: c.text,
        corBorda: c.border,
        ocultarNotas: novoOcultarNotas,
      },
    ])
    setNovoLabel('')
    setNovoOcultarNotas(false)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await onSave(list)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title="Opções de Resultado Final"
      subtitle="Personalize os rótulos padrão (Aprovado, Apr. c/ PP, Reprovado, Remanejado, Transferido) e crie novos status."
      maxWidth={760}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Criar novo status */}
        <div style={{ padding: 14, borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Tag size={14} color="#2563eb" /> Criar Novo Status de Resultado Final
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              className="form-input"
              placeholder="Ex: Aprovado(a) Cons. Classe, Evadido(a)..."
              value={novoLabel}
              onChange={(e) => setNovoLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleAdd()
                }
              }}
              style={{ flex: '1 1 220px', height: 38 }}
            />
            <select
              className="form-input"
              value={novoColorIdx}
              onChange={(e) => setNovoColorIdx(Number(e.target.value))}
              style={{ width: 120, height: 38 }}
            >
              {PRESET_COLORS.map((c, idx) => (
                <option key={c.name} value={idx}>
                  Cor: {c.name}
                </option>
              ))}
            </select>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={novoOcultarNotas}
                onChange={(e) => setNovoOcultarNotas(e.target.checked)}
              />
              Ocultar notas (—)
            </label>
            <button
              type="button"
              onClick={handleAdd}
              style={{ height: 38, padding: '0 16px', borderRadius: 9, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Plus size={14} /> Criar
            </button>
          </div>
        </div>

        {/* Lista */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {list.map((st) => (
            <div
              key={st.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 12,
                border: '1px solid #e2e8f0',
                background: '#ffffff',
                flexWrap: 'wrap',
              }}
            >
              <span
                style={{
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: st.corBg,
                  color: st.corTexto,
                  border: `1px solid ${st.corBorda}`,
                  fontSize: 11.5,
                  fontWeight: 800,
                  minWidth: 110,
                  textAlign: 'center',
                }}
              >
                {st.label}
              </span>

              <input
                className="form-input"
                value={st.label}
                onChange={(e) => {
                  const v = e.target.value
                  setList((prev) => prev.map((item) => (item.id === st.id ? { ...item, label: v } : item)))
                }}
                style={{ flex: '1 1 180px', height: 34, fontSize: 13, fontWeight: 600 }}
              />

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: '#475569', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={st.ocultarNotas}
                  onChange={(e) => {
                    const checked = e.target.checked
                    setList((prev) =>
                      prev.map((item) => (item.id === st.id ? { ...item, ocultarNotas: checked } : item))
                    )
                  }}
                />
                Ocultar notas (—)
              </label>

              {st.isSystem ? (
                <span style={{ fontSize: 11, fontWeight: 700, color: '#64748b', background: '#f1f5f9', padding: '3px 8px', borderRadius: 6 }}>
                  Regra Auto ({st.tipo})
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setList((prev) => prev.filter((item) => item.id !== st.id))}
                  style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 12, borderTop: '1px solid #e2e8f0' }}>
          <button
            type="button"
            onClick={onClose}
            style={{ height: 40, padding: '0 18px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            style={{ height: 40, padding: '0 22px', borderRadius: 10, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Save size={15} /> {saving ? 'Salvando...' : 'Salvar Status'}
          </button>
        </div>
      </div>
    </NativeDialog>
  )
}

/* ═══════════════════════════════════════════════════════════════════════════
   4. MODAL DE REGRAS DE APROVAÇÃO E FORMATAÇÃO
   ═══════════════════════════════════════════════════════════════════════════ */
export function AtaRegrasModal({
  open,
  onClose,
  regraInicial,
  orientacaoInicial,
  fonteInicial,
  onSave,
}: {
  open: boolean
  onClose: () => void
  regraInicial: AtaRegraAprovacao
  orientacaoInicial: 'portrait' | 'landscape'
  fonteInicial: number
  onSave: (payload: {
    regra: AtaRegraAprovacao
    orientacao: 'portrait' | 'landscape'
    fonteTabelaPx: number
  }) => Promise<void>
}) {
  const [regra, setRegra] = useState<AtaRegraAprovacao>(regraInicial)
  const [orientacao, setOrientacao] = useState<'portrait' | 'landscape'>(orientacaoInicial)
  const [fonte, setFonte] = useState<number>(fonteInicial)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setRegra(regraInicial)
      setOrientacao(orientacaoInicial)
      setFonte(fonteInicial)
    }
  }, [open, regraInicial, orientacaoInicial, fonteInicial])

  const handleSave = async () => {
    setSaving(true)
    try {
      await onSave({ regra, orientacao, fonteTabelaPx: fonte })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title="Formatação e Impressão da Ata"
      subtitle="O Resultado Final é obtido diretamente do arquivo importado em Acadêmico > Notas. Ajuste aqui a formatação visual e da folha A4."
      maxWidth={680}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ padding: 14, borderRadius: 12, background: '#eff6ff', border: '1px solid #bfdbfe', fontSize: 12.5, color: '#1e40af', lineHeight: 1.5 }}>
          <strong>Origem do Resultado Final:</strong>
          <div style={{ marginTop: 4 }}>
            O Resultado Final exibido na Ata vem <strong>diretamente do campo Resultado importado em Acadêmico &gt; Notas</strong> (e detecta automaticamente alunos Transferidos/Remanejados do cadastro, podendo ser ajustado manualmente na tabela se necessário).
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
            Destacar na conferência notas abaixo de (apenas visual)
          </label>
          <input
            type="number"
            step="0.5"
            min="1"
            max="10"
            className="form-input"
            value={regra.notaCorte}
            onChange={(e) => setRegra((p) => ({ ...p, notaCorte: Number(e.target.value) || 5 }))}
            style={{ maxWidth: 200 }}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
              Formato das Notas na Tabela
            </label>
            <select
              className="form-input"
              value={regra.formatoNota}
              onChange={(e) => setRegra((p) => ({ ...p, formatoNota: e.target.value as any }))}
            >
              <option value="ponto_2">Ponto e 2 casas (ex: 8.50)</option>
              <option value="virgula_2">Vírgula e 2 casas (ex: 8,50)</option>
              <option value="virgula_1">Vírgula e 1 casa (ex: 8,5)</option>
              <option value="ponto_1">Ponto e 1 casa (ex: 8.5)</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
              Símbolo para Sem Nota / Transferido
            </label>
            <select
              className="form-input"
              value={regra.simboloVazio}
              onChange={(e) => setRegra((p) => ({ ...p, simboloVazio: e.target.value }))}
            >
              <option value="—">Traço longo (—)</option>
              <option value="---">Três hífens (---)</option>
              <option value="-">Hífen simples (-)</option>
            </select>
          </div>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: '#1e293b', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={regra.exibirDezPorExtenso}
            onChange={(e) => setRegra((p) => ({ ...p, exibirDezPorExtenso: e.target.checked }))}
          />
          Exibir nota 10,00 por extenso como &ldquo;Dez&rdquo; (igual ao modelo oficial)
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
              Orientação da Folha A4
            </label>
            <select
              className="form-input"
              value={orientacao}
              onChange={(e) => setOrientacao(e.target.value as 'portrait' | 'landscape')}
            >
              <option value="portrait">Retrato (Vertical)</option>
              <option value="landscape">Paisagem (Horizontal — ideal p/ muitas matérias)</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
              Tamanho da Fonte da Tabela ({fonte}px)
            </label>
            <input
              type="range"
              min={8}
              max={13}
              step={0.5}
              value={fonte}
              onChange={(e) => setFonte(Number(e.target.value))}
              style={{ width: '100%', marginTop: 8 }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 12, borderTop: '1px solid #e2e8f0' }}>
          <button
            type="button"
            onClick={onClose}
            style={{ height: 40, padding: '0 18px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            style={{ height: 40, padding: '0 22px', borderRadius: 10, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Save size={15} /> {saving ? 'Salvando...' : 'Salvar Regras'}
          </button>
        </div>
      </div>
    </NativeDialog>
  )
}
