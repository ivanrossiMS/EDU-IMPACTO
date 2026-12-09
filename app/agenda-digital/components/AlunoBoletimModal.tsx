'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  AlertOctagon,
  AlertTriangle,
  BarChart2,
  Calculator,
  GraduationCap,
  Printer,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useApiQuery } from '@/hooks/useApi'
import { UserAvatar } from '@/components/UserAvatar'
import {
  arredondarMediaImpacto,
  calcularDiagnosticoPedagogico,
  calcularMediaAnualDisciplina,
  parseNotaValor,
  type DiagnosticoPedagogico,
} from '@/lib/notasEngine'
import { BoletimImageModal } from './BoletimImageModal'
import { generateBoletimImage, type GeneratedBoletimImage } from './boletimImageGenerator'
import {
  DisciplinaAnualCard,
  DisciplinaBimestreCard,
  DisciplinaNotaCardStyles,
} from './DisciplinaNotaCard'

export interface AlunoBoletimModalStudent {
  id: string | number
  nome: string
  foto?: string | null
  avatar_url?: string | null
  avatar?: string | null
  matricula?: string | number | null
  codigo?: string | number | null
  turmaDisplay?: string
}

export interface AlunoBoletimModalProps {
  student: AlunoBoletimModalStudent | null
  onClose: () => void
  turmas: any[]
  initialAno?: string
  initialBimestre?: 'media_anual' | 'ultimo' | number
  initialBoletins?: any[]
}

export function getBimestreNumber(val: any): number {
  if (!val) return 0
  const match = String(val).match(/(\d+)/)
  return match ? parseInt(match[1], 10) : 0
}

export function formatBimestreLabel(val: any): string {
  const num = getBimestreNumber(val)
  if (num > 0) return `${num}º Bimestre`
  return String(val || 'Bimestre')
}

function normalizeBoletimRecord(b: any, turmas: any[], fallbackAno: string) {
  let parsedDados = b.parsedDados ?? b.dados
  if (typeof parsedDados === 'string') {
    try {
      parsedDados = JSON.parse(parsedDados)
    } catch {
      parsedDados = {}
    }
  } else if (!parsedDados) {
    parsedDados = {}
  }

  const ano =
    parsedDados.ano ||
    (b.created_at ? new Date(b.created_at).getFullYear().toString() : fallbackAno)
  const tId = b.turma_id || b.turma
  const tObj = turmas.find(
    (t) =>
      String(t.id) === String(tId) ||
      String(t.codigo) === String(tId) ||
      String(t.nome) === String(tId)
  )
  const nomeTurma = b.turmaNome || b.nomeTurma || tObj?.nome || b.turma || 'Sem Turma'
  const rawBim = b.bimestre || parsedDados.bimestre || ''
  const bimNum = b.bimNum || getBimestreNumber(rawBim)
  const formattedBim = b.formattedBim || formatBimestreLabel(rawBim)

  return {
    ...b,
    parsedDados,
    anoStr: String(ano),
    nomeTurma,
    alunoIdStr: String(b.aluno_id || b.alunoId || ''),
    bimNum,
    formattedBim,
  }
}

interface ModalResumoGlobalCardProps {
  diagnostico: DiagnosticoPedagogico | null
  isAnual: boolean
  mediaGlobal: number
  abaixoCount: number
  periodoLabel: string
  turmaNome?: string
}

function ModalResumoGlobalCard({
  diagnostico,
  isAnual,
  mediaGlobal,
  abaixoCount,
  periodoLabel,
  turmaNome,
}: ModalResumoGlobalCardProps) {
  return (
    <div
      className="notas-modal-resumo"
      style={{
        padding: '22px 24px',
        background: diagnostico?.cardBg || 'linear-gradient(135deg, #ffffff 0%, #eff6ff 100%)',
        color: '#0f172a',
        borderRadius: 22,
        border: `1px solid ${diagnostico?.cardBorder || '#e0e7ff'}`,
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        flexShrink: 0,
        boxShadow: '0 4px 20px rgba(0,0,0,0.03)',
      }}
    >
      {/* Decorative ambient light */}
      <div
        style={{
          position: 'absolute',
          top: -40,
          right: -40,
          width: 160,
          height: 160,
          borderRadius: '50%',
          background: diagnostico?.badgeBg || 'rgba(37,99,235,0.05)',
          filter: 'blur(30px)',
          pointerEvents: 'none',
        }}
      />

      {/* Top Row: Média Global à esquerda + Card de Rendimento à direita */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          position: 'relative',
        }}
      >
        <div className="notas-modal-resumo-left" style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
            <div
              className="notas-modal-resumo-icon"
              style={{
                width: 26,
                height: 26,
                borderRadius: 8,
                background: diagnostico?.iconBg || '#dbeafe',
                color: diagnostico?.iconColor || '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {isAnual ? <Calculator size={14} /> : <GraduationCap size={14} />}
            </div>
            <span
              className="notas-modal-resumo-title"
              style={{
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: 0.8,
                fontSize: 11,
                color: '#64748b',
              }}
            >
              {isAnual ? 'Média Global Anual' : 'Média Global do Período'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span
              className="notas-modal-resumo-val"
              style={{
                fontSize: 44,
                fontWeight: 900,
                fontFamily: 'Outfit, sans-serif',
                lineHeight: 1,
                color: diagnostico?.valueColor || '#1e3a8a',
                letterSpacing: '-1px',
              }}
            >
              {(mediaGlobal || 0).toFixed(1)}
            </span>
            <span
              className="notas-modal-resumo-scale"
              style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}
            >
              / 10.0
            </span>
          </div>
        </div>

        {/* Card de Rendimento */}
        <div
          className="notas-modal-status-pill"
          style={{
            padding: '8px 14px',
            background: '#ffffff',
            borderRadius: 14,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 3,
            border: `1px solid ${diagnostico?.badgeBorder || 'rgba(0,0,0,0.06)'}`,
            boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
            flexShrink: 0,
            textAlign: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            {diagnostico?.tipo === 'adequado' ? (
              <TrendingUp size={16} color={diagnostico.badgeColor} />
            ) : diagnostico?.tipo === 'insuficiente' ? (
              <TrendingDown size={16} color={diagnostico.badgeColor} />
            ) : diagnostico?.tipo === 'critico' ? (
              <AlertOctagon size={16} color={diagnostico.badgeColor} />
            ) : (
              <AlertTriangle size={16} color={diagnostico?.badgeColor || '#d97706'} />
            )}
            <span
              style={{
                fontSize: 12,
                fontWeight: 800,
                color: diagnostico?.badgeColor || '#059669',
                textAlign: 'center',
                whiteSpace: 'nowrap',
              }}
            >
              {diagnostico?.badgeText}
            </span>
          </div>
          <span
            style={{
              fontSize: 10,
              fontWeight: 600,
              color: '#64748b',
              textAlign: 'center',
              whiteSpace: 'nowrap',
            }}
          >
            {abaixoCount === 0 ? '100% na média' : `${abaixoCount} disc. < 7.0`}
          </span>
        </div>
      </div>

      {/* Linha Inferior: Metadados */}
      <div
        className="notas-modal-resumo-periodo"
        style={{
          fontSize: 11.5,
          color: '#64748b',
          fontWeight: 500,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 4,
          paddingTop: 8,
          borderTop: '1px solid rgba(0,0,0,0.05)',
          position: 'relative',
        }}
      >
        <span>{periodoLabel}</span>
        {turmaNome && (
          <span style={{ fontWeight: 600, color: '#475569' }}>Turma: {turmaNome}</span>
        )}
      </div>
    </div>
  )
}

export function AlunoBoletimModal({
  student,
  onClose,
  turmas,
  initialAno,
  initialBimestre = 'ultimo',
  initialBoletins = [],
}: AlunoBoletimModalProps) {
  const [mounted, setMounted] = useState(false)
  const [modalBimestreId, setModalBimestreId] = useState<string | null>(null)
  const [modalAno, setModalAno] = useState<string>('')
  const [boletimImageModalOpen, setBoletimImageModalOpen] = useState(false)
  const [boletimImageData, setBoletimImageData] = useState<GeneratedBoletimImage | null>(null)
  const [isGeneratingBoletimImage, setIsGeneratingBoletimImage] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Lock body scroll when modal is open and toggle print class
  useEffect(() => {
    if (student) {
      document.body.style.overflow = 'hidden'
      document.body.classList.add('modal-boletim-open')
    } else {
      document.body.style.overflow = ''
      document.body.classList.remove('modal-boletim-open')
    }
    return () => {
      document.body.style.overflow = ''
      document.body.classList.remove('modal-boletim-open')
    }
  }, [student])

  // Close with Escape when image modal is not open
  useEffect(() => {
    if (!student || boletimImageModalOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [student, boletimImageModalOpen, onClose])

  const { data: rawModalStudentBoletins } = useApiQuery<any>(
    ['boletins-student-modal', String(student?.id || '')],
    `/api/boletins?aluno_id=${student?.id}&limit=100`,
    undefined,
    { enabled: !!student?.id, noCache: true, staleTime: 0 }
  )

  const fallbackAno = initialAno || new Date().getFullYear().toString()

  const modalStudentBoletins = useMemo(() => {
    if (!student) return []
    const alunoIdStr = String(student.id)
    const alunoSemZero = alunoIdStr.replace(/^0+/, '')

    const fromInitial = (initialBoletins || [])
      .map((b: any) => normalizeBoletimRecord(b, turmas, fallbackAno))
      .filter(
        (b: any) =>
          b.alunoIdStr === alunoIdStr ||
          b.alunoIdStr === alunoSemZero ||
          String(b.aluno_id) === alunoIdStr
      )

    const rawList = Array.isArray(rawModalStudentBoletins)
      ? rawModalStudentBoletins
      : rawModalStudentBoletins?.data || []

    const fromStudentQuery = rawList.map((b: any) =>
      normalizeBoletimRecord(b, turmas, fallbackAno)
    )

    const map = new Map<string, any>()
    if (rawModalStudentBoletins === undefined) {
      fromInitial.forEach((b: any) => {
        if (b.id) map.set(String(b.id), b)
      })
    } else {
      fromStudentQuery.forEach((b: any) => {
        if (b.id) map.set(String(b.id), b)
      })
    }

    return Array.from(map.values())
  }, [student, initialBoletins, rawModalStudentBoletins, turmas, fallbackAno])

  const modalAnosDisponiveis = useMemo(() => {
    const anos = modalStudentBoletins.map((b) => b.anoStr)
    const unique = Array.from(new Set(anos)).sort((a, b) => b.localeCompare(a))
    if (!unique.length) {
      unique.push(fallbackAno)
    }
    return unique
  }, [modalStudentBoletins, fallbackAno])

  // Reset modal selection whenever student changes or closes
  useEffect(() => {
    if (!student) {
      setModalAno('')
      setModalBimestreId(null)
      setBoletimImageModalOpen(false)
      return
    }
    setModalAno('')
    setModalBimestreId(null)
  }, [student?.id])

  useEffect(() => {
    if (!student || modalAnosDisponiveis.length === 0) return
    if (!modalAno || !modalAnosDisponiveis.includes(modalAno)) {
      if (initialAno && modalAnosDisponiveis.includes(String(initialAno))) {
        setModalAno(String(initialAno))
      } else {
        setModalAno(modalAnosDisponiveis[0])
      }
    }
  }, [student, modalAnosDisponiveis, modalAno, initialAno])

  const modalBimestresDisponiveis = useMemo(() => {
    if (!student) return []
    const filtered = modalStudentBoletins.filter((b) => !modalAno || b.anoStr === modalAno)
    const sorted = [...filtered].sort(
      (a, b) =>
        new Date(b.updated_at || b.created_at || 0).getTime() -
        new Date(a.updated_at || a.created_at || 0).getTime()
    )

    const list = sorted.map((b) => {
      const bimNum = b.bimNum || getBimestreNumber(b.parsedDados?.bimestre || b.bimestre)
      return {
        id: b.id,
        nome: b.formattedBim || formatBimestreLabel(b.parsedDados?.bimestre || b.bimestre),
        dados: b.parsedDados,
        originalTitle: b.parsedDados.bimestre || 'Bimestre',
        nomeTurma: b.nomeTurma,
        bimNum,
      }
    })

    return list.sort((a, b) => a.bimNum - b.bimNum || a.originalTitle.localeCompare(b.originalTitle))
  }, [student, modalStudentBoletins, modalAno])

  const modalBimestreTabs = useMemo(() => {
    if (!student) return []

    const setNums = new Set<number>()
    modalBimestresDisponiveis.forEach((b) => {
      if (b.bimNum > 0) setNums.add(b.bimNum)
    })

    const maxBim = Math.max(4, ...Array.from(setNums))
    const tabs: Array<{
      id: string
      bimNum: number
      label: string
      fullLabel: string
      hasData: boolean
      boletim: any | null
    }> = []

    for (let i = 1; i <= maxBim; i++) {
      const match = modalBimestresDisponiveis.find((b) => b.bimNum === i)
      if (match) {
        tabs.push({
          id: match.id,
          bimNum: i,
          label: `${i}º Bim`,
          fullLabel: match.nome || `${i}º Bimestre`,
          hasData: true,
          boletim: match,
        })
      } else {
        tabs.push({
          id: `bim_${i}`,
          bimNum: i,
          label: `${i}º Bim`,
          fullLabel: `${i}º Bimestre`,
          hasData: false,
          boletim: null,
        })
      }
    }

    modalBimestresDisponiveis.forEach((b) => {
      if (!tabs.some((t) => t.id === b.id)) {
        tabs.push({
          id: b.id,
          bimNum: b.bimNum || 0,
          label: (b.nome || 'Bimestre').replace('Bimestre', 'Bim'),
          fullLabel: b.nome || 'Bimestre',
          hasData: true,
          boletim: b,
        })
      }
    })

    return tabs
  }, [student, modalBimestresDisponiveis])

  useEffect(() => {
    if (!student || modalBimestreTabs.length === 0) return

    if (modalBimestreId === 'media_anual') {
      return
    }

    const cadastrados = modalBimestreTabs.filter((t) => t.hasData)
    const ultimoCadastrado =
      cadastrados.length > 0 ? [...cadastrados].sort((a, b) => b.bimNum - a.bimNum)[0] : null

    if (!modalBimestreId) {
      if (initialBimestre === 'media_anual') {
        setModalBimestreId('media_anual')
        return
      }

      if (typeof initialBimestre === 'number') {
        const targetTab = modalBimestreTabs.find((t) => t.bimNum === initialBimestre)
        if (targetTab) {
          setModalBimestreId(targetTab.id)
          return
        }
      }

      if (ultimoCadastrado) {
        setModalBimestreId(ultimoCadastrado.id)
        return
      }

      setModalBimestreId(modalBimestreTabs[0].id)
      return
    }

    const exists = modalBimestreTabs.some((t) => t.id === modalBimestreId)
    if (exists) return

    if (ultimoCadastrado) {
      setModalBimestreId(ultimoCadastrado.id)
    } else {
      setModalBimestreId(modalBimestreTabs[0].id)
    }
  }, [student, modalBimestreTabs, initialBimestre, modalBimestreId])

  const isMediaAnual = modalBimestreId === 'media_anual'

  const currentModalBoletim = useMemo(() => {
    if (!modalBimestreId || modalBimestreId === 'media_anual') return null
    const byId = modalBimestresDisponiveis.find((b) => b.id === modalBimestreId)
    if (byId) return byId
    if (modalBimestreId.startsWith('bim_')) {
      const num = parseInt(modalBimestreId.replace('bim_', ''), 10)
      return modalBimestresDisponiveis.find((b) => b.bimNum === num) || null
    }
    return null
  }, [modalBimestreId, modalBimestresDisponiveis])

  const currentModalTab = useMemo(() => {
    if (!modalBimestreId || modalBimestreId === 'media_anual') return null
    return modalBimestreTabs.find((t) => t.id === modalBimestreId) || null
  }, [modalBimestreId, modalBimestreTabs])

  const totalBimestresLancados = useMemo(() => {
    const seen = new Set<number>()
    modalBimestresDisponiveis.forEach((b) => {
      if (b.bimNum > 0) seen.add(b.bimNum)
    })
    return seen.size
  }, [modalBimestresDisponiveis])

  const modalDisciplinasAnuais = useMemo(() => {
    if (!student || modalBimestresDisponiveis.length === 0) return []

    const discMap = new Map<
      string,
      {
        nome: string
        bimesters: {
          bimNum: number
          bimNome: string
          valorStr: string
          valorNum: number
          lancado: boolean
          avm?: any
          avb?: any
          simulado?: any
          bonus?: any
          rec?: any
        }[]
      }
    >()

    const seenBims = new Set<number>()
    const uniqueBims = modalBimestresDisponiveis.filter((b) => {
      if (seenBims.has(b.bimNum)) return false
      seenBims.add(b.bimNum)
      return true
    })

    for (const b of uniqueBims) {
      const discList = b.dados?.disciplinas || []
      for (const d of discList) {
        if (!d.nome) continue
        const normKey = d.nome.trim().toUpperCase()
        if (!discMap.has(normKey)) {
          discMap.set(normKey, {
            nome: d.nome.trim(),
            bimesters: [],
          })
        }

        const entry = discMap.get(normKey)!
        const rawVal = d.mediaF && d.mediaF !== '---' ? d.mediaF : d.mediaG || ''
        const strVal = String(rawVal).trim()
        const isLancado = strVal !== '' && strVal !== '---' && strVal !== '-'
        const num = parseNotaValor(strVal)

        entry.bimesters.push({
          bimNum: b.bimNum,
          bimNome: b.nome,
          valorStr: isLancado ? strVal : '—',
          valorNum: num,
          lancado: isLancado,
          avm: d.avm,
          avb: d.avb,
          simulado: d.simulado,
          bonus: d.pntBonu || d.bonus,
          rec: d.rec,
        })
      }
    }

    const list: any[] = []
    discMap.forEach((entry) => {
      const sortedBims = [...entry.bimesters].sort((a, b) => a.bimNum - b.bimNum)
      const lancados = sortedBims.filter((b) => b.lancado)
      const calculo = calcularMediaAnualDisciplina(sortedBims)

      list.push({
        nome: entry.nome,
        bimesters: sortedBims,
        lancadosCount: lancados.length,
        totalBims: uniqueBims.length,
        mediaFNum: calculo.mediaFNum,
        mediaAnualFormatada: calculo.mediaAnualFormatada,
        isPassed: calculo.mediaFNum >= 7.0,
        calculoDetalhes: calculo,
      })
    })

    return list.sort((a, b) => a.nome.localeCompare(b.nome))
  }, [student, modalBimestresDisponiveis])

  const modalDisciplinasAnuaisAbaixo = useMemo(() => {
    return modalDisciplinasAnuais.filter((d) => d.mediaFNum < 7.0)
  }, [modalDisciplinasAnuais])

  const modalMediaGlobalAnual = useMemo(() => {
    if (!modalDisciplinasAnuais.length) return 0
    const sum = modalDisciplinasAnuais.reduce((acc, curr) => acc + curr.mediaFNum, 0)
    const avg = sum / modalDisciplinasAnuais.length
    return isNaN(avg) ? 0 : arredondarMediaImpacto(avg)
  }, [modalDisciplinasAnuais])

  const modalDiagnosticoAnual = useMemo(() => {
    if (!modalDisciplinasAnuais.length) return null
    return calcularDiagnosticoPedagogico(
      modalMediaGlobalAnual,
      modalDisciplinasAnuaisAbaixo.length,
      modalDisciplinasAnuais.length
    )
  }, [modalDisciplinasAnuais, modalMediaGlobalAnual, modalDisciplinasAnuaisAbaixo])

  const modalDisciplinas = useMemo(() => {
    if (!currentModalBoletim?.dados?.disciplinas) return []
    return currentModalBoletim.dados.disciplinas.map((d: any) => {
      const val = String(d.mediaF && d.mediaF !== '---' ? d.mediaF : d.mediaG || '').trim()
      const num = parseNotaValor(val)
      return { ...d, mediaFNum: num }
    })
  }, [currentModalBoletim])

  const modalDisciplinasAbaixo = useMemo(() => {
    return modalDisciplinas.filter((d: any) => d.mediaFNum < 7.0)
  }, [modalDisciplinas])

  const modalMediaGlobal = useMemo(() => {
    if (!modalDisciplinas.length) return 0
    const sum = modalDisciplinas.reduce(
      (acc: number, curr: any) => acc + (Number(curr.mediaFNum) || 0),
      0
    )
    const avg = sum / modalDisciplinas.length
    return isNaN(avg) ? 0 : parseFloat(avg.toFixed(1))
  }, [modalDisciplinas])

  const modalDiagnostico = useMemo(() => {
    if (!modalDisciplinas.length) return null
    return calcularDiagnosticoPedagogico(
      modalMediaGlobal,
      modalDisciplinasAbaixo.length,
      modalDisciplinas.length
    )
  }, [modalDisciplinas, modalMediaGlobal, modalDisciplinasAbaixo])

  const handleExportModalBoletim = async () => {
    const isMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth <= 768 ||
        window.matchMedia?.('(max-width: 768px)').matches ||
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(
          navigator.userAgent || ''
        ) ||
        Boolean((window as any).Capacitor?.isNativePlatform?.()))

    if (!isMobile) {
      window.print()
      return
    }

    if (!student) return

    if (isMediaAnual && modalDisciplinasAnuais.length === 0) {
      toast.error('Não há notas lançadas para gerar a imagem da média anual.')
      return
    }
    if (!isMediaAnual && (!currentModalBoletim || modalDisciplinas.length === 0)) {
      toast.error('Não há notas neste bimestre para gerar a imagem do boletim.')
      return
    }

    setBoletimImageModalOpen(true)
    setIsGeneratingBoletimImage(true)

    try {
      const turmaStr = String(
        currentModalBoletim?.nomeTurma || student.turmaDisplay || 'Turma'
      )
      const anoStr = String(modalAno || fallbackAno)
      const generated = await generateBoletimImage({
        aluno: {
          id: String(student.id),
          nome: student.nome,
          foto: student.foto || student.avatar_url || student.avatar || undefined,
          matricula:
            student.matricula != null
              ? String(student.matricula)
              : student.codigo != null
                ? String(student.codigo)
                : undefined,
        },
        turmaNome: turmaStr,
        anoLetivo: anoStr,
        isMediaAnual,
        periodoTitulo: isMediaAnual
          ? 'Média Anual'
          : currentModalBoletim?.originalTitle || currentModalTab?.fullLabel || 'Boletim',
        totalBimestresLancados,
        mediaGlobal: isMediaAnual ? modalMediaGlobalAnual : modalMediaGlobal,
        diagnostico: isMediaAnual ? modalDiagnosticoAnual : modalDiagnostico,
        disciplinasBimestre: modalDisciplinas,
        disciplinasAnuais: modalDisciplinasAnuais,
      })
      setBoletimImageData(generated)
    } catch (err) {
      console.error('Erro ao gerar imagem do boletim:', err)
      toast.error('Erro ao preparar a imagem do boletim. Tente novamente.')
      setBoletimImageModalOpen(false)
    } finally {
      setIsGeneratingBoletimImage(false)
    }
  }

  return (
    <>
      {mounted &&
        student &&
        createPortal(
          <AnimatePresence>
            <div
              className="notas-modal-container"
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 99999,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px',
                backgroundColor: 'rgba(15, 23, 42, 0.65)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
              }}
            >
              {/* Backdrop click */}
              <div
                className="notas-modal-backdrop-overlay"
                style={{ position: 'absolute', inset: 0 }}
                onClick={onClose}
              />

              {/* Modal Card */}
              <motion.div
                className="notas-modal-card"
                role="dialog"
                aria-modal="true"
                aria-label={`Boletim de ${student.nome}`}
                initial={{ scale: 0.95, opacity: 0, y: 15 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.95, opacity: 0, y: 15 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  position: 'relative',
                  width: '100%',
                  maxWidth: 820,
                  maxHeight: '90vh',
                  backgroundColor: '#ffffff',
                  borderRadius: 28,
                  boxShadow: '0 25px 60px -15px rgba(0,0,0,0.25)',
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                  zIndex: 10,
                }}
              >
                {/* Modal Top Header */}
                <div
                  className="notas-modal-top-header"
                  style={{
                    padding: '20px 24px',
                    borderBottom: '1px solid #f1f5f9',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: '#ffffff',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      minWidth: 0,
                      flex: 1,
                    }}
                  >
                    <UserAvatar
                      userId={String(student.id)}
                      name={student.nome || 'Aluno'}
                      fotoUrl={
                        student.foto || student.avatar_url || student.avatar || undefined
                      }
                      size={44}
                      className="notas-modal-avatar"
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <h2
                        className="notas-modal-student-name"
                        style={{
                          fontSize: 18,
                          fontWeight: 900,
                          color: '#0f172a',
                          margin: 0,
                          letterSpacing: '-0.02em',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {student.nome}
                      </h2>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          marginTop: 2,
                          flexWrap: 'wrap',
                        }}
                      >
                        {(student.turmaDisplay || modalBimestresDisponiveis[0]?.nomeTurma) && (
                          <span
                            className="notas-modal-turma-badge"
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: '#2563eb',
                              background: '#eff6ff',
                              padding: '2px 8px',
                              borderRadius: 6,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {student.turmaDisplay || modalBimestresDisponiveis[0]?.nomeTurma}
                          </span>
                        )}
                        {student.matricula && (
                          <span
                            className="notas-modal-matricula"
                            style={{
                              fontSize: 12,
                              color: '#64748b',
                              fontWeight: 500,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            Matrícula: {student.matricula}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Print-only Document Title & School */}
                  <div className="notas-modal-print-title" style={{ display: 'none' }}>
                    <div style={{ textAlign: 'right' }}>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 900,
                          color: '#0f172a',
                          letterSpacing: '-0.02em',
                          textTransform: 'uppercase',
                        }}
                      >
                        Boletim Escolar
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: '#64748b',
                          fontWeight: 600,
                          marginTop: 2,
                        }}
                      >
                        {isMediaAnual
                          ? `Média Anual Progressiva (${totalBimestresLancados} ${totalBimestresLancados === 1 ? 'Bimestre' : 'Bimestres'})`
                          : currentModalBoletim?.originalTitle ||
                            currentModalTab?.fullLabel ||
                            'Boletim'}{' '}
                        • Ano {modalAno || fallbackAno}
                      </div>
                    </div>
                  </div>

                  <div
                    className="notas-modal-header-actions"
                    style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                  >
                    <button
                      type="button"
                      onClick={handleExportModalBoletim}
                      disabled={isGeneratingBoletimImage}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: 12,
                        padding: '8px 14px',
                        fontSize: 13,
                        fontWeight: 700,
                        color: '#475569',
                        cursor: isGeneratingBoletimImage ? 'wait' : 'pointer',
                      }}
                      title="Salvar ou Imprimir Boletim"
                    >
                      <Printer size={16} color="#2563eb" />
                      <span className="hide-on-mobile">Imprimir</span>
                    </button>

                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Fechar boletim"
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: '50%',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        color: '#64748b',
                      }}
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>

                {/* Bimestres & Year Segmented Switcher */}
                <div
                  className="notas-modal-switcher-row"
                  style={{
                    padding: '14px 24px',
                    background: '#f8fafc',
                    borderBottom: '1px solid #f1f5f9',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  {modalAnosDisponiveis.length > 1 ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#64748b' }}>Ano:</span>
                      <select
                        value={modalAno}
                        onChange={(e) => setModalAno(e.target.value)}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 10,
                          border: '1px solid #cbd5e1',
                          fontSize: 13,
                          fontWeight: 700,
                          color: '#0f172a',
                          background: '#ffffff',
                          outline: 'none',
                        }}
                      >
                        {modalAnosDisponiveis.map((ano) => (
                          <option key={ano} value={ano}>
                            {ano}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#64748b' }}>
                      Ano Letivo:{' '}
                      <strong style={{ color: '#0f172a' }}>{modalAno || fallbackAno}</strong>
                    </div>
                  )}

                  {modalBimestreTabs.length > 0 && (
                    <div
                      className="notas-modal-bimestres-tablist"
                      role="tablist"
                      aria-label="Períodos do boletim"
                      style={{
                        display: 'flex',
                        gap: 6,
                        background: '#e2e8f0',
                        padding: 4,
                        borderRadius: 14,
                        overflowX: 'auto',
                        scrollbarWidth: 'none',
                        alignItems: 'center',
                        maxWidth: '100%',
                        boxSizing: 'border-box',
                      }}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={isMediaAnual}
                        className="notas-modal-bimestre-tab notas-modal-bimestre-tab--anual"
                        onClick={() => setModalBimestreId('media_anual')}
                        style={{
                          padding: '6px 14px',
                          borderRadius: 10,
                          border: 'none',
                          fontWeight: 700,
                          fontSize: 12,
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          background: isMediaAnual
                            ? 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 100%)'
                            : 'transparent',
                          color: isMediaAnual ? '#ffffff' : '#475569',
                          boxShadow: isMediaAnual ? '0 2px 8px rgba(37,99,235,0.35)' : 'none',
                          transition: 'all 0.2s ease',
                        }}
                        title="Calcular e visualizar a média anual das disciplinas com base nos bimestres lançados"
                      >
                        <Calculator size={13} className="notas-modal-anual-icon" aria-hidden="true" />
                        <span>Média Anual</span>
                      </button>

                      {modalBimestreTabs.map((tab) => {
                        const isSelected = modalBimestreId === tab.id
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            className="notas-modal-bimestre-tab"
                            onClick={() => setModalBimestreId(tab.id)}
                            style={{
                              padding: '6px 14px',
                              borderRadius: 10,
                              border: 'none',
                              fontWeight: 700,
                              fontSize: 12,
                              whiteSpace: 'nowrap',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: isSelected ? '#2563eb' : 'transparent',
                              color: isSelected
                                ? '#ffffff'
                                : tab.hasData
                                  ? '#475569'
                                  : '#94a3b8',
                              boxShadow: isSelected
                                ? '0 2px 8px rgba(37,99,235,0.25)'
                                : 'none',
                              transition: 'all 0.2s ease',
                            }}
                            title={
                              tab.hasData
                                ? `${tab.fullLabel} (Notas lançadas)`
                                : `${tab.fullLabel} (Sem notas cadastradas)`
                            }
                          >
                            {tab.label}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Modal Body - Scrollable */}
                <div
                  className="notas-modal-body"
                  style={{
                    padding: '24px',
                    overflowY: 'auto',
                    flex: 1,
                    minHeight: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 20,
                  }}
                >
                  {isMediaAnual ? (
                    modalDisciplinasAnuais.length === 0 ? (
                      <div
                        style={{
                          padding: '60px 20px',
                          textAlign: 'center',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <div
                          style={{
                            width: 60,
                            height: 60,
                            borderRadius: '50%',
                            background: '#eff6ff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginBottom: 16,
                          }}
                        >
                          <Calculator size={32} color="#2563eb" />
                        </div>
                        <h3
                          style={{
                            fontSize: 18,
                            fontWeight: 800,
                            color: '#0f172a',
                            margin: '0 0 8px 0',
                          }}
                        >
                          Nenhum bimestre lançado para cálculo
                        </h3>
                        <p style={{ fontSize: 14, color: '#64748b', margin: 0, maxWidth: 360 }}>
                          Não há notas bimestrais computadas para este aluno no ano letivo
                          selecionado ({modalAno || fallbackAno}).
                        </p>
                      </div>
                    ) : (
                      <>
                        <ModalResumoGlobalCard
                          diagnostico={modalDiagnosticoAnual}
                          isAnual
                          mediaGlobal={modalMediaGlobalAnual}
                          abaixoCount={modalDisciplinasAnuaisAbaixo.length}
                          periodoLabel={`Média ponderada dos ${totalBimestresLancados} ${totalBimestresLancados === 1 ? 'bimestre lançado' : 'bimestres lançados'}`}
                          turmaNome={
                            student.turmaDisplay || modalBimestresDisponiveis[0]?.nomeTurma
                          }
                        />

                        {/* Rendimento por Disciplina Grid - Média Anual */}
                        <div className="notas-modal-disciplinas-section" style={{ flexShrink: 0 }}>
                          <div
                            className="notas-modal-section-title"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              marginBottom: 16,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <div
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: 8,
                                  background: '#eff6ff',
                                  color: '#2563eb',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <BarChart2 size={16} />
                              </div>
                              <h3
                                style={{
                                  fontSize: 16,
                                  fontWeight: 800,
                                  margin: 0,
                                  color: '#0f172a',
                                }}
                              >
                                Rendimento por Disciplina ({modalDisciplinasAnuais.length})
                              </h3>
                            </div>
                            <span style={{ fontSize: 12, fontWeight: 700, color: '#64748b' }}>
                              Base: {totalBimestresLancados}{' '}
                              {totalBimestresLancados === 1
                                ? 'bimestre lançado'
                                : 'bimestres lançados'}
                            </span>
                          </div>

                          <div
                            className="notas-modal-disciplinas-grid"
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 290px), 1fr))',
                              gap: 14,
                            }}
                          >
                            {modalDisciplinasAnuais.map((d: any, i: number) => (
                              <DisciplinaAnualCard
                                key={d.nome}
                                disciplina={d}
                                index={i}
                                printClass="notas-modal-disciplina-item"
                              />
                            ))}
                          </div>
                        </div>

                        {/* Print Footer */}
                        <div className="notas-print-doc-footer" style={{ display: 'none' }}>
                          <span>IMPACTO EDU • Sistema de Gestão Escolar</span>
                          <span>Documento emitido em {new Date().toLocaleDateString('pt-BR')}</span>
                        </div>
                      </>
                    )
                  ) : !currentModalBoletim ? (
                    <div
                      style={{
                        padding: '60px 20px',
                        textAlign: 'center',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <div
                        style={{
                          width: 60,
                          height: 60,
                          borderRadius: '50%',
                          background: '#eff6ff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          marginBottom: 16,
                        }}
                      >
                        <GraduationCap size={32} color="#2563eb" />
                      </div>
                      <h3
                        style={{
                          fontSize: 18,
                          fontWeight: 800,
                          color: '#0f172a',
                          margin: '0 0 8px 0',
                        }}
                      >
                        Nenhum boletim lançado
                      </h3>
                      <p style={{ fontSize: 14, color: '#64748b', margin: 0, maxWidth: 360 }}>
                        Não há notas registradas para o{' '}
                        {currentModalTab?.fullLabel || 'período selecionado'} deste aluno no ano
                        letivo selecionado ({modalAno || fallbackAno}).
                      </p>
                    </div>
                  ) : (
                    <>
                      <ModalResumoGlobalCard
                        diagnostico={modalDiagnostico}
                        isAnual={false}
                        mediaGlobal={modalMediaGlobal}
                        abaixoCount={modalDisciplinasAbaixo.length}
                        periodoLabel={currentModalBoletim.originalTitle}
                        turmaNome={currentModalBoletim.nomeTurma || student.turmaDisplay}
                      />

                      {/* Rendimento por Disciplina Grid */}
                      <div className="notas-modal-disciplinas-section" style={{ flexShrink: 0 }}>
                        <div
                          className="notas-modal-section-title"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            marginBottom: 16,
                          }}
                        >
                          <div
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 8,
                              background: '#eff6ff',
                              color: '#2563eb',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <BarChart2 size={16} />
                          </div>
                          <h3
                            style={{
                              fontSize: 16,
                              fontWeight: 800,
                              margin: 0,
                              color: '#0f172a',
                            }}
                          >
                            Rendimento por Disciplina ({modalDisciplinas.length})
                          </h3>
                        </div>

                        <div
                          className="notas-modal-disciplinas-grid"
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 290px), 1fr))',
                            gap: 14,
                          }}
                        >
                          {modalDisciplinas.map((d: any, i: number) => (
                            <DisciplinaBimestreCard
                              key={`${d.nome}-${i}`}
                              disciplina={d}
                              index={i}
                              printClass="notas-modal-disciplina-item"
                            />
                          ))}
                        </div>
                      </div>

                      {/* Print Footer */}
                      <div className="notas-print-doc-footer" style={{ display: 'none' }}>
                        <span>IMPACTO EDU • Sistema de Gestão Escolar</span>
                        <span>Documento emitido em {new Date().toLocaleDateString('pt-BR')}</span>
                      </div>
                    </>
                  )}
                </div>
              </motion.div>
            </div>
          </AnimatePresence>,
          document.body
        )}

      <style
        dangerouslySetInnerHTML={{
          __html: `
        @media (max-width: 768px) {
          .hide-on-mobile { display: none !important; }

          .notas-modal-container {
            position: fixed !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
            padding: 20px 14px !important;
            margin: 0 !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            background-color: rgba(15, 23, 42, 0.65) !important;
            backdrop-filter: blur(8px) !important;
            -webkit-backdrop-filter: blur(8px) !important;
            z-index: 99999 !important;
          }
          .notas-modal-backdrop-overlay {
            display: block !important;
            position: absolute !important;
            inset: 0 !important;
            z-index: 1 !important;
          }
          .notas-modal-card {
            position: relative !important;
            inset: auto !important;
            width: 100% !important;
            max-width: 480px !important;
            height: auto !important;
            max-height: 86vh !important;
            max-height: 86dvh !important;
            border-radius: 24px !important;
            border: 1px solid rgba(255, 255, 255, 0.2) !important;
            box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.35) !important;
            margin: auto !important;
            padding: 0 !important;
            display: flex !important;
            flex-direction: column !important;
            z-index: 10 !important;
            background: #ffffff !important;
            overflow: hidden !important;
          }
          .notas-modal-top-header {
            padding: 16px 18px !important;
            background: #ffffff !important;
            border-bottom: 1px solid #f1f5f9 !important;
            flex-shrink: 0 !important;
          }
          .notas-modal-student-name {
            font-size: 15px !important;
            line-height: 1.25 !important;
          }
          .notas-modal-switcher-row {
            padding: 10px 14px !important;
            flex-shrink: 0 !important;
            background: #f8fafc !important;
            border-bottom: 1px solid #f1f5f9 !important;
            container: notas-modal-switcher / inline-size;
          }
          .notas-modal-bimestres-tablist {
            width: 100% !important;
            gap: 2px !important;
            padding: 3px !important;
          }
          .notas-modal-bimestre-tab {
            flex: 1 1 0% !important;
            min-width: 0 !important;
            min-block-size: 36px !important;
            padding: 7px 2px !important;
            font-size: clamp(10.5px, 3.35cqi, 12px) !important;
            gap: 3px !important;
            border-radius: 9px !important;
          }
          .notas-modal-bimestre-tab--anual {
            flex: 0 0 auto !important;
            padding: 7px 7px !important;
          }
          .notas-modal-anual-icon {
            width: 12px !important;
            height: 12px !important;
            flex-shrink: 0 !important;
          }
          @container notas-modal-switcher (max-width: 280px) {
            .notas-modal-bimestre-tab {
              font-size: 10px !important;
            }
            .notas-modal-bimestre-tab--anual {
              padding: 7px 6px !important;
            }
            .notas-modal-anual-icon {
              display: none !important;
            }
          }
          .notas-modal-body {
            padding: 16px 18px !important;
            gap: 16px !important;
            min-height: 0 !important;
            flex: 1 1 auto !important;
            overflow-y: auto !important;
            -webkit-overflow-scrolling: touch !important;
          }
          .notas-modal-resumo {
            padding: 16px !important;
            border-radius: 18px !important;
            gap: 12px !important;
            flex-shrink: 0 !important;
            min-height: fit-content !important;
          }
          .notas-modal-status-pill {
            flex-direction: column !important;
            padding: 6px 12px !important;
            border-radius: 12px !important;
            gap: 2px !important;
            align-self: center !important;
          }
          .notas-modal-status-pill svg {
            width: 18px !important;
            height: 18px !important;
          }
          .notas-modal-disciplinas-grid {
            grid-template-columns: 1fr !important;
            gap: 8px !important;
          }
        }

        /* Ocultar botão flutuante de WhatsApp enquanto o modal de notas estiver aberto */
        body.modal-boletim-open .dock-container {
          display: none !important;
        }

        @media print {
          @page {
            margin: 8mm 12mm;
            size: A4 portrait;
          }

          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            box-sizing: border-box !important;
          }

          *,
          *:before,
          *:after {
            animation: none !important;
            transition: none !important;
          }

          /* Ocultar o restante da tela (tanto Agenda Digital quanto módulo principal (app)) */
          body.modal-boletim-open .app-wrapper,
          body.modal-boletim-open .mobile-global-header,
          body.modal-boletim-open .main-content,
          body.modal-boletim-open .page-content,
          body.modal-boletim-open .agenda-digital-wrapper,
          body.modal-boletim-open .ad-main-scroll,
          body.modal-boletim-open .ad-content-inner,
          body.modal-boletim-open .ad-premium-card-wrapper,
          body.modal-boletim-open .notas-page-container,
          body.modal-boletim-open .sidebar,
          body.modal-boletim-open .topbar,
          body.modal-boletim-open header,
          body.modal-boletim-open nav,
          body.modal-boletim-open aside,
          body.modal-boletim-open .ad-sidebar-container,
          body.modal-boletim-open .ad-banner-global,
          body.modal-boletim-open .ad-right-section {
            display: none !important;
            visibility: hidden !important;
            height: 0 !important;
            max-height: 0 !important;
            overflow: hidden !important;
          }

          body, html {
            background: #ffffff !important;
            background-color: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            height: auto !important;
            min-height: 0 !important;
            overflow: visible !important;
            font-size: 11pt !important;
          }

          .notas-modal-container {
            position: static !important;
            inset: auto !important;
            width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            padding: 0 !important;
            margin: 0 !important;
            background: transparent !important;
            background-color: transparent !important;
            backdrop-filter: none !important;
            -webkit-backdrop-filter: none !important;
            display: block !important;
            overflow: visible !important;
            z-index: auto !important;
          }

          .notas-modal-backdrop-overlay {
            display: none !important;
          }

          .notas-modal-card {
            position: static !important;
            width: 100% !important;
            max-width: 100% !important;
            height: auto !important;
            max-height: none !important;
            background: #ffffff !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            border: none !important;
            padding: 0 !important;
            margin: 0 !important;
            overflow: visible !important;
            transform: none !important;
          }

          .notas-modal-top-header {
            padding: 0 0 10px 0 !important;
            border-bottom: 2px solid #e2e8f0 !important;
            margin-bottom: 8px !important;
          }
          .notas-modal-avatar {
            width: 38px !important;
            height: 38px !important;
          }
          .notas-modal-student-name {
            font-size: 16px !important;
            color: #0f172a !important;
          }
          .notas-modal-turma-badge {
            font-size: 11px !important;
            padding: 2px 6px !important;
            background: #eff6ff !important;
            color: #2563eb !important;
            border-radius: 4px !important;
          }
          .notas-modal-matricula {
            font-size: 11px !important;
            color: #64748b !important;
          }

          .notas-modal-print-title {
            display: block !important;
          }

          .notas-modal-header-actions,
          .notas-modal-switcher-row,
          .ad-sidebar-container,
          .ad-banner-global,
          .ad-right-section,
          button,
          select,
          input,
          ::-webkit-scrollbar {
            display: none !important;
          }

          .notas-modal-body {
            padding: 0 !important;
            overflow: visible !important;
            max-height: none !important;
            height: auto !important;
            min-height: 0 !important;
            gap: 8px !important;
            display: flex !important;
            flex-direction: column !important;
          }

          .notas-modal-resumo {
            padding: 8px 12px !important;
            border-radius: 12px !important;
            gap: 8px !important;
            margin-bottom: 4px !important;
            border-width: 1px !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .notas-modal-resumo-left {
            flex: 1 1 auto !important;
          }
          .notas-modal-resumo-icon {
            width: 22px !important;
            height: 22px !important;
            border-radius: 6px !important;
          }
          .notas-modal-resumo-icon svg {
            width: 13px !important;
            height: 13px !important;
          }
          .notas-modal-resumo-title {
            font-size: 10px !important;
          }
          .notas-modal-resumo-val {
            font-size: 26px !important;
            line-height: 1 !important;
          }
          .notas-modal-resumo-scale {
            font-size: 11px !important;
          }
          .notas-modal-resumo-periodo {
            font-size: 11px !important;
            margin-top: 2px !important;
          }
          .notas-modal-status-pill {
            padding: 4px 10px !important;
            border-radius: 8px !important;
            flex-direction: column !important;
            gap: 2px !important;
          }
          .notas-modal-status-pill svg {
            width: 16px !important;
            height: 16px !important;
          }
          .notas-modal-status-pill span {
            font-size: 11px !important;
          }

          .notas-modal-section-title {
            margin-bottom: 6px !important;
            gap: 6px !important;
          }
          .notas-modal-section-title > div:first-child {
            width: 22px !important;
            height: 22px !important;
            border-radius: 6px !important;
          }
          .notas-modal-section-title > div:first-child svg {
            width: 13px !important;
            height: 13px !important;
          }
          .notas-modal-section-title h3 {
            font-size: 13px !important;
          }

          .notas-modal-disciplinas-grid {
            display: grid !important;
            grid-template-columns: repeat(2, 1fr) !important;
            gap: 5px 8px !important;
          }

          .notas-modal-disciplina-item {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }

          .notas-print-doc-footer {
            display: flex !important;
            justify-content: space-between !important;
            align-items: center !important;
            font-size: 9px !important;
            color: #94a3b8 !important;
            border-top: 1px solid #e2e8f0 !important;
            padding-top: 6px !important;
            margin-top: 8px !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `,
        }}
      />

      <DisciplinaNotaCardStyles />

      <BoletimImageModal
        isOpen={boletimImageModalOpen}
        onClose={() => setBoletimImageModalOpen(false)}
        imageData={boletimImageData}
        isGenerating={isGeneratingBoletimImage}
      />
    </>
  )
}
