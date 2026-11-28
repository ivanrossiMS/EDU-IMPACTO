import test from 'node:test'
import assert from 'node:assert/strict'
import 'dotenv/config'
import {
  generateReceiptValidationHash,
  verifyReceiptHashIntegrity,
  normalizePaymentDateIso,
} from '../lib/server/reciboValidation.ts'
import {
  signCobrancaReceiptToken,
  verifyCobrancaReceiptToken,
  buildCobrancaReceiptPath,
} from '../lib/server/receiptToken.ts'
import { gerarCodigoBarrasCompleto } from '../lib/banking/codigoBarras.ts'
import { gerarLinhaDigitavelFormatada } from '../lib/banking/linhaDigitavel.ts'
import {
  validateBoletoCode,
  loadAllValidationData,
  smartVerifyInput,
} from '../lib/server/adminValidationEngine.ts'

test('normalizePaymentDateIso handles ISO, BR DD/MM/YYYY, and invalid dates', () => {
  assert.equal(normalizePaymentDateIso('2026-11-26T12:00:00Z'), '2026-11-26')
  assert.equal(normalizePaymentDateIso('26/11/2026'), '2026-11-26')
  assert.equal(normalizePaymentDateIso(''), null)
  assert.equal(normalizePaymentDateIso('invalid-date'), null)
})

test('verifyReceiptHashIntegrity validates genuine receipt and rejects tampered amount', () => {
  const base = {
    id: '00000000-0000-4000-8000-000000000001',
    validation_token: '11111111-1111-4111-8111-111111111111',
    baixa_id: 'TIT-123',
    paid_amount: 850.5,
    payment_date: '2026-11-20',
  }
  const hash = generateReceiptValidationHash(base)

  const ok = verifyReceiptHashIntegrity({ ...base, validation_hash: hash })
  assert.equal(ok.valid, true)

  const tampered = verifyReceiptHashIntegrity({
    ...base,
    paid_amount: 100.0,
    validation_hash: hash,
  })
  assert.equal(tampered.valid, false)
})

test('Cobranca HMAC receipt token rejects tampered signature', () => {
  const id = 'dest-9988'
  const sig = signCobrancaReceiptToken(id)
  assert.equal(verifyCobrancaReceiptToken(id, sig), true)
  assert.equal(verifyCobrancaReceiptToken(id, sig.replace(/^./, sig[0] === 'a' ? 'b' : 'a')), false)
  assert.ok(buildCobrancaReceiptPath(id).includes(`/recibo/cobranca/${id}?sig=${sig}`))
})

test('validateBoletoCode validates genuine Itau 44-digit barcode and 47-digit linha digitavel', async () => {
  const cb = gerarCodigoBarrasCompleto({
    banco: '341',
    carteira: '109',
    nossoNumero: '12345678',
    agencia: '0123',
    conta: '45678',
    dataVencimento: '2026-12-10',
    valor: 1250.75,
  })
  const ld = gerarLinhaDigitavelFormatada(cb.codigoBarras44)

  const res47 = await validateBoletoCode(ld.linhaFormatada)
  assert.ok(res47)
  assert.equal(res47.valido, true)
  assert.equal(res47.bancoCodigo, '341')
  assert.equal(res47.valorNominal, 1250.75)
  assert.equal(res47.dataVencimento, '2026-12-10')
  assert.equal(res47.itauDetalhes?.nossoNumero, '12345678')
  assert.equal(res47.itauDetalhes?.dvNossoNumeroValido, true)

  const res44 = await validateBoletoCode(cb.codigoBarras44)
  assert.ok(res44)
  assert.equal(res44.valido, true)
  assert.equal(res44.dvGeralValido, true)

  // Tamper one digit in Campo 1
  const tamperedDigits = ld.linhaRaw.slice(0, 9) + (ld.linhaRaw[9] === '0' ? '1' : '0') + ld.linhaRaw.slice(10)
  const resTampered = await validateBoletoCode(tamperedDigits)
  assert.ok(resTampered)
  assert.equal(resTampered.valido, false)
  assert.ok(resTampered.erros.length > 0)
})

test('loadAllValidationData and smartVerifyInput work end-to-end against real DB without simulated records', async (t) => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    t.skip('Env vars not present')
    return
  }
  const startedAt = Date.now()
  const { items, stats } = await loadAllValidationData()
  const elapsedMs = Date.now() - startedAt
  assert.ok(Array.isArray(items))
  assert.ok(stats.totalRegistros > 0, 'Expected real records from DB')
  assert.ok(elapsedMs < 15000, `Expected fast loadAllValidationData, took ${elapsedMs}ms`)
  assert.equal(stats.porModulo.length, 8)
  const contratosMod = stats.porModulo.find((m) => m.modulo === 'contratos')
  assert.ok(contratosMod && contratosMod.total > 0, 'Expected real contratos loaded from DB')

  const sample = items[0]
  const verification = await smartVerifyInput(sample.protocolo)
  assert.ok(verification.matches.some((m) => m.protocolo === sample.protocolo))

  // Regression check: Agenda Digital authorization stored inside comunicados.dados.autorizacao
  const autVerification = await smartVerifyInput('IMP-AUT-7207F93A-ZEV9')
  assert.ok(
    autVerification.matches.some((m) => m.protocolo === 'IMP-AUT-7207F93A-ZEV9'),
    'Expected IMP-AUT-7207F93A-ZEV9 from Agenda Digital comunicados.dados.autorizacao to be found',
  )
  const autMatch = autVerification.matches.find((m) => m.protocolo === 'IMP-AUT-7207F93A-ZEV9')
  assert.equal(autMatch.verdict, 'autentico')
  assert.match(autMatch.pessoaNome, /Lucas Benites Braga Leite/i)

  // Verify every populated module is indexed in loadAllValidationData without errors
  for (const modName of ['contratos', 'cobrancas', 'credimpacto', 'autorizacoes', 'irpf_docs', 'provas', 'gestao_pessoas', 'recibos']) {
    const modStat = stats.porModulo.find((m) => m.modulo === modName)
    assert.ok(modStat, `Expected module stats entry for ${modName}`)
    assert.ok(modStat.total > 0, `Expected real DB records in module ${modName}, got ${modStat.total}`)
  }
})
