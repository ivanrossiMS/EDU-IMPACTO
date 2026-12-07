'use client'

import React from 'react'
import {
  ConfigVisualMaterial,
  EstiloCaixaLetra,
  OrientacaoPagina,
  TamanhoEspacoResposta,
  TamanhoFigura,
} from '@/types/materiais-adaptados'

interface ConfigVisualPanelProps {
  config: ConfigVisualMaterial
  onChange: (next: ConfigVisualMaterial) => void
  compact?: boolean
}

export function ConfigVisualPanel({ config, onChange, compact = false }: ConfigVisualPanelProps) {
  const update = <K extends keyof ConfigVisualMaterial>(key: K, value: ConfigVisualMaterial[K]) => {
    onChange({ ...config, [key]: value })
  }

  return (
    <div className={`space-y-4 ${compact ? 'text-xs' : 'text-sm'}`}>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Orientação (A4)
          </label>
          <select
            value={config.orientacao}
            onChange={e => update('orientacao', e.target.value as OrientacaoPagina)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-800 dark:text-slate-100"
          >
            <option value="retrato">Retrato (210×297 mm)</option>
            <option value="paisagem">Paisagem (297×210 mm)</option>
          </select>
        </div>

        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Questões por página
          </label>
          <input
            type="number"
            min={1}
            max={8}
            value={config.questoesPorPagina}
            onChange={e => update('questoesPorPagina', Math.min(8, Math.max(1, Number(e.target.value) || 1)))}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-800 dark:text-slate-100"
          />
        </div>
      </div>

      <div>
        <div className="flex justify-between mb-1">
          <label className="font-medium text-slate-700 dark:text-slate-300">
            Tamanho da fonte
          </label>
          <span className="font-semibold text-blue-600 dark:text-blue-400">{config.tamanhoFontePt} pt</span>
        </div>
        <input
          type="range"
          min={10}
          max={48}
          step={1}
          value={config.tamanhoFontePt}
          onChange={e => update('tamanhoFontePt', Number(e.target.value))}
          className="w-full accent-blue-600"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Família tipográfica
          </label>
          <select
            value={config.familiaTipografica}
            onChange={e => update('familiaTipografica', e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-800 dark:text-slate-100"
          >
            <option value="Arial, Helvetica, sans-serif">Arial (Sem serifa)</option>
            <option value="Verdana, Geneva, sans-serif">Verdana (Alta legibilidade)</option>
            <option value='"Trebuchet MS", Arial, sans-serif'>Trebuchet MS</option>
            <option value='"Comic Sans MS", "Trebuchet MS", Arial, sans-serif'>Escolar / Bastão amigável</option>
            <option value="Georgia, serif">Georgia (Serifa)</option>
          </select>
        </div>

        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Estilo das letras
          </label>
          <select
            value={config.estiloLetra}
            onChange={e => update('estiloLetra', e.target.value as EstiloCaixaLetra)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-800 dark:text-slate-100"
          >
            <option value="misto">Misto (Padrão)</option>
            <option value="maiuscula">Caixa Alta (MAIÚSCULA)</option>
            <option value="bastao">Letra Bastão</option>
            <option value="minuscula">Minúscula</option>
            <option value="cursiva">Cursiva</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Entre letras ({config.espacamentoLetrasPx}px)
          </label>
          <input
            type="range"
            min={0}
            max={6}
            step={0.2}
            value={config.espacamentoLetrasPx}
            onChange={e => update('espacamentoLetrasPx', Number(e.target.value))}
            className="w-full accent-blue-600"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Entre linhas ({config.espacamentoLinhas})
          </label>
          <input
            type="range"
            min={1.2}
            max={2.5}
            step={0.1}
            value={config.espacamentoLinhas}
            onChange={e => update('espacamentoLinhas', Number(e.target.value))}
            className="w-full accent-blue-600"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Entre questões ({config.espacamentoQuestoesPx}px)
          </label>
          <input
            type="range"
            min={8}
            max={48}
            step={2}
            value={config.espacamentoQuestoesPx}
            onChange={e => update('espacamentoQuestoesPx', Number(e.target.value))}
            className="w-full accent-blue-600"
          />
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">Margem Sup (mm)</label>
          <input
            type="number"
            min={5}
            max={35}
            value={config.margemSuperiorMm}
            onChange={e => update('margemSuperiorMm', Number(e.target.value) || 15)}
            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">Margem Inf (mm)</label>
          <input
            type="number"
            min={5}
            max={35}
            value={config.margemInferiorMm}
            onChange={e => update('margemInferiorMm', Number(e.target.value) || 15)}
            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">Margem Esq (mm)</label>
          <input
            type="number"
            min={5}
            max={35}
            value={config.margemEsquerdaMm}
            onChange={e => update('margemEsquerdaMm', Number(e.target.value) || 15)}
            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">Margem Dir (mm)</label>
          <input
            type="number"
            min={5}
            max={35}
            value={config.margemDireitaMm}
            onChange={e => update('margemDireitaMm', Number(e.target.value) || 15)}
            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Tam. Figuras
          </label>
          <select
            value={config.tamanhoFiguras}
            onChange={e => update('tamanhoFiguras', e.target.value as TamanhoFigura)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
          >
            <option value="pequeno">Pequeno</option>
            <option value="medio">Médio</option>
            <option value="grande">Grande</option>
          </select>
        </div>
        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Qtd. Figuras
          </label>
          <select
            value={config.quantidadeFiguras}
            onChange={e => update('quantidadeFiguras', e.target.value as any)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
          >
            <option value="nenhuma">Nenhuma</option>
            <option value="baixa">Baixa</option>
            <option value="media">Média</option>
            <option value="alta">Alta</option>
          </select>
        </div>
        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Espaço Resposta
          </label>
          <select
            value={config.tamanhoEspacoResposta}
            onChange={e => update('tamanhoEspacoResposta', e.target.value as TamanhoEspacoResposta)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
          >
            <option value="compacto">Compacto</option>
            <option value="medio">Médio</option>
            <option value="amplo">Amplo</option>
            <option value="extra_amplo">Extra Amplo</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
          Modo de impressão
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => update('modoImpressao', 'colorido')}
            className={`flex-1 rounded-lg border px-3 py-1.5 font-medium transition ${
              config.modoImpressao === 'colorido'
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            Colorido
          </button>
          <button
            type="button"
            onClick={() => update('modoImpressao', 'preto_branco')}
            className={`flex-1 rounded-lg border px-3 py-1.5 font-medium transition ${
              config.modoImpressao === 'preto_branco'
                ? 'border-slate-800 bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            Preto e Branco
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
        {[
          ['linhasAuxiliaresEscrita', 'Linhas auxiliares para escrita'],
          ['letrasNumerosPontilhados', 'Letras/números pontilhados'],
          ['altoContraste', 'Alto contraste'],
          ['reducaoEstimulosVisuais', 'Redução de estímulos visuais'],
          ['numeracaoPaginas', 'Numeração de páginas'],
          ['cabecalhoInstitucional', 'Cabeçalho institucional'],
          ['logotipoColegio', 'Logotipo Colégio Impacto'],
          ['capaPersonalizada', 'Capa personalizada'],
        ].map(([key, label]) => (
          <label
            key={key}
            className="flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-300"
          >
            <input
              type="checkbox"
              checked={Boolean(config[key as keyof ConfigVisualMaterial])}
              onChange={e => update(key as keyof ConfigVisualMaterial, e.target.checked as any)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </div>
  )
}
