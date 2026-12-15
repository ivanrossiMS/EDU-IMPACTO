import PDFParser from 'pdf2json'

export interface DisciplinaExtraida {
  nome: string
  avm: string
  avb: string
  simulado: string
  pntBonu: string
  mediaF: string
  rec: string
  mediaG: string
}

export interface AlunoBoletimExtraido {
  codigo: string
  nomeArquivo: string
  bimestre: string
  ano: number
  resultado?: string
  disciplinas: DisciplinaExtraida[]
}

export interface DisciplinaMediaAnualExtraida {
  nome: string
  bim1: string
  bim2: string
  ms1: string
  rs1: string
  mf1: string
  bim3: string
  bim4: string
  ms2: string
  rf2: string
  mf2: string
  mediaAnual?: string
  mediaFinal: string
}

export interface AlunoMediaAnualExtraido {
  codigo: string
  nomeArquivo: string
  tipo: 'media_anual'
  bimestre: 'Média Anual'
  ano: number
  resultado?: string
  disciplinas: DisciplinaMediaAnualExtraida[]
}

type AnnualFieldKey = keyof Omit<DisciplinaMediaAnualExtraida, 'nome'>

interface AnnualColumnDef {
  key: AnnualFieldKey | 'ignore'
  x: number
  endX: number
  centerX: number
  str: string
}

interface RawTextItem {
  x: number
  y: number
  w: number
  str: string
}

interface MergedToken {
  x: number
  endX: number
  str: string
}

interface ColumnDef {
  key: keyof Omit<DisciplinaExtraida, 'nome'> | 'ignore'
  x: number
  endX: number
  str: string
}

/**
 * Agrupa fragmentos de texto na mesma linha horizontal (mesmo Y) que pertencem
 * à mesma palavra/frase ou célula, preservando a separação entre colunas da tabela.
 */
function mergeRowTokens(items: RawTextItem[], maxGap = 0.45): MergedToken[] {
  const clusters: { x: number; lastX: number; lastW: number; endX: number; str: string }[] = []

  for (const it of items) {
    if (clusters.length === 0) {
      clusters.push({
        x: it.x,
        lastX: it.x,
        lastW: it.w || 0,
        endX: it.x + (it.w || 0) / 21.6,
        str: it.str
      })
    } else {
      const prev = clusters[clusters.length - 1]
      const prevEndX = prev.lastX + (prev.lastW ? prev.lastW / 21.6 : 0.25)
      const gap = it.x - prevEndX

      if (gap < maxGap) {
        const needSpace = gap > 0.12 && !prev.str.endsWith(' ') && !it.str.startsWith(' ')
        prev.str += (needSpace ? ' ' : '') + it.str
        prev.lastX = it.x
        prev.lastW = it.w || 0
        prev.endX = it.x + (it.w || 0) / 21.6
      } else {
        clusters.push({
          x: it.x,
          lastX: it.x,
          lastW: it.w || 0,
          endX: it.x + (it.w || 0) / 21.6,
          str: it.str
        })
      }
    }
  }

  return clusters
    .map(c => ({
      x: Number(c.x.toFixed(2)),
      endX: Number(c.endX.toFixed(2)),
      str: c.str.replace(/\s+/g, ' ').trim()
    }))
    .filter(c => c.str.length > 0)
}

function extractResultadoFromText(fullText: string): string | null {
  const match = fullText.match(/(?:^|\s)Resultado(?:\s+Final)?\s*:\s*(.+)$/i)
  if (!match) return null
  const val = match[1]
    .replace(/\s+P[aá]gina\s+\d+(?:\s*(?:de|\/)\s*\d+)?$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!val || /^[-—.*]+$/.test(val)) return null
  return val
}

function mapHeaderKey(str: string): keyof Omit<DisciplinaExtraida, 'nome'> | null {
  const s = str.toLowerCase().replace(/\s+/g, '')
  if (/^(av\.?mens|avm)$/.test(s)) return 'avm'
  if (/^(av\.?bim|avb)$/.test(s)) return 'avb'
  if (/^simulado$/.test(s)) return 'simulado'
  if (/^(pnt\.?b[oô]nu.*|b[oô]nus)$/.test(s)) return 'pntBonu'
  if (/^(med\.?final|mediaf)$/.test(s)) return 'mediaF'
  if (/^(rec|recbim|recupera.*)$/.test(s)) return 'rec'
  if (/^(m[eé]d\.?geral|mediag)$/.test(s)) return 'mediaG'
  return null
}

function parseBoletimPdfData(pdfData: any): AlunoBoletimExtraido[] {
  const alunos: AlunoBoletimExtraido[] = []
  let currentBimestre = '1º Bimestre'
  let currentAno = new Date().getFullYear()
  let currentStudent: AlunoBoletimExtraido | null = null
  let currentColumns: ColumnDef[] | null = null
  let isAnnualLayout = false
  let lastDiscY = -999

  for (let p = 0; p < (pdfData?.Pages || []).length; p++) {
    const rawItems: RawTextItem[] = (pdfData.Pages[p].Texts || []).map((t: any) => {
      let rawStr = ''
      for (const r of t.R || []) {
        try {
          rawStr += decodeURIComponent(r.T)
        } catch {
          rawStr += r.T
        }
      }
      // Corrige quirk do pdf2json que adiciona espaços em ' C ' ou ' G ' isolados e normaliza ligaduras (ﬁ -> fi)
      rawStr = rawStr
        .replace(/^ ([A-Za-zÀ-ÿ]) $/, '$1')
        .replace(/[\uFB00-\uFB06]/g, m => m.normalize('NFKC'))

      return { x: t.x, y: t.y, w: t.w, str: rawStr }
    })

    const rows: { y: number; items: RawTextItem[] }[] = []
    for (const item of rawItems) {
      let row = rows.find(r => Math.abs(r.y - item.y) < 0.18)
      if (!row) {
        row = { y: item.y, items: [] }
        rows.push(row)
      }
      row.items.push(item)
    }
    rows.sort((a, b) => a.y - b.y)

    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x)
      const tokens = mergeRowTokens(r.items, 0.45)
      if (tokens.length === 0) continue

      const fullText = tokens.map(t => t.str).join(' ')

      // Extrai Bimestre e Ano se presentes na linha
      const bimMatch = fullText.match(/Bimestre:\s*(\d+)/i)
      if (bimMatch) {
        currentBimestre = `${bimMatch[1]}º Bimestre`
        if (currentStudent && currentStudent.disciplinas.length === 0) {
          currentStudent.bimestre = currentBimestre
        }
      }
      const anoMatch = fullText.match(/Ano(?:\s+Letivo)?:\s*(\d{4})/i)
      if (anoMatch) {
        currentAno = parseInt(anoMatch[1], 10)
        if (currentStudent && currentStudent.disciplinas.length === 0) {
          currentStudent.ano = currentAno
        }
      }

      // Cabeçalho de Aluno (Layout 1: "Código: 5158 - Aluno(a): Nome")
      const codMatch = fullText.match(/C[oó]digo:\s*(\d+)/i)
      const alunoMatch = fullText.match(/Aluno(?:\(a\))?:\s*([^\n\r]+?)(?:\s+Ano Letivo:|\s+Bimestre:|$)/i)
      if (codMatch && alunoMatch) {
        currentStudent = {
          codigo: codMatch[1].trim(),
          nomeArquivo: alunoMatch[1].trim(),
          bimestre: currentBimestre,
          ano: currentAno,
          disciplinas: []
        }
        alunos.push(currentStudent)
        currentColumns = null
        isAnnualLayout = false
        lastDiscY = -999
        continue
      }

      // Cabeçalho de Aluno (Layout 2 variante: "Aluno: 5164 - Isaque Gomes Peralta")
      const alunoCodMatch = fullText.match(/Aluno(?:\(a\))?:\s*(\d+)\s*-\s*([^\n\r]+?)(?:\s+Ano Letivo:|\s+Bimestre:|$)/i)
      if (alunoCodMatch) {
        currentStudent = {
          codigo: alunoCodMatch[1].trim(),
          nomeArquivo: alunoCodMatch[2].trim(),
          bimestre: currentBimestre,
          ano: currentAno,
          disciplinas: []
        }
        alunos.push(currentStudent)
        currentColumns = null
        isAnnualLayout = false
        lastDiscY = -999
        continue
      }

      // Cabeçalho de Colunas Padrão (Layout 1: Av.Mens, Av.Bim, Simulado, Pnt.bônu, MedFinal, Rec, MédGeral)
      const mappedCols: ColumnDef[] = []
      for (const t of tokens) {
        const key = mapHeaderKey(t.str)
        if (key) {
          mappedCols.push({ key, x: t.x, endX: t.endX, str: t.str })
        }
      }

      if (mappedCols.length >= 3) {
        currentColumns = mappedCols
        isAnnualLayout = false
        continue
      }

      // Cabeçalho de Colunas Bimestrais (Layout 2: 1º Bimestre | 2º Bimestre | 3º Bimestre | 4º Bimestre)
      const bimCols = tokens.filter(t => /^[1-4][ºo°]?\s*Bimestre$/i.test(t.str))
      if (bimCols.length >= 2) {
        const targetBimNum = (currentStudent?.bimestre || currentBimestre).match(/(\d+)/)?.[1] || '1'
        currentColumns = []
        for (const bc of bimCols) {
          const bNum = bc.str.match(/(\d+)/)?.[1]
          const isTarget = bNum === targetBimNum
          currentColumns.push({ key: isTarget ? 'mediaF' : 'ignore', x: bc.x, endX: bc.endX, str: bc.str })
          currentColumns.push({ key: 'ignore', x: bc.x + 1.8, endX: bc.x + 2.5, str: 'Falta' })
        }
        isAnnualLayout = true
        continue
      }

      // Ignorar linhas de rodapé, cabeçalho institucional ou subtítulos de tabela
      const resultadoDetectado = extractResultadoFromText(fullText)
      if (resultadoDetectado) {
        if (currentStudent) {
          currentStudent.resultado = resultadoDetectado
        }
        continue
      }

      if (
        /SAE\+C|COL[ÉE]GIO IMPACTO|Boletim De Avalia|BOLETIM DE AVALIA|Componentes Curriculares|Lcto\.\s*Notas|Cria[çc][ãa]o:|Autoriza[çc][ãa]o de funcionamento|Ato de denomina|^Curso:|^Turma:|Nota\s+Falta|M[ée]dia\s+Exame|Anual\s+Final|^Componentes$|^Curriculares$|^Ex\.Final$/i.test(fullText) ||
        fullText.startsWith('"') ||
        fullText.startsWith('“')
      ) {
        if (/SAE\+C|COL[ÉE]GIO IMPACTO|Boletim De Avalia|BOLETIM DE AVALIA/i.test(fullText)) {
          currentColumns = null
        }
        continue
      }

      // Processar linha de disciplina
      if (currentStudent && currentColumns && currentColumns.length > 0) {
        const firstColX = currentColumns[0].x
        const nameTokens = tokens.filter(t => t.x < firstColX - 1.5)
        const gradeTokens = tokens.filter(t => t.x >= firstColX - 1.5)

        const nome = nameTokens.map(t => t.str).join(' ').trim()
        if (!nome || nome === '---' || nome.length < 2) continue

        // Caso o nome da disciplina quebre em segunda linha sem notas (ex: "UNIDADE CURRICULAR" + "MATEMÁTICA")
        if (
          gradeTokens.length === 0 &&
          currentStudent.disciplinas.length > 0 &&
          r.y - lastDiscY > 0 &&
          r.y - lastDiscY < 0.9
        ) {
          const prevDisc = currentStudent.disciplinas[currentStudent.disciplinas.length - 1]
          prevDisc.nome = `${prevDisc.nome} ${nome}`.replace(/\s+/g, ' ').trim()
          lastDiscY = r.y
          continue
        }

        const disc: DisciplinaExtraida = {
          nome,
          avm: '---',
          avb: '---',
          simulado: '---',
          pntBonu: '---',
          mediaF: '---',
          rec: '---',
          mediaG: '---'
        }

        let matchedCount = 0
        for (const gt of gradeTokens) {
          let bestCol: ColumnDef | null = null
          let bestDist = Infinity
          for (const col of currentColumns) {
            const dist = Math.abs(gt.x - col.x)
            if (dist < bestDist) {
              bestDist = dist
              bestCol = col
            }
          }
          if (bestCol && bestDist < 2.2) {
            if (bestCol.key !== 'ignore') {
              const cleanVal = isAnnualLayout ? gt.str.replace(/\*+$/, '').trim() : gt.str.trim()
              disc[bestCol.key] = cleanVal || '---'
              if (isAnnualLayout && bestCol.key === 'mediaF') {
                disc.mediaG = cleanVal || '---'
              }
            }
            matchedCount++
          }
        }

        if (matchedCount > 0) {
          currentStudent.disciplinas.push(disc)
          lastDiscY = r.y
        }
      }
    }
  }

  return alunos.filter(a => a.disciplinas.length > 0)
}

function cleanAnnualCellValue(raw: string): string {
  const cleaned = String(raw || '').replace(/\*+$/, '').trim()
  return cleaned || '---'
}

function decodePdfRawItems(page: any): RawTextItem[] {
  return (page?.Texts || []).map((t: any) => {
    let rawStr = ''
    for (const r of t.R || []) {
      try {
        rawStr += decodeURIComponent(r.T)
      } catch {
        rawStr += r.T
      }
    }
    rawStr = rawStr
      .replace(/^ ([A-Za-zÀ-ÿ]) $/, '$1')
      .replace(/[\uFB00-\uFB06]/g, (m) => m.normalize('NFKC'))
    return { x: t.x, y: t.y, w: t.w || 0, str: rawStr }
  })
}

function groupItemsIntoRows(rawItems: RawTextItem[]): { y: number; items: RawTextItem[] }[] {
  const rows: { y: number; items: RawTextItem[] }[] = []
  for (const item of rawItems) {
    let row = rows.find((r) => Math.abs(r.y - item.y) < 0.18)
    if (!row) {
      row = { y: item.y, items: [] }
      rows.push(row)
    }
    row.items.push(item)
  }
  rows.sort((a, b) => a.y - b.y)
  return rows
}

function tokenCenter(t: { x: number; endX: number }): number {
  return t.endX > t.x ? (t.x + t.endX) / 2 : t.x
}

/**
 * Interpreta boletins no layout de Média Anual (1º Bim, 2º Bim, MS1, RS1, MSF1,
 * 3º Bim, 4º Bim, MS2, RS2/RF2, MSF2, Média Anual, Exame Final, Ex.Final, Falta Anual, Média Final).
 */
export function parseMediaAnualPdfData(pdfData: any): AlunoMediaAnualExtraido[] {
  const alunos: AlunoMediaAnualExtraido[] = []
  let currentAno = new Date().getFullYear()
  let currentStudent: AlunoMediaAnualExtraido | null = null
  let annualColumns: AnnualColumnDef[] | null = null
  let waitingSubheader = false
  let lastDiscY = -999
  let recentHeaderRows: Array<{ y: number; tokens: MergedToken[] }> = []

  const registerRightSideColumns = (cols: AnnualColumnDef[], headerTokens: MergedToken[]) => {
    const mf2Col = cols.find((c) => c.key === 'mf2')
    if (!mf2Col) return

    const rightTokens = headerTokens
      .filter((t) => tokenCenter(t) > mf2Col.centerX + 0.4)
      .sort((a, b) => a.x - b.x)

    if (rightTokens.length === 0) return

    // Agrupa tokens verticalmente empilhados na mesma coluna (ex: "Média" acima de "Anual"/"Final")
    const clusters: Array<{ x: number; endX: number; centerX: number; words: string[] }> = []
    for (const rt of rightTokens) {
      const cx = tokenCenter(rt)
      const existing = clusters.find((c) => Math.abs(c.centerX - cx) < 1.35)
      if (existing) {
        existing.words.push(rt.str)
        existing.x = Math.min(existing.x, rt.x)
        existing.endX = Math.max(existing.endX, rt.endX)
        existing.centerX = (existing.x + existing.endX) / 2
      } else {
        clusters.push({ x: rt.x, endX: rt.endX, centerX: cx, words: [rt.str] })
      }
    }

    clusters.sort((a, b) => a.centerX - b.centerX)

    const resolvedRight: Array<{ key: AnnualFieldKey | 'ignore'; cluster: typeof clusters[number]; label: string }> = []
    for (const cl of clusters) {
      const joined = cl.words.join(' ').toLowerCase().replace(/\s+/g, '')
      if (/ex\.?final|exame/.test(joined)) {
        resolvedRight.push({ key: 'ignore', cluster: cl, label: cl.words.join(' ') })
      } else if (/falta/.test(joined)) {
        resolvedRight.push({ key: 'ignore', cluster: cl, label: cl.words.join(' ') })
      } else if (/m[eé]diafinal/.test(joined)) {
        resolvedRight.push({ key: 'mediaFinal', cluster: cl, label: 'Média Final' })
      } else if (/m[eé]diaanual/.test(joined)) {
        resolvedRight.push({ key: 'mediaAnual', cluster: cl, label: 'Média Anual' })
      } else if (/^m[eé]dia$/.test(joined) || /^final$/.test(joined) || /^anual$/.test(joined)) {
        // Classificado abaixo pela posição relativa
        resolvedRight.push({ key: 'ignore', cluster: cl, label: cl.words.join(' ') })
      }
    }

    // Se ainda não encontrou mediaFinal explícito, o cluster mais à direita contendo "Média" ou "Final"
    // (que não seja Exame/Ex.Final) é a coluna "Média Final"
    if (!resolvedRight.some((r) => r.key === 'mediaFinal')) {
      const candidates = resolvedRight.filter((r) => {
        const l = r.label.toLowerCase()
        return (l.includes('média') || l.includes('media') || l.includes('final')) &&
          !l.includes('exame') && !l.includes('ex.')
      })
      if (candidates.length > 0) {
        const rightmost = candidates[candidates.length - 1]
        rightmost.key = 'mediaFinal'
        if (candidates.length >= 2 && !resolvedRight.some((r) => r.key === 'mediaAnual')) {
          candidates[0].key = 'mediaAnual'
        }
      }
    }

    for (const r of resolvedRight) {
      const already = cols.find((c) => Math.abs(c.centerX - r.cluster.centerX) < 1.35)
      if (already) {
        if (already.key === 'ignore' && r.key !== 'ignore') {
          already.key = r.key
          already.str = r.label
        }
      } else {
        cols.push({
          key: r.key,
          x: r.cluster.x,
          endX: r.cluster.endX,
          centerX: r.cluster.centerX,
          str: r.label,
        })
      }
    }
  }

  for (let p = 0; p < (pdfData?.Pages || []).length; p++) {
    const rawItems = decodePdfRawItems(pdfData.Pages[p])
    const rows = groupItemsIntoRows(rawItems)
    recentHeaderRows = []

    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x)
      // Gap reduzido para não mesclar colunas estreitas (MS1/RS1/MSF1, Nota/Falta)
      const tokens = mergeRowTokens(r.items, 0.24)
      if (tokens.length === 0) continue

      const fullText = tokens.map((t) => t.str).join(' ')

      const anoMatch = fullText.match(/Ano(?:\s+Letivo)?:\s*(\d{4})/i)
      if (anoMatch) {
        currentAno = parseInt(anoMatch[1], 10)
        if (currentStudent && currentStudent.disciplinas.length === 0) {
          currentStudent.ano = currentAno
        }
      }

      // Cabeçalho de Aluno (Layout 1: "Código: 5314 Aluno(a): Nome")
      const codMatch = fullText.match(/C[oó]digo:\s*(\d+)/i)
      const alunoMatch = fullText.match(
        /Aluno(?:\(a\))?:\s*([^\n\r]+?)(?:\s+Ano(?:\s+Letivo)?:|\s+Bimestre:|$)/i
      )
      if (codMatch && alunoMatch) {
        currentStudent = {
          codigo: codMatch[1].trim(),
          nomeArquivo: alunoMatch[1].trim(),
          tipo: 'media_anual',
          bimestre: 'Média Anual',
          ano: currentAno,
          disciplinas: [],
        }
        alunos.push(currentStudent)
        annualColumns = null
        waitingSubheader = false
        lastDiscY = -999
        recentHeaderRows = []
        continue
      }

      // Cabeçalho de Aluno (Layout variante: "Aluno: 5164 - Nome")
      const alunoCodMatch = fullText.match(
        /Aluno(?:\(a\))?:\s*(\d+)\s*-\s*([^\n\r]+?)(?:\s+Ano(?:\s+Letivo)?:|\s+Bimestre:|$)/i
      )
      if (alunoCodMatch) {
        currentStudent = {
          codigo: alunoCodMatch[1].trim(),
          nomeArquivo: alunoCodMatch[2].trim(),
          tipo: 'media_anual',
          bimestre: 'Média Anual',
          ano: currentAno,
          disciplinas: [],
        }
        alunos.push(currentStudent)
        annualColumns = null
        waitingSubheader = false
        lastDiscY = -999
        recentHeaderRows = []
        continue
      }

      // Detecta linha principal do cabeçalho anual (contém MS1, MSF1/MF1, MS2, MSF2/MF2)
      const hasMs1 = tokens.some((t) => /^ms1$/i.test(t.str))
      const hasMs2 = tokens.some((t) => /^ms2$/i.test(t.str))
      if (hasMs1 || (hasMs2 && tokens.some((t) => /^(msf2|mf2)$/i.test(t.str)))) {
        const cols: AnnualColumnDef[] = []

        for (const t of tokens) {
          const s = t.str.toLowerCase().replace(/\s+/g, '')
          const cx = tokenCenter(t)
          if (s === 'ms1') cols.push({ key: 'ms1', x: t.x, endX: t.endX, centerX: cx, str: t.str })
          else if (s === 'rs1') cols.push({ key: 'rs1', x: t.x, endX: t.endX, centerX: cx, str: t.str })
          else if (/^(msf1|mf1)$/.test(s)) cols.push({ key: 'mf1', x: t.x, endX: t.endX, centerX: cx, str: t.str })
          else if (s === 'ms2') cols.push({ key: 'ms2', x: t.x, endX: t.endX, centerX: cx, str: t.str })
          else if (/^(rs2|rf2)$/.test(s)) cols.push({ key: 'rf2', x: t.x, endX: t.endX, centerX: cx, str: t.str })
          else if (/^(msf2|mf2)$/.test(s)) cols.push({ key: 'mf2', x: t.x, endX: t.endX, centerX: cx, str: t.str })
        }

        // Combina tokens das linhas imediatamente acima (ex: "Média", "Exame", "Falta", "Média") com a linha atual
        const nearPrevTokens = recentHeaderRows
          .filter((hr) => r.y - hr.y <= 1.6)
          .flatMap((hr) => hr.tokens)
        registerRightSideColumns(cols, [...nearPrevTokens, ...tokens])

        // Fallback se os rótulos 1º..4º Bimestre estiverem na própria linha sem sublinha Nota/Falta
        const bimHeaderTokens = tokens.filter((t) => /^[1-4][ºo°]?\s*Bimestre$/i.test(t.str))
        if (bimHeaderTokens.length >= 4) {
          for (const bt of bimHeaderTokens) {
            const num = bt.str.match(/([1-4])/)?.[1]
            if (num) {
              const key = `bim${num}` as AnnualFieldKey
              cols.push({ key, x: bt.x, endX: bt.endX, centerX: tokenCenter(bt), str: bt.str })
            }
          }
        }

        annualColumns = cols
        waitingSubheader = true
        recentHeaderRows.push({ y: r.y, tokens })
        continue
      }

      // Captura linhas intermediárias ou sublinha "Nota Falta | Nota Falta | Nota Falta | Nota Falta"
      if (waitingSubheader && annualColumns) {
        const notaTokens = tokens.filter((t) => /^nota$/i.test(t.str))
        const faltaTokens = tokens.filter((t) => /^falta$/i.test(t.str))

        // Se a linha contém palavras de cabeçalho quebrado (Anual, Final, Bimestre, etc.), atualiza colunas da direita
        const isHeaderWordRow = tokens.every((t) =>
          /^(nota|falta|anual|final|bimestre|m[eé]dia|exame|ex\.?final|componentes|curriculares|[1-4][ºo°]?)$/i.test(
            t.str.trim()
          )
        )
        if (isHeaderWordRow || notaTokens.length >= 2) {
          const nearPrevTokens = recentHeaderRows
            .filter((hr) => r.y - hr.y <= 2.2)
            .flatMap((hr) => hr.tokens)
          registerRightSideColumns(annualColumns, [...nearPrevTokens, ...tokens])
          recentHeaderRows.push({ y: r.y, tokens })
        }

        if (notaTokens.length >= 2) {
          // Remove fallback bim1..4 se houver para substituir pelas posições exatas de "Nota"
          annualColumns = annualColumns.filter((c) => !/^bim[1-4]$/.test(c.key))

          const ms1Col = annualColumns.find((c) => c.key === 'ms1')
          const mf1Col = annualColumns.find((c) => c.key === 'mf1')
          const ms2Col = annualColumns.find((c) => c.key === 'ms2')

          if (ms1Col && mf1Col && ms2Col) {
            const sem1Notas = notaTokens.filter((t) => tokenCenter(t) < ms1Col.centerX).sort((a, b) => a.x - b.x)
            const sem2Notas = notaTokens
              .filter((t) => tokenCenter(t) > mf1Col.centerX && tokenCenter(t) < ms2Col.centerX)
              .sort((a, b) => a.x - b.x)

            if (sem1Notas[0]) {
              annualColumns.push({ key: 'bim1', x: sem1Notas[0].x, endX: sem1Notas[0].endX, centerX: tokenCenter(sem1Notas[0]), str: '1º Bim Nota' })
            }
            if (sem1Notas[1]) {
              annualColumns.push({ key: 'bim2', x: sem1Notas[1].x, endX: sem1Notas[1].endX, centerX: tokenCenter(sem1Notas[1]), str: '2º Bim Nota' })
            }
            if (sem2Notas[0]) {
              annualColumns.push({ key: 'bim3', x: sem2Notas[0].x, endX: sem2Notas[0].endX, centerX: tokenCenter(sem2Notas[0]), str: '3º Bim Nota' })
            }
            if (sem2Notas[1]) {
              annualColumns.push({ key: 'bim4', x: sem2Notas[1].x, endX: sem2Notas[1].endX, centerX: tokenCenter(sem2Notas[1]), str: '4º Bim Nota' })
            }
          } else {
            const sortedNotas = [...notaTokens].sort((a, b) => a.x - b.x)
            sortedNotas.slice(0, 4).forEach((nt, idx) => {
              const key = `bim${idx + 1}` as AnnualFieldKey
              annualColumns!.push({ key, x: nt.x, endX: nt.endX, centerX: tokenCenter(nt), str: nt.str })
            })
          }

          for (const ft of faltaTokens) {
            annualColumns.push({ key: 'ignore', x: ft.x, endX: ft.endX, centerX: tokenCenter(ft), str: 'Falta' })
          }

          annualColumns.sort((a, b) => a.centerX - b.centerX)
          waitingSubheader = false
          continue
        }

        if (isHeaderWordRow) {
          continue
        }
      }

      // Captura linha "Resultado: Aprovado(a) P.P." (ou similar) antes da tabela de disciplinas
      const resultadoDetectado = extractResultadoFromText(fullText)
      if (resultadoDetectado) {
        if (currentStudent) {
          currentStudent.resultado = resultadoDetectado
        }
        continue
      }

      // Guarda linhas recentes antes do cabeçalho para capturar "Média" acima de "Anual"/"Final"
      if (!annualColumns) {
        recentHeaderRows.push({ y: r.y, tokens })
        if (recentHeaderRows.length > 8) recentHeaderRows.shift()
      }

      // Ignorar linhas institucionais, subtítulos e rodapé
      if (
        /SAE\+C|COL[ÉE]GIO IMPACTO|Boletim De Avalia|BOLETIM DE AVALIA|Componentes Curriculares|Lcto\.\s*Notas|Cria[çc][ãa]o:|Autoriza[çc][ãa]o de funcionamento|Ato de denomina|^Curso:|^Turma:|^\d[ºo°]\s*SEMESTRE|^Componentes$|^Curriculares$/i.test(
          fullText
        ) ||
        fullText.startsWith('"') ||
        fullText.startsWith('“')
      ) {
        if (/SAE\+C|COL[ÉE]GIO IMPACTO|Boletim De Avalia|BOLETIM DE AVALIA/i.test(fullText)) {
          annualColumns = null
          waitingSubheader = false
        }
        continue
      }

      // Processa linha de disciplina
      if (currentStudent && annualColumns && annualColumns.length > 0) {
        const sortedCols = [...annualColumns].sort((a, b) => a.centerX - b.centerX)
        const firstColX = sortedCols[0].x

        // Reagrupa tokens do nome da disciplina com gap maior (0.45) para preservar espaços entre palavras
        const nameRawItems = r.items.filter((it) => it.x < firstColX - 1.2)
        const gradeRawItems = r.items.filter((it) => it.x >= firstColX - 1.2)
        const nameTokens = mergeRowTokens(nameRawItems, 0.45)
        const gradeTokens = mergeRowTokens(gradeRawItems, 0.2)

        const nome = nameTokens.map((t) => t.str).join(' ').trim()
        if (!nome || nome === '---' || nome.length < 2) continue

        // Nome de disciplina quebrado em 2 linhas (ex: "UNIDADE CURRICULAR LÍNGUA" + "PORTUGUESA")
        if (
          gradeTokens.length === 0 &&
          currentStudent.disciplinas.length > 0 &&
          r.y - lastDiscY > 0 &&
          r.y - lastDiscY < 0.9
        ) {
          const prevDisc = currentStudent.disciplinas[currentStudent.disciplinas.length - 1]
          prevDisc.nome = `${prevDisc.nome} ${nome}`.replace(/\s+/g, ' ').trim()
          lastDiscY = r.y
          continue
        }

        const disc: DisciplinaMediaAnualExtraida = {
          nome,
          bim1: '---',
          bim2: '---',
          ms1: '---',
          rs1: '---',
          mf1: '---',
          bim3: '---',
          bim4: '---',
          ms2: '---',
          rf2: '---',
          mf2: '---',
          mediaAnual: '---',
          mediaFinal: '---',
        }

        let matchedCount = 0
        for (const gt of gradeTokens) {
          const gtCx = tokenCenter(gt)
          let bestCol: AnnualColumnDef | null = null
          let bestDist = Infinity
          for (const col of sortedCols) {
            const dist = Math.abs(gtCx - col.centerX)
            if (dist < bestDist) {
              bestDist = dist
              bestCol = col
            }
          }
          const maxDist = bestCol?.key === 'mediaFinal' ? 2.6 : 1.9
          if (bestCol && bestDist < maxDist) {
            if (bestCol.key !== 'ignore') {
              disc[bestCol.key] = cleanAnnualCellValue(gt.str)
            }
            matchedCount++
          }
        }

        // Rede de segurança: se a coluna Média Final não foi identificada no cabeçalho,
        // mas a linha possui colunas à direita de MF2 (Média Anual, Exame, Ex.Final, Falta Anual, Média Final),
        // o último token à direita corresponde exatamente à coluna Média Final.
        const mf2Col = sortedCols.find((c) => c.key === 'mf2')
        if (
          disc.mediaFinal === '---' &&
          !sortedCols.some((c) => c.key === 'mediaFinal') &&
          mf2Col &&
          gradeTokens.length > 0
        ) {
          const postMf2Tokens = gradeTokens.filter((gt) => tokenCenter(gt) > mf2Col.centerX + 0.5)
          if (postMf2Tokens.length >= 4) {
            const rightmost = postMf2Tokens[postMf2Tokens.length - 1]
            disc.mediaFinal = cleanAnnualCellValue(rightmost.str)
          }
        }

        if (matchedCount > 0) {
          currentStudent.disciplinas.push(disc)
          lastDiscY = r.y
        }
      }
    }
  }

  return alunos.filter((a) => a.disciplinas.length > 0)
}

/**
 * Extrai boletins diretamente da estrutura vetorial (coordenadas X/Y) do PDF usando pdf2json.
 * Executa em ~20-80ms sem depender de chamadas externas de IA.
 */
export async function extractBoletinsFromPdfBuffer(buffer: Buffer): Promise<AlunoBoletimExtraido[]> {
  return new Promise((resolve) => {
    try {
      const pdfParser = new PDFParser()

      pdfParser.on('pdfParser_dataError', (err: any) => {
        console.warn('[boletimPdfExtractor] Erro no pdf2json:', err?.parserError || err)
        resolve([])
      })

      pdfParser.on('pdfParser_dataReady', (pdfData: any) => {
        try {
          const alunos = parseBoletimPdfData(pdfData)
          resolve(alunos)
        } catch (parseErr) {
          console.warn('[boletimPdfExtractor] Erro ao interpretar coordenadas do PDF:', parseErr)
          resolve([])
        }
      })

      pdfParser.parseBuffer(buffer)
    } catch (err) {
      console.warn('[boletimPdfExtractor] Falha ao iniciar pdf2json:', err)
      resolve([])
    }
  })
}

/**
 * Extrai boletins de Média Anual diretamente da estrutura vetorial (coordenadas X/Y) do PDF.
 */
export async function extractMediaAnualFromPdfBuffer(buffer: Buffer): Promise<AlunoMediaAnualExtraido[]> {
  return new Promise((resolve) => {
    try {
      const pdfParser = new PDFParser()

      pdfParser.on('pdfParser_dataError', (err: any) => {
        console.warn('[boletimPdfExtractor:anual] Erro no pdf2json:', err?.parserError || err)
        resolve([])
      })

      pdfParser.on('pdfParser_dataReady', (pdfData: any) => {
        try {
          const alunos = parseMediaAnualPdfData(pdfData)
          resolve(alunos)
        } catch (parseErr) {
          console.warn('[boletimPdfExtractor:anual] Erro ao interpretar coordenadas do PDF anual:', parseErr)
          resolve([])
        }
      })

      pdfParser.parseBuffer(buffer)
    } catch (err) {
      console.warn('[boletimPdfExtractor:anual] Falha ao iniciar pdf2json:', err)
      resolve([])
    }
  })
}
