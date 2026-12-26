import { isRegistroApenasSaida } from '@/lib/frequenciaEngine'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { recordAtendimentoAudit } from './configStore'
import { normalizeText, resolveRegisteredFamilyBundle } from './contactUpdateService'

const SCHOOL_TZ = 'America/Campo_Grande'

export interface AttendanceEntryInfo {
  registrada: boolean
  tipo: 'catraca' | 'manual' | 'totem' | null
  metodoLabel: string
  horario: string | null
  todasEntradas: string[]
  dispositivo?: string | null
  registradoPor?: string | null
  detalhes: string
}

export interface AttendanceExitInfo {
  registrada: boolean
  tipo: 'catraca' | 'rfid' | 'portaria' | 'manual' | null
  metodoLabel: string
  horario: string | null
  responsavel?: string | null
  detalhes: string
}

export interface StudentDayAttendanceResult {
  data: string
  status: 'presente' | 'presente_parcial' | 'falta' | 'falta_justificada' | 'sem_registro'
  statusLabel: string
  estaNoColegio: boolean
  justificativa: string | null
  origemFalta?: string | null
  temposResumo?: string | null
  entrada: AttendanceEntryInfo | null
  saida: AttendanceExitInfo | null
  situacaoResumo: string
}

export function getCampoGrandeTodayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SCHOOL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + deltaDays)
  return d.toISOString().slice(0, 10)
}

/**
 * Formata horário de `frequencias` / `portaria_eventos` / `saida_calls` seguindo exatamente
 * as regras de `/academico/frequencia` (incluindo timestamps locais `+00:00` das catracas iDFace).
 */
export function formatPortariaOrFreqTime(rawTime?: string | null): string | undefined {
  if (!rawTime) return undefined
  const str = String(rawTime).trim()
  if (!str) return undefined

  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(str)) {
    const parts = str.split(':')
    return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`
  }

  // Catracas gravam hora local sem milissegundos com sufixo +00:00 (ex: 2026-10-23T06:56:18+00:00)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\+00(:00)?)?$/.test(str)) {
    const timePart = str.split('T')[1]
    if (timePart && timePart.length >= 5) return timePart.slice(0, 5)
  }

  const parsed = new Date(str)
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleTimeString('pt-BR', {
      timeZone: SCHOOL_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
  }

  return undefined
}

function formatCallDateKeyCampoGrande(rawDt?: string | null): string {
  const str = String(rawDt || '').trim()
  if (!str) return ''
  const normalized =
    str.includes('T') && !str.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(str)
      ? `${str}-04:00`
      : str
  const parsed = new Date(normalized)
  if (!Number.isNaN(parsed.getTime())) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: SCHOOL_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(parsed)
  }
  return str.slice(0, 10)
}

function normalizeIdKey(id: unknown): string {
  const s = String(id ?? '').trim()
  return s.replace(/^0+/, '') || s
}

function getStudentAllRefs(aluno: any): string[] {
  const raw = [
    aluno?.id,
    aluno?.matricula,
    aluno?.codigo,
    aluno?.dados?.codigo,
    aluno?.dados?.codigoAluno,
    aluno?.dados?.id,
  ]
  const refs = new Set<string>()
  for (const v of raw) {
    const s = String(v ?? '').trim()
    if (!s) continue
    refs.add(s)
    const stripped = s.replace(/^0+/, '')
    if (stripped) refs.add(stripped)
  }
  return Array.from(refs)
}

const PT_MONTH_MAP: Record<string, string> = {
  janeiro: '01', jan: '01',
  fevereiro: '02', fev: '02',
  marco: '03', mar: '03',
  abril: '04', abr: '04',
  maio: '05', mai: '05',
  junho: '06', jun: '06',
  julho: '07', jul: '07',
  agosto: '08', ago: '08',
  setembro: '09', set: '09',
  outubro: '10', out: '10',
  novembro: '11', nov: '11',
  dezembro: '12', dez: '12',
}

function getLastDayOfMonth(year: number, month1Based: number): string {
  const last = new Date(Date.UTC(year, month1Based, 0)).getUTCDate()
  return `${year}-${String(month1Based).padStart(2, '0')}-${String(last).padStart(2, '0')}`
}

export function parseAttendanceDateQuery(params: {
  data?: string | null
  mes?: string | null
  now?: Date
}): {
  targetDate: string
  rangeStart: string
  rangeEnd: string
  isSpecificPastDate: boolean
  mesFiltro: string | null
} {
  const today = getCampoGrandeTodayIso(params.now)
  const currentYear = Number(today.slice(0, 4))
  const rawData = normalizeText(params.data)
  const rawMes = normalizeText(params.mes)

  if (rawMes) {
    let yearNum = currentYear
    let monthNum = 0
    const ymMatch = rawMes.match(/^(\d{4})[-/](\d{1,2})$/)
    const brMyMatch = rawMes.match(/^(\d{1,2})[-/](\d{4})$/)
    if (ymMatch) {
      yearNum = Number(ymMatch[1])
      monthNum = Number(ymMatch[2])
    } else if (brMyMatch) {
      monthNum = Number(brMyMatch[1])
      yearNum = Number(brMyMatch[2])
    } else {
      const yearInTxt = rawMes.match(/\b(20\d{2})\b/)
      if (yearInTxt) yearNum = Number(yearInTxt[1])
      for (const [mName, mNum] of Object.entries(PT_MONTH_MAP)) {
        if (new RegExp(`\\b${mName}\\b`).test(rawMes)) {
          monthNum = Number(mNum)
          break
        }
      }
    }
    if (monthNum >= 1 && monthNum <= 12) {
      const ym = `${yearNum}-${String(monthNum).padStart(2, '0')}`
      return {
        targetDate: today,
        rangeStart: `${ym}-01`,
        rangeEnd: getLastDayOfMonth(yearNum, monthNum),
        isSpecificPastDate: false,
        mesFiltro: ym,
      }
    }
  }

  let targetDate = today
  let isSpecificPastDate = false

  if (rawData) {
    if (rawData === 'ontem') {
      targetDate = addDaysIso(today, -1)
      isSpecificPastDate = true
    } else if (rawData === 'anteontem') {
      targetDate = addDaysIso(today, -2)
      isSpecificPastDate = true
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(rawData)) {
      targetDate = rawData
      isSpecificPastDate = rawData !== today
    } else {
      const br = rawData.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
      if (br) {
        targetDate = `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`
        isSpecificPastDate = targetDate !== today
      }
    }
  }

  const monthStart = `${targetDate.slice(0, 7)}-01`
  const thirtyDaysBack = addDaysIso(targetDate, -30)
  const rangeStart = thirtyDaysBack < monthStart ? thirtyDaysBack : monthStart
  const rangeEnd = targetDate > today ? targetDate : today

  return {
    targetDate,
    rangeStart,
    rangeEnd,
    isSpecificPastDate,
    mesFiltro: null,
  }
}

function summarizeTempos(rawTempos: any): {
  summaryText: string | null
  hasP: boolean
  hasF: boolean
  hasJ: boolean
} {
  if (!rawTempos || typeof rawTempos !== 'object') {
    return { summaryText: null, hasP: false, hasF: false, hasJ: false }
  }
  const entries = Object.entries(rawTempos).filter(([, v]) => v === 'P' || v === 'F' || v === 'J')
  if (entries.length === 0) {
    return { summaryText: null, hasP: false, hasF: false, hasJ: false }
  }
  entries.sort(([a], [b]) => Number(a) - Number(b))
  const labels: Record<string, string> = { P: 'Presente', F: 'Falta', J: 'Justificada' }
  let hasP = false
  let hasF = false
  let hasJ = false
  const parts: string[] = []
  for (const [k, val] of entries) {
    if (val === 'P') hasP = true
    if (val === 'F') hasF = true
    if (val === 'J') hasJ = true
    parts.push(`${k}º tempo: ${labels[String(val)] || val}`)
  }
  return {
    summaryText: parts.join(' | '),
    hasP,
    hasF,
    hasJ,
  }
}

/**
 * Consolida a situação exata do aluno em uma data a partir de `frequencias`, `portaria_eventos` e `saida_calls`.
 */
export function evaluateStudentDayAttendance(params: {
  aluno: any
  dateStr: string
  freqRecord?: any | null
  portariaEvents?: any[]
  saidaCalls?: any[]
}): StudentDayAttendanceResult {
  const { aluno, dateStr, freqRecord, portariaEvents = [], saidaCalls = [] } = params
  const studentRefKeys = new Set(getStudentAllRefs(aluno).map((r) => normalizeIdKey(r)))

  const matchingPortaria = portariaEvents
    .filter((ev: any) => {
      if (!ev) return false
      const evAId = normalizeIdKey(ev.aluno_id || ev.alunoId || '')
      const evEqId = normalizeIdKey(ev.user_id_equipamento || '')
      if (!studentRefKeys.has(evAId) && !studentRefKeys.has(evEqId)) return false
      const evDate = String(ev.data_hora || ev.created_at || ev.data || '').slice(0, 10)
      if (evDate !== dateStr) return false
      if (ev.status) {
        const st = String(ev.status).toLowerCase().trim()
        if (!['sucesso', 'liberado', 'autorizado', 'ok', 'permitido', 'entrada'].includes(st)) {
          return false
        }
      }
      return true
    })
    .sort((a: any, b: any) => String(a.data_hora || '').localeCompare(String(b.data_hora || '')))

  const portariaEntradas = matchingPortaria.filter(
    (ev: any) => String(ev.sentido || ev.tipo || '').toLowerCase() !== 'saida'
  )
  const portariaSaidas = matchingPortaria.filter(
    (ev: any) => String(ev.sentido || ev.tipo || '').toLowerCase() === 'saida'
  )

  const catracaEntradasHoras = Array.from(
    new Set(
      portariaEntradas
        .map((ev: any) => formatPortariaOrFreqTime(ev.data_hora || ev.created_at || ev.data))
        .filter((h): h is string => Boolean(h))
    )
  )
  const firstPortariaEntrada = portariaEntradas[0] || null
  const horaCatracaEntrada = catracaEntradasHoras[0] || undefined
  const lastPortariaSaida = portariaSaidas[portariaSaidas.length - 1] || null
  const horaCatracaSaida = lastPortariaSaida
    ? formatPortariaOrFreqTime(lastPortariaSaida.data_hora || lastPortariaSaida.created_at || lastPortariaSaida.data)
    : undefined

  // Chamada confirmada em /saida/calls
  const matchingSaidasCalls = saidaCalls
    .filter((c: any) => {
      const cStudentKey = normalizeIdKey(c?.studentId || c?.alunoId || c?.aluno_id || '')
      if (!studentRefKeys.has(cStudentKey)) return false
      const st = String(c?.status || '').toLowerCase()
      if (st === 'cancelled' || st === 'cancelado' || c?.isRevert) return false
      if (st !== 'confirmed' && st !== 'confirmado') return false
      const cDate = formatCallDateKeyCampoGrande(c?.confirmedAt || c?.calledAt || c?.created_at)
      return cDate === dateStr
    })
    .sort((a: any, b: any) =>
      String(a?.confirmedAt || a?.calledAt || '').localeCompare(
        String(b?.confirmedAt || b?.calledAt || '')
      )
    )
  const lastChamadaConfirmada = matchingSaidasCalls[matchingSaidasCalls.length - 1] || null

  const dados = freqRecord?.dados && typeof freqRecord.dados === 'object' ? freqRecord.dados : freqRecord || {}
  const isSaidaOnly = Boolean(freqRecord && isRegistroApenasSaida(freqRecord))
  const rawJustificativa = String(freqRecord?.justificativa || dados?.justificativa || '').trim()
  const rawObs = String(dados?.observacao || dados?.motivoJustificativa || '').trim()
  const temposInfo = summarizeTempos(freqRecord?.tempos || dados?.tempos)

  const registradoPor = String(freqRecord?.registradoPor || dados?.registradoPor || '').trim()
  const origem = String(freqRecord?.origem || dados?.origem || '').toLowerCase().trim()
  const isIndefinido = Boolean(dados?.horarioIndefinido || freqRecord?.horarioIndefinido)

  // --- STATUS DO DIA ---
  let status: StudentDayAttendanceResult['status'] = 'sem_registro'
  let statusLabel = 'Sem registro de frequência neste dia'
  let origemFalta: string | null = null

  if (freqRecord && !isSaidaOnly) {
    const isJustificada =
      rawJustificativa.toLowerCase().includes('justifica') ||
      (temposInfo.hasJ && !temposInfo.hasF && !temposInfo.hasP && freqRecord.presente === false)

    if (isJustificada) {
      status = 'falta_justificada'
      statusLabel = 'Falta Justificada'
    } else if (
      freqRecord.presente === false ||
      (temposInfo.hasF && !temposInfo.hasP)
    ) {
      status = 'falta'
      statusLabel = 'Falta'
      if (origem === 'totem' || registradoPor.toLowerCase().includes('totem')) {
        origemFalta = 'Totem / Fechamento automático'
      } else if (registradoPor) {
        origemFalta = registradoPor
      } else {
        origemFalta = 'Chamada do professor / Manual'
      }
    } else if (temposInfo.hasP && temposInfo.hasF) {
      status = 'presente_parcial'
      statusLabel = 'Presente (com ausência parcial)'
    } else if (freqRecord.presente !== false || temposInfo.hasP || firstPortariaEntrada) {
      status = 'presente'
      statusLabel = 'Presente'
    }
  } else if (firstPortariaEntrada) {
    // Registro sintetizado diretamente pela catraca iDFace (mesmo sem chamada lançada ainda)
    status = 'presente'
    statusLabel = 'Presente'
  }

  // --- ENTRADA ---
  let entrada: AttendanceEntryInfo | null = null
  if (status === 'presente' || status === 'presente_parcial') {
    const isCatracaEntrada =
      !isIndefinido &&
      (Boolean(firstPortariaEntrada) ||
        (!isSaidaOnly &&
          (origem === 'catraca' ||
            registradoPor.toLowerCase().includes('catraca') ||
            registradoPor.toLowerCase().includes('idface'))))

    const isTotemEntrada =
      !isIndefinido &&
      !isCatracaEntrada &&
      !isSaidaOnly &&
      (origem === 'totem' || registradoPor.toLowerCase().includes('totem'))

    const dbEntradasArr = Array.isArray(dados?.entradas)
      ? dados.entradas.map((e: any) => formatPortariaOrFreqTime(e?.hora || e)).filter(Boolean) as string[]
      : []
    const todasEntradas = dbEntradasArr.length > 0 ? dbEntradasArr : catracaEntradasHoras

    const horaEntradaExplicit = isIndefinido
      ? null
      : formatPortariaOrFreqTime(
          dados?.horaEntrada ||
            (!isSaidaOnly ? freqRecord?.horaRegistro || dados?.horaRegistro : null) ||
            horaCatracaEntrada
        ) || null

    if (isCatracaEntrada) {
      const disp = firstPortariaEntrada?.dispositivo_nome || 'Catraca iDFace'
      const horarioDisplay = horaEntradaExplicit || horaCatracaEntrada || null
      entrada = {
        registrada: true,
        tipo: 'catraca',
        metodoLabel: `Catraca (${disp})`,
        horario: horarioDisplay,
        todasEntradas: todasEntradas.length > 0 ? todasEntradas : horarioDisplay ? [horarioDisplay] : [],
        dispositivo: disp,
        registradoPor: registradoPor || disp,
        detalhes:
          todasEntradas.length > 1
            ? `Entrada registrada na ${disp} (${todasEntradas.join(', ')})`
            : `Entrada registrada na ${disp}${horarioDisplay ? ` às ${horarioDisplay}` : ''}`,
      }
    } else if (isTotemEntrada) {
      entrada = {
        registrada: true,
        tipo: 'totem',
        metodoLabel: 'Totem',
        horario: horaEntradaExplicit,
        todasEntradas: horaEntradaExplicit ? [horaEntradaExplicit] : [],
        registradoPor: registradoPor || 'Totem',
        detalhes: `Entrada registrada via Totem${horaEntradaExplicit ? ` às ${horaEntradaExplicit}` : ''}`,
      }
    } else {
      let quem = String(dados?.usuarioNome || registradoPor || '').trim()
      if (quem.startsWith('Manual (') && quem.endsWith(')')) {
        quem = quem.slice(8, -1).trim()
      }
      const hasOperator = quem && quem !== 'Manual' && quem !== 'Manual (Auto)'
      entrada = {
        registrada: true,
        tipo: 'manual',
        metodoLabel: hasOperator ? `Manual (${quem})` : 'Manual',
        horario: isIndefinido ? null : horaEntradaExplicit,
        todasEntradas: !isIndefinido && horaEntradaExplicit ? [horaEntradaExplicit] : [],
        registradoPor: hasOperator ? quem : 'Manual',
        detalhes: isIndefinido
          ? `Presença confirmada manualmente${hasOperator ? ` por ${quem}` : ''} (sem horário informado)`
          : `Entrada lançada manualmente${hasOperator ? ` por ${quem}` : ''}${horaEntradaExplicit ? ` às ${horaEntradaExplicit}` : ''}`,
      }
    }
  }

  // --- SAÍDA ---
  let saida: AttendanceExitInfo | null = null
  const isSaidaCancelada = Boolean(dados?.saidaCancelada || freqRecord?.saidaCancelada)
  const lastSaidaArrItem =
    Array.isArray(dados?.saidas) && dados.saidas.length > 0
      ? dados.saidas[dados.saidas.length - 1]
      : null
  const rawFreqSaidaHora =
    dados?.saidaHorario && String(dados.saidaHorario) !== 'null'
      ? dados.saidaHorario
      : lastSaidaArrItem?.hora || lastSaidaArrItem?.horario || null
  const rawFreqSaidaResp =
    dados?.saidaResponsavel && String(dados.saidaResponsavel) !== 'null'
      ? String(dados.saidaResponsavel).trim()
      : lastSaidaArrItem?.responsavel
        ? String(lastSaidaArrItem.responsavel).trim()
        : null
  const rawFreqSaidaOrigem =
    dados?.saidaOrigem && String(dados.saidaOrigem) !== 'null'
      ? String(dados.saidaOrigem).toLowerCase().trim()
      : lastSaidaArrItem?.origem
        ? String(lastSaidaArrItem.origem).toLowerCase().trim()
        : null

  if (!isSaidaCancelada) {
    const rawSaidaTime =
      (lastChamadaConfirmada ? lastChamadaConfirmada.confirmedAt || lastChamadaConfirmada.calledAt : null) ||
      rawFreqSaidaHora ||
      horaCatracaSaida

    const horaSaidaFormatted = formatPortariaOrFreqTime(rawSaidaTime) || null
    const respSaida =
      String(
        lastChamadaConfirmada?.guardianName ||
          lastChamadaConfirmada?.responsavel ||
          rawFreqSaidaResp ||
          ''
      ).trim() || null

    if (horaSaidaFormatted || lastChamadaConfirmada || lastPortariaSaida || rawFreqSaidaHora || rawFreqSaidaResp) {
      const callSourceNorm = String(lastChamadaConfirmada?.source || '').toLowerCase()
      const callGuardianIdNorm = String(lastChamadaConfirmada?.guardianId || '').toLowerCase()
      const respNorm = String(respSaida || '').toLowerCase()

      const isCatracaSaida =
        Boolean(lastPortariaSaida) ||
        rawFreqSaidaOrigem === 'catraca' ||
        rawFreqSaidaOrigem === 'idface' ||
        callSourceNorm === 'idface' ||
        callSourceNorm === 'catraca' ||
        callGuardianIdNorm === 'catraca-saida' ||
        respNorm.includes('catraca')

      const isRfidSaida =
        !isCatracaSaida &&
        (rawFreqSaidaOrigem === 'rfid' ||
          callSourceNorm === 'rfid' ||
          callGuardianIdNorm.startsWith('rfid-'))

      const isPortariaSaida =
        !isCatracaSaida &&
        !isRfidSaida &&
        (rawFreqSaidaOrigem === 'chamadas' ||
          rawFreqSaidaOrigem === 'portaria' ||
          rawFreqSaidaOrigem === 'qrcode' ||
          (Boolean(lastChamadaConfirmada) &&
            callGuardianIdNorm !== 'manual-infantil' &&
            callGuardianIdNorm !== 'frequencia-diario'))

      if (isCatracaSaida) {
        saida = {
          registrada: true,
          tipo: 'catraca',
          metodoLabel: 'Catraca iDFace',
          horario: horaSaidaFormatted,
          responsavel: respSaida,
          detalhes: `Saída na Catraca iDFace${horaSaidaFormatted ? ` às ${horaSaidaFormatted}` : ''}${respSaida ? ` (${respSaida})` : ''}`,
        }
      } else if (isRfidSaida) {
        saida = {
          registrada: true,
          tipo: 'rfid',
          metodoLabel: 'Cartão RFID (Portaria)',
          horario: horaSaidaFormatted,
          responsavel: respSaida,
          detalhes: `Saída via Cartão RFID${horaSaidaFormatted ? ` às ${horaSaidaFormatted}` : ''}${respSaida ? ` (Retirado por: ${respSaida})` : ''}`,
        }
      } else if (isPortariaSaida) {
        saida = {
          registrada: true,
          tipo: 'portaria',
          metodoLabel: 'Portaria (/chamadas)',
          horario: horaSaidaFormatted,
          responsavel: respSaida,
          detalhes: `Saída confirmada na Portaria${horaSaidaFormatted ? ` às ${horaSaidaFormatted}` : ''}${respSaida ? ` (Retirado por: ${respSaida})` : ''}`,
        }
      } else {
        saida = {
          registrada: true,
          tipo: 'manual',
          metodoLabel: 'Manual',
          horario: horaSaidaFormatted,
          responsavel: respSaida,
          detalhes: `Saída registrada manualmente${horaSaidaFormatted ? ` às ${horaSaidaFormatted}` : ''}${respSaida ? ` (Retirado por: ${respSaida})` : ''}`,
        }
      }
    }
  }

  // --- ESTÁ NO COLÉGIO AGORA? ---
  let estaNoColegio = false
  if (status === 'presente' || status === 'presente_parcial') {
    if (!saida) {
      estaNoColegio = true
    } else if (entrada?.todasEntradas && entrada.todasEntradas.length > 0 && saida.horario) {
      const lastEntradaHora = entrada.todasEntradas[entrada.todasEntradas.length - 1]
      if (lastEntradaHora > saida.horario) {
        estaNoColegio = true
      }
    }
  }

  const justificativaFinal =
    status === 'falta_justificada'
      ? rawObs || (rawJustificativa && rawJustificativa !== 'Justificada' ? rawJustificativa : 'Falta justificada')
      : rawObs || null

  let situacaoResumo = ''
  if (status === 'sem_registro') {
    situacaoResumo = saida
      ? `Sem registro de entrada/chamada, mas consta ${saida.detalhes}.`
      : 'Ainda não há registro de entrada, chamada ou falta para esta data.'
  } else if (status === 'falta') {
    situacaoResumo = `Falta registrada (${origemFalta || 'Chamada'}).`
  } else if (status === 'falta_justificada') {
    situacaoResumo = `Falta justificada${justificativaFinal ? `: ${justificativaFinal}` : '.'}`
  } else if (estaNoColegio) {
    situacaoResumo = `${statusLabel}. ${entrada?.detalhes || 'Presente no colégio'} — sem registro de saída até o momento (está no colégio).`
  } else {
    situacaoResumo = `${statusLabel}. ${entrada?.detalhes || ''} | ${saida?.detalhes || 'Saída registrada'}.`.trim()
  }

  return {
    data: dateStr,
    status,
    statusLabel,
    estaNoColegio,
    justificativa: justificativaFinal,
    origemFalta,
    temposResumo: temposInfo.summaryText,
    entrada,
    saida,
    situacaoResumo,
  }
}

export interface AttendanceQueryDeps {
  supabase?: any
  resolveFamilyBundleFn?: typeof resolveRegisteredFamilyBundle
  now?: Date
}

/**
 * Consulta frequência, presença atual no colégio, método de entrada (catraca/manual/totem),
 * saída e faltas/justificativas EXCLUSIVAMENTE para responsável identificado pelo telefone.
 */
export async function queryLinkedStudentsAttendance(
  params: {
    identifiedResponsavelId?: string | null
    senderPhoneE164: string
    isSimulator: boolean
    alunoNomeOuId?: string | null
    data?: string | null
    mes?: string | null
    conversationId: string
    assistantName: string
  },
  deps: AttendanceQueryDeps = {}
) {
  const resolveBundle = deps.resolveFamilyBundleFn || resolveRegisteredFamilyBundle
  const supabase = deps.supabase || getAdminClient()

  // REGRA CRÍTICA: só permite consultar frequência se o responsável estiver identificado pelo telefone
  const family = await resolveBundle({
    identifiedResponsavelId: params.identifiedResponsavelId,
    senderPhoneE164: params.senderPhoneE164,
    isSimulator: params.isSimulator,
    requirePhoneMatch: true,
  })

  if (!family.ok || !family.phoneVerified || !family.responsavel) {
    return {
      ok: false,
      status: 'not_identified',
      message:
        'Por segurança e privacidade (LGPD), a consulta de frequência e presença do aluno no colégio só está liberada quando o contato é feito pelo WhatsApp/telefone já cadastrado do responsável. Se mudou de número, posso transferir para a Secretaria atualizar seu cadastro.',
    }
  }

  const linkedAlunos = family.alunos || []
  if (linkedAlunos.length === 0) {
    return {
      ok: false,
      status: 'no_students',
      responsavelId: String(family.responsavel.id),
      message: 'Não encontrei alunos ativos vinculados ao seu cadastro de responsável.',
    }
  }

  let targetAlunos = linkedAlunos
  const q = normalizeText(params.alunoNomeOuId)
  if (q) {
    const filtered = linkedAlunos.filter(
      (a: any) =>
        String(a.id) === String(params.alunoNomeOuId || '').trim() ||
        String(a.matricula || '') === String(params.alunoNomeOuId || '').trim() ||
        normalizeText(a.nome).includes(q)
    )
    if (filtered.length > 0) {
      targetAlunos = filtered
    } else {
      return {
        ok: false,
        status: 'student_not_found',
        responsavelId: String(family.responsavel.id),
        message: `Não encontrei "${params.alunoNomeOuId}" entre os alunos vinculados ao seu cadastro (${linkedAlunos.map((a: any) => a.nome).join(', ')}).`,
      }
    }
  }

  const { targetDate, rangeStart, rangeEnd, mesFiltro } = parseAttendanceDateQuery({
    data: params.data,
    mes: params.mes,
    now: deps.now,
  })

  const allStudentRefs = Array.from(new Set(targetAlunos.flatMap((a: any) => getStudentAllRefs(a))))
  const uuidRefs = allStudentRefs.filter((r) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r)
  )
  const nonUuidRefs = allStudentRefs.filter(
    (r) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r)
  )
  const portariaOrParts: string[] = []
  if (uuidRefs.length > 0) portariaOrParts.push(`aluno_id.in.(${uuidRefs.join(',')})`)
  for (const ref of nonUuidRefs) {
    const safe = ref.replace(/["\\,()]/g, '')
    if (!safe) continue
    portariaOrParts.push(`aluno_id.eq."${safe}"`)
    portariaOrParts.push(`user_id_equipamento.eq."${safe}"`)
  }

  const turmaIds = Array.from(
    new Set(targetAlunos.map((a: any) => String(a.turma || '').trim()).filter(Boolean))
  )

  const [freqRes, portariaRes, saidaRes, turmasRes] = await Promise.all([
    supabase
      .from('frequencias')
      .select('*')
      .in('aluno_id', allStudentRefs)
      .gte('data', rangeStart)
      .lte('data', rangeEnd)
      .order('data', { ascending: false })
      .limit(500),
    portariaOrParts.length > 0
      ? supabase
          .from('portaria_eventos')
          .select('id, data_hora, user_id_equipamento, aluno_id, dispositivo_nome, tipo, status')
          .or(portariaOrParts.join(','))
          .gte('data_hora', `${rangeStart}T00:00:00`)
          .lte('data_hora', `${rangeEnd}T23:59:59`)
          .order('data_hora', { ascending: true })
          .limit(500)
      : Promise.resolve({ data: [] }),
    allStudentRefs.length > 0
      ? supabase
          .from('saida_calls')
          .select('id, dados, created_at')
          .or(allStudentRefs.map((r) => `dados->>studentId.eq."${r.replace(/["\\]/g, '')}"`).join(','))
          .gte('created_at', `${rangeStart}T00:00:00-04:00`)
          .lte('created_at', `${rangeEnd}T23:59:59.999-04:00`)
          .order('created_at', { ascending: false })
          .limit(300)
      : Promise.resolve({ data: [] }),
    turmaIds.length > 0
      ? supabase.from('turmas').select('id, codigo, nome').limit(200)
      : Promise.resolve({ data: [] }),
  ])

  const turmasMap = new Map<string, string>()
  for (const t of turmasRes?.data || []) {
    if (t?.id) turmasMap.set(String(t.id), String(t.nome || t.id))
    if (t?.codigo) turmasMap.set(String(t.codigo), String(t.nome || t.codigo))
  }

  const rawFreqs = (freqRes?.data || []).map((row: any) => ({ ...row, ...(row.dados || {}) }))
  const rawPortaria = portariaRes?.data || []
  const rawSaidaCalls = (saidaRes?.data || []).map((r: any) => ({
    id: r.id,
    created_at: r.created_at,
    ...(r.dados || {}),
  }))

  const alunosResultados = targetAlunos.map((aluno: any) => {
    const refKeys = new Set(getStudentAllRefs(aluno).map((r) => normalizeIdKey(r)))

    // Deduplica registros de frequência por data mantendo o mais recente
    const freqByDate = new Map<string, any>()
    for (const f of rawFreqs) {
      if (!refKeys.has(normalizeIdKey(f.aluno_id || f.alunoId || ''))) continue
      const dt = String(f.data || '').split('T')[0]
      if (!dt) continue
      const existing = freqByDate.get(dt)
      if (!existing) {
        freqByDate.set(dt, f)
      } else {
        const prevTs = new Date(existing.updated_at || existing.created_at || existing.data).getTime()
        const nextTs = new Date(f.updated_at || f.created_at || f.data).getTime()
        if (nextTs > prevTs) freqByDate.set(dt, f)
      }
    }

    // Coleta todas as datas do período que tiveram frequência, entrada na catraca ou saída confirmada
    const allDatesInPeriod = new Set<string>(freqByDate.keys())
    for (const ev of rawPortaria) {
      const evA = normalizeIdKey(ev.aluno_id || '')
      const evEq = normalizeIdKey(ev.user_id_equipamento || '')
      if (refKeys.has(evA) || refKeys.has(evEq)) {
        const dt = String(ev.data_hora || '').slice(0, 10)
        if (dt) allDatesInPeriod.add(dt)
      }
    }
    for (const sc of rawSaidaCalls) {
      if (refKeys.has(normalizeIdKey(sc.studentId || sc.alunoId || ''))) {
        const dt = formatCallDateKeyCampoGrande(sc.confirmedAt || sc.calledAt || sc.created_at)
        if (dt) allDatesInPeriod.add(dt)
      }
    }

    const diaConsultado = evaluateStudentDayAttendance({
      aluno,
      dateStr: targetDate,
      freqRecord: freqByDate.get(targetDate) || null,
      portariaEvents: rawPortaria,
      saidaCalls: rawSaidaCalls,
    })

    const historicoPeriodo = Array.from(allDatesInPeriod)
      .sort((a, b) => b.localeCompare(a))
      .map((dt) =>
        evaluateStudentDayAttendance({
          aluno,
          dateStr: dt,
          freqRecord: freqByDate.get(dt) || null,
          portariaEvents: rawPortaria,
          saidaCalls: rawSaidaCalls,
        })
      )
      .filter((d) => d.status !== 'sem_registro')

    let presencas = 0
    let faltas = 0
    let justificadas = 0
    for (const h of historicoPeriodo) {
      if (h.status === 'presente' || h.status === 'presente_parcial') presencas++
      else if (h.status === 'falta') faltas++
      else if (h.status === 'falta_justificada') justificadas++
    }
    const totalDiasComRegistro = presencas + faltas + justificadas
    const taxaPresencaPct =
      totalDiasComRegistro > 0 ? Math.round(((presencas + justificadas) / totalDiasComRegistro) * 100) : null

    const turmaRaw = String(aluno.turma || '').trim()
    const turmaNome = turmasMap.get(turmaRaw) || turmaRaw || 'Turma não informada'

    return {
      alunoId: String(aluno.id),
      nome: String(aluno.nome || ''),
      turma: turmaNome,
      diaConsultado,
      resumoPeriodo: {
        inicio: rangeStart,
        fim: rangeEnd,
        totalDiasComRegistro,
        presencas,
        faltas,
        justificadas,
        taxaPresencaPct,
      },
      ultimosRegistros: historicoPeriodo.slice(0, 10),
    }
  })

  await recordAtendimentoAudit({
    actorType: 'ai',
    actorName: params.assistantName,
    action: 'attendance_queried_by_ai',
    entityType: 'responsavel',
    entityId: String(family.responsavel.id),
    conversationId: params.conversationId,
    phoneE164: params.senderPhoneE164,
    summary: `Frequência/presença consultada via conversa para ${alunosResultados.map((a: any) => a.nome).join(', ')} (data ${targetDate})`,
    payload: {
      responsavelId: String(family.responsavel.id),
      targetDate,
      mesFiltro,
      alunosIds: alunosResultados.map((a: any) => a.alunoId),
    },
    lgpdSensitive: true,
  }).catch(() => {})

  return {
    ok: true,
    status: 'ok',
    responsavelId: String(family.responsavel.id),
    responsavelNome: String(family.responsavel.nome || ''),
    dataConsultada: targetDate,
    hojeDataCampoGrande: getCampoGrandeTodayIso(deps.now),
    alunos: alunosResultados,
  }
}
