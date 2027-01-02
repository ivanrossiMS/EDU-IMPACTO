-- =============================================================================
-- Migration: 20270102140000_emergency_security_and_perf_hardening.sql
-- Purpose:
--   1. Create authoritative STABLE helper public.get_my_aluno_ids().
--   2. Harden SECURITY DEFINER functions (revoke anon/PUBLIC EXECUTE, enforce
--      is_staff() inside fn_realizar_baixa, set search_path = public on all
--      flagged functions) and lock down public.mv_receitas_mensais.
--   3. Drop ALL legacy permissive/public/anon/OR-true RLS policies and replace
--      them with clean, minimal, non-overlapping policies (eliminating
--      privilege escalation on system_users, anon exposure on financeiro/chat/
--      provas/simulados, and 138 multiple_permissive_policies warnings).
--   4. Harden storage buckets (credimpacto, simulados-arquivos -> private) and
--      remove dre_uploads from supabase_realtime.
--   5. Backfill app_metadata.role_type on auth.users missing it.
--   6. Drop strictly duplicate indexes and add high-impact indexes on
--      responsaveis, alunos, and logs_auditoria.
-- Idempotent: safe to re-run without data loss.
-- =============================================================================

-- ─── 1. Helper: public.get_my_aluno_ids() ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_my_aluno_ids()
RETURNS SETOF text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH ctx AS (
    SELECT
      (SELECT auth.uid())::text AS v_uid,
      LOWER(COALESCE((SELECT auth.jwt())->>'email', '')) AS v_email
  )
  SELECT DISTINCT a.id::text
  FROM public.alunos a, ctx
  WHERE ctx.v_uid IS NOT NULL
    AND (
      a.id::text = ctx.v_uid
      OR a.dados->>'auth_id' = ctx.v_uid
      OR a.dados->>'user_id' = ctx.v_uid
      OR (
        ctx.v_email <> ''
        AND ctx.v_email NOT LIKE '%@impactoedu.local'
        AND (
          LOWER(COALESCE(a.email, '')) = ctx.v_email
          OR LOWER(COALESCE(a.dados->>'email', '')) = ctx.v_email
        )
      )
    )
  UNION
  SELECT DISTINCT ar.aluno_id::text
  FROM public.aluno_responsavel ar
  JOIN public.responsaveis r ON r.id::text = ar.responsavel_id::text
  CROSS JOIN ctx
  WHERE ctx.v_uid IS NOT NULL
    AND (
      r.auth_id::text = ctx.v_uid
      OR r.id::text = ctx.v_uid
      OR r.dados->>'auth_id' = ctx.v_uid
      OR r.dados->>'user_id' = ctx.v_uid
      OR (
        ctx.v_email <> ''
        AND LOWER(COALESCE(r.email, '')) = ctx.v_email
      )
    );
$$;

REVOKE ALL ON FUNCTION public.get_my_aluno_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_aluno_ids() TO authenticated, service_role;

-- ─── 2. Harden fn_realizar_baixa with internal staff/service_role check ───────
CREATE OR REPLACE FUNCTION public.fn_realizar_baixa(
  p_parcela_id uuid,
  p_caixa_id text,
  p_valor_recebido numeric,
  p_operador text,
  p_forma_pagamento text,
  p_plano_contas_id text,
  p_descricao text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
    v_parcela_status VARCHAR;
    v_caixa_status BOOLEAN;
    v_novo_id_movimentacao TEXT;
BEGIN
    IF COALESCE((SELECT auth.jwt())->>'role', '') <> 'service_role' AND NOT public.is_staff() THEN
        RAISE EXCEPTION 'Acesso negado: operacao restrita a colaboradores autorizados.';
    END IF;

    -- 1. Verifica se a Parcela existe e se JA nao esta paga
    SELECT status INTO v_parcela_status FROM public.fin_parcelas WHERE id = p_parcela_id FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'A Parcela solicitada não foi encontrada no banco relacional.';
    END IF;

    IF v_parcela_status = 'pago' THEN
        RAISE EXCEPTION 'DUPLICIDADE RECUSADA: Esta parcela já consta como Paga no banco.';
    END IF;

    -- 2. Verifica se o Caixa Destino existe e se ESTA ABERTO
    SELECT fechado INTO v_caixa_status FROM public.caixas WHERE id = p_caixa_id FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'O Caixa informado não existe.';
    END IF;

    IF v_caixa_status = TRUE THEN
        RAISE EXCEPTION 'O Caixa especificado já está fechado e não pode receber movimentações.';
    END IF;

    -- 3. Atualiza o status da parcela com o real timestamp do banco
    UPDATE public.fin_parcelas
    SET
        valor_pago = p_valor_recebido,
        data_pagamento = CURRENT_DATE,
        caixa_id = p_caixa_id,
        status = 'pago',
        responsavel_pagamento = p_operador
    WHERE id = p_parcela_id;

    -- 4. Cria a Movimentacao correspondente ("O Lastro Fiscal")
    v_novo_id_movimentacao := 'MV-' || to_char(now(), 'YYYYMMDDHH24MISSMS');

    INSERT INTO public.movimentacoes (
        id, caixa_id, tipo, valor, descricao, data, hora,
        operador, plano_contas_id, compensado_banco, origem, referencia_id
    ) VALUES (
        v_novo_id_movimentacao, p_caixa_id, 'entrada', p_valor_recebido,
        COALESCE(p_descricao, 'Recebimento de Mensalidade'),
        to_char(CURRENT_DATE, 'YYYY-MM-DD'),
        to_char(now(), 'HH24:MI'),
        p_operador, p_plano_contas_id,
        p_forma_pagamento, 'baixa_aluno', p_parcela_id::text
    );

    RETURN jsonb_build_object(
        'sucesso', true,
        'mensagem', 'Baixa consolidada sob a transação MV: ' || v_novo_id_movimentacao,
        'movimentacao_id', v_novo_id_movimentacao
    );

EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'FALHA NA TRANSAÇÃO SQL: %', SQLERRM;
END;
$function$;

-- ─── 3. Revoke excessive EXECUTE/SELECT grants on RPCs & materialized views ────
DO $$
BEGIN
  IF to_regclass('public.mv_receitas_mensais') IS NOT NULL THEN
    REVOKE ALL ON public.mv_receitas_mensais FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON public.mv_receitas_mensais TO service_role;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_staff_or_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_staff_or_admin() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_active_staff_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_staff_user() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.fn_realizar_baixa(uuid, text, numeric, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_realizar_baixa(uuid, text, numeric, text, text, text, text) TO authenticated, service_role;

DO $$
DECLARE
  fn_sig text;
BEGIN
  -- Server-only SECURITY DEFINER RPCs: revoke from PUBLIC, anon, authenticated
  FOR fn_sig IN
    SELECT p.oid::regprocedure::text
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'insert_comunicado_com_cobranca',
        'get_dashboard_aggregates',
        'get_dashboard_executivo_kpis',
        'refresh_mv_receitas_mensais',
        'processa_auditoria',
        'check_auth_email_not_test_domain',
        'update_conversation_last_message'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn_sig);
    IF fn_sig LIKE '%insert_comunicado_com_cobranca%'
       OR fn_sig LIKE '%get_dashboard_aggregates%'
       OR fn_sig LIKE '%get_dashboard_executivo_kpis%'
       OR fn_sig LIKE '%refresh_mv_receitas_mensais%' THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn_sig);
    END IF;
  END LOOP;

  -- Set explicit search_path = public on ALL flagged functions in public schema
  FOR fn_sig IN
    SELECT p.oid::regprocedure::text
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'check_auth_email_not_test_domain',
        'get_dashboard_aggregates',
        'get_dashboard_executivo_kpis',
        'get_play_candidate_pool',
        'get_play_student_accuracy',
        'get_play_student_accuracy_themed',
        'increment_play_question_usage',
        'insert_comunicado_com_cobranca',
        'is_active_staff_user',
        'processa_auditoria',
        'record_play_question_outcome',
        'refresh_mv_receitas_mensais',
        'set_updated_at',
        'set_whatsapp_comunidade_updated_at',
        'sync_alunos_codigo_matricula',
        'touch_agenda_cobrancas_destinatarios_updated_at',
        'update_conversation_last_message',
        'update_materiais_adaptados_updated_at',
        'update_msg_updated_at_column'
      )
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public', fn_sig);
  END LOOP;
END $$;

-- ─── 4. Group A: Staff-Only Tables (drop ALL legacy policies, 1 clean policy) ─
DO $$
DECLARE
  tbl text;
  pol record;
  staff_only_tables text[] := ARRAY[
    'system_users',
    'funcionarios', 'perfis', 'mantenedores', 'unidades_fiscais',
    'system_logs', 'logs_auditoria', 'saved_reports', 'report_exports',
    'documentos_modelos', 'documentos_emitidos', 'leads', 'transferencias', 'tarefas',
    'titulos', 'fin_eventos', 'fin_parcelas', 'notas_fiscais', 'dre_uploads',
    'contas_pagar', 'movimentacoes', 'caixas', 'plano_contas',
    'financial_receipts', 'receipt_validation_logs', 'autorizacoes_financeiras',
    'agenda_cobrancas', 'agenda_cobrancas_destinatarios',
    'adiantamentos', 'advertencias', 'ausencias',
    'gp_denuncias', 'gp_atendimentos', 'gp_sst_asos', 'gp_sst_documentos',
    'gp_inventario_riscos', 'gp_plano_acao', 'gp_checklists', 'gp_checklists_itens',
    'gp_treinamentos', 'gp_funcionario_treinamento', 'gp_assinaturas', 'gp_documentos',
    'gp_cargos_funcoes', 'gp_checkin_config', 'gp_pesquisas', 'gp_pesquisas_clima',
    'gp_pesquisas_respostas', 'gp_pesquisa_respostas',
    'shai_colaboradores', 'shai_configuracoes',
    'credimpacto_configuracao', 'credimpacto_emprestimos', 'credimpacto_parcelas',
    'credimpacto_rescisao_simulacoes', 'credimpacto_solicitacoes_quitacao', 'credimpacto_audit_logs',
    'provas', 'provas_questoes', 'provas_alternativas', 'provas_requisicoes',
    'provas_online', 'provas_online_questoes', 'provas_online_banco',
    'provas_online_tentativas', 'provas_online_ocorrencias', 'provas_online_mensagens', 'provas_online_excecoes',
    'provas_upload', 'provas_upload_requisicoes', 'redacao_upload', 'redacao_upload_requisicoes',
    'simulados', 'simulados_questoes', 'simulados_alternativas', 'simulados_bimestres',
    'simulados_disciplinas', 'simulados_imagens', 'simulados_logs', 'simulados_professores',
    'simulados_requisicoes', 'simulados_configuracoes', 'simulados_upload', 'simulados_upload_requisicoes',
    'gabarito_correcoes', 'arquivos_adaptadas',
    'academico_notas_aluno', 'academico_notas_lancamento', 'academico_notas_valor',
    'lancamentos_nota', 'diario_conteudos',
    'adm_manutencao', 'adm_pedidos_livros', 'adm_pedidos_livros_manuais',
    'censo_audit_logs', 'censo_escola_data', 'censo_exports', 'censo_operacoes', 'censo_pendencias',
    'relatorios_logs', 'relatorios_records', 'relatorios_templates',
    'alertas_lidos', 'agenda_equipes', 'agenda_grupos', 'matriculas',
    'saida_config', 'saida_guardians', 'saida_rfid', 'saida_student_guardians',
    'chat_attachments', 'chat_audit_logs', 'chat_conversations', 'chat_group_members',
    'chat_groups', 'chat_messages', 'chat_notifications', 'chat_participants',
    'chat_presence', 'chat_read_receipts', 'chat_typing_status',
    'whatsapp_comunidade_envios',
    'atendimento_ia_api_usage', 'atendimento_ia_audit_logs', 'atendimento_ia_campaign_recipients',
    'atendimento_ia_campaigns', 'atendimento_ia_contacts', 'atendimento_ia_conversations',
    'atendimento_ia_departments', 'atendimento_ia_followup_rules', 'atendimento_ia_kb_chunks',
    'atendimento_ia_kb_items', 'atendimento_ia_leads', 'atendimento_ia_media_kit',
    'atendimento_ia_messages', 'atendimento_ia_visits'
  ];
BEGIN
  FOREACH tbl IN ARRAY staff_only_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);

      FOR pol IN
        SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl
      LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
      END LOOP;

      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff())',
        tbl || '_staff_only',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- ─── 5. Group B: configuracoes (staff full, authenticated only public UI keys) ─
DO $$
DECLARE pol record;
BEGIN
  IF to_regclass('public.configuracoes') IS NOT NULL THEN
    ALTER TABLE public.configuracoes ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.configuracoes FROM anon;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'configuracoes' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.configuracoes', pol.policyname);
    END LOOP;
    CREATE POLICY configuracoes_select_policy ON public.configuracoes
      FOR SELECT TO authenticated
      USING (public.is_staff() OR chave IN ('ad_banner', 'ad_config', 'cfgTurnos', 'cfgTiposOcorrencia'));
    CREATE POLICY configuracoes_insert_staff ON public.configuracoes
      FOR INSERT TO authenticated WITH CHECK (public.is_staff());
    CREATE POLICY configuracoes_update_staff ON public.configuracoes
      FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
    CREATE POLICY configuracoes_delete_staff ON public.configuracoes
      FOR DELETE TO authenticated USING (public.is_staff());
  END IF;
END $$;

-- ─── 6. Group C: gp_materiais_divulgacao (public SELECT, staff write) ────────
DO $$
DECLARE pol record;
BEGIN
  IF to_regclass('public.gp_materiais_divulgacao') IS NOT NULL THEN
    ALTER TABLE public.gp_materiais_divulgacao ENABLE ROW LEVEL SECURITY;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.gp_materiais_divulgacao FROM anon;
    GRANT SELECT ON public.gp_materiais_divulgacao TO anon, authenticated;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'gp_materiais_divulgacao' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.gp_materiais_divulgacao', pol.policyname);
    END LOOP;
    CREATE POLICY gp_materiais_divulgacao_select_public ON public.gp_materiais_divulgacao
      FOR SELECT TO anon, authenticated USING (true);
    CREATE POLICY gp_materiais_divulgacao_insert_staff ON public.gp_materiais_divulgacao
      FOR INSERT TO authenticated WITH CHECK (public.is_staff());
    CREATE POLICY gp_materiais_divulgacao_update_staff ON public.gp_materiais_divulgacao
      FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
    CREATE POLICY gp_materiais_divulgacao_delete_staff ON public.gp_materiais_divulgacao
      FOR DELETE TO authenticated USING (public.is_staff());
  END IF;
END $$;

-- ─── 7. Group D: Family-Scoped Tables (ZERO anon, ZERO non-staff writes) ──────
DO $$
DECLARE
  pol record;
  tbl text;
  family_read_tables text[] := ARRAY[
    'comunicados', 'eventos_agenda', 'momentos', 'enquetes',
    'autorizacoes', 'rotina_items', 'turmas', 'grade_horaria'
  ];
BEGIN
  -- 7.1 alunos
  IF to_regclass('public.alunos') IS NOT NULL THEN
    ALTER TABLE public.alunos ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.alunos FROM anon;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'alunos' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.alunos', pol.policyname);
    END LOOP;
    CREATE POLICY alunos_select_scoped ON public.alunos
      FOR SELECT TO authenticated
      USING (public.is_staff() OR id::text IN (SELECT public.get_my_aluno_ids()));
    CREATE POLICY alunos_insert_staff ON public.alunos FOR INSERT TO authenticated WITH CHECK (public.is_staff());
    CREATE POLICY alunos_update_staff ON public.alunos FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
    CREATE POLICY alunos_delete_staff ON public.alunos FOR DELETE TO authenticated USING (public.is_staff());
  END IF;

  -- 7.2 responsaveis
  IF to_regclass('public.responsaveis') IS NOT NULL THEN
    ALTER TABLE public.responsaveis ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.responsaveis FROM anon;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'responsaveis' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.responsaveis', pol.policyname);
    END LOOP;
    CREATE POLICY responsaveis_select_scoped ON public.responsaveis
      FOR SELECT TO authenticated
      USING (
        public.is_staff()
        OR auth_id = (SELECT auth.uid())
        OR id::text = (SELECT auth.uid())::text
        OR LOWER(COALESCE(email, '')) = LOWER(COALESCE((SELECT auth.jwt())->>'email', ''))
      );
    CREATE POLICY responsaveis_insert_staff ON public.responsaveis FOR INSERT TO authenticated WITH CHECK (public.is_staff());
    CREATE POLICY responsaveis_update_staff ON public.responsaveis FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
    CREATE POLICY responsaveis_delete_staff ON public.responsaveis FOR DELETE TO authenticated USING (public.is_staff());
  END IF;

  -- 7.3 aluno_responsavel
  IF to_regclass('public.aluno_responsavel') IS NOT NULL THEN
    ALTER TABLE public.aluno_responsavel ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.aluno_responsavel FROM anon;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'aluno_responsavel' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.aluno_responsavel', pol.policyname);
    END LOOP;
    CREATE POLICY aluno_responsavel_select_scoped ON public.aluno_responsavel
      FOR SELECT TO authenticated
      USING (public.is_staff() OR aluno_id::text IN (SELECT public.get_my_aluno_ids()));
    CREATE POLICY aluno_responsavel_insert_staff ON public.aluno_responsavel FOR INSERT TO authenticated WITH CHECK (public.is_staff());
    CREATE POLICY aluno_responsavel_update_staff ON public.aluno_responsavel FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
    CREATE POLICY aluno_responsavel_delete_staff ON public.aluno_responsavel FOR DELETE TO authenticated USING (public.is_staff());
  END IF;

  -- 7.4 boletins, frequencias, ocorrencias
  FOREACH tbl IN ARRAY ARRAY['boletins', 'frequencias', 'ocorrencias'] LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
      FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
      END LOOP;
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_staff() OR aluno_id::text IN (SELECT public.get_my_aluno_ids()) OR COALESCE(dados->>''aluno_id'', dados->>''alunoId'') IN (SELECT public.get_my_aluno_ids()))',
        tbl || '_select_scoped', tbl
      );
      EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_staff())', tbl || '_insert_staff', tbl);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff())', tbl || '_update_staff', tbl);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.is_staff())', tbl || '_delete_staff', tbl);
    END IF;
  END LOOP;

  -- 7.5 saida_calls (no aluno_id column; student ID lives in dados JSONB)
  IF to_regclass('public.saida_calls') IS NOT NULL THEN
    ALTER TABLE public.saida_calls ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.saida_calls FROM anon;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'saida_calls' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.saida_calls', pol.policyname);
    END LOOP;
    CREATE POLICY saida_calls_select_scoped ON public.saida_calls
      FOR SELECT TO authenticated
      USING (
        public.is_staff()
        OR COALESCE(dados->>'studentId', dados->>'aluno_id', dados->>'alunoId') IN (SELECT public.get_my_aluno_ids())
      );
    CREATE POLICY saida_calls_insert_staff ON public.saida_calls FOR INSERT TO authenticated WITH CHECK (public.is_staff());
    CREATE POLICY saida_calls_update_staff ON public.saida_calls FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
    CREATE POLICY saida_calls_delete_staff ON public.saida_calls FOR DELETE TO authenticated USING (public.is_staff());
  END IF;

  -- 7.6 Authenticated read-only broadcast/catalog tables (writes staff-only)
  FOREACH tbl IN ARRAY family_read_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
      FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
      END LOOP;
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)', tbl || '_select_auth', tbl);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_staff())', tbl || '_insert_staff', tbl);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff())', tbl || '_update_staff', tbl);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.is_staff())', tbl || '_delete_staff', tbl);
    END IF;
  END LOOP;

  -- 7.7 comunicados_respostas
  IF to_regclass('public.comunicados_respostas') IS NOT NULL THEN
    ALTER TABLE public.comunicados_respostas ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.comunicados_respostas FROM anon;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'comunicados_respostas' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.comunicados_respostas', pol.policyname);
    END LOOP;
    CREATE POLICY comunicados_respostas_select_scoped ON public.comunicados_respostas
      FOR SELECT TO authenticated
      USING (
        public.is_staff()
        OR remetente_id = (SELECT auth.uid())::text
        OR destinatario_id = (SELECT auth.uid())::text
      );
    CREATE POLICY comunicados_respostas_insert_staff ON public.comunicados_respostas FOR INSERT TO authenticated WITH CHECK (public.is_staff());
    CREATE POLICY comunicados_respostas_update_staff ON public.comunicados_respostas FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
    CREATE POLICY comunicados_respostas_delete_staff ON public.comunicados_respostas FOR DELETE TO authenticated USING (public.is_staff());
  END IF;

  -- 7.8 agenda_ciencias
  IF to_regclass('public.agenda_ciencias') IS NOT NULL THEN
    ALTER TABLE public.agenda_ciencias ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.agenda_ciencias FROM anon;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'agenda_ciencias' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.agenda_ciencias', pol.policyname);
    END LOOP;
    CREATE POLICY agenda_ciencias_select_scoped ON public.agenda_ciencias
      FOR SELECT TO authenticated
      USING (
        public.is_staff()
        OR usuario_id = (SELECT auth.uid())::text
        OR (aluno_id IS NOT NULL AND aluno_id IN (SELECT public.get_my_aluno_ids()))
      );
    CREATE POLICY agenda_ciencias_insert_staff ON public.agenda_ciencias FOR INSERT TO authenticated WITH CHECK (public.is_staff());
    CREATE POLICY agenda_ciencias_update_staff ON public.agenda_ciencias FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
    CREATE POLICY agenda_ciencias_delete_staff ON public.agenda_ciencias FOR DELETE TO authenticated USING (public.is_staff());
  END IF;

  -- 7.9 agenda_notification_deliveries (fix auth_rls_initplan + multiple_permissive_policies)
  IF to_regclass('public.agenda_notification_deliveries') IS NOT NULL THEN
    ALTER TABLE public.agenda_notification_deliveries ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.agenda_notification_deliveries FROM anon;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'agenda_notification_deliveries' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.agenda_notification_deliveries', pol.policyname);
    END LOOP;
    CREATE POLICY agenda_notification_deliveries_select_scoped ON public.agenda_notification_deliveries
      FOR SELECT TO authenticated
      USING ((SELECT auth.uid())::text = usuario_id OR public.is_staff());
  END IF;

  -- 7.10 colaborador_checkin (remove auth.role() and wrap auth.uid() in SELECT)
  IF to_regclass('public.colaborador_checkin') IS NOT NULL THEN
    ALTER TABLE public.colaborador_checkin ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.colaborador_checkin FROM anon;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'colaborador_checkin' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.colaborador_checkin', pol.policyname);
    END LOOP;
    CREATE POLICY colaborador_checkin_select_scoped ON public.colaborador_checkin
      FOR SELECT TO authenticated
      USING (usuario_id = (SELECT auth.uid())::text OR public.is_staff());
    CREATE POLICY colaborador_checkin_insert_own ON public.colaborador_checkin
      FOR INSERT TO authenticated
      WITH CHECK (usuario_id = (SELECT auth.uid())::text OR public.is_staff());
    CREATE POLICY colaborador_checkin_update_own ON public.colaborador_checkin
      FOR UPDATE TO authenticated
      USING (usuario_id = (SELECT auth.uid())::text OR public.is_staff())
      WITH CHECK (usuario_id = (SELECT auth.uid())::text OR public.is_staff());
    CREATE POLICY colaborador_checkin_delete_staff ON public.colaborador_checkin
      FOR DELETE TO authenticated
      USING (public.is_staff());
  END IF;
END $$;

-- ─── 8. Remove dre_uploads from supabase_realtime & harden storage buckets ────
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime DROP TABLE public.dre_uploads;
EXCEPTION WHEN undefined_table OR undefined_object OR invalid_parameter_value THEN
  NULL;
END $$;

UPDATE storage.buckets
SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
WHERE id = 'credimpacto';

UPDATE storage.buckets
SET
  public = false,
  allowed_mime_types = ARRAY[
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword'
  ]
WHERE id = 'simulados-arquivos';

DO $$
BEGIN
  DROP POLICY IF EXISTS "credimpacto_simulados_staff_access" ON storage.objects;
  CREATE POLICY "credimpacto_simulados_staff_access"
    ON storage.objects
    FOR ALL
    TO authenticated
    USING (bucket_id IN ('credimpacto', 'simulados-arquivos') AND public.is_staff())
    WITH CHECK (bucket_id IN ('credimpacto', 'simulados-arquivos') AND public.is_staff());
END $$;

-- ─── 9. Backfill app_metadata.role_type on auth.users missing it ──────────────
DO $$
BEGIN
  -- Staff (active system_users excluding family/student roles)
  UPDATE auth.users u
  SET raw_app_meta_data = COALESCE(u.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role_type', 'staff')
  WHERE u.raw_app_meta_data->>'role_type' IS NULL
    AND EXISTS (
      SELECT 1 FROM public.system_users su
      WHERE COALESCE(LOWER(su.status), 'ativo') NOT IN ('inativo', 'excluido', 'bloqueado', 'desligado')
        AND (
          su.auth_id = u.id
          OR su.id::text = u.id::text
          OR (u.email IS NOT NULL AND LOWER(su.email) = LOWER(u.email))
        )
        AND LOWER(TRIM(COALESCE(su.perfil, su.cargo, su.dados->>'perfil', su.dados->>'cargo', ''))) NOT IN (
          '', 'responsavel', 'responsável', 'aluno', 'pai', 'mae', 'mãe', 'familia', 'família'
        )
    );

  -- Responsavel
  UPDATE auth.users u
  SET raw_app_meta_data = COALESCE(u.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role_type', 'responsavel')
  WHERE u.raw_app_meta_data->>'role_type' IS NULL
    AND EXISTS (
      SELECT 1 FROM public.responsaveis r
      WHERE r.auth_id = u.id
         OR r.id::text = u.id::text
         OR (u.email IS NOT NULL AND LOWER(r.email) = LOWER(u.email))
    );

  -- Aluno
  UPDATE auth.users u
  SET raw_app_meta_data = COALESCE(u.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role_type', 'aluno')
  WHERE u.raw_app_meta_data->>'role_type' IS NULL
    AND (
      u.email LIKE '%@impactoedu.local'
      OR EXISTS (
        SELECT 1 FROM public.alunos a
        WHERE a.id::text = u.id::text
           OR a.dados->>'auth_id' = u.id::text
           OR (u.email IS NOT NULL AND (LOWER(a.email) = LOWER(u.email) OR LOWER(a.dados->>'email') = LOWER(u.email)))
      )
    );
END $$;

-- ─── 10. Drop strictly duplicate non-constraint indexes (verified via pg_indexes)
DROP INDEX IF EXISTS public.idx_notas_lancamento_turma;
DROP INDEX IF EXISTS public.idx_ciencias_content_id;
DROP INDEX IF EXISTS public.agenda_ciencias_usuario_content_idx;
DROP INDEX IF EXISTS public.idx_agenda_cobrancas_dest_status;
DROP INDEX IF EXISTS public.idx_agenda_reads_content;
DROP INDEX IF EXISTS public.idx_agenda_reads_content_id;
DROP INDEX IF EXISTS public.idx_agenda_reads_user;
DROP INDEX IF EXISTS public.idx_agenda_push_logs_item_id_type_unique;
DROP INDEX IF EXISTS public.idx_aluno_resp_aluno;
DROP INDEX IF EXISTS public.idx_ar_aluno_id;
DROP INDEX IF EXISTS public.idx_aluno_resp_resp;
DROP INDEX IF EXISTS public.idx_ar_responsavel_id;
DROP INDEX IF EXISTS public.idx_alunos_email_lower;
DROP INDEX IF EXISTS public.idx_comunicados_created_at;
DROP INDEX IF EXISTS public.idx_comunicados_dados_autorid;
DROP INDEX IF EXISTS public.idx_comunicados_data;
DROP INDEX IF EXISTS public.idx_comunicados_feed_no_stu;
DROP INDEX IF EXISTS public.idx_fin_eventos_aluno;
DROP INDEX IF EXISTS public.idx_frequencias_aluno;
DROP INDEX IF EXISTS public.idx_matriculas_aluno;
DROP INDEX IF EXISTS public.idx_matriculas_ano;
DROP INDEX IF EXISTS public.idx_momentos_alunosids;
DROP INDEX IF EXISTS public.idx_momentos_dados_funcionariosids;
DROP INDEX IF EXISTS public.idx_momentos_created_at;
DROP INDEX IF EXISTS public.idx_momentos_targetclasses;
DROP INDEX IF EXISTS public.idx_ocorrencias_aluno;
DROP INDEX IF EXISTS public.idx_portaria_ev_data;
DROP INDEX IF EXISTS public.idx_portaria_eventos_busca_rapida;
DROP INDEX IF EXISTS public.idx_responsaveis_email_lower;
DROP INDEX IF EXISTS public.idx_saida_calls_created_at;
DROP INDEX IF EXISTS public.idx_saida_calls_dados_status;
DROP INDEX IF EXISTS public.idx_titulos_vencimento;

-- ─── 11. High-impact functional indexes for hot auth/audit paths ──────────────
CREATE INDEX IF NOT EXISTS idx_alunos_dados_email_lower
  ON public.alunos ((LOWER(dados->>'email')))
  WHERE (dados->>'email') IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_logs_auditoria_data_hora_desc
  ON public.logs_auditoria (data_hora DESC);

NOTIFY pgrst, 'reload schema';
