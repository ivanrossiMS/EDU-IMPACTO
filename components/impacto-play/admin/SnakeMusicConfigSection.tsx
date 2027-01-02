'use client'

import React, { useEffect, useState } from 'react'
import { Check, Music, Play, Shuffle, Square, VolumeX } from 'lucide-react'
import {
  CONCRETE_SNAKE_MUSIC_TRACK_IDS,
  SNAKE_MUSIC_TRACK_OPTIONS,
  normalizeSnakeMusicTrackId,
  type SnakeConcreteMusicTrackId,
  type SnakeMusicTrackId,
} from '@/lib/impacto-play/snake/types'
import {
  previewSnakeMusicTrack,
  stopSnakeMusicPreview,
  type SnakeMusicIntensity,
} from '@/lib/impacto-play/snake/musicEngine'
import { stopGeoMusicPreview } from '@/lib/impacto-play/geoguess/soundEngine'
import type { ImpactoPlayConfig } from '@/lib/impacto-play/playConfig'
import { cn } from '@/lib/utils'

interface SnakeMusicConfigSectionProps {
  config: ImpactoPlayConfig
  onChange: (updater: (prev: ImpactoPlayConfig) => ImpactoPlayConfig) => void
}

const PREVIEW_INTENSITIES: Array<{
  id: SnakeMusicIntensity
  label: string
  activeClass: string
}> = [
  {
    id: 'normal',
    label: 'Ritmo Normal',
    activeClass: 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/40',
  },
  {
    id: 'boss',
    label: 'Poder & Chefão',
    activeClass: 'bg-violet-500/25 text-violet-100 border border-violet-400/40',
  },
  {
    id: 'final_rush',
    label: 'Reta Final 30s',
    activeClass: 'bg-amber-500/25 text-amber-100 border border-amber-400/40',
  },
]

export const SnakeMusicConfigSection: React.FC<SnakeMusicConfigSectionProps> = ({
  config,
  onChange,
}) => {
  const [previewingId, setPreviewingId] = useState<SnakeConcreteMusicTrackId | null>(null)
  const [previewIntensity, setPreviewIntensity] = useState<SnakeMusicIntensity>('normal')
  const [previewingRandom, setPreviewingRandom] = useState(false)

  useEffect(() => {
    return () => {
      stopSnakeMusicPreview()
    }
  }, [])

  const musicEnabled = config.rules.snakeMusicEnabled !== false
  const activeTrackId: SnakeMusicTrackId = normalizeSnakeMusicTrackId(
    config.rules.snakeMusicTrack
  )
  const activeOption =
    SNAKE_MUSIC_TRACK_OPTIONS.find(o => o.id === activeTrackId) || SNAKE_MUSIC_TRACK_OPTIONS[0]

  const toggleMusicEnabled = () => {
    const nextEnabled = !musicEnabled
    onChange(prev => ({
      ...prev,
      rules: {
        ...prev.rules,
        snakeMusicEnabled: nextEnabled,
      },
    }))
    if (!nextEnabled) {
      stopSnakeMusicPreview()
      setPreviewingId(null)
      setPreviewingRandom(false)
    }
  }

  const selectTrack = (trackId: SnakeMusicTrackId) => {
    onChange(prev => ({
      ...prev,
      rules: {
        ...prev.rules,
        snakeMusicTrack: trackId,
      },
    }))
  }

  const handleTogglePreview = (trackId: SnakeConcreteMusicTrackId) => {
    if (previewingId === trackId && !previewingRandom) {
      stopSnakeMusicPreview()
      setPreviewingId(null)
      return
    }
    stopGeoMusicPreview()
    setPreviewingRandom(false)
    setPreviewingId(trackId)
    previewSnakeMusicTrack(trackId, previewIntensity)
  }

  const handleTestRandomPreview = () => {
    if (previewingRandom && previewingId) {
      stopSnakeMusicPreview()
      setPreviewingId(null)
      setPreviewingRandom(false)
      return
    }
    stopGeoMusicPreview()
    const pool =
      CONCRETE_SNAKE_MUSIC_TRACK_IDS.length > 1 && previewingId
        ? CONCRETE_SNAKE_MUSIC_TRACK_IDS.filter(id => id !== previewingId)
        : CONCRETE_SNAKE_MUSIC_TRACK_IDS
    const picked = pool[Math.floor(Math.random() * pool.length)] || 'neon_bounce'
    setPreviewingRandom(true)
    setPreviewingId(picked)
    previewSnakeMusicTrack(picked, previewIntensity)
  }

  const handleChangePreviewIntensity = (nextIntensity: SnakeMusicIntensity) => {
    setPreviewIntensity(nextIntensity)
    if (previewingId) {
      stopGeoMusicPreview()
      previewSnakeMusicTrack(previewingId, nextIntensity)
    }
  }

  return (
    <div id="snake-music-config" className="space-y-3 pt-3 border-t border-white/10 scroll-mt-24">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="text-xs sm:text-sm font-black text-white flex items-center gap-1.5">
            <Music size={15} className="text-emerald-300 shrink-0" />
            <span>Trilha Sonora Dinâmica — IMPACTO - Snake</span>
          </h3>
          <p className="text-[11px] text-slate-400 max-w-2xl leading-snug">
            Música adaptativa gerada em tempo real que acelera e evolui com poderes, Chefão e reta final de 30s. Cada aluno também pode silenciar apenas a música pelo ícone no HUD da partida.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Primary Enable/Disable Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={musicEnabled}
            onClick={toggleMusicEnabled}
            className={cn(
              'inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-[11px] font-black transition cursor-pointer',
              musicEnabled
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100 hover:bg-emerald-500/30'
                : 'bg-slate-900/90 border-white/15 text-slate-300 hover:bg-slate-800'
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'relative inline-flex h-4 w-7 items-center rounded-full transition-colors',
                musicEnabled ? 'bg-emerald-400' : 'bg-slate-600'
              )}
            >
              <span
                className={cn(
                  'inline-block h-3 w-3 transform rounded-full bg-slate-950 transition-transform',
                  musicEnabled ? 'translate-x-3.5' : 'translate-x-0.5'
                )}
              />
            </span>
            <span>{musicEnabled ? 'Música Ativada' : 'Música Desativada'}</span>
          </button>

          <span
            className={cn(
              'px-2.5 py-1 rounded-full border text-[10px] font-black inline-flex items-center gap-1',
              musicEnabled
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                : 'bg-white/5 border-white/10 text-slate-400'
            )}
          >
            {musicEnabled ? (
              <>
                <span aria-hidden="true">{activeOption.emoji}</span>
                <span>Ativa: {activeOption.label}</span>
              </>
            ) : (
              <>
                <VolumeX size={11} />
                <span>Desativada (Só Efeitos)</span>
              </>
            )}
          </span>
        </div>
      </div>

      {/* Preview Intensity Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Intensidade da prévia musical do Snake"
          className="inline-flex flex-wrap items-center rounded-xl bg-slate-950/80 border border-white/10 p-0.5 text-[10px] font-black gap-0.5"
        >
          {PREVIEW_INTENSITIES.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleChangePreviewIntensity(item.id)}
              aria-pressed={previewIntensity === item.id}
              className={cn(
                'px-2.5 py-1 rounded-lg transition cursor-pointer',
                previewIntensity === item.id
                  ? item.activeClass
                  : 'text-slate-400 hover:text-slate-200'
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {!musicEnabled && (
          <p className="text-[11px] font-bold text-amber-200/90">
            Ative a música acima para aplicar aos alunos — você ainda pode pré-ouvir e deixar uma trilha selecionada.
          </p>
        )}
      </div>

      {/* 7 Track Options Grid */}
      <div
        className={cn(
          'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs transition-opacity',
          !musicEnabled && 'opacity-70'
        )}
      >
        {SNAKE_MUSIC_TRACK_OPTIONS.map(opt => {
          const active = activeTrackId === opt.id
          const isThisPreviewing =
            opt.previewable && previewingId === opt.id && !previewingRandom
          const isRandomPreviewingHere =
            opt.id === 'aleatorio' && previewingRandom && Boolean(previewingId)
          const randomPickedOption = isRandomPreviewingHere
            ? SNAKE_MUSIC_TRACK_OPTIONS.find(o => o.id === previewingId)
            : null

          return (
            <div
              key={opt.id}
              className={cn(
                'rounded-2xl border transition flex flex-col justify-between overflow-hidden',
                active
                  ? musicEnabled
                    ? 'border-emerald-400 bg-emerald-500/15 shadow-[0_0_24px_rgba(52,211,153,0.14)]'
                    : 'border-cyan-400/50 bg-cyan-500/10'
                  : 'border-white/10 bg-slate-950/75 hover:border-white/25 hover:bg-slate-900/70'
              )}
            >
              <button
                type="button"
                onClick={() => selectTrack(opt.id)}
                aria-pressed={active}
                className="text-left p-3 flex flex-col gap-1.5 flex-1 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/80"
              >
                <div className="flex items-start justify-between gap-2 w-full">
                  <span
                    className={cn(
                      'font-black leading-tight flex items-center gap-1.5',
                      active ? (musicEnabled ? 'text-emerald-100' : 'text-cyan-100') : 'text-white'
                    )}
                  >
                    <span aria-hidden="true">{opt.emoji}</span>
                    <span>{opt.label}</span>
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {opt.recommended ? (
                      <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[9px] font-black uppercase tracking-wider">
                        Padrão
                      </span>
                    ) : null}
                    {active ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          'w-4 h-4 rounded-full text-slate-950 flex items-center justify-center',
                          musicEnabled ? 'bg-emerald-400' : 'bg-cyan-400/80'
                        )}
                      >
                        <Check size={11} strokeWidth={3} />
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded-md bg-white/10 text-[10px] font-bold text-slate-200">
                    {opt.style}
                  </span>
                  <span className="text-[10px] font-bold text-emerald-300">{opt.bpmLabel}</span>
                  <span className="text-[10px] font-semibold text-slate-400">• {opt.mood}</span>
                </div>

                <p className="text-[11px] text-slate-300 leading-snug">{opt.description}</p>
              </button>

              <div className="px-3 pb-2.5 pt-1 border-t border-white/5 flex items-center justify-between gap-2">
                {opt.previewable ? (
                  <button
                    type="button"
                    onClick={() => handleTogglePreview(opt.id as SnakeConcreteMusicTrackId)}
                    className={cn(
                      'w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black transition cursor-pointer',
                      isThisPreviewing
                        ? 'bg-amber-500/25 border border-amber-400/50 text-amber-100 hover:bg-amber-500/35'
                        : 'bg-white/8 border border-white/12 text-slate-200 hover:bg-emerald-500/20 hover:border-emerald-400/40 hover:text-emerald-100'
                    )}
                  >
                    {isThisPreviewing ? (
                      <>
                        <Square size={11} fill="currentColor" />
                        <span>Parar prévia</span>
                      </>
                    ) : (
                      <>
                        <Play size={11} fill="currentColor" />
                        <span>Ouvir prévia</span>
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleTestRandomPreview}
                    className={cn(
                      'w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black transition cursor-pointer',
                      isRandomPreviewingHere
                        ? 'bg-amber-500/25 border border-amber-400/50 text-amber-100 hover:bg-amber-500/35'
                        : 'bg-white/8 border border-white/12 text-slate-200 hover:bg-emerald-500/20 hover:border-emerald-400/40 hover:text-emerald-100'
                    )}
                  >
                    {isRandomPreviewingHere ? (
                      <>
                        <Square size={11} fill="currentColor" />
                        <span className="truncate">
                          Parar ({randomPickedOption?.shortLabel || 'Sorteada'})
                        </span>
                      </>
                    ) : (
                      <>
                        <Shuffle size={11} />
                        <span>Testar sorteio</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
