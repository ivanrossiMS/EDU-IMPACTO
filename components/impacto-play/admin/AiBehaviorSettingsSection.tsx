'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import {
  Bot,
  Check,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  HelpCircle,
  Loader2,
  MessageSquareHeart,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import {
  AI_BEHAVIOR_PRESETS,
  createDefaultAiBehaviorConfig,
  type ImpactoPlayConfig,
  type PlayAiBehaviorConfig,
  type PlayAiConcisenessLevel,
  type PlayAiCreativityLevel,
  type PlayAiEmojiLevel,
  type PlayAiExplanationStyle,
  type PlayAiGradeAdaptationMode,
  type PlayAiHintStyle,
  type PlayAiLanguageStyle,
  type PlayAiOptionsStyle,
  type PlayAiQuestionFormat,
} from '@/lib/impacto-play/playConfig'
import { PLAY_THEMES, type PlayDifficulty, type PlayTheme } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface AiBehaviorSettingsSectionProps {
  config: ImpactoPlayConfig
  onChange: (updater: (prev: ImpactoPlayConfig) => ImpactoPlayConfig) => void
  onSave: () => Promise<void> | void
  saving: boolean
  isDirty: boolean
}

const LANGUAGE_STYLE_OPTIONS: Array<{
  id: PlayAiLanguageStyle
  emoji: string
  title: string
  desc: string
}> = [
  {
    id: 'infantil_ludico',
    emoji: '🧸',
    title: 'Infantil & Lúdico',
    desc: 'Palavras bem fáceis, tom carinhoso, alegre e próximo das crianças.',
  },
  {
    id: 'jovial_dinamico',
    emoji: '🚀',
    title: 'Jovial & Dinâmico',
    desc: 'Tom leve e divertido estilo quiz gamer, adaptado à idade de cada turma.',
  },
  {
    id: 'equilibrado',
    emoji: '💬',
    title: 'Claro & Equilibrado',
    desc: 'Português natural, simpático e direto, sem gírias nem formalismos.',
  },
  {
    id: 'didatico_escolar',
    emoji: '📘',
    title: 'Didático Escolar',
    desc: 'Linguagem organizada de sala de aula, clara e acessível à série.',
  },
]

const GRADE_ADAPTATION_OPTIONS: Array<{
  id: PlayAiGradeAdaptationMode
  title: string
  desc: string
}> = [
  {
    id: 'adaptativo_participantes',
    title: 'Adaptativo pelos Participantes',
    desc: 'Calibra pela menor turma/série em jogo e pelo desempenho dos alunos.',
  },
  {
    id: 'estrito_turma',
    title: 'Rigoroso pela Turma',
    desc: 'Restringe vocabulário e conteúdo estritamente à série/turma alvo.',
  },
  {
    id: 'flexivel',
    title: 'Misto & Flexível',
    desc: 'Mantém vocabulário da turma permitindo leves conexões interdisciplinares.',
  },
]

const QUESTION_FORMAT_OPTIONS: Array<{
  id: PlayAiQuestionFormat
  label: string
  desc: string
}> = [
  { id: 'misto', label: 'Variado / Misto', desc: 'Alterna entre desafios, cotidiano e perguntas diretas' },
  { id: 'situacoes_cotidiano', label: 'Situações do Dia a Dia', desc: 'Exemplos com escola, jogos, natureza e família' },
  { id: 'curiosidades_desafios', label: 'Curiosidades & Charadas', desc: 'Estilo "Você sabia?" e game show' },
  { id: 'perguntas_diretas', label: 'Direto ao Ponto', desc: 'Enunciados curtíssimos sem historinha' },
]

const OPTIONS_STYLE_OPTIONS: Array<{
  id: PlayAiOptionsStyle
  label: string
  desc: string
}> = [
  { id: 'curtas_equilibradas', label: 'Curtas & Paralelas', desc: '4 opções breves e de tamanho parecido' },
  { id: 'ludicas_plausiveis', label: 'Simples & Lúdicas', desc: 'Opções leves, sem pegadinhas difíceis' },
  { id: 'desafiadoras', label: 'Distratores Inteligentes', desc: 'Exigem atenção ao conceito em linguagem jovem' },
]

const CONCISENESS_OPTIONS: Array<{ id: PlayAiConcisenessLevel; label: string; hint: string }> = [
  { id: 'ultra_curto', label: 'Ultra-Curto', hint: 'Ideal p/ Infantil e 15s-20s' },
  { id: 'equilibrado', label: 'Equilibrado', hint: 'Padrão 30s de leitura rápida' },
  { id: 'detalhado', label: 'Contextualizado', hint: 'Permite mini-histórias' },
]

const CREATIVITY_OPTIONS: Array<{ id: PlayAiCreativityLevel; label: string; hint: string }> = [
  { id: 'precisa', label: 'Precisa', hint: 'Mais objetiva e previsível' },
  { id: 'equilibrada', label: 'Equilibrada', hint: 'Bom mix de clareza e variedade' },
  { id: 'criativa', label: 'Criativa', hint: 'Mais variedade e cenários novos' },
]

const EMOJI_OPTIONS: Array<{ id: PlayAiEmojiLevel; label: string }> = [
  { id: 'nenhum', label: 'Sem emojis' },
  { id: 'moderado', label: 'Moderado (1 sutil)' },
  { id: 'animado', label: 'Animado (Infantil)' },
]

const HINT_STYLE_OPTIONS: Array<{ id: PlayAiHintStyle; label: string }> = [
  { id: 'amigavel_pista', label: 'Pista Amigável' },
  { id: 'passo_a_passo', label: 'Passo de Raciocínio' },
  { id: 'eliminacao', label: 'Ajudar a Eliminar' },
]

const EXPLANATION_STYLE_OPTIONS: Array<{ id: PlayAiExplanationStyle; label: string }> = [
  { id: 'divertida_curta', label: 'Leve & Positiva' },
  { id: 'educativa_clara', label: 'Explicação Direta' },
  { id: 'curiosidade_extra', label: 'Com Curiosidade Extra' },
]

const CUSTOM_INSTRUCTION_CHIPS = [
  'Use nomes brasileiros comuns (ex: Bia, Lucas, Sofia, Pedro).',
  'Traga exemplos ligados a natureza, esportes e tecnologia segura.',
  'Evite contas com números decimais longos para leitura mental rápida.',
  'Valorize sustentabilidade, cidadania e trabalho em equipe.',
]

const PREVIEW_GRADES = [
  'Educação Infantil',
  '1º Ano',
  '2º Ano',
  '3º Ano',
  '4º Ano',
  '5º Ano',
  '6º Ano',
  '7º Ano',
  '8º Ano',
  '9º Ano',
  '1ª Série EM',
  '2ª Série EM',
  '3ª Série EM',
]

const PREVIEW_THEMES = PLAY_THEMES.filter(t => t.id !== 'simulados')

export const AiBehaviorSettingsSection: React.FC<AiBehaviorSettingsSectionProps> = ({
  config,
  onChange,
  onSave,
  saving,
  isDirty,
}) => {
  const aiBehavior = config.aiBehavior || createDefaultAiBehaviorConfig()

  const [previewTheme, setPreviewTheme] = useState<PlayTheme | ''>('')
  const [previewGrade, setPreviewGrade] = useState('4º Ano')
  const [previewDiff, setPreviewDiff] = useState<PlayDifficulty>('medium')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewQuestions, setPreviewQuestions] = useState<any[]>([])
  const [previewMeta, setPreviewMeta] = useState<{ model?: string; grade?: string } | null>(null)

  const updateBehavior = <K extends keyof PlayAiBehaviorConfig>(
    key: K,
    value: PlayAiBehaviorConfig[K]
  ) => {
    onChange(prev => ({
      ...prev,
      aiBehavior: {
        ...(prev.aiBehavior || createDefaultAiBehaviorConfig()),
        [key]: value,
      },
    }))
  }

  const applyPreset = (patch: Partial<PlayAiBehaviorConfig>, label: string) => {
    playSfx.click()
    onChange(prev => ({
      ...prev,
      aiBehavior: {
        ...(prev.aiBehavior || createDefaultAiBehaviorConfig()),
        ...patch,
      },
    }))
    toast.success(`Perfil "${label}" aplicado! Clique em Salvar Alterações para confirmar.`)
  }

  const handleResetBehavior = () => {
    playSfx.click()
    onChange(prev => ({
      ...prev,
      aiBehavior: createDefaultAiBehaviorConfig(),
    }))
    toast.info('Comportamento da IA restaurado para o padrão Jovial & Dinâmico.')
  }

  const appendChip = (chip: string) => {
    playSfx.click()
    const current = aiBehavior.customInstructions.trim()
    if (current.includes(chip)) return
    const next = current ? `${current} ${chip}` : chip
    updateBehavior('customInstructions', next.slice(0, 500))
  }

  const handleRunPreview = async () => {
    if (!previewTheme) {
      toast.error('Selecione um tema na prévia antes de testar a IA.')
      return
    }
    setPreviewLoading(true)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/config/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'preview_questions',
          theme: previewTheme,
          grade: previewGrade,
          difficulty: previewDiff,
          aiBehavior,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Erro ao gerar prévia.')
      }
      setPreviewQuestions(json.questions || [])
      setPreviewMeta({ model: json.modelUsed, grade: previewGrade })
      playSfx.power()
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível gerar a prévia agora.')
    } finally {
      setPreviewLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Presets */}
      <section className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-5 border border-violet-400/25">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg sm:text-xl font-black text-white play-display flex items-center gap-2">
              <Bot size={20} className="text-violet-300 shrink-0" />
              Linguagem &amp; Comportamento da IA nas Questões
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              Defina como a IA escreve enunciados, alternativas, dicas e explicações — garantindo tom infantil/jovial, leitura rápida e adaptação automática à turma dos participantes em todos os modos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResetBehavior}
              className="px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={13} />
              <span>Padrão IA</span>
            </button>
            <button
              type="button"
              onClick={onSave}
              disabled={saving}
              className={cn(
                'px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-60',
                isDirty
                  ? 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 shadow-lg'
                  : 'bg-violet-600/30 hover:bg-violet-600/45 border border-violet-400/45 text-white'
              )}
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span>{saving ? 'Salvando...' : isDirty ? 'Salvar Ajustes da IA' : 'Configuração Salva'}</span>
            </button>
          </div>
        </div>

        {/* Presets */}
        <div className="space-y-2">
          <div className="text-[11px] font-black uppercase tracking-wider text-violet-200 flex items-center gap-1.5">
            <Wand2 size={13} /> Perfis Rápidos (1 clique)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {AI_BEHAVIOR_PRESETS.map(preset => {
              const isMatch =
                aiBehavior.languageStyle === preset.patch.languageStyle &&
                aiBehavior.questionFormat === preset.patch.questionFormat &&
                aiBehavior.concisenessLevel === preset.patch.concisenessLevel
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.patch, preset.label)}
                  className={cn(
                    'rounded-2xl p-3.5 border text-left transition-all cursor-pointer',
                    isMatch
                      ? 'bg-violet-500/20 border-violet-400/60 shadow-[0_0_24px_-8px_rgba(139,92,246,0.5)]'
                      : 'play-subcard border-white/12 hover:border-white/25'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-white flex items-center gap-1.5">
                      <span>{preset.emoji}</span>
                      <span>{preset.label}</span>
                    </span>
                    {isMatch && <Check size={14} className="text-violet-300 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1 leading-snug">{preset.desc}</p>
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {/* 1. Tom de Linguagem & Adaptação por Turma */}
      <section className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-5">
        <div>
          <h3 className="text-base font-black text-white play-display flex items-center gap-2">
            <GraduationCap size={18} className="text-cyan-300" />
            1. Tom de Linguagem &amp; Adaptação à Turma
          </h3>
          <p className="text-xs text-slate-300 mt-0.5">
            Ajusta automaticamente o vocabulário, exemplos e complexidade para Educação Infantil, EF1, EF2 e Ensino Médio.
          </p>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-black text-slate-200 block">Estilo de Linguagem Principal</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {LANGUAGE_STYLE_OPTIONS.map(opt => {
              const selected = aiBehavior.languageStyle === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    playSfx.click()
                    updateBehavior('languageStyle', opt.id)
                  }}
                  className={cn(
                    'rounded-2xl p-3.5 border text-left transition-all cursor-pointer',
                    selected
                      ? 'bg-cyan-500/20 border-cyan-400/65 text-white'
                      : 'bg-slate-950/60 border-white/10 hover:border-white/25 text-slate-300'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-white flex items-center gap-1.5">
                      <span>{opt.emoji}</span>
                      <span>{opt.title}</span>
                    </span>
                    {selected && <CheckCircle2 size={14} className="text-cyan-300 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1 leading-snug">{opt.desc}</p>
                </button>
              )
            })}
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-black text-slate-200 block">Adaptação à Turma dos Participantes</span>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {GRADE_ADAPTATION_OPTIONS.map(opt => {
              const selected = aiBehavior.gradeAdaptationMode === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    playSfx.click()
                    updateBehavior('gradeAdaptationMode', opt.id)
                  }}
                  className={cn(
                    'rounded-2xl p-3.5 border text-left transition-all cursor-pointer',
                    selected
                      ? 'bg-violet-500/20 border-violet-400/60 text-white'
                      : 'bg-slate-950/60 border-white/10 hover:border-white/25 text-slate-300'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-white">{opt.title}</span>
                    {selected && <CheckCircle2 size={14} className="text-violet-300 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1 leading-snug">{opt.desc}</p>
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="play-subcard rounded-2xl p-4 space-y-2.5">
            <span className="text-xs font-black text-white block">Formato das Perguntas</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {QUESTION_FORMAT_OPTIONS.map(opt => {
                const selected = aiBehavior.questionFormat === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      playSfx.click()
                      updateBehavior('questionFormat', opt.id)
                    }}
                    className={cn(
                      'rounded-xl p-2.5 border text-left cursor-pointer transition-colors',
                      selected
                        ? 'bg-violet-500/25 border-violet-400/60 text-white'
                        : 'bg-slate-900/75 border-white/10 hover:border-white/25 text-slate-300'
                    )}
                  >
                    <div className="text-xs font-black text-white">{opt.label}</div>
                    <div className="text-[10px] text-slate-300 mt-0.5 leading-snug">{opt.desc}</div>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="play-subcard rounded-2xl p-4 space-y-3">
            <div className="space-y-2">
              <span className="text-xs font-black text-white block">Tamanho / Concisão do Texto</span>
              <div className="grid grid-cols-3 gap-2">
                {CONCISENESS_OPTIONS.map(opt => {
                  const selected = aiBehavior.concisenessLevel === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        playSfx.click()
                        updateBehavior('concisenessLevel', opt.id)
                      }}
                      className={cn(
                        'rounded-xl p-2.5 border text-center cursor-pointer transition-colors',
                        selected
                          ? 'bg-cyan-500/25 border-cyan-400/60 text-white'
                          : 'bg-slate-900/75 border-white/10 hover:border-white/25 text-slate-300'
                      )}
                    >
                      <div className="text-xs font-black text-white">{opt.label}</div>
                      <div className="text-[10px] text-slate-300 mt-0.5 leading-tight">{opt.hint}</div>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-black text-white block">Criatividade da IA (Temperatura)</span>
              <div className="grid grid-cols-3 gap-2">
                {CREATIVITY_OPTIONS.map(opt => {
                  const selected = aiBehavior.creativityLevel === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        playSfx.click()
                        updateBehavior('creativityLevel', opt.id)
                      }}
                      className={cn(
                        'rounded-xl p-2.5 border text-center cursor-pointer transition-colors',
                        selected
                          ? 'bg-amber-500/20 border-amber-400/60 text-white'
                          : 'bg-slate-900/75 border-white/10 hover:border-white/25 text-slate-300'
                      )}
                    >
                      <div className="text-xs font-black text-white">{opt.label}</div>
                      <div className="text-[10px] text-slate-300 mt-0.5 leading-tight">{opt.hint}</div>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Alternativas, Dicas, Explicações & Proteções */}
      <section className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-5">
        <div>
          <h3 className="text-base font-black text-white play-display flex items-center gap-2">
            <MessageSquareHeart size={18} className="text-pink-300" />
            2. Alternativas, Emojis, Dicas &amp; Regras Pedagógicas
          </h3>
          <p className="text-xs text-slate-300 mt-0.5">
            Controle fino para que até as alternativas sejam curtas, claras e convidativas, sem pegadinhas de prova tradicional.
          </p>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-black text-slate-200 block">Estilo das 4 Alternativas</span>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {OPTIONS_STYLE_OPTIONS.map(opt => {
              const selected = aiBehavior.optionsStyle === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    playSfx.click()
                    updateBehavior('optionsStyle', opt.id)
                  }}
                  className={cn(
                    'rounded-2xl p-3.5 border text-left transition-all cursor-pointer',
                    selected
                      ? 'bg-pink-500/20 border-pink-400/60 text-white'
                      : 'bg-slate-950/60 border-white/10 hover:border-white/25 text-slate-300'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-white">{opt.label}</span>
                    {selected && <CheckCircle2 size={14} className="text-pink-300 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1 leading-snug">{opt.desc}</p>
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="play-subcard rounded-2xl p-3.5 space-y-2">
            <span className="text-xs font-black text-white block">Uso de Emojis</span>
            <div className="flex flex-wrap gap-1.5">
              {EMOJI_OPTIONS.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={aiBehavior.useEmojisInQuestions === opt.id}
                  onClick={() => {
                    playSfx.click()
                    updateBehavior('useEmojisInQuestions', opt.id)
                  }}
                  className={cn(
                    'px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors',
                    aiBehavior.useEmojisInQuestions === opt.id
                      ? 'bg-violet-500/25 border-violet-400/60 text-white'
                      : 'bg-slate-900/75 border-white/10 text-slate-300 hover:border-white/25'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="play-subcard rounded-2xl p-3.5 space-y-2">
            <span className="text-xs font-black text-white block flex items-center gap-1.5">
              <HelpCircle size={13} className="text-amber-300" /> Estilo da Dica (Poder)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {HINT_STYLE_OPTIONS.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={aiBehavior.hintStyle === opt.id}
                  onClick={() => {
                    playSfx.click()
                    updateBehavior('hintStyle', opt.id)
                  }}
                  className={cn(
                    'px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors',
                    aiBehavior.hintStyle === opt.id
                      ? 'bg-amber-500/25 border-amber-400/60 text-white'
                      : 'bg-slate-900/75 border-white/10 text-slate-300 hover:border-white/25'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="play-subcard rounded-2xl p-3.5 space-y-2">
            <span className="text-xs font-black text-white block">Estilo da Explicação Pós-Resposta</span>
            <div className="flex flex-wrap gap-1.5">
              {EXPLANATION_STYLE_OPTIONS.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={aiBehavior.explanationStyle === opt.id}
                  onClick={() => {
                    playSfx.click()
                    updateBehavior('explanationStyle', opt.id)
                  }}
                  className={cn(
                    'px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors',
                    aiBehavior.explanationStyle === opt.id
                      ? 'bg-emerald-500/25 border-emerald-400/60 text-white'
                      : 'bg-slate-900/75 border-white/10 text-slate-300 hover:border-white/25'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Boolean Guardrails */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {(
            [
              {
                key: 'avoidAcademicFormalism',
                title: 'Bloquear Linguagem Formal / Vestibular',
                desc: 'Impede aberturas como "Assinale a alternativa", "Acerca do", "Depreende-se" ou vocabulário rebuscado.',
              },
              {
                key: 'avoidNegativeTraps',
                title: 'Evitar Pegadinhas Negativas ("EXCETO")',
                desc: 'Prioriza perguntas diretas e afirmativas para não confundir crianças e jovens sob tempo cronometrado.',
              },
              {
                key: 'safetyAndEthicsFilter',
                title: 'Filtro Escolar de Faixa Etária & Ética',
                desc: 'Garante conteúdo seguro, positivo, inclusivo e livre de temas impróprios para o ambiente escolar.',
              },
              {
                key: 'adaptOnBankAudit',
                title: 'Reescrever Banco Antigo com Este Tom',
                desc: 'Aplica automaticamente este perfil de linguagem na Auditoria & Otimização IA do Banco de Questões.',
              },
            ] as const
          ).map(item => {
            const checked = Boolean(aiBehavior[item.key])
            return (
              <label
                key={item.key}
                className={cn(
                  'rounded-2xl p-3.5 border flex items-start justify-between gap-3 cursor-pointer transition-colors',
                  checked ? 'play-subcard border-emerald-400/35' : 'bg-slate-950/60 border-white/10 opacity-85'
                )}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xs font-black text-white flex items-center gap-1.5">
                    <ShieldCheck size={14} className={checked ? 'text-emerald-300' : 'text-slate-400'} />
                    <span>{item.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={e => updateBehavior(item.key, e.target.checked)}
                  className="w-4 h-4 mt-0.5 shrink-0 accent-emerald-400 cursor-pointer"
                />
              </label>
            )
          })}
        </div>

        {/* Custom Instructions */}
        <div className="play-subcard rounded-2xl p-4 space-y-2.5 border border-white/12">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="ai-custom-instructions" className="text-xs font-black text-white">
              Diretrizes Extras da Escola para a IA (opcional)
            </label>
            <span className="text-[11px] font-bold text-slate-400 tabular-nums">
              {aiBehavior.customInstructions.length}/500
            </span>
          </div>
          <textarea
            id="ai-custom-instructions"
            rows={2}
            maxLength={500}
            value={aiBehavior.customInstructions}
            onChange={e => updateBehavior('customInstructions', e.target.value)}
            placeholder="Ex: Use nomes brasileiros simples, dê preferência a situações do cotidiano escolar e evite termos estrangeiros sem tradução..."
            className="w-full rounded-xl bg-slate-950/80 border border-white/15 px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder:text-slate-500 resize-y focus:border-violet-400 focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
              Sugestões:
            </span>
            {CUSTOM_INSTRUCTION_CHIPS.map(chip => (
              <button
                key={chip}
                type="button"
                onClick={() => appendChip(chip)}
                className="px-2.5 py-1 rounded-lg bg-white/6 hover:bg-white/12 border border-white/10 text-[11px] font-semibold text-slate-200 cursor-pointer transition-colors"
              >
                + {chip}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Simulador Ao Vivo */}
      <section className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4 border border-cyan-400/25">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-white play-display flex items-center gap-2">
              <Sparkles size={18} className="text-amber-300" />
              3. Simulador Ao Vivo (Testar Linguagem &amp; Turma)
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Gere 2 questões de amostra com as opções acima (sem salvar no banco) para conferir como a IA escreve para cada turma.
            </p>
          </div>
          <Link
            href="/impacto-play/banco"
            onClick={() => playSfx.click()}
            className="px-3 py-1.5 rounded-xl bg-white/6 hover:bg-white/12 border border-white/12 text-[11px] font-bold text-cyan-200 inline-flex items-center gap-1.5"
          >
            <span>Auditar Banco Existente</span>
            <ExternalLink size={12} />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label htmlFor="ai-preview-theme" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Tema *
            </label>
            <select
              id="ai-preview-theme"
              value={previewTheme}
              onChange={e => setPreviewTheme(e.target.value as PlayTheme)}
              className="w-full h-10 rounded-xl px-3 text-xs font-bold"
            >
              <option value="" disabled>
                Selecione um tema...
              </option>
              {PREVIEW_THEMES.map(t => (
                <option key={t.id} value={t.id}>
                  {t.emoji} {t.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ai-preview-grade" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Turma / Série
            </label>
            <select
              id="ai-preview-grade"
              value={previewGrade}
              onChange={e => setPreviewGrade(e.target.value)}
              className="w-full h-10 rounded-xl px-3 text-xs font-bold"
            >
              {PREVIEW_GRADES.map(g => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ai-preview-diff" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Dificuldade
            </label>
            <select
              id="ai-preview-diff"
              value={previewDiff}
              onChange={e => setPreviewDiff(e.target.value as PlayDifficulty)}
              className="w-full h-10 rounded-xl px-3 text-xs font-bold"
            >
              <option value="easy">🌱 Fácil</option>
              <option value="medium">⚡ Médio</option>
              <option value="hard">🔥 Difícil</option>
            </select>
          </div>

          <button
            type="button"
            disabled={previewLoading}
            onClick={handleRunPreview}
            className="h-10 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 hover:brightness-110 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-lg"
          >
            {previewLoading ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            <span>{previewLoading ? 'Gerando Prévia...' : 'Testar Agora'}</span>
          </button>
        </div>

        {previewQuestions.length > 0 && (
          <div className="space-y-3 pt-1">
            <div className="text-[11px] font-bold text-cyan-200 flex items-center justify-between">
              <span>
                Prévia gerada para <strong>{previewMeta?.grade}</strong>
                {previewMeta?.model ? ` • modelo ${previewMeta.model}` : ''}
              </span>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {previewQuestions.map((q, i) => (
                <div key={i} className="play-subcard rounded-2xl p-4 space-y-2.5 border border-white/12">
                  <div className="text-sm font-black text-white leading-snug">
                    {i + 1}. {q.questionText}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                    {(q.options || []).map((o: any) => (
                      <div
                        key={o.id}
                        className={cn(
                          'px-2.5 py-1.5 rounded-lg border',
                          o.isCorrect
                            ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-100 font-bold'
                            : 'bg-slate-900/80 border-white/10 text-slate-300'
                        )}
                      >
                        {o.isCorrect && <CheckCircle2 size={11} className="inline mr-1" />}
                        {o.text}
                      </div>
                    ))}
                  </div>
                  {q.hint && (
                    <div className="text-[11px] text-amber-200/90">
                      💡 <strong>Dica:</strong> {q.hint}
                    </div>
                  )}
                  {q.explanation && (
                    <div className="text-[11px] text-cyan-200/90">
                      ✨ <strong>Explicação:</strong> {q.explanation}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
