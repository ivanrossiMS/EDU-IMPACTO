import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { supabaseServer as supabase } from '@/lib/supabaseServer'
import { requireStaff, clearAuthGuardCache } from '@/lib/server/authGuard'
import {
  invalidateAlunosCache,
  invalidateTurmasCache,
  invalidateGruposCache,
} from '@/lib/server/turmasGruposCache'
import {
  cleanDigits,
  cleanIdString,
  cleanText,
  normalizeCompare,
  normalizeCompareTight,
  normalizeParentesco,
  parseBrazilianDate,
  parsePortugueseBoolean,
  parseStudentStatus,
  resolveRetiradaConfig,
} from '@/lib/importacao/normalizers'
import {
  dispatchSaudacoesForStudents,
  type SaudacaoStudentTarget,
} from '@/lib/server/saudacaoHelper'

export const dynamic = 'force-dynamic'

function quotePostgrestVal(v: string): string {
  return `"${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

function normDate(v: unknown): string | null {
  const parsed = parseBrazilianDate(v)
  return parsed.valid ? parsed.iso : null
}

function extractMappedFieldsFromRawRow(
  row: any[],
  mapping: Record<string, string>,
  hasHeaders: boolean,
  stringHeaders: string[] | null
): Record<string, any> {
  const extracted: Record<string, any> = {}
  Object.entries(mapping).forEach(([column, target]) => {
    if (!target) return
    let value: any
    if (hasHeaders && stringHeaders) {
      const colIdx = stringHeaders.indexOf(column)
      if (colIdx !== -1) value = row[colIdx]
    } else {
      const colIdx = parseInt(column, 10)
      if (!isNaN(colIdx)) {
        value = row[colIdx]
      } else {
        // Suporta chaves do tipo "Coluna 1"
        const matchCol = column.match(/^Coluna\s+(\d+)$/i)
        if (matchCol) {
          const idx = parseInt(matchCol[1], 10) - 1
          if (idx >= 0) value = row[idx]
        }
      }
    }
    if (value !== undefined && value !== null && cleanText(value) !== '') {
      extracted[target] = value
    }
  })
  return extracted
}

function splitDataByPrefix(flatData: Record<string, any>) {
  const alunoData: Record<string, any> = {}
  const respData: Record<string, any> = {}
  const resp1Data: Record<string, any> = {}
  const resp2Data: Record<string, any> = {}

  Object.entries(flatData).forEach(([target, value]) => {
    if (value === undefined || value === null || cleanText(value) === '') return
    if (target.startsWith('aluno_')) {
      alunoData[target.replace('aluno_', '')] = value
    } else if (target.startsWith('resp_')) {
      respData[target.replace('resp_', '')] = value
    } else if (target.startsWith('resp1_')) {
      resp1Data[target.replace('resp1_', '')] = value
    } else if (target.startsWith('resp2_')) {
      resp2Data[target.replace('resp2_', '')] = value
    }
  })

  return { alunoData, respData, resp1Data, resp2Data }
}

interface TurmaIndexItem {
  id: string
  codigo: string
  nome: string
  segmento: string
  serie: string
  turno: string
  ano: string
  normName: string
  tightName: string
}

function resolveTurmaFromCatalog(
  turmaRef: unknown,
  anoLetivoHint: unknown,
  catalog: {
    list: TurmaIndexItem[]
    byId: Map<string, TurmaIndexItem>
    byCodigo: Map<string, TurmaIndexItem>
    byNormName: Map<string, TurmaIndexItem>
    byTightName: Map<string, TurmaIndexItem>
  }
): TurmaIndexItem | undefined {
  const raw = cleanText(turmaRef)
  if (!raw) return undefined

  // 1. Match exato por ID ou Código
  const byId = catalog.byId.get(raw)
  if (byId) return byId
  const byCod = catalog.byCodigo.get(raw)
  if (byCod) return byCod

  // 2. Match exato por nome normalizado
  const norm = normalizeCompare(raw)
  const byNorm = catalog.byNormName.get(norm)
  if (byNorm) return byNorm

  // 3. Match exato sem pontuação/espaços
  const tight = normalizeCompareTight(raw)
  if (tight) {
    const byTight = catalog.byTightName.get(tight)
    if (byTight) return byTight
  }

  // 4. Match parcial seguro (mínimo 4 caracteres), priorizando o mesmo ano letivo
  if (tight.length >= 4) {
    const hintAno = cleanText(anoLetivoHint)
    const candidates = catalog.list.filter(
      t => t.tightName.length >= 4 && (t.tightName.includes(tight) || tight.includes(t.tightName))
    )
    if (candidates.length === 1) return candidates[0]
    if (candidates.length > 1 && hintAno) {
      const sameYear = candidates.filter(t => t.ano === hintAno)
      if (sameYear.length === 1) return sameYear[0]
    }
  }

  return undefined
}

export async function POST(request: Request) {
  try {
    const { user, errorResponse } = await requireStaff(request)
    if (errorResponse) return errorResponse

    const body = await request.json()
    const {
      rows,
      mapping = {},
      tipoResponsavelConfig = 'acrescentar',
      tipoTurmaConfig = 'acrescentar',
      hasHeaders = true,
      headers = null,
      step = 2,
      inativarAusentes = false,
      accumulatedIds = [],
      batchId = `LOTE-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`,
      isLastChunk = false,
      batchTracker = {
        alunoIdsCriados: [],
        alunoIdsAtualizados: [],
        respIdsCriados: [],
        vinculoIdsCriados: [],
        alunosInativados: [],
        saudacaoIdsCriados: [],
        substituirClearedAlunoIds: [],
        previousSnapshots: {},
        previousRespSnapshots: {},
        previousLinkSnapshots: {},
      },
    } = body as {
      rows: any[]
      mapping?: Record<string, string>
      config?: string
      tipoResponsavelConfig?: 'acrescentar' | 'substituir'
      tipoTurmaConfig?: 'acrescentar' | 'substituir'
      hasHeaders?: boolean
      headers?: any[] | null
      step?: number
      inativarAusentes?: boolean
      accumulatedIds?: string[]
      batchId?: string
      isLastChunk?: boolean
      batchTracker?: {
        alunoIdsCriados: string[]
        alunoIdsAtualizados: string[]
        respIdsCriados: string[]
        vinculoIdsCriados: string[]
        alunosInativados: string[]
        saudacaoIdsCriados?: string[]
        substituirClearedAlunoIds?: string[]
        previousSnapshots: Record<string, any>
        previousRespSnapshots?: Record<string, any>
        previousLinkSnapshots?: Record<string, any>
      }
    }

    if (!Array.isArray(rows)) {
      return NextResponse.json({ error: 'Dados inválidos' }, { status: 400 })
    }

    const stringHeaders = headers ? headers.map(h => String(h ?? '').trim()) : null
    if (!batchTracker.previousSnapshots) batchTracker.previousSnapshots = {}
    if (!batchTracker.previousRespSnapshots) batchTracker.previousRespSnapshots = {}
    if (!batchTracker.previousLinkSnapshots) batchTracker.previousLinkSnapshots = {}
    if (!Array.isArray(batchTracker.alunoIdsCriados)) batchTracker.alunoIdsCriados = []
    if (!Array.isArray(batchTracker.alunoIdsAtualizados)) batchTracker.alunoIdsAtualizados = []
    if (!Array.isArray(batchTracker.respIdsCriados)) batchTracker.respIdsCriados = []
    if (!Array.isArray(batchTracker.vinculoIdsCriados)) batchTracker.vinculoIdsCriados = []
    if (!Array.isArray(batchTracker.alunosInativados)) batchTracker.alunosInativados = []
    if (!Array.isArray(batchTracker.saudacaoIdsCriados)) batchTracker.saudacaoIdsCriados = []
    if (!Array.isArray(batchTracker.substituirClearedAlunoIds)) batchTracker.substituirClearedAlunoIds = []

    const chunkSaudacaoTargets = new Map<string, SaudacaoStudentTarget>()

    let inseridos = 0
    let atualizados = 0
    let erros = 0
    const erroDetails: { linha: number; alunoNome?: string; msg: string; rawRow?: any }[] = []
    const processedAlunoIds: string[] = [...(accumulatedIds || []).map(String)]

    // 1. Carregar turmas em memória (indexado por id, codigo, nome normalizado e tight)
    const { data: allTurmas } = await supabase
      .from('turmas')
      .select('id, codigo, nome, serie, turno, ano, dados')

    const turmaCatalog = {
      list: [] as TurmaIndexItem[],
      byId: new Map<string, TurmaIndexItem>(),
      byCodigo: new Map<string, TurmaIndexItem>(),
      byNormName: new Map<string, TurmaIndexItem>(),
      byTightName: new Map<string, TurmaIndexItem>(),
    }

    ;(allTurmas || []).forEach((t: any) => {
      const item: TurmaIndexItem = {
        id: String(t.id).trim(),
        codigo: cleanIdString(t.codigo),
        nome: cleanText(t.nome),
        segmento: cleanText(t.dados?.segmento || t.segmento),
        serie: cleanText(t.serie || t.dados?.serie),
        turno: cleanText(t.turno || t.dados?.turno),
        ano: t.ano ? String(t.ano) : '',
        normName: normalizeCompare(t.nome),
        tightName: normalizeCompareTight(t.nome),
      }
      turmaCatalog.list.push(item)
      if (item.id) turmaCatalog.byId.set(item.id, item)
      if (item.codigo) turmaCatalog.byCodigo.set(item.codigo, item)
      if (item.normName) turmaCatalog.byNormName.set(item.normName, item)
      if (item.tightName) turmaCatalog.byTightName.set(item.tightName, item)
    })

    // 2. Cache em memória para reaproveitamento de responsáveis (irmãos no mesmo chunk)
    const respCacheByCodigo = new Map<string, any>()
    const respCacheByCpf = new Map<string, any>()
    const respCacheByNameKey = new Map<string, any>()

    for (const [index, entry] of rows.entries()) {
      const isStructuredRow =
        entry && !Array.isArray(entry) && typeof entry === 'object' && entry.data && typeof entry.data === 'object'

      const rowNumber: number = isStructuredRow && typeof entry.rowIndex === 'number'
        ? entry.rowIndex
        : index + (hasHeaders ? 2 : 1)

      const rawRow: any[] = isStructuredRow
        ? (Array.isArray(entry.rawRow) ? entry.rawRow : [])
        : (Array.isArray(entry) ? entry : [])

      try {
        if (!isStructuredRow) {
          const isRowEmpty = rawRow.every((c: any) => c === undefined || c === null || cleanText(c) === '')
          if (isRowEmpty) continue
        }

        const flatData = isStructuredRow
          ? entry.data
          : extractMappedFieldsFromRawRow(rawRow, mapping, hasHeaders, stringHeaders)

        const { alunoData, respData, resp1Data, resp2Data } = splitDataByPrefix(flatData)
        const primaryRespLegacyOrGeneric = Object.keys(respData).length > 0 ? respData : resp1Data

        // Modo isolado legado (atualizar apenas RFID do responsável)
        const isOnlyRespUpdate =
          (step === 3 || step === 4) &&
          !alunoData.nome &&
          !alunoData.codigo &&
          (primaryRespLegacyOrGeneric.nome || primaryRespLegacyOrGeneric.codigo) &&
          primaryRespLegacyOrGeneric.rfid !== undefined

        if (isOnlyRespUpdate) {
          let targetResp: any = null
          const codTrim = cleanIdString(primaryRespLegacyOrGeneric.codigo)
          if (codTrim) {
            const { data: candidates } = await supabase
              .from('responsaveis')
              .select('*')
              .or(`id.eq.${quotePostgrestVal(codTrim)},codigo.eq.${quotePostgrestVal(codTrim)}`)
              .limit(5)
            targetResp =
              candidates?.find((r: any) => String(r.id).trim() === codTrim) ||
              candidates?.find((r: any) => cleanIdString(r.codigo) === codTrim) ||
              candidates?.[0] ||
              null
          }
          if (!targetResp && primaryRespLegacyOrGeneric.nome) {
            const nomeClean = cleanText(primaryRespLegacyOrGeneric.nome)
            const { data: foundResps } = await supabase
              .from('responsaveis')
              .select('*')
              .ilike('nome', nomeClean)
              .limit(10)
            targetResp =
              foundResps?.find((r: any) => normalizeCompare(r.nome) === normalizeCompare(nomeClean)) ||
              foundResps?.[0] ||
              null
          }
          if (targetResp) {
            const { error: rfidErr } = await supabase
              .from('responsaveis')
              .update({ rfid: cleanIdString(primaryRespLegacyOrGeneric.rfid), updated_at: new Date().toISOString() })
              .eq('id', targetResp.id)
            if (rfidErr) throw new Error(`Erro ao atualizar RFID do responsável: ${rfidErr.message}`)
            atualizados++
          } else {
            erros++
            erroDetails.push({
              linha: rowNumber,
              alunoNome: cleanText(primaryRespLegacyOrGeneric.nome) || codTrim,
              msg: `Responsável não encontrado: ${cleanText(primaryRespLegacyOrGeneric.nome) || codTrim}`,
              rawRow,
            })
          }
          continue
        }

        const alunoNomeTrim = cleanText(alunoData.nome)
        const identifier = cleanIdString(alunoData.codigo || alunoData.matricula)

        // Validação básica do aluno
        if (!alunoNomeTrim && !identifier) {
          erros++
          erroDetails.push({
            linha: rowNumber,
            msg: 'Nome ou Matrícula/ID do aluno deve estar preenchido',
            rawRow,
          })
          continue
        }

        // Normalização de dados do aluno
        const normalizedBirthDate = alunoData.data_nascimento !== undefined ? normDate(alunoData.data_nascimento) : null
        const cleanedCpf = alunoData.cpf !== undefined ? cleanDigits(alunoData.cpf) : ''
        const cleanedTel = alunoData.telefone !== undefined ? cleanDigits(alunoData.telefone) : ''
        const cleanedEmail = alunoData.email !== undefined ? cleanText(alunoData.email).toLowerCase() : ''

        // Resolução flexível e precisa de turma (suporta turma_id direto de conciliação ou nome/código)
        const matchedTurma =
          resolveTurmaFromCatalog(alunoData.turma_id, alunoData.ano_letivo, turmaCatalog) ||
          resolveTurmaFromCatalog(alunoData.turma_matched_id, alunoData.ano_letivo, turmaCatalog) ||
          resolveTurmaFromCatalog(alunoData.turma, alunoData.ano_letivo, turmaCatalog)

        const resolvedTurmaId = matchedTurma?.id || ''
        const resolvedSegmento = cleanText(alunoData.segmento) || matchedTurma?.segmento || ''
        const resolvedSerie = cleanText(alunoData.serie) || matchedTurma?.serie || ''
        const resolvedTurno = cleanText(alunoData.turno) || matchedTurma?.turno || ''
        const resolvedAnoLetivo =
          cleanIdString(alunoData.ano_letivo) ||
          matchedTurma?.ano ||
          new Date().getFullYear().toString()

        // 3. Buscar aluno existente no banco (ID / Matrícula / Código > Nome exato se sem ID)
        let existingAluno: any = null
        if (identifier) {
          const unpadded = identifier.replace(/^0+/, '') || identifier
          const idTokens = Array.from(new Set([identifier, unpadded].filter(Boolean)))
          const orClauses = idTokens.flatMap(tok => {
            const q = quotePostgrestVal(tok)
            return [`id.eq.${q}`, `matricula.eq.${q}`, `codigo.eq.${q}`, `dados->>codigo.eq.${q}`]
          })

          const { data: candidates, error: findAlunoErr } = await supabase
            .from('alunos')
            .select('*')
            .or(orClauses.join(','))
            .limit(10)

          if (findAlunoErr) throw new Error(`Erro ao consultar aluno: ${findAlunoErr.message}`)

          if (candidates && candidates.length > 0) {
            existingAluno =
              candidates.find((c: any) => String(c.id).trim() === identifier) ||
              candidates.find((c: any) => cleanIdString(c.matricula) === identifier) ||
              candidates.find((c: any) => cleanIdString(c.codigo) === identifier) ||
              candidates.find((c: any) => cleanIdString(c.dados?.codigo) === identifier) ||
              candidates[0]
          }
        }

        if (!existingAluno && !identifier && alunoNomeTrim) {
          const { data: byNomeList, error: findNameErr } = await supabase
            .from('alunos')
            .select('*')
            .ilike('nome', alunoNomeTrim)
            .limit(10)

          if (findNameErr) throw new Error(`Erro ao consultar aluno por nome: ${findNameErr.message}`)

          const exactNameMatches = (byNomeList || []).filter(
            (s: any) => normalizeCompare(s.nome) === normalizeCompare(alunoNomeTrim)
          )

          if (exactNameMatches.length === 1) {
            existingAluno = exactNameMatches[0]
          } else if (exactNameMatches.length > 1) {
            if (normalizedBirthDate) {
              const birthMatches = exactNameMatches.filter(
                (s: any) =>
                  normDate(s.data_nascimento || s.dados?.dataNasc) === normalizedBirthDate
              )
              if (birthMatches.length === 1) {
                existingAluno = birthMatches[0]
              } else {
                throw new Error(
                  `Múltiplos alunos encontrados com o nome "${alunoNomeTrim}". Informe a Matrícula/ID para identificar o aluno correto.`
                )
              }
            } else {
              throw new Error(
                `Múltiplos alunos encontrados com o nome "${alunoNomeTrim}". Informe a Matrícula/ID ou Data de Nascimento.`
              )
            }
          }
        }

        // 4. Montar dados consolidados do aluno (colunas + dados JSONB)
        const nowIso = new Date().toISOString()
        const extraData: Record<string, any> = existingAluno?.dados ? { ...existingAluno.dados } : {}
        const alunoPayload: Record<string, any> = {
          updated_at: nowIso,
        }

        if (alunoNomeTrim) alunoPayload.nome = alunoNomeTrim
        if (identifier) {
          alunoPayload.matricula = identifier
          alunoPayload.codigo = identifier
          extraData.codigo = identifier
          extraData.matricula = identifier
        }
        if (normalizedBirthDate) {
          alunoPayload.data_nascimento = normalizedBirthDate
          extraData.dataNasc = normalizedBirthDate
        }
        if (cleanedEmail) {
          alunoPayload.email = cleanedEmail
          extraData.email = cleanedEmail
        }
        if (cleanedTel) {
          alunoPayload.telefone = cleanedTel
          extraData.telefone = cleanedTel
        }
        if (cleanedCpf) extraData.cpf = cleanedCpf
        if (alunoData.rg) extraData.rg = cleanText(alunoData.rg)
        if (alunoData.rga) extraData.rga = cleanText(alunoData.rga)
        if (alunoData.idCenso) extraData.idCenso = cleanText(alunoData.idCenso)
        if (alunoData.sexo) extraData.sexo = cleanText(alunoData.sexo)
        if (alunoData.cor_raca) extraData.corRaca = cleanText(alunoData.cor_raca)
        if (alunoData.cep) extraData.cep = cleanText(alunoData.cep)
        if (alunoData.endereco) extraData.endereco = cleanText(alunoData.endereco)
        if (alunoData.numero) extraData.numero = cleanText(alunoData.numero)
        if (alunoData.complemento) extraData.complemento = cleanText(alunoData.complemento)
        if (alunoData.bairro) extraData.bairro = cleanText(alunoData.bairro)
        if (alunoData.cidade) extraData.cidade = cleanText(alunoData.cidade)
        if (alunoData.uf) extraData.uf = cleanText(alunoData.uf).toUpperCase()
        if (alunoData.unidade) alunoPayload.unidade = cleanText(alunoData.unidade)
        if (alunoData.obs) {
          alunoPayload.obs = cleanText(alunoData.obs)
        }

        if (resolvedTurmaId) alunoPayload.turma = resolvedTurmaId
        if (resolvedSerie) alunoPayload.serie = resolvedSerie
        if (resolvedTurno) alunoPayload.turno = resolvedTurno
        if (resolvedSegmento) extraData.segmento = resolvedSegmento
        if (resolvedAnoLetivo) extraData.anoLetivo = resolvedAnoLetivo

        // Pode sair sozinho
        const parsedSair = parsePortugueseBoolean(alunoData.autorizadoSairSozinho)
        if (parsedSair !== undefined) {
          extraData.autorizadoSairSozinho = parsedSair
          if (extraData.saude && typeof extraData.saude === 'object') {
            extraData.saude = { ...extraData.saude, autorizaSaida: parsedSair }
          }
        }

        // Integral / Intermediário
        const parsedIntegral = parsePortugueseBoolean(alunoData.isIntegralIntermediario)
        if (parsedIntegral !== undefined) {
          extraData.isIntegralIntermediario = parsedIntegral
          extraData.modalidade = parsedIntegral ? 'INTEGRAL/INTERMEDIÁRIO' : ''
        }

        // Status ativo / inativo
        const parsedStatus = parseStudentStatus(alunoData.ativo)
        if (parsedStatus !== undefined) {
          alunoPayload.status = parsedStatus
          extraData.ativo = parsedStatus !== 'inativo'
        }

        // Histórico de Turmas e Matrículas (compatível com studentTurmaUtils e Agenda Digital)
        if (resolvedTurmaId) {
          const isIntegral = Boolean(extraData.isIntegralIntermediario)
          const novoVinculo: Record<string, any> = {
            id: `HIST-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            anoLetivo: resolvedAnoLetivo,
            segmento: resolvedSegmento || '',
            serie: resolvedSerie || '',
            serieTurma: resolvedTurmaId,
            turmaId: resolvedTurmaId,
            status: 'Cursando',
            dataInicio: nowIso,
            dataEntrada: nowIso,
            dataFim: null,
            dataSaida: null,
            isIntegralIntermediario: isIntegral,
            modalidade: isIntegral ? 'INTEGRAL/INTERMEDIÁRIO' : '',
          }

          const histAnterior = Array.isArray(existingAluno?.dados?.historicoTurmas)
            ? existingAluno.dados.historicoTurmas
            : []

          if (tipoTurmaConfig === 'substituir') {
            extraData.historicoTurmas = [novoVinculo]
          } else {
            const existingIdx = histAnterior.findIndex(
              (h: any) =>
                String(h.serieTurma || h.turma || h.turmaId || '').trim() === resolvedTurmaId &&
                String(h.anoLetivo || h.ano || '') === String(resolvedAnoLetivo)
            )
            if (existingIdx === -1) {
              const closedPrior = histAnterior.map((h: any) => ({
                ...h,
                status: 'Anterior',
                dataSaida: h.dataSaida || h.dataFim || nowIso,
                dataFim: h.dataFim || h.dataSaida || nowIso,
              }))
              extraData.historicoTurmas = [...closedPrior, novoVinculo]
            } else {
              extraData.historicoTurmas = histAnterior.map((h: any, idx: number) => {
                if (idx === existingIdx) {
                  return {
                    ...h,
                    serie: resolvedSerie || h.serie || '',
                    segmento: resolvedSegmento || h.segmento || '',
                    turmaId: resolvedTurmaId,
                    serieTurma: resolvedTurmaId,
                    status: 'Cursando',
                    dataFim: null,
                    dataSaida: null,
                    isIntegralIntermediario: isIntegral || Boolean(h.isIntegralIntermediario),
                    modalidade: isIntegral ? 'INTEGRAL/INTERMEDIÁRIO' : (h.modalidade || ''),
                  }
                }
                return {
                  ...h,
                  status: 'Anterior',
                  dataSaida: h.dataSaida || h.dataFim || nowIso,
                  dataFim: h.dataFim || h.dataSaida || nowIso,
                }
              })
            }
          }

          // Sincronizar também historicoMatriculas
          const matEntry = {
            ano: String(resolvedAnoLetivo),
            turma: resolvedTurmaId,
            serie: resolvedSerie || '',
            segmento: resolvedSegmento || '',
            status: alunoPayload.status || existingAluno?.status || 'matriculado',
          }
          const histMatAnterior = Array.isArray(existingAluno?.dados?.historicoMatriculas)
            ? existingAluno.dados.historicoMatriculas
            : []
          if (tipoTurmaConfig === 'substituir') {
            extraData.historicoMatriculas = [matEntry]
          } else {
            const mIdx = histMatAnterior.findIndex(
              (m: any) => String(m.ano || m.anoLetivo) === matEntry.ano
            )
            if (mIdx === -1) {
              extraData.historicoMatriculas = [...histMatAnterior, matEntry]
            } else {
              const nextMat = [...histMatAnterior]
              nextMat[mIdx] = { ...nextMat[mIdx], ...matEntry }
              extraData.historicoMatriculas = nextMat
            }
          }
        }

        extraData.importBatchId = batchId
        extraData.lastImportDate = nowIso
        alunoPayload.dados = extraData

        let finalAlunoId: string
        if (existingAluno) {
          finalAlunoId = String(existingAluno.id).trim()

          // Snapshot completo apenas na primeira modificação deste aluno neste lote
          if (!batchTracker.previousSnapshots[finalAlunoId]) {
            batchTracker.previousSnapshots[finalAlunoId] = {
              nome: existingAluno.nome,
              matricula: existingAluno.matricula,
              codigo: existingAluno.codigo,
              turma: existingAluno.turma,
              serie: existingAluno.serie,
              turno: existingAluno.turno,
              status: existingAluno.status,
              email: existingAluno.email,
              telefone: existingAluno.telefone,
              data_nascimento: existingAluno.data_nascimento,
              unidade: existingAluno.unidade,
              obs: existingAluno.obs,
              responsavel: existingAluno.responsavel,
              responsavel_financeiro: existingAluno.responsavel_financeiro,
              responsavel_pedagogico: existingAluno.responsavel_pedagogico,
              dados: existingAluno.dados,
            }
          }

          const { error: updErr } = await supabase
            .from('alunos')
            .update(alunoPayload)
            .eq('id', finalAlunoId)

          if (updErr) throw new Error(`Erro ao atualizar aluno: ${updErr.message}`)
          atualizados++
          if (!batchTracker.alunoIdsAtualizados.includes(finalAlunoId) && !batchTracker.alunoIdsCriados.includes(finalAlunoId)) {
            batchTracker.alunoIdsAtualizados.push(finalAlunoId)
          }
        } else {
          finalAlunoId = identifier || `AL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          alunoPayload.id = finalAlunoId
          alunoPayload.status = alunoPayload.status || 'matriculado'
          extraData.ativo = alunoPayload.status !== 'inativo'
          alunoPayload.created_at = nowIso

          const { error: insErr } = await supabase.from('alunos').insert(alunoPayload)
          if (insErr) throw new Error(`Erro ao cadastrar aluno: ${insErr.message}`)
          inseridos++
          batchTracker.alunoIdsCriados.push(finalAlunoId)
        }

        if (!processedAlunoIds.includes(finalAlunoId)) {
          processedAlunoIds.push(finalAlunoId)
        }

        const studentRefs = Array.from(
          new Set(
            [
              finalAlunoId,
              identifier,
              existingAluno?.matricula ? String(existingAluno.matricula).trim() : '',
              existingAluno?.codigo ? String(existingAluno.codigo).trim() : '',
              existingAluno?.dados?.codigo ? String(existingAluno.dados.codigo).trim() : '',
            ].filter(Boolean)
          )
        )

        // 5. PROCESSAR RESPONSÁVEIS E VÍNCULOS (Genérico + Deduplicação segura + Normalização de parentesco)
        const processResponsible = async (
          respInfo: Record<string, any>,
          defaultParentesco: string
        ): Promise<{ id: string; nome: string; isFin: boolean; isPed: boolean } | null> => {
          const respCodigoTrim = cleanIdString(respInfo?.codigo)
          const respNomeTrim = cleanText(respInfo?.nome)
          if (!respInfo || (!respNomeTrim && !respCodigoTrim)) return null

          const respCpfClean = cleanDigits(respInfo.cpf)
          const respTelClean = cleanDigits(respInfo.telefone)
          const respEmailClean = cleanText(respInfo.email).toLowerCase()
          const respRfidClean = cleanIdString(respInfo.rfid)
          const explicitParentesco = cleanText(respInfo.parentesco)

          // 1º: Verificar cache de sessão
          let existingResp: any = null
          if (respCodigoTrim) {
            existingResp =
              respCacheByCodigo.get(respCodigoTrim) ||
              respCacheByCodigo.get(respCodigoTrim.replace(/^0+/, '') || respCodigoTrim) ||
              null
          }
          if (!existingResp && respCpfClean.length >= 11) {
            const byCpf = respCacheByCpf.get(respCpfClean)
            if (byCpf && (!respCodigoTrim || !byCpf.codigo || String(byCpf.id) === respCodigoTrim || String(byCpf.codigo) === respCodigoTrim)) {
              existingResp = byCpf
            }
          }
          if (!existingResp && respNomeTrim) {
            const nameKey = `${normalizeCompare(respNomeTrim)}_${respTelClean}`
            const byNameKey = respCacheByNameKey.get(nameKey) || respCacheByNameKey.get(`${normalizeCompare(respNomeTrim)}_`)
            if (byNameKey && (!respCodigoTrim || !byNameKey.codigo || String(byNameKey.id) === respCodigoTrim || String(byNameKey.codigo) === respCodigoTrim)) {
              existingResp = byNameKey
            }
          }

          // 2º: Buscar no banco de dados (sem .maybeSingle() onde podem existir homônimos)
          if (!existingResp && respCodigoTrim) {
            const unpadded = respCodigoTrim.replace(/^0+/, '') || respCodigoTrim
            const codTokens = Array.from(new Set([respCodigoTrim, unpadded].filter(Boolean)))
            const orClauses = codTokens.flatMap(tok => {
              const q = quotePostgrestVal(tok)
              return [`id.eq.${q}`, `codigo.eq.${q}`]
            })
            const { data: candidates } = await supabase
              .from('responsaveis')
              .select('*')
              .or(orClauses.join(','))
              .limit(10)

            if (candidates && candidates.length > 0) {
              existingResp =
                candidates.find((r: any) => String(r.id).trim() === respCodigoTrim) ||
                candidates.find((r: any) => cleanIdString(r.codigo) === respCodigoTrim) ||
                candidates[0]
            }
          }

          if (!existingResp && respCpfClean.length >= 11) {
            const { data: cpfCandidates } = await supabase
              .from('responsaveis')
              .select('*')
              .eq('dados->>cpf', respCpfClean)
              .limit(5)

            if (cpfCandidates && cpfCandidates.length > 0) {
              existingResp = cpfCandidates.find(
                (r: any) =>
                  !respCodigoTrim ||
                  !r.codigo ||
                  String(r.id).trim() === respCodigoTrim ||
                  cleanIdString(r.codigo) === respCodigoTrim
              )
            }
          }

          if (!existingResp && respNomeTrim) {
            const { data: nameCandidates } = await supabase
              .from('responsaveis')
              .select('*')
              .ilike('nome', respNomeTrim)
              .limit(10)

            const exactNameMatches = (nameCandidates || []).filter((r: any) => {
              if (normalizeCompare(r.nome) !== normalizeCompare(respNomeTrim)) return false
              if (!respCodigoTrim) return true
              const rId = String(r.id || '').trim()
              const rCod = cleanIdString(r.codigo)
              if (rCod && rCod !== respCodigoTrim) return false
              if (!rCod && /^\d+$/.test(rId) && rId !== respCodigoTrim) return false
              return true
            })

            if (exactNameMatches.length === 1) {
              existingResp = exactNameMatches[0]
            } else if (exactNameMatches.length > 1) {
              existingResp =
                exactNameMatches.find(
                  (r: any) =>
                    (respTelClean && (cleanDigits(r.celular) === respTelClean || cleanDigits(r.telefone) === respTelClean)) ||
                    (respEmailClean && cleanText(r.email).toLowerCase() === respEmailClean)
                ) || exactNameMatches[0]
            }
          }

          if (!existingResp && !respNomeTrim) {
            throw new Error(
              `Responsável com ID/Código "${respCodigoTrim}" não encontrado no sistema para vincular.`
            )
          }

          const parsedFin = parsePortugueseBoolean(respInfo.financeiro)
          const parsedPed = parsePortugueseBoolean(respInfo.pedagogico)
          const parsedRet = parsePortugueseBoolean(respInfo.retirar)

          const respObj: Record<string, any> = {
            updated_at: nowIso,
          }
          if (respNomeTrim) respObj.nome = respNomeTrim
          if (respCodigoTrim) {
            respObj.codigo = respCodigoTrim
          } else if (existingResp?.codigo) {
            respObj.codigo = existingResp.codigo
          }
          if (respTelClean) {
            respObj.telefone = respTelClean
            respObj.celular = respTelClean
          }
          if (respEmailClean) respObj.email = respEmailClean
          if (respRfidClean) respObj.rfid = respRfidClean

          const mergedDados: Record<string, any> = {
            ...(existingResp?.dados || {}),
            importBatchId: batchId,
          }
          if (explicitParentesco) {
            mergedDados.parentesco = normalizeParentesco(explicitParentesco, defaultParentesco || 'outro')
          }

          // Regra de Autorização de Retirada vs Dias Permitidos & Proibição:
          // - Sim (true): libera de segunda a sexta (Seg–Sex) e proibido = false
          // - Não (false): proibe a retirada (proibido = true) e zera dias_acesso = []
          // - Se não informado explicitamente: novo responsável (ou existente liberado sem dias) recebe Seg–Sex;
          //   responsável existente com dias já configurados preserva configuração atual.
          const retiradaCfg = resolveRetiradaConfig(parsedRet, !existingResp, existingResp)
          if (retiradaCfg) {
            respObj.proibido = retiradaCfg.proibido
            respObj.dias_acesso = retiradaCfg.dias_acesso
            mergedDados.proibido = retiradaCfg.proibido
            mergedDados.diasAcesso = retiradaCfg.dias_acesso
          }

          respObj.dados = mergedDados

          let savedRespId: string
          if (existingResp) {
            savedRespId = String(existingResp.id).trim()
            if (!batchTracker.previousRespSnapshots![savedRespId]) {
              batchTracker.previousRespSnapshots![savedRespId] = {
                nome: existingResp.nome,
                codigo: existingResp.codigo,
                telefone: existingResp.telefone,
                celular: existingResp.celular,
                email: existingResp.email,
                rfid: existingResp.rfid,
                proibido: existingResp.proibido,
                dias_acesso: existingResp.dias_acesso,
                dados: existingResp.dados,
              }
            }
            const { error: updRespErr } = await supabase
              .from('responsaveis')
              .update(respObj)
              .eq('id', savedRespId)
            if (updRespErr) throw new Error(`Erro ao atualizar responsável (${respNomeTrim || savedRespId}): ${updRespErr.message}`)
          } else {
            savedRespId = respCodigoTrim || crypto.randomUUID()
            const insertRespPayload = {
              ...respObj,
              id: savedRespId,
              created_at: nowIso,
            }
            const { error: insRespErr } = await supabase.from('responsaveis').insert(insertRespPayload)
            if (insRespErr) throw new Error(`Erro ao salvar responsável (${respNomeTrim || savedRespId}): ${insRespErr.message}`)
            batchTracker.respIdsCriados.push(savedRespId)
          }

          // Atualizar cache em memória
          const cachedPayload = { ...(existingResp || {}), ...respObj, id: savedRespId }
          if (respCodigoTrim) respCacheByCodigo.set(respCodigoTrim, cachedPayload)
          if (savedRespId) respCacheByCodigo.set(savedRespId, cachedPayload)
          if (respCpfClean.length >= 11) respCacheByCpf.set(respCpfClean, cachedPayload)
          if (respNomeTrim) {
            respCacheByNameKey.set(`${normalizeCompare(respNomeTrim)}_${respTelClean}`, cachedPayload)
            respCacheByNameKey.set(`${normalizeCompare(respNomeTrim)}_`, cachedPayload)
          }

          // 6. Vincular Responsável ao Aluno na tabela aluno_responsavel
          const { data: existingLinks } = await supabase
            .from('aluno_responsavel')
            .select('*')
            .in('aluno_id', studentRefs)
            .eq('responsavel_id', savedRespId)
            .limit(5)

          const existingLink =
            existingLinks?.find((l: any) => String(l.aluno_id).trim() === finalAlunoId) ||
            existingLinks?.[0] ||
            null

          const resolvedParentesco = explicitParentesco
            ? normalizeParentesco(explicitParentesco, defaultParentesco || 'outro')
            : (existingLink?.parentesco
                ? normalizeParentesco(existingLink.parentesco, 'outro')
                : (defaultParentesco ? normalizeParentesco(defaultParentesco, 'outro') : 'outro'))

          const isFin = parsedFin ?? false
          const isPed =
            parsedPed !== undefined
              ? parsedPed
              : (resolvedParentesco === 'mae' || resolvedParentesco === 'pai')
          const isOut = !isFin && !isPed
          const isRetirar = parsedRet ?? true

          if (!existingLink) {
            const linkId = crypto.randomUUID()
            const { error: linkErr } = await supabase.from('aluno_responsavel').insert({
              id: linkId,
              aluno_id: finalAlunoId,
              responsavel_id: savedRespId,
              parentesco: resolvedParentesco,
              resp_financeiro: isFin,
              resp_pedagogico: isPed,
              resp_outro: isOut,
              autorizacao_retirada: isRetirar,
              created_at: nowIso,
              updated_at: nowIso,
            })
            if (linkErr) {
              throw new Error(`Erro ao vincular responsável "${respNomeTrim || savedRespId}": ${linkErr.message}`)
            }
            batchTracker.vinculoIdsCriados.push(linkId)
          } else {
            const linkSnapKey = `${existingLink.aluno_id}::${savedRespId}`
            if (!batchTracker.previousLinkSnapshots![linkSnapKey]) {
              batchTracker.previousLinkSnapshots![linkSnapKey] = {
                aluno_id: existingLink.aluno_id,
                responsavel_id: savedRespId,
                parentesco: existingLink.parentesco,
                resp_financeiro: existingLink.resp_financeiro,
                resp_pedagogico: existingLink.resp_pedagogico,
                resp_outro: existingLink.resp_outro,
                autorizacao_retirada: existingLink.autorizacao_retirada,
              }
            }
            const updatedFin =
              tipoResponsavelConfig === 'substituir'
                ? isFin
                : parsedFin !== undefined
                  ? isFin
                  : Boolean(existingLink.resp_financeiro)
            const updatedPed =
              tipoResponsavelConfig === 'substituir'
                ? isPed
                : parsedPed !== undefined
                  ? isPed
                  : Boolean(existingLink.resp_pedagogico || isPed)
            const updatedOut = !updatedFin && !updatedPed
            const updatedRet =
              parsedRet !== undefined ? isRetirar : Boolean(existingLink.autorizacao_retirada ?? isRetirar)

            const { error: updLinkErr } = await supabase
              .from('aluno_responsavel')
              .update({
                parentesco: resolvedParentesco || existingLink.parentesco,
                resp_financeiro: updatedFin,
                resp_pedagogico: updatedPed,
                resp_outro: updatedOut,
                autorizacao_retirada: updatedRet,
                updated_at: nowIso,
              })
              .eq('aluno_id', existingLink.aluno_id)
              .eq('responsavel_id', savedRespId)

            if (updLinkErr) {
              throw new Error(`Erro ao atualizar vínculo do responsável "${respNomeTrim || savedRespId}": ${updLinkErr.message}`)
            }
          }

          return {
            id: savedRespId,
            nome: respObj.nome || existingResp?.nome || '',
            isFin,
            isPed,
          }
        }

        const processedResps: Array<{ id: string; nome: string; isFin: boolean; isPed: boolean }> = []

        if (respData.nome || respData.codigo) {
          const rGen = await processResponsible(respData, respData.parentesco || '')
          if (rGen) processedResps.push(rGen)
        }

        if (resp1Data.nome || resp1Data.codigo) {
          const r1 = await processResponsible(resp1Data, resp1Data.parentesco || 'mae')
          if (r1) processedResps.push(r1)
        }

        if (resp2Data.nome || resp2Data.codigo) {
          const r2 = await processResponsible(resp2Data, resp2Data.parentesco || 'pai')
          if (r2) processedResps.push(r2)
        }

        if (processedResps.length > 0) {
          if (
            tipoResponsavelConfig === 'substituir' &&
            !batchTracker.substituirClearedAlunoIds?.includes(finalAlunoId)
          ) {
            const keepIds = new Set(processedResps.map(r => r.id))
            const { data: currentLinks } = await supabase
              .from('aluno_responsavel')
              .select('aluno_id, responsavel_id')
              .in('aluno_id', studentRefs)

            for (const lnk of currentLinks || []) {
              if (!keepIds.has(String(lnk.responsavel_id).trim())) {
                await supabase
                  .from('aluno_responsavel')
                  .delete()
                  .eq('aluno_id', lnk.aluno_id)
                  .eq('responsavel_id', lnk.responsavel_id)
              }
            }
            batchTracker.substituirClearedAlunoIds?.push(finalAlunoId)
          }

          // Sincronizar colunas resumidas na tabela alunos (sem apagar papéis de linhas irmãs)
          const firstNome = processedResps[0]?.nome || ''
          const finNome = processedResps.find(r => r.isFin)?.nome || ''
          const pedNome = processedResps.find(r => r.isPed)?.nome || ''
          const summaryUpdate: Record<string, any> = {}
          if (firstNome && !existingAluno?.responsavel) summaryUpdate.responsavel = firstNome
          if (finNome) summaryUpdate.responsavel_financeiro = finNome
          if (pedNome) summaryUpdate.responsavel_pedagogico = pedNome
          if (Object.keys(summaryUpdate).length > 0) {
            await supabase.from('alunos').update(summaryUpdate).eq('id', finalAlunoId)
          }
        }

        // Registrar aluno processado para disparo de saudação automática (sem duplicar)
        const resolvedTurmaLabel =
          (resolvedTurmaId && turmaCatalog.byId.get(resolvedTurmaId)?.nome) ||
          cleanText(alunoData.turma) ||
          (existingAluno?.turma ? turmaCatalog.byId.get(String(existingAluno.turma).trim())?.nome || String(existingAluno.turma) : '') ||
          ''
        const prevTarget = chunkSaudacaoTargets.get(finalAlunoId)
        const currentRespNames = processedResps.map(r => r.nome).filter(Boolean)
        chunkSaudacaoTargets.set(finalAlunoId, {
          id: finalAlunoId,
          nome: alunoPayload.nome || existingAluno?.nome || prevTarget?.nome || '',
          turma: resolvedTurmaLabel || prevTarget?.turma || '',
          anoLetivo: resolvedAnoLetivo || existingAluno?.dados?.anoLetivo || prevTarget?.anoLetivo || '',
          status: alunoPayload.status || existingAluno?.status || prevTarget?.status || 'matriculado',
          responsaveisNomes: Array.from(
            new Set([...(prevTarget?.responsaveisNomes || []), ...currentRespNames])
          ),
        })
      } catch (e: any) {
        erros++
        erroDetails.push({
          linha: rowNumber,
          alunoNome:
            cleanText(isStructuredRow ? entry.data?.aluno_nome : rawRow[1]) ||
            cleanIdString(isStructuredRow ? entry.data?.aluno_codigo : rawRow[0]) ||
            'Aluno',
          msg: e.message || 'Erro desconhecido',
          rawRow,
        })
      }
    }

    // 6.9 DISPARAR SAUDAÇÃO AUTOMÁTICA PARA ALUNOS IMPORTADOS (sem duplicar e com nome de turma legível)
    let saudacoesEnviadas = 0
    if (chunkSaudacaoTargets.size > 0) {
      try {
        const turmaNameById = new Map<string, string>()
        for (const t of turmaCatalog.list) {
          if (!t.nome) continue
          if (t.id) turmaNameById.set(t.id, t.nome)
          if (t.codigo) turmaNameById.set(t.codigo, t.nome)
          turmaNameById.set(t.nome, t.nome)
        }
        const saudacaoResult = await dispatchSaudacoesForStudents(
          Array.from(chunkSaudacaoTargets.values()),
          {
            turmaNameById,
            sendPush: true,
            senderUserId: user?.id,
          }
        )
        saudacoesEnviadas = saudacaoResult.sentCount
        if (saudacaoResult.comunicadoIds.length > 0) {
          batchTracker.saudacaoIdsCriados = [
            ...(batchTracker.saudacaoIdsCriados || []),
            ...saudacaoResult.comunicadoIds,
          ]
        }
      } catch (saudErr: any) {
        console.error('[Import Saudacao Warning]', saudErr?.message || saudErr)
      }
    }

    // 7. INATIVAÇÃO DE AUSENTES (Executa somente no último chunk se solicitado)
    if (isLastChunk && inativarAusentes && processedAlunoIds.length > 0) {
      const processedSet = new Set(processedAlunoIds.map(String))
      const PAGE_SIZE = 1000
      let from = 0
      const absentIds: string[] = []

      while (true) {
        const { data: activeStudents } = await supabase
          .from('alunos')
          .select('id')
          .neq('status', 'inativo')
          .range(from, from + PAGE_SIZE - 1)

        const batch = activeStudents || []
        for (const s of batch) {
          const sid = String(s.id)
          if (!processedSet.has(sid)) absentIds.push(sid)
        }
        if (batch.length < PAGE_SIZE) break
        from += PAGE_SIZE
      }

      if (absentIds.length > 0) {
        batchTracker.alunosInativados = absentIds
        const CHUNK_SIZE = 150
        for (let i = 0; i < absentIds.length; i += CHUNK_SIZE) {
          await supabase
            .from('alunos')
            .update({ status: 'inativo', updated_at: new Date().toISOString() })
            .in('id', absentIds.slice(i, i + CHUNK_SIZE))
        }
      }
    }

    // 8. REGISTRAR LOTE NA TABELA CONFIGURACOES (Somente no último chunk)
    if (isLastChunk) {
      const batchRecord = {
        id: batchId,
        data: new Date().toISOString(),
        total: processedAlunoIds.length,
        inseridos: batchTracker.alunoIdsCriados.length,
        atualizados: batchTracker.alunoIdsAtualizados.length,
        erros: erroDetails.length,
        status: 'concluido',
        ...batchTracker,
      }

      await supabase.from('configuracoes').upsert({
        chave: `import_batch_${batchId}`,
        valor: batchRecord,
        updated_at: new Date().toISOString(),
      })

      const { data: currentListConfig } = await supabase
        .from('configuracoes')
        .select('valor')
        .eq('chave', 'import_batches_list')
        .maybeSingle()

      const currentList = Array.isArray(currentListConfig?.valor) ? currentListConfig.valor : []
      const updatedList = [
        {
          id: batchId,
          data: batchRecord.data,
          total: batchRecord.total,
          inseridos: batchRecord.inseridos,
          atualizados: batchRecord.atualizados,
          erros: batchRecord.erros,
          status: 'concluido',
        },
        ...currentList.slice(0, 19),
      ]

      await supabase.from('configuracoes').upsert({
        chave: 'import_batches_list',
        valor: updatedList,
        updated_at: new Date().toISOString(),
      })

      try {
        const { enqueueStudentsForPortariaSync } = await import('@/lib/portariaSync')
        await enqueueStudentsForPortariaSync(
          [
            ...batchTracker.alunoIdsCriados,
            ...batchTracker.alunoIdsAtualizados,
            ...batchTracker.alunosInativados,
          ].map(String),
          'Sincronização automática pós-importação de alunos'
        )
      } catch (portErr: any) {
        console.error('[Import Portaria Sync Warning]', portErr?.message || portErr)
      }
    }

    invalidateAlunosCache()
    invalidateTurmasCache()
    invalidateGruposCache()
    clearAuthGuardCache()

    return NextResponse.json({
      ok: true,
      batchId,
      total: rows.length,
      inseridos,
      atualizados,
      erros,
      erroDetails,
      saudacoesEnviadas,
      processedIds: processedAlunoIds,
      batchTracker,
    })
  } catch (e: any) {
    console.error('[POST /api/importacao/alunos]', e)
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
