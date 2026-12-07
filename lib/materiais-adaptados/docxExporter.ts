import PizZip from 'pizzip'
import {
  ConfigVisualMaterial,
  ConteudoEstruturadoMaterial,
  GabaritoOrientacoes,
} from '@/types/materiais-adaptados'

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function mmToTwips(mm: number): number {
  return Math.round(mm * 56.6929)
}

function applyTextStyle(text: string, config: ConfigVisualMaterial): string {
  if (config.estiloLetra === 'maiuscula' || config.estiloLetra === 'bastao') {
    return text.toUpperCase()
  }
  if (config.estiloLetra === 'minuscula') {
    return text.toLowerCase()
  }
  return text
}

interface MediaEntry {
  rId: string
  filename: string
  ext: string
  mime: string
  buffer: Buffer
  widthEmu: number
  heightEmu: number
}

function parseDataUrl(dataUrl: string): { mime: string; ext: string; buffer: Buffer } | null {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || '')
  if (!match) return null
  const mime = match[1].toLowerCase()
  const ext = mime.includes('png')
    ? 'png'
    : mime.includes('jpeg') || mime.includes('jpg')
      ? 'jpg'
      : mime.includes('svg')
        ? 'svg'
        : 'png'
  return { mime, ext, buffer: Buffer.from(match[2], 'base64') }
}

function makeParagraph(
  text: string,
  opts: {
    fontHalfPts: number
    fontFamily: string
    bold?: boolean
    italic?: boolean
    color?: string
    spaceAfterTwips?: number
    lineSpacing240?: number
    align?: 'left' | 'center' | 'right'
    borderBottom?: boolean
    pageBreakBefore?: boolean
  }
): string {
  const jc = opts.align ? `<w:jc w:val="${opts.align}"/>` : ''
  const pb = opts.pageBreakBefore ? '<w:pageBreakBefore/>' : ''
  const bdr = opts.borderBottom
    ? '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="CBD5E1"/></w:pBdr>'
    : ''
  const spacing = `<w:spacing w:after="${opts.spaceAfterTwips ?? 120}" w:line="${opts.lineSpacing240 ?? 300}" w:lineRule="auto"/>`
  const rPr = `<w:rPr>
    <w:rFonts w:ascii="${escapeXml(opts.fontFamily)}" w:hAnsi="${escapeXml(opts.fontFamily)}"/>
    ${opts.bold ? '<w:b/>' : ''}
    ${opts.italic ? '<w:i/>' : ''}
    ${opts.color ? `<w:color w:val="${opts.color}"/>` : ''}
    <w:sz w:val="${opts.fontHalfPts}"/>
    <w:szCs w:val="${opts.fontHalfPts}"/>
  </w:rPr>`

  return `<w:p>
    <w:pPr>${pb}${bdr}${spacing}${jc}</w:pPr>
    <w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>
  </w:p>`
}

function makeImageParagraph(media: MediaEntry): string {
  return `<w:p>
    <w:pPr><w:jc w:val="center"/><w:spacing w:before="80" w:after="120"/></w:pPr>
    <w:r>
      <w:drawing>
        <wp:inline distT="0" distB="0" distL="0" distR="0"
          xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
          <wp:extent cx="${media.widthEmu}" cy="${media.heightEmu}"/>
          <wp:docPr id="${Math.floor(Math.random() * 100000) + 1}" name="${escapeXml(media.filename)}"/>
          <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
            <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:nvPicPr>
                  <pic:cNvPr id="0" name="${escapeXml(media.filename)}"/>
                  <pic:cNvPicPr/>
                </pic:nvPicPr>
                <pic:blipFill>
                  <a:blip r:embed="${media.rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>
                  <a:stretch><a:fillRect/></a:stretch>
                </pic:blipFill>
                <pic:spPr>
                  <a:xfrm><a:off x="0" y="0"/><a:ext cx="${media.widthEmu}" cy="${media.heightEmu}"/></a:xfrm>
                  <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                </pic:spPr>
              </pic:pic>
            </a:graphicData>
          </a:graphic>
        </wp:inline>
      </w:drawing>
    </w:r>
  </w:p>`
}

export function buildEditableDocxBuffer(params: {
  titulo: string
  subtitulo?: string
  disciplina: string
  serie: string
  turma?: string
  alunoNome?: string | null
  conteudo: ConteudoEstruturadoMaterial
  configVisual: ConfigVisualMaterial
  gabarito?: GabaritoOrientacoes | null
  versaoDestino: 'aluno' | 'professor'
}): Buffer {
  const zip = new PizZip()
  const cfg = params.configVisual
  const fontFamily = (cfg.familiaTipografica || 'Arial').split(',')[0].replace(/["']/g, '').trim()
  const baseHalfPts = Math.min(96, Math.max(20, Math.round((cfg.tamanhoFontePt || 14) * 2)))
  const titleHalfPts = Math.min(96, baseHalfPts + 8)
  const line240 = Math.round((cfg.espacamentoLinhas || 1.5) * 240)
  const qSpace = Math.round((cfg.espacamentoQuestoesPx || 18) * 15)

  const mediaEntries: MediaEntry[] = []
  let rIdCounter = 10

  const bodyParts: string[] = []

  // Cabeçalho institucional
  if (cfg.cabecalhoInstitucional) {
    bodyParts.push(
      makeParagraph('COLÉGIO IMPACTO — MATERIAL PEDAGÓGICO ADAPTADO', {
        fontHalfPts: Math.max(20, baseHalfPts - 4),
        fontFamily,
        bold: true,
        color: '1E3A8A',
        spaceAfterTwips: 60,
        align: 'center',
      })
    )
    bodyParts.push(
      makeParagraph(
        `${params.disciplina}  •  ${params.serie}${params.turma ? ` (${params.turma})` : ''}${
          params.versaoDestino === 'professor' ? '  •  VERSÃO DO PROFESSOR' : ''
        }`,
        {
          fontHalfPts: Math.max(18, baseHalfPts - 6),
          fontFamily,
          color: '475569',
          spaceAfterTwips: 140,
          align: 'center',
          borderBottom: true,
        }
      )
    )
  }

  // Capa personalizada opcional
  if (cfg.capaPersonalizada) {
    bodyParts.push(
      makeParagraph(applyTextStyle(params.titulo, cfg), {
        fontHalfPts: titleHalfPts + 8,
        fontFamily,
        bold: true,
        color: '0F172A',
        spaceAfterTwips: 200,
        align: 'center',
      })
    )
    if (params.subtitulo) {
      bodyParts.push(
        makeParagraph(applyTextStyle(params.subtitulo, cfg), {
          fontHalfPts: baseHalfPts + 2,
          fontFamily,
          color: '475569',
          spaceAfterTwips: 320,
          align: 'center',
        })
      )
    }
    if (params.alunoNome && params.versaoDestino === 'aluno') {
      bodyParts.push(
        makeParagraph(`Estudante: ${params.alunoNome}`, {
          fontHalfPts: baseHalfPts,
          fontFamily,
          bold: true,
          spaceAfterTwips: 160,
          align: 'center',
        })
      )
    } else {
      bodyParts.push(
        makeParagraph('Nome: ___________________________________________________   Data: ____/____/______', {
          fontHalfPts: baseHalfPts,
          fontFamily,
          spaceAfterTwips: 180,
        })
      )
    }
  } else {
    bodyParts.push(
      makeParagraph(applyTextStyle(params.titulo, cfg), {
        fontHalfPts: titleHalfPts,
        fontFamily,
        bold: true,
        color: '0F172A',
        spaceAfterTwips: 100,
        align: 'center',
      })
    )
    bodyParts.push(
      makeParagraph(
        `Nome: ${params.alunoNome ? params.alunoNome : '_________________________________________'}    Data: ____/____/______`,
        {
          fontHalfPts: Math.max(20, baseHalfPts - 2),
          fontFamily,
          spaceAfterTwips: 200,
        }
      )
    )
  }

  if (params.conteudo.instrucoesGerais) {
    bodyParts.push(
      makeParagraph(applyTextStyle(params.conteudo.instrucoesGerais, cfg), {
        fontHalfPts: baseHalfPts,
        fontFamily,
        italic: true,
        color: '334155',
        spaceAfterTwips: 180,
        lineSpacing240: line240,
      })
    )
  }

  // Questões e Blocos Explicativos
  let qCounter = 0
  params.conteudo.questoes.forEach((q, idx) => {
    const startPageBreak = idx > 0 && cfg.questoesPorPagina > 0 && idx % cfg.questoesPorPagina === 0
    const isExplicacao = q.tipoQuestao === 'explicacao'
    if (!isExplicacao) qCounter += 1

    bodyParts.push(
      makeParagraph(applyTextStyle(isExplicacao ? q.enunciado : `${qCounter}. ${q.enunciado}`, cfg), {
        fontHalfPts: baseHalfPts,
        fontFamily,
        bold: true,
        color: isExplicacao ? '1E3A8A' : '0F172A',
        spaceAfterTwips: 100,
        lineSpacing240: line240,
        pageBreakBefore: startPageBreak,
      })
    )

    if (Array.isArray(q.pontosChave) && q.pontosChave.length > 0) {
      q.pontosChave.forEach(ponto => {
        bodyParts.push(
          makeParagraph(applyTextStyle(`• ${ponto}`, cfg), {
            fontHalfPts: Math.max(20, baseHalfPts - 2),
            fontFamily,
            color: '1E293B',
            spaceAfterTwips: 60,
            lineSpacing240: line240,
          })
        )
      })
    }

    if (q.exemploResolvido) {
      bodyParts.push(
        makeParagraph(applyTextStyle(`Exemplo resolvido: ${q.exemploResolvido}`, cfg), {
          fontHalfPts: Math.max(20, baseHalfPts - 2),
          fontFamily,
          italic: true,
          color: '334155',
          spaceAfterTwips: 90,
          lineSpacing240: line240,
        })
      )
    }

    if (q.comandoCurto) {
      bodyParts.push(
        makeParagraph(applyTextStyle(q.comandoCurto, cfg), {
          fontHalfPts: baseHalfPts,
          fontFamily,
          color: '1E293B',
          spaceAfterTwips: 80,
          lineSpacing240: line240,
        })
      )
    }

    if (Array.isArray(q.etapas) && q.etapas.length > 0) {
      q.etapas.forEach((etapa, eIdx) => {
        bodyParts.push(
          makeParagraph(applyTextStyle(`Passo ${eIdx + 1}: ${etapa}`, cfg), {
            fontHalfPts: Math.max(20, baseHalfPts - 2),
            fontFamily,
            color: '334155',
            spaceAfterTwips: 60,
            lineSpacing240: line240,
          })
        )
      })
    }

    // Figuras incorporadas
    if (Array.isArray(q.figuras)) {
      for (const fig of q.figuras) {
        const parsed = fig.dataUrl ? parseDataUrl(fig.dataUrl) : null
        if (parsed && parsed.ext !== 'svg') {
          const rId = `rId${rIdCounter++}`
          const filename = `image_${mediaEntries.length + 1}.${parsed.ext}`
          const media: MediaEntry = {
            rId,
            filename,
            ext: parsed.ext,
            mime: parsed.mime,
            buffer: parsed.buffer,
            widthEmu: Math.round((fig.larguraPx || 240) * 9525),
            heightEmu: Math.round((fig.alturaPx || 160) * 9525),
          }
          mediaEntries.push(media)
          bodyParts.push(makeImageParagraph(media))
        } else {
          bodyParts.push(
            makeParagraph(`[Figura pedagógica: ${fig.altText}]`, {
              fontHalfPts: Math.max(18, baseHalfPts - 4),
              fontFamily,
              italic: true,
              color: '64748B',
              spaceAfterTwips: 100,
              align: 'center',
            })
          )
        }
      }
    }

    // Alternativas
    if (Array.isArray(q.alternativas) && q.alternativas.length > 0) {
      q.alternativas.forEach(alt => {
        bodyParts.push(
          makeParagraph(applyTextStyle(`(  ) ${alt.letra}) ${alt.texto}`, cfg), {
            fontHalfPts: baseHalfPts,
            fontFamily,
            spaceAfterTwips: 80,
            lineSpacing240: line240,
          })
        )
      })
    }

    // Colunas para ligar
    if (Array.isArray(q.colunasLigar) && q.colunasLigar.length > 0) {
      q.colunasLigar.forEach(par => {
        bodyParts.push(
          makeParagraph(applyTextStyle(`${par.esquerda}        (   )   ${par.direita}`, cfg), {
            fontHalfPts: baseHalfPts,
            fontFamily,
            spaceAfterTwips: 90,
            lineSpacing240: line240,
          })
        )
      })
    }

    // Espaço para resposta
    if (!isExplicacao && q.espacoResposta?.tipo !== 'sem_espaco' && (!q.alternativas || q.alternativas.length === 0)) {
      const linhas = Math.max(1, q.espacoResposta?.linhas || 3)
      for (let l = 0; l < linhas; l++) {
        bodyParts.push(
          makeParagraph('________________________________________________________________________', {
            fontHalfPts: baseHalfPts,
            fontFamily,
            color: '94A3B8',
            spaceAfterTwips: l === linhas - 1 ? qSpace : 100,
          })
        )
      }
    } else {
      bodyParts.push(
        makeParagraph('', {
          fontHalfPts: baseHalfPts,
          fontFamily,
          spaceAfterTwips: qSpace,
        })
      )
    }
  })

  // Versão do Professor: Gabarito e Orientações Pedagógicas
  if (params.versaoDestino === 'professor' && params.gabarito) {
    bodyParts.push(
      makeParagraph('GABARITO E ORIENTAÇÕES PEDAGÓGICAS (USO EXCLUSIVO DO PROFESSOR)', {
        fontHalfPts: titleHalfPts,
        fontFamily,
        bold: true,
        color: '1E3A8A',
        spaceAfterTwips: 160,
        pageBreakBefore: true,
        borderBottom: true,
      })
    )

    params.gabarito.respostasCompletas.forEach(r => {
      bodyParts.push(
        makeParagraph(`Questão ${r.numeroQuestao}: ${r.respostaCorreta}`, {
          fontHalfPts: 24,
          fontFamily,
          bold: true,
          spaceAfterTwips: 60,
        })
      )
      if (r.explicacao && r.explicacao !== r.respostaCorreta) {
        bodyParts.push(
          makeParagraph(`Mediação/Explicação: ${r.explicacao}`, {
            fontHalfPts: 22,
            fontFamily,
            color: '334155',
            spaceAfterTwips: 100,
          })
        )
      }
    })

    const sections: Array<[string, string]> = [
      ['Orientações para Aplicação', params.gabarito.orientacoesAplicacao],
      ['Sugestões de Mediação', params.gabarito.sugestoesMediacao],
      ['Critérios de Avaliação', params.gabarito.criteriosAvaliacao],
      ['Recursos Complementares', params.gabarito.recursosComplementares],
      ['Acompanhamento da Evolução', params.gabarito.acompanhamentoEvolucao],
    ]
    sections.forEach(([label, content]) => {
      if (!content) return
      bodyParts.push(
        makeParagraph(label, {
          fontHalfPts: 24,
          fontFamily,
          bold: true,
          color: '0F172A',
          spaceAfterTwips: 60,
        })
      )
      bodyParts.push(
        makeParagraph(content, {
          fontHalfPts: 22,
          fontFamily,
          color: '334155',
          spaceAfterTwips: 120,
        })
      )
    })
  }

  const isLandscape = cfg.orientacao === 'paisagem'
  const pgW = isLandscape ? 16838 : 11906
  const pgH = isLandscape ? 11906 : 16838
  const mTop = mmToTwips(cfg.margemSuperiorMm || 15)
  const mBottom = mmToTwips(cfg.margemInferiorMm || 15)
  const mLeft = mmToTwips(cfg.margemEsquerdaMm || 15)
  const mRight = mmToTwips(cfg.margemDireitaMm || 15)

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:body>
    ${bodyParts.join('\n')}
    <w:sectPr>
      <w:pgSz w:w="${pgW}" w:h="${pgH}" ${isLandscape ? 'w:orient="landscape"' : ''}/>
      <w:pgMar w:top="${mTop}" w:right="${mRight}" w:bottom="${mBottom}" w:left="${mLeft}" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`

  const relsEntries = mediaEntries
    .map(
      m =>
        `<Relationship Id="${m.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.filename}"/>`
    )
    .join('\n')

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${relsEntries}
</Relationships>`

  const extraContentTypes = Array.from(new Set(mediaEntries.map(m => `${m.ext}:${m.mime}`)))
    .map(entry => {
      const [ext, mime] = entry.split(':')
      return `<Default Extension="${ext}" ContentType="${mime}"/>`
    })
    .join('\n')

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${extraContentTypes}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`

  zip.file('[Content_Types].xml', contentTypesXml)
  zip.file('_rels/.rels', rootRelsXml)
  zip.file('word/document.xml', documentXml)
  zip.file('word/_rels/document.xml.rels', docRelsXml)

  for (const media of mediaEntries) {
    zip.file(`word/media/${media.filename}`, media.buffer)
  }

  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' })
}
