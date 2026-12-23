/**
 * notificationHelper.ts — Resolução de Destinatários para Push Notifications
 * 
 * Responsável por resolver quais usuários (responsáveis) devem receber
 * notificações com base nos destinatários de comunicados, momentos, eventos, etc.
 * 
 * Estratégias de segmentação:
 * - "Todos" → Todos os responsáveis cadastrados
 * - Turma específica → Responsáveis dos alunos dessa turma
 * - Aluno específico → Responsáveis desse aluno
 * - Colaborador → IDs diretos quando passados
 * 
 * LGPD: Retorna apenas IDs de usuário, sem dados pessoais.
 */

import { supabaseServer } from '@/lib/supabaseServer'
import { isAlunoCursandoTurma, resolveGrupoForTurma } from '@/lib/studentTurmaUtils'
import { getAllAuthUsersCached } from '@/lib/server/supabaseAdminSingleton'
import {
  getCachedActiveAlunos,
  getCachedTurmasAndGrupos,
  getCachedEquipes,
  getCachedSystemUsers,
  getCachedFuncionarios
} from '@/lib/server/turmasGruposCache'

async function fetchInChunks<T>(
  supabase: any,
  table: string,
  select: string,
  column: string,
  values: string[],
  chunkSize = 100
): Promise<T[]> {
  if (!values || values.length === 0) return []
  const results: T[] = []
  for (let i = 0; i < values.length; i += chunkSize) {
    const chunk = values.slice(i, i + chunkSize)
    const { data, error } = await supabase.from(table).select(select).in(column, chunk)
    if (error) {
      console.error(`[fetchInChunks] Error fetching from ${table}:`, error.message)
    } else if (data) {
      results.push(...data)
    }
  }
  return results
}

async function fetchAllRows<T>(
  supabase: any,
  table: string,
  select: string,
  pageSize = 1000
): Promise<T[]> {
  const results: T[] = []
  let from = 0
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .range(from, from + pageSize - 1)
    if (error) {
      console.error(`[fetchAllRows] Error fetching from ${table}:`, error.message)
      break
    }
    if (!data || data.length === 0) break
    results.push(...data)
    if (data.length < pageSize) break
    from += pageSize
  }
  return results
}

/**
 * Normaliza um termo de turma removendo acentuação, caracteres especiais (º, ª, °, hífens, etc.)
 * e espaços, permitindo comparações resilientes entre formatos variados (ex: "4 ano A - matutino" e "4º Ano A - Matutino").
 */
export function normalizeTurmaTerm(term: any): string {
  if (!term) return ''
  return String(term)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

export function matchesTurmaTerm(t: any, term: string): boolean {
  const tl = term.toLowerCase().trim()
  const tAno = String(t.ano ?? t.ano_letivo ?? t.dados?.anoLetivo ?? t.dados?.ano_letivo ?? t.dados?.ano ?? '').trim()
  if (tl.startsWith('todos:')) {
    const targetAno = tl.split(':')[1]?.trim()
    return Boolean(targetAno && tAno && targetAno === tAno)
  }

  const tId = String(t.id).toLowerCase()
  const tNome = String(t.nome || '').toLowerCase()
  const tCod = String(t.codigo || '').toLowerCase()

  if (tl === tId || tl === tNome || tl === tCod) {
    return true
  }

  const tlNorm = normalizeTurmaTerm(term)
  const tNomeNorm = normalizeTurmaTerm(t.nome)
  const tCodNorm = normalizeTurmaTerm(t.codigo)
  const tIdNorm = normalizeTurmaTerm(t.id)

  if (!tlNorm) return false

  if (
    tlNorm === tNomeNorm ||
    tlNorm === tCodNorm ||
    tlNorm === tIdNorm
  ) {
    return true
  }

  const tlNormClean = tlNorm.replace(/^turma/, '')
  if (tlNormClean && tlNormClean === tNomeNorm) {
    return true
  }

  return false
}

export interface TargetParams {
  /** Nomes ou IDs das turmas destinatárias */
  turmas?: string[]
  /** Alias para turmas */
  targetClasses?: string[]
  /** IDs das turmas */
  turmasIds?: string[]
  /** Alias para turmasIds */
  targetClassesIds?: string[]
  /** IDs dos alunos destinatários */
  alunosIds?: string[]
  /** Alias para alunosIds */
  targetStudents?: string[]
  /** Destino geral: "todos", "selecionados", "interno", etc. */
  destino?: string
  /** IDs diretos de colaboradores/funcionários a incluir */
  colaboradoresIds?: string[]
  /** Nomes ou IDs de grupos manuais a incluir */
  grupos?: string[]
  /** Alias para grupos */
  targetGrupos?: string[]
  /** IDs dos grupos */
  gruposIds?: string[]
  /** IDs de funcionários enviados pelo frontend */
  funcionariosIds?: string[]
  /** Dados internos aninhados */
  dados?: any
}

/**
 * Resolve alunos e colaboradores pertencentes às turmas, grupos e equipes informados,
 * isolando rigorosamente por ID quando IDs explícitos forem fornecidos (evita colisão
 * entre turmas homônimas de anos letivos distintos, ex: 2026 vs 2027).
 */
async function resolveTurmaAndGrupoTargets(params: {
  allGroupTerms: string[]
  explicitTurmaIds: string[]
  explicitGrupoIds: string[]
  todosAnoMatch?: string
  includeEquipes?: boolean
  includeColabs?: boolean
}): Promise<{ matchedAlunos: Map<string, string>; matchedColaboradores: string[] }> {
  const supabase = supabaseServer
  const {
    allGroupTerms,
    explicitTurmaIds,
    explicitGrupoIds,
    todosAnoMatch,
    includeEquipes = false,
    includeColabs = false,
  } = params

  const matchedAlunos = new Map<string, string>()
  const matchedColaboradores: string[] = []
  const allExplicitIds = Array.from(new Set([...explicitTurmaIds, ...explicitGrupoIds]))
  const hasExplicitIds = allExplicitIds.length > 0

  if (allGroupTerms.length === 0 && !hasExplicitIds) {
    return { matchedAlunos, matchedColaboradores }
  }

  const [turmasGruposRes, equipesRes] = await Promise.allSettled([
    getCachedTurmasAndGrupos(),
    includeEquipes ? getCachedEquipes() : Promise.resolve([]),
  ])

  const allGrupos = turmasGruposRes.status === 'fulfilled' ? (turmasGruposRes.value.allGrupos || []) : []
  const allTurmas = turmasGruposRes.status === 'fulfilled' ? (turmasGruposRes.value.allTurmas || []) : []
  const allEquipes = equipesRes.status === 'fulfilled' && Array.isArray(equipesRes.value) ? equipesRes.value : []

  if (allGrupos.length > 0) {
    const matchedGrupos = allGrupos.filter((g: any) => {
      const gId = String(g.id || '').toLowerCase()
      const gIdClean = gId.replace(/^(?:t_|g_|sync-)+/i, '')
      const gSync = String(g.dados?.syncId || g.syncId || '').toLowerCase()
      const gSyncClean = gSync.replace(/^sync-/, '')
      if (hasExplicitIds) {
        return allExplicitIds.some(eid => {
          const el = eid.toLowerCase().trim()
          return el === gId || el === gIdClean || (gSync && (el === gSync || el === gSyncClean))
        })
      }
      const gNome = String(g.dados?.nome || g.nome || '').toLowerCase()
      const gNomeNorm = normalizeTurmaTerm(g.dados?.nome || g.nome)
      return allGroupTerms.some(term => {
        const tl = term.toLowerCase().trim()
        const tlNorm = normalizeTurmaTerm(term)
        return tl === gId || tl === gNome || (tlNorm && gNomeNorm && tlNorm === gNomeNorm) || tl === `g_${gId}` || tl === gSync || (gSync && `sync-${tl}` === gSync)
      })
    })

    const grupoAlunosIds: string[] = []
    matchedGrupos.forEach((g: any) => {
      let list = g.dados?.alunosIds || g.alunosIds || []
      if (typeof list === 'string') {
        try { list = JSON.parse(list) } catch { list = [] }
      }
      if (Array.isArray(list)) {
        list.forEach((aId: string) => {
          const cleanId = String(aId).replace(/^(a_|_ALU)/, '')
          if (cleanId) grupoAlunosIds.push(cleanId)
        })
      }

      if (includeColabs) {
        let colabs = g.dados?.colaboradoresIds || g.dados?.funcionariosIds || g.colaboradoresIds || g.funcionariosIds || []
        if (typeof colabs === 'string') {
          try { colabs = JSON.parse(colabs) } catch { colabs = [] }
        }
        if (Array.isArray(colabs)) {
          colabs.forEach((c: any) => {
            const val = typeof c === 'object' && c !== null ? (c.id || c.colaboradorId || c.usuarioId || c.funcionarioId || c.user_id) : c
            const clean = cleanEntityPrefix(val)
            if (clean && clean !== '[object Object]') matchedColaboradores.push(clean)
          })
        }
      }
    })

    if (grupoAlunosIds.length > 0) {
      const data = await fetchInChunks<any>(supabase, 'alunos', 'id, nome', 'id', grupoAlunosIds)
      data.forEach(a => matchedAlunos.set(String(a.id), a.nome || ''))
    }
  }

  if (includeEquipes && allEquipes.length > 0) {
    const matchedEquipes = allEquipes.filter((e: any) => {
      const eId = String(e.id || '').toLowerCase()
      const eNome = String(e.dados?.nome || e.nome || '').toLowerCase()
      const eNomeNorm = normalizeTurmaTerm(e.dados?.nome || e.nome)
      return [...allGroupTerms, ...allExplicitIds].some(term => {
        const tl = term.toLowerCase().trim()
        const tlNorm = normalizeTurmaTerm(term)
        return tl === eId || tl === eNome || (tlNorm && eNomeNorm && tlNorm === eNomeNorm) || tl === `eq_${eId}` || tl === `g_${eId}`
      })
    })

    matchedEquipes.forEach((e: any) => {
      let membros = e.dados?.membrosIds || e.dados?.colaboradoresIds || e.dados?.funcionariosIds || e.membrosIds || e.colaboradoresIds || []
      if (typeof membros === 'string') {
        try { membros = JSON.parse(membros) } catch { membros = [] }
      }
      if (Array.isArray(membros)) {
        membros.forEach((c: any) => {
          const val = typeof c === 'object' && c !== null ? (c.id || c.colaboradorId || c.usuarioId || c.funcionarioId || c.user_id) : c
          const clean = cleanEntityPrefix(val)
          if (clean && clean !== '[object Object]') matchedColaboradores.push(clean)
        })
      }
    })
  }

  if (allTurmas && allTurmas.length > 0) {
    const matchedTurmas = allTurmas.filter((t: any) => {
      if (todosAnoMatch && matchesTurmaTerm(t, todosAnoMatch)) return true
      if (hasExplicitIds) {
        const tId = String(t.id || '').toLowerCase()
        const tCod = String(t.codigo || '').toLowerCase()
        return allExplicitIds.some(eid => {
          const el = eid.toLowerCase().trim()
          return el === tId || (tCod && el === tCod)
        })
      }
      return allGroupTerms.some(turma => matchesTurmaTerm(t, turma))
    })

    const matchedTurmaIds = matchedTurmas.map((t: any) => String(t.id))
    const matchedTurmaCodes = matchedTurmas.map((t: any) => String(t.codigo || '').trim()).filter(Boolean)

    if (includeColabs && allGrupos && allGrupos.length > 0) {
      matchedTurmas.forEach((t: any) => {
        const relatedGroup = resolveGrupoForTurma(t, allGrupos)
        if (relatedGroup) {
          let colabs = (relatedGroup as any).dados?.colaboradoresIds || (relatedGroup as any).colaboradoresIds || []
          if (typeof colabs === 'string') {
            try { colabs = JSON.parse(colabs) } catch { colabs = [] }
          }
          if (Array.isArray(colabs)) {
            colabs.forEach((c: any) => {
              const val = typeof c === 'object' && c !== null ? (c.id || c.colaboradorId || c.usuarioId || c.funcionarioId || c.user_id) : c
              const clean = cleanEntityPrefix(val)
              if (clean && clean !== '[object Object]') matchedColaboradores.push(clean)
            })
          }
        }
      })
    }

    const allSearchTerms = hasExplicitIds
      ? Array.from(new Set([...matchedTurmaIds, ...matchedTurmaCodes]))
      : Array.from(new Set([...allGroupTerms.filter(t => !t.toLowerCase().trim().startsWith('todos:')), ...matchedTurmaIds]))

    if (allSearchTerms.length > 0) {
      const alunosTurma = await fetchInChunks<any>(supabase, 'alunos', 'id, nome, status, turma, dados', 'turma', allSearchTerms)
      alunosTurma.forEach((a: any) => {
        if (matchedTurmas.length > 0) {
          if (matchedTurmas.some((t: any) => isAlunoCursandoTurma(a, t, t.ano, allTurmas))) {
            matchedAlunos.set(String(a.id), a.nome || '')
          }
        } else {
          matchedAlunos.set(String(a.id), a.nome || '')
        }
      })
    }

    if (allGrupos && matchedTurmas.length > 0) {
      matchedTurmas.forEach((t: any) => {
        const syncG = resolveGrupoForTurma(t, allGrupos)
        if (syncG) {
          let aList = syncG.dados?.alunosIds || (syncG as any).alunosIds || []
          if (typeof aList === 'string') {
            try { aList = JSON.parse(aList) } catch { aList = [] }
          }
          if (Array.isArray(aList)) {
            aList.forEach((aId: string) => {
              const cleanId = String(aId).replace(/^(a_|_ALU)/, '')
              if (cleanId && !matchedAlunos.has(cleanId)) matchedAlunos.set(cleanId, '')
            })
          }
        }
      })
    }

    if (matchedTurmas.length > 0) {
      const allStudents = await getCachedActiveAlunos()
      if (allStudents && allStudents.length > 0) {
        allStudents.forEach((a: any) => {
          matchedTurmas.forEach((t: any) => {
            if (isAlunoCursandoTurma(a, t, t.ano, allTurmas)) {
              matchedAlunos.set(String(a.id), a.nome || '')
            }
          })
          if (matchedAlunos.has(String(a.id)) && !matchedAlunos.get(String(a.id))) {
            matchedAlunos.set(String(a.id), a.nome || '')
          }
        })
      }
    }
  }

  return { matchedAlunos, matchedColaboradores }
}

/**
 * Resolve a lista de External User IDs (IDs dos responsáveis no banco)
 * que devem receber uma notificação push baseado nos parâmetros do comunicado.
 * 
 * Os IDs retornados devem corresponder ao que foi passado no OneSignal.login()
 * no frontend durante o login do usuário.
 */
export async function getResponsavelIdsForTargets(dados: TargetParams | null | undefined): Promise<string[]> {
  if (!dados) return []

  try {
    const supabase = supabaseServer
    const innerDados = (dados as any)?.dados || {}

    const grupos = [...(dados.grupos || []), ...(dados.targetGrupos || []), ...(innerDados.grupos || []), ...(innerDados.targetGrupos || [])].map(String).filter(Boolean)
    const turmasTerms = [...(dados.turmas || []), ...(dados.targetClasses || []), ...(innerDados.turmas || []), ...(innerDados.targetClasses || [])].map(String).filter(Boolean)
    const explicitTurmaIds = extractCleanIds([...(dados.turmasIds || []), ...(dados.targetClassesIds || []), ...(innerDados.turmasIds || []), ...(innerDados.targetClassesIds || [])], /^(?:t_|g_|sync-)+/i)
    const explicitGrupoIds = extractCleanIds([...(dados.gruposIds || []), ...(innerDados.gruposIds || [])], /^(?:t_|g_|sync-)+/i)
    const allGroupTerms = Array.from(new Set([...turmasTerms, ...grupos]))
    const alunosIds = (dados.alunosIds || dados.targetStudents || []).map(String).filter(Boolean)
    const colaboradoresIds = (dados.colaboradoresIds || []).map(String).filter(Boolean)
    const destino = String(dados.destino || innerDados.destino || '').toLowerCase().trim()

    const todosAnoMatch = allGroupTerms.find(t => t.toLowerCase().trim().startsWith('todos:'))

    const isTodos =
      destino === 'todos' ||
      destino === 'toda a escola' ||
      destino === 'all' ||
      allGroupTerms.some(t => {
        const tl = t.toLowerCase().trim()
        return tl === 'todos' || tl === 'toda a escola' || tl === 'all' || tl === 'todas'
      })

    // ── Modo "Todos" ou Selecionados ──────────────────────────────────────
    let targetAlunosSet = new Set<string>()
    let allResponsavelIds = new Set<string>()

    if (isTodos && !todosAnoMatch) {
      const data = await fetchAllRows<any>(
        supabase,
        'aluno_responsavel',
        'responsavel_id, aluno_id'
      )

      ;(data || []).forEach((d: any) => {
        if (d.responsavel_id) allResponsavelIds.add(String(d.responsavel_id))
        if (d.aluno_id) targetAlunosSet.add(String(d.aluno_id))
      })
      console.log(`[NotifHelper] 'Todos' selecionado. Expandindo aliases para ${allResponsavelIds.size} vínculos.`)
    } else {
      alunosIds.forEach(id => {
        const cleanId = id.replace(/^(a_|_ALU)/, '')
        if (cleanId) targetAlunosSet.add(cleanId)
      })

      if (allGroupTerms.length > 0 || explicitTurmaIds.length > 0 || explicitGrupoIds.length > 0) {
        const { matchedAlunos } = await resolveTurmaAndGrupoTargets({
          allGroupTerms,
          explicitTurmaIds,
          explicitGrupoIds,
          todosAnoMatch,
          includeEquipes: false,
          includeColabs: false,
        })
        matchedAlunos.forEach((_nome, id) => targetAlunosSet.add(id))
      }
    }

    const finalAlunosIds = Array.from(targetAlunosSet).filter(Boolean)

    // ── Buscar responsáveis dos alunos ────────────────────────────────────
    if (finalAlunosIds.length > 0 && !(isTodos && !todosAnoMatch)) {
      const vinculados = await fetchInChunks<any>(supabase, 'aluno_responsavel', 'responsavel_id', 'aluno_id', finalAlunosIds)
      vinculados.forEach(v => {
        if (v.responsavel_id) allResponsavelIds.add(String(v.responsavel_id))
      })
    }

    // ── Adicionar colaboradores diretos ───────────────────────────────────
    colaboradoresIds.forEach(id => allResponsavelIds.add(id))

    // Também incluímos os próprios IDs dos alunos, pois os responsáveis virtuais (sem cadastro fixo) 
    // se inscrevem no OneSignal usando o alias 'aluno_id'.
    finalAlunosIds.forEach(id => allResponsavelIds.add(String(id)))

    // ── Mapear IDs de responsáveis com a tabela responsaveis ───────────────────
    const rawIds = Array.from(allResponsavelIds)
    const respEmails = new Set<string>()
    let anyMissingAuthId = false

    if (rawIds.length > 0) {
      try {
        const respRecords = await fetchInChunks<any>(supabase, 'responsaveis', 'id, auth_id, email, dados, telefone, celular', 'id', rawIds)
        if (respRecords && respRecords.length > 0) {
          respRecords.forEach((r: any) => {
            const directAuthId = r.auth_id || r.dados?.auth_id || r.dados?.user_id
            if (directAuthId) {
              allResponsavelIds.add(String(directAuthId))
            } else {
              anyMissingAuthId = true
            }
            if (r.email) {
              const em = String(r.email).toLowerCase().trim()
              if (em) {
                respEmails.add(em)
                allResponsavelIds.add(em)
              }
            }
          })
        }
      } catch (respErr) {
        console.warn('[NotifHelper] Aviso ao buscar dados de responsaveis:', respErr)
      }
    }

    // ── Mapear IDs de responsáveis/alunos para system_users.id e auth_id ─────────
    const expandedRawIds = Array.from(allResponsavelIds)
    if (expandedRawIds.length > 0) {
      const expandedSet = new Set(expandedRawIds)
      const finalAlunosSet = new Set(finalAlunosIds)
      try {
        const sysUsers = await getCachedSystemUsers()

        if (sysUsers && sysUsers.length > 0) {
          sysUsers.forEach((u: any) => {
            const uId = String(u.id)
            const suAuthId = u.auth_id ? String(u.auth_id) : ''
            const suEmail = (u.email || '').toLowerCase().trim()
            const rId = u.dados?.responsavel_id || u.dados?.responsavelId
            const aId = u.dados?.aluno_id || u.dados?.alunoId

            const matches = 
              expandedSet.has(uId) ||
              (suAuthId && expandedSet.has(suAuthId)) ||
              (suEmail && expandedSet.has(suEmail)) ||
              (rId && expandedSet.has(String(rId))) ||
              (aId && expandedSet.has(String(aId)))

            if (matches) {
              allResponsavelIds.add(uId)
              if (suAuthId) allResponsavelIds.add(suAuthId)
              if (u.dados?.auth_id) allResponsavelIds.add(String(u.dados.auth_id))
            }
          })
        }
      } catch (sysErr) {
        console.warn('[NotifHelper] Aviso ao expandir IDs via system_users:', sysErr)
      }

      // Buscar Auth UUIDs de responsáveis via getAllAuthUsersCached para os emails e IDs encontrados
      if ((anyMissingAuthId || respEmails.size > 0 || finalAlunosSet.size > 0)) {
        try {
          const allAuthUsers = await getAllAuthUsersCached()
          allAuthUsers.forEach((u: any) => {
            const mail = (u.email || '').toLowerCase().trim()
            const metaRespId = String(u.user_metadata?.responsavel_id || '').trim()
            const metaAlunoId = String(u.user_metadata?.aluno_id || '').trim()
            const isMatch = 
              (mail && respEmails.has(mail)) ||
              (metaRespId && expandedSet.has(metaRespId)) ||
              (metaAlunoId && finalAlunosSet.has(metaAlunoId))

            if (isMatch) {
              allResponsavelIds.add(String(u.id))
            }
          })
        } catch (authListErr) {
          console.warn('[NotifHelper] Aviso ao listar auth.users para responsáveis:', authListErr)
        }
      }
    }

    const result = Array.from(allResponsavelIds)
    console.log(`[NotifHelper] ${result.length} destinatário(s) resolvido(s) | turmas=${allGroupTerms.length} | alunos=${finalAlunosIds.length}`)
    return result

  } catch (err: any) {
    console.error('[NotifHelper] Erro crítico ao resolver destinatários:', err.message)
    return []
  }
}

/**
 * Remove prefixos de entidades (f_, func_, eq_, g_, a_, _ALU) com segurança sem
 * cortar caracteres hexadecimais (f, e, a) que fazem parte de UUIDs válidos ou e-mails.
 */
export function cleanEntityPrefix(val: any): string {
  if (!val) return ''
  return String(val).replace(/^(?:f_|func_|eq_|g_|a_|_ALU)/i, '').trim()
}

/**
 * Obtém os identificadores (auth_id, id, email) de todos os Administradores Master / Gestores Institucionais ativos.
 */
export async function getInstitutionalMasterAdminIds(): Promise<string[]> {
  try {
    const supabase = supabaseServer
    const { data: adminUsers, error } = await supabase
      .from('system_users')
      .select('id, auth_id, email, cargo, perfil, status')
      .or('status.neq.inativo,status.is.null')
      .limit(100)

    if (error || !adminUsers) return []

    const masterRoles = [
      'administrador master',
      'administrador',
      'admin',
      'diretor geral',
      'diretora geral',
      'master'
    ]

    const ids = new Set<string>()
    adminUsers.forEach((u: any) => {
      const cargo = String(u.cargo || '').toLowerCase().trim()
      const perfil = String(u.perfil || '').toLowerCase().trim()
      if (masterRoles.includes(cargo) || masterRoles.includes(perfil)) {
        if (u.id) ids.add(String(u.id))
        if (u.auth_id) ids.add(String(u.auth_id))
        if (u.email) ids.add(String(u.email).toLowerCase().trim())
      }
    })
    return Array.from(ids)
  } catch (err) {
    console.warn('[NotifHelper] Erro ao buscar administradores master:', err)
    return []
  }
}

/**
 * Resolve os IDs de colaboradores para push direto.
 * Mapeia tanto system_users.id, auth_id (Auth UUID), email quanto funcionarios.id/user_id para entrega OneSignal.
 */
export async function getColaboradorIds(colaboradoresIds: string[]): Promise<string[]> {
  if (!colaboradoresIds || colaboradoresIds.length === 0) return []
  const finalIds = new Set<string>()
  colaboradoresIds.forEach(id => {
    const idAny = id as any
    const val = typeof idAny === 'object' && idAny !== null
      ? (idAny.id || idAny.colaboradorId || idAny.usuarioId || idAny.funcionarioId || idAny.user_id)
      : idAny
    const clean = cleanEntityPrefix(val)
    if (clean && clean !== '[object Object]') finalIds.add(clean)
  })

  try {
    const [sysRes, funcRes] = await Promise.allSettled([
      getCachedSystemUsers(),
      getCachedFuncionarios(),
    ])

    const sysColabs = sysRes.status === 'fulfilled' && Array.isArray(sysRes.value)
      ? sysRes.value.filter((u: any) => !u.status || String(u.status).toLowerCase() !== 'inativo')
      : []
    const funcRows = funcRes.status === 'fulfilled' && Array.isArray(funcRes.value)
      ? funcRes.value.filter((f: any) => !f.status || String(f.status).trim().toLowerCase() !== 'inativo')
      : []

    const matchedEmails = new Set<string>()
    const matchedUserIds = new Set<string>()

    funcRows.forEach((f: any) => {
      const fId = String(f.id).trim()
      const fCodigo = f.codigo ? String(f.codigo).trim() : ''
      const fUserId = String(f.dados?.auth_id || f.dados?.user_id || '').trim()
      const fEmail = (f.email || '').toLowerCase().trim()

      if (
        finalIds.has(fId) ||
        (fCodigo && finalIds.has(fCodigo)) ||
        (fUserId && finalIds.has(fUserId)) ||
        (fEmail && finalIds.has(fEmail))
      ) {
        finalIds.add(fId)
        if (fCodigo) finalIds.add(fCodigo)
        if (fUserId) {
          finalIds.add(fUserId)
          matchedUserIds.add(fUserId)
        }
        if (fEmail) {
          finalIds.add(fEmail)
          matchedEmails.add(fEmail)
        }
      }
    })

    sysColabs.forEach((su: any) => {
      const suId = String(su.id).trim()
      const suAuthId = su.auth_id ? String(su.auth_id).trim() : ''
      const suEmail = (su.email || '').toLowerCase().trim()
      const dadosAuthId = su.dados?.auth_id ? String(su.dados.auth_id).trim() : ''
      const dadosColabId = su.dados?.colaborador_id ? String(su.dados.colaborador_id).trim() : ''

      const matches = 
        finalIds.has(suId) || 
        (suAuthId && finalIds.has(suAuthId)) || 
        (suEmail && finalIds.has(suEmail)) ||
        (dadosAuthId && finalIds.has(dadosAuthId)) ||
        (dadosColabId && finalIds.has(dadosColabId)) ||
        (suEmail && matchedEmails.has(suEmail)) ||
        (suId && matchedUserIds.has(suId)) ||
        (suAuthId && matchedUserIds.has(suAuthId))

      if (matches) {
        finalIds.add(suId)
        if (suAuthId) finalIds.add(suAuthId)
        if (dadosAuthId) finalIds.add(dadosAuthId)
        if (dadosColabId) finalIds.add(dadosColabId)
        if (suEmail) finalIds.add(suEmail)
      }
    })
  } catch (e) {
    console.warn('[NotifHelper] Erro ao expandir getColaboradorIds:', e)
  }

  return Array.from(finalIds)
}

function extractCleanTerms(arr: any): string[] {
  if (!arr) return []
  if (typeof arr === 'string') {
    try { arr = JSON.parse(arr) } catch { return [arr.trim()].filter(Boolean) }
  }
  if (!Array.isArray(arr)) return []
  const terms: string[] = []
  arr.forEach(item => {
    if (!item) return
    if (typeof item === 'string' || typeof item === 'number') {
      const s = String(item).trim()
      if (s && s !== '[object Object]') terms.push(s)
    } else if (typeof item === 'object') {
      if (item.name) terms.push(String(item.name).trim())
      if (item.nome) terms.push(String(item.nome).trim())
      if (item.id) terms.push(String(item.id).trim())
      if (item.title) terms.push(String(item.title).trim())
    }
  })
  return Array.from(new Set(terms.filter(Boolean)))
}

function extractCleanIds(arr: any, prefixRegex = /^(?:f_|func_|eq_|g_|a_|_ALU)/i): string[] {
  if (!arr) return []
  if (typeof arr === 'string') {
    try { arr = JSON.parse(arr) } catch { return [arr.replace(prefixRegex, '').trim()].filter(Boolean) }
  }
  if (!Array.isArray(arr)) return []
  const ids: string[] = []
  arr.forEach(item => {
    if (!item) return
    if (typeof item === 'string' || typeof item === 'number') {
      const s = String(item).replace(prefixRegex, '').trim()
      if (s && s !== '[object Object]') ids.push(s)
    } else if (typeof item === 'object') {
      const val = item.id || item.colaboradorId || item.usuarioId || item.funcionarioId || item.user_id || item.alunoId
      if (val) {
        const s = String(val).replace(prefixRegex, '').trim()
        if (s && s !== '[object Object]') ids.push(s)
      }
    }
  })
  return Array.from(new Set(ids.filter(Boolean)))
}

/**
 * Resolve alvos para Comunicados (Per-Student).
 * Retorna uma lista de alunos com seus respectivos responsáveis e nomes, 
 * para permitir o disparo de notificações push separadas (não agrupadas) por aluno.
 */
export async function getStudentTargetsForComunicados(dados: TargetParams | null | undefined): Promise<{
  students: { aluno_id: string; aluno_nome: string; responsaveis_ids: string[] }[];
  directColaboradores: string[];
}> {
  if (!dados) return { students: [], directColaboradores: [] }

  try {
    const supabase = supabaseServer
    const innerDados = (dados as any)?.dados || {}

    const rawTurmasNames = [
      ...(dados.turmas || []),
      ...(dados.targetClasses || []),
      ...(innerDados.turmas || []),
      ...(innerDados.targetClasses || []),
    ]
    const rawGruposNames = [
      ...(dados.grupos || []),
      ...(dados.targetGrupos || []),
      ...(innerDados.grupos || []),
      ...(innerDados.targetGrupos || []),
    ]
    const explicitTurmaIds = extractCleanIds([
      ...(dados.turmasIds || []),
      ...(dados.targetClassesIds || []),
      ...(innerDados.turmasIds || []),
      ...(innerDados.targetClassesIds || []),
    ], /^(?:t_|g_|sync-)+/i)
    const explicitGrupoIds = extractCleanIds([
      ...(dados.gruposIds || []),
      ...(innerDados.gruposIds || []),
    ], /^(?:t_|g_|sync-)+/i)
    const turmas = extractCleanTerms(rawTurmasNames)
    const grupos = extractCleanTerms(rawGruposNames)
    let allGroupTerms = Array.from(new Set([...turmas, ...grupos]))

    const itemId = String((dados as any)?.id || innerDados.id || (dados as any)?.itemId || '')
    const isIndividualStudentReport = Boolean(
      itemId.startsWith('AD-COM-REL-STU-') ||
      (dados as any).tipoRelatorio === 'individual' ||
      innerDados.tipoRelatorio === 'individual'
    )

    if (isIndividualStudentReport) {
      allGroupTerms = []
    }

    // Separar alunosIds de colaboradoresIds: itens com prefixo f_ são colaboradores
    // (fallback para dados antigos salvos antes do fix do DestinatariosModal)
    const rawAlunosIds = [
      ...(dados.alunosIds || []),
      ...(dados.targetStudents || []),
      ...(innerDados.alunosIds || []),
      ...(innerDados.targetStudents || []),
    ]
    const colabsFromAlunosIds = rawAlunosIds.filter((id: any) => {
      const s = typeof id === 'string' ? id : String(id || '')
      return s.startsWith('f_') || s.startsWith('func_')
    })
    const alunosIds = extractCleanIds(
      rawAlunosIds.filter((id: any) => {
        const s = typeof id === 'string' ? id : String(id || '')
        return !s.startsWith('f_') && !s.startsWith('func_')
      }),
      /^(?:a_|_ALU)/i
    )

    const colaboradoresIds = extractCleanIds([
      ...(dados.colaboradoresIds || []),
      ...(dados.funcionariosIds || []),
      ...(innerDados.colaboradoresIds || []),
      ...(innerDados.funcionariosIds || []),
      ...colabsFromAlunosIds, // fallback: colaboradores que foram mal colocados em alunosIds
    ], /^(?:f_|func_|eq_|g_)/i)

    if (colabsFromAlunosIds.length > 0) {
      console.log(`[NotifHelper] Fallback: ${colabsFromAlunosIds.length} colaboradores detectados em alunosIds e movidos para colaboradoresIds`)
    }

    const rawDestino = String(dados.destino || innerDados.destino || '').toLowerCase().trim()
    const isInterno = rawDestino === 'interno'

    const todosAnoMatch = allGroupTerms.find(t => t.toLowerCase().trim().startsWith('todos:'))
    const isTodos =
      rawDestino === 'todos' ||
      rawDestino === 'toda a escola' ||
      rawDestino === 'all' ||
      rawDestino === 'todas' ||
      allGroupTerms.some(t => {
        const tl = t.toLowerCase().trim()
        return tl === 'todos' || tl === 'toda a escola' || tl === 'all' || tl === 'todas'
      })

    let alunosToProcess: { id: string, nome: string }[] = []

    if (isInterno) {
      // Comunicados internos são exclusivamente para a equipe escolar/colaboradores!
      // Alunos e responsáveis NÃO devem receber push de comunicado interno.
      alunosToProcess = []

      // Se nenhum colaborador ou grupo específico foi selecionado, envia para toda a equipe
      if (colaboradoresIds.length === 0 && allGroupTerms.length === 0) {
        try {
          const allSysUsers = (await getCachedSystemUsers()).filter(
            (u: any) => !u.status || String(u.status).toLowerCase() !== 'inativo'
          )

          if (allSysUsers) {
            allSysUsers.forEach((u: any) => {
              if (u.id) colaboradoresIds.push(String(u.id))
              if (u.auth_id) colaboradoresIds.push(String(u.auth_id))
              if (u.email) colaboradoresIds.push(String(u.email).toLowerCase().trim())
            })
          }
        } catch (sysAllErr) {
          console.warn('[NotifHelper] Erro ao buscar todos colaboradores para destino interno:', sysAllErr)
        }
      }
    } else if (isTodos && !todosAnoMatch) {
      // Busca TODOS os alunos (via cache compartilhado)
      const data = await getCachedActiveAlunos()
      if (data) {
        alunosToProcess = data.map((d: any) => ({ id: String(d.id), nome: d.nome || '' }))
      }

      // Toda a Escola / Todos também inclui todos os colaboradores ativos!
      try {
        const allSysUsers = (await getCachedSystemUsers()).filter(
          (u: any) => !u.status || String(u.status).toLowerCase() !== 'inativo'
        )

        if (allSysUsers) {
          allSysUsers.forEach((u: any) => {
            if (u.id) colaboradoresIds.push(String(u.id))
            if (u.auth_id) colaboradoresIds.push(String(u.auth_id))
            if (u.email) colaboradoresIds.push(String(u.email).toLowerCase().trim())
          })
        }
      } catch (sysAllErr) {
        console.warn('[NotifHelper] Erro ao buscar todos colaboradores para isTodos:', sysAllErr)
      }
    } else {
      // Se for "Toda a instituição" filtrado por ano (ex: TODOS:2026), também incluir todos os colaboradores ativos
      if (todosAnoMatch) {
        try {
          const allSysUsers = (await getCachedSystemUsers()).filter(
            (u: any) => !u.status || String(u.status).toLowerCase() !== 'inativo'
          )
          if (allSysUsers) {
            allSysUsers.forEach((u: any) => {
              if (u.id) colaboradoresIds.push(String(u.id))
              if (u.auth_id) colaboradoresIds.push(String(u.auth_id))
              if (u.email) colaboradoresIds.push(String(u.email).toLowerCase().trim())
            })
          }
        } catch (sysAnoErr) {
          console.warn('[NotifHelper] Erro ao buscar colaboradores para TODOS:ANO:', sysAnoErr)
        }
      }

      let targetAlunosSet = new Map<string, string>() // id -> nome

      // Adicionar alunos explicitamente listados
      if (alunosIds.length > 0) {
        const data = await fetchInChunks<any>(supabase, 'alunos', 'id, nome', 'id', alunosIds)
        data.forEach(a => targetAlunosSet.set(String(a.id), a.nome || ''))
      }

      // Adicionar turmas, grupos e equipes
      if (allGroupTerms.length > 0 || explicitTurmaIds.length > 0 || explicitGrupoIds.length > 0) {
        const { matchedAlunos, matchedColaboradores } = await resolveTurmaAndGrupoTargets({
          allGroupTerms,
          explicitTurmaIds,
          explicitGrupoIds,
          todosAnoMatch,
          includeEquipes: true,
          includeColabs: true,
        })
        matchedAlunos.forEach((nome, id) => {
          if (!targetAlunosSet.has(id) || (!targetAlunosSet.get(id) && nome)) {
            targetAlunosSet.set(id, nome)
          }
        })
        matchedColaboradores.forEach(cid => colaboradoresIds.push(cid))





                }

      alunosToProcess = Array.from(targetAlunosSet.entries()).map(([id, nome]) => ({ id, nome }))
    }

    // Buscar responsáveis para TODOS os alunos agrupados
    let studentsResult: { aluno_id: string; aluno_nome: string; responsaveis_ids: string[] }[] = []

    if (alunosToProcess.length > 0) {
      const allAlunoIds = alunosToProcess.map(a => a.id)
      const expandedAlunoIds = new Set<string>()
      allAlunoIds.forEach(id => {
        expandedAlunoIds.add(id)
        const clean = id.replace(/^(a_|_ALU)/, '')
        if (clean) expandedAlunoIds.add(clean)
        const num = parseInt(id.replace(/\D/g, ''), 10)
        if (!isNaN(num)) {
          expandedAlunoIds.add(String(num))
          expandedAlunoIds.add(String(num).padStart(6, '0'))
        }
      })

      const searchIdsArray = Array.from(expandedAlunoIds)
      const vinculados = await fetchInChunks<any>(supabase, 'aluno_responsavel', 'aluno_id, responsavel_id', 'aluno_id', searchIdsArray)

      // Agrupar responsáveis por aluno, sempre incluindo o ID do próprio aluno (para logins virtuais)
      const mapResponsaveis = new Map<string, Set<string>>()
      
      alunosToProcess.forEach(a => {
        mapResponsaveis.set(a.id, new Set([a.id]))
      })

      if (vinculados && vinculados.length > 0) {
        vinculados.forEach(v => {
          if (v.aluno_id && v.responsavel_id) {
            const aid = String(v.aluno_id)
            const aidClean = aid.replace(/^0+/, '')
            const matchedAluno = alunosToProcess.find(a => 
              a.id === aid || 
              a.id.replace(/^0+/, '') === aidClean
            )
            const targetKey = matchedAluno ? matchedAluno.id : aid
            if (!mapResponsaveis.has(targetKey)) mapResponsaveis.set(targetKey, new Set([targetKey]))
            mapResponsaveis.get(targetKey)!.add(String(v.responsavel_id))
          }
        })
      }

      // Mapear responsáveis e alunos para Auth UUIDs (OneSignal external_id) e dados de contato
      const allRawIds = new Set<string>()
      mapResponsaveis.forEach(set => set.forEach(id => allRawIds.add(id)))
      const rawIdsArray = Array.from(allRawIds)

      if (rawIdsArray.length > 0) {
        try {
          const respEmails = new Set<string>()
          const [respRows, alunoRows] = await Promise.all([
            fetchInChunks<any>(supabase, 'responsaveis', 'id, auth_id, email, dados, telefone, celular', 'id', rawIdsArray),
            fetchInChunks<any>(supabase, 'alunos', 'id, email, dados', 'id', allAlunoIds),
          ])
          if (alunoRows && alunoRows.length > 0) {
            alunoRows.forEach((al: any) => {
              const aIdStr = String(al.id)
              const set = mapResponsaveis.get(aIdStr)
              if (!set) return
              const aAuthId = al.dados?.auth_id ? String(al.dados.auth_id) : (al.dados?.user_id ? String(al.dados.user_id) : '')
              const aEmail = (al.email || al.dados?.email || '').toLowerCase().trim()
              if (aAuthId) set.add(aAuthId)
              if (aEmail) {
                set.add(aEmail)
                respEmails.add(aEmail)
              }
            })
          }
          if (respRows && respRows.length > 0) {
            respRows.forEach((r: any) => {
              const rIdStr = String(r.id)
              const authId = r.auth_id ? String(r.auth_id) : (r.dados?.auth_id ? String(r.dados.auth_id) : (r.dados?.user_id ? String(r.dados.user_id) : ''))
              const rEmail = (r.email || '').toLowerCase().trim()
              if (rEmail) respEmails.add(rEmail)

              mapResponsaveis.forEach((set) => {
                if (set.has(rIdStr)) {
                  if (authId) set.add(authId)
                  if (rEmail) set.add(rEmail)
                }
              })
            })
          }

          const sysUsers = await getCachedSystemUsers()

          if (sysUsers && sysUsers.length > 0) {
            sysUsers.forEach((u: any) => {
              const rId = String(u.dados?.responsavel_id || u.dados?.responsavelId || '').trim()
              const aId = String(u.dados?.aluno_id || u.dados?.alunoId || '').trim()
              const uEmail = (u.email || '').toLowerCase().trim()
              
              mapResponsaveis.forEach((set, alunoIdKey) => {
                if (
                  (rId && set.has(rId)) ||
                  (uEmail && set.has(uEmail)) ||
                  (aId && (alunoIdKey === aId || alunoIdKey.replace(/^0+/, '') === aId.replace(/^0+/, '')))
                ) {
                  set.add(String(u.id))
                  if (u.auth_id) set.add(String(u.auth_id))
                  if (u.dados?.auth_id) set.add(String(u.dados.auth_id))
                }
              })
            })
          }

          // Se houver emails ou IDs de responsáveis, buscar via getAllAuthUsersCached para obter o Auth UUID do OneSignal
          if ((respEmails.size > 0 || rawIdsArray.length > 0)) {
            try {
              const allAuthUsers = await getAllAuthUsersCached()
              allAuthUsers.forEach((u: any) => {
                const mail = (u.email || '').toLowerCase().trim()
                const metaRespId = String(u.user_metadata?.responsavel_id || '').trim()
                const metaAlunoId = String(u.user_metadata?.aluno_id || '').trim()
                
                mapResponsaveis.forEach((set, alunoIdKey) => {
                  const isDirectMatch = 
                    (mail && set.has(mail)) ||
                    (metaRespId && set.has(metaRespId)) ||
                    (metaAlunoId && (alunoIdKey === metaAlunoId || alunoIdKey.replace(/^0+/, '') === metaAlunoId.replace(/^0+/, '')))

                  if (isDirectMatch) {
                    set.add(String(u.id))
                  }
                })
              })
            } catch (authListErr) {
              console.warn('[NotifHelper] Erro ao buscar auth.users para comunicados:', authListErr)
            }
          }
        } catch (sysErr) {
          console.warn('[NotifHelper] Erro ao mapear identificadores para comunicados:', sysErr)
        }
      }

      studentsResult = alunosToProcess.map(a => ({
        aluno_id: a.id,
        aluno_nome: a.nome,
        responsaveis_ids: Array.from(mapResponsaveis.get(a.id) || [])
      }))
    }

    // Para relatórios individuais de alunos (AD-COM-REL-STU- / tipoRelatorio individual),
    // o destinatário exclusivo são os responsáveis do aluno. Colaboradores e Administradores Institucionais
    // recebem apenas o comunicado consolidado da turma (AD-COM-REL-COLAB-), evitando enxurrada de notificações.
    if (isIndividualStudentReport) {
      return {
        students: studentsResult,
        directColaboradores: []
      }
    }

    // Mapear colaboradoresIds para incluir IDs de system_users, funcionarios e Auth UUIDs (OneSignal external_id)
    const finalColabIds = new Set<string>()
    colaboradoresIds.forEach(id => {
      const idAny = id as any
      const val = typeof idAny === 'object' && idAny !== null ? (idAny.id || idAny.colaboradorId || idAny.usuarioId || idAny.funcionarioId || idAny.user_id) : idAny;
      const clean = cleanEntityPrefix(val)
      if (clean && clean !== '[object Object]') finalColabIds.add(clean)
    })

    // Apenas colaboradores explicitamente marcados nos destinatários recebem a notificação push.
    // Administradores Master não são mais incluídos compulsoriamente se não tiverem sido marcados.

    if (finalColabIds.size > 0) {
      try {
        const [sysRes, funcRes] = await Promise.allSettled([
          getCachedSystemUsers(),
          getCachedFuncionarios(),
        ])

        const sysColabs = sysRes.status === 'fulfilled' && Array.isArray(sysRes.value)
          ? sysRes.value.filter((u: any) => !u.status || String(u.status).toLowerCase() !== 'inativo')
          : []
        const funcRows = funcRes.status === 'fulfilled' && Array.isArray(funcRes.value)
      ? funcRes.value.filter((f: any) => !f.status || String(f.status).trim().toLowerCase() !== 'inativo')
      : []

        const matchedEmails = new Set<string>()
        const matchedUserIds = new Set<string>()

        // 1. Mapear de funcionarios para user_id, auth_id, codigo e email
        funcRows.forEach((f: any) => {
          const fId = String(f.id).trim()
          const fCodigo = f.codigo ? String(f.codigo).trim() : ''
          const fUserId = String(f.dados?.auth_id || f.dados?.user_id || '').trim()
          const fEmail = (f.email || '').toLowerCase().trim()

          if (
            finalColabIds.has(fId) ||
            (fCodigo && finalColabIds.has(fCodigo)) ||
            (fUserId && finalColabIds.has(fUserId)) ||
            (fEmail && finalColabIds.has(fEmail))
          ) {
            finalColabIds.add(fId)
            if (fCodigo) finalColabIds.add(fCodigo)
            if (fUserId) {
              finalColabIds.add(fUserId)
              matchedUserIds.add(fUserId)
            }
            if (fEmail) {
              finalColabIds.add(fEmail)
              matchedEmails.add(fEmail)
            }
          }
        })

        // 2. Mapear de system_users para auth_id (UUID do OneSignal) e outros identificadores
        sysColabs.forEach((su: any) => {
          const suId = String(su.id).trim()
          const suAuthId = su.auth_id ? String(su.auth_id).trim() : ''
          const suEmail = (su.email || '').toLowerCase().trim()
          const dadosAuthId = su.dados?.auth_id ? String(su.dados.auth_id).trim() : ''
          const dadosColabId = su.dados?.colaborador_id ? String(su.dados.colaborador_id).trim() : ''

          const matches = 
            finalColabIds.has(suId) || 
            (suAuthId && finalColabIds.has(suAuthId)) || 
            (suEmail && finalColabIds.has(suEmail)) ||
            (dadosAuthId && finalColabIds.has(dadosAuthId)) ||
            (dadosColabId && finalColabIds.has(dadosColabId)) ||
            (suEmail && matchedEmails.has(suEmail)) ||
            (suId && matchedUserIds.has(suId)) ||
            (suAuthId && matchedUserIds.has(suAuthId))

          if (matches) {
            finalColabIds.add(suId)
            if (suAuthId) finalColabIds.add(suAuthId)
            if (dadosAuthId) finalColabIds.add(dadosAuthId)
            if (dadosColabId) finalColabIds.add(dadosColabId)
            if (suEmail) finalColabIds.add(suEmail)
          }
        })
      } catch (colabErr) {
        console.warn('[NotifHelper] Aviso ao expandir colaboradores via system_users e funcionarios:', colabErr)
      }
    }

    return {
      students: studentsResult,
      directColaboradores: Array.from(finalColabIds)
    }
  } catch (err: any) {
    console.error('[NotifHelper] Erro em getStudentTargetsForComunicados:', err.message)
    return { students: [], directColaboradores: [] }
  }
}

const relationshipCache = new Map<string, { allowed: boolean; expiresAt: number }>()
const RELATIONSHIP_CACHE_TTL_MS = 60_000

/**
 * Verifica se o usuário logado (authUserId) tem permissão de visualizar 
 * dados sensíveis de um aluno específico (alunoId).
 * Garante proteção contra IDOR (Insecure Direct Object Reference).
 */
export async function checkResponsavelRelationship(authUserId: string, alunoId: string, userEmail?: string): Promise<boolean> {
  if (!authUserId || !alunoId) return false;
  try {
    const cleanAlunoId = String(alunoId).replace(/^(a_|_ALU)/, '');
    const cleanAuthId = String(authUserId).replace(/^(a_|_ALU)/, '');
    
    // Se o próprio aluno estiver logado
    if (cleanAuthId === cleanAlunoId) return true;

    const cacheKey = `${cleanAuthId}:${cleanAlunoId}:${(userEmail || '').toLowerCase().trim()}`;
    const now = Date.now();
    const cached = relationshipCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.allowed;
    }

    const supabase = supabaseServer;
    
    // 1. Verifica na tabela aluno_responsavel por match direto de responsavel_id
    const orMatches = [`responsavel_id.eq.${cleanAuthId}`, `responsavel_id.eq.${authUserId}`];
    const { data, error } = await supabase
      .from('aluno_responsavel')
      .select('id')
      .eq('aluno_id', cleanAlunoId)
      .or(orMatches.join(','))
      .maybeSingle();
      
    if (!error && data) {
      if (relationshipCache.size > 1000) relationshipCache.clear();
      relationshipCache.set(cacheKey, { allowed: true, expiresAt: now + RELATIONSHIP_CACHE_TTL_MS });
      return true;
    }

    // 2 & 3. Se authUserId for um Auth UUID ou se temos email, buscar em paralelo em responsaveis e system_users
    const candidateRespIds = new Set<string>();
    const respOrConds: string[] = [];
    if (authUserId) {
      respOrConds.push(`auth_id.eq.${authUserId}`);
      respOrConds.push(`dados->>auth_id.eq.${authUserId}`);
      respOrConds.push(`dados->>user_id.eq.${authUserId}`);
    }
    if (userEmail) {
      const em = userEmail.toLowerCase().trim();
      respOrConds.push(`email.ilike.${em}`);
    }

    const sysConds: string[] = [];
    if (authUserId) {
      sysConds.push(`id.eq.${authUserId}`, `auth_id.eq.${authUserId}`);
    }
    if (userEmail) {
      sysConds.push(`email.ilike.${userEmail.toLowerCase().trim()}`);
    }

    const [respRes, sysRes] = await Promise.all([
      respOrConds.length > 0
        ? supabase.from('responsaveis').select('id, dados').or(respOrConds.join(',')).limit(10)
        : Promise.resolve({ data: null }),
      sysConds.length > 0
        ? supabase.from('system_users').select('id, dados').or(sysConds.join(',')).limit(5)
        : Promise.resolve({ data: null })
    ]);

    if (respRes.data && respRes.data.length > 0) {
      respRes.data.forEach((r: any) => {
        if (r.id) candidateRespIds.add(String(r.id));
      });
    }

    if (sysRes.data && sysRes.data.length > 0) {
      sysRes.data.forEach((s: any) => {
        const rId = s.dados?.responsavel_id || s.dados?.responsavelId;
        if (rId) candidateRespIds.add(String(rId));
      });
    }

    if (candidateRespIds.size > 0) {
      const respIdList = Array.from(candidateRespIds);
      const { data: linkMatch } = await supabase
        .from('aluno_responsavel')
        .select('id')
        .eq('aluno_id', cleanAlunoId)
        .in('responsavel_id', respIdList)
        .limit(1)
        .maybeSingle();

      if (linkMatch) {
        if (relationshipCache.size > 1000) relationshipCache.clear();
        relationshipCache.set(cacheKey, { allowed: true, expiresAt: now + RELATIONSHIP_CACHE_TTL_MS });
        return true;
      }
    }
    
    if (relationshipCache.size > 1000) relationshipCache.clear();
    relationshipCache.set(cacheKey, { allowed: false, expiresAt: now + 15_000 });
    return false;
  } catch (err) {
    console.error('[NotifHelper] Erro ao verificar vínculo de responsável:', err);
    return false;
  }
}
