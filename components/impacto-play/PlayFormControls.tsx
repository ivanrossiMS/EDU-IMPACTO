'use client'

import React, { useId, useMemo, useState } from 'react'
import * as Select from '@radix-ui/react-select'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

const EMPTY_VALUE_SENTINEL = '__play_select_empty__'

export interface PlaySelectOption<T extends string = string> {
  value: T
  label: string
  emoji?: string
  color?: string
  description?: string
  badge?: string
  triggerBadge?: string
  group?: string
}

export interface PlaySelectProps<T extends string = string> {
  id?: string
  ariaLabel?: string
  ariaLabelledBy?: string
  value: T | ''
  onValueChange: (value: T) => void
  options: PlaySelectOption<T>[]
  placeholder?: string
  size?: 'xs' | 'sm' | 'md'
  icon?: React.ReactNode
  className?: string
  contentClassName?: string
  disabled?: boolean
  invalid?: boolean
  autoFocus?: boolean
  portalContainer?: HTMLElement | null
  onOpenChange?: (open: boolean) => void
}

const TRIGGER_SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'h-8 px-2.5 rounded-lg text-xs',
  sm: 'h-10 px-3 rounded-xl text-xs',
  md: 'h-11 px-3.5 rounded-xl text-sm',
}

/**
 * Accessible custom select built on Radix Select matching Impacto Play's dark glass UI.
 * Handles empty-string option values transparently via an internal sentinel.
 */
export function PlaySelect<T extends string = string>({
  id,
  ariaLabel,
  ariaLabelledBy,
  value,
  onValueChange,
  options,
  placeholder = 'Selecionar...',
  size = 'md',
  icon,
  className,
  contentClassName,
  disabled = false,
  invalid = false,
  autoFocus = false,
  portalContainer,
  onOpenChange,
}: PlaySelectProps<T>) {
  const [open, setOpen] = useState(false)
  const fallbackId = useId()
  const triggerId = id || fallbackId

  const encode = (v: string) => (v === '' ? EMPTY_VALUE_SENTINEL : v)
  const decode = (v: string) => (v === EMPTY_VALUE_SENTINEL ? '' : v) as T

  const selected = options.find(opt => opt.value === value)
  const hasEmptyOption = options.some(opt => opt.value === '')
  const rootValue = value === '' && !hasEmptyOption ? undefined : encode(value)
  const isCompact = size === 'xs'

  const groupedSections = useMemo(() => {
    if (!options.some(opt => Boolean(opt.group))) return null
    const ungrouped: PlaySelectOption<T>[] = []
    const groupOrder: string[] = []
    const groupsMap = new Map<string, PlaySelectOption<T>[]>()

    for (const opt of options) {
      if (!opt.group) {
        ungrouped.push(opt)
      } else {
        const bucket = groupsMap.get(opt.group)
        if (bucket) bucket.push(opt)
        else {
          groupOrder.push(opt.group)
          groupsMap.set(opt.group, [opt])
        }
      }
    }

    return {
      ungrouped,
      groups: groupOrder.map(label => ({ label, items: groupsMap.get(label)! })),
    }
  }, [options])

  const renderOptionItem = (opt: PlaySelectOption<T>) => (
    <Select.Item
      key={encode(opt.value)}
      value={encode(opt.value)}
      className="group relative flex items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 min-h-[38px] cursor-pointer select-none outline-none border border-transparent transition-colors data-[highlighted]:bg-white/10 data-[state=checked]:bg-violet-500/20 data-[state=checked]:border-violet-400/45 data-[state=checked]:data-[highlighted]:bg-violet-500/28"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {opt.emoji ? (
          <span aria-hidden="true" className="text-base leading-none shrink-0">
            {opt.emoji}
          </span>
        ) : opt.color ? (
          <span
            aria-hidden="true"
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: opt.color }}
          />
        ) : null}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <Select.ItemText className="text-xs sm:text-[13px] font-semibold text-slate-100 group-data-[state=checked]:font-bold group-data-[state=checked]:text-white truncate">
              {opt.label}
            </Select.ItemText>
            {opt.color && opt.emoji && (
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full shrink-0 opacity-85"
                style={{ backgroundColor: opt.color }}
              />
            )}
            {opt.badge && (
              <span className="px-1.5 py-0.5 rounded-md bg-white/8 text-[10px] font-bold text-slate-300 shrink-0 tabular-nums">
                {opt.badge}
              </span>
            )}
          </div>
          {opt.description && (
            <div className="text-[11px] text-slate-400 group-data-[highlighted]:text-slate-300 truncate">
              {opt.description}
            </div>
          )}
        </div>
      </div>

      <Select.ItemIndicator className="shrink-0 text-violet-300">
        <Check size={14} strokeWidth={3} aria-hidden="true" />
      </Select.ItemIndicator>
    </Select.Item>
  )

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    onOpenChange?.(nextOpen)
  }

  return (
    <Select.Root
      value={rootValue}
      open={open}
      onOpenChange={handleOpenChange}
      disabled={disabled}
      onValueChange={val => {
        if (val === '' && !hasEmptyOption) return
        playSfx.click()
        onValueChange(decode(val))
      }}
    >
      <Select.Trigger
        id={triggerId}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-invalid={invalid ? 'true' : undefined}
        className={cn(
          'group w-full min-w-0 bg-slate-900/90 border hover:border-white/30 text-white font-semibold flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2 data-[state=open]:border-violet-400/75 data-[state=open]:ring-2 data-[state=open]:ring-violet-400/20',
          invalid ? 'border-rose-400/90 ring-2 ring-rose-400/20' : 'border-white/15',
          TRIGGER_SIZE_CLASSES[size],
          className
        )}
      >
        <Select.Value placeholder={placeholder} className="flex-1 min-w-0 block">
          {selected ? (
            <span className="flex items-center gap-2 min-w-0">
              {selected.emoji ? (
                <span aria-hidden="true" className={cn('shrink-0 leading-none', isCompact ? 'text-xs' : 'text-sm')}>
                  {selected.emoji}
                </span>
              ) : selected.color ? (
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: selected.color }}
                />
              ) : icon ? (
                <span aria-hidden="true" className="text-slate-400 shrink-0 flex items-center">
                  {icon}
                </span>
              ) : null}
              <span className="truncate font-semibold text-slate-100">{selected.label}</span>
              {(selected.triggerBadge || selected.badge) && (
                <span className="px-1.5 py-0.5 rounded-md bg-white/8 text-[10px] font-bold text-slate-300 shrink-0 tabular-nums">
                  {selected.triggerBadge || selected.badge}
                </span>
              )}
            </span>
          ) : (
            <span className="text-slate-400 truncate">{placeholder}</span>
          )}
        </Select.Value>

        <Select.Icon asChild>
          <ChevronDown
            size={isCompact ? 13 : 15}
            aria-hidden="true"
            className={cn(
              'text-slate-400 group-hover:text-slate-200 shrink-0 transition-transform duration-150 motion-reduce:transition-none',
              open && 'rotate-180 text-violet-300'
            )}
          />
        </Select.Icon>
      </Select.Trigger>

      <Select.Portal container={portalContainer ?? undefined}>
        <Select.Content
          position="popper"
          sideOffset={6}
          collisionPadding={12}
          className={cn(
            'play-select-content z-[180] min-w-[var(--radix-select-trigger-width)] max-w-[min(92vw,440px)] max-h-[min(360px,var(--radix-select-content-available-height))] flex flex-col overflow-hidden rounded-2xl bg-[#0b1024]/98 border border-white/18 shadow-[0_24px_60px_-10px_rgba(0,0,0,0.92)] backdrop-blur-xl text-white',
            contentClassName
          )}
        >
          <Select.ScrollUpButton className="flex items-center justify-center py-1 bg-slate-950/90 text-slate-300 border-b border-white/10">
            <ChevronUp size={14} aria-hidden="true" />
          </Select.ScrollUpButton>

          <Select.Viewport className="p-1.5 space-y-0.5 flex-1 overflow-y-auto">
            {groupedSections ? (
              <>
                {groupedSections.ungrouped.map(renderOptionItem)}
                {groupedSections.groups.map((grp, idx) => (
                  <Select.Group
                    key={`group-${grp.label}`}
                    className={idx === 0 && groupedSections.ungrouped.length === 0 ? '' : 'pt-1.5'}
                  >
                    {(idx > 0 || groupedSections.ungrouped.length > 0) && (
                      <Select.Separator className="h-px bg-white/10 mx-1.5 mb-1.5" />
                    )}
                    <Select.Label className="px-2.5 py-1 flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-wider text-violet-300 select-none">
                      <span>{grp.label}</span>
                      <span className="px-1.5 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-bold text-slate-300 tabular-nums">
                        {grp.items.length}
                      </span>
                    </Select.Label>
                    <div className="space-y-0.5">{grp.items.map(renderOptionItem)}</div>
                  </Select.Group>
                ))}
              </>
            ) : (
              options.map(renderOptionItem)
            )}
          </Select.Viewport>

          <Select.ScrollDownButton className="flex items-center justify-center py-1 bg-slate-950/90 text-slate-300 border-t border-white/10">
            <ChevronDown size={14} aria-hidden="true" />
          </Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  )
}

export interface PlaySegmentedOption<T extends string | number = string> {
  value: T
  label: string
  emoji?: string
  dotColor?: string
}

export interface PlaySegmentedControlProps<T extends string | number = string> {
  label?: string
  ariaLabel?: string
  name?: string
  value: T
  onChange: (value: T) => void
  options: PlaySegmentedOption<T>[]
  size?: 'sm' | 'md'
  className?: string
}

/**
 * Clean single-click radio pill group for small fixed option sets (difficulty, question count, timer).
 */
export function PlaySegmentedControl<T extends string | number = string>({
  label,
  ariaLabel,
  name,
  value,
  onChange,
  options,
  size = 'md',
  className,
}: PlaySegmentedControlProps<T>) {
  const autoName = useId()
  const groupName = name || autoName

  return (
    <fieldset className={cn('min-w-0', className)}>
      {label ? (
        <legend className="text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-1.5 block">
          {label}
        </legend>
      ) : ariaLabel ? (
        <legend className="sr-only">{ariaLabel}</legend>
      ) : null}

      <div
        className={cn(
          'flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-white/15',
          size === 'sm' ? 'h-10' : 'h-11'
        )}
      >
        {options.map(opt => {
          const selected = value === opt.value
          return (
            <label
              key={String(opt.value)}
              className={cn(
                'flex-1 h-full px-2 rounded-lg flex items-center justify-center gap-1.5 text-xs font-bold whitespace-nowrap cursor-pointer transition-all select-none tabular-nums has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-violet-400 has-[:focus-visible]:outline-offset-1',
                selected
                  ? 'bg-violet-600 text-white shadow-[0_2px_10px_rgba(124,58,237,0.4)]'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
              )}
            >
              <input
                type="radio"
                name={groupName}
                value={String(opt.value)}
                checked={selected}
                onChange={() => {
                  playSfx.click()
                  onChange(opt.value)
                }}
                className="sr-only"
              />
              {opt.dotColor && (
                <span
                  aria-hidden="true"
                  className={cn(
                    'w-1.5 h-1.5 rounded-full shrink-0 transition-transform',
                    selected && 'scale-125'
                  )}
                  style={{ backgroundColor: opt.dotColor }}
                />
              )}
              {opt.emoji && (
                <span aria-hidden="true" className="text-xs leading-none">
                  {opt.emoji}
                </span>
              )}
              <span>{opt.label}</span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
