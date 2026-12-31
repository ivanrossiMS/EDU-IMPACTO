'use client'

import React from 'react'

export const GeoSavingButtonDecor: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  return (
    <>
      <span aria-hidden="true" className="geo-guess-saving-shell">
        <span className="geo-guess-saving-border" />
        <span className="geo-guess-saving-glow" />
        <span className="geo-guess-saving-sheen" />
        <span className="geo-guess-saving-beam" />
      </span>
      <span className={`relative z-10 inline-flex items-center justify-center ${compact ? 'gap-2' : 'gap-2.5'}`}>
        <span className="geo-saving-spinner-wrap">
          <progress aria-label="Salvando palpite" className="geo-saving-progress" />
          <span aria-hidden="true" className="geo-saving-core-dot" />
        </span>
        <span className={compact ? 'tracking-[0.08em]' : 'tracking-[0.12em]'}>
          Salvando palpite
        </span>
        <span aria-hidden="true" className="geo-saving-dots">
          <span className="geo-saving-dot" />
          <span className="geo-saving-dot" />
          <span className="geo-saving-dot" />
        </span>
      </span>
    </>
  )
}

export interface GeoGuessSubmitButtonProps {
  submitting: boolean
  hasPin: boolean
  isRaceMode: boolean
  secondChanceRepositionMode: boolean
  confirmLabel?: string
  onClick: () => void
  variant: 'desktop' | 'mobile'
}

export const GeoGuessSubmitButton: React.FC<GeoGuessSubmitButtonProps> = ({
  submitting,
  hasPin,
  isRaceMode,
  secondChanceRepositionMode,
  confirmLabel,
  onClick,
  variant,
}) => {
  const isDesktop = variant === 'desktop'
  const resolvedLabel =
    confirmLabel ??
    (isRaceMode
      ? '⚡ Confirmar e Avançar'
      : secondChanceRepositionMode
        ? '🔄 Confirmar 2ª Chance'
        : 'Confirmar Palpite')
  const baseLayout = isDesktop
    ? 'w-full py-3 rounded-2xl font-black text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition shadow-2xl'
    : 'w-full min-h-[52px] py-3.5 rounded-2xl font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition'

  const stateCls = submitting
    ? secondChanceRepositionMode
      ? 'geo-guess-saving-btn cursor-wait text-amber-50 focus-visible:outline-2 focus-visible:outline-amber-300 focus-visible:outline-offset-2'
      : 'geo-guess-saving-btn cursor-wait text-emerald-50 focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2'
    : hasPin
      ? secondChanceRepositionMode
        ? isDesktop
          ? 'play-power-sheen bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 hover:brightness-110 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-200 focus-visible:outline-offset-2'
          : 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-200 focus-visible:outline-offset-2'
        : isDesktop
          ? 'play-power-sheen bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-200 focus-visible:outline-offset-2'
          : 'bg-emerald-500 text-slate-950 cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-200 focus-visible:outline-offset-2'
      : isDesktop
        ? 'bg-slate-950/85 border border-white/20 text-slate-300 backdrop-blur-md cursor-not-allowed'
        : 'bg-slate-900 border border-white/15 text-slate-400 cursor-not-allowed'

  return (
    <button
      type="button"
      disabled={!hasPin || submitting}
      aria-busy={submitting || undefined}
      data-variant={secondChanceRepositionMode ? 'second-chance' : 'default'}
      onClick={onClick}
      className={`${baseLayout} ${stateCls}`}
    >
      {submitting ? (
        <GeoSavingButtonDecor />
      ) : hasPin ? (
        isDesktop ? (
          <>
            {resolvedLabel}
            <span className="text-[10px] opacity-75 font-bold">(Espaço)</span>
          </>
        ) : (
          resolvedLabel
        )
      ) : isDesktop ? (
        'Clique no mapa para palpitar'
      ) : (
        'Toque no mapa para marcar'
      )}
    </button>
  )
}
