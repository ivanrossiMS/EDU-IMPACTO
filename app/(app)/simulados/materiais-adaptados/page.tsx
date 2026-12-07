'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  BookMarked,
  Clock,
  Copy,
  Edit3,
  FolderOpen,
  History,
  LayoutTemplate,
  Loader2,
  PlusCircle,
  Search,
  Sparkles,
  Star,
  Trash2,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { useApp } from '@/lib/context'
import {
  ConfigVisualMaterial,
  DEFAULT_CONFIG_VISUAL_BY_LEVEL,
  MaterialAdaptadoRecord,
  NivelAdaptacao,
  StatusMaterial,
  TIPOS_MATERIAIS_OPCOES,
  TipoMaterial,
} from '@/types/materiais-adaptados'
import { classifyStaffTier } from '@/lib/materiais-adaptados/permissions'
import { NovoMaterialWizard } from '@/components/simulados/materiais-adaptados/NovoMaterialWizard'
import { AdaptarLivroWizard } from '@/components/simulados/materiais-adaptados/AdaptarLivroWizard'
import { MaterialVisualEditor } from '@/components/simulados/materiais-adaptados/MaterialVisualEditor'

type MainTab = 'livro' | 'novo' | 'meus' | 'banco' | 'alunos' | 'modelos' | 'historico'

const BUILTIN_MODELS: Array<{
  id: string
  titulo: string
  descricao: string
  segmento: string
  serie: string
  nivel_adaptacao: NivelAdaptacao
  tipo_material: TipoMaterial
  config_visual: ConfigVisualMaterial
}> = [
  {
    id: 'builtin-ei-motora',
    titulo: 'Educação Infantil — Coordenação Motora e Formas',
    descricao: 'Traçados amplos, formas geométricas e fonte bastão 26pt.',
    segmento: 'Educação Infantil',
    serie: 'Infantil V',
    nivel_adaptacao: 'nivel_3_intensivo',
    tipo_material: 'coordenacao_motora',
    config_visual: DEFAULT_CONFIG_VISUAL_BY_LEVEL.nivel_3_intensivo,
  },
  {
    id: 'builtin-1ano-alfab',
    titulo: '1º Ano — Alfabetização com Figuras e Letras Ampliadas',
    descricao: 'Associação palavra-imagem, letras em caixa alta e linhas auxiliares.',
    segmento: 'Ensino Fundamental I',
    serie: '1º Ano EF',
    nivel_adaptacao: 'nivel_2_moderado',
    tipo_material: 'alfabetizacao',
    config_visual: { ...DEFAULT_CONFIG_VISUAL_BY_LEVEL.nivel_2_moderado, estiloLetra: 'bastao', tamanhoFontePt: 22 },
  },
  {
    id: 'builtin-3ano-mult',
    titulo: '3º Ano — Multiplicação com Representação Visual',
    descricao: 'Grupos de quantidades ilustrados e etapas guiadas.',
    segmento: 'Ensino Fundamental I',
    serie: '3º Ano EF',
    nivel_adaptacao: 'nivel_2_moderado',
    tipo_material: 'matematica',
    config_visual: DEFAULT_CONFIG_VISUAL_BY_LEVEL.nivel_2_moderado,
  },
  {
    id: 'builtin-em-adaptado',
    titulo: 'Ensino Médio — Adaptação Curricular sem Infantilização',
    descricao: 'Linguagem madura, enunciados objetivos, alto foco e organização limpa.',
    segmento: 'Ensino Médio',
    serie: '2ª Série EM',
    nivel_adaptacao: 'nivel_1_leve',
    tipo_material: 'avaliacao_adaptada',
    config_visual: DEFAULT_CONFIG_VISUAL_BY_LEVEL.nivel_1_leve,
  },
]

const STATUS_BADGE: Record<StatusMaterial, { label: string; cls: string }> = {
  rascunho: { label: 'Rascunho', cls: 'bg-slate-100 text-slate-700' },
  aguardando_revisao: { label: 'Aguardando revisão', cls: 'bg-amber-100 text-amber-800' },
  correcao_solicitada: { label: 'Correção solicitada', cls: 'bg-rose-100 text-rose-800' },
  aprovado: { label: 'Aprovado', cls: 'bg-emerald-100 text-emerald-800' },
  arquivado: { label: 'Arquivado', cls: 'bg-slate-200 text-slate-600' },
}

export default function MateriaisAdaptadosPage() {
  const { currentUser, currentUserPerfil } = useApp()
  const userTier = classifyStaffTier(currentUserPerfil || currentUser?.perfil, currentUser?.cargo)

  const [activeTab, setActiveTab] = useState<MainTab>('livro')
  const [editingMaterial, setEditingMaterial] = useState<MaterialAdaptadoRecord | null>(null)
  const [selectedTemplate, setSelectedTemplate] = useState<any>(null)

  // List state
  const [items, setItems] = useState<MaterialAdaptadoRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)

  // Filters
  const [search, setSearch] = useState('')
  const [filterAno, setFilterAno] = useState('')
  const [filterSegmento, setFilterSegmento] = useState('')
  const [filterDisciplina, setFilterDisciplina] = useState('')
  const [filterNivel, setFilterNivel] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [filterTipo, setFilterTipo] = useState('')

  // Models & AI Logs
  const [customModels, setCustomModels] = useState<any[]>([])
  const [iaLogs, setIaLogs] = useState<any[]>([])
  const [iaResumo, setIaResumo] = useState<any>(null)
  const [recoverableDrafts, setRecoverableDrafts] = useState<Array<{ key: string; titulo: string; updatedAt: number }>>([])

  const loadList = useCallback(async (targetTab: 'meus' | 'biblioteca' | 'aluno', targetPage = 1) => {
    setLoading(true)
    try {
      const qs = new URLSearchParams({
        tab: targetTab,
        page: String(targetPage),
        pageSize: '18',
      })
      if (search) qs.set('search', search)
      if (filterAno) qs.set('anoLetivo', filterAno)
      if (filterSegmento) qs.set('segmento', filterSegmento)
      if (filterDisciplina) qs.set('disciplina', filterDisciplina)
      if (filterNivel) qs.set('nivel', filterNivel)
      if (filterStatus) qs.set('status', filterStatus)
      if (filterTipo) qs.set('tipo', filterTipo)

      const res = await fetch(`/api/materiais-adaptados?${qs.toString()}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao carregar materiais')
      setItems(json.data || [])
      setTotalPages(json.pagination?.totalPages || 1)
      setPage(targetPage)
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }, [search, filterAno, filterSegmento, filterDisciplina, filterNivel, filterStatus, filterTipo])

  useEffect(() => {
    if (activeTab === 'meus') loadList('meus', 1)
    else if (activeTab === 'banco') loadList('biblioteca', 1)
    else if (activeTab === 'alunos') loadList('aluno', 1)
    else if (activeTab === 'modelos') {
      fetch('/api/materiais-adaptados/modelos')
        .then(r => r.json())
        .then(j => setCustomModels(j.data || []))
        .catch(() => {})
    } else if (activeTab === 'historico') {
      fetch('/api/materiais-adaptados/ia-stats')
        .then(r => r.json())
        .then(j => {
          setIaLogs(j.data || [])
          setIaResumo(j.resumo || null)
        })
        .catch(() => {})

      // Verificar rascunhos locais para recuperação de sessão
      try {
        const drafts: Array<{ key: string; titulo: string; updatedAt: number }> = []
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i)
          if (k && k.startsWith('ma_draft_')) {
            const parsed = JSON.parse(localStorage.getItem(k) || '{}')
            if (parsed?.titulo) {
              drafts.push({ key: k, titulo: parsed.titulo, updatedAt: parsed.updatedAt || Date.now() })
            }
          }
        }
        setRecoverableDrafts(drafts)
      } catch {}
    }
  }, [activeTab, loadList])

  const openMaterialEditor = async (id: string) => {
    try {
      setLoading(true)
      const res = await fetch(`/api/materiais-adaptados/${id}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao abrir material')
      setEditingMaterial(json.data)
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleDuplicate = async (item: MaterialAdaptadoRecord) => {
    try {
      const resFull = await fetch(`/api/materiais-adaptados/${item.id}`)
      const jsonFull = await resFull.json()
      if (!resFull.ok) throw new Error(jsonFull.error)
      const full = jsonFull.data

      const resCreate = await fetch('/api/materiais-adaptados', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...full,
          titulo: `${full.titulo} (Cópia)`,
          status: 'rascunho',
          compartilhado_biblioteca: false,
        }),
      })
      if (!resCreate.ok) throw new Error('Erro ao duplicar material')
      toast.success('Material duplicado em Meus Materiais!')
      if (activeTab === 'meus') loadList('meus', 1)
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Deseja excluir permanentemente este material adaptado?')) return
    try {
      const res = await fetch(`/api/materiais-adaptados/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Erro ao excluir')
      setItems(prev => prev.filter(i => i.id !== id))
      toast.success('Material excluído.')
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const handleToggleFavorite = async (id: string) => {
    try {
      const res = await fetch(`/api/materiais-adaptados/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toggleFavorito: true }),
      })
      const json = await res.json()
      if (res.ok && json.data) {
        setItems(prev => prev.map(it => (it.id === id ? { ...it, favorito_por: json.data.favorito_por } : it)))
      }
    } catch {}
  }

  const groupedByAluno = useMemo(() => {
    const map = new Map<string, { nome: string; materiais: MaterialAdaptadoRecord[] }>()
    items.forEach(m => {
      const key = m.id_aluno || 'sem-aluno'
      const cur = map.get(key) || { nome: m.aluno_nome_cache || 'Estudante Vinculado', materiais: [] }
      cur.materiais.push(m)
      map.set(key, cur)
    })
    return Array.from(map.entries())
  }, [items])

  if (editingMaterial) {
    return (
      <div className="p-2 sm:p-4">
        <MaterialVisualEditor
          material={editingMaterial}
          userTier={userTier}
          onBack={() => {
            setEditingMaterial(null)
            if (activeTab === 'meus') loadList('meus', page)
            else if (activeTab === 'banco') loadList('biblioteca', page)
            else if (activeTab === 'alunos') loadList('aluno', page)
          }}
          onSaved={updated => setEditingMaterial(updated)}
        />
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold mb-2">
            <Sparkles size={13} /> Educação Inclusiva & IA
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            Materiais Adaptados
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Envie fotos das páginas do livro normal e a IA transforma em um material didático adaptado, editável e pronto para impressão.
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <nav className="flex flex-wrap gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800">
        {[
          { id: 'livro', label: 'Adaptar Livro (Fotos)', icon: <Sparkles size={15} /> },
          { id: 'novo', label: 'Criar do Zero / Prova', icon: <PlusCircle size={15} /> },
          { id: 'meus', label: 'Meus materiais', icon: <FolderOpen size={15} /> },
          { id: 'banco', label: 'Banco da escola', icon: <BookMarked size={15} /> },
          { id: 'alunos', label: 'Por aluno', icon: <Users size={15} /> },
          { id: 'modelos', label: 'Modelos', icon: <LayoutTemplate size={15} /> },
          { id: 'historico', label: 'Histórico', icon: <History size={15} /> },
        ].map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id as MainTab)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition ${
              activeTab === t.id
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </nav>

      {/* TAB 0: ADAPTAR LIVRO POR FOTOS (PRINCIPAL) */}
      {activeTab === 'livro' && (
        <AdaptarLivroWizard
          initialPreset={
            selectedTemplate
              ? {
                  nivel: selectedTemplate.nivel_adaptacao,
                  configVisual: selectedTemplate.config_visual,
                }
              : null
          }
          onGenerated={mat => {
            setSelectedTemplate(null)
            setEditingMaterial(mat)
          }}
        />
      )}

      {/* TAB 1: NOVO MATERIAL DO ZERO */}
      {activeTab === 'novo' && (
        <NovoMaterialWizard
          initialTemplate={selectedTemplate}
          onGenerated={mat => {
            setSelectedTemplate(null)
            setEditingMaterial(mat)
          }}
        />
      )}

      {/* TABS 2, 3, 4: MEUS MATERIAIS / BANCO DE MATERIAIS / MATERIAIS POR ALUNO */}
      {(activeTab === 'meus' || activeTab === 'banco' || activeTab === 'alunos') && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
            <div className="lg:col-span-2 relative">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Buscar título, conteúdo ou disciplina..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>

            <select
              value={filterAno}
              onChange={e => setFilterAno(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2"
            >
              <option value="">Todos os anos</option>
              <option value="2026">2026</option>
              <option value="2025">2025</option>
            </select>

            <select
              value={filterNivel}
              onChange={e => setFilterNivel(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2"
            >
              <option value="">Todos os níveis</option>
              <option value="nivel_1_leve">Nível 1 — Leve</option>
              <option value="nivel_2_moderado">Nível 2 — Moderado</option>
              <option value="nivel_3_intensivo">Nível 3 — Intensivo</option>
              <option value="nivel_4_personalizado">Nível 4 — Personalizado</option>
            </select>

            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2"
            >
              <option value="">Todos os status</option>
              <option value="rascunho">Rascunho</option>
              <option value="aguardando_revisao">Aguardando revisão</option>
              <option value="correcao_solicitada">Correção solicitada</option>
              <option value="aprovado">Aprovado</option>
            </select>

            <select
              value={filterTipo}
              onChange={e => setFilterTipo(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2"
            >
              <option value="">Todos os tipos</option>
              {TIPOS_MATERIAIS_OPCOES.map(t => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16 text-slate-500 gap-2 text-sm">
              <Loader2 size={18} className="animate-spin" /> Carregando materiais...
            </div>
          ) : items.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
              <p className="text-sm text-slate-500">Nenhum material encontrado com os filtros selecionados.</p>
              <button
                type="button"
                onClick={() => setActiveTab('novo')}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Criar primeiro material adaptado
              </button>
            </div>
          ) : activeTab === 'alunos' ? (
            <div className="space-y-4">
              {groupedByAluno.map(([alunoKey, group]) => (
                <div key={alunoKey} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h3 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <Users size={15} className="text-blue-600" /> {group.nome}
                    </h3>
                    <span className="text-xs text-slate-500">{group.materiais.length} material(is)</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {group.materiais.map(item => (
                      <div key={item.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-xs text-slate-900 dark:text-white truncate">{item.titulo}</div>
                          <div className="text-[11px] text-slate-500">{item.disciplina} • {item.serie}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openMaterialEditor(item.id)}
                          className="px-2.5 py-1 rounded bg-blue-600 text-white text-xs font-medium shrink-0"
                        >
                          Abrir
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {items.map(item => {
                const isFav = Array.isArray(item.favorito_por) && currentUser?.id && item.favorito_por.includes(currentUser.id)
                const badge = STATUS_BADGE[item.status] || STATUS_BADGE.rascunho
                return (
                  <div key={item.id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3 hover:border-blue-400 transition">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleFavorite(item.id)}
                          className={isFav ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'}
                          title="Favoritar"
                        >
                          <Star size={15} fill={isFav ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                      <h3 className="font-semibold text-sm text-slate-900 dark:text-white line-clamp-2">
                        {item.titulo}
                      </h3>
                      <p className="text-xs text-slate-500 line-clamp-2">
                        {item.disciplina} • {item.serie} • {item.nivel_adaptacao.replace(/_/g, ' ')}
                      </p>
                      <div className="text-[11px] text-slate-400">
                        Prof. {item.professor_nome} • v{item.versao_atual}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 gap-2">
                      <button
                        type="button"
                        onClick={() => openMaterialEditor(item.id)}
                        className="flex-1 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium flex items-center justify-center gap-1 hover:bg-blue-700"
                      >
                        <Edit3 size={13} /> Abrir Editor
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(item)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 hover:bg-slate-50"
                        title="Duplicar"
                      >
                        <Copy size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500 hover:bg-rose-50"
                        title="Excluir"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => loadList(activeTab === 'meus' ? 'meus' : activeTab === 'banco' ? 'biblioteca' : 'aluno', page - 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs disabled:opacity-40"
              >
                Anterior
              </button>
              <span className="text-xs text-slate-500">Página {page} de {totalPages}</span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => loadList(activeTab === 'meus' ? 'meus' : activeTab === 'banco' ? 'biblioteca' : 'aluno', page + 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs disabled:opacity-40"
              >
                Próxima
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: MODELOS PEDAGÓGICOS */}
      {activeTab === 'modelos' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[...BUILTIN_MODELS, ...customModels].map(m => (
            <div key={m.id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
                  {m.segmento || 'Institucional'} • {m.serie || 'Geral'}
                </span>
                <h3 className="font-bold text-base text-slate-900 dark:text-white mt-1">{m.titulo}</h3>
                <p className="text-xs text-slate-500 mt-1">{m.descricao}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedTemplate(m)
                  setActiveTab('livro')
                  toast.success('Modelo aplicado ao adaptador de livro!')
                }}
                className="self-start px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold"
              >
                Usar este modelo
              </button>
            </div>
          ))}
        </div>
      )}

      {/* TAB 6: HISTÓRICO DE GERAÇÕES & RECUPERAÇÃO */}
      {activeTab === 'historico' && (
        <div className="space-y-5">
          {recoverableDrafts.length > 0 && (
            <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <Clock size={14} /> Sessões Locais Recuperáveis
              </h3>
              <div className="flex flex-wrap gap-2">
                {recoverableDrafts.map(d => (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => openMaterialEditor(d.key.replace('ma_draft_', ''))}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 text-xs font-medium hover:bg-amber-100"
                  >
                    Retomar: {d.titulo}
                  </button>
                ))}
              </div>
            </div>
          )}

          {iaResumo && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500">Total de Gerações IA</div>
                <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{iaResumo.totalGeracoes}</div>
              </div>
              <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500">Tokens Consumidos</div>
                <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                  {(iaResumo.totalTokensIn + iaResumo.totalTokensOut).toLocaleString('pt-BR')}
                </div>
              </div>
              {iaResumo.canViewCosts && (
                <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500">Custo Estimado (Admin/Direção)</div>
                  <div className="text-2xl font-bold text-emerald-600 mt-1">US$ {iaResumo.totalCostUsd}</div>
                </div>
              )}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Ação</th>
                  <th className="px-4 py-3">Modelo</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Duração</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {iaLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Nenhum registro de geração encontrado.
                    </td>
                  </tr>
                ) : (
                  iaLogs.map(log => (
                    <tr key={log.id}>
                      <td className="px-4 py-2.5 text-slate-500">
                        {new Date(log.created_at).toLocaleString('pt-BR')}
                      </td>
                      <td className="px-4 py-2.5 font-medium">{log.acao}</td>
                      <td className="px-4 py-2.5 text-slate-500">{log.modelo}</td>
                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full font-medium ${
                          log.status === 'sucesso' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                        }`}>
                          {log.status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-500">{log.duracao_ms} ms</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
