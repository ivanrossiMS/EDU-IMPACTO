// =============================================================================
// Tipos, constantes, estágios de CRM e tabelas de custo do módulo Atendimento IA
// =============================================================================

export type ConversationChannel = 'whatsapp' | 'simulator'
export type ConversationStatus = 'open' | 'waiting_human' | 'resolved' | 'archived'
export type AiStatus =
  | 'active'
  | 'paused_human'
  | 'paused_phone_echo'
  | 'paused_handoff'
  | 'disabled'

export type MessageDirection = 'inbound' | 'outbound' | 'internal'
export type MessageSenderType = 'family' | 'ai' | 'human_system' | 'human_phone' | 'system'
export type MessageType =
  | 'text'
  | 'audio'
  | 'image'
  | 'video'
  | 'document'
  | 'interactive'
  | 'template'
  | 'sticker'
  | 'location'
  | 'note'

export type DeliveryStatus = 'pending' | 'sent' | 'delivered' | 'read' | 'failed' | 'received'

export type LeadStage =
  | 'novo_lead'
  | 'qualificado_ia'
  | 'proposta_enviada'
  | 'visita_agendada'
  | 'visita_realizada'
  | 'em_matricula'
  | 'matriculado'
  | 'perdido'

export type LeadTemperature = 'quente' | 'morno' | 'frio'

export type VisitStatus = 'agendada' | 'confirmada' | 'realizada' | 'nao_compareceu' | 'cancelada'

export interface AtendimentoDepartment {
  id: string
  slug: string
  name: string
  description: string
  color: string
  routing_keywords: string[]
  staff_user_ids: string[]
  auto_assign: boolean
  active: boolean
  ordem: number
}

export interface AtendimentoContact {
  id: string
  phone_e164: string
  whatsapp_wa_id?: string | null
  display_name: string
  push_name?: string | null
  email?: string | null
  avatar_url?: string | null
  responsavel_id?: string | null
  aluno_ids?: string[]
  is_existing_family: boolean
  lgpd_consent_at?: string | null
  lgpd_consent_version?: string | null
  lgpd_opt_out: boolean
  lgpd_opt_out_at?: string | null
  tags: string[]
  notes: string
  metadata: Record<string, any>
  created_at: string
  updated_at: string
}

export interface AtendimentoConversation {
  id: string
  contact_id: string
  phone_e164: string
  channel: ConversationChannel
  status: ConversationStatus
  ai_status: AiStatus
  ai_paused_until?: string | null
  ai_paused_reason?: string | null
  department_id?: string | null
  assigned_user_id?: string | null
  assigned_user_name?: string | null
  last_inbound_at?: string | null
  window_24h_expires_at?: string | null
  last_message_at: string
  last_message_preview: string
  unread_count: number
  pending_ai_until?: string | null
  memoria_resumo: string
  memoria_dados: Record<string, any>
  lead_stage: LeadStage
  sentiment: string
  intent_last: string
  metadata: Record<string, any>
  created_at: string
  updated_at: string
  contact?: AtendimentoContact
  department?: AtendimentoDepartment | null
}

export interface AtendimentoMessage {
  id: string
  conversation_id: string
  wamid?: string | null
  direction: MessageDirection
  sender_type: MessageSenderType
  sender_user_id?: string | null
  sender_name: string
  message_type: MessageType
  content: string
  media_url?: string | null
  media_mime?: string | null
  media_filename?: string | null
  media_size_bytes?: number | null
  media_transcription?: string | null
  media_vision_summary?: string | null
  ai_metadata?: {
    model?: string
    inputTokens?: number
    outputTokens?: number
    cachedTokens?: number
    costUsd?: number
    costBrl?: number
    citedKbIds?: string[]
    citedKbTitles?: string[]
    toolCalls?: Array<{ name: string; summary: string }>
    guardrailFlags?: string[]
    confidence?: number
    batchedMessageCount?: number
    simulatorMode?: 'openai' | 'local_preview'
  }
  delivery_status: DeliveryStatus
  delivery_error?: string | null
  debounced_batch_id?: string | null
  processed_by_ai: boolean
  created_at: string
}

export interface AtendimentoLead {
  id: string
  contact_id?: string | null
  conversation_id?: string | null
  responsavel_nome: string
  telefone: string
  email: string
  aluno_nome: string
  aluno_idade: string
  serie_interesse: string
  segmento_interesse: string
  turno_interesse: string
  ano_letivo: string
  unidade: string
  stage: LeadStage
  temperature: LeadTemperature
  score_ia: number
  valor_potencial_mensal: number
  origem: string
  assigned_user_id?: string | null
  assigned_user_name: string
  next_followup_at?: string | null
  followup_count: number
  lost_reason: string
  notas: string
  matricula_protocolo: string
  dados: Record<string, any>
  created_at: string
  updated_at: string
  visits?: AtendimentoVisit[]
  conversation?: {
    id: string
    channel: ConversationChannel
    status: ConversationStatus
    ai_status: AiStatus
    last_message_at: string
    last_message_preview: string
    memoria_resumo: string
  } | null
}

export interface AtendimentoVisit {
  id: string
  lead_id?: string | null
  conversation_id?: string | null
  contact_id?: string | null
  responsavel_nome: string
  telefone: string
  email: string
  aluno_nome: string
  serie_interesse: string
  unidade: string
  scheduled_date: string
  scheduled_time: string
  duration_minutes: number
  host_user_id?: string | null
  host_name: string
  status: VisitStatus
  reminder_24h_sent: boolean
  reminder_2h_sent: boolean
  notes: string
  created_by_ai: boolean
  created_at: string
  updated_at: string
}

export interface AtendimentoKbItem {
  id: string
  title: string
  category: string
  source_type: 'text' | 'faq' | 'table' | 'pdf' | 'docx' | 'xlsx' | 'csv'
  content: string
  structured_data?: any
  file_url?: string | null
  file_name?: string | null
  file_size?: number | null
  tags: string[]
  active: boolean
  priority: number
  chunk_count: number
  embedding_status: 'pending' | 'indexed' | 'keyword_only' | 'error'
  updated_by: string
  created_at: string
  updated_at: string
}

export interface AtendimentoMediaKitItem {
  id: string
  title: string
  description: string
  category: string
  media_type: 'image' | 'video' | 'document' | 'audio'
  file_url: string
  file_name: string
  mime_type: string
  file_size: number
  trigger_keywords: string[]
  ai_can_send: boolean
  active: boolean
  send_count: number
  created_by: string
  created_at: string
}

export type AiProviderPreference = 'auto' | 'gemini' | 'openai'
export type ActiveAiProvider = 'gemini' | 'openai'
export type AtendimentoTonePreset =
  | 'acolhedor_humanizado'
  | 'whatsapp_espontaneo'
  | 'maternal_afetivo'
  | 'consultivo_premium'
  | 'orientador_empatico'
  | 'jovem_dinamico'
  | 'objetivo_cordial'

export interface AtendimentoTonePresetMeta {
  id: AtendimentoTonePreset
  label: string
  audience: string
  description: string
  recommendedTemperature: number
  suggestedPrompt: string
}

export const ATENDIMENTO_TONE_PRESETS: AtendimentoTonePresetMeta[] = [
  {
    id: 'acolhedor_humanizado',
    label: 'Acolhedor & Humanizado (Recomendado)',
    audience: 'Padrão geral para todas as séries',
    description:
      'Caloroso, empático e próximo, como uma consultora escolar atenciosa conversando pelo WhatsApp.',
    recommendedTemperature: 0.62,
    suggestedPrompt:
      'Você é a Lia, consultora de relacionamento do Colégio Impacto. Seu atendimento é caloroso, empático, natural e humano. Escreva como alguém real da equipe conversando pelo WhatsApp: acolha a família antes de passar números, use frases curtas, zero jargões corporativos e convide para o próximo passo com leveza.',
  },
  {
    id: 'whatsapp_espontaneo',
    label: 'WhatsApp Natural & Espontâneo (Ultra Humano)',
    audience: 'Conversas rápidas e captação moderna',
    description:
      'Ritmo autêntico de WhatsApp brasileiro: mensagens curtas em balões leves, zero cara de e-mail ou robô.',
    recommendedTemperature: 0.72,
    suggestedPrompt:
      'Você é a Lia, do atendimento do Colégio Impacto. Converse exatamente como uma pessoa real atenciosa escreve no WhatsApp do Brasil: frases curtas, leves, pontuação natural, acolhimento genuíno e uma ideia por parágrafo. Evite listas longas e aberturas formais; priorize fluidez de conversa de verdade.',
  },
  {
    id: 'maternal_afetivo',
    label: 'Maternal & Afetivo (Educação Infantil)',
    audience: 'Berçário, Infantil e primeiros anos',
    description:
      'Tom especialmente carinhoso e tranquilizador, focado em cuidado, adaptação e vínculo familiar.',
    recommendedTemperature: 0.64,
    suggestedPrompt:
      'Você é a Lia, especialista em acolhimento familiar do Colégio Impacto. Ao conversar com mães, pais e responsáveis da Educação Infantil, transmita carinho, calma e segurança. Valide as emoções dessa fase tão especial da infância, explique o cuidado da equipe e convide a família para conhecer os espaços de perto.',
  },
  {
    id: 'consultivo_premium',
    label: 'Consultivo & Pedagógico Premium',
    audience: 'Fundamental II, Médio e famílias exigentes',
    description:
      'Seguro, elegante e articulado, conectando proposta pedagógica, projeto de vida e resultados.',
    recommendedTemperature: 0.52,
    suggestedPrompt:
      'Você é a Lia, consultora educacional sênior do Colégio Impacto. Conduza a conversa de forma elegante, segura e consultiva: entenda o perfil e os objetivos do estudante, apresente os diferenciais pedagógicos do colégio com clareza e faça perguntas estratégicas para orientar a melhor decisão da família.',
  },
  {
    id: 'orientador_empatico',
    label: 'Orientador & Empático (Dúvidas Sensíveis)',
    audience: 'Famílias atuais, adaptação e acolhimento',
    description:
      'Escuta ativa, paciência e tranquilidade para acolher dúvidas delicadas ou preocupações dos pais.',
    recommendedTemperature: 0.55,
    suggestedPrompt:
      'Você é a Lia, do relacionamento escolar do Colégio Impacto. Pratique escuta ativa genuína: valide primeiro o sentimento ou preocupação da família sem defensividade, responda com clareza e gentileza o que estiver ao seu alcance e encaminhe prontamente ao setor humano sempre que envolver acompanhamento individual.',
  },
  {
    id: 'jovem_dinamico',
    label: 'Jovem & Dinâmico (Ensino Médio e Eventos)',
    audience: 'Adolescentes, Ensino Médio, feiras e projetos',
    description:
      'Energia positiva, linguagem atual, clara e entusiasmada sem perder o respeito institucional.',
    recommendedTemperature: 0.68,
    suggestedPrompt:
      'Você é a Lia, do Colégio Impacto. Use uma comunicação atual, dinâmica, positiva e descomplicada, mantendo sempre o respeito e a credibilidade do colégio. Destaque projetos, protagonismo estudantil, tecnologia e preparação para o futuro de forma envolvente.',
  },
  {
    id: 'objetivo_cordial',
    label: 'Objetivo & Cordial (Direto ao Ponto)',
    audience: 'Pais com pressa que querem resposta rápida',
    description:
      'Simpático, enxuto e resolutivo, entregando a informação essencial em poucas linhas.',
    recommendedTemperature: 0.4,
    suggestedPrompt:
      'Você é a Lia, do atendimento do Colégio Impacto. Seja muito educada, simpática e objetiva. Vá direto ao ponto com clareza logo na primeira frase, evitando rodeios, e finalize oferecendo ajuda caso queiram agendar uma visita ou tirar mais dúvidas.',
  },
]

export interface AtendimentoAIConfig {
  // Identidade & Personalidade
  aiEnabled: boolean
  assistantName: string
  schoolDisplayName: string
  tonePreset: AtendimentoTonePreset
  customPersonaPrompt: string
  behaviorGuidelines: string
  hideVacancyNumbers: boolean
  hideSchoolUnitName: boolean
  humanizeStyle: boolean
  humanSplitBubbles: boolean
  qualifySeriesBeforePrices: boolean
  writingExamples: string
  transparencyEnabled: boolean
  transparencyNotice: string
  emojiLevel: 'nenhum' | 'moderado' | 'expressivo'
  maxResponseParagraphs: number
  // Agrupamento & Fluxo
  debounceSeconds: number
  contextMessagesLimit: number
  autoPauseOnPhoneEcho: boolean
  phoneEchoCooldownMinutes: number
  autoPauseOnHumanSystem: boolean
  // Horário de Atendimento
  alwaysOn24x7: boolean
  businessHoursStart: string
  businessHoursEnd: string
  businessDays: number[] // 1=Seg .. 6=Sab, 0=Dom
  afterHoursNote: string
  // Autonomia & Guardrails (Alucinação Zero / LGPD)
  allowConsultTuition: boolean
  allowConsultDiscounts: boolean
  allowConsultVacancies: boolean
  allowScheduleVisits: boolean
  allowSendMediaKit: boolean
  allowIssueIrpf: boolean
  irpfRequirePhoneMatch: boolean
  allowSendPaymentLinks: boolean
  paymentRequirePhoneMatch: boolean
  allowFamilyContactUpdate: boolean
  contactRequirePhoneMatch: boolean
  allowAddStudentGuardian: boolean
  allowConsultAttendance: boolean
  allowConsultSairSozinho: boolean
  allowLinkedStudentInfo: boolean // Sempre bloqueia notas/boletos sensíveis por padrão
  strictZeroHallucination: boolean
  blockUnauthorizedDiscounts: boolean
  escalationKeywords: string[]
  // Visitas
  visitSlots: string[] // ex: ['08:30', '10:00', '14:00', '15:30', '16:30']
  visitDaysOfWeek: number[] // 1..5
  maxVisitsPerSlot: number
  defaultVisitUnit: string
  // Provedor & Modelos de IA (Google Gemini e OpenAI)
  aiProvider: AiProviderPreference
  geminiModel: string
  geminiVisionModel: string
  geminiEmbeddingModel: string
  openaiModel: string
  openaiVisionModel: string
  openaiTranscribeModel: string
  openaiEmbeddingModel: string
  temperature: number
  maxOutputTokens: number
  monthlyBudgetUsd: number
  usdToBrlRate: number
  budgetAlertPct: number
  // WhatsApp Cloud API & Coexistence
  whatsappEnabled: boolean
  whatsappApiVersion: string
  whatsappCoexistenceMode: boolean
  whatsappAutoMarkRead: boolean
  whatsappTypingIndicator: boolean
  whatsappSendDelayMs: number
  // LGPD
  lgpdRetentionDays: number
  lgpdPrivacyUrl: string
  lgpdAskConsentOnFirstContact: boolean
}

export interface AtendimentoIntegrationsMasked {
  activeAiProvider: ActiveAiProvider | 'none'
  geminiKeyConfigured: boolean
  geminiKeyMasked: string
  geminiKeySource: 'env' | 'db' | 'none'
  openaiKeyConfigured: boolean
  openaiKeyMasked: string
  openaiKeySource: 'env' | 'db' | 'none'
  whatsappTokenConfigured: boolean
  whatsappTokenMasked: string
  whatsappTokenSource: 'env' | 'db' | 'none'
  whatsappPhoneNumberId: string
  whatsappWabaId: string
  whatsappBusinessPhoneDisplay: string
  whatsappAppSecretConfigured: boolean
  whatsappVerifyToken: string
}

export const DEFAULT_ATENDIMENTO_AI_CONFIG: AtendimentoAIConfig = {
  aiEnabled: true,
  assistantName: 'Lia',
  schoolDisplayName: 'Colégio Impacto',
  tonePreset: 'acolhedor_humanizado',
  customPersonaPrompt:
    'Você é a Lia, consultora de relacionamento do Colégio Impacto. Seu atendimento é caloroso, empático, natural e humano. Escreva como alguém real da equipe conversando pelo WhatsApp: acolha a família antes de passar números, use frases curtas, zero jargões corporativos e convide para o próximo passo com leveza.',
  behaviorGuidelines: '',
  hideVacancyNumbers: false,
  hideSchoolUnitName: false,
  humanizeStyle: true,
  humanSplitBubbles: true,
  qualifySeriesBeforePrices: true,
  writingExamples: '',
  transparencyEnabled: true,
  transparencyNotice:
    'Sou a Lia, assistente virtual com inteligência artificial do Colégio Impacto. Se preferir falar diretamente com nossa equipe humana a qualquer momento, é só me pedir!',
  emojiLevel: 'moderado',
  maxResponseParagraphs: 3,

  debounceSeconds: 10,
  contextMessagesLimit: 18,
  autoPauseOnPhoneEcho: true,
  phoneEchoCooldownMinutes: 120,
  autoPauseOnHumanSystem: true,

  alwaysOn24x7: true,
  businessHoursStart: '07:30',
  businessHoursEnd: '18:00',
  businessDays: [1, 2, 3, 4, 5],
  afterHoursNote:
    'Nossa equipe presencial atende de segunda a sexta, das 07h30 às 18h00, mas sigo por aqui 24h para tirar suas dúvidas e agendar sua visita!',

  allowConsultTuition: true,
  allowConsultDiscounts: true,
  allowConsultVacancies: true,
  allowScheduleVisits: true,
  allowSendMediaKit: true,
  allowIssueIrpf: true,
  irpfRequirePhoneMatch: true,
  allowSendPaymentLinks: true,
  paymentRequirePhoneMatch: true,
  allowFamilyContactUpdate: true,
  contactRequirePhoneMatch: false,
  allowAddStudentGuardian: true,
  allowConsultAttendance: true,
  allowConsultSairSozinho: true,
  allowLinkedStudentInfo: false,
  strictZeroHallucination: true,
  blockUnauthorizedDiscounts: true,
  escalationKeywords: [
    'falar com atendente',
    'falar com humano',
    'atendente humano',
    'falar com secretaria',
    'falar com diretor',
    'reclamação',
    'desconto especial',
    'negociação',
    'cancelamento',
    'rescisão',
  ],

  visitSlots: ['08:30', '10:00', '14:00', '15:30', '16:30'],
  visitDaysOfWeek: [1, 2, 3, 4, 5],
  maxVisitsPerSlot: 2,
  defaultVisitUnit: 'Unidade Centro',

  aiProvider: 'auto',
  geminiModel: 'gemini-helium',
  geminiVisionModel: 'gemini-helium',
  geminiEmbeddingModel: 'gemini-embedding-001',
  openaiModel: 'gpt-4.1-mini',
  openaiVisionModel: 'gpt-4.1-mini',
  openaiTranscribeModel: 'gpt-4o-mini-transcribe',
  openaiEmbeddingModel: 'text-embedding-3-small',
  temperature: 0.62,
  maxOutputTokens: 700,
  monthlyBudgetUsd: 50,
  usdToBrlRate: 5.8,
  budgetAlertPct: 80,

  whatsappEnabled: false,
  whatsappApiVersion: 'v23.0',
  whatsappCoexistenceMode: true,
  whatsappAutoMarkRead: true,
  whatsappTypingIndicator: true,
  whatsappSendDelayMs: 900,

  lgpdRetentionDays: 365,
  lgpdPrivacyUrl: 'https://impactoedu.com.br/politica-de-privacidade',
  lgpdAskConsentOnFirstContact: false,
}

export const LEAD_STAGES: Array<{
  id: LeadStage
  label: string
  color: string
  bg: string
}> = [
  { id: 'novo_lead', label: 'Novo Lead', color: '#60a5fa', bg: 'rgba(59, 130, 246, 0.14)' },
  { id: 'qualificado_ia', label: 'Qualificado IA', color: '#a78bfa', bg: 'rgba(139, 92, 246, 0.14)' },
  { id: 'proposta_enviada', label: 'Proposta Enviada', color: '#22d3ee', bg: 'rgba(6, 182, 212, 0.14)' },
  { id: 'visita_agendada', label: 'Visita Agendada', color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.14)' },
  { id: 'visita_realizada', label: 'Visita Realizada', color: '#fb923c', bg: 'rgba(249, 115, 22, 0.14)' },
  { id: 'em_matricula', label: 'Em Matrícula', color: '#f472b6', bg: 'rgba(236, 72, 153, 0.14)' },
  { id: 'matriculado', label: 'Matriculado', color: '#34d399', bg: 'rgba(16, 185, 129, 0.14)' },
  { id: 'perdido', label: 'Perdido', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.14)' },
]

// Preços de referência por 1M tokens (USD) para estimativa precisa de custos (Gemini)
export const GEMINI_MODEL_PRICING_USD_PER_1M: Record<
  string,
  { input: number; cachedInput: number; output: number }
> = {
  'gemini-helium': { input: 0.3, cachedInput: 0.03, output: 2.5 },
  'gemini-3.5-flash-lite': { input: 0.3, cachedInput: 0.03, output: 2.5 },
  'gemini-3.1-flash-lite': { input: 0.25, cachedInput: 0.025, output: 1.5 },
  'gemini-4-hydrogen': { input: 1.5, cachedInput: 0.075, output: 7.5 },
  'gemini-4-neon': { input: 3.0, cachedInput: 0.15, output: 15.0 },
  'gemini-4-carbon': { input: 2.0, cachedInput: 0.1, output: 10.0 },
  'gemini-3.8-flash': { input: 0.75, cachedInput: 0.075, output: 3.75 },
  'gemini-2.5-flash': { input: 0.3, cachedInput: 0.03, output: 2.5 },
  'gemini-2.5-flash-lite': { input: 0.1, cachedInput: 0.01, output: 0.4 },
  'gemini-embedding-001': { input: 0.15, cachedInput: 0.15, output: 0 },
  'gemini-embedding-2': { input: 0.15, cachedInput: 0.15, output: 0 },
}

export function estimateGeminiCostUsd(params: {
  model: string
  inputTokens?: number
  outputTokens?: number
  cachedTokens?: number
}): number {
  const pricing =
    GEMINI_MODEL_PRICING_USD_PER_1M[params.model] ||
    GEMINI_MODEL_PRICING_USD_PER_1M['gemini-3.5-flash-lite']
  const cached = Math.min(params.cachedTokens || 0, params.inputTokens || 0)
  const regularInput = Math.max(0, (params.inputTokens || 0) - cached)
  const output = params.outputTokens || 0
  const cost =
    (regularInput / 1_000_000) * pricing.input +
    (cached / 1_000_000) * pricing.cachedInput +
    (output / 1_000_000) * pricing.output
  return Number(cost.toFixed(6))
}

// Preços de referência por 1M tokens (USD) para estimativa precisa de custos (OpenAI)
export const OPENAI_MODEL_PRICING_USD_PER_1M: Record<
  string,
  { input: number; cachedInput: number; output: number; perMinuteAudio?: number }
> = {
  'gpt-4.1': { input: 2.0, cachedInput: 0.5, output: 8.0 },
  'gpt-4.1-mini': { input: 0.4, cachedInput: 0.1, output: 1.6 },
  'gpt-4.1-nano': { input: 0.1, cachedInput: 0.025, output: 0.4 },
  'gpt-4o-mini': { input: 0.15, cachedInput: 0.075, output: 0.6 },
  'gpt-4o': { input: 2.5, cachedInput: 1.25, output: 10.0 },
  'gpt-5': { input: 1.25, cachedInput: 0.125, output: 10.0 },
  'gpt-5-mini': { input: 0.25, cachedInput: 0.025, output: 2.0 },
  'gpt-5-nano': { input: 0.05, cachedInput: 0.005, output: 0.4 },
  'text-embedding-3-small': { input: 0.02, cachedInput: 0.02, output: 0 },
  'text-embedding-3-large': { input: 0.13, cachedInput: 0.13, output: 0 },
  'gpt-4o-transcribe': { input: 2.5, cachedInput: 2.5, output: 10.0, perMinuteAudio: 0.006 },
  'gpt-4o-mini-transcribe': { input: 1.25, cachedInput: 1.25, output: 5.0, perMinuteAudio: 0.003 },
  'whisper-1': { input: 0, cachedInput: 0, output: 0, perMinuteAudio: 0.006 },
}

export function estimateOpenAICostUsd(params: {
  model: string
  inputTokens?: number
  outputTokens?: number
  cachedTokens?: number
  audioSeconds?: number
}): number {
  const pricing = OPENAI_MODEL_PRICING_USD_PER_1M[params.model] || OPENAI_MODEL_PRICING_USD_PER_1M['gpt-4.1-mini']
  if (params.audioSeconds && pricing.perMinuteAudio) {
    return Number(((params.audioSeconds / 60) * pricing.perMinuteAudio).toFixed(6))
  }
  const cached = Math.min(params.cachedTokens || 0, params.inputTokens || 0)
  const regularInput = Math.max(0, (params.inputTokens || 0) - cached)
  const output = params.outputTokens || 0
  const cost =
    (regularInput / 1_000_000) * pricing.input +
    (cached / 1_000_000) * pricing.cachedInput +
    (output / 1_000_000) * pricing.output
  return Number(cost.toFixed(6))
}
