import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  decryptSecretString,
  encryptSecretString,
  maskSecretValue,
} from '../lib/server/atendimento-ia/configStore.ts'

const ROOT = process.cwd()

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('Impacto Play usa chave Gemini isolada nos módulos de geração, auditoria e pegadinhas', () => {
  const questionEngine = readRepo('lib/impacto-play/questionEngine.ts')
  const bankAudit = readRepo('lib/impacto-play/bankAuditService.ts')
  const trapDetector = readRepo('lib/impacto-play/trapDetector.ts')

  assert.ok(
    questionEngine.includes('getImpactoPlayGeminiApiKey'),
    'questionEngine.ts deve resolver a chave via getImpactoPlayGeminiApiKey()'
  )
  assert.ok(
    !questionEngine.includes('process.env.GEMINI_API_KEY'),
    'questionEngine.ts não deve ler process.env.GEMINI_API_KEY diretamente'
  )

  assert.ok(
    bankAudit.includes('getImpactoPlayGeminiApiKey'),
    'bankAuditService.ts deve resolver a chave via getImpactoPlayGeminiApiKey()'
  )
  assert.ok(
    !bankAudit.includes('process.env.GEMINI_API_KEY'),
    'bankAuditService.ts não deve ler process.env.GEMINI_API_KEY diretamente'
  )

  assert.ok(
    trapDetector.includes('getImpactoPlayGeminiApiKey'),
    'trapDetector.ts deve resolver a chave via getImpactoPlayGeminiApiKey()'
  )
  assert.ok(
    !trapDetector.includes('process.env.GEMINI_API_KEY'),
    'trapDetector.ts não deve ler process.env.GEMINI_API_KEY diretamente'
  )
})

test('Segurança: chave criptografada do Impacto Play protegida contra acesso não-admin e sem vazamento no resumo público', () => {
  const configApi = readRepo('app/api/configuracoes/route.ts')
  assert.ok(
    configApi.includes("'impacto_play_ai_secrets_v1'"),
    'GET /api/configuracoes deve classificar impacto_play_ai_secrets_v1 como chave sensível restrita a staff'
  )

  const aiRoute = readRepo('app/api/impacto-play/config/ai/route.ts')
  assert.equal(
    (aiRoute.match(/actor\.actorRole !== 'admin'/g) || []).length,
    3,
    'GET, PUT e POST de /api/impacto-play/config/ai devem exigir actorRole === admin'
  )
  assert.ok(
    !aiRoute.includes('getImpactoPlayGeminiApiKey()'),
    'A rota de status/configuração nunca deve retornar a chave em texto claro'
  )

  const publicPlayConfig = readRepo('lib/impacto-play/playConfig.ts')
  assert.ok(
    !publicPlayConfig.includes('impacto_play_ai_secrets_v1') && !publicPlayConfig.includes('geminiApiKey'),
    'buildPublicPlayConfigSummary não deve conter nem referenciar chaves de IA'
  )
})

test('Painel web de Configurações do Impacto Play inclui a aba IA & Chave Gemini', () => {
  const pageSrc = readRepo('app/impacto-play/configuracoes/page.tsx')
  const tabSrc = readRepo('components/impacto-play/admin/AiKeySettingsTab.tsx')

  assert.ok(pageSrc.includes("id: 'ai'") && pageSrc.includes('AiKeySettingsTab'))
  assert.ok(tabSrc.includes('/api/impacto-play/config/ai'))
  assert.ok(tabSrc.includes('IMPACTO_PLAY_GEMINI_API_KEY'))
})

test('Criptografia AES-256-GCM e mascaramento da chave preservam sigilo', () => {
  const sample = 'AIzaSyTestImpactoPlayKey1234567890'
  const enc = encryptSecretString(sample)
  assert.ok(enc.startsWith('enc:v1:'), 'Chave salva deve usar prefixo enc:v1:')
  assert.ok(!enc.includes(sample), 'Chave criptografada não pode conter texto claro')
  assert.equal(decryptSecretString(enc), sample)
  assert.equal(maskSecretValue(sample), 'AIza••••7890')
})
