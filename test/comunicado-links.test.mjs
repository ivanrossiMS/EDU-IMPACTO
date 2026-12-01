import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  formatComunicadoHtml,
  normalizeComunicadoHref,
  openComunicadoExternalUrl,
  handleComunicadoContentClick,
} from '../lib/utils/comunicadoLinks.ts'

const ROOT = process.cwd()

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('normalizeComunicadoHref normaliza URLs válidas e bloqueia esquemas perigosos', () => {
  assert.equal(
    normalizeComunicadoHref('https://drive.google.com/drive/folders/123?usp=sharing'),
    'https://drive.google.com/drive/folders/123?usp=sharing'
  )
  assert.equal(normalizeComunicadoHref('www.google.com/docs'), 'https://www.google.com/docs')
  assert.equal(normalizeComunicadoHref('drive.google.com/file/d/abc'), 'https://drive.google.com/file/d/abc')
  assert.equal(normalizeComunicadoHref('mailto:contato@escola.com.br'), 'mailto:contato@escola.com.br')
  assert.equal(normalizeComunicadoHref('javascript:alert(1)'), null)
  assert.equal(normalizeComunicadoHref('  JaVaScRiPt:alert(1)'), null)
  assert.equal(normalizeComunicadoHref('data:text/html,<script>alert(1)</script>'), null)
  assert.equal(normalizeComunicadoHref(''), null)
})

test('formatComunicadoHtml preserva HTML e aplica azul, negrito e target=_blank em links existentes', () => {
  const raw = '<div>Acessem o link:</div><div><a href="https://drive.google.com/drive/folders/1O8wn6z">https://drive.google.com/drive/folders/1O8wn6z</a></div>'
  const { html, hasHtmlTags } = formatComunicadoHtml(raw)

  assert.equal(hasHtmlTags, true)
  assert.match(html, /target="_blank"/)
  assert.match(html, /rel="noopener noreferrer"/)
  assert.match(html, /color:\s*#2563eb/i)
  assert.match(html, /font-weight:\s*700/i)
  assert.match(html, /href="https:\/\/drive\.google\.com\/drive\/folders\/1O8wn6z"/)
})

test('formatComunicadoHtml converte URLs soltas em links externos clicáveis azuis e em negrito', () => {
  const plain = 'Senhores pais,\n\nAcesse (https://drive.google.com/drive/folders/1O8wn6z?usp=sharing) ou www.impacto-edu.net.'
  const { html, hasHtmlTags } = formatComunicadoHtml(plain)

  assert.equal(hasHtmlTags, false)
  assert.match(html, /<a[^>]*href="https:\/\/drive\.google\.com\/drive\/folders\/1O8wn6z\?usp=sharing"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/)
  assert.match(html, /<a[^>]*href="https:\/\/www\.impacto-edu\.net"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/)
  assert.match(html, /color:\s*#2563eb/i)
  assert.match(html, /font-weight:\s*700/i)
  assert.ok(html.includes(')<br/>') === false && html.includes(') ou '))
})

test('openComunicadoExternalUrl abre via _system no Capacitor e target=_blank na Web', () => {
  const originalWindow = globalThis.window
  const originalDocument = globalThis.document

  try {
    const openCalls = []
    globalThis.window = {
      Capacitor: { isNativePlatform: () => true },
      open: (url, target, features) => {
        openCalls.push({ url, target, features })
        return {}
      },
    }
    openComunicadoExternalUrl('https://drive.google.com/test')
    assert.deepEqual(openCalls, [{ url: 'https://drive.google.com/test', target: '_system', features: undefined }])

    const createdAnchors = []
    globalThis.window = {}
    globalThis.document = {
      createElement: () => {
        const el = {
          clicked: false,
          click() {
            this.clicked = true
          },
        }
        createdAnchors.push(el)
        return el
      },
      body: {
        appendChild: () => {},
        removeChild: () => {},
      },
    }
    openComunicadoExternalUrl('https://drive.google.com/web-test')
    assert.equal(createdAnchors.length, 1)
    assert.equal(createdAnchors[0].href, 'https://drive.google.com/web-test')
    assert.equal(createdAnchors[0].target, '_blank')
    assert.equal(createdAnchors[0].rel, 'noopener noreferrer')
    assert.equal(createdAnchors[0].clicked, true)
  } finally {
    globalThis.window = originalWindow
    globalThis.document = originalDocument
  }
})

test('handleComunicadoContentClick intercepta clique no Capacitor e impede propagação', () => {
  const originalWindow = globalThis.window
  try {
    const openCalls = []
    globalThis.window = {
      Capacitor: { isNativePlatform: () => true },
      open: (url, target) => {
        openCalls.push({ url, target })
        return {}
      },
    }

    let prevented = false
    let stopped = false
    const fakeAnchor = {
      getAttribute: (name) => (name === 'href' ? 'https://drive.google.com/doc' : null),
    }
    handleComunicadoContentClick({
      target: { closest: (sel) => (sel === 'a' ? fakeAnchor : null) },
      preventDefault: () => { prevented = true },
      stopPropagation: () => { stopped = true },
    })

    assert.equal(prevented, true)
    assert.equal(stopped, true)
    assert.deepEqual(openCalls, [{ url: 'https://drive.google.com/doc', target: '_system' }])
  } finally {
    globalThis.window = originalWindow
  }
})

test('Componentes de comunicados aplicam formatação azul/negrito e abertura externa', () => {
  const viewModal = readRepoFile('components/agenda/ComunicadoViewModal.tsx')
  assert.ok(viewModal.includes('formatComunicadoHtml'))
  assert.ok(viewModal.includes('handleComunicadoContentClick'))
  assert.ok(viewModal.includes('.comunicado-conteudo-body a'))
  assert.ok(viewModal.includes('color: #2563eb !important'))
  assert.ok(viewModal.includes('font-weight: 700 !important'))

  const novoModal = readRepoFile('app/agenda-digital/components/agenda/NovoComunicadoModal.tsx')
  assert.ok(novoModal.includes('normalizeComunicadoHref'))
  assert.ok(novoModal.includes('.ad-nc-editor a'))

  const adminPage = readRepoFile('app/agenda-digital/admin/comunicados/page.tsx')
  assert.ok(adminPage.includes('formatComunicadoHtml'))
  assert.ok(adminPage.includes('handleComunicadoContentClick'))
})
