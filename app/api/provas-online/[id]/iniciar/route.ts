import { NextResponse } from 'next/server'
import { resolveUserRole, resolveFamilyScope } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  dbGetProvaById,
  dbGetTentativasByProvaId,
  dbSaveTentativa,
  dbRecordOcorrencia
} from '@/lib/provas-online/db'
import {
  checkExamAvailabilityForStudent,
  calculateServerDeadline,
  generateVoucherCode,
  autoGradeTentativa,
  sanitizeExamForParticipant
} from '@/lib/provas-online/engine'
import { TentativaAluno } from '@/types/provas-online'

export const dynamic = 'force-dynamic'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, dbUser, isStaff: isStaffUser, perfil: authPerfil, cargo: authCargo, errorResponse } = await resolveUserRole(request)
  if (errorResponse || !user) return errorResponse || NextResponse.json({ error: 'Não autorizado' }, { status: 401 })

  const { id: provaId } = await params
  const prova = await dbGetProvaById(provaId)
  if (!prova) {
    return NextResponse.json({ error: 'Prova não encontrada' }, { status: 404 })
  }

  const { searchParams } = new URL(request.url)
  const body = await request.json().catch(() => ({}))

  const adminClient = getAdminClient()

  // 1. Resolve student record
  const rawTargetAlunoId = body.alunoId || searchParams.get('aluno_id') || searchParams.get('slug') || user.app_metadata?.aluno_id
  const targetAlunoId = rawTargetAlunoId ? String(rawTargetAlunoId).replace(/"/g, '').trim() : ''
  let dbAluno: any = null
  if (targetAlunoId || user.email) {
    const conds: string[] = []
    if (targetAlunoId) {
      conds.push(`id.eq."${targetAlunoId}"`)
      conds.push(`matricula.eq."${targetAlunoId}"`)
    }
    if (user.email && !targetAlunoId) {
      conds.push(`email.ilike."${String(user.email).trim().replace(/"/g, '')}"`)
    }
    const { data } = await adminClient
      .from('alunos')
      .select('id, nome, matricula, turma, serie, email, foto')
      .or(conds.join(','))
      .limit(1)
      .maybeSingle()
    dbAluno = data
  }

  const cargo = dbUser?.cargo || authCargo || user.app_metadata?.cargo || ''
  const perfil = dbUser?.perfil || authPerfil || user.app_metadata?.perfil || ''
  const appRoleType = String(user.app_metadata?.role_type || '').toLowerCase()

  const familyScope = !isStaffUser ? await resolveFamilyScope(user) : null
  const isResponsible = !isStaffUser && (
    appRoleType === 'responsavel' ||
    (familyScope ? familyScope.responsavelIds.size > 0 : false)
  )
  const isCallerStudent = !isStaffUser && (
    appRoleType === 'aluno' ||
    (!isResponsible && familyScope ? familyScope.alunoIds.size > 0 : false)
  )

  if (isResponsible && !isCallerStudent) {
    return NextResponse.json({
      error: 'Acesso negado: Responsáveis têm acesso exclusivamente para acompanhar o progresso e notas. A realização da avaliação deve ser feita exclusivamente na conta do próprio aluno.'
    }, { status: 403 })
  }

  if (!isStaffUser && dbAluno) {
    const authAlunoId = String(user.app_metadata?.aluno_id || '')
    const authMatricula = String(user.app_metadata?.matricula || '')
    const authEmail = String(user.email || '').trim().toLowerCase()
    const alunoEmail = String(dbAluno.email || '').trim().toLowerCase()
    const matchesOwnStudent =
      Boolean(familyScope?.alunoIds.has(String(dbAluno.id))) ||
      Boolean(dbAluno.matricula && familyScope?.alunoIds.has(String(dbAluno.matricula))) ||
      String(dbAluno.id) === String(user.id) ||
      (authAlunoId && (String(dbAluno.id) === authAlunoId || String(dbAluno.matricula) === authAlunoId)) ||
      (authMatricula && String(dbAluno.matricula) === authMatricula) ||
      (authEmail && alunoEmail && authEmail === alunoEmail)

    if (!matchesOwnStudent) {
      return NextResponse.json({
        error: 'Acesso negado: você só pode iniciar ou retomar avaliações na sua própria conta de aluno.'
      }, { status: 403 })
    }
  }

  const alunoId = dbAluno?.id || user.app_metadata?.aluno_id || user.id
  const alunoNome = dbAluno?.nome || user.user_metadata?.nome || user.email?.split('@')[0] || 'Aluno'
  const alunoMatricula = dbAluno?.matricula || user.app_metadata?.matricula || ''
  const turmaId = dbAluno?.turma || prova.turmas[0] || ''

  // 2. Fetch existing attempts for this student
  const allTentativas = await dbGetTentativasByProvaId(provaId)
  const myTentativas = allTentativas.filter(t => t.alunoId === alunoId || (alunoMatricula && t.alunoMatricula === alunoMatricula))

  const sanitizedProva = {
    ...sanitizeExamForParticipant(prova, false),
    quantidadeQuestoes: (prova as any).quantidadeQuestoes ?? (prova.questoes?.length || 0)
  }

  // 3. IDEMPOTENCY CHECK:
  // If student already has an active attempt, return the existing active attempt!
  // Prevents duplicate attempts from multiple clicks, page reloads, or connection retries.
  const existingActive = myTentativas.find(t => t.status === 'em_andamento')
  if (existingActive) {
    const now = Date.now()
    const deadline = new Date(existingActive.prazoLimite).getTime()

    // If deadline has not passed, resume attempt
    if (now <= deadline) {
      return NextResponse.json({
        tentativa: existingActive,
        prova: sanitizedProva,
        retomada: true,
        message: 'Tentativa em andamento recuperada com sucesso.'
      })
    } else {
      // Deadline expired while away: update status to expirada and auto-grade
      existingActive.status = 'expirada'
      existingActive.entregueEm = new Date(deadline).toISOString()
      const graded = autoGradeTentativa(prova, existingActive)
      existingActive.pontuacaoObjetiva = graded.pontuacaoObjetiva
      existingActive.notaFinal = graded.notaFinal
      existingActive.statusCorrecao = graded.statusCorrecao
      existingActive.comprovanteCodigo = graded.comprovanteCodigo
      existingActive.respostas = graded.respostas
      await dbSaveTentativa(existingActive)
    }
  }

  // 4. Verify release PIN code if in-person proctoring is enabled
  if (prova.codigoLiberacao && String(prova.codigoLiberacao).trim() !== '') {
    const providedCode = String(body.codigoLiberacao || body.codigoAcesso || '').trim().toUpperCase()
    const expectedCode = String(prova.codigoLiberacao).trim().toUpperCase()
    if (!providedCode || providedCode !== expectedCode) {
      return NextResponse.json({
        error: 'Código de liberação presencial incorreto ou não fornecido. Solicite o código ao professor aplicador.'
      }, { status: 401 })
    }
  }

  // 5. Check exam availability (dates, status, attempts count)
  const check = checkExamAvailabilityForStudent(prova, alunoId, myTentativas.length)
  if (!check.canStart) {
    return NextResponse.json({ error: check.reason }, { status: 400 })
  }

  // 6. Build question & choices order for this attempt
  const questoes = prova.questoes || []
  let orderedQuestoes = [...questoes]

  // Embaralhar questões se configurado (mas respeitando dependência de texto base se houver)
  if (prova.configuracaoLayout?.embaralharQuestoes) {
    orderedQuestoes.sort(() => Math.random() - 0.5)
  }

  const ordemQuestoes = orderedQuestoes.map(q => {
    let altOrder: string[] | undefined = undefined
    if (q.alternativas && q.alternativas.length > 0) {
      let alts = [...q.alternativas]
      // Não embaralhar se alguma alternativa for "Todas as anteriores", "A e B", etc.
      const hasDependentAlt = alts.some(a => 
        /todas as anteriores|nenhuma das anteriores|a e b|b e c/i.test(a.texto)
      )
      if (prova.configuracaoLayout?.embaralharAlternativas && !hasDependentAlt) {
        alts.sort(() => Math.random() - 0.5)
      }
      altOrder = alts.map(a => a.id)
    }
    return {
      questaoId: q.id,
      alternativasOrdem: altOrder
    }
  })

  // 7. Calculate server-authoritative timestamps
  const nowIso = new Date().toISOString()
  const prazoLimiteIso = calculateServerDeadline(prova, nowIso, 0)
  const sessionToken = crypto.randomUUID()
  const tentativaId = crypto.randomUUID()
  const comprovanteCodigo = generateVoucherCode(prova.id, alunoId, tentativaId, nowIso)

  const novaTentativa: TentativaAluno = {
    id: tentativaId,
    provaId,
    alunoId,
    alunoNome,
    alunoMatricula,
    alunoFoto: dbAluno?.foto || null,
    turmaId,
    turmaNome: dbAluno?.turma || '',
    numeroTentativa: myTentativas.length + 1,
    sessionToken,
    status: 'em_andamento',
    iniciadaEm: nowIso,
    prazoLimite: prazoLimiteIso,
    tempoAdicionalMinutos: 0,
    ultimaAtividade: nowIso,
    ordemQuestoes,
    ordemQuestoesSorteada: orderedQuestoes.map(q => q.id),
    respostas: {},
    versaoRespostas: 1,
    pontuacaoObjetiva: 0,
    pontuacaoDissertativa: 0,
    notaFinal: 0,
    statusCorrecao: 'pendente',
    comprovanteCodigo,
    createdAt: nowIso,
    updatedAt: nowIso
  }

  const saved = await dbSaveTentativa(novaTentativa)

  return NextResponse.json({
    tentativa: saved,
    prova: sanitizedProva,
    retomada: false,
    message: 'Tentativa iniciada com sucesso. O cronômetro do servidor está ativo.'
  }, { status: 201 })
}
