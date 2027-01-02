import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { requireStaff, resolveUserRole } from '@/lib/server/authGuard'
import { timingSafeTokenEqual } from '@/lib/server/postgrestSanitize'
import { isValidStudentPhoto } from '@/lib/utils'
import { resolveStudentAutorizadoSairSozinho, resolveStudentNumericId, isStudentActiveStatus } from '@/lib/portariaUtils'
import {
  recordPortariaMovimentacao,
  resolveActorFromUser,
  type PortariaLogCategoria,
  type PortariaLogDirecao,
  type PortariaLogOrigem,
  type PortariaLogStatus,
} from '@/lib/server/portariaMovimentacoesLogger'
import { applyPortariaPhotoOutcomeToStudent } from '@/lib/server/portariaFotoStatusSync'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

/**
 * GET /api/portaria/sync-queue
 * Retorna as pendências de sincronização para os leitores localmente ou via daemon.
 * Query params: ?dispositivo_id=... &limit=...
 */
async function getRegistradosHoje(sentido: 'entrada' | 'saida' = 'entrada') {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande', year: 'numeric', month: '2-digit', day: '2-digit' })
    const todayStr = formatter.format(new Date())

    // ── OTIMIZAÇÃO DE ALTA PERFORMANCE ──
    // Busca direta na tabela 'frequencias' indexada por 'data', evitando full table scan
    // na tabela 'portaria_eventos' que contém centenas de milhares de linhas e causava 522.
    const { data: freqHoje } = await supabase
      .from('frequencias')
      .select('aluno_id, presente, dados')
      .eq('data', todayStr)

    const alunoUuids = new Set<string>()
    for (const f of freqHoje || []) {
      if (sentido === 'saida') {
        if (f.dados?.saidaHorario && f.aluno_id) alunoUuids.add(String(f.aluno_id))
      } else {
        const regPor = String(f.dados?.registradoPor || '')
        const origem = String(f.dados?.origem || '')
        const isSaidaOnly =
          origem === 'catraca_saida' ||
          regPor.toLowerCase().includes('saída') ||
          regPor.toLowerCase().includes('saida') ||
          (!f.dados?.horaEntrada && !f.dados?.tempos && Boolean(f.dados?.saidaHorario))
        // Somente considera registrado na portaria hoje se tiver presença ativa e horaEntrada preenchida
        if (f.aluno_id && f.presente !== false && Boolean(f.dados?.horaEntrada) && !isSaidaOnly) {
          alunoUuids.add(String(f.aluno_id))
        }
      }
    }

    const registeredSet = new Set<string>()

    if (alunoUuids.size > 0) {
      const { data: alunosMatch } = await supabase
        .from('alunos')
        .select('id, matricula, dados')
        .in('id', Array.from(alunoUuids))

      for (const a of alunosMatch || []) {
        if (a.id) registeredSet.add(String(a.id))
        const numMat = parseInt(String(a.matricula || a.dados?.codigo || '').replace(/\D/g, ''), 10)
        if (!isNaN(numMat) && numMat > 0) {
          registeredSet.add(String(numMat))
        }
      }
    }

    return Array.from(registeredSet)
  } catch (err: any) {
    console.error('[getRegistradosHoje Error]', err?.message)
    return []
  }
}

async function getBlockedExitStudentIds(bloquearAtivo: boolean): Promise<{ synced: boolean; ids: number[] }> {
  if (!bloquearAtivo) return { synced: true, ids: [] }
  try {
    const blockedSet = new Set<number>()
    let from = 0
    const pageSize = 1000
    while (true) {
      const { data, error } = await supabase
        .from('alunos')
        .select('id, matricula, status, dados')
        .or('status.neq.inativo,status.is.null')
        .range(from, from + pageSize - 1)
      if (error) throw error
      if (!data || data.length === 0) break

      for (const a of data) {
        if (!isStudentActiveStatus(a.status)) continue
        if (!resolveStudentAutorizadoSairSozinho(a, a.dados)) {
          const numId = resolveStudentNumericId(a)
          if (numId && numId > 0) blockedSet.add(numId)
        }
      }

      if (data.length < pageSize) break
      from += pageSize
    }
    return { synced: true, ids: Array.from(blockedSet).sort((a, b) => a - b) }
  } catch (err: any) {
    console.error('[getBlockedExitStudentIds Error]', err?.message)
    return { synced: false, ids: [] }
  }
}

async function getActiveStudentsForReconciliation(): Promise<{
  synced: boolean
  students: Array<{ id: string; numeric_id: number; matricula: string; nome: string }>
}> {
  try {
    const students: Array<{ id: string; numeric_id: number; matricula: string; nome: string }> = []
    let from = 0
    const pageSize = 1000
    while (true) {
      const { data, error } = await supabase
        .from('alunos')
        .select('id, nome, matricula, status, dados')
        .or('status.neq.inativo,status.is.null')
        .range(from, from + pageSize - 1)
      if (error) throw error
      if (!data || data.length === 0) break

      for (const a of data) {
        if (!isStudentActiveStatus(a.status)) continue
        const numId = resolveStudentNumericId(a)
        if (!numId || numId <= 0) continue
        students.push({
          id: String(a.id),
          numeric_id: numId,
          matricula: String(a.matricula || numId),
          nome: String(a.nome || `Aluno ${numId}`).slice(0, 30),
        })
      }

      if (data.length < pageSize) break
      from += pageSize
    }
    return { synced: true, students }
  } catch (err: any) {
    console.error('[getActiveStudentsForReconciliation Error]', err?.message)
    return { synced: false, students: [] }
  }
}

function isValidDaemonSyncToken(req: NextRequest): boolean {
  const { searchParams } = new URL(req.url)
  const rawAuth = req.headers.get('authorization') || ''
  const bearerToken = rawAuth.toLowerCase().startsWith('bearer ') ? rawAuth.slice(7).trim() : rawAuth.trim()
  const provided =
    req.headers.get('x-sync-token')?.trim() ||
    bearerToken ||
    searchParams.get('token')?.trim() ||
    ''
  if (!provided) return false
  const candidates = [process.env.PORTARIA_SYNC_TOKEN, process.env.CRON_SECRET].filter(
    (s): s is string => Boolean(s && s.trim())
  )
  return candidates.some(secret => timingSafeTokenEqual(provided, secret))
}

async function authorizePortariaDaemonOrStaff(req: NextRequest): Promise<{
  authorized: boolean
  isDaemon: boolean
  errorResponse: NextResponse | null
}> {
  if (isValidDaemonSyncToken(req)) {
    return { authorized: true, isDaemon: true, errorResponse: null }
  }
  const { isStaff, errorResponse } = await resolveUserRole(req)
  if (!errorResponse && isStaff) {
    return { authorized: true, isDaemon: false, errorResponse: null }
  }
  return {
    authorized: false,
    isDaemon: false,
    errorResponse:
      errorResponse ||
      NextResponse.json({ error: 'Não autorizado. Token do daemon ou sessão de colaborador obrigatória.' }, { status: 401 }),
  }
}

export async function GET(req: NextRequest) {
  const auth = await authorizePortariaDaemonOrStaff(req)
  if (!auth.authorized) return auth.errorResponse!

  try {
    const { searchParams } = new URL(req.url)
    const dispositivoId = searchParams.get('dispositivo_id')
    const limitParam = parseInt(searchParams.get('limit') || '100', 10)
    const includeExitRules =
      searchParams.get('include_exit_rules') === '1' ||
      searchParams.get('include_exit_rules') === 'true'
    const includeActiveStudents =
      searchParams.get('include_active_students') === '1' ||
      searchParams.get('include_active_students') === 'true'

    let query = supabase
      .from('portaria_sync')
      .select('aluno_id, dispositivo_id, status, erro_detalhe, updated_at', { count: 'exact' })
      .in('status', ['pendente', 'erro'])
      .order('updated_at', { ascending: false })

    if (dispositivoId) {
      query = query.eq('dispositivo_id', dispositivoId)
    }

    const { data: pendingRows, error: pendingErr, count } = await query.limit(limitParam)
    if (pendingErr) throw pendingErr

    const registrados_entrada_hoje = await getRegistradosHoje('entrada')
    const registrados_saida_hoje = await getRegistradosHoje('saida')
    const registrados_hoje = registrados_entrada_hoje

    const { data: activeDevices } = await supabase
      .from('portaria_dispositivos')
      .select('id, nome, ip, porta, modelo, status, configuracao')

    const isAuthorizedDaemon = auth.isDaemon || auth.authorized

    const dispositivos = (activeDevices || []).map(d => ({
      id: d.id,
      nome: d.nome,
      ip: d.ip,
      porta: d.porta || 80,
      tipo: (d.configuracao as any)?.sentido || (/sa[ií]da/i.test(d.nome || '') || d.ip === '192.168.1.154' ? 'saida' : (d.ip === '192.168.1.150' || d.ip === '192.168.1.155' ? 'ambos' : 'entrada')),
      ...(isAuthorizedDaemon ? { senha: (d.configuracao as any)?.password || '' } : {})
    }))

    const { data: configRow } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'portaria_config')
      .maybeSingle()
    const portariaConfig = configRow?.valor || {}
    // O daemon local deve SEMPRE deduplicar por ID único de log (log_id) e enviar a passagem ao Webhook,
    // deixando o próprio /api/portaria/webhook aplicar a regra de 'permitir_multiplas_entradas' na frequência e no Push.
    const permitir_multiplas_entradas = true
    const permitir_multiplas_entradas_erp = !!portariaConfig.permitir_multiplas_entradas
    const bloquear_saida_nao_autorizados = portariaConfig.bloquear_saida_nao_autorizados !== false

    const exitRulesData = includeExitRules
      ? await getBlockedExitStudentIds(bloquear_saida_nao_autorizados)
      : null
    const activeStudentsData = includeActiveStudents
      ? await getActiveStudentsForReconciliation()
      : null

    if (!pendingRows || pendingRows.length === 0) {
      return NextResponse.json({
        pendentes: [],
        registrados_hoje,
        registrados_entrada_hoje,
        registrados_saida_hoje,
        dispositivos,
        total: count || 0,
        permitir_multiplas_entradas,
        bloquear_saida_nao_autorizados,
        ...(exitRulesData ? {
          exit_rules_synced: exitRulesData.synced,
          bloqueados_saida_ids: exitRulesData.ids,
        } : {}),
        ...(activeStudentsData ? {
          alunos_ativos_synced: activeStudentsData.synced,
          alunos_ativos: activeStudentsData.students,
        } : {}),
        config: {
          permitir_multiplas_entradas,
          permitir_multiplas_entradas_erp,
          bloquear_saida_nao_autorizados,
        }
      })
    }

    const rawAlunoIds = Array.from(new Set(pendingRows.map(r => String(r.aluno_id || '').trim())))
    const alunoIds = rawAlunoIds.filter(id => id && id !== '0' && id !== 'null' && id !== 'undefined')

    const alunosMap = new Map<string, any>()

    if (alunoIds.length > 0) {
      // Chunking em lotes de 80 para evitar erro de Header Overflow (UND_ERR_HEADERS_OVERFLOW)
      const CHUNK_SIZE = 80
      for (let i = 0; i < alunoIds.length; i += CHUNK_SIZE) {
        const chunk = alunoIds.slice(i, i + CHUNK_SIZE)
        
        const uuidChunk = chunk.filter(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
        const nonUuidChunk = chunk.filter(id => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))

        if (uuidChunk.length > 0) {
          const { data: byId, error: errId } = await supabase
            .from('alunos')
            .select('id, nome, matricula, foto, status, dados')
            .in('id', uuidChunk)
          if (!errId && byId) {
            for (const a of byId) {
              alunosMap.set(String(a.id), a)
              if (a.matricula) alunosMap.set(String(a.matricula), a)
            }
          }
        }

        if (nonUuidChunk.length > 0) {
          const { data: byMatricula, error: errMat } = await supabase
            .from('alunos')
            .select('id, nome, matricula, foto, status, dados')
            .in('matricula', nonUuidChunk)
          if (!errMat && byMatricula) {
            for (const a of byMatricula) {
              alunosMap.set(String(a.id), a)
              if (a.matricula) alunosMap.set(String(a.matricula), a)
            }
          }
        }
      }
    }

    const validDeviceKeys = new Set<string>()
    for (const d of activeDevices || []) {
      if (d.id) validDeviceKeys.add(String(d.id))
      if (d.ip) validDeviceKeys.add(String(d.ip))
      if (d.nome) validDeviceKeys.add(String(d.nome))
    }

    const invalidIdsToClear: string[] = []
    const orphanDeviceIdsToClear: string[] = []
    const validPendentes: any[] = []

    for (const row of pendingRows) {
      if (row.dispositivo_id && validDeviceKeys.size > 0 && !validDeviceKeys.has(String(row.dispositivo_id))) {
        orphanDeviceIdsToClear.push(String(row.dispositivo_id))
        continue
      }

      const a = alunosMap.get(String(row.aluno_id))
      const isActive = a ? ['matriculado', 'cursando', 'ativo', 'Cursando', 'Matriculado', 'Ativo'].includes(a.status) : false
      
      let acao = 'update'
      if (!a || !isActive) {
        acao = 'delete'
      }

      // Resolução inteligente do numeric_id:
      let numeric_id: number | null = null
      if (a?.matricula) {
        const parsed = parseInt(String(a.matricula).replace(/\D/g, ''), 10)
        if (!isNaN(parsed) && parsed > 0) numeric_id = parsed
      }
      if (!numeric_id && a?.dados?.codigo) {
        const parsed = parseInt(String(a.dados.codigo).replace(/\D/g, ''), 10)
        if (!isNaN(parsed) && parsed > 0) numeric_id = parsed
      }
      if (!numeric_id) {
        const parsed = parseInt(String(row.aluno_id).replace(/\D/g, ''), 10)
        if (!isNaN(parsed) && parsed > 0) numeric_id = parsed
      }

      // Se for ID '0', nulo ou se for deleção sem ID numérico físico viável na catraca,
      // agenda auto-resolução para não travar a fila de envio indefinidamente
      if (!row.aluno_id || row.aluno_id === '0' || (!numeric_id && acao === 'delete')) {
        invalidIdsToClear.push(String(row.aluno_id))
        continue
      }

      validPendentes.push({
        id: row.aluno_id,
        aluno_id: row.aluno_id,
        dispositivo_id: row.dispositivo_id,
        numeric_id,
        nome: a?.nome || (numeric_id ? `Aluno ${numeric_id}` : 'Aluno Removido'),
        matricula: a?.matricula || (numeric_id ? String(numeric_id) : ''),
        foto: (a && isActive) ? a.foto : null,
        acao,
        autorizado_sair_sozinho: (a && isActive) ? resolveStudentAutorizadoSairSozinho(a, a.dados) : false,
        erro_detalhe: row.erro_detalhe || null
      })
    }

    // Dá baixa automática imediata nos IDs inválidos/órfãos
    if (invalidIdsToClear.length > 0) {
      const uniqueInvalid = Array.from(new Set(invalidIdsToClear))
      await supabase
        .from('portaria_sync')
        .update({
          status: 'sincronizado',
          erro_detalhe: 'Baixa automática: ID inexistente ou sem representação numérica na catraca',
          updated_at: new Date().toISOString()
        })
        .in('aluno_id', uniqueInvalid)
        .in('status', ['pendente', 'erro'])
    }

    if (orphanDeviceIdsToClear.length > 0) {
      const uniqueOrphanDevs = Array.from(new Set(orphanDeviceIdsToClear))
      await supabase
        .from('portaria_sync')
        .update({
          status: 'sincronizado',
          erro_detalhe: 'Baixa automática: dispositivo não cadastrado ou removido',
          updated_at: new Date().toISOString()
        })
        .in('dispositivo_id', uniqueOrphanDevs)
        .in('status', ['pendente', 'erro'])
    }

    const realTotal = Math.max(0, (count ?? pendingRows.length) - invalidIdsToClear.length - orphanDeviceIdsToClear.length)

    return NextResponse.json({
      pendentes: validPendentes,
      registrados_hoje,
      registrados_entrada_hoje,
      registrados_saida_hoje,
      dispositivos,
      total: realTotal,
      permitir_multiplas_entradas,
      bloquear_saida_nao_autorizados,
      ...(exitRulesData ? {
        exit_rules_synced: exitRulesData.synced,
        bloqueados_saida_ids: exitRulesData.ids,
      } : {}),
      ...(activeStudentsData ? {
        alunos_ativos_synced: activeStudentsData.synced,
        alunos_ativos: activeStudentsData.students,
      } : {}),
      config: {
        permitir_multiplas_entradas,
        permitir_multiplas_entradas_erp,
        bloquear_saida_nao_autorizados,
      }
    })
  } catch (err: any) {
    console.error('[Sync Queue GET Error]', err.message)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

/**
 * POST /api/portaria/sync-queue
 * Atualiza o resultado do envio de uma pendência.
 * Body: { aluno_id, dispositivo_id, status: 'sincronizado' | 'erro', erro_detalhe?, foto_enviada? }
 */
export async function POST(req: NextRequest) {
  const auth = await authorizePortariaDaemonOrStaff(req)
  if (!auth.authorized) return auth.errorResponse!

  try {
    const body = await req.json().catch(() => ({}))

    // Suporte a eventos dedicados enviados pelo daemon local (Sincronizar_Catraca.py)
    if (body?.daemon_log === true) {
      if (!body.acao || !body.titulo) {
        return NextResponse.json({ error: 'acao e titulo são obrigatórios para daemon_log' }, { status: 400 })
      }
      await recordPortariaMovimentacao({
        direcao: (body.direcao || 'bidirecional') as PortariaLogDirecao,
        categoria: (body.categoria || 'reconciliacao') as PortariaLogCategoria,
        acao: String(body.acao),
        titulo: String(body.titulo),
        descricao: String(body.descricao || body.titulo),
        status: (body.status || 'sucesso') as PortariaLogStatus,
        origem: (body.origem || 'daemon_python') as PortariaLogOrigem,
        atorNome: body.ator_nome || 'Sincronizar_Catraca.py',
        atorPerfil: 'Daemon Local',
        dispositivoId: body.dispositivo_id || null,
        dispositivoNome: body.dispositivo_nome || null,
        dispositivoIp: body.dispositivo_ip || null,
        alunoId: body.aluno_id || null,
        alunoNome: body.aluno_nome || null,
        numericId: body.numeric_id ?? null,
        detalhes: body.detalhes || null,
      })
      return NextResponse.json({ success: true })
    }

    const {
      aluno_id,
      dispositivo_id,
      status,
      erro_detalhe,
      foto_enviada,
      acao: acaoBody,
      aluno_nome: alunoNomeBody,
      numeric_id: numericIdBody,
      dispositivo_nome: devNomeBody,
      dispositivo_ip: devIpBody,
    } = body

    if (!aluno_id || !status) {
      return NextResponse.json({ error: 'aluno_id e status são obrigatórios' }, { status: 400 })
    }

    const now = new Date().toISOString()
    const payload = {
      status,
      ultima_sync: status === 'sincronizado' ? now : null,
      foto_enviada: foto_enviada ?? (status === 'sincronizado'),
      erro_detalhe: erro_detalhe || null,
      updated_at: now
    }

    if (dispositivo_id) {
      const { error: upsertErr } = await supabase
        .from('portaria_sync')
        .upsert({
          aluno_id: String(aluno_id),
          dispositivo_id: String(dispositivo_id),
          ...payload,
        }, { onConflict: 'aluno_id,dispositivo_id' })
      if (upsertErr) throw upsertErr
    } else {
      const { error: updErr } = await supabase
        .from('portaria_sync')
        .update(payload)
        .eq('aluno_id', String(aluno_id))
      if (updErr) throw updErr
    }

    // Atualizar status do dispositivo para online se enviou com sucesso
    if (status === 'sincronizado' && dispositivo_id) {
      await supabase.from('portaria_dispositivos').update({
        status: 'online',
        ultima_comunicacao: new Date().toISOString()
      }).eq('id', dispositivo_id)
    }

    // Registrar log estruturado da confirmação recebida do daemon local
    if (status === 'sincronizado' || status === 'erro') {
      let resolvedAlunoNome = alunoNomeBody || null
      let resolvedNumericId = numericIdBody ?? null
      let resolvedDevNome = devNomeBody || null
      let resolvedDevIp: string | null = devIpBody || null

      if (!resolvedAlunoNome && aluno_id !== '0') {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(aluno_id))
        const { data: aRow } = await supabase
          .from('alunos')
          .select('nome, matricula')
          .or(isUuid ? `id.eq.${aluno_id},matricula.eq.${aluno_id}` : `matricula.eq.${aluno_id}`)
          .limit(1)
          .maybeSingle()
        if (aRow) {
          resolvedAlunoNome = aRow.nome
          if (!resolvedNumericId && aRow.matricula) resolvedNumericId = aRow.matricula
        }
      }

      if (dispositivo_id && (!resolvedDevNome || !resolvedDevIp)) {
        const { data: dRow } = await supabase
          .from('portaria_dispositivos')
          .select('nome, ip')
          .eq('id', String(dispositivo_id))
          .maybeSingle()
        if (dRow) {
          if (!resolvedDevNome) resolvedDevNome = dRow.nome
          if (!resolvedDevIp) resolvedDevIp = dRow.ip
        }
      }

      const isDelete = acaoBody === 'delete' || String(erro_detalhe || '').toLowerCase().includes('exclus')
      const logStatus: PortariaLogStatus =
        status === 'erro' ? 'erro' : (erro_detalhe ? 'aviso' : 'sucesso')

      await applyPortariaPhotoOutcomeToStudent({
        alunoId: String(aluno_id),
        fotoEnviada: foto_enviada ?? (status === 'sincronizado'),
        erroDetalhe: erro_detalhe || null,
        dispositivoId: dispositivo_id ? String(dispositivo_id) : null,
        dispositivoNome: resolvedDevNome,
        dispositivoIp: resolvedDevIp,
        atualizadoEm: now,
      })

      await recordPortariaMovimentacao({
        direcao: 'erp_para_catraca',
        categoria: isDelete ? 'exclusao_aluno' : 'cadastro_aluno',
        acao: status === 'erro' ? 'DAEMON_ERRO_SYNC' : (isDelete ? 'DAEMON_EXCLUSAO_CATRACA' : 'DAEMON_GRAVACAO_CATRACA'),
        titulo: status === 'erro'
          ? `Falha ao sincronizar aluno na catraca`
          : (isDelete ? 'Aluno removido da catraca pelo daemon' : 'Aluno gravado na catraca pelo daemon'),
        descricao: `${resolvedAlunoNome || `ID ${aluno_id}`} ${resolvedDevNome ? `→ ${resolvedDevNome}` : ''}: ${status === 'sincronizado' ? (foto_enviada ? 'cadastro e foto facial gravados' : 'cadastro gravado (sem foto)') : 'erro na transmissão'}${erro_detalhe ? ` (${erro_detalhe})` : ''}.`,
        status: logStatus,
        origem: 'daemon_python',
        dispositivoId: dispositivo_id ? String(dispositivo_id) : null,
        dispositivoNome: resolvedDevNome,
        dispositivoIp: resolvedDevIp,
        alunoId: String(aluno_id),
        alunoNome: resolvedAlunoNome,
        numericId: resolvedNumericId,
        detalhes: { statusFila: status, foto_enviada: Boolean(foto_enviada), erro_detalhe: erro_detalhe || null },
      })
    }

    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error('[Sync Queue POST Error]', err.message)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

/**
 * PUT /api/portaria/sync-queue
 * Força o re-enfileiramento de TODOS os alunos ativos para todos os leitores iDFace.
 */
export async function PUT(req: NextRequest) {
  const { user, errorResponse } = await requireStaff(req)
  if (errorResponse) return errorResponse

  try {
    // 1. Buscar todos os dispositivos iDFace
    const { data: devices, error: devErr } = await supabase.from('portaria_dispositivos').select('id, nome, ip')
    if (devErr) throw devErr

    if (!devices || devices.length === 0) {
      return NextResponse.json({ error: 'Nenhum dispositivo cadastrado' }, { status: 400 })
    }

    // 2. Buscar todos os alunos ativos
    const { data: alunos, error: alunosErr } = await supabase
      .from('alunos')
      .select('id')
      .or('status.neq.inativo,status.is.null')

    if (alunosErr) throw alunosErr

    if (!alunos || alunos.length === 0) {
      return NextResponse.json({ message: 'Nenhum aluno ativo encontrado para sincronizar', count: 0 })
    }

    // 3. Gerar entradas de sync em lote
    const rowsToSync: any[] = []
    const now = new Date().toISOString()

    for (const a of alunos) {
      for (const dev of devices) {
        rowsToSync.push({
          aluno_id: a.id,
          dispositivo_id: dev.id,
          status: 'pendente',
          erro_detalhe: 'Sincronização global solicitada pelo administrador',
          updated_at: now
        })
      }
    }

    // Upsert em lotes de 200
    const chunkSize = 200
    for (let i = 0; i < rowsToSync.length; i += chunkSize) {
      const chunk = rowsToSync.slice(i, i + chunkSize)
      const { error: upsertErr } = await supabase.from('portaria_sync').upsert(chunk, { onConflict: 'aluno_id,dispositivo_id' })
      if (upsertErr) console.error('[Sync Queue Enqueue Error]', upsertErr.message)
    }

    const { atorNome, atorPerfil } = await resolveActorFromUser(user)
    await recordPortariaMovimentacao({
      direcao: 'erp_para_catraca',
      categoria: 'fila_sincronizacao',
      acao: 'SYNC_GLOBAL_ENFILEIRAR',
      titulo: `Sincronização global agendada (${alunos.length} aluno(s))`,
      descricao: `Todos os ${alunos.length} alunos ativos foram enfileirados para ${devices.length} catraca(s) (${rowsToSync.length} operações).`,
      status: 'sucesso',
      origem: 'web_erp',
      atorNome,
      atorPerfil,
      dispositivosAlvo: devices.map((d: any) => ({
        id: d.id,
        nome: d.nome || d.id,
        ip: d.ip || null,
        status: 'enfileirado_daemon',
      })),
      detalhes: { totalAlunos: alunos.length, totalDispositivos: devices.length, totalOperacoes: rowsToSync.length },
    })

    return NextResponse.json({
      success: true,
      message: `${alunos.length} alunos enfileirados para ${devices.length} leitores iDFace com sucesso!`,
      total_operacoes: rowsToSync.length
    })
  } catch (err: any) {
    console.error('[Sync Queue PUT Error]', err.message)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

/**
 * DELETE /api/portaria/sync-queue
 * Enfileira a exclusão de TODOS os alunos inativos, cancelados ou removidos das catracas.
 */
export async function DELETE(req: NextRequest) {
  const { user, errorResponse } = await requireStaff(req)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(req.url)
    if (searchParams.get('clear_all') === 'true') {
      const { count: clearedCount } = await supabase
        .from('portaria_sync')
        .select('*', { count: 'exact', head: true })
        .in('status', ['pendente', 'erro'])
      const { error: delErr } = await supabase
        .from('portaria_sync')
        .delete()
        .in('status', ['pendente', 'erro'])
      if (delErr) throw delErr

      const { atorNome, atorPerfil } = await resolveActorFromUser(user)
      await recordPortariaMovimentacao({
        direcao: 'erp_para_catraca',
        categoria: 'fila_sincronizacao',
        acao: 'LIMPAR_FILA_PENDENCIAS',
        titulo: `Fila de pendências zerada (${clearedCount || 0} item(ns))`,
        descricao: `Operador limpou manualmente ${clearedCount || 0} pendência(s) da fila de envio para as catracas.`,
        status: 'aviso',
        origem: 'web_erp',
        atorNome,
        atorPerfil,
        detalhes: { itensRemovidos: clearedCount || 0 },
      })

      return NextResponse.json({ success: true, message: 'Fila de pendências limpa com sucesso!' })
    }

    const bodyForSingle = req.headers.get('content-type')?.includes('application/json')
      ? await req.json().catch(() => ({}))
      : {}
    const singleAlunoId = searchParams.get('aluno_id') || bodyForSingle?.aluno_id
    const singleDispositivoId = searchParams.get('dispositivo_id') || bodyForSingle?.dispositivo_id

    if (singleAlunoId) {
      let countQuery = supabase
        .from('portaria_sync')
        .select('*', { count: 'exact', head: true })
        .eq('aluno_id', String(singleAlunoId))
        .in('status', ['pendente', 'erro'])

      let delQuery = supabase
        .from('portaria_sync')
        .delete()
        .eq('aluno_id', String(singleAlunoId))
        .in('status', ['pendente', 'erro'])

      if (singleDispositivoId) {
        countQuery = countQuery.eq('dispositivo_id', String(singleDispositivoId))
        delQuery = delQuery.eq('dispositivo_id', String(singleDispositivoId))
      }

      const { count: removedCount } = await countQuery
      const { error: singleDelErr } = await delQuery
      if (singleDelErr) throw singleDelErr

      return NextResponse.json({
        success: true,
        removedCount: removedCount || 0,
        message: `${removedCount || 0} envio(s) pendente(s) removido(s) da fila.`,
      })
    }
    // 1. Buscar todos os dispositivos iDFace
    const { data: devices, error: devErr } = await supabase.from('portaria_dispositivos').select('id, nome, ip')
    if (devErr) throw devErr

    if (!devices || devices.length === 0) {
      return NextResponse.json({ error: 'Nenhum dispositivo cadastrado' }, { status: 400 })
    }

    // 2. Buscar TODOS os alunos ativos no ERP (matrículas e IDs)
    const { data: ativos } = await supabase
      .from('alunos')
      .select('id, matricula')
      .or('status.neq.inativo,status.is.null')

    const activeIds = new Set<string>()
    for (const a of ativos || []) {
      if (a.id) activeIds.add(String(a.id))
      if (a.matricula) activeIds.add(String(a.matricula))
      const numMat = parseInt(String(a.matricula || '').replace(/\D/g, ''), 10)
      if (!isNaN(numMat) && numMat > 0) activeIds.add(String(numMat))
    }

    // 3. Buscar TODOS os alunos inativos no ERP
    const { data: inativos } = await supabase
      .from('alunos')
      .select('id, matricula')
      .not('status', 'in', '(matriculado,cursando,ativo,Cursando,Matriculado,Ativo)')

    // 4. Buscar histórico de registros em portaria_sync e portaria_eventos
    const { data: syncRows } = await supabase.from('portaria_sync').select('aluno_id')
    const { data: eventRows } = await supabase.from('portaria_eventos').select('aluno_id, user_id_equipamento').limit(1000)

    const targetStudentIds = new Set<string>()

    // Adicionar inativos explícitos do ERP
    for (const i of inativos || []) {
      if (i.matricula) {
        const num = parseInt(String(i.matricula).replace(/\D/g, ''), 10)
        if (!isNaN(num) && num > 0) targetStudentIds.add(String(num))
      } else if (i.id) {
        targetStudentIds.add(String(i.id))
      }
    }

    // Adicionar IDs presentes no sync que não estão ativos no ERP (apenas números válidos > 0)
    for (const s of syncRows || []) {
      const idStr = String(s.aluno_id || '').trim()
      if (idStr && idStr !== '0' && idStr !== 'null' && idStr !== 'undefined' && !activeIds.has(idStr)) {
        const num = parseInt(idStr.replace(/\D/g, ''), 10)
        if (!isNaN(num) && num > 0) {
          targetStudentIds.add(String(num))
        }
      }
    }

    // Adicionar IDs presentes nos eventos que não estão ativos no ERP (apenas números válidos > 0)
    for (const e of eventRows || []) {
      const raw = e.user_id_equipamento || e.aluno_id
      if (!raw || raw === '0' || raw === 0) continue
      const idStr = String(raw).trim()
      if (idStr && idStr !== '0' && idStr !== 'null' && idStr !== 'undefined' && !activeIds.has(idStr)) {
        const num = parseInt(idStr.replace(/\D/g, ''), 10)
        if (!isNaN(num) && num > 0) {
          targetStudentIds.add(String(num))
        }
      }
    }

    if (targetStudentIds.size === 0) {
      return NextResponse.json({ message: 'Nenhum aluno inativo ou removido encontrado para exclusão', count: 0 })
    }

    // 4. Gerar entradas de exclusão pendente
    const rowsToSync: any[] = []
    const now = new Date().toISOString()

    for (const id of Array.from(targetStudentIds)) {
      for (const dev of devices) {
        rowsToSync.push({
          aluno_id: id,
          dispositivo_id: dev.id,
          status: 'pendente',
          erro_detalhe: 'Exclusão de inativo/removido solicitada pelo administrador',
          updated_at: now
        })
      }
    }

    // Upsert em lotes de 200
    const chunkSize = 200
    for (let i = 0; i < rowsToSync.length; i += chunkSize) {
      const chunk = rowsToSync.slice(i, i + chunkSize)
      const { error: upsertErr } = await supabase.from('portaria_sync').upsert(chunk, { onConflict: 'aluno_id,dispositivo_id' })
      if (upsertErr) console.error('[Purge Queue Enqueue Error]', upsertErr.message)
    }

    const { atorNome, atorPerfil } = await resolveActorFromUser(user)
    await recordPortariaMovimentacao({
      direcao: 'erp_para_catraca',
      categoria: 'exclusao_aluno',
      acao: 'ENFILEIRAR_EXCLUSAO_INATIVOS',
      titulo: `Exclusão de ${targetStudentIds.size} inativo(s) agendada`,
      descricao: `${targetStudentIds.size} ID(s) inativos/removidos enfileirados para exclusão em ${devices.length} catraca(s) (${rowsToSync.length} operações).`,
      status: 'sucesso',
      origem: 'web_erp',
      atorNome,
      atorPerfil,
      dispositivosAlvo: devices.map((d: any) => ({
        id: d.id,
        nome: d.nome || d.id,
        ip: d.ip || null,
        status: 'enfileirado_daemon',
      })),
      detalhes: { totalInativos: targetStudentIds.size, totalDispositivos: devices.length, totalOperacoes: rowsToSync.length },
    })

    return NextResponse.json({
      success: true,
      message: `${targetStudentIds.size} alunos inativos/removidos enfileirados para exclusão das catracas com sucesso!`,
      total_operacoes: rowsToSync.length
    })
  } catch (err: any) {
    console.error('[Sync Queue DELETE Error]', err.message)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
