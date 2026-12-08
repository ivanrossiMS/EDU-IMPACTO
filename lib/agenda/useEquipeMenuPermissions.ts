'use client'

import { useMemo } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { useApp } from '@/lib/context'
import { useAgendaDigital } from '@/lib/agendaDigitalContext'
import { useSupabaseArray } from '@/lib/useSupabaseCollection'
import { isFamilyOrStudent } from '@/lib/auth/moduleRouting'
import {
  extractEquipesEscolares,
  resolveEquipeMenuAccess,
  EquipeMenuAccessResult,
  EquipeEscolarItem,
} from './equipePerfis'

export interface UseEquipeMenuPermissionsResult extends EquipeMenuAccessResult {
  equipesEscolares: EquipeEscolarItem[]
  colaboradores: any[]
  permissionsReady: boolean
  isMirrorMode: boolean
  effectiveUser: any
}

export function useEquipeMenuPermissions(): UseEquipeMenuPermissionsResult {
  const { currentUser } = useApp()
  const { adConfig, chatGroups = [], chatGroupsLoading, isLoaded: adConfigLoaded } = useAgendaDigital()
  const pathname = usePathname() || ''
  const searchParams = useSearchParams()

  const isFamily = Boolean(currentUser && isFamilyOrStudent(currentUser))
  const shouldFetchStaffData = Boolean(currentUser && !isFamily)

  const isEntryRouterPage =
    pathname === '/agenda-digital' ||
    pathname.includes('/agenda-digital/selecionar-aluno') ||
    pathname.includes('/agenda-digital/selecionar-perfil-admin')

  // On router pages, AgendaDigitalProvider skips fetching chatGroups — fetch here when needed
  const [fallbackGrupos = [], , { loading: loadingFallbackGrupos }] = useSupabaseArray<any>(
    'agenda/grupos',
    [],
    { enabled: shouldFetchStaffData && isEntryRouterPage, refreshIntervalMs: 0 }
  )

  const [equipes = [], , { loading: loadingEquipes }] = useSupabaseArray<any>(
    'agenda/equipes',
    [],
    { enabled: shouldFetchStaffData, refreshIntervalMs: 0 }
  )

  const [colaboradores = [], , { loading: loadingColabs }] = useSupabaseArray<any>(
    'configuracoes/usuarios?type=colaboradores&limit=1000',
    [],
    { enabled: shouldFetchStaffData, refreshIntervalMs: 0 }
  )

  const espelharColabId = searchParams?.get('espelhar_colaborador')
  const espelharColabNome = searchParams?.get('espelhar_nome')
  const espelharColabCargo = searchParams?.get('espelhar_cargo')
  const espelharColabPerfil = searchParams?.get('espelhar_perfil')
  const espelharColabFoto = searchParams?.get('espelhar_foto')

  const isUserActiveStaff = Boolean(
    currentUser &&
      !isFamily &&
      String((currentUser as any)?.status || 'ativo').trim().toLowerCase() !== 'inativo'
  )
  const isMirrorMode = Boolean(isUserActiveStaff && espelharColabId)

  const mirroredColab = useMemo(() => {
    if (!isMirrorMode || !espelharColabId) return null
    const cleanId = String(espelharColabId).replace(/^f_?/, '').trim().toLowerCase()
    return (colaboradores || []).find((c: any) => {
      const cId = String(c.id || c.dados?.id || '').replace(/^f_?/, '').trim().toLowerCase()
      const cAuth = String(c.auth_id || c.dados?.auth_id || '').replace(/^f_?/, '').trim().toLowerCase()
      const cLegacy = String(c.uid_legacy || c.dados?.uid_legacy || '').replace(/^f_?/, '').trim().toLowerCase()
      return cId === cleanId || cAuth === cleanId || cLegacy === cleanId
    })
  }, [isMirrorMode, espelharColabId, colaboradores])

  const effectiveUser = useMemo(() => {
    if (isMirrorMode) {
      return {
        ...currentUser,
        id: espelharColabId,
        nome: espelharColabNome || mirroredColab?.nome || currentUser?.nome || 'Colaborador',
        cargo: espelharColabCargo || mirroredColab?.cargo || currentUser?.cargo || 'Colaborador',
        perfil: espelharColabPerfil || mirroredColab?.perfil || 'colaborador',
        foto: espelharColabFoto || mirroredColab?.foto || mirroredColab?.dados?.foto || null,
        email: mirroredColab?.email || mirroredColab?.dados?.email || '',
        auth_id: mirroredColab?.auth_id || mirroredColab?.dados?.auth_id || '',
        uid_legacy: mirroredColab?.uid_legacy || mirroredColab?.dados?.uid_legacy || '',
      }
    }
    return currentUser
  }, [
    isMirrorMode,
    espelharColabId,
    espelharColabNome,
    espelharColabCargo,
    espelharColabPerfil,
    espelharColabFoto,
    currentUser,
    mirroredColab,
  ])

  const mergedGroups = useMemo(() => {
    if (isEntryRouterPage) return fallbackGrupos
    return chatGroups
  }, [isEntryRouterPage, fallbackGrupos, chatGroups])

  const equipesEscolares = useMemo(
    () => extractEquipesEscolares(mergedGroups, equipes),
    [mergedGroups, equipes]
  )

  const access = useMemo(
    () =>
      resolveEquipeMenuAccess({
        user: effectiveUser,
        equipesEscolares,
        colaboradores,
        perfisEquipes: adConfig?.perfisEquipes,
        isMirrorMode,
        espelharColabId,
        mirroredColab,
      }),
    [
      effectiveUser,
      equipesEscolares,
      colaboradores,
      adConfig?.perfisEquipes,
      isMirrorMode,
      espelharColabId,
      mirroredColab,
    ]
  )

  const groupsLoading = isEntryRouterPage ? loadingFallbackGrupos : Boolean(chatGroupsLoading)
  const permissionsReady =
    !shouldFetchStaffData ||
    (Boolean(adConfigLoaded) && !groupsLoading && !loadingEquipes && !loadingColabs)

  return {
    ...access,
    equipesEscolares,
    colaboradores,
    permissionsReady,
    isMirrorMode,
    effectiveUser,
  }
}
