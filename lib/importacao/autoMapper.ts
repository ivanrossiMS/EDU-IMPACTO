import { SYSTEM_FIELDS } from './systemFields'
import { SystemFieldDef } from './types'

export function normalizeHeader(str: string): string {
  if (!str) return ''
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const NON_NAME_ATTRIBUTE_TOKENS = new Set([
  'id', 'codigo', 'cod', 'matricula', 'matr', 'ra', 'rm',
  'cpf', 'rg', 'rga', 'censo', 'inep',
  'parentesco', 'grau', 'vinculo',
  'telefone', 'tel', 'celular', 'cel', 'fone', 'whatsapp',
  'email', 'mail', 'rfid', 'cartao', 'cracha',
  'nascimento', 'nasc', 'data', 'aniversario',
  'profissao', 'cargo', 'sexo', 'genero', 'raca', 'cor',
  'financeiro', 'pedagogico', 'retirar', 'retirada',
  'turma', 'serie', 'turno', 'segmento', 'ano', 'letivo',
  'ativo', 'status', 'situacao', 'unidade', 'sair', 'integral', 'intermediario',
  'obs', 'observacao', 'observacoes', 'proibido', 'acesso', 'dias'
])

function scoreHeaderFieldMatch(normH: string, field: SystemFieldDef): number {
  const headerTokens = normH.split(' ').filter(Boolean)
  const headerTokenSet = new Set(headerTokens)

  // Prevent *_nome fields from swallowing non-name attribute columns (e.g. "ID do Aluno", "ID do Responsável", "Parentesco")
  const isNameField = field.value.endsWith('_nome')
  const hasNomeWord = headerTokenSet.has('nome') || headerTokenSet.has('filiacao') || headerTokenSet.has('nm')
  if (isNameField && !hasNomeWord) {
    const hasAttributeToken = headerTokens.some(t => NON_NAME_ATTRIBUTE_TOKENS.has(t))
    if (hasAttributeToken) return 0
  }

  const normLabel = normalizeHeader(field.label)
  const normValue = normalizeHeader(field.value)

  // 1. Exact match with field.label or field.value
  if (normH === normLabel || normH === normValue) {
    return 1000
  }

  let bestScore = 0

  for (const alias of field.aliases) {
    const normAlias = normalizeHeader(alias)
    if (!normAlias) continue

    // 2. Exact match with alias
    if (normH === normAlias) {
      const score = 900 + normAlias.length
      if (score > bestScore) bestScore = score
      continue
    }

    const aliasTokens = normAlias.split(' ').filter(Boolean)

    // 3. Token-set match: all tokens of alias appear as whole words in header
    if (aliasTokens.length >= 2 && aliasTokens.every(t => headerTokenSet.has(t))) {
      const score = 750 + normAlias.length
      if (score > bestScore) bestScore = score
      continue
    }

    // 4. Substring match (safe length >= 3)
    if (normAlias.length >= 3 && (normH.includes(normAlias) || normAlias.includes(normH))) {
      const score = 550 + Math.min(normAlias.length, normH.length)
      if (score > bestScore) bestScore = score
    }
  }

  return bestScore
}

export function autoMapHeaders(headers: string[]): {
  mapping: Record<string, string>
  mappedCount: number
  unmappedHeaders: string[]
  missingRequired: SystemFieldDef[]
} {
  const candidates: Array<{ header: string; field: SystemFieldDef; score: number }> = []

  headers.forEach(originalHeader => {
    const normH = normalizeHeader(originalHeader)
    if (!normH) return

    for (const field of SYSTEM_FIELDS) {
      const score = scoreHeaderFieldMatch(normH, field)
      if (score >= 550) {
        candidates.push({ header: originalHeader, field, score })
      }
    }
  })

  candidates.sort((a, b) => b.score - a.score)

  const mapping: Record<string, string> = {}
  const usedHeaders = new Set<string>()
  const usedFields = new Set<string>()

  for (const c of candidates) {
    if (usedHeaders.has(c.header) || usedFields.has(c.field.value)) continue
    mapping[c.header] = c.field.value
    usedHeaders.add(c.header)
    usedFields.add(c.field.value)
  }

  const mappedCount = Object.keys(mapping).length
  const unmappedHeaders = headers.filter(h => !mapping[h])
  const mappedValues = Object.values(mapping)

  const missingRequired = SYSTEM_FIELDS.filter(
    f => f.required && !mappedValues.includes(f.value)
  )

  return {
    mapping,
    mappedCount,
    unmappedHeaders,
    missingRequired
  }
}
