'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import * as Select from '@radix-ui/react-select'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Globe,
  Loader2,
  Lock,
  Sparkles,
  Swords,
  X,
  Zap,
} from 'lucide-react'
import { PowerConfigSelector } from '@/components/impacto-play/PowerConfigSelector'
import { ALL_PLAY_POWER_IDS, getDefaultEnabledPowersFromPool } from '@/lib/impacto-play/powerConfig'
import {
  PLAY_THEMES,
  type PlayDifficulty,
  type PlayPowerType,
  type PlayTheme,
} from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'
import type { PlayPowerEffectsConfig } from '@/lib/impacto-play/powerEffects'
import { DIFFICULTY_META, type ArenaCreateRoomPayload } from './types'

interface CreateArenaRoomDialogProps {
  open: boolean
  creating: boolean
  initialConfig?: Partial<ArenaCreateRoomPayload> | null
  defaultQuestionCount?: number
  defaultTimePerQuestion?: number
  allowPowers?: boolean
  availablePowers?: PlayPowerType[]
  powerCosts?: Partial<Record<PlayPowerType, number>>
  powerEffects?: Partial<PlayPowerEffectsConfig>
  onClose: () => void
  onSubmit: (payload: ArenaCreateRoomPayload) => Promise<void> | void
}

const ARENA_THEMES = PLAY_THEMES.filter(t => t.id !== 'simulados')

const MODE_OPTIONS: Array<{ value: '1v1' | '2v2'; label: string }> = [
  { value: '1v1', label: '⚔️ 1v1 Duelo' },
  { value: '2v2', label: '🛡️ 2v2 Equipes' },
]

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

interface SegmentedRadioGroupProps<T extends string | number> {
  label: string
  name: string
  value: T
  options: Array<{ value: T; label: string }>
  columnsClass: string
  onChange: (value: T) => void
}

function SegmentedRadioGroup<T extends string | number>({
  label,
  name,
  value,
  options,
  columnsClass,
  onChange,
}: SegmentedRadioGroupProps<T>) {
  return (
    <fieldset className="space-y-1.5 min-w-0">
      <legend className="text-xs font-bold text-slate-300 block">{label}</legend>
      <div
        className={cn(
          'grid gap-1 p-1 rounded-xl bg-slate-950/80 border border-white/12',
          columnsClass
        )}
      >
        {options.map(opt => {
          const selected = value === opt.value
          return (
            <label
              key={String(opt.value)}
              className={cn(
                'h-[34px] px-2 rounded-lg flex items-center justify-center text-xs font-bold whitespace-nowrap cursor-pointer transition-colors select-none tabular-nums has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-violet-400 has-[:focus-visible]:outline-offset-2',
                selected
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
              )}
            >
              <input
                type="radio"
                name={name}
                value={String(opt.value)}
                checked={selected}
                onChange={() => {
                  playSfx.click()
                  onChange(opt.value)
                }}
                className="sr-only"
              />
              <span>{opt.label}</span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

interface OptionRowSwitchProps {
  icon: React.ReactNode
  title: string
  description: string
  checked: boolean
  onToggle: () => void
  accentClass?: string
  trailingAction?: React.ReactNode
}

function OptionRowSwitch({
  icon,
  title,
  description,
  checked,
  onToggle,
  accentClass = 'bg-violet-500',
  trailingAction,
}: OptionRowSwitchProps) {
  const labelId = useId()
  const descId = useId()

  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="flex items-center gap-3 min-w-0">
        <span className="text-slate-300 shrink-0" aria-hidden="true">
          {icon}
        </span>
        <div className="min-w-0">
          <div id={labelId} className="text-xs sm:text-sm font-bold text-white leading-tight">
            {title}
          </div>
          <div id={descId} className="text-[11px] text-slate-400 leading-snug truncate mt-0.5">
            {description}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {trailingAction}
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-labelledby={labelId}
          aria-describedby={descId}
          onClick={onToggle}
          className={cn(
            'w-10 h-5.5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2',
            checked ? accentClass : 'bg-slate-700'
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'block w-4.5 h-4.5 rounded-full bg-white shadow transition-transform',
              checked ? 'translate-x-4.5' : 'translate-x-0'
            )}
          />
        </button>
      </div>
    </div>
  )
}

export const CreateArenaRoomDialog: React.FC<CreateArenaRoomDialogProps> = ({
  open,
  creating,
  initialConfig,
  defaultQuestionCount,
  defaultTimePerQuestion,
  allowPowers = true,
  availablePowers = ALL_PLAY_POWER_IDS,
  powerCosts,
  powerEffects,
  onClose,
  onSubmit,
}) => {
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

  const [mode, setMode] = useState<'1v1' | '2v2'>('1v1')
  const [title, setTitle] = useState('')
  const [theme, setTheme] = useState<PlayTheme | ''>('')
  const [difficulty, setDifficulty] = useState<PlayDifficulty>('medium')
  const [questionCount, setQuestionCount] = useState<5 | 8 | 10 | 12>(() =>
    normalizeQuestionCount(defaultQuestionCount)
  )
  const [timePerQuestion, setTimePerQuestion] = useState<15 | 20 | 30 | 45 | 60>(() =>
    normalizeTimer(defaultTimePerQuestion)
  )
  const [isPrivate, setIsPrivate] = useState(false)
  const [autoBalance, setAutoBalance] = useState(true)
  const [powersEnabled, setPowersEnabled] = useState(allowPowers)
  const [allowedPowers, setAllowedPowers] = useState<PlayPowerType[]>(() =>
    allowPowers ? getDefaultEnabledPowersFromPool(availablePowers) : []
  )

  useEffect(() => {
    if (!open) return
    setMode(initialConfig?.mode || '1v1')
    setTitle(initialConfig?.title || '')
    setTheme('')
    setThemeInvalid(false)
    setDifficulty(initialConfig?.difficulty || 'medium')
    setQuestionCount(normalizeQuestionCount(initialConfig?.questionCount ?? defaultQuestionCount))
    setTimePerQuestion(normalizeTimer(initialConfig?.timePerQuestion ?? defaultTimePerQuestion))
    setIsPrivate(Boolean(initialConfig?.isPrivate))
    setAutoBalance(initialConfig?.autoBalance ?? true)
    const nextPowersEnabled = allowPowers ? (initialConfig?.powersEnabled ?? true) : false
    setPowersEnabled(nextPowersEnabled)
    setAllowedPowers(
      nextPowersEnabled
        ? Array.isArray(initialConfig?.allowedPowers) && initialConfig.allowedPowers.length > 0
          ? initialConfig.allowedPowers.filter(p => availablePowers.includes(p))
          : getDefaultEnabledPowersFromPool(availablePowers)
        : []
    )
    setPowersExpanded(false)
  }, [open, initialConfig, defaultQuestionCount, defaultTimePerQuestion, allowPowers, availablePowers])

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

  const selectedTheme = theme ? ARENA_THEMES.find(t => t.id === theme) || null : null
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
      mode,
      title: title.trim(),
      theme,
      difficulty,
      questionCount,
      timePerQuestion,
      isPrivate,
      autoBalance,
      powersEnabled,
      allowedPowers,
    })
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="create-arena-room-title"
      onCancel={e => {
        if (creating || themeOpen) {
          e.preventDefault()
          return
        }
      }}
      onClose={() => {
        setThemeOpen(false)
        if (open) onClose()
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: creating || themeOpen ? 'none' : 'any' } as any)}
      className="play-dialog play-dialog-lg w-full"
    >
      <div className="play-card rounded-3xl w-full max-h-[90dvh] flex flex-col overflow-hidden border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.85)]">
        {/* Clean Compact Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-slate-950/50 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-400/35 flex items-center justify-center text-violet-300 shrink-0">
              <Swords size={18} aria-hidden="true" />
            </div>
            <h1 id="create-arena-room-title" className="text-base sm:text-lg font-black text-white play-display truncate">
              Criar Sala Tempo Real
            </h1>
          </div>

          <button
            type="button"
            disabled={creating}
            onClick={() => dialogRef.current?.close()}
            aria-label="Fechar criação de sala"
            className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-40 transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-violet-400"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body + Pinned Footer */}
        <form onSubmit={handleFormSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto no-scrollbar px-5 sm:px-6 py-4 sm:py-5 space-y-4">
            {/* Row 1: Theme & Optional Title */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 min-w-0">
                <label
                  htmlFor={themeTriggerId}
                  id={themeLabelId}
                  className="text-xs font-bold text-slate-300 flex items-center gap-1"
                >
                  <span>Tema das questões</span>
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
                        {ARENA_THEMES.map(t => (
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
                    ⚠️ Escolha um tema obrigatório para criar a sala.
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
                  placeholder="Ex: Desafio da Galera"
                  className="w-full h-[42px] rounded-xl bg-slate-900/90 border border-white/15 px-3 text-sm font-medium text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2"
                />
              </div>
            </div>

            {/* Row 2: Mode & Difficulty */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SegmentedRadioGroup
                label="Modo de batalha"
                name={`${groupPrefix}-mode`}
                value={mode}
                options={MODE_OPTIONS}
                columnsClass="grid-cols-2"
                onChange={setMode}
              />

              <SegmentedRadioGroup
                label="Dificuldade"
                name={`${groupPrefix}-diff`}
                value={difficulty}
                options={DIFFICULTY_OPTIONS}
                columnsClass="grid-cols-3"
                onChange={setDifficulty}
              />
            </div>

            {/* Row 3: Questions & Time */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SegmentedRadioGroup
                label="Questões"
                name={`${groupPrefix}-qcount`}
                value={questionCount}
                options={QUESTION_OPTIONS}
                columnsClass="grid-cols-4"
                onChange={setQuestionCount}
              />

              <SegmentedRadioGroup
                label="Tempo por questão"
                name={`${groupPrefix}-timer`}
                value={timePerQuestion}
                options={TIMER_OPTIONS}
                columnsClass="grid-cols-5"
                onChange={setTimePerQuestion}
              />
            </div>

            {/* Row 4: Grouped Room Options */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-slate-300 block">Opções da sala</span>
              <div className="rounded-2xl bg-slate-900/55 border border-white/12 divide-y divide-white/8 overflow-hidden">
                <OptionRowSwitch
                  icon={
                    isPrivate ? (
                      <Lock size={15} className="text-amber-300" />
                    ) : (
                      <Globe size={15} className="text-emerald-300" />
                    )
                  }
                  title="Sala privada (com PIN)"
                  description={
                    isPrivate
                      ? 'Exige código de 4 dígitos para entrar'
                      : 'Aberta no lobby para entrada direta'
                  }
                  checked={isPrivate}
                  accentClass="bg-violet-500"
                  onToggle={() => {
                    playSfx.click()
                    setIsPrivate(p => !p)
                  }}
                />

                <OptionRowSwitch
                  icon={<Sparkles size={15} className="text-cyan-300" />}
                  title="Balancear por série (IA)"
                  description={
                    autoBalance
                      ? 'Adapta à menor série presente na sala'
                      : 'Mantém o nível da série de quem criou'
                  }
                  checked={autoBalance}
                  accentClass="bg-cyan-500"
                  onToggle={() => {
                    playSfx.click()
                    setAutoBalance(b => !b)
                  }}
                />

                {allowPowers && (
                  <div>
                    <OptionRowSwitch
                      icon={<Zap size={15} className={powersEnabled ? 'text-amber-300' : 'text-slate-400'} />}
                      title="Poderes na partida"
                      description={
                        powersEnabled
                          ? `${allowedPowers.length} de ${availablePowers.length} poderes ativos`
                          : 'Modo clássico sem poderes'
                      }
                      checked={powersEnabled}
                      accentClass="bg-amber-500"
                      onToggle={() => {
                        playSfx.click()
                        if (powersEnabled) {
                          setPowersEnabled(false)
                          setAllowedPowers([])
                          setPowersExpanded(false)
                        } else {
                          setPowersEnabled(true)
                          setAllowedPowers(availablePowers)
                        }
                      }}
                      trailingAction={
                        <button
                          type="button"
                          aria-expanded={powersExpanded}
                          onClick={() => {
                            playSfx.click()
                            setPowersExpanded(v => !v)
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/12 border border-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-violet-400"
                        >
                          <span>{powersExpanded ? 'Ocultar' : powersEnabled ? 'Personalizar' : 'Selecionar'}</span>
                          <ChevronDown
                            size={12}
                            className={cn('transition-transform', powersExpanded && 'rotate-180')}
                            aria-hidden="true"
                          />
                        </button>
                      }
                    />

                    {powersExpanded && (
                      <div className="px-4 pb-3.5 pt-2.5 border-t border-white/8 bg-slate-950/45">
                        <PowerConfigSelector
                          variant="inline"
                          powersEnabled={powersEnabled}
                          allowedPowers={allowedPowers}
                          availablePowers={availablePowers}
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
                )}
              </div>
            </div>
          </div>

          {/* Pinned Footer */}
          <div className="px-5 sm:px-6 py-3.5 border-t border-white/10 bg-slate-950/75 shrink-0 flex items-center justify-between gap-3">
            <span className="hidden sm:block text-xs text-slate-400 font-medium tabular-nums truncate">
              {mode} · {diffMeta.label} · {questionCount}q · {timePerQuestion}s
              {isPrivate ? ' · PIN' : ''}
            </span>

            <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
              <button
                type="button"
                disabled={creating}
                onClick={() => dialogRef.current?.close()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/12 text-xs font-bold text-slate-200 cursor-pointer disabled:opacity-50 transition-colors focus-visible:outline-2 focus-visible:outline-violet-400"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={creating}
                className="flex-1 sm:flex-none sm:min-w-[170px] min-h-[42px] px-5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 text-white font-black text-sm inline-flex items-center justify-center gap-2 shadow-lg shadow-violet-950/50 cursor-pointer disabled:opacity-60 transition-all focus-visible:outline-2 focus-visible:outline-violet-300 focus-visible:outline-offset-2"
              >
                {creating ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    <span>Criando...</span>
                  </>
                ) : (
                  <>
                    <Zap size={15} className="fill-amber-300 text-amber-300" aria-hidden="true" />
                    <span>Criar Sala</span>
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
