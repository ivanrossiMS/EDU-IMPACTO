-- =============================================================================
-- Migration: 20261219000000_create_whatsapp_comunidade_envios.sql
-- Purpose:
--   1. Criar tabela whatsapp_comunidade_envios para rastrear convites da
--      Comunidade WhatsApp por responsável e campanha (geral ou por segmento),
--      suportando múltiplos atendentes sem sobrescrita.
--   2. Adicionar índices de data de cadastro em responsaveis e aluno_responsavel
--      para acelerar filtragem por período.
-- =============================================================================

-- 1. Índices de data de cadastro / vínculo
CREATE INDEX IF NOT EXISTS idx_responsaveis_created_at_desc
  ON public.responsaveis (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_aluno_responsavel_created_at_desc
  ON public.aluno_responsavel (created_at DESC);

-- 2. Tabela de histórico de envios de convite para Comunidade WhatsApp
CREATE TABLE IF NOT EXISTS public.whatsapp_comunidade_envios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  responsavel_id TEXT NOT NULL REFERENCES public.responsaveis(id) ON DELETE CASCADE,
  campanha_chave TEXT NOT NULL DEFAULT 'geral',
  segmento TEXT,
  link_comunidade TEXT NOT NULL DEFAULT '',
  telefone_normalizado TEXT NOT NULL DEFAULT '',
  telefone_exibicao TEXT,
  responsavel_nome TEXT,
  status TEXT NOT NULL DEFAULT 'enviado' CHECK (status IN ('enviado', 'ignorado')),
  enviado_por TEXT,
  enviado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  observacao TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Garante unicidade por (responsavel_id, campanha_chave) para upsert atômico
CREATE UNIQUE INDEX IF NOT EXISTS idx_whatsapp_comunidade_resp_campanha_uq
  ON public.whatsapp_comunidade_envios (responsavel_id, campanha_chave);

CREATE INDEX IF NOT EXISTS idx_whatsapp_comunidade_telefone
  ON public.whatsapp_comunidade_envios (telefone_normalizado);

CREATE INDEX IF NOT EXISTS idx_whatsapp_comunidade_enviado_em_desc
  ON public.whatsapp_comunidade_envios (enviado_em DESC);

-- Trigger de updated_at automático (reaproveita set_updated_at se existir)
CREATE OR REPLACE FUNCTION public.set_whatsapp_comunidade_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_whatsapp_comunidade_updated_at ON public.whatsapp_comunidade_envios;
CREATE TRIGGER trg_whatsapp_comunidade_updated_at
  BEFORE UPDATE ON public.whatsapp_comunidade_envios
  FOR EACH ROW EXECUTE FUNCTION public.set_whatsapp_comunidade_updated_at();

-- RLS: acesso restrito ao service_role (rotas de API protegidas por requireStaff)
ALTER TABLE public.whatsapp_comunidade_envios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role gerencia whatsapp_comunidade_envios" ON public.whatsapp_comunidade_envios;
CREATE POLICY "Service role gerencia whatsapp_comunidade_envios"
  ON public.whatsapp_comunidade_envios
  FOR ALL
  USING (auth.jwt()->>'role' = 'service_role')
  WITH CHECK (auth.jwt()->>'role' = 'service_role');
