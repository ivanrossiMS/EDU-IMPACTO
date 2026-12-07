'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileUp,
  Loader2,
  Sparkles,
  UserCheck,
  Wand2,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { useData } from '@/lib/dataContext'
import { supabase } from '@/lib/supabase'
import {
  CONDICOES_PEDAGOGICAS,
  ConfigVisualMaterial,
  DEFAULT_CONFIG_VISUAL_BY_LEVEL,
  MaterialAdaptadoRecord,
  NivelAdaptacao,
  PerfilPedagogicoInput,
  TIPOS_MATERIAIS_OPCOES,
  TipoMaterial,
  TipoQuestao,
} from '@/types/materiais-adaptados'
import { ConfigVisualPanel } from './ConfigVisualPanel'

interface NovoMaterialWizardProps {
  onGenerated: (material: MaterialAdaptadoRecord) => void
  initialTemplate?: Partial<{
    nivel_adaptacao: NivelAdaptacao
    tipo_material: TipoMaterial
    config_visual: ConfigVisualMaterial
    segmento: string
    serie: string
  }> | null
}

const PROGRESS_STEPS = [
  'Analisando contexto pedagógico e habilidades BNCC...',
  'Estruturando atividades e níveis de mediação...',
  'Gerando figuras pedagógicas vetoriais e ilustrações...',
  'Diagramando páginas A4 e gabarito do professor...',
]

export function NovoMaterialWizard({ onGenerated, initialTemplate }: NovoMaterialWizardProps) {
  const { alunos, turmas, cfgDisciplinas, cfgNiveisEnsino, cfgSeries } = useData()

  const [modo, setModo] = useState<'zero' | 'adaptar'>('zero')
  const [etapa, setEtapa] = useState<1 | 2 | 3>(1)

  // Etapa 1: Informações pedagógicas
  const [anoLetivo, setAnoLetivo] = useState(String(new Date().getFullYear()))
  const [segmento, setSegmento] = useState(initialTemplate?.segmento || '')
  const [serie, setSerie] = useState(initialTemplate?.serie || '')
  const [turma, setTurma] = useState('')
  const [idAluno, setIdAluno] = useState('')
  const [disciplina, setDisciplina] = useState('')
  const [bimestre, setBimestre] = useState('1º Bimestre')
  const [conteudo, setConteudo] = useState('')
  const [objetivos, setObjetivos] = useState('')
  const [habilidadesBncc, setHabilidadesBncc] = useState('')
  const [conhecimentosPrevios, setConhecimentosPrevios] = useState('')

  // Etapa 2: Perfil pedagógico
  const [perfil, setPerfil] = useState<PerfilPedagogicoInput>({
    condicoes: [],
    nivel_aprendizagem: 'em_desenvolvimento',
    capacidade_leitura: 'adequada',
    capacidade_escrita: 'adequada',
    capacidade_interpretacao: 'adequada',
    raciocinio_matematico: 'adequado',
    coordenacao_motora: 'adequada',
    nivel_autonomia: 'parcial',
    interesses: '',
    dificuldades_especificas: '',
    recomendacoes_pedagogicas: '',
    observacoes_adicionais: '',
  })
  const [loadingPerfil, setLoadingPerfil] = useState(false)

  // Etapa 3: Nível, tipo e visual
  const [nivelAdaptacao, setNivelAdaptacao] = useState<NivelAdaptacao>(
    initialTemplate?.nivel_adaptacao || 'nivel_1_leve'
  )
  const [tipoMaterial, setTipoMaterial] = useState<TipoMaterial>(
    initialTemplate?.tipo_material || 'atividade_individual'
  )
  const [tiposQuestoes, setTiposQuestoes] = useState<TipoQuestao[]>(['multipla_escolha', 'discursiva'])
  const [quantidadeQuestoes, setQuantidadeQuestoes] = useState(5)
  const [allowAiImages, setAllowAiImages] = useState(false)
  const [configVisual, setConfigVisual] = useState<ConfigVisualMaterial>(
    initialTemplate?.config_visual || DEFAULT_CONFIG_VISUAL_BY_LEVEL.nivel_1_leve
  )

  // Modo Adaptar Existente
  const [origemAdaptacao, setOrigemAdaptacao] = useState<'arquivo' | 'texto' | 'simulado'>('arquivo')
  const [arquivoSelecionado, setArquivoSelecionado] = useState<File | null>(null)
  const [textoOriginal, setTextoOriginal] = useState('')
  const [simuladosDisponiveis, setSimuladosDisponiveis] = useState<any[]>([])
  const [simuladoSelecionadoId, setSimuladoSelecionadoId] = useState('')
  const [opcoesAdaptacao, setOpcoesAdaptacao] = useState<string[]>(['material_completo', 'apoio_visual'])

  // Geração progressiva & Cancelamento
  const [generating, setGenerating] = useState(false)
  const [progressIdx, setProgressIdx] = useState(0)
  const abortControllerRef = useRef<AbortController | null>(null)

  const selectedAlunoObj = useMemo(
    () => (alunos || []).find(a => a.id === idAluno) || null,
    [alunos, idAluno]
  )

  // Auto-fill turma/série ao selecionar aluno
  useEffect(() => {
    if (!selectedAlunoObj) return
    if (selectedAlunoObj.serie) setSerie(selectedAlunoObj.serie)
    if (selectedAlunoObj.turma) setTurma(selectedAlunoObj.turma)

    // Carregar perfil pedagógico salvo ou necessidades do cadastro
    let cancelled = false
    async function loadPerfilAluno() {
      setLoadingPerfil(true)
      try {
        const res = await fetch(`/api/materiais-adaptados/perfis?idAluno=${encodeURIComponent(selectedAlunoObj!.id)}`)
        const json = await res.json()
        if (!cancelled && res.ok && json.data?.length > 0) {
          const saved = json.data[0]
          setPerfil(prev => ({ ...prev, ...saved }))
          toast.info('Perfil pedagógico salvo do aluno carregado como referência.')
        } else if (!cancelled && selectedAlunoObj!.necessidadesEspeciaisDesc) {
          setPerfil(prev => ({
            ...prev,
            observacoes_adicionais: selectedAlunoObj!.necessidadesEspeciaisDesc || '',
          }))
        }
      } catch {
      } finally {
        if (!cancelled) setLoadingPerfil(false)
      }
    }
    loadPerfilAluno()
    return () => { cancelled = true }
  }, [selectedAlunoObj])

  // Carregar simulados existentes quando modo = adaptar
  useEffect(() => {
    if (modo !== 'adaptar' || origemAdaptacao !== 'simulado') return
    supabase
      .from('simulados')
      .select('id, titulo, tipo, series, created_at')
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => {
        if (data) setSimuladosDisponiveis(data)
      })
  }, [modo, origemAdaptacao])

  // Salvar rascunho do wizard automaticamente para recuperação de sessão
  useEffect(() => {
    try {
      localStorage.setItem(
        'ma_wizard_draft',
        JSON.stringify({ anoLetivo, segmento, serie, turma, disciplina, conteudo, objetivos, habilidadesBncc })
      )
    } catch {}
  }, [anoLetivo, segmento, serie, turma, disciplina, conteudo, objetivos, habilidadesBncc])

  const handleSelectNivel = (lvl: NivelAdaptacao) => {
    setNivelAdaptacao(lvl)
    if (lvl !== 'nivel_4_personalizado') {
      setConfigVisual(DEFAULT_CONFIG_VISUAL_BY_LEVEL[lvl])
    }
  }

  const toggleCondicao = (cond: string) => {
    setPerfil(prev => ({
      ...prev,
      condicoes: prev.condicoes.includes(cond)
        ? prev.condicoes.filter(c => c !== cond)
        : [...prev.condicoes, cond],
    }))
  }

  const toggleTipoQuestao = (tq: TipoQuestao) => {
    setTiposQuestoes(prev =>
      prev.includes(tq) ? (prev.length > 1 ? prev.filter(x => x !== tq) : prev) : [...prev, tq]
    )
  }

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!disciplina || !serie || (modo === 'zero' && !conteudo.trim())) {
      toast.error('Preencha Série, Disciplina e Conteúdo antes de gerar.')
      setEtapa(1)
      return
    }

    setGenerating(true)
    setProgressIdx(0)
    const controller = new AbortController()
    abortControllerRef.current = controller

    const progressTimer = setInterval(() => {
      setProgressIdx(prev => (prev < PROGRESS_STEPS.length - 1 ? prev + 1 : prev))
    }, 3200)

    try {
      let res: Response
      if (modo === 'zero') {
        res = await fetch('/api/materiais-adaptados/gerar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            anoLetivo,
            segmento,
            serie,
            turma,
            idAluno: idAluno || null,
            alunoNome: selectedAlunoObj?.nome || null,
            disciplina,
            bimestre,
            conteudo,
            objetivosAprendizagem: objetivos.split('\n').map(s => s.trim()).filter(Boolean),
            habilidadesBncc: habilidadesBncc.split(/[,;\n]/).map(s => s.trim()).filter(Boolean),
            conhecimentosPrevios,
            tipoMaterial,
            tiposQuestoesCombinados: tiposQuestoes,
            nivelAdaptacao,
            quantidadeQuestoes,
            perfilPedagogico: perfil,
            configVisual,
            allowAiImages,
          }),
        })
      } else {
        if (origemAdaptacao === 'arquivo' && arquivoSelecionado) {
          const fd = new FormData()
          fd.append('file', arquivoSelecionado)
          fd.append(
            'meta',
            JSON.stringify({
              anoLetivo,
              segmento,
              serie,
              turma,
              idAluno: idAluno || null,
              alunoNome: selectedAlunoObj?.nome || null,
              disciplina,
              bimestre,
              conteudo,
              tipoMaterial,
              nivelAdaptacao,
              perfilPedagogico: perfil,
              configVisual,
              opcoesAdaptacao,
            })
          )
          res = await fetch('/api/materiais-adaptados/adaptar', {
            method: 'POST',
            signal: controller.signal,
            body: fd,
          })
        } else {
          res = await fetch('/api/materiais-adaptados/adaptar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              origemTipo: origemAdaptacao === 'simulado' ? 'simulado_existente' : 'texto',
              origemReferenciaId: origemAdaptacao === 'simulado' ? simuladoSelecionadoId : null,
              textoOriginal,
              anoLetivo,
              segmento,
              serie,
              turma,
              idAluno: idAluno || null,
              alunoNome: selectedAlunoObj?.nome || null,
              disciplina,
              bimestre,
              conteudo,
              tipoMaterial,
              nivelAdaptacao,
              perfilPedagogico: perfil,
              configVisual,
              opcoesAdaptacao,
            }),
          })
        }
      }

      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao gerar material')

      toast.success('Material adaptado gerado com sucesso! Abrindo editor visual...')
      onGenerated(json.data)
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        toast.info('Geração cancelada.')
      } else {
        toast.error(err?.message || 'Erro ao gerar material.')
      }
    } finally {
      clearInterval(progressTimer)
      setGenerating(false)
      abortControllerRef.current = null
    }
  }

  const handleCancelGeneration = () => {
    abortControllerRef.current?.abort()
  }

  return (
    <form onSubmit={handleGenerate} className="space-y-6">
      {/* Mode Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setModo('zero')}
          className={`p-4 rounded-xl border text-left transition flex items-start gap-3 ${
            modo === 'zero'
              ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 ring-1 ring-blue-600'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
          }`}
        >
          <div className="p-2 rounded-lg bg-blue-600 text-white shrink-0">
            <Sparkles size={18} />
          </div>
          <div>
            <div className="font-semibold text-slate-900 dark:text-white text-sm">Criar Material do Zero</div>
            <p className="text-xs text-slate-500 mt-0.5">
              Gere apostilas, atividades ou avaliações inéditas com IA e figuras vetoriais.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setModo('adaptar')}
          className={`p-4 rounded-xl border text-left transition flex items-start gap-3 ${
            modo === 'adaptar'
              ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/30 ring-1 ring-indigo-600'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
          }`}
        >
          <div className="p-2 rounded-lg bg-indigo-600 text-white shrink-0">
            <FileUp size={18} />
          </div>
          <div>
            <div className="font-semibold text-slate-900 dark:text-white text-sm">Adaptar Material Existente</div>
            <p className="text-xs text-slate-500 mt-0.5">
              Importe PDF, DOCX, imagem, texto ou provas já cadastradas no módulo Simulados.
            </p>
          </div>
        </button>
      </div>

      {/* Stepper */}
      <div className="flex items-center gap-2 bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
        {[
          { num: 1, title: '1. Informações Pedagógicas' },
          { num: 2, title: '2. Perfil Pedagógico' },
          { num: 3, title: '3. Nível, Tipo e Visual' },
        ].map(s => (
          <button
            key={s.num}
            type="button"
            onClick={() => setEtapa(s.num as 1 | 2 | 3)}
            className={`flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-medium transition ${
              etapa === s.num
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {s.title}
          </button>
        ))}
      </div>

      {/* ETAPA 1 */}
      {etapa === 1 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          {modo === 'adaptar' && (
            <div className="p-4 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-900 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                Origem do Material para Adaptação
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                {[
                  { id: 'arquivo', label: 'Importar PDF / DOCX / Imagem' },
                  { id: 'simulado', label: 'Importar de Simulados / Provas' },
                  { id: 'texto', label: 'Colar Texto Original' },
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setOrigemAdaptacao(opt.id as any)}
                    className={`px-3 py-1.5 rounded-lg border font-medium ${
                      origemAdaptacao === opt.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {origemAdaptacao === 'arquivo' && (
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,image/*"
                  onChange={e => setArquivoSelecionado(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-indigo-600 file:text-white"
                />
              )}

              {origemAdaptacao === 'simulado' && (
                <select
                  value={simuladoSelecionadoId}
                  onChange={e => setSimuladoSelecionadoId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                >
                  <option value="">Selecione um simulado/avaliação cadastrado...</option>
                  {simuladosDisponiveis.map(s => (
                    <option key={s.id} value={s.id}>{s.titulo} ({s.tipo})</option>
                  ))}
                </select>
              )}

              {origemAdaptacao === 'texto' && (
                <textarea
                  rows={4}
                  value={textoOriginal}
                  onChange={e => setTextoOriginal(e.target.value)}
                  placeholder="Cole aqui o enunciado ou prova completa a ser adaptada..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm"
                />
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                {[
                  ['somente_enunciados', 'Adaptar somente enunciados'],
                  ['complexidade', 'Adaptar complexidade'],
                  ['apoio_visual', 'Inserir apoio visual'],
                  ['reduzir_questoes', 'Reduzir qtd. questões'],
                  ['ampliar_fontes', 'Ampliar fontes'],
                  ['reorganizar_diagramacao', 'Reorganizar diagramação'],
                  ['material_completo', 'Adaptar material completo'],
                ].map(([k, lbl]) => {
                  const active = opcoesAdaptacao.includes(k)
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() =>
                        setOpcoesAdaptacao(prev =>
                          prev.includes(k) ? prev.filter(x => x !== k) : [...prev, k]
                        )
                      }
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600'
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Ano Letivo *</label>
              <input
                type="text"
                value={anoLetivo}
                onChange={e => setAnoLetivo(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Segmento</label>
              <select
                value={segmento}
                onChange={e => setSegmento(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Selecione...</option>
                {(cfgNiveisEnsino || []).length > 0 ? (
                  cfgNiveisEnsino.map(n => (
                    <option key={n.id} value={n.nome}>{n.nome}</option>
                  ))
                ) : (
                  <>
                    <option value="Educação Infantil">Educação Infantil</option>
                    <option value="Ensino Fundamental I">Ensino Fundamental I</option>
                    <option value="Ensino Fundamental II">Ensino Fundamental II</option>
                    <option value="Ensino Médio">Ensino Médio</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Série *</label>
              <input
                list="series-list"
                value={serie}
                onChange={e => setSerie(e.target.value)}
                placeholder="Ex: 3º Ano EF"
                required
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <datalist id="series-list">
                {(cfgSeries || []).map(s => (
                  <option key={s.id} value={s.nome} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Turma</label>
              <select
                value={turma}
                onChange={e => setTurma(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Todas / Geral</option>
                {(turmas || []).map(t => (
                  <option key={t.id} value={t.nome}>{t.nome} ({t.serie})</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Aluno específico (opcional)
              </label>
              <select
                value={idAluno}
                onChange={e => setIdAluno(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Uso geral / Turma</option>
                {(alunos || [])
                  .filter(a => !turma || a.turma === turma)
                  .slice(0, 200)
                  .map(a => (
                    <option key={a.id} value={a.id}>{a.nome} — {a.turma}</option>
                  ))}
              </select>
              {loadingPerfil && <span className="text-[11px] text-blue-600">Carregando perfil pedagógico...</span>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Disciplina *</label>
              <input
                list="disciplinas-list"
                value={disciplina}
                onChange={e => setDisciplina(e.target.value)}
                placeholder="Ex: Matemática"
                required
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <datalist id="disciplinas-list">
                {(cfgDisciplinas || []).map(d => (
                  <option key={d.id} value={d.nome} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Bimestre</label>
              <select
                value={bimestre}
                onChange={e => setBimestre(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="1º Bimestre">1º Bimestre</option>
                <option value="2º Bimestre">2º Bimestre</option>
                <option value="3º Bimestre">3º Bimestre</option>
                <option value="4º Bimestre">4º Bimestre</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Conteúdo / Assunto {modo === 'zero' ? '*' : ''}
            </label>
            <input
              type="text"
              value={conteudo}
              onChange={e => setConteudo(e.target.value)}
              placeholder="Ex: Multiplicação com grupos iguais, Frações equivalentes, Interpretação de crônica..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Objetivos de aprendizagem
              </label>
              <textarea
                rows={3}
                value={objetivos}
                onChange={e => setObjetivos(e.target.value)}
                placeholder="Um objetivo por linha..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Habilidades da BNCC & Conhecimentos Prévios
              </label>
              <input
                type="text"
                value={habilidadesBncc}
                onChange={e => setHabilidadesBncc(e.target.value)}
                placeholder="Ex: EF03MA07, EF03MA08"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm mb-2"
              />
              <input
                type="text"
                value={conhecimentosPrevios}
                onChange={e => setConhecimentosPrevios(e.target.value)}
                placeholder="Conhecimentos prévios do aluno..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setEtapa(2)}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium flex items-center gap-1.5 hover:bg-blue-700"
            >
              Próxima Etapa <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {/* ETAPA 2 */}
      {etapa === 2 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
          <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-200 flex items-start gap-2">
            <UserCheck size={16} className="shrink-0 mt-0.5" />
            <span>
              <strong>Privacidade & Inclusão (LGPD):</strong> Nenhum nome ou laudo médico é enviado à IA. O diagnóstico não determina automaticamente o nível de adaptação; a IA prioriza as habilidades e recomendações pedagógicas informadas.
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              Necessidades educacionais específicas (seleção múltipla opcional)
            </label>
            <div className="flex flex-wrap gap-2">
              {CONDICOES_PEDAGOGICAS.map(cond => {
                const active = perfil.condicoes.includes(cond)
                return (
                  <button
                    key={cond}
                    type="button"
                    onClick={() => toggleCondicao(cond)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {cond}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {[
              ['nivel_aprendizagem', 'Nível atual de aprendizagem', ['inicial', 'em_desenvolvimento', 'consolidado', 'avancado']],
              ['capacidade_leitura', 'Capacidade de leitura', ['nao_alfabetizado', 'silabico', 'fluencia_basica', 'adequada']],
              ['capacidade_escrita', 'Capacidade de escrita', ['pre_silabica', 'com_apoio', 'adequada', 'autonoma']],
              ['capacidade_interpretacao', 'Interpretação', ['concreta_visual', 'frases_curtas', 'adequada', 'critica']],
              ['raciocinio_matematico', 'Raciocínio matemático', ['contagem_concreta', 'operacoes_guiadas', 'adequado', 'abstrato']],
              ['coordenacao_motora', 'Coordenação motora', ['necessita_traco_amplo', 'em_desenvolvimento', 'adequada']],
              ['nivel_autonomia', 'Nível de autonomia', ['mediacao_constante', 'parcial', 'independente']],
            ].map(([field, label, options]) => (
              <div key={String(field)}>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">{label as string}</label>
                <select
                  value={(perfil as any)[field as string]}
                  onChange={e => setPerfil(prev => ({ ...prev, [field as string]: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                >
                  {(options as string[]).map(opt => (
                    <option key={opt} value={opt}>{opt.replace(/_/g, ' ')}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Interesses do estudante</label>
              <input
                type="text"
                value={perfil.interesses}
                onChange={e => setPerfil(prev => ({ ...prev, interesses: e.target.value }))}
                placeholder="Ex: música, esportes, tecnologia, animais..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Dificuldades específicas</label>
              <input
                type="text"
                value={perfil.dificuldades_especificas}
                onChange={e => setPerfil(prev => ({ ...prev, dificuldades_especificas: e.target.value }))}
                placeholder="Ex: enunciados longos, troca de letras, cálculos sem apoio visual..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Recomendações pedagógicas</label>
              <textarea
                rows={2}
                value={perfil.recomendacoes_pedagogicas}
                onChange={e => setPerfil(prev => ({ ...prev, recomendacoes_pedagogicas: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Observações adicionais / PEI</label>
              <textarea
                rows={2}
                value={perfil.observacoes_adicionais}
                onChange={e => setPerfil(prev => ({ ...prev, observacoes_adicionais: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5"
              />
            </div>
          </div>

          <div className="flex justify-between">
            <button type="button" onClick={() => setEtapa(1)} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm flex items-center gap-1.5">
              <ArrowLeft size={15} /> Anterior
            </button>
            <button type="button" onClick={() => setEtapa(3)} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium flex items-center gap-1.5 hover:bg-blue-700">
              Próxima Etapa <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {/* ETAPA 3 */}
      {etapa === 3 && (
        <div className="space-y-5">
          {/* Níveis de adaptação */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                id: 'nivel_1_leve',
                title: 'Nível 1 — Leve',
                desc: 'Preserva conteúdo, enunciados objetivos, fontes 14–16pt, menos distrações.',
              },
              {
                id: 'nivel_2_moderado',
                title: 'Nível 2 — Moderado',
                desc: 'Simplificação, apoio visual frequente, fontes 18–22pt, divisão em etapas.',
              },
              {
                id: 'nivel_3_intensivo',
                title: 'Nível 3 — Intensivo',
                desc: 'Comandos curtos, apoio visual predominante, fontes 24–32pt, concreto.',
              },
              {
                id: 'nivel_4_personalizado',
                title: 'Nível 4 — Personalizado',
                desc: 'Configure livremente todos os parâmetros visuais e estruturais.',
              },
            ].map(lv => (
              <button
                key={lv.id}
                type="button"
                onClick={() => handleSelectNivel(lv.id as NivelAdaptacao)}
                className={`p-4 rounded-xl border text-left transition ${
                  nivelAdaptacao === lv.id
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 ring-1 ring-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-sm text-slate-900 dark:text-white">{lv.title}</span>
                  {nivelAdaptacao === lv.id && <Check size={16} className="text-blue-600" />}
                </div>
                <p className="text-xs text-slate-500">{lv.desc}</p>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Tipo de Material e Questões */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                Tipo de Material & Estrutura
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Tipo principal</label>
                  <select
                    value={tipoMaterial}
                    onChange={e => setTipoMaterial(e.target.value as TipoMaterial)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {TIPOS_MATERIAIS_OPCOES.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Quantidade de atividades</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={quantidadeQuestoes}
                    onChange={e => setQuantidadeQuestoes(Math.min(20, Math.max(1, Number(e.target.value) || 4)))}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Combinar formatos de questões no material:
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ['multipla_escolha', 'Múltipla escolha'],
                    ['discursiva', 'Discursiva'],
                    ['verdadeiro_falso', 'V ou F'],
                    ['completar', 'Completar'],
                    ['ligar_colunas', 'Ligar colunas'],
                    ['associacao', 'Associação'],
                    ['matematica_visual', 'Matemática visual'],
                    ['alfabetizacao', 'Alfabetização'],
                    ['pontilhado', 'Pontilhado'],
                    ['coordenacao_motora', 'Coord. motora'],
                    ['sequencia_logica', 'Sequência lógica'],
                  ].map(([id, lbl]) => {
                    const active = tiposQuestoes.includes(id as TipoQuestao)
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => toggleTipoQuestao(id as TipoQuestao)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600'
                        }`}
                      >
                        {lbl}
                      </button>
                    )
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-2">
                <input
                  type="checkbox"
                  checked={allowAiImages}
                  onChange={e => setAllowAiImages(e.target.checked)}
                  className="rounded"
                />
                <span>Permitir geração de ilustrações artísticas por IA além dos SVGs vetoriais</span>
              </label>

              {/* Mini Preview de Tipografia */}
              <div
                className="p-4 rounded-xl border border-slate-200 bg-white text-slate-900"
                style={{
                  fontFamily: configVisual.familiaTipografica,
                  fontSize: `${Math.min(24, configVisual.tamanhoFontePt)}px`,
                  letterSpacing: `${configVisual.espacamentoLetrasPx}px`,
                  lineHeight: configVisual.espacamentoLinhas,
                  filter: configVisual.modoImpressao === 'preto_branco' ? 'grayscale(100%)' : 'none',
                }}
              >
                <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">Pré-visualização em tempo real</div>
                <div>
                  {configVisual.estiloLetra === 'maiuscula' || configVisual.estiloLetra === 'bastao'
                    ? '1. CONTE AS MAÇÃS E ESCREVA O RESULTADO.'
                    : '1. Conte as maçãs e escreva o resultado.'}
                </div>
              </div>
            </div>

            {/* Painel Visual Completo */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
              <h3 className="font-semibold text-sm text-slate-900 dark:text-white mb-3">
                Configurações Visuais e Acessibilidade
              </h3>
              <ConfigVisualPanel config={configVisual} onChange={setConfigVisual} compact />
            </div>
          </div>

          {generating && (
            <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Loader2 size={20} className="animate-spin text-blue-600 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-blue-900 dark:text-blue-200">
                    {PROGRESS_STEPS[progressIdx]}
                  </div>
                  <div className="w-48 h-1.5 bg-blue-200 rounded-full mt-1.5 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all duration-500"
                      style={{ width: `${((progressIdx + 1) / PROGRESS_STEPS.length) * 100}%` }}
                    />
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelGeneration}
                className="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-600 text-xs font-medium flex items-center gap-1 hover:bg-rose-50"
              >
                <XCircle size={14} /> Cancelar
              </button>
            </div>
          )}

          <div className="flex justify-between">
            <button type="button" onClick={() => setEtapa(2)} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm flex items-center gap-1.5">
              <ArrowLeft size={15} /> Anterior
            </button>
            <button
              type="submit"
              disabled={generating}
              className="px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold flex items-center gap-2 hover:bg-blue-700 disabled:opacity-60 shadow-sm"
            >
              {generating ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />}
              {modo === 'zero' ? 'Gerar Material Adaptado' : 'Adaptar Material com IA'}
            </button>
          </div>
        </div>
      )}
    </form>
  )
}
