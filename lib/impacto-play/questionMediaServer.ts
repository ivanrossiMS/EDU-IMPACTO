import crypto from 'node:crypto'
import {
  cleanQuestionImageUrl,
  cleanQuestionImageUrls,
} from './questionMedia'
import {
  extractNormalizedSimuladoQuestion,
  type NormalizedImportedQuestion,
  type SimuladoSourceKind,
} from './simuladosImporter'
import type { PlayOptionFull } from './types'

const STORAGE_BUCKET = 'comunicados-midia'
const STORAGE_FOLDER = 'impacto-play-questions'
const PREVIEW_INLINE_DATA_URI_LIMIT = 65536
const PERSIST_INLINE_SVG_LIMIT = 131072
const PROXY_PATH = '/api/impacto-play/questions/simulado-image'

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
}

export function decodeDataImageUri(
  rawUri: string
): { buffer: Buffer; mimeType: string; ext: string } | null {
  const clean = cleanQuestionImageUrl(rawUri)
  if (!clean.startsWith('data:image/')) return null
  const commaIdx = clean.indexOf(',')
  if (commaIdx === -1) return null

  const header = clean.slice(5, commaIdx)
  const payload = clean.slice(commaIdx + 1)
  const parts = header.split(';').map(p => p.trim().toLowerCase())
  const mimeType = parts[0] || 'image/png'
  const isBase64 = parts.includes('base64')
  const ext = MIME_TO_EXT[mimeType] || 'png'

  try {
    const buffer = isBase64
      ? Buffer.from(payload, 'base64')
      : Buffer.from(decodeURIComponent(payload), 'utf8')
    if (buffer.length === 0) return null
    return { buffer, mimeType, ext }
  } catch {
    return null
  }
}

export function buildPreviewProxyUrl(params: {
  source: SimuladoSourceKind
  docId: string
  externalId: string
  kind: 'q' | 'opt'
  index: number
}): string {
  const qs = new URLSearchParams({
    source: params.source,
    docId: params.docId,
    extId: params.externalId,
    kind: params.kind,
    idx: String(params.index),
  })
  return `${PROXY_PATH}?${qs.toString()}`
}

export function sanitizePreviewImageForResponse(params: {
  url: string
  source: SimuladoSourceKind
  docId: string
  externalId: string
  kind: 'q' | 'opt'
  index: number
}): string {
  const clean = cleanQuestionImageUrl(params.url)
  if (!clean) return ''
  if (clean.startsWith('data:image/') && clean.length > PREVIEW_INLINE_DATA_URI_LIMIT) {
    return buildPreviewProxyUrl({
      source: params.source,
      docId: params.docId,
      externalId: params.externalId,
      kind: params.kind,
      index: params.index,
    })
  }
  return clean
}

export async function persistSingleQuestionImageUrl(
  sb: any,
  rawUrl: string,
  uploadCache?: Map<string, string>
): Promise<string> {
  const clean = cleanQuestionImageUrl(rawUrl)
  if (!clean) return ''
  if (!clean.startsWith('data:image/')) return clean

  // Keep compact inline SVGs inline (safe inside <img>, and bucket uploaders reject SVG)
  if (clean.startsWith('data:image/svg+xml') && clean.length <= PERSIST_INLINE_SVG_LIMIT) {
    return clean
  }

  const decoded = decodeDataImageUri(clean)
  if (!decoded) return clean

  // Skip storage round-trip for very tiny inline raster icons
  if (decoded.buffer.length <= 8192 && decoded.mimeType !== 'image/bmp') {
    return clean
  }

  // Storage policy blocks active SVG uploads; keep inline if SVG
  if (decoded.mimeType === 'image/svg+xml') {
    return clean
  }

  const hash = crypto.createHash('sha256').update(decoded.buffer).digest('hex').slice(0, 32)
  if (uploadCache?.has(hash)) {
    return uploadCache.get(hash)!
  }

  const filePath = `${STORAGE_FOLDER}/${hash}.${decoded.ext}`
  try {
    const { error } = await sb.storage.from(STORAGE_BUCKET).upload(filePath, decoded.buffer, {
      contentType: decoded.mimeType,
      upsert: true,
      cacheControl: '31536000',
    })
    if (!error) {
      const { data: pub } = sb.storage.from(STORAGE_BUCKET).getPublicUrl(filePath)
      if (pub?.publicUrl) {
        uploadCache?.set(hash, pub.publicUrl)
        return pub.publicUrl
      }
    } else {
      console.warn('[impacto-play] storage upload warning:', error.message)
    }
  } catch (err: any) {
    console.warn('[impacto-play] storage upload exception:', err?.message || err)
  }

  return clean
}

export async function fetchNormalizedQuestionFromSource(
  sb: any,
  params: {
    source: string
    docId: string
    extId: string
  },
  docCache?: Map<string, NormalizedImportedQuestion[]>
): Promise<NormalizedImportedQuestion | null> {
  const { source, docId, extId } = params
  const cacheKey = `${source}:${docId}`
  let list = docCache?.get(cacheKey)

  if (!list) {
    list = []
    if (source === 'simulados_upload' || source === 'provas_upload') {
      const table = source === 'simulados_upload' ? 'simulados_upload' : 'provas_upload'
      const reqTable =
        source === 'simulados_upload' ? 'simulados_upload_requisicoes' : 'provas_upload_requisicoes'
      const reqFk = source === 'simulados_upload' ? 'id_simulado_upload' : 'id_prova_upload'

      const [{ data: docRow }, { data: reqRows }] = await Promise.all([
        sb.from(table).select('id, titulo, series, config_estudio, questoes_json').eq('id', docId).maybeSingle(),
        sb.from(reqTable).select('id, id_disciplina, disciplina_nome').eq(reqFk, docId),
      ])

      if (docRow) {
        const reqMap = new Map<string, { id?: string; nome: string }>()
        for (const r of reqRows || []) {
          reqMap.set(String(r.id), {
            id: r.id_disciplina ? String(r.id_disciplina) : undefined,
            nome: String(r.disciplina_nome || '').trim(),
          })
        }
        const excluded = new Set<string>(
          Array.isArray(docRow.config_estudio?.questoes_excluidas)
            ? docRow.config_estudio.questoes_excluidas.map(String)
            : []
        )
        const qList = Array.isArray(docRow.questoes_json) ? docRow.questoes_json : []
        for (const rawQ of qList) {
          const norm = extractNormalizedSimuladoQuestion(rawQ, {
            source,
            sourceLabel: source === 'simulados_upload' ? 'Simulado' : 'Prova Bimestral',
            docId: String(docRow.id),
            docTitle: String(docRow.titulo || ''),
            series: docRow.series,
            reqDisciplinaMap: reqMap,
            excludedKeys: excluded,
          })
          if (norm) list.push(norm)
        }
      }
    } else if (source === 'provas_online_questoes') {
      const [{ data: poRow }, { data: poQs }] = await Promise.all([
        sb.from('provas_online').select('id, titulo, disciplina, series').eq('id', docId).maybeSingle(),
        sb
          .from('provas_online_questoes')
          .select('id, prova_id, tipo, enunciado, alternativas, explicacao_resposta, dificuldade, anulada')
          .eq('prova_id', docId),
      ])
      for (const q of poQs || []) {
        const norm = extractNormalizedSimuladoQuestion(q, {
          source: 'provas_online_questoes',
          sourceLabel: 'Prova Online',
          docId,
          docTitle: poRow?.titulo || 'Prova Online',
          series: Array.isArray(poRow?.series) ? poRow.series : [],
          disciplinaFallback: poRow?.disciplina || 'Geral',
        })
        if (norm) list.push(norm)
      }
    } else if (source === 'provas_questoes') {
      const rowId = extId.split(':').slice(2).join(':')
      const qQuery = rowId
        ? sb
            .from('provas_questoes')
            .select('id, id_prova, enunciado, nivel_dificuldade, id_disciplina, simulados_disciplinas(nome), provas_alternativas(id, letra, texto, eh_correta, imagem_url)')
            .eq('id', rowId)
        : sb
            .from('provas_questoes')
            .select('id, id_prova, enunciado, nivel_dificuldade, id_disciplina, simulados_disciplinas(nome), provas_alternativas(id, letra, texto, eh_correta, imagem_url)')
            .eq('id_prova', docId)
      const { data: pqRows } = await qQuery
      for (const pq of pqRows || []) {
        const norm = extractNormalizedSimuladoQuestion(pq, {
          source: 'provas_questoes',
          sourceLabel: 'Banco Provas',
          docId: String(pq.id_prova || pq.id),
          docTitle: 'Banco Oficial de Provas',
        })
        if (norm) list.push(norm)
      }
    } else if (source === 'simulados_questoes') {
      const rowId = extId.split(':').slice(2).join(':') || docId
      const [{ data: sqRows }, { data: simImgs }] = await Promise.all([
        sb
          .from('simulados_questoes')
          .select('id, enunciado, nivel_dificuldade, id_disciplina, simulados_disciplinas(nome), simulados_alternativas(id, letra, texto, eh_correta, imagem_url)')
          .eq('id', rowId),
        sb.from('simulados_imagens').select('id_questao, url, posicao').eq('id_questao', rowId),
      ])
      for (const sq of sqRows || []) {
        const norm = extractNormalizedSimuladoQuestion(
          {
            ...sq,
            imagens: (simImgs || []).map((im: any) => ({ src: im.url, posicao: im.posicao })),
          },
          {
            source: 'simulados_questoes',
            sourceLabel: 'Banco Simulados',
            docId: String(sq.id),
            docTitle: 'Banco Clássico de Simulados',
          }
        )
        if (norm) list.push(norm)
      }
    }
    docCache?.set(cacheKey, list)
  }

  return list.find(it => it.externalId === extId) || null
}

async function resolveProxyUrlIfNeeded(
  sb: any,
  url: string,
  docCache?: Map<string, NormalizedImportedQuestion[]>
): Promise<string> {
  if (!url.startsWith(PROXY_PATH)) return url
  try {
    const parsed = new URL(url, 'http://localhost')
    const source = parsed.searchParams.get('source') || ''
    const docId = parsed.searchParams.get('docId') || ''
    const extId = parsed.searchParams.get('extId') || ''
    const kind = parsed.searchParams.get('kind') || 'q'
    const idx = Number(parsed.searchParams.get('idx') || 0)
    if (!source || !docId || !extId || Number.isNaN(idx)) return ''

    const norm = await fetchNormalizedQuestionFromSource(sb, { source, docId, extId }, docCache)
    if (!norm) return ''
    if (kind === 'opt') {
      return norm.options[idx]?.imageUrl || ''
    }
    return norm.questionImages[idx] || ''
  } catch {
    return ''
  }
}

export async function hydrateAndPersistQuestionMedia(
  sb: any,
  params: {
    questionImages?: string[]
    options: PlayOptionFull[]
    docCache?: Map<string, NormalizedImportedQuestion[]>
    uploadCache?: Map<string, string>
  }
): Promise<{ questionImages: string[]; options: PlayOptionFull[] }> {
  const rawQImgs = cleanQuestionImageUrls(params.questionImages)
  const persistedQImgs: string[] = []
  for (const rawUrl of rawQImgs) {
    const resolved = await resolveProxyUrlIfNeeded(sb, rawUrl, params.docCache)
    if (!resolved) continue
    const finalUrl = await persistSingleQuestionImageUrl(sb, resolved, params.uploadCache)
    if (finalUrl) persistedQImgs.push(finalUrl)
  }

  const persistedOptions: PlayOptionFull[] = []
  for (const opt of params.options) {
    if (!opt.imageUrl) {
      persistedOptions.push(opt)
      continue
    }
    const resolvedOpt = await resolveProxyUrlIfNeeded(sb, opt.imageUrl, params.docCache)
    const finalOptUrl = resolvedOpt
      ? await persistSingleQuestionImageUrl(sb, resolvedOpt, params.uploadCache)
      : ''
    persistedOptions.push({
      ...opt,
      ...(finalOptUrl ? { imageUrl: finalOptUrl } : {}),
    })
  }

  return {
    questionImages: cleanQuestionImageUrls(persistedQImgs),
    options: persistedOptions,
  }
}
