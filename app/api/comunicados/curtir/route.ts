import { NextResponse, after } from 'next/server'
import { resolveUserRole, resolveFamilyScope, isAdminStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { checkResponsavelRelationship, getColaboradorIds } from '@/lib/server/notificationHelper'
import { sendAgendaPushNotification } from '@/lib/server/agendaNotifications'
import {
  ComunicadoCurtida,
  normalizeCurtidasList,
  buildCandidateViewerIds,
  isCurtidaFromViewer,
} from '@/lib/comunicadosCurtidasUtils'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const roleCtx = await resolveUserRole(request)
  if (roleCtx.errorResponse || !roleCtx.user) {
    return roleCtx.errorResponse || NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  const { user, dbUser, isStaff, isFamilyOrStudent } = roleCtx

  try {
    const body = await request.json()
    const comunicadoId = String(body?.comunicadoId || body?.comunicado_id || '').trim()
    const rawAlunoId = body?.alunoId ? String(body.alunoId).trim() : ''
    const cleanAlunoId = rawAlunoId.replace(/^(a_|_ALU|_)/i, '').trim()

    if (!comunicadoId) {
      return NextResponse.json({ error: 'comunicadoId é obrigatório' }, { status: 400 })
    }

    const adminClient = getAdminClient()

    // Se for família/aluno e informou alunoId, valida o vínculo (anti-IDOR)
    let familyScope = { alunoIds: new Set<string>(), responsavelIds: new Set<string>() }
    const hasDualRole = Boolean(user.user_metadata?.hasDualRole || user.user_metadata?.responsavel_id)
    const treatingAsFamily = isFamilyOrStudent || (Boolean(cleanAlunoId) && (hasDualRole || !isStaff))

    if (treatingAsFamily) {
      familyScope = await resolveFamilyScope(user)
      if (cleanAlunoId) {
        const checkId = user.app_metadata?.responsavel_id || user.app_metadata?.aluno_id || user.id
        const hasAccess =
          familyScope.alunoIds.has(cleanAlunoId) ||
          (await checkResponsavelRelationship(checkId, cleanAlunoId, user.email))
        if (!hasAccess) {
          return NextResponse.json({ error: 'Acesso negado para este aluno.' }, { status: 403 })
        }
      }
    }

    const { data: comRow, error: fetchErr } = await adminClient
      .from('comunicados')
      .select('id, titulo, autor, destino, created_at, dados')
      .eq('id', comunicadoId)
      .maybeSingle()

    if (fetchErr || !comRow) {
      return NextResponse.json({ error: 'Comunicado não encontrado' }, { status: 404 })
    }

    if (treatingAsFamily && (comRow.destino === 'interno' || comRow.destino === 'funcionarios')) {
      return NextResponse.json({ error: 'Acesso negado a este comunicado.' }, { status: 403 })
    }

    // Resolve identidade canônica e possíveis aliases do usuário logado
    const isViewerStudent = Boolean(
      treatingAsFamily &&
      (
        roleCtx.perfil?.toLowerCase() === 'aluno' ||
        roleCtx.cargo?.toLowerCase() === 'aluno' ||
        (user.user_metadata?.aluno_id && !user.user_metadata?.responsavel_id && roleCtx.cargo !== 'Responsável')
      )
    )

    const primaryRespId =
      (user.user_metadata?.responsavel_id ? String(user.user_metadata.responsavel_id).trim() : '') ||
      Array.from(familyScope.responsavelIds)[0] ||
      ''
    const primaryAlunoId =
      cleanAlunoId ||
      (user.user_metadata?.aluno_id ? String(user.user_metadata.aluno_id).trim() : '') ||
      Array.from(familyScope.alunoIds)[0] ||
      ''

    let actorId = String(user.id)
    let actorType: ComunicadoCurtida['user_type'] = 'responsavel'

    if (isStaff && !treatingAsFamily) {
      actorId = String(dbUser?.id || user.user_metadata?.colaborador_id || user.id)
      actorType = isAdminStaff(roleCtx) ? 'admin' : 'colaborador'
    } else if (isViewerStudent) {
      actorId = primaryAlunoId || String(user.id)
      actorType = 'aluno'
    } else {
      actorId = primaryRespId || String(user.id)
      actorType = 'responsavel'
    }

    const actorName = String(
      dbUser?.nome ||
      user.user_metadata?.nome ||
      user.user_metadata?.name ||
      user.email ||
      'Usuário'
    ).trim()

    const candidateSet = buildCandidateViewerIds(
      isStaff && !treatingAsFamily
        ? [
            actorId,
            user.id,
            dbUser?.id,
            dbUser?.auth_id,
            dbUser?.dados?.colaborador_id,
            user.user_metadata?.colaborador_id,
            user.user_metadata?.system_user_id,
          ]
        : [
            actorId,
            user.id,
            primaryRespId,
            ...Array.from(familyScope.responsavelIds),
            ...(isViewerStudent ? [primaryAlunoId, ...Array.from(familyScope.alunoIds)] : []),
          ]
    )

    const dados = (comRow.dados && typeof comRow.dados === 'object') ? { ...comRow.dados } : {}
    const existingCurtidas = normalizeCurtidasList(dados.curtidas)
    const alreadyLiked = existingCurtidas.some(entry => isCurtidaFromViewer(entry, candidateSet))

    let nextCurtidas: ComunicadoCurtida[]
    let liked: boolean

    if (alreadyLiked) {
      nextCurtidas = existingCurtidas.filter(entry => !isCurtidaFromViewer(entry, candidateSet))
      liked = false
    } else {
      const newEntry: ComunicadoCurtida = {
        user_id: actorId,
        user_name: actorName,
        user_type: actorType,
        aluno_id: cleanAlunoId || null,
        created_at: new Date().toISOString(),
      }
      nextCurtidas = [...existingCurtidas, newEntry]
      liked = true
    }

    dados.curtidas = nextCurtidas

    const { error: updateErr } = await adminClient
      .from('comunicados')
      .update({
        dados,
        updated_at: new Date().toISOString(),
      })
      .eq('id', comunicadoId)

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 400 })
    }

    const sanitizedCurtidas = treatingAsFamily && !isStaff
      ? nextCurtidas.filter(entry => isCurtidaFromViewer(entry, candidateSet))
      : nextCurtidas

    // Disparar notificação push exclusiva para o remetente (autor) quando houver curtida
    if (liked) {
      after(async () => {
        try {
          const rawAutorId =
            dados.autorId ||
            dados.autor_id ||
            dados.authorId ||
            dados.colaborador_id ||
            null
          const rawAutorName = String(comRow.autor || dados.autor || dados.autorNome || '').trim()

          const candidateAutorTokens = new Set<string>()
          if (rawAutorId) {
            candidateAutorTokens.add(String(rawAutorId).trim())
          }

          // Se o comunicado não tiver autorId explícito, resolve pelo nome em funcionarios/system_users
          if (candidateAutorTokens.size === 0 && rawAutorName) {
            const [{ data: byNameFunc }, { data: byNameSys }] = await Promise.all([
              adminClient.from('funcionarios').select('id, email, dados').ilike('nome', rawAutorName).limit(5),
              adminClient.from('system_users').select('id, auth_id, email, dados').ilike('nome', rawAutorName).limit(5),
            ])
            byNameFunc?.forEach((f: any) => {
              if (f.id) candidateAutorTokens.add(String(f.id))
              if (f.dados?.auth_id) candidateAutorTokens.add(String(f.dados.auth_id))
              if (f.email) candidateAutorTokens.add(String(f.email).toLowerCase())
            })
            byNameSys?.forEach((u: any) => {
              if (u.id) candidateAutorTokens.add(String(u.id))
              if (u.auth_id) candidateAutorTokens.add(String(u.auth_id))
              if (u.dados?.colaborador_id) candidateAutorTokens.add(String(u.dados.colaborador_id))
              if (u.email) candidateAutorTokens.add(String(u.email).toLowerCase())
            })
          }

          if (candidateAutorTokens.size === 0) return

          const resolvedAutorIds = await getColaboradorIds(Array.from(candidateAutorTokens))
          const allAutorTargetIds = Array.from(
            new Set([
              ...resolvedAutorIds,
              ...Array.from(candidateAutorTokens).map(String),
            ])
          ).filter(Boolean)

          // Nunca notificar o próprio remetente se ele curtiu o próprio comunicado
          const normName = (s?: string | null) =>
            String(s || '')
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase()
              .trim()

          const selfIds = new Set<string>(
            [
              String(user.id),
              dbUser?.id ? String(dbUser.id) : null,
              dbUser?.auth_id ? String(dbUser.auth_id) : null,
              dbUser?.email ? String(dbUser.email).toLowerCase() : null,
              user.email ? String(user.email).toLowerCase() : null,
              user.user_metadata?.colaborador_id ? String(user.user_metadata.colaborador_id) : null,
              user.user_metadata?.system_user_id ? String(user.user_metadata.system_user_id) : null,
              actorId,
            ]
              .filter(Boolean)
              .map(v => String(v).toLowerCase().trim())
          )
          const selfNames = new Set<string>(
            [dbUser?.nome, user.user_metadata?.nome, user.user_metadata?.name, actorName]
              .map(normName)
              .filter(Boolean)
          )

          const targetUserIds = allAutorTargetIds.filter(
            id => !selfIds.has(String(id).toLowerCase().trim())
          )
          const isSelfInteraction =
            targetUserIds.length === 0 ||
            allAutorTargetIds.some(id => selfIds.has(String(id).toLowerCase().trim())) ||
            (Boolean(rawAutorName) && selfNames.has(normName(rawAutorName)))

          if (isSelfInteraction || targetUserIds.length === 0) return

          // Resolve nome amigável do usuário que curtiu (caso não esteja em dbUser/user_metadata)
          let displayLikerName = actorName
          if ((!displayLikerName || displayLikerName === 'Usuário' || displayLikerName.includes('@')) && treatingAsFamily) {
            if (isViewerStudent && primaryAlunoId) {
              const { data: aluRow } = await adminClient
                .from('alunos')
                .select('nome')
                .eq('id', primaryAlunoId)
                .maybeSingle()
              if (aluRow?.nome) displayLikerName = String(aluRow.nome).trim()
            } else if (primaryRespId) {
              const { data: respRow } = await adminClient
                .from('responsaveis')
                .select('nome')
                .eq('id', primaryRespId)
                .maybeSingle()
              if (respRow?.nome) displayLikerName = String(respRow.nome).trim()
            }
          }

          // Para relatórios individuais (AD-COM-REL-STU-*), aponta o deep link para o relatório consolidado do remetente
          let resolvedNavComunicadoId = comunicadoId
          if (comunicadoId.startsWith('AD-COM-REL-STU-') && rawAutorId) {
            const baseDate = comRow.created_at ? new Date(comRow.created_at).getTime() : 0
            if (baseDate > 0) {
              const minTime = new Date(baseDate - 15000).toISOString()
              const maxTime = new Date(baseDate + 15000).toISOString()
              const { data: parentCom } = await adminClient
                .from('comunicados')
                .select('id')
                .eq('dados->>autorId', String(rawAutorId))
                .not('id', 'like', 'AD-COM-REL-STU-%')
                .like('id', 'AD-COM-REL-%')
                .gte('created_at', minTime)
                .lte('created_at', maxTime)
                .limit(1)
                .maybeSingle()
              if (parentCom?.id) {
                resolvedNavComunicadoId = String(parentCom.id)
              }
            }
          }

          const tituloDisplay = String(comRow.titulo || dados.titulo || 'Comunicado').trim()
          const isRelatorio =
            comunicadoId.startsWith('AD-COM-REL-') ||
            dados.tipo === 'relatório' ||
            tituloDisplay.toLowerCase().includes('relatório')

          const minuteBucket = Math.floor(Date.now() / 60000)
          const interactionId = `comunicado_like_${comunicadoId}_${user.id}_${minuteBucket}`
          const collapseId = `com_like_${comunicadoId}_${user.id}`
          const targetUrl = `/agenda-digital/colaborador/comunicados?id=${resolvedNavComunicadoId}`

          await sendAgendaPushNotification({
            type: 'comunicados',
            itemId: interactionId,
            title: '❤️ Nova Curtida',
            message: isRelatorio
              ? `${displayLikerName} curtiu seu relatório "${tituloDisplay}".`
              : `${displayLikerName} curtiu seu comunicado "${tituloDisplay}".`,
            targetUserIds,
            targetUrl,
            collapseId,
            senderUserId: user.id,
            metadata: {
              is_like: true,
              action: 'like',
              perfil_destino: 'colaborador',
              item_id: String(resolvedNavComunicadoId),
              original_item_id: String(comunicadoId),
              rota: 'comunicados',
              targetUrl,
              sender_id: dbUser?.id || actorId || user.id,
              sender_auth_id: user.id,
              sender_name: displayLikerName,
              sender_email: dbUser?.email || user.email || null,
              sender_cargo: treatingAsFamily
                ? (isViewerStudent ? 'Aluno(a)' : 'Responsável (Família)')
                : (dbUser?.cargo || dbUser?.perfil || 'Colaborador(a)'),
              sender_type: treatingAsFamily
                ? (isViewerStudent ? 'aluno' : 'responsavel')
                : 'colaborador',
              ...(cleanAlunoId ? { aluno_id: cleanAlunoId } : {}),
            },
          })
        } catch (pushErr) {
          console.error('[Push Dispatch Error] Curtida Comunicado:', pushErr)
        }
      })
    }

    return NextResponse.json({
      ok: true,
      comunicadoId,
      liked,
      curtido_por_mim: liked,
      curtidas_count: nextCurtidas.length,
      curtidas: sanitizedCurtidas,
    })
  } catch (err: any) {
    console.error('[API Comunicados Curtir] Error:', err)
    return NextResponse.json({ error: err?.message || 'Erro ao curtir comunicado' }, { status: 500 })
  }
}
