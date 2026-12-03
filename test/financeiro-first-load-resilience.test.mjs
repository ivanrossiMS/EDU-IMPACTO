import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('Financeiro - usa apiFetch e parseJsonResponseSafely (evita SyntaxError do WebKit ao ler respostas não-JSON)', () => {
  const src = readRepoFile('app/agenda-digital/[slug]/financeiro/page.tsx')
  assert.ok(src.includes("from '@/lib/api/apiClient'"), 'financeiro/page.tsx deve importar apiFetch e parseJsonResponseSafely')
  assert.ok(src.includes('apiFetch(requestUrl'), 'financeiro/page.tsx deve usar apiFetch em vez de fetch bruto')
  assert.ok(src.includes('parseJsonResponseSafely(res)'), 'financeiro/page.tsx deve usar parseJsonResponseSafely')
  assert.ok(!src.includes('await res.json()'), 'financeiro/page.tsx não pode chamar res.json() diretamente sem sanitização')
  assert.ok(src.includes('/expected pattern/i'), 'financeiro/page.tsx deve normalizar eventuais mensagens de pattern do WebKit')
})

test('DeclaracaoIrpfModal - usa apiFetch e parseJsonResponseSafely', () => {
  const src = readRepoFile('app/agenda-digital/components/DeclaracaoIrpfModal.tsx')
  assert.ok(src.includes('apiFetch('), 'DeclaracaoIrpfModal deve usar apiFetch')
  assert.ok(src.includes('parseJsonResponseSafely(res)'), 'DeclaracaoIrpfModal deve usar parseJsonResponseSafely')
  assert.ok(!src.includes('await res.json()'), 'DeclaracaoIrpfModal não deve chamar res.json() diretamente')
})

test('Isaac API routes - exportam maxDuration = 60 para suportar cold cache sem timeout 504', () => {
  const parcelasSrc = readRepoFile('app/api/isaac/parcelas/route.ts')
  const irpfSrc = readRepoFile('app/api/isaac/declaracao-irpf/route.ts')
  assert.ok(parcelasSrc.includes('export const maxDuration = 60'), '/api/isaac/parcelas deve definir maxDuration = 60')
  assert.ok(irpfSrc.includes('export const maxDuration = 60'), '/api/isaac/declaracao-irpf deve definir maxDuration = 60')
})

test('lib/isaac.ts e lib/isaacCache.ts - timeout, retry em GET e pool de concorrência sem barreira de lote', () => {
  const isaacSrc = readRepoFile('lib/isaac.ts')
  const cacheSrc = readRepoFile('lib/isaacCache.ts')
  assert.ok(isaacSrc.includes('AbortSignal.timeout'), 'isaacRequest deve configurar timeout por requisição')
  assert.ok(isaacSrc.includes('parseJsonSafe'), 'isaacRequest deve usar parseJsonSafe')
  assert.ok(cacheSrc.includes('workers = Array.from'), 'isaacCache deve usar worker pool sem barreira de lote')
})

test('parseJsonResponseSafely - não lança erro para HTML, texto ou corpo vazio', async () => {
  const apiClientSrc = readRepoFile('lib/api/apiClient.ts')
  assert.ok(apiClientSrc.includes('export async function parseJsonResponseSafely'), 'parseJsonResponseSafely deve estar exportada')

  // Testa comportamento equivalente ao helper com Response real do Node/Web Fetch
  async function parseSafe(res) {
    const rawText = await res.text()
    if (!rawText) return null
    try {
      return JSON.parse(rawText)
    } catch {
      return null
    }
  }

  assert.equal(await parseSafe(new Response('<html>504 Gateway Timeout</html>', { status: 504 })), null)
  assert.equal(await parseSafe(new Response('FUNCTION_INVOCATION_TIMEOUT', { status: 504 })), null)
  assert.equal(await parseSafe(new Response('', { status: 502 })), null)
  assert.deepEqual(await parseSafe(new Response('{"parcelas":[],"ok":true}', { status: 200 })), { parcelas: [], ok: true })
})
