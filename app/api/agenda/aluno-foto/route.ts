import { NextResponse } from 'next/server'
import { resolveUserRole, resolveFamilyScope } from '@/lib/server/authGuard'
import { createAdminClient } from '@/lib/server/supabaseServerFactory'
import { invalidateAlunosCache } from '@/lib/server/turmasGruposCache'
import { clearPerfilAcessoCache } from '@/lib/server/perfilAcessoCache'
import { invalidateServerPhotoCache } from '@/lib/server/studentPhotoServerCache'
import { isStudentAccessBlocked } from '@/lib/server/studentStatusHelper'
import { syncStudentToDevices } from '@/lib/portariaSync'
import { isValidStudentPhoto } from '@/lib/utils'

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

export async function POST(request: Request) {
  const { user, dbUser, isStaff, errorResponse } = await resolveUserRole(request)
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

    if (!isStaff) {
      if (isStudentAccessBlocked(student)) {
        return NextResponse.json(
          { error: 'Acesso bloqueado: matrícula do aluno encontra-se inativa.' },
          { status: 403 }
        )
      }

      const { alunoIds } = await resolveFamilyScope(user)
      const studentIdStr = String(student.id).trim()
      const matriculaStr = student.matricula ? String(student.matricula).trim() : ''
      const codigoStr = student.dados?.codigo ? String(student.dados.codigo).trim() : ''

      const hasAccess =
        alunoIds.has(studentIdStr) ||
        (matriculaStr !== '' && alunoIds.has(matriculaStr)) ||
        (codigoStr !== '' && alunoIds.has(codigoStr))

      if (!hasAccess) {
        return NextResponse.json(
          { error: 'Acesso negado: você não possui permissão para alterar a foto deste aluno.' },
          { status: 403 }
        )
      }
    }

    const nowIso = new Date().toISOString()
    const existingDados = student.dados && typeof student.dados === 'object' ? student.dados : {}
    const nextDados = {
      ...existingDados,
      foto: nextFoto,
      foto_url: null,
      fotoUrl: null,
      avatarUrl: null,
      fotoAtualizadaEm: nowIso,
      fotoAtualizadaPor: String(dbUser?.nome || user.user_metadata?.nome || user.email || 'Usuário'),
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

    // Registra auditoria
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
        dados_novos: {
          alunoId: String(student.id),
          alunoNome: String(student.nome || ''),
          alunoMatricula: String(student.matricula || existingDados.codigo || ''),
          possuiFoto: Boolean(nextFoto),
          atualizadoPor: String(dbUser?.nome || user.user_metadata?.nome || user.email || ''),
          atualizadoPorEmail: String(dbUser?.email || user.email || ''),
          origem: 'agenda_digital',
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

    return NextResponse.json(
      {
        success: true,
        foto: nextFoto,
        aluno: {
          id: student.id,
          nome: student.nome,
          matricula: student.matricula || existingDados.codigo || '',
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
