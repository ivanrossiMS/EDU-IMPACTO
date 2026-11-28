import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  gerarHtmlAvisoOcorrenciaEmail,
  gerarTextoPlanoAvisoOcorrenciaEmail,
} from '../lib/utils/ocorrenciaEmailTemplate.ts'
import {
  enviarEmailAvisoOcorrencia,
  getCapturedEmails,
  clearCapturedEmails,
} from '../lib/server/emailService.ts'

const ROOT = process.cwd()

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('Reenviar Push de Ocorrência - Proteção RBAC, Middleware e Cooldown', () => {
  const routeSrc = readRepoFile('app/api/ocorrencias/reenviar-push/route.ts')
  assert.ok(routeSrc.includes('requireStaff(request)'), 'GET/POST /api/ocorrencias/reenviar-push deve exigir requireStaff')
  assert.ok(routeSrc.includes('RESEND_COOLDOWN_MS'), 'Deve aplicar cooldown anti-clique duplo entre reenvios')

  const middlewareSrc = readRepoFile('middleware.ts')
  const blockedBlock = middlewareSrc.slice(
    middlewareSrc.indexOf('const blockedForFamily = ['),
    middlewareSrc.indexOf('const isExplicitlyBlocked =')
  )
  assert.ok(
    blockedBlock.includes("'/api/ocorrencias/reenviar-push'"),
    '/api/ocorrencias/reenviar-push deve estar explicitamente bloqueado para Família/Aluno no middleware'
  )
  assert.ok(
    blockedBlock.includes("'/api/ocorrencias/notificar-colaboradores'"),
    '/api/ocorrencias/notificar-colaboradores deve estar explicitamente bloqueado para Família/Aluno no middleware'
  )
})

test('Reenviar Push de Ocorrência - Deduplicação única, Deep-Linking e Preservação de Histórico', () => {
  const routeSrc = readRepoFile('app/api/ocorrencias/reenviar-push/route.ts')
  assert.match(routeSrc, /itemId:\s*`OC_RESEND_\$\{ocId\}_\$\{resendBatchId\}`/)
  assert.match(routeSrc, /item_id:\s*ocId/)
  assert.match(routeSrc, /is_reminder:\s*true/)
  assert.ok(
    routeSrc.includes('/agenda-digital/${encodeURIComponent(cleanAlunoId)}/ocorrencias?id=${encodeURIComponent(ocId)}'),
    'Deep-link familiar deve abrir diretamente a ocorrência do aluno na Agenda Digital'
  )

  const helperSrc = readRepoFile('lib/server/ocorrenciasPushHelper.ts')
  assert.ok(helperSrc.includes("'reenvio'"), 'ocorrenciasPushHelper deve suportar action reenvio')
  assert.match(helperSrc, /pushItemId\s*=\s*`colab_resend_\$\{ocorrenciaId\}_\$\{batchSuffix\}`/)

  const ocRouteSrc = readRepoFile('app/api/ocorrencias/route.ts')
  assert.ok(
    ocRouteSrc.includes('existingPushHist') && ocRouteSrc.includes('push_historico'),
    'POST /api/ocorrencias deve preservar push_historico ao editar ocorrência existente'
  )
})

test('Reenviar Push de Ocorrência - UI apenas para Staff/Colaboradores e nunca para Famílias/Alunos', () => {
  const academicoPage = readRepoFile('app/(app)/academico/ocorrencias/page.tsx')
  assert.ok(academicoPage.includes('ReenviarPushModal'), 'Página /academico/ocorrencias deve usar ReenviarPushModal')
  assert.ok(academicoPage.includes('Reenviar Push'), 'Drawer de detalhes deve exibir botão Reenviar Push')

  const colabPage = readRepoFile('app/agenda-digital/colaborador/ocorrencias/page.tsx')
  assert.ok(colabPage.includes('ReenviarPushModal'), 'Página do colaborador deve usar ReenviarPushModal')

  const familyPage = readRepoFile('app/agenda-digital/[slug]/ocorrencias/page.tsx')
  assert.ok(!familyPage.includes('ReenviarPushModal'), 'Página da família/aluno NUNCA deve expor ReenviarPushModal')
  assert.ok(!familyPage.includes('/api/ocorrencias/reenviar-push'), 'Página da família/aluno NUNCA deve chamar /api/ocorrencias/reenviar-push')
})

test('Reenviar Push de Ocorrência - Mensagem sem nome do remetente', () => {
  const routeSrc = readRepoFile('app/api/ocorrencias/reenviar-push/route.ts')
  const modalSrc = readRepoFile('components/ocorrencias/ReenviarPushModal.tsx')
  const helperSrc = readRepoFile('lib/server/ocorrenciasPushHelper.ts')

  assert.ok(
    routeSrc.includes('Lembrete: há uma ocorrência de ${ctx.friendlyAlunoNome} aguardando sua ciência. Toque para conferir.'),
    'Backend deve enviar texto limpo sem nome do usuário remetente'
  )
  assert.ok(
    modalSrc.includes('Lembrete: há uma ocorrência de ${friendlyAlunoName} aguardando sua ciência. Toque para conferir.'),
    'Prévia do modal deve exibir texto limpo sem nome do usuário remetente'
  )
  assert.ok(!routeSrc.includes('Lembrete de ${senderDisplayName}'), 'Backend não deve incluir nome do remetente no push')
  assert.ok(!modalSrc.includes('Lembrete de ${senderDisplay}'), 'Modal não deve incluir nome do remetente na prévia')
  assert.ok(!helperSrc.includes('${senderName || \'Equipe Escolar\'} reenviou'), 'Helper de colaboradores não deve incluir nome do remetente no reenvio')
})

test('Reenviar Push em Lote (Sem Ciência) - RBAC, Middleware, Consolidação por Aluno e UI', () => {
  const bulkRouteSrc = readRepoFile('app/api/ocorrencias/reenviar-push-lote/route.ts')
  assert.ok(bulkRouteSrc.includes('requireStaff(request)'), 'GET/POST /api/ocorrencias/reenviar-push-lote deve exigir requireStaff')
  assert.ok(bulkRouteSrc.includes('BULK_COOLDOWN_MS'), 'Lote deve aplicar cooldown anti-clique duplo')
  assert.ok(bulkRouteSrc.includes('if (Boolean(dados.ciencia_responsavel)) continue'), 'Lote deve filtrar apenas ocorrências sem ciência')
  assert.match(bulkRouteSrc, /itemId:\s*`OC_BULK_RESEND_\$\{group\.alunoId\}_\$\{batchId\}`/)
  assert.ok(!bulkRouteSrc.includes('Lembrete de ${senderDisplayName}'), 'Push em lote não deve incluir nome do usuário remetente')

  const middlewareSrc = readRepoFile('middleware.ts')
  const blockedBlock = middlewareSrc.slice(
    middlewareSrc.indexOf('const blockedForFamily = ['),
    middlewareSrc.indexOf('const isExplicitlyBlocked =')
  )
  assert.ok(
    blockedBlock.includes("'/api/ocorrencias/reenviar-push-lote'"),
    '/api/ocorrencias/reenviar-push-lote deve estar bloqueado para Família/Aluno no middleware'
  )

  const academicoPage = readRepoFile('app/(app)/academico/ocorrencias/page.tsx')
  assert.ok(academicoPage.includes('ReenviarPushLoteModal'), 'Página /academico/ocorrencias deve renderizar ReenviarPushLoteModal')
  assert.ok(academicoPage.includes('Reenviar Push (Sem Ciência)'), 'Banner e filtros devem exibir botão Reenviar Push (Sem Ciência)')

  const familyPage = readRepoFile('app/agenda-digital/[slug]/ocorrencias/page.tsx')
  assert.ok(!familyPage.includes('ReenviarPushLoteModal'), 'Página da família/aluno NUNCA deve expor ReenviarPushLoteModal')
})

test('E-mail Moderno de Ocorrência - Template HTML, Texto Plano, Segurança XSS/LGPD e Mock Sink', async () => {
  clearCapturedEmails()

  const html = gerarHtmlAvisoOcorrenciaEmail({
    nomeDestinatario: 'Rita de Cássia <script>alert(1)</script>',
    alunoNome: 'Valentina Perez',
    turmaNome: '7º ANO B',
    pendingCount: 9,
    latestData: '2026-11-26',
    ocorrenciaUrl: 'https://impacto-edu.net/agenda-digital/123/ocorrencias?id=OC-1',
    customMessage: 'Por favor, acesse a Agenda Digital.',
  })

  assert.ok(!html.includes('<script>alert(1)</script>'), 'Deve escapar HTML/XSS do nome do destinatário')
  assert.ok(html.includes('9 Ocorrências Aguardando Ciência'), 'Deve exibir título plural para múltiplas ocorrências')
  assert.ok(html.includes('Valentina Perez'), 'Deve exibir o nome do aluno')
  assert.ok(html.includes('7º ANO B'), 'Deve exibir a turma do aluno')
  assert.ok(html.includes('26/11/2026'), 'Deve formatar a data em DD/MM/AAAA')
  assert.ok(html.includes('https://impacto-edu.net/agenda-digital/123/ocorrencias?id=OC-1'), 'Deve incluir link direto para a ocorrência')
  assert.ok(html.includes('Por privacidade (LGPD)'), 'Deve reforçar proteção LGPD')
  assert.ok(html.includes('App Store') && html.includes('Google Play'), 'Deve incluir links das lojas para ativar Push')

  const text = gerarTextoPlanoAvisoOcorrenciaEmail({
    nomeDestinatario: 'Rita de Cássia',
    alunoNome: 'Valentina Perez',
    turmaNome: '7º ANO B',
    pendingCount: 1,
    latestData: '2026-11-26',
    ocorrenciaUrl: 'https://impacto-edu.net/agenda-digital/123/ocorrencias?id=OC-1',
  })
  assert.ok(text.includes('há um registro de ocorrência escolar'), 'Texto plano singular deve funcionar corretamente')

  const suppressed = await enviarEmailAvisoOcorrencia({
    destinatario: 'pai@example.com',
    nomeDestinatario: 'Pai Teste',
    alunoNome: 'Valentina Perez',
    pendingCount: 1,
    ocorrenciaUrl: 'https://impacto-edu.net/agenda-digital/123/ocorrencias',
  })
  assert.equal(suppressed.success, true)
  assert.equal(suppressed.simulated, true)
  assert.ok(suppressed.messageId?.startsWith('suppressed-oc-notice-'))

  const fakeCfg = {
    host: 'smtp-ficticio.invalid',
    port: 587,
    secure: false,
    user: 'test@escola.local',
    pass: 'secret',
    fromEmail: 'direcao@colegioimpacto.net',
    fromName: 'Colégio Impacto',
  }

  const res = await enviarEmailAvisoOcorrencia({
    destinatario: 'rita.responsavel@gmail.com',
    nomeDestinatario: 'Rita de Cássia',
    alunoNome: 'Valentina Perez Gonzalez Santos',
    friendlyAlunoNome: 'Valentina Perez',
    turmaNome: '7º ANO B',
    pendingCount: 9,
    latestData: '2026-11-26',
    ocorrenciaUrl: 'https://impacto-edu.net/agenda-digital/123/ocorrencias?id=OC-1',
    smtpConfigOverride: fakeCfg,
  })
  assert.equal(res.success, true)
  assert.equal(res.simulated, true)

  const captured = getCapturedEmails()
  assert.equal(captured.length, 1)
  assert.equal(captured[0].to, 'rita.responsavel@gmail.com')
  assert.ok(captured[0].subject.includes('Há 9 ocorrências de Valentina Perez aguardando sua ciência'))
  assert.ok(!captured[0].subject.includes('Ivan'), 'Assunto do e-mail não deve expor nome do operador')

  const bulkRoute = readRepoFile('app/api/ocorrencias/reenviar-push-lote/route.ts')
  assert.ok(bulkRoute.includes('getActiveOneSignalTargetKeysCached'), 'Lote deve consultar aparelhos ativos do OneSignal em O(1)')
  assert.ok(bulkRoute.includes('email_sem_celular'), 'Lote deve suportar envio por e-mail para responsáveis sem celular ativo')

  const singleRoute = readRepoFile('app/api/ocorrencias/reenviar-push/route.ts')
  assert.ok(singleRoute.includes('push_and_email_fallback'), 'Rota individual deve suportar fallback automático por e-mail')
})

test('Push e E-mail de Ocorrências - Bloqueio estrito para alunos inativos/desligados', () => {
  const statusHelperSrc = readRepoFile('lib/server/studentStatusHelper.ts')
  for (const st of ['inativo', 'evadido', 'transferido', 'cancelado', 'trancado', 'desistente']) {
    assert.ok(
      statusHelperSrc.includes(`'${st}'`),
      `INACTIVE_STUDENT_STATUSES deve cobrir o status "${st}"`
    )
  }

  const ocRoute = readRepoFile('app/api/ocorrencias/route.ts')
  assert.ok(
    ocRoute.includes('resolveAlunoRecordForOcorrencia') && ocRoute.includes('!alunoInfo?.alunoAtivo'),
    'POST /api/ocorrencias deve verificar se o aluno está ativo antes de disparar notificações push'
  )

  const singleRoute = readRepoFile('app/api/ocorrencias/reenviar-push/route.ts')
  assert.ok(
    singleRoute.includes('resolveAlunoRecordForOcorrencia') &&
      singleRoute.includes('inactiveStudent: true') &&
      singleRoute.includes('!ctx.alunoAtivo'),
    'POST /api/ocorrencias/reenviar-push deve bloquear push e e-mail quando o aluno estiver inativo'
  )

  const bulkRoute = readRepoFile('app/api/ocorrencias/reenviar-push-lote/route.ts')
  assert.ok(
    bulkRoute.includes('fetchAlunosStatusMapByIds') &&
      bulkRoute.includes('isStudentInactiveStatus') &&
      bulkRoute.includes('inactiveStudentsExcluded'),
    'Reenviar Push/E-mail em lote deve excluir qualquer aluno inativo da lista e dos envios'
  )

  const modalSrc = readRepoFile('components/ocorrencias/ReenviarPushModal.tsx')
  assert.ok(
    modalSrc.includes('isInactiveStudent') && modalSrc.includes('apenas para alunos ativos'),
    'Modal individual deve avisar e bloquear envio para aluno inativo'
  )
})
