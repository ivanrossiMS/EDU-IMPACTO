import { RowValidationResult, ValidationIssue } from './types'
import {
  cleanDigits,
  cleanIdString,
  cleanText,
  normalizeCompare,
  normalizeCompareTight,
  normalizeParentesco,
  parseBrazilianDate,
  parsePortugueseBoolean,
} from './normalizers'

export type { RowValidationResult, ValidationIssue } from './types'
export { parseBrazilianDate, cleanDigits, formatCpf, formatPhone } from './normalizers'

export interface KnownTurmaRef {
  id: string
  nome: string
  codigo?: string
  serie?: string
  turno?: string
  ano?: number | string
}

export function matchKnownTurma(
  turmaInput: unknown,
  knownTurmas: KnownTurmaRef[]
): KnownTurmaRef | undefined {
  const raw = cleanText(turmaInput)
  if (!raw || knownTurmas.length === 0) return undefined

  const norm = normalizeCompare(raw)
  const tight = normalizeCompareTight(raw)

  const byIdOrCode = knownTurmas.find(
    t => String(t.id).trim() === raw || (t.codigo && String(t.codigo).trim() === raw)
  )
  if (byIdOrCode) return byIdOrCode

  const byExactNorm = knownTurmas.find(t => normalizeCompare(t.nome) === norm)
  if (byExactNorm) return byExactNorm

  if (tight) {
    const byTight = knownTurmas.find(t => normalizeCompareTight(t.nome) === tight)
    if (byTight) return byTight
  }

  if (tight.length >= 4) {
    const partialMatches = knownTurmas.filter(t => {
      const tTight = normalizeCompareTight(t.nome)
      return tTight.length >= 4 && (tTight.includes(tight) || tight.includes(tTight))
    })
    if (partialMatches.length === 1) return partialMatches[0]
  }

  return undefined
}

export function validateSingleRowData(
  rowIndex: number,
  extractedData: Record<string, any>,
  originalRow: any[],
  knownTurmas: KnownTurmaRef[] = []
): { result: RowValidationResult; unmatchedTurma: string | null } {
  const issues: ValidationIssue[] = []
  const normalizedData: Record<string, any> = { ...extractedData }
  let unmatchedTurma: string | null = null

  // Compatibilidade: normalizar chaves legadas resp1_* -> resp_*
  for (const suffix of ['codigo', 'nome', 'parentesco', 'telefone', 'email', 'rfid', 'financeiro', 'pedagogico', 'retirar']) {
    if (normalizedData[`resp_${suffix}`] === undefined && normalizedData[`resp1_${suffix}`] !== undefined) {
      normalizedData[`resp_${suffix}`] = normalizedData[`resp1_${suffix}`]
    }
  }

  // Normalizar IDs e nomes
  if (normalizedData.aluno_codigo !== undefined) {
    normalizedData.aluno_codigo = cleanIdString(normalizedData.aluno_codigo)
  }
  if (normalizedData.resp_codigo !== undefined) {
    normalizedData.resp_codigo = cleanIdString(normalizedData.resp_codigo)
  }
  if (normalizedData.aluno_nome !== undefined) {
    normalizedData.aluno_nome = cleanText(normalizedData.aluno_nome)
  }
  if (normalizedData.resp_nome !== undefined) {
    normalizedData.resp_nome = cleanText(normalizedData.resp_nome)
  }

  // Normalizar parentesco se informado (sem forçar padrão antes da escolha no Data Studio)
  if (normalizedData.resp_parentesco !== undefined) {
    const rawPar = cleanText(normalizedData.resp_parentesco)
    normalizedData.resp_parentesco = rawPar ? normalizeParentesco(rawPar) : ''
  }

  // Normalizar booleanos de perfil do responsável caso venham da planilha
  if (normalizedData.resp_financeiro !== undefined && typeof normalizedData.resp_financeiro !== 'boolean') {
    const b = parsePortugueseBoolean(normalizedData.resp_financeiro)
    if (b !== undefined) normalizedData.resp_financeiro = b
  }
  if (normalizedData.resp_pedagogico !== undefined && typeof normalizedData.resp_pedagogico !== 'boolean') {
    const b = parsePortugueseBoolean(normalizedData.resp_pedagogico)
    if (b !== undefined) normalizedData.resp_pedagogico = b
  }
  if (normalizedData.resp_retirar !== undefined && typeof normalizedData.resp_retirar !== 'boolean') {
    const b = parsePortugueseBoolean(normalizedData.resp_retirar)
    if (b !== undefined) normalizedData.resp_retirar = b
  }

  // 1. Nome do Aluno (OBRIGATÓRIO)
  const nomeAluno = cleanText(normalizedData.aluno_nome)
  if (!nomeAluno) {
    issues.push({
      type: 'error',
      field: 'aluno_nome',
      message: 'Nome do aluno é obrigatório'
    })
  } else if (nomeAluno.length < 2) {
    issues.push({
      type: 'error',
      field: 'aluno_nome',
      message: 'Nome do aluno é muito curto (mínimo 2 caracteres)'
    })
  }

  // 2. Data de Nascimento do Aluno
  if (normalizedData.aluno_data_nascimento !== undefined && cleanText(normalizedData.aluno_data_nascimento) !== '') {
    const parsedDate = parseBrazilianDate(normalizedData.aluno_data_nascimento)
    if (!parsedDate.valid) {
      issues.push({
        type: 'warning',
        field: 'aluno_data_nascimento',
        message: `Data de nascimento inválida ("${normalizedData.aluno_data_nascimento}"). Use DD/MM/AAAA.`
      })
    } else if (parsedDate.iso) {
      normalizedData.aluno_data_nascimento = parsedDate.iso
    }
  }

  // 3. Telefones
  const checkPhone = (field: string, label: string) => {
    if (!normalizedData[field]) return
    const digits = cleanDigits(normalizedData[field])
    if (digits.length > 0 && digits.length < 10) {
      issues.push({
        type: 'warning',
        field,
        message: `Telefone ${label} parece incompleto (faltando DDD?)`
      })
    }
  }
  checkPhone('aluno_telefone', 'do aluno')
  checkPhone('resp_telefone', 'do responsável')

  // 4. E-mails
  const checkEmail = (field: string, label: string) => {
    if (!normalizedData[field]) return
    const email = cleanText(normalizedData[field])
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      issues.push({
        type: 'warning',
        field,
        message: `E-mail ${label} parece inválido ("${email}")`
      })
    }
  }
  checkEmail('aluno_email', 'do aluno')
  checkEmail('resp_email', 'do responsável')

  // 5. Conciliação de Turma
  if (normalizedData.aluno_turma && knownTurmas.length > 0) {
    const turmaStr = cleanText(normalizedData.aluno_turma)
    const found = matchKnownTurma(turmaStr, knownTurmas)
    if (!found) {
      unmatchedTurma = turmaStr
      issues.push({
        type: 'warning',
        field: 'aluno_turma',
        message: `Turma "${turmaStr}" não encontrada no sistema (poderá ser conciliada ou criada)`
      })
    } else {
      normalizedData.aluno_turma_matched_id = found.id
    }
  }

  // 6. Aviso se Responsável tem ID mas está sem nome
  if (normalizedData.resp_codigo && !normalizedData.resp_nome) {
    issues.push({
      type: 'warning',
      field: 'resp_nome',
      message: `Responsável possui ID "${normalizedData.resp_codigo}" sem nome (será vinculado se o ID já existir no sistema)`
    })
  }

  const hasErrors = issues.some(i => i.type === 'error')
  const hasWarnings = issues.some(i => i.type === 'warning')

  return {
    result: {
      rowIndex,
      status: hasErrors ? 'error' : hasWarnings ? 'warning' : 'ready',
      issues,
      data: normalizedData,
      originalRow,
    },
    unmatchedTurma,
  }
}

export function validateRows(
  rows: any[][],
  headers: string[],
  mapping: Record<string, string>,
  knownTurmas: KnownTurmaRef[] = [],
  hasHeaders = true
): {
  results: RowValidationResult[]
  totalReady: number
  totalWarning: number
  totalError: number
  unmatchedTurmas: string[]
} {
  const results: RowValidationResult[] = []
  const unmatchedTurmasSet = new Set<string>()
  const seenStudentIds = new Map<string, number>()

  rows.forEach((row, rIdx) => {
    const safeRow = Array.isArray(row) ? row : []
    const isEmpty = safeRow.every(c => c === undefined || c === null || cleanText(c) === '')
    if (isEmpty) return

    const extractedData: Record<string, any> = {}
    headers.forEach((header, cIdx) => {
      const targetField = mapping[header]
      if (!targetField) return
      const cellVal = safeRow[cIdx]
      if (cellVal !== undefined && cellVal !== null && cleanText(cellVal) !== '') {
        extractedData[targetField] = cellVal
      }
    })

    const rowNumber = rIdx + (hasHeaders ? 2 : 1)
    const { result, unmatchedTurma } = validateSingleRowData(
      rowNumber,
      extractedData,
      safeRow,
      knownTurmas
    )

    if (unmatchedTurma) {
      unmatchedTurmasSet.add(unmatchedTurma)
    }

    const sCod = result.data.aluno_codigo
    if (sCod) {
      const prevLine = seenStudentIds.get(sCod)
      if (prevLine !== undefined) {
        result.issues.push({
          type: 'warning',
          field: 'aluno_codigo',
          message: `Matrícula/ID "${sCod}" repetida (também na linha ${prevLine} — útil para vincular mais de um responsável)`
        })
        if (result.status === 'ready') result.status = 'warning'
      } else {
        seenStudentIds.set(sCod, rowNumber)
      }
    }

    results.push(result)
  })

  const totalReady = results.filter(r => r.status === 'ready').length
  const totalWarning = results.filter(r => r.status === 'warning').length
  const totalError = results.filter(r => r.status === 'error').length

  return {
    results,
    totalReady,
    totalWarning,
    totalError,
    unmatchedTurmas: Array.from(unmatchedTurmasSet)
  }
}
