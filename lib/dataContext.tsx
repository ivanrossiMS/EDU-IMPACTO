'use client'

import { createContext, useContext, useCallback, useEffect, useMemo, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useLocalStorage } from './useLocalStorage'
import { useSupabaseArray, invalidateAllCache } from './useSupabaseCollection'
import { useConfigDb, invalidateConfigCache } from './useConfigDb'
import { getCachedPerfis, setCachedPerfis } from './auth/moduleRouting'

// ─── Data version — bump to force-clear all stored data ───────────
const DATA_VERSION = '17'

// ─── System Logs Batching Queue ───────────────────────────────────
let systemLogQueue: any[] = [];
let isFlushingLogs = false;
let logFlushTimer: ReturnType<typeof setTimeout> | null = null;

// ─── Boot flag — true durante os primeiros segundos após mount ─────
let isDataContextBooting = true;

const flushSystemLogs = async () => {
  if (logFlushTimer) {
    clearTimeout(logFlushTimer);
    logFlushTimer = null;
  }
  if (systemLogQueue.length === 0 || isFlushingLogs) return;
  isFlushingLogs = true;
  const logsToSend = [...systemLogQueue];
  systemLogQueue = [];
  try {
    await fetch('/api/system-logs/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(logsToSend),
    });
  } catch (err) {
    console.error('Failed to flush logs', err);
    // Put them back on failure (bounded to 200 items to prevent unbounded memory growth)
    systemLogQueue = [...logsToSend, ...systemLogQueue].slice(-200);
    scheduleLogFlush();
  } finally {
    isFlushingLogs = false;
  }
};

const scheduleLogFlush = () => {
  if (typeof window === 'undefined' || logFlushTimer) return;
  logFlushTimer = setTimeout(() => {
    logFlushTimer = null;
    void flushSystemLogs();
  }, 10000);
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    if (systemLogQueue.length > 0) {
      navigator.sendBeacon('/api/system-logs/batch', JSON.stringify(systemLogQueue));
    }
  });
}

// ─── Types ────────────────────────────────────────────────────────
export interface Aluno {
  id: string; nome: string; matricula: string; codigo?: string; turma: string; serie: string
  turno: string; status: string; email: string; cpf: string; dataNascimento: string
  responsavel: string; telefone: string; inadimplente: boolean
  risco_evasao: 'baixo' | 'medio' | 'alto'; media: number | null
  frequencia: number; obs: string; unidade: string; foto: string | null
  // Responsáveis separados (Financial vs Pedagógico)
  responsavelFinanceiro?: string
  emailResponsavelFinanceiro?: string
  telResponsavelFinanceiro?: string
  responsavelPedagogico?: string
  emailResponsavelPedagogico?: string
  telResponsavelPedagogico?: string
  emailResponsavel?: string
  telResponsavel?: string
  senhaApp?: string
  // Dados adicionais
  rga?: string
  sexo?: string
  corRaca?: string
  nacionalidade?: string
  naturalidade?: string
  naturalidadeUf?: string
  cep?: string
  endereco?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  idCenso?: string
  necessidadesEspeciais?: string
  necessidadesEspeciaisDesc?: string
  dados?: any
}

export interface DisciplinaTurma {
  id: string; nome: string; codigo: string; professor: string; cargaHoraria: number
}

export interface SlotHorarioTurma {
  id: string; dia: string; horaInicio: string; horaFim: string; disciplina: string; professor: string
}

export interface Turma {
  id: string; codigo: string; nome: string; serie: string; turno: string; professor: string
  sala: string; capacidade: number; matriculados: number; unidade: string; ano: number
  padraoPagamentoIds?: string[]
  serieId?: string
  disciplinas?: DisciplinaTurma[]
  horarios?: SlotHorarioTurma[]
}

export interface Funcionario {
  id: string; nome: string; cargo: string; departamento: string; salario: number
  status: string; email: string; admissao: string; unidade: string
}

export interface Lead {
  id: string; nome: string; interesse: string; origem: string
  status: 'novo' | 'contato' | 'visita' | 'proposta' | 'matriculado' | 'perdido'
  responsavel: string; data: string; telefone: string; email: string
  score_ia: number; valor_potencial: number; notas: string
}

export interface Titulo {
  id: string; aluno: string; responsavel: string; descricao: string
  nfEmitida?: boolean; nfId?: string
  valor: number; vencimento: string; pagamento: string | null
  status: 'pago' | 'pendente' | 'atrasado'; metodo: string | null; parcela: string
  eventoId?: string
  eventoDescricao?: string
  centroCusto?: string
  centroCustoId?: string
  // ── Campos bancários (preenchidos pela API /api/boletos/emitir) ──
  nossoNumero?: string
  nossoNumeroDV?: number
  nossoNumeroFormatado?: string
  codigoBarras44?: string
  linhaDigitavel?: string
  linhaDigitavelFormatada?: string
  fatorVencimento?: string
  numeroDocumento?: string
  dataDocumento?: string
  dataVencimento?: string
  // Pagador/Sacado
  pagadorNome?: string
  pagadorCpfCnpj?: string
  pagadorLogradouro?: string
  pagadorNumero?: string
  pagadorComplemento?: string
  pagadorBairro?: string
  pagadorCidade?: string
  pagadorUF?: string
  pagadorCEP?: string
  // Encargos
  desconto?: number
  abatimento?: number
  percJuros?: number
  percMulta?: number
  dataLimiteDesconto?: string
  especie?: string
  aceite?: string
  instrucao1?: string
  instrucao2?: string
  tipoProtesto?: string
  diasProtesto?: number
  // Status bancário estendido
  statusBancario?: 'rascunho' | 'emitido' | 'enviado_remessa' | 'registrado' | 'liquidado' | 'baixado' | 'vencido' | 'rejeitado'
  convenioId?: string
  remessaArquivo?: string
  retornoOcorrencia?: string
  retornoDescricao?: string
  htmlBoleto?: string
  eventos?: Array<{ id: string; data: string; tipo: string; descricao: string; payload?: string }>
  
}


export interface ContaPagar {
  id: string; descricao: string; categoria: string; valor: number
  vencimento: string; status: 'pago' | 'pendente'; fornecedor: string
  numeroDocumento?: string
  planoContasId?: string
  centroCusto?: string
  centroCustoId?: string
  codigo?: string // Adicionado para consistência visual nas contas a pagar
  
  usaRateio?: boolean
}

export interface Mensagem {
  id: string; de: string; para: string; assunto: string; texto: string
  data: string; lida: boolean; tipo: 'direto' | 'comunicado' | 'mural'
}

export interface Comunicado {
  id: string; titulo: string; texto: string; autor: string
  data: string; destino: string; fixado: boolean
}

export interface Tarefa {
  id: string; titulo: string; descricao: string; responsavel: string
  prazo: string; status: 'pendente' | 'em-andamento' | 'concluida'
  prioridade: 'baixa' | 'media' | 'alta' | 'urgente'
  criado_por?: string
  criado_em?: string
  resolvido_por?: string
  resolvido_em?: string
}

export interface Agendamento {
  id: string; lead: string; tipo: string; data: string; hora: string
  responsavel: string; status: 'agendado' | 'realizado' | 'cancelado'; notas: string
}

export interface Responsavel {
  nome: string; cpf: string; autorizacao?: string; assinatura?: string | null
  id?: string
  codigo?: string
  parentesco?: string
  dataNasc?: string
  rg?: string
  rgOrgaoEmissor?: string
  sexo?: string
  estadoCivil?: string
  profissao?: string
  nacionalidade?: string
  naturalidade?: string
  naturalidadeUf?: string
  email?: string
  telefone?: string
  rfid?: string
  cep?: string
  endereco?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  comercialEmpresa?: string
  comercialTelefone?: string
  comercialCep?: string
  comercialEndereco?: string
  comercialNumero?: string
  comercialComplemento?: string
  comercialBairro?: string
  comercialCidade?: string
  comercialUf?: string
  diasAcesso?: string[]
  isFinanceiro?: boolean
  isPedagogico?: boolean
  isOutro?: boolean
  proibido?: boolean
  dados?: any
}

export interface Unidade {
  id: string; mantenedorId: string
  codigo: string
  razaoSocial: string; nomeFantasia: string; cnpj: string; inep: string
  codigoMec: string;
  endereco: string; numero: string; complemento: string; bairro: string
  cidade: string; estado: string; cep: string
  telefone: string; email: string
  alunosAtivos: number; capacidade: number
  diretor: Responsavel
  secretario: Responsavel
  cabecalhoDocumentos: string
  cabecalhoLogo?: string
}

export interface Mantenedor {
  id: string; nome: string; razaoSocial: string; cnpj: string
  endereco: string; numero: string; bairro: string
  cidade: string; estado: string; cep: string
  telefone: string; email: string; responsavel: string
  cargo: string; website: string
  logo: string | null
  unidades: Unidade[]
}

export interface Perfil {
  id: string; nome: string; cor: string
  permissoes: string[]; descricao: string
  bloqueadoGestaoEscolar?: boolean
  bloqueadoAgendaDigital?: boolean
  bloqueadoGestaoPessoas?: boolean
  bloqueadoPlataformaShai?: boolean
  bloqueadoSimulados?: boolean
  bloqueadoProvasOnline?: boolean
  bloqueadoImpactoPlay?: boolean
  bloqueadoCredImpacto?: boolean
  bloqueadoKpisDashboard?: boolean
  bloqueadoCardsDashboard?: string[]
  bloqueadoKpisAlunos?: boolean
  bloqueadoCardsAlunos?: string[]
  bloqueadoKpisTurmas?: boolean
  bloqueadoCardsTurmas?: string[]
}

// ─── AGENDA ESCOLAR ───────────────────────────────────────────────
export type TipoEvento = 'aula' | 'evento' | 'prova' | 'reuniao' | 'feriado' | 'excursao' | 'entrega' | 'atividade'

export interface EventoAgenda {
  id: string; titulo: string; descricao: string; tipo: TipoEvento
  data: string; horaInicio: string; horaFim: string
  turmas: string[]; local: string; cor: string
  recorrente: boolean; criadoPor: string
  confirmacaoNecessaria: boolean; confirmados: string[]
  unidade: string; createdAt: string; diaTodo?: boolean;
}

export interface RotinaItem {
  id: string; turma: string; diaSemana: 0 | 1 | 2 | 3 | 4 | 5 | 6
  horaInicio: string; horaFim: string; disciplina: string
  professor: string; sala: string
  tipo: 'aula' | 'intervalo' | 'educacao-fisica' | 'atividade'
  cor: string
}

export interface AutorizacaoResposta {
  alunoId: string; alunoNome: string; responsavel: string
  resposta: 'autorizado' | 'nao-autorizado' | 'pendente'
  dataResposta: string | null; obs: string
}

export interface AutorizacaoDigital {
  id: string; titulo: string; descricao: string
  dataEvento: string; prazoResposta: string; turmas: string[]
  respostas: AutorizacaoResposta[]
  status: 'ativa' | 'encerrada' | 'rascunho'
  criadoPor: string; createdAt: string; obrigatorioDocumento: boolean
}

export interface MomentoReacao { emoji: string; count: number; usuarios: string[] }

export interface MomentoItem {
  id: string; titulo: string; descricao: string; turmas: string[]
  tipo: 'foto' | 'video' | 'album'; url: string; thumbnail: string
  reacoes: MomentoReacao[]; criadoPor: string; createdAt: string; publico: boolean
}

export interface EnqueteOpcao { id: string; texto: string; votos: string[] }

export interface Enquete {
  id: string; pergunta: string; opcoes: EnqueteOpcao[]; turmas: string[]
  prazo: string; status: 'ativa' | 'encerrada'
  tipo: 'publica' | 'anonima'; multiplaEscolha: boolean
  criadoPor: string; createdAt: string
}

// ─── OPERACIONAL ──────────────────────────────────────────────────
export interface Ocorrencia {
  id: string; alunoId: string; alunoNome: string; turma: string
  tipo?: string; descricao: string; gravidade?: 'leve' | 'media' | 'grave'
  data: string; responsavel: string; ciencia_responsavel: boolean; createdAt: string
  // Anexo (opcional)
  anexoUrl?: string
  anexoNome?: string
  anexoTipo?: string
  anexoTamanho?: number
}

export interface Transferencia {
  id: string; alunoNome: string; tipo: 'entrada' | 'saida'
  escola: string; motivo: string; data: string
  status: 'pendente' | 'aprovado' | 'enviado' | 'recebido'
  docs: string[]; createdAt: string
}

export interface RegistroFrequencia {
  id: string; turmaId: string; data: string
  registros: { alunoId: string; status: 'P' | 'F' | 'J' | 'A' }[]
  criadoPor: string; createdAt: string
}

export interface LancamentoNota {
  id: string; turmaId: string; disciplina: string; bimestre: number
  esquemaId?: string
  notas: { 
    alunoId: string; 
    valores: Record<string, number | string | null>; 
    mediaParcial: number | null; 
    faltas: number;
    situacao?: string;
  }[]
  criadoPor: string; createdAt: string
  // ── Auditoria de lançamento ───────────────────────────────────────────────
  ultimoSalvoPor?: string        // Nome do usuário que fez o último salvamento
  ultimoSalvoEm?: string         // ISO timestamp do último salvamento
  // ── Travamento (finalizando para entrega) ─────────────────────────────────
  travado?: boolean              // true = planilha bloqueada para edição
  travadoPor?: string            // Nome de quem travou
  travadoEm?: string             // ISO timestamp do travamento
  // ── Histórico de ações (audit log) ────────────────────────────────────────
  historico?: {
    acao: 'salvo' | 'travado' | 'destravado'
    por: string
    em: string
    obs?: string
  }[]
}

// ═══════════════════════════════════════════════════════════════════
// CONFIG. PEDAGÓGICO
// ═══════════════════════════════════════════════════════════════════


export interface ConfigTurno {
  id: string
  codigo: string
  nome: string
  horarioInicio: string
  horarioFim: string
  situacao: 'ativo' | 'inativo'
  createdAt: string
}

export interface ConfigSituacaoAluno {
  id: string
  codigo: string
  nome: string // ex: Cursando, Aprovado
  tipo: 'Ativo' | 'Inativo' | 'Historico' | 'Transferido' | 'Cancelado'
  situacao: 'ativo' | 'inativo'
  matriculaAtiva: boolean // true = matrícula em curso, false = encerrada/histórico
  createdAt: string
}

export interface ConfigGrupoAluno {
  id: string
  codigo: string
  nome: string // ex: Turma de Reforço, Atletas
  descricao: string
  situacao: 'ativo' | 'inativo'
  createdAt: string
}

export interface ConfigDisciplina {
  id: string
  codigo: string
  nome: string
  cargaHoraria: number          // horas/semana
  niveisEnsino: string[]        // ['EI','EF1','EF2','EM','EJA']
  obrigatoria: boolean
  situacao: 'ativa' | 'inativa'
  createdAt: string
}

export interface SerieEnsino {
  id: string
  codigo: string      // ex: 'EI01', 'EF101', '6ANO'
  nome: string        // '1º Ano', '2º Ano', 'Maternal I', etc.
  ordem: number       // ordem de exibição
  ativo: boolean
}

export interface ConfigNivelEnsino {
  id: string
  codigo: string                // EI, EF1, EF2, EM, EJA
  nome: string
  faixaEtaria: string           // '0-5 anos'
  duracaoAnos: number
  situacao: 'ativo' | 'inativo'
  series: SerieEnsino[]         // séries/anos do segmento (LEGACY - Mantido por Retrocompatibilidade)
  unidadeIds: string[]          // unidades que oferecem este nível
  createdAt: string
}

export interface ConfigSerie {
  id: string
  codigo: string
  nome: string
  nivelEnsinoId: string
  unidadeIds: string[]
  situacao: 'ativo' | 'inativo'
  createdAt: string
}


export interface ConfigTipoOcorrencia {
  id: string
  codigo: string
  descricao: string
  gravidade: 'leve' | 'media' | 'grave'
  notificarResponsavel: boolean
  pontosEscalonamento: number   // pontos até escalar
  situacao: 'ativo' | 'inativo'
  createdAt: string
}

export interface ConfigGrupoAvaliacao {
  id: string
  codigo: string
  descricao: string
  createdAt?: string
}

export type OperadorMatematico = '>=' | '>' | '<=' | '<' | '=' | ''

export interface RegraArredondamento {
  id: string
  op1: OperadorMatematico
  v1: number
  op2: OperadorMatematico
  v2: number | null
  res: number
}

export interface ConfigArredondamento {
  id: string
  codigo: string
  descricao: string
  regras: RegraArredondamento[]
  createdAt?: string
}

export interface ComponenteAvaliacao {
  label: string      // 'Prova 1', 'Trabalho', 'Parte. em sala'
  peso: number       // 0-100, soma deve ser 100
}

export interface ConfigEsquemaAvaliacao {
  id: string
  nome: string
  nivelEnsino: string            // código do nível (EF1, EM, etc)
  tipo: 'bimestral' | 'trimestral' | 'semestral' | 'anual'
  composicao: ComponenteAvaliacao[]
  mediaMinima: number            // ex: 6.0
  mediaRecuperacao: number       // ex: 5.0
  situacao: 'ativo' | 'inativo'
  createdAt: string
}

// ─── ESQUEMA DE NOTAS (Config. Pedagógico) ────────────────────────
export type TipoDadoNota =
  | 'Nota'
  | 'Conceito'
  | 'Falta'
  | 'Média Parcial 1'
  | 'Média Parcial 2'
  | 'Média Parcial 3'
  | 'Média Parcial 4'
  | 'Média Parcial 5'
  | 'Recuperação 1'
  | 'Recuperação 2'
  | 'Recuperação 3'
  | 'Recuperação 4'
  | 'Recuperação 5'
  | 'Nota de Estágio'
  | 'Conselho de Classe'
  | 'Média Final'
  | 'Média Geral'
  | 'Avaliação Online'
  | 'Avaliação Dissertativa'
  | 'Recuperação Online'
  | 'Ponto Extra'
  | 'Ponto Bônus'

export type EscopoLancamento = 'bimestral' | 'resultado_final'

export interface DetalheEsquemaNota {
  id: string
  sequencial: number
  nomeAvaliacao: string           // ex: AVM, AVB, MediaF, RecBim, MediaG
  tipoDado: TipoDadoNota
  /** Define em qual contexto este detalhe aparece no lançamento:
   *  - 'bimestral': aparece nos 4 bimestres/períodos
   *  - 'resultado_final': aparece apenas na aba de fechamento anual
   *  Default: 'bimestral' (garante backward compatibility com registros antigos)
   */
  escopoLancamento: EscopoLancamento
  grupoAvaliacaoId: string        // referência a ConfigGrupoAvaliacao
  grupoAvaliacaoDesc: string      // descrição snapshot para exibição
  peso: number                    // ex: 1
  valorMin: number                // ex: -1 (sem mínimo definido)
  valorMax: number                // ex: 10
  exibeBoletimAdm: boolean
  exibeBoletimAluno: boolean
  ultimaAlteracao: string         // ISO date
  alteradoPor: string
}

export interface EsquemaNota {
  id: string
  sequencial: number
  descricao: string
  situacao: 'Ativo' | 'Inativo'
  ano: number
  formulaConfigurada: boolean     // true quando tem detalhes cadastrados
  protocolo: string               // ex: 'Copiado do esquema 50 – Esquema 2º ao 5ºANO -2025'
  homologado: boolean
  turmaIds: string[]              // turmas vinculadas
  disciplinaIds: string[]         // disciplinas vinculadas (opcional)
  detalhes: DetalheEsquemaNota[]
  alteradoPor: string
  createdAt: string
  updatedAt: string
}

// ─── FÓRMULAS DE NOTAS ───────────────────────────────────────────
export interface FormulaNotas {
  id: string
  codigo: number                  // sequencial auto
  descricao: string               // ex: 'Fórmula 2026'
  situacao: 'Ativo' | 'Inativo'
  nivel: string                   // ex: 'Curso Regular', 'EJA'
  ano: number

  // ── Dados da Fórmula ─────────────────────────────────────────────
  nomeAvaliacaoFinal: string      // ex: 'Exame Final'
  media: number                   // média mínima de aprovação, ex: 7.0
  nomeFases: string               // ex: 'Bimestre', 'Trimestre', 'Semestre'
  nFases: number                  // 1..6
  recuperacaoFinal: string        // ex: '2 - É Obrigatório Fazer...'

  // ── Média Final (Cálculo) ─────────────────────────────────────────
  mediaAnualVezes: number         // fator da média anual
  mediaRecuperacaoVezes: number   // fator da recuperação
  divididoPor: number             // divisor
  igualA: number                  // resultado esperado (=)
  calculoMediaAnual: string       // ex: 'Soma os 4 bimestres e divide por 4'
  relacaoConselho: string         // ex: 'Média Final = (Conselho + Média Final)'

  // ── Média Final (Recuperação) ─────────────────────────────────────
  mediaAposRecuperacao: number    // ex: 5.0
  recFinalIgualMediaFinal: string // 'Sim' | 'Não'
  maxComponentesRecuperacao: number
  reprovaSeAcimaFaltasPct: number // ex: 25
  ateDisciplinasAbaixoMedia: number
  resultadoAprovadoPP: string     // ex: 'Aprovado Com P.P.'
  aposResultado: string           // ex: 'Reprovado(a)'

  // ── Frentes ──────────────────────────────────────────────────────
  calculoMediaAnualFrentes: string // ex: 'Calcula na Vertical'
  recuperacaoExameFrentes: string  // ex: 'Lança nas Frentes'

  // ── Notas Por Peso ────────────────────────────────────────────────
  notasPorPeso: string             // 'Sim' | 'Não'
  calculoMediaPeso: string         // ex: 'Lança sem multiplicar os pesos'
  pesoNota1: number
  pesoNota2: number
  pesoNota3: number
  pesoNota4: number

  // ── Visualização de Notas (Arredondamento) ────────────────────────
  usarArredondamento: string       // ex: 'Médias'
  qualArredondamento: string       // ex: 'ARREDONDAMENTO PADRÃO'
  casasVirgula: string             // ex: '2 Casas'
  desconsiderarDemaisCasas: string // 'Sim' | 'Não'
  dividirNumAvaliacoes: string     // 'Sim' | 'Não'
  dividirArredondamentoPor: number
  arredondaAntesCalculo: string    // 'Sim' | 'Não'

  // ── Apresentação de Notas ─────────────────────────────────────────
  mostrarAsteriscoAbaixoMedia: string // 'Sim' | 'Não'
  trocarCorFonte: string           // 'Sim' | 'Não'
  corAcimaDaMedia: string          // ex: 'Preto'
  corAbaixoDaMedia: string         // ex: 'Vermelho'
  valorNotaDispensa: number        // ex: 999
  nota00Extenso: string            // ex: 'Extenso'
  nota05Extenso: string
  nota10Extenso: string
  nota100Extenso: string

  // ── Recuperação Bimestral / Trimestral ────────────────────────────
  mostrarRecBimBoletim: string     // 'Sim' | 'Não'
  notaAbaixoObrigRec: string       // 'Sim' | 'Não'
  calculoMediaBimTrimestre: string // ex: '3 - Se a nota da Rec. for maior...'

  // ── Recuperação Semestral ─────────────────────────────────────────
  possuiRecSemestral: string       // 'Sim' | 'Não'
  notaAbaixoObrigRecSem: string    // 'Sim' | 'Não'
  lancamentoRecSem: string         // ex: 'Lança nas Frentes'
  calculoRecuperacaoSem: string    // ex: '2 - Soma média semestral...'
  calculoNasFrentes: string        // ex: 'Lança nas frentes e não mostra...'

  // ── Log ──────────────────────────────────────────────────────────
  dataInclusao: string
  usuarioIncluiu: string
  dataAlteracao: string
  usuarioAlterou: string

  createdAt: string
  updatedAt: string
}

// ═══════════════════════════════════════════════════════════════════
// CONFIG. FINANCEIRO
// ═══════════════════════════════════════════════════════════════════

export interface MetodoPagamento {
  id: string
  codigo: string
  nome: string
  tipo: 'dinheiro' | 'pix' | 'boleto' | 'cartao_credito' | 'cartao_debito' | 'debito_automatico' | 'cheque' | 'transferencia' | 'bolsa' | 'permuta'
  taxaPercentual: number
  diasCompensacao: number
  situacao: 'ativo' | 'inativo'
  obs: string
  createdAt: string
}

export type BandeiraCartao = 'Visa' | 'Mastercard' | 'Elo' | 'Amex' | 'Hipercard' | 'Outro'

export interface ConfigCartao {
  id: string
  codigo: string             // auto CART001…
  nome: string
  tipo: 'credito' | 'debito'
  bandeira: BandeiraCartao
  diasCredito: number            // dias até crédito na conta
  taxaTipo: 'percentual' | 'fixo'
  taxaValor: number              // % ou R$
  maquineta: string
  situacao: 'ativo' | 'inativo'
  createdAt: string
}

export interface ConfigEvento {
  id: string
  codigo: string                 // auto EV001…
  descricao: string
  planoContasId: string
  tipo: 'receita' | 'despesa'
  situacao: 'ativo' | 'inativo'
  createdAt: string
}

export interface ConfigGrupoDesconto {
  id: string
  codigo: string             // auto GD001…
  nome: string
  descricao: string
  tipo: 'percentual' | 'fixo'
  valor: number
  dataInicio: string
  dataFim: string
  eventoId: string               // evento financeiro vinculado
  situacao: 'ativo' | 'inativo'
  createdAt: string
}

export interface ConfigTipoDocumento {
  id: string
  codigo: string              // auto TD001…
  nome: string                // ex: Boleto Bancário
  descricao: string
  categoria: 'receita' | 'despesa' | 'ambos'  // contexto de uso
  requerNumeracao: boolean    // exige número de documento
  situacao: 'ativo' | 'inativo'
  createdAt: string
}

// ─── CONVÊNIO BANCÁRIO ────────────────────────────────────────────
export type CarteiraItau = '109' | '112' | '175' | '109CN' | 'outro'

export interface ConfigConvenio {
  id: string
  banco: string                // código FEBRABAN ex: '341'
  nomeBanco: string            // ex: 'Itaú'
  agencia: string              // ex: '0001' (sem dígito)
  digitoAgencia?: string       // dígito verificador da agência (opcional — padrão '0')
  conta: string                // ex: '12345'
  digitoConta: string          // dígito verificador da conta
  convenio: string             // Código do Beneficiário (Itaú)
  cedente: string              // Razão Social da escola
  cnpj: string                 // CNPJ do cedente (só dígitos)
  carteira: string             // ex: '109', '112', '175'
  instrucoes: string           // instrução de protesto/devolução
  nossoNumeroInicial: number   // sequencial inicial (ex: 1)
  nossoNumeroSequencial: number // último nosso número gerado (controle de sequência)
  situacao: 'ativo' | 'inativo'
  ambiente: 'producao' | 'homologacao'
  createdAt: string
}


export interface ParcelaPadrao {
  numero: number
  vencimento: string             // YYYY-MM-DD
  valor: number
  desconto: number               // R$
  eventoId?: string
  eventoDescricao?: string
}

export interface ConfigPadraoPagamento {
  id: string
  codigo: string             // auto PP001…
  nome: string
  totalParcelas: number
  anuidade: number               // valor total R$
  ano: number
  diaVencimento: number          // dia do mês (1-31)
  situacao: 'ativo' | 'inativo'
  parcelas: ParcelaPadrao[]
  createdAt: string
  segmento?: string
  descontoTipo?: 'reais' | 'percentual'
  descontoValor?: number
  eventoId?: string
  eventoDescricao?: string
  turmaIds?: string[]
  turmas?: string[]
}


export interface ConfigPlanoContas {
  id: string
  codPlano: string               // ex: '1', '1.1', '1.1.1'
  descricao: string
  tipo: 'analitico' | 'sintetico' | 'detalhe'
  grupoConta: 'receitas' | 'despesas' | 'investimentos'
  parentId: string               // '' = raiz
  situacao: 'ativo' | 'inativo'
  createdAt: string
}

export interface ConfigCentroCusto {
  id: string
  codigo: string                 // ex: 'CC001', 'CC002'
  sigla: string                  // ex: 'INF', 'EF1', 'ADM'
  nome: string                   // identificador / nome principal (usado em c.centroCusto)
  descricao: string              // descrição completa de exibição
  tipo: 'pedagogico' | 'administrativo' | 'operacional' | 'comercial' | 'projetos'
  natureza: 'ambos' | 'despesa' | 'receita' // aplicabilidade: Contas a Pagar, Receber ou Ambos
  cor: string                    // cor hex (ex: '#ec4899')
  responsavel?: string           // gestor ou coordenador responsável
  orcamentoMensal?: number       // teto/meta de orçamento mensal opcional (R$)
  pesoRateioPadrao?: number      // % sugerido no rateio pedagógico automático
  unidadeId?: string             // '' = Todas as unidades
  situacao: 'ativo' | 'inativo'
  createdAt: string
}

export const CENTROS_CUSTO_DEFAULT: ConfigCentroCusto[] = [
  {
    id: 'CC-INF',
    codigo: 'CC001',
    sigla: 'INF',
    nome: 'Educação Infantil',
    descricao: 'Educação Infantil (Berçário ao Pré)',
    tipo: 'pedagogico',
    natureza: 'ambos',
    cor: '#ec4899',
    responsavel: 'Coordenação Educação Infantil',
    orcamentoMensal: 65000,
    pesoRateioPadrao: 20,
    unidadeId: '',
    situacao: 'ativo',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'CC-EF1',
    codigo: 'CC002',
    sigla: 'EF1',
    nome: 'Fundamental Anos Iniciais',
    descricao: 'Fundamental Anos Iniciais (1º ao 5º)',
    tipo: 'pedagogico',
    natureza: 'ambos',
    cor: '#38bdf8',
    responsavel: 'Coordenação Fundamental I',
    orcamentoMensal: 95000,
    pesoRateioPadrao: 30,
    unidadeId: '',
    situacao: 'ativo',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'CC-EF2',
    codigo: 'CC003',
    sigla: 'EF2',
    nome: 'Fundamental Anos Finais',
    descricao: 'Fundamental Anos Finais (6º ao 9º)',
    tipo: 'pedagogico',
    natureza: 'ambos',
    cor: '#6366f1',
    responsavel: 'Coordenação Fundamental II',
    orcamentoMensal: 110000,
    pesoRateioPadrao: 30,
    unidadeId: '',
    situacao: 'ativo',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'CC-EM',
    codigo: 'CC004',
    sigla: 'EM',
    nome: 'Ensino Médio & Pré-Vestibular',
    descricao: 'Ensino Médio & Pré-Vestibular',
    tipo: 'pedagogico',
    natureza: 'ambos',
    cor: '#a855f7',
    responsavel: 'Coordenação Ensino Médio',
    orcamentoMensal: 90000,
    pesoRateioPadrao: 20,
    unidadeId: '',
    situacao: 'ativo',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'CC-INT',
    codigo: 'CC005',
    sigla: 'INT',
    nome: 'Período Integral / Bilíngue',
    descricao: 'Período Integral & Programa Bilíngue',
    tipo: 'pedagogico',
    natureza: 'ambos',
    cor: '#10b981',
    responsavel: 'Coordenação Bilíngue & Integral',
    orcamentoMensal: 45000,
    pesoRateioPadrao: 0,
    unidadeId: '',
    situacao: 'ativo',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'CC-ADM',
    codigo: 'CC006',
    sigla: 'ADM',
    nome: 'Administração & Diretoria Geral',
    descricao: 'Administração, Secretaria & Diretoria',
    tipo: 'administrativo',
    natureza: 'ambos',
    cor: '#f59e0b',
    responsavel: 'Diretoria Administrativa & Financeira',
    orcamentoMensal: 70000,
    pesoRateioPadrao: 0,
    unidadeId: '',
    situacao: 'ativo',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'CC-INFRA',
    codigo: 'CC007',
    sigla: 'INFRA',
    nome: 'Infraestrutura, Limpeza & Segurança',
    descricao: 'Infraestrutura, Campus & Facilities',
    tipo: 'operacional',
    natureza: 'despesa',
    cor: '#06b6d4',
    responsavel: 'Gerência de Operações & Patrimônio',
    orcamentoMensal: 55000,
    pesoRateioPadrao: 0,
    unidadeId: '',
    situacao: 'ativo',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'CC-MKT',
    codigo: 'CC008',
    sigla: 'MKT',
    nome: 'Marketing & Captação (Matrículas)',
    descricao: 'Comercial, Marketing & Captação',
    tipo: 'comercial',
    natureza: 'despesa',
    cor: '#f43f5e',
    responsavel: 'Coordenação Comercial & Matrículas',
    orcamentoMensal: 25000,
    pesoRateioPadrao: 0,
    unidadeId: '',
    situacao: 'ativo',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
]

export type TipoCaixaConfig =
  | 'Caixa – Movimento Diário'
  | 'Conta Corrente Bancária'
  | 'Conta Digital / PIX'
  | 'Caixa Fundo Fixo'
  | 'Cofre / Reserva'
  | 'Conta Poupança / Aplicação'
  | 'movimento_diario'
  | 'conta_bancaria'
  | 'conta_digital_pix'
  | 'fundo_fixo'
  | 'cofre_reserva'
  | 'poupanca_aplicacao'
  | (string & {})

export const TIPOS_CAIXA_PADRAO: string[] = [
  'Caixa – Movimento Diário',
  'Conta Corrente Bancária',
  'Conta Digital / PIX',
  'Caixa Fundo Fixo',
  'Cofre / Reserva',
  'Conta Poupança / Aplicação',
]

export type SituacaoCaixaConfig = 'Aberto' | 'Fechado' | 'Vistoriado'

export interface HistoricoCaixaConfigItem {
  id: string
  dataHora: string
  acao: 'Abertura' | 'Edição' | 'Fechamento' | 'Reabertura' | 'Vistoria' | 'Transferência' | string
  usuario: string
  observacao?: string
  detalhes?: string
}

export interface ConfigCaixa {
  id: string
  codigo: string                 // ex: '108', '102', '98'
  descricao: string              // ex: 'IVAN-2025', 'CAIXA-IVAN2023'
  dataAbertura: string           // YYYY-MM-DD
  dataFechamento?: string        // YYYY-MM-DD
  dataVistoria?: string          // YYYY-MM-DD
  tipoCaixa: TipoCaixaConfig     // 'Caixa – Movimento Diário'
  operador: string               // ex: '11 - Ivan Rossi'
  operadorCodigo?: string
  operadorId?: string
  abertoPor: string              // ex: '11 - Ivan Rossi'
  fechadoPor?: string
  vistoriadoPor: string          // ex: '11 - Ivan Rossi'
  contaPlanoId?: string          // vínculo com cfgPlanoContas
  contaPlanoLabel?: string       // ex: '1.1.01 - Caixa Tesouraria'
  contaPlano?: string
  unidadeId?: string             // vínculo com mantenedores/unidades
  unidadeEmpresa: string         // ex: '1 - Colégio Impacto Centro de Ensino - ME'
  // Informações Extras
  banco?: string
  agencia: string
  conta: string
  chavePix?: string
  saldoInicial?: number
  totalEntradas?: number
  totalSaidas?: number
  aceitaTransferenciaOutrosCaixas: boolean
  aceitaBaixaContasPagarOutroUsuario: boolean
  aceitaTransferencias?: 'Sim' | 'Não'
  aceitaBaixaOutroUsuario?: 'Sim' | 'Não'
  situacao: SituacaoCaixaConfig
  observacoes?: string
  historico?: HistoricoCaixaConfigItem[]
  createdAt: string
  updatedAt?: string
}

// Sem dados simulados — todos os caixas são carregados e salvos exclusivamente no banco de dados (tabela `configuracoes`, chave `cfgCaixas`)
export const CAIXAS_DEFAULT: ConfigCaixa[] = []

export const SIMULATED_CAIXA_IDS = new Set([
  'CX-108',
  'CX-102',
  'CX-98',
  'CX-94',
  'CX-19',
  'CX-11',
  'CX-1',
])

export function isSimulatedCaixaRecord(c: any): boolean {
  if (!c || typeof c !== 'object') return false
  const id = String(c.id || '').trim()
  if (!SIMULATED_CAIXA_IDS.has(id)) return false
  // Os registros simulados originais tinham exatamente IDs estáticos CX-108..CX-1 e histórico HCX-*-1
  const firstHistId = String(c.historico?.[0]?.id || '')
  if (/^HCX-\d+-1$/.test(firstHistId)) return true
  return true
}


// ─── MOVIMENTAÇÕES FINANCEIRAS ─────────────────────────────────────
export type TipoMovimentacao = 'receita' | 'despesa'
export type TipoDocumento = 'NF' | 'NFe' | 'REC' | 'DUP' | 'CHQ' | 'BOL' | 'PIX' | 'TED' | 'DOC' | 'OUTRO'

export interface MovimentacaoManual {
  id: string
  caixaId: string               // ID do caixa aberto
  tipo: TipoMovimentacao
  fornecedorId: string          // '' se receita/sem fornecedor
  fornecedorNome: string
  descricao: string
  dataLancamento: string        // YYYY-MM-DD
  dataMovimento: string         // YYYY-MM-DD (recebimento ou pagamento)
  valor: number
  planoContasId: string
  planoContasDesc: string
  tipoDocumento: TipoDocumento
  numeroDocumento: string
  dataEmissao: string
  compensadoBanco: boolean
  observacoes: string
  criadoEm: string
  editadoEm: string
  /** Origem automática — diferencia de lançamentos manuais */
  origem?: 'baixa_aluno' | 'baixa_pagar' | 'baixa_receber' | 'manual'
  /** Ref. ao documento de origem (codBaixa, id da conta, etc.) */
  referenciaId?: string
}

export interface MovCaixaItem {
  id: string
  tipo: 'entrada' | 'saida' | 'sangria' | 'suprimento'
  descricao: string
  valor: number
  hora: string
  operador: string
  planoContas?: string
  compensadoBanco?: string
  caixaId?: string
  /** Origem automática do lançamento (diferencia de lançamentos manuais) */
  origem?: 'baixa_aluno' | 'baixa_pagar' | 'baixa_receber' | 'manual'
  /** Referência ao documento de origem (ex: codBaixa, id da conta) */
  referenciaId?: string
}

export interface CaixaAberta {
  id: string
  codigo?: string
  nomeCaixa?: string
  dataAbertura: string
  horaAbertura: string
  operador: string
  unidade?: string
  saldoInicial: number
  movimentacoes: MovCaixaItem[]
  fechado: boolean
  horaFechamento?: string
  saldoFinal?: number
  baixaOutroUsuario?: boolean
}


export interface FornecedorCad {
  id: string
  codigo: string
  razaoSocial: string
  nomeFantasia: string
  cnpj: string
  cpf: string
  tipo: 'juridico' | 'fisico'
  categoria: string
  email: string
  telefone: string
  celular: string
  cep: string
  logradouro: string
  numero: string
  complemento: string
  bairro: string
  cidade: string
  uf: string
  planoContasId?: string
  banco: string
  agencia: string
  conta: string
  situacao: 'ativo' | 'inativo'
  observacoes: string
  createdAt: string
}

export interface ConfigCalendarioLetivo {
  id: string
  ano: number | string
  totalDiasLetivos?: number    // padrão 200 (LDB)
  frequenciaMinima?: number    // % padrão 75
  dataInicio?: string          // YYYY-MM-DD
  dataFim?: string
  observacoes?: string
  createdAt?: string
  status?: string              // Aberto, Encerrado
  criadoEm?: string
  isVigente?: boolean
}

export interface Advertencia {
  id: string
  funcionarioId: string
  funcionarioNome: string
  cargo: string
  departamento: string
  tipo: 'verbal' | 'escrita' | 'suspensao' | 'demissao_causa'
  motivo: string
  descricao: string
  data: string
  medidaAplicada: string
  testemunhas: string
  responsavelRH: string
  ciente: boolean
  dataCiencia: string | null
  status: 'rascunho' | 'emitida' | 'ciente' | 'encerrada'
  createdAt: string
}

export interface LogAdiantamento {
  id: string
  dataHora: string
  acao: string
  usuario: string
  observacao?: string
}

export interface ParcelaAdiantamento {
  id: string
  numero: number
  valor: number
  vencimento: string
  dataPagamento: string | null
  status: 'pendente' | 'programada' | 'paga' | 'descontada' | 'vencida' | 'renegociada' | 'cancelada'
  formaQuitacao: string
  responsavel: string
  observacao?: string
}

export interface Adiantamento {
  id: string
  funcionarioId: string
  funcionarioNome: string
  matricula: string
  cargo: string
  setor: string
  unidade: string
  salarioAtual: number
  dataSolicitacao: string
  dataLiberacao: string | null
  competenciaRef: string
  valorTotal: number
  quantidadeParcelas: number
  primeiraData: string
  tipoLancamento: 'salarial' | 'extraordinario' | 'emprestimo' | 'outro'
  motivo: string
  formaQuitacao: 'desconto_folha' | 'manual' | 'misto' | 'outro'
  status: 'pendente' | 'aprovado' | 'pago_liberado' | 'em_andamento' | 'parcialmente_quitado' | 'quitado' | 'vencido' | 'cancelado'
  responsavelLancamento: string
  aprovador?: string
  dataAprovacao?: string
  aprovacaoObs?: string
  parcelas: ParcelaAdiantamento[]
  logs: LogAdiantamento[]
  createdAt: string
  updatedAt: string
}

export interface SystemLog {
  id: string
  dataHora: string
  usuarioNome: string
  perfil: string
  modulo: string
  acao: string
  registroId?: string
  nomeRelacionado?: string
  descricao: string
  status: 'sucesso' | 'falha' | 'alerta' | 'bloqueada'
  ip?: string
  origem: 'sistema' | 'app' | 'integracao' | 'api'
  detalhesAntes?: any
  detalhesDepois?: any
}

// ─── localStorage keys ────────────────────────────────────────────
const KEYS = {
  version: 'edu-data-version',
  alunos: 'edu-data-alunos',
  turmas: 'edu-data-turmas',
  funcionarios: 'edu-data-funcionarios',
  leads: 'edu-data-leads',
  titulos: 'edu-data-titulos',
  contasPagar: 'edu-data-contas-pagar',
  agendamentos: 'edu-data-agendamentos',
  comunicados: 'edu-data-comunicados',
  tarefas: 'edu-data-tarefas',
  mantenedores: 'edu-data-mantenedores',
  eventosAgenda: 'edu-data-eventos-agenda',
  rotinaItems: 'edu-data-rotina-items',
  autorizacoes: 'edu-data-autorizacoes',
  momentos: 'edu-data-momentos',
  enquetes: 'edu-data-enquetes',
  ocorrencias: 'edu-data-ocorrencias',
  transferencias: 'edu-data-transferencias',
  frequencias: 'edu-data-frequencias',
  lancamentosNota: 'edu-data-lancamentos-nota',
  perfis: 'edu-sys-perfis',
  // Config Pedagógico
    // Novas Configs
  cfgTurnos: 'edu-cfg-turnos',
  cfgSituacaoAluno: 'edu-cfg-situacao-aluno',
  cfgGruposAlunos: 'edu-cfg-grupos-alunos',
  cfgDisciplinas: 'edu-cfg-disciplinas',
  cfgNiveisEnsino: 'edu-cfg-niveis-ensino',
  cfgSeries: 'edu-cfg-series',
  cfgTiposOcorrencia: 'edu-cfg-tipos-ocorrencia',
  cfgGruposAvaliacao: 'edu-cfg-grupos-avaliacao',
  cfgArredondamentos: 'edu-cfg-arredondamentos',
  cfgEsquemasAvaliacao: 'edu-cfg-esquemas-avaliacao',
  esquemaNota: 'edu-cfg-esquema-nota',
  cfgFormulasNotas: 'edu-cfg-formulas-notas',
  // Config Financeiro
  cfgMetodosPagamento: 'edu-cfg-metodos-pagamento',
  cfgCartoes: 'edu-cfg-cartoes',
  cfgEventos: 'edu-cfg-eventos-fin',
  cfgGruposDesconto: 'edu-cfg-grupos-desconto',
  cfgPadroesPagamento: 'edu-cfg-padroes-pagamento',
  cfgPlanoContas: 'edu-cfg-plano-contas',
  cfgCentrosCusto: 'edu-cfg-centros-custo',
  cfgTiposDocumento: 'edu-cfg-tipos-documento',
  cfgConvenios: 'edu-cfg-convenios',

  // Operações
  cfgCalendarioLetivo: 'edu-cfg-calendario-letivo',
  movimentacoesManuais: 'edu-op-movimentacoes',
  caixasAbertos: 'edu-op-caixas',
  fornecedoresCad: 'edu-op-fornecedores',
  advertencias: 'edu-rh-advertencias',
  adiantamentos: 'edu-rh-adiantamentos',
  systemLogs: 'edu-data-system-logs',
}

// ─── Padrões de Níveis de Ensino MEC ─────────────────────────────
const mkSeries = (items: { codigo: string; nome: string }[]): SerieEnsino[] =>
  items.map((item, i) => ({ id: `S${i+1}`, codigo: item.codigo, nome: item.nome, ordem: i + 1, ativo: true }))

const NIVEIS_DEFAULT: ConfigNivelEnsino[] = [
  { id: 'NEI',  codigo: 'EI',  nome: 'Educação Infantil',           faixaEtaria: '0–5 anos',   duracaoAnos: 5, situacao: 'ativo', unidadeIds: [], series: mkSeries([
    { codigo: 'EI01', nome: 'Berçário' }, { codigo: 'EI02', nome: 'Maternal I' }, { codigo: 'EI03', nome: 'Maternal II' }, { codigo: 'EI04', nome: 'Jardim' }, { codigo: 'EI05', nome: 'Pré-Escola' },
  ]), createdAt: new Date().toISOString() },
  { id: 'NEF1', codigo: 'EF1', nome: 'Ensino Fundamental I',         faixaEtaria: '6–10 anos',  duracaoAnos: 5, situacao: 'ativo', unidadeIds: [], series: mkSeries([
    { codigo: 'EF101', nome: '1º Ano' }, { codigo: 'EF102', nome: '2º Ano' }, { codigo: 'EF103', nome: '3º Ano' }, { codigo: 'EF104', nome: '4º Ano' }, { codigo: 'EF105', nome: '5º Ano' },
  ]), createdAt: new Date().toISOString() },
  { id: 'NEF2', codigo: 'EF2', nome: 'Ensino Fundamental II',        faixaEtaria: '11–14 anos', duracaoAnos: 4, situacao: 'ativo', unidadeIds: [], series: mkSeries([
    { codigo: 'EF206', nome: '6º Ano' }, { codigo: 'EF207', nome: '7º Ano' }, { codigo: 'EF208', nome: '8º Ano' }, { codigo: 'EF209', nome: '9º Ano' },
  ]), createdAt: new Date().toISOString() },
  { id: 'NEM',  codigo: 'EM',  nome: 'Ensino Médio',                 faixaEtaria: '15–17 anos', duracaoAnos: 3, situacao: 'ativo', unidadeIds: [], series: mkSeries([
    { codigo: 'EM01', nome: '1ª Série' }, { codigo: 'EM02', nome: '2ª Série' }, { codigo: 'EM03', nome: '3ª Série' },
  ]), createdAt: new Date().toISOString() },
  { id: 'NEJA', codigo: 'EJA', nome: 'Educação de Jovens e Adultos', faixaEtaria: '18+ anos',   duracaoAnos: 3, situacao: 'ativo', unidadeIds: [], series: mkSeries([
    { codigo: 'EJA01', nome: 'Fase I' }, { codigo: 'EJA02', nome: 'Fase II' }, { codigo: 'EJA03', nome: 'Fase III' },
  ]), createdAt: new Date().toISOString() },
]



// ─── Context interface ────────────────────────────────────────────
type Setter<T> = (v: T | ((p: T) => T)) => void


const TURNOS_DEFAULT: ConfigTurno[] = [
  { id: 'T1', codigo: 'MN', nome: 'Matutino', horarioInicio: '07:00', horarioFim: '12:00', situacao: 'ativo', createdAt: new Date().toISOString() },
  { id: 'T2', codigo: 'TD', nome: 'Vespertino', horarioInicio: '13:00', horarioFim: '18:00', situacao: 'ativo', createdAt: new Date().toISOString() },
  { id: 'T5', codigo: 'II', nome: 'Integral/Intermediário', horarioInicio: '08:00', horarioFim: '17:00', situacao: 'ativo', createdAt: new Date().toISOString() },
]

const SITUACOES_DEFAULT: ConfigSituacaoAluno[] = [
  { id: 'S1',  codigo: 'APR', nome: 'Aprovado',            tipo: 'Historico',   situacao: 'ativo',   matriculaAtiva: false, createdAt: new Date().toISOString() },
  { id: 'S2',  codigo: 'APP', nome: 'Aprovado com P/P',   tipo: 'Historico',   situacao: 'ativo',   matriculaAtiva: false, createdAt: new Date().toISOString() },
  { id: 'S3',  codigo: 'CON', nome: 'Concluído',           tipo: 'Historico',   situacao: 'ativo',   matriculaAtiva: false, createdAt: new Date().toISOString() },
  { id: 'S4',  codigo: 'CUR', nome: 'Cursando',            tipo: 'Ativo',       situacao: 'ativo',   matriculaAtiva: true,  createdAt: new Date().toISOString() },
  { id: 'S5',  codigo: 'DES', nome: 'Desistente',          tipo: 'Inativo',     situacao: 'ativo',   matriculaAtiva: false, createdAt: new Date().toISOString() },
  { id: 'S6',  codigo: 'CAN', nome: 'Matrícula cancelada', tipo: 'Cancelado',   situacao: 'ativo',   matriculaAtiva: false, createdAt: new Date().toISOString() },
  { id: 'S7',  codigo: 'TRA', nome: 'Matrícula trancada',  tipo: 'Inativo',     situacao: 'ativo',   matriculaAtiva: false, createdAt: new Date().toISOString() },
  { id: 'S8',  codigo: 'REM', nome: 'Remanejado',          tipo: 'Transferido', situacao: 'ativo',   matriculaAtiva: false, createdAt: new Date().toISOString() },
  { id: 'S9',  codigo: 'REP', nome: 'Reprovado',           tipo: 'Historico',   situacao: 'ativo',   matriculaAtiva: false, createdAt: new Date().toISOString() },
  { id: 'S10', codigo: 'RPF', nome: 'Reprovado por falta', tipo: 'Historico',   situacao: 'ativo',   matriculaAtiva: false, createdAt: new Date().toISOString() },
  { id: 'S11', codigo: 'TRF', nome: 'Transferido',         tipo: 'Transferido', situacao: 'ativo',   matriculaAtiva: false, createdAt: new Date().toISOString() },
  { id: 'S12', codigo: 'PC',  nome: 'Prog. Continuada',    tipo: 'Ativo',       situacao: 'ativo',   matriculaAtiva: true,  createdAt: new Date().toISOString() },
]

const GRUPOS_ALUNOS_DEFAULT: ConfigGrupoAluno[] = [
  { id: 'GA1', codigo: 'REG', nome: 'Alunos Regulares', descricao: 'Alunos pagantes sem nenhum tipo de benefício.', situacao: 'ativo', createdAt: new Date().toISOString() },
  { id: 'GA2', codigo: 'B100', nome: 'Bolsistas 100%', descricao: 'Alunos com bolsa integral.', situacao: 'ativo', createdAt: new Date().toISOString() },
  { id: 'GA3', codigo: 'B50', nome: 'Bolsistas 50%', descricao: 'Alunos com bolsa parcial de 50%.', situacao: 'ativo', createdAt: new Date().toISOString() },
  { id: 'GA4', codigo: 'BOL_ESP', nome: 'Bolsa Atleta', descricao: 'Alunos que possuem bolsa por desempenho esportivo.', situacao: 'ativo', createdAt: new Date().toISOString() },
  { id: 'GA5', codigo: 'FUNC', nome: 'Filhos de Funcionários', descricao: 'Dependentes diretos de colaboradores da escola.', situacao: 'ativo', createdAt: new Date().toISOString() },
  { id: 'GA6', codigo: 'IRM', nome: 'Desconto Irmãos', descricao: 'Alunos que recebem desconto por possuírem familiares matriculados.', situacao: 'ativo', createdAt: new Date().toISOString() },
  { id: 'GA7', codigo: 'CONV', nome: 'Convênios Empresariais', descricao: 'Matrículas oriundas de parcerias com corporações.', situacao: 'ativo', createdAt: new Date().toISOString() },
  { id: 'GA8', prep: 'Especial', codigo: 'AEE', nome: 'Atendimento Educacional Especializado (AEE)', descricao: 'Alunos com necessidades educacionais especiais.', situacao: 'ativo', createdAt: new Date().toISOString() },
].map(({ prep, ...rest }) => rest as ConfigGrupoAluno)

const DISCIPLINAS_DEFAULT: ConfigDisciplina[] = [
  { id: 'D1', codigo: 'MAT001', nome: 'Matemática', cargaHoraria: 5, niveisEnsino: ['EI','EF1','EF2','EM','EJA'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D2', codigo: 'LP001', nome: 'Língua Portuguesa', cargaHoraria: 5, niveisEnsino: ['EI','EF1','EF2','EM','EJA'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D3', codigo: 'CIE001', nome: 'Ciências', cargaHoraria: 3, niveisEnsino: ['EF1','EF2'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D4', codigo: 'HIS001', nome: 'História', cargaHoraria: 3, niveisEnsino: ['EF1','EF2','EM','EJA'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D5', codigo: 'GEO001', nome: 'Geografia', cargaHoraria: 3, niveisEnsino: ['EF1','EF2','EM','EJA'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D6', codigo: 'FIS001', nome: 'Física', cargaHoraria: 3, niveisEnsino: ['EM','EJA'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D7', codigo: 'QUI001', nome: 'Química', cargaHoraria: 3, niveisEnsino: ['EM','EJA'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D8', codigo: 'BIO001', nome: 'Biologia', cargaHoraria: 3, niveisEnsino: ['EM','EJA'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D9', codigo: 'ART001', nome: 'Artes', cargaHoraria: 2, niveisEnsino: ['EI','EF1','EF2','EM','EJA'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D10', codigo: 'EDF001', nome: 'Educação Física', cargaHoraria: 2, niveisEnsino: ['EI','EF1','EF2','EM','EJA'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D11', codigo: 'ING001', nome: 'Inglês', cargaHoraria: 2, niveisEnsino: ['EF2','EM','EJA'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D12', codigo: 'FIL001', nome: 'Filosofia', cargaHoraria: 2, niveisEnsino: ['EM'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D13', codigo: 'SOC001', nome: 'Sociologia', cargaHoraria: 2, niveisEnsino: ['EM'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D14', codigo: 'NTR001', nome: 'Natureza e Sociedade', cargaHoraria: 2, niveisEnsino: ['EI'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
  { id: 'D15', codigo: 'MVT001', nome: 'Movimento', cargaHoraria: 2, niveisEnsino: ['EI'], obrigatoria: true, situacao: 'ativa', createdAt: new Date().toISOString() },
]

export const TIPOS_OCORRENCIA_DEFAULT: ConfigTipoOcorrencia[] = [
  { id: 'TO1', codigo: '1', descricao: 'Indisciplina em sala de aula', gravidade: 'media', notificarResponsavel: true, pontosEscalonamento: 3, situacao: 'ativo', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'TO2', codigo: '2', descricao: 'Atraso recorrente', gravidade: 'leve', notificarResponsavel: false, pontosEscalonamento: 2, situacao: 'ativo', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'TO3', codigo: '3', descricao: 'Bullying / Cyberbullying', gravidade: 'grave', notificarResponsavel: true, pontosEscalonamento: 1, situacao: 'ativo', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'TO4', codigo: '4', descricao: 'Agressão física (Briga)', gravidade: 'grave', notificarResponsavel: true, pontosEscalonamento: 0, situacao: 'ativo', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'TO5', codigo: '5', descricao: 'Uso de celular não autorizado', gravidade: 'leve', notificarResponsavel: false, pontosEscalonamento: 2, situacao: 'ativo', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'TO6', codigo: '6', descricao: 'Desrespeito ao professor/funcionário', gravidade: 'media', notificarResponsavel: true, pontosEscalonamento: 3, situacao: 'ativo', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'TO7', codigo: '7', descricao: 'Dano ao patrimônio escolar', gravidade: 'grave', notificarResponsavel: true, pontosEscalonamento: 1, situacao: 'ativo', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'TO8', codigo: '8', descricao: 'Evasão de aula / Matada', gravidade: 'media', notificarResponsavel: true, pontosEscalonamento: 2, situacao: 'ativo', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'TO9', codigo: '9', descricao: 'Linguagem inadequada', gravidade: 'leve', notificarResponsavel: false, pontosEscalonamento: 3, situacao: 'ativo', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'TO10', codigo: '10', descricao: 'Porte de objetos proibidos', gravidade: 'grave', notificarResponsavel: true, pontosEscalonamento: 0, situacao: 'ativo', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'TO11', codigo: '11', descricao: 'Advertência Verbal', gravidade: 'leve', notificarResponsavel: true, pontosEscalonamento: 1, situacao: 'ativo', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'TO12', codigo: '12', descricao: 'Advertência Escrita', gravidade: 'media', notificarResponsavel: true, pontosEscalonamento: 3, situacao: 'ativo', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'TO13', codigo: '13', descricao: 'Suspensão', gravidade: 'grave', notificarResponsavel: true, pontosEscalonamento: 5, situacao: 'ativo', createdAt: '2026-01-01T00:00:00.000Z' },
]

export interface UnidadeFiscal {
  id: string
  nome: string
  cnpj: string
  inscricaoMunicipal: string
  cnae: string
  municipio: string
  codigoMunicipio?: string    // Código IBGE do município
  uf?: string
  ambiente: 'homologacao' | 'producao'
  serieNF: string
  aliquota: number
  tributacao: string
  situacao: 'ativo' | 'inativo'
  createdAt: string
  // ── Provedor NFS-e ──────────────────────────────────────────────────────────
  provedor?: 'nfeio' | 'enotas' | 'tecnospeed' | 'abrasf' | 'mock'
  apiKey?: string             // API Key do provedor intermediário
  apiSecret?: string          // Secret (eNotas, Tecnospeed)
  companyId?: string          // Company ID no provedor (NFE.io usa CNPJ ou ID)
  urlWebservice?: string      // URL do webservice SOAP (modo direto ABRASF)
  // ── Numeração RPS ───────────────────────────────────────────────────────────
  proximoRps?: number         // Próximo número de RPS a emitir
  serieRps?: string           // Série do RPS (ex: "A")
  // ── Email prestador ─────────────────────────────────────────────────────────
  email?: string
  telefone?: string
  logradouro?: string
  numero?: string
  complemento?: string
  bairro?: string
  cep?: string
}

export interface NotaFiscal {
  id: string
  unidadeId: string
  numero: string              // Número oficial da NFS-e (retornado pela prefeitura)
  rpsNumero?: string          // Número do RPS enviado
  rpsSerie?: string           // Série do RPS
  aluno: string
  responsavel: string
  tomadorCpfCnpj?: string     // CPF/CNPJ do tomador
  valor: number
  competencia: string
  dataEmissao: string
  status: 'emitida' | 'pendente' | 'processando' | 'cancelada' | 'erro'
  chave?: string              // Chave de autenticação da NFS-e
  chaveNFSe?: string          // Código de verificação da prefeitura
  protocolo?: string          // Protocolo de transmissão
  tituloId?: string
  // ── Resposta da API ─────────────────────────────────────────────────────────
  provedorId?: string         // ID interno do registro no provedor intermediário
  xmlRps?: string             // XML do RPS enviado
  xmlRetorno?: string         // XML de retorno da prefeitura
  erroDescricao?: string      // Descrição do erro se status=erro
  erroCorrecao?: string       // Sugestão de correção
  linkVisualizacao?: string   // URL para visualizar NFS-e no portal da prefeitura
  linkDownloadPdf?: string    // URL para download do PDF oficial
}

interface DataState {
  alunos: Aluno[]; setAlunos: Setter<Aluno[]>
  turmas: Turma[]; setTurmas: Setter<Turma[]>; turmasLoading?: boolean
  funcionarios: Funcionario[]; setFuncionarios: Setter<Funcionario[]>
  leads: Lead[]; setLeads: Setter<Lead[]>
  titulos: Titulo[]; setTitulos: Setter<Titulo[]>
  contasPagar: ContaPagar[]; setContasPagar: Setter<ContaPagar[]>
  
  comunicados: Comunicado[]; setComunicados: Setter<Comunicado[]>
  tarefas: Tarefa[]; setTarefas: Setter<Tarefa[]>
  mantenedores: Mantenedor[]; setMantenedores: Setter<Mantenedor[]>
  eventosAgenda: EventoAgenda[]; setEventosAgenda: Setter<EventoAgenda[]>; setLocalEventosAgenda?: Setter<EventoAgenda[]>
  ocorrencias: Ocorrencia[]; setOcorrencias: Setter<Ocorrencia[]>
  transferencias: Transferencia[]; setTransferencias: Setter<Transferencia[]>
  frequencias: RegistroFrequencia[]; setFrequencias: Setter<RegistroFrequencia[]>
  lancamentosNota: LancamentoNota[]; setLancamentosNota: Setter<LancamentoNota[]>
  // Config Pedagógico
  cfgTurnos: ConfigTurno[]; setCfgTurnos: Setter<ConfigTurno[]>
  cfgSituacaoAluno: ConfigSituacaoAluno[]; setCfgSituacaoAluno: Setter<ConfigSituacaoAluno[]>
  cfgGruposAlunos: ConfigGrupoAluno[]; setCfgGruposAlunos: Setter<ConfigGrupoAluno[]>
  cfgDisciplinas: ConfigDisciplina[]; setCfgDisciplinas: Setter<ConfigDisciplina[]>
  cfgNiveisEnsino: ConfigNivelEnsino[]; setCfgNiveisEnsino: Setter<ConfigNivelEnsino[]>
  cfgSeries: ConfigSerie[]; setCfgSeries: Setter<ConfigSerie[]>
  cfgTiposOcorrencia: ConfigTipoOcorrencia[]; setCfgTiposOcorrencia: Setter<ConfigTipoOcorrencia[]>
  cfgGruposAvaliacao: ConfigGrupoAvaliacao[]; setCfgGruposAvaliacao: Setter<ConfigGrupoAvaliacao[]>
  cfgArredondamentos: ConfigArredondamento[]; setCfgArredondamentos: Setter<ConfigArredondamento[]>
  cfgEsquemasAvaliacao: ConfigEsquemaAvaliacao[]; setCfgEsquemasAvaliacao: Setter<ConfigEsquemaAvaliacao[]>
  esquemaNota: EsquemaNota[]; setEsquemaNota: Setter<EsquemaNota[]>
  cfgFormulasNotas: FormulaNotas[]; setCfgFormulasNotas: Setter<FormulaNotas[]>
  // Config Financeiro
  cfgMetodosPagamento: MetodoPagamento[]; setCfgMetodosPagamento: Setter<MetodoPagamento[]>
  cfgCartoes: ConfigCartao[]; setCfgCartoes: Setter<ConfigCartao[]>
  cfgEventos: ConfigEvento[]; setCfgEventos: Setter<ConfigEvento[]>
  cfgGruposDesconto: ConfigGrupoDesconto[]; setCfgGruposDesconto: Setter<ConfigGrupoDesconto[]>
  cfgPadroesPagamento: ConfigPadraoPagamento[]; setCfgPadroesPagamento: Setter<ConfigPadraoPagamento[]>
  cfgPlanoContas: ConfigPlanoContas[]; setCfgPlanoContas: Setter<ConfigPlanoContas[]>
  cfgCentrosCusto: ConfigCentroCusto[]; setCfgCentrosCusto: Setter<ConfigCentroCusto[]>
  cfgCaixas: ConfigCaixa[]; setCfgCaixas: Setter<ConfigCaixa[]>
  cfgTiposDocumento: ConfigTipoDocumento[]; setCfgTiposDocumento: Setter<ConfigTipoDocumento[]>
  cfgConvenios: ConfigConvenio[]; setCfgConvenios: Setter<ConfigConvenio[]>
  cfgCalendarioLetivo: ConfigCalendarioLetivo[]; setCfgCalendarioLetivo: Setter<ConfigCalendarioLetivo[]>
  // Operações Financeiras
  movimentacoesManuais: MovimentacaoManual[]; setMovimentacoesManuais: Setter<MovimentacaoManual[]>
  caixasAbertos: CaixaAberta[]; setCaixasAbertos: Setter<CaixaAberta[]>
  notasFiscais: NotaFiscal[]; setNotasFiscais: Setter<NotaFiscal[]>
  // RH
  advertencias: Advertencia[]; setAdvertencias: Setter<Advertencia[]>
  adiantamentos: Adiantamento[]; setAdiantamentos: Setter<Adiantamento[]>
  wipeAll: () => void
  logSystemAction: (modulo: string, acao: string, descricao: string, payload?: any) => void
  // Enriquecimento Censitário
  perfis: Perfil[]; setPerfis: Setter<Perfil[]>
  perfisLoading: boolean
}

export const DEFAULT_PERFIS: Perfil[] = [
  { id: 'P1', nome: 'Diretor Geral', cor: '#ef4444', descricao: 'Acesso total ao sistema', permissoes: ['principal','matriculas','/matriculas/digital','/matriculas/valores','/matriculas/negociacoes','/matriculas/conciliacao-isaac','atendimento-ia','/atendimento-ia','/atendimento-ia/crm','/atendimento-ia/visitas','/atendimento-ia/conhecimento','/atendimento-ia/campanhas','/atendimento-ia/simulador','/atendimento-ia/analytics','/atendimento-ia/configuracoes','agenda-digital','academico','financeiro','rh','crm','portaria','administrativo','/administrativo/gerador-horario','/administrativo/validacao','bi','relatorios','multiUnidades','configuracoes','/dashboard','/alertas','/tarefas','/calendario','/agenda-digital','/academico/alunos','/academico/alunos/ficha','/academico/responsaveis','/academico/transferencias','/crm/rematricula','/academico/turmas','/academico/grade','/academico/ensalamento','/academico/frequencia','/academico/notas','/academico/ata-resultados','/academico/ocorrencias','/academico/conselho','/secretaria/documentos','/secretaria','/financeiro/receber','/financeiro/inadimplencia','/financeiro/renegociacao','/financeiro/pagar','/financeiro/movimentacoes','/financeiro/boletos','/financeiro/nf','/financeiro/banking','/financeiro/dre','/financeiro/custos','/rh/funcionarios','/rh/folha','/rh/adiantamentos','/rh/ponto','/rh/ferias','/rh/advertencias','/crm/leads','/crm/agendamentos','/crm/retencao','/painel-tablet','/saida-alunos/monitor','/saida-alunos/chamadas','/saida-alunos/anunciar','/saida-alunos/relatorios','/saida-alunos/configuracoes','/administrativo/demonstracao-relatorios','/administrativo/fornecedores','/administrativo/caixa','/administrativo/patrimonio','/administrativo/almoxarifado','/administrativo/pedidos-livros','/administrativo/manutencao','/administrativo/declaracao-irpf','/configuracoes/pedagogico/turnos','/configuracoes/pedagogico/situacao-aluno','/configuracoes/pedagogico/grupo-alunos','/configuracoes/pedagogico/disciplinas','/configuracoes/pedagogico/niveis-ensino','/configuracoes/pedagogico/tipo-ocorrencias','/configuracoes/pedagogico/horario','/configuracoes/pedagogico/documentos','/configuracoes/financeiro/caixas','/configuracoes/financeiro/caixa','/configuracoes/financeiro/centro-custo','/configuracoes/financeiro/cartoes','/configuracoes/financeiro/eventos','/configuracoes/financeiro/grupo-desconto','/configuracoes/financeiro/metodos-pagamento','/configuracoes/financeiro/padrao-pagamento','/configuracoes/financeiro/plano-contas','/configuracoes/financeiro/tipo-documentos','/configuracoes/financeiro/dre-config','/bi','/relatorios/mec','/configuracoes/unidades','/configuracoes/usuarios','/configuracoes/integracoes','/configuracoes','/configuracoes/logs','/ajuda','simulados','/simulados','provas-online','/provas-online','credimpacto','/credimpacto'] },
  { id: 'P2', nome: 'Coordenador', cor: '#f59e0b', descricao: 'Área pedagógica e RH', permissoes: ['dashboard','/dashboard','/alertas','/tarefas','/calendario','principal','matriculas','/matriculas/digital','/matriculas/valores','/matriculas/negociacoes','/matriculas/conciliacao-isaac','atendimento-ia','/atendimento-ia','/atendimento-ia/crm','/atendimento-ia/visitas','/atendimento-ia/conhecimento','/atendimento-ia/simulador','/atendimento-ia/analytics','academico','/academico/alunos','/academico/alunos/ficha','/academico/responsaveis','/academico/transferencias','/academico/turmas','/academico/grade','/academico/ensalamento','/academico/frequencia','/academico/notas','/academico/ata-resultados','/academico/ocorrencias','/academico/conselho','/secretaria/documentos','/secretaria','/administrativo/gerador-horario','/administrativo/validacao','rh','/rh/funcionarios','/rh/folha','/rh/adiantamentos','/rh/ponto','/rh/ferias','/rh/advertencias','agenda-digital','/agenda-digital','simulados','/simulados','/saida-alunos/anunciar','provas-online','/provas-online','credimpacto','/credimpacto'] },
  { id: 'P3', nome: 'Secretária', cor: '#3b82f6', descricao: 'Secretaria e acadêmico', permissoes: ['dashboard','/dashboard','/alertas','/tarefas','/calendario','principal','matriculas','/matriculas/digital','/matriculas/valores','/matriculas/negociacoes','/matriculas/conciliacao-isaac','atendimento-ia','/atendimento-ia','/atendimento-ia/crm','/atendimento-ia/visitas','/atendimento-ia/conhecimento','/atendimento-ia/campanhas','academico','/academico/alunos','/academico/alunos/ficha','/academico/responsaveis','/academico/transferencias','/academico/turmas','/academico/grade','/academico/ensalamento','/academico/frequencia','/academico/notas','/academico/ata-resultados','/academico/ocorrencias','/academico/conselho','/secretaria/documentos','/secretaria','/administrativo/declaracao-irpf','/administrativo/gerador-horario','/administrativo/validacao','agenda-digital','/agenda-digital','provas-online','/provas-online','credimpacto','/credimpacto'] },
  { id: 'P4', nome: 'Professor', cor: '#10b981', descricao: 'Diário, notas e frequência', permissoes: ['dashboard','/dashboard','/alertas','/tarefas','/calendario','principal','academico','/academico/frequencia','/academico/notas','/academico/ocorrencias','/academico/grade','agenda-digital','/agenda-digital','simulados','/simulados','provas-online','/provas-online','credimpacto','/credimpacto'] },
  { id: 'P5', nome: 'Financeiro', cor: '#8b5cf6', descricao: 'Módulo financeiro e relatórios', permissoes: ['dashboard','/dashboard','/alertas','/tarefas','/calendario','principal','matriculas','/matriculas/digital','/matriculas/valores','/matriculas/negociacoes','/matriculas/conciliacao-isaac','financeiro','/financeiro/receber','/financeiro/inadimplencia','/financeiro/renegociacao','/financeiro/pagar','/financeiro/movimentacoes','/financeiro/boletos','/financeiro/nf','/financeiro/banking','/financeiro/dre','/financeiro/custos','/configuracoes/financeiro/caixas','/configuracoes/financeiro/caixa','/configuracoes/financeiro/centro-custo','/configuracoes/financeiro/plano-contas','/configuracoes/financeiro/eventos','/configuracoes/financeiro/cartoes','/configuracoes/financeiro/metodos-pagamento','/configuracoes/financeiro/tipo-documentos','/configuracoes/financeiro/grupo-desconto','/configuracoes/financeiro/padrao-pagamento','/administrativo/declaracao-irpf','/administrativo/validacao','relatorios','/bi','/relatorios/mec','agenda-digital','/agenda-digital','credimpacto','/credimpacto'] },
  { id: 'P6', nome: 'Portaria & Segurança', cor: '#64748b', descricao: 'Controle de acesso e saída', permissoes: ['dashboard','/dashboard','/alertas','/tarefas','/calendario','principal','portaria','/painel-tablet','/saida-alunos/monitor','/saida-alunos/chamadas','/saida-alunos/anunciar','/saida-alunos/relatorios','/saida-alunos/configuracoes','agenda-digital','/agenda-digital','credimpacto','/credimpacto'] },
  { id: 'P7', nome: 'Administrador', cor: '#4b5563', descricao: 'Acesso administrativo completo', permissoes: ['principal','matriculas','/matriculas/digital','/matriculas/valores','/matriculas/negociacoes','/matriculas/conciliacao-isaac','agenda-digital','academico','financeiro','rh','crm','portaria','administrativo','/administrativo/gerador-horario','/administrativo/declaracao-irpf','/administrativo/validacao','bi','relatorios','multiUnidades','configuracoes','/configuracoes/financeiro/caixas','/configuracoes/financeiro/caixa','/configuracoes/financeiro/centro-custo','/dashboard','/alertas','/tarefas','/calendario','/agenda-digital','simulados','/simulados','/saida-alunos/anunciar','provas-online','/provas-online','credimpacto','/credimpacto'] },
  { id: 'P8', nome: 'TI', cor: '#1e3a8a', descricao: 'Suporte e gerenciamento de TI', permissoes: ['principal','matriculas','/matriculas/digital','/matriculas/valores','/matriculas/negociacoes','/matriculas/conciliacao-isaac','agenda-digital','academico','financeiro','rh','crm','portaria','administrativo','/administrativo/gerador-horario','/administrativo/declaracao-irpf','/administrativo/validacao','bi','relatorios','multiUnidades','configuracoes','/configuracoes/financeiro/caixas','/configuracoes/financeiro/caixa','/configuracoes/financeiro/centro-custo','/dashboard','/alertas','/tarefas','/calendario','/agenda-digital','simulados','/simulados','/saida-alunos/anunciar','provas-online','/provas-online','credimpacto','/credimpacto'] },
]

const NOOP = () => {}

export interface GlobalDataState {
  perfis: Perfil[]; setPerfis: Setter<Perfil[]>
  perfisLoading: boolean
  loading?: boolean
  logSystemAction: (modulo: string, acao: string, descricao: string, payload?: any) => void
  wipeAll: () => void
}

export interface PedagogicoDataState {
  turmas: Turma[]; setTurmas: Setter<Turma[]>; turmasLoading?: boolean
  cfgTurnos: ConfigTurno[]; setCfgTurnos: Setter<ConfigTurno[]>
  cfgSituacaoAluno: ConfigSituacaoAluno[]; setCfgSituacaoAluno: Setter<ConfigSituacaoAluno[]>
  cfgGruposAlunos: ConfigGrupoAluno[]; setCfgGruposAlunos: Setter<ConfigGrupoAluno[]>
  cfgDisciplinas: ConfigDisciplina[]; setCfgDisciplinas: Setter<ConfigDisciplina[]>
  cfgNiveisEnsino: ConfigNivelEnsino[]; setCfgNiveisEnsino: Setter<ConfigNivelEnsino[]>
  cfgSeries: ConfigSerie[]; setCfgSeries: Setter<ConfigSerie[]>
  cfgTiposOcorrencia: ConfigTipoOcorrencia[]; setCfgTiposOcorrencia: Setter<ConfigTipoOcorrencia[]>
  cfgGruposAvaliacao: ConfigGrupoAvaliacao[]; setCfgGruposAvaliacao: Setter<ConfigGrupoAvaliacao[]>
  cfgArredondamentos: ConfigArredondamento[]; setCfgArredondamentos: Setter<ConfigArredondamento[]>
  cfgEsquemasAvaliacao: ConfigEsquemaAvaliacao[]; setCfgEsquemasAvaliacao: Setter<ConfigEsquemaAvaliacao[]>
  esquemaNota: EsquemaNota[]; setEsquemaNota: Setter<EsquemaNota[]>
  cfgFormulasNotas: FormulaNotas[]; setCfgFormulasNotas: Setter<FormulaNotas[]>
  cfgCalendarioLetivo: ConfigCalendarioLetivo[]; setCfgCalendarioLetivo: Setter<ConfigCalendarioLetivo[]>
}

export interface FinanceiroDataState {
  mantenedores: Mantenedor[]; setMantenedores: Setter<Mantenedor[]>
  cfgMetodosPagamento: MetodoPagamento[]; setCfgMetodosPagamento: Setter<MetodoPagamento[]>
  cfgCartoes: ConfigCartao[]; setCfgCartoes: Setter<ConfigCartao[]>
  cfgEventos: ConfigEvento[]; setCfgEventos: Setter<ConfigEvento[]>
  cfgGruposDesconto: ConfigGrupoDesconto[]; setCfgGruposDesconto: Setter<ConfigGrupoDesconto[]>
  cfgPadroesPagamento: ConfigPadraoPagamento[]; setCfgPadroesPagamento: Setter<ConfigPadraoPagamento[]>
  cfgPlanoContas: ConfigPlanoContas[]; setCfgPlanoContas: Setter<ConfigPlanoContas[]>
  cfgCentrosCusto: ConfigCentroCusto[]; setCfgCentrosCusto: Setter<ConfigCentroCusto[]>
  cfgCaixas: ConfigCaixa[]; setCfgCaixas: Setter<ConfigCaixa[]>
  cfgTiposDocumento: ConfigTipoDocumento[]; setCfgTiposDocumento: Setter<ConfigTipoDocumento[]>
  cfgConvenios: ConfigConvenio[]; setCfgConvenios: Setter<ConfigConvenio[]>
  movimentacoesManuais: MovimentacaoManual[]; setMovimentacoesManuais: Setter<MovimentacaoManual[]>
}

export interface OperacionalDataState {
  eventosAgenda: EventoAgenda[]; setEventosAgenda: Setter<EventoAgenda[]>; setLocalEventosAgenda?: Setter<EventoAgenda[]>
  ocorrencias: Ocorrencia[]; setOcorrencias: Setter<Ocorrencia[]>
  transferencias: Transferencia[]; setTransferencias: Setter<Transferencia[]>
  frequencias: RegistroFrequencia[]; setFrequencias: Setter<RegistroFrequencia[]>
  lancamentosNota: LancamentoNota[]; setLancamentosNota: Setter<LancamentoNota[]>
  tarefas: Tarefa[]; setTarefas: Setter<Tarefa[]>
  advertencias: Advertencia[]; setAdvertencias: Setter<Advertencia[]>
  adiantamentos: Adiantamento[]; setAdiantamentos: Setter<Adiantamento[]>
  leads: Lead[]; setLeads: Setter<Lead[]>
  comunicados: Comunicado[]; setComunicados: Setter<Comunicado[]>
}

export const GlobalContext = createContext<GlobalDataState>({} as GlobalDataState)
export const PedagogicoContext = createContext<PedagogicoDataState>({} as PedagogicoDataState)
export const FinanceiroContext = createContext<FinanceiroDataState>({} as FinanceiroDataState)
export const OperacionalContext = createContext<OperacionalDataState>({} as OperacionalDataState)

const DataContext = createContext<DataState>({
  // Arrays  — safe empty defaults to prevent .filter()/.map() crashes during initial render
  alunos: [], setAlunos: NOOP,
  turmas: [], setTurmas: NOOP, turmasLoading: false,
  funcionarios: [], setFuncionarios: NOOP,
  leads: [], setLeads: NOOP,
  titulos: [], setTitulos: NOOP,
  contasPagar: [], setContasPagar: NOOP,
  
  comunicados: [], setComunicados: NOOP,
  tarefas: [], setTarefas: NOOP,
  mantenedores: [], setMantenedores: NOOP,
  eventosAgenda: [], setEventosAgenda: NOOP, setLocalEventosAgenda: NOOP,
  rotinaItems: [], setRotinaItems: NOOP,
  autorizacoes: [], setAutorizacoes: NOOP,
  momentos: [], setMomentos: NOOP,
  enquetes: [], setEnquetes: NOOP,
  ocorrencias: [], setOcorrencias: NOOP,
  transferencias: [], setTransferencias: NOOP,
  frequencias: [], setFrequencias: NOOP,
  lancamentosNota: [], setLancamentosNota: NOOP,
  cfgTurnos: [], setCfgTurnos: NOOP,
  cfgSituacaoAluno: [], setCfgSituacaoAluno: NOOP,
  cfgGruposAlunos: [], setCfgGruposAlunos: NOOP,
  cfgDisciplinas: [], setCfgDisciplinas: NOOP,
  cfgNiveisEnsino: [], setCfgNiveisEnsino: NOOP,
  cfgSeries: [], setCfgSeries: NOOP,
  cfgTiposOcorrencia: [], setCfgTiposOcorrencia: NOOP,
  cfgGruposAvaliacao: [], setCfgGruposAvaliacao: NOOP,
  cfgArredondamentos: [], setCfgArredondamentos: NOOP,
  esquemaNota: [], setEsquemaNota: NOOP,
  cfgFormulasNotas: [], setCfgFormulasNotas: NOOP,
  cfgEsquemasAvaliacao: [], setCfgEsquemasAvaliacao: NOOP,
  cfgMetodosPagamento: [], setCfgMetodosPagamento: NOOP,
  cfgCartoes: [], setCfgCartoes: NOOP,
  cfgEventos: [], setCfgEventos: NOOP,
  cfgGruposDesconto: [], setCfgGruposDesconto: NOOP,
  cfgPadroesPagamento: [], setCfgPadroesPagamento: NOOP,
  cfgPlanoContas: [], setCfgPlanoContas: NOOP,
  cfgCentrosCusto: [], setCfgCentrosCusto: NOOP,
  cfgCaixas: [], setCfgCaixas: NOOP,
  cfgTiposDocumento: [], setCfgTiposDocumento: NOOP,
  cfgConvenios: [], setCfgConvenios: NOOP,
  cfgCalendarioLetivo: [], setCfgCalendarioLetivo: NOOP,
  movimentacoesManuais: [], setMovimentacoesManuais: NOOP,
  caixasAbertos: [], setCaixasAbertos: NOOP,
  
  unidadesFiscais: [], setUnidadesFiscais: NOOP,
  notasFiscais: [], setNotasFiscais: NOOP,
  advertencias: [], setAdvertencias: NOOP,
  adiantamentos: [], setAdiantamentos: NOOP,
  systemLogs: [], setSystemLogs: NOOP,
  perfis: [], setPerfis: NOOP,
  perfisLoading: false,
  wipeAll: NOOP,
} as unknown as DataState)

import { ADIANTAMENTOS } from './data'

export function DataProvider({ children, enabled = true }: { children: React.ReactNode; enabled?: boolean }) {
  useEffect(() => {
    const stored = localStorage.getItem(KEYS.version)
    if (stored !== DATA_VERSION) {
      // Preserve only user session — NOT perfis (needs reset to new DEFAULT_PERFIS with correct keys)
      const currentUser = localStorage.getItem('edu-current-user')
      localStorage.clear()
      localStorage.setItem(KEYS.version, DATA_VERSION)
      if (currentUser) localStorage.setItem('edu-current-user', currentUser)
      
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Boot guard: desliga flag após carregamento inicial ─────────────────────
  useEffect(() => {
    const timer = setTimeout(() => {
      isDataContextBooting = false
    }, 8000)
    return () => clearTimeout(timer)
  }, [])


  // ── DADOS PRIMÁRIOS — persistidos no Supabase ──────────────────────
  // (alunos, titulos, contas-pagar, caixas, funcionários foram desacoplados para SWR Regional nas próprias telas para não travar Context global)
  const pathname = usePathname()
  const isTarefasRoute = Boolean(
    enabled &&
    pathname &&
      (pathname.startsWith('/dashboard') ||
        pathname.startsWith('/tarefas') ||
        pathname.startsWith('/administrativo/manutencao'))
  )
  const isEventosAgendaRoute = Boolean(
    enabled &&
    pathname &&
      (pathname.startsWith('/dashboard') ||
        pathname.startsWith('/calendario') ||
        pathname.startsWith('/agenda-digital/admin'))
  )
  const isOcorrenciasRoute = Boolean(
    enabled &&
    pathname &&
      (pathname.startsWith('/dashboard') ||
        pathname.startsWith('/agenda-digital/admin'))
  )
  const isRhOrConfigRoute = Boolean(enabled && pathname && (pathname.startsWith('/rh') || pathname.startsWith('/configuracoes')))

  const [turmas, setTurmas, { loading: turmasLoading }] = useSupabaseArray<Turma>('turmas', [], { enabled })
  const [leads, setLeads] = useState<Lead[]>([])
  
  const [comunicados, setComunicados] = useState<Comunicado[]>([])
  const [tarefas, setTarefas] = useSupabaseArray<Tarefa>('tarefas', [], { enabled: isTarefasRoute })
  const [mantenedores, setMantenedores] = useSupabaseArray<Mantenedor>('configuracoes/mantenedores', [], { enabled })
  const [eventosAgenda, setEventosAgenda, { setLocal: setLocalEventosAgenda }] = useSupabaseArray<EventoAgenda>('agenda/eventos', [], { enabled: isEventosAgendaRoute })
  const [ocorrencias, setOcorrencias] = useSupabaseArray<Ocorrencia>('ocorrencias', [], { enabled: isOcorrenciasRoute })
  const [transferencias, setTransferencias] = useState<Transferencia[]>([])
  const [frequencias, setFrequencias] = useState<RegistroFrequencia[]>([])
  const [lancamentosNota, setLancamentosNota] = useState<LancamentoNota[]>([])
  // Config Pedagógico
  // ── CONFIGURAÇÕES PEDAGÓGICAS — persistidas em Supabase (tabela configuracoes) ──
  const { data: cfgTurnos, setData: setCfgTurnos } = useConfigDb<ConfigTurno>('cfgTurnos', [], { enabled })
  const { data: cfgSituacaoAluno, setData: setCfgSituacaoAluno } = useConfigDb<ConfigSituacaoAluno>('cfgSituacaoAluno', [], { enabled })
  const { data: cfgGruposAlunos, setData: setCfgGruposAlunos } = useConfigDb<ConfigGrupoAluno>('cfgGruposAlunos', [], { enabled })
  const { data: cfgDisciplinas, setData: setCfgDisciplinas } = useConfigDb<ConfigDisciplina>('cfgDisciplinas', [], { enabled })
  const { data: cfgNiveisEnsino, setData: setCfgNiveisEnsino, loading: niveisLoading } = useConfigDb<ConfigNivelEnsino>('cfgNiveisEnsino', [], { enabled })
  const { data: cfgSeries, setData: setCfgSeries, loading: seriesLoading } = useConfigDb<ConfigSerie>('cfgSeries', [], { enabled })
  const { data: cfgTiposOcorrencia, setData: setCfgTiposOcorrencia } = useConfigDb<ConfigTipoOcorrencia>('cfgTiposOcorrencia', TIPOS_OCORRENCIA_DEFAULT, { enabled })
  const { data: cfgGruposAvaliacao, setData: setCfgGruposAvaliacao } = useConfigDb<ConfigGrupoAvaliacao>('cfgGruposAvaliacao', [], { enabled })
  const { data: cfgArredondamentos, setData: setCfgArredondamentos } = useConfigDb<ConfigArredondamento>('cfgArredondamentos', [], { enabled })

  // MIGRATION / INITIALIZATION: Auto-extract independent Series from internal Niveis Ensino nested array
  // Only run AFTER both cfgSeries and cfgNiveisEnsino have finished loading from the server!
  useEffect(() => {
    if (!enabled) return
    if (!seriesLoading && !niveisLoading && cfgSeries.length === 0 && cfgNiveisEnsino.length > 0) {
      let counter = 1
      const extracted: ConfigSerie[] = []
      cfgNiveisEnsino.forEach(n => {
        if (n.series && n.series.length > 0) {
          n.series.forEach((s: any) => {
            const sequenceCode = String(counter++).padStart(2, '0')
            extracted.push({
              id: s.id || `SER-${n.id}-${sequenceCode}`,
              codigo: sequenceCode,
              nome: s.nome,
              nivelEnsinoId: n.id,
              unidadeIds: n.unidadeIds || [],
              situacao: s.ativo ? 'ativo' : 'inativo',
              createdAt: new Date().toISOString()
            })
          })
        }
      })
      if (extracted.length > 0) {
        setCfgSeries(extracted)
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, seriesLoading, niveisLoading, cfgSeries.length, cfgNiveisEnsino])

  const { data: cfgEsquemasAvaliacao, setData: setCfgEsquemasAvaliacao } = useConfigDb<ConfigEsquemaAvaliacao>('cfgEsquemasAvaliacao', [], { enabled })
  const { data: esquemaNota, setData: setEsquemaNota } = useConfigDb<EsquemaNota>('esquemaNota', [], { enabled })
  const { data: cfgFormulasNotas, setData: setCfgFormulasNotas } = useConfigDb<FormulaNotas>('cfgFormulasNotas', [], { enabled })
  // ── CONFIGURAÇÕES FINANCEIRAS — persistidas em Supabase (tabela configuracoes) ──
  const METODOS_PAGAMENTO_DEFAULT: MetodoPagamento[] = [
    { id: 'MP001', codigo: 'MP001', nome: 'PIX',               tipo: 'pix',              taxaPercentual: 0,   diasCompensacao: 0, situacao: 'ativo', obs: 'Transferência instantânea via Banco Central', createdAt: new Date().toISOString() },
    { id: 'MP002', codigo: 'MP002', nome: 'Dinheiro',          tipo: 'dinheiro',         taxaPercentual: 0,   diasCompensacao: 0, situacao: 'ativo', obs: '', createdAt: new Date().toISOString() },
    { id: 'MP003', codigo: 'MP003', nome: 'Boleto Bancário',   tipo: 'boleto',           taxaPercentual: 0,   diasCompensacao: 2, situacao: 'ativo', obs: 'Compensação em até 2 dias úteis', createdAt: new Date().toISOString() },
    { id: 'MP004', codigo: 'MP004', nome: 'Cartão de Crédito', tipo: 'cartao_credito',   taxaPercentual: 2.5, diasCompensacao: 30, situacao: 'ativo', obs: '', createdAt: new Date().toISOString() },
    { id: 'MP005', codigo: 'MP005', nome: 'Cartão de Débito',  tipo: 'cartao_debito',    taxaPercentual: 1.5, diasCompensacao: 2, situacao: 'ativo', obs: '', createdAt: new Date().toISOString() },
    { id: 'MP006', codigo: 'MP006', nome: 'Débito Automático', tipo: 'debito_automatico',taxaPercentual: 0,   diasCompensacao: 1, situacao: 'ativo', obs: '', createdAt: new Date().toISOString() },
    { id: 'MP007', codigo: 'MP007', nome: 'Cheque',            tipo: 'cheque',           taxaPercentual: 0,   diasCompensacao: 3, situacao: 'ativo', obs: 'Sujeito a compensação bancária', createdAt: new Date().toISOString() },
    { id: 'MP008', codigo: 'MP008', nome: 'Transferência',     tipo: 'transferencia',    taxaPercentual: 0,   diasCompensacao: 1, situacao: 'ativo', obs: 'TED/DOC/Wire', createdAt: new Date().toISOString() },
    { id: 'MP009', codigo: 'MP009', nome: 'Bolsa',             tipo: 'bolsa',            taxaPercentual: 0,   diasCompensacao: 0, situacao: 'ativo', obs: 'Bolsa integral ou parcial', createdAt: new Date().toISOString() },
    { id: 'MP010', codigo: 'MP010', nome: 'Permuta',           tipo: 'permuta',          taxaPercentual: 0,   diasCompensacao: 0, situacao: 'ativo', obs: 'Troca de serviços ou bens', createdAt: new Date().toISOString() },
  ]
  const { data: cfgMetodosPagamento, setData: setCfgMetodosPagamento } = useConfigDb<MetodoPagamento>('cfgMetodosPagamento', METODOS_PAGAMENTO_DEFAULT, { enabled })
  const { data: cfgCartoes, setData: setCfgCartoes } = useConfigDb<ConfigCartao>('cfgCartoes', [], { enabled })
  const { data: cfgEventos, setData: setCfgEventos } = useConfigDb<ConfigEvento>('cfgEventos', [], { enabled })
  const { data: cfgGruposDesconto, setData: setCfgGruposDesconto } = useConfigDb<ConfigGrupoDesconto>('cfgGruposDesconto', [], { enabled })
  const { data: cfgPadroesPagamento, setData: setCfgPadroesPagamento } = useConfigDb<ConfigPadraoPagamento>('cfgPadroesPagamento', [], { enabled })
  const { data: cfgPlanoContas, setData: setCfgPlanoContas } = useConfigDb<ConfigPlanoContas>('cfgPlanoContas', [], { enabled })
  const { data: cfgCentrosCusto, setData: setCfgCentrosCusto } = useConfigDb<ConfigCentroCusto>('cfgCentrosCusto', CENTROS_CUSTO_DEFAULT, { enabled })
  const { data: cfgCaixas, setData: setCfgCaixas } = useConfigDb<ConfigCaixa>('cfgCaixas', [], { enabled })
  const { data: cfgTiposDocumento, setData: setCfgTiposDocumento } = useConfigDb<ConfigTipoDocumento>('cfgTiposDocumento', [], { enabled })
  const CONVENIO_ITAU_SEED: ConfigConvenio[] = [{
    id: 'CONV-ITAU-6492-34022',
    banco: '341', nomeBanco: 'Itaú',
    cedente: 'COLEGIO IMPACTO C ENSINO LTDA',
    cnpj: '04395789000188',
    agencia: '6492',
    conta: '34022', digitoConta: '6',
    // Código Beneficiário = conta + DV (conforme boleto: 6492/34022-6)
    convenio: '34022-6',
    carteira: '109',
    instrucoes: 'nao_protestar',
    nossoNumeroInicial: 1,
    nossoNumeroSequencial: 0,
    situacao: 'ativo',
    ambiente: 'homologacao',
    createdAt: '2026-04-01T00:00:00.000Z',
  }]
  const { data: cfgConvenios, setData: setCfgConvenios } = useConfigDb<ConfigConvenio>('cfgConvenios', [], { enabled })

  const { data: cfgCalendarioLetivo, setData: setCfgCalendarioLetivo } = useConfigDb<ConfigCalendarioLetivo>('cfgCalendarioLetivo', [], { enabled })
  // ── OPERAÇÕES FINANCEIRAS — persistidas no Supabase ────────────────
  const [movimentacoesManuais, setMovimentacoesManuais] = useState<MovimentacaoManual[]>([])
  const [unidadesFiscais, setUnidadesFiscais] = useState<UnidadeFiscal[]>([])
  const [notasFiscais, setNotasFiscais] = useState<NotaFiscal[]>([])
  const [advertencias, setAdvertencias] = useSupabaseArray<Advertencia>('rh/advertencias', [], { enabled: isRhOrConfigRoute })
  const [adiantamentos, setAdiantamentos] = useSupabaseArray<Adiantamento>('rh/adiantamentos', [], { enabled: isRhOrConfigRoute })

  // ── SYSTEM LOGS — inseridos no Supabase via batch / api / beacon ────

  const [perfis, setPerfisRaw, { loading: perfisLoading }] = useSupabaseArray<Perfil>('configuracoes/perfis', getCachedPerfis() || DEFAULT_PERFIS, { enabled })

  useEffect(() => {
    if (!perfisLoading && Array.isArray(perfis) && perfis.length > 0) {
      setCachedPerfis(perfis)
    }
  }, [perfis, perfisLoading])


  const logSystemAction = useCallback((modulo: string, acao: string, descricao: string, payload?: Partial<SystemLog>) => {
    let userName = 'Admin Local';
    let userPerfil = 'Administrador';
    if (typeof window !== 'undefined') {
      try {
        const u = JSON.parse(window.localStorage.getItem('edu-current-user') || 'null');
        if (u && u.nome) {
          userName = u.nome;
          userPerfil = u.perfil || 'Usuário';
        }
      } catch (e) {}
    }

    const sanitizeLogData = (data: any) => {
      try {
        return JSON.parse(JSON.stringify(data, (key, value) => {
          if (typeof value === 'string') {
            if (value.startsWith('data:')) return '[DADO/IMAGEM OMITIDO]'
            if (value.length > 5000) return value.slice(0, 5000) + '... [TRUNCADO]'
          }
          if (Array.isArray(value) && value.length > 50) {
            return [...value.slice(0, 50), `... +${value.length - 50} itens`]
          }
          return value
        }))
      } catch { return { error: 'data_too_complex' } }
    }

    const sanitizedPayload = payload ? sanitizeLogData(payload) : {}

    const newLog: SystemLog = {
      id: `LOG-${Date.now()}`,
      dataHora: new Date().toISOString(),
      usuarioNome: userName,
      perfil: userPerfil,
      modulo,
      acao,
      descricao,
      status: sanitizedPayload.status || 'sucesso',
      origem: sanitizedPayload.origem || 'sistema',
      ip: '127.0.0.1',
      ...sanitizedPayload
    }
    // Persist log to Supabase asynchronously via batch queue
    systemLogQueue.push(newLog);
    scheduleLogFlush();
  }, [])

  const createTrackedSetter = useCallback(<T extends Record<string, any>>(
    modulo: string,
    entidadeContexto: string,
    rawSetter: Setter<T[]>
  ): Setter<T[]> => {
    return (newVal: T[] | ((prev: T[]) => T[])) => {
      rawSetter(prevArray => {
        const nextArray = typeof newVal === 'function' ? (newVal as any)(prevArray) : newVal
        // Pula logging durante o boot inicial
        if (isDataContextBooting) return nextArray

        // Skip expensive logging if arrays are same reference (optimistic update)
        if (prevArray === nextArray) return nextArray

        // Lightweight batch log — fire-and-forget, does not block state update
        if (Array.isArray(prevArray) && Array.isArray(nextArray)) {
          // Defer log computation to next microtask to unblock render
          Promise.resolve().then(() => {
            const newLogs: SystemLog[] = []
            const mapPrev = new Map(prevArray.map(i => [i.id || String(i), i]))
            const mapNext = new Map(nextArray.map(i => [i.id || String(i), i]))

            const sanitizeLogData = (data: any) => {
              try {
                return JSON.parse(JSON.stringify(data, (key, value) => {
                  if (typeof value === 'string') {
                    if (value.startsWith('data:')) return '[DADO/IMAGEM OMITIDO]'
                    if (value.length > 5000) return value.slice(0, 5000) + '... [TRUNCADO PELO SISTEMA DE LOG]'
                  }
                  return value
                }))
              } catch { return { error: 'data_too_complex' } }
            }

            let userName = 'Admin Local'
            let userPerfil = 'Administrador'
            if (typeof window !== 'undefined') {
              try {
                const u = JSON.parse(window.localStorage.getItem('edu-current-user') || 'null')
                if (u && u.nome) { userName = u.nome; userPerfil = u.perfil || 'Usuário' }
              } catch {}
            }

            for (const [id, nextItem] of mapNext.entries()) {
              if (!id || typeof nextItem !== 'object') continue
              const prevItem = mapPrev.get(id)
              const nomeRel = nextItem.nome || nextItem.titulo || nextItem.codigo || nextItem.descricao || nextItem.razaoSocial || `ID: ${id}`
              if (!prevItem) {
                newLogs.push({ dataHora: new Date().toISOString(), usuarioNome: userName, perfil: userPerfil, modulo, acao: 'Cadastro', descricao: `Novo registro (${entidadeContexto})`, status: 'sucesso', origem: 'sistema', registroId: String(id), nomeRelacionado: nomeRel, detalhesDepois: sanitizeLogData(nextItem) } as SystemLog)
              } else {
                // Fast shallow check before JSON comparison
                const hasChange = Object.keys(nextItem).some(k => nextItem[k] !== (prevItem as any)[k])
                if (hasChange) {
                  newLogs.push({ dataHora: new Date().toISOString(), usuarioNome: userName, perfil: userPerfil, modulo, acao: 'Edição', descricao: `Alteração (${entidadeContexto})`, status: 'sucesso', origem: 'sistema', registroId: String(id), nomeRelacionado: nomeRel, detalhesAntes: sanitizeLogData(prevItem), detalhesDepois: sanitizeLogData(nextItem) } as SystemLog)
                }
              }
            }

            for (const [id, prevItem] of mapPrev.entries()) {
              if (!id || typeof prevItem !== 'object') continue
              if (!mapNext.has(id)) {
                const nomeRel = (prevItem as any).nome || (prevItem as any).titulo || (prevItem as any).codigo || `ID: ${id}`
                newLogs.push({ dataHora: new Date().toISOString(), usuarioNome: userName, perfil: userPerfil, modulo, acao: 'Exclusão', descricao: `Removido (${entidadeContexto})`, status: 'sucesso', origem: 'sistema', registroId: String(id), nomeRelacionado: nomeRel, detalhesAntes: sanitizeLogData(prevItem) } as SystemLog)
              }
            }

            if (newLogs.length > 0) {
              const ts = Date.now()
              const withIds = newLogs.map((l, i) => ({ ...l, id: `LOG-${ts}-${i}` }))
              // Persist log to Supabase asynchronously via batch queue
              systemLogQueue.push(...withIds);
              scheduleLogFlush();
            }
          })
        }

        return nextArray
      })
    }
  }, [])

  const wipeAll = useCallback(() => {
    invalidateAllCache()
    invalidateConfigCache()
    setLeads([])
    setTarefas([])
    setTransferencias([])
    setNotasFiscais([])
    setAdvertencias([])
    setAdiantamentos([])
  }, [setLeads, setTarefas, setTransferencias, setNotasFiscais, setAdvertencias, setAdiantamentos])

  // Memoize tracked setters to keep stable references
  const trackedSetters = useMemo(() => ({
    setTurmas: createTrackedSetter('Acadêmico', 'Turmas', setTurmas),
    setLeads: createTrackedSetter('Comercial', 'Leads', setLeads),

    setComunicados: createTrackedSetter('Comunicação', 'Comunicados', setComunicados),
    setTarefas: createTrackedSetter('Operacional', 'Tarefas', setTarefas),
    setMantenedores: createTrackedSetter('Configurações', 'Mantenedores', setMantenedores),
    setEventosAgenda: createTrackedSetter('Agenda', 'Eventos', setEventosAgenda),
                    setOcorrencias: createTrackedSetter('Operacional', 'Ocorrências', setOcorrencias),
    setTransferencias: createTrackedSetter('Acadêmico', 'Transferências', setTransferencias),
    setFrequencias: createTrackedSetter('Acadêmico', 'Frequências', setFrequencias),
    setLancamentosNota: createTrackedSetter('Acadêmico', 'Notas', setLancamentosNota),
    setCfgTurnos: createTrackedSetter('Configurações', 'Turnos', setCfgTurnos),
    setCfgSituacaoAluno: createTrackedSetter('Configurações', 'Situações Aluno', setCfgSituacaoAluno),
    setCfgGruposAlunos: createTrackedSetter('Configurações', 'Grupos Alunos', setCfgGruposAlunos),
    setCfgDisciplinas: createTrackedSetter('Configurações', 'Disciplinas', setCfgDisciplinas),
    setCfgNiveisEnsino: createTrackedSetter('Configurações', 'Níveis de Ensino', setCfgNiveisEnsino),
    setCfgSeries: createTrackedSetter('Configurações', 'Séries', setCfgSeries),
    setCfgTiposOcorrencia: createTrackedSetter('Configurações', 'Tipos de Ocorrência', setCfgTiposOcorrencia),
    setCfgGruposAvaliacao: createTrackedSetter('Configurações', 'Grupos de Avaliação', setCfgGruposAvaliacao),
    setCfgArredondamentos: createTrackedSetter('Configurações', 'Arredondamentos', setCfgArredondamentos),
    setCfgEsquemasAvaliacao: createTrackedSetter('Configurações', 'Esquemas de Avaliação', setCfgEsquemasAvaliacao),
    setEsquemaNota: createTrackedSetter('Configurações', 'Esquema de Notas', setEsquemaNota),
    setCfgFormulasNotas: createTrackedSetter('Configurações', 'Fórmulas de Notas', setCfgFormulasNotas),
    setCfgMetodosPagamento: createTrackedSetter('Configurações', 'Métodos de Pagamento', setCfgMetodosPagamento),
    setCfgCartoes: createTrackedSetter('Configurações', 'Cartões', setCfgCartoes),
    setCfgEventos: createTrackedSetter('Configurações', 'Eventos Financeiros', setCfgEventos),
    setCfgGruposDesconto: createTrackedSetter('Configurações', 'Grupos de Desconto', setCfgGruposDesconto),
    setCfgPadroesPagamento: createTrackedSetter('Configurações', 'Padrões de Pagamento', setCfgPadroesPagamento),
    setCfgPlanoContas: createTrackedSetter('Configurações', 'Plano de Contas', setCfgPlanoContas),
    setCfgCentrosCusto: createTrackedSetter('Configurações', 'Centros de Custo', setCfgCentrosCusto),
    setCfgCaixas: createTrackedSetter('Configurações', 'Caixas e Abertura', setCfgCaixas),
    setCfgTiposDocumento: createTrackedSetter('Configurações', 'Tipos de Documento', setCfgTiposDocumento),
    setCfgConvenios: createTrackedSetter('Configurações', 'Convênios Bancários', setCfgConvenios),
    setCfgCalendarioLetivo: createTrackedSetter('Configurações', 'Calendário Letivo', setCfgCalendarioLetivo),
    setMovimentacoesManuais: createTrackedSetter('Financeiro', 'Movimentações Manuais', setMovimentacoesManuais),

    setAdvertencias: createTrackedSetter('RH', 'Advertências', setAdvertencias),
    setAdiantamentos: createTrackedSetter('RH', 'Adiantamentos', setAdiantamentos),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [])

  // ─── CONTEXT SPLITTING ───────────────────────────────────────────────
  const globalValue = useMemo(() => {
    const resolvedPerfis = (perfis && perfis.length > 0) ? perfis : DEFAULT_PERFIS
    return {
      perfis: resolvedPerfis,
      setPerfis: (val: any) => {
        const next = typeof val === 'function' ? val(resolvedPerfis) : val
        setPerfisRaw(next)
        if (Array.isArray(next)) {
          setCachedPerfis(next)
        }
      },
      perfisLoading, wipeAll, logSystemAction, loading: false
    }
  }, [perfis, perfisLoading, wipeAll, logSystemAction]);

  const pedagogicoValue = useMemo(() => ({
    turmas, setTurmas: trackedSetters.setTurmas, turmasLoading,
    cfgTurnos, setCfgTurnos: trackedSetters.setCfgTurnos,
    cfgSituacaoAluno, setCfgSituacaoAluno: trackedSetters.setCfgSituacaoAluno,
    cfgGruposAlunos, setCfgGruposAlunos: trackedSetters.setCfgGruposAlunos,
    cfgDisciplinas, setCfgDisciplinas: trackedSetters.setCfgDisciplinas,
    cfgNiveisEnsino, setCfgNiveisEnsino: trackedSetters.setCfgNiveisEnsino,
    cfgSeries, setCfgSeries: trackedSetters.setCfgSeries,
    cfgTiposOcorrencia, setCfgTiposOcorrencia: trackedSetters.setCfgTiposOcorrencia,
    cfgGruposAvaliacao, setCfgGruposAvaliacao: trackedSetters.setCfgGruposAvaliacao,
    cfgArredondamentos, setCfgArredondamentos: trackedSetters.setCfgArredondamentos,
    cfgEsquemasAvaliacao, setCfgEsquemasAvaliacao: trackedSetters.setCfgEsquemasAvaliacao,
    esquemaNota, setEsquemaNota: trackedSetters.setEsquemaNota,
    cfgFormulasNotas, setCfgFormulasNotas: trackedSetters.setCfgFormulasNotas,
    cfgCalendarioLetivo, setCfgCalendarioLetivo: trackedSetters.setCfgCalendarioLetivo,
  }), [turmas, cfgTurnos, cfgSituacaoAluno, cfgGruposAlunos, cfgDisciplinas, cfgNiveisEnsino, cfgSeries, cfgTiposOcorrencia, cfgGruposAvaliacao, cfgArredondamentos, cfgEsquemasAvaliacao, esquemaNota, cfgFormulasNotas, cfgCalendarioLetivo, trackedSetters]);

  const financeiroValue = useMemo(() => ({
    mantenedores, setMantenedores: trackedSetters.setMantenedores,
    cfgMetodosPagamento, setCfgMetodosPagamento: trackedSetters.setCfgMetodosPagamento,
    cfgCartoes, setCfgCartoes: trackedSetters.setCfgCartoes,
    cfgEventos, setCfgEventos: trackedSetters.setCfgEventos,
    cfgGruposDesconto, setCfgGruposDesconto: trackedSetters.setCfgGruposDesconto,
    cfgPadroesPagamento, setCfgPadroesPagamento: trackedSetters.setCfgPadroesPagamento,
    cfgPlanoContas, setCfgPlanoContas: trackedSetters.setCfgPlanoContas,
    cfgCentrosCusto, setCfgCentrosCusto: trackedSetters.setCfgCentrosCusto,
    cfgCaixas, setCfgCaixas: trackedSetters.setCfgCaixas,
    cfgTiposDocumento, setCfgTiposDocumento: trackedSetters.setCfgTiposDocumento,
    cfgConvenios, setCfgConvenios: trackedSetters.setCfgConvenios,
    movimentacoesManuais, setMovimentacoesManuais: trackedSetters.setMovimentacoesManuais,
  }), [mantenedores, cfgMetodosPagamento, cfgCartoes, cfgEventos, cfgGruposDesconto, cfgPadroesPagamento, cfgPlanoContas, cfgCentrosCusto, cfgCaixas, cfgTiposDocumento, cfgConvenios, movimentacoesManuais, trackedSetters]);

  const operacionalValue = useMemo(() => ({
    eventosAgenda, setEventosAgenda: trackedSetters.setEventosAgenda, setLocalEventosAgenda,
    ocorrencias, setOcorrencias: trackedSetters.setOcorrencias,
    transferencias, setTransferencias: trackedSetters.setTransferencias,
    frequencias, setFrequencias: trackedSetters.setFrequencias,
    lancamentosNota, setLancamentosNota: trackedSetters.setLancamentosNota,
    tarefas, setTarefas: trackedSetters.setTarefas,
    advertencias, setAdvertencias: trackedSetters.setAdvertencias,
    adiantamentos, setAdiantamentos: trackedSetters.setAdiantamentos,
    leads, setLeads: trackedSetters.setLeads,
    comunicados, setComunicados: trackedSetters.setComunicados,
  }), [eventosAgenda, ocorrencias, transferencias, frequencias, lancamentosNota, tarefas, advertencias, adiantamentos, leads, comunicados, trackedSetters, setLocalEventosAgenda]);

  // Memoize the full context value — only re-creates when actual data changes
  const contextValue = useMemo(() => ({
    ...globalValue,
    ...pedagogicoValue,
    ...financeiroValue,
    ...operacionalValue,

    // Legacy stubs para não quebrar interface TypeScript TS2740 (Arrays Decoupled para SWR)
    alunos: [] as any[], setAlunos: NOOP,
    funcionarios: [] as any[], setFuncionarios: NOOP,
    titulos: [] as any[], setTitulos: NOOP,
    contasPagar: [] as any[], setContasPagar: NOOP,
    caixasAbertos: [] as any[], setCaixasAbertos: NOOP,
    notasFiscais: [] as any[], setNotasFiscais: NOOP,
    setUnidadesFiscais: NOOP,
  }), [globalValue, pedagogicoValue, financeiroValue, operacionalValue]);

  return (
    <GlobalContext.Provider value={globalValue}>
      <PedagogicoContext.Provider value={pedagogicoValue}>
        <FinanceiroContext.Provider value={financeiroValue}>
          <OperacionalContext.Provider value={operacionalValue}>
            <DataContext.Provider value={contextValue}>
              {children}
            </DataContext.Provider>
          </OperacionalContext.Provider>
        </FinanceiroContext.Provider>
      </PedagogicoContext.Provider>
    </GlobalContext.Provider>
  )
}

export function useData() { return useContext(DataContext) }
export function useGlobalData() { return useContext(GlobalContext) }
export function usePedagogicoData() { return useContext(PedagogicoContext) }
export function useFinanceiroData() { return useContext(FinanceiroContext) }
export function useOperacionalData() { return useContext(OperacionalContext) }

export function newId(prefix = 'ID'): string {
  return `${prefix}${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 10).toUpperCase()}`
}

// ─── IDs Financeiros de Eventos e Parcelas ───────────────────────────────────
// Formato: XXXXXX-NN
//   XXXXXX = 6 caracteres alfanuméricos aleatórios uppercase (ex: K4XJ2M)
//   NN     = número da parcela zero-padded 2 dígitos (01, 02 ... 12)
// Exemplo de parcelaId completo: K4XJ2M-01, K4XJ2M-02
//
// UNICIDADE garantida por:
//   - geração aleatória (36^6 ≈ 2 bilhões de combinações possíveis)
//   - verificação de colisão contra todos os IDs existentes passados pelo chamador

// Charset sem caracteres ambíguos (sem 0/O, 1/l/I)
const EVENTO_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function gerarCodigoAleatorio(len = 6): string {
  return Array.from({ length: len }, () =>
    EVENTO_CHARSET[Math.floor(Math.random() * EVENTO_CHARSET.length)]
  ).join('')
}

/**
 * Gera um novo ID único de evento financeiro — formato aleatório de 6 chars.
 * 
 * @param idsExistentes - Array de eventoIds já em uso (para verificação de colisão)
 * @returns string de 6 chars uppercase, ex: 'K4XJ2M'
 */
export function newEventoId(idsExistentes: string[] = []): string {
  const existingSet = new Set(idsExistentes.map(id => {
    // Extrai apenas a parte do evento (antes do '-')
    const base = id?.split('-')[0] || id
    return base?.toUpperCase()
  }).filter(Boolean))

  let id: string
  let tentativas = 0
  do {
    id = gerarCodigoAleatorio(6)
    tentativas++
    if (tentativas > 1000) {
      // Fallback extremamente improvável: adiciona chars extras para unicidade garantida
      id = gerarCodigoAleatorio(6) + gerarCodigoAleatorio(2)
      break
    }
  } while (existingSet.has(id))

  return id
}

/**
 * Gera o ID composto de uma parcela: 'XXXXXX-NN'
 * 
 * @param eventoId - ID do evento ex: 'K4XJ2M'
 * @param numParcela - Número da parcela (1-based)
 * @returns ex: 'K4XJ2M-01', 'K4XJ2M-12'
 */
export function newParcelaId(eventoId: string, numParcela: number): string {
  return `${eventoId}-${String(numParcela).padStart(2, '0')}`
}

