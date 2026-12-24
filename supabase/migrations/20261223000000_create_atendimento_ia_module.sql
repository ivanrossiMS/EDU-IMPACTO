-- =============================================================================
-- MÓDULO: ATENDIMENTO IA — WHATSAPP INTELIGENTE & CRM DE MATRÍCULAS (Impacto Edu)
-- Migration: 20261223000000_create_atendimento_ia_module.sql
-- Idempotente, segura (RLS com public.is_staff() + service_role), com Realtime.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.set_atendimento_ia_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 1. Departamentos e Roteamento
CREATE TABLE IF NOT EXISTS public.atendimento_ia_departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  color TEXT DEFAULT '#3b82f6',
  routing_keywords TEXT[] DEFAULT '{}',
  staff_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  auto_assign BOOLEAN NOT NULL DEFAULT false,
  active BOOLEAN NOT NULL DEFAULT true,
  ordem INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Contatos WhatsApp (famílias novas ou vinculadas ao ERP)
CREATE TABLE IF NOT EXISTS public.atendimento_ia_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164 TEXT NOT NULL UNIQUE,
  whatsapp_wa_id TEXT,
  display_name TEXT NOT NULL DEFAULT '',
  push_name TEXT DEFAULT '',
  email TEXT DEFAULT '',
  avatar_url TEXT,
  responsavel_id TEXT,
  aluno_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_existing_family BOOLEAN NOT NULL DEFAULT false,
  lgpd_consent_at TIMESTAMPTZ,
  lgpd_consent_version TEXT,
  lgpd_opt_out BOOLEAN NOT NULL DEFAULT false,
  lgpd_opt_out_at TIMESTAMPTZ,
  tags TEXT[] DEFAULT '{}',
  notes TEXT DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aia_contacts_phone ON public.atendimento_ia_contacts(phone_e164);
CREATE INDEX IF NOT EXISTS idx_aia_contacts_resp ON public.atendimento_ia_contacts(responsavel_id);
CREATE INDEX IF NOT EXISTS idx_aia_contacts_opt_out ON public.atendimento_ia_contacts(lgpd_opt_out);

-- 3. Conversas (Inbox em tempo real + estado da IA + memória individual)
CREATE TABLE IF NOT EXISTS public.atendimento_ia_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES public.atendimento_ia_contacts(id) ON DELETE CASCADE,
  phone_e164 TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'simulator')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'waiting_human', 'resolved', 'archived')),
  ai_status TEXT NOT NULL DEFAULT 'active' CHECK (ai_status IN ('active', 'paused_human', 'paused_phone_echo', 'paused_handoff', 'disabled')),
  ai_paused_until TIMESTAMPTZ,
  ai_paused_reason TEXT,
  department_id UUID REFERENCES public.atendimento_ia_departments(id) ON DELETE SET NULL,
  assigned_user_id TEXT,
  assigned_user_name TEXT,
  last_inbound_at TIMESTAMPTZ,
  window_24h_expires_at TIMESTAMPTZ,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_message_preview TEXT DEFAULT '',
  unread_count INTEGER NOT NULL DEFAULT 0,
  pending_ai_until TIMESTAMPTZ,
  processing_lock_until TIMESTAMPTZ,
  memoria_resumo TEXT DEFAULT '',
  memoria_dados JSONB NOT NULL DEFAULT '{}'::jsonb,
  lead_stage TEXT DEFAULT 'novo_lead',
  sentiment TEXT DEFAULT 'neutro',
  intent_last TEXT DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aia_conv_contact ON public.atendimento_ia_conversations(contact_id);
CREATE INDEX IF NOT EXISTS idx_aia_conv_status_last ON public.atendimento_ia_conversations(status, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_aia_conv_pending_ai ON public.atendimento_ia_conversations(pending_ai_until) WHERE pending_ai_until IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_aia_conv_phone_channel ON public.atendimento_ia_conversations(phone_e164, channel);

-- 4. Mensagens (inbound, outbound IA, outbound sistema, echo celular, notas internas)
CREATE TABLE IF NOT EXISTS public.atendimento_ia_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.atendimento_ia_conversations(id) ON DELETE CASCADE,
  wamid TEXT UNIQUE,
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound', 'internal')),
  sender_type TEXT NOT NULL CHECK (sender_type IN ('family', 'ai', 'human_system', 'human_phone', 'system')),
  sender_user_id TEXT,
  sender_name TEXT DEFAULT '',
  message_type TEXT NOT NULL DEFAULT 'text' CHECK (
    message_type IN ('text', 'audio', 'image', 'video', 'document', 'interactive', 'template', 'sticker', 'location', 'note')
  ),
  content TEXT NOT NULL DEFAULT '',
  media_url TEXT,
  media_mime TEXT,
  media_filename TEXT,
  media_size_bytes BIGINT,
  media_transcription TEXT,
  media_vision_summary TEXT,
  ai_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  delivery_status TEXT NOT NULL DEFAULT 'received' CHECK (
    delivery_status IN ('pending', 'sent', 'delivered', 'read', 'failed', 'received')
  ),
  delivery_error TEXT,
  debounced_batch_id TEXT,
  processed_by_ai BOOLEAN NOT NULL DEFAULT false,
  reply_to_wamid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aia_msg_conv_created ON public.atendimento_ia_messages(conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_aia_msg_unprocessed ON public.atendimento_ia_messages(conversation_id, processed_by_ai) WHERE processed_by_ai = false;
CREATE INDEX IF NOT EXISTS idx_aia_msg_wamid ON public.atendimento_ia_messages(wamid) WHERE wamid IS NOT NULL;

-- 5. CRM & Funil de Matrículas (Interessados)
CREATE TABLE IF NOT EXISTS public.atendimento_ia_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID REFERENCES public.atendimento_ia_contacts(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES public.atendimento_ia_conversations(id) ON DELETE SET NULL,
  responsavel_nome TEXT NOT NULL DEFAULT '',
  telefone TEXT NOT NULL DEFAULT '',
  email TEXT DEFAULT '',
  aluno_nome TEXT DEFAULT '',
  aluno_idade TEXT DEFAULT '',
  serie_interesse TEXT DEFAULT '',
  segmento_interesse TEXT DEFAULT '',
  turno_interesse TEXT DEFAULT '',
  ano_letivo TEXT DEFAULT '2027',
  unidade TEXT DEFAULT 'Unidade Centro',
  stage TEXT NOT NULL DEFAULT 'novo_lead' CHECK (
    stage IN ('novo_lead', 'qualificado_ia', 'proposta_enviada', 'visita_agendada', 'visita_realizada', 'em_matricula', 'matriculado', 'perdido')
  ),
  temperature TEXT NOT NULL DEFAULT 'morno' CHECK (temperature IN ('quente', 'morno', 'frio')),
  score_ia INTEGER NOT NULL DEFAULT 50 CHECK (score_ia >= 0 AND score_ia <= 100),
  valor_potencial_mensal NUMERIC(12, 2) DEFAULT 0,
  origem TEXT DEFAULT 'WhatsApp IA',
  assigned_user_id TEXT,
  assigned_user_name TEXT DEFAULT '',
  next_followup_at TIMESTAMPTZ,
  followup_count INTEGER NOT NULL DEFAULT 0,
  lost_reason TEXT DEFAULT '',
  notas TEXT DEFAULT '',
  matricula_protocolo TEXT DEFAULT '',
  dados JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aia_leads_stage ON public.atendimento_ia_leads(stage, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_aia_leads_conv ON public.atendimento_ia_leads(conversation_id);
CREATE INDEX IF NOT EXISTS idx_aia_leads_tel ON public.atendimento_ia_leads(telefone);
CREATE INDEX IF NOT EXISTS idx_aia_leads_followup ON public.atendimento_ia_leads(next_followup_at) WHERE next_followup_at IS NOT NULL;

-- 6. Agendamento de Visitas ao Colégio
CREATE TABLE IF NOT EXISTS public.atendimento_ia_visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID REFERENCES public.atendimento_ia_leads(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES public.atendimento_ia_conversations(id) ON DELETE SET NULL,
  contact_id UUID REFERENCES public.atendimento_ia_contacts(id) ON DELETE SET NULL,
  responsavel_nome TEXT NOT NULL,
  telefone TEXT NOT NULL DEFAULT '',
  email TEXT DEFAULT '',
  aluno_nome TEXT DEFAULT '',
  serie_interesse TEXT DEFAULT '',
  unidade TEXT DEFAULT 'Unidade Centro',
  scheduled_date DATE NOT NULL,
  scheduled_time TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 45,
  host_user_id TEXT,
  host_name TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'agendada' CHECK (
    status IN ('agendada', 'confirmada', 'realizada', 'nao_compareceu', 'cancelada')
  ),
  reminder_24h_sent BOOLEAN NOT NULL DEFAULT false,
  reminder_2h_sent BOOLEAN NOT NULL DEFAULT false,
  notes TEXT DEFAULT '',
  created_by_ai BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aia_visits_date ON public.atendimento_ia_visits(scheduled_date, scheduled_time);
CREATE INDEX IF NOT EXISTS idx_aia_visits_status ON public.atendimento_ia_visits(status);

-- 7. Base de Conhecimento Editável (Documentos, FAQs, Textos, Tabelas)
CREATE TABLE IF NOT EXISTS public.atendimento_ia_kb_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Geral',
  source_type TEXT NOT NULL DEFAULT 'text' CHECK (
    source_type IN ('text', 'faq', 'table', 'pdf', 'docx', 'xlsx', 'csv')
  ),
  content TEXT NOT NULL DEFAULT '',
  structured_data JSONB DEFAULT NULL,
  file_url TEXT,
  file_name TEXT,
  file_size BIGINT,
  tags TEXT[] DEFAULT '{}',
  active BOOLEAN NOT NULL DEFAULT true,
  priority INTEGER NOT NULL DEFAULT 0,
  chunk_count INTEGER NOT NULL DEFAULT 0,
  embedding_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    embedding_status IN ('pending', 'indexed', 'keyword_only', 'error')
  ),
  updated_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aia_kb_active_cat ON public.atendimento_ia_kb_items(active, category);

-- 8. Chunks da Base de Conhecimento (Busca Híbrida: Vetorial OpenAI + Full-Text Português)
CREATE TABLE IF NOT EXISTS public.atendimento_ia_kb_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kb_item_id UUID NOT NULL REFERENCES public.atendimento_ia_kb_items(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL DEFAULT 0,
  content TEXT NOT NULL,
  tokens_estimate INTEGER NOT NULL DEFAULT 0,
  embedding JSONB DEFAULT NULL,
  search_tsv TSVECTOR GENERATED ALWAYS AS (to_tsvector('portuguese', coalesce(content, ''))) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aia_kb_chunks_item ON public.atendimento_ia_kb_chunks(kb_item_id);
CREATE INDEX IF NOT EXISTS idx_aia_kb_chunks_tsv ON public.atendimento_ia_kb_chunks USING GIN(search_tsv);

-- 9. Kit de Mídia Institucional (Fotos, Vídeos, Documentos para envio por IA ou Equipe)
CREATE TABLE IF NOT EXISTS public.atendimento_ia_media_kit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Institucional',
  media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video', 'document', 'audio')),
  file_url TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  mime_type TEXT DEFAULT '',
  file_size BIGINT DEFAULT 0,
  trigger_keywords TEXT[] DEFAULT '{}',
  ai_can_send BOOLEAN NOT NULL DEFAULT true,
  active BOOLEAN NOT NULL DEFAULT true,
  send_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Campanhas de Matrículas
CREATE TABLE IF NOT EXISTS public.atendimento_ia_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  template_name TEXT NOT NULL DEFAULT '',
  template_language TEXT NOT NULL DEFAULT 'pt_BR',
  template_body_preview TEXT NOT NULL DEFAULT '',
  template_variables JSONB NOT NULL DEFAULT '[]'::jsonb,
  target_filter JSONB NOT NULL DEFAULT '{}'::jsonb,
  media_url TEXT,
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (
    status IN ('rascunho', 'agendada', 'enviando', 'concluida', 'pausada', 'cancelada')
  ),
  scheduled_at TIMESTAMPTZ,
  total_recipients INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  delivered_count INTEGER NOT NULL DEFAULT 0,
  read_count INTEGER NOT NULL DEFAULT 0,
  reply_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Destinatários de Campanhas
CREATE TABLE IF NOT EXISTS public.atendimento_ia_campaign_recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.atendimento_ia_campaigns(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES public.atendimento_ia_contacts(id) ON DELETE SET NULL,
  lead_id UUID REFERENCES public.atendimento_ia_leads(id) ON DELETE SET NULL,
  phone_e164 TEXT NOT NULL,
  recipient_name TEXT DEFAULT '',
  variables JSONB NOT NULL DEFAULT '[]'::jsonb,
  wamid TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'sent', 'delivered', 'read', 'replied', 'failed', 'opted_out')
  ),
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  replied_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_aia_camp_rec_camp ON public.atendimento_ia_campaign_recipients(campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_aia_camp_rec_wamid ON public.atendimento_ia_campaign_recipients(wamid) WHERE wamid IS NOT NULL;

-- 12. Automações de Acompanhamento Comercial (Follow-up)
CREATE TABLE IF NOT EXISTS public.atendimento_ia_followup_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  trigger_event TEXT NOT NULL CHECK (
    trigger_event IN ('proposta_sem_resposta', 'lead_inativo', 'visita_lembrete_24h', 'visita_lembrete_2h', 'visita_pos_atendimento', 'no_show_reengajamento')
  ),
  delay_hours INTEGER NOT NULL DEFAULT 24,
  channel_mode TEXT NOT NULL DEFAULT 'auto_window_or_template' CHECK (
    channel_mode IN ('auto_window_or_template', 'template_only', 'inside_24h_only')
  ),
  template_name TEXT DEFAULT '',
  message_template TEXT NOT NULL DEFAULT '',
  max_attempts INTEGER NOT NULL DEFAULT 2,
  active BOOLEAN NOT NULL DEFAULT true,
  execution_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Consumo e Custos de APIs (OpenAI + WhatsApp)
CREATE TABLE IF NOT EXISTS public.atendimento_ia_api_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL CHECK (provider IN ('openai', 'whatsapp')),
  service TEXT NOT NULL CHECK (service IN ('chat', 'transcription', 'vision', 'embedding', 'whatsapp_message')),
  model TEXT NOT NULL DEFAULT '',
  conversation_id UUID REFERENCES public.atendimento_ia_conversations(id) ON DELETE SET NULL,
  is_simulator BOOLEAN NOT NULL DEFAULT false,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cached_tokens INTEGER NOT NULL DEFAULT 0,
  audio_seconds NUMERIC(10, 2) NOT NULL DEFAULT 0,
  message_count INTEGER NOT NULL DEFAULT 0,
  cost_usd NUMERIC(12, 6) NOT NULL DEFAULT 0,
  cost_brl NUMERIC(12, 6) NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aia_usage_created ON public.atendimento_ia_api_usage(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_aia_usage_provider ON public.atendimento_ia_api_usage(provider, service, created_at DESC);

-- 14. Auditoria Específica do Atendimento IA & LGPD
CREATE TABLE IF NOT EXISTS public.atendimento_ia_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('ai', 'staff', 'system', 'webhook')),
  actor_id TEXT,
  actor_name TEXT DEFAULT '',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL DEFAULT '',
  entity_id TEXT,
  conversation_id UUID REFERENCES public.atendimento_ia_conversations(id) ON DELETE SET NULL,
  phone_e164 TEXT,
  summary TEXT NOT NULL DEFAULT '',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  lgpd_sensitive BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aia_audit_created ON public.atendimento_ia_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_aia_audit_conv ON public.atendimento_ia_audit_logs(conversation_id);

-- Triggers de updated_at (idempotente sem DROP)
DO $$
DECLARE
  t TEXT;
  trg_name TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'atendimento_ia_departments',
    'atendimento_ia_contacts',
    'atendimento_ia_conversations',
    'atendimento_ia_leads',
    'atendimento_ia_visits',
    'atendimento_ia_kb_items',
    'atendimento_ia_media_kit',
    'atendimento_ia_campaigns',
    'atendimento_ia_followup_rules'
  ] LOOP
    trg_name := format('trg_%s_updated_at', t);
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger WHERE tgname = trg_name
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_atendimento_ia_updated_at()',
        trg_name, t
      );
    END IF;
  END LOOP;
END $$;

-- Seed inicial idempotente de Departamentos e Regras de Follow-up padrão
INSERT INTO public.atendimento_ia_departments (slug, name, description, color, routing_keywords, ordem)
VALUES
  ('comercial', 'Comercial & Matrículas', 'Novos alunos, propostas de valores, bolsas, descontos de campanha e visitas guiadas.', '#3b82f6', ARRAY['matricula','matrícula','valor','mensalidade','vaga','visita','conhecer','desconto','bolsa'], 1),
  ('secretaria', 'Secretaria Escolar', 'Documentação, declarações, histórico escolar, transferências, carteirinha e atendimento geral.', '#10b981', ARRAY['documento','histórico','declaração','transferência','atestado','secretaria','rematrícula'], 2),
  ('pedagogico', 'Coordenação Pedagógica', 'Proposta pedagógica, material didático, rotina escolar, adaptação e atendimento aos pais.', '#8b5cf6', ARRAY['coordenação','pedagógico','livro','material','prova','nota','professor','adaptado'], 3),
  ('financeiro', 'Financeiro', 'Boletos, negociações, 2ª via, cartão, Isaac e acordos financeiros.', '#f59e0b', ARRAY['boleto','pagamento','fatura','isaac','acordo','parcela','nota fiscal','irpf'], 4),
  ('direcao', 'Direção', 'Casos sensíveis, reclamações graves, solicitações especiais e aprovações executivas.', '#ef4444', ARRAY['direção','diretor','reclamação','ouvidoria','urgente'], 5)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.atendimento_ia_followup_rules (name, trigger_event, delay_hours, channel_mode, message_template, max_attempts, active)
SELECT * FROM (VALUES
  (
    'Retorno após Proposta de Valores',
    'proposta_sem_resposta',
    24,
    'auto_window_or_template',
    'Olá, {{responsavel}}! 💙 Passando com carinho para saber se conseguiu analisar a proposta do Colégio Impacto para {{aluno}} e se ficou alguma dúvida sobre horários, metodologia ou valores. Se quiser, posso agendar uma visita guiada sem compromisso!',
    2,
    false
  ),
  (
    'Lembrete de Visita (24h antes)',
    'visita_lembrete_24h',
    24,
    'auto_window_or_template',
    'Olá, {{responsavel}}! 🌟 Lembrando com alegria da sua visita guiada ao Colégio Impacto amanhã às {{horario}}. Nossa equipe estará esperando por vocês! Caso precise reagendar, é só nos avisar por aqui.',
    1,
    false
  ),
  (
    'Reengajamento Pós-Visita',
    'visita_pos_atendimento',
    24,
    'auto_window_or_template',
    'Olá, {{responsavel}}! Foi um prazer receber vocês no Colégio Impacto! 🏫✨ Como foi a impressão da família? Se quiser avançar para garantir a vaga de {{aluno}}, posso enviar o passo a passo da Matrícula Digital.',
    1,
    false
  )
) AS v(name, trigger_event, delay_hours, channel_mode, message_template, max_attempts, active)
WHERE NOT EXISTS (SELECT 1 FROM public.atendimento_ia_followup_rules LIMIT 1);

-- Segurança RLS explícita por tabela (compatível com o validador do SQL Editor do Supabase)
ALTER TABLE public.atendimento_ia_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimento_ia_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimento_ia_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimento_ia_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimento_ia_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimento_ia_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimento_ia_kb_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimento_ia_kb_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimento_ia_media_kit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimento_ia_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimento_ia_campaign_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimento_ia_followup_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimento_ia_api_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimento_ia_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.atendimento_ia_departments FROM anon;
REVOKE ALL ON public.atendimento_ia_contacts FROM anon;
REVOKE ALL ON public.atendimento_ia_conversations FROM anon;
REVOKE ALL ON public.atendimento_ia_messages FROM anon;
REVOKE ALL ON public.atendimento_ia_leads FROM anon;
REVOKE ALL ON public.atendimento_ia_visits FROM anon;
REVOKE ALL ON public.atendimento_ia_kb_items FROM anon;
REVOKE ALL ON public.atendimento_ia_kb_chunks FROM anon;
REVOKE ALL ON public.atendimento_ia_media_kit FROM anon;
REVOKE ALL ON public.atendimento_ia_campaigns FROM anon;
REVOKE ALL ON public.atendimento_ia_campaign_recipients FROM anon;
REVOKE ALL ON public.atendimento_ia_followup_rules FROM anon;
REVOKE ALL ON public.atendimento_ia_api_usage FROM anon;
REVOKE ALL ON public.atendimento_ia_audit_logs FROM anon;

-- Políticas de acesso: Apenas service_role manipula livremente; staff autenticado pode ler via Realtime/client
DO $$
DECLARE
  t TEXT;
  pol_service TEXT;
  pol_staff TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'atendimento_ia_departments',
    'atendimento_ia_contacts',
    'atendimento_ia_conversations',
    'atendimento_ia_messages',
    'atendimento_ia_leads',
    'atendimento_ia_visits',
    'atendimento_ia_kb_items',
    'atendimento_ia_kb_chunks',
    'atendimento_ia_media_kit',
    'atendimento_ia_campaigns',
    'atendimento_ia_campaign_recipients',
    'atendimento_ia_followup_rules',
    'atendimento_ia_api_usage',
    'atendimento_ia_audit_logs'
  ] LOOP
    pol_service := format('Service role full access %s', t);
    pol_staff := format('Staff select %s', t);

    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = pol_service
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL USING (auth.jwt()->>''role'' = ''service_role'') WITH CHECK (auth.jwt()->>''role'' = ''service_role'')',
        pol_service, t
      );
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = pol_staff
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_staff())',
        pol_staff, t
      );
    END IF;
  END LOOP;
END $$;

-- Habilita Supabase Realtime nas tabelas de tempo real da Central de Conversas & CRM
DO $$
DECLARE
  rt TEXT;
BEGIN
  FOREACH rt IN ARRAY ARRAY[
    'atendimento_ia_conversations',
    'atendimento_ia_messages',
    'atendimento_ia_leads',
    'atendimento_ia_visits'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', rt);
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND tablename = rt
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', rt);
    END IF;
  END LOOP;
END $$;
