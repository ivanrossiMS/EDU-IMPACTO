'use client'
import { motion, AnimatePresence } from 'framer-motion';
import { useSupabaseArray } from '@/lib/useSupabaseCollection';


import { useState, useMemo, useEffect } from 'react'
import { useApiQuery } from '@/hooks/useApi'
import { useQueryClient } from '@tanstack/react-query'
import { Search, Plus, Shield, Eye, EyeOff, Pencil, Trash2, Lock, X, Save, ChevronDown, ChevronRight, GraduationCap, Users, RotateCcw, Layers, Key, Mail } from 'lucide-react'
import { useLocalStorage } from '@/lib/useLocalStorage'
import { newId, useData, Perfil } from '@/lib/dataContext'
import { useApp } from '@/lib/context'
import { AuthAlunosTab } from '@/components/usuarios/AuthAlunosTab'
import { AuthResponsaveisTab } from '@/components/usuarios/AuthResponsaveisTab'
import { FirstAccessGeneratorModal, FirstAccessTargetUser } from '@/components/usuarios/FirstAccessGeneratorModal'
import { FirstAccessInviteCampaignModal } from '@/components/usuarios/FirstAccessInviteCampaignModal'
import { ALL_NAV_GROUPS } from '@/components/layout/Sidebar'
import {
  setCachedPerfis,
  DASHBOARD_KPI_CARDS_META,
  ALUNOS_KPI_CARDS_META,
  TURMAS_KPI_CARDS_META,
  isDashboardCardHidden,
  isAlunosCardHidden,
  isTurmasCardHidden,
} from '@/lib/auth/moduleRouting'

interface ModulePage { key: string; label: string }
interface ModuleGroup { key: string; label: string; icon: React.ReactNode; pages: ModulePage[] }

const toSlug = (str: string) => str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, '-')

const normalizeString = (str: string) =>
  (str || '').trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "")

const matchesPerfil = (userPerfil: string, perfilNome: string): boolean => {
  if (!userPerfil || !perfilNome) return false
  const u = normalizeString(userPerfil)
  const p = normalizeString(perfilNome)
  if (u === p) return true

  if ((u === 'coordenacao' || u === 'coordenador') && (p === 'coordenacao' || p === 'coordenador')) return true
  if ((u.includes('direc') || u.includes('diretor')) && (p.includes('direc') || p.includes('diretor'))) return true
  if (u.includes('portaria') && p.includes('portaria')) return true
  if (u === 'secretaria' && p === 'secretaria') return true
  if (u === 'familia' && p === 'familia') return true

  return false
}

const isFamiliaPerfil = (perfilNome: string): boolean => {
  const p = normalizeString(perfilNome)
  return p === 'familia'
}

const MODULES_CONFIG: ModuleGroup[] = ALL_NAV_GROUPS.map(g => ({
  key: toSlug(g.title),
  label: g.title,
  icon: g.icon,
  pages: g.items
    .filter(item => {
      const lbl = (item.label || '').toUpperCase()
      const hrf = (item.href || '').toLowerCase()
      // CredImpacto é um módulo master independente e nunca deve constar dentro de Financeiro
      if (lbl.includes('CREDIMPACTO') || hrf.includes('credimpacto')) return false
      return true
    })
    .flatMap(item => {
      if (item.children) {
        return item.children
          .filter(child => {
            const cLbl = (child.label || '').toUpperCase()
            const cHrf = (child.href || '').toLowerCase()
            if (cLbl.includes('CREDIMPACTO') || cHrf.includes('credimpacto')) return false
            return true
          })
          .map(child => ({ key: child.href || toSlug(child.label), label: `${item.label} > ${child.label}` }))
      }
      return [{ key: item.href || toSlug(item.label), label: item.label }]
    })
}))
/* ── Skeletons e Estilos Premium de Carregamento ── */
const TableSkeleton = () => (
  <div className="table-container" style={{ animation: 'fadeIn 0.25s ease-out' }}>
    <table>
      <thead>
        <tr>
          <th style={{ width: '25%' }}><div className="skeleton-shimmer" style={{ height: 16, borderRadius: 6, width: 80 }} /></th>
          <th style={{ width: '15%' }}><div className="skeleton-shimmer" style={{ height: 16, borderRadius: 6, width: 60 }} /></th>
          <th style={{ width: '15%' }}><div className="skeleton-shimmer" style={{ height: 16, borderRadius: 6, width: 70 }} /></th>
          <th style={{ width: '15%' }}><div className="skeleton-shimmer" style={{ height: 16, borderRadius: 6, width: 100 }} /></th>
          <th style={{ width: '10%' }}><div className="skeleton-shimmer" style={{ height: 16, borderRadius: 6, width: 50 }} /></th>
          <th style={{ width: '10%' }}><div className="skeleton-shimmer" style={{ height: 16, borderRadius: 6, width: 50 }} /></th>
          <th style={{ width: '10%' }}><div className="skeleton-shimmer" style={{ height: 16, borderRadius: 6, width: 60 }} /></th>
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: 5 }).map((_, i) => (
          <tr key={i}>
            <td>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div className="skeleton-shimmer" style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0 }} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
                  <div className="skeleton-shimmer" style={{ height: 14, borderRadius: 6, width: '70%' }} />
                  <div className="skeleton-shimmer" style={{ height: 11, borderRadius: 6, width: '50%' }} />
                </div>
              </div>
            </td>
            <td><div className="skeleton-shimmer" style={{ height: 14, borderRadius: 6, width: '60%' }} /></td>
            <td><div className="skeleton-shimmer" style={{ height: 20, borderRadius: 12, width: 80 }} /></td>
            <td><div className="skeleton-shimmer" style={{ height: 14, borderRadius: 6, width: '80%' }} /></td>
            <td><div className="skeleton-shimmer" style={{ height: 20, borderRadius: 12, width: 50 }} /></td>
            <td><div className="skeleton-shimmer" style={{ height: 20, borderRadius: 12, width: 50 }} /></td>
            <td>
              <div style={{ display: 'flex', gap: 6 }}>
                <div className="skeleton-shimmer" style={{ width: 24, height: 24, borderRadius: 6 }} />
                <div className="skeleton-shimmer" style={{ width: 24, height: 24, borderRadius: 6 }} />
                <div className="skeleton-shimmer" style={{ width: 24, height: 24, borderRadius: 6 }} />
              </div>
            </td>
          </tr>
        ))}
                    </tbody>
            </table>
            
          </div>
);

const PerfisSkeleton = () => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14, animation: 'fadeIn 0.25s ease-out' }}>
    {Array.from({ length: 3 }).map((_, i) => (
      <div key={i} className="card" style={{ padding: 0, overflow: 'hidden', border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-surface))', height: 210 }}>
        <div className="skeleton-shimmer" style={{ height: 4 }} />
        <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div className="skeleton-shimmer" style={{ width: 48, height: 48, borderRadius: 12 }} />
            <div className="skeleton-shimmer" style={{ width: 68, height: 28, borderRadius: 8 }} />
          </div>
          <div className="skeleton-shimmer" style={{ height: 18, borderRadius: 6, width: '60%' }} />
          <div className="skeleton-shimmer" style={{ height: 14, borderRadius: 6, width: '90%' }} />
          <div className="skeleton-shimmer" style={{ height: 44, borderRadius: 10, width: '100%', marginTop: 8 }} />
        </div>
      </div>
    ))}
  </div>
);

/* ─── Types ─────────────────────────────────────── */
interface SysUser {
  id: string; nome: string; email: string; cargo: string
  perfil: string; status: 'ativo' | 'inativo'; twofa: boolean; ultimoAcesso: string
  hasDualRole?: boolean; dados?: any
}



// ALL_MODULOS is computed per-render from activeModules (see below)

const BLANK_USER: Omit<SysUser, 'id' | 'ultimoAcesso'> = {
  nome: '', email: '', cargo: '', perfil: 'Professor', status: 'ativo', twofa: false,
}

// Helper: Modern Premium Switch Component
const ModernSwitch = ({ checked, onChange, disabled, color }: { checked: boolean, onChange: () => void, disabled?: boolean, color?: string }) => (
  <div 
    onClick={(e) => { e.stopPropagation(); if(!disabled) onChange(); }}
    style={{
      width: 36, height: 20, borderRadius: 20,
      background: checked ? (color || 'hsl(var(--primary))') : 'hsl(var(--border-strong))',
      position: 'relative', cursor: disabled ? 'not-allowed' : 'pointer',
      transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
      opacity: disabled ? 0.5 : 1,
      flexShrink: 0
    }}
  >
    <div style={{
      width: 16, height: 16, borderRadius: '50%', background: '#fff',
      position: 'absolute', top: 2, left: checked ? 18 : 2,
      transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
      boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
    }}/>
  </div>
)

function Modal({ title, onClose, children, wide, zIndex = 1000 }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; zIndex?: number }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex, padding: '24px 20px', overflowY: 'auto', backdropFilter: 'blur(4px)' }}>
      <div style={{ background: 'hsl(var(--bg-surface))', borderRadius: 18, width: '100%', maxWidth: wide ? 760 : 580, border: '1px solid hsl(var(--border-default))', boxShadow: '0 24px 80px rgba(0,0,0,0.5)', marginBottom: 24, color: 'hsl(var(--text-primary))' }}>
        <div style={{ padding: '18px 24px', borderBottom: '1px solid hsl(var(--border-subtle))', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'sticky', top: 0, background: 'hsl(var(--bg-surface))', zIndex: 1, borderRadius: '18px 18px 0 0' }}>
          <div style={{ fontWeight: 800, fontSize: 16, color: 'hsl(var(--text-primary))' }}>{title}</div>
          <button onClick={onClose} className="btn btn-ghost btn-icon"><X size={16} /></button>
        </div>
        <div style={{ padding: '24px' }}>{children}</div>
      </div>
    </div>
  )
}

export default function UsuariosPage() {
  const [tab, setTab] = useState<'usuarios' | 'alunos' | 'responsaveis' | 'perfis' | 'logs' | 'tipos-conta'>('usuarios')
  const { activeModules, currentUserPerfil, currentUser } = useApp()
  const isDiretorGeral =
    currentUserPerfil === 'Diretor Geral' ||
    currentUserPerfil === 'Administrador' ||
    currentUserPerfil === 'Administrador Master' ||
    currentUser?.perfil === 'Diretor Geral' ||
    currentUser?.perfil === 'Administrador' ||
    currentUser?.perfil === 'Administrador Master' ||
    currentUser?.cargo === 'Administrador Master' ||
    currentUser?.cargo === 'Diretor Geral'

  // Perfil editor always shows ALL modules (active state doesn't restrict editing)
  const activeModulosKeys = MODULES_CONFIG

  const queryClient = useQueryClient()

  const [colabPage, setColabPage] = useState(1);
  const [colabLimit, setColabLimit] = useState(20);
  const [colabSearch, setColabSearch] = useState('');
  const [debouncedColabSearch, setDebouncedColabSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedColabSearch(colabSearch), 400);
    return () => clearTimeout(t);
  }, [colabSearch]);

  const { data: colabData, isLoading: isUsersLoading } = useApiQuery<any>(
    ['usuarios', 'colaboradores', String(colabPage), String(colabLimit), debouncedColabSearch],
    '/api/configuracoes/usuarios',
    { type: 'colaboradores', page: colabPage, limit: colabLimit, search: debouncedColabSearch },
    { noCache: true, staleTime: 0 }
  )
  const users: SysUser[] = colabData?.data || []
  const colabTotal = colabData?.total || 0;

  const { data: allColabData } = useApiQuery<any>(
    ['usuarios', 'all-colaboradores'],
    '/api/configuracoes/usuarios',
    { type: 'colaboradores', limit: 1000 },
    { noCache: true, staleTime: 0 }
  )
  const allUsers: SysUser[] = useMemo(() => {
    const rawAll: SysUser[] = allColabData?.data || []
    const byId = new Map<string, SysUser>()
    for (const u of rawAll) {
      if (u?.id) byId.set(u.id, u)
    }
    for (const u of users) {
      if (u?.id) {
        const prev = byId.get(u.id)
        byId.set(u.id, prev ? { ...prev, ...u } : u)
      }
    }
    return Array.from(byId.values()).sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR'))
  }, [allColabData?.data, users])

  const [authUsers] = useLocalStorage<any[]>('edu-auth-users', [])

  const { logSystemAction, perfis, setPerfis, perfisLoading } = useData();
  const [alunos, setAlunos, { loading: isAlunosLoading }] = useSupabaseArray<any>('alunos');

  // Calcula o total virtual de usuários ativos da Família (alunos ativos + responsáveis únicos vinculados a alunos ativos)
  const activeAlunosList = useMemo(
    () => (alunos || []).filter((a: any) => String(a?.status || a?.dados?.status || '').trim().toLowerCase() !== 'inativo'),
    [alunos]
  )

  const totalFamiliaUsuarios = useMemo(() => {
    let guardianKeys = new Set<string>()
    activeAlunosList.forEach(aluno => {
      const parseG = (g: any) => {
        if (!g.nome) return
        const isLegacyOutro = g.isOutro && !g.isFinanceiro && !g.isPedagogico
        const isNewOutro = String(g.tipo || g.role || '').toLowerCase() === 'outro'
        if (isLegacyOutro || isNewOutro) return
        guardianKeys.add(g.cpf || g.email || g.nome)
      }
      if ((aluno as any)._responsaveis && Array.isArray((aluno as any)._responsaveis)) {
        (aluno as any)._responsaveis.forEach(parseG)
      } else if ((aluno as any).responsaveis && Array.isArray((aluno as any).responsaveis)) {
        (aluno as any).responsaveis.forEach(parseG)
      } else if (aluno.responsavel) {
        guardianKeys.add((aluno as any).cpf_responsavel || (aluno as any).cpfResponsavel || aluno.responsavel)
      }
    })
    return activeAlunosList.length + guardianKeys.size
  }, [activeAlunosList])

  /* User CRUD state */
  const [userModal, setUserModal] = useState<'add' | 'edit' | null>(null)
  const [editingUserId, setEditingUserId] = useState<string | null>(null)
  const [deleteUserId, setDeleteUserId] = useState<string | null>(null)
  const [userForm, setUserForm] = useState<Omit<SysUser, 'id' | 'ultimoAcesso'>>(BLANK_USER)
  const [showUser, setShowUser] = useState<SysUser | null>(null)
  const [isSavingUser, setIsSavingUser] = useState(false)
  const [firstAccessModalOpen, setFirstAccessModalOpen] = useState(false)
  const [firstAccessTarget, setFirstAccessTarget] = useState<FirstAccessTargetUser | null>(null)
  const [inviteCampaignModalOpen, setInviteCampaignModalOpen] = useState(false)

  const { data: inviteHistoryResp } = useApiQuery<any>(
    ['first-access-invite-history'],
    '/api/comunicacao/primeiro-acesso-pendentes?historyOnly=true'
  )
  const inviteHistoryMap: Record<string, { sentAt: string; count: number }> =
    inviteHistoryResp?.history && typeof inviteHistoryResp.history === 'object'
      ? inviteHistoryResp.history
      : {}

  const formatInviteSentDate = (iso?: string) => {
    if (!iso) return ''
    try {
      const d = new Date(iso)
      if (isNaN(d.getTime())) return ''
      return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      })}`
    } catch {
      return ''
    }
  }

  /* Perfil CRUD state */
  const [perfilModal, setPerfilModal] = useState<'add' | 'edit' | null>(null)
  const [editingPerfilId, setEditingPerfilId] = useState<string | null>(null)
  const [deletePerfilId, setDeletePerfilId] = useState<string | null>(null)
  const [perfilForm, setPerfilForm] = useState<Omit<Perfil, 'id'>>({ nome: '', cor: '#3b82f6', descricao: '', permissoes: [], bloqueadoGestaoEscolar: false, bloqueadoAgendaDigital: false, bloqueadoGestaoPessoas: false, bloqueadoPlataformaShai: false, bloqueadoSimulados: false, bloqueadoProvasOnline: false, bloqueadoImpactoPlay: false, bloqueadoCredImpacto: false, bloqueadoKpisDashboard: false, bloqueadoCardsDashboard: [], bloqueadoKpisAlunos: false, bloqueadoCardsAlunos: [], bloqueadoKpisTurmas: false, bloqueadoCardsTurmas: [] })
  const [expandedModulos, setExpandedModulos] = useState<string[]>([])
  const [perfilModalTab, setPerfilModalTab] = useState<'permissoes' | 'usuarios'>('permissoes')
  const [perfilUserSearch, setPerfilUserSearch] = useState('')
  const [isVincularOpen, setIsVincularOpen] = useState(false)
  const [selectedUserIdToLink, setSelectedUserIdToLink] = useState('')
  const [isLinkingUser, setIsLinkingUser] = useState(false)

  const updateCachedUserList = (updater: (list: SysUser[]) => SysUser[]) => {
    queryClient.setQueriesData({ queryKey: ['usuarios'] }, (old: any) => {
      if (!old || !Array.isArray(old.data)) return old
      const nextData = updater(old.data)
      return {
        ...old,
        data: nextData,
        total: typeof old.total === 'number' ? Math.max(0, old.total + (nextData.length - old.data.length)) : nextData.length,
      }
    })
  }

  /* ── User actions ── */
  const openAddUser = () => { setUserForm(BLANK_USER); setUserModal('add') }
  const openEditUser = (u: SysUser) => { setUserForm({ nome: u.nome, email: u.email, cargo: u.cargo, perfil: u.perfil, status: u.status, twofa: u.twofa }); setEditingUserId(u.id); setUserModal('edit') }
  const openFirstAccessGenerator = (target: FirstAccessTargetUser | null = null) => {
    setFirstAccessTarget(target)
    setFirstAccessModalOpen(true)
  }
  const saveUser = async () => {
    if (!userForm.nome.trim() || !userForm.email.trim() || isSavingUser) return
    setIsSavingUser(true)
    if (userModal === 'add') {
      const uId = newId('U')
      const payload = { ...userForm, id: uId, ultimoAcesso: 'Nunca' }
      let createdUserId = uId
      try {
        const res = await fetch('/api/configuracoes/usuarios', { method: 'POST', body: JSON.stringify(payload) })
        if (!res.ok) { const err = await res.json(); alert('Erro na nuvem: ' + err.error); setIsSavingUser(false); return; }
        const createdData = await res.json().catch(() => null)
        if (createdData?.id) createdUserId = String(createdData.id)
      } catch(e) { alert('Erro critico ao salvar usuario'); setIsSavingUser(false); return; }
      
      const newUserObj: SysUser = {
        ...userForm,
        id: createdUserId,
        nome: userForm.nome.trim(),
        email: userForm.email.trim().toLowerCase(),
        ultimoAcesso: 'Nunca acessou',
      }
      updateCachedUserList(list => {
        const filtered = list.filter(u => u.id !== createdUserId && u.email.trim().toLowerCase() !== newUserObj.email)
        return [...filtered, newUserObj].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR'))
      })
      await queryClient.invalidateQueries({ queryKey: ['usuarios'] })
      logSystemAction('Config (Usuários)', 'Cadastro', `Novo usuário: ${userForm.nome}`, { registroId: createdUserId, detalhesDepois: userForm })
      setUserModal(null); setEditingUserId(null); setIsSavingUser(false)
      openFirstAccessGenerator({
        type: 'system_user',
        id: createdUserId,
        nome: userForm.nome.trim(),
        email: userForm.email.trim().toLowerCase(),
        sublabel: `${userForm.cargo || 'Colaborador'} • Perfil: ${userForm.perfil}`,
      })
      return
    } else if (editingUserId) {
      const uAntigo = users.find(u => u.id === editingUserId) || allUsers.find(u => u.id === editingUserId)
      try {
        const res = await fetch(`/api/configuracoes/usuarios/${editingUserId}`, { method: 'PUT', body: JSON.stringify(userForm) })
        if (!res.ok) { const err = await res.json(); alert('Erro na nuvem (Netlify/Local): ' + err.error); setIsSavingUser(false); return; }
      } catch(e) { alert('Erro critico ao atualizar'); setIsSavingUser(false); return; }

      updateCachedUserList(list =>
        list.map(u => u.id === editingUserId ? { ...u, ...userForm, nome: userForm.nome.trim(), email: userForm.email.trim().toLowerCase() } : u)
      )
      await queryClient.invalidateQueries({ queryKey: ['usuarios'] })
      logSystemAction('Config (Usuários)', 'Edição', `Atualização do usuário ${userForm.nome}`, { registroId: editingUserId, nomeRelacionado: userForm.nome, detalhesAntes: uAntigo, detalhesDepois: userForm })
    }
    setUserModal(null); setEditingUserId(null); setIsSavingUser(false)
  }
  const deleteUser = async () => {
    if (deleteUserId) {
      const uDel = users.find(u => u.id === deleteUserId) || allUsers.find(u => u.id === deleteUserId)
      try {
        const res = await fetch(`/api/configuracoes/usuarios/${deleteUserId}`, { method: 'DELETE' })
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Falha ao excluir o usuário.');
        }
      } catch(e: any) { alert(e.message || 'Falha ao excluir online'); return; }

      updateCachedUserList(list => list.filter(u => u.id !== deleteUserId))
      await queryClient.invalidateQueries({ queryKey: ['usuarios'] })
      logSystemAction('Config (Usuários)', 'Exclusão', `Exclusão do usuário ${uDel?.nome}`, { registroId: deleteUserId, nomeRelacionado: uDel?.nome, detalhesAntes: uDel })
      setDeleteUserId(null)
    }
  }

  const reiniciarAcesso = async (uid: string, nome: string) => {
    if (!confirm(`Deseja reiniciar o acesso de ${nome}? Ele perderá a senha atual e precisará criar uma nova no primeiro acesso.`)) return;
    try {
      const res = await fetch('/api/auth/reset-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'system_user', id: uid })
      });
      const data = await res.json();
      if (res.ok) {
        alert(data.message || 'Primeiro acesso reiniciado com sucesso!');
        queryClient.invalidateQueries({ queryKey: ['usuarios'] });
      } else {
        alert(data.error || 'Erro ao reiniciar acesso.');
      }
    } catch (e) {
      alert('Erro ao comunicar com o servidor.');
    }
  }

  /* ── Perfil actions ── */
  /* ── Perfil actions ── */
  const openAddPerfil = () => {
    setPerfilForm({ nome: '', cor: '#3b82f6', descricao: '', permissoes: [], bloqueadoGestaoEscolar: false, bloqueadoAgendaDigital: false, bloqueadoGestaoPessoas: false, bloqueadoPlataformaShai: false, bloqueadoSimulados: false, bloqueadoProvasOnline: false, bloqueadoImpactoPlay: false, bloqueadoCredImpacto: false, bloqueadoKpisDashboard: false, bloqueadoCardsDashboard: [], bloqueadoKpisAlunos: false, bloqueadoCardsAlunos: [], bloqueadoKpisTurmas: false, bloqueadoCardsTurmas: [] })
    setEditingPerfilId(null)
    setPerfilModalTab('permissoes')
    setPerfilUserSearch('')
    setIsVincularOpen(false)
    setSelectedUserIdToLink('')
    setPerfilModal('add')
  }
  const openEditPerfil = (p: any, defaultTab: 'permissoes' | 'usuarios' = 'permissoes') => {
    queryClient.invalidateQueries({ queryKey: ['usuarios'] })
    setPerfilForm({
      nome: p.nome,
      cor: p.cor,
      descricao: p.descricao,
      permissoes: p.permissoes || [],
      bloqueadoGestaoEscolar: p.bloqueadoGestaoEscolar || false,
      bloqueadoAgendaDigital: p.bloqueadoAgendaDigital || false,
      bloqueadoGestaoPessoas: p.bloqueadoGestaoPessoas || false,
      bloqueadoPlataformaShai: p.bloqueadoPlataformaShai || false,
      bloqueadoSimulados: p.bloqueadoSimulados || false,
      bloqueadoProvasOnline: p.bloqueadoProvasOnline || false,
      bloqueadoImpactoPlay: p.bloqueadoImpactoPlay || false,
      bloqueadoCredImpacto: p.bloqueadoCredImpacto || false,
      bloqueadoKpisDashboard: p.bloqueadoKpisDashboard || false,
      bloqueadoCardsDashboard: Array.isArray(p.bloqueadoCardsDashboard) ? p.bloqueadoCardsDashboard : [],
      bloqueadoKpisAlunos: p.bloqueadoKpisAlunos || false,
      bloqueadoCardsAlunos: Array.isArray(p.bloqueadoCardsAlunos) ? p.bloqueadoCardsAlunos : [],
      bloqueadoKpisTurmas: p.bloqueadoKpisTurmas || false,
      bloqueadoCardsTurmas: Array.isArray(p.bloqueadoCardsTurmas) ? p.bloqueadoCardsTurmas : [],
    })
    setEditingPerfilId(p.id)
    setPerfilModalTab(defaultTab)
    setPerfilUserSearch('')
    setIsVincularOpen(false)
    setSelectedUserIdToLink('')
    setPerfilModal('edit')
  }
  const savePerfil = () => {
    if (!perfilForm.nome.trim()) return
    let updatedList: Perfil[] = []
    if (perfilModal === 'add') {
      const pId = newId('PERF')
      updatedList = [...(perfis || []), { ...perfilForm, id: pId } as Perfil]
      setPerfis(updatedList)
      logSystemAction('Config (Usuários)', 'Cadastro', `Novo perfil: ${perfilForm.nome}`, { registroId: pId, nomeRelacionado: perfilForm.nome, detalhesDepois: perfilForm })
    } else if (editingPerfilId) {
      const pAntigo = (perfis || []).find(p => p.id === editingPerfilId)
      updatedList = (perfis || []).map(p => p.id === editingPerfilId ? { ...perfilForm, id: editingPerfilId } as Perfil : p)
      setPerfis(updatedList)
      logSystemAction('Config (Usuários)', 'Edição', `Atualização do perfil ${perfilForm.nome}`, { registroId: editingPerfilId, nomeRelacionado: perfilForm.nome, detalhesAntes: pAntigo, detalhesDepois: perfilForm })
    }
    if (updatedList.length > 0) {
      setCachedPerfis(updatedList)
    }
    setPerfilModal(null); setEditingPerfilId(null)
  }
  const deletePerfil = () => {
    if (deletePerfilId) {
      const pDel = (perfis || []).find(p => p.id === deletePerfilId)
      const updatedList = (perfis || []).filter(p => p.id !== deletePerfilId)
      setPerfis(updatedList)
      setCachedPerfis(updatedList)
      logSystemAction('Config (Usuários)', 'Exclusão', `Exclusão do perfil ${pDel?.nome}`, { registroId: deletePerfilId, detalhesAntes: pDel })
      setDeletePerfilId(null)
    }
  }

  const originalEditingPerfil = useMemo(() => {
    if (!editingPerfilId) return null
    return (perfis || []).find(p => p.id === editingPerfilId) || null
  }, [editingPerfilId, perfis])

  const targetPerfilNome = perfilForm.nome || originalEditingPerfil?.nome || ''
  const isTargetFamilia = isFamiliaPerfil(targetPerfilNome)

  const linkedColabs = useMemo(() => {
    if (!targetPerfilNome.trim()) return []
    return (allUsers || []).filter(u => 
      matchesPerfil(u.perfil, targetPerfilNome) ||
      (originalEditingPerfil?.nome && matchesPerfil(u.perfil, originalEditingPerfil.nome))
    )
  }, [allUsers, targetPerfilNome, originalEditingPerfil?.nome])

  const filteredLinkedColabs = useMemo(() => {
    const q = normalizeString(perfilUserSearch)
    if (!q) return linkedColabs
    return linkedColabs.filter(u =>
      normalizeString(u.nome).includes(q) ||
      normalizeString(u.email).includes(q) ||
      normalizeString(u.cargo).includes(q) ||
      normalizeString(u.perfil).includes(q)
    )
  }, [linkedColabs, perfilUserSearch])

  const filteredFamiliaAlunos = useMemo(() => {
    if (!isTargetFamilia) return []
    const q = normalizeString(perfilUserSearch)
    if (!q) return []
    return (alunos || []).filter(a =>
      normalizeString(a.nome).includes(q) ||
      normalizeString(a.matricula || '').includes(q) ||
      normalizeString(a.responsavel || '').includes(q) ||
      normalizeString(a.turma || '').includes(q)
    ).slice(0, 40)
  }, [isTargetFamilia, perfilUserSearch, alunos])

  const totalLinkedCount = isTargetFamilia
    ? linkedColabs.length + totalFamiliaUsuarios
    : linkedColabs.length

  const availableColabsToLink = useMemo(() => {
    if (!targetPerfilNome.trim()) return []
    return (allUsers || []).filter(u =>
      !matchesPerfil(u.perfil, targetPerfilNome) &&
      (!originalEditingPerfil?.nome || !matchesPerfil(u.perfil, originalEditingPerfil.nome))
    )
  }, [allUsers, targetPerfilNome, originalEditingPerfil?.nome])

  const vincularUsuarioAoPerfil = async () => {
    if (!selectedUserIdToLink || isLinkingUser || !targetPerfilNome.trim()) return
    const targetUser = allUsers.find(u => u.id === selectedUserIdToLink)
    if (!targetUser) return
    setIsLinkingUser(true)
    try {
      const res = await fetch(`/api/configuracoes/usuarios/${selectedUserIdToLink}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ perfil: targetPerfilNome })
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        alert('Erro ao vincular: ' + (err.error || 'Falha na resposta do servidor'))
        setIsLinkingUser(false)
        return
      }
      updateCachedUserList(list =>
        list.map(u => u.id === selectedUserIdToLink ? { ...u, perfil: targetPerfilNome } : u)
      )
      await queryClient.invalidateQueries({ queryKey: ['usuarios'] })
      logSystemAction('Config (Usuários)', 'Edição', `Usuário ${targetUser.nome} vinculado ao perfil ${targetPerfilNome}`, {
        registroId: selectedUserIdToLink,
        nomeRelacionado: targetUser.nome,
        detalhesDepois: { perfil: targetPerfilNome }
      })
      setSelectedUserIdToLink('')
      setIsVincularOpen(false)
    } catch (e: any) {
      alert('Erro ao conectar com servidor.')
    } finally {
      setIsLinkingUser(false)
    }
  }

  const desvincularUsuarioDoPerfil = async (u: SysUser) => {
    if (!confirm(`Deseja desvincular ${u.nome} do perfil "${targetPerfilNome}"? O perfil dele será alterado para "Colaborador".`)) return
    try {
      const res = await fetch(`/api/configuracoes/usuarios/${u.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ perfil: 'Colaborador' })
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        alert('Erro ao desvincular: ' + (err.error || 'Falha na resposta do servidor'))
        return
      }
      updateCachedUserList(list =>
        list.map(item => item.id === u.id ? { ...item, perfil: 'Colaborador' } : item)
      )
      await queryClient.invalidateQueries({ queryKey: ['usuarios'] })
      logSystemAction('Config (Usuários)', 'Edição', `Usuário ${u.nome} desvinculado do perfil ${targetPerfilNome}`, {
        registroId: u.id,
        nomeRelacionado: u.nome,
        detalhesDepois: { perfil: 'Colaborador' }
      })
    } catch (e) {
      alert('Erro ao conectar com servidor.')
    }
  }
  const togglePermissao = (key: string) => {
    setPerfilForm(prev => ({
      ...prev,
      permissoes: prev.permissoes.includes(key) ? prev.permissoes.filter(m => m !== key) : [...prev.permissoes, key],
    }))
  }

  const toggleModulo = (mod: ModuleGroup) => {
    const allKeys = [mod.key, ...mod.pages.map(p => p.key)]
    const allOn = allKeys.every(k => perfilForm.permissoes.includes(k))
    setPerfilForm(prev => ({
      ...prev,
      permissoes: allOn
        ? prev.permissoes.filter(m => !allKeys.includes(m))
        : [...new Set([...prev.permissoes, ...allKeys])],
    }))
  }

  const perfilByName = (name: string) => (perfis || []).find(p => matchesPerfil(name, p.nome))

  return (
    <div>
      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes shimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }
        .skeleton-shimmer {
          background: linear-gradient(90deg, hsl(var(--bg-elevated)) 25%, hsl(var(--border-subtle)) 50%, hsl(var(--bg-elevated)) 75%);
          background-size: 200% 100%;
          animation: shimmer 1.5s infinite linear;
        }
      `}} />
      <div className="page-header usuarios-header">
        <div>
          <h1 className="page-title">Usuários & Acessos</h1>
          <p className="page-subtitle">Controle de usuários, perfis, permissões e auditoria de acesso</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setInviteCampaignModalOpen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              border: '1px solid rgba(16,185,129,0.4)',
              background: 'linear-gradient(135deg, rgba(16,185,129,0.12) 0%, rgba(37,99,235,0.1) 100%)',
              color: '#059669',
              fontWeight: 800,
            }}
          >
            <Mail size={13} />
            Campanha E-mail 1º Acesso (App / Lojas)
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => openFirstAccessGenerator(null)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              border: '1px solid rgba(59,130,246,0.35)',
              background: 'rgba(59,130,246,0.08)',
              color: '#3b82f6',
              fontWeight: 700,
            }}
          >
            <Key size={13} />
            Criar 1º Acesso (Senha Aleatória)
          </button>
          <button className="btn btn-primary btn-sm" onClick={openAddUser}><Plus size={13} />Novo Usuário</button>
        </div>
      </div>

      <div className="tab-list usuarios-tab-list" style={{ marginBottom: 20 }}>
        <button className={`tab-trigger ${tab === 'tipos-conta' ? 'active' : ''}`} onClick={() => setTab('tipos-conta')}><Layers size={12} />Tipos de Conta</button>
        <button className={`tab-trigger ${tab === 'usuarios' ? 'active' : ''}`} onClick={() => setTab('usuarios')}>
          <Shield size={12} />Colaboradores
          {users.length > 0 && <span style={{ marginLeft: 6, fontSize: 10, background: 'rgba(0,0,0,0.1)', padding: '2px 6px', borderRadius: 10 }}>{colabTotal}</span>}
        </button>
        <button className={`tab-trigger ${tab === 'alunos' ? 'active' : ''}`} onClick={() => setTab('alunos')}>
          <GraduationCap size={12} />Alunos
          {activeAlunosList.length > 0 && <span style={{ marginLeft: 6, fontSize: 10, background: 'rgba(0,0,0,0.1)', padding: '2px 6px', borderRadius: 10 }}>{activeAlunosList.length}</span>}
        </button>
        <button className={`tab-trigger ${tab === 'responsaveis' ? 'active' : ''}`} onClick={() => setTab('responsaveis')}>
          <Users size={12} />Responsáveis
          {totalFamiliaUsuarios > activeAlunosList.length && <span style={{ marginLeft: 6, fontSize: 10, background: 'rgba(0,0,0,0.1)', padding: '2px 6px', borderRadius: 10 }}>{Math.max(0, totalFamiliaUsuarios - activeAlunosList.length)}</span>}
        </button>
        <button className={`tab-trigger ${tab === 'perfis' ? 'active' : ''}`} onClick={() => setTab('perfis')}><Lock size={12} />Perfis & Permissões</button>
        <button className={`tab-trigger ${tab === 'logs' ? 'active' : ''}`} onClick={() => setTab('logs')}>📋 Logs de Acesso</button>
      </div>

      {/* ── USUÁRIOS ── */}
      {tab === 'usuarios' && (
        isUsersLoading && !colabSearch ? (
          <TableSkeleton />
        ) : allUsers.length === 0 && !colabSearch && !debouncedColabSearch ? (
          <div style={{ textAlign: 'center', padding: '60px', color: 'hsl(var(--text-muted))' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>👤</div>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>Nenhum usuário cadastrado</div>
            <div style={{ fontSize: 13, marginBottom: 20 }}>Adicione usuários para controlar o acesso à plataforma</div>
            <button className="btn btn-primary" onClick={openAddUser}><Plus size={13} />Inserir primeiro usuário</button>
          </div>
        ) : (
          <div>
            <div className="usuarios-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div className="usuarios-toolbar-search-wrap" style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  type="text"
                  placeholder="Buscar colaborador..."
                  value={colabSearch}
                  onChange={(e) => { setColabSearch(e.target.value); setColabPage(1); }}
                  style={{ padding: '8px 32px 8px 32px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontSize: 13, width: 260, fontWeight: 500 }}
                />
                {colabSearch && (
                  <button
                    type="button"
                    onClick={() => { setColabSearch(''); setColabPage(1); }}
                    style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', padding: 2, display: 'flex', alignItems: 'center' }}
                    title="Limpar busca"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <div className="usuarios-toolbar-actions" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <select 
                  value={colabLimit} 
                  onChange={(e) => { setColabLimit(Number(e.target.value)); setColabPage(1); }}
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontSize: 13, fontWeight: 500 }}
                >
                  <option value={20} style={{ color: '#0f172a', background: '#ffffff' }}>20 por pág.</option>
                  <option value={50} style={{ color: '#0f172a', background: '#ffffff' }}>50 por pág.</option>
                  <option value={100} style={{ color: '#0f172a', background: '#ffffff' }}>100 por pág.</option>
                </select>
                <div style={{ fontSize: 13, color: '#64748b' }}>
                  Total: <strong style={{ color: '#0f172a' }}>{colabTotal}</strong>
                </div>
              </div>
            </div>
            <div className="table-container">
            <table>
              <thead><tr><th>Usuário</th><th>Cargo</th><th>Perfil</th><th>Último Acesso</th><th>2FA</th><th>Status</th><th>Ações</th></tr></thead>
              <tbody>
                {isUsersLoading ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: 'hsl(var(--text-muted))' }}>
                      Buscando colaboradores...
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '40px 20px', color: 'hsl(var(--text-muted))' }}>
                      <div style={{ fontSize: 28, marginBottom: 8 }}>🔍</div>
                      <div style={{ fontWeight: 700, fontSize: 14, color: 'hsl(var(--text-primary))', marginBottom: 4 }}>
                        {colabSearch ? `Nenhum colaborador encontrado para "${colabSearch}"` : 'Nenhum colaborador encontrado.'}
                      </div>
                      <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))', marginBottom: colabSearch ? 12 : 0 }}>
                        {colabSearch ? 'Tente verificar a ortografia ou buscar por cargo/e-mail.' : 'Adicione novos colaboradores usando o botão acima.'}
                      </div>
                      {colabSearch && (
                        <button 
                          type="button"
                          className="btn btn-ghost btn-sm" 
                          onClick={() => { setColabSearch(''); setColabPage(1); }}
                        >
                          Limpar busca
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  users.map(u => {
                    const p = perfilByName(u.perfil)
                  return (
                    <tr key={u.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 13, fontWeight: 600 }}>{u.nome}</span>
                          {(u.hasDualRole || (u as any).dados?.responsavel_id) && (
                            <span 
                              style={{ 
                                padding: '2px 7px', 
                                background: 'rgba(168, 85, 247, 0.15)', 
                                color: '#c084fc', 
                                border: '1px solid rgba(168, 85, 247, 0.3)', 
                                borderRadius: 6, 
                                fontWeight: 700, 
                                fontSize: 10, 
                                display: 'inline-flex', 
                                alignItems: 'center', 
                                gap: 3 
                              }} 
                              title="Papel Duplo: Este colaborador também possui cadastro ativo como Responsável por aluno(s)"
                            >
                              <Users size={10} /> + Responsável
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>{u.email}</div>
                      </td>

                      <td style={{ fontSize: 12 }}>{u.cargo || '—'}</td>
                      <td>
                        <span className="badge badge-primary" style={{ background: p ? `${p.cor}20` : undefined, color: p?.cor }}>{u.perfil}</span>
                      </td>
                      <td style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <span>{u.ultimoAcesso || '—'}</span>
                          {(!u.ultimoAcesso || u.ultimoAcesso === 'Nunca acessou') &&
                            u.email &&
                            inviteHistoryMap[u.email.trim().toLowerCase()]?.sentAt && (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  padding: '2px 7px',
                                  borderRadius: 6,
                                  background: '#dcfce7',
                                  border: '1px solid #bbf7d0',
                                  color: '#15803d',
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  width: 'fit-content',
                                }}
                              >
                                📨 Enviado em {formatInviteSentDate(inviteHistoryMap[u.email.trim().toLowerCase()].sentAt)}
                              </span>
                            )}
                        </div>
                      </td>
                      <td>{u.twofa ? <span className="badge badge-success"><Shield size={9} />Ativo</span> : <span className="badge badge-neutral">Inativo</span>}</td>
                      <td><span className={`badge ${u.status === 'ativo' ? 'badge-success' : 'badge-neutral'}`}>{u.status}</span></td>
                      <td>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button className="btn btn-ghost btn-icon btn-sm" title="Ver detalhes" onClick={() => setShowUser(u)}><Eye size={12} /></button>
                          <button className="btn btn-ghost btn-icon btn-sm" title="Editar" onClick={() => openEditUser(u)}><Pencil size={12} /></button>
                          <button
                            className="btn btn-ghost btn-icon btn-sm"
                            title="Criar 1º Acesso / Gerar Senha Aleatória"
                            style={{ color: '#3b82f6' }}
                            onClick={() =>
                              openFirstAccessGenerator({
                                type: 'system_user',
                                id: u.id,
                                nome: u.nome,
                                email: u.email,
                                sublabel: `${u.cargo || 'Colaborador'} • Perfil: ${u.perfil}`,
                              })
                            }
                          >
                            <Key size={12} />
                          </button>
                          <button className="btn btn-ghost btn-icon btn-sm" title="Reiniciar 1º Acesso" onClick={() => reiniciarAcesso(u.id, u.nome)}><RotateCcw size={12} /></button>
                          <button className="btn btn-ghost btn-icon btn-sm" title="Excluir" style={{ color: '#f87171' }} onClick={() => setDeleteUserId(u.id)}><Trash2 size={12} /></button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
              </tbody>
                        </table>
            
            {colabTotal > colabLimit && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderTop: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: 13, color: '#64748b', fontWeight: 500 }}>
                  Mostrando {(colabPage - 1) * colabLimit + 1} a {Math.min(colabPage * colabLimit, colabTotal)} de {colabTotal}
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button 
                    onClick={() => setColabPage(p => Math.max(1, p - 1))}
                    disabled={colabPage === 1}
                    style={{
                      padding: '6px 14px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      background: colabPage === 1 ? '#f8fafc' : '#ffffff',
                      color: colabPage === 1 ? '#94a3b8' : '#0f172a',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: colabPage === 1 ? 'not-allowed' : 'pointer',
                      transition: 'all 0.15s'
                    }}
                  >
                    Anterior
                  </button>
                  <button 
                    onClick={() => setColabPage(p => p + 1)}
                    disabled={colabPage * colabLimit >= colabTotal}
                    style={{
                      padding: '6px 14px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      background: colabPage * colabLimit >= colabTotal ? '#f8fafc' : '#ffffff',
                      color: colabPage * colabLimit >= colabTotal ? '#94a3b8' : '#0f172a',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: colabPage * colabLimit >= colabTotal ? 'not-allowed' : 'pointer',
                      transition: 'all 0.15s'
                    }}
                  >
                    Próximo
                  </button>
                </div>
              </div>
            )}
          </div>
          </div>
        )
      )}

      {/* ── ALUNOS & RESPONSÁVEIS ── */}
      {tab === 'alunos' && <AuthAlunosTab />}
      {tab === 'responsaveis' && <AuthResponsaveisTab />}

      {/* ── TIPOS DE CONTA ── */}
      {tab === 'tipos-conta' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24, animation: 'fadeIn 0.3s ease-out' }}>
          <div style={{ padding: '24px 32px', borderRadius: 20, background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)', color: '#ffffff', boxShadow: '0 12px 32px rgba(124,58,237,0.2)' }}>
            <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 8, color: '#ffffff', letterSpacing: '-0.02em' }}>Tipos de Credenciais</h2>
            <p style={{ fontSize: 15, color: 'rgba(255,255,255,0.85)', maxWidth: 600, lineHeight: 1.6 }}>O Impacto Edu utiliza uma arquitetura unificada de identidades para garantir o acesso correto a todos os perfis do ecossistema educacional.</p>
          </div>
          
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
            {[
              { 
                icon: '🛡️', title: 'Colaboradores', color: '#3b82f6', bg: 'rgba(59,130,246,0.08)',
                desc: 'Diretores, professores e funcionários admin que gerenciam a instituição.',
                features: ['Acesso ao Enterprise ERP', 'Gerenciamento de Módulos (RH, Financeiro)', 'Permissões granulares por cargo']
              },
              { 
                icon: '🎓', title: 'Alunos', color: '#10b981', bg: 'rgba(16,185,129,0.08)',
                desc: 'Acesso da ponta para os estudantes acompanharem seu desempenho acadêmico.',
                features: ['Acesso à Portal do Aluno/Agenda', 'Material Didático & Tarefas', 'Boletim em tempo real']
              },
              { 
                icon: '👥', title: 'Responsáveis', color: '#8b5cf6', bg: 'rgba(139,92,246,0.08)',
                desc: 'Acesso para pais/guardiões acompanharem os alunos e pendências financeiras.',
                features: ['Pagamento de Mensalidades', 'Agenda, Ocorrências e Avisos', 'Vínculo com múltiplos filhos']
              }
            ].map(type => (
              <div key={type.title} className="card" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-surface))', position: 'relative', overflow: 'hidden' }}>
                <div style={{ position: 'absolute', top: 0, right: 0, width: 120, height: 120, background: type.bg, filter: 'blur(40px)', borderRadius: '50%', transform: 'translate(30%, -30%)' }} />
                <div style={{ width: 56, height: 56, borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, background: 'hsl(var(--bg-elevated))', boxShadow: '0 8px 16px rgba(0,0,0,0.05)', zIndex: 1 }}>{type.icon}</div>
                <div style={{ zIndex: 1 }}>
                  <h3 style={{ fontSize: 18, fontWeight: 800, color: 'hsl(var(--text-primary))', marginBottom: 6 }}>{type.title}</h3>
                  <p style={{ fontSize: 13, color: 'hsl(var(--text-secondary))', lineHeight: 1.5, minHeight: 40 }}>{type.desc}</p>
                </div>
                <div style={{ background: 'hsl(var(--bg-elevated))', padding: '16px 20px', borderRadius: 12, marginTop: 'auto', border: '1px solid hsl(var(--border-subtle))', zIndex: 1 }}>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {type.features.map(f => (
                      <li key={f} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'hsl(var(--text-primary))', fontWeight: 500 }}>
                        <div style={{ width: 6, height: 6, borderRadius: '50%', background: type.color }} /> {f}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── PERFIS & PERMISSÕES ── */}
      {tab === 'perfis' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn-primary btn-sm" onClick={openAddPerfil}><Plus size={13} />Novo Perfil</button>
          </div>
          {perfisLoading ? (
            <PerfisSkeleton />
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
              {(perfis || []).map(p => (
                <div 
                  key={p.id} 
                  className="card" 
                  onClick={() => openEditPerfil(p, 'permissoes')}
                  style={{ 
                    padding: 0, 
                    overflow: 'hidden', 
                    border: '1px solid hsl(var(--border-subtle))', 
                    background: 'linear-gradient(180deg, hsl(var(--bg-surface)) 0%, hsl(var(--bg-base)) 100%)',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                  }}
                >
                   <div style={{ height: 4, background: p.cor }} />
                   <div style={{ padding: '24px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                        <div style={{ width: 48, height: 48, borderRadius: 12, background: `${p.cor}12`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 8px 24px ${p.cor}15` }}>
                          <Shield size={22} color={p.cor} />
                        </div>
                        <div style={{ display: 'flex', gap: 4, background: 'hsl(var(--bg-elevated))', borderRadius: 8, padding: 4, border: '1px solid hsl(var(--border-subtle))' }}>
                          <button 
                            className="btn btn-ghost btn-icon btn-sm" 
                            title="Editar Perfil"
                            onClick={(e) => { e.stopPropagation(); openEditPerfil(p, 'permissoes'); }}
                          >
                            <Pencil size={13} />
                          </button>
                          <button 
                            className="btn btn-ghost btn-icon btn-sm" 
                            style={{ color: '#ef4444' }} 
                            title="Excluir Perfil"
                            onClick={(e) => { e.stopPropagation(); setDeletePerfilId(p.id); }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4, color: 'hsl(var(--text-primary))' }}>{p.nome}</div>
                      <div style={{ fontSize: 13, color: 'hsl(var(--text-secondary))', lineHeight: 1.5, marginBottom: 20 }}>{p.descricao}</div>
                      
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px', background: 'hsl(var(--bg-elevated))', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))' }}>
                          <div 
                            style={{ flex: 1, cursor: 'pointer' }}
                            title="Clique para ver usuários vinculados"
                            onClick={(e) => { e.stopPropagation(); openEditPerfil(p, 'usuarios'); }}
                          >
                             <div style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Membros</div>
                             <div style={{ fontSize: 20, fontWeight: 900, color: p.cor, display: 'flex', alignItems: 'center', gap: 8 }}>
                               {allUsers.filter(u => matchesPerfil(u.perfil, p.nome)).length + (isFamiliaPerfil(p.nome) ? totalFamiliaUsuarios : 0)}
                               <span style={{ fontSize: 11, fontWeight: 600, color: 'hsl(var(--text-secondary))', background: `${p.cor}15`, padding: '2px 8px', borderRadius: 10 }}>Ativos</span>
                             </div>
                          </div>
                          <div style={{ width: 1, height: 32, background: 'hsl(var(--border-subtle))' }} />
                          <div style={{ flex: 1 }}>
                             <div style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Restrições</div>
                             <div style={{ fontSize: 13, fontWeight: 600, color: 'hsl(var(--text-primary))', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                               <span>{p.nome === 'Diretor Geral' ? 'Acesso Livre' : `${p.permissoes.length} Módulos`}</span>
                               {(p.bloqueadoKpisDashboard || (p.bloqueadoCardsDashboard && p.bloqueadoCardsDashboard.length > 0) || p.bloqueadoKpisAlunos || (p.bloqueadoCardsAlunos && p.bloqueadoCardsAlunos.length > 0) || p.bloqueadoKpisTurmas || (p.bloqueadoCardsTurmas && p.bloqueadoCardsTurmas.length > 0)) && (
                                 <span
                                   title="Visualização de KPIs restrita neste perfil"
                                   style={{
                                     display: 'inline-flex',
                                     alignItems: 'center',
                                     gap: 4,
                                     fontSize: 10,
                                     fontWeight: 700,
                                     padding: '2px 6px',
                                     borderRadius: 6,
                                     background: 'rgba(245, 158, 11, 0.14)',
                                     color: '#f59e0b',
                                     border: '1px solid rgba(245, 158, 11, 0.28)',
                                   }}
                                 >
                                   <EyeOff size={10} /> KPIs Ocultos
                                 </span>
                               )}
                             </div>
                          </div>
                      </div>
                   </div>
                </div>
              ))}
            </div>
            )}
          </div>
        )}

      {/* ── LOGS ── */}
      {tab === 'logs' && (
        isUsersLoading ? (
          <TableSkeleton />
        ) : (
          <div className="table-container">
            <table>
              <thead><tr><th>Usuário</th><th>Ação</th><th>Módulo</th><th>Data/Hora</th></tr></thead>
              <tbody>
                {users.length === 0 ? (
                  <tr><td colSpan={4} style={{ textAlign: 'center', padding: '30px', color: 'hsl(var(--text-muted))' }}>Nenhum log registrado. Adicione usuários ao sistema.</td></tr>
                ) : (
                  users.slice(0, 5).map((u, i) => (
                    <tr key={i}>
                      <td style={{ fontSize: 12, fontWeight: 600 }}>{u.nome}</td>
                      <td style={{ fontSize: 12 }}>Login</td>
                      <td><span className="badge badge-neutral" style={{ fontSize: 10 }}>Dashboard</span></td>
                      <td style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <span>{u.ultimoAcesso || '—'}</span>
                          {(!u.ultimoAcesso || u.ultimoAcesso === 'Nunca acessou') &&
                            u.email &&
                            inviteHistoryMap[u.email.trim().toLowerCase()]?.sentAt && (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  padding: '2px 7px',
                                  borderRadius: 6,
                                  background: '#dcfce7',
                                  border: '1px solid #bbf7d0',
                                  color: '#15803d',
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  width: 'fit-content',
                                }}
                              >
                                📨 Enviado em {formatInviteSentDate(inviteHistoryMap[u.email.trim().toLowerCase()].sentAt)}
                              </span>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* ── MODALS ── */}
      {/* User Add/Edit */}
      {userModal && (
        <Modal title={userModal === 'add' ? 'Novo Usuário' : 'Editar Usuário'} onClose={() => setUserModal(null)} zIndex={1100}>
          <div style={{ display: 'grid', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div><label className="form-label">Nome completo *</label><input className="form-input" value={userForm.nome} onChange={e => setUserForm(p => ({ ...p, nome: e.target.value }))} placeholder="Ex: Dr. João Silva" /></div>
              <div><label className="form-label">E-mail *</label><input className="form-input" type="email" value={userForm.email} onChange={e => setUserForm(p => ({ ...p, email: e.target.value }))} placeholder="joao@escola.com" /></div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div><label className="form-label">Cargo</label><input className="form-input" value={userForm.cargo} onChange={e => setUserForm(p => ({ ...p, cargo: e.target.value }))} placeholder="Ex: Diretor" /></div>
              <div><label className="form-label">Perfil de acesso *</label>
                <select className="form-input" value={userForm.perfil} onChange={e => setUserForm(p => ({ ...p, perfil: e.target.value }))}>
                  {perfis.map(p => <option key={p.id} value={p.nome}>{p.nome}</option>)}
                </select>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div><label className="form-label">Status</label>
                <select className="form-input" value={userForm.status} onChange={e => setUserForm(p => ({ ...p, status: e.target.value as 'ativo' | 'inativo' }))}>
                  <option value="ativo">Ativo</option><option value="inativo">Inativo</option>
                </select>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 22 }}>
                <input type="checkbox" id="twofa" checked={userForm.twofa} onChange={e => setUserForm(p => ({ ...p, twofa: e.target.checked }))} />
                <label htmlFor="twofa" style={{ fontSize: 13, cursor: 'pointer' }}>Exigir autenticação 2FA</label>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
            <button className="btn btn-ghost" onClick={() => setUserModal(null)} disabled={isSavingUser}>Cancelar</button>
            <button className="btn btn-primary" onClick={saveUser} disabled={isSavingUser} style={{ opacity: isSavingUser ? 0.7 : 1 }}>
              <Save size={13} />{isSavingUser ? 'Salvando...' : (userModal === 'add' ? 'Inserir Usuário' : 'Salvar alterações')}
            </button>
          </div>
        </Modal>
      )}

      {/* Perfil Add/Edit */}
      {perfilModal && (
        <Modal 
          title={perfilModal === 'add' ? 'Novo Perfil de Acesso' : (perfilForm.nome ? `Perfil: ${perfilForm.nome}` : 'Editar Perfil')} 
          onClose={() => setPerfilModal(null)} 
          wide
        >
          {/* Navegação por Abas do Perfil */}
          <div style={{
            display: 'flex',
            gap: 8,
            padding: 4,
            background: 'hsl(var(--bg-base))',
            borderRadius: 12,
            marginBottom: 20,
            border: '1px solid hsl(var(--border-subtle))'
          }}>
            <button
              type="button"
              onClick={() => setPerfilModalTab('permissoes')}
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                padding: '10px 16px',
                borderRadius: 9,
                fontSize: 13,
                fontWeight: perfilModalTab === 'permissoes' ? 700 : 500,
                border: 'none',
                cursor: 'pointer',
                transition: 'all 0.2s',
                background: perfilModalTab === 'permissoes' ? 'hsl(var(--bg-surface))' : 'transparent',
                color: perfilModalTab === 'permissoes' ? 'hsl(var(--text-primary))' : 'hsl(var(--text-secondary))',
                boxShadow: perfilModalTab === 'permissoes' ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              <Shield size={15} color={perfilModalTab === 'permissoes' ? perfilForm.cor : undefined} />
              <span>Permissões & Módulos</span>
            </button>

            <button
              type="button"
              onClick={() => setPerfilModalTab('usuarios')}
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                padding: '10px 16px',
                borderRadius: 9,
                fontSize: 13,
                fontWeight: perfilModalTab === 'usuarios' ? 700 : 500,
                border: 'none',
                cursor: 'pointer',
                transition: 'all 0.2s',
                background: perfilModalTab === 'usuarios' ? 'hsl(var(--bg-surface))' : 'transparent',
                color: perfilModalTab === 'usuarios' ? 'hsl(var(--text-primary))' : 'hsl(var(--text-secondary))',
                boxShadow: perfilModalTab === 'usuarios' ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              <Users size={15} color={perfilModalTab === 'usuarios' ? perfilForm.cor : undefined} />
              <span>Usuários Vinculados</span>
              <span style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 10,
                background: perfilModalTab === 'usuarios' ? `${perfilForm.cor}20` : 'hsl(var(--bg-overlay))',
                color: perfilModalTab === 'usuarios' ? perfilForm.cor : 'hsl(var(--text-muted))'
              }}>
                {totalLinkedCount}
              </span>
            </button>
          </div>

          {/* ── ABA 1: PERMISSÕES & MÓDULOS ── */}
          {perfilModalTab === 'permissoes' && (
            <>
              <div style={{ display: 'grid', gap: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 12, alignItems: 'end' }}>
                  <div><label className="form-label">Nome do perfil *</label><input className="form-input" value={perfilForm.nome} onChange={e => setPerfilForm(p => ({ ...p, nome: e.target.value }))} placeholder="Ex: Coordenador Pedagógico" /></div>
                  <div><label className="form-label">Cor</label><input type="color" value={perfilForm.cor} onChange={e => setPerfilForm(p => ({ ...p, cor: e.target.value }))} style={{ width: 48, height: 40, borderRadius: 8, border: 'none', cursor: 'pointer', padding: 2, background: 'transparent' }} /></div>
                </div>
                <div><label className="form-label">Descrição</label><input className="form-input" value={perfilForm.descricao} onChange={e => setPerfilForm(p => ({ ...p, descricao: e.target.value }))} placeholder="Resumo das permissões..." /></div>
                
                {/* Toggles de Acesso aos Módulos Principais */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {/* Gestão Escolar (ERP) */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', background: 'rgba(255,255,255,0.03)', borderRadius: 14, border: '1px solid hsl(var(--border-subtle))' }}>
                    <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                      <div style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg, #3b82f6, #2563eb)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, boxShadow: '0 8px 16px rgba(59,130,246,0.3)' }}>
                        🏢
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'hsl(var(--text-primary))', marginBottom: 2 }}>Acesso ao Gestão Escolar (ERP)</div>
                        <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>Se desativado, o colaborador não poderá acessar o sistema principal.</div>
                      </div>
                    </div>
                    <ModernSwitch
                      checked={!perfilForm.bloqueadoGestaoEscolar}
                      onChange={() => setPerfilForm(p => ({ ...p, bloqueadoGestaoEscolar: !p.bloqueadoGestaoEscolar }))}
                      color="#10b981"
                    />
                  </div>

                  {/* Agenda Digital */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', background: 'rgba(255,255,255,0.03)', borderRadius: 14, border: '1px solid hsl(var(--border-subtle))' }}>
                    <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                      <div style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg, #a855f7, #9333ea)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, boxShadow: '0 8px 16px rgba(168,85,247,0.3)' }}>
                        📱
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'hsl(var(--text-primary))', marginBottom: 2 }}>Acesso à Agenda Digital</div>
                        <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>Controle de acesso ao módulo de comunicação e agenda.</div>
                      </div>
                    </div>
                    <ModernSwitch
                      checked={!perfilForm.bloqueadoAgendaDigital}
                      onChange={() => setPerfilForm(p => ({ ...p, bloqueadoAgendaDigital: !p.bloqueadoAgendaDigital }))}
                      color="#10b981"
                    />
                  </div>

                  {/* Gestão de Pessoas */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '16px 20px', background: 'rgba(255,255,255,0.03)', borderRadius: 14, border: '1px solid hsl(var(--border-subtle))' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                        <div style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg, #10b981, #059669)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, boxShadow: '0 8px 16px rgba(168,85,247,0.3)' }}>
                          👥
                        </div>
                        <div>
                          <div style={{ fontSize: 15, fontWeight: 800, color: 'hsl(var(--text-primary))', marginBottom: 2 }}>Acesso à Gestão de Pessoas</div>
                          <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>Controle de acesso ao módulo de SST, treinamentos e colaboradores.</div>
                        </div>
                      </div>
                      <ModernSwitch
                        checked={!perfilForm.bloqueadoGestaoPessoas}
                        onChange={() => setPerfilForm(p => ({ ...p, bloqueadoGestaoPessoas: !p.bloqueadoGestaoPessoas }))}
                        color="#10b981"
                      />
                    </div>

                    {/* Sub-opção: Página Plataforma SHAI */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      paddingTop: 12,
                      borderTop: '1px dashed hsl(var(--border-subtle))',
                      opacity: perfilForm.bloqueadoGestaoPessoas ? 0.5 : 1,
                    }}>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center', paddingLeft: 4 }}>
                        <div style={{ width: 36, height: 36, borderRadius: 10, background: 'linear-gradient(135deg, #6366f1, #4f46e5)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, boxShadow: '0 6px 14px rgba(99,102,241,0.28)' }}>
                          🔑
                        </div>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                            <span style={{ fontSize: 14, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                              Página Plataforma SHAI
                            </span>
                            <span style={{
                              fontSize: 10,
                              fontWeight: 800,
                              padding: '2px 7px',
                              borderRadius: 6,
                              background: (perfilForm.bloqueadoPlataformaShai || perfilForm.bloqueadoGestaoPessoas) ? 'rgba(239,68,68,0.14)' : 'rgba(16,185,129,0.14)',
                              color: (perfilForm.bloqueadoPlataformaShai || perfilForm.bloqueadoGestaoPessoas) ? '#ef4444' : '#10b981',
                            }}>
                              {(perfilForm.bloqueadoPlataformaShai || perfilForm.bloqueadoGestaoPessoas) ? 'OCULTA' : 'VISÍVEL'}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>
                            Mostrar ou ocultar a página Plataforma SHAI dentro do módulo Gestão de Pessoas para este perfil.
                          </div>
                        </div>
                      </div>
                      <ModernSwitch
                        checked={!perfilForm.bloqueadoPlataformaShai && !perfilForm.bloqueadoGestaoPessoas}
                        onChange={() => setPerfilForm(p => ({ ...p, bloqueadoPlataformaShai: !p.bloqueadoPlataformaShai }))}
                        disabled={Boolean(perfilForm.bloqueadoGestaoPessoas)}
                        color="#10b981"
                      />
                    </div>
                  </div>

                  {/* SIMULADOS */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', background: 'rgba(255,255,255,0.03)', borderRadius: 14, border: '1px solid hsl(var(--border-subtle))' }}>
                    <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                      <div style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg, #f43f5e, #be123c)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, boxShadow: '0 8px 16px rgba(244,63,94,0.3)' }}>
                        📝
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'hsl(var(--text-primary))', marginBottom: 2 }}>Acesso ao Módulo de Provas/Simulados</div>
                        <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>Controle de acesso à geração e gestão de provas e simulados.</div>
                      </div>
                    </div>
                    <ModernSwitch
                      checked={!perfilForm.bloqueadoSimulados}
                      onChange={() => setPerfilForm(p => ({ ...p, bloqueadoSimulados: !p.bloqueadoSimulados }))}
                      color="#10b981"
                    />
                  </div>

                  {/* PROVAS ONLINE */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', background: 'rgba(255,255,255,0.03)', borderRadius: 14, border: '1px solid hsl(var(--border-subtle))' }}>
                    <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                      <div style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg, #06b6d4, #0284c7)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, boxShadow: '0 8px 16px rgba(6,182,212,0.3)' }}>
                        💻
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'hsl(var(--text-primary))', marginBottom: 2 }}>Acesso ao Módulo de Provas Online</div>
                        <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>Controle de acesso à realização, aplicação e gestão de avaliações digitais.</div>
                      </div>
                    </div>
                    <ModernSwitch
                      checked={!perfilForm.bloqueadoProvasOnline}
                      onChange={() => setPerfilForm(p => ({ ...p, bloqueadoProvasOnline: !p.bloqueadoProvasOnline }))}
                      color="#10b981"
                    />
                  </div>

                  {/* IMPACTO PLAY */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', background: 'rgba(255,255,255,0.03)', borderRadius: 14, border: '1px solid hsl(var(--border-subtle))' }}>
                    <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                      <div style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg, #8b5cf6, #ec4899)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, boxShadow: '0 8px 16px rgba(139,92,246,0.3)' }}>
                        🎮
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'hsl(var(--text-primary))', marginBottom: 2 }}>Acesso ao Impacto Play (Arena Gamer)</div>
                        <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>Controle de acesso para professores criarem arenas ao vivo, quizzes e desafios da turma.</div>
                      </div>
                    </div>
                    <ModernSwitch
                      checked={!perfilForm.bloqueadoImpactoPlay}
                      onChange={() => setPerfilForm(p => ({ ...p, bloqueadoImpactoPlay: !p.bloqueadoImpactoPlay }))}
                      color="#10b981"
                    />
                  </div>

                  {/* CREDIMPACTO */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', background: 'rgba(255,255,255,0.03)', borderRadius: 14, border: '1px solid hsl(var(--border-subtle))' }}>
                    <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                      <div style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg, #059669, #047857)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, boxShadow: '0 8px 16px rgba(5,150,105,0.3)' }}>
                        🏛️
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'hsl(var(--text-primary))', marginBottom: 2 }}>Acesso ao CredImpacto</div>
                        <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>Controle de acesso ao módulo de empréstimos, consignado e quitação.</div>
                      </div>
                    </div>
                    <ModernSwitch
                      checked={!perfilForm.bloqueadoCredImpacto}
                      onChange={() => setPerfilForm(p => ({ ...p, bloqueadoCredImpacto: !p.bloqueadoCredImpacto }))}
                      color="#10b981"
                    />
                  </div>
                </div>

                {/* ── Privacidade e Visualização de Dados (Cards Superiores) ── */}
                <div style={{ marginTop: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <label className="form-label" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <EyeOff size={13} style={{ color: '#f59e0b' }} />
                      Privacidade e Visualização de Dados (Cards Superiores)
                    </label>
                    <span style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontWeight: 600 }}>
                      A página carrega normalmente, ocultando apenas os números
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {/* Card 1: Cards Superiores da Dashboard */}
                    {(() => {
                      const allDashKeys = DASHBOARD_KPI_CARDS_META.map(c => c.key)
                      const hiddenDashKeys = perfilForm.bloqueadoKpisDashboard
                        ? allDashKeys
                        : (perfilForm.bloqueadoCardsDashboard || [])
                      const isDashFullyBlocked = hiddenDashKeys.length === allDashKeys.length
                      const isDashPartiallyBlocked = hiddenDashKeys.length > 0 && !isDashFullyBlocked

                      const toggleAllDash = () => {
                        setPerfilForm(p => {
                          const currentlyAllHidden =
                            Boolean(p.bloqueadoKpisDashboard) ||
                            (p.bloqueadoCardsDashboard || []).length === allDashKeys.length
                          if (currentlyAllHidden) {
                            return { ...p, bloqueadoKpisDashboard: false, bloqueadoCardsDashboard: [] }
                          }
                          return { ...p, bloqueadoKpisDashboard: true, bloqueadoCardsDashboard: allDashKeys }
                        })
                      }

                      const toggleSingleDashCard = (cardKey: string) => {
                        setPerfilForm(p => {
                          const currentHidden = p.bloqueadoKpisDashboard
                            ? [...allDashKeys]
                            : [...(p.bloqueadoCardsDashboard || [])]
                          const exists = currentHidden.includes(cardKey)
                          const nextHidden = exists
                            ? currentHidden.filter(k => k !== cardKey)
                            : [...currentHidden, cardKey]
                          const allHiddenNow = nextHidden.length === allDashKeys.length
                          return {
                            ...p,
                            bloqueadoKpisDashboard: allHiddenNow,
                            bloqueadoCardsDashboard: nextHidden,
                          }
                        })
                      }

                      return (
                        <div style={{ padding: '16px 20px', background: 'rgba(255,255,255,0.03)', borderRadius: 14, border: `1px solid ${hiddenDashKeys.length > 0 ? 'rgba(245, 158, 11, 0.35)' : 'hsl(var(--border-subtle))'}` }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                              <div style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg, #6366f1, #4f46e5)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, boxShadow: '0 8px 16px rgba(99,102,241,0.28)' }}>
                                📊
                              </div>
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                                  <span style={{ fontSize: 15, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                                    Visualizar Dados dos Cards da Dashboard
                                  </span>
                                  {isDashFullyBlocked && (
                                    <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 6, background: 'rgba(239,68,68,0.14)', color: '#ef4444' }}>
                                      OCULTO
                                    </span>
                                  )}
                                  {isDashPartiallyBlocked && (
                                    <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 6, background: 'rgba(245,158,11,0.15)', color: '#f59e0b' }}>
                                      {hiddenDashKeys.length} DE {allDashKeys.length} OCULTOS
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>
                                  Se desativado, oculta os valores de Total de Alunos, Taxa de Ocupação, Novas Matrículas e Ocorrências na Dashboard.
                                </div>
                              </div>
                            </div>
                            <ModernSwitch
                              checked={!isDashFullyBlocked}
                              onChange={toggleAllDash}
                              color={isDashPartiallyBlocked ? '#f59e0b' : '#10b981'}
                            />
                          </div>

                          {/* Sub-chips granulares por card */}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, paddingTop: 12, borderTop: '1px dashed hsl(var(--border-subtle))' }}>
                            {DASHBOARD_KPI_CARDS_META.map(card => {
                              const isHidden = hiddenDashKeys.includes(card.key)
                              return (
                                <button
                                  key={card.key}
                                  type="button"
                                  onClick={() => toggleSingleDashCard(card.key)}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    padding: '6px 11px',
                                    borderRadius: 9,
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    transition: 'all 0.18s ease',
                                    background: isHidden ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)',
                                    color: isHidden ? '#ef4444' : '#10b981',
                                    border: `1px solid ${isHidden ? 'rgba(239, 68, 68, 0.28)' : 'rgba(16, 185, 129, 0.28)'}`,
                                  }}
                                  title={isHidden ? `Clique para liberar visualização de "${card.label}"` : `Clique para ocultar "${card.label}"`}
                                >
                                  {isHidden ? <EyeOff size={12} /> : <Eye size={12} />}
                                  <span>{card.label}</span>
                                  <span style={{ fontSize: 10, opacity: 0.8, fontWeight: 600 }}>
                                    ({isHidden ? 'Oculto' : 'Visível'})
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })()}

                    {/* Card 2: Cards Superiores da Página Alunos */}
                    {(() => {
                      const allAlunosKeys = ALUNOS_KPI_CARDS_META.map(c => c.key)
                      const hiddenAlunosKeys = perfilForm.bloqueadoKpisAlunos
                        ? allAlunosKeys
                        : (perfilForm.bloqueadoCardsAlunos || [])
                      const isAlunosFullyBlocked = hiddenAlunosKeys.length === allAlunosKeys.length
                      const isAlunosPartiallyBlocked = hiddenAlunosKeys.length > 0 && !isAlunosFullyBlocked

                      const toggleAllAlunos = () => {
                        setPerfilForm(p => {
                          const currentlyAllHidden =
                            Boolean(p.bloqueadoKpisAlunos) ||
                            (p.bloqueadoCardsAlunos || []).length === allAlunosKeys.length
                          if (currentlyAllHidden) {
                            return { ...p, bloqueadoKpisAlunos: false, bloqueadoCardsAlunos: [] }
                          }
                          return { ...p, bloqueadoKpisAlunos: true, bloqueadoCardsAlunos: allAlunosKeys }
                        })
                      }

                      const toggleSingleAlunosCard = (cardKey: string) => {
                        setPerfilForm(p => {
                          const currentHidden = p.bloqueadoKpisAlunos
                            ? [...allAlunosKeys]
                            : [...(p.bloqueadoCardsAlunos || [])]
                          const exists = currentHidden.includes(cardKey)
                          const nextHidden = exists
                            ? currentHidden.filter(k => k !== cardKey)
                            : [...currentHidden, cardKey]
                          const allHiddenNow = nextHidden.length === allAlunosKeys.length
                          return {
                            ...p,
                            bloqueadoKpisAlunos: allHiddenNow,
                            bloqueadoCardsAlunos: nextHidden,
                          }
                        })
                      }

                      return (
                        <div style={{ padding: '16px 20px', background: 'rgba(255,255,255,0.03)', borderRadius: 14, border: `1px solid ${hiddenAlunosKeys.length > 0 ? 'rgba(245, 158, 11, 0.35)' : 'hsl(var(--border-subtle))'}` }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                              <div style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg, #f59e0b, #d97706)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, boxShadow: '0 8px 16px rgba(245,158,11,0.28)' }}>
                                🎓
                              </div>
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                                  <span style={{ fontSize: 15, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                                    Visualizar Dados dos Cards da Página Alunos
                                  </span>
                                  {isAlunosFullyBlocked && (
                                    <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 6, background: 'rgba(239,68,68,0.14)', color: '#ef4444' }}>
                                      OCULTO
                                    </span>
                                  )}
                                  {isAlunosPartiallyBlocked && (
                                    <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 6, background: 'rgba(245,158,11,0.15)', color: '#f59e0b' }}>
                                      {hiddenAlunosKeys.length} DE {allAlunosKeys.length} OCULTOS
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>
                                  Se desativado, oculta as contagens nos cards de Gestão de Alunos (Total, Ativos, Inativos e Integral), mantendo os filtros clicáveis.
                                </div>
                              </div>
                            </div>
                            <ModernSwitch
                              checked={!isAlunosFullyBlocked}
                              onChange={toggleAllAlunos}
                              color={isAlunosPartiallyBlocked ? '#f59e0b' : '#10b981'}
                            />
                          </div>

                          {/* Sub-chips granulares por card */}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, paddingTop: 12, borderTop: '1px dashed hsl(var(--border-subtle))' }}>
                            {ALUNOS_KPI_CARDS_META.map(card => {
                              const isHidden = hiddenAlunosKeys.includes(card.key)
                              return (
                                <button
                                  key={card.key}
                                  type="button"
                                  onClick={() => toggleSingleAlunosCard(card.key)}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    padding: '6px 11px',
                                    borderRadius: 9,
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    transition: 'all 0.18s ease',
                                    background: isHidden ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)',
                                    color: isHidden ? '#ef4444' : '#10b981',
                                    border: `1px solid ${isHidden ? 'rgba(239, 68, 68, 0.28)' : 'rgba(16, 185, 129, 0.28)'}`,
                                  }}
                                  title={isHidden ? `Clique para liberar visualização de "${card.label}"` : `Clique para ocultar "${card.label}"`}
                                >
                                  {isHidden ? <EyeOff size={12} /> : <Eye size={12} />}
                                  <span>{card.label}</span>
                                  <span style={{ fontSize: 10, opacity: 0.8, fontWeight: 600 }}>
                                    ({isHidden ? 'Oculto' : 'Visível'})
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })()}

                    {/* Card 3: Cards Superiores da Página Gestão de Turmas */}
                    {(() => {
                      const allTurmasKeys = TURMAS_KPI_CARDS_META.map(c => c.key)
                      const hiddenTurmasKeys = perfilForm.bloqueadoKpisTurmas
                        ? allTurmasKeys
                        : (perfilForm.bloqueadoCardsTurmas || [])
                      const isTurmasFullyBlocked = hiddenTurmasKeys.length === allTurmasKeys.length
                      const isTurmasPartiallyBlocked = hiddenTurmasKeys.length > 0 && !isTurmasFullyBlocked

                      const toggleAllTurmas = () => {
                        setPerfilForm(p => {
                          const currentlyAllHidden =
                            Boolean(p.bloqueadoKpisTurmas) ||
                            (p.bloqueadoCardsTurmas || []).length === allTurmasKeys.length
                          if (currentlyAllHidden) {
                            return { ...p, bloqueadoKpisTurmas: false, bloqueadoCardsTurmas: [] }
                          }
                          return { ...p, bloqueadoKpisTurmas: true, bloqueadoCardsTurmas: allTurmasKeys }
                        })
                      }

                      const toggleSingleTurmasCard = (cardKey: string) => {
                        setPerfilForm(p => {
                          const currentHidden = p.bloqueadoKpisTurmas
                            ? [...allTurmasKeys]
                            : [...(p.bloqueadoCardsTurmas || [])]
                          const exists = currentHidden.includes(cardKey)
                          const nextHidden = exists
                            ? currentHidden.filter(k => k !== cardKey)
                            : [...currentHidden, cardKey]
                          const allHiddenNow = nextHidden.length === allTurmasKeys.length
                          return {
                            ...p,
                            bloqueadoKpisTurmas: allHiddenNow,
                            bloqueadoCardsTurmas: nextHidden,
                          }
                        })
                      }

                      return (
                        <div style={{ padding: '16px 20px', background: 'rgba(255,255,255,0.03)', borderRadius: 14, border: `1px solid ${hiddenTurmasKeys.length > 0 ? 'rgba(245, 158, 11, 0.35)' : 'hsl(var(--border-subtle))'}` }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                              <div style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg, #2563eb, #0ea5e9)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, boxShadow: '0 8px 16px rgba(37,99,235,0.28)' }}>
                                🏫
                              </div>
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                                  <span style={{ fontSize: 15, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                                    Visualizar Dados dos Cards da Página Turmas
                                  </span>
                                  {isTurmasFullyBlocked && (
                                    <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 6, background: 'rgba(239,68,68,0.14)', color: '#ef4444' }}>
                                      OCULTO
                                    </span>
                                  )}
                                  {isTurmasPartiallyBlocked && (
                                    <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 6, background: 'rgba(245,158,11,0.15)', color: '#f59e0b' }}>
                                      {hiddenTurmasKeys.length} DE {allTurmasKeys.length} OCULTOS
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>
                                  Se desativado, oculta as métricas nos cards superiores de Gestão de Turmas (Total de Turmas, Alunos Matriculados, Integral e Vagas Ocupadas).
                                </div>
                              </div>
                            </div>
                            <ModernSwitch
                              checked={!isTurmasFullyBlocked}
                              onChange={toggleAllTurmas}
                              color={isTurmasPartiallyBlocked ? '#f59e0b' : '#10b981'}
                            />
                          </div>

                          {/* Sub-chips granulares por card */}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, paddingTop: 12, borderTop: '1px dashed hsl(var(--border-subtle))' }}>
                            {TURMAS_KPI_CARDS_META.map(card => {
                              const isHidden = hiddenTurmasKeys.includes(card.key)
                              return (
                                <button
                                  key={card.key}
                                  type="button"
                                  onClick={() => toggleSingleTurmasCard(card.key)}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    padding: '6px 11px',
                                    borderRadius: 9,
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    transition: 'all 0.18s ease',
                                    background: isHidden ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)',
                                    color: isHidden ? '#ef4444' : '#10b981',
                                    border: `1px solid ${isHidden ? 'rgba(239, 68, 68, 0.28)' : 'rgba(16, 185, 129, 0.28)'}`,
                                  }}
                                  title={isHidden ? `Clique para liberar visualização de "${card.label}"` : `Clique para ocultar "${card.label}"`}
                                >
                                  {isHidden ? <EyeOff size={12} /> : <Eye size={12} />}
                                  <span>{card.label}</span>
                                  <span style={{ fontSize: 10, opacity: 0.8, fontWeight: 600 }}>
                                    ({isHidden ? 'Oculto' : 'Visível'})
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })()}
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label className="form-label">Permissões por Módulo e Página</label>
                    {isDiretorGeral && (
                      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                        <button 
                          type="button"
                          className="btn btn-ghost btn-sm" 
                          style={{ fontSize: 11, padding: '2px 8px' }}
                          onClick={() => {
                              const allKeys = MODULES_CONFIG.flatMap((m: any) => [m.key, ...m.pages.map((p: any) => p.key)])
                              setPerfilForm(p => ({ ...p, permissoes: allKeys }))
                          }}
                        >
                          Marcar Todas
                        </button>
                        <button 
                          type="button"
                          className="btn btn-ghost btn-sm" 
                          style={{ fontSize: 11, padding: '2px 8px', color: '#ef4444' }}
                          onClick={() => setPerfilForm(p => ({ ...p, permissoes: [] }))}
                        >
                          Desmarcar Todas
                        </button>
                      </div>
                    )}
                  </div>
                  {!isDiretorGeral && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 8, marginBottom: 10, fontSize: 12, color: '#fbbf24' }}>
                      <Lock size={12} /> Apenas o Diretor Geral pode editar permissões de módulo.
                    </div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
                    {MODULES_CONFIG.map((m: any) => {
                      const allKeys = [m.key, ...m.pages.map((p: any) => p.key)]
                      const allChecked = allKeys.every(k => perfilForm.permissoes.includes(k))
                      const someChecked = allKeys.some(k => perfilForm.permissoes.includes(k)) && !allChecked
                      const checkedCount = allKeys.filter(k => perfilForm.permissoes.includes(k)).length
                      const isExpanded = expandedModulos.includes(m.key)
                      const toggleExpand = () => setExpandedModulos(prev => prev.includes(m.key) ? prev.filter(k => k !== m.key) : [...prev, m.key])
                      
                      return (
                        <div key={m.key} style={{
                          border: `1px solid ${allChecked ? perfilForm.cor + '40' : someChecked ? perfilForm.cor + '20' : 'hsl(var(--border-subtle))'}`,
                          borderRadius: 14,
                          background: allChecked ? `${perfilForm.cor}06` : someChecked ? `${perfilForm.cor}03` : 'hsl(var(--bg-elevated))',
                          overflow: 'hidden',
                          boxShadow: allChecked ? `0 4px 12px ${perfilForm.cor}10` : '0 2px 8px rgba(0,0,0,0.02)',
                          transition: 'all 0.2s',
                        }}>
                          {/* Header do módulo */}
                          <div
                            onClick={toggleExpand}
                            style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 18px', cursor: 'pointer', userSelect: 'none' }}
                          >
                            {/* Toggle master */}
                            <div onClick={e => e.stopPropagation()}>
                              <ModernSwitch 
                                checked={allChecked} 
                                onChange={() => isDiretorGeral && toggleModulo(m)} 
                                disabled={!isDiretorGeral} 
                                color={perfilForm.cor}
                              />
                            </div>
                            
                            {/* Ícone */}
                            <div style={{ 
                              width: 32, height: 32, borderRadius: 8, 
                              background: allChecked ? `${perfilForm.cor}15` : 'hsl(var(--bg-overlay))',
                              color: allChecked ? perfilForm.cor : 'hsl(var(--text-muted))',
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                              fontSize: 16, transition: 'all 0.2s'
                            }}>
                              {m.icon}
                            </div>

                            {/* Nome do módulo */}
                            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
                              <span style={{ fontSize: 14, fontWeight: 700, color: allChecked ? perfilForm.cor : 'hsl(var(--text-primary))' }}>{m.label}</span>
                              <span style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                                {allChecked ? 'Acesso Integrado' : someChecked ? 'Acesso Parcial' : 'Sem Acesso'}
                              </span>
                            </div>

                            {/* Contador */}
                            <span style={{
                              fontSize: 12, fontWeight: 700,
                              padding: '4px 10px', borderRadius: 20,
                              background: checkedCount > 0 ? `${perfilForm.cor}15` : 'hsl(var(--bg-overlay))',
                              color: checkedCount > 0 ? perfilForm.cor : 'hsl(var(--text-muted))',
                              minWidth: 50, textAlign: 'center'
                            }}>{checkedCount} / {allKeys.length}</span>

                            {/* Chevron */}
                            <span style={{ color: 'hsl(var(--text-muted))', flexShrink: 0, display: 'flex', paddingLeft: 6 }}>
                              {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                            </span>
                          </div>

                          {/* Sub-páginas */}
                          {isExpanded && m.pages.length > 0 && (
                            <div style={{
                              borderTop: `1px solid ${perfilForm.cor}15`,
                              padding: '16px 18px',
                              background: 'hsl(var(--bg-base))',
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: 12
                            }}>
                              {m.pages.map((p: any) => {
                                const isChecked = perfilForm.permissoes.includes(p.key)
                                return (
                                  <div
                                    key={p.key}
                                    onClick={() => isDiretorGeral && togglePermissao(p.key)}
                                    style={{
                                      flex: '1 1 180px',
                                      minWidth: 180,
                                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                                      padding: '10px 14px', borderRadius: 10,
                                      cursor: isDiretorGeral ? 'pointer' : 'not-allowed',
                                      background: isChecked ? `${perfilForm.cor}10` : 'hsl(var(--bg-overlay))',
                                      border: `1px solid ${isChecked ? perfilForm.cor + '30' : 'transparent'}`,
                                      transition: 'all 0.15s ease-out'
                                    }}
                                  >
                                    <span style={{ fontSize: 13, fontWeight: isChecked ? 600 : 500, color: isChecked ? perfilForm.cor : 'hsl(var(--text-secondary))', lineHeight: 1.2, flex: 1 }}>
                                      {p.label.split(' > ').pop()}
                                    </span>
                                    <ModernSwitch 
                                      checked={isChecked} 
                                      onChange={() => {}} 
                                      disabled={!isDiretorGeral} 
                                      color={perfilForm.cor}
                                    />
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setPerfilModal(null)}>Cancelar</button>
                <button type="button" className="btn btn-primary" onClick={savePerfil} disabled={!isDiretorGeral}><Save size={13} />{perfilModal === 'add' ? 'Criar Perfil' : 'Salvar Perfil'}</button>
              </div>
            </>
          )}

          {/* ── ABA 2: USUÁRIOS VINCULADOS ── */}
          {perfilModalTab === 'usuarios' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Header do perfil e resumo */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '14px 18px',
                borderRadius: 14,
                background: 'hsl(var(--bg-base))',
                border: '1px solid hsl(var(--border-subtle))',
                flexWrap: 'wrap',
                gap: 12
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: `${perfilForm.cor}18`,
                    border: `1.5px solid ${perfilForm.cor}40`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <Users size={18} color={perfilForm.cor} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 15, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                        {perfilForm.nome || 'Perfil'}
                      </span>
                      <span style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: 12,
                        background: `${perfilForm.cor}20`,
                        color: perfilForm.cor
                      }}>
                        {totalLinkedCount} {totalLinkedCount === 1 ? 'vinculado' : 'vinculados'}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))', marginTop: 1 }}>
                      {isTargetFamilia
                        ? 'Membros ativos com acesso ao Portal da Família (alunos e responsáveis)'
                        : 'Colaboradores com este perfil de acesso atribuído'}
                    </div>
                  </div>
                </div>

                {isDiretorGeral && !isTargetFamilia && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}
                    onClick={() => setIsVincularOpen(v => !v)}
                  >
                    <Plus size={13} />
                    {isVincularOpen ? 'Fechar Seleção' : 'Vincular Colaborador'}
                  </button>
                )}
              </div>

              {/* Bloco de Vincular Colaborador */}
              {isVincularOpen && (
                <div style={{
                  padding: '16px 18px',
                  borderRadius: 12,
                  background: 'hsl(var(--bg-elevated))',
                  border: `1px solid ${perfilForm.cor}40`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10
                }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'hsl(var(--text-primary))' }}>
                    Selecionar colaborador para vincular ao perfil "{perfilForm.nome}":
                  </div>
                  {availableColabsToLink.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                      Todos os colaboradores cadastrados já possuem este perfil ou não há outros colaboradores disponíveis.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                      <select
                        className="form-input"
                        style={{ flex: 1, minWidth: 260, fontSize: 13 }}
                        value={selectedUserIdToLink}
                        onChange={e => setSelectedUserIdToLink(e.target.value)}
                      >
                        <option value="">-- Selecione um colaborador ({availableColabsToLink.length} disponíveis) --</option>
                        {availableColabsToLink.map(u => (
                          <option key={u.id} value={u.id}>
                            {u.nome} ({u.cargo || 'Sem cargo'} — Perfil atual: {u.perfil})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!selectedUserIdToLink || isLinkingUser}
                        onClick={vincularUsuarioAoPerfil}
                        style={{ padding: '8px 16px', fontWeight: 700 }}
                      >
                        {isLinkingUser ? 'Vinculando...' : 'Confirmar Vínculo'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => { setIsVincularOpen(false); setSelectedUserIdToLink(''); }}
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Campo de Busca */}
              <div style={{ position: 'relative', width: '100%' }}>
                <Search size={15} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'hsl(var(--text-muted))' }} />
                <input
                  type="text"
                  placeholder="Buscar usuário vinculado por nome, e-mail ou cargo..."
                  value={perfilUserSearch}
                  onChange={e => setPerfilUserSearch(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 38px 10px 40px',
                    borderRadius: 12,
                    border: '1px solid hsl(var(--border-default))',
                    background: 'hsl(var(--bg-base))',
                    color: 'hsl(var(--text-primary))',
                    fontSize: 13,
                    fontWeight: 500,
                    outline: 'none',
                    transition: 'all 0.2s',
                    boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.03)'
                  }}
                />
                {perfilUserSearch && (
                  <button
                    type="button"
                    onClick={() => setPerfilUserSearch('')}
                    style={{
                      position: 'absolute',
                      right: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'hsl(var(--text-muted))',
                      padding: 4,
                      display: 'flex',
                      alignItems: 'center'
                    }}
                    title="Limpar busca"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Banner informativo caso seja o perfil Família */}
              {isTargetFamilia && (
                <div style={{
                  padding: '14px 18px',
                  borderRadius: 12,
                  background: 'rgba(139,92,246,0.08)',
                  border: '1px solid rgba(139,92,246,0.25)',
                  color: 'hsl(var(--text-primary))',
                  fontSize: 12.5,
                  lineHeight: 1.5
                }}>
                  <div style={{ fontWeight: 700, color: '#8b5cf6', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Users size={14} /> Perfil do Portal da Família
                  </div>
                  <div>
                    Este perfil engloba <strong>{totalFamiliaUsuarios}</strong> acessos ativos de Alunos e Responsáveis.
                    {perfilUserSearch ? ' Mostrando resultados correspondentes entre alunos e colaboradores vinculados:' : ' Use o campo de busca acima para pesquisar qualquer aluno ou responsável, ou visualize-os nas abas "Alunos" e "Responsáveis".'}
                  </div>
                </div>
              )}

              {/* Lista de Usuários Vinculados */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 380, overflowY: 'auto', paddingRight: 4 }}>
                {filteredLinkedColabs.length === 0 && (!isTargetFamilia || filteredFamiliaAlunos.length === 0) ? (
                  <div style={{ textAlign: 'center', padding: '40px 20px', color: 'hsl(var(--text-muted))', background: 'hsl(var(--bg-base))', borderRadius: 14, border: '1px solid hsl(var(--border-subtle))' }}>
                    <div style={{ fontSize: 32, marginBottom: 8 }}>👥</div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'hsl(var(--text-primary))', marginBottom: 4 }}>
                      {perfilUserSearch ? 'Nenhum usuário encontrado' : 'Nenhum usuário vinculado'}
                    </div>
                    <div style={{ fontSize: 12, maxWidth: 360, margin: '0 auto 14px', lineHeight: 1.5 }}>
                      {perfilUserSearch
                        ? `Não encontramos nenhum usuário correspondente à pesquisa "${perfilUserSearch}".`
                        : `Ainda não há colaboradores vinculados ao perfil "${perfilForm.nome}".`}
                    </div>
                    {perfilUserSearch ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setPerfilUserSearch('')}
                      >
                        Limpar busca
                      </button>
                    ) : isDiretorGeral && availableColabsToLink.length > 0 && !isTargetFamilia ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setIsVincularOpen(true)}
                      >
                        <Plus size={13} /> Vincular Colaborador
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <>
                    {/* Colaboradores Vinculados */}
                    {filteredLinkedColabs.map(u => (
                      <div
                        key={u.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          padding: '12px 16px',
                          borderRadius: 12,
                          background: 'hsl(var(--bg-elevated))',
                          border: '1px solid hsl(var(--border-subtle))',
                          transition: 'all 0.15s'
                        }}
                      >
                        {/* Avatar & Detalhes */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                          <div style={{
                            width: 38,
                            height: 38,
                            borderRadius: 10,
                            background: (u as any).foto ? undefined : `${perfilForm.cor}18`,
                            border: `1.5px solid ${perfilForm.cor}30`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            overflow: 'hidden',
                            flexShrink: 0
                          }}>
                            {(u as any).foto ? (
                              <img src={(u as any).foto} alt={u.nome} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              <span style={{ fontSize: 13, fontWeight: 800, color: perfilForm.cor }}>
                                {u.nome ? u.nome.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase() : '?'}
                              </span>
                            )}
                          </div>

                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: 13.5, fontWeight: 700, color: 'hsl(var(--text-primary))', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {u.nome}
                              </span>
                              <span className={`badge ${u.status === 'ativo' ? 'badge-success' : 'badge-neutral'}`} style={{ fontSize: 10, padding: '1px 6px' }}>
                                {u.status}
                              </span>
                              {u.twofa && (
                                <span className="badge badge-success" style={{ fontSize: 9, padding: '1px 5px', display: 'flex', alignItems: 'center', gap: 2 }}>
                                  <Shield size={8} /> 2FA
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2, fontSize: 12, color: 'hsl(var(--text-muted))', flexWrap: 'wrap' }}>
                              <span>{u.email}</span>
                              {u.cargo && (
                                <>
                                  <span>•</span>
                                  <span style={{ color: 'hsl(var(--text-secondary))', fontWeight: 500 }}>{u.cargo}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Ações */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            title="Ver detalhes"
                            onClick={() => setShowUser(u)}
                          >
                            <Eye size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            title="Editar usuário"
                            onClick={() => openEditUser(u)}
                          >
                            <Pencil size={13} />
                          </button>
                          {isDiretorGeral && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon btn-sm"
                              style={{ color: '#ef4444' }}
                              title="Desvincular deste perfil"
                              onClick={() => desvincularUsuarioDoPerfil(u)}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                    {/* Alunos encontrados na busca (caso Perfil Família) */}
                    {isTargetFamilia && filteredFamiliaAlunos.map(a => (
                      <div
                        key={a.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          padding: '10px 16px',
                          borderRadius: 12,
                          background: 'hsl(var(--bg-elevated))',
                          border: '1px solid rgba(139,92,246,0.15)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                          <div style={{
                            width: 34,
                            height: 34,
                            borderRadius: 8,
                            background: 'rgba(139,92,246,0.1)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 16,
                            flexShrink: 0
                          }}>
                            🎓
                          </div>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{ fontSize: 13, fontWeight: 700, color: 'hsl(var(--text-primary))' }}>
                                {a.nome}
                              </span>
                              <span className="badge badge-neutral" style={{ fontSize: 10 }}>Aluno</span>
                            </div>
                            <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', marginTop: 2 }}>
                              Matrícula: {a.matricula || a.id} {a.responsavel ? `• Resp: ${a.responsavel}` : ''}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>

              {/* Rodapé da aba de usuários vinculados */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'hsl(var(--text-muted))', paddingTop: 8, borderTop: '1px solid hsl(var(--border-subtle))' }}>
                <span>
                  Mostrando {filteredLinkedColabs.length + (isTargetFamilia ? filteredFamiliaAlunos.length : 0)} de {totalLinkedCount} vinculados
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ fontSize: 12 }}
                  onClick={() => setPerfilModal(null)}
                >
                  Fechar
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {/* User details view */}
      {showUser && (
        <Modal title="Detalhes do usuário" onClose={() => setShowUser(null)} zIndex={1100}>
          <div style={{ display: 'grid', gap: 12 }}>
            {[['Nome', showUser.nome], ['E-mail', showUser.email], ['Cargo', showUser.cargo || '—'], ['Perfil', showUser.perfil], ['Status', showUser.status], ['2FA', showUser.twofa ? 'Ativo' : 'Inativo'], ['Último acesso', showUser.ultimoAcesso || '—']].map(([k, v]) => (
              <div key={k} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '8px 0', borderBottom: '1px solid hsl(var(--border-subtle))' }}>
                <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))', width: 120, flexShrink: 0 }}>{k}</div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{v}</div>
              </div>
            ))}
          </div>
        </Modal>
      )}

      <AnimatePresence>
{/* Confirm delete user */}
      {deleteUserId && (
<motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <motion.div initial={{scale:0.95, opacity:0, y:20}} animate={{scale:1, opacity:1, y:0}} exit={{scale:0.95, opacity:0, y:20}} transition={{ type: "spring", stiffness: 300, damping: 25 }} className="card" style={{ padding: '28px', maxWidth: 380, width: '90%', textAlign: 'center' }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>⚠️</div>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>Excluir usuário?</div>
            <div style={{ fontSize: 13, color: 'hsl(var(--text-muted))', marginBottom: 20 }}>O usuário será removido permanentemente.</div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button className="btn btn-ghost" onClick={() => setDeleteUserId(null)}>Cancelar</button>
              <button style={{ background: '#ef4444', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 20px', fontWeight: 700, cursor: 'pointer' }} onClick={deleteUser}>Excluir</button>
            </div>
          </motion.div>
        
</motion.div>
)}</AnimatePresence>

      <AnimatePresence>
{/* Confirm delete perfil */}
      {deletePerfilId && (
<motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <motion.div initial={{scale:0.95, opacity:0, y:20}} animate={{scale:1, opacity:1, y:0}} exit={{scale:0.95, opacity:0, y:20}} transition={{ type: "spring", stiffness: 300, damping: 25 }} className="card" style={{ padding: '28px', maxWidth: 380, width: '90%', textAlign: 'center' }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>⚠️</div>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>Excluir perfil?</div>
            <div style={{ fontSize: 13, color: 'hsl(var(--text-muted))', marginBottom: 20 }}>O perfil será removido. Usuários com este perfil não serão afetados.</div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button className="btn btn-ghost" onClick={() => setDeletePerfilId(null)}>Cancelar</button>
              <button style={{ background: '#ef4444', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 20px', fontWeight: 700, cursor: 'pointer' }} onClick={deletePerfil}>Excluir</button>
            </div>
          </motion.div>
        
</motion.div>
)}</AnimatePresence>

      <FirstAccessGeneratorModal
        isOpen={firstAccessModalOpen}
        onClose={() => {
          setFirstAccessModalOpen(false)
          setFirstAccessTarget(null)
        }}
        initialUser={firstAccessTarget}
        defaultTabType={tab === 'alunos' ? 'aluno' : tab === 'responsaveis' ? 'responsavel' : 'system_user'}
        onSuccess={({ user, login, action }) => {
          queryClient.invalidateQueries({ queryKey: ['usuarios'] })
          queryClient.invalidateQueries({ queryKey: ['alunos_auth_tab'] })
          queryClient.invalidateQueries({ queryKey: ['responsaveis_auth_tab'] })
          logSystemAction(
            'Config (Acessos)',
            'Edição',
            action === 'created'
              ? `1º Acesso com senha aleatória gerado (${user.nome} — ${login})`
              : `Acesso reiniciado (${user.nome})`,
            { registroId: user.id }
          )
        }}
      />

      <FirstAccessInviteCampaignModal
        isOpen={inviteCampaignModalOpen}
        onClose={() => setInviteCampaignModalOpen(false)}
        defaultCategory={tab === 'alunos' ? 'aluno' : tab === 'usuarios' ? 'colaborador' : 'responsavel'}
        onCampaignSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['usuarios'] })
          queryClient.invalidateQueries({ queryKey: ['alunos_auth_tab'] })
          queryClient.invalidateQueries({ queryKey: ['responsaveis_auth_tab'] })
          queryClient.invalidateQueries({ queryKey: ['first-access-invite-history'] })
        }}
      />
    </div>
  )
}
