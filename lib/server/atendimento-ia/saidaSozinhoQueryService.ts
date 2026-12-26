import { formatDateTimeSchoolBR } from '@/lib/autorizacoes/saidaSozinhoUtils'
import { resolveStudentAutorizadoSairSozinho } from '@/lib/portariaUtils'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { getCampoGrandeTodayIso } from './attendanceQueryService'
import { recordAtendimentoAudit } from './configStore'
import { normalizeText, resolveRegisteredFamilyBundle } from './contactUpdateService'

export interface SaidaSozinhoQueryDeps {
  supabase?: any
  resolveFamilyBundleFn?: typeof resolveRegisteredFamilyBundle
  now?: Date
}

function getStudentRefs(aluno: any): string[] {
  return Array.from(
    new Set(
      [
        aluno?.id,
        aluno?.matricula,
        aluno?.codigo,
        aluno?.dados?.codigo,
        aluno?.dados?.codigoAluno,
        aluno?.dados?.id,
      ]
        .map((v) => String(v ?? '').trim())
        .filter(Boolean)
    )
  )
}

/**
 * Consulta se o(s) aluno(s) vinculado(s) possuem autorização para sair sozinho(a),
 * incluindo detalhes do último comprovante assinado e autorizações especiais vigentes no dia.
 * USO RESTRITO: exige responsável identificado pelo telefone cadastrado.
 */
export async function queryStudentSairSozinhoPermission(
  params: {
    identifiedResponsavelId?: string | null
    senderPhoneE164: string
    isSimulator: boolean
    alunoNomeOuId?: string | null
    conversationId: string
    assistantName: string
  },
  deps: SaidaSozinhoQueryDeps = {}
) {
  const resolveBundle = deps.resolveFamilyBundleFn || resolveRegisteredFamilyBundle
  const supabase = deps.supabase || getAdminClient()

  // REGRA CRÍTICA: só libera visualização se o responsável estiver identificado pelo telefone
  const family = await resolveBundle({
    identifiedResponsavelId: params.identifiedResponsavelId,
    senderPhoneE164: params.senderPhoneE164,
    isSimulator: params.isSimulator,
    requirePhoneMatch: true,
  })

  if (!family.ok || !family.phoneVerified || !family.responsavel) {
    return {
      ok: false,
      status: 'not_identified',
      message:
        'Por segurança e privacidade (LGPD), a verificação de autorização para o aluno sair sozinho só está liberada quando o contato é feito pelo WhatsApp/telefone já cadastrado do responsável. Se mudou de número, posso transferir para a Secretaria atualizar seu cadastro.',
    }
  }

  const linkedAlunos = family.alunos || []
  if (linkedAlunos.length === 0) {
    return {
      ok: false,
      status: 'no_students',
      responsavelId: String(family.responsavel.id),
      message: 'Não encontrei alunos ativos vinculados ao seu cadastro de responsável.',
    }
  }

  let targetAlunos = linkedAlunos
  const q = normalizeText(params.alunoNomeOuId)
  if (q) {
    const filtered = linkedAlunos.filter(
      (a: any) =>
        String(a.id) === String(params.alunoNomeOuId || '').trim() ||
        String(a.matricula || '') === String(params.alunoNomeOuId || '').trim() ||
        normalizeText(a.nome).includes(q)
    )
    if (filtered.length > 0) {
      targetAlunos = filtered
    } else {
      return {
        ok: false,
        status: 'student_not_found',
        responsavelId: String(family.responsavel.id),
        message: `Não encontrei "${params.alunoNomeOuId}" entre os alunos vinculados ao seu cadastro (${linkedAlunos.map((a: any) => a.nome).join(', ')}).`,
      }
    }
  }

  const today = getCampoGrandeTodayIso(deps.now)
  const studentIds = targetAlunos.map((a: any) => String(a.id)).filter(Boolean)
  const allRefs = Array.from(new Set(targetAlunos.flatMap((a: any) => getStudentRefs(a))))
  const turmaIds = Array.from(
    new Set(targetAlunos.map((a: any) => String(a.turma || '').trim()).filter(Boolean))
  )

  const [logsRes, specialCallsRes, turmasRes] = await Promise.all([
    studentIds.length > 0
      ? supabase
          .from('logs_auditoria')
          .select('id, registro_id, acao, dados_novos, data_hora')
          .eq('tabela_nome', 'autorizacao_sair_sozinho')
          .in('registro_id', studentIds)
          .order('data_hora', { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [] }),
    allRefs.length > 0
      ? supabase
          .from('saida_calls')
          .select('id, dados, created_at')
          .eq('dados->>status', 'special_auth')
          .or(allRefs.map((r) => `dados->>studentId.eq."${r.replace(/["\\]/g, '')}"`).join(','))
          .order('created_at', { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [] }),
    turmaIds.length > 0
      ? supabase.from('turmas').select('id, codigo, nome').limit(200)
      : Promise.resolve({ data: [] }),
  ])

  const turmasMap = new Map<string, string>()
  for (const t of turmasRes?.data || []) {
    if (t?.id) turmasMap.set(String(t.id), String(t.nome || t.id))
    if (t?.codigo) turmasMap.set(String(t.codigo), String(t.nome || t.codigo))
  }

  const logsRows = logsRes?.data || []
  const specialRows = (specialCallsRes?.data || []).map((r: any) => ({
    id: r.id,
    created_at: r.created_at,
    ...(r.dados || {}),
  }))

  const alunosResultados = targetAlunos.map((aluno: any) => {
    const autorizadoSairSozinho = resolveStudentAutorizadoSairSozinho(aluno, aluno.dados)
    const rawSavedComp = aluno.dados?.autorizacaoSairSozinhoComprovante || null

    const studentLogs = logsRows
      .filter((row: any) => String(row.registro_id || '').trim() === String(aluno.id).trim())
      .map((row: any) => {
        const d = row.dados_novos || {}
        return {
          protocolo: d.protocolo || null,
          autorizado:
            typeof d.autorizado === 'boolean'
              ? d.autorizado
              : row.acao === 'AUTORIZAR_SAIDA_SOZINHO',
          assinanteNome: d.assinanteNome || null,
          assinanteParentesco: d.assinanteParentesco || null,
          dataHoraFormatada:
            d.dataHoraFormatada || formatDateTimeSchoolBR(d.dataHoraIso || row.data_hora),
          origem: d.origem || (d.tipoAssinatura === 'institucional' ? 'gestao_alunos' : 'agenda_digital'),
          observacoes: d.observacoes || null,
        }
      })

    const latestMatchingLog = studentLogs.find(
      (l: any) => Boolean(l.autorizado) === autorizadoSairSozinho
    )

    let comprovanteVigente: {
      protocolo: string | null
      assinanteNome: string | null
      assinanteParentesco: string | null
      dataHoraFormatada: string | null
      origemLabel: string
      observacoes: string | null
    } | null = null

    const compSource =
      rawSavedComp && Boolean(rawSavedComp.autorizado) === autorizadoSairSozinho
        ? rawSavedComp
        : latestMatchingLog && studentLogs[0]?.protocolo === latestMatchingLog.protocolo
          ? latestMatchingLog
          : null

    if (compSource) {
      const origemRaw =
        compSource.origem ||
        (compSource.tipoAssinatura === 'institucional' ? 'gestao_alunos' : 'agenda_digital')
      comprovanteVigente = {
        protocolo: compSource.protocolo || null,
        assinanteNome: compSource.assinanteNome || null,
        assinanteParentesco: compSource.assinanteParentesco || null,
        dataHoraFormatada:
          compSource.dataHoraFormatada ||
          (compSource.dataHoraIso ? formatDateTimeSchoolBR(compSource.dataHoraIso) : null),
        origemLabel:
          origemRaw === 'gestao_alunos'
            ? 'Secretaria / Gestão Escolar'
            : 'App Impacto Edu (Agenda Digital)',
        observacoes: compSource.observacoes || null,
      }
    }

    const refSet = new Set(getStudentRefs(aluno))
    const autorizacoesEspeciaisHoje = specialRows
      .filter((c: any) => {
        if (!refSet.has(String(c.studentId || '').trim())) return false
        const callDate = String(c.calledAt || c.created_at || '').slice(0, 10) || today
        const vFrom =
          typeof c.validFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.validFrom)
            ? c.validFrom
            : callDate
        const vUntil =
          typeof c.validUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.validUntil)
            ? c.validUntil
            : vFrom
        return vFrom <= today && vUntil >= today
      })
      .map((c: any) => ({
        autorizadoPara: String(c.authorizedPerson || c.guardianName || 'Saída Especial').trim(),
        horarioPrevisto: c.targetTime || null,
        validoDe: c.validFrom || today,
        validoAte: c.validUntil || c.validFrom || today,
        observacao: c.notes || c.reason || null,
      }))

    const turmaRaw = String(aluno.turma || '').trim()
    const turmaNome = turmasMap.get(turmaRaw) || turmaRaw || 'Turma não informada'

    return {
      alunoId: String(aluno.id),
      nome: String(aluno.nome || ''),
      turma: turmaNome,
      autorizadoSairSozinho,
      statusLabel: autorizadoSairSozinho
        ? 'Autorizado(a) a sair sozinho(a)'
        : 'NÃO autorizado(a) a sair sozinho(a)',
      comprovanteVigente,
      autorizacoesEspeciaisHoje,
    }
  })

  await recordAtendimentoAudit({
    actorType: 'ai',
    actorName: params.assistantName,
    action: 'sair_sozinho_queried_by_ai',
    entityType: 'responsavel',
    entityId: String(family.responsavel.id),
    conversationId: params.conversationId,
    phoneE164: params.senderPhoneE164,
    summary: `Permissão de sair sozinho consultada via conversa para ${alunosResultados.map((a: any) => `${a.nome} (${a.autorizadoSairSozinho ? 'Autorizado' : 'Não autorizado'})`).join(', ')}`,
    payload: {
      responsavelId: String(family.responsavel.id),
      alunos: alunosResultados.map((a: any) => ({
        alunoId: a.alunoId,
        autorizadoSairSozinho: a.autorizadoSairSozinho,
      })),
    },
    lgpdSensitive: true,
  }).catch(() => {})

  return {
    ok: true,
    status: 'ok',
    responsavelId: String(family.responsavel.id),
    responsavelNome: String(family.responsavel.nome || ''),
    dataReferencia: today,
    alunos: alunosResultados,
    comoAlterar:
      'Para autorizar ou revogar a saída desacompanhada a qualquer momento, acesse o app Impacto Edu em Meu Perfil > Responsáveis > Autorização de Saída Sozinho(a), preencha o CPF e faça a assinatura digital na tela (ou solicite na Secretaria).',
  }
}
