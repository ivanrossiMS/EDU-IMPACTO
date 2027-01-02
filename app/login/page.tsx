'use client'

import { useState, useEffect, useCallback, useRef, memo } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { useApp, loadSettingAsync, saveSetting, removeSettingAsync } from '@/lib/context'
import { DEFAULT_PERFIS } from '@/lib/dataContext'
import { performLogout } from '@/lib/auth/logout'
import { getLogoutBarrier, isUserLoggedOut, clearSessionSecurely, clearLogoutBarrierSync, markExplicitLogin } from '@/lib/auth/secureSession'
import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import { hideSplashScreen } from '@/lib/capacitor/splash'
import { 
  LogOut, 
  Eye, 
  EyeOff, 
  GraduationCap, 
  CalendarDays, 
  Users, 
  ClipboardCheck, 
  Laptop,
  Gamepad2,
  CreditCard, 
  HeartHandshake, 
  Briefcase 
} from 'lucide-react'
import { PENDING_PUSH_ROUTE_KEY } from '@/components/providers/GlobalNotificationProvider'
import {
  isFamilyOrStudent,
  getAgendaDigitalDestination,
  getInitialRouteForUser,
  getUserModuleAccess,
  fetchPerfisWithCache,
  setCachedPerfis
} from '@/lib/auth/moduleRouting'
import { notificationService } from '@/lib/notifications/notificationService'
import { clearPlayFamilyContextCookie } from '@/lib/impacto-play/guardianModeClient'

type Step = 'login' | 'first_access_verify' | 'first_access_otp' | 'first_access_create' | 'setup_master' | 'choose_system' | 'choose_agenda_role'
const FEATURES = [
  { icon: '🎓', label: 'Gestão Acadêmica', desc: 'Turmas, notas, frequência e ocorrências em tempo real' },
  { icon: '💰', label: 'Financeiro Completo', desc: 'Mensalidades, inadimplência e fluxo de caixa' },
  { icon: '👥', label: 'RH Integrado', desc: 'Folha, ponto, férias e avaliação de desempenho' },
  { icon: '🤖', label: 'Inteligência Artificial', desc: 'Insights preditivos e copiloto pedagógico' },
]
const TESTIMONIALS = [
  { text: '"Reduzimos a inadimplência em 40% no primeiro semestre."', author: 'Diretora Financeira', school: 'Colégio Excelência' },
  { text: '"O módulo de IA transformou nosso planejamento pedagógico."', author: 'Coordenadora Pedagógica', school: 'Instituto Futuro' },
  { text: '"Dashboard em tempo real, dados que antes levavam semanas."', author: 'Diretor Geral', school: 'Grupo Educacional Alpha' },
]



interface SysUser { id: string; nome: string; email: string; cargo: string; perfil: string; status: string; ultimoAcesso: string }
type FoundUser  = { id: string; nome: string; email: string; cargo: string; perfil: string; userType?: string; matricula?: string; realId?: string }

import { BackgroundEffects } from '@/components/ui/LoginBackground'
import { BemEstarCheckinModal } from '@/components/login/BemEstarCheckinModal'
import { useIsMobileVersion } from '@/lib/utils/isMobileVersion'
import { TurnstileWidget, isTurnstileClientEnabled } from '@/components/security/TurnstileWidget'

const ModernLoadingSpinner = ({ size = 46 }: { size?: number }) => (
  <div style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), background: "rgba(255,255,255,0.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
    <div style={{ width: Math.round(size * 0.42), height: Math.round(size * 0.42), border: "2.5px solid rgba(255,255,255,0.3)", borderTopColor: "#fff", borderRadius: "50%", animation: "spin 1s linear infinite" }} />
    <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
  </div>
)

const cleanPerfil = (s: string) => (s || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim()

export default function LoginPage() {
  const router = useRouter()
  const { setCurrentUser, currentUser } = useApp()
  const [showBlockModal, setShowBlockModal] = useState(false)

  // ── step manager
  const [step, setStep] = useState<Step>(() => {
    if (typeof window !== 'undefined') {
      try {
        const s = new URLSearchParams(window.location.search).get('step') as Step
        if (s && ['login', 'first_access_verify', 'first_access_otp', 'first_access_create', 'setup_master', 'choose_system', 'choose_agenda_role'].includes(s)) {
          return s
        }
      } catch {}
    }
    return 'login'
  })
  const [isCheckingSavedUser, setIsCheckingSavedUser] = useState(true)
  const [pendingAuth, setPendingAuth] = useState<any>(null)
  
  const isMobile = useIsMobileVersion()
  const [isSessionCheckFinished, setIsSessionCheckFinished] = useState(false)
  const pendingRedirectUrlRef = useRef<string | null>(null)

  const [showCheckinModal, setShowCheckinModal] = useState(false)

  useEffect(() => {
    console.log('[Checkin Debug] useEffect triggered. step=', step, 'pendingAuth=', pendingAuth);
    if (step === 'choose_system' && pendingAuth && pendingAuth.perfil !== 'Família' && pendingAuth.cargo !== 'Aluno' && pendingAuth.cargo !== 'Responsável') {
      console.log('[Checkin Debug] Condition met! Fetching status...');
      fetch('/api/gestao-pessoas/checkin/status')
        .then(r => r.json())
        .then(data => {
          console.log('[Checkin Debug] Status response:', data);
          if (data.needsCheckin) {
            console.log('[Checkin Debug] Needs checkin! Showing modal.');
            setShowCheckinModal(true)
          } else {
            console.log('[Checkin Debug] Does not need checkin.');
          }
        })
        .catch(err => {
          console.error('[Checkin Debug] Fetch error:', err);
        })
    }
  }, [step, pendingAuth])

  useEffect(() => {
    const handlePushEvent = (e: any) => {
      const dest = e?.detail?.destination
      if (dest) {
        console.log('[Login] Evento edu:navigate-push recebido no login:', dest)
        router.replace(dest)
      }
    }
    window.addEventListener('edu:navigate-push', handlePushEvent)

    return () => {
      window.removeEventListener('edu:navigate-push', handlePushEvent)
    }
  }, [router])
  const [hasDualRole, setHasDualRole] = useState(false)
  const [profileData, setProfileData] = useState<any>(null)
  const [isProfileLoading, setIsProfileLoading] = useState(false)

  // ── login form
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [keepConnected, setKeepConnected] = useState(true)
  const [showPw, setShowPw]     = useState(false)
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError]     = useState('')
  const [loginCaptchaToken, setLoginCaptchaToken] = useState<string | null>(null)
  const [loginCaptchaResetKey, setLoginCaptchaResetKey] = useState(0)
  const [faCaptchaToken, setFaCaptchaToken] = useState<string | null>(null)
  const [faCaptchaResetKey, setFaCaptchaResetKey] = useState(0)
  const [resendCaptchaToken, setResendCaptchaToken] = useState<string | null>(null)
  const [resendCaptchaResetKey, setResendCaptchaResetKey] = useState(0)

  // ── primeiro acesso — verificação
  const [faQuery, setFaQuery]   = useState('')
  const [faLoading, setFaLoading] = useState(false)
  const [loadingSystem, setLoadingSystem] = useState<string | null>(null)
  const [faError, setFaError]     = useState('')
  const [faUser, setFaUser]       = useState<FoundUser | null>(null)
  const [faAlreadyConfiguredUser, setFaAlreadyConfiguredUser] = useState<FoundUser | null>(null)

  // ── primeiro acesso — OTP (código de 6 dígitos)
  const [faOtpToken, setFaOtpToken] = useState('')
  const [faCreationToken, setFaCreationToken] = useState('')
  const [faEmailMasked, setFaEmailMasked] = useState('')
  const [faIsParentEmail, setFaIsParentEmail] = useState(false)
  const [faParentName, setFaParentName] = useState('')
  const [faOtpDigits, setFaOtpDigits] = useState<string[]>(['', '', '', '', '', ''])
  const [faOtpCooldown, setFaOtpCooldown] = useState(0)
  const [faOtpLoading, setFaOtpLoading] = useState(false)
  const [faOtpError, setFaOtpError] = useState('')
  const [faResendLoading, setFaResendLoading] = useState(false)
  const [faResendSuccess, setFaResendSuccess] = useState('')
  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([])

  // Contador regressivo para reenvio de OTP
  useEffect(() => {
    if (faOtpCooldown <= 0) return
    const timer = setInterval(() => {
      setFaOtpCooldown(prev => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [faOtpCooldown])

  // ── primeiro acesso — criar senha
  const [newPass, setNewPass]       = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [showNewPw, setShowNewPw]     = useState(false)
  const [showConfPw, setShowConfPw]   = useState(false)
  const [createLoading, setCreateLoading] = useState(false)
  const [createError, setCreateError]     = useState('')
  const [createSuccess, setCreateSuccess] = useState(false)
  const [faRegEmail, setFaRegEmail] = useState('')

  // ── animations
  const [typedText, setTypedText]       = useState('')
  const headline = 'Bem-vindo de volta!'

  useEffect(() => {
    let i = 0; setTypedText('')
    const iv = setInterval(() => { if (i <= headline.length) { setTypedText(headline.slice(0, i)); i++ } else clearInterval(iv) }, 55)
    return () => clearInterval(iv)
  }, [])
  const [isSystemEmpty, setIsSystemEmpty] = useState(false)
  const [setupNome, setSetupNome]   = useState('Administrador do Sistema')
  const [setupEmail, setSetupEmail] = useState('direcao@colegioimpacto.net')
  const [setupPass, setSetupPass]   = useState('')
  const [setupLoading, setSetupLoading] = useState(false)
  const [mounted, setMounted]       = useState(false)

  useEffect(() => {
    setMounted(true)
    // Otimização: verifica se o sistema está vazio apenas 1 vez por navegador
    const systemChecked = localStorage.getItem('edu-master-checked')
    if (!systemChecked) {
      fetch('/api/configuracoes/usuarios?checkMaster=true', { cache: 'no-store' })
        .then(r => {
          if (!r.ok) throw new Error('API não retornou 200 OK')
          return r.json()
        })
        .then(data => {
          setIsSystemEmpty(data.masterExists === false)
          if (data.masterExists === true) {
            localStorage.setItem('edu-master-checked', 'true')
          }
        })
        .catch(() => {
          setIsSystemEmpty(false)
        })
    }
  }, [])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const stepParam = params.get('step') as Step
      const nextParam = params.get('next')
      const emailParam = params.get('email')
      if (emailParam) {
        setEmail(emailParam)
        setFaQuery(emailParam)
      }

      // Capturar redirecionamento de recuperação de senha ou erros do Supabase
      const hash = window.location.hash || (window as any).__EDU_INITIAL_RECOVERY_HASH__ || ''
      const hashParams = new URLSearchParams(hash.startsWith('#') ? hash.substring(1) : hash)
      const isRecoveryFlow =
        hashParams.get('type') === 'recovery' ||
        params.get('type') === 'recovery' ||
        Boolean(params.get('token_hash')) ||
        Boolean((window as any).__EDU_IS_PASSWORD_RECOVERY__) ||
        window.sessionStorage?.getItem('edu_password_recovery_pending') === '1'

      if (isRecoveryFlow && !stepParam) {
        window.location.replace(`/atualizar-senha${window.location.search}${hash}`)
        return
      }

      const err = hashParams.get('error_description') || params.get('error_description') || hashParams.get('error') || params.get('error')
      const errCode = hashParams.get('error_code') || params.get('error_code')
      
      if (err || errCode) {
        console.error('[Auth Error] Error detected in URL on login page:', errCode, err)
        if (errCode === 'otp_expired' || err?.toLowerCase().includes('expired') || err?.toLowerCase().includes('invalid')) {
          setLoginError('O link de recuperação de senha expirou ou já foi utilizado. Por segurança, os links de redefinição são de uso único e expiram após 24 horas. Por favor, solicite um novo link clicando em "Esqueci minha senha" abaixo.')
        } else {
          setLoginError(err || 'Erro ao validar o link de recuperação de senha.')
        }
        
        // Limpar a hash do URL para evitar reapresentar o erro ao recarregar a página
        if (window.history && window.history.replaceState) {
          const cleanUrl = window.location.pathname + window.location.search
          window.history.replaceState(null, '', cleanUrl)
        }
      }
      
      const checkStoredUser = async () => {
        const finishSessionCheck = (destination?: string, nextStep?: Step) => {
          clearTimeout(timeoutId)
          if (nextStep) {
            setStep(nextStep)
          }
          setIsSessionCheckFinished(true)

          if (destination) {
            hideSplashScreen(300)
            router.replace(destination)
          } else {
            setIsCheckingSavedUser(false)
            hideSplashScreen(300)
          }
        }

        // Timeout de proteção: limite de segurança generoso para cold boot / reboot
        const timeoutId = setTimeout(() => {
          console.warn('[Login] Timeout de segurança de checagem de usuário expirou (6s). Liberando tela de login.')
          finishSessionCheck(undefined, 'login')
        }, 6000)

        try {
          // Se o usuário veio para um fluxo específico de primeiro acesso ou configuração master:
          if (stepParam && ['first_access_verify', 'first_access_otp', 'first_access_create', 'setup_master'].includes(stepParam)) {
            finishSessionCheck(undefined, stepParam)
            return
          }

          // 0. Se houver barreira de logout ativa ou usuário explicitamente deslogado, NÃO restaura sessão!
          const barrier = await getLogoutBarrier()
          const isLoggedOut = isUserLoggedOut() || Boolean(barrier)
          if (isLoggedOut) {
            console.log('[Login] Logout ativo/marcador detectado. Exibindo tela de login limpa.')
            await removeSettingAsync('edu-current-user').catch(() => {})
            await removeSettingAsync('edu-current-perfil').catch(() => {})
            if (typeof window !== 'undefined') {
              window.localStorage.removeItem('edu-current-user')
              window.localStorage.removeItem('edu-current-perfil')
            }
            setCurrentUser(null)
            finishSessionCheck(undefined, 'login')
            return
          }

          let storedUser = await loadSettingAsync<any>('edu-current-user', null)
          if (!storedUser) {
            // Tenta restaurar do armazenamento seguro persistente (Keychain / Keystore / Preferences)
            try {
              const { supabase } = await import('@/lib/supabase')
              const { restoreSessionSecurely } = await import('@/lib/auth/secureSession')
              const restored = await restoreSessionSecurely(supabase)
              if (restored?.success && restored?.session?.user) {
                const user = restored.session.user
                const meta = user.user_metadata || {}
                storedUser = {
                  id: user.id,
                  nome: meta.nome || user.email?.split('@')[0],
                  email: user.email,
                  cargo: meta.cargo || (meta.responsavel_id ? 'Responsável' : (meta.aluno_id ? 'Aluno' : 'Colaborador')),
                  perfil: meta.perfil || ((meta.responsavel_id || meta.aluno_id) ? 'Família' : 'Usuário'),
                  foto: meta.foto,
                  aluno_id: meta.aluno_id || '',
                  responsavel_id: meta.responsavel_id || '',
                  colaborador_id: meta.colaborador_id || meta.system_user_id || '',
                  system_user_id: meta.system_user_id || meta.colaborador_id || '',
                  hasDualRole: Boolean(
                    meta.hasDualRole && 
                    (meta.colaborador_id || meta.system_user_id) && 
                    (meta.responsavel_id || meta.aluno_id)
                  ),
                  user_metadata: meta
                }
                saveSetting('edu-current-user', storedUser)
                saveSetting('edu-current-perfil', storedUser.perfil)
              }
            } catch (e) {}
          }

          if (!storedUser) {
            finishSessionCheck(undefined, 'login')
            return
          }

          // Validação: verifica se a sessão no servidor está viva ou renova com mutex centralizado
          try {
            const meRes = await fetch('/api/auth/me', {
              cache: 'no-store',
              credentials: 'include',
              signal: AbortSignal.timeout(3500)
            })
            if (!meRes.ok && (meRes.status === 401 || meRes.status === 403)) {
              const { supabase } = await import('@/lib/supabase')
              let shouldRefresh = meRes.status === 401
              if (meRes.status === 403) {
                shouldRefresh = false
              }
              if (shouldRefresh) {
                const { refreshSessionCentralized, isNetworkOrTransientError } = await import('@/lib/auth/secureSession')
                const { session: refreshSession, error: refreshErr, isOffline } = await refreshSessionCentralized(supabase)
                if (!refreshErr && refreshSession) {
                  console.log('[Login] Sessão renovada com sucesso via refresh_token centralizado.')
                  shouldRefresh = false
                } else if (isOffline || isNetworkOrTransientError(refreshErr)) {
                  console.warn('[Login] Falha temporária de rede ao renovar sessão. Mantendo usuário local offline.')
                  shouldRefresh = false
                } else {
                  shouldRefresh = true
                }
              }
              if (meRes.status === 403 || shouldRefresh) {
                // Sessão comprovadamente inválida/inexistente/bloqueada no servidor! Limpa dados e libera formulário de login
                console.warn('[Login] Sessão revogada, bloqueada ou ausente no servidor. Limpando credenciais locais.')
                await removeSettingAsync('edu-current-user').catch(() => {})
                await removeSettingAsync('edu-current-perfil').catch(() => {})
                if (typeof window !== 'undefined') {
                  window.localStorage.removeItem('edu-current-user')
                  window.localStorage.removeItem('edu-current-perfil')
                }
                await clearSessionSecurely().catch(() => {})
                await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
                setCurrentUser(null)
                finishSessionCheck(undefined, 'login')
                return
              }
            }
            if (meRes.ok) {
              const meData = await meRes.json().catch(() => null)
              if (meData?.user?.id) {
                storedUser = {
                  ...storedUser,
                  ...meData.user,
                  ...(meData.user.foto ? { foto: meData.user.foto } : {}),
                }
                try {
                  saveSetting('edu-current-user', storedUser)
                  if (storedUser.perfil) saveSetting('edu-current-perfil', storedUser.perfil)
                } catch {}
              }
            }
          } catch (netErr: any) {
            // Em caso de offline ou timeout de rede, permite prosseguir com dados locais se não for deslogado
            console.log('[Login] Rede offline ou instável ao checar /api/auth/me:', netErr?.message)
          }

          // Restaura o usuário no contexto
          setCurrentUser(storedUser)

          // Família/Responsável/Aluno nunca pode acessar seleção de módulo (choose_system): vai direto para a Agenda Digital
          if (isFamilyOrStudent(storedUser)) {
            const dest = getAgendaDigitalDestination(storedUser)
            router.replace(dest)
            return
          }

          // Se a URL solicitar explicitamente troca de módulo ou perfil de agenda:
          if (stepParam === 'choose_system' || stepParam === 'choose_agenda_role') {
            try {
              localStorage.removeItem(PENDING_PUSH_ROUTE_KEY)
              if (typeof window !== 'undefined') delete (window as any).__EDU_PENDING_PUSH_ROUTE__
              if (Capacitor.isNativePlatform()) {
                Preferences.remove({ key: PENDING_PUSH_ROUTE_KEY }).catch(() => {})
              }
            } catch {}

            const isAlsoFamily = !!storedUser.responsavel_id || !!storedUser.hasDualRole
            setPendingAuth({
              id: storedUser.id,
              nome: storedUser.nome,
              cargo: storedUser.cargo || storedUser.perfil || '',
              perfil: storedUser.perfil || storedUser.cargo || '',
              aluno_id: storedUser.aluno_id,
              responsavel_id: storedUser.responsavel_id,
              hasDualRole: storedUser.hasDualRole
            })
            setHasDualRole(isAlsoFamily)
            finishSessionCheck(undefined, stepParam)
            return
          }

          // Se houver redirect pendente (ex: notificação clicada ou next da URL), redireciona direto
          let pendingRoute = (typeof window !== 'undefined' ? (window as any).__EDU_PENDING_PUSH_ROUTE__ : null) ||
            params.get('redirect') ||
            params.get('next') ||
            (typeof window !== 'undefined' ? localStorage.getItem(PENDING_PUSH_ROUTE_KEY) : null)

          if (!pendingRoute && Capacitor.isNativePlatform()) {
            try {
              const { value } = await Preferences.get({ key: PENDING_PUSH_ROUTE_KEY })
              if (value) pendingRoute = value
            } catch {}
          }

          if (pendingRoute) {
            console.log('[Login] Usuário já logado e rota pendente detectada:', pendingRoute)
            const isPublicDocRoute =
              pendingRoute.startsWith('/assinar') ||
              pendingRoute.startsWith('/validar-assinatura') ||
              pendingRoute.startsWith('/recibo')
            if (isFamilyOrStudent(storedUser) && !pendingRoute.startsWith('/agenda-digital') && !isPublicDocRoute) {
              pendingRoute = getAgendaDigitalDestination(storedUser)
            }
            finishSessionCheck(pendingRoute)
            return
          }

          // 1. Família / Responsável / Aluno têm exclusivamente o módulo Agenda Digital
          if (isFamilyOrStudent(storedUser)) {
            const dest = getAgendaDigitalDestination(storedUser)
            finishSessionCheck(dest)
            return
          }

          // 2. Colaborador / Administrador: resolve módulos liberados para o perfil
          let userPerfilObj: any = null
          try {
            const perfisList = await fetchPerfisWithCache(1200)
            const targetPerfilName = storedUser.perfil || storedUser.cargo || ''
            userPerfilObj = (perfisList || []).find(p => p.nome === targetPerfilName || cleanPerfil(p.nome) === cleanPerfil(targetPerfilName)) || null
          } catch (e) {}

          const access = getUserModuleAccess(storedUser, userPerfilObj)

          // Só deve entrar direto na Agenda Digital se o perfil tiver EXCLUSIVAMENTE o módulo Agenda Digital
          if (access.onlyAgendaDigital) {
            const dest = getAgendaDigitalDestination(storedUser)
            finishSessionCheck(dest)
            return
          }

          // Se tiver apenas 1 outro módulo liberado (ex: ERP), vai direto para esse módulo
          if (access.totalModules === 1) {
            finishSessionCheck(getInitialRouteForUser(storedUser, userPerfilObj))
            return
          }

          // 3. Múltiplos módulos liberados: habilita tela de escolha de sistema (web e mobile nativo)
          const isAlsoFamily = !!storedUser.responsavel_id || !!storedUser.hasDualRole
          setPendingAuth({
            id: storedUser.id,
            nome: storedUser.nome,
            cargo: storedUser.cargo || storedUser.perfil || '',
            perfil: storedUser.perfil || storedUser.cargo || '',
            aluno_id: storedUser.aluno_id,
            responsavel_id: storedUser.responsavel_id,
            hasDualRole: storedUser.hasDualRole
          })
          if (userPerfilObj) {
            setProfileData(userPerfilObj)
          }
          setHasDualRole(isAlsoFamily)
          finishSessionCheck(undefined, 'choose_system')
        } catch (e) {
          console.error('[Login] checkStoredUser error:', e)
          finishSessionCheck(undefined, 'login')
        } finally {
          clearTimeout(timeoutId)
        }
      }
      checkStoredUser()
    }
  }, [])

  useEffect(() => {
    if (step === 'choose_system' && pendingAuth?.perfil) {
      if (isFamilyOrStudent(pendingAuth) || isFamilyOrStudent(currentUser)) {
        router.replace(getAgendaDigitalDestination(pendingAuth || currentUser))
        return
      }
      setIsProfileLoading(true)
      fetchPerfisWithCache(2000)
        .then(data => {
          let perfisList = DEFAULT_PERFIS
          if (Array.isArray(data) && data.length > 0) {
             perfisList = data
          }
          // Caso não ache, garante um objeto vazio para pelo menos exibir os acessos padrão (liberados)
          const pData = perfisList.find(x => x.nome === pendingAuth.perfil || cleanPerfil(x.nome) === cleanPerfil(pendingAuth.perfil)) || ({} as any)
          setProfileData(pData)

          // Se o perfil configurado tiver apenas 1 módulo liberado, redireciona diretamente
          const access = getUserModuleAccess(pendingAuth, pData)
          if (access.onlyAgendaDigital) {
            const dest = getAgendaDigitalDestination(pendingAuth || currentUser)
            router.replace(dest)
            return
          } else if (access.totalModules === 1) {
            router.replace(getInitialRouteForUser(pendingAuth || currentUser, pData))
            return
          }

          setIsProfileLoading(false)
        })
        .catch(err => {
          console.warn('Falha ao carregar perfis, usando padrão:', err)
          setProfileData({})
          setIsProfileLoading(false)
        })
    }
  }, [step, pendingAuth, currentUser, router])



  // ── password strength
  const passStrength = (p: string) => {
    if (!p.length) return { label: '', color: 'transparent', pct: 0 }
    const has = { u: /[A-Z]/.test(p), l: /[a-z]/.test(p), n: /\d/.test(p), s: /[^A-Za-z0-9]/.test(p) }
    const score = Object.values(has).filter(Boolean).length
    if (p.length < 6) return { label: 'Muito fraca', color: '#ef4444', pct: 20 }
    if (p.length < 8 || score <= 2) return { label: 'Razoável', color: '#f59e0b', pct: 50 }
    if (score === 3)                  return { label: 'Boa',      color: '#fbbf24', pct: 75 }
    if (p.length >= 8 && score >= 3)return { label: 'Forte',     color: '#10b981', pct: 100 }
    return { label: 'Boa', color: '#34d399', pct: 82 }
  }
  const strength = passStrength(newPass)

  // ── handlers
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanEmail = email.trim().toLowerCase()
    const cleanPassword = password
    if (!cleanEmail || !cleanPassword) { setLoginError('Preencha e-mail e senha.'); return }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
    if (!emailRegex.test(cleanEmail)) {
      setLoginError('Informe um e-mail válido (ex: seu.nome@exemplo.com).')
      return
    }
    if (isTurnstileClientEnabled() && !loginCaptchaToken) {
      setLoginError('Aguarde ou conclua a verificação de segurança antes de entrar.')
      return
    }
    setLoginLoading(true); setLoginError('')

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 55000)

    let authData: any = null

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal: controller.signal,
        body: JSON.stringify({ 
          email: cleanEmail, 
          password: cleanPassword,
          keepConnected: keepConnected,
          captchaToken: loginCaptchaToken || undefined,
        })
      })

      clearTimeout(timeoutId)

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || 'Credenciais inválidas.')
      }

      authData = await res.json()
      if (authData.error) {
        throw new Error(authData.error)
      }

      // Garante barreira de logout zerada logo após a confirmação da credencial
      clearLogoutBarrierSync()
      markExplicitLogin()

      // Isolamento estrito entre sessões: limpa quaisquer caches residuais de conta anterior
      if (typeof window !== 'undefined') {
        try {
          const newUid = authData?.user?.id
          for (let i = window.localStorage.length - 1; i >= 0; i--) {
            const k = window.localStorage.key(i)
            if (
              k &&
              (k.startsWith('edu-meus-alunos-') ||
                k.startsWith('ad_formularios_') ||
                (k.startsWith('edu-user-photo-') && (!newUid || k !== `edu-user-photo-${newUid}`)) ||
                (k.startsWith('edu-profile-extra-') && (!newUid || k !== `edu-profile-extra-${newUid}`)))
            ) {
              window.localStorage.removeItem(k)
            }
          }
          window.dispatchEvent(new CustomEvent('edu:login-success', { detail: { userId: newUid } }))
        } catch {}
      }
    } catch (fetchErr: any) {
      clearTimeout(timeoutId)
      setLoginLoading(false)
      setLoginCaptchaToken(null)
      setLoginCaptchaResetKey(k => k + 1)
      if (fetchErr.name === 'AbortError') {
        setLoginError('Tempo limite de conexão excedido. O banco de dados (Supabase) não respondeu a tempo.')
      } else {
        setLoginError(fetchErr.message || 'Credenciais inválidas.')
      }
      console.log('Login falhou:', fetchErr.message)
      return
    }

    try {
      // Update local context with enriched profile from system_users
      const meta = authData.user?.user_metadata || {}
      const nomeReal = meta.nome || cleanEmail.split('@')[0]
      const cargoReal = meta.cargo || (meta.responsavel_id ? 'Responsável' : (meta.aluno_id ? 'Aluno' : 'Colaborador'))
      const perfilReal = meta.perfil || ((meta.responsavel_id || meta.aluno_id) ? 'Família' : 'Usuário')

      const isDualRoleUser = Boolean(
        (meta.hasDualRole || authData.user?.hasDualRole) && 
        (meta.colaborador_id || meta.system_user_id || authData.user?.colaborador_id) &&
        (meta.responsavel_id || meta.aluno_id || authData.user?.responsavel_id)
      )

      const userFoto = authData.user?.foto || meta.foto || undefined
      const userObj = { 
        id: authData.user.id, 
        nome: nomeReal, 
        email: cleanEmail, 
        cargo: cargoReal, 
        perfil: perfilReal,
        foto: userFoto,
        aluno_id: meta.aluno_id || '',
        responsavel_id: meta.responsavel_id || '',
        colaborador_id: meta.colaborador_id || meta.system_user_id || '',
        system_user_id: meta.system_user_id || meta.colaborador_id || '',
        hasDualRole: isDualRoleUser,
        user_metadata: meta
      }
      setCurrentUser(userObj)
      
      // Sincroniza sessão no cliente Supabase e Keychain/Keystore
      if (authData.session) {
        try {
          const { supabase } = await import('@/lib/supabase')
          const { saveSessionSecurely } = await import('@/lib/auth/secureSession')
          await supabase.auth.setSession({
            access_token: authData.session.access_token,
            refresh_token: authData.session.refresh_token,
          })
          await saveSessionSecurely(authData.session, { isExplicitLogin: true })
        } catch (e) {
          console.warn('[Login] Erro ao sincronizar sessão no cliente Supabase:', e)
        }
      }

      // Salva de forma síncrona no localStorage e Preferences
      try {
        saveSetting('edu-current-user', userObj)
        saveSetting('edu-current-perfil', perfilReal)
        if (userFoto) {
          saveSetting(`edu-user-photo-${authData.user.id}`, userFoto)
          if (userObj.responsavel_id) {
            saveSetting(`edu-user-photo-${userObj.responsavel_id}`, userFoto)
          }
        }
      } catch (e) {}

      // ── Sincronização OneSignal imediata antes de navegar ────────────────
      // Garante que o aparelho seja associado ao usuário antes do redirecionamento
      // descarregar a página. O timeout de 1200ms garante que o login nunca trave.
      try {
        await Promise.race([
          notificationService.syncUser(userObj),
          new Promise(r => setTimeout(r, 1200))
        ])
      } catch (e) {
        console.warn('[Login] Aviso ao sincronizar push no OneSignal:', e)
      }
      // ─────────────────────────────────────────────────────────────────────

      // Função de navegação segura que garante que os cookies sejam consolidados
      const navigateSafely = (targetUrl: string) => {
        setTimeout(() => {
          window.location.href = targetUrl
        }, 80)
      }

      // Se houver notificação pendente ou redirect especificado, vai direto para ele!
      const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
      let pendingRedirect = urlParams?.get('redirect') ||
        urlParams?.get('next') ||
        (typeof window !== 'undefined' ? ((window as any).__EDU_PENDING_PUSH_ROUTE__ || localStorage.getItem(PENDING_PUSH_ROUTE_KEY)) : null)

      if (!pendingRedirect && Capacitor.isNativePlatform()) {
        try {
          const { value } = await Preferences.get({ key: PENDING_PUSH_ROUTE_KEY })
          if (value) pendingRedirect = value
        } catch {}
      }

      if (pendingRedirect) {
        console.log('[Login] Login com sucesso. Redirecionando direto para rota pendente:', pendingRedirect)
        try {
          localStorage.removeItem(PENDING_PUSH_ROUTE_KEY)
          if (typeof window !== 'undefined') {
            delete (window as any).__EDU_PENDING_PUSH_ROUTE__
          }
          if (Capacitor.isNativePlatform()) {
            Preferences.remove({ key: PENDING_PUSH_ROUTE_KEY }).catch(() => {})
          }
        } catch {}

        if (cargoReal === 'Aluno' || perfilReal === 'Família' || cargoReal === 'Responsável') {
          const isPublicDocRoute =
            pendingRedirect.startsWith('/assinar') ||
            pendingRedirect.startsWith('/validar-assinatura') ||
            pendingRedirect.startsWith('/recibo')
          if (!pendingRedirect.startsWith('/agenda-digital') && !isPublicDocRoute) {
            pendingRedirect = getAgendaDigitalDestination({
              perfil: perfilReal,
              cargo: cargoReal,
              aluno_id: meta.aluno_id,
              responsavel_id: meta.responsavel_id,
            })
          }
        }

        navigateSafely(pendingRedirect)
        return
      }

      const isStaffUser = !['Aluno', 'Responsável'].includes(cargoReal) && perfilReal !== 'Família'
      const isAlsoFamily = isStaffUser && Boolean(meta.responsavel_id || meta.aluno_id || authData.user?.hasDualRole);

      // 1. Aluno / Família / Responsável têm exclusivamente acesso à Agenda Digital
      if (cargoReal === 'Aluno' || perfilReal === 'Família' || cargoReal === 'Responsável') {
        const dest = getAgendaDigitalDestination({
          perfil: perfilReal,
          cargo: cargoReal,
          aluno_id: meta.aluno_id,
          responsavel_id: meta.responsavel_id,
          hasDualRole: false
        })
        navigateSafely(dest)
        return
      }

      // 2. Colaborador / Administrador: verifica módulos liberados no perfil
      let userPerfilObj: any = null
      try {
        const perfisList = await fetchPerfisWithCache(1200)
        userPerfilObj = (perfisList || []).find(p => 
          p.nome === perfilReal || 
          p.nome === cargoReal || 
          cleanPerfil(p.nome) === cleanPerfil(perfilReal) || 
          cleanPerfil(p.nome) === cleanPerfil(cargoReal)
        ) || null
      } catch (e) {}

      const access = getUserModuleAccess({ perfil: perfilReal, cargo: cargoReal, ...meta }, userPerfilObj)

      // Só vai direto para a Agenda Digital se o perfil tiver EXCLUSIVAMENTE o módulo Agenda Digital liberado
      if (access.onlyAgendaDigital) {
        const dest = getAgendaDigitalDestination({
          perfil: perfilReal,
          cargo: cargoReal,
          aluno_id: meta.aluno_id,
          responsavel_id: meta.responsavel_id,
          hasDualRole: isAlsoFamily
        })
        navigateSafely(dest)
        return
      }

      // Se tiver apenas 1 outro módulo liberado (ex: ERP):
      if (access.totalModules === 1) {
        const dest = getInitialRouteForUser({ perfil: perfilReal, cargo: cargoReal, ...meta }, userPerfilObj)
        navigateSafely(dest)
        return
      }

      // 3. Múltiplos módulos liberados: habilita tela de escolha de sistema (web e mobile)
      setPendingAuth({
        id: userObj.id,
        nome: userObj.nome,
        cargo: cargoReal,
        perfil: perfilReal,
        aluno_id: meta.aluno_id,
        responsavel_id: meta.responsavel_id,
        hasDualRole: isAlsoFamily
      })
      if (userPerfilObj) {
        setProfileData(userPerfilObj)
      }
      setHasDualRole(isAlsoFamily)
      setStep('choose_system')
      setLoginLoading(false)
      return
    } catch (err: any) {
      setLoginLoading(false)
      setLoginError(err?.message || 'Erro ao inicializar sessão do usuário.')
      console.error('Pós-login falhou:', err)
    }
  }

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    const q = faQuery.trim().toLowerCase()
    if (!q) { setFaError('Informe seu e-mail cadastrado.'); return }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
    if (!emailRegex.test(q)) {
      setFaError('Informe um e-mail válido (ex: seu.nome@exemplo.com).')
      return
    }
    if (isTurnstileClientEnabled() && !faCaptchaToken) {
      setFaError('Aguarde ou conclua a verificação de segurança antes de enviar o código.')
      return
    }
    setFaLoading(true); setFaError(''); setFaAlreadyConfiguredUser(null)
    
    try {
      const res = await fetch('/api/auth/first-access/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, captchaToken: faCaptchaToken || undefined })
      })

      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        if (data.alreadyConfigured && data.user) {
          setFaAlreadyConfiguredUser(data.user)
          setFaError(data.error || 'Sua senha já foi configurada para este cadastro.')
          setFaCaptchaToken(null)
          setFaCaptchaResetKey(k => k + 1)
          return
        }
        throw new Error(data.error || 'Nenhum cadastro encontrado. Verifique com a secretaria escolar.')
      }

      setFaCaptchaToken(null)
      setFaCaptchaResetKey(k => k + 1)
      setResendCaptchaToken(null)
      setResendCaptchaResetKey(k => k + 1)
      setFaUser(data.user)
      setFaOtpToken(data.otpToken || '')
      setFaEmailMasked(data.emailMasked || '')
      setFaIsParentEmail(Boolean(data.isParentEmail))
      setFaParentName(data.parentName || '')
      setFaOtpDigits(['', '', '', '', '', ''])
      setFaOtpCooldown(data.cooldownSeconds || 60)
      setFaOtpError('')
      setFaResendSuccess('')
      setStep('first_access_otp')
      setTimeout(() => {
        otpInputRefs.current[0]?.focus()
      }, 250)
    } catch (err: any) {
      setFaError(err.message)
      setFaCaptchaToken(null)
      setFaCaptchaResetKey(k => k + 1)
    } finally {
      setFaLoading(false)
    }
  }

  const handleOtpDigitChange = (index: number, val: string) => {
    const clean = val.replace(/\D/g, '')

    // Se o usuário colou múltiplos dígitos de uma vez (ex: colou os 6 dígitos do e-mail)
    if (clean.length > 1) {
      const pasted = clean.slice(0, 6).split('')
      const nextArr = [...faOtpDigits]
      pasted.forEach((ch, idx) => {
        if (index + idx < 6) nextArr[index + idx] = ch
      })
      setFaOtpDigits(nextArr)
      setFaOtpError('')
      const nextIdx = Math.min(5, index + pasted.length)
      otpInputRefs.current[nextIdx]?.focus()
      if (nextArr.every(d => d !== '')) {
        handleVerifyOtpDirect(nextArr.join(''))
      }
      return
    }

    const nextArr = [...faOtpDigits]
    nextArr[index] = clean ? clean[clean.length - 1] : ''
    setFaOtpDigits(nextArr)
    setFaOtpError('')

    if (clean && index < 5) {
      otpInputRefs.current[index + 1]?.focus()
    }

    if (clean && index === 5 && nextArr.every(d => d !== '')) {
      handleVerifyOtpDirect(nextArr.join(''))
    }
  }

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (!faOtpDigits[index] && index > 0) {
        otpInputRefs.current[index - 1]?.focus()
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      otpInputRefs.current[index - 1]?.focus()
    } else if (e.key === 'ArrowRight' && index < 5) {
      otpInputRefs.current[index + 1]?.focus()
    }
  }

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain')
    const digits = text.replace(/\D/g, '').slice(0, 6).split('')
    if (digits.length === 0) return

    const nextArr = [...faOtpDigits]
    digits.forEach((d, idx) => {
      if (idx < 6) nextArr[idx] = d
    })
    setFaOtpDigits(nextArr)
    setFaOtpError('')
    const nextIdx = Math.min(5, digits.length)
    otpInputRefs.current[nextIdx]?.focus()

    if (nextArr.every(d => d !== '')) {
      handleVerifyOtpDirect(nextArr.join(''))
    }
  }

  const handleVerifyOtpDirect = async (codeOverride?: string) => {
    const code = codeOverride || faOtpDigits.join('')
    if (code.length < 6) {
      setFaOtpError('Digite o código de 6 dígitos completo.')
      return
    }

    setFaOtpLoading(true)
    setFaOtpError('')

    try {
      const res = await fetch('/api/auth/first-access/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          otpToken: faOtpToken,
          code,
        }),
      })

      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        if (data.nextOtpToken) {
          setFaOtpToken(data.nextOtpToken)
        }
        throw new Error(data.error || 'Código incorreto ou expirado.')
      }

      setFaCreationToken(data.creationToken)
      if (data.user) setFaUser(data.user)
      setStep('first_access_create')
      setNewPass('')
      setConfirmPass('')
      setCreateError('')
    } catch (err: any) {
      setFaOtpError(err.message)
    } finally {
      setFaOtpLoading(false)
    }
  }

  const handleResendOtp = async () => {
    if (faOtpCooldown > 0 || faResendLoading) return
    if (isTurnstileClientEnabled() && !resendCaptchaToken) {
      setFaOtpError('Aguarde ou conclua a verificação de segurança antes de reenviar o código.')
      return
    }
    setFaResendLoading(true)
    setFaOtpError('')
    setFaResendSuccess('')

    try {
      const res = await fetch('/api/auth/first-access/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: faQuery.trim().toLowerCase(),
          captchaToken: resendCaptchaToken || undefined,
        }),
      })

      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        throw new Error(data.error || 'Falha ao reenviar código.')
      }

      setResendCaptchaToken(null)
      setResendCaptchaResetKey(k => k + 1)
      setFaOtpToken(data.otpToken)
      setFaOtpDigits(['', '', '', '', '', ''])
      setFaOtpCooldown(data.cooldownSeconds || 60)
      setFaResendSuccess('Novo código enviado com sucesso para seu e-mail!')
      setTimeout(() => setFaResendSuccess(''), 4000)
      setTimeout(() => otpInputRefs.current[0]?.focus(), 150)
    } catch (err: any) {
      setFaOtpError(err.message)
      setResendCaptchaToken(null)
      setResendCaptchaResetKey(k => k + 1)
    } finally {
      setFaResendLoading(false)
    }
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPass.length < 6) { setCreateError('Mínimo 6 caracteres.'); return }
    if (newPass !== confirmPass) { setCreateError('As senhas não coincidem.'); return }
    setCreateLoading(true); setCreateError('')
    
    try {
      const passRes = await fetch('/api/auth/first-access/create-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          creationToken: faCreationToken, 
          newPass,
        })
      })
      
      const passData = await passRes.json().catch(() => ({}))
      if (!passRes.ok) {
        throw new Error(passData.error || 'Erro ao sincronizar senha com servidor.')
      }

      setCreateLoading(false)
      setCreateSuccess(true)
      await new Promise(r => setTimeout(r, 2200))
      
      setStep('login')
      const loginId = passData.loginIdentifier || faUser?.email || faUser?.matricula || ''
      setEmail(loginId)
      setPassword('')
      goLogin()
    } catch (err: any) {
      console.error("Setup erro:", err)
      setCreateLoading(false)
      setCreateError(err.message || 'Erro ao sincronizar senha com servidor.')
    }
  }

  const goLogin = () => { 
    setStep('login'); 
    setFaError(''); 
    setFaQuery(''); 
    setFaUser(null); 
    setNewPass(''); 
    setConfirmPass(''); 
    setCreateError(''); 
    setCreateSuccess(false); 
    setFaRegEmail(''); 
    setFaAlreadyConfiguredUser(null);
    setFaOtpToken('');
    setFaCreationToken('');
    setFaEmailMasked('');
    setFaIsParentEmail(false);
    setFaParentName('');
    setFaOtpDigits(['', '', '', '', '', '']);
    setFaOtpCooldown(0);
    setFaOtpError('');
    setFaResendLoading(false);
    setFaResendSuccess('');
  }

  const handleSetupMaster = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!setupNome || !setupEmail || !setupPass) return
    setSetupLoading(true)
    await new Promise(r => setTimeout(r, 1500))

    const newId = 'master-' + Math.random().toString(36).substring(2, 9)
    const newUser = {
      id: newId,
      nome: setupNome,
      email: setupEmail,
      cargo: 'Administrador Master',
      perfil: 'Diretor Geral',
      status: 'ativo',
      twofa: false,
      ultimoAcesso: 'Agora',
      senha: setupPass,
    }

    // Salvar na API
    try {
      const res = await fetch('/api/configuracoes/usuarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newUser)
      })
      if (!res.ok) {
         setSetupLoading(false)
         const err = await res.json()
         alert('Falha ao salvar Administrador: ' + err.error)
         return;
      }
    } catch(err) { 
      console.error('Erro ao salvar admin no banco', err);
      setSetupLoading(false)
      alert('Erro critico da rede localizando API!')
      return;
    }

    setSetupLoading(false)
    setIsSystemEmpty(false)
    setStep('login')
    setEmail(setupEmail)
  }

  // ── shared styles
  const cardStyle: React.CSSProperties = { padding:'36px', borderRadius:28, background:'linear-gradient(145deg, rgba(59, 130, 246, 0.1) 0%, rgba(37, 99, 235, 0.05) 100%)', border:'1px solid rgba(96, 165, 250, 0.2)', backdropFilter:'blur(24px)', WebkitBackdropFilter:'blur(24px)', boxShadow:'0 32px 80px rgba(0,0,0,0.4), inset 0 1px 1px rgba(255,255,255,0.1)', colorScheme: 'dark' }
  const baseInputStyle: React.CSSProperties = { width:'100%', padding:'15px 16px 15px 46px', borderRadius:14, background:'rgba(15, 23, 42, 0.65)', border:'1px solid rgba(255, 255, 255, 0.12)', color:'#fff', fontSize:14, outline:'none', transition:'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)', fontFamily:"'Inter',sans-serif", boxShadow:'inset 0 2px 4px rgba(0,0,0,0.2)', colorScheme: 'dark' }
  const btnBase = (disabled: boolean): React.CSSProperties => ({
    position:'relative', padding:'16px', borderRadius:16, width:'100%',
    background: disabled ? 'rgba(255,255,255,0.05)' : 'linear-gradient(135deg, #3b82f6 0%, #6366f1 50%, #8b5cf6 100%)',
    border:'none', color:'#fff', fontSize:15, fontWeight:800,
    cursor: disabled ? 'not-allowed' : 'pointer', overflow:'hidden', letterSpacing:'0.02em',
    fontFamily:"'Outfit',sans-serif", transition:'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    boxShadow: disabled ? 'none' : '0 8px 30px rgba(99,102,241,0.5), inset 0 1px 0 rgba(255,255,255,0.2)',
  })
  const focusOn  = (e: React.FocusEvent<HTMLInputElement>) => { e.target.style.borderColor='rgba(96, 165, 250, 0.8)'; e.target.style.boxShadow='0 0 0 4px rgba(96, 165, 250, 0.25), inset 0 2px 4px rgba(0,0,0,0.2)'; e.target.style.background='rgba(15, 23, 42, 0.85)' }
  const focusOff = (e: React.FocusEvent<HTMLInputElement>) => { e.target.style.borderColor='rgba(255, 255, 255, 0.12)'; e.target.style.boxShadow='inset 0 2px 4px rgba(0,0,0,0.2)'; e.target.style.background='rgba(15, 23, 42, 0.65)' }
  const Spinner = () => <div style={{ width:18, height:18, borderRadius:'50%', border:'2px solid rgba(255,255,255,0.2)', borderTopColor:'#fff', animation:'spin 0.8s linear infinite', display:'inline-block' }} />
  const ErrorBox = ({ msg }: { msg: string }) => msg ? <div style={{ padding:'10px 14px', borderRadius:10, background:'rgba(239,68,68,0.08)', border:'1px solid rgba(239,68,68,0.25)', fontSize:13, color:'#f87171', display:'flex', alignItems:'center', gap:8 }}>⚠ {msg}</div> : null
  const ShimmerOverlay = () => <div style={{ position:'absolute', inset:0, background:'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.12) 50%, transparent 100%)', backgroundSize:'200% 100%', animation:'shimmerBtn 2.5s ease-in-out infinite' }} />
  const Label = ({ text }: { text: string }) => <label style={{ display:'block', fontSize:11, fontWeight:700, color:'rgba(255,255,255,0.45)', letterSpacing:'0.08em', textTransform:'uppercase', marginBottom:8 }}>{text}</label>



  // ────────────────────────────────────────────────────────────────
  // STEP: Login
  // ────────────────────────────────────────────────────────────────
  const LoginContent = (
    <div className="login-form-wrapper" style={{ width:'100%', maxWidth:420, position:'relative', zIndex:1, margin: '0 auto' }}>
      


      <div className="login-header-group" style={{ marginBottom:28, textAlign: 'center' }}>

        <h2 className="login-h2" style={{ fontFamily:"'Outfit',sans-serif", fontSize:32, fontWeight:900, color:'#fff', letterSpacing:'-0.02em', marginBottom:0, minHeight: 38 }}>
          {typedText}<span style={{ display:'inline-block', width:3, height:'0.85em', background:'#60a5fa', marginLeft:3, verticalAlign:'middle', animation:'blink 1s step-end infinite', borderRadius:1 }} />
        </h2>
      </div>

      <div className="login-card" style={cardStyle}>
        <form onSubmit={handleLogin} style={{ display:'flex', flexDirection:'column', gap:22 }}>
          <div>
            <Label text="E-mail" />
            <div style={{ position:'relative' }} suppressHydrationWarning>
              <span style={{ position:'absolute', left:16, top:'50%', transform:'translateY(-50%)', fontSize:16, color: '#a78bfa', pointerEvents:'none' }}>✉️</span>
              <input type="email" value={email} onChange={e=>{setEmail(e.target.value);setLoginError('')}} placeholder="seu.email@exemplo.com" autoComplete="email" inputMode="email"
                suppressHydrationWarning
                className="login-input"
                style={{ ...baseInputStyle, paddingLeft: 46, borderColor: loginError&&!email?'rgba(239,68,68,0.5)':'rgba(255,255,255,0.12)' }} onFocus={focusOn} onBlur={focusOff} />
            </div>
          </div>
          <div>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
              <Label text="Senha" />
            </div>
            <div style={{ position:'relative', marginBottom: 8 }} suppressHydrationWarning>
              <span style={{ position:'absolute', left:16, top:'50%', transform:'translateY(-50%)', fontSize:16, color: '#a78bfa', pointerEvents:'none' }}>🔒</span>
              <input type={showPw?'text':'password'} value={password} onChange={e=>{setPassword(e.target.value);setLoginError('')}} placeholder="Digite sua senha" autoComplete="current-password"
                suppressHydrationWarning
                className="login-input"
                style={{ ...baseInputStyle, paddingLeft: 46, paddingRight:46, borderColor: loginError&&!password?'rgba(239,68,68,0.5)':'rgba(255,255,255,0.12)' }} onFocus={focusOn} onBlur={focusOff} />
              <button
                type="button"
                onClick={() => setShowPw(p => !p)}
                onMouseDown={(e) => e.preventDefault()}
                data-no-ripple="true"
                className="no-click-anim"
                aria-label={showPw ? 'Ocultar senha' : 'Ver senha'}
                title={showPw ? 'Ocultar senha' : 'Ver senha'}
                style={{
                  position: 'absolute',
                  right: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  outline: 'none',
                  boxShadow: 'none',
                  cursor: 'pointer',
                  padding: 4,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'rgba(255,255,255,0.5)',
                  zIndex: 10,
                  WebkitTapHighlightColor: 'transparent',
                  userSelect: 'none',
                  transition: 'color 0.2s'
                }}
                onMouseEnter={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.9)')}
                onMouseLeave={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.5)')}
              >
                {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button 
                type="button" 
                onClick={() => {
                  const q = email.trim()
                  router.push(q ? `/esqueci-senha?email=${encodeURIComponent(q)}` : '/esqueci-senha')
                }} 
                style={{ fontSize:13, color:'#fbbf24', background:'none', border:'none', cursor:'pointer', fontWeight:600, position:'relative', zIndex:50, padding: 0, transition:'color 0.2s', letterSpacing:'0.02em' }} 
                onMouseEnter={e=>e.currentTarget.style.color='#fcd34d'} 
                onMouseLeave={e=>e.currentTarget.style.color='#fbbf24'}
              >
                🤔 Esqueci minha senha
              </button>
            </div>
          </div>
          {loginError ? (
            <div style={{ padding: '12px 14px', borderRadius: 12, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', fontSize: 13, color: '#f87171', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>⚠</span>
              <span>{loginError}</span>
            </div>
          ) : null}

          <TurnstileWidget
            theme="dark"
            action="login"
            resetKey={loginCaptchaResetKey}
            onToken={setLoginCaptchaToken}
          />

          <button type="submit" disabled={loginLoading} style={{...btnBase(loginLoading), marginTop: 6, padding: '16px', background: loginLoading ? 'rgba(255,255,255,0.05)' : 'linear-gradient(90deg, #2563eb 0%, #a855f7 100%)', borderRadius: 16, boxShadow: loginLoading ? 'none' : '0 8px 32px rgba(139,92,246,0.4)'}}
            onMouseEnter={e=>{if(!loginLoading){e.currentTarget.style.transform='translateY(-2px)';e.currentTarget.style.boxShadow='0 12px 40px rgba(139,92,246,0.6)'}}}
            onMouseLeave={e=>{e.currentTarget.style.transform='';e.currentTarget.style.boxShadow='0 8px 32px rgba(139,92,246,0.4)'}}>
            {!loginLoading && <ShimmerOverlay />}
            <div style={{ position:'relative', display:'flex', alignItems:'center', justifyContent:'center', gap:10 }}>
              {loginLoading ? <><Spinner /><span>Autenticando...</span></> : <><span style={{ fontSize: 16 }}>Entrar na Plataforma</span><span style={{ fontSize:18 }}>→</span></>}
            </div>
          </button>
        </form>

        {/* Separador + Primeiro Acesso */}
        <div style={{ marginTop:28 }}>
          <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:20 }}>
            <div style={{ flex:1, height:1, background:'rgba(255,255,255,0.08)' }} />
            <span style={{ fontSize:12, color:'rgba(255,255,255,0.3)', fontWeight:700 }}>OU</span>
            <div style={{ flex:1, height:1, background:'rgba(255,255,255,0.08)' }} />
          </div>
          <button type="button" onClick={()=>setStep('first_access_verify')}
            style={{ width:'100%', padding:'16px', borderRadius:16, background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.08)', color:'rgba(255,255,255,0.8)', fontSize:16, fontWeight:700, cursor:'pointer', transition:'all 0.25s', fontFamily:"'Outfit',sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
            onMouseEnter={e=>{e.currentTarget.style.background='rgba(255,255,255,0.06)'}}
            onMouseLeave={e=>{e.currentTarget.style.background='rgba(255,255,255,0.03)'}}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ fontSize: 16 }}>🔑</span>
              </div>
              <span style={{ fontSize: 20 }}>Primeiro Acesso</span>
            </div>
            <span style={{ color: 'rgba(255,255,255,0.3)', fontSize: 20, paddingRight: 4 }}>›</span>
          </button>

          {isSystemEmpty && (
            <button type="button" onClick={()=>setStep('setup_master')}
              style={{ width:'100%', marginTop:12, padding:'14px', borderRadius:14, background:'rgba(16,185,129,0.05)', border:'1px solid rgba(16,185,129,0.2)', color:'#34d399', fontSize:13, fontWeight:800, cursor:'pointer', transition:'all 0.25s', textTransform:'uppercase', letterSpacing:'0.03em' }}
              onMouseEnter={e=>{e.currentTarget.style.background='rgba(16,185,129,0.15)';e.currentTarget.style.transform='translateY(-1px)'}}
              onMouseLeave={e=>{e.currentTarget.style.background='rgba(16,185,129,0.05)';e.currentTarget.style.transform=''}}>
              ⚙️ Configurar Administrador Master
            </button>
          )}
        </div>
      </div>
      
      {/* Bottom Disclaimer Mobile */}
      <div className="mobile-only" style={{ display: 'none', flexDirection: 'column', alignItems: 'center', marginTop: 28, paddingBottom: 24 }}>
        <div style={{ display:'flex', alignItems:'center', gap:8, padding:'6px 14px', borderRadius:100, border:'1px solid rgba(16,185,129,0.25)', background: 'rgba(16,185,129,0.08)', marginBottom: 28 }}>
          <div style={{ width:6, height:6, borderRadius:'50%', background:'#10b981', boxShadow:'0 0 8px #10b981' }} />
          <span style={{ fontSize:11, color:'#34d399', fontWeight:800, letterSpacing:'0.08em' }}>SISTEMA SEGURO</span>
        </div>
        <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)', margin: 0, textAlign: 'center', lineHeight: 1.6 }}>
          Desenvolvido por Ivan Rossi<br/>
          © 2026 Todos os direitos reservados
        </p>
      </div>

      <div className="hide-on-mobile" style={{ marginTop:28, textAlign:'center' }}>
        <p style={{ fontSize:11, color:'rgba(255,255,255,0.65)', lineHeight: 1.6 }}>
          Desenvolvido por Ivan Rossi<br/>
          © 2026 Todos os direitos reservados
        </p>
      </div>
    </div>
  )

  // ────────────────────────────────────────────────────────────────
  // STEP: Primeiro Acesso — Verificação
  // ────────────────────────────────────────────────────────────────
  const FirstAccessVerify = (
    <div className="login-form-wrapper" style={{ width:'100%', maxWidth:420, position:'relative', zIndex:1, animation:'fadeSlideIn 0.35s ease-out both' }}>
      <motion.button 
        type="button" 
        onClick={() => {
          const userEmail = (faAlreadyConfiguredUser?.email || (faQuery.includes('@') ? faQuery.trim() : '')).trim()
          if (userEmail) {
            setEmail(userEmail)
          }
          goLogin()
        }} 
        whileHover={{ scale: 1.05, backgroundColor: 'rgba(255,255,255,0.15)', borderColor: 'rgba(255,255,255,0.3)' }}
        whileTap={{ scale: 0.95 }}
        style={{ 
          display:'inline-flex', alignItems:'center', gap:8, 
          fontSize:13, color:'white', fontWeight:700, letterSpacing: '0.02em',
          background:'rgba(255,255,255,0.08)', 
          border:'1px solid rgba(255,255,255,0.15)', 
          backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
          padding: '8px 18px', borderRadius: 100,
          cursor:'pointer', marginBottom:32, transition:'all 0.3s ease',
          boxShadow: '0 8px 16px rgba(0,0,0,0.15), inset 0 1px 0 rgba(255,255,255,0.1)'
        }}
      >
        <span style={{ fontSize: 16, transition: 'transform 0.2s ease' }} className="back-arrow">←</span> Voltar ao login
      </motion.button>
      <style dangerouslySetInnerHTML={{__html: `button:hover .back-arrow { transform: translateX(-3px); }`}} />
      <div style={{ marginBottom:32 }}>
        <div style={{ display:'inline-flex', alignItems:'center', gap:8, padding:'5px 14px', borderRadius:100, background: 'rgba(139,92,246,0.1)', border: '1px solid rgba(139,92,246,0.25)', marginBottom:20 }}>
          <span>🔑</span><span style={{ fontSize:11, fontWeight:700, color: '#a78bfa', letterSpacing:'0.06em' }}>PRIMEIRO ACESSO</span>
        </div>
        <h2 style={{ fontFamily:"'Outfit',sans-serif", fontSize:30, fontWeight:900, color:'#fff', letterSpacing:'-0.02em', marginBottom:8 }}>Primeiro Acesso</h2>
        <p style={{ fontSize:14, color:'rgba(255,255,255,0.35)', lineHeight:1.6 }}>Informe seu <strong style={{ color:'rgba(255,255,255,0.6)' }}>e-mail cadastrado</strong> na escola para receber o código seguro de ativação.</p>
      </div>
      <div className="login-card" style={cardStyle}>
        <form onSubmit={handleVerify} style={{ display:'flex', flexDirection:'column', gap:20 }}>
          <div>
            <Label text="E-mail Cadastrado" />
            <div style={{ position:'relative' }} suppressHydrationWarning>
              <span style={{ position:'absolute', left:14, top:'50%', transform:'translateY(-50%)', fontSize:15, opacity:0.4, pointerEvents:'none' }}>✉️</span>
              <input type="email" value={faQuery} onChange={e=>{setFaQuery(e.target.value);setFaError('');setFaAlreadyConfiguredUser(null)}} placeholder="seu.email@exemplo.com" autoFocus autoComplete="email" inputMode="email" suppressHydrationWarning
                className="login-input"
                style={baseInputStyle} onFocus={focusOn} onBlur={focusOff} />
            </div>
            <p style={{ fontSize:11, color:'rgba(255,255,255,0.2)', marginTop:8 }}>O código de ativação de 6 dígitos será enviado para este e-mail registrado na escola.</p>
          </div>
          {faAlreadyConfiguredUser ? (
            <div style={{ padding: '14px 16px', borderRadius: 14, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13, color: '#f87171', lineHeight: 1.5 }}>
                <span style={{ fontSize: 18 }}>⚠️</span>
                <div>
                  <strong>Sua senha já foi configurada para este cadastro.</strong>
                  <p style={{ margin: '4px 0 0', fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>
                    {faAlreadyConfiguredUser.nome ? `${faAlreadyConfiguredUser.nome} (${faAlreadyConfiguredUser.cargo || 'Usuário'}): ` : ''}
                    Você pode acessar pelo Login normal com sua senha ou solicitar a redefinição por e-mail em &quot;Esqueci minha senha&quot;.
                  </p>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 4 }}>
                <button 
                  type="button" 
                  onClick={() => {
                    const userEmail = (faAlreadyConfiguredUser.email || (faQuery.includes('@') ? faQuery.trim() : '')).trim()
                    const fallbackCode = faAlreadyConfiguredUser.matricula || faAlreadyConfiguredUser.realId || faAlreadyConfiguredUser.id?.replace(/^aluno-/, '')
                    const loginValue = userEmail || fallbackCode || faQuery.trim()
                    setEmail(loginValue)
                    goLogin()
                  }}
                  style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(59,130,246,0.15)', border: '1px solid rgba(59,130,246,0.3)', color: '#93c5fd', fontSize: 12, fontWeight: 700, cursor: 'pointer', transition: 'all 0.2s' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(59,130,246,0.25)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'rgba(59,130,246,0.15)'}
                >
                  🔑 Fazer Login
                </button>
                <button 
                  type="button" 
                  onClick={() => {
                    const targetEmail = faAlreadyConfiguredUser.email || (faQuery.includes('@') ? faQuery.trim() : '')
                    const url = targetEmail ? `/esqueci-senha?email=${encodeURIComponent(targetEmail)}` : '/esqueci-senha'
                    router.push(url)
                  }}
                  style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(245,158,11,0.15)', border: '1px solid rgba(245,158,11,0.3)', color: '#fbbf24', fontSize: 12, fontWeight: 700, cursor: 'pointer', transition: 'all 0.2s' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(245,158,11,0.25)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'rgba(245,158,11,0.15)'}
                >
                  ✉️ Esqueci Minha Senha
                </button>
              </div>
            </div>
          ) : (
            <ErrorBox msg={faError} />
          )}
          <TurnstileWidget
            theme="dark"
            action="first_access_otp"
            resetKey={faCaptchaResetKey}
            onToken={setFaCaptchaToken}
          />
          <button type="submit" disabled={faLoading||!faQuery.trim()} style={btnBase(faLoading||!faQuery.trim())}
            onMouseEnter={e=>{if(!faLoading){e.currentTarget.style.transform='translateY(-2px)'}}}
            onMouseLeave={e=>{e.currentTarget.style.transform=''}}>
            {!(faLoading||!faQuery.trim()) && <ShimmerOverlay />}
            <div style={{ position:'relative', display:'flex', alignItems:'center', justifyContent:'center', gap:10 }}>
              {faLoading ? <><Spinner /><span>Enviando código...</span></> : <><span>Enviar Código de Acesso</span><span>→</span></>}
            </div>
          </button>
        </form>
        {/* Hint para segurança */}
        <div style={{ marginTop:20, padding:'12px 16px', borderRadius:12, background:'rgba(59,130,246,0.05)', border:'1px solid rgba(59,130,246,0.15)' }}>
          <div style={{ fontSize:11, fontWeight:700, color:'rgba(59,130,246,0.7)', marginBottom:4, letterSpacing:'0.06em' }}>🛡️ ATIVAÇÃO SEGURA COM OTP</div>
          <div style={{ fontSize:12, color:'rgba(255,255,255,0.35)', lineHeight:1.5 }}>
            Um código numérico de 6 dígitos será despachado ao e-mail cadastrado para garantir que apenas o titular crie a senha.
          </div>
        </div>
      </div>
      <div style={{ marginTop:24, textAlign:'center' }}>
        <p style={{ fontSize:12, color:'rgba(255,255,255,0.2)' }}>Não encontrou seu cadastro? <button type="button" style={{ background:'none', border:'none', color:'rgba(100,160,255,0.6)', cursor:'pointer', fontSize:12, fontWeight:600 }}>Fale com a secretaria</button></p>
      </div>
    </div>
  )

  // ────────────────────────────────────────────────────────────────
  // STEP: Primeiro Acesso — Validação OTP (Código de 6 Dígitos)
  // ────────────────────────────────────────────────────────────────
  const FirstAccessOtp = (
    <div className="login-form-wrapper" style={{ width:'100%', maxWidth:440, position:'relative', zIndex:1, animation:'fadeSlideIn 0.35s ease-out both' }}>
      <button 
        type="button" 
        onClick={() => { setStep('first_access_verify'); setFaOtpError(''); }} 
        style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:13, color:'rgba(255,255,255,0.4)', background:'none', border:'none', cursor:'pointer', marginBottom:28, fontWeight:600 }}
        onMouseEnter={e=>(e.currentTarget.style.color='rgba(255,255,255,0.75)')} 
        onMouseLeave={e=>(e.currentTarget.style.color='rgba(255,255,255,0.4)')}
      >
        ← Alterar e-mail ou código
      </button>

      <div style={{ marginBottom:28 }}>
        <div style={{ display:'inline-flex', alignItems:'center', gap:8, padding:'5px 14px', borderRadius:100, background: 'rgba(59,130,246,0.1)', border: '1px solid rgba(59,130,246,0.25)', marginBottom:16 }}>
          <span>✉️</span>
          <span style={{ fontSize:11, fontWeight:700, color: '#60a5fa', letterSpacing:'0.06em' }}>CÓDIGO DE SEGURANÇA</span>
        </div>
        <h2 style={{ fontFamily:"'Outfit',sans-serif", fontSize:28, fontWeight:900, color:'#fff', letterSpacing:'-0.02em', marginBottom:8 }}>
          Verifique seu e-mail
        </h2>
        <p style={{ fontSize:14, color:'rgba(255,255,255,0.45)', lineHeight:1.6, margin:0 }}>
          Enviamos um código de segurança de 6 dígitos para:
        </p>
        <div style={{ marginTop:8, display:'inline-flex', alignItems:'center', gap:8, padding:'6px 14px', borderRadius:10, background:'rgba(59,130,246,0.1)', border: '1px solid rgba(59,130,246,0.25)' }}>
          <span style={{ fontSize:14 }}>📬</span>
          <strong style={{ color:'#93c5fd', fontSize:14, letterSpacing:'0.02em' }}>{faEmailMasked || faUser?.email}</strong>
        </div>
        {faIsParentEmail && (
          <div style={{ marginTop:8, display:'flex', alignItems:'center', gap:6, fontSize:12, color:'rgba(255,255,255,0.5)' }}>
            <span>👨‍👩‍👧</span>
            <span>E-mail do responsável: <strong style={{ color:'rgba(255,255,255,0.8)' }}>{faParentName}</strong></span>
          </div>
        )}
      </div>

      <div className="login-card" style={cardStyle}>
        <form onSubmit={(e) => { e.preventDefault(); handleVerifyOtpDirect(); }} style={{ display:'flex', flexDirection:'column', gap:20 }}>
          <div>
            <Label text="Código de Confirmação (6 dígitos)" />
            
            {/* 6 Inputs Modernos */}
            <div style={{ display:'flex', gap:8, justifyContent:'space-between', marginTop:10 }} onPaste={handleOtpPaste}>
              {faOtpDigits.map((digit, idx) => {
                const isFilled = digit !== ''
                return (
                  <input
                    key={idx}
                    ref={el => { otpInputRefs.current[idx] = el }}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={1}
                    value={digit}
                    onChange={e => handleOtpDigitChange(idx, e.target.value)}
                    onKeyDown={e => handleOtpKeyDown(idx, e)}
                    disabled={faOtpLoading}
                    autoComplete="one-time-code"
                    style={{
                      flex: 1,
                      maxWidth: 54,
                      height: 60,
                      borderRadius: 14,
                      textAlign: 'center',
                      fontSize: 24,
                      fontWeight: 800,
                      fontFamily: 'monospace',
                      color: '#ffffff',
                      background: isFilled ? 'rgba(59,130,246,0.12)' : 'rgba(255,255,255,0.04)',
                      border: isFilled ? '1.5px solid rgba(59,130,246,0.6)' : '1.5px solid rgba(255,255,255,0.12)',
                      outline: 'none',
                      transition: 'all 0.2s',
                      boxShadow: isFilled ? '0 0 14px rgba(59,130,246,0.2)' : 'none',
                    }}
                    onFocus={e => {
                      e.currentTarget.style.borderColor = '#3b82f6'
                      e.currentTarget.style.boxShadow = '0 0 16px rgba(59,130,246,0.4)'
                      e.currentTarget.select()
                    }}
                    onBlur={e => {
                      e.currentTarget.style.borderColor = isFilled ? 'rgba(59,130,246,0.6)' : 'rgba(255,255,255,0.12)'
                      e.currentTarget.style.boxShadow = isFilled ? '0 0 14px rgba(59,130,246,0.2)' : 'none'
                    }}
                  />
                )
              })}
            </div>
            
            <p style={{ fontSize:11, color:'rgba(255,255,255,0.3)', marginTop:10, textAlign:'center' }}>
              Dica: você pode colar os 6 dígitos diretamente do seu e-mail.
            </p>
          </div>

          {faResendSuccess && (
            <div style={{ padding:'10px 14px', borderRadius:10, background:'rgba(16,185,129,0.1)', border:'1px solid rgba(16,185,129,0.25)', color:'#34d399', fontSize:12, fontWeight:600, display:'flex', alignItems:'center', gap:8 }}>
              <span>✓</span>
              <span>{faResendSuccess}</span>
            </div>
          )}

          <ErrorBox msg={faOtpError} />

          <button
            type="submit"
            disabled={faOtpLoading || faOtpDigits.some(d => d === '')}
            style={btnBase(faOtpLoading || faOtpDigits.some(d => d === ''))}
            onMouseEnter={e => { if (!faOtpLoading && faOtpDigits.every(d => d !== '')) e.currentTarget.style.transform = 'translateY(-2px)' }}
            onMouseLeave={e => { e.currentTarget.style.transform = '' }}
          >
            {!(faOtpLoading || faOtpDigits.some(d => d === '')) && <ShimmerOverlay />}
            <div style={{ position:'relative', display:'flex', alignItems:'center', justifyContent:'center', gap:10 }}>
              {faOtpLoading ? (
                <>
                  <Spinner />
                  <span>Validando Código...</span>
                </>
              ) : (
                <>
                  <span>Validar Código</span>
                  <span>→</span>
                </>
              )}
            </div>
          </button>

          {/* Reenviar código */}
          <div style={{ textAlign:'center', marginTop:4 }}>
            {faOtpCooldown > 0 ? (
              <span style={{ fontSize:12, color:'rgba(255,255,255,0.35)', fontWeight:500, display:'inline-flex', alignItems:'center', gap:6 }}>
                <span>⏱️</span>
                <span>Reenviar novo código em <strong style={{ color:'rgba(255,255,255,0.65)' }}>{faOtpCooldown}s</strong></span>
              </span>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, width: '100%' }}>
                <TurnstileWidget
                  theme="dark"
                  action="first_access_resend"
                  resetKey={resendCaptchaResetKey}
                  onToken={setResendCaptchaToken}
                />
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={faResendLoading}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#60a5fa',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 12px',
                    borderRadius: 8,
                    transition: 'all 0.2s',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'rgba(59,130,246,0.1)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'none')}
                >
                  {faResendLoading ? <Spinner /> : <span>🔄</span>}
                  <span>Não recebeu? Reenviar código</span>
                </button>
              </div>
            )}
          </div>
        </form>

        {/* Dica de entregabilidade */}
        <div style={{ marginTop:20, padding:'12px 14px', borderRadius:12, background:'rgba(255,255,255,0.02)', border:'1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ fontSize:11, fontWeight:700, color:'rgba(255,255,255,0.5)', marginBottom:4, display:'flex', alignItems:'center', gap:6 }}>
            <span>💡</span>
            <span>NÃO ENCONTROU O E-MAIL?</span>
          </div>
          <p style={{ margin:0, fontSize:12, color:'rgba(255,255,255,0.3)', lineHeight:1.5 }}>
            Verifique também a sua caixa de <strong>Spam</strong> ou <strong>Lixo Eletrônico</strong>. Se seu e-mail mudou, procure a secretaria escolar.
          </p>
        </div>
      </div>
    </div>
  )

  // ────────────────────────────────────────────────────────────────
  // STEP: Primeiro Acesso — Criar Senha
  // ────────────────────────────────────────────────────────────────
  const FirstAccessCreate = (
    <div className="login-form-wrapper" style={{ width:'100%', maxWidth:440, position:'relative', zIndex:1, animation:'fadeSlideIn 0.35s ease-out both' }}>
      <button type="button" onClick={()=>setStep('first_access_otp')} style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:13, color:'rgba(255,255,255,0.4)', background:'none', border:'none', cursor:'pointer', marginBottom:32, fontWeight:600 }}
        onMouseEnter={e=>(e.currentTarget.style.color='rgba(255,255,255,0.75)')} onMouseLeave={e=>(e.currentTarget.style.color='rgba(255,255,255,0.4)')}>← Voltar ao código</button>
      <div style={{ marginBottom:28 }}>
        <div style={{ display:'inline-flex', alignItems:'center', gap:8, padding:'5px 14px', borderRadius:100, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', marginBottom:20 }}>
          <span>✅</span><span style={{ fontSize:11, fontWeight:700, color: '#34d399', letterSpacing:'0.06em' }}>IDENTIDADE CONFIRMADA</span>
        </div>
        {/* Usuário autenticado */}
        <div style={{ display:'flex', alignItems:'center', gap:14, padding:'16px 18px', borderRadius:14, background:'rgba(16,185,129,0.05)', border:'1px solid rgba(16,185,129,0.15)', marginBottom:20 }}>
          <div style={{ width:44, height:44, borderRadius:13, background:'linear-gradient(135deg,#10b981,#059669)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:18, fontWeight:900, color:'#fff', flexShrink:0 }}>{faUser?.nome?.[0] || 'U'}</div>
          <div>
            <div style={{ fontSize:15, fontWeight:800, color:'#fff' }}>{faUser?.nome}</div>
            <div style={{ fontSize:12, color:'rgba(255,255,255,0.4)' }}>{faUser?.cargo} • {faEmailMasked || faUser?.email}</div>
          </div>
          <span style={{ marginLeft:'auto', fontSize:20 }}>👍</span>
        </div>
        <h2 style={{ fontFamily:"'Outfit',sans-serif", fontSize:28, fontWeight:900, color:'#fff', marginBottom:6 }}>Crie sua senha</h2>
        <p style={{ fontSize:14, color:'rgba(255,255,255,0.35)' }}>Defina uma senha segura para acessar a plataforma.</p>
      </div>

      <div className="login-card" style={cardStyle}>
        {createSuccess ? (
          <div style={{ textAlign:'center', padding:'20px 0' }}>
            <div style={{ fontSize:52, marginBottom:16 }}>🎉</div>
            <div style={{ fontFamily:"'Outfit',sans-serif", fontSize:22, fontWeight:900, color:'#fff', marginBottom:8 }}>Senha criada com sucesso!</div>
            <p style={{ fontSize:14, color:'rgba(255,255,255,0.4)' }}>Redirecionando para o login seguro...</p>
            <div style={{ marginTop:20, height:3, borderRadius:2, background:'rgba(255,255,255,0.1)', overflow:'hidden' }}>
              <div style={{ height:'100%', borderRadius:2, background:'linear-gradient(90deg,#10b981,#3b82f6)', width:'100%', animation:'progressFill 2.2s linear forwards' }} />
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreate} style={{ display:'flex', flexDirection:'column', gap:18 }}>
            {faUser?.email && (
              <div style={{ padding:'10px 14px', borderRadius:10, background:'rgba(59,130,246,0.08)', border:'1px solid rgba(59,130,246,0.2)', fontSize:12, color:'rgba(255,255,255,0.6)' }}>
                Seu login será realizado com o seu e-mail: <strong style={{ color:'#93c5fd' }}>{faUser.email}</strong>
              </div>
            )}
            {/* Nova senha */}
            <div>
              <Label text="Nova Senha" />
              <div style={{ position:'relative' }} suppressHydrationWarning>
                <span style={{ position:'absolute', left:14, top:'50%', transform:'translateY(-50%)', fontSize:15, opacity:0.4, pointerEvents:'none' }}>🔒</span>
                <input type={showNewPw?'text':'password'} value={newPass} onChange={e=>{setNewPass(e.target.value);setCreateError('')}} placeholder="Mínimo 6 caracteres" suppressHydrationWarning
                  className="login-input"
                  style={{ ...baseInputStyle, paddingRight:44 }} onFocus={focusOn} onBlur={focusOff} />
                <button
                  type="button"
                  onClick={() => setShowNewPw(p => !p)}
                  onMouseDown={(e) => e.preventDefault()}
                  data-no-ripple="true"
                  className="no-click-anim"
                  aria-label={showNewPw ? 'Ocultar senha' : 'Ver senha'}
                  title={showNewPw ? 'Ocultar senha' : 'Ver senha'}
                  style={{
                    position: 'absolute',
                    right: 14,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    outline: 'none',
                    boxShadow: 'none',
                    cursor: 'pointer',
                    padding: 4,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'rgba(255,255,255,0.5)',
                    zIndex: 10,
                    WebkitTapHighlightColor: 'transparent',
                    userSelect: 'none',
                    transition: 'color 0.2s'
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.9)')}
                  onMouseLeave={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.5)')}
                >
                  {showNewPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {newPass.length > 0 && (
                <div style={{ marginTop:8 }}>
                  <div style={{ height:4, borderRadius:2, background:'rgba(255,255,255,0.08)', overflow:'hidden' }}>
                    <div style={{ height:'100%', borderRadius:2, background:strength.color, width:`${strength.pct}%`, transition:'all 0.4s' }} />
                  </div>
                  <div style={{ fontSize:11, color:strength.color, fontWeight:700, marginTop:4 }}>{strength.label}</div>
                </div>
              )}
            </div>
            {/* Confirmar */}
            <div>
              <Label text="Confirmar Senha" />
              <div style={{ position:'relative' }} suppressHydrationWarning>
                <span style={{ position:'absolute', left:14, top:'50%', transform:'translateY(-50%)', fontSize:15, opacity:0.4, pointerEvents:'none' }}>🔒</span>
                <input type={showConfPw?'text':'password'} value={confirmPass} onChange={e=>{setConfirmPass(e.target.value);setCreateError('')}} placeholder="Repita a senha" suppressHydrationWarning
                  className="login-input"
                  style={{ ...baseInputStyle, paddingRight:44, borderColor: confirmPass&&confirmPass!==newPass?'rgba(239,68,68,0.5)':'rgba(255,255,255,0.12)' }} onFocus={focusOn} onBlur={focusOff} />
                <button
                  type="button"
                  onClick={() => setShowConfPw(p => !p)}
                  onMouseDown={(e) => e.preventDefault()}
                  data-no-ripple="true"
                  className="no-click-anim"
                  aria-label={showConfPw ? 'Ocultar senha' : 'Ver senha'}
                  title={showConfPw ? 'Ocultar senha' : 'Ver senha'}
                  style={{
                    position: 'absolute',
                    right: 14,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    outline: 'none',
                    boxShadow: 'none',
                    cursor: 'pointer',
                    padding: 4,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'rgba(255,255,255,0.5)',
                    zIndex: 10,
                    WebkitTapHighlightColor: 'transparent',
                    userSelect: 'none',
                    transition: 'color 0.2s'
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.9)')}
                  onMouseLeave={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.5)')}
                >
                  {showConfPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {confirmPass && (
                <div style={{ fontSize:11, marginTop:5, color: confirmPass===newPass?'#34d399':'#f87171' }}>
                  {confirmPass===newPass ? '✓ Senhas coincidem' : '⚠ Senhas não coincidem'}
                </div>
              )}
            </div>
            {/* Requisitos */}
            <div style={{ padding:'12px 14px', borderRadius:10, background:'rgba(255,255,255,0.02)', border:'1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ fontSize:10, fontWeight:700, color:'rgba(255,255,255,0.3)', letterSpacing:'0.08em', marginBottom:8 }}>REQUISITOS</div>
              <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                {[
                  { label:'Mínimo 6 caracteres', ok: newPass.length>=6 },
                ].map(r => (
                  <div key={r.label} style={{ display:'flex', alignItems:'center', gap:8, fontSize:12 }}>
                    <span style={{ color: !newPass.length?'rgba(255,255,255,0.2)':r.ok?'#10b981':'#ef4444' }}>{!newPass.length?'○':r.ok?'✓':'✗'}</span>
                    <span style={{ color: !newPass.length?'rgba(255,255,255,0.25)':r.ok?'rgba(255,255,255,0.6)':'rgba(255,255,255,0.35)' }}>{r.label}</span>
                  </div>
                ))}
              </div>
            </div>
            <ErrorBox msg={createError} />
            <button type="submit" disabled={createLoading||newPass.length<6||newPass!==confirmPass||!faCreationToken} style={btnBase(createLoading||newPass.length<6||newPass!==confirmPass||!faCreationToken)}
              onMouseEnter={e=>{if(!createLoading){e.currentTarget.style.transform='translateY(-2px)'}}}
              onMouseLeave={e=>{e.currentTarget.style.transform=''}}>
              {!(createLoading||newPass.length<6||newPass!==confirmPass||!faCreationToken) && <ShimmerOverlay />}
              <div style={{ position:'relative', display:'flex', alignItems:'center', justifyContent:'center', gap:10 }}>
                {createLoading ? (
                  <><Spinner /><span>Criando acesso...</span></>
                ) : (
                  <><span>🚀 Criar Minha Senha</span></>
                )}
              </div>
            </button>
          </form>
        )}
      </div>
    </div>
  )

  // ────────────────────────────────────────────────────────────────
  // STEP: Configuração Master Inicial
  // ────────────────────────────────────────────────────────────────
  const SetupMasterContent = (
    <div className="login-form-wrapper" style={{ width:'100%', maxWidth:420, position:'relative', zIndex:1, animation:'fadeSlideIn 0.35s ease-out both' }}>
      <motion.button 
        type="button" 
        onClick={goLogin} 
        whileHover={{ scale: 1.05, backgroundColor: 'rgba(255,255,255,0.15)', borderColor: 'rgba(255,255,255,0.3)' }}
        whileTap={{ scale: 0.95 }}
        style={{ 
          display:'inline-flex', alignItems:'center', gap:8, 
          fontSize:13, color:'white', fontWeight:700, letterSpacing: '0.02em',
          background:'rgba(255,255,255,0.08)', 
          border:'1px solid rgba(255,255,255,0.15)', 
          backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
          padding: '8px 18px', borderRadius: 100,
          cursor:'pointer', marginBottom:32, transition:'all 0.3s ease',
          boxShadow: '0 8px 16px rgba(0,0,0,0.15), inset 0 1px 0 rgba(255,255,255,0.1)'
        }}
      >
        <span style={{ fontSize: 16, transition: 'transform 0.2s ease' }} className="back-arrow">←</span> Cancelar setup
      </motion.button>
      <div style={{ marginBottom:32 }}>
        <div style={{ display:'inline-flex', alignItems:'center', gap:8, padding:'5px 14px', borderRadius:100, background:'rgba(16,185,129,0.1)', border:'1px solid rgba(16,185,129,0.25)', marginBottom:20 }}>
          <span style={{ fontSize:10, fontWeight:900, color:'#34d399' }}>SETUP INICIAL</span>
        </div>
        <h2 style={{ fontFamily:"'Outfit',sans-serif", fontSize:30, fontWeight:900, color:'#fff', letterSpacing:'-0.02em', marginBottom:8 }}>Configurar Master</h2>
        <p style={{ fontSize:14, color:'rgba(255,255,255,0.35)', lineHeight:1.6 }}>Crie a primeira conta de Administrador Geral para assumir o controle total do sistema.</p>
      </div>
      <div className="login-card" style={cardStyle}>
        <form onSubmit={handleSetupMaster} style={{ display:'flex', flexDirection:'column', gap:18 }}>
          <div suppressHydrationWarning>
            <Label text="Nome Completo do Administrador" />
            <input type="text" value={setupNome} onChange={e=>setSetupNome(e.target.value)} placeholder="Ex: Administrador Impacto" required suppressHydrationWarning className="login-input" style={baseInputStyle} onFocus={focusOn} onBlur={focusOff} />
          </div>
          <div suppressHydrationWarning>
            <Label text="E-mail de Login Interno" />
            <input type="email" value={setupEmail} disabled suppressHydrationWarning className="login-input" style={{...baseInputStyle, opacity: 0.6, cursor: 'not-allowed'}} />
          </div>
          <div suppressHydrationWarning>
            <Label text="Definir Senha Mestra" />
            <input type="password" value={setupPass} onChange={e=>setSetupPass(e.target.value)} placeholder="••••••••" required suppressHydrationWarning className="login-input" style={baseInputStyle} onFocus={focusOn} onBlur={focusOff} />
          </div>
          <button type="submit" disabled={setupLoading||!setupNome||!setupEmail||setupPass.length<6} style={btnBase(setupLoading||!setupNome||!setupEmail||setupPass.length<6)}
            onMouseEnter={e=>{if(!setupLoading){e.currentTarget.style.transform='translateY(-2px)'}}}
            onMouseLeave={e=>{e.currentTarget.style.transform=''}}>
            <div style={{ position:'relative', display:'flex', alignItems:'center', justifyContent:'center', gap:10 }}>
              {setupLoading ? <><Spinner /><span>Configurando...</span></> : <span>Finalizar Configuração</span>}
            </div>
          </button>
        </form>
      </div>
    </div>
  )

  // ────────────────────────────────────────────────────────────────
  // STEP: Escolher Sistema (ERP vs Agenda)
  // ────────────────────────────────────────────────────────────────
  const greetingFirstName = (() => {
    const raw = pendingAuth?.nome || currentUser?.nome || ''
    if (raw && typeof raw === 'string' && raw.trim()) {
      const clean = raw.replace(/\./g, ' ').trim().split(' ')[0]
      if (clean) return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase()
    }
    if (typeof window !== 'undefined') {
      try {
        const stored = JSON.parse(localStorage.getItem('edu-current-user') || '{}')
        if (stored?.nome && typeof stored.nome === 'string' && stored.nome.trim()) {
          const clean = stored.nome.replace(/\./g, ' ').trim().split(' ')[0]
          if (clean) return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase()
        }
      } catch {}
    }
    return ''
  })()

  const authUser = pendingAuth || currentUser
  const isStudentUser = authUser?.cargo === 'Aluno' || authUser?.perfil === 'Aluno'

  // ────────────────────────────────────────────────────────────────
  // STEP: Escolha do Sistema / Módulo (Design Compacto e Responsivo)
  // ────────────────────────────────────────────────────────────────
  const systemModules = [
    {
      id: 'gestao-escolar',
      title: 'Gestão Escolar',
      subtitle: 'Sistema ERP Principal',
      icon: GraduationCap,
      gradient: 'linear-gradient(135deg, #60a5fa 0%, #3b82f6 50%, #1d4ed8 100%)',
      glowColor: 'rgba(59, 130, 246, 0.45)',
      accentColor: '#3b82f6',
      visible: !isStudentUser && (!profileData || !profileData.bloqueadoGestaoEscolar),
      onClick: () => {
        clearLogoutBarrierSync()
        markExplicitLogin()
        setLoadingSystem('gestao-escolar')
        setTimeout(() => {
          window.location.href = '/dashboard'
        }, 100)
      }
    },
    {
      id: 'agenda-digital',
      title: 'Agenda Digital',
      subtitle: 'Comunicação Diária',
      icon: CalendarDays,
      gradient: 'linear-gradient(135deg, #c084fc 0%, #9333ea 50%, #7e22ce 100%)',
      glowColor: 'rgba(168, 85, 247, 0.45)',
      accentColor: '#a855f7',
      visible: !profileData || !profileData.bloqueadoAgendaDigital,
      onClick: () => {
        clearLogoutBarrierSync()
        markExplicitLogin()
        setLoadingSystem('agenda-digital')
        setTimeout(() => {
          const dest = getAgendaDigitalDestination({
            ...currentUser,
            ...pendingAuth,
            hasDualRole: hasDualRole || pendingAuth?.hasDualRole || currentUser?.hasDualRole
          })
          window.location.href = dest
        }, 100)
      }
    },
    {
      id: 'gestao-pessoas',
      title: 'Gestão de Pessoas',
      subtitle: 'RH, SST e NR-01',
      icon: Users,
      gradient: 'linear-gradient(135deg, #2dd4bf 0%, #0d9488 50%, #0f766e 100%)',
      glowColor: 'rgba(20, 184, 166, 0.45)',
      accentColor: '#14b8a6',
      visible: !isStudentUser && (!profileData || !profileData.bloqueadoGestaoPessoas),
      onClick: () => {
        clearLogoutBarrierSync()
        markExplicitLogin()
        setLoadingSystem('gestao-pessoas')
        setTimeout(() => {
          window.location.href = '/gestao-pessoas'
        }, 100)
      }
    },
    {
      id: 'simulados',
      title: 'Provas/Simulados',
      subtitle: 'Geração de Provas',
      icon: ClipboardCheck,
      gradient: 'linear-gradient(135deg, #fb7185 0%, #e11d48 50%, #be123c 100%)',
      glowColor: 'rgba(244, 63, 94, 0.45)',
      accentColor: '#f43f5e',
      visible: !isStudentUser && (!profileData || !profileData.bloqueadoSimulados),
      onClick: () => {
        clearLogoutBarrierSync()
        markExplicitLogin()
        setLoadingSystem('simulados')
        setTimeout(() => {
          window.location.href = '/simulados'
        }, 100)
      }
    },
    {
      id: 'provas-online',
      title: 'Provas Online',
      subtitle: 'Avaliações Digitais',
      icon: Laptop,
      gradient: 'linear-gradient(135deg, #38bdf8 0%, #0284c7 50%, #0369a1 100%)',
      glowColor: 'rgba(6, 182, 212, 0.45)',
      accentColor: '#06b6d4',
      visible: !profileData || !profileData.bloqueadoProvasOnline,
      onClick: () => {
        clearLogoutBarrierSync()
        markExplicitLogin()
        setLoadingSystem('provas-online')
        setTimeout(() => {
          window.location.href = '/provas-online'
        }, 100)
      }
    },
    {
      id: 'impacto-play',
      title: 'Impacto Play',
      subtitle: 'Arena & Gamificação',
      icon: Gamepad2,
      gradient: 'linear-gradient(135deg, #a78bfa 0%, #8b5cf6 50%, #ec4899 100%)',
      glowColor: 'rgba(139, 92, 246, 0.45)',
      accentColor: '#8b5cf6',
      visible: !isStudentUser && (!profileData || !profileData.bloqueadoImpactoPlay),
      onClick: () => {
        clearLogoutBarrierSync()
        markExplicitLogin()
        clearPlayFamilyContextCookie()
        setLoadingSystem('impacto-play')
        setTimeout(() => {
          window.location.href = '/impacto-play?origem=modulo'
        }, 100)
      }
    },
    {
      id: 'credimpacto',
      title: 'CredImpacto',
      subtitle: 'Empréstimos e Consignado',
      icon: CreditCard,
      gradient: 'linear-gradient(135deg, #34d399 0%, #059669 50%, #047857 100%)',
      glowColor: 'rgba(16, 185, 129, 0.45)',
      accentColor: '#10b981',
      visible: !isStudentUser && (!profileData || !profileData.bloqueadoCredImpacto),
      onClick: () => {
        clearLogoutBarrierSync()
        markExplicitLogin()
        setLoadingSystem('credimpacto')
        setTimeout(() => {
          window.location.href = '/credimpacto'
        }, 100)
      }
    }
  ]

  const availableModules = systemModules.filter(m => m.visible)
  const isOddModules = availableModules.length % 2 !== 0

  const ChooseSystemContent = (
    <div className="login-form-wrapper" style={{ width: '100%', maxWidth: 680, position: 'relative', zIndex: 1, animation: 'fadeSlideIn 0.4s cubic-bezier(0.4, 0, 0.2, 1) both' }}>
      <div className="choose-system-header">
        <h2 className="choose-system-title">Acesso Autorizado</h2>
        <p className="choose-system-subtitle">
          {greetingFirstName ? (
            <>
              Bem-vindo,{' '}
              <span
                style={{
                  fontFamily: "'Outfit', sans-serif",
                  fontWeight: 900,
                  color: '#ffffff',
                  letterSpacing: '-0.02em',
                  textShadow: '0 0 20px rgba(255,255,255,0.35)',
                  display: 'inline'
                }}
              >
                {greetingFirstName}
              </span>
              . Onde você deseja entrar?
            </>
          ) : (
            'Bem-vindo. Onde você deseja entrar?'
          )}
        </p>
      </div>

      <div 
        className="choose-system-grid"
        style={{
          maxWidth: availableModules.length === 2 || availableModules.length === 4 ? 460 : 660
        }}
      >
        {isProfileLoading ? (
          <div style={{ gridColumn: '1 / -1', padding: 32, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            <Spinner />
            <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)' }}>Carregando permissões...</span>
          </div>
        ) : (
          availableModules.map((mod, idx) => {
            const isLastOdd = isOddModules && idx === availableModules.length - 1
            const IconComp = mod.icon
            return (
              <button
                key={mod.id}
                type="button"
                onClick={mod.onClick}
                className={`choose-system-card ${isLastOdd ? 'choose-system-card--odd' : ''}`}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = `${mod.accentColor}18`
                  e.currentTarget.style.borderColor = `${mod.accentColor}66`
                  e.currentTarget.style.transform = 'translateY(-3px)'
                  e.currentTarget.style.boxShadow = `0 12px 28px rgba(0,0,0,0.35), 0 0 24px ${mod.glowColor}`
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'rgba(255, 255, 255, 0.035)'
                  e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)'
                  e.currentTarget.style.transform = 'translateY(0)'
                  e.currentTarget.style.boxShadow = '0 4px 16px rgba(0, 0, 0, 0.15)'
                }}
              >
                {loadingSystem === mod.id ? (
                  <ModernLoadingSpinner size={52} />
                ) : (
                  <div
                    className="system-card-icon"
                    style={{
                      background: mod.gradient,
                      boxShadow: `0 8px 24px -4px ${mod.glowColor}, inset 0 1px 1.5px rgba(255, 255, 255, 0.4), inset 0 -2px 4px rgba(0, 0, 0, 0.2)`
                    }}
                  >
                    <IconComp size={26} color="#ffffff" strokeWidth={2.2} />
                  </div>
                )}
                <div style={{ textAlign: 'center', width: '100%', minWidth: 0 }}>
                  <div className="system-card-title">
                    {mod.title}
                  </div>
                  <div className="system-card-sub">
                    {mod.subtitle}
                  </div>
                </div>
              </button>
            )
          })
        )}
      </div>

      <div className="choose-system-logout-wrapper">
        <button
          type="button"
          onClick={async () => {
            try {
              await performLogout()
            } catch (e) {}
            setCurrentUser(null)
            setStep('login')
          }}
          style={{
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '9px 18px',
            borderRadius: 9999,
            background: 'rgba(255, 255, 255, 0.04)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
            color: 'rgba(255, 255, 255, 0.75)',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: 'pointer',
            transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
            outline: 'none',
            letterSpacing: '-0.01em',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.background = 'rgba(239, 68, 68, 0.1)'
            e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.35)'
            e.currentTarget.style.color = '#fff'
            e.currentTarget.style.transform = 'translateY(-2px)'
            e.currentTarget.style.boxShadow = '0 10px 25px -4px rgba(239, 68, 68, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.12)'
          }}
          onMouseLeave={e => {
            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)'
            e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)'
            e.currentTarget.style.color = 'rgba(255, 255, 255, 0.75)'
            e.currentTarget.style.transform = 'translateY(0)'
            e.currentTarget.style.boxShadow = '0 4px 20px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.06)'
          }}
        >
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 22,
              height: 22,
              borderRadius: '50%',
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              color: '#f87171',
              flexShrink: 0,
            }}
          >
            <LogOut size={11} strokeWidth={2.5} />
          </span>
          <span>Sair ou entrar com outra conta</span>
        </button>
      </div>
    </div>
  )

  // ────────────────────────────────────────────────────────────────
  // STEP: Escolher Contexto da Agenda (Duplo Perfil)
  // ────────────────────────────────────────────────────────────────
  const ChooseAgendaRoleContent = (
    <div className="login-form-wrapper" style={{ width:'100%', maxWidth:500, position:'relative', zIndex:1, animation:'fadeSlideIn 0.4s cubic-bezier(0.4, 0, 0.2, 1) both' }}>
      <button type="button" onClick={() => setStep('choose_system')} style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:13, color:'rgba(255,255,255,0.4)', background:'none', border:'none', cursor:'pointer', marginBottom:20, fontWeight:600 }}>← Voltar</button>
      
      <div className="choose-system-header">
        <div style={{ display:'inline-flex', alignItems:'center', gap:8, padding:'4px 12px', borderRadius:100, background:'rgba(16,185,129,0.1)', border:'1px solid rgba(16,185,129,0.25)', marginBottom:12 }}>
          <span style={{ fontSize:10, fontWeight:900, color:'#34d399' }}>MÚLTIPLOS PERFIS DETECTADOS</span>
        </div>
        <h2 className="choose-system-title" style={{ fontSize: 24 }}>Acessar a Agenda como:</h2>
      </div>

      <div style={{ display:'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12, width: '100%', maxWidth: 440, margin: '0 auto' }}>
        <button type="button" 
          onClick={() => {
            clearLogoutBarrierSync();
            markExplicitLogin();
            window.location.href = '/agenda-digital/selecionar-aluno';
          }}
          className="choose-system-card"
          onMouseEnter={e=>{e.currentTarget.style.background='rgba(16,185,129,0.12)'; e.currentTarget.style.borderColor='rgba(16,185,129,0.45)'; e.currentTarget.style.transform='translateY(-3px)'; e.currentTarget.style.boxShadow='0 12px 28px rgba(0,0,0,0.3), 0 0 24px rgba(16,185,129,0.3)'}}
          onMouseLeave={e=>{e.currentTarget.style.background='rgba(255,255,255,0.035)'; e.currentTarget.style.borderColor='rgba(255,255,255,0.08)'; e.currentTarget.style.transform='translateY(0)'; e.currentTarget.style.boxShadow='0 4px 16px rgba(0,0,0,0.15)'}}>
          <div className="system-card-icon" style={{ background: 'linear-gradient(135deg, #34d399 0%, #10b981 50%, #059669 100%)', boxShadow: '0 8px 24px -4px rgba(16,185,129,0.45), inset 0 1px 1.5px rgba(255,255,255,0.4), inset 0 -2px 4px rgba(0,0,0,0.2)' }}>
            <HeartHandshake size={26} color="#ffffff" strokeWidth={2.2} />
          </div>
          <div style={{ textAlign: 'center', width: '100%' }}>
            <div className="system-card-title">Família</div>
            <div className="system-card-sub">Pais/Responsáveis</div>
          </div>
        </button>

        <button type="button" 
          onClick={() => {
             clearLogoutBarrierSync();
             markExplicitLogin();
             const p = pendingAuth?.perfil;
             if (p === 'Diretor Geral' || pendingAuth?.cargo === 'Administrador Master') {
                 window.location.href = '/agenda-digital/selecionar-perfil-admin';
             } else {
                 window.location.href = '/agenda-digital/colaborador/comunicados';
             }
          }}
          className="choose-system-card"
          onMouseEnter={e=>{e.currentTarget.style.background='rgba(245,158,11,0.12)'; e.currentTarget.style.borderColor='rgba(245,158,11,0.45)'; e.currentTarget.style.transform='translateY(-3px)'; e.currentTarget.style.boxShadow='0 12px 28px rgba(0,0,0,0.3), 0 0 24px rgba(245,158,11,0.3)'}}
          onMouseLeave={e=>{e.currentTarget.style.background='rgba(255,255,255,0.035)'; e.currentTarget.style.borderColor='rgba(255,255,255,0.08)'; e.currentTarget.style.transform='translateY(0)'; e.currentTarget.style.boxShadow='0 4px 16px rgba(0,0,0,0.15)'}}>
          <div className="system-card-icon" style={{ background: 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 50%, #d97706 100%)', boxShadow: '0 8px 24px -4px rgba(245,158,11,0.45), inset 0 1px 1.5px rgba(255,255,255,0.4), inset 0 -2px 4px rgba(0,0,0,0.2)' }}>
            <Briefcase size={26} color="#ffffff" strokeWidth={2.2} />
          </div>
          <div style={{ textAlign: 'center', width: '100%' }}>
            <div className="system-card-title">Colaborador</div>
            <div className="system-card-sub">Perfil Escolar Interno</div>
          </div>
        </button>
      </div>
    </div>
  )


  return (
    <div className="login-wrapper" style={{ display:'flex', minHeight:'100vh', fontFamily:"'Inter',sans-serif", overflow:'hidden' }}>
      
      {/* Top Bar with Glassmorphism */}
      <div className="login-top-bar" style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: '8px 32px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 0.4)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', borderBottom: '1px solid rgba(255,255,255,0.05)', zIndex: 50 }}>
        <div style={{ display:'flex', alignItems:'center', gap:14 }}>
          <div style={{ width:40, height:40, borderRadius:12, background:'linear-gradient(135deg, #3b82f6, #8b5cf6)', display:'flex', alignItems:'center', justifyContent:'center', boxShadow:'0 4px 16px rgba(59,130,246,0.3)', overflow: 'hidden' }}>
            <img src="/logo-impacto.png" alt="Logo Impacto" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div style={{ fontFamily:"'Outfit',sans-serif", fontSize:18, fontWeight:900, color:'#fff', letterSpacing:'-0.02em', lineHeight: 1 }}>IMPACTO <span style={{ background:'linear-gradient(90deg,#60a5fa,#a78bfa)', WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent' }}>EDU</span></div>
            <div style={{ fontSize:9, color:'rgba(255,255,255,0.4)', fontWeight:700, letterSpacing:'0.12em', textTransform:'uppercase', marginTop: 2 }}>Enterprise Learning Suite</div>
          </div>
        </div>
      </div>

      <div className="login-right-panel" style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', padding:'64px 20px 48px', background:'linear-gradient(-45deg, #020617, #0f172a, #172554, #082f49)', backgroundSize: '400% 400%', animation: 'gradientBG 15s ease infinite', position:'relative', overflow:'hidden', overflowY:'auto' }}>
        

        {/* Enterprise SaaS Background Overlay */}
        <BackgroundEffects />
        {isCheckingSavedUser ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 320,
              zIndex: 2,
              animation: 'fadeIn 0.3s ease-out',
            }}
          >
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: 20,
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 20,
                boxShadow: '0 8px 32px rgba(0, 0, 0, 0.3)',
              }}
            >
              <div
                style={{
                  width: 26,
                  height: 26,
                  border: '3px solid rgba(255, 255, 255, 0.15)',
                  borderTopColor: '#3b82f6',
                  borderRadius: '50%',
                  animation: 'spin 0.8s linear infinite',
                }}
              />
            </div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: 'rgba(255, 255, 255, 0.6)',
                letterSpacing: '0.02em',
              }}
            >
              Iniciando sessão segura...
            </div>
          </div>
        ) : (
          <>
            {step === 'login' && LoginContent}
            {step === 'first_access_verify' && FirstAccessVerify}
            {step === 'first_access_otp' && FirstAccessOtp}
            {step === 'first_access_create' && FirstAccessCreate}
            {step === 'setup_master' && SetupMasterContent}
            {step === 'choose_system' && ChooseSystemContent}
            {step === 'choose_agenda_role' && ChooseAgendaRoleContent}
          </>
        )}
        
        {/* Modal de bloqueio */}
        {showBlockModal && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(20px)', animation: 'fadeIn 0.3s ease-out' }} onClick={() => setShowBlockModal(false)} />
            <div style={{ position: 'relative', background: 'linear-gradient(145deg, #0f172a 0%, #1e1b4b 100%)', padding: 40, borderRadius: 24, border: '1px solid rgba(139,92,246,0.3)', boxShadow: '0 32px 80px rgba(0,0,0,0.8), inset 0 1px 0 rgba(255,255,255,0.1)', maxWidth: 440, width: '100%', textAlign: 'center', animation: 'scaleUp 0.4s cubic-bezier(0.16, 1, 0.3, 1)' }}>
              <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'rgba(239,68,68,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px', border: '1px solid rgba(239,68,68,0.2)', boxShadow: '0 0 40px rgba(239,68,68,0.2)' }}>
                <span style={{ fontSize: 36 }}>🔒</span>
              </div>
              <h3 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 26, fontWeight: 900, color: '#fff', marginBottom: 12, letterSpacing: '-0.02em' }}>Acesso Restrito</h3>
              <p style={{ fontSize: 15, color: 'rgba(255,255,255,0.6)', lineHeight: 1.6, marginBottom: 32 }}>
                Seu perfil atual (<strong style={{ color: '#fff' }}>{pendingAuth?.perfil}</strong>) não possui permissão para acessar o Sistema de Gestão Escolar. <br/><br/>
                Caso precise de acesso, entre em contato com a diretoria ou a equipe de TI.
              </p>
              <button onClick={() => setShowBlockModal(false)} style={{ width: '100%', padding: '16px', borderRadius: 14, background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)', border: 'none', color: '#fff', fontSize: 15, fontWeight: 700, cursor: 'pointer', boxShadow: '0 8px 24px rgba(59,130,246,0.3)' }}>
                Entendi, voltar
              </button>
            </div>
          </div>
        )}

        <div className="hide-on-mobile" style={{ position:'absolute', bottom:24, right:32, display:'flex', alignItems:'center', gap:8, padding:'6px 14px', borderRadius:100, background:'rgba(16,185,129,0.07)', border:'1px solid rgba(16,185,129,0.15)' }}>
          <div style={{ width:5, height:5, borderRadius:'50%', background:'#10b981', boxShadow:'0 0 6px #10b981' }} />
          <span style={{ fontSize:10, color:'rgba(16,185,129,0.7)', fontWeight:700, letterSpacing:'0.06em' }}>SISTEMA SEGURO</span>
        </div>
      </div>
      {/* Modal de Bem-Estar */}
      <BemEstarCheckinModal isOpen={showCheckinModal} onClose={() => setShowCheckinModal(false)} />
      <style>{`
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }
        @keyframes spin  { to{transform:rotate(360deg)} }
        @keyframes scaleUp { from{opacity:0;transform:scale(0.95)} to{opacity:1;transform:scale(1)} }
        @keyframes fadeIn { from{opacity:0} to{opacity:1} }
        @keyframes floatOrb1 { 0%,100%{transform:translateY(0) scale(1)} 50%{transform:translateY(-18px) scale(1.15)} }
        @keyframes floatOrb2 { 0%,100%{transform:translateY(0) translateX(0)} 33%{transform:translateY(-12px) translateX(8px)} 66%{transform:translateY(6px) translateX(-5px)} }
        @keyframes floatOrb3 { 0%,100%{transform:translateY(0)} 50%{transform:translateY(14px)} }
        @keyframes fadeSlideIn { from{opacity:0;transform:translateX(-16px)} to{opacity:1;transform:translateX(0)} }
        @keyframes shimmerBtn { 0%{background-position:-200% 0} 100%{background-position:200% 0} }
        @keyframes progressFill { from{width:0%} to{width:100%} }
        @keyframes gradientBG { 0% { background-position: 0% 50% } 50% { background-position: 100% 50% } 100% { background-position: 0% 50% } }
        .login-card input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]),
        .login-wrapper input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]),
        .login-input {
          background: rgba(15, 23, 42, 0.65) !important;
          border: 1px solid rgba(255, 255, 255, 0.12) !important;
          color: #ffffff !important;
          box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.25) !important;
        }
        .login-card input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):focus,
        .login-wrapper input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):focus,
        .login-input:focus {
          background: rgba(15, 23, 42, 0.85) !important;
          border-color: rgba(96, 165, 250, 0.7) !important;
          box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.25), inset 0 2px 4px rgba(0, 0, 0, 0.25) !important;
          color: #ffffff !important;
          outline: none !important;
        }
        input::placeholder { color:rgba(255,255,255,0.35) !important; }
        
        /* Prevenção de fundo amarelo (Safari) e azul/branco (Chrome) no Autofill */
        .login-card input:-webkit-autofill,
        .login-card input:-webkit-autofill:hover,
        .login-card input:-webkit-autofill:focus,
        .login-card input:-webkit-autofill:active,
        .login-wrapper input:-webkit-autofill,
        .login-wrapper input:-webkit-autofill:hover,
        .login-wrapper input:-webkit-autofill:focus,
        .login-wrapper input:-webkit-autofill:active,
        .login-input:-webkit-autofill,
        .login-input:-webkit-autofill:hover,
        .login-input:-webkit-autofill:focus,
        .login-input:-webkit-autofill:active,
        input:-webkit-autofill,
        input:-webkit-autofill:hover,
        input:-webkit-autofill:focus,
        input:-webkit-autofill:active {
          -webkit-box-shadow: 0 0 0 1000px #0b1528 inset !important;
          box-shadow: 0 0 0 1000px #0b1528 inset !important;
          -webkit-text-fill-color: #ffffff !important;
          color: #ffffff !important;
          caret-color: #ffffff !important;
          border-color: rgba(255, 255, 255, 0.15) !important;
          transition: background-color 5000000s ease-in-out 0s !important;
          color-scheme: dark !important;
        }

        .login-card input:autofill,
        .login-card input:autofill:hover,
        .login-card input:autofill:focus,
        .login-card input:autofill:active,
        .login-wrapper input:autofill,
        .login-wrapper input:autofill:hover,
        .login-wrapper input:autofill:focus,
        .login-wrapper input:autofill:active,
        .login-input:autofill,
        .login-input:autofill:hover,
        .login-input:autofill:focus,
        .login-input:autofill:active,
        input:autofill,
        input:autofill:hover,
        input:autofill:focus,
        input:autofill:active {
          -webkit-box-shadow: 0 0 0 1000px #0b1528 inset !important;
          box-shadow: 0 0 0 1000px #0b1528 inset !important;
          -webkit-text-fill-color: #ffffff !important;
          color: #ffffff !important;
          caret-color: #ffffff !important;
          border-color: rgba(255, 255, 255, 0.15) !important;
          transition: background-color 5000000s ease-in-out 0s !important;
          color-scheme: dark !important;
        }
        
        /* ── Module Selection (Choose System) Styles ── */
        .choose-system-header {
          margin-bottom: 20px;
          text-align: center;
        }
        .choose-system-title {
          font-family: 'Outfit', sans-serif;
          font-size: 24px;
          font-weight: 900;
          color: #ffffff;
          letter-spacing: -0.02em;
          margin-bottom: 6px;
        }
        .choose-system-subtitle {
          font-size: 13.5px;
          color: rgba(255, 255, 255, 0.5);
          line-height: 1.5;
        }

        .choose-system-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
          width: 100%;
          margin: 0 auto;
        }

        .choose-system-card {
          position: relative;
          overflow: hidden;
          padding: 16px 10px;
          border-radius: 20px;
          background: rgba(255, 255, 255, 0.035);
          border: 1px solid rgba(255, 255, 255, 0.08);
          backdrop-filter: blur(20px);
          -webkit-backdrop-filter: blur(20px);
          cursor: pointer;
          transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
          display: flex;
          flex-direction: column;
          align-items: center;
          justifyContent: center;
          gap: 10px;
          text-align: center;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
          min-width: 0;
          user-select: none;
          -webkit-tap-highlight-color: transparent;
        }

        .choose-system-card:active {
          transform: scale(0.96) !important;
        }

        .system-card-icon {
          width: 52px;
          height: 52px;
          border-radius: 16px;
          border: 1px solid rgba(255, 255, 255, 0.28);
          display: flex;
          align-items: center;
          justify-content: center;
          margin: 0 auto;
          flex-shrink: 0;
          line-height: 0;
          font-size: 0;
          box-sizing: border-box;
          position: relative;
          transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.25s ease;
        }

        .system-card-icon svg {
          display: block;
          flex-shrink: 0;
          margin: 0;
          pointer-events: none;
        }

        .choose-system-card:hover .system-card-icon {
          transform: scale(1.1) translateY(-2px);
        }

        .system-card-title {
          font-size: 14px;
          font-weight: 800;
          color: #ffffff;
          letter-spacing: -0.01em;
          line-height: 1.25;
          margin-bottom: 2px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .system-card-sub {
          font-size: 11px;
          color: rgba(255, 255, 255, 0.45);
          line-height: 1.3;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
          min-height: 28px;
        }

        .choose-system-logout-wrapper {
          margin-top: 20px;
          display: flex;
          justify-content: center;
        }

        @media (max-width: 639px) {
          .choose-system-grid .choose-system-card--odd {
            grid-column: 1 / -1;
            justify-self: center;
            width: calc(50% - 6px);
          }
        }

        @media (min-width: 640px) {
          .choose-system-header {
            margin-bottom: 30px;
          }
          .choose-system-title {
            font-size: 30px;
            margin-bottom: 8px;
          }
          .choose-system-subtitle {
            font-size: 15px;
          }
          .choose-system-grid {
            display: flex;
            flex-wrap: wrap;
            justify-content: center;
            gap: 16px;
          }
          .choose-system-card {
            flex: 0 1 190px !important;
            width: 190px !important;
            padding: 22px 16px !important;
            gap: 12px !important;
          }
          .choose-system-card .system-card-icon {
            width: 56px !important;
            height: 56px !important;
            border-radius: 18px !important;
          }
          .choose-system-card .system-card-title {
            font-size: 15px !important;
          }
          .choose-system-card .system-card-sub {
            font-size: 12px !important;
          }
          .choose-system-logout-wrapper {
            margin-top: 28px;
          }
        }
        
        /* Mobile Optimizaton for Login */
        @media (max-width: 768px) {
          .login-wrapper {
            flex-direction: column !important;
            overflow-y: auto !important;
            background: linear-gradient(-45deg, #020617, #0f172a, #172554, #082f49) !important;
            background-size: 400% 400% !important;
            animation: gradientBG 15s ease infinite !important;
          }
          .login-left-panel {
            display: none !important;
          }
          .login-top-bar {
            position: relative !important;
            top: auto !important;
            left: auto !important;
            right: auto !important;
            width: 100% !important;
            padding-top: max(calc(env(safe-area-inset-top, 0px) + 2px), 24px) !important;
            padding-bottom: 6px !important;
            padding-left: 16px !important;
            padding-right: 16px !important;
            border-bottom: 1px solid rgba(255, 255, 255, 0.05) !important;
            background: rgba(15, 23, 42, 0.5) !important;
            backdrop-filter: blur(20px) !important;
            -webkit-backdrop-filter: blur(20px) !important;
            flex-shrink: 0 !important;
            z-index: 50 !important;
          }
          .login-right-panel {
            padding: 14px 20px max(calc(env(safe-area-inset-bottom, 0px) + 24px), 32px) 20px !important;
            justify-content: flex-start !important;
            background: transparent !important;
            align-items: stretch !important;
            overflow-y: visible !important;
          }
          .hide-on-mobile {
            display: none !important;
          }
          .mobile-only {
            display: flex !important;
            margin-top: 20px !important;
          }
          .login-card {
            padding: 24px 20px !important;
            border-radius: 24px !important;
          }
          .login-header-group {
            margin-top: 4px !important;
            margin-bottom: 16px !important;
          }
          .login-h2 {
            font-size: 26px !important;
            margin-bottom: 0px !important;
            min-height: auto !important;
          }
        }
      `}</style>
    </div>
  )
}
