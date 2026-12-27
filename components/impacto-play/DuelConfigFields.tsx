'use client'

import React, { useId, useState } from 'react'
import * as Select from '@radix-ui/react-select'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import { PLAY_THEMES, type PlayDifficulty, type PlayTheme } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'

const DUEL_THEMES = PLAY_THEMES.filter(t => t.id !== 'simulados')

const DIFFICULTY_OPTIONS: {
  id: PlayDifficulty
  label: string
  hint: string
  emoji: string
  color: string
  glow: string
}[] = [
  {
    id: 'easy',
    label: 'Fácil',
    hint: 'Leve',
    emoji: '🌱',
    color: '#34d399',
    glow: 'rgba(52, 211, 153, 0.2)',
  },
  {
    id: 'medium',
    label: 'Médio',
    hint: 'Padrão',
    emoji: '⚡',
    color: '#fbbf24',
    glow: 'rgba(251, 191, 36, 0.2)',
  },
  {
    id: 'hard',
    label: 'Difícil',
    hint: 'Intenso',
    emoji: '🔥',
    color: '#fb7185',
    glow: 'rgba(251, 113, 133, 0.22)',
  },
]

const QUESTION_COUNT_OPTIONS: {
  value: 5 | 8 | 10
  tag: string
}[] = [
  { value: 5, tag: 'Rápida' },
  { value: 8, tag: 'Ideal' },
  { value: 10, tag: 'Épica' },
]

const RADIO_CARD_BASE =
  'relative flex flex-col items-center justify-center rounded-2xl border px-1.5 py-2.5 min-h-[68px] text-center cursor-pointer transition-all select-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-violet-400 has-[:focus-visible]:outline-offset-2'

const RADIO_CARD_IDLE =
  'bg-slate-900/85 border-white/12 text-slate-300 hover:border-white/25 hover:bg-slate-800/80 hover:text-white'

export interface DuelConfigFieldsProps {
  theme: PlayTheme | ''
  onThemeChange: (theme: PlayTheme) => void
  themeInvalid?: boolean
  themeError?: string
  themeTriggerRef?: React.RefObject<HTMLButtonElement | null>
  difficulty: PlayDifficulty
  onDifficultyChange: (difficulty: PlayDifficulty) => void
  questionCount: 5 | 8 | 10
  onQuestionCountChange: (count: 5 | 8 | 10) => void
  portalContainer?: HTMLElement | null
  onThemeOpenChange?: (open: boolean) => void
}

/**
 * Interactive configuration controls (theme picker, difficulty and question count radios)
 * for creating a 1v1 turn-based duel.
 */
export const DuelConfigFields: React.FC<DuelConfigFieldsProps> = ({
  theme,
  onThemeChange,
  themeInvalid = false,
  themeError = 'Selecione um tema obrigatório para o duelo.',
  themeTriggerRef,
  difficulty,
  onDifficultyChange,
  questionCount,
  onQuestionCountChange,
  portalContainer,
  onThemeOpenChange,
}) => {
  const [themeOpen, setThemeOpen] = useState(false)
  const themeTriggerId = useId()
  const themeLabelId = useId()
  const themeValueId = useId()
  const themeDescId = useId()
  const themeErrorId = useId()
  const radioGroupId = useId()

  const selectedTheme = theme ? DUEL_THEMES.find(t => t.id === theme) || null : null

  const handleOpenChange = (open: boolean) => {
    setThemeOpen(open)
    onThemeOpenChange?.(open)
  }

  return (
    <div className="space-y-4">
      {/* Theme selector (11 options -> rich viewport-aware custom select) */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label
            htmlFor={themeTriggerId}
            id={themeLabelId}
            className="text-[11px] font-black uppercase tracking-wider text-slate-200 flex items-center gap-1"
          >
            <span>Tema do Duelo</span>
            <span className="text-rose-300" aria-hidden="true">*</span>
          </label>
          <span className="text-[10px] font-bold text-slate-400">
            {DUEL_THEMES.length} categorias
          </span>
        </div>

        <Select.Root
          value={theme || undefined}
          open={themeOpen}
          onOpenChange={handleOpenChange}
          onValueChange={val => {
            playSfx.click()
            onThemeChange(val as PlayTheme)
          }}
        >
          <Select.Trigger
            ref={themeTriggerRef}
            id={themeTriggerId}
            aria-required="true"
            aria-invalid={themeInvalid && !selectedTheme ? 'true' : 'false'}
            aria-labelledby={`${themeLabelId} ${themeValueId}`}
            aria-describedby={themeInvalid && !selectedTheme ? `${themeDescId} ${themeErrorId}` : themeDescId}
            className={`group w-full min-h-[58px] rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2 ${
              themeInvalid && !selectedTheme
                ? 'border-rose-400/90 bg-rose-950/30 shadow-[0_0_0_2px_rgba(251,113,133,0.22)]'
                : ''
            }`}
            style={
              selectedTheme
                ? {
                    borderColor: themeOpen ? selectedTheme.color : `${selectedTheme.color}55`,
                    background: `linear-gradient(135deg, ${selectedTheme.color}1c 0%, rgba(15, 23, 42, 0.94) 68%)`,
                    boxShadow: themeOpen
                      ? `0 0 0 2px ${selectedTheme.color}30, 0 12px 26px -12px ${selectedTheme.color}55`
                      : 'inset 0 1px 0 rgba(255, 255, 255, 0.06)',
                  }
                : themeInvalid
                  ? undefined
                  : {
                      borderColor: themeOpen ? '#a78bfa' : 'rgba(255, 255, 255, 0.2)',
                      background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.12) 0%, rgba(15, 23, 42, 0.94) 72%)',
                    }
            }
          >
            <Select.Value placeholder="Selecione o tema do duelo..." className="flex-1 min-w-0 block">
              {selectedTheme ? (
                <span className="flex items-center gap-3 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0 border transition-transform group-hover:scale-105 motion-reduce:transform-none"
                    style={{
                      backgroundColor: `${selectedTheme.color}22`,
                      borderColor: `${selectedTheme.color}55`,
                    }}
                  >
                    {selectedTheme.emoji}
                  </span>
                  <span className="min-w-0 flex-1 block">
                    <span className="flex items-center gap-2">
                      <span id={themeValueId} className="text-sm font-black text-white truncate">
                        {selectedTheme.label}
                      </span>
                      {selectedTheme.id === 'conhecimentos_gerais' && (
                        <span
                          aria-hidden="true"
                          className="px-1.5 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/35 text-[9px] font-black uppercase tracking-wide text-cyan-200 shrink-0"
                        >
                          Quiz
                        </span>
                      )}
                    </span>
                    <span id={themeDescId} className="text-[11px] font-medium text-slate-300 truncate mt-0.5 block">
                      {selectedTheme.desc}
                    </span>
                  </span>
                </span>
              ) : (
                <span className="flex items-center gap-3 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0 border border-dashed border-violet-400/45 bg-violet-500/12"
                  >
                    🎯
                  </span>
                  <span className="min-w-0 flex-1 block">
                    <span id={themeValueId} className="text-sm font-black text-slate-100 truncate block">
                      Selecione o tema do duelo...
                    </span>
                    <span id={themeDescId} className="text-[11px] font-medium text-slate-400 truncate mt-0.5 block">
                      Escolha obrigatória para enviar o desafio
                    </span>
                  </span>
                </span>
              )}
            </Select.Value>

            <Select.Icon asChild>
              <span aria-hidden="true" className="flex items-center gap-1.5 shrink-0 pl-1">
                <span className="hidden sm:inline text-[10px] font-bold text-slate-300/80 group-hover:text-white transition-colors">
                  {selectedTheme ? 'Alterar' : 'Escolher'}
                </span>
                <span className="w-7 h-7 rounded-lg bg-white/5 border border-white/12 flex items-center justify-center text-slate-200 group-hover:text-white group-hover:border-white/25 transition-colors">
                  <ChevronDown
                    size={15}
                    className={`transition-transform duration-200 motion-reduce:transition-none ${
                      themeOpen ? 'rotate-180 text-violet-300' : ''
                    }`}
                  />
                </span>
              </span>
            </Select.Icon>
          </Select.Trigger>

          <Select.Portal container={portalContainer ?? undefined}>
            <Select.Content
              position="popper"
              sideOffset={6}
              collisionPadding={12}
              className="play-select-content z-[150] w-[var(--radix-select-trigger-width)] max-h-[min(300px,var(--radix-select-content-available-height))] flex flex-col overflow-hidden rounded-2xl bg-[#0b1024]/98 border border-white/18 shadow-[0_24px_60px_-10px_rgba(0,0,0,0.9)] backdrop-blur-xl text-white"
            >
              <Select.ScrollUpButton className="flex items-center justify-center py-1 bg-slate-950/90 text-slate-300 border-b border-white/10">
                <ChevronUp size={14} aria-hidden="true" />
              </Select.ScrollUpButton>

              <Select.Viewport className="p-1.5 space-y-1 flex-1 overflow-y-auto">
                {DUEL_THEMES.map(t => (
                  <Select.Item
                    key={t.id}
                    value={t.id}
                    className="group relative flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 min-h-[48px] cursor-pointer select-none outline-none border border-transparent transition-colors data-[highlighted]:bg-white/10 data-[state=checked]:bg-violet-500/20 data-[state=checked]:border-violet-400/50 data-[state=checked]:data-[highlighted]:bg-violet-500/28"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span
                        aria-hidden="true"
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-lg shrink-0 border transition-transform group-data-[highlighted]:scale-105 motion-reduce:transform-none"
                        style={{
                          backgroundColor: `${t.color}22`,
                          borderColor: `${t.color}55`,
                        }}
                      >
                        {t.emoji}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Select.ItemText className="text-xs sm:text-sm font-bold text-slate-100 group-data-[state=checked]:font-black group-data-[state=checked]:text-white">
                            {t.label}
                          </Select.ItemText>
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full shrink-0 opacity-85"
                            style={{ backgroundColor: t.color }}
                          />
                        </div>
                        <div className="text-[11px] text-slate-400 group-data-[highlighted]:text-slate-300 truncate">
                          {t.desc}
                        </div>
                      </div>
                    </div>

                    <Select.ItemIndicator className="shrink-0 w-6 h-6 rounded-full bg-violet-500/25 border border-violet-400/60 flex items-center justify-center text-violet-200">
                      <Check size={13} strokeWidth={3} aria-hidden="true" />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.Viewport>

              <Select.ScrollDownButton className="flex items-center justify-center py-1 bg-slate-950/90 text-slate-300 border-t border-white/10">
                <ChevronDown size={14} aria-hidden="true" />
              </Select.ScrollDownButton>
            </Select.Content>
          </Select.Portal>
        </Select.Root>

        {themeInvalid && !selectedTheme && (
          <p id={themeErrorId} className="mt-1.5 text-xs font-bold text-rose-300 flex items-center gap-1.5">
            <span role="img" aria-label="Erro">⚠️</span>
            <span>{themeError}</span>
          </p>
        )}
      </div>

      {/* Difficulty & Question count (3 options each -> visible zero-click radio cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <fieldset className="min-w-0">
          <legend className="text-[11px] font-black uppercase tracking-wider text-slate-200 mb-1.5 block">
            Dificuldade
          </legend>
          <div className="grid grid-cols-3 gap-2">
            {DIFFICULTY_OPTIONS.map(d => {
              const selected = difficulty === d.id
              return (
                <label
                  key={d.id}
                  className={`${RADIO_CARD_BASE} ${selected ? 'border-2 text-white' : RADIO_CARD_IDLE}`}
                  style={
                    selected
                      ? {
                          borderColor: d.color,
                          background: `linear-gradient(160deg, ${d.glow} 0%, rgba(15, 23, 42, 0.96) 80%)`,
                          boxShadow: `0 8px 20px -10px ${d.glow}`,
                        }
                      : undefined
                  }
                >
                  <input
                    type="radio"
                    name={`${radioGroupId}-difficulty`}
                    value={d.id}
                    checked={selected}
                    onChange={() => {
                      playSfx.click()
                      onDifficultyChange(d.id)
                    }}
                    className="sr-only"
                  />
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 w-3.5 h-3.5 rounded-full flex items-center justify-center text-slate-950"
                      style={{ backgroundColor: d.color }}
                    >
                      <Check size={9} strokeWidth={3.5} />
                    </span>
                  )}
                  <span aria-hidden="true" className="text-base leading-none">
                    {d.emoji}
                  </span>
                  <span
                    className={`text-xs mt-1 leading-tight ${
                      selected ? 'font-black text-white' : 'font-bold text-slate-200'
                    }`}
                  >
                    {d.label}
                  </span>
                  <span className="text-[10px] leading-tight mt-0.5 text-slate-300/90">
                    {d.hint}
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>

        <fieldset className="min-w-0">
          <legend className="text-[11px] font-black uppercase tracking-wider text-slate-200 mb-1.5 block">
            Questões
          </legend>
          <div className="grid grid-cols-3 gap-2">
            {QUESTION_COUNT_OPTIONS.map(opt => {
              const selected = questionCount === opt.value
              return (
                <label
                  key={opt.value}
                  className={`${RADIO_CARD_BASE} ${
                    selected
                      ? 'bg-gradient-to-br from-violet-600/30 via-fuchsia-600/15 to-slate-900/95 border-2 border-violet-400 text-white shadow-[0_8px_20px_-10px_rgba(139,92,246,0.55)]'
                      : RADIO_CARD_IDLE
                  }`}
                >
                  <input
                    type="radio"
                    name={`${radioGroupId}-question-count`}
                    value={opt.value}
                    checked={selected}
                    onChange={() => {
                      playSfx.click()
                      onQuestionCountChange(opt.value)
                    }}
                    className="sr-only"
                  />
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 w-3.5 h-3.5 rounded-full bg-violet-400 text-slate-950 flex items-center justify-center"
                    >
                      <Check size={9} strokeWidth={3.5} />
                    </span>
                  )}
                  <span
                    className={`text-base leading-none tabular-nums ${
                      selected ? 'font-black text-white' : 'font-extrabold text-slate-100'
                    }`}
                  >
                    {opt.value}
                  </span>
                  <span className="text-[10px] font-bold text-slate-300 mt-1 leading-tight">
                    questões
                  </span>
                  <span
                    className={`text-[10px] leading-tight mt-0.5 ${
                      selected ? 'font-bold text-violet-200' : 'text-slate-400'
                    }`}
                  >
                    {opt.tag}
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
      </div>
    </div>
  )
}
