import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  buildFormAttachmentDownloadUrl,
  canPreviewInline,
  extractAttachmentsFromAnswers,
  formatBytes,
  getFieldFileConstraints,
  normalizeFileAttachments,
  validateFileAgainstFieldConfig,
} from '../lib/gestao-pessoas/formFileUtils'
import {
  FORM_CATEGORIES,
  FORM_TEMPLATE_BLUEPRINTS,
} from '../lib/gestao-pessoas/formulariosTypes'
import {
  signFormFileToken,
  verifyFormFileToken,
} from '../lib/server/gpFormSecurity'

const RECRUITMENT_FIELD = {
  id: 'cand-curriculo',
  type: 'upload_arquivo',
  title: 'Currículo Atualizado',
  required: true,
  fileConfig: {
    preset: 'curriculo',
    maxFiles: 1,
    maxSizeMB: 10,
  },
}

test('validateFileAgainstFieldConfig aceita PDF/DOC/DOCX para currículo mesmo sem MIME do navegador mobile', () => {
  const pdfOk = validateFileAgainstFieldConfig(
    { name: 'Curriculo_Maria_Silva.pdf', size: 1_240_000, type: '' },
    RECRUITMENT_FIELD
  )
  assert.equal(pdfOk.valid, true)
  assert.equal(pdfOk.resolvedMime, 'application/pdf')

  const docxOk = validateFileAgainstFieldConfig(
    { name: 'cv_joao.docx', size: 512_000, type: 'application/octet-stream' },
    RECRUITMENT_FIELD
  )
  assert.equal(docxOk.valid, true)
})

test('validateFileAgainstFieldConfig bloqueia extensões perigosas, HTML/SVG, arquivos vazios e acima do limite', () => {
  const exeRes = validateFileAgainstFieldConfig(
    { name: 'curriculo.exe', size: 1024, type: 'application/octet-stream' },
    RECRUITMENT_FIELD
  )
  assert.equal(exeRes.valid, false)

  const svgRes = validateFileAgainstFieldConfig(
    { name: 'payload.svg', size: 1024, type: 'image/svg+xml' },
    { id: 'img', type: 'upload_arquivo', title: 'Foto', required: true, fileConfig: { preset: 'imagens', maxFiles: 1, maxSizeMB: 5 } }
  )
  assert.equal(svgRes.valid, false)

  const htmlRes = validateFileAgainstFieldConfig(
    { name: 'pagina.html', size: 512, type: 'text/html' },
    { id: 'any', type: 'upload_arquivo', title: 'Anexo', required: true, fileConfig: { preset: 'todos_seguros', maxFiles: 1, maxSizeMB: 10 } }
  )
  assert.equal(htmlRes.valid, false)

  const emptyRes = validateFileAgainstFieldConfig(
    { name: 'vazio.pdf', size: 0, type: 'application/pdf' },
    RECRUITMENT_FIELD
  )
  assert.equal(emptyRes.valid, false)

  const tooBigRes = validateFileAgainstFieldConfig(
    { name: 'gigante.pdf', size: 11 * 1024 * 1024, type: 'application/pdf' },
    RECRUITMENT_FIELD
  )
  assert.equal(tooBigRes.valid, false)

  const wrongTypeForCv = validateFileAgainstFieldConfig(
    { name: 'script.zip', size: 1024, type: 'application/zip' },
    RECRUITMENT_FIELD
  )
  assert.equal(wrongTypeForCv.valid, false)
})

test('signFormFileToken e verifyFormFileToken validam vínculo estrito com formId e storagePath', () => {
  const formId = 'form-recrutamento-1'
  const storagePath = 'formularios-respostas/form-recrutamento-1/cand-curriculo/170000_abc_cv.pdf'
  const token = signFormFileToken(formId, storagePath)

  assert.equal(verifyFormFileToken(token, formId, storagePath), true)
  assert.equal(verifyFormFileToken(token, 'outro-form', storagePath), false)
  assert.equal(verifyFormFileToken(token, formId, 'formularios-respostas/form-recrutamento-1/outro.pdf'), false)
  assert.equal(verifyFormFileToken('0.abcdef', formId, storagePath), false)
})

test('normalizeFileAttachments, extractAttachmentsFromAnswers e buildFormAttachmentDownloadUrl funcionam de ponta a ponta', () => {
  const normalized = normalizeFileAttachments([
    {
      id: 'att-1',
      name: 'Curriculo Ana.pdf',
      size: 204800,
      type: 'application/pdf',
      bucket: 'documentos',
      path: 'formularios-respostas/form-1/f-cv/123_Curriculo_Ana.pdf',
      uploadedAt: '2026-11-30T10:00:00.000Z',
    },
    { name: '', path: '' }, // deve ignorar entradas inválidas
  ])

  assert.equal(normalized.length, 1)
  assert.equal(canPreviewInline(normalized[0]), true)
  assert.equal(formatBytes(normalized[0].size), '200 KB')

  const extracted = extractAttachmentsFromAnswers(
    { 'f-nome': 'Ana', 'f-cv': normalized },
    [{ id: 'f-cv', type: 'upload_arquivo', title: 'Currículo', required: true }]
  )
  assert.equal(extracted.length, 1)
  assert.equal(extracted[0].fieldTitle, 'Currículo')

  const url = buildFormAttachmentDownloadUrl('form-1', normalized[0], {
    disposition: 'inline',
    responseId: 'resp-99',
  })
  assert.ok(url.includes('/api/gestao-pessoas/formularios/form-1/arquivos?'))
  assert.ok(url.includes('disposition=inline'))
  assert.ok(url.includes('responseId=resp-99'))
})

test('Blueprint de Recrutamento & Banco de Talentos está configurado para acesso público externo e upload de currículo', () => {
  assert.ok(FORM_CATEGORIES.includes('Recrutamento & Seleção'))
  const tpl = FORM_TEMPLATE_BLUEPRINTS.find(b => b.id === 'tpl-recrutamento-curriculo')
  assert.ok(tpl, 'Blueprint tpl-recrutamento-curriculo deve existir')
  assert.equal(tpl.form.settings.publicLink, true)
  assert.equal(tpl.form.settings.requireLogin, false)
  assert.equal(tpl.form.status, 'ativo')

  const allFields = tpl.form.sections.flatMap(s => s.fields)
  const uploadFields = allFields.filter(f => f.type === 'upload_arquivo')
  assert.ok(uploadFields.length >= 1)
  const constraints = getFieldFileConstraints(uploadFields[0])
  assert.equal(constraints.preset.id, 'curriculo')
  assert.equal(constraints.maxFiles, 1)
})

test('Auditoria de segurança: rota de arquivos e limpeza de órfãos protegem anexos de formulários', () => {
  const apiRoute = fs.readFileSync(
    path.join(process.cwd(), 'app/api/gestao-pessoas/formularios/[id]/arquivos/route.ts'),
    'utf8'
  )
  assert.ok(apiRoute.includes('isHrOrAdminUser'), 'GET deve restringir acesso amplo a Admin/RH')
  assert.ok(apiRoute.includes("X-Content-Type-Options': 'nosniff'"), 'GET deve enviar nosniff')
  assert.ok(apiRoute.includes('createSignedUploadUrl'), 'POST deve suportar upload direto assinado')

  const cleaner = fs.readFileSync(
    path.join(process.cwd(), 'lib/server/orphanStorageCleaner.ts'),
    'utf8'
  )
  assert.ok(cleaner.includes('gp_form_respostas_%'), 'orphanStorageCleaner deve proteger anexos de respostas de formulários')
})
