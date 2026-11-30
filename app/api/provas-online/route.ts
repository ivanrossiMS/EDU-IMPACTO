import { NextResponse } from 'next/server'
import { requireAuth, requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { checkResponsavelRelationship } from '@/lib/server/notificationHelper'
import { dbGetProvas, dbSaveProva, dbGetTentativasByProvaId, dbGetTentativasByProvaIds, dbGetTentativasStatsByProvaIds } from '@/lib/provas-online/db'
import { sanitizeExamForParticipant, shouldPublishResults, selectTentativaByPolicy } from '@/lib/provas-online/engine'
import { ProvaOnline } from '@/types/provas-online'

export const dynamic = 'force-dynamic'

function cleanNormalizeStr(str: string): string {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s*-\s*(matutino|vespertino|noturno|integral|intermediario)\b/gi, '')
    .replace(/[^a-z0-9]/g, '')
    .trim()
}

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuth(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const turmaParam = searchParams.get('turma')
    const disciplinaParam = searchParams.get('disciplina')
    const statusParam = searchParams.get('status')
    const periodoParam = searchParams.get('bimestre')
    const anoParam = searchParams.get('anoLetivo') || searchParams.get('ano')
    const requestedAlunoId = searchParams.get('aluno_id') || searchParams.get('slug')

  const adminClient = getAdminClient()

  // 1. Resolve user profile and roles
  const { data: dbUser } = await adminClient
    .from('system_users')
    .select('id, perfil, cargo, nome, email')
    .or(`id.eq.${user.id},auth_id.eq.${user.id},email.eq.${user.email}`)
    .maybeSingle()

  // Check if user is a Student (or querying for a specific student)
  let dbAluno: any = null
  const targetAlunoId = requestedAlunoId || user.user_metadata?.aluno_id || (dbUser as any)?.dados?.aluno_id
  if (targetAlunoId || user.email) {
    const conds: string[] = []
    if (targetAlunoId) {
      conds.push(`id.eq.${targetAlunoId}`)
      conds.push(`matricula.eq.${targetAlunoId}`)
    }
    if (user.email && !requestedAlunoId) {
      conds.push(`email.ilike.${user.email.trim()}`)
    }
    const { data } = await adminClient
      .from('alunos')
      .select('id, nome, matricula, turma, serie, email, responsavel, dados')
      .or(conds.join(','))
      .limit(1)
      .maybeSingle()
    dbAluno = data
  }

  // Check if user is a Responsavel / Family
  let dbResp: any = null
  const targetRespId = user.user_metadata?.responsavel_id
  if (targetRespId || user.email) {
    const rConds: string[] = []
    if (targetRespId) rConds.push(`id.eq.${targetRespId}`)
    if (user.email) rConds.push(`email.ilike.${user.email.trim()}`)
    const { data } = await adminClient
      .from('responsaveis')
      .select('id, nome, email')
      .or(rConds.join(','))
      .limit(1)
      .maybeSingle()
    dbResp = data
  }

  const perfil = dbUser?.perfil || (dbResp ? 'Família' : (dbAluno ? 'Aluno' : ''))
  const cargo = dbUser?.cargo || (dbAluno ? 'Aluno' : (dbResp ? 'Responsável' : ''))
  const isStudent = cargo === 'Aluno' || perfil === 'Aluno' || Boolean(dbAluno && !dbUser) || Boolean(requestedAlunoId && dbAluno)
  const isResponsible = (cargo === 'Responsável' || perfil === 'Família' || perfil === 'Responsável') && !requestedAlunoId && !isStudent
  const isTeacher = Boolean(dbUser) && (perfil === 'Professor' || cargo === 'PROFESSORA' || cargo === 'Professor')
  const isAdminOrCoord = Boolean(dbUser) && ['Diretor Geral', 'Direção', 'Administrador', 'Administrador Master', 'Master', 'Coordenador', 'Coordenadora', 'Secretaria'].includes(perfil)

  if (!dbUser && dbAluno) {
    const ownAlunoId = user.user_metadata?.aluno_id
    const isOwnStudent =
      (ownAlunoId && (String(dbAluno.id) === String(ownAlunoId) || String(dbAluno.matricula) === String(ownAlunoId))) ||
      (user.email && dbAluno.email && String(dbAluno.email).trim().toLowerCase() === String(user.email).trim().toLowerCase())
    if (!isOwnStudent) {
      const checkId = dbResp?.id || user.user_metadata?.responsavel_id || user.id
      const hasAccess = await checkResponsavelRelationship(checkId, String(dbAluno.id), user.email)
      if (!hasAccess) {
        return NextResponse.json({ error: 'Acesso negado às provas deste aluno.' }, { status: 403 })
      }
    }
  }

  if (!dbUser && !isStudent && !isResponsible) {
    return NextResponse.json([])
  }

  // 2. Fetch all exams
  let allProvas = await dbGetProvas()

  // Auto-update exam status based on server clock:
  // agendada -> em_aplicacao when now >= dataAbertura
  // em_aplicacao -> encerrada when now > dataEncerramento
  const now = Date.now()
  for (const p of allProvas) {
    let updated = false
    const openTime = new Date(p.dataAbertura).getTime()
    const closeTime = new Date(p.dataEncerramento).getTime()

    if (p.status === 'agendada' && now >= openTime && now <= closeTime) {
      p.status = 'em_aplicacao'
      updated = true
    } else if (p.status === 'em_aplicacao' && now > closeTime) {
      p.status = 'encerrada'
      updated = true
    }

    if (updated) {
      void adminClient
        .from('provas_online')
        .update({ status: p.status, updated_at: new Date().toISOString() })
        .eq('id', p.id)
        .then(() => {}, () => {})
    }
  }

  // 3. Filter by anoLetivo if requested
  if (anoParam && anoParam !== 'todos') {
    allProvas = allProvas.filter(p => {
      const pAno = String(p.anoLetivo || (p.dataAbertura ? new Date(p.dataAbertura).getFullYear() : ''))
      return pAno === String(anoParam)
    })
  }

  // 4. Filter based on user profile and role
  let filteredProvas = allProvas

  if (isStudent && dbAluno) {
    // Aluno vê provas destinadas à sua turma/série ou a ele especificamente
    const alunoId = dbAluno.id

    // Resolve comprehensive turma representations (ID, Code, Name)
    const studentTurmaIdentifiers: string[] = []
    const studentSeriesList: string[] = []
    if (dbAluno.serie) studentSeriesList.push(String(dbAluno.serie).trim().toLowerCase())

    const studentTurmaRaw = String(dbAluno.turma || '').trim().toLowerCase()
    if (studentTurmaRaw) {
      studentTurmaIdentifiers.push(studentTurmaRaw)
    }

    // Also check student's active turma from dados.historicoTurmas if present
    const historicoList = Array.isArray(dbAluno.dados?.historicoTurmas) ? dbAluno.dados.historicoTurmas : []
    for (const h of historicoList) {
      if (h.serieTurma) studentTurmaIdentifiers.push(String(h.serieTurma).trim().toLowerCase())
      if (h.turma) studentTurmaIdentifiers.push(String(h.turma).trim().toLowerCase())
      if (h.serie) studentSeriesList.push(String(h.serie).trim().toLowerCase())
    }

    // Fetch turmas table to cross-reference ID, Código, Nome and Série safely
    try {
      const { data: allTurmasDb } = await adminClient
        .from('turmas')
        .select('id, codigo, nome, serie')

      for (const t of allTurmasDb || []) {
        const tId = String(t.id || '').trim().toLowerCase()
        const tCodigo = String(t.codigo || '').trim().toLowerCase()
        const tNome = String(t.nome || '').trim().toLowerCase()

        const isMatch = studentTurmaIdentifiers.some(st => st === tId || st === tCodigo || st === tNome)
        if (isMatch) {
          if (tId) studentTurmaIdentifiers.push(tId)
          if (tCodigo) studentTurmaIdentifiers.push(tCodigo)
          if (tNome) studentTurmaIdentifiers.push(tNome)
          if (t.serie) {
            studentSeriesList.push(String(t.serie).trim().toLowerCase())
            if (!dbAluno.serie) dbAluno.serie = t.serie
          }
        }
      }
    } catch (err) {
      console.error('[provas-online] Erro ao buscar turmas no banco:', err)
    }

    filteredProvas = filteredProvas.filter(p => {
      // Provas em rascunho nunca aparecem para alunos
      if (p.status === 'rascunho') return false

      // Se requer aprovação e ainda não foi aprovada, não exibe
      if (p.aprovacaoRequerida && p.statusAprovacao !== 'aprovada') return false

      // 1. Se o aluno está explicitamente listado em alunosEspecificos:
      const isInAlunosEspecificos = Boolean(
        p.alunosEspecificos && p.alunosEspecificos.length > 0 && (
          p.alunosEspecificos.some(aid => 
            String(aid).trim() === String(alunoId).trim() ||
            String(aid).trim() === String(dbAluno.id).trim() ||
            (dbAluno.matricula && String(aid).trim() === String(dbAluno.matricula).trim())
          )
        )
      )

      // Se a prova foi definida no MODO ESPECÍFICO (somente alunos selecionados manualmente)
      if (p.alunosModo === 'especificos') {
        return isInAlunosEspecificos
      }

      // Se o aluno está na lista de alunos da prova (modo todos ou pré-computado), libera
      if (isInAlunosEspecificos) {
        return true
      }

      // 2. Se a prova NÃO define turmas nem séries nem alunos específicos, não foi vinculada ao aluno
      const pTurmas = Array.isArray(p.turmas) ? p.turmas : []
      const pSeries = Array.isArray(p.series) ? p.series : []
      if (pTurmas.length === 0 && pSeries.length === 0) {
        return false
      }

      // 3. Verifica correspondência de turma (por ID, código, nome ou nome normalizado)
      const matchesTurma = pTurmas.length > 0 && pTurmas.some(t => {
        const tNorm = String(t || '').trim().toLowerCase()
        if (!tNorm) return false
        const tClean = cleanNormalizeStr(tNorm)
        return studentTurmaIdentifiers.some(st => {
          if (!st) return false
          if (st === tNorm) return true
          const stClean = cleanNormalizeStr(st)
          return Boolean(stClean && tClean && stClean === tClean)
        })
      })

      // 4. Verifica correspondência de série
      const matchesSerie = pSeries.length > 0 && pSeries.some(s => {
        const sNorm = String(s || '').trim().toLowerCase()
        if (!sNorm) return false
        const sClean = cleanNormalizeStr(sNorm)
        return studentSeriesList.some(st => {
          if (!st) return false
          if (st === sNorm) return true
          const stClean = cleanNormalizeStr(st)
          return Boolean(stClean && sClean && stClean === sClean)
        })
      })

      return matchesTurma || matchesSerie
    })

    // Fetch attempts in a single batch query instead of N+1
    const tentativasByProva = await dbGetTentativasByProvaIds(filteredProvas.map(p => p.id))
    const studentProvasWithAttempt = filteredProvas.map(prova => {
        const tentativas = tentativasByProva[prova.id] || []
        const myTentativas = tentativas
          .filter(t => t.alunoId === alunoId || (dbAluno.matricula && t.alunoMatricula === dbAluno.matricula))
          .sort((a, b) => new Date(b.iniciadaEm || b.createdAt || 0).getTime() - new Date(a.iniciadaEm || a.createdAt || 0).getTime())

        const activeTentativa = myTentativas.find(t => t.status === 'em_andamento' || t.status === 'suspensa')
        const submittedTentativas = myTentativas.filter(t => t.status === 'entregue' || t.status === 'expirada')
        const canView = shouldPublishResults(prova, tentativas)

        const bestOrPolicySubmitted = selectTentativaByPolicy(prova, submittedTentativas)
        let safeUltimaTentativa = activeTentativa || bestOrPolicySubmitted || myTentativas[0] || null
        if (safeUltimaTentativa && !canView) {
          const maskedRespostas: Record<string, any> = {}
          for (const [k, v] of Object.entries(safeUltimaTentativa.respostas || {})) {
            if (v && typeof v === 'object') {
              const { pontuacaoObtida: _p, corrigida: _c, comentarioProfessor: _cp, ...rest } = v as any
              maskedRespostas[k] = rest
            } else {
              maskedRespostas[k] = v
            }
          }
          safeUltimaTentativa = {
            ...safeUltimaTentativa,
            pontuacaoObjetiva: null as any,
            pontuacaoDissertativa: null as any,
            notaFinal: null as any,
            respostas: maskedRespostas
          }
        }

        const sanitized = sanitizeExamForParticipant(prova, canView)
        return {
          ...sanitized,
          studentInfo: {
            tentativasRealizadas: myTentativas.length,
            tentativasPermitidas: prova.quantidadeTentativas || 1,
            tentativaAtivaId: activeTentativa?.id || null,
            statusTentativaAtiva: activeTentativa?.status || null,
            ultimaTentativa: safeUltimaTentativa,
            submetida: submittedTentativas.length > 0,
            resultadoLiberado: canView
          }
        }
      })

    return NextResponse.json(studentProvasWithAttempt)
  }

  if (isResponsible && dbResp) {
    // Responsável vê as provas já entregues/publicadas dos seus filhos
    // Buscar filhos vinculados ao responsável
    const { data: links } = await adminClient
      .from('aluno_responsavel')
      .select('aluno_id')
      .eq('responsavel_id', dbResp.id)

    const alunoIds = (links || []).map((l: any) => l.aluno_id)
    const visibleRespProvas = filteredProvas.filter(p => p.status === 'publicada' || p.status === 'encerrada')
    const respTentativasByProva = await dbGetTentativasByProvaIds(visibleRespProvas.map(p => p.id))

    const respProvas = visibleRespProvas.map(prova => {
          const tentativas = respTentativasByProva[prova.id] || []
          const filhosTentativas = tentativas.filter(t => alunoIds.includes(t.alunoId))
          if (filhosTentativas.length === 0) return null

          const canView = shouldPublishResults(prova, tentativas)
          const sanitized = sanitizeExamForParticipant(prova, canView)
          return {
            ...sanitized,
            filhosResultados: filhosTentativas.map(t => ({
              alunoId: t.alunoId,
              alunoNome: t.alunoNome,
              notaFinal: canView ? t.notaFinal : null,
              pontuacaoObjetiva: canView ? t.pontuacaoObjetiva : null,
              pontuacaoDissertativa: canView ? t.pontuacaoDissertativa : null,
              entregueEm: t.entregueEm,
              comprovanteCodigo: t.comprovanteCodigo
            }))
          }
        })

    return NextResponse.json(respProvas.filter(Boolean))
  }

  // Teacher / Admin View:
  if (isTeacher && !isAdminOrCoord) {
    const profId = dbUser?.id || user.id
    const profEmail = user.email || ''
    // Professor vê provas criadas por ele
    filteredProvas = filteredProvas.filter(p => p.professorId === profId || p.professorNome?.toLowerCase().includes(dbUser?.nome?.toLowerCase() || ''))
  }

  // Apply URL filters
  if (turmaParam) {
    filteredProvas = filteredProvas.filter(p => p.turmas.some(t => t.toLowerCase() === turmaParam.toLowerCase()))
  }
  if (disciplinaParam) {
    filteredProvas = filteredProvas.filter(p => p.disciplina.toLowerCase() === disciplinaParam.toLowerCase())
  }
  if (statusParam && statusParam !== 'todos') {
    filteredProvas = filteredProvas.filter(p => p.status === statusParam)
  }
  if (periodoParam) {
    filteredProvas = filteredProvas.filter(p => String(p.bimestre) === periodoParam)
  }

  // Attach counts of submissions / in-progress attempts via single ultra-fast batch query
  const provaIds = filteredProvas.map(p => p.id)
  const statsMap = await dbGetTentativasStatsByProvaIds(provaIds)
  const enrichedProvas = filteredProvas.map(p => ({
    ...p,
    stats: statsMap[p.id] || {
      totalTentativas: 0,
      emAndamento: 0,
      entregues: 0,
      correcaoPendente: 0
    }
  }))

    return NextResponse.json(enrichedProvas)
  } catch (err: any) {
    console.error('[GET /api/provas-online error]', err)
    return NextResponse.json({ error: err.message || 'Erro ao carregar provas online' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { user, dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json()

    const perfil = dbUser?.perfil || 'Professor'
    const isAllowed = ['Master', 'Administrador Master', 'Diretor Geral', 'Direção', 'Administrador', 'Coordenador', 'Coordenadora', 'Professor'].includes(perfil) ||
      ['PROFESSORA', 'Professor'].includes(dbUser?.cargo || '')

    if (!isAllowed) {
      return NextResponse.json({ error: 'Permissão negada. Apenas professores e gestão podem criar provas.' }, { status: 403 })
    }

    const isManagement = ['Master', 'Administrador Master', 'Diretor Geral', 'Direção', 'Administrador', 'Coordenador', 'Coordenadora'].includes(perfil)
    let statusAprovacao = body.statusAprovacao
    if (isManagement && body.status !== 'rascunho') {
      statusAprovacao = 'aprovada'
    } else if (!statusAprovacao) {
      statusAprovacao = body.aprovacaoRequerida ? 'pendente' : 'aprovada'
    }

    const id = body.id || crypto.randomUUID()
    const saved = await dbSaveProva({
      ...body,
      id,
      statusAprovacao,
      aprovacaoRequerida: body.aprovacaoRequerida ?? false,
      professorId: body.professorId || dbUser?.id || user.id,
      professorNome: body.professorNome || dbUser?.nome || user.user_metadata?.nome || 'Professor',
      createdAt: body.createdAt || new Date().toISOString()
    })

    return NextResponse.json(saved, { status: 201 })
  } catch (err: any) {
    console.error('POST /api/provas-online error:', err)
    return NextResponse.json({ error: err.message || 'Erro ao salvar prova' }, { status: 400 })
  }
}
