import { NextRequest, NextResponse } from 'next/server'
import { requireStaff, requireAdminOrDirecao } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  PORTARIA_LOG_MODULO,
  PORTARIA_DATA_EXCHANGE_CATEGORIES,
  PORTARIA_EXCLUDED_PASSAGE_AND_NOISE_ACOES,
  recordPortariaMovimentacao,
  type PortariaLogCategoria,
  type PortariaLogDirecao,
  type PortariaLogOrigem,
  type PortariaLogStatus,
} from '@/lib/server/portariaMovimentacoesLogger'

export const dynamic = 'force-dynamic'

function applyDataExchangeOnlyFilter<T>(q: T): T {
  return (q as any)
    .in('detalhes_depois->>categoria', PORTARIA_DATA_EXCHANGE_CATEGORIES)
    .not('acao', 'in', `(${PORTARIA_EXCLUDED_PASSAGE_AND_NOISE_ACOES.join(',')})`) as T
}

function sanitizeSearchTerm(raw: string): string {
  return raw.replace(/[,%()"'\\]/g, ' ').trim().slice(0, 100)
}

function getDateWindow(periodo: string, dataInicio?: string | null, dataFim?: string | null) {
  let startIso: string | null = null
  let endIso: string | null = null

  if (dataInicio || dataFim) {
    if (dataInicio) {
      // Interpreta data local da escola (-04:00) se vier apenas YYYY-MM-DD
      const iso = /^\d{4}-\d{2}-\d{2}$/.test(dataInicio)
        ? new Date(`${dataInicio}T00:00:00-04:00`).toISOString()
        : new Date(dataInicio).toISOString()
      if (!isNaN(Date.parse(iso))) startIso = iso
    }
    if (dataFim) {
      const iso = /^\d{4}-\d{2}-\d{2}$/.test(dataFim)
        ? new Date(`${dataFim}T23:59:59.999-04:00`).toISOString()
        : new Date(dataFim).toISOString()
      if (!isNaN(Date.parse(iso))) endIso = iso
    }
    return { startIso, endIso }
  }

  const now = new Date()
  if (periodo === 'hoje') {
    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Campo_Grande',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)
    startIso = new Date(`${todayStr}T00:00:00-04:00`).toISOString()
    endIso = new Date(`${todayStr}T23:59:59.999-04:00`).toISOString()
  } else if (periodo === '7' || periodo === '30' || periodo === '90') {
    const d = new Date(now.getTime() - Number(periodo) * 24 * 60 * 60 * 1000)
    startIso = d.toISOString()
  }

  return { startIso, endIso }
}

function extractDispositivosFromRow(dp: any, deviceCatalogById: Map<string, any>, deviceCatalogByName: Map<string, any>) {
  const result: Array<{ id: string | null; nome: string; ip: string | null; status?: string | null; detalhe?: string | null }> = []
  const seen = new Set<string>()

  const pushDevice = (entry: { id?: string | null; nome?: string | null; ip?: string | null; status?: string | null; detalhe?: string | null }) => {
    const idVal = entry.id ? String(entry.id).trim() : null
    const nomeRaw = entry.nome ? String(entry.nome).trim() : null
    const catalog =
      (idVal && deviceCatalogById.get(idVal)) ||
      (nomeRaw && deviceCatalogByName.get(nomeRaw.toLowerCase())) ||
      null

    const finalId = idVal || catalog?.id || null
    const finalNome = nomeRaw || catalog?.nome || entry.ip || finalId || 'Catraca'
    const finalIp = entry.ip || catalog?.ip || null
    const dedupKey = `${finalId || ''}::${finalIp || ''}::${finalNome.toLowerCase()}`
    if (seen.has(dedupKey)) return
    seen.add(dedupKey)
    result.push({
      id: finalId,
      nome: finalNome,
      ip: finalIp,
      status: entry.status || null,
      detalhe: entry.detalhe || null,
    })
  }

  if (Array.isArray(dp?.dispositivos) && dp.dispositivos.length > 0) {
    for (const d of dp.dispositivos) {
      if (!d) continue
      pushDevice({
        id: d.id || d.dispositivoId,
        nome: d.nome || d.dispositivo,
        ip: d.ip,
        status: d.status,
        detalhe: d.detalhe || d.motivo,
      })
    }
  } else if (Array.isArray(dp?.detalhes?.dispositivos) && dp.detalhes.dispositivos.length > 0) {
    for (const d of dp.detalhes.dispositivos) {
      if (!d) continue
      pushDevice({
        id: d.dispositivoId || d.id,
        nome: d.dispositivo || d.nome,
        ip: d.ip,
        status: d.status,
        detalhe: d.motivo || d.erro,
      })
    }
  } else if (Array.isArray(dp?.detalhes?.catracas) && dp.detalhes.catracas.length > 0) {
    for (const d of dp.detalhes.catracas) {
      if (!d) continue
      pushDevice({
        id: d.id,
        nome: d.nome,
        ip: d.ip,
        status: d.online === true ? 'online' : d.online === false ? 'offline' : null,
      })
    }
  } else if (Array.isArray(dp?.detalhes?.dispositivosOnline) && dp.detalhes.dispositivosOnline.length > 0) {
    for (const name of dp.detalhes.dispositivosOnline) {
      if (typeof name === 'string' && name.trim()) {
        pushDevice({ nome: name })
      }
    }
  } else if (dp?.dispositivoNome || dp?.dispositivoIp || dp?.dispositivoId) {
    pushDevice({
      id: dp.dispositivoId,
      nome: dp.dispositivoNome,
      ip: dp.dispositivoIp,
    })
  }

  return result
}

function normalizeRow(row: any, deviceCatalogById: Map<string, any>, deviceCatalogByName: Map<string, any>) {
  const dp = row.detalhes_depois && typeof row.detalhes_depois === 'object' ? row.detalhes_depois : {}
  const dispositivos = extractDispositivosFromRow(dp, deviceCatalogById, deviceCatalogByName)
  return {
    id: row.id,
    dataHora: row.data_hora,
    atorNome: row.usuario_nome || 'Sistema',
    atorPerfil: row.perfil || 'Sistema',
    acao: row.acao || 'MOVIMENTACAO',
    titulo: dp.titulo || row.acao || 'Movimentação',
    descricao: row.descricao || '',
    status: (row.status || 'sucesso') as PortariaLogStatus,
    origem: (row.origem || 'api_sync') as PortariaLogOrigem,
    direcao: (dp.direcao || 'bidirecional') as PortariaLogDirecao,
    categoria: (dp.categoria || 'fila_sincronizacao') as PortariaLogCategoria,
    dispositivoId: dp.dispositivoId || (dispositivos.length === 1 ? dispositivos[0].id : null),
    dispositivoNome: dp.dispositivoNome || (dispositivos.length === 1 ? dispositivos[0].nome : null),
    dispositivoIp: dp.dispositivoIp || (dispositivos.length === 1 ? dispositivos[0].ip : null),
    dispositivos,
    alunoId: dp.alunoId || row.registro_id || null,
    alunoNome: dp.alunoNome || row.nome_relacionado || null,
    numericId: dp.numericId ?? null,
    registroId: row.registro_id || null,
    nomeRelacionado: row.nome_relacionado || null,
    antes: row.detalhes_antes || null,
    depois: dp.depois || null,
    detalhes: dp.detalhes || null,
  }
}

export async function GET(req: NextRequest) {
  const { errorResponse } = await requireStaff(req)
  if (errorResponse) return errorResponse

  try {
    const supabase = getAdminClient()
    const { searchParams } = new URL(req.url)

    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const limit = Math.min(Math.max(1, parseInt(searchParams.get('limit') || '50', 10) || 50), 200)
    const direcao = (searchParams.get('direcao') || 'todos').trim()
    const categoria = (searchParams.get('categoria') || 'todos').trim()
    const status = (searchParams.get('status') || 'todos').trim()
    const origem = (searchParams.get('origem') || 'todos').trim()
    const dispositivoId = (searchParams.get('dispositivo_id') || 'todos').trim()
    const periodo = (searchParams.get('periodo') || '7').trim()
    const dataInicio = searchParams.get('data_inicio')
    const dataFim = searchParams.get('data_fim')
    const rawSearch = searchParams.get('search') || ''
    const search = sanitizeSearchTerm(rawSearch)
    const includeSummary = searchParams.get('include_summary') !== '0'
    const includeQueue = searchParams.get('include_queue') === '1'

    const { startIso, endIso } = getDateWindow(periodo, dataInicio, dataFim)

    let query = applyDataExchangeOnlyFilter(
      supabase
        .from('system_logs')
        .select('*', { count: 'exact' })
        .eq('modulo', PORTARIA_LOG_MODULO)
    )

    if (direcao && direcao !== 'todos') {
      query = query.eq('detalhes_depois->>direcao', direcao)
    }
    if (categoria && categoria !== 'todos') {
      query = query.eq('detalhes_depois->>categoria', categoria)
    }
    if (status && status !== 'todos') {
      query = query.eq('status', status)
    }
    if (origem && origem !== 'todos') {
      query = query.eq('origem', origem)
    }
    if (dispositivoId && dispositivoId !== 'todos') {
      const safeDev = dispositivoId.replace(/["'\\]/g, '')
      query = query.or(`detalhes_depois->>dispositivoId.eq.${safeDev},detalhes_depois->dispositivos.cs.[{"id":"${safeDev}"}]`)
    }
    if (startIso) {
      query = query.gte('data_hora', startIso)
    }
    if (endIso) {
      query = query.lte('data_hora', endIso)
    }
    if (search) {
      query = query.or(
        `descricao.ilike.%${search}%,nome_relacionado.ilike.%${search}%,registro_id.ilike.%${search}%,usuario_nome.ilike.%${search}%,acao.ilike.%${search}%`
      )
    }

    const from = (page - 1) * limit
    const to = from + limit - 1

    const [{ data: rows, error, count }, { data: catalogDevices }] = await Promise.all([
      query.order('data_hora', { ascending: false }).range(from, to),
      supabase
        .from('portaria_dispositivos')
        .select('id, nome, ip, porta, modelo, status, ultima_comunicacao, configuracao')
        .order('nome'),
    ])

    if (error) throw error

    const dispositivosCatalogo = (catalogDevices || []).map((d: any) => ({
      id: d.id,
      nome: d.nome,
      ip: d.ip,
      porta: d.porta,
      modelo: d.modelo,
      status: d.status,
      ultima_comunicacao: d.ultima_comunicacao,
      sentido: d.configuracao?.sentido || 'entrada',
    }))
    const deviceCatalogById = new Map<string, any>()
    const deviceCatalogByName = new Map<string, any>()
    for (const d of dispositivosCatalogo) {
      if (d.id) deviceCatalogById.set(String(d.id), d)
      if (d.nome) deviceCatalogByName.set(String(d.nome).toLowerCase(), d)
    }

    const logs = (rows || []).map((r: any) => normalizeRow(r, deviceCatalogById, deviceCatalogByName))

    // Cruza com o estado ATUAL da fila portaria_sync para mostrar se itens enfileirados já foram concluídos depois
    const syncRelevantCats = new Set(['cadastro_aluno', 'exclusao_aluno', 'foto_facial', 'fila_sincronizacao', 'bloqueio_saida'])
    const alunoIdsForLiveSync = Array.from(
      new Set(
        logs
          .filter((l: any) => l.alunoId && syncRelevantCats.has(String(l.categoria)))
          .map((l: any) => String(l.alunoId))
      )
    ).slice(0, 100)

    const liveSyncMap = new Map<string, any>()
    if (alunoIdsForLiveSync.length > 0) {
      const { data: liveSyncRows } = await supabase
        .from('portaria_sync')
        .select('aluno_id, dispositivo_id, status, ultima_sync, foto_enviada, erro_detalhe, updated_at')
        .in('aluno_id', alunoIdsForLiveSync)
      for (const sRow of liveSyncRows || []) {
        liveSyncMap.set(`${sRow.aluno_id}|${sRow.dispositivo_id}`, sRow)
      }
    }

    const enrichedLogs = logs.map((logItem: any) => {
      if (!logItem.alunoId || !Array.isArray(logItem.dispositivos) || logItem.dispositivos.length === 0) {
        return { ...logItem, estadoAtualResumo: null }
      }
      let matched = 0
      let hasErro = false
      let hasPendente = false
      let allSynced = true
      const enrichedDispositivos = logItem.dispositivos.map((d: any) => {
        const sRow = d?.id ? liveSyncMap.get(`${logItem.alunoId}|${d.id}`) : null
        if (!sRow) {
          allSynced = false
          return d
        }
        matched++
        if (sRow.status === 'erro') {
          hasErro = true
          allSynced = false
        } else if (sRow.status === 'pendente') {
          hasPendente = true
          allSynced = false
        } else if (sRow.status !== 'sincronizado') {
          allSynced = false
        }
        return {
          ...d,
          estadoAtualFila: sRow.status || null,
          ultimaSyncAtual: sRow.ultima_sync || sRow.updated_at || null,
          erroAtualFila: sRow.erro_detalhe || null,
          fotoEnviadaAtual: typeof sRow.foto_enviada === 'boolean' ? sRow.foto_enviada : null,
        }
      })

      const estadoAtualResumo =
        matched === 0
          ? null
          : hasErro
            ? 'erro_fila'
            : hasPendente
              ? 'aguardando_fila'
              : allSynced
                ? 'sincronizado'
                : null

      return {
        ...logItem,
        dispositivos: enrichedDispositivos,
        estadoAtualResumo,
      }
    })

    let summary: any = undefined
    let dispositivos: any[] = dispositivosCatalogo

    if (includeSummary) {
      try {
        const buildCountQuery = () => {
          let q = applyDataExchangeOnlyFilter(
            supabase
              .from('system_logs')
              .select('*', { count: 'exact', head: true })
              .eq('modulo', PORTARIA_LOG_MODULO)
          )
          if (startIso) q = q.gte('data_hora', startIso)
          if (endIso) q = q.lte('data_hora', endIso)
          return q
        }

        const [
          totalPeriodRes,
          erpToCatRes,
          catToErpRes,
          bidirRes,
          sucessoRes,
          avisoRes,
          erroRes,
          devicesRes,
          queuePendingRes,
          queueErrorRes,
          queueSyncedRes,
        ] = await Promise.all([
          buildCountQuery(),
          buildCountQuery().eq('detalhes_depois->>direcao', 'erp_para_catraca'),
          buildCountQuery().eq('detalhes_depois->>direcao', 'catraca_para_erp'),
          buildCountQuery().eq('detalhes_depois->>direcao', 'bidirecional'),
          buildCountQuery().eq('status', 'sucesso'),
          buildCountQuery().eq('status', 'aviso'),
          buildCountQuery().eq('status', 'erro'),
          supabase.from('portaria_dispositivos').select('id, nome, ip, porta, modelo, status, ultima_comunicacao, configuracao').order('nome'),
          supabase.from('portaria_sync').select('*', { count: 'exact', head: true }).eq('status', 'pendente'),
          supabase.from('portaria_sync').select('*', { count: 'exact', head: true }).eq('status', 'erro'),
          supabase.from('portaria_sync').select('*', { count: 'exact', head: true }).eq('status', 'sincronizado'),
        ])

        dispositivos = (devicesRes.data || []).map((d: any) => ({
          id: d.id,
          nome: d.nome,
          ip: d.ip,
          porta: d.porta,
          modelo: d.modelo,
          status: d.status,
          ultima_comunicacao: d.ultima_comunicacao,
          sentido: d.configuracao?.sentido || 'entrada',
        }))

        summary = {
          total: totalPeriodRes.count || 0,
          erpParaCatraca: erpToCatRes.count || 0,
          catracaParaErp: catToErpRes.count || 0,
          bidirecional: bidirRes.count || 0,
          sucesso: sucessoRes.count || 0,
          aviso: avisoRes.count || 0,
          erro: erroRes.count || 0,
          filaPendentes: queuePendingRes.count || 0,
          filaErros: queueErrorRes.count || 0,
          filaSincronizados: queueSyncedRes.count || 0,
          dispositivosOnline: dispositivos.filter(d => d.status === 'online').length,
          dispositivosTotal: dispositivos.length,
        }
      } catch (summaryErr: any) {
        console.warn('[GET /api/portaria/movimentacoes Summary Warning]', summaryErr?.message || summaryErr)
      }
    }

    let queueItems: any[] | undefined = undefined
    if (includeQueue) {
      const { data: qRows } = await supabase
        .from('portaria_sync')
        .select('aluno_id, dispositivo_id, status, ultima_sync, foto_enviada, erro_detalhe, updated_at')
        .in('status', ['pendente', 'erro'])
        .order('updated_at', { ascending: false })
        .limit(200)

      const alunoIds = Array.from(new Set((qRows || []).map(r => String(r.aluno_id || '')).filter(Boolean)))
      const alunosMap = new Map<string, any>()
      if (alunoIds.length > 0) {
        const uuids = alunoIds.filter(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
        const nonUuids = alunoIds.filter(id => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
        for (let i = 0; i < uuids.length; i += 80) {
          const { data: aData } = await supabase.from('alunos').select('id, nome, matricula, status').in('id', uuids.slice(i, i + 80))
          for (const a of aData || []) {
            alunosMap.set(String(a.id), a)
            if (a.matricula) alunosMap.set(String(a.matricula), a)
          }
        }
        for (let i = 0; i < nonUuids.length; i += 80) {
          const { data: aData } = await supabase.from('alunos').select('id, nome, matricula, status').in('matricula', nonUuids.slice(i, i + 80))
          for (const a of aData || []) {
            alunosMap.set(String(a.id), a)
            if (a.matricula) alunosMap.set(String(a.matricula), a)
          }
        }
      }

      const devMap = new Map(dispositivos.map(d => [String(d.id), d]))
      queueItems = (qRows || []).map(r => {
        const al = alunosMap.get(String(r.aluno_id))
        const dv = devMap.get(String(r.dispositivo_id))
        return {
          ...r,
          aluno_nome: al?.nome || `ID ${r.aluno_id}`,
          aluno_matricula: al?.matricula || r.aluno_id,
          aluno_status: al?.status || null,
          dispositivo_nome: dv?.nome || r.dispositivo_id,
          dispositivo_ip: dv?.ip || null,
        }
      })
    }

    return NextResponse.json({
      logs: enrichedLogs,
      pagination: {
        page,
        limit,
        total: count || 0,
        totalPages: Math.max(1, Math.ceil((count || 0) / limit)),
      },
      summary,
      dispositivos,
      ...(queueItems !== undefined ? { queueItems } : {}),
    })
  } catch (err: any) {
    console.error('[GET /api/portaria/movimentacoes Error]', err?.message || err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar movimentações da portaria' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const { dbUser, errorResponse } = await requireStaff(req)
  if (errorResponse) return errorResponse

  try {
    const body = await req.json().catch(() => ({}))
    if (!body?.acao || !body?.titulo) {
      return NextResponse.json({ error: 'acao e titulo são obrigatórios' }, { status: 400 })
    }

    const ok = await recordPortariaMovimentacao({
      direcao: body.direcao || 'erp_para_catraca',
      categoria: body.categoria || 'fila_sincronizacao',
      acao: String(body.acao),
      titulo: String(body.titulo),
      descricao: String(body.descricao || body.titulo),
      status: body.status || 'sucesso',
      origem: body.origem || 'web_erp',
      atorNome: dbUser?.nome || 'Operador',
      atorPerfil: dbUser?.perfil || dbUser?.cargo || 'Colaborador',
      dispositivoId: body.dispositivoId || null,
      dispositivoNome: body.dispositivoNome || null,
      dispositivoIp: body.dispositivoIp || null,
      alunoId: body.alunoId || null,
      alunoNome: body.alunoNome || null,
      numericId: body.numericId ?? null,
      antes: body.antes,
      depois: body.depois,
      detalhes: body.detalhes || null,
    })

    return NextResponse.json({ success: ok })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao gravar log de movimentação' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const { dbUser, errorResponse } = await requireAdminOrDirecao(req)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(req.url)
    const body = await req.json().catch(() => ({}))
    const singleLogId = body?.id || searchParams.get('id')
    const supabase = getAdminClient()

    if (singleLogId) {
      const { data: existing, error: findErr } = await supabase
        .from('system_logs')
        .select('id, registro_id, detalhes_depois')
        .eq('id', String(singleLogId))
        .eq('modulo', PORTARIA_LOG_MODULO)
        .maybeSingle()

      if (findErr) throw findErr
      if (!existing) {
        return NextResponse.json({ error: 'Registro de movimentação não encontrado.' }, { status: 404 })
      }

      const cancelarFila = body?.cancelarFila !== false
      const targetAlunoId = body?.alunoId || existing.detalhes_depois?.alunoId || existing.registro_id || null
      let filaCanceladaCount = 0

      if (cancelarFila && targetAlunoId) {
        let countQ = supabase
          .from('portaria_sync')
          .select('*', { count: 'exact', head: true })
          .eq('aluno_id', String(targetAlunoId))
          .in('status', ['pendente', 'erro'])

        let delQ = supabase
          .from('portaria_sync')
          .delete()
          .eq('aluno_id', String(targetAlunoId))
          .in('status', ['pendente', 'erro'])

        if (Array.isArray(body?.dispositivoIds) && body.dispositivoIds.length > 0) {
          const devIds = body.dispositivoIds.map((d: any) => String(d))
          countQ = countQ.in('dispositivo_id', devIds)
          delQ = delQ.in('dispositivo_id', devIds)
        }

        const { count: qCount } = await countQ
        const { error: qDelErr } = await delQ
        if (qDelErr) throw qDelErr
        filaCanceladaCount = qCount || 0
      }

      const { error: delLogErr } = await supabase
        .from('system_logs')
        .delete()
        .eq('id', String(singleLogId))
        .eq('modulo', PORTARIA_LOG_MODULO)

      if (delLogErr) throw delLogErr

      return NextResponse.json({
        success: true,
        deletedId: String(singleLogId),
        filaCanceladaCount,
      })
    }

    const olderThanDays = Number(body.olderThanDays || 0)

    if (!olderThanDays || olderThanDays < 7) {
      return NextResponse.json(
        { error: 'Informe id para excluir um envio específico ou olderThanDays >= 7 para limpeza em lote.' },
        { status: 400 }
      )
    }

    const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000).toISOString()

    const { count: beforeCount } = await supabase
      .from('system_logs')
      .select('*', { count: 'exact', head: true })
      .eq('modulo', PORTARIA_LOG_MODULO)
      .lt('data_hora', cutoff)

    const { error } = await supabase
      .from('system_logs')
      .delete()
      .eq('modulo', PORTARIA_LOG_MODULO)
      .lt('data_hora', cutoff)

    if (error) throw error

    await recordPortariaMovimentacao({
      direcao: 'interno',
      categoria: 'configuracao',
      acao: 'LIMPEZA_LOGS_PORTARIA',
      titulo: `Limpeza de logs anteriores a ${olderThanDays} dias`,
      descricao: `${beforeCount || 0} registro(s) de movimentação anteriores a ${cutoff.slice(0, 10)} foram removidos.`,
      status: 'aviso',
      origem: 'web_erp',
      atorNome: dbUser?.nome || 'Administrador',
      atorPerfil: dbUser?.perfil || 'Administrador',
      detalhes: { olderThanDays, cutoff, removidos: beforeCount || 0 },
    })

    return NextResponse.json({ success: true, removidos: beforeCount || 0 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao limpar logs' }, { status: 500 })
  }
}
