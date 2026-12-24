import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { createOpenAIEmbedding } from './openaiClient'
import { createGeminiEmbedding } from './geminiClient'
import {
  getAtendimentoAIConfig,
  getAtendimentoSecrets,
  resolveActiveAiProvider,
} from './configStore'

export async function extractTextFromUploadedFile(params: {
  buffer: Buffer
  filename: string
  mimeType?: string
}): Promise<{ text: string; structuredData?: any; sourceType: 'pdf' | 'docx' | 'xlsx' | 'csv' | 'text' }> {
  const lower = params.filename.toLowerCase()
  const mime = String(params.mimeType || '').toLowerCase()

  if (lower.endsWith('.pdf') || mime === 'application/pdf') {
    const pdfModule: any = await import('pdf-parse')
    let text = ''
    if (typeof pdfModule.PDFParse === 'function') {
      const parser = new pdfModule.PDFParse({ data: new Uint8Array(params.buffer) })
      try {
        const result = await parser.getText()
        text = result?.text || ''
      } finally {
        await parser.destroy().catch(() => {})
      }
    } else if (typeof pdfModule.default === 'function') {
      const res = await pdfModule.default(params.buffer)
      text = res?.text || ''
    }
    return { text: text.trim(), sourceType: 'pdf' }
  }

  if (lower.endsWith('.docx') || mime.includes('wordprocessingml')) {
    const mammoth = await import('mammoth')
    const result = await mammoth.extractRawText({ buffer: params.buffer })
    return { text: (result?.value || '').trim(), sourceType: 'docx' }
  }

  if (
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv') ||
    mime.includes('spreadsheetml') ||
    mime === 'text/csv'
  ) {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(params.buffer, { type: 'buffer' })
    const sheetsSummary: string[] = []
    const structuredSheets: Record<string, any[]> = {}

    for (const sheetName of wb.SheetNames) {
      const ws = wb.Sheets[sheetName]
      const rows = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '' })
      structuredSheets[sheetName] = rows.slice(0, 500)
      const lines = rows.map((r) =>
        Object.entries(r)
          .filter(([, v]) => String(v).trim() !== '')
          .map(([k, v]) => `${k}: ${v}`)
          .join(' | ')
      )
      sheetsSummary.push(`=== Planilha: ${sheetName} ===\n${lines.join('\n')}`)
    }

    return {
      text: sheetsSummary.join('\n\n').trim(),
      structuredData: structuredSheets,
      sourceType: lower.endsWith('.csv') ? 'csv' : 'xlsx',
    }
  }

  return {
    text: params.buffer.toString('utf-8').trim(),
    sourceType: 'text',
  }
}

export type KnowledgeSourceType = 'text' | 'faq' | 'table'

function sliceWithSizeAndOverlap(text: string, maxChars: number, overlapChars: number): string[] {
  if (text.length <= maxChars) return [text]
  const chunks: string[] = []
  let start = 0
  while (start < text.length) {
    let end = Math.min(start + maxChars, text.length)
    if (end < text.length) {
      const lastBreak = Math.max(
        text.lastIndexOf('\n\n', end),
        text.lastIndexOf('. ', end),
        text.lastIndexOf('\n', end)
      )
      if (lastBreak > start + Math.floor(maxChars * 0.45)) {
        end = lastBreak + 1
      }
    }
    const piece = text.slice(start, end).trim()
    if (piece) chunks.push(piece)
    if (end >= text.length) break
    start = Math.max(end - overlapChars, start + 1)
  }
  return chunks
}

function groupSegmentsIntoChunks(
  segments: string[],
  separator: string,
  maxChars: number,
  overlapChars: number
): string[] {
  const chunks: string[] = []
  let current = ''
  for (const rawSeg of segments) {
    const seg = rawSeg.trim()
    if (!seg) continue
    if (seg.length > maxChars) {
      if (current.trim()) {
        chunks.push(current.trim())
        current = ''
      }
      chunks.push(...sliceWithSizeAndOverlap(seg, maxChars, overlapChars))
      continue
    }
    const candidate = current ? `${current}${separator}${seg}` : seg
    if (candidate.length <= maxChars) {
      current = candidate
    } else {
      if (current.trim()) chunks.push(current.trim())
      current = seg
    }
  }
  if (current.trim()) chunks.push(current.trim())
  return chunks
}

export function chunkTextForRag(
  text: string,
  maxChars = 750,
  overlapChars = 120,
  sourceType: KnowledgeSourceType = 'text'
): string[] {
  const cleaned = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (!cleaned) return []
  if (cleaned.length <= maxChars) return [cleaned]

  // FAQ: mantém pares Pergunta + Resposta íntegros dentro do mesmo bloco sempre que possível
  if (sourceType === 'faq') {
    const qaBlocks = cleaned
      .split(/\n(?=(?:pergunta|p|q|\*\*pergunta)\s*:|\d+[.)]\s+|#{1,3}\s+)/i)
      .flatMap((block) => (block.length > maxChars ? block.split(/\n{2,}/) : [block]))
    if (qaBlocks.length > 1) {
      return groupSegmentsIntoChunks(qaBlocks, '\n\n', maxChars, overlapChars)
    }
  }

  // Tabela: agrupa linhas completas (Coluna: Valor | ...) sem nunca cortar uma linha ao meio
  if (sourceType === 'table') {
    const rows = cleaned.split('\n')
    if (rows.length > 1) {
      return groupSegmentsIntoChunks(rows, '\n', maxChars, overlapChars)
    }
  }

  return sliceWithSizeAndOverlap(cleaned, maxChars, overlapChars)
}

export async function indexKnowledgeItemChunks(
  kbItemId: string,
  fullText: string,
  options?: {
    sourceType?: KnowledgeSourceType
    title?: string
    category?: string
  }
): Promise<{
  chunkCount: number
  embeddingStatus: 'indexed' | 'keyword_only' | 'error'
}> {
  const supabase = getAdminClient()
  const chunks = chunkTextForRag(fullText, 750, 120, options?.sourceType || 'text')

  // Remove chunks antigos
  await supabase.from('atendimento_ia_kb_chunks').delete().eq('kb_item_id', kbItemId)

  if (chunks.length === 0) {
    await supabase
      .from('atendimento_ia_kb_items')
      .update({ chunk_count: 0, embedding_status: 'keyword_only' })
      .eq('id', kbItemId)
    return { chunkCount: 0, embeddingStatus: 'keyword_only' }
  }

  const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
  const activeProvider = resolveActiveAiProvider(cfg, secrets)
  const hasEmbeddingsProvider = activeProvider !== 'none'
  let indexedAllWithEmbeddings = hasEmbeddingsProvider

  const maxEmbeddedChunks = Math.min(chunks.length, 120)
  const contextHeader = options?.title
    ? `[${options.category ? `${options.category} — ` : ''}${options.title}]\n`
    : ''

  const rows: any[] = new Array(chunks.length)
  const batchSize = 5

  for (let start = 0; start < chunks.length; start += batchSize) {
    const end = Math.min(start + batchSize, chunks.length)
    await Promise.all(
      Array.from({ length: end - start }, async (_, offset) => {
        const i = start + offset
        const content = chunks[i]
        let embedding: number[] | null = null
        if (hasEmbeddingsProvider && i < maxEmbeddedChunks) {
          const textForEmbedding = contextHeader && !content.startsWith(options?.title || '')
            ? `${contextHeader}${content}`
            : content
          const embRes =
            activeProvider === 'gemini'
              ? await createGeminiEmbedding({ text: textForEmbedding })
              : await createOpenAIEmbedding({ text: textForEmbedding })
          if (embRes.ok && embRes.embedding) {
            embedding = embRes.embedding
          } else {
            indexedAllWithEmbeddings = false
          }
        }
        rows[i] = {
          kb_item_id: kbItemId,
          chunk_index: i,
          content,
          tokens_estimate: Math.ceil(content.length / 4),
          embedding,
        }
      })
    )
  }

  const { error } = await supabase.from('atendimento_ia_kb_chunks').insert(rows)
  if (error) {
    await supabase
      .from('atendimento_ia_kb_items')
      .update({ chunk_count: 0, embedding_status: 'error' })
      .eq('id', kbItemId)
    return { chunkCount: 0, embeddingStatus: 'error' }
  }

  const status: 'indexed' | 'keyword_only' =
    hasEmbeddingsProvider && indexedAllWithEmbeddings ? 'indexed' : 'keyword_only'

  await supabase
    .from('atendimento_ia_kb_items')
    .update({ chunk_count: rows.length, embedding_status: status })
    .eq('id', kbItemId)

  return { chunkCount: rows.length, embeddingStatus: status }
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  return denom > 0 ? dot / denom : 0
}

function normalizeTextForMatch(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export async function searchKnowledgeBase(
  query: string,
  limit = 6
): Promise<Array<{ kbItemId: string; title: string; category: string; content: string; score: number }>> {
  const supabase = getAdminClient()
  const cleanQuery = String(query || '').trim()
  if (!cleanQuery) return []

  // Carrega chunks ativos com seus itens pai
  const { data: items } = await supabase
    .from('atendimento_ia_kb_items')
    .select('id, title, category, priority, active, tags')
    .eq('active', true)

  if (!items || items.length === 0) return []
  const itemMap = new Map<string, any>(items.map((it: any) => [it.id, it]))
  const activeIds = items.map((it: any) => it.id)

  const { data: chunks } = await supabase
    .from('atendimento_ia_kb_chunks')
    .select('id, kb_item_id, content, embedding')
    .in('kb_item_id', activeIds)
    .limit(1500)

  if (!chunks || chunks.length === 0) return []

  // Se houver embeddings nos chunks e um provedor IA ativo, calcula embedding da query
  let queryEmbedding: number[] | null = null
  const hasAnyEmbedding = chunks.some((c: any) => Array.isArray(c.embedding) && c.embedding.length > 0)
  if (hasAnyEmbedding) {
    const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
    const activeProvider = resolveActiveAiProvider(cfg, secrets)
    if (activeProvider !== 'none') {
      const embRes =
        activeProvider === 'gemini'
          ? await createGeminiEmbedding({ text: cleanQuery })
          : await createOpenAIEmbedding({ text: cleanQuery })
      if (embRes.ok && embRes.embedding) {
        queryEmbedding = embRes.embedding
      }
    }
  }

  const STOP_WORDS = new Set([
    'de', 'da', 'do', 'das', 'dos', 'em', 'na', 'no', 'nas', 'nos',
    'para', 'por', 'com', 'que', 'um', 'uma', 'uns', 'umas', 'os', 'as',
    'ao', 'aos', 'ou', 'se', 'qual', 'quais', 'como', 'onde', 'tem', 'voce',
  ])

  const queryTerms = normalizeTextForMatch(cleanQuery)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w))

  const scored = chunks
    .map((chunk: any) => {
      const parent = itemMap.get(chunk.kb_item_id)
      if (!parent) return null

      const normTitle = normalizeTextForMatch(parent.title)
      const normTags = normalizeTextForMatch((parent.tags || []).join(' '))
      const hay = normalizeTextForMatch(`${normTitle} ${normTags} ${chunk.content}`)
      let lexicalScore = 0
      for (const term of queryTerms) {
        if (hay.includes(term)) {
          const boost = normTitle.includes(term) || normTags.includes(term) ? 0.28 : 0.14
          lexicalScore += boost
        }
      }
      lexicalScore = Math.min(1, lexicalScore)

      let vectorScore = 0
      if (queryEmbedding && Array.isArray(chunk.embedding)) {
        vectorScore = Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding))
      }

      const priorityBoost = Math.min(0.15, Number(parent.priority || 0) * 0.03)
      const combinedScore = queryEmbedding
        ? vectorScore * 0.68 + lexicalScore * 0.32 + priorityBoost
        : lexicalScore + priorityBoost

      return {
        kbItemId: parent.id,
        title: parent.title,
        category: parent.category,
        content: chunk.content,
        score: Number(combinedScore.toFixed(4)),
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .filter((x) => x.score > 0.08)
    .sort((a, b) => b.score - a.score)

  // Diversidade entre artigos: evita que um documento gigante ocupe todos os slots quando há outros relevantes
  const selected: typeof scored = []
  const perItemCount = new Map<string, number>()
  const overflow: typeof scored = []

  for (const item of scored) {
    const cnt = perItemCount.get(item.kbItemId) || 0
    if (cnt < 2) {
      selected.push(item)
      perItemCount.set(item.kbItemId, cnt + 1)
      if (selected.length >= limit) break
    } else {
      overflow.push(item)
    }
  }

  while (selected.length < limit && overflow.length > 0) {
    selected.push(overflow.shift()!)
  }

  return selected
}
