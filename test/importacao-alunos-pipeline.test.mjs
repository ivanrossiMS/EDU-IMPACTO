import test from 'node:test'
import assert from 'node:assert/strict'
import { autoMapHeaders } from '../lib/importacao/autoMapper.ts'
import { validateRows, validateSingleRowData, matchKnownTurma } from '../lib/importacao/validator.ts'
import {
  ALL_WEEKDAYS,
  SCHOOL_WEEKDAYS,
  cleanIdString,
  normalizeParentesco,
  formatParentescoLabel,
  parsePortugueseBoolean,
  parseStudentStatus,
  parseBrazilianDate,
  resolveRetiradaConfig,
} from '../lib/importacao/normalizers.ts'
import { SYSTEM_FIELDS } from '../lib/importacao/systemFields.ts'
import {
  isStudentEligibleForSaudacao,
  cleanSaudacaoStudentId,
  formatResponsaveisLabel,
  applySaudacaoTemplateVars,
  extractAlunosIdsWithSaudacaoFromRows,
} from '../lib/importacao/saudacaoUtils.ts'
import { resolveSystemSchoolYears } from '../lib/schoolYearUtils.ts'

test('SystemFields: não possui campos excluídos nem separação pai/mãe duplicada', () => {
  const values = new Set(SYSTEM_FIELDS.map(f => f.value))

  // Campos excluídos explicitamente pelo usuário
  for (const excluded of [
    'aluno_cpf', 'aluno_rg', 'aluno_sexo', 'aluno_unidade',
    'aluno_cep', 'aluno_endereco', 'aluno_numero', 'aluno_complemento', 'aluno_bairro', 'aluno_cidade', 'aluno_uf',
    'resp_cpf', 'resp_rg', 'resp_profissao', 'resp_data_nasc',
    'resp1_codigo', 'resp1_nome', 'resp2_codigo', 'resp2_nome',
  ]) {
    assert.equal(values.has(excluded), false, `Campo ${excluded} não deveria estar em SYSTEM_FIELDS`)
  }

  // Campos genéricos de responsável presentes
  for (const requiredResp of [
    'resp_codigo', 'resp_nome', 'resp_parentesco', 'resp_telefone',
    'resp_email', 'resp_rfid', 'resp_financeiro', 'resp_pedagogico', 'resp_retirar',
  ]) {
    assert.equal(values.has(requiredResp), true, `Campo ${requiredResp} deveria estar em SYSTEM_FIELDS`)
  }
})

test('AutoMapper: mapeia corretamente modelo oficial simplificado (22 colunas)', () => {
  const templateHeaders = [
    'MATRICULA',
    'NOME COMPLETO ALUNO',
    'DATA NASCIMENTO',
    'TELEFONE ALUNO',
    'EMAIL ALUNO',
    'TURMA',
    'SERIE',
    'SEGMENTO',
    'TURNO',
    'ANO LETIVO',
    'ALUNO ATIVO (Sim/Não)',
    'PODE SAIR SOZINHO (Sim/Não)',
    'INTEGRAL/INTERMEDIÁRIO (Sim/Não)',
    'ID RESPONSAVEL',
    'NOME RESPONSAVEL',
    'PARENTESCO',
    'TELEFONE RESPONSAVEL',
    'EMAIL RESPONSAVEL',
    'RFID RESPONSAVEL',
    'RESPONSAVEL FINANCEIRO (Sim/Não)',
    'RESPONSAVEL PEDAGOGICO (Sim/Não)',
    'AUTORIZADO RETIRAR (Sim/Não)',
  ]

  const { mapping, missingRequired, unmappedHeaders } = autoMapHeaders(templateHeaders)

  assert.equal(missingRequired.length, 0)
  assert.deepEqual(unmappedHeaders, [])
  assert.equal(mapping['MATRICULA'], 'aluno_codigo')
  assert.equal(mapping['NOME COMPLETO ALUNO'], 'aluno_nome')
  assert.equal(mapping['ID RESPONSAVEL'], 'resp_codigo')
  assert.equal(mapping['NOME RESPONSAVEL'], 'resp_nome')
  assert.equal(mapping['PARENTESCO'], 'resp_parentesco')
  assert.equal(mapping['RESPONSAVEL FINANCEIRO (Sim/Não)'], 'resp_financeiro')
  assert.equal(mapping['RESPONSAVEL PEDAGOGICO (Sim/Não)'], 'resp_pedagogico')
  assert.equal(mapping['AUTORIZADO RETIRAR (Sim/Não)'], 'resp_retirar')
})

test('AutoMapper: mapeia variações difíceis sem confundir ID / Parentesco com Nome', () => {
  const trickyHeaders = [
    'ID do Aluno',
    'Aluno',
    'ID do Responsável',
    'Nome do Responsável',
    'Parentesco',
    'Telefone Resp.',
    'E-mail Resp.',
  ]

  const { mapping } = autoMapHeaders(trickyHeaders)
  assert.equal(mapping['ID do Aluno'], 'aluno_codigo')
  assert.equal(mapping['Aluno'], 'aluno_nome')
  assert.equal(mapping['ID do Responsável'], 'resp_codigo')
  assert.equal(mapping['Nome do Responsável'], 'resp_nome')
  assert.equal(mapping['Parentesco'], 'resp_parentesco')
  assert.equal(mapping['Telefone Resp.'], 'resp_telefone')
  assert.equal(mapping['E-mail Resp.'], 'resp_email')
})

test('Normalizers: IDs, parentesco canônico, booleanos PT-BR, status e datas', () => {
  assert.equal(cleanIdString(217001), '217001')
  assert.equal(cleanIdString(' 5462.0\u00A0'), '5462')
  assert.equal(cleanIdString('N/A'), '')

  assert.equal(normalizeParentesco('Mãe'), 'mae')
  assert.equal(normalizeParentesco('Pai'), 'pai')
  assert.equal(normalizeParentesco('Responsável Legal'), 'responsavel_legal')
  assert.equal(normalizeParentesco('Avó'), 'avo')
  assert.equal(normalizeParentesco('Tio(a)'), 'tio')
  assert.equal(normalizeParentesco('Irmão/Irmã'), 'irmao')
  assert.equal(normalizeParentesco('Padrasto'), 'padrasto')
  assert.equal(normalizeParentesco('Madrasta'), 'madrasta')
  assert.equal(normalizeParentesco('', ''), '')
  assert.equal(formatParentescoLabel('mae'), 'Mãe')
  assert.equal(formatParentescoLabel('pai'), 'Pai')

  assert.equal(parsePortugueseBoolean('Sim'), true)
  assert.equal(parsePortugueseBoolean('Não'), false)
  assert.equal(parsePortugueseBoolean('nao'), false)
  assert.equal(parsePortugueseBoolean(''), undefined)

  assert.equal(parseStudentStatus('Ativo'), 'matriculado')
  assert.equal(parseStudentStatus('Transferido'), 'inativo')
  assert.equal(parseBrazilianDate('27/01/2012').iso, '2012-01-27')
  assert.equal(parseBrazilianDate(40935).iso, '2012-01-27')
  assert.equal(parseBrazilianDate('30/02/2015').valid, false)
})

test('Validator: planilha sem cabeçalho de 5 colunas com responsável genérico + definição posterior', () => {
  const knownTurmas = [
    { id: '8805', codigo: '8805', nome: '5º ANO A', serie: '5º ANO', ano: 2026 },
  ]
  assert.equal(matchKnownTurma('8805', knownTurmas)?.id, '8805')

  const headers = ['Coluna 1', 'Coluna 2', 'Coluna 3', 'Coluna 4', 'Coluna 5']
  const mapping = {
    'Coluna 1': 'aluno_codigo',
    'Coluna 2': 'aluno_nome',
    'Coluna 3': 'resp_codigo',
    'Coluna 4': 'resp_nome',
    'Coluna 5': 'resp_financeiro',
  }

  const rows = [
    [5462, 'Murillo Eberhardt de Lima', 217001, 'Julio Cesar Alves de Lima', 'sim'],
    [5443, 'Enzo Martins Batista', 216955, 'Yslayla Caroline Martins Oliva Caldas', 'sim'],
  ]

  const res = validateRows(rows, headers, mapping, knownTurmas, false)
  assert.equal(res.results.length, 2)
  assert.equal(res.totalReady, 2)
  assert.equal(res.results[0].rowIndex, 1)
  assert.equal(res.results[0].data.aluno_codigo, '5462')
  assert.equal(res.results[0].data.resp_codigo, '217001')
  assert.equal(res.results[0].data.resp_nome, 'Julio Cesar Alves de Lima')
  assert.equal(res.results[0].data.resp_financeiro, true)
  // Parentesco não é forçado antes do usuário escolher
  assert.equal(res.results[0].data.resp_parentesco, undefined)

  // Usuário define parentesco posteriormente no Data Studio
  const edited = validateSingleRowData(
    res.results[0].rowIndex,
    { ...res.results[0].data, resp_parentesco: 'pai', resp_pedagogico: true },
    res.results[0].originalRow,
    knownTurmas
  )
  assert.equal(edited.result.data.resp_parentesco, 'pai')
  assert.equal(edited.result.data.resp_financeiro, true)
  assert.equal(edited.result.data.resp_pedagogico, true)
})

test('Retirada: Sim autoriza Seg–Sex (5 dias); Não proíbe todos os dias', () => {
  const sim = resolveRetiradaConfig(true, false)
  assert.deepEqual(sim, {
    proibido: false,
    dias_acesso: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
    autorizacao_retirada: true,
  })
  assert.equal(sim.dias_acesso.length, SCHOOL_WEEKDAYS.length)
  assert.equal(ALL_WEEKDAYS.length, 7)

  const nao = resolveRetiradaConfig(false, false)
  assert.deepEqual(nao, {
    proibido: true,
    dias_acesso: [],
    autorizacao_retirada: false,
  })

  const novoSemParam = resolveRetiradaConfig(undefined, true)
  assert.deepEqual(novoSemParam, {
    proibido: false,
    dias_acesso: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
    autorizacao_retirada: true,
  })

  const existenteSemParam = resolveRetiradaConfig(undefined, false, {
    proibido: false,
    dias_acesso: ['Seg', 'Qua', 'Sex'],
  })
  assert.equal(existenteSemParam, null)

  const existenteSemDias = resolveRetiradaConfig(undefined, false, {
    proibido: false,
    dias_acesso: [],
  })
  assert.deepEqual(existenteSemDias, {
    proibido: false,
    dias_acesso: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
    autorizacao_retirada: true,
  })
})

test('SaudacaoUtils: formatação de responsáveis, variáveis, elegibilidade e extração sem duplicidade', () => {
  assert.equal(formatResponsaveisLabel([]), 'Família')
  assert.equal(formatResponsaveisLabel(['Maria Helena']), 'Maria Helena')
  assert.equal(formatResponsaveisLabel(['Maria Helena', 'Renato Rocha', 'Maria Helena']), 'Maria Helena e Renato Rocha')
  assert.equal(formatResponsaveisLabel(['Ana', 'Beto', 'Carla']), 'Ana, Beto e Carla')

  const rendered = applySaudacaoTemplateVars(
    'Olá, {nome_responsavel}! Boas-vindas a {nome_aluno} na turma {turma} ({ano_letivo}).',
    {
      nomeAluno: 'Murillo Eberhardt de Lima',
      nomeResponsavel: formatResponsaveisLabel(['Laisa Eberhardt', 'Julio Cesar']),
      turma: 'Novos - 2027',
      anoLetivo: '2027',
    }
  )
  assert.equal(
    rendered,
    'Olá, Laisa Eberhardt e Julio Cesar! Boas-vindas a Murillo Eberhardt de Lima na turma Novos - 2027 (2027).'
  )

  assert.equal(isStudentEligibleForSaudacao('matriculado'), true)
  assert.equal(isStudentEligibleForSaudacao('ativo'), true)
  assert.equal(isStudentEligibleForSaudacao(''), true)
  assert.equal(isStudentEligibleForSaudacao('inativo'), false)
  assert.equal(isStudentEligibleForSaudacao('transferido'), false)

  assert.equal(cleanSaudacaoStudentId('a_5462'), '5462')
  assert.equal(cleanSaudacaoStudentId('_ALU5433'), '5433')

  const greetedSet = extractAlunosIdsWithSaudacaoFromRows([
    { alunosIds: ['5462', 'a_5458'] },
    { alunosIds: '["5433"]' },
    { dados: { alunosIds: ['_ALU5443'] } },
  ])
  assert.deepEqual(Array.from(greetedSet).sort(), ['5433', '5443', '5458', '5462'])
})

test('SchoolYearUtils: inclui todos os anos do sistema (mesmo não vigentes) e seleciona sempre o vigente', () => {
  const res1 = resolveSystemSchoolYears({
    cfgCalendarioLetivo: [
      { id: '5004', ano: '2026', status: 'Aberto', isVigente: true },
      { id: '8734', ano: '2027', status: 'Encerrado', isVigente: false },
    ],
    turmas: [{ ano: '2027' }, { ano: '2026' }],
    fallbackYears: ['2026', '2025', '2024'],
  })
  assert.equal(res1.anoVigente, '2026')
  assert.deepEqual(res1.anosDisponiveis, ['2027', '2026', '2025', '2024'])

  const res2 = resolveSystemSchoolYears({
    cfgCalendarioLetivo: [
      { id: '5004', ano: '2026', status: 'Encerrado', isVigente: false },
      { id: '8734', ano: '2027', status: 'Aberto', isVigente: true },
    ],
    turmas: [{ ano: '2028' }, { ano: 'invalid' }],
    extraYears: ['2023'],
    fallbackYears: ['2026', '2025', '2024'],
  })
  assert.equal(res2.anoVigente, '2027')
  assert.deepEqual(res2.anosDisponiveis, ['2028', '2027', '2026', '2025', '2024', '2023'])

  const res3 = resolveSystemSchoolYears({
    cfgCalendarioLetivo: [
      { id: '5004', ano: '2026', status: 'Aberto', isVigente: false },
      { id: '8734', ano: '2027', status: 'Encerrado', isVigente: true },
    ],
    turmas: [{ ano: '2026' }, { ano: '2027' }],
    fallbackYears: [],
  })
  assert.equal(res3.anoVigente, '2027')
  assert.deepEqual(res3.anosDisponiveis, ['2027', '2026'])
})
