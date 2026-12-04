export type FotoBiometriaEstado = 'recusada' | 'analisando' | 'aprovada'

export interface FotoBiometriaStatus {
  estado?: FotoBiometriaEstado
  recusada: boolean
  analisando?: boolean
  motivoOriginal: string
  motivoPtBr: string
  dicaAcao: string
  dispositivoNome?: string | null
  dispositivoIp?: string | null
  atualizadoEm: string
}

export interface PortariaSyncPhotoRow {
  foto_enviada?: boolean | null
  erro_detalhe?: string | null
  updated_at?: string | null
  ultima_sync?: string | null
  dispositivo_nome?: string | null
  dispositivo_ip?: string | null
  dispositivo?: { nome?: string | null; ip?: string | null } | null
}

function normalizeErrorText(value?: string | null): string {
  return String(value || '').trim()
}

function extractInnerCatracaReason(rawError: string): string {
  const match = rawError.match(/biometria\s+recusada(?:\s+pela\s+catraca)?\s*\(([^)]+)\)/i)
  if (match && match[1]) {
    return match[1].trim()
  }
  return rawError.trim()
}

export function isBiometricPhotoRejectionError(erroDetalhe?: string | null): boolean {
  const raw = normalizeErrorText(erroDetalhe)
  if (!raw) return false

  const lower = raw.toLowerCase()

  // Ignora erros puramente de rede/autenticação/fila
  if (
    lower.includes('aguardando daemon') ||
    lower.includes('timed out') ||
    lower.includes('fetch failed') ||
    lower.includes('econnrefused')
  ) {
    return false
  }

  return (
    lower.includes('biometria recusada') ||
    lower.includes('foto recusada') ||
    lower.includes('recusada pela catraca') ||
    lower.includes('face too close') ||
    lower.includes('close to image border') ||
    lower.includes('close to border') ||
    lower.includes('no face') ||
    lower.includes('face not found') ||
    lower.includes('face not detected') ||
    lower.includes('more than one face') ||
    lower.includes('multiple face') ||
    lower.includes('face too small') ||
    lower.includes('image too blurry') ||
    lower.includes('blurry') ||
    lower.includes('face occluded') ||
    lower.includes('eyes closed') ||
    lower.includes('face angle') ||
    lower.includes('spoof') ||
    lower.includes('liveness') ||
    lower.includes('face exists') ||
    lower.includes('low quality') ||
    lower.includes('poor quality') ||
    lower.includes('bad lighting')
  )
}

export function translateControlIdPhotoErrorPtBr(rawError?: string | null): {
  motivoPtBr: string
  dicaAcao: string
} {
  const raw = normalizeErrorText(rawError)
  const inner = extractInnerCatracaReason(raw).toLowerCase()

  if (
    inner.includes('too close') ||
    inner.includes('image border') ||
    inner.includes('border') ||
    inner.includes('borda')
  ) {
    return {
      motivoPtBr:
        'A catraca recusou esta foto porque o rosto ficou muito próximo das bordas da imagem.',
      dicaAcao:
        'Refaça a foto afastando um pouco ou reduzindo o zoom, deixando o rosto inteiro centralizado dentro do círculo.',
    }
  }

  if (
    inner.includes('no face') ||
    inner.includes('not found') ||
    inner.includes('not detected') ||
    inner.includes('nenhum rosto')
  ) {
    return {
      motivoPtBr:
        'A catraca não conseguiu identificar nenhum rosto nítido nesta foto.',
      dicaAcao:
        'Refaça a foto de frente para a câmera, com o rosto inteiro visível e sem cortes.',
    }
  }

  if (
    inner.includes('more than one') ||
    inner.includes('multiple') ||
    inner.includes('mais de um rosto')
  ) {
    return {
      motivoPtBr:
        'A catraca recusou a foto porque identificou mais de um rosto na imagem.',
      dicaAcao:
        'Refaça a foto garantindo que apenas o(a) aluno(a) apareça no enquadramento.',
    }
  }

  if (
    inner.includes('too small') ||
    inner.includes('too far') ||
    inner.includes('low resolution') ||
    inner.includes('muito pequeno')
  ) {
    return {
      motivoPtBr:
        'A catraca recusou a foto porque o rosto ficou muito pequeno ou distante na imagem.',
      dicaAcao:
        'Refaça a foto aproximando mais o rosto no centro do círculo de enquadramento.',
    }
  }

  if (
    inner.includes('blur') ||
    inner.includes('focus') ||
    inner.includes('low quality') ||
    inner.includes('poor quality') ||
    inner.includes('desfoc') ||
    inner.includes('nitidez')
  ) {
    return {
      motivoPtBr:
        'A catraca recusou a foto porque a imagem está desfocada ou com baixa nitidez.',
      dicaAcao:
        'Refaça a foto em um local claro, mantendo a câmera firme para o rosto ficar bem nítido.',
    }
  }

  if (
    inner.includes('occluded') ||
    inner.includes('mask') ||
    inner.includes('sunglass') ||
    inner.includes('glasses') ||
    inner.includes('hat') ||
    inner.includes('covered')
  ) {
    return {
      motivoPtBr:
        'A catraca recusou a foto porque parte do rosto está coberta ou com obstrução.',
      dicaAcao:
        'Refaça a foto com o rosto totalmente descoberto (sem óculos escuros, boné, máscara ou cabelo cobrindo os olhos).',
    }
  }

  if (inner.includes('eye') || inner.includes('blink') || inner.includes('olho')) {
    return {
      motivoPtBr:
        'A catraca recusou a foto porque os olhos parecem fechados ou pouco visíveis.',
      dicaAcao:
        'Refaça a foto olhando diretamente para a câmera com os olhos abertos.',
    }
  }

  if (
    inner.includes('light') ||
    inner.includes('dark') ||
    inner.includes('bright') ||
    inner.includes('expos') ||
    inner.includes('ilumin')
  ) {
    return {
      motivoPtBr:
        'A catraca recusou a foto porque a iluminação ficou inadequada (muito escura, estourada ou contra a luz).',
      dicaAcao:
        'Refaça a foto em um ambiente bem iluminado de frente para a luz, evitando sombras no rosto.',
    }
  }

  if (
    inner.includes('angle') ||
    inner.includes('pose') ||
    inner.includes('tilt') ||
    inner.includes('rotat') ||
    inner.includes('profile') ||
    inner.includes('looking away')
  ) {
    return {
      motivoPtBr:
        'A catraca recusou a foto porque o rosto está inclinado ou virado de lado.',
      dicaAcao:
        'Refaça a foto com o rosto reto, olhando totalmente de frente para a câmera.',
    }
  }

  if (
    inner.includes('spoof') ||
    inner.includes('liveness') ||
    inner.includes('fake') ||
    inner.includes('screen')
  ) {
    return {
      motivoPtBr:
        'A catraca recusou a imagem por detectar reflexo ou foto de outra tela/papel.',
      dicaAcao:
        'Refaça tirando uma foto direta e nítida do rosto do(a) aluno(a), evitando reflexos.',
    }
  }

  if (inner.includes('exists') || inner.includes('duplicate') || inner.includes('already')) {
    return {
      motivoPtBr:
        'A catraca recusou o envio por identificar conflito ou duplicidade facial no leitor.',
      dicaAcao:
        'Refaça com uma nova foto bem nítida e centralizada. Se o aviso persistir, procure a secretaria.',
    }
  }

  if (
    inner.includes('size') ||
    inner.includes('large') ||
    inner.includes('format') ||
    inner.includes('decode') ||
    inner.includes('invalid image')
  ) {
    return {
      motivoPtBr:
        'A catraca recusou o arquivo da foto por incompatibilidade de formato ou tamanho.',
      dicaAcao:
        'Refaça tirando uma nova foto ou escolhendo outra imagem nítida do rosto.',
    }
  }

  return {
    motivoPtBr:
      'A foto enviada não atendeu aos critérios biométricos de reconhecimento da catraca.',
    dicaAcao:
      'Refaça a foto em local iluminado, de frente para a câmera e com o rosto inteiro centralizado.',
  }
}

export function buildFotoBiometriaAnalisandoStatus(atualizadoEm?: string | null): FotoBiometriaStatus {
  return {
    estado: 'analisando',
    recusada: false,
    analisando: true,
    motivoOriginal: '',
    motivoPtBr: 'Nova foto enviada para validação das catracas da portaria.',
    dicaAcao:
      'Aguardando o retorno da catraca. Se for aprovada, o aviso desaparece; se for recusada, pediremos para refazer.',
    dispositivoNome: null,
    dispositivoIp: null,
    atualizadoEm: atualizadoEm || new Date().toISOString(),
  }
}

export function buildFotoBiometriaRejectionStatus(params: {
  erroDetalhe: string
  dispositivoNome?: string | null
  dispositivoIp?: string | null
  atualizadoEm?: string | null
}): FotoBiometriaStatus {
  const { motivoPtBr, dicaAcao } = translateControlIdPhotoErrorPtBr(params.erroDetalhe)
  return {
    estado: 'recusada',
    recusada: true,
    analisando: false,
    motivoOriginal: normalizeErrorText(params.erroDetalhe),
    motivoPtBr,
    dicaAcao,
    dispositivoNome: params.dispositivoNome || null,
    dispositivoIp: params.dispositivoIp || null,
    atualizadoEm: params.atualizadoEm || new Date().toISOString(),
  }
}

function getRowTimestampMs(row?: PortariaSyncPhotoRow | null): number {
  const ts = row?.updated_at || row?.ultima_sync || ''
  const parsed = ts ? Date.parse(ts) : NaN
  return Number.isFinite(parsed) ? parsed : 0
}

export function resolveFotoBiometriaStatus(
  student: any,
  portariaSyncRows?: PortariaSyncPhotoRow[] | null
): FotoBiometriaStatus | null {
  if (!student || typeof student !== 'object') return null

  const dados = student.dados && typeof student.dados === 'object' ? student.dados : {}
  const storedRaw =
    student.fotoBiometriaStatus !== undefined
      ? student.fotoBiometriaStatus
      : dados.fotoBiometriaStatus

  if (storedRaw && typeof storedRaw === 'object') {
    if (storedRaw.estado === 'recusada' || storedRaw.recusada === true) {
      const fallbackText =
        storedRaw.motivoOriginal || storedRaw.motivoPtBr || 'Biometria recusada pela catraca'
      const translated = translateControlIdPhotoErrorPtBr(fallbackText)
      return {
        estado: 'recusada',
        recusada: true,
        analisando: false,
        motivoOriginal: String(storedRaw.motivoOriginal || ''),
        motivoPtBr: String(storedRaw.motivoPtBr || translated.motivoPtBr),
        dicaAcao: String(storedRaw.dicaAcao || translated.dicaAcao),
        dispositivoNome: storedRaw.dispositivoNome ?? null,
        dispositivoIp: storedRaw.dispositivoIp ?? null,
        atualizadoEm: String(storedRaw.atualizadoEm || new Date().toISOString()),
      }
    }

    if (storedRaw.estado === 'analisando' || storedRaw.analisando === true) {
      return {
        estado: 'analisando',
        recusada: false,
        analisando: true,
        motivoOriginal: '',
        motivoPtBr: String(
          storedRaw.motivoPtBr || 'Nova foto enviada para validação das catracas da portaria.'
        ),
        dicaAcao: String(
          storedRaw.dicaAcao ||
            'Aguardando o retorno da catraca. Se for aprovada, o aviso desaparece; se for recusada, pediremos para refazer.'
        ),
        dispositivoNome: storedRaw.dispositivoNome ?? null,
        dispositivoIp: storedRaw.dispositivoIp ?? null,
        atualizadoEm: String(storedRaw.atualizadoEm || new Date().toISOString()),
      }
    }
  }

  if (Array.isArray(portariaSyncRows) && portariaSyncRows.length > 0) {
    const fotoAtualizadaRaw = student.fotoAtualizadaEm || dados.fotoAtualizadaEm || null
    const fotoAtualizadaMs = fotoAtualizadaRaw ? Date.parse(String(fotoAtualizadaRaw)) : NaN

    const sortedRows = [...portariaSyncRows].sort(
      (a, b) => getRowTimestampMs(b) - getRowTimestampMs(a)
    )

    const relevantRows = Number.isFinite(fotoAtualizadaMs)
      ? sortedRows.filter((row) => {
          const rowMs = getRowTimestampMs(row)
          // Margem de 1s para compensar arredondamentos de timestamp
          return rowMs === 0 || rowMs >= fotoAtualizadaMs - 1000
        })
      : sortedRows

    // Se a última tentativa explícita foi limpa (storedRaw === null) e não há row posterior com recusa, mantém limpo
    if (relevantRows.length === 0) {
      return null
    }

    const rejectedRow = relevantRows.find(
      (row) => row.foto_enviada === false && isBiometricPhotoRejectionError(row.erro_detalhe)
    )
    if (rejectedRow) {
      // Se outra tentativa mais recente já enviou a foto com sucesso para o mesmo dispositivo ou após a recusa, limpa
      const latestSuccessAfterRejection = relevantRows.find(
        (row) =>
          row.foto_enviada === true &&
          !isBiometricPhotoRejectionError(row.erro_detalhe) &&
          getRowTimestampMs(row) >= getRowTimestampMs(rejectedRow)
      )
      if (!latestSuccessAfterRejection) {
        return buildFotoBiometriaRejectionStatus({
          erroDetalhe: String(rejectedRow.erro_detalhe || ''),
          dispositivoNome:
            rejectedRow.dispositivo_nome ??
            rejectedRow.dispositivo?.nome ??
            null,
          dispositivoIp:
            rejectedRow.dispositivo_ip ??
            rejectedRow.dispositivo?.ip ??
            null,
          atualizadoEm:
            rejectedRow.updated_at || rejectedRow.ultima_sync || new Date().toISOString(),
        })
      }
    }
  }

  return null
}
