'use client'

import React, { useId, useMemo } from 'react'
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface PlayPaginationBarProps {
  currentPage: number
  totalItems: number
  pageSize: number
  onPageChange: (nextPage: number) => void
  itemLabel?: { singular: string; plural: string }
  ariaLabel?: string
  accent?: 'violet' | 'cyan' | 'amber'
  variant?: 'card' | 'docked'
  className?: string
}

type PageToken = number | 'ellipsis-left' | 'ellipsis-right'

function buildPageTokens(current: number, total: number): PageToken[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }

  const tokens: PageToken[] = [1]
  const showLeftEllipsis = current > 3
  const showRightEllipsis = current < total - 2

  if (!showLeftEllipsis) {
    tokens.push(2, 3, 4, 5, 'ellipsis-right', total)
    return tokens
  }

  if (!showRightEllipsis) {
    tokens.push('ellipsis-left', total - 4, total - 3, total - 2, total - 1, total)
    return tokens
  }

  tokens.push(
    'ellipsis-left',
    current - 1,
    current,
    current + 1,
    'ellipsis-right',
    total
  )
  return tokens
}

const ACCENT_STYLES = {
  violet: {
    activeBtn:
      'bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-600 border-violet-300/60 text-white shadow-[0_0_20px_-4px_rgba(139,92,246,0.7)]',
    progressBar: 'from-violet-400 via-fuchsia-400 to-cyan-400',
    badgeText: 'text-violet-200',
    badgeBg: 'bg-violet-500/15 border-violet-400/35',
  },
  cyan: {
    activeBtn:
      'bg-gradient-to-r from-cyan-500 via-sky-500 to-indigo-600 border-cyan-300/65 text-slate-950 font-black shadow-[0_0_20px_-4px_rgba(34,211,238,0.65)]',
    progressBar: 'from-cyan-400 via-sky-400 to-violet-400',
    badgeText: 'text-cyan-200',
    badgeBg: 'bg-cyan-500/15 border-cyan-400/35',
  },
  amber: {
    activeBtn:
      'bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 border-amber-200/70 text-slate-950 font-black shadow-[0_0_20px_-4px_rgba(251,191,36,0.65)]',
    progressBar: 'from-amber-400 via-orange-400 to-rose-400',
    badgeText: 'text-amber-200',
    badgeBg: 'bg-amber-500/15 border-amber-400/35',
  },
} as const

export const PlayPaginationBar: React.FC<PlayPaginationBarProps> = ({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  itemLabel = { singular: 'item', plural: 'itens' },
  ariaLabel = 'Paginação',
  accent = 'violet',
  variant = 'card',
  className,
}) => {
  const selectId = useId()
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize))
  const safePage = Math.min(Math.max(1, currentPage), totalPages)

  const tokens = useMemo(() => buildPageTokens(safePage, totalPages), [safePage, totalPages])

  if (totalItems <= pageSize || totalPages <= 1) {
    return null
  }

  const startItem = (safePage - 1) * pageSize + 1
  const endItem = Math.min(totalItems, safePage * pageSize)
  const progressPct = Math.round((safePage / totalPages) * 100)
  const labelWord = totalItems === 1 ? itemLabel.singular : itemLabel.plural
  const accentTheme = ACCENT_STYLES[accent]

  const goTo = (page: number) => {
    const clamped = Math.min(Math.max(1, page), totalPages)
    if (clamped === safePage) return
    playSfx.click()
    onPageChange(clamped)
  }

  const navBtnBase =
    'min-w-[36px] h-9 px-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.1] hover:border-white/25 text-slate-200 hover:text-white inline-flex items-center justify-center gap-1 text-xs font-extrabold transition-all cursor-pointer disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2'

  return (
    <nav
      aria-label={ariaLabel}
      className={cn(
        variant === 'docked'
          ? 'bg-slate-950/65 border-t border-white/10 px-4 sm:px-5 py-3.5'
          : 'play-card rounded-2xl sm:rounded-3xl px-4 sm:px-5 py-3.5 border border-white/12',
        'space-y-3',
        className
      )}
    >
      {/* Subtle Top Progress Track */}
      <div
        aria-hidden="true"
        className="h-1 w-full rounded-full bg-white/[0.06] overflow-hidden"
      >
        <div
          className={cn(
            'h-full rounded-full bg-gradient-to-r transition-all duration-300 ease-out',
            accentTheme.progressBar
          )}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Range & Page Telemetry */}
        <div className="flex items-center justify-between sm:justify-start gap-2.5 text-xs">
          <p className="text-slate-300 font-medium tabular-nums">
            Mostrando{' '}
            <span className="font-black text-white">
              {startItem}–{endItem}
            </span>{' '}
            de <span className="font-black text-white">{totalItems.toLocaleString('pt-BR')}</span>{' '}
            {labelWord}
          </p>

          <span
            className={cn(
              'px-2.5 py-0.5 rounded-full border text-[11px] font-black tabular-nums shrink-0',
              accentTheme.badgeBg,
              accentTheme.badgeText
            )}
          >
            Pág. {safePage}/{totalPages}
          </span>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-between sm:justify-end gap-1.5 flex-wrap">
          <div className="flex items-center gap-1">
            {/* First Page (desktop) */}
            {totalPages > 4 && (
              <button
                type="button"
                onClick={() => goTo(1)}
                disabled={safePage === 1}
                aria-label="Primeira página"
                className={cn(navBtnBase, 'hidden sm:inline-flex')}
              >
                <ChevronsLeft size={14} aria-hidden="true" />
              </button>
            )}

            {/* Previous */}
            <button
              type="button"
              onClick={() => goTo(safePage - 1)}
              disabled={safePage === 1}
              aria-label="Página anterior"
              className={cn(navBtnBase, 'px-2.5')}
            >
              <ChevronLeft size={14} aria-hidden="true" />
              <span className="hidden md:inline">Anterior</span>
            </button>
          </div>

          {/* Mobile Compact Page Selector / Indicator */}
          <div className="flex sm:hidden items-center gap-1.5">
            {totalPages <= 5 ? (
              tokens.map(token =>
                typeof token === 'number' ? (
                  <button
                    key={token}
                    type="button"
                    onClick={() => goTo(token)}
                    aria-label={`Página ${token}`}
                    aria-current={token === safePage ? 'page' : undefined}
                    className={cn(
                      'min-w-[36px] h-9 px-2 rounded-xl border text-xs font-extrabold tabular-nums transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2',
                      token === safePage
                        ? accentTheme.activeBtn
                        : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.1] text-slate-300'
                    )}
                  >
                    {token}
                  </button>
                ) : null
              )
            ) : (
              <div className="flex items-center gap-1.5">
                <label htmlFor={selectId} className="sr-only">
                  Ir para página
                </label>
                <select
                  id={selectId}
                  value={safePage}
                  onChange={e => goTo(Number(e.target.value))}
                  className="h-9 rounded-xl px-2.5 text-xs font-black tabular-nums cursor-pointer"
                >
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                    <option key={p} value={p}>
                      Pág. {p} de {totalPages}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Desktop Numbered Pill Strip */}
          <div className="hidden sm:flex items-center gap-1" role="group" aria-label="Páginas">
            {tokens.map(token => {
              if (token === 'ellipsis-left' || token === 'ellipsis-right') {
                return (
                  <span
                    key={token}
                    aria-hidden="true"
                    className="w-7 h-9 inline-flex items-center justify-center text-xs font-black text-slate-500 select-none"
                  >
                    •••
                  </span>
                )
              }

              const active = token === safePage
              return (
                <button
                  key={token}
                  type="button"
                  onClick={() => goTo(token)}
                  aria-label={`Página ${token}`}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'min-w-[36px] h-9 px-2.5 rounded-xl border text-xs font-extrabold tabular-nums transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2',
                    active
                      ? accentTheme.activeBtn
                      : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.1] hover:border-white/25 text-slate-300 hover:text-white'
                  )}
                >
                  {token}
                </button>
              )
            })}
          </div>

          <div className="flex items-center gap-1">
            {/* Next */}
            <button
              type="button"
              onClick={() => goTo(safePage + 1)}
              disabled={safePage === totalPages}
              aria-label="Próxima página"
              className={cn(navBtnBase, 'px-2.5')}
            >
              <span className="hidden md:inline">Próxima</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>

            {/* Last Page (desktop) */}
            {totalPages > 4 && (
              <button
                type="button"
                onClick={() => goTo(totalPages)}
                disabled={safePage === totalPages}
                aria-label="Última página"
                className={cn(navBtnBase, 'hidden sm:inline-flex')}
              >
                <ChevronsRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </nav>
  )
}
