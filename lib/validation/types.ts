export type ValidationModuleKey =
  | 'todos'
  | 'contratos'
  | 'recibos'
  | 'cobrancas'
  | 'credimpacto'
  | 'autorizacoes'
  | 'irpf_docs'
  | 'provas'
  | 'gestao_pessoas'
  | 'boletos'

export type ValidationVerdict =
  | 'autentico'
  | 'pendente'
  | 'cancelado'
  | 'estornado'
  | 'substituido'
  | 'inconsistente'
  | 'adulterado'
  | 'nao_encontrado'

export interface ValidationHashDetail {
  label: string
  value: string
  status?: 'ok' | 'fail' | 'info'
}

export interface ValidationRecordItem {
  id: string
  modulo: Exclude<ValidationModuleKey, 'todos'>
  moduloLabel: string
  subTipo: string
  protocolo: string
  titulo: string
  pessoaNome: string
  pessoaSecundaria: string
  documentoMascarado: string
  valor: number | null
  dataEmissao: string
  statusOriginal: string
  verdict: ValidationVerdict
  verdictLabel: string
  verdictDetalhes: string
  hashPrincipal: string | null
  hashesExtras: ValidationHashDetail[]
  integridadeCalculada: {
    verificado: boolean
    integro: boolean | null
    detalhe: string
  }
  qrUrl: string | null
  publicPortalUrl: string | null
  ipAddress: string | null
  metadados: Record<string, any>
}

export interface BoletoValidationResult {
  valido: boolean
  tipoEntrada: 'linha_digitavel' | 'codigo_barras'
  digits: string
  codigoBarras44: string
  linhaDigitavel47: string | null
  bancoCodigo: string
  bancoNome: string
  moeda: string
  dvGeralInformado: string
  dvGeralCalculado: string
  dvGeralValido: boolean
  camposLinhaValidos: Array<{ campo: number; valido: boolean; informado: string; calculado: string }>
  fatorVencimento: string
  dataVencimento: string | null
  valorNominal: number
  campoLivre: string
  itauDetalhes?: {
    carteira: string
    nossoNumero: string
    dvNossoNumero: string
    dvNossoNumeroValido: boolean
    agencia: string
    conta: string
    dacAgenciaConta: string
  }
  erros: string[]
  tituloVinculado?: {
    id: string
    aluno: string
    responsavel: string
    descricao: string
    status: string
    valor: number
    vencimento: string
    pagamento: string | null
  } | null
}

export interface ModuleHealthSummary {
  modulo: Exclude<ValidationModuleKey, 'todos'>
  label: string
  total: number
  validos: number
  pendentes: number
  alertas: number
}

export interface ValidationOverviewStats {
  totalRegistros: number
  totalValidos: number
  totalPendentes: number
  totalAlertas: number
  titulosPagosSemRecibo: number
  totalValidacoesPublicas: number
  porModulo: ModuleHealthSummary[]
}

export interface ValidationLogItem {
  id: string
  origem: 'recibos' | 'auditoria'
  codigo: string
  status: string
  mensagem: string
  ip: string
  usuario: string
  dataHora: string
}
