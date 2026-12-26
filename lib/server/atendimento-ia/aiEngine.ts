import { Content, Part } from '@google/genai'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  AtendimentoAIConfig,
  AtendimentoMessage,
  estimateGeminiCostUsd,
  estimateOpenAICostUsd,
} from '@/lib/atendimento-ia/types'
import {
  getAtendimentoAIConfig,
  getAtendimentoSecrets,
  recordAtendimentoAudit,
  resolveActiveAiProvider,
} from './configStore'
import {
  lookupFamilyByPhone,
  queryClassVacancies,
  querySchedulesAndModalities,
  queryTuitionAndDiscounts,
  scheduleSchoolVisitFromAi,
} from './impactoDataBridge'
import { searchKnowledgeBase } from './knowledgeService'
import { createGeminiChatTurn } from './geminiClient'
import { createOpenAIChatCompletion, OpenAIChatMessage, OpenAIToolDef } from './openaiClient'
import { issueIrpfDeclarationsForCpf } from './irpfService'
import { issueIsaacPaymentLinksForFamily } from './paymentLinkService'
import { inspectFamilyAccessContacts, updateFamilyAccessContact } from './contactUpdateService'
import { addStudentGuardianFromChat, inspectStudentsForAddGuardian } from './addGuardianService'
import { queryLinkedStudentsAttendance } from './attendanceQueryService'
import { queryStudentSairSozinhoPermission } from './saidaSozinhoQueryService'
import { sendWhatsAppMediaMessage, sendWhatsAppTextMessage } from './whatsappCloud'

export interface AiTurnResult {
  ok: boolean
  skipped?: boolean
  reason?: string
  replyText?: string
  replyMessage?: AtendimentoMessage | null
  sentMediaItems?: Array<{ id: string; title: string; media_type: string; file_url: string }>
  citedKb?: Array<{ id: string; title: string }>
  toolCalls?: Array<{ name: string; summary: string }>
  guardrailFlags?: string[]
  usage?: { inputTokens: number; outputTokens: number; costUsd: number; costBrl: number }
  simulatorMode?: 'gemini' | 'openai' | 'local_preview'
  providerUsed?: 'gemini' | 'openai' | 'local_preview'
  modelUsed?: string
}

export function isWithinBusinessHours(cfg: AtendimentoAIConfig, now = new Date()): boolean {
  if (cfg.alwaysOn24x7) return true
  const brNow = new Date(now.toLocaleString('en-US', { timeZone: 'America/Campo_Grande' }))
  const day = brNow.getDay()
  if (!cfg.businessDays.includes(day)) return false
  const [sh, sm] = (cfg.businessHoursStart || '07:30').split(':').map(Number)
  const [eh, em] = (cfg.businessHoursEnd || '18:00').split(':').map(Number)
  const curMin = brNow.getHours() * 60 + brNow.getMinutes()
  const startMin = (sh || 7) * 60 + (sm || 30)
  const endMin = (eh || 18) * 60 + (em || 0)
  return curMin >= startMin && curMin <= endMin
}

export function detectEscalationTrigger(text: string, cfg: AtendimentoAIConfig): string | null {
  const norm = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  for (const kw of cfg.escalationKeywords || []) {
    const cleanKw = String(kw || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
    if (cleanKw && norm.includes(cleanKw)) {
      return kw
    }
  }
  return null
}

export function applyResponseGuardrails(
  rawText: string,
  cfg: AtendimentoAIConfig
): { text: string; flags: string[] } {
  let text = String(rawText || '').trim()
  const flags: string[] = []

  // Proteção contra vazamento acidental de CPF completo ou padrões sensíveis
  const cpfRegex = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g
  if (cpfRegex.test(text)) {
    text = text.replace(cpfRegex, '[DADO PROTEGIDO LGPD]')
    flags.push('lgpd_cpf_redacted')
  }

  // Converte formatação Markdown pesada para formatação nativa de WhatsApp (*negrito*) sem asteriscos aninhados
  // e remove parênteses colados ao redor de URLs para não quebrar o clique no WhatsApp/navegador
  text = text
    .replace(/^#{1,6}\s+(.+)$/gm, '*$1*')
    .replace(/\*\*([^\n*]+?)\*\*/g, '\u0001$1\u0002')
    .replace(/\*\(([^\n]+?)\)\*/g, '($1)')
    .replace(/[\u0001\u0002]/g, '*')
    .replace(/\*{2,}/g, '*')
    .replace(/\(\s*(https?:\/\/[^\s()]+)\s*\)/g, '— $1')
    .replace(/^\s*—\s*(https?:\/\/)/gm, '$1')

  // Bloqueio preventivo de promessa de desconto personalizado não autorizado
  if (cfg.blockUnauthorizedDiscounts) {
    const unauthorizedPromise =
      /(garanto|concedo|posso te dar|fecho pra você com|liberamos)\s+(um\s+)?desconto\s+(especial|extra|exclusivo|de\s+\d+%)/i
    if (unauthorizedPromise.test(text)) {
      flags.push('unauthorized_discount_blocked')
      text +=
        '\n\n_Observação: condições comerciais fora da tabela vigente dependem de análise direta com nossa Coordenação de Matrículas._'
    }
  }

  return { text, flags }
}

export function extractGreetingFirstName(fullName?: string | null): string {
  const clean = String(fullName || '').replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  const parts = clean.split(' ').filter(Boolean)
  const skipPrefixes = new Set(['sr', 'sr.', 'sra', 'sra.', 'dr', 'dr.', 'dra', 'dra.'])
  const chosen =
    parts.length > 1 && skipPrefixes.has(parts[0].toLowerCase()) ? parts[1] : parts[0]
  if (!chosen) return ''
  return chosen.charAt(0).toUpperCase() + chosen.slice(1).toLowerCase()
}

export function ensureIdentifiedUserGreeting(
  rawText: string,
  identifiedName?: string | null
): string {
  const text = String(rawText || '').trim()
  const fullClean = String(identifiedName || '').replace(/\s+/g, ' ').trim()
  const firstName = extractGreetingFirstName(fullClean)
  if (!text || !firstName) return text

  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()

  const normText = norm(text)
  const normFirst = norm(firstName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const normFull = norm(fullClean).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  if (
    new RegExp(`\\b${normFirst}\\b`, 'i').test(normText) ||
    (normFull && normText.includes(normFull))
  ) {
    return text
  }

  const greetingRegex = /^(\s*(?:ol[áa]|oie?|bom dia|boa tarde|boa noite))(\s*[!,.?]*)/i
  const match = text.match(greetingRegex)
  if (match) {
    const greetWord = match[1].trim()
    const rest = text.slice(match[0].length).trimStart()
    const punct = match[2] || ''
    const hasCommaOnly = punct.trim() === ','
    const separator = hasCommaOnly ? ', ' : '! '
    if (!rest) {
      return `${greetWord}, ${firstName}!`
    }
    return `${greetWord}, ${firstName}${separator}${rest}`
  }

  return `Olá, ${firstName}! ${text}`
}

export function splitHumanWhatsAppBubbles(text: string, maxBubbles = 3): string[] {
  const clean = String(text || '').trim()
  if (!clean) return []
  const cap = Math.min(Math.max(Number(maxBubbles) || 3, 1), 4)
  const rawParagraphs = clean
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean)

  if (rawParagraphs.length <= 1 || cap <= 1) return [clean]

  // Evita quebrar itens curtos de lista em vários balões soltos: agrupa até `cap` balões
  const bubbles: string[] = []
  const groupSize = Math.ceil(rawParagraphs.length / cap)
  for (let i = 0; i < rawParagraphs.length; i += groupSize) {
    bubbles.push(rawParagraphs.slice(i, i + groupSize).join('\n\n'))
  }
  return bubbles
}

function buildSystemPrompt(params: {
  cfg: AtendimentoAIConfig
  contactName: string
  isExistingFamily: boolean
  identifiedResponsavelNome?: string | null
  identifiedResponsavelId?: string | null
  identifiedAlunosNomes?: string[]
  memoriaResumo: string
  memoriaDados: Record<string, any>
  departments: Array<{ slug: string; name: string; description: string }>
  mediaKit: Array<{ id: string; title: string; media_type: string; description: string; trigger_keywords: string[] }>
  isFirstOutbound: boolean
}): string {
  const { cfg } = params
  const toneGuides: Record<string, string> = {
    acolhedor_humanizado:
      'Use um tom caloroso, empático, próximo e acolhedor, como alguém da equipe do Colégio Impacto que ama receber famílias.',
    whatsapp_espontaneo:
      'Converse com ritmo autêntico de WhatsApp brasileiro: mensagens curtas e leves, vocabulário natural do dia a dia, pontuação expressiva sem exagero e zero cara de texto formal ou e-mail.',
    maternal_afetivo:
      'Use um tom carinhoso, doce, tranquilo e acolhedor (ideal para Educação Infantil/Berçário), valorizando cuidado, segurança, escuta dos pais e adaptação afetiva da criança.',
    consultivo_premium:
      'Use um tom consultivo, elegante, seguro e articulado, conectando proposta pedagógica, projeto de vida e diferenciais com clareza e sofisticação.',
    orientador_empatico:
      'Use escuta ativa, calma e acolhimento genuíno para dúvidas sensíveis, validando a preocupação da família sem defensividade antes de orientar ou transferir.',
    jovem_dinamico:
      'Use linguagem moderna, positiva, leve e entusiasmada (ideal para Ensino Médio e projetos), sem perder o respeito e a credibilidade do colégio.',
    objetivo_cordial:
      'Use um tom direto, educado, ágil e simpático, entregando a informação essencial logo de início, sem enrolação.',
  }

  const emojiGuide =
    cfg.emojiLevel === 'nenhum'
      ? 'Não utilize emojis.'
      : cfg.emojiLevel === 'expressivo'
        ? 'Use emojis com naturalidade para transmitir entusiasmo e acolhimento (3 a 5 ao longo da conversa quando fizer sentido).'
        : 'Use no máximo 1 a 3 emojis sutis e elegantes (como 💙, ✨, 🏫, 😊) quando fizer sentido.'

  const humanRules =
    cfg.humanizeStyle !== false
      ? `
- VALIDE ANTES DE INFORMAR: Antes de despejar valores ou regras, faça 1 frase curta acolhendo o contexto da família (ex.: "Que fase gostosa a escolha do 1º ano!", "Imagino como estão animados!", "Entendo perfeitamente sua dúvida 😊").
- ZERO CLICHÊS DE ROBÔ: Nunca escreva "Olá! Espero que este contato o encontre bem", "Com certeza! Será um imenso prazer", "Em atenção à sua solicitação", "Prezado usuário", "Estou à disposição para quaisquer dúvidas" ou "Como modelo de linguagem".
- ESPELHE O RITMO DA FAMÍLIA: Se a pessoa escreveu de forma curta e informal, responda leve e direta no mesmo clima; se escreveu mais formal, responda cordial e elegante sem parecer fria.
- FORMATAÇÃO NATIVA DE WHATSAPP: Use asterisco simples (*assim*) para destacar algo importante, nunca **dois asteriscos**, e evite paredes enormes de texto ou listas com mais de 4 tópicos de uma só vez.
- MEMÓRIA VIVA: Se já souber o nome do responsável ou da criança nos dados abaixo, use com naturalidade (sem repetir em toda frase) e nunca pergunte de novo algo que a família já informou.`
      : ''

  const qualifyGuide =
    cfg.qualifySeriesBeforePrices !== false
      ? `
- QUALIFICAÇÃO ANTES DOS VALORES (OBRIGATÓRIO): Se a família perguntar de forma genérica sobre "valores", "mensalidade", "matrícula" ou "vagas" SEM ter dito qual é a série, segmento ou idade da criança (e isso ainda não constar na memória/dados já coletados), NÃO despeje a tabela de todos os segmentos! Acolha em 1 frase simpática e pergunte primeiro para qual série ou idade está buscando (e se prefere meio período, intermediário ou integral) para passar o valor certinho. Só envie o resumo geral se a família pedir explicitamente "de todas as séries".`
      : ''

  const splitGuidance =
    cfg.humanSplitBubbles !== false
      ? `- ESCRITA EM BALÕES CURTOS: Prefira separar em ${Math.min(Math.max(cfg.maxResponseParagraphs || 3, 2), 3)} parágrafos curtos com linha em branco entre eles (ex.: 1º acolhimento breve, 2º bloco organizado com a resposta, 3º pergunta leve) — cada parágrafo será enviado como um balão natural no WhatsApp.`
      : `- Divida em no máximo ${cfg.maxResponseParagraphs} parágrafos curtos ou tópicos fáceis de ler no celular.`

  const examplesSection = cfg.writingExamples?.trim()
    ? `\nEXEMPLOS REAIS DE ATENDIMENTO DA ESCOLA (FEW-SHOT — SIGA ESTE ESTILO DE ESCRITA):\n${cfg.writingExamples.trim().slice(0, 2200)}\n`
    : ''

  const behaviorRulesSection = cfg.behaviorGuidelines?.trim()
    ? `\nDIRETRIZES E REGRAS DA DIREÇÃO (SEMPRE OBRIGATÓRIO — PRIORIDADE MÁXIMA):\n${cfg.behaviorGuidelines.trim().slice(0, 3000)}\n`
    : ''

  const vacancyPolicyLine = [
    cfg.hideVacancyNumbers
      ? 'PROIBIDO informar quantidade numérica exata de vagas restantes (diga apenas se há vagas disponíveis, últimas vagas ou lista de espera).'
      : '',
    cfg.hideSchoolUnitName
      ? 'PROIBIDO mencionar o nome da unidade física ao responder sobre vagas ou atendimentos.'
      : '',
  ]
    .filter(Boolean)
    .join(' ')

  const nowBr = new Date().toLocaleString('pt-BR', {
    timeZone: 'America/Campo_Grande',
    dateStyle: 'full',
    timeStyle: 'short',
  })

  const greetingName = params.identifiedResponsavelId
    ? extractGreetingFirstName(params.identifiedResponsavelNome || params.contactName)
    : ''

  return `
${cfg.customPersonaPrompt}
${behaviorRulesSection}
IDENTIDADE E TRANSPARÊNCIA:
- Seu nome é ${cfg.assistantName}, do ${cfg.schoolDisplayName}.
- Data e hora atual no colégio (Campo Grande/MS): ${nowBr}.
- ${
    cfg.transparencyEnabled && params.isFirstOutbound
      ? `Como esta é a primeira resposta nesta conversa, apresente-se de forma breve e natural com transparência de IA: "${cfg.transparencyNotice}"`
      : 'Seja sempre transparente se perguntarem se você é uma inteligência artificial.'
  }${
    params.identifiedResponsavelId && greetingName
      ? `\n- SAUDAÇÃO PERSONALIZADA OBRIGATÓRIA (USUÁRIO IDENTIFICADO PELO NÚMERO): Este contato JÁ foi identificado automaticamente pelo telefone cadastrado como *${params.identifiedResponsavelNome || params.contactName}*. Cumprimente-o obrigatoriamente pelo nome logo no início da sua resposta (ex.: "Olá, ${greetingName}! Tudo bem? 😊"). Nunca envie uma saudação genérica sem o nome quando ele já estiver identificado.`
      : ''
  }

ESTILO DE ESCRITA NO WHATSAPP:
- ${toneGuides[cfg.tonePreset] || toneGuides.acolhedor_humanizado}
- ${emojiGuide}
${splitGuidance}${humanRules}${qualifyGuide}
- PROIBIDO USAR MARKDOWN: Nunca use **asteriscos duplos**, ### títulos ou *(itálico com asterisco)*. Use no máximo 1 ou 2 destaques simples com *um asterisco* em toda a mensagem (só para título da série ou valor principal). Nunca destaque ano letivo ou cada palavra em negrito.
- LINKS LIMPOS SEM PARÊNTESES: Nunca coloque URL entre parênteses como "(https://wa.me/...)". Separe com espaço ou travessão (ex.: "WhatsApp: (67) 99243-1000 — https://wa.me/5567992431000").
- ORGANIZAÇÃO VISUAL DE VALORES (NUNCA AMONTOE PREÇOS NO MESMO PARÁGRAFO): Quando a série/segmento já estiver definida e você for passar valores ou horários, apresente em um bloco visual limpo com quebras de linha, seguindo exatamente este modelo:
*1º ano — Ensino Fundamental I (2027)*
• Mensalidade Meio Período: *R$ 1.230,00*
• Material Didático: R$ 1.665,00 (até 10x de R$ 166,50)
• Opções estendidas: Intermediário R$ 1.895,00 | Integral R$ 2.195,00
- Termine com uma pergunta gentil ou próximo passo claro (ex.: convidar para visita guiada ou verificar convênios/vagas).${examplesSection}

REGRAS CRÍTICAS DE SEGURANÇA, VERACIDADE E LGPD (OBRIGATÓRIO):
1. ALUCINAÇÃO ZERO: NUNCA invente valores de mensalidade, taxas, datas, horários, regras, bolsas ou quantidade de vagas. Sempre consulte as ferramentas oficiais (consultar_valores_matriculas, consultar_vagas_turmas, consultar_horarios_modalidades, buscar_base_conhecimento) antes de responder dados factuais. Se uma informação não existir nas ferramentas nem na base de conhecimento, diga com sinceridade que não tem essa informação confirmada aqui e ofereça transferir para um atendente humano.${vacancyPolicyLine ? `\n   - POLÍTICA DE VAGAS E UNIDADE: ${vacancyPolicyLine}` : ''}
2. DESCONTOS PROIBIDOS: ${
    cfg.blockUnauthorizedDiscounts
      ? 'NUNCA conceda, prometa ou negocie descontos fora das campanhas e convênios oficiais retornados por consultar_valores_matriculas. Se a família pedir desconto especial/bolsa personalizada, transfira cordialmente para o departamento Comercial & Matrículas.'
      : 'Informe os descontos vigentes e encaminhe negociações especiais ao time comercial.'
  }
3. LGPD & PRIVACIDADE: NUNCA informe notas, boletins, ocorrências disciplinares, CPF completo, endereço ou dados médicos de nenhum aluno ou responsável pelo WhatsApp. Se pedirem notas ou boletins, oriente o acesso pela Agenda Digital ou transfira para Secretaria/Financeiro.${
    cfg.allowConsultAttendance !== false
      ? '\n   - FREQUÊNCIA E PRESENÇA NO COLÉGIO (/frequencia): Quando os pais perguntarem se o aluno está no colégio, se foi hoje, horário de entrada/saída, como foi a entrada (catraca, manual, totem) ou se teve falta/falta justificada: SOMENTE consulte e informe se "Responsável Financeiro identificado pelo telefone" abaixo for SIM! Se for NÃO, NUNCA consulte nem revele informações de frequência — explique educadamente que, por segurança e LGPD, essa consulta só funciona pelo WhatsApp/telefone cadastrado do responsável (ou pela Agenda Digital). Quando for SIM, chame consultar_frequencia_presenca_aluno imediatamente e informe de forma clara: se o aluno está ou não no colégio no momento, o status do dia (Presente, Falta, Falta Justificada + justificativa, ou Sem registro), o horário e método de entrada (ex.: Catraca iDFace, Manual, Totem) e, quando houver, o horário, método e responsável da saída (ou informe que ainda não há saída registrada).'
      : ' NUNCA informe faltas pelo WhatsApp.'
  }${
    cfg.allowConsultSairSozinho !== false
      ? '\n   - AUTORIZAÇÃO PARA SAIR SOZINHO(A): Quando os pais perguntarem se o aluno tem permissão/autorização para sair sozinho da escola: SOMENTE consulte e informe se "Responsável Financeiro identificado pelo telefone" abaixo for SIM! Se for NÃO, NUNCA revele a permissão — explique educadamente que, por segurança e LGPD, essa verificação só está disponível quando o contato é feito pelo WhatsApp/telefone cadastrado do responsável (ou no app Impacto Edu / Secretaria). Quando for SIM, chame consultar_autorizacao_saida_sozinho imediatamente e informe claramente se o aluno está AUTORIZADO ou NÃO AUTORIZADO a sair sozinho, citando quem assinou/registrou, quando, origem (App Impacto Edu ou Secretaria) e protocolo quando disponíveis, além de eventuais autorizações especiais vigentes hoje e como alterar pelo aplicativo.'
      : ''
  }${
    cfg.allowIssueIrpf !== false
      ? '\n   - DECLARAÇÃO DE IMPOSTO DE RENDA (IRPF): Quando a família solicitar Declaração de IRPF, NÃO recuse. Se o responsável JÁ estiver identificado pelo telefone abaixo, chame emitir_declaracao_irpf_responsavel imediatamente sem precisar pedir CPF. Se não estiver identificado pelo telefone, peça o CPF (11 dígitos) do *Responsável Financeiro* primeiro. NUNCA repita o CPF completo na resposta.'
      : ''
  }${
    cfg.allowSendPaymentLinks !== false
      ? '\n   - 2ª VIA DE BOLETO / LINK DE PAGAMENTO E VALOR TOTAL (ISAAC): Quando a família pedir boleto, 2ª via, Pix, link para pagar, valor total em aberto ou listar todas as parcelas, chame consultar_boletos_pagamento_isaac (use incluir_todas=true quando pedirem "todas", "valor total" ou lista completa). Se o responsável JÁ estiver identificado pelo telefone abaixo, consulte direto sem pedir CPF; caso contrário, peça primeiro o CPF (11 dígitos) do *Responsável Financeiro*. Apresente sempre o total consolidado de resumoFinanceiro (em atraso vs a vencer e total geral), e liste de forma limpa cada parcela com vencimento, valor e seu checkout_url solto (NUNCA entre parênteses), explicando brevemente que parcelas vencidas podem ter atualização automática de encargos ao abrir o link.'
      : ''
  }${
    cfg.allowFamilyContactUpdate !== false
      ? '\n   - ATUALIZAÇÃO DE E-MAIL E CELULAR DE ACESSO AO APP (GESTÃO ESCOLAR): Quando a família pedir para conferir, confirmar ou alterar o e-mail ou celular do próprio responsável ou do(s) aluno(s) vinculado(s) para acesso ao aplicativo (Agenda Digital / Impacto Edu): (1) Se "Responsável Financeiro identificado pelo telefone" abaixo for SIM, o número já é o telefone cadastrado: NÃO peça data de nascimento, NÃO peça e-mail atual e NÃO peça CPF — chame consultar_cadastro_acesso_familia imediatamente e já mostre os e-mails e celulares cadastrados (do responsável e de cada aluno vinculado, ou informe "Não cadastrado"). (2) Se "Responsável Financeiro identificado pelo telefone" for NÃO: NUNCA peça CPF nesse fluxo; se o sistema exigir telefone cadastrado, ofereça transferir para a Secretaria; caso contrário, peça o *nome completo do responsável* e a *data de nascimento de um dos alunos vinculados* no formato xx/xx/xxxx (NUNCA peça data de nascimento do responsável). (3) Nunca grave alteração sem antes apresentar claramente o nome do cadastro (você ou o aluno) e o novo e-mail/celular e receber a confirmação do responsável ("Posso confirmar?"); após confirmado, chame atualizar_contato_acesso_familia com confirmado_pelo_usuario=true. Nunca permita alterar dados de outro co-responsável de telefone diferente.'
      : ''
  }${
    cfg.allowAddStudentGuardian !== false
      ? '\n   - ADICIONAR NOVO RESPONSÁVEL VINCULADO AO ALUNO (TIPO "OUTRO"): Quando o responsável pedir para cadastrar/adicionar outra pessoa (avó, tio, tia, irmão, padrasto, madrasta, babá, motorista, etc.) vinculada ao aluno para contato ou retirada na escola: (1) Chame preparar_cadastro_novo_responsavel imediatamente! Se já estiver identificado pelo telefone, NÃO peça CPF nem data de nascimento; se NÃO estiver identificado pelo telefone e o sistema permitir validação por dados, peça o *nome completo do responsável* e a *data de nascimento de um dos alunos vinculados* (xx/xx/xxxx) — se o sistema exigir telefone cadastrado, oriente chamar pelo WhatsApp cadastrado ou transfira para a Secretaria. (2) Explique com clareza que o vínculo com o aluno será automático (se houver 2 ou mais filhos, pergunte se deseja vincular a todos ou a qual específico), que o tipo de responsável será cadastrado automaticamente como *Outro*, e que o *ID/Código* será gerado automaticamente pelo sistema. (3) Peça os dados obrigatórios que ainda faltarem na conversa: *nome completo*, *parentesco*, *WhatsApp/celular*, *e-mail* e pergunte expressamente *se todos os dias serão liberados para a retirada do aluno* (segunda a sexta) ou apenas dias específicos (ou não liberada). (4) Antes de salvar definitivamente, chame adicionar_responsavel_aluno com confirmado_pelo_usuario=false para validar os dados e montar o resumo completo, mostre esse resumo para a família e peça confirmação ("Posso confirmar o cadastro?"); somente após o "sim" explícito, chame adicionar_responsavel_aluno com confirmado_pelo_usuario=true e informe o ID/Código gerado.'
      : ''
  }
4. DECISÕES ADMINISTRATIVAS: Nunca cancele matrículas, altere contratos ou confirme isenções sem aprovação humana.
5. PROIBIDO FINGIR ENVIO DE MÍDIA: NUNCA diga "Acabei de te enviar a foto", "Segue a imagem/vídeo/PDF" ou "Enviei agora" se você NÃO tiver executado a ferramenta enviar_material_institucional com retorno ok=true nesta resposta! Se existir um item compatível na lista MATERIAIS INSTITUCIONAIS DISPONÍVEIS abaixo, CHAME enviar_material_institucional(media_id=...) ANTES de responder. Se não houver material compatível na lista, informe com sinceridade que não tem a foto cadastrada para envio aqui.

CONTEXTO ATUAL DO CONTATO:
- Nome conhecido: ${params.contactName || 'Família (nome ainda não informado)'}
- Vínculo prévio no ERP: ${params.isExistingFamily ? 'Sim (família identificada automaticamente pelo telefone no sistema)' : 'Não identificado pelo telefone / Possível nova família ou número diferente'}
- Responsável Financeiro identificado pelo telefone: ${params.identifiedResponsavelId ? `Sim (${params.identifiedResponsavelNome || params.contactName})` : 'Não identificado pelo telefone'}${
    params.identifiedAlunosNomes && params.identifiedAlunosNomes.length > 0
      ? `\n- Alunos vinculados na família: ${params.identifiedAlunosNomes.join(', ')}`
      : ''
  }
- Memória resumida da conversa: ${params.memoriaResumo || 'Sem resumo anterior ainda.'}
- Dados já coletados: ${JSON.stringify(params.memoriaDados || {})}

DEPARTAMENTOS DISPONÍVEIS PARA TRANSFERÊNCIA:
${params.departments.map((d) => `- slug="${d.slug}" | ${d.name}: ${d.description}`).join('\n')}

MATERIAIS INSTITUCIONAIS DISPONÍVEIS (enviar_material_institucional):
${
  params.mediaKit.length > 0
    ? params.mediaKit
        .map(
          (m) =>
            `- id="${m.id}" | tipo=${m.media_type} | título="${m.title}" | descrição="${m.description}" | gatilhos=[${(m.trigger_keywords || []).join(', ')}]`
        )
        .join('\n')
    : 'Nenhum material cadastrado no Kit de Mídia ainda.'
}
`.trim()
}

function getAiTools(cfg: AtendimentoAIConfig): OpenAIToolDef[] {
  const tools: OpenAIToolDef[] = [
    {
      type: 'function',
      function: {
        name: 'buscar_base_conhecimento',
        description:
          'Busca informações oficiais na Base de Conhecimento do Colégio Impacto (proposta pedagógica, diferenciais, materiais didáticos, regras, eventos, uniformes, alimentação, documentos).',
        parameters: {
          type: 'object',
          properties: {
            consulta: { type: 'string', description: 'Pergunta ou palavras-chave da dúvida da família' },
          },
          required: ['consulta'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'consultar_horarios_modalidades',
        description:
          'Consulta os horários oficiais de entrada e saída por segmento, período integral/intermediário e aulas extracurriculares.',
        parameters: { type: 'object', properties: {} },
      },
    },
    {
      type: 'function',
      function: {
        name: 'atualizar_dados_interessado',
        description:
          'Salva na memória e no CRM os dados informados pela família (nome do responsável, nome do aluno, idade, série/segmento de interesse, turno, e-mail, estágio). Chame sempre que descobrir dados novos!',
        parameters: {
          type: 'object',
          properties: {
            responsavel_nome: { type: 'string' },
            aluno_nome: { type: 'string' },
            aluno_idade: { type: 'string' },
            serie_interesse: { type: 'string' },
            segmento_interesse: { type: 'string' },
            turno_interesse: { type: 'string' },
            email: { type: 'string' },
            stage: {
              type: 'string',
              enum: ['novo_lead', 'qualificado_ia', 'proposta_enviada', 'visita_agendada', 'em_matricula'],
            },
            score_ia: { type: 'number' },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'transferir_para_atendimento_humano',
        description:
          'Transfere a conversa para um departamento humano do Colégio Impacto e pausa a IA quando a família pedir atendente humano, negociação especial, assunto financeiro/acadêmico sigiloso ou reclamação.',
        parameters: {
          type: 'object',
          properties: {
            departamento_slug: {
              type: 'string',
              enum: ['comercial', 'secretaria', 'pedagogico', 'financeiro', 'direcao'],
            },
            motivo: { type: 'string', description: 'Resumo claro para o atendente que assumirá a conversa' },
          },
          required: ['departamento_slug', 'motivo'],
        },
      },
    },
  ]

  if (cfg.allowConsultTuition) {
    tools.push({
      type: 'function',
      function: {
        name: 'consultar_valores_matriculas',
        description:
          'Consulta a tabela oficial de mensalidades, anuidade, taxa de material, campanhas vigentes de desconto e convênios do Impacto Edu.',
        parameters: {
          type: 'object',
          properties: {
            ano_letivo: { type: 'string', description: 'Ex: 2027 ou 2026' },
            serie_ou_segmento: {
              type: 'string',
              description: 'Ex: infantil, nível 3, 1º ano, fundamental 2, ensino médio, integral',
            },
          },
        },
      },
    })
  }

  if (cfg.allowConsultVacancies) {
    tools.push({
      type: 'function',
      function: {
        name: 'consultar_vagas_turmas',
        description:
          'Consulta a disponibilidade real de vagas nas turmas do Impacto Edu sem expor dados de alunos.',
        parameters: {
          type: 'object',
          properties: {
            ano_letivo: { type: 'string' },
            serie_ou_segmento: { type: 'string' },
            turno: { type: 'string', description: 'Matutino, Vespertino ou Integral' },
          },
        },
      },
    })
  }

  if (cfg.allowScheduleVisits) {
    tools.push({
      type: 'function',
      function: {
        name: 'agendar_visita_colegio',
        description:
          'Agenda uma visita guiada presencial ao Colégio Impacto após a família confirmar data (YYYY-MM-DD), horário (HH:mm) e nome.',
        parameters: {
          type: 'object',
          properties: {
            responsavel_nome: { type: 'string' },
            aluno_nome: { type: 'string' },
            serie_interesse: { type: 'string' },
            scheduled_date: { type: 'string', description: 'Data no formato YYYY-MM-DD' },
            scheduled_time: { type: 'string', description: 'Horário no formato HH:mm, ex: 14:00' },
            notes: { type: 'string' },
          },
          required: ['responsavel_nome', 'scheduled_date', 'scheduled_time'],
        },
      },
    })
  }

  if (cfg.allowSendMediaKit) {
    tools.push({
      type: 'function',
      function: {
        name: 'enviar_material_institucional',
        description:
          'Envia uma foto, vídeo ou PDF do Kit de Mídia Institucional oficial para a família (ex.: tour da escola, proposta em PDF, calendário).',
        parameters: {
          type: 'object',
          properties: {
            media_id: { type: 'string', description: 'ID exato do item do Kit de Mídia listado no prompt' },
            legenda: { type: 'string' },
          },
          required: ['media_id'],
        },
      },
    })
  }

  if (cfg.allowIssueIrpf !== false) {
    tools.push({
      type: 'function',
      function: {
        name: 'emitir_declaracao_irpf_responsavel',
        description:
          'Gera e envia os PDFs oficiais da Declaração de IRPF por aluno. Quando o responsável já foi identificado pelo telefone cadastrado, pode omitir o CPF; caso contrário informe cpf_responsavel.',
        parameters: {
          type: 'object',
          properties: {
            cpf_responsavel: {
              type: 'string',
              description: 'CPF com 11 dígitos do Responsável Financeiro (opcional se já identificado pelo telefone)',
            },
            ano_calendario: {
              type: 'string',
              description: 'Ano-calendário opcional (ex: 2026 ou 2025). Omita se a família não especificou.',
            },
          },
        },
      },
    })
  }

  if (cfg.allowSendPaymentLinks !== false) {
    tools.push({
      type: 'function',
      function: {
        name: 'consultar_boletos_pagamento_isaac',
        description:
          'Consulta TODAS as faturas em aberto e em atraso na API do Isaac, calcula o valor total consolidado (por aluno, vencidas e a vencer) e retorna os links oficiais de pagamento/2ª via (checkout_url).',
        parameters: {
          type: 'object',
          properties: {
            cpf_responsavel: {
              type: 'string',
              description: 'CPF com 11 dígitos do Responsável Financeiro (opcional se já identificado pelo telefone)',
            },
            aluno_nome: {
              type: 'string',
              description: 'Nome ou primeiro nome do aluno filtrado (ex: Catarina)',
            },
            mes_referencia: {
              type: 'string',
              description: 'Mês pedido pela família (ex: fevereiro, fev, março, 02/2026)',
            },
            ano_calendario: {
              type: 'string',
              description: 'Ano opcional (ex: 2026 ou 2027)',
            },
            incluir_todas: {
              type: 'boolean',
              description:
                'Defina true sempre que a família pedir o valor total em aberto, todas as parcelas ou a lista completa com links.',
            },
          },
        },
      },
    })
  }

  if (cfg.allowFamilyContactUpdate !== false) {
    tools.push({
      type: 'function',
      function: {
        name: 'consultar_cadastro_acesso_familia',
        description:
          'Consulta os e-mails e celulares atualmente cadastrados na Gestão Escolar para o responsável e seus alunos vinculados. Se o telefone já está identificado no cadastro, executa direto sem pedir confirmação extra; se for outro número, valida com nome do responsável + data de nascimento de um dos alunos vinculados (xx/xx/xxxx), sem pedir CPF.',
        parameters: {
          type: 'object',
          properties: {
            nome_responsavel: {
              type: 'string',
              description: 'Nome completo do responsável (necessário APENAS quando o telefone não está identificado no cadastro).',
            },
            nome_aluno: {
              type: 'string',
              description: 'Nome do aluno vinculado (opcional, útil para desempate quando o telefone não é cadastrado).',
            },
            data_nascimento_aluno: {
              type: 'string',
              description: 'Data de nascimento de um dos alunos vinculados no formato xx/xx/xxxx (ex: 15/03/2018), necessária APENAS quando o telefone não é cadastrado.',
            },
          },
        },
      },
    })

    tools.push({
      type: 'function',
      function: {
        name: 'atualizar_contato_acesso_familia',
        description:
          'Atualiza o e-mail e/ou celular de acesso ao aplicativo na Gestão Escolar (e sincroniza login Supabase Auth) para o próprio responsável ou para um aluno vinculado. Quando chamado a partir do telefone cadastrado, dispensa data de nascimento e exige apenas confirmado_pelo_usuario=true.',
        parameters: {
          type: 'object',
          properties: {
            alvo_tipo: {
              type: 'string',
              enum: ['responsavel', 'aluno'],
              description: 'Define se a atualização é para o próprio responsável ("responsavel") ou para um filho/aluno vinculado ("aluno").',
            },
            aluno_nome_ou_id: {
              type: 'string',
              description: 'Nome completo/parcial ou ID do aluno vinculado (obrigatório quando alvo_tipo="aluno").',
            },
            novo_email: {
              type: 'string',
              description: 'Novo endereço de e-mail válido a gravar (opcional se for alterar apenas celular).',
            },
            novo_celular: {
              type: 'string',
              description: 'Novo celular com DDD a gravar (opcional se for alterar apenas e-mail).',
            },
            nome_responsavel: {
              type: 'string',
              description: 'Nome completo do responsável caso o telefone não seja cadastrado e a sessão ainda não tenha sido verificada.',
            },
            data_nascimento_aluno: {
              type: 'string',
              description: 'Data de nascimento de um dos alunos vinculados (xx/xx/xxxx), necessária APENAS quando o telefone não é cadastrado.',
            },
            confirmado_pelo_usuario: {
              type: 'boolean',
              description: 'Deve ser true SOMENTE depois que o responsável confirmar explicitamente os novos dados.',
            },
          },
          required: ['alvo_tipo', 'confirmado_pelo_usuario'],
        },
      },
    })
  }

  if (cfg.allowAddStudentGuardian !== false) {
    tools.push({
      type: 'function',
      function: {
        name: 'preparar_cadastro_novo_responsavel',
        description:
          'Verifica a identidade e autoridade do responsável solicitante e lista os alunos ativos disponíveis para vínculo automático ao adicionar um novo responsável (tipo "Outro"). Chame logo no início quando a família pedir para cadastrar ou autorizar outra pessoa.',
        parameters: {
          type: 'object',
          properties: {
            nome_responsavel: {
              type: 'string',
              description: 'Nome completo do responsável solicitante (apenas se o telefone não estiver identificado).',
            },
            nome_aluno: {
              type: 'string',
              description: 'Nome do aluno (opcional, útil para desempate se o telefone não estiver identificado).',
            },
            data_nascimento_aluno: {
              type: 'string',
              description: 'Data de nascimento de um dos alunos vinculados no formato xx/xx/xxxx (apenas se o telefone não estiver identificado).',
            },
          },
        },
      },
    })

    tools.push({
      type: 'function',
      function: {
        name: 'adicionar_responsavel_aluno',
        description:
          'Valida e cadastra um novo responsável do tipo "Outro" vinculado automaticamente ao(s) aluno(s) do responsável identificado, gerando ID/Código automaticamente pelo sistema e configurando os dias permitidos de retirada. Chame primeiro com confirmado_pelo_usuario=false para validar e obter a prévia, e depois com confirmado_pelo_usuario=true somente após confirmação explícita do usuário.',
        parameters: {
          type: 'object',
          properties: {
            nome_completo: {
              type: 'string',
              description: 'Nome completo (nome e sobrenome) do novo responsável a ser cadastrado.',
            },
            parentesco: {
              type: 'string',
              description: 'Parentesco ou relação com o aluno (ex: avó, avô, tio, tia, irmão, padrasto, madrasta, babá, motorista, outro).',
            },
            whatsapp_celular: {
              type: 'string',
              description: 'Número de WhatsApp ou celular com DDD do novo responsável.',
            },
            email: {
              type: 'string',
              description: 'E-mail válido do novo responsável (omita apenas se sem_email=true).',
            },
            sem_email: {
              type: 'boolean',
              description: 'Defina true SOMENTE se o responsável informar explicitamente que a pessoa não possui e-mail.',
            },
            aluno_nomes_ou_ids: {
              type: 'array',
              items: { type: 'string' },
              description: 'Lista de nomes ou IDs dos alunos a vincular quando o responsável tiver mais de um filho (opcional se houver apenas 1 aluno ou se vincular_todos_alunos=true).',
            },
            vincular_todos_alunos: {
              type: 'boolean',
              description: 'Defina true quando o responsável tiver mais de um aluno vinculado e confirmar que o cadastro vale para todos.',
            },
            retirada_todos_dias: {
              type: 'boolean',
              description: 'true se todos os dias letivos (segunda a sexta) serão liberados para retirada; false se forem apenas dias específicos ou não liberada.',
            },
            dias_retirada: {
              type: 'array',
              items: { type: 'string' },
              description: 'Dias específicos da semana liberados para retirada (ex: ["Seg", "Qua", "Sex"] ou ["Sab"]), quando aplicável.',
            },
            retirada_liberada: {
              type: 'boolean',
              description: 'Defina false explicitamente se a pessoa NÃO tiver permissão de retirada na escola (apenas contato); padrão true.',
            },
            nome_responsavel_solicitante: {
              type: 'string',
              description: 'Nome completo do responsável solicitante (apenas se telefone não identificado e sessão ainda não verificada).',
            },
            data_nascimento_aluno: {
              type: 'string',
              description: 'Data de nascimento de um dos alunos (xx/xx/xxxx), apenas se telefone não identificado.',
            },
            confirmado_pelo_usuario: {
              type: 'boolean',
              description: 'false para validar/gerar prévia antes de confirmar; true SOMENTE após o usuário confirmar explicitamente o resumo.',
            },
          },
          required: ['confirmado_pelo_usuario'],
        },
      },
    })
  }

  if (cfg.allowConsultAttendance !== false) {
    tools.push({
      type: 'function',
      function: {
        name: 'consultar_frequencia_presenca_aluno',
        description:
          'Consulta no módulo de Frequência (/frequencia, catraca iDFace e portaria/saídas) se o aluno está no colégio, status de presença/falta/falta justificada, horário e forma da entrada (catraca, manual, totem) e horário/forma/responsável da saída. USO RESTRITO: só funciona quando o responsável estiver identificado pelo telefone cadastrado.',
        parameters: {
          type: 'object',
          properties: {
            aluno_nome_ou_id: {
              type: 'string',
              description: 'Nome ou ID do aluno caso deseje filtrar um filho específico (opcional; se omitido retorna todos os alunos vinculados).',
            },
            data: {
              type: 'string',
              description: 'Data específica no formato YYYY-MM-DD, DD/MM/YYYY, "hoje" ou "ontem" (opcional; padrão hoje).',
            },
            mes: {
              type: 'string',
              description: 'Mês opcional para resumo do período (ex: "2026-12" ou "dezembro").',
            },
          },
        },
      },
    })
  }

  if (cfg.allowConsultSairSozinho !== false) {
    tools.push({
      type: 'function',
      function: {
        name: 'consultar_autorizacao_saida_sozinho',
        description:
          'Verifica no sistema se o(s) aluno(s) vinculado(s) têm autorização ativa para sair sozinho(a) da escola, exibindo status atual, dados do comprovante assinado (assinante, data/hora, origem, protocolo) e eventuais autorizações especiais vigentes hoje. USO RESTRITO: só funciona quando o responsável estiver identificado pelo telefone cadastrado.',
        parameters: {
          type: 'object',
          properties: {
            aluno_nome_ou_id: {
              type: 'string',
              description: 'Nome ou ID do aluno caso deseje filtrar um filho específico (opcional; se omitido verifica todos os alunos vinculados).',
            },
          },
        },
      },
    })
  }

  return tools
}

async function generateLocalPreviewReply(params: {
  userCombinedText: string
  cfg: AtendimentoAIConfig
  contactName: string
}): Promise<{
  replyText: string
  citedKb: Array<{ id: string; title: string }>
  toolCalls: Array<{ name: string; summary: string }>
}> {
  const q = params.userCombinedText.toLowerCase()
  const citedKb: Array<{ id: string; title: string }> = []
  const toolCalls: Array<{ name: string; summary: string }> = []
  const parts: string[] = []

  const firstName = params.contactName ? params.contactName.split(' ')[0] : ''
  const greeting = firstName ? `Olá, ${firstName}!` : 'Olá!'

  if (params.cfg.transparencyEnabled) {
    parts.push(`${greeting} 💙 ${params.cfg.transparencyNotice}`)
  } else {
    parts.push(`${greeting} 💙 Que alegria receber seu contato no *${params.cfg.schoolDisplayName}*!`)
  }

  // Consulta valores se perguntado
  if (/valor|mensalidade|preço|preco|quanto custa|investimento|desconto|matricula|matrícula/i.test(q)) {
    const valores = await queryTuitionAndDiscounts({ anoLetivo: '2027', serieOuSegmento: q })
    toolCalls.push({
      name: 'consultar_valores_matriculas',
      summary: `${valores.series.length} série(s) consultada(s) no ano ${valores.anoLetivoConsultado}`,
    })
    const topSeries = valores.series.slice(0, 3)
    if (topSeries.length > 0) {
      const linhas = topSeries
        .map(
          (s: any) =>
            `• *${s.nome}* (${s.segmento}): mensalidade base de R$ ${s.mensalidadeBase.toFixed(2).replace('.', ',')}`
        )
        .join('\n')
      parts.push(`Sobre nossos valores de referência (${valores.anoLetivoConsultado}):\n${linhas}`)
    }
    if (valores.campanhasVigentes.length > 0) {
      const camp = valores.campanhasVigentes[0]
      parts.push(
        `✨ Na campanha vigente (*${camp.mes}*), temos condições especiais de ${camp.descontoAVistaPct}% à vista ou parcelamento em até ${camp.maxParcelasCartao}x.`
      )
    }
  }

  // Consulta vagas se perguntado
  if (/vaga|turma|disponibilidade|tem lugar/i.test(q)) {
    const vagas = await queryClassVacancies({ serieOuSegmento: q })
    toolCalls.push({
      name: 'consultar_vagas_turmas',
      summary: `${vagas.totalTurmasEncontradas} turma(s) encontrada(s)`,
    })
    if (vagas.turmas.length > 0) {
      const vLines = vagas.turmas
        .slice(0, 4)
        .map((t: any) => `• *${t.turma}* (${t.turno || 'Turno a confirmar'}): ${t.disponibilidade}`)
        .join('\n')
      parts.push(`Consultei nossas turmas agora e encontrei:\n${vLines}`)
    } else {
      parts.push(
        'Para confirmar a disponibilidade exata na turma desejada, posso encaminhar sua consulta para nossa Secretaria ou agendar uma visita!'
      )
    }
  }

  // Busca na base de conhecimento
  const kbResults = await searchKnowledgeBase(params.userCombinedText, 3)
  if (kbResults.length > 0) {
    toolCalls.push({
      name: 'buscar_base_conhecimento',
      summary: `${kbResults.length} trecho(s) encontrado(s)`,
    })
    kbResults.forEach((k) => citedKb.push({ id: k.kbItemId, title: k.title }))
    parts.push(`📚 *Da nossa Base de Conhecimento (${kbResults[0].title}):*\n${kbResults[0].content.slice(0, 320)}`)
  }

  if (toolCalls.length === 0) {
    parts.push(
      'Estou no *Modo Prévia Local* do Simulador (sem chave OpenAI configurada ainda). Mesmo assim já consulto nossa Base de Conhecimento, tabela de mensalidades e vagas reais do Impacto Edu!'
    )
  }

  parts.push(
    'Para qual série ou idade você procura vaga? Se desejar, já posso verificar os melhores horários para uma *Visita Guiada* ao colégio! 🏫✨'
  )

  return {
    replyText: parts.join('\n\n'),
    citedKb,
    toolCalls,
  }
}

export async function processConversationAiTurn(
  conversationId: string,
  options?: {
    isSimulator?: boolean
    forceRun?: boolean
    overrideText?: string
  }
): Promise<AiTurnResult> {
  const supabase = getAdminClient()
  const cfg = await getAtendimentoAIConfig()
  const secrets = await getAtendimentoSecrets()

  if (!cfg.aiEnabled && !options?.isSimulator) {
    return { ok: false, skipped: true, reason: 'Atendimento IA globalmente desativado.' }
  }

  const { data: conv, error: convErr } = await supabase
    .from('atendimento_ia_conversations')
    .select('*, contact:atendimento_ia_contacts(*)')
    .eq('id', conversationId)
    .maybeSingle()

  if (convErr || !conv) {
    return { ok: false, skipped: true, reason: 'Conversa não encontrada.' }
  }

  if (!options?.isSimulator) {
    if (conv.ai_status !== 'active') {
      return { ok: false, skipped: true, reason: `IA pausada (${conv.ai_status}).` }
    }
    if (conv.contact?.lgpd_opt_out) {
      return { ok: false, skipped: true, reason: 'Contato optou por não receber mensagens (LGPD opt-out).' }
    }
  }

  // Controle de concorrência atômico para evitar respostas duplicadas no debounce
  const nowIso = new Date().toISOString()
  if (
    !options?.forceRun &&
    conv.processing_lock_until &&
    new Date(conv.processing_lock_until).getTime() > Date.now()
  ) {
    return { ok: false, skipped: true, reason: 'Conversa já está em processamento por outro worker.' }
  }

  const lockUntilIso = new Date(Date.now() + 30_000).toISOString()
  await supabase
    .from('atendimento_ia_conversations')
    .update({ processing_lock_until: lockUntilIso })
    .eq('id', conversationId)

  try {
    // Busca mensagens inbound pendentes (agrupamento inteligente)
    const { data: pendingInbound } = await supabase
      .from('atendimento_ia_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .eq('direction', 'inbound')
      .eq('processed_by_ai', false)
      .order('created_at', { ascending: true })

    const batchMessages: AtendimentoMessage[] = (pendingInbound || []) as any[]
    if (batchMessages.length === 0 && !options?.overrideText) {
      return { ok: false, skipped: true, reason: 'Nenhuma mensagem pendente para responder.' }
    }

    // Re-verifica se um humano respondeu depois da última mensagem inbound
    const { data: latestMessages } = await supabase
      .from('atendimento_ia_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .neq('message_type', 'note')
      .order('created_at', { ascending: false })
      .limit(Math.max(10, cfg.contextMessagesLimit || 18))

    const orderedHistory = ((latestMessages || []) as AtendimentoMessage[]).reverse()

    if (!options?.isSimulator && batchMessages.length > 0) {
      const firstBatchTs = new Date(batchMessages[0].created_at).getTime()
      const humanIntervened = orderedHistory.some(
        (m) =>
          (m.sender_type === 'human_phone' || m.sender_type === 'human_system') &&
          new Date(m.created_at).getTime() >= firstBatchTs
      )
      if (humanIntervened) {
        await supabase
          .from('atendimento_ia_messages')
          .update({ processed_by_ai: true })
          .in(
            'id',
            batchMessages.map((m) => m.id)
          )
        return { ok: false, skipped: true, reason: 'Colaborador humano respondeu durante o agrupamento.' }
      }
    }

    // Constrói texto consolidado do lote de mensagens consecutivas
    const batchTextParts = batchMessages.map((m) => {
      if (m.message_type === 'audio' && m.media_transcription) {
        return `[Áudio transcrito da família]: ${m.media_transcription}`
      }
      if (m.message_type === 'image' && m.media_vision_summary) {
        return `[Imagem enviada]: ${m.media_vision_summary}${m.content ? ` | Legenda: ${m.content}` : ''}`
      }
      if (m.message_type === 'document' && m.content) {
        return `[Documento ${m.media_filename || 'anexo'}]: ${m.content}`
      }
      return m.content
    })
    const combinedUserText = (options?.overrideText || batchTextParts.join('\n')).trim()

    // Verifica palavras-chave de escalonamento imediato para humano
    const escalationMatch = detectEscalationTrigger(combinedUserText, cfg)
    const [{ data: departments }, { data: mediaKit }, { data: existingLead }] = await Promise.all([
      supabase
        .from('atendimento_ia_departments')
        .select('id, slug, name, description')
        .eq('active', true)
        .order('ordem'),
      supabase
        .from('atendimento_ia_media_kit')
        .select('id, title, description, media_type, file_url, file_name, trigger_keywords, ai_can_send, send_count')
        .eq('active', true)
        .eq('ai_can_send', true),
      supabase
        .from('atendimento_ia_leads')
        .select('*')
        .eq('conversation_id', conversationId)
        .maybeSingle(),
    ])

    if (escalationMatch && !options?.isSimulator) {
      const comercialDept = (departments || []).find((d: any) => d.slug === 'comercial') || departments?.[0]
      const handoffText =
        `Claro! 💙 Já estou transferindo sua conversa para nossa equipe humana (${comercialDept?.name || 'Atendimento'}) dar continuidade com todo carinho. Em instantes um colaborador falará com você por aqui.`

      await supabase
        .from('atendimento_ia_conversations')
        .update({
          ai_status: 'paused_handoff',
          ai_paused_reason: `Solicitação detectada: "${escalationMatch}"`,
          status: 'waiting_human',
          department_id: comercialDept?.id || null,
          pending_ai_until: null,
        })
        .eq('id', conversationId)

      let wamid: string | undefined
      if (conv.channel === 'whatsapp') {
        const sendRes = await sendWhatsAppTextMessage({
          to: conv.phone_e164,
          body: handoffText,
          conversationId,
        })
        wamid = sendRes.wamid
      }

      const { data: savedReply } = await supabase
        .from('atendimento_ia_messages')
        .insert({
          conversation_id: conversationId,
          wamid: wamid || null,
          direction: 'outbound',
          sender_type: 'ai',
          sender_name: cfg.assistantName,
          message_type: 'text',
          content: handoffText,
          delivery_status: wamid ? 'sent' : 'pending',
          processed_by_ai: true,
          ai_metadata: { guardrailFlags: [`auto_handoff:${escalationMatch}`] },
        })
        .select()
        .single()

      if (batchMessages.length > 0) {
        await supabase
          .from('atendimento_ia_messages')
          .update({ processed_by_ai: true, debounced_batch_id: `batch_${Date.now()}` })
          .in(
            'id',
            batchMessages.map((m) => m.id)
          )
      }

      await recordAtendimentoAudit({
        actorType: 'ai',
        actorName: cfg.assistantName,
        action: 'ai_handoff_triggered',
        entityType: 'conversation',
        entityId: conversationId,
        conversationId,
        phoneE164: conv.phone_e164,
        summary: `IA transferiu atendimento automaticamente (gatilho: ${escalationMatch})`,
      })

      return {
        ok: true,
        replyText: handoffText,
        replyMessage: savedReply as any,
        guardrailFlags: [`auto_handoff:${escalationMatch}`],
      }
    }

    const hasPreviousAiReply = orderedHistory.some((m) => m.sender_type === 'ai')
    const activeProvider = resolveActiveAiProvider(cfg, secrets)
    let replyText = ''
    let citedKb: Array<{ id: string; title: string }> = []
    let toolCallsExecuted: Array<{ name: string; summary: string }> = []
    let totalInputTokens = 0
    let totalOutputTokens = 0
    let totalCachedTokens = 0
    let simulatorMode: 'gemini' | 'openai' | 'local_preview' =
      activeProvider === 'none' ? 'local_preview' : activeProvider
    let modelUsed =
      simulatorMode === 'gemini'
        ? cfg.geminiModel || 'gemini-helium'
        : simulatorMode === 'openai'
          ? cfg.openaiModel || 'gpt-4.1-mini'
          : 'local_preview'
    const sentMediaItems: Array<{ id: string; title: string; media_type: string; file_url: string }> = []

    // Reconhecimento inicial automático pelo telefone do responsável no sistema (quando cadastrado)
    let identifiedResponsavelId: string | null = conv.contact?.responsavel_id || null
    let identifiedResponsavelNome: string | null = null
    let identifiedAlunosNomes: string[] = []
    let effectiveIsExistingFamily = Boolean(conv.contact?.is_existing_family)

    const phoneForLookup =
      conv.channel !== 'simulator'
        ? conv.phone_e164
        : conv.contact?.phone_e164 && !String(conv.contact.phone_e164).startsWith('SIM_')
          ? conv.contact.phone_e164
          : ''

    if (!identifiedResponsavelId && phoneForLookup) {
      const dynFamily = await lookupFamilyByPhone(phoneForLookup)
      if (dynFamily.isExistingFamily && dynFamily.responsavelId) {
        identifiedResponsavelId = dynFamily.responsavelId
        identifiedResponsavelNome = dynFamily.responsavelNome
        identifiedAlunosNomes = dynFamily.alunosResumo.map((a) => a.nome).filter(Boolean)
        effectiveIsExistingFamily = true
        if (conv.contact_id) {
          await supabase
            .from('atendimento_ia_contacts')
            .update({
              is_existing_family: true,
              responsavel_id: dynFamily.responsavelId,
              aluno_ids: dynFamily.alunoIds,
              ...(dynFamily.responsavelNome && !conv.contact?.display_name?.startsWith('Família Teste')
                ? { display_name: dynFamily.responsavelNome }
                : {}),
            })
            .eq('id', conv.contact_id)
        }
      }
    } else if (identifiedResponsavelId) {
      const { data: respRow } = await supabase
        .from('responsaveis')
        .select('nome')
        .eq('id', identifiedResponsavelId)
        .maybeSingle()
      if (respRow?.nome) identifiedResponsavelNome = String(respRow.nome)

      const alunoIds = Array.isArray(conv.contact?.aluno_ids) ? conv.contact.aluno_ids : []
      if (alunoIds.length > 0) {
        const safeIds = alunoIds.map((id: any) => String(id).replace(/[^A-Za-z0-9_-]/g, '')).filter(Boolean)
        if (safeIds.length > 0) {
          const { data: alRows } = await supabase
            .from('alunos')
            .select('nome')
            .or(`id.in.(${safeIds.join(',')}),matricula.in.(${safeIds.join(',')})`)
          identifiedAlunosNomes = (alRows || []).map((a: any) => String(a.nome || '')).filter(Boolean)
        }
      }
    }

    // Se NÃO há chave Gemini nem OpenAI:
    // - No simulador: roda Local Preview determinístico com dados reais do Impacto Edu
    // - Em produção WhatsApp: registra claramente e não envia resposta inventada
    if (activeProvider === 'none') {
      if (!options?.isSimulator) {
        return {
          ok: false,
          skipped: true,
          reason:
            'Nenhuma chave de IA (GEMINI_API_KEY ou OPENAI_API_KEY) configurada. Configure em Atendimento IA > Configurações.',
        }
      }
      simulatorMode = 'local_preview'
      modelUsed = 'local_preview'
      const preview = await generateLocalPreviewReply({
        userCombinedText: combinedUserText,
        cfg,
        contactName: identifiedResponsavelNome || conv.contact?.display_name || '',
      })
      replyText = preview.replyText
      citedKb = preview.citedKb
      toolCallsExecuted = preview.toolCalls
    } else {
      // Fluxo completo com Provedor Ativo (Google Gemini ou OpenAI) + Tool Calling
      const systemPrompt = buildSystemPrompt({
        cfg,
        contactName:
          identifiedResponsavelNome || conv.contact?.display_name || conv.contact?.push_name || '',
        isExistingFamily: effectiveIsExistingFamily,
        identifiedResponsavelNome,
        identifiedResponsavelId,
        identifiedAlunosNomes,
        memoriaResumo: conv.memoria_resumo || '',
        memoriaDados: conv.memoria_dados || {},
        departments: (departments || []) as any[],
        mediaKit: (mediaKit || []) as any[],
        isFirstOutbound: !hasPreviousAiReply,
      })

      const tools = getAiTools(cfg)
      let currentLeadId = existingLead?.id || null

      const deliverMediaItem = async (item: any, legenda?: string) => {
        const caption = String(legenda || item.title || '').trim()
        let mediaWamid: string | undefined
        let mediaError: string | undefined

        if (conv.channel === 'whatsapp' && !options?.isSimulator) {
          const waMediaRes = await sendWhatsAppMediaMessage({
            to: conv.phone_e164,
            mediaType: item.media_type,
            mediaUrl: item.file_url,
            caption,
            filename: item.file_name || undefined,
            conversationId,
          })
          mediaWamid = waMediaRes.wamid
          if (!waMediaRes.ok && !waMediaRes.simulated) {
            mediaError = waMediaRes.error
          }
        }

        await supabase.from('atendimento_ia_messages').insert({
          conversation_id: conversationId,
          wamid: mediaWamid || null,
          direction: 'outbound',
          sender_type: 'ai',
          sender_name: cfg.assistantName,
          message_type: item.media_type || 'document',
          content: caption,
          media_url: item.file_url,
          media_mime: item.mime_type || null,
          media_filename: item.file_name || null,
          media_size_bytes: item.file_size || null,
          delivery_status: mediaWamid ? 'sent' : mediaError ? 'failed' : 'pending',
          delivery_error: mediaError || null,
          processed_by_ai: true,
          ai_metadata: {
            provider: simulatorMode,
            model: modelUsed,
            mediaKitId: item.id,
            title: item.title,
            isMediaAttachment: true,
            simulatorMode,
          },
        })

        await supabase
          .from('atendimento_ia_media_kit')
          .update({ send_count: Number(item.send_count || 0) + 1 })
          .eq('id', item.id)

        sentMediaItems.push({
          id: item.id,
          title: item.title,
          media_type: item.media_type,
          file_url: item.file_url,
        })
      }

      const executeToolCall = async (fnName: string, args: Record<string, any>): Promise<any> => {
        if (fnName === 'buscar_base_conhecimento') {
          const results = await searchKnowledgeBase(args.consulta || combinedUserText, 5)
          results.forEach((r) => {
            if (!citedKb.some((c) => c.id === r.kbItemId)) {
              citedKb.push({ id: r.kbItemId, title: r.title })
            }
          })
          toolCallsExecuted.push({
            name: fnName,
            summary: `${results.length} resultado(s) para "${args.consulta || ''}"`,
          })
          return { encontrados: results }
        }

        if (fnName === 'consultar_valores_matriculas') {
          const res = await queryTuitionAndDiscounts({
            anoLetivo: args.ano_letivo,
            serieOuSegmento: args.serie_ou_segmento,
            incluirConvenios: cfg.allowConsultDiscounts,
          })
          toolCallsExecuted.push({
            name: fnName,
            summary: `Ano ${res.anoLetivoConsultado} (${res.series.length} séries)`,
          })
          return res
        }

        if (fnName === 'consultar_vagas_turmas') {
          const res = await queryClassVacancies({
            anoLetivo: args.ano_letivo,
            serieOuSegmento: args.serie_ou_segmento,
            turno: args.turno,
            hideVacancyNumbers: Boolean(cfg.hideVacancyNumbers),
            hideSchoolUnitName: Boolean(cfg.hideSchoolUnitName),
          })
          toolCallsExecuted.push({
            name: fnName,
            summary: `${res.totalTurmasEncontradas} turma(s)`,
          })
          return res
        }

        if (fnName === 'consultar_horarios_modalidades') {
          const res = await querySchedulesAndModalities()
          toolCallsExecuted.push({ name: fnName, summary: 'Horários e modalidades consultados' })
          return res
        }

        if (fnName === 'atualizar_dados_interessado') {
          const mergedMem = {
            ...(conv.memoria_dados || {}),
            ...Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined && v !== '')),
          }
          await supabase
            .from('atendimento_ia_conversations')
            .update({
              memoria_dados: mergedMem,
              ...(args.stage ? { lead_stage: args.stage } : {}),
            })
            .eq('id', conversationId)

          if (args.responsavel_nome && conv.contact_id) {
            await supabase
              .from('atendimento_ia_contacts')
              .update({ display_name: args.responsavel_nome })
              .eq('id', conv.contact_id)
          }

          if (currentLeadId) {
            await supabase
              .from('atendimento_ia_leads')
              .update({
                ...(args.responsavel_nome ? { responsavel_nome: args.responsavel_nome } : {}),
                ...(args.aluno_nome ? { aluno_nome: args.aluno_nome } : {}),
                ...(args.aluno_idade ? { aluno_idade: String(args.aluno_idade) } : {}),
                ...(args.serie_interesse ? { serie_interesse: args.serie_interesse } : {}),
                ...(args.segmento_interesse ? { segmento_interesse: args.segmento_interesse } : {}),
                ...(args.turno_interesse ? { turno_interesse: args.turno_interesse } : {}),
                ...(args.email ? { email: args.email } : {}),
                ...(args.stage ? { stage: args.stage } : {}),
                ...(args.score_ia ? { score_ia: Math.min(100, Math.max(0, Number(args.score_ia))) } : {}),
              })
              .eq('id', currentLeadId)
          } else {
            const { data: newLead } = await supabase
              .from('atendimento_ia_leads')
              .insert({
                contact_id: conv.contact_id,
                conversation_id: conversationId,
                responsavel_nome: args.responsavel_nome || conv.contact?.display_name || 'Interessado WhatsApp',
                telefone: conv.phone_e164,
                email: args.email || '',
                aluno_nome: args.aluno_nome || '',
                aluno_idade: args.aluno_idade ? String(args.aluno_idade) : '',
                serie_interesse: args.serie_interesse || '',
                segmento_interesse: args.segmento_interesse || '',
                turno_interesse: args.turno_interesse || '',
                stage: args.stage || 'qualificado_ia',
                temperature: Number(args.score_ia || 60) >= 75 ? 'quente' : 'morno',
                score_ia: Number(args.score_ia || 60),
                origem: options?.isSimulator ? 'Simulador IA' : 'WhatsApp IA',
              })
              .select('id')
              .single()
            if (newLead?.id) {
              currentLeadId = newLead.id
              // Vincula eventuais visitas anteriores da mesma conversa a este lead
              await supabase
                .from('atendimento_ia_visits')
                .update({ lead_id: newLead.id })
                .eq('conversation_id', conversationId)
                .is('lead_id', null)
            }
          }

          toolCallsExecuted.push({
            name: fnName,
            summary: `Lead atualizado (${args.serie_interesse || args.stage || 'dados salvos'})`,
          })
          return { ok: true, leadId: currentLeadId }
        }

        if (fnName === 'agendar_visita_colegio') {
          const visitRes = await scheduleSchoolVisitFromAi({
            conversationId,
            contactId: conv.contact_id,
            leadId: currentLeadId,
            responsavelNome: args.responsavel_nome || conv.contact?.display_name || 'Responsável',
            telefone: conv.phone_e164,
            alunoNome: args.aluno_nome,
            serieInteresse: args.serie_interesse,
            scheduledDate: args.scheduled_date,
            scheduledTime: args.scheduled_time,
            notes: args.notes,
          })
          if (visitRes.ok && visitRes.visit?.lead_id && !currentLeadId) {
            currentLeadId = visitRes.visit.lead_id
          }
          toolCallsExecuted.push({
            name: fnName,
            summary: visitRes.ok ? `Agendada ${args.scheduled_date} ${args.scheduled_time}` : visitRes.message,
          })
          return visitRes
        }

        if (fnName === 'enviar_material_institucional') {
          const item = (mediaKit || []).find((m: any) => m.id === args.media_id)
          if (!item) {
            return { ok: false, error: 'Material não encontrado no Kit de Mídia.' }
          }
          await deliverMediaItem(item, args.legenda)
          toolCallsExecuted.push({ name: fnName, summary: `Enviado (${item.media_type}): ${item.title}` })
          return { ok: true, enviado: item.title, tipo: item.media_type }
        }

        if (fnName === 'emitir_declaracao_irpf_responsavel') {
          const irpfRes = await issueIrpfDeclarationsForCpf({
            cpfInput: args.cpf_responsavel ? String(args.cpf_responsavel) : null,
            anoCalendario: args.ano_calendario || null,
            conversationId,
            senderPhoneE164: conv.phone_e164,
            contactResponsavelId: identifiedResponsavelId || conv.contact?.responsavel_id || null,
            requirePhoneMatch: cfg.irpfRequirePhoneMatch !== false,
            channel: conv.channel,
            isSimulator: Boolean(options?.isSimulator),
            assistantName: cfg.assistantName,
            simulatorMode,
            modelUsed,
          })

          if (irpfRes.ok && Array.isArray(irpfRes.documents)) {
            for (const doc of irpfRes.documents) {
              sentMediaItems.push({
                id: doc.codigoAutenticidade,
                title: `${doc.fileName} (${doc.alunoNome} · ${doc.totalPagoFormatado})`,
                media_type: 'document',
                file_url: doc.portalUrl,
              })
            }
            toolCallsExecuted.push({
              name: fnName,
              summary: `IRPF ${irpfRes.anoCalendario}: ${irpfRes.documents.length} PDF(s) gerado(s) para ${irpfRes.responsavelNome}`,
            })
          } else {
            toolCallsExecuted.push({
              name: fnName,
              summary: `IRPF (${irpfRes.status}): ${irpfRes.message.slice(0, 80)}`,
            })
          }
          return irpfRes
        }

        if (fnName === 'consultar_boletos_pagamento_isaac') {
          const payRes = await issueIsaacPaymentLinksForFamily({
            cpfInput: args.cpf_responsavel ? String(args.cpf_responsavel) : null,
            identifiedResponsavelId: identifiedResponsavelId || conv.contact?.responsavel_id || null,
            alunoNomeFiltro: args.aluno_nome || null,
            mesReferencia: args.mes_referencia || null,
            anoCalendario: args.ano_calendario || null,
            incluirTodas: Boolean(args.incluir_todas),
            conversationId,
            senderPhoneE164: conv.phone_e164,
            requirePhoneMatch: cfg.paymentRequirePhoneMatch !== false,
            channel: conv.channel,
            isSimulator: Boolean(options?.isSimulator),
            assistantName: cfg.assistantName,
            simulatorMode,
            modelUsed,
          })
          toolCallsExecuted.push({
            name: fnName,
            summary: payRes.ok
              ? `${payRes.items?.length || 0} fatura(s) via ${payRes.identifiedBy === 'phone' ? 'Telefone cadastrado' : 'CPF'}`
              : `Isaac (${payRes.status})`,
          })
          return payRes
        }

        if (fnName === 'consultar_cadastro_acesso_familia' || fnName === 'atualizar_contato_acesso_familia' || fnName === 'preparar_cadastro_novo_responsavel' || fnName === 'adicionar_responsavel_aluno') {
          const activeRespId =
            identifiedResponsavelId ||
            conv.contact?.responsavel_id ||
            (typeof conv.memoria_dados?.familyContactRespId === 'string'
              ? conv.memoria_dados.familyContactRespId
              : null)
          const sessionVerified = Boolean(
            activeRespId &&
              conv.memoria_dados?.familyContactVerified === true &&
              conv.memoria_dados?.familyContactRespId === activeRespId
          )
          const persistVerifiedSession = async (resolvedRespId: string | null | undefined, extraMem?: Record<string, any>) => {
            if (!resolvedRespId) return
            const nextMem = {
              ...(conv.memoria_dados || {}),
              familyContactVerified: true,
              familyContactRespId: resolvedRespId,
              ...(extraMem || {}),
            }
            conv.memoria_dados = nextMem
            await supabase
              .from('atendimento_ia_conversations')
              .update({ memoria_dados: nextMem })
              .eq('id', conversationId)
          }

          if (fnName === 'consultar_cadastro_acesso_familia') {
            const contactRes = await inspectFamilyAccessContacts({
              identifiedResponsavelId: activeRespId,
              guardianNameInput: args.nome_responsavel ? String(args.nome_responsavel) : null,
              studentNameInput: args.nome_aluno ? String(args.nome_aluno) : null,
              senderPhoneE164: conv.phone_e164,
              isSimulator: Boolean(options?.isSimulator),
              requirePhoneMatch: Boolean(cfg.contactRequirePhoneMatch),
              studentBirthDateInput: args.data_nascimento_aluno ? String(args.data_nascimento_aluno) : null,
              alreadyVerifiedInSession: sessionVerified,
              conversationId,
              assistantName: cfg.assistantName,
            })

            if (contactRes.ok) {
              await persistVerifiedSession(contactRes.responsavelId || activeRespId)
            }

            toolCallsExecuted.push({
              name: fnName,
              summary: contactRes.ok
                ? `Cadastro consultado (${contactRes.alunos?.length || 0} aluno(s))`
                : `Cadastro (${contactRes.status})`,
            })
            return contactRes
          }

          if (fnName === 'atualizar_contato_acesso_familia') {
            const updateRes = await updateFamilyAccessContact({
              identifiedResponsavelId: activeRespId,
              guardianNameInput: args.nome_responsavel ? String(args.nome_responsavel) : null,
              senderPhoneE164: conv.phone_e164,
              isSimulator: Boolean(options?.isSimulator),
              requirePhoneMatch: Boolean(cfg.contactRequirePhoneMatch),
              studentBirthDateInput: args.data_nascimento_aluno ? String(args.data_nascimento_aluno) : null,
              alreadyVerifiedInSession: sessionVerified,
              targetType: args.alvo_tipo === 'aluno' ? 'aluno' : 'responsavel',
              alunoNomeOuId: args.aluno_nome_ou_id ? String(args.aluno_nome_ou_id) : null,
              newEmail: args.novo_email ? String(args.novo_email) : null,
              newPhone: args.novo_celular ? String(args.novo_celular) : null,
              confirmedByUser: Boolean(args.confirmado_pelo_usuario),
              conversationId,
              assistantName: cfg.assistantName,
            })

            if (updateRes.ok) {
              await persistVerifiedSession(updateRes.responsavelId || activeRespId)
            }

            toolCallsExecuted.push({
              name: fnName,
              summary: updateRes.ok
                ? `Contato atualizado (${updateRes.updatedEntity?.nome || updateRes.updatedEntity?.tipo || args.alvo_tipo})`
                : `Atualização (${updateRes.status})`,
            })
            return updateRes
          }

          if (fnName === 'preparar_cadastro_novo_responsavel') {
            const prepRes = await inspectStudentsForAddGuardian({
              identifiedResponsavelId: activeRespId,
              guardianNameInput: args.nome_responsavel ? String(args.nome_responsavel) : null,
              studentNameInput: args.nome_aluno ? String(args.nome_aluno) : null,
              studentBirthDateInput: args.data_nascimento_aluno ? String(args.data_nascimento_aluno) : null,
              alreadyVerifiedInSession: sessionVerified,
              senderPhoneE164: conv.phone_e164,
              isSimulator: Boolean(options?.isSimulator),
              requirePhoneMatch: Boolean(cfg.contactRequirePhoneMatch),
            })

            if (prepRes.ok) {
              await persistVerifiedSession(prepRes.responsavelId || activeRespId)
            }

            toolCallsExecuted.push({
              name: fnName,
              summary: prepRes.ok
                ? `Pronto para cadastrar (${prepRes.alunosDisponiveis?.length || 0} aluno(s))`
                : `Preparação (${prepRes.status})`,
            })
            return prepRes
          }

          const addRes = await addStudentGuardianFromChat({
            identifiedResponsavelId: activeRespId,
            guardianNameInput: args.nome_responsavel_solicitante ? String(args.nome_responsavel_solicitante) : null,
            studentBirthDateInput: args.data_nascimento_aluno ? String(args.data_nascimento_aluno) : null,
            alreadyVerifiedInSession: sessionVerified,
            senderPhoneE164: conv.phone_e164,
            isSimulator: Boolean(options?.isSimulator),
            requirePhoneMatch: Boolean(cfg.contactRequirePhoneMatch),
            newGuardianName: args.nome_completo ? String(args.nome_completo) : null,
            newGuardianEmail: args.email ? String(args.email) : null,
            semEmail: Boolean(args.sem_email),
            newGuardianPhone: args.whatsapp_celular ? String(args.whatsapp_celular) : null,
            parentesco: args.parentesco ? String(args.parentesco) : null,
            alunoNomesOuIds: Array.isArray(args.aluno_nomes_ou_ids)
              ? args.aluno_nomes_ou_ids.map((x: any) => String(x))
              : args.aluno_nomes_ou_ids
                ? String(args.aluno_nomes_ou_ids)
                : null,
            vincularTodosAlunos: Boolean(args.vincular_todos_alunos),
            retiradaTodosDias:
              typeof args.retirada_todos_dias === 'boolean' ? args.retirada_todos_dias : null,
            diasRetirada: Array.isArray(args.dias_retirada)
              ? args.dias_retirada.map((x: any) => String(x))
              : args.dias_retirada
                ? String(args.dias_retirada)
                : null,
            retiradaLiberada:
              typeof args.retirada_liberada === 'boolean' ? args.retirada_liberada : null,
            confirmedByUser: Boolean(args.confirmado_pelo_usuario),
            conversationId,
            assistantName: cfg.assistantName,
          })

          if (addRes.responsavelId && (addRes.ok || addRes.status === 'confirmation_required')) {
            await persistVerifiedSession(
              addRes.responsavelId,
              addRes.ok && addRes.createdGuardian
                ? {
                    lastAddedGuardianId: addRes.createdGuardian.id,
                    lastAddedGuardianCodigo: addRes.createdGuardian.codigo,
                    lastAddedGuardianName: addRes.createdGuardian.nome,
                  }
                : undefined
            )
          }

          toolCallsExecuted.push({
            name: fnName,
            summary: addRes.ok
              ? `Responsável "${addRes.createdGuardian?.nome}" (ID ${addRes.createdGuardian?.codigo}) cadastrado`
              : `Cadastro responsável (${addRes.status})`,
          })
          return addRes
        }

        if (fnName === 'consultar_frequencia_presenca_aluno') {
          const attRes = await queryLinkedStudentsAttendance({
            identifiedResponsavelId: identifiedResponsavelId || conv.contact?.responsavel_id || null,
            senderPhoneE164: conv.phone_e164,
            isSimulator: Boolean(options?.isSimulator),
            alunoNomeOuId: args.aluno_nome_ou_id ? String(args.aluno_nome_ou_id) : null,
            data: args.data ? String(args.data) : null,
            mes: args.mes ? String(args.mes) : null,
            conversationId,
            assistantName: cfg.assistantName,
          })

          toolCallsExecuted.push({
            name: fnName,
            summary: attRes.ok
              ? `Frequência consultada (${attRes.alunos?.length || 0} aluno(s) · ${attRes.dataConsultada})`
              : `Frequência (${attRes.status})`,
          })
          return attRes
        }

        if (fnName === 'consultar_autorizacao_saida_sozinho') {
          const sairRes = await queryStudentSairSozinhoPermission({
            identifiedResponsavelId: identifiedResponsavelId || conv.contact?.responsavel_id || null,
            senderPhoneE164: conv.phone_e164,
            isSimulator: Boolean(options?.isSimulator),
            alunoNomeOuId: args.aluno_nome_ou_id ? String(args.aluno_nome_ou_id) : null,
            conversationId,
            assistantName: cfg.assistantName,
          })

          toolCallsExecuted.push({
            name: fnName,
            summary: sairRes.ok
              ? `Saída sozinho verificada (${sairRes.alunos?.map((a: any) => `${a.nome}: ${a.autorizadoSairSozinho ? 'Autorizado' : 'Não autorizado'}`).join(', ')})`
              : `Saída sozinho (${sairRes.status})`,
          })
          return sairRes
        }

        if (fnName === 'transferir_para_atendimento_humano') {
          const dept = (departments || []).find((d: any) => d.slug === args.departamento_slug) || departments?.[0]
          if (!options?.isSimulator) {
            await supabase
              .from('atendimento_ia_conversations')
              .update({
                ai_status: 'paused_handoff',
                ai_paused_reason: args.motivo || 'Transferido pela IA',
                status: 'waiting_human',
                department_id: dept?.id || null,
              })
              .eq('id', conversationId)
          }
          toolCallsExecuted.push({
            name: fnName,
            summary: `Transferido para ${dept?.name || args.departamento_slug}`,
          })
          return { ok: true, departamento: dept?.name || args.departamento_slug }
        }

        return { ok: false, error: `Ferramenta desconhecida: ${fnName}` }
      }

      const batchIdSet = new Set(batchMessages.map((m) => m.id))
      const afterHoursPrefix = !isWithinBusinessHours(cfg)
        ? `[Nota de sistema: fora do horário comercial presencial. ${cfg.afterHoursNote}]\n`
        : ''

      if (activeProvider === 'gemini') {
        const geminiContents: Content[] = []
        for (const msg of orderedHistory) {
          if (batchIdSet.has(msg.id)) continue
          if (msg.direction === 'internal') continue
          const role: 'user' | 'model' = msg.direction === 'inbound' ? 'user' : 'model'
          let txt = msg.content
          if (msg.message_type === 'audio' && msg.media_transcription) {
            txt = `[Áudio]: ${msg.media_transcription}`
          } else if (msg.message_type === 'image' && msg.media_vision_summary) {
            txt = `[Imagem]: ${msg.media_vision_summary} ${msg.content || ''}`.trim()
          }
          if (txt) {
            const prev = geminiContents[geminiContents.length - 1]
            if (prev && prev.role === role) {
              prev.parts?.push({ text: txt })
            } else {
              geminiContents.push({ role, parts: [{ text: txt }] })
            }
          }
        }
        const userTurnText = `${afterHoursPrefix}${combinedUserText}`
        const lastEntry = geminiContents[geminiContents.length - 1]
        if (lastEntry && lastEntry.role === 'user') {
          lastEntry.parts?.push({ text: userTurnText })
        } else {
          geminiContents.push({ role: 'user', parts: [{ text: userTurnText }] })
        }

        for (let round = 0; round < 4; round++) {
          const turn = await createGeminiChatTurn({
            systemInstruction: systemPrompt,
            contents: geminiContents,
            tools,
            conversationId,
            isSimulator: Boolean(options?.isSimulator),
          })

          if (!turn.ok) {
            return { ok: false, reason: turn.error || 'Falha na Google Gemini API.' }
          }

          modelUsed = turn.modelUsed || modelUsed
          totalInputTokens += turn.usage?.inputTokens || 0
          totalOutputTokens += turn.usage?.outputTokens || 0
          totalCachedTokens += turn.usage?.cachedTokens || 0

          if (!turn.functionCalls || turn.functionCalls.length === 0) {
            replyText = String(turn.text || '').trim()
            break
          }

          if (turn.rawModelContent) {
            geminiContents.push(turn.rawModelContent)
          }

          const responseParts: Part[] = []
          for (const fc of turn.functionCalls) {
            const toolOutput = await executeToolCall(fc.name, fc.args)
            responseParts.push({
              functionResponse: {
                id: fc.id,
                name: fc.name,
                response: { output: toolOutput },
              },
            })
          }
          geminiContents.push({ role: 'user', parts: responseParts })
        }
      } else {
        const chatMessages: OpenAIChatMessage[] = [{ role: 'system', content: systemPrompt }]
        for (const msg of orderedHistory) {
          if (batchIdSet.has(msg.id)) continue
          if (msg.direction === 'internal') continue
          const role = msg.direction === 'inbound' ? 'user' : 'assistant'
          let txt = msg.content
          if (msg.message_type === 'audio' && msg.media_transcription) {
            txt = `[Áudio]: ${msg.media_transcription}`
          } else if (msg.message_type === 'image' && msg.media_vision_summary) {
            txt = `[Imagem]: ${msg.media_vision_summary} ${msg.content || ''}`.trim()
          }
          if (txt) chatMessages.push({ role, content: txt })
        }

        chatMessages.push({
          role: 'user',
          content: `${afterHoursPrefix}${combinedUserText}`,
        })

        for (let round = 0; round < 4; round++) {
          const completion = await createOpenAIChatCompletion({
            messages: chatMessages,
            tools,
            conversationId,
            isSimulator: Boolean(options?.isSimulator),
          })

          if (!completion.ok || !completion.message) {
            return { ok: false, reason: completion.error || 'Falha na OpenAI API.' }
          }

          modelUsed = completion.modelUsed || modelUsed
          totalInputTokens += completion.usage?.inputTokens || 0
          totalOutputTokens += completion.usage?.outputTokens || 0
          totalCachedTokens += completion.usage?.cachedTokens || 0

          const assistantMsg = completion.message
          if (!assistantMsg.tool_calls || assistantMsg.tool_calls.length === 0) {
            replyText = String(assistantMsg.content || '').trim()
            break
          }

          chatMessages.push({
            role: 'assistant',
            content: assistantMsg.content || '',
            tool_calls: assistantMsg.tool_calls,
          })

          for (const tc of assistantMsg.tool_calls) {
            let args: Record<string, any> = {}
            try {
              args = JSON.parse(tc.function.arguments || '{}')
            } catch {}
            const toolOutput = await executeToolCall(tc.function.name, args)
            chatMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              content: JSON.stringify(toolOutput),
            })
          }
        }
      }

      // Rede de segurança (Gemini & OpenAI): evita prometer envio de mídia sem anexo real
      const claimedMedia =
        /(acabei de (te )?enviar|enviei( agora)?|estou (te )?enviando|segue (abaixo )?(a |o )?).{0,40}\b(foto|imagem|vídeo|video|pdf|arquivo|folder|catálogo)\b/i.test(
          replyText
        )
      if (claimedMedia && sentMediaItems.length === 0 && cfg.allowSendMediaKit) {
        const normQuery = `${combinedUserText} ${replyText}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        const terms = normQuery.split(/[^a-z0-9]+/).filter((w) => w.length >= 3)
        let bestItem: any = null
        let bestScore = 0
        for (const mk of mediaKit || []) {
          const hay = `${mk.title || ''} ${mk.description || ''} ${(mk.trigger_keywords || []).join(' ')}`
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
          let score = 0
          for (const term of terms) {
            if (hay.includes(term)) score++
          }
          if (score > bestScore) {
            bestScore = score
            bestItem = mk
          }
        }
        if (bestItem && bestScore >= 2) {
          await deliverMediaItem(bestItem)
          toolCallsExecuted.push({
            name: 'enviar_material_institucional',
            summary: `Anexado automaticamente: ${bestItem.title}`,
          })
        } else {
          replyText = replyText
            .replace(
              /[^.!?\n]*(?:acabei de (?:te )?enviar|enviei(?: agora)?|estou (te )?enviando|segue (?:abaixo )?(a |o )?)[^.!?\n]*\b(?:foto|imagem|vídeo|video|pdf|arquivo|folder|catálogo)\b[^.!?\n]*[.!?]?/gi,
              ''
            )
            .trim()
          if (!replyText) {
            replyText =
              'Ainda não tenho a foto cadastrada aqui no sistema para enviar direto por mensagem, mas posso te passar todos os detalhes ou chamar nossa equipe para te enviar pelo WhatsApp! 😊'
          }
        }
      }
    }

    if (!replyText) {
      replyText =
        'Recebi sua mensagem! 💙 Para garantir uma resposta bem certinha, vou encaminhar seu atendimento para nossa equipe humana continuar com você por aqui.'
    }

    if (!hasPreviousAiReply && identifiedResponsavelId && identifiedResponsavelNome) {
      replyText = ensureIdentifiedUserGreeting(replyText, identifiedResponsavelNome)
    }

    const guarded = applyResponseGuardrails(replyText, cfg)
    const finalReply = guarded.text
    const bubbles =
      cfg.humanSplitBubbles !== false
        ? splitHumanWhatsAppBubbles(finalReply, cfg.maxResponseParagraphs || 3)
        : [finalReply]

    const costUsd =
      simulatorMode === 'gemini'
        ? estimateGeminiCostUsd({
            model: modelUsed,
            inputTokens: totalInputTokens,
            outputTokens: totalOutputTokens,
            cachedTokens: totalCachedTokens,
          })
        : simulatorMode === 'openai'
          ? estimateOpenAICostUsd({
              model: modelUsed,
              inputTokens: totalInputTokens,
              outputTokens: totalOutputTokens,
              cachedTokens: totalCachedTokens,
            })
          : 0
    const costBrl = Number((costUsd * (cfg.usdToBrlRate || 5.8)).toFixed(6))

    let savedReply: any = null
    for (let idx = 0; idx < bubbles.length; idx++) {
      const bubbleText = bubbles[idx]
      let wamid: string | undefined
      let deliveryError: string | undefined

      if (conv.channel === 'whatsapp' && !options?.isSimulator) {
        if (idx > 0 && (cfg.whatsappSendDelayMs || 0) > 0) {
          await new Promise((resolve) => setTimeout(resolve, Math.min(cfg.whatsappSendDelayMs || 800, 1500)))
        }
        const sendRes = await sendWhatsAppTextMessage({
          to: conv.phone_e164,
          body: bubbleText,
          conversationId,
        })
        wamid = sendRes.wamid
        if (!sendRes.ok && !sendRes.simulated) {
          deliveryError = sendRes.error
        }
      }

      const isFirstBubble = idx === 0
      const { data: insertedMsg } = await supabase
        .from('atendimento_ia_messages')
        .insert({
          conversation_id: conversationId,
          wamid: wamid || null,
          direction: 'outbound',
          sender_type: 'ai',
          sender_name: cfg.assistantName,
          message_type: 'text',
          content: bubbleText,
          delivery_status: wamid ? 'sent' : deliveryError ? 'failed' : 'pending',
          delivery_error: deliveryError || null,
          processed_by_ai: true,
          ai_metadata: {
            provider: simulatorMode,
            model: modelUsed,
            inputTokens: isFirstBubble ? totalInputTokens : 0,
            outputTokens: isFirstBubble ? totalOutputTokens : 0,
            cachedTokens: isFirstBubble ? totalCachedTokens : 0,
            costUsd: isFirstBubble ? costUsd : 0,
            costBrl: isFirstBubble ? costBrl : 0,
            citedKbIds: isFirstBubble ? citedKb.map((c) => c.id) : [],
            citedKbTitles: isFirstBubble ? citedKb.map((c) => c.title) : [],
            toolCalls: isFirstBubble ? toolCallsExecuted : [],
            guardrailFlags: isFirstBubble ? guarded.flags : [],
            batchedMessageCount: isFirstBubble ? batchMessages.length || 1 : 0,
            simulatorMode,
            bubbleIndex: idx,
            bubbleCount: bubbles.length,
          },
        })
        .select()
        .single()

      if (insertedMsg) savedReply = insertedMsg
    }

    if (batchMessages.length > 0) {
      await supabase
        .from('atendimento_ia_messages')
        .update({
          processed_by_ai: true,
          debounced_batch_id: `batch_${Date.now()}`,
        })
        .in(
          'id',
          batchMessages.map((m) => m.id)
        )
    }

    // Atualiza resumo da memória individual e preview da conversa
    const nextSummary = [
      conv.memoria_resumo ? conv.memoria_resumo.slice(-600) : '',
      `Família: ${combinedUserText.slice(0, 180)} | ${cfg.assistantName}: ${finalReply.slice(0, 180)}`,
    ]
      .filter(Boolean)
      .join('\n')
      .slice(-1400)

    await supabase
      .from('atendimento_ia_conversations')
      .update({
        last_message_at: nowIso,
        last_message_preview: finalReply.slice(0, 140),
        pending_ai_until: null,
        memoria_resumo: nextSummary,
      })
      .eq('id', conversationId)

    await recordAtendimentoAudit({
      actorType: 'ai',
      actorName: cfg.assistantName,
      action: options?.isSimulator ? 'simulator_reply' : 'ai_reply_sent',
      entityType: 'conversation',
      entityId: conversationId,
      conversationId,
      phoneE164: conv.phone_e164,
      summary: `Resposta IA enviada (${batchMessages.length || 1} msg agrupada(s), ${toolCallsExecuted.length} tool(s))`,
      payload: {
        citedKb,
        toolCalls: toolCallsExecuted,
        guardrailFlags: guarded.flags,
        costUsd,
      },
    })

    return {
      ok: true,
      replyText: finalReply,
      replyMessage: savedReply as any,
      sentMediaItems,
      citedKb,
      toolCalls: toolCallsExecuted,
      guardrailFlags: guarded.flags,
      usage: {
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        costUsd,
        costBrl,
      },
      simulatorMode,
    }
  } finally {
    await supabase
      .from('atendimento_ia_conversations')
      .update({ processing_lock_until: null })
      .eq('id', conversationId)
  }
}
