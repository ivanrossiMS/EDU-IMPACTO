'use client'

/**
 * AgendaRealtimeProvider.tsx
 * 
 * Provedor central de notificações em tempo real para a Agenda Digital.
 * 
 * Responsabilidades:
 * 1. Inicializar o OneSignal v16 (web push) ou cordova-plugin (nativo)
 * 2. Identificar o usuário logado no OneSignal via External User ID
 * 3. Atribuir tags de segmentação (perfil, turma, aluno_id, escola_id)
 * 4. Escutar eventos Supabase Realtime e exibir toast notifications in-app
 * 5. Deep linking: clique na notificação abre a página correta
 * 
 * SEGURANÇA:
 * - A REST API Key do OneSignal NUNCA é usada aqui (apenas App ID público)
 * - Usuário não autenticado não recebe dados sensíveis
 */

import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter, useParams, usePathname } from 'next/navigation'
import { Calendar, FileText, Image as ImageIcon, ShieldAlert, Megaphone, BarChart2, X } from 'lucide-react'
import { useApp } from '@/lib/context'
import { ReportPayloadView } from '@/components/DynamicReports/ReportPayloadView'

import { useAgendaDigital } from '@/lib/agendaDigitalContext'
import { supabase } from '@/lib/supabase'
import { useSelectedStudent } from '@/lib/selectedStudentContext'
import { addOrUpdateCachedMessage, removeCachedMessage } from '@/lib/comunicadosRespostasCache'
import { notificationService } from '@/lib/notifications/notificationService'
import { useData } from '@/lib/dataContext'
import { useAgendaNotifications } from '../hooks/useAgendaNotifications'
import { PushPermissionBanner } from '@/components/agenda/PushPermissionBanner'
import { isAlunoCursandoTurma, isCalendarEventVisibleToStudent, resolveGrupoForTurma, resolveTurmaForGrupo } from '@/lib/studentTurmaUtils'
import { isRegistroApenasSaida } from '@/lib/frequenciaEngine'
import { getEventExclusiveUser, matchesExclusiveUser, canUserViewExclusiveEvent } from '@/lib/calendarEventUtils'
import { Capacitor } from '@capacitor/core'
import { getMeusAlunosDedup } from '@/lib/api/meusAlunosClient'
import { normalizeCurtidasList, buildCandidateViewerIds, isCurtidaFromViewer } from '@/lib/comunicadosCurtidasUtils'

interface RealtimeProviderProps {
  children?: React.ReactNode
  defer?: boolean
}

declare global {
  interface Window {
    OneSignalDeferred?: any[]
    OneSignal?: any
    /** Flag para evitar dupla inicialização do OneSignal (React Strict Mode) */
    __OS_INIT__?: boolean
    /** Flag para evitar duplo login do OneSignal */
    __OS_USER_ID__?: string
  }
}

export function AgendaRealtimeProvider({ children, defer = false }: RealtimeProviderProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const params = useParams<{ slug: string }>()
  const pathname = usePathname()
  const { currentUser, currentUserPerfil, hydrated } = useApp()
  const osInitialized = useRef(false)

  const isFamily =
    currentUser?.perfil === 'Família' ||
    currentUser?.perfil === 'Responsável' ||
    currentUser?.cargo === 'Aluno' ||
    currentUser?.cargo === 'Responsável'

  const responsavelId = currentUser?.id ? String(currentUser.id) : null
  const alunoId = params?.slug ? String(params.slug) : null

  // ── Contextos opcionais — chamados incondicionalmente (Rules of Hooks) ────
  // Usar valores padrão seguros quando o provider não existe na árvore.
  const selectedStudentCtx = useSelectedStudent();
  const agendaCtxRaw = useAgendaDigital();
  const dataCtxRaw = useData();

  // Os hooks acima agora seguem as Rules of Hooks.
  // Os valores capturados são usados de forma reativa sem precisar de ref hacks.
  const alunoObj = selectedStudentCtx?.aluno ?? null
  const turmasArray = dataCtxRaw?.turmas ?? []
  const agendaCtx   = agendaCtxRaw

  const rawTurma = alunoObj?.turma
  const resolvedTurmaObj = turmasArray.find(
    t => t && (String(t.id) === String(rawTurma) || String(t.codigo) === String(rawTurma))
  )
  const turmaNome = resolvedTurmaObj?.nome || rawTurma

  const alunoIdRef = useRef(alunoId)
  useEffect(() => {
    alunoIdRef.current = alunoId
  }, [alunoId])

  const [meusAlunos, setMeusAlunos] = useState<any[]>([])

  useEffect(() => {
    if (!hydrated || !currentUser?.id) return

    const respMetaId = (currentUser as any)?.responsavel_id || (currentUser as any)?.user_metadata?.responsavel_id || ''
    const userEmail = (currentUser?.email || '').toLowerCase().trim()
    const possibleKeys = [
      `edu-meus-alunos-${currentUser.id}`,
      respMetaId ? `edu-meus-alunos-${respMetaId}` : '',
      userEmail ? `edu-meus-alunos-${userEmail}` : ''
    ].filter(Boolean)

    for (const key of possibleKeys) {
      try {
        const cached = localStorage.getItem(key)
        if (cached) {
          const parsed = JSON.parse(cached)
          const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.data) ? parsed.data : null)
          if (list && list.length > 0) {
            setMeusAlunos(list)
            break
          }
        }
      } catch (_) {}
    }

    let cancelled = false
    const runFetch = () => {
      if (cancelled) return
      getMeusAlunosDedup()
        .then(data => {
          if (cancelled || !Array.isArray(data)) return
          setMeusAlunos(data)
          if (data.length > 0) {
            try {
              const serialized = JSON.stringify(data)
              const metaSerialized = JSON.stringify({ data, ts: Date.now() })
              possibleKeys.forEach(k => {
                try {
                  localStorage.setItem(k, serialized)
                  localStorage.setItem(`${k}-meta`, metaSerialized)
                } catch (_) {}
              })
            } catch (_) {}
          }
        })
        .catch(() => {})
    }

    const timer = defer ? setTimeout(runFetch, 900) : null
    if (!defer) runFetch()

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [hydrated, currentUser?.id, (currentUser as any)?.responsavel_id, currentUser?.email, defer])

  const [extraStaffIds, setExtraStaffIds] = useState<string[]>([])

  useEffect(() => {
    if (!currentUser?.id) return
    const known = currentUser?.colaborador_id || currentUser?.system_user_id || currentUser?.user_metadata?.colaborador_id || (currentUser as any)?.colaboradorId
    if (known) {
      setExtraStaffIds([String(known).replace(/^f_?/, '').trim().toLowerCase()])
      return
    }

    const isLikelyFamily =
      currentUser?.perfil === 'Família' ||
      currentUser?.cargo === 'Aluno' ||
      currentUser?.cargo === 'Responsável'
    if (isLikelyFamily || defer) return

    // Busca da sessão do Supabase Auth caso o localStorage não tenha hidratado com colaborador_id
    supabase.auth.getUser().then((res: any) => {
      const meta = res?.data?.user?.user_metadata
      const cId = meta?.colaborador_id || meta?.system_user_id || meta?.colaboradorId
      if (cId) {
        setExtraStaffIds([String(cId).replace(/^f_?/, '').trim().toLowerCase()])
      }
    }).catch(() => {})
  }, [currentUser?.id, currentUser?.colaborador_id, currentUser?.system_user_id, currentUser?.perfil, currentUser?.cargo, defer])

  const isStaffUser = Boolean(
    currentUser?.colaborador_id ||
    currentUser?.system_user_id ||
    currentUser?.user_metadata?.colaborador_id ||
    extraStaffIds.length > 0 ||
    (currentUser?.perfil &&
      !['Família', 'Responsável', 'Aluno'].includes(currentUser.perfil) &&
      !['Responsável', 'Aluno'].includes(currentUser?.cargo || ''))
  )

  const hasFamilyAccess = isFamily || meusAlunos.length > 0 || !!currentUser?.responsavel_id || currentUser?.cargo === 'Aluno'
  const hasDualAccess = isStaffUser && hasFamilyAccess

  const isMasterAdmin = useMemo(() => {
    if (!currentUser && !currentUserPerfil) return false
    const p = String(currentUser?.perfil || currentUserPerfil || currentUser?.user_metadata?.perfil || '').toLowerCase().trim()
    const c = String(currentUser?.cargo || currentUser?.user_metadata?.cargo || '').toLowerCase().trim()
    const masterRoles = [
      'administrador master',
      'administrador',
      'admin',
      'diretor geral',
      'diretora geral',
      'master'
    ]
    return masterRoles.includes(p) || masterRoles.includes(c)
  }, [currentUser, currentUserPerfil])

  const isColaboradorAccess = useMemo(() => {
    if (pathname?.includes('/agenda-digital/colaborador')) return true
    if (isStaffUser && !isMasterAdmin) return true
    return false
  }, [pathname, isStaffUser, isMasterAdmin])

  const myCandidateStaffIds = useMemo(() => {
    const ids = new Set<string>()
    if (currentUser?.id) ids.add(String(currentUser.id).replace(/^f_?/, '').trim().toLowerCase())
    if ((currentUser as any)?.uid_legacy) ids.add(String((currentUser as any).uid_legacy).replace(/^f_?/, '').trim().toLowerCase())
    if ((currentUser as any)?.id_legado) ids.add(String((currentUser as any).id_legado).replace(/^f_?/, '').trim().toLowerCase())
    if (currentUser?.colaborador_id) ids.add(String(currentUser.colaborador_id).replace(/^f_?/, '').trim().toLowerCase())
    if (currentUser?.system_user_id) ids.add(String(currentUser.system_user_id).replace(/^f_?/, '').trim().toLowerCase())
    if (currentUser?.user_metadata?.colaborador_id) ids.add(String(currentUser.user_metadata.colaborador_id).replace(/^f_?/, '').trim().toLowerCase())
    if (currentUser?.user_metadata?.system_user_id) ids.add(String(currentUser.user_metadata.system_user_id).replace(/^f_?/, '').trim().toLowerCase())
    if (currentUser?.email) ids.add(String(currentUser.email).trim().toLowerCase())
    extraStaffIds.forEach(id => ids.add(String(id).replace(/^f_?/, '').trim().toLowerCase()))
    return Array.from(ids)
  }, [currentUser, extraStaffIds])

  const myStaffGroupNamesAndIds = useMemo(() => {
    if (!agendaCtx?.chatGroups || !Array.isArray(agendaCtx.chatGroups)) return []
    const results: string[] = []
    agendaCtx.chatGroups.forEach((g: any) => {
      let colabs = g.colaboradoresIds
      if (typeof colabs === 'string') {
        try { colabs = JSON.parse(colabs) } catch { colabs = [] }
      }
      if (!Array.isArray(colabs)) colabs = []
      const belongs = colabs.some((cid: any) => {
        const clean = String(cid).replace(/^f_?/, '').trim().toLowerCase()
        return myCandidateStaffIds.includes(clean)
      })
      if (belongs) {
        if (g.nome) results.push(String(g.nome).trim().toLowerCase())
        if (g.id) results.push(String(g.id).trim().toLowerCase())
        const cleanId = String(g.id || '').replace(/^(?:t_|g_|sync-)+/i, '').trim().toLowerCase()
        if (cleanId) results.push(cleanId)
        const syncClean = String(g.syncId || g.dados?.syncId || '').replace(/^sync-/, '').trim().toLowerCase()
        if (syncClean) results.push(syncClean)
      }
    })
    return results
  }, [agendaCtx?.chatGroups, myCandidateStaffIds])

  const currentUserRef = useRef(currentUser)
  useEffect(() => { currentUserRef.current = currentUser }, [currentUser])

  const meusAlunosRef = useRef(meusAlunos)
  useEffect(() => { meusAlunosRef.current = meusAlunos }, [meusAlunos])

  const turmasArrayRef = useRef(turmasArray)
  useEffect(() => { turmasArrayRef.current = turmasArray }, [turmasArray])

  const myCandidateStaffIdsRef = useRef(myCandidateStaffIds)
  useEffect(() => { myCandidateStaffIdsRef.current = myCandidateStaffIds }, [myCandidateStaffIds])

  const myStaffGroupNamesAndIdsRef = useRef(myStaffGroupNamesAndIds)
  useEffect(() => { myStaffGroupNamesAndIdsRef.current = myStaffGroupNamesAndIds }, [myStaffGroupNamesAndIds])

  const isStaffUserRef = useRef(isStaffUser)
  useEffect(() => { isStaffUserRef.current = isStaffUser }, [isStaffUser])

  const isMasterAdminRef = useRef(isMasterAdmin)
  useEffect(() => { isMasterAdminRef.current = isMasterAdmin }, [isMasterAdmin])

  const isColaboradorAccessRef = useRef(isColaboradorAccess)
  useEffect(() => { isColaboradorAccessRef.current = isColaboradorAccess }, [isColaboradorAccess])

  const hasDualAccessRef = useRef(hasDualAccess)
  useEffect(() => { hasDualAccessRef.current = hasDualAccess }, [hasDualAccess])

  const isFamilyRef = useRef(isFamily)
  useEffect(() => { isFamilyRef.current = isFamily }, [isFamily])

  const alunoObjRef = useRef(alunoObj)
  useEffect(() => { alunoObjRef.current = alunoObj }, [alunoObj])

  const turmaNomeRef = useRef(turmaNome)
  useEffect(() => { turmaNomeRef.current = turmaNome }, [turmaNome])

  const rawTurmaRef = useRef(rawTurma)
  useEffect(() => { rawTurmaRef.current = rawTurma }, [rawTurma])

  const agendaCtxRef = useRef(agendaCtx)
  useEffect(() => { agendaCtxRef.current = agendaCtx }, [agendaCtx])

  const knownMomentLikesRef = useRef<Record<string, string[]>>({})
  const knownMomentCommentsRef = useRef<Record<string, any[]>>({})

  // Escuta eventos globais de foreground emitidos pelo GlobalNotificationProvider
  useEffect(() => {
    const handleRefresh = () => {
      console.log('🔄 [AgendaRealtime] Revalidando queries da agenda após evento foreground...')
      queryClient.invalidateQueries({ queryKey: ['agenda'] })
      queryClient.invalidateQueries({ queryKey: ['frequencias-aluno'], refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['portaria-eventos-aluno'], refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['saida-calls-aluno'], refetchType: 'active' })
    }
    window.addEventListener('ad:push-foreground', handleRefresh)
    window.addEventListener('ad:app-foreground', handleRefresh)
    return () => {
      window.removeEventListener('ad:push-foreground', handleRefresh)
      window.removeEventListener('ad:app-foreground', handleRefresh)
    }
  }, [queryClient])

  // ── Sincronização de Metadados da Agenda no OneSignal ─────────────────────
  // O OneSignal é inicializado globalmente pelo GlobalNotificationProvider.
  // Aqui atualizamos apenas as tags e aliases contextuais da Agenda Digital (alunos, turmas).
  useEffect(() => {
    if (!currentUser?.id) return

    const runSync = () => {
      notificationService
        .syncUser(currentUser, {
          meusAlunos,
          alunoId,
          turmaNome,
          alunoObj,
          extraStaffIds,
          hasDualAccess,
        })
        .catch(err => {
          console.warn('[AgendaRealtime] Erro ao sincronizar metadados no OneSignal:', err)
        })
    }

    if (defer) {
      const timer = setTimeout(runSync, 1200)
      return () => clearTimeout(timer)
    }
    runSync()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, responsavelId, alunoId, turmaNome, meusAlunos.length, defer])

  // No aplicativo nativo (iOS / Android), solicita permissão de notificações push
  // EXCLUSIVAMENTE quando o usuário entra no módulo Agenda Digital.
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      const state = notificationService.getDiagnosticState()
      if (state.permissionStatus === 'notDetermined' || state.canRequest) {
        notificationService.requestNotificationPermission().catch(err => {
          console.warn('[AgendaRealtime] Aviso ao solicitar permissão nativa:', err)
        })
      }
    }
  }, [])

  interface EventMatchResult {
    isTarget: boolean
    profileTarget: 'colaborador' | 'familia' | null
    targetAlunoId?: string
    targetAlunoNome?: string
  }

  const handleOpenItem = useCallback((type: 'comunicado' | 'momento' | 'calendario' | 'frequencia' | 'ocorrencia' | 'nota', id: string, match: EventMatchResult) => {
    let targetUrl = ''
    
    if (match.profileTarget === 'colaborador') {
      if (type === 'comunicado') {
        targetUrl = `/agenda-digital/colaborador/comunicados?id=${id}`
      } else if (type === 'momento') {
        targetUrl = `/agenda-digital/colaborador/momentos`
      } else if (type === 'calendario') {
        targetUrl = `/agenda-digital/colaborador/calendario`
      } else {
        targetUrl = `/agenda-digital/colaborador/comunicados`
      }
    } else {
      const targetSlug = match.targetAlunoId || alunoId || (meusAlunos[0]?.id)
      if (targetSlug) {
        if (type === 'comunicado') {
          targetUrl = `/agenda-digital/${targetSlug}/comunicados?id=${id}`
        } else if (type === 'momento') {
          targetUrl = `/agenda-digital/${targetSlug}/momentos`
        } else if (type === 'calendario') {
          targetUrl = `/agenda-digital/${targetSlug}/calendario`
        } else if (type === 'frequencia') {
          targetUrl = `/agenda-digital/${targetSlug}/frequencia`
        } else if (type === 'ocorrencia') {
          targetUrl = `/agenda-digital/${targetSlug}/ocorrencias`
        } else if (type === 'nota') {
          targetUrl = `/agenda-digital/${targetSlug}/notas`
        }
      } else {
        targetUrl = `/agenda-digital?redirect=${type === 'comunicado' ? 'comunicados' : type}&id=${id}`
      }
    }

    if (type === 'comunicado') {
      window.dispatchEvent(new CustomEvent('ad:open-comunicado', { detail: { id } }))
    }
    if (targetUrl) {
      router.push(targetUrl)
    }
  }, [router, alunoId, meusAlunos])

  // Banners flutuantes (toasts in-app) desativados a pedido do usuário:
  // Mantendo apenas o histórico na central de notificações/sininho e as Push Notifications nativas.
  const showInAppToast = useCallback((_params: {
    type: 'comunicado' | 'momento' | 'calendario' | 'frequencia' | 'ocorrencia' | 'nota'
    id: string
    title: string
    conteudo?: string
    autor?: string
    match: EventMatchResult
  }) => {
    // Desativado: nenhum banner flutuante deve ser exibido cobrindo a tela
  }, [])

  // ── Supabase Realtime (In-App Toasts & Live Sync) ─────────────────────────
  useEffect(() => {
    if (!hydrated || !currentUser?.id) return

    const identifier = String(currentUser.id)
    console.log('🎧 [Realtime] Iniciando escuta de eventos para usuário:', identifier)

    const addNotification = useAgendaNotifications.getState().addNotification
    
    const ensureStringArray = (val: any): string[] => {
      if (!val) return []
      if (Array.isArray(val)) return val.map(String)
      return [String(val)]
    }

    const norm = (str: any) => String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')

    const evaluateEventTarget = (dados: any, options?: { strictStaffTargets?: boolean; onlyLatestStudentClass?: boolean }): EventMatchResult => {
      if (!dados) return { isTarget: false, profileTarget: null }

      const currentCandidateStaffIds = myCandidateStaffIdsRef.current
      const currentStaffGroupNamesAndIds = myStaffGroupNamesAndIdsRef.current
      const currentTurmasArray = turmasArrayRef.current
      const currentAgendaCtx = agendaCtxRef.current
      const currentIsStaffUser = isStaffUserRef.current
      const currentCurrentUser = currentUserRef.current
      const currentMeusAlunos = meusAlunosRef.current
      const currentAlunoObj = alunoObjRef.current
      const currentAlunoId = alunoIdRef.current
      const currentTurmaNome = turmaNomeRef.current
      const currentRawTurma = rawTurmaRef.current
      const currentIsFamily = isFamilyRef.current

      // 0. Evento exclusivo para um único usuário ("Usuário do sistema")
      const exclusiveUser = getEventExclusiveUser(dados)
      if (exclusiveUser) {
        const exclusiveIdLower = exclusiveUser.id.toLowerCase()
        const matchesStaffExclusive = Boolean(
          currentIsStaffUser &&
          (
            (exclusiveIdLower && currentCandidateStaffIds.includes(exclusiveIdLower)) ||
            matchesExclusiveUser(dados, currentCurrentUser)
          )
        )
        const matchedExclusiveStudent = !matchesStaffExclusive
          ? [currentAlunoObj, ...currentMeusAlunos].find((s) => s && matchesExclusiveUser(dados, s))
          : null
        const matchesFamilyExclusive = Boolean(
          !matchesStaffExclusive &&
          (matchesExclusiveUser(dados, currentCurrentUser) || matchedExclusiveStudent)
        )

        if (matchesStaffExclusive) {
          return { isTarget: true, profileTarget: 'colaborador' }
        }
        if (matchesFamilyExclusive) {
          return {
            isTarget: true,
            profileTarget: 'familia',
            targetAlunoId: matchedExclusiveStudent?.id || currentAlunoId || currentMeusAlunos[0]?.id,
            targetAlunoNome: matchedExclusiveStudent?.nome,
          }
        }
        return { isTarget: false, profileTarget: null }
      }

      const innerDados = dados.dados || {}
      const alvoTurmas = ensureStringArray(dados.turmas || dados.targetClasses || innerDados.turmas || innerDados.targetClasses)
      const alvoTurmasIds = ensureStringArray(dados.turmasIds || dados.targetClassesIds || innerDados.turmasIds || innerDados.targetClassesIds)
      const alvoAlunos = ensureStringArray(dados.alunosIds || dados.targetStudents || dados.targetAlunos || innerDados.alunosIds || innerDados.targetStudents)
      const alvoGrupos = ensureStringArray(dados.grupos || dados.targetGroups || innerDados.grupos || innerDados.targetGrupos)
      const alvoGruposIds = ensureStringArray(dados.gruposIds || innerDados.gruposIds)
      const alvoFuncs = ensureStringArray(dados.funcionariosIds || dados.colaboradoresIds || innerDados.funcionariosIds || innerDados.colaboradoresIds)
      const destino = String(dados.destino || innerDados.destino || '').toLowerCase().trim()
      const cleanTokenId = (val: any) => String(val || '').replace(/^(?:t_|g_|sync-)+/i, '').trim().toLowerCase()
      const explicitTargetIds = Array.from(new Set([...alvoTurmasIds, ...alvoGruposIds].map(cleanTokenId).filter(Boolean)))
      const hasExplicitTargetIds = explicitTargetIds.length > 0
      const isTodos = destino === 'todos' || alvoTurmas.some(t => {
        const tl = t.toLowerCase().trim()
        return ['todos', 'toda a escola', 'todas', 'all'].includes(tl) || tl.startsWith('todos:')
      })

      // 1. Staff match
      let matchesStaff = false
      if (currentIsStaffUser) {
        const perfisAdmin = ['administrador', 'admin', 'diretor geral', 'diretora geral', 'coordenador', 'coordenadora', 'master', 'orientador', 'orientadora', 'supervisor', 'supervisora']
        const userPerfil = (currentCurrentUser?.perfil || '').toLowerCase().trim()
        const userCargo = (currentCurrentUser?.cargo || '').toLowerCase().trim()
        const isLeadership = perfisAdmin.includes(userPerfil) || perfisAdmin.includes(userCargo)
        const isInternoOrFunc = destino === 'interno' || destino === 'funcionarios' || destino === 'equipe'
        const allStaffTerms = [...alvoGrupos, ...alvoTurmas]

        if (isLeadership && !options?.strictStaffTargets) {
          matchesStaff = true
        } else if (isTodos) {
          matchesStaff = true
        } else if (isInternoOrFunc && alvoFuncs.length === 0 && alvoGrupos.length === 0 && alvoTurmas.length === 0 && !hasExplicitTargetIds) {
          matchesStaff = true
        } else if (alvoFuncs.some(fid => {
          const clean = String(fid).replace(/^f_?/, '').trim().toLowerCase()
          return currentCandidateStaffIds.includes(clean)
        })) {
          matchesStaff = true
        } else if (hasExplicitTargetIds) {
          const staffIdsMatched = explicitTargetIds.some(eid =>
            currentStaffGroupNamesAndIds.some(mg => cleanTokenId(mg) === eid || mg === eid)
          )
          if (staffIdsMatched) {
            matchesStaff = true
          } else {
            const userGroups = currentAgendaCtx?.chatGroups || []
            const isTeacherTurma = currentTurmasArray.some(t => {
              const tIdClean = cleanTokenId(t.id)
              const tCodClean = cleanTokenId(t.codigo)
              const idMatches = explicitTargetIds.some(eid => eid === tIdClean || (tCodClean && eid === tCodClean))
              if (!idMatches) return false
              const matchedGrupo = resolveGrupoForTurma(t, userGroups)
              const belongs = Boolean(matchedGrupo && (() => {
                let colabs = matchedGrupo.colaboradoresIds
                if (typeof colabs === 'string') {
                  try { colabs = JSON.parse(colabs) } catch { colabs = [] }
                }
                if (!Array.isArray(colabs)) colabs = []
                return colabs.some((cid: any) => currentCandidateStaffIds.includes(String(cid).replace(/^f_?/, '').trim().toLowerCase()))
              })())
              return belongs || (isLeadership && !options?.strictStaffTargets)
            })
            if (isTeacherTurma) matchesStaff = true
          }
        } else if (allStaffTerms.some(g => {
          const cleanG = String(g).trim().toLowerCase()
          const cleanGNorm = norm(g)
          return currentStaffGroupNamesAndIds.some(mg => mg === cleanG || (cleanGNorm && norm(mg) === cleanGNorm))
        })) {
          matchesStaff = true
        } else if (alvoTurmas.length > 0) {
          const userGroups = currentAgendaCtx?.chatGroups || []
          const isTeacherTurma = currentTurmasArray.some(t => {
            const tNome = String(t.nome || '').toLowerCase().trim()
            const tId = String(t.id).toLowerCase().trim()
            const tCod = String(t.codigo || '').toLowerCase().trim()
            const tNomeNorm = norm(t.nome)
            const matchedGrupo = resolveGrupoForTurma(t, userGroups)
            const belongs = Boolean(matchedGrupo && (() => {
              let colabs = matchedGrupo.colaboradoresIds
              if (typeof colabs === 'string') {
                try { colabs = JSON.parse(colabs) } catch { colabs = [] }
              }
              if (!Array.isArray(colabs)) colabs = []
              return colabs.some((cid: any) => currentCandidateStaffIds.includes(String(cid).replace(/^f_?/, '').trim().toLowerCase()))
            })())
            if (!belongs && !(isLeadership && !options?.strictStaffTargets)) return false
            return alvoTurmas.some(al => {
              const alClean = al.toLowerCase().trim()
              const alNorm = norm(al)
              return alClean === tNome || alClean === tId || alClean === tCod ||
                (alNorm && tNomeNorm && alNorm === tNomeNorm)
            })
          })
          if (isTeacherTurma) matchesStaff = true
        }
      }

      // 2. Family match (verifica TODOS os alunos vinculados ao responsável logado)
      let matchingStudent: any = null
      const isInternalOnly = destino === 'interno' || destino === 'funcionarios' || destino === 'equipe' || String(dados.id || '').startsWith('AD-COM-REL-COLAB-')
      const studentsToCheck: any[] = isInternalOnly ? [] : [...currentMeusAlunos]
      if (!isInternalOnly && currentAlunoObj && !studentsToCheck.some(s => String(s.id) === String(currentAlunoObj.id))) {
        studentsToCheck.push(currentAlunoObj)
      }
      if (!isInternalOnly && currentAlunoId && !studentsToCheck.some(s => String(s.id) === String(currentAlunoId))) {
        studentsToCheck.push({ id: currentAlunoId, nome: 'Aluno', turma: currentRawTurma, turmaNome: currentTurmaNome })
      }

      for (const s of studentsToCheck) {
        if (options?.onlyLatestStudentClass) {
          if (isCalendarEventVisibleToStudent(dados, s, currentTurmasArray, currentAgendaCtx?.chatGroups || [])) {
            matchingStudent = s
            break
          }
          continue
        }

        const sId = String(s.id)
        const sTurmaNome = String(s.turmaNome || s.turma || '').trim()
        const sTurmaId = String(s.turma || '').trim()
        const sTurmaNorm = norm(sTurmaNome)
        const sTurmaIdNorm = norm(sTurmaId)

        // 2a. Match direto pelo ID do aluno
        if (alvoAlunos.some(aid => {
          const clean = String(aid).replace(/^a_?/, '').replace(/^_ALU/, '').trim()
          return clean === sId || clean === sId.replace(/^(a_|_ALU)/, '')
        })) {
          matchingStudent = s
          break
        }

        // 2b/2c/2d: Quando houver IDs explícitos (turmasIds/targetClassesIds/gruposIds), exigir match estrito por ID!
        // Evita que turmas homônimas de outro ano letivo (ex: 2027 vs 2026) disparem notificações cruzadas.
        if (hasExplicitTargetIds) {
          const studentIds = new Set<string>()
          if (sTurmaId) studentIds.add(cleanTokenId(sTurmaId))

          const matchedByTurmaList = Boolean(
            currentTurmasArray &&
            currentTurmasArray.length > 0 &&
            currentTurmasArray.some(t => {
              const tIdClean = cleanTokenId(t.id)
              const tCodClean = cleanTokenId(t.codigo)
              const matchesId = explicitTargetIds.some(eid => eid === tIdClean || (tCodClean && eid === tCodClean))
              return matchesId && isAlunoCursandoTurma(s, t, t.ano, currentTurmasArray)
            })
          )

          const userGroups = currentAgendaCtx?.chatGroups || []
          const matchedByGroup = userGroups.some((g: any) => {
            const gIdClean = cleanTokenId(g.id)
            const gSyncClean = cleanTokenId(g.syncId || g.dados?.syncId)
            const isTargetGroup = explicitTargetIds.some(eid => eid === gIdClean || (gSyncClean && eid === gSyncClean))
            if (!isTargetGroup) return false

            let aIds = g.alunosIds || g.dados?.alunosIds || []
            if (typeof aIds === 'string') {
              try { aIds = JSON.parse(aIds) } catch { aIds = [] }
            }
            const isMember = Array.isArray(aIds) && aIds.some((aid: any) => String(aid).replace(/^(a_|_ALU)/, '').trim() === sId)
            if (isMember) return true

            const gTurmaRef = resolveTurmaForGrupo(g, currentTurmasArray)
            return Boolean(gTurmaRef && isAlunoCursandoTurma(s, gTurmaRef, g.ano || g.dados?.ano || gTurmaRef.ano, currentTurmasArray))
          })

          const matchedDirectId = Array.from(studentIds).some(sid => explicitTargetIds.includes(sid))

          if (matchedByTurmaList || matchedByGroup || matchedDirectId) {
            matchingStudent = s
            break
          }
          continue
        }

        // 2b. Fallback legado (somente sem IDs explícitos): Match de turma por nome normalizado
        const matchedTurmaDirect = alvoTurmas.some(t => {
          const tlNorm = norm(t)
          if (!tlNorm) return false
          const tlClean = tlNorm.replace(/^turma/, '')
          return (
            tlNorm === sTurmaNorm ||
            tlNorm === sTurmaIdNorm ||
            (tlClean.length >= 4 && tlClean === sTurmaNorm)
          )
        })

        if (matchedTurmaDirect) {
          matchingStudent = s
          break
        }

        // 2c. Match através de isAlunoCursandoTurma com turmasArray (suporte a histórico e duplo vínculo Integral)
        if (currentTurmasArray && currentTurmasArray.length > 0) {
          const matchingTurmaInList = currentTurmasArray.find(t => {
            const tNomeNorm = norm(t.nome)
            const tIdNorm = norm(t.id)
            const tCodNorm = norm(t.codigo)
            return alvoTurmas.some(at => {
              const atNorm = norm(at)
              const atClean = atNorm.replace(/^turma/, '')
              return atNorm === tNomeNorm || atNorm === tIdNorm || atNorm === tCodNorm ||
                (atClean.length >= 4 && atClean === tNomeNorm)
            })
          })

          if (matchingTurmaInList && isAlunoCursandoTurma(s, matchingTurmaInList, undefined, currentTurmasArray)) {
            matchingStudent = s
            break
          }
        }

        // 2d. Match por grupos da agenda em que o aluno é membro (suporta tanto `grupos` quanto `turmas` do calendário)
        const candidateGroupTerms = [...alvoGrupos, ...alvoTurmas]
        if (candidateGroupTerms.length > 0) {
          const userGroups = currentAgendaCtx?.chatGroups || []
          const inGroup = userGroups.some((g: any) => {
            const gNomeNorm = norm(g.nome || g.dados?.nome)
            const gIdNorm = norm(g.id)
            const isTargetGroup = candidateGroupTerms.some(ag => {
              const agNorm = norm(ag)
              return agNorm === gNomeNorm || agNorm === gIdNorm
            })
            if (!isTargetGroup) return false
            let aIds = g.alunosIds || g.dados?.alunosIds || []
            if (typeof aIds === 'string') {
              try { aIds = JSON.parse(aIds) } catch { aIds = [] }
            }
            if (!Array.isArray(aIds)) aIds = []
            return aIds.some((aid: any) => String(aid).replace(/^(a_|_ALU)/, '').trim() === sId)
          })
          if (inGroup) {
            matchingStudent = s
            break
          }
        }
      }

      if (!options?.onlyLatestStudentClass && isTodos && !matchingStudent && studentsToCheck.length > 0) {
        const todosAnoTerm = alvoTurmas.find(t => t.toLowerCase().trim().startsWith('todos:'))
        const targetAno = todosAnoTerm ? todosAnoTerm.split(':')[1]?.trim() : ''
        if (targetAno) {
          const yearMatchStudent = studentsToCheck.find(s => {
            const sAno = String(s.anoLetivo || s.ano_letivo || s.dados?.anoLetivo || '').trim()
            return !sAno || sAno === targetAno
          })
          if (yearMatchStudent) matchingStudent = yearMatchStudent
        } else {
          matchingStudent = studentsToCheck[0]
        }
      }

      let profileTarget: 'colaborador' | 'familia' | null = null
      if (matchesStaff && !matchingStudent) {
        profileTarget = 'colaborador'
      } else if (!matchesStaff && matchingStudent) {
        profileTarget = 'familia'
      } else if (matchesStaff && matchingStudent) {
        // Se o evento foi direcionado expressamente a grupos da equipe escolar ou a colaboradores, preferir 'colaborador'
        const hasSpecificStaffTarget = alvoGrupos.some(g => currentStaffGroupNamesAndIds.includes(String(g).trim().toLowerCase())) ||
          alvoFuncs.some(f => currentCandidateStaffIds.includes(String(f).replace(/^f_?/, '').trim().toLowerCase()))

        if (hasSpecificStaffTarget) {
          profileTarget = 'colaborador'
        } else if (typeof window !== 'undefined' && window.location.pathname.includes('/colaborador/')) {
          profileTarget = 'colaborador'
        } else {
          profileTarget = currentIsStaffUser && !currentIsFamily ? 'colaborador' : 'familia'
        }
      }

      const isTarget = matchesStaff || !!matchingStudent || isTodos
      return {
        isTarget,
        profileTarget,
        targetAlunoId: matchingStudent?.id,
        targetAlunoNome: matchingStudent?.nome
      }
    }

    let isMounted = true
    const activeBindings: Array<{ table: string; filter: any; handler: (payload: any) => void }> = []
    let mainChannel: any = null
    let initTimer: any = null
    let retryTimer: any = null
    let retryCount = 0

    const destroyChannelCleanly = (ch: any) => {
      if (!ch) return
      try {
        const wasJoined = ch.state === 'joined'
        // Sempre encerra timers internos de rejoin do Phoenix antes de remover
        if (typeof ch.teardown === 'function') {
          ch.teardown()
        }
        const rt = (supabase as any)?.realtime
        if (rt && Array.isArray(rt.channels)) {
          rt.channels = rt.channels.filter((item: any) => item !== ch && item?.topic !== ch?.topic)
        }
        if (wasJoined) {
          supabase.removeChannel(ch).catch(() => {})
        }
      } catch (_) {}
    }

    const subscribeMainChannel = () => {
      if (!isMounted) return

      if (retryTimer) {
        clearTimeout(retryTimer)
        retryTimer = null
      }

      if (mainChannel) {
        const oldChannel = mainChannel
        mainChannel = null
        destroyChannelCleanly(oldChannel)
      }

      // Remove quaisquer canais órfãos de HMR anteriores com o mesmo prefixo
      try {
        for (const existing of supabase.getChannels()) {
          if (existing?.topic?.startsWith('realtime:agenda-rt-main-')) {
            destroyChannelCleanly(existing)
          }
        }
      } catch (_) {}

      const cName = `agenda-rt-main-${identifier}-${Date.now()}`
      const c = supabase.channel(cName)
      mainChannel = c

      // Multiplexa todos os listeners de postgres_changes no mesmo canal
      for (const binding of activeBindings) {
        c.on('postgres_changes', binding.filter, binding.handler)
      }

      c.subscribe((status: string) => {
        if (!isMounted) return
        if (mainChannel !== c) return

        if (status === 'SUBSCRIBED') {
          const wasReconnecting = retryCount > 0
          retryCount = 0
          console.log(`✅ [Realtime] Conectado ao canal consolidado da agenda (${activeBindings.length} tabelas)`)
          if (retryTimer) {
            clearTimeout(retryTimer)
            retryTimer = null
          }
          if (wasReconnecting) {
            queryClient.invalidateQueries({ queryKey: ['agenda'], refetchType: 'active' })
            queryClient.invalidateQueries({ queryKey: ['frequencias-aluno'], refetchType: 'active' })
            queryClient.invalidateQueries({ queryKey: ['portaria-eventos-aluno'], refetchType: 'active' })
            queryClient.invalidateQueries({ queryKey: ['saida-calls-aluno'], refetchType: 'active' })
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          // Se a aba estiver em segundo plano, aguarda voltar ao primeiro plano para reconectar sem loop
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
            return
          }
          retryCount += 1
          // O Phoenix Channel já possui rejoinTimer nativo; só recria o canal após backoff maior
          // se o rejoin nativo não tiver restabelecido o estado 'joined'.
          const backoffMs = Math.min(8000 * Math.pow(1.5, retryCount - 1), 30000)
          if (isMounted && !retryTimer) {
            retryTimer = setTimeout(() => {
              retryTimer = null
              if (!isMounted || mainChannel !== c) return
              if (c.state !== 'joined' && c.state !== 'joining') {
                subscribeMainChannel()
              }
            }, backoffMs)
          }
        }
      })
    }

    const createBinding = (table: string, filter: any, handler: (payload: any) => void) => {
      activeBindings.push({ table, filter, handler })
    }

    let lastResumeSyncAt = 0
    const handleAppResume = () => {
      if (!isMounted) return
      const now = Date.now()
      if (now - lastResumeSyncAt < 5000) return
      lastResumeSyncAt = now

      const isHealthyOrConnecting =
        mainChannel && (mainChannel.state === 'joined' || mainChannel.state === 'joining')
      if (!isHealthyOrConnecting) {
        retryCount = 0
        subscribeMainChannel()
      }
      queryClient.invalidateQueries({ queryKey: ['agenda'], refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['frequencias-aluno'], refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['portaria-eventos-aluno'], refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['saida-calls-aluno'], refetchType: 'active' })
    }

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        handleAppResume()
      }
    }

    if (typeof window !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange)
      window.addEventListener('focus', handleAppResume)
      window.addEventListener('online', handleAppResume)
      window.addEventListener('edu:network-reconnected', handleAppResume)
      window.addEventListener('edu:auth-recovered', handleAppResume)
    }

    let capListenerHandle: any = null
    import('@capacitor/app').then(({ App: CapApp }) => {
      if (!isMounted) return
      CapApp.addListener('appStateChange', (state: any) => {
        if (state?.isActive) {
          handleAppResume()
        }
      }).then(handle => {
        if (!isMounted) {
          try { handle.remove() } catch (_) {}
          return
        }
        capListenerHandle = handle
      }).catch(() => {})
    }).catch(() => {})

    // ── COMUNICADOS ──────────────────────────────────────────────────────
    createBinding('comunicados', { event: '*', schema: 'public', table: 'comunicados' }, payload => {
      const { eventType, old, new: newRow } = payload
      const row = eventType === 'DELETE' ? old : newRow
      const merged = { ...row, ...(row.dados || {}) }

      const match = evaluateEventTarget(merged)

      const rawCurtidas = normalizeCurtidasList(merged.curtidas)
      const curUser = currentUserRef.current as any
      const viewerCurtidaIds = buildCandidateViewerIds([
        curUser?.id,
        curUser?.responsavel_id,
        curUser?.aluno_id,
        curUser?.colaborador_id,
        curUser?.dados?.responsavel_id,
        curUser?.dados?.aluno_id,
        curUser?.dados?.colaborador_id,
        alunoIdRef.current,
        ...myCandidateStaffIdsRef.current,
      ])
      const curtidoPorMim = rawCurtidas.some(entry => isCurtidaFromViewer(entry, viewerCurtidaIds))
      const shouldSanitizeCurtidas = isFamilyRef.current && !isStaffUserRef.current
      const scopedCurtidas = shouldSanitizeCurtidas
        ? rawCurtidas.filter(entry => isCurtidaFromViewer(entry, viewerCurtidaIds))
        : rawCurtidas

      const normalizedItem = {
        ...merged,
        id: String(row.id),
        titulo: merged.titulo || row.titulo || '',
        conteudo: merged.conteudo || merged.texto || row.texto || '',
        autor: merged.autor || row.autor || '',
        dataEnvio: merged.dataEnvio || merged.data || row.data || row.created_at || new Date().toISOString(),
        status: merged.status || 'enviado',
        turmas: Array.isArray(merged.turmas) ? merged.turmas : [],
        alunosIds: Array.isArray(merged.alunosIds) ? merged.alunosIds : [],
        funcionariosIds: Array.isArray(merged.funcionariosIds) ? merged.funcionariosIds : [],
        anexos: Array.isArray(merged.anexos) ? merged.anexos : [],
        leituras: merged.leituras && typeof merged.leituras === 'object' ? merged.leituras : {},
        ciencias: merged.ciencias && typeof merged.ciencias === 'object' ? merged.ciencias : {},
        curtidas: scopedCurtidas,
        curtidas_count: rawCurtidas.length,
        curtido_por_mim: curtidoPorMim,
        destino: merged.destino || row.destino || 'todos'
      }

      const alvoTurmas = ensureStringArray(merged.turmas || merged.targetClasses)
      const alvoTurmasIds = ensureStringArray(merged.turmasIds || merged.targetClassesIds)
      const alvoGrupos = ensureStringArray(merged.grupos || merged.targetGroups)
      const alvoAlunos = ensureStringArray(merged.alunosIds || merged.targetAlunos)
      const alvoFuncs = ensureStringArray(merged.funcionariosIds || merged.colaboradoresIds)
      const destino = String(merged.destino || '').toLowerCase().trim()

      const hasAnyTarget = alvoTurmas.length > 0 || alvoTurmasIds.length > 0 || alvoGrupos.length > 0 || alvoAlunos.length > 0 || alvoFuncs.length > 0 || destino === 'todos' || destino === 'interno' || destino === 'funcionarios'
      const isPublicStatus = !normalizedItem.status || normalizedItem.status === 'enviado'
      const isColabReport = String(normalizedItem.id || '').startsWith('AD-COM-REL-COLAB-')
      const isAllowedForCurrentViewer = !isFamilyRef.current || isStaffUserRef.current
        ? true
        : (isPublicStatus && !isColabReport && destino !== 'interno' && destino !== 'funcionarios' && destino !== 'equipe' && (match.isTarget || !hasAnyTarget))

      if (eventType === 'DELETE' || isAllowedForCurrentViewer) {
        // Atualização otimista em 0ms no cache do React Query (evita refetch HTTP em cascata a cada leitura/ciência)
        if (eventType === 'INSERT') {
          queryClient.setQueriesData({ queryKey: ['agenda', 'comunicados'] }, (oldData: any) => {
            if (!oldData) return oldData
            if (Array.isArray(oldData.pages)) {
              const firstPage = oldData.pages[0] || []
              if (firstPage.some((x: any) => String(x.id) === String(normalizedItem.id))) return oldData
              return {
                ...oldData,
                pages: [[normalizedItem, ...firstPage], ...oldData.pages.slice(1)]
              }
            }
            return oldData
          })
          queryClient.invalidateQueries({ queryKey: ['agenda', 'comunicados'], refetchType: 'active' })
        } else if (eventType === 'UPDATE') {
          queryClient.setQueriesData({ queryKey: ['agenda', 'comunicados'] }, (oldData: any) => {
            if (!oldData) return oldData
            if (Array.isArray(oldData.items)) {
              if (!oldData.items.some((x: any) => String(x.id) === String(normalizedItem.id))) return oldData
              return {
                ...oldData,
                items: oldData.items.map((x: any) => String(x.id) === String(normalizedItem.id) ? { ...x, ...normalizedItem } : x)
              }
            }
            if (!Array.isArray(oldData.pages)) return oldData
            return {
              ...oldData,
              pages: oldData.pages.map((p: any[]) => p.map((x: any) => String(x.id) === String(normalizedItem.id) ? { ...x, ...normalizedItem } : x))
            }
          })
        } else if (eventType === 'DELETE') {
          const delId = String(row.id)
          queryClient.setQueriesData({ queryKey: ['agenda', 'comunicados'] }, (oldData: any) => {
            if (!oldData) return oldData
            if (Array.isArray(oldData.items)) {
              const nextItems = oldData.items.filter((x: any) => String(x.id) !== delId)
              if (nextItems.length === oldData.items.length) return oldData
              const prevTotal = typeof oldData.totalCount === 'number' ? oldData.totalCount : oldData.items.length
              return {
                ...oldData,
                items: nextItems,
                totalCount: Math.max(nextItems.length, prevTotal - (oldData.items.length - nextItems.length))
              }
            }
            if (!Array.isArray(oldData.pages)) return oldData
            return {
              ...oldData,
              pages: oldData.pages.map((p: any[]) => p.filter((x: any) => String(x.id) !== delId))
            }
          })
        }

        window.dispatchEvent(new CustomEvent(`ad:comunicados-${eventType.toLowerCase()}`, { detail: { ...payload, item: normalizedItem } }))
      }

      if (eventType === 'INSERT' && (merged.status === 'enviado' || merged.dados?.status === 'enviado')) {
        const currentCandidateStaffIds = myCandidateStaffIdsRef.current
        const currentCurrentUser = currentUserRef.current
        const isMe =
          (merged.autorId && (currentCandidateStaffIds.includes(String(merged.autorId).toLowerCase()) || String(merged.autorId) === String(currentCurrentUser?.id))) ||
          (merged.autor && currentCurrentUser?.nome &&
            String(merged.autor).trim().toLowerCase() === String(currentCurrentUser.nome).trim().toLowerCase())

        if (!isMe && match.isTarget) {
          window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
          
          const currentAlunoId = alunoIdRef.current
          const currentMeusAlunos = meusAlunosRef.current
          const drawerLink = match.profileTarget === 'colaborador'
            ? `/agenda-digital/colaborador/comunicados?id=${merged.id}`
            : `/agenda-digital/${match.targetAlunoId || currentAlunoId || (currentMeusAlunos[0]?.id)}/comunicados?id=${merged.id}`

          addNotification({
            id: merged.id,
            type: 'comunicado',
            title: (hasDualAccessRef.current && match.profileTarget === 'colaborador' ? '[Institucional] ' : '') + (merged.titulo || 'Novo Comunicado'),
            createdAt: merged.created_at || new Date().toISOString(),
            read: false,
            link: drawerLink,
          })

          showInAppToast({
            type: 'comunicado',
            id: merged.id,
            title: merged.titulo || 'Novo Comunicado',
            conteudo: merged.conteudo,
            autor: merged.autor,
            match,
          })
        }
      }
    })

    // ── RESPOSTAS / CONVERSAS DE COMUNICADOS ─────────────────────────────
    createBinding('comunicados_respostas', { event: '*', schema: 'public', table: 'comunicados_respostas' }, payload => {
      const msgRow = payload.eventType === 'DELETE' ? payload.old : payload.new
      if (isFamilyRef.current && !isColaboradorAccessRef.current && !isMasterAdminRef.current && msgRow) {
        const myCandidateIds = new Set<string>(
          [
            currentUserRef.current?.id,
            currentUserRef.current?.responsavel_id,
            currentUserRef.current?.aluno_id,
            alunoIdRef.current,
            ...meusAlunosRef.current.map((s: any) => s?.id),
            ...meusAlunosRef.current.map((s: any) => s?.matricula),
          ]
            .filter(Boolean)
            .flatMap(v => {
              const s = String(v).trim()
              const clean = s.replace(/^f_?/, '')
              return [s, clean]
            })
        )
        const remId = String(msgRow.remetente_id || '').trim()
        const remClean = remId.replace(/^f_?/, '')
        const destId = String(msgRow.destinatario_id || '').trim()
        const isRelatedToFamily =
          myCandidateIds.has(remId) ||
          myCandidateIds.has(remClean) ||
          (destId ? myCandidateIds.has(destId) : false)
        if (!isRelatedToFamily) return
      }

      console.log('⚡ [Realtime] Nova resposta/conversa em comunicado:', payload.eventType, payload.new?.comunicado_id);
      if (payload.eventType === 'DELETE' && payload.old?.comunicado_id && payload.old?.id) {
        removeCachedMessage(payload.old.comunicado_id, payload.old.id);
      }
      queryClient.invalidateQueries({ queryKey: ['agenda', 'comunicados'], refetchType: 'active' });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'));
        window.dispatchEvent(new CustomEvent('agenda-digital:conversas-updated', { detail: payload }));
      }
    })

    // ── CALENDÁRIO ───────────────────────────────────────────────────────
    createBinding('eventos_agenda', { event: '*', schema: 'public', table: 'eventos_agenda' }, payload => {
      const { eventType, old, new: newRow } = payload
      const row = eventType === 'DELETE' ? old : newRow

      const merged = { ...row, ...(row.dados || {}), turmas: row.turmas }
      const match = evaluateEventTarget(merged, { strictStaffTargets: true, onlyLatestStudentClass: true })
      const exclusiveTarget = getEventExclusiveUser(merged)
      const allowExclusiveCreatorSync = Boolean(
        exclusiveTarget && canUserViewExclusiveEvent(merged, currentUserRef.current, { allowCreator: true })
      )

      const alvoTurmas = Array.isArray(merged.turmas) ? merged.turmas : [merged.turmas].filter(Boolean)
      const alvoTurmasIds = Array.isArray(merged.turmasIds) ? merged.turmasIds : [merged.turmasIds].filter(Boolean)
      const alvoGrupos = Array.isArray(merged.grupos) ? merged.grupos : [merged.grupos].filter(Boolean)
      const alvoAlunos = Array.isArray(merged.alunosIds) ? merged.alunosIds : [merged.alunosIds].filter(Boolean)
      const alvoFuncs = Array.isArray(merged.funcionariosIds) ? merged.funcionariosIds : [merged.funcionariosIds].filter(Boolean)
      const destino = String(merged.destino || '').toLowerCase().trim()

      const hasAnyTarget = Boolean(exclusiveTarget) || alvoTurmas.length > 0 || alvoTurmasIds.length > 0 || alvoGrupos.length > 0 || alvoAlunos.length > 0 || alvoFuncs.length > 0 || destino === 'todos' || destino === 'interno' || destino === 'funcionarios'

      if (eventType === 'DELETE' || match.isTarget || allowExclusiveCreatorSync || (!exclusiveTarget && (!hasAnyTarget || !isFamilyRef.current))) {
        window.dispatchEvent(new CustomEvent(`ad:eventos_agenda-${eventType.toLowerCase()}`, { detail: payload }))
        queryClient.invalidateQueries({ queryKey: ['agenda', 'calendario'] })
      }

      if (eventType === 'INSERT' && match.isTarget) {
        window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
        
        const currentAlunoId = alunoIdRef.current
        const currentMeusAlunos = meusAlunosRef.current
        const drawerLink = match.profileTarget === 'colaborador'
          ? `/agenda-digital/colaborador/calendario`
          : `/agenda-digital/${match.targetAlunoId || currentAlunoId || (currentMeusAlunos[0]?.id)}/calendario`

        addNotification({
          id: row.id,
          type: 'evento',
          title: (hasDualAccessRef.current && match.profileTarget === 'colaborador' ? '[Institucional] ' : '') + (row.titulo || 'Novo Evento'),
          createdAt: row.created_at || new Date().toISOString(),
          read: false,
          link: drawerLink,
        })

        showInAppToast({
          type: 'calendario',
          id: row.id,
          title: row.titulo || 'Novo Evento',
          conteudo: row.descricao || row.local || '',
          match,
        })
      }
    })

    // ── MOMENTOS ─────────────────────────────────────────────────────────
    createBinding('momentos', { event: '*', schema: 'public', table: 'momentos' }, payload => {
      const { eventType, old, new: newRow } = payload
      const row = eventType === 'DELETE' ? old : newRow
      const merged = { ...row, ...(row.dados || {}) }

      const match = evaluateEventTarget(merged)
      
      const alvoTurmas = ensureStringArray(merged.turmas || merged.targetClasses)
      const alvoTurmasIds = ensureStringArray(merged.turmasIds || merged.targetClassesIds)
      const alvoGrupos = ensureStringArray(merged.grupos || merged.targetGroups)
      const alvoAlunos = ensureStringArray(merged.alunosIds || merged.targetAlunos)
      const alvoFuncs = ensureStringArray(merged.funcionariosIds || merged.colaboradoresIds)
      const destino = String(merged.destino || '').toLowerCase().trim()
      
      const hasAnyTarget = alvoTurmas.length > 0 || alvoTurmasIds.length > 0 || alvoGrupos.length > 0 || alvoAlunos.length > 0 || alvoFuncs.length > 0 || destino === 'todos' || destino === 'interno' || destino === 'funcionarios'

      if (eventType === 'DELETE' || match.isTarget || !hasAnyTarget || !isFamilyRef.current) {
        window.dispatchEvent(new CustomEvent(`ad:momentos-${eventType.toLowerCase()}`, { detail: { ...payload, new: merged } }))
        queryClient.invalidateQueries({ queryKey: ['agenda', 'momentos'] })
      }

      if (eventType === 'INSERT' && match.isTarget) {
        window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
        
        const currentAlunoId = alunoIdRef.current
        const currentMeusAlunos = meusAlunosRef.current
        const drawerLink = match.profileTarget === 'colaborador'
          ? `/agenda-digital/colaborador/momentos`
          : `/agenda-digital/${match.targetAlunoId || currentAlunoId || (currentMeusAlunos[0]?.id)}/momentos`

        addNotification({
          id: merged.id,
          type: 'momento',
          title: (hasDualAccessRef.current && match.profileTarget === 'colaborador' ? '[Institucional] ' : '') + (merged.titulo || 'Novo Momento'),
          createdAt: merged.created_at || new Date().toISOString(),
          read: false,
          link: drawerLink,
        })

        showInAppToast({
          type: 'momento',
          id: merged.id,
          title: merged.titulo || 'Novo Momento',
          conteudo: merged.legenda || merged.descricao || '',
          match,
        })
      }

      if (eventType === 'UPDATE' && merged) {
        // Verificar se o usuário logado é o autor do momento
        const rawAuthorId = String(
          merged.authorId ||
          merged.autorId ||
          merged.autor_id ||
          merged.author_id ||
          merged.criadoPorId ||
          merged.colaborador_id ||
          row.autor_id ||
          row.colaborador_id ||
          ''
        ).trim().toLowerCase()

        const momAuthorName = String(
          merged.author ||
          merged.autor ||
          merged.authorName ||
          merged.autor_nome ||
          ''
        ).trim().toLowerCase()

        const currentStaffIds = myCandidateStaffIdsRef.current
        const currentUserId = String(currentUserRef.current?.id || '').trim().toLowerCase()
        const currentUserName = String(
          currentUserRef.current?.nome ||
          (currentUserRef.current as any)?.name ||
          (currentUserRef.current as any)?.user_metadata?.nome ||
          ''
        ).trim().toLowerCase()

        const isAuthor = Boolean(
          (rawAuthorId && (
            currentStaffIds.includes(rawAuthorId) ||
            currentStaffIds.includes(rawAuthorId.replace(/^f_?/, '')) ||
            currentUserId === rawAuthorId
          )) ||
          (momAuthorName && currentUserName && (
            momAuthorName === currentUserName ||
            norm(momAuthorName) === norm(currentUserName)
          ))
        )

        if (isAuthor) {
          const oldDados = old?.dados || old || {}
          const hasOldData = Boolean(old && (old.dados || old.likes || old.curtidas || old.comments))

          const newLikes: string[] = ensureStringArray(merged.likes || merged.curtidas)
          const newComments: any[] = Array.isArray(merged.comments) ? merged.comments : []

          const momentId = String(merged.id || row.id)
          const cachedLikes = knownMomentLikesRef.current[momentId]
          const cachedComments = knownMomentCommentsRef.current[momentId]

          const previousLikes = hasOldData
            ? ensureStringArray(oldDados.likes || oldDados.curtidas)
            : (cachedLikes !== undefined ? cachedLikes : newLikes)

          const previousComments: any[] = hasOldData
            ? (Array.isArray(oldDados.comments) ? oldDados.comments : [])
            : (cachedComments !== undefined ? cachedComments : newComments)

          const addedLikes = newLikes.filter(name => !previousLikes.includes(name))
          const addedComments = newComments.filter(nc => !previousComments.some(oc => String(oc.id) === String(nc.id)))

          knownMomentLikesRef.current[momentId] = newLikes
          knownMomentCommentsRef.current[momentId] = newComments
          const likeKeys = Object.keys(knownMomentLikesRef.current)
          if (likeKeys.length > 80) {
            delete knownMomentLikesRef.current[likeKeys[0]]
            delete knownMomentCommentsRef.current[likeKeys[0]]
          }

          if (addedLikes.length > 0) {
            addedLikes.forEach(likerName => {
              const cleanLiker = String(likerName || '').trim()
              const isSelf = cleanLiker.toLowerCase() === currentUserName.toLowerCase() || (norm(cleanLiker) !== '' && norm(cleanLiker) === norm(currentUserName))
              if (!isSelf) {
                window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
                addNotification({
                  id: `like-${momentId}-${cleanLiker}-${Date.now()}`,
                  type: 'momento',
                  title: `❤️ ${cleanLiker} curtiu sua publicação`,
                  description: merged.legenda || merged.descricao || merged.titulo || 'Publicação na galeria de momentos',
                  createdAt: new Date().toISOString(),
                  read: false,
                  link: `/agenda-digital/colaborador/momentos?id=${momentId}`,
                })
              }
            })
          }

          if (addedComments.length > 0) {
            addedComments.forEach(comment => {
              const commenterName = String(comment.author || 'Alguém').trim()
              const commenterId = String(comment.authorId || '').trim().toLowerCase()
              const isSelf = (commenterId && commenterId === currentUserId) ||
                commenterName.toLowerCase() === currentUserName.toLowerCase() ||
                (norm(commenterName) !== '' && norm(commenterName) === norm(currentUserName))

              if (!isSelf) {
                window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
                addNotification({
                  id: `comment-${momentId}-${comment.id || Date.now()}`,
                  type: 'momento',
                  title: `💬 ${commenterName} comentou na sua publicação`,
                  description: comment.text || 'Novo comentário',
                  createdAt: new Date().toISOString(),
                  read: false,
                  link: `/agenda-digital/colaborador/momentos?id=${momentId}`,
                })
              }
            })
          }
        }
      }
    })

    // ── OCORRÊNCIAS ──────────────────────────────────────────────────────
    createBinding('ocorrencias', { event: '*', schema: 'public', table: 'ocorrencias' }, payload => {
      const { eventType, old, new: newRow } = payload
      const row = eventType === 'DELETE' ? old : newRow
      const rowAlunoId = String(row.aluno_id || row.dados?.aluno_id || row.dados?.alunoId || '')

      const currentMeusAlunos = meusAlunosRef.current
      const currentAlunoId = alunoIdRef.current
      const currentAlunoObj = alunoObjRef.current
      const currentIsFamily = isFamilyRef.current

      const matchingStudent = currentMeusAlunos.find(s => String(s.id) === rowAlunoId) || (currentAlunoId === rowAlunoId ? currentAlunoObj : null)
      const isForAluno = eventType === 'DELETE' || !!matchingStudent || rowAlunoId === String(currentAlunoId) || !currentIsFamily

      if (isForAluno) {
        window.dispatchEvent(new CustomEvent(`ad:ocorrencias-${eventType.toLowerCase()}`, { detail: payload }))
        queryClient.invalidateQueries({ queryKey: ['agenda', 'ocorrencias'] })

        if (eventType === 'INSERT') {
          window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
          const targetSlug = matchingStudent?.id || currentAlunoId || (currentMeusAlunos[0]?.id)
          const match: EventMatchResult = {
            isTarget: true,
            profileTarget: 'familia',
            targetAlunoId: targetSlug,
            targetAlunoNome: matchingStudent?.nome
          }

          addNotification({
            id: row.id,
            type: 'ocorrencia',
            title: `Nova ocorrência: ${row.tipo || row.dados?.tipo || 'Aviso'}`,
            createdAt: row.created_at || new Date().toISOString(),
            read: false,
            link: `/agenda-digital/${targetSlug}/ocorrencias`,
          })

          showInAppToast({
            type: 'ocorrencia',
            id: row.id,
            title: `Nova ocorrência: ${row.tipo || row.dados?.tipo || 'Aviso'}`,
            conteudo: row.descricao || row.motivo || '',
            match,
          })
        }
      }
    })

    // ── BOLETINS (NOTAS) ─────────────────────────────────────────────────
    createBinding('boletins', { event: '*', schema: 'public', table: 'boletins' }, payload => {
      const { eventType, old, new: newRow } = payload
      const row = eventType === 'DELETE' ? old : newRow
      const rowAlunoId = String(row.aluno_id || '')
      const rowAlunoSemZero = rowAlunoId.replace(/^0+/, '')

      const currentMeusAlunos = meusAlunosRef.current
      const currentAlunoId = alunoIdRef.current
      const currentAlunoObj = alunoObjRef.current
      const currentIsFamily = isFamilyRef.current

      const matchingStudent = currentMeusAlunos.find(s => String(s.id) === rowAlunoId || String(s.id).replace(/^0+/, '') === rowAlunoSemZero) || (currentAlunoId === rowAlunoId ? currentAlunoObj : null)
      const isForAluno = eventType === 'DELETE' || !!matchingStudent || rowAlunoId === String(currentAlunoId) || !currentIsFamily

      if (isForAluno) {
        window.dispatchEvent(new CustomEvent(`ad:boletins-${eventType.toLowerCase()}`, { detail: payload }))
        queryClient.invalidateQueries({ queryKey: ['agenda', 'boletins'] })

        if (eventType === 'INSERT') {
          window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
          const targetSlug = matchingStudent?.id || currentAlunoId || (currentMeusAlunos[0]?.id)
          const match: EventMatchResult = {
            isTarget: true,
            profileTarget: 'familia',
            targetAlunoId: targetSlug,
            targetAlunoNome: matchingStudent?.nome
          }

          addNotification({
            id: row.id,
            type: 'nota',
            title: 'Boletim de notas atualizado',
            createdAt: row.created_at || new Date().toISOString(),
            read: false,
            link: `/agenda-digital/${targetSlug}/notas`,
          })

          showInAppToast({
            type: 'nota',
            id: row.id,
            title: 'Boletim de notas atualizado',
            conteudo: 'Novas avaliações foram publicadas no boletim.',
            match,
          })
        }
      }
    })

    // ── FREQUÊNCIAS ──────────────────────────────────────────────────────
    createBinding('frequencias', { event: '*', schema: 'public', table: 'frequencias' }, payload => {
      const { eventType, old, new: newRow } = payload
      const row = eventType === 'DELETE' ? old : newRow
      const rowAlunoId = String(row?.aluno_id || row?.dados?.aluno_id || '').trim()
      const cleanId = (val: any) => String(val || '').trim().replace(/^0+/, '')
      const rowAlunoClean = cleanId(rowAlunoId)

      const currentMeusAlunos = meusAlunosRef.current
      const currentAlunoId = alunoIdRef.current
      const currentAlunoObj = alunoObjRef.current
      const currentIsFamily = isFamilyRef.current
      const currentIsColaboradorAccess = isColaboradorAccessRef.current
      const currentIsMasterAdmin = isMasterAdminRef.current

      const matchingStudent =
        currentMeusAlunos.find(s => {
          const sId = String(s?.id || '').trim()
          const sMat = String(s?.matricula || '').trim()
          return (
            sId === rowAlunoId ||
            (rowAlunoClean && cleanId(sId) === rowAlunoClean) ||
            (sMat && (sMat === rowAlunoId || (rowAlunoClean && cleanId(sMat) === rowAlunoClean)))
          )
        }) ||
        (currentAlunoId && (
          String(currentAlunoId).trim() === rowAlunoId ||
          (rowAlunoClean && cleanId(currentAlunoId) === rowAlunoClean) ||
          (currentAlunoObj?.id && String(currentAlunoObj.id).trim() === rowAlunoId) ||
          (currentAlunoObj?.matricula && String(currentAlunoObj.matricula).trim() === rowAlunoId)
        )
          ? (currentAlunoObj || { id: currentAlunoId, nome: 'Aluno' })
          : null)

      // Se for perfil família puro e o registro de frequência for de outro aluno, ignora antes de invalidar queries
      if (!currentIsColaboradorAccess && !currentIsMasterAdmin && currentIsFamily && !matchingStudent) {
        return
      }

      // Invalidação imediata para manter calendário, entradas da catraca e saídas sincronizados em tempo real
      window.dispatchEvent(new CustomEvent(`ad:frequencias-${eventType.toLowerCase()}`, { detail: payload }))
      queryClient.invalidateQueries({ queryKey: ['agenda', 'frequencias'] })
      queryClient.invalidateQueries({ queryKey: ['frequencias-aluno'] })
      queryClient.invalidateQueries({ queryKey: ['portaria-eventos-aluno'] })
      queryClient.invalidateQueries({ queryKey: ['saida-calls-aluno'] })

      // Banners e notificações de presença NÃO devem aparecer para perfil acesso colaboradores,
      // apenas para o Administrador Master (ou família para seus próprios dependentes).
      if (currentIsColaboradorAccess) {
        return
      }

      // Se não for Administrador Master, só exibe se for perfil família e para seu próprio aluno
      if (!currentIsMasterAdmin) {
        if (!currentIsFamily || !matchingStudent) {
          return
        }
      }

      if (eventType === 'INSERT' || eventType === 'UPDATE') {
        if (isRegistroApenasSaida(row)) {
          return
        }
        window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
        const targetSlug = matchingStudent?.id || rowAlunoId || currentAlunoId || (currentMeusAlunos[0]?.id)
        const match: EventMatchResult = {
          isTarget: true,
          profileTarget: currentIsMasterAdmin ? 'colaborador' : 'familia',
          targetAlunoId: targetSlug,
          targetAlunoNome: matchingStudent?.nome
        }

        const isPresenca = row.presente !== false && !row.justificativa && !row.dados?.justificativa
        const isJustificada = Boolean(
          (row.justificativa && String(row.justificativa).trim().length > 0) ||
          (row.dados?.justificativa && String(row.dados.justificativa).trim().length > 0)
        )

        const ultimaSaida = row.dados?.ultimaSaida || row.dados?.saidaHorario
        const ultimaEntrada = row.dados?.ultimaEntrada || row.dados?.horaEntrada

        let title = 'Presença confirmada'
        let conteudo = ultimaEntrada
          ? `Entrada registrada às ${ultimaEntrada}.`
          : 'Registro de frequência atualizado.'

        if (eventType === 'UPDATE' && ultimaSaida && old?.dados?.ultimaSaida !== ultimaSaida) {
          title = `Saída confirmada (${ultimaSaida})`
          conteudo = 'Saída registrada na portaria.'
        } else if (eventType === 'UPDATE' && ultimaEntrada && old?.dados?.ultimaEntrada !== ultimaEntrada) {
          title = `Entrada confirmada (${ultimaEntrada})`
          conteudo = 'Nova entrada registrada na portaria.'
        } else if (isJustificada) {
          title = 'Falta justificada'
          conteudo = (row.justificativa || row.dados?.justificativa)
            ? `Justificativa: ${row.justificativa || row.dados?.justificativa}`
            : 'Registro de frequência atualizado.'
        } else if (!isPresenca) {
          title = 'Nova falta registrada'
          conteudo = 'Registro de frequência atualizado.'
        }

        const notifId = eventType === 'INSERT'
          ? String(row.id)
          : `${row.id}-${ultimaSaida || ultimaEntrada || row.updated_at || Date.now()}`

        addNotification({
          id: notifId,
          type: 'frequencia',
          title,
          createdAt: row.updated_at || row.created_at || new Date().toISOString(),
          read: false,
          link: `/agenda-digital/${targetSlug}/frequencia`,
        })

        showInAppToast({
          type: 'frequencia',
          id: String(row.id),
          title,
          conteudo,
          match,
        })
      }
    })

    // ── SAÍDA DE ALUNOS / PORTARIA ───────────────────────────────────────
    // Escuta eventos de saida_calls já recebidos pelo SaidaProvider (montado no AgendaDigitalLayout),
    // evitando abrir uma 2ª inscrição postgres_changes redundante para saida_calls no mesmo cliente.
    const handleSaidaCallsFromProvider = (e: Event) => {
      const payload = (e as CustomEvent).detail
      if (!payload) return
      const { eventType, old, new: newRow } = payload
      const row = eventType === 'DELETE' ? old : newRow
      const dados = row?.dados || row || {}
      const callStudentId = String(dados.studentId || row?.aluno_id || '').trim()
      const cleanId = (val: any) => String(val || '').trim().replace(/^0+/, '')
      const callStudentClean = cleanId(callStudentId)

      const currentMeusAlunos = meusAlunosRef.current
      const currentAlunoId = alunoIdRef.current
      const currentAlunoObj = alunoObjRef.current
      const currentIsFamily = isFamilyRef.current
      const currentIsColaboradorAccess = isColaboradorAccessRef.current
      const currentIsMasterAdmin = isMasterAdminRef.current

      const matchingStudent =
        currentMeusAlunos.find(s => {
          const sId = String(s?.id || '').trim()
          const sMat = String(s?.matricula || '').trim()
          return (
            sId === callStudentId ||
            (callStudentClean && cleanId(sId) === callStudentClean) ||
            (sMat && (sMat === callStudentId || (callStudentClean && cleanId(sMat) === callStudentClean)))
          )
        }) ||
        (currentAlunoId && (
          String(currentAlunoId).trim() === callStudentId ||
          (callStudentClean && cleanId(currentAlunoId) === callStudentClean) ||
          (currentAlunoObj?.id && String(currentAlunoObj.id).trim() === callStudentId) ||
          (currentAlunoObj?.matricula && String(currentAlunoObj.matricula).trim() === callStudentId)
        )
          ? (currentAlunoObj || { id: currentAlunoId, nome: 'Aluno' })
          : null)

      window.dispatchEvent(new CustomEvent(`ad:saida_calls-${eventType.toLowerCase()}`, { detail: payload }))
      queryClient.invalidateQueries({ queryKey: ['saida-calls-colaborador'] })
      queryClient.invalidateQueries({ queryKey: ['agenda', 'saida'] })

      if (!currentIsFamily || currentIsColaboradorAccess || currentIsMasterAdmin || matchingStudent || !callStudentId) {
        queryClient.invalidateQueries({ queryKey: ['saida-calls-aluno'] })
        queryClient.invalidateQueries({ queryKey: ['frequencias-aluno'] })
        queryClient.invalidateQueries({ queryKey: ['portaria-eventos-aluno'] })
      }

      if (
        (eventType === 'INSERT' || eventType === 'UPDATE') &&
        String(dados.status || '').toLowerCase() === 'confirmed' &&
        !currentIsColaboradorAccess &&
        (currentIsMasterAdmin || (currentIsFamily && matchingStudent))
      ) {
        const oldStatus = String(old?.dados?.status || old?.status || '').toLowerCase()
        if (eventType === 'INSERT' || oldStatus !== 'confirmed') {
          window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
          const targetSlug = matchingStudent?.id || callStudentId || currentAlunoId || (currentMeusAlunos[0]?.id)
          const horaSaida = dados.horaSaida || ''
          addNotification({
            id: `saida-${row?.id || Date.now()}`,
            type: 'frequencia',
            title: horaSaida ? `Saída confirmada (${horaSaida})` : 'Saída confirmada na portaria',
            createdAt: dados.confirmedAt || row?.created_at || new Date().toISOString(),
            read: false,
            link: `/agenda-digital/${targetSlug}/frequencia`,
          })
        }
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('saida_calls:postgres_change', handleSaidaCallsFromProvider)
    }

    // Inicia subscrição com pequeno debounce (180ms) para evitar abertura/fechamento
    // imediato durante dupla montagem do React StrictMode ou redirecionamentos rápidos
    initTimer = setTimeout(() => {
      initTimer = null
      if (isMounted) subscribeMainChannel()
    }, defer ? 1200 : 180)

    return () => {
      isMounted = false
      if (initTimer) {
        clearTimeout(initTimer)
        initTimer = null
      }
      if (retryTimer) {
        clearTimeout(retryTimer)
        retryTimer = null
      }
      if (mainChannel) {
        const ch = mainChannel
        mainChannel = null
        destroyChannelCleanly(ch)
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('saida_calls:postgres_change', handleSaidaCallsFromProvider)
        document.removeEventListener('visibilitychange', handleVisibilityChange)
        window.removeEventListener('focus', handleAppResume)
        window.removeEventListener('online', handleAppResume)
        window.removeEventListener('edu:network-reconnected', handleAppResume)
        window.removeEventListener('edu:auth-recovered', handleAppResume)
      }
      if (capListenerHandle && typeof capListenerHandle.remove === 'function') {
        capListenerHandle.remove()
      }
    }
  }, [currentUser?.id, hydrated])

  return (
    <>
      <PushPermissionBanner />
      {children}
    </>
  )
}

/**
 * Mapeia o tipo de push para a rota correta da agenda.
 * Usado no deep link ao clicar na notificação.
 */
function typeToRoute(type: string): string {
  const map: Record<string, string> = {
    comunicados: 'comunicados',
    momentos:    'momentos',
    calendario:  'calendario',
    frequencia:  'frequencia',
    ocorrencias: 'ocorrencias',
    notas:       'notas',
    cobrancas:   'financeiro',
    saida:       'portaria', // ← deep link de saída/portaria
  }
  return map[type] || ''
}
