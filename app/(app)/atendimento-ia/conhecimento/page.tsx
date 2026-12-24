'use client'

import React, { useState, useEffect, useCallback } from 'react'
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
  Check,
  ExternalLink,
  Loader2,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { uploadFileToSupabase } from '@/lib/upload/uploadClient'
import { toast } from 'sonner'
import { AtendimentoShell } from '@/components/atendimento-ia/AtendimentoShell'
import { AtendimentoKbItem, AtendimentoMediaKitItem } from '@/lib/atendimento-ia/types'

export default function AtendimentoConhecimentoPage() {
  const [migrationRequired, setMigrationRequired] = useState(false)
  const [tab, setTab] = useState<'kb' | 'media'>('kb')

  // Knowledge Base
  const [kbItems, setKbItems] = useState<AtendimentoKbItem[]>([])
  const [loadingKb, setLoadingKb] = useState(true)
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

  const loadData = useCallback(async () => {
    setLoadingKb(true)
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
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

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
      loadData()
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
      // Upload direto para o Supabase Storage (bucket staff simulados-arquivos aceita PDF/DOCX/XLSX/CSV/TXT até 50MB)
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
        loadData()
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
      loadData()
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
        setMediaTitle('')
        setMediaDesc('')
        setMediaKeywords('')
        loadData()
      }
    } finally {
      setUploadingMedia(false)
    }
  }

  const handleDeleteMedia = async (id: string) => {
    const res = await apiFetch(`/api/atendimento-ia/midia-kit/${id}`, { method: 'DELETE' })
    if (res.ok) {
      toast.success('Material removido.')
      loadData()
    }
  }

  return (
    <AtendimentoShell
      title="Base de Conhecimento & Kit de Mídia Institucional"
      subtitle="Ensine a IA com textos, FAQs, tabelas, PDFs, DOCX e planilhas, e organize fotos/vídeos/documentos para envio."
      migrationRequired={migrationRequired}
      onRetrySchema={loadData}
      actions={
        tab === 'kb' ? (
          <>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 13px',
                borderRadius: 10,
                background: 'hsl(var(--bg-elevated))',
                border: '1px solid hsl(var(--border-subtle))',
                color: 'hsl(var(--text-primary))',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {uploadingKbFile ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              {uploadingKbFile ? 'Extraindo e indexando...' : 'Importar PDF/DOCX/XLSX'}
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
                setKbForm({ title: '', category: 'Pedagógico', source_type: 'text', content: '', tags: '', priority: 1 })
                setKbModalOpen(true)
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 14px',
                borderRadius: 10,
                border: 'none',
                background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
                color: '#fff',
                fontWeight: 700,
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              <Plus size={15} /> Novo Conhecimento
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={openNewMediaModal}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 14px',
              borderRadius: 10,
              border: 'none',
              background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
              color: '#fff',
              fontWeight: 700,
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            <Plus size={15} /> Enviar Foto, Vídeo ou PDF
          </button>
        )
      }
    >
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <button
          type="button"
          onClick={() => setTab('kb')}
          style={{
            padding: '8px 14px',
            borderRadius: 10,
            border: '1px solid hsl(var(--border-subtle))',
            background: tab === 'kb' ? '#2563eb' : 'hsl(var(--bg-surface))',
            color: tab === 'kb' ? '#fff' : 'hsl(var(--text-primary))',
            fontWeight: 700,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          📚 Base de Conhecimento ({kbItems.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('media')}
          style={{
            padding: '8px 14px',
            borderRadius: 10,
            border: '1px solid hsl(var(--border-subtle))',
            background: tab === 'media' ? '#2563eb' : 'hsl(var(--bg-surface))',
            color: tab === 'media' ? '#fff' : 'hsl(var(--text-primary))',
            fontWeight: 700,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          🎬 Kit de Mídia Institucional ({mediaItems.length})
        </button>
      </div>

      {tab === 'kb' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Testador de Busca Semântica */}
          <form
            onSubmit={handleTestSearch}
            style={{
              background: 'hsl(var(--bg-surface))',
              border: '1px solid hsl(var(--border-subtle))',
              borderRadius: 14,
              padding: 12,
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ position: 'relative', flex: '1 1 260px' }}>
              <Search size={14} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'hsl(var(--text-muted))' }} />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Testar o que a IA encontra na base (ex: horário integral, uniforme, lista de material)..."
                style={{ width: '100%', padding: '9px 12px 9px 32px', borderRadius: 10, fontSize: 13, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}
              />
            </div>
            <button
              type="submit"
              disabled={testingSearch}
              style={{
                padding: '9px 16px',
                borderRadius: 10,
                border: 'none',
                background: '#7c3aed',
                color: '#fff',
                fontWeight: 700,
                fontSize: 12.5,
                cursor: testingSearch ? 'wait' : 'pointer',
                opacity: testingSearch ? 0.8 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {testingSearch && <Loader2 size={14} className="animate-spin" />}
              {testingSearch ? 'Buscando...' : 'Testar Busca IA'}
            </button>
            {searchTestResults && (
              <button type="button" onClick={() => { setSearchQuery(''); setSearchTestResults(null) }} style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: 'transparent', color: 'hsl(var(--text-secondary))', fontSize: 12, cursor: 'pointer' }}>
                Limpar
              </button>
            )}
          </form>

          {searchTestResults && (
            <div style={{ background: 'rgba(139,92,246,0.08)', border: '1px solid rgba(139,92,246,0.3)', borderRadius: 14, padding: 14, display: 'grid', gap: 8 }}>
              <div style={{ fontWeight: 800, fontSize: 13, color: '#a78bfa' }}>
                Trechos recuperados pela IA ({searchTestResults.length})
              </div>
              {searchTestResults.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'hsl(var(--text-secondary))' }}>Nenhum trecho correspondente encontrado.</div>
              ) : (
                searchTestResults.map((r, i) => (
                  <div key={i} style={{ padding: 10, borderRadius: 10, background: 'hsl(var(--bg-surface))', fontSize: 12 }}>
                    <div style={{ fontWeight: 700 }}>{r.title} · Score {(r.score * 100).toFixed(0)}%</div>
                    <div style={{ color: 'hsl(var(--text-secondary))', marginTop: 4 }}>{r.content}</div>
                  </div>
                ))
              )}
            </div>
          )}

          {loadingKb ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'hsl(var(--text-muted))' }}>Carregando base...</div>
          ) : kbItems.length === 0 ? (
            <div style={{ background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 16, padding: 36, textAlign: 'center' }}>
              <Database size={30} color="#8b5cf6" style={{ margin: '0 auto 10px' }} />
              <div style={{ fontWeight: 800, fontSize: 15 }}>Base de Conhecimento vazia</div>
              <p style={{ fontSize: 13, color: 'hsl(var(--text-secondary))', maxWidth: 480, margin: '6px auto 0' }}>
                Adicione informações institucionais (proposta pedagógica, lista de materiais, uniformes, regras de bolsa) ou importe PDFs, DOCX e planilhas Excel para a IA responder sem inventar nada.
              </p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
              {kbItems.map((it) => (
                <div
                  key={it.id}
                  style={{
                    background: 'hsl(var(--bg-surface))',
                    border: '1px solid hsl(var(--border-subtle))',
                    borderRadius: 14,
                    padding: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 13.5 }}>{it.title}</div>
                      <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                        {it.category} · {it.source_type.toUpperCase()} · {it.chunk_count} bloco(s)
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: '2px 7px',
                        borderRadius: 999,
                        background: it.embedding_status === 'indexed' ? 'rgba(16,185,129,0.14)' : 'rgba(59,130,246,0.14)',
                        color: it.embedding_status === 'indexed' ? '#10b981' : '#60a5fa',
                      }}
                    >
                      {it.embedding_status === 'indexed' ? 'Vetorial + Texto' : 'Busca Lexical'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))', lineHeight: 1.45, maxHeight: 74, overflow: 'hidden' }}>
                    {it.content}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 'auto', paddingTop: 6 }}>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingKb(it)
                        setKbForm({
                          title: it.title,
                          category: it.category,
                          source_type: (['text', 'faq', 'table'].includes(it.source_type) ? it.source_type : 'text') as any,
                          content: it.content,
                          tags: (it.tags || []).join(', '),
                          priority: it.priority || 1,
                        })
                        setKbModalOpen(true)
                      }}
                      style={{ padding: '5px 9px', borderRadius: 8, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))', fontSize: 11.5, cursor: 'pointer' }}
                    >
                      <Edit3 size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteKb(it.id)}
                      style={{ padding: '5px 9px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.1)', color: '#ef4444', fontSize: 11.5, cursor: 'pointer' }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
          {mediaItems.length === 0 ? (
            <div style={{ gridColumn: '1 / -1', background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 16, padding: 36, textAlign: 'center' }}>
              <ImageIcon size={30} color="#3b82f6" style={{ margin: '0 auto 10px' }} />
              <div style={{ fontWeight: 800, fontSize: 15 }}>Kit de Mídia Institucional vazio</div>
              <p style={{ fontSize: 13, color: 'hsl(var(--text-secondary))' }}>
                Envie fotos das salas, vídeo tour, folders em PDF ou listas de materiais para que você e a IA enviem pelo WhatsApp.
              </p>
            </div>
          ) : (
            mediaItems.map((m) => (
              <div key={m.id} style={{ background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                {m.media_type === 'image' ? (
                  <img src={m.file_url} alt={m.title} style={{ width: '100%', height: 150, objectFit: 'cover' }} />
                ) : (
                  <div style={{ height: 110, background: 'hsl(var(--bg-elevated))', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#60a5fa' }}>
                    {m.media_type === 'video' ? <Video size={30} /> : m.media_type === 'audio' ? <Mic size={30} /> : <FileText size={30} />}
                  </div>
                )}
                <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                  <div style={{ fontWeight: 800, fontSize: 13.5 }}>{m.title}</div>
                  <div style={{ fontSize: 11.5, color: 'hsl(var(--text-secondary))' }}>{m.description || m.file_name}</div>
                  {Array.isArray(m.trigger_keywords) && m.trigger_keywords.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {m.trigger_keywords.map((kw, idx) => (
                        <span key={idx} style={{ fontSize: 10, padding: '2px 6px', borderRadius: 6, background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-muted))', fontWeight: 600 }}>
                          #{kw}
                        </span>
                      ))}
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 6, gap: 6 }}>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: m.ai_can_send ? '#10b981' : '#94a3b8' }}>
                      {m.ai_can_send ? '✓ IA pode enviar' : 'Apenas humano'} · {m.send_count} envio(s)
                    </span>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <a
                        href={m.file_url}
                        target="_blank"
                        rel="noreferrer"
                        title="Abrir arquivo"
                        style={{ padding: 5, borderRadius: 7, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))', display: 'inline-flex', alignItems: 'center' }}
                      >
                        <ExternalLink size={13} />
                      </a>
                      <button
                        type="button"
                        onClick={() => openEditMediaModal(m)}
                        title="Editar material"
                        style={{ padding: 5, borderRadius: 7, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
                      >
                        <Edit3 size={13} />
                      </button>
                      <button type="button" onClick={() => handleDeleteMedia(m.id)} title="Excluir material" style={{ padding: 5, borderRadius: 7, border: 'none', background: 'rgba(239,68,68,0.12)', color: '#ef4444', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal Conhecimento */}
      {kbModalOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onSubmit={handleSaveKbText} style={{ width: '100%', maxWidth: 620, maxHeight: '90vh', overflowY: 'auto', background: 'hsl(var(--bg-surface))', borderRadius: 18, border: '1px solid hsl(var(--border-default))', padding: 22, display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 16 }}>{editingKb ? 'Editar Conhecimento' : 'Ensinar Novo Conhecimento à IA'}</strong>
              <button type="button" onClick={() => setKbModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Título *
              <input required value={kbForm.title} onChange={(e) => setKbForm({ ...kbForm, title: e.target.value })} placeholder="Ex: Proposta Pedagógica do Ensino Médio" style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Categoria
                <input value={kbForm.category} onChange={(e) => setKbForm({ ...kbForm, category: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Formato
                <select value={kbForm.source_type} onChange={(e) => setKbForm({ ...kbForm, source_type: e.target.value as any })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}>
                  <option value="text">Texto Institucional</option>
                  <option value="faq">Pergunta & Resposta (FAQ)</option>
                  <option value="table">Tabela / Grade de Informações</option>
                </select>
              </label>
            </div>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Conteúdo Completo *
              <div style={{ fontSize: 11.5, fontWeight: 500, color: 'hsl(var(--text-muted))', marginTop: 2, marginBottom: 4 }}>
                {kbForm.source_type === 'faq'
                  ? 'Formato FAQ (ideal para dúvidas): escreva cada bloco como "Pergunta: ... / Resposta: ..." em linhas separadas.'
                  : kbForm.source_type === 'table'
                    ? 'Formato Tabela: organize uma linha por registro usando "Coluna: Valor | Coluna: Valor".'
                    : 'Texto Institucional: divida por subtítulos claros (ex.: "## Funcionamento", "## Documentos"). Para regras de comportamento ("nunca citar X"), use Configurações > Diretrizes & Treinamento.'}
              </div>
              <textarea
                required
                rows={8}
                value={kbForm.content}
                onChange={(e) => setKbForm({ ...kbForm, content: e.target.value })}
                placeholder={
                  kbForm.source_type === 'faq'
                    ? 'Pergunta: Pode ir de chinelo?\nResposta: Não, apenas a camiseta é obrigatória e o calçado deve ser fechado.\n\nPergunta: Como funciona a cantina?\nResposta: Usamos a Festpay School...'
                    : kbForm.source_type === 'table'
                      ? 'Segmento: Educação Infantil | Turno: Manhã | Horário: 07h00 às 11h00\nSegmento: Fundamental I | Turno: Tarde | Horário: 13h00 às 17h20'
                      : 'Escreva os fatos e informações oficiais exatamente como a escola deseja que a IA responda...'
                }
                style={{ width: '100%', marginTop: 2, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}
              />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Palavras-chave / Tags (separadas por vírgula)
              <input value={kbForm.tags} onChange={(e) => setKbForm({ ...kbForm, tags: e.target.value })} placeholder="integral, almoço, uniforme, transporte" style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </label>
            <button
              type="submit"
              disabled={savingKb}
              style={{
                padding: '10px 14px',
                borderRadius: 10,
                border: 'none',
                background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
                color: '#fff',
                fontWeight: 700,
                cursor: savingKb ? 'wait' : 'pointer',
                opacity: savingKb ? 0.8 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              {savingKb && <Loader2 size={16} className="animate-spin" />}
              {savingKb ? 'Salvando e indexando vetores na IA...' : 'Salvar e Indexar na IA'}
            </button>
          </form>
        </div>
      )}

      {/* Modal Kit Mídia (Criar / Editar) */}
      {mediaModalOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onSubmit={handleSaveMediaKit} style={{ width: '100%', maxWidth: 480, background: 'hsl(var(--bg-surface))', borderRadius: 18, border: '1px solid hsl(var(--border-default))', padding: 22, display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 16 }}>{editingMedia ? 'Editar Material Institucional' : 'Adicionar ao Kit de Mídia'}</strong>
              <button type="button" onClick={() => { setMediaModalOpen(false); setEditingMedia(null) }} style={{ background: 'transparent', border: 'none', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              {editingMedia ? `Substituir Arquivo (opcional — atual: ${editingMedia.file_name})` : 'Arquivo (Foto, Vídeo, PDF ou Áudio) *'}
              <input type="file" required={!editingMedia} accept="image/*,video/*,audio/*,.pdf" onChange={(e) => setMediaFile(e.target.files?.[0] || null)} style={{ width: '100%', marginTop: 4 }} />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Título
                <input value={mediaTitle} onChange={(e) => setMediaTitle(e.target.value)} placeholder="Ex: Tour Virtual Villa Baby" style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Categoria
                <input value={mediaCat} onChange={(e) => setMediaCat(e.target.value)} placeholder="Ex: Estrutura & Tour" style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
            </div>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Descrição para a IA saber quando enviar
              <textarea rows={2} value={mediaDesc} onChange={(e) => setMediaDesc(e.target.value)} placeholder="Ex: Enviar quando a família pedir fotos da estrutura ou berçário" style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Gatilhos (separados por vírgula)
              <input value={mediaKeywords} onChange={(e) => setMediaKeywords(e.target.value)} placeholder="fotos, estrutura, laboratórios, tour" style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600 }}>
              <input type="checkbox" checked={mediaAiCanSend} onChange={(e) => setMediaAiCanSend(e.target.checked)} />
              Permitir que a IA envie este material automaticamente quando relevante
            </label>
            <button
              type="submit"
              disabled={uploadingMedia}
              style={{
                padding: '10px 14px',
                borderRadius: 10,
                border: 'none',
                background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
                color: '#fff',
                fontWeight: 700,
                cursor: uploadingMedia ? 'wait' : 'pointer',
                opacity: uploadingMedia ? 0.8 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              {uploadingMedia && <Loader2 size={16} className="animate-spin" />}
              {uploadingMedia ? 'Enviando e salvando...' : editingMedia ? 'Salvar Alterações' : 'Salvar Material'}
            </button>
          </form>
        </div>
      )}
    </AtendimentoShell>
  )
}
