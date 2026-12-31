'use client'

import React from 'react'
import {
  ArrowRight,
  BookOpen,
  CloudSun,
  Coins,
  Compass,
  ExternalLink,
  Globe,
  Landmark,
  Languages,
  Leaf,
  Sparkles,
  Trees,
  Trophy,
} from 'lucide-react'
import { formatDistanceKm } from '@/lib/impacto-play/geoguess/scoring'
import {
  countryCodeToFlagEmoji,
  type GeoRoundReveal,
} from '@/lib/impacto-play/geoguess/types'

interface GeoEducationalCardProps {
  reveal: GeoRoundReveal
  myPlayerId: string
  isMatchFinished: boolean
  onContinue: () => void
  continueLabel?: string
  hideScoreBox?: boolean
  hideContinueButton?: boolean
}

export const GeoEducationalCard: React.FC<GeoEducationalCardProps> = ({
  reveal,
  myPlayerId,
  isMatchFinished,
  onContinue,
  continueLabel,
  hideScoreBox = false,
  hideContinueButton = false,
}) => {
  const dest = reveal.destination
  const flag = countryCodeToFlagEmoji(dest.countryCode)
  const myResult = reveal.participants.find(p => p.playerId === myPlayerId)

  return (
    <div className="relative play-card rounded-3xl sm:rounded-[2rem] p-4 sm:p-6 border border-cyan-400/30 space-y-4 sm:space-y-5 shadow-2xl overflow-hidden bg-gradient-to-b from-slate-900/90 to-slate-950/95">
      {/* Subtle top highlight gradient border */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/60 to-transparent"
      />

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-13 h-13 rounded-2xl bg-slate-950/90 border border-white/15 flex items-center justify-center text-3xl shrink-0 shadow-lg">
            {flag}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-200">
                {dest.continent}
              </span>
              {reveal.newCountryStamped && (
                <span className="geo-stamp-slam text-[10px] font-black px-2.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/60 text-emerald-200 shadow-md">
                  🛂 Novo Carimbo!
                </span>
              )}
              {reveal.continentCompleted && (
                <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/60 text-amber-200">
                  👑 Continente Conquistado!
                </span>
              )}
            </div>
            <h3 className="text-lg sm:text-xl font-black text-white play-display leading-tight">
              {dest.name}
            </h3>
            <p className="text-xs font-bold text-slate-300">
              {dest.city}{dest.stateRegion ? ` (${dest.stateRegion})` : ''} • {dest.country}
            </p>
          </div>
        </div>

        {myResult && !hideScoreBox && (
          <div className="text-right shrink-0 rounded-2xl bg-slate-950/85 border border-emerald-400/35 px-3.5 py-2">
            <div className="text-[10px] font-bold uppercase text-slate-400">Seu Palpite</div>
            <div className="text-lg font-black text-emerald-300 tabular-nums leading-tight">
              +{myResult.roundScore.toLocaleString('pt-BR')} pts
            </div>
            <div className="text-[11px] font-bold text-cyan-200 tabular-nums">
              {formatDistanceKm(myResult.distanceKm)} de distância
            </div>
          </div>
        )}
      </div>

      {/* Quick geo metadata pills */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 text-[11px]">
        <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex items-center gap-2 sm:gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center shrink-0">
            <Languages size={15} className="text-cyan-300" />
          </div>
          <div className="min-w-0">
            <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">Idioma</div>
            <div className="font-bold text-white truncate">{dest.languageName || '—'}</div>
          </div>
        </div>

        <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex items-center gap-2 sm:gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
            <Coins size={15} className="text-amber-300" />
          </div>
          <div className="min-w-0">
            <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">Moeda</div>
            <div className="font-bold text-white truncate">{dest.currencyName || '—'}</div>
          </div>
        </div>

        <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex items-center gap-2 sm:gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
            <Trees size={15} className="text-emerald-300" />
          </div>
          <div className="min-w-0">
            <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">Bioma</div>
            <div className="font-bold text-emerald-200 truncate">{dest.biome || '—'}</div>
          </div>
        </div>

        <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3 flex items-center gap-2 sm:gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
            <CloudSun size={15} className="text-sky-300" />
          </div>
          <div className="min-w-0">
            <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">Clima</div>
            <div className="font-bold text-sky-200 truncate">{dest.climate || '—'}</div>
          </div>
        </div>
      </div>

      {/* Educational facts with vibrant colored left accents */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 text-xs">
        <div className="rounded-2xl bg-slate-950/75 border border-white/10 border-l-4 border-l-amber-400 p-3 sm:p-3.5 space-y-1.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <Sparkles size={13} /> Curiosidade
          </div>
          <p className="text-slate-200 leading-relaxed">{dest.curiosity}</p>
        </div>

        <div className="rounded-2xl bg-slate-950/75 border border-white/10 border-l-4 border-l-fuchsia-400 p-3 sm:p-3.5 space-y-1.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-fuchsia-300 flex items-center gap-1.5">
            <Globe size={13} /> Cultura
          </div>
          <p className="text-slate-200 leading-relaxed">{dest.culturalFact}</p>
        </div>

        <div className="rounded-2xl bg-slate-950/75 border border-white/10 border-l-4 border-l-orange-400 p-3 sm:p-3.5 space-y-1.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-orange-300 flex items-center gap-1.5">
            <Landmark size={13} /> História
          </div>
          <p className="text-slate-200 leading-relaxed">{dest.historicalFact}</p>
        </div>

        <div className="rounded-2xl bg-slate-950/75 border border-white/10 border-l-4 border-l-emerald-400 p-3 sm:p-3.5 space-y-1.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
            <Leaf size={13} /> Meio Ambiente
          </div>
          <p className="text-slate-200 leading-relaxed">{dest.environmentalFact}</p>
        </div>
      </div>

      {/* Round Ranking comparison */}
      {reveal.participants.length > 1 && (
        <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3.5 space-y-2">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Compass size={13} className="text-cyan-300" /> Comparação dos Palpites
          </div>
          <div className="space-y-1.5">
            {reveal.participants.slice(0, 6).map((p, idx) => (
              <div
                key={p.playerId}
                className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs ${
                  p.playerId === myPlayerId
                    ? 'bg-cyan-500/20 border border-cyan-400/45 text-white'
                    : 'bg-white/[0.03] border border-white/5 text-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-black text-slate-400 w-5">{idx + 1}º</span>
                  <span className="font-bold truncate">{p.playerName}</span>
                  {p.turma && !p.isBot && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/18 border border-amber-400/35 text-amber-200 font-black shrink-0">
                      {p.turma}
                    </span>
                  )}
                  {p.eliminated && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-200 font-black">
                      Eliminado
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0 tabular-nums">
                  <span className="text-[11px] text-cyan-300 font-bold">{formatDistanceKm(p.distanceKm)}</span>
                  <span className="text-[11px] text-emerald-300 font-black">+{p.roundScore}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Footer: Wikimedia attribution + optional Continue button */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="text-[10px] text-slate-400 flex items-center gap-1.5 min-w-0">
          <BookOpen size={11} className="shrink-0" />
          <span className="truncate">
            Foto: {dest.imageAttribution} ({dest.imageLicense})
          </span>
          {dest.imageSourceUrl && (
            <a
              href={dest.imageSourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-cyan-400 hover:text-cyan-300 shrink-0"
              aria-label="Fonte da imagem verificada"
            >
              <ExternalLink size={11} />
            </a>
          )}
        </div>

        {!hideContinueButton && (
          <button
            type="button"
            onClick={onContinue}
            className="ml-auto play-power-sheen px-5 py-2.5 rounded-2xl bg-gradient-to-r from-cyan-500 via-sky-500 to-emerald-500 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center gap-2 shadow-xl cursor-pointer"
          >
            {isMatchFinished ? (
              <>
                <Trophy size={15} /> {continueLabel || 'Ver Pódio da Expedição'}
              </>
            ) : (
              <>
                {continueLabel || 'Próximo Destino'} <ArrowRight size={15} />
              </>
            )}
          </button>
        )}
      </div>
    </div>
  )
}
