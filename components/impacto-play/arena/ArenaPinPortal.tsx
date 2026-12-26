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
      className="play-card rounded-[1.75rem] p-5 sm:p-6 relative overflow-hidden border border-cyan-400/25 shadow-[0_18px_46px_-22px_rgba(34,211,238,0.45)]"
    >
      {/* Subtle ticket accent stripe */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-cyan-400 via-violet-500 to-pink-500"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-16 w-48 h-48 rounded-full bg-cyan-500/12 blur-3xl"
      />

      <form
        onSubmit={handleSubmit}
        noValidate
        className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5 pl-2"
      >
        {/* Left: Description & PIN Formats */}
        <div className="flex items-start gap-4 flex-1 min-w-0">
          <div className="w-13 h-13 rounded-2xl bg-gradient-to-br from-cyan-500/25 to-violet-600/25 border border-cyan-400/35 text-cyan-200 flex items-center justify-center shrink-0 shadow-inner">
            <Hash size={24} aria-hidden="true" />
          </div>

          <div className="min-w-0 space-y-2">
            <div>
              <label
                htmlFor={inputId}
                id="pin-portal-heading"
                className="text-base sm:text-lg font-black text-white play-display block cursor-pointer"
              >
                Teletransporte por PIN
              </label>
              <p id={helpId} className="text-xs text-slate-300 mt-0.5 leading-relaxed max-w-xl">
                Salas públicas aparecem logo abaixo para entrar com 1 clique. Use o PIN quando o professor projetar na lousa ou um colega criar uma sala privada.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/12 border border-cyan-400/30 text-[11px] font-bold text-cyan-200">
                <Tv size={12} aria-hidden="true" /> 6 dígitos: Lousa Kahoot
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-500/15 border border-violet-400/30 text-[11px] font-bold text-violet-200">
                <Lock size={12} aria-hidden="true" /> 4 dígitos: Sala Privada
              </span>
            </div>
          </div>
        </div>

        {/* Right: Spacious Numeric PIN Input + Visual Digit Slots + Submit */}
        <div className="flex flex-col gap-2 w-full lg:w-auto lg:min-w-[380px]">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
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
                className={cn(
                  'w-full min-h-[52px] rounded-2xl bg-slate-950/90 border px-4 pr-10 text-center font-mono text-lg sm:text-xl font-black tracking-[0.22em] text-white placeholder:font-sans placeholder:text-sm placeholder:font-bold placeholder:tracking-normal placeholder:text-slate-400 transition-all focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2 disabled:opacity-50',
                  hasError
                    ? 'border-rose-400 shadow-[0_0_0_2px_rgba(251,113,133,0.22)]'
                    : clean.length >= 4
                      ? 'border-cyan-400/70 shadow-[0_0_22px_-8px_rgba(34,211,238,0.6)]'
                      : 'border-white/20 hover:border-white/35'
                )}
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
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <motion.button
              type="submit"
              disabled={disabled || joining}
              whileHover={reducedMotion || disabled || joining ? undefined : { scale: 1.02 }}
              whileTap={reducedMotion || disabled || joining ? undefined : { scale: 0.98 }}
              className="min-h-[52px] px-6 py-3 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-500 to-violet-600 hover:brightness-110 text-white font-black text-sm inline-flex items-center justify-center gap-2 shadow-[0_12px_28px_-10px_rgba(6,182,212,0.75)] cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed transition-all shrink-0"
            >
              {joining ? (
                <>
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  <span>Entrando...</span>
                </>
              ) : (
                <>
                  <span>Entrar</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </>
              )}
            </motion.button>
          </div>

          {/* 6-slot visual indicator */}
          <div className="flex items-center justify-between gap-2 px-1" aria-hidden="true">
            <div className="flex items-center gap-1.5">
              {slots.map((digit, idx) => (
                <span
                  key={idx}
                  className={cn(
                    'w-6 h-1.5 rounded-full transition-all duration-150',
                    digit
                      ? idx < 4
                        ? 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.7)]'
                        : 'bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.7)]'
                      : 'bg-white/12'
                  )}
                />
              ))}
            </div>
            <span className="text-[11px] font-bold text-slate-400 tabular-nums">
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
              'text-xs font-bold min-h-[1rem] px-1 transition-colors',
              hasError ? 'text-rose-300' : 'sr-only'
            )}
          >
            {errorMsg || ''}
          </p>
        </div>
      </form>
    </section>
  )
}
