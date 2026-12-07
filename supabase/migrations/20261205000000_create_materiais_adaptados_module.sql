-- ============================================================================
-- MÓDULO: MATERIAIS PEDAGÓGICOS ADAPTADOS COM IA (Impacto EDU)
-- Migration: 20261205000000_create_materiais_adaptados_module.sql
-- ============================================================================

-- Função genérica de updated_at para o módulo
CREATE OR REPLACE FUNCTION public.update_materiais_adaptados_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. Perfis Pedagógicos dos Alunos (isolados e com código anônimo para LGPD/IA)
CREATE TABLE IF NOT EXISTS public.materiais_adaptados_perfis (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_aluno TEXT,
    codigo_anonimo TEXT NOT NULL DEFAULT ('EST-' || substr(md5(random()::text), 1, 6)),
    condicoes TEXT[] DEFAULT '{}',
    nivel_aprendizagem TEXT DEFAULT 'em_desenvolvimento',
    capacidade_leitura TEXT DEFAULT 'adequada',
    capacidade_escrita TEXT DEFAULT 'adequada',
    capacidade_interpretacao TEXT DEFAULT 'adequada',
    raciocinio_matematico TEXT DEFAULT 'adequado',
    coordenacao_motora TEXT DEFAULT 'adequada',
    nivel_autonomia TEXT DEFAULT 'parcial',
    interesses TEXT DEFAULT '',
    dificuldades_especificas TEXT DEFAULT '',
    recomendacoes_pedagogicas TEXT DEFAULT '',
    observacoes_adicionais TEXT DEFAULT '',
    pei_referencia JSONB DEFAULT NULL,
    criado_por TEXT REFERENCES public.system_users(id) ON DELETE SET NULL,
    atualizado_por TEXT REFERENCES public.system_users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ma_perfis_aluno ON public.materiais_adaptados_perfis(id_aluno);
CREATE INDEX IF NOT EXISTS idx_ma_perfis_criado_por ON public.materiais_adaptados_perfis(criado_por);

-- 2. Modelos Pedagógicos (institucionais ou pessoais)
CREATE TABLE IF NOT EXISTS public.materiais_adaptados_modelos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    titulo TEXT NOT NULL,
    descricao TEXT DEFAULT '',
    categoria TEXT DEFAULT 'geral',
    segmento TEXT DEFAULT '',
    serie TEXT DEFAULT '',
    nivel_adaptacao TEXT DEFAULT 'nivel_1_leve',
    tipo_material TEXT DEFAULT 'atividade_individual',
    config_visual JSONB NOT NULL DEFAULT '{}'::jsonb,
    estrutura_base JSONB NOT NULL DEFAULT '{}'::jsonb,
    institucional BOOLEAN DEFAULT false,
    criado_por TEXT REFERENCES public.system_users(id) ON DELETE SET NULL,
    criado_por_nome TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ma_modelos_institucional ON public.materiais_adaptados_modelos(institucional);
CREATE INDEX IF NOT EXISTS idx_ma_modelos_segmento ON public.materiais_adaptados_modelos(segmento);

-- 3. Tabela Principal: Materiais Adaptados
CREATE TABLE IF NOT EXISTS public.materiais_adaptados (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    titulo TEXT NOT NULL,
    subtitulo TEXT DEFAULT '',
    ano_letivo TEXT NOT NULL DEFAULT to_char(NOW(), 'YYYY'),
    segmento TEXT NOT NULL DEFAULT '',
    serie TEXT NOT NULL DEFAULT '',
    turma TEXT DEFAULT '',
    disciplina TEXT NOT NULL DEFAULT '',
    bimestre TEXT DEFAULT '',
    conteudo TEXT NOT NULL DEFAULT '',
    objetivos_aprendizagem JSONB DEFAULT '[]'::jsonb,
    habilidades_bncc JSONB DEFAULT '[]'::jsonb,
    conhecimentos_previos TEXT DEFAULT '',
    tipo_material TEXT NOT NULL DEFAULT 'atividade_individual',
    tipos_questoes_combinados TEXT[] DEFAULT '{}',
    nivel_adaptacao TEXT NOT NULL DEFAULT 'nivel_1_leve',
    status TEXT NOT NULL DEFAULT 'rascunho' CHECK (
        status IN ('rascunho', 'aguardando_revisao', 'correcao_solicitada', 'aprovado', 'arquivado')
    ),
    id_aluno TEXT DEFAULT NULL,
    aluno_nome_cache TEXT DEFAULT NULL,
    id_perfil_pedagogico UUID REFERENCES public.materiais_adaptados_perfis(id) ON DELETE SET NULL,
    id_professor TEXT REFERENCES public.system_users(id) ON DELETE SET NULL,
    professor_nome TEXT DEFAULT '',
    coordenador_revisor_id TEXT REFERENCES public.system_users(id) ON DELETE SET NULL,
    parecer_revisao TEXT DEFAULT '',
    aprovado_em TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    config_visual JSONB NOT NULL DEFAULT '{}'::jsonb,
    conteudo_estruturado JSONB NOT NULL DEFAULT '{}'::jsonb,
    origem_tipo TEXT NOT NULL DEFAULT 'zero',
    origem_referencia_id TEXT DEFAULT NULL,
    conteudo_original JSONB DEFAULT NULL,
    versao_atual INTEGER NOT NULL DEFAULT 1,
    eh_modelo BOOLEAN DEFAULT false,
    eh_anonimizado BOOLEAN DEFAULT false,
    compartilhado_biblioteca BOOLEAN DEFAULT false,
    favorito_por JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ma_professor ON public.materiais_adaptados(id_professor);
CREATE INDEX IF NOT EXISTS idx_ma_aluno ON public.materiais_adaptados(id_aluno);
CREATE INDEX IF NOT EXISTS idx_ma_status ON public.materiais_adaptados(status);
CREATE INDEX IF NOT EXISTS idx_ma_filtros ON public.materiais_adaptados(ano_letivo, segmento, serie, disciplina, bimestre);
CREATE INDEX IF NOT EXISTS idx_ma_biblioteca ON public.materiais_adaptados(compartilhado_biblioteca, status, created_at DESC);

-- 4. Páginas do Material
CREATE TABLE IF NOT EXISTS public.materiais_adaptados_paginas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_material UUID NOT NULL REFERENCES public.materiais_adaptados(id) ON DELETE CASCADE,
    numero_pagina INTEGER NOT NULL DEFAULT 1,
    titulo_pagina TEXT DEFAULT '',
    eh_capa BOOLEAN DEFAULT false,
    ordem INTEGER NOT NULL DEFAULT 0,
    layout_config JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ma_paginas_material ON public.materiais_adaptados_paginas(id_material, ordem);

-- 5. Questões / Blocos Pedagógicos
CREATE TABLE IF NOT EXISTS public.materiais_adaptados_questoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_material UUID NOT NULL REFERENCES public.materiais_adaptados(id) ON DELETE CASCADE,
    id_pagina UUID REFERENCES public.materiais_adaptados_paginas(id) ON DELETE SET NULL,
    ordem INTEGER NOT NULL DEFAULT 0,
    tipo_questao TEXT NOT NULL DEFAULT 'discursiva',
    enunciado TEXT NOT NULL,
    comando_curto TEXT DEFAULT '',
    etapas JSONB DEFAULT '[]'::jsonb,
    alternativas JSONB DEFAULT '[]'::jsonb,
    colunas_ligar JSONB DEFAULT NULL,
    espaco_resposta JSONB DEFAULT '{"tipo": "linhas", "linhas": 3, "altura_px": 72}'::jsonb,
    dificuldade TEXT DEFAULT 'adequada',
    objetivo_especifico TEXT DEFAULT '',
    habilidade_bncc TEXT DEFAULT '',
    resposta_esperada TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ma_questoes_material ON public.materiais_adaptados_questoes(id_material, ordem);

-- 6. Figuras e Elementos Visuais Pedagógicos
CREATE TABLE IF NOT EXISTS public.materiais_adaptados_figuras (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_material UUID NOT NULL REFERENCES public.materiais_adaptados(id) ON DELETE CASCADE,
    id_questao UUID REFERENCES public.materiais_adaptados_questoes(id) ON DELETE CASCADE,
    tipo_figura TEXT NOT NULL DEFAULT 'svg_programatico',
    categoria TEXT NOT NULL DEFAULT 'ilustracao',
    svg_content TEXT DEFAULT NULL,
    storage_path TEXT DEFAULT NULL,
    data_url TEXT DEFAULT NULL,
    prompt_usado TEXT DEFAULT '',
    largura_px INTEGER DEFAULT 240,
    altura_px INTEGER DEFAULT 160,
    posicao TEXT DEFAULT 'apos_enunciado',
    alt_text TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ma_figuras_material ON public.materiais_adaptados_figuras(id_material);
CREATE INDEX IF NOT EXISTS idx_ma_figuras_questao ON public.materiais_adaptados_figuras(id_questao);

-- 7. Gabarito e Orientações Pedagógicas (acesso restrito a profissionais autorizados)
CREATE TABLE IF NOT EXISTS public.materiais_adaptados_gabaritos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_material UUID NOT NULL UNIQUE REFERENCES public.materiais_adaptados(id) ON DELETE CASCADE,
    respostas_completas JSONB NOT NULL DEFAULT '[]'::jsonb,
    objetivos_por_atividade JSONB DEFAULT '[]'::jsonb,
    habilidades_trabalhadas JSONB DEFAULT '[]'::jsonb,
    orientacoes_aplicacao TEXT DEFAULT '',
    sugestoes_mediacao TEXT DEFAULT '',
    criterios_avaliacao TEXT DEFAULT '',
    recursos_complementares TEXT DEFAULT '',
    acompanhamento_evolucao TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 8. Versionamento de Materiais
CREATE TABLE IF NOT EXISTS public.materiais_adaptados_versoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_material UUID NOT NULL REFERENCES public.materiais_adaptados(id) ON DELETE CASCADE,
    versao INTEGER NOT NULL,
    snapshot JSONB NOT NULL,
    resumo_alteracao TEXT DEFAULT '',
    alterado_por TEXT REFERENCES public.system_users(id) ON DELETE SET NULL,
    alterado_por_nome TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ma_versoes_material ON public.materiais_adaptados_versoes(id_material, versao DESC);

-- 9. Fluxo de Aprovações Pedagógicas
CREATE TABLE IF NOT EXISTS public.materiais_adaptados_aprovacoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_material UUID NOT NULL REFERENCES public.materiais_adaptados(id) ON DELETE CASCADE,
    status_anterior TEXT NOT NULL,
    status_novo TEXT NOT NULL,
    comentario TEXT DEFAULT '',
    revisor_id TEXT REFERENCES public.system_users(id) ON DELETE SET NULL,
    revisor_nome TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ma_aprovacoes_material ON public.materiais_adaptados_aprovacoes(id_material, created_at DESC);

-- 10. Arquivos Exportados (PDF / DOCX)
CREATE TABLE IF NOT EXISTS public.materiais_adaptados_exports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_material UUID NOT NULL REFERENCES public.materiais_adaptados(id) ON DELETE CASCADE,
    formato TEXT NOT NULL CHECK (formato IN ('pdf', 'docx')),
    versao_destino TEXT NOT NULL CHECK (versao_destino IN ('aluno', 'professor')),
    storage_path TEXT NOT NULL,
    tamanho_bytes INTEGER DEFAULT 0,
    gerado_por TEXT REFERENCES public.system_users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ma_exports_material ON public.materiais_adaptados_exports(id_material, created_at DESC);

-- 11. Consumo e Auditoria de IA
CREATE TABLE IF NOT EXISTS public.materiais_adaptados_ia_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_material UUID REFERENCES public.materiais_adaptados(id) ON DELETE SET NULL,
    usuario_id TEXT REFERENCES public.system_users(id) ON DELETE SET NULL,
    usuario_nome TEXT DEFAULT '',
    acao TEXT NOT NULL,
    modelo TEXT NOT NULL,
    tokens_entrada INTEGER DEFAULT 0,
    tokens_saida INTEGER DEFAULT 0,
    custo_estimado_usd NUMERIC(10, 6) DEFAULT 0,
    duracao_ms INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'sucesso',
    erro_mensagem TEXT DEFAULT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ma_ia_logs_usuario ON public.materiais_adaptados_ia_logs(usuario_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ma_ia_logs_created ON public.materiais_adaptados_ia_logs(created_at DESC);

-- 12. Auditoria de Acessos e Alterações (LGPD)
CREATE TABLE IF NOT EXISTS public.materiais_adaptados_historico_acessos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_material UUID REFERENCES public.materiais_adaptados(id) ON DELETE SET NULL,
    id_perfil UUID REFERENCES public.materiais_adaptados_perfis(id) ON DELETE SET NULL,
    usuario_id TEXT,
    usuario_nome TEXT DEFAULT '',
    acao TEXT NOT NULL,
    detalhes JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ma_acessos_material ON public.materiais_adaptados_historico_acessos(id_material, created_at DESC);

-- Triggers de updated_at
DROP TRIGGER IF EXISTS trg_ma_perfis_updated_at ON public.materiais_adaptados_perfis;
CREATE TRIGGER trg_ma_perfis_updated_at BEFORE UPDATE ON public.materiais_adaptados_perfis FOR EACH ROW EXECUTE FUNCTION public.update_materiais_adaptados_updated_at();

DROP TRIGGER IF EXISTS trg_ma_modelos_updated_at ON public.materiais_adaptados_modelos;
CREATE TRIGGER trg_ma_modelos_updated_at BEFORE UPDATE ON public.materiais_adaptados_modelos FOR EACH ROW EXECUTE FUNCTION public.update_materiais_adaptados_updated_at();

DROP TRIGGER IF EXISTS trg_ma_updated_at ON public.materiais_adaptados;
CREATE TRIGGER trg_ma_updated_at BEFORE UPDATE ON public.materiais_adaptados FOR EACH ROW EXECUTE FUNCTION public.update_materiais_adaptados_updated_at();

DROP TRIGGER IF EXISTS trg_ma_paginas_updated_at ON public.materiais_adaptados_paginas;
CREATE TRIGGER trg_ma_paginas_updated_at BEFORE UPDATE ON public.materiais_adaptados_paginas FOR EACH ROW EXECUTE FUNCTION public.update_materiais_adaptados_updated_at();

DROP TRIGGER IF EXISTS trg_ma_questoes_updated_at ON public.materiais_adaptados_questoes;
CREATE TRIGGER trg_ma_questoes_updated_at BEFORE UPDATE ON public.materiais_adaptados_questoes FOR EACH ROW EXECUTE FUNCTION public.update_materiais_adaptados_updated_at();

DROP TRIGGER IF EXISTS trg_ma_gabaritos_updated_at ON public.materiais_adaptados_gabaritos;
CREATE TRIGGER trg_ma_gabaritos_updated_at BEFORE UPDATE ON public.materiais_adaptados_gabaritos FOR EACH ROW EXECUTE FUNCTION public.update_materiais_adaptados_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- Acesso restrito a colaboradores autenticados (system_users ativos).
-- Alunos e Responsáveis (Família) são bloqueados por padrão.
-- ============================================================================
ALTER TABLE public.materiais_adaptados_perfis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materiais_adaptados_modelos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materiais_adaptados ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materiais_adaptados_paginas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materiais_adaptados_questoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materiais_adaptados_figuras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materiais_adaptados_gabaritos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materiais_adaptados_versoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materiais_adaptados_aprovacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materiais_adaptados_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materiais_adaptados_ia_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materiais_adaptados_historico_acessos ENABLE ROW LEVEL SECURITY;

-- Função helper para verificar se o usuário autenticado é staff ativo
CREATE OR REPLACE FUNCTION public.is_active_staff_user()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.system_users su
        WHERE su.auth_id = auth.uid()
          AND LOWER(COALESCE(su.status, 'ativo')) <> 'inativo'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

CREATE POLICY "Staff read/write materiais_adaptados_perfis" ON public.materiais_adaptados_perfis
    FOR ALL USING (public.is_active_staff_user()) WITH CHECK (public.is_active_staff_user());

CREATE POLICY "Staff read/write materiais_adaptados_modelos" ON public.materiais_adaptados_modelos
    FOR ALL USING (public.is_active_staff_user()) WITH CHECK (public.is_active_staff_user());

CREATE POLICY "Staff read/write materiais_adaptados" ON public.materiais_adaptados
    FOR ALL USING (public.is_active_staff_user()) WITH CHECK (public.is_active_staff_user());

CREATE POLICY "Staff read/write materiais_adaptados_paginas" ON public.materiais_adaptados_paginas
    FOR ALL USING (public.is_active_staff_user()) WITH CHECK (public.is_active_staff_user());

CREATE POLICY "Staff read/write materiais_adaptados_questoes" ON public.materiais_adaptados_questoes
    FOR ALL USING (public.is_active_staff_user()) WITH CHECK (public.is_active_staff_user());

CREATE POLICY "Staff read/write materiais_adaptados_figuras" ON public.materiais_adaptados_figuras
    FOR ALL USING (public.is_active_staff_user()) WITH CHECK (public.is_active_staff_user());

CREATE POLICY "Staff read/write materiais_adaptados_gabaritos" ON public.materiais_adaptados_gabaritos
    FOR ALL USING (public.is_active_staff_user()) WITH CHECK (public.is_active_staff_user());

CREATE POLICY "Staff read/write materiais_adaptados_versoes" ON public.materiais_adaptados_versoes
    FOR ALL USING (public.is_active_staff_user()) WITH CHECK (public.is_active_staff_user());

CREATE POLICY "Staff read/write materiais_adaptados_aprovacoes" ON public.materiais_adaptados_aprovacoes
    FOR ALL USING (public.is_active_staff_user()) WITH CHECK (public.is_active_staff_user());

CREATE POLICY "Staff read/write materiais_adaptados_exports" ON public.materiais_adaptados_exports
    FOR ALL USING (public.is_active_staff_user()) WITH CHECK (public.is_active_staff_user());

CREATE POLICY "Staff read/write materiais_adaptados_ia_logs" ON public.materiais_adaptados_ia_logs
    FOR ALL USING (public.is_active_staff_user()) WITH CHECK (public.is_active_staff_user());

CREATE POLICY "Staff read/write materiais_adaptados_historico_acessos" ON public.materiais_adaptados_historico_acessos
    FOR ALL USING (public.is_active_staff_user()) WITH CHECK (public.is_active_staff_user());

-- ============================================================================
-- STORAGE BUCKET PRIVADO (LGPD)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'materiais-adaptados-privado',
    'materiais-adaptados-privado',
    false,
    26214400,
    ARRAY['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/png', 'image/jpeg', 'image/svg+xml']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Staff access materiais-adaptados-privado" ON storage.objects;
CREATE POLICY "Staff access materiais-adaptados-privado" ON storage.objects
    FOR ALL USING (
        bucket_id = 'materiais-adaptados-privado'
        AND public.is_active_staff_user()
    )
    WITH CHECK (
        bucket_id = 'materiais-adaptados-privado'
        AND public.is_active_staff_user()
    );
