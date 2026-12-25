import type { ADMomento } from '@/lib/agendaDigitalContext'
import {
  isAlunoCursandoTurma,
  getAlunoTurmaCursando,
  compareTurmasBySerie,
  resolveTurmaForGrupo,
} from '@/lib/studentTurmaUtils'

export interface ResolvedMomentoMember {
  id?: string
  name: string
  kind: 'aluno' | 'colaborador'
  role?: string
}

export interface ResolvedMomentoGroup {
  key?: string
  id?: string
  name: string
  kind?: 'turma' | 'grupo' | 'equipe' | 'colaboradores' | 'alunos'
  memberType?: 'aluno' | 'colaborador' | 'misto'
  students: string[]
  members?: ResolvedMomentoMember[]
}

type TargetHint = 'turma' | 'grupo' | 'sync' | 'any'

interface TargetToken {
  raw: string
  cleanId: string
  hint: TargetHint
}

function normStr(val: any): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function cleanGroupOrTurmaId(val: any): string {
  return String(val ?? '')
    .replace(/^(?:t_|g_|sync-)+/i, '')
    .trim()
}

function cleanAlunoId(val: any): string {
  return String(val ?? '')
    .replace(/^(a_|_ALU)/, '')
    .trim()
}

function cleanColabId(val: any): string {
  return String(val ?? '')
    .replace(/^f_?/, '')
    .trim()
    .toLowerCase()
}

function parseArrayField(raw: any): any[] {
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  return []
}

const GLOBAL_LABELS = ['toda a escola', 'todos', 'todas', 'todas as turmas', 'institucional']

const STAFF_GROUP_KEYWORDS = [
  'equipe escolar',
  'equipe pedagogica',
  'coordenacao',
  'direcao',
  'diretoria',
  'secretaria',
  'financeiro',
  'inspetor',
  'recepcao',
  'professores',
  'colaboradores',
  'funcionarios',
]

function isStaffGroupName(name: string): boolean {
  const n = normStr(name)
  if (!n) return false
  return STAFF_GROUP_KEYWORDS.some(k => n.includes(k))
}

function isGrupoEquipe(groupObj: any): boolean {
  if (!groupObj) return false
  const anoNorm = normStr(groupObj.ano ?? groupObj.dados?.ano)
  const catNorm = normStr(groupObj.categoria ?? groupObj.dados?.categoria)
  return Boolean(
    groupObj.isEquipeEscolar === true ||
      groupObj.isEquipeEscolar === 'true' ||
      groupObj.isEquipeEscolar === 1 ||
      groupObj.dados?.isEquipeEscolar === true ||
      groupObj.tipo === 'equipe' ||
      groupObj.dados?.tipo === 'equipe' ||
      anoNorm === 'equipe escolar' ||
      catNorm.includes('equipe')
  )
}

export function resolveMomentoRecipientGroups(
  post: ADMomento,
  turmas: any[] = [],
  chatGroups: any[] = [],
  alunos: any[] = [],
  colaboradores: any[] = [],
  equipes: any[] = []
): { isAllSchool: boolean; groups: ResolvedMomentoGroup[] } {
  const d = (post as any)?.dados || {}

  const rawTargets = Array.from(
    new Set(
      [
        ...(post.targetClasses || []),
        ...(d.targetClasses || []),
        ...((post as any).turmas || []),
        ...(d.turmas || []),
        ...(post.grupos || []),
        ...((post as any).targetGrupos || []),
        ...(d.grupos || []),
        ...(d.targetGrupos || []),
      ]
        .map(t => String(t || '').trim())
        .filter(Boolean)
    )
  )

  const rawTargetIdsInput = [
    ...(post.targetClassesIds || []),
    ...((post as any).turmasIds || []),
    ...(d.targetClassesIds || []),
    ...(d.turmasIds || []),
    ...((post as any).gruposIds || []),
    ...(d.gruposIds || []),
  ]
    .map(id => String(id || '').trim())
    .filter(Boolean)

  // Deduplicate ID tokens while preserving type hints (t_ vs g_ vs sync-)
  const tokenByKey = new Map<string, TargetToken>()
  const specificHintCleanIds = new Set<string>()
  rawTargetIdsInput.forEach(raw => {
    const hint: TargetHint = /^t_/i.test(raw)
      ? 'turma'
      : /^g_/i.test(raw)
        ? 'grupo'
        : /^sync-/i.test(raw)
          ? 'sync'
          : 'any'
    const cleanId = cleanGroupOrTurmaId(raw)
    if (!cleanId) return
    if (hint !== 'any') specificHintCleanIds.add(normStr(cleanId))
    const key = `${hint}:${normStr(cleanId)}`
    if (!tokenByKey.has(key)) {
      tokenByKey.set(key, { raw, cleanId, hint })
    }
  })

  const uniqueTargetTokens = Array.from(tokenByKey.values()).filter(tok => {
    if (tok.hint === 'any' && specificHintCleanIds.has(normStr(tok.cleanId))) {
      return false
    }
    return true
  })

  const rawAlunosIds: string[] = Array.from(
    new Set(
      [
        ...(post.alunosIds || []),
        ...((post as any).targetStudents || []),
        ...(d.alunosIds || []),
        ...(d.targetStudents || []),
      ]
        .map((id: any) => String(id ?? '').trim())
        .filter(Boolean)
    )
  )

  const rawAlunosNomes: string[] = [
    ...(post.alunosNomes || []),
    ...(d.alunosNomes || []),
  ].map((n: any) => String(n || '').trim())

  const rawFuncionariosIds: string[] = Array.from(
    new Set(
      [
        ...(post.funcionariosIds || []),
        ...((post as any).colaboradoresIds || []),
        ...(d.funcionariosIds || []),
        ...(d.colaboradoresIds || []),
      ]
        .map((id: any) => String(id ?? '').trim())
        .filter(Boolean)
    )
  )

  const isExplicitGlobal =
    rawTargets.some(t => {
      const tl = t.toLowerCase()
      return GLOBAL_LABELS.includes(tl) || /^todos:\d{4}$/.test(tl)
    }) ||
    (post as any).destino === 'todos' ||
    d.destino === 'todos'

  const specificTargets = rawTargets.filter(t => {
    const tl = t.toLowerCase()
    return !GLOBAL_LABELS.includes(tl) && !/^todos:\d{4}$/.test(tl)
  })

  const hasAlunos = rawAlunosIds.length > 0
  const hasFuncionarios = rawFuncionariosIds.length > 0
  const hasTargetTokens = uniqueTargetTokens.length > 0
  const isAllSchool =
    isExplicitGlobal || (!hasAlunos && !hasFuncionarios && !hasTargetTokens && specificTargets.length === 0)

  if (isAllSchool) {
    return { isAllSchool: true, groups: [] }
  }

  // Fast student map
  const alunosById = new Map<string, any>()
  ;(alunos || []).forEach(a => {
    if (!a || a.id == null) return
    const clean = cleanAlunoId(a.id)
    if (clean) alunosById.set(clean, a)
    alunosById.set(String(a.id).trim(), a)
  })

  // Fast collaborator map
  const colaboradoresById = new Map<string, any>()
  const colaboradoresByName = new Map<string, any>()
  ;(colaboradores || []).forEach(c => {
    if (!c) return
    const candidates = [c.id, c.usuarioId, c.colaborador_id, c.auth_id, c.uid_legacy, c.email, c.dados?.auth_id, c.dados?.uid_legacy]
    candidates.forEach(cand => {
      if (cand == null) return
      const clean = cleanColabId(cand)
      if (clean && !colaboradoresById.has(clean)) colaboradoresById.set(clean, c)
    })
    const cNome = normStr(c.nome || c.name || c.dados?.nome)
    if (cNome && !colaboradoresByName.has(cNome)) {
      colaboradoresByName.set(cNome, c)
    }
  })

  const resolveColabFromEntry = (entry: any): { cleanId: string; name: string; role?: string } | null => {
    if (!entry) return null
    if (typeof entry === 'object') {
      const idRaw = entry.id ?? entry.usuarioId ?? entry.colaborador_id ?? entry.email ?? ''
      const cleanId = cleanColabId(idRaw)
      const obj = (cleanId ? colaboradoresById.get(cleanId) : null) || (entry.nome ? colaboradoresByName.get(normStr(entry.nome)) : null)
      const name = String(obj?.nome || obj?.name || entry.nome || entry.name || '').trim()
      if (!name) return null
      const role = String(obj?.cargo || obj?.perfil || entry.funcao || entry.cargo || '').trim() || undefined
      return { cleanId: cleanId || normStr(name), name, role }
    }
    const cleanId = cleanColabId(entry)
    if (!cleanId) return null
    const obj = colaboradoresById.get(cleanId)
    const name = String(obj?.nome || obj?.name || obj?.dados?.nome || '').trim()
    if (!name) return null
    const role = String(obj?.cargo || obj?.perfil || obj?.dados?.cargo || obj?.dados?.perfil || '').trim() || undefined
    return { cleanId, name, role }
  }

  const coveredColabIds = new Set<string>()
  const collectColabIdsFromList = (rawList: any) => {
    parseArrayField(rawList).forEach(entry => {
      const rawId = typeof entry === 'object' ? (entry.id ?? entry.usuarioId ?? entry.colaborador_id ?? '') : entry
      const clean = cleanColabId(rawId)
      if (clean) coveredColabIds.add(clean)
      if (typeof entry === 'object' && (entry.nome || entry.name)) {
        const byName = colaboradoresByName.get(normStr(entry.nome || entry.name))
        if (byName?.id != null) coveredColabIds.add(cleanColabId(byName.id))
      }
    })
  }

  const resolveStudentsAndColabsOfTarget = (
    targetNameOrId: string,
    hint: TargetHint = 'any',
    fallbackName?: string
  ): {
    key: string
    id?: string
    displayName: string
    kind: 'turma' | 'grupo' | 'equipe'
    matched: boolean
    students: { id: string; nome: string }[]
    colabs: { id: string; nome: string; role?: string }[]
  } => {
    const tNorm = normStr(targetNameOrId)
    const cleanTargetId = normStr(cleanGroupOrTurmaId(targetNameOrId))

    let matchedTurma: any = null
    let matchedGroup: any = null
    let matchedEquipe: any = null

    const findTurmaById = () =>
      (turmas || []).find((t: any) => {
        const erpId = normStr(t.id)
        const erpCod = normStr(t.codigo)
        return (erpId && erpId === cleanTargetId) || (erpCod && erpCod === cleanTargetId)
      }) || null

    const findTurmaByName = () =>
      (turmas || []).find((t: any) => {
        const erpNome = normStr(t.nome)
        return Boolean(erpNome && erpNome === tNorm)
      }) || null

    const findSyncedGroupForTurma = (t: any) => {
      if (!t) return null
      const tIdNorm = normStr(t.id)
      const tAno = String(t.ano ?? t.anoLetivo ?? t.dados?.anoLetivo ?? '').trim()
      return (
        (chatGroups || []).find((g: any) => {
          const gSync = normStr(g.syncId || g.dados?.syncId || '').replace(/^sync-/, '')
          const gId = normStr(g.id)
          return (gSync && gSync === tIdNorm) || gId === `sync-${tIdNorm}`
        }) ||
        (chatGroups || []).find((g: any) => {
          if (isGrupoEquipe(g)) return false
          const gNome = normStr(g.nome || g.dados?.nome)
          const gAno = String(g.ano ?? g.dados?.ano ?? '').trim()
          return Boolean(gNome && gNome === normStr(t.nome) && (!tAno || !gAno || tAno === gAno))
        }) ||
        null
      )
    }

    const findGroupById = () =>
      (chatGroups || []).find((g: any) => {
        const gId = normStr(g.id)
        const gSync = normStr(g.syncId || g.dados?.syncId)
        return (
          (gId && (gId === tNorm || gId === cleanTargetId || gId === `sync-${cleanTargetId}`)) ||
          (gSync && (gSync === tNorm || gSync === `sync-${cleanTargetId}`))
        )
      }) || null

    const findGroupByName = () =>
      (chatGroups || []).find((g: any) => {
        const gNome = normStr(g.nome || g.dados?.nome)
        return Boolean(gNome && gNome === tNorm)
      }) || null

    const findEquipeById = () =>
      (equipes || []).find((e: any) => {
        const eId = normStr(e.id)
        return Boolean(eId && (eId === tNorm || eId === cleanTargetId))
      }) || null

    const findEquipeByName = () =>
      (equipes || []).find((e: any) => {
        const eNome = normStr(e.nome || e.dados?.nome)
        return Boolean(eNome && eNome === tNorm)
      }) || null

    if (hint === 'turma') {
      matchedTurma = findTurmaById() || findTurmaByName()
      matchedGroup = matchedTurma ? findSyncedGroupForTurma(matchedTurma) : null
      if (!matchedTurma && !matchedGroup) {
        matchedGroup = findGroupById() || findGroupByName()
        if (matchedGroup) matchedTurma = resolveTurmaForGrupo(matchedGroup, turmas)
      }
    } else if (hint === 'grupo') {
      matchedGroup = findGroupById()
      matchedEquipe = !matchedGroup ? findEquipeById() : null
      if (!matchedGroup && !matchedEquipe) {
        matchedGroup = findGroupByName()
        matchedEquipe = !matchedGroup ? findEquipeByName() : null
      }
      if (matchedGroup && !isGrupoEquipe(matchedGroup)) {
        matchedTurma = resolveTurmaForGrupo(matchedGroup, turmas)
      }
    } else {
      matchedGroup = findGroupById()
      matchedEquipe = !matchedGroup ? findEquipeById() : null
      matchedTurma =
        findTurmaById() ||
        (matchedGroup && !isGrupoEquipe(matchedGroup) ? resolveTurmaForGrupo(matchedGroup, turmas) : null) ||
        findTurmaByName()
      if (!matchedGroup && !matchedEquipe) {
        matchedGroup = (matchedTurma ? findSyncedGroupForTurma(matchedTurma) : null) || findGroupByName()
      }
      if (!matchedGroup && !matchedTurma && !matchedEquipe) {
        matchedEquipe = findEquipeByName()
      }
    }

    const matched = Boolean(matchedTurma || matchedGroup || matchedEquipe)
    const isNumericOrIdTarget = matched && cleanTargetId !== ''

    // Collect collaborator IDs belonging to this turma/group/equipe so we don't duplicate them later
    if (matchedTurma) {
      if (matchedTurma.professorId) coveredColabIds.add(cleanColabId(matchedTurma.professorId))
      if (matchedTurma.professor_id) coveredColabIds.add(cleanColabId(matchedTurma.professor_id))
      if (matchedTurma.dados?.professorId) coveredColabIds.add(cleanColabId(matchedTurma.dados.professorId))
      if (matchedTurma.dados?.professor_id) coveredColabIds.add(cleanColabId(matchedTurma.dados.professor_id))
      const profName = normStr(matchedTurma.professor || matchedTurma.dados?.professor)
      if (profName && colaboradoresByName.has(profName)) {
        coveredColabIds.add(cleanColabId(colaboradoresByName.get(profName).id))
      }
      const discs = matchedTurma.disciplinas || matchedTurma.dados?.disciplinas || []
      if (Array.isArray(discs)) {
        discs.forEach((disc: any) => {
          const pid = disc?.professorId || disc?.professor_id || disc?.funcionarioId
          if (pid) coveredColabIds.add(cleanColabId(pid))
          const pnome = normStr(disc?.professorNome || disc?.professor_nome || disc?.professor)
          if (pnome && colaboradoresByName.has(pnome)) {
            coveredColabIds.add(cleanColabId(colaboradoresByName.get(pnome).id))
          }
        })
      }
    }
    if (matchedGroup) {
      collectColabIdsFromList(matchedGroup.colaboradoresIds || matchedGroup.dados?.colaboradoresIds)
      collectColabIdsFromList(matchedGroup.membrosIds || matchedGroup.dados?.membrosIds)
      collectColabIdsFromList(matchedGroup.colaboradores || matchedGroup.dados?.colaboradores)
    }
    if (matchedEquipe) {
      collectColabIdsFromList(matchedEquipe.membrosIds || matchedEquipe.dados?.membrosIds)
      collectColabIdsFromList(matchedEquipe.colaboradoresIds || matchedEquipe.dados?.colaboradoresIds)
    }

    const displayName = (() => {
      const base =
        matchedGroup?.nome ||
        matchedGroup?.dados?.nome ||
        matchedEquipe?.nome ||
        matchedEquipe?.dados?.nome ||
        matchedTurma?.nome ||
        fallbackName ||
        targetNameOrId
      const tAno = matchedTurma?.ano ?? matchedGroup?.ano ?? matchedGroup?.dados?.ano
      if (
        tAno &&
        matchedTurma &&
        turmas.filter((tx: any) => normStr(tx.nome) === normStr(matchedTurma.nome)).length > 1
      ) {
        return `${base} (${tAno})`
      }
      if (
        tAno &&
        !matchedTurma &&
        matchedGroup &&
        String(tAno).toLowerCase() !== 'equipe escolar' &&
        chatGroups.filter((gx: any) => normStr(gx.nome || gx.dados?.nome) === normStr(base)).length > 1
      ) {
        return `${base} (${tAno})`
      }
      return String(base || '').trim() || 'Turma Selecionada'
    })()

    // Resolve students
    const groupMemberIds = new Set<string>()
    if (matchedGroup) {
      parseArrayField(matchedGroup.alunosIds || matchedGroup.dados?.alunosIds).forEach((id: any) => {
        const clean = cleanAlunoId(id)
        if (clean) groupMemberIds.add(clean)
      })
    }

    const studentMap = new Map<string, { id: string; nome: string }>()
    groupMemberIds.forEach(cleanId => {
      const aObj = alunosById.get(cleanId)
      if (aObj && aObj.nome) {
        studentMap.set(cleanId, { id: cleanId, nome: String(aObj.nome).trim() })
      }
    })

    if (!matchedEquipe && !(matchedGroup && isGrupoEquipe(matchedGroup))) {
      ;(alunos || []).forEach((a: any) => {
        if (!a || !a.nome) return
        const cleanAId = cleanAlunoId(a.id)
        if (studentMap.has(cleanAId)) return

        if (matchedTurma && isAlunoCursandoTurma(a, matchedTurma, matchedTurma.ano, turmas)) {
          studentMap.set(cleanAId, { id: cleanAId, nome: String(a.nome).trim() })
          return
        }
        if (!matchedTurma && matchedGroup && isAlunoCursandoTurma(a, matchedGroup, matchedGroup.ano, turmas)) {
          studentMap.set(cleanAId, { id: cleanAId, nome: String(a.nome).trim() })
          return
        }
        if (!matchedTurma && !matchedGroup && isAlunoCursandoTurma(a, targetNameOrId, undefined, turmas)) {
          studentMap.set(cleanAId, { id: cleanAId, nome: String(a.nome).trim() })
          return
        }

        if (!isNumericOrIdTarget) {
          const directTurma = normStr(a.turma)
          const directTurmaNome = normStr(a.turma_nome || a.dados?.turma_nome)
          if ((directTurma && directTurma === tNorm) || (directTurmaNome && directTurmaNome === tNorm)) {
            studentMap.set(cleanAId, { id: cleanAId, nome: String(a.nome).trim() })
          }
        }
      })
    }

    const sortedStudents = Array.from(studentMap.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))

    // Resolve collaborator members for equipe/manual groups
    const colabMap = new Map<string, { id: string; nome: string; role?: string }>()
    const rawGroupColabs = [
      ...parseArrayField(matchedEquipe?.membrosIds || matchedEquipe?.dados?.membrosIds),
      ...parseArrayField(matchedEquipe?.colaboradoresIds || matchedEquipe?.dados?.colaboradoresIds),
      ...parseArrayField(matchedGroup?.colaboradoresIds || matchedGroup?.dados?.colaboradoresIds),
      ...parseArrayField(matchedGroup?.membrosIds || matchedGroup?.dados?.membrosIds),
      ...parseArrayField(matchedGroup?.colaboradores || matchedGroup?.dados?.colaboradores),
    ]
    rawGroupColabs.forEach(entry => {
      const resolved = resolveColabFromEntry(entry)
      if (resolved) {
        colabMap.set(resolved.cleanId, { id: resolved.cleanId, nome: resolved.name, role: resolved.role })
      }
    })
    const sortedColabs = Array.from(colabMap.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))

    const isEquipeTarget = Boolean(
      matchedEquipe ||
        (matchedGroup && isGrupoEquipe(matchedGroup)) ||
        (!matchedTurma && isStaffGroupName(displayName) && sortedStudents.length === 0) ||
        (!matchedTurma && sortedStudents.length === 0 && sortedColabs.length > 0)
    )

    const kind: 'turma' | 'grupo' | 'equipe' = isEquipeTarget
      ? 'equipe'
      : matchedTurma
        ? 'turma'
        : 'grupo'

    const resolvedId = String(matchedTurma?.id ?? matchedEquipe?.id ?? matchedGroup?.id ?? cleanTargetId ?? displayName)
    const key = `${kind}:${normStr(displayName)}:${normStr(resolvedId)}`

    return {
      key,
      id: resolvedId,
      displayName,
      kind,
      matched,
      students: sortedStudents,
      colabs: sortedColabs,
    }
  }

  interface InternalGroupAccumulator {
    key: string
    id?: string
    name: string
    kind: 'turma' | 'grupo' | 'equipe' | 'colaboradores' | 'alunos'
    memberType: 'aluno' | 'colaborador' | 'misto'
    studentNames: Set<string>
    membersMap: Map<string, ResolvedMomentoMember>
  }

  const groupsMap = new Map<string, InternalGroupAccumulator>()

  const getOrCreateGroup = (
    name: string,
    opts?: {
      key?: string
      id?: string
      kind?: InternalGroupAccumulator['kind']
      memberType?: InternalGroupAccumulator['memberType']
    }
  ): InternalGroupAccumulator => {
    const cleanGroup = String(name || '').trim() || 'Turma Selecionada'
    const mapKey = opts?.key || `${opts?.kind || 'turma'}:${normStr(cleanGroup)}`
    let existing = groupsMap.get(mapKey)
    if (!existing) {
      // Also merge if another entry has exact same displayName and same kind
      for (const acc of groupsMap.values()) {
        if (normStr(acc.name) === normStr(cleanGroup) && (!opts?.kind || acc.kind === opts.kind)) {
          existing = acc
          break
        }
      }
    }
    if (!existing) {
      existing = {
        key: mapKey,
        id: opts?.id,
        name: cleanGroup,
        kind: opts?.kind || 'turma',
        memberType: opts?.memberType || (opts?.kind === 'equipe' || opts?.kind === 'colaboradores' ? 'colaborador' : 'aluno'),
        studentNames: new Set<string>(),
        membersMap: new Map<string, ResolvedMomentoMember>(),
      }
      groupsMap.set(mapKey, existing)
    }
    return existing
  }

  const addMemberToGroup = (
    group: InternalGroupAccumulator,
    member: ResolvedMomentoMember
  ) => {
    if (!member.name) return
    group.studentNames.add(member.name)
    const mKey = `${member.kind}:${member.id || normStr(member.name)}`
    if (!group.membersMap.has(mKey)) {
      group.membersMap.set(mKey, member)
    }
  }

  const targetAlunoIdSet = new Set(rawAlunosIds.map(id => cleanAlunoId(id)))
  const coveredStudentIds = new Set<string>()
  const resolvedGroupNamesSet = new Set<string>()

  // 1. Process explicit turmas / grupos IDs first (preserving type hints)
  if (uniqueTargetTokens.length > 0) {
    const usedFallbackIndices = new Set<number>()
    uniqueTargetTokens.forEach((tok, idx) => {
      const positionalFallback =
        uniqueTargetTokens.length === specificTargets.length ? specificTargets[idx] : undefined
      const resolved = resolveStudentsAndColabsOfTarget(tok.raw, tok.hint, positionalFallback)

      // If ID failed to match any loaded entity and positional fallback wasn't available, try matching unclaimed specificTarget
      let finalDisplayName = resolved.displayName
      if (!resolved.matched && !positionalFallback) {
        const unclaimedIdx = specificTargets.findIndex(
          (st, sIdx) => !usedFallbackIndices.has(sIdx) && !resolvedGroupNamesSet.has(normStr(st))
        )
        if (unclaimedIdx !== -1) {
          usedFallbackIndices.add(unclaimedIdx)
          finalDisplayName = specificTargets[unclaimedIdx]
        }
      } else if (positionalFallback) {
        usedFallbackIndices.add(idx)
      }

      resolvedGroupNamesSet.add(normStr(finalDisplayName))
      const acc = getOrCreateGroup(finalDisplayName, {
        key: resolved.key,
        id: resolved.id,
        kind: resolved.kind,
        memberType: resolved.kind === 'equipe' ? 'colaborador' : 'aluno',
      })

      if (resolved.kind === 'equipe') {
        resolved.colabs.forEach(c => {
          addMemberToGroup(acc, { id: c.id, name: c.nome, kind: 'colaborador', role: c.role })
        })
      } else if (hasAlunos) {
        const matchingTargeted = resolved.students.filter(s => targetAlunoIdSet.has(s.id))
        if (matchingTargeted.length > 0) {
          matchingTargeted.forEach(s => {
            addMemberToGroup(acc, { id: s.id, name: s.nome, kind: 'aluno' })
            coveredStudentIds.add(s.id)
          })
        } else {
          resolved.students.forEach(s => addMemberToGroup(acc, { id: s.id, name: s.nome, kind: 'aluno' }))
        }
      } else {
        resolved.students.forEach(s => addMemberToGroup(acc, { id: s.id, name: s.nome, kind: 'aluno' }))
      }
    })
  }

  // 1b. Process any specificTargets (names) not already covered by IDs (legacy posts or mixed string+ID targets)
  specificTargets.forEach(targetName => {
    if (resolvedGroupNamesSet.has(normStr(targetName))) return
    const resolved = resolveStudentsAndColabsOfTarget(targetName, 'any', targetName)
    if (resolvedGroupNamesSet.has(normStr(resolved.displayName))) return
    // If uniqueTargetTokens matched the same underlying group under a slightly different name (e.g. with year suffix), check map keys
    const alreadyExists = Array.from(groupsMap.values()).some(
      g => normStr(g.name) === normStr(resolved.displayName) || (resolved.id && g.id && normStr(g.id) === normStr(resolved.id) && g.kind === resolved.kind)
    )
    if (alreadyExists) return

    resolvedGroupNamesSet.add(normStr(resolved.displayName))
    resolvedGroupNamesSet.add(normStr(targetName))
    const acc = getOrCreateGroup(resolved.displayName, {
      key: resolved.key,
      id: resolved.id,
      kind: resolved.kind,
      memberType: resolved.kind === 'equipe' ? 'colaborador' : 'aluno',
    })

    if (resolved.kind === 'equipe') {
      resolved.colabs.forEach(c => {
        addMemberToGroup(acc, { id: c.id, name: c.nome, kind: 'colaborador', role: c.role })
      })
    } else if (hasAlunos) {
      const matchingTargeted = resolved.students.filter(s => targetAlunoIdSet.has(s.id))
      if (matchingTargeted.length > 0) {
        matchingTargeted.forEach(s => {
          addMemberToGroup(acc, { id: s.id, name: s.nome, kind: 'aluno' })
          coveredStudentIds.add(s.id)
        })
      } else {
        resolved.students.forEach(s => addMemberToGroup(acc, { id: s.id, name: s.nome, kind: 'aluno' }))
      }
    } else {
      resolved.students.forEach(s => addMemberToGroup(acc, { id: s.id, name: s.nome, kind: 'aluno' }))
    }
  })

  // 2. Process remaining alunosIds not covered by explicit targetClasses
  if (hasAlunos) {
    const remaining = rawAlunosIds
      .map((rawId, idx) => {
        const cleanId = cleanAlunoId(rawId)
        const alunoObj = alunosById.get(cleanId)
        const fallbackName = rawAlunosNomes[idx] || alunoObj?.nome || ''
        return {
          cleanId,
          aluno: alunoObj,
          name: String(alunoObj?.nome || fallbackName || `Aluno (${cleanId})`).trim(),
        }
      })
      .filter(item => !coveredStudentIds.has(item.cleanId))

    if (remaining.length > 0) {
      const resolvePrimaryTurmaForStudent = (alunoObj: any, cleanId: string): string => {
        if (alunoObj) {
          const regularTurmas = (turmas || []).filter((t: any) => {
            const n = normStr(t.nome)
            return !n.includes('integral') && !n.includes('intermediario')
          })
          const matchedRegular = regularTurmas.find((t: any) =>
            isAlunoCursandoTurma(alunoObj, t, t.ano, turmas)
          )
          if (matchedRegular?.nome) return matchedRegular.nome

          const matchedAnyTurma = (turmas || []).find((t: any) =>
            isAlunoCursandoTurma(alunoObj, t, t.ano, turmas)
          )
          if (matchedAnyTurma?.nome) return matchedAnyTurma.nome

          const cursandoRef = getAlunoTurmaCursando(alunoObj)
          if (cursandoRef) {
            const cNorm = normStr(cursandoRef)
            const foundT = (turmas || []).find(
              (t: any) =>
                normStr(t.id) === cNorm || normStr(t.codigo) === cNorm || normStr(t.nome) === cNorm
            )
            if (foundT?.nome) return foundT.nome
            const foundG = (chatGroups || []).find(
              (g: any) => normStr(g.id) === cNorm || normStr(g.nome) === cNorm
            )
            if (foundG?.nome) return foundG.nome
            return cursandoRef
          }

          const directNome = alunoObj.turma_nome || alunoObj.dados?.turma_nome
          if (directNome) return String(directNome).trim()
        }

        const matchedChatGroup = (chatGroups || []).find((g: any) => {
          const aIds = parseArrayField(g.alunosIds || g.dados?.alunosIds)
          return aIds.some((id: any) => cleanAlunoId(id) === cleanId)
        })
        if (matchedChatGroup?.nome) return matchedChatGroup.nome

        return 'Alunos Selecionados'
      }

      const studentTurmaPairs = remaining.map(item => ({
        ...item,
        turmaName: resolvePrimaryTurmaForStudent(item.aluno, item.cleanId),
      }))

      const distinctPrimaryTurmas = new Set(studentTurmaPairs.map(p => p.turmaName))

      let sharedSpecialGroupName: string | null = null
      if (distinctPrimaryTurmas.size > 1 && remaining.length >= 2) {
        const specialCandidates = [
          ...(chatGroups || []).filter((g: any) => {
            if (isGrupoEquipe(g)) return false
            const n = normStr(g.nome || g.dados?.nome)
            return n.includes('integral') || n.includes('intermediario') || !String(g.syncId || g.id).startsWith('sync-')
          }),
          ...(turmas || []).filter((t: any) => {
            const n = normStr(t.nome)
            return n.includes('integral') || n.includes('intermediario')
          }),
        ]

        for (const cand of specialCandidates) {
          const candName = cand.nome || cand.dados?.nome
          if (!candName) continue
          const { students: candStudents } = resolveStudentsAndColabsOfTarget(candName, 'any', candName)
          const candIdSet = new Set(candStudents.map(s => s.id))
          if (candIdSet.size > 0 && remaining.every(r => candIdSet.has(r.cleanId))) {
            sharedSpecialGroupName = candName
            break
          }
        }
      }

      studentTurmaPairs.forEach(p => {
        const gName = sharedSpecialGroupName || p.turmaName
        const isGeneric = gName === 'Alunos Selecionados'
        const acc = getOrCreateGroup(gName, {
          kind: isGeneric ? 'alunos' : 'turma',
          memberType: 'aluno',
        })
        addMemberToGroup(acc, { id: p.cleanId, name: p.name, kind: 'aluno' })
      })
    }
  }

  // 3. Process directly targeted funcionariosIds not already covered by selected turmas/equipes
  if (hasFuncionarios) {
    const uncoveredColabs: ResolvedMomentoMember[] = []
    const seenColabKeys = new Set<string>()
    rawFuncionariosIds.forEach(rawF => {
      const cleanF = cleanColabId(rawF)
      if (!cleanF || coveredColabIds.has(cleanF) || seenColabKeys.has(cleanF)) return
      seenColabKeys.add(cleanF)
      const resolved = resolveColabFromEntry(rawF)
      if (resolved) {
        uncoveredColabs.push({
          id: resolved.cleanId,
          name: resolved.name,
          kind: 'colaborador',
          role: resolved.role,
        })
      } else {
        uncoveredColabs.push({
          id: cleanF,
          name: `Colaborador (${cleanF})`,
          kind: 'colaborador',
        })
      }
    })

    if (uncoveredColabs.length > 0) {
      const acc = getOrCreateGroup('Colaboradores Selecionados', {
        key: 'colaboradores_selecionados',
        kind: 'colaboradores',
        memberType: 'colaborador',
      })
      uncoveredColabs
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
        .forEach(c => addMemberToGroup(acc, c))
    }
  }

  const groups: ResolvedMomentoGroup[] = Array.from(groupsMap.values())
    .map(acc => {
      const members = Array.from(acc.membersMap.values()).sort((a, b) =>
        a.name.localeCompare(b.name, 'pt-BR')
      )
      return {
        key: acc.key,
        id: acc.id,
        name: acc.name,
        kind: acc.kind,
        memberType: acc.memberType,
        students: Array.from(acc.studentNames).sort((a, b) => a.localeCompare(b, 'pt-BR')),
        members,
      }
    })
    .sort((a, b) => {
      const weight = (g: ResolvedMomentoGroup) =>
        g.kind === 'colaboradores' ? 3 : g.kind === 'equipe' ? 2 : 1
      const wA = weight(a)
      const wB = weight(b)
      if (wA !== wB) return wA - wB
      if (wA === 1) return compareTurmasBySerie({ nome: a.name }, { nome: b.name })
      return a.name.localeCompare(b.name, 'pt-BR')
    })

  return { isAllSchool: false, groups }
}

export function formatMomentoTargetLabel(
  isAllSchool: boolean,
  groups: ResolvedMomentoGroup[]
): string {
  if (isAllSchool) return 'Toda a Escola'
  if (groups.length === 0) return 'Destinatários Selecionados'
  if (groups.length === 1) {
    const only = groups[0]
    if (only.kind === 'colaboradores') {
      if (only.students.length === 1) return only.students[0]
      if (only.students.length > 1) return `${only.students.length} Colaboradores`
    }
    return only.name
  }

  const byPrefix: Record<string, string[]> = {}
  groups.forEach(g => {
    const prefix = g.name.split(' - ')[0]?.trim() || g.name
    if (!byPrefix[prefix]) byPrefix[prefix] = []
    byPrefix[prefix].push(g.name)
  })

  const entries = Object.entries(byPrefix)
  if (entries.length > 2) {
    const allStaff = groups.every(g => g.kind === 'equipe' || g.kind === 'colaboradores')
    return allStaff ? `${groups.length} Equipes/Grupos` : `${groups.length} Turmas/Grupos`
  }
  return entries
    .map(([prefix, list]) => (list.length > 1 ? `${prefix} (${list.length})` : list[0]))
    .join(', ')
}

export function formatFamilyMomentoTargetLabel(
  post: ADMomento,
  aluno: any,
  turmas: any[] = [],
  grupos: any[] = []
): string {
  const d = (post as any)?.dados || {}
  const rawTargets = Array.from(
    new Set(
      [
        ...(post.targetClasses || []),
        ...(d.targetClasses || []),
        ...((post as any).turmas || []),
        ...(d.turmas || []),
        ...(post.grupos || []),
        ...((post as any).targetGrupos || []),
        ...(d.grupos || []),
        ...(d.targetGrupos || []),
      ]
        .map(t => String(t || '').trim())
        .filter(Boolean)
    )
  )

  const isGlobal =
    rawTargets.some(t => {
      const tl = t.toLowerCase()
      return GLOBAL_LABELS.includes(tl) || /^todos:\d{4}$/.test(tl)
    }) ||
    (post as any).destino === 'todos' ||
    d.destino === 'todos'

  if (isGlobal) return 'Toda a Escola'

  const rawTargetIds = Array.from(
    new Set(
      [
        ...(post.targetClassesIds || []),
        ...((post as any).turmasIds || []),
        ...(d.targetClassesIds || []),
        ...(d.turmasIds || []),
        ...((post as any).gruposIds || []),
        ...(d.gruposIds || []),
      ]
        .map(id => cleanGroupOrTurmaId(id))
        .filter(Boolean)
    )
  )

  const rawAlunosIds = Array.from(
    new Set(
      [
        ...(post.alunosIds || []),
        ...((post as any).targetStudents || []),
        ...(d.alunosIds || []),
        ...(d.targetStudents || []),
      ]
        .map(id => cleanAlunoId(id))
        .filter(Boolean)
    )
  )

  const studentCleanId = cleanAlunoId(aluno?.id)
  const studentTurmaIds = new Set<string>()
  const studentTurmaNames = new Set<string>()

  if (aluno) {
    if (aluno.turma) studentTurmaIds.add(cleanGroupOrTurmaId(aluno.turma))
    if (aluno.turma_nome) studentTurmaNames.add(normStr(aluno.turma_nome))
    ;(turmas || []).forEach((t: any) => {
      if (isAlunoCursandoTurma(aluno, t, t.ano, turmas)) {
        if (t.id != null) studentTurmaIds.add(cleanGroupOrTurmaId(t.id))
        if (t.codigo) studentTurmaIds.add(cleanGroupOrTurmaId(t.codigo))
        if (t.nome) studentTurmaNames.add(normStr(t.nome))
      }
    })
    ;(grupos || []).forEach((g: any) => {
      const gMembers = parseArrayField(g.alunosIds || g.dados?.alunosIds).map(cleanAlunoId)
      const gTurmaRef = resolveTurmaForGrupo(g, turmas)
      const isCursando = gTurmaRef ? isAlunoCursandoTurma(aluno, gTurmaRef, g.ano || g.dados?.ano || gTurmaRef.ano, turmas) : false
      if ((studentCleanId && gMembers.includes(studentCleanId)) || isCursando) {
        if (g.id != null) studentTurmaIds.add(cleanGroupOrTurmaId(g.id))
        if (g.syncId || g.dados?.syncId) studentTurmaIds.add(cleanGroupOrTurmaId(g.syncId || g.dados?.syncId))
        const gNome = g.nome || g.dados?.nome
        if (gNome) studentTurmaNames.add(normStr(gNome))
      }
    })
  }

  const resolveDisplayName = (tokOrName: string): string | null => {
    const clean = cleanGroupOrTurmaId(tokOrName)
    const n = normStr(tokOrName)
    const t = (turmas || []).find(
      (x: any) =>
        normStr(x.id) === normStr(clean) ||
        (x.codigo && normStr(x.codigo) === normStr(clean)) ||
        normStr(x.nome) === n
    )
    if (t?.nome) return String(t.nome).trim()
    const g = (grupos || []).find(
      (x: any) =>
        normStr(x.id) === normStr(clean) ||
        normStr(x.syncId || x.dados?.syncId) === `sync-${normStr(clean)}` ||
        normStr(x.nome || x.dados?.nome) === n
    )
    if (g) return String(g.nome || g.dados?.nome || '').trim() || null
    return null
  }

  // Match classes/groups belonging to this student first
  const matchedStudentLabels: string[] = []
  const seenLabels = new Set<string>()
  const pushLabel = (label: string) => {
    const cleanL = String(label || '').trim()
    if (!cleanL || seenLabels.has(normStr(cleanL))) return
    seenLabels.add(normStr(cleanL))
    matchedStudentLabels.push(cleanL)
  }

  if (rawTargetIds.length > 0) {
    rawTargetIds.forEach(id => {
      if (studentTurmaIds.has(id)) {
        const name = resolveDisplayName(id)
        if (name) pushLabel(name)
      }
    })
  }

  if (matchedStudentLabels.length === 0 && rawTargets.length > 0) {
    rawTargets.forEach(tName => {
      const resolved = resolveDisplayName(tName) || tName
      if (studentTurmaNames.has(normStr(resolved)) || studentTurmaNames.has(normStr(tName))) {
        pushLabel(resolved)
      }
    })
  }

  if (matchedStudentLabels.length > 0) {
    if (matchedStudentLabels.length > 2) return `Turma: ${matchedStudentLabels.length} Turmas`
    return `Turma: ${matchedStudentLabels.join(', ')}`
  }

  if (rawAlunosIds.length > 0) {
    const firstNames = aluno?.nome ? String(aluno.nome).trim().split(/\s+/).slice(0, 2).join(' ') : ''
    return firstNames ? `Para: ${firstNames}` : 'Individual'
  }

  const fallbackNames: string[] = []
  const seenFb = new Set<string>()
  const allFallbackSources = rawTargets.length > 0 ? rawTargets : rawTargetIds
  allFallbackSources.forEach(src => {
    const name = resolveDisplayName(src) || (rawTargets.includes(src) ? src : null)
    if (name && !seenFb.has(normStr(name))) {
      seenFb.add(normStr(name))
      fallbackNames.push(name)
    }
  })

  if (fallbackNames.length > 2) return `Turma: ${fallbackNames.length} Turmas`
  if (fallbackNames.length > 0) return `Turma: ${fallbackNames.join(', ')}`

  return 'Mural Escolar'
}

