import { SystemFieldDef } from './types'

export const SYSTEM_FIELDS: SystemFieldDef[] = [
  // --- ALUNO ---
  {
    value: 'aluno_codigo',
    label: 'Matrícula / ID Aluno',
    category: 'aluno',
    aliases: [
      'matricula', 'id matricula', 'id aluno', 'id do aluno', 'codigo aluno', 'codigo do aluno',
      'cod aluno', 'cd_aluno', 'cod_aluno', 'id_aluno', 'num_matricula', 'numero matricula',
      'ra', 'rm', 'codigo do sistema', 'cod sistema', 'codigo', 'cod', 'matr', 'id'
    ]
  },
  {
    value: 'aluno_nome',
    label: 'Nome Completo do Aluno',
    category: 'aluno',
    required: true,
    aliases: [
      'nome completo aluno', 'nome completo do aluno', 'nome do aluno', 'nome aluno',
      'aluno', 'estudante', 'discente', 'nm_aluno', 'nome completo', 'nome'
    ]
  },
  {
    value: 'aluno_data_nascimento',
    label: 'Data de Nascimento Aluno',
    category: 'aluno',
    aliases: [
      'data nascimento aluno', 'data de nascimento aluno', 'data de nascimento do aluno',
      'data nascimento', 'data de nascimento', 'nascimento', 'dt_nasc', 'dtnasc',
      'dt_nascimento', 'data_nasc', 'data nasc', 'aniversario'
    ]
  },
  {
    value: 'aluno_rga',
    label: 'RGA / Registro Acadêmico',
    category: 'aluno',
    aliases: ['rga', 'rga aluno', 'registro academico']
  },
  {
    value: 'aluno_idCenso',
    label: 'ID Censo / INEP',
    category: 'aluno',
    aliases: ['id censo', 'censo', 'inep', 'id_censo', 'codigo inep']
  },
  {
    value: 'aluno_cor_raca',
    label: 'Cor / Raça Aluno',
    category: 'aluno',
    aliases: ['cor raca', 'raca cor', 'cor/raca', 'raca/cor', 'cor', 'raca']
  },
  {
    value: 'aluno_telefone',
    label: 'Telefone / Celular Aluno',
    category: 'aluno',
    aliases: [
      'telefone aluno', 'telefone do aluno', 'celular aluno', 'celular do aluno',
      'tel aluno', 'cel aluno', 'contato aluno', 'whatsapp aluno', 'fone aluno',
      'telefone', 'celular'
    ]
  },
  {
    value: 'aluno_email',
    label: 'E-mail Aluno',
    category: 'aluno',
    aliases: [
      'email aluno', 'e-mail aluno', 'email do aluno', 'e-mail do aluno',
      'mail aluno', 'email', 'e-mail', 'e mail'
    ]
  },
  {
    value: 'aluno_turma',
    label: 'Turma (ex: 5º Ano A)',
    category: 'aluno',
    aliases: [
      'nome da turma', 'turma atual', 'turma aluno', 'turma do aluno',
      'cod_turma', 'sigla_turma', 'turma', 'classe'
    ]
  },
  {
    value: 'aluno_serie',
    label: 'Série / Ano Escolar',
    category: 'aluno',
    aliases: ['serie', 'serie/ano', 'ano escolar', 'ano serie', 'grau', 'etapa ano']
  },
  {
    value: 'aluno_segmento',
    label: 'Segmento (ex: Fundamental I)',
    category: 'aluno',
    aliases: ['segmento', 'segmento escolar', 'nivel', 'etapa', 'ciclo']
  },
  {
    value: 'aluno_turno',
    label: 'Turno (Matutino / Vespertino)',
    category: 'aluno',
    aliases: ['turno', 'turno aluno', 'periodo', 'horario']
  },
  {
    value: 'aluno_ano_letivo',
    label: 'Ano Letivo',
    category: 'aluno',
    aliases: ['ano letivo', 'ano_letivo', 'exercicio', 'ano exercicio', 'ano']
  },
  {
    value: 'aluno_ativo',
    label: 'Aluno Ativo / Status (Sim/Não)',
    category: 'aluno',
    aliases: [
      'aluno ativo sim nao', 'aluno ativo', 'ativo', 'status', 'situacao',
      'status matricula', 'sit_matr', 'matriculado'
    ]
  },
  {
    value: 'aluno_autorizadoSairSozinho',
    label: 'Pode Sair Sozinho (Sim/Não)',
    category: 'aluno',
    aliases: [
      'pode sair sozinho sim nao', 'pode sair sozinho', 'autorizado sair sozinho',
      'sair sozinho', 'pode sair', 'saida desacompanhada', 'saida sozinho'
    ]
  },
  {
    value: 'aluno_isIntegralIntermediario',
    label: 'Integral / Intermediário (Sim/Não)',
    category: 'aluno',
    aliases: [
      'integral intermediario sim nao', 'integral intermediario', 'integral/intermediario',
      'integral', 'intermediario', 'periodo integral', 'modalidade'
    ]
  },
  {
    value: 'aluno_obs',
    label: 'Observações do Aluno',
    category: 'aluno',
    aliases: ['obs', 'observacoes', 'observacao', 'observacoes do aluno']
  },

  // --- RESPONSÁVEL (GENÉRICO: PAI / MÃE / OUTRO) ---
  {
    value: 'resp_codigo',
    label: 'ID / Código do Responsável',
    category: 'resp',
    aliases: [
      'id responsavel', 'id do responsavel', 'codigo responsavel', 'codigo do responsavel',
      'cod responsavel', 'id resp', 'codigo resp', 'cod resp', 'resp id', 'responsavel id',
      'id_resp', 'cod_resp', 'id resp 1', 'id do resp 1', 'codigo resp 1',
      'id mae', 'id da mae', 'mae id', 'codigo mae', 'cod mae',
      'id pai', 'id do pai', 'pai id', 'codigo pai', 'cod pai',
      'fin id', 'ped id', 'id responsavel financeiro', 'id responsavel pedagogico', 'id 2'
    ]
  },
  {
    value: 'resp_nome',
    label: 'Nome do Responsável',
    category: 'resp',
    aliases: [
      'nome responsavel', 'nome do responsavel', 'responsavel', 'nome resp', 'nome do resp', 'resp',
      'nome mae', 'nome da mae', 'mae', 'filiacao 1', 'filiacao mae', 'nm_mae',
      'nome pai', 'nome do pai', 'pai', 'filiacao 2', 'filiacao pai', 'nm_pai',
      'fin nome', 'ped nome', 'responsavel financeiro', 'responsavel pedagogico',
      'nome responsavel financeiro', 'nome responsavel pedagogico'
    ]
  },
  {
    value: 'resp_parentesco',
    label: 'Parentesco (Pai / Mãe / Outro)',
    category: 'resp',
    aliases: [
      'parentesco', 'grau de parentesco', 'grau parentesco',
      'parentesco responsavel', 'parentesco do responsavel', 'parentesco resp',
      'parentesco 1', 'parentesco 2', 'parentesco mae', 'parentesco pai',
      'fin parentesco', 'ped parentesco', 'vinculo'
    ]
  },
  {
    value: 'resp_telefone',
    label: 'Telefone / Celular do Responsável',
    category: 'resp',
    aliases: [
      'telefone responsavel', 'telefone do responsavel', 'celular responsavel', 'celular do responsavel',
      'telefone resp', 'celular resp', 'tel resp', 'whatsapp resp', 'whatsapp responsavel',
      'telefone mae', 'celular mae', 'telefone pai', 'celular pai',
      'fin telefone', 'ped telefone'
    ]
  },
  {
    value: 'resp_email',
    label: 'E-mail do Responsável',
    category: 'resp',
    aliases: [
      'email responsavel', 'e-mail responsavel', 'email do responsavel',
      'email resp', 'e-mail resp', 'email mae', 'email pai',
      'fin e mail', 'fin email', 'ped e mail', 'ped email'
    ]
  },
  {
    value: 'resp_rfid',
    label: 'RFID / Cartão do Responsável',
    category: 'resp',
    aliases: [
      'rfid responsavel', 'rfid resp', 'rfid', 'cartao responsavel', 'cracha responsavel',
      'rfid mae', 'rfid pai', 'fin rfid', 'ped rfid'
    ]
  },
  {
    value: 'resp_financeiro',
    label: 'É Responsável Financeiro? (Sim/Não)',
    category: 'resp',
    aliases: [
      'responsavel financeiro sim nao', 'resp financeiro sim nao', 'e responsavel financeiro',
      'resp financeiro', 'financeiro', 'financeiro sim nao', 'resp 1 financeiro', 'resp 2 financeiro'
    ]
  },
  {
    value: 'resp_pedagogico',
    label: 'É Responsável Pedagógico? (Sim/Não)',
    category: 'resp',
    aliases: [
      'responsavel pedagogico sim nao', 'resp pedagogico sim nao', 'e responsavel pedagogico',
      'resp pedagogico', 'pedagogico', 'pedagogico sim nao', 'resp 1 pedagogico', 'resp 2 pedagogico'
    ]
  },
  {
    value: 'resp_retirar',
    label: 'Autorizado Retirar? (Sim/Não)',
    category: 'resp',
    aliases: [
      'autorizado retirar sim nao', 'autorizado retirar', 'pode retirar',
      'autorizacao retirada', 'retirada', 'retirar'
    ]
  }
]
