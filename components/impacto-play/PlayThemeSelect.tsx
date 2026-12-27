'use client'

import React, { useId, useMemo, useState } from 'react'
import * as Select from '@radix-ui/react-select'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import { PLAY_THEMES, type PlayTheme } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

type ThemeItem = (typeof PLAY_THEMES)[number]

interface ThemeGroupDef {
  id: string
  label: string
  themeIds: PlayTheme[]
}

const THEME_GROUPS: ThemeGroupDef[] = [
  {
    id: 'destaques',
    label: 'Recomendados',
    themeIds: ['aleatorio', 'simulados'],
  },
  {
    id: 'disciplinas',
    label: 'Disciplinas',
    themeIds: ['matematica', 'portugues', 'ciencias', 'historia', 'geografia'],
  },
  {
    id: 'cultura',
    label: 'Lógica & Cultura',
    themeIds: ['logica', 'arte', 'esportes', 'series_tv', 'entretenimento'],
  },
]

const THEME_BADGE: Partial<Record<PlayTheme, string>> = {
  aleatorio: 'BNCC',
  simulados: 'Professores',
}

export interface PlayThemeSelectProps {
  value: PlayTheme
  onChange: (theme: PlayTheme) => void
  themes?: ThemeItem[]
  label?: string
  portalContainer?: HTMLElement | null
  onOpenChange?: (open: boolean) => void
  className?: string
}

/**
 * Organized, high-contrast dropdown list picker for Impacto Play themes.
 * Replaces multi-row theme card grids with a compact hero trigger and grouped list.
 */
export const PlayThemeSelect: React.FC<PlayThemeSelectProps> = ({
  value,
  onChange,
  themes = PLAY_THEMES,
  label = '1. Escolha o Tema',
  portalContainer,
  onOpenChange,
  className,
}) => {
  const [open, setOpen] = useState(false)
  const triggerId = useId()
  const labelId = useId()
  const valueId = useId()
  const descId = useId()

  const themeMap = useMemo(() => new Map(themes.map(t => [t.id, t])), [themes])
  const selectedTheme = themeMap.get(value) || themes[0]

  const groupedSections = useMemo(() => {
    const usedIds = new Set<PlayTheme>()
    const groups = THEME_GROUPS.map(grp => {
      const items = grp.themeIds
        .map(id => themeMap.get(id))
        .filter((item): item is ThemeItem => Boolean(item))
      items.forEach(item => usedIds.add(item.id))
      return { id: grp.id, label: grp.label, items }
    }).filter(grp => grp.items.length > 0)

    const remaining = themes.filter(t => !usedIds.has(t.id))
    if (remaining.length > 0) {
      groups.push({ id: 'outros', label: 'Outros', items: remaining })
    }
    return groups
  }, [themes, themeMap])

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    onOpenChange?.(nextOpen)
  }

  const renderThemeItem = (t: ThemeItem) => {
    const badge = THEME_BADGE[t.id]
    return (
      <Select.Item
        key={t.id}
        value={t.id}
        className="group relative flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 min-h-[46px] cursor-pointer select-none outline-none border border-transparent transition-colors data-[highlighted]:bg-white/10 data-[state=checked]:bg-violet-500/20 data-[state=checked]:border-violet-400/50 data-[state=checked]:data-[highlighted]:bg-violet-500/28"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span
            aria-hidden="true"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-base leading-none shrink-0 border transition-transform group-data-[highlighted]:scale-105 motion-reduce:transform-none"
            style={{
              backgroundColor: `${t.color}20`,
              borderColor: `${t.color}4d`,
            }}
          >
            {t.emoji}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <Select.ItemText className="text-xs sm:text-[13px] font-bold text-slate-100 group-data-[state=checked]:font-black group-data-[state=checked]:text-white truncate">
                {t.label}
              </Select.ItemText>
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full shrink-0 opacity-85"
                style={{ backgroundColor: t.color }}
              />
              {badge && (
                <span className="px-1.5 py-0.5 rounded-md bg-white/[0.08] border border-white/10 text-[9px] font-black uppercase tracking-wide text-violet-200 shrink-0">
                  {badge}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-400 group-data-[highlighted]:text-slate-300 truncate leading-snug">
              {t.desc}
            </div>
          </div>
        </div>

        <Select.ItemIndicator className="shrink-0 w-5 h-5 rounded-full bg-violet-500/25 border border-violet-400/60 flex items-center justify-center text-violet-200">
          <Check size={12} strokeWidth={3} aria-hidden="true" />
        </Select.ItemIndicator>
      </Select.Item>
    )
  }

  const selectedBadge = THEME_BADGE[selectedTheme.id]

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-2 mb-2">
        <label
          htmlFor={triggerId}
          id={labelId}
          className="text-xs font-black uppercase tracking-widest text-slate-200"
        >
          {label}
        </label>
        <span className="text-[11px] font-bold text-slate-400 tabular-nums">
          {themes.length} temas
        </span>
      </div>

      <Select.Root
        value={value}
        open={open}
        onOpenChange={handleOpenChange}
        onValueChange={val => {
          playSfx.click()
          onChange(val as PlayTheme)
        }}
      >
        <Select.Trigger
          id={triggerId}
          aria-labelledby={`${labelId} ${valueId}`}
          aria-describedby={descId}
          className="group w-full min-h-[60px] rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2"
          style={{
            borderColor: open ? selectedTheme.color : `${selectedTheme.color}55`,
            background: `linear-gradient(135deg, ${selectedTheme.color}1c 0%, rgba(15, 23, 42, 0.94) 68%)`,
            boxShadow: open
              ? `0 0 0 2px ${selectedTheme.color}30, 0 12px 26px -12px ${selectedTheme.color}55`
              : 'inset 0 1px 0 rgba(255, 255, 255, 0.06)',
          }}
        >
          <Select.Value className="flex-1 min-w-0 block">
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
                <span className="flex items-center gap-2 min-w-0">
                  <span id={valueId} className="text-sm font-black text-white truncate">
                    {selectedTheme.label}
                  </span>
                  {selectedBadge && (
                    <span
                      aria-hidden="true"
                      className="px-1.5 py-0.5 rounded-md bg-violet-500/20 border border-violet-400/35 text-[9px] font-black uppercase tracking-wide text-violet-200 shrink-0"
                    >
                      {selectedBadge}
                    </span>
                  )}
                </span>
                <span
                  id={descId}
                  className="text-[11px] font-medium text-slate-300 truncate mt-0.5 block"
                >
                  {selectedTheme.desc}
                </span>
              </span>
            </span>
          </Select.Value>

          <Select.Icon asChild>
            <span aria-hidden="true" className="flex items-center gap-1.5 shrink-0 pl-1">
              <span className="hidden sm:inline text-[11px] font-bold text-slate-300/85 group-hover:text-white transition-colors">
                Alterar
              </span>
              <span className="w-7 h-7 rounded-lg bg-white/[0.06] border border-white/12 flex items-center justify-center text-slate-200 group-hover:text-white group-hover:border-white/25 transition-colors">
                <ChevronDown
                  size={15}
                  className={cn(
                    'transition-transform duration-200 motion-reduce:transition-none',
                    open && 'rotate-180 text-violet-300'
                  )}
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
            className="play-select-content z-[180] w-[var(--radix-select-trigger-width)] max-h-[min(360px,var(--radix-select-content-available-height))] flex flex-col overflow-hidden rounded-2xl bg-[#0b1024]/98 border border-white/18 shadow-[0_24px_60px_-10px_rgba(0,0,0,0.92)] backdrop-blur-xl text-white"
          >
            <Select.ScrollUpButton className="flex items-center justify-center py-1 bg-slate-950/90 text-slate-300 border-b border-white/10">
              <ChevronUp size={14} aria-hidden="true" />
            </Select.ScrollUpButton>

            <Select.Viewport className="p-1.5 space-y-1 flex-1 overflow-y-auto">
              {groupedSections.map((grp, idx) => (
                <Select.Group key={grp.id} className={idx === 0 ? '' : 'pt-1'}>
                  {idx > 0 && <Select.Separator className="h-px bg-white/10 mx-1.5 mb-1.5" />}
                  <Select.Label className="px-2.5 py-1 flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-wider text-violet-300 select-none">
                    <span>{grp.label}</span>
                    <span className="px-1.5 py-0.5 rounded-md bg-white/[0.07] text-[10px] font-bold text-slate-300 tabular-nums">
                      {grp.items.length}
                    </span>
                  </Select.Label>
                  <div className="space-y-0.5">{grp.items.map(renderThemeItem)}</div>
                </Select.Group>
              ))}
            </Select.Viewport>

            <Select.ScrollDownButton className="flex items-center justify-center py-1 bg-slate-950/90 text-slate-300 border-t border-white/10">
              <ChevronDown size={14} aria-hidden="true" />
            </Select.ScrollDownButton>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
    </div>
  )
}
