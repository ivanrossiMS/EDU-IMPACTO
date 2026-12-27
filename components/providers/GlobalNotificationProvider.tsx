'use client'

/**
 * GlobalNotificationProvider.tsx
 *
 * Provedor central e global de notificações push (OneSignal) e deep linking.
 * Roda na raiz do aplicativo (app/layout.tsx), garantindo que:
 * 1. O NotificationService seja inicializado de forma controlada e segura.
 * 2. NENHUMA chamada a requestPermission(true) ocorra no startup (eliminando o popup indevido em inglês).
 * 3. Cliques em notificações push sejam capturados em cold start (app fechado)
 *    ou resume (em segundo plano), em qualquer rota.
 * 4. O usuário seja redirecionado diretamente para o item da Agenda Digital
 *    (comunicado, momentos ou calendário), contornando a tela de escolha de módulos.
 * 5. O usuário autenticado seja sincronizado com tags e external_id no OneSignal.
 * 6. Exiba o modal controlado em português caso as notificações estejam efetivamente negadas.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { useApp } from '@/lib/context'
import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import { notificationService } from '@/lib/notifications/notificationService'
import { triggerHaptic } from '@/lib/utils/haptics'
import { notifyPlayHudRefresh } from '@/lib/impacto-play/hudEvents'
import { X } from 'lucide-react'
import { useBroadcastRealtime } from '@/lib/hooks/useBroadcastRealtime'
import { supabase } from '@/lib/supabase'

export const PENDING_PUSH_ROUTE_KEY = 'edu_pending_push_route'

declare global {
  interface Window {
    OneSignalDeferred?: any[]
    OneSignal?: any
    __OS_GLOBAL_INIT__?: boolean
    __OS_GLOBAL_USER_ID__?: string
    __OS_NATIVE_READY__?: boolean
  }
}

/**
 * Mapeia o tipo de notificação para a rota correspondente.
 */
function mapTypeToRoute(type?: string): string {
  if (!type) return ''
  const t = String(type).toLowerCase().trim()
  const map: Record<string, string> = {
    comunicados: 'comunicados',
    comunicado: 'comunicados',
    chat: 'comunicados',
    conversa: 'comunicados',
    conversas: 'comunicados',
    momentos: 'momentos',
    momento: 'momentos',
    calendario: 'calendario',
    evento: 'calendario',
    eventos: 'calendario',
    frequencia: 'frequencia',
    ocorrencias: 'ocorrencias',
    ocorrencia: 'ocorrencias',
    notas: 'notas',
    nota: 'notas',
    cobrancas: 'financeiro',
    saida: 'portaria',
    'impacto-play': 'impacto-play',
    impacto_play: 'impacto-play',
  }
  return map[t] || t
}

/**
 * Extrai e normaliza a rota interna a partir do payload da notificação,
 * garantindo que rotas genéricas de alunos sejam reescritas com o ID do aluno.
 */
export function resolveDestinationFromPayload(data: any, currentUser?: any): string {
  if (!data) return ''

  const rawPerfil = (currentUser?.perfil || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const rawCargo = (currentUser?.cargo || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const isFamilyUser = rawPerfil === 'familia' || rawPerfil === 'responsavel' || rawPerfil === 'aluno' || rawCargo === 'responsavel' || rawCargo === 'aluno'

  const isExplicitFamily =
    data.perfil_destino === 'familiar' ||
    data.perfil_destino === 'familia' ||
    data.context === 'familia' ||
    Boolean(data.aluno_id || data.metadata?.aluno_id || data.student_id || data.targetAlunoId)

  const isColab =
    data.perfil_destino === 'colaborador' ||
    data.context === 'colaborador' ||
    data.isColab === true ||
    (!isExplicitFamily && !isFamilyUser && Boolean(currentUser?.perfil || currentUser?.cargo))

  const candidateAlunoId =
    data.aluno_id ||
    data.metadata?.aluno_id ||
    data.student_id ||
    data.targetAlunoId ||
    (!isColab ? currentUser?.aluno_id : '')

  const rawItemId =
    data.item_id ||
    data.metadata?.item_id ||
    data.id ||
    data.comunicado_id ||
    data.momento_id ||
    data.ocorrencia_id ||
    data.nota_id

  // 1. Se veio route, targetUrl ou url direta (ou botão de ação)
  const actionUrl =
    data.actionId && data.actionUrls && typeof data.actionUrls === 'object'
      ? data.actionUrls[data.actionId]
      : null
  const directUrl = actionUrl || data.route || data.targetUrl || data.target_url || data.url || data.launchURL
  if (directUrl && typeof directUrl === 'string') {
    let cleanUrl = directUrl.trim()
    try {
      if (cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://')) {
        const parsed = new URL(cleanUrl)
        cleanUrl = parsed.pathname + parsed.search
      } else if (cleanUrl.includes('://')) {
        // Schemes customizados (ex: impactoedu://agenda-digital/...)
        cleanUrl = '/' + cleanUrl.replace(/^[a-zA-Z0-9._-]+:\/*/, '')
      }
    } catch {}

    if (!cleanUrl.startsWith('/')) {
      cleanUrl = '/' + cleanUrl
    }

    if (cleanUrl.startsWith('/impacto-play') || data.modulo === 'impacto-play') {
      if (data.origem === 'modulo' && !cleanUrl.includes('origem=modulo')) {
        cleanUrl += (cleanUrl.includes('?') ? '&' : '?') + 'origem=modulo'
      } else if (
        !isColab &&
        candidateAlunoId &&
        !cleanUrl.includes('alunoId=') &&
        !cleanUrl.includes('origem=modulo')
      ) {
        cleanUrl += (cleanUrl.includes('?') ? '&' : '?') + `alunoId=${encodeURIComponent(String(candidateAlunoId))}`
      }
      return cleanUrl
    }

    // Regra mandatória: Nunca abrir a página /chat; sempre direciona para /comunicados
    cleanUrl = cleanUrl.replace(/\/chat(\?|$)/, '/comunicados$1')

    // Se a URL direta for genérica sem aluno_id (ex: /agenda-digital/frequencia, /agenda-digital/comunicados)
    // e tivermos candidateAlunoId (e não for colaborador), REESCREVE diretamente para a rota do aluno!
    const genericMatch = cleanUrl.match(/^\/agenda-digital\/(comunicados|chat|momentos|calendario|frequencia|ocorrencias|notas|provas-online|financeiro|portaria)(\?.*)?$/)
    if (genericMatch && candidateAlunoId && !isColab) {
      const rawModuleName = genericMatch[1]
      const moduleName = rawModuleName === 'chat' ? 'comunicados' : rawModuleName
      const existingQuery = genericMatch[2] || ''
      cleanUrl = `/agenda-digital/${candidateAlunoId}/${moduleName}${existingQuery}`
    } else if (genericMatch && isColab) {
      const rawModuleName = genericMatch[1]
      const moduleName = rawModuleName === 'chat' ? 'comunicados' : rawModuleName
      const existingQuery = genericMatch[2] || ''
      cleanUrl = `/agenda-digital/colaborador/${moduleName}${existingQuery}`
    }

    // Se a rota for para selecionar-aluno mas tivermos o aluno do destinatário (e não for colaborador)
    if (cleanUrl.includes('/selecionar-aluno') && candidateAlunoId && !isColab) {
      const qIndex = cleanUrl.indexOf('?')
      const queryString = qIndex !== -1 ? cleanUrl.substring(qIndex + 1) : ''
      const sp = new URLSearchParams(queryString)
      const redirect = sp.get('redirect') || 'comunicados'
      sp.delete('redirect')
      const targetModule = redirect === 'chat' ? 'comunicados' : redirect
      const queryStr = sp.toString() ? `?${sp.toString()}` : ''
      cleanUrl = `/agenda-digital/${candidateAlunoId}/${targetModule}${queryStr}`
    }

    if (rawItemId && !cleanUrl.includes('id=')) {
      cleanUrl += (cleanUrl.includes('?') ? '&' : '?') + `id=${encodeURIComponent(String(rawItemId))}`
    }
    return cleanUrl
  }

  // 2. Resolver por tipo / rota
  const rota = mapTypeToRoute(data.rota || data.type)
  if (!rota) return ''

  let destination = ''
  if (isColab) {
    destination = `/agenda-digital/colaborador/${rota}`
  } else {
    const slug = candidateAlunoId
    if (slug) {
      destination = `/agenda-digital/${slug}/${rota}`
    } else {
      destination = `/agenda-digital?redirect=${rota}`
    }
  }

  if (rawItemId && !destination.includes('id=')) {
    destination += (destination.includes('?') ? '&' : '?') + `id=${encodeURIComponent(String(rawItemId))}`
  }

  return destination
}

export interface ForegroundPushBanner {
  id: string
  title: string
  body: string
  data: any
  time?: string
  icon?: string
}

/**
 * Sintetiza um som nítido e harmônico de notificação em primeiro plano via Web Audio API.
 * Funciona de forma resiliente tanto na Web quanto dentro do WebView do Capacitor (iOS e Android).
 */
function playForegroundChime() {
  if (typeof window === 'undefined') return
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
    const t = ctx.currentTime
    // Sino harmônico elegante em 2 tons: E5 (659Hz) -> A5 (880Hz)
    const notes = [
      { freq: 659.25, time: 0, dur: 0.28 },
      { freq: 880.00, time: 0.12, dur: 0.45 },
    ]
    notes.forEach(({ freq, time, dur }) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t + time)
      gain.gain.setValueAtTime(0.001, t + time)
      gain.gain.exponentialRampToValueAtTime(0.28, t + time + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + time + dur)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t + time)
      osc.stop(t + time + dur + 0.05)
    })
    setTimeout(() => {
      ctx.close().catch(() => {})
    }, 1000)
  } catch (e) {
    console.warn('[GlobalPush] Não foi possível reproduzir som foreground:', e)
  }
}

export function GlobalNotificationProvider() {
  const router = useRouter()
  const pathname = usePathname()
  const { currentUser, hydrated, loadingPath } = useApp()
  const currentUserRef = useRef(currentUser)
  const hydratedRef = useRef(hydrated)
  const wasLoggedInRef = useRef(false)
  const lastNavigatedDestRef = useRef<{ url: string; timestamp: number } | null>(null)

  // ── Estado dos Banners Flutuantes de Notificação Push em Primeiro Plano (In-App Push Empilhado) ──
  // Suporta múltiplos banners simultâneos (ex: responsável com 2 ou 3 alunos recebendo comunicado da escola)
  const [activeBanners, setActiveBanners] = useState<ForegroundPushBanner[]>([])
  const [dismissingIds, setDismissingIds] = useState<Record<string, boolean>>({})
  const dismissTimersRef = useRef<Map<string, NodeJS.Timeout>>(new Map())
  const recentProcessedIdsRef = useRef<Map<string, number>>(new Map())
  const touchStartYRef = useRef<number | null>(null)

  const dismissBanner = useCallback((bannerId?: string) => {
    if (!bannerId) {
      dismissTimersRef.current.forEach(t => clearTimeout(t))
      dismissTimersRef.current.clear()
      setActiveBanners([])
      setDismissingIds({})
      return
    }

    const existingTimer = dismissTimersRef.current.get(bannerId)
    if (existingTimer) {
      clearTimeout(existingTimer)
      dismissTimersRef.current.delete(bannerId)
    }

    setDismissingIds(prev => ({ ...prev, [bannerId]: true }))
    setTimeout(() => {
      setActiveBanners(prev => prev.filter(b => b.id !== bannerId))
      setDismissingIds(prev => {
        const next = { ...prev }
        delete next[bannerId]
        return next
      })
    }, 280)
  }, [])

  // Desativa qualquer banner de notificação imediatamente ao iniciar logout
  useEffect(() => {
    const handleLogoutStart = () => {
      dismissTimersRef.current.forEach(t => clearTimeout(t))
      dismissTimersRef.current.clear()
      setActiveBanners([])
      setDismissingIds({})
    }

    if (loadingPath === 'logout') {
      handleLogoutStart()
    }

    window.addEventListener('edu:logout-start', handleLogoutStart)
    return () => window.removeEventListener('edu:logout-start', handleLogoutStart)
  }, [loadingPath])

  const showForegroundPushBanner = useCallback((banner: ForegroundPushBanner) => {
    if (!banner || !banner.title) return
    if (loadingPath === 'logout') return

    const isImpactoPlayBanner =
      banner.data?.modulo === 'impacto-play' ||
      String(banner.data?.url || banner.data?.targetUrl || banner.data?.route || '').startsWith('/impacto-play')

    if (isImpactoPlayBanner) {
      notifyPlayHudRefresh()
      if (typeof window !== 'undefined') {
        const curPath = window.location.pathname || ''
        const inActiveTimedMatch =
          curPath.startsWith('/impacto-play/solo') ||
          /^\/impacto-play\/arena\/[^/]+$/.test(curPath) ||
          /^\/impacto-play\/duelos\/[^/]+$/.test(curPath)
        if (inActiveTimedMatch) {
          return
        }
      }
    }

    const now = Date.now()
    // Limpa IDs processados há mais de 15 segundos
    recentProcessedIdsRef.current.forEach((ts, key) => {
      if (now - ts > 15000) recentProcessedIdsRef.current.delete(key)
    })

    const studentPart = banner.data?.aluno_id || banner.data?.metadata?.aluno_id || ''
    const bannerId = banner.id
      ? (studentPart && !String(banner.id).includes(String(studentPart)) ? `${banner.id}_${studentPart}` : String(banner.id))
      : `${now}_${studentPart}_${Math.random().toString(36).substring(2, 7)}`

    if (recentProcessedIdsRef.current.has(bannerId)) return
    recentProcessedIdsRef.current.set(bannerId, now)

    const normalizedBanner: ForegroundPushBanner = {
      ...banner,
      id: bannerId,
    }

    // 1. Vibração háptica tátil no dispositivo móvel (iOS e Android via Capacitor Haptics)
    triggerHaptic('success').catch(() => {})

    // 2. Chime de notificação nítido via Web Audio API
    playForegroundChime()

    // 3. Empilhar banner flutuante (mantém até 4 simultâneos para múltiplos filhos sem sobrescrever)
    setDismissingIds(prev => {
      if (!prev[bannerId]) return prev
      const next = { ...prev }
      delete next[bannerId]
      return next
    })
    setActiveBanners(prev => {
      const filtered = prev.filter(b => b.id !== bannerId)
      return [normalizedBanner, ...filtered].slice(0, 4)
    })

    // 4. Agendar auto-dismiss individual após 7.5s
    const prevTimer = dismissTimersRef.current.get(bannerId)
    if (prevTimer) clearTimeout(prevTimer)
    const timer = setTimeout(() => {
      dismissBanner(bannerId)
    }, 7500)
    dismissTimersRef.current.set(bannerId, timer)
  }, [dismissBanner, loadingPath])

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0].clientY
  }

  const onTouchMove = (e: React.TouchEvent, bannerId?: string) => {
    if (touchStartYRef.current === null) return
    const currentY = e.touches[0].clientY
    if (touchStartYRef.current - currentY > 25) {
      touchStartYRef.current = null
      dismissBanner(bannerId)
    }
  }

  const onTouchEnd = () => {
    touchStartYRef.current = null
  }

  useEffect(() => {
    currentUserRef.current = currentUser
    if (currentUser?.id) {
      wasLoggedInRef.current = true
    }
  }, [currentUser])

  useEffect(() => {
    hydratedRef.current = hydrated
  }, [hydrated])

  // Limpa rota pendente APENAS quando o usuário efetivamente entra no módulo final de destino.
  // NUNCA limpa na tela intermediária de seleção de aluno (/agenda-digital/selecionar-aluno) ou na raiz (/agenda-digital).
  useEffect(() => {
    if (!pathname) return
    if (
      pathname === '/agenda-digital' ||
      pathname.includes('/selecionar-aluno') ||
      pathname.includes('/selecionar-perfil-admin')
    ) {
      return
    }

    if (
      pathname.includes('/comunicados') ||
      pathname.includes('/momentos') ||
      pathname.includes('/calendario') ||
      pathname.includes('/frequencia') ||
      pathname.includes('/ocorrencias') ||
      pathname.includes('/notas') ||
      pathname.includes('/financeiro') ||
      pathname.includes('/credimpacto') ||
      pathname.startsWith('/impacto-play')
    ) {
      if (typeof window !== 'undefined') {
        delete (window as any).__EDU_PENDING_PUSH_ROUTE__
      }
      try {
        localStorage.removeItem(PENDING_PUSH_ROUTE_KEY)
        if (Capacitor.isNativePlatform()) {
          Preferences.remove({ key: PENDING_PUSH_ROUTE_KEY }).catch(() => {})
        }
      } catch {}
    }
  }, [pathname])

  // ── Executar navegação para rota pendente assim que a sessão hidratar ──
  useEffect(() => {
    if (!hydrated || !currentUser) return

    const checkAndNavigatePendingRoute = async () => {
      let pendingRoute =
        (typeof window !== 'undefined' ? (window as any).__EDU_PENDING_PUSH_ROUTE__ : null) ||
        localStorage.getItem(PENDING_PUSH_ROUTE_KEY)

      if (!pendingRoute && Capacitor.isNativePlatform()) {
        try {
          const { value } = await Preferences.get({ key: PENDING_PUSH_ROUTE_KEY })
          if (value) pendingRoute = value
        } catch {}
      }

      if (pendingRoute && typeof pendingRoute === 'string') {
        let dest = pendingRoute.trim()
        try {
          if (dest.startsWith('http://') || dest.startsWith('https://')) {
            const parsed = new URL(dest)
            dest = parsed.pathname + parsed.search
          } else if (dest.includes('://')) {
            dest = '/' + dest.replace(/^[a-zA-Z0-9._-]+:\/*/, '')
          }
        } catch {}
        if (!dest.startsWith('/')) dest = '/' + dest

        // Limpeza imediata da rota pendente em memória e storage para que NUNCA execute em loop
        if (typeof window !== 'undefined') {
          delete (window as any).__EDU_PENDING_PUSH_ROUTE__
        }
        try {
          localStorage.removeItem(PENDING_PUSH_ROUTE_KEY)
          if (Capacitor.isNativePlatform()) {
            Preferences.remove({ key: PENDING_PUSH_ROUTE_KEY }).catch(() => {})
          }
        } catch {}

        const curPath = typeof window !== 'undefined' ? window.location.pathname : (pathname || '')
        const curFull = typeof window !== 'undefined' ? (window.location.pathname + window.location.search) : (pathname || '')

        // Se já estivermos exatamente no destino, não faz nada
        if (curFull === dest || curPath === dest || pathname === dest) {
          return
        }

        // Se o usuário estiver na tela de seleção de aluno e o destino for selecionar-aluno, não redireciona
        if (curPath.includes('/selecionar-aluno') && dest.includes('/selecionar-aluno')) {
          return
        }

        // Se estiver na tela de selecionar-perfil-admin e o destino for selecionar-perfil-admin
        if (curPath.includes('/selecionar-perfil-admin') && dest.includes('/selecionar-perfil-admin')) {
          return
        }

        // Prevenção de loop: não re-navegar para a mesma rota repetidamente dentro de 4 segundos
        const now = Date.now()
        if (
          lastNavigatedDestRef.current &&
          lastNavigatedDestRef.current.url === dest &&
          (now - lastNavigatedDestRef.current.timestamp) < 4000
        ) {
          console.warn(`[GlobalPush] Navegação repetida bloqueada por segurança contra loop: ${dest}`)
          return
        }
        lastNavigatedDestRef.current = { url: dest, timestamp: now }

        console.log(`🚀 [GlobalPush] Sessão hidratada! Navegando de forma segura para rota pendente: ${dest}`)

        if (dest.includes('id=')) {
          const comId = dest.split('id=')[1]?.split('&')[0]
          if (comId) {
            setTimeout(() => {
              try {
                window.dispatchEvent(
                  new CustomEvent('ad:open-comunicado', { detail: { id: decodeURIComponent(comId) } })
                )
              } catch {}
            }, 300)
          }
        }

        // Se for notificação de chat e tiver conversation_id na URL, disparar evento para abrir o modal de conversa
        if (dest.includes('conversation_id=')) {
          const convMatch = dest.match(/conversation_id=([0-9a-f-]+)/i)
          if (convMatch && convMatch[1]) {
            setTimeout(() => {
              try {
                window.dispatchEvent(
                  new CustomEvent('ad:open-chat', { detail: { conversationId: convMatch[1] } })
                )
              } catch {}
            }, 350)
          }
        }

        router.replace(dest)
      }
    }

    checkAndNavigatePendingRoute()
  }, [hydrated, currentUser?.id, pathname, router])

  // Função central para executar ou salvar a navegação de push
  const handlePushClick = (data: any) => {
    console.log('[GlobalPush] Notificação clicada com dados:', data)
    const destination = resolveDestinationFromPayload(data, currentUserRef.current)

    if (!destination) {
      console.warn('[GlobalPush] Não foi possível resolver a rota de destino da notificação:', data)
      return
    }

    console.log(`[GlobalPush] Destino resolvido → ${destination}`)

    // 1. Armazenar em memória global síncrona
    if (typeof window !== 'undefined') {
      ;(window as any).__EDU_PENDING_PUSH_ROUTE__ = destination
    }

    // 2. Salvar como rota pendente resiliente em localStorage e Preferences
    try {
      localStorage.setItem(PENDING_PUSH_ROUTE_KEY, destination)
      if (Capacitor.isNativePlatform()) {
        Preferences.set({ key: PENDING_PUSH_ROUTE_KEY, value: destination }).catch(() => {})
      }
    } catch {}

    // 3. Notificar listeners ativos na janela
    try {
      window.dispatchEvent(new CustomEvent('edu:navigate-push', { detail: { destination } }))
    } catch {}

    // 4. Se houver item_id de comunicado, dispara evento personalizado
    if (
      data.item_id &&
      (data.type === 'comunicados' || data.type === 'comunicado' || data.rota === 'comunicados')
    ) {
      try {
        window.dispatchEvent(
          new CustomEvent('ad:open-comunicado', { detail: { id: String(data.item_id) } })
        )
      } catch {}
    }

    // 5. Se for notificação de chat, dispara evento para o FloatingChat abrir instantaneamente
    let convId = data.conversation_id || data.metadata?.conversation_id
    if (!convId && (data.type === 'chat' || data.rota === 'comunicados')) {
      const raw = data.item_id || data.id
      if (typeof raw === 'string') {
        const uuidMatch = raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)
        if (uuidMatch) convId = uuidMatch[0]
      }
    }
    if (convId) {
      try {
        window.dispatchEvent(
          new CustomEvent('ad:open-chat', { detail: { conversationId: String(convId) } })
        )
      } catch {}
    }

    const user = currentUserRef.current
    const isHydrated = hydratedRef.current

    if (user) {
      console.log(`[GlobalPush] Usuário autenticado. Navegando para ${destination}`)
      if (typeof window !== 'undefined') {
        const curPath = window.location.pathname
        const curFull = window.location.pathname + window.location.search
        if (curFull === destination || curPath === destination) {
          return
        }
        if (curPath.includes('/selecionar-aluno') && destination.includes('/selecionar-aluno')) {
          return
        }
      }
      router.replace(destination)
    } else if (isHydrated) {
      console.log(`[GlobalPush] Usuário não logado. Redirecionando para login com redirect pendente.`)
      if (typeof window !== 'undefined') {
        window.location.href = `/login?redirect=${encodeURIComponent(destination)}`
        return
      }
      router.replace(`/login?redirect=${encodeURIComponent(destination)}`)
    } else {
      console.log(`[GlobalPush] App hidratando sessão no cold start. Rota salva: ${destination}`)
    }
  }

  const showForegroundPushBannerRef = useRef(showForegroundPushBanner)
  useEffect(() => {
    showForegroundPushBannerRef.current = showForegroundPushBanner
  }, [showForegroundPushBanner])

  // 1. Inicialização segura via NotificationService e listeners de clique IMEDIATOS
  useEffect(() => {
    if (typeof window === 'undefined') return

    const isNative = Capacitor.isNativePlatform()

    if (isNative) {
      // REGISTRO IMEDIATO: não espera o initialize assíncrono para plugar o listener de clique!
      // Isso garante que cold-start taps enfileirados pelo OneSignal nativo sejam recebidos instantaneamente.
      import('@onesignal/capacitor-plugin')
        .then(({ default: OneSignalNative }) => {
          OneSignalNative.Notifications.addEventListener('click', (event: any) => {
            const notif = event?.notification || {}
            const addData = notif.additionalData || {}
            const launchURL = notif.launchURL || event?.result?.url
            const data = {
              ...addData,
              actionId: event?.result?.actionId || event?.result?.action_id,
              launchURL,
              url: addData.url || addData.targetUrl || launchURL,
              targetUrl: addData.targetUrl || addData.url || launchURL,
            }
            handlePushClick(data)
          })

          OneSignalNative.Notifications.addEventListener('foregroundWillDisplay', (event: any) => {
            console.log('📱 [GlobalPush] Notificação recebida em foreground:', event)
            try {
              const notif = (typeof event?.getNotification === 'function' ? event.getNotification() : null) || event?.notification || event || {}
              const title = notif.title || 'Nova Notificação'
              const body = notif.body || ''
              const addData = notif.additionalData || {}
              const launchURL = notif.launchURL || addData.launchURL || addData.url || addData.targetUrl || ''
              const payloadData = {
                ...addData,
                launchURL,
                url: addData.url || addData.targetUrl || launchURL,
                targetUrl: addData.targetUrl || addData.url || launchURL,
              }

              showForegroundPushBannerRef.current({
                id: notif.notificationId || String(Date.now()),
                title,
                body,
                data: payloadData,
                time: 'Agora'
              })

              window.dispatchEvent(new CustomEvent('ad:push-foreground', { detail: event }))
            } catch (fgErr) {
              console.warn('[GlobalPush] Erro ao processar foreground notification:', fgErr)
            }
          })
        })
        .catch(err => {
          console.error('[GlobalPush] Erro ao registrar listeners de clique:', err)
        })

      // Listener para Deep Links via Capacitor App (esquemas customizados)
      import('@capacitor/app')
        .then(({ App }) => {
          App.addListener('appUrlOpen', (event: any) => {
            console.log('📱 [GlobalPush] appUrlOpen recebido:', event?.url)
            if (event?.url) {
              const raw = String(event.url).trim()
              const cleanPath = '/' + raw.replace(/^[a-zA-Z0-9._-]+:\/*/, '')
              if (cleanPath && cleanPath !== '/') {
                handlePushClick({ targetUrl: cleanPath })
              }
            }
          }).catch(() => {})
        })
        .catch(() => {})
    } else {
      // Web Push Click & Foreground Listener
      window.OneSignalDeferred = window.OneSignalDeferred || []
      window.OneSignalDeferred.push((OneSignal: any) => {
        if (typeof OneSignal?.Notifications?.addEventListener === 'function') {
          OneSignal.Notifications.addEventListener('click', (event: any) => {
            const data = {
              ...(event?.notification?.additionalData || {}),
              actionId: event?.result?.actionId || event?.result?.action_id,
              launchURL: event?.notification?.launchURL,
            }
            handlePushClick(data)
          })

          OneSignal.Notifications.addEventListener('foregroundWillDisplay', (event: any) => {
            console.log('🌐 [WebPush] Notificação recebida em foreground:', event)
            try {
              const notif = event?.notification || {}
              showForegroundPushBannerRef.current({
                id: notif.notificationId || String(Date.now()),
                title: notif.title || 'Nova Notificação',
                body: notif.body || '',
                data: {
                  ...(notif.additionalData || {}),
                  launchURL: notif.launchURL,
                },
                time: 'Agora'
              })
            } catch {}
          })
        }
      })
    }

    // Inicialização segura do serviço em segundo plano (sem solicitar permissões fora da Agenda Digital)
    notificationService.initialize().catch(err => {
      console.warn('[GlobalPush] Aviso na inicialização do serviço:', err)
    })
  }, [])

  // 2. Gerenciamento Global de Usuário no OneSignal via NotificationService
  useEffect(() => {
    if (typeof window === 'undefined') return

    // CRÍTICO: NUNCA deslogar ou sincronizar antes de a sessão estar completamente hidratada do armazenamento local!
    // Sem essa verificação, no startup currentUser é temporariamente null e disparava OneSignal.logout(),
    // desconectando o aparelho do usuário no OneSignal em todo início ou reinício do app.
    if (!hydrated) return

    if (currentUser?.id) {
      wasLoggedInRef.current = true
      // Sincroniza imediatamente sem debounce (a serialização interna do notificationService
      // já impede corridas, garantindo que navegações rápidas não cancelem a sincronização).
      notificationService.syncUser(currentUser).catch(err => {
        console.warn('[GlobalPush] Aviso na sincronização do usuário:', err)
      })

      // Se for dispositivo nativo (iOS/Android), solicita permissão de notificações se ainda não concedida
      if (Capacitor.isNativePlatform()) {
        notificationService.refresh().then(diag => {
          if (diag?.canRequest) {
            console.log('📱 [GlobalPush] Solicitando permissão de notificações nativas para usuário logado...')
            notificationService.requestNotificationPermission().catch(() => {})
          }
        }).catch(() => {})
      }

      // Retry de segurança após 3 segundos exclusivamente em ambiente nativo (iOS/Android)
      // para aguardar geração assíncrona do token APNs/FCM sem gerar chamadas duplicadas no Web SDK
      let retryTimer: ReturnType<typeof setTimeout> | null = null
      if (Capacitor.isNativePlatform()) {
        retryTimer = setTimeout(() => {
          notificationService.syncUser(currentUser).catch(() => {})
        }, 3000)
      }

      return () => {
        if (retryTimer) clearTimeout(retryTimer)
      }
    } else if (wasLoggedInRef.current) {
      // Apenas executa clearUser se o usuário estava anteriormente logado nesta sessão e deslogou.
      // Isso evita que visitantes ou usuários recém-abertos no /login fiquem limpando em loop.
      wasLoggedInRef.current = false
      notificationService.clearUser().catch(err => {
        console.warn('[GlobalPush] Aviso no logout do usuário:', err)
      })
    }
  }, [hydrated, currentUser?.id, currentUser?.perfil, currentUser?.cargo])

  // 3. Listener em tempo real para Notificações de Autorização Especial da Portaria
  // Escuta tanto via BroadcastChannel local quanto via Supabase Realtime (rede entre múltiplos aparelhos)
  const { on: onRealtime } = useBroadcastRealtime()
  const activeUserId = currentUser?.id ? String(currentUser.id) : ''
  useEffect(() => {
    if (typeof window === 'undefined' || !hydrated || !activeUserId) return

    const handleSpecialAuthPayload = (payload: any) => {
      try {
        const d = payload?.data || payload
        if (!d) return

        const user = currentUserRef.current
        if (!user) return

        const targetUserIds: string[] = Array.isArray(d.targetUserIds) ? d.targetUserIds : []
        const myId = String(user.id || '')
        const mySystemUserId = String(user.system_user_id || '')
        const myColabId = String(user.colaborador_id || '')

        const isRecipient =
          targetUserIds.length === 0 || // Se não filtrado, fallback
          targetUserIds.includes(myId) ||
          targetUserIds.includes(mySystemUserId) ||
          targetUserIds.includes(myColabId) ||
          (user.perfil && ['Admin', 'Administrador', 'Diretor', 'Diretor Geral'].includes(user.perfil))

        if (isRecipient) {
          const studentName = d.studentName || 'Aluno'
          const studentClass = d.studentClass ? ` (${d.studentClass})` : ''
          const authorizedPerson = d.guardianName || d.authorizedPerson || 'Pessoa autorizada'
          const targetTime = d.targetTime && d.targetTime !== 'Indefinido' ? ` às ${d.targetTime}` : ''

          showForegroundPushBannerRef.current({
            id: `spec_auth_banner_${d.id || Date.now()}`,
            title: d.isTest ? '🔔 Teste: Autorização Especial' : '📝 Nova Autorização Especial do Dia',
            body: `${studentName}${studentClass} liberado(a) para ${authorizedPerson}${targetTime}.`,
            data: {
              targetUrl: '/saida-alunos/chamadas',
              tipo: 'autorizacao_especial'
            },
            time: 'Agora'
          })
        }
      } catch (err) {
        console.warn('[GlobalPush] Erro ao processar SPECIAL_AUTH_NOTIFY:', err)
      }
    }

    // 3a. Listener local (mesma máquina / abas locais)
    const unsubLocal = onRealtime('SPECIAL_AUTH_NOTIFY', (payload: any) => {
      handleSpecialAuthPayload(payload?.data)
    })

    const handleCredImpactoPushPayload = (rawPayload: any) => {
      try {
        const d = rawPayload?.payload || rawPayload?.data || rawPayload
        if (!d || !d.title) return

        const user = currentUserRef.current
        if (!user) return

        const targetUserIds: string[] = Array.isArray(d.targetUserIds)
          ? d.targetUserIds.map((x: any) => String(x || '').trim())
          : []
        const myId = String(user.id || '').trim()
        const mySystemUserId = String(user.system_user_id || '').trim()
        const myColabId = String(user.colaborador_id || '').trim()
        const myEmail = String(user.email || '').toLowerCase().trim()
        const myCpf = String(user.cpf || '').replace(/\D/g, '')
        const targetCpf = String(d.targetColaboradorCpf || '').replace(/\D/g, '')
        const targetEmail = String(d.targetColaboradorEmail || '').toLowerCase().trim()

        const p = (user.perfil || '').toLowerCase()
        const c = (user.cargo || '').toLowerCase()
        const isMyUserAdmin =
          p === 'admin' ||
          p === 'administrador' ||
          p === 'diretor geral' ||
          p === 'diretor_geral' ||
          p === 'master' ||
          p === 'financeiro' ||
          c.includes('diretor geral') ||
          c.includes('administrador') ||
          c.includes('gestor financeiro') ||
          c.includes('tesouraria')

        const matchesIdOrEmailOrCpf =
          (myId && targetUserIds.includes(myId)) ||
          (mySystemUserId && targetUserIds.includes(mySystemUserId)) ||
          (myColabId && targetUserIds.includes(myColabId)) ||
          (myEmail && (targetUserIds.includes(myEmail) || targetEmail === myEmail)) ||
          (myCpf && myCpf.length === 11 && targetCpf === myCpf)

        const isRecipient =
          matchesIdOrEmailOrCpf ||
          (d.recipientRole === 'admin' && isMyUserAdmin)

        if (isRecipient) {
          showForegroundPushBannerRef.current({
            id: d.id || `credimpacto_banner_${Date.now()}`,
            title: d.title,
            body: d.message || '',
            data: {
              type: 'credimpacto',
              module: 'credimpacto',
              eventType: d.eventType,
              emprestimoId: d.emprestimoId,
              codigoOperacao: d.codigoOperacao,
              targetUrl: d.targetUrl || '/credimpacto'
            },
            time: 'Agora'
          })

          window.dispatchEvent(new CustomEvent('credimpacto:push-received', { detail: d }))
        }
      } catch (err) {
        console.warn('[GlobalPush] Erro ao processar CREDIMPACTO_PUSH_BANNER:', err)
      }
    }

    const handleOcorrenciaPushPayload = (rawPayload: any) => {
      try {
        const d = rawPayload?.data || rawPayload?.payload || rawPayload
        if (!d || !d.title) return

        const user = currentUserRef.current
        if (!user) return

        const targetUserIds: string[] = Array.isArray(d.targetUserIds)
          ? d.targetUserIds.map((x: any) => String(x || '').trim())
          : []
        const myId = String(user.id || '').trim()
        const mySystemUserId = String(user.system_user_id || '').trim()
        const myColabId = String(user.colaborador_id || '').trim()

        const isRecipient =
          (myId && targetUserIds.includes(myId)) ||
          (mySystemUserId && targetUserIds.includes(mySystemUserId)) ||
          (myColabId && targetUserIds.includes(myColabId))

        if (isRecipient) {
          showForegroundPushBannerRef.current({
            id: d.id || `ocorrencia_banner_${Date.now()}`,
            title: d.title,
            body: d.message || '',
            data: {
              type: 'ocorrencia',
              module: 'ocorrencias',
              eventType: d.eventType,
              ocorrenciaId: d.ocorrenciaId,
              alunoId: d.alunoId,
              targetUrl: d.targetUrl || '/academico/ocorrencias'
            },
            time: 'Agora'
          })

          window.dispatchEvent(new CustomEvent('ocorrencias:push-received', { detail: d }))
        }
      } catch (err) {
        console.warn('[GlobalPush] Erro ao processar OCORRENCIA_PUSH_NOTIFY:', err)
      }
    }

    // 3b. Listener Supabase Realtime multi-dispositivos (rede de computadores e smartphones)
    let isMounted = true
    let realtimeChannel: any = null
    let credimpactoChannel: any = null
    let ocorrenciasChannel: any = null
    let saidaRetryTimer: ReturnType<typeof setTimeout> | null = null
    let credRetryTimer: ReturnType<typeof setTimeout> | null = null
    let ocorrenciasRetryTimer: ReturnType<typeof setTimeout> | null = null

    const destroyChannelCleanly = (ch: any) => {
      if (!ch) return
      try {
        const wasJoined = ch.state === 'joined'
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

    const setupSaidaGlobalChannel = () => {
      if (!isMounted) return
      if (saidaRetryTimer) {
        clearTimeout(saidaRetryTimer)
        saidaRetryTimer = null
      }
      if (realtimeChannel) {
        const prev = realtimeChannel
        realtimeChannel = null
        destroyChannelCleanly(prev)
      }
      try {
        for (const existing of supabase.getChannels()) {
          if (existing?.topic === 'realtime:saida_calls_shared_room_global_listener') {
            destroyChannelCleanly(existing)
          }
        }
      } catch (_) {}

      const ch = supabase.channel('saida_calls_shared_room_global_listener')
        .on('broadcast', { event: 'SPECIAL_AUTH_NOTIFY' }, (ev: any) => {
          handleSpecialAuthPayload(ev.payload?.data || ev.payload)
        })
      realtimeChannel = ch
      ch.subscribe((status: string) => {
        if (!isMounted || realtimeChannel !== ch) return
        if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
          if (!saidaRetryTimer) {
            saidaRetryTimer = setTimeout(() => {
              saidaRetryTimer = null
              if (isMounted && (!realtimeChannel || realtimeChannel.state !== 'joined')) {
                setupSaidaGlobalChannel()
              }
            }, 8000)
          }
        }
      })
    }

    const setupCredGlobalChannel = () => {
      if (!isMounted) return
      if (credRetryTimer) {
        clearTimeout(credRetryTimer)
        credRetryTimer = null
      }
      if (credimpactoChannel) {
        const prev = credimpactoChannel
        credimpactoChannel = null
        destroyChannelCleanly(prev)
      }
      try {
        for (const existing of supabase.getChannels()) {
          if (existing?.topic === 'realtime:credimpacto_push_global_room') {
            destroyChannelCleanly(existing)
          }
        }
      } catch (_) {}

      const credCh = supabase.channel('credimpacto_push_global_room')
        .on('broadcast', { event: 'CREDIMPACTO_PUSH_BANNER' }, (ev: any) => {
          handleCredImpactoPushPayload(ev.payload || ev)
        })
      credimpactoChannel = credCh
      credCh.subscribe((status: string) => {
        if (!isMounted || credimpactoChannel !== credCh) return
        if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
          if (!credRetryTimer) {
            credRetryTimer = setTimeout(() => {
              credRetryTimer = null
              if (isMounted && (!credimpactoChannel || credimpactoChannel.state !== 'joined')) {
                setupCredGlobalChannel()
              }
            }, 8000)
          }
        }
      })
    }

    const setupOcorrenciasGlobalChannel = () => {
      if (!isMounted) return
      if (ocorrenciasRetryTimer) {
        clearTimeout(ocorrenciasRetryTimer)
        ocorrenciasRetryTimer = null
      }
      if (ocorrenciasChannel) {
        const prev = ocorrenciasChannel
        ocorrenciasChannel = null
        destroyChannelCleanly(prev)
      }
      try {
        for (const existing of supabase.getChannels()) {
          if (existing?.topic === 'realtime:ocorrencias_push_shared_room') {
            destroyChannelCleanly(existing)
          }
        }
      } catch (_) {}

      const ocCh = supabase.channel('ocorrencias_push_shared_room')
        .on('broadcast', { event: 'OCORRENCIA_PUSH_NOTIFY' }, (ev: any) => {
          handleOcorrenciaPushPayload(ev.payload || ev)
        })
      ocorrenciasChannel = ocCh
      ocCh.subscribe((status: string) => {
        if (!isMounted || ocorrenciasChannel !== ocCh) return
        if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
          if (!ocorrenciasRetryTimer) {
            ocorrenciasRetryTimer = setTimeout(() => {
              ocorrenciasRetryTimer = null
              if (isMounted && (!ocorrenciasChannel || ocorrenciasChannel.state !== 'joined')) {
                setupOcorrenciasGlobalChannel()
              }
            }, 8000)
          }
        }
      })
    }

    const handleGlobalReconnect = () => {
      if (!isMounted) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      if (!realtimeChannel || (realtimeChannel.state !== 'joined' && realtimeChannel.state !== 'joining')) {
        setupSaidaGlobalChannel()
      }
      if (!credimpactoChannel || (credimpactoChannel.state !== 'joined' && credimpactoChannel.state !== 'joining')) {
        setupCredGlobalChannel()
      }
      if (!ocorrenciasChannel || (ocorrenciasChannel.state !== 'joined' && ocorrenciasChannel.state !== 'joining')) {
        setupOcorrenciasGlobalChannel()
      }
    }

    const subTimer = setTimeout(() => {
      setupSaidaGlobalChannel()
      setupCredGlobalChannel()
      setupOcorrenciasGlobalChannel()
    }, 150)

    window.addEventListener('online', handleGlobalReconnect)
    window.addEventListener('edu:network-reconnected', handleGlobalReconnect)
    document.addEventListener('visibilitychange', handleGlobalReconnect)

    return () => {
      isMounted = false
      clearTimeout(subTimer)
      if (saidaRetryTimer) clearTimeout(saidaRetryTimer)
      if (credRetryTimer) clearTimeout(credRetryTimer)
      if (ocorrenciasRetryTimer) clearTimeout(ocorrenciasRetryTimer)
      window.removeEventListener('online', handleGlobalReconnect)
      window.removeEventListener('edu:network-reconnected', handleGlobalReconnect)
      document.removeEventListener('visibilitychange', handleGlobalReconnect)
      unsubLocal()
      if (realtimeChannel) {
        destroyChannelCleanly(realtimeChannel)
        realtimeChannel = null
      }
      if (credimpactoChannel) {
        destroyChannelCleanly(credimpactoChannel)
        credimpactoChannel = null
      }
      if (ocorrenciasChannel) {
        destroyChannelCleanly(ocorrenciasChannel)
        ocorrenciasChannel = null
      }
    }
  }, [onRealtime, hydrated, activeUserId])

  return (
    <>
      {activeBanners.length > 0 && (
        <div
          role="region"
          aria-label="Notificações em tempo real"
          style={{
            position: 'fixed',
            top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
            left: 0,
            right: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-start',
            alignItems: 'center',
            gap: 8,
            zIndex: 999999,
            pointerEvents: 'none',
            padding: '0 14px',
          }}
        >
          {activeBanners.map((banner) => {
            const isBannerDismissing = Boolean(dismissingIds[banner.id])
            return (
              <div
                key={banner.id}
                role="alert"
                aria-live="assertive"
                onClick={() => {
                  dismissBanner(banner.id)
                  handlePushClick(banner.data)
                }}
                onTouchStart={onTouchStart}
                onTouchMove={(e) => onTouchMove(e, banner.id)}
                onTouchEnd={onTouchEnd}
                onMouseEnter={() => {
                  const t = dismissTimersRef.current.get(banner.id)
                  if (t) clearTimeout(t)
                }}
                onMouseLeave={() => {
                  const prev = dismissTimersRef.current.get(banner.id)
                  if (prev) clearTimeout(prev)
                  const t = setTimeout(() => dismissBanner(banner.id), 4000)
                  dismissTimersRef.current.set(banner.id, t)
                }}
                style={{
                  pointerEvents: 'auto',
                  width: '100%',
                  maxWidth: 440,
                  background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.96), rgba(30, 41, 59, 0.94))',
                  backdropFilter: 'blur(20px)',
                  WebkitBackdropFilter: 'blur(20px)',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  borderRadius: 18,
                  padding: '12px 14px',
                  boxShadow: '0 20px 40px -10px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255, 255, 255, 0.08)',
                  color: '#ffffff',
                  cursor: 'pointer',
                  userSelect: 'none',
                  touchAction: 'pan-y',
                  animation: isBannerDismissing
                    ? 'pushBannerSlideUp 0.28s cubic-bezier(0.4, 0, 0.2, 1) forwards'
                    : 'pushBannerSlideDown 0.38s cubic-bezier(0.16, 1, 0.3, 1) forwards',
                }}
              >
                {/* Header da notificação: Ícone + App Nome + Hora + Botão Fechar */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <img
                      src="/logo-impacto.png"
                      alt="Impacto EDU"
                      width={20}
                      height={20}
                      style={{ borderRadius: 5, objectFit: 'contain' }}
                      onError={(e: any) => {
                        e.currentTarget.style.display = 'none'
                      }}
                    />
                    <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.6px', color: '#94a3b8', textTransform: 'uppercase' }}>
                      Impacto EDU
                    </span>
                    <span style={{ fontSize: 10, color: '#64748b' }}>•</span>
                    <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 600 }}>
                      {banner.time || 'Agora'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      dismissBanner(banner.id)
                    }}
                    style={{
                      background: 'rgba(255, 255, 255, 0.1)',
                      border: 'none',
                      borderRadius: '50%',
                      width: 22,
                      height: 22,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#94a3b8',
                      cursor: 'pointer',
                      padding: 0,
                      transition: 'background 0.2s, color 0.2s',
                    }}
                    title="Fechar"
                  >
                    <X size={13} />
                  </button>
                </div>

                {/* Conteúdo: Título e Mensagem */}
                <div style={{ paddingLeft: 2 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#f8fafc', lineHeight: 1.3, marginBottom: 2 }}>
                    {banner.title}
                  </div>
                  {banner.body && (
                    <div style={{
                      fontSize: 12.5,
                      fontWeight: 500,
                      color: '#cbd5e1',
                      lineHeight: 1.4,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}>
                      {banner.body}
                    </div>
                  )}
                </div>

                {/* Barra indicadora inferior sutil para arrastar ou tocar */}
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: 6 }}>
                  <div style={{ width: 36, height: 3, borderRadius: 2, background: 'rgba(255, 255, 255, 0.2)' }} />
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Injeção de keyframes para animações fluidas */}
      <style jsx global>{`
        @keyframes pushBannerSlideDown {
          0% {
            transform: translateY(-120%) scale(0.95);
            opacity: 0;
          }
          60% {
            transform: translateY(4px) scale(1.01);
            opacity: 1;
          }
          100% {
            transform: translateY(0) scale(1);
            opacity: 1;
          }
        }
        @keyframes pushBannerSlideUp {
          0% {
            transform: translateY(0) scale(1);
            opacity: 1;
          }
          100% {
            transform: translateY(-120%) scale(0.95);
            opacity: 0;
          }
        }
      `}</style>
    </>
  )
}

