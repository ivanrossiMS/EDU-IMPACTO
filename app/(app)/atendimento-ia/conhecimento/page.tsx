'use client'

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  Database,
  Upload,
  Plus,
  Search,
  Trash2,
  Edit3,
  FileText,
  Image as ImageIcon,
  Video,
  Mic,
  Sparkles,
  X,
  ExternalLink,
  Loader2,
  BookOpen,
  Layers,
  Send,
  RefreshCw,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { uploadFileToSupabase } from '@/lib/upload/uploadClient'
import { toast } from 'sonner'
import { AtendimentoShell } from '@/components/atendimento-ia/AtendimentoShell'
import { AtendimentoKbItem, AtendimentoMediaKitItem } from '@/lib/atendimento-ia/types'

function setupDialogLightDismiss(dialog: HTMLDialogElement | null, onDismiss: () => void) {
  if (!dialog) return () => {}
  const handleClose = () => onDismiss()
  if ('closedBy' in HTMLDialogElement.prototype) {
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }
  let pressedOutside = false
  const isOutside = (e: PointerEvent) => {
    const r = dialog.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }
  const onDown = (e: PointerEvent) => {
    pressedOutside = isOutside(e)
  }
  const onUp = (e: PointerEvent) => {
    if (pressedOutside && isOutside(e)) dialog.close()
  }
  dialog.addEventListener('pointerdown', onDown)
  dialog.addEventListener('pointerup', onUp)
  dialog.addEventListener('close', handleClose)
  return () => {
    dialog.removeEventListener('pointerdown', onDown)
    dialog.removeEventListener('pointerup', onUp)
    dialog.removeEventListener('close', handleClose)
  }
}

export default function AtendimentoConhecimentoPage() {
  const [migrationRequired, setMigrationRequired] = useState(false)
  const [tab, setTab] = useState<'kb' | 'media'>('kb')
  const [refreshing, setRefreshing] = useState(false)

  // Knowledge Base
  const [kbItems, setKbItems] = useState<AtendimentoKbItem[]>([])
  const [loadingKb, setLoadingKb] = useState(true)
  const [localFilterQ, setLocalFilterQ] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('todas')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchTestResults, setSearchTestResults] = useState<any[] | null>(null)
  const [kbModalOpen, setKbModalOpen] = useState(false)
  const [editingKb, setEditingKb] = useState<AtendimentoKbItem | null>(null)
  const [kbForm, setKbForm] = useState({
    title: '',
    category: 'Pedagógico',
    source_type: 'text' as 'text' | 'faq' | 'table',
    content: '',
    tags: '',
    priority: 1,
  })
  const [uploadingKbFile, setUploadingKbFile] = useState(false)
  const [savingKb, setSavingKb] = useState(false)
  const [testingSearch, setTestingSearch] = useState(false)
  const [confirmDeleteKbId, setConfirmDeleteKbId] = useState<string | null>(null)
  const kbDialogRef = useRef<HTMLDialogElement>(null)

  // Media Kit
  const [mediaItems, setMediaItems] = useState<AtendimentoMediaKitItem[]>([])
  const [mediaModalOpen, setMediaModalOpen] = useState(false)
  const [editingMedia, setEditingMedia] = useState<AtendimentoMediaKitItem | null>(null)
  const [mediaTitle, setMediaTitle] = useState('')
  const [mediaDesc, setMediaDesc] = useState('')
  const [mediaCat, setMediaCat] = useState('Estrutura & Tour')
  const [mediaKeywords, setMediaKeywords] = useState('')
  const [mediaAiCanSend, setMediaAiCanSend] = useState(true)
  const [mediaFile, setMediaFile] = useState<File | null>(null)
  const [uploadingMedia, setUploadingMedia] = useState(false)
  const [confirmDeleteMediaId, setConfirmDeleteMediaId] = useState<string | null>(null)
  const mediaDialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dlg = kbDialogRef.current
    if (!dlg) return
    if (kbModalOpen) {
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      dlg.close()
    }
  }, [kbModalOpen])

  useEffect(() => {
    return setupDialogLightDismiss(kbDialogRef.current, () => setKbModalOpen(false))
  }, [])

  useEffect(() => {
    const dlg = mediaDialogRef.current
    if (!dlg) return
    if (mediaModalOpen) {
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      dlg.close()
    }
  }, [mediaModalOpen])

  useEffect(() => {
    return setupDialogLightDismiss(mediaDialogRef.current, () => {
      setMediaModalOpen(false)
      setEditingMedia(null)
    })
  }, [])

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    else setLoadingKb(true)
    try {
      const [kbRes, mkRes] = await Promise.all([
        apiFetch('/api/atendimento-ia/conhecimento'),
        apiFetch('/api/atendimento-ia/midia-kit'),
      ])
      const kbData = await kbRes.json()
      const mkData = await mkRes.json()
      if (kbData.migrationRequired || mkData.migrationRequired) {
        setMigrationRequired(true)
      } else {
        setMigrationRequired(false)
        setKbItems(kbData.items || [])
        setMediaItems(mkData.items || [])
      }
    } finally {
      setLoadingKb(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadData(false)
  }, [loadData])

  const stats = useMemo(() => {
    const totalChunks = kbItems.reduce((acc, i) => acc + Number(i.chunk_count || 0), 0)
    const vectorCount = kbItems.filter((i) => i.embedding_status === 'indexed').length
    const totalSends = mediaItems.reduce((acc, m) => acc + Number(m.send_count || 0), 0)
    const aiEnabledMedia = mediaItems.filter((m) => m.ai_can_send).length
    return {
      kbCount: kbItems.length,
      totalChunks,
      vectorCount,
      mediaCount: mediaItems.length,
      aiEnabledMedia,
      totalSends,
    }
  }, [kbItems, mediaItems])

  const kbCategories = useMemo(() => {
    const set = new Set<string>()
    kbItems.forEach((i) => {
      if (i.category) set.add(i.category)
    })
    return ['todas', ...Array.from(set)]
  }, [kbItems])

  const filteredKb = useMemo(() => {
    return kbItems.filter((it) => {
      if (selectedCategory !== 'todas' && it.category !== selectedCategory) return false
      if (!localFilterQ.trim()) return true
      const q = localFilterQ.toLowerCase()
      return `${it.title} ${it.category} ${it.content} ${(it.tags || []).join(' ')}`
        .toLowerCase()
        .includes(q)
    })
  }, [kbItems, selectedCategory, localFilterQ])

  const filteredMedia = useMemo(() => {
    if (!localFilterQ.trim()) return mediaItems
    const q = localFilterQ.toLowerCase()
    return mediaItems.filter((m) =>
      `${m.title} ${m.description} ${m.category} ${(m.trigger_keywords || []).join(' ')}`
        .toLowerCase()
        .includes(q)
    )
  }, [mediaItems, localFilterQ])

  const handleTestSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!searchQuery.trim()) {
      setSearchTestResults(null)
      return
    }
    setTestingSearch(true)
    try {
      const res = await apiFetch(`/api/atendimento-ia/conhecimento?search=true&q=${encodeURIComponent(searchQuery)}`)
      const data = await res.json()
      setSearchTestResults(data.results || [])
    } finally {
      setTestingSearch(false)
    }
  }

  const handleSaveKbText = async (e: React.FormEvent) => {
    e.preventDefault()
    if (savingKb) return
    setSavingKb(true)
    try {
      const url = editingKb ? `/api/atendimento-ia/conhecimento/${editingKb.id}` : '/api/atendimento-ia/conhecimento'
      const method = editingKb ? 'PATCH' : 'POST'
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...kbForm,
          tags: kbForm.tags.split(',').map((t) => t.trim()).filter(Boolean),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || 'Erro ao salvar conhecimento.')
        return
      }
      toast.success(`Base de conhecimento atualizada e indexada (${data.item?.chunk_count || 0} blocos)!`)
      setKbModalOpen(false)
      loadData(true)
    } catch {
      toast.error('Erro de conexão ao salvar conhecimento.')
    } finally {
      setSavingKb(false)
    }
  }

  const handleUploadKbFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingKbFile(true)
    try {
      const upRes = await uploadFileToSupabase({
        bucket: 'simulados-arquivos',
        folder: 'atendimento-ia/kb',
        file,
        usageType: 'common',
      })
      if (!upRes.ok || !upRes.path) {
        toast.error(upRes.error || 'Falha ao enviar arquivo ao Storage.')
        return
      }

      const res = await apiFetch('/api/atendimento-ia/conhecimento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storageBucket: 'simulados-arquivos',
          storagePath: upRes.path,
          fileUrl: upRes.url,
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type,
          category: 'Documentos',
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || 'Falha ao processar arquivo.')
      } else {
        toast.success(`Arquivo "${file.name}" extraído e indexado (${data.item?.chunk_count || 0} blocos)!`)
        loadData(true)
      }
    } finally {
      setUploadingKbFile(false)
      e.target.value = ''
    }
  }

  const handleDeleteKb = async (id: string) => {
    const res = await apiFetch(`/api/atendimento-ia/conhecimento/${id}`, { method: 'DELETE' })
    if (res.ok) {
      toast.success('Item removido da base.')
      setConfirmDeleteKbId(null)
      loadData(true)
    }
  }

  const openNewMediaModal = () => {
    setEditingMedia(null)
    setMediaTitle('')
    setMediaDesc('')
    setMediaCat('Estrutura & Tour')
    setMediaKeywords('')
    setMediaAiCanSend(true)
    setMediaFile(null)
    setMediaModalOpen(true)
  }

  const openEditMediaModal = (m: AtendimentoMediaKitItem) => {
    setEditingMedia(m)
    setMediaTitle(m.title || '')
    setMediaDesc(m.description || '')
    setMediaCat(m.category || 'Estrutura & Tour')
    setMediaKeywords((m.trigger_keywords || []).join(', '))
    setMediaAiCanSend(Boolean(m.ai_can_send))
    setMediaFile(null)
    setMediaModalOpen(true)
  }

  const handleSaveMediaKit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingMedia && !mediaFile) {
      toast.error('Selecione um arquivo para cadastrar.')
      return
    }
    setUploadingMedia(true)
    try {
      let uploadedFilePayload: Record<string, any> = {}
      if (mediaFile) {
        const upRes = await uploadFileToSupabase({
          bucket: 'comunicados-midia',
          folder: 'atendimento-ia/kit',
          file: mediaFile,
          usageType: 'fixed',
        })
        if (!upRes.ok || !upRes.url) {
          toast.error(upRes.error || 'Falha ao enviar mídia ao Storage.')
          return
        }
        uploadedFilePayload = {
          fileUrl: upRes.url,
          fileName: mediaFile.name,
          fileSize: mediaFile.size,
          mimeType: mediaFile.type,
        }
      }

      const url = editingMedia
        ? `/api/atendimento-ia/midia-kit/${editingMedia.id}`
        : '/api/atendimento-ia/midia-kit'
      const method = editingMedia ? 'PATCH' : 'POST'

      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...uploadedFilePayload,
          title: mediaTitle || mediaFile?.name || editingMedia?.title || '',
          description: mediaDesc,
          category: mediaCat,
          trigger_keywords: mediaKeywords,
          ai_can_send: mediaAiCanSend,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || 'Erro ao salvar material.')
      } else {
        toast.success(
          editingMedia
            ? 'Material institucional atualizado!'
            : 'Material institucional adicionado ao Kit de Mídia!'
        )
        setMediaModalOpen(false)
        setEditingMedia(null)
        setMediaFile(null)
        loadData(true)
      }
    } finally {
      setUploadingMedia(false)
    }
  }

  const handleDeleteMedia = async (id: string) => {
    const res = await apiFetch(`/api/atendimento-ia/midia-kit/${id}`, { method: 'DELETE' })
    if (res.ok) {
      toast.success('Material removido.')
      setConfirmDeleteMediaId(null)
      loadData(true)
    }
  }

  return (
    <AtendimentoShell
      title="Base de Conhecimento & Kit de Mídia Institucional"
      subtitle="Ensine a IA com textos, FAQs, tabelas, PDFs, DOCX e planilhas, e organize fotos/vídeos/documentos para envio."
      migrationRequired={migrationRequired}
      onRetrySchema={() => loadData(true)}
      actions={
        <div className="kb-header-actions">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="kb-btn-secondary"
          >
            <RefreshCw size={14} className={refreshing ? 'kb-spin' : ''} />
            <span className="kb-hide-sm">Atualizar</span>
          </button>

          {tab === 'kb' ? (
            <>
              <label className="kb-btn-secondary" style={{ cursor: uploadingKbFile ? 'wait' : 'pointer' }}>
                {uploadingKbFile ? <Loader2 size={14} className="kb-spin" /> : <Upload size={14} />}
                <span>{uploadingKbFile ? 'Indexando...' : 'Importar PDF/DOCX/XLSX'}</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.md"
                  style={{ display: 'none' }}
                  onChange={handleUploadKbFile}
                  disabled={uploadingKbFile}
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setEditingKb(null)
                  setKbForm({
                    title: '',
                    category: 'Pedagógico',
                    source_type: 'text',
                    content: '',
                    tags: '',
                    priority: 1,
                  })
                  setKbModalOpen(true)
                }}
                className="kb-btn-primary"
              >
                <Plus size={15} />
                <span>Novo Conhecimento</span>
              </button>
            </>
          ) : (
            <button type="button" onClick={openNewMediaModal} className="kb-btn-primary">
              <Plus size={15} />
              <span>Enviar Foto, Vídeo ou PDF</span>
            </button>
          )}
        </div>
      }
    >
      <div className="kb-root">
        {/* KPIs Bento */}
        <section aria-label="Indicadores da base e mídia" className="kb-kpi-grid">
          <article className="kb-kpi-card">
            <div className="kb-kpi-accent" style={{ background: '#8b5cf6' }} />
            <div className="kb-kpi-top">
              <span className="kb-kpi-label">Artigos na Base</span>
              <span className="kb-kpi-icon" style={{ background: 'rgba(139,92,246,0.14)', color: '#8b5cf6' }}>
                <BookOpen size={16} />
              </span>
            </div>
            <div className="kb-kpi-value" style={{ color: '#8b5cf6' }}>{stats.kbCount}</div>
            <div className="kb-kpi-meta">
              <span>{stats.vectorCount} vetoriais ativos</span>
              <span className="kb-kpi-pill">Anti-alucinação</span>
            </div>
          </article>

          <article className="kb-kpi-card">
            <div className="kb-kpi-accent" style={{ background: '#3b82f6' }} />
            <div className="kb-kpi-top">
              <span className="kb-kpi-label">Blocos Indexados</span>
              <span className="kb-kpi-icon" style={{ background: 'rgba(59,130,246,0.14)', color: '#3b82f6' }}>
                <Layers size={16} />
              </span>
            </div>
            <div className="kb-kpi-value" style={{ color: '#3b82f6' }}>{stats.totalChunks}</div>
            <div className="kb-kpi-meta">
              <span>Trechos semânticos</span>
              <span className="kb-kpi-pill">Busca RAG</span>
            </div>
          </article>

          <article className="kb-kpi-card">
            <div className="kb-kpi-accent" style={{ background: '#06b6d4' }} />
            <div className="kb-kpi-top">
              <span className="kb-kpi-label">Kit de Mídia</span>
              <span className="kb-kpi-icon" style={{ background: 'rgba(6,182,212,0.14)', color: '#06b6d4' }}>
                <ImageIcon size={16} />
              </span>
            </div>
            <div className="kb-kpi-value" style={{ color: '#06b6d4' }}>{stats.mediaCount}</div>
            <div className="kb-kpi-meta">
              <span>{stats.aiEnabledMedia} liberados p/ IA</span>
              <span className="kb-kpi-pill">Fotos, Vídeos & PDF</span>
            </div>
          </article>

          <article className="kb-kpi-card">
            <div className="kb-kpi-accent" style={{ background: '#10b981' }} />
            <div className="kb-kpi-top">
              <span className="kb-kpi-label">Materiais Enviados</span>
              <span className="kb-kpi-icon" style={{ background: 'rgba(16,185,129,0.14)', color: '#10b981' }}>
                <Send size={16} />
              </span>
            </div>
            <div className="kb-kpi-value" style={{ color: '#10b981' }}>{stats.totalSends}</div>
            <div className="kb-kpi-meta">
              <span>Disparos no WhatsApp</span>
              <span className="kb-kpi-pill">Automático + Manual</span>
            </div>
          </article>
        </section>

        {/* Tabs + Filtro Local */}
        <div className="kb-toolbar-card">
          <div className="kb-toolbar-row">
            <div className="kb-segmented" role="tablist" aria-label="Alternar Base e Kit de Mídia">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'kb'}
                onClick={() => setTab('kb')}
                className={`kb-segmented-btn ${tab === 'kb' ? 'is-active' : ''}`}
              >
                <Database size={13} />
                <span>Base de Conhecimento ({kbItems.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'media'}
                onClick={() => setTab('media')}
                className={`kb-segmented-btn ${tab === 'media' ? 'is-active' : ''}`}
              >
                <ImageIcon size={13} />
                <span>Kit de Mídia ({mediaItems.length})</span>
              </button>
            </div>

            <div className="kb-search-box">
              <Search size={14} className="kb-search-icon" />
              <input
                type="search"
                value={localFilterQ}
                onChange={(e) => setLocalFilterQ(e.target.value)}
                placeholder={tab === 'kb' ? 'Filtrar artigos por título, tag ou conteúdo...' : 'Filtrar materiais por título ou gatilho...'}
                className="kb-search-input"
              />
              {localFilterQ && (
                <button
                  type="button"
                  onClick={() => setLocalFilterQ('')}
                  className="kb-search-clear"
                  aria-label="Limpar filtro"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          {tab === 'kb' && kbCategories.length > 1 && (
            <div className="kb-cat-pills">
              {kbCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`kb-cat-pill ${selectedCategory === cat ? 'is-active' : ''}`}
                >
                  {cat === 'todas' ? 'Todas categorias' : cat}
                </button>
              ))}
            </div>
          )}
        </div>

        {tab === 'kb' ? (
          <div className="kb-section-col">
            {/* Testador de Busca Semântica */}
            <form onSubmit={handleTestSearch} className="kb-rag-tester">
              <div className="kb-rag-label">
                <Sparkles size={14} color="#8b5cf6" />
                <span>Testar Busca Semântica da IA:</span>
              </div>
              <div className="kb-search-box" style={{ flex: '1 1 260px' }}>
                <Search size={14} className="kb-search-icon" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ex: horário integral, uniforme, lista de material..."
                  className="kb-search-input"
                />
              </div>
              <button type="submit" disabled={testingSearch} className="kb-btn-purple">
                {testingSearch ? <Loader2 size={14} className="kb-spin" /> : <Sparkles size={14} />}
                <span>{testingSearch ? 'Buscando...' : 'Testar Busca IA'}</span>
              </button>
              {searchTestResults && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('')
                    setSearchTestResults(null)
                  }}
                  className="kb-btn-secondary"
                >
                  Limpar
                </button>
              )}
            </form>

            {searchTestResults && (
              <div className="kb-rag-results">
                <div className="kb-rag-results-title">
                  Trechos recuperados pela IA ({searchTestResults.length})
                </div>
                {searchTestResults.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'hsl(var(--text-secondary))' }}>
                    Nenhum trecho correspondente encontrado.
                  </div>
                ) : (
                  <div className="kb-rag-list">
                    {searchTestResults.map((r, i) => (
                      <div key={i} className="kb-rag-hit">
                        <div className="kb-rag-hit-head">
                          <strong>{r.title}</strong>
                          <span className="kb-score-pill">Relevância {(r.score * 100).toFixed(0)}%</span>
                        </div>
                        <div className="kb-rag-hit-body">{r.content}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {loadingKb ? (
              <div className="kb-grid">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="kb-skeleton" />
                ))}
              </div>
            ) : filteredKb.length === 0 ? (
              <div className="kb-empty-hero">
                <div className="kb-empty-icon">
                  <Database size={28} />
                </div>
                <h2>{kbItems.length === 0 ? 'Base de Conhecimento vazia' : 'Nenhum item encontrado'}</h2>
                <p>
                  {kbItems.length === 0
                    ? 'Adicione textos institucionais, FAQs, tabelas ou importe PDFs, DOCX e planilhas Excel para a IA responder com precisão.'
                    : 'Tente ajustar o termo de filtro ou a categoria selecionada.'}
                </p>
              </div>
            ) : (
              <div className="kb-grid">
                {filteredKb.map((it) => {
                  const isVec = it.embedding_status === 'indexed'
                  return (
                    <article key={it.id} className="kb-card">
                      <div className="kb-card-accent" style={{ background: isVec ? '#10b981' : '#3b82f6' }} />
                      <div className="kb-card-top">
                        <div style={{ minWidth: 0 }}>
                          <h3 className="kb-card-title" title={it.title}>{it.title}</h3>
                          <div className="kb-card-meta">
                            <span>{it.category}</span>
                            <span>·</span>
                            <span>{it.source_type.toUpperCase()}</span>
                            <span>·</span>
                            <span>{it.chunk_count} bloco(s)</span>
                          </div>
                        </div>
                        <span className={`kb-index-pill ${isVec ? 'is-vec' : ''}`}>
                          {isVec ? 'Vetorial + Texto' : 'Busca Lexical'}
                        </span>
                      </div>

                      <p className="kb-card-content">{it.content}</p>

                      {Array.isArray(it.tags) && it.tags.length > 0 && (
                        <div className="kb-tags-row">
                          {it.tags.slice(0, 5).map((tag, idx) => (
                            <span key={idx} className="kb-tag-chip">#{tag}</span>
                          ))}
                        </div>
                      )}

                      <footer className="kb-card-footer">
                        {confirmDeleteKbId === it.id ? (
                          <div className="kb-confirm-row">
                            <span>Excluir item?</span>
                            <button type="button" onClick={() => handleDeleteKb(it.id)} className="kb-btn-danger">
                              Confirmar
                            </button>
                            <button type="button" onClick={() => setConfirmDeleteKbId(null)} className="kb-btn-secondary">
                              Não
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingKb(it)
                                setKbForm({
                                  title: it.title,
                                  category: it.category,
                                  source_type: (['text', 'faq', 'table'].includes(it.source_type)
                                    ? it.source_type
                                    : 'text') as any,
                                  content: it.content,
                                  tags: (it.tags || []).join(', '),
                                  priority: it.priority || 1,
                                })
                                setKbModalOpen(true)
                              }}
                              className="kb-icon-btn"
                              title="Editar"
                            >
                              <Edit3 size={13} />
                              <span>Editar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKbId(it.id)}
                              className="kb-icon-btn is-danger"
                              title="Excluir"
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                      </footer>
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        ) : filteredMedia.length === 0 ? (
          <div className="kb-empty-hero">
            <div className="kb-empty-icon">
              <ImageIcon size={28} />
            </div>
            <h2>Kit de Mídia Institucional vazio</h2>
            <p>
              Envie fotos das salas, vídeo tour, folders em PDF ou listas de materiais para que você e a IA enviem pelo WhatsApp.
            </p>
            <button type="button" onClick={openNewMediaModal} className="kb-btn-primary">
              <Plus size={15} />
              <span>Enviar Primeiro Material</span>
            </button>
          </div>
        ) : (
          <div className="kb-media-grid">
            {filteredMedia.map((m) => (
              <article key={m.id} className="kb-media-card">
                <div className="kb-media-preview">
                  {m.media_type === 'image' ? (
                    <img src={m.file_url} alt={m.title} className="kb-media-img" />
                  ) : (
                    <div className="kb-media-placeholder">
                      {m.media_type === 'video' ? (
                        <Video size={32} />
                      ) : m.media_type === 'audio' ? (
                        <Mic size={32} />
                      ) : (
                        <FileText size={32} />
                      )}
                    </div>
                  )}
                  <span className="kb-media-type-pill">{m.media_type.toUpperCase()}</span>
                </div>

                <div className="kb-media-body">
                  <div className="kb-media-title">{m.title}</div>
                  <div className="kb-media-desc">{m.description || m.file_name}</div>

                  {Array.isArray(m.trigger_keywords) && m.trigger_keywords.length > 0 && (
                    <div className="kb-tags-row">
                      {m.trigger_keywords.map((kw, idx) => (
                        <span key={idx} className="kb-tag-chip">#{kw}</span>
                      ))}
                    </div>
                  )}

                  <footer className="kb-media-footer">
                    <span className={`kb-ai-perm ${m.ai_can_send ? 'is-ok' : ''}`}>
                      {m.ai_can_send ? '✓ IA envia' : 'Manual'} · {m.send_count}x
                    </span>
                    <div style={{ display: 'flex', gap: 5 }}>
                      {confirmDeleteMediaId === m.id ? (
                        <>
                          <button type="button" onClick={() => handleDeleteMedia(m.id)} className="kb-btn-danger">
                            Confirmar
                          </button>
                          <button type="button" onClick={() => setConfirmDeleteMediaId(null)} className="kb-icon-btn">
                            <X size={13} />
                          </button>
                        </>
                      ) : (
                        <>
                          <a
                            href={m.file_url}
                            target="_blank"
                            rel="noreferrer"
                            className="kb-icon-btn"
                            title="Abrir arquivo"
                          >
                            <ExternalLink size={13} />
                          </a>
                          <button
                            type="button"
                            onClick={() => openEditMediaModal(m)}
                            className="kb-icon-btn"
                            title="Editar"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMediaId(m.id)}
                            className="kb-icon-btn is-danger"
                            title="Excluir"
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </footer>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Modal Conhecimento (<dialog>) */}
      <dialog
        ref={kbDialogRef}
        aria-labelledby="kb-modal-title"
        className="kb-modal-dialog"
        {...({ closedby: 'any' } as any)}
      >
        <form onSubmit={handleSaveKbText} className="kb-modal-form">
          <header className="kb-modal-header">
            <div>
              <h1 id="kb-modal-title" className="kb-modal-title">
                {editingKb ? 'Editar Conhecimento' : 'Ensinar Novo Conhecimento à IA'}
              </h1>
              <p className="kb-modal-subtitle">Conteúdo indexado em blocos para busca semântica instantânea.</p>
            </div>
            <button type="button" onClick={() => setKbModalOpen(false)} className="kb-dialog-close" aria-label="Fechar">
              <X size={18} />
            </button>
          </header>

          <div className="kb-modal-body">
            <div className="kb-field">
              <label htmlFor="kb-title">Título *</label>
              <input
                id="kb-title"
                autoFocus
                required
                value={kbForm.title}
                onChange={(e) => setKbForm({ ...kbForm, title: e.target.value })}
                placeholder="Ex: Proposta Pedagógica do Ensino Médio"
              />
            </div>

            <div className="kb-form-grid-2">
              <div className="kb-field">
                <label htmlFor="kb-cat">Categoria</label>
                <input
                  id="kb-cat"
                  value={kbForm.category}
                  onChange={(e) => setKbForm({ ...kbForm, category: e.target.value })}
                />
              </div>
              <div className="kb-field">
                <label htmlFor="kb-format">Formato</label>
                <select
                  id="kb-format"
                  value={kbForm.source_type}
                  onChange={(e) => setKbForm({ ...kbForm, source_type: e.target.value as any })}
                >
                  <option value="text">Texto Institucional</option>
                  <option value="faq">Pergunta & Resposta (FAQ)</option>
                  <option value="table">Tabela / Grade de Informações</option>
                </select>
              </div>
            </div>

            <div className="kb-field">
              <label htmlFor="kb-content">Conteúdo Completo *</label>
              <span className="kb-field-hint">
                {kbForm.source_type === 'faq'
                  ? 'Formato FAQ: escreva cada bloco como "Pergunta: ... / Resposta: ..." em linhas separadas.'
                  : kbForm.source_type === 'table'
                    ? 'Formato Tabela: organize uma linha por registro usando "Coluna: Valor | Coluna: Valor".'
                    : 'Texto Institucional: divida por subtítulos claros. Regras de comportamento vão em Configurações > Diretrizes.'}
              </span>
              <textarea
                id="kb-content"
                required
                rows={7}
                value={kbForm.content}
                onChange={(e) => setKbForm({ ...kbForm, content: e.target.value })}
                placeholder="Escreva os fatos e informações oficiais exatamente como a escola deseja que a IA responda..."
              />
            </div>

            <div className="kb-field">
              <label htmlFor="kb-tags">Palavras-chave / Tags (separadas por vírgula)</label>
              <input
                id="kb-tags"
                value={kbForm.tags}
                onChange={(e) => setKbForm({ ...kbForm, tags: e.target.value })}
                placeholder="integral, almoço, uniforme, transporte"
              />
            </div>
          </div>

          <footer className="kb-modal-footer">
            <button type="button" onClick={() => setKbModalOpen(false)} className="kb-btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={savingKb} className="kb-btn-primary">
              {savingKb && <Loader2 size={14} className="kb-spin" />}
              <span>{savingKb ? 'Indexando na IA...' : 'Salvar e Indexar na IA'}</span>
            </button>
          </footer>
        </form>
      </dialog>

      {/* Modal Kit Mídia (<dialog>) */}
      <dialog
        ref={mediaDialogRef}
        aria-labelledby="media-modal-title"
        className="kb-modal-dialog"
        {...({ closedby: 'any' } as any)}
      >
        <form onSubmit={handleSaveMediaKit} className="kb-modal-form">
          <header className="kb-modal-header">
            <div>
              <h1 id="media-modal-title" className="kb-modal-title">
                {editingMedia ? 'Editar Material Institucional' : 'Adicionar ao Kit de Mídia'}
              </h1>
              <p className="kb-modal-subtitle">Fotos, vídeos, áudios ou PDFs prontos para envio pela IA ou equipe.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setMediaModalOpen(false)
                setEditingMedia(null)
              }}
              className="kb-dialog-close"
              aria-label="Fechar"
            >
              <X size={18} />
            </button>
          </header>

          <div className="kb-modal-body">
            <div className="kb-field">
              <label htmlFor="media-file">
                {editingMedia
                  ? `Substituir Arquivo (opcional — atual: ${editingMedia.file_name})`
                  : 'Arquivo (Foto, Vídeo, PDF ou Áudio) *'}
              </label>
              <input
                id="media-file"
                type="file"
                required={!editingMedia}
                accept="image/*,video/*,audio/*,.pdf"
                onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
              />
            </div>

            <div className="kb-form-grid-2">
              <div className="kb-field">
                <label htmlFor="media-title">Título</label>
                <input
                  id="media-title"
                  value={mediaTitle}
                  onChange={(e) => setMediaTitle(e.target.value)}
                  placeholder="Ex: Tour Virtual Villa Baby"
                />
              </div>
              <div className="kb-field">
                <label htmlFor="media-cat">Categoria</label>
                <input
                  id="media-cat"
                  value={mediaCat}
                  onChange={(e) => setMediaCat(e.target.value)}
                  placeholder="Ex: Estrutura & Tour"
                />
              </div>
            </div>

            <div className="kb-field">
              <label htmlFor="media-desc">Descrição para a IA saber quando enviar</label>
              <textarea
                id="media-desc"
                rows={2}
                value={mediaDesc}
                onChange={(e) => setMediaDesc(e.target.value)}
                placeholder="Ex: Enviar quando a família pedir fotos da estrutura ou berçário"
              />
            </div>

            <div className="kb-field">
              <label htmlFor="media-kw">Gatilhos (separados por vírgula)</label>
              <input
                id="media-kw"
                value={mediaKeywords}
                onChange={(e) => setMediaKeywords(e.target.value)}
                placeholder="fotos, estrutura, laboratórios, tour"
              />
            </div>

            <label className="kb-checkbox-row">
              <input
                type="checkbox"
                checked={mediaAiCanSend}
                onChange={(e) => setMediaAiCanSend(e.target.checked)}
              />
              <span>Permitir que a IA envie este material automaticamente quando relevante</span>
            </label>
          </div>

          <footer className="kb-modal-footer">
            <button
              type="button"
              onClick={() => {
                setMediaModalOpen(false)
                setEditingMedia(null)
              }}
              className="kb-btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={uploadingMedia} className="kb-btn-primary">
              {uploadingMedia && <Loader2 size={14} className="kb-spin" />}
              <span>{uploadingMedia ? 'Enviando...' : editingMedia ? 'Salvar Alterações' : 'Salvar Material'}</span>
            </button>
          </footer>
        </form>
      </dialog>

      <style jsx global>{`
        .kb-root {
          display: flex;
          flex-direction: column;
          gap: 14px;
          width: 100%;
          min-width: 0;
        }
        .kb-header-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .kb-btn-primary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 8px 15px;
          border-radius: 10px;
          border: none;
          background: linear-gradient(135deg, #2563eb 0%, #7c3aed 100%);
          color: #fff;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 4px 14px rgba(59, 130, 246, 0.28);
          white-space: nowrap;
        }
        .kb-btn-secondary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 8px 13px;
          border-radius: 10px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-primary));
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .kb-btn-purple {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 8px 15px;
          border-radius: 10px;
          border: none;
          background: #7c3aed;
          color: #fff;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .kb-spin {
          animation: kbSpin 0.8s linear infinite;
        }
        @keyframes kbSpin {
          to {
            transform: rotate(360deg);
          }
        }
        .kb-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 1080px) {
          .kb-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 560px) {
          .kb-kpi-grid {
            grid-template-columns: 1fr;
          }
          .kb-hide-sm {
            display: none;
          }
        }
        .kb-kpi-card {
          position: relative;
          overflow: hidden;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 14px 16px;
          display: flex;
          flex-direction: column;
          gap: 8px;
          box-shadow: var(--shadow-sm);
        }
        .kb-kpi-accent {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
        }
        .kb-kpi-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .kb-kpi-label {
          font-size: 12px;
          font-weight: 700;
          color: hsl(var(--text-muted));
        }
        .kb-kpi-icon {
          width: 30px;
          height: 30px;
          border-radius: 9px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .kb-kpi-value {
          font-size: clamp(1.35rem, 1.15rem + 0.8vw, 1.7rem);
          font-weight: 900;
        }
        .kb-kpi-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          font-size: 11.5px;
          color: hsl(var(--text-secondary));
        }
        .kb-kpi-pill {
          font-size: 10.5px;
          font-weight: 700;
          padding: 2px 8px;
          border-radius: 999px;
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-secondary));
          white-space: nowrap;
        }
        .kb-toolbar-card {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 10px 12px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          box-shadow: var(--shadow-sm);
        }
        .kb-toolbar-row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
        }
        .kb-segmented {
          display: inline-flex;
          padding: 3px;
          border-radius: 11px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
          gap: 2px;
        }
        .kb-segmented-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 12px;
          border-radius: 8px;
          border: none;
          background: transparent;
          color: hsl(var(--text-secondary));
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .kb-segmented-btn.is-active {
          background: linear-gradient(135deg, #2563eb, #4f46e5);
          color: #fff;
        }
        .kb-search-box {
          position: relative;
          flex: 1 1 240px;
          min-width: 0;
          display: flex;
          align-items: center;
        }
        .kb-search-icon {
          position: absolute;
          left: 11px;
          color: hsl(var(--text-muted));
          pointer-events: none;
        }
        .kb-search-input {
          width: 100% !important;
          padding: 8px 30px 8px 33px !important;
          border-radius: 10px !important;
          font-size: 13px !important;
          min-height: 36px;
        }
        .kb-search-clear {
          position: absolute;
          right: 8px;
          width: 20px;
          height: 20px;
          border-radius: 999px;
          border: none;
          background: hsl(var(--bg-overlay));
          color: hsl(var(--text-secondary));
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
        }
        .kb-cat-pills {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          padding-top: 8px;
          border-top: 1px solid hsl(var(--border-subtle));
        }
        .kb-cat-pill {
          padding: 4px 10px;
          border-radius: 999px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-secondary));
          font-size: 11.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .kb-cat-pill.is-active {
          background: rgba(139, 92, 246, 0.14);
          border-color: rgba(139, 92, 246, 0.4);
          color: #8b5cf6;
        }
        .kb-section-col {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .kb-rag-tester {
          background: hsl(var(--bg-surface));
          border: 1px solid rgba(139, 92, 246, 0.3);
          border-radius: 14px;
          padding: 10px 12px;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
        }
        .kb-rag-label {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 12.5px;
          font-weight: 800;
          color: hsl(var(--text-primary));
        }
        .kb-rag-results {
          background: rgba(139, 92, 246, 0.08);
          border: 1px solid rgba(139, 92, 246, 0.3);
          border-radius: 14px;
          padding: 14px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .kb-rag-results-title {
          font-weight: 800;
          font-size: 13px;
          color: #8b5cf6;
        }
        .kb-rag-list {
          display: grid;
          gap: 8px;
        }
        .kb-rag-hit {
          padding: 10px 12px;
          border-radius: 10px;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
        }
        .kb-rag-hit-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 12.5px;
        }
        .kb-score-pill {
          font-size: 10.5px;
          font-weight: 800;
          padding: 2px 8px;
          border-radius: 999px;
          background: rgba(16, 185, 129, 0.14);
          color: #10b981;
        }
        .kb-rag-hit-body {
          font-size: 12px;
          color: hsl(var(--text-secondary));
          margin-top: 4px;
          line-height: 1.45;
        }
        .kb-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }
        .kb-media-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 1180px) {
          .kb-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .kb-media-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 680px) {
          .kb-grid,
          .kb-media-grid {
            grid-template-columns: 1fr;
          }
        }
        .kb-skeleton {
          height: 185px;
          border-radius: 16px;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
        }
        .kb-card {
          position: relative;
          overflow: hidden;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 15px;
          display: flex;
          flex-direction: column;
          gap: 9px;
          box-shadow: var(--shadow-sm);
          min-width: 0;
        }
        .kb-card-accent {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
        }
        .kb-card-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
        }
        .kb-card-title {
          margin: 0;
          font-size: 14px;
          font-weight: 800;
          color: hsl(var(--text-primary));
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .kb-card-meta {
          font-size: 11px;
          color: hsl(var(--text-muted));
          display: flex;
          gap: 5px;
          margin-top: 2px;
        }
        .kb-index-pill {
          font-size: 10px;
          font-weight: 800;
          padding: 2px 8px;
          border-radius: 999px;
          background: rgba(59, 130, 246, 0.14);
          color: #3b82f6;
          white-space: nowrap;
          flex-shrink: 0;
        }
        .kb-index-pill.is-vec {
          background: rgba(16, 185, 129, 0.14);
          color: #10b981;
        }
        .kb-card-content {
          margin: 0;
          font-size: 12px;
          color: hsl(var(--text-secondary));
          line-height: 1.45;
          display: -webkit-box;
          -webkit-line-clamp: 3;
          -webkit-box-orient: vertical;
          line-clamp: 3;
          overflow: hidden;
        }
        .kb-tags-row {
          display: flex;
          flex-wrap: wrap;
          gap: 4px;
        }
        .kb-tag-chip {
          font-size: 10px;
          font-weight: 700;
          padding: 2px 7px;
          border-radius: 6px;
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-muted));
        }
        .kb-card-footer {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 6px;
          margin-top: auto;
          padding-top: 8px;
          border-top: 1px solid hsl(var(--border-subtle));
        }
        .kb-media-card {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          box-shadow: var(--shadow-sm);
          min-width: 0;
        }
        .kb-media-preview {
          position: relative;
          aspect-ratio: 16 / 10;
          background: hsl(var(--bg-elevated));
          overflow: hidden;
        }
        .kb-media-img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .kb-media-placeholder {
          width: 100%;
          height: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #60a5fa;
        }
        .kb-media-type-pill {
          position: absolute;
          top: 8px;
          right: 8px;
          font-size: 10px;
          font-weight: 800;
          padding: 2px 8px;
          border-radius: 999px;
          background: rgba(15, 23, 42, 0.72);
          color: #fff;
        }
        .kb-media-body {
          padding: 12px;
          display: flex;
          flex-direction: column;
          gap: 6px;
          flex: 1;
        }
        .kb-media-title {
          font-weight: 800;
          font-size: 13.5px;
          color: hsl(var(--text-primary));
        }
        .kb-media-desc {
          font-size: 11.5px;
          color: hsl(var(--text-secondary));
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          line-clamp: 2;
          overflow: hidden;
        }
        .kb-media-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          margin-top: auto;
          padding-top: 8px;
          border-top: 1px solid hsl(var(--border-subtle));
        }
        .kb-ai-perm {
          font-size: 10.5px;
          font-weight: 700;
          color: hsl(var(--text-muted));
        }
        .kb-ai-perm.is-ok {
          color: #10b981;
        }
        .kb-icon-btn {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 5px 8px;
          border-radius: 8px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-primary));
          font-size: 11.5px;
          font-weight: 700;
          text-decoration: none;
          cursor: pointer;
        }
        .kb-icon-btn.is-danger {
          color: #ef4444;
          border-color: rgba(239, 68, 68, 0.28);
          background: rgba(239, 68, 68, 0.08);
        }
        .kb-confirm-row {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 11.5px;
          font-weight: 700;
          color: #ef4444;
        }
        .kb-btn-danger {
          padding: 5px 9px;
          border-radius: 8px;
          border: none;
          background: #ef4444;
          color: #fff;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
        }
        .kb-empty-hero {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 20px;
          padding: 42px 24px;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
        }
        .kb-empty-icon {
          width: 60px;
          height: 60px;
          border-radius: 18px;
          background: rgba(139, 92, 246, 0.14);
          color: #8b5cf6;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .kb-empty-hero h2 {
          margin: 0;
          font-size: 18px;
          font-weight: 800;
        }
        .kb-empty-hero p {
          margin: 0;
          max-width: 520px;
          font-size: 13.5px;
          color: hsl(var(--text-secondary));
        }
        dialog.kb-modal-dialog {
          border: none;
          padding: 0;
          background: transparent;
          color: hsl(var(--text-primary));
          max-width: 100vw;
          max-height: 100dvh;
        }
        dialog.kb-modal-dialog:modal {
          overscroll-behavior: contain;
        }
        dialog.kb-modal-dialog::backdrop {
          background: rgba(15, 23, 42, 0.62);
          backdrop-filter: blur(4px);
          overflow: hidden;
          overscroll-behavior: contain;
        }
        dialog.kb-modal-dialog[open] {
          margin: auto;
          width: min(600px, calc(100vw - 24px));
          max-height: calc(100dvh - 24px);
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-default));
          border-radius: 20px;
          box-shadow: var(--shadow-xl);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }
        .kb-modal-form {
          display: flex;
          flex-direction: column;
          max-height: calc(100dvh - 24px);
          min-height: 0;
        }
        .kb-modal-header {
          padding: 18px 20px;
          border-bottom: 1px solid hsl(var(--border-subtle));
          display: flex;
          justify-content: space-between;
          gap: 12px;
        }
        .kb-modal-title {
          margin: 0;
          font-size: 17px;
          font-weight: 800;
        }
        .kb-modal-subtitle {
          margin: 3px 0 0;
          font-size: 12.5px;
          color: hsl(var(--text-secondary));
        }
        .kb-dialog-close {
          width: 32px;
          height: 32px;
          border-radius: 9px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-primary));
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
        }
        .kb-modal-body {
          padding: 18px 20px;
          overflow-y: auto;
          overscroll-behavior: contain;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .kb-form-grid-2 {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 540px) {
          .kb-form-grid-2 {
            grid-template-columns: 1fr;
          }
        }
        .kb-field {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .kb-field label {
          font-size: 12px;
          font-weight: 700;
          color: hsl(var(--text-secondary));
        }
        .kb-field-hint {
          font-size: 11.5px;
          color: hsl(var(--text-muted));
        }
        .kb-checkbox-row {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 12.5px;
          font-weight: 700;
        }
        .kb-modal-footer {
          padding: 14px 20px;
          border-top: 1px solid hsl(var(--border-subtle));
          display: flex;
          justify-content: flex-end;
          gap: 8px;
        }
      `}</style>
    </AtendimentoShell>
  )
}
