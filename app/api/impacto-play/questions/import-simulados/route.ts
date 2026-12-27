import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  canonicalDisciplineKey,
  doesDisciplineMatchFilter,
  extractNormalizedSimuladoQuestion,
  extractNormalizedSimuladoQuestionsFromList,
  normalizeTextKey,
  type NormalizedImportedQuestion,
} from '@/lib/impacto-play/simuladosImporter'
import { validateManualQuestionInput } from '@/lib/impacto-play/manualQuestions'
import {
  packOptionsWithQuestionImages,
  unpackOptionsAndQuestionImages,
} from '@/lib/impacto-play/questionMedia'
import {
  hydrateAndPersistQuestionMedia,
  sanitizePreviewImageForResponse,
} from '@/lib/impacto-play/questionMediaServer'
import { sortAndNormalizeTurmasByAnoLetivo } from '@/lib/impacto-play/turmasGrouping'
import type { PlayTheme } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

interface DocCatalogMeta {
  id: string
  source: 'simulados_upload' | 'provas_upload'
  sourceLabel: string
  titulo: string
  series: string[]
  status: string
  questoes_count: number
  id_bimestre?: string | null
  created_at: string
  disciplinas: string[]
  disciplinaIds: string[]
  excludedKeys: string[]
}

const VALID_SERIES_ORDER = (s: string) => {
  const low = normalizeTextKey(s)
  const m = low.match(/(\d+)/)
  const num = m ? parseInt(m[1], 10) : 99
  if (low.includes('em') || low.includes('medio')) return 20 + num
  return num
}

async function fetchCatalogMetadata(sb: any) {
  const [
    { data: rawDiscs },
    { data: turmas },
    { count: bankCount },
    { data: bankKeys },
    { data: simMeta },
    { data: provMeta },
    { data: simReqs },
    { data: provReqs },
  ] = await Promise.all([
    sb.from('simulados_disciplinas').select('id, nome, cor, segmento').order('nome'),
    sb.from('turmas').select('id, nome, codigo, ano, serie, turno, dados').order('nome'),
    sb.from('play_question_bank').select('id', { count: 'exact', head: true }).eq('is_active', true),
    sb.from('play_question_bank').select('id, simulado_questao_id, question_text, options').limit(5000),
    sb
      .from('simulados_upload')
      .select('id, titulo, series, status, questoes_count, id_bimestre, config_estudio, created_at')
      .order('created_at', { ascending: false }),
    sb
      .from('provas_upload')
      .select('id, titulo, series, status, questoes_count, id_bimestre, config_estudio, created_at')
      .order('created_at', { ascending: false }),
    sb.from('simulados_upload_requisicoes').select('id, id_simulado_upload, id_disciplina, disciplina_nome'),
    sb.from('provas_upload_requisicoes').select('id, id_prova_upload, id_disciplina, disciplina_nome'),
  ])

  const importedExternalIds = new Set<string>()
  const importedTexts = new Set<string>()
  const importedIdsWithImages = new Set<string>()
  const importedTextsWithImages = new Set<string>()
  for (const row of bankKeys || []) {
    const unpacked = unpackOptionsAndQuestionImages(row.options)
    const rowHasImg =
      unpacked.questionImages.length > 0 || unpacked.options.some(o => Boolean(o.imageUrl))
    if (row.simulado_questao_id) {
      const extKey = String(row.simulado_questao_id)
      importedExternalIds.add(extKey)
      if (rowHasImg) importedIdsWithImages.add(extKey)
    }
    if (row.question_text) {
      const txtKey = String(row.question_text).trim()
      importedTexts.add(txtKey)
      if (rowHasImg) importedTextsWithImages.add(txtKey)
    }
  }

  const discById = new Map<string, string>()
  for (const d of rawDiscs || []) {
    if (d?.id && d?.nome) discById.set(String(d.id), String(d.nome).trim())
  }

  // Mapa de requisições por documento
  const simReqMapByDoc = new Map<string, Map<string, { id?: string; nome: string }>>()
  const provReqMapByDoc = new Map<string, Map<string, { id?: string; nome: string }>>()

  for (const r of simReqs || []) {
    const docId = String(r.id_simulado_upload || '')
    if (!docId) continue
    if (!simReqMapByDoc.has(docId)) simReqMapByDoc.set(docId, new Map())
    const nome = String(r.disciplina_nome || discById.get(String(r.id_disciplina)) || '').trim()
    simReqMapByDoc.get(docId)!.set(String(r.id), {
      id: r.id_disciplina ? String(r.id_disciplina) : undefined,
      nome,
    })
  }

  for (const r of provReqs || []) {
    const docId = String(r.id_prova_upload || '')
    if (!docId) continue
    if (!provReqMapByDoc.has(docId)) provReqMapByDoc.set(docId, new Map())
    const nome = String(r.disciplina_nome || discById.get(String(r.id_disciplina)) || '').trim()
    provReqMapByDoc.get(docId)!.set(String(r.id), {
      id: r.id_disciplina ? String(r.id_disciplina) : undefined,
      nome,
    })
  }

  const docs: DocCatalogMeta[] = []
  const seriesSet = new Set<string>()
  const discDisplayByCanonical = new Map<string, { nome: string; cor: string }>()

  for (const d of rawDiscs || []) {
    const nome = String(d?.nome || '').trim()
    const cKey = canonicalDisciplineKey(nome)
    if (cKey && !discDisplayByCanonical.has(cKey)) {
      discDisplayByCanonical.set(cKey, { nome, cor: d.cor || '#6366f1' })
    }
  }

  const pushDocs = (
    rows: any[],
    source: 'simulados_upload' | 'provas_upload',
    sourceLabel: string,
    reqMapByDoc: Map<string, Map<string, { id?: string; nome: string }>>
  ) => {
    for (const row of rows || []) {
      const qCount = Number(row.questoes_count || 0)
      if (qCount <= 0) continue
      const series = Array.isArray(row.series) ? row.series.map(String).filter(Boolean) : []
      for (const s of series) seriesSet.add(s)
      const reqMap = reqMapByDoc.get(String(row.id))
      const discNames = new Set<string>()
      const discIds = new Set<string>()
      if (reqMap) {
        for (const info of reqMap.values()) {
          if (info.nome) {
            discNames.add(info.nome)
            const cKey = canonicalDisciplineKey(info.nome)
            if (cKey && !discDisplayByCanonical.has(cKey)) {
              discDisplayByCanonical.set(cKey, { nome: info.nome, cor: '#22d3ee' })
            }
          }
          if (info.id) discIds.add(info.id)
        }
      }
      const excluded = Array.isArray(row.config_estudio?.questoes_excluidas)
        ? row.config_estudio.questoes_excluidas.map(String)
        : []

      docs.push({
        id: String(row.id),
        source,
        sourceLabel,
        titulo: String(row.titulo || sourceLabel).trim(),
        series,
        status: String(row.status || ''),
        questoes_count: qCount,
        id_bimestre: row.id_bimestre,
        created_at: row.created_at,
        disciplinas: Array.from(discNames),
        disciplinaIds: Array.from(discIds),
        excludedKeys: excluded,
      })
    }
  }

  pushDocs(simMeta || [], 'simulados_upload', 'Simulado', simReqMapByDoc)
  pushDocs(provMeta || [], 'provas_upload', 'Prova Bimestral', provReqMapByDoc)

  const disciplinas = Array.from(discDisplayByCanonical.entries())
    .map(([key, val]) => ({ id: val.nome, key, nome: val.nome, cor: val.cor }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))

  const seriesList = Array.from(seriesSet).sort((a, b) => VALID_SERIES_ORDER(a) - VALID_SERIES_ORDER(b))

  return {
    disciplinas,
    discById,
    turmas: sortAndNormalizeTurmasByAnoLetivo(turmas || []),
    bankTotal: bankCount ?? 0,
    documents: docs,
    seriesList,
    simReqMapByDoc,
    provReqMapByDoc,
    importedExternalIds,
    importedTexts,
    importedIdsWithImages,
    importedTextsWithImages,
  }
}

async function scanNormalizedQuestions(params: {
  sb: any
  meta: Awaited<ReturnType<typeof fetchCatalogMetadata>>
  source?: string
  docId?: string
  disciplina?: string
  serie?: string
  search?: string
  hideImages?: boolean
  offset?: number
  limit?: number
}) {
  const {
    sb,
    meta,
    source = 'all',
    docId = '',
    disciplina = '',
    serie = '',
    search = '',
    hideImages = false,
    offset = 0,
    limit = 60,
  } = params

  // Caso especial: disciplina passada como UUID de simulados_disciplinas
  const resolvedDisciplina = meta.discById.get(disciplina) || disciplina
  const searchKey = normalizeTextKey(search)

  // Filtra documentos candidatos antes de baixar qualquer questoes_json
  let candidateDocs = meta.documents.filter(d => {
    if (docId && d.id !== docId) return false
    if (source !== 'all' && source !== 'provas_questoes' && source !== 'provas_online_questoes' && d.source !== source) {
      return false
    }
    if (serie && !d.series.some(s => normalizeTextKey(s) === normalizeTextKey(serie))) {
      return false
    }
    return true
  })

  // Prioriza documentos cujo título ou requisições casam com a disciplina filtrada; só cai em docs sem requisições mapeadas
  if (resolvedDisciplina && !docId) {
    const exactMatchDocs: DocCatalogMeta[] = []
    const unmappedDocs: DocCatalogMeta[] = []
    for (const d of candidateDocs) {
      const hasDiscInReqs =
        d.disciplinas.some(dn => doesDisciplineMatchFilter(resolvedDisciplina, dn, d.disciplinaIds)) ||
        doesDisciplineMatchFilter(resolvedDisciplina, d.titulo, d.disciplinaIds)

      if (hasDiscInReqs) {
        exactMatchDocs.push(d)
      } else if (d.disciplinas.length === 0) {
        unmappedDocs.push(d)
      }
    }
    candidateDocs = [...exactMatchDocs, ...unmappedDocs]
  }

  const targetNeed = offset + limit + 1 // +1 para saber se há mais páginas
  const collected: Array<NormalizedImportedQuestion & { alreadyImported: boolean }> = []
  const seenTexts = new Set<string>()

  const pushIfMatches = (norm: NormalizedImportedQuestion | null) => {
    if (!norm) return
    if (resolvedDisciplina && !doesDisciplineMatchFilter(resolvedDisciplina, norm.disciplina, [norm.disciplinaId])) {
      return
    }
    if (hideImages && norm.hasImage) return
    if (searchKey) {
      const haystack = normalizeTextKey(`${norm.questionText} ${norm.disciplina} ${norm.docTitle} ${norm.seriesLabel}`)
      if (!haystack.includes(searchKey)) return
    }
    const dedupeKey = `${norm.questionText}::${norm.questionImages[0] || ''}`
    if (seenTexts.has(dedupeKey)) return
    seenTexts.add(dedupeKey)

    const hasMatchedEntry =
      meta.importedExternalIds.has(norm.externalId) || meta.importedTexts.has(norm.questionText)
    const hasMatchedImages =
      meta.importedIdsWithImages.has(norm.externalId) ||
      meta.importedTextsWithImages.has(norm.questionText)
    const alreadyImported = hasMatchedEntry && (!norm.hasImage || hasMatchedImages)

    collected.push({ ...norm, alreadyImported })
  }

  // 1) Fontes estruturadas menores (Provas Online e Provas Questões) quando aplicável
  if (!docId && (source === 'all' || source === 'provas_online_questoes' || source === 'provas_questoes')) {
    if (source === 'all' || source === 'provas_online_questoes') {
      const { data: poQs } = await sb
        .from('provas_online_questoes')
        .select('id, prova_id, tipo, enunciado, alternativas, explicacao_resposta, dificuldade, anulada')
        .eq('tipo', 'multipla_escolha')
        .eq('anulada', false)
        .limit(60)

      const provaIds = Array.from(new Set((poQs || []).map((q: any) => q.prova_id).filter(Boolean)))
      const { data: provasOnline } = provaIds.length
        ? await sb.from('provas_online').select('id, titulo, disciplina, series').in('id', provaIds)
        : { data: [] }
      const poMap = new Map<string, any>((provasOnline || []).map((p: any) => [String(p.id), p]))

      for (const q of poQs || []) {
        const pInfo = poMap.get(String(q.prova_id))
        const pSeries = Array.isArray(pInfo?.series) ? pInfo.series : []
        if (serie && !pSeries.some((s: string) => normalizeTextKey(s) === normalizeTextKey(serie))) continue
        pushIfMatches(
          extractNormalizedSimuladoQuestion(q, {
            source: 'provas_online_questoes',
            sourceLabel: 'Prova Online',
            docId: String(q.prova_id || q.id),
            docTitle: pInfo?.titulo || 'Prova Online',
            series: pSeries,
            disciplinaFallback: pInfo?.disciplina || 'Geral',
          })
        )
      }
    }

    if (source === 'all' || source === 'provas_questoes') {
      const [{ data: pqRows }, { data: simQRows }] = await Promise.all([
        sb
          .from('provas_questoes')
          .select('id, id_prova, enunciado, nivel_dificuldade, id_disciplina, simulados_disciplinas(nome), provas_alternativas(id, letra, texto, eh_correta, imagem_url)')
          .eq('tipo_questao', 'multipla_escolha')
          .limit(60),
        sb
          .from('simulados_questoes')
          .select('id, enunciado, nivel_dificuldade, id_disciplina, simulados_disciplinas(nome), simulados_alternativas(id, letra, texto, eh_correta, imagem_url)')
          .eq('tipo_questao', 'multipla_escolha')
          .limit(60),
      ])

      const simQIds = (simQRows || []).map((sq: any) => sq.id).filter(Boolean)
      const simImgsByQId = new Map<string, Array<{ src: string; posicao?: string }>>()
      if (simQIds.length > 0) {
        const { data: simImgRows } = await sb
          .from('simulados_imagens')
          .select('id_questao, url, posicao')
          .in('id_questao', simQIds)
        for (const im of simImgRows || []) {
          const qId = String(im.id_questao || '')
          if (!qId || !im.url) continue
          if (!simImgsByQId.has(qId)) simImgsByQId.set(qId, [])
          simImgsByQId.get(qId)!.push({ src: im.url, posicao: im.posicao })
        }
      }

      for (const pq of pqRows || []) {
        pushIfMatches(
          extractNormalizedSimuladoQuestion(pq, {
            source: 'provas_questoes',
            sourceLabel: 'Banco Provas',
            docId: String(pq.id_prova || pq.id),
            docTitle: 'Banco Oficial de Provas',
          })
        )
      }
      for (const sq of simQRows || []) {
        pushIfMatches(
          extractNormalizedSimuladoQuestion(
            {
              ...sq,
              imagens: simImgsByQId.get(String(sq.id)) || [],
            },
            {
              source: 'simulados_questoes',
              sourceLabel: 'Banco Simulados',
              docId: String(sq.id),
              docTitle: 'Banco Clássico de Simulados',
            }
          )
        )
      }
    }
  }

  // 2) Escaneia documentos paginados de 12 em 12 para evitar exceder payload com imagens base64
  if (source !== 'provas_questoes' && source !== 'provas_online_questoes') {
    const CHUNK = 12
    for (let i = 0; i < candidateDocs.length && collected.length < targetNeed; i += CHUNK) {
      const slice = candidateDocs.slice(i, i + CHUNK)
      const simIds = slice.filter(d => d.source === 'simulados_upload').map(d => d.id)
      const provIds = slice.filter(d => d.source === 'provas_upload').map(d => d.id)

      const [simRes, provRes] = await Promise.all([
        simIds.length
          ? sb.from('simulados_upload').select('id, questoes_json').in('id', simIds)
          : Promise.resolve({ data: [] }),
        provIds.length
          ? sb.from('provas_upload').select('id, questoes_json').in('id', provIds)
          : Promise.resolve({ data: [] }),
      ])

      const jsonById = new Map<string, any[]>()
      for (const row of simRes.data || []) jsonById.set(String(row.id), Array.isArray(row.questoes_json) ? row.questoes_json : [])
      for (const row of provRes.data || []) jsonById.set(String(row.id), Array.isArray(row.questoes_json) ? row.questoes_json : [])

      for (const docMeta of slice) {
        if (collected.length >= targetNeed) break
        const qList = jsonById.get(docMeta.id) || []
        const reqMap = docMeta.source === 'simulados_upload' ? meta.simReqMapByDoc.get(docMeta.id) : meta.provReqMapByDoc.get(docMeta.id)
        const excludedSet = new Set(docMeta.excludedKeys)
        const normalizedDocQs = extractNormalizedSimuladoQuestionsFromList(qList, {
          source: docMeta.source,
          sourceLabel: docMeta.sourceLabel,
          docId: docMeta.id,
          docTitle: docMeta.titulo,
          series: docMeta.series,
          reqDisciplinaMap: reqMap,
          excludedKeys: excludedSet,
        })

        for (const norm of normalizedDocQs) {
          if (collected.length >= targetNeed) break
          pushIfMatches(norm)
        }
      }
    }
  }

  const pageItems = collected.slice(offset, offset + limit).map(item => ({
    ...item,
    questionImages: item.questionImages
      .map((url, idx) =>
        sanitizePreviewImageForResponse({
          url,
          source: item.source,
          docId: item.docId,
          externalId: item.externalId,
          kind: 'q',
          index: idx,
        })
      )
      .filter(Boolean),
    options: item.options.map((opt, idx) => {
      if (!opt.imageUrl) return opt
      const safeOptImg = sanitizePreviewImageForResponse({
        url: opt.imageUrl,
        source: item.source,
        docId: item.docId,
        externalId: item.externalId,
        kind: 'opt',
        index: idx,
      })
      return safeOptImg ? { ...opt, imageUrl: safeOptImg } : { id: opt.id, text: opt.text, isCorrect: opt.isCorrect }
    }),
  }))
  const hasMore = collected.length > offset + limit

  return {
    items: pageItems,
    hasMore,
    nextOffset: offset + pageItems.length,
  }
}

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const source = searchParams.get('source') || 'all'
    const docId = searchParams.get('docId') || ''
    const disciplina = searchParams.get('disciplina') || searchParams.get('disciplinaId') || ''
    const serie = searchParams.get('serie') || ''
    const search = searchParams.get('search') || ''
    const hideImages = searchParams.get('hideImages') === '1'
    const offset = Math.max(0, Number(searchParams.get('offset') || 0))
    const limit = Math.min(120, Math.max(10, Number(searchParams.get('limit') || 50)))

    const sb = getAdminClient()
    const meta = await fetchCatalogMetadata(sb)
    const scanned = await scanNormalizedQuestions({
      sb,
      meta,
      source,
      docId,
      disciplina,
      serie,
      search,
      hideImages,
      offset,
      limit,
    })

    return NextResponse.json({
      disciplinas: meta.disciplinas,
      documents: meta.documents.map(d => ({
        id: d.id,
        source: d.source,
        sourceLabel: d.sourceLabel,
        titulo: d.titulo,
        series: d.series,
        questoes_count: d.questoes_count,
        disciplinas: d.disciplinas,
      })),
      seriesList: meta.seriesList,
      turmas: meta.turmas,
      bankTotal: meta.bankTotal,
      simuladosPreview: scanned.items,
      hasMore: scanned.hasMore,
      nextOffset: scanned.nextOffset,
    })
  } catch (err: any) {
    console.error('[impacto-play/questions/import-simulados GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao consultar simulados.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json()
    const {
      questions,
      questaoIds,
      source = 'all',
      docId = '',
      disciplina,
      disciplinaId,
      serie = '',
      search = '',
      hideImages = true,
      targetTheme = 'auto', // 'auto' | PlayTheme ('simulados', etc.)
      maxBatch = 60,
    } = body as {
      questions?: any[]
      questaoIds?: string[]
      source?: string
      docId?: string
      disciplina?: string
      disciplinaId?: string
      serie?: string
      search?: string
      hideImages?: boolean
      targetTheme?: 'auto' | PlayTheme
      maxBatch?: number
    }

    const sb = getAdminClient()
    let rowsToUpsert: any[] = []
    const docCache = new Map<string, NormalizedImportedQuestion[]>()
    const uploadCache = new Map<string, string>()

    if (Array.isArray(questions) && questions.length > 0) {
      // Importação explícita das questões pré-visualizadas/selecionadas na tela
      const seen = new Set<string>()
      for (const item of questions.slice(0, 100)) {
        const check = validateManualQuestionInput({
          questionText: item.questionText || item.enunciado,
          questionImages: item.questionImages || item.question_images,
          options: item.options,
          hint: item.hint,
          explanation: item.explanation,
          difficulty: item.difficulty || 'medium',
          theme: targetTheme === 'auto' ? item.suggestedTheme || 'simulados' : targetTheme,
          disciplinaNome: item.disciplina || item.disciplinaNome || 'Simulados',
          gradeMin: item.gradeMin || 1,
          gradeMax: item.gradeMax || 12,
        })
        if (!check.ok) continue
        if (seen.has(check.question.questionText)) continue
        seen.add(check.question.questionText)

        const persistedMedia = await hydrateAndPersistQuestionMedia(sb, {
          questionImages: check.question.questionImages,
          options: check.question.options,
          docCache,
          uploadCache,
        })

        rowsToUpsert.push({
          theme: check.question.theme,
          disciplina_nome: check.question.disciplinaNome,
          grade_min: check.question.gradeMin,
          grade_max: check.question.gradeMax,
          difficulty: check.question.difficulty,
          question_text: check.question.questionText,
          options: packOptionsWithQuestionImages(persistedMedia.options, persistedMedia.questionImages),
          hint: check.question.hint || 'Relembre o conteúdo trabalhado em sala.',
          explanation: check.question.explanation || 'Questão do banco oficial de Simulados.',
          tags: [item.sourceLabel, item.docTitle, item.seriesLabel].filter(Boolean),
          simulado_questao_id: String(item.externalId || item.id || '').slice(0, 200) || null,
          origin: 'simulados',
          created_by: dbUser?.id || null,
          is_active: true,
        })
      }
    } else {
      // Importação em lote usando filtros atuais + IDs selecionados opcionais
      const meta = await fetchCatalogMetadata(sb)
      const cap = Math.min(120, Math.max(10, Number(maxBatch || 60)))
      const scanned = await scanNormalizedQuestions({
        sb,
        meta,
        source,
        docId,
        disciplina: disciplina || disciplinaId || '',
        serie,
        search,
        hideImages: Boolean(hideImages),
        offset: 0,
        limit: Array.isArray(questaoIds) && questaoIds.length > 0 ? 150 : cap,
      })

      const selectedSet = Array.isArray(questaoIds) && questaoIds.length > 0 ? new Set(questaoIds.map(String)) : null
      const chosen = selectedSet
        ? scanned.items.filter(it => selectedSet.has(it.externalId))
        : scanned.items.filter(it => !it.hasMissingMedia && !it.hasUnresolvedContext).slice(0, cap)

      const seen = new Set<string>()
      for (const item of chosen) {
        if (seen.has(item.questionText)) continue
        seen.add(item.questionText)

        const persistedMedia = await hydrateAndPersistQuestionMedia(sb, {
          questionImages: item.questionImages,
          options: item.options,
          docCache,
          uploadCache,
        })

        rowsToUpsert.push({
          theme: targetTheme === 'auto' ? item.suggestedTheme : targetTheme,
          disciplina_nome: item.disciplina,
          grade_min: item.gradeMin,
          grade_max: item.gradeMax,
          difficulty: item.difficulty,
          question_text: item.questionText,
          options: packOptionsWithQuestionImages(persistedMedia.options, persistedMedia.questionImages),
          hint: item.hint,
          explanation: item.explanation,
          tags: [item.sourceLabel, item.docTitle, item.seriesLabel].filter(Boolean),
          simulado_questao_id: item.externalId.slice(0, 200),
          origin: 'simulados',
          created_by: dbUser?.id || null,
          is_active: true,
        })
      }
    }

    if (rowsToUpsert.length === 0) {
      return NextResponse.json(
        { error: 'Nenhuma questão objetiva elegível encontrada para importar com esses filtros.' },
        { status: 400 }
      )
    }

    const savedRows: Array<{
      id: string
      question_text: string
      questionImages: string[]
      options: any
      hint: string
      explanation: string
      disciplina_nome?: string
      difficulty?: string
      theme?: string
    }> = []
    const CHUNK = 40
    for (let i = 0; i < rowsToUpsert.length; i += CHUNK) {
      const slice = rowsToUpsert.slice(i, i + CHUNK)
      const { data: upserted, error: upErr } = await sb
        .from('play_question_bank')
        .upsert(slice, { onConflict: 'question_text' })
        .select('id, question_text, options, hint, explanation, disciplina_nome, difficulty, theme')

      if (upErr) throw upErr
      if (upserted) {
        for (const r of upserted) {
          const unpacked = unpackOptionsAndQuestionImages(r.options)
          savedRows.push({
            ...r,
            options: unpacked.options,
            questionImages: unpacked.questionImages,
          })
        }
      }
    }

    return NextResponse.json({
      success: true,
      imported: savedRows.length,
      importedQuestionIds: savedRows.map(r => r.id),
      importedQuestions: savedRows,
    })
  } catch (err: any) {
    console.error('[impacto-play/questions/import-simulados POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao importar questões.' }, { status: 500 })
  }
}
