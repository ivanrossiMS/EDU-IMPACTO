import { getAlunoTurmaCursando } from '@/lib/studentTurmaUtils'

const INACTIVE_STATUSES = new Set([
  'inativo',
  'inativa',
  'cancelado',
  'cancelada',
  'transferido',
  'transferida',
  'desistente',
  'evadido',
  'evadida',
  'concluido',
  'concluído',
  'concluida',
  'concluída',
  'trancado',
  'trancada',
  'formado',
  'formada',
  'excluido',
  'excluído',
])

export function normalizeSearchText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function isInactiveStatusText(raw: unknown): boolean {
  const norm = normalizeSearchText(raw)
  if (!norm) return false
  for (const blocked of INACTIVE_STATUSES) {
    if (norm === blocked || norm.includes(blocked)) return true
  }
  return false
}

function cleanDisplayMeta(raw: unknown): string {
  const s = String(raw ?? '').trim()
  if (!s || /^[-–—_\s]+$/.test(s)) return ''
  const norm = normalizeSearchText(s)
  if (norm === 'nao informado' || norm === 'n/a' || norm === 'sem turno') return ''
  return s
}

export function resolveActiveClassForStudent(
  aluno: any,
  _anoVigente: string,
  turmasList: any[]
): { active: boolean; turmaRef: string; turmaObj: any | null; turmaLabel: string; serieLabel: string } {
  if (!aluno || !String(aluno.nome || '').trim()) {
    return { active: false, turmaRef: '', turmaObj: null, turmaLabel: '', serieLabel: '' }
  }

  // 1. Checa apenas se o aluno está ativo (de qualquer ano letivo)
  if (
    isInactiveStatusText(aluno.status) ||
    isInactiveStatusText(aluno.situacaoAlt) ||
    isInactiveStatusText(aluno.statusAlt) ||
    isInactiveStatusText(aluno.dados?.situacao) ||
    isInactiveStatusText(aluno.dados?.status)
  ) {
    return { active: false, turmaRef: '', turmaObj: null, turmaLabel: '', serieLabel: '' }
  }

  const hist = aluno.historicoTurmas || aluno.dados?.historicoTurmas
  let turmaRef = getAlunoTurmaCursando(aluno)

  // Checa a última matrícula no histórico (independente do ano letivo)
  if (Array.isArray(hist) && hist.length > 0) {
    const lastEntry = hist[hist.length - 1]
    if (
      isInactiveStatusText(lastEntry?.status) ||
      isInactiveStatusText(lastEntry?.situacao)
    ) {
      return { active: false, turmaRef: '', turmaObj: null, turmaLabel: '', serieLabel: '' }
    }
    if (!turmaRef) {
      turmaRef = String(lastEntry?.serieTurma || lastEntry?.turma || lastEntry?.turmaId || lastEntry?.turma_id || '').trim()
    }
  }

  if (!turmaRef) {
    turmaRef = String(aluno.turma || '').trim()
  }

  // Busca turma correspondente (preferindo o ano mais recente/coincidente com o aluno caso haja homônimos)
  const studentAno = String(
    aluno.anoLetivo || aluno.anoLetivoAlt || aluno.ano_letivo || aluno.dados?.anoLetivo || aluno.dados?.ano_letivo || ''
  ).trim()

  const matchingTurmas = (turmasList || []).filter(
    (t: any) =>
      turmaRef &&
      (String(t.id || '').trim() === turmaRef ||
        String(t.codigo || '').trim() === turmaRef ||
        normalizeSearchText(t.nome) === normalizeSearchText(turmaRef))
  )

  const turmaObj =
    (studentAno
      ? matchingTurmas.find((t: any) => String(t.ano || '').trim() === studentAno)
      : null) ||
    matchingTurmas.sort((a: any, b: any) => Number(b.ano || 0) - Number(a.ano || 0))[0] ||
    null

  const nomeTurma = String(turmaObj?.nome || (turmaRef && !/^\d+$/.test(turmaRef) ? turmaRef : '')).trim()
  const serieLabel = cleanDisplayMeta(aluno.serie || aluno.serieAlt || aluno.dados?.serie || turmaObj?.serie)
  const turno = cleanDisplayMeta(aluno.turno || aluno.turnoAlt || aluno.dados?.turno || turmaObj?.turno)

  const turmaLabel = nomeTurma
    ? turno && !normalizeSearchText(nomeTurma).includes(normalizeSearchText(turno))
      ? `${nomeTurma} • ${turno}`
      : nomeTurma
    : serieLabel || 'Turma não informada'

  return {
    active: true,
    turmaRef,
    turmaObj,
    turmaLabel,
    serieLabel,
  }
}

export interface SearchableClassmateResult {
  id: string
  nome: string
  turma: string
  serie: string
  sameTurma: boolean
  sameSerie: boolean
}

function resolveTargetTurmaContext(params: {
  students: any[]
  turmasList: any[]
  myPlayerId: string
  myTurma?: string
  mySerie?: string
  anoVigente: string
}): { turmaLabel: string; serieLabel: string; turmaObjId: string } {
  const { students, turmasList, myPlayerId, myTurma = '', mySerie = '', anoVigente } = params
  const myRow = (students || []).find(a => a && String(a.id) === String(myPlayerId))
  if (myRow) {
    const resolved = resolveActiveClassForStudent(myRow, anoVigente, turmasList)
    if (resolved.active) {
      return {
        turmaLabel: resolved.turmaLabel || myTurma,
        serieLabel: resolved.serieLabel || mySerie,
        turmaObjId: resolved.turmaObj?.id ? String(resolved.turmaObj.id).trim() : '',
      }
    }
  }
  return {
    turmaLabel: myTurma,
    serieLabel: mySerie,
    turmaObjId: '',
  }
}

function isSameTurmaMatch(
  resolved: ReturnType<typeof resolveActiveClassForStudent>,
  target: { turmaLabel: string; turmaObjId: string }
): boolean {
  const targetObjId = target.turmaObjId
  const candObjId = resolved.turmaObj?.id ? String(resolved.turmaObj.id).trim() : ''
  if (targetObjId && candObjId) {
    return targetObjId === candObjId
  }
  const normTarget = normalizeSearchText(target.turmaLabel)
  if (!normTarget || normTarget === 'turma nao informada') {
    return false
  }
  const normCand = normalizeSearchText(resolved.turmaLabel)
  return Boolean(normCand && normCand === normTarget)
}

/**
 * Lists all active classmates enrolled in the same class (turma) as the current student.
 */
export function listActiveTurmaClassmates(params: {
  students: any[]
  turmasList: any[]
  myPlayerId: string
  myTurma?: string
  mySerie?: string
  anoVigente: string
}): { turmaLabel: string; serieLabel: string; classmates: SearchableClassmateResult[] } {
  const { students, turmasList, myPlayerId, myTurma = '', mySerie = '', anoVigente } = params
  const target = resolveTargetTurmaContext({
    students,
    turmasList,
    myPlayerId,
    myTurma,
    mySerie,
    anoVigente,
  })

  const normTarget = normalizeSearchText(target.turmaLabel)
  if (!target.turmaObjId && (!normTarget || normTarget === 'turma nao informada')) {
    return {
      turmaLabel: target.turmaLabel || 'Turma não informada',
      serieLabel: target.serieLabel,
      classmates: [],
    }
  }

  const normMySerie = normalizeSearchText(target.serieLabel)
  const items: Array<{ normName: string; item: SearchableClassmateResult }> = []

  for (const a of students || []) {
    if (!a || String(a.id) === String(myPlayerId)) continue

    const nome = String(a.nome || '').trim()
    const normName = normalizeSearchText(nome)
    if (!normName) continue

    const resolved = resolveActiveClassForStudent(a, anoVigente, turmasList)
    if (!resolved.active) continue
    if (!isSameTurmaMatch(resolved, target)) continue

    const normS = normalizeSearchText(resolved.serieLabel)
    const sameSerie = Boolean(normMySerie && normS && normS === normMySerie)

    items.push({
      normName,
      item: {
        id: String(a.id),
        nome,
        turma: resolved.turmaLabel,
        serie: resolved.serieLabel,
        sameTurma: true,
        sameSerie,
      },
    })
  }

  items.sort((a, b) => a.normName.localeCompare(b.normName, 'pt-BR'))

  return {
    turmaLabel: target.turmaLabel,
    serieLabel: target.serieLabel,
    classmates: items.map(entry => entry.item),
  }
}

export function searchActiveClassmates(params: {
  students: any[]
  turmasList: any[]
  myPlayerId: string
  myTurma?: string
  mySerie?: string
  anoVigente: string
  query: string
  limit?: number
}): { matches: SearchableClassmateResult[]; totalMatched: number } {
  const {
    students,
    turmasList,
    myPlayerId,
    myTurma = '',
    mySerie = '',
    anoVigente,
    query,
    limit = 40,
  } = params

  const normQuery = normalizeSearchText(query)
  if (normQuery.length < 2) {
    return { matches: [], totalMatched: 0 }
  }

  const tokens = normQuery.split(' ').filter(Boolean)
  if (tokens.length === 0) {
    return { matches: [], totalMatched: 0 }
  }

  const target = resolveTargetTurmaContext({
    students,
    turmasList,
    myPlayerId,
    myTurma,
    mySerie,
    anoVigente,
  })
  const normMySerie = normalizeSearchText(target.serieLabel)

  const scored: Array<{ score: number; normName: string; item: SearchableClassmateResult }> = []

  for (const a of students || []) {
    if (!a || String(a.id) === String(myPlayerId)) continue

    const nome = String(a.nome || '').trim()
    const normName = normalizeSearchText(nome)
    if (!normName) continue

    // Verifica TODOS os tokens digitados no nome completo (permite buscar primeiro nome, sobrenomes ou combinações)
    if (!tokens.every(tok => normName.includes(tok))) continue

    const resolved = resolveActiveClassForStudent(a, anoVigente, turmasList)
    if (!resolved.active) continue

    const words = normName.split(' ').filter(Boolean)
    let score = 0

    if (normName.startsWith(normQuery)) score += 200
    if (tokens.every(tok => words.some(w => w.startsWith(tok)))) score += 100
    if (words.some(w => tokens.includes(w))) score += 40

    const normS = normalizeSearchText(resolved.serieLabel)
    const sameTurma = isSameTurmaMatch(resolved, target)
    const sameSerie = Boolean(normMySerie && normS && normS === normMySerie)

    if (sameTurma) score += 25
    else if (sameSerie) score += 12

    scored.push({
      score,
      normName,
      item: {
        id: String(a.id),
        nome,
        turma: resolved.turmaLabel,
        serie: resolved.serieLabel,
        sameTurma,
        sameSerie,
      },
    })
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return a.normName.localeCompare(b.normName, 'pt-BR')
  })

  return {
    matches: scored.slice(0, limit).map(s => s.item),
    totalMatched: scored.length,
  }
}
