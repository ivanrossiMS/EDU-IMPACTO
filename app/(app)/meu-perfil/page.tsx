'use client'

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useSearchParams, usePathname } from 'next/navigation'
import { useApp, saveSetting } from '@/lib/context'
import {
  User, Mail, Shield, Lock, Eye, EyeOff, Check, X,
  Save, Camera, Building2, BadgeCheck, Pencil, Key, Phone, FileText, Clock, Loader2
} from 'lucide-react'
// Retirado imports de Server Actions para evitar erros de registro no servidor (usando endpoints HTTP tradicionais)
import { uploadFileToSupabase } from '@/lib/upload/uploadClient'
import { compressImage } from '@/lib/mediaCompressor'
import { TurnstileWidget, isTurnstileClientEnabled } from '@/components/security/TurnstileWidget'

const MEU_PERFIL_STYLES = `
  .meu-perfil-container {
    color: #0f172a;
  }
  .meu-perfil-container .card {
    background: #ffffff !important;
    border: 1px solid #e2e8f0 !important;
    color: #0f172a !important;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05) !important;
  }
  .meu-perfil-container .page-title {
    color: #0f172a !important;
  }
  .meu-perfil-container .page-subtitle {
    color: #64748b !important;
  }
  .meu-perfil-container .form-label {
    color: #0f172a !important;
  }
  .meu-perfil-container input,
  .meu-perfil-container textarea {
    color: #0f172a !important;
    background: #ffffff !important;
    border-color: #cbd5e1 !important;
  }
  .meu-perfil-container input::placeholder,
  .meu-perfil-container textarea::placeholder {
    color: #94a3b8 !important;
  }
  .profile-grid {
    display: grid;
    grid-template-columns: 300px 1fr;
    gap: 20px;
  }
  .info-fields-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
  }
  .comp-fields-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
  }
  .edit-fields-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
  }
  .meu-perfil-container .pw-field-box {
    display: flex;
    align-items: center;
    gap: 10px;
    background: #ffffff;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    padding: 0 6px 0 12px;
    min-height: 44px;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .meu-perfil-container .pw-field-box:focus-within {
    border-color: #6366f1 !important;
    box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.12);
  }
  .meu-perfil-container .pw-field-box.pw-field-error {
    border-color: #ef4444 !important;
  }
  .meu-perfil-container .pw-field-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    color: #64748b;
    flex-shrink: 0;
    pointer-events: none;
  }
  .meu-perfil-container input.pw-field-input {
    flex: 1;
    min-width: 0;
    width: 100%;
    border: none !important;
    outline: none !important;
    box-shadow: none !important;
    background: transparent !important;
    padding: 10px 4px !important;
    font-size: 14px !important;
    line-height: 1.4 !important;
    color: #0f172a !important;
  }
  .meu-perfil-container .pw-field-toggle {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    border-radius: 8px;
    background: transparent;
    border: none;
    cursor: pointer;
    color: #64748b;
    flex-shrink: 0;
    transition: background 0.15s ease, color 0.15s ease;
  }
  .meu-perfil-container .pw-field-toggle:hover {
    background: #f1f5f9;
    color: #0f172a;
  }
  @media (max-width: 768px) {
    .profile-grid {
      grid-template-columns: 1fr !important;
      gap: 16px !important;
    }
    .info-fields-grid {
      grid-template-columns: 1fr !important;
    }
    .comp-fields-grid {
      grid-template-columns: 1fr !important;
    }
    .edit-fields-grid {
      grid-template-columns: 1fr !important;
    }
    .meu-perfil-container input.pw-field-input {
      font-size: 16px !important;
      padding: 11px 4px !important;
    }
  }
`

interface UserProfile {
  bio: string
  telefone: string
  unidade: string
  foto: string
}

// ── Extra profile storage (por userId) ─────────────────────────────────────────
function getProfileExtra(userId: string): UserProfile {
  try { return JSON.parse(localStorage.getItem(`edu-profile-extra-${userId}`) ?? 'null') ?? { bio: '', telefone: '', unidade: '', foto: '' } } catch { return { bio: '', telefone: '', unidade: '', foto: '' } }
}
function setProfileExtra(userId: string, data: UserProfile) {
  if (typeof window === 'undefined' || !userId) return
  const key = `edu-profile-extra-${userId}`
  // Evita estourar a cota do localStorage armazenando imagens base64 grandes no cache local
  const sanitized: UserProfile = {
    ...data,
    foto:
      data.foto && data.foto.startsWith('data:') && data.foto.length > 4096
        ? ''
        : data.foto,
  }
  try {
    localStorage.setItem(key, JSON.stringify(sanitized))
  } catch {
    // Em caso de QuotaExceededError, limpa caches secundários de fotos e tenta salvar sem a foto
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i)
        if (k && (k.startsWith('edu-profile-extra-name-') || k.startsWith('edu-student-photo-'))) {
          localStorage.removeItem(k)
        }
      }
      localStorage.setItem(key, JSON.stringify({ ...sanitized, foto: '' }))
    } catch {
      // Silencioso: nunca derrubar a página por limite de cota do navegador
    }
  }
}

// ── Seção Isolada de Troca de Senha (evita re-renderizar a página ao digitar) ──
const PasswordChangeCard = React.memo(function PasswordChangeCard({ userId }: { userId: string }) {
  const [pwForm, setPwForm] = useState({ atual: '', nova: '', confirmar: '' })
  const [showPw, setShowPw] = useState({ atual: false, nova: false, confirmar: false })
  const [pwError, setPwError] = useState('')
  const [pwSuccess, setPwSuccess] = useState(false)
  const [isChangingPw, setIsChangingPw] = useState(false)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaResetKey, setCaptchaResetKey] = useState(0)
  const pwTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (pwTimerRef.current) clearTimeout(pwTimerRef.current)
    }
  }, [])

  const changePw = async () => {
    if (!userId || isChangingPw) return
    setPwError('')
    setPwSuccess(false)

    if (!pwForm.atual) return setPwError('Informe a senha atual')
    if (!pwForm.nova) return setPwError('Informe a nova senha')
    if (pwForm.nova !== pwForm.confirmar) return setPwError('As senhas não coincidem')
    if (pwForm.atual === pwForm.nova) return setPwError('A nova senha deve ser diferente da senha atual')
    if (isTurnstileClientEnabled() && !captchaToken) {
      return setPwError('Aguarde ou conclua a verificação de segurança (CAPTCHA) antes de alterar a senha.')
    }

    setIsChangingPw(true)
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: pwForm.atual,
          newPassword: pwForm.nova,
          captchaToken: captchaToken || undefined,
        }),
      })

      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        setPwError(data.error || 'Não foi possível alterar a senha. Verifique sua senha atual.')
        return
      }

      setPwSuccess(true)
      setPwForm({ atual: '', nova: '', confirmar: '' })
      if (pwTimerRef.current) clearTimeout(pwTimerRef.current)
      pwTimerRef.current = setTimeout(() => setPwSuccess(false), 5000)
    } catch (err: any) {
      setPwError(err?.message || 'Erro de conexão ao tentar alterar a senha.')
    } finally {
      setCaptchaToken(null)
      setCaptchaResetKey(k => k + 1)
      setIsChangingPw(false)
    }
  }

  return (
    <div className="card" style={{ padding: '24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
        <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(239,68,68,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Key size={16} color="#ef4444" /></div>
        <div>
          <div style={{ fontWeight: 700, fontSize: 15, color: '#0f172a' }}>Segurança — Trocar Senha</div>
          <div style={{ fontSize: 11, color: '#64748b' }}>Altere sua senha de acesso quando desejar</div>
        </div>
      </div>

      {pwSuccess && (
        <div style={{ padding: '12px 16px', background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.2)', borderRadius: 10, color: '#10b981', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <Check size={14} />Senha alterada com sucesso!
        </div>
      )}
      {pwError && (
        <div style={{ padding: '10px 14px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8, color: '#ef4444', fontSize: 12, marginBottom: 14 }}>
          ⚠️ {pwError}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Senha atual */}
        <div>
          <label className="form-label" style={{ color: '#0f172a' }}>Senha atual</label>
          <div className="pw-field-box">
            <span className="pw-field-icon">
              <Lock size={15} />
            </span>
            <input
              className="pw-field-input"
              type={showPw.atual ? 'text' : 'password'}
              value={pwForm.atual}
              onChange={e => setPwForm(p => ({ ...p, atual: e.target.value }))}
              placeholder="Digite a senha atual"
              autoComplete="current-password"
            />
            <button
              type="button"
              className="pw-field-toggle"
              aria-label={showPw.atual ? 'Ocultar senha atual' : 'Mostrar senha atual'}
              onClick={() => setShowPw(p => ({ ...p, atual: !p.atual }))}
            >
              {showPw.atual ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        {/* Nova senha */}
        <div>
          <label className="form-label" style={{ color: '#0f172a' }}>Nova senha</label>
          <div className="pw-field-box">
            <span className="pw-field-icon">
              <Lock size={15} />
            </span>
            <input
              className="pw-field-input"
              type={showPw.nova ? 'text' : 'password'}
              value={pwForm.nova}
              onChange={e => setPwForm(p => ({ ...p, nova: e.target.value }))}
              placeholder="Digite a nova senha"
              autoComplete="new-password"
            />
            <button
              type="button"
              className="pw-field-toggle"
              aria-label={showPw.nova ? 'Ocultar nova senha' : 'Mostrar nova senha'}
              onClick={() => setShowPw(p => ({ ...p, nova: !p.nova }))}
            >
              {showPw.nova ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        {/* Confirmar */}
        <div>
          <label className="form-label" style={{ color: '#0f172a' }}>Confirmar nova senha</label>
          <div className={`pw-field-box ${pwForm.confirmar && pwForm.confirmar !== pwForm.nova ? 'pw-field-error' : ''}`}>
            <span className="pw-field-icon">
              <Lock size={15} />
            </span>
            <input
              className="pw-field-input"
              type={showPw.confirmar ? 'text' : 'password'}
              value={pwForm.confirmar}
              onChange={e => setPwForm(p => ({ ...p, confirmar: e.target.value }))}
              placeholder="Repita a nova senha"
              autoComplete="new-password"
            />
            <button
              type="button"
              className="pw-field-toggle"
              aria-label={showPw.confirmar ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'}
              onClick={() => setShowPw(p => ({ ...p, confirmar: !p.confirmar }))}
            >
              {showPw.confirmar ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {pwForm.confirmar && pwForm.nova !== pwForm.confirmar && (
            <div style={{ fontSize: 11, color: '#ef4444', marginTop: 4 }}>⚠️ As senhas não coincidem</div>
          )}
          {pwForm.confirmar && pwForm.nova === pwForm.confirmar && pwForm.nova && (
            <div style={{ fontSize: 11, color: '#10b981', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}><Check size={10} />Senhas coincidem</div>
          )}
        </div>

        <TurnstileWidget
          theme="light"
          action="change_password"
          resetKey={captchaResetKey}
          onToken={setCaptchaToken}
        />

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            className="btn btn-primary"
            onClick={changePw}
            disabled={isChangingPw || !pwForm.atual || !pwForm.nova || !pwForm.confirmar}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            {isChangingPw ? <Loader2 size={14} className="animate-spin" /> : <Key size={13} />}
            {isChangingPw ? 'Alterando Senha...' : 'Alterar Senha'}
          </button>
        </div>
      </div>
    </div>
  )
})

export default function MeuPerfilPage(props?: any) {
  const { currentUser, currentUserPerfil, setCurrentUser } = useApp()
  const searchParams = useSearchParams()
  const pathname = usePathname()

  const isColaboradorProfile = props?.hideAccountInfo || pathname?.includes('/agenda-digital/colaborador')

  const espelharColabId = searchParams?.get('espelhar_colaborador')
  const isMirroring = !!espelharColabId
  
  const effectiveUser = useMemo(() => {
    if (isMirroring) {
      return {
        ...currentUser,
        id: espelharColabId,
        nome: searchParams?.get('espelhar_nome') || 'Colaborador',
        cargo: searchParams?.get('espelhar_cargo') || 'Colaborador',
        perfil: 'colaborador',
        foto: searchParams?.get('espelhar_foto') || null,
        email: ''
      }
    }
    return currentUser
  }, [currentUser, isMirroring, espelharColabId, searchParams])


  // ── Extra fields (editáveis pelo usuário)
  const [extra, setExtra] = useState<UserProfile>({ bio: '', telefone: '', unidade: '', foto: '' })
  const [editMode, setEditMode] = useState(false)
  const canEdit = !isMirroring
  const [form, setForm] = useState<UserProfile>(extra)
  const [saved, setSaved] = useState(false)
  const [dbEmail, setDbEmail] = useState('')
  const [isUploading, setIsUploading] = useState(false)
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
    }
  }, [])

  // Carrega o extra profile e busca dados atualizados da API
  useEffect(() => {
    if (!effectiveUser) return
    const loaded = getProfileExtra(effectiveUser.id)
    
    // Se o context já tem foto mas o extra não, prioriza o context
    if (effectiveUser.foto && !loaded.foto) {
      loaded.foto = effectiveUser.foto
    }
    
    setExtra(loaded)
    setForm(loaded)

    const rawPerfil = String(effectiveUser.perfil || '').trim().toLowerCase()
    const rawCargo = String(effectiveUser.cargo || '').trim().toLowerCase()
    const isFamilyAccount =
      !isMirroring &&
      (rawPerfil === 'família' ||
        rawPerfil === 'familia' ||
        rawCargo === 'aluno' ||
        rawCargo === 'responsável' ||
        rawCargo === 'responsavel')
    if (isFamilyAccount) return

    const controller = new AbortController()
    const searchHint = effectiveUser.email || effectiveUser.nome || ''
    // Busca direcionada em system_users sem varredura completa de alunos/responsáveis/Auth
    fetch(
      `/api/configuracoes/usuarios?type=colaboradores&limit=500&includeInactive=true&search=${encodeURIComponent(searchHint)}`,
      { signal: controller.signal }
    )
      .then(r => (r.ok ? r.json() : null))
      .then(payload => {
        if (controller.signal.aborted || !payload) return
        const users = Array.isArray(payload) ? payload : (Array.isArray(payload?.data) ? payload.data : [])
        if (Array.isArray(users) && users.length > 0) {
          // Procurar pelo ID (prioridade), Email ou Nome (como último recurso)
          const me = users.find(u => 
            u.id === effectiveUser.id || 
            (u.email && u.email.toLowerCase() === effectiveUser.email?.toLowerCase()) ||
            (u.nome && u.nome.toLowerCase() === effectiveUser.nome?.toLowerCase())
          )
          
          if (me) {
             const oficialEmail = me.email || me.dados?.email
             if (oficialEmail) setDbEmail(oficialEmail)
             const remoteFoto = me.foto || me.dados?.foto
             const remoteBio = me.dados?.bio || ''
             const remoteTelefone = me.telefone || me.dados?.telefone || ''
             const remoteUnidade = me.unidade || me.dados?.unidade || ''
             
             const updates: any = {}
             if (oficialEmail && oficialEmail.toLowerCase() !== effectiveUser.email?.toLowerCase()) {
               updates.email = oficialEmail
             }
             
             // Só atualiza a foto se receber algo válido da API E for diferente da atual
             if (remoteFoto && remoteFoto !== effectiveUser.foto) {
                updates.foto = remoteFoto
             }
             
             if (Object.keys(updates).length > 0 && !isMirroring) {
                if (currentUser) {
                   setCurrentUser({ ...currentUser, ...updates } as any)
                }
             }
             
             const updatedExtra = {
               bio: remoteBio || loaded.bio,
               telefone: remoteTelefone || loaded.telefone,
               unidade: remoteUnidade || loaded.unidade,
               foto: remoteFoto || loaded.foto
             }
             setProfileExtra(effectiveUser.id, updatedExtra)
             setExtra(updatedExtra)
             setForm(updatedExtra)
          }
        }
      })
      .catch(err => {
        if (err?.name !== 'AbortError') {
          console.error('[MeuPerfil] Erro ao buscar dados da API:', err)
        }
      })
    return () => controller.abort()
  }, [currentUser?.id, effectiveUser?.id])

  const saveProfile = async () => {
    if (!effectiveUser) return
    setProfileExtra(effectiveUser.id, form)
    setExtra(form)
    if (currentUser && !isMirroring) {
      setCurrentUser({ ...currentUser, foto: form.foto } as any)
    }
    
    try {
      const extraReq = await fetch('/api/user-photo/extra', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          userId: effectiveUser.id,
          bio: form.bio,
          telefone: form.telefone,
          unidade: form.unidade
        })
      })
      if (!extraReq.ok) {
        const extraErr = await extraReq.json().catch(() => ({}))
        console.error('[MeuPerfil] Erro ao salvar dados adicionais:', extraErr.error)
      }
    } catch (err) {
      console.error('[MeuPerfil] Erro ao salvar dados adicionais:', err)
    }

    setEditMode(false)
    setSaved(true)
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
    savedTimerRef.current = setTimeout(() => setSaved(false), 3000)
  }

  const getInitials = (nome: string) =>
    nome.split(' ').filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join('')

  // Dados exibidos — da conta real
  const displayNome   = effectiveUser?.nome   ?? '—'
  const displayEmail  = effectiveUser?.email  ?? '—'
  const displayCargo  = effectiveUser?.cargo  ?? (isMirroring ? 'colaborador' : currentUserPerfil)
  const displayPerfil = effectiveUser?.perfil ?? (isMirroring ? 'colaborador' : currentUserPerfil)
  const initials      = getInitials(displayNome)

  if (!effectiveUser) {
    return (
      <div style={{ textAlign: 'center', padding: '80px 20px', color: '#64748b' }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>👤</div>
        <div style={{ fontWeight: 700, fontSize: 16, color: '#0f172a' }}>Nenhum usuário logado</div>
        <div style={{ fontSize: 13, marginTop: 6, color: '#64748b' }}>Faça login para acessar seu perfil.</div>
      </div>
    )
  }

  return (
    <div className="meu-perfil-container" style={{ maxWidth: 980, margin: '0 auto', color: '#0f172a' }}>
      <style dangerouslySetInnerHTML={{ __html: MEU_PERFIL_STYLES }} />

      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Meu Perfil</h1>
          <p className="page-subtitle">Gerencie suas informações pessoais e configurações de conta</p>
        </div>
        {saved && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', borderRadius: 10, color: '#10b981', fontSize: 13, fontWeight: 600 }}>
            <Check size={14} />Perfil salvo com sucesso!
          </div>
        )}
      </div>

      <div className="profile-grid">

        {/* ── SIDEBAR ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

          {/* Avatar card */}
          <div className="card" style={{ padding: '28px 20px', textAlign: 'center' }}>
            <div style={{ position: 'relative', display: 'inline-block', marginBottom: 16 }}>
                {extra.foto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={extra.foto} alt={displayNome} decoding="async" style={{ width: 96, height: 96, borderRadius: '50%', objectFit: 'cover', border: '3px solid rgba(96,165,250,0.3)', opacity: isUploading ? 0.5 : 1 }} />
                ) : (
                  <div style={{ width: 96, height: 96, borderRadius: '50%', background: 'linear-gradient(135deg,#3b82f6,#6366f1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, fontWeight: 800, color: '#fff', margin: '0 auto', boxShadow: '0 0 0 4px rgba(99,102,241,0.15)', opacity: isUploading ? 0.5 : 1 }}>
                    {initials || '?'}
                  </div>
                )}
                
                {isUploading && (
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Loader2 className="animate-spin" size={32} color="#fff" />
                  </div>
                )}

                {/* Upload foto */}
                {canEdit && (
                  <label style={{ position: 'absolute', bottom: 0, right: -4, width: 28, height: 28, borderRadius: '50%', background: '#6366f1', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,0.3)' }}>
                    <Camera size={13} color="#fff" />
                    <input type="file" accept="image/*" style={{ display: 'none' }} disabled={isUploading} onChange={async e => {
                    const file = e.target.files?.[0]
                    if (!file || !effectiveUser) return
                    
                    setIsUploading(true)
                    try {
                      // 1. Comprimir imagem do avatar
                      const fileToUpload = await compressImage(file, {
                        maxWidth: 300,
                        maxHeight: 300,
                        quality: 0.85,
                        format: 'image/webp'
                      });

                      // 2. Upload centralizado (Cache-Control: 1 ano para avatares)
                      const uploadRes = await uploadFileToSupabase({
                        bucket: 'comunicados-midia',
                        folder: 'avatars',
                        file: fileToUpload,
                        usageType: 'fixed' // Avatares raramente mudam
                      })

                      if (!uploadRes.ok || !uploadRes.url) {
                        throw new Error(uploadRes.error || 'Falha no envio da foto.')
                      }

                      const fotoUrl = uploadRes.url
                      
                      // 3. Salvar no banco e Auth via API
                      const updateReq = await fetch('/api/user-photo', {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ userId: effectiveUser.id, fotoUrl })
                      })

                      if (!updateReq.ok) {
                        const updateErr = await updateReq.json().catch(() => ({}))
                        throw new Error(updateErr.error || 'Erro ao salvar a foto de perfil.')
                      }

                      // 4. Atualizar UI e isolar foto de forma resiliente
                      saveSetting(`edu-user-photo-${effectiveUser.id}`, fotoUrl)
                      if (currentUser?.id && currentUser.id !== effectiveUser.id) {
                        saveSetting(`edu-user-photo-${currentUser.id}`, fotoUrl)
                      }
                      
                      setForm(p => ({ ...p, foto: fotoUrl }))
                      const updated = { ...getProfileExtra(effectiveUser.id), foto: fotoUrl }
                      setProfileExtra(effectiveUser.id, updated)
                      setExtra(updated)
                      if (currentUser && !isMirroring) {
                         setCurrentUser({ ...currentUser, foto: fotoUrl } as any)
                      }
                      
                      setSaved(true)
                      if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
                      savedTimerRef.current = setTimeout(() => setSaved(false), 3000)
                    } catch (err: any) {
                      alert('Erro ao atualizar foto: ' + err.message)
                    } finally {
                      setIsUploading(false)
                    }
                  }} />
                  </label>
                )}
              </div>

            <div style={{ fontWeight: 800, fontSize: 17, color: '#0f172a' }}>{displayNome}</div>
            <div style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>{displayCargo}</div>
            <div style={{ marginTop: 10 }}>
              <span style={{ fontSize: 11, padding: '4px 12px', borderRadius: 20, background: 'rgba(99,102,241,0.12)', color: '#6366f1', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Shield size={10} />{displayPerfil}
              </span>
            </div>
            {extra.bio && (
              <div style={{ marginTop: 14, fontSize: 12, color: '#334155', fontStyle: 'italic', lineHeight: 1.5, padding: '10px 14px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8 }}>
                &quot;{extra.bio}&quot;
              </div>
            )}
          </div>

          {/* Info rápida */}
          {!isColaboradorProfile && (
            <div className="card" style={{ padding: '16px 20px' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', marginBottom: 12, letterSpacing: '0.06em' }}>INFORMAÇÕES DA CONTA</div>
              {[
                { icon: <Mail size={13} />,      label: 'E-mail',        value: displayEmail },
                { icon: <BadgeCheck size={13} />, label: 'Perfil',        value: displayPerfil },
                { icon: <Building2 size={13} />, label: 'Unidade',       value: extra.unidade || '—' },
                { icon: <Phone size={13} />,     label: 'Telefone',      value: extra.telefone || '—' },
                { icon: <Clock size={13} />,     label: 'Último acesso', value: 'Agora' },
              ].map(item => (
                <div key={item.label} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, paddingBottom: 10, marginBottom: 10, borderBottom: '1px solid #f1f5f9' }}>
                  <div style={{ color: '#64748b', marginTop: 1, flexShrink: 0 }}>{item.icon}</div>
                  <div>
                    <div style={{ fontSize: 10, color: '#64748b', fontWeight: 600 }}>{item.label}</div>
                    <div style={{ fontSize: 12, fontWeight: 600, wordBreak: 'break-all', color: '#0f172a' }}>{item.value}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── CONTEÚDO PRINCIPAL ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Identificação — somente leitura (vem do cadastro do sistema) */}
          <div className="card" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
              <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(96,165,250,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><User size={16} color="#60a5fa" /></div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, color: '#0f172a' }}>Identificação da Conta</div>
                <div style={{ fontSize: 11, color: '#64748b' }}>Dados gerenciados pelo administrador do sistema</div>
              </div>
            </div>
            <div className="info-fields-grid">
              {[
                { label: 'Nome completo',  value: displayNome },
                { label: 'E-mail cadastrado', value: dbEmail || displayEmail },
                { label: 'Cargo / Função', value: displayCargo },
                { label: 'Perfil de acesso', value: displayPerfil },
              ].map(f => (
                <div key={f.label} style={{ padding: '12px 14px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, color: '#64748b', marginBottom: 4, fontWeight: 600, letterSpacing: '0.05em' }}>{f.label}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>{f.value}</div>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 12, padding: '8px 12px', borderRadius: 8, background: '#fffbeb', border: '1px solid #fde68a', fontSize: 11, color: '#b45309', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 500 }}>
              🔒 Para alterar nome, e-mail ou cargo, contate o administrador do sistema.
            </div>
          </div>

          {/* Informações complementares — editáveis */}
          <div className="card" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(52,211,153,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><FileText size={16} color="#34d399" /></div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15, color: '#0f172a' }}>Informações Complementares</div>
                  <div style={{ fontSize: 11, color: '#64748b' }}>Telefone, unidade e bio — você pode editar</div>
                </div>
              </div>
              {!editMode ? (
                canEdit && <button className="btn btn-secondary btn-sm" onClick={() => { setForm(extra); setEditMode(true) }}><Pencil size={12} />Editar</button>
              ) : (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => setEditMode(false)}><X size={12} />Cancelar</button>
                  <button className="btn btn-primary btn-sm" onClick={saveProfile}><Save size={12} />Salvar</button>
                </div>
              )}
            </div>

            {editMode ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="edit-fields-grid">
                  <div>
                    <label className="form-label" style={{ color: '#0f172a' }}>Telefone</label>
                    <input className="form-input" value={form.telefone} onChange={e => setForm(p => ({ ...p, telefone: e.target.value }))} placeholder="(11) 98888-0000" style={{ color: '#0f172a', background: '#ffffff', borderColor: '#cbd5e1' }} />
                  </div>
                  <div>
                    <label className="form-label" style={{ color: '#0f172a' }}>Unidade de trabalho</label>
                    <input className="form-input" value={form.unidade} onChange={e => setForm(p => ({ ...p, unidade: e.target.value }))} placeholder="Ex: Unidade Centro" style={{ color: '#0f172a', background: '#ffffff', borderColor: '#cbd5e1' }} />
                  </div>
                </div>
                <div>
                  <label className="form-label" style={{ color: '#0f172a' }}>Bio / Descrição</label>
                  <textarea className="form-input" rows={3} value={form.bio} onChange={e => setForm(p => ({ ...p, bio: e.target.value }))} placeholder="Uma breve descrição sobre você..." style={{ color: '#0f172a', background: '#ffffff', borderColor: '#cbd5e1', resize: 'vertical' }} />
                </div>
              </div>
            ) : (
              <div className="comp-fields-grid">
                {[
                  { label: 'Telefone', value: extra.telefone || '—' },
                  { label: 'Unidade de trabalho', value: extra.unidade || '—' },
                  { label: 'Bio', value: extra.bio || '—' },
                ].map(f => (
                  <div key={f.label} style={{ padding: '12px 14px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 10, color: '#64748b', marginBottom: 4, fontWeight: 600 }}>{f.label}</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{f.value}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Trocar senha */}
          {canEdit && <PasswordChangeCard userId={effectiveUser.id} />}

          {/* Sessão */}
          <div className="card" style={{ padding: '20px 24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <Shield size={16} color="#6366f1" />
              <div style={{ fontWeight: 700, fontSize: 14, color: '#0f172a' }}>Sessão Atual</div>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {[
                { label: 'Usuário',   value: displayEmail },
                { label: 'Perfil',    value: displayPerfil },
                { label: 'Plataforma', value: 'Web Browser' },
                { label: 'Acesso',    value: 'Ativo agora' },
              ].map(item => (
                <div key={item.label} style={{ flex: '1 0 160px', padding: '10px 14px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, color: '#64748b' }}>{item.label}</div>
                  <div style={{ fontSize: 12, fontWeight: 600, wordBreak: 'break-all', color: '#0f172a' }}>{item.value}</div>
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}
