'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Bell,
  BookOpen,
  Briefcase,
  Building,
  Calendar,
  Check,
  CreditCard,
  DollarSign,
  Eye,
  ExternalLink,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  LayoutDashboard,
  Lock,
  MessageSquare,
  MonitorSmartphone,
  Phone,
  Radio,
  RefreshCw,
  Save,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  AlertTriangle,
  UserCheck,
  UserCog,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAgendaDigital } from '@/lib/agendaDigitalContext'
import { invalidateCache, useSupabaseArray } from '@/lib/useSupabaseCollection'
import { UserAvatar } from '@/components/UserAvatar'
import {
  ADMIN_PAGES,
  COLABORADOR_PAGES,
  EquipeEscolarItem,
  EquipePageKey,
  PerfisEquipesMap,
  extractEquipesEscolares,
  isEquipePageVisible,
  normalizeStr,
} from '@/lib/agenda/equipePerfis'

interface AdminPerfisEquipesManagerProps {
  localConfig: any
  setLocalConfig: React.Dispatch<React.SetStateAction<any>>
  onSaveAll?: () => Promise<void> | void
  isSaving?: boolean
  hasUnsavedChanges?: boolean
}

const PAGE_ICONS: Record<string, React.ComponentType<{ size?: number }>> = {
  comunicados: Bell,
  momentos: ImageIcon,
  calendario: Calendar,
  frequencia: FileText,
  notas: GraduationCap,
  ocorrencias: AlertTriangle,
  perfil: UserCog,
  'admin:dashboard': LayoutDashboard,
  'admin:turmas': BookOpen,
  'admin:pessoas': Users,
  'admin:espelhar': MonitorSmartphone,
  'admin:chat': MessageSquare,
  'admin:comunicados': Bell,
  'admin:autorizacoes': ShieldCheck,
  'admin:momentos': ImageIcon,
  'admin:calendario': Calendar,
  'admin:relatorios': FileText,
  'admin:cobrancas': CreditCard,
  'admin:push-teste': Radio,
  'admin:ajustes': Settings,
}

const TEAM_ICON_MAP: Record<string, React.ComponentType<{ size?: number }>> = {
  Shield,
  GraduationCap,
  FileText,
  DollarSign,
  Phone,
  Building,
  Users,
  UserCheck,
  Briefcase,
}

export function AdminPerfisEquipesManager({
  localConfig,
  setLocalConfig,
  onSaveAll,
  isSaving = false,
  hasUnsavedChanges = false,
}: AdminPerfisEquipesManagerProps) {
  const { chatGroups = [] } = useAgendaDigital()
  const [gruposDirect = [], , { loading: loadingGrupos, refresh: refreshGrupos }] = useSupabaseArray<any>(
    'agenda/grupos',
    [],
    { refreshIntervalMs: 0 }
  )
  const [equipes = [], , { loading: loadingEquipes, refresh: refreshEquipes }] = useSupabaseArray<any>(
    'agenda/equipes',
    [],
    { refreshIntervalMs: 0 }
  )
  const [colaboradores = [], , { loading: loadingColabs }] = useSupabaseArray<any>(
    'configuracoes/usuarios?type=colaboradores&limit=1000',
    [],
    { refreshIntervalMs: 0 }
  )

  const [selectedEquipeId, setSelectedEquipeId] = useState<string>('')
  const [searchTeam, setSearchTeam] = useState('')
  const [isRefreshingTeams, setIsRefreshingTeams] = useState(false)

  const equipesEscolares = useMemo(() => {
    const mergedSource = gruposDirect.length > 0 ? gruposDirect : chatGroups
    return extractEquipesEscolares(mergedSource, equipes)
  }, [gruposDirect, chatGroups, equipes])

  const filteredEquipes = useMemo(() => {
    const q = normalizeStr(searchTeam)
    if (!q) return equipesEscolares
    return equipesEscolares.filter(eq => normalizeStr(eq.nome).includes(q))
  }, [equipesEscolares, searchTeam])

  useEffect(() => {
    if (equipesEscolares.length === 0) {
      setSelectedEquipeId('')
      return
    }
    if (!selectedEquipeId || !equipesEscolares.some(eq => eq.id === selectedEquipeId)) {
      setSelectedEquipeId(equipesEscolares[0].id)
    }
  }, [equipesEscolares, selectedEquipeId])

  const activeEquipe: EquipeEscolarItem | null = useMemo(
    () => equipesEscolares.find(eq => eq.id === selectedEquipeId) || null,
    [equipesEscolares, selectedEquipeId]
  )

  const perfisEquipes: PerfisEquipesMap = localConfig?.perfisEquipes || {}

  const resolveMembersForTeam = (team: EquipeEscolarItem) => {
    const memberIdsNorm = new Set<string>()
    team.membrosIds.forEach(raw => {
      const s = String(raw || '').trim().toLowerCase()
      const clean = s.replace(/^f_?/, '')
      if (s) memberIdsNorm.add(s)
      if (clean) memberIdsNorm.add(clean)
    })

    return (colaboradores || []).filter((c: any) => {
      const ids = [
        c.id,
        c.auth_id,
        c.uid_legacy,
        c.dados?.id,
        c.dados?.auth_id,
        c.dados?.uid_legacy,
      ]
        .filter(Boolean)
        .map(v => String(v).trim().toLowerCase())

      const matchesId = ids.some(id => {
        const clean = id.replace(/^f_?/, '')
        return memberIdsNorm.has(id) || (clean && memberIdsNorm.has(clean))
      })
      if (matchesId) return true
      const normName = normalizeStr(c.nome || c.dados?.nome)
      return Boolean(normName && team.membrosIds.some(m => normalizeStr(m) === normName))
    })
  }

  const updateEquipePage = (equipeId: string, pageKey: EquipePageKey, visible: boolean) => {
    setLocalConfig((prev: any) => {
      const currentMap: PerfisEquipesMap = prev?.perfisEquipes || {}
      const currentTeam = currentMap[equipeId] || { paginas: {} }
      return {
        ...prev,
        perfisEquipes: {
          ...currentMap,
          [equipeId]: {
            ...currentTeam,
            paginas: {
              ...(currentTeam.paginas || {}),
              [pageKey]: visible,
            },
            updatedAt: new Date().toISOString(),
          },
        },
      }
    })
  }

  const setBulkEquipePages = (
    equipeId: string,
    keys: EquipePageKey[],
    visible: boolean,
    labelMsg?: string
  ) => {
    setLocalConfig((prev: any) => {
      const currentMap: PerfisEquipesMap = prev?.perfisEquipes || {}
      const currentTeam = currentMap[equipeId] || { paginas: {} }
      const nextPaginas = { ...(currentTeam.paginas || {}) }
      keys.forEach(k => {
        nextPaginas[k] = visible
      })
      return {
        ...prev,
        perfisEquipes: {
          ...currentMap,
          [equipeId]: {
            ...currentTeam,
            paginas: nextPaginas,
            updatedAt: new Date().toISOString(),
          },
        },
      }
    })
    if (labelMsg) toast.info(labelMsg)
  }

  const resetEquipeToDefault = (equipeId: string) => {
    setLocalConfig((prev: any) => {
      const currentMap: PerfisEquipesMap = { ...(prev?.perfisEquipes || {}) }
      delete currentMap[equipeId]
      return {
        ...prev,
        perfisEquipes: currentMap,
      }
    })
    toast.info('Permissões da equipe restauradas para o padrão.')
  }

  const handleRefreshTeams = async () => {
    setIsRefreshingTeams(true)
    try {
      invalidateCache('agenda/grupos')
      invalidateCache('agenda/equipes')
      refreshGrupos?.()
      refreshEquipes?.()
      toast.success('Equipes escolares atualizadas!')
    } catch {
      toast.error('Não foi possível atualizar a lista de equipes.')
    } finally {
      setIsRefreshingTeams(false)
    }
  }

  const getTeamCounts = (equipeId: string) => {
    const colabVisible = COLABORADOR_PAGES.filter(p =>
      isEquipePageVisible(equipeId, p.key, perfisEquipes)
    ).length
    const adminVisible = ADMIN_PAGES.filter(p =>
      isEquipePageVisible(equipeId, p.key, perfisEquipes)
    ).length
    return { colabVisible, adminVisible }
  }

  const isLoading = (loadingGrupos && loadingEquipes) && equipesEscolares.length === 0

  return (
    <div>
      <style dangerouslySetInnerHTML={{ __html: `
        .ad-perfis-grid {
          display: grid;
          grid-template-columns: 300px minmax(0, 1fr);
          gap: 20px;
          align-items: start;
        }
        .ad-perfis-pages-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
          gap: 12px;
        }
        @media (max-width: 1020px) {
          .ad-perfis-grid {
            grid-template-columns: 1fr;
          }
        }
        @media (max-width: 640px) {
          .ad-perfis-pages-grid {
            grid-template-columns: 1fr;
          }
          .ad-perfis-page-row {
            flex-direction: column !important;
            align-items: stretch !important;
          }
          .ad-perfis-seg-ctrl {
            width: 100% !important;
          }
          .ad-perfis-seg-ctrl button {
            flex: 1 !important;
            justify-content: center !important;
          }
        }
      `}} />

      {/* Card Header */}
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
          background: 'linear-gradient(180deg, rgba(236, 254, 255, 0.7) 0%, rgba(255, 255, 255, 0) 100%)',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: '#0891b2',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Users size={18} />
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: '#0f172a', fontFamily: 'Outfit, sans-serif' }}>
              Perfis de Acesso das Equipes Escolares
            </h3>
          </div>
          <p style={{ margin: 0, color: '#64748b', fontSize: 13.5 }}>
            Selecione quais páginas e menus ficam <strong>Visíveis</strong> ou <strong>Restritos</strong> para cada equipe criada em Turmas.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleRefreshTeams}
            disabled={isRefreshingTeams}
            style={{
              padding: '8px 12px',
              borderRadius: 10,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#475569',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <RefreshCw size={13} className={isRefreshingTeams ? 'animate-spin' : ''} />
            Atualizar
          </button>

          <Link href="/agenda-digital/admin/turmas" style={{ textDecoration: 'none' }}>
            <button
              type="button"
              style={{
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid #a5f3fc',
                background: '#ecfeff',
                color: '#0e7490',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <ExternalLink size={13} />
              Gerenciar Equipes
            </button>
          </Link>

          {hasUnsavedChanges && onSaveAll && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void onSaveAll()}
              style={{
                padding: '8px 14px',
                borderRadius: 10,
                border: 'none',
                background: 'linear-gradient(135deg, #0891b2 0%, #4f46e5 100%)',
                color: '#ffffff',
                fontSize: 12,
                fontWeight: 800,
                cursor: isSaving ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: '0 4px 12px rgba(8, 145, 178, 0.25)',
              }}
            >
              <Save size={13} />
              {isSaving ? 'Salvando...' : 'Publicar Perfis'}
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="ad-ajustes-card-body" style={{ padding: 28 }}>
        {isLoading ? (
          <div style={{ padding: '48px 20px', textAlign: 'center', color: '#64748b', fontSize: 14, fontWeight: 600 }}>
            Carregando equipes escolares...
          </div>
        ) : equipesEscolares.length === 0 ? (
          <div
            style={{
              padding: '44px 24px',
              borderRadius: 18,
              border: '1.5px dashed #cbd5e1',
              background: '#f8fafc',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: 16,
                background: '#ecfeff',
                color: '#0891b2',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Users size={26} />
            </div>
            <h4 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
              Nenhuma equipe escolar criada ainda
            </h4>
            <p style={{ margin: 0, maxWidth: 460, fontSize: 13.5, color: '#64748b', lineHeight: 1.5 }}>
              Crie grupos marcados como <strong>Equipe Escolar</strong> na aba de Turmas (como Coordenação, Secretaria, Inspetores ou Financeiro) para configurar seus menus aqui.
            </p>
            <Link href="/agenda-digital/admin/turmas" style={{ textDecoration: 'none', marginTop: 4 }}>
              <button
                type="button"
                style={{
                  padding: '10px 18px',
                  borderRadius: 12,
                  border: 'none',
                  background: '#0891b2',
                  color: '#ffffff',
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <Users size={15} />
                Ir para Turmas &amp; Equipes
              </button>
            </Link>
          </div>
        ) : (
          <div className="ad-perfis-grid">
            {/* Left Column: Equipes Escolares List */}
            <div
              style={{
                background: '#f8fafc',
                borderRadius: 16,
                border: '1px solid #e2e8f0',
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 6px' }}>
                <span style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#64748b' }}>
                  Equipes Criadas ({equipesEscolares.length})
                </span>
              </div>

              {equipesEscolares.length > 4 && (
                <div style={{ position: 'relative' }}>
                  <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type="text"
                    value={searchTeam}
                    onChange={e => setSearchTeam(e.target.value)}
                    placeholder="Buscar equipe..."
                    style={{
                      width: '100%',
                      padding: '8px 10px 8px 32px',
                      borderRadius: 10,
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      fontSize: 12.5,
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {filteredEquipes.map(eq => {
                  const isSelected = activeEquipe?.id === eq.id
                  const counts = getTeamCounts(eq.id)
                  const members = resolveMembersForTeam(eq)
                  const TeamIcon = (eq.icone && TEAM_ICON_MAP[eq.icone]) || Users

                  return (
                    <button
                      key={eq.id}
                      type="button"
                      onClick={() => setSelectedEquipeId(eq.id)}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '11px 12px',
                        borderRadius: 13,
                        border: isSelected ? `2px solid ${eq.cor || '#0891b2'}` : '1.5px solid #e2e8f0',
                        background: isSelected ? '#ffffff' : 'rgba(255,255,255,0.65)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        boxShadow: isSelected ? '0 4px 14px rgba(15, 23, 42, 0.06)' : 'none',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 10,
                            background: eq.cor || '#4f46e5',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            boxShadow: `0 4px 10px ${eq.cor || '#4f46e5'}33`,
                          }}
                        >
                          <TeamIcon size={16} />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: 13.5,
                              fontWeight: 800,
                              color: '#0f172a',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {eq.nome}
                          </div>
                          <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>
                            {loadingColabs
                              ? 'Carregando membros...'
                              : `${members.length} ${members.length === 1 ? 'colaborador' : 'colaboradores'}`}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: counts.colabVisible > 0 ? '#ecfdf5' : '#fef2f2',
                            color: counts.colabVisible > 0 ? '#047857' : '#b91c1c',
                            border: `1px solid ${counts.colabVisible > 0 ? '#a7f3d0' : '#fecaca'}`,
                          }}
                        >
                          {counts.colabVisible}/{COLABORADOR_PAGES.length} menu equipe
                        </span>
                        {counts.adminVisible > 0 && (
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 800,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: '#eef2ff',
                              color: '#4338ca',
                              border: '1px solid #c7d2fe',
                            }}
                          >
                            +{counts.adminVisible} admin
                          </span>
                        )}
                      </div>
                    </button>
                  )
                })}

                {filteredEquipes.length === 0 && (
                  <div style={{ padding: 16, textAlign: 'center', fontSize: 12.5, color: '#64748b' }}>
                    Nenhuma equipe encontrada para &ldquo;{searchTeam}&rdquo;.
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Active Team Permissions Editor */}
            {activeEquipe && (() => {
              const members = resolveMembersForTeam(activeEquipe)
              const ActiveIcon = (activeEquipe.icone && TEAM_ICON_MAP[activeEquipe.icone]) || Users
              const counts = getTeamCounts(activeEquipe.id)

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
                  {/* Selected Team Summary + Members */}
                  <div
                    style={{
                      padding: 18,
                      borderRadius: 16,
                      border: `1.5px solid ${(activeEquipe.cor || '#0891b2')}33`,
                      background: `linear-gradient(135deg, ${(activeEquipe.cor || '#0891b2')}0d 0%, #ffffff 100%)`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 14,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                        <div
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: 12,
                            background: activeEquipe.cor || '#4f46e5',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            boxShadow: `0 6px 16px ${(activeEquipe.cor || '#4f46e5')}3d`,
                          }}
                        >
                          <ActiveIcon size={20} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <h4 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
                              {activeEquipe.nome}
                            </h4>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: 999,
                                background: '#eef2ff',
                                color: '#4f46e5',
                              }}
                            >
                              Equipe Escolar
                            </span>
                          </div>
                          <p style={{ margin: '2px 0 0', fontSize: 12.5, color: '#64748b' }}>
                            {activeEquipe.descricao ||
                              'Configure abaixo quais menus e páginas estarão visíveis ou restritos para os integrantes desta equipe.'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => resetEquipeToDefault(activeEquipe.id)}
                        style={{
                          padding: '7px 11px',
                          borderRadius: 10,
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#475569',
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Restaurar Padrão
                      </button>
                    </div>

                    {/* Members strip */}
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: 12,
                        background: 'rgba(255,255,255,0.85)',
                        border: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                      }}
                    >
                      {members.length === 0 ? (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 10, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 12, color: '#64748b' }}>
                            Nenhum colaborador vinculado a esta equipe ainda.
                          </span>
                          <Link
                            href="/agenda-digital/admin/turmas"
                            style={{ fontSize: 12, fontWeight: 700, color: '#0891b2', textDecoration: 'none' }}
                          >
                            Vincular colaboradores em Turmas →
                          </Link>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            Membros ({members.length}):
                          </span>
                          {members.slice(0, 8).map((m: any) => (
                            <div
                              key={m.id}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '3px 9px 3px 4px',
                                borderRadius: 999,
                                background: '#f1f5f9',
                                border: '1px solid #e2e8f0',
                              }}
                              title={`${m.nome}${m.cargo ? ` (${m.cargo})` : ''}`}
                            >
                              <UserAvatar
                                userId={m.id}
                                name={m.nome || 'C'}
                                fotoUrl={m.foto || m.dados?.foto}
                                size={20}
                              />
                              <span style={{ fontSize: 11.5, fontWeight: 700, color: '#334155' }}>
                                {String(m.nome || '').split(' ').slice(0, 2).join(' ')}
                              </span>
                            </div>
                          ))}
                          {members.length > 8 && (
                            <span style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>
                              +{members.length - 8} mais
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Section 1: Menu do Colaborador */}
                  <div
                    style={{
                      borderRadius: 16,
                      border: '1px solid #e2e8f0',
                      background: '#ffffff',
                      padding: 18,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 14,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <h5 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
                            Menu da Equipe (Área do Colaborador)
                          </h5>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 800,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: '#ecfdf5',
                              color: '#047857',
                            }}
                          >
                            {counts.colabVisible}/{COLABORADOR_PAGES.length} visíveis
                          </span>
                        </div>
                        <p style={{ margin: '2px 0 0', fontSize: 12.5, color: '#64748b' }}>
                          Define quais opções aparecem na barra lateral e menu inferior para os membros desta equipe.
                        </p>
                      </div>

                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() =>
                            setBulkEquipePages(
                              activeEquipe.id,
                              COLABORADOR_PAGES.map(p => p.key),
                              true,
                              `Todas as páginas do menu de equipe foram liberadas para ${activeEquipe.nome}.`
                            )
                          }
                          style={{
                            padding: '6px 10px',
                            borderRadius: 9,
                            border: '1px solid #a7f3d0',
                            background: '#ecfdf5',
                            color: '#047857',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Liberar Todas
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setBulkEquipePages(
                              activeEquipe.id,
                              COLABORADOR_PAGES.map(p => p.key),
                              false,
                              `Todas as páginas do menu de equipe foram restritas para ${activeEquipe.nome}.`
                            )
                          }
                          style={{
                            padding: '6px 10px',
                            borderRadius: 9,
                            border: '1px solid #fecaca',
                            background: '#fef2f2',
                            color: '#b91c1c',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Restringir Todas
                        </button>
                      </div>
                    </div>

                    <div className="ad-perfis-pages-grid">
                      {COLABORADOR_PAGES.map(page => {
                        const visible = isEquipePageVisible(activeEquipe.id, page.key, perfisEquipes)
                        const Icon = PAGE_ICONS[page.key] || Bell
                        return (
                          <div
                            key={page.key}
                            className="ad-perfis-page-row"
                            style={{
                              padding: '13px 14px',
                              borderRadius: 14,
                              border: visible ? '1.5px solid #bbf7d0' : '1.5px solid #e2e8f0',
                              background: visible ? '#ffffff' : '#f8fafc',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 12,
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
                              <div
                                style={{
                                  width: 36,
                                  height: 36,
                                  borderRadius: 10,
                                  background: visible ? '#ecfdf5' : '#f1f5f9',
                                  color: visible ? '#059669' : '#94a3b8',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                <Icon size={17} />
                              </div>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 13.5, fontWeight: 800, color: visible ? '#0f172a' : '#64748b' }}>
                                  {page.label}
                                </div>
                                <div
                                  style={{
                                    fontSize: 11.5,
                                    color: '#64748b',
                                    lineHeight: 1.35,
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                  }}
                                >
                                  {page.description}
                                </div>
                              </div>
                            </div>

                            <VisibilitySegmentedControl
                              visible={visible}
                              onChange={nextVal => updateEquipePage(activeEquipe.id, page.key, nextVal)}
                            />
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Section 2: Páginas do Painel Administrativo */}
                  <div
                    style={{
                      borderRadius: 16,
                      border: '1px solid #e2e8f0',
                      background: '#ffffff',
                      padding: 18,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 14,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <h5 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
                            Páginas do Painel Administrativo
                          </h5>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 800,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: counts.adminVisible > 0 ? '#eef2ff' : '#f1f5f9',
                              color: counts.adminVisible > 0 ? '#4338ca' : '#64748b',
                            }}
                          >
                            {counts.adminVisible}/{ADMIN_PAGES.length} liberadas
                          </span>
                        </div>
                        <p style={{ margin: '2px 0 0', fontSize: 12.5, color: '#64748b' }}>
                          Opcional: libere páginas específicas da área administrativa (ex.: Cobranças, Autorizações ou Comunicados) para integrantes desta equipe.
                        </p>
                      </div>

                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() =>
                            setBulkEquipePages(
                              activeEquipe.id,
                              ADMIN_PAGES.map(p => p.key),
                              true,
                              `Todas as páginas administrativas foram liberadas para ${activeEquipe.nome}.`
                            )
                          }
                          style={{
                            padding: '6px 10px',
                            borderRadius: 9,
                            border: '1px solid #c7d2fe',
                            background: '#eef2ff',
                            color: '#4338ca',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Liberar Todas
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setBulkEquipePages(
                              activeEquipe.id,
                              ADMIN_PAGES.map(p => p.key),
                              false,
                              `Todas as páginas administrativas foram restritas para ${activeEquipe.nome}.`
                            )
                          }
                          style={{
                            padding: '6px 10px',
                            borderRadius: 9,
                            border: '1px solid #e2e8f0',
                            background: '#f8fafc',
                            color: '#475569',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Restringir Todas
                        </button>
                      </div>
                    </div>

                    <div className="ad-perfis-pages-grid">
                      {ADMIN_PAGES.map(page => {
                        const visible = isEquipePageVisible(activeEquipe.id, page.key, perfisEquipes)
                        const Icon = PAGE_ICONS[page.key] || Shield
                        return (
                          <div
                            key={page.key}
                            className="ad-perfis-page-row"
                            style={{
                              padding: '13px 14px',
                              borderRadius: 14,
                              border: visible ? '1.5px solid #c7d2fe' : '1.5px solid #e2e8f0',
                              background: visible ? '#ffffff' : '#f8fafc',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 12,
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
                              <div
                                style={{
                                  width: 36,
                                  height: 36,
                                  borderRadius: 10,
                                  background: visible ? '#eef2ff' : '#f1f5f9',
                                  color: visible ? '#4f46e5' : '#94a3b8',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                <Icon size={17} />
                              </div>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 13.5, fontWeight: 800, color: visible ? '#0f172a' : '#64748b' }}>
                                  {page.label}
                                </div>
                                <div
                                  style={{
                                    fontSize: 11.5,
                                    color: '#64748b',
                                    lineHeight: 1.35,
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                  }}
                                >
                                  {page.description}
                                </div>
                              </div>
                            </div>

                            <VisibilitySegmentedControl
                              visible={visible}
                              onChange={nextVal => updateEquipePage(activeEquipe.id, page.key, nextVal)}
                            />
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Live Sidebar Menu Preview */}
                  <div
                    style={{
                      borderRadius: 16,
                      padding: 18,
                      background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)',
                      color: '#ffffff',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Eye size={15} color="#38bdf8" />
                        Prévia do Menu para {activeEquipe.nome}
                      </div>
                      <Link
                        href="/agenda-digital/admin/espelhar"
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: '#38bdf8',
                          textDecoration: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        <MonitorSmartphone size={13} />
                        Testar no Espelhar Agenda →
                      </Link>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {COLABORADOR_PAGES.filter(p =>
                        isEquipePageVisible(activeEquipe.id, p.key, perfisEquipes)
                      ).map(p => {
                        const Icon = PAGE_ICONS[p.key] || Bell
                        return (
                          <span
                            key={p.key}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              padding: '6px 11px',
                              borderRadius: 10,
                              background: 'rgba(255,255,255,0.1)',
                              border: '1px solid rgba(56, 189, 248, 0.35)',
                              fontSize: 11.5,
                              fontWeight: 700,
                              color: '#ffffff',
                            }}
                          >
                            <Icon size={13} />
                            {p.shortLabel}
                          </span>
                        )
                      })}

                      {ADMIN_PAGES.filter(p =>
                        isEquipePageVisible(activeEquipe.id, p.key, perfisEquipes)
                      ).map(p => {
                        const Icon = PAGE_ICONS[p.key] || Shield
                        return (
                          <span
                            key={p.key}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              padding: '6px 11px',
                              borderRadius: 10,
                              background: 'rgba(168, 85, 247, 0.22)',
                              border: '1px solid rgba(192, 132, 252, 0.45)',
                              fontSize: 11.5,
                              fontWeight: 700,
                              color: '#f3e8ff',
                            }}
                          >
                            <Icon size={13} />
                            {p.shortLabel} (Admin)
                          </span>
                        )
                      })}

                      {counts.colabVisible === 0 && counts.adminVisible === 0 && (
                        <span style={{ fontSize: 12, color: '#fda4af', fontWeight: 600 }}>
                          Todas as páginas estão restritas para esta equipe.
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.65)', lineHeight: 1.45 }}>
                      Se um colaborador participar de mais de uma equipe, ele terá acesso à união das páginas visíveis entre suas equipes. Perfis Master/Direção mantêm acesso administrativo irrestrito.
                    </div>
                  </div>
                </div>
              )
            })()}
          </div>
        )}
      </div>
    </div>
  )
}

function VisibilitySegmentedControl({
  visible,
  onChange,
}: {
  visible: boolean
  onChange: (nextVisible: boolean) => void
}) {
  return (
    <div
      className="ad-perfis-seg-ctrl"
      role="group"
      aria-label="Visibilidade da página"
      style={{
        display: 'inline-flex',
        padding: 3,
        borderRadius: 11,
        background: '#f1f5f9',
        border: '1px solid #e2e8f0',
        flexShrink: 0,
        gap: 2,
      }}
    >
      <button
        type="button"
        onClick={() => onChange(true)}
        aria-pressed={visible}
        style={{
          padding: '6px 10px',
          borderRadius: 8,
          border: 'none',
          background: visible ? '#10b981' : 'transparent',
          color: visible ? '#ffffff' : '#64748b',
          fontSize: 11.5,
          fontWeight: 800,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          transition: 'all 0.15s ease',
          boxShadow: visible ? '0 2px 6px rgba(16, 185, 129, 0.25)' : 'none',
        }}
      >
        {visible ? <Check size={12} strokeWidth={3} /> : <Eye size={12} />}
        Visível
      </button>
      <button
        type="button"
        onClick={() => onChange(false)}
        aria-pressed={!visible}
        style={{
          padding: '6px 10px',
          borderRadius: 8,
          border: 'none',
          background: !visible ? '#ef4444' : 'transparent',
          color: !visible ? '#ffffff' : '#64748b',
          fontSize: 11.5,
          fontWeight: 800,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          transition: 'all 0.15s ease',
          boxShadow: !visible ? '0 2px 6px rgba(239, 68, 68, 0.22)' : 'none',
        }}
      >
        <Lock size={11.5} />
        Restrito
      </button>
    </div>
  )
}
