'use client'

import { useGlobalData } from '@/lib/dataContext'
import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import {
  FileText, Search, Plus, Trash2, Printer, Sparkles, Upload,
  FileSignature, Save, X, Wand2, Copy, Sliders, Check,
  AlertCircle, Download, Share2, Maximize2, Edit3, Eye, RefreshCw,
  ShieldCheck, Move, PenTool, UserPlus, ExternalLink, Lock, Building2
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import dynamic from 'next/dynamic'
import 'react-quill-new/dist/quill.snow.css'
import {
  carregarFontesCaligraficas,
  formatarCPF,
  formatSignatureDisplayName,
  gerarAssinaturaCaligraficaCanvas,
  sanitizeSignerName,
  validarCPF,
} from '@/lib/contracts/sealUtils'
import { AssinaturaCanvasPad } from '@/components/secretaria/AssinaturaCanvasPad'
import {
  computeAutoSignaturePositions,
  DocumentSignaturePositioner,
  SealBlockPosition,
  SignatureBlockPosition,
} from '@/components/secretaria/DocumentSignaturePositioner'

const ReactQuill = dynamic(() => import('react-quill-new'), { ssr: false })

const quillModules = {
  toolbar: [
    [{ 'size': ['8px', '10px', '12px', false, '16px', '18px', '20px', '24px', '32px'] }],
    [{ 'color': [] }, { 'background': [] }],
    ['bold', 'italic', 'underline', 'strike'],
    [{ 'align': [] }],
    [{ 'list': 'ordered' }, { 'list': 'bullet' }],
    [{ 'lineheight': ['1.0', '1.2', false, '2.0', '2.5', '3.0'] }],
    ['clean']
  ],
  clipboard: {
    matchVisual: false
  }
}

interface ModeloDocumento {
  id: string
  titulo: string
  conteudo: string
  created_at: string
}

interface TimbradoMargens {
  top: number
  bottom: number
  left: number
  right: number
}

interface SignatarioEscola {
  id: string
  nome: string
  cpf: string
  cargo: string
  email?: string
  telefone?: string
  padrao?: boolean
  estiloCaligrafico?: 'classica' | 'formal' | 'custom' | string
  assinaturaBase64?: string | null
}

interface UnidadeEscola {
  id: string
  razaoSocial: string
  cnpj: string
  segmento?: string
  endereco?: string
  cidadeUf?: string
  padrao?: boolean
  nome?: string
  cpf?: string
  cargo?: string
  email?: string
  telefone?: string
  signatarios: SignatarioEscola[]
}

interface SeloEmitidoState {
  protocolo: string
  validationUrl: string
  qrDataUrl: string
  hashSha256: string
  hashPdfFinalSha256?: string
  emitidoEm: string
}

interface ReadyPdfState {
  blob: Blob
  url: string
  fileName: string
  title: string
}

interface SavedTemplateLayout {
  signatures: Array<{
    signatarioId: string
    xPercent: number
    yPercent: number
    widthPercent: number
  }>
  seal: SealBlockPosition
}

const DEFAULT_MARGINS: TimbradoMargens = {
  top: 75,
  bottom: 30,
  left: 25,
  right: 25
}

const LAYOUT_STORAGE_KEY = '@EduImpacto:DocSigLayouts_v1'

// 210mm x 297mm em 96 DPI (1mm = 96 / 25.4 px)
const A4_WIDTH_PX = 793.7008
const A4_HEIGHT_PX = 1122.5197

function normalizeMargins(m?: Partial<TimbradoMargens> | null): TimbradoMargens {
  return {
    top: typeof m?.top === 'number' && !isNaN(m.top) && m.top >= 0 ? m.top : DEFAULT_MARGINS.top,
    bottom: typeof m?.bottom === 'number' && !isNaN(m.bottom) && m.bottom >= 0 ? m.bottom : DEFAULT_MARGINS.bottom,
    left: typeof m?.left === 'number' && !isNaN(m.left) && m.left >= 0 ? m.left : DEFAULT_MARGINS.left,
    right: typeof m?.right === 'number' && !isNaN(m.right) && m.right >= 0 ? m.right : DEFAULT_MARGINS.right,
  }
}

function getClientPlatform() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { isMobile: false, isIOS: false, isAndroid: false, isCapacitorNative: false, isAndroidWebView: false }
  }
  const ua = navigator.userAgent || ''
  const isAndroid = /Android/i.test(ua)
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const isMobile = isAndroid || isIOS || window.innerWidth < 768
  const isCapacitorNative = Boolean((window as any).Capacitor?.isNativePlatform?.())
  const isAndroidWebView =
    isAndroid &&
    (isCapacitorNative || /; wv\)|Version\/\d+\.\d+.*Chrome\/|Instagram|FBAN|FBAV|WhatsApp/i.test(ua))

  return { isMobile, isIOS, isAndroid, isCapacitorNative, isAndroidWebView }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(String(reader.result || ''))
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

function maskCpfDisplay(cpf?: string): string {
  const d = String(cpf || '').replace(/\D/g, '')
  if (d.length === 11) return `***.${d.slice(3, 6)}.***-**`
  return cpf || '—'
}

export default function SecretariaDocumentosPage() {
  const { logSystemAction } = useGlobalData()

  const [mounted, setMounted] = useState(false)

  // Tabs: 'emitir' | 'modelos' | 'timbrados' | 'historico'
  const [activeTab, setActiveTab] = useState<'emitir' | 'modelos' | 'timbrados' | 'historico'>('emitir')
  const [documentosEmitidos, setDocumentosEmitidos] = useState<any[]>([])
  const [loadingEmitidos, setLoadingEmitidos] = useState(false)

  const fetchEmitidos = async () => {
    setLoadingEmitidos(true)
    try {
      const res = await fetch('/api/documentos')
      if (res.ok) {
        const data = await res.json()
        setDocumentosEmitidos(Array.isArray(data) ? data : [])
      }
    } catch (e) {
      console.error('Erro ao buscar histórico de documentos emitidos:', e)
    } finally {
      setLoadingEmitidos(false)
    }
  }

  // Timbrados
  const [timbrados, setTimbrados] = useState<{ name: string; url: string }[]>([])
  const [loadingTimbrados, setLoadingTimbrados] = useState(true)
  const [timbradoDataUrl, setTimbradoDataUrl] = useState<string>('')

  // Margens dos Timbrados
  const [timbradosMargens, setTimbradosMargens] = useState<Record<string, TimbradoMargens>>({})
  const [margemModalOpen, setMargemModalOpen] = useState(false)
  const [timbradoParaMargem, setTimbradoParaMargem] = useState<{ name: string; url: string } | null>(null)
  const [margensTemp, setMargensTemp] = useState<TimbradoMargens>(DEFAULT_MARGINS)
  const [copiedVar, setCopiedVar] = useState<string | null>(null)
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null)

  // Modelos State
  const [modelosDB, setModelosDB] = useState<ModeloDocumento[]>([])
  const [modeloAtual, setModeloAtual] = useState<{ titulo: string; conteudo: string; id?: string }>({ titulo: '', conteudo: '' })
  const [isGeneratingAI, setIsGeneratingAI] = useState(false)
  const [promptIA, setPromptIA] = useState('')

  // Emissão State
  const [search, setSearch] = useState('')
  const [isSearchingDB, setIsSearchingDB] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)
  const [alunosEncontrados, setAlunosEncontrados] = useState<any[]>([])
  const [alunoSel, setAlunoSel] = useState<any>(null)
  const [modeloSelId, setModeloSelId] = useState<string>('')
  const [timbradoSelUrl, setTimbradoSelUrl] = useState<string>('')

  // ── REPRESENTANTES, ASSINATURAS & VALIDADE JUDICIAL ──────────────────────
  const [unidadesEscola, setUnidadesEscola] = useState<UnidadeEscola[]>([])
  const [unidadeSelId, setUnidadeSelId] = useState<string>('')
  const [selectedSignerIds, setSelectedSignerIds] = useState<string[]>([])
  const [judicialEnabled, setJudicialEnabled] = useState(true)
  const [includeSealQr, setIncludeSealQr] = useState(true)
  const [sigPositions, setSigPositions] = useState<SignatureBlockPosition[]>([])
  const [sealPos, setSealPos] = useState<SealBlockPosition>({
    enabled: true,
    xPercent: 12,
    yPercent: 79,
    widthPercent: 76,
  })
  const [calligraphyCache, setCalligraphyCache] = useState<Record<string, string>>({})
  const [savedLayouts, setSavedLayouts] = useState<Record<string, SavedTemplateLayout>>({})

  // Modais de assinatura / posicionamento / novo representante
  const [positionerOpen, setPositionerOpen] = useState(false)
  const [padModalSigner, setPadModalSigner] = useState<SignatarioEscola | null>(null)
  const [newSignerModalOpen, setNewSignerModalOpen] = useState(false)
  const [newSignerForm, setNewSignerForm] = useState({
    nome: '',
    cpf: '',
    cargo: '',
    estiloCaligrafico: 'classica' as 'classica' | 'formal',
  })
  const [isSavingRep, setIsSavingRep] = useState(false)

  // Selo emitido e PDF pronto
  const [seloEmitido, setSeloEmitido] = useState<SeloEmitidoState | null>(null)
  const [isSealingDoc, setIsSealingDoc] = useState(false)

  // Revisão, Zoom e Impressão / PDF
  const [showPreviewModal, setShowPreviewModal] = useState(false)
  const [modalTab, setModalTab] = useState<'editar' | 'previa'>('editar')
  const [showZoomModal, setShowZoomModal] = useState(false)
  const [textoFinalImp, setTextoFinalImp] = useState('')
  const [isPrinting, setIsPrinting] = useState(false)
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)
  const [readyPdfFile, setReadyPdfFile] = useState<ReadyPdfState | null>(null)

  // Refs para escala responsiva do preview A4
  const previewStageRef = useRef<HTMLDivElement | null>(null)
  const zoomStageRef = useRef<HTMLDivElement | null>(null)
  const modalPreviewStageRef = useRef<HTMLDivElement | null>(null)
  const readyPdfUrlRef = useRef<string | null>(null)
  const [previewScale, setPreviewScale] = useState(0.45)
  const [zoomScale, setZoomScale] = useState(0.45)
  const [modalPreviewScale, setModalPreviewScale] = useState(0.45)

  useEffect(() => {
    setMounted(true)
    carregarFontesCaligraficas()
    try {
      const rawLayouts = localStorage.getItem(LAYOUT_STORAGE_KEY)
      if (rawLayouts) {
        setSavedLayouts(JSON.parse(rawLayouts))
      }
    } catch {}

    return () => {
      if (readyPdfUrlRef.current) {
        URL.revokeObjectURL(readyPdfUrlRef.current)
        readyPdfUrlRef.current = null
      }
    }
  }, [])

  // Limpar texto final editado quando aluno ou modelo mudar
  useEffect(() => {
    setTextoFinalImp('')
  }, [alunoSel, modeloSelId])

  // Invalidar selo emitido e PDF em cache sempre que qualquer elemento do documento mudar
  useEffect(() => {
    if (readyPdfUrlRef.current) {
      URL.revokeObjectURL(readyPdfUrlRef.current)
      readyPdfUrlRef.current = null
    }
    setReadyPdfFile(prev => (prev === null ? prev : null))
    setSeloEmitido(prev => (prev === null ? prev : null))
  }, [
    alunoSel,
    modeloSelId,
    timbradoSelUrl,
    textoFinalImp,
    judicialEnabled,
    includeSealQr,
    unidadeSelId,
    selectedSignerIds,
    sigPositions,
    sealPos,
  ])

  const unidadeAtual = useMemo(
    () => unidadesEscola.find(u => u.id === unidadeSelId) || unidadesEscola[0] || null,
    [unidadesEscola, unidadeSelId]
  )

  const signatariosDaUnidade = useMemo(
    () => unidadeAtual?.signatarios || [],
    [unidadeAtual]
  )

  const signatariosSelecionados = useMemo(() => {
    if (!judicialEnabled) return []
    return signatariosDaUnidade.filter(s => selectedSignerIds.includes(s.id))
  }, [judicialEnabled, signatariosDaUnidade, selectedSignerIds])

  // Sugere unidade automaticamente conforme a série/segmento do aluno escolhido
  useEffect(() => {
    if (!alunoSel || unidadesEscola.length < 2) return
    const segText = `${alunoSel.serie_nome || ''} ${alunoSel.serie || ''} ${alunoSel.turma_segmento || ''} ${alunoSel.turma_nome || ''} ${alunoSel.turma || ''}`.toLowerCase()
    if (/m[eé]dio|1ª s[eé]rie|2ª s[eé]rie|3ª s[eé]rie/.test(segText)) {
      const medio = unidadesEscola.find(u => /m[eé]dio/i.test(u.segmento || '') || /m[eé]dio/i.test(u.razaoSocial || ''))
      if (medio && medio.id !== unidadeSelId) {
        setUnidadeSelId(medio.id)
        const defSig = medio.signatarios.find(s => s.padrao) || medio.signatarios[0]
        setSelectedSignerIds(defSig ? [defSig.id] : [])
      }
    } else if (/infantil|fundamental|ano/.test(segText)) {
      const fund = unidadesEscola.find(u => /infantil|fundamental/i.test(u.segmento || ''))
      if (fund && fund.id !== unidadeSelId) {
        setUnidadeSelId(fund.id)
        const defSig = fund.signatarios.find(s => s.padrao) || fund.signatarios[0]
        setSelectedSignerIds(defSig ? [defSig.id] : [])
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alunoSel])

  // Gera cache de PNG caligráfico para os representantes (garante renderização idêntica no PDF com skipFonts: true)
  useEffect(() => {
    if (typeof window === 'undefined' || signatariosDaUnidade.length === 0) return

    let cancelled = false
    const buildCalligraphy = async () => {
      try {
        if ((document as any).fonts?.ready) {
          await (document as any).fonts.ready.catch(() => {})
        }
      } catch {}

      const nextMap: Record<string, string> = {}
      for (const s of signatariosDaUnidade) {
        const estilo = s.estiloCaligrafico === 'formal' || s.estiloCaligrafico === 'rubrica' ? 'formal' : 'classica'
        if (s.estiloCaligrafico === 'custom' && s.assinaturaBase64) {
          nextMap[`${s.id}_custom`] = s.assinaturaBase64
        } else {
          const b64 = gerarAssinaturaCaligraficaCanvas(s.nome, estilo)
          if (b64) nextMap[`${s.id}_${estilo}`] = b64
        }
      }
      if (!cancelled) {
        setCalligraphyCache(prev => {
          const changed = Object.entries(nextMap).some(([k, v]) => prev[k] !== v)
          return changed ? { ...prev, ...nextMap } : prev
        })
      }
    }

    buildCalligraphy()
    const retry = setTimeout(buildCalligraphy, 600)
    return () => {
      cancelled = true
      clearTimeout(retry)
    }
  }, [signatariosDaUnidade])

  const getResolvedSignaturePng = useCallback(
    (sig: Pick<SignatarioEscola, 'id' | 'nome' | 'estiloCaligrafico' | 'assinaturaBase64'>): string | null => {
      if (sig.estiloCaligrafico === 'custom' && sig.assinaturaBase64) {
        return sig.assinaturaBase64
      }
      const estilo = sig.estiloCaligrafico === 'formal' || sig.estiloCaligrafico === 'rubrica' ? 'formal' : 'classica'
      const cached = calligraphyCache[`${sig.id}_${estilo}`]
      if (cached) return cached
      if (sig.assinaturaBase64) return sig.assinaturaBase64
      if (typeof document !== 'undefined') {
        return gerarAssinaturaCaligraficaCanvas(sig.nome, estilo) || null
      }
      return null
    },
    [calligraphyCache]
  )

  const getTimbradoMargensAtual = useCallback((nameOrUrl: string): TimbradoMargens => {
    const obj = timbrados.find(t => t.url === nameOrUrl || t.name === nameOrUrl)
    const key = obj ? obj.name : nameOrUrl
    return normalizeMargins(timbradosMargens[key] || timbradosMargens[nameOrUrl])
  }, [timbrados, timbradosMargens])

  const margensDoTimbradoSelecionado = useMemo(
    () => getTimbradoMargensAtual(timbradoSelUrl),
    [getTimbradoMargensAtual, timbradoSelUrl]
  )

  const getResolvedSignaturePngRef = useRef(getResolvedSignaturePng)
  getResolvedSignaturePngRef.current = getResolvedSignaturePng

  // Sincroniza automaticamente posições quando mudam signatários, modelo ou margens
  useEffect(() => {
    if (!judicialEnabled) {
      setSigPositions(prev => (prev.length === 0 ? prev : []))
      setSealPos(prev => (prev.enabled ? { ...prev, enabled: false } : prev))
      return
    }

    const enrichedSigners = signatariosSelecionados.map(s => ({
      ...s,
      assinaturaBase64: getResolvedSignaturePngRef.current(s),
    }))

    const templateLayout = modeloSelId ? savedLayouts[modeloSelId] : undefined
    if (templateLayout && enrichedSigners.length > 0) {
      const auto = computeAutoSignaturePositions(enrichedSigners, margensDoTimbradoSelecionado, includeSealQr)
      const mergedSigs = auto.signatures.map(autoSig => {
        const saved = templateLayout.signatures.find(ls => ls.signatarioId === autoSig.signatarioId)
        return saved
          ? { ...autoSig, xPercent: saved.xPercent, yPercent: saved.yPercent, widthPercent: saved.widthPercent }
          : autoSig
      })
      setSigPositions(mergedSigs)
      setSealPos({
        ...templateLayout.seal,
        enabled: includeSealQr,
      })
      return
    }

    const auto = computeAutoSignaturePositions(enrichedSigners, margensDoTimbradoSelecionado, includeSealQr)
    setSigPositions(auto.signatures)
    setSealPos(auto.seal)
  }, [
    judicialEnabled,
    includeSealQr,
    signatariosSelecionados,
    modeloSelId,
    margensDoTimbradoSelecionado,
    savedLayouts,
  ])

  const handleAutoAlignPositions = () => {
    const enrichedSigners = signatariosSelecionados.map(s => ({
      ...s,
      assinaturaBase64: getResolvedSignaturePng(s),
    }))
    const auto = computeAutoSignaturePositions(enrichedSigners, margensDoTimbradoSelecionado, includeSealQr)
    setSigPositions(auto.signatures)
    setSealPos(auto.seal)
    toast.success('Assinaturas e selo alinhados ao rodapé!')
  }

  const handleSaveLayoutForTemplate = () => {
    if (!modeloSelId) {
      toast.error('Selecione um modelo de documento primeiro para salvar as posições.')
      return
    }
    const nextLayouts: Record<string, SavedTemplateLayout> = {
      ...savedLayouts,
      [modeloSelId]: {
        signatures: sigPositions.map(s => ({
          signatarioId: s.signatarioId,
          xPercent: s.xPercent,
          yPercent: s.yPercent,
          widthPercent: s.widthPercent,
        })),
        seal: sealPos,
      },
    }
    setSavedLayouts(nextLayouts)
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(nextLayouts))
    } catch {}
    toast.success('Posições salvas para este modelo de documento!')
  }

  // Pré-carrega o timbrado selecionado como data URL via endpoint same-origin
  useEffect(() => {
    if (!timbradoSelUrl) {
      setTimbradoDataUrl('')
      return
    }
    let cancelled = false
    const tObj = timbrados.find(t => t.url === timbradoSelUrl || t.name === timbradoSelUrl)

    const resolveImage = async () => {
      try {
        if (tObj?.name) {
          const res = await fetch(`/api/documentos-midia?name=${encodeURIComponent(tObj.name)}`, {
            credentials: 'include',
          })
          if (res.ok) {
            const dataUrl = await blobToDataUrl(await res.blob())
            if (!cancelled && dataUrl) {
              setTimbradoDataUrl(dataUrl)
              return
            }
          }
        }
        const fallbackRes = await fetch(timbradoSelUrl, { mode: 'cors' })
        if (fallbackRes.ok) {
          const dataUrl = await blobToDataUrl(await fallbackRes.blob())
          if (!cancelled && dataUrl) {
            setTimbradoDataUrl(dataUrl)
            return
          }
        }
      } catch {}
      if (!cancelled) {
        setTimbradoDataUrl('')
      }
    }

    resolveImage()
    return () => {
      cancelled = true
    }
  }, [timbradoSelUrl, timbrados])

  // ResizeObserver para escalar o A4 perfeitamente sem overflow
  useEffect(() => {
    const observeElement = (
      el: HTMLDivElement | null,
      setter: (s: number) => void,
      maxScale: number,
      paddingPx: number
    ) => {
      if (!el || typeof ResizeObserver === 'undefined') return () => {}
      const update = () => {
        const availableWidth = Math.max(180, el.clientWidth - paddingPx)
        const nextScale = Math.min(maxScale, Math.max(0.22, availableWidth / A4_WIDTH_PX))
        setter(nextScale)
      }
      update()
      const ro = new ResizeObserver(update)
      ro.observe(el)
      return () => ro.disconnect()
    }

    const cleanPreview = observeElement(previewStageRef.current, setPreviewScale, 0.58, 24)
    const cleanZoom = observeElement(zoomStageRef.current, setZoomScale, 0.92, 24)
    const cleanModalPrev = observeElement(modalPreviewStageRef.current, setModalPreviewScale, 0.68, 24)

    return () => {
      cleanPreview()
      cleanZoom()
      cleanModalPrev()
    }
  }, [activeTab, showZoomModal, showPreviewModal, modalTab])

  const fetchRepresentantesConfig = async () => {
    try {
      const res = await fetch('/api/matriculas/digital/configuracoes')
      if (!res.ok) return
      const data = await res.json()
      const list: UnidadeEscola[] = Array.isArray(data.representantes) ? data.representantes : []
      if (list.length > 0) {
        setUnidadesEscola(list)
        const defUnit = list.find(u => u.padrao) || list[0]
        setUnidadeSelId(prev => prev || defUnit.id)
        const defSig = defUnit.signatarios?.find(s => s.padrao) || defUnit.signatarios?.[0]
        setSelectedSignerIds(prev => (prev.length > 0 ? prev : defSig ? [defSig.id] : []))
      }
    } catch (err) {
      console.error('Erro ao carregar representantes da escola:', err)
    }
  }

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const ReactQuillImport = require('react-quill-new')
      if (ReactQuillImport && ReactQuillImport.Quill) {
        const Size = ReactQuillImport.Quill.import('formats/size')
        if (Size) {
          Size.whitelist = ['8px', '10px', '12px', '14px', '16px', '18px', '20px', '24px', '32px']
          ReactQuillImport.Quill.register(Size, true)
        }

        const AlignStyle = ReactQuillImport.Quill.import('attributors/style/align')
        if (AlignStyle) {
          const StyleAttributor = AlignStyle.constructor
          const LineHeightStyle = new StyleAttributor('lineheight', 'line-height', {
            scope: AlignStyle.scope,
            whitelist: ['1.0', '1.2', '1.5', '2.0', '2.5', '3.0']
          })
          ReactQuillImport.Quill.register(LineHeightStyle, true)
        }
      }
    }

    try {
      const stored = localStorage.getItem('@EduImpacto:TimbradosMargens')
      if (stored) {
        setTimbradosMargens(JSON.parse(stored))
      }
    } catch (e) {
      console.error('Erro ao ler margens do cache local:', e)
    }

    fetchTimbrados()
    fetchModelos()
    fetchRepresentantesConfig()
  }, [])

  const fetchModelos = async () => {
    try {
      const { data, error } = await supabase
        .from('documentos_modelos')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) throw error
      setModelosDB(data || [])
    } catch (err) {
      console.error('Erro ao buscar modelos:', err)
    }
  }

  const handleBuscarAlunos = async () => {
    if (!search.trim()) return
    setIsSearchingDB(true)
    setHasSearched(false)
    try {
      const res = await fetch(`/api/alunos?search=${encodeURIComponent(search.trim())}&limit=100`)
      const result = await res.json()
      if (!res.ok) throw new Error(result.error || 'Falha ao buscar alunos na API')
      setAlunosEncontrados(result.data || [])
      setHasSearched(true)
    } catch (err: any) {
      console.error('Erro ao buscar alunos', err)
      toast.error('Erro ao buscar alunos no banco: ' + err.message)
    } finally {
      setIsSearchingDB(false)
    }
  }

  const fetchTimbrados = async () => {
    setLoadingTimbrados(true)
    try {
      const formData = new FormData()
      formData.append('action', 'list')
      const res = await fetch('/api/documentos-midia', { method: 'POST', body: formData })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar timbrados')

      const list = data.list || []
      setTimbrados(list)

      if (data.margins && typeof data.margins === 'object') {
        setTimbradosMargens(prev => {
          const merged = { ...prev, ...data.margins }
          try {
            localStorage.setItem('@EduImpacto:TimbradosMargens', JSON.stringify(merged))
          } catch (e) {}
          return merged
        })
      }

      if (list.length > 0 && !timbradoSelUrl) {
        setTimbradoSelUrl(list[0].url)
      }
    } catch (err) {
      console.error('Erro ao buscar timbrados', err)
    } finally {
      setLoadingTimbrados(false)
    }
  }

  const handleUploadTimbrado = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const formData = new FormData()
    formData.append('action', 'upload')
    formData.append('file', file)
    formData.append('bucket', 'documentos')
    formData.append('path', 'timbrados')

    try {
      const res = await fetch('/api/documentos-midia', { method: 'POST', body: formData })
      const result = await res.json()
      if (!res.ok) throw new Error(result.error)
      toast.success('Timbrado enviado com sucesso!')
      fetchTimbrados()
    } catch (err: any) {
      toast.error('Erro ao enviar timbrado: ' + err.message)
    } finally {
      e.target.value = ''
    }
  }

  const handleDeleteTimbrado = async (name: string) => {
    if (!confirm('Deseja realmente apagar este timbrado?')) return
    const formData = new FormData()
    formData.append('action', 'delete')
    formData.append('fileName', name)

    try {
      const res = await fetch('/api/documentos-midia', { method: 'POST', body: formData })
      const result = await res.json()
      if (!res.ok) throw new Error(result.error)
      toast.success('Timbrado excluído.')
      fetchTimbrados()
    } catch (err: any) {
      toast.error('Erro ao deletar timbrado: ' + err.message)
    }
  }

  const salvarMargens = async () => {
    if (!timbradoParaMargem) return
    const normalized = normalizeMargins(margensTemp)
    const newMap = {
      ...timbradosMargens,
      [timbradoParaMargem.name]: normalized,
      [timbradoParaMargem.url]: normalized
    }

    setTimbradosMargens(newMap)
    try {
      localStorage.setItem('@EduImpacto:TimbradosMargens', JSON.stringify(newMap))
    } catch (e) {}

    try {
      const fd = new FormData()
      fd.append('action', 'save_margins')
      fd.append('margins', JSON.stringify(newMap))
      await fetch('/api/documentos-midia', { method: 'POST', body: fd })
    } catch (e) {
      console.error('Erro ao sincronizar margens na nuvem:', e)
    }

    setSaveSuccessMsg('Margens salvas com sucesso!')
    setTimeout(() => {
      setSaveSuccessMsg(null)
      setMargemModalOpen(false)
    }, 800)
  }

  // Persistir alteração ou novo representante em /api/matriculas/digital/configuracoes
  const persistUnidadesEscola = async (nextUnidades: UnidadeEscola[]) => {
    setIsSavingRep(true)
    try {
      const res = await fetch('/api/matriculas/digital/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ representantes: nextUnidades }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Falha ao salvar representantes')
      setUnidadesEscola(nextUnidades)
      return true
    } catch (err: any) {
      toast.error('Erro ao salvar representante: ' + err.message)
      return false
    } finally {
      setIsSavingRep(false)
    }
  }

  const handleSaveSignatureStyle = async (result: {
    estiloCaligrafico: 'classica' | 'formal' | 'custom'
    assinaturaBase64: string | null
  }) => {
    if (!padModalSigner || !unidadeAtual) return
    const nextUnidades = unidadesEscola.map(u => {
      if (u.id !== unidadeAtual.id) return u
      return {
        ...u,
        signatarios: u.signatarios.map(s =>
          s.id === padModalSigner.id
            ? {
                ...s,
                estiloCaligrafico: result.estiloCaligrafico,
                assinaturaBase64: result.estiloCaligrafico === 'custom' ? result.assinaturaBase64 : null,
              }
            : s
        ),
      }
    })
    const ok = await persistUnidadesEscola(nextUnidades)
    if (ok) {
      if (result.assinaturaBase64) {
        setCalligraphyCache(prev => ({
          ...prev,
          [`${padModalSigner.id}_${result.estiloCaligrafico}`]: result.assinaturaBase64!,
        }))
      }
      toast.success(`Assinatura de ${padModalSigner.nome} atualizada!`)
      setPadModalSigner(null)
    }
  }

  const handleAddNewSigner = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!unidadeAtual) return
    const nome = newSignerForm.nome.trim().toUpperCase()
    const cpfDigits = newSignerForm.cpf.replace(/\D/g, '')
    const cargo = newSignerForm.cargo.trim()

    if (!nome || !cargo) {
      toast.error('Informe o nome completo e o cargo do representante.')
      return
    }
    if (cpfDigits && !validarCPF(cpfDigits)) {
      toast.error('CPF inválido. Confira os dígitos ou deixe em branco.')
      return
    }

    const newSig: SignatarioEscola = {
      id: `sig_${Date.now()}`,
      nome,
      cpf: cpfDigits,
      cargo,
      padrao: false,
      estiloCaligrafico: newSignerForm.estiloCaligrafico,
      assinaturaBase64: null,
    }

    const nextUnidades = unidadesEscola.map(u => {
      if (u.id !== unidadeAtual.id) return u
      return { ...u, signatarios: [...u.signatarios, newSig] }
    })

    const ok = await persistUnidadesEscola(nextUnidades)
    if (ok) {
      setSelectedSignerIds(prev => [...prev, newSig.id])
      setNewSignerForm({ nome: '', cpf: '', cargo: '', estiloCaligrafico: 'classica' })
      setNewSignerModalOpen(false)
      toast.success('Representante cadastrado e selecionado!')
    }
  }

  const toggleSignerSelection = (sigId: string) => {
    setSelectedSignerIds(prev =>
      prev.includes(sigId) ? prev.filter(id => id !== sigId) : [...prev, sigId]
    )
  }

  const variaveisDisponiveis = `
<<aluno>> : Nome do aluno
<<matricula>> : Matrícula ou código do aluno
<<cpf>> : CPF do aluno
<<rg>> : RG do aluno
<<turma>> : Nome da turma atual
<<serie>> : Série ou ano
<<turno>> : Turno de estudo (Matutino/Vespertino/Integral)
<<status>> : Situação do aluno (Matriculado/Ativo)
<<unidade>> : Unidade escolar (Ex: Colégio Impacto)
<<data_nascimento>> : Data de nascimento (Ex: 15/05/2010)
<<nacionalidade>> : Nacionalidade (Ex: Brasileira)
<<naturalidade>> : Naturalidade
<<endereco>> : Endereço completo do aluno
<<bairro>> : Bairro
<<cidade>> : Cidade
<<estado>> : UF / Estado
<<cep>> : CEP
<<email_aluno>> : Email do aluno
<<telefone_aluno>> : Telefone do aluno
<<responsavel_nome>> : Nome do responsável principal
<<responsavel_financeiro>> : Nome do responsável financeiro
<<responsavel_pedagogico>> : Nome do responsável pedagógico
<<cpf_responsavel>> : CPF do responsável
<<pai>> : Nome do Pai
<<mae>> : Nome da Mãe
<<ano_letivo>> : Ano letivo (Ex: 2026)
<<data_atual_str>> : Data por extenso (Ex: "08 de julho de 2026")
<<data_atual_num>> : Data numérica (Ex: "08/07/2026")
<<hora_atual>> : Hora atual (Ex: "14:30")
<<cidade_data>> : Cidade e data (Ex: "Campo Grande - MS, 08 de julho de 2026")
<<representante_nome>> : Nome do representante principal da escola
<<representante_cargo>> : Cargo do representante
<<representante_cpf>> : CPF do representante
<<razao_social>> : Razão social da unidade escolar
<<cnpj_escola>> : CNPJ da unidade escolar
`

  // --- GERADOR DE IA ---
  const handleGerarComIA = async () => {
    if (!promptIA.trim()) return
    setIsGeneratingAI(true)
    try {
      const res = await fetch('/api/ai/gerar-modelo-documento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: promptIA, variaveisDisponiveis })
      })
      const data = await res.json()
      if (res.ok && data.texto) {
        let cont = data.texto
        if (!cont.includes('<p>') && !cont.includes('<br>')) {
          cont = cont.replace(/<</g, '&lt;&lt;').replace(/>>/g, '&gt;&gt;').split('\n').map((l: string) => l.trim() ? `<p>${l}</p>` : '<p><br></p>').join('')
        } else {
          cont = cont.replace(/<</g, '&lt;&lt;').replace(/>>/g, '&gt;&gt;')
        }
        setModeloAtual(prev => ({ ...prev, conteudo: cont }))
        setPromptIA('')
        toast.success('Texto gerado com IA!')
      } else {
        toast.error('Erro ao gerar com IA: ' + (data.error || 'Erro desconhecido'))
      }
    } catch (err) {
      console.error(err)
      toast.error('Falha na comunicação com a IA')
    } finally {
      setIsGeneratingAI(false)
    }
  }

  const handleSaveAsNew = async () => {
    if (!modeloAtual.titulo || !modeloAtual.conteudo) {
      toast.error('Preencha título e conteúdo')
      return
    }
    const newId = crypto.randomUUID()
    const { error } = await supabase.from('documentos_modelos').insert({
      id: newId,
      titulo: modeloAtual.titulo,
      conteudo: modeloAtual.conteudo
    } as any)

    if (error) {
      toast.error('Erro ao salvar novo modelo: ' + error.message)
    } else {
      toast.success('Novo modelo salvo com sucesso!')
      setModeloAtual({ titulo: '', conteudo: '' })
      fetchModelos()
    }
  }

  const handleSaveModelo = async () => {
    if (!modeloAtual.titulo || !modeloAtual.conteudo) {
      toast.error('Preencha título e conteúdo')
      return
    }
    const modeloId = modeloAtual.id || crypto.randomUUID()
    const { error } = await supabase.from('documentos_modelos').upsert({
      id: modeloId,
      titulo: modeloAtual.titulo,
      conteudo: modeloAtual.conteudo
    } as any)

    if (error) {
      toast.error('Erro ao salvar modelo: ' + error.message)
    } else {
      toast.success('Modelo salvo com sucesso!')
      setModeloAtual({ titulo: '', conteudo: '' })
      fetchModelos()
    }
  }

  const handleDeleteModelo = async (id: string) => {
    if (!confirm('Deseja excluir este modelo?')) return
    const { error } = await supabase.from('documentos_modelos').delete().eq('id', id)
    if (error) {
      toast.error('Erro ao deletar: ' + error.message)
    } else {
      toast.success('Modelo excluído.')
      fetchModelos()
    }
  }

  const getConteudoInterpolado = useCallback(() => {
    const modDb = (modelosDB || []).find(m => m.id === modeloSelId)
    if (!modDb && modeloAtual.id !== modeloSelId) return ''

    let conteudoReal = (modeloAtual.id === modeloSelId && modeloAtual.conteudo) ? modeloAtual.conteudo : (modDb?.conteudo || '')

    if (!conteudoReal.includes('<p>') && !conteudoReal.includes('<br>')) {
      conteudoReal = conteudoReal.replace(/<</g, '&lt;&lt;').replace(/>>/g, '&gt;&gt;').split('\n').map((l: string) => l.trim() ? `<p>${l}</p>` : '<p><br></p>').join('')
    }

    let texto = conteudoReal.replace(/&nbsp;/g, ' ')
    const dataAtualExtenso = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })
    const dataAtualNum = new Date().toLocaleDateString('pt-BR')
    const horaAtual = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

    const replaceVar = (text: string, varName: string, value: string) => {
      const regex = new RegExp(`(?:<<|&lt;&lt;)${varName}(?:>>|&gt;&gt;)`, 'gi')
      return text.replace(regex, value || '')
    }

    if (alunoSel) {
      const d = alunoSel.dados || {}
      texto = replaceVar(texto, 'aluno', alunoSel.nome || '')
      texto = replaceVar(texto, 'nome_aluno', alunoSel.nome || '')
      texto = replaceVar(texto, 'matricula', alunoSel.matricula || alunoSel.codigo || alunoSel.id || '')
      texto = replaceVar(texto, 'codigo_aluno', alunoSel.codigo || alunoSel.matricula || alunoSel.id || '')
      texto = replaceVar(texto, 'cpf', alunoSel.cpf || d.cpf || '')
      texto = replaceVar(texto, 'cpf_aluno', alunoSel.cpf || d.cpf || '')
      texto = replaceVar(texto, 'rg', alunoSel.rg || d.rg || '')
      texto = replaceVar(texto, 'rg_aluno', alunoSel.rg || d.rg || '')
      texto = replaceVar(texto, 'turma', alunoSel.turma_nome || alunoSel.turma || '')
      texto = replaceVar(texto, 'serie', alunoSel.serie_nome || alunoSel.serie || alunoSel.turma_segmento || '')
      texto = replaceVar(texto, 'turno', alunoSel.turno_nome || alunoSel.turno || '')
      texto = replaceVar(texto, 'status', alunoSel.status || 'Ativo')
      texto = replaceVar(texto, 'unidade', alunoSel.unidade || unidadeAtual?.razaoSocial || 'Colégio Impacto')
      texto = replaceVar(texto, 'email_aluno', alunoSel.email || d.email || '')
      texto = replaceVar(texto, 'telefone_aluno', alunoSel.telefone || alunoSel.celular || d.telefone || '')
      texto = replaceVar(texto, 'data_nascimento', alunoSel.data_nascimento || alunoSel.dataNascimento ? new Date(alunoSel.data_nascimento || alunoSel.dataNascimento).toLocaleDateString('pt-BR') : '')
      texto = replaceVar(texto, 'nacionalidade', alunoSel.nacionalidade || d.nacionalidade || 'Brasileira')
      texto = replaceVar(texto, 'naturalidade', alunoSel.naturalidade || d.naturalidade || '')
      const rawEnd = alunoSel.endereco || d.endereco || d.logradouro || ''
      const formattedEnd = typeof rawEnd === 'object' && rawEnd !== null
        ? [rawEnd.logradouro, rawEnd.numero, rawEnd.complemento, rawEnd.bairro, rawEnd.cidade, rawEnd.estado || rawEnd.uf, rawEnd.cep].filter(Boolean).join(', ')
        : String(rawEnd || '')
      texto = replaceVar(texto, 'endereco', formattedEnd)
      texto = replaceVar(texto, 'bairro', (typeof rawEnd === 'object' ? rawEnd?.bairro : '') || alunoSel.bairro || d.bairro || '')
      texto = replaceVar(texto, 'cidade', (typeof rawEnd === 'object' ? rawEnd?.cidade : '') || alunoSel.cidade || d.cidade || '')
      texto = replaceVar(texto, 'estado', (typeof rawEnd === 'object' ? (rawEnd?.estado || rawEnd?.uf) : '') || alunoSel.estado || d.estado || d.uf || '')
      texto = replaceVar(texto, 'cep', (typeof rawEnd === 'object' ? rawEnd?.cep : '') || alunoSel.cep || d.cep || '')

      const resps = alunoSel._responsaveis || alunoSel.responsaveis || []
      const respNome = alunoSel.responsavel || alunoSel.responsavel_nome || (resps?.[0]?.nome) || ''
      const respFinObj = resps?.find((r: any) => r.isFinanceiro || r.resp_financeiro)
      const respPedObj = resps?.find((r: any) => r.isPedagogico || r.resp_pedagogico)
      const respFin = alunoSel.responsavel_financeiro || alunoSel.responsavelFinanceiro || respFinObj?.nome || respNome
      const respPed = alunoSel.responsavel_pedagogico || alunoSel.responsavelPedagogico || respPedObj?.nome || respNome
      const respCpf = alunoSel.cpf_responsavel || alunoSel.cpfResponsavel || d.cpfResponsavel || respFinObj?.cpf || respFinObj?.dados?.cpf || resps?.find((r: any) => r.cpf || r.dados?.cpf)?.cpf || ''

      texto = replaceVar(texto, 'responsavel_nome', respNome)
      texto = replaceVar(texto, 'responsavel', respNome)
      texto = replaceVar(texto, 'responsavel_financeiro', respFin)
      texto = replaceVar(texto, 'responsavel_pedagogico', respPed)
      texto = replaceVar(texto, 'cpf_responsavel', respCpf)
      texto = replaceVar(texto, 'cpf_responsavel_financeiro', respCpf)

      const paiNome = alunoSel.nome_pai || alunoSel.pai || alunoSel.nomePai || d.nome_pai || d.pai || d.nomePai || resps?.find((r: any) => r.parentesco?.toLowerCase() === 'pai')?.nome || ''
      const maeNome = alunoSel.nome_mae || alunoSel.mae || alunoSel.nomeMae || d.nome_mae || d.mae || d.nomeMae || resps?.find((r: any) => r.parentesco?.toLowerCase() === 'mãe' || r.parentesco?.toLowerCase() === 'mae')?.nome || ''

      texto = replaceVar(texto, 'pai', paiNome)
      texto = replaceVar(texto, 'mae', maeNome)
      texto = replaceVar(texto, 'ano', alunoSel.turma_anoLetivo || alunoSel.ano_letivo || alunoSel.anoLetivo || new Date().getFullYear().toString())
      texto = replaceVar(texto, 'ano_letivo', alunoSel.turma_anoLetivo || alunoSel.ano_letivo || alunoSel.anoLetivo || new Date().getFullYear().toString())
    }

    const repPrincipal = signatariosSelecionados[0] || signatariosDaUnidade[0]
    texto = replaceVar(texto, 'representante_nome', repPrincipal?.nome || '')
    texto = replaceVar(texto, 'representante_cargo', repPrincipal?.cargo || '')
    texto = replaceVar(texto, 'representante_cpf', repPrincipal?.cpf ? formatarCPF(repPrincipal.cpf) : '')
    texto = replaceVar(texto, 'razao_social', unidadeAtual?.razaoSocial || 'COLÉGIO IMPACTO CENTRO DE ENSINO LTDA')
    texto = replaceVar(texto, 'cnpj_escola', unidadeAtual?.cnpj || '04.395.789/0001-88')
    texto = replaceVar(texto, 'protocolo', seloEmitido?.protocolo || '[Gerado na emissão]')
    texto = replaceVar(texto, 'url_validacao', seloEmitido?.validationUrl || 'https://www.impacto-edu.net/validar-assinatura')

    texto = replaceVar(texto, 'data_atual_str', dataAtualExtenso)
    texto = replaceVar(texto, 'data_atual_num', dataAtualNum)
    texto = replaceVar(texto, 'hora_atual', horaAtual)
    texto = replaceVar(texto, 'cidade_data', `Campo Grande - MS, ${dataAtualExtenso}`)

    return texto
  }, [modelosDB, modeloSelId, modeloAtual, alunoSel, signatariosSelecionados, signatariosDaUnidade, unidadeAtual, seloEmitido])

  const cleanDocumentHtml = (rawHtml: string): string => {
    if (!rawHtml) return ''
    return rawHtml
      .replace(/background-color\s*:\s*[^;"]+[;]?/gi, '')
      .replace(/background\s*:\s*[^;"]+[;]?/gi, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/<(p|h[1-6])([^>]*)>\s*<\/\1>/g, '<$1$2><br></$1>')
  }

  const handleAbrirRevisao = () => {
    if (!textoFinalImp) {
      setTextoFinalImp(cleanDocumentHtml(getConteudoInterpolado()))
    }
    setModalTab('editar')
    setShowPreviewModal(true)
  }

  const resolveTimbradoDataUrlNow = async (): Promise<string> => {
    if (timbradoDataUrl && timbradoDataUrl.startsWith('data:')) return timbradoDataUrl
    const tObj = timbrados.find(t => t.url === timbradoSelUrl || t.name === timbradoSelUrl)
    const fallbackNameFromUrl = (() => {
      try {
        const part = timbradoSelUrl.split('/timbrados/')[1]?.split('?')[0]
        return part ? decodeURIComponent(part) : ''
      } catch {
        return ''
      }
    })()
    const fileNameToFetch = tObj?.name || fallbackNameFromUrl

    try {
      if (fileNameToFetch) {
        const res = await fetch(`/api/documentos-midia?name=${encodeURIComponent(fileNameToFetch)}`, {
          credentials: 'include',
        })
        if (res.ok) {
          const dataUrl = await blobToDataUrl(await res.blob())
          if (dataUrl && dataUrl.startsWith('data:')) {
            setTimbradoDataUrl(dataUrl)
            return dataUrl
          }
        }
      }
      if (timbradoSelUrl) {
        const res = await fetch(timbradoSelUrl, { mode: 'cors' })
        if (res.ok) {
          const dataUrl = await blobToDataUrl(await res.blob())
          if (dataUrl && dataUrl.startsWith('data:')) {
            setTimbradoDataUrl(dataUrl)
            return dataUrl
          }
        }
      }
    } catch (e) {
      console.warn('Falha ao resolver timbrado em data URL:', e)
    }
    return timbradoSelUrl
  }

  const loadHtmlImage = (src: string, useCors = false): Promise<HTMLImageElement | null> => {
    return new Promise(resolve => {
      if (!src) return resolve(null)
      const img = new Image()
      if (useCors && !src.startsWith('data:')) {
        img.crossOrigin = 'anonymous'
      }
      img.onload = async () => {
        try {
          if (typeof img.decode === 'function') {
            await img.decode().catch(() => {})
          }
        } catch {}
        resolve(img)
      }
      img.onerror = () => resolve(null)
      img.src = src
    })
  }

  /**
   * Captura o palco A4 exato (com timbrado desenhado diretamente em Canvas 2D + overlay transparente de texto, assinaturas e QR Code)
   * garantindo 100% de fidelidade no Safari macOS, iOS, Chrome e Android.
   */
  const renderA4StageToPdfBlob = async (seloParam: SeloEmitidoState | null): Promise<Blob> => {
    const textoHTML = cleanDocumentHtml(textoFinalImp || getConteudoInterpolado())
    const margens = getTimbradoMargensAtual(timbradoSelUrl)
    const imgSource = await resolveTimbradoDataUrlNow()

    // Carrega o papel timbrado diretamente em HTMLImageElement para desenho nativo em Canvas 2D
    // (evita o bug do WebKit/Safari onde imagens grandes em SVG foreignObject não são pintadas no PDF)
    let bgImgEl: HTMLImageElement | null = null
    if (imgSource) {
      bgImgEl = await loadHtmlImage(imgSource, !imgSource.startsWith('data:'))
      if (!bgImgEl && timbradoSelUrl && imgSource !== timbradoSelUrl) {
        bgImgEl = await loadHtmlImage(timbradoSelUrl, true)
      }
    }

    const stage = document.createElement('div')
    stage.style.position = 'fixed'
    stage.style.left = '-10000px'
    stage.style.top = '0'
    stage.style.width = `${A4_WIDTH_PX}px`
    stage.style.height = `${A4_HEIGHT_PX}px`
    stage.style.background = 'transparent'
    stage.style.overflow = 'hidden'
    stage.style.pointerEvents = 'none'
    stage.style.zIndex = '-1'

    const pageEl = document.createElement('div')
    pageEl.style.position = 'relative'
    pageEl.style.width = `${A4_WIDTH_PX}px`
    pageEl.style.height = `${A4_HEIGHT_PX}px`
    pageEl.style.background = 'transparent'
    pageEl.style.overflow = 'hidden'

    const mmToPx = (mm: number) => (mm * 96) / 25.4
    const contentEl = document.createElement('div')
    contentEl.className = 'documento-texto-overlay'
    contentEl.style.position = 'absolute'
    contentEl.style.top = `${mmToPx(margens.top)}px`
    contentEl.style.bottom = `${mmToPx(margens.bottom)}px`
    contentEl.style.left = `${mmToPx(margens.left)}px`
    contentEl.style.right = `${mmToPx(margens.right)}px`
    contentEl.style.zIndex = '2'
    contentEl.style.background = 'transparent'
    contentEl.style.color = '#000000'
    contentEl.style.fontFamily = "'Times New Roman', Times, 'Liberation Serif', serif"
    contentEl.style.fontSize = '14px'
    contentEl.style.lineHeight = '1.6'
    contentEl.style.textAlign = 'justify'
    contentEl.style.wordBreak = 'normal'
    contentEl.style.overflowWrap = 'break-word'
    contentEl.innerHTML = textoHTML
    pageEl.appendChild(contentEl)

    // Renderiza assinaturas posicionadas dos representantes
    if (judicialEnabled && sigPositions.length > 0) {
      for (const sig of sigPositions) {
        const sigWrap = document.createElement('div')
        sigWrap.style.position = 'absolute'
        sigWrap.style.left = `${sig.xPercent}%`
        sigWrap.style.top = `${sig.yPercent}%`
        sigWrap.style.width = `${sig.widthPercent}%`
        sigWrap.style.zIndex = '5'
        sigWrap.style.display = 'flex'
        sigWrap.style.flexDirection = 'column'
        sigWrap.style.alignItems = 'center'
        sigWrap.style.textAlign = 'center'
        sigWrap.style.background = 'transparent'

        const pngSrc =
          sig.assinaturaBase64 ||
          getResolvedSignaturePng({
            id: sig.signatarioId,
            nome: sig.nome,
            estiloCaligrafico: sig.estiloCaligrafico,
            assinaturaBase64: sig.assinaturaBase64,
          })

        if (pngSrc) {
          const sigImg = document.createElement('img')
          sigImg.src = pngSrc
          sigImg.style.height = '44px'
          sigImg.style.maxWidth = '100%'
          sigImg.style.objectFit = 'contain'
          sigImg.style.display = 'block'
          sigWrap.appendChild(sigImg)
        } else {
          const txtDiv = document.createElement('div')
          txtDiv.textContent = formatSignatureDisplayName(sanitizeSignerName(sig.nome), 28)
          txtDiv.style.fontFamily =
            sig.estiloCaligrafico === 'formal' ? "'Georgia', 'Times New Roman', serif" : "'Dancing Script', cursive"
          txtDiv.style.fontSize = '22px'
          txtDiv.style.fontWeight = '700'
          txtDiv.style.color = '#0f2757'
          sigWrap.appendChild(txtDiv)
        }

        const lineDiv = document.createElement('div')
        lineDiv.style.width = '92%'
        lineDiv.style.borderTop = '1px solid #1e293b'
        lineDiv.style.marginTop = '3px'
        lineDiv.style.paddingTop = '3px'

        const nomeEl = document.createElement('div')
        nomeEl.textContent = sig.nome
        nomeEl.style.fontSize = '10px'
        nomeEl.style.fontWeight = '700'
        nomeEl.style.color = '#0f172a'
        nomeEl.style.fontFamily = 'Inter, Arial, sans-serif'
        nomeEl.style.lineHeight = '1.2'

        const cargoEl = document.createElement('div')
        cargoEl.textContent = `${sig.cargo}${sig.cpf ? ` • CPF ${maskCpfDisplay(sig.cpf)}` : ''}`
        cargoEl.style.fontSize = '8.5px'
        cargoEl.style.color = '#334155'
        cargoEl.style.fontFamily = 'Inter, Arial, sans-serif'
        cargoEl.style.lineHeight = '1.2'

        lineDiv.appendChild(nomeEl)
        lineDiv.appendChild(cargoEl)

        if (seloParam?.emitidoEm) {
          const stampEl = document.createElement('div')
          stampEl.textContent = `Assinado eletronicamente em ${new Date(seloParam.emitidoEm).toLocaleString('pt-BR', { timeZone: 'America/Campo_Grande' })} MS`
          stampEl.style.fontSize = '7.5px'
          stampEl.style.color = '#1d4ed8'
          stampEl.style.fontFamily = 'Inter, Arial, sans-serif'
          stampEl.style.marginTop = '1px'
          lineDiv.appendChild(stampEl)
        }

        sigWrap.appendChild(lineDiv)
        pageEl.appendChild(sigWrap)
      }
    }

    // Renderiza Selo Jurídico + QR Code posicionado
    if (judicialEnabled && sealPos.enabled) {
      const sealBox = document.createElement('div')
      sealBox.style.position = 'absolute'
      sealBox.style.left = `${sealPos.xPercent}%`
      sealBox.style.top = `${sealPos.yPercent}%`
      sealBox.style.width = `${sealPos.widthPercent}%`
      sealBox.style.zIndex = '5'
      sealBox.style.background = 'rgba(248, 250, 252, 0.94)'
      sealBox.style.border = '1px solid #cbd5e1'
      sealBox.style.borderRadius = '6px'
      sealBox.style.padding = '7px 9px'
      sealBox.style.display = 'flex'
      sealBox.style.alignItems = 'center'
      sealBox.style.gap = '9px'
      sealBox.style.boxSizing = 'border-box'
      sealBox.style.fontFamily = 'Inter, Arial, sans-serif'

      if (seloParam?.qrDataUrl) {
        const qrImg = document.createElement('img')
        qrImg.src = seloParam.qrDataUrl
        qrImg.style.width = '52px'
        qrImg.style.height = '52px'
        qrImg.style.flexShrink = '0'
        qrImg.style.borderRadius = '3px'
        qrImg.style.background = '#ffffff'
        sealBox.appendChild(qrImg)
      }

      const info = document.createElement('div')
      info.style.flex = '1'
      info.style.minWidth = '0'

      const l1 = document.createElement('div')
      l1.textContent = `AUTENTICIDADE DIGITAL VERIFICÁVEL • PROTOCOLO ${seloParam?.protocolo || 'IMP-DOC'}`
      l1.style.fontSize = '8.5px'
      l1.style.fontWeight = '800'
      l1.style.color = '#0f172a'
      l1.style.lineHeight = '1.25'

      const l2 = document.createElement('div')
      l2.textContent = `${unidadeAtual?.razaoSocial || 'COLÉGIO IMPACTO CENTRO DE ENSINO LTDA'} • CNPJ: ${unidadeAtual?.cnpj || '04.395.789/0001-88'}`
      l2.style.fontSize = '8px'
      l2.style.fontWeight = '600'
      l2.style.color = '#334155'
      l2.style.lineHeight = '1.25'

      const l3 = document.createElement('div')
      l3.textContent = `Valide pelo QR Code ou em ${seloParam?.validationUrl || 'https://www.impacto-edu.net/validar-assinatura'} • Hash SHA-256: ${(seloParam?.hashSha256 || '').slice(0, 24)}...`
      l3.style.fontSize = '7.5px'
      l3.style.color = '#475569'
      l3.style.lineHeight = '1.25'
      l3.style.wordBreak = 'break-all'

      const l4 = document.createElement('div')
      l4.textContent = 'Validade jurídica assegurada conforme Lei nº 14.063/2020 (art. 4º, II), MP nº 2.200-2/2001 (art. 10, § 2º) e CPC (arts. 411/425). Assinado digitalmente (PKCS#7).'
      l4.style.fontSize = '7px'
      l4.style.color = '#64748b'
      l4.style.lineHeight = '1.2'
      l4.style.marginTop = '2px'

      info.appendChild(l1)
      info.appendChild(l2)
      info.appendChild(l3)
      info.appendChild(l4)
      sealBox.appendChild(info)
      pageEl.appendChild(sealBox)
    }

    stage.appendChild(pageEl)
    document.body.appendChild(stage)

    try {
      const imgs = Array.from(pageEl.querySelectorAll('img'))
      await Promise.all(
        imgs.map(img =>
          img.complete
            ? img.decode?.().catch(() => {})
            : new Promise<void>(res => {
                img.onload = () => res()
                img.onerror = () => res()
              })
        )
      )
      await new Promise<void>(res => requestAnimationFrame(() => requestAnimationFrame(() => res())))

      let overlayCanvas: HTMLCanvasElement
      try {
        const { toCanvas } = await import('html-to-image')
        overlayCanvas = await toCanvas(pageEl, {
          width: Math.round(A4_WIDTH_PX),
          height: Math.round(A4_HEIGHT_PX),
          canvasWidth: Math.round(A4_WIDTH_PX),
          canvasHeight: Math.round(A4_HEIGHT_PX),
          pixelRatio: 2,
          skipFonts: true,
          cacheBust: false,
        })
      } catch (htmlToImageErr) {
        console.warn('Fallback html2canvas para geração do PDF:', htmlToImageErr)
        const html2canvas = (await import('html2canvas')).default
        overlayCanvas = await html2canvas(pageEl, {
          scale: 2,
          useCORS: true,
          allowTaint: false,
          backgroundColor: null,
          width: Math.round(A4_WIDTH_PX),
          height: Math.round(A4_HEIGHT_PX),
        })
      }

      // Composição final garantida: fundo branco + timbrado nativo + camada transparente de texto/assinaturas/QR
      const finalCanvas = document.createElement('canvas')
      finalCanvas.width = Math.round(A4_WIDTH_PX * 2)
      finalCanvas.height = Math.round(A4_HEIGHT_PX * 2)
      const ctx = finalCanvas.getContext('2d')
      if (!ctx) throw new Error('Contexto Canvas 2D indisponível')

      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, finalCanvas.width, finalCanvas.height)
      if (bgImgEl) {
        ctx.drawImage(bgImgEl, 0, 0, finalCanvas.width, finalCanvas.height)
      }
      ctx.drawImage(overlayCanvas, 0, 0, finalCanvas.width, finalCanvas.height)

      const { jsPDF } = await import('jspdf')
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
      const imgData = finalCanvas.toDataURL('image/png')
      pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST')
      return pdf.output('blob')
    } finally {
      if (stage.parentNode) {
        stage.parentNode.removeChild(stage)
      }
    }
  }

  /**
   * Emite o protocolo oficial no servidor, gera QR Code, cria o PDF A4 e aplica Selo Criptográfico PKCS#7 (/ByteRange).
   */
  const emitirESelarDocumentoOficial = async (): Promise<{
    selo: SeloEmitidoState
    ready: ReadyPdfState
  } | null> => {
    if (!alunoSel || !timbradoSelUrl || !modeloSelId) {
      toast.error('Selecione o Aluno, o Timbrado e o Modelo primeiro.')
      return null
    }
    if (judicialEnabled && sigPositions.length === 0 && !includeSealQr) {
      toast.error('Selecione ao menos um representante ou ative o Selo QR Code.')
      return null
    }

    setIsSealingDoc(true)
    const docTitulo = (modelosDB || []).find(m => m.id === modeloSelId)?.titulo || 'Documento Escolar'
    const textoHTML = cleanDocumentHtml(textoFinalImp || getConteudoInterpolado())

    try {
      // 1. Registra a emissão oficial no servidor e obtém Protocolo IMP-DOC-... + SHA-256
      const repsPayload = judicialEnabled
        ? sigPositions.map(s => ({
            id: s.signatarioId,
            nome: s.nome,
            cargo: s.cargo,
            cpf: s.cpf || '',
            estiloCaligrafico: s.estiloCaligrafico,
            assinaturaBase64: s.estiloCaligrafico === 'custom' ? (s.assinaturaBase64 || null) : null,
          }))
        : []

      const docRes = await fetch('/api/documentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aluno_id: alunoSel.id,
          aluno_nome: alunoSel.nome || '',
          aluno_cpf: alunoSel.cpf || alunoSel.dados?.cpf || '',
          aluno_serie_turma: `${alunoSel.serie_nome || alunoSel.serie || ''} ${alunoSel.turma_nome || alunoSel.turma ? `(${alunoSel.turma_nome || alunoSel.turma})` : ''}`.trim(),
          documento_tipo: docTitulo,
          emitido_por: 'Secretaria Escolar',
          conteudo_html: textoHTML,
          unidade: unidadeAtual
            ? {
                id: unidadeAtual.id,
                razaoSocial: unidadeAtual.razaoSocial,
                cnpj: unidadeAtual.cnpj,
              }
            : null,
          representantes: repsPayload,
          posicoes: { signatures: sigPositions, seal: sealPos },
          margens: margensDoTimbradoSelecionado,
          incluirAssinatura: judicialEnabled && repsPayload.length > 0,
          incluirSelo: judicialEnabled && sealPos.enabled,
        }),
      })

      const docData = await docRes.json()
      if (!docRes.ok || !docData.protocolo) {
        throw new Error(docData.error || 'Falha ao registrar emissão oficial no servidor')
      }

      // 2. Gera QR Code oficial em PNG
      const QRCode = (await import('qrcode')).default
      const qrDataUrl = await QRCode.toDataURL(docData.validationUrl, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: 'M',
      })

      const seloBase: SeloEmitidoState = {
        protocolo: docData.protocolo,
        validationUrl: docData.validationUrl,
        qrDataUrl,
        hashSha256: docData.hashSha256,
        emitidoEm: docData.data_emissao || new Date().toISOString(),
      }

      // 3. Renderiza o PDF A4 com o QR Code real + assinaturas posicionadas
      const basePdfBlob = await renderA4StageToPdfBlob(seloBase)

      // 4. Envia para o servidor incorporar assinatura criptográfica PKCS#7 (/Type /Sig + /ByteRange)
      const safeDoc = docTitulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Documento'
      const safeAluno = (alunoSel.nome || 'Aluno').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Aluno'
      const fileName = `${safeDoc}_${safeAluno}_${docData.protocolo}.pdf`

      const sealFd = new FormData()
      sealFd.append('protocolo', docData.protocolo)
      sealFd.append('file', new File([basePdfBlob], fileName, { type: 'application/pdf' }))

      let finalPdfBlob = basePdfBlob
      let hashPdfFinalSha256 = docData.hashSha256

      const sealRes = await fetch('/api/documentos/selar-pdf', {
        method: 'POST',
        body: sealFd,
      })

      if (sealRes.ok) {
        finalPdfBlob = await sealRes.blob()
        hashPdfFinalSha256 = sealRes.headers.get('X-Hash-Sha256') || hashPdfFinalSha256
      } else {
        console.warn('Selagem PKCS#7 retornou aviso, utilizando PDF base com protocolo registrado.')
      }

      const seloFinal: SeloEmitidoState = {
        ...seloBase,
        hashPdfFinalSha256,
      }
      setSeloEmitido(seloFinal)

      const url = URL.createObjectURL(finalPdfBlob)
      if (readyPdfUrlRef.current) {
        URL.revokeObjectURL(readyPdfUrlRef.current)
      }
      readyPdfUrlRef.current = url

      const ready: ReadyPdfState = {
        blob: finalPdfBlob,
        url,
        fileName,
        title: `${docTitulo} - ${alunoSel.nome || ''} (${docData.protocolo})`,
      }
      setReadyPdfFile(ready)

      logSystemAction?.(
        'secretaria',
        'EMITIR_DOCUMENTO',
        `Documento ${docTitulo} emitido com protocolo ${docData.protocolo}`
      )
      toast.success(`Documento emitido e selado! Protocolo: ${docData.protocolo}`)
      return { selo: seloFinal, ready }
    } catch (err: any) {
      console.error('Erro ao emitir e selar documento:', err)
      toast.error('Erro ao emitir documento oficial: ' + (err?.message || 'Tente novamente.'))
      return null
    } finally {
      setIsSealingDoc(false)
    }
  }

  const triggerSyncShareOrOpenPdf = async (ready: ReadyPdfState) => {
    const { isMobile, isAndroidWebView } = getClientPlatform()

    if (isMobile && !isAndroidWebView && typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
      try {
        const file = new File([ready.blob], ready.fileName, { type: 'application/pdf' })
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: ready.title,
            text: `Documento oficial: ${ready.title}`,
          })
          toast.success('PDF compartilhado / enviado para impressão!')
          return true
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return true
      }
    }

    if (isAndroidWebView) {
      try {
        const fd = new FormData()
        fd.append('action', 'upload_temp_pdf')
        fd.append('file', new File([ready.blob], ready.fileName, { type: 'application/pdf' }))
        const res = await fetch('/api/documentos-midia', { method: 'POST', body: fd })
        const data = await res.json()
        if (res.ok && data.url) {
          const opened = window.open(data.url, '_system')
          if (!opened) window.location.href = data.url
          toast.success('PDF pronto para abrir ou imprimir!')
          return true
        }
      } catch {}
    }

    const a = document.createElement('a')
    a.href = ready.url
    a.download = ready.fileName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)

    if (isMobile) {
      window.open(ready.url, '_blank', 'noopener,noreferrer')
    }
    return false
  }

  // ── BAIXAR / COMPARTILHAR PDF (COM SELO PKCS#7 QUANDO ATIVO) ─────────────
  const handleBaixarOuCompartilharPdf = async () => {
    if (!alunoSel || !timbradoSelUrl || !modeloSelId) {
      return toast.error('Selecione o Aluno, o Timbrado e o Modelo para gerar o PDF.')
    }
    if (isGeneratingPdf || isSealingDoc) return

    if (readyPdfFile) {
      await triggerSyncShareOrOpenPdf(readyPdfFile)
      return
    }

    setIsGeneratingPdf(true)
    try {
      if (judicialEnabled) {
        const result = await emitirESelarDocumentoOficial()
        if (result?.ready) {
          const handled = await triggerSyncShareOrOpenPdf(result.ready)
          if (!handled && getClientPlatform().isIOS) {
            toast.success('PDF assinado pronto! Toque em "Abrir / Compartilhar PDF" para salvar ou imprimir.')
          }
        }
        return
      }

      // Modo simples sem selo judicial
      const docTitulo = (modelosDB || []).find(m => m.id === modeloSelId)?.titulo || 'Documento Escolar'
      const safeDoc = docTitulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Documento'
      const safeAluno = (alunoSel.nome || 'Aluno').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Aluno'
      const blob = await renderA4StageToPdfBlob(null)
      const url = URL.createObjectURL(blob)
      if (readyPdfUrlRef.current) URL.revokeObjectURL(readyPdfUrlRef.current)
      readyPdfUrlRef.current = url
      const ready: ReadyPdfState = {
        blob,
        url,
        fileName: `${safeDoc}_${safeAluno}.pdf`,
        title: `${docTitulo} - ${alunoSel.nome || ''}`,
      }
      setReadyPdfFile(ready)
      await triggerSyncShareOrOpenPdf(ready)
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  // ── IMPRESSÃO SÍNCRONA MOBILE + DESKTOP ───────────────────────────────────
  const executarPrintNativoSincrono = () => {
    const docTitulo = (modelosDB || []).find(m => m.id === modeloSelId)?.titulo || 'Documento Escolar'
    const { isCapacitorNative } = getClientPlatform()

    if (isCapacitorNative) {
      if (readyPdfFile) {
        triggerSyncShareOrOpenPdf(readyPdfFile)
      } else {
        handleBaixarOuCompartilharPdf()
      }
      return
    }

    setIsPrinting(true)
    const originalTitle = document.title
    document.title = `${docTitulo} - ${alunoSel?.nome || 'Aluno'}${seloEmitido?.protocolo ? ` (${seloEmitido.protocolo})` : ''}`
    document.body.classList.add('printing-secretaria-doc')

    let cleaned = false
    const cleanup = () => {
      if (cleaned) return
      cleaned = true
      document.body.classList.remove('printing-secretaria-doc')
      document.title = originalTitle
      setIsPrinting(false)
      window.removeEventListener('afterprint', cleanup)
    }

    window.addEventListener('afterprint', cleanup, { once: true })

    try {
      window.print()
    } catch (e) {
      console.error('Falha ao acionar impressão nativa:', e)
      cleanup()
      handleBaixarOuCompartilharPdf()
      return
    }

    setTimeout(cleanup, 60000)
  }

  const handleImprimirBotao = async () => {
    if (!alunoSel || !timbradoSelUrl || !modeloSelId) {
      return toast.error('Selecione o Aluno, o Timbrado e o Modelo para imprimir.')
    }

    // Se validade judicial está desligada, imprime sincronamente na hora
    if (!judicialEnabled) {
      executarPrintNativoSincrono()
      return
    }

    // Se já tem protocolo + QR code emitidos no DOM, imprime sincronamente na hora (funciona 100% no iOS Safari!)
    if (seloEmitido) {
      executarPrintNativoSincrono()
      return
    }

    // Se ainda não foi selado: emite o selo oficial + PKCS#7 agora; garante que o QR Code esteja pintado no DOM antes de imprimir
    const res = await emitirESelarDocumentoOficial()
    if (!res) return
    const { isIOS, isCapacitorNative } = getClientPlatform()
    if (isCapacitorNative) {
      await triggerSyncShareOrOpenPdf(res.ready)
    } else if (!isIOS) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setTimeout(() => executarPrintNativoSincrono(), 80)
        })
      })
    } else {
      toast.success('Selo e QR Code prontos! Toque em "Imprimir Oficial" para abrir a impressão.')
    }
  }

  const copiarVariavel = async (code: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code)
      } else {
        const ta = document.createElement('textarea')
        ta.value = code
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      setCopiedVar(code)
      setTimeout(() => setCopiedVar(null), 1500)
    } catch {
      toast.error('Não foi possível copiar a variável.')
    }
  }

  const documentoProntoParaGerar = Boolean(alunoSel && timbradoSelUrl && modeloSelId)
  const htmlDocumentoAtual = cleanDocumentHtml(textoFinalImp || getConteudoInterpolado())
  const imagemTimbradoResolvida = timbradoDataUrl || timbradoSelUrl

  const renderSignaturesAndSealOverlay = (scaleFactor = 1, forPrintMm = false) => {
    if (!judicialEnabled) return null
    return (
      <>
        {sigPositions.map(sig => {
          const pngSrc =
            sig.assinaturaBase64 ||
            getResolvedSignaturePng({
              id: sig.signatarioId,
              nome: sig.nome,
              estiloCaligrafico: sig.estiloCaligrafico,
              assinaturaBase64: sig.assinaturaBase64,
            })
          const isFormal = sig.estiloCaligrafico === 'formal'

          return (
            <div
              key={sig.signatarioId}
              style={{
                position: 'absolute',
                left: `${sig.xPercent}%`,
                top: `${sig.yPercent}%`,
                width: `${sig.widthPercent}%`,
                zIndex: 5,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                pointerEvents: 'none',
              }}
            >
              {pngSrc ? (
                <img
                  src={pngSrc}
                  alt={sig.nome}
                  style={{
                    height: forPrintMm ? '11.5mm' : `${44 * scaleFactor}px`,
                    maxWidth: '100%',
                    objectFit: 'contain',
                    display: 'block',
                  }}
                />
              ) : (
                <div
                  style={{
                    fontFamily: isFormal
                      ? "'Georgia', 'Times New Roman', serif"
                      : "'Dancing Script', 'Caveat', cursive",
                    fontStyle: isFormal ? 'italic' : 'normal',
                    fontWeight: 700,
                    color: '#0f2757',
                    fontSize: forPrintMm ? '17pt' : `${22 * scaleFactor}px`,
                    lineHeight: 1.1,
                  }}
                >
                  {formatSignatureDisplayName(sanitizeSignerName(sig.nome), 28)}
                </div>
              )}
              <div
                style={{
                  width: '92%',
                  borderTop: '1px solid #1e293b',
                  marginTop: forPrintMm ? '0.8mm' : '3px',
                  paddingTop: forPrintMm ? '0.8mm' : '3px',
                  fontFamily: 'Inter, Arial, sans-serif',
                }}
              >
                <div style={{ fontSize: forPrintMm ? '7.5pt' : '10px', fontWeight: 700, color: '#0f172a', lineHeight: 1.2 }}>
                  {sig.nome}
                </div>
                <div style={{ fontSize: forPrintMm ? '6.5pt' : '8.5px', color: '#334155', lineHeight: 1.2 }}>
                  {sig.cargo}
                  {sig.cpf ? ` • CPF ${maskCpfDisplay(sig.cpf)}` : ''}
                </div>
                {seloEmitido?.emitidoEm && (
                  <div style={{ fontSize: forPrintMm ? '5.5pt' : '7.5px', color: '#1d4ed8', marginTop: '1px', lineHeight: 1.15 }}>
                    Assinado eletronicamente em {new Date(seloEmitido.emitidoEm).toLocaleString('pt-BR', { timeZone: 'America/Campo_Grande' })} MS
                  </div>
                )}
              </div>
            </div>
          )
        })}

        {sealPos.enabled && (
          <div
            style={{
              position: 'absolute',
              left: `${sealPos.xPercent}%`,
              top: `${sealPos.yPercent}%`,
              width: `${sealPos.widthPercent}%`,
              zIndex: 5,
              background: 'rgba(248, 250, 252, 0.94)',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              padding: forPrintMm ? '1.8mm 2.4mm' : '7px 9px',
              display: 'flex',
              alignItems: 'center',
              gap: forPrintMm ? '2.4mm' : '9px',
              boxSizing: 'border-box',
              fontFamily: 'Inter, Arial, sans-serif',
              pointerEvents: 'none',
            }}
          >
            {seloEmitido?.qrDataUrl ? (
              <img
                src={seloEmitido.qrDataUrl}
                alt="QR Code Autenticidade"
                style={{
                  width: forPrintMm ? '13.5mm' : '52px',
                  height: forPrintMm ? '13.5mm' : '52px',
                  flexShrink: 0,
                  borderRadius: '3px',
                  background: '#fff',
                }}
              />
            ) : (
              <div
                style={{
                  width: forPrintMm ? '13.5mm' : '52px',
                  height: forPrintMm ? '13.5mm' : '52px',
                  flexShrink: 0,
                  borderRadius: '4px',
                  border: '1px dashed #64748b',
                  background: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: forPrintMm ? '6pt' : '9px',
                  fontWeight: 800,
                  color: '#475569',
                  textAlign: 'center',
                }}
              >
                QR
              </div>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: forPrintMm ? '6.5pt' : '8.5px', fontWeight: 800, color: '#0f172a', lineHeight: 1.25 }}>
                {seloEmitido
                  ? `AUTENTICIDADE DIGITAL VERIFICÁVEL • PROTOCOLO ${seloEmitido.protocolo}`
                  : 'PRÉVIA DO SELO DE AUTENTICIDADE • PROTOCOLO GERADO NA EMISSÃO'}
              </div>
              <div style={{ fontSize: forPrintMm ? '6pt' : '8px', fontWeight: 600, color: '#334155', lineHeight: 1.25 }}>
                {unidadeAtual?.razaoSocial || 'COLÉGIO IMPACTO CENTRO DE ENSINO LTDA'} • CNPJ: {unidadeAtual?.cnpj || '04.395.789/0001-88'}
              </div>
              <div style={{ fontSize: forPrintMm ? '5.5pt' : '7.5px', color: '#475569', lineHeight: 1.25, wordBreak: 'break-all' }}>
                {seloEmitido
                  ? `Valide em ${seloEmitido.validationUrl} • SHA-256: ${seloEmitido.hashSha256.slice(0, 22)}...`
                  : 'Validação pública por QR Code, SHA-256 e assinatura PKCS#7 ao emitir o documento.'}
              </div>
              <div style={{ fontSize: forPrintMm ? '5pt' : '7px', color: '#64748b', lineHeight: 1.2, marginTop: '1px' }}>
                Lei nº 14.063/2020 (art. 4º, II), MP nº 2.200-2/2001 (art. 10, § 2º) e CPC (arts. 411 e 425).
              </div>
            </div>
          </div>
        )}
      </>
    )
  }

  const renderA4Sheet = (scale: number) => (
    <div
      style={{
        width: `${A4_WIDTH_PX * scale}px`,
        height: `${A4_HEIGHT_PX * scale}px`,
        position: 'relative',
        boxShadow: '0 10px 25px rgba(0,0,0,0.15)',
        background: '#fff',
        borderRadius: '2px',
        overflow: 'hidden',
        flexShrink: 0,
      }}
    >
      <div
        style={{
          width: `${A4_WIDTH_PX}px`,
          height: `${A4_HEIGHT_PX}px`,
          background: '#fff',
          position: 'absolute',
          top: 0,
          left: 0,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          overflow: 'hidden',
        }}
      >
        {imagemTimbradoResolvida && (
          <img
            src={imagemTimbradoResolvida}
            alt="Timbrado"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              objectFit: 'fill',
              zIndex: 1,
            }}
          />
        )}

        <div
          className="documento-texto-overlay"
          style={{
            position: 'absolute',
            top: `${(margensDoTimbradoSelecionado.top * 96) / 25.4}px`,
            left: `${(margensDoTimbradoSelecionado.left * 96) / 25.4}px`,
            right: `${(margensDoTimbradoSelecionado.right * 96) / 25.4}px`,
            bottom: `${(margensDoTimbradoSelecionado.bottom * 96) / 25.4}px`,
            zIndex: 2,
            color: '#000000',
            background: 'transparent',
            backgroundColor: 'transparent',
            textAlign: 'justify',
            padding: 0,
            fontSize: '14px',
            lineHeight: 1.6,
            wordBreak: 'normal',
            wordWrap: 'break-word',
            overflowWrap: 'break-word',
            fontFamily: "'Times New Roman', Times, 'Liberation Serif', serif",
          }}
          dangerouslySetInnerHTML={{
            __html: htmlDocumentoAtual,
          }}
        />

        {renderSignaturesAndSealOverlay(1, false)}
      </div>
    </div>
  )

  return (
    <div className="sec-doc-page">
      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes spin { 100% { transform: rotate(360deg); } }

        .sec-doc-page {
          padding: 4px 0 32px;
          background: #f8fafc;
          min-height: 100dvh;
          font-family: Inter, sans-serif;
          box-sizing: border-box;
          width: 100%;
          max-width: 100%;
        }

        .sec-doc-header {
          margin-bottom: 20px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .sec-doc-title {
          font-family: Outfit, sans-serif;
          font-weight: 900;
          font-size: clamp(1.45rem, 1.15rem + 1.4vw, 2rem);
          color: #0f172a;
          margin: 0;
          letter-spacing: -0.5px;
          line-height: 1.15;
          text-wrap: balance;
        }

        .sec-doc-tabs {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 6px;
          background: #fff;
          padding: 6px;
          border-radius: 14px;
          border: 1px solid #e2e8f0;
          box-shadow: 0 1px 3px rgba(0,0,0,0.05);
          width: 100%;
        }

        .sec-doc-tab-btn {
          min-height: 44px;
          padding: 8px 10px;
          border: none;
          border-radius: 9px;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.2s;
          display: flex;
          align-items: center;
          justify-content: center;
          text-align: center;
          line-height: 1.2;
        }

        .sec-doc-emitir-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 16px;
        }

        .sec-doc-modelos-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 16px;
        }

        .sec-doc-card {
          background: #fff;
          padding: 16px;
          border-radius: 16px;
          border: 1px solid #e2e8f0;
          box-shadow: 0 2px 4px rgba(0,0,0,0.03);
          min-width: 0;
        }

        .sec-doc-preview-sticky { position: static; }
        .sec-doc-historico-desktop { display: none; }
        .sec-doc-historico-mobile { display: flex; flex-direction: column; gap: 10px; }

        .sec-doc-modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(15, 23, 42, 0.7);
          backdrop-filter: blur(4px);
          -webkit-backdrop-filter: blur(4px);
          z-index: 9999;
          display: flex;
          align-items: flex-end;
          justify-content: center;
          padding: 0;
        }

        .sec-doc-modal-sheet {
          background: #fff;
          border-radius: 20px 20px 0 0;
          width: 100%;
          max-width: 860px;
          max-height: 94dvh;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.35);
        }

        .sec-doc-margem-sheet {
          background: #fff;
          padding: 18px 16px calc(18px + env(safe-area-inset-bottom, 0px));
          border-radius: 20px 20px 0 0;
          width: 100%;
          max-width: 920px;
          display: flex;
          flex-direction: column;
          gap: 20px;
          box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.35);
          max-height: 94dvh;
          overflow-y: auto;
          overscroll-behavior: contain;
        }

        .sec-doc-margem-controls {
          width: 100%;
          display: flex;
          flex-direction: column;
        }

        .sec-doc-sticky-mobile-bar {
          position: sticky;
          bottom: calc(10px + env(safe-area-inset-bottom, 0px));
          z-index: 25;
          background: rgba(255, 255, 255, 0.96);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          border: 1px solid #cbd5e1;
          border-radius: 14px;
          padding: 10px 12px;
          box-shadow: 0 10px 28px rgba(15, 23, 42, 0.16);
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }

        @media (min-width: 640px) {
          .sec-doc-tabs { display: inline-flex; flex-wrap: wrap; width: auto; gap: 8px; }
          .sec-doc-tab-btn { padding: 8px 16px; font-size: 13.5px; }
          .sec-doc-page { padding: 16px; }
          .sec-doc-card { padding: 20px; }
        }

        @media (min-width: 768px) {
          .sec-doc-page { padding: 24px; }
          .sec-doc-card { padding: 24px; }
          .sec-doc-historico-desktop { display: block; }
          .sec-doc-historico-mobile { display: none; }
          .sec-doc-modal-backdrop { align-items: center; padding: 20px; }
          .sec-doc-modal-sheet { border-radius: 20px; max-height: 92dvh; }
          .sec-doc-margem-sheet { flex-direction: row; padding: 28px; border-radius: 20px; gap: 32px; max-width: 96%; }
          .sec-doc-margem-controls { width: 340px; flex-shrink: 0; }
        }

        @media (min-width: 1024px) {
          .sec-doc-page { padding: 32px; }
          .sec-doc-header { flex-direction: row; justify-content: space-between; align-items: flex-end; margin-bottom: 32px; }
          .sec-doc-emitir-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 28px; align-items: start; }
          .sec-doc-modelos-grid { grid-template-columns: minmax(0, 1fr) 340px; gap: 24px; align-items: start; }
          .sec-doc-preview-sticky { position: sticky; top: 24px; }
          .sec-doc-sticky-mobile-bar { display: none; }
        }

        .sec-doc-page input,
        .sec-doc-page input[type="number"],
        .sec-doc-page input[type="text"],
        .sec-doc-page select,
        .sec-doc-page textarea,
        .sec-doc-page .form-input,
        .sec-doc-modal-sheet input,
        .sec-doc-margem-sheet input {
          color: #0f172a !important;
          background-color: #ffffff !important;
          font-size: 16px;
        }
        .sec-doc-page input::placeholder,
        .sec-doc-page textarea::placeholder {
          color: #94a3b8 !important;
        }

        .ql-container .ql-editor {
          min-height: 220px;
          font-family: inherit;
          font-size: 15px;
          word-break: break-word;
          overflow-wrap: anywhere;
          color: #000000 !important;
          background: #ffffff !important;
        }

        .documento-texto-overlay,
        .documento-texto-overlay *,
        .documento-texto-overlay p,
        .documento-texto-overlay span,
        .documento-texto-overlay div,
        .documento-texto-overlay h1,
        .documento-texto-overlay h2,
        .documento-texto-overlay h3,
        .documento-texto-overlay h4,
        .documento-texto-overlay h5,
        .documento-texto-overlay h6,
        .documento-texto-overlay strong,
        .documento-texto-overlay em,
        .documento-texto-overlay u,
        .documento-texto-overlay s,
        .documento-texto-overlay li {
          background: transparent !important;
          background-color: transparent !important;
        }

        .documento-texto-overlay p { margin: 0 0 0.85em 0; line-height: 1.6; color: #000000 !important; }
        .documento-texto-overlay p:last-child { margin-bottom: 0; }
        .documento-texto-overlay ul { list-style-type: disc; padding-left: 1.5em; margin: 0 0 0.85em 0; }
        .documento-texto-overlay ol { list-style-type: decimal; padding-left: 1.5em; margin: 0 0 0.85em 0; }
        .documento-texto-overlay li { color: #000000 !important; line-height: 1.6; margin-bottom: 0.25em; }
        .documento-texto-overlay h1, .documento-texto-overlay h2, .documento-texto-overlay h3, .documento-texto-overlay h4 {
          margin-top: 0; margin-bottom: 0.6em; font-weight: bold; color: #000000 !important;
        }

        .documento-texto-overlay .ql-align-center { text-align: center !important; }
        .documento-texto-overlay .ql-align-right { text-align: right !important; }
        .documento-texto-overlay .ql-align-justify { text-align: justify !important; }

        .documento-texto-overlay .ql-size-8px { font-size: 8px !important; }
        .documento-texto-overlay .ql-size-10px { font-size: 10px !important; }
        .documento-texto-overlay .ql-size-12px { font-size: 12px !important; }
        .documento-texto-overlay .ql-size-16px { font-size: 16px !important; }
        .documento-texto-overlay .ql-size-18px { font-size: 18px !important; }
        .documento-texto-overlay .ql-size-20px { font-size: 20px !important; }
        .documento-texto-overlay .ql-size-24px { font-size: 24px !important; }
        .documento-texto-overlay .ql-size-32px { font-size: 32px !important; }

        .documento-texto-overlay .ql-lineheight-1\\.0 { line-height: 1.0 !important; }
        .documento-texto-overlay .ql-lineheight-1\\.2 { line-height: 1.2 !important; }
        .documento-texto-overlay .ql-lineheight-1\\.5 { line-height: 1.5 !important; }
        .documento-texto-overlay .ql-lineheight-2\\.0 { line-height: 2.0 !important; }
        .documento-texto-overlay .ql-lineheight-2\\.5 { line-height: 2.5 !important; }
        .documento-texto-overlay .ql-lineheight-3\\.0 { line-height: 3.0 !important; }

        .ql-editor.ql-blank::before { color: #94a3b8 !important; font-style: italic; }
        .ql-toolbar.ql-snow { border: none !important; border-bottom: 1px solid #e2e8f0 !important; background: #f8fafc; color: #0f172a !important; display: flex; flex-wrap: wrap; gap: 4px; }
        .ql-snow .ql-stroke { stroke: #475569 !important; }
        .ql-snow .ql-fill { fill: #475569 !important; }
        .ql-snow .ql-picker { color: #334155 !important; }
        .ql-snow .ql-picker-options { background-color: #ffffff !important; color: #0f172a !important; z-index: 40 !important; }
        .ql-container.ql-snow { border: none !important; background: #ffffff !important; color: #000000 !important; }

        .ql-snow .ql-picker.ql-size .ql-picker-label::before,
        .ql-snow .ql-picker.ql-size .ql-picker-item::before { content: '14px'; }
        .ql-snow .ql-picker.ql-size .ql-picker-label[data-value="8px"]::before,
        .ql-snow .ql-picker.ql-size .ql-picker-item[data-value="8px"]::before { content: '8px'; }
        .ql-snow .ql-picker.ql-size .ql-picker-label[data-value="10px"]::before,
        .ql-snow .ql-picker.ql-size .ql-picker-item[data-value="10px"]::before { content: '10px'; }
        .ql-snow .ql-picker.ql-size .ql-picker-label[data-value="12px"]::before,
        .ql-snow .ql-picker.ql-size .ql-picker-item[data-value="12px"]::before { content: '12px'; }
        .ql-snow .ql-picker.ql-size .ql-picker-label[data-value="16px"]::before,
        .ql-snow .ql-picker.ql-size .ql-picker-item[data-value="16px"]::before { content: '16px'; }
        .ql-snow .ql-picker.ql-size .ql-picker-label[data-value="18px"]::before,
        .ql-snow .ql-picker.ql-size .ql-picker-item[data-value="18px"]::before { content: '18px'; }
        .ql-snow .ql-picker.ql-size .ql-picker-label[data-value="20px"]::before,
        .ql-snow .ql-picker.ql-size .ql-picker-item[data-value="20px"]::before { content: '20px'; }
        .ql-snow .ql-picker.ql-size .ql-picker-label[data-value="24px"]::before,
        .ql-snow .ql-picker.ql-size .ql-picker-item[data-value="24px"]::before { content: '24px'; }
        .ql-snow .ql-picker.ql-size .ql-picker-label[data-value="32px"]::before,
        .ql-snow .ql-picker.ql-size .ql-picker-item[data-value="32px"]::before { content: '32px'; }

        .ql-editor .ql-size-8px { font-size: 8px; }
        .ql-editor .ql-size-10px { font-size: 10px; }
        .ql-editor .ql-size-12px { font-size: 12px; }
        .ql-editor .ql-size-16px { font-size: 16px; }
        .ql-editor .ql-size-18px { font-size: 18px; }
        .ql-editor .ql-size-20px { font-size: 20px; }
        .ql-editor .ql-size-24px { font-size: 24px; }
        .ql-editor .ql-size-32px { font-size: 32px; }

        .ql-editor .ql-lineheight-1\\.0 { line-height: 1.0; }
        .ql-editor .ql-lineheight-1\\.2 { line-height: 1.2; }
        .ql-editor .ql-lineheight-1\\.5 { line-height: 1.5; }
        .ql-editor .ql-lineheight-2\\.0 { line-height: 2.0; }
        .ql-editor .ql-lineheight-2\\.5 { line-height: 2.5; }
        .ql-editor .ql-lineheight-3\\.0 { line-height: 3.0; }

        .ql-snow .ql-picker.ql-lineheight { width: 118px; }
        .ql-snow .ql-picker.ql-lineheight .ql-picker-label::before,
        .ql-snow .ql-picker.ql-lineheight .ql-picker-item::before { content: 'Espaço 1.5'; }
        .ql-snow .ql-picker.ql-lineheight .ql-picker-label[data-value="1.0"]::before,
        .ql-snow .ql-picker.ql-lineheight .ql-picker-item[data-value="1.0"]::before { content: 'Espaço 1.0'; }
        .ql-snow .ql-picker.ql-lineheight .ql-picker-label[data-value="1.2"]::before,
        .ql-snow .ql-picker.ql-lineheight .ql-picker-item[data-value="1.2"]::before { content: 'Espaço 1.2'; }
        .ql-snow .ql-picker.ql-lineheight .ql-picker-label[data-value="1.5"]::before,
        .ql-snow .ql-picker.ql-lineheight .ql-picker-item[data-value="1.5"]::before { content: 'Espaço 1.5'; }
        .ql-snow .ql-picker.ql-lineheight .ql-picker-label[data-value="2.0"]::before,
        .ql-snow .ql-picker.ql-lineheight .ql-picker-item[data-value="2.0"]::before { content: 'Espaço 2.0'; }
        .ql-snow .ql-picker.ql-lineheight .ql-picker-label[data-value="2.5"]::before,
        .ql-snow .ql-picker.ql-lineheight .ql-picker-item[data-value="2.5"]::before { content: 'Espaço 2.5'; }
        .ql-snow .ql-picker.ql-lineheight .ql-picker-label[data-value="3.0"]::before,
        .ql-snow .ql-picker.ql-lineheight .ql-picker-item[data-value="3.0"]::before { content: 'Espaço 3.0'; }

        @media screen {
          #secretaria-doc-print-root { display: none !important; }
        }

        @media print {
          @page { size: A4 portrait; margin: 0mm !important; }

          body.printing-secretaria-doc,
          html:has(body.printing-secretaria-doc) {
            margin: 0 !important;
            padding: 0 !important;
            width: 210mm !important;
            height: 297mm !important;
            background: #ffffff !important;
            overflow: hidden !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }

          body.printing-secretaria-doc > *:not(#secretaria-doc-print-root) {
            display: none !important;
            visibility: hidden !important;
          }

          body.printing-secretaria-doc #secretaria-doc-print-root {
            display: block !important;
            position: relative !important;
            width: 210mm !important;
            height: 297mm !important;
            max-height: 297mm !important;
            overflow: hidden !important;
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            page-break-after: avoid !important;
            page-break-inside: avoid !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          body.printing-secretaria-doc #secretaria-doc-print-root .print-timbrado-bg {
            position: absolute !important;
            top: 0 !important;
            left: 0 !important;
            width: 210mm !important;
            height: 297mm !important;
            object-fit: fill !important;
            z-index: 1 !important;
            display: block !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          body.printing-secretaria-doc #secretaria-doc-print-root .documento-texto-overlay {
            position: absolute !important;
            z-index: 2 !important;
            font-size: 14px !important;
            line-height: 1.6 !important;
            color: #000000 !important;
            font-family: 'Times New Roman', Times, 'Liberation Serif', serif !important;
            text-align: justify !important;
            overflow: hidden !important;
          }
        }
      ` }} />

      {/* Header */}
      <div className="sec-doc-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <FileText size={18} style={{ color: '#2563eb' }} />
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#2563eb', textTransform: 'uppercase', letterSpacing: '1px' }}>Secretaria</span>
          </div>
          <h1 className="sec-doc-title">Gerador de Documentos</h1>
          <p style={{ fontSize: 13.5, color: '#64748b', margin: '4px 0 0 0', lineHeight: 1.4 }}>
            Crie, assine digitalmente com validade jurídica e imprima em papel timbrado.
          </p>
        </div>

        <div className="sec-doc-tabs" role="tablist" aria-label="Seções do gerador de documentos">
          <button
            role="tab"
            aria-selected={activeTab === 'emitir'}
            onClick={() => setActiveTab('emitir')}
            className="sec-doc-tab-btn"
            style={{ background: activeTab === 'emitir' ? '#2563eb' : 'transparent', color: activeTab === 'emitir' ? '#fff' : '#64748b' }}
          >
            Emitir Documento
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'modelos'}
            onClick={() => setActiveTab('modelos')}
            className="sec-doc-tab-btn"
            style={{ background: activeTab === 'modelos' ? '#2563eb' : 'transparent', color: activeTab === 'modelos' ? '#fff' : '#64748b' }}
          >
            Modelos (IA)
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'timbrados'}
            onClick={() => setActiveTab('timbrados')}
            className="sec-doc-tab-btn"
            style={{ background: activeTab === 'timbrados' ? '#2563eb' : 'transparent', color: activeTab === 'timbrados' ? '#fff' : '#64748b' }}
          >
            Papéis Timbrados
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'historico'}
            onClick={() => { setActiveTab('historico'); fetchEmitidos() }}
            className="sec-doc-tab-btn"
            style={{ background: activeTab === 'historico' ? '#2563eb' : 'transparent', color: activeTab === 'historico' ? '#fff' : '#64748b' }}
          >
            Histórico
          </button>
        </div>
      </div>

      {/* ── TAB: HISTÓRICO DE EMITIDOS ──────────────────────────────────────── */}
      {activeTab === 'historico' && (
        <div className="sec-doc-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a', margin: 0 }}>Histórico de Documentos Emitidos</h2>
              <p style={{ fontSize: '13.5px', color: '#64748b', margin: '4px 0 0 0' }}>Registro auditável de declarações e documentos oficiais emitidos pela Secretaria.</p>
            </div>
            <button
              onClick={fetchEmitidos}
              style={{ minHeight: 42, padding: '8px 16px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '13.5px', fontWeight: 600, color: '#0f172a', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <RefreshCw size={15} /> Atualizar
            </button>
          </div>

          {loadingEmitidos ? (
            <div style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>Carregando histórico...</div>
          ) : documentosEmitidos.length === 0 ? (
            <div style={{ padding: '40px 16px', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 12, border: '1px dashed #cbd5e1' }}>
              Nenhum documento emitido registrado até o momento.
            </div>
          ) : (
            <>
              <div className="sec-doc-historico-mobile">
                {documentosEmitidos.map((doc: any) => (
                  <div key={doc.id} style={{ padding: '14px', borderRadius: '12px', border: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                      <div style={{ fontWeight: 700, fontSize: '14.5px', color: '#0f172a' }}>
                        {doc.documento_tipo || 'Documento'}
                      </div>
                      {doc.protocolo && (
                        <span style={{ fontSize: '11px', fontFamily: 'monospace', fontWeight: 700, background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '2px 7px', borderRadius: '6px', flexShrink: 0 }}>
                          {doc.protocolo}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#64748b' }}>
                      Aluno: <strong style={{ color: '#0f172a' }}>{doc.aluno_nome || doc.aluno_id || '—'}</strong> • {doc.data_emissao ? new Date(doc.data_emissao).toLocaleString('pt-BR') : '—'}
                    </div>
                    {Array.isArray(doc.representantes) && doc.representantes.length > 0 && (
                      <div style={{ fontSize: '12px', color: '#475569' }}>
                        Assinado por: <strong>{doc.representantes.map((r: any) => r.nome).join(', ')}</strong>
                      </div>
                    )}
                    {doc.protocolo && (
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '2px' }}>
                        <a
                          href={`/validar-assinatura/${encodeURIComponent(doc.protocolo)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ minHeight: 36, padding: '6px 10px', borderRadius: '8px', background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', fontSize: '12px', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                        >
                          <ShieldCheck size={14} /> Validar
                        </a>
                        {doc.storagePdfPath && (
                          <a
                            href={`/api/matriculas/digital/pdf/${encodeURIComponent(doc.protocolo)}?download=1`}
                            style={{ minHeight: 36, padding: '6px 10px', borderRadius: '8px', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1d4ed8', fontSize: '12px', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                          >
                            <Download size={14} /> PDF Selado
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="sec-doc-historico-desktop" role="region" tabIndex={0} aria-label="Tabela de documentos emitidos" style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                      <th style={{ padding: '12px 16px', fontWeight: 700, color: '#475569' }}>Data / Protocolo</th>
                      <th style={{ padding: '12px 16px', fontWeight: 700, color: '#475569' }}>Tipo de Documento</th>
                      <th style={{ padding: '12px 16px', fontWeight: 700, color: '#475569' }}>Aluno</th>
                      <th style={{ padding: '12px 16px', fontWeight: 700, color: '#475569' }}>Representantes</th>
                      <th style={{ padding: '12px 16px', fontWeight: 700, color: '#475569' }}>Validade / PDF</th>
                    </tr>
                  </thead>
                  <tbody>
                    {documentosEmitidos.map((doc: any) => (
                      <tr key={doc.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '12px 16px', color: '#64748b' }}>
                          <div>{doc.data_emissao ? new Date(doc.data_emissao).toLocaleString('pt-BR') : '—'}</div>
                          {doc.protocolo && (
                            <span style={{ fontSize: '11px', fontFamily: 'monospace', fontWeight: 700, color: '#1d4ed8' }}>{doc.protocolo}</span>
                          )}
                        </td>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: '#0f172a' }}>{doc.documento_tipo || 'Documento'}</td>
                        <td style={{ padding: '12px 16px', color: '#334155' }}>{doc.aluno_nome || doc.aluno_id || '—'}</td>
                        <td style={{ padding: '12px 16px', color: '#475569', fontSize: '12px' }}>
                          {Array.isArray(doc.representantes) && doc.representantes.length > 0
                            ? doc.representantes.map((r: any) => r.nome).join(', ')
                            : (doc.emitido_por || 'Secretaria')}
                        </td>
                        <td style={{ padding: '12px 16px' }}>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {doc.protocolo ? (
                              <>
                                <a
                                  href={`/validar-assinatura/${encodeURIComponent(doc.protocolo)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ padding: '5px 9px', borderRadius: '7px', background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', fontSize: '11.5px', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                >
                                  <ShieldCheck size={13} /> Validar
                                </a>
                                {doc.storagePdfPath && (
                                  <a
                                    href={`/api/matriculas/digital/pdf/${encodeURIComponent(doc.protocolo)}?download=1`}
                                    style={{ padding: '5px 9px', borderRadius: '7px', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1d4ed8', fontSize: '11.5px', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                  >
                                    <Download size={13} /> PDF
                                  </a>
                                )}
                              </>
                            ) : (
                              <span style={{ fontSize: '12px', color: '#94a3b8' }}>Sem protocolo</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── TAB: GESTÃO DE TIMBRADOS ────────────────────────────────────────── */}
      {activeTab === 'timbrados' && (
        <div className="sec-doc-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a', margin: 0 }}>Gestão de Timbrados (Backgrounds)</h2>
              <p style={{ fontSize: '13.5px', color: '#64748b', margin: '4px 0 0 0' }}>Configure a imagem de fundo A4 e ajuste as margens de impressão para cada modelo.</p>
            </div>
            <label style={{ cursor: 'pointer', minHeight: 44, padding: '10px 18px', background: '#0f172a', color: '#fff', borderRadius: '10px', fontSize: '13.5px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 12px rgba(15,23,42,0.15)' }}>
              <Upload size={16} /> Enviar Novo Fundo
              <input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }} onChange={handleUploadTimbrado} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(220px, 100%), 1fr))', gap: '16px' }}>
            {loadingTimbrados ? (
              <div style={{ gridColumn: '1 / -1', padding: '40px', textAlign: 'center', color: '#64748b' }}>
                <div style={{ width: 24, height: 24, border: '3px solid #2563eb', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite', margin: '0 auto 12px auto' }} />
                Carregando papéis timbrados...
              </div>
            ) : timbrados.length === 0 ? (
              <div style={{ gridColumn: '1 / -1', padding: '40px 16px', textAlign: 'center', background: '#f8fafc', borderRadius: '12px', border: '1px dashed #cbd5e1' }}>
                <Upload size={36} color="#94a3b8" style={{ margin: '0 auto 12px auto' }} />
                <p style={{ fontSize: '15px', fontWeight: 600, color: '#0f172a', margin: '0 0 4px 0' }}>Nenhum timbrado cadastrado</p>
                <p style={{ fontSize: '13px', color: '#64748b', margin: 0 }}>Envie a imagem do cabeçalho/rodapé da sua escola em formato A4.</p>
              </div>
            ) : timbrados.map(t => {
              const currentM = getTimbradoMargensAtual(t.name)
              return (
                <div key={t.name} style={{ border: '1px solid #e2e8f0', borderRadius: '14px', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#fff', boxShadow: '0 2px 4px rgba(0,0,0,0.04)' }}>
                  <div style={{ height: '240px', background: '#f8fafc', display: 'flex', justifyContent: 'center', alignItems: 'center', backgroundImage: `url(${t.url})`, backgroundSize: 'contain', backgroundRepeat: 'no-repeat', backgroundPosition: 'center', borderBottom: '1px solid #f1f5f9', position: 'relative' }}>
                    <div style={{ position: 'absolute', bottom: 8, left: 8, background: 'rgba(15,23,42,0.75)', backdropFilter: 'blur(8px)', color: '#fff', padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 600 }}>
                      Topo: {currentM.top}mm • Fundo: {currentM.bottom}mm
                    </div>
                  </div>
                  <div style={{ padding: '12px', background: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: '1 1 110px', minWidth: 0 }} title={t.name}>
                      {t.name.substring(14) || t.name}
                    </span>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        onClick={() => {
                          setTimbradoParaMargem(t)
                          setMargensTemp(getTimbradoMargensAtual(t.name))
                          setMargemModalOpen(true)
                        }}
                        style={{ minHeight: 38, padding: '6px 10px', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#2563eb', borderRadius: '8px', cursor: 'pointer', fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}
                        title="Ajustar Margens"
                      >
                        <Sliders size={14} /> Margens
                      </button>
                      <button
                        onClick={() => handleDeleteTimbrado(t.name)}
                        aria-label="Excluir fundo timbrado"
                        style={{ minWidth: 38, minHeight: 38, padding: '6px 8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#ef4444', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        title="Excluir Fundo"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── TAB: GERENCIADOR DE MODELOS COM IA ───────────────────────────────── */}
      {activeTab === 'modelos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="sec-doc-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
              <div style={{ minWidth: 0 }}>
                <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <FileText size={20} color="#2563eb" /> Modelos Cadastrados
                </h2>
                <p style={{ fontSize: '13.5px', color: '#64748b', margin: '4px 0 0 0' }}>Selecione um modelo abaixo para editar ou crie um novo usando a IA.</p>
              </div>
              <button
                onClick={() => setModeloAtual({ titulo: '', conteudo: '' })}
                style={{ minHeight: 44, padding: '8px 16px', background: '#f8fafc', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <Plus size={16} /> Criar Novo Modelo
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(250px, 100%), 1fr))', gap: '12px' }}>
              {(!modelosDB || modelosDB.length === 0) ? (
                <div style={{ gridColumn: '1 / -1', padding: '32px 16px', textAlign: 'center', background: '#f8fafc', borderRadius: '12px', border: '1px dashed #cbd5e1' }}>
                  <FileSignature size={32} color="#94a3b8" style={{ margin: '0 auto 12px auto' }} />
                  <p style={{ fontSize: '14px', color: '#64748b', margin: 0, fontWeight: 500 }}>Nenhum modelo salvo ainda.</p>
                </div>
              ) : (
                modelosDB.map(m => (
                  <div key={m.id} style={{ display: 'flex', flexDirection: 'column', padding: '14px', background: modeloAtual.id === m.id ? '#eff6ff' : '#fff', borderRadius: '12px', border: modeloAtual.id === m.id ? '2px solid #2563eb' : '1px solid #e2e8f0', boxShadow: modeloAtual.id === m.id ? '0 4px 12px rgba(37, 99, 235, 0.1)' : '0 1px 3px rgba(0,0,0,0.05)' }}>
                    <div style={{ marginBottom: '12px' }}>
                      <span style={{ fontSize: '14.5px', fontWeight: 700, color: '#0f172a', lineHeight: '1.35', display: 'block', overflowWrap: 'break-word' }}>{m.titulo}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', marginTop: 'auto' }}>
                      <button
                        onClick={() => {
                          let cont = m.conteudo || ''
                          if (!cont.includes('<p>') && !cont.includes('<br>')) {
                            cont = cont.replace(/<</g, '&lt;&lt;').replace(/>>/g, '&gt;&gt;').split('\n').map(l => l.trim() ? `<p>${l}</p>` : '<p><br></p>').join('')
                          }
                          setModeloAtual({ ...m, conteudo: cont })
                        }}
                        style={{ flex: 1, minHeight: 40, padding: '8px', background: modeloAtual.id === m.id ? '#2563eb' : '#f8fafc', color: modeloAtual.id === m.id ? '#fff' : '#334155', border: modeloAtual.id === m.id ? 'none' : '1px solid #cbd5e1', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '6px' }}
                      >
                        <FileSignature size={14} /> {modeloAtual.id === m.id ? 'Editando...' : 'Editar'}
                      </button>
                      <button
                        onClick={() => handleDeleteModelo(m.id)}
                        aria-label={`Excluir modelo ${m.titulo}`}
                        style={{ minWidth: 40, minHeight: 40, padding: '8px', background: '#fff', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '8px', cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center' }}
                        title="Excluir"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="sec-doc-modelos-grid">
            <div className="sec-doc-card">
              <h2 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 14px 0', color: '#0f172a', overflowWrap: 'break-word' }}>
                {modeloAtual.id ? `Editar Modelo: ${modeloAtual.titulo}` : 'Criar Novo Modelo de Documento'}
              </h2>

              <input
                className="form-input"
                style={{ width: '100%', marginBottom: '14px', padding: '12px', minHeight: 46, borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '16px', fontWeight: 600, color: '#0f172a', background: '#ffffff', boxSizing: 'border-box' }}
                placeholder="Título do Documento (Ex: Declaração de Matrícula)"
                value={modeloAtual.titulo}
                onChange={e => setModeloAtual({ ...modeloAtual, titulo: e.target.value })}
              />

              <div style={{ background: '#f5f3ff', padding: '14px', borderRadius: '12px', border: '1px solid #ddd6fe', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                  <Sparkles size={18} style={{ color: '#7c3aed', flexShrink: 0 }} />
                  <span style={{ fontWeight: 700, color: '#5b21b6', fontSize: '13.5px' }}>Redigir com Inteligência Artificial Gemini</span>
                </div>
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <input
                    className="form-input"
                    style={{ flex: '1 1 200px', minWidth: 0, minHeight: 44, padding: '10px 14px', borderRadius: '8px', border: '1px solid #c4b5fd', fontSize: '16px', background: '#ffffff', color: '#0f172a', fontWeight: 500, boxSizing: 'border-box' }}
                    placeholder="Ex: Gere uma declaração de transferência..."
                    value={promptIA}
                    onChange={e => setPromptIA(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleGerarComIA()}
                  />
                  <button
                    onClick={handleGerarComIA}
                    disabled={isGeneratingAI || !promptIA.trim()}
                    style={{ minHeight: 44, flex: '0 1 auto', padding: '10px 18px', background: '#7c3aed', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 600, fontSize: '14px', cursor: (isGeneratingAI || !promptIA.trim()) ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', opacity: !promptIA.trim() ? 0.7 : 1 }}
                  >
                    {isGeneratingAI ? (
                      <>
                        <div style={{ width: 16, height: 16, border: '2px solid #fff', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
                        Gerando...
                      </>
                    ) : (
                      <>
                        <Wand2 size={16} /> Gerar Texto
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div style={{ background: '#fff', borderRadius: '10px', border: '1px solid #cbd5e1' }}>
                <ReactQuill
                  theme="snow"
                  modules={quillModules}
                  value={modeloAtual.conteudo}
                  onChange={(val, delta, source) => {
                    if (source === 'user') {
                      setModeloAtual(prev => ({ ...prev, conteudo: val }))
                    }
                  }}
                  placeholder="Escreva aqui o conteúdo do documento. Toque nas variáveis para copiar e colar..."
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px', gap: '10px', flexWrap: 'wrap' }}>
                <button onClick={() => setModeloAtual({ titulo: '', conteudo: '' })} style={{ minHeight: 44, padding: '10px 16px', background: 'transparent', color: '#64748b', border: '1px solid #cbd5e1', borderRadius: '8px', fontWeight: 600, fontSize: '14px', cursor: 'pointer' }}>
                  Limpar
                </button>
                {modeloAtual.id && (
                  <button onClick={handleSaveAsNew} style={{ minHeight: 44, padding: '10px 16px', background: '#f8fafc', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '8px', fontWeight: 600, fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Copy size={16} /> Salvar como Novo
                  </button>
                )}
                <button onClick={handleSaveModelo} style={{ minHeight: 44, padding: '10px 20px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 12px rgba(37,99,235,0.25)' }}>
                  <Save size={16} /> {modeloAtual.id ? 'Salvar Alterações' : 'Salvar Modelo'}
                </button>
              </div>
            </div>

            <div className="sec-doc-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ fontWeight: 700, fontSize: 16, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileSignature size={18} color="#2563eb" /> Variáveis Inteligentes
              </div>
              <p style={{ fontSize: '13px', color: '#64748b', margin: 0, lineHeight: '1.5' }}>
                Toque em qualquer variável para copiar:
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px', overflowY: 'auto', maxHeight: '560px', overscrollBehavior: 'contain', paddingRight: '2px' }}>
                <div style={{ padding: '12px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontWeight: 700, color: '#1e3a8a', marginBottom: '8px', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Dados do Aluno</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {['<<aluno>>', '<<matricula>>', '<<cpf>>', '<<rg>>', '<<turma>>', '<<serie>>', '<<turno>>', '<<status>>', '<<data_nascimento>>', '<<telefone_aluno>>', '<<email_aluno>>', '<<unidade>>', '<<ano_letivo>>'].map(v => (
                      <button key={v} onClick={() => copiarVariavel(v)} style={{ minHeight: 34, padding: '5px 9px', background: copiedVar === v ? '#10b981' : '#eff6ff', color: copiedVar === v ? '#fff' : '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '6px', fontSize: '11.5px', fontFamily: 'monospace', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {copiedVar === v ? <Check size={12} /> : <Copy size={11} />}
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ padding: '12px', background: '#f0fdf4', borderRadius: '10px', border: '1px solid #dcfce7' }}>
                  <div style={{ fontWeight: 700, color: '#14532d', marginBottom: '8px', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Família e Responsáveis</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {['<<responsavel_nome>>', '<<responsavel_financeiro>>', '<<responsavel_pedagogico>>', '<<cpf_responsavel>>', '<<pai>>', '<<mae>>'].map(v => (
                      <button key={v} onClick={() => copiarVariavel(v)} style={{ minHeight: 34, padding: '5px 9px', background: copiedVar === v ? '#10b981' : '#f0fdf4', color: copiedVar === v ? '#fff' : '#15803d', border: '1px solid #bbf7d0', borderRadius: '6px', fontSize: '11.5px', fontFamily: 'monospace', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {copiedVar === v ? <Check size={12} /> : <Copy size={11} />}
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ padding: '12px', background: '#eff6ff', borderRadius: '10px', border: '1px solid #dbeafe' }}>
                  <div style={{ fontWeight: 700, color: '#1e40af', marginBottom: '8px', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Escola & Representante</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {['<<representante_nome>>', '<<representante_cargo>>', '<<representante_cpf>>', '<<razao_social>>', '<<cnpj_escola>>', '<<protocolo>>'].map(v => (
                      <button key={v} onClick={() => copiarVariavel(v)} style={{ minHeight: 34, padding: '5px 9px', background: copiedVar === v ? '#10b981' : '#fff', color: copiedVar === v ? '#fff' : '#1d4ed8', border: '1px solid #93c5fd', borderRadius: '6px', fontSize: '11.5px', fontFamily: 'monospace', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {copiedVar === v ? <Check size={12} /> : <Copy size={11} />}
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ padding: '12px', background: '#faf5ff', borderRadius: '10px', border: '1px solid #f3e8ff' }}>
                  <div style={{ fontWeight: 700, color: '#581c87', marginBottom: '8px', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Datas e Local</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {['<<data_atual_str>>', '<<data_atual_num>>', '<<hora_atual>>', '<<cidade_data>>'].map(v => (
                      <button key={v} onClick={() => copiarVariavel(v)} style={{ minHeight: 34, padding: '5px 9px', background: copiedVar === v ? '#10b981' : '#faf5ff', color: copiedVar === v ? '#fff' : '#7e22ce', border: '1px solid #e9d5ff', borderRadius: '6px', fontSize: '11.5px', fontFamily: 'monospace', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {copiedVar === v ? <Check size={12} /> : <Copy size={11} />}
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB: EMISSÃO DE DOCUMENTOS ──────────────────────────────────────── */}
      {activeTab === 'emitir' && (
        <div className="sec-doc-emitir-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>

            {/* Bloco 1: Selecionar Aluno */}
            <div className="sec-doc-card">
              <div style={{ fontWeight: 800, fontSize: 16, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <span style={{ width: 24, height: 24, borderRadius: '50%', background: '#2563eb', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', flexShrink: 0 }}>1</span>
                Selecione o Aluno
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 0 }}>
                  <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8', pointerEvents: 'none' }} />
                  <input
                    className="form-input"
                    style={{ width: '100%', paddingLeft: 38, paddingRight: 12, height: '46px', borderRadius: '10px', background: '#ffffff', border: '1px solid #cbd5e1', fontSize: '16px', color: '#0f172a', fontWeight: 500, boxSizing: 'border-box' }}
                    placeholder="Buscar por nome ou matrícula..."
                    value={search}
                    onChange={e => { setSearch(e.target.value); setHasSearched(false); setAlunoSel(null) }}
                    onKeyDown={e => e.key === 'Enter' && search && handleBuscarAlunos()}
                  />
                </div>
                <button
                  onClick={handleBuscarAlunos}
                  disabled={!search.trim() || isSearchingDB}
                  style={{ height: '46px', padding: '0 18px', background: search.trim() ? '#2563eb' : '#cbd5e1', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 700, cursor: (search.trim() && !isSearchingDB) ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontSize: '14px', flexShrink: 0 }}
                >
                  {isSearchingDB ? (
                    <>
                      <div style={{ width: 16, height: 16, border: '2px solid #fff', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
                      Buscando...
                    </>
                  ) : 'Buscar'}
                </button>
              </div>

              {hasSearched && alunosEncontrados.length > 0 && !alunoSel && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 260, overflowY: 'auto', overscrollBehavior: 'contain', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '6px', background: '#fff', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
                  {alunosEncontrados.map(a => (
                    <button
                      type="button"
                      key={a.id}
                      onClick={() => { setAlunoSel(a); setSearch(''); setHasSearched(false) }}
                      style={{ width: '100%', textAlign: 'left', border: 'none', padding: '10px 12px', borderRadius: '8px', cursor: 'pointer', background: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', minHeight: 50 }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', overflowWrap: 'break-word' }}>{a.nome}</div>
                        <div style={{ fontSize: 12, color: '#64748b', marginTop: '2px', overflowWrap: 'break-word' }}>Matrícula: {a.matricula || a.id} • Turma: {a.turma || 'Sem turma'}</div>
                      </div>
                      <span style={{ fontSize: '12px', color: '#2563eb', fontWeight: 700, flexShrink: 0 }}>Selecionar →</span>
                    </button>
                  ))}
                </div>
              )}

              {hasSearched && alunosEncontrados.length === 0 && !alunoSel && (
                <div style={{ padding: '14px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', color: '#dc2626', fontSize: '13.5px', textAlign: 'center' }}>
                  Nenhum aluno encontrado para &ldquo;{search}&rdquo;.
                </div>
              )}

              {alunoSel && (
                <div style={{ padding: '12px 14px', background: '#eff6ff', border: '1.5px solid #93c5fd', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 800, color: '#1e3a8a', fontSize: '15px', overflowWrap: 'break-word' }}>{alunoSel.nome}</div>
                    <div style={{ fontSize: '12.5px', color: '#2563eb', marginTop: '2px', overflowWrap: 'break-word' }}>
                      Matrícula: <strong>{alunoSel.matricula || alunoSel.id}</strong> • Turma: <strong>{alunoSel.turma_nome || alunoSel.turma || 'Não enturmado'}</strong>
                    </div>
                  </div>
                  <button
                    onClick={() => setAlunoSel(null)}
                    aria-label="Remover aluno selecionado"
                    style={{ background: '#dbeafe', border: 'none', color: '#1d4ed8', cursor: 'pointer', minWidth: 40, minHeight: 40, borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                    title="Remover aluno"
                  >
                    <X size={18} />
                  </button>
                </div>
              )}
            </div>

            {/* Bloco 2: Selecionar Timbrado */}
            <div className="sec-doc-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ fontWeight: 800, fontSize: 16, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ width: 24, height: 24, borderRadius: '50%', background: '#2563eb', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', flexShrink: 0 }}>2</span>
                  Selecione o Timbrado
                </div>
                {timbradoSelUrl && (
                  <button
                    onClick={() => {
                      const tObj = timbrados.find(t => t.url === timbradoSelUrl)
                      if (tObj) {
                        setTimbradoParaMargem(tObj)
                        setMargensTemp(getTimbradoMargensAtual(tObj.name))
                        setMargemModalOpen(true)
                      }
                    }}
                    style={{ minHeight: 36, padding: '6px 10px', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', color: '#2563eb', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' }}
                  >
                    <Sliders size={14} /> Ajustar Margens
                  </button>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(115px, 100%), 1fr))', gap: '12px' }}>
                {timbrados.map(t => {
                  const isSelected = timbradoSelUrl === t.url
                  return (
                    <button
                      type="button"
                      key={t.name}
                      onClick={() => setTimbradoSelUrl(t.url)}
                      aria-label={`Selecionar timbrado ${t.name.substring(14) || t.name}`}
                      style={{
                        aspectRatio: '210 / 297',
                        width: '100%',
                        borderRadius: '12px',
                        border: isSelected ? '2.5px solid #2563eb' : '1px solid #cbd5e1',
                        backgroundImage: `url(${t.url})`,
                        backgroundSize: 'contain',
                        backgroundRepeat: 'no-repeat',
                        backgroundPosition: 'center',
                        cursor: 'pointer',
                        position: 'relative',
                        backgroundColor: '#f8fafc',
                        boxShadow: isSelected ? '0 4px 12px rgba(37,99,235,0.2)' : 'none',
                        padding: 0,
                      }}
                    >
                      {isSelected && (
                        <div style={{ position: 'absolute', top: 6, right: 6, background: '#2563eb', color: '#fff', borderRadius: '50%', width: 22, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 4px rgba(0,0,0,0.2)' }}>
                          <Check size={14} strokeWidth={3} />
                        </div>
                      )}
                    </button>
                  )
                })}
                {timbrados.length === 0 && !loadingTimbrados && (
                  <p style={{ gridColumn: '1 / -1', fontSize: '14px', color: '#64748b', margin: 0 }}>
                    Nenhum timbrado cadastrado. Acesse a aba &ldquo;Papéis Timbrados&rdquo; para enviar um.
                  </p>
                )}
              </div>
            </div>

            {/* Bloco 3: Selecionar Modelo */}
            <div className="sec-doc-card">
              <div style={{ fontWeight: 800, fontSize: 16, color: '#0f172a', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ width: 24, height: 24, borderRadius: '50%', background: '#2563eb', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', flexShrink: 0 }}>3</span>
                Selecione o Modelo de Documento
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(200px, 100%), 1fr))', gap: '10px' }}>
                {(modelosDB || []).map(m => {
                  const isSelected = modeloSelId === m.id
                  return (
                    <button
                      key={m.id}
                      onClick={() => setModeloSelId(m.id)}
                      style={{
                        minHeight: 54,
                        padding: '12px',
                        textAlign: 'left',
                        background: isSelected ? '#eff6ff' : '#fff',
                        border: isSelected ? '2px solid #2563eb' : '1px solid #e2e8f0',
                        borderRadius: '12px',
                        cursor: 'pointer',
                        color: '#0f172a',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        boxShadow: isSelected ? '0 4px 10px rgba(37,99,235,0.12)' : 'none'
                      }}
                    >
                      <div style={{ width: '34px', height: '34px', borderRadius: '8px', background: isSelected ? '#bfdbfe' : '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <FileText size={17} color={isSelected ? '#1d4ed8' : '#64748b'} />
                      </div>
                      <div style={{ fontWeight: isSelected ? 800 : 600, fontSize: '13.5px', lineHeight: '1.3', overflowWrap: 'break-word', minWidth: 0 }}>
                        {m.titulo}
                      </div>
                    </button>
                  )
                })}
                {(!modelosDB || modelosDB.length === 0) && (
                  <div style={{ gridColumn: '1 / -1', padding: '24px 16px', textAlign: 'center', background: '#f8fafc', borderRadius: '12px', border: '1px dashed #cbd5e1' }}>
                    <p style={{ fontSize: '14px', color: '#64748b', margin: 0 }}>Nenhum modelo cadastrado. Acesse a aba &ldquo;Modelos (IA)&rdquo; para criar um.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Bloco 4: Assinatura de Representantes & Validade Judicial */}
            <div className="sec-doc-card" style={{ borderColor: judicialEnabled ? '#bfdbfe' : '#e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: judicialEnabled ? '14px' : '0' }}>
                <div style={{ fontWeight: 800, fontSize: 16, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ width: 24, height: 24, borderRadius: '50%', background: judicialEnabled ? '#059669' : '#94a3b8', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', flexShrink: 0 }}>4</span>
                  Assinatura & Validade Judicial
                </div>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 700, color: judicialEnabled ? '#065f46' : '#64748b', background: judicialEnabled ? '#ecfdf5' : '#f1f5f9', padding: '6px 12px', borderRadius: '999px', border: `1px solid ${judicialEnabled ? '#a7f3d0' : '#cbd5e1'}` }}>
                  <input
                    type="checkbox"
                    checked={judicialEnabled}
                    onChange={e => setJudicialEnabled(e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: '#059669' }}
                  />
                  {judicialEnabled ? 'Ativada (PKCS#7 + QR)' : 'Desativada'}
                </label>
              </div>

              {judicialEnabled && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ padding: '10px 12px', background: '#eff6ff', borderRadius: '10px', border: '1px solid #bfdbfe', fontSize: '12.5px', color: '#1e3a8a', display: 'flex', alignItems: 'flex-start', gap: '8px', lineHeight: 1.4 }}>
                    <ShieldCheck size={17} style={{ flexShrink: 0, marginTop: 1, color: '#2563eb' }} />
                    <span>
                      Gera protocolo único <strong>IMP-DOC</strong>, hash <strong>SHA-256</strong>, QR Code público em <strong>/validar-assinatura</strong> e assinatura criptográfica <strong>PKCS#7 (/ByteRange)</strong> no PDF (Lei 14.063/2020 e MP 2.200-2/2001).
                    </span>
                  </div>

                  {/* Unidade / CNPJ Emissora */}
                  {unidadesEscola.length > 0 && (
                    <div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                        <Building2 size={14} color="#2563eb" /> Unidade / CNPJ Emissor:
                      </label>
                      <select
                        value={unidadeAtual?.id || ''}
                        onChange={e => {
                          const nextId = e.target.value
                          setUnidadeSelId(nextId)
                          const nextU = unidadesEscola.find(u => u.id === nextId)
                          const defSig = nextU?.signatarios?.find(s => s.padrao) || nextU?.signatarios?.[0]
                          setSelectedSignerIds(defSig ? [defSig.id] : [])
                        }}
                        style={{ width: '100%', minHeight: 44, padding: '8px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '15px', fontWeight: 600, color: '#0f172a', background: '#fff' }}
                      >
                        {unidadesEscola.map(u => (
                          <option key={u.id} value={u.id}>
                            {(u.segmento ? `${u.segmento} — ` : '')}{u.razaoSocial} ({u.cnpj})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Lista de Representantes */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                      <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#334155' }}>
                        Representantes Assinantes ({signatariosSelecionados.length} selecionado{signatariosSelecionados.length === 1 ? '' : 's'}):
                      </span>
                      <button
                        type="button"
                        onClick={() => setNewSignerModalOpen(true)}
                        style={{ minHeight: 34, padding: '5px 10px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '12px', fontWeight: 700, color: '#0f172a', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                      >
                        <UserPlus size={14} color="#2563eb" /> Novo Representante
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {signatariosDaUnidade.map(sig => {
                        const isSel = selectedSignerIds.includes(sig.id)
                        const previewPng = getResolvedSignaturePng(sig)
                        return (
                          <div
                            key={sig.id}
                            style={{
                              padding: '10px 12px',
                              borderRadius: '12px',
                              border: isSel ? '2px solid #2563eb' : '1px solid #e2e8f0',
                              background: isSel ? '#eff6ff' : '#fff',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '8px',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', flex: '1 1 200px', minWidth: 0 }}>
                                <input
                                  type="checkbox"
                                  checked={isSel}
                                  onChange={() => toggleSignerSelection(sig.id)}
                                  style={{ width: 18, height: 18, accentColor: '#2563eb', flexShrink: 0 }}
                                />
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 700, fontSize: '13.5px', color: '#0f172a', overflowWrap: 'break-word' }}>{sig.nome}</div>
                                  <div style={{ fontSize: '12px', color: '#475569' }}>
                                    {sig.cargo} {sig.cpf ? `• CPF ${maskCpfDisplay(sig.cpf)}` : ''}
                                  </div>
                                </div>
                              </label>

                              <button
                                type="button"
                                onClick={() => setPadModalSigner(sig)}
                                style={{ minHeight: 36, padding: '6px 10px', borderRadius: '8px', border: '1px solid #bfdbfe', background: '#fff', color: '#1d4ed8', fontSize: '12px', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}
                              >
                                <PenTool size={13} /> Assinatura
                              </button>
                            </div>

                            {previewPng && (
                              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '4px 10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                                <img src={previewPng} alt={`Assinatura ${sig.nome}`} style={{ height: '32px', maxWidth: '200px', objectFit: 'contain' }} />
                                <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>
                                  {sig.estiloCaligrafico === 'custom' ? 'Personalizada' : sig.estiloCaligrafico === 'formal' ? 'Rubrica Formal' : 'Cursiva Clássica'}
                                </span>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Opções do Selo + Posicionamento na Folha A4 */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: '4px', borderTop: '1px solid #f1f5f9' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600, color: '#0f172a' }}>
                      <input
                        type="checkbox"
                        checked={includeSealQr}
                        onChange={e => setIncludeSealQr(e.target.checked)}
                        style={{ width: 17, height: 17, accentColor: '#059669' }}
                      />
                      Incluir Selo de Autenticidade + QR Code na folha
                    </label>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => {
                          if (!timbradoSelUrl) {
                            toast.error('Selecione um papel timbrado no passo 2 para posicionar.')
                            return
                          }
                          setPositionerOpen(true)
                        }}
                        style={{ minHeight: 44, padding: '10px 12px', background: '#0f172a', color: '#fff', border: 'none', borderRadius: '10px', fontSize: '13px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}
                      >
                        <Move size={16} /> Posicionar na Folha A4
                      </button>
                      <button
                        type="button"
                        onClick={handleAutoAlignPositions}
                        style={{ minHeight: 44, padding: '10px 12px', background: '#f8fafc', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                      >
                        <Sliders size={15} /> Alinhar Rodapé
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Banner de Documento Oficial Emitido & Selado */}
            {seloEmitido && (
              <div style={{ background: '#ecfdf5', border: '1.5px solid #34d399', borderRadius: '16px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#065f46', fontWeight: 800, fontSize: '14.5px' }}>
                    <Lock size={17} /> Documento Oficial Selado!
                  </div>
                  <span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 800, background: '#fff', color: '#065f46', border: '1px solid #6ee7b7', padding: '3px 8px', borderRadius: '6px' }}>
                    {seloEmitido.protocolo}
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: '#047857', lineHeight: 1.4, wordBreak: 'break-all' }}>
                  Hash SHA-256 ({seloEmitido.hashPdfFinalSha256 ? 'PKCS#7 Final' : 'Conteúdo'}): <strong>{(seloEmitido.hashPdfFinalSha256 || seloEmitido.hashSha256).slice(0, 32)}...</strong>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={executarPrintNativoSincrono}
                    style={{ minHeight: 44, padding: '10px 12px', background: '#0f172a', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                  >
                    <Printer size={16} /> Imprimir Oficial
                  </button>
                  {readyPdfFile && (
                    <button
                      type="button"
                      onClick={() => triggerSyncShareOrOpenPdf(readyPdfFile)}
                      style={{ minHeight: 44, padding: '10px 12px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                    >
                      <Share2 size={16} /> Abrir / Enviar PDF
                    </button>
                  )}
                  <a
                    href={`/validar-assinatura/${encodeURIComponent(seloEmitido.protocolo)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ minHeight: 44, padding: '10px 12px', background: '#fff', color: '#065f46', border: '1px solid #6ee7b7', borderRadius: '10px', fontWeight: 700, fontSize: '13px', textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                  >
                    <ExternalLink size={15} /> Validar Online
                  </a>
                </div>
              </div>
            )}

            {/* Botões de Ação Principal */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button
                onClick={handleAbrirRevisao}
                disabled={!documentoProntoParaGerar}
                style={{
                  width: '100%',
                  minHeight: 50,
                  padding: '13px 18px',
                  background: !documentoProntoParaGerar ? '#cbd5e1' : '#f8fafc',
                  color: !documentoProntoParaGerar ? '#64748b' : '#0f172a',
                  border: !documentoProntoParaGerar ? 'none' : '1.5px solid #cbd5e1',
                  borderRadius: '14px',
                  fontWeight: 800,
                  fontSize: '15px',
                  cursor: !documentoProntoParaGerar ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '10px',
                }}
              >
                <Edit3 size={18} />
                {!documentoProntoParaGerar ? 'Preencha os 3 passos acima para gerar' : 'Revisar / Editar Texto do Documento'}
              </button>

              {documentoProntoParaGerar && judicialEnabled && !seloEmitido && (
                <button
                  onClick={emitirESelarDocumentoOficial}
                  disabled={isSealingDoc}
                  style={{
                    width: '100%',
                    minHeight: 54,
                    padding: '14px 18px',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '14px',
                    fontWeight: 800,
                    fontSize: '15.5px',
                    cursor: isSealingDoc ? 'wait' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    boxShadow: '0 8px 20px -4px rgba(16, 185, 129, 0.45)',
                  }}
                >
                  {isSealingDoc ? (
                    <>
                      <div style={{ width: 17, height: 17, border: '2px solid #fff', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
                      Emitindo Protocolo & Selando PKCS#7...
                    </>
                  ) : (
                    <>
                      <ShieldCheck size={20} /> Emitir & Selar Documento Oficial (QR + PKCS#7)
                    </>
                  )}
                </button>
              )}

              {documentoProntoParaGerar && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px' }}>
                  <button
                    onClick={handleImprimirBotao}
                    disabled={isPrinting || isSealingDoc}
                    style={{ minHeight: 46, padding: '10px 12px', background: '#0f172a', color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}
                  >
                    <Printer size={17} /> {isPrinting ? 'Imprimindo...' : seloEmitido ? 'Imprimir Oficial' : 'Imprimir'}
                  </button>
                  <button
                    onClick={handleBaixarOuCompartilharPdf}
                    disabled={isGeneratingPdf || isSealingDoc}
                    style={{ minHeight: 46, padding: '10px 12px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 700, fontSize: '13.5px', cursor: (isGeneratingPdf || isSealingDoc) ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}
                  >
                    {isGeneratingPdf || isSealingDoc ? (
                      <>
                        <div style={{ width: 15, height: 15, border: '2px solid #fff', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
                        Processando...
                      </>
                    ) : (
                      <>
                        <Download size={17} /> {seloEmitido ? 'Baixar PDF Selado' : 'Baixar / Enviar PDF'}
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Coluna da Direita: Pré-visualização A4 Fluida em Tempo Real */}
          <div style={{ minWidth: 0 }}>
            <div className="sec-doc-card sec-doc-preview-sticky">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ minWidth: 0, flex: '1 1 180px' }}>
                  <div style={{ fontWeight: 800, fontSize: 16, color: '#0f172a' }}>Pré-visualização (A4)</div>
                  <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                    Margens: Topo {margensDoTimbradoSelecionado.top}mm • Fundo {margensDoTimbradoSelecionado.bottom}mm • Lat. {margensDoTimbradoSelecionado.left}mm
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {judicialEnabled && timbradoSelUrl && (
                    <button
                      onClick={() => setPositionerOpen(true)}
                      style={{ minHeight: 40, padding: '8px 12px', background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '8px', fontWeight: 700, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                    >
                      <Move size={15} /> Posicionar
                    </button>
                  )}
                  <button
                    onClick={() => setShowZoomModal(true)}
                    style={{ minHeight: 40, padding: '8px 12px', background: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '8px', fontWeight: 700, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Maximize2 size={15} /> Ampliar
                  </button>
                </div>
              </div>

              <div
                ref={previewStageRef}
                onClick={() => setShowZoomModal(true)}
                style={{
                  width: '100%',
                  background: '#e2e8f0',
                  padding: '12px',
                  borderRadius: '12px',
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'flex-start',
                  overflow: 'hidden',
                  cursor: 'zoom-in',
                }}
              >
                {renderA4Sheet(previewScale)}
              </div>
              <div style={{ marginTop: '8px', fontSize: '12px', color: '#64748b', textAlign: 'center' }}>
                Toque na folha acima para ampliar • Use &ldquo;Posicionar&rdquo; para arrastar assinaturas e selo
              </div>
            </div>
          </div>

          {/* Barra flutuante rápida no mobile */}
          {documentoProntoParaGerar && !showPreviewModal && !showZoomModal && !margemModalOpen && !positionerOpen && !padModalSigner && !newSignerModalOpen && (
            <div className="sec-doc-sticky-mobile-bar">
              {judicialEnabled && !seloEmitido ? (
                <button
                  onClick={emitirESelarDocumentoOficial}
                  disabled={isSealingDoc}
                  style={{ flex: '1 1 150px', minHeight: 44, padding: '8px 12px', background: '#059669', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 800, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                >
                  <ShieldCheck size={15} /> {isSealingDoc ? 'Selando...' : 'Emitir & Selar'}
                </button>
              ) : (
                <button
                  onClick={handleImprimirBotao}
                  style={{ flex: '1 1 110px', minHeight: 44, padding: '8px 12px', background: '#0f172a', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 700, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                >
                  <Printer size={15} /> Imprimir
                </button>
              )}
              <button
                onClick={handleBaixarOuCompartilharPdf}
                disabled={isGeneratingPdf || isSealingDoc}
                style={{ flex: '1 1 100px', minHeight: 44, padding: '8px 12px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 700, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                <Download size={15} /> PDF
              </button>
              <button
                onClick={handleAbrirRevisao}
                style={{ flex: '0 1 auto', minHeight: 44, padding: '8px 12px', background: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '10px', fontWeight: 700, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}
              >
                <Edit3 size={15} /> Editar
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── MODAL: CADASTRAR NOVO REPRESENTANTE ────────────────────────────────── */}
      {newSignerModalOpen && (
        <div className="sec-doc-modal-backdrop" style={{ zIndex: 10030 }} onClick={() => setNewSignerModalOpen(false)}>
          <form
            onSubmit={handleAddNewSigner}
            onClick={e => e.stopPropagation()}
            style={{
              background: '#fff',
              width: '100%',
              maxWidth: '480px',
              borderRadius: '20px 20px 0 0',
              padding: '20px 18px calc(20px + env(safe-area-inset-bottom, 0px))',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.4)',
            }}
            className="md:rounded-[20px] md:my-auto"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: '#0f172a' }}>Novo Representante da Escola</h3>
              <button type="button" onClick={() => setNewSignerModalOpen(false)} style={{ minWidth: 38, minHeight: 38, border: 'none', background: '#f1f5f9', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={18} color="#475569" />
              </button>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '5px' }}>Nome Completo *</label>
              <input
                required
                value={newSignerForm.nome}
                onChange={e => setNewSignerForm(p => ({ ...p, nome: e.target.value }))}
                placeholder="Ex: Maria Auxiliadora Silva"
                style={{ width: '100%', minHeight: 44, padding: '8px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '16px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '5px' }}>Cargo / Função *</label>
              <input
                required
                value={newSignerForm.cargo}
                onChange={e => setNewSignerForm(p => ({ ...p, cargo: e.target.value }))}
                placeholder="Ex: Secretária Escolar / Diretora Pedagógica"
                style={{ width: '100%', minHeight: 44, padding: '8px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '16px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '5px' }}>CPF (opcional, recomendado para validade judicial)</label>
              <input
                value={newSignerForm.cpf}
                onChange={e => setNewSignerForm(p => ({ ...p, cpf: formatarCPF(e.target.value) }))}
                placeholder="000.000.000-00"
                inputMode="numeric"
                style={{ width: '100%', minHeight: 44, padding: '8px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '16px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '5px' }}>Estilo Padrão de Assinatura</label>
              <select
                value={newSignerForm.estiloCaligrafico}
                onChange={e => setNewSignerForm(p => ({ ...p, estiloCaligrafico: e.target.value as 'classica' | 'formal' }))}
                style={{ width: '100%', minHeight: 44, padding: '8px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '16px', boxSizing: 'border-box' }}
              >
                <option value="classica">Cursiva Clássica</option>
                <option value="formal">Rubrica Formal</option>
              </select>
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
              <button type="button" onClick={() => setNewSignerModalOpen(false)} style={{ flex: 1, minHeight: 44, borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 600, cursor: 'pointer' }}>
                Cancelar
              </button>
              <button type="submit" disabled={isSavingRep} style={{ flex: 1.5, minHeight: 44, borderRadius: '10px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                {isSavingRep ? 'Salvando...' : 'Salvar Representante'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL: DESENHAR / ESCOLHER ASSINATURA DO REPRESENTANTE ─────────────── */}
      <AssinaturaCanvasPad
        isOpen={Boolean(padModalSigner)}
        signerName={padModalSigner?.nome || ''}
        initialStyle={padModalSigner?.estiloCaligrafico}
        initialBase64={padModalSigner?.assinaturaBase64}
        onClose={() => setPadModalSigner(null)}
        onSave={handleSaveSignatureStyle}
      />

      {/* ── MODAL: POSICIONADOR INTERATIVO NA FOLHA A4 ──────────────────────── */}
      <DocumentSignaturePositioner
        isOpen={positionerOpen}
        timbradoUrl={imagemTimbradoResolvida}
        margins={margensDoTimbradoSelecionado}
        htmlContent={htmlDocumentoAtual}
        signatures={sigPositions}
        seal={sealPos}
        onChangeSignatures={setSigPositions}
        onChangeSeal={setSealPos}
        onAutoAlign={handleAutoAlignPositions}
        onSaveForTemplate={modeloSelId ? handleSaveLayoutForTemplate : undefined}
        onClose={() => setPositionerOpen(false)}
      />

      {/* ── MODAL DE VISUALIZAÇÃO AMPLIADA (TELA CHEIA) ───────────────────────── */}
      {showZoomModal && (
        <div className="sec-doc-modal-backdrop" onClick={() => setShowZoomModal(false)}>
          <div className="sec-doc-modal-sheet" onClick={e => e.stopPropagation()} style={{ maxWidth: '900px' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', gap: '12px' }}>
              <div style={{ minWidth: 0 }}>
                <h2 style={{ fontSize: '17px', fontWeight: 800, margin: 0, color: '#0f172a' }}>Visualização do Documento (A4)</h2>
                {alunoSel && (
                  <p style={{ fontSize: '12.5px', color: '#64748b', margin: '2px 0 0 0', overflowWrap: 'break-word' }}>
                    {alunoSel.nome} {seloEmitido ? `• Protocolo ${seloEmitido.protocolo}` : ''}
                  </p>
                )}
              </div>
              <button
                onClick={() => setShowZoomModal(false)}
                aria-label="Fechar visualização"
                style={{ background: '#e2e8f0', border: 'none', borderRadius: '10px', cursor: 'pointer', minWidth: 40, minHeight: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
              >
                <X size={20} color="#334155" />
              </button>
            </div>

            <div
              ref={zoomStageRef}
              style={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', padding: '16px 12px', background: '#cbd5e1', display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}
            >
              {renderA4Sheet(zoomScale)}
            </div>

            <div style={{ padding: '14px 16px calc(14px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid #e2e8f0', display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'flex-end', background: '#f8fafc' }}>
              {judicialEnabled && (
                <button
                  onClick={() => { setShowZoomModal(false); setPositionerOpen(true) }}
                  style={{ flex: '1 1 120px', minHeight: 44, padding: '10px 14px', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', fontWeight: 700, fontSize: '13.5px', color: '#1d4ed8', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                >
                  <Move size={16} /> Posicionar
                </button>
              )}
              <button
                onClick={() => handleBaixarOuCompartilharPdf()}
                disabled={!documentoProntoParaGerar || isGeneratingPdf || isSealingDoc}
                style={{ flex: '1 1 130px', minHeight: 44, padding: '10px 14px', background: '#2563eb', border: 'none', borderRadius: '10px', fontWeight: 700, fontSize: '13.5px', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                <Download size={16} /> {isGeneratingPdf || isSealingDoc ? 'Gerando...' : 'Baixar / Enviar PDF'}
              </button>
              <button
                onClick={handleImprimirBotao}
                disabled={!documentoProntoParaGerar || isPrinting || isSealingDoc}
                style={{ flex: '1 1 130px', minHeight: 44, padding: '10px 16px', background: '#10b981', border: 'none', borderRadius: '10px', fontWeight: 800, fontSize: '13.5px', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                <Printer size={16} /> Imprimir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL DE REVISÃO FINAL ─────────────────────────────────────────────── */}
      {showPreviewModal && (
        <div className="sec-doc-modal-backdrop" onClick={() => setShowPreviewModal(false)}>
          <div className="sec-doc-modal-sheet" onClick={e => e.stopPropagation()}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', gap: '12px' }}>
              <div style={{ minWidth: 0 }}>
                <h2 style={{ fontSize: '17px', fontWeight: 800, margin: 0, color: '#0f172a' }}>Revisão e Ajuste do Documento</h2>
                <p style={{ fontSize: '12.5px', color: '#64748b', margin: '2px 0 0 0', overflowWrap: 'break-word' }}>
                  Aluno: <strong>{alunoSel?.nome}</strong> • Matrícula: <strong>{alunoSel?.matricula || alunoSel?.id}</strong>
                </p>
              </div>
              <button
                onClick={() => setShowPreviewModal(false)}
                aria-label="Fechar revisão"
                style={{ background: '#e2e8f0', border: 'none', borderRadius: '10px', cursor: 'pointer', minWidth: 40, minHeight: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
              >
                <X size={20} color="#334155" />
              </button>
            </div>

            <div style={{ padding: '10px 20px', background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '8px' }}>
              <button
                onClick={() => setModalTab('editar')}
                style={{ flex: 1, minHeight: 38, borderRadius: '8px', border: 'none', fontWeight: 700, fontSize: '13px', cursor: 'pointer', background: modalTab === 'editar' ? '#fff' : 'transparent', color: modalTab === 'editar' ? '#2563eb' : '#64748b', boxShadow: modalTab === 'editar' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                <Edit3 size={14} /> Editar Texto
              </button>
              <button
                onClick={() => setModalTab('previa')}
                style={{ flex: 1, minHeight: 38, borderRadius: '8px', border: 'none', fontWeight: 700, fontSize: '13px', cursor: 'pointer', background: modalTab === 'previa' ? '#fff' : 'transparent', color: modalTab === 'previa' ? '#2563eb' : '#64748b', boxShadow: modalTab === 'previa' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                <Eye size={14} /> Prévia A4 (c/ Assinaturas)
              </button>
            </div>

            <div style={{ padding: '16px', flex: 1, overflowY: 'auto', overscrollBehavior: 'contain' }}>
              {modalTab === 'editar' ? (
                <>
                  <div style={{ padding: '10px 14px', background: '#eff6ff', borderRadius: '10px', border: '1px solid #bfdbfe', color: '#1e40af', fontSize: '13px', marginBottom: '14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', lineHeight: 1.4 }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', flex: '1 1 240px' }}>
                      <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                      <span>Os dados do aluno já foram preenchidos automaticamente. Ajuste qualquer trecho antes de emitir o selo ou imprimir.</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTextoFinalImp(cleanDocumentHtml(getConteudoInterpolado()))
                        toast.info('Texto restaurado a partir do modelo.')
                      }}
                      style={{ minHeight: 34, padding: '5px 10px', background: '#fff', border: '1px solid #93c5fd', borderRadius: '8px', fontSize: '12px', fontWeight: 700, color: '#1d4ed8', cursor: 'pointer', flexShrink: 0 }}
                    >
                      Restaurar modelo
                    </button>
                  </div>
                  <div style={{ background: '#fff', borderRadius: '10px', border: '1px solid #cbd5e1' }}>
                    <ReactQuill
                      theme="snow"
                      modules={quillModules}
                      value={textoFinalImp}
                      onChange={(val, delta, source) => {
                        if (source === 'user') {
                          setTextoFinalImp(val)
                        }
                      }}
                    />
                  </div>
                </>
              ) : (
                <div
                  ref={modalPreviewStageRef}
                  style={{ width: '100%', background: '#cbd5e1', padding: '12px', borderRadius: '12px', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', overflow: 'hidden' }}
                >
                  {renderA4Sheet(modalPreviewScale)}
                </div>
              )}

              {readyPdfFile && (
                <button
                  onClick={() => triggerSyncShareOrOpenPdf(readyPdfFile)}
                  style={{ marginTop: '12px', width: '100%', minHeight: 46, padding: '10px 14px', background: '#ecfdf5', color: '#065f46', border: '1.5px solid #34d399', borderRadius: '10px', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                >
                  <Share2 size={16} /> PDF assinado pronto! Toque aqui para Abrir / Compartilhar
                </button>
              )}
            </div>

            <div style={{ padding: '14px 16px calc(14px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid #e2e8f0', display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '8px', background: '#f8fafc' }}>
              <button
                onClick={() => setShowPreviewModal(false)}
                style={{ flex: '0 1 auto', minHeight: 44, padding: '10px 16px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '10px', fontWeight: 600, fontSize: '14px', color: '#64748b', cursor: 'pointer' }}
              >
                Voltar
              </button>
              {judicialEnabled && !seloEmitido && (
                <button
                  onClick={emitirESelarDocumentoOficial}
                  disabled={isSealingDoc}
                  style={{ flex: '1 1 160px', minHeight: 44, padding: '10px 16px', background: '#059669', border: 'none', borderRadius: '10px', fontWeight: 800, fontSize: '14px', color: '#fff', cursor: isSealingDoc ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}
                >
                  <ShieldCheck size={17} /> {isSealingDoc ? 'Selando...' : 'Emitir & Selar Oficial'}
                </button>
              )}
              <button
                onClick={handleBaixarOuCompartilharPdf}
                disabled={isGeneratingPdf || isSealingDoc}
                style={{ flex: '1 1 140px', minHeight: 44, padding: '10px 16px', background: '#2563eb', border: 'none', borderRadius: '10px', fontWeight: 700, fontSize: '14px', color: '#fff', cursor: (isGeneratingPdf || isSealingDoc) ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                <Download size={17} /> {isGeneratingPdf || isSealingDoc ? 'Gerando...' : 'Baixar / Enviar PDF'}
              </button>
              <button
                onClick={handleImprimirBotao}
                disabled={isPrinting || isSealingDoc}
                style={{ flex: '1 1 140px', minHeight: 44, padding: '10px 18px', background: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 800, fontSize: '14px', color: '#fff', cursor: isPrinting ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                <Printer size={18} /> {isPrinting ? 'Imprimindo...' : 'Imprimir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL DE AJUSTE DE MARGENS ────────────────────────────────────────── */}
      {margemModalOpen && timbradoParaMargem && (
        <div className="sec-doc-modal-backdrop" style={{ zIndex: 10000 }} onClick={() => setMargemModalOpen(false)}>
          <div className="sec-doc-margem-sheet" onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }} className="md:hidden">
              <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: '#0f172a' }}>Ajustar Margens (mm)</h3>
              <button onClick={() => setMargemModalOpen(false)} aria-label="Fechar ajuste de margens" style={{ background: '#e2e8f0', border: 'none', borderRadius: '10px', cursor: 'pointer', color: '#334155', minWidth: 40, minHeight: 40, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={20} /></button>
            </div>

            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', borderRadius: '16px', padding: '14px', border: '1px solid #e2e8f0' }}>
              <div style={{
                width: 'min(230px, 60vw)',
                aspectRatio: '210 / 297',
                background: '#fff',
                position: 'relative',
                boxShadow: '0 8px 20px rgba(0, 0, 0, 0.15)',
                backgroundImage: `url(${timbradoParaMargem.url})`,
                backgroundSize: '100% 100%',
                borderRadius: '4px',
                overflow: 'hidden'
              }}>
                <div style={{
                  position: 'absolute',
                  top: `${Math.min(100, Math.max(0, (normalizeMargins(margensTemp).top / 297) * 100))}%`,
                  bottom: `${Math.min(100, Math.max(0, (normalizeMargins(margensTemp).bottom / 297) * 100))}%`,
                  left: `${Math.min(100, Math.max(0, (normalizeMargins(margensTemp).left / 210) * 100))}%`,
                  right: `${Math.min(100, Math.max(0, (normalizeMargins(margensTemp).right / 210) * 100))}%`,
                  border: '2px dashed #2563eb',
                  background: 'rgba(37, 99, 235, 0.12)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.15s ease-out'
                }}>
                  <span style={{ color: '#1d4ed8', fontWeight: 800, fontSize: '11px', textAlign: 'center', padding: '4px 6px', background: 'rgba(255,255,255,0.88)', borderRadius: '4px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
                    Área do Texto
                  </span>
                </div>
              </div>
              <div style={{ marginTop: '10px', fontSize: '12px', color: '#64748b', fontWeight: 500 }}>
                Proporção visual A4 em tempo real
              </div>
            </div>

            <div className="sec-doc-margem-controls">
              <div className="hidden md:flex" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h3 style={{ fontSize: '20px', fontWeight: 800, margin: 0, color: '#0f172a' }}>Ajustar Margens</h3>
                <button onClick={() => setMargemModalOpen(false)} aria-label="Fechar ajuste de margens" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', padding: '4px' }}><X size={20} /></button>
              </div>
              <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 14px 0', lineHeight: '1.45' }}>
                Defina em milímetros (mm) o espaçamento onde o texto será impresso neste papel timbrado.
              </p>

              <div style={{ marginBottom: '14px', padding: '10px 12px', background: '#f1f5f9', borderRadius: '10px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '8px' }}>Presets Recomendados:</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  <button onClick={() => setMargensTemp({ top: 75, bottom: 30, left: 25, right: 25 })} style={{ minHeight: 36, padding: '6px 10px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', fontWeight: 600, color: '#1e293b', cursor: 'pointer' }}>
                    Padrão (75/30/25)
                  </button>
                  <button onClick={() => setMargensTemp({ top: 85, bottom: 30, left: 25, right: 25 })} style={{ minHeight: 36, padding: '6px 10px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', fontWeight: 600, color: '#1e293b', cursor: 'pointer' }}>
                    Cabeçalho Alto (85mm)
                  </button>
                  <button onClick={() => setMargensTemp({ top: 50, bottom: 20, left: 20, right: 20 })} style={{ minHeight: 36, padding: '6px 10px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', fontWeight: 600, color: '#1e293b', cursor: 'pointer' }}>
                    Compacto (50mm)
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '18px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>Margem Superior (Topo em mm)</label>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="200"
                      value={margensTemp.top}
                      onChange={e => {
                        const val = e.target.value === '' ? 0 : Number(e.target.value)
                        setMargensTemp(prev => ({ ...prev, top: isNaN(val) ? 0 : val }))
                      }}
                      style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', fontWeight: 700, color: '#0f172a', background: '#ffffff' }}
                    />
                    <button onClick={() => setMargensTemp(p => ({ ...p, top: Math.max(0, p.top - 5) }))} style={{ minWidth: 46, minHeight: 44, padding: '8px 12px', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '8px', fontWeight: 700, color: '#0f172a', cursor: 'pointer' }}>-5</button>
                    <button onClick={() => setMargensTemp(p => ({ ...p, top: Math.min(200, p.top + 5) }))} style={{ minWidth: 46, minHeight: 44, padding: '8px 12px', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '8px', fontWeight: 700, color: '#0f172a', cursor: 'pointer' }}>+5</button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>Esquerda (mm)</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="100"
                      value={margensTemp.left}
                      onChange={e => {
                        const val = e.target.value === '' ? 0 : Number(e.target.value)
                        setMargensTemp(prev => ({ ...prev, left: isNaN(val) ? 0 : val }))
                      }}
                      style={{ width: '100%', minWidth: 0, minHeight: 44, padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', fontWeight: 700, color: '#0f172a', background: '#ffffff' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>Direita (mm)</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="100"
                      value={margensTemp.right}
                      onChange={e => {
                        const val = e.target.value === '' ? 0 : Number(e.target.value)
                        setMargensTemp(prev => ({ ...prev, right: isNaN(val) ? 0 : val }))
                      }}
                      style={{ width: '100%', minWidth: 0, minHeight: 44, padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', fontWeight: 700, color: '#0f172a', background: '#ffffff' }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>Margem Inferior (Rodapé em mm)</label>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="150"
                      value={margensTemp.bottom}
                      onChange={e => {
                        const val = e.target.value === '' ? 0 : Number(e.target.value)
                        setMargensTemp(prev => ({ ...prev, bottom: isNaN(val) ? 0 : val }))
                      }}
                      style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', fontWeight: 700, color: '#0f172a', background: '#ffffff' }}
                    />
                    <button onClick={() => setMargensTemp(p => ({ ...p, bottom: Math.max(0, p.bottom - 5) }))} style={{ minWidth: 46, minHeight: 44, padding: '8px 12px', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '8px', fontWeight: 700, color: '#0f172a', cursor: 'pointer' }}>-5</button>
                    <button onClick={() => setMargensTemp(p => ({ ...p, bottom: Math.min(150, p.bottom + 5) }))} style={{ minWidth: 46, minHeight: 44, padding: '8px 12px', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '8px', fontWeight: 700, color: '#0f172a', cursor: 'pointer' }}>+5</button>
                  </div>
                </div>
              </div>

              {saveSuccessMsg && (
                <div style={{ padding: '10px', background: '#dcfce7', border: '1px solid #86efac', borderRadius: '8px', color: '#15803d', fontSize: '13px', fontWeight: 600, textAlign: 'center', marginBottom: '12px' }}>
                  ✓ {saveSuccessMsg}
                </div>
              )}

              <div style={{ marginTop: 'auto' }}>
                <button
                  onClick={salvarMargens}
                  style={{ width: '100%', minHeight: 48, padding: '12px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: '10px', fontSize: '15px', fontWeight: 700, cursor: 'pointer', boxShadow: '0 4px 12px rgba(37,99,235,0.3)' }}
                >
                  Salvar Margens no Sistema
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── PORTAL DE IMPRESSÃO A4 NATIVO (DIRETO NO BODY) ─────────────────────── */}
      {mounted && typeof document !== 'undefined' && createPortal(
        <div id="secretaria-doc-print-root" aria-hidden="true">
          {imagemTimbradoResolvida && (
            <img
              src={imagemTimbradoResolvida}
              alt="Fundo Timbrado"
              className="print-timbrado-bg"
            />
          )}
          <div
            className="documento-texto-overlay"
            style={{
              position: 'absolute',
              top: `${margensDoTimbradoSelecionado.top}mm`,
              bottom: `${margensDoTimbradoSelecionado.bottom}mm`,
              left: `${margensDoTimbradoSelecionado.left}mm`,
              right: `${margensDoTimbradoSelecionado.right}mm`,
              zIndex: 2,
              color: '#000000',
              background: 'transparent',
              textAlign: 'justify',
              fontFamily: "'Times New Roman', Times, 'Liberation Serif', serif",
              fontSize: '14px',
              lineHeight: 1.6,
            }}
            dangerouslySetInnerHTML={{ __html: htmlDocumentoAtual }}
          />
          {renderSignaturesAndSealOverlay(1, true)}
        </div>,
        document.body
      )}
    </div>
  )
}
