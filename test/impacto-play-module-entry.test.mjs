import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://mock.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'mock-service-role-key'

const ROOT = process.cwd()

const {
  resolveClientPlayFamilyContext,
  clearPlayFamilyContextOnServer,
  readClientCookie,
  GUARDIAN_CONTEXT_COOKIE,
  GUARDIAN_PLAY_COOKIE,
  MIRROR_MODE_COOKIE,
} = await import('../lib/impacto-play/guardianModeClient.ts')

test('resolveClientPlayFamilyContext trata origem=modulo como entrada de colaborador/docente mesmo com cookies residuais', () => {
  const previousDoc = globalThis.document
  globalThis.document = {
    cookie: `${GUARDIAN_CONTEXT_COOKIE}=aluno-99; ${GUARDIAN_PLAY_COOKIE}=aluno-99; ${MIRROR_MODE_COOKIE}=student`,
  }

  try {
    const dualRoleStaff = {
      perfil: 'Diretor Geral',
      cargo: 'Diretor Geral',
      responsavel_id: 'resp-1',
      hasDualRole: true,
    }
    const params = new URLSearchParams('origem=modulo')
    const ctx = resolveClientPlayFamilyContext(dualRoleStaff, params)

    assert.equal(ctx.isFamily, false)
    assert.equal(ctx.isStaff, true)
    assert.equal(ctx.isExplicitModuleEntry, true)
    assert.equal(ctx.isMirror, false)
    assert.equal(ctx.activeAlunoId, '')
  } finally {
    globalThis.document = previousDoc
  }
})

test('resolveClientPlayFamilyContext mantém família como família mesmo se origem=modulo estiver na URL', () => {
  const parentUser = {
    perfil: 'Família',
    cargo: 'Responsável',
    responsavel_id: 'resp-1',
  }
  const params = new URLSearchParams('origem=modulo&alunoId=aluno-42')
  const ctx = resolveClientPlayFamilyContext(parentUser, params)

  assert.equal(ctx.isFamily, true)
  assert.equal(ctx.isResponsible, true)
  assert.equal(ctx.activeAlunoId, 'aluno-42')
})

test('clearPlayFamilyContextOnServer limpa cookies locais imediatamente e usa AbortSignal sem travar em falha de rede', async () => {
  let capturedSignal = null
  const previousFetch = globalThis.fetch
  const previousWindow = globalThis.window
  const previousDoc = globalThis.document

  const cookieJar = new Map([
    [GUARDIAN_CONTEXT_COOKIE, 'aluno-1'],
    [GUARDIAN_PLAY_COOKIE, 'aluno-1'],
  ])
  globalThis.document = {
    get cookie() {
      return Array.from(cookieJar.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join('; ')
    },
    set cookie(raw) {
      const firstPart = String(raw).split(';')[0]
      const eqIdx = firstPart.indexOf('=')
      if (eqIdx === -1) return
      const name = firstPart.slice(0, eqIdx).trim()
      const val = firstPart.slice(eqIdx + 1).trim()
      if (!val || raw.includes('max-age=0')) {
        cookieJar.delete(name)
      } else {
        cookieJar.set(name, val)
      }
    },
  }
  globalThis.window = {
    location: { origin: 'https://impacto-edu.net', protocol: 'https:', pathname: '/impacto-play' },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    addEventListener: () => {},
    dispatchEvent: () => true,
  }
  globalThis.fetch = async (_url, init) => {
    capturedSignal = init?.signal || null
    throw new Error('Simulated network hang/failure')
  }

  try {
    await clearPlayFamilyContextOnServer()
    assert.equal(cookieJar.has(GUARDIAN_CONTEXT_COOKIE), false)
    assert.equal(cookieJar.has(GUARDIAN_PLAY_COOKIE), false)
    assert.ok(capturedSignal, 'clearPlayFamilyContextOnServer deve anexar AbortSignal de timeout')
  } finally {
    globalThis.fetch = previousFetch
    globalThis.window = previousWindow
    globalThis.document = previousDoc
  }
})

test('layout e clientes do Impacto Play não bloqueiam a tela em isModuleEntry nem dependem de router.replace para sair do spinner', () => {
  const layoutSrc = fs.readFileSync(path.join(ROOT, 'app/impacto-play/layout.tsx'), 'utf8')
  const hubSrc = fs.readFileSync(path.join(ROOT, 'app/impacto-play/page.tsx'), 'utf8')
  const sidebarSrc = fs.readFileSync(path.join(ROOT, 'components/impacto-play/SidebarImpactoPlay.tsx'), 'utf8')

  assert.equal(layoutSrc.includes('if (!hydrated || isModuleEntry || clearingModuleContext)'), false)
  assert.equal(layoutSrc.includes('window.history.replaceState'), true)
  assert.equal(layoutSrc.includes('useLayoutEffect'), true)
  assert.equal(hubSrc.includes("origem=modulo"), true)
  assert.equal(sidebarSrc.includes("origem=modulo"), true)
})

test('readClientCookie ignora valores sentinela (off, false, null, undefined, 0)', () => {
  const previousDoc = globalThis.document
  globalThis.document = {
    cookie: `${GUARDIAN_CONTEXT_COOKIE}=off; ${MIRROR_MODE_COOKIE}=null; ${GUARDIAN_PLAY_COOKIE}=aluno-123`,
  }
  try {
    assert.equal(readClientCookie(GUARDIAN_CONTEXT_COOKIE), '')
    assert.equal(readClientCookie(MIRROR_MODE_COOKIE), '')
    assert.equal(readClientCookie(GUARDIAN_PLAY_COOKIE), 'aluno-123')
  } finally {
    globalThis.document = previousDoc
  }
})
