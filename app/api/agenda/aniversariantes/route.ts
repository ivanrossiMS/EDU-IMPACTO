import { NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { 
  doesBirthdayCandidateMatchUltimaTurma,
  isTargetMatchUltimaTurma,
  normalizeTurmaText,
  resolveAlunoUltimaTurmaContext,
} from '@/lib/studentTurmaUtils'

export const dynamic = 'force-dynamic'

interface CacheEntry {
  data: any[]
  timestamp: number
}

// Cache em memória no processo com TTL curto (2 minutos)
const serverNiversCache = new Map<string, CacheEntry>()
const CACHE_TTL_MS = 2 * 60 * 1000

const NO_CACHE_HEADERS = {
  'Cache-Control': 'private, no-cache, no-store, max-age=0, must-revalidate',
  'CDN-Cache-Control': 'no-store',
  'Netlify-CDN-Cache-Control': 'no-store',
  'Vary': 'Accept-Encoding, Cookie'
}

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuth()
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const mes = searchParams.get('mes')
    const turmaQuery = (searchParams.get('turma') || '').trim()
    const turmasParam = (searchParams.get('turmas') || '').trim()
    const alunoId = (searchParams.get('aluno_id') || '').trim()

    if (!mes || isNaN(Number(mes))) {
      return NextResponse.json({ error: 'Mês inválido ou não informado' }, { status: 400, headers: NO_CACHE_HEADERS })
    }

    const mesNum = parseInt(mes, 10)
    if (mesNum < 1 || mesNum > 12) {
      return NextResponse.json({ error: 'Mês fora do intervalo (1 a 12)' }, { status: 400, headers: NO_CACHE_HEADERS })
    }

    const mesStr = String(mesNum).padStart(2, '0')
    const cacheKey = `${mesStr}_${alunoId || 'no_aluno'}_${turmaQuery ? turmaQuery.toLowerCase() : 'all'}_${turmasParam ? turmasParam.toLowerCase() : 'none'}`

    // Verificar cache em memória do processo
    const cached = serverNiversCache.get(cacheKey)
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return NextResponse.json(cached.data, {
        headers: NO_CACHE_HEADERS
      })
    }

    const supabase = await getAdminClient()

    // Consultas paralelas:
    // 1. Alunos com filtro de mês direto no banco + status ativo
    // 2. Funcionários (colaboradores e professores da escola)
    // 3. Tabela de turmas para resolver nomes e turnos
    // 4. Se alunoId informado, buscar dados do aluno solicitante
    // 5. Grupos da agenda
    const [alunosRes, profsRes, turmasRes, targetAlunoRes, gruposRes] = await Promise.all([
      supabase
        .from('alunos')
        .select('id, nome, status, turma, serie, turno, data_nascimento, foto, dados')
        .or(`data_nascimento.ilike.%-${mesStr}-%,data_nascimento.ilike.%/${mesStr}/%`)
        .or('status.neq.inativo,status.is.null'),
      supabase
        .from('funcionarios')
        .select('id, nome, cargo, data_nascimento, dados')
        .not('data_nascimento', 'is', null)
        .or('status.neq.inativo,status.is.null'),
      supabase
        .from('turmas')
        .select('*'),
      alunoId
        ? supabase.from('alunos').select('*').eq('id', alunoId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from('agenda_grupos')
        .select('*')
    ])

    if (alunosRes.error) throw alunosRes.error
    if (turmasRes.error) console.warn('[API /api/agenda/aniversariantes] Aviso ao consultar turmas:', turmasRes.error)
    if (gruposRes.error) console.warn('[API /api/agenda/aniversariantes] Aviso ao consultar agenda_grupos:', gruposRes.error)

    const allTurmas = turmasRes.data || []
    const allGrupos = gruposRes.data || []
    const targetAluno = targetAlunoRes.data

    // Mapeamento abrangente de Turmas (ID, Código, dados.codigo -> Nome legível e Turno)
    const turmaMap = new Map<string, string>()
    const turmaTurnoMap = new Map<string, string>()

    for (const t of allTurmas) {
      if (!t) continue
      const tNome = String(t.nome || t.dados?.nome || '').trim()
      const tTurno = String(t.turno || t.dados?.turno || '').trim()
      if (!tNome) continue

      const addTurmaKey = (key: any) => {
        if (key == null) return
        const strKey = String(key).trim()
        if (!strKey) return
        turmaMap.set(strKey, tNome)
        turmaMap.set(strKey.toLowerCase(), tNome)
        if (tTurno) {
          turmaTurnoMap.set(strKey, tTurno)
          turmaTurnoMap.set(strKey.toLowerCase(), tTurno)
        }
      }

      addTurmaKey(t.id)
      addTurmaKey(t.codigo)
      addTurmaKey(t.dados?.codigo)
      addTurmaKey(t.dados?.id)
      addTurmaKey(t.dados?.turma_id)
      addTurmaKey(tNome)
    }

    // Mapeamento de Grupos da Agenda (ID, syncId -> Nome legível)
    for (const g of allGrupos) {
      if (!g) continue
      const gNome = String(g.nome || g.dados?.nome || '').trim()
      if (!gNome) continue

      if (g.id != null) {
        turmaMap.set(String(g.id).trim(), gNome)
        turmaMap.set(String(g.id).trim().toLowerCase(), gNome)
      }
      const syncId = g.syncId || g.dados?.syncId || (String(g.id).startsWith('sync-') ? g.id : null)
      if (syncId) {
        turmaMap.set(String(syncId).trim(), gNome)
        turmaMap.set(String(syncId).trim().toLowerCase(), gNome)
      }
    }

    // Identificação da última turma do aluno alvo ou filtros explícitos quando não há targetAluno
    const targetAlunoCtx = targetAluno
      ? resolveAlunoUltimaTurmaContext(targetAluno, allTurmas, allGrupos)
      : null

    const targetTurmaKeys = new Set<string>()
    const targetTurnos = new Set<string>()

    if (!targetAluno) {
      // 1. Se turmaQuery informada
      if (turmaQuery) {
        const parts = turmaQuery.split(',').map(s => s.trim()).filter(Boolean)
        for (const p of parts) {
          const pLower = p.toLowerCase()
          targetTurmaKeys.add(pLower)
          if (turmaMap.has(p)) {
            const mappedName = (turmaMap.get(p) || '').toLowerCase().trim()
            if (mappedName) targetTurmaKeys.add(mappedName)
          }
          const pNorm = normalizeTurmaText(p)
          if (pNorm.includes('matutino') || pNorm.includes('manha')) targetTurnos.add('matutino')
          if (pNorm.includes('vespertino') || pNorm.includes('tarde')) targetTurnos.add('vespertino')
          if (pNorm.includes('noturno') || pNorm.includes('noite')) targetTurnos.add('noturno')
          if (pNorm.includes('integral')) targetTurnos.add('integral')
          if (pNorm.includes('intermediario')) targetTurnos.add('intermediario')
        }
      }

      // 2. Se turmasParam informadas
      if (turmasParam) {
        const parts = turmasParam.split(',').map(s => s.trim()).filter(Boolean)
        for (const p of parts) {
          const pLower = p.toLowerCase()
          targetTurmaKeys.add(pLower)
          if (turmaMap.has(p)) {
            const mappedName = (turmaMap.get(p) || '').toLowerCase().trim()
            if (mappedName) targetTurmaKeys.add(mappedName)
          }
          const pNorm = normalizeTurmaText(p)
          if (pNorm.includes('matutino') || pNorm.includes('manha')) targetTurnos.add('matutino')
          if (pNorm.includes('vespertino') || pNorm.includes('tarde')) targetTurnos.add('vespertino')
          if (pNorm.includes('noturno') || pNorm.includes('noite')) targetTurnos.add('noturno')
          if (pNorm.includes('integral')) targetTurnos.add('integral')
          if (pNorm.includes('intermediario')) targetTurnos.add('intermediario')
        }
      }
    }

    const hasFilter = Boolean(targetAluno) || targetTurmaKeys.size > 0

    const isStudentActive = (a: any) => {
      const st = String(a?.status || a?.dados?.status || '').toLowerCase().trim()
      return !['inativo', 'inativa', 'evadido', 'evadida', 'transferido', 'transferida', 'cancelado', 'cancelada'].includes(st)
    }

    // Validação estrita de mês no JavaScript para garantir precisão
    const isMonthMatch = (dateStr?: string | null) => {
      if (!dateStr) return false
      if (dateStr.includes('-')) {
        const parts = dateStr.split('-')
        return parts[1] === mesStr
      }
      if (dateStr.includes('/')) {
        const parts = dateStr.split('/')
        return parts[1] === mesStr
      }
      return false
    }

    // Pré-calcular contexto da última turma vinculada por candidato elegível
    const candCtxCache = new Map<string, ReturnType<typeof resolveAlunoUltimaTurmaContext>>()
    const getCandCtx = (a: any) => {
      const key = String(a.id)
      if (!candCtxCache.has(key)) {
        candCtxCache.set(key, resolveAlunoUltimaTurmaContext(a, allTurmas, allGrupos))
      }
      return candCtxCache.get(key)!
    }

    // Helper para verificar se um aluno candidato pertence exclusivamente pela sua ÚLTIMA turma vinculada
    const candidateMatchesTarget = (a: any) => {
      if (!isStudentActive(a)) return false
      if (!hasFilter) return true

      if (targetAluno && targetAlunoCtx) {
        return doesBirthdayCandidateMatchUltimaTurma(a, targetAluno, allTurmas, allGrupos, targetAlunoCtx)
      }

      const candCtx = getCandCtx(a)
      if (!candCtx.primaryVinculo && candCtx.identifiers.length === 0) return false

      // Bloqueio estrito de turnos conflitantes quando especificados na query
      if (targetTurnos.size > 0 && candCtx.turnos.size > 0) {
        if (candCtx.turnos.has('vespertino') && !targetTurnos.has('vespertino')) return false
        if (candCtx.turnos.has('matutino') && !targetTurnos.has('matutino')) return false
        if (candCtx.turnos.has('noturno') && !targetTurnos.has('noturno')) return false
      }

      for (const tok of candCtx.identifiers) {
        const tokLower = String(tok).toLowerCase().trim()
        if (tokLower && targetTurmaKeys.has(tokLower)) return true
        const tokNorm = normalizeTurmaText(tok)
        if (tokNorm) {
          for (const key of targetTurmaKeys) {
            if (key && normalizeTurmaText(key) === tokNorm) return true
          }
        }
      }

      return false
    }

    const niversAlunos = (alunosRes.data || [])
      .filter(a => isMonthMatch(a.data_nascimento))
      .filter(candidateMatchesTarget)
      .map(a => {
        const candCtx = getCandCtx(a)
        const rawTurma = candCtx.primaryTurmaId || String(a.turma || '').trim()

        // 1. Resolver o nome da ÚLTIMA turma vinculada do candidato
        let resolvedTurmaNome = candCtx.primaryTurmaName || candCtx.displayNames[0] || ''

        // 2. Fallback via turmaMap caso ainda falte nome
        if (!resolvedTurmaNome && rawTurma) {
          resolvedTurmaNome = turmaMap.get(rawTurma) || turmaMap.get(rawTurma.toLowerCase()) || ''
        }

        // 3. Fallback direto de turma_nome legível
        if (!resolvedTurmaNome && a.dados?.turma_nome && isNaN(Number(a.dados.turma_nome)) && !/^[0-9a-fA-F-]{10,}$/.test(String(a.dados.turma_nome))) {
          resolvedTurmaNome = String(a.dados.turma_nome).trim()
        }

        // 4. Se ainda for código numérico ou UUID ou vazio, buscar turma correspondente em allTurmas
        if (!resolvedTurmaNome || /^\d+$/.test(resolvedTurmaNome) || /^[0-9a-fA-F-]{10,}$/.test(resolvedTurmaNome)) {
          const matchedT = allTurmas.find((t: any) => t && (
            String(t.id).trim() === rawTurma ||
            String(t.codigo || '').trim() === rawTurma ||
            String(t.dados?.codigo || '').trim() === rawTurma
          ))
          if (matchedT?.nome) {
            resolvedTurmaNome = String(matchedT.nome).trim()
          } else {
            resolvedTurmaNome = 'Aluno'
          }
        }

        // Garante compatibilidade com cliente que também usa isTargetMatchUltimaTurma
        if (!resolvedTurmaNome && targetAluno && targetAlunoCtx && isTargetMatchUltimaTurma(rawTurma, targetAluno, allTurmas, allGrupos)) {
          resolvedTurmaNome = targetAlunoCtx.displayNames[0] || 'Aluno'
        }

        return {
          id: a.id,
          nome: a.nome,
          turma: rawTurma,
          turma_nome: resolvedTurmaNome,
          turmaNome: resolvedTurmaNome,
          turmasIds: candCtx.turmaIds,
          gruposIds: candCtx.grupoIds,
          anoLetivo: candCtx.anoLetivo,
          data_nascimento: a.data_nascimento,
          foto: a.foto || (a as any).foto_url || null,
          tipo: 'Aluno'
        }
      })

    const niversProfs = (profsRes.data || [])
      .filter((p: any) => isMonthMatch(p.data_nascimento))
      .map((p: any) => ({
        id: p.id,
        nome: p.nome,
        cargo: p.cargo || 'Colaborador',
        data_nascimento: p.data_nascimento,
        foto: p.dados?.foto || p.dados?.avatarUrl || null,
        tipo: 'Colaborador'
      }))

    const result = [
      ...niversAlunos,
      ...niversProfs
    ]

    // Salvar no cache em memória
    serverNiversCache.set(cacheKey, { data: result, timestamp: Date.now() })

    return NextResponse.json(result, {
      headers: NO_CACHE_HEADERS
    })
  } catch (err: any) {
    console.error('[API /api/agenda/aniversariantes] Erro:', err)
    return NextResponse.json({ error: err.message }, { status: 400, headers: NO_CACHE_HEADERS })
  }
}
