'use client'

import React, { useEffect, useState } from 'react'
import { Check, Music, Play, Shuffle, Square, VolumeX } from 'lucide-react'
import {
  CONCRETE_GEO_MUSIC_TRACK_IDS,
  GEO_MUSIC_TRACK_OPTIONS,
  normalizeGeoMusicTrackId,
  type GeoConcreteMusicTrackId,
  type GeoMusicTrackId,
} from '@/lib/impacto-play/geoguess/types'
import { previewGeoMusicTrack, stopGeoMusicPreview } from '@/lib/impacto-play/geoguess/soundEngine'
import { stopSnakeMusicPreview } from '@/lib/impacto-play/snake/musicEngine'
import type { ImpactoPlayConfig } from '@/lib/impacto-play/playConfig'

interface GeoMusicConfigSectionProps {
  config: ImpactoPlayConfig
  onChange: React.Dispatch<React.SetStateAction<ImpactoPlayConfig>>
}

export const GeoMusicConfigSection: React.FC<GeoMusicConfigSectionProps> = ({
  config,
  onChange,
}) => {
  const [previewingId, setPreviewingId] = useState<GeoConcreteMusicTrackId | null>(null)
  const [previewMode, setPreviewMode] = useState<'explore' | 'urgent'>('explore')
  const [previewingRandom, setPreviewingRandom] = useState(false)

  useEffect(() => {
    return () => {
      stopGeoMusicPreview()
    }
  }, [])

  const activeTrackId: GeoMusicTrackId = normalizeGeoMusicTrackId(
    config.rules.geoguessMusicTrack
  )
  const activeOption =
    GEO_MUSIC_TRACK_OPTIONS.find(o => o.id === activeTrackId) || GEO_MUSIC_TRACK_OPTIONS[0]

  const selectTrack = (trackId: GeoMusicTrackId) => {
    onChange(prev => ({
      ...prev,
      rules: {
        ...prev.rules,
        geoguessMusicTrack: trackId,
      },
    }))
    if (trackId === 'silencio') {
      stopGeoMusicPreview()
      setPreviewingId(null)
      setPreviewingRandom(false)
    }
  }

  const handleTogglePreview = (trackId: GeoConcreteMusicTrackId) => {
    if (previewingId === trackId && !previewingRandom) {
      stopGeoMusicPreview()
      setPreviewingId(null)
      return
    }
    stopSnakeMusicPreview()
    setPreviewingRandom(false)
    setPreviewingId(trackId)
    previewGeoMusicTrack(trackId, previewMode)
  }

  const handleTestRandomPreview = () => {
    if (previewingRandom && previewingId) {
      stopGeoMusicPreview()
      setPreviewingId(null)
      setPreviewingRandom(false)
      return
    }
    stopSnakeMusicPreview()
    const pool =
      CONCRETE_GEO_MUSIC_TRACK_IDS.length > 1 && previewingId
        ? CONCRETE_GEO_MUSIC_TRACK_IDS.filter(id => id !== previewingId)
        : CONCRETE_GEO_MUSIC_TRACK_IDS
    const picked = pool[Math.floor(Math.random() * pool.length)] || 'horizonte_classico'
    setPreviewingRandom(true)
    setPreviewingId(picked)
    previewGeoMusicTrack(picked, previewMode)
  }

  const handleChangePreviewMode = (nextMode: 'explore' | 'urgent') => {
    setPreviewMode(nextMode)
    if (previewingId) {
      previewGeoMusicTrack(previewingId, nextMode)
    }
  }

  return (
    <div className="space-y-2.5 pt-3 border-t border-white/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-black text-white flex items-center gap-1.5">
            <Music size={14} className="text-cyan-300 shrink-0" />
            <span>Trilha Sonora do Impacto - Geo (Música de Fundo)</span>
          </h3>
          <p className="text-[11px] text-slate-400">
            Defina a música padrão tocada durante as partidas. Cada aluno continua podendo silenciar o áudio pelo botão da partida.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Intensidade da prévia musical"
            className="inline-flex items-center rounded-xl bg-slate-950/80 border border-white/10 p-0.5 text-[10px] font-black"
          >
            <button
              type="button"
              onClick={() => handleChangePreviewMode('explore')}
              aria-pressed={previewMode === 'explore'}
              className={`px-2 py-1 rounded-lg transition cursor-pointer ${
                previewMode === 'explore'
                  ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Exploração
            </button>
            <button
              type="button"
              onClick={() => handleChangePreviewMode('urgent')}
              aria-pressed={previewMode === 'urgent'}
              className={`px-2 py-1 rounded-lg transition cursor-pointer ${
                previewMode === 'urgent'
                  ? 'bg-amber-500/25 text-amber-100 border border-amber-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Urgência 15s
            </button>
          </div>

          <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-[10px] font-black">
            Ativa: {activeOption.emoji} {activeOption.label}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        {GEO_MUSIC_TRACK_OPTIONS.map(opt => {
          const active = activeTrackId === opt.id
          const isThisPreviewing =
            opt.previewable && previewingId === opt.id && !previewingRandom
          const isRandomPreviewingHere = opt.id === 'aleatorio' && previewingRandom && Boolean(previewingId)
          const randomPickedOption = isRandomPreviewingHere
            ? GEO_MUSIC_TRACK_OPTIONS.find(o => o.id === previewingId)
            : null

          return (
            <div
              key={opt.id}
              className={`rounded-2xl border transition flex flex-col justify-between overflow-hidden ${
                active
                  ? 'border-cyan-400 bg-cyan-500/15 shadow-[0_0_24px_rgba(34,211,238,0.14)]'
                  : 'border-white/10 bg-slate-950/75 hover:border-white/25 hover:bg-slate-900/70'
              }`}
            >
              <button
                type="button"
                onClick={() => selectTrack(opt.id)}
                aria-pressed={active}
                className="text-left p-3 flex flex-col gap-1.5 flex-1 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/80"
              >
                <div className="flex items-start justify-between gap-2 w-full">
                  <span className={`font-black leading-tight flex items-center gap-1.5 ${active ? 'text-cyan-100' : 'text-white'}`}>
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
                        className="w-4 h-4 rounded-full bg-cyan-400 text-slate-950 flex items-center justify-center"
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
                  <span className="text-[10px] font-bold text-cyan-300">{opt.bpmLabel}</span>
                  <span className="text-[10px] font-semibold text-slate-400">• {opt.mood}</span>
                </div>

                <p className="text-[11px] text-slate-300 leading-snug">{opt.description}</p>
              </button>

              <div className="px-3 pb-2.5 pt-1 border-t border-white/5 flex items-center justify-between gap-2">
                {opt.previewable ? (
                  <button
                    type="button"
                    onClick={() => handleTogglePreview(opt.id as GeoConcreteMusicTrackId)}
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black transition cursor-pointer ${
                      isThisPreviewing
                        ? 'bg-amber-500/25 border border-amber-400/50 text-amber-100 hover:bg-amber-500/35'
                        : 'bg-white/8 border border-white/12 text-slate-200 hover:bg-cyan-500/20 hover:border-cyan-400/40 hover:text-cyan-100'
                    }`}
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
                ) : opt.id === 'aleatorio' ? (
                  <button
                    type="button"
                    onClick={handleTestRandomPreview}
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black transition cursor-pointer ${
                      isRandomPreviewingHere
                        ? 'bg-amber-500/25 border border-amber-400/50 text-amber-100 hover:bg-amber-500/35'
                        : 'bg-white/8 border border-white/12 text-slate-200 hover:bg-cyan-500/20 hover:border-cyan-400/40 hover:text-cyan-100'
                    }`}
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
                ) : (
                  <div className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/8 text-[10px] font-bold text-slate-400">
                    <VolumeX size={11} />
                    <span>Mantém apenas efeitos sonoros</span>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
