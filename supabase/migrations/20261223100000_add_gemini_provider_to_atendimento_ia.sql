-- Expansão opcional/idempotente da tabela de uso de APIs para aceitar provedor 'gemini'
-- (O backend também possui fallback automático caso este ALTER ainda não tenha sido aplicado no projeto Supabase.)

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'atendimento_ia_api_usage'
      AND constraint_name = 'atendimento_ia_api_usage_provider_check'
  ) THEN
    ALTER TABLE public.atendimento_ia_api_usage
      DROP CONSTRAINT atendimento_ia_api_usage_provider_check;
  END IF;

  ALTER TABLE public.atendimento_ia_api_usage
    ADD CONSTRAINT atendimento_ia_api_usage_provider_check
    CHECK (provider IN ('openai', 'gemini', 'whatsapp'));
END $$;
