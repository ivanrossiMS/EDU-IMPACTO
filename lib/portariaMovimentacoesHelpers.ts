export const PORTARIA_LOG_MODULO = 'PortariaCatraca'

export type PortariaLogDirecao =
  | 'erp_para_catraca'
  | 'catraca_para_erp'
  | 'bidirecional'
  | 'interno'

export type PortariaLogCategoria =
  | 'cadastro_aluno'
  | 'exclusao_aluno'
  | 'foto_facial'
  | 'bloqueio_saida'
  | 'acesso_passagem'
  | 'comando_hardware'
  | 'fila_sincronizacao'
  | 'reconciliacao'
  | 'configuracao'

/**
 * Apenas categorias ligadas à troca de dados e atualização cadastral de alunos
 * (nomes, matrículas, fotos faciais, permissões de saída e exclusões) entre ERP e Catracas.
 */
export const PORTARIA_DATA_EXCHANGE_CATEGORIES: PortariaLogCategoria[] = [
  'cadastro_aluno',
  'exclusao_aluno',
  'foto_facial',
  'bloqueio_saida',
  'fila_sincronizacao',
  'reconciliacao',
]

/**
 * Ações de passagens físicas, anomalias de giro, comandos avulsos ou status de inicialização
 * que não devem poluir o painel de troca de dados cadastrais de alunos.
 */
export const PORTARIA_EXCLUDED_PASSAGE_AND_NOISE_ACOES = [
  'SAIDA_BLOQUEADA_CATRACA',
  'INCONSISTENCIA_ID_CATRACA',
  'DAEMON_AUTOHEAL_PASSAGENS',
  'SYNC_ACESSOS_ANTIGOS',
  'SYNC_ACESSOS_ANTIGOS_ERRO',
  'DAEMON_INICIALIZACAO',
  'DISPOSITIVO_OFFLINE',
  'COMANDO_ABRIR_PORTA',
  'COMANDO_LIBERAR_GIRO',
  'COMANDO_OPEN_DOOR',
  'LIMPEZA_LOGS_PORTARIA',
]

export type PortariaLogStatus = 'sucesso' | 'aviso' | 'erro'

export type PortariaLogOrigem =
  | 'web_erp'
  | 'api_sync'
  | 'webhook_catraca'
  | 'push_protocol'
  | 'daemon_python'
  | 'cron_nuvem'

export interface PortariaDispositivoAlvo {
  id?: string | null
  nome: string
  ip?: string | null
  status?: string | null
  detalhe?: string | null
}

export interface PortariaMovimentacaoInput {
  direcao: PortariaLogDirecao
  categoria: PortariaLogCategoria
  acao: string
  titulo: string
  descricao: string
  status?: PortariaLogStatus
  origem?: PortariaLogOrigem
  atorNome?: string | null
  atorPerfil?: string | null
  dispositivoId?: string | null
  dispositivoNome?: string | null
  dispositivoIp?: string | null
  dispositivosAlvo?: PortariaDispositivoAlvo[] | null
  alunoId?: string | null
  alunoNome?: string | null
  numericId?: number | string | null
  antes?: any
  depois?: any
  detalhes?: Record<string, any> | null
  dataHora?: string
}

const SENSITIVE_KEY_RE = /(senha|password|secret|token_seguranca|api_key|service_role)/i
const BINARY_KEY_RE = /^(foto|foto_url|foto_captura|image|base64|img_bytes)$/i

/**
 * Sanitiza objetos removendo imagens base64 pesadas e segredos antes de persistir no log.
 */
export function sanitizePortariaLogData(value: any, depth = 0): any {
  if (value === null || value === undefined) return value
  if (depth > 5) return '[PROFUNDIDADE_MAXIMA]'

  if (typeof value === 'string') {
    if (value.startsWith('data:image') || value.startsWith('data:application')) {
      return `[IMAGEM_BASE64_${value.length}_CHARS]`
    }
    if (value.length > 800) {
      return `${value.slice(0, 800)}... [TRUNCADO_${value.length}_CHARS]`
    }
    return value
  }

  if (Array.isArray(value)) {
    const limit = 30
    const mapped = value.slice(0, limit).map(v => sanitizePortariaLogData(v, depth + 1))
    if (value.length > limit) {
      mapped.push(`[+${value.length - limit} itens omitidos]`)
    }
    return mapped
  }

  if (typeof value === 'object') {
    const out: Record<string, any> = {}
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = v ? '[CONFIDENCIAL_OCULTO]' : ''
      } else if (BINARY_KEY_RE.test(k) && typeof v === 'string' && v.length > 60) {
        out[k] = `[MIDIA_OMITIDA_${v.length}_CHARS]`
      } else {
        out[k] = sanitizePortariaLogData(v, depth + 1)
      }
    }
    return out
  }

  return value
}

function resolveDefaultActorName(origem: PortariaLogOrigem): string {
  switch (origem) {
    case 'daemon_python':
      return 'Sincronizar_Catraca.py'
    case 'webhook_catraca':
      return 'Catraca iDFace (Webhook)'
    case 'push_protocol':
      return 'Push Protocol iDFace'
    case 'cron_nuvem':
      return 'Monitoramento Automático (Cron)'
    case 'api_sync':
      return 'Motor de Sincronização ERP'
    default:
      return 'Operador Portaria'
  }
}

function resolveDefaultActorPerfil(origem: PortariaLogOrigem): string {
  switch (origem) {
    case 'daemon_python':
      return 'Daemon Local'
    case 'webhook_catraca':
    case 'push_protocol':
      return 'Hardware iDFace'
    case 'cron_nuvem':
    case 'api_sync':
      return 'Automação ERP'
    default:
      return 'Sistema'
  }
}

/**
 * Constrói a linha normalizada para persistência na tabela `system_logs`.
 */
export function buildPortariaMovimentacaoRow(input: PortariaMovimentacaoInput) {
  const nowIso = input.dataHora || new Date().toISOString()
  const status: PortariaLogStatus = input.status || 'sucesso'
  const origem: PortariaLogOrigem = input.origem || 'web_erp'

  const dispositivosNormalizados: PortariaDispositivoAlvo[] =
    Array.isArray(input.dispositivosAlvo) && input.dispositivosAlvo.length > 0
      ? input.dispositivosAlvo.map(d => ({
          id: d.id || null,
          nome: d.nome || d.ip || d.id || 'Catraca',
          ip: d.ip || null,
          status: d.status || null,
          detalhe: d.detalhe || null,
        }))
      : input.dispositivoNome || input.dispositivoIp || input.dispositivoId
      ? [
          {
            id: input.dispositivoId || null,
            nome: input.dispositivoNome || input.dispositivoIp || input.dispositivoId || 'Catraca',
            ip: input.dispositivoIp || null,
          },
        ]
      : []

  const firstDev = dispositivosNormalizados[0]
  const resolvedDevId = input.dispositivoId || (dispositivosNormalizados.length === 1 ? firstDev?.id || null : null)
  const resolvedDevNome =
    input.dispositivoNome ||
    (dispositivosNormalizados.length === 1
      ? firstDev?.nome || null
      : dispositivosNormalizados.length > 1
      ? dispositivosNormalizados.map(d => (d.ip ? `${d.nome} (${d.ip})` : d.nome)).join(', ')
      : null)
  const resolvedDevIp =
    input.dispositivoIp ||
    (dispositivosNormalizados.length === 1
      ? firstDev?.ip || null
      : dispositivosNormalizados.length > 1
      ? dispositivosNormalizados.map(d => d.ip).filter(Boolean).join(', ') || null
      : null)

  const registroId =
    input.alunoId
      ? String(input.alunoId)
      : input.numericId
      ? String(input.numericId)
      : resolvedDevId
      ? String(resolvedDevId)
      : null

  const nomeRelacionado =
    input.alunoNome && resolvedDevNome
      ? `${input.alunoNome} • ${resolvedDevNome}`
      : input.alunoNome || resolvedDevNome || null

  const metaDepois = sanitizePortariaLogData({
    direcao: input.direcao,
    categoria: input.categoria,
    titulo: input.titulo,
    dispositivoId: resolvedDevId,
    dispositivoNome: resolvedDevNome,
    dispositivoIp: resolvedDevIp,
    dispositivos: dispositivosNormalizados,
    alunoId: input.alunoId || null,
    alunoNome: input.alunoNome || null,
    numericId: input.numericId ?? null,
    ...(input.depois ? { depois: input.depois } : {}),
    ...(input.detalhes ? { detalhes: input.detalhes } : {}),
  })

  const metaAntes = input.antes ? sanitizePortariaLogData(input.antes) : null

  return {
    id: `PORT-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    data_hora: nowIso,
    usuario_nome: (input.atorNome || resolveDefaultActorName(origem)).slice(0, 120),
    perfil: (input.atorPerfil || resolveDefaultActorPerfil(origem)).slice(0, 80),
    modulo: PORTARIA_LOG_MODULO,
    acao: String(input.acao || 'MOVIMENTACAO').slice(0, 80),
    descricao: String(input.descricao || input.titulo || '').slice(0, 1000),
    status,
    origem,
    registro_id: registroId,
    nome_relacionado: nomeRelacionado ? nomeRelacionado.slice(0, 200) : null,
    detalhes_antes: metaAntes,
    detalhes_depois: metaDepois,
  }
}
