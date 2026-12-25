'use client'

import React, { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Cake,
  Check,
  Clock,
  Eye,
  FileCheck2,
  Link2,
  Pin,
  RefreshCw,
  Reply,
  Trash2,
  Upload,
  Users,
  Wand2,
} from 'lucide-react'
import type { ADConfig } from '@/lib/agendaDigitalContext'

interface BirthdayStatusResponse {
  aniversarioAtiva: boolean
  horarioEnvio: string
  targetDate: string
  totalBirthdays: number
  alreadySentCount: number
  pendingCount: number
  pendingStudents: Array<{
    id: string
    nome: string
    turma: string
    idade: number | null
  }>
  sentStudents: Array<{
    id: string
    nome: string
    turma: string
    idade: number | null
  }>
}

const BIRTHDAY_TEMPLATES = [
  {
    id: 'institucional',
    label: 'Carinhoso & Institucional',
    titulo: 'Feliz Aniversário, {primeiro_nome}! 🎂🎉',
    mensagem:
      'Olá, {nome_responsavel}!\n\nHoje é um dia muito especial! Toda a equipe do Colégio Impacto deseja a {nome_aluno} um feliz aniversário repleto de alegria, saúde, descobertas e conquistas na turma {turma}!\n\nParabéns pelos seus {idade}! 💜',
  },
  {
    id: 'infantil',
    label: 'Educação Infantil & Berçário',
    titulo: 'Hoje é dia de festa para {primeiro_nome}! 🎈🥳',
    mensagem:
      'Olá, {nome_responsavel}!\n\nCelebramos com muito carinho mais um aninho de vida de {nome_aluno} ({turma}). Que este novo ciclo seja cheio de sorrisos, brincadeiras e momentos mágicos!\n\nUm abraço carinhoso de toda a nossa equipe! 🌟',
  },
  {
    id: 'fundamental',
    label: 'Fundamental & Médio',
    titulo: 'Parabéns, {primeiro_nome}! Desejamos um ciclo brilhante 🚀🎂',
    mensagem:
      'Prezado(a) {nome_responsavel},\n\nParabenizamos {nome_aluno} ({turma}) pelo seu aniversário! Desejamos muita saúde, foco e realizações em {ano_letivo} e em toda a sua caminhada.\n\nFeliz aniversário — {idade} de muitas conquistas!',
  },
]

interface Props {
  localConfig: ADConfig
  setLocalConfig: React.Dispatch<React.SetStateAction<ADConfig>>
  savedActive: boolean
  compressImage: (file: File, maxWidth: number, quality?: number) => Promise<string>
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',')
  const mimeMatch = header.match(/data:([^;]+);/)
  const mime = mimeMatch ? mimeMatch[1] : 'image/webp'
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: mime })
}

export function AdminAniversarioSettings({
  localConfig,
  setLocalConfig,
  savedActive,
  compressImage,
}: Props) {
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const [isUploading, setIsUploading] = useState(false)
  const [showExternalUrl, setShowExternalUrl] = useState(false)
  const [statusInfo, setStatusInfo] = useState<BirthdayStatusResponse | null>(null)
  const [loadingStatus, setLoadingStatus] = useState(false)
  const [sendingPending, setSendingPending] = useState(false)

  const aniversario = {
    ativa: false,
    titulo: 'Feliz Aniversário, {primeiro_nome}! 🎂🎉',
    mensagem:
      'Olá, {nome_responsavel}!\n\nHoje é um dia muito especial! Toda a equipe do Colégio Impacto deseja a {nome_aluno} um feliz aniversário repleto de alegria, saúde, descobertas e conquistas na turma {turma}!\n\nParabéns pelos seus {idade}! 💜',
    imagemUrl: '',
    horarioEnvio: '08:00',
    fixado: true,
    exigeCiencia: false,
    permiteResposta: true,
    prioridade: 'normal' as const,
    autorCargo: 'Diretor Geral',
    ...(localConfig.aniversario || {}),
  }

  const updateAniversario = (patch: Partial<NonNullable<ADConfig['aniversario']>>) => {
    setLocalConfig(p => ({
      ...p,
      aniversario: {
        ativa: true,
        titulo: 'Feliz Aniversário, {primeiro_nome}! 🎂🎉',
        mensagem: '',
        imagemUrl: '',
        horarioEnvio: '08:00',
        fixado: true,
        exigeCiencia: false,
        permiteResposta: true,
        prioridade: 'normal',
        autorCargo: 'Diretor Geral',
        ...(p.aniversario || {}),
        ...patch,
      },
    }))
  }

  const fetchBirthdayStatus = async () => {
    setLoadingStatus(true)
    try {
      const res = await fetch('/api/agenda/aniversario/pendentes')
      if (res.ok) {
        const json = await res.json()
        setStatusInfo(json)
      }
    } catch (err) {
      console.error('Erro ao consultar aniversariantes do dia:', err)
    } finally {
      setLoadingStatus(false)
    }
  }

  useEffect(() => {
    fetchBirthdayStatus()
  }, [savedActive])

  const handleDispatchPending = async () => {
    if (!statusInfo || statusInfo.pendingCount === 0) return
    setSendingPending(true)
    try {
      const res = await fetch('/api/agenda/aniversario/pendentes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.error || 'Erro ao enviar comunicados de aniversário.')
      } else {
        toast.success(
          `${json.sentCount || 0} comunicado(s) de aniversário enviados para alunos e responsáveis!`
        )
        queryClient.invalidateQueries({ queryKey: ['agenda', 'comunicados'] })
        await fetchBirthdayStatus()
      }
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao disparar comunicados de aniversário.')
    } finally {
      setSendingPending(false)
    }
  }

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setIsUploading(true)
    try {
      const compressedDataUrl = await compressImage(file, 1200, 0.84)
      let finalUrl = compressedDataUrl

      try {
        const blob = dataUrlToBlob(compressedDataUrl)
        const formData = new FormData()
        formData.append('file', blob, 'cartao-aniversario.webp')
        formData.append('bucket', 'comunicados-midia')
        formData.append('folder', 'aniversarios')
        formData.append('usageType', 'fixed')

        const uploadRes = await fetch('/api/upload-midia', {
          method: 'POST',
          body: formData,
        })
        if (uploadRes.ok) {
          const uploadJson = await uploadRes.json()
          if (uploadJson?.url) {
            finalUrl = uploadJson.url
          }
        }
      } catch (uploadErr) {
        console.warn('[Aniversario Upload] Usando fallback WebP otimizado:', uploadErr)
      }

      updateAniversario({ imagemUrl: finalUrl })
      setShowExternalUrl(false)
      toast.success('Arte de aniversário anexada com sucesso!')
    } catch (err) {
      console.error('Erro ao processar imagem de aniversário:', err)
      toast.error('Não foi possível processar a imagem selecionada.')
    } finally {
      setIsUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const insertVar = (variable: string) => {
    const currentMsg = aniversario.mensagem || ''
    const el = textareaRef.current
    if (el && typeof el.selectionStart === 'number') {
      const start = el.selectionStart
      const end = el.selectionEnd
      const next = currentMsg.slice(0, start) + variable + currentMsg.slice(end)
      updateAniversario({ mensagem: next })
      setTimeout(() => {
        el.focus()
        el.setSelectionRange(start + variable.length, start + variable.length)
      }, 10)
    } else {
      updateAniversario({ mensagem: currentMsg ? `${currentMsg} ${variable}` : variable })
    }
  }

  const isImgBase64 = Boolean(aniversario.imagemUrl && aniversario.imagemUrl.startsWith('data:'))

  const formatPreview = (str: string) =>
    (str || '')
      .replace(/\{nome_aluno\}/g, 'Lucas Gabriel')
      .replace(/\{primeiro_nome\}/g, 'Lucas')
      .replace(/\{nome_responsavel\}/g, 'Mariana Silva')
      .replace(/\{turma\}/g, '6º Ano A')
      .replace(/\{idade\}/g, '12 anos')
      .replace(/\{ano_letivo\}/g, new Date().getFullYear().toString())

  return (
    <div>
      <div
        className="ad-ajustes-card-header"
        style={{
          padding: '24px 32px',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
          background: 'linear-gradient(180deg, rgba(253, 242, 248, 0.7) 0%, rgba(255, 255, 255, 0) 100%)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: 'linear-gradient(135deg, #ec4899 0%, #db2777 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 6px 14px rgba(236, 72, 153, 0.25)',
            }}
          >
            <Cake size={20} />
          </div>
          <div>
            <h3 style={{ fontSize: 19, fontWeight: 800, margin: 0, color: '#0f172a', fontFamily: 'Outfit, sans-serif' }}>
              Comunicado de Aniversário do Aluno
            </h3>
            <p style={{ margin: '2px 0 0 0', color: '#64748b', fontSize: 13.5 }}>
              Envia automaticamente texto e imagem no mural do aniversariante (aluno e todos os responsáveis) no dia do aniversário.
            </p>
          </div>
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            borderRadius: 20,
            background: aniversario.ativa ? '#dcfce7' : '#f1f5f9',
            border: `1px solid ${aniversario.ativa ? '#bbf7d0' : '#e2e8f0'}`,
            color: aniversario.ativa ? '#166534' : '#64748b',
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: aniversario.ativa ? '#16a34a' : '#94a3b8' }} />
          {aniversario.ativa ? 'Disparo Automático Ativo' : 'Disparo Desativado'}
        </div>
      </div>

      <div className="ad-ajustes-card-body" style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 22 }}>
        {/* Toggle Principal */}
        <div
          style={{
            padding: '18px 22px',
            borderRadius: 16,
            border: aniversario.ativa ? '1.5px solid #fbcfe8' : '1.5px solid #e2e8f0',
            background: aniversario.ativa
              ? 'linear-gradient(135deg, rgba(253, 242, 248, 0.75) 0%, #ffffff 100%)'
              : '#f8fafc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 16,
          }}
        >
          <div>
            <div style={{ fontWeight: 800, fontSize: 15.5, color: '#0f172a', marginBottom: 2 }}>
              Ativar Comunicado Automático de Aniversário
            </div>
            <div style={{ fontSize: 13, color: '#64748b' }}>
              Quando ativado, todo aluno ativo aniversariante recebe este comunicado com notificação push para ele e seus responsáveis.
            </div>
          </div>

          <label style={{ position: 'relative', display: 'inline-block', width: 48, height: 26, flexShrink: 0, cursor: 'pointer' }}>
            <input
              type="checkbox"
              className="visually-hidden"
              checked={Boolean(aniversario.ativa)}
              onChange={e => updateAniversario({ ativa: e.target.checked })}
            />
            <span
              style={{
                position: 'absolute',
                inset: 0,
                background: aniversario.ativa ? '#ec4899' : '#cbd5e1',
                borderRadius: 26,
                transition: '.3s',
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  height: 20,
                  width: 20,
                  left: 3,
                  bottom: 3,
                  background: 'white',
                  transition: '.3s',
                  borderRadius: '50%',
                  transform: aniversario.ativa ? 'translateX(22px)' : 'none',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                }}
              />
            </span>
          </label>
        </div>

        {aniversario.ativa && (
          <>
            {/* Status dos Aniversariantes de Hoje */}
            <div
              style={{
                padding: '14px 18px',
                borderRadius: 14,
                border:
                  statusInfo && statusInfo.pendingCount > 0
                    ? '1.5px solid #fcd34d'
                    : '1px solid #e2e8f0',
                background:
                  statusInfo && statusInfo.pendingCount > 0
                    ? '#fffbeb'
                    : '#f8fafc',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Users
                  size={18}
                  color={
                    statusInfo && statusInfo.pendingCount > 0
                      ? '#d97706'
                      : '#ec4899'
                  }
                />
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: '#0f172a' }}>
                    {loadingStatus
                      ? 'Verificando aniversariantes de hoje...'
                      : !statusInfo || statusInfo.totalBirthdays === 0
                        ? 'Nenhum aluno ativo faz aniversário hoje'
                        : statusInfo.pendingCount > 0
                          ? `${statusInfo.totalBirthdays} aniversariante(s) hoje — ${statusInfo.pendingCount} pendente(s) de envio`
                          : `Todos os ${statusInfo.totalBirthdays} aniversariante(s) de hoje já receberam o comunicado!`}
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    O disparo automático acontece diariamente a partir das {aniversario.horarioEnvio || '08:00'} (horário MS), sem duplicar quem já recebeu neste ano.
                    {statusInfo && statusInfo.pendingStudents.length > 0 && (
                      <> Pendentes: {statusInfo.pendingStudents.slice(0, 4).map(s => s.nome).join(', ')}{statusInfo.pendingStudents.length > 4 ? '...' : ''}.</>
                    )}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  onClick={fetchBirthdayStatus}
                  disabled={loadingStatus || sendingPending}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#334155',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <RefreshCw size={13} /> Atualizar
                </button>
                {statusInfo && statusInfo.pendingCount > 0 && (
                  <button
                    type="button"
                    onClick={handleDispatchPending}
                    disabled={sendingPending || !savedActive || !statusInfo.aniversarioAtiva}
                    title={
                      !savedActive || !statusInfo.aniversarioAtiva
                        ? 'Clique em "Salvar Alterações" no topo antes de disparar'
                        : undefined
                    }
                    style={{
                      padding: '8px 14px',
                      borderRadius: 10,
                      border: 'none',
                      background: '#db2777',
                      color: '#ffffff',
                      fontSize: 12.5,
                      fontWeight: 800,
                      cursor: !savedActive || !statusInfo.aniversarioAtiva ? 'not-allowed' : 'pointer',
                      opacity: sendingPending || !savedActive || !statusInfo.aniversarioAtiva ? 0.65 : 1,
                    }}
                  >
                    {sendingPending
                      ? 'Enviando...'
                      : `Enviar para ${statusInfo.pendingCount} Pendente(s)`}
                  </button>
                )}
              </div>
            </div>

            <div className="ad-two-col-grid">
              {/* COLUNA ESQUERDA: EDITOR E ANEXO */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
                {/* Modelos Prontos */}
                <div
                  style={{
                    padding: 16,
                    borderRadius: 16,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 800, color: '#334155', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Wand2 size={14} color="#db2777" /> Modelos Prontos de Aniversário (Aplicar com 1 clique):
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {BIRTHDAY_TEMPLATES.map(tpl => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          updateAniversario({ titulo: tpl.titulo, mensagem: tpl.mensagem })
                          toast.success(`Modelo "${tpl.label}" aplicado!`)
                        }}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 20,
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#334155',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Campos de Texto, Horário e Variáveis */}
                <div
                  style={{
                    padding: 20,
                    borderRadius: 16,
                    border: '1.5px solid #e2e8f0',
                    background: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 16,
                  }}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
                    <div>
                      <label
                        htmlFor="ad-aniv-titulo"
                        style={{ display: 'block', fontSize: 12.5, fontWeight: 800, color: '#0f172a', marginBottom: 6 }}
                      >
                        Título do Comunicado:
                      </label>
                      <input
                        id="ad-aniv-titulo"
                        type="text"
                        value={aniversario.titulo || ''}
                        onChange={e => updateAniversario({ titulo: e.target.value })}
                        placeholder="Ex: Feliz Aniversário, {primeiro_nome}! 🎂"
                        style={{
                          width: '100%',
                          padding: '10px 14px',
                          borderRadius: 10,
                          border: '1px solid #cbd5e1',
                          fontSize: 13.5,
                          fontWeight: 600,
                          color: '#0f172a',
                          background: '#f8fafc',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="ad-aniv-cargo"
                        style={{ display: 'block', fontSize: 12.5, fontWeight: 800, color: '#0f172a', marginBottom: 6 }}
                      >
                        Assinatura / Cargo Remetente:
                      </label>
                      <select
                        id="ad-aniv-cargo"
                        value={aniversario.autorCargo || 'Diretor Geral'}
                        onChange={e => updateAniversario({ autorCargo: e.target.value })}
                        style={{
                          width: '100%',
                          height: 41,
                          padding: '0 12px',
                          borderRadius: 10,
                          border: '1px solid #cbd5e1',
                          fontSize: 13.5,
                          fontWeight: 600,
                          color: '#0f172a',
                          background: '#f8fafc',
                          cursor: 'pointer',
                          boxSizing: 'border-box',
                        }}
                      >
                        <option value="Diretor Geral">Diretor Geral</option>
                        <option value="Direção Escolar">Direção Escolar</option>
                        <option value="Coordenação Pedagógica">Coordenação Pedagógica</option>
                        <option value="Secretaria Escolar">Secretaria Escolar</option>
                        <option value="Equipe Colégio Impacto">Equipe Colégio Impacto</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="ad-aniv-horario"
                        style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 800, color: '#0f172a', marginBottom: 6 }}
                      >
                        <Clock size={13} color="#db2777" /> Horário do Disparo (MS):
                      </label>
                      <select
                        id="ad-aniv-horario"
                        value={aniversario.horarioEnvio || '08:00'}
                        onChange={e => updateAniversario({ horarioEnvio: e.target.value })}
                        style={{
                          width: '100%',
                          height: 41,
                          padding: '0 12px',
                          borderRadius: 10,
                          border: '1px solid #cbd5e1',
                          fontSize: 13.5,
                          fontWeight: 600,
                          color: '#0f172a',
                          background: '#f8fafc',
                          cursor: 'pointer',
                          boxSizing: 'border-box',
                        }}
                      >
                        <option value="07:00">07:00 (Início da manhã)</option>
                        <option value="08:00">08:00 (Recomendado)</option>
                        <option value="09:00">09:00 (Manhã)</option>
                        <option value="10:00">10:00 (Manhã)</option>
                        <option value="12:00">12:00 (Meio-dia)</option>
                      </select>
                    </div>
                  </div>

                  {/* Corpo da Mensagem + Chips de Variáveis */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <label
                        htmlFor="ad-aniv-mensagem"
                        style={{ fontSize: 12.5, fontWeight: 800, color: '#0f172a', margin: 0 }}
                      >
                        Corpo da Mensagem de Aniversário:
                      </label>
                      <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>
                        {(aniversario.mensagem || '').length} caracteres
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                      <span style={{ fontSize: 11.5, color: '#64748b', fontWeight: 700 }}>Inserir variável dinâmica:</span>
                      {[
                        { tag: '{nome_aluno}', desc: 'Nome completo do aluno' },
                        { tag: '{primeiro_nome}', desc: 'Primeiro nome do aluno' },
                        { tag: '{nome_responsavel}', desc: 'Nome do responsável' },
                        { tag: '{turma}', desc: 'Turma do aluno' },
                        { tag: '{idade}', desc: 'Idade completada' },
                        { tag: '{ano_letivo}', desc: 'Ano atual' },
                      ].map(v => (
                        <button
                          key={v.tag}
                          type="button"
                          onClick={() => insertVar(v.tag)}
                          title={`Inserir ${v.desc}`}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 8,
                            border: '1px solid #fbcfe8',
                            background: '#fdf2f8',
                            color: '#be185d',
                            fontSize: 11.5,
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          + {v.tag}
                        </button>
                      ))}
                    </div>

                    <textarea
                      id="ad-aniv-mensagem"
                      ref={textareaRef}
                      rows={5}
                      value={aniversario.mensagem || ''}
                      onChange={e => updateAniversario({ mensagem: e.target.value })}
                      placeholder="Escreva a mensagem de parabéns para o aluno e seus responsáveis..."
                      style={{
                        width: '100%',
                        padding: '12px 14px',
                        borderRadius: 12,
                        border: '1px solid #cbd5e1',
                        fontSize: 13.5,
                        color: '#0f172a',
                        background: '#f8fafc',
                        lineHeight: 1.55,
                        fontFamily: 'inherit',
                        resize: 'vertical',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  {/* Comportamento do Comunicado */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                    {[
                      {
                        key: 'fixado' as const,
                        label: 'Fixar no Topo',
                        sub: 'Destaque no mural',
                        icon: Pin,
                        checked: aniversario.fixado !== false,
                      },
                      {
                        key: 'exigeCiencia' as const,
                        label: 'Exigir Ciência',
                        sub: 'Botão de confirmação',
                        icon: FileCheck2,
                        checked: Boolean(aniversario.exigeCiencia),
                      },
                      {
                        key: 'permiteResposta' as const,
                        label: 'Permitir Resposta',
                        sub: 'Família pode responder',
                        icon: Reply,
                        checked: aniversario.permiteResposta !== false,
                      },
                    ].map(opt => {
                      const Icon = opt.icon
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => updateAniversario({ [opt.key]: !opt.checked })}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 12,
                            border: opt.checked ? '1.5px solid #ec4899' : '1px solid #e2e8f0',
                            background: opt.checked ? '#fdf2f8' : '#f8fafc',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                            <Icon size={15} color={opt.checked ? '#db2777' : '#64748b'} />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 12, fontWeight: 800, color: '#0f172a' }}>{opt.label}</div>
                              <div style={{ fontSize: 10.5, color: '#64748b' }}>{opt.sub}</div>
                            </div>
                          </div>
                          <div
                            style={{
                              width: 18,
                              height: 18,
                              borderRadius: '50%',
                              background: opt.checked ? '#ec4899' : '#cbd5e1',
                              color: '#ffffff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {opt.checked && <Check size={11} strokeWidth={3} />}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Card de Imagem / Cartão de Aniversário */}
                <div
                  style={{
                    padding: 20,
                    borderRadius: 16,
                    border: '1.5px solid #e2e8f0',
                    background: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                  }}
                >
                  <div>
                    <h4 style={{ margin: '0 0 2px 0', fontSize: 14.5, fontWeight: 800, color: '#0f172a' }}>
                      Arte / Cartão Visual de Aniversário (Opcional)
                    </h4>
                    <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                      Anexe uma imagem comemorativa enviada no comunicado e na notificação push do celular.
                    </p>
                  </div>

                  <input
                    id="ad-aniv-upload-input"
                    type="file"
                    accept="image/*"
                    ref={fileInputRef}
                    className="visually-hidden"
                    onChange={handleImageUpload}
                  />

                  {aniversario.imagemUrl ? (
                    <div
                      style={{
                        padding: 14,
                        borderRadius: 14,
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <img
                          src={aniversario.imagemUrl}
                          alt="Miniatura Aniversário"
                          style={{
                            width: 56,
                            height: 56,
                            borderRadius: 10,
                            objectFit: 'cover',
                            border: '1px solid #cbd5e1',
                            flexShrink: 0,
                            background: '#ffffff',
                          }}
                        />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a' }}>
                            {isImgBase64
                              ? 'Cartão de Aniversário Carregado (WebP Otimizado)'
                              : 'Cartão de Aniversário Hospedado (URL)'}
                          </div>
                          <div
                            style={{
                              fontSize: 11.5,
                              color: '#64748b',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {isImgBase64
                              ? 'Anexo pronto para envio automático no aniversário dos alunos'
                              : aniversario.imagemUrl}
                          </div>
                        </div>
                      </div>

                      <div className="ad-upload-actions-row" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <label
                          htmlFor="ad-aniv-upload-input"
                          style={{
                            padding: '8px 14px',
                            borderRadius: 10,
                            background: '#db2777',
                            color: '#ffffff',
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <Upload size={14} /> {isUploading ? 'Enviando...' : 'Trocar Imagem'}
                        </label>

                        <button
                          type="button"
                          onClick={() => setShowExternalUrl(v => !v)}
                          style={{
                            padding: '8px 14px',
                            borderRadius: 10,
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            color: '#334155',
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <Link2 size={14} /> Usar URL Externa
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            updateAniversario({ imagemUrl: '' })
                            toast.info('Imagem de aniversário removida.')
                          }}
                          style={{
                            padding: '8px 14px',
                            borderRadius: 10,
                            background: '#fef2f2',
                            border: '1px solid #fecaca',
                            color: '#dc2626',
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            marginLeft: 'auto',
                          }}
                        >
                          <Trash2 size={14} /> Remover Anexo
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="ad-upload-actions-row" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <label
                        htmlFor="ad-aniv-upload-input"
                        style={{
                          flex: 1,
                          padding: '18px 16px',
                          borderRadius: 14,
                          border: '1.5px dashed #f9a8d4',
                          background: '#fdf2f8',
                          color: '#9d174d',
                          fontSize: 13,
                          fontWeight: 800,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                        }}
                      >
                        <Upload size={17} /> {isUploading ? 'Enviando...' : 'Enviar Imagem do Computador'}
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowExternalUrl(v => !v)}
                        style={{
                          padding: '18px 16px',
                          borderRadius: 14,
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#334155',
                          fontSize: 13,
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <Link2 size={16} /> Inserir URL
                      </button>
                    </div>
                  )}

                  {showExternalUrl && (
                    <div>
                      <label
                        htmlFor="ad-aniv-external-url"
                        style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 6 }}
                      >
                        URL direta da imagem de aniversário:
                      </label>
                      <input
                        id="ad-aniv-external-url"
                        type="url"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        placeholder="https://suaescola.com.br/feliz-aniversario.jpg"
                        value={isImgBase64 ? '' : aniversario.imagemUrl || ''}
                        onChange={e => updateAniversario({ imagemUrl: e.target.value })}
                        style={{
                          width: '100%',
                          padding: '10px 14px',
                          borderRadius: 10,
                          border: '1px solid #cbd5e1',
                          fontSize: 13.5,
                          color: '#0f172a',
                          background: '#f8fafc',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* COLUNA DIREITA: PREVIEW AO VIVO */}
              <div className="ad-sticky-preview">
                <div
                  style={{
                    borderRadius: 18,
                    border: '1.5px solid #e2e8f0',
                    background: '#f8fafc',
                    padding: 20,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Eye size={15} color="#db2777" />
                      <span style={{ fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#475569' }}>
                        Simulação no App da Família
                      </span>
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#db2777' }}>Aluno: Lucas Gabriel</span>
                  </div>

                  <div
                    style={{
                      background: '#ffffff',
                      borderRadius: 18,
                      border: '1px solid #e2e8f0',
                      overflow: 'hidden',
                      boxShadow: '0 12px 28px rgba(15, 23, 42, 0.07)',
                    }}
                  >
                    <div
                      style={{
                        padding: '14px 16px',
                        borderBottom: '1px solid #f1f5f9',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: '50%',
                            background: 'linear-gradient(135deg, #ec4899, #8b5cf6)',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 800,
                            fontSize: 13,
                          }}
                        >
                          IR
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a' }}>
                            {aniversario.autorCargo || 'Diretor Geral'}
                          </div>
                          <div style={{ fontSize: 11, color: '#64748b' }}>
                            Colégio Impacto • {aniversario.horarioEnvio || '08:00'}
                          </div>
                        </div>
                      </div>

                      {aniversario.fixado !== false && (
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 800,
                            padding: '3px 8px',
                            borderRadius: 10,
                            background: '#fdf2f8',
                            color: '#be185d',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <Pin size={11} /> Fixado
                        </span>
                      )}
                    </div>

                    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <h5 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0f172a', lineHeight: 1.3 }}>
                        {formatPreview(aniversario.titulo || 'Feliz Aniversário, {primeiro_nome}! 🎂')}
                      </h5>

                      <div
                        style={{
                          fontSize: 13,
                          color: '#334155',
                          lineHeight: 1.55,
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {formatPreview(aniversario.mensagem)}
                      </div>

                      {aniversario.imagemUrl && (
                        <div
                          style={{
                            marginTop: 4,
                            borderRadius: 14,
                            overflow: 'hidden',
                            border: '1px solid #e2e8f0',
                            background: '#0f172a',
                            maxHeight: 340,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <img
                            src={aniversario.imagemUrl}
                            alt="Cartão de Aniversário"
                            style={{
                              display: 'block',
                              width: '100%',
                              maxHeight: 340,
                              objectFit: 'contain',
                            }}
                          />
                        </div>
                      )}
                    </div>

                    {(aniversario.exigeCiencia || aniversario.permiteResposta !== false) && (
                      <div
                        style={{
                          padding: '10px 16px',
                          background: '#f8fafc',
                          borderTop: '1px solid #f1f5f9',
                          display: 'flex',
                          gap: 8,
                        }}
                      >
                        {aniversario.exigeCiencia && (
                          <div
                            style={{
                              flex: 1,
                              padding: '7px 10px',
                              borderRadius: 8,
                              background: '#db2777',
                              color: '#ffffff',
                              fontSize: 11.5,
                              fontWeight: 800,
                              textAlign: 'center',
                            }}
                          >
                            ✓ Confirmar Ciência
                          </div>
                        )}
                        {aniversario.permiteResposta !== false && (
                          <div
                            style={{
                              flex: 1,
                              padding: '7px 10px',
                              borderRadius: 8,
                              background: '#ffffff',
                              border: '1px solid #cbd5e1',
                              color: '#334155',
                              fontSize: 11.5,
                              fontWeight: 700,
                              textAlign: 'center',
                            }}
                          >
                            💬 Responder Escola
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
