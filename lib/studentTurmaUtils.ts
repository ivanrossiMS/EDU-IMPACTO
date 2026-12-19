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
    anoLetivo: studentAno || targetAnoStr,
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

      let tStart: number | null = parseTs(entry.dataInicio || entry.dataEntrada || entry.data || entry.created_at || entry.id)
      let tEnd: number | null = parseTs(entry.dataFim || entry.dataSaida || entry.dataTransferencia)

      if (!isCursando && !tEnd) {
        // Se é turma anterior mas não tem dataFim explícita:
        // A data de término é o início da próxima turma ou ID da próxima turma
        if (i + 1 < activeList.length) {
          const nextEntry = activeList[i + 1]
          tEnd = parseTs(nextEntry.dataInicio || nextEntry.dataEntrada || nextEntry.created_at || nextEntry.id)
        }
        if (!tEnd && aluno.updated_at) {
          tEnd = parseTs(aluno.updated_at)
        }
      }

      if (isCursando) {
        tEnd = null // Cursando não tem dataFim
        if (!tStart) {
          tStart = parseTs(entry.id) || parseTs(aluno.dados?.data_matricula) || parseTs(aluno.created_at)
        }
      }

      const rawTurma = String(entry.serieTurma || entry.turma || entry.turmaId || entry.turma_id || '').trim()
      let turmaNome = rawTurma
      if (Array.isArray(turmasList) && turmasList.length > 0 && rawTurma) {
        const found = turmasList.find(t => t && (String(t.id) === rawTurma || String(t.codigo) === rawTurma || t.nome === rawTurma))
        if (found?.nome) turmaNome = found.nome
      }

      results.push({
        turmaId: rawTurma,
        turmaNome,
        serie: entry.serie,
        segmento: entry.segmento,
        anoLetivo: entry.anoLetivo || aluno.anoLetivo,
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
    if (Array.isArray(turmasList) && turmasList.length > 0) {
      const found = turmasList.find(t => t && (String(t.id) === rawTurma || String(t.codigo) === rawTurma || t.nome === rawTurma))
      if (found?.nome) turmaNome = found.nome
    }
    const tStart = parseTs(aluno.dados?.data_matricula) || parseTs(aluno.created_at)
    results.push({
      turmaId: rawTurma,
      turmaNome,
      serie: aluno.serie || aluno.dados?.serie,
      segmento: aluno.segmento || aluno.dados?.segmento,
      anoLetivo: anoLetivo || aluno.anoLetivo,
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

  if (typeof turmaRef === 'string' && Array.isArray(turmasList)) {
    const found = turmasList.find(t => t && (String(t.id) === turmaRef || String(t.codigo) === turmaRef || t.nome === turmaRef))
    if (found) {
      tNome = found.nome || tNome
      tId = String(found.id || tId)
      tCod = String(found.codigo || tCod)
    }
  }

  const normTNome = norm(tNome)
  const normTId = norm(tId)
  const normTCod = tCod ? norm(tCod) : ''

  for (const v of vinculos) {
    const vIdNorm = norm(v.turmaId)
    const vNomeNorm = norm(v.turmaNome)

    const matchesThisVinculo = 
      (normTId && (vIdNorm === normTId || vNomeNorm === normTId)) ||
      (normTNome && (vIdNorm === normTNome || vNomeNorm === normTNome)) ||
      (normTCod && (vIdNorm === normTCod || vNomeNorm === normTCod))

    if (!matchesThisVinculo) {
      if (v.isIntegralIntermediario && (normTNome.includes('integral') || normTNome.includes('intermediario'))) {
        // Compatível por modalidade integral
      } else {
        continue
      }
    }

    if (v.isCursando) {
      // Turma atual/cursando: tudo enviado a partir da data de ingresso
      if (!v.dataInicio) return true
      const startDay = new Date(v.dataInicio)
      startDay.setHours(0, 0, 0, 0)
      if (cTime >= startDay.getTime()) {
        return true
      }
    } else {
      // Turma anterior (histórico): o que o aluno recebeu enquanto esteve na turma permanece!
      if (v.dataFim) {
        const endGrace = new Date(v.dataFim).getTime() + (5 * 60 * 1000) // 5 min tolerância
        const startDay = v.dataInicio ? new Date(v.dataInicio).setHours(0, 0, 0, 0) : 0
        if (cTime <= endGrace && (startDay === 0 || cTime >= startDay)) {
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
  const tAno = typeof resolvedTurma === 'object' && resolvedTurma ? (resolvedTurma.ano || resolvedTurma.anoLetivo || '') : (anoLetivo || '')

  const normTNome = norm(tNome)
  const normTId = norm(tId)
  const normTCod = tCod ? norm(tCod) : ''
  const isSegCodeSerie = ['ei', 'ef1', 'ef2', 'em', 'eja'].includes(norm(tSerie))
  const targetSerieKey = (!isSegCodeSerie ? getSerieKey(tSerie) : '') || getSerieKey(tNome)
  const targetSegKey = getSegmentoKey(tSegmento)
  const targetAnoStr = tAno !== undefined && tAno !== null && String(tAno).trim() !== '' ? String(tAno).trim() : ''

  const studentRootAno = String(aluno.anoLetivo || aluno.ano_letivo || aluno.dados?.anoLetivo || aluno.dados?.ano_letivo || '').trim()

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
    const hist = aluno.historicoTurmas || aluno.dados?.historicoTurmas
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
  if (targetAnoStr) {
    if (vinculos.length === 0 && (!studentRootAno || studentRootAno !== targetAnoStr)) {
      return false
    }
  }

  // 1. Check direct property aluno.turma (somente se ano coincidir)
  const isDirectYearMatch = !targetAnoStr || !studentRootAno || studentRootAno === targetAnoStr
  const directTurma = String(aluno.turma || '').trim()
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
      const vAno = String(v.anoLetivo || v.ano || studentRootAno || '').trim()
      if (targetAnoStr && vAno && vAno !== targetAnoStr) {
        continue
      }

      // b) Modalidade / Turno Integral: o aluno precisa ser Integral no vínculo ativo deste ano letivo
      const isVinculoIntegral = Boolean(
        v.isIntegralIntermediario === true ||
        String(v.modalidade || '').toUpperCase().includes('INTEGRAL') ||
        String(v.modalidade || '').toUpperCase().includes('INTERMEDIARIO') ||
        String(v.turno || '').toLowerCase().includes('integral') ||
        String(v.turno || '').toLowerCase().includes('intermediario') ||
        aluno.isIntegralIntermediario === true ||
        aluno.dados?.isIntegralIntermediario === true ||
        String(aluno.modalidade || aluno.dados?.modalidade || '').toUpperCase().includes('INTEGRAL')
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
    for (const g of grupos) {
      if (!g) continue
      let aIds = g.alunosIds || g.dados?.alunosIds || []
      if (typeof aIds === 'string') {
        try { aIds = JSON.parse(aIds) } catch { aIds = [] }
      }
      const isMember = (Array.isArray(aIds) ? aIds : []).some(
        (id: any) => String(id).replace(/^(a_|_ALU)/, '') === cleanStudentId
      )
      
      const gNome = g.nome || g.dados?.nome
      const syncId = g.syncId || g.dados?.syncId || (String(g.id).startsWith('sync-') ? g.id : '')
      const turmaId = syncId ? syncId.replace(/^sync-/, '') : null
      const gTurmaRef = turmaId
        ? (turmas || []).find((t: any) => t && (String(t.id) === turmaId || t.nome === gNome))
        : (turmas || []).find((t: any) => t && t.nome === gNome)

      const isCursandoGrupo = gTurmaRef ? isAlunoCursandoTurma(aluno, gTurmaRef, gTurmaRef.ano || anoLetivo, turmas) : false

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

  // 3. Grupos vinculados às turmas históricas
  if (Array.isArray(grupos) && grupos.length > 0) {
    const rawIds = Array.from(result)
    grupos.forEach(g => {
      if (!g) return
      const gSyncId = String(g.dados?.syncId || g.syncId || '').replace(/^sync-/, '')
      const gNome = g.dados?.nome || g.nome
      if ((gSyncId && rawIds.includes(gSyncId)) || (gNome && rawIds.includes(gNome))) {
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
    const matchedGroup = grupos.find(g => 
      g && (
        String(g.id) === rawTarget || 
        normalizeTurmaText(g.nome || g.dados?.nome) === targetNorm
      )
    )
    if (matchedGroup) {
      let aIds = matchedGroup.alunosIds || matchedGroup.dados?.alunosIds || []
      if (typeof aIds === 'string') {
        try { aIds = JSON.parse(aIds) } catch { aIds = [] }
      }
      const isMember = (Array.isArray(aIds) ? aIds : []).some(
        (id: any) => String(id).replace(/^(a_|_ALU)/, '') === cleanStudentId
      )
      if (isMember) return true

      const syncId = matchedGroup.syncId || matchedGroup.dados?.syncId || (String(matchedGroup.id).startsWith('sync-') ? matchedGroup.id : '')
      const turmaId = syncId ? syncId.replace(/^sync-/, '') : null
      const gTurmaRef = turmaId
        ? turmas.find(t => t && (String(t.id) === turmaId || t.nome === matchedGroup.nome))
        : turmas.find(t => t && t.nome === matchedGroup.nome)
      if (gTurmaRef && isAlunoCursandoTurma(aluno, gTurmaRef, gTurmaRef.ano || anoLetivo, turmas)) {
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

  const tClassesSet = new Set(Array.isArray(studentTurmaNames) ? studentTurmaNames.map(s => s.toLowerCase().trim()) : Array.from(studentTurmaNames).map(s => s.toLowerCase().trim()));
  const tIdsSet = new Set(Array.isArray(studentTurmaIds) ? studentTurmaIds.map(s => s.toLowerCase().trim()) : Array.from(studentTurmaIds).map(s => s.toLowerCase().trim()));
  const gNamesSet = new Set(Array.isArray(studentGroupNames) ? studentGroupNames.map(s => s.toLowerCase().trim()) : Array.from(studentGroupNames).map(s => s.toLowerCase().trim()));
  const gIdsSet = new Set(Array.isArray(studentGroupIds) ? studentGroupIds.map(s => s.toLowerCase().trim()) : Array.from(studentGroupIds).map(s => s.toLowerCase().trim()));

  const targetClasses: string[] = [
    ...(d.targetClasses || []),
    ...(d.turmas || [])
  ].map((x: any) => String(x).trim().toLowerCase()).filter(Boolean);

  const targetClassesIds: string[] = [
    ...(d.targetClassesIds || []),
    ...(d.turmasIds || [])
  ].map((x: any) => String(x).replace(/^[tg]_?/, '').trim().toLowerCase()).filter(Boolean);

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

  const gruposIds: string[] = [
    ...(d.gruposIds || []),
    ...(d.dados?.gruposIds || [])
  ].map((x: any) => String(x).replace(/^[tg]_?/, '').trim().toLowerCase()).filter(Boolean);

  const funcionariosIds: string[] = [
    ...(d.funcionariosIds || []),
    ...(d.colaboradoresIds || [])
  ].map((x: any) => String(x).replace(/^f_?/, '').trim().toLowerCase()).filter(Boolean);

  // 1. Momento global para toda a escola
  const isGlobal = targetClasses.some(tc => 
    ['todos', 'toda a escola', 'todas', 'todas as turmas', 'institucional'].includes(tc)
  ) || d.destino === 'todos';
  if (isGlobal) return true;

  // 2. O aluno foi marcado explicitamente na lista de alunos?
  if (cleanAlunoId && alunosIds.includes(cleanAlunoId)) {
    return true;
  }

  // 3. Se o momento tiver alunos específicos marcados (alunosIds não vazio)
  // e este aluno NÃO estiver na lista:
  // Só pode ver se a turma inteira dele foi explicitamente incluída em targetClasses
  if (alunosIds.length > 0) {
    const classIncluded = Array.from(tClassesSet).some(stn => targetClasses.includes(stn)) ||
                          Array.from(tIdsSet).some(sti => targetClassesIds.includes(sti));
    if (classIncluded) {
      if (aluno) {
        const mDate = momento.data || momento.created_at || d.date || d.created_at;
        if (mDate) {
          const matchingTargets = [...targetClasses, ...targetClassesIds];
          if (matchingTargets.length > 0) {
            const anyValid = matchingTargets.some(tc => canStudentReceiveTurmaContent(aluno, tc, mDate, turmasList));
            if (!anyValid) return false;
          }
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

  // 5. Turma do aluno corresponde?
  const matchesClass = Array.from(tClassesSet).some(stn => 
    targetClasses.some(tc => tc === stn || tc.includes(stn) || stn.includes(tc))
  ) || Array.from(tIdsSet).some(sti => 
    targetClassesIds.some(tId => tId === sti || tId.includes(sti) || sti.includes(tId))
  );

  // 6. Grupo de aluno corresponde?
  const matchesGroup = Array.from(gNamesSet).some(sgn => 
    grupos.some(g => g === sgn || g.includes(sgn) || sgn.includes(g)) ||
    targetClasses.some(tc => tc === sgn || tc.includes(sgn) || sgn.includes(tc))
  ) || Array.from(gIdsSet).some(sgi => 
    gruposIds.some(gid => gid === sgi || gid.includes(sgi) || sgi.includes(gid)) ||
    targetClassesIds.some(tId => tId === sgi || tId.includes(sgi) || sgi.includes(tId))
  );

  if (matchesClass || matchesGroup) {
    if (aluno) {
      const mDate = momento.data || momento.created_at || d.date || d.created_at;
      if (mDate) {
        const matchingTargets = [...targetClasses, ...targetClassesIds];
        if (matchingTargets.length > 0) {
          const anyValid = matchingTargets.some(tc => canStudentReceiveTurmaContent(aluno, tc, mDate, turmasList));
          if (!anyValid) return false;
        }
      }
    }
    return true;
  }

  // 7. Momentos exclusivos de equipe escolar / funcionários (sem nenhuma turma nem grupo do aluno)
  const isStaffOnlyTarget = (targetClasses.length > 0 && targetClasses.every(tc => 
    ['equipe escolar', 'funcionários', 'colaboradores', 'direção', 'coordenação', 'secretaria', 'financeiro'].some(s => tc.toLowerCase().includes(s))
  )) || (targetClasses.length === 0 && grupos.length === 0 && funcionariosIds.length > 0);

  if (isStaffOnlyTarget) {
    return false;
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

