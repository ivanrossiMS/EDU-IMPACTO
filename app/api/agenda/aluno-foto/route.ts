import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { resolveUserRole, resolveFamilyScope } from '@/lib/server/authGuard'
import { createAdminClient } from '@/lib/server/supabaseServerFactory'
import { invalidateAlunosCache } from '@/lib/server/turmasGruposCache'
import { clearPerfilAcessoCache } from '@/lib/server/perfilAcessoCache'
import { invalidateServerPhotoCache } from '@/lib/server/studentPhotoServerCache'
import { isStudentAccessBlocked } from '@/lib/server/studentStatusHelper'
import { syncStudentToDevices } from '@/lib/portariaSync'
import { resolveInitialStatusForReplacedPhoto } from '@/lib/server/portariaFotoStatusSync'
import { isValidStudentPhoto } from '@/lib/utils'
import { SCHOOL_TIMEZONE, formatDateTimeSchoolBR, maskCpfDisplay } from '@/lib/autorizacoes/saidaSozinhoUtils'

export const dynamic = 'force-dynamic'

const MAX_PHOTO_BYTES = 1.5 * 1024 * 1024 // 1.5MB decoded limit
const ALLOWED_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i

async function findStudentByRef(supabase: any, rawRef: string) {
  const cleanRef = String(rawRef || '').trim()
  if (!cleanRef) return null

  const selectFields = 'id, nome, matricula, turma, status, email, foto, foto_url, dados'

  const { data: byId } = await supabase
    .from('alunos')
    .select(selectFields)
    .eq('id', cleanRef)
    .maybeSingle()

  if (byId) return byId

  const { data: byMat } = await supabase
    .from('alunos')
    .select(selectFields)
    .eq('matricula', cleanRef)
    .maybeSingle()

  if (byMat) return byMat

  const { data: byCodigo } = await supabase
    .from('alunos')
    .select(selectFields)
    .filter('dados->>codigo', 'eq', cleanRef)
    .maybeSingle()

  return byCodigo || null
}

function validateIncomingDataUrl(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Formato de imagem inválido.' }
  }

  const trimmed = raw.trim()
  const match = ALLOWED_DATA_URL_RE.exec(trimmed)
  if (!match) {
    return { ok: false, error: 'A imagem deve estar em formato JPEG, PNG ou WebP.' }
  }

  const normalizedMime = match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase()
  const cleanBase64 = match[2].replace(/\s+/g, '')
  const normalizedDataUrl = `data:image/${normalizedMime};base64,${cleanBase64}`

  if (!isValidStudentPhoto(normalizedDataUrl)) {
    return { ok: false, error: 'A imagem selecionada é inválida ou está corrompida.' }
  }

  const approxBytes = Math.floor((cleanBase64.length * 3) / 4)
  if (approxBytes > MAX_PHOTO_BYTES) {
    return { ok: false, error: 'A imagem processada excede o limite de 1,5 MB.' }
  }

  return { ok: true, value: normalizedDataUrl }
}

const MAX_AUDIT_PHOTO_LEN = 450_000

async function resolvePhotoActorContext(
  supabase: any,
  user: any,
  dbUser: any,
  isStaff: boolean,
  perfil: string,
  cargo: string,
  student: any,
  familyScope: { alunoIds: Set<string>; responsavelIds: Set<string> } | null
) {
  if (isStaff && dbUser) {
    return {
      atorTipo: 'staff' as const,
      origem: 'gestao_escolar' as const,
      responsavelId: '',
      nome: String(dbUser.nome || user.user_metadata?.nome || user.email || 'Equipe Escolar').trim(),
      email: String(dbUser.email || user.email || '').trim(),
      telefone: String(dbUser.dados?.telefone || dbUser.dados?.celular || '').trim(),
      parentesco: String(dbUser.cargo || dbUser.perfil || 'Secretaria / Gestão').trim(),
      cpfMascarado: maskCpfDisplay(dbUser.dados?.cpf),
    }
  }

  const responsavelIds = familyScope?.responsavelIds ?? new Set<string>()
  const lowerCargo = String(cargo || user?.user_metadata?.cargo || '').trim().toLowerCase()
  const lowerPerfil = String(perfil || user?.user_metadata?.perfil || '').trim().toLowerCase()
  const isStudentAccount =
    responsavelIds.size === 0 &&
    (lowerCargo === 'aluno' || lowerPerfil === 'aluno' || Boolean(user?.user_metadata?.aluno_id))

  if (isStudentAccount || responsavelIds.size === 0) {
    return {
      atorTipo: 'aluno' as const,
      origem: 'agenda_digital' as const,
      responsavelId: '',
      nome: String(user.user_metadata?.nome || student?.nome || user.email || 'Aluno').trim(),
      email: String(user.email || student?.email || '').trim(),
      telefone: String(student?.dados?.telefone || student?.dados?.celular || '').trim(),
      parentesco: 'Próprio Aluno',
      cpfMascarado: '',
    }
  }

  const respIdList = Array.from(responsavelIds)
  const studentRefs = [
    student.id,
    student.matricula,
    student.dados?.codigo,
    student.dados?.matricula,
  ]
    .filter(Boolean)
    .map((v: any) => String(v).trim())

  const [respRowsRes, linksRes] = await Promise.all([
    supabase
      .from('responsaveis')
      .select('id, auth_id, nome, email, telefone, proibido, dados')
      .in('id', respIdList),
    supabase
      .from('aluno_responsavel')
      .select('responsavel_id, parentesco')
      .in('aluno_id', studentRefs)
      .in('responsavel_id', respIdList),
  ])

  const respRows = respRowsRes.data || []
  const links = linksRes.data || []
  const metaRespId = String(user?.user_metadata?.responsavel_id || '').trim()
  const userAuthId = String(user?.id || '').trim()
  const userEmail = String(user?.email || '').trim().toLowerCase()
  const activeResps = respRows.filter((r: any) => r && r.proibido !== true && r.dados?.proibido !== true)
  const preferredResp =
    activeResps.find((r: any) => metaRespId && String(r.id).trim() === metaRespId) ||
    activeResps.find(
      (r: any) =>
        userAuthId &&
        (String(r.auth_id || '').trim() === userAuthId ||
          String(r.dados?.auth_id || '').trim() === userAuthId ||
          String(r.id).trim() === userAuthId)
    ) ||
    activeResps.find(
      (r: any) =>
        userEmail &&
        (String(r.email || '').trim().toLowerCase() === userEmail ||
          String(r.dados?.email || '').trim().toLowerCase() === userEmail)
    ) ||
    activeResps[0] ||
    respRows[0] ||
    null

  if (!preferredResp) {
    return {
      atorTipo: 'responsavel' as const,
      origem: 'agenda_digital' as const,
      responsavelId: '',
      nome: String(user.user_metadata?.nome || user.email || 'Responsável').trim(),
      email: String(user.email || '').trim(),
      telefone: '',
      parentesco: 'Responsável Legal',
      cpfMascarado: '',
    }
  }

  const matchedLink = links.find((l: any) => String(l.responsavel_id).trim() === String(preferredResp.id).trim())
  const rawPhone =
    preferredResp.telefone ||
    preferredResp.dados?.telefone ||
    preferredResp.dados?.celular ||
    preferredResp.dados?.whatsapp ||
    ''
  const resolvedEmail = String(
    preferredResp.email || preferredResp.dados?.email || user.email || ''
  ).trim()

  return {
    atorTipo: 'responsavel' as const,
    origem: 'agenda_digital' as const,
    responsavelId: String(preferredResp.id),
    nome: String(preferredResp.nome || user.user_metadata?.nome || user.email || 'Responsável Legal').trim(),
    email: resolvedEmail.endsWith('@impactoedu.local') ? '' : resolvedEmail,
    telefone: String(rawPhone || '').trim(),
    parentesco: String(matchedLink?.parentesco || preferredResp.dados?.parentesco || 'Responsável Legal').trim(),
    cpfMascarado: maskCpfDisplay(preferredResp.dados?.cpf),
  }
}

export async function POST(request: Request) {
  const { user, dbUser, isStaff, perfil, cargo, errorResponse } = await resolveUserRole(request)
  if (errorResponse || !user) {
    return errorResponse || NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const alunoIdRaw = body?.alunoId ?? body?.aluno_id

    if (!alunoIdRaw) {
      return NextResponse.json({ error: 'alunoId é obrigatório.' }, { status: 400 })
    }

    const validation = validateIncomingDataUrl(body?.foto)
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }
    const nextFoto = validation.value

    const supabase = createAdminClient()
    const student = await findStudentByRef(supabase, String(alunoIdRaw))
    if (!student) {
      return NextResponse.json({ error: 'Aluno não encontrado.' }, { status: 404 })
    }

    let familyScope: { alunoIds: Set<string>; responsavelIds: Set<string> } | null = null
    if (!isStaff) {
      if (isStudentAccessBlocked(student)) {
        return NextResponse.json(
          { error: 'Acesso bloqueado: matrícula do aluno encontra-se inativa.' },
          { status: 403 }
        )
      }

      familyScope = await resolveFamilyScope(user)
      const studentIdStr = String(student.id).trim()
      const matriculaStr = student.matricula ? String(student.matricula).trim() : ''
      const codigoStr = student.dados?.codigo ? String(student.dados.codigo).trim() : ''

      const hasAccess =
        familyScope.alunoIds.has(studentIdStr) ||
        (matriculaStr !== '' && familyScope.alunoIds.has(matriculaStr)) ||
        (codigoStr !== '' && familyScope.alunoIds.has(codigoStr))

      if (!hasAccess) {
        return NextResponse.json(
          { error: 'Acesso negado: você não possui permissão para alterar a foto deste aluno.' },
          { status: 403 }
        )
      }
    }

    const actor = await resolvePhotoActorContext(supabase, user, dbUser, isStaff, perfil, cargo, student, familyScope)

    const now = new Date()
    const nowIso = now.toISOString()
    const dataHoraFormatada = formatDateTimeSchoolBR(nowIso)
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIMEZONE })
      .format(now)
      .replace(/-/g, '')
    const hashShort = crypto
      .createHash('sha256')
      .update(`${student.id}|${actor.responsavelId || user.id}|${nowIso}|${nextFoto.slice(0, 64)}`)
      .digest('hex')
      .slice(0, 6)
      .toUpperCase()
    const protocolo = `IMP-FOTO-${ymd}-${hashShort}`

    const existingDados = student.dados && typeof student.dados === 'object' ? student.dados : {}
    const previousCandidates = [
      student.foto,
      student.foto_url,
      existingDados.foto,
      existingDados.fotoUrl,
      existingDados.avatarUrl,
    ]
    const previousFoto = previousCandidates.find((c) => isValidStudentPhoto(c)) || null

    const initialBiometriaStatus = await resolveInitialStatusForReplacedPhoto(student, nowIso)

    const initialRevisao = {
      status: isStaff ? 'aprovada' : 'pendente_revisao',
      ...(isStaff ? { por: actor.nome, em: nowIso, motivo: 'Atualização direta pela equipe escolar' } : {}),
    }

    const nextDados = {
      ...existingDados,
      foto: nextFoto,
      foto_url: null,
      fotoUrl: null,
      avatarUrl: null,
      fotoAtualizadaEm: nowIso,
      fotoAtualizadaPor: actor.nome,
      fotoAtualizadaPorTipo: actor.atorTipo,
      fotoAtualizadaParentesco: actor.parentesco,
      fotoAtualizadaProtocolo: protocolo,
      fotoRevisao: initialRevisao,
      fotoBiometriaStatus: initialBiometriaStatus,
    }

    const { error: updateErr } = await supabase
      .from('alunos')
      .update({
        foto: nextFoto,
        foto_url: null,
        dados: nextDados,
        updated_at: nowIso,
      })
      .eq('id', student.id)

    if (updateErr) {
      throw new Error(updateErr.message)
    }

    // Invalida todos os caches do servidor para refletir imediatamente em /academico/alunos e Agenda Digital
    invalidateAlunosCache()
    clearPerfilAcessoCache(String(student.id))
    invalidateServerPhotoCache(String(student.id))
    if (student.matricula && String(student.matricula) !== String(student.id)) {
      clearPerfilAcessoCache(String(student.matricula))
      invalidateServerPhotoCache(String(student.matricula))
    }
    if (student.dados?.codigo) {
      clearPerfilAcessoCache(String(student.dados.codigo))
      invalidateServerPhotoCache(String(student.dados.codigo))
    }

    // Registra auditoria completa (com snapshot antes/depois para conferência visual)
    try {
      const clientIp =
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        request.headers.get('x-real-ip') ||
        '127.0.0.1'
      const userAgent = request.headers.get('user-agent') || 'Browser'

      await supabase.from('logs_auditoria').insert({
        tabela_nome: 'alunos_foto',
        registro_id: String(student.id),
        acao: 'ATUALIZAR_FOTO_ALUNO',
        dados_antigos: {
          possuiFotoAnterior: Boolean(previousFoto),
          fotoAnterior:
            previousFoto && previousFoto.length <= MAX_AUDIT_PHOTO_LEN ? previousFoto : null,
        },
        dados_novos: {
          protocolo,
          alunoId: String(student.id),
          alunoNome: String(student.nome || ''),
          alunoMatricula: String(student.matricula || existingDados.codigo || ''),
          alunoTurma: String(student.turma || existingDados.turma || ''),
          possuiFoto: Boolean(nextFoto),
          fotoAnteriorPresente: Boolean(previousFoto),
          fotoNova: nextFoto.length <= MAX_AUDIT_PHOTO_LEN ? nextFoto : null,
          atualizadoPor: actor.nome,
          atualizadoPorTipo: actor.atorTipo,
          atualizadoPorParentesco: actor.parentesco,
          atualizadoPorEmail: actor.email,
          atualizadoPorTelefone: actor.telefone,
          atualizadoPorCpfMascarado: actor.cpfMascarado,
          responsavelId: actor.responsavelId,
          origem: actor.origem,
          dataHoraIso: nowIso,
          dataHoraFormatada,
          revisao: initialRevisao,
          ip: clientIp,
          user_agent: userAgent,
        },
        usuario_id: user.id,
        data_hora: nowIso,
      })
    } catch (auditErr: any) {
      console.warn('[AlunoFoto Audit Warning]:', auditErr?.message || auditErr)
    }

    // Se o aluno tiver conta própria exclusivamente de Aluno no Auth (dados.auth_id),
    // sincroniza apenas URL curta sem jamais sobrescrever contas de colaborador, responsável ou do próprio solicitante.
    if (existingDados.auth_id && (!isStaff || String(existingDados.auth_id) !== String(user.id))) {
      try {
        const targetAuthId = String(existingDados.auth_id)
        const isShortUrl = !nextFoto.startsWith('data:') && nextFoto.length <= 500
        if (isShortUrl) {
          const { data: existingAuth } = await supabase.auth.admin.getUserById(targetAuthId)
          const authUser = existingAuth?.user
          const meta = authUser?.user_metadata || {}
          const appMeta = authUser?.app_metadata || {}
          const isStrictStudentAuth = Boolean(
            authUser &&
            appMeta.role_type === 'aluno' &&
            !meta.colaborador_id &&
            !meta.system_user_id &&
            !meta.responsavel_id
          )
          if (isStrictStudentAuth) {
            const [{ data: sysMatch }, { data: respMatch }] = await Promise.all([
              supabase.from('system_users').select('id').eq('auth_id', targetAuthId).limit(1).maybeSingle(),
              supabase.from('responsaveis').select('id').eq('auth_id', targetAuthId).limit(1).maybeSingle(),
            ])
            if (!sysMatch && !respMatch) {
              await supabase.auth.admin.updateUserById(targetAuthId, {
                user_metadata: { ...meta, foto: nextFoto },
              })
            }
          }
        }
      } catch (authSyncErr: any) {
        console.warn('[AlunoFoto Auth Sync Warning]:', authSyncErr?.message || authSyncErr)
      }
    }

    // Enfileira e tenta sincronização com catracas da portaria
    await Promise.race([
      syncStudentToDevices(String(student.id), 'update').catch((err) => {
        console.error('[AlunoFoto Portaria Sync Error]:', err?.message || err)
      }),
      new Promise((resolve) => setTimeout(resolve, 3800)),
    ])

    // Reconsulta caso a catraca tenha respondido sincronamente na rede local (aceite ou recusa biométrica)
    const { data: refreshedStudent } = await supabase
      .from('alunos')
      .select('dados')
      .eq('id', student.id)
      .maybeSingle()
    const latestBiometriaStatus = refreshedStudent?.dados?.fotoBiometriaStatus ?? null

    return NextResponse.json(
      {
        success: true,
        foto: nextFoto,
        fotoBiometriaStatus: latestBiometriaStatus,
        aluno: {
          id: student.id,
          nome: student.nome,
          matricula: student.matricula || existingDados.codigo || '',
          fotoBiometriaStatus: latestBiometriaStatus,
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    )
  } catch (err: any) {
    console.error('[POST /api/agenda/aluno-foto Error]:', err)
    return NextResponse.json(
      { error: err?.message || 'Não foi possível salvar a foto do aluno.' },
      { status: 500 }
    )
  }
}
