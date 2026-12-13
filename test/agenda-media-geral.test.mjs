import test from 'node:test'
import assert from 'node:assert/strict'
import {
  resolveMediaExibicao,
  resolveMediaBimestreAgenda,
} from '../lib/notasEngine.ts'

test('Agenda Digital - Exibição direta da MédGeral (sem recalcular)', async (t) => {
  await t.test('1. Prioriza MédGeral (mediaG) sobre MedFinal (mediaF) quando ambas estão presentes (caso Física 4º Bim)', () => {
    const fisica = {
      avm: '7,50',
      avb: '3,00',
      simulado: '5,00',
      pntBonu: 'Hum',
      mediaF: '6,00',
      rec: '7,00',
      mediaG: '7,00',
    }
    const res = resolveMediaBimestreAgenda(fisica)
    assert.equal(res.display, '7,00')
    assert.equal(res.num, 7.0)
    assert.equal(resolveMediaExibicao(fisica.mediaG, fisica.mediaF), '7,00')
  })

  await t.test('2. Preserva o texto numérico exato da MédGeral sem arredondar nem recalcular', () => {
    const geografia = {
      mediaF: '6,50',
      rec: '---',
      mediaG: '6,50',
    }
    const res = resolveMediaBimestreAgenda(geografia)
    assert.equal(res.display, '6,50')
    assert.equal(res.num, 6.5)
  })

  await t.test('3. Faz fallback para MedFinal (mediaF) quando MédGeral estiver ausente ou como "---"', () => {
    const legado = {
      mediaF: '8,00',
      mediaG: '---',
    }
    const res = resolveMediaBimestreAgenda(legado)
    assert.equal(res.display, '8,00')
    assert.equal(res.num, 8.0)
  })

  await t.test('4. Retorna "Pendente" e 0 quando MédGeral e MedFinal estiverem pendentes', () => {
    const pendente = {
      mediaF: '---',
      mediaG: '---',
    }
    const res = resolveMediaBimestreAgenda(pendente)
    assert.equal(res.display, 'Pendente')
    assert.equal(res.num, 0)
  })
})
