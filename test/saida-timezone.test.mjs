import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  SCHOOL_TIMEZONE,
  SCHOOL_UTC_OFFSET,
  normalizeCampoGrandeIso,
  formatHoraSaida,
  normalizeLiveConfirmedAt,
  buildSchoolLocalIso,
} from '../lib/saidaTimezoneUtils.ts'

test('normalizeCampoGrandeIso preserva offset explícito e adiciona -04:00 apenas quando ausente', () => {
  assert.equal(normalizeCampoGrandeIso('2026-12-02T17:45:00'), '2026-12-02T17:45:00-04:00')
  assert.equal(normalizeCampoGrandeIso('2026-12-02T21:45:00.000Z'), '2026-12-02T21:45:00.000Z')
  assert.equal(normalizeCampoGrandeIso('2026-12-02T17:45:00-04:00'), '2026-12-02T17:45:00-04:00')
  assert.equal(normalizeCampoGrandeIso('2026-12-02T18:45:00-03:00'), '2026-12-02T18:45:00-03:00')
})

test('formatHoraSaida formata corretamente em America/Campo_Grande sem deslocamento de 1h', () => {
  assert.equal(SCHOOL_TIMEZONE, 'America/Campo_Grande')
  assert.equal(SCHOOL_UTC_OFFSET, '-04:00')
  // 21:45Z = 17:45 em America/Campo_Grande (-04:00)
  assert.equal(formatHoraSaida('2026-12-02T21:45:00.000Z'), '17:45')
  // ISO sem fuso (local da escola) não pode ser tratado como UTC
  assert.equal(formatHoraSaida('2026-12-02T17:45:00'), '17:45')
  // Horário direto HH:mm
  assert.equal(formatHoraSaida('17:45'), '17:45')
  assert.equal(formatHoraSaida('7:05'), '07:05')
})

test('buildSchoolLocalIso fixa -04:00 independente do fuso horário do navegador', () => {
  const iso = buildSchoolLocalIso('2026-12-02', '17:45')
  assert.equal(iso, '2026-12-02T17:45:00-04:00')
  assert.equal(formatHoraSaida(iso), '17:45')
})

test('normalizeLiveConfirmedAt corrige relógio/fuso de cliente deslocado em 1h nas confirmações ao vivo', () => {
  const serverNowMs = new Date('2026-12-02T21:45:00.000Z').getTime() // 17:45 -04:00

  // Caso 1: PC da portaria com fuso -03:00 e relógio manual 17:45 -> envia 20:45Z (1h antes!)
  const skewedCall = normalizeLiveConfirmedAt(
    {
      status: 'confirmed',
      guardianId: 'resp-1',
      source: 'manual',
      calledAt: '2026-12-02T21:44:00.000Z',
      confirmedAt: '2026-12-02T20:45:00.000Z',
    },
    serverNowMs
  )
  assert.equal(skewedCall.confirmedAt, '2026-12-02T21:45:00.000Z')
  assert.equal(formatHoraSaida(skewedCall.confirmedAt), '17:45')

  // Caso 2: Cliente dentro de 2 min do servidor -> preserva timestamp exato do cliente
  const normalCall = normalizeLiveConfirmedAt(
    {
      status: 'confirmed',
      guardianId: 'resp-1',
      source: 'manual',
      confirmedAt: '2026-12-02T21:44:30.000Z',
    },
    serverNowMs
  )
  assert.equal(normalCall.confirmedAt, '2026-12-02T21:44:30.000Z')
  assert.equal(formatHoraSaida(normalCall.confirmedAt), '17:44')

  // Caso 3: Lançamento manual retroativo no Diário de Frequência (manual-infantil) -> preserva horário escolhido
  const manualFreq = normalizeLiveConfirmedAt(
    {
      status: 'confirmed',
      guardianId: 'manual-infantil',
      source: 'manual',
      confirmedAt: '2026-12-02T16:45:00-04:00',
    },
    serverNowMs
  )
  assert.equal(manualFreq.confirmedAt, '2026-12-02T16:45:00-04:00')
  assert.equal(formatHoraSaida(manualFreq.confirmedAt), '16:45')
})

test('rotas e telas de portaria/frequência usam America/Campo_Grande', () => {
  const files = [
    'app/(app)/portaria/page.tsx',
    'app/(app)/portaria/relatorios/page.tsx',
    'app/api/portaria/eventos/route.ts',
    'app/api/portaria/restritos-hoje/route.ts',
    'app/(app)/academico/frequencia/page.tsx',
  ]
  for (const rel of files) {
    const content = fs.readFileSync(path.join(process.cwd(), rel), 'utf8')
    assert.equal(
      content.includes('America/Sao_Paulo'),
      false,
      `${rel} não deve usar America/Sao_Paulo`
    )
  }
})
