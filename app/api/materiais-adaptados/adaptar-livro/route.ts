import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  PaginaLivroInput,
  adaptarPaginasLivroComIA,
} from '@/lib/materiais-adaptados/adaptarLivroService'
import { PRIMARY_TEXT_MODEL, estimateGeminiCostUsd } from '@/lib/materiais-adaptados/aiService'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || '')
  if (!m) return null
  return { mimeType: m[1], base64: m[2] }
}

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  const supabaseAdmin = getAdminClient()
  const start = Date.now()

  try {
    const contentType = request.headers.get('content-type') || ''
    let body: any = {}
    const paginasLivro: PaginaLivroInput[] = []
    const previewsOriginais: Array<{ nome: string; dataUrl: string }> = []

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData()
      const metaRaw = formData.get('meta') as string | null
      body = metaRaw ? JSON.parse(metaRaw) : {}
      const files = formData.getAll('files') as File[]

      for (const file of files.slice(0, 10)) {
        if (!file || !file.type.startsWith('image/')) continue
        if (file.size > 10 * 1024 * 1024) {
          return NextResponse.json({ error: `A imagem "${file.name}" excede o limite de 10 MB.` }, { status: 413 })
        }
        const buf = Buffer.from(await file.arrayBuffer())
        const b64 = buf.toString('base64')
        paginasLivro.push({
          nome: file.name,
          base64: b64,
          mimeType: file.type,
        })
        previewsOriginais.push({
          nome: file.name,
          dataUrl: `data:${file.type};base64,${b64}`,
        })
      }
    } else {
      body = await request.json()
      const rawPages: Array<{ nome?: string; dataUrl: string }> = Array.isArray(body.paginas)
        ? body.paginas
        : []
      for (const p of rawPages.slice(0, 10)) {
        const parsed = parseDataUrl(p.dataUrl)
        if (!parsed) continue
        paginasLivro.push({
          nome: p.nome || `Página ${paginasLivro.length + 1}`,
          base64: parsed.base64,
          mimeType: parsed.mimeType,
        })
        previewsOriginais.push({
          nome: p.nome || `Página ${previewsOriginais.length + 1}`,
          dataUrl: p.dataUrl,
        })
      }
    }

    if (paginasLivro.length === 0) {
      return NextResponse.json(
        { error: 'Envie pelo menos uma foto (JPG, PNG ou WebP) de página do livro.' },
        { status: 400 }
      )
    }

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 55000)
    request.signal?.addEventListener('abort', () => controller.abort())

    let result
    try {
      result = await adaptarPaginasLivroComIA({
        paginasLivro,
        opcoes: body.opcoes,
        disciplina: body.disciplina,
        serie: body.serie,
        segmento: body.segmento,
        nivelAdaptacao: body.nivelAdaptacao || 'nivel_2_moderado',
        perfilPedagogico: body.perfilPedagogico || null,
        observacoesProfessor: body.observacoesProfessor || '',
        configVisual: body.configVisual,
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timeoutId)
    }

    const conteudoOriginal = {
      origemTipo: 'fotos_livro',
      quantidadePaginas: previewsOriginais.length,
      paginasFotos: previewsOriginais.map((p, idx) => ({
        numero: idx + 1,
        nome: p.nome,
        dataUrl: p.dataUrl,
      })),
    }

    const { data: created, error: createErr } = await supabaseAdmin
      .from('materiais_adaptados')
      .insert({
        titulo: result.conteudoEstruturado.titulo,
        subtitulo: result.conteudoEstruturado.subtitulo || '',
        ano_letivo: String(body.anoLetivo || new Date().getFullYear()),
        segmento: String(body.segmento || ''),
        serie: String(body.serie || result.serieDetectada || ''),
        turma: String(body.turma || ''),
        disciplina: String(body.disciplina || result.disciplinaDetectada || 'Geral'),
        bimestre: String(body.bimestre || ''),
        conteudo: String(result.conteudoDetectado || result.conteudoEstruturado.titulo),
        tipo_material: body.tipoMaterial || 'apostila_completa',
        tipos_questoes_combinados: body.opcoes?.formatosPreferidos || [],
        nivel_adaptacao: body.nivelAdaptacao || 'nivel_2_moderado',
        status: 'rascunho',
        id_aluno: body.idAluno || null,
        aluno_nome_cache: body.alunoNome || null,
        id_professor: dbUser.id,
        professor_nome: dbUser.nome || 'Professor(a)',
        config_visual: body.configVisual,
        conteudo_estruturado: result.conteudoEstruturado,
        origem_tipo: 'upload_imagem',
        conteudo_original: conteudoOriginal,
        versao_atual: 1,
      })
      .select()
      .single()

    if (createErr || !created) {
      throw new Error(createErr?.message || 'Erro ao salvar material adaptado.')
    }

    await Promise.all([
      supabaseAdmin.from('materiais_adaptados_gabaritos').upsert({
        id_material: created.id,
        respostas_completas: result.gabarito.respostasCompletas,
        objetivos_por_atividade: result.gabarito.objetivosPorAtividade,
        habilidades_trabalhadas: result.gabarito.habilidadesTrabalhadas,
        orientacoes_aplicacao: result.gabarito.orientacoesAplicacao,
        sugestoes_mediacao: result.gabarito.sugestoesMediacao,
        criterios_avaliacao: result.gabarito.criteriosAvaliacao,
        recursos_complementares: result.gabarito.recursosComplementares,
        acompanhamento_evolucao: result.gabarito.acompanhamentoEvolucao,
      }),
      supabaseAdmin.from('materiais_adaptados_versoes').insert({
        id_material: created.id,
        versao: 1,
        snapshot: {
          config_visual: created.config_visual,
          conteudo_estruturado: created.conteudo_estruturado,
        },
        resumo_alteracao: `Adaptação de ${paginasLivro.length} página(s) do livro`,
        alterado_por: dbUser.id,
        alterado_por_nome: dbUser.nome || '',
      }),
      supabaseAdmin.from('materiais_adaptados_ia_logs').insert({
        id_material: created.id,
        usuario_id: dbUser.id,
        usuario_nome: dbUser.nome || '',
        acao: 'adaptar_livro_fotos',
        modelo: PRIMARY_TEXT_MODEL,
        tokens_entrada: result.tokensEntrada,
        tokens_saida: result.tokensSaida,
        custo_estimado_usd: estimateGeminiCostUsd(result.tokensEntrada, result.tokensSaida),
        duracao_ms: result.duracaoMs,
        status: 'sucesso',
      }),
    ])

    return NextResponse.json({
      data: {
        ...created,
        gabarito: result.gabarito,
      },
    })
  } catch (err: any) {
    const isAborted = err?.name === 'AbortError' || String(err?.message || '').includes('cancelada')
    await supabaseAdmin.from('materiais_adaptados_ia_logs').insert({
      usuario_id: dbUser.id,
      usuario_nome: dbUser.nome || '',
      acao: 'adaptar_livro_fotos',
      modelo: PRIMARY_TEXT_MODEL,
      duracao_ms: Date.now() - start,
      status: isAborted ? 'cancelado' : 'erro',
      erro_mensagem: err?.message || 'Erro na adaptação do livro',
    })

    return NextResponse.json(
      { error: err?.message || 'Erro ao adaptar páginas do livro.' },
      { status: isAborted ? 499 : 500 }
    )
  }
}
