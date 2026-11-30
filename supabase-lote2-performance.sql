-- ═══════════════════════════════════════════════════════════════════════════
-- EDU-IMPACTO — Lote 2: RPC Dashboard Executivo + Índices de Performance
--
-- INSTRUÇÕES:
--   1. Abrir Supabase Dashboard -> SQL Editor -> New query
--   2. Colar e executar este arquivo (idempotente: CREATE OR REPLACE / IF NOT EXISTS)
--   3. Não altera regras de negócio; apenas acelera consultas existentes
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. RPC nativa esperada por /api/financeiro/dashboard/route.ts
-- (Necessário DROP prévio caso já exista função anterior com tipo de retorno diferente, ex: json/table)
DROP FUNCTION IF EXISTS public.get_dashboard_executivo_kpis(text, text);

CREATE OR REPLACE FUNCTION public.get_dashboard_executivo_kpis(
  p_mes_atual text,
  p_mes_anterior text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
AS $$
DECLARE
  v_mes_inicio timestamptz := (p_mes_atual || '-01')::date::timestamptz;
  v_mes_fim    timestamptz := ((p_mes_atual || '-01')::date + interval '1 month')::timestamptz;
  v_hoje_sp    date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;

  v_novas_matriculas bigint := 0;
  v_total_alunos     bigint := 0;
  v_inadimplentes    bigint := 0;
  v_risco_alto       bigint := 0;
  v_risco_medio      bigint := 0;
  v_risco_baixo      bigint := 0;

  v_receita_mes_tit  numeric := 0;
  v_receita_prev_tit numeric := 0;
  v_receita_mes_par  numeric := 0;
  v_receita_prev_par numeric := 0;

  v_cap_total        numeric := 0;
  v_taxa_ocupacao    numeric := 0;
BEGIN
  -- Agregação única sobre alunos (evita download de milhares de JSONBs no Node)
  SELECT
    COUNT(*) FILTER (WHERE status = 'matriculado' AND created_at >= v_mes_inicio AND created_at < v_mes_fim),
    COUNT(*) FILTER (WHERE status = 'matriculado'),
    COUNT(*) FILTER (WHERE status = 'matriculado' AND risco_evasao = 'alto'),
    COUNT(*) FILTER (WHERE status = 'matriculado' AND risco_evasao = 'medio'),
    COUNT(*) FILTER (WHERE status = 'matriculado' AND risco_evasao = 'baixo'),
    COUNT(*) FILTER (
      WHERE status = 'matriculado'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(dados->'parcelas') = 'array' THEN dados->'parcelas' ELSE '[]'::jsonb END
          ) AS p
          WHERE p->>'status' = 'pendente'
            AND COALESCE(p->>'vencimento', '') <> ''
            AND (
              CASE
                WHEN (p->>'vencimento') ~ '^\d{2}/\d{2}/\d{4}$'
                  THEN to_date(p->>'vencimento', 'DD/MM/YYYY')
                WHEN (p->>'vencimento') ~ '^\d{4}-\d{2}-\d{2}'
                  THEN substring(p->>'vencimento' from 1 for 10)::date
                ELSE NULL
              END
            ) < v_hoje_sp
        )
    )
  INTO
    v_novas_matriculas,
    v_total_alunos,
    v_risco_alto,
    v_risco_medio,
    v_risco_baixo,
    v_inadimplentes
  FROM public.alunos;

  -- Receitas de parcelas embutidas em alunos.dados->'parcelas'
  SELECT
    COALESCE(SUM(
      CASE
        WHEN (
          CASE
            WHEN COALESCE(p->>'dtPagto', '') ~ '^\d{2}/\d{2}/\d{4}'
              THEN substring(p->>'dtPagto' from 7 for 4) || '-' || substring(p->>'dtPagto' from 4 for 2)
            ELSE substring(COALESCE(p->>'dtPagto', '') from 1 for 7)
          END
        ) = p_mes_atual
        THEN COALESCE(NULLIF(p->>'valorFinal', '')::numeric, NULLIF(p->>'valor', '')::numeric, 0)
        ELSE 0
      END
    ), 0),
    COALESCE(SUM(
      CASE
        WHEN (
          CASE
            WHEN COALESCE(p->>'dtPagto', '') ~ '^\d{2}/\d{2}/\d{4}'
              THEN substring(p->>'dtPagto' from 7 for 4) || '-' || substring(p->>'dtPagto' from 4 for 2)
            ELSE substring(COALESCE(p->>'dtPagto', '') from 1 for 7)
          END
        ) = p_mes_anterior
        THEN COALESCE(NULLIF(p->>'valorFinal', '')::numeric, NULLIF(p->>'valor', '')::numeric, 0)
        ELSE 0
      END
    ), 0)
  INTO v_receita_mes_par, v_receita_prev_par
  FROM public.alunos a
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(a.dados->'parcelas') = 'array' THEN a.dados->'parcelas' ELSE '[]'::jsonb END
  ) AS p
  WHERE p->>'status' = 'pago'
    AND COALESCE(p->>'dtPagto', '') <> '';

  -- Receitas da tabela titulos
  SELECT
    COALESCE(SUM(CASE WHEN substring(pagamento::text from 1 for 7) = p_mes_atual THEN COALESCE(valor, 0) ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN substring(pagamento::text from 1 for 7) = p_mes_anterior THEN COALESCE(valor, 0) ELSE 0 END), 0)
  INTO v_receita_mes_tit, v_receita_prev_tit
  FROM public.titulos
  WHERE status = 'pago'
    AND pagamento IS NOT NULL;

  -- Capacidade total das turmas
  SELECT COALESCE(SUM(COALESCE(capacidade, 0)), 0)
  INTO v_cap_total
  FROM public.turmas;

  IF v_cap_total > 0 THEN
    v_taxa_ocupacao := (v_total_alunos::numeric / v_cap_total) * 100;
  END IF;

  RETURN jsonb_build_object(
    'novasMatriculas', v_novas_matriculas,
    'totalAlunos', v_total_alunos,
    'inadimplentes', v_inadimplentes,
    'riscoAlto', v_risco_alto,
    'riscoMedio', v_risco_medio,
    'riscoBaixo', v_risco_baixo,
    'receitaMes', v_receita_mes_tit + v_receita_mes_par,
    'receitaPrev', v_receita_prev_tit + v_receita_prev_par,
    'capacidadeTotal', v_cap_total,
    'taxaOcupacao', v_taxa_ocupacao
  );
END;
$$;

-- 2. Índices de performance adicionais (seguros / idempotentes: ignoram tabelas opcionais ausentes)
DO $$
DECLARE
  idx_stmt text;
  idx_list text[] := ARRAY[
    'CREATE INDEX IF NOT EXISTS idx_titulos_status_pagamento ON public.titulos(status, pagamento)',
    'CREATE INDEX IF NOT EXISTS idx_titulos_status_vencimento ON public.titulos(status, vencimento)',
    'CREATE INDEX IF NOT EXISTS idx_comunicados_respostas_comunicado ON public.comunicados_respostas(comunicado_id, created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_chat_messages_conv_created ON public.chat_messages(conversation_id, created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_chat_participants_user_conv ON public.chat_participants(user_id, conversation_id)',
    'CREATE INDEX IF NOT EXISTS idx_provas_online_tentativas_prova_aluno ON public.provas_online_tentativas(prova_id, aluno_id)',
    'CREATE INDEX IF NOT EXISTS idx_provas_online_ocorrencias_tentativa ON public.provas_online_ocorrencias(tentativa_id)',
    'CREATE INDEX IF NOT EXISTS idx_portaria_eventos_created_at ON public.portaria_eventos(created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_ocorrencias_created_at ON public.ocorrencias(created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_documentos_emitidos_created_at ON public.documentos_emitidos(created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_agenda_cobrancas_dest_cobranca ON public.agenda_cobrancas_destinatarios(cobranca_id, status)'
  ];
BEGIN
  FOREACH idx_stmt IN ARRAY idx_list LOOP
    BEGIN
      EXECUTE idx_stmt;
    EXCEPTION
      WHEN undefined_table OR undefined_column THEN
        RAISE NOTICE 'Índice ignorado (tabela ou coluna inexistente): %', idx_stmt;
    END;
  END LOOP;
END;
$$;
