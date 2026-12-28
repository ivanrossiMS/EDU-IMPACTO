'use client'

import React, { useId, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Hash, Loader2, Lock, Tv, X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface ArenaPinPortalProps {
  pin: string
  onPinChange: (nextPin: string) => void
  joining: boolean
  disabled?: boolean
  onSubmitPin: (cleanPin: string) => Promise<void> | void
}

export const ArenaPinPortal: React.FC<ArenaPinPortalProps> = ({
  pin,
  onPinChange,
  joining,
  disabled = false,
  onSubmitPin,
}) => {
  const reducedMotion = useReducedMotion()
  const inputId = useId()
  const helpId = useId()
  const errorId = useId()
  const inputRef = useRef<HTMLInputElement | null>(null)

  const [touched, setTouched] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const clean = pin.replace(/\D/g, '').slice(0, 6)
  const slots = Array.from({ length: 6 }, (_, i) => clean[i] || '')

  const validatePin = (value: string): string | null => {
    if (!value) return 'Digite o código PIN de 4 ou 6 dígitos para entrar.'
    if (value.length < 4) return 'O código PIN precisa ter 4 ou 6 dígitos.'
    return null
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value.replace(/\D/g, '').slice(0, 6)
    onPinChange(next)
    if (errorMsg) {
      const check = validatePin(next)
      if (!check) setErrorMsg(null)
    }
  }

  const handleBlur = () => {
    if (!touched && clean.length === 0) return
    setTouched(true)
    if (clean.length > 0 && clean.length < 4) {
      setErrorMsg('Código incompleto — digite 4 dígitos (sala privada) ou 6 dígitos (lousa).')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (disabled || joining) return
    setTouched(true)
    const err = validatePin(clean)
    if (err) {
      setErrorMsg(err)
      inputRef.current?.focus()
      return
    }
    setErrorMsg(null)
    await onSubmitPin(clean)
  }

  const hasError = Boolean(errorMsg)

  return (
    <section
      aria-labelledby="pin-portal-heading"
      className="play-card rounded-2xl sm:rounded-[1.75rem] p-3.5 sm:p-6 relative overflow-hidden border border-cyan-400/25 shadow-[0_14px_36px_-20px_rgba(34,211,238,0.45)]"
    >
      {/* Subtle ticket accent stripe */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-1 sm:w-1.5 bg-gradient-to-b from-cyan-400 via-violet-500 to-pink-500"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-16 w-40 h-40 sm:w-48 sm:h-48 rounded-full bg-cyan-500/12 blur-3xl"
      />

      <form
        onSubmit={handleSubmit}
        noValidate
        className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-5 pl-2 sm:pl-2.5"
      >
        {/* Left: Compact Header & PIN Formats */}
        <div className="flex items-center sm:items-start gap-3 sm:gap-4 flex-1 min-w-0">
          <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-gradient-to-br from-cyan-500/25 to-violet-600/25 border border-cyan-400/35 text-cyan-200 flex items-center justify-center shrink-0 shadow-inner">
            <Hash size={18} className="sm:hidden" aria-hidden="true" />
            <Hash size={22} className="hidden sm:block" aria-hidden="true" />
          </div>

          <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-2">
            <div>
              <label
                htmlFor={inputId}
                id="pin-portal-heading"
                className="text-[15px] sm:text-lg font-black text-white play-display block cursor-pointer leading-tight [text-wrap:balance]"
              >
                Teletransporte por PIN
              </label>

              {/* Mobile: ultra-clean 1-line format legend */}
              <p className="flex sm:hidden flex-wrap items-center gap-x-1 gap-y-0.5 mt-0.5 text-[11px] text-slate-300 leading-snug">
                <span className="inline-flex items-center gap-1 font-bold text-cyan-300">
                  <Tv size={11} aria-hidden="true" /> 6 dígitos
                </span>
                <span>da lousa ou</span>
                <span className="inline-flex items-center gap-1 font-bold text-violet-300">
                  <Lock size={11} aria-hidden="true" /> 4 dígitos
                </span>
                <span>de um colega.</span>
              </p>

              {/* Tablet/Desktop: full context */}
              <p
                id={helpId}
                className="hidden sm:block text-xs text-slate-300 mt-0.5 leading-relaxed max-w-xl [text-wrap:pretty]"
              >
                Salas públicas aparecem logo abaixo para entrar com 1 clique. Use o PIN quando o professor projetar na lousa ou um colega criar uma sala privada.
              </p>
            </div>

            <div className="hidden sm:flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/12 border border-cyan-400/30 text-[11px] font-bold text-cyan-200">
                <Tv size={12} aria-hidden="true" /> 6 dígitos: Lousa Kahoot
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-500/15 border border-violet-400/30 text-[11px] font-bold text-violet-200">
                <Lock size={12} aria-hidden="true" /> 4 dígitos: Sala Privada
              </span>
            </div>
          </div>
        </div>

        {/* Right: Unified Modern PIN Dock + Visual Digit Slots */}
        <div className="flex flex-col gap-1.5 w-full lg:w-auto lg:min-w-[380px]">
          <div
            className={cn(
              'flex items-center gap-1.5 p-1 sm:p-1.5 rounded-2xl bg-slate-950/90 border transition-all focus-within:ring-2 focus-within:ring-cyan-400/25',
              hasError
                ? 'border-rose-400 shadow-[0_0_0_2px_rgba(251,113,133,0.2)]'
                : clean.length >= 4
                  ? 'border-cyan-400/70 shadow-[0_0_22px_-8px_rgba(34,211,238,0.55)]'
                  : 'border-white/15 hover:border-white/30 focus-within:border-cyan-400/70'
            )}
          >
            <div className="relative flex-1 min-w-0">
              <input
                ref={inputRef}
                id={inputId}
                name="room_pin"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="go"
                maxLength={6}
                disabled={disabled || joining}
                value={clean}
                onChange={handleChange}
                onBlur={handleBlur}
                aria-invalid={hasError ? 'true' : undefined}
                aria-describedby={hasError ? `${helpId} ${errorId}` : helpId}
                placeholder="Digite o PIN"
                className="w-full min-h-[44px] sm:min-h-[46px] bg-transparent pl-3 pr-9 text-center font-mono text-base sm:text-xl font-black tracking-[0.2em] text-white placeholder:font-sans placeholder:text-xs sm:placeholder:text-sm placeholder:font-bold placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none disabled:opacity-50"
              />

              {clean.length > 0 && !joining && (
                <button
                  type="button"
                  onClick={() => {
                    onPinChange('')
                    setErrorMsg(null)
                    inputRef.current?.focus()
                  }}
                  aria-label="Limpar código PIN"
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>

            <motion.button
              type="submit"
              disabled={disabled || joining}
              whileHover={reducedMotion || disabled || joining ? undefined : { scale: 1.02 }}
              whileTap={reducedMotion || disabled || joining ? undefined : { scale: 0.97 }}
              className="min-h-[44px] sm:min-h-[46px] px-4 sm:px-5 rounded-xl bg-gradient-to-r from-cyan-500 via-indigo-500 to-violet-600 hover:brightness-110 text-white font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-[0_8px_20px_-8px_rgba(6,182,212,0.8)] cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed transition-all shrink-0"
            >
              {joining ? (
                <>
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">Entrando...</span>
                </>
              ) : (
                <>
                  <span>Entrar</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </>
              )}
            </motion.button>
          </div>

          {/* 6-slot visual indicator */}
          <div className="flex items-center justify-between gap-2 px-1" aria-hidden="true">
            <div className="flex items-center gap-1 sm:gap-1.5">
              {slots.map((digit, idx) => (
                <span
                  key={idx}
                  className={cn(
                    'w-4 sm:w-6 h-1 sm:h-1.5 rounded-full transition-all duration-150',
                    digit
                      ? idx < 4
                        ? 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.7)]'
                        : 'bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.7)]'
                      : 'bg-white/12'
                  )}
                />
              ))}
            </div>
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 tabular-nums">
              {clean.length === 0
                ? '4 ou 6 dígitos'
                : clean.length === 4
                  ? '✓ Pronto (Privada)'
                  : clean.length === 6
                    ? '✓ Pronto (Lousa)'
                    : `${clean.length}/6 dígitos`}
            </span>
          </div>

          {/* Accessible Validation / Status Message */}
          <p
            id={errorId}
            role="status"
            aria-live="polite"
            className={cn(
              'text-xs font-bold px-1 transition-colors',
              hasError ? 'text-rose-300 mt-0.5' : 'sr-only'
            )}
          >
            {errorMsg || ''}
          </p>
        </div>
      </form>
    </section>
  )
}
