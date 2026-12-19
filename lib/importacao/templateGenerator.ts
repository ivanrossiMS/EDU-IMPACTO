import * as XLSX from 'xlsx'

export function downloadAllInOneTemplate() {
  const wb = XLSX.utils.book_new()

  const headers = [
    // ALUNO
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
    // RESPONSÁVEL GENÉRICO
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

  const sampleRows = [
    [
      '10001',
      'Arthur Martins Souza',
      '15/05/2015',
      '11999999999',
      'arthur.souza@impacto.com.br',
      '5º Ano A',
      '5º Ano',
      'Ensino Fundamental I',
      'Matutino',
      '2026',
      'Sim',
      'Não',
      'Sim',
      '217001',
      'Juliana Martins Souza',
      'Mãe',
      '11988887777',
      'juliana.martins@gmail.com',
      '0008153953',
      'Sim',
      'Sim',
      'Sim',
    ],
    [
      '10001',
      'Arthur Martins Souza',
      '15/05/2015',
      '11999999999',
      'arthur.souza@impacto.com.br',
      '5º Ano A',
      '5º Ano',
      'Ensino Fundamental I',
      'Matutino',
      '2026',
      'Sim',
      'Não',
      'Sim',
      '217002',
      'Claudio Souza',
      'Pai',
      '11977776666',
      'claudio.souza@gmail.com',
      '0008153954',
      'Não',
      'Sim',
      'Sim',
    ],
  ]

  const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows])
  ws['!cols'] = headers.map(h => ({ wch: Math.max(h.length + 3, 18) }))

  XLSX.utils.book_append_sheet(wb, ws, 'Planilha Geral de Alunos')

  const instrucoes = [
    ['GUIA DE PREENCHIMENTO RÁPIDO - IMPACTO EDU ERP'],
    [''],
    ['1. COLUNA NOME COMPLETO ALUNO: É a única coluna estritamente obrigatória.'],
    ['2. RESPONSÁVEL GENÉRICO: Você pode informar 1 responsável por linha (Pai, Mãe, Avó, etc.). Para vincular um segundo responsável ao mesmo aluno, repita a matrícula em outra linha ou escolha o parentesco e os perfis (Financeiro / Pedagógico) direto no Passo 2!'],
    ['3. DATA DE NASCIMENTO: Pode ser no formato DD/MM/AAAA (ex: 15/05/2015) ou AAAA-MM-DD.'],
    ['4. TELEFONES: Podem ter pontos e traços ou apenas números.'],
    ['5. TURMAS: Se a turma ainda não existir no sistema, você poderá criá-la com 1 clique durante a importação.'],
    ['6. IRMÃOS: Se dois alunos tiverem o mesmo responsável (mesmo ID/Código ou nome+telefone), o sistema vincula automaticamente sem duplicar o cadastro do responsável.'],
  ]
  const wsInstrucoes = XLSX.utils.aoa_to_sheet(instrucoes)
  wsInstrucoes['!cols'] = [{ wch: 105 }]
  XLSX.utils.book_append_sheet(wb, wsInstrucoes, 'Como Preencher')

  XLSX.writeFile(wb, 'modelo_importacao_alunos_impacto_edu.xlsx')
}
