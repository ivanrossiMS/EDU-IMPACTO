import { NextResponse, after } from 'next/server'
import { resolveUserRole, getAuthorizedAlunoIdsForUser } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { createProtectedClient } from '@/lib/server/supabaseAuthFactory'
import { getLoggedUserAccessStartDate } from '@/lib/server/visibility'
import { sendAgendaPushNotification } from '@/lib/server/agendaNotifications'
import { getResponsavelIdsForTargets } from '@/lib/server/notificationHelper'
import {
  notifyOcorrenciaToColaboradores,
  resolveAlunoRecordForOcorrencia,
} from '@/lib/server/ocorrenciasPushHelper'
import { getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'
import {
  getOcorrenciaAnexo,
  normalizeOcorrenciaRecord,
  parseOcorrenciaDados,
} from '@/lib/utils/ocorrenciaAnexo'
import { validarCPF } from '@/lib/contracts/sealUtils'
import {
  buildOcorrenciaAssinaturaDigital,
  verifyOcorrenciaAssinaturaDigital,
} from '@/lib/server/ocorrenciaAssinatura'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

export async function GET(request: Request) {
  const { user, isStaff, errorResponse } = await resolveUserRole(request)
  if (errorResponse || !user) return errorResponse!

  const supabase = await createProtectedClient();
  const { searchParams } = new URL(request.url)
  const alunoId = searchParams.get('aluno_id')
  const alunoIds = searchParams.get('aluno_ids')
  const turmaId = searchParams.get('turma_id') || searchParams.get('turma')
  const limitParam = searchParams.get('limit')
  const limit = limitParam ? parseInt(limitParam, 10) : (alunoId ? 500 : 1000)

  const allowedAlunoIds = !isStaff ? await getAuthorizedAlunoIdsForUser(user) : null
  const isAllowedStudent = (idVal: string) => {
    if (isStaff) return true
    if (!allowedAlunoIds) return false
    const clean = String(idVal).replace(/^a_?/, '').trim()
    const unpadded = clean.replace(/^0+/, '')
    return allowedAlunoIds.has(clean) || (Boolean(unpadded) && allowedAlunoIds.has(unpadded))
  }

  if (!isStaff && (!allowedAlunoIds || allowedAlunoIds.size === 0)) {
    return NextResponse.json([])
  }

  let query = supabase.from('ocorrencias').select('*')
  
  const accessStartDate = (alunoId || alunoIds) ? null : await getLoggedUserAccessStartDate(false, user)
  if (accessStartDate && !alunoId && !alunoIds) {
    query = query.gte('created_at', accessStartDate.toISOString())
  }

  query = query.order('created_at', { ascending: false })
  if (alunoId) {
    if (!isStaff && !isAllowedStudent(alunoId)) {
      return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 })
    }
    const cleanId = String(alunoId).replace(/^a_?/, '').trim()
    const unpaddedId = cleanId.replace(/^0+/, '')
    const idTokens = Array.from(new Set([alunoId.trim(), cleanId, unpaddedId].filter(Boolean)))
    const inTokens = `(${idTokens.map(t => `"${t.replace(/"/g, '')}"`).join(',')})`
    query = query.or(`aluno_id.in.${inTokens},dados->>aluno_id.in.${inTokens},dados->>alunoId.in.${inTokens}`)
  } else if (alunoIds) {
    let ids = alunoIds.split(',').map(id => id.trim()).filter(Boolean)
    if (!isStaff) {
      ids = ids.filter(isAllowedStudent)
      if (ids.length === 0) {
        return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 })
      }
    }
    const inList = `(${ids.join(',')})`
    query = query.or(`aluno_id.in.${inList},dados->>aluno_id.in.${inList},dados->>alunoId.in.${inList}`)
  } else if (!isStaff && allowedAlunoIds) {
    const ids = Array.from(allowedAlunoIds)
    const inList = `(${ids.join(',')})`
    query = query.or(`aluno_id.in.${inList},dados->>aluno_id.in.${inList},dados->>alunoId.in.${inList}`)
  } else if (turmaId) {
    const rawTokens = turmaId.split(',').map(id => id.trim()).filter(Boolean)
    if (rawTokens.length > 0) {
      const { supabaseServer } = await import('@/lib/supabaseServer')
      const { data: matchedTurmas } = await supabaseServer
        .from('turmas')
        .select('id, nome')
        .or(`id.in.(${rawTokens.join(',')}),nome.in.(${rawTokens.map(n => `"${n.replace(/"/g, '')}"`).join(',')})`)

      const allTokens = new Set<string>(rawTokens)
      if (matchedTurmas) {
        matchedTurmas.forEach(t => {
          if (t.id) allTokens.add(String(t.id))
          if (t.nome) allTokens.add(String(t.nome))
        })
      }
      const tokenList = Array.from(allTokens)
      const inList = `(${tokenList.map(t => `"${t.replace(/"/g, '')}"`).join(',')})`
      query = query.or(`dados->>turma.in.${inList},turma.in.${inList}`)
    }
  }

  query = query.limit(limit)

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const ocorrencias = data || [];
  
  // Buscar nomes das turmas via cache em memória (TTL 60s) com fallback para supabaseServer
  const turmaIds = [...new Set(ocorrencias.map(o => o.dados?.turma).filter(Boolean))];
  let turmasDict: Record<string, string> = {};
  if (turmaIds.length > 0) {
    const { allTurmas } = await getCachedTurmasAndGrupos();
    (allTurmas || []).forEach(t => {
      if (t?.id && t?.nome) turmasDict[t.id] = t.nome;
    });
    const missingIds = turmaIds.filter(id => !turmasDict[id]);
    if (missingIds.length > 0) {
      const { supabaseServer } = await import('@/lib/supabaseServer');
      const { data: turmasData } = await supabaseServer
        .from('turmas')
        .select('id, nome')
        .in('id', missingIds);
        
      if (turmasData) {
        turmasData.forEach(t => {
          turmasDict[t.id] = t.nome;
        });
      }
    }
  }

  return NextResponse.json(
    ocorrencias.map(row => {
      const normalized = normalizeOcorrenciaRecord(row, turmasDict)
      if (normalized.assinatura_digital) {
        const check = verifyOcorrenciaAssinaturaDigital(normalized)
        return {
          ...normalized,
          assinatura_integridade_ok: check.valid,
        }
      }
      return normalized
    })
  )
}

export async function POST(request: Request) {
  const { user, dbUser, cargo, perfil, isStaff, errorResponse } = await resolveUserRole(request)
  if (errorResponse || !user) return errorResponse!

  const senderName =
    dbUser?.nome ||
    user.user_metadata?.nome ||
    user.user_metadata?.name ||
    (user.email && !user.email.endsWith('@impactoedu.local') ? user.email.split('@')[0] : (isStaff ? 'Colaborador' : 'Responsável'))
  const senderCargo = cargo || perfil || dbUser?.cargo || dbUser?.perfil || (isStaff ? 'Colaborador(a)' : 'Responsável')
  const senderFoto = dbUser?.dados?.foto || dbUser?.dados?.avatar || user.user_metadata?.foto || null
  const effectiveSenderId = dbUser?.id || user.id

  const supabase = await createProtectedClient();
  try {
    const body = await request.json()
    if (Array.isArray(body)) {
      if (!isStaff) {
        return NextResponse.json({ error: 'Acesso negado para lançamento em lote de ocorrências.' }, { status: 403 })
      }
      if (body.length === 0) return NextResponse.json({ ok: true, count: 0 })
      const rows = body.map(o => buildRow(o, senderName, effectiveSenderId))
      const { error } = await supabase.from('ocorrencias').upsert(rows)
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })

      // Disparar push em background para não bloquear o response (batch)
      after(async () => {
        const allPushPromises: Promise<any>[] = []
        const { supabaseServer } = await import('@/lib/supabaseServer')
        for (const row of rows) {
          const alunoInfo = row.aluno_id
            ? await resolveAlunoRecordForOcorrencia(String(row.aluno_id), supabaseServer)
            : null
          if (!alunoInfo?.alunoAtivo) {
            console.info(
              `[Ocorrencias] Push ignorado no lançamento em lote: aluno ${row.aluno_id || 'sem ID'} não está ativo (${alunoInfo?.alunoStatus || 'inativo'}).`
            )
            continue
          }

          let nomeAluno = (row.dados as any)?.alunoNome || alunoInfo.alunoNome || ''
          if (!nomeAluno) nomeAluno = 'o aluno'
          const rowDados = (row.dados || {}) as any
          const rowSenderName =
            (rowDados.responsavel && rowDados.responsavel !== 'Colaborador')
              ? rowDados.responsavel
              : (rowDados.registradoPor || senderName)
          const rowSenderId = rowDados.usuarioId || effectiveSenderId
          const turmaLabel = rowDados.turmaNome || rowDados.turma || ''

          const parentIds = await getResponsavelIdsForTargets({ targetStudents: [row.aluno_id] })
          const cleanParentIds = Array.from(new Set(parentIds)).filter(Boolean)
          if (cleanParentIds.length > 0) {
            allPushPromises.push(
              sendAgendaPushNotification({
                type: 'ocorrencias',
                itemId: String(row.id),
                senderUserId: user.id,
                title: '⚠️ Aviso de Ocorrência',
                message: `Uma nova ocorrência foi registrada para ${nomeAluno}. Acesse para ver os detalhes.`,
                targetUserIds: cleanParentIds,
                targetUrl: `/agenda-digital/${row.aluno_id}/ocorrencias?id=${row.id}`,
                metadata: {
                  aluno_id: String(row.aluno_id),
                  perfil_destino: 'familiar',
                  item_id: String(row.id),
                  rota: 'ocorrencias',
                  sender_id: rowSenderId,
                  sender_auth_id: user.id,
                  sender_name: rowSenderName,
                  sender_email: dbUser?.email || user.email || null,
                  sender_cargo: rowDados.autorCargo || senderCargo,
                  sender_foto: rowDados.autorFoto || senderFoto,
                }
              }).catch(err => console.error('Ocorrencia Parent Push Error:', err))
            )
          }

          // Notificar os colaboradores marcados nas configurações de ocorrências
          allPushPromises.push(
            notifyOcorrenciaToColaboradores({
              action: 'nova_ocorrencia',
              ocorrenciaId: String(row.id),
              alunoId: String(row.aluno_id),
              alunoNome: nomeAluno,
              turmaNome: turmaLabel,
              senderUserId: user.id,
              senderId: rowSenderId,
              senderName: rowSenderName,
              senderEmail: dbUser?.email || user.email || null,
              senderCargo: rowDados.autorCargo || senderCargo,
              senderFoto: rowDados.autorFoto || senderFoto,
            }).catch(err => console.error('Ocorrencia Colab Push Error:', err))
          )
        }
        await Promise.allSettled(allPushPromises)
      })

      return NextResponse.json({ ok: true, count: rows.length })
    }
    const isCienciaAction = Boolean(body.ciencia_responsavel || body.dados?.ciencia_responsavel) && Boolean(body.id)
    const isUndoCiencia = Boolean(body.id) && (body.ciencia_responsavel === false || body.dados?.ciencia_responsavel === false)
    if (!isStaff && !isCienciaAction) {
      return NextResponse.json({ error: 'Acesso negado. Apenas colaboradores podem criar ou editar ocorrências.' }, { status: 403 })
    }

    let row = buildRow(body, isStaff ? senderName : undefined, isStaff ? effectiveSenderId : undefined)
    if (isStaff && body.id) {
      const { data: existingForHistory } = await supabase
        .from('ocorrencias')
        .select('dados')
        .eq('id', body.id)
        .maybeSingle()
      const existingDados = parseOcorrenciaDados(existingForHistory?.dados)
      const existingPushHist = existingDados.push_historico
      const currentDados = parseOcorrenciaDados(row.dados)
      row = {
        ...row,
        dados: {
          ...currentDados,
          ...(Array.isArray(existingPushHist) && existingPushHist.length > 0 && !currentDados.push_historico
            ? { push_historico: existingPushHist }
            : {}),
          ...(existingDados.leituras && !currentDados.leituras ? { leituras: existingDados.leituras } : {}),
          ...(isUndoCiencia
            ? {
                ciencia_responsavel: false,
                data_ciencia: null,
                responsavel_ciencia: null,
                assinatura_digital: null,
              }
            : {
                ...(existingDados.data_ciencia && !currentDados.data_ciencia
                  ? { data_ciencia: existingDados.data_ciencia }
                  : {}),
                ...(existingDados.responsavel_ciencia && !currentDados.responsavel_ciencia
                  ? { responsavel_ciencia: existingDados.responsavel_ciencia }
                  : {}),
                ...(existingDados.assinatura_digital && !currentDados.assinatura_digital
                  ? { assinatura_digital: existingDados.assinatura_digital }
                  : {}),
              }),
        },
      }
    }
    if (!isStaff && isCienciaAction) {
      const metaPerfil = String(user.user_metadata?.perfil || '').trim().toLowerCase()
      const metaCargo = String(user.user_metadata?.cargo || '').trim().toLowerCase()
      const isAlunoSignAttempt =
        cargo.toLowerCase() === 'aluno' ||
        metaPerfil === 'aluno' ||
        metaCargo === 'aluno' ||
        (Boolean(user.user_metadata?.aluno_id) && !user.user_metadata?.responsavel_id && metaCargo !== 'responsável')
      if (isAlunoSignAttempt) {
        return NextResponse.json(
          { error: 'Apenas responsáveis podem assinar ciência de ocorrências.' },
          { status: 403 }
        )
      }

      // Família/Responsável só pode registrar ciência em ocorrência já existente, sem adulterar texto/tipo/status
      const { data: existingOc } = await supabase.from('ocorrencias').select('*').eq('id', body.id).maybeSingle()
      if (!existingOc) {
        return NextResponse.json({ error: 'Ocorrência não encontrada.' }, { status: 404 })
      }
      const allowedAlunoIds = await getAuthorizedAlunoIdsForUser(user)
      const existingDados = parseOcorrenciaDados(existingOc.dados)
      const ocAlunoId = String(existingOc.aluno_id || existingDados.alunoId || existingDados.aluno_id || '').replace(/^a_?/, '').trim()
      const ocAlunoUnpadded = ocAlunoId.replace(/^0+/, '')
      if (!ocAlunoId || (!allowedAlunoIds.has(ocAlunoId) && (!ocAlunoUnpadded || !allowedAlunoIds.has(ocAlunoUnpadded)))) {
        return NextResponse.json({ error: 'Acesso negado para registrar ciência nesta ocorrência.' }, { status: 403 })
      }

      // Idempotência: se já foi assinada digitalmente, preserva o registro criptográfico original
      if (existingDados.ciencia_responsavel && existingDados.assinatura_digital) {
        const existingNorm = normalizeOcorrenciaRecord(existingOc)
        const check = verifyOcorrenciaAssinaturaDigital(existingNorm)
        return NextResponse.json({ ...existingNorm, assinatura_integridade_ok: check.valid }, { status: 200 })
      }

      const incomingDados = parseOcorrenciaDados(body.dados)
      const resolvedRespCiencia = String(
        body.responsavel_ciencia ||
          incomingDados.responsavel_ciencia ||
          existingDados.responsavel_ciencia ||
          senderName ||
          'Responsável'
      ).trim()

      const anexo = getOcorrenciaAnexo(existingOc)
      let assinaturaDigital: any = existingDados.assinatura_digital || null
      let signedTimestamp =
        body.data_ciencia ?? incomingDados.data_ciencia ?? existingDados.data_ciencia ?? new Date().toISOString()

      if (anexo) {
        const rawCpf =
          body.cpf_ciencia ??
          body.cpfResponsavel ??
          body.cpf ??
          incomingDados.cpf_ciencia ??
          incomingDados.cpfResponsavel

        if (!rawCpf || !String(rawCpf).trim()) {
          return NextResponse.json(
            { error: 'O CPF do responsável é obrigatório para assinar ciência de ocorrência com arquivo anexo.' },
            { status: 400 }
          )
        }
        if (!validarCPF(String(rawCpf))) {
          return NextResponse.json(
            { error: 'O CPF informado é inválido. Certifique-se de preencher os 11 dígitos corretamente.' },
            { status: 400 }
          )
        }

        assinaturaDigital = await buildOcorrenciaAssinaturaDigital({
          existingOc,
          anexo,
          cpfRaw: String(rawCpf),
          signatarioNome: resolvedRespCiencia,
          signatarioUsuarioId: user.id,
          signatarioEmail: user.email || null,
          requestHeaders: request.headers,
        })
        signedTimestamp = assinaturaDigital.assinadoEm
      }

      row = {
        ...existingOc,
        dados: {
          ...existingDados,
          ciencia_responsavel: true,
          data_ciencia: signedTimestamp,
          responsavel_ciencia: resolvedRespCiencia,
          ...(assinaturaDigital ? { assinatura_digital: assinaturaDigital } : {}),
        },
      }
    }

    const writeClient = !isStaff && isCienciaAction ? getAdminClient() : supabase
    const { data, error } = await writeClient.from('ocorrencias').upsert(row).select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    // Disparar push em background para não bloquear o response (single)
    after(async () => {
      const { supabaseServer } = await import('@/lib/supabaseServer')
      const singleDados = (data.dados || {}) as any
      const alunoInfo = data.aluno_id
        ? await resolveAlunoRecordForOcorrencia(String(data.aluno_id), supabaseServer)
        : null
      if (!alunoInfo?.alunoAtivo) {
        console.info(
          `[Ocorrencias] Push ignorado: aluno ${data.aluno_id || 'sem ID'} não está ativo (${alunoInfo?.alunoStatus || 'inativo'}).`
        )
        return
      }

      let nomeAluno = singleDados.alunoNome || alunoInfo.alunoNome || ''
      if (!nomeAluno) nomeAluno = 'o aluno'
      const turmaLabel = singleDados.turmaNome || singleDados.turma || alunoInfo.turmaRef || ''

      // Se for apenas registro de ciência da família, não assusta os pais com novo aviso — notifica apenas os colaboradores configurados
      if (isCienciaAction) {
        await notifyOcorrenciaToColaboradores({
          action: 'ciencia_confirmada',
          ocorrenciaId: String(data.id),
          alunoId: String(data.aluno_id),
          alunoNome: nomeAluno,
          turmaNome: turmaLabel,
          senderUserId: user.id,
          senderId: user.id,
          senderName: singleDados.responsavel_ciencia || senderName,
        }).catch(err => console.error('Ciencia Push Error:', err))
        return
      }

      if (isUndoCiencia) {
        return
      }

      const singleSenderName =
        (singleDados.responsavel && singleDados.responsavel !== 'Colaborador')
          ? singleDados.responsavel
          : (singleDados.registradoPor || senderName)
      const singleSenderId = singleDados.usuarioId || effectiveSenderId

      const parentIds = await getResponsavelIdsForTargets({ targetStudents: [data.aluno_id] })
      const cleanParentIds = Array.from(new Set(parentIds)).filter(Boolean)
      const pushTasks: Promise<any>[] = []

      if (cleanParentIds.length > 0) {
        pushTasks.push(
          sendAgendaPushNotification({
            type: 'ocorrencias',
            itemId: String(data.id),
            senderUserId: user.id,
            title: '⚠️ Aviso de Ocorrência',
            message: `Uma nova ocorrência foi registrada para ${nomeAluno}. Acesse para ver os detalhes.`,
            targetUserIds: cleanParentIds,
            targetUrl: `/agenda-digital/${data.aluno_id}/ocorrencias?id=${data.id}`,
            metadata: {
              aluno_id: String(data.aluno_id),
              perfil_destino: 'familiar',
              item_id: String(data.id),
              rota: 'ocorrencias',
              sender_id: singleSenderId,
              sender_auth_id: user.id,
              sender_name: singleSenderName,
              sender_email: dbUser?.email || user.email || null,
              sender_cargo: singleDados.autorCargo || senderCargo,
              sender_foto: singleDados.autorFoto || senderFoto,
            }
          }).catch(err => console.error('Ocorrencia Parent Push Error:', err))
        )
      }

      // Notificar os colaboradores marcados nas configurações de ocorrências
      pushTasks.push(
        notifyOcorrenciaToColaboradores({
          action: 'nova_ocorrencia',
          ocorrenciaId: String(data.id),
          alunoId: String(data.aluno_id),
          alunoNome: nomeAluno,
          turmaNome: turmaLabel,
          senderUserId: user.id,
          senderId: singleSenderId,
          senderName: singleSenderName,
          senderEmail: dbUser?.email || user.email || null,
          senderCargo: singleDados.autorCargo || senderCargo,
          senderFoto: singleDados.autorFoto || senderFoto,
        }).catch(err => console.error('Ocorrencia Colab Push Error:', err))
      )

      await Promise.allSettled(pushTasks)
    })

    const normalizedResp = normalizeOcorrenciaRecord(data)
    if (normalizedResp.assinatura_digital) {
      const check = verifyOcorrenciaAssinaturaDigital(normalizedResp)
      return NextResponse.json({ ...normalizedResp, assinatura_integridade_ok: check.valid }, { status: 201 })
    }
    return NextResponse.json(normalizedResp, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function DELETE(request: Request) {
  const { requireStaff } = await import('@/lib/server/authGuard')
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const supabase = await createProtectedClient();
  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  const { error } = await supabase.from('ocorrencias').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}

function buildRow(o: any, senderName?: string, senderId?: string) {
  const {
    id,
    alunoId,
    aluno_id,
    tipoId,
    tipo_id,
    descricao,
    data,
    status,
    dados: _ignoredDados,
    created_at: _ignoredCreatedAt,
    createdAt: _ignoredCreatedAtCamel,
    ...rest
  } = o
  const resolvedAlunoId = String(alunoId || aluno_id || '').replace(/^a_?/, '').trim()
  const effectiveResponsavel =
    rest.responsavel && rest.responsavel !== 'Colaborador'
      ? rest.responsavel
      : (senderName || rest.responsavel || 'Colaborador')
  const resolvedAno = String(rest.ano || rest.anoLetivo || rest.ano_letivo || (data ? String(data).slice(0, 4) : '') || '').trim()
  const anexoUrl = String(rest.anexoUrl ?? rest.anexo_url ?? '').trim()
  return {
    id: id || `OC-${Date.now()}-${Math.random().toString(36).slice(2,6)}`,
    aluno_id: resolvedAlunoId,
    tipo_id: tipoId || tipo_id || '',
    descricao: descricao || '',
    data: data || new Date().toISOString().split('T')[0],
    status: status || 'aberta',
    dados: {
      ...rest,
      anexoUrl,
      anexoNome: anexoUrl ? String(rest.anexoNome ?? rest.anexo_nome ?? '').trim() : '',
      anexoTipo: anexoUrl ? String(rest.anexoTipo ?? rest.anexo_tipo ?? '').trim() : '',
      anexoTamanho: anexoUrl ? Number(rest.anexoTamanho ?? rest.anexo_tamanho ?? 0) : 0,
      ano: resolvedAno || rest.ano,
      responsavel: effectiveResponsavel,
      registradoPor: rest.registradoPor || effectiveResponsavel,
      ...(senderId && !rest.usuarioId ? { usuarioId: senderId } : {}),
      alunoId: resolvedAlunoId,
      aluno_id: resolvedAlunoId,
    },
  }
}
