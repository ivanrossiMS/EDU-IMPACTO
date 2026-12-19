import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildDispatchTargets,
  buildWhatsappCommunitySendUrl,
  classifyResponsavelPhone,
  DEFAULT_WHATSAPP_COMUNIDADE_CONFIG,
  formatarMensagemComunidadeWhatsapp,
  getLocalDateRangeIsoBounds,
  validateWhatsappCommunityUrl,
} from '../lib/whatsappComunidade.ts'

test('validateWhatsappCommunityUrl validates official WhatsApp links and rejects broken URLs', () => {
  const okChat = validateWhatsappCommunityUrl('https://chat.whatsapp.com/AbCdEf123456')
  assert.equal(okChat.valid, true)
  assert.equal(okChat.isOfficialWhatsappLink, true)

  const okChannel = validateWhatsappCommunityUrl('https://whatsapp.com/channel/0029VaExample')
  assert.equal(okChannel.valid, true)
  assert.equal(okChannel.isOfficialWhatsappLink, true)

  const badSpaces = validateWhatsappCommunityUrl('https://chat.whatsapp.com/abc def')
  assert.equal(badSpaces.valid, false)

  const badEmpty = validateWhatsappCommunityUrl('   ')
  assert.equal(badEmpty.valid, false)
})

test('classifyResponsavelPhone separates mobile, possible landline, and missing', () => {
  const mobile = classifyResponsavelPhone({ telefone: '(67) 99983-9908' })
  assert.equal(mobile.status, 'valid_mobile')
  assert.equal(mobile.norm, '5567999839908')
  assert.equal(mobile.canSend, true)

  const landline = classifyResponsavelPhone({ telefone: '(67) 3321-4000' })
  assert.equal(landline.status, 'possible_landline')
  assert.equal(landline.norm, '556733214000')
  assert.equal(landline.canSend, true)

  const missing = classifyResponsavelPhone({ telefone: '' })
  assert.equal(missing.status, 'missing_or_invalid')
  assert.equal(missing.canSend, false)
})

test('buildDispatchTargets deduplicates same-segment siblings and splits multi-segment siblings', () => {
  const turmas = [
    { id: 't1', nome: '1º Ano A', dados: { segmento: 'Ensino Fundamental I' } },
    { id: 't2', nome: '2º Ano B', dados: { segmento: 'Ensino Fundamental I' } },
    { id: 't3', nome: '1ª Série EM', dados: { segmento: 'Ensino Médio' } },
  ]

  const responsaveis = [
    {
      id: 'resp-1',
      nome: 'Adair Branco',
      telefone: '(67) 99914-0041',
      alunosVinculados: [
        { id: 'a1', nome: 'Isabela Branco', turma: '1º Ano A', isPedagogico: true, isFinanceiro: true },
        { id: 'a2', nome: 'Giovana Branco', turma: '2º Ano B', isPedagogico: true, isFinanceiro: true },
      ],
    },
    {
      id: 'resp-2',
      nome: 'Cristiano Pael',
      telefone: '(67) 99212-0799',
      alunosVinculados: [
        { id: 'a3', nome: 'Ana Beatriz', turma: '1º Ano A', isFinanceiro: true, isPedagogico: false },
        { id: 'a4', nome: 'Pedro Pael', turma: '1ª Série EM', isFinanceiro: true, isPedagogico: false },
      ],
    },
  ]

  // Modo 1 link para todos -> 1 item por responsável
  const unicoItems = buildDispatchTargets({
    responsaveis,
    turmas,
    config: {
      ...DEFAULT_WHATSAPP_COMUNIDADE_CONFIG,
      modoLink: 'unico',
      linkGlobal: 'https://chat.whatsapp.com/Geral123',
    },
    enviosMap: {},
  })
  assert.equal(unicoItems.length, 2)
  assert.equal(unicoItems[0].alunosResumo.length, 2)

  // Modo por segmento -> resp-1 (mesmo segmento) tem 1 item; resp-2 (2 segmentos distintos) tem 2 itens
  const segItems = buildDispatchTargets({
    responsaveis,
    turmas,
    config: {
      ...DEFAULT_WHATSAPP_COMUNIDADE_CONFIG,
      modoLink: 'por_segmento',
      linkGlobal: 'https://chat.whatsapp.com/Geral123',
      linksPorSegmento: {
        'Ensino Fundamental I': { link: 'https://chat.whatsapp.com/EF1', nomeComunidade: 'Comunidade EF1' },
        'Ensino Médio': { link: 'https://chat.whatsapp.com/EM', nomeComunidade: 'Comunidade EM' },
      },
    },
    enviosMap: {},
  })
  assert.equal(segItems.length, 3)
  assert.equal(segItems.filter((i) => i.responsavelId === 'resp-1').length, 1)
  assert.equal(segItems.filter((i) => i.responsavelId === 'resp-2').length, 2)
})

test('formatarMensagemComunidadeWhatsapp & buildWhatsappCommunitySendUrl format cleanly', () => {
  const msg = formatarMensagemComunidadeWhatsapp(undefined, {
    responsavel: 'Adair Gonçalves Branco',
    alunos: ['Isabela Branco', 'Giovana Branco'],
    turmas: ['1º Ano A', '2º Ano B'],
    segmento: 'Ensino Fundamental I',
    nomeComunidade: 'Comunidade EF1',
    linkComunidade: 'https://chat.whatsapp.com/EF1',
    escola: 'Colégio Impacto',
  })

  assert.ok(msg.includes('Olá, Adair!'))
  assert.ok(msg.includes('Isabela Branco e Giovana Branco'))
  assert.ok(msg.includes('https://chat.whatsapp.com/EF1'))

  const webUrl = buildWhatsappCommunitySendUrl('67999140041', msg, 'web')
  assert.ok(webUrl.startsWith('https://api.whatsapp.com/send/?phone=5567999140041&text='))

  const appUrl = buildWhatsappCommunitySendUrl('67999140041', msg, 'app')
  assert.ok(appUrl.startsWith('whatsapp://send?phone=5567999140041&text='))
})

test('getLocalDateRangeIsoBounds returns valid start <= end ISO bounds', () => {
  const { startIso, endIso } = getLocalDateRangeIsoBounds('2026-12-01', '2026-12-19')
  assert.ok(startIso.endsWith('Z'))
  assert.ok(endIso.endsWith('Z'))
  assert.ok(new Date(startIso).getTime() < new Date(endIso).getTime())
})
