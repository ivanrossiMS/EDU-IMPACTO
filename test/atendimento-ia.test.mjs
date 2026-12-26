import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://unit-test.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'unit-test-service-role-key'

const ROOT = process.cwd()

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('Atendimento IA - Segurança das rotas de API e proteção Webhook Meta', () => {
  const protectedRoutes = [
    'app/api/atendimento-ia/conversas/route.ts',
    'app/api/atendimento-ia/conversas/[id]/route.ts',
    'app/api/atendimento-ia/conversas/[id]/mensagens/route.ts',
    'app/api/atendimento-ia/conversas/[id]/processar-ia/route.ts',
    'app/api/atendimento-ia/crm/route.ts',
    'app/api/atendimento-ia/crm/[id]/route.ts',
    'app/api/atendimento-ia/visitas/route.ts',
    'app/api/atendimento-ia/visitas/[id]/route.ts',
    'app/api/atendimento-ia/conhecimento/route.ts',
    'app/api/atendimento-ia/conhecimento/[id]/route.ts',
    'app/api/atendimento-ia/midia-kit/route.ts',
    'app/api/atendimento-ia/midia-kit/[id]/route.ts',
    'app/api/atendimento-ia/campanhas/route.ts',
    'app/api/atendimento-ia/campanhas/[id]/route.ts',
    'app/api/atendimento-ia/simulador/route.ts',
    'app/api/atendimento-ia/analytics/route.ts',
    'app/api/atendimento-ia/impacto-consulta/route.ts',
    'app/api/atendimento-ia/irpf-arquivo/route.ts',
  ]

  for (const r of protectedRoutes) {
    const src = readRepoFile(r)
    assert.ok(src.includes('requireStaff'), `A rota ${r} deve exigir requireStaff`)
  }

  const adminRoutes = [
    'app/api/atendimento-ia/configuracoes/route.ts',
    'app/api/atendimento-ia/diagnostico/route.ts',
  ]
  for (const r of adminRoutes) {
    const src = readRepoFile(r)
    assert.ok(
      src.includes('requireStaff') && src.includes('isAdminStaff'),
      `A rota ${r} deve verificar isAdminStaff para ações sensíveis`
    )
  }

  const webhookSrc = readRepoFile('app/api/atendimento-ia/webhook/route.ts')
  assert.ok(webhookSrc.includes('verifyMetaWebhookSignature'), 'Webhook deve validar X-Hub-Signature-256')
  assert.ok(webhookSrc.includes('smb_message_echoes'), 'Webhook deve tratar Coexistence smb_message_echoes')
  assert.ok(webhookSrc.includes('smb_app_state_sync'), 'Webhook deve tratar Coexistence smb_app_state_sync')
  assert.ok(webhookSrc.includes('history'), 'Webhook deve tratar Coexistence history sync')

  const convDetailSrc = readRepoFile('app/api/atendimento-ia/conversas/[id]/route.ts')
  assert.ok(convDetailSrc.includes('export async function DELETE'), 'Rota de conversa deve suportar DELETE autenticado')

  const mwSrc = readRepoFile('middleware.ts')
  assert.ok(
    mwSrc.includes("'/api/atendimento-ia/webhook'"),
    'Middleware deve liberar apenas o webhook público da Meta em PUBLIC_PATHS'
  )
})

test('Atendimento IA - Menu integrado ao Gestão Escolar e chaves sensíveis protegidas', () => {
  const sidebarSrc = readRepoFile('components/layout/Sidebar.tsx')
  const topNavSrc = readRepoFile('components/layout/DesktopTopNav.tsx')
  assert.ok(sidebarSrc.includes("title: 'ATENDIMENTO IA'"), 'Sidebar deve conter grupo ATENDIMENTO IA')
  assert.ok(topNavSrc.includes("label: 'Atendimento IA'"), 'DesktopTopNav deve conter módulo Atendimento IA')

  const cfgApiSrc = readRepoFile('app/api/configuracoes/route.ts')
  assert.ok(
    cfgApiSrc.includes('atendimento_ia_secrets_v1') && cfgApiSrc.includes('atendimento_ia_config_v1'),
    'Chaves de configuração do Atendimento IA devem estar em SENSITIVE_STAFF_ONLY_CONFIG_KEYS'
  )
})

test('Atendimento IA - Normalização E.164, criptografia AES-256-GCM e assinatura Meta HMAC', async () => {
  const { normalizePhoneE164, buildBrazilianPhoneVariants, verifyMetaWebhookSignature } = await import(
    '../lib/server/atendimento-ia/whatsappCloud.ts'
  )
  const { encryptSecretString, decryptSecretString, maskSecretValue } = await import(
    '../lib/server/atendimento-ia/configStore.ts'
  )
  const { applyResponseGuardrails, detectEscalationTrigger } = await import(
    '../lib/server/atendimento-ia/aiEngine.ts'
  )
  const { DEFAULT_ATENDIMENTO_AI_CONFIG } = await import('../lib/atendimento-ia/types.ts')

  assert.equal(normalizePhoneE164('(67) 99988-7766'), '5567999887766')
  const variants = buildBrazilianPhoneVariants('67999887766')
  assert.ok(variants.includes('5567999887766'))
  assert.ok(variants.includes('556799887766'))

  const secret = 'sk-test-1234567890abcdef'
  const enc = encryptSecretString(secret)
  assert.ok(enc.startsWith('enc:v1:'))
  assert.equal(decryptSecretString(enc), secret)
  assert.equal(maskSecretValue(secret), 'sk-t••••cdef')

  const body = JSON.stringify({ object: 'whatsapp_business_account' })
  const appSecret = 'meta_test_secret'
  const validSig = 'sha256=' + crypto.createHmac('sha256', appSecret).update(body).digest('hex')
  assert.equal(verifyMetaWebhookSignature(body, validSig, appSecret), true)
  assert.equal(verifyMetaWebhookSignature(body, 'sha256=deadbeef', appSecret), false)

  const guarded = applyResponseGuardrails(
    'O CPF 123.456.789-00 tem desconto! Eu garanto um desconto especial de 50% para fechar hoje.',
    DEFAULT_ATENDIMENTO_AI_CONFIG
  )
  assert.ok(!guarded.text.includes('123.456.789-00'), 'CPF deve ser mascarado pela proteção LGPD')
  assert.ok(guarded.flags.includes('lgpd_cpf_redacted'))
  assert.ok(guarded.flags.includes('unauthorized_discount_blocked'))

  assert.ok(detectEscalationTrigger('Quero falar com atendente humano agora', DEFAULT_ATENDIMENTO_AI_CONFIG))
})

test('Atendimento IA - Seleção de provedor Gemini/OpenAI e estimativa de custo Gemini', async () => {
  const { resolveActiveAiProvider } = await import('../lib/server/atendimento-ia/configStore.ts')
  const { estimateGeminiCostUsd } = await import('../lib/atendimento-ia/types.ts')

  assert.equal(resolveActiveAiProvider({ aiProvider: 'auto' }, { geminiApiKey: 'AIza123', openaiApiKey: '' }), 'gemini')
  assert.equal(resolveActiveAiProvider({ aiProvider: 'auto' }, { geminiApiKey: '', openaiApiKey: 'sk-123' }), 'openai')
  assert.equal(resolveActiveAiProvider({ aiProvider: 'openai' }, { geminiApiKey: 'AIza123', openaiApiKey: 'sk-123' }), 'openai')
  assert.equal(resolveActiveAiProvider({ aiProvider: 'gemini' }, { geminiApiKey: '', openaiApiKey: 'sk-123' }), 'openai')
  assert.equal(resolveActiveAiProvider({ aiProvider: 'auto' }, { geminiApiKey: '', openaiApiKey: '' }), 'none')

  const cost = estimateGeminiCostUsd({
    model: 'gemini-helium',
    inputTokens: 1_000_000,
    outputTokens: 100_000,
    cachedTokens: 0,
  })
  assert.equal(cost, 0.55)
})

test('Atendimento IA - Humanização WhatsApp (negrito nativo e balões curtos)', async () => {
  const { applyResponseGuardrails, splitHumanWhatsAppBubbles } = await import(
    '../lib/server/atendimento-ia/aiEngine.ts'
  )
  const { DEFAULT_ATENDIMENTO_AI_CONFIG, ATENDIMENTO_TONE_PRESETS } = await import(
    '../lib/atendimento-ia/types.ts'
  )

  assert.equal(ATENDIMENTO_TONE_PRESETS.length, 7)
  const wa = applyResponseGuardrails(
    '• **1º ano:** **R$ 1.665,00** *(livros + LIV)*\n*(sistema **Brincando**, Editora)*',
    DEFAULT_ATENDIMENTO_AI_CONFIG
  )
  assert.equal(wa.text, '• *1º ano:* *R$ 1.665,00* (livros + LIV)\n(sistema *Brincando*, Editora)')

  const waLink = applyResponseGuardrails(
    'WhatsApp: (67) 99243-1000 (https://wa.me/5567992431000)',
    DEFAULT_ATENDIMENTO_AI_CONFIG
  )
  assert.equal(waLink.text, 'WhatsApp: (67) 99243-1000 — https://wa.me/5567992431000')

  const bubbles = splitHumanWhatsAppBubbles('Oi! Tudo bem?\n\nTemos vagas no Infantil.\n\nQuer agendar uma visita?', 3)
  assert.equal(bubbles.length, 3)
})

test('Atendimento IA - Validação matemática, busca Isaac por CPF e mascaramento (LGPD)', async () => {
  const {
    isValidCpf,
    formatCPF,
    maskCPF,
    resolveGuardianAndStudentsFromInstallments,
  } = await import('../lib/server/atendimento-ia/irpfService.ts')
  assert.equal(isValidCpf('52998224725'), true)
  assert.equal(isValidCpf('529.982.247-25'), true)
  assert.equal(isValidCpf('11111111111'), false)
  assert.equal(isValidCpf('52998224720'), false)
  assert.equal(formatCPF('52998224725'), '529.982.247-25')
  assert.equal(maskCPF('52998224725'), '***.***.247-**')

  const fakeInstallments = [
    {
      guardian: { id: 'g1', name: 'Marcelo Abdalla', tax_id: '51943921172', external_id: '214412' },
      student: { id: 's1', name: 'Victoria Abdalla', external_id: '3978' },
    },
    {
      guardian: { id: 'g1', name: 'Marcelo Abdalla', tax_id: '519.439.211-72', external_id: '214412' },
      student: { id: 's2', name: 'Lucas Abdalla', external_id: '4102' },
    },
    {
      guardian: { id: 'g1', name: 'Marcelo Abdalla', tax_id: '51943921172', external_id: '214412' },
      student: { id: 's1', name: 'Victoria Abdalla', external_id: '3978' },
    },
  ]
  const resolved = resolveGuardianAndStudentsFromInstallments(fakeInstallments, '51943921172')
  assert.equal(resolved.guardianName, 'Marcelo Abdalla')
  assert.deepEqual(resolved.guardianExternalIds, ['214412'])
  assert.equal(resolved.students.length, 2)
  assert.deepEqual(
    resolved.students.map((s) => s.externalId),
    ['3978', '4102']
  )
})

test('Atendimento IA - Parser de mês, consolidação total Isaac e reconhecimento por telefone', async () => {
  const { parseMonthQueryToTwoDigits, summarizeInstallmentsForPayment } = await import(
    '../lib/server/atendimento-ia/paymentLinkService.ts'
  )
  assert.equal(parseMonthQueryToTwoDigits('fevereiro'), '02')
  assert.equal(parseMonthQueryToTwoDigits('fev'), '02')
  assert.equal(parseMonthQueryToTwoDigits('02/2026'), '02')
  assert.equal(parseMonthQueryToTwoDigits('março'), '03')
  assert.equal(parseMonthQueryToTwoDigits('dezembro'), '12')
  assert.equal(parseMonthQueryToTwoDigits('todas em aberto'), null)

  const summary = summarizeInstallmentsForPayment(
    [
      {
        id: 'p1',
        status: 'OVERDUE',
        due_date: '2026-02-05',
        payable_amount: 120000,
        minimum_amount: 120000,
        student: { id: 's1', name: 'Heitor Carvalho', external_id: '101' },
      },
      {
        id: 'p2',
        status: 'OPEN',
        due_date: '2026-12-28',
        payable_amount: 16442,
        minimum_amount: 16442,
        student: { id: 's1', name: 'Heitor Carvalho', external_id: '101' },
      },
    ],
    '2026-12-23'
  )
  assert.equal(summary.totalQuantidade, 2)
  assert.equal(summary.totalGeralCentavos, 136442)
  assert.equal(summary.emAtrasoQuantidade, 1)
  assert.equal(summary.aVencerQuantidade, 1)
  assert.equal(summary.porAluno.length, 1)
})

test('Atendimento IA - Validação e mascaramento de celular/data para autoatendimento seguro', async () => {
  const {
    formatBrazilianPhoneInput,
    normalizeDateIso,
    maskPhoneDisplay,
    verifyStudentBirthDateFactor,
  } = await import('../lib/server/atendimento-ia/contactUpdateService.ts')

  const okCell = formatBrazilianPhoneInput('(67) 99988-7766')
  assert.equal(okCell.ok, true)
  assert.equal(okCell.formatted, '(67) 99988-7766')
  assert.equal(okCell.e164, '5567999887766')

  const okPrefixed = formatBrazilianPhoneInput('5567999887766')
  assert.equal(okPrefixed.ok, true)
  assert.equal(okPrefixed.formatted, '(67) 99988-7766')

  const badPhone = formatBrazilianPhoneInput('1234')
  assert.equal(badPhone.ok, false)

  assert.equal(normalizeDateIso('20/05/1988'), '1988-05-20')
  assert.equal(normalizeDateIso('1988-05-20T00:00:00.000Z'), '1988-05-20')
  assert.equal(normalizeDateIso('invalido'), null)

  assert.equal(maskPhoneDisplay('(67) 99988-7766'), '(67) •••••-7766')

  // Telefone cadastrado libera direto sem exigir data de nascimento
  const directRes = await verifyStudentBirthDateFactor({
    phoneVerified: true,
    alunos: [{ id: 'a1', data_nascimento: '2018-03-15' }],
    studentBirthDateInput: null,
  })
  assert.equal(directRes.verified, true)
  assert.equal(directRes.method, 'registered_phone')

  // Telefone não cadastrado exige exclusivamente data de nascimento do aluno vinculado (xx/xx/xxxx)
  const missRes = await verifyStudentBirthDateFactor({
    phoneVerified: false,
    alunos: [{ id: 'a1', data_nascimento: '2018-03-15' }],
    studentBirthDateInput: null,
  })
  assert.equal(missRes.verified, false)

  const matchStudentRes = await verifyStudentBirthDateFactor({
    phoneVerified: false,
    alunos: [{ id: 'a1', data_nascimento: '2018-03-15' }],
    studentBirthDateInput: '15/03/2018',
  })
  assert.equal(matchStudentRes.verified, true)
  assert.equal(matchStudentRes.method, 'student_birth_date')

  const { DEFAULT_ATENDIMENTO_AI_CONFIG } = await import('../lib/atendimento-ia/types.ts')
  assert.equal(DEFAULT_ATENDIMENTO_AI_CONFIG.allowFamilyContactUpdate, true)
  assert.equal(DEFAULT_ATENDIMENTO_AI_CONFIG.contactRequirePhoneMatch, false)
  assert.equal(DEFAULT_ATENDIMENTO_AI_CONFIG.hideVacancyNumbers, false)
  assert.equal(DEFAULT_ATENDIMENTO_AI_CONFIG.hideSchoolUnitName, false)
  assert.equal(typeof DEFAULT_ATENDIMENTO_AI_CONFIG.behaviorGuidelines, 'string')
})

test('Atendimento IA - Chunking RAG consciente de FAQ e Tabela (preserva Q&A e linhas)', async () => {
  const { chunkTextForRag } = await import('../lib/server/atendimento-ia/knowledgeService.ts')

  const faqText = [
    'Pergunta: Qual o uniforme obrigatório?\nResposta: Apenas a camiseta oficial do Colégio Impacto e calçado fechado.',
    'Pergunta: Pode usar chinelo?\nResposta: Não, por segurança o uso de chinelos ou calçados abertos não é permitido.',
    'Pergunta: Onde comprar o uniforme?\nResposta: Na loja RU Uniformes, Rua Bahia 1627 ou pelo catálogo online.',
  ].join('\n\n')
  const faqChunks = chunkTextForRag(faqText, 160, 20, 'faq')
  assert.ok(faqChunks.length >= 2)
  assert.ok(faqChunks.every((c) => !c.endsWith('Pergunta:')))

  const tableText = Array.from(
    { length: 6 },
    (_, i) => `Série: ${i + 1}º Ano | Turno: Manhã | Horário: 07h00 às 11h20 | Material: Incluso na lista`
  ).join('\n')
  const tableChunks = chunkTextForRag(tableText, 180, 20, 'table')
  assert.ok(tableChunks.length >= 2)
  for (const chunk of tableChunks) {
    for (const line of chunk.split('\n')) {
      assert.ok(line.startsWith('Série:'), `Linha de tabela não deve ser cortada ao meio: ${line}`)
    }
  }
})

test('Atendimento IA - Cadastro de novo responsável (Outro) vinculado ao aluno pela conversa', async () => {
  const {
    parseAccessDaysInput,
    normalizeGuardianParentesco,
    canResponsavelAuthorizeNewGuardian,
    inspectStudentsForAddGuardian,
    addStudentGuardianFromChat,
  } = await import('../lib/server/atendimento-ia/addGuardianService.ts')
  const { DEFAULT_ATENDIMENTO_AI_CONFIG } = await import('../lib/atendimento-ia/types.ts')

  assert.equal(DEFAULT_ATENDIMENTO_AI_CONFIG.allowAddStudentGuardian, true)

  // 1. Parser de dias de retirada
  const todosDias = parseAccessDaysInput({ retiradaTodosDias: true })
  assert.equal(todosDias.ok, true)
  assert.equal(todosDias.proibido, false)
  assert.deepEqual(todosDias.diasAcesso, ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'])

  const diasEspecificos = parseAccessDaysInput({
    retiradaTodosDias: false,
    diasRetirada: ['quarta-feira', 'segunda', 'sexta'],
  })
  assert.equal(diasEspecificos.ok, true)
  assert.deepEqual(diasEspecificos.diasAcesso, ['Seg', 'Qua', 'Sex'])

  const intervalo = parseAccessDaysInput({
    diasRetirada: 'segunda a quinta',
  })
  assert.equal(intervalo.ok, true)
  assert.deepEqual(intervalo.diasAcesso, ['Seg', 'Ter', 'Qua', 'Qui'])

  const proibidoRes = parseAccessDaysInput({ retiradaLiberada: false })
  assert.equal(proibidoRes.ok, true)
  assert.equal(proibidoRes.proibido, true)
  assert.deepEqual(proibidoRes.diasAcesso, [])

  const faltaResposta = parseAccessDaysInput({})
  assert.equal(faltaResposta.ok, false)

  // 2. Normalização de parentesco
  assert.equal(normalizeGuardianParentesco('Avó').canonical, 'avo')
  assert.equal(normalizeGuardianParentesco('Tia').canonical, 'tio')
  assert.equal(normalizeGuardianParentesco('Babá').canonical, 'outro')
  assert.equal(normalizeGuardianParentesco('Babá').detail, 'Babá')

  // 3. Permissão (Financeiro/Pedagógico pode; Outro-only não pode)
  assert.equal(
    canResponsavelAuthorizeNewGuardian({
      id: 'al-1',
      _link: { resp_financeiro: true, resp_pedagogico: false, resp_outro: false },
    }),
    true
  )
  assert.equal(
    canResponsavelAuthorizeNewGuardian({
      id: 'al-1',
      _link: { resp_financeiro: false, resp_pedagogico: false, resp_outro: true },
    }),
    false
  )

  // 4. Fluxo completo com mock Supabase (vínculo automático 1 aluno, ID 7 dígitos, tipo Outro, confirmação e gravação)
  const insertedResponsaveis = []
  const insertedLinks = []
  const insertedAudits = []

  const createFakeSupabase = (opts = { failLinkInsert: false }) => ({
    from(table) {
      return {
        select() {
          const state = { filters: [] }
          const chain = {
            eq(col, val) {
              state.filters.push({ col, val })
              return chain
            },
            ilike() {
              return chain
            },
            in() {
              return chain
            },
            or() {
              return chain
            },
            limit() {
              return Promise.resolve({ data: [], error: null })
            },
          }
          return chain
        },
        insert(payload) {
          if (table === 'responsaveis') {
            insertedResponsaveis.push(payload)
            return {
              select() {
                return {
                  single() {
                    return Promise.resolve({ data: payload, error: null })
                  },
                }
              },
            }
          }
          if (table === 'aluno_responsavel') {
            if (opts.failLinkInsert) {
              return Promise.resolve({ data: null, error: { message: 'Falha simulada no vínculo' } })
            }
            const rows = Array.isArray(payload) ? payload : [payload]
            insertedLinks.push(...rows)
            return Promise.resolve({ data: rows, error: null })
          }
          if (table === 'logs_auditoria') {
            insertedAudits.push(payload)
            return Promise.resolve({ data: payload, error: null })
          }
          return Promise.resolve({ data: payload, error: null })
        },
        delete() {
          return {
            eq(col, val) {
              if (table === 'responsaveis' && col === 'id') {
                const idx = insertedResponsaveis.findIndex((r) => r.id === val)
                if (idx >= 0) insertedResponsaveis.splice(idx, 1)
              }
              return Promise.resolve({ data: null, error: null })
            },
          }
        },
      }
    },
  })

  const fakeFamilyBundle = async () => ({
    ok: true,
    phoneVerified: true,
    responsavel: { id: '1002001', nome: 'Fernanda Souza', email: 'fernanda@teste.com' },
    alunos: [
      {
        id: 'al-101',
        nome: 'Lucas Souza',
        matricula: '202601',
        turma: '1º Ano A',
        _link: { resp_financeiro: true, resp_pedagogico: true, resp_outro: false, parentesco: 'mae' },
      },
    ],
  })

  const prep = await inspectStudentsForAddGuardian(
    {
      identifiedResponsavelId: '1002001',
      senderPhoneE164: '5567999887766',
      isSimulator: true,
    },
    { resolveFamilyBundleFn: fakeFamilyBundle }
  )
  assert.equal(prep.ok, true)
  assert.equal(prep.vinculoAutomatico, true)
  assert.equal(prep.tipoResponsavelPadrao, 'Outro')
  assert.equal(prep.idCodigoAutomatico, true)

  // Rejeita usar o mesmo e-mail do responsável solicitante
  const selfEmailRes = await addStudentGuardianFromChat(
    {
      identifiedResponsavelId: '1002001',
      senderPhoneE164: '5567999887766',
      isSimulator: true,
      newGuardianName: 'Maria da Silva',
      newGuardianEmail: 'fernanda@teste.com',
      newGuardianPhone: '67988776655',
      parentesco: 'Avó',
      retiradaTodosDias: true,
      confirmedByUser: false,
      conversationId: 'conv-1',
      assistantName: 'Lia',
    },
    {
      supabase: createFakeSupabase(),
      resolveFamilyBundleFn: fakeFamilyBundle,
      findEmailConflictFn: async () => ({ conflict: false }),
    }
  )
  assert.equal(selfEmailRes.ok, false)
  assert.equal(selfEmailRes.status, 'invalid_input')

  // Prévia antes da confirmação
  const previewRes = await addStudentGuardianFromChat(
    {
      identifiedResponsavelId: '1002001',
      senderPhoneE164: '5567999887766',
      isSimulator: true,
      newGuardianName: 'Maria da Silva',
      newGuardianEmail: 'maria.avo@exemplo.com',
      newGuardianPhone: '67988776655',
      parentesco: 'Avó',
      retiradaTodosDias: true,
      confirmedByUser: false,
      conversationId: 'conv-1',
      assistantName: 'Lia',
    },
    {
      supabase: createFakeSupabase(),
      resolveFamilyBundleFn: fakeFamilyBundle,
      findEmailConflictFn: async () => ({ conflict: false }),
    }
  )
  assert.equal(previewRes.ok, false)
  assert.equal(previewRes.status, 'confirmation_required')
  assert.equal(previewRes.preview?.tipoResponsavel, 'Outro')
  assert.equal(previewRes.preview?.whatsappCelular, '(67) 98877-6655')
  assert.equal(previewRes.preview?.alunosVinculados.length, 1)
  assert.equal(previewRes.preview?.alunosVinculados[0].nome, 'Lucas Souza')
  assert.deepEqual(previewRes.preview?.diasAcesso, ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'])

  // Rollback automático se falhar ao inserir vínculo
  const rollbackRes = await addStudentGuardianFromChat(
    {
      identifiedResponsavelId: '1002001',
      senderPhoneE164: '5567999887766',
      isSimulator: true,
      newGuardianName: 'Maria da Silva',
      newGuardianEmail: 'maria.avo@exemplo.com',
      newGuardianPhone: '67988776655',
      parentesco: 'Avó',
      retiradaTodosDias: true,
      confirmedByUser: true,
      conversationId: 'conv-1',
      assistantName: 'Lia',
    },
    {
      supabase: createFakeSupabase({ failLinkInsert: true }),
      resolveFamilyBundleFn: fakeFamilyBundle,
      findEmailConflictFn: async () => ({ conflict: false }),
    }
  )
  assert.equal(rollbackRes.ok, false)
  assert.equal(rollbackRes.status, 'error')
  assert.equal(insertedResponsaveis.length, 0, 'Deve desfazer insert em responsaveis se aluno_responsavel falhar')

  // Gravação confirmada com sucesso
  const createdRes = await addStudentGuardianFromChat(
    {
      identifiedResponsavelId: '1002001',
      senderPhoneE164: '5567999887766',
      isSimulator: true,
      newGuardianName: 'Maria da Silva',
      newGuardianEmail: 'maria.avo@exemplo.com',
      newGuardianPhone: '67988776655',
      parentesco: 'Avó',
      retiradaTodosDias: true,
      confirmedByUser: true,
      conversationId: 'conv-1',
      assistantName: 'Lia',
    },
    {
      supabase: createFakeSupabase(),
      resolveFamilyBundleFn: fakeFamilyBundle,
      findEmailConflictFn: async () => ({ conflict: false }),
    }
  )
  assert.equal(createdRes.ok, true)
  assert.equal(createdRes.status, 'created')
  assert.match(createdRes.createdGuardian?.codigo || '', /^\d{7}$/)
  assert.equal(createdRes.createdGuardian?.tipo, 'Outro')
  assert.equal(createdRes.createdGuardian?.parentesco, 'avo')
  assert.equal(createdRes.createdGuardian?.proibido, false)
  assert.deepEqual(createdRes.createdGuardian?.diasAcesso, ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'])
  assert.equal(insertedResponsaveis.length, 1)
  assert.equal(insertedResponsaveis[0].codigo, createdRes.createdGuardian?.codigo)
  assert.equal(insertedLinks.length, 1)
  assert.equal(insertedLinks[0].aluno_id, 'al-101')
  assert.equal(insertedLinks[0].resp_outro, true)
  assert.equal(insertedLinks[0].resp_financeiro, false)
  assert.equal(insertedLinks[0].resp_pedagogico, false)
  assert.equal(insertedAudits.length, 1)

  // Múltiplos alunos exige seleção quando não especificado
  const multiBundle = async () => ({
    ok: true,
    phoneVerified: true,
    responsavel: { id: '1002001', nome: 'Fernanda Souza', email: 'fernanda@teste.com' },
    alunos: [
      { id: 'al-1', nome: 'Lucas Souza', turma: '1º Ano', _link: { resp_financeiro: true } },
      { id: 'al-2', nome: 'Sofia Souza', turma: 'Infantil 4', _link: { resp_financeiro: true } },
    ],
  })
  const multiRes = await addStudentGuardianFromChat(
    {
      identifiedResponsavelId: '1002001',
      senderPhoneE164: '5567999887766',
      isSimulator: true,
      newGuardianName: 'Carlos Souza',
      newGuardianEmail: 'carlos@exemplo.com',
      newGuardianPhone: '67991112222',
      parentesco: 'Tio',
      retiradaTodosDias: true,
      confirmedByUser: false,
      conversationId: 'conv-2',
      assistantName: 'Lia',
    },
    {
      supabase: createFakeSupabase(),
      resolveFamilyBundleFn: multiBundle,
      findEmailConflictFn: async () => ({ conflict: false }),
    }
  )
  assert.equal(multiRes.ok, false)
  assert.equal(multiRes.status, 'student_selection_required')
  assert.equal(multiRes.alunosDisponiveis?.length, 2)
})

test('Atendimento IA - Saudação obrigatória com nome quando identificado pelo número', async () => {
  const { extractGreetingFirstName, ensureIdentifiedUserGreeting } = await import(
    '../lib/server/atendimento-ia/aiEngine.ts'
  )

  assert.equal(extractGreetingFirstName('ivan ross12'), 'Ivan')
  assert.equal(extractGreetingFirstName('MARIA CLARA'), 'Maria')
  assert.equal(extractGreetingFirstName('Dra. Fernanda Souza'), 'Fernanda')

  // Quando a IA já disse o nome, não duplica
  assert.equal(
    ensureIdentifiedUserGreeting('Olá, Ivan! Tudo bem? Sou a Lia.', 'ivan ross12'),
    'Olá, Ivan! Tudo bem? Sou a Lia.'
  )

  // Quando a IA respondeu de forma genérica (como "Olá! Tudo bem?"), injeta o nome naturalmente
  assert.equal(
    ensureIdentifiedUserGreeting(
      'Olá! Tudo bem? 😊 Sou a Lia, assistente virtual do Colégio Impacto.',
      'ivan ross12'
    ),
    'Olá, Ivan! Tudo bem? 😊 Sou a Lia, assistente virtual do Colégio Impacto.'
  )

  assert.equal(
    ensureIdentifiedUserGreeting('Bom dia! Como posso ajudar?', 'MARIA CLARA'),
    'Bom dia, Maria! Como posso ajudar?'
  )

  assert.equal(
    ensureIdentifiedUserGreeting('Sou a Lia, assistente virtual.', 'Carlos Eduardo'),
    'Olá, Carlos! Sou a Lia, assistente virtual.'
  )
})

test('Atendimento IA - Consulta de frequência (/frequencia) apenas para responsável identificado', async () => {
  const {
    formatPortariaOrFreqTime,
    parseAttendanceDateQuery,
    evaluateStudentDayAttendance,
    queryLinkedStudentsAttendance,
  } = await import('../lib/server/atendimento-ia/attendanceQueryService.ts')
  const { DEFAULT_ATENDIMENTO_AI_CONFIG } = await import('../lib/atendimento-ia/types.ts')

  assert.equal(DEFAULT_ATENDIMENTO_AI_CONFIG.allowConsultAttendance, true)

  // Horário local de catraca (+00:00 sem milissegundos) vs UTC com milissegundos
  assert.equal(formatPortariaOrFreqTime('2026-12-25T07:08:15+00:00'), '07:08')
  assert.equal(formatPortariaOrFreqTime('2026-12-25T15:30:00.000Z'), '11:30')
  assert.equal(formatPortariaOrFreqTime('7:5'), undefined)
  assert.equal(formatPortariaOrFreqTime('07:15:00'), '07:15')

  const nov = parseAttendanceDateQuery({ mes: 'novembro', now: new Date('2026-12-25T15:00:00Z') })
  assert.equal(nov.rangeStart, '2026-11-01')
  assert.equal(nov.rangeEnd, '2026-11-30')

  const yesterday = parseAttendanceDateQuery({ data: 'ontem', now: new Date('2026-12-25T15:00:00Z') })
  assert.equal(yesterday.targetDate, '2026-12-24')

  const aluno = { id: 'al-10', matricula: '3978', nome: 'Lucas Souza', turma: 't1' }

  // 1. Entrada na catraca sem saída => está no colégio!
  const naEscolaCatraca = evaluateStudentDayAttendance({
    aluno,
    dateStr: '2026-12-25',
    freqRecord: null,
    portariaEvents: [
      {
        id: 'ev1',
        aluno_id: 'al-10',
        data_hora: '2026-12-25T07:12:00+00:00',
        dispositivo_nome: 'Catraca Principal',
        tipo: 'entrada',
        status: 'sucesso',
      },
    ],
    saidaCalls: [],
  })
  assert.equal(naEscolaCatraca.status, 'presente')
  assert.equal(naEscolaCatraca.estaNoColegio, true)
  assert.equal(naEscolaCatraca.entrada?.tipo, 'catraca')
  assert.equal(naEscolaCatraca.entrada?.horario, '07:12')
  assert.equal(naEscolaCatraca.saida, null)

  // 2. Registro apenas saída + entrada catraca + chamada confirmada => já saiu!
  const saiuPortaria = evaluateStudentDayAttendance({
    aluno,
    dateStr: '2026-12-25',
    freqRecord: {
      id: 'FREQ-al-10-2026-12-25',
      aluno_id: 'al-10',
      data: '2026-12-25',
      presente: true,
      dados: { apenasSaida: true, origem: 'saida_chamadas', saidaHorario: '11:35' },
    },
    portariaEvents: [
      {
        id: 'ev1',
        user_id_equipamento: '3978',
        data_hora: '2026-12-25T07:12:00+00:00',
        dispositivo_nome: 'Catraca iDFace',
        tipo: 'entrada',
        status: 'sucesso',
      },
    ],
    saidaCalls: [
      {
        id: 'call-1',
        studentId: 'al-10',
        status: 'confirmed',
        confirmedAt: '2026-12-25T15:35:00.000Z',
        guardianName: 'Maria Silva',
        guardianId: 'rfid-123',
        source: 'rfid',
      },
    ],
  })
  assert.equal(saiuPortaria.status, 'presente')
  assert.equal(saiuPortaria.estaNoColegio, false)
  assert.equal(saiuPortaria.entrada?.tipo, 'catraca')
  assert.equal(saiuPortaria.entrada?.horario, '07:12')
  assert.equal(saiuPortaria.saida?.tipo, 'rfid')
  assert.equal(saiuPortaria.saida?.horario, '11:35')
  assert.equal(saiuPortaria.saida?.responsavel, 'Maria Silva')

  // 3. Entrada manual
  const manual = evaluateStudentDayAttendance({
    aluno,
    dateStr: '2026-12-24',
    freqRecord: {
      id: 'f2',
      aluno_id: 'al-10',
      data: '2026-12-24',
      presente: true,
      dados: {
        origem: 'manual',
        registradoPor: 'Manual (Prof. Ana)',
        horaEntrada: '07:20',
      },
    },
  })
  assert.equal(manual.status, 'presente')
  assert.equal(manual.entrada?.tipo, 'manual')
  assert.equal(manual.entrada?.horario, '07:20')
  assert.equal(manual.entrada?.registradoPor, 'Prof. Ana')

  // 4. Falta automática do Totem não deve virar entrada via Totem
  const faltaTotem = evaluateStudentDayAttendance({
    aluno,
    dateStr: '2026-12-23',
    freqRecord: {
      id: 'f3',
      aluno_id: 'al-10',
      data: '2026-12-23',
      presente: false,
      dados: { origem: 'totem', tempos: { '1': 'F', '2': 'F' } },
    },
  })
  assert.equal(faltaTotem.status, 'falta')
  assert.equal(faltaTotem.estaNoColegio, false)
  assert.equal(faltaTotem.entrada, null)
  assert.match(faltaTotem.origemFalta || '', /Totem/i)

  // 5. Falta justificada
  const faltaJust = evaluateStudentDayAttendance({
    aluno,
    dateStr: '2026-12-22',
    freqRecord: {
      id: 'f4',
      aluno_id: 'al-10',
      data: '2026-12-22',
      presente: false,
      justificativa: 'Justificada',
      dados: { observacao: 'Atestado médico entregue na secretaria' },
    },
  })
  assert.equal(faltaJust.status, 'falta_justificada')
  assert.equal(faltaJust.justificativa, 'Atestado médico entregue na secretaria')

  // 6. Bloqueio estrito se responsável NÃO estiver identificado
  const blockedRes = await queryLinkedStudentsAttendance(
    {
      identifiedResponsavelId: null,
      senderPhoneE164: '5567999990000',
      isSimulator: true,
      conversationId: 'conv-anon',
      assistantName: 'Lia',
    },
    {
      resolveFamilyBundleFn: async () => ({
        ok: false,
        status: 'phone_not_registered',
        phoneVerified: false,
        reason: 'Telefone não cadastrado.',
      }),
    }
  )
  assert.equal(blockedRes.ok, false)
  assert.equal(blockedRes.status, 'not_identified')

  // 7. Consulta completa quando responsável identificado
  const fakeSupabase = {
    from(table) {
      const chain = {
        select() { return chain },
        in() { return chain },
        or() { return chain },
        gte() { return chain },
        lte() { return chain },
        order() { return chain },
        limit() {
          if (table === 'frequencias') {
            return Promise.resolve({
              data: [
                {
                  id: 'f1',
                  aluno_id: 'al-10',
                  data: '2026-12-25',
                  presente: true,
                  dados: { origem: 'catraca', horaEntrada: '07:09', saidaHorario: '11:40', saidaOrigem: 'chamadas', saidaResponsavel: 'Ivan' },
                },
                {
                  id: 'f2',
                  aluno_id: 'al-10',
                  data: '2026-12-24',
                  presente: false,
                  justificativa: 'Justificada',
                  dados: { observacao: 'Consulta médica' },
                },
              ],
            })
          }
          if (table === 'turmas') {
            return Promise.resolve({ data: [{ id: 't1', nome: '1º Ano A' }] })
          }
          return Promise.resolve({ data: [] })
        },
        insert() {
          return Promise.resolve({ data: null, error: null })
        },
      }
      return chain
    },
  }

  const okRes = await queryLinkedStudentsAttendance(
    {
      identifiedResponsavelId: 'resp-1',
      senderPhoneE164: '5567992806464',
      isSimulator: true,
      conversationId: 'conv-ok',
      assistantName: 'Lia',
    },
    {
      supabase: fakeSupabase,
      now: new Date('2026-12-25T15:00:00Z'),
      resolveFamilyBundleFn: async () => ({
        ok: true,
        phoneVerified: true,
        responsavel: { id: 'resp-1', nome: 'Ivan Rossi' },
        alunos: [aluno],
      }),
    }
  )
  assert.equal(okRes.ok, true)
  assert.equal(okRes.alunos?.length, 1)
  assert.equal(okRes.alunos?.[0].turma, '1º Ano A')
  assert.equal(okRes.alunos?.[0].diaConsultado.status, 'presente')
  assert.equal(okRes.alunos?.[0].diaConsultado.entrada?.tipo, 'catraca')
  assert.equal(okRes.alunos?.[0].diaConsultado.entrada?.horario, '07:09')
  assert.equal(okRes.alunos?.[0].diaConsultado.saida?.horario, '11:40')
  assert.equal(okRes.alunos?.[0].diaConsultado.saida?.responsavel, 'Ivan')
  assert.equal(okRes.alunos?.[0].resumoPeriodo.presencas, 1)
  assert.equal(okRes.alunos?.[0].resumoPeriodo.justificadas, 1)
})

test('Atendimento IA - Verificação de permissão de sair sozinho apenas para responsável identificado', async () => {
  const { queryStudentSairSozinhoPermission } = await import(
    '../lib/server/atendimento-ia/saidaSozinhoQueryService.ts'
  )
  const { DEFAULT_ATENDIMENTO_AI_CONFIG } = await import('../lib/atendimento-ia/types.ts')

  assert.equal(DEFAULT_ATENDIMENTO_AI_CONFIG.allowConsultSairSozinho, true)

  // 1. Bloqueio estrito quando não identificado
  const unverified = await queryStudentSairSozinhoPermission(
    {
      identifiedResponsavelId: null,
      senderPhoneE164: '5567999990000',
      isSimulator: true,
      conversationId: 'conv-unverified',
      assistantName: 'Lia',
    },
    {
      resolveFamilyBundleFn: async () => ({
        ok: false,
        status: 'phone_not_registered',
        phoneVerified: false,
        reason: 'Telefone não cadastrado.',
      }),
    }
  )
  assert.equal(unverified.ok, false)
  assert.equal(unverified.status, 'not_identified')

  // 2. Identificado pelo telefone: 1 filho autorizado com comprovante + 1 filho não autorizado com autorização especial hoje
  const fakeSupabase = {
    from(table) {
      const chain = {
        select() { return chain },
        eq() { return chain },
        in() { return chain },
        or() { return chain },
        order() { return chain },
        limit() {
          if (table === 'logs_auditoria') {
            return Promise.resolve({
              data: [
                {
                  id: 'log-1',
                  registro_id: 'al-1',
                  acao: 'AUTORIZAR_SAIDA_SOZINHO',
                  data_hora: '2026-12-20T14:00:00.000Z',
                  dados_novos: {
                    protocolo: 'IMP-SAIDA-2026-001',
                    autorizado: true,
                    assinanteNome: 'Ivan Rossi',
                    assinanteParentesco: 'Pai',
                    dataHoraFormatada: '20/12/2026 às 10:00:00',
                    origem: 'agenda_digital',
                    observacoes: 'Pode sair após 12h30',
                  },
                },
              ],
            })
          }
          if (table === 'saida_calls') {
            return Promise.resolve({
              data: [
                {
                  id: 'sp-1',
                  created_at: '2026-12-25T10:00:00-04:00',
                  dados: {
                    status: 'special_auth',
                    studentId: 'al-2',
                    authorizedPerson: 'Tia Ana Paula',
                    targetTime: '11:30',
                    validFrom: '2026-12-25',
                    validUntil: '2026-12-25',
                    notes: 'Consulta às 12h',
                  },
                },
              ],
            })
          }
          if (table === 'turmas') {
            return Promise.resolve({
              data: [
                { id: 't1', nome: '7º Ano A' },
                { id: 't2', nome: '3º Ano B' },
              ],
            })
          }
          return Promise.resolve({ data: [] })
        },
        insert() {
          return Promise.resolve({ data: null, error: null })
        },
      }
      return chain
    },
  }

  const res = await queryStudentSairSozinhoPermission(
    {
      identifiedResponsavelId: 'resp-1',
      senderPhoneE164: '5567992806464',
      isSimulator: true,
      conversationId: 'conv-ok',
      assistantName: 'Lia',
    },
    {
      supabase: fakeSupabase,
      now: new Date('2026-12-25T15:00:00Z'),
      resolveFamilyBundleFn: async () => ({
        ok: true,
        phoneVerified: true,
        responsavel: { id: 'resp-1', nome: 'Ivan Rossi' },
        alunos: [
          {
            id: 'al-1',
            nome: 'Cecília Rossi',
            turma: 't1',
            dados: {
              autorizadoSairSozinho: true,
              autorizacaoSairSozinhoComprovante: {
                protocolo: 'IMP-SAIDA-2026-001',
                autorizado: true,
                assinanteNome: 'Ivan Rossi',
                assinanteParentesco: 'Pai',
                dataHoraFormatada: '20/12/2026 às 10:00:00',
                origem: 'agenda_digital',
                observacoes: 'Pode sair após 12h30',
              },
            },
          },
          {
            id: 'al-2',
            nome: 'Pedro Rossi',
            turma: 't2',
            dados: {
              autorizadoSairSozinho: false,
            },
          },
        ],
      }),
    }
  )

  assert.equal(res.ok, true)
  assert.equal(res.alunos?.length, 2)
  assert.equal(res.alunos?.[0].nome, 'Cecília Rossi')
  assert.equal(res.alunos?.[0].turma, '7º Ano A')
  assert.equal(res.alunos?.[0].autorizadoSairSozinho, true)
  assert.equal(res.alunos?.[0].comprovanteVigente?.protocolo, 'IMP-SAIDA-2026-001')
  assert.equal(res.alunos?.[0].comprovanteVigente?.assinanteNome, 'Ivan Rossi')
  assert.equal(res.alunos?.[1].nome, 'Pedro Rossi')
  assert.equal(res.alunos?.[1].autorizadoSairSozinho, false)
  assert.equal(res.alunos?.[1].autorizacoesEspeciaisHoje.length, 1)
  assert.equal(res.alunos?.[1].autorizacoesEspeciaisHoje[0].autorizadoPara, 'Tia Ana Paula')
})
