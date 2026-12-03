import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { requireStaff } from '@/lib/server/authGuard'
import { createAdminClient } from '@/lib/server/supabaseServerFactory'
import { getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'
import { invalidateAlunosCache } from '@/lib/server/turmasGruposCache'
import { clearPerfilAcessoCache } from '@/lib/server/perfilAcessoCache'
import { invalidateServerPhotoCache } from '@/lib/server/studentPhotoServerCache'
import { syncStudentToDevices } from '@/lib/portariaSync'
import { sendPushNotification } from '@/lib/server/pushService'
import { PORTARIA_LOG_MODULO } from '@/lib/portariaMovimentacoesHelpers'
import { isValidStudentPhoto } from '@/lib/utils'
import { SCHOOL_TIMEZONE, formatDateTimeSchoolBR } from '@/lib/autorizacoes/saidaSozinhoUtils'

export const dynamic = 'force-dynamic'

export type FotoRevisaoStatus = 'pendente_revisao' | 'aprovada' | 'reprovada' | 'revertida'
export type PortariaFotoEstado = 'sincronizado' | 'pendente' | 'erro' | 'nao_enfileirado' | 'sem_dispositivos'

export interface PortariaDispositivoFotoStatus {
  dispositivoId: string
  nome: string
  ip: string
  dispositivoStatus: string
  syncStatus: string
  fotoEnviada: boolean
  ultimaSync: string | null
  ultimaSyncFormatada: string | null
  erroDetalhe: string | null
}

export interface AdminFotoTrocaRegistro {
  id: string
  protocolo: string
  acao: string
  dataHoraIso: string
  dataHoraFormatada: string
  isHoje: boolean
  is7Dias: boolean
  isRegistroAtual: boolean
  trocasDoAlunoCount: number
  alunoId: string
  alunoNome: string
  alunoMatricula: string
  alunoTurma: string
  alunoFotoAtual: string | null
  fotoAnterior: string | null
  fotoNova: string | null
  atorTipo: 'responsavel' | 'aluno' | 'staff'
  origem: 'agenda_digital' | 'gestao_escolar'
  responsavelId: string
  responsavelNome: string
  responsavelParentesco: string
  responsavelEmail: string
  responsavelTelefone: string
  responsavelCpfMascarado: string
  revisaoStatus: FotoRevisaoStatus
  revisaoPor: string
  revisaoEm: string | null
  revisaoEmFormatada: string | null
  revisaoMotivo: string
  portaria: {
    estado: PortariaFotoEstado
    totalDispositivos: number
    sincronizados: number
    pendentes: number
    erros: number
    ultimaSyncFormatada: string | null
    dispositivos: PortariaDispositivoFotoStatus[]
  }
  ip: string
  userAgent: string
}

async function fetchInChunks<T = any>(
  items: string[],
  chunkSize: number,
  fetcher: (chunk: string[]) => Promise<T[]>
): Promise<T[]> {
  const unique = Array.from(new Set(items.map((x) => String(x || '').trim()).filter(Boolean)))
  if (unique.length === 0) return []
  const chunks: string[][] = []
  for (let i = 0; i < unique.length; i += chunkSize) {
    chunks.push(unique.slice(i, i + chunkSize))
  }
  const results = await Promise.all(chunks.map((c) => fetcher(c)))
  return results.flat()
}

function normalizeTextKey(val?: string | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

function isAliasLikeName(name?: string | null): boolean {
  const s = String(name || '').trim()
  if (!s) return true
  if (s.includes('@')) return true
  if (/\d/.test(s)) return true
  if (!s.includes(' ')) return true
  return false
}

function buildPortariaSummary(
  studentRefs: string[],
  numericId: number | null,
  photoChangedAtIso: string,
  devices: any[],
  syncRowsByRef: Map<string, any[]>,
  daemonLogs: any[]
): AdminFotoTrocaRegistro['portaria'] {
  if (!devices || devices.length === 0) {
    return {
      estado: 'sem_dispositivos',
      totalDispositivos: 0,
      sincronizados: 0,
      pendentes: 0,
      erros: 0,
      ultimaSyncFormatada: null,
      dispositivos: [],
    }
  }

  // Consolida linhas da tabela portaria_sync associadas a qualquer referência do aluno (id, matrícula, código)
  const rowByDev = new Map<string, any>()
  for (const ref of studentRefs) {
    const rows = syncRowsByRef.get(ref) || []
    for (const r of rows) {
      if (!r?.dispositivo_id) continue
      const devId = String(r.dispositivo_id)
      const prev = rowByDev.get(devId)
      if (!prev) {
        rowByDev.set(devId, r)
      } else {
        const tPrev = new Date(prev.ultima_sync || prev.updated_at || 0).getTime()
        const tCur = new Date(r.ultima_sync || r.updated_at || 0).getTime()
        if (tCur >= tPrev) rowByDev.set(devId, r)
      }
    }
  }

  // Cruza com logs reais do daemon/portaria em system_logs (ex.: Sincronizar_Catraca.py)
  const refSet = new Set(studentRefs.map((r) => String(r).trim()).filter(Boolean))
  const changedMs = photoChangedAtIso ? new Date(photoChangedAtIso).getTime() : 0
  const daemonSuccessByDevKey = new Map<string, { dataHora: string; fotoEnviada: boolean; detalhe: string | null }>()

  for (const log of daemonLogs) {
    const det = log?.detalhes_depois && typeof log.detalhes_depois === 'object' ? log.detalhes_depois : {}
    const logAlunoId = det.alunoId ? String(det.alunoId).trim() : ''
    const logNumId = det.numericId !== undefined && det.numericId !== null ? Number(det.numericId) : null
    const matchesStudent =
      (logAlunoId && refSet.has(logAlunoId)) ||
      (numericId !== null && !Number.isNaN(numericId) && logNumId === numericId)

    if (!matchesStudent) continue
    const logMs = log.data_hora ? new Date(log.data_hora).getTime() : 0
    // Considera logs ocorridos a partir da atualização da foto (tolerância de 15s por skew de relógio)
    if (changedMs > 0 && logMs > 0 && logMs + 15_000 < changedMs) continue

    if (log.acao === 'DAEMON_GRAVACAO_CATRACA' && String(log.status || '').toLowerCase() === 'sucesso') {
      const devIdKey = det.dispositivoId ? String(det.dispositivoId).trim() : ''
      const devIpKey = det.dispositivoIp ? String(det.dispositivoIp).trim() : ''
      const devNomeKey = det.dispositivoNome ? normalizeTextKey(det.dispositivoNome) : ''
      const nestedDet = det.detalhes && typeof det.detalhes === 'object' ? det.detalhes : {}
      const fotoEnv = nestedDet.foto_enviada !== undefined ? Boolean(nestedDet.foto_enviada) : det.foto_enviada !== false
      const entry = {
        dataHora: String(log.data_hora || ''),
        fotoEnviada: fotoEnv,
        detalhe: 'Sincronizado pelo daemon local (Sincronizar_Catraca.py)',
      }
      for (const k of [devIdKey, devIpKey, devNomeKey].filter(Boolean)) {
        const existing = daemonSuccessByDevKey.get(k)
        if (!existing || new Date(entry.dataHora).getTime() > new Date(existing.dataHora).getTime()) {
          daemonSuccessByDevKey.set(k, entry)
        }
      }
    } else if (Array.isArray(det.dispositivos)) {
      const nestedDet = det.detalhes && typeof det.detalhes === 'object' ? det.detalhes : {}
      const nestedDevs = Array.isArray(nestedDet.dispositivos) ? nestedDet.dispositivos : []
      const mergedDevs = [...det.dispositivos, ...nestedDevs]
      for (const dItem of mergedDevs) {
        if (dItem?.status === 'sincronizado_direto' && dItem?.fotoEnviada !== false) {
          const entry = {
            dataHora: String(log.data_hora || ''),
            fotoEnviada: true,
            detalhe: 'Sincronizado diretamente pelo ERP',
          }
          for (const k of [
            dItem.dispositivoId ? String(dItem.dispositivoId).trim() : '',
            dItem.id ? String(dItem.id).trim() : '',
            dItem.ip ? String(dItem.ip).trim() : '',
            dItem.dispositivo ? normalizeTextKey(dItem.dispositivo) : '',
            dItem.nome ? normalizeTextKey(dItem.nome) : '',
          ].filter(Boolean)) {
            const existing = daemonSuccessByDevKey.get(k)
            if (!existing || new Date(entry.dataHora).getTime() > new Date(existing.dataHora).getTime()) {
              daemonSuccessByDevKey.set(k, entry)
            }
          }
        }
      }
    }
  }

  let sincronizados = 0
  let pendentes = 0
  let erros = 0
  let matchedAnyRow = false
  let latestSyncIso: string | null = null

  const dispositivos: PortariaDispositivoFotoStatus[] = devices.map((dev) => {
    const devIdStr = String(dev.id)
    const row = rowByDev.get(devIdStr)
    const daemonMatch =
      daemonSuccessByDevKey.get(devIdStr) ||
      daemonSuccessByDevKey.get(String(dev.ip || '').trim()) ||
      daemonSuccessByDevKey.get(normalizeTextKey(dev.nome)) ||
      null

    let syncStatus = row ? String(row.status || 'nao_enfileirado').toLowerCase() : 'nao_enfileirado'
    let fotoEnviada = Boolean(row?.foto_enviada)
    let ultimaSync: string | null = row?.ultima_sync || row?.updated_at || null
    let erroDetalhe: string | null = row?.erro_detalhe ? String(row.erro_detalhe) : null

    const rowSyncMs = ultimaSync ? new Date(ultimaSync).getTime() : 0
    const daemonMs = daemonMatch?.dataHora ? new Date(daemonMatch.dataHora).getTime() : 0

    // Se há confirmação recente do daemon após a troca da foto (ou sem linha em portaria_sync), prevalece o estado sincronizado
    if (daemonMatch && (!row || syncStatus !== 'sincronizado' || !fotoEnviada || daemonMs >= rowSyncMs)) {
      syncStatus = 'sincronizado'
      fotoEnviada = daemonMatch.fotoEnviada
      ultimaSync = daemonMatch.dataHora || ultimaSync
      erroDetalhe = null
    }

    if (row || daemonMatch) {
      matchedAnyRow = true
      if (syncStatus === 'erro') {
        erros++
      } else if (syncStatus === 'sincronizado' && fotoEnviada) {
        sincronizados++
      } else {
        pendentes++
      }
      if (ultimaSync) {
        if (!latestSyncIso || new Date(ultimaSync).getTime() > new Date(latestSyncIso).getTime()) {
          latestSyncIso = ultimaSync
        }
      }
    }

    return {
      dispositivoId: devIdStr,
      nome: String(dev.nome || 'Catraca'),
      ip: String(dev.ip || ''),
      dispositivoStatus: String(dev.status || 'desconhecido'),
      syncStatus,
      fotoEnviada,
      ultimaSync,
      ultimaSyncFormatada: ultimaSync ? formatDateTimeSchoolBR(ultimaSync) : null,
      erroDetalhe,
    }
  })

  let estado: PortariaFotoEstado = 'nao_enfileirado'
  if (!matchedAnyRow) {
    estado = 'nao_enfileirado'
  } else if (erros > 0) {
    estado = 'erro'
  } else if (sincronizados === devices.length) {
    estado = 'sincronizado'
  } else {
    estado = 'pendente'
  }

  return {
    estado,
    totalDispositivos: devices.length,
    sincronizados,
    pendentes,
    erros,
    ultimaSyncFormatada: latestSyncIso ? formatDateTimeSchoolBR(latestSyncIso) : null,
    dispositivos,
  }
}

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const url = new URL(request.url)
    const incluirEquipe = url.searchParams.get('incluir_equipe') === 'true'

    const supabase = createAdminClient()

    // Fase 1: Buscar logs de foto, alunos com marcação direta, turmas, catracas e equipe (sem sofrer truncamento de 1.000 linhas)
    const [logsRes, alunosComFotoRes, turmasGrupos, devicesRes, sysUsersRes] =
      await Promise.all([
        supabase
          .from('logs_auditoria')
          .select('id, registro_id, acao, dados_antigos, dados_novos, usuario_id, data_hora')
          .eq('tabela_nome', 'alunos_foto')
          .order('data_hora', { ascending: false })
          .limit(500),
        supabase
          .from('alunos')
          .select('id, nome, matricula, turma, status, foto, foto_url, dados, updated_at')
          .not('dados->>fotoAtualizadaEm', 'is', null)
          .limit(1000),
        getCachedTurmasAndGrupos(),
        supabase.from('portaria_dispositivos').select('id, nome, ip, status').order('nome', { ascending: true }),
        supabase.from('system_users').select('id, auth_id, email, nome'),
      ])

    if (logsRes.error) {
      throw new Error(logsRes.error.message)
    }

    const allTurmas = turmasGrupos?.allTurmas || []
    const turmaNameMap = new Map<string, string>()
    for (const t of allTurmas) {
      const tNome = String(t?.nome || t?.dados?.nome || '').trim()
      if (!tNome) continue
      if (t.id) turmaNameMap.set(String(t.id).trim(), tNome)
      if (t.codigo) turmaNameMap.set(String(t.codigo).trim(), tNome)
      if (t.dados?.codigo) turmaNameMap.set(String(t.dados.codigo).trim(), tNome)
      turmaNameMap.set(tNome, tNome)
    }

    const resolveTurmaLabel = (rawTurma?: string | null): string => {
      const clean = String(rawTurma || '').trim()
      if (!clean) return 'Sem Turma'
      return turmaNameMap.get(clean) || clean.split('-')[0].trim() || clean
    }

    const rawLogs = logsRes.data || []
    const alunosRows: any[] = [...(alunosComFotoRes.data || [])]
    const loadedAlunoKeys = new Set<string>()
    for (const a of alunosRows) {
      if (a?.id) loadedAlunoKeys.add(String(a.id).trim())
      if (a?.matricula) loadedAlunoKeys.add(String(a.matricula).trim())
      if (a?.dados?.codigo) loadedAlunoKeys.add(String(a.dados.codigo).trim())
    }

    const missingAlunoRefs: string[] = []
    for (const row of rawLogs) {
      const d = row.dados_novos && typeof row.dados_novos === 'object' ? row.dados_novos : {}
      const ref = String(d.alunoId || row.registro_id || '').trim()
      if (ref && !loadedAlunoKeys.has(ref)) missingAlunoRefs.push(ref)
    }

    if (missingAlunoRefs.length > 0) {
      const isUuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      const uuidRefs = missingAlunoRefs.filter((r) => isUuidRe.test(r))
      const otherRefs = missingAlunoRefs.filter((r) => !isUuidRe.test(r))

      const [byIdRows, byMatRows] = await Promise.all([
        fetchInChunks(uuidRefs, 80, async (chunk) => {
          const { data } = await supabase
            .from('alunos')
            .select('id, nome, matricula, turma, status, foto, foto_url, dados, updated_at')
            .in('id', chunk)
          return data || []
        }),
        fetchInChunks(otherRefs, 80, async (chunk) => {
          const { data } = await supabase
            .from('alunos')
            .select('id, nome, matricula, turma, status, foto, foto_url, dados, updated_at')
            .in('matricula', chunk)
          return data || []
        }),
      ])
      for (const a of [...byIdRows, ...byMatRows]) {
        if (a?.id && !loadedAlunoKeys.has(String(a.id).trim())) {
          alunosRows.push(a)
          loadedAlunoKeys.add(String(a.id).trim())
        }
      }
    }

    const alunoById = new Map<string, any>()
    const allTargetStudentIds: string[] = []
    const allTargetStudentRefs: string[] = []
    for (const a of alunosRows) {
      if (a?.id) {
        const idStr = String(a.id).trim()
        alunoById.set(idStr, a)
        allTargetStudentIds.push(idStr)
        allTargetStudentRefs.push(idStr)
      }
      if (a?.matricula) {
        const matStr = String(a.matricula).trim()
        alunoById.set(matStr, a)
        allTargetStudentRefs.push(matStr)
      }
      if (a?.dados?.codigo) {
        const codStr = String(a.dados.codigo).trim()
        alunoById.set(codStr, a)
        allTargetStudentRefs.push(codStr)
      }
    }
    for (const ref of missingAlunoRefs) {
      allTargetStudentRefs.push(ref)
    }

    // Fase 2: Consultas direcionadas por IDs/referências dos alunos envolvidos (sem limite global de 1.000 linhas)
    const logRespIds = rawLogs
      .map((r: any) => String(r?.dados_novos?.responsavelId || '').trim())
      .filter(Boolean)
    const logUserIds = rawLogs
      .map((r: any) => String(r?.usuario_id || '').trim())
      .filter(Boolean)
    const logEmails = rawLogs
      .map((r: any) => String(r?.dados_novos?.atualizadoPorEmail || '').trim().toLowerCase())
      .filter((e: string) => Boolean(e) && !e.endsWith('@impactoedu.local'))

    const numericRefs = allTargetStudentRefs
      .map((r) => parseInt(r.replace(/\D/g, ''), 10))
      .filter((n) => !Number.isNaN(n) && n > 0)
      .map(String)
    const allPortariaSearchRefs = Array.from(new Set([...allTargetStudentRefs, ...numericRefs]))

    const [syncRows, linkRows, alunosAuditRows, daemonLogs] = await Promise.all([
      fetchInChunks(allPortariaSearchRefs, 80, async (chunk) => {
        const { data } = await supabase
          .from('portaria_sync')
          .select('aluno_id, dispositivo_id, status, foto_enviada, ultima_sync, erro_detalhe, updated_at')
          .in('aluno_id', chunk)
        return data || []
      }),
      fetchInChunks(allTargetStudentRefs, 80, async (chunk) => {
        const { data } = await supabase
          .from('aluno_responsavel')
          .select('aluno_id, responsavel_id, parentesco')
          .in('aluno_id', chunk)
        return data || []
      }),
      fetchInChunks(allTargetStudentIds, 15, async (chunk) => {
        const { data } = await supabase
          .from('logs_auditoria')
          .select(
            'id, registro_id, data_hora, old_foto:dados_antigos->>foto, old_foto_url:dados_antigos->>foto_url, old_dados_foto:dados_antigos->dados->>foto, old_dados_avatar:dados_antigos->dados->>avatarUrl, new_foto:dados_novos->>foto, new_foto_url:dados_novos->>foto_url, new_dados_foto:dados_novos->dados->>foto, new_dados_avatar:dados_novos->dados->>avatarUrl'
          )
          .eq('tabela_nome', 'alunos')
          .in('registro_id', chunk)
          .order('data_hora', { ascending: false })
          .limit(1000)
        return data || []
      }),
      fetchInChunks(allPortariaSearchRefs, 60, async (chunk) => {
        const { data } = await supabase
          .from('system_logs')
          .select('acao, status, data_hora, registro_id, detalhes_depois')
          .eq('modulo', PORTARIA_LOG_MODULO)
          .in('registro_id', chunk)
          .in('acao', ['DAEMON_GRAVACAO_CATRACA', 'ATUALIZAR_ALUNO_CATRACA', 'CADASTRAR_ALUNO_CATRACA'])
          .order('data_hora', { ascending: false })
          .limit(600)
        return data || []
      }),
    ])

    const allRespIdsToLoad = Array.from(
      new Set([
        ...logRespIds,
        ...linkRows.map((l: any) => String(l?.responsavel_id || '').trim()).filter(Boolean),
      ])
    )

    const [respByIdRows, respByAuthRows, respByEmailRows] = await Promise.all([
      fetchInChunks(allRespIdsToLoad, 80, async (chunk) => {
        const { data } = await supabase
          .from('responsaveis')
          .select('id, auth_id, nome, email, telefone, dados')
          .in('id', chunk)
        return data || []
      }),
      fetchInChunks(logUserIds, 80, async (chunk) => {
        const { data } = await supabase
          .from('responsaveis')
          .select('id, auth_id, nome, email, telefone, dados')
          .in('auth_id', chunk)
        return data || []
      }),
      fetchInChunks(logEmails, 80, async (chunk) => {
        const { data } = await supabase
          .from('responsaveis')
          .select('id, auth_id, nome, email, telefone, dados')
          .in('email', chunk)
        return data || []
      }),
    ])

    const staffEmails = new Set<string>()
    const staffAuthIds = new Set<string>()
    for (const su of sysUsersRes.data || []) {
      if (su?.email) staffEmails.add(String(su.email).trim().toLowerCase())
      if (su?.auth_id) staffAuthIds.add(String(su.auth_id).trim())
      if (su?.id) staffAuthIds.add(String(su.id).trim())
    }

    const respById = new Map<string, any>()
    const respByEmailList = new Map<string, any[]>()
    const respByAuthId = new Map<string, any>()
    const addRespToMaps = (r: any) => {
      if (!r?.id) return
      const idStr = String(r.id).trim()
      if (respById.has(idStr)) return
      respById.set(idStr, r)

      for (const em of [r.email, r.dados?.email]) {
        const cleanEm = String(em || '').trim().toLowerCase()
        if (cleanEm) {
          const arr = respByEmailList.get(cleanEm) || []
          arr.push(r)
          respByEmailList.set(cleanEm, arr)
        }
      }
      for (const aid of [r.auth_id, r.dados?.auth_id, r.dados?.user_id, r.id]) {
        const cleanAid = String(aid || '').trim()
        if (cleanAid && !respByAuthId.has(cleanAid)) {
          respByAuthId.set(cleanAid, r)
        }
      }
    }
    for (const r of [...respByIdRows, ...respByAuthRows, ...respByEmailRows]) {
      addRespToMaps(r)
    }

    const linkParentescoMap = new Map<string, string>()
    const firstRespByAlunoMap = new Map<string, string>()
    const respIdsByAlunoMap = new Map<string, Set<string>>()
    for (const l of linkRows) {
      const aKey = String(l.aluno_id || '').trim()
      const rKey = String(l.responsavel_id || '').trim()
      if (!aKey || !rKey) continue
      if (l.parentesco) linkParentescoMap.set(`${aKey}::${rKey}`, String(l.parentesco).trim())
      if (!firstRespByAlunoMap.has(aKey)) firstRespByAlunoMap.set(aKey, rKey)
      const set = respIdsByAlunoMap.get(aKey) || new Set<string>()
      set.add(rKey)
      respIdsByAlunoMap.set(aKey, set)
    }

    // Indexa histórico de auditoria da tabela `alunos` por alunoId para recuperar fotoAnterior/fotoNova de trocas antigas
    const alunosAuditByStudent = new Map<string, Array<{
      ts: number
      oldFoto: string | null
      newFoto: string | null
    }>>()
    for (const ar of alunosAuditRows) {
      const regId = String(ar.registro_id || '').trim()
      if (!regId) continue
      const ts = ar.data_hora ? new Date(ar.data_hora).getTime() : 0
      const oldCand = [ar.old_foto, ar.old_foto_url, ar.old_dados_foto, ar.old_dados_avatar].find((c) =>
        isValidStudentPhoto(c)
      ) || null
      const newCand = [ar.new_foto, ar.new_foto_url, ar.new_dados_foto, ar.new_dados_avatar].find((c) =>
        isValidStudentPhoto(c)
      ) || null
      if (!oldCand && !newCand) continue
      const arr = alunosAuditByStudent.get(regId) || []
      arr.push({ ts, oldFoto: oldCand, newFoto: newCand })
      alunosAuditByStudent.set(regId, arr)
    }

    const devices = devicesRes.data || []
    const syncRowsByRef = new Map<string, any[]>()
    for (const row of syncRows) {
      const aid = String(row.aluno_id || '').trim()
      if (!aid) continue
      const arr = syncRowsByRef.get(aid) || []
      arr.push(row)
      syncRowsByRef.set(aid, arr)
    }

    const nowMs = Date.now()
    const todayYmd = new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIMEZONE }).format(new Date())

    const seenLatestByAluno = new Set<string>()
    const studentCountMap = new Map<string, number>()

    const parsedLogs: AdminFotoTrocaRegistro[] = []

    for (const row of rawLogs) {
      const d = row.dados_novos && typeof row.dados_novos === 'object' ? row.dados_novos : {}
      const dOld = row.dados_antigos && typeof row.dados_antigos === 'object' ? row.dados_antigos : {}
      const rawAlunoRef = String(d.alunoId || row.registro_id || '').trim()
      if (!rawAlunoRef) continue

      const student = alunoById.get(rawAlunoRef)
      const alunoId = String(student?.id || rawAlunoRef).trim()
      const studentRefs = Array.from(
        new Set(
          [
            alunoId,
            rawAlunoRef,
            student?.matricula ? String(student.matricula).trim() : '',
            student?.dados?.codigo ? String(student.dados.codigo).trim() : '',
          ].filter(Boolean)
        )
      )

      const linkedRespIdsForStudent = new Set<string>()
      for (const sRef of studentRefs) {
        const set = respIdsByAlunoMap.get(sRef)
        if (set) set.forEach((id) => linkedRespIdsForStudent.add(id))
      }

      const rawEmailFromLog = String(d.atualizadoPorEmail || '').trim()
      const emailLower = rawEmailFromLog.toLowerCase()
      const uid = String(row.usuario_id || '').trim()
      const logNomeNorm = normalizeTextKey(d.atualizadoPor)

      // Resolução precisa do responsável vinculado ao aluno
      let matchedResp: any = null
      let matchedByDirectIdOrAuth = false

      if (d.responsavelId && respById.has(String(d.responsavelId).trim())) {
        matchedResp = respById.get(String(d.responsavelId).trim())
        matchedByDirectIdOrAuth = true
      } else if (uid && respByAuthId.has(uid)) {
        matchedResp = respByAuthId.get(uid)
        matchedByDirectIdOrAuth = true
      } else if (emailLower && respByEmailList.has(emailLower)) {
        const candidates = respByEmailList.get(emailLower) || []
        const linkedCandidates = candidates.filter((c) => linkedRespIdsForStudent.has(String(c.id).trim()))
        const pool = linkedCandidates.length > 0 ? linkedCandidates : candidates
        if (pool.length === 1) {
          matchedResp = pool[0]
        } else if (pool.length > 1) {
          matchedResp =
            pool.find((c) => logNomeNorm && normalizeTextKey(c.nome) === logNomeNorm) || pool[0]
        }
      }

      if (!matchedResp && logNomeNorm && !isAliasLikeName(d.atualizadoPor)) {
        for (const rid of linkedRespIdsForStudent) {
          const cand = respById.get(rid)
          if (cand && normalizeTextKey(cand.nome) === logNomeNorm) {
            matchedResp = cand
            matchedByDirectIdOrAuth = true
            break
          }
        }
      }

      let atorTipo: 'responsavel' | 'aluno' | 'staff' = 'responsavel'
      if (d.atualizadoPorTipo === 'staff' || d.atualizadoPorTipo === 'aluno' || d.atualizadoPorTipo === 'responsavel') {
        atorTipo = d.atualizadoPorTipo
      } else if (d.origem === 'gestao_escolar' || d.origem === 'gestao_alunos') {
        atorTipo = 'staff'
      } else if (!matchedResp && ((emailLower && staffEmails.has(emailLower)) || (uid && staffAuthIds.has(uid)))) {
        atorTipo = 'staff'
      }

      if (!incluirEquipe && atorTipo === 'staff') {
        continue
      }

      const origem: 'agenda_digital' | 'gestao_escolar' =
        atorTipo === 'staff' || d.origem === 'gestao_escolar' ? 'gestao_escolar' : 'agenda_digital'

      const isRegistroAtual = !seenLatestByAluno.has(alunoId)
      seenLatestByAluno.add(alunoId)
      studentCountMap.set(alunoId, (studentCountMap.get(alunoId) || 0) + 1)

      const rawFotoAtual =
        student?.foto ||
        student?.foto_url ||
        student?.dados?.foto ||
        student?.dados?.avatarUrl ||
        student?.dados?.fotoUrl ||
        null
      const alunoFotoAtual = isValidStudentPhoto(rawFotoAtual) ? rawFotoAtual : null

      const dataHoraIso = String(d.dataHoraIso || row.data_hora || '')
      const dataHoraFormatada = String(d.dataHoraFormatada || formatDateTimeSchoolBR(dataHoraIso))
      let logYmd = ''
      let ts = 0
      try {
        if (dataHoraIso) {
          const dt = new Date(dataHoraIso)
          ts = dt.getTime()
          logYmd = new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIMEZONE }).format(dt)
        }
      } catch {}

      let fotoAnteriorRaw = dOld.fotoAnterior || d.fotoAnterior || null
      let fotoNovaRaw = d.fotoNova || (isRegistroAtual ? alunoFotoAtual : null)

      // Recupera fotoAnterior/fotoNova de registros antigos via trigger `tabela_nome = 'alunos'` quando ausente
      if ((!isValidStudentPhoto(fotoAnteriorRaw) || !isValidStudentPhoto(fotoNovaRaw)) && ts > 0) {
        const auditEntries = alunosAuditByStudent.get(alunoId) || []
        let bestChangedAudit: { ts: number; oldFoto: string | null; newFoto: string | null } | null = null
        let bestChangedDiff = Infinity
        let bestAnyAudit: { ts: number; oldFoto: string | null; newFoto: string | null } | null = null
        let bestAnyDiff = Infinity

        for (const ae of auditEntries) {
          const diff = Math.abs(ae.ts - ts)
          if (diff > 120_000) continue
          const photoChanged = ae.oldFoto !== ae.newFoto
          if (photoChanged && diff < bestChangedDiff) {
            bestChangedDiff = diff
            bestChangedAudit = ae
          }
          if (diff < bestAnyDiff) {
            bestAnyDiff = diff
            bestAnyAudit = ae
          }
        }
        const chosenAudit = bestChangedAudit || bestAnyAudit
        if (chosenAudit) {
          if (!isValidStudentPhoto(fotoAnteriorRaw) && chosenAudit.oldFoto) {
            fotoAnteriorRaw = chosenAudit.oldFoto
          }
          if (!isValidStudentPhoto(fotoNovaRaw) && chosenAudit.newFoto) {
            fotoNovaRaw = chosenAudit.newFoto
          }
        }
      }

      const fotoAnterior = isValidStudentPhoto(fotoAnteriorRaw) ? fotoAnteriorRaw : null
      const fotoNova = isValidStudentPhoto(fotoNovaRaw) ? fotoNovaRaw : null

      const respId = String(d.responsavelId || matchedResp?.id || '').trim()
      const matchedLinkParentesco =
        (respId &&
          (linkParentescoMap.get(`${alunoId}::${respId}`) ||
            (student?.matricula ? linkParentescoMap.get(`${student.matricula}::${respId}`) : ''))) ||
        ''

      const responsavelTelefone = String(
        d.atualizadoPorTelefone ||
          matchedResp?.telefone ||
          matchedResp?.dados?.telefone ||
          matchedResp?.dados?.celular ||
          matchedResp?.dados?.whatsapp ||
          ''
      ).trim()

      // Nome do responsável: se o log salvou apelido/username (ex: 'ivan ross12') ou foi identificado diretamente pelo ID/Auth, usa o nome oficial em `responsaveis`
      const rawLogName = String(d.atualizadoPor || '').trim()
      const resolvedRespName =
        matchedResp?.nome &&
        atorTipo !== 'staff' &&
        (isAliasLikeName(rawLogName) || matchedByDirectIdOrAuth)
          ? String(matchedResp.nome).trim()
          : rawLogName || String(matchedResp?.nome || 'Responsável').trim()

      // E-mail do responsável: confere contra `responsaveis.email` / `dados.email` e ignora e-mail virtual
      const respDbEmail = String(matchedResp?.email || matchedResp?.dados?.email || '').trim()
      const cleanLogEmail = rawEmailFromLog.endsWith('@impactoedu.local') ? '' : rawEmailFromLog
      const resolvedRespEmail =
        matchedResp && respDbEmail && !respDbEmail.endsWith('@impactoedu.local')
          ? respDbEmail
          : cleanLogEmail || respDbEmail

      const codigoNumericSrc = String(student?.matricula || student?.dados?.codigo || alunoId)
      const numericIdParsed = parseInt(codigoNumericSrc.replace(/\D/g, ''), 10)
      const numericId = Number.isNaN(numericIdParsed) ? null : numericIdParsed

      const revObj = d.revisao || (isRegistroAtual ? student?.dados?.fotoRevisao : null) || {}
      let revisaoStatus: FotoRevisaoStatus = 'pendente_revisao'
      if (
        revObj?.status === 'aprovada' ||
        revObj?.status === 'reprovada' ||
        revObj?.status === 'revertida' ||
        revObj?.status === 'pendente_revisao'
      ) {
        revisaoStatus = revObj.status
      } else if (row.acao === 'REVERTER_FOTO_ALUNO') {
        revisaoStatus = 'revertida'
      } else if (atorTipo === 'staff') {
        revisaoStatus = 'aprovada'
      }

      const revisaoEm = revObj?.em || null
      const protocolo =
        d.protocolo ||
        `IMP-FOTO-${logYmd ? logYmd.replace(/-/g, '') : 'LOG'}-${String(row.id).slice(0, 6).toUpperCase()}`

      parsedLogs.push({
        id: String(row.id),
        protocolo,
        acao: String(row.acao || 'ATUALIZAR_FOTO_ALUNO'),
        dataHoraIso,
        dataHoraFormatada,
        isHoje: logYmd === todayYmd,
        is7Dias: ts > 0 && nowMs - ts <= 7 * 24 * 60 * 60 * 1000,
        isRegistroAtual,
        trocasDoAlunoCount: 1,
        alunoId,
        alunoNome: String(student?.nome || d.alunoNome || 'Aluno').trim(),
        alunoMatricula: String(student?.matricula || d.alunoMatricula || student?.dados?.codigo || alunoId).trim(),
        alunoTurma: resolveTurmaLabel(student?.turma || d.alunoTurma || student?.dados?.turma),
        alunoFotoAtual,
        fotoAnterior,
        fotoNova,
        atorTipo,
        origem,
        responsavelId: respId,
        responsavelNome: resolvedRespName,
        responsavelParentesco: String(
          d.atualizadoPorParentesco ||
            matchedLinkParentesco ||
            matchedResp?.dados?.parentesco ||
            (atorTipo === 'aluno' ? 'Próprio Aluno' : atorTipo === 'staff' ? 'Secretaria / Equipe' : 'Responsável Legal')
        ).trim(),
        responsavelEmail: resolvedRespEmail,
        responsavelTelefone,
        responsavelCpfMascarado: String(d.atualizadoPorCpfMascarado || '').trim(),
        revisaoStatus,
        revisaoPor: String(revObj?.por || '').trim(),
        revisaoEm,
        revisaoEmFormatada: revisaoEm ? formatDateTimeSchoolBR(revisaoEm) : null,
        revisaoMotivo: String(revObj?.motivo || '').trim(),
        portaria: buildPortariaSummary(studentRefs, numericId, dataHoraIso, devices, syncRowsByRef, daemonLogs),
        ip: String(d.ip || '').trim(),
        userAgent: String(d.user_agent || '').trim(),
      })
    }

    // Fallback: alunos que possuem `dados.fotoAtualizadaEm` sem log correspondente em `logs_auditoria`
    for (const st of alunosRows) {
      const aid = String(st.id).trim()
      if (seenLatestByAluno.has(aid)) continue
      const updatedAtIso = st?.dados?.fotoAtualizadaEm
      if (!updatedAtIso) continue

      const updatedBy = String(st?.dados?.fotoAtualizadaPor || '').trim()
      const updatedTipo = st?.dados?.fotoAtualizadaPorTipo
      if (!incluirEquipe && updatedTipo === 'staff') continue

      const rawFotoAtual = st.foto || st.foto_url || st.dados?.foto || st.dados?.avatarUrl || st.dados?.fotoUrl || null
      const alunoFotoAtual = isValidStudentPhoto(rawFotoAtual) ? rawFotoAtual : null
      if (!alunoFotoAtual) continue

      let logYmd = ''
      let ts = 0
      try {
        const dt = new Date(updatedAtIso)
        ts = dt.getTime()
        logYmd = new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIMEZONE }).format(dt)
      } catch {}

      const studentRefs = Array.from(
        new Set(
          [
            aid,
            st.matricula ? String(st.matricula).trim() : '',
            st.dados?.codigo ? String(st.dados.codigo).trim() : '',
          ].filter(Boolean)
        )
      )

      let fallbackResp: any = null
      const byNameNorm = normalizeTextKey(updatedBy)
      if (byNameNorm) {
        for (const sRef of studentRefs) {
          const rSet = respIdsByAlunoMap.get(sRef)
          if (!rSet) continue
          for (const rid of rSet) {
            const cand = respById.get(rid)
            if (cand && normalizeTextKey(cand.nome) === byNameNorm) {
              fallbackResp = cand
              break
            }
          }
          if (fallbackResp) break
        }
      }
      const firstRespId =
        String(fallbackResp?.id || '') ||
        firstRespByAlunoMap.get(aid) ||
        (st.matricula ? firstRespByAlunoMap.get(String(st.matricula).trim()) : '') ||
        ''
      if (!fallbackResp && firstRespId) {
        fallbackResp = respById.get(firstRespId) || null
      }

      const fallbackPhone = String(
        fallbackResp?.telefone ||
          fallbackResp?.dados?.telefone ||
          fallbackResp?.dados?.celular ||
          fallbackResp?.dados?.whatsapp ||
          ''
      ).trim()

      const fallbackEmail = String(fallbackResp?.email || fallbackResp?.dados?.email || '').trim()

      let fallbackAnterior: string | null = null
      if (ts > 0) {
        const auditEntries = alunosAuditByStudent.get(aid) || []
        for (const ae of auditEntries) {
          if (Math.abs(ae.ts - ts) <= 120_000 && ae.oldFoto) {
            fallbackAnterior = ae.oldFoto
            break
          }
        }
      }

      const codigoNumericSrc = String(st.matricula || st.dados?.codigo || aid)
      const numericIdParsed = parseInt(codigoNumericSrc.replace(/\D/g, ''), 10)
      const numericId = Number.isNaN(numericIdParsed) ? null : numericIdParsed

      const revObj = st?.dados?.fotoRevisao || {}
      const revisaoStatus: FotoRevisaoStatus =
        revObj?.status === 'aprovada' ||
        revObj?.status === 'reprovada' ||
        revObj?.status === 'revertida'
          ? revObj.status
          : 'pendente_revisao'

      seenLatestByAluno.add(aid)
      studentCountMap.set(aid, 1)

      parsedLogs.push({
        id: `aluno-dados-${aid}`,
        protocolo:
          st?.dados?.fotoAtualizadaProtocolo ||
          `IMP-FOTO-${logYmd ? logYmd.replace(/-/g, '') : 'REG'}-${aid.slice(0, 6).toUpperCase()}`,
        acao: 'ATUALIZAR_FOTO_ALUNO',
        dataHoraIso: updatedAtIso,
        dataHoraFormatada: formatDateTimeSchoolBR(updatedAtIso),
        isHoje: logYmd === todayYmd,
        is7Dias: ts > 0 && nowMs - ts <= 7 * 24 * 60 * 60 * 1000,
        isRegistroAtual: true,
        trocasDoAlunoCount: 1,
        alunoId: aid,
        alunoNome: String(st.nome || 'Aluno').trim(),
        alunoMatricula: String(st.matricula || st.dados?.codigo || aid).trim(),
        alunoTurma: resolveTurmaLabel(st.turma || st.dados?.turma),
        alunoFotoAtual,
        fotoAnterior: fallbackAnterior,
        fotoNova: alunoFotoAtual,
        atorTipo: updatedTipo === 'aluno' ? 'aluno' : updatedTipo === 'staff' ? 'staff' : 'responsavel',
        origem: updatedTipo === 'staff' ? 'gestao_escolar' : 'agenda_digital',
        responsavelId: firstRespId,
        responsavelNome:
          fallbackResp?.nome && isAliasLikeName(updatedBy)
            ? String(fallbackResp.nome).trim()
            : updatedBy || String(fallbackResp?.nome || 'Responsável').trim(),
        responsavelParentesco: String(st?.dados?.fotoAtualizadaParentesco || 'Responsável Legal').trim(),
        responsavelEmail: fallbackEmail.endsWith('@impactoedu.local') ? '' : fallbackEmail,
        responsavelTelefone: fallbackPhone,
        responsavelCpfMascarado: '',
        revisaoStatus,
        revisaoPor: String(revObj?.por || '').trim(),
        revisaoEm: revObj?.em || null,
        revisaoEmFormatada: revObj?.em ? formatDateTimeSchoolBR(revObj.em) : null,
        revisaoMotivo: String(revObj?.motivo || '').trim(),
        portaria: buildPortariaSummary(studentRefs, numericId, updatedAtIso, devices, syncRowsByRef, daemonLogs),
        ip: '',
        userAgent: '',
      })
    }

    parsedLogs.sort((a, b) => new Date(b.dataHoraIso || 0).getTime() - new Date(a.dataHoraIso || 0).getTime())

    // Preenche trocasDoAlunoCount e encadeia fotoAnterior a partir do registro cronologicamente anterior quando ausente
    const byAlunoAsc = new Map<string, AdminFotoTrocaRegistro[]>()
    for (let i = parsedLogs.length - 1; i >= 0; i--) {
      const rec = parsedLogs[i]
      rec.trocasDoAlunoCount = studentCountMap.get(rec.alunoId) || 1
      const list = byAlunoAsc.get(rec.alunoId) || []
      if (!rec.fotoAnterior && list.length > 0) {
        const prev = list[list.length - 1]
        if (prev.fotoNova) rec.fotoAnterior = prev.fotoNova
      }
      list.push(rec)
      byAlunoAsc.set(rec.alunoId, list)
    }

    const latestByAluno = new Map<string, AdminFotoTrocaRegistro>()
    for (const r of parsedLogs) {
      if (!latestByAluno.has(r.alunoId)) {
        latestByAluno.set(r.alunoId, r)
      }
    }
    const alunosResumo = Array.from(latestByAluno.values())

    const turmas = Array.from(
      new Set(parsedLogs.map((r) => r.alunoTurma).filter((t) => t && t !== 'Sem Turma'))
    ).sort((a, b) => a.localeCompare(b, 'pt-BR'))

    const totalTrocas = parsedLogs.length
    const trocasHoje = parsedLogs.filter((r) => r.isHoje).length
    const trocas7Dias = parsedLogs.filter((r) => r.is7Dias).length
    const alunosUnicos = alunosResumo.length
    const pendentesRevisao = alunosResumo.filter((r) => r.revisaoStatus === 'pendente_revisao').length
    const aprovadas = alunosResumo.filter((r) => r.revisaoStatus === 'aprovada').length
    const reprovadasOuRevertidas = alunosResumo.filter(
      (r) => r.revisaoStatus === 'reprovada' || r.revisaoStatus === 'revertida'
    ).length
    const portariaSincronizadas = alunosResumo.filter((r) => r.portaria.estado === 'sincronizado').length
    const portariaPendentes = alunosResumo.filter(
      (r) => r.portaria.estado === 'pendente' || r.portaria.estado === 'erro' || r.portaria.estado === 'nao_enfileirado'
    ).length

    return NextResponse.json(
      {
        registros: parsedLogs,
        alunosResumo,
        turmas,
        dispositivosTotal: devices.length,
        stats: {
          totalTrocas,
          trocasHoje,
          trocas7Dias,
          alunosUnicos,
          pendentesRevisao,
          aprovadas,
          reprovadasOuRevertidas,
          portariaSincronizadas,
          portariaPendentes,
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    )
  } catch (err: any) {
    console.error('[GET /api/agenda/aluno-foto/admin Error]:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao carregar trocas de fotos dos alunos.' },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  const { user, dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse || !user) {
    return errorResponse || NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const action = String(body?.action || '').trim()
    const staffNome = String(dbUser?.nome || user.user_metadata?.nome || user.email || 'Administração').trim()
    const nowIso = new Date().toISOString()
    const supabase = createAdminClient()

    const isUuid = (val: string) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)

    const updateAuditLogRevisao = async (
      logId: string,
      revisao: { status: FotoRevisaoStatus; por: string; porId: string; em: string; motivo?: string }
    ) => {
      if (!logId || !isUuid(logId)) return
      const { data: existingLog } = await supabase
        .from('logs_auditoria')
        .select('id, dados_novos')
        .eq('id', logId)
        .maybeSingle()
      if (!existingLog) return
      const curDados = existingLog.dados_novos && typeof existingLog.dados_novos === 'object' ? existingLog.dados_novos : {}
      await supabase
        .from('logs_auditoria')
        .update({
          dados_novos: {
            ...curDados,
            revisao,
          },
        })
        .eq('id', logId)
    }

    if (action === 'aprovar_lote') {
      const items: Array<{ logId?: string; alunoId?: string }> = Array.isArray(body?.items) ? body.items : []
      if (items.length === 0) {
        return NextResponse.json({ error: 'Nenhum item selecionado para aprovação.' }, { status: 400 })
      }
      const revisao = {
        status: 'aprovada' as const,
        por: staffNome,
        porId: String(dbUser?.id || user.id),
        em: nowIso,
        motivo: 'Conferência aprovada em lote pela gestão',
      }
      let approvedCount = 0
      const uniqueAlunoIds = new Set<string>()
      for (const item of items.slice(0, 150)) {
        const lid = String(item?.logId || '').trim()
        const aid = String(item?.alunoId || '').trim()
        if (lid) await updateAuditLogRevisao(lid, revisao)
        if (aid && !uniqueAlunoIds.has(aid)) {
          uniqueAlunoIds.add(aid)
          const { data: st } = await supabase.from('alunos').select('id, dados').eq('id', aid).maybeSingle()
          if (st) {
            await supabase
              .from('alunos')
              .update({
                dados: { ...(st.dados || {}), fotoRevisao: revisao },
              })
              .eq('id', st.id)
          }
        }
        approvedCount++
      }
      invalidateAlunosCache()
      return NextResponse.json({ success: true, approvedCount })
    }

    const alunoId = String(body?.alunoId || '').trim()
    const logId = String(body?.logId || '').trim()

    if (!alunoId) {
      return NextResponse.json({ error: 'alunoId é obrigatório.' }, { status: 400 })
    }

    const { data: student } = await supabase
      .from('alunos')
      .select('id, nome, matricula, turma, foto, foto_url, dados')
      .eq('id', alunoId)
      .maybeSingle()

    if (!student) {
      return NextResponse.json({ error: 'Aluno não encontrado.' }, { status: 404 })
    }

    if (action === 'sincronizar_portaria') {
      await Promise.race([
        syncStudentToDevices(String(student.id), 'update'),
        new Promise((resolve) => setTimeout(resolve, 4500)),
      ])
      return NextResponse.json({
        success: true,
        message: 'Sincronização com as catracas da portaria solicitada com sucesso!',
      })
    }

    if (action === 'aprovar') {
      const observacao = typeof body?.observacao === 'string' ? body.observacao.trim().slice(0, 300) : ''
      const revisao = {
        status: 'aprovada' as const,
        por: staffNome,
        porId: String(dbUser?.id || user.id),
        em: nowIso,
        motivo: observacao,
      }
      await Promise.all([
        updateAuditLogRevisao(logId, revisao),
        supabase
          .from('alunos')
          .update({ dados: { ...(student.dados || {}), fotoRevisao: revisao } })
          .eq('id', student.id),
        supabase.from('logs_auditoria').insert({
          tabela_nome: 'alunos_foto_revisao',
          registro_id: String(student.id),
          acao: 'APROVAR_FOTO_ALUNO',
          dados_novos: { logId, alunoId: student.id, alunoNome: student.nome, ...revisao },
          usuario_id: user.id,
          data_hora: nowIso,
        }),
      ])
      invalidateAlunosCache()
      return NextResponse.json({ success: true, revisao })
    }

    if (action === 'reprovar') {
      const motivo = typeof body?.motivo === 'string' ? body.motivo.trim().slice(0, 400) : ''
      if (!motivo) {
        return NextResponse.json({ error: 'Informe o motivo para solicitar uma nova foto.' }, { status: 400 })
      }
      const notificarPush = body?.notificarPush !== false

      const revisao = {
        status: 'reprovada' as const,
        por: staffNome,
        porId: String(dbUser?.id || user.id),
        em: nowIso,
        motivo,
      }

      await Promise.all([
        updateAuditLogRevisao(logId, revisao),
        supabase
          .from('alunos')
          .update({ dados: { ...(student.dados || {}), fotoRevisao: revisao } })
          .eq('id', student.id),
        supabase.from('logs_auditoria').insert({
          tabela_nome: 'alunos_foto_revisao',
          registro_id: String(student.id),
          acao: 'SOLICITAR_NOVA_FOTO_ALUNO',
          dados_novos: { logId, alunoId: student.id, alunoNome: student.nome, ...revisao },
          usuario_id: user.id,
          data_hora: nowIso,
        }),
      ])

      let pushEnviado = false
      if (notificarPush) {
        try {
          const refs = [student.id, student.matricula, student.dados?.codigo].filter(Boolean).map(String)
          const { data: links } = await supabase
            .from('aluno_responsavel')
            .select('responsavel_id')
            .in('aluno_id', refs)
          const respIds = Array.from(new Set((links || []).map((l: any) => String(l.responsavel_id)).filter(Boolean)))
          const targetIds = new Set<string>(respIds)
          if (respIds.length > 0) {
            const { data: resps } = await supabase
              .from('responsaveis')
              .select('id, auth_id')
              .in('id', respIds)
            for (const r of resps || []) {
              if (r?.auth_id) targetIds.add(String(r.auth_id))
            }
          }
          if (targetIds.size > 0) {
            const pushRes = await sendPushNotification({
              title: 'Atualização necessária na foto do perfil',
              body: 'A secretaria solicitou o envio de uma nova foto frontal na Agenda Digital para reconhecimento na portaria.',
              targetUserIds: Array.from(targetIds),
              url: `/agenda-digital/${encodeURIComponent(String(student.id))}/perfil`,
              data: { tipo: 'foto_aluno_revisao', alunoId: String(student.id) },
            })
            pushEnviado = Boolean(pushRes?.success && !pushRes?.skipped)
          }
        } catch (pushErr: any) {
          console.warn('[AdminFoto Reprovar Push Warning]:', pushErr?.message || pushErr)
        }
      }

      invalidateAlunosCache()
      return NextResponse.json({ success: true, revisao, pushEnviado })
    }

    if (action === 'reverter') {
      const motivo =
        typeof body?.motivo === 'string' && body.motivo.trim()
          ? body.motivo.trim().slice(0, 400)
          : 'Foto restaurada pela secretaria escolar'

      let targetPreviousFoto: string | null = null
      if (logId && isUuid(logId)) {
        const { data: logRow } = await supabase
          .from('logs_auditoria')
          .select('dados_antigos, dados_novos')
          .eq('id', logId)
          .maybeSingle()
        const cand = logRow?.dados_antigos?.fotoAnterior || logRow?.dados_novos?.fotoAnterior || null
        if (isValidStudentPhoto(cand)) targetPreviousFoto = cand
      }
      if (!targetPreviousFoto && isValidStudentPhoto(body?.fotoAnteriorFallback)) {
        targetPreviousFoto = body.fotoAnteriorFallback
      }

      if (!targetPreviousFoto) {
        return NextResponse.json(
          { error: 'Não há registro de foto anterior válida disponível para restaurar.' },
          { status: 400 }
        )
      }

      const existingDados = student.dados && typeof student.dados === 'object' ? student.dados : {}
      const currentValidFoto = [student.foto, student.foto_url, existingDados.foto].find((c) => isValidStudentPhoto(c)) || null

      const revisao = {
        status: 'revertida' as const,
        por: staffNome,
        porId: String(dbUser?.id || user.id),
        em: nowIso,
        motivo,
      }

      const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIMEZONE })
        .format(new Date())
        .replace(/-/g, '')
      const hashShort = crypto
        .createHash('sha256')
        .update(`${student.id}|reverter|${nowIso}`)
        .digest('hex')
        .slice(0, 6)
        .toUpperCase()
      const protocoloReversao = `IMP-FOTO-${ymd}-${hashShort}`

      const nextDados = {
        ...existingDados,
        foto: targetPreviousFoto,
        foto_url: null,
        fotoUrl: null,
        avatarUrl: null,
        fotoAtualizadaEm: nowIso,
        fotoAtualizadaPor: staffNome,
        fotoAtualizadaPorTipo: 'staff',
        fotoAtualizadaParentesco: 'Secretaria / Reversão',
        fotoAtualizadaProtocolo: protocoloReversao,
        fotoRevisao: revisao,
      }

      const { error: upErr } = await supabase
        .from('alunos')
        .update({
          foto: targetPreviousFoto,
          foto_url: null,
          dados: nextDados,
          updated_at: nowIso,
        })
        .eq('id', student.id)

      if (upErr) {
        throw new Error(upErr.message)
      }

      await Promise.all([
        updateAuditLogRevisao(logId, revisao),
        supabase.from('logs_auditoria').insert({
          tabela_nome: 'alunos_foto',
          registro_id: String(student.id),
          acao: 'REVERTER_FOTO_ALUNO',
          dados_antigos: {
            possuiFotoAnterior: Boolean(currentValidFoto),
            fotoAnterior: currentValidFoto && currentValidFoto.length <= 450_000 ? currentValidFoto : null,
          },
          dados_novos: {
            protocolo: protocoloReversao,
            alunoId: String(student.id),
            alunoNome: String(student.nome || ''),
            alunoMatricula: String(student.matricula || existingDados.codigo || ''),
            alunoTurma: String(student.turma || existingDados.turma || ''),
            possuiFoto: true,
            fotoNova: targetPreviousFoto.length <= 450_000 ? targetPreviousFoto : null,
            atualizadoPor: staffNome,
            atualizadoPorTipo: 'staff',
            atualizadoPorParentesco: 'Secretaria / Reversão',
            atualizadoPorEmail: String(dbUser?.email || user.email || ''),
            origem: 'gestao_escolar',
            dataHoraIso: nowIso,
            dataHoraFormatada: formatDateTimeSchoolBR(nowIso),
            revisao,
          },
          usuario_id: user.id,
          data_hora: nowIso,
        }),
      ])

      invalidateAlunosCache()
      clearPerfilAcessoCache(String(student.id))
      invalidateServerPhotoCache(String(student.id))
      if (student.matricula) {
        clearPerfilAcessoCache(String(student.matricula))
        invalidateServerPhotoCache(String(student.matricula))
      }

      await Promise.race([
        syncStudentToDevices(String(student.id), 'update').catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 3800)),
      ])

      return NextResponse.json({ success: true, revisao, protocolo: protocoloReversao })
    }

    return NextResponse.json({ error: 'Ação administrativa inválida.' }, { status: 400 })
  } catch (err: any) {
    console.error('[POST /api/agenda/aluno-foto/admin Error]:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao executar ação na foto do aluno.' },
      { status: 500 }
    )
  }
}
