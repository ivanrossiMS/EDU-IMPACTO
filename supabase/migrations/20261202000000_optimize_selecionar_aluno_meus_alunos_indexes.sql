-- =============================================================================
-- Migration: 20261202000000_optimize_selecionar_aluno_meus_alunos_indexes.sql
-- Objetivo:
--   Garantir índices B-Tree funcionais e parciais para eliminar Seq Scans
--   em /api/agenda/meus-alunos e /api/auth/me (titulos atrasados, responsaveis, alunos).
-- =============================================================================

DO $$
BEGIN
  -- 1. titulos: índices parciais para status = 'atrasado' usados em meus-alunos
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'titulos'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'titulos' AND column_name = 'dados'
    ) THEN
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_titulos_atrasado_dados_aluno_id_snake ON public.titulos ((dados->>''aluno_id'')) WHERE status = ''atrasado'' AND (dados->>''aluno_id'') IS NOT NULL';
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_titulos_atrasado_dados_aluno_id_camel ON public.titulos ((dados->>''alunoId'')) WHERE status = ''atrasado'' AND (dados->>''alunoId'') IS NOT NULL';
    END IF;
  END IF;

  -- 2. responsaveis: auth_id, LOWER(email) e campos JSONB de vínculo auth
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'responsaveis'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'responsaveis' AND column_name = 'auth_id'
    ) THEN
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_responsaveis_auth_id ON public.responsaveis (auth_id) WHERE auth_id IS NOT NULL';
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'responsaveis' AND column_name = 'email'
    ) THEN
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_responsaveis_email_lower ON public.responsaveis (LOWER(email)) WHERE email IS NOT NULL';
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'responsaveis' AND column_name = 'dados'
    ) THEN
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_responsaveis_dados_auth_id ON public.responsaveis ((dados->>''auth_id'')) WHERE (dados->>''auth_id'') IS NOT NULL';
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_responsaveis_dados_user_id ON public.responsaveis ((dados->>''user_id'')) WHERE (dados->>''user_id'') IS NOT NULL';
    END IF;
  END IF;

  -- 3. alunos: campos JSONB de vínculo auth e LOWER(email)
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'alunos'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'alunos' AND column_name = 'email'
    ) THEN
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_alunos_email_lower ON public.alunos (LOWER(email)) WHERE email IS NOT NULL';
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'alunos' AND column_name = 'dados'
    ) THEN
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_alunos_dados_auth_id ON public.alunos ((dados->>''auth_id'')) WHERE (dados->>''auth_id'') IS NOT NULL';
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_alunos_dados_user_id ON public.alunos ((dados->>''user_id'')) WHERE (dados->>''user_id'') IS NOT NULL';
    END IF;
  END IF;
END $$;

ANALYZE public.aluno_responsavel;
ANALYZE public.alunos;
ANALYZE public.responsaveis;
ANALYZE public.titulos;

NOTIFY pgrst, 'reload schema';
