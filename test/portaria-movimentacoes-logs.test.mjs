import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  PORTARIA_LOG_MODULO,
  sanitizePortariaLogData,
  buildPortariaMovimentacaoRow,
} from '../lib/portariaMovimentacoesHelpers.ts'

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('sanitizePortariaLogData oculta tokens/senhas e omite imagens base64 pesadas', () => {
  const input = {
    token_seguranca_webhook: 'super-secret-123',
    password: 'Pass1081$',
    foto: 'data:image/jpeg;base64,' + 'A'.repeat(500),
    rawImagePayload: 'data:image/png;base64,' + 'B'.repeat(100),
    nested: {
      secretKey: 'abc',
      normalField: 'ok',
    },
    lista: Array.from({ length: 35 }, (_, i) => `item-${i}`),
  }

  const sanitized = sanitizePortariaLogData(input)
  assert.equal(sanitized.token_seguranca_webhook, '[CONFIDENCIAL_OCULTO]')
  assert.equal(sanitized.password, '[CONFIDENCIAL_OCULTO]')
  assert.match(sanitized.foto, /^\[MIDIA_OMITIDA_\d+_CHARS\]$/)
  assert.match(sanitized.rawImagePayload, /^\[IMAGEM_BASE64_\d+_CHARS\]$/)
  assert.equal(sanitized.nested.secretKey, '[CONFIDENCIAL_OCULTO]')
  assert.equal(sanitized.nested.normalField, 'ok')
  assert.equal(sanitized.lista.length, 31)
  assert.match(sanitized.lista[30], /\+5 itens omitidos/)
})

test('buildPortariaMovimentacaoRow gera estrutura compatível com system_logs para ERP <-> Catraca', () => {
  const rowErpToCat = buildPortariaMovimentacaoRow({
    direcao: 'erp_para_catraca',
    categoria: 'cadastro_aluno',
    acao: 'CADASTRAR_ALUNO_CATRACA',
    titulo: 'Cadastro enviado para catraca',
    descricao: 'Aluno João enviado para Portaria Médio (.150)',
    status: 'sucesso',
    origem: 'web_erp',
    atorNome: 'Secretaria Maria',
    atorPerfil: 'Secretaria',
    dispositivoId: '0M0200/02638E',
    dispositivoNome: 'Portaria Médio - PRINCIPAL',
    dispositivoIp: '192.168.1.150',
    alunoId: 'aluno-uuid-1',
    alunoNome: 'João Pedro',
    numericId: 1024,
    detalhes: { fotoEnviada: true },
  })

  assert.ok(rowErpToCat.id.startsWith('PORT-'))
  assert.equal(rowErpToCat.modulo, PORTARIA_LOG_MODULO)
  assert.equal(rowErpToCat.usuario_nome, 'Secretaria Maria')
  assert.equal(rowErpToCat.perfil, 'Secretaria')
  assert.equal(rowErpToCat.status, 'sucesso')
  assert.equal(rowErpToCat.origem, 'web_erp')
  assert.equal(rowErpToCat.registro_id, 'aluno-uuid-1')
  assert.equal(rowErpToCat.nome_relacionado, 'João Pedro • Portaria Médio - PRINCIPAL')
  assert.equal(rowErpToCat.detalhes_depois.direcao, 'erp_para_catraca')
  assert.equal(rowErpToCat.detalhes_depois.categoria, 'cadastro_aluno')
  assert.equal(rowErpToCat.detalhes_depois.numericId, 1024)
  assert.equal(rowErpToCat.detalhes_depois.detalhes.fotoEnviada, true)

  const rowCatToErp = buildPortariaMovimentacaoRow({
    direcao: 'catraca_para_erp',
    categoria: 'foto_facial',
    acao: 'BAIXAR_FOTO_CATRACA',
    titulo: 'Foto importada da catraca',
    descricao: 'Foto baixada do leitor para o ERP',
    origem: 'daemon_python',
    alunoNome: 'Maria Clara',
  })

  assert.equal(rowCatToErp.usuario_nome, 'Sincronizar_Catraca.py')
  assert.equal(rowCatToErp.perfil, 'Daemon Local')
  assert.equal(rowCatToErp.detalhes_depois.direcao, 'catraca_para_erp')
})

test('Rotas de movimentações exigem requireStaff / requireAdminOrDirecao e filtram módulo PortariaCatraca', () => {
  const movRoute = readRepoFile('app/api/portaria/movimentacoes/route.ts')
  assert.match(movRoute, /requireStaff\(req\)/)
  assert.match(movRoute, /requireAdminOrDirecao\(req\)/)
  assert.match(movRoute, /\.eq\('modulo', PORTARIA_LOG_MODULO\)/)
  assert.match(movRoute, /sanitizeSearchTerm/)
})

test('Todos os fluxos de troca de dados de alunos ERP <-> Catraca registram movimentações (sem logs de passagens)', () => {
  const expectedInstrumentedFiles = [
    'lib/portariaSync.ts',
    'app/api/portaria/sync-novos/route.ts',
    'app/api/portaria/sync-queue/route.ts',
    'app/api/portaria/processar-fila/route.ts',
    'app/api/portaria/sync/route.ts',
    'app/api/portaria/sync-fotos/route.ts',
    'app/api/portaria/push/route.ts',
  ]

  for (const relPath of expectedInstrumentedFiles) {
    const content = readRepoFile(relPath)
    assert.match(
      content,
      /recordPortariaMovimentacao/,
      `${relPath} deve registrar movimentações de dados via recordPortariaMovimentacao`
    )
  }

  // Garante que rotas/funções de passagem de alunos NÃO poluem o log de troca de dados
  const webhook = readRepoFile('app/api/portaria/webhook/route.ts')
  assert.doesNotMatch(webhook, /SAIDA_BLOQUEADA_CATRACA/)
  assert.doesNotMatch(webhook, /INCONSISTENCIA_ID_CATRACA/)

  const syncAcessos = readRepoFile('app/api/portaria/dispositivos/sync-acessos/route.ts')
  assert.doesNotMatch(syncAcessos, /SYNC_ACESSOS_ANTIGOS/)

  const movRoute = readRepoFile('app/api/portaria/movimentacoes/route.ts')
  assert.match(movRoute, /applyDataExchangeOnlyFilter/)
  assert.match(movRoute, /PORTARIA_DATA_EXCHANGE_CATEGORIES/)
  assert.match(movRoute, /PORTARIA_EXCLUDED_PASSAGE_AND_NOISE_ACOES/)

  const py = readRepoFile('Sincronizar_Catraca.py')
  assert.match(py, /def registrar_log_movimentacao_erp/)
  assert.match(py, /"daemon_log":\s*True/)
  assert.match(py, /DAEMON_RECONCILIACAO_ALUNOS/)
  assert.match(py, /DAEMON_BLOQUEIO_SAIDA_LOTE/)
  assert.match(py, /DAEMON_AUTOHEAL_BIOMETRIA/)
  assert.doesNotMatch(py, /DAEMON_AUTOHEAL_PASSAGENS/)
  assert.doesNotMatch(py, /DAEMON_INICIALIZACAO/)
})

test('UI de Logs e Configurações exibe painel de movimentações ERP <-> Catraca', () => {
  const logsPage = readRepoFile('app/(app)/portaria/logs/page.tsx')
  assert.match(logsPage, /PortariaMovimentacoesPanel/)
  assert.match(logsPage, /role="tablist"/)
  assert.match(logsPage, /Movimentações ERP ⇄ Catraca/)
  assert.match(logsPage, /Fila & Saúde dos Leitores/)

  const configPage = readRepoFile('app/(app)/portaria/configuracoes/page.tsx')
  assert.match(configPage, /PortariaMovimentacoesPanel/)
  assert.match(configPage, /movRefreshKey/)

  const panel = readRepoFile('components/portaria/PortariaMovimentacoesPanel.tsx')
  assert.match(panel, /resolveItemDispositivos/)
  assert.match(panel, /Catracas Envolvidas — Nome e IP/)
})

test('buildPortariaMovimentacaoRow normaliza múltiplas catracas (nome e IP) em dispositivosAlvo', () => {
  const row = buildPortariaMovimentacaoRow({
    direcao: 'erp_para_catraca',
    categoria: 'cadastro_aluno',
    acao: 'SYNC_ALUNO_LOTE',
    titulo: 'Envio para duas catracas',
    descricao: 'Sincronizado com sucesso',
    status: 'sucesso',
    dispositivosAlvo: [
      { id: 'dev-1', nome: 'Catraca Saída .154', ip: '192.168.1.154', status: 'ok' },
      { id: 'dev-2', nome: 'Catraca FUND1', ip: '192.168.1.155', status: 'erro', detalhe: 'Timeout' },
    ],
  })

  const depois = row.detalhes_depois
  assert.ok(Array.isArray(depois.dispositivos))
  assert.equal(depois.dispositivos.length, 2)
  assert.equal(depois.dispositivos[0].nome, 'Catraca Saída .154')
  assert.equal(depois.dispositivos[0].ip, '192.168.1.154')
  assert.equal(depois.dispositivos[1].ip, '192.168.1.155')
  assert.equal(depois.dispositivoIp, '192.168.1.154, 192.168.1.155')
  assert.match(depois.dispositivoNome, /Catraca Saída \.154/)

  const singleRow = buildPortariaMovimentacaoRow({
    direcao: 'catraca_para_erp',
    categoria: 'foto_facial',
    acao: 'FOTO_CAPTURADA_CATRACA',
    titulo: 'Foto importada',
    descricao: 'Foto baixada da catraca',
    dispositivoId: 'dev-3',
    dispositivoNome: 'Portaria Médio',
    dispositivoIp: '192.168.1.150',
  })
  assert.equal(singleRow.detalhes_depois.dispositivoIp, '192.168.1.150')
  assert.equal(singleRow.detalhes_depois.dispositivos[0].ip, '192.168.1.150')
})

test('API /api/portaria/movimentacoes enriquece catálogo de dispositivos e todas rotas de sync passam IP', () => {
  const route = readRepoFile('app/api/portaria/movimentacoes/route.ts')
  assert.match(route, /extractDispositivosFromRow/)
  assert.match(route, /portaria_dispositivos/)
  assert.match(route, /estadoAtualResumo/)
  assert.match(route, /estadoAtualFila/)

  const pushRoute = readRepoFile('app/api/portaria/push/route.ts')
  assert.match(pushRoute, /dispositivoIp:/)

  const monitorRoute = readRepoFile('app/api/portaria/configurar-monitor/route.ts')
  assert.match(monitorRoute, /dispositivosAlvo:/)

  const saidaRoute = readRepoFile('app/api/agenda/autorizacao-saida/route.ts')
  assert.match(saidaRoute, /await Promise\.race\(\[/)
})

test('Exclusão individual de envio cancela fila e remove log com segurança', () => {
  const movRoute = readRepoFile('app/api/portaria/movimentacoes/route.ts')
  assert.match(movRoute, /singleLogId/)
  assert.match(movRoute, /filaCanceladaCount/)
  assert.match(movRoute, /cancelarFila/)

  const queueRoute = readRepoFile('app/api/portaria/sync-queue/route.ts')
  assert.match(queueRoute, /singleAlunoId/)
  assert.match(queueRoute, /removedCount/)

  const panel = readRepoFile('components/portaria/PortariaMovimentacoesPanel.tsx')
  assert.match(panel, /Excluir envio/)
  assert.match(panel, /handleConfirmDeleteSingle/)
  assert.match(panel, /cancelarFilaOnDelete/)

  const configPage = readRepoFile('app/(app)/portaria/configuracoes/page.tsx')
  assert.match(configPage, /handleDeleteQueueItem/)
  assert.match(configPage, /onQueueChanged/)
})
