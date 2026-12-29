/**
 * Utilities for resolving student class (turma) status.
 *
 * Rules for class links (historicoTurmas / vínculos):
 * - If a student has multiple class links in the same academic year (or overall),
 *   the LAST entry added to `historicoTurmas` for that year is defined as
 *   `MATRICULADO (CURSANDO)` (the student's current active class).
 * - Preceding entries in `historicoTurmas` for that year are `HISTÓRICO (ANTERIOR)`
 *   and must NOT appear in the digital agenda groups or class communications for that previous class.
 */

/**
 * Returns the student's CURSANDO (currently enrolled/active) class name or ID.
 */
export function getAlunoTurmaCursando(aluno: any, anoLetivo?: string | number): string {
  if (!aluno) return ''
  const hist = aluno.historicoTurmas || aluno.dados?.historicoTurmas
  const targetAnoStr = anoLetivo !== undefined && anoLetivo !== null && String(anoLetivo).trim() !== '' ? String(anoLetivo).trim() : ''
  const studentAno = String(aluno.anoLetivo || aluno.ano_letivo || aluno.dados?.anoLetivo || aluno.dados?.ano_letivo || '').trim()

  if (Array.isArray(hist) && hist.length > 0) {
    if (targetAnoStr) {
      const matchingYear = hist.filter((h: any) => String(h.anoLetivo || h.ano || '').trim() === targetAnoStr)
      if (matchingYear.length > 0) {
        const lastHist = matchingYear[matchingYear.length - 1]
        return String(lastHist.serieTurma || lastHist.turma || '').trim()
      }
      if (studentAno && studentAno === targetAnoStr) {
        return String(aluno.turma || '').trim()
      }
      return ''
    }
    const lastHist = hist[hist.length - 1]
    if (lastHist?.serieTurma || lastHist?.turma) {
      return String(lastHist.serieTurma || lastHist.turma).trim()
    }
  }

  if (targetAnoStr && studentAno && studentAno !== targetAnoStr) {
    return ''
  }

  return String(aluno.turma || '').trim()
}

/**
 * Returns array of active vinculo objects for the student.
 */
export function getAlunoVinculosAtivos(aluno: any, anoLetivo?: string | number): any[] {
  if (!aluno) return []
  const hist = aluno.historicoTurmas || aluno.dados?.historicoTurmas
  const targetAnoStr = anoLetivo !== undefined && anoLetivo !== null && String(anoLetivo).trim() !== '' ? String(anoLetivo).trim() : ''
  const studentAno = String(aluno.anoLetivo || aluno.ano_letivo || aluno.dados?.anoLetivo || aluno.dados?.ano_letivo || '').trim()

  if (Array.isArray(hist) && hist.length > 0) {
    if (targetAnoStr) {
      const matchingYear = hist.filter((h: any) => String(h.anoLetivo || h.ano || '').trim() === targetAnoStr)
      if (matchingYear.length > 0) {
        return [matchingYear[matchingYear.length - 1]]
      }
      // Se foi solicitado um ano letivo específico e o aluno tem histórico, mas nenhum desse ano:
      // se o aluno pertence a outro ano, não possui vínculo ativo no ano solicitado
      if (studentAno && studentAno !== targetAnoStr) {
        return []
      }
      return []
    }
    return [hist[hist.length - 1]]
  }

  if (targetAnoStr && studentAno && studentAno !== targetAnoStr) {
    return []
  }

  return [{
    turma: aluno.turma,
    serieTurma: aluno.turma,
    serie: aluno.serie || aluno.dados?.serie,
    segmento: aluno.segmento || aluno.dados?.segmento,
    turno: aluno.turno || aluno.dados?.turno,
    unidade: aluno.unidade || aluno.dados?.unidade,
    anoLetivo: studentAno,
    isIntegralIntermediario: aluno.isIntegralIntermediario || aluno.dados?.isIntegralIntermediario,
    modalidade: aluno.modalidade || aluno.dados?.modalidade
  }]
}

export interface AlunoVinculoPeriodo {
  turmaId: string
  turmaNome?: string
  serie?: string
  segmento?: string
  anoLetivo?: string | number
  dataInicio: string | null
  dataFim: string | null // null indica matrícula ativa (cursando)
  isCursando: boolean
  isIntegralIntermediario: boolean
  modalidade?: string
  raw: any
}

/**
 * Retorna todos os vínculos do aluno (atuais e históricos) com seus respectivos períodos de vigência.
 * Permite identificar exatamente em quais turmas o aluno esteve matriculado e até quando.
 */
export function getAlunoVinculosComPeriodo(aluno: any, anoLetivo?: string | number, turmasList?: any[]): AlunoVinculoPeriodo[] {
  if (!aluno) return []
  const hist = aluno.historicoTurmas || aluno.dados?.historicoTurmas
  const results: AlunoVinculoPeriodo[] = []

  const parseTs = (val: any): number | null => {
    if (!val) return null
    if (typeof val === 'number' && val > 1600000000000) return val
    if (typeof val === 'string' && val.startsWith('HIST-')) {
      const num = parseInt(val.replace('HIST-', '').split('-')[0], 10)
      if (!isNaN(num) && num > 1600000000000) return num
    }
    const t = new Date(val).getTime()
    return isNaN(t) ? null : t
  }

  if (Array.isArray(hist) && hist.length > 0) {
    const list = (anoLetivo !== undefined && anoLetivo !== null && String(anoLetivo).trim() !== '')
      ? hist.filter((h: any) => !h.anoLetivo || String(h.anoLetivo).trim() === String(anoLetivo).trim())
      : hist

    const activeList = list.length > 0 ? list : hist

    for (let i = 0; i < activeList.length; i++) {
      const entry = activeList[i]
      if (!entry) continue
      const isLast = i === activeList.length - 1
      const isCursando = isLast && entry.status !== 'Inativo' && entry.status !== 'Anterior' && entry.status !== 'Transferido'

      const explicitStart = parseTs(entry.dataInicio || entry.dataEntrada || entry.dataIngresso || entry.data || entry.created_at)
      const entryAnoNum = Number(String(entry.anoLetivo || entry.ano || '').trim())
      const hasEarlierVinculo = activeList.some((other: any, oIdx: number) => {
        if (!other || oIdx === i) return false
        const oAnoStr = String(other.anoLetivo || other.ano || '').trim()
        const oAnoNum = Number(oAnoStr)
        if (!isNaN(entryAnoNum) && !isNaN(oAnoNum) && entryAnoNum > 0 && oAnoNum > 0) {
          if (oAnoNum < entryAnoNum) return true
          if (oAnoNum === entryAnoNum && oIdx < i) return true
          return false
        }
        return oIdx < i
      })
      const idTs = parseTs(entry.id)
      const matriculaTs = parseTs(aluno.dados?.data_matricula || aluno.dados?.data_ingresso || aluno.created_at)
      let tStart: number | null = explicitStart
      if (!tStart) {
        if (!hasEarlierVinculo && matriculaTs) {
          tStart = idTs ? Math.min(idTs, matriculaTs) : matriculaTs
        } else {
          tStart = idTs
        }
      }
      let tEnd: number | null = parseTs(entry.dataFim || entry.dataSaida || entry.dataTransferencia)

      if (!isCursando && !tEnd) {
        // Se é turma anterior mas não tem dataFim explícita:
        // A data de término é o início da próxima turma ou ID da próxima turma
        if (i + 1 < activeList.length) {
          const nextEntry = activeList[i + 1]
          tEnd = parseTs(nextEntry.dataInicio || nextEntry.dataEntrada || nextEntry.dataIngresso || nextEntry.created_at || nextEntry.id)
        }
        if (!tEnd && aluno.updated_at) {
          tEnd = parseTs(aluno.updated_at)
        }
        if (!tEnd) {
          const fallbackAno = String(entry.anoLetivo || entry.ano || '').trim()
          if (/^\d{4}$/.test(fallbackAno)) {
            tEnd = parseTs(`${fallbackAno}-12-31T23:59:59.999Z`)
          }
        }
      }

      if (isCursando) {
        tEnd = null // Cursando não tem dataFim
        if (!tStart) {
          tStart = idTs || matriculaTs
        }
      }

      const rawTurma = String(entry.serieTurma || entry.turma || entry.turmaId || entry.turma_id || '').trim()
      const entryAnoStr = String(entry.anoLetivo || entry.ano || '').trim()
      let turmaNome = rawTurma
      let foundTurmaObj: any = null
      if (Array.isArray(turmasList) && turmasList.length > 0 && rawTurma) {
        foundTurmaObj =
          turmasList.find(t => t && (String(t.id) === rawTurma || (t.codigo && String(t.codigo) === rawTurma))) ||
          (entryAnoStr
            ? turmasList.find(t => t && String(t.ano || '').trim() === entryAnoStr && t.nome === rawTurma)
            : undefined) ||
          turmasList.find(t => t && t.nome === rawTurma) ||
          null
        if (foundTurmaObj?.nome) turmaNome = foundTurmaObj.nome
      }

      results.push({
        turmaId: rawTurma,
        turmaNome,
        serie: entry.serie,
        segmento: entry.segmento,
        anoLetivo: entry.anoLetivo || entry.ano || foundTurmaObj?.ano || aluno.anoLetivo,
        dataInicio: tStart ? new Date(tStart).toISOString() : null,
        dataFim: tEnd ? new Date(tEnd).toISOString() : null,
        isCursando,
        isIntegralIntermediario: Boolean(
          entry.isIntegralIntermediario || 
          String(entry.modalidade || '').toUpperCase().includes('INTEGRAL') || 
          String(entry.modalidade || '').toUpperCase().includes('INTERMEDI')
        ),
        modalidade: entry.modalidade,
        raw: entry
      })
    }
  }

  // Se não tiver histórico ou turma direta não estiver no resultado
  if (results.length === 0 && aluno.turma) {
    const rawTurma = String(aluno.turma).trim()
    let turmaNome = aluno.turma_nome || rawTurma
    let foundDirectObj: any = null
    if (Array.isArray(turmasList) && turmasList.length > 0) {
      foundDirectObj =
        turmasList.find(t => t && (String(t.id) === rawTurma || (t.codigo && String(t.codigo) === rawTurma))) ||
        turmasList.find(t => t && t.nome === rawTurma) ||
        null
      if (foundDirectObj?.nome) turmaNome = foundDirectObj.nome
    }
    const tStart = parseTs(aluno.dados?.data_matricula) || parseTs(aluno.created_at)
    results.push({
      turmaId: rawTurma,
      turmaNome,
      serie: aluno.serie || aluno.dados?.serie,
      segmento: aluno.segmento || aluno.dados?.segmento,
      anoLetivo: anoLetivo || foundDirectObj?.ano || aluno.anoLetivo || aluno.dados?.anoLetivo,
      dataInicio: tStart ? new Date(tStart).toISOString() : null,
      dataFim: null,
      isCursando: true,
      isIntegralIntermediario: Boolean(aluno.isIntegralIntermediario || aluno.dados?.isIntegralIntermediario),
      modalidade: aluno.modalidade || aluno.dados?.modalidade,
      raw: aluno
    })
  }

  return results
}

/**
 * Verifica rigorosamente se o aluno era membro da turma na data de publicação do conteúdo.
 * - Turma anterior: O aluno deve ver comunicados/momentos enviados ATÉ a data de sua saída.
 * - Turma nova: O aluno recebe o que for enviado A PARTIR de sua data de entrada.
 */
export function canStudentReceiveTurmaContent(
  aluno: any,
  turmaRef: any,
  contentDate: string | Date | null | undefined,
  turmasList?: any[]
): boolean {
  if (!aluno || !turmaRef) return false

  // Se não foi informada data do conteúdo, avalia apenas vínculo cursando atual
  if (!contentDate) {
    return isAlunoCursandoTurma(aluno, turmaRef, undefined, turmasList)
  }

  const cTime = typeof contentDate === 'string' ? new Date(contentDate).getTime() : (contentDate instanceof Date ? contentDate.getTime() : Number(contentDate))
  if (isNaN(cTime)) {
    return isAlunoCursandoTurma(aluno, turmaRef, undefined, turmasList)
  }

  const vinculos = getAlunoVinculosComPeriodo(aluno, undefined, turmasList)
  if (vinculos.length === 0) return false

  const norm = (str: any) => String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')
  
  let tNome = typeof turmaRef === 'string' ? turmaRef.trim() : String(turmaRef.nome || '').trim()
  let tId = typeof turmaRef === 'string' ? turmaRef.trim() : String(turmaRef.id || '').trim()
  let tCod = typeof turmaRef === 'object' && turmaRef ? String(turmaRef.codigo || '').trim() : ''
  let foundTurma: any = typeof turmaRef === 'object' && turmaRef ? turmaRef : null
  let resolvedByUniqueId = Boolean(typeof turmaRef === 'object' && turmaRef && (turmaRef.id != null || turmaRef.codigo))
  let homonymousMatches: any[] = []

  if (typeof turmaRef === 'string' && Array.isArray(turmasList)) {
    const refTrim = turmaRef.trim()
    const cleanRef = refTrim.replace(/^(?:t_|g_|sync-)+/i, '').trim()
    const byId = turmasList.find(
      t =>
        t &&
        (String(t.id) === refTrim ||
          String(t.id) === cleanRef ||
          (t.codigo && (String(t.codigo) === refTrim || String(t.codigo) === cleanRef)))
    )
    if (byId) {
      foundTurma = byId
      resolvedByUniqueId = true
      tNome = byId.nome || tNome
      tId = String(byId.id ?? tId)
      tCod = String(byId.codigo ?? tCod)
    } else {
      const refNorm = norm(refTrim)
      const byNameMatches = refNorm
        ? turmasList.filter(t => t && norm(t.nome) === refNorm)
        : []
      if (byNameMatches.length === 1) {
        foundTurma = byNameMatches[0]
        tNome = foundTurma.nome || tNome
        tId = String(foundTurma.id ?? tId)
        tCod = String(foundTurma.codigo ?? tCod)
      } else if (byNameMatches.length > 1) {
        homonymousMatches = byNameMatches
        tNome = byNameMatches[0].nome || tNome
      }
    }
  }

  const foundAno = foundTurma
    ? String(foundTurma.ano ?? foundTurma.anoLetivo ?? foundTurma.dados?.anoLetivo ?? '').trim()
    : ''
  const foundSerieKey = foundTurma ? getSerieKey(foundTurma.serie || foundTurma.dados?.serie || foundTurma.nome) : ''
  const foundSegKey = foundTurma ? getSegmentoKey(foundTurma.segmento || foundTurma.dados?.segmento) : ''

  const normTNome = norm(tNome)
  const normTId = norm(tId)
  const normTCod = tCod ? norm(tCod) : ''
  const contentYearStr = String(new Date(cTime).getFullYear())

  for (const v of vinculos) {
    const vIdNorm = norm(v.turmaId)
    const vNomeNorm = norm(v.turmaNome)
    const vTurmaObj =
      v.turmaId && Array.isArray(turmasList)
        ? turmasList.find(
            t => t && (String(t.id) === String(v.turmaId) || (t.codigo && String(t.codigo) === String(v.turmaId)))
          )
        : null
    const effectiveVAno = String(vTurmaObj?.ano ?? vTurmaObj?.anoLetivo ?? v.anoLetivo ?? '').trim()

    // Isolamento estrito de ano letivo entre turmas homônimas (ex: 2026 vs 2027)
    if (foundAno && effectiveVAno && foundAno !== effectiveVAno) {
      continue
    }

    // Se o alvo foi resolvido por um ID específico e o vínculo também aponta para um ID distinto
    // (não sendo apenas um nome legado gravado em turmaId), jamais casar pelo nome da turma.
    const hasDistinctExplicitIds = Boolean(
      resolvedByUniqueId &&
      normTId &&
      vIdNorm &&
      vIdNorm !== normTId &&
      (!normTCod || vIdNorm !== normTCod) &&
      vIdNorm !== vNomeNorm
    )

    let matchesThisVinculo = false
    if (homonymousMatches.length > 1) {
      // Alvo legado apenas por nome quando há turmas homônimas em vários anos:
      // exige vínculo em uma das turmas homônimas compatível com o ano do conteúdo.
      const matchedHomonymous = homonymousMatches.find(t => {
        const tIdN = norm(t.id)
        const tCodN = norm(t.codigo)
        const tAnoS = String(t.ano ?? t.anoLetivo ?? '').trim()
        const idMatches = (tIdN && vIdNorm === tIdN) || (tCodN && vIdNorm === tCodN)
        if (idMatches) return !tAnoS || tAnoS === contentYearStr
        return vNomeNorm === norm(t.nome) && (!effectiveVAno || effectiveVAno === contentYearStr)
      })
      matchesThisVinculo = Boolean(matchedHomonymous)
    } else if (hasDistinctExplicitIds) {
      matchesThisVinculo = false
    } else {
      matchesThisVinculo = Boolean(
        (normTId && (vIdNorm === normTId || (!resolvedByUniqueId && vNomeNorm === normTId))) ||
        (!resolvedByUniqueId && normTNome && (vIdNorm === normTNome || vNomeNorm === normTNome)) ||
        (resolvedByUniqueId && normTNome && vIdNorm === vNomeNorm && vNomeNorm === normTNome && (!foundAno || !effectiveVAno || foundAno === effectiveVAno)) ||
        (normTCod && (vIdNorm === normTCod || (!resolvedByUniqueId && vNomeNorm === normTCod)))
      )
    }

    if (!matchesThisVinculo) {
      const sameYearForIntegral =
        (!foundAno || !effectiveVAno || foundAno === effectiveVAno) &&
        (homonymousMatches.length <= 1 || !effectiveVAno || effectiveVAno === contentYearStr)
      const vSerieKey = getSerieKey(v.serie || v.turmaNome || v.turmaId)
      const vSegKey = getSegmentoKey(v.segmento)
      const compatibleSerie = !foundSerieKey || !vSerieKey || foundSerieKey === vSerieKey
      const compatibleSeg = !foundSegKey || !vSegKey || foundSegKey === vSegKey
      if (
        sameYearForIntegral &&
        compatibleSerie &&
        compatibleSeg &&
        v.isIntegralIntermediario &&
        (normTNome.includes('integral') || normTNome.includes('intermediario'))
      ) {
        // Compatível por modalidade integral no mesmo ano/série/segmento
      } else {
        continue
      }
    }

    const getStartOfDayUtcMs = (isoOrDate: string): number => {
      const d = new Date(isoOrDate)
      if (isNaN(d.getTime())) return 0
      d.setUTCHours(0, 0, 0, 0)
      return d.getTime()
    }

    if (v.isCursando) {
      // Turma atual/cursando: tudo enviado a partir da data de ingresso
      if (!v.dataInicio) return true
      const startDay = getStartOfDayUtcMs(v.dataInicio)
      if (cTime >= startDay) {
        return true
      }
    } else {
      // Turma anterior (histórico): o que o aluno recebeu enquanto esteve na turma permanece!
      const startDay = v.dataInicio ? getStartOfDayUtcMs(v.dataInicio) : 0
      if (v.dataFim) {
        const endGrace = new Date(v.dataFim).getTime() + (5 * 60 * 1000) // 5 min tolerância
        if (cTime <= endGrace && (startDay === 0 || cTime >= startDay)) {
          return true
        }
      } else if (startDay === 0 || cTime >= startDay) {
        const vAno = String(v.anoLetivo || '').trim()
        if (!vAno || vAno === contentYearStr) {
          return true
        }
      }
    }
  }

  return false
}

export function getSegmentoKey(str: any): string {
  if (!str) return ''
  const s = String(str).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
  if (s.includes('infantil') || s.includes('bercario') || s.includes('maternal') || s === 'ei') return 'infantil'
  if (s.includes('fundamental i') || s.includes('fundamental 1') || s.includes('fund 1') || s.includes('ef1') || s.includes('efi')) return 'fund1'
  if (s.includes('fundamental ii') || s.includes('fundamental 2') || s.includes('fund 2') || s.includes('ef2') || s.includes('efii')) return 'fund2'
  if (s.includes('medio') || s === 'em') return 'medio'
  return s.replace(/[^a-z0-9]/g, '')
}

export function getSerieKey(str: any): string {
  if (!str) return ''
  const s = String(str).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
  const matchNum = s.match(/(\d+)/)
  const num = matchNum ? matchNum[1] : ''

  if (s.includes('nivel') || s.includes('infantil') || s.includes('maternal') || s.includes('bercario')) {
    return num ? `nivel_${num}` : s.replace(/[^a-z0-9]/g, '')
  }
  if (s.includes('serie')) {
    return num ? `serie_${num}` : s.replace(/[^a-z0-9]/g, '')
  }
  if (s.includes('ano') || num) {
    return num ? `ano_${num}` : s.replace(/[^a-z0-9]/g, '')
  }
  return s.replace(/[^a-z0-9]/g, '')
}

/**
 * Checks if the given class (`turmaRef`) is a active/cursando class for the student.
 * Supports dual-enrollment for Integral/Intermediário students.
 */
export function isAlunoCursandoTurma(aluno: any, turmaRef: any, anoLetivo?: string | number, turmasList?: any[]): boolean {
  if (!aluno || !turmaRef) return false

  // Alunos inativos, cancelados, evadidos ou transferidos não cursam turmas ativas
  const status = String(aluno.status || '').toLowerCase()
  if (['inativo', 'inativa', 'evadido', 'transferido', 'cancelado'].includes(status)) {
    return false
  }

  const norm = (str: any) => String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')
  const targetAnoParam = anoLetivo !== undefined && anoLetivo !== null && String(anoLetivo).trim() !== '' ? String(anoLetivo).trim() : ''

  // Resolve string turmaRef if turmasList provided (prefer id, then nome+ano, then nome/codigo)
  let resolvedTurma = turmaRef
  if (typeof turmaRef === 'string' && Array.isArray(turmasList) && turmasList.length > 0) {
    const found =
      turmasList.find(t => String(t.id) === turmaRef) ||
      (targetAnoParam ? turmasList.find(t => String(t.nome) === turmaRef && String(t.ano || '') === targetAnoParam) : undefined) ||
      (targetAnoParam ? turmasList.find(t => String(t.codigo) === turmaRef && String(t.ano || '') === targetAnoParam) : undefined) ||
      turmasList.find(t => String(t.nome) === turmaRef || String(t.codigo) === turmaRef)
    if (found) resolvedTurma = found
  }

  const tNome = typeof resolvedTurma === 'string' ? resolvedTurma.trim() : String(resolvedTurma.nome || '').trim()
  const tId = typeof resolvedTurma === 'string' ? resolvedTurma.trim() : String(resolvedTurma.id || '').trim()
  const tCod = typeof resolvedTurma === 'object' && resolvedTurma && resolvedTurma.codigo ? String(resolvedTurma.codigo).trim() : ''
  const tTurno = typeof resolvedTurma === 'object' && resolvedTurma && resolvedTurma.turno ? String(resolvedTurma.turno).trim() : ''
  const tSerie = typeof resolvedTurma === 'object' && resolvedTurma && (resolvedTurma.serie || resolvedTurma.dados?.serie) ? String(resolvedTurma.serie || resolvedTurma.dados?.serie).trim() : ''
  const tSegmento = typeof resolvedTurma === 'object' && resolvedTurma && (resolvedTurma.segmento || resolvedTurma.dados?.segmento) ? String(resolvedTurma.segmento || resolvedTurma.dados?.segmento).trim() : ''
  const tUnidade = typeof resolvedTurma === 'object' && resolvedTurma && (resolvedTurma.unidade || resolvedTurma.dados?.unidade) ? String(resolvedTurma.unidade || resolvedTurma.dados?.unidade).trim() : ''
  const resolvedTurmaAno = typeof resolvedTurma === 'object' && resolvedTurma
    ? String(resolvedTurma.ano || resolvedTurma.anoLetivo || resolvedTurma.dados?.anoLetivo || '').trim()
    : ''
  // Se o chamador solicitou explicitamente um ano letivo e o objeto da turma pertence a outro ano, rejeitar imediatamente
  if (targetAnoParam && resolvedTurmaAno && resolvedTurmaAno !== targetAnoParam) {
    return false
  }
  const tAno = resolvedTurmaAno || targetAnoParam

  const normTNome = norm(tNome)
  const normTId = norm(tId)
  const normTCod = tCod ? norm(tCod) : ''
  const isSegCodeSerie = ['ei', 'ef1', 'ef2', 'em', 'eja'].includes(norm(tSerie))
  const targetSerieKey = (!isSegCodeSerie ? getSerieKey(tSerie) : '') || getSerieKey(tNome)
  const targetSegKey = getSegmentoKey(tSegmento)
  const targetAnoStr = tAno !== undefined && tAno !== null && String(tAno).trim() !== '' ? String(tAno).trim() : ''

  const studentRootAno = String(aluno.anoLetivo || aluno.ano_letivo || aluno.dados?.anoLetivo || aluno.dados?.ano_letivo || '').trim()
  const directTurmaRaw = String(aluno.turma || '').trim()
  const directTurmaObj = (directTurmaRaw && Array.isArray(turmasList) && turmasList.length > 0)
    ? turmasList.find(t => t && (String(t.id) === directTurmaRaw || (t.codigo && String(t.codigo) === directTurmaRaw)))
    : null
  const directTurmaAno = directTurmaObj?.ano ? String(directTurmaObj.ano).trim() : ''
  const effectiveStudentAno = directTurmaAno || studentRootAno
  const hist = aluno.historicoTurmas || aluno.dados?.historicoTurmas

  // Buscar os vínculos ativos para o ano letivo correspondente
  const vinculos = getAlunoVinculosAtivos(aluno, targetAnoStr)

  const isVinculoSkipped = (v: any): boolean => {
    if (!v) return true
    const vStatus = String(v.status || '').trim()
    if (vStatus === 'Inativo' || vStatus === 'Transferido' || vStatus === 'Cancelado' || vStatus === 'Evadido') return true
    if (vStatus !== 'Anterior') return false
    // Se foi marcado como 'Anterior' apenas porque o aluno foi promovido/rematriculado para um ano letivo posterior,
    // o vínculo continua válido para o ano letivo consultado (targetAnoStr).
    if (!targetAnoStr) return true
    const sitNorm = norm(v.situacao || '')
    if (['transferid', 'evadid', 'desistent', 'cancelad', 'trancad', 'inativ'].some(k => sitNorm.includes(k))) {
      return true
    }
    if (!Array.isArray(hist)) return true
    const targetYearNum = Number(targetAnoStr)
    const hasLaterAcademicYear = hist.some((h: any) => {
      if (!h) return false
      const hAno = String(h.anoLetivo || h.ano || '').trim()
      if (!hAno || hAno === targetAnoStr) return false
      const hNum = Number(hAno)
      return !isNaN(targetYearNum) && !isNaN(hNum) ? hNum > targetYearNum : true
    })
    return !hasLaterAcademicYear
  }

  // Se a turma possui ano letivo definido e o aluno não tem vínculos nem ano compatível para esse ano:
  if (targetAnoStr && vinculos.length === 0) {
    if (directTurmaAno && directTurmaAno !== targetAnoStr) {
      return false
    }
    if (Array.isArray(hist) && hist.length > 0 && hist.some((h: any) => String(h?.anoLetivo || h?.ano || '').trim() !== '')) {
      return false
    }
    if (!effectiveStudentAno || effectiveStudentAno !== targetAnoStr) {
      return false
    }
  }

  // 1. Check direct property aluno.turma (somente se ano coincidir)
  const isDirectYearMatch = !targetAnoStr || (
    directTurmaAno
      ? directTurmaAno === targetAnoStr
      : (!Array.isArray(hist) || hist.length === 0 || vinculos.length > 0) && (!studentRootAno || studentRootAno === targetAnoStr)
  )
  const directTurma = directTurmaRaw
  if (isDirectYearMatch && directTurma !== '') {
    const directNorm = norm(directTurma)
    if (normTId && directNorm === normTId) return true
    if (normTCod && directNorm === normTCod) return true
    if (normTNome && directNorm === normTNome) {
      const studentSerieKey = getSerieKey(aluno.serie || aluno.dados?.serie)
      if (!targetSerieKey || !studentSerieKey || targetSerieKey === studentSerieKey) {
        return true
      }
    }
  }

  // 2. Check direct property aluno.turma_nome
  const directTurmaNome = String(aluno.turma_nome || '').trim()
  if (isDirectYearMatch && directTurmaNome !== '') {
    const directNorm = norm(directTurmaNome)
    if (normTNome && directNorm === normTNome) {
      const studentSerieKey = getSerieKey(aluno.serie || aluno.dados?.serie)
      if (!targetSerieKey || !studentSerieKey || targetSerieKey === studentSerieKey) {
        return true
      }
    }
  }

  // 3. Check active vinculos in historicoTurmas & turmasAdicionais
  for (const v of vinculos) {
    if (isVinculoSkipped(v)) continue

    const vAno = String(v.anoLetivo || v.ano || '').trim()
    if (targetAnoStr && vAno && vAno !== targetAnoStr) continue

    const vTurma = String(v.serieTurma || v.turma || v.turmaId || '').trim()
    if (vTurma !== '') {
      const vNorm = norm(vTurma)
      if (normTId && vNorm === normTId) return true
      if (normTCod && vNorm === normTCod) return true
      if (normTNome && vNorm === normTNome) {
        const vSerieKey = getSerieKey(v.serie)
        if (!targetSerieKey || !vSerieKey || targetSerieKey === vSerieKey) {
          return true
        }
      }
    }

    if (Array.isArray(v.turmasAdicionais)) {
      for (const sub of v.turmasAdicionais) {
        if (!sub || sub.status === 'Inativo' || sub.status === 'Anterior') continue
        const subTurma = String(sub.serieTurma || sub.turma || sub.nome || '').trim()
        if (subTurma !== '') {
          const subNorm = norm(subTurma)
          if (normTId && subNorm === normTId) return true
          if (normTCod && subNorm === normTCod) return true
          if (normTNome && subNorm === normTNome) return true
        }
      }
    }
  }

  // 4. Dual-Enrollment check for Integral/Intermediário classes!
  const tNormTurno = norm(tTurno)
  const isIntegralTurma = normTNome.includes('integral') || normTNome.includes('intermediario') ||
                          tNormTurno.includes('integral') || tNormTurno.includes('intermediario') ||
                          Boolean(resolvedTurma?.isIntegralIntermediario || resolvedTurma?.dados?.isIntegralIntermediario)

  if (isIntegralTurma) {
    for (const v of vinculos) {
      if (isVinculoSkipped(v)) continue

      // a) Ano Letivo: DEVE coincidir rigorosamente com o ano da turma
      const vAno = String(v.anoLetivo || v.ano || effectiveStudentAno || '').trim()
      if (targetAnoStr && vAno !== targetAnoStr) {
        continue
      }

      // b) Modalidade / Turno Integral: o aluno precisa ser Integral no vínculo ativo deste ano letivo
      const hasExplicitIntegralOnVinculo =
        typeof v.isIntegralIntermediario === 'boolean' ||
        String(v.modalidade || '').trim() !== '' ||
        String(v.turno || '').trim() !== ''
      const isVinculoIntegral = Boolean(
        v.isIntegralIntermediario === true ||
        String(v.modalidade || '').toUpperCase().includes('INTEGRAL') ||
        String(v.modalidade || '').toUpperCase().includes('INTERMEDIARIO') ||
        String(v.turno || '').toLowerCase().includes('integral') ||
        String(v.turno || '').toLowerCase().includes('intermediario') ||
        (!hasExplicitIntegralOnVinculo && (
          aluno.isIntegralIntermediario === true ||
          aluno.dados?.isIntegralIntermediario === true ||
          String(aluno.modalidade || aluno.dados?.modalidade || '').toUpperCase().includes('INTEGRAL')
        ))
      )

      if (!isVinculoIntegral) continue

      // c) Segmento: se a turma tiver segmento definido, deve coincidir
      if (targetSegKey) {
        const vSegmento = v.segmento || aluno.segmento || aluno.dados?.segmento || ''
        const vSegKey = getSegmentoKey(vSegmento)
        if (vSegKey && targetSegKey !== vSegKey) {
          continue
        }
      }

      // d) Série / Ano Escolar: se a turma tiver série definida, deve coincidir
      if (targetSerieKey) {
        const vinculoSerieKey = getSerieKey(v.serie) ||
                                getSerieKey(v.serieTurma) ||
                                getSerieKey(v.turma) ||
                                getSerieKey(aluno.serie) ||
                                getSerieKey(aluno.turma_nome) ||
                                getSerieKey(aluno.turma) ||
                                getSerieKey(aluno.dados?.serie)

        if (!vinculoSerieKey || vinculoSerieKey !== targetSerieKey) {
          continue
        }
      }

      // e) Unidade: se a turma tiver unidade definida, deve coincidir
      if (tUnidade && tUnidade.trim() !== '') {
        const studentUnidade = String(v.unidade || aluno.unidade || aluno.dados?.unidade || '').trim()
        if (studentUnidade && studentUnidade.toLowerCase() !== tUnidade.trim().toLowerCase()) {
          continue
        }
      }

      // Todos os critérios de ano letivo, segmento, série, turno e unidade foram atendidos
      return true
    }
  }

  return false
}

/**
 * Returns array of ALL turmas (IDs and names) that the student currently attends (cursando).
 */
export function getAlunoTurmasCursando(aluno: any, turmas: any[] = [], anoLetivo?: string | number): string[] {
  if (!aluno) return []
  const result = new Set<string>()

  const cursando = getAlunoTurmaCursando(aluno, anoLetivo)
  if (cursando) result.add(cursando)
  if (aluno.turma) result.add(String(aluno.turma))

  if (Array.isArray(turmas) && turmas.length > 0) {
    for (const t of turmas) {
      if (isAlunoCursandoTurma(aluno, t, anoLetivo || t.ano)) {
        if (t.id) result.add(String(t.id))
        if (t.nome) result.add(String(t.nome))
      }
    }
  }

  return Array.from(result)
}

/**
 * Returns array of ALL turmas and groups (IDs and names) that the student belongs to in the academic year.
 */
export function getAlunoTodasTurmasEGrupos(aluno: any, turmas: any[] = [], grupos: any[] = [], anoLetivo?: string | number): string[] {
  if (!aluno) return []
  const result = new Set<string>()

  // 1. Direct properties
  if (aluno.turma) result.add(String(aluno.turma).trim())
  if (aluno.turma_nome) result.add(String(aluno.turma_nome).trim())
  if (aluno.turmaNome) result.add(String(aluno.turmaNome).trim())
  if (aluno.dados?.turma) result.add(String(aluno.dados.turma).trim())
  if (aluno.dados?.turma_nome) result.add(String(aluno.dados.turma_nome).trim())

  // 2. Matching turmas in ERP (isAlunoCursandoTurma)
  if (Array.isArray(turmas) && turmas.length > 0) {
    for (const t of turmas) {
      if (!t) continue
      if (isAlunoCursandoTurma(aluno, t, anoLetivo || t.ano, turmas)) {
        if (t.id != null) result.add(String(t.id).trim())
        if (t.nome) result.add(String(t.nome).trim())
        if (t.codigo) result.add(String(t.codigo).trim())
      }
    }
  }

  // 3. Matching groups in agenda/grupos (alunosIds or synced group of cursando turma)
  if (Array.isArray(grupos) && grupos.length > 0) {
    const cleanStudentId = String(aluno.id || '').replace(/^(a_|_ALU)/, '')
    const anoStr = anoLetivo !== undefined && anoLetivo !== null ? String(anoLetivo).trim() : ''
    for (const g of grupos) {
      if (!g) continue
      const gAno = String(g.ano ?? g.dados?.ano ?? g.anoLetivo ?? g.dados?.anoLetivo ?? '').trim()
      if (anoStr && gAno && gAno !== anoStr) continue

      let aIds = g.alunosIds || g.dados?.alunosIds || []
      if (typeof aIds === 'string') {
        try { aIds = JSON.parse(aIds) } catch { aIds = [] }
      }
      const isMember = (Array.isArray(aIds) ? aIds : []).some(
        (id: any) => String(id).replace(/^(a_|_ALU)/, '') === cleanStudentId
      )
      
      const gNome = g.nome || g.dados?.nome
      const gTurmaRef = resolveTurmaForGrupo(g, turmas, anoLetivo)

      const isCursandoGrupo = gTurmaRef ? isAlunoCursandoTurma(aluno, gTurmaRef, gAno || gTurmaRef.ano || anoLetivo, turmas) : false

      if (isMember || isCursandoGrupo) {
        if (g.id != null) result.add(String(g.id).trim())
        if (gNome) result.add(String(gNome).trim())
      }
    }
  }

  // 4. historicoTurmas (apenas vínculos ativos do ano) & turmasAdicionais
  const vinculosAtivos = getAlunoVinculosAtivos(aluno, anoLetivo)
  if (Array.isArray(vinculosAtivos)) {
    vinculosAtivos.forEach((ht: any) => {
      if (!ht || ht.status === 'Inativo') return
      if (ht.serieTurma) result.add(String(ht.serieTurma).trim())
      if (ht.turma) result.add(String(ht.turma).trim())
      if (Array.isArray(ht.turmasAdicionais)) {
        ht.turmasAdicionais.forEach((sub: any) => {
          if (!sub || sub.status === 'Inativo') return
          if (sub.serieTurma) result.add(String(sub.serieTurma).trim())
          if (sub.turma) result.add(String(sub.turma).trim())
          if (sub.nome) result.add(String(sub.nome).trim())
        })
      }
    })
  }

  // 5. Direct turmasAdicionais on aluno
  const directAdic = aluno.turmasAdicionais || aluno.dados?.turmasAdicionais
  if (Array.isArray(directAdic)) {
    directAdic.forEach((sub: any) => {
      if (!sub) return
      if (typeof sub === 'string') result.add(sub.trim())
      else {
        if (sub.serieTurma) result.add(String(sub.serieTurma).trim())
        if (sub.turma) result.add(String(sub.turma).trim())
        if (sub.nome) result.add(String(sub.nome).trim())
      }
    })
  }

  return Array.from(result).filter(Boolean)
}

/**
 * Retorna array de TODAS as turmas e grupos (IDs, códigos e nomes) aos quais o aluno pertenceu,
 * incluindo turmas ATIVAS e turmas ANTERIORES (históricas).
 * Essencial para buscar no banco todos os conteúdos (comunicados/momentos) que o aluno tem direito de ver.
 */
export function getAlunoTodasTurmasEGruposComHistorico(
  aluno: any,
  turmas: any[] = [],
  grupos: any[] = [],
  anoLetivo?: string | number
): string[] {
  if (!aluno) return []
  const result = new Set<string>()

  // 1. Todas as turmas e grupos ativos
  const ativas = getAlunoTodasTurmasEGrupos(aluno, turmas, grupos, anoLetivo)
  ativas.forEach(t => result.add(t))

  // 2. Todas as turmas históricas do historicoTurmas
  const hist = aluno.historicoTurmas || aluno.dados?.historicoTurmas
  if (Array.isArray(hist)) {
    hist.forEach((ht: any) => {
      if (!ht) return
      if (ht.serieTurma) result.add(String(ht.serieTurma).trim())
      if (ht.turma) result.add(String(ht.turma).trim())
      if (ht.turmaId) result.add(String(ht.turmaId).trim())
      if (ht.turma_id) result.add(String(ht.turma_id).trim())
      if (ht.nome) result.add(String(ht.nome).trim())

      const rawId = ht.serieTurma || ht.turma || ht.turmaId || ht.turma_id
      if (rawId && Array.isArray(turmas)) {
        const found = turmas.find(t => t && (
          String(t.id) === String(rawId) || 
          String(t.codigo) === String(rawId) || 
          t.nome === rawId
        ))
        if (found) {
          if (found.id != null) result.add(String(found.id).trim())
          if (found.nome) result.add(String(found.nome).trim())
          if (found.codigo) result.add(String(found.codigo).trim())
        }
      }

      if (Array.isArray(ht.turmasAdicionais)) {
        ht.turmasAdicionais.forEach((sub: any) => {
          if (!sub) return
          if (sub.serieTurma) result.add(String(sub.serieTurma).trim())
          if (sub.turma) result.add(String(sub.turma).trim())
          if (sub.nome) result.add(String(sub.nome).trim())
        })
      }
    })
  }

  // 3. Grupos vinculados às turmas históricas (isolando por syncId/turmaId para evitar colisão de nomes entre anos)
  if (Array.isArray(grupos) && grupos.length > 0) {
    const rawIds = Array.from(result)
    grupos.forEach(g => {
      if (!g) return
      const gSyncRaw = String(g.dados?.syncId || g.syncId || '').trim()
      const gSyncId = gSyncRaw.replace(/^sync-/, '')
      const gNome = g.dados?.nome || g.nome
      const isSynced = Boolean(gSyncRaw || String(g.id || '').startsWith('sync-'))
      const gTurmaRef = Array.isArray(turmas) && turmas.length > 0 ? resolveTurmaForGrupo(g, turmas, anoLetivo) : null
      const matchesBySyncOrTurmaId = Boolean(
        (gSyncId && rawIds.includes(gSyncId)) ||
        (gTurmaRef && gTurmaRef.id != null && rawIds.includes(String(gTurmaRef.id).trim()))
      )
      const matchesManualGroupByName = Boolean(!isSynced && !gTurmaRef && gNome && rawIds.includes(gNome))

      if (matchesBySyncOrTurmaId || matchesManualGroupByName) {
        if (g.id != null) result.add(String(g.id).trim())
        if (gNome) result.add(String(gNome).trim())
      }
    })
  }

  return Array.from(result).filter(Boolean)
}

/**
 * Normalizes turma/group text for precise, accent-insensitive and formatting-insensitive comparison
 * WITHOUT stripping shift/turno information.
 */
export function normalizeTurmaText(str: any): string {
  if (!str) return ''
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Returns set of active shifts (turnos) for the student based on all active enrollments and groups.
 * ('matutino', 'vespertino', 'noturno', 'integral', 'intermediario')
 */
export function getAlunoTurnosAtivos(aluno: any, turmas: any[] = [], grupos: any[] = [], anoLetivo?: string | number): Set<string> {
  const turnos = new Set<string>()
  if (!aluno) return turnos

  const checkAndAdd = (val: any) => {
    if (!val) return
    const s = String(val).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    if (s.includes('matutino') || s.includes('manha')) turnos.add('matutino')
    if (s.includes('vespertino') || s.includes('tarde')) turnos.add('vespertino')
    if (s.includes('noturno') || s.includes('noite')) turnos.add('noturno')
    if (s.includes('integral')) turnos.add('integral')
    if (s.includes('intermediario')) turnos.add('intermediario')
  }

  // 1. Direct properties on student
  checkAndAdd(aluno.turno)
  checkAndAdd(aluno.turno_nome)
  checkAndAdd(aluno.dados?.turno)
  checkAndAdd(aluno.dados?.turno_nome)
  checkAndAdd(aluno.modalidade)
  checkAndAdd(aluno.dados?.modalidade)
  checkAndAdd(aluno.turma_nome)
  checkAndAdd(aluno.dados?.turma_nome)

  // 2. If student is integral/intermediario
  if (isAlunoIntegralIntermediario(aluno, turmas, grupos, anoLetivo)) {
    turnos.add('integral')
    turnos.add('intermediario')
  }

  // 3. From cursando turmas in ERP
  if (Array.isArray(turmas) && turmas.length > 0) {
    for (const t of turmas) {
      if (t && isAlunoCursandoTurma(aluno, t, anoLetivo || t.ano, turmas)) {
        checkAndAdd(t.turno)
        checkAndAdd(t.dados?.turno)
        checkAndAdd(t.modalidade)
        checkAndAdd(t.dados?.modalidade)
        checkAndAdd(t.nome)
        checkAndAdd(t.dados?.nome)
      }
    }
  }

  // 4. From historicoTurmas & turmasAdicionais (apenas vínculos ativos do ano vigente)
  const hist = aluno.historicoTurmas || aluno.dados?.historicoTurmas
  if (Array.isArray(hist) && hist.length > 0) {
    const vinculosAtivos = getAlunoVinculosAtivos(aluno, anoLetivo)
    vinculosAtivos.forEach((ht: any) => {
      if (!ht || ht.status === 'Inativo' || ht.status === 'Anterior' || ht.status === 'Transferido') return
      checkAndAdd(ht.turno)
      checkAndAdd(ht.modalidade)
      checkAndAdd(ht.serieTurma)
      checkAndAdd(ht.turma)
      if (Array.isArray(ht.turmasAdicionais)) {
        ht.turmasAdicionais.forEach((sub: any) => {
          if (!sub || sub.status === 'Inativo' || sub.status === 'Anterior') return
          checkAndAdd(sub.turno)
          checkAndAdd(sub.modalidade)
          checkAndAdd(sub.serieTurma)
          checkAndAdd(sub.turma)
          checkAndAdd(sub.nome)
        })
      }
    })
  }

  // 5. From agenda_grupos
  if (Array.isArray(grupos) && grupos.length > 0) {
    const cleanStudentId = String(aluno.id || '').replace(/^(a_|_ALU)/, '')
    for (const g of grupos) {
      if (!g) continue
      let aIds = g.alunosIds || g.dados?.alunosIds || []
      if (typeof aIds === 'string') {
        try { aIds = JSON.parse(aIds) } catch { aIds = [] }
      }
      const isMember = (Array.isArray(aIds) ? aIds : []).some(
        (id: any) => String(id).replace(/^(a_|_ALU)/, '') === cleanStudentId
      )
      if (isMember) {
        checkAndAdd(g.nome)
        checkAndAdd(g.dados?.nome)
      }
    }
  }

  return turnos
}

/**
 * Checks if an event target or candidate class/group matches the student's active classes/groups.
 * Enforces strict shift (turno) compatibility so that opposite shifts (e.g. Vespertino vs Matutino)
 * are NEVER conflated or matched.
 */
export function isTurmaOrGroupMatch(
  target: any,
  aluno: any,
  turmas: any[] = [],
  grupos: any[] = [],
  anoLetivo?: string | number
): boolean {
  if (!aluno || !target) return false

  const rawTarget = String(target).trim()
  const targetNorm = normalizeTurmaText(rawTarget)
  if (!targetNorm) return false

  // 1. Universal targets
  if (
    targetNorm === 'todos' ||
    targetNorm === 'toda a escola' ||
    targetNorm === 'todas' ||
    targetNorm === 'todos todos'
  ) {
    return true
  }

  // 2. Academic year targets: TODOS:2026
  if (rawTarget.toLowerCase().startsWith('todos:')) {
    const targetAno = rawTarget.split(':')[1]?.trim()
    if (targetAno) {
      const studentAno = String(anoLetivo || aluno.anoLetivo || aluno.ano_letivo || aluno.dados?.anoLetivo || aluno.dados?.ano_letivo || '').trim()
      if (studentAno && studentAno === targetAno) return true
      if (getAlunoVinculosAtivos(aluno, targetAno).length > 0) return true
      const studentTurmasList = Array.isArray(turmas)
        ? turmas.filter(t => t && isAlunoCursandoTurma(aluno, t, t.ano || anoLetivo, turmas))
        : []
      if (studentTurmasList.some(t => String(t.ano || t.ano_letivo || t.anoLetivo || '').trim() === targetAno)) {
        return true
      }
    }
    return false
  }

  // 3. Shift conflict check!
  const studentTurnos = getAlunoTurnosAtivos(aluno, turmas, grupos, anoLetivo)

  // Resolve matchedTurma / matchedGroup to check shift even if target is numeric code or ID
  const matchedTurmaObj = Array.isArray(turmas)
    ? turmas.find(t => t && (String(t.id) === rawTarget || String(t.codigo) === rawTarget || normalizeTurmaText(t.nome) === targetNorm))
    : null
  const matchedGroupObj = Array.isArray(grupos)
    ? grupos.find(g => g && (String(g.id) === rawTarget || String(g.syncId) === rawTarget || normalizeTurmaText(g.nome || g.dados?.nome) === targetNorm))
    : null

  const isTargetVespertino = targetNorm.includes('vespertino') || targetNorm.includes('tarde') ||
    Boolean(matchedTurmaObj && normalizeTurmaText(matchedTurmaObj.turno || matchedTurmaObj.dados?.turno || matchedTurmaObj.nome).includes('vespertino')) ||
    Boolean(matchedGroupObj && normalizeTurmaText(matchedGroupObj.nome || matchedGroupObj.dados?.nome).includes('vespertino'))

  const isTargetMatutino = targetNorm.includes('matutino') || targetNorm.includes('manha') ||
    Boolean(matchedTurmaObj && normalizeTurmaText(matchedTurmaObj.turno || matchedTurmaObj.dados?.turno || matchedTurmaObj.nome).includes('matutino')) ||
    Boolean(matchedGroupObj && normalizeTurmaText(matchedGroupObj.nome || matchedGroupObj.dados?.nome).includes('matutino'))

  const isTargetNoturno = targetNorm.includes('noturno') || targetNorm.includes('noite') ||
    Boolean(matchedTurmaObj && normalizeTurmaText(matchedTurmaObj.turno || matchedTurmaObj.dados?.turno || matchedTurmaObj.nome).includes('noturno')) ||
    Boolean(matchedGroupObj && normalizeTurmaText(matchedGroupObj.nome || matchedGroupObj.dados?.nome).includes('noturno'))

  // If candidate specifies vespertino and student is NOT vespertino -> STRICT REJECTION
  if (isTargetVespertino && !studentTurnos.has('vespertino')) {
    return false
  }
  // If candidate specifies matutino and student is NOT matutino -> STRICT REJECTION
  if (isTargetMatutino && !studentTurnos.has('matutino')) {
    return false
  }
  // If candidate specifies noturno and student is NOT noturno -> STRICT REJECTION
  if (isTargetNoturno && !studentTurnos.has('noturno')) {
    return false
  }

  // 4. Exact ID or Code match or Normalized Name match
  const studentTurmasEGrupos = getAlunoTodasTurmasEGrupos(aluno, turmas, grupos, anoLetivo)
  for (const item of studentTurmasEGrupos) {
    if (rawTarget === item || rawTarget.toLowerCase() === item.toLowerCase()) {
      return true
    }
    const itemNorm = normalizeTurmaText(item)
    if (targetNorm === itemNorm) {
      return true
    }
  }

  // 5. Matching via turmas list if target is ID, code, or name of a turma
  if (Array.isArray(turmas) && turmas.length > 0) {
    const matchedTurma = turmas.find(t => 
      t && (
        String(t.id) === rawTarget || 
        String(t.codigo) === rawTarget || 
        normalizeTurmaText(t.nome) === targetNorm
      )
    )
    if (matchedTurma) {
      const tTurnoNorm = normalizeTurmaText(matchedTurma.turno || matchedTurma.dados?.turno)
      if (tTurnoNorm.includes('vespertino') && !studentTurnos.has('vespertino')) return false
      if (tTurnoNorm.includes('matutino') && !studentTurnos.has('matutino')) return false
      if (tTurnoNorm.includes('noturno') && !studentTurnos.has('noturno')) return false

      if (isAlunoCursandoTurma(aluno, matchedTurma, matchedTurma.ano || anoLetivo, turmas)) {
        return true
      }
    }
  }

  // 6. Matching via agenda_grupos if target is ID or name of a group
  if (Array.isArray(grupos) && grupos.length > 0) {
    const cleanStudentId = String(aluno.id || '').replace(/^(a_|_ALU)/, '')
    const anoStr = anoLetivo !== undefined && anoLetivo !== null ? String(anoLetivo).trim() : ''
    const matchedGroup = grupos.find(g => {
      if (!g) return false
      const gAno = String(g.ano ?? g.dados?.ano ?? g.anoLetivo ?? g.dados?.anoLetivo ?? '').trim()
      if (anoStr && gAno && gAno !== anoStr) return false
      return (
        String(g.id) === rawTarget ||
        normalizeTurmaText(g.nome || g.dados?.nome) === targetNorm
      )
    })
    if (matchedGroup) {
      let aIds = matchedGroup.alunosIds || matchedGroup.dados?.alunosIds || []
      if (typeof aIds === 'string') {
        try { aIds = JSON.parse(aIds) } catch { aIds = [] }
      }
      const isMember = (Array.isArray(aIds) ? aIds : []).some(
        (id: any) => String(id).replace(/^(a_|_ALU)/, '') === cleanStudentId
      )
      if (isMember) return true

      const gAno = String(matchedGroup.ano ?? matchedGroup.dados?.ano ?? '').trim()
      const gTurmaRef = resolveTurmaForGrupo(matchedGroup, turmas, gAno || anoLetivo)
      if (gTurmaRef && isAlunoCursandoTurma(aluno, gTurmaRef, gAno || gTurmaRef.ano || anoLetivo, turmas)) {
        return true
      }
    }
  }

  return false
}

/**
 * Returns array of clean, human-readable class and group names for UI display.
 * Filters out raw UUIDs, numeric IDs, and synthetic 'sync-' prefixes.
 */
export function getAlunoNomesTurmasEGrupos(aluno: any, turmas: any[] = [], grupos: any[] = [], anoLetivo?: string | number): string[] {
  if (!aluno) return []
  const namesSet = new Set<string>()

  // 1. Turmas no ERP que o aluno cursa ou possui ID/código vinculado
  if (Array.isArray(turmas) && turmas.length > 0) {
    const rawTurma = String(aluno.turma || aluno.dados?.turma || '').trim()
    turmas.forEach((t: any) => {
      if (!t) return
      if (isAlunoCursandoTurma(aluno, t, anoLetivo || t.ano, turmas)) {
        if (t.nome) namesSet.add(String(t.nome).trim())
      }
      if (rawTurma && (String(t.id).trim() === rawTurma || String(t.codigo || '').trim() === rawTurma || String(t.dados?.codigo || '').trim() === rawTurma)) {
        if (t.nome) namesSet.add(String(t.nome).trim())
      }
    })
  }

  // 2. Grupos em agenda/grupos onde o aluno é membro direto
  if (Array.isArray(grupos) && grupos.length > 0) {
    const cleanStudentId = String(aluno.id || '').replace(/^(a_|_ALU)/, '')
    grupos.forEach((g: any) => {
      let aIds = g.alunosIds || g.dados?.alunosIds || []
      if (typeof aIds === 'string') {
        try { aIds = JSON.parse(aIds) } catch { aIds = [] }
      }
      const isMember = (Array.isArray(aIds) ? aIds : []).some(
        (id: any) => String(id).replace(/^(a_|_ALU)/, '') === cleanStudentId
      )
      const gNome = g.nome || g.dados?.nome
      if (isMember && gNome) {
        namesSet.add(String(gNome).trim())
      }
    })
  }

  // 3. Propriedade direta aluno.turma_nome se for um texto legível
  if (aluno.turma_nome && isNaN(Number(aluno.turma_nome)) && !/^[0-9a-fA-F-]{10,}$/.test(aluno.turma_nome)) {
    namesSet.add(String(aluno.turma_nome).trim())
  }
  if (aluno.dados?.turma_nome && isNaN(Number(aluno.dados.turma_nome)) && !/^[0-9a-fA-F-]{10,}$/.test(aluno.dados.turma_nome)) {
    namesSet.add(String(aluno.dados.turma_nome).trim())
  }

  // 4. historicoTurmas (apenas vínculos ativos do ano) & turmas adicionais (ex: Integral)
  const vinculosAtivos = getAlunoVinculosAtivos(aluno, anoLetivo)
  if (Array.isArray(vinculosAtivos)) {
    vinculosAtivos.forEach((ht: any) => {
      if (!ht || ht.status === 'Inativo') return
      const htName = ht.serieTurma || ht.turma || ht.nome
      if (htName && isNaN(Number(htName)) && !/^[0-9a-fA-F-]{10,}$/.test(htName)) {
        namesSet.add(String(htName).trim())
      }
      if (Array.isArray(ht.turmasAdicionais)) {
        ht.turmasAdicionais.forEach((sub: any) => {
          if (!sub || sub.status === 'Inativo') return
          const subName = sub.nome || sub.serieTurma || sub.turma
          if (subName && isNaN(Number(subName)) && !/^[0-9a-fA-F-]{10,}$/.test(subName)) {
            namesSet.add(String(subName).trim())
          }
        })
      }
    })
  }

  // 5. Turmas adicionais diretas
  const directAdic = aluno.turmasAdicionais || aluno.dados?.turmasAdicionais
  if (Array.isArray(directAdic)) {
    directAdic.forEach((sub: any) => {
      if (!sub) return
      const subName = typeof sub === 'string' ? sub : (sub.nome || sub.serieTurma || sub.turma)
      if (subName && isNaN(Number(subName)) && !/^[0-9a-fA-F-]{10,}$/.test(subName)) {
        namesSet.add(String(subName).trim())
      }
    })
  }

  // Filtrar e limpar nomes inválidos / IDs técnicos
  const rawList = Array.from(namesSet).filter(n => {
    if (!n) return false
    const s = n.toLowerCase().trim()
    if (s.startsWith('sync-') || s === 'sync') return false
    if (/^[0-9a-f]{8}-[0-9a-f]{4}/i.test(n)) return false
    if (/^\d+$/.test(n)) return false
    if (s === String(aluno.id || '').toLowerCase()) return false
    return true
  })

  // Deduplicar nomes equivalentes mantendo o formato mais informativo
  const uniqueList: string[] = []
  const seenNorms = new Set<string>()
  for (const name of rawList) {
    const norm = normalizeTurmaText(name)
    if (!seenNorms.has(norm)) {
      seenNorms.add(norm)
      uniqueList.push(name)
    }
  }

  return uniqueList
}

/**
 * Checks whether a student is enrolled in any Integral or Intermediário class, group, or modalidade.
 */
export function isAlunoIntegralIntermediario(aluno: any, turmas: any[] = [], grupos: any[] = [], anoLetivo?: string | number): boolean {
  if (!aluno) return false;

  // Alunos inativos não são contabilizados como integral
  const status = String(aluno.status || '').toLowerCase();
  if (['inativo', 'inativa', 'evadido', 'transferido', 'cancelado'].includes(status)) return false;

  const targetAnoStr = anoLetivo !== undefined && anoLetivo !== null && String(anoLetivo).trim() !== '' ? String(anoLetivo).trim() : '';
  const studentAno = String(aluno.anoLetivo || aluno.ano_letivo || aluno.dados?.anoLetivo || aluno.dados?.ano_letivo || '').trim();

  const hist = aluno.historicoTurmas || aluno.dados?.historicoTurmas;
  const hasHist = Array.isArray(hist) && hist.length > 0;

  if (hasHist) {
    // Quando o aluno possui histórico de turmas estruturado:
    // Apenas o vínculo ATUAL / CURSANDO (último vínculo ativo do ano vigente) define a modalidade do aluno.
    // Vínculos anteriores (histórico anterior) NÃO devem contabilizar o aluno como integral/intermediário!
    let vinculosAtivos: any[] = [];
    if (targetAnoStr) {
      const matchingYear = hist.filter((h: any) => String(h.anoLetivo || h.ano || '').trim() === targetAnoStr);
      if (matchingYear.length > 0) {
        vinculosAtivos = [matchingYear[matchingYear.length - 1]];
      } else {
        if (studentAno && studentAno !== targetAnoStr) {
          return false;
        }
      }
    }
    if (vinculosAtivos.length === 0) {
      if (!targetAnoStr) {
        vinculosAtivos = [hist[hist.length - 1]];
      } else {
        return false;
      }
    }

    for (const v of vinculosAtivos) {
      if (!v || v.status === 'Inativo' || v.status === 'Anterior' || v.status === 'Transferido') continue;

      const vMod = String(v.modalidade || '').toUpperCase();
      if (
        v.isIntegralIntermediario === true || 
        vMod === 'INTEGRAL/INTERMEDIÁRIO' || 
        vMod === 'INTEGRAL' || 
        vMod.includes('INTEGRAL') || 
        vMod.includes('INTERMEDI')
      ) {
        return true;
      }

      const vTurno = String(v.turno || '').toLowerCase();
      if (vTurno.includes('integral') || vTurno.includes('intermediario') || vTurno.includes('intermediário')) {
        return true;
      }

      if (Array.isArray(v.turmasAdicionais)) {
        for (const sub of v.turmasAdicionais) {
          if (!sub || sub.status === 'Inativo' || sub.status === 'Anterior') continue;
          const subMod = String(sub.modalidade || '').toUpperCase();
          if (
            sub.isIntegralIntermediario === true || 
            subMod === 'INTEGRAL/INTERMEDIÁRIO' || 
            subMod === 'INTEGRAL' || 
            subMod.includes('INTEGRAL') || 
            subMod.includes('INTERMEDI')
          ) {
            return true;
          }
          const subSt = String(sub.serieTurma || sub.turma || sub.nome || '').toLowerCase();
          if ((subSt.includes('integral') || subSt.includes('intermediario')) && !subSt.includes('matutino') && !subSt.includes('vespertino')) {
            return true;
          }
        }
      }

      if (Array.isArray(turmas) && turmas.length > 0) {
        const vTurmaId = String(v.serieTurma || v.turma || v.turmaId || '').trim();
        if (vTurmaId) {
          const tObj = turmas.find((t: any) => String(t.id) === vTurmaId || String(t.codigo) === vTurmaId || String(t.nome).trim() === vTurmaId);
          if (tObj) {
            const tNome = String(tObj.nome || tObj.dados?.nome || '').toLowerCase();
            const tTurno = String(tObj.turno || tObj.dados?.turno || '').toLowerCase();
            const tMod = String(tObj.modalidade || tObj.dados?.modalidade || '').toLowerCase();
            if (
              tTurno.includes('integral') || tTurno.includes('intermediario') || tTurno.includes('intermediário') ||
              tMod.includes('integral') || tMod.includes('intermediario') || tMod.includes('intermediário') ||
              ((tNome.includes('integral') || tNome.includes('intermediario')) && !tNome.includes('matutino') && !tNome.includes('vespertino'))
            ) {
              return true;
            }
          }
        }
      }
    }

    if (Array.isArray(grupos) && grupos.length > 0) {
      const cleanStudentId = String(aluno.id || '').replace(/^(a_|_ALU)/, '');
      for (const g of grupos) {
        const gAno = String(g?.ano ?? g?.dados?.ano ?? g?.anoLetivo ?? g?.dados?.anoLetivo ?? '').trim();
        if (targetAnoStr && gAno && gAno !== targetAnoStr) continue;
        let aIds = g.alunosIds || g.dados?.alunosIds || [];
        if (typeof aIds === 'string') {
          try { aIds = JSON.parse(aIds); } catch { aIds = []; }
        }
        const isMember = (Array.isArray(aIds) ? aIds : []).some(
          (id: any) => String(id).replace(/^(a_|_ALU)/, '') === cleanStudentId
        );
        const gNome = String(g.nome || g.dados?.nome || '').toLowerCase();
        if (isMember && (gNome.includes('integral') || gNome.includes('intermediario') || gNome.includes('intermediário'))) {
          return true;
        }
      }
    }

    // Se possui histórico de turmas e o vínculo atual não é integral, NÃO é integral.
    // Campos legados na raiz do aluno não devem sobrepor o vínculo ativo.
    return false;
  }

  // Se não possui histórico de turmas mas um ano específico foi solicitado e o aluno é de outro ano:
  if (targetAnoStr && studentAno && studentAno !== targetAnoStr) {
    return false;
  }

  // 1. Explicit true flag on student (quando NÃO possui histórico estruturado)
  if (aluno.isIntegralIntermediario === true || aluno.dados?.isIntegralIntermediario === true) return true;

  const directTurno = String(aluno.turno || aluno.turno_nome || aluno.dados?.turno || '').toLowerCase();
  if (directTurno.includes('integral') || directTurno.includes('intermediario') || directTurno.includes('intermediário')) return true;

  const directModalidade = String(aluno.modalidade || aluno.dados?.modalidade || '').toLowerCase();
  if (directModalidade.includes('integral') || directModalidade.includes('intermediario') || directModalidade.includes('intermediário')) return true;

  // 2. Active turmas for student (quando não tem histórico)
  if (Array.isArray(turmas) && turmas.length > 0) {
    for (const t of turmas) {
      if (isAlunoCursandoTurma(aluno, t, anoLetivo || t.ano)) {
        const tNome = String(t.nome || t.dados?.nome || '').toLowerCase();
        const tTurno = String(t.turno || t.dados?.turno || '').toLowerCase();
        const tMod = String(t.modalidade || t.dados?.modalidade || '').toLowerCase();
        if (
          tTurno.includes('integral') || tTurno.includes('intermediario') || tTurno.includes('intermediário') ||
          tMod.includes('integral') || tMod.includes('intermediario') || tMod.includes('intermediário') ||
          ((tNome.includes('integral') || tNome.includes('intermediario')) && !tNome.includes('matutino') && !tNome.includes('vespertino'))
        ) {
          return true;
        }
      }
    }
  }

  // 3. Matching active groups in agenda/grupos (quando não tem histórico)
  if (Array.isArray(grupos) && grupos.length > 0) {
    const cleanStudentId = String(aluno.id || '').replace(/^(a_|_ALU)/, '');
    for (const g of grupos) {
      const gAno = String(g?.ano ?? g?.dados?.ano ?? g?.anoLetivo ?? g?.dados?.anoLetivo ?? '').trim();
      if (targetAnoStr && gAno && gAno !== targetAnoStr) continue;
      let aIds = g.alunosIds || g.dados?.alunosIds || [];
      if (typeof aIds === 'string') {
        try { aIds = JSON.parse(aIds); } catch { aIds = []; }
      }
      const isMember = (Array.isArray(aIds) ? aIds : []).some(
        (id: any) => String(id).replace(/^(a_|_ALU)/, '') === cleanStudentId
      );
      const gNome = String(g.nome || g.dados?.nome || '').toLowerCase();
      if (isMember && (gNome.includes('integral') || gNome.includes('intermediario') || gNome.includes('intermediário'))) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Returns the Turno display string for the student card.
 * If the student belongs to any Integral or Intermediário class/group, returns 'Integral/Intermediário'.
 */
export function getAlunoTurnoDisplay(aluno: any, turmas: any[] = [], grupos: any[] = [], anoLetivo?: string | number): string {
  if (!aluno) return 'Vespertino';
  if (isAlunoIntegralIntermediario(aluno, turmas, grupos, anoLetivo)) {
    return 'Integral/Intermediário';
  }
  if (aluno.turno_nome) return aluno.turno_nome;
  if (aluno.turno && aluno.turno.trim() !== '') return aluno.turno;
  const turmaObj = (turmas || []).find((t: any) => t && (String(t.id) === String(aluno.turma) || String(t.codigo) === String(aluno.turma) || String(t.nome) === String(aluno.turma)));
  return turmaObj?.turno || 'Vespertino';
}

/**
 * Auxiliary conversion from Roman numerals to Arabic number (I-VI).
 */
export function romanToNumber(r: string): number | null {
  if (!r) return null
  const map: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 }
  return map[r.toUpperCase()] ?? null
}

export function parseNumberOrRoman(str: string): number {
  if (!str) return 1
  const trimmed = str.trim().toUpperCase()
  const num = parseInt(trimmed, 10)
  if (!isNaN(num)) return num
  return romanToNumber(trimmed) || 1
}

export function getTurmaString(t: any): string {
  if (!t) return ''
  if (typeof t === 'string') return t
  return `${t.nome || t.title || t.turma || t.label || ''} ${t.serie || t.dados?.serie || ''} ${t.categoria || ''}`
}

export function getTurnoWeight(str: string): number {
  const s = (str || '').toUpperCase()
  if (s.includes('MATUTINO') || s.includes('MANHÃ') || s.includes('MANHA')) return 1
  if (s.includes('VESPERTINO') || s.includes('TARDE')) return 2
  if (s.includes('NOTURNO') || s.includes('NOITE')) return 3
  if (s.includes('INTEGRAL') || s.includes('INTERMEDIÁRIO') || s.includes('INTERMEDIARIO')) return 4
  return 5
}

/**
 * Calculates a numerical pedagogical weight for a class/turma/grupo so they can be
 * sorted strictly in school grade order (Infantil -> Fund 1 -> Fund 2 -> Médio -> Equipe/Outros).
 */
export function getTurmaSerieWeight(t: any): number {
  if (!t) return 900
  if (t?.isEquipeEscolar) return 990
  const raw = getTurmaString(t)
  const str = raw.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

  if (str.includes('EQUIPE ESCOLAR')) return 990

  // 1. Berçário
  if (str.includes('BERCARIO')) {
    const m = str.match(/BERCARIO\s*([IVX\d]+)?/)
    const num = m && m[1] ? parseNumberOrRoman(m[1]) : 1
    return 10 + num
  }

  // 2. Maternal
  if (str.includes('MATERNAL')) {
    const m = str.match(/MATERNAL\s*([IVX\d]+)?/)
    const num = m && m[1] ? parseNumberOrRoman(m[1]) : 1
    return 20 + num
  }

  // 3. Jardim
  if (str.includes('JARDIM')) {
    const m = str.match(/JARDIM\s*([IVX\d]+)?/)
    const num = m && m[1] ? parseNumberOrRoman(m[1]) : 1
    return 30 + num
  }

  // 4. Pré-Escola
  if (str.includes('PRE') || str.includes('PRE-ESCOLA') || str.includes('PRE ESCOLA')) {
    const m = str.match(/PRE(?:-|\s)*ESCOLA\s*([IVX\d]+)?/) || str.match(/PRE\s*([IVX\d]+)?/)
    const num = m && m[1] ? parseNumberOrRoman(m[1]) : 1
    return 40 + num
  }

  // 5. Níveis da Educação Infantil (ex: NÍVEL 1, NÍVEL 2, NÍVEL 4, NÍVEL 5)
  const nivelMatch = str.match(/NIVEL\s*(\d+)/)
  if (nivelMatch) {
    return 50 + parseInt(nivelMatch[1], 10)
  }

  // 6. Ensino Médio (prioridade antes de fundamental para casos como '1º ANO MÉDIO' ou '1ª SÉRIE')
  const isMedio = str.includes('MEDIO') || str.includes('E.M') || /\bEM\b/.test(str) || str.includes('SERIE')
  if (isMedio) {
    const serieMatch = str.match(/(\d+)[ªºa-z]?\s*(?:SERIE|ANO|MEDIO)/) || str.match(/(?:SERIE|ANO|MEDIO)\s*(\d+)/)
    if (serieMatch) {
      return 200 + parseInt(serieMatch[1], 10)
    }
    if (str.includes('TERCEIRAO')) return 203
    if (str.includes('PRE-VESTIBULAR') || str.includes('PRE VESTIBULAR') || /\bPV\b/.test(str)) return 204
    if (str.includes('EXTENSIVO')) return 205
    return 200
  }

  // 7. Anos do Ensino Fundamental (ex: 1º ANO, 2º ANO, ..., 9º ANO)
  const anoMatch = str.match(/(\d+)[ºªa-z]?\s*ANO/)
  if (anoMatch) {
    return 100 + parseInt(anoMatch[1], 10)
  }

  // 8. Fallback por número no início do nome
  const anyNumMatch = str.match(/^(\d+)/)
  if (anyNumMatch) {
    return 300 + parseInt(anyNumMatch[1], 10)
  }

  return 900
}

/**
 * Comparator function to sort classes/groups strictly in school grade order.
 * Order: Infantil (Berçário -> Maternal -> Jardim -> Pré -> Níveis 1..5)
 *      -> Fundamental I (1º Ano .. 5º Ano)
 *      -> Fundamental II (6º Ano .. 9º Ano)
 *      -> Ensino Médio (1ª Série .. 3ª Série / Terceirão)
 * Tie-breaker 1: Turma letter (e.g. 8º Ano A before 8º Ano B)
 * Tie-breaker 2: Shift (Matutino -> Vespertino -> Noturno -> Integral)
 * Tie-breaker 3: Alphabetical localeCompare
 */
export function compareTurmasBySerie(a: any, b: any): number {
  const wA = getTurmaSerieWeight(a)
  const wB = getTurmaSerieWeight(b)
  if (wA !== wB) return wA - wB

  // Desempate por letra da turma (ex: 8º ANO A vs 8º ANO B)
  const strA = getTurmaString(a).toUpperCase()
  const strB = getTurmaString(b).toUpperCase()

  const letterMatchA = strA.match(/(?:ANO|S[ÉE]RIE|N[ÍI]VEL\s*\d+)\s+([A-Z])\b/)
  const letterMatchB = strB.match(/(?:ANO|S[ÉE]RIE|N[ÍI]VEL\s*\d+)\s+([A-Z])\b/)
  const letterA = letterMatchA ? letterMatchA[1] : ''
  const letterB = letterMatchB ? letterMatchB[1] : ''
  if (letterA && letterB && letterA !== letterB) {
    return letterA.localeCompare(letterB)
  }

  // Desempate por Turno (Matutino -> Vespertino -> Noturno -> Integral)
  const tA = getTurnoWeight(strA)
  const tB = getTurnoWeight(strB)
  if (tA !== tB) return tA - tB

  const nomeA = a?.nome || a?.title || a?.turma || strA
  const nomeB = b?.nome || b?.title || b?.turma || strB
  return String(nomeA).localeCompare(String(nomeB), 'pt-BR', { numeric: true, sensitivity: 'base' })
}

/**
 * Rigorously checks whether a given momento is visible to a specific student.
 * Ensures moments targeted to specific students, classes or groups only appear for them.
 */
export function canStudentViewMomento(
  momento: any,
  cleanAlunoId: string,
  studentTurmaNames: Set<string> | string[],
  studentTurmaIds: Set<string> | string[],
  studentGroupNames: Set<string> | string[] = [],
  studentGroupIds: Set<string> | string[] = [],
  aluno?: any,
  turmasList?: any[]
): boolean {
  if (!momento) return false;
  const d = momento.dados || momento;

  const cleanTokenId = (x: any) =>
    String(x ?? '')
      .replace(/^(?:t_|g_|sync-)+/i, '')
      .trim()
      .toLowerCase();

  const tClassesSet = new Set(
    (Array.isArray(studentTurmaNames) ? studentTurmaNames : Array.from(studentTurmaNames))
      .map(s => String(s).toLowerCase().trim())
      .filter(Boolean)
  );
  const tClassesNormSet = new Set(Array.from(tClassesSet).map(s => normalizeTurmaText(s)).filter(Boolean));
  const tIdsSet = new Set(
    (Array.isArray(studentTurmaIds) ? studentTurmaIds : Array.from(studentTurmaIds))
      .map(cleanTokenId)
      .filter(Boolean)
  );
  const gNamesSet = new Set(
    (Array.isArray(studentGroupNames) ? studentGroupNames : Array.from(studentGroupNames))
      .map(s => String(s).toLowerCase().trim())
      .filter(Boolean)
  );
  const gNamesNormSet = new Set(Array.from(gNamesSet).map(s => normalizeTurmaText(s)).filter(Boolean));
  const gIdsSet = new Set(
    (Array.isArray(studentGroupIds) ? studentGroupIds : Array.from(studentGroupIds))
      .map(cleanTokenId)
      .filter(Boolean)
  );

  const targetClasses: string[] = [
    ...(d.targetClasses || []),
    ...(d.turmas || [])
  ].map((x: any) => String(x).trim().toLowerCase()).filter(Boolean);

  const targetClassesIds: string[] = Array.from(new Set([
    ...(d.targetClassesIds || []),
    ...(d.turmasIds || [])
  ].map(cleanTokenId).filter(Boolean)));

  const alunosIds: string[] = [
    ...(d.alunosIds || []),
    ...(d.targetStudents || [])
  ].map((x: any) => String(x).replace(/^(a_|_ALU)/, '').trim()).filter(Boolean);

  const grupos: string[] = [
    ...(d.grupos || []),
    ...(d.targetGrupos || []),
    ...(d.dados?.grupos || []),
    ...(d.dados?.targetGrupos || [])
  ].map((x: any) => String(x).trim().toLowerCase()).filter(Boolean);

  const gruposIds: string[] = Array.from(new Set([
    ...(d.gruposIds || []),
    ...(d.dados?.gruposIds || [])
  ].map(cleanTokenId).filter(Boolean)));

  const funcionariosIds: string[] = [
    ...(d.funcionariosIds || []),
    ...(d.colaboradoresIds || [])
  ].map((x: any) => String(x).replace(/^f_?/, '').trim().toLowerCase()).filter(Boolean);

  // 1. Momento global para toda a escola (ou filtrado por ano letivo: "todos:2027")
  const todosAnoTarget = targetClasses.find(tc => tc.startsWith('todos:'));
  const isGlobal = !todosAnoTarget && (
    targetClasses.some(tc => ['todos', 'toda a escola', 'todas', 'todas as turmas', 'institucional'].includes(tc)) ||
    d.destino === 'todos'
  );
  if (isGlobal) return true;

  if (todosAnoTarget) {
    const targetAno = todosAnoTarget.split(':')[1]?.trim();
    if (targetAno && aluno) {
      const vinculos = getAlunoVinculosComPeriodo(aluno, undefined, turmasList);
      const hasYearVinculo = vinculos.some(v => String(v.anoLetivo || '').trim() === targetAno);
      const hasCursandoInYear = Array.isArray(turmasList) && turmasList.some(
        t => t && String(t.ano || t.anoLetivo || '').trim() === targetAno && isAlunoCursandoTurma(aluno, t, targetAno, turmasList)
      );
      if (hasYearVinculo || hasCursandoInYear) return true;
      return false;
    }
    return true;
  }

  // 2. O aluno foi marcado explicitamente na lista de alunos?
  if (cleanAlunoId && alunosIds.includes(cleanAlunoId)) {
    return true;
  }

  const hasExplicitIds = targetClassesIds.length > 0 || gruposIds.length > 0;
  const allExplicitIds = Array.from(new Set([...targetClassesIds, ...gruposIds]));
  const matchedTurmaIdsById = allExplicitIds.filter(id => tIdsSet.has(id));
  const matchedGroupIdsById = allExplicitIds.filter(id => gIdsSet.has(id));

  const resolvesToKnownTurma = (idStr: string): boolean => {
    if (!Array.isArray(turmasList) || turmasList.length === 0) return tIdsSet.has(idStr);
    return turmasList.some(t => t && (cleanTokenId(t.id) === idStr || (t.codigo && cleanTokenId(t.codigo) === idStr)));
  };

  // 3. Se o momento tiver alunos específicos marcados (alunosIds não vazio)
  // e este aluno NÃO estiver na lista:
  // Só pode ver se a turma inteira dele foi explicitamente incluída em targetClassesIds/targetClasses
  if (alunosIds.length > 0) {
    if (hasExplicitIds) {
      if (matchedTurmaIdsById.length === 0 && matchedGroupIdsById.length === 0) {
        return false;
      }
      if (aluno) {
        const mDate = momento.data || momento.created_at || d.date || d.created_at;
        const turmaIdsToValidate = Array.from(new Set([
          ...matchedTurmaIdsById,
          ...matchedGroupIdsById.filter(resolvesToKnownTurma)
        ]));
        if (mDate && turmaIdsToValidate.length > 0) {
          const anyValid = turmaIdsToValidate.some(id => canStudentReceiveTurmaContent(aluno, id, mDate, turmasList));
          if (!anyValid) return false;
        }
      }
      return true;
    }

    const matchedNames = Array.from(tClassesSet).filter(stn =>
      targetClasses.some(tc => tc === stn || normalizeTurmaText(tc) === normalizeTurmaText(stn))
    );
    if (matchedNames.length > 0) {
      if (aluno) {
        const mDate = momento.data || momento.created_at || d.date || d.created_at;
        if (mDate) {
          const anyValid = matchedNames.some(tc => canStudentReceiveTurmaContent(aluno, tc, mDate, turmasList));
          if (!anyValid) return false;
        }
      }
      return true;
    }
    return false; // Alunos específicos marcados e o aluno não é um deles!
  }

  // 4. Se o momento não tiver NENHUM destinatário (vazio), não exibir para ninguém
  if (targetClasses.length === 0 && targetClassesIds.length === 0 && grupos.length === 0 && gruposIds.length === 0 && alunosIds.length === 0) {
    return false;
  }

  // 5. Momentos exclusivos de equipe escolar / funcionários (sem nenhuma turma nem grupo do aluno)
  const isStaffOnlyTarget = (targetClasses.length > 0 && targetClasses.every(tc =>
    ['equipe escolar', 'funcionários', 'colaboradores', 'direção', 'coordenação', 'secretaria', 'financeiro'].some(s => tc.toLowerCase().includes(s))
  )) || (targetClasses.length === 0 && targetClassesIds.length === 0 && grupos.length === 0 && gruposIds.length === 0 && funcionariosIds.length > 0);

  if (isStaffOnlyTarget) {
    return false;
  }

  // 6. Se o momento especificou targetClassesIds ou gruposIds explícitos, exigir match estrito por ID!
  // Nunca vazar por nome para turmas homônimas de outro ano letivo (ex: 2026 vs 2027).
  if (hasExplicitIds) {
    if (matchedTurmaIdsById.length === 0 && matchedGroupIdsById.length === 0) {
      return false;
    }
    if (aluno) {
      const mDate = momento.data || momento.created_at || d.date || d.created_at;
      const turmaIdsToValidate = Array.from(new Set([
        ...matchedTurmaIdsById,
        ...matchedGroupIdsById.filter(resolvesToKnownTurma)
      ]));
      if (mDate && turmaIdsToValidate.length > 0) {
        const anyValid = turmaIdsToValidate.some(id => canStudentReceiveTurmaContent(aluno, id, mDate, turmasList));
        if (!anyValid) return false;
      }
    }
    return true;
  }

  // 7. Fallback legado (somente momentos antigos sem targetClassesIds/gruposIds): match exato normalizado por nome
  const matchedLegacyClassNames = targetClasses.filter(tc => {
    const tcNorm = normalizeTurmaText(tc);
    return tClassesSet.has(tc) || (tcNorm && tClassesNormSet.has(tcNorm));
  });

  const matchedLegacyGroupNames = [...grupos, ...targetClasses].filter(g => {
    const gNorm = normalizeTurmaText(g);
    return gNamesSet.has(g) || (gNorm && gNamesNormSet.has(gNorm));
  });

  if (matchedLegacyClassNames.length > 0 || matchedLegacyGroupNames.length > 0) {
    if (aluno) {
      const mDate = momento.data || momento.created_at || d.date || d.created_at;
      if (mDate && matchedLegacyClassNames.length > 0) {
        const anyValid = matchedLegacyClassNames.some(tc => canStudentReceiveTurmaContent(aluno, tc, mDate, turmasList));
        if (!anyValid) return false;
      }
    }
    return true;
  }

  return false;
}

/**
 * Checks whether a turma object represents an Integral/Intermediário class.
 */
export function isTurmaIntegral(turma: any): boolean {
  if (!turma || typeof turma !== 'object') return false
  const tNome = String(turma.nome || turma.dados?.nome || '').toLowerCase()
  const tTurno = String(turma.turno || turma.dados?.turno || '').toLowerCase()
  const tMod = String(turma.modalidade || turma.dados?.modalidade || '').toLowerCase()
  return Boolean(
    turma.isIntegralIntermediario ||
    turma.dados?.isIntegralIntermediario ||
    tTurno.includes('integral') ||
    tTurno.includes('intermedi') ||
    tMod.includes('integral') ||
    tMod.includes('intermedi') ||
    ((tNome.includes('integral') || tNome.includes('intermedi')) && !tNome.includes('matutino') && !tNome.includes('vespertino'))
  )
}

/**
 * Resolves the exact ERP class (`turma`) for a digital group (`agenda_grupos`).
 * Prioritizes `syncId` / `id` and strictly isolates by academic year (`ano`)
 * so classes with identical names across different years (e.g. 2026 vs 2027) never collide.
 */
export function resolveTurmaForGrupo(
  grupo: any,
  turmasList: any[] = [],
  fallbackAno?: string | number | null
): any | null {
  if (!grupo || !Array.isArray(turmasList) || turmasList.length === 0) return null
  const isEquipe = Boolean(
    grupo.isEquipeEscolar ||
    grupo.dados?.isEquipeEscolar ||
    String(grupo.ano ?? grupo.dados?.ano ?? '').trim().toLowerCase() === 'equipe escolar'
  )
  if (isEquipe) return null

  const syncRaw = grupo.syncId ?? grupo.dados?.syncId ?? (String(grupo.id || '').startsWith('sync-') ? String(grupo.id) : '')
  const turmaId = syncRaw ? String(syncRaw).replace(/^sync-/, '').trim() : ''
  const gTurmaId = String(grupo.turma_id ?? grupo.turmaId ?? grupo.dados?.turma_id ?? grupo.dados?.turmaId ?? '').replace(/^sync-/, '').trim()
  const explicitId = turmaId || gTurmaId

  const rawGAno = grupo.ano ?? grupo.dados?.ano ?? grupo.anoLetivo ?? grupo.dados?.anoLetivo ?? fallbackAno ?? ''
  const gAnoStr = String(rawGAno).trim()
  const validGAno = gAnoStr && gAnoStr.toLowerCase() !== 'todos' && gAnoStr.toLowerCase() !== 'equipe escolar' ? gAnoStr : ''

  if (explicitId) {
    const byId = turmasList.find(t => t && (String(t.id) === explicitId || (t.codigo && String(t.codigo) === explicitId)))
    if (!byId) return null
    const tAno = String(byId.ano ?? byId.anoLetivo ?? byId.dados?.anoLetivo ?? '').trim()
    if (validGAno && tAno && tAno !== validGAno) return null
    return byId
  }

  const gNomeNorm = normalizeTurmaText(grupo.nome ?? grupo.dados?.nome)
  if (!gNomeNorm) return null

  if (validGAno) {
    return turmasList.find(t => {
      if (!t) return false
      const tAno = String(t.ano ?? t.anoLetivo ?? t.dados?.anoLetivo ?? '').trim()
      return tAno === validGAno && normalizeTurmaText(t.nome ?? t.dados?.nome) === gNomeNorm
    }) || null
  }

  return turmasList.find(t => t && normalizeTurmaText(t.nome ?? t.dados?.nome) === gNomeNorm) || null
}

/**
 * Resolves the exact digital group (`agenda_grupos`) corresponding to an ERP class (`turma`).
 * Prioritizes `syncId` / `id` and never falls back to a synced group from a different class or year.
 */
export function resolveGrupoForTurma(turma: any, gruposList: any[] = []): any | null {
  if (!turma || !Array.isArray(gruposList) || gruposList.length === 0) return null

  const isEquipe = (g: any) => Boolean(
    g?.isEquipeEscolar ||
    g?.dados?.isEquipeEscolar ||
    String(g?.ano ?? g?.dados?.ano ?? '').trim().toLowerCase() === 'equipe escolar'
  )

  const tId = String(turma.id ?? '').replace(/^sync-/, '').trim()
  const tCod = String(turma.codigo ?? '').trim()
  const tAno = String(turma.ano ?? turma.anoLetivo ?? turma.dados?.anoLetivo ?? '').trim()
  const validTAno = tAno && tAno.toLowerCase() !== 'todos' && tAno.toLowerCase() !== 'equipe escolar' ? tAno : ''

  if (tId) {
    const bySync = gruposList.find(g => {
      if (!g || isEquipe(g)) return false
      const gSync = String(g.syncId ?? g.dados?.syncId ?? '').trim()
      const gId = String(g.id ?? '').trim()
      const gTurmaId = String(g.turma_id ?? g.turmaId ?? g.dados?.turma_id ?? g.dados?.turmaId ?? '').trim()
      return (
        gSync === `sync-${tId}` ||
        gSync === tId ||
        gId === `sync-${tId}` ||
        gId === tId ||
        gTurmaId === tId ||
        gTurmaId === `sync-${tId}` ||
        (tCod && (gSync === `sync-${tCod}` || gSync === tCod || gId === `sync-${tCod}` || gTurmaId === tCod))
      )
    })
    if (bySync) return bySync
  }

  const tNomeNorm = normalizeTurmaText(turma.nome ?? turma.dados?.nome)
  if (!tNomeNorm) return null

  return gruposList.find(g => {
    if (!g || isEquipe(g)) return false
    const gSync = String(g.syncId ?? g.dados?.syncId ?? '').trim()
    const gId = String(g.id ?? '').trim()
    if (gSync || gId.startsWith('sync-')) return false
    const gAno = String(g.ano ?? g.dados?.ano ?? g.anoLetivo ?? g.dados?.anoLetivo ?? '').trim()
    if (validTAno && gAno && gAno !== validTAno) return false
    return normalizeTurmaText(g.nome ?? g.dados?.nome) === tNomeNorm
  }) || null
}

/**
 * Resolves a class from a list by id, then by name/code filtered by ano (if provided), then by name/code.
 */
export function resolveTurmaFromList(turmasList: any[], turmaRef: string, ano?: string | number | null): any | null {
  if (!turmaRef || !Array.isArray(turmasList) || turmasList.length === 0) return null
  const ref = String(turmaRef).trim()
  const anoStr = ano !== undefined && ano !== null && String(ano).trim() !== '' ? String(ano).trim() : ''

  const byId = turmasList.find(t => t && String(t.id) === ref)
  if (byId) return byId

  if (anoStr) {
    const byNameAno = turmasList.find(t => t && String(t.ano || '') === anoStr && String(t.nome || '').trim() === ref)
    if (byNameAno) return byNameAno
    const byCodAno = turmasList.find(t => t && String(t.ano || '') === anoStr && String(t.codigo || '').trim() === ref)
    if (byCodAno) return byCodAno
  }

  return (
    turmasList.find(t => t && String(t.nome || '').trim() === ref) ||
    turmasList.find(t => t && String(t.codigo || '').trim() === ref) ||
    null
  )
}

/**
 * Builds PostgREST `.or()` filter clauses for matching students enrolled in a target class
 * (direct turma, historicoTurmas, and optional Integral/Intermediário dual-enrollment candidates).
 */
export function buildTurmaPostgrestOrClauses(turmaTokens: string[], includeIntegralCandidates = false): string[] {
  const orClauses: string[] = []
  const quoteOrVal = (val: string) =>
    /[ ,()\/":\[\]{}]/.test(val) ? `"${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : val

  for (const tok of turmaTokens) {
    if (!tok) continue
    const safe = quoteOrVal(tok)
    orClauses.push(`turma.eq.${safe}`)
    orClauses.push(`dados->>turma.eq.${safe}`)
    for (const key of ['serieTurma', 'turma', 'turmaId', 'turma_id'] as const) {
      const jsonFilter = JSON.stringify([{ [key]: tok }])
      orClauses.push(`dados->historicoTurmas.cs.${quoteOrVal(jsonFilter)}`)
    }
  }

  if (includeIntegralCandidates) {
    orClauses.push('dados->isIntegralIntermediario.eq.true')
    orClauses.push('dados->>isIntegralIntermediario.eq.true')
    orClauses.push('dados->>modalidade.ilike.%integral%')
    orClauses.push('dados->>modalidade.ilike.%intermedi%')
    orClauses.push('turno.ilike.%integral%')
    orClauses.push('turno.ilike.%intermedi%')
    orClauses.push('dados->>turno.ilike.%integral%')
    orClauses.push('dados->>turno.ilike.%intermedi%')
  }

  return orClauses
}

export interface AlunoUltimaTurmaContext {
  primaryVinculo: any | null
  anoLetivo: string
  primaryTurma: any | null
  primaryTurmaId: string
  primaryTurmaName: string
  matchedTurmas: any[]
  matchedGrupos: any[]
  turmaIds: string[]
  grupoIds: string[]
  identifiers: string[]
  displayNames: string[]
  turnos: Set<string>
}

const isReadableClassName = (val: any): boolean => {
  if (!val) return false
  const s = String(val).trim()
  if (!s) return false
  const lower = s.toLowerCase()
  if (lower.startsWith('sync-') || lower === 'sync' || lower === 'aluno' || lower === 's/t') return false
  if (/^\d+$/.test(s)) return false
  if (/^[0-9a-f]{8}-[0-9a-f]{4}/i.test(s) || /^[0-9a-fA-F-]{10,}$/.test(s)) return false
  return true
}

const parseIdsArrayField = (raw: any): any[] => {
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  return []
}

const cleanTargetTokenId = (val: any): string =>
  String(val ?? '')
    .replace(/^(?:t_|g_|sync-)+/i, '')
    .trim()
    .toLowerCase()

const isInactiveOrExitedStudent = (aluno: any): boolean => {
  const status = String(aluno?.status || aluno?.dados?.status || '').toLowerCase().trim()
  return ['inativo', 'inativa', 'evadido', 'evadida', 'transferido', 'transferida', 'cancelado', 'cancelada'].includes(status)
}

/**
 * Returns the single latest non-exited class link (`vínculo`) for a student.
 * Ignores historical `'Anterior'` entries whenever an active entry exists, and picks
 * the highest academic year (then the latest array entry on ties).
 */
export function getAlunoUltimoVinculo(aluno: any): any | null {
  if (!aluno || isInactiveOrExitedStudent(aluno)) return null

  const hist = aluno.historicoTurmas || aluno.dados?.historicoTurmas
  const norm = (str: any) =>
    String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

  if (Array.isArray(hist) && hist.length > 0) {
    const validEntries = hist.filter((h: any) => {
      if (!h) return false
      const st = String(h.status || '').trim()
      if (['Inativo', 'Transferido', 'Cancelado', 'Evadido'].includes(st)) return false
      const sitNorm = norm(h.situacao || '')
      if (['transferid', 'evadid', 'desistent', 'cancelad', 'trancad', 'inativ'].some(k => sitNorm.includes(k))) {
        return false
      }
      return true
    })

    if (validEntries.length === 0) return null

    const activeEntries = validEntries.filter((h: any) => String(h.status || '').trim() !== 'Anterior')
    const pool = activeEntries.length > 0 ? activeEntries : validEntries

    let bestEntry = pool[pool.length - 1]
    let bestYear = -Infinity
    let bestIdx = pool.length - 1

    pool.forEach((entry: any, idx: number) => {
      const yStr = String(entry.anoLetivo || entry.ano || '').trim()
      const yNum = /^\d{4}$/.test(yStr) ? Number(yStr) : -Infinity
      if (yNum > bestYear || (yNum === bestYear && idx >= bestIdx)) {
        bestYear = yNum
        bestIdx = idx
        bestEntry = entry
      }
    })

    return bestEntry
  }

  const rootTurma = String(aluno.turma || aluno.dados?.turma || '').trim()
  const rootTurmaNome = String(aluno.turma_nome || aluno.turmaNome || aluno.dados?.turma_nome || '').trim()
  if (!rootTurma && !rootTurmaNome) return null

  return {
    turma: rootTurma,
    turmaId: rootTurma,
    serieTurma: rootTurma || rootTurmaNome,
    turmaNome: rootTurmaNome,
    serie: aluno.serie || aluno.dados?.serie,
    segmento: aluno.segmento || aluno.dados?.segmento,
    turno: aluno.turno || aluno.turno_nome || aluno.dados?.turno || aluno.dados?.turno_nome,
    unidade: aluno.unidade || aluno.dados?.unidade,
    anoLetivo: String(aluno.anoLetivo || aluno.ano_letivo || aluno.dados?.anoLetivo || aluno.dados?.ano_letivo || '').trim(),
    isIntegralIntermediario: aluno.isIntegralIntermediario ?? aluno.dados?.isIntegralIntermediario,
    modalidade: aluno.modalidade || aluno.dados?.modalidade,
    turmasAdicionais: aluno.turmasAdicionais || aluno.dados?.turmasAdicionais,
  }
}

/**
 * Resolves the student's LATEST active class context (primary turma, optional Integral/Intermediário
 * dual-enrollment for that exact latest year/grade, and active agenda groups for that latest enrollment).
 * Previous/historical classes (even when marked Anterior across academic years) are strictly excluded.
 */
export function resolveAlunoUltimaTurmaContext(
  aluno: any,
  turmas: any[] = [],
  grupos: any[] = []
): AlunoUltimaTurmaContext {
  const empty: AlunoUltimaTurmaContext = {
    primaryVinculo: null,
    anoLetivo: '',
    primaryTurma: null,
    primaryTurmaId: '',
    primaryTurmaName: '',
    matchedTurmas: [],
    matchedGrupos: [],
    turmaIds: [],
    grupoIds: [],
    identifiers: [],
    displayNames: [],
    turnos: new Set<string>(),
  }

  if (!aluno || isInactiveOrExitedStudent(aluno)) return empty

  const hist = aluno.historicoTurmas || aluno.dados?.historicoTurmas
  const hasHist = Array.isArray(hist) && hist.length > 0
  const primaryVinculo = getAlunoUltimoVinculo(aluno)
  if (!primaryVinculo) return empty

  const turmasList = Array.isArray(turmas) ? turmas : []
  const gruposList = Array.isArray(grupos) ? grupos : []
  const norm = (str: any) =>
    String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')

  const vRef = String(
    primaryVinculo.turmaId ||
    primaryVinculo.turma_id ||
    primaryVinculo.serieTurma ||
    primaryVinculo.turma ||
    (!hasHist ? aluno.turma || '' : '')
  ).trim()
  const vAno = String(primaryVinculo.anoLetivo || primaryVinculo.ano || '').trim()

  let primaryTurma = vRef ? resolveTurmaFromList(turmasList, vRef, vAno || undefined) : null
  if (primaryTurma && vAno) {
    const ptAno = String(primaryTurma.ano || primaryTurma.anoLetivo || primaryTurma.dados?.anoLetivo || '').trim()
    const isExactIdOrCode = String(primaryTurma.id) === vRef || (primaryTurma.codigo && String(primaryTurma.codigo) === vRef)
    if (ptAno && ptAno !== vAno && !isExactIdOrCode) {
      primaryTurma = null
    }
  }
  if (!primaryTurma && !hasHist && aluno.turma_nome) {
    primaryTurma = resolveTurmaFromList(turmasList, String(aluno.turma_nome).trim(), vAno || undefined)
  }

  const resolvedAno = String(
    primaryTurma?.ano ||
    primaryTurma?.anoLetivo ||
    primaryTurma?.dados?.anoLetivo ||
    vAno ||
    (!hasHist ? (aluno.anoLetivo || aluno.ano_letivo || aluno.dados?.anoLetivo || aluno.dados?.ano_letivo || '') : '')
  ).trim()

  const matchedTurmas: any[] = []
  const matchedTurmaIdsSet = new Set<string>()
  const addMatchedTurma = (t: any) => {
    if (!t) return
    const key = String(t.id ?? t.codigo ?? t.nome ?? '').trim()
    if (!key || matchedTurmaIdsSet.has(key)) return
    matchedTurmaIdsSet.add(key)
    matchedTurmas.push(t)
  }

  if (primaryTurma) addMatchedTurma(primaryTurma)

  // Turmas adicionais SOMENTE do último vínculo
  const adicList = Array.isArray(primaryVinculo.turmasAdicionais)
    ? primaryVinculo.turmasAdicionais
    : (!hasHist && Array.isArray(aluno.turmasAdicionais || aluno.dados?.turmasAdicionais)
        ? (aluno.turmasAdicionais || aluno.dados?.turmasAdicionais)
        : [])

  for (const sub of adicList) {
    if (!sub) continue
    if (typeof sub === 'object' && (sub.status === 'Inativo' || sub.status === 'Anterior')) continue
    const subRef = typeof sub === 'string'
      ? sub.trim()
      : String(sub.turmaId || sub.turma_id || sub.serieTurma || sub.turma || sub.nome || '').trim()
    if (!subRef) continue
    const subTurma = resolveTurmaFromList(turmasList, subRef, resolvedAno || undefined)
    if (subTurma) {
      const stAno = String(subTurma.ano || subTurma.anoLetivo || subTurma.dados?.anoLetivo || '').trim()
      if (!resolvedAno || !stAno || stAno === resolvedAno || String(subTurma.id) === subRef) {
        addMatchedTurma(subTurma)
      }
    }
  }

  // Verificar Integral/Intermediário APENAS no último vínculo ativo
  const hasExplicitIntegralOnVinculo =
    primaryVinculo.isIntegralIntermediario !== undefined ||
    Boolean(primaryVinculo.modalidade) ||
    Boolean(primaryVinculo.turno)

  const isVinculoIntegral = Boolean(
    primaryVinculo.isIntegralIntermediario === true ||
    String(primaryVinculo.modalidade || '').toUpperCase().includes('INTEGRAL') ||
    String(primaryVinculo.modalidade || '').toUpperCase().includes('INTERMEDI') ||
    String(primaryVinculo.turno || '').toLowerCase().includes('integral') ||
    String(primaryVinculo.turno || '').toLowerCase().includes('intermediario') ||
    (primaryTurma && isTurmaIntegral(primaryTurma)) ||
    (!hasExplicitIntegralOnVinculo && (
      aluno.isIntegralIntermediario === true ||
      aluno.dados?.isIntegralIntermediario === true ||
      String(aluno.modalidade || aluno.dados?.modalidade || '').toUpperCase().includes('INTEGRAL') ||
      String(aluno.modalidade || aluno.dados?.modalidade || '').toUpperCase().includes('INTERMEDI') ||
      (!hasHist && (
        String(aluno.turno || aluno.dados?.turno || '').toLowerCase().includes('integral') ||
        String(aluno.turno || aluno.dados?.turno || '').toLowerCase().includes('intermediario')
      ))
    ))
  )

  if (isVinculoIntegral && turmasList.length > 0) {
    const vSegmento = primaryVinculo.segmento || primaryTurma?.segmento || primaryTurma?.dados?.segmento || (!hasHist ? (aluno.segmento || aluno.dados?.segmento) : '') || ''
    const vSegKey = getSegmentoKey(vSegmento)
    const isSegCode = ['ei', 'ef1', 'ef2', 'em', 'eja'].includes(norm(primaryTurma?.serie || primaryTurma?.dados?.serie || primaryVinculo.serie))
    const vSerieKey =
      getSerieKey(primaryVinculo.serie) ||
      (!isSegCode ? getSerieKey(primaryTurma?.serie || primaryTurma?.dados?.serie) : '') ||
      getSerieKey(primaryTurma?.nome) ||
      getSerieKey(primaryVinculo.turmaNome || primaryVinculo.serieTurma || primaryVinculo.turma) ||
      (!hasHist ? (getSerieKey(aluno.serie || aluno.dados?.serie) || getSerieKey(aluno.turma_nome)) : '')
    const vUnidade = String(
      primaryVinculo.unidade ||
      primaryTurma?.unidade ||
      primaryTurma?.dados?.unidade ||
      (!hasHist ? (aluno.unidade || aluno.dados?.unidade) : '') ||
      ''
    ).trim().toLowerCase()

    for (const t of turmasList) {
      if (!t || !isTurmaIntegral(t)) continue
      const tAno = String(t.ano || t.anoLetivo || t.dados?.anoLetivo || '').trim()
      if (resolvedAno && tAno !== resolvedAno) continue

      if (vSegKey) {
        const tSegKey = getSegmentoKey(t.segmento || t.dados?.segmento)
        if (tSegKey && tSegKey !== vSegKey) continue
      }

      const tIsSegSerie = ['ei', 'ef1', 'ef2', 'em', 'eja'].includes(norm(t.serie || t.dados?.serie))
      const tSerieKey = (!tIsSegSerie ? getSerieKey(t.serie || t.dados?.serie) : '') || getSerieKey(t.nome)
      if (tSerieKey && (!vSerieKey || tSerieKey !== vSerieKey)) continue

      const tUnidade = String(t.unidade || t.dados?.unidade || '').trim().toLowerCase()
      if (tUnidade && vUnidade && tUnidade !== vUnidade) continue

      addMatchedTurma(t)
    }
  }

  // Filtrar agenda_grupos estritamente para o último vínculo (ignora grupos sincronizados antigos com membros obsoletos)
  const cleanStudentId = String(aluno.id || '').replace(/^(a_|_ALU)/, '').trim()
  const matchedGrupos: any[] = []
  const matchedGrupoIdsSet = new Set<string>()
  const resolvedTurmaIdsOnly = new Set(matchedTurmas.map(t => String(t.id ?? '').trim()).filter(Boolean))

  for (const g of gruposList) {
    if (!g) continue
    const gAno = String(g.ano ?? g.dados?.ano ?? g.anoLetivo ?? g.dados?.anoLetivo ?? '').trim()
    const isEquipe = Boolean(
      g.isEquipeEscolar === true ||
      g.isEquipeEscolar === 'true' ||
      g.isEquipeEscolar === 1 ||
      g.dados?.isEquipeEscolar === true ||
      gAno.toLowerCase() === 'equipe escolar'
    )
    if (isEquipe) continue

    const gSync = String(g.syncId || g.dados?.syncId || (String(g.id || '').startsWith('sync-') ? g.id : '')).trim()
    const resolvedGTurma = resolveTurmaForGrupo(g, turmasList, resolvedAno || gAno || undefined)

    let includeGrupo = false
    if (resolvedGTurma) {
      includeGrupo = resolvedTurmaIdsOnly.has(String(resolvedGTurma.id ?? '').trim())
    } else if (!gSync) {
      // Grupo manual/extracurricular: respeitar ano letivo e verificar adesão direta do aluno
      if (!resolvedAno || !gAno || gAno === resolvedAno) {
        const aIds = parseIdsArrayField(g.alunosIds ?? g.dados?.alunosIds)
        includeGrupo = Boolean(
          cleanStudentId &&
          aIds.some((id: any) => String(id).replace(/^(a_|_ALU)/, '').trim() === cleanStudentId)
        )
      }
    }

    if (includeGrupo) {
      const gKey = String(g.id ?? g.nome ?? '').trim()
      if (gKey && !matchedGrupoIdsSet.has(gKey)) {
        matchedGrupoIdsSet.add(gKey)
        matchedGrupos.push(g)
      }
    }
  }

  // Turnos ativos somente do último vínculo
  const turnos = new Set<string>()
  const checkAndAddTurno = (val: any) => {
    if (!val) return
    const s = String(val).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    if (s.includes('matutino') || s.includes('manha')) turnos.add('matutino')
    if (s.includes('vespertino') || s.includes('tarde')) turnos.add('vespertino')
    if (s.includes('noturno') || s.includes('noite')) turnos.add('noturno')
    if (s.includes('integral')) turnos.add('integral')
    if (s.includes('intermediario')) turnos.add('intermediario')
  }

  checkAndAddTurno(primaryVinculo.turno)
  checkAndAddTurno(primaryVinculo.modalidade)
  checkAndAddTurno(primaryVinculo.turmaNome)
  checkAndAddTurno(primaryVinculo.serieTurma)
  if (!hasHist) {
    checkAndAddTurno(aluno.turno)
    checkAndAddTurno(aluno.turno_nome)
    checkAndAddTurno(aluno.dados?.turno)
    checkAndAddTurno(aluno.dados?.turno_nome)
    checkAndAddTurno(aluno.modalidade)
    checkAndAddTurno(aluno.dados?.modalidade)
  }
  if (isVinculoIntegral) {
    turnos.add('integral')
    turnos.add('intermediario')
  }
  for (const t of matchedTurmas) {
    checkAndAddTurno(t.turno || t.dados?.turno)
    checkAndAddTurno(t.modalidade || t.dados?.modalidade)
    checkAndAddTurno(t.nome || t.dados?.nome)
  }
  for (const g of matchedGrupos) {
    checkAndAddTurno(g.nome || g.dados?.nome)
  }

  // Identificadores e nomes legíveis apenas do último vínculo
  const primaryTurmaNameCandidates = [
    primaryTurma?.nome,
    primaryTurma?.dados?.nome,
    primaryVinculo.turmaNome,
    primaryVinculo.nome,
    primaryVinculo.serieTurma,
    primaryVinculo.turma,
    (!hasHist || vRef === String(aluno.turma || '').trim()) ? (aluno.turma_nome || aluno.turmaNome || aluno.dados?.turma_nome) : '',
  ]
  const primaryTurmaName = primaryTurmaNameCandidates.find(isReadableClassName)
    ? String(primaryTurmaNameCandidates.find(isReadableClassName)).trim()
    : ''
  const primaryTurmaId = String(primaryTurma?.id ?? (vRef || '')).trim()

  const identifiersSet = new Set<string>()
  const addIdToken = (val: any) => {
    if (val === undefined || val === null) return
    const s = String(val).trim()
    if (s) identifiersSet.add(s)
  }

  if (primaryTurmaId) addIdToken(primaryTurmaId)
  if (primaryTurmaName) addIdToken(primaryTurmaName)
  if (vRef) addIdToken(vRef)

  const rawDisplayNames: string[] = []
  if (primaryTurmaName) rawDisplayNames.push(primaryTurmaName)

  for (const t of matchedTurmas) {
    addIdToken(t.id)
    addIdToken(t.codigo)
    addIdToken(t.dados?.codigo)
    const tName = t.nome || t.dados?.nome
    if (isReadableClassName(tName)) {
      addIdToken(tName)
      rawDisplayNames.push(String(tName).trim())
    }
  }

  for (const sub of adicList) {
    if (!sub) continue
    if (typeof sub === 'object' && (sub.status === 'Inativo' || sub.status === 'Anterior')) continue
    const sName = typeof sub === 'string' ? sub : (sub.nome || sub.serieTurma || sub.turma)
    const sId = typeof sub === 'object' ? (sub.turmaId || sub.turma_id || sub.id) : ''
    addIdToken(sId)
    if (isReadableClassName(sName)) {
      addIdToken(sName)
      rawDisplayNames.push(String(sName).trim())
    }
  }

  for (const g of matchedGrupos) {
    addIdToken(g.id)
    const gSync = g.syncId || g.dados?.syncId
    if (gSync) addIdToken(gSync)
    const gName = g.nome || g.dados?.nome
    if (isReadableClassName(gName)) {
      addIdToken(gName)
      rawDisplayNames.push(String(gName).trim())
    }
  }

  const displayNames: string[] = []
  const seenDisplayNorms = new Set<string>()
  for (const name of rawDisplayNames) {
    const clean = name.trim()
    const key = normalizeTurmaText(clean)
    if (!key || seenDisplayNorms.has(key)) continue
    seenDisplayNorms.add(key)
    displayNames.push(clean)
  }

  const turmaIds = matchedTurmas.map(t => String(t.id ?? '').trim()).filter(Boolean)
  if (turmaIds.length === 0 && primaryTurmaId) turmaIds.push(primaryTurmaId)
  const grupoIds = matchedGrupos.map(g => String(g.id ?? '').trim()).filter(Boolean)

  return {
    primaryVinculo,
    anoLetivo: resolvedAno,
    primaryTurma,
    primaryTurmaId,
    primaryTurmaName,
    matchedTurmas,
    matchedGrupos,
    turmaIds: Array.from(new Set(turmaIds)),
    grupoIds: Array.from(new Set(grupoIds)),
    identifiers: Array.from(identifiersSet),
    displayNames,
    turnos,
  }
}

/**
 * Returns clean, human-readable class and group names ONLY for the student's latest active class link.
 */
export function getAlunoNomesUltimaTurma(aluno: any, turmas: any[] = [], grupos: any[] = []): string[] {
  return resolveAlunoUltimaTurmaContext(aluno, turmas, grupos).displayNames
}

/**
 * Returns all identifiers (IDs, codes, names) ONLY for the student's latest active class link.
 */
export function getAlunoTurmasEGruposUltimaVinculacao(aluno: any, turmas: any[] = [], grupos: any[] = []): string[] {
  return resolveAlunoUltimaTurmaContext(aluno, turmas, grupos).identifiers
}

/**
 * Checks whether a single target token (class ID, code, name, or group ID/name) matches ONLY the
 * student's latest active class link, enforcing strict shift compatibility and year/ID isolation.
 */
export function isTargetMatchUltimaTurma(
  target: any,
  aluno: any,
  turmas: any[] = [],
  grupos: any[] = [],
  eventAnoLetivo?: string | number
): boolean {
  if (!aluno || !target) return false
  const rawTarget = String(target).trim()
  const targetNorm = normalizeTurmaText(rawTarget)
  if (!targetNorm) return false

  if (
    targetNorm === 'todos' ||
    targetNorm === 'toda a escola' ||
    targetNorm === 'todas' ||
    targetNorm === 'todos todos'
  ) {
    return true
  }

  const ctx = resolveAlunoUltimaTurmaContext(aluno, turmas, grupos)
  if (!ctx.primaryVinculo && ctx.identifiers.length === 0) return false

  if (rawTarget.toLowerCase().startsWith('todos:')) {
    const targetAno = rawTarget.split(':')[1]?.trim()
    if (!targetAno) return false
    if (ctx.anoLetivo && ctx.anoLetivo === targetAno) return true
    if (getAlunoVinculosAtivos(aluno, targetAno).length > 0) return true
    return false
  }

  const evAnoStr = eventAnoLetivo !== undefined && eventAnoLetivo !== null ? String(eventAnoLetivo).trim() : ''
  if (evAnoStr && ctx.anoLetivo && evAnoStr !== ctx.anoLetivo) {
    return false
  }

  const turmasList = Array.isArray(turmas) ? turmas : []
  const gruposList = Array.isArray(grupos) ? grupos : []
  const rawTargetClean = cleanTargetTokenId(rawTarget)

  // Shift compatibility check against student's latest active shifts
  const matchedTurmaObj = turmasList.find(t =>
    t && (
      String(t.id) === rawTarget ||
      cleanTargetTokenId(t.id) === rawTargetClean ||
      (t.codigo && String(t.codigo) === rawTarget) ||
      (evAnoStr ? String(t.ano || '') === evAnoStr && normalizeTurmaText(t.nome) === targetNorm : false) ||
      (!evAnoStr && normalizeTurmaText(t.nome) === targetNorm)
    )
  )
  const matchedGroupObj = gruposList.find(g =>
    g && (
      String(g.id) === rawTarget ||
      cleanTargetTokenId(g.id) === rawTargetClean ||
      cleanTargetTokenId(g.syncId || g.dados?.syncId) === rawTargetClean ||
      normalizeTurmaText(g.nome || g.dados?.nome) === targetNorm
    )
  )

  const checkShiftText = (text: string): { vespertino: boolean; matutino: boolean; noturno: boolean } => ({
    vespertino: text.includes('vespertino') || text.includes('tarde'),
    matutino: text.includes('matutino') || text.includes('manha'),
    noturno: text.includes('noturno') || text.includes('noite'),
  })

  const tShifts = checkShiftText(targetNorm)
  const objTurmaShifts = matchedTurmaObj
    ? checkShiftText(normalizeTurmaText(matchedTurmaObj.turno || matchedTurmaObj.dados?.turno || matchedTurmaObj.nome))
    : { vespertino: false, matutino: false, noturno: false }
  const objGroupShifts = matchedGroupObj
    ? checkShiftText(normalizeTurmaText(matchedGroupObj.nome || matchedGroupObj.dados?.nome))
    : { vespertino: false, matutino: false, noturno: false }

  if (ctx.turnos.size > 0) {
    if ((tShifts.vespertino || objTurmaShifts.vespertino || objGroupShifts.vespertino) && !ctx.turnos.has('vespertino')) return false
    if ((tShifts.matutino || objTurmaShifts.matutino || objGroupShifts.matutino) && !ctx.turnos.has('matutino')) return false
    if ((tShifts.noturno || objTurmaShifts.noturno || objGroupShifts.noturno) && !ctx.turnos.has('noturno')) return false
  }

  for (const t of ctx.matchedTurmas) {
    const tId = String(t.id ?? '').trim()
    const tCod = String(t.codigo ?? '').trim()
    const tNomeNorm = normalizeTurmaText(t.nome || t.dados?.nome)
    if (tId && (tId === rawTarget || cleanTargetTokenId(tId) === rawTargetClean)) return true
    if (tCod && (tCod === rawTarget || cleanTargetTokenId(tCod) === rawTargetClean)) return true
    if (tNomeNorm && tNomeNorm === targetNorm) {
      const tAno = String(t.ano || t.anoLetivo || '').trim()
      if (!evAnoStr || !tAno || evAnoStr === tAno) return true
    }
  }

  for (const g of ctx.matchedGrupos) {
    const gId = String(g.id ?? '').trim()
    const gSync = String(g.syncId || g.dados?.syncId || '').trim()
    const gNomeNorm = normalizeTurmaText(g.nome || g.dados?.nome)
    if (gId && (gId === rawTarget || cleanTargetTokenId(gId) === rawTargetClean)) return true
    if (gSync && (gSync === rawTarget || cleanTargetTokenId(gSync) === rawTargetClean)) return true
    if (gNomeNorm && gNomeNorm === targetNorm) return true
  }

  // Fallback quando turmasList não possui objeto correspondente (ex: antes do carregamento ou sem cadastro)
  if (ctx.matchedTurmas.length === 0) {
    for (const item of ctx.identifiers) {
      if (rawTarget === item || rawTarget.toLowerCase() === item.toLowerCase()) return true
      if (normalizeTurmaText(item) === targetNorm) return true
    }
  }

  return false
}

/**
 * Determines if a calendar event should be visible / dispatched to a student based strictly
 * on their LATEST linked class (`última turma`) and explicit event IDs (`turmasIds`/`gruposIds`/`anoLetivo`).
 */
export function isCalendarEventVisibleToStudent(
  ev: any,
  aluno: any,
  turmas: any[] = [],
  grupos: any[] = [],
  options?: { preResolvedCtx?: AlunoUltimaTurmaContext }
): boolean {
  if (!ev || !aluno || isInactiveOrExitedStudent(aluno)) return false

  const rawDados = ev.dados && typeof ev.dados === 'object' ? ev.dados : {}
  const destinoRaw = String(ev.destino ?? rawDados.destino ?? '').toLowerCase().trim()
  if (destinoRaw === 'interno' || destinoRaw === 'funcionarios' || destinoRaw === 'equipe') {
    return false
  }

  const cleanAlunoId = String(aluno.id || '').replace(/^(a_|_ALU)/, '').trim()
  const rawAlunosIds = [
    ...parseIdsArrayField(ev.alunosIds),
    ...parseIdsArrayField(ev.targetStudents),
    ...parseIdsArrayField(rawDados.alunosIds),
    ...parseIdsArrayField(rawDados.targetStudents),
  ]
  if (
    cleanAlunoId &&
    rawAlunosIds.some((id: any) => {
      const s = String(id || '').trim()
      if (s.startsWith('f_') || s.startsWith('func_')) return false
      return s.replace(/^(a_|_ALU)/, '') === cleanAlunoId
    })
  ) {
    return true
  }

  let targets: any = ev.turmas ?? rawDados.turmas ?? []
  if (typeof targets === 'string') {
    try { targets = JSON.parse(targets) } catch { targets = [targets] }
  }
  if (!Array.isArray(targets)) targets = []

  const explicitTurmasIds = Array.from(new Set([
    ...parseIdsArrayField(ev.turmasIds),
    ...parseIdsArrayField(ev.targetClassesIds),
    ...parseIdsArrayField(rawDados.turmasIds),
    ...parseIdsArrayField(rawDados.targetClassesIds),
  ].map(cleanTargetTokenId).filter(Boolean)))

  const explicitGruposIds = Array.from(new Set([
    ...parseIdsArrayField(ev.gruposIds),
    ...parseIdsArrayField(rawDados.gruposIds),
  ].map(cleanTargetTokenId).filter(Boolean)))

  const hasExplicitIds = explicitTurmasIds.length > 0 || explicitGruposIds.length > 0

  if (
    !hasExplicitIds &&
    targets.length === 0 &&
    destinoRaw !== 'selecionados'
  ) {
    return true
  }

  const isGlobalTarget = targets.some((t: any) => {
    const tl = normalizeTurmaText(t)
    return tl === 'todos' || tl === 'toda a escola' || tl === 'todas' || tl === 'todos todos'
  })
  if (isGlobalTarget) return true

  const ctx = options?.preResolvedCtx || resolveAlunoUltimaTurmaContext(aluno, turmas, grupos)
  const evAno = String(ev.anoLetivo ?? rawDados.anoLetivo ?? '').trim()

  // Year-scoped universal target (ex: TODOS:2026 ou TODOS:2027)
  const todosAnoTarget = targets.find((t: any) => String(t || '').trim().toLowerCase().startsWith('todos:'))
  if (todosAnoTarget) {
    const targetAno = String(todosAnoTarget).split(':')[1]?.trim()
    if (!targetAno) return false
    if (ctx.anoLetivo && ctx.anoLetivo === targetAno) return true
    if (getAlunoVinculosAtivos(aluno, targetAno).length > 0) return true
    return false
  }

  // Isolamento estrito por IDs explícitos quando o evento os possui (evita colisão entre turmas homônimas 2026 vs 2027)
  if (hasExplicitIds) {
    const studentTurmaTokens = new Set<string>()
    ctx.matchedTurmas.forEach((t: any) => {
      if (t.id != null) studentTurmaTokens.add(cleanTargetTokenId(t.id))
      if (t.codigo) studentTurmaTokens.add(cleanTargetTokenId(t.codigo))
    })
    ctx.turmaIds.forEach(id => studentTurmaTokens.add(cleanTargetTokenId(id)))

    const studentGrupoTokens = new Set<string>()
    ctx.matchedGrupos.forEach((g: any) => {
      if (g.id != null) studentGrupoTokens.add(cleanTargetTokenId(g.id))
      const gSync = g.syncId || g.dados?.syncId
      if (gSync) studentGrupoTokens.add(cleanTargetTokenId(gSync))
    })
    ctx.grupoIds.forEach(id => studentGrupoTokens.add(cleanTargetTokenId(id)))

    const matchedByTurmaId = explicitTurmasIds.some(eid => studentTurmaTokens.has(eid) || studentGrupoTokens.has(eid))
    const matchedByGrupoId = explicitGruposIds.some(eid => studentGrupoTokens.has(eid) || studentTurmaTokens.has(eid))
    return matchedByTurmaId || matchedByGrupoId
  }

  return targets.some((t: any) => isTargetMatchUltimaTurma(t, aluno, turmas, grupos, evAno || undefined))
}

/**
 * Checks if a birthday candidate student belongs strictly to the target student's
 * LATEST active linked class(es) or groups (never matching historical Anterior classes).
 */
export function doesBirthdayCandidateMatchUltimaTurma(
  candidate: any,
  targetAluno: any,
  turmas: any[] = [],
  grupos: any[] = [],
  preResolvedTargetCtx?: AlunoUltimaTurmaContext
): boolean {
  if (!candidate || !targetAluno) return false
  const targetCtx = preResolvedTargetCtx || resolveAlunoUltimaTurmaContext(targetAluno, turmas, grupos)
  if (!targetCtx.primaryVinculo && targetCtx.identifiers.length === 0) return false

  // Se o candidato já veio pré-resolvido da API com `turmasIds` / `gruposIds` / `anoLetivo`
  const candPreTurmasIds: string[] = Array.isArray(candidate.turmasIds)
    ? candidate.turmasIds.map((x: any) => cleanTargetTokenId(x)).filter(Boolean)
    : []
  const candPreGruposIds: string[] = Array.isArray(candidate.gruposIds)
    ? candidate.gruposIds.map((x: any) => cleanTargetTokenId(x)).filter(Boolean)
    : []
  const hasPreResolvedIds = candPreTurmasIds.length > 0 || candPreGruposIds.length > 0

  const candCtx = hasPreResolvedIds
    ? null
    : resolveAlunoUltimaTurmaContext(candidate, turmas, grupos)

  const candAno = hasPreResolvedIds
    ? String(candidate.anoLetivo || '').trim()
    : (candCtx?.anoLetivo || '')

  if (candAno && targetCtx.anoLetivo && candAno !== targetCtx.anoLetivo) {
    return false
  }

  const targetTurmaTokens = new Set<string>(targetCtx.turmaIds.map(cleanTargetTokenId).filter(Boolean))
  targetCtx.matchedTurmas.forEach((t: any) => {
    if (t.id != null) targetTurmaTokens.add(cleanTargetTokenId(t.id))
    if (t.codigo) targetTurmaTokens.add(cleanTargetTokenId(t.codigo))
  })
  const targetGrupoTokens = new Set<string>(targetCtx.grupoIds.map(cleanTargetTokenId).filter(Boolean))

  if (hasPreResolvedIds) {
    if (candPreTurmasIds.some(id => targetTurmaTokens.has(id))) return true
    if (candPreGruposIds.some(id => targetGrupoTokens.has(id))) return true
    if (candPreTurmasIds.length > 0 && targetTurmaTokens.size > 0) return false
  } else if (candCtx) {
    // Bloqueio estrito de turnos conflitantes quando identificáveis
    if (targetCtx.turnos.size > 0 && candCtx.turnos.size > 0) {
      if (candCtx.turnos.has('vespertino') && !targetCtx.turnos.has('vespertino')) return false
      if (candCtx.turnos.has('matutino') && !targetCtx.turnos.has('matutino')) return false
      if (candCtx.turnos.has('noturno') && !targetCtx.turnos.has('noturno')) return false
    }

    const candTurmaTokens = new Set<string>(candCtx.turmaIds.map(cleanTargetTokenId).filter(Boolean))
    candCtx.matchedTurmas.forEach((t: any) => {
      if (t.id != null) candTurmaTokens.add(cleanTargetTokenId(t.id))
      if (t.codigo) candTurmaTokens.add(cleanTargetTokenId(t.codigo))
    })
    for (const cid of candTurmaTokens) {
      if (targetTurmaTokens.has(cid)) return true
    }

    const candGrupoTokens = new Set<string>(candCtx.grupoIds.map(cleanTargetTokenId).filter(Boolean))
    for (const gid of candGrupoTokens) {
      if (targetGrupoTokens.has(gid)) return true
    }

    // Fallback por nome exato apenas se não houver IDs de turma resolvidos no catálogo
    if (targetCtx.matchedTurmas.length === 0 || candCtx.matchedTurmas.length === 0) {
      const targetNamesNorm = new Set(targetCtx.displayNames.map(normalizeTurmaText).filter(Boolean))
      for (const cName of candCtx.displayNames) {
        if (targetNamesNorm.has(normalizeTurmaText(cName))) return true
      }
    }
    return false
  }

  // Fallback para objeto pré-resolvido sem turmasIds
  const rawTurma = String(candidate.turma || '').trim()
  const turmaNome = String(candidate.turma_nome || candidate.turmaNome || '').trim()
  if (rawTurma && isTargetMatchUltimaTurma(rawTurma, targetAluno, turmas, grupos, candAno || undefined)) return true
  if (turmaNome && isTargetMatchUltimaTurma(turmaNome, targetAluno, turmas, grupos, candAno || undefined)) return true
  return false
}

export interface CanStudentViewComunicadoParams {
  comunicado: any
  aluno: any
  cleanAlunoId: string
  turmasList?: any[]
  studentCustomGroupNames?: Set<string> | string[]
  studentCustomGroupIds?: Set<string> | string[]
  allowDraftsOrScheduled?: boolean
}

/**
 * Avalia se um comunicado deve ser exibido no feed do aluno/responsável:
 * - Bloqueia comunicados internos, de funcionários, relatórios COLAB/TURMA e relatórios STU de outros alunos.
 * - Preserva todos os comunicados da turma anterior (do período em que o aluno esteve nela) e da turma atual
 *   (a partir da data de entrada do aluno), evitando colisões entre turmas homônimas de anos letivos distintos.
 * - Suporta turmasIds explícitos (preferencial), nomes de turmas legados, grupos personalizados e TODOS / TODOS:ANO.
 */
export function canStudentViewComunicado({
  comunicado: c,
  aluno,
  cleanAlunoId,
  turmasList = [],
  studentCustomGroupNames = [],
  studentCustomGroupIds = [],
  allowDraftsOrScheduled = false,
}: CanStudentViewComunicadoParams): boolean {
  if (!c) return false
  const cId = String(c.id || '')
  const d = c.dados && typeof c.dados === 'object' ? c.dados : {}

  // 1. Ocultar relatórios consolidados (COLAB/TURMA) e comunicados internos/funcionários
  if (cId.startsWith('AD-COM-REL-COLAB-') || cId.startsWith('AD-COM-REL-TURMA-')) return false
  const destinoRaw = String(c.destino || d.destino || c.dados_destino || '').trim().toLowerCase()
  if (destinoRaw === 'interno' || destinoRaw === 'funcionarios') return false

  // 2. Ocultar rascunhos/agendados no feed do aluno/família
  const statusRaw = String(c.status ?? d.status ?? c.dados_status ?? '').trim().toLowerCase()
  if (!allowDraftsOrScheduled && statusRaw && statusRaw !== 'enviado') return false

  const cleanStudentKey = (val: any) => String(val || '').replace(/^(a_|_ALU)/, '').trim()
  const cAlunos = [
    ...(Array.isArray(c.alunosIds) ? c.alunosIds : []),
    ...(Array.isArray(d.alunosIds) ? d.alunosIds : []),
  ].map(cleanStudentKey).filter(Boolean)

  // 3. Relatório individual (AD-COM-REL-STU-): apenas se pertencer ao próprio aluno
  if (cId.startsWith('AD-COM-REL-STU-')) {
    if (cAlunos.includes(cleanAlunoId)) return true
    const stuIdMatch = cId.match(/^AD-COM-REL-STU-\d+-([^-]+)-/)
    return Boolean(stuIdMatch && cleanStudentKey(stuIdMatch[1]) === cleanAlunoId)
  }

  // 4. Aluno marcado diretamente como destinatário
  if (cAlunos.includes(cleanAlunoId)) {
    return true
  }

  const cTurmas = [
    ...(Array.isArray(c.turmas) ? c.turmas : []),
    ...(Array.isArray(d.turmas) ? d.turmas : []),
  ].filter(Boolean)
  const cTurmasIds = Array.from(new Set([
    ...(Array.isArray(c.turmasIds) ? c.turmasIds : []),
    ...(Array.isArray(d.turmasIds) ? d.turmasIds : []),
  ].map(id => String(id).replace(/^(?:t_|g_|sync-)+/i, '').trim()).filter(Boolean)))
  const cGrupos = [
    ...(Array.isArray(c.grupos) ? c.grupos : []),
    ...(Array.isArray(d.grupos) ? d.grupos : []),
  ].filter(Boolean)
  const cGruposIds = Array.from(new Set([
    ...(Array.isArray(c.gruposIds) ? c.gruposIds : []),
    ...(Array.isArray(d.gruposIds) ? d.gruposIds : []),
  ].map(id => String(id).replace(/^(?:t_|g_|sync-)+/i, '').trim()).filter(Boolean)))

  // 5. Comunicado universal para toda a escola ou por ano (TODOS / TODOS:ANO)
  const todosAnoTarget = cTurmas.find((t: any) => String(t).trim().toLowerCase().startsWith('todos:'))
  if (todosAnoTarget) {
    const targetAno = String(todosAnoTarget).split(':')[1]?.trim()
    if (targetAno && aluno) {
      const vinculos = getAlunoVinculosComPeriodo(aluno, undefined, turmasList)
      const hasYearVinculo = vinculos.some(v => String(v.anoLetivo || '').trim() === targetAno)
      const hasCursandoInYear = Array.isArray(turmasList) && turmasList.some(
        t => t && String(t.ano || t.anoLetivo || '').trim() === targetAno && isAlunoCursandoTurma(aluno, t, targetAno, turmasList)
      )
      return hasYearVinculo || hasCursandoInYear
    }
    return true
  }

  const isGlobal = destinoRaw === 'todos' || cTurmas.some((t: any) =>
    ['todos', 'toda a escola', 'todas', 'todas as turmas', 'institucional'].includes(String(t).trim().toLowerCase())
  )
  if (isGlobal) {
    return true
  }

  // 6. Grupos personalizados (não sincronizados com turma acadêmica) em que o aluno é membro
  const customNamesNorm = new Set(
    (Array.isArray(studentCustomGroupNames) ? studentCustomGroupNames : Array.from(studentCustomGroupNames))
      .map(n => normalizeTurmaText(n))
      .filter(Boolean)
  )
  const customIdsClean = new Set(
    (Array.isArray(studentCustomGroupIds) ? studentCustomGroupIds : Array.from(studentCustomGroupIds))
      .map(id => String(id).replace(/^(?:t_|g_|sync-)+/i, '').trim().toLowerCase())
      .filter(Boolean)
  )
  if (customIdsClean.size > 0 && cGruposIds.some(gid => customIdsClean.has(gid.toLowerCase()))) {
    return true
  }
  if (customNamesNorm.size > 0 && [...cGrupos, ...cTurmas].some(g => customNamesNorm.has(normalizeTurmaText(g)))) {
    return true
  }

  // 7. Validação de turmas/grupos por período de matrícula (canStudentReceiveTurmaContent)
  const cDate = c.data || c.dataEnvio || d.dataEnvio || c.created_at
  if (!aluno) {
    return cTurmasIds.length > 0 || cTurmas.length > 0 || cGrupos.length > 0 || cGruposIds.length > 0
  }

  if (cTurmasIds.length > 0) {
    if (cTurmasIds.some(tid => canStudentReceiveTurmaContent(aluno, tid, cDate, turmasList))) {
      return true
    }
    const groupTargets = [...cGrupos, ...cGruposIds].filter(Boolean)
    if (groupTargets.length > 0) {
      return groupTargets.some((gRef: any) => canStudentReceiveTurmaContent(aluno, gRef, cDate, turmasList))
    }
    return false
  }

  const targetTurmasAndGroups = [...cTurmas, ...cGrupos, ...cGruposIds].filter(Boolean)
  if (targetTurmasAndGroups.length > 0) {
    return targetTurmasAndGroups.some((tRef: any) =>
      canStudentReceiveTurmaContent(aluno, tRef, cDate, turmasList)
    )
  }

  return false
}

