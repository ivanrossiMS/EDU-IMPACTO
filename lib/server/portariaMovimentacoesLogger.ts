import { getAdminClient } from './supabaseAdminSingleton'
import {
  PORTARIA_LOG_MODULO,
  PORTARIA_DATA_EXCHANGE_CATEGORIES,
  PORTARIA_EXCLUDED_PASSAGE_AND_NOISE_ACOES,
  buildPortariaMovimentacaoRow,
  sanitizePortariaLogData,
  type PortariaDispositivoAlvo,
  type PortariaLogCategoria,
  type PortariaLogDirecao,
  type PortariaLogOrigem,
  type PortariaLogStatus,
  type PortariaMovimentacaoInput,
} from '@/lib/portariaMovimentacoesHelpers'

export {
  PORTARIA_LOG_MODULO,
  PORTARIA_DATA_EXCHANGE_CATEGORIES,
  PORTARIA_EXCLUDED_PASSAGE_AND_NOISE_ACOES,
  buildPortariaMovimentacaoRow,
  sanitizePortariaLogData,
  type PortariaDispositivoAlvo,
  type PortariaLogCategoria,
  type PortariaLogDirecao,
  type PortariaLogOrigem,
  type PortariaLogStatus,
  type PortariaMovimentacaoInput,
}

/**
 * Registra uma movimentação Sistema ⇄ Catraca de forma segura (nunca lança exceção).
 */
export async function recordPortariaMovimentacao(
  input: PortariaMovimentacaoInput
): Promise<boolean> {
  try {
    const row = buildPortariaMovimentacaoRow(input)
    const supabase = getAdminClient()
    const { error } = await supabase.from('system_logs').insert(row)
    if (error) {
      console.error('[PortariaMovimentacoesLogger] Erro ao gravar log:', error.message)
      return false
    }
    return true
  } catch (err: any) {
    console.error('[PortariaMovimentacoesLogger] Exceção:', err?.message || err)
    return false
  }
}

/**
 * Registra múltiplas movimentações Sistema ⇄ Catraca em lote (chunked).
 */
export async function recordPortariaMovimentacoesBatch(
  inputs: PortariaMovimentacaoInput[]
): Promise<number> {
  if (!inputs || inputs.length === 0) return 0
  try {
    const supabase = getAdminClient()
    const rows = inputs.map(buildPortariaMovimentacaoRow)
    let inserted = 0
    const chunkSize = 100
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize)
      const { error } = await supabase.from('system_logs').insert(chunk)
      if (error) {
        console.error('[PortariaMovimentacoesLogger Batch] Erro:', error.message)
      } else {
        inserted += chunk.length
      }
    }
    return inserted
  } catch (err: any) {
    console.error('[PortariaMovimentacoesLogger Batch] Exceção:', err?.message || err)
    return 0
  }
}

/**
 * Verifica se já existe um log recente com a mesma ação nos últimos `withinMinutes` minutos.
 * Útil para evitar spam de alertas periódicos (ex: cron-push ou catraca offline).
 */
export async function hasRecentPortariaMovimentacao(
  acao: string,
  withinMinutes = 30,
  dispositivoId?: string
): Promise<boolean> {
  try {
    const supabase = getAdminClient()
    const since = new Date(Date.now() - withinMinutes * 60_000).toISOString()
    const q = supabase
      .from('system_logs')
      .select('id, detalhes_depois')
      .eq('modulo', PORTARIA_LOG_MODULO)
      .eq('acao', acao)
      .gte('data_hora', since)
      .order('data_hora', { ascending: false })
      .limit(10)

    const { data, error } = await q
    if (error || !data || data.length === 0) return false
    if (!dispositivoId) return true
    return data.some((r: any) => String(r.detalhes_depois?.dispositivoId || '') === String(dispositivoId))
  } catch {
    return false
  }
}

/**
 * Resolve nome e perfil amigáveis do usuário autenticado para auditoria.
 */
export async function resolveActorFromUser(user: any): Promise<{ atorNome: string; atorPerfil: string }> {
  if (!user) return { atorNome: 'Sistema ERP', atorPerfil: 'Automação ERP' }
  try {
    const supabase = getAdminClient()
    const { data: dbUser } = await supabase
      .from('system_users')
      .select('nome, perfil, cargo')
      .eq('id', user.id)
      .maybeSingle()

    const atorNome = dbUser?.nome || user.user_metadata?.nome || user.email || 'Colaborador'
    const atorPerfil = dbUser?.perfil || dbUser?.cargo || user.user_metadata?.perfil || 'Colaborador'
    return { atorNome, atorPerfil }
  } catch {
    return {
      atorNome: user.user_metadata?.nome || user.email || 'Colaborador',
      atorPerfil: user.user_metadata?.perfil || 'Colaborador',
    }
  }
}
