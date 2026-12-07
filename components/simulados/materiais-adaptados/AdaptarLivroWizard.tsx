'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserCheck,
  Wand2,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { useData } from '@/lib/dataContext'
import {
  CONDICOES_PEDAGOGICAS,
  ConfigVisualMaterial,
  DEFAULT_CONFIG_VISUAL_BY_LEVEL,
  MaterialAdaptadoRecord,
  NivelAdaptacao,
  PerfilPedagogicoInput,
  TipoQuestao,
} from '@/types/materiais-adaptados'
import { ConfigVisualPanel } from './ConfigVisualPanel'

interface PaginaFotoItem {
  id: string
  nome: string
  dataUrl: string
  tamanhoOriginalKb: number
}

interface AdaptarLivroWizardProps {
  onGenerated: (material: MaterialAdaptadoRecord) => void
  initialPreset?: {
    nivel?: NivelAdaptacao
    configVisual?: ConfigVisualMaterial
    formatos?: TipoQuestao[]
  } | null
}

const PROGRESS_STEPS = [
  'Enviando fotos das páginas do livro...',
  'Lendo textos, exemplos e exercícios das páginas...',
  'Adaptando explicações, enunciados e gerando figuras pedagógicas...',
  'Montando páginas A4 e gabarito do professor...',
]

async function compressImageFile(file: File, maxDim = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Falha ao ler imagem.'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Arquivo de imagem inválido.'))
      img.onload = () => {
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height)
          width = Math.round(width * ratio)
          height = Math.round(height * ratio)
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) return resolve(String(reader.result))
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

async function rotateDataUrl90(dataUrl: string): Promise<string> {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.height
      canvas.height = img.width
      const ctx = canvas.getContext('2d')
      if (!ctx) return resolve(dataUrl)
      ctx.translate(canvas.width / 2, canvas.height / 2)
      ctx.rotate(Math.PI / 2)
      ctx.drawImage(img, -img.width / 2, -img.height / 2)
      resolve(canvas.toDataURL('image/jpeg', 0.88))
    }
    img.src = dataUrl
  })
}

export function AdaptarLivroWizard({ onGenerated, initialPreset }: AdaptarLivroWizardProps) {
  const { alunos, turmas, cfgDisciplinas, cfgSeries } = useData()

  // 1. Fotos do livro
  const [paginas, setPaginas] = useState<PaginaFotoItem[]>([])
  const [dragging, setDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)

  // 2. Contexto e Aluno (opcionais)
  const [idAluno, setIdAluno] = useState('')
  const [disciplina, setDisciplina] = useState('')
  const [serie, setSerie] = useState('')
  const [turma, setTurma] = useState('')
  const [condicoes, setCondicoes] = useState<string[]>([])
  const [observacoesProfessor, setObservacoesProfessor] = useState('')

  // 3. Opções selecionáveis de adaptação
  const [nivelAdaptacao, setNivelAdaptacao] = useState<NivelAdaptacao>(
    initialPreset?.nivel || 'nivel_2_moderado'
  )
  const [configVisual, setConfigVisual] = useState<ConfigVisualMaterial>(
    initialPreset?.configVisual || DEFAULT_CONFIG_VISUAL_BY_LEVEL.nivel_2_moderado
  )
  const [showAdvancedVisual, setShowAdvancedVisual] = useState(false)

  const [incluirExplicacaoDidatica, setIncluirExplicacaoDidatica] = useState(true)
  const [simplificarEnunciados, setSimplificarEnunciados] = useState(true)
  const [dividirEmEtapas, setDividirEmEtapas] = useState(true)
  const [inserirApoioVisual, setInserirApoioVisual] = useState(true)
  const [converterFormatosAcessiveis, setConverterFormatosAcessiveis] = useState(true)
  const [formatosPreferidos, setFormatosPreferidos] = useState<TipoQuestao[]>(
    initialPreset?.formatos || ['multipla_escolha', 'completar', 'ligar_colunas']
  )
  const [reduzirQuantidadeQuestoes, setReduzirQuantidadeQuestoes] = useState(false)
  const [quantidadeMaximaQuestoes, setQuantidadeMaximaQuestoes] = useState(5)
  const [espacoAmpliadoResposta, setEspacoAmpliadoResposta] = useState(true)
  const [gerarGabaritoProfessor, setGerarGabaritoProfessor] = useState(true)
  const [allowAiImages, setAllowAiImages] = useState(false)

  // Geração
  const [generating, setGenerating] = useState(false)
  const [progressIdx, setProgressIdx] = useState(0)
  const abortRef = useRef<AbortController | null>(null)

  const selectedAluno = useMemo(
    () => (alunos || []).find(a => a.id === idAluno) || null,
    [alunos, idAluno]
  )

  useEffect(() => {
    if (!selectedAluno) return
    if (selectedAluno.serie) setSerie(selectedAluno.serie)
    if (selectedAluno.turma) setTurma(selectedAluno.turma)

    fetch(`/api/materiais-adaptados/perfis?idAluno=${encodeURIComponent(selectedAluno.id)}`)
      .then(r => r.json())
      .then(j => {
        if (j.data?.length > 0) {
          const p = j.data[0]
          if (Array.isArray(p.condicoes)) setCondicoes(p.condicoes)
          if (p.recomendacoes_pedagogicas) setObservacoesProfessor(p.recomendacoes_pedagogicas)
        }
      })
      .catch(() => {})
  }, [selectedAluno])

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    const files = Array.from(fileList).filter(f => f.type.startsWith('image/'))
    if (files.length === 0) {
      toast.error('Selecione arquivos de imagem (JPG, PNG ou WebP).')
      return
    }
    if (paginas.length + files.length > 10) {
      toast.error('Você pode enviar até 10 páginas por material.')
      return
    }

    const added: PaginaFotoItem[] = []
    for (const f of files) {
      try {
        const dataUrl = await compressImageFile(f)
        added.push({
          id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          nome: f.name,
          dataUrl,
          tamanhoOriginalKb: Math.round(f.size / 1024),
        })
      } catch {
        toast.error(`Não foi possível processar "${f.name}".`)
      }
    }
    setPaginas(prev => [...prev, ...added])
  }

  const handleRotatePage = async (id: string) => {
    const target = paginas.find(p => p.id === id)
    if (!target) return
    const rotated = await rotateDataUrl90(target.dataUrl)
    setPaginas(prev => prev.map(p => (p.id === id ? { ...p, dataUrl: rotated } : p)))
  }

  const handleMovePage = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir
    if (targetIdx < 0 || targetIdx >= paginas.length) return
    const copy = [...paginas]
    const [item] = copy.splice(idx, 1)
    copy.splice(targetIdx, 0, item)
    setPaginas(copy)
  }

  const handleSelectNivel = (lvl: NivelAdaptacao) => {
    setNivelAdaptacao(lvl)
    if (lvl !== 'nivel_4_personalizado') {
      setConfigVisual(DEFAULT_CONFIG_VISUAL_BY_LEVEL[lvl])
    } else {
      setShowAdvancedVisual(true)
    }
    if (lvl === 'nivel_1_leve') {
      setDividirEmEtapas(false)
      setEspacoAmpliadoResposta(false)
    } else if (lvl === 'nivel_2_moderado') {
      setDividirEmEtapas(true)
      setEspacoAmpliadoResposta(true)
    } else if (lvl === 'nivel_3_intensivo') {
      setDividirEmEtapas(true)
      setEspacoAmpliadoResposta(true)
      setInserirApoioVisual(true)
    }
  }

  const toggleFormato = (fmt: TipoQuestao) => {
    setFormatosPreferidos(prev =>
      prev.includes(fmt) ? (prev.length > 1 ? prev.filter(x => x !== fmt) : prev) : [...prev, fmt]
    )
  }

  const toggleCondicao = (cond: string) => {
    setCondicoes(prev => (prev.includes(cond) ? prev.filter(c => c !== cond) : [...prev, cond]))
  }

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (paginas.length === 0) {
      toast.error('Envie pelo menos 1 foto de página do livro antes de gerar.')
      return
    }

    setGenerating(true)
    setProgressIdx(0)
    const controller = new AbortController()
    abortRef.current = controller

    const timer = setInterval(() => {
      setProgressIdx(prev => (prev < PROGRESS_STEPS.length - 1 ? prev + 1 : prev))
    }, 3500)

    try {
      const perfilPayload: PerfilPedagogicoInput | null =
        condicoes.length > 0 || observacoesProfessor.trim()
          ? {
              condicoes,
              nivel_aprendizagem: 'em_desenvolvimento',
              capacidade_leitura: 'adequada',
              capacidade_escrita: 'adequada',
              capacidade_interpretacao: 'adequada',
              raciocinio_matematico: 'adequado',
              coordenacao_motora: 'adequada',
              nivel_autonomia: 'parcial',
              interesses: '',
              dificuldades_especificas: '',
              recomendacoes_pedagogicas: observacoesProfessor,
              observacoes_adicionais: '',
            }
          : null

      const res = await fetch('/api/materiais-adaptados/adaptar-livro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          paginas: paginas.map(p => ({ nome: p.nome, dataUrl: p.dataUrl })),
          disciplina,
          serie,
          turma,
          idAluno: idAluno || null,
          alunoNome: selectedAluno?.nome || null,
          nivelAdaptacao,
          perfilPedagogico: perfilPayload,
          observacoesProfessor,
          configVisual,
          opcoes: {
            incluirExplicacaoDidatica,
            simplificarEnunciados,
            dividirEmEtapas,
            inserirApoioVisual,
            converterFormatosAcessiveis,
            formatosPreferidos,
            reduzirQuantidadeQuestoes,
            quantidadeMaximaQuestoes,
            espacoAmpliadoResposta,
            gerarGabaritoProfessor,
            allowAiImages,
          },
        }),
      })

      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao adaptar páginas do livro.')

      toast.success('Material adaptado criado a partir das páginas do livro!')
      onGenerated(json.data)
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        toast.info('Adaptação cancelada.')
      } else {
        toast.error(err?.message || 'Erro ao gerar material.')
      }
    } finally {
      clearInterval(timer)
      setGenerating(false)
      abortRef.current = null
    }
  }

  return (
    <form onSubmit={handleGenerate} className="space-y-6">
      {/* PASSO 1: FOTOS DAS PÁGINAS DO LIVRO */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-600">
              <BookOpen size={14} /> Passo 1 de 3
            </span>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Envie as fotos das páginas do livro normal
            </h2>
            <p className="text-xs text-slate-500">
              A IA vai ler o conteúdo, as explicações e os exercícios diretamente das fotos (até 10 páginas).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-blue-700"
            >
              <ImagePlus size={15} /> Escolher Fotos
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Camera size={15} /> Câmera
            </button>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={e => {
            handleFiles(e.target.files)
            e.target.value = ''
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={e => {
            handleFiles(e.target.files)
            e.target.value = ''
          }}
        />

        {/* Dropzone */}
        <div
          onDragOver={e => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => {
            e.preventDefault()
            setDragging(false)
            handleFiles(e.dataTransfer.files)
          }}
          onClick={() => paginas.length === 0 && fileInputRef.current?.click()}
          className={`rounded-xl border-2 border-dashed transition p-5 ${
            dragging
              ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50'
          } ${paginas.length === 0 ? 'cursor-pointer hover:border-blue-400' : ''}`}
        >
          {paginas.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-blue-100 dark:bg-blue-950 text-blue-600 flex items-center justify-center mx-auto">
                <ImagePlus size={24} />
              </div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Arraste as fotos das páginas do livro aqui ou clique para selecionar
              </div>
              <p className="text-xs text-slate-500">
                Dica: tire fotos bem iluminadas de frente para a página. Se ficar de lado, você pode girar depois.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {paginas.map((pg, idx) => (
                <div
                  key={pg.id}
                  className="group relative rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm"
                >
                  <div className="aspect-[3/4] bg-slate-100 dark:bg-slate-950 overflow-hidden">
                    <img
                      src={pg.dataUrl}
                      alt={`Página ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-2 flex items-center justify-between gap-1 text-[11px]">
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      Pág. {idx + 1}
                    </span>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => handleMovePage(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        title="Mover antes"
                      >
                        <ArrowLeft size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMovePage(idx, 1)}
                        disabled={idx === paginas.length - 1}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        title="Mover depois"
                      >
                        <ArrowRight size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRotatePage(pg.id)}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600"
                        title="Girar 90°"
                      >
                        <RotateCw size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaginas(prev => prev.filter(p => p.id !== pg.id))}
                        className="p-1 rounded hover:bg-rose-50 text-rose-500"
                        title="Remover página"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {paginas.length < 10 && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="aspect-[3/4] rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center gap-1.5 text-slate-500 hover:border-blue-500 hover:text-blue-600 transition text-xs font-medium"
                >
                  <ImagePlus size={20} />
                  <span>+ Adicionar página</span>
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* PASSO 2: CONTEXTO E PERFIL DO ALUNO (OPCIONAL / RÁPIDO) */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-sm">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-600">
            <UserCheck size={14} /> Passo 2 de 3
          </span>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Para quem é este material? <span className="text-xs font-normal text-slate-500">(Opcional — a IA também identifica matéria e série pelo livro)</span>
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Aluno específico</label>
            <select
              value={idAluno}
              onChange={e => setIdAluno(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="">Uso geral / Turma</option>
              {(alunos || []).slice(0, 200).map(a => (
                <option key={a.id} value={a.id}>{a.nome} ({a.turma})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Disciplina (opcional)</label>
            <input
              list="livro-disc-list"
              value={disciplina}
              onChange={e => setDisciplina(e.target.value)}
              placeholder="Detectar automaticamente"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <datalist id="livro-disc-list">
              {(cfgDisciplinas || []).map(d => <option key={d.id} value={d.nome} />)}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Série / Ano (opcional)</label>
            <input
              list="livro-serie-list"
              value={serie}
              onChange={e => setSerie(e.target.value)}
              placeholder="Detectar automaticamente"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <datalist id="livro-serie-list">
              {(cfgSeries || []).map(s => <option key={s.id} value={s.nome} />)}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Turma (opcional)</label>
            <select
              value={turma}
              onChange={e => setTurma(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="">Todas</option>
              {(turmas || []).map(t => <option key={t.id} value={t.nome}>{t.nome}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
            Necessidades / Perfil pedagógico (selecione se aplicável — nenhum nome é enviado à IA):
          </label>
          <div className="flex flex-wrap gap-1.5">
            {CONDICOES_PEDAGOGICAS.map(cond => {
              const active = condicoes.includes(cond)
              return (
                <button
                  key={cond}
                  type="button"
                  onClick={() => toggleCondicao(cond)}
                  className={`px-3 py-1 rounded-full text-xs font-medium border transition ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-300'
                  }`}
                >
                  {cond}
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <input
            type="text"
            value={observacoesProfessor}
            onChange={e => setObservacoesProfessor(e.target.value)}
            placeholder="Orientações extras para a IA (ex: 'focar só na multiplicação', 'aluno precisa de comandos bem curtos', 'evitar textos longos')..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
          />
        </div>
      </section>

      {/* PASSO 3: OPÇÕES SELECIONÁVEIS DE ADAPTAÇÃO */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 shadow-sm">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-600">
            <Sparkles size={14} /> Passo 3 de 3
          </span>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Escolha como adaptar o conteúdo do livro
          </h2>
        </div>

        {/* Níveis de adaptação */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { id: 'nivel_1_leve', title: 'Nível 1 — Leve', desc: 'Preserva o conteúdo, organiza o visual, fonte 14pt.' },
            { id: 'nivel_2_moderado', title: 'Nível 2 — Moderado', desc: 'Simplifica enunciados, etapas guiadas, apoio visual, fonte 18pt.' },
            { id: 'nivel_3_intensivo', title: 'Nível 3 — Intensivo', desc: 'Comandos curtos e concretos, bastão 26pt, alto contraste.' },
            { id: 'nivel_4_personalizado', title: 'Personalizado', desc: 'Ajuste manual de fonte, margens, espaçamentos e cores.' },
          ].map(lv => (
            <button
              key={lv.id}
              type="button"
              onClick={() => handleSelectNivel(lv.id as NivelAdaptacao)}
              className={`p-3.5 rounded-xl border text-left transition ${
                nivelAdaptacao === lv.id
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 ring-1 ring-blue-600'
                  : 'border-slate-200 dark:border-slate-800 hover:border-blue-300'
              }`}
            >
              <div className="flex items-center justify-between font-bold text-sm text-slate-900 dark:text-white mb-0.5">
                <span>{lv.title}</span>
                {nivelAdaptacao === lv.id && <Check size={15} className="text-blue-600" />}
              </div>
              <p className="text-xs text-slate-500">{lv.desc}</p>
            </button>
          ))}
        </div>

        {/* Opções Selecionáveis (Checkboxes didáticos) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          {[
            {
              checked: incluirExplicacaoDidatica,
              onChange: setIncluirExplicacaoDidatica,
              title: 'Criar resumo explicativo didático do livro',
              desc: 'Transforma textos longos da página em pontos-chave + exemplo resolvido antes dos exercícios.',
            },
            {
              checked: simplificarEnunciados,
              onChange: setSimplificarEnunciados,
              title: 'Simplificar enunciados e comandos',
              desc: 'Substitui frases longas por instruções objetivas e fáceis de compreender.',
            },
            {
              checked: dividirEmEtapas,
              onChange: setDividirEmEtapas,
              title: 'Dividir questões difíceis em etapas',
              desc: 'Quebra problemas de vários passos em Passo 1, Passo 2, etc.',
            },
            {
              checked: inserirApoioVisual,
              onChange: setInserirApoioVisual,
              title: 'Inserir figuras pedagógicas de apoio',
              desc: 'Adiciona SVGs didáticos (frações, material dourado, contagem, retas numéricas, formas).',
            },
            {
              checked: converterFormatosAcessiveis,
              onChange: setConverterFormatosAcessiveis,
              title: 'Converter exercícios para formatos acessíveis',
              desc: 'Permite transformar questões abertas em múltipla escolha, ligar colunas, completar ou V/F.',
            },
            {
              checked: espacoAmpliadoResposta,
              onChange: setEspacoAmpliadoResposta,
              title: 'Ampliar espaço e linhas auxiliares para escrita',
              desc: 'Mais espaço confortável para alunos com letra maior ou dificuldade motora.',
            },
            {
              checked: configVisual.estiloLetra === 'bastao' || configVisual.estiloLetra === 'maiuscula',
              onChange: (val: boolean) =>
                setConfigVisual(prev => ({ ...prev, estiloLetra: val ? 'bastao' : 'misto' })),
              title: 'Usar Letra Bastão / Caixa Alta',
              desc: 'Facilita a leitura inicial e reduz confusão visual entre letras.',
            },
            {
              checked: gerarGabaritoProfessor,
              onChange: setGerarGabaritoProfessor,
              title: 'Gerar Gabarito + Orientações de Mediação',
              desc: 'Guia exclusivo para o professor (não aparece na folha do aluno).',
            },
          ].map((opt, idx) => (
            <label
              key={idx}
              className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                opt.checked
                  ? 'border-blue-500/60 bg-blue-50/40 dark:bg-blue-950/20'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <input
                type="checkbox"
                checked={opt.checked}
                onChange={e => opt.onChange(e.target.checked)}
                className="mt-1 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <div>
                <div className="font-semibold text-xs sm:text-sm text-slate-900 dark:text-white">{opt.title}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
              </div>
            </label>
          ))}
        </div>

        {/* Sub-opções condicionais */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
          {converterFormatosAcessiveis && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Formatos de atividades preferidos:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ['multipla_escolha', 'Múltipla escolha'],
                  ['ligar_colunas', 'Ligar colunas'],
                  ['completar', 'Completar lacunas'],
                  ['verdadeiro_falso', 'Verdadeiro ou Falso'],
                  ['discursiva', 'Resposta curta'],
                  ['pontilhado', 'Pontilhado'],
                  ['matematica_visual', 'Matemática visual'],
                ].map(([id, lbl]) => {
                  const active = formatosPreferidos.includes(id as TipoQuestao)
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => toggleFormato(id as TipoQuestao)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600'
                      }`}
                    >
                      {lbl}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-3 text-xs">
              <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reduzirQuantidadeQuestoes}
                  onChange={e => setReduzirQuantidadeQuestoes(e.target.checked)}
                  className="rounded"
                />
                Limitar quantidade de questões
              </label>
              {reduzirQuantidadeQuestoes && (
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={quantidadeMaximaQuestoes}
                  onChange={e => setQuantidadeMaximaQuestoes(Math.min(15, Math.max(1, Number(e.target.value) || 5)))}
                  className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-center font-semibold"
                />
              )}
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Tamanho da fonte na folha A4</span>
                <span className="font-bold text-blue-600">{configVisual.tamanhoFontePt} pt</span>
              </div>
              <input
                type="range"
                min={12}
                max={36}
                step={1}
                value={configVisual.tamanhoFontePt}
                onChange={e => setConfigVisual(prev => ({ ...prev, tamanhoFontePt: Number(e.target.value) }))}
                className="w-full accent-blue-600"
              />
            </div>

            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={allowAiImages}
                  onChange={e => setAllowAiImages(e.target.checked)}
                  className="rounded"
                />
                Gerar ilustrações artísticas com IA (além dos SVGs)
              </label>
              <button
                type="button"
                onClick={() => setShowAdvancedVisual(v => !v)}
                className="text-blue-600 font-semibold flex items-center gap-1 hover:underline"
              >
                <SlidersHorizontal size={13} /> {showAdvancedVisual ? 'Ocultar ajustes finos' : 'Mais ajustes visuais'}
              </button>
            </div>
          </div>
        </div>

        {showAdvancedVisual && (
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <ConfigVisualPanel config={configVisual} onChange={setConfigVisual} compact />
          </div>
        )}

        {/* Progresso */}
        {generating && (
          <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Loader2 size={20} className="animate-spin text-blue-600 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-blue-900 dark:text-blue-200">
                  {PROGRESS_STEPS[progressIdx]}
                </div>
                <div className="w-56 h-1.5 bg-blue-200 rounded-full mt-1.5 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-500"
                    style={{ width: `${((progressIdx + 1) / PROGRESS_STEPS.length) * 100}%` }}
                  />
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-600 text-xs font-medium flex items-center gap-1 hover:bg-rose-50"
            >
              <XCircle size={14} /> Cancelar
            </button>
          </div>
        )}

        <div className="flex items-center justify-between pt-2">
          <div className="text-xs text-slate-500">
            {paginas.length > 0
              ? `${paginas.length} página(s) do livro pronta(s) para adaptação`
              : 'Envie pelo menos 1 foto no Passo 1 para começar'}
          </div>
          <button
            type="submit"
            disabled={generating || paginas.length === 0}
            className="px-6 py-3 rounded-xl bg-blue-600 text-white text-sm font-bold flex items-center gap-2 hover:bg-blue-700 disabled:opacity-50 shadow-sm transition"
          >
            {generating ? <Loader2 size={17} className="animate-spin" /> : <Wand2 size={17} />}
            Adaptar Páginas do Livro com IA
          </button>
        </div>
      </section>
    </form>
  )
}
