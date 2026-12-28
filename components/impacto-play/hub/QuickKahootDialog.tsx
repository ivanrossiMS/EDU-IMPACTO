'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import * as Select from '@radix-ui/react-select'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Sparkles,
  Tv,
  X,
  Zap,
} from 'lucide-react'
import { PowerConfigSelector } from '@/components/impacto-play/PowerConfigSelector'
import { CLASSROOM_POWER_IDS, getConfiguredPowerPoolForMode } from '@/lib/impacto-play/powerConfig'
import {
  PLAY_THEMES,
  type PlayDifficulty,
  type PlayPowerType,
  type PlayTheme,
} from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'
import { DIFFICULTY_META } from '@/components/impacto-play/arena/types'

import type { PlayPowerEffectsConfig } from '@/lib/impacto-play/powerEffects'

export interface QuickKahootPayload {
  title: string
  theme: PlayTheme
  difficulty: PlayDifficulty
  questionCount: 5 | 8 | 10 | 12
  timePerQuestion: 15 | 20 | 30 | 45 | 60
  autoBalance: boolean
  powersEnabled: boolean
  allowedPowers: PlayPowerType[]
}

interface QuickKahootDialogProps {
  open: boolean
  creating: boolean
  defaultQuestionCount?: number
  defaultTimePerQuestion?: number
  availablePowers?: PlayPowerType[]
  powerCosts?: Partial<Record<PlayPowerType, number>>
  powerEffects?: Partial<PlayPowerEffectsConfig>
  onClose: () => void
  onSubmit: (payload: QuickKahootPayload) => Promise<void> | void
}

const QUICK_THEMES = PLAY_THEMES.filter(t => t.id !== 'simulados')

const DIFFICULTY_OPTIONS: Array<{ value: PlayDifficulty; label: string }> = [
  { value: 'easy', label: '🌱 Fácil' },
  { value: 'medium', label: '⚡ Médio' },
  { value: 'hard', label: '🔥 Difícil' },
]

const QUESTION_OPTIONS: Array<{ value: 5 | 8 | 10 | 12; label: string }> = [
  { value: 5, label: '5' },
  { value: 8, label: '8' },
  { value: 10, label: '10' },
  { value: 12, label: '12' },
]

const TIMER_OPTIONS: Array<{ value: 15 | 20 | 30 | 45 | 60; label: string }> = [
  { value: 15, label: '15s' },
  { value: 20, label: '20s' },
  { value: 30, label: '30s' },
  { value: 45, label: '45s' },
  { value: 60, label: '60s' },
]

function normalizeQuestionCount(val?: number): 5 | 8 | 10 | 12 {
  if (val === 5 || val === 8 || val === 10 || val === 12) return val
  return 8
}

function normalizeTimer(val?: number): 15 | 20 | 30 | 45 | 60 {
  if (val === 15 || val === 20 || val === 30 || val === 45 || val === 60) return val
  return 30
}

export const QuickKahootDialog: React.FC<QuickKahootDialogProps> = ({
  open,
  creating,
  defaultQuestionCount,
  defaultTimePerQuestion,
  availablePowers = CLASSROOM_POWER_IDS,
  powerCosts,
  powerEffects,
  onClose,
  onSubmit,
}) => {
  const effectiveAvailablePowers = useMemo(
    () => getConfiguredPowerPoolForMode(availablePowers, 'classroom'),
    [availablePowers]
  )
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const pointerDownOutside = useRef(false)
  const [portalContainer, setPortalContainer] = useState<HTMLDivElement | null>(null)
  const [themeOpen, setThemeOpen] = useState(false)
  const [powersExpanded, setPowersExpanded] = useState(false)
  const [themeInvalid, setThemeInvalid] = useState(false)
  const themeTriggerRef = useRef<HTMLButtonElement | null>(null)

  const titleInputId = useId()
  const themeTriggerId = useId()
  const themeLabelId = useId()
  const themeErrorId = useId()
  const groupPrefix = useId()
  const balanceLabelId = useId()
  const powersLabelId = useId()

  const [title, setTitle] = useState('')
  const [theme, setTheme] = useState<PlayTheme | ''>('')
  const [difficulty, setDifficulty] = useState<PlayDifficulty>('medium')
  const [questionCount, setQuestionCount] = useState<5 | 8 | 10 | 12>(() =>
    normalizeQuestionCount(defaultQuestionCount)
  )
  const [timePerQuestion, setTimePerQuestion] = useState<15 | 20 | 30 | 45 | 60>(() =>
    normalizeTimer(defaultTimePerQuestion)
  )
  const [autoBalance, setAutoBalance] = useState(true)
  const [powersEnabled, setPowersEnabled] = useState(false)
  const [allowedPowers, setAllowedPowers] = useState<PlayPowerType[]>([])

  useEffect(() => {
    if (!open) return
    setTitle('')
    setTheme('')
    setThemeInvalid(false)
    setDifficulty('medium')
    setQuestionCount(normalizeQuestionCount(defaultQuestionCount))
    setTimePerQuestion(normalizeTimer(defaultTimePerQuestion))
    setAutoBalance(true)
    setPowersEnabled(false)
    setAllowedPowers([])
    setPowersExpanded(false)
  }, [open, defaultQuestionCount, defaultTimePerQuestion])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      try {
        dialog.showModal()
      } catch {}
    } else if (!open && dialog.open) {
      setThemeOpen(false)
      dialog.close()
    }
  }, [open])

  const isOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current
    if (!dialog) return false
    const r = dialog.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    pointerDownOutside.current = isOutside(e)
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if (pointerDownOutside.current && isOutside(e) && !creating && !themeOpen) {
      dialogRef.current?.close()
    }
    pointerDownOutside.current = false
  }

  const selectedTheme = theme ? QUICK_THEMES.find(t => t.id === theme) || null : null
  const diffMeta = DIFFICULTY_META[difficulty]

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (creating) return
    if (!theme) {
      setThemeInvalid(true)
      themeTriggerRef.current?.focus()
      return
    }
    await onSubmit({
      title: title.trim(),
      theme,
      difficulty,
      questionCount,
      timePerQuestion,
      autoBalance,
      powersEnabled,
      allowedPowers,
    })
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="quick-kahoot-dialog-title"
      onCancel={e => {
        if (creating || themeOpen) {
          e.preventDefault()
        }
      }}
      onClose={() => {
        setThemeOpen(false)
        if (open) onClose()
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: creating || themeOpen ? 'none' : 'any' } as any)}
      className="play-dialog w-full"
    >
      <div className="play-card rounded-3xl w-full max-h-[90dvh] flex flex-col overflow-hidden border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.85)]">
        <div className="px-5 sm:px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-slate-950/50 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500/25 to-pink-500/25 border border-violet-400/35 flex items-center justify-center text-violet-200 shrink-0">
              <Tv size={18} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 id="quick-kahoot-dialog-title" className="text-base sm:text-lg font-black text-white play-display truncate">
                Arena Kahoot Rápida
              </h1>
              <p className="text-[11px] text-slate-400 truncate">
                Abre a lousa com PIN e QR Code em segundos
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={creating}
            onClick={() => dialogRef.current?.close()}
            aria-label="Fechar sala rápida"
            className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-40 transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-violet-400"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto no-scrollbar px-5 sm:px-6 py-4 sm:py-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 min-w-0">
                <label
                  htmlFor={themeTriggerId}
                  id={themeLabelId}
                  className="text-xs font-bold text-slate-300 flex items-center gap-1"
                >
                  <span>Tema da partida</span>
                  <span className="text-rose-300" aria-hidden="true">*</span>
                </label>
                <Select.Root
                  value={theme || undefined}
                  open={themeOpen}
                  onOpenChange={setThemeOpen}
                  onValueChange={val => {
                    playSfx.click()
                    setTheme(val as PlayTheme)
                    setThemeInvalid(false)
                  }}
                >
                  <Select.Trigger
                    ref={themeTriggerRef}
                    id={themeTriggerId}
                    autoFocus
                    aria-required="true"
                    aria-invalid={themeInvalid && !selectedTheme ? 'true' : 'false'}
                    aria-labelledby={themeLabelId}
                    aria-describedby={themeInvalid && !selectedTheme ? themeErrorId : undefined}
                    className={cn(
                      'w-full h-[42px] rounded-xl bg-slate-900/90 border hover:border-white/30 px-3 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2',
                      themeInvalid && !selectedTheme
                        ? 'border-rose-400/90 bg-rose-950/30 ring-2 ring-rose-400/20'
                        : 'border-white/15'
                    )}
                  >
                    <Select.Value placeholder="Selecione um tema..." className="flex-1 min-w-0 block">
                      {selectedTheme ? (
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="text-base leading-none shrink-0" aria-hidden="true">
                            {selectedTheme.emoji}
                          </span>
                          <span className="text-sm font-bold text-white truncate">
                            {selectedTheme.label}
                          </span>
                        </span>
                      ) : (
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="text-base leading-none shrink-0" aria-hidden="true">
                            🎯
                          </span>
                          <span className="text-sm font-semibold text-slate-300 truncate">
                            Selecione um tema...
                          </span>
                        </span>
                      )}
                    </Select.Value>
                    <Select.Icon asChild>
                      <ChevronDown
                        size={15}
                        className={cn(
                          'text-slate-400 shrink-0 transition-transform',
                          themeOpen && 'rotate-180 text-violet-300'
                        )}
                        aria-hidden="true"
                      />
                    </Select.Icon>
                  </Select.Trigger>

                  <Select.Portal container={portalContainer ?? undefined}>
                    <Select.Content
                      position="popper"
                      sideOffset={6}
                      collisionPadding={12}
                      className="play-select-content z-[200] w-[var(--radix-select-trigger-width)] max-h-[min(280px,var(--radix-select-content-available-height))] flex flex-col overflow-hidden rounded-2xl bg-[#0b1024]/98 border border-white/20 shadow-[0_24px_60px_-10px_rgba(0,0,0,0.92)] backdrop-blur-xl text-white"
                    >
                      <Select.ScrollUpButton className="flex items-center justify-center py-1 bg-slate-950/90 text-slate-300 border-b border-white/10">
                        <ChevronUp size={14} aria-hidden="true" />
                      </Select.ScrollUpButton>

                      <Select.Viewport className="p-1.5 space-y-0.5 flex-1 overflow-y-auto">
                        {QUICK_THEMES.map(t => (
                          <Select.Item
                            key={t.id}
                            value={t.id}
                            className="group relative flex items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 min-h-[42px] cursor-pointer select-none outline-none border border-transparent transition-colors data-[highlighted]:bg-white/10 data-[state=checked]:bg-violet-500/22 data-[state=checked]:border-violet-400/50"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <span aria-hidden="true" className="text-base leading-none shrink-0">
                                {t.emoji}
                              </span>
                              <div className="min-w-0 flex-1">
                                <Select.ItemText className="text-xs font-bold text-white block truncate">
                                  {t.label}
                                </Select.ItemText>
                                <div className="text-[10px] text-slate-400 truncate">{t.desc}</div>
                              </div>
                            </div>
                            <Select.ItemIndicator className="shrink-0 text-violet-300">
                              <Check size={14} strokeWidth={3} aria-hidden="true" />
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
                  <p id={themeErrorId} className="text-[11px] font-bold text-rose-300">
                    ⚠️ Escolha um tema obrigatório para abrir a lousa.
                  </p>
                )}
              </div>

              <div className="space-y-1.5 min-w-0">
                <label htmlFor={titleInputId} className="text-xs font-bold text-slate-300 block">
                  Nome da sala <span className="text-slate-400 font-normal">(opcional)</span>
                </label>
                <input
                  id={titleInputId}
                  type="text"
                  maxLength={48}
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="Ex: Revisão 7º Ano"
                  className="w-full h-[42px] rounded-xl bg-slate-900/90 border border-white/15 px-3 text-sm font-medium text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2"
                />
              </div>
            </div>

            {/* Difficulty & Question Count */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <fieldset className="space-y-1.5 min-w-0">
                <legend className="text-xs font-bold text-slate-300 block">Dificuldade</legend>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950/80 border border-white/12">
                  {DIFFICULTY_OPTIONS.map(opt => {
                    const selected = difficulty === opt.value
                    return (
                      <label
                        key={opt.value}
                        className={cn(
                          'h-[34px] px-2 rounded-lg flex items-center justify-center text-xs font-bold whitespace-nowrap cursor-pointer transition-colors select-none',
                          selected
                            ? 'bg-violet-600 text-white shadow-sm'
                            : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
                        )}
                      >
                        <input
                          type="radio"
                          name={`${groupPrefix}-diff`}
                          value={opt.value}
                          checked={selected}
                          onChange={() => {
                            playSfx.click()
                            setDifficulty(opt.value)
                          }}
                          className="sr-only"
                        />
                        <span>{opt.label}</span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>

              <fieldset className="space-y-1.5 min-w-0">
                <legend className="text-xs font-bold text-slate-300 block">Questões</legend>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-950/80 border border-white/12">
                  {QUESTION_OPTIONS.map(opt => {
                    const selected = questionCount === opt.value
                    return (
                      <label
                        key={opt.value}
                        className={cn(
                          'h-[34px] px-2 rounded-lg flex items-center justify-center text-xs font-bold whitespace-nowrap cursor-pointer transition-colors select-none tabular-nums',
                          selected
                            ? 'bg-violet-600 text-white shadow-sm'
                            : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
                        )}
                      >
                        <input
                          type="radio"
                          name={`${groupPrefix}-qcount`}
                          value={opt.value}
                          checked={selected}
                          onChange={() => {
                            playSfx.click()
                            setQuestionCount(opt.value)
                          }}
                          className="sr-only"
                        />
                        <span>{opt.label}</span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            </div>

            {/* Timer per question */}
            <fieldset className="space-y-1.5 min-w-0">
              <legend className="text-xs font-bold text-slate-300 block">Tempo por questão</legend>
              <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-slate-950/80 border border-white/12">
                {TIMER_OPTIONS.map(opt => {
                  const selected = timePerQuestion === opt.value
                  return (
                    <label
                      key={opt.value}
                      className={cn(
                        'h-[34px] px-2 rounded-lg flex items-center justify-center text-xs font-bold whitespace-nowrap cursor-pointer transition-colors select-none tabular-nums',
                        selected
                          ? 'bg-violet-600 text-white shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
                      )}
                    >
                      <input
                        type="radio"
                        name={`${groupPrefix}-timer`}
                        value={opt.value}
                        checked={selected}
                        onChange={() => {
                          playSfx.click()
                          setTimePerQuestion(opt.value)
                        }}
                        className="sr-only"
                      />
                      <span>{opt.label}</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>

            {/* Balancear por turma (IA) */}
            <div className="rounded-2xl bg-slate-900/55 border border-white/12 px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Sparkles
                  size={16}
                  className={autoBalance ? 'text-cyan-300 shrink-0' : 'text-slate-400 shrink-0'}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div id={balanceLabelId} className="text-xs sm:text-sm font-bold text-white leading-tight">
                    Equilibrar pela turma (IA)
                  </div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                    {autoBalance
                      ? 'Calibra à menor série dos alunos que entrarem'
                      : 'Mantém nível padrão fixo (6º Ano) sem adaptar'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={autoBalance}
                aria-labelledby={balanceLabelId}
                onClick={() => {
                  playSfx.click()
                  setAutoBalance(v => !v)
                }}
                className={cn(
                  'w-10 h-5.5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2',
                  autoBalance ? 'bg-cyan-500' : 'bg-slate-700'
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'block w-4.5 h-4.5 rounded-full bg-white shadow transition-transform',
                    autoBalance ? 'translate-x-4.5' : 'translate-x-0'
                  )}
                />
              </button>
            </div>

            {/* Optional Classroom Powers */}
            <div className="rounded-2xl bg-slate-900/55 border border-white/12 overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Zap
                    size={16}
                    className={powersEnabled ? 'text-amber-300 shrink-0' : 'text-slate-400 shrink-0'}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div id={powersLabelId} className="text-xs sm:text-sm font-bold text-white leading-tight">
                      Poderes na arena
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      {effectiveAvailablePowers.length === 0
                        ? 'Nenhum poder ativo nas configurações'
                        : powersEnabled
                          ? `${allowedPowers.length} poderes ativos na turma`
                          : 'Desativado por padrão para foco na aula'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {powersEnabled && effectiveAvailablePowers.length > 0 && (
                    <button
                      type="button"
                      aria-expanded={powersExpanded}
                      onClick={() => {
                        playSfx.click()
                        setPowersExpanded(v => !v)
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/12 border border-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <span>{powersExpanded ? 'Ocultar' : 'Editar'}</span>
                      <ChevronDown
                        size={12}
                        className={cn('transition-transform', powersExpanded && 'rotate-180')}
                        aria-hidden="true"
                      />
                    </button>
                  )}

                  <button
                    type="button"
                    role="switch"
                    aria-checked={powersEnabled}
                    aria-labelledby={powersLabelId}
                    disabled={effectiveAvailablePowers.length === 0}
                    onClick={() => {
                      if (effectiveAvailablePowers.length === 0) return
                      playSfx.click()
                      if (powersEnabled) {
                        setPowersEnabled(false)
                        setAllowedPowers([])
                        setPowersExpanded(false)
                      } else {
                        setPowersEnabled(true)
                        setAllowedPowers([...effectiveAvailablePowers])
                      }
                    }}
                    className={cn(
                      'w-10 h-5.5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2',
                      powersEnabled ? 'bg-amber-500' : 'bg-slate-700'
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'block w-4.5 h-4.5 rounded-full bg-white shadow transition-transform',
                        powersEnabled ? 'translate-x-4.5' : 'translate-x-0'
                      )}
                    />
                  </button>
                </div>
              </div>

              {powersEnabled && powersExpanded && effectiveAvailablePowers.length > 0 && (
                <div className="px-4 pb-3.5 pt-2.5 border-t border-white/8 bg-slate-950/45">
                  <PowerConfigSelector
                    variant="inline"
                    powersEnabled={powersEnabled}
                    allowedPowers={allowedPowers}
                    availablePowers={effectiveAvailablePowers}
                    powerCosts={powerCosts}
                    powerEffects={powerEffects}
                    onChange={next => {
                      setPowersEnabled(next.powersEnabled)
                      setAllowedPowers(next.allowedPowers)
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="px-5 sm:px-6 py-3.5 border-t border-white/10 bg-slate-950/75 shrink-0 flex items-center justify-between gap-3">
            <span className="hidden sm:block text-xs text-slate-400 font-medium tabular-nums truncate">
              {selectedTheme ? `${selectedTheme.emoji} ${selectedTheme.label}` : '🎯 Tema não selecionado'} · {diffMeta.label} · {questionCount}q · {timePerQuestion}s
            </span>

            <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
              <button
                type="button"
                disabled={creating}
                onClick={() => dialogRef.current?.close()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/12 text-xs font-bold text-slate-200 cursor-pointer disabled:opacity-50 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={creating}
                className="flex-1 sm:flex-none sm:min-w-[185px] min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-pink-600 hover:brightness-110 text-white font-black text-sm inline-flex items-center justify-center gap-2 shadow-lg shadow-violet-950/50 cursor-pointer disabled:opacity-60 transition-all"
              >
                {creating ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    <span>Abrindo Lousa...</span>
                  </>
                ) : (
                  <>
                    <Zap size={15} className="fill-amber-300 text-amber-300" aria-hidden="true" />
                    <span>Abrir Lousa Agora</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
      <div ref={setPortalContainer} />
    </dialog>
  )
}
