'use client'

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react'
import { useLocalStorage } from './useLocalStorage'
import { useSupabaseArray } from './useSupabaseCollection'
import { useQueryComunicados, useQueryMomentos } from '@/lib/hooks/useAgendaQueries'
import { useQueryClient } from '@tanstack/react-query'
import { usePathname } from 'next/navigation'
import { apiFetch } from '@/lib/api/apiClient'
import type { PerfisEquipesMap } from './agenda/equipePerfis'

export interface ADComunicado {
  id: string
  titulo: string
  conteudo: string
  tipo: 'texto' | 'formulário' | 'cobrança' | 'enquete' | 'autorização' | 'compromisso' | 'relatório' | 'arquivo'
  autor: string
  autorCargo: string
  autorId?: string
  turmas: string[]
  turmasIds?: string[]
  grupos?: string[]
  alunosIds: string[]
  funcionariosIds?: string[]
  destino?: string
  prioridade: 'normal' | 'alta' | 'urgente'
  fixado: boolean
  exigeCiencia: boolean
  permiteResposta: boolean
  dataEnvio: string
  dataAgendamento: string | null
  anexos: any[]
  leituras: Record<string, string>
  ciencias: Record<string, string>
  curtidas?: any[]
  curtidas_count?: number
  curtido_por_mim?: boolean
  status: 'rascunho' | 'agendado' | 'enviado'
  autorFoto?: string | null
  cobranca?: any
  cobrancas?: any[]
  enquete?: any
  autorizacao?: any
}

export type ADChat = { id: number | string, name: string, status: string, preview: string, time: string, unread: number, tag: string, date?: string, startDate?: string, startTime?: string }
export type ADMessage = { id: number | string, text: string, sender: 'them' | 'us', time: string, date?: string, author?: string, authorRole?: string, authorId?: string }
export type ADMedia = { type: 'image' | 'video', url: string, thumbnail_url?: string | null, thumbnail?: string | null }
export type ADComment = { id: string, author: string, text: string, time: string }
export type ADChatGroup = { id: string, nome: string, cor?: string, colaboradoresIds: string[], alunosIds: string[], isGlobalAccess?: boolean, isEquipeEscolar?: boolean, ano?: string, dados?: any, syncId?: string }
export type ADMomento = { id: number | string, author: string, authorId?: string, targetClasses: string[], targetClassesIds?: string[], alunosIds?: string[], alunosNomes?: string[], funcionariosIds?: string[], media: ADMedia[], desc: string, status: 'pending' | 'approved' | 'rejected', time: string, reason?: string, likes: string[], comments: ADComment[], dados?: any, date?: string, created_at?: string, _isNew?: boolean, grupos?: string[], targetGrupos?: string[] }

export interface ADChatAutoConfig {
  saudacao: {
    ativa: boolean
    mensagem: string
    frequencia: 'always' | '1x_day' | '1x_2days' | '1x_3days' | '1x_week' | 'first_time'
  }
  horarioAtendimento: {
    ativo: boolean
    diasSemana: number[] // 0: Dom, 1: Seg, 2: Ter, 3: Qua, 4: Qui, 5: Sex, 6: Sáb
    horarioInicio: string // ex: "07:00"
    horarioFim: string // ex: "18:00"
    temIntervaloAlmoco: boolean
    almocoInicio: string // ex: "12:00"
    almocoFim: string // ex: "13:00"
    bloquearEnvioForaHorario: boolean
    mensagemAusencia: string
    frequenciaAusencia: 'always' | '1x_hour' | '1x_day' | '1x_2days' | '1x_night'
  }
  recursos: {
    permitirConversaColaborador: boolean
    permitirColaboradorEnviarGrupoTurma: boolean
    permitirImagens: boolean
    permitirDocumentos: boolean
    permitirAudio: boolean
    permitirExcluirMensagem: boolean
    tempoEstimadoResposta: string
  }
}

export const DEFAULT_CHAT_AUTO_CONFIG: ADChatAutoConfig = {
  saudacao: {
    ativa: true,
    mensagem: 'Olá, {nome_contato}! {saudacao_tempo}! Agradecemos a sua mensagem. Nossa equipe pedagógica já foi notificada e retornará em breve.',
    frequencia: '1x_day'
  },
  horarioAtendimento: {
    ativo: true,
    diasSemana: [1, 2, 3, 4, 5],
    horarioInicio: '07:00',
    horarioFim: '18:00',
    temIntervaloAlmoco: false,
    almocoInicio: '12:00',
    almocoFim: '13:00',
    bloquearEnvioForaHorario: true,
    mensagemAusencia: 'Olá, {nome_contato}! No momento estamos fora do nosso horário de atendimento escolar ({horario_inicio} às {horario_fim}). O envio de mensagens está desabilitado e será liberado no próximo expediente.',
    frequenciaAusencia: '1x_day'
  },
  recursos: {
    permitirConversaColaborador: true,
    permitirColaboradorEnviarGrupoTurma: true,
    permitirImagens: true,
    permitirDocumentos: true,
    permitirAudio: true,
    permitirExcluirMensagem: true,
    tempoEstimadoResposta: 'Até 4 horas úteis'
  }
}

export type ComentariosComunicadosEscopo = 'autor' | 'autor_admin' | 'todos_marcados'

export interface ADConfig {
  permissoes: { 
    chat: boolean
    comentariosMural: boolean
    visualizarAniversariantes?: boolean
    visualizarRelatorios?: boolean
    confirmarPresencaEventos?: boolean
    visualizarFinanceiro?: boolean
    visualizarNotas?: boolean
    visualizarFrequencia?: boolean
    visualizarOcorrencias?: boolean
    visualizarProvasOnline?: boolean
    visualizarImpactoPlay?: boolean
    chamadaAlunoPortaria?: boolean
    ambienteSeguroMomentos?: boolean
    visibilidadeComentariosComunicados?: ComentariosComunicadosEscopo
  }
  horarios: { inicio: string; fim: string; msgAusencia: string }
  notificacoes: { 
    pushComunicados: boolean
    pushComentariosComunicados?: boolean
    escopoPushComentariosComunicados?: ComentariosComunicadosEscopo
    pushMomentos: boolean
    pushFinanceiro: boolean
    pushCalendario: boolean
    pushAlteracaoCalendario?: boolean
    pushFrequencia?: boolean
    pushOcorrencias?: boolean
    pushNotas?: boolean
    pushProvasOnline?: boolean
    pushSaidaPortaria?: boolean
    pushMensagemChat?: boolean
    pushRelatorios?: boolean
  }
  saudacao?: {
    ativa: boolean
    titulo: string
    mensagem: string
    imagemUrl?: string
    fixado?: boolean
    exigeCiencia?: boolean
    permiteResposta?: boolean
    prioridade?: "normal" | "alta" | "urgente"
    autorCargo?: string
  }
  aniversario?: {
    ativa: boolean
    titulo: string
    mensagem: string
    imagemUrl?: string
    horarioEnvio?: string
    fixado?: boolean
    exigeCiencia?: boolean
    permiteResposta?: boolean
    prioridade?: "normal" | "alta" | "urgente"
    autorCargo?: string
  }
  personalizacao?: {
    temaMesh?: "padrao" | "oceano" | "esmeralda" | "cosmos" | "solar" | "neutro"
    corPrimaria?: string
    exibirBanner?: boolean
    ajusteBanner?: "cover" | "contain"
    alturaBanner?: "compacto" | "padrao" | "expandido"
  }
  contatosWhatsapp?: Array<{
    id: string
    nome: string
    setor?: string
    telefone: string
    descricao: string
    ativo: boolean
    ordem: number
  }>
  chatAuto?: ADChatAutoConfig
  perfisEquipes?: PerfisEquipesMap
}

interface ADContextState {
  comunicados: ADComunicado[]
  setComunicados: (updater: (prev: ADComunicado[]) => ADComunicado[]) => void
  setComunicadosLocally?: (updater: (prev: ADComunicado[]) => ADComunicado[]) => void
  chatsList: ADChat[]
  setChatsList: React.Dispatch<React.SetStateAction<ADChat[]>>
  chatGroups: ADChatGroup[]
  setChatGroups: React.Dispatch<React.SetStateAction<ADChatGroup[]>>
  messages: Record<string, ADMessage[]>
  setMessages: React.Dispatch<React.SetStateAction<Record<string, ADMessage[]>>>
  momentosFeed: ADMomento[]
  setMomentosFeed: React.Dispatch<React.SetStateAction<ADMomento[]>>
  setMomentosFeedLocally?: React.Dispatch<React.SetStateAction<ADMomento[]>>
  bannerUrl: string | null
  setBannerUrl: (url: string | null) => void
  adConfig: ADConfig
  setAdConfig: React.Dispatch<React.SetStateAction<ADConfig>>
  adAlert: (message: string, title?: string) => void
  adConfirm: (message: string, title?: string, onConfirm?: () => void) => void
  adLoading: boolean
  setAdLoading: React.Dispatch<React.SetStateAction<boolean>>
  pageLoading?: boolean
  setPageLoading?: (loading: boolean, label?: string) => void
  pageLoadingLabel?: string
  isDataLoading: boolean
  isLoaded?: boolean
  comunicadosLoading?: boolean
  chatGroupsLoading?: boolean
  fetchNextPageComunicados?: () => void
  hasNextPageComunicados?: boolean
  isFetchingNextPageComunicados?: boolean
  fetchNextPageMomentos?: () => void
  hasNextPageMomentos?: boolean
}

const AgendaDigitalContext = createContext<ADContextState>({
  comunicados: [],
  setComunicados: () => {},
  setComunicadosLocally: () => {},
  chatsList: [],
  setChatsList: () => {},
  chatGroups: [],
  setChatGroups: () => {},
  messages: {},
  setMessages: () => {},
  momentosFeed: [],
  setMomentosFeed: () => {},
  setMomentosFeedLocally: () => {},
  bannerUrl: null,
  setBannerUrl: () => {},
  adConfig: {
    permissoes: { chat: false, comentariosMural: false, visualizarAniversariantes: true, visualizarRelatorios: false, confirmarPresencaEventos: false, visualizarFinanceiro: true, visualizarNotas: true, visualizarFrequencia: true, visualizarOcorrencias: true, chamadaAlunoPortaria: true, ambienteSeguroMomentos: true, visibilidadeComentariosComunicados: 'autor' },
    horarios: { inicio: '07:00', fim: '18:00', msgAusencia: 'Fora do horário amigão' },
    notificacoes: { pushComunicados: true, pushComentariosComunicados: true, escopoPushComentariosComunicados: 'autor', pushMomentos: true, pushFinanceiro: true, pushCalendario: true, pushMensagemChat: false, pushRelatorios: false, pushAlteracaoCalendario: true },
    saudacao: { ativa: false, titulo: 'Bem-vindo à nossa escola!', mensagem: 'Olá {nome_responsavel},\n\nÉ com muita alegria que recebemos o(a) aluno(a) {nome_aluno} em nossa instituição.', imagemUrl: '' },
    aniversario: { ativa: false, titulo: 'Feliz Aniversário, {primeiro_nome}! 🎂🎉', mensagem: 'Olá, {nome_responsavel}!\n\nHoje é um dia muito especial! Toda a equipe do Colégio Impacto deseja a {nome_aluno} um feliz aniversário repleto de alegria, saúde, descobertas e conquistas na turma {turma}!\n\nParabéns pelos seus {idade}! 💜', imagemUrl: '', horarioEnvio: '08:00' },
    chatAuto: DEFAULT_CHAT_AUTO_CONFIG
  },
  setAdConfig: () => {},
  adAlert: () => {},
  adConfirm: () => {},
  adLoading: false,
  setAdLoading: () => {},
  pageLoading: false,
  setPageLoading: () => {},
  pageLoadingLabel: 'Carregando página e dados...',
  isDataLoading: false,
  isLoaded: false,
  comunicadosLoading: false,
  chatGroupsLoading: false,
  fetchNextPageComunicados: () => {},
  hasNextPageComunicados: false,
  fetchNextPageMomentos: () => {},
  hasNextPageMomentos: false
})

// Dados de semente para demonstração
const now = new Date()
const subDays = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000).toISOString()

const MOCK_COMUNICADOS: ADComunicado[] = []
const MOCK_CHATS: ADChat[] = []
const MOCK_MESSAGES: Record<string, ADMessage[]> = {}
const MOCK_MOMENTOS: ADMomento[] = []

export function AgendaDigitalProvider({ children, isFamily = false }: { children: React.ReactNode, isFamily?: boolean }) {
  // Se for família, não faz fetch global massivo (Páginas buscam localmente)
  const isFamilyFetch = !!isFamily
  const familyOptions = isFamily ? { fetcher: async () => [], refreshIntervalMs: 0 } : undefined;

  const queryClient = useQueryClient()
  const pathname = usePathname() || ''
  const isEntryRouterPage =
    pathname === '/agenda-digital' ||
    pathname.includes('/agenda-digital/selecionar-aluno') ||
    pathname.includes('/agenda-digital/selecionar-perfil-admin')
  // As páginas filhas dedicadas (/colaborador/comunicados, /admin/comunicados, /[slug]/comunicados) já gerenciam seu próprio useQueryComunicados.
  // O Provider só precisa carregar comunicados no Dashboard geral ou na visão de detalhes de pessoa.
  const isDedicatedComunicadosPage = pathname.includes('/comunicados')
  const isComunicadosRoute = !isDedicatedComunicadosPage && (pathname === '/agenda-digital/admin' || pathname.includes('/pessoas/'))
  const isMomentosRoute = pathname.includes('momentos') || pathname === '/agenda-digital/admin'
  const isAdminPath = pathname.startsWith('/agenda-digital/admin')

  const comunicadosEndpoint = isAdminPath ? '/api/comunicados?scope=admin' : '/api/comunicados'
  const comunicadosQuery = useQueryComunicados(comunicadosEndpoint, 10, { enabled: !isFamilyFetch && isComunicadosRoute })
  const comunicados = comunicadosQuery.data?.pages?.flat() || []
  const comunicadosLoading = comunicadosQuery.isLoading || comunicadosQuery.isFetching

  const applyFlatUpdater = (oldData: any, updater: any, limit = 10) => {
    if (Array.isArray(oldData)) {
      if (typeof updater === 'function') {
        return updater(oldData);
      }
      return updater;
    }

    // Suporte para queries paginadas ({ items: ADComunicado[], totalCount: number })
    if (oldData && typeof oldData === 'object' && Array.isArray(oldData.items)) {
      if (typeof updater === 'function') {
        const prevItems = oldData.items;
        const nextItems = updater(prevItems);
        if (nextItems === prevItems || !Array.isArray(nextItems)) {
          return oldData;
        }
        const delta = nextItems.length - prevItems.length;
        const prevTotal = typeof oldData.totalCount === 'number' ? oldData.totalCount : prevItems.length;
        return {
          ...oldData,
          items: nextItems,
          totalCount: Math.max(nextItems.length, prevTotal + delta),
        };
      }
      if (Array.isArray(updater)) {
        return { ...oldData, items: updater, totalCount: updater.length };
      }
      return oldData;
    }

    // Se o cache ainda não foi inicializado (oldData nulo/undefined), só inicializa
    // se o updater realmente injetar novos itens (ex: inserção otimista). Caso contrário,
    // preserva undefined para não sobrescrever queries pendentes com lista vazia.
    if (!oldData || !Array.isArray(oldData.pages)) {
      if (typeof updater === 'function') {
        const initialItems = updater([]);
        if (!Array.isArray(initialItems) || initialItems.length === 0) {
          return oldData;
        }
        return { pages: [initialItems.slice(0, limit)], pageParams: [0] };
      }
      return oldData;
    }

    if (typeof updater === 'function') {
      const flatArray = oldData.pages.flat();
      const newFlatArray = updater(flatArray);
      if (newFlatArray === flatArray || !Array.isArray(newFlatArray)) {
        return oldData;
      }
      const pageSize = (Array.isArray(oldData.pages[0]) && oldData.pages[0].length > limit)
        ? oldData.pages[0].length
        : limit;
      const newPages = [];
      for (let i = 0; i < newFlatArray.length; i += pageSize) {
        newPages.push(newFlatArray.slice(i, i + pageSize));
      }
      const pageList = newPages.length ? newPages : [[]];
      const pageParams = pageList.map((_, idx) => idx * pageSize);
      return { ...oldData, pages: pageList, pageParams };
    }
    return updater;
  }

  const setLocalComunicadosState = useCallback((updater: any) => {
    queryClient.setQueriesData(
      { queryKey: ['agenda', 'comunicados'] },
      (oldData: any) => applyFlatUpdater(oldData, updater, 10)
    )
  }, [queryClient])
  const setComunicadosState = useCallback((updater: any) => {
    setLocalComunicadosState(updater)
  }, [setLocalComunicadosState])

  // Módulos desativados/otimizados
  const [chatsList, setChatsList] = useState<ADChat[]>([])
  const [chatGroups, setChatGroups, { loading: chatGroupsLoading }] = useSupabaseArray<ADChatGroup>('agenda/grupos', [], { enabled: pathname.startsWith('/agenda-digital') && !isEntryRouterPage, refreshIntervalMs: 0 })
  const [messagesArray, setMessagesArray] = useState<any[]>([])
  const chatsLoading = false;
  const messagesLoading = false;
  
  const momentosEndpoint = isAdminPath ? '/api/agenda/momentos?scope=admin' : '/api/agenda/momentos'
  const momentosQuery = useQueryMomentos(momentosEndpoint, 20, { enabled: !isFamilyFetch && isMomentosRoute })
  const momentosFeed = useMemo(() => {
    return momentosQuery.data?.pages?.flat() || []
  }, [momentosQuery.data?.pages])
  const momentosLoading = momentosQuery.isLoading || momentosQuery.isFetching

  const setLocalMomentosFeed = useCallback((updater: any) => {
    queryClient.setQueriesData(
      { queryKey: ['agenda', 'momentos'] },
      (oldData: any) => applyFlatUpdater(oldData, updater, 20)
    )
  }, [queryClient])
  const setMomentosFeed = useCallback((updater: any) => {
    setLocalMomentosFeed(updater)
  }, [setLocalMomentosFeed])



  const messages = React.useMemo(() => {
    const record: Record<string, ADMessage[]> = {}
    if (messagesArray) {
      messagesArray.forEach((item: any) => {
        if (item && item.id) {
          record[item.id] = item.messages || []
        }
      })
    }
    return record
  }, [messagesArray])

  const setMessages = React.useCallback((updater: any) => {
    setMessagesArray((prev: any[]) => {
      const record: Record<string, ADMessage[]> = {}
      if (prev) {
        prev.forEach((item: any) => {
          if (item && item.id) {
            record[item.id] = item.messages || []
          }
        })
      }
      const nextRecord = typeof updater === 'function' ? updater(record) : updater
      
      // Converte de volta para array para salvar no banco
      return Object.entries(nextRecord).map(([id, msgs]) => ({ id, messages: msgs })) as any[]
    })
  }, [setMessagesArray])

  const BANNER_STORAGE_KEY = 'impacto_ad_banner'
  const CONFIG_STORAGE_KEY = 'impacto_ad_config'
  const CONFIG_TS_STORAGE_KEY = 'impacto_ad_config_ts'

  // Helper síncrono para obter banner em 0ms do cache local
  const getInitialBanner = (): string | null => {
    if (typeof window === 'undefined') return null
    try {
      return localStorage.getItem(BANNER_STORAGE_KEY) || null
    } catch (_) {
      return null
    }
  }

  // Helper síncrono para obter config em 0ms do cache local
  const getInitialConfig = (fallback: ADConfig): ADConfig => {
    if (typeof window === 'undefined') return fallback
    try {
      const raw = localStorage.getItem(CONFIG_STORAGE_KEY)
      if (!raw) return fallback
      const parsed = JSON.parse(raw)
      return {
        ...fallback,
        ...parsed,
        permissoes: { ...fallback.permissoes, ...(parsed.permissoes || {}) },
        notificacoes: { ...fallback.notificacoes, ...(parsed.notificacoes || {}) },
      }
    } catch (_) {
      return fallback
    }
  }

  const defaultInitialConfig: ADConfig = {
    permissoes: { chat: true, comentariosMural: true, visualizarAniversariantes: true, visualizarRelatorios: false, confirmarPresencaEventos: false, visualizarFinanceiro: true, visualizarNotas: true, visualizarFrequencia: true, visualizarOcorrencias: true, visualizarImpactoPlay: true, chamadaAlunoPortaria: true, ambienteSeguroMomentos: true, visibilidadeComentariosComunicados: 'autor' },
    horarios: { inicio: '07:00', fim: '18:00', msgAusencia: 'Olá!\nNosso horário de atendimento encerrou.' },
    notificacoes: { pushComunicados: true, pushComentariosComunicados: true, escopoPushComentariosComunicados: 'autor', pushMomentos: true, pushFinanceiro: true, pushCalendario: true, pushAlteracaoCalendario: true, pushFrequencia: true, pushOcorrencias: true, pushNotas: true, pushSaidaPortaria: true, pushMensagemChat: true, pushRelatorios: false },
    saudacao: { ativa: false, titulo: 'Bem-vindo à nossa escola!', mensagem: 'Olá {nome_responsavel},\n\nÉ com muita alegria que recebemos o(a) aluno(a) {nome_aluno} em nossa instituição.', imagemUrl: '' }
  }

  const [adLoading, setAdLoading] = useState(false)
  const [pageLoading, setPageLoadingState] = useState(false)
  const [pageLoadingLabel, setPageLoadingLabel] = useState('Carregando página e dados...')

  const setPageLoading = useCallback((loading: boolean, label?: string) => {
    if (label) setPageLoadingLabel(label)
    setPageLoadingState(loading)
  }, [])

  const [isLoaded, setIsLoaded] = useState(false)
  const isDataLoading = comunicadosLoading || comunicadosQuery.isFetching || chatsLoading || chatGroupsLoading || messagesLoading || momentosLoading;
  
  // Inicia com banner do cache síncrono (0ms de espera visual)
  const [bannerUrl, setBannerUrlState] = useState<string | null>(getInitialBanner)
  const [adConfig, setAdConfigState] = useState<ADConfig>(() => getInitialConfig(defaultInitialConfig))

  const setBannerUrl = useCallback((url: string | null) => {
    setBannerUrlState(url)
    if (typeof window !== 'undefined') {
      try {
        if (url) {
          localStorage.setItem(BANNER_STORAGE_KEY, url)
        } else {
          localStorage.removeItem(BANNER_STORAGE_KEY)
        }
      } catch (_) {}
    }
  }, [])

  const setAdConfig = useCallback((updater: React.SetStateAction<ADConfig>) => {
    setAdConfigState(prev => {
      const next = typeof updater === 'function' ? (updater as (prevState: ADConfig) => ADConfig)(prev) : updater
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(next))
          window.dispatchEvent(new StorageEvent('storage', {
            key: CONFIG_STORAGE_KEY,
            newValue: JSON.stringify(next)
          }))
        } catch (_) {}
      }
      return next
    })
  }, [])

  // Sincronização multi-abas e multi-janelas instantânea via StorageEvent
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onStorage = (e: StorageEvent) => {
      if (e.key === BANNER_STORAGE_KEY) {
        setBannerUrlState(e.newValue)
      }
      if (e.key === CONFIG_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue)
          setAdConfigState(parsed)
        } catch (_) {}
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // SWR (Stale-While-Revalidate): Carrega dados frescos em background e atualiza o cache
  useEffect(() => {
    let isSubscribed = true
    const hasCachedConfig = typeof window !== 'undefined' && Boolean(localStorage.getItem(CONFIG_STORAGE_KEY))
    let isCacheFresh = false
    if (hasCachedConfig) {
      setIsLoaded(true)
      try {
        const rawTs = localStorage.getItem(CONFIG_TS_STORAGE_KEY)
        if (rawTs && Date.now() - Number(rawTs) < 60_000) {
          isCacheFresh = true
        }
      } catch (_) {}
    }
    if (isCacheFresh) {
      return () => { isSubscribed = false }
    }
    const loadConfig = async () => {
      try {
        const res = await fetch('/api/configuracoes?chaves=ad_banner,ad_config', {
          headers: { 'Accept': 'application/json' },
          priority: 'high' as any,
          ...(hasCachedConfig ? ({ background: true } as any) : {})
        })
        if (res.ok && isSubscribed) {
          const db = await res.json()
          if (db.ad_banner !== undefined) {
            const freshBanner = db.ad_banner || null
            setBannerUrlState(freshBanner)
            try {
              if (freshBanner) {
                localStorage.setItem(BANNER_STORAGE_KEY, freshBanner)
              } else {
                localStorage.removeItem(BANNER_STORAGE_KEY)
              }
            } catch (_) {}
          }
          if (db.ad_config) {
            // Respect saved permissions in db.ad_config while providing defaults when undefined
            const sanitizedConfig = {
              ...db.ad_config,
              permissoes: {
                comentariosMural: true,
                visualizarAniversariantes: true,
                visualizarFinanceiro: true,
                visualizarNotas: true,
                visualizarFrequencia: true,
                visualizarOcorrencias: true,
                visualizarImpactoPlay: true,
                chamadaAlunoPortaria: true,
                ambienteSeguroMomentos: true,
                chat: true,
                visualizarRelatorios: false,
                confirmarPresencaEventos: false,
                visibilidadeComentariosComunicados: 'autor',
                ...(db.ad_config.permissoes || {}),
              },
              notificacoes: {
                pushComunicados: true,
                pushMomentos: true,
                pushFinanceiro: true,
                pushCalendario: true,
                pushAlteracaoCalendario: true,
                pushFrequencia: true,
                pushOcorrencias: true,
                pushNotas: true,
                pushSaidaPortaria: true,
                pushMensagemChat: true,
                pushRelatorios: false,
                pushComentariosComunicados: true,
                escopoPushComentariosComunicados: 'autor',
                ...(db.ad_config.notificacoes || {}),
              }
            }
            setAdConfig(sanitizedConfig)
            try {
              localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(sanitizedConfig))
              localStorage.setItem(CONFIG_TS_STORAGE_KEY, String(Date.now()))
            } catch (_) {}
          } else {
            try {
              localStorage.setItem(CONFIG_TS_STORAGE_KEY, String(Date.now()))
            } catch (_) {}
          }
        }
      } catch(e) {
        console.error('Erro ao carregar configurações da agenda:', e)
      } finally {
        if (isSubscribed) {
          setIsLoaded(true)
        }
      }
    }
    loadConfig()
    return () => { isSubscribed = false }
  }, [])

  // Auto-Publish Cron Client-Side (somente painel admin/colaborador da Agenda Digital)
  const canAutoPublish =
    !isFamilyFetch &&
    (pathname.startsWith('/agenda-digital/admin') || pathname.startsWith('/agenda-digital/colaborador'))

  useEffect(() => {
    if (!canAutoPublish) return
    const interval = setInterval(() => {
      const now = new Date();
      setComunicadosState((prev: ADComunicado[]) => {
        if (!Array.isArray(prev) || prev.length === 0) return prev;
        const hasScheduledReady = prev.some(
          c => c && c.status === 'agendado' && c.dataAgendamento && new Date(c.dataAgendamento) <= now
        );
        if (!hasScheduledReady) return prev;

        let hasChanges = false;
        const publishedNow: ADComunicado[] = [];
        const updated = prev.map(c => {
          if (c.status === 'agendado' && c.dataAgendamento) {
            const agendaData = new Date(c.dataAgendamento);
            if (agendaData <= now) {
              hasChanges = true;
              const nextCom = { ...c, status: 'enviado' as const, dataEnvio: c.dataAgendamento };
              publishedNow.push(nextCom);
              return nextCom;
            }
          }
          return c;
        });
        if (publishedNow.length > 0) {
          publishedNow.forEach(c => {
            apiFetch('/api/comunicados', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(c)
            }).catch(err => console.error('Erro ao persistir comunicado agendado:', err));
          });
        }
        return hasChanges ? updated : prev;
      });
    }, 60000); // Verifica a cada 60 segundos
    return () => clearInterval(interval);
  }, [canAutoPublish, setComunicadosState]);

  const setComunicados = useCallback((updater: (prev: ADComunicado[]) => ADComunicado[]) => {
    setComunicadosState(updater)
  }, [])

  const setComunicadosLocally = useCallback((updater: (prev: ADComunicado[]) => ADComunicado[]) => {
    if (setLocalComunicadosState) {
      setLocalComunicadosState(updater)
    }
  }, [setLocalComunicadosState])

  const [modalState, setModalState] = useState<{ isOpen: boolean, type: 'alert' | 'confirm', title: string, message: string, onConfirm?: () => void }>({
    isOpen: false,
    type: 'alert',
    title: '',
    message: ''
  })

  const adAlert = useCallback((message: string, title: string = 'Aviso') => {
    setModalState({ isOpen: true, type: 'alert', title, message })
  }, [])

  const adConfirm = useCallback((message: string, title: string = 'Confirmação', onConfirm?: () => void) => {
    setModalState({ isOpen: true, type: 'confirm', title, message, onConfirm })
  }, [])

  return (
    <AgendaDigitalContext.Provider value={{
      comunicados: comunicados || [],
      setComunicados,
      setComunicadosLocally,
      chatsList: chatsList || [],
      setChatsList,
      chatGroups: chatGroups || [],
      setChatGroups,
      messages: messages || {},
      setMessages,
      momentosFeed: momentosFeed || [],
      setMomentosFeed,
      setMomentosFeedLocally: setLocalMomentosFeed,
      bannerUrl,
      setBannerUrl,
      isLoaded,
      adConfig: adConfig || {},
      setAdConfig,
      adAlert,
      adConfirm,
      adLoading,
      setAdLoading,
      pageLoading,
      setPageLoading,
      pageLoadingLabel,
      isDataLoading,
      comunicadosLoading,
      chatGroupsLoading,
      fetchNextPageComunicados: comunicadosQuery.fetchNextPage,
      hasNextPageComunicados: comunicadosQuery.hasNextPage,
      isFetchingNextPageComunicados: comunicadosQuery.isFetchingNextPage,
      fetchNextPageMomentos: momentosQuery.fetchNextPage,
      hasNextPageMomentos: momentosQuery.hasNextPage
    }}>
      {children}
      
      {modalState.isOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 99999999, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: '#fff', borderRadius: 16, width: '90%', maxWidth: 400, padding: 24, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 12px 0', color: '#111827' }}>{modalState.title}</h3>
            <p style={{ margin: '0 0 24px 0', color: '#4b5563', fontSize: 15, lineHeight: 1.5 }}>{modalState.message}</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
              {modalState.type === 'confirm' && (
                <button 
                  onClick={() => setModalState(prev => ({ ...prev, isOpen: false }))}
                  style={{ padding: '8px 16px', borderRadius: 20, background: '#f3f4f6', border: 0, fontWeight: 600, color: '#374151', cursor: 'pointer' }}
                >
                  Cancelar
                </button>
              )}
              <button 
                onClick={() => {
                  if (modalState.type === 'confirm' && modalState.onConfirm) modalState.onConfirm()
                  setModalState(prev => ({ ...prev, isOpen: false }))
                }}
                style={{ padding: '8px 16px', borderRadius: 20, background: modalState.type === 'confirm' ? '#ef4444' : '#4f46e5', border: 0, fontWeight: 600, color: '#fff', cursor: 'pointer' }}
              >
                {modalState.type === 'confirm' ? 'Confirmar' : 'Entendi'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AgendaDigitalContext.Provider>
  )
}

export function useAgendaDigital() {
  return useContext(AgendaDigitalContext)
}
